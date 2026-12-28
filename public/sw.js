const CACHE_PREFIX = 'forkwise-shell-';
const CACHE_VERSION = '__SW_VERSION__';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;
const NAVIGATION_TIMEOUT_MS = 4000;
const BASE_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
];
const PRECACHE_ASSETS = /* __SW_PRECACHE_ASSETS__ */ [];
const SHELL_ASSETS = Array.from(
  new Set([
    ...BASE_SHELL_ASSETS,
    ...(Array.isArray(PRECACHE_ASSETS) ? PRECACHE_ASSETS : []),
  ])
);

function shouldBypassCache(url) {
  if (url.origin !== self.location.origin) return true;
  const p = url.pathname;
  if (p.startsWith('/api/')) return true;
  if (p.startsWith('/stockfish/')) return true;
  if (p.endsWith('.wasm') || p.endsWith('.onnx')) return true;
  return false;
}

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Navigation network timeout'));
    }, timeoutMs);
    fetch(request).then(
      (res) => {
        clearTimeout(timer);
        resolve(res);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (shouldBypassCache(url)) return;

  // Network-first with timeout for HTML navigation so users receive fresh builds,
  // with reliable fallback to the cached app shell when offline or slow.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS)
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return res;
        })
        .catch(() =>
          caches
            .match('/index.html')
            .then((cached) => cached || caches.match('/'))
            .then(
              (fallback) =>
                fallback ||
                new Response('Offline', {
                  status: 503,
                  headers: { 'Content-Type': 'text/plain' },
                })
            )
        )
    );
    return;
  }

  // Cache-first for same-origin static shell assets.
  event.respondWith(
    caches
      .match(request)
      .then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res.ok && res.type === 'basic') {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return res;
          })
      )
      .catch(
        () =>
          new Response('Offline', {
            status: 503,
            headers: { 'Content-Type': 'text/plain' },
          })
      )
  );
});
