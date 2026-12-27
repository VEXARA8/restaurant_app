/* Short free address entry: serves the live restaurant site under this host. */
const ORIGIN = 'https://restaurant-platform.alradwan.workers.dev';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const target = new URL(url.pathname + url.search, ORIGIN);
    const headers = new Headers(request.headers);
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', url.protocol.replace(':', ''));
    const init = { method: request.method, headers, redirect: 'manual' };
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = request.body;
      init.duplex = 'half';
    }
    const response = await fetch(target, init);
    const out = new Headers(response.headers);
    const location = out.get('location');
    if (location) {
      try {
        const loc = new URL(location, ORIGIN);
        if (loc.origin === ORIGIN) out.set('location', url.origin + loc.pathname + loc.search + loc.hash);
      } catch {}
    }
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers: out });
  },
};
