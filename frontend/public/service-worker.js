const CACHE_NAME = 'tb-v2';
const ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/assets/index.css',
  '/assets/index.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Ignore les requêtes non-GET et les appels API
  if (request.method !== 'GET' || url.origin !== self.location.origin) {
    return;
  }

  // Stratégie cache-first pour les assets statiques, network-first pour le reste
  if (ASSETS.some((a) => url.pathname === a || url.pathname.endsWith('.css') || url.pathname.endsWith('.js'))) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((resp) => {
        const clone = resp.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        return resp;
      })),
    );
    return;
  }

  // Pour les routes SPA (HTML), servir index.html depuis le cache
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).catch(() => caches.match('/index.html'));
    }),
  );
});
