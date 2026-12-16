/* Split-Bundle Data Loader & ES Module Web Worker Client (with seamless main-thread fallback) */

import { recalculatePool, recalculatePoolDetached, runMonteCarloRankIntervals } from '../engine.js';
import { registerHeadshotMatrix } from '../headshots.js';
import {
  runLeagueMonteCarlo,
  runMonteCarlo5v5,
  simulateRegularSeason,
} from '../sim5v5.js';

let worker = null;
let workerReady = false;
let workerFailed = false;
let workerInitPromise = null;
let nextReqId = 1;
const pending = new Map();
let latestRecomputeId = 0;
let recomputeInFlight = false;
let queuedRecompute = null;

function ensureWorker() {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./compute.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const msg = e.data || {};
      const entry = pending.get(msg.reqId);
      if (!entry) return;
      pending.delete(msg.reqId);
      if (msg.type === 'error') {
        entry.reject(new Error(msg.message || 'Worker error'));
      } else {
        entry.resolve(msg);
      }
    };
    worker.onerror = () => {
      workerFailed = true;
      workerReady = false;
      for (const entry of pending.values()) {
        entry.reject(new Error('Worker crashed; falling back to main thread'));
      }
      pending.clear();
      try { worker.terminate(); } catch { /* ignore */ }
      worker = null;
    };
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

function callWorker(payload) {
  const w = ensureWorker();
  if (!w) return Promise.reject(new Error('Worker unavailable'));
  const reqId = nextReqId++;
  return new Promise((resolve, reject) => {
    pending.set(reqId, { resolve, reject });
    w.postMessage({ ...payload, reqId });
  });
}

export function initComputeWorker(players, meta, lang = 'en') {
  workerReady = false;
  if (workerFailed || typeof Worker === 'undefined') return Promise.resolve(false);
  workerInitPromise = callWorker({ type: 'init', players, meta, lang })
    .then(() => {
      workerReady = true;
      return true;
    })
    .catch(() => {
      workerFailed = true;
      workerReady = false;
      return false;
    });
  return workerInitPromise;
}

export function syncWorkerLang(lang) {
  if (worker && workerReady && !workerFailed) {
    try { worker.postMessage({ type: 'setLang', lang }); } catch { /* ignore */ }
  }
}

export function applyCompactRankedRows(rows, byId, scope = 'alltime') {
  const ranked = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const p = byId.get(r[0]);
    if (!p) continue;
    p._rank = r[1];
    p._baseRank = scope === 'postmerger' ? (p.rpm || 0) : (p.r || 0);
    p._psi = r[2];
    p._ab = r[3];
    p._hn = r[4];
    p._pk = r[5];
    p._cm = r[6];
    p._mn = r[7];
    p._hraw = r[8];
    p._pkRaw = r[9];
    p._cmRaw = r[10];
    p._mnRaw = r[11];
    p._rings = r[12];
    p._fmvp = r[13];
    p._mvp = r[14];
    p._poElev = r[15];
    p._poElevQual = r[16] === 1;
    p._poMpEff = r[17];
    p._hasLive = r[18] === 1;
    p._hasEstPo = r[19] === 1;
    p._pct = r[20];
    p._delta = r[21];
    p._sn = r[22];
    p._to = r[23];
    ranked[i] = p;
  }
  return ranked.filter(Boolean);
}

/**
 * Compute full pool rankings off the main thread when Worker is ready.
 * Uses a 1-slot in-flight coalescing gate so rapid slider drags never queue up stale jobs inside the Worker.
 * Returns `{ stale: true }` if a newer request superseded this one.
 */
export async function computePoolAsync(players, byId, meta, weights, scope, includeLive, hasLivePlayoffs, maxYear) {
  const myToken = ++latestRecomputeId;
  if (workerInitPromise) {
    try { await workerInitPromise; } catch { /* fallback */ }
  }
  if (myToken !== latestRecomputeId) return { stale: true };

  if (workerReady && !workerFailed) {
    // Coalesce while a Worker recompute is already running: supersede any earlier queued job immediately
    if (recomputeInFlight) {
      if (queuedRecompute) {
        queuedRecompute.resolve({ stale: true });
      }
      return new Promise((resolve) => {
        queuedRecompute = {
          token: myToken,
          args: [players, byId, meta, weights, scope, includeLive, hasLivePlayoffs, maxYear],
          resolve,
        };
      });
    }

    recomputeInFlight = true;
    try {
      const msg = await callWorker({
        type: 'recompute',
        weights,
        scope,
        includeLive,
        hasLivePlayoffs,
        maxYear,
      });
      if (myToken !== latestRecomputeId) return { stale: true };
      const ranked = applyCompactRankedRows(msg.rows, byId, scope);
      return { stale: false, ranked, benchmarks: msg.benchmarks };
    } catch {
      // Fall through to synchronous main-thread fallback
    } finally {
      recomputeInFlight = false;
      if (queuedRecompute) {
        const next = queuedRecompute;
        queuedRecompute = null;
        if (next.token !== latestRecomputeId) {
          next.resolve({ stale: true });
        } else {
          computePoolAsync(...next.args).then(next.resolve);
        }
      }
    }
  }
  if (myToken !== latestRecomputeId) return { stale: true };
  const res = recalculatePool(players, weights, scope, includeLive, hasLivePlayoffs, {
    maxYear,
    honorKeys: meta?.honor_keys || null,
    honorAvail: meta?.honor_avail || null,
    completedSeason: meta?.completed_season || 2026,
  });
  return { stale: false, ranked: res.ranked, benchmarks: res.benchmarks };
}

/**
 * Compute an isolated, non-mutating pool snapshot (used by Visual Essays so dragging sliders
 * never mutates global STATE.players / STATE.byId).
 */
export function computePoolDetachedSync(players, meta, weights, scope = 'alltime', includeLive = true, hasLivePlayoffs = false, maxYear = null) {
  return recalculatePoolDetached(players, weights, scope, includeLive, hasLivePlayoffs, {
    maxYear,
    honorKeys: meta?.honor_keys || null,
    honorAvail: meta?.honor_avail || null,
    completedSeason: meta?.completed_season || 2026,
  });
}

export async function runMcAuditAsync(ranked, byId, meta, weights, includeLive, hasLivePlayoffs, opts) {
  if (workerInitPromise) {
    try { await workerInitPromise; } catch { /* fallback */ }
  }
  if (workerReady && !workerFailed) {
    try {
      const msg = await callWorker({
        type: 'mcAudit',
        rankedIds: ranked.map((p) => p.id),
        weights,
        includeLive,
        hasLivePlayoffs,
        opts,
      });
      const raw = msg.mc;
      const summary = raw.summary.map((s) => ({ ...s, player: byId.get(s.id) }));
      return {
        runs: raw.runs,
        jitter: raw.jitter,
        goatOdds: raw.goatOdds,
        byId: new Map(summary.map((s) => [s.id, s])),
        summary,
      };
    } catch {
      // Fallback below
    }
  }
  return runMonteCarloRankIntervals(ranked, weights, includeLive, hasLivePlayoffs, {
    ...opts,
    honorKeys: meta?.honor_keys || null,
    honorAvail: meta?.honor_avail || null,
    completedSeason: meta?.completed_season || 2026,
  });
}

export async function runSimSeriesMCAsync(odds, nTrials = 1000) {
  if (workerReady && !workerFailed) {
    try {
      const msg = await callWorker({ type: 'simSeriesMC', odds, nTrials });
      return msg.result;
    } catch { /* fallback */ }
  }
  return runMonteCarlo5v5(odds, nTrials);
}

export async function runSimSeasonAsync(leagueTeams, byId, opts, lang = 'en') {
  if (workerInitPromise) {
    try { await workerInitPromise; } catch { /* fallback */ }
  }
  if (workerReady && !workerFailed) {
    try {
      const msg = await callWorker({ type: 'simSeason', leagueTeams, opts, lang });
      return msg.result;
    } catch { /* fallback */ }
  }
  return simulateRegularSeason(leagueTeams, byId, opts);
}

export async function runSimLeagueMCAsync(leagueTeams, byId, opts, nTrials = 100, lang = 'en') {
  if (workerInitPromise) {
    try { await workerInitPromise; } catch { /* fallback */ }
  }
  if (workerReady && !workerFailed) {
    try {
      const msg = await callWorker({ type: 'simLeagueMC', leagueTeams, opts, nTrials, lang });
      return msg.result;
    } catch { /* fallback */ }
  }
  return runLeagueMonteCarlo(leagueTeams, byId, opts, nTrials);
}

/* ===================================================
   SPLIT-BUNDLE MANIFEST & IMMUTABLE CHUNK LOADER
   =================================================== */
export async function fetchInitialLeaderboardBundle(cacheBust = '') {
  const qs = cacheBust ? `?v=${encodeURIComponent(cacheBust)}` : '';
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const mResp = await fetch(`data/manifest.json${qs}`, { cache: 'no-cache' });
      if (!mResp.ok) throw new Error(`manifest.json HTTP ${mResp.status}`);
      const manifest = await mResp.json();
      const lbPath = manifest?.chunks?.leaderboard;
      if (!lbPath) throw new Error('manifest.json missing leaderboard chunk path');
      const hsPath = manifest?.chunks?.headshots;
      const [lbResp, hsResp] = await Promise.all([
        fetch(`data/${lbPath}`),
        hsPath ? fetch(`data/${hsPath}`).catch(() => null) : Promise.resolve(null),
      ]);
      if (!lbResp.ok) throw new Error(`leaderboard chunk HTTP ${lbResp.status}`);
      const [db, hsMatrix] = await Promise.all([
        lbResp.json(),
        hsResp && hsResp.ok ? hsResp.json().catch(() => null) : Promise.resolve(null),
      ]);
      if (hsMatrix) registerHeadshotMatrix(hsMatrix);
      return {
        db,
        manifest,
        hsMatrix,
        isSplit: true,
        seasonsLoaded: false,
      };
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }
  throw lastErr || new Error('Unable to load PSI split manifest bundle');
}

export async function hydrateSeasonsChunks(manifest, byId) {
  if (!manifest?.chunks) return false;
  const urls = [manifest.chunks.seasons_modern, manifest.chunks.seasons_classic].filter(Boolean);
  const payloads = await Promise.all(
    urls.map(async (u) => {
      const r = await fetch(`data/${u}`);
      if (!r.ok) throw new Error(`Chunk HTTP ${r.status}: ${u}`);
      return r.json();
    })
  );
  for (const mapObj of payloads) {
    for (const [pid, entry] of Object.entries(mapObj)) {
      const p = byId.get(pid);
      if (!p) continue;
      p.s = entry.s || [];
      if (entry.cd) p.cd = entry.cd;
      if (entry.pd) p.pd = entry.pd;
      if (entry.rm) p.rm = entry.rm;
      if (entry.hy) p.hy = entry.hy;
      if (entry.he) p.he = entry.he;
    }
  }
  return true;
}
