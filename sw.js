// Offline-first app shell. Bump VERSION when shipping changes so clients refresh the cache.
const VERSION = 'pp-v35'; // keep in sync with BUILD in js/app.js
// Pose pictures (img/form) live apart from the app files, so one failed picture never blocks an update.
// Raise the number whenever a picture changes: the old cache is dropped and the pictures are fetched again.
const IMG_CACHE = 'pp-img-1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/apple.css', 'css/iron.css', 'css/light.css', 'css/pink.css', 'js/app.js', 'js/store.js', 'js/logic.js', 'js/session.js', 'js/data.js', 'js/icons.js', 'js/i18n.js', 'js/i18n-en.js', 'js/body-paths.js', 'js/form-images.js', 'fonts/barlow-condensed-700.woff2', 'fonts/barlow-condensed-800.woff2', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const shellRequests = () => SHELL.map((u) => new Request(u, { cache: 'reload' }));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(shellRequests())).then(() => self.skipWaiting()));
});
// only this app's old caches (pp-v<number>): another app on the same GitHub Pages origin keeps its own (Codex H3-IR-06)
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^pp-(v|img-)\d+$/.test(k) && k !== VERSION && k !== IMG_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/** A stored picture, else from the server (not the HTTP cache, which may still hold an old one); only good answers are kept. */
async function picture(cache, url) {
  const hit = await cache.match(url);
  if (hit) return hit;
  const res = await fetch(url, { cache: 'reload', signal: AbortSignal.timeout?.(8000) }); // ?. : older iOS has none
  if (res.ok) await cache.put(url, res.clone()).catch(() => {});
  return res;
}
// the page sends the list at every start; what is missing is fetched one by one, and tried again next time
self.addEventListener('message', (e) => {
  const list = e.data?.img;
  if (!Array.isArray(list)) return;
  e.waitUntil(caches.open(IMG_CACHE).then(async (cache) => {
    for (const u of list) {
      if (self.registration.installing || self.registration.waiting) break; // a new version waits for this to end: give way
      if (String(u).startsWith('img/form/')) await picture(cache, u).catch(() => {});
    }
  }));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // the update button's version check must reach the server, never a cached copy (Codex LB-05)
  if (url.pathname.endsWith('/sw.js')) return e.respondWith(fetch(req));
  if (url.pathname.includes('/img/form/')) return e.respondWith(caches.open(IMG_CACHE).then((c) => picture(c, req.url)));
  // Cache first, and the app files only ever change as one set: at install, or in refill() below. Refreshing them one by
  // one in the background mixed two versions when the signal dropped during a deploy, and the app then opened blank.
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (SHELL_URLS.has(url.pathname)) e.waitUntil(refill(cache));
      try { return await fetch(req, { cache: 'no-cache' }); } catch (_) {}
      return (req.mode === 'navigate' && (await cache.match('index.html'))) || Response.error();
    })
  );
});
// The phone cleared the cache: fetch the whole set again (addAll stores all of it or nothing).
const SHELL_URLS = new Set(SHELL.map((u) => new URL(u, self.location.href).pathname));
let refilling = null;
const refill = (cache) => (refilling ||= cache.addAll(shellRequests()).catch(() => {}).finally(() => { refilling = null; }));
