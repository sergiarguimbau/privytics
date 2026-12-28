// Serves the pages of the newest article date that has arrived. See
// scripts/build.mjs, which writes them and lists which addresses get here.

import dates from '../out/_scheduled/dates.json';

// 08:00 in Madrid in winter.
const GO_LIVE = 'T07:00';

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url);
  if (url.pathname.startsWith('/_scheduled')) {
    return new Response('Not found', { status: 404 });
  }
  const now = new Date().toISOString();
  const live = dates.filter((date) => date + GO_LIVE <= now).at(-1);
  if (live && !url.pathname.startsWith('/api/')) {
    const page = new URL(`/_scheduled/${live}${url.pathname}`, url);
    const response = await env.ASSETS.fetch(new Request(page, request));
    if (response.status !== 404) {
      return response;
    }
  }
  return next();
}
