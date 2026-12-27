import type { ComponentProps } from 'react';

// The dashboard (app.privytics.com) counts as another site on purpose: someone
// following a guide should not lose it.
const OTHER_SITE = /^https?:\/\/(?!(?:www\.)?privytics\.com(?:[/?#]|$))/;

/** Links that leave the site open in a new tab, so the reader keeps their place. */
export function MarkdownLink({ children, href, title }: ComponentProps<'a'>) {
  const opensNewTab = OTHER_SITE.test(href ?? '');
  return (
    <a
      href={href}
      rel={opensNewTab ? 'noopener' : undefined}
      target={opensNewTab ? '_blank' : undefined}
      title={title}
    >
      {children}
    </a>
  );
}
