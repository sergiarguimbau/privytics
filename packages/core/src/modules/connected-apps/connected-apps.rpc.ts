// Every query is the signed-in user's own grants: a shared client (one
// registration reused by many people) must never show or lose anyone else's.

import { z } from 'zod';
import { createTRPCRouter, protectedProcedure } from '../../rpc/base';

export const connectedAppsRouter = createTRPCRouter({
  list: protectedProcedure.query(({ ctx }) =>
    ctx.services.connectedApps.list(ctx.session.userId)
  ),

  revoke: protectedProcedure
    .input(z.object({ clientId: z.string().min(1) }))
    .mutation(({ input, ctx }) =>
      ctx.services.connectedApps.revoke(ctx.session.userId, input.clientId)
    ),
});
