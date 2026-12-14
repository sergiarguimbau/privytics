import { METRICS_DOCS_MD } from '../../legal/content';
import { LegalPage } from '../../legal/legal-page';
import { pageMetadata } from '../../page-metadata';

export const metadata = pageMetadata({
  path: '/docs/metrics',
  title: 'How bounce rate and sessions are measured',
  description:
    'How Privytics defines a session and a bounce, why a one-page visit is not always a bounce, and how GA4, Plausible, PostHog, Matomo and others count it.',
});

export default function Page() {
  return <LegalPage content={METRICS_DOCS_MD} />;
}
