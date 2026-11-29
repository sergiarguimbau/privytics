import { describe, expect, it } from 'bun:test';
import type { ServiceDeps } from '../../../../../services';
import type { McpAuthContext } from '../../auth';
import { resolveGscProjectId } from './connection';

const CONTEXT: McpAuthContext = {
  projectId: 'proj-abc',
  organizationId: 'org-1',
  clientType: 'read',
  canWrite: false,
};

function depsWith(connection: { siteUrl: string } | null) {
  return {
    config: { dashboardUrl: 'https://dash.example' },
    db: { gscConnection: { findUnique: async () => connection } },
  } as unknown as ServiceDeps;
}

describe('resolveGscProjectId', () => {
  it('points at the settings page when no site is connected', async () => {
    for (const connection of [null, { siteUrl: '' }]) {
      await expect(
        resolveGscProjectId(depsWith(connection), CONTEXT, undefined)
      ).rejects.toThrow('https://dash.example/org-1/proj-abc/settings/gsc');
    }
  });

  it('returns the project when a site is connected', async () => {
    const deps = depsWith({ siteUrl: 'sc-domain:example.com' });
    expect(await resolveGscProjectId(deps, CONTEXT, undefined)).toBe(
      'proj-abc'
    );
  });
});
