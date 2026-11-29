const familyApiOrigin = 'https://cuecircle-family-server.amylch2020.chatgpt.site';
const endpoints = new Map([
  ['/api/health', 'GET'],
  ['/api/groups', 'POST'],
  ['/api/groups/join', 'POST'],
  ['/api/me', 'GET'],
  ['/api/members', 'GET'],
  ['/api/me/status', 'PATCH'],
  ['/api/feed', 'GET'],
  ['/api/messages', 'POST'],
  ['/api/events', 'POST'],
  ['/api/session', 'DELETE'],
]);

function apiHeaders() {
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  };
}

function apiError(status, code, message) {
  return Response.json({ error: { code, message } }, { status, headers: apiHeaders() });
}

export default {
  async fetch(request, env) {
    const { pathname, search } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    const allowedMethod = endpoints.get(pathname);
    if (!allowedMethod) return apiError(404, 'NOT_FOUND', 'Endpoint not found.');
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: apiHeaders() });
    }
    if (request.method !== allowedMethod) {
      return apiError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
    }

    const upstreamUrl = new URL(familyApiOrigin);
    upstreamUrl.pathname = pathname;
    upstreamUrl.search = search;
    const headers = new Headers({ Accept: 'application/json' });
    for (const name of ['Authorization', 'Content-Type']) {
      const value = request.headers.get(name);
      if (value !== null) headers.set(name, value);
    }

    try {
      const upstream = await fetch(upstreamUrl, {
        method: request.method,
        headers,
        body: request.body,
        redirect: 'manual',
      });
      const contentType = upstream.headers.get('Content-Type');
      if ((upstream.status >= 300 && upstream.status < 400) || !contentType?.startsWith('application/json')) {
        await upstream.body?.cancel();
        return apiError(502, 'BAD_GATEWAY', 'The family server did not return an API response.');
      }

      const responseHeaders = new Headers(apiHeaders());
      responseHeaders.set('Content-Type', contentType);
      const retryAfter = upstream.headers.get('Retry-After');
      if (retryAfter) responseHeaders.set('Retry-After', retryAfter);
      return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
    } catch {
      return apiError(502, 'BAD_GATEWAY', 'The family server could not be reached.');
    }
  },
};
