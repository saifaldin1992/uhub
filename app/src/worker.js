// uhub worker: serves the static app, a runtime config file, a health check, and security headers.
const SECURITY_HEADERS = (env) => ({
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'content-security-policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    `connect-src 'self' ${env.SUPABASE_URL} ${env.SUPABASE_URL.replace('https://', 'wss://')}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '),
});

// Built files are named after their content (scripts/build.js): a new version gets new names, so a browser may keep each one
// for a year without asking again. Everything else (the page, the brand, the service worker) is checked on every visit.
const BUILT = /^\/(js\/(main-|s\/)[A-Z0-9]{8}\.js|css\/app-[A-Z0-9]{8}\.css)$/;

function withHeaders(res, env, path = '') {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS(env))) out.headers.set(k, v);
  if (res.ok && BUILT.test(path)) out.headers.set('cache-control', 'public, max-age=31536000, immutable');
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/config.js') {
      const body = `window.UHUB_CONFIG = ${JSON.stringify({
        env: env.UHUB_ENV, supabaseUrl: env.SUPABASE_URL, supabaseKey: env.SUPABASE_PUBLISHABLE_KEY,
      })};`;
      return withHeaders(new Response(body, {
        headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' },
      }), env);
    }
    if (url.pathname === '/api/health') {
      return withHeaders(Response.json({ ok: true, env: env.UHUB_ENV }), env);
    }
    // an institution link (/<link name> or /<institution number>): the app reads the link and shows that institution's sign-in
    if (/^\/[a-z0-9][a-z0-9-]{2,29}\/?$/.test(url.pathname)) {
      return withHeaders(await env.ASSETS.fetch(new Request(new URL('/', url), request)), env);
    }
    return withHeaders(await env.ASSETS.fetch(request), env, url.pathname);
  },
};
