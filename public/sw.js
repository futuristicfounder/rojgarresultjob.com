// Rojgar Result Job service worker: offline support (+ push notifications).
// Pages: network first (always fresh), cached copy when offline.
// Build files (/_astro/*): cache first (file names change on every build).
// OneSignal push handling (alerts for new jobs/results). Ignored if their CDN is unreachable.
try { importScripts('https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js'); } catch {}

const V = 'rrj-v1';
const PAGES = `${V}-pages`;
const ASSETS = `${V}-assets`;
const PRECACHE = ['/', '/offline/', '/favicon.svg', '/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(PAGES).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(V)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (/^\/(api|admin|admin-data)(\/|$)/.test(url.pathname)) return;

  if (url.pathname.startsWith('/_astro/')) {
    e.respondWith(
      caches.open(ASSETS).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  if (req.mode === 'navigate' || req.headers.get('accept')?.includes('text/html') || url.pathname === '/search.json') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(async () => (await caches.match(req)) || (await caches.match(req.url.replace(/\/?$/, '/'))) || (req.mode === 'navigate' ? caches.match('/offline/') : Response.error())),
    );
  }
});
