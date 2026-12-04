import {
  GlobeIcon,
  LaptopIcon,
  MessageCircleIcon,
  SparklesIcon,
} from 'lucide-react';
import type { ConsentTarget } from '@/integrations/auth/oauth-query';

/** Who receives the app's access, in the words the consent page used. */
export function oauthTargetLabel(target: ConsentTarget): string {
  if (target.kind === 'loopback') {
    return `An app on your computer (${target.host})`;
  }
  if (target.kind === 'chatgpt') {
    return 'ChatGPT';
  }
  return target.host;
}

// Fixed per kind: a registered `logo_uri` would hand the user's IP and user
// agent to whoever registered the client.
export function OAuthTargetIcon({ kind }: { kind: ConsentTarget['kind'] }) {
  if (kind === 'claude') {
    return (
      <div className="center-center size-12 shrink-0 rounded-xl bg-[#D97757] text-white">
        <SparklesIcon size={24} />
      </div>
    );
  }
  if (kind === 'chatgpt') {
    return (
      <div className="center-center size-12 shrink-0 rounded-xl bg-foreground text-background">
        <MessageCircleIcon size={24} />
      </div>
    );
  }
  const Icon = kind === 'loopback' ? LaptopIcon : GlobeIcon;
  return (
    <div className="center-center size-12 shrink-0 rounded-xl bg-def-200 text-muted-foreground">
      <Icon size={24} />
    </div>
  );
}
