import type { MetadataRoute } from 'next';
import {
  getAllPosts,
  lastModified as postLastModified,
} from './blog/posts';
import { getAllEntries } from './for/entries';

// Built entirely from content on disk, so it is fully known at build time.
// Required by `output: 'export'`, and a no-op on any other target.
export const dynamic = 'force-static';

const BASE = 'https://privytics.com';

// lastmod dates are hand-maintained constants, never `new Date()`: a build
// that stamps "now" on every URL tells crawlers that everything changed on
// every deploy, and once Google proves lastmod dishonest it ignores it
// site-wide, taking the blog's real dates down too. Bump SITE_UPDATED when
// the home or /for copy materially changes, DOCS_UPDATED when /docs or any
// page under it does, and each legal date together with that document's "Last
// updated" line in app/legal/content.json.
const SITE_UPDATED = new Date('2026-12-29T00:00:00Z');
const PRIVACY_UPDATED = new Date('2026-12-29T00:00:00Z');
const TERMS_UPDATED = new Date('2026-11-16T00:00:00Z');
const DPA_UPDATED = new Date('2026-12-05T00:00:00Z');
const COOKIE_UPDATED = new Date('2026-11-17T00:00:00Z');
const DOCS_UPDATED = new Date('2026-12-29T00:00:00Z');

// Keep in sync with the routes under apps/public/app.
// /blog has no lastModified: it changes whenever a post does.
const ROUTES: { path: string; priority: number; lastModified?: Date }[] = [
  { path: '', priority: 1, lastModified: SITE_UPDATED },
  { path: '/about', priority: 0.8, lastModified: SITE_UPDATED },
  { path: '/docs', priority: 0.8, lastModified: DOCS_UPDATED },
  { path: '/docs/metrics', priority: 0.7, lastModified: DOCS_UPDATED },
  { path: '/docs/claude', priority: 0.7, lastModified: DOCS_UPDATED },
  { path: '/docs/chatgpt', priority: 0.7, lastModified: DOCS_UPDATED },
  { path: '/docs/cursor', priority: 0.7, lastModified: DOCS_UPDATED },
  { path: '/docs/mcp', priority: 0.7, lastModified: DOCS_UPDATED },
  { path: '/blog', priority: 0.8 },
  { path: '/for', priority: 0.8, lastModified: SITE_UPDATED },
  { path: '/privacy', priority: 0.5, lastModified: PRIVACY_UPDATED },
  { path: '/terms', priority: 0.5, lastModified: TERMS_UPDATED },
  { path: '/dpa', priority: 0.5, lastModified: DPA_UPDATED },
  { path: '/cookie', priority: 0.5, lastModified: COOKIE_UPDATED },
];

export default function sitemap(): MetadataRoute.Sitemap {
  // Blog posts take honest dates from their frontmatter.
  const staticRoutes: MetadataRoute.Sitemap = ROUTES.map(
    ({ path, priority, lastModified }) => ({
      url: `${BASE}${path}`,
      lastModified,
      changeFrequency: path === '' ? 'weekly' : 'monthly',
      priority,
    })
  );

  const posts: MetadataRoute.Sitemap = getAllPosts().map((post) => ({
    url: `${BASE}/blog/${post.slug}`,
    lastModified: new Date(`${postLastModified(post)}T00:00:00Z`),
    changeFrequency: 'monthly' as const,
    priority: 0.7,
  }));

  // Setup guides. High priority: these are the pages that rank for
  // "analytics for <framework>" and they are the entry point for most
  // non-brand search traffic.
  const guides: MetadataRoute.Sitemap = getAllEntries().map((entry) => ({
    url: `${BASE}/for/${entry.slug}`,
    lastModified: SITE_UPDATED,
    changeFrequency: 'monthly' as const,
    priority: 0.7,
  }));

  return [...staticRoutes, ...posts, ...guides];
}
