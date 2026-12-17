/* NBA Experimental Simulation Lab Engine (PSI v1.4)
 *  - 8-Man Rotations (5 Starters: PG/SG/SF/PF/C + 3 Substitutes: 6TH/7TH/8TH)
 *  - Exact Per-Season / Prime / Career Player Version Resolver (all 27,504 seasons 1947-2027)
 *  - "Only One Basketball" Usage Overlap, Off-Ball Gravity & Defensive Synergy Model
 *  - Era Ruleset Engine (Era-Neutral · 1990s Physical Hand-Check · 2020s Pace & Space)
 *  - Duo Partner Synergy Scanner ("What if Player A teams up with Player B?")
 *  - Year-by-Year Authentic Historical NBA League Builder (1955-2027) + Cross-Era Dynasty/Franchise Presets
 *  - Full 82-Game Regular Season Simulator (Standings, MVP, DPOY, 6MOY, Scoring Title)
 *  - Auto-Seeded 8-Team / 16-Team Best-of-7 Playoff Bracket + 100-Season Monte Carlo Engine
 */

import { L, playerDisplayName } from './i18n.js';
import { canonTeams, slotFitBonus } from './engine.js';
import { getFranchiseAllCodes } from './teamLogos.js';

export const SLOTS_5V5 = ['PG', 'SG', 'SF', 'PF', 'C'];
export const SLOTS_8MAN = ['PG', 'SG', 'SF', 'PF', 'C', '6TH', '7TH', '8TH'];

export const RULESETS = [
  {
    id: 'neutral',
    en: 'Era-Neutral Standard',
    zh: '跨时代均衡规则',
    descEn: 'Balanced modern/classic weights across shooting, rim protection, playmaking & rebounding.',
    descZh: '兼顾投射空间、护框防守、组织与篮板的跨时代均衡尺度。',
    pace: 105.5,
    dimMult: [1.0, 1.0, 1.0, 1.0, 1.0],
    spaceWeight: 1.0,
    rimWeight: 1.0,
    usageTaxMult: 1.0,
  },
  {
    id: 'physical90s',
    en: '1990s Physical Hand-Check',
    zh: '90年代对抗与禁区规则',
    descEn: 'Rewards rim protection, rebounding, post dominance & tough mid-range creation; softer spacing tax.',
    descZh: '强化护框防守、篮板与单打硬度，降低双塔空间惩罚，节奏偏慢。',
    pace: 96.5,
    dimMult: [1.02, 1.18, 0.94, 0.96, 1.22],
    spaceWeight: 0.65,
    rimWeight: 1.35,
    usageTaxMult: 0.85,
  },
  {
    id: 'pace2020s',
    en: '2020s Pace & Space',
    zh: '2020s 空间与提速规则',
    descEn: 'Heavily rewards high-efficiency perimeter gravity, playmaking hubs & switchable defense; taxes paint clogs.',
    descZh: '显著放大高效率外线牵制、组织核心与无限换防，严惩无投射拥堵阵容。',
    pace: 114.5,
    dimMult: [1.08, 0.96, 1.16, 1.12, 0.86],
    spaceWeight: 1.45,
    rimWeight: 0.82,
    usageTaxMult: 1.18,
  },
];

export const SIM_PRESETS = [
  {
    id: 'curry_shaq_vs_mj_jokic',
    name: 'Dream Duo: \'16 Curry + \'00 Shaq vs. \'91 MJ + \'23 Jokić',
    nameZh: '梦幻双核：16库里+00奥尼尔 vs 91乔丹+23约基奇',
    cap: 0,
    ruleset: 'neutral',
    teamAName: 'Gravity & Diesel (\'16 Curry + \'00 Shaq)',
    teamANameZh: '库鲨组合（16库里+00奥尼尔）',
    teamBName: 'Air & Joker (\'91 MJ + \'23 Jokić)',
    teamBNameZh: '乔约组合（91乔丹+23约基奇）',
    teamA: [
      { id: 'curryst01', ver: 2016 },
      { id: 'thompkl01', ver: 2016 },
      { id: 'leonaka01', ver: 2019 },
      { id: 'garneke01', ver: 2004 },
      { id: 'onealsh01', ver: 2000 },
      { id: 'ginobma01', ver: 2008 },
      { id: 'iguodan01', ver: 2015 },
      { id: 'horryro01', ver: 2002 },
    ],
    teamB: [
      { id: 'paytoga01', ver: 1996 },
      { id: 'jordami01', ver: 1991 },
      { id: 'pippesc01', ver: 1996 },
      { id: 'duncati01', ver: 2003 },
      { id: 'jokicni01', ver: 2023 },
      { id: 'kukocto01', ver: 1996 },
      { id: 'carusal01', ver: 2024 },
      { id: 'waltobi01', ver: 1986 },
    ],
  },
  {
    id: 'alltime_1v2',
    name: 'All-Time 1st vs. 2nd 8-Man Rotation',
    nameZh: '历史一阵 vs 二阵（8人完整轮换）',
    cap: 0,
    ruleset: 'neutral',
    teamAName: 'All-Time 1st Rotation',
    teamANameZh: '历史一阵 8 人轮换',
    teamBName: 'All-Time 2nd Rotation',
    teamBNameZh: '历史二阵 8 人轮换',
    teamA: [
      { id: 'johnsma02', ver: 'prime' },
      { id: 'jordami01', ver: 'prime' },
      { id: 'jamesle01', ver: 'prime' },
      { id: 'duncati01', ver: 'prime' },
      { id: 'abdulka01', ver: 'prime' },
      { id: 'westje01', ver: 'prime' },
      { id: 'ervinju01', ver: 'prime' },
      { id: 'russebi01', ver: 'prime' },
    ],
    teamB: [
      { id: 'curryst01', ver: 'prime' },
      { id: 'bryanko01', ver: 'prime' },
      { id: 'birdla01', ver: 'prime' },
      { id: 'antetgi01', ver: 'prime' },
      { id: 'onealsh01', ver: 'prime' },
      { id: 'roberos01', ver: 'prime' },
      { id: 'duranke01', ver: 'prime' },
      { id: 'olajuha01', ver: 'prime' },
    ],
  },
  {
    id: 'bulls96_vs_warriors17',
    name: '1996 Bulls vs. 2017 Warriors (Exact 8-Man Rosters)',
    nameZh: '1996 公牛 vs 2017 勇士（原班 8 人真实阵容）',
    cap: 0,
    ruleset: 'neutral',
    teamAName: '1995–96 Chicago Bulls (72–10)',
    teamANameZh: '1995–96 芝加哥公牛 (72胜)',
    teamBName: '2016–17 Golden State Warriors (16–1 PO)',
    teamBNameZh: '2016–17 金州勇士 (季后赛16胜1负)',
    teamA: [
      { id: 'harpero01', ver: 1996 },
      { id: 'jordami01', ver: 1996 },
      { id: 'pippesc01', ver: 1996 },
      { id: 'rodmade01', ver: 1996 },
      { id: 'longllu01', ver: 1996 },
      { id: 'kukocto01', ver: 1996 },
      { id: 'kerrst01', ver: 1996 },
      { id: 'wennibi01', ver: 1996 },
    ],
    teamB: [
      { id: 'curryst01', ver: 2017 },
      { id: 'thompkl01', ver: 2017 },
      { id: 'duranke01', ver: 2017 },
      { id: 'greendr01', ver: 2017 },
      { id: 'pachuza01', ver: 2017 },
      { id: 'iguodan01', ver: 2017 },
      { id: 'livinsh01', ver: 2017 },
      { id: 'westda01', ver: 2017 },
    ],
  },
  {
    id: 'cap_320',
    name: '320 PSI Salary-Cap 8-Man Draft Battle',
    nameZh: '320 PSI 工资帽 8 人轮换对决',
    cap: 320,
    ruleset: 'pace2020s',
    teamAName: 'Two-Way Depth Squad ($320)',
    teamANameZh: '攻防均衡深度队 ($320)',
    teamBName: 'Top-Heavy Super Duo ($320)',
    teamBNameZh: '顶级双核巨星队 ($320)',
    teamA: [
      { id: 'paulch01', ver: 'prime' },
      { id: 'ginobma01', ver: 'prime' },
      { id: 'leonaka01', ver: 'prime' },
      { id: 'garneke01', ver: 'prime' },
      { id: 'olajuha01', ver: 'prime' },
      { id: 'billuch01', ver: 'prime' },
      { id: 'battish01', ver: 'prime' },
      { id: 'gasolma01', ver: 'prime' },
    ],
    teamB: [
      { id: 'curryst01', ver: 2016 },
      { id: 'jordami01', ver: 1991 },
      { id: 'bowenbr01', ver: 2005 },
      { id: 'greendr01', ver: 2016 },
      { id: 'chandty01', ver: 2011 },
      { id: 'kerrst01', ver: 1996 },
      { id: 'horryro01', ver: 2002 },
      { id: 'bogutan01', ver: 2015 },
    ],
  },
  {
    id: 'live_2627',
    name: '2026–27 Live West vs. East (8-Man All-Stars)',
    nameZh: '2026–27 实时西部 vs 东部 8 人全明星',
    cap: 0,
    ruleset: 'pace2020s',
    teamAName: '2026–27 West Stars',
    teamANameZh: '2026–27 西部群星',
    teamBName: '2026–27 East Stars',
    teamBNameZh: '2026–27 东部群星',
    teamA: [
      { id: 'gilgesh01', ver: 2027 },
      { id: 'edwaran01', ver: 2027 },
      { id: 'doncilu01', ver: 2027 },
      { id: 'wembavi01', ver: 2027 },
      { id: 'jokicni01', ver: 2027 },
      { id: 'curryst01', ver: 2027 },
      { id: 'duranke01', ver: 2027 },
      { id: 'davisan02', ver: 2027 },
    ],
    teamB: [
      { id: 'brunsja01', ver: 2027 },
      { id: 'mitchdo01', ver: 2027 },
      { id: 'tatumja01', ver: 2027 },
      { id: 'antetgi01', ver: 2027 },
      { id: 'townska01', ver: 2027 },
      { id: 'cunnica01', ver: 2027 },
      { id: 'brownja02', ver: 2027 },
      { id: 'mobleev01', ver: 2027 },
    ],
  },
];

/* Conference mapping covering modern & historical NBA franchises (1947–2027) */
const EAST_TEAMS = new Set([
  'ATL', 'BAL', 'BKN', 'BOS', 'BRK', 'BUF', 'CAP', 'CHH', 'CHI', 'CHO', 'CHP', 'CHZ', 'CIN', 'CLE',
  'DET', 'INA', 'IND', 'MIA', 'MIL', 'NJA', 'NJN', 'NYA', 'NYK', 'NYN', 'ORL', 'PHI', 'PHW', 'PRO',
  'SYR', 'TOR', 'WAS', 'WSB', 'CHA', 'BLB', 'CHS', 'TRH', 'WSC', 'INO', 'FTW', 'ROC',
]);
const WEST_TEAMS = new Set([
  'DAL', 'DEN', 'DLC', 'DNA', 'DNR', 'GSW', 'HOU', 'KCK', 'KCO', 'LAC', 'LAL', 'MEM', 'MIN', 'MNL',
  'NOH', 'NOJ', 'NOK', 'NOP', 'OKC', 'PHO', 'PHX', 'POR', 'SAA', 'SAC', 'SAS', 'SDC',
  'SDR', 'SEA', 'SFW', 'STL', 'TEX', 'UTA', 'VAN', 'MLH', 'TRI', 'AND', 'SHE', 'WAT',
]);

/* Canonical 16 Greatest Historical Dynasties (8 East / 8 West by exact championship year) */
export const DYNASTY_SPECS_16 = [
  { year: 1996, tm: 'CHI', conf: 'E', labelEn: '1996 Bulls', labelZh: '96 公牛' },
  { year: 1986, tm: 'BOS', conf: 'E', labelEn: '1986 Celtics', labelZh: '86 凯尔特人' },
  { year: 2013, tm: 'MIA', conf: 'E', labelEn: '2013 Heat', labelZh: '13 热火' },
  { year: 1983, tm: 'PHI', conf: 'E', labelEn: '1983 76ers', labelZh: '83 76人' },
  { year: 2016, tm: 'CLE', conf: 'E', labelEn: '2016 Cavaliers', labelZh: '16 骑士' },
  { year: 2004, tm: 'DET', conf: 'E', labelEn: '2004 Pistons', labelZh: '04 活塞' },
  { year: 2024, tm: 'BOS', conf: 'E', labelEn: '2024 Celtics', labelZh: '24 凯尔特人' },
  { year: 1965, tm: 'BOS', conf: 'E', labelEn: '1965 Celtics', labelZh: '65 凯尔特人' },
  { year: 2017, tm: 'GSW', conf: 'W', labelEn: '2017 Warriors', labelZh: '17 勇士' },
  { year: 2001, tm: 'LAL', conf: 'W', labelEn: '2001 Lakers', labelZh: '01 湖人' },
  { year: 1987, tm: 'LAL', conf: 'W', labelEn: '1987 Lakers', labelZh: '87 湖人' },
  { year: 2014, tm: 'SAS', conf: 'W', labelEn: '2014 Spurs', labelZh: '14 马刺' },
  { year: 2023, tm: 'DEN', conf: 'W', labelEn: '2023 Nuggets', labelZh: '23 掘金' },
  { year: 2011, tm: 'DAL', conf: 'W', labelEn: '2011 Mavericks', labelZh: '11 独行侠' },
  { year: 1972, tm: 'LAL', conf: 'W', labelEn: '1972 Lakers', labelZh: '72 湖人' },
  { year: 2025, tm: 'OKC', conf: 'W', labelEn: '2025 Thunder', labelZh: '25 雷霆' },
];

export function getRuleset(id) {
  return RULESETS.find((r) => r.id === id) || RULESETS[0];
}

export function normalizeSlotEntry(entry) {
  if (!entry) return null;
  if (typeof entry === 'string') return { id: entry, ver: 'prime' };
  if (entry.id) {
    const out = { id: entry.id, ver: entry.ver ?? 'prime' };
    if (entry.tm) out.tm = entry.tm;
    return out;
  }
  return null;
}

export function isNaturalForSlot(pos, slot, player = null) {
  if (slot === '6TH' || slot === '7TH' || slot === '8TH') return true;
  const p = (pos || '').toUpperCase();
  if (slot === 'PG') {
    if (p.startsWith('C')) return false;
    return p === 'PG' || p === 'G' || p.startsWith('PG') || p === 'G-F' || (player && !p.startsWith('PF') && (player.pd?.[2] || 0) >= 2.2);
  }
  if (slot === 'SG') return p === 'SG' || p === 'G' || p.includes('G') || p === 'F-G';
  if (slot === 'SF') return p === 'SF' || p === 'F' || p === 'F-G' || p === 'G-F' || p === 'SF-PF';
  if (slot === 'PF') return p === 'PF' || p === 'F' || p === 'F-C' || p === 'C-F' || p.includes('PF') || (p.startsWith('F') && player && (player.rpg >= 7.5 || (player.pd?.[4] || 0) >= 0.8));
  if (slot === 'C') return p === 'C' || p.startsWith('C') || p === 'F-C';
  return true;
}

/**
 * Unified 3-Tier Positional Fit Evaluator — single source of truth across Spin-Draft Fit Engine,
 * Candidate Badges, Position Filter Pills, and Auto-Slot selection (zero Bait-and-Switch).
 *
 * Tiers:
 *  - 'natural'  (posFit = 1.00, talentMult = 1.00): Exact season pos matches slot, OR career
 *               minutes-weighted slotFitBonus >= 14 (>=6% career mins), OR qualified small-ball C
 *               (PF/F with elite defense >= 1.8 or rpg >= 8.0, e.g. Draymond Green), OR qualified
 *               point-hub PG (non-C with playmaking >= 2.2 or apg >= 6.5).
 *  - 'flex'     (posFit = 0.88, talentMult = 0.98): Adjacent 1-position stretch (slotFitBonus >= 6,
 *               e.g. Curry @ SG, Kawhi @ SG). Mild Structure adjustment; NOT flagged as OOP.
 *  - 'hard_oop' (posFit = 0.25, talentMult = 0.82): True non-adjacent mismatch (e.g. Curry @ C,
 *               Westbrook @ PF, Wemby @ SG, Shaq @ PG). Severe Structure + Talent + Grade cap.
 */
export function evaluateSlotPositionFit(instOrPlayer, slot) {
  if (!instOrPlayer || slot === '6TH' || slot === '7TH' || slot === '8TH') {
    return { tier: 'natural', posFit: 1.0, talentMult: 1.0, bonus: 58, seasonMatch: true };
  }
  const player = instOrPlayer.player || instOrPlayer;
  const seasonPos = String(instOrPlayer.pos || player?.pos || '').toUpperCase().trim();
  const dims = instOrPlayer.dims || player?.pd || [0, 0, 0, 0, 0];
  const rpg = Number(instOrPlayer.rpg ?? player?.rpg ?? 0);
  const apg = Number(instOrPlayer.apg ?? player?.apg ?? 0);
  const bonus = player ? slotFitBonus(player, slot) : 0;

  // Check exact single-season position label (e.g. 'SF', 'SF-PF', or legacy generic 'G'/'F'/'F-C')
  const parts = seasonPos.split('-').map((x) => x.trim()).filter(Boolean);
  let seasonMatch = parts.includes(slot);
  if (!seasonMatch) {
    if (slot === 'PG' && seasonPos === 'G' && (apg >= 5.0 || (dims[2] || 0) >= 1.2 || bonus >= 14)) seasonMatch = true;
    else if (slot === 'SG' && (seasonPos === 'G' || seasonPos === 'G-F' || seasonPos === 'F-G')) seasonMatch = true;
    else if (slot === 'SF' && (seasonPos === 'F' || seasonPos === 'F-G' || seasonPos === 'G-F')) seasonMatch = true;
    else if (slot === 'PF' && (seasonPos === 'F' || seasonPos === 'F-C' || seasonPos === 'C-F')) seasonMatch = true;
    else if (slot === 'C' && (seasonPos === 'C' || seasonPos === 'C-F' || seasonPos === 'F-C')) seasonMatch = true;
  }

  // Qualified small-ball Center (e.g., Draymond Green, defensive/rebounding PFs)
  const isSmallBallC = slot === 'C' &&
    (parts.includes('PF') || seasonPos === 'F' || seasonPos === 'F-C' || seasonPos === 'C-F') &&
    ((dims[1] || 0) >= 1.8 || (player?.pd?.[1] || 0) >= 1.8 || rpg >= 8.0);

  // Qualified Point-Hub PG (non-Centers with elite playmaking, e.g., LeBron, Luka, Harden, Oscar)
  const isPointHubPG = slot === 'PG' &&
    !parts.includes('C') &&
    seasonPos !== 'C' &&
    ((dims[2] || 0) >= 2.2 || (player?.pd?.[2] || 0) >= 2.2 || apg >= 6.5);

  if (seasonMatch || bonus >= 14 || isSmallBallC || isPointHubPG) {
    return { tier: 'natural', posFit: 1.0, talentMult: 1.0, bonus, seasonMatch };
  }
  if (bonus >= 6) {
    return { tier: 'flex', posFit: 0.88, talentMult: 0.98, bonus, seasonMatch: false };
  }
  return { tier: 'hard_oop', posFit: 0.25, talentMult: 0.82, bonus, seasonMatch: false };
}

/**
 * Select the single most authentic starting slot index (0..4 for PG..C) for a player,
 * using minutes-weighted per-season positions via `slotFitBonus` before any fallback.
 */
export function pickPrimarySlotIndex(player, avoidIdx = -1) {
  if (!player) return avoidIdx === 0 ? 1 : 0;
  let bestIdx = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < 5; i++) {
    if (i === avoidIdx) continue;
    const sc = slotFitBonus(player, SLOTS_5V5[i]);
    if (sc > bestScore) {
      bestScore = sc;
      bestIdx = i;
    }
  }
  if (bestIdx >= 0 && bestScore > -100) return bestIdx;
  for (let i = 0; i < 5; i++) {
    if (i !== avoidIdx && isNaturalForSlot(player.pos, SLOTS_5V5[i], player)) return i;
  }
  return avoidIdx === 0 ? 1 : 0;
}

/**
 * Build a balanced, non-overlapping 8-man Team A (anchored around a Duo) and equal-cap rival Team B.
 */
export function buildPairedDuoMatchup(anchorId, anchorVer, partnerId, ranked, byId, ruleset = 'neutral') {
  const pA = byId.get(anchorId);
  const pB = byId.get(partnerId);
  if (!pA || !pB) return null;
  const pairCap = Math.max(320, Math.round((pA._psi + pB._psi) * 2.15));
  const teamA = autoBuildUnderCap(ranked, pairCap, new Set([anchorId, partnerId]));
  const slotA = pickPrimarySlotIndex(pA);
  const slotB = pickPrimarySlotIndex(pB, slotA);
  teamA[slotA] = { id: anchorId, ver: anchorVer || 'prime' };
  teamA[slotB] = { id: partnerId, ver: 'prime' };

  const evA = evaluateTeam8Man(teamA, byId, { ruleset, mode: 'playoffs' });
  const usedByA = new Set(teamA.map((x) => normalizeSlotEntry(x)?.id).filter(Boolean));
  const rivalCap = Math.max(300, Math.round(evA.totalPsi));
  const teamB = autoBuildUnderCap(ranked, rivalCap, usedByA);
  return { teamA, teamB, rivalCap, slotA, slotB };
}

/**
 * Resolve a player + version ('prime' | 'career' | exact season year like 1996 or 2016)
 * into a unified simulation profile grounded in PSI v1.4's orthogonal 5-skill vectors.
 */
export function resolvePlayerInstance(entry, byId, opts = {}) {
  const norm = normalizeSlotEntry(entry);
  if (!norm) return null;
  const p = byId.get(norm.id);
  if (!p) return null;

  const ver = norm.ver ?? 'prime';
  const useOfficial = Boolean(opts?.officialBaseline && Array.isArray(p.pa));
  const rawPsi = useOfficial ? p.pa[0] : p._psi;
  const rawAb = useOfficial ? p.pa[1] : p._ab;
  const rawPk = useOfficial ? p.pa[3] : p._pk;
  const rawPoElev = useOfficial ? p.pa[7] : p._poElev;
  const rawPoElevQual = useOfficial ? (((p.pa[9] || 0) & 1) !== 0) : Boolean(p._poElevQual);

  const basePsi = Number.isFinite(rawPsi) ? rawPsi : 20;
  const clampedPsiCost = Math.max(8, Math.min(100, basePsi));
  const basePk = Number.isFinite(rawPk) ? rawPk : 35;
  const baseAb = Number.isFinite(rawAb) ? rawAb : basePk * 0.92;
  const poElev = rawPoElevQual && rawPoElev !== null && rawPoElev !== undefined ? rawPoElev : 0;

  // Exact Single-Season Mode (e.g., 1996 Jordan, 2000 Shaq, 2016 Curry, 2027 Wemby)
  if (typeof ver === 'number' || /^\d{4}$/.test(String(ver))) {
    const yr = Number(ver);
    const sameYr = (p.s || []).filter((row) => row[0] === yr).sort((a, b) => (b[4] || 0) - (a[4] || 0));
    const s = sameYr[0] || (p.s || []).slice().sort((a, b) => b[12] - a[12])[0];
    if (s) {
      const gp = s[3] || 70;
      const mp = s[4] || 0;
      const poMp = s[5] || 0;
      const isLiveProvisional = (s[17] || 0) > 0;
      const projMp = isLiveProvisional ? mp / Math.max(0.15, s[17]) : mp;
      // Blend actual played minutes with pace-projected minutes for provisional live seasons
      // so 20–25 game samples cannot bypass Bayesian shrinkage and spike to 100.0 PK!
      const effMp = isLiveProvisional ? (0.50 * mp + 0.50 * projMp) : mp;
      // Bayesian minutes shrinkage prevents tiny-sample cameos (e.g. 3G/8MP) from spiking to 100.0 PK
      // while leaving legitimate full-season stars (~2,400–3,200 MP) untouched.
      const mpTrust = Math.min(1.0, (effMp / (effMp + 550)) * 1.18);
      const poTrust = poMp > 0 ? Math.min(1.0, poMp / (poMp + 180)) : 0;

      const rawDims = Array.isArray(s[18]) && s[18].length === 5
        ? s[18].map((v) => (v === null || v === undefined ? 0 : v / 10.0))
        : (p.pd || [0, 0, 0, 0, 0]);
      const dims = mpTrust < 0.75
        ? rawDims.map((v) => (v > 0 ? v * mpTrust : v))
        : rawDims;

      const rawRsZ = s[12] || 0;
      const rsZ = rawRsZ >= 0 ? rawRsZ * mpTrust : rawRsZ * Math.max(0.55, mpTrust);
      const fallbackPoZ = isLiveProvisional ? Math.min(3.0, rsZ * 0.78) : rsZ * 0.85;
      const rawPoZ = poMp > 0 ? (s[14] ?? fallbackPoZ) : fallbackPoZ;
      const poZ = poMp > 0 ? (rawPoZ * poTrust + fallbackPoZ * (1 - poTrust)) : fallbackPoZ;
      const seasonStrength = 0.58 * rsZ + 0.42 * poZ;
      // Map single-season Z (-1.5 .. +4.6) cleanly onto 0..100 scale aligned with Prime-7
      const pkScore = Math.max(12, Math.min(100, 36 + seasonStrength * 14.5));
      const psiCost = Math.max(8, Math.min(100, 0.58 * pkScore + 0.42 * clampedPsiCost));
      // For provisional live 2026-27 season, project durability over full 82-game pace
      const effGp = isLiveProvisional && s[17] > 0.05 ? Math.min(82, Math.round(gp / s[17])) : gp;
      const durFactor = Math.max(0.62, Math.min(1.0, effGp / 72.0));
      const rawRts = s[16] !== undefined ? s[16] : 0;
      const rts = mpTrust < 0.75 ? rawRts * mpTrust : rawRts;
      // Blend season-specific PO residual with career PO elevation so one-year samples don't overfit
      const seasonPoLift = poMp >= 180 ? Math.max(-1.0, Math.min(1.2, (poZ - rsZ) * 0.35 + poElev * 0.65)) : poElev * 0.7;

      return {
        id: p.id,
        ver: yr,
        verLabel: `'${String(yr).slice(-2)}`,
        isSingleSeason: true,
        player: p,
        n: p.n,
        pos: s[21] || p.pos,
        tm: s[2] || '',
        psiCost,
        pkScore,
        dims,
        rsZ,
        poZ,
        poElev: seasonPoLift,
        ppg: s[6] || p.ppg,
        rpg: s[7] || p.rpg,
        apg: s[8] || p.apg,
        rts,
        gp: effGp,
        mp,
        durFactor,
        rings: p._rings || 0,
        fmvps: p._fmvp || 0,
      };
    }
  }

  // Franchise-Scoped Prime Version ('team_prime:WAS' or { ver: 'team_prime', tm: 'WAS' })
  // Strictly evaluates top seasons played WITH THAT FRANCHISE ONLY — closing the Career Prime mercenary exploit!
  if (ver === 'team_prime' || (typeof ver === 'string' && ver.startsWith('team_prime:'))) {
    const reqTm = (ver.startsWith('team_prime:') ? ver.slice(11) : (norm.tm || '')).toUpperCase().trim();
    if (reqTm) {
      const codes = getFranchiseAllCodes(reqTm);
      const matched = (p.s || []).filter((r) => {
        const raw = String(r?.[2] || '').toUpperCase();
        if (!raw) return false;
        return codes.has(raw) || (raw.includes('/') && raw.split('/').some((part) => codes.has(part)));
      });
      if (matched.length) {
        const scoredTm = matched
          .map((r) => {
            const mp = r[4] || 0;
            const poMp = r[5] || 0;
            const isProv = (r[17] || 0) > 0;
            const projMp = isProv ? mp / Math.max(0.15, r[17]) : mp;
            const effMp = isProv ? (0.50 * mp + 0.50 * projMp) : mp;
            const mpTrust = Math.min(1.0, (effMp / (effMp + 550)) * 1.18);
            const poTrust = poMp > 0 ? Math.min(1.0, poMp / (poMp + 180)) : 0;
            const rawRsZ = r[12] || 0;
            const rsZ = rawRsZ >= 0 ? rawRsZ * mpTrust : rawRsZ * Math.max(0.55, mpTrust);
            const fbPoZ = isProv ? Math.min(3.0, rsZ * 0.78) : rsZ * 0.85;
            const rawPoZ = poMp > 0 ? (r[14] ?? fbPoZ) : fbPoZ;
            const poZ = poMp > 0 ? (rawPoZ * poTrust + fbPoZ * (1 - poTrust)) : fbPoZ;
            const strength = 0.58 * rsZ + 0.42 * poZ;
            const rawDims = Array.isArray(r[18]) && r[18].length === 5
              ? r[18].map((v) => (v === null || v === undefined ? 0 : v / 10.0))
              : (p.pd || [0, 0, 0, 0, 0]);
            const dims = mpTrust < 0.75 ? rawDims.map((v) => (v > 0 ? v * mpTrust : v)) : rawDims;
            return { r, strength, effMp, rsZ, poZ, dims, mpTrust };
          })
          .sort((a, b) => b.strength - a.strength);

        const qualTm = scoredTm.filter((x) => x.effMp >= 600);
        const topTm = (qualTm.length ? qualTm : scoredTm).slice(0, 5);
        const wts = [1.0, 0.82, 0.67, 0.55, 0.45];
        let wSum = 0;
        let sSum = 0;
        let rsSum = 0;
        let poSum = 0;
        const dimSums = [0, 0, 0, 0, 0];
        topTm.forEach((x, idx) => {
          const wt = wts[idx] ?? 0.40;
          sSum += x.strength * wt;
          rsSum += x.rsZ * wt;
          poSum += x.poZ * wt;
          for (let d = 0; d < 5; d++) dimSums[d] += (x.dims[d] || 0) * wt;
          wSum += wt;
        });
        const weightedZ = sSum / (wSum || 1);
        const lift = topTm.length >= 3 ? 0.14 : topTm.length === 2 ? 0.08 : 0.0;
        const tmPkScore = Math.max(12, Math.min(100, 36 + (weightedZ + lift) * 14.5));
        const tmDims = dimSums.map((v) => v / (wSum || 1));
        const bestRows = topTm.map((x) => x.r);
        const bestRow = bestRows[0];
        const tmPpg = bestRows.reduce((a, r) => a + (r[6] || 0), 0) / bestRows.length;
        const tmRpg = bestRows.reduce((a, r) => a + (r[7] || 0), 0) / bestRows.length;
        const tmApg = bestRows.reduce((a, r) => a + (r[8] || 0), 0) / bestRows.length;
        const tmRts = bestRows.reduce((a, r) => a + (r[16] || 0), 0) / bestRows.length;
        const tmGp = Math.round(bestRows.reduce((a, r) => a + Math.min(82, r[3] || 70), 0) / bestRows.length);
        const tmPsiCost = Math.max(8, Math.min(100, 0.58 * tmPkScore + 0.42 * clampedPsiCost));

        return {
          id: p.id,
          ver: `team_prime:${reqTm}`,
          verLabel: L(`${reqTm} PRM`, `${reqTm}巅峰`),
          isSingleSeason: false,
          isTeamPrime: true,
          player: p,
          n: p.n,
          pos: bestRow?.[21] || p.pos,
          tm: bestRow?.[2] || reqTm,
          psiCost: tmPsiCost,
          pkScore: tmPkScore,
          dims: tmDims,
          rsZ: rsSum / (wSum || 1),
          poZ: poSum / (wSum || 1),
          poElev: poElev * 0.75,
          ppg: tmPpg,
          rpg: tmRpg,
          apg: tmApg,
          rts: tmRts,
          gp: tmGp,
          mp: Math.round(bestRows.reduce((a, r) => a + (r[4] || 0), 0) / bestRows.length),
          durFactor: Math.max(0.65, Math.min(1.0, tmGp / 72.0)),
          rings: p._rings || 0,
          fmvps: p._fmvp || 0,
        };
      }
    }
  }

  // Full Career Version
  if (ver === 'career') {
    const dims = (p.cd || [0, 0, 0, 0, 0]).slice();
    const avgGp = p.sn ? Math.min(82, Math.round(p.g / p.sn)) : 68;
    const avgRts = p.s && p.s.length ? p.s.reduce((a, r) => a + (r[16] || 0), 0) / p.s.length : 0;
    return {
      id: p.id,
      ver: 'career',
      verLabel: L('CAR', '生涯'),
      isSingleSeason: false,
      player: p,
      n: p.n,
      pos: p.pos,
      tm: '',
      psiCost: clampedPsiCost,
      pkScore: Math.max(12, baseAb || basePk * 0.92),
      dims,
      rsZ: (dims[0] + dims[1] + dims[3]) * 0.36,
      poZ: (dims[0] + dims[1] + dims[3]) * 0.36 + poElev * 0.4,
      poElev,
      ppg: p.ppg,
      rpg: p.rpg,
      apg: p.apg,
      rts: avgRts,
      gp: avgGp,
      mp: 2400,
      durFactor: Math.max(0.70, Math.min(1.0, avgGp / 72.0)),
      rings: p._rings || 0,
      fmvps: p._fmvp || 0,
    };
  }

  // Default: 7-Yr Prime Version (68% Peak-5 + 32% Career)
  // Harmonize Prime pkScore onto the EXACT same `36 + 14.5 * Z` single-season ruler using
  // exponentially-weighted top-5 qualified seasons so Prime vs. Single Season is a fair choice!
  const dims = [0, 1, 2, 3, 4].map((d) => 0.68 * (p.pd?.[d] || 0) + 0.32 * (p.cd?.[d] || 0));
  const scoredPrimeSeasons = (p.s || [])
    .map((r) => {
      const mp = r[4] || 0;
      const poMp = r[5] || 0;
      const isProv = (r[17] || 0) > 0;
      const projMp = isProv ? mp / Math.max(0.15, r[17]) : mp;
      const effMp = isProv ? (0.50 * mp + 0.50 * projMp) : mp;
      const mpTrust = Math.min(1.0, (effMp / (effMp + 550)) * 1.18);
      const poTrust = poMp > 0 ? Math.min(1.0, poMp / (poMp + 180)) : 0;
      const rawRsZ = r[12] || 0;
      const rsZ = rawRsZ >= 0 ? rawRsZ * mpTrust : rawRsZ * Math.max(0.55, mpTrust);
      const fbPoZ = isProv ? Math.min(3.0, rsZ * 0.78) : rsZ * 0.85;
      const rawPoZ = poMp > 0 ? (r[14] ?? fbPoZ) : fbPoZ;
      const poZ = poMp > 0 ? (rawPoZ * poTrust + fbPoZ * (1 - poTrust)) : fbPoZ;
      const strength = 0.58 * rsZ + 0.42 * poZ;
      return { r, strength, effMp };
    })
    .sort((a, b) => b.strength - a.strength);

  const qualPrime = scoredPrimeSeasons.filter((x) => x.effMp >= 600);
  const top5Prime = (qualPrime.length ? qualPrime : scoredPrimeSeasons).slice(0, 5);
  const bestSeasons = top5Prime.map((x) => x.r);

  const primeWts = [1.0, 0.82, 0.67, 0.55, 0.45];
  let primePkScore = Math.max(12, basePk);
  if (top5Prime.length) {
    let wSum = 0;
    let sSum = 0;
    top5Prime.forEach((x, idx) => {
      const wt = primeWts[idx] ?? 0.40;
      sSum += x.strength * wt;
      wSum += wt;
    });
    const weightedZ = sSum / (wSum || 1);
    // Single-season apex has ~0.12–0.20 higher ceiling than a 5-year average, so Prime sits smoothly
    // within ~2–5 PK of a player's absolute best single year while preserving superior durability/consistency!
    primePkScore = Math.max(12, Math.min(100, 36 + (weightedZ + 0.14) * 14.5));
  }

  const primePpg = bestSeasons.length ? bestSeasons.reduce((a, r) => a + r[6], 0) / bestSeasons.length : p.ppg;
  const primeRpg = bestSeasons.length ? bestSeasons.reduce((a, r) => a + r[7], 0) / bestSeasons.length : p.rpg;
  const primeApg = bestSeasons.length ? bestSeasons.reduce((a, r) => a + r[8], 0) / bestSeasons.length : p.apg;
  const primeRts = bestSeasons.length ? bestSeasons.reduce((a, r) => a + (r[16] || 0), 0) / bestSeasons.length : 0;
  const primeGp = bestSeasons.length ? Math.round(bestSeasons.reduce((a, r) => a + Math.min(82, r[3] || 70), 0) / bestSeasons.length) : 74;

  return {
    id: p.id,
    ver: 'prime',
    verLabel: L('PRM', '巅峰'),
    isSingleSeason: false,
    player: p,
    n: p.n,
    pos: p.pos,
    tm: '',
    psiCost: clampedPsiCost,
    pkScore: primePkScore,
    dims,
    rsZ: (dims[0] + dims[1] + dims[3]) * 0.40,
    poZ: (dims[0] + dims[1] + dims[3]) * 0.40 + poElev * 0.5,
    poElev,
    ppg: primePpg,
    rpg: primeRpg,
    apg: primeApg,
    rts: primeRts,
    gp: primeGp,
    mp: 2700,
    durFactor: Math.max(0.72, Math.min(1.0, primeGp / 72.0)),
    rings: p._rings || 0,
    fmvps: p._fmvp || 0,
  };
}

/**
 * Replacement-level scrub used when a bench substitute slot is left empty.
 */
function replacementInstance() {
  return {
    id: '__repl',
    ver: 'repl',
    verLabel: 'REPL',
    isSingleSeason: false,
    player: null,
    n: 'Replacement Sub',
    pos: 'F',
    psiCost: 0,
    pkScore: 22,
    dims: [-0.8, -0.5, -0.5, -0.8, -0.4],
    rsZ: -0.9,
    poZ: -1.1,
    poElev: 0,
    ppg: 6.5,
    rpg: 3.0,
    apg: 1.5,
    rts: -1.5,
    gp: 72,
    durFactor: 0.95,
    rings: 0,
    fmvps: 0,
  };
}

/**
 * Evaluate an 8-man NBA rotation (5 Starters + 3 Substitutes) with Usage Overlap,
 * Off-Ball Gravity × Rim Dominance Synergy, Era Ruleset weighting, Bench Depth, and Durability.
 */
export function evaluateTeam8Man(rosterEntries, byId, options = {}) {
  const {
    cap = 0,
    ruleset = 'neutral',
    mode = 'playoffs', // 'playoffs' | 'regular'
    durability = false,
  } = options;

  const rsCfg = getRuleset(ruleset);
  const padded = Array.from({ length: 8 }, (_, i) => resolvePlayerInstance(rosterEntries?.[i], byId));
  const starters = padded.slice(0, 5);
  const benchRaw = padded.slice(5, 8);
  const validStarters = starters.filter(Boolean);
  const validBench = benchRaw.filter(Boolean);
  const allValid = padded.filter(Boolean);
  const complete = validStarters.length === 5;

  // Fill empty bench slots with replacement-level subs for rating math (so leaving bench empty hurts!)
  const effBench = benchRaw.map((b) => b || replacementInstance());
  const effAll = [...starters.map((s) => s || replacementInstance()), ...effBench];

  const totalPsi = allValid.reduce((s, x) => s + x.psiCost, 0);
  const avgPsi = allValid.length ? totalPsi / allValid.length : 0;
  const overCap = cap > 0 && totalPsi > cap + 0.005;

  // Authentic NBA rotation minute splits: Regular Season = 74/26, Playoffs = 84/16
  const weights = mode === 'regular'
    ? [0.148, 0.148, 0.148, 0.148, 0.148, 0.110, 0.085, 0.065]
    : [0.168, 0.168, 0.168, 0.168, 0.168, 0.080, 0.050, 0.030];

  // Durability-adjusted weights in 82-game Regular Season (missed games shift minutes to bench!)
  let adjWeights = weights.slice();
  let durabilityPenalty = 0;
  if (durability && mode === 'regular' && complete) {
    let lostStarterShare = 0;
    for (let i = 0; i < 5; i++) {
      const missedFrac = Math.max(0, 1.0 - starters[i].durFactor);
      const shift = adjWeights[i] * missedFrac * 0.72;
      adjWeights[i] -= shift;
      lostStarterShare += shift;
    }
    // Bench absorbs missed starter minutes
    adjWeights[5] += lostStarterShare * 0.45;
    adjWeights[6] += lostStarterShare * 0.32;
    adjWeights[7] += lostStarterShare * 0.23;
    const avgStarterDur = starters.reduce((a, s) => a + s.durFactor, 0) / 5;
    if (avgStarterDur < 0.90) durabilityPenalty = (0.90 - avgStarterDur) * 10.0;
  }

  // Rotation-weighted 5-dimension team profile
  const teamDims = [0, 0, 0, 0, 0];
  for (let d = 0; d < 5; d++) {
    let acc = 0;
    for (let i = 0; i < 8; i++) acc += adjWeights[i] * (effAll[i].dims[d] || 0);
    teamDims[d] = acc;
  }

  // Starter-only & Bench-only sub-ratings
  const starterAvgPk = validStarters.length
    ? validStarters.reduce((s, x) => s + x.pkScore, 0) / validStarters.length
    : 22;
  const benchAvgPk = effBench.reduce((s, x, idx) => s + x.pkScore * [0.44, 0.32, 0.24][idx], 0);
  const benchRating = Math.max(0, Math.min(100, benchAvgPk));

  const poElevAvg = validStarters.length
    ? validStarters.reduce((s, x) => s + x.poElev, 0) / validStarters.length
    : 0;

  const totalRings = allValid.reduce((s, x) => s + x.rings, 0);
  const totalFmvps = allValid.reduce((s, x) => s + x.fmvps, 0);

  // =======================================================
  // BASKETBALL CHEMISTRY & "WHAT IF A TEAMS UP WITH B?" MODEL
  // =======================================================
  let fitScore = 0;
  const fitNotes = [];
  const addNote = (en, zh, val) => {
    fitScore += val;
    fitNotes.push({
      label: L(en, zh),
      val,
      text: `${L(en, zh)} (${val >= 0 ? '+' : ''}${val.toFixed(1)})`,
      type: val >= 0 ? 'pos' : 'neg',
    });
  };

  if (validStarters.length) {
    // 1. Positional balance (starters)
    let outOfPos = 0;
    for (let i = 0; i < 5; i++) {
      if (starters[i] && !isNaturalForSlot(starters[i].pos, SLOTS_5V5[i], starters[i].player)) outOfPos++;
    }
    if (outOfPos > 0) {
      addNote(`${outOfPos} out-of-position starter${outOfPos > 1 ? 's' : ''}`, `${outOfPos} 处首发位置错位`, -outOfPos * 1.45);
    } else if (complete) {
      addNote('Clean 5-man positional balance', '五位置首发均衡', 0.8);
    }

    // 2. "Only One Basketball" Usage Overlap Tax
    const ballDominant = validStarters.filter((x) => x.dims[0] >= 2.1 && x.rts < 4.5);
    const isoOverlap = validStarters.filter((x) => x.dims[0] >= 2.35 && x.dims[2] < 1.5 && x.rts < 3.5);
    if (isoOverlap.length >= 2) {
      const pen = -Math.min(2.8, (isoOverlap.length - 1) * 1.25 * rsCfg.usageTaxMult);
      addNote('Usage overlap ("only one ball")', '高球权单打重叠（球权稀释）', pen);
    } else if (ballDominant.length >= 4) {
      const pen = -1.1 * rsCfg.usageTaxMult;
      addNote('Heavy starter usage crowding', '首发高持球点偏挤', pen);
    }

    // 3. Off-Ball Gravity × Interior Rim Dominance Synergy (e.g., Steph Curry + Shaq / Jokić / Duncan)
    const eliteSpacers = validStarters.filter(
      (x) => (x.rts >= 4.2 || (x.dims[0] >= 2.3 && x.rts >= 2.5)) && !String(x.pos).startsWith('C')
    );
    const interiorForces = validStarters.filter(
      (x) => (String(x.pos).includes('C') || String(x.pos).includes('PF')) && (x.dims[0] >= 1.6 || x.dims[4] >= 1.7)
    );
    if (eliteSpacers.length >= 1 && interiorForces.length >= 1) {
      const syn = Math.min(2.8, (1.35 + 0.45 * Math.min(2, eliteSpacers.length)) * rsCfg.spaceWeight);
      addNote('Off-ball gravity × interior force', '外线牵制 × 内线统治协同', syn);
    } else if (validStarters.filter((x) => x.rts >= 2.5).length === 0 && complete) {
      addNote('Cramped spacing / low efficiency', '投射空间拥挤', -1.5 * rsCfg.spaceWeight);
    }

    // 4. Primary Playmaking Hub & Point-Wing / Point-Center Unlock
    const maxPm = Math.max(...validStarters.map((x) => x.dims[2]));
    const bigPlaymaker = validStarters.find(
      (x) => (String(x.pos).includes('F') || String(x.pos).includes('C')) && x.dims[2] >= 2.1
    );
    if (bigPlaymaker) {
      addNote('Point-wing / point-center hub', '锋线 / 中锋组织轴心增益', 1.5 * (rsCfg.id === 'pace2020s' ? 1.2 : 1.0));
    } else if (maxPm >= 2.1) {
      addNote('Elite primary floor general', '顶级控场大师', 1.1);
    } else if (maxPm < 0.75) {
      addNote('Lacks primary playmaker', '缺少核心组织者', -1.8);
    }

    // 5. Rim Anchor, Twin-Towers & Perimeter Vulnerability
    const defs = validStarters.map((x) => x.dims[1]);
    const maxDef = Math.max(...defs);
    const minDef = Math.min(...defs);
    const eliteBigDefs = validStarters.filter((x) => x.dims[1] >= 1.8 && x.dims[4] >= 1.1);
    if (eliteBigDefs.length >= 2) {
      addNote('Twin-tower rim wall', '双塔禁区防守铁壁', 1.6 * rsCfg.rimWeight);
    } else if (maxDef >= 1.9) {
      addNote('Elite defensive anchor', '顶级防守核心大闸', 1.15 * rsCfg.rimWeight);
    } else if (maxDef < 0.65) {
      addNote('No defensive anchor', '缺少防守核心', -1.7);
    }
    if (minDef < -0.65) {
      addNote('Exploitable defensive mismatch', '存在明显防守短板', -0.95 * (rsCfg.id === 'pace2020s' ? 1.2 : 1.0));
    }

    // 6. Rebounding floor
    const maxReb = Math.max(...validStarters.map((x) => x.dims[4]));
    if (maxReb >= 1.8) {
      addNote('Dominant glass control', '顶级篮板控制', 0.75 * rsCfg.rimWeight);
    } else if (maxReb < 0.55) {
      addNote('Undersized on the glass', '篮板护框偏弱', -1.25 * rsCfg.rimWeight);
    }

    // 7. Bench Substitutes & 6th-Man Depth Impact
    if (validBench.length === 0) {
      addNote('No substitutes assigned (replacement bench)', '未配置替补（默认替补拖累）', mode === 'regular' ? -2.6 : -1.4);
    } else {
      const benchDelta = (benchRating - 42.0) * (mode === 'regular' ? 0.085 : 0.05);
      if (benchDelta >= 0.8) {
        addNote('Deep championship bench unit', '深厚冠军级替补轮换', Math.min(2.6, benchDelta));
      } else if (benchDelta <= -0.8) {
        addNote('Thin bench drop-off', '替补席火力偏薄', Math.max(-2.4, benchDelta));
      }
      // Positional coverage on bench (at least 1 guard + 1 forward/big)
      const hasBenchG = validBench.some((x) => String(x.pos).includes('G'));
      const hasBenchBig = validBench.some((x) => String(x.pos).includes('F') || String(x.pos).includes('C'));
      if (validBench.length === 3 && hasBenchG && hasBenchBig) {
        addNote('Balanced guard/frontcourt subs', '替补内外线轮换均衡', 0.5);
      }
    }

    if (durabilityPenalty > 0.35) {
      addNote('Regular-season durability risk', '常规赛出勤伤病风险', -durabilityPenalty);
    }
  }

  // Ruleset-weighted 5-dimension skill composite
  const dm = rsCfg.dimMult;
  const skillSumW = 0.28 * dm[0] + 0.26 * dm[1] + 0.14 * dm[2] + 0.21 * dm[3] + 0.11 * dm[4];
  const skillComposite =
    ((0.28 * dm[0] * teamDims[0] +
      0.26 * dm[1] * teamDims[1] +
      0.14 * dm[2] * teamDims[2] +
      0.21 * dm[3] * teamDims[3] +
      0.11 * dm[4] * teamDims[4]) /
      skillSumW) *
    6.4;

  // Rotation-weighted peak & PSI foundation
  const rotPk = effAll.reduce((s, x, i) => s + adjWeights[i] * x.pkScore, 0);
  const rotPsi = effAll.reduce((s, x, i) => s + adjWeights[i] * x.psiCost, 0);
  const poBoost = mode === 'playoffs' ? poElevAvg * 4.8 : poElevAvg * 0.9;

  const powerRating = 0.44 * rotPk + 0.20 * rotPsi + 0.36 * (35 + skillComposite) + poBoost + fitScore;

  // Derived NBA-style Offensive, Defensive & Net Ratings (per 100 possessions)
  const offRaw = (0.45 * teamDims[0] * dm[0] + 0.35 * teamDims[3] * dm[3] + 0.20 * teamDims[2] * dm[2]) + fitScore * 0.12;
  const defRaw = (0.74 * teamDims[1] * dm[1] + 0.26 * teamDims[4] * dm[4]) + fitScore * 0.08;
  const offRtg = rsCfg.pace + offRaw * 4.6 + (rotPk - 50) * 0.08;
  const defRtg = rsCfg.pace - defRaw * 4.4 - (rotPk - 50) * 0.05;
  const netRtg = offRtg - defRtg;

  return {
    complete,
    starters,
    bench: benchRaw,
    effAll,
    allValid,
    count: allValid.length,
    starterCount: validStarters.length,
    benchCount: validBench.length,
    totalPsi,
    avgPsi,
    overCap,
    teamDims,
    poElevAvg,
    totalRings,
    totalFmvps,
    fitScore,
    fitNotes,
    benchRating,
    starterAvgPk,
    offRtg,
    defRtg,
    netRtg,
    powerRating,
    ruleset,
    mode,
  };
}

/**
 * Compute single-game win probabilities (Home/Away/Neutral) plus exact Best-of-7 DP odds.
 */
export function computeMatchupOdds(evalA, evalB, ruleset = 'neutral') {
  const rsCfg = getRuleset(ruleset);
  const edgeOffDef =
    (evalA.teamDims[0] * rsCfg.dimMult[0] - evalB.teamDims[1] * rsCfg.dimMult[1]) -
    (evalB.teamDims[0] * rsCfg.dimMult[0] - evalA.teamDims[1] * rsCfg.dimMult[1]);
  const edgeGlassPm =
    0.55 * (evalA.teamDims[4] - evalB.teamDims[4]) * rsCfg.rimWeight +
    0.45 * (evalA.teamDims[2] - evalB.teamDims[2]) * rsCfg.spaceWeight;
  const netDiff = (evalA.powerRating - evalB.powerRating) + edgeOffDef * 1.1 + edgeGlassPm * 0.85;

  const hca = 2.2;
  const logistic = (x) => 1.0 / (1.0 + Math.exp(-x / 12.5));
  const pHomeA = logistic(netDiff + hca);
  const pAwayA = logistic(netDiff - hca);
  const pNeutralA = logistic(netDiff);

  // Exact DP for Best-of-7 (2-2-1-1-1 home schedule)
  const schedHomeA = [true, true, false, false, true, false, true];
  const memo = new Map();
  const dp = (wA, wB) => {
    if (wA === 4) return 1.0;
    if (wB === 4) return 0.0;
    const key = `${wA},${wB}`;
    if (memo.has(key)) return memo.get(key);
    const p = schedHomeA[wA + wB] ? pHomeA : pAwayA;
    const res = p * dp(wA + 1, wB) + (1 - p) * dp(wA, wB + 1);
    memo.set(key, res);
    return res;
  };
  const seriesWinProbA = dp(0, 0);

  return {
    netDiff,
    pNeutralA,
    pHomeA,
    pAwayA,
    seriesWinProbA,
    seriesWinProbB: 1.0 - seriesWinProbA,
  };
}

function randNorm() {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

/**
 * Simulate one complete Best-of-7 Playoff Series for 8-man rosters (5 starters + 3 substitutes).
 */
export function simulatePlayoffSeries(evalA, evalB, odds, ruleset = 'neutral') {
  const rsCfg = getRuleset(ruleset);
  const schedHomeA = [true, true, false, false, true, false, true];
  let wA = 0;
  let wB = 0;
  const games = [];

  const rotA = evalA.effAll;
  const rotB = evalB.effAll;
  const perfA = rotA.map((x, idx) => ({ inst: x, idx, pts: 0, reb: 0, ast: 0, impact: 0 }));
  const perfB = rotB.map((x, idx) => ({ inst: x, idx, pts: 0, reb: 0, ast: 0, impact: 0 }));

  const basePtsA = rsCfg.pace + (evalA.teamDims[0] - evalB.teamDims[1]) * 3.0;
  const basePtsB = rsCfg.pace + (evalB.teamDims[0] - evalA.teamDims[1]) * 3.0;
  const minShares = [0.168, 0.168, 0.168, 0.168, 0.168, 0.080, 0.050, 0.030];

  const genLines = (perfList, isWin, teamPts) => {
    const rawW = perfList.map((rec) => {
      const roleFactor = rec.idx < 5 ? 1.0 : [0.58, 0.44, 0.34][rec.idx - 5];
      return Math.max(4, rec.inst.ppg * roleFactor) * (0.82 + Math.random() * 0.38);
    });
    const sumW = rawW.reduce((a, b) => a + b, 0) || 1;
    let best = null;
    perfList.forEach((rec, i) => {
      const roleFactor = i < 5 ? 1.0 : [0.60, 0.46, 0.36][i - 5];
      const pts = Math.max(2, Math.round((rawW[i] / sumW) * teamPts));
      const reb = Math.max(0, Math.round(rec.inst.rpg * roleFactor * (0.76 + Math.random() * 0.48)));
      const ast = Math.max(0, Math.round(rec.inst.apg * roleFactor * (0.74 + Math.random() * 0.50)));
      const imp = pts + reb * 1.15 + ast * 1.45 + (rec.inst.dims[1] || 0) * 2.1 * (minShares[i] / 0.168) + (isWin ? 2.5 : 0);
      rec.pts += pts;
      rec.reb += reb;
      rec.ast += ast;
      rec.impact += imp;
      if (rec.inst.player && (!best || imp > best.imp)) {
        best = { id: rec.inst.id, name: rec.inst.n, verLabel: rec.inst.verLabel, pts, reb, ast, imp };
      }
    });
    return best || { id: '', name: '—', verLabel: '', pts: 0, reb: 0, ast: 0, imp: 0 };
  };

  let gNum = 0;
  while (wA < 4 && wB < 4) {
    const aHome = schedHomeA[gNum];
    const pWinA = aHome ? odds.pHomeA : odds.pAwayA;
    const aWon = Math.random() < pWinA;
    if (aWon) wA++;
    else wB++;

    const margin = Math.max(1, Math.min(26, Math.round(Math.abs(randNorm() * 6.8 + 4.4))));
    const midScore = Math.round((basePtsA + basePtsB) / 2 + randNorm() * 5.2);
    const ot = margin <= 4 && Math.random() < 0.22;
    const winPts = Math.max(82, Math.round(midScore + margin / 2 + (ot ? 8 : 0)));
    const losePts = winPts - margin;
    const scoreA = aWon ? winPts : losePts;
    const scoreB = aWon ? losePts : winPts;

    const starA = genLines(perfA, aWon, scoreA);
    const starB = genLines(perfB, !aWon, scoreB);
    const gameMvp = aWon ? starA : starB;

    games.push({
      game: gNum + 1,
      home: aHome ? 'A' : 'B',
      winner: aWon ? 'A' : 'B',
      scoreA,
      scoreB,
      ot,
      seriesAfter: `${wA}–${wB}`,
      gameMvp,
    });
    gNum++;
  }

  const winnerSide = wA === 4 ? 'A' : 'B';
  const winList = (winnerSide === 'A' ? perfA : perfB).filter((r) => r.inst.player);
  const mvpRec = winList.slice().sort((x, y) => y.impact - x.impact)[0];
  const nG = games.length;

  return {
    winnerSide,
    wA,
    wB,
    games,
    mvp: {
      player: mvpRec.inst.player,
      verLabel: mvpRec.inst.verLabel,
      ppg: (mvpRec.pts / nG).toFixed(1),
      rpg: (mvpRec.reb / nG).toFixed(1),
      apg: (mvpRec.ast / nG).toFixed(1),
    },
    boxA: perfA.filter((r) => r.inst.player).map((r) => ({
      player: r.inst.player,
      slot: SLOTS_8MAN[r.idx],
      verLabel: r.inst.verLabel,
      ppg: (r.pts / nG).toFixed(1),
      rpg: (r.reb / nG).toFixed(1),
      apg: (r.ast / nG).toFixed(1),
    })),
    boxB: perfB.filter((r) => r.inst.player).map((r) => ({
      player: r.inst.player,
      slot: SLOTS_8MAN[r.idx],
      verLabel: r.inst.verLabel,
      ppg: (r.pts / nG).toFixed(1),
      rpg: (r.reb / nG).toFixed(1),
      apg: (r.ast / nG).toFixed(1),
    })),
  };
}

export function runMonteCarlo5v5(odds, nTrials = 1000) {
  const schedHomeA = [true, true, false, false, true, false, true];
  let winsA = 0;
  let totalGames = 0;
  const dist = { '4-0': 0, '4-1': 0, '4-2': 0, '4-3': 0 };

  for (let t = 0; t < nTrials; t++) {
    let wA = 0;
    let wB = 0;
    let g = 0;
    while (wA < 4 && wB < 4) {
      const p = schedHomeA[g] ? odds.pHomeA : odds.pAwayA;
      if (Math.random() < p) wA++;
      else wB++;
      g++;
    }
    if (wA === 4) winsA++;
    totalGames += g;
    dist[`4-${Math.min(wA, wB)}`]++;
  }

  return {
    nTrials,
    winPctA: (winsA / nTrials) * 100,
    winPctB: ((nTrials - winsA) / nTrials) * 100,
    avgGames: totalGames / nTrials,
    dist,
  };
}

/* ===================================================
   DUO PARTNER SYNERGY SCANNER ("What if A teams up with B?")
   =================================================== */
export function scanDuoPartners(anchorId, anchorVer, ranked, byId, ruleset = 'neutral') {
  const anchor = resolvePlayerInstance({ id: anchorId, ver: anchorVer }, byId);
  if (!anchor) return null;

  const rsCfg = getRuleset(ruleset);
  const candidates = ranked.filter((p) => p.id !== anchorId && p._psi >= 26).slice(0, 110);
  const posGroup = (pos) => {
    const s = (pos || '').toUpperCase();
    if (s.startsWith('C')) return 'C';
    if (s.includes('G') && !s.startsWith('F') && !s.startsWith('C')) return 'G';
    return 'F';
  };
  const aGrp = posGroup(anchor.pos);
  const scored = [];

  for (const candP of candidates) {
    const b = resolvePlayerInstance({ id: candP.id, ver: 'prime' }, byId);
    if (!b) continue;
    const bGrp = posGroup(b.pos);

    let syn = 0;
    const tags = [];
    // 1. Positional complementarity vs direct clash
    if (aGrp === bGrp && (aGrp === 'C' || (anchor.pos === b.pos && anchor.dims[2] < 1.8 && b.dims[2] < 1.8))) {
      const pen = aGrp === 'C' && rsCfg.id === 'pace2020s' ? -2.4 : -1.5;
      syn += pen;
      tags.push(L('Position clash', '位置重叠'));
    } else if (aGrp !== bGrp) {
      syn += 1.0;
    }

    // 2. Gravity × Interior Force
    const aSpacer = anchor.rts >= 3.8 && aGrp !== 'C';
    const bSpacer = b.rts >= 3.8 && bGrp !== 'C';
    const aBig = aGrp === 'C' || (aGrp === 'F' && anchor.dims[4] >= 1.3);
    const bBig = bGrp === 'C' || (bGrp === 'F' && b.dims[4] >= 1.3);
    if ((aSpacer && bBig) || (bSpacer && aBig)) {
      syn += 2.3 * rsCfg.spaceWeight;
      tags.push(L('Gravity × Interior', '空间牵制 × 内线'));
    }

    // 3. Playmaking + Finishing complement
    if ((anchor.dims[2] >= 2.0 && b.dims[0] >= 2.0) || (b.dims[2] >= 2.0 && anchor.dims[0] >= 2.0)) {
      syn += 1.4;
      tags.push(L('Playmaker × Finisher', '组织轴 × 终结'));
    }

    // 4. Defensive cover (elite defender masking an offensive engine or doubling up lockdown D)
    if (anchor.dims[1] < 0.8 && b.dims[1] >= 2.0) {
      syn += 1.8 * rsCfg.rimWeight;
      tags.push(L('Defensive cover', '防守兜底互补'));
    } else if (anchor.dims[1] >= 1.8 && b.dims[1] >= 1.8) {
      syn += 1.4 * rsCfg.rimWeight;
      tags.push(L('Two-way lockdown', '双铁闸防守'));
    } else if (anchor.dims[1] < 0.3 && b.dims[1] < 0.3) {
      syn -= 1.8;
      tags.push(L('Defensive vulnerability', '防守端隐患'));
    }

    // 5. Usage overlap ("only one basketball")
    if (anchor.dims[0] >= 2.3 && b.dims[0] >= 2.3 && anchor.rts < 3.5 && b.rts < 3.5 && anchor.dims[2] < 1.6 && b.dims[2] < 1.6) {
      syn -= 2.1 * rsCfg.usageTaxMult;
      tags.push(L('Ball-dominant overlap', '持球单打重叠'));
    }

    // 6. Rebounding complement
    if (anchor.dims[4] < 0.4 && b.dims[4] >= 1.8) {
      syn += 0.9;
      tags.push(L('Glass anchor', '篮板护框互补'));
    }

    // Overall duo strength = individual talent + synergy boost
    const duoWinLift = 0.55 * (anchor.pkScore + b.pkScore) / 2 + syn * 3.8;
    const projWins = Math.max(38, Math.min(76, Math.round(31 + (duoWinLift - 35) * 0.62)));

    scored.push({
      partner: candP,
      b,
      syn,
      duoWinLift,
      projWins,
      tags: tags.slice(0, 2),
    });
  }

  const best = scored.slice().sort((x, y) => (y.syn * 2.2 + y.b.pkScore * 0.14) - (x.syn * 2.2 + x.b.pkScore * 0.14)).slice(0, 6);
  const awkward = scored
    .filter((x) => x.partner._rank <= 60)
    .sort((x, y) => x.syn - y.syn)
    .slice(0, 5);

  return { anchor, best, awkward };
}

/* ===================================================
   AUTO-BUILDER FOR 8-MAN SALARY-CAP ROSTERS
   =================================================== */
export function autoBuildUnderCap(ranked, cap = 320, excludeIds = new Set()) {
  const effCap = cap > 0 ? cap : 540;
  const pool = ranked.filter((p) => !excludeIds.has(p.id) && p._psi > 6 && p._sn >= 3);
  const chosen = Array(8).fill(null);
  const used = new Set(excludeIds);

  // Target budget share across PG, C, SF, SG, PF, 6TH, 7TH, 8TH
  const slotOrder = [0, 4, 2, 1, 3, 5, 6, 7];
  const targets = [0.16, 0.16, 0.15, 0.14, 0.14, 0.10, 0.08, 0.07];
  let spent = 0;

  for (let k = 0; k < 8; k++) {
    const slotIdx = slotOrder[k];
    const slot = SLOTS_8MAN[slotIdx];
    const remSlots = 7 - k;
    const minReserve = remSlots * 10.0;
    const maxAllowed = Math.max(8.0, effCap - spent - minReserve);
    const ideal = Math.min(maxAllowed, effCap * targets[k] * (0.84 + Math.random() * 0.36));

    const cands = pool.filter((p) => !used.has(p.id) && isNaturalForSlot(p.pos, slot, p) && p._psi <= maxAllowed);
    if (cands.length) {
      cands.sort((a, b) => Math.abs(a._psi - ideal) - Math.abs(b._psi - ideal));
      const pick = cands[Math.floor(Math.random() * Math.min(6, cands.length))];
      chosen[slotIdx] = { id: pick.id, ver: 'prime' };
      used.add(pick.id);
      spent += pick._psi;
    } else {
      const fb = pool.filter((p) => !used.has(p.id) && p._psi <= maxAllowed)[0] || pool.find((p) => !used.has(p.id));
      if (fb) {
        chosen[slotIdx] = { id: fb.id, ver: 'prime' };
        used.add(fb.id);
        spent += fb._psi;
      }
    }
  }
  return chosen;
}

/* ===================================================
   YEAR-BY-YEAR AUTHENTIC HISTORICAL LEAGUE BUILDER (1955–2027)
   =================================================== */
function seasonSlotFit(posStr, slot, player = null) {
  const raw = String(posStr || player?.pos || '').toUpperCase();
  const parts = raw.split('-').map((x) => x.trim()).filter(Boolean);
  if (parts[0] === slot) return 45;
  if (parts.includes(slot)) return 30;
  // Secondary positional compatibility
  if (isNaturalForSlot(raw, slot, player)) return 18;
  // Adjacent emergency stretch
  if (slot === 'SG' && (parts[0] === 'PG' || parts[0] === 'SF')) return 4;
  if (slot === 'SF' && (parts[0] === 'SG' || parts[0] === 'PF')) return 4;
  if (slot === 'PF' && (parts[0] === 'SF' || parts[0] === 'C')) return 4;
  if (slot === 'C' && parts[0] === 'PF') return 2;
  if (slot === 'PG' && parts[0] === 'SG' && ((player?.apg || 0) >= 5.5 || (player?.pd?.[2] || 0) >= 1.5)) return 4;
  return -70;
}

export function assign8ManFromSeasonPool(candidates, year) {
  // Candidates: [{ player, mp, poMp, rsZ, g?, gs?, seasonPos? }]
  const scoreStarterPriority = (c) => {
    const g = Math.max(1, c.g || 1);
    const hasGs = c.gs !== null && c.gs !== undefined && c.gs >= 0;
    const gsBonus = hasGs ? c.gs * 24 + (c.gs / g) * 650 : (c.mp / g) * 28;
    const impactBonus = Math.max(-1.5, c.rsZ || 0) * 340;
    return (c.mp || 0) + (c.poMp || 0) * 1.55 + gsBonus + impactBonus;
  };

  const sorted = candidates
    .slice()
    .sort((a, b) => scoreStarterPriority(b) - scoreStarterPriority(a));

  const topPool = sorted.slice(0, Math.min(9, sorted.length));
  const maxPri = topPool.length ? Math.max(1, scoreStarterPriority(topPool[0])) : 1;

  // Exact 5-slot bitmask DP over top rotation players (32 states × <=9 players, < 0.02ms)
  const dp = new Float64Array(32).fill(-1e12);
  const picks = Array.from({ length: 32 }, () => null);
  dp[0] = 0;
  picks[0] = [null, null, null, null, null];

  for (let i = 0; i < topPool.length; i++) {
    const c = topPool[i];
    const normPri = (scoreStarterPriority(c) / maxPri) * 100;
    const fits = SLOTS_5V5.map((sl) => seasonSlotFit(c.seasonPos || c.player.pos, sl, c.player));
    for (let mask = 31; mask >= 0; mask--) {
      if (dp[mask] < -1e11) continue;
      for (let sIdx = 0; sIdx < 5; sIdx++) {
        if (mask & (1 << sIdx)) continue;
        const nMask = mask | (1 << sIdx);
        const sc = dp[mask] + normPri + fits[sIdx];
        if (sc > dp[nMask]) {
          dp[nMask] = sc;
          const nextArr = picks[mask].slice();
          nextArr[sIdx] = c;
          picks[nMask] = nextArr;
        }
      }
    }
  }

  let bestMask = 31;
  if (!picks[bestMask]) {
    let bestBits = -1;
    let bestSc = -1e12;
    for (let m = 1; m < 32; m++) {
      if (!picks[m]) continue;
      const bits = ((m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1) + ((m >> 4) & 1));
      if (bits > bestBits || (bits === bestBits && dp[m] > bestSc)) {
        bestBits = bits;
        bestSc = dp[m];
        bestMask = m;
      }
    }
  }

  const chosenStarters = picks[bestMask] || [null, null, null, null, null];
  const used = new Set(chosenStarters.filter(Boolean).map((c) => c.player.id));
  const starters = chosenStarters.map((c) => (c ? { id: c.player.id, ver: year } : null));

  // Bench 6TH, 7TH, 8TH = top 3 remaining rotation players by starter/rotation priority
  const bench = [];
  for (const c of sorted) {
    if (bench.length >= 3) break;
    if (!used.has(c.player.id)) {
      bench.push({ id: c.player.id, ver: year });
      used.add(c.player.id);
    }
  }
  while (bench.length < 3) bench.push(null);
  return [...starters, ...bench];
}

function teamConference(tm, frMap = null, fallbackIdx = 0) {
  const f = frMap?.get(tm);
  if (f && (f.conference === 'E' || f.conference === 'W')) return f.conference;
  if (EAST_TEAMS.has(tm)) return 'E';
  if (WEST_TEAMS.has(tm)) return 'W';
  return fallbackIdx % 2 === 0 ? 'E' : 'W';
}

/**
 * Reconstruct every real NBA team's authentic 8-man rotation for ANY year (1947–2027)!
 */
export function buildHistoricalYearLeague(year, players, byId, franchisesMeta = []) {
  const yr = Number(year);
  const byTeam = new Map();
  for (const p of players) {
    for (const s of p.s || []) {
      if (s[0] !== yr) continue;
      // Exclude ABA teams during 1968-1976 so NBA conference structure stays clean
      if (s[1] === 1 || s[1] === 2) continue;
      const rawTm = String(s[2] || '').trim();
      if (!rawTm || rawTm === 'TOT') continue;
      // Mid-season traded players ("LAL/DAL") join their closing team ("DAL")
      const tm = rawTm.includes('/') ? rawTm.split('/').pop() : rawTm;
      if (s[4] < 60 && s[5] < 30) continue;
      if (!byTeam.has(tm)) byTeam.set(tm, []);
      byTeam.get(tm).push({
        player: p,
        g: s[3] || 0,
        mp: s[4] || 0,
        poMp: s[5] || 0,
        rsZ: s[12] || 0,
        gs: s[20] !== undefined ? s[20] : null,
        seasonPos: s[21] || p.pos,
      });
    }
  }

  // Build franchise display & conference lookup
  const frMap = new Map();
  for (const f of franchisesMeta || []) {
    frMap.set(f.id, f);
    for (const c of f.codes || []) frMap.set(c, f);
  }

  const teams = [];
  let idx = 0;
  for (const [tm, list] of byTeam.entries()) {
    if (list.length < 5) continue;
    // Deduplicate player IDs inside the same team-year
    const dedup = new Map();
    for (const rec of list) {
      const prev = dedup.get(rec.player.id);
      if (!prev || rec.mp > prev.mp) dedup.set(rec.player.id, rec);
    }
    const cleanList = Array.from(dedup.values());
    if (cleanList.length < 5) continue;
    const roster = assign8ManFromSeasonPool(cleanList, yr);
    const frInfo = frMap.get(tm);
    const baseName = frInfo ? frInfo.name : tm;
    teams.push({
      id: `${yr}_${tm}`,
      tm,
      year: yr,
      conf: teamConference(tm, frMap, idx++),
      name: `${yr} ${tm}`,
      fullName: `${yr} ${baseName}`,
      roster,
      custom: false,
    });
  }

  // Balance conferences only if one side is heavily skewed in pre-1970 pioneer eras
  teams.sort((a, b) => a.tm.localeCompare(b.tm));
  const eCount = teams.filter((t) => t.conf === 'E').length;
  const wCount = teams.length - eCount;
  if (Math.abs(eCount - wCount) > 4 && teams.length >= 8) {
    teams.forEach((t, i) => { t.conf = i < Math.ceil(teams.length / 2) ? 'E' : 'W'; });
  }
  return teams;
}

/**
 * Build Cross-Era Showcase Leagues:
 *  - 'dynasties16': 16 Greatest Real Championship Teams (exact championship-year 8-man rosters)
 *  - 'franchises16': 16 Iconic Franchises' All-Time 8-Man Rosters
 *  - 'decades8': 8 All-Decade Starting 5 + 3 Bench Squads (1950s–2020s)
 */
export function buildCrossEraLeague(presetId, players, ranked, byId, meta) {
  if (presetId === 'dynasties16') {
    const yearCache = new Map();
    const out = [];
    for (const spec of DYNASTY_SPECS_16) {
      if (!yearCache.has(spec.year)) {
        yearCache.set(spec.year, buildHistoricalYearLeague(spec.year, players, byId, meta?.franchises || []));
      }
      const hit = yearCache.get(spec.year).find((t) => t.tm === spec.tm);
      if (hit) {
        out.push({
          ...hit,
          id: `dyn_${spec.year}_${spec.tm}`,
          conf: spec.conf,
          name: L(spec.labelEn, spec.labelZh),
          fullName: L(spec.labelEn, spec.labelZh),
        });
      }
    }
    return out;
  }

  if (presetId === 'decades8') {
    const decs = [
      { id: '1950s', lo: 1947, hi: 1959, conf: 'E', en: '1950s Pioneers', zh: '50年代拓荒阵' },
      { id: '1960s', lo: 1960, hi: 1969, conf: 'E', en: '1960s Legends', zh: '60年代传奇阵' },
      { id: '1970s', lo: 1970, hi: 1979, conf: 'E', en: '1970s Icons', zh: '70年代双雄阵' },
      { id: '1980s', lo: 1980, hi: 1989, conf: 'E', en: '1980s Golden Era', zh: '80年代黄金阵' },
      { id: '1990s', lo: 1990, hi: 1999, conf: 'W', en: '1990s Dynasty Era', zh: '90年代王朝阵' },
      { id: '2000s', lo: 2000, hi: 2009, conf: 'W', en: '2000s Tough Era', zh: '00年代铁血阵' },
      { id: '2010s', lo: 2010, hi: 2019, conf: 'W', en: '2010s Pace & Space', zh: '10年代小球阵' },
      { id: '2020s', lo: 2020, hi: 2027, conf: 'W', en: '2020s Unicorns', zh: '20年代全能阵' },
    ];
    return decs.map((d) => {
      const pool = ranked
        .filter((p) => {
          const mid = (p.fr + (p._to || p.to)) / 2;
          return mid >= d.lo && mid <= d.hi;
        })
        .slice(0, 28)
        .map((p) => ({ player: p, mp: p._psi * 50, poMp: p._pk * 15, rsZ: p._ab }));
      const roster = assign8ManFromSeasonPool(pool, 'prime');
      return {
        id: `dec_${d.id}`,
        tm: d.id,
        year: d.hi,
        conf: d.conf,
        name: L(d.en, d.zh),
        fullName: L(d.en, d.zh),
        roster,
        custom: false,
      };
    });
  }

  // Default: 'franchises16' (8 East + 8 West iconic franchises' all-time 8-man squads)
  const frIds = [
    ['BOS', 'E'], ['CHI', 'E'], ['MIA', 'E'], ['PHI', 'E'], ['DET', 'E'], ['NYK', 'E'], ['MIL', 'E'], ['CLE', 'E'],
    ['LAL', 'W'], ['SAS', 'W'], ['GSW', 'W'], ['HOU', 'W'], ['DAL', 'W'], ['DEN', 'W'], ['OKC', 'W'], ['UTA', 'W'],
  ];
  const frList = meta?.franchises || [];
  const aliasMap = meta?.team_alias || {};
  return frIds.map(([fid, conf]) => {
    const fInfo = frList.find((x) => x.id === fid) || { id: fid, name: fid, codes: [fid] };
    const codeSet = new Set(fInfo.codes || [fid]);
    const scored = [];
    for (const p of ranked) {
      let yrs = 0;
      let mp = 0;
      for (const s of p.s || []) {
        const rawTms = String(s[2] || '').split('/').map((x) => x.trim().toUpperCase()).filter(Boolean);
        const canonTms = canonTeams(s[2], aliasMap);
        if (rawTms.some((t) => codeSet.has(t)) || canonTms.includes(fid)) {
          yrs++;
          mp += (s[4] || 0) / Math.max(1, rawTms.length);
        }
      }
      if (yrs >= 2 && mp >= 2500) {
        const weight = p._psi * Math.min(1.0, yrs / 5.5) * 40 + mp * 0.01;
        scored.push({ player: p, mp: weight, poMp: 0, rsZ: p._ab, g: 82, gs: null });
      }
    }
    scored.sort((a, b) => b.mp - a.mp);
    const roster = assign8ManFromSeasonPool(scored.slice(0, 30), 'prime');
    return {
      id: `fr_${fid}`,
      tm: fid,
      year: 2027,
      conf,
      name: `${fid} All-Time`,
      fullName: `${fInfo.name} All-Time`,
      roster,
      custom: false,
    };
  });
}

/**
 * Exact 82-game schedule generator using directed 1-regular cycle factors.
 * Mathematically guarantees EVERY team plays EXACTLY 82 games (41 Home / 41 Away)
 * with zero self-games for ANY even OR odd league size N >= 2!
 */
export function buildExact82Schedule(leagueTeams) {
  const nTeams = leagueTeams.length;
  if (nTeams < 2) return [];
  const schedule = [];
  const shuffled = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const addDirectedFactor = (group, step) => {
    const m = group.length;
    if (m < 2) return;
    const d = ((step - 1) % (m - 1)) + 1;
    for (let i = 0; i < m; i++) {
      schedule.push([group[i], group[(i + d) % m]]);
    }
  };

  const east = [];
  const west = [];
  for (let i = 0; i < nTeams; i++) {
    if (leagueTeams[i].conf === 'E') east.push(i);
    else west.push(i);
  }
  const canSplitConf = east.length >= 2 && west.length >= 2;
  const allOrder = shuffled(Array.from({ length: nTeams }, (_, i) => i));

  // Target: 41 directed factors => exact 41 Home + 41 Away = 82 games per team.
  // First play full league-wide cycles (1H+1A vs every opponent), then intra-conference rivals for remaining rounds.
  const fullLeagueCycles = Math.min(41, Math.floor(41 / (nTeams - 1)) * (nTeams - 1));
  let roundsDone = 0;
  for (let r = 0; r < fullLeagueCycles; r++) {
    addDirectedFactor(allOrder, (r % (nTeams - 1)) + 1);
    roundsDone++;
  }

  const remaining = 41 - roundsDone;
  if (remaining > 0) {
    const eastOrd = shuffled(east);
    const westOrd = shuffled(west);
    for (let r = 0; r < remaining; r++) {
      if (canSplitConf) {
        addDirectedFactor(eastOrd, (r % (eastOrd.length - 1)) + 1);
        addDirectedFactor(westOrd, (r % (westOrd.length - 1)) + 1);
      } else {
        addDirectedFactor(allOrder, ((roundsDone + r) % (nTeams - 1)) + 1);
      }
    }
  }
  return schedule;
}

/* ===================================================
   82-GAME REGULAR SEASON SIMULATOR + AWARDS ENGINE
   =================================================== */
export function simulateRegularSeason(leagueTeams, byId, options = {}) {
  const { ruleset = 'neutral', durability = true } = options;
  const nTeams = leagueTeams.length;
  if (nTeams < 2) return null;

  // Evaluate every team in Regular-Season 8-man mode (74% Starters / 26% Bench)
  const evals = leagueTeams.map((t) => evaluateTeam8Man(t.roster, byId, { ruleset, mode: 'regular', durability }));
  const stats = leagueTeams.map((t, i) => ({
    teamIdx: i,
    team: t,
    ev: evals[i],
    w: 0,
    l: 0,
    homeW: 0,
    homeL: 0,
    awayW: 0,
    awayL: 0,
    ptsFor: 0,
    ptsAg: 0,
  }));

  // Exact 82-game schedule (41 Home / 41 Away per team for every even or odd N >= 2)
  const schedule = buildExact82Schedule(leagueTeams);

  // Precompute pairwise home win probabilities for blazing-fast simulation
  const pHomeMat = Array.from({ length: nTeams }, () => new Float32Array(nTeams));
  const rsCfg = getRuleset(ruleset);
  for (let i = 0; i < nTeams; i++) {
    for (let j = 0; j < nTeams; j++) {
      if (i === j) continue;
      pHomeMat[i][j] = computeMatchupOdds(evals[i], evals[j], ruleset).pHomeA;
    }
  }

  // Simulate all games!
  for (const [h, a] of schedule) {
    const hWon = Math.random() < pHomeMat[h][a];
    const diffPts = Math.max(1, Math.min(28, Math.round(Math.abs(randNorm() * 7.2 + 5.0))));
    const mid = Math.round((evals[h].offRtg + evals[a].offRtg) * 0.5 + randNorm() * 4.5);
    const wPts = Math.max(82, Math.round(mid + diffPts / 2));
    const lPts = wPts - diffPts;
    if (hWon) {
      stats[h].w++; stats[h].homeW++;
      stats[a].l++; stats[a].awayL++;
      stats[h].ptsFor += wPts; stats[h].ptsAg += lPts;
      stats[a].ptsFor += lPts; stats[a].ptsAg += wPts;
    } else {
      stats[a].w++; stats[a].awayW++;
      stats[h].l++; stats[h].homeL++;
      stats[a].ptsFor += wPts; stats[a].ptsAg += lPts;
      stats[h].ptsFor += lPts; stats[h].ptsAg += wPts;
    }
  }

  // Finalize standings & net ratings
  for (const s of stats) {
    const gp = Math.max(1, s.w + s.l);
    s.gp = gp;
    s.winPct = s.w / gp;
    s.ppg = s.ptsFor / gp;
    s.oppPpg = s.ptsAg / gp;
    s.diff = s.ppg - s.oppPpg;
  }

  const sortStand = (a, b) => (b.winPct - a.winPct) || (b.diff - a.diff) || (b.ev.powerRating - a.ev.powerRating);
  const east = stats.filter((s) => s.team.conf === 'E').sort(sortStand);
  const west = stats.filter((s) => s.team.conf === 'W').sort(sortStand);
  east.forEach((s, i) => { s.seed = i + 1; });
  west.forEach((s, i) => { s.seed = i + 1; });
  const overall = stats.slice().sort(sortStand);
  overall.forEach((s, i) => { s.overallRank = i + 1; });

  // Simulate Regular-Season Player Box Scores & Awards (MVP, DPOY, 6MOY, Scoring Champ)
  const playerLines = [];
  for (const s of stats) {
    const teamPpg = s.ppg;
    const rawW = s.ev.effAll.map((inst, idx) => {
      const roleF = idx < 5 ? 1.0 : [0.60, 0.46, 0.34][idx - 5];
      return Math.max(4, inst.ppg * roleF);
    });
    const sumW = rawW.reduce((a, b) => a + b, 0) || 1;
    // Usage scaling: sharing a team with another 30-PPG scorer naturally moderates individual PPG!
    s.ev.effAll.forEach((inst, idx) => {
      if (!inst.player) return;
      const isBench = idx >= 5;
      const roleF = isBench ? [0.64, 0.48, 0.36][idx - 5] : 1.0;
      const gp = durability ? Math.max(48, Math.min(82, Math.round(inst.gp * (0.94 + Math.random() * 0.08)))) : Math.min(82, Math.max(68, inst.gp));
      const ppg = Math.max(3.5, (rawW[idx] / sumW) * teamPpg * (0.97 + Math.random() * 0.06));
      const rpg = Math.max(1.0, inst.rpg * roleF * (0.95 + Math.random() * 0.10));
      const apg = Math.max(0.5, inst.apg * roleF * (0.95 + Math.random() * 0.10));
      const gpMult = Math.min(1.0, gp / 65.0);
      const teamWinBonus = s.winPct * 18.0;
      const mvpScore = (inst.pkScore * 0.45 + ppg * 0.72 + rpg * 0.55 + apg * 0.85 + inst.dims[1] * 3.8 + inst.dims[3] * 4.2 + teamWinBonus) * gpMult * (isBench ? 0.55 : 1.0);
      const dpoyScore = (inst.dims[1] * 14.0 + inst.dims[4] * 3.2 + (rsCfg.pace - s.oppPpg) * 0.6 + s.winPct * 6.0) * gpMult * (isBench ? 0.65 : 1.0);
      const smoyScore = isBench ? (ppg * 1.1 + rpg * 0.7 + apg * 0.9 + inst.pkScore * 0.25 + s.winPct * 8.0) * gpMult : -999;

      playerLines.push({
        id: inst.id,
        player: inst.player,
        verLabel: inst.verLabel,
        slot: SLOTS_8MAN[idx],
        isBench,
        teamName: s.team.name,
        teamTm: s.team.tm,
        teamW: s.w,
        teamL: s.l,
        gp,
        ppg,
        rpg,
        apg,
        mvpScore,
        dpoyScore,
        smoyScore,
      });
    });
  }

  const mvp = playerLines.slice().sort((a, b) => b.mvpScore - a.mvpScore)[0] || null;
  const dpoy = playerLines.slice().sort((a, b) => b.dpoyScore - a.dpoyScore)[0] || null;
  const smoy = playerLines.filter((x) => x.isBench).sort((a, b) => b.smoyScore - a.smoyScore)[0] || null;
  const scoringChamp = playerLines.filter((x) => x.gp >= 58).sort((a, b) => b.ppg - a.ppg)[0] || playerLines[0] || null;

  return {
    east,
    west,
    overall,
    awards: { mvp, dpoy, smoy, scoringChamp },
    topMvpRace: playerLines.slice().sort((a, b) => b.mvpScore - a.mvpScore).slice(0, 5),
    ruleset,
    durability,
  };
}

/* ===================================================
   AUTO-SEEDED 8-TEAM / 16-TEAM PLAYOFF BRACKET ENGINE
   =================================================== */
export function createPlayoffBracket(leagueTeams, byId, options = {}, seasonStandings = null) {
  const { ruleset = 'neutral' } = options;

  // Determine seeds from simulated Regular Season OR from Playoff Power Ratings
  let eastSeeds = [];
  let westSeeds = [];
  if (seasonStandings) {
    eastSeeds = seasonStandings.east.map((s) => ({ team: s.team, seed: s.seed, w: s.w, l: s.l }));
    westSeeds = seasonStandings.west.map((s) => ({ team: s.team, seed: s.seed, w: s.w, l: s.l }));
  } else {
    const scored = leagueTeams.map((t) => ({
      team: t,
      ev: evaluateTeam8Man(t.roster, byId, { ruleset, mode: 'playoffs' }),
      w: null,
      l: null,
    }));
    eastSeeds = scored.filter((x) => x.team.conf === 'E').sort((a, b) => b.ev.powerRating - a.ev.powerRating).map((x, i) => ({ ...x, seed: i + 1 }));
    westSeeds = scored.filter((x) => x.team.conf === 'W').sort((a, b) => b.ev.powerRating - a.ev.powerRating).map((x, i) => ({ ...x, seed: i + 1 }));
  }

  // Use 16-team bracket if both conferences have >= 8 teams; otherwise clean 8-team bracket (4E + 4W)
  const is16 = eastSeeds.length >= 8 && westSeeds.length >= 8;
  const perConf = is16 ? 8 : Math.min(4, eastSeeds.length, westSeeds.length);
  const eField = eastSeeds.slice(0, perConf);
  const wField = westSeeds.slice(0, perConf);

  const pairOrder = is16
    ? [[0, 7], [3, 4], [2, 5], [1, 6]] // Authentic NBA bracket tree: 1v8 plays 4v5; 3v6 plays 2v7
    : [[0, 3], [1, 2]];

  const makeSeries = (id, roundName, conf, slotA, slotB) => ({
    id,
    roundName,
    conf,
    teamA: slotA || null,
    teamB: slotB || null,
    result: null,
    winner: null,
  });

  const rounds = [];
  if (is16) {
    rounds.push({
      key: 'r1',
      labelEn: 'First Round',
      labelZh: '季后赛首轮',
      series: [
        ...pairOrder.map(([a, b], i) => makeSeries(`E_R1_${i}`, 'R1', 'E', eField[a], eField[b])),
        ...pairOrder.map(([a, b], i) => makeSeries(`W_R1_${i}`, 'R1', 'W', wField[a], wField[b])),
      ],
    });
    rounds.push({
      key: 'r2',
      labelEn: 'Conf. Semifinals',
      labelZh: '分区半决赛',
      series: [
        makeSeries('E_R2_0', 'R2', 'E', null, null),
        makeSeries('E_R2_1', 'R2', 'E', null, null),
        makeSeries('W_R2_0', 'R2', 'W', null, null),
        makeSeries('W_R2_1', 'R2', 'W', null, null),
      ],
    });
  } else {
    rounds.push({
      key: 'r2',
      labelEn: 'Conf. Semifinals',
      labelZh: '分区半决赛',
      series: [
        ...pairOrder.map(([a, b], i) => makeSeries(`E_R2_${i}`, 'R2', 'E', eField[a], eField[b])),
        ...pairOrder.map(([a, b], i) => makeSeries(`W_R2_${i}`, 'R2', 'W', wField[a], wField[b])),
      ],
    });
  }

  rounds.push({
    key: 'cf',
    labelEn: 'Conf. Finals',
    labelZh: '东西部决赛',
    series: [
      makeSeries('E_CF', 'CF', 'E', null, null),
      makeSeries('W_CF', 'CF', 'W', null, null),
    ],
  });
  rounds.push({
    key: 'finals',
    labelEn: 'NBA Finals',
    labelZh: 'NBA 总决赛',
    series: [makeSeries('FINALS', 'FINALS', 'F', null, null)],
  });

  return {
    is16,
    ruleset,
    currentRound: 0,
    rounds,
    champion: null,
    finalsMvp: null,
    complete: false,
  };
}

export function simNextPlayoffRound(bracket, byId) {
  if (!bracket || bracket.complete) return bracket;
  const rIdx = bracket.currentRound;
  const round = bracket.rounds[rIdx];
  if (!round) return bracket;

  for (const ser of round.series) {
    if (!ser.teamA || !ser.teamB || ser.result) continue;
    const evA = evaluateTeam8Man(ser.teamA.team.roster, byId, { ruleset: bracket.ruleset, mode: 'playoffs' });
    const evB = evaluateTeam8Man(ser.teamB.team.roster, byId, { ruleset: bracket.ruleset, mode: 'playoffs' });
    const odds = computeMatchupOdds(evA, evB, bracket.ruleset);
    const res = simulatePlayoffSeries(evA, evB, odds, bracket.ruleset);
    ser.result = res;
    ser.winner = res.winnerSide === 'A' ? ser.teamA : ser.teamB;
    ser.oddsA = odds.seriesWinProbA;
  }

  // Advance winners into next round
  const nextRound = bracket.rounds[rIdx + 1];
  if (nextRound) {
    const winners = round.series.map((s) => s.winner);
    for (let i = 0; i < nextRound.series.length; i++) {
      const a = winners[i * 2];
      const b = winners[i * 2 + 1];
      // Higher seed (or better W-L) gets home-court advantage (Slot A)
      if (a && b) {
        const aHigher = (a.w !== null && b.w !== null) ? a.w >= b.w : a.seed <= b.seed;
        nextRound.series[i].teamA = aHigher ? a : b;
        nextRound.series[i].teamB = aHigher ? b : a;
      } else {
        nextRound.series[i].teamA = a || null;
        nextRound.series[i].teamB = b || null;
      }
    }
    bracket.currentRound = rIdx + 1;
  } else {
    const fin = round.series[0];
    bracket.champion = fin?.winner || null;
    bracket.finalsMvp = fin?.result?.mvp || null;
    bracket.complete = true;
  }
  return bracket;
}

export function simFullPlayoffs(bracket, byId) {
  let guard = 0;
  while (bracket && !bracket.complete && guard < 10) {
    simNextPlayoffRound(bracket, byId);
    guard++;
  }
  return bracket;
}

/**
 * 100-Season Monte Carlo Title Odds Simulator (runs full Playoffs 100× across all teams).
 */
export function runLeagueMonteCarlo(leagueTeams, byId, options = {}, nTrials = 100) {
  const { ruleset = 'neutral', durability = true } = options;
  const evalsRS = leagueTeams.map((t) => evaluateTeam8Man(t.roster, byId, { ruleset, mode: 'regular', durability }));
  const evalsPO = leagueTeams.map((t) => evaluateTeam8Man(t.roster, byId, { ruleset, mode: 'playoffs' }));
  const n = leagueTeams.length;

  // Precompute pairwise playoff series exact win probabilities!
  const poSeriesProb = Array.from({ length: n }, () => new Float32Array(n));
  const expectedWins = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let winSum = 0;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const rsOdds = computeMatchupOdds(evalsRS[i], evalsRS[j], ruleset);
      winSum += rsOdds.pNeutralA;
      poSeriesProb[i][j] = computeMatchupOdds(evalsPO[i], evalsPO[j], ruleset).seriesWinProbA;
    }
    expectedWins[i] = (winSum / Math.max(1, n - 1)) * 82.0;
  }

  const champs = new Int32Array(n);
  const finals = new Int32Array(n);
  const eastIdxs = leagueTeams.map((t, i) => (t.conf === 'E' ? i : -1)).filter((i) => i >= 0);
  const westIdxs = leagueTeams.map((t, i) => (t.conf === 'W' ? i : -1)).filter((i) => i >= 0);
  const is16 = eastIdxs.length >= 8 && westIdxs.length >= 8;
  const perConf = is16 ? 8 : Math.min(4, eastIdxs.length, westIdxs.length);
  const pairOrder = is16 ? [[0, 7], [3, 4], [2, 5], [1, 6]] : [[0, 3], [1, 2]];

  const simSide = (idxs) => {
    // Noisy RS win totals to simulate realistic seeding variance
    const seeded = idxs
      .map((idx) => ({ idx, w: expectedWins[idx] + randNorm() * 4.8 }))
      .sort((a, b) => b.w - a.w)
      .slice(0, perConf)
      .map((x) => x.idx);
    let cur = pairOrder.map(([a, b]) => [seeded[a], seeded[b]]);
    while (cur.length > 0) {
      const winners = cur.map(([a, b]) => (Math.random() < poSeriesProb[a][b] ? a : b));
      if (winners.length === 1) return winners[0];
      const nxt = [];
      for (let k = 0; k < winners.length; k += 2) nxt.push([winners[k], winners[k + 1]]);
      cur = nxt;
    }
    return seeded[0];
  };

  for (let t = 0; t < nTrials; t++) {
    const eChamp = simSide(eastIdxs);
    const wChamp = simSide(westIdxs);
    finals[eChamp]++;
    finals[wChamp]++;
    const champ = Math.random() < poSeriesProb[eChamp][wChamp] ? eChamp : wChamp;
    champs[champ]++;
  }

  return leagueTeams
    .map((t, i) => ({
      team: t,
      avgWins: expectedWins[i],
      finalsPct: (finals[i] / nTrials) * 100,
      titlePct: (champs[i] / nTrials) * 100,
      powerPO: evalsPO[i].powerRating,
    }))
    .sort((a, b) => b.titlePct - a.titlePct || b.avgWins - a.avgWins);
}

/**
 * Compute simulated championship context archetype (Solo Carry / Star Duo / Big Three / Ensemble)
 * when committing a simulated ring back into the PSI What-If Ranking Sandbox!
 */
export function classifySimulatedRing(champTeam, heroId, byId) {
  const insts = champTeam.roster.map((e) => resolvePlayerInstance(e, byId)).filter((x) => x && x.player);
  const hero = insts.find((x) => x.id === heroId) || insts[0];
  const others = insts.filter((x) => x.id !== hero.id).sort((a, b) => b.pkScore - a.pkScore);
  const eliteStars = others.filter((x) => x.pkScore >= 72).length;
  const strongAllStars = others.filter((x) => x.pkScore >= 62).length;

  // Calibrated to the exact [0.08, 1.35] context-weighted ring scale of build_psi_database.py
  if (eliteStars >= 2 || (eliteStars === 1 && strongAllStars >= 3)) return { arch: 'Big Three', rolePts: 0.90 };
  if (hero.pkScore >= 72 && (eliteStars === 1 || strongAllStars >= 1)) return { arch: 'Star Duo', rolePts: 1.08 };
  if (hero.pkScore >= 72 && strongAllStars === 0) return { arch: 'Solo Carry', rolePts: 1.30 };
  return { arch: 'Ensemble', rolePts: 0.78 };
}
