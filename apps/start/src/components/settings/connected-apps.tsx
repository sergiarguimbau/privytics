import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { PlugIcon } from 'lucide-react';
import { useRef } from 'react';
import { toast } from 'sonner';
import {
  OAuthTargetIcon,
  oauthTargetLabel,
} from '@/components/auth/oauth-target';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Widget, WidgetBody, WidgetHead } from '@/components/widget';
import { clientConsentTarget } from '@/integrations/auth/oauth-query';
import { handleError, useTRPC } from '@/integrations/trpc/react';
import { showConfirm } from '@/modals';
import type { RouterOutputs } from '@/trpc/client';
import { formatDateTime, timeAgo } from '@/utils/date';

type ConnectedApp = RouterOutputs['connectedApps']['list'][number];

export default function ConnectedApps() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: apps } = useSuspenseQuery(
    trpc.connectedApps.list.queryOptions()
  );
  const titleRef = useRef<HTMLSpanElement>(null);
  const revoke = useMutation(
    trpc.connectedApps.revoke.mutationOptions({
      onSuccess: async () => {
        toast('App disconnected');
        await queryClient.invalidateQueries(
          trpc.connectedApps.list.pathFilter()
        );
      },
      onError: handleError,
      // On success the Disconnect button left with its row.
      onSettled: () => titleRef.current?.focus(),
    })
  );

  return (
    <Widget className="w-full max-w-screen-md">
      <WidgetHead>
        <span className="title" ref={titleRef} tabIndex={-1}>
          Connected apps
        </span>
      </WidgetHead>
      <WidgetBody className="col gap-4">
        <p className="text-muted-foreground text-sm">
          Apps you allowed to use your Privytics account, such as Claude or
          ChatGPT. Disconnecting one ends its access right away. Resetting your
          password or turning two-factor authentication on or off disconnects
          all of them.
        </p>
        {apps.length === 0 ? (
          <EmptyState
            description="When you connect Claude, ChatGPT or another assistant to Privytics, it shows up here."
            icon={PlugIcon}
            title="No connected apps"
            variant="inline"
          />
        ) : (
          <ul className="col gap-3">
            {apps.map((app) => (
              <ConnectedAppRow
                app={app}
                disconnecting={
                  revoke.isPending &&
                  revoke.variables?.clientId === app.clientId
                }
                key={app.clientId}
                onDisconnect={() => revoke.mutate({ clientId: app.clientId })}
              />
            ))}
          </ul>
        )}
      </WidgetBody>
    </Widget>
  );
}

function ConnectedAppRow({
  app,
  disconnecting,
  onDisconnect,
}: {
  app: ConnectedApp;
  disconnecting: boolean;
  onDisconnect: () => void;
}) {
  const target = clientConsentTarget(
    app.redirectUris[0] ?? null,
    app.redirectUris
  );
  const label = oauthTargetLabel(target);
  // Two loopback clients share a label; only the name they registered tells them apart.
  const appDescription = app.name ? `${label} ("${app.name}")` : label;

  return (
    <li className="col sm:row gap-3 rounded-md border border-border p-4 sm:items-center sm:gap-4">
      <div className="row min-w-0 flex-1 items-center gap-4">
        <OAuthTargetIcon kind={target.kind} />
        <div className="col min-w-0 flex-1 gap-0.5">
          <div className="break-words font-medium">{label}</div>
          {app.name && (
            <div className="line-clamp-2 break-words text-muted-foreground text-sm">
              Name given by the app: {app.name}
            </div>
          )}
          <div className="text-muted-foreground text-sm">
            Connected {formatDateTime(app.connectedAt)}
            {app.lastRefreshAt &&
              ` · Last active ${timeAgo(app.lastRefreshAt)}`}
          </div>
        </div>
      </div>
      <Button
        aria-label={`Disconnect ${appDescription}`}
        className="self-start text-destructive sm:self-auto"
        loading={disconnecting}
        onClick={() =>
          showConfirm({
            title: 'Disconnect this app?',
            text: `${appDescription} loses access to your Privytics account right away. You can connect it again later from the app.`,
            confirmLabel: 'Disconnect',
            onConfirm: onDisconnect,
          })
        }
        size="sm"
        variant="outline"
      >
        Disconnect
      </Button>
    </li>
  );
}
