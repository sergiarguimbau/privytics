import { ABOUT_MD } from '../legal/content';
import { LegalPage } from '../legal/legal-page';
import { pageMetadata } from '../page-metadata';
import { ORGANIZATION } from '../structured-data';

const TITLE = 'What is Privytics? Cookieless web and product analytics';

export const metadata = {
  ...pageMetadata({
    path: '/about',
    title: TITLE,
    description:
      'Privytics is cookieless web and product analytics, run from Spain with data stored in the EU. What it does, who is behind it and its official addresses.',
  }),
  // The title already names the brand, so it skips the site's "| Privytics".
  title: { absolute: TITLE },
};

const ABOUT_PAGE = {
  '@context': 'https://schema.org',
  '@type': 'AboutPage',
  url: 'https://privytics.com/about',
  name: 'What is Privytics?',
  mainEntity: ORGANIZATION,
};

export default function Page() {
  return (
    <>
      <script
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD built from our own static content, never user input.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(ABOUT_PAGE) }}
        type="application/ld+json"
      />
      <LegalPage content={ABOUT_MD} signupLocation="about" />
    </>
  );
}
