import { z } from 'zod';
import { defineJob } from '../../jobs/define';
import { purgeAbandonedOAuthClients } from './connected-apps.service';

const OAUTH_CLIENT_PURGE_CRON = '20 4 * * *';

/** This module's fragment of the `cron` queue's jobs. */
export const connectedAppsCronJobs = {
  oauthClientPurge: defineJob({
    payload: z.null(),
    cron: { pattern: OAUTH_CLIENT_PURGE_CRON },
    handler: async ({ ctx }) => {
      const purged = await purgeAbandonedOAuthClients(ctx.db);
      ctx.logger.info({ purged }, 'Purged abandoned OAuth clients');
    },
  }),
};
