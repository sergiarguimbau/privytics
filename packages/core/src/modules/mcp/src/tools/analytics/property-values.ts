import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { sql } from '@openpanel/db/src/clickhouse/sql';
import { z } from 'zod';
import { chQuery } from '../../../../../ch-query';
import { TABLE_NAMES } from '../../../../../shared/ch-tables';
import { EVENT_COLUMNS } from '../../../../event/event.service';
import {
  type McpToolDeps,
  projectIdSchema,
  resolveProjectId,
  withErrorHandling,
  zLimit,
} from '../shared';

const DEFAULT_PROPERTY_LIMIT = 50;
const MAX_PROPERTY_LIMIT = 500;
const DEFAULT_VALUE_LIMIT = 50;
const MAX_VALUE_LIMIT = 500;
/** Raw (property_key, name) pairs scanned before `compactPropertyKeys` ranks
 *  them. */
const PROPERTY_KEY_SCAN_LIMIT = 500;
/** Raw MV rows scanned before de-duplication. */
const PROPERTY_VALUE_SCAN_LIMIT = 2000;
const CLIX_SESSION_TIMEZONE = { session_timezone: 'UTC' } as const;

/**
 * Collapse the raw property-key rows into a discovery list.
 *
 * The raw rows are ordered alphabetically and capped at 500, which is the worst
 * possible shape for this: a single property with dynamic sub-paths (`__query`,
 * `data`) explodes into hundreds of `__query.<uuid>` rows that sort first and
 * push real properties like `country` off the end. Collapsing to the root
 * segment and ranking by how many sub-keys fall under it turns 500 near-useless
 * rows into a few dozen useful ones.
 */
function compactPropertyKeys(
  rows: Array<{ property_key: string }>,
  max: number
): { properties: string[]; total: number; note?: string } {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const dot = row.property_key.indexOf('.');
    const root = dot >= 0 ? row.property_key.slice(0, dot) : row.property_key;
    counts.set(root, (counts.get(root) ?? 0) + 1);
  }

  const sorted = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key]) => key);

  if (sorted.length <= max) {
    return { properties: sorted, total: sorted.length };
  }
  return {
    properties: sorted.slice(0, max),
    total: sorted.length,
    note: `Showing the ${max} most prominent of ${sorted.length} property roots. Raise \`limit\` to see the rest.`,
  };
}

/** list_event_properties shows custom keys as `properties.<key>`; the MV stores the bare key. */
const PROPERTIES_PREFIX = /^properties\./;

export function registerPropertyValueTools(
  server: McpServer,
  { context, deps }: McpToolDeps
) {
  server.tool(
    'list_event_properties',
    'Lists what the events of a project can be filtered or broken down by. `columns` are built-in fields such as path, country and device; `properties` are custom keys, written as `properties.<key>` in report filters and breakdowns and without the prefix in query_events. Nested keys are grouped under their root, so `__query.utm_source` shows as `__query`; filters take the full key. Use it to find what a create_report breakdown or a query_events filter can use. Without eventName, a project with many events or keys may miss some. To see the values of a key use get_event_property_values with the full key, and for the event names use list_event_names.',
    {
      projectId: projectIdSchema(context),
      eventName: z
        .string()
        .optional()
        .describe(
          'Filter to a specific event name. Omit to list properties across all events.'
        ),
      limit: zLimit(DEFAULT_PROPERTY_LIMIT, MAX_PROPERTY_LIMIT),
    },
    async ({ projectId: inputProjectId, eventName, limit }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        // GROUP BY rather than DISTINCT so the epv_keys projection can serve
        // this (a multi-column DISTINCT cannot be matched against an
        // aggregating projection); `name` tie-breaks the ORDER BY so the
        // LIMIT window is deterministic. See listEventPropertiesCore.
        const rows = await chQuery<{
          property_key: string;
          event_name: string;
        }>(
          deps,
          sql`
            SELECT property_key, name as event_name
            FROM ${sql.id(TABLE_NAMES.event_property_values_mv)}
            WHERE project_id = ${sql.string(projectId)}${
              eventName ? sql` AND name = ${sql.string(eventName)}` : sql.empty
            }
            GROUP BY property_key, name
            ORDER BY property_key ASC, name ASC
            LIMIT ${sql.uint64(PROPERTY_KEY_SCAN_LIMIT)}
          `,
          CLIX_SESSION_TIMEZONE
        );
        return {
          ...(eventName ? { event_name: eventName } : {}),
          columns: EVENT_COLUMNS,
          ...compactPropertyKeys(rows, limit ?? DEFAULT_PROPERTY_LIMIT),
        };
      })
  );

  server.tool(
    'get_event_property_values',
    `Lists the distinct values that a custom property of one event has had, roughly newest first, such as every plan seen on subscription_created. Use it to find the exact value to filter by. It returns values without counts, ${DEFAULT_VALUE_LIMIT} by default. For the property keys use list_event_properties. Built-in fields such as country or browser are not properties: get_country_breakdown and get_device_breakdown rank those. An unknown event or key returns an empty list, not an error.`,
    {
      projectId: projectIdSchema(context),
      eventName: z
        .string()
        .describe(
          'The event name to look up property values for (e.g. "subscription_created")'
        ),
      propertyKey: z
        .string()
        .describe(
          'The property key to get values for (e.g. "plan", "status"). A leading "properties." is ignored.'
        )
        .transform((key) => key.replace(PROPERTIES_PREFIX, '')),
      limit: zLimit(DEFAULT_VALUE_LIMIT, MAX_VALUE_LIMIT),
    },
    async ({ projectId: inputProjectId, eventName, propertyKey, limit }) =>
      withErrorHandling(deps, async () => {
        const projectId = await resolveProjectId(deps, context, inputProjectId);
        const take = limit ?? DEFAULT_VALUE_LIMIT;
        // The MV holds one row per (property, value, day), so the same value
        // recurs across the window — dedupe before counting against the limit,
        // otherwise a single stable value can fill the whole response.
        const rows = await chQuery<{ value: string }>(
          deps,
          sql`
            SELECT property_value as value
            FROM ${sql.id(TABLE_NAMES.event_property_values_mv)}
            WHERE project_id = ${sql.string(projectId)}
              AND name = ${sql.string(eventName)}
              AND property_key = ${sql.string(propertyKey)}
            ORDER BY created_at DESC
            LIMIT ${sql.uint64(PROPERTY_VALUE_SCAN_LIMIT)}
          `,
          CLIX_SESSION_TIMEZONE
        );

        const distinct: string[] = [];
        const seen = new Set<string>();
        for (const row of rows) {
          if (seen.has(row.value)) {
            continue;
          }
          seen.add(row.value);
          distinct.push(row.value);
        }

        return {
          event: eventName,
          property: propertyKey,
          values: distinct.slice(0, take),
          total_distinct: distinct.length,
          ...(distinct.length > take
            ? {
                note: `Showing ${take} of ${distinct.length} distinct values. This property is high-cardinality, so it is a poor breakdown dimension. Raise \`limit\` if you need more.`,
              }
            : {}),
        };
      })
  );
}
