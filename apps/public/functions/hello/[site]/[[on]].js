// The short link in a personal email: /hello/acme.com/webflow opens the sign-up
// with that website filled in. Not a `_redirects` rule: Cloudflare leaves
// `:site` unreplaced in the query of an address on another domain.

export function onRequest({ params }) {
  const signUp = new URL('https://app.privytics.com/onboarding');
  signUp.searchParams.set('site', params.site);
  if (params.on?.[0]) {
    signUp.searchParams.set('on', params.on[0]);
  }
  signUp.searchParams.set('utm_source', 'email');
  return Response.redirect(signUp, 302);
}
