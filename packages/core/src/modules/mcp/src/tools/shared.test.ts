import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
} from 'bun:test';
import { z } from 'zod';
import type { ServiceDeps } from '../../../../services';
import { resolveClientProjectId } from '../../../project/project.service';
import type { McpAuthContext } from '../auth';
import {
  MAX_RESPONSE_CHARS,
  resolveDateRange,
  ToolRefusal,
  table,
  toText,
  withErrorHandling,
  zDateRange,
} from './shared';

const noop = () => undefined;
/** Neither subject under test here touches a connection: `resolveClientProjectId`
 *  short-circuits before its one Postgres read for both cases below, and
 *  `toText` only logs when it cannot shrink. */
const deps = {
  logger: {
    fatal: noop,
    error: noop,
    warn: noop,
    info: noop,
    debug: noop,
    trace: noop,
    child: () => deps.logger,
  },
} as unknown as ServiceDeps;

const READ_CTX: McpAuthContext = {
  projectId: 'proj-abc',
  organizationId: 'org-1',
  clientType: 'read',
  canWrite: false,
};

const ROOT_CTX: McpAuthContext = {
  projectId: null,
  organizationId: 'org-1',
  clientType: 'root',
  canWrite: true,
};

describe('resolveDateRange', () => {
  beforeEach(() => {
    setSystemTime(new Date('2024-03-15T12:00:00.000Z'));
  });

  afterEach(() => {
    setSystemTime();
  });

  it('passes through explicit dates unchanged', () => {
    const result = resolveDateRange('2024-01-01', '2024-02-28');
    expect(result).toEqual({ startDate: '2024-01-01', endDate: '2024-02-28' });
  });

  it('defaults endDate to today when omitted', () => {
    const { endDate } = resolveDateRange('2024-01-01');
    expect(endDate).toBe('2024-03-15');
  });

  it('defaults startDate to 30 days ago when omitted', () => {
    const { startDate } = resolveDateRange(undefined, '2024-03-15');
    expect(startDate).toBe('2024-02-14');
  });

  it('defaults both to last 30 days when neither is provided', () => {
    const result = resolveDateRange();
    expect(result.endDate).toBe('2024-03-15');
    expect(result.startDate).toBe('2024-02-14');
  });

  it('counts a missing startDate back from an old endDate, not from today', () => {
    expect(resolveDateRange(undefined, '2023-06-30')).toEqual({
      startDate: '2023-05-31',
      endDate: '2023-06-30',
    });
  });

  it('rejects a start after the end', () => {
    expect(() => resolveDateRange('2024-03-01', '2024-02-01')).toThrow(
      'startDate must be on or before endDate'
    );
  });

  it('only rejects a range when the caller gave both ends', () => {
    expect(resolveDateRange('2024-04-01')).toEqual({
      startDate: '2024-04-01',
      endDate: '2024-03-15',
    });
  });
});

describe('resolveClientProjectId', () => {
  it('returns the context projectId for read clients, ignoring any input', async () => {
    await expect(
      resolveClientProjectId(deps, {
        clientType: READ_CTX.clientType,
        clientProjectId: READ_CTX.projectId,
        organizationId: READ_CTX.organizationId,
        inputProjectId: undefined,
      })
    ).resolves.toBe('proj-abc');
    await expect(
      resolveClientProjectId(deps, {
        clientType: READ_CTX.clientType,
        clientProjectId: READ_CTX.projectId,
        organizationId: READ_CTX.organizationId,
        inputProjectId: 'other-proj',
      })
    ).resolves.toBe('proj-abc');
  });

  it('throws for root clients when no projectId is provided', async () => {
    await expect(
      resolveClientProjectId(deps, {
        clientType: ROOT_CTX.clientType,
        clientProjectId: ROOT_CTX.projectId,
        organizationId: ROOT_CTX.organizationId,
        inputProjectId: undefined,
      })
    ).rejects.toThrow('projectId is required');
  });
});

describe('table', () => {
  const rows = [
    { name: 'Google', sessions: 100, pageviews: 500, rate: 0.5 },
    { name: 'GitHub', sessions: 50, pageviews: 200, rate: 0.4 },
    { name: 'Reddit', sessions: 10, pageviews: 20, rate: 0.9 },
    { name: 'Hacker News', sessions: 1, pageviews: 2, rate: 0.1 },
  ];

  it('emits columns once and rows positionally', () => {
    const result = table(rows, { limit: 10 });
    expect(result.columns).toEqual(['name', 'sessions', 'pageviews', 'rate']);
    expect(result.rows[0]).toEqual(['Google', 100, 500, 0.5]);
    expect(result.total_rows).toBe(4);
    expect(result.note).toBeUndefined();
  });

  it('honours an explicit column order and drops unlisted fields', () => {
    const result = table(rows, { limit: 10, columns: ['sessions', 'name'] });
    expect(result.columns).toEqual(['sessions', 'name']);
    expect(result.rows[0]).toEqual([100, 'Google']);
  });

  it('rolls the tail into an (other) row that keeps totals reconcilable', () => {
    const result = table(rows, {
      limit: 2,
      sum: ['sessions', 'pageviews'],
      unit: 'sources',
    });
    // 2 kept rows + 1 rollup row
    expect(result.rows).toHaveLength(3);
    expect(result.total_rows).toBe(4);
    const other = result.rows[2] as unknown[];
    expect(other[0]).toBe('(other: 2 sources)');
    expect(other[1]).toBe(11); // 10 + 1 sessions
    expect(other[2]).toBe(22); // 20 + 2 pageviews
    // The head plus the rollup accounts for every session.
    const totalSessions = result.rows.reduce(
      (acc, row) => acc + (row[1] as number),
      0
    );
    expect(totalSessions).toBe(161);
  });

  it('leaves non-additive columns null on the rollup row rather than summing them', () => {
    const result = table(rows, { limit: 2, sum: ['sessions'] });
    const other = result.rows[2] as unknown[];
    // `rate` is an average — summing it would be a confident lie.
    expect(other[3]).toBeNull();
    expect(other[2]).toBeNull(); // pageviews not declared additive either
  });

  it('notes the omission when no additive columns are declared', () => {
    const result = table(rows, { limit: 2, unit: 'sources' });
    expect(result.rows).toHaveLength(2);
    expect(result.note).toContain('The remaining 2 were omitted');
  });

  it('warns that a SQL-capped result is not the full set', () => {
    const result = table(rows, {
      limit: 4,
      unit: 'pages',
      moreAvailable: true,
    });
    expect(result.rows).toHaveLength(4);
    expect(result.note).toContain('capped query');
  });

  it('handles an empty result without inventing columns', () => {
    const result = table([], { limit: 10 });
    expect(result.columns).toEqual([]);
    expect(result.rows).toEqual([]);
    expect(result.total_rows).toBe(0);
  });
});

describe('toText', () => {
  const parse = (data: unknown) =>
    JSON.parse(toText(deps, data).content[0].text) as Record<string, unknown>;

  it('serializes compactly — no indentation', () => {
    const { text } = toText(deps, { a: 1, b: [1, 2] }).content[0];
    expect(text).toBe('{"a":1,"b":[1,2]}');
  });

  it('shrinks an oversized table instead of returning it whole', () => {
    const rows = Array.from({ length: 5000 }, (_, i) => ({
      name: `source-number-${i}-with-a-fairly-long-label`,
      sessions: i,
    }));
    const oversized = table(rows, { limit: 5000 });
    const { text } = toText(deps, oversized).content[0];
    expect(text.length).toBeLessThanOrEqual(MAX_RESPONSE_CHARS);
    const parsed = JSON.parse(text) as { rows: unknown[]; note: string };
    expect(parsed.rows.length).toBeLessThan(5000);
    expect(parsed.note).toContain('fit the response size limit');
  });

  it('shrinks a table nested inside a wrapper object', () => {
    const rows = Array.from({ length: 5000 }, (_, i) => ({
      path: `/some/quite/long/path/segment/${i}`,
      sessions: i,
    }));
    const parsed = parse({
      summary: { total: 5000 },
      pages: table(rows, { limit: 5000 }),
    }) as { summary: unknown; pages: { rows: unknown[] } };
    expect(parsed.summary).toEqual({ total: 5000 });
    expect(parsed.pages.rows.length).toBeLessThan(5000);
  });

  it('degrades to a explanatory error when nothing is shrinkable', () => {
    const result = toText(deps, { blob: 'x'.repeat(MAX_RESPONSE_CHARS + 1) });
    const parsed = JSON.parse(result.content[0].text);
    expect(result.isError).toBe(true);
    expect(parsed.error).toBe('response_too_large');
    expect(parsed.message).toContain('Narrow the date range');
  });

  it('marks an { error } answer as a tool error and nothing else', () => {
    expect(toText(deps, { error: 'Profile not found' }).isError).toBe(true);
    expect(toText(deps, { profile: {} }).isError).toBeUndefined();
  });
});

describe('withErrorHandling', () => {
  const EMAIL = 'ada@example.com';

  function capture() {
    const logged: unknown[] = [];
    const capturing = {
      ...deps,
      logger: {
        ...deps.logger,
        error: (fields: unknown) => logged.push(fields),
      },
    } as unknown as ServiceDeps;
    return { capturing, logged };
  }

  it('logs a refusal the user can fix as a warning, not an error', async () => {
    const warned: unknown[] = [];
    const { capturing, logged } = capture();
    capturing.logger.warn = (fields: unknown) => warned.push(fields);
    const result = await withErrorHandling(capturing, () =>
      Promise.reject(new ToolRefusal('Search Console is not connected.'))
    );
    expect(result.content[0].text).toBe(
      'Error: Search Console is not connected.'
    );
    expect(result.isError).toBe(true);
    expect(logged).toEqual([]);
    expect(warned).toEqual([{ message: 'Search Console is not connected.' }]);
  });

  it('hides an unrecognised driver error from the model and the log', async () => {
    class PrismaClientUnknownRequestError extends Error {
      override name = 'PrismaClientUnknownRequestError';
    }
    const driverError = new PrismaClientUnknownRequestError(
      `Invalid invocation: where: { email: "${EMAIL}" }`
    );
    const { capturing, logged } = capture();
    const result = await withErrorHandling(capturing, () =>
      Promise.reject(driverError)
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      'Error: The database query failed. Check the parameters or narrow the date range.'
    );
    expect(JSON.stringify(logged)).not.toContain(EMAIL);
    expect(logged).toEqual([
      expect.objectContaining({
        errorClass: 'PrismaClientUnknownRequestError',
      }),
    ]);
  });

  it('hides an unrecognised ClickHouse error from the model and the log', async () => {
    const driverError = Object.assign(
      new Error(`Syntax error near '${EMAIL}'`),
      { code: '62', type: 'SYNTAX_ERROR' }
    );
    const { capturing, logged } = capture();
    const result = await withErrorHandling(capturing, () =>
      Promise.reject(driverError)
    );
    expect(result.content[0].text).toBe(
      'Error: The database query failed. Check the parameters or narrow the date range.'
    );
    expect(JSON.stringify(logged)).not.toContain(EMAIL);
    expect(logged).toEqual([expect.objectContaining({ code: '62' })]);
  });

  it.each([
    ['ECONNREFUSED', 'connect ECONNREFUSED 10.0.0.2:8123'],
    ['EAI_AGAIN', 'getaddrinfo EAI_AGAIN 10.0.0.2'],
  ])('hides a %s transport error that names the database host', async (code, message) => {
    const driverError = Object.assign(new Error(message), { code });
    const { capturing, logged } = capture();
    const result = await withErrorHandling(capturing, () =>
      Promise.reject(driverError)
    );
    expect(result.content[0].text).toBe(
      'Error: The database query failed. Check the parameters or narrow the date range.'
    );
    expect(JSON.stringify(logged)).not.toContain('10.0.0.2');
  });

  it('passes our own error message through and logs its stack', async () => {
    const ownError = new Error('Dashboard not found');
    const { capturing, logged } = capture();
    const result = await withErrorHandling(capturing, () =>
      Promise.reject(ownError)
    );
    expect(result.content[0].text).toBe('Error: Dashboard not found');
    expect(logged).toEqual([
      expect.objectContaining({ errorClass: 'Error', stack: ownError.stack }),
    ]);
  });
});

describe('zDateRange', () => {
  const schema = z.object(zDateRange);

  it('accepts YYYY-MM-DD and rejects anything else', () => {
    expect(schema.safeParse({ startDate: '2024-01-01' }).success).toBe(true);
    expect(schema.safeParse({ startDate: '2024-1-1' }).success).toBe(false);
    expect(schema.safeParse({ endDate: 'last week' }).success).toBe(false);
    expect(schema.safeParse({ startDate: '2026-13-45' }).success).toBe(false);
    expect(schema.safeParse({ startDate: '2026-02-30' }).success).toBe(false);
    expect(schema.safeParse({ startDate: '2024-02-29' }).success).toBe(true);
  });
});
