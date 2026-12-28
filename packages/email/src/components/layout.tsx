import {
  Body,
  Container,
  Font,
  Html,
  Img,
  Section,
  Tailwind,
} from '@react-email/components';
import type React from 'react';
import { IS_SELF_HOSTED } from '../self-hosted';
import { Footer } from './footer';

const LOGO_URL = IS_SELF_HOSTED
  ? `${process.env.DASHBOARD_URL}/logo192.png`
  : 'https://privytics.com/logo.png';

type Props = {
  children: React.ReactNode;
  unsubscribeUrl?: string;
};

export function Layout({ children, unsubscribeUrl }: Props) {
  return (
    <Html>
      <Tailwind>
        <head>
          <Font
            fallbackFontFamily="Helvetica"
            fontFamily="Geist"
            fontStyle="normal"
            fontWeight={400}
            webFont={{
              url: 'https://cdn.jsdelivr.net/npm/@fontsource/geist-sans@5.0.1/files/geist-sans-latin-400-normal.woff2',
              format: 'woff2',
            }}
          />

          <Font
            fallbackFontFamily="Helvetica"
            fontFamily="Geist"
            fontStyle="normal"
            fontWeight={500}
            webFont={{
              url: 'https://cdn.jsdelivr.net/npm/@fontsource/geist-sans@5.0.1/files/geist-sans-latin-500-normal.woff2',
              format: 'woff2',
            }}
          />
        </head>
        <Body className="mx-auto my-auto bg-[#fff] font-sans">
          <Container
            className="mx-auto my-[40px] max-w-[600px] border-transparent md:border-[#E8E7E1]"
            style={{ borderStyle: 'solid', borderWidth: 1 }}
          >
            <Section className="p-6">
              <Img
                alt="Privytics"
                height="80"
                src={LOGO_URL}
                style={{ borderRadius: 4 }}
                width="80"
              />
            </Section>
            <Section className="p-6">{children}</Section>
            <Footer unsubscribeUrl={unsubscribeUrl} />
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
}
