import { z } from 'zod';
import { defineJob } from '../../jobs/define';
import {
  purgeAbandonedOAuthClients,
  purgeSupersededRefreshTokens,
} from './connected-apps.service';

const OAUTH_CLIENT_PURGE_CRON = '20 4 * * *';

/** This module's fragment of the `cron` queue's jobs. */
export const connectedAppsCronJobs = {
  oauthClientPurge: defineJob({
    payload: z.null(),
    cron: { pattern: OAUTH_CLIENT_PURGE_CRON },
    handler: async ({ ctx }) => {
      const tokens = await purgeSupersededRefreshTokens(ctx.db);
      const clients = await purgeAbandonedOAuthClients(ctx.db);
      ctx.logger.info(
        { tokens, clients },
        'Purged superseded OAuth refresh tokens and abandoned clients'
      );
    },
  }),
};
