// Service worker: lets the platform be installed as an app and open the last loaded screens without a network.
// Built files are named after their content (main-XXXXXXXX.js, s/XXXXXXXX.js, app-XXXXXXXX.css): a name never changes meaning,
// so they are read from the device first (instant on a second visit). Everything else, the page itself included, comes from the
// network first (always the newest version when online), with the cached copy only as a fallback. Only this site's own GET
// requests are cached; data from the database is never cached here.
const CACHE = 'app-shell-v2';
const BUILT = /^\/(js\/(main-|s\/)[A-Z0-9]{8}\.js|css\/app-[A-Z0-9]{8}\.css)$/;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const save = (request, res) => {
  if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); }
  return res;
};

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (BUILT.test(url.pathname)) {
    event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request).then((res) => save(event.request, res))));
    return;
  }
  event.respondWith(fetch(event.request).then((res) => save(event.request, res))
    .catch(() => caches.match(event.request).then((hit) => hit || caches.match('/'))));
});
