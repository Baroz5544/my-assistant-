/* Personal AI Work Assistant — sw.js
   Service worker: the app shell is cached so the app works offline,
   but updates must reach the user promptly. Bump CACHE_NAME on every
   release. Pages load network-first; shell files (JS/CSS) use
   stale-while-revalidate; cross-origin requests (e.g. the prayer-times
   API) always go straight to the network and are never cached. */

const CACHE_NAME = 'work-assistant-v4';
const APP_SHELL = [
  './',
  'index.html',
  'styles.css?v=7',
  'app.js?v=7',
  'manifest.json',
  'icon.svg',
  'sample-tasks.csv'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_SHELL);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== CACHE_NAME; })
            .map(function (k) { return caches.delete(k); })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Prayer-times API and any other cross-origin request: network only.
  if (url.origin !== self.location.origin) return;
  // Pages: network first so a new deploy shows up right away, cache as fallback.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).then(function (response) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) { cache.put(event.request, copy); });
        return response;
      }).catch(function () { return caches.match(event.request); })
    );
    return;
  }
  // Shell files (JS/CSS): serve the cache at once, refresh it in the background.
  event.respondWith(
    caches.match(event.request).then(function (cached) {
      const network = fetch(event.request).then(function (response) {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(event.request, copy); });
        }
        return response;
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});
