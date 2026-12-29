import { LegalPage } from '../legal/legal-page';
import { pageMetadata } from '../page-metadata';

const TITLE = 'Why you got an email from us';

export const metadata = {
  ...pageMetadata({
    path: '/hello',
    title: TITLE,
    description:
      'Who wrote to you about your website, where we found your address, what we keep and how to make us stop.',
  }),
  // Only for people we wrote to: the emails link here.
  robots: { index: false, follow: true },
};

const CONTENT = `# Why you got an email from us

You run a website, and we thought Privytics could suit it, so we wrote to the contact address you publish. This page says what we know about you and how to make us stop.

## Making us stop

Reply "no" to the email, or write to [hello@privytics.com](mailto:hello@privytics.com). We will not write again. If you do nothing, you get one reminder at most.

## Who we are

Privytics is web and product analytics without cookies, run from Spain by Sergi Arguimbau Guarinos (tax ID ES43221590J), Carrer Isaac Newton, Edifici Disset, 3a planta, D-1, Parc Bit, 07120 Palma de Mallorca, Spain. There is more on [the about page](/about).

## What we know about you, and from where

- The address of your website, and what it says about itself.
- The contact address published on it, and the page where it appears.
- The name and country of the company behind it, from its own pages.
- Which analytics tools its home page loads, and how much they weigh. Any browser that opens the page can see this.
- Whether we wrote to you, and what you answered.

We found your website in a public list: Hacker News, Y Combinator, a directory of European products such as European Alternatives, Buy European or euro-stack, or the list of popular websites that Google publishes. We did not buy a list, and we do not pass yours to anyone except the company that runs our mailbox.

## How long we keep it

Six months after our last email, unless you become a customer. If you tell us to stop, we keep your address and nothing else, on the list of people we must not write to.

## The link in the email

It carries the name of your website, so that the sign-up form comes filled in. Opening it installs nothing and creates no account. Our own cookieless statistics count it as a visit, like any other page. The email itself has no tracking pixel, so we do not know whether you opened it.

## Your rights

We rely on our legitimate interest in offering a business tool to a business, at the address it publishes for contact. You can object at any time and give no reason. You can also ask to see, correct or delete what we have, at the same address. If you think we got this wrong, you can complain to the Spanish data protection agency ([aepd.es](https://www.aepd.es)) or to the one in your country.
`;

export default function Page() {
  return <LegalPage content={CONTENT} />;
}
