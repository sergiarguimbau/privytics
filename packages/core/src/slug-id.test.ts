import { describe, expect, it, mock } from 'bun:test';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';
import type { ServiceDeps } from './services';
import {
  getId,
  RESERVED_ORGANIZATION_IDS,
  RESERVED_PROJECT_IDS,
} from './slug-id';

const MAX_ATTEMPTS = 10;
const FIXED_SESSION_KEY_SEGMENT = /session:([a-z_]+)[:'"`]/g;
const DASHBOARD_ROUTES_DIR = `${import.meta.dir}/../../../apps/start/src/routes`;
const ORGANIZATION_PARAM = '$organizationId';
/** What the route generator skips: a `-` file or folder, and type declarations. */
const IGNORED_ROUTE_FILE = /(^|\/)-|\.d\.ts$/;
/** A `/`, or a `.` that is not inside a `[.]` escape. */
const ROUTE_PART_SEPARATOR = /\/|\.(?![^[]*\])/;
const ROUTE_GROUP = /^\(.*\)$/;
const ROUTE_ESCAPE = /\[(.*?)\]/g;
const PATHLESS_ROUTE_TOKENS = new Set(['index', 'route']);

function isPathlessRoutePart(part: string): boolean {
  return (
    part.startsWith('_') ||
    ROUTE_GROUP.test(part) ||
    PATHLESS_ROUTE_TOKENS.has(part)
  );
}

/**
 * Each route file's URL segments: `_login.login.tsx` is `/login`,
 * `api/config.tsx` is `/api/config`, `ai_` is `/ai`, `sitemap[.]xml` is
 * `/sitemap.xml`; pathless `_x`, `(group)`, `index` and `route` parts are none.
 */
function dashboardRoutePaths(): string[][] {
  return [...new Glob('**/*.{ts,tsx}').scanSync(DASHBOARD_ROUTES_DIR)]
    .filter((file) => !IGNORED_ROUTE_FILE.test(file))
    .map((file) =>
      file
        .replace(/\.tsx?$/, '')
        .split(ROUTE_PART_SEPARATOR)
        .filter((part) => !isPathlessRoutePart(part))
        .map((part) => part.replace(/_$/, '').replace(ROUTE_ESCAPE, '$1'))
    );
}

/** The static segments right below `parent`; a `$param` segment is not one. */
function staticRouteSegmentsBelow(parent: string[]): Set<string> {
  const segments = new Set<string>();
  for (const path of dashboardRoutePaths()) {
    const isBelowParent = parent.every((part, index) => path[index] === part);
    const segment = path[parent.length];
    if (isBelowParent && segment && !segment.startsWith('$')) {
      segments.add(segment);
    }
  }
  return segments;
}

function fixedSessionKeySegmentsInSource(): Set<string> {
  const segments = new Set<string>();
  const sourceDir = import.meta.dir;
  for (const file of new Glob('**/*.ts').scanSync(sourceDir)) {
    if (file.endsWith('.test.ts')) {
      continue;
    }
    const source = readFileSync(`${sourceDir}/${file}`, 'utf8');
    for (const [, segment] of source.matchAll(FIXED_SESSION_KEY_SEGMENT)) {
      if (segment) {
        segments.add(segment);
      }
    }
  }
  return segments;
}

function dbWithTakenIds(isTaken: (id: string) => boolean) {
  const findUnique = mock(({ where }: { where: { id: string } }) =>
    Promise.resolve(isTaken(where.id) ? { id: where.id } : null)
  );
  const db = {
    dashboard: { findUnique },
    organization: { findUnique },
    project: { findUnique },
  } as unknown as ServiceDeps['db'];
  return { db, findUnique };
}

describe('getId', () => {
  it('returns the slug when it is free', async () => {
    const { db } = dbWithTakenIds(() => false);
    expect(await getId({ db }, 'dashboard', 'Overview')).toBe('overview');
  });

  it('suffixes a taken slug', async () => {
    const { db } = dbWithTakenIds((id) => id === 'overview');
    expect(await getId({ db }, 'dashboard', 'Overview')).toMatch(
      /^overview-\d{4}$/
    );
  });

  it('gives up after a bounded number of lookups', async () => {
    const { db, findUnique } = dbWithTakenIds(() => true);
    await expect(getId({ db }, 'dashboard', 'Overview')).rejects.toThrow(
      'Could not generate a unique dashboard id'
    );
    expect(findUnique).toHaveBeenCalledTimes(MAX_ATTEMPTS);
  });

  it('names a row after its table when the name has no slug', async () => {
    const { db } = dbWithTakenIds(() => false);
    for (const name of ['日本語サイト', '🚀🚀🚀', '...']) {
      expect(await getId({ db }, 'project', name)).toMatch(/^project-\d{4}$/);
      expect(await getId({ db }, 'organization', name)).toMatch(
        /^organization-\d{4}$/
      );
    }
  });

  it('never gives a project an id reserved by session buffer keys', async () => {
    const { db } = dbWithTakenIds(() => false);
    expect(await getId({ db }, 'project', 'Wallclock')).toMatch(
      /^wallclock-\d{4}$/
    );
  });

  it('never gives an organization the id of a top-level dashboard route', async () => {
    const { db } = dbWithTakenIds(() => false);
    expect(await getId({ db }, 'organization', 'Connected apps')).toMatch(
      /^connected-apps-\d{4}$/
    );
    expect(await getId({ db }, 'organization', 'Acme')).toBe('acme');
  });

  it('never gives a project the id of a static route under its organization', async () => {
    const { db } = dbWithTakenIds(() => false);
    expect(await getId({ db }, 'project', 'Settings')).toMatch(
      /^settings-\d{4}$/
    );
  });

  it('reserves every top-level dashboard route as an organization id', () => {
    const segments = staticRouteSegmentsBelow([]);
    expect(segments.has('login')).toBe(true);
    expect(segments.has('widget')).toBe(true);
    expect(
      [...segments].filter((segment) => !RESERVED_ORGANIZATION_IDS.has(segment))
    ).toEqual([]);
  });

  it('reserves every static route under an organization as a project id', () => {
    const segments = staticRouteSegmentsBelow([ORGANIZATION_PARAM]);
    expect(segments.has('settings')).toBe(true);
    expect(
      [...segments].filter((segment) => !RESERVED_PROJECT_IDS.has(segment))
    ).toEqual([]);
  });

  it('reserves every fixed segment of a session Redis key', () => {
    const segments = fixedSessionKeySegmentsInSource();
    expect(segments.size).toBeGreaterThan(0);
    expect(
      [...segments].filter((segment) => !RESERVED_PROJECT_IDS.has(segment))
    ).toEqual([]);
  });
});
