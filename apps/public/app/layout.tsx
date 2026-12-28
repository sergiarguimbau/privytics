import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Analytics } from './analytics';

// The home page leads with the brand: Google reads "privytics" as a typo of
// "privy tics", and this is the page that has to answer that search.
// The description sells the benefit instead of repeating the title. The banner
// claim is scoped to anonymous tracking and hedged with 'generally', matching
// the cookie policy.
const title = 'Privytics: privacy-first analytics, cookieless and EU-hosted';
const description =
  'No cookies, so anonymous tracking generally needs no consent banner. Funnels, retention and profiles, stored in the EU. 10,000 events a month free, no card.';

export const metadata: Metadata = {
  metadataBase: new URL('https://privytics.com'),
  title: {
    default: title,
    template: '%s | Privytics',
  },
  description,
  // './' resolves against metadataBase per route, giving every page a
  // self-referencing canonical. Deep pages that set absolute canonicals
  // (blog posts, /for guides) override this.
  alternates: { canonical: './' },
  applicationName: 'Privytics',
  icons: {
    // .ico first for browsers and crawlers that ignore SVG icons.
    icon: [
      { url: '/favicon.ico', sizes: '16x16 32x32' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
  openGraph: {
    type: 'website',
    url: 'https://privytics.com',
    siteName: 'Privytics',
    title,
    description,
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Privytics' }],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: ['/og.png'],
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: '#0c6b69',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
