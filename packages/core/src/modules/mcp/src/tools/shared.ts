import { z } from 'zod';
import type { ServiceDeps, Services } from '../../../../services';
import { classifyDriverError } from '../../../../shared/driver-errors';
import { resolveClientProjectId } from '../../../project/project.service';
import type { McpAuthContext } from '../auth';

/** What every MCP tool handler closes over. */
export interface McpToolDeps {
  /** The API's connections. Postgres and ClickHouse are reached from here. */
  deps: ServiceDeps;
  /** The live service graph, for a sibling module's behaviour. */
  services: Services;
  /** The authenticated MCP caller. */
  context: McpAuthContext;
  /**
   * `Prisma.DbNull`, the explicit-SQL-NULL sentinel for a nullable Json column.
   * Resolved once by `mcp.service.ts` because tools may not import it.
   */
  dbJsonNull: unknown;
}

/**
 * Resolve the effective projectId from context + optional tool input.
 * Thin adapter so tool files don't repeat the full argument object every call.
 */
export function resolveProjectId(
  deps: ServiceDeps,
  context: McpAuthContext,
  inputProjectId: string | undefined
): Promise<string> {
  // Privytics: `scopeToProject` checked the user's access before dispatch.
  if (context.clientType === 'user') {
    return context.projectId
      ? Promise.resolve(context.projectId)
      : Promise.reject(new Error('projectId is required'));
  }
  return resolveClientProjectId(deps, {
    clientType: context.clientType,
    clientProjectId: context.projectId,
    organizationId: context.organizationId,
    inputProjectId,
  });
}

/**
 * Build the projectId portion of an input schema.
 *
 * - Root clients must supply a projectId per call (multi-project access).
 * - Read clients have it fixed in context — it's not included in the schema.
 * - Privytics: a user with a single project may leave it out; `scopeToProject`
 *   fills it in before the tool runs.
 */
export function projectIdSchema(context: McpAuthContext) {
  if (context.clientType === 'user') {
    return z
      .string()
      .optional()
      .describe(
        'Project ID, as returned by list_projects. Can be left out when there is only one project.'
      );
  }
  return context.projectId === null
    ? z
        .string()
        .describe('Project ID, as returned by list_projects')
    : z.string().optional();
}

const ISO_DATE_MESSAGE = 'Expected a date in YYYY-MM-DD format';
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** `z.iso.date()` would put zod's ~330-character calendar regex into every date field of tools/list. */
const zIsoDate = () =>
  z
    .string()
    .regex(ISO_DATE_PATTERN, ISO_DATE_MESSAGE)
    .refine(
      (value) => {
        const parsed = new Date(`${value}T00:00:00Z`);
        return (
          !Number.isNaN(parsed.getTime()) &&
          parsed.toISOString().slice(0, 10) === value
        );
      },
      { error: ISO_DATE_MESSAGE }
    );

/**
 * Zod schema for common date range inputs. Both fields are optional and
 * default to the last 30 days when omitted.
 */
export const zDateRange = {
  startDate: zIsoDate()
    .optional()
    .describe(
      'Start date in YYYY-MM-DD format (e.g. 2024-01-01). Defaults to 30 days before endDate.'
    ),
  endDate: zIsoDate()
    .optional()
    .describe(
      'End date in YYYY-MM-DD format (e.g. 2024-03-31). Defaults to today.'
    ),
};

const DEFAULT_RANGE_DAYS = 30;
const DAY_MS = 86_400_000;

/**
 * A missing start counts back from the end, so an old `endDate` alone still
 * names a 30-day window. An inverted range is refused because the queries
 * would answer it with empty rows.
 */
export function resolveDateRange(
  startDate?: string,
  endDate?: string
): { startDate: string; endDate: string } {
  const end = endDate ?? new Date().toISOString().slice(0, 10);
  if (startDate && endDate && startDate > endDate) {
    throw new Error('startDate must be on or before endDate');
  }
  const start =
    startDate ??
    new Date(Date.parse(`${end}T00:00:00Z`) - DEFAULT_RANGE_DAYS * DAY_MS)
      .toISOString()
      .slice(0, 10);
  return { startDate: start, endDate: end };
}

/**
 * Standard `limit` input for any tool that returns a list.
 *
 * Every list-returning tool must expose one of these. The default is what the
 * model gets when it doesn't think about size — which is almost always — so it
 * has to be an LLM-sized number, not a dashboard-sized one.
 */
export function zLimit(defaultLimit: number, max: number) {
  return z
    .number()
    .int()
    .min(1)
    .max(max)
    .optional()
    .describe(
      `Max rows to return (default ${defaultLimit}, max ${max})`
    );
}

/**
 * Ceiling on a single serialized tool response.
 *
 * ~24k characters is roughly 6.5k tokens. A tool result is one turn's worth of
 * evidence, not a data export — past this the model starts losing the thread of
 * the actual question. `toText` enforces it as a hard backstop so no tool can
 * blow up a client's context window regardless of what it returns.
 */
export const MAX_RESPONSE_CHARS = 24_000;

/**
 * The most points any tool returns in one time series.
 *
 * A 30-day range at `interval: "hour"` is 720 points of 8 metrics each — not a
 * chart an LLM can read, just a wall of numbers burying the summary the caller
 * asked for. Tools either coarsen the interval to fit this budget or keep the
 * recent end of the series; one policy, one number.
 */
export const MAX_SERIES_POINTS = 180;

const DATABASE_FAILURE_MESSAGE =
  'The database query failed. Check the parameters or narrow the date range.';

/**
 * A tabular result in columnar form.
 *
 * Row-of-objects JSON repeats every key on every row: 740 referrers cost 23k
 * tokens as pretty-printed objects and 234 as this. Column names are stated
 * once, values are positional, and it stays valid JSON so clients can still
 * parse it.
 */
export interface TableResult {
  columns: string[];
  rows: unknown[][];
  /** Rows matched before the limit was applied. */
  total_rows: number;
  /** Present only when rows were dropped or rolled up — explains what's missing. */
  note?: string;
}

function isTableResult(value: unknown): value is TableResult {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<TableResult>;
  return Array.isArray(candidate.columns) && Array.isArray(candidate.rows);
}

export interface TableOptions<T> {
  /** Rows to keep. The tail beyond this is dropped or rolled up. */
  limit: number;
  /**
   * Column order. Defaults to the keys of the first row — pass it explicitly
   * to drop noisy fields or pin the order.
   */
  columns?: readonly (keyof T & string)[];
  /**
   * Additive columns to total into a trailing `(other)` row, so the numbers
   * still reconcile after truncation.
   *
   * Deliberately explicit: summing a rate, a position or an average produces a
   * confidently wrong number, and there is no safe way to tell those apart from
   * a column name. Columns not listed here are left null on the rollup row.
   * Omit entirely to drop the tail with only a note.
   */
  sum?: readonly (keyof T & string)[];
  /** What the rows are ranked by, for the truncation note (e.g. "sessions"). */
  sortedBy?: string;
  /** Plural noun for the rollup label (e.g. "sources" → "(other: 715 sources)"). */
  unit?: string;
  /**
   * Set when the limit was pushed into SQL, so `rows` is already capped and the
   * true total is unknown. Without this the model reads a SQL-limited result as
   * the complete set and reports "you have 25 pages" for a site with 3000.
   */
  moreAvailable?: boolean;
}

/**
 * Turn an array of row objects into a compact columnar table, capped at
 * `limit` rows, with the remainder rolled up rather than silently dropped.
 *
 * The rollup row matters more than the size saving: without it the model reads
 * a truncated list as the whole picture and its percentages are wrong. With it,
 * the totals still add up and the model can see for itself that the tail is
 * negligible.
 */
export function table<T extends object>(
  rows: readonly T[],
  options: TableOptions<T>
): TableResult {
  const { limit, sum, sortedBy, unit = 'rows', moreAvailable } = options;
  const columns: (keyof T & string)[] = options.columns
    ? [...options.columns]
    : rows.length > 0
      ? (Object.keys(rows[0] as object) as (keyof T & string)[])
      : [];

  const head = rows.slice(0, limit);
  const tail = rows.slice(limit);
  const toRow = (row: T) => columns.map((column) => row[column] ?? null);
  const out: unknown[][] = head.map(toRow);

  const rankedBy = sortedBy ? ` by ${sortedBy}` : '';

  if (tail.length === 0) {
    return {
      columns,
      rows: out,
      total_rows: rows.length,
      ...(moreAvailable
        ? {
            note: `Showing the top ${head.length} ${unit}${rankedBy}. This is a capped query: more ${unit} exist beyond the limit, so do not read ${head.length} as the total. Raise \`limit\` or narrow the range to see the rest.`,
          }
        : {}),
    };
  }

  if (!sum || sum.length === 0) {
    return {
      columns,
      rows: out,
      total_rows: rows.length,
      note: `Showing the top ${head.length} of ${rows.length} ${unit}${rankedBy}. The remaining ${tail.length} were omitted. Raise \`limit\` to see them.`,
    };
  }

  const totals = new Map<string, number>();
  for (const column of sum) {
    let total = 0;
    for (const row of tail) {
      const value = row[column];
      if (typeof value === 'number' && Number.isFinite(value)) {
        total += value;
      }
    }
    totals.set(column, total);
  }

  const [labelColumn] = columns;
  out.push(
    columns.map((column) => {
      if (column === labelColumn) {
        return `(other: ${tail.length} ${unit})`;
      }
      return totals.has(column) ? totals.get(column) : null;
    })
  );

  const summed = sum.join(' + ');
  return {
    columns,
    rows: out,
    total_rows: rows.length,
    note: `Showing the top ${head.length} of ${rows.length} ${unit}${rankedBy}. The remaining ${tail.length} are aggregated into the final \`(other)\` row (${summed} summed; other columns null), so totals still reconcile. Raise \`limit\` to see them individually.`,
  };
}

/**
 * Walk a payload and shrink the largest embedded table by half.
 * Returns false when there is nothing left to shrink.
 */
function shrinkLargestTable(payload: unknown): boolean {
  let largest: TableResult | undefined;

  const visit = (node: unknown) => {
    if (node === null || typeof node !== 'object') {
      return;
    }
    if (isTableResult(node)) {
      if (!largest || node.rows.length > largest.rows.length) {
        largest = node;
      }
      return;
    }
    for (const value of Object.values(node as Record<string, unknown>)) {
      visit(value);
    }
  };
  visit(payload);

  if (!largest || largest.rows.length <= 1) {
    return false;
  }

  const kept = Math.max(1, Math.floor(largest.rows.length / 2));
  largest.rows = largest.rows.slice(0, kept);
  largest.note = `Truncated to ${kept} rows (of ${largest.total_rows} matched) to fit the response size limit. Narrow the date range or add a filter to see more.`;
  return true;
}

/**
 * Serialize a tool result to MCP content format.
 *
 * Compact — no indentation. Pretty-printing was 26% of the payload on a real
 * `get_top_referrers` call and buys an LLM reader nothing.
 *
 * Enforces `MAX_RESPONSE_CHARS` as a last-resort backstop: tools are expected
 * to size their own output via `table`, but a tool that returns something
 * unexpectedly large must degrade to a smaller answer rather than flood the
 * caller's context.
 *
 * SIDE EFFECT: shrinking edits `data` IN PLACE. Every caller builds the
 * payload for this call and discards it afterwards; pass a value you still
 * need and it comes back truncated.
 */
export function toText(
  deps: ServiceDeps,
  data: unknown
): {
  content: [{ type: 'text'; text: string }];
  isError?: boolean;
} {
  let text = JSON.stringify(data);

  while (text.length > MAX_RESPONSE_CHARS && shrinkLargestTable(data)) {
    text = JSON.stringify(data);
  }

  if (text.length > MAX_RESPONSE_CHARS) {
    deps.logger.warn(
      { chars: text.length },
      'MCP response exceeded size limit with no shrinkable table'
    );
    const tooLarge = JSON.stringify({
      error: 'response_too_large',
      message: `This tool produced ${text.length} characters, over the ${MAX_RESPONSE_CHARS} limit, and could not be reduced automatically. Narrow the date range or lower \`limit\`.`,
    });
    return {
      content: [{ type: 'text' as const, text: tooLarge }],
      isError: true,
    };
  }

  return {
    content: [{ type: 'text' as const, text }],
    ...(isErrorPayload(data) ? { isError: true } : {}),
  };
}

/** A tool that answers `{ error }` (not found, wrong project) failed. */
function isErrorPayload(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { error?: unknown }).error === 'string'
  );
}

/**
 * The model sees this text, so a driver failure must not hand it Prisma's
 * invocation dump or a ClickHouse message quoting the generated SQL, and the
 * log must not keep the arguments they embed (an email filter, say).
 */
function toolErrorMessage(err: unknown): string {
  const failure = classifyDriverError(err);
  if (failure) {
    return failure.message;
  }
  if (isDriverError(err)) {
    return DATABASE_FAILURE_MESSAGE;
  }
  return err instanceof Error ? err.message : String(err);
}

function errorLabel(err: unknown, key: 'code' | 'type'): string | undefined {
  const value =
    typeof err === 'object' && err !== null
      ? (err as Record<string, unknown>)[key]
      : undefined;
  return typeof value === 'string' ? value : undefined;
}

/** `ECONNREFUSED`, `ETIMEDOUT`, `EAI_AGAIN`: a transport failure whose message names the host. */
const NODE_SYSTEM_ERROR_CODE = /^E(AI_)?[A-Z]+$/;

/**
 * Prisma names its error classes `PrismaClient*`; a ClickHouse server error
 * carries both labels.
 */
function isDriverError(err: unknown): boolean {
  if (err instanceof Error && err.name.startsWith('PrismaClient')) {
    return true;
  }
  const code = errorLabel(err, 'code');
  if (code !== undefined && NODE_SYSTEM_ERROR_CODE.test(code)) {
    return true;
  }
  return code !== undefined && errorLabel(err, 'type') !== undefined;
}

/** A condition the user can fix, such as a missing connection: not a failure of ours. */
export class ToolRefusal extends Error {}

/**
 * Wrap a tool handler to catch errors and return them as MCP error content.
 */
export async function withErrorHandling<T>(
  deps: ServiceDeps,
  fn: () => Promise<T>
): Promise<ReturnType<typeof toText>> {
  try {
    const result = await fn();
    return toText(deps, result);
  } catch (err) {
    const message = toolErrorMessage(err);
    if (err instanceof ToolRefusal) {
      deps.logger.warn({ message }, 'MCP tool refused');
    } else {
      // A driver's stack can repeat its message, which quotes query arguments.
      const fromDriver =
        classifyDriverError(err) !== null || isDriverError(err);
      const stack = err instanceof Error && !fromDriver ? err.stack : undefined;
      deps.logger.error(
        {
          errorClass: err instanceof Error ? err.constructor.name : typeof err,
          code: errorLabel(err, 'code'),
          message,
          stack,
        },
        'MCP tool error'
      );
    }
    return {
      content: [{ type: 'text' as const, text: `Error: ${message}` }],
      isError: true,
    };
  }
}
