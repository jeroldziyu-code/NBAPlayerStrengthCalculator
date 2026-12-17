/* Offline-First PWA Service Worker for NBA Player Strength Calculator (PSI v1.4 / v1.5)
 * Strategy:
 *  - Cache-First (Immutable + Manifest-Pruned): /data/chunks/* and /assets/fonts/*
 *  - Network-First w/ Cache Fallback + Stale-Chunk Pruning: /data/manifest.json, /data/live_status.json, /data/rank_history.json
 *  - Network-First w/ Cache Fallback: App shell HTML / CSS / JS (prevents unhashed ES-module deploy skew online while staying 100% offline-capable)
 *  - Network-Only (Bypass): /api/*, non-GET requests, cross-origin media, Range requests (MP4 streaming)
 */

const CACHE_VERSION = 'psi-v14-v100-0';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const CHUNK_CACHE = `${CACHE_VERSION}-chunks`;
const LIVE_CACHE = `${CACHE_VERSION}-live`;
const ALL_CACHES = new Set([STATIC_CACHE, CHUNK_CACHE, LIVE_CACHE]);

const APP_SHELL_URLS = [
  './',
  './index.html',
  './game.html',
  './gameApp.js',
  './game.webmanifest',
  './native_env.js',
  './styles.css',
  './styles_pillars.css',
  './styles_game.css',
  './app.js',
  './dataStore.js',
  './router.js',
  './engine.js',
  './fitEngine.js',
  './pbpEngine.js',
  './liveMatchSim.js',
  './gameAudio.js',
  './gameFx.js',
  './simcastCourt.js',
  './arena3d.js',
  './packVault3d.js',
  './arenaGameplay.js',
  './cardDrag.js',
  './vendor/three/three.module.min.js',
  './vendor/three/GLTFLoader.js',
  './vendor/three/BufferGeometryUtils.js',
  './vendor/three/post/EffectComposer.js',
  './vendor/three/post/RenderPass.js',
  './vendor/three/post/Pass.js',
  './vendor/three/post/ShaderPass.js',
  './vendor/three/post/MaskPass.js',
  './vendor/three/post/UnrealBloomPass.js',
  './vendor/three/post/OutputPass.js',
  './vendor/three/post/CopyShader.js',
  './vendor/three/post/LuminosityHighPassShader.js',
  './vendor/three/post/OutputShader.js',
  './headshots.js',
  './teamLogos.js',
  './sim5v5.js',
  './i18n.js',
  './charts.js',
  './sharePrimitives.js',
  './shareCard.js',
  './shareLab.js',
  './views_dossier.js',
  './views_whatif.js',
  './views_extra.js',
  './views_sim.js',
  './views_rules.js',
  './views_pulse.js',
  './views_archive.js',
  './views_compare_ext.js',
  './views_draft.js',
  './views_broadcast.js',
  './views_gm.js',
  './views_essays.js',
  './workers/computeClient.js',
  './workers/compute.worker.js',
  './manifest.webmanifest',
  './favicon.svg',
  './lab/',
  './lab/index.html',
  './lab/redirect.js',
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

async function pruneStaleDataChunks(manifestResponse) {
  try {
    const mf = await manifestResponse.json();
    const active = new Set(
      Object.values(mf?.chunks || {}).map((rel) => `/data/${String(rel).replace(/^\/+/, '')}`)
    );
    if (!active.size) return;
    const chunkCache = await caches.open(CHUNK_CACHE);
    const keys = await chunkCache.keys();
    await Promise.all(
      keys
        .filter((req) => {
          const p = new URL(req.url).pathname;
          return p.includes('/data/chunks/') && !active.has(p);
        })
        .map((req) => chunkCache.delete(req))
    );
  } catch {
    // Non-critical cleanup; ignore parse failures
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.headers.has('range')) return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.endsWith('.mp4')) return;

  // 1. Immutable content-hashed data chunks, self-hosted WOFF2 fonts, team logos, 3D GLB models, game textures & archived WebP portraits -> Cache-First
  if (
    url.pathname.includes('/data/chunks/') ||
    url.pathname.includes('/assets/fonts/') ||
    url.pathname.includes('/assets/logos/') ||
    url.pathname.includes('/assets/portraits/') ||
    url.pathname.includes('/assets/models/') ||
    url.pathname.includes('/assets/game/') ||
    url.pathname.includes('/vendor/')
  ) {
    event.respondWith(
      caches.open(CHUNK_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && res.ok && res.status === 200) {
              event.waitUntil(cache.put(req, res.clone()));
            }
            return res;
          });
        })
      )
    );
    return;
  }

  // 2. Live status, manifest & rank history -> Network-First w/ cache fallback + stale chunk pruning
  if (url.pathname.includes('/data/')) {
    event.respondWith(
      caches.open(LIVE_CACHE).then((cache) =>
        fetch(req)
          .then((res) => {
            if (res && res.ok && res.status === 200) {
              const cacheKey = new Request(url.origin + url.pathname);
              event.waitUntil(cache.put(cacheKey, res.clone()));
              if (url.pathname.endsWith('/data/manifest.json')) {
                event.waitUntil(pruneStaleDataChunks(res.clone()));
              }
            }
            return res;
          })
          .catch(() => cache.match(new Request(url.origin + url.pathname)).then((m) => m || cache.match(req)))
      )
    );
    return;
  }

  // 3. App Shell (HTML / CSS / JS / SVG) -> Network-First w/ cache fallback (eliminates deploy split-brain)
  event.respondWith(
    caches.open(STATIC_CACHE).then((cache) =>
      fetch(req)
        .then((res) => {
          if (res && res.ok && res.status === 200) {
            event.waitUntil(cache.put(req, res.clone()));
          }
          return res;
        })
        .catch(() => cache.match(req).then((cached) => cached || (req.mode === 'navigate' ? cache.match(url.pathname.startsWith('/lab') ? './lab/index.html' : './index.html') : undefined)))
    )
  );
});
