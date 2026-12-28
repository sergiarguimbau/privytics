import { buttonVariants } from './ui/button';
import { op } from '@/utils/op';

// The demo runs on its own address, so this has to name the real dashboard.
const SIGN_UP_URL =
  'https://app.privytics.com/onboarding?utm_source=demo&utm_medium=banner';

export function DemoBanner() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b bg-card px-4 py-2.5 lg:px-8">
      <p>
        <strong className="font-medium">
          This is a demo with made-up data from a shop that does not exist.
        </strong>{' '}
        <span className="text-muted-foreground">
          Open anything you like. Nothing can be changed.
        </span>
      </p>
      <a
        className={buttonVariants({ size: 'sm' })}
        href={SIGN_UP_URL}
        onClick={() => op.track('demo_signup_clicked')}
      >
        Start for free
      </a>
    </div>
  );
}
