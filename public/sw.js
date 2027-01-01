/* Flightsie service worker: app-shell precache + network-first live data with offline fallback. */
const VERSION = 'v2';
const SHELL_CACHE = `flightsie-shell-${VERSION}`;
const DATA_CACHE = `flightsie-data-${VERSION}`;
const SHELL_URLS = [
  '/',
  '/places',
  '/history',
  '/settings',
  '/about',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];
const MAX_DATA_ENTRIES = 40;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.allSettled(SHELL_URLS.map((url) => cache.add(new Request(url, { cache: 'reload' }))));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('flightsie-') && key !== SHELL_CACHE && key !== DATA_CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

async function trimDataCache(cache) {
  const keys = await cache.keys();
  const excess = keys.length - MAX_DATA_ENTRIES;
  if (excess > 0) {
    await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
  }
}

async function networkFirstData(request) {
  const cache = await caches.open(DATA_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone()).then(() => trimDataCache(cache)).catch(() => {});
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request, { ignoreVary: true });
    if (cached) return cached;
    return new Response(
      JSON.stringify({ error: { code: 'OFFLINE', message: 'No network connection and no cached response.' } }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );
  }
}

async function networkFirstNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch {
    const byPath = await cache.match(request, { ignoreSearch: true });
    if (byPath) return byPath;
    const byRoot = await caches.match('/');
    if (byRoot) return byRoot;
    return new Response(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline · Flightsie</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#050a13;color:#f3f8ff;font-family:system-ui,sans-serif;padding:24px;text-align:center}p{color:#8da2bc;max-width:36ch}</style></head><body><main><h1>You&rsquo;re offline</h1><p>Flightsie needs a connection for live flights. Reconnect and try again — cached pages will return automatically.</p></main></body></html>',
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(SHELL_CACHE);
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirstData(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/airlines/') ||
    SHELL_URLS.includes(url.pathname)
  ) {
    event.respondWith(cacheFirst(request));
  }
});
