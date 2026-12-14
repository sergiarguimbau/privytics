import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createClient } from '@openpanel/db/src/clickhouse/client';
import { TEST_CLICKHOUSE_URL } from '../../../test/databases';
import { testServiceDeps } from './service-deps';

const importId = crypto.randomUUID();
const projectId = `import-bounce-${importId}`;
const ch = createClient({ url: TEST_CLICKHOUSE_URL });

function event(sessionId: string, name: string, duration = 0) {
  return {
    import_id: importId,
    project_id: projectId,
    session_id: sessionId,
    device_id: sessionId,
    profile_id: sessionId,
    name,
    duration,
    created_at: '2026-12-13 16:00:00.000',
    properties: {},
  };
}

beforeAll(async () => {
  await ch.insert({
    table: 'events_imports',
    format: 'JSONEachRow',
    values: [
      event('quick-exit', 'screen_view'),
      event('quick-exit', 'session_end', 9999),
      event('one-page-read', 'screen_view'),
      event('one-page-read', 'session_end', 10_000),
      event('two-pages', 'screen_view'),
      event('two-pages', 'screen_view'),
      event('two-pages', 'session_end', 500),
      event('app-without-pages', 'app_opened'),
      event('app-without-pages', 'session_end', 60_000),
    ],
  });
  const { backfillSessionsToProduction } = await import(
    '../src/modules/import/import.service'
  );
  await backfillSessionsToProduction(await testServiceDeps(), importId);
});

afterAll(async () => {
  for (const table of ['events_imports', 'sessions']) {
    await ch.command({
      query: `DELETE FROM ${table} WHERE project_id = {projectId:String}`,
      query_params: { projectId },
    });
  }
  await ch.close();
});

test('an imported session is a bounce by the same rule as a live one', async () => {
  const result = await ch.query({
    query:
      'SELECT id, is_bounce FROM sessions WHERE project_id = {projectId:String} ORDER BY id',
    query_params: { projectId },
    format: 'JSONEachRow',
  });
  expect(await result.json()).toEqual([
    { id: 'app-without-pages', is_bounce: false },
    { id: 'one-page-read', is_bounce: false },
    { id: 'quick-exit', is_bounce: true },
    { id: 'two-pages', is_bounce: false },
  ]);
});
