// Minimal service worker: caches only the app shell (HTML/JS/CSS/icons) so it opens fast.
// Lookups use ignoreVary: the preview server sends "Vary: Origin" and module scripts carry an Origin header.
// It NEVER caches API responses (/fhir, /auth, /oauth2): pet data and tokens stay out of the cache.
// Offline pet data is kept by the app itself (localStorage snapshot, wiped on sign-out).
// One cache per build: main.tsx registers /sw.js?v=<build id>.
const CACHE = `pets-app-${new URL(self.location.href).searchParams.get('v') ?? 'dev'}`;
const API_PREFIXES = ['/fhir', '/auth', '/oauth2'];
const STATIC = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png'];

// Precache the whole shell at install, including the hashed bundles referenced by index.html,
// so the app opens offline even if it was only visited once.
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const html = await (await fetch('/', { cache: 'no-cache' })).text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
    await cache.addAll([...STATIC, ...assets]);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || API_PREFIXES.some((p) => url.pathname.startsWith(p))) return;
  if (e.request.mode === 'navigate') {
    // Network first. Falls back to the cached shell when the network fails OR the server answers
    // with an error (Tailscale serve returns 502 when the app server on the computer is down).
    e.respondWith(
      fetch(e.request)
        .then(async (res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('/', copy));
            return res;
          }
          return (await caches.match('/', { ignoreVary: true })) ?? res;
        })
        .catch(() => caches.match('/', { ignoreVary: true }))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request, { ignoreVary: true }).then((hit) => hit ?? fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }))
  );
});
