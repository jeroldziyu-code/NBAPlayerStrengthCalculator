/* PSI v1.4 Browser Recalculation Engine
 * Supports:
 *  - Dual-Era Scope (All-Time 1947-2027 vs. Post-Merger 1976-2027)
 *  - Orthogonal 5-Dimension Live Skill Sliders + Weakness Multiplier
 *  - 7-Year Exponential Prime Kernel (0.72) + Cumulative (0.92/0.25) + Smooth Bayesian Consistency
 *  - Pre-1977 Zero-Leakage Estimated Playoffs (65% RS / 35% Est. PO) & Positive-Only Era Discount
 *  - Objective Per-Season Honors Pool Normalization + Context-Weighted Championships
 *  - Top-5 Robust Anchor Scaling (with Classic Linear Max toggle) + Raw/Percentile tracking
 *  - Monte Carlo Weight-Sensitivity Rank-Interval Audit (300 Runs ±20%)
 *  - Historical Time-Slider, OLS Playoff Elevation, Franchise Mt. Rushmore, Draft Classes, H2H Verdict
 */

import { L, getDimLabels, isZh, playerDisplayName } from './i18n.js';

export const HONOR_GROUPS = [
  {
    id: 'tier1',
    title: 'Tier 1 — Playoff, Championship & Dynasty Pinnacle',
    items: [
      { key: 'fmvp', label: 'Finals MVP / ABA Playoff MVP', step: 0.5, max: 25 },
      { key: 'champ_role', label: 'Championship (Role-Weighted Max)', step: 0.5, max: 25 },
      { key: 'dynasty_bonus', label: 'Dynasty Repeat (+15%) / 3-Peat (+30%)', step: 0.5, max: 25 },
      { key: 'finals_app', label: 'Finals Appearance (Non-Champ Role)', step: 0.25, max: 10 },
      { key: 'cfmvp', label: 'Conference Finals MVP (2022+)', step: 0.5, max: 10 },
    ],
  },
  {
    id: 'tier2',
    title: 'Tier 2 — Major Season-End Trophies & Voting Shares',
    items: [
      { key: 'mvp', label: 'Regular Season MVP (NBA / ABA)', step: 0.5, max: 25 },
      { key: 'mvp_share_rem', label: 'MVP Runner-Up / Voting Shares', step: 0.25, max: 10 },
      { key: 'dpoy', label: 'Defensive Player of the Year', step: 0.5, max: 15 },
      { key: 'dpoy_share_rem', label: 'DPOY Runner-Up / Voting Shares', step: 0.1, max: 6 },
      { key: 'roy', label: 'Rookie of the Year', step: 0.25, max: 10 },
      { key: 'smoy', label: 'Sixth Man of the Year', step: 0.25, max: 8 },
      { key: 'mip', label: 'Most Improved Player', step: 0.25, max: 8 },
      { key: 'clutch_poy', label: 'Clutch Player of the Year', step: 0.25, max: 8 },
      { key: 'cup_mvp', label: 'NBA Cup / IST MVP', step: 0.25, max: 8 },
      { key: 'cup_champ', label: 'NBA Cup Champion', step: 0.1, max: 5 },
    ],
  },
  {
    id: 'tier3',
    title: 'Tier 3 — All-League Teams & All-Star',
    items: [
      { key: 'all_nba_1', label: 'All-NBA / All-ABA 1st Team', step: 0.25, max: 12 },
      { key: 'all_nba_2', label: 'All-NBA / All-ABA 2nd Team', step: 0.25, max: 10 },
      { key: 'all_nba_3', label: 'All-NBA 3rd Team', step: 0.25, max: 8 },
      { key: 'all_def_1', label: 'All-Defensive 1st Team', step: 0.25, max: 8 },
      { key: 'all_def_2', label: 'All-Defensive 2nd Team', step: 0.25, max: 6 },
      { key: 'all_star', label: 'All-Star Selection', step: 0.1, max: 5 },
      { key: 'asg_mvp', label: 'All-Star Game MVP', step: 0.1, max: 5 },
      { key: 'all_rookie_1', label: 'All-Rookie 1st Team', step: 0.1, max: 4 },
      { key: 'all_rookie_2', label: 'All-Rookie 2nd Team', step: 0.1, max: 3 },
      { key: 'cup_all_tourn', label: 'NBA Cup All-Tournament', step: 0.1, max: 4 },
    ],
  },
  {
    id: 'tier4',
    title: 'Tier 4 — Official Statistical League Leaders',
    items: [
      { key: 'scoring_title', label: 'Scoring Champion (PPG)', step: 0.25, max: 8 },
      { key: 'ast_title', label: 'Assists Leader (APG)', step: 0.25, max: 6 },
      { key: 'reb_title', label: 'Rebounds Leader (RPG)', step: 0.25, max: 6 },
      { key: 'stl_title', label: 'Steals Leader (SPG)', step: 0.25, max: 5 },
      { key: 'blk_title', label: 'Blocks Leader (BPG)', step: 0.25, max: 5 },
      { key: 'pct_title', label: 'FG% / 3P% / FT% Leader', step: 0.1, max: 3 },
    ],
  },
  {
    id: 'tier5',
    title: 'Tier 5 — Monthly & Weekly Dominance (Conference-Split Calibrated)',
    items: [
      { key: 'pom_pre01', label: 'Player of the Month (Pre-2001 League)', step: 0.05, max: 4 },
      { key: 'pom_post01', label: 'Player of the Month (2001+ Conf.)', step: 0.05, max: 4 },
      { key: 'dpom', label: 'Defensive Player of the Month (2025+)', step: 0.05, max: 3 },
      { key: 'pow_pre01', label: 'Player of the Week (Pre-2001 League)', step: 0.02, max: 2 },
      { key: 'pow_post01', label: 'Player of the Week (2001+ Conf.)', step: 0.02, max: 2 },
      { key: 'rom_pre01', label: 'Rookie of the Month (Pre-2001)', step: 0.02, max: 2 },
      { key: 'rom_post01', label: 'Rookie of the Month (2001+)', step: 0.02, max: 2 },
    ],
  },
  {
    id: 'tier6',
    title: 'Tier 6 — Intangibles, Showcase & Toggleable Meta-Honors',
    items: [
      { key: 'hustle', label: 'NBA Hustle Award', step: 0.1, max: 3 },
      { key: 'teammate', label: 'Twyman-Stokes Teammate of Year', step: 0.1, max: 3 },
      { key: 'sportsmanship', label: 'Sportsmanship Award', step: 0.1, max: 3 },
      { key: 'citizenship', label: 'J. Walter Kennedy Citizenship', step: 0.1, max: 3 },
      { key: 'social_justice', label: 'Social Justice Champion', step: 0.1, max: 3 },
      { key: 'asg_event', label: 'All-Star Event (Dunk / 3PT / Skills)', step: 0.05, max: 2 },
      { key: 'nba_75', label: '[Meta] NBA 75th Anniversary Team', step: 0.5, max: 15 },
      { key: 'nba_50', label: '[Meta] NBA 50th Anniversary Team', step: 0.5, max: 15 },
      { key: 'hof', label: '[Meta] Naismith Hall of Fame', step: 0.5, max: 15 },
    ],
  },
];

export const PRESETS = {
  default: {
    name: 'PSI v1.4 Fair Default',
    desc: '60/40 · 7-Yr Prime Kernel · Bayesian Cons. · Context Rings · Top-5 Robust Scale',
    patch: {},
  },
  ability: {
    name: 'Pure Basketball Ability',
    desc: '88% On-Court Ability / 12% Earned Honors',
    patch: { ability_share: 0.88, honors_share: 0.12 },
  },
  honors: {
    name: 'Resume & Hardware Heavy',
    desc: '38% Ability / 62% Earned Honors — prioritizes rings & MVPs',
    patch: { ability_share: 0.38, honors_share: 0.62 },
  },
  defense_first: {
    name: 'Two-Way & Defense Heavy',
    desc: 'Boosts Defense to 38% & Rebounding to 14% (rewards Bill Russell, Hakeem, Duncan, KG)',
    patch: { dim_scoring: 0.22, dim_defense: 0.38, dim_playmaking: 0.12, dim_off_impact: 0.14, dim_rebounding: 0.14 },
  },
  peak_prime: {
    name: 'Prime Dominance (Peak-First)',
    desc: '58% 7-Yr Prime Kernel / 22% Cumulative / 20% Consistency — rewards unstoppable peaks',
    patch: { peak_share: 0.58, cum_share: 0.22, mean_share: 0.20, prime_decay: 0.65 },
  },
  classic_eq: {
    name: 'Era-Neutral (All Eras = 1.0×)',
    desc: 'Sets all pre-1976 NBA & ABA competition factors to 1.00× (pure era-relative dominance)',
    patch: {
      aba_ability_early: 1.0, aba_ability_late: 1.0, aba_honors_early: 1.0, aba_honors_late: 1.0,
      nba_ability_pioneer: 1.0, nba_ability_classic: 1.0, nba_ability_expansion: 1.0,
      nba_honors_pioneer: 1.0, nba_honors_classic: 1.0, nba_honors_expansion: 1.0,
    },
  },
  aging_tax: {
    name: 'Active Aging-Curve Tax (12%)',
    desc: 'Applies a 12% Bayesian aging-decline reserve to active players under 15 seasons',
    patch: { active_aging_tax: 0.12 },
  },
  nba_only: {
    name: 'NBA-Only (ABA = 0×)',
    desc: 'Sets ABA ability & honors multipliers to 0×',
    patch: { aba_ability_early: 0.0, aba_ability_late: 0.0, aba_honors_early: 0.0, aba_honors_late: 0.0 },
  },
};

export function cloneWeights(w) {
  return { ...w, honors: { ...w.honors } };
}

export function abilityPhaseMult(ph, w) {
  if (ph === 0) return 1.0;
  if (ph === 1) return w.aba_ability_early;
  if (ph === 2) return w.aba_ability_late;
  if (ph === 3) return w.nba_ability_pioneer;
  if (ph === 4) return w.nba_ability_classic;
  if (ph === 5) return w.nba_ability_expansion;
  return 1.0;
}

export function honorsPhaseMult(ph, w) {
  if (ph === 0) return 1.0;
  if (ph === 1) return w.aba_honors_early;
  if (ph === 2) return w.aba_honors_late;
  if (ph === 3) return w.nba_honors_pioneer;
  if (ph === 4) return w.nba_honors_classic;
  if (ph === 5) return w.nba_honors_expansion;
  return 1.0;
}

export function robustScaleValue(v, anchor, mode = 'robust') {
  if (!Number.isFinite(anchor) || anchor <= 1e-9 || !Number.isFinite(v)) return 0.0;
  if (mode === 'linear') return (v / anchor) * 100.0;
  if (v <= anchor) return 90.0 * (v / anchor);
  return 90.0 + 10.0 * Math.tanh((v - anchor) / (0.35 * anchor));
}

export function top5Anchor(vals, mode = 'robust') {
  const n = vals.length;
  if (!n) return 1.0;
  // Fast O(N) Top-5 finder (no full sort needed!)
  let t0 = -1e9, t1 = -1e9, t2 = -1e9, t3 = -1e9, t4 = -1e9;
  for (let i = 0; i < n; i++) {
    const v = vals[i];
    if (v > t0) { t4 = t3; t3 = t2; t2 = t1; t1 = t0; t0 = v; }
    else if (v > t1) { t4 = t3; t3 = t2; t2 = t1; t1 = v; }
    else if (v > t2) { t4 = t3; t3 = t2; t2 = v; }
    else if (v > t3) { t4 = t3; t3 = v; }
    else if (v > t4) { t4 = v; }
  }
  if (t0 <= 1e-9) return 1.0;
  if (mode === 'linear') return t0;
  const topArr = [t0, t1, t2, t3, t4].slice(0, Math.min(5, n));
  let s = 0;
  for (let i = 0; i < topArr.length; i++) s += topArr[i];
  return s / topArr.length;
}

export function honorAvailMult(ph, yr, honorAvail = null, completedSeason = 2026) {
  if (!honorAvail || yr <= 0 || yr > completedSeason) return 1.0;
  const key = (ph === 1 || ph === 2 ? 'ABA_' : 'NBA_') + yr;
  return honorAvail[key] !== undefined ? honorAvail[key] : 1.0;
}

export function canonTeams(tmStr, aliasMap = null) {
  if (!tmStr) return [];
  const parts = String(tmStr).split('/').map((t) => t.trim().toUpperCase()).filter(Boolean);
  return parts.map((t) => (aliasMap && aliasMap[t] ? aliasMap[t] : t));
}

export function calcHonorsRaw(playerOrHonors, w, heOverride = null) {
  const hw = w.honors;
  const he = heOverride !== null ? heOverride : (playerOrHonors && playerOrHonors.he ? playerOrHonors.he : null);
  if (he) {
    let total = 0;
    for (const phStr of Object.keys(he)) {
      const ph = Number(phStr);
      const mult = honorsPhaseMult(ph, w);
      const d = he[phStr];
      let sub = 0;
      for (const k of Object.keys(d)) {
        if (hw[k] !== undefined) sub += d[k] * hw[k];
      }
      total += sub * mult;
    }
    return total;
  }
  const h = playerOrHonors && playerOrHonors.h ? playerOrHonors.h : (playerOrHonors || {});
  let total = 0;
  for (const k of Object.keys(h)) {
    if (hw[k] !== undefined) total += h[k] * hw[k];
  }
  return total;
}

/**
 * Compute official honors from year-indexed `p.hy` (`[[yr, ph, kIdx, val], ...]`),
 * applying Per-Season Objective Availability (`honorAvail`) * Pure Era Competition (`honorsPhaseMult`),
 * with optional cutoff year (`maxYear`) and/or unified franchise (`teamId`).
 */
export function calcHonorsFiltered(player, w, honorKeys, opts = {}) {
  const {
    maxYear = null,
    excludeLive = false,
    completedSeason = 2026,
    teamId = null,
    aliasMap = null,
    usedSeasons = null,
    honorAvail = null,
  } = opts;
  const hy = player.hy;
  if (!hy || !hy.length || !honorKeys) {
    if (!maxYear && !teamId) {
      return {
        raw: calcHonorsRaw(player, w),
        rings: (player.h?.champ_count || 0) + (player.h?.aba_champ_count || 0),
        fmvp: player.h?.fmvp || 0,
        mvp: player.h?.mvp || 0,
      };
    }
    return { raw: 0, rings: 0, fmvp: 0, mvp: 0 };
  }

  const hw = w.honors;
  const isFiltered = Boolean(maxYear || teamId);
  let teamYearFrac = null;
  if (teamId) {
    teamYearFrac = new Map();
    for (const s of player.s) {
      if (maxYear && s[0] > maxYear) continue;
      if (excludeLive && (s[17] || 0) > 0) continue;
      const tms = canonTeams(s[2], aliasMap);
      if (tms.includes(teamId)) {
        // Key by year + era phase so same-year NBA+ABA players never collide
        teamYearFrac.set(`${s[0]}_${s[1]}`, 1.0 / tms.length);
      }
    }
  }

  // Ratios for yr===0 career-aggregated periodic awards (POM / post-2020 POW) when filtered
  const allS = player.s || [];
  const subS = isFiltered ? (usedSeasons || allS.filter((s) => (!maxYear || s[0] <= maxYear))) : allS;
  const ratioIn = (pred) => {
    const denom = allS.filter(pred).length;
    if (!denom) return 0;
    return subS.filter(pred).length / denom;
  };

  let raw = 0;
  let rings = 0;
  let fmvp = 0;
  let mvp = 0;

  for (let i = 0; i < hy.length; i++) {
    const [yr, ph, kIdx, val] = hy[i];
    const k = honorKeys[kIdx];
    if (!k || hw[k] === undefined) continue;

    let effVal = val;
    if (yr > 0) {
      if (maxYear && yr > maxYear) continue;
      if (excludeLive && yr > completedSeason) continue;
      if (teamYearFrac) {
        const tyKey = `${yr}_${ph}`;
        if (!teamYearFrac.has(tyKey)) continue;
        const frac = k === 'champ_role' || k === 'fmvp' || k === 'dynasty_bonus' ? 1.0 : teamYearFrac.get(tyKey);
        effVal = val * frac;
      }
    } else if (isFiltered) {
      let ratio = 0;
      if (k === 'pom_pre01') ratio = ratioIn((s) => s[0] <= 2001);
      else if (k === 'pom_post01') ratio = ratioIn((s) => s[0] >= 2002);
      else if (k === 'pow_post01') ratio = ratioIn((s) => s[0] >= 2020);
      else ratio = allS.length ? subS.length / allS.length : 0;
      if (ratio <= 0) continue;
      effVal = val * ratio;
    }

    const availM = honorAvailMult(ph, yr, honorAvail, completedSeason);
    raw += effVal * hw[k] * honorsPhaseMult(ph, w) * availM;
    if (isFiltered) {
      if (k === 'champ_role') rings += 1;
      else if (k === 'fmvp') fmvp += effVal;
      else if (k === 'mvp') mvp += effVal;
    }
  }

  if (!isFiltered) {
    return {
      raw,
      rings: (player.h?.champ_count || 0) + (player.h?.aba_champ_count || 0),
      fmvp: player.h?.fmvp || 0,
      mvp: player.h?.mvp || 0,
    };
  }
  return { raw, rings, fmvp: Math.round(fmvp), mvp: Math.round(mvp) };
}

/**
 * Playoff Elevation Index: OLS regression-residual measure of how much a player outperforms
 * or underperforms expected playoff impact given their regular-season Z-score (zPo - r * zRs),
 * with Empirical Bayes shrinkage so superstars aren't penalized by regression-to-the-mean
 * and small-sample bench flukes shrink cleanly toward 0.
 */
export function computePlayoffElevation(seasons, poStats = null) {
  let num = 0.0;
  let poMp = 0.0;
  let poRuns = 0;
  const rsMu = poStats ? poStats.rsMu : 0.7;
  const rsSd = poStats ? poStats.rsSd : 1.15;
  const poMu = poStats ? poStats.poMu : 0.2;
  const poSd = poStats ? poStats.poSd : 0.95;
  const corr = poStats ? poStats.corr : 0.72;

  for (let i = 0; i < seasons.length; i++) {
    const s = seasons[i];
    // Exclude pre-1977 estimated playoffs (est_po === 1) so only observed playoffs count toward Playoff Elevation
    if (s[5] >= 40 && s[19] !== 1) {
      const zRs = (s[12] - rsMu) / rsSd;
      const zPo = (s[14] - poMu) / poSd;
      num += (zPo - corr * zRs) * s[5];
      poMp += s[5];
      poRuns++;
    }
  }
  if (poMp < 40) return { elev: null, poMp: 0, poRuns: 0, qualified: false };
  // Empirical Bayes shrinkage (prior weight = 700 PO min) prevents 1-series bench flukes
  const rawDiff = num / poMp;
  const shrunk = rawDiff * (poMp / (poMp + 700.0));
  return {
    elev: shrunk,
    poMp,
    poRuns,
    qualified: poMp >= 500,
  };
}

const BASE_DIM_WTS = [0.28, 0.26, 0.14, 0.21, 0.11];
const BASE_WM = 1.15;

function getDimDeltaRsZ(s, w, customDims, dimsChanged) {
  const baseRsZ = s[12];
  if (!dimsChanged) return baseRsZ;
  const d10 = s[18];
  if (!d10 || d10.length < 5) return baseRsZ;
  const wmC = w.weakness_mult ?? BASE_WM;
  let wAvailDef = 0, wAvailCus = 0;
  let sumDef = 0, sumCus = 0;
  for (let k = 0; k < 5; k++) {
    const raw10 = d10[k];
    if (raw10 === null || raw10 === undefined) continue;
    const d = raw10 * 0.1;
    wAvailDef += BASE_DIM_WTS[k];
    wAvailCus += customDims[k];
    sumDef += BASE_DIM_WTS[k] * (d >= 0 ? d : d * BASE_WM);
    sumCus += customDims[k] * (d >= 0 ? d : d * wmC);
  }
  const rDef = wAvailDef > 1e-6 ? sumDef / wAvailDef : 0;
  const rCus = wAvailCus > 1e-6 ? sumCus / wAvailCus : 0;
  const adj = baseRsZ + (rCus - rDef) / 0.68;
  return adj < -4.5 ? -4.5 : (adj > 5.0 ? 5.0 : adj);
}

/**
 * Canonical single-season PSI v1.4 Ability score `A` (shared by Main Calculator & /lab/ Archive).
 * Incorporates availability weights (`s[13]`, `s[15]`), pre-1977 `est_po` 35% cap (`s[19]`),
 * positive-only era competition multipliers (`s[1]`), and optional 5-skill slider overrides.
 */
export function computeOfficialSeasonA(s, w, hasLivePlayoffs = false, dimCtx = null) {
  const rsW = w.rs_share;
  const poW = w.po_share;
  const lp = s[17] || 0;
  const kLg = abilityPhaseMult(s[1], w);
  const isLiveRsOnly = lp > 0 && s[5] <= 0 && !hasLivePlayoffs;
  const estPo = s[19] || 0;
  const rsZ = dimCtx ? getDimDeltaRsZ(s, w, dimCtx.cDims, dimCtx.dimsChanged) : s[12];
  const dimsChanged = Boolean(dimCtx?.dimsChanged);
  const rsContrib = s[13] * rsZ;

  let rawA;
  if (isLiveRsOnly) {
    rawA = rsContrib * 0.85;
  } else if (estPo === 1) {
    // Pre-1977 estimated playoffs: cap estimated PO share at 35% (65% RS / 35% Est. PO)
    const poWEff = Math.min(poW, 0.35);
    const poZEff = dimsChanged ? Math.max(-4.5, Math.min(4.8, rsZ * 0.92)) : s[14];
    rawA = (1.0 - poWEff) * rsContrib + poWEff * (s[15] * poZEff);
  } else {
    const poZEff = dimsChanged && s[5] > 0
      ? Math.max(-4.5, Math.min(5.0, s[14] + (rsZ - s[12]) * 0.72))
      : s[14];
    rawA = rsW * rsContrib + poW * (s[15] * poZEff);
  }
  return rawA >= 0 ? kLg * rawA : rawA;
}

export function computeSeasonAbilityRaw(
  seasons,
  w,
  isActive = false,
  includeLive = true,
  hasLivePlayoffs = false,
  maxYear = null
) {
  const pDec = w.prime_decay ?? 0.72;
  const cDec = w.cum_decay ?? 0.92;
  const prior = w.bayes_prior ?? 6.0;
  const agingTax = w.active_aging_tax || 0;

  const cDims = [
    w.dim_scoring ?? BASE_DIM_WTS[0],
    w.dim_defense ?? BASE_DIM_WTS[1],
    w.dim_playmaking ?? BASE_DIM_WTS[2],
    w.dim_off_impact ?? BASE_DIM_WTS[3],
    w.dim_rebounding ?? BASE_DIM_WTS[4],
  ];
  const dimsChanged =
    Math.abs(cDims[0] - BASE_DIM_WTS[0]) > 1e-4 ||
    Math.abs(cDims[1] - BASE_DIM_WTS[1]) > 1e-4 ||
    Math.abs(cDims[2] - BASE_DIM_WTS[2]) > 1e-4 ||
    Math.abs(cDims[3] - BASE_DIM_WTS[3]) > 1e-4 ||
    Math.abs(cDims[4] - BASE_DIM_WTS[4]) > 1e-4 ||
    Math.abs((w.weakness_mult ?? BASE_WM) - BASE_WM) > 1e-4;
  const dimCtx = { cDims, dimsChanged };

  const usedSeasons = [];
  const aVals = [];
  const sWts = [];
  const peakCands = [];
  const cumItems = [];

  for (let i = 0; i < seasons.length; i++) {
    const s = seasons[i];
    // [y, ph, tm, g, mp, po_mp, ppg, rpg, apg, ts, bpm, ws, rs_z, rs_av, po_z, po_av, rts, live_prog, dims10, est_po]
    if (maxYear && s[0] > maxYear) continue;
    const lp = s[17] || 0;
    if (!includeLive && lp > 0) continue;

    const isLiveRsOnly = lp > 0 && s[5] <= 0 && !hasLivePlayoffs;
    const a = computeOfficialSeasonA(s, w, hasLivePlayoffs, dimCtx);

    const sw = isLiveRsOnly
      ? lp * Math.max(0.25, Math.min(1.0, s[4] / Math.max(1000.0 * lp, 1.0)))
      : Math.max(0.25, Math.min(1.0, (s[4] + s[5]) / 1000.0));
    const progWt = isLiveRsOnly ? lp : 1.0;
    const pkCand = isLiveRsOnly ? a * Math.min(1.0, lp / 0.65) : a;

    usedSeasons.push(s);
    aVals.push(a);
    sWts.push(sw);
    peakCands.push(pkCand);
    cumItems.push([a, progWt]);
  }

  // 1. 7-Year Exponential Prime Kernel (0.72 default decay)
  const sortedPk = peakCands.map((v) => (v > 0 ? v : 0)).sort((x, y) => y - x);
  let primeRaw = 0.0;
  const kLim = Math.min(sortedPk.length, 7);
  for (let k = 0; k < kLim; k++) {
    primeRaw += sortedPk[k] * Math.pow(pDec, k);
  }

  // 2. Full-Career Cumulative Longevity (0.92 pos decay / 0.25 symmetric negative drag)
  cumItems.sort((x, y) => y[0] - x[0]);
  let cum = 0.0;
  let posIdx = 0.0;
  for (let i = 0; i < cumItems.length; i++) {
    const [v, pwt] = cumItems[i];
    if (v >= 0) {
      cum += v * pwt * Math.pow(cDec, posIdx);
      posIdx += pwt;
    } else {
      cum += v * pwt * 0.25;
    }
  }

  // 3. Smooth Bayesian Career Consistency: sum(Aw) / (sum(w) + prior)
  let wSum = 0.0;
  let awSum = 0.0;
  for (let i = 0; i < aVals.length; i++) {
    awSum += aVals[i] * sWts[i];
    wSum += sWts[i];
  }
  let mean = awSum / (wSum + prior);
  if (isActive && agingTax > 0 && wSum < 15.0) {
    const frac = Math.max(0.0, Math.min(1.0, (15.0 - wSum) / 10.0));
    mean *= 1.0 - agingTax * frac;
  }

  return { peak3: primeRaw, primeRaw, cum, mean, aVals, usedSeasons };
}

/**
 * Fast-boot hydration from split `leaderboard.<hash>.json` precomputed arrays
 * before lazy `seasons_modern/classic` chunks finish downloading (<3 ms).
 */
export function hydratePrecomputedPool(allPlayers, scope = 'alltime', benchmarksByScope = null) {
  const isPm = scope === 'postmerger';
  const ranked = [];
  for (let i = 0; i < allPlayers.length; i++) {
    const p = allPlayers[i];
    if (isPm && p.pm !== 1) continue;
    const pa = p.pa;
    const pp = p.pp;
    if (!pa) continue;
    const src = isPm && pp ? pp : pa;
    const flags = pa[9] || 0;
    p._psi = src[0];
    p._ab = src[1];
    p._hn = src[2];
    p._pk = src[3];
    p._cm = src[4];
    p._mn = src[5];
    p._hraw = pa[6];
    p._poElev = isPm && pp ? pp[6] : pa[7];
    p._poMpEff = pa[8] || 0;
    p._poElevQual = (flags & 1) !== 0;
    p._hasLive = (flags & 2) !== 0;
    p._hasEstPo = (flags & 4) !== 0;
    p._pkRaw = 0;
    p._cmRaw = 0;
    p._mnRaw = 0;
    p._rings = (p.h?.champ_count || 0) + (p.h?.aba_champ_count || 0);
    p._fmvp = p.h?.fmvp || 0;
    p._mvp = p.h?.mvp || 0;
    p._sn = p.sn;
    p._to = p.to;
    p._rank = isPm ? (p.rpm || 0) : p.r;
    p._baseRank = p._rank;
    p._delta = 0;
    ranked.push(p);
  }
  ranked.sort((a, b) => a._rank - b._rank);
  const n = ranked.length;
  for (let i = 0; i < n; i++) {
    ranked[i]._rank = i + 1;
    ranked[i]._pct = n > 1 ? ((n - 1 - i) / (n - 1)) * 100.0 : 100.0;
  }
  const rawBench = benchmarksByScope ? (benchmarksByScope[scope] || benchmarksByScope.alltime) : null;
  const benchmarks = rawBench
    ? {
        maxPeak: rawBench.maxPeak ?? rawBench.ancPk,
        maxCum: rawBench.maxCum ?? rawBench.ancCm,
        maxMean: rawBench.maxMean ?? rawBench.ancMn,
        maxAb: rawBench.maxAb ?? rawBench.ancAb,
        maxHon: rawBench.maxHon ?? rawBench.ancHn,
        normMode: rawBench.normMode || 'robust',
        n: rawBench.n || n,
      }
    : null;
  return { ranked, benchmarks };
}

/**
 * Recalculate all players within the active scope ('alltime' or 'postmerger')
 * and optional Historical Time-Slider cutoff (`opts.maxYear`).
 */
export function recalculatePool(
  allPlayers,
  w,
  scope = 'alltime',
  includeLive = true,
  hasLivePlayoffs = false,
  opts = {}
) {
  const maxYear = opts.maxYear || null;
  const honorKeys = opts.honorKeys || null;
  const honorAvail = opts.honorAvail || null;
  const completedSeason = opts.completedSeason || 2026;
  const normMode = w.norm_mode || 'robust';

  const pool = allPlayers.filter((p) => {
    if (scope === 'postmerger' && p.pm !== 1) return false;
    if (maxYear && p.fr > maxYear) return false;
    if (scope === 'postmerger' && maxYear && !p.s.some((s) => s[0] >= 1977 && s[0] <= maxYear)) return false;
    if (!includeLive && !p.s.some((s) => !(s[17] > 0) && (!maxYear || s[0] <= maxYear))) return false;
    return true;
  });

  const n = pool.length;
  const tmpPk = new Float64Array(n);
  const tmpCm = new Float64Array(n);
  const tmpMn = new Float64Array(n);
  const tmpHn = new Float64Array(n);

  // Compute within-playoff-pool RS Z and PO Z mean/std so Playoff Elevation is scale-fair (observed PO only!)
  let poW = 0, rsSum = 0, poSum = 0;
  for (let i = 0; i < n; i++) {
    const ss = pool[i].s;
    for (let j = 0; j < ss.length; j++) {
      const s = ss[j];
      if (maxYear && s[0] > maxYear) continue;
      if (!includeLive && (s[17] || 0) > 0) continue;
      if (s[5] >= 40 && !(s[19] === 1)) {
        rsSum += s[12] * s[5];
        poSum += s[14] * s[5];
        poW += s[5];
      }
    }
  }
  const rsMu = poW > 0 ? rsSum / poW : 0.7;
  const poMu = poW > 0 ? poSum / poW : 0.2;
  let rsVar = 0, poVar = 0, cov = 0;
  for (let i = 0; i < n; i++) {
    const ss = pool[i].s;
    for (let j = 0; j < ss.length; j++) {
      const s = ss[j];
      if (maxYear && s[0] > maxYear) continue;
      if (!includeLive && (s[17] || 0) > 0) continue;
      if (s[5] >= 40 && !(s[19] === 1)) {
        const dr = s[12] - rsMu;
        const dp = s[14] - poMu;
        rsVar += s[5] * dr * dr;
        poVar += s[5] * dp * dp;
        cov += s[5] * dr * dp;
      }
    }
  }
  const rsSd = poW > 0 ? Math.max(0.5, Math.sqrt(rsVar / poW)) : 1.15;
  const poSd = poW > 0 ? Math.max(0.5, Math.sqrt(poVar / poW)) : 0.95;
  const corr = poW > 0 ? Math.max(0.4, Math.min(0.95, (cov / poW) / (rsSd * poSd))) : 0.72;
  const poStats = { rsMu, rsSd, poMu, poSd, corr };

  for (let i = 0; i < n; i++) {
    const p = pool[i];
    const effAct = maxYear ? p.s.some((s) => s[0] === maxYear) : p.act === 1;
    const ab = computeSeasonAbilityRaw(p.s, w, effAct, includeLive, hasLivePlayoffs, maxYear);
    const hf = calcHonorsFiltered(p, w, honorKeys, {
      maxYear,
      excludeLive: !includeLive,
      completedSeason,
      usedSeasons: ab.usedSeasons,
      honorAvail,
    });
    const pe = computePlayoffElevation(ab.usedSeasons, poStats);

    tmpPk[i] = ab.primeRaw;
    tmpCm[i] = ab.cum;
    tmpMn[i] = ab.mean;
    tmpHn[i] = hf.raw;

    p._pkRaw = ab.primeRaw;
    p._cmRaw = ab.cum;
    p._mnRaw = ab.mean;
    p._sn = ab.usedSeasons.length;
    p._to = ab.usedSeasons.length ? ab.usedSeasons[ab.usedSeasons.length - 1][0] : p.to;
    p._hasLive = ab.usedSeasons.some((s) => (s[17] || 0) > 0);
    p._hasEstPo = ab.usedSeasons.some((s) => s[19] === 1);
    p._rings = hf.rings;
    p._fmvp = hf.fmvp;
    p._mvp = hf.mvp;
    p._poElev = pe.elev;
    p._poElevQual = pe.qualified;
    p._poMpEff = pe.poMp;
  }

  const ancPk = top5Anchor(tmpPk, normMode);
  const ancCm = top5Anchor(tmpCm, normMode);
  const ancMn = top5Anchor(tmpMn, normMode);
  const ancHn = top5Anchor(tmpHn, normMode);

  const pkW = w.peak_share;
  const cmW = w.cum_share;
  const mnW = w.mean_share;
  const abBlendArr = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const pkN = robustScaleValue(tmpPk[i], ancPk, normMode);
    const cmN = robustScaleValue(tmpCm[i], ancCm, normMode);
    const mnN = robustScaleValue(tmpMn[i], ancMn, normMode);
    abBlendArr[i] = pkW * pkN + cmW * cmN + mnW * mnN;
  }

  const ancAb = top5Anchor(abBlendArr, normMode);
  const abShare = w.ability_share;
  const hnShare = w.honors_share;

  for (let i = 0; i < n; i++) {
    const p = pool[i];
    p._pk = robustScaleValue(tmpPk[i], ancPk, normMode);
    p._cm = robustScaleValue(tmpCm[i], ancCm, normMode);
    p._mn = robustScaleValue(tmpMn[i], ancMn, normMode);
    p._ab = robustScaleValue(abBlendArr[i], ancAb, normMode);
    p._hraw = tmpHn[i];
    p._hn = ancHn > 1e-6 ? robustScaleValue(tmpHn[i], ancHn, normMode) : 0.0;
    p._psi = abShare * p._ab + hnShare * p._hn;
  }

  const ranked = pool.slice().sort(
    (a, b) => (b._psi - a._psi) || (b._ab - a._ab) || (b._hn - a._hn) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
  const denomPct = Math.max(1, ranked.length - 1);
  for (let i = 0; i < ranked.length; i++) {
    const baseRk = scope === 'postmerger' ? ranked[i].rpm : ranked[i].r;
    ranked[i]._rank = i + 1;
    ranked[i]._baseRank = baseRk;
    ranked[i]._delta = baseRk ? baseRk - ranked[i]._rank : 0;
    ranked[i]._pct = ((ranked.length - 1 - i) / denomPct) * 100.0;
  }

  return {
    ranked,
    benchmarks: { maxPeak: ancPk, maxCum: ancCm, maxMean: ancMn, maxAb: ancAb, maxHon: ancHn, normMode },
  };
}

/**
 * Non-mutating variant of recalculatePool for isolated sandboxes (e.g., Visual Essays).
 * Shallow-clones player objects so global STATE.players / STATE.byId are never corrupted.
 */
export function recalculatePoolDetached(
  allPlayers,
  w,
  scope = 'alltime',
  includeLive = true,
  hasLivePlayoffs = false,
  opts = {}
) {
  const cloned = (allPlayers || []).map((p) => ({ ...p }));
  return recalculatePool(cloned, w, scope, includeLive, hasLivePlayoffs, opts);
}

export function evaluateCustomPlayer(
  seasons,
  honorsObj,
  w,
  benchmarks,
  ranked,
  isActive = false,
  includeLive = true,
  hasLivePlayoffs = false,
  opts = {}
) {
  const mode = benchmarks.normMode || w.norm_mode || 'robust';
  const ab = computeSeasonAbilityRaw(seasons, w, isActive, includeLive, hasLivePlayoffs);
  const { basePlayer = null, baseHonors = null, honorKeys = null, honorAvail = null, completedSeason = 2026 } = opts;

  let hr;
  if (basePlayer && baseHonors && honorKeys) {
    // Exact zero-edit parity: start from player's era- and availability-calibrated baseline honors, then apply deltas
    const baseRes = calcHonorsFiltered(basePlayer, w, honorKeys, {
      excludeLive: !includeLive,
      completedSeason,
      usedSeasons: basePlayer.s,
      honorAvail,
    });
    let deltaRaw = 0;
    const hw = w.honors || {};
    for (const k of Object.keys(hw)) {
      const curV = Number(honorsObj?.[k] || 0);
      const oldV = Number(baseHonors?.[k] || 0);
      if (Math.abs(curV - oldV) > 1e-9) {
        deltaRaw += (curV - oldV) * hw[k];
      }
    }
    hr = Math.max(0, baseRes.raw + deltaRaw);
  } else {
    hr = calcHonorsRaw({ h: honorsObj }, w);
  }
  const pkN = robustScaleValue(ab.primeRaw, benchmarks.maxPeak, mode);
  const cmN = robustScaleValue(ab.cum, benchmarks.maxCum, mode);
  const mnN = robustScaleValue(ab.mean, benchmarks.maxMean, mode);
  const abBlend = w.peak_share * pkN + w.cum_share * cmN + w.mean_share * mnN;
  const abIdx = robustScaleValue(abBlend, benchmarks.maxAb, mode);
  const hnIdx = benchmarks.maxHon > 1e-6 ? robustScaleValue(hr, benchmarks.maxHon, mode) : 0.0;
  const psi = w.ability_share * abIdx + w.honors_share * hnIdx;

  let lo = 0;
  let hi = ranked.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ranked[mid]._psi > psi) lo = mid + 1;
    else hi = mid;
  }
  return {
    psi, abIdx, hnIdx, pkN, cmN, mnN, hraw: hr,
    estRank: lo + 1,
    aVals: ab.aVals,
    usedSeasons: ab.usedSeasons,
    neighbors: ranked.slice(Math.max(0, lo - 3), Math.min(ranked.length, lo + 4)),
  };
}

/**
 * Exact additive decomposition of (pA._psi - pB._psi) + plain-English debate verdict.
 * Works identically in both Robust Top-5 Anchor and Classic Linear modes!
 */
export function computeH2HVerdict(pA, pB, w, benchmarks) {
  const dAbTotal = w.ability_share * (pA._ab - pB._ab);
  const rawPk = w.peak_share * (pA._pk - pB._pk);
  const rawCm = w.cum_share * (pA._cm - pB._cm);
  const rawMn = w.mean_share * (pA._mn - pB._mn);
  const rawAbSum = rawPk + rawCm + rawMn;
  const scaleAb = Math.abs(rawAbSum) > 1e-6 ? dAbTotal / rawAbSum : (w.ability_share * 90.0) / (benchmarks.maxAb || 90.0);

  const dPeak = scaleAb * rawPk;
  const dCum = scaleAb * rawCm;
  const dCons = scaleAb * rawMn;
  const dHon = w.honors_share * (pA._hn - pB._hn);
  const totalDiff = pA._psi - pB._psi;

  const parts = [
    { key: 'peak', label: L('7-Yr Prime Kernel', '7年巅峰核'), val: dPeak },
    { key: 'cum', label: L('Career Longevity', '生涯累积'), val: dCum },
    { key: 'cons', label: L('Bayesian Consistency', '贝叶斯稳定性'), val: dCons },
    { key: 'hon', label: L('Earned Official Honors', '官方荣誉积分'), val: dHon },
  ];

  const aWins = totalDiff >= 0;
  const winner = aWins ? pA : pB;
  const loser = aWins ? pB : pA;
  const absDiff = Math.abs(totalDiff);
  const sign = aWins ? 1 : -1;

  const oriented = parts
    .map((pt) => ({ ...pt, forWinner: pt.val * sign }))
    .sort((x, y) => y.forWinner - x.forWinner);

  const primary = oriented[0];
  const secondary = oriented[1];
  const counter = oriented[oriented.length - 1];

  // 5-Skill Radar sharpest edge for winner (orthogonal v1.4 labels)
  const dimNames = getDimLabels();
  let bestDimIdx = 0;
  let bestDimDiff = -99;
  for (let i = 0; i < 5; i++) {
    const dd = (winner.pd[i] - loser.pd[i]);
    if (dd > bestDimDiff) {
      bestDimDiff = dd;
      bestDimIdx = i;
    }
  }

  const wName = playerDisplayName(winner);
  const lName = playerDisplayName(loser);
  const aName = playerDisplayName(pA);
  const bName = playerDisplayName(pB);

  let headline = '';
  let summary = '';
  if (isZh()) {
    if (absDiff < 0.08) {
      headline = `几乎难分伯仲（${wName} 仅领先 +${absDiff.toFixed(2)} PSI）`;
      summary = `在当前公式权重下，${aName} 与 ${bName} 实力几乎持平。${wName} 在「${primary.label}」（+${primary.forWinner.toFixed(2)} PSI）上的优势，恰好微弱抵消了 ${lName} 在「${counter.label}」（${counter.forWinner.toFixed(2)} PSI）上的追分。`;
    } else {
      headline = `${wName} 领先 +${absDiff.toFixed(2)} PSI`;
      const driverTxt =
        secondary.forWinner > 0.6
          ? `「${primary.label}」（+${primary.forWinner.toFixed(2)} PSI）与「${secondary.label}」（+${secondary.forWinner.toFixed(2)} PSI）`
          : `「${primary.label}」（+${primary.forWinner.toFixed(2)} PSI）`;
      const counterTxt =
        counter.forWinner < -0.35
          ? `，一定程度上被 ${lName} 在「${counter.label}」（+${Math.abs(counter.forWinner).toFixed(2)} PSI）的优势所拉近`
          : `，且在核心维度全面占优`;
      const skillTxt =
        bestDimDiff > 0.25
          ? ` 五维巅峰雷达显示，${wName} 在「${dimNames[bestDimIdx]}」维度拉开最大差距（+${bestDimDiff.toFixed(2)} SD）。`
          : '';
      summary = `${wName} 的胜出主要源于 ${driverTxt}${counterTxt}。${skillTxt}`;
    }
  } else {
    if (absDiff < 0.08) {
      headline = `Virtual Dead Heat (${wName} +${absDiff.toFixed(2)} PSI)`;
      summary = `${aName} and ${bName} are practically inseparable under the current formula. ${primary.label} (+${primary.forWinner.toFixed(2)} PSI) barely offsets ${lName}'s edge in ${counter.label} (${counter.forWinner.toFixed(2)} PSI).`;
    } else {
      headline = `${wName} leads by +${absDiff.toFixed(2)} PSI`;
      const driverTxt =
        secondary.forWinner > 0.6
          ? `${primary.label} (+${primary.forWinner.toFixed(2)} PSI) and ${secondary.label} (+${secondary.forWinner.toFixed(2)} PSI)`
          : `${primary.label} (+${primary.forWinner.toFixed(2)} PSI)`;
      const counterTxt =
        counter.forWinner < -0.35
          ? `, partially offset by ${lName}'s advantage in ${counter.label} (+${Math.abs(counter.forWinner).toFixed(2)} PSI)`
          : `, while winning across every core pillar`;
      const skillTxt =
        bestDimDiff > 0.25
          ? ` On the skill radar, ${wName}'s widest peak separation comes in ${dimNames[bestDimIdx]} (+${bestDimDiff.toFixed(2)} SD).`
          : '';
      summary = `${wName}'s edge is primarily driven by ${driverTxt}${counterTxt}.${skillTxt}`;
    }
  }

  return { winner, loser, aWins, totalDiff, parts, headline, summary };
}

/**
 * Compute per-slot positional fit bonus for a player using exact per-season positions (`s[21]`)
 * weighted by minutes, falling back to career `pos` and skill profile when needed.
 */
export function slotFitBonus(player, slot) {
  const counts = { PG: 0, SG: 0, SF: 0, PF: 0, C: 0 };
  let totalMp = 0;
  for (const s of player.s || []) {
    const sp = String(s[21] || '').toUpperCase();
    const mp = Math.max(1, s[4] || 1);
    if (!sp) continue;
    const parts = sp.split('-').filter((x) => counts[x] !== undefined);
    if (parts.length) {
      parts.forEach((pt, idx) => {
        counts[pt] += mp * (idx === 0 ? 1.0 : 0.45);
      });
      totalMp += mp;
    }
  }

  if (totalMp > 0) {
    const share = counts[slot] / totalMp;
    let bestSlot = 'SF';
    let bestVal = -1;
    for (const k of ['PG', 'SG', 'SF', 'PF', 'C']) {
      if (counts[k] > bestVal) { bestVal = counts[k]; bestSlot = k; }
    }
    if (slot === bestSlot || share >= 0.42) return 58;
    if (share >= 0.16) return 38;
    if (share >= 0.06) return 14;
    // Allow genuine natural adjacent stretch only (e.g., high-assist SG at PG, big PF at C)
    if (slot === 'PG' && bestSlot === 'SG' && ((player.apg || 0) >= 6.5 || (player.pd?.[2] || 0) >= 2.2)) return 10;
    if (slot === 'SG' && (bestSlot === 'PG' || bestSlot === 'SF')) return 6;
    if (slot === 'SF' && (bestSlot === 'SG' || bestSlot === 'PF')) return 6;
    if (slot === 'PF' && (bestSlot === 'SF' || bestSlot === 'C')) return 6;
    if (slot === 'C' && bestSlot === 'PF' && ((player.rpg || 0) >= 8.5 || (player.pd?.[4] || 0) >= 1.2)) return 10;
    return -130;
  }

  // Fallback when season-level pos is unavailable
  const p = (player.pos || '').toUpperCase();
  if (slot === 'PG') {
    if (p === 'PG' || p.startsWith('PG')) return 58;
    if (p === 'G' && ((player.apg || 0) >= 5.5 || (player.pd?.[2] || 0) >= 1.5)) return 46;
    if (p === 'G-F' && (player.apg || 0) >= 6.8) return 12;
    return -130;
  }
  if (slot === 'SG') {
    if (p === 'SG' || p.startsWith('SG') || p === 'G-F' || p === 'G') return 52;
    if (p === 'F-G' || p.includes('G')) return 34;
    return -130;
  }
  if (slot === 'SF') {
    if (p === 'SF' || p.startsWith('SF') || p === 'F-G') return 52;
    if (p === 'F' || p === 'G-F' || p === 'SF-PF') return 36;
    return -130;
  }
  if (slot === 'PF') {
    if (p === 'PF' || p.startsWith('PF') || p === 'F-C') return 52;
    if (p === 'F' || p === 'C-F') return 36;
    return -130;
  }
  if (slot === 'C') {
    if (p === 'C' || p.startsWith('C')) return 58;
    if (p === 'F-C' || p === 'C-F') return 36;
    return -130;
  }
  return -130;
}

/**
 * Pick an optimal positional Starting 5 (PG / SG / SF / PF / C) via exact bitmask DP over the candidate pool.
 */
export function pickPositionalStartingFive(candidates, scoreFn = null) {
  const slots = ['PG', 'SG', 'SF', 'PF', 'C'];
  const pool = (candidates || []).filter(Boolean);
  if (!pool.length) return slots.map((sl) => ({ slot: sl, player: null }));

  const valOf = scoreFn || ((p) => p._psi || 0);
  // Exact 5-slot bitmask DP (32 states × pool.length, < 0.05ms) finds globally optimal positional Starting 5
  const dp = new Float64Array(32).fill(-1e12);
  const picks = Array.from({ length: 32 }, () => null);
  dp[0] = 0;
  picks[0] = [null, null, null, null, null];

  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    const baseVal = valOf(p);
    const fits = slots.map((sl) => slotFitBonus(p, sl));
    for (let mask = 31; mask >= 0; mask--) {
      if (dp[mask] < -1e11) continue;
      for (let sIdx = 0; sIdx < 5; sIdx++) {
        if (mask & (1 << sIdx)) continue;
        const nMask = mask | (1 << sIdx);
        const candScore = dp[mask] + baseVal + fits[sIdx];
        if (candScore > dp[nMask]) {
          dp[nMask] = candScore;
          const nextArr = picks[mask].slice();
          nextArr[sIdx] = p;
          picks[nMask] = nextArr;
        }
      }
    }
  }

  // Pick full 5-man mask if at least 5 players exist, else best filled popcount
  let bestMask = 31;
  if (!picks[bestMask]) {
    let maxBits = -1;
    let bestSc = -1e12;
    for (let m = 1; m < 32; m++) {
      if (!picks[m]) continue;
      const bits = ((m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1) + ((m >> 4) & 1));
      if (bits > maxBits || (bits === maxBits && dp[m] > bestSc)) {
        maxBits = bits;
        bestSc = dp[m];
        bestMask = m;
      }
    }
  }
  const finalArr = picks[bestMask] || [null, null, null, null, null];
  return slots.map((sl, idx) => ({ slot: sl, player: finalArr[idx] || null }));
}

/**
 * Franchise Mt. Rushmore: evaluates players strictly on seasons & honors earned with one unified franchise.
 */
export function computeFranchiseRankings(allPlayers, w, benchmarks, teamId, meta, includeLive = true, hasLivePlayoffs = false) {
  const aliasMap = meta.team_alias || {};
  const honorKeys = meta.honor_keys || [];
  const entries = [];

  for (let i = 0; i < allPlayers.length; i++) {
    const p = allPlayers[i];
    const teamSeasons = p.s.filter((s) => {
      if (!includeLive && (s[17] || 0) > 0) return false;
      return canonTeams(s[2], aliasMap).includes(teamId);
    });
    if (!teamSeasons.length) continue;

    const ab = computeSeasonAbilityRaw(teamSeasons, w, false, includeLive, hasLivePlayoffs);
    const hf = calcHonorsFiltered(p, w, honorKeys, { teamId, aliasMap, usedSeasons: teamSeasons, honorAvail: meta.honor_avail || null });
    const mode = benchmarks.normMode || w.norm_mode || 'robust';
    const pkN = robustScaleValue(ab.primeRaw, benchmarks.maxPeak, mode);
    const cmN = robustScaleValue(ab.cum, benchmarks.maxCum, mode);
    const mnN = robustScaleValue(ab.mean, benchmarks.maxMean, mode);
    const abBlend = w.peak_share * pkN + w.cum_share * cmN + w.mean_share * mnN;
    const abIdx = robustScaleValue(abBlend, benchmarks.maxAb, mode);
    const hnIdx = benchmarks.maxHon > 1e-6 ? robustScaleValue(hf.raw, benchmarks.maxHon, mode) : 0.0;
    const fPsi = w.ability_share * abIdx + w.honors_share * hnIdx;

    const gTot = teamSeasons.reduce((acc, s) => acc + s[3], 0) || 1;
    const ppg = teamSeasons.reduce((acc, s) => acc + s[6] * s[3], 0) / gTot;
    const rpg = teamSeasons.reduce((acc, s) => acc + s[7] * s[3], 0) / gTot;
    const apg = teamSeasons.reduce((acc, s) => acc + s[8] * s[3], 0) / gTot;

    entries.push({
      id: p.id,
      player: p,
      n: p.n,
      pos: p.pos,
      fr: teamSeasons[0][0],
      to: teamSeasons[teamSeasons.length - 1][0],
      sn: teamSeasons.length,
      fPsi,
      abIdx,
      hnIdx,
      rings: hf.rings,
      fmvp: hf.fmvp,
      mvp: hf.mvp,
      ppg,
      rpg,
      apg,
    });
  }

  entries.sort((a, b) => b.fPsi - a.fPsi);
  const fPsiById = new Map(entries.map((e) => [e.id, e.fPsi]));
  const starting5 = pickPositionalStartingFive(
    entries.slice(0, 35).map((e) => e.player),
    (p) => fPsiById.get(p.id) || 0
  );
  return { entries, starting5 };
}

/**
 * Greatest NBA Draft Classes (1947-2026) ranked by Top-5 Star Core + Depth PSI.
 */
export function computeDraftClassRankings(rankedPlayers) {
  const byYr = new Map();
  for (let i = 0; i < rankedPlayers.length; i++) {
    const p = rankedPlayers[i];
    if (!p.dy) continue;
    if (!byYr.has(p.dy)) byYr.set(p.dy, []);
    byYr.get(p.dy).push(p);
  }

  const classes = [];
  for (const [year, list] of byYr.entries()) {
    list.sort((a, b) => b._psi - a._psi);
    const top5 = list.slice(0, 5);
    const depth = list.slice(5, 15);
    const top5Sum = top5.reduce((s, p) => s + Math.max(0, p._psi), 0);
    const depthSum = depth.reduce((s, p) => s + Math.max(0, p._psi), 0);
    const classScore = top5Sum + 0.35 * depthSum;
    const rings = list.reduce((s, p) => s + (p._rings || 0), 0);
    const mvps = list.reduce((s, p) => s + (p._mvp || 0), 0);
    const allStars = list.filter((p) => (p.h?.all_star || 0) > 0).length;
    const steal = list.find((p) => p.dp && p.dp >= 15) || null;
    const starting5 = pickPositionalStartingFive(list.slice(0, 20));
    classes.push({
      year,
      count: list.length,
      classScore,
      top5Sum,
      rings,
      mvps,
      allStars,
      top5,
      steal,
      starting5,
      players: list,
    });
  }

  classes.sort((a, b) => b.classScore - a.classScore);
  return classes;
}

/**
 * All-Decade Starting 5 Teams (1950s through 2020s).
 */
export function computeDecadeTeams(rankedPlayers) {
  const decades = [
    { id: '1950s', label: '1950s Pioneers', lo: 1947, hi: 1959 },
    { id: '1960s', label: '1960s Classic Titans', lo: 1960, hi: 1969 },
    { id: '1970s', label: '1970s NBA & ABA Era', lo: 1970, hi: 1979 },
    { id: '1980s', label: '1980s Showtime & Celtics', lo: 1980, hi: 1989 },
    { id: '1990s', label: '1990s Golden Era', lo: 1990, hi: 1999 },
    { id: '2000s', label: '2000s Iso & Twin Towers', lo: 2000, hi: 2009 },
    { id: '2010s', label: '2010s Pace & Space', lo: 2010, hi: 2019 },
    { id: '2020s', label: '2020s Modern Unicorns', lo: 2020, hi: 2029 },
  ];

  return decades.map((dec) => {
    const cands = rankedPlayers.filter((p) => {
      const mid = (p.fr + (p._to || p.to)) / 2;
      return mid >= dec.lo && mid <= dec.hi;
    });
    const starting5 = pickPositionalStartingFive(cands.slice(0, 40));
    const totalPsi = starting5.reduce((s, x) => s + (x.player ? x.player._psi : 0), 0);
    return { ...dec, starting5, totalPsi, poolSize: cands.length };
  });
}

/* ===================================================
   MONTE CARLO WEIGHT-SENSITIVITY RANK-INTERVAL AUDIT
   =================================================== */
export function runMonteCarloRankIntervals(
  rankedPool,
  baseW,
  includeLive = true,
  hasLivePlayoffs = false,
  opts = {}
) {
  const runs = opts.runs || 300;
  const jitter = opts.jitter || 0.20;
  const maxYear = opts.maxYear || null;
  const honorKeys = opts.honorKeys || null;
  const honorAvail = opts.honorAvail || null;
  const completedSeason = opts.completedSeason || 2026;
  const normMode = baseW.norm_mode || 'robust';

  // Evaluate Top 120 candidates (guaranteed to contain Top-5 anchors for every pillar!)
  const cands = rankedPool.slice(0, Math.min(120, rankedPool.length));
  const n = cands.length;
  if (!n) return { runs, jitter, byId: new Map(), summary: [], goatOdds: [] };

  // Deterministic PRNG (Mulberry32) so audit results are reproducible & scientifically auditable
  let seed = 0x51a4e7c1;
  const rand = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const jit = (val, lo, hi) => {
    const factor = 1.0 + (rand() * 2.0 - 1.0) * jitter;
    const nv = val * factor;
    return nv < lo ? lo : (nv > hi ? hi : nv);
  };

  // Precompute baseline honors per candidate (we also jitter era multipliers slightly!)
  const ranksMatrix = Array.from({ length: n }, () => new Uint16Array(runs));
  const firstCount = new Uint16Array(n);
  const tmpPk = new Float64Array(n);
  const tmpCm = new Float64Array(n);
  const tmpMn = new Float64Array(n);
  const tmpHn = new Float64Array(n);
  const abBlendArr = new Float64Array(n);
  const psiArr = new Float64Array(n);
  const order = Array.from({ length: n }, (_, i) => i);

  const effActs = cands.map((p) => (maxYear ? p.s.some((s) => s[0] === maxYear) : p.act === 1));

  for (let r = 0; r < runs; r++) {
    const abS = jit(baseW.ability_share, 0.35, 0.85);
    const hnS = 1.0 - abS;
    const poS = jit(baseW.po_share, 0.35, 0.78);
    const rsS = 1.0 - poS;

    let pkS = jit(baseW.peak_share, 0.15, 0.65);
    let cmS = jit(baseW.cum_share, 0.15, 0.65);
    let mnS = jit(baseW.mean_share, 0.08, 0.45);
    const abTot = pkS + cmS + mnS || 1.0;
    pkS /= abTot; cmS /= abTot; mnS /= abTot;

    let d0 = jit(baseW.dim_scoring ?? 0.28, 0.10, 0.45);
    let d1 = jit(baseW.dim_defense ?? 0.26, 0.10, 0.45);
    let d2 = jit(baseW.dim_playmaking ?? 0.14, 0.05, 0.30);
    let d3 = jit(baseW.dim_off_impact ?? 0.21, 0.08, 0.35);
    let d4 = jit(baseW.dim_rebounding ?? 0.11, 0.04, 0.25);
    const dTot = d0 + d1 + d2 + d3 + d4 || 1.0;
    d0 /= dTot; d1 /= dTot; d2 /= dTot; d3 /= dTot; d4 /= dTot;

    const tw = {
      ...baseW,
      ability_share: abS,
      honors_share: hnS,
      rs_share: rsS,
      po_share: poS,
      peak_share: pkS,
      cum_share: cmS,
      mean_share: mnS,
      prime_decay: jit(baseW.prime_decay ?? 0.72, 0.55, 0.88),
      cum_decay: jit(baseW.cum_decay ?? 0.92, 0.84, 0.97),
      bayes_prior: jit(baseW.bayes_prior ?? 6.0, 3.0, 10.0),
      dim_scoring: d0,
      dim_defense: d1,
      dim_playmaking: d2,
      dim_off_impact: d3,
      dim_rebounding: d4,
      nba_ability_classic: jit(baseW.nba_ability_classic, 0.68, 1.0),
      nba_honors_classic: jit(baseW.nba_honors_classic, 0.60, 1.0),
      aba_ability_late: jit(baseW.aba_ability_late, 0.72, 1.0),
      aba_honors_late: jit(baseW.aba_honors_late, 0.58, 1.0),
    };

    for (let i = 0; i < n; i++) {
      const p = cands[i];
      const ab = computeSeasonAbilityRaw(p.s, tw, effActs[i], includeLive, hasLivePlayoffs, maxYear);
      const hf = calcHonorsFiltered(p, tw, honorKeys, {
        maxYear,
        excludeLive: !includeLive,
        completedSeason,
        usedSeasons: ab.usedSeasons,
        honorAvail,
      });
      tmpPk[i] = ab.primeRaw;
      tmpCm[i] = ab.cum;
      tmpMn[i] = ab.mean;
      tmpHn[i] = hf.raw;
    }

    const ancPk = top5Anchor(tmpPk, normMode);
    const ancCm = top5Anchor(tmpCm, normMode);
    const ancMn = top5Anchor(tmpMn, normMode);
    const ancHn = top5Anchor(tmpHn, normMode);

    for (let i = 0; i < n; i++) {
      const pkN = robustScaleValue(tmpPk[i], ancPk, normMode);
      const cmN = robustScaleValue(tmpCm[i], ancCm, normMode);
      const mnN = robustScaleValue(tmpMn[i], ancMn, normMode);
      abBlendArr[i] = pkS * pkN + cmS * cmN + mnS * mnN;
    }

    const ancAb = top5Anchor(abBlendArr, normMode);
    for (let i = 0; i < n; i++) {
      const abIdx = robustScaleValue(abBlendArr[i], ancAb, normMode);
      const hnIdx = ancHn > 1e-6 ? robustScaleValue(tmpHn[i], ancHn, normMode) : 0.0;
      psiArr[i] = abS * abIdx + hnS * hnIdx;
    }

    order.sort((a, b) => psiArr[b] - psiArr[a]);
    firstCount[order[0]]++;
    for (let rk = 0; rk < n; rk++) {
      ranksMatrix[order[rk]][r] = rk + 1;
    }
  }

  const byId = new Map();
  const summary = [];
  const goatOdds = [];
  for (let i = 0; i < n; i++) {
    const arr = Array.from(ranksMatrix[i]).sort((a, b) => a - b);
    const p05 = arr[Math.floor(runs * 0.05)];
    const med = arr[Math.floor(runs * 0.50)];
    const p95 = arr[Math.min(runs - 1, Math.floor(runs * 0.95))];
    const minRk = arr[0];
    const maxRk = arr[runs - 1];
    const pct1 = (firstCount[i] / runs) * 100.0;
    const rec = {
      id: cands[i].id,
      player: cands[i],
      baseRank: cands[i]._rank,
      minRk,
      p05,
      med,
      p95,
      maxRk,
      span90: p95 - p05,
      pct1,
    };
    byId.set(cands[i].id, rec);
    if (i < 35) summary.push(rec);
    if (pct1 > 0) goatOdds.push({ name: cands[i].n, id: cands[i].id, pct: pct1 });
  }
  goatOdds.sort((a, b) => b.pct - a.pct);
  return { runs, jitter, byId, summary, goatOdds };
}

/* ===================================================
   SAVED FORMULA PROFILES & SHAREABLE URL HASH CODEC
   =================================================== */
const STORAGE_KEY = 'nba_psi_v14_saved_profiles';

export function loadSavedProfiles() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('nba_psi_v12_saved_profiles');
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveFormulaProfile(name, weights) {
  const list = loadSavedProfiles().filter((x) => x.name !== name);
  list.unshift({
    id: `prof_${Date.now()}`,
    name: name.trim(),
    savedAt: new Date().toISOString(),
    weights: cloneWeights(weights),
  });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // Ignore private-mode / quota storage errors gracefully
  }
  return list;
}

export function deleteFormulaProfile(id) {
  const list = loadSavedProfiles().filter((x) => x.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors gracefully
  }
  return list;
}

const WEIGHT_BOUNDS = {
  ability_share: [0.05, 0.95],
  honors_share: [0.05, 0.95],
  rs_share: [0.10, 0.90],
  po_share: [0.10, 0.90],
  peak_share: [0.0, 1.0],
  cum_share: [0.0, 1.0],
  mean_share: [0.0, 1.0],
  prime_decay: [0.40, 0.96],
  cum_decay: [0.70, 0.99],
  bayes_prior: [0.5, 16.0],
  active_aging_tax: [0.0, 0.40],
  weakness_mult: [1.0, 2.0],
  dim_scoring: [0.0, 1.0],
  dim_defense: [0.0, 1.0],
  dim_playmaking: [0.0, 1.0],
  dim_off_impact: [0.0, 1.0],
  dim_rebounding: [0.0, 1.0],
  aba_ability_early: [0.0, 1.2],
  aba_ability_late: [0.0, 1.2],
  aba_honors_early: [0.0, 1.2],
  aba_honors_late: [0.0, 1.2],
  nba_ability_pioneer: [0.0, 1.2],
  nba_ability_classic: [0.0, 1.2],
  nba_ability_expansion: [0.0, 1.2],
  nba_honors_pioneer: [0.0, 1.4],
  nba_honors_classic: [0.0, 1.4],
  nba_honors_expansion: [0.0, 1.4],
};

/**
 * Strict allowlist validator for untrusted formula weights (URL hash, JSON import, saved profiles).
 * Prevents prototype pollution, NaN/Inf corruption, and out-of-range weight ratios.
 */
export function sanitizeWeights(untrusted, defaults) {
  const w = cloneWeights(defaults);
  if (!untrusted || typeof untrusted !== 'object') return w;
  const hasOwn = Object.prototype.hasOwnProperty;
  const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  for (const k of Object.keys(defaults)) {
    if (k === 'honors') continue;
    if (!hasOwn.call(untrusted, k)) continue;
    if (k === 'norm_mode') {
      if (untrusted[k] === 'robust' || untrusted[k] === 'linear') w.norm_mode = untrusted[k];
      continue;
    }
    const raw = Number(untrusted[k]);
    if (!Number.isFinite(raw)) continue;
    const [lo, hi] = WEIGHT_BOUNDS[k] || [0, 100];
    w[k] = clampNum(raw, lo, hi);
  }

  if (hasOwn.call(untrusted, 'honors') && untrusted.honors && typeof untrusted.honors === 'object') {
    for (const hk of Object.keys(defaults.honors)) {
      if (!hasOwn.call(untrusted.honors, hk)) continue;
      const raw = Number(untrusted.honors[hk]);
      if (Number.isFinite(raw)) w.honors[hk] = clampNum(raw, 0, 50);
    }
  }

  // Enforce normalized simplex constraints
  if (hasOwn.call(untrusted, 'ability_share') && !hasOwn.call(untrusted, 'honors_share')) {
    w.honors_share = Math.max(0.05, 1.0 - w.ability_share);
  } else if (hasOwn.call(untrusted, 'honors_share') && !hasOwn.call(untrusted, 'ability_share')) {
    w.ability_share = Math.max(0.05, 1.0 - w.honors_share);
  } else {
    const abHn = w.ability_share + w.honors_share;
    if (abHn > 1e-6) { w.ability_share /= abHn; w.honors_share /= abHn; }
  }

  if (hasOwn.call(untrusted, 'po_share') && !hasOwn.call(untrusted, 'rs_share')) {
    w.rs_share = Math.max(0.10, 1.0 - w.po_share);
  } else if (hasOwn.call(untrusted, 'rs_share') && !hasOwn.call(untrusted, 'po_share')) {
    w.po_share = Math.max(0.10, 1.0 - w.rs_share);
  } else {
    const rsPo = w.rs_share + w.po_share;
    if (rsPo > 1e-6) { w.rs_share /= rsPo; w.po_share /= rsPo; }
  }

  const pTot = w.peak_share + w.cum_share + w.mean_share;
  if (pTot > 1e-6) { w.peak_share /= pTot; w.cum_share /= pTot; w.mean_share /= pTot; }
  else { w.peak_share = defaults.peak_share; w.cum_share = defaults.cum_share; w.mean_share = defaults.mean_share; }

  const dTot = w.dim_scoring + w.dim_defense + w.dim_playmaking + w.dim_off_impact + w.dim_rebounding;
  if (dTot > 1e-6) {
    w.dim_scoring /= dTot;
    w.dim_defense /= dTot;
    w.dim_playmaking /= dTot;
    w.dim_off_impact /= dTot;
    w.dim_rebounding /= dTot;
  } else {
    w.dim_scoring = defaults.dim_scoring;
    w.dim_defense = defaults.dim_defense;
    w.dim_playmaking = defaults.dim_playmaking;
    w.dim_off_impact = defaults.dim_off_impact;
    w.dim_rebounding = defaults.dim_rebounding;
  }
  return w;
}

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64url) {
  const pad = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const bin = atob(pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeWeightsToHash(weights, defaults) {
  const diff = {};
  for (const k of Object.keys(defaults)) {
    if (k === 'honors') continue;
    if (typeof defaults[k] === 'string') {
      if (weights[k] && weights[k] !== defaults[k]) diff[k] = weights[k];
    } else if (Math.abs((weights[k] ?? 0) - (defaults[k] ?? 0)) > 1e-4) {
      diff[k] = Number(weights[k].toFixed(4));
    }
  }
  const hDiff = {};
  for (const k of Object.keys(defaults.honors)) {
    if (Math.abs((weights.honors[k] ?? 0) - (defaults.honors[k] ?? 0)) > 1e-4) {
      hDiff[k] = Number(weights.honors[k].toFixed(3));
    }
  }
  if (Object.keys(hDiff).length) diff.honors = hDiff;
  return `#w=${utf8ToBase64Url(JSON.stringify(diff))}`;
}

export function decodeWeightsFromHash(hashStr, defaults) {
  if (!hashStr) return null;
  try {
    const clean = String(hashStr).replace(/^#/, '');
    const raw = new URLSearchParams(clean).get('w');
    if (!raw) return null;
    const diff = JSON.parse(base64UrlToUtf8(raw));
    return sanitizeWeights(diff, defaults);
  } catch {
    return null;
  }
}

/**
 * Resolve Compare (cmpA, cmpB) safely when scope or Time-Slider changes:
 * - Restores user's preferred pair whenever both players are back in scope
 * - Guarantees cmpA !== cmpB (eliminating "Jordan vs. Jordan" self-mirroring!)
 */
export function resolveComparePairInScope(preferredA, preferredB, currentA, currentB, ranked) {
  if (!ranked || !ranked.length) return [currentA, currentB];
  const inScope = new Set(ranked.map((p) => p.id));
  let a = inScope.has(preferredA) ? preferredA : (inScope.has(currentA) ? currentA : null);
  let b = inScope.has(preferredB) ? preferredB : (inScope.has(currentB) ? currentB : null);
  if (!a) a = ranked.find((p) => p.id !== b)?.id || ranked[0].id;
  if (!b || b === a) b = ranked.find((p) => p.id !== a)?.id || ranked[Math.min(1, ranked.length - 1)].id;
  return [a, b];
}
