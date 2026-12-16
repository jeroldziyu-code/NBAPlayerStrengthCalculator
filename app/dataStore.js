/* Unified 4-Tier Progressive Data Store & Basketball Intelligence Analytics (NBA PSI v3.0)
 * Consolidates root split-bundle chunk loading with Intelligence Lab analytics:
 *   Tier 0: manifest.json + live_pulse.json + live_status.json + rank_history.json (~23.4 KiB gz)
 *   Tier 1: leaderboard.<hash>.json + headshots.<hash>.json (~415 KiB gz)
 *   Tier 2: seasons_modern.<hash>.json + seasons_classic.<hash>.json (27,506 seasons, ~1.25 MiB gz)
 *   Tier 3: aging_curves.json + lazy share studios + 4:30 stop-motion film
 */

import {
  cloneWeights,
  computeOfficialSeasonA,
  recalculatePoolDetached,
} from './engine.js';
import { registerHeadshotMatrix } from './headshots.js';

const headshotReadyListeners = new Set();
let headshotsHydrated = false;

export function onHeadshotsReady(fn) {
  if (typeof fn !== 'function') return () => {};
  if (headshotsHydrated) {
    try { fn(); } catch { /* ignore */ }
  }
  headshotReadyListeners.add(fn);
  return () => headshotReadyListeners.delete(fn);
}

export function markHeadshotsHydrated(matrixPayload) {
  if (matrixPayload) registerHeadshotMatrix(matrixPayload);
  headshotsHydrated = true;
  for (const fn of headshotReadyListeners) {
    try { fn(); } catch { /* ignore */ }
  }
}

async function fetchFreshJson(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status} fetching ${url}`);
  return r.json();
}

let pulsePromise = null;
export function fetchPulseTier0(forceRefresh = false) {
  if (!forceRefresh && pulsePromise) return pulsePromise;
  const bust = Date.now();
  pulsePromise = fetchFreshJson(`data/live_pulse.json?v=${bust}`).catch((err) => {
    pulsePromise = null;
    throw err;
  });
  return pulsePromise;
}

let agingPromise = null;
export function fetchAgingTier3() {
  if (agingPromise) return agingPromise;
  const bust = Date.now();
  agingPromise = fetchFreshJson(`data/aging_curves.json?v=${bust}`).catch((err) => {
    agingPromise = null;
    throw err;
  });
  return agingPromise;
}

/* ===================================================
   POSITIONAL BUCKETS, ARCHETYPES, TWINS & FORECASTER
   =================================================== */
export function posBucketOf(pos) {
  const p = String(pos || '').toUpperCase();
  if (p.startsWith('C')) return 'C';
  if (p.includes('G') && !p.startsWith('F') && !p.startsWith('C')) return 'G';
  return 'F';
}

export function buildPositionalDimPools(ranked) {
  const posPools = { G: [], F: [], C: [] };
  for (const p of ranked || []) {
    if ((p.sn || 0) < 3 || (p.mp || 0) < 2500 || !Array.isArray(p.pd)) continue;
    const b = posBucketOf(p.pos);
    posPools[b].push(p.pd);
  }
  const sortedDimPools = { G: [], F: [], C: [] };
  for (const b of ['G', 'F', 'C']) {
    for (let d = 0; d < 5; d++) {
      sortedDimPools[b][d] = posPools[b].map((arr) => arr[d] || 0).sort((a, x) => a - x);
    }
  }
  return sortedDimPools;
}

export function buildAllSeasonsIndex(ranked, weights, hasLivePo = false) {
  const allSeasons = [];
  for (const p of ranked || []) {
    const ringYears = new Set((p.rm || []).map((r) => r[0]));
    const ss = p.s || [];
    for (let i = 0; i < ss.length; i++) {
      const s = ss[i];
      const dims = Array.isArray(s[18]) && s[18].length === 5
        ? s[18].map((v) => (v == null ? 0 : v / 10))
        : (p.cd || [0, 0, 0, 0, 0]);
      const rsZ = s[12] || 0;
      const poZ = s[5] > 0 ? (s[14] || 0) : null;
      const seasonA = computeOfficialSeasonA(s, weights, hasLivePo);
      const twoWay = 0.52 * (dims[0] + dims[3]) / 2 + 0.48 * dims[1];
      allSeasons.push({
        pid: p.id,
        n: p.n,
        rank: p._rank,
        psi: p._psi,
        y: s[0],
        ph: s[1],
        tm: s[2],
        g: s[3],
        mp: s[4],
        poMp: s[5],
        ppg: s[6],
        rpg: s[7],
        apg: s[8],
        ts: s[9],
        rsZ,
        poZ,
        rts: s[16] || 0,
        liveProg: s[17] || 0,
        estPo: s[19] || 0,
        gs: s[20] ?? null,
        pos: s[21] || p.pos || 'F',
        dims,
        a: seasonA,
        twoWay,
        wonRing: ringYears.has(s[0]),
      });
    }
  }
  return allSeasons;
}

export function computePositionalPercentiles(player, sortedDimPools) {
  const b = posBucketOf(player?.pos);
  const pools = sortedDimPools?.[b];
  const dims = player?.pd || [0, 0, 0, 0, 0];
  if (!pools) return [50, 50, 50, 50, 50];
  return dims.map((val, d) => {
    const arr = pools[d] || [];
    if (!arr.length) return 50;
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] <= val) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(1, Math.min(99, Math.round((lo / arr.length) * 100)));
  });
}

export function classifyPlayerArchetype(player) {
  const d = player?.pd || [0, 0, 0, 0, 0];
  const [scr, def, ply, off, reb] = d;
  const b = posBucketOf(player?.pos);

  if (b === 'C') {
    if (ply >= 1.5 && off >= 2.0) return { en: 'Point-Center Offensive Hub', zh: '组织中锋进攻中枢', tone: 'blue' };
    if (def >= 1.9 && scr >= 1.8) return { en: 'Two-Way Paint Dominator', zh: '攻防一体内线霸主', tone: 'gold' };
    if (def >= 1.8 && reb >= 1.5) return { en: 'Rim-Protecting Anchor', zh: '护框防守定海神针', tone: 'blue' };
    if (scr >= 1.8 && off >= 1.5) return { en: 'Interior Scoring Force', zh: '内线得分重锤', tone: 'red' };
    return { en: 'Glass-Cleaning Big', zh: '蓝领篮板内线', tone: 'neutral' };
  }
  if (b === 'G') {
    if (scr >= 2.2 && def >= 1.5) return { en: 'Two-Way Superstar Guard', zh: '攻防一体超级后卫', tone: 'gold' };
    if (ply >= 2.2 && off >= 1.8) return { en: 'Heliocentric Floor General', zh: '持球大核球场指挥官', tone: 'blue' };
    if (scr >= 2.0 && off >= 2.0 && def < 0.8) return { en: 'Off-Ball Gravity / Shot Creator', zh: '无球空间牵制与投射引擎', tone: 'red' };
    if (def >= 1.5 && ply >= 1.0) return { en: 'Perimeter Stopper & Connector', zh: '外线铁闸与串联后卫', tone: 'blue' };
    if (scr >= 1.3) return { en: 'Shot-Creating Combo Guard', zh: '自主进攻双能卫', tone: 'red' };
    return { en: '3&D Backcourt Role Guard', zh: '3D 功能型后卫', tone: 'neutral' };
  }
  if (scr >= 2.0 && def >= 1.5 && ply >= 1.4) return { en: 'All-Around Point Forward', zh: '全能组织前锋', tone: 'gold' };
  if (scr >= 2.0 && def >= 1.5) return { en: 'Two-Way Wing / Forward Force', zh: '攻防一体锋线巨星', tone: 'gold' };
  if (def >= 1.7 && reb >= 1.2) return { en: 'Switchable Defensive Anchor', zh: '换防型防守铁闸', tone: 'blue' };
  if (scr >= 1.8 && off >= 1.6) return { en: 'Three-Level Scoring Wing', zh: '三威胁全能得分锋线', tone: 'red' };
  if (ply >= 1.4) return { en: 'Playmaking Wing Connector', zh: '策应串联锋线', tone: 'blue' };
  return { en: 'Versatile 3&D Wing', zh: '全能 3D 锋线', tone: 'neutral' };
}

export function findStatisticalTwins(targetPlayer, ranked, limit = 5) {
  if (!targetPlayer || !Array.isArray(targetPlayer.pd)) return [];
  const td = targetPlayer.pd;
  const tb = posBucketOf(targetPlayer.pos);
  const scored = [];
  for (const p of ranked || []) {
    if (p.id === targetPlayer.id || !Array.isArray(p.pd) || (p.sn || 0) < 3) continue;
    let distSq = 0;
    const w = [1.15, 1.15, 1.05, 1.0, 0.9];
    for (let i = 0; i < 5; i++) {
      const diff = (td[i] || 0) - (p.pd[i] || 0);
      distSq += w[i] * diff * diff;
    }
    const posPen = posBucketOf(p.pos) === tb ? 0 : 0.42;
    const dist = Math.sqrt(distSq) + posPen;
    const simPct = Math.max(45, Math.min(99, Math.round(100 * Math.exp(-dist * 0.16))));
    scored.push({ player: p, dist, simPct });
  }
  scored.sort((a, b) => a.dist - b.dist);
  return scored.slice(0, limit);
}

export function forecastActiveCareer(player, agingData, ranked, maxFutureYrs = 8) {
  if (!player || !agingData) return null;
  const completed = (player.s || []).filter((s) => !(s[17] > 0)).slice().sort((a, b) => a[0] - b[0]);
  const live = (player.s || []).filter((s) => s[17] > 0);
  const all = [...completed, ...live];
  if (!all.length) return null;

  const curCareerYr = all.length;
  const lastYr = all[all.length - 1][0];
  const recent = all.slice(-3);
  const recentA = recent.reduce((acc, s) => acc + ((s[5] > 0 ? 0.42 * (s[12] || 0) + 0.58 * (s[14] || 0) : (s[12] || 0) * 0.9)), 0) / recent.length;
  const peakA = Math.max(...all.map((s) => (s[5] > 0 ? 0.42 * (s[12] || 0) + 0.58 * (s[14] || 0) : (s[12] || 0) * 0.9)));
  const tier = peakA >= 2.2 ? 'superstar' : peakA >= 1.1 ? 'allstar' : peakA >= 0.0 ? 'starter' : 'role';
  const tierTable = agingData.tiers?.[tier] || agingData.overall || {};

  const horizon = Math.max(1, Math.min(maxFutureYrs, 20 - curCareerYr));
  const points = [{ yr: lastYr, cy: curCareerYr, p10: recentA, p50: recentA, p90: recentA }];

  let a10 = recentA;
  let a50 = recentA;
  let a90 = recentA;
  let surv = 1.0;

  for (let step = 1; step <= horizon; step++) {
    const cy = Math.min(20, curCareerYr + step - 1);
    const row = tierTable[String(cy)] || agingData.overall?.[String(cy)] || { p10: -0.5, p25: -0.25, p50: -0.1, p75: 0.08, p90: 0.25, ret: 0.85 };
    surv *= Math.max(0.55, Math.min(0.99, row.ret ?? 0.88));
    a50 = Math.max(-1.0, Math.min(4.8, a50 + row.p50 * 0.72));
    a10 = Math.max(-1.2, Math.min(a50 - 0.12, a10 + (row.p25 * 0.75 + row.p10 * 0.25) * 0.68));
    a90 = Math.max(a50 + 0.12, Math.min(5.0, a90 + (row.p75 * 0.75 + row.p90 * 0.25) * 0.55));
    points.push({
      yr: lastYr + step,
      cy: curCareerYr + step,
      p10: Number(a10.toFixed(2)),
      p50: Number(a50.toFixed(2)),
      p90: Number(a90.toFixed(2)),
      surv: Number(surv.toFixed(2)),
    });
  }

  const projectFinalPsi = (key, honorMult) => {
    let addPsi = 0;
    for (let i = 1; i < points.length; i++) {
      const av = points[i][key];
      const wSurv = points[i].surv ?? 0.85;
      if (av > 0.3) {
        addPsi += wSurv * (av * 0.88 + Math.max(0, av - 1.4) * 1.15 * honorMult);
      }
    }
    const raw = player._psi + addPsi * Math.max(0.28, (96 - player._psi) / 65);
    return Number(Math.min(97.5, Math.max(player._psi, raw)).toFixed(2));
  };

  const psiP10 = projectFinalPsi('p10', 0.45);
  const psiP50 = projectFinalPsi('p50', 1.0);
  const psiP90 = projectFinalPsi('p90', 1.55);

  const rankOfPsi = (val) => {
    let rk = 1;
    for (const p of ranked || []) {
      if (p.id !== player.id && p._psi > val) rk++;
    }
    return rk;
  };

  return {
    tier,
    curCareerYr,
    points,
    psiNow: player._psi,
    rankNow: player._rank,
    psiP10,
    psiP50,
    psiP90,
    rankP10: rankOfPsi(psiP10),
    rankP50: rankOfPsi(psiP50),
    rankP90: rankOfPsi(psiP90),
  };
}

/**
 * Build a unified read-only data facade for migrated Intelligence Lab views so they
 * operate directly over the shared root STATE without duplicating memory or mutating byId.
 */
export function buildUnifiedDataFacade(state) {
  const db = state.db;
  const players = db?.players || [];
  const hasLivePo = Boolean(db?.meta?.live?.has_live_playoffs);
  return {
    db,
    manifest: state.manifest,
    pulse: state.pulse,
    aging: state.aging,
    players,
    byId: state.byId,
    ranked: state.ranked || [],
    benchmarks: state.benchmarks,
    weights: state.weights,
    defaults: state.defaults || (db?.defaults ? cloneWeights(db.defaults) : null),
    allSeasons: state.allSeasons || [],
    sortedDimPools: state.sortedDimPools || { G: [], F: [], C: [] },
    recalculateCustom: (customW) => recalculatePoolDetached(players, customW, 'alltime', true, hasLivePo, {
      honorKeys: db?.meta?.honor_keys,
      honorAvail: db?.meta?.honor_avail,
      completedSeason: db?.meta?.completed_season || 2026,
    }),
  };
}
