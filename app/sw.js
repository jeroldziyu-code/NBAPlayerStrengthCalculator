/* Offline-First PWA Service Worker for NBA Player Strength Calculator (PSI v1.4)
 * Strategy:
 *  - Cache-First (Immutable): /data/chunks/* and /assets/fonts/* (content-hashed / static fonts)
 *  - Network-First w/ Cache Fallback: /data/manifest.json, /data/live_status.json, /data/rank_history.json
 *  - Stale-While-Revalidate: App shell HTML / CSS / JS / SVG / manifest
 *  - Network-Only (Bypass): /api/*, non-GET requests, cross-origin media, Range requests (MP4 streaming)
 */

const CACHE_VERSION = 'psi-v14-p4-1';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const CHUNK_CACHE = `${CACHE_VERSION}-chunks`;
const LIVE_CACHE = `${CACHE_VERSION}-live`;
const ALL_CACHES = new Set([STATIC_CACHE, CHUNK_CACHE, LIVE_CACHE]);

const APP_SHELL_URLS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './engine.js',
  './sim5v5.js',
  './i18n.js',
  './charts.js',
  './shareCard.js',
  './views_dossier.js',
  './views_whatif.js',
  './views_extra.js',
  './views_sim.js',
  './views_rules.js',
  './workers/computeClient.js',
  './workers/compute.worker.js',
  './manifest.webmanifest',
  './favicon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => !ALL_CACHES.has(k)).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.headers.has('range')) return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.endsWith('.mp4')) return;

  // 1. Immutable content-hashed data chunks & self-hosted WOFF2 fonts -> Cache-First
  if (url.pathname.includes('/data/chunks/') || url.pathname.includes('/assets/fonts/')) {
    event.respondWith(
      caches.open(CHUNK_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && res.ok && res.status === 200) {
              cache.put(req, res.clone());
            }
            return res;
          });
        })
      )
    );
    return;
  }

  // 2. Live status, manifest & rank history -> Network-First with cache fallback
  if (url.pathname.includes('/data/')) {
    event.respondWith(
      caches.open(LIVE_CACHE).then((cache) =>
        fetch(req)
          .then((res) => {
            if (res && res.ok && res.status === 200) {
              // Cache by pathname so query-string cache busters (?t=...) still resolve offline
              cache.put(new Request(url.origin + url.pathname), res.clone());
            }
            return res;
          })
          .catch(() => cache.match(new Request(url.origin + url.pathname)).then((m) => m || cache.match(req)))
      )
    );
    return;
  }

  // 3. App Shell (HTML / CSS / JS / SVG) -> Stale-While-Revalidate
  event.respondWith(
    caches.open(STATIC_CACHE).then((cache) =>
      cache.match(req).then((cached) => {
        const netPromise = fetch(req)
          .then((res) => {
            if (res && res.ok && res.status === 200) {
              cache.put(req, res.clone());
            }
            return res;
          })
          .catch(() => cached);
        return cached || netPromise;
      })
    )
  );
});
