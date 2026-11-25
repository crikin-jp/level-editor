// Change this release when deploying a new set of app files.
const RELEASE = 'v1.0.1';
const scope = self.registration.scope;
const cachePrefix = 'level-editor/' + encodeURIComponent(scope) + '/';
const cacheName = cachePrefix + RELEASE;
const assets = [
  'index.html',
  'style.css',
  'app.js',
  'viewport.js',
  'model.js',
  'storage.js',
  'icons.js',
  'interaction.js',
  'scene/backdrop.js',
  'scene/models.js',
  'scene/geometry.js',
  'sample-stage.json',
  'godot-example.zip',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable.png',
  'apple-touch-icon.png',
].map((path) => new URL(path, scope).href);
const known = new Set(assets);
const entry = new URL('index.html', scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      // addAll writes the entire set atomically. A missing asset cancels installation.
      await cache.addAll(assets.map((url) => new Request(url, { cache: 'reload' })));
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'activate-update') {
    event.waitUntil(self.skipWaiting());
  } else if (event.data === 'check-offline' && event.ports[0]) {
    event.waitUntil(
      (async () => {
        try {
          const cache = await caches.open(cacheName);
          const entries = new Set((await cache.keys()).map((request) => request.url));
          event.ports[0].postMessage({ ready: assets.every((url) => entries.has(url)) });
        } catch {
          event.ports[0].postMessage({ ready: false });
        }
      })(),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  const key =
    request.mode === 'navigate' && (url.href === scope || url.href === entry) ? entry : url.href;
  if (!known.has(key)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName).catch(() => null);
      const cached = cache && (await cache.match(key).catch(() => null));
      if (cached) return cached;
      const response = await fetch(request);
      // A quota error during repair should not discard a usable network response.
      if (cache && response.ok) await cache.put(key, response.clone()).catch(() => {});
      return response;
    })(),
  );
});
