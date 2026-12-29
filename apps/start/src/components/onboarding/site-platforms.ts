import { type Framework, frameworks } from '@openpanel/sdk-info';

const GUIDES_URL = 'https://privytics.com/for';
const SCRIPT_FRAMEWORK_KEY = 'html';

export interface SitePlatform {
  key: string;
  name: string;
  /** Where the script goes, in the words the platform itself uses. */
  steps: string;
  note?: string;
  guide?: string;
}

/** Where a website keeps the code that runs on every page. */
export const SITE_PLATFORMS: SitePlatform[] = [
  {
    key: 'code',
    name: 'My own code',
    steps:
      'Paste it before </head> in the template every page shares, then deploy.',
    guide: `${GUIDES_URL}/script-tag`,
  },
  {
    key: 'gtm',
    name: 'Google Tag Manager',
    steps:
      'Tags → New → Custom HTML. Paste it, choose the trigger All Pages, save and submit.',
    note: 'Nothing to deploy, and pausing the tag removes it. Ad blockers stop Tag Manager, so visitors who use one are not counted; pasting it in the site itself counts more of them.',
  },
  {
    key: 'wordpress',
    name: 'WordPress',
    steps:
      'Install the free WPCode plugin, open Header & Footer, paste it in the Header box and save.',
    guide: `${GUIDES_URL}/wordpress`,
  },
  {
    key: 'webflow',
    name: 'Webflow',
    steps:
      'Site settings → Custom Code → Head Code. Paste it, save and publish.',
    note: 'Webflow needs a paid site plan for custom code.',
    guide: `${GUIDES_URL}/webflow`,
  },
  {
    key: 'shopify',
    name: 'Shopify',
    steps:
      'Online Store → Themes → Edit code → theme.liquid. Paste it on the line before </head> and save.',
    guide: `${GUIDES_URL}/shopify`,
  },
  {
    key: 'squarespace',
    name: 'Squarespace',
    steps:
      'Settings → Advanced → Code Injection → Header. Paste it and save.',
    note: 'Squarespace needs a Core plan or above for code injection.',
    guide: `${GUIDES_URL}/squarespace`,
  },
  {
    key: 'wix',
    name: 'Wix',
    steps:
      'Settings → Custom Code → Add Custom Code. Paste it, choose Head and All pages, and apply.',
    note: 'Wix needs a paid plan and your own domain for custom code.',
    guide: `${GUIDES_URL}/wix`,
  },
  {
    key: 'framer',
    name: 'Framer',
    steps:
      'Site Settings → Custom Code → End of <head> tag. Paste it and publish.',
    note: 'Framer needs a paid plan for custom code.',
    guide: `${GUIDES_URL}/framer`,
  },
  {
    key: 'ghost',
    name: 'Ghost',
    steps:
      'Settings → Advanced → Code injection → Site Header. Paste it and save.',
    guide: `${GUIDES_URL}/ghost`,
  },
];

const DEFAULT_PLATFORM = SITE_PLATFORMS[0]!;

/** Whether the guide's framework is installed by pasting the script tag. */
export const pastesScript = (framework: Framework) =>
  framework.key === SCRIPT_FRAMEWORK_KEY;

/** What a personal link's `on` preselects in the manual setup, if known. */
export function installTarget(on: string | undefined): {
  framework: Framework | undefined;
  platform: SitePlatform;
} {
  const platform = SITE_PLATFORMS.find((candidate) => candidate.key === on);
  const framework = frameworks.find(
    (candidate) => candidate.key === (platform ? SCRIPT_FRAMEWORK_KEY : on)
  );
  return { framework, platform: platform ?? DEFAULT_PLATFORM };
}
