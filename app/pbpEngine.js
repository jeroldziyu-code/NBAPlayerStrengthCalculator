/* NBA PSI v4.0 — Real-Time Possession-by-Possession Basketball Simulation & Head Coach Engine
 *
 * Inspired by ZenGM's client-side state-machine architecture, calibrated directly to
 * NBA PSI v1.4's orthogonal 5-skill Z-vectors [scr, def, ply, off, reb], true shooting (ts/rts),
 * era rulesets, and 7-axis lineup fit telemetry.
 *
 * Features:
 *  - True second-by-second game clock (4 x 12:00 quarters + 5:00 Overtime periods) & 24s shot clock
 *  - Steppable state machine: coach tactics, timeouts & manual substitutions take effect on the VERY NEXT possession!
 *  - Authentic basketball mechanics: play-calling (P&R / ISO / Post / Motion / Transition),
 *    zone-specific shot selection (Rim / Midrange / 3PT), explicit primary + rim-help defenders,
 *    blocks, steals, shooting fouls, And-1s, quarter bonus (5+ team fouls), foul trouble & 6-PF foul-out,
 *    offensive/defensive rebounding, stamina drain/recovery, clutch poise & late-game intentional fouling
 *  - 5 real coaching levers (Offensive System, Defensive Scheme, Pace, Rotation Depth, Double-Team Target)
 *  - Adaptive Smart AI Head Coach (calls anti-run timeouts + counter-adjusts tactics between Best-of-7 games!)
 *  - Full bilingual English & Chinese broadcast play-by-play narration
 */

import { SLOTS_5V5, SLOTS_8MAN, RULESETS, evaluateSlotPositionFit, pickPrimarySlotIndex, resolvePlayerInstance } from './sim5v5.js';
import { L, playerDisplayName, playerShortName } from './i18n.js';
import { evaluateLineupFit5v5, seededRng } from './fitEngine.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function getRuleset(id) {
  return RULESETS.find((r) => r.id === id) || RULESETS[0];
}

/* ===================================================
   HEAD COACH TACTICAL SYSTEM DEFINITIONS
   =================================================== */
export const OFFENSIVE_SYSTEMS = [
  {
    id: 'balanced',
    en: 'Balanced Motion',
    zh: '均衡动态进攻',
    descEn: 'Reads defense organically across P&R, motion cuts, post touches & spot-ups.',
    descZh: '根据场上对位灵活切换挡拆、无球跑位、低位与外线投射，攻守平衡。',
    playWeights: { pnr: 0.30, motion: 0.28, iso: 0.22, post: 0.20 },
    threeRateMult: 1.00,
    tovMult: 1.00,
    astMult: 1.05,
    foulDrawMult: 1.00,
    paceMod: 0,
    staminaMult: 1.00,
  },
  {
    id: 'pace_space',
    en: 'Pace & Space (5-Out)',
    zh: '五外空间跑轰',
    descEn: 'Spreads the floor for high-volume 3s & fast tempo; rewards elite shooters, drains extra legs.',
    descZh: '最大化外线三分与转换速度；高牵制射手群威力倍增，但消耗更多体力。',
    playWeights: { pnr: 0.30, motion: 0.44, iso: 0.18, post: 0.08 },
    threeRateMult: 1.38,
    tovMult: 1.06,
    astMult: 1.12,
    foulDrawMult: 0.92,
    paceMod: -1.8,
    staminaMult: 1.12,
  },
  {
    id: 'iso_star',
    en: 'Iso Star-Ball',
    zh: '巨星单打点名',
    descEn: 'Feeds your top 1–2 alpha creators to hunt mismatches; lowers turnovers, taxes star stamina.',
    descZh: '把球交给头号与二号球星错位单打，失误更少，但核心体力消耗显著加快。',
    playWeights: { pnr: 0.22, motion: 0.12, iso: 0.50, post: 0.16 },
    threeRateMult: 0.92,
    tovMult: 0.86,
    astMult: 0.78,
    foulDrawMult: 1.14,
    paceMod: +1.4,
    staminaMult: 1.06,
  },
  {
    id: 'paint_post',
    en: 'Paint & Post Grind',
    zh: '内线凿击阵地',
    descEn: 'Pounds the paint through PF/C post-ups & drives; draws heavy fouls on opponent bigs.',
    descZh: '主打低位背身与强杀篮下，大幅制造对手内线犯规困扰与前场篮板。',
    playWeights: { pnr: 0.20, motion: 0.14, iso: 0.16, post: 0.50 },
    threeRateMult: 0.68,
    tovMult: 1.04,
    astMult: 0.90,
    foulDrawMult: 1.24,
    paceMod: +2.0,
    staminaMult: 0.96,
  },
  {
    id: 'pnr_heavy',
    en: 'Pick & Roll Attack',
    zh: '挡拆战术体系',
    descEn: 'Endless guard-big screens generating lobs, rim rolls & open corner kick-outs.',
    descZh: '高频后卫与内线高位挡拆，最大化顺下空接、助攻串联与外弹三分。',
    playWeights: { pnr: 0.56, motion: 0.20, iso: 0.14, post: 0.10 },
    threeRateMult: 1.08,
    tovMult: 1.03,
    astMult: 1.24,
    foulDrawMult: 1.06,
    paceMod: -0.4,
    staminaMult: 1.03,
  },
];

export const DEFENSIVE_SCHEMES = [
  {
    id: 'man',
    en: 'Standard Man-to-Man',
    zh: '标准人盯人',
    descEn: 'Balanced positional coverage with steady energy and moderate foul risk.',
    descZh: '稳健的对位单防与适度协防，体力与犯规风险最可控。',
    rimContest: 0.00,
    threeContest: 0.00,
    stealMult: 1.00,
    blockMult: 1.00,
    foulMult: 1.00,
    drebMult: 1.00,
    staminaMult: 1.00,
  },
  {
    id: 'switch_all',
    en: 'Switch Everything',
    zh: '无限换防',
    descEn: 'Smothers P&R & perimeter 3s; thrives with versatile wings, vulnerable if slow bigs get isolated.',
    descZh: '极强克制挡拆与外线三分；锋线换防群效果极佳，但重型慢中锋易被点名。',
    rimContest: -0.015,
    threeContest: +0.036,
    stealMult: 1.06,
    blockMult: 0.92,
    foulMult: 1.04,
    drebMult: 0.94,
    staminaMult: 1.12,
  },
  {
    id: 'drop',
    en: 'Drop Coverage (Rim Lock)',
    zh: '沉退护框',
    descEn: 'Locks down the paint, boosts blocks & defensive boards; concedes pull-up 3s to elite shooters.',
    descZh: '重兵保护禁区、大幅提升盖帽与防守篮板，但会放给库里式射手高位干拔三分。',
    rimContest: +0.045,
    threeContest: -0.030,
    stealMult: 0.90,
    blockMult: 1.28,
    foulMult: 0.88,
    drebMult: 1.14,
    staminaMult: 0.92,
  },
  {
    id: 'blitz',
    en: 'Blitz / Trap Star',
    zh: '双人夹击包夹核心',
    descEn: 'Forces opponent’s target star to give up the ball (+turnovers), leaving teammates cleaner looks.',
    descZh: '针对头号得分手高压双人包夹迫使其出球失误，但会漏出空位队友投篮机会。',
    rimContest: -0.010,
    threeContest: -0.012,
    stealMult: 1.26,
    blockMult: 0.94,
    foulMult: 1.16,
    drebMult: 0.94,
    staminaMult: 1.18,
  },
  {
    id: 'press',
    en: 'Full-Court Press',
    zh: '全场紧逼施压',
    descEn: 'Spikes steals & tempo to force chaos; drains heavy stamina & raises foul trouble risk.',
    descZh: '疯狂提速逼抢制造大量抢断反击，但体力消耗极快且极易陷入犯规困扰。',
    rimContest: -0.025,
    threeContest: +0.012,
    stealMult: 1.42,
    blockMult: 0.88,
    foulMult: 1.32,
    drebMult: 0.90,
    staminaMult: 1.32,
  },
];

export const PACE_MODES = [
  { id: 'slow', en: 'Slow Grind', zh: '慢节奏阵地', secOffset: +3.0, staminaMult: 0.90, fastbreakMult: 0.72 },
  { id: 'normal', en: 'Standard Pace', zh: '标准节奏', secOffset: 0.0, staminaMult: 1.00, fastbreakMult: 1.00 },
  { id: 'fast', en: '7 Seconds / Push', zh: '极速推反击', secOffset: -2.8, staminaMult: 1.15, fastbreakMult: 1.38 },
];

export const ROTATION_MODES = [
  { id: 'tight', en: 'Playoff Tight (Stars ~40m)', zh: '季后赛死操主力 (~40分)', restThreshold: 56, returnThreshold: 80, benchShare: 0.17 },
  { id: 'balanced', en: 'Balanced 8-Man (~36m)', zh: '标准八人轮换 (~36分)', restThreshold: 70, returnThreshold: 88, benchShare: 0.25 },
  { id: 'deep', en: 'Deep Bench Energy (~32m)', zh: '深度轮换保体力 (~32分)', restThreshold: 79, returnThreshold: 93, benchShare: 0.34 },
];

export function createDefaultCoachPlan() {
  return {
    offense: 'balanced',
    defense: 'man',
    pace: 'normal',
    rotation: 'balanced',
    focusTargetId: 'auto', // 'auto' or specific opponent player ID
    autoSubs: true,
  };
}

function getOffSys(id) { return OFFENSIVE_SYSTEMS.find((x) => x.id === id) || OFFENSIVE_SYSTEMS[0]; }
function getDefSys(id) { return DEFENSIVE_SCHEMES.find((x) => x.id === id) || DEFENSIVE_SCHEMES[0]; }
function getPaceCfg(id) { return PACE_MODES.find((x) => x.id === id) || PACE_MODES[1]; }
function getRotCfg(id) { return ROTATION_MODES.find((x) => x.id === id) || ROTATION_MODES[1]; }

/* ===================================================
   SYNTHETIC ERA-CALIBRATED BENCH (FOR 5V5 QUICK MODE)
   =================================================== */
export function buildSyntheticBenchFor5v5(side) {
  const mk = (id, name, pos, dims, ppg, rpg, apg, rts) => ({
    id: `__bench_${side}_${id}`,
    ver: 2018,
    verLabel: L('BENCH', '替补'),
    isSingleSeason: true,
    isSyntheticBench: true,
    player: { id: `__bench_${side}_${id}`, n: name, pos, pd: dims, cd: dims, ppg, rpg, apg, s: [] },
    n: name,
    pos,
    tm: side === 'A' ? 'BLU' : 'RED',
    psiCost: 34,
    pkScore: 46,
    dims,
    rsZ: 0.65,
    poZ: 0.65,
    poElev: 0,
    ppg,
    rpg,
    apg,
    rts,
    gp: 76,
    mp: 1900,
    durFactor: 0.95,
    rings: 0,
    fmvps: 0,
  });
  const isA = side === 'A';
  return [
    mk('g', isA ? L('Blue 6th', '蓝队第六人') : L('Red 6th', '红队第六人'), 'PG-SG', [0.8, 0.5, 0.9, 0.7, -0.2], 12.8, 3.1, 4.4, 1.4),
    mk('w', isA ? L('Blue 3&D', '蓝队 3D 侧翼') : L('Red 3&D', '红队 3D 侧翼'), 'SG-SF', [0.5, 1.0, 0.2, 0.6, 0.3], 10.6, 4.4, 2.0, 2.2),
    mk('b', isA ? L('Blue Big', '蓝队护框中锋') : L('Red Big', '红队护框中锋'), 'PF-C', [0.4, 1.1, -0.1, 0.5, 1.3], 9.8, 7.6, 1.4, 1.8),
  ];
}

/* ===================================================
   PLAYER PHYSICAL & SHOOTING PROFILE FOR PLAY-BY-PLAY
   =================================================== */
const NON_3PT_BIGS = new Set([
  'antetgi01', 'willizi01', 'malonka01', 'duncati01', 'garneke01', 'davisan02',
  'onealsh01', 'chambwi01', 'abdulka01', 'olajuha01', 'russebi01', 'wallabe01',
  'goberru01', 'howardw01', 'rodmade01', 'barklch01', 'robinda01', 'ewingpa01',
  'mournal01', 'mutomdi01', 'adebaba01', 'sabondo01', 'gasolpa01', 'webbech01',
  'griffbl01', 'stoudam01', 'mcgeeja01', 'jordade01', 'capelca01', 'allenja01',
  'claxtni01', 'kempsh01', 'malonmo01', 'mchalke01', 'pachuza01',
]);

const ELITE_3PT_BIGS = {
  nowitdi01: 2000, jokicni01: 2017, townska01: 2017, porzikr01: 2016, wembavi01: 2024,
  loveke01: 2011, boshch01: 2013, lopezbr01: 2017, horfoal01: 2016, holmgch01: 2024,
  turnemy01: 2018, jacksja02: 2019, markkla01: 2018, wallara01: 2000,
  horryro01: 1995, kukocto01: 1995, gasolma01: 2017, ibakase01: 2015,
};

function buildPbpPlayer(inst, rosterIdx, side, byId, rulesetId) {
  const d = inst.dims || [0, 0, 0, 0, 0];
  const [scr, def, ply, off, reb] = d;
  const pos = String(inst.pos || inst.player?.pos || 'SF').toUpperCase();
  const isPureC = pos === 'C' || pos === 'C-F';
  const isBig = isPureC || pos === 'PF' || pos === 'F-C';
  const yr = typeof inst.ver === 'number' ? inst.ver : (inst.player?._to || inst.player?.to || 2008);
  const pid = inst.id || inst.player?.id || '';
  const rts = Number(inst.rts || 0);
  const ppg = Number(inst.ppg || 14);
  const rpg = Number(inst.rpg || 5);
  const apg = Number(inst.apg || 3);

  // Determine authentic 3PT gravity (0..1)
  // Guard pure rim centers (e.g. Zaza Pachulia) from falsely qualifying as modern stretch-5s!
  const isNon3Big = NON_3PT_BIGS.has(pid);
  const stretchMinYr = ELITE_3PT_BIGS[pid];
  const isStretchBig = !isNon3Big && (
    (stretchMinYr !== undefined && yr >= stretchMinYr) ||
    (!isPureC && isBig && yr >= 2016 && ppg >= 12.0 && rts >= 2.2 && reb < 1.55) ||
    (isPureC && yr >= 2016 && ppg >= 15.0 && apg >= 2.5 && rts >= 2.5 && reb < 1.60)
  );
  let grav3;
  if (yr < 1980) {
    grav3 = rulesetId === 'pace2020s' && !isBig ? clamp(0.24 + Math.max(0, rts) * 0.04, 0.14, 0.45) : 0.0;
  } else if (isBig) {
    if (isStretchBig) grav3 = clamp(0.55 + Math.min(0.28, Math.max(0, rts) * 0.032), 0.52, 0.85);
    else if (isNon3Big || isPureC) grav3 = isPureC ? 0.02 : clamp(0.10 + (yr >= 2015 ? 0.10 : 0), 0.04, 0.22);
    else grav3 = clamp(0.22 + (yr >= 2012 ? 0.18 : 0) + rts * 0.02, 0.06, 0.52);
  } else {
    const eraBase = yr >= 2014 ? 0.52 : yr >= 1995 ? 0.36 : 0.22;
    grav3 = clamp(eraBase + rts * 0.052 + (rts >= 5.5 && yr >= 2005 ? 0.12 : 0), 0.10, 0.98);
  }

  // Shot-zone mix (pRim, pMid, p3pt) summing to 1.0
  let p3 = grav3 <= 0.05 ? 0.0 : clamp(grav3 * (yr >= 2015 ? 0.56 : yr >= 1996 ? 0.44 : 0.22), 0.0, 0.58);
  if (rulesetId === 'pace2020s' && p3 > 0) p3 = clamp(p3 * 1.18, 0.05, 0.62);
  if (rulesetId === 'physical90s') p3 *= 0.72;
  let pRim = isPureC ? clamp(0.72 - p3 * 0.65, 0.32, 0.84)
    : isBig ? clamp(0.54 - p3 * 0.55, 0.26, 0.72)
    : clamp(0.36 - p3 * 0.24 + (scr >= 2.0 && grav3 < 0.48 ? 0.12 : 0), 0.20, 0.52);
  let pMid = Math.max(0.08, 1.0 - p3 - pRim);
  const zSum = p3 + pRim + pMid;
  p3 /= zSum; pRim /= zSum; pMid /= zSum;

  // Baseline zone shooting accuracy anchored to true rTS% & era
  // Calibrated so realistic NBA playoff teams shoot ~45-48% FG, ~34-40% 3PT, ~102-112 PPG!
  const rtsBoost = clamp(rts * 0.0072, -0.048, 0.072);
  const scrLift = clamp(scr * 0.0085, -0.018, 0.032);
  const fgRim = clamp(0.596 + rtsBoost * 0.78 + (isBig ? 0.024 : 0) + scrLift * 0.42, 0.46, 0.73);
  const fgMid = clamp(0.418 + rtsBoost * 0.72 + scrLift * 0.80 + (yr < 2002 && !isBig ? 0.024 : 0), 0.31, 0.53);
  const fg3pt = p3 <= 0.01 ? 0.22 : clamp(0.342 + rtsBoost * 0.52 + (grav3 - 0.52) * 0.058, 0.26, 0.415);

  // Authentic Free-Throw % (separates Shaq/Wilt/Wallace/Gobert from Curry/Dirk/MJ!)
  let ftPct;
  if (isPureC && isNon3Big && rts < 4.0 && pid !== 'abdulka01' && pid !== 'olajuha01' && pid !== 'robinda01' && pid !== 'ewingpa01') {
    ftPct = clamp(0.56 + (ppg > 22 ? 0.02 : -0.02), 0.49, 0.64);
  } else if (pid === 'onealsh01' || pid === 'chambwi01' || pid === 'wallabe01' || pid === 'howardw01' || pid === 'goberru01') {
    ftPct = pid === 'wallabe01' ? 0.45 : pid === 'onealsh01' || pid === 'chambwi01' ? 0.54 : 0.60;
  } else if (pid === 'antetgi01' || pid === 'willizi01') {
    ftPct = 0.70;
  } else {
    ftPct = clamp(0.77 + grav3 * 0.11 + rts * 0.004 - (isPureC ? 0.05 : 0), 0.62, 0.925);
  }

  // Usage weight (real NBA USG% distribution: alpha stars ~30-34% of shots, starters ~14-20%, glue guys ~10-13%)
  const usageWt = clamp(0.68 + Math.max(-0.5, scr) * 0.20 + Math.max(0, (ppg - 10) * 0.022) + Math.max(0, ply) * 0.04, 0.52, 1.82);
  // Playmaking weight (ball-handling / assist likelihood)
  const playWt = clamp(0.32 + Math.max(-0.2, ply) * 0.40 + apg * 0.085, 0.14, 2.20);
  // Foul-drawing rate (calibrated to ~18-23 team FTA/game; Shaq ~9-11 FTA/game)
  const ftr = clamp(0.072 + (isBig && !isStretchBig ? 0.026 : 0) + Math.max(0, scr - 1.2) * 0.015 + (ppg >= 26 ? 0.012 : 0), 0.042, 0.175);
  // Defensive rating components
  const perimDef = clamp(def + (isPureC ? -0.55 : 0), -2.5, 4.0);
  const rimDef = clamp(def + (isPureC ? 0.85 : isBig ? 0.40 : -0.75), -2.5, 4.5);
  const rebWt = clamp(0.35 + Math.max(-0.4, reb) * 0.42 + rpg * 0.095 + (isPureC ? 0.35 : isBig ? 0.18 : 0), 0.15, 2.60);
  // Turnover tendency (~12-15 team TOV/game)
  const tovBase = clamp(0.116 + Math.max(0, usageWt - 1.1) * 0.014 - Math.max(0, ply) * 0.009, 0.072, 0.172);
  // Natural dunker / flashy finisher tag for commentary realism
  const isDunker = isBig || (!isBig && scr >= 1.6 && pRim >= 0.32);

  return {
    id: pid,
    side,
    rosterIdx,
    isStarter: rosterIdx < 5,
    homeSlotIdx: rosterIdx < 5 ? rosterIdx : -1,
    inst,
    player: inst.player,
    nameEn: inst.n || inst.player?.n || pid,
    pos,
    isBig,
    isPureC,
    isStretchBig,
    isDunker,
    yr,
    dims: d,
    scr, def, ply, off, reb,
    ppg, rpg, apg, rts,
    pkScore: inst.pkScore || 55,
    poElev: inst.poElev || 0,
    grav3,
    p3, pRim, pMid,
    fgRim, fgMid, fg3pt, ftPct,
    usageWt, playWt, ftr,
    perimDef, rimDef, rebWt, tovBase,
    // Dynamic live game state
    stamina: 100.0,
    fouls: 0,
    fouledOut: false,
    onCourtSlot: rosterIdx < 5 ? rosterIdx : -1, // 0..4 when on court, -1 on bench
    manualLockUntilPoss: 0, // locks human manual subs on court for >=14 possessions
    hotStreak: 0, // consecutive makes (+1..+3) or misses (-1..-3)
    secPlayed: 0,
    stats: {
      pts: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0,
      fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, plusMinus: 0,
    },
  };
}

function fmtClock(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function qLabelEn(q) { return q <= 4 ? `Q${q}` : `OT${q - 4}`; }
function qLabelZh(q) { return q <= 4 ? `第${q}节` : `加时${q - 4}`; }

function pName(p, zh = false) {
  if (!p) return '';
  if (p.inst?.isSyntheticBench) return p.nameEn || '';
  if (zh) return playerShortName(p.player || p.nameEn);
  // Crisp broadcast last name / short name for English
  const full = p.nameEn || '';
  const parts = full.split(/\s+/);
  return parts.length >= 2 ? parts[parts.length - 1] : full;
}

function pFull(p, zh = false) {
  if (!p) return '';
  return zh ? playerDisplayName(p.player || p.nameEn) : (p.nameEn || '');
}

function pickWeighted(items, weightFn, rng) {
  let total = 0;
  const wts = items.map((it) => {
    const w = Math.max(0.001, weightFn(it));
    total += w;
    return w;
  });
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= wts[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function pickTemplate(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

/* ===================================================
   CORE LIVE GAME STATE MACHINE
   =================================================== */
export function createLiveGameState({
  rosterA,
  rosterB,
  labelA = 'Blue Squad',
  labelB = 'Red Squad',
  byId,
  ruleset = 'neutral',
  fitWeight = 0.28,
  coachA = null,
  coachB = null,
  aiSide = 'B',
  preGameProbA = null,
  seed = 20270501,
  gameNumber = 1,
}) {
  const buildSideRoster = (rawRoster, side) => {
    const list = [];
    const filledStarters = [];
    for (let i = 0; i < 5; i++) {
      const inst = resolvePlayerInstance(rawRoster?.[i], byId, { officialBaseline: true });
      if (inst) filledStarters.push({ inst, idx: i });
    }
    filledStarters.forEach(({ inst, idx }) => list.push(buildPbpPlayer(inst, idx, side, byId, ruleset)));

    // Real drafted bench slots (indices 5..7) OR era-calibrated synthetic bench for 5v5 Quick!
    const realBench = [];
    for (let i = 5; i < 8; i++) {
      const inst = resolvePlayerInstance(rawRoster?.[i], byId, { officialBaseline: true });
      if (inst) realBench.push({ inst, idx: i });
    }
    if (realBench.length > 0) {
      realBench.forEach(({ inst, idx }) => list.push(buildPbpPlayer(inst, idx, side, byId, ruleset)));
    } else {
      const synth = buildSyntheticBenchFor5v5(side);
      synth.forEach((inst, j) => list.push(buildPbpPlayer(inst, 5 + j, side, byId, ruleset)));
    }
    return list;
  };

  const playersA = buildSideRoster(rosterA, 'A');
  const playersB = buildSideRoster(rosterB, 'B');

  // Pre-compute baseline 7-axis synergy & teammate chemistry bonuses for starting 5
  const evalA5 = evaluateLineupFit5v5((rosterA || []).slice(0, 5), byId, ruleset);
  const evalB5 = evaluateLineupFit5v5((rosterB || []).slice(0, 5), byId, ruleset);

  const planA = { ...createDefaultCoachPlan(), ...(coachA || {}) };
  const planB = { ...createDefaultCoachPlan(), ...(coachB || {}) };

  const rng = seededRng(seed);
  const tipOffSide = rng() < 0.5 ? 'A' : 'B';

  const g = {
    gameNumber,
    seed,
    ruleset,
    fitWeight: clamp(Number(fitWeight ?? 0.28), 0.10, 0.45),
    labelA,
    labelB,
    // Internal deterministic RNG step counter (kept serializable & pure!)
    _rngState: (seed ^ 0x6d2b79f5) >>> 0,
    quarter: 1,
    clockSec: 720,
    possession: tipOffSide,
    possCount: 0,
    scoreA: 0,
    scoreB: 0,
    quarterScoresA: [0, 0, 0, 0],
    quarterScoresB: [0, 0, 0, 0],
    teamFoulsA: 0,
    teamFoulsB: 0,
    timeoutsA: 7,
    timeoutsB: 7,
    runSide: null,
    runPts: 0,
    lastRunTimeoutA: -10,
    lastRunTimeoutB: -10,
    leadChanges: 0,
    ties: 0,
    prevLeader: null,
    finished: false,
    winner: null,
    playersA,
    playersB,
    coachA: planA,
    coachB: planB,
    aiSide: aiSide === 'A' || aiSide === 'B' ? aiSide : null,
    preGameProbA: typeof preGameProbA === 'number' && Number.isFinite(preGameProbA) ? clamp(preGameProbA, 0.05, 0.95) : null,
    baseFitA: evalA5,
    baseFitB: evalB5,
    // Telemetry time series for Win Probability & Score Margin chart (aligned cleanly with pre-game odds!)
    timeline: [],
    // Full Play-by-Play event stream
    events: [],
    eventSeq: 0,
    // Team shooting & hustle totals
    teamStatsA: { paintPts: 0, fbPts: 0, secondChancePts: 0, benchPts: 0, bigLead: 0 },
    teamStatsB: { paintPts: 0, fbPts: 0, secondChancePts: 0, benchPts: 0, bigLead: 0 },
    _lastFastbreak: false,
    _isSecondChancePoss: false,
    _subCheckCounter: 0,
  };

  g.timeline.push({
    q: 1,
    clockSec: 720,
    elapsed: 0,
    scoreA: 0,
    scoreB: 0,
    winProbA: Number((g.preGameProbA ?? estimateLiveWinProbA(g)).toFixed(3)),
  });

  pushEvent(g, {
    offSide: tipOffSide,
    type: 'tipoff',
    subTag: 'TIP-OFF',
    isHighlight: true,
    textEn: `TIP-OFF! Game ${gameNumber} is underway — ${tipOffSide === 'A' ? labelA : labelB} wins the opening tap!`,
    textZh: `跳球开始！第 ${gameNumber} 场正式打响 —— ${tipOffSide === 'A' ? labelA : labelB} 赢得首波球权！`,
  });

  // v6.0 Live Interactive Play-Calling Queue (consumed cleanly on the very next possession!)
  g.queuedPlayA = null;
  g.queuedPlayB = null;
  return g;
}

export const LIVE_PLAY_CARDS = [
  { id: 'iso_alpha', key: '1', icon: '🔥', en: 'ISO ALPHA', zh: '巨星单打', descEn: 'Clear out for your #1 scorer', descZh: '清空一侧给头号球星单打', role: 'off' },
  { id: 'pnr_lob', key: '2', icon: '🌀', en: 'P&R LOB', zh: '挡拆空接', descEn: 'High screen + rim roll lob', descZh: '高位挡拆顺下暴扣/传球', role: 'off' },
  { id: 'three_flare', key: '3', icon: '💦', en: '3PT FLARE', zh: '三分跑位', descEn: 'Flare screen for top shooter', descZh: '无球掩护给顶级射手三分', role: 'off' },
  { id: 'lockdown', key: '4', icon: '🔒', en: 'LOCKDOWN', zh: '死亡防守', descEn: 'Spike steals, blocks & contest', descZh: '下回合防守断球盖帽拉满', role: 'def' },
];

export function queueLivePlayCall(g, side, playId) {
  if (!g || g.finished) return false;
  if (side === 'B') g.queuedPlayB = playId || null;
  else g.queuedPlayA = playId || null;
  return true;
}

export function previewNextShooter(g) {
  if (!g || g.finished) return null;
  const offSide = g.possession || 'A';
  const offCourt = getOnCourt(g, offSide);
  if (!offCourt.length) return null;
  const qPlay = offSide === 'A' ? g.queuedPlayA : g.queuedPlayB;
  let sorted = offCourt.slice().sort((a, b) => b.usageWt - a.usageWt);
  if (qPlay === 'three_flare') {
    sorted = offCourt.slice().sort((a, b) => (b.grav3 * 1.4 + b.fg3pt) - (a.grav3 * 1.4 + a.fg3pt));
  } else if (qPlay === 'pnr_lob') {
    sorted = offCourt.slice().sort((a, b) => ((b.isBig ? 1.0 : 0) + b.fgRim) - ((a.isBig ? 1.0 : 0) + a.fgRim));
  }
  const shooter = sorted[0];
  const zone = qPlay === 'three_flare' ? 'three' : qPlay === 'pnr_lob' ? 'rim' : (shooter.p3 >= 0.32 ? 'three' : shooter.pRim >= 0.45 ? 'rim' : 'mid');
  // Green window width scales with real shooter quality & stamina (wider for hot Curry, tighter for tired role player!)
  const baseSkill = zone === 'three' ? shooter.fg3pt : zone === 'rim' ? shooter.fgRim : shooter.fgMid;
  const staMod = shooter.stamina < 60 ? -0.04 : 0.02;
  const greenWidth = clamp(0.14 + (baseSkill - 0.36) * 0.42 + staMod + (shooter.hotStreak >= 2 ? 0.035 : 0), 0.11, 0.28);
  return { shooter, side: offSide, zone, greenWidth };
}

function nextRand(g) {
  let t = (g._rngState = (g._rngState + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function getSidePlayers(g, side) { return side === 'A' ? g.playersA : g.playersB; }
function getSideCoach(g, side) { return side === 'A' ? g.coachA : g.coachB; }
function getOnCourt(g, side) {
  const arr = getSidePlayers(g, side).filter((p) => p.onCourtSlot >= 0);
  arr.sort((a, b) => a.onCourtSlot - b.onCourtSlot);
  return arr;
}
function getBench(g, side) {
  return getSidePlayers(g, side).filter((p) => p.onCourtSlot < 0 && !p.fouledOut);
}

function pushEvent(g, ev) {
  g.eventSeq += 1;
  const entry = {
    id: g.eventSeq,
    q: g.quarter,
    clockSec: Math.max(0, Math.round(g.clockSec)),
    clockStr: fmtClock(g.clockSec),
    possNum: g.possCount,
    scoreA: g.scoreA,
    scoreB: g.scoreB,
    deltaA: ev.deltaA || 0,
    deltaB: ev.deltaB || 0,
    offSide: ev.offSide || g.possession,
    type: ev.type || 'info',
    subTag: ev.subTag || '',
    isHighlight: Boolean(ev.isHighlight),
    shooterId: ev.shooterId || null,
    assisterId: ev.assisterId || null,
    defenderId: ev.defenderId || null,
    rebounderId: ev.rebounderId || null,
    zone: ev.zone || null,
    playType: ev.playType || null,
    isDunk: Boolean(ev.isDunk),
    isFastbreak: Boolean(ev.isFastbreak),
    isClutch: Boolean(ev.isClutch),
    isGreen: Boolean(ev.isGreen),
    textEn: ev.textEn || '',
    textZh: ev.textZh || '',
  };
  g.events.push(entry);
  return entry;
}

function addScore(g, side, pts, { isPaint = false, isFastbreak = false, isSecondChance = false, scorer = null } = {}) {
  if (!pts) return;
  const qi = g.quarter - 1;
  while (g.quarterScoresA.length <= qi) { g.quarterScoresA.push(0); g.quarterScoresB.push(0); }

  if (side === 'A') {
    g.scoreA += pts;
    g.quarterScoresA[qi] += pts;
    if (isPaint) g.teamStatsA.paintPts += pts;
    if (isFastbreak) g.teamStatsA.fbPts += pts;
    if (isSecondChance) g.teamStatsA.secondChancePts += pts;
    if (scorer && !scorer.isStarter) g.teamStatsA.benchPts += pts;
    g.teamStatsA.bigLead = Math.max(g.teamStatsA.bigLead, g.scoreA - g.scoreB);
  } else {
    g.scoreB += pts;
    g.quarterScoresB[qi] += pts;
    if (isPaint) g.teamStatsB.paintPts += pts;
    if (isFastbreak) g.teamStatsB.fbPts += pts;
    if (isSecondChance) g.teamStatsB.secondChancePts += pts;
    if (scorer && !scorer.isStarter) g.teamStatsB.benchPts += pts;
    g.teamStatsB.bigLead = Math.max(g.teamStatsB.bigLead, g.scoreB - g.scoreA);
  }

  // Live Plus/Minus for all 10 on-court players
  for (const p of getOnCourt(g, 'A')) p.stats.plusMinus += (side === 'A' ? pts : -pts);
  for (const p of getOnCourt(g, 'B')) p.stats.plusMinus += (side === 'B' ? pts : -pts);

  // Track scoring runs & lead changes
  if (g.runSide === side) g.runPts += pts;
  else { g.runSide = side; g.runPts = pts; }

  const curLeader = g.scoreA > g.scoreB ? 'A' : g.scoreB > g.scoreA ? 'B' : null;
  if (curLeader === null) g.ties += 1;
  else if (g.prevLeader && curLeader !== g.prevLeader) g.leadChanges += 1;
  if (curLeader) g.prevLeader = curLeader;
}

function estimateLiveWinProbA(g) {
  if (g.finished) return g.winner === 'A' ? 1.0 : 0.0;
  const totalSecLeft = g.quarter <= 4
    ? (4 - g.quarter) * 720 + g.clockSec
    : g.clockSec;
  const fracLeft = clamp(totalSecLeft / 2880, 0.015, 1.0);
  const diff = g.scoreA - g.scoreB;
  // Blend prior team strength advantage with live scoreboard margin scaled by remaining time
  const priorDiff = ((g.baseFitA?.rawTalent || 65) - (g.baseFitB?.rawTalent || 65)) * 0.14
    + ((g.baseFitA?.fitIndex || 75) - (g.baseFitB?.fitIndex || 75)) * 0.09;
  const effectiveDiff = diff + priorDiff * Math.sqrt(fracLeft);
  const std = 12.2 * Math.sqrt(fracLeft) + 0.85;
  return clamp(1 / (1 + Math.exp(-effectiveDiff / (std * 0.56))), 0.01, 0.99);
}

/* ===================================================
   LIVE ON-COURT SYNERGY & POSITIONAL FIT MODIFIERS
   =================================================== */
function computeLiveUnitModifiers(g, side) {
  const onCourt = getOnCourt(g, side);
  const coach = getSideCoach(g, side);
  const offSys = getOffSys(coach.offense);
  const defSys = getDefSys(coach.defense);
  const rs = getRuleset(g.ruleset);

  // Compute live spacing, playmaking, rim protection, switchability & Hard-OOP drag of CURRENT 5 on court!
  let gravSum = 0;
  let plyMax = -2;
  let rimMax = -2;
  let switchCnt = 0;
  let hardOopCnt = 0;
  let flexCnt = 0;
  let nonShooters = 0;
  let obdSum = 0;

  for (const p of onCourt) {
    const slot = SLOTS_5V5[p.onCourtSlot] || 'SF';
    const fit = evaluateSlotPositionFit(p.inst, slot);
    if (fit.tier === 'hard_oop') hardOopCnt++;
    else if (fit.tier === 'flex') flexCnt++;
    gravSum += p.grav3;
    if (p.grav3 < 0.30) nonShooters++;
    if (p.ply > plyMax) plyMax = p.ply;
    if (p.rimDef > rimMax) rimMax = p.rimDef;
    if (!p.isPureC && p.perimDef >= 1.0) switchCnt++;
    obdSum += p.usageWt;
  }

  const avgGrav = gravSum / Math.max(1, onCourt.length);
  const baseEv = side === 'A' ? g.baseFitA : g.baseFitB;
  const fitShare = g.fitWeight / 0.28; // scales fit influence proportionally to user's Fit Weight slider!

  // Offensive spacing & chemistry boost/penalty to team FG% (era-balanced so 90s legends vs 2010s 3PT teams stay competitive!)
  let offFgMod = (avgGrav - 0.42) * 0.028 * rs.spaceWeight * fitShare;
  if (nonShooters >= 3) offFgMod -= (nonShooters - 2) * 0.014 * rs.spaceWeight * fitShare;
  if (hardOopCnt > 0) offFgMod -= hardOopCnt * 0.034 * fitShare;
  if (flexCnt > 0) offFgMod -= flexCnt * 0.005;
  // Teammate chemistry lift
  offFgMod += ((baseEv?.teammateBonus || 0) * 0.0020) * fitShare;
  // Usage clash drag when 5 ultra-high usage ball-stoppers share the court
  if (obdSum > 7.6) offFgMod -= (obdSum - 7.6) * 0.008 * rs.usageTaxMult * fitShare;
  // Coaching system synergy with personnel
  if (coach.offense === 'pace_space' && avgGrav >= 0.56) offFgMod += 0.014;
  if (coach.offense === 'pace_space' && nonShooters >= 2) offFgMod -= 0.016;
  if (coach.offense === 'paint_post' && onCourt.some((p) => p.isBig && p.scr >= 1.6)) offFgMod += 0.015 * rs.rimWeight;
  if (coach.offense === 'pnr_heavy' && plyMax >= 1.6 && onCourt.some((p) => p.isBig)) offFgMod += 0.014;

  // Team defensive architecture rating (rewards historic lockdown units like '96 Bulls / '04 Pistons!)
  const avgTeamDef = onCourt.reduce((s, p) => s + p.def, 0) / Math.max(1, onCourt.length);
  let defMod = clamp((avgTeamDef - 0.65) * 0.016, -0.028, 0.036);
  if (coach.defense === 'switch_all') {
    defMod += switchCnt >= 3 ? +0.015 : -0.014;
  } else if (coach.defense === 'drop') {
    defMod += rimMax >= 1.8 ? +0.015 * rs.rimWeight : -0.012;
  }
  if (hardOopCnt > 0) defMod -= hardOopCnt * 0.030 * fitShare;

  return {
    offSys,
    defSys,
    avgGrav,
    plyMax,
    rimMax,
    hardOopCnt,
    offFgMod: clamp(offFgMod, -0.085, 0.055),
    defMod: clamp(defMod, -0.075, 0.058),
    tovPenalty: (plyMax < 0.8 ? 0.022 : 0) + hardOopCnt * 0.014,
  };
}

/* ===================================================
   AUTO-SUBSTITUTION & MANUAL SUBSTITUTION ENGINE
   =================================================== */
export function makeManualSubstitution(g, side, courtSlotIdx, benchPlayerId, { silent = false, isAuto = false } = {}) {
  const players = getSidePlayers(g, side);
  const outgoing = players.find((p) => p.onCourtSlot === courtSlotIdx);
  const incoming = players.find((p) => p.id === benchPlayerId && p.onCourtSlot < 0 && !p.fouledOut);
  if (!outgoing || !incoming) return false;

  outgoing.onCourtSlot = -1;
  outgoing.manualLockUntilPoss = 0;
  incoming.onCourtSlot = courtSlotIdx;
  if (!isAuto) {
    // Respect human coach manual substitutions for at least 14 possessions (unless fouled out or <32% stamina)
    incoming.manualLockUntilPoss = (g.possCount || 0) + 14;
  }
  if (!silent) {
    const slotLbl = SLOTS_5V5[courtSlotIdx] || '';
    const sideEn = side === 'A' ? g.labelA : g.labelB;
    pushEvent(g, {
      offSide: side,
      type: 'sub',
      subTag: 'SUB',
      isHighlight: false,
      textEn: `SUB (${sideEn}): ${pFull(incoming, false)} checks in at ${slotLbl} for ${pFull(outgoing, false)} (${Math.round(outgoing.stamina)}% STA, ${outgoing.fouls} PF).`,
      textZh: `换人（${sideEn}）：${pFull(incoming, true)} 登场出任 ${slotLbl}，换下 ${pFull(outgoing, true)}（体力 ${Math.round(outgoing.stamina)}%，${outgoing.fouls} 犯）。`,
    });
  }
  return true;
}

function bestBenchCandidateForSlot(benchList, slotIdx) {
  if (!benchList.length) return null;
  const slot = SLOTS_5V5[slotIdx];
  let best = null;
  let bestVal = -Infinity;
  for (const b of benchList) {
    const fit = evaluateSlotPositionFit(b.inst, slot);
    const tierScore = fit.tier === 'natural' ? 28 : fit.tier === 'flex' ? 14 : 0;
    // Penalize positional distance so a SF/PF always fills emergency C ahead of a 6'0" PG!
    const natIdx = pickPrimarySlotIndex(b.player || b.inst);
    const posDistPen = Math.abs(natIdx - slotIdx) * 8;
    const score = tierScore - posDistPen + b.stamina * 0.35 + b.pkScore * 0.25 - b.fouls * 6;
    if (score > bestVal) { bestVal = score; best = b; }
  }
  return best;
}

function runSmartSubstitutions(g, side) {
  const coach = getSideCoach(g, side);
  const rot = getRotCfg(coach.rotation);
  const onCourt = getOnCourt(g, side);
  const bench = getBench(g, side);
  if (!bench.length) return;

  const isClutch = g.quarter >= 4 && g.clockSec <= 330; // Last 5:30 of Q4 or OT -> bring starters back!
  const isFoulTrouble = (p) => {
    if (p.fouls >= 6) return true;
    if (g.quarter === 1 && p.fouls >= 2) return true;
    if (g.quarter === 2 && p.fouls >= 3) return true;
    if (g.quarter === 3 && p.fouls >= 4) return true;
    if (g.quarter === 4 && g.clockSec > 240 && p.fouls >= 5) return true;
    return false;
  };
  const isManuallyLocked = (p) => (p.manualLockUntilPoss || 0) > g.possCount && p.stamina >= 32 && !p.fouledOut;

  // 0. Always replace legally fouled-out players even if Auto-Subs is OFF!
  for (const p of onCourt) {
    if (p.fouledOut) {
      const avail = getBench(g, side);
      const sub = bestBenchCandidateForSlot(avail, p.onCourtSlot);
      if (sub) makeManualSubstitution(g, side, p.onCourtSlot, sub.id, { isAuto: true });
    }
  }
  if (coach.autoSubs === false) return;

  // 1. Force out anyone in foul trouble (unless clutch & < 6 fouls)
  for (const p of getOnCourt(g, side)) {
    if (!isClutch && isFoulTrouble(p)) {
      const avail = getBench(g, side).filter((b) => !isFoulTrouble(b));
      const sub = bestBenchCandidateForSlot(avail.length ? avail : getBench(g, side), p.onCourtSlot);
      if (sub) {
        makeManualSubstitution(g, side, p.onCourtSlot, sub.id, { isAuto: true });
      }
    }
  }

  // 2. Clutch closing lineup: restore EVERY non-fouled-out rested starter to their home slot!
  // Handles displaced starters (e.g., Kawhi covering C while Hakeem rested -> Kawhi returns to SF, Hakeem to C).
  if (isClutch) {
    const restingStarters = getBench(g, side).filter((b) => b.isStarter && !b.fouledOut && b.stamina >= 38);
    for (const st of restingStarters) {
      const curInSlot = getOnCourt(g, side).find((p) => p.onCourtSlot === st.homeSlotIdx);
      if (!curInSlot || curInSlot.id === st.id) continue;
      if (isManuallyLocked(curInSlot)) continue;
      // If another starter was temporarily covering st.homeSlotIdx, relocate them back to their own home slot first!
      if (curInSlot.isStarter && curInSlot.homeSlotIdx >= 0 && curInSlot.homeSlotIdx !== st.homeSlotIdx) {
        const atOtherHome = getOnCourt(g, side).find((p) => p.onCourtSlot === curInSlot.homeSlotIdx);
        if (atOtherHome && !atOtherHome.isStarter && !isManuallyLocked(atOtherHome)) {
          atOtherHome.onCourtSlot = -1;
          curInSlot.onCourtSlot = curInSlot.homeSlotIdx;
          st.onCourtSlot = st.homeSlotIdx;
          const sideEn = side === 'A' ? g.labelA : g.labelB;
          pushEvent(g, {
            offSide: side,
            type: 'sub',
            subTag: 'SUB',
            textEn: `CLUTCH SUB (${sideEn}): ${pFull(st, false)} returns at ${SLOTS_5V5[st.homeSlotIdx]}; ${pName(curInSlot, false)} shifts back to ${SLOTS_5V5[curInSlot.homeSlotIdx]} for ${pName(atOtherHome, false)}.`,
            textZh: `关键换人（${sideEn}）：${pFull(st, true)} 回归 ${SLOTS_5V5[st.homeSlotIdx]}，${pName(curInSlot, true)} 回到 ${SLOTS_5V5[curInSlot.homeSlotIdx]}，换下 ${pName(atOtherHome, true)}。`,
          });
          continue;
        }
      }
      makeManualSubstitution(g, side, st.homeSlotIdx, st.id, { isAuto: true });
    }
    return;
  }

  // 3. Fatigue-based rotation (rest tired starters; bring rested starters back when fresh, respecting manual locks!)
  for (const p of getOnCourt(g, side)) {
    if (isManuallyLocked(p)) continue;
    if (p.isStarter && p.stamina < rot.restThreshold) {
      const avail = getBench(g, side).filter((b) => !b.isStarter && b.stamina >= p.stamina + 14 && !isFoulTrouble(b));
      const sub = bestBenchCandidateForSlot(avail, p.onCourtSlot);
      if (sub) makeManualSubstitution(g, side, p.onCourtSlot, sub.id, { isAuto: true });
    } else if (!p.isStarter) {
      const homeStarter = getBench(g, side).find((b) => b.isStarter && b.homeSlotIdx === p.onCourtSlot && !isFoulTrouble(b));
      if (homeStarter && (homeStarter.stamina >= rot.returnThreshold || p.stamina < 60)) {
        makeManualSubstitution(g, side, p.onCourtSlot, homeStarter.id, { isAuto: true });
      }
    }
  }
}

/* ===================================================
   COACH TIMEOUT & LIVE TACTICAL ADJUSTMENTS
   =================================================== */
export function callCoachTimeout(g, side, reason = 'manual') {
  if (g.finished) return false;
  const left = side === 'A' ? g.timeoutsA : g.timeoutsB;
  if (left <= 0) return false;
  if (side === 'A') g.timeoutsA -= 1;
  else g.timeoutsB -= 1;

  // Recover stamina burst (+7.5 active, +4 bench) and ice opponent's scoring run!
  for (const p of getSidePlayers(g, 'A')) p.stamina = clamp(p.stamina + (p.onCourtSlot >= 0 ? 7.5 : 4.0), 20, 100);
  for (const p of getSidePlayers(g, 'B')) p.stamina = clamp(p.stamina + (p.onCourtSlot >= 0 ? 7.5 : 4.0), 20, 100);

  const oppSide = side === 'A' ? 'B' : 'A';
  const stoppedRun = g.runSide === oppSide && g.runPts >= 6;
  const runMemo = stoppedRun ? g.runPts : 0;
  if (stoppedRun) { g.runPts = 0; g.runSide = null; }

  const sideLbl = side === 'A' ? g.labelA : g.labelB;
  const rem = side === 'A' ? g.timeoutsA : g.timeoutsB;
  pushEvent(g, {
    offSide: side,
    type: 'timeout',
    subTag: 'TIMEOUT',
    isHighlight: true,
    textEn: stoppedRun
      ? `TIMEOUT (${sideLbl}, ${rem} left): Coach freezes a ${runMemo}–0 run and regroups (+Stamina boost)!`
      : `TIMEOUT (${sideLbl}, ${rem} left): Coach draws up a fresh set in the huddle (+Stamina boost).`,
    textZh: stoppedRun
      ? `暂停（${sideLbl}，剩 ${rem} 次）：教练果断叫停打断对手 ${runMemo}–0 攻击波，全员回复体力并布置新战术！`
      : `暂停（${sideLbl}，剩 ${rem} 次）：教练召集暂停布置全新战术（全员回复体力）。`,
  });
  return true;
}

export function applyCoachPlanUpdate(g, side, nextPlan, { announce = true } = {}) {
  const cur = getSideCoach(g, side);
  const changed = [];
  if (nextPlan.offense && nextPlan.offense !== cur.offense) {
    cur.offense = nextPlan.offense;
    const o = getOffSys(cur.offense);
    changed.push(L(`Offense → ${o.en}`, `进攻 → ${o.zh}`));
  }
  if (nextPlan.defense && nextPlan.defense !== cur.defense) {
    cur.defense = nextPlan.defense;
    const d = getDefSys(cur.defense);
    changed.push(L(`Defense → ${d.en}`, `防守 → ${d.zh}`));
  }
  if (nextPlan.pace && nextPlan.pace !== cur.pace) {
    cur.pace = nextPlan.pace;
    const pc = getPaceCfg(cur.pace);
    changed.push(L(`Pace → ${pc.en}`, `节奏 → ${pc.zh}`));
  }
  if (nextPlan.rotation && nextPlan.rotation !== cur.rotation) {
    cur.rotation = nextPlan.rotation;
    const rt = getRotCfg(cur.rotation);
    changed.push(L(`Rotation → ${rt.en}`, `轮换 → ${rt.zh}`));
  }
  if (nextPlan.focusTargetId !== undefined && nextPlan.focusTargetId !== cur.focusTargetId) {
    cur.focusTargetId = nextPlan.focusTargetId;
    const oppPlayers = getSidePlayers(g, side === 'A' ? 'B' : 'A');
    const tgt = oppPlayers.find((p) => p.id === cur.focusTargetId);
    changed.push(tgt ? L(`Focus → ${pName(tgt, false)}`, `重点盯防 → ${pName(tgt, true)}`) : L('Focus → Auto', '盯防 → 自动'));
  }
  if (typeof nextPlan.autoSubs === 'boolean' && nextPlan.autoSubs !== (cur.autoSubs !== false)) {
    cur.autoSubs = nextPlan.autoSubs;
    changed.push(cur.autoSubs ? L('Auto-Subs → ON', '自动换人 → 开启') : L('Auto-Subs → MANUAL', '自动换人 → 纯手动'));
  }

  if (announce && changed.length && g.possCount > 0 && !g.finished) {
    const sideLbl = side === 'A' ? g.labelA : g.labelB;
    pushEvent(g, {
      offSide: side,
      type: 'coach',
      subTag: 'COACH',
      isHighlight: true,
      textEn: `COACH ADJUSTMENT (${sideLbl}): ${changed.join(' · ')}.`,
      textZh: `教练临场变阵（${sideLbl}）：${changed.join(' · ')}。`,
    });
  }
}

/* ===================================================
   FREE THROW & REBOUND RESOLUTION HELPERS
   =================================================== */
function resolveRebound(g, offSide, defSide, { isLongShot = false, shooter = null } = {}) {
  const rng = () => nextRand(g);
  const offCourt = getOnCourt(g, offSide);
  const defCourt = getOnCourt(g, defSide);
  const defCoach = getSideCoach(g, defSide);
  const offCoach = getSideCoach(g, offSide);
  const defSys = getDefSys(defCoach.defense);
  const offPace = getPaceCfg(offCoach.pace);

  const offRebTot = offCourt.reduce((s, p) => s + p.rebWt * (0.75 + p.stamina / 400), 0);
  const defRebTot = defCourt.reduce((s, p) => s + p.rebWt * (0.75 + p.stamina / 400), 0) * defSys.drebMult;
  let orebProb = clamp(0.245 * (offRebTot / Math.max(1.0, defRebTot)) * (isLongShot ? 0.92 : 1.08), 0.12, 0.38);
  if (offCoach.offense === 'paint_post') orebProb *= 1.15;
  if (offCoach.pace === 'fast') orebProb *= 0.88;

  const isOreb = rng() < orebProb;
  if (isOreb) {
    const rebber = pickWeighted(offCourt, (p) => p.rebWt * (p.id === shooter?.id ? 0.65 : 1.0) * (isLongShot ? (p.isBig ? 0.9 : 1.15) : (p.isBig ? 1.35 : 0.75)), rng);
    rebber.stats.reb += 1;
    rebber.stats.oreb += 1;
    return { isOreb: true, rebounder: rebber, fastbreakNext: false };
  }
  const rebber = pickWeighted(defCourt, (p) => p.rebWt * (isLongShot ? (p.isBig ? 1.05 : 1.0) : (p.isBig ? 1.35 : 0.75)), rng);
  rebber.stats.reb += 1;
  rebber.stats.dreb += 1;
  const fbChance = clamp(0.14 * offPace.fastbreakMult * (isLongShot ? 1.25 : 0.9), 0.06, 0.30);
  return { isOreb: false, rebounder: rebber, fastbreakNext: rng() < fbChance };
}

function shootFreeThrows(g, side, shooter, count, { isAndOne = false, fouler = null } = {}) {
  const rng = () => nextRand(g);
  const fatiguePen = shooter.stamina < 60 ? (60 - shooter.stamina) * 0.0014 : 0;
  const clutchMod = (g.quarter >= 4 && g.clockSec <= 120 && Math.abs(g.scoreA - g.scoreB) <= 6)
    ? clamp(shooter.poElev * 0.015, -0.02, 0.025) : 0;
  const ftProb = clamp(shooter.ftPct - fatiguePen + clutchMod, 0.42, 0.95);

  let made = 0;
  let lastMade = true;
  for (let i = 0; i < count; i++) {
    shooter.stats.fta += 1;
    if (rng() < ftProb) {
      shooter.stats.ftm += 1;
      shooter.stats.pts += 1;
      made += 1;
      lastMade = true;
    } else {
      lastMade = false;
    }
  }
  if (made > 0) addScore(g, side, made, { isSecondChance: Boolean(g._isSecondChancePoss), scorer: shooter });

  const enNm = pName(shooter, false);
  const zhNm = pName(shooter, true);
  if (isAndOne) {
    pushEvent(g, {
      offSide: side,
      type: 'ft',
      subTag: made ? 'AND-1 ✓' : 'FT MISS',
      deltaA: side === 'A' ? made : 0,
      deltaB: side === 'B' ? made : 0,
      shooterId: shooter.id,
      isHighlight: made > 0,
      textEn: made
        ? `${enNm} sinks the bonus free throw to complete the 3-point play! (${g.scoreA}–${g.scoreB})`
        : `${enNm} misses the bonus free throw off the back iron.`,
      textZh: made
        ? `${zhNm} 加罚稳稳命中，打成精彩 2+1！（${g.scoreA}–${g.scoreB}）`
        : `${zhNm} 加罚偏出未能完成打三分。`,
    });
  } else {
    const fNoteEn = fouler ? ` (drawn on ${pName(fouler, false)}, PF #${fouler.fouls})` : '';
    const fNoteZh = fouler ? `（造 ${pName(fouler, true)} 第 ${fouler.fouls} 犯）` : '';
    pushEvent(g, {
      offSide: side,
      type: 'ft',
      subTag: `FT ${made}/${count}`,
      deltaA: side === 'A' ? made : 0,
      deltaB: side === 'B' ? made : 0,
      shooterId: shooter.id,
      defenderId: fouler?.id || null,
      isHighlight: g.quarter >= 4 && g.clockSec <= 120,
      textEn: `${enNm} goes ${made}/${count} at the charity stripe${fNoteEn}. (${g.scoreA}–${g.scoreB})`,
      textZh: `${zhNm} 站上罚球线 ${count} 罚 ${made} 中${fNoteZh}。（${g.scoreA}–${g.scoreB}）`,
    });
  }
  return { made, lastMade };
}

function recordFoul(g, defSide, fouler) {
  fouler.fouls += 1;
  fouler.stats.pf += 1;
  if (defSide === 'A') g.teamFoulsA += 1;
  else g.teamFoulsB += 1;

  if (fouler.fouls >= 6) {
    fouler.fouledOut = true;
    const slotIdx = fouler.onCourtSlot;
    const avail = getBench(g, defSide);
    const sub = bestBenchCandidateForSlot(avail, slotIdx);
    const sideLbl = defSide === 'A' ? g.labelA : g.labelB;
    pushEvent(g, {
      offSide: defSide,
      type: 'foul_out',
      subTag: '6 PF OUT',
      isHighlight: true,
      defenderId: fouler.id,
      textEn: `FOULED OUT! ${pFull(fouler, false)} picks up his 6th personal foul and heads to the bench for good!`,
      textZh: `六犯毕业！${pFull(fouler, true)} 领到个人第 6 次犯规，正式被罚离场！`,
    });
    if (sub && slotIdx >= 0) {
      fouler.onCourtSlot = -1;
      sub.onCourtSlot = slotIdx;
      pushEvent(g, {
        offSide: defSide,
        type: 'sub',
        subTag: 'SUB',
        textEn: `SUB (${sideLbl}): ${pFull(sub, false)} enters at ${SLOTS_5V5[slotIdx]} for fouled-out ${pName(fouler, false)}.`,
        textZh: `被迫换人（${sideLbl}）：${pFull(sub, true)} 替补登场顶替六犯离场的 ${pName(fouler, true)}。`,
      });
    }
  }
}

/* ===================================================
   SINGLE-POSSESSION STEPPER (HEART OF THE ENGINE)
   =================================================== */
export function stepNextPossession(g, overrides = null) {
  if (g.finished) return null;
  const rng = () => nextRand(g);

  // Check if quarter has ended
  if (g.clockSec <= 0) {
    return advanceQuarterOrFinish(g);
  }

  const offSide = g.possession;
  const defSide = offSide === 'A' ? 'B' : 'A';
  const activeOffCall = offSide === 'A' ? g.queuedPlayA : g.queuedPlayB;
  const activeDefCall = defSide === 'A' ? g.queuedPlayA : g.queuedPlayB;
  if (activeOffCall && activeOffCall !== 'lockdown') {
    if (offSide === 'A') g.queuedPlayA = null;
    else g.queuedPlayB = null;
  }
  if (activeDefCall === 'lockdown') {
    if (defSide === 'A') g.queuedPlayA = null;
    else g.queuedPlayB = null;
  }
  const shotTiming = overrides?.shotTiming || null; // 'green' | 'good' | 'late' | null
  const defContest = overrides?.defContest || null; // 'swat' | 'tight' | null
  const offCoach = getSideCoach(g, offSide);
  const defCoach = getSideCoach(g, defSide);
  const offCourt = getOnCourt(g, offSide);
  const defCourt = getOnCourt(g, defSide);
  const offMod = computeLiveUnitModifiers(g, offSide);
  const defMod = computeLiveUnitModifiers(g, defSide);
  const rs = getRuleset(g.ruleset);
  const paceCfg = getPaceCfg(offCoach.pace);

  g.possCount += 1;

  // Smart AI Coach automatic anti-run timeout check (ONLY fires on g.aiSide — never overrides Human Player B in Hot-Seat!)
  if (g.aiSide) {
    const oppOfAi = g.aiSide === 'A' ? 'B' : 'A';
    const aiTimeouts = g.aiSide === 'A' ? g.timeoutsA : g.timeoutsB;
    const lastAiTo = g.aiSide === 'A' ? g.lastRunTimeoutA : g.lastRunTimeoutB;
    if (g.runSide === oppOfAi && g.runPts >= 10 && aiTimeouts > 0 && (g.possCount - lastAiTo) >= 12 && g.clockSec > 25) {
      if (g.aiSide === 'A') g.lastRunTimeoutA = g.possCount;
      else g.lastRunTimeoutB = g.possCount;
      callCoachTimeout(g, g.aiSide, 'auto_run');
    }
  }

  // Periodic substitution check every 4 possessions (and immediately if anyone is exhausted)
  g._subCheckCounter += 1;
  if (g._subCheckCounter % 4 === 0) {
    runSmartSubstitutions(g, 'A');
    runSmartSubstitutions(g, 'B');
  }

  // Late-game intentional foul logic (Q4/OT <= 38s, defense trailing by 1..5 pts!)
  const defScore = defSide === 'A' ? g.scoreA : g.scoreB;
  const offScore = offSide === 'A' ? g.scoreA : g.scoreB;
  const marginOff = offScore - defScore;
  const isClutch = g.quarter >= 4 && g.clockSec <= 120 && Math.abs(marginOff) <= 8;

  // Calculate possession duration in seconds
  const isFastbreak = g._lastFastbreak && rng() < 0.72;
  g._lastFastbreak = false;

  let elapsed;
  if (g.quarter >= 4 && g.clockSec <= 38 && marginOff >= 1 && marginOff <= 5 && g.clockSec > 4) {
    // Intentional foul to stop clock!
    elapsed = Math.min(g.clockSec, 2 + Math.floor(rng() * 3));
    advanceClockAndFatigue(g, elapsed, offMod, defMod);
    const victim = pickWeighted(offCourt, (p) => p.playWt, rng);
    const fouler = pickWeighted(defCourt, (p) => (p.fouls < 5 ? 1.5 : 0.3), rng);
    recordFoul(g, defSide, fouler);
    pushEvent(g, {
      offSide,
      type: 'foul',
      subTag: 'INT FOUL',
      isHighlight: true,
      shooterId: victim.id,
      defenderId: fouler.id,
      textEn: `INTENTIONAL FOUL! ${pName(fouler, false)} wraps up ${pName(victim, false)} to stop the clock with ${fmtClock(g.clockSec)} left.`,
      textZh: `战术犯规！${pName(fouler, true)} 迅速拉住 ${pName(victim, true)} 停表，比赛仅剩 ${fmtClock(g.clockSec)}！`,
    });
    const ftRes = shootFreeThrows(g, offSide, victim, 2, { fouler });
    if (!ftRes.lastMade) {
      const reb = resolveRebound(g, offSide, defSide, { isLongShot: false, shooter: victim });
      g._isSecondChancePoss = reb.isOreb;
      g.possession = reb.isOreb ? offSide : defSide;
    } else {
      g._isSecondChancePoss = false;
      g.possession = defSide;
    }
    recordTimelinePoint(g);
    if (g.clockSec <= 0) advanceQuarterOrFinish(g);
    return g.events[g.events.length - 1];
  }

  if (isFastbreak) {
    elapsed = 4 + Math.floor(rng() * 4);
  } else {
    const baseSec = 15.2 + (rs.id === 'physical90s' ? 1.5 : rs.id === 'pace2020s' ? -1.4 : 0) + paceCfg.secOffset + offMod.offSys.paceMod;
    elapsed = clamp(Math.round(baseSec + (rng() - 0.5) * 9), 7, 23);
  }
  if (g.clockSec <= 24) elapsed = g.clockSec; // Hold for last shot of quarter!
  elapsed = Math.min(g.clockSec, elapsed);
  advanceClockAndFatigue(g, elapsed, offMod, defMod);

  // Identify Defense Focus Target (for Blitz / Trap Star or matchup denial)
  const sortedOffStars = offCourt.slice().sort((a, b) => b.usageWt - a.usageWt);
  let targetStar = null;
  if (defCoach.focusTargetId && defCoach.focusTargetId !== 'auto') {
    targetStar = offCourt.find((p) => p.id === defCoach.focusTargetId) || null;
  }
  if (!targetStar && defCoach.defense === 'blitz') {
    targetStar = sortedOffStars[0];
  }

  // Choose Play Type (Transition vs Interactive Play Card vs Half-court tactical call)
  let playType;
  if (activeOffCall === 'iso_alpha') {
    playType = 'iso';
  } else if (activeOffCall === 'pnr_lob') {
    playType = 'pnr';
  } else if (activeOffCall === 'three_flare') {
    playType = 'motion';
  } else if (isFastbreak) {
    playType = 'transition';
  } else {
    const pw = offMod.offSys.playWeights;
    const keys = ['pnr', 'motion', 'iso', 'post'];
    // Adapt weights slightly if roster lacks post bigs or has clutch closing star
    const adj = { ...pw };
    if (isClutch) adj.iso += 0.16;
    if (!offCourt.some((p) => p.isBig && p.scr >= 0.8)) adj.post *= 0.45;
    playType = pickWeighted(keys, (k) => adj[k], rng);
  }

  // Choose Primary Ball Handler & Shooter based on Play Type + Coaching Focus + Interactive Play Card
  const handler = pickWeighted(offCourt, (p) => p.playWt * (p.onCourtSlot <= 1 ? 1.35 : 0.85), rng);
  const forcedShooter = overrides?.shooterId ? offCourt.find((p) => p.id === overrides.shooterId) : null;
  const shooter = forcedShooter || pickWeighted(offCourt, (p) => {
    let w = p.usageWt * (0.78 + p.stamina / 380);
    if (p.hotStreak >= 2) w *= 1.16;
    if (p.hotStreak <= -2) w *= 0.88;
    if (isClutch && p.id === sortedOffStars[0]?.id) w *= 1.18;
    if (activeOffCall === 'iso_alpha' && p.id === sortedOffStars[0]?.id) w *= 2.8;
    if (activeOffCall === 'three_flare') w *= (0.4 + p.grav3 * 2.6);
    if (activeOffCall === 'pnr_lob' && p.isBig) w *= 2.2;
    if (playType === 'post') w *= p.isBig ? 1.95 : 0.45;
    else if (playType === 'iso') w *= p.id === sortedOffStars[0]?.id ? 1.32 : p.id === sortedOffStars[1]?.id ? 1.18 : 0.72;
    else if (playType === 'motion') w *= (0.75 + p.grav3 * 0.95);
    else if (playType === 'transition') w *= (p.isPureC ? 0.55 : 1.20);
    // Blitzing the target star forces them to pass out more often -> teammates get open shots!
    if (targetStar && p.id === targetStar.id && defCoach.defense === 'blitz') w *= 0.64;
    if (targetStar && p.id !== targetStar.id && defCoach.defense === 'blitz') w *= 1.24;
    return w;
  }, rng);

  // Identify Primary Defender (matching slot, or switched / rim-help defender!)
  const slotMatchDef = defCourt.find((d) => d.onCourtSlot === shooter.onCourtSlot) || defCourt[0];
  const bestRimProtector = defCourt.slice().sort((a, b) => b.rimDef - a.rimDef)[0] || slotMatchDef;
  const bestPerimDefender = defCourt.slice().sort((a, b) => b.perimDef - a.perimDef)[0] || slotMatchDef;
  let primaryDef = slotMatchDef;
  if (defCoach.defense === 'switch_all' && rng() < 0.35) {
    primaryDef = defCourt[Math.floor(rng() * defCourt.length)];
  } else if (targetStar && shooter.id === targetStar.id && rng() < 0.55) {
    primaryDef = shooter.isBig ? bestRimProtector : bestPerimDefender;
  }

  // 1. CHECK FOR TURNOVER / LIVE-BALL STEAL (skipped when player manually launches a timed Shot Meter release!)
  const blitzTargetBoost = (targetStar && shooter.id === targetStar.id && defCoach.defense === 'blitz') ? 1.38 : 1.0;
  const lockdownTovBoost = activeDefCall === 'lockdown' ? 1.48 : 1.0;
  const fatigueTov = shooter.stamina < 60 ? (60 - shooter.stamina) * 0.0012 : 0;
  const tovProb = shotTiming ? 0 : clamp(
    (shooter.tovBase + offMod.tovPenalty + fatigueTov) * offMod.offSys.tovMult * defMod.defSys.stealMult * blitzTargetBoost * lockdownTovBoost * (isFastbreak ? 0.85 : 1.0),
    0.055,
    0.29
  );

  if (rng() < tovProb) {
    const culprit = rng() < 0.68 ? shooter : handler;
    culprit.stats.tov += 1;
    culprit.hotStreak = Math.min(0, culprit.hotStreak);
    const isSteal = rng() < (0.58 * defMod.defSys.stealMult);
    if (isSteal) {
      const stealer = pickWeighted(defCourt, (d) => Math.max(0.25, 1.0 + d.perimDef * 0.38) * (d.id === primaryDef.id ? 1.45 : 1.0), rng);
      stealer.stats.stl += 1;
      g._lastFastbreak = true;
      const isBlitzCall = targetStar && culprit.id === targetStar.id && defCoach.defense === 'blitz';
      const enT = isBlitzCall
        ? `BLITZ TRAP! ${pName(stealer, false)} jumps the double-team on ${pName(culprit, false)} and rips it away for a STEAL!`
        : pickTemplate([
            `STEAL! ${pName(stealer, false)} reads the passing lane and picks ${pName(culprit, false)}'s pocket!`,
            `ACTIVE HANDS! ${pName(stealer, false)} strips ${pName(culprit, false)} clean at the top of the key!`,
            `TURNOVER! ${pName(stealer, false)} pokes the ball loose from ${pName(culprit, false)} — transition opportunity!`,
          ], rng);
      const zhT = isBlitzCall
        ? `包夹立功！${pName(stealer, true)} 强势双人夹击 ${pName(culprit, true)}，直接抢断打出转换机会！`
        : pickTemplate([
            `抢断！${pName(stealer, true)} 精准预判传球路线，直接生断 ${pName(culprit, true)}！`,
            `死亡缠绕！${pName(stealer, true)} 弧顶一记精准切球，直接掏掉 ${pName(culprit, true)} 手中皮球！`,
            `失误被断！${pName(stealer, true)} 眼疾手快抢断 ${pName(culprit, true)}，准备推反击！`,
          ], rng);
      pushEvent(g, {
        offSide,
        type: 'steal',
        subTag: 'STL',
        playType,
        isFastbreak,
        isClutch,
        isHighlight: true,
        shooterId: culprit.id,
        defenderId: stealer.id,
        textEn: enT,
        textZh: zhT,
      });
    } else {
      pushEvent(g, {
        offSide,
        type: 'tov',
        subTag: 'TOV',
        shooterId: culprit.id,
        defenderId: primaryDef.id,
        textEn: pickTemplate([
          `Turnover by ${pName(culprit, false)} — forced into a tough pass under pressure from ${pName(primaryDef, false)}.`,
          `${pName(culprit, false)} loses the handle driving into traffic; ball goes out of bounds.`,
          `Offensive foul / traveling violation called on ${pName(culprit, false)}.`,
        ], rng),
        textZh: pickTemplate([
          `${pName(culprit, true)} 在 ${pName(primaryDef, true)} 紧逼下传球失误，球权易主。`,
          `${pName(culprit, true)} 强突人缝运球脱手出界，浪费一次进攻机会。`,
          `裁判哨响！${pName(culprit, true)} 走步/进攻犯规违例。`,
        ], rng),
      });
    }
    g._isSecondChancePoss = false;
    g.possession = defSide;
    recordTimelinePoint(g);
    if (g.clockSec <= 0) advanceQuarterOrFinish(g);
    return g.events[g.events.length - 1];
  }

  // 2. DETERMINE SHOT ZONE (Rim / Midrange / 3PT)
  let w3 = shooter.p3 * offMod.offSys.threeRateMult;
  let wRim = shooter.pRim;
  let wMid = shooter.pMid;
  if (playType === 'post') { wRim *= 1.55; wMid *= 1.25; w3 *= 0.22; }
  else if (playType === 'transition') { wRim *= 1.65; w3 *= 1.05; wMid *= 0.45; }
  else if (playType === 'pnr') { wRim *= 1.20; w3 *= 1.15; }
  else if (playType === 'motion') { w3 *= 1.32; }
  if (defCoach.defense === 'drop') { wRim *= 0.78; w3 *= 1.25; wMid *= 1.15; }
  else if (defCoach.defense === 'switch_all') { w3 *= 0.84; wMid *= 1.18; }
  // Elite perimeter defense trims clean 3PA volume and forces tougher midrange looks rather than tanking 3P% to 16%!
  if (defMod.defMod > 0.015 && w3 > 0) {
    const trim = clamp(1 - defMod.defMod * 2.2, 0.84, 1.0);
    wMid += w3 * (1 - trim);
    w3 *= trim;
  }
  if (shooter.yr < 1980 && g.ruleset !== 'pace2020s') w3 = 0;

  const zone = overrides?.zone
    ? overrides.zone
    : activeOffCall === 'three_flare' && w3 > 0
      ? 'three'
      : activeOffCall === 'pnr_lob'
        ? 'rim'
        : pickWeighted(['rim', 'mid', 'three'], (z) => (z === 'rim' ? wRim : z === 'mid' ? wMid : w3), rng);

  // 3. CHECK NON-SHOOTING BONUS FOUL OR SHOOTING FOUL
  const teamFoulsDef = defSide === 'A' ? g.teamFoulsA : g.teamFoulsB;
  const zoneFoulMult = zone === 'rim' ? 1.48 : zone === 'mid' ? 0.85 : 0.24;
  const shootingFoulProb = clamp(
    shooter.ftr * zoneFoulMult * offMod.offSys.foulDrawMult * defMod.defSys.foulMult * (rs.id === 'physical90s' ? 1.08 : 1.0),
    0.02,
    0.28
  );
  const foulAvoidWt = (d) => (d.fouls >= 5 ? 0.28 : d.fouls === 4 ? 0.55 : 1.0);

  // Check pre-shot / bonus non-shooting foul (~4.4% chance for realistic ~16-20 team PF & rare foul-outs!)
  if (rng() < 0.044 * defMod.defSys.foulMult) {
    const fouler = pickWeighted(defCourt, (d) => (d.id === primaryDef.id ? 1.55 : 0.82) * foulAvoidWt(d), rng);
    recordFoul(g, defSide, fouler);
    if (teamFoulsDef >= 4) { // 5th+ foul = BONUS!
      const ftRes = shootFreeThrows(g, offSide, shooter, 2, { fouler });
      if (!ftRes.lastMade) {
        const reb = resolveRebound(g, offSide, defSide, { isLongShot: false, shooter });
        g._isSecondChancePoss = reb.isOreb;
        g.possession = reb.isOreb ? offSide : defSide;
      } else {
        g._isSecondChancePoss = false;
        g.possession = defSide;
      }
      recordTimelinePoint(g);
      if (g.clockSec <= 0) advanceQuarterOrFinish(g);
      return g.events[g.events.length - 1];
    }
    pushEvent(g, {
      offSide,
      type: 'foul',
      subTag: `PF #${fouler.fouls}`,
      defenderId: fouler.id,
      shooterId: shooter.id,
      textEn: `Personal foul on ${pName(fouler, false)} (#${fouler.fouls}) checking ${pName(shooter, false)} off the ball. Side out.`,
      textZh: `犯规哨响！${pName(fouler, true)} 拉拽防守 ${pName(shooter, true)}（个人第 ${fouler.fouls} 犯），边线发球。`,
    });
    // Retain possession after non-bonus foul!
    if (g.clockSec <= 0) advanceQuarterOrFinish(g);
    return g.events[g.events.length - 1];
  }

  // 4. COMPUTE SHOT MAKE PROBABILITY & BLOCK CHANCE
  const baseFg = zone === 'rim' ? shooter.fgRim : zone === 'mid' ? shooter.fgMid : shooter.fg3pt;
  // Defender contest impact (3PT scaled by 0.42x so elite defenses trim 3PA volume instead of slamming Curry to 16%!)
  const rimHelpFactor = zone === 'rim' ? (bestRimProtector.rimDef * 0.015) : 0;
  const primDefImpact = zone === 'rim'
    ? (primaryDef.rimDef * 0.015 + defMod.defSys.rimContest)
    : zone === 'three'
      ? (primaryDef.perimDef * 0.014 + defMod.defSys.threeContest) * 0.55
      : (primaryDef.perimDef * 0.015);
  const teamDefImpact = zone === 'three' ? defMod.defMod * 0.55 : defMod.defMod;

  // Blitzing star: target gets smothered (-6.8% FG on 2s, -4.4% on 3s), open teammates get +4.4% cleaner looks!
  let blitzFgAdj = 0;
  if (targetStar && defCoach.defense === 'blitz') {
    blitzFgAdj = shooter.id === targetStar.id ? (zone === 'three' ? -0.044 : -0.068) : +0.044;
  } else if (targetStar && shooter.id === targetStar.id) {
    // Non-blitz focus denial still trims target efficiency slightly
    blitzFgAdj = zone === 'three' ? -0.014 : -0.022;
  }

  // Stamina fatigue penalty + hot/cold micro-momentum + clutch playoff poise
  const fatiguePen = shooter.stamina < 65 ? ((65 - shooter.stamina) / 65) * (zone === 'three' ? 0.048 : 0.068) : 0;
  const defFatigueBonus = primaryDef.stamina < 62 ? ((62 - primaryDef.stamina) / 62) * 0.032 : 0;
  const streakMod = clamp(shooter.hotStreak * 0.012, -0.032, 0.036);
  const clutchMod = isClutch ? clamp(shooter.poElev * 0.020, -0.025, 0.038) : 0;
  const fastbreakBonus = isFastbreak && zone === 'rim' ? 0.085 : isFastbreak ? 0.030 : 0;

  const playCallBonus = activeOffCall === 'three_flare' || activeOffCall === 'pnr_lob' || activeOffCall === 'iso_alpha' ? 0.045 : 0;
  const lockdownPen = activeDefCall === 'lockdown' ? -0.075 : 0;
  const timingAdj = shotTiming === 'green' ? 0.28 : shotTiming === 'good' ? 0.04 : shotTiming === 'late' ? -0.15 : 0;
  const contestAdj = defContest === 'swat' ? -0.14 : defContest === 'tight' ? -0.06 : 0;

  const makeProb = clamp(
    baseFg + offMod.offFgMod - teamDefImpact - primDefImpact - rimHelpFactor + blitzFgAdj - fatiguePen + defFatigueBonus + streakMod + clutchMod + fastbreakBonus + playCallBonus + lockdownPen + timingAdj + contestAdj,
    shotTiming === 'green' ? 0.84 : (zone === 'three' ? 0.20 : 0.22),
    shotTiming === 'green' ? 0.97 : (zone === 'rim' ? 0.84 : zone === 'mid' ? 0.68 : 0.56)
  );

  // Check if shooting foul occurred!
  const isShootingFoul = rng() < shootingFoulProb;
  const fouler = pickWeighted(
    defCourt,
    (d) => ((zone === 'rim' && d.id === bestRimProtector.id) ? 1.8 : d.id === primaryDef.id ? 2.1 : 0.35) * foulAvoidWt(d),
    rng
  );

  if (isShootingFoul) {
    recordFoul(g, defSide, fouler);
    // And-1 probability (~26% on rim makes, ~11% mid, ~6% 3PT)
    const andOneChance = makeProb * (zone === 'rim' ? 0.44 : zone === 'mid' ? 0.24 : 0.14);
    if (rng() < andOneChance) {
      const pts = zone === 'three' ? 3 : 2;
      shooter.stats.fga += 1;
      shooter.stats.fgm += 1;
      if (zone === 'three') { shooter.stats.tpa += 1; shooter.stats.tpm += 1; }
      shooter.stats.pts += pts;
      shooter.hotStreak = Math.min(3, Math.max(1, shooter.hotStreak + 1));
      const assister = maybeAssignAssist(offCourt, shooter, handler, playType, offMod.offSys.astMult, rng);
      addScore(g, offSide, pts, { isPaint: zone === 'rim', isFastbreak, isSecondChance: Boolean(g._isSecondChancePoss), scorer: shooter });
      const astEn = assister ? ` (AST: ${pName(assister, false)})` : '';
      const astZh = assister ? `（${pName(assister, true)} 助攻）` : '';
      pushEvent(g, {
        offSide,
        type: 'and1',
        subTag: 'AND-1!',
        zone,
        playType,
        isFastbreak,
        isClutch,
        deltaA: offSide === 'A' ? pts : 0,
        deltaB: offSide === 'B' ? pts : 0,
        shooterId: shooter.id,
        assisterId: assister?.id || null,
        defenderId: fouler.id,
        isHighlight: true,
        textEn: `AND-ONE! ${pName(shooter, false)} finishes through hard contact from ${pName(fouler, false)} (PF #${fouler.fouls})!${astEn}`,
        textZh: `打成 2+1！${pName(shooter, true)} 顶着 ${pName(fouler, true)}（第 ${fouler.fouls} 犯）强硬对抗把球打进还要加罚！${astZh}`,
      });
      const ftRes = shootFreeThrows(g, offSide, shooter, 1, { isAndOne: true, fouler });
      if (!ftRes.lastMade) {
        const reb = resolveRebound(g, offSide, defSide, { isLongShot: false, shooter });
        g._isSecondChancePoss = reb.isOreb;
        g.possession = reb.isOreb ? offSide : defSide;
      } else {
        g._isSecondChancePoss = false;
        g.possession = defSide;
      }
      recordTimelinePoint(g);
      if (g.clockSec <= 0) advanceQuarterOrFinish(g);
      return g.events[g.events.length - 1];
    }

    // Missed while fouled -> 2 or 3 Free Throws (FGA does NOT count per NBA rules!)
    const nFt = zone === 'three' ? 3 : 2;
    const ftRes = shootFreeThrows(g, offSide, shooter, nFt, { fouler });
    if (!ftRes.lastMade) {
      const reb = resolveRebound(g, offSide, defSide, { isLongShot: false, shooter });
      if (reb.isOreb) {
        pushEvent(g, {
          offSide,
          type: 'oreb',
          subTag: 'OREB',
          rebounderId: reb.rebounder.id,
          textEn: `Offensive rebound by ${pName(reb.rebounder, false)} off the missed free throw!`,
          textZh: `${pName(reb.rebounder, true)} 拼下关键前场篮板，进攻继续！`,
        });
        g._isSecondChancePoss = true;
        g.possession = offSide;
      } else {
        g._isSecondChancePoss = false;
        g.possession = defSide;
      }
    } else {
      g._isSecondChancePoss = false;
      g.possession = defSide;
    }
    recordTimelinePoint(g);
    if (g.clockSec <= 0) advanceQuarterOrFinish(g);
    return g.events[g.events.length - 1];
  }

  // 5. CHECK FOR BLOCKED SHOT (BEFORE NORMAL MAKE/MISS)
  const blocker = zone === 'rim' ? (rng() < 0.65 ? bestRimProtector : primaryDef) : primaryDef;
  const blkBase = zone === 'rim' ? 0.082 : zone === 'mid' ? 0.026 : 0.008;
  const blkProb = shotTiming === 'green' ? 0 : clamp(
    blkBase * (1.0 + Math.max(-0.5, blocker.rimDef) * 0.34) * defMod.defSys.blockMult * (activeDefCall === 'lockdown' ? 1.55 : 1.0) * (defContest === 'swat' ? 2.4 : 1.0) * (isFastbreak ? 0.7 : 1.0),
    0.004,
    0.34
  );

  shooter.stats.fga += 1;
  if (zone === 'three') shooter.stats.tpa += 1;

  if (rng() < blkProb) {
    blocker.stats.blk += 1;
    shooter.hotStreak = Math.max(-3, Math.min(0, shooter.hotStreak) - 1);
    const reb = resolveRebound(g, offSide, defSide, { isLongShot: zone !== 'rim', shooter });
    g._lastFastbreak = reb.fastbreakNext;
    pushEvent(g, {
      offSide,
      type: 'block',
      subTag: 'BLK',
      zone,
      playType,
      isFastbreak,
      isClutch,
      isHighlight: true,
      shooterId: shooter.id,
      defenderId: blocker.id,
      rebounderId: reb.rebounder.id,
      textEn: pickTemplate([
        `BLOCKED! ${pName(blocker, false)} meets ${pName(shooter, false)} at the rim and swats it away! Rebound: ${pName(reb.rebounder, false)}.`,
        `REJECTED BY ${pName(blocker, false).toUpperCase()}! Denies ${pName(shooter, false)} cleanly — ${pName(reb.rebounder, false)} secures the loose ball.`,
        `NO FLY ZONE! ${pName(blocker, false)} elevates to erase ${pName(shooter, false)}'s attempt!`,
      ], rng),
      textZh: pickTemplate([
        `遮天蔽日！${pName(blocker, true)} 篮下高高跃起大帽扇飞 ${pName(shooter, true)} 的出手！${pName(reb.rebounder, true)} 拿到篮板。`,
        `血帽拒绝！${pName(blocker, true)} 死死封盖 ${pName(shooter, true)}，${pName(reb.rebounder, true)} 控制住球权！`,
        `禁飞区！${pName(blocker, true)} 协防补位直接帽翻 ${pName(shooter, true)}！`,
      ], rng),
    });
    g._isSecondChancePoss = reb.isOreb;
    g.possession = reb.isOreb ? offSide : defSide;
    recordTimelinePoint(g);
    if (g.clockSec <= 0) advanceQuarterOrFinish(g);
    return g.events[g.events.length - 1];
  }

  // 6. RESOLVE NORMAL SHOT: MADE OR MISSED!
  if (rng() < makeProb) {
    const pts = zone === 'three' ? 3 : 2;
    shooter.stats.fgm += 1;
    if (zone === 'three') shooter.stats.tpm += 1;
    shooter.stats.pts += pts;
    shooter.hotStreak = Math.min(3, Math.max(1, shooter.hotStreak + 1));
    const assister = maybeAssignAssist(offCourt, shooter, handler, playType, offMod.offSys.astMult, rng);
    addScore(g, offSide, pts, { isPaint: zone === 'rim', isFastbreak, isSecondChance: Boolean(g._isSecondChancePoss), scorer: shooter });

    const isDunk = zone === 'rim' && shooter.isDunker && rng() < (activeOffCall === 'pnr_lob' ? 0.82 : isFastbreak ? 0.68 : 0.38);
    const evType = isDunk ? 'dunk' : zone === 'three' ? 'made_3' : 'made_2';
    const subTag = shotTiming === 'green' ? 'GREEN!' : isClutch ? 'CLUTCH' : isDunk ? 'DUNK' : zone === 'three' ? '3PT' : playType === 'post' ? 'POST' : playType === 'pnr' ? 'P&R' : '2PT';
    const isHl = shotTiming === 'green' || isClutch || isDunk || zone === 'three' || isFastbreak || shooter.hotStreak >= 3;
    const narr = buildMadeShotCommentary({
      shooter, assister, primaryDef, zone, playType, isDunk, isFastbreak, isClutch,
      scoreA: g.scoreA, scoreB: g.scoreB, rng,
    });
    const greenPrefixEn = shotTiming === 'green' ? '💚 GREEN RELEASE! ' : '';
    const greenPrefixZh = shotTiming === 'green' ? '💚 完美绿条出手！' : '';
    pushEvent(g, {
      offSide,
      type: evType,
      subTag,
      zone,
      playType,
      isDunk,
      isFastbreak,
      isClutch,
      isGreen: shotTiming === 'green',
      deltaA: offSide === 'A' ? pts : 0,
      deltaB: offSide === 'B' ? pts : 0,
      shooterId: shooter.id,
      assisterId: assister?.id || null,
      defenderId: primaryDef.id,
      isHighlight: isHl,
      textEn: greenPrefixEn + narr.en,
      textZh: greenPrefixZh + narr.zh,
    });
    g._isSecondChancePoss = false;
    g.possession = defSide;
  } else {
    // MISSED SHOT -> REBOUND (possible instant tip-in putback on OREB!)
    shooter.hotStreak = Math.max(-3, Math.min(0, shooter.hotStreak) - 1);
    const reb = resolveRebound(g, offSide, defSide, { isLongShot: zone !== 'rim', shooter });
    g._lastFastbreak = reb.fastbreakNext;

    const zEn = zone === 'three' ? 'three-pointer' : zone === 'rim' ? 'driving layup' : 'mid-range jumper';
    const zZh = zone === 'three' ? '外线三分' : zone === 'rim' ? '强攻篮下' : '中距离跳投';
    const tightDef = primaryDef.perimDef >= 1.4 || (zone === 'rim' && bestRimProtector.rimDef >= 1.6);
    const defCreditEn = tightDef ? ` under tight contest from ${pName(zone === 'rim' ? bestRimProtector : primaryDef, false)}` : '';
    const defCreditZh = tightDef ? `（${pName(zone === 'rim' ? bestRimProtector : primaryDef, true)} 强硬干扰）` : '';

    if (reb.isOreb) {
      // 38% chance of instant putback tip-in attempt when a big grabs OREB!
      const putbackBig = reb.rebounder;
      if (putbackBig.isBig && rng() < 0.38) {
        putbackBig.stats.fga += 1;
        if (rng() < clamp(putbackBig.fgRim - 0.04, 0.44, 0.72)) {
          putbackBig.stats.fgm += 1;
          putbackBig.stats.pts += 2;
          addScore(g, offSide, 2, { isPaint: true, isSecondChance: true, scorer: putbackBig });
          pushEvent(g, {
            offSide,
            type: 'dunk',
            subTag: 'PUTBACK',
            zone: 'rim',
            playType: 'post',
            isDunk: true,
            isClutch,
            deltaA: offSide === 'A' ? 2 : 0,
            deltaB: offSide === 'B' ? 2 : 0,
            shooterId: putbackBig.id,
            rebounderId: putbackBig.id,
            isHighlight: true,
            textEn: `${pName(shooter, false)} misses the ${zEn}${defCreditEn} — ${pName(putbackBig, false)} skies for the offensive board and SLAMS home the putback! (${g.scoreA}–${g.scoreB})`,
            textZh: `${pName(shooter, true)} ${zZh}打铁${defCreditZh} —— ${pName(putbackBig, true)} 冲抢前场板顺势暴力补扣得分！（${g.scoreA}–${g.scoreB}）`,
          });
          g._isSecondChancePoss = false;
          g.possession = defSide;
          recordTimelinePoint(g);
          if (g.clockSec <= 0) advanceQuarterOrFinish(g);
          return g.events[g.events.length - 1];
        }
      }
      pushEvent(g, {
        offSide,
        type: 'oreb',
        subTag: 'OREB',
        zone,
        playType,
        isClutch,
        shooterId: shooter.id,
        defenderId: primaryDef.id,
        rebounderId: reb.rebounder.id,
        isHighlight: isClutch,
        textEn: `${pName(shooter, false)} misses the ${zEn}${defCreditEn}, but ${pName(reb.rebounder, false)} fights for the offensive rebound! Fresh 14s shot clock.`,
        textZh: `${pName(shooter, true)} ${zZh}偏出${defCreditZh}，但 ${pName(reb.rebounder, true)} 强势摘下前场篮板！二次进攻继续。`,
      });
      g._isSecondChancePoss = true;
      g.possession = offSide;
    } else {
      pushEvent(g, {
        offSide,
        type: 'miss',
        subTag: tightDef ? 'STOP' : 'MISS',
        zone,
        playType,
        isClutch,
        shooterId: shooter.id,
        defenderId: primaryDef.id,
        rebounderId: reb.rebounder.id,
        isHighlight: isClutch,
        textEn: `${pName(shooter, false)} misses the ${zEn}${defCreditEn}. Defensive board hauled in by ${pName(reb.rebounder, false)}.`,
        textZh: `${pName(shooter, true)} ${zZh}不中${defCreditZh}，${pName(reb.rebounder, true)} 稳稳收下防守篮板。`,
      });
      g._isSecondChancePoss = false;
      g.possession = defSide;
    }
  }

  recordTimelinePoint(g);
  if (g.clockSec <= 0) advanceQuarterOrFinish(g);
  return g.events[g.events.length - 1];
}

function maybeAssignAssist(offCourt, shooter, handler, playType, astMult, rng) {
  const teammates = offCourt.filter((p) => p.id !== shooter.id);
  if (!teammates.length) return null;
  let astProb = playType === 'iso' ? 0.24 : playType === 'post' ? 0.56 : playType === 'pnr' ? 0.74 : playType === 'motion' ? 0.78 : 0.62;
  astProb = clamp(astProb * astMult, 0.12, 0.88);
  if (rng() > astProb) return null;
  const passer = pickWeighted(teammates, (p) => p.playWt * (p.id === handler.id ? 1.55 : 0.85), rng);
  passer.stats.ast += 1;
  return passer;
}

function buildMadeShotCommentary({ shooter, assister, primaryDef, zone, playType, isDunk, isFastbreak, isClutch, scoreA, scoreB, rng }) {
  const sEn = pName(shooter, false);
  const sZh = pName(shooter, true);
  const dEn = pName(primaryDef, false);
  const dZh = pName(primaryDef, true);
  const aEn = assister ? ` (AST: ${pName(assister, false)})` : '';
  const aZh = assister ? `（${pName(assister, true)} 助攻）` : '';
  const sc = `${scoreA}–${scoreB}`;
  const clEn = isClutch ? 'CLUTCH! ' : '';
  const clZh = isClutch ? '关键球！' : '';

  if (zone === 'three') {
    const en = pickTemplate([
      `${clEn}${sEn} pulls up from deep beyond the arc over ${dEn} — SPLASH!${aEn} (${sc})`,
      `${clEn}${sEn} rises from the wing for THREE — pure nylon!${aEn} (${sc})`,
      `${clEn}${playType === 'pnr' ? `${sEn} snakes off the screen and drills a pull-up 3` : `${sEn} buries the catch-and-shoot triple`}!${aEn} (${sc})`,
    ], rng);
    const zh = pickTemplate([
      `${clZh}${sZh} 迎着 ${dZh} 的扑防外线三分果断出手 —— 一箭穿心！${aZh}（${sc}）`,
      `${clZh}${sZh} 侧翼张手命中冷血三分，球应声入网！${aZh}（${sc}）`,
      `${clZh}${playType === 'pnr' ? `${sZh} 借掩护绕出弧顶干拔三分穿针` : `${sZh} 无球兜出接球三分手起刀落`}！${aZh}（${sc}）`,
    ], rng);
    return { en, zh };
  }
  if (isDunk) {
    const en = pickTemplate([
      `${clEn}${isFastbreak ? 'FASTBREAK SLAM! ' : ''}${sEn} explodes past ${dEn} and THROWS IT DOWN with authority!${aEn} (${sc})`,
      `${clEn}${playType === 'pnr' ? `ALLEY-OOP! ${sEn} rolls to the rim and hammers it home` : `${sEn} attacks the paint for a thunderous two-handed jam`}!${aEn} (${sc})`,
    ], rng);
    const zh = pickTemplate([
      `${clZh}${isFastbreak ? '快攻暴扣！' : ''}${sZh} 一步过掉 ${dZh} 杀入禁区腾空炸筐！${aZh}（${sc}）`,
      `${clZh}${playType === 'pnr' ? `空接暴扣！${sZh} 挡拆顺下接球凌空单手劈扣` : `${sZh} 强杀篮下隔着防线双手势大力沉灌篮`}！${aZh}（${sc}）`,
    ], rng);
    return { en, zh };
  }
  if (zone === 'rim') {
    const en = pickTemplate([
      `${clEn}${sEn} slices past ${dEn} and finishes smoothly off the glass!${aEn} (${sc})`,
      `${clEn}${playType === 'post' ? `${sEn} backs down ${dEn} in the low post for a silky hook shot` : `${sEn} splits the defense for a crafty finger-roll layup`}!${aEn} (${sc})`,
    ], rng);
    const zh = pickTemplate([
      `${clZh}${sZh} 灵巧突破甩开 ${dZh}，高打板挑篮稳稳放进！${aZh}（${sc}）`,
      `${clZh}${playType === 'post' ? `${sZh} 低位背身顶开 ${dZh} 转身小勾手打进` : `${sZh} 杀入禁区欧洲步拉杆上篮得手`}！${aZh}（${sc}）`,
    ], rng);
    return { en, zh };
  }
  // Midrange
  const en = pickTemplate([
    `${clEn}${sEn} creates space on ${dEn} and drains the silky mid-range fadeaway!${aEn} (${sc})`,
    `${clEn}${sEn} stops on a dime at the elbow — pull-up jumper is GOOD!${aEn} (${sc})`,
  ], rng);
  const zh = pickTemplate([
    `${clZh}${sZh} 面对 ${dZh} 贴防后仰中投稳稳命中，美如画！${aZh}（${sc}）`,
    `${clZh}${sZh} 罚球线急停干拔中距离跳投空心入网！${aZh}（${sc}）`,
  ], rng);
  return { en, zh };
}

function advanceClockAndFatigue(g, elapsed, offMod, defMod) {
  g.clockSec = Math.max(0, g.clockSec - elapsed);
  const offSide = g.possession;
  const defSide = offSide === 'A' ? 'B' : 'A';
  const offPace = getPaceCfg(getSideCoach(g, offSide).pace);
  const defPace = getPaceCfg(getSideCoach(g, defSide).pace);

  const drainSide = (side, mult) => {
    for (const p of getSidePlayers(g, side)) {
      if (p.onCourtSlot >= 0) {
        p.secPlayed += elapsed;
        // Calibrated so starters hit ~70% stamina around Q1 4:00 -> natural 35-38m starters & 14-20m bench rotation!
        const load = 0.0445 * elapsed * mult * (0.88 + p.usageWt * 0.12);
        p.stamina = clamp(p.stamina - load, 18, 100);
      } else if (!p.fouledOut) {
        p.stamina = clamp(p.stamina + 0.118 * elapsed, 18, 100);
      }
    }
  };
  drainSide(offSide, offMod.offSys.staminaMult * offPace.staminaMult);
  drainSide(defSide, defMod.defSys.staminaMult * defPace.staminaMult);
}

function recordTimelinePoint(g) {
  if (g.possCount % 3 !== 0 && !g.finished && g.clockSec > 0) return;
  const elapsed = g.quarter <= 4
    ? (g.quarter - 1) * 720 + (720 - g.clockSec)
    : 2880 + (g.quarter - 5) * 300 + (300 - g.clockSec);
  g.timeline.push({
    q: g.quarter,
    clockSec: Math.round(g.clockSec),
    elapsed: Math.round(elapsed),
    scoreA: g.scoreA,
    scoreB: g.scoreB,
    winProbA: Number(estimateLiveWinProbA(g).toFixed(3)),
  });
}

function advanceQuarterOrFinish(g) {
  if (g.finished) return null;
  // End of Q4 or OT with a winner -> GAME OVER!
  if (g.quarter >= 4 && g.scoreA !== g.scoreB) {
    g.finished = true;
    g.winner = g.scoreA > g.scoreB ? 'A' : 'B';
    const mvp = computeGameMvp(g);
    recordTimelinePoint(g);
    return pushEvent(g, {
      offSide: g.winner,
      type: 'game_end',
      subTag: 'FINAL',
      isHighlight: true,
      shooterId: mvp?.id || null,
      textEn: `FINAL BUZZER! ${g.winner === 'A' ? g.labelA : g.labelB} wins Game ${g.gameNumber}, ${g.scoreA}–${g.scoreB}! Game MVP: ${pFull(mvp, false)} (${mvp.stats.pts}p/${mvp.stats.reb}r/${mvp.stats.ast}a).`,
      textZh: `全场比赛结束！${g.winner === 'A' ? g.labelA : g.labelB} 以 ${g.scoreA}–${g.scoreB} 赢下第 ${g.gameNumber} 场！本场 MVP：${pFull(mvp, true)}（${mvp.stats.pts}分 ${mvp.stats.reb}板 ${mvp.stats.ast}助）。`,
    });
  }

  // Quarter break or Overtime!
  const prevQ = g.quarter;
  const isOvertime = prevQ >= 4 && g.scoreA === g.scoreB;
  const isHalftime = prevQ === 2;
  const rec = isHalftime ? 24 : 11;
  for (const p of [...g.playersA, ...g.playersB]) {
    if (!p.fouledOut) p.stamina = clamp(p.stamina + rec, 25, 100);
  }

  const endEv = pushEvent(g, {
    offSide: g.possession,
    type: 'quarter_end',
    subTag: isOvertime ? 'OVERTIME!' : isHalftime ? 'HALFTIME' : `END ${qLabelEn(prevQ)}`,
    isHighlight: true,
    textEn: isOvertime
      ? `TIED AT ${g.scoreA}–${g.scoreB}! We are headed to OVERTIME (${qLabelEn(prevQ + 1)})!`
      : isHalftime
        ? `HALFTIME: ${g.labelA} ${g.scoreA} – ${g.scoreB} ${g.labelB}. Both squads recover stamina in the locker room.`
        : `END OF ${qLabelEn(prevQ)}: ${g.labelA} ${g.scoreA} – ${g.scoreB} ${g.labelB}.`,
    textZh: isOvertime
      ? `${g.scoreA}–${g.scoreB} 战平！比赛进入加时赛（${qLabelZh(prevQ + 1)}）！`
      : isHalftime
        ? `半场战罢：${g.labelA} ${g.scoreA} – ${g.scoreB} ${g.labelB}。双方返回更衣室大幅恢复体力。`
        : `${qLabelZh(prevQ)}结束：${g.labelA} ${g.scoreA} – ${g.scoreB} ${g.labelB}。`,
  });

  g.quarter += 1;
  g.clockSec = g.quarter <= 4 ? 720 : 300;
  g.teamFoulsA = 0;
  g.teamFoulsB = 0;
  if (g.quarter > 4) {
    g.quarterScoresA.push(0);
    g.quarterScoresB.push(0);
    g.timeoutsA = Math.max(g.timeoutsA, 2);
    g.timeoutsB = Math.max(g.timeoutsB, 2);
  }
  // Reset possession for new quarter & refresh rotations cleanly
  g._isSecondChancePoss = false;
  g.possession = g.quarter % 2 === 0 ? 'B' : 'A';
  runSmartSubstitutions(g, 'A');
  runSmartSubstitutions(g, 'B');
  return endEv;
}

export function simQuarter(g) {
  if (g.finished) return;
  const startQ = g.quarter;
  let guard = 0;
  while (!g.finished && g.quarter === startQ && guard < 220) {
    stepNextPossession(g);
    guard++;
  }
}

export function simToClutch(g) {
  if (g.finished) return;
  let guard = 0;
  while (!g.finished && (g.quarter < 4 || g.clockSec > 125) && guard < 900) {
    stepNextPossession(g);
    guard++;
  }
}

export function simRestOfGame(g) {
  let guard = 0;
  while (!g.finished && guard < 1200) {
    stepNextPossession(g);
    guard++;
  }
  return g;
}

export function computeGameMvp(g) {
  const winPlayers = g.winner === 'B' ? g.playersB : g.playersA;
  const scoreFn = (p) => (
    p.stats.pts * 1.0 +
    p.stats.reb * 0.72 +
    p.stats.ast * 0.95 +
    p.stats.stl * 1.65 +
    p.stats.blk * 1.55 -
    p.stats.tov * 0.85 -
    (p.stats.fga - p.stats.fgm) * 0.35 +
    Math.max(0, p.def) * 2.2
  );
  return winPlayers.slice().sort((a, b) => scoreFn(b) - scoreFn(a))[0] || winPlayers[0];
}

/* ===================================================
   ADAPTIVE SMART AI HEAD COACH (BETWEEN SERIES GAMES)
   =================================================== */
export function adaptAiCoachBetweenGames(lastGame, curAiPlan, aiSide = 'B') {
  const next = { ...createDefaultCoachPlan(), ...(curAiPlan || {}) };
  const notesEn = [];
  const notesZh = [];
  if (!lastGame || !lastGame.finished) return { nextPlan: next, notesEn, notesZh };

  const aiIsA = aiSide === 'A';
  const userPlayers = aiIsA ? lastGame.playersB : lastGame.playersA;
  const aiPlayers = aiIsA ? lastGame.playersA : lastGame.playersB;
  const aiLost = lastGame.winner !== aiSide;
  const userTeamStats = aiIsA ? lastGame.teamStatsB : lastGame.teamStatsA;
  const aiQ4Diff = aiIsA
    ? ((lastGame.quarterScoresA[3] || 0) - (lastGame.quarterScoresB[3] || 0))
    : ((lastGame.quarterScoresB[3] || 0) - (lastGame.quarterScoresA[3] || 0));

  const topUserScorer = userPlayers.slice().sort((a, b) => b.stats.pts - a.stats.pts)[0];
  const user3pm = userPlayers.reduce((s, p) => s + p.stats.tpm, 0);
  const userReb = userPlayers.reduce((s, p) => s + p.stats.reb, 0);
  const aiReb = aiPlayers.reduce((s, p) => s + p.stats.reb, 0);
  const avgAiStarterSta = aiPlayers.filter((p) => p.isStarter).reduce((s, p) => s + p.stamina, 0) / 5;

  // 1. Defensive counter-adjustment
  if (topUserScorer && topUserScorer.stats.pts >= 32) {
    next.defense = 'blitz';
    next.focusTargetId = topUserScorer.id;
    notesEn.push(`Switched Defense → Blitz/Trap on ${pName(topUserScorer, false)} after his ${topUserScorer.stats.pts}-pt explosion.`);
    notesZh.push(`防守变阵 → 双人包夹 ${pName(topUserScorer, true)}（上一场狂砍 ${topUserScorer.stats.pts} 分）。`);
  } else if (user3pm >= 14) {
    next.defense = 'switch_all';
    next.focusTargetId = 'auto';
    notesEn.push(`Switched Defense → Switch Everything to cool down opponent's ${user3pm} made 3-pointers.`);
    notesZh.push(`防守变阵 → 无限换防，重点限制对手上一场命中的 ${user3pm} 记三分。`);
  } else if (userReb - aiReb >= 9 || (userTeamStats?.paintPts || 0) >= 54) {
    next.defense = 'drop';
    next.focusTargetId = 'auto';
    notesEn.push(`Switched Defense → Drop Coverage to protect the paint & glass (${userReb} vs ${aiReb} REB).`);
    notesZh.push(`防守变阵 → 沉退护框，保护禁区与篮板（上场篮板 ${aiReb}–${userReb} 吃亏）。`);
  }

  // 2. Offensive & Rotation counter-adjustment if AI lost or faded in Q4
  if (aiLost) {
    const aiGrav = aiPlayers.filter((p) => p.isStarter).reduce((s, p) => s + p.grav3, 0) / 5;
    if (aiGrav >= 0.50 && next.offense !== 'pace_space') {
      next.offense = 'pace_space';
      notesEn.push('Offensive shift → Pace & Space (5-Out) to stretch your defense.');
      notesZh.push('进攻调整 → 提速五外跑轰拉开你的防线。');
    } else if (aiPlayers.some((p) => p.isStarter && p.isBig && p.scr >= 1.6) && next.offense !== 'paint_post') {
      next.offense = 'paint_post';
      notesEn.push('Offensive shift → Paint & Post Grind to attack your interior.');
      notesZh.push('进攻调整 → 内线凿击强攻你的禁区。');
    } else {
      next.offense = 'pnr_heavy';
      notesEn.push('Offensive shift → Pick & Roll Attack to generate higher-efficiency looks.');
      notesZh.push('进攻调整 → 改打高频挡拆寻找更高效终结机会。');
    }
  }

  if (aiQ4Diff <= -6 && avgAiStarterSta < 55 && next.rotation !== 'deep') {
    next.rotation = next.rotation === 'tight' ? 'balanced' : 'deep';
    notesEn.push('Deepened bench rotation after fading late in Q4.');
    notesZh.push('上一场末节体能崩盘，本场加大替补轮换深度。');
  }

  if (!notesEn.length) {
    notesEn.push('AI Coach stays confident in its winning blueprint, making minor matchup tweaks.');
    notesZh.push('AI 主帅沿用上一场取胜体系，仅做微调对位。');
  }
  return { nextPlan: next, notesEn, notesZh };
}

/* ===================================================
   BEST-OF-7 INTERACTIVE SERIES MANAGER
   =================================================== */
export function createCoachSeriesState({ coachA = null, coachB = null, aiSide = 'B' } = {}) {
  return {
    winsA: 0,
    winsB: 0,
    games: [],         // array of completed game summaries + full play logs
    activeGame: null,  // currently live in-progress gameState (or null in Locker Room between games)
    coachA: { ...createDefaultCoachPlan(), ...(coachA || {}) },
    coachB: { ...createDefaultCoachPlan(), ...(coachB || {}) },
    aiSide: aiSide === 'A' || aiSide === 'B' ? aiSide : null,
    aiAdaptNotesEn: [],
    aiAdaptNotesZh: [],
    seriesWinner: null,
    seriesMvp: null,
    // Playback UI state
    playing: false,
    speedMs: 650,
    filter: 'all',     // 'all' | 'highlights' | 'Q1'..'Q4' | 'OT'
    showBoxScore: false,
    huddleOpen: false,
    inspectGameIdx: -1, // -1 = live/latest, or 0..6 to inspect completed game replay
  };
}

export function summarizeCompletedGame(g) {
  const mvp = computeGameMvp(g);
  return {
    gameNumber: g.gameNumber,
    scoreA: g.scoreA,
    scoreB: g.scoreB,
    quarterScoresA: g.quarterScoresA.slice(),
    quarterScoresB: g.quarterScoresB.slice(),
    winner: g.winner,
    mvp: {
      id: mvp.id,
      player: mvp.player,
      nameEn: mvp.nameEn,
      ver: mvp.inst?.ver,
      tm: mvp.inst?.tm,
      pts: mvp.stats.pts,
      reb: mvp.stats.reb,
      ast: mvp.stats.ast,
      stl: mvp.stats.stl,
      blk: mvp.stats.blk,
    },
    gameState: g,
  };
}

export function recordCompletedSeriesGame(series, g) {
  if (!g || !g.finished) return series;
  if (series.games.some((x) => x.gameNumber === g.gameNumber)) return series;
  const summary = summarizeCompletedGame(g);
  series.games.push(summary);
  if (g.winner === 'A') series.winsA += 1;
  else series.winsB += 1;
  series.playing = false;

  if (series.winsA >= 4 || series.winsB >= 4) {
    series.seriesWinner = series.winsA >= 4 ? 'A' : 'B';
    // Compute aggregate Series MVP across all played games!
    const totals = new Map();
    for (const gm of series.games) {
      const sideList = series.seriesWinner === 'A' ? gm.gameState.playersA : gm.gameState.playersB;
      for (const p of sideList) {
        const cur = totals.get(p.id) || { player: p.player, inst: p.inst, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, score: 0, gp: 0 };
        cur.pts += p.stats.pts;
        cur.reb += p.stats.reb;
        cur.ast += p.stats.ast;
        cur.stl += p.stats.stl;
        cur.blk += p.stats.blk;
        cur.score += p.stats.pts + p.stats.reb * 0.72 + p.stats.ast * 0.95 + p.stats.stl * 1.6 + p.stats.blk * 1.5 - p.stats.tov * 0.8 + Math.max(0, p.def) * 2.0;
        cur.gp += 1;
        totals.set(p.id, cur);
      }
    }
    const best = [...totals.values()].sort((a, b) => b.score - a.score)[0];
    if (best) {
      const nG = Math.max(1, series.games.length);
      series.seriesMvp = {
        player: best.player,
        ver: best.inst?.ver,
        ppg: (best.pts / nG).toFixed(1),
        rpg: (best.reb / nG).toFixed(1),
        apg: (best.ast / nG).toFixed(1),
      };
    }
  } else if (series.aiSide === 'B' || series.aiSide === 'A') {
    // AI Coach studies the Game Box Score & counter-adjusts ONLY its own side (never overwrites Human Player B in Hot-Seat!)
    const curPlan = series.aiSide === 'A' ? series.coachA : series.coachB;
    const adapt = adaptAiCoachBetweenGames(g, curPlan, series.aiSide);
    if (series.aiSide === 'A') series.coachA = adapt.nextPlan;
    else series.coachB = adapt.nextPlan;
    series.aiAdaptNotesEn = adapt.notesEn;
    series.aiAdaptNotesZh = adapt.notesZh;
  } else {
    series.aiAdaptNotesEn = [];
    series.aiAdaptNotesZh = [];
  }
  return series;
}
