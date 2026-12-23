// Flourish Service Worker — offline support
const CACHE_NAME = 'flourish-v1';

const STATIC_ASSETS = ['/', '/manifest.json'];

// ─── Install ────────────────────────────────────────────────────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

// ─── Activate ────────────────────────────────────────────────────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// ─── Fetch ─────────────────────────────────────────────────────────────────
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only same-origin GETs are cached. Posts, messages and edits go straight to
  // the network, so a failed send reaches the page as a failure, never as "sent".
  if (request.method !== 'GET' || url.origin !== location.origin) return;

  // ── POST detail pages — cache-first, fallback to offline page ──
  if (request.method === 'GET' && url.pathname.startsWith('/post/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (response.ok) cache.put(request, response.clone());
          return response;
        } catch {
          return new Response(
            `<html><body style="font-family:sans-serif;padding:2rem;text-align:center;color:#555">
              <h2>You're offline</h2>
              <p>This page isn't cached yet. Check your connection and try again.</p>
              <a href="/" style="color:#EA7000">Go home</a>
            </body></html>`,
            { headers: { 'Content-Type': 'text/html' } }
          );
        }
      })
    );
    return;
  }

  // ── Home / map — network-first with cache fallback ──
  if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/map')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (response.ok) cache.put(request, response.clone());
          return response;
        } catch {
          const cached = await cache.match(request);
          return cached || new Response('Offline', { status: 503 });
        }
      })
    );
    return;
  }

  // ── Static assets — cache-first ──
  if (request.method === 'GET') {
    event.respondWith(
      caches.match(request).then((cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) caches.open(CACHE_NAME).then((c) => c.put(request, response.clone()));
          return response;
        })
      )
    );
  }
});
