import { SIGNUP_URL } from './links';

/** One line and one button under a page title, for readers who never reach the end. */
export function SignupStrip({ location }: { location: string }) {
  return (
    <aside className="post-cta post-cta-top">
      <p>
        Web and product analytics without cookies. 10,000 events a month free,
        no credit card.
      </p>
      <a
        className="btn btn-primary"
        data-track="cta_clicked"
        data-cta="signup"
        data-location={location}
        href={SIGNUP_URL}
      >
        Start for free
      </a>
    </aside>
  );
}
