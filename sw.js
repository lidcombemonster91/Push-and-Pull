// Offline-first app shell. Bump VERSION when shipping changes so clients refresh the cache.
const VERSION = 'pp-v27'; // keep in sync with BUILD in js/app.js
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/apple.css', 'css/iron.css', 'css/light.css', 'css/pink.css', 'js/app.js', 'js/store.js', 'js/logic.js', 'js/session.js', 'js/data.js', 'js/icons.js', 'js/i18n.js', 'js/i18n-en.js', 'fonts/barlow-condensed-700.woff2', 'fonts/barlow-condensed-800.woff2', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
// only this app's old caches (pp-v<number>): another app on the same GitHub Pages origin keeps its own (Codex H3-IR-06)
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^pp-v\d+$/.test(k) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // the update button's version check must reach the server, never a cached copy (Codex LB-05)
  if (url.pathname.endsWith('/sw.js')) return e.respondWith(fetch(req));
  // stale-while-revalidate: instant offline start, refresh in background
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      const net = fetch(req, { cache: 'no-cache' }).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
      if (hit) { net.catch(() => {}); return hit; }
      return (await net) || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
    })
  );
});
