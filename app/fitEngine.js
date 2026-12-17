/* 7-Axis Lineup Fit Engine (适配度引擎) + Spin-Draft 5v5 PK Simulator + Fit-Aware AI GM Bot
 *
 * Elevates basketball lineup chemistry from a minor tiebreaker to a transparent, opponent-aware
 * 7-axis tactical model (~25–30% of win probability by default, user-tunable from 10% to 45%):
 *  1. Usage Pie & Off-Ball Scalability ("Only One Basketball" quadratic diminishing returns)
 *  2. Floor Spacing Geometry (4-Out / 5-Out gravity, Stretch-Big unlock, clogged paint penalty)
 *  3. Defensive Architecture & Weak-Link Cover (Rim Anchor + POA Stopper + Rim-cover mitigation)
 *  4. Playmaking Hub & P&R Complement (Primary floor general, Point-Center/Wing hub, P&R finisher)
 *  5. Positional Authenticity & Glass Balance (Exact slot fit + frontcourt rebounding floor)
 *  6. Real-Life Teammate Chemistry (Auto-detects actual shared historical NBA/ABA seasons!)
 *  7. Opponent-Aware Tactical Counter Matrix (Switch-Hunting, 5-Out vs Drop, Paint vs Small-Ball)
 */

import {
  SLOTS_5V5,
  evaluateSlotPositionFit,
  getRuleset,
  normalizeSlotEntry,
  resolvePlayerInstance,
} from './sim5v5.js';
import { L, playerShortName } from './i18n.js';

// Verified rim-dominant / non-3PT bigs whose high rTS% comes from dunks & paint touch (NOT 3-point spacing)
const NON_STRETCH_BIG_IDS = new Set([
  'antetgi01', 'willizi01', 'malonka01', 'duncati01', 'garneke01', 'davisan02',
  'griffbl01', 'stoudam01', 'sabondo01', 'webbech01', 'brandel01', 'gasolpa01',
  'adebaba01', 'boozeca01', 'mobleev01', 'rodmade01', 'wallabe01', 'onealsh01',
  'goberru01', 'mutomdi01', 'howardw01', 'chambwi01', 'russebi01', 'abdulka01',
  'olajuha01', 'robinda01', 'ewingpa01', 'mournal01', 'barklch01', 'mchalke01',
  'pettibo01', 'hayesel01', 'malonmo01', 'simmobe01', 'randlju01', 'siakapa01',
  'allenja01', 'capelca01', 'jordade01', 'drumman01', 'whiteha01', 'mcgeeja01',
  'mcadobo01', 'reedwi01', 'cowenda01', 'unselwe01', 'thurmna01', 'laniebo01',
  'gilmoar01', 'isselda01', 'kempsh01',
]);

// Verified genuine perimeter stretch bigs (with minimum season year when their 3PT volume materialized)
const KNOWN_STRETCH_BIG_MIN_YR = {
  nowitdi01: 2000,
  jokicni01: 2017,
  townska01: 2016,
  porzikr01: 2016,
  wembavi01: 2024,
  holmgch01: 2024,
  embiijo01: 2017,
  loveke01: 2011,
  boshch01: 2013,
  lopezbr01: 2017,
  horfoal01: 2016,
  turnemy01: 2018,
  markkla01: 2018,
  jacksja02: 2019,
  wallara01: 2000,
  lewisra02: 2001,
  stojape01: 2000,
  anderry01: 2010,
  fryech01: 2010,
  ibakase01: 2014,
  gallida01: 2010,
  duranke01: 2008,
  tatumja01: 2018,
  birdla01: 1980,
  jamesle01: 2012,
  georgpa01: 2013,
  leonaka01: 2014,
  morrima02: 2015,
  morrima03: 2015,
  portibo01: 2018,
  reidna01: 2021,
  vucevni01: 2018,
  aldrila01: 2020,
  gasolma01: 2017,
  okurme01: 2006,
  bargnan01: 2007,
  murphtr01: 2005,
  smithjo03: 2014,
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function mulberry32(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededRng(seed) {
  return mulberry32(typeof seed === 'number' ? seed : 20270501);
}

/**
 * Derive per-starter basketball role traits from resolved PSI 5-skill profile.
 */
function profileStarter(inst, slotIdx) {
  const d = inst.dims || [0, 0, 0, 0, 0];
  const [scr, def, ply, off, reb] = d;
  const pos = String(inst.pos || '').toUpperCase();
  const isBig = pos.startsWith('C') || pos === 'PF' || pos === 'F-C' || pos === 'C-F';
  const yr = typeof inst.ver === 'number' ? inst.ver : (inst.player?._to || inst.player?.to || 2005);
  const era3ptFactor = yr >= 2012 ? 1.0 : yr >= 1995 ? 0.85 : yr >= 1980 ? 0.65 : 0.35;

  // On-Ball Demand (OBD): how much of the possession pie this star naturally consumes
  const obd = clamp(
    0.28 + 0.19 * Math.max(-0.5, scr) + 0.15 * Math.max(-0.5, ply) + Math.max(0, (inst.ppg - 18) * 0.020),
    0.15,
    1.25
  );

  // Perimeter Gravity / Floor Spacing (0.0 .. 1.0)
  // Carefully separates true 3-point stretch bigs (Dirk, Jokić, KAT, Porziņģis, Wemby, Love, Bosh)
  // from rim-dominant dunkers (Zion, Giannis, Karl Malone, AD, Duncan, Shaq, Gobert) whose high rTS%
  // comes from paint finishes, and protects pre-1980 perimeter shooters (Havlicek, Sam Jones, Baylor).
  const pid = inst.id || inst.player?.id || '';
  const rts = inst.rts || 0;
  let grav;
  if (isBig) {
    const isPureCenter = pos === 'C' || pos === 'C-F';
    const isNonStretchRimBig = NON_STRETCH_BIG_IDS.has(pid);
    const knownStretchMinYr = KNOWN_STRETCH_BIG_MIN_YR[pid];
    const isKnownStretch = knownStretchMinYr !== undefined && yr >= knownStretchMinYr;

    const isModernStretchC = !isNonStretchRimBig && isPureCenter && (
      isKnownStretch ||
      (yr >= 2016 && inst.apg >= 5.2 && rts >= 2.8) ||
      (yr >= 2017 && inst.ppg >= 14 && reb < 1.80 && rts >= 2.0)
    );
    const isStretchPF = !isNonStretchRimBig && !isPureCenter && (
      isKnownStretch ||
      (yr >= 2015 && inst.ppg >= 13.0 && rts >= 2.2 && reb < 1.35) ||
      (yr >= 2004 && inst.ppg >= 15.0 && rts >= 3.2 && reb < 0.95)
    );

    if (isModernStretchC) {
      grav = clamp(0.58 + Math.min(0.28, rts * 0.028) + (inst.apg >= 6 ? 0.06 : 0), 0.58, 0.88);
    } else if (isStretchPF) {
      grav = clamp(0.56 + Math.min(0.32, rts * 0.042) + (yr >= 2010 ? 0.05 : 0), 0.56, 0.88);
    } else if (isNonStretchRimBig && !isPureCenter && (inst.ppg >= 18 || inst.apg >= 3.5)) {
      // Elite paint/midrange PFs (Giannis, Zion, Malone, Duncan, KG, AD, Webber): real midrange/attack gravity,
      // capped cleanly at 0.44 so they NEVER falsely trigger the 3-point Stretch-Big unlock (>= 0.58)!
      grav = clamp(0.26 + Math.min(0.14, Math.max(0, rts) * 0.022) + (inst.apg >= 4.0 ? 0.04 : 0), 0.24, 0.44);
    } else {
      // Classic interior post/rim-running bigs (Shaq, Wilt, Kareem, Ben Wallace, Gobert, Hakeem)
      grav = clamp(0.10 + (yr >= 2000 && !isPureCenter && inst.ppg >= 15 ? 0.16 : 0) + (inst.apg >= 3.5 && yr >= 2000 ? 0.06 : 0), 0.08, 0.34);
    }
  } else if (yr < 1980) {
    // Pre-3PT era guards & wings (West, Oscar, Havlicek, Sam Jones, Baylor, Rick Barry, Maravich):
    // Evaluate relative to pre-1980 mid-range perimeter spacing so elite shooters are never tagged NON-SHOOTER!
    grav = 0.36 + rts * 0.055;
    if (inst.ppg >= 17 && rts >= -0.5) grav = Math.max(grav, 0.39);
    if (rts >= 3.0) grav += 0.12;
    if (rts < -2.0) grav -= (-2.0 - rts) * 0.06;
    grav = clamp(grav, 0.20, 0.78);
  } else {
    // Modern & 3PT-Era Guards & Wings: anchored by efficiency above league average (rTS%) + 3PT era
    const eraBase = yr >= 2013 ? 0.42 : yr >= 1995 ? 0.34 : 0.28;
    grav = eraBase + rts * 0.068;
    if (rts >= 4.5 && yr >= 1990) grav += 0.14;
    if (rts >= 7.5 && yr >= 2000) grav += 0.10;
    if (rts < 1.2) grav -= (1.2 - rts) * 0.07;
    if (scr >= 2.2 && rts < 1.0) grav -= 0.08; // High-volume inefficient ball-dominant slasher
    grav = clamp(grav, 0.08, 1.0);
  }

  // Off-Ball Scalability (OBS): how cleanly this star scales WITHOUT dominating the basketball
  // High-efficiency shooters & connective passers scale far better off-ball than low-rTS% ISO volume scorers
  const obs = clamp(
    0.38 + grav * 0.52 + (def >= 1.2 ? 0.14 : 0) - Math.max(0, obd - 0.92) * 0.42 + (rts >= 4.0 ? 0.14 : 0) - (rts < 1.0 && scr >= 1.8 ? 0.16 : 0),
    0.10,
    1.25
  );

  // Unified 3-Tier Positional Authenticity score for assigned slot (single source of truth!)
  const slot = SLOTS_5V5[slotIdx];
  const posEval = evaluateSlotPositionFit(inst, slot);
  const posFit = posEval.posFit;
  const posTier = posEval.tier;
  const slotTalentMult = posEval.talentMult;

  return {
    inst,
    slotIdx,
    slot,
    scr,
    def,
    ply,
    off,
    reb,
    isBig,
    yr,
    obd,
    grav,
    obs,
    posFit,
    posTier,
    slotTalentMult,
    isSpacer: grav >= 0.60,
    isNonShooter: grav < 0.35,
    isSlasher: !isBig && scr >= 1.8 && grav < 0.58,
  };
}

/**
 * Detect real historical teammates from p.s ([year, ph, team, ...]).
 * Excludes phantom traded-for-each-other pairs where BOTH players have multi-team '/' rows
 * in the exact same year (e.g., KD <-> Mikal Bridges '23, Luka <-> AD '25, Harden <-> Simmons '22).
 */
export function findRealTeammatePairs(starters) {
  const valid = starters.filter((x) => x && x.player && Array.isArray(x.player.s));
  const pairs = [];
  // Map each player to `Map<"YYYY_TM", boolean isTradedRow>`
  const teamYearMaps = valid.map((x) => {
    const m = new Map();
    for (const row of x.player.s) {
      const rawTm = String(row[2] || '').toUpperCase();
      if (!rawTm) continue;
      const isTraded = rawTm.includes('/');
      for (const tm of rawTm.split('/')) {
        if (tm && !['TOT', '2TM', '3TM', '4TM'].includes(tm)) {
          const key = `${row[0]}_${tm}`;
          // If player also has a clean non-traded entry for this key, prefer false
          m.set(key, m.has(key) ? (m.get(key) && isTraded) : isTraded);
        }
      }
    }
    return m;
  });

  for (let i = 0; i < valid.length; i++) {
    for (let j = i + 1; j < valid.length; j++) {
      let shared = null;
      let sharedCnt = 0;
      for (const [k, tradedI] of teamYearMaps[i].entries()) {
        if (!teamYearMaps[j].has(k)) continue;
        const tradedJ = teamYearMaps[j].get(k);
        // Block phantom traded-for-each-other matches when BOTH players changed teams mid-season!
        if (tradedI && tradedJ) continue;
        sharedCnt++;
        if (!shared || k > shared) shared = k;
      }
      if (sharedCnt > 0) {
        const [yr, tm] = shared.split('_');
        pairs.push({
          a: valid[i].player,
          b: valid[j].player,
          yr: Number(yr),
          tm,
          seasons: sharedCnt,
        });
      }
    }
  }
  return pairs;
}

export function fitLetterGrade(score) {
  if (score >= 92) return { grade: 'S', color: '#8A6114', bg: '#FBF5E6' };
  if (score >= 85) return { grade: 'A+', color: '#0A6B49', bg: '#EBF8F2' };
  if (score >= 78) return { grade: 'A', color: '#1D428A', bg: '#EDF2FA' };
  if (score >= 70) return { grade: 'B+', color: '#1D428A', bg: '#EDF2FA' };
  if (score >= 62) return { grade: 'B', color: '#475368', bg: '#EFECE5' };
  if (score >= 52) return { grade: 'C', color: '#B6862C', bg: '#FBF5E6' };
  return { grade: 'D', color: '#C8102E', bg: '#FDF0F2' };
}

/**
 * Evaluate a 5-man Spin-Draft starting lineup across all 6 standalone Fit Axes + Talent Index.
 */
export function evaluateLineupFit5v5(roster5, byId, ruleset = 'neutral') {
  const rsCfg = getRuleset(ruleset);
  const resolved = Array.from({ length: 5 }, (_, i) => resolvePlayerInstance(roster5?.[i], byId, { officialBaseline: true }));
  const profiled = resolved.map((inst, i) => (inst ? profileStarter(inst, i) : null));
  const active = profiled.filter(Boolean);
  const complete = active.length === 5;

  if (!active.length) {
    return {
      complete: false,
      count: 0,
      starters: resolved,
      profiled,
      rawTalent: 0,
      fitIndex: 50,
      grade: fitLetterGrade(50),
      axes: { usage: 50, spacing: 50, defense: 50, playmaking: 50, structure: 50 },
      teammatePairs: [],
      teammateBonus: 0,
      notes: [],
      styleTags: [],
      teamDims: [0, 0, 0, 0, 0],
      poElevAvg: 0,
      hardOopCount: 0,
      flexCount: 0,
    };
  }

  const notes = [];
  const pushNote = (en, zh, delta) => {
    notes.push({
      label: L(en, zh),
      delta: Number(delta.toFixed(1)),
      type: delta >= 0 ? 'pos' : 'neg',
    });
  };

  // Normalize scale factor when lineup is partially filled (1..4 players)
  const fillRatio = active.length / 5;

  // --- AXIS 1: USAGE PIE & OFF-BALL SCALABILITY (0..100) ---
  // Re-calibrated threshold (4.50) & efficiency-aware off-ball scaling give a realistic 35..95 spread:
  // balanced 1-2 star + 3&D squads score ~90+, compatible high-efficiency superteams ~70-78,
  // and redundant low-efficiency ISO stacks drop to ~30-45 (zero 1-player warning!).
  const avgObs = active.reduce((s, x) => s + x.obs, 0) / active.length;
  const isoStars = active.filter((x) => x.obd >= 0.90 && x.obs < 0.62);
  const offBallStars = active.filter((x) => x.obs >= 0.80 && x.scr >= 1.2);
  const engines = active.filter((x) => x.obd >= 0.84 && x.ply >= 1.2);
  let usageScore = 80;
  if (active.length >= 2) {
    const totObd = active.reduce((s, x) => s + x.obd, 0) / fillRatio;
    usageScore = 84;
    if (totObd > 4.50) {
      const excess = totObd - 4.50;
      const rawTax = 13.0 * Math.pow(excess, 1.24) * rsCfg.usageTaxMult;
      // High off-ball scalability dampens ball-dominance clash; low-OBS stacks take amplified hit
      const damp = clamp(1.22 - (avgObs - 0.48) * 0.92, 0.45, 1.30);
      const tax = rawTax * damp;
      usageScore -= tax;
      if (tax >= 6.5) pushNote('Ball-dominance overlap ("only one ball")', '高球权单打重叠（球权分配拥挤）', -tax * 0.28);
    } else if (complete && totObd < 2.25) {
      const def = 2.25 - totObd;
      const pen = 18 * def;
      usageScore -= pen;
      if (pen >= 5) pushNote('Low on-ball shot creation', '自主持球进攻开发不足', -pen * 0.25);
    }
    if (isoStars.length >= 2) {
      const isoTax = (isoStars.length - 1) * 11.5 * rsCfg.usageTaxMult;
      usageScore -= isoTax;
      pushNote(`${isoStars.length} ball-dominant ISO scorers clash`, `${isoStars.length} 名重持球单打手球权冲突`, -isoTax * 0.28);
    }
    if (engines.length >= 1 && offBallStars.length >= 2) {
      usageScore += 11;
      pushNote('Seamless engine + off-ball scaling', '持球引擎 × 无球射手丝滑兼容', +3.2);
    } else if (engines.length >= 1 && offBallStars.length === 1) {
      usageScore += 5;
    }
  }
  usageScore = clamp(usageScore, 15, 100);

  // --- AXIS 2: FLOOR SPACING GEOMETRY (0..100) ---
  const spacers = active.filter((x) => x.isSpacer);
  const nonShooters = active.filter((x) => x.isNonShooter);
  const slashers = active.filter((x) => x.isSlasher);
  const stretchBig = active.find((x) => x.isBig && x.grav >= 0.58);
  const avgGrav = active.reduce((s, x) => s + x.grav, 0) / active.length;
  let spacingScore = 44 + avgGrav * 56;
  if (nonShooters.length >= 2) {
    const clog = (nonShooters.length - 1) * 14 * rsCfg.spaceWeight + (slashers.length ? 6 : 0);
    spacingScore -= clog;
    pushNote(`Cramped paint (${nonShooters.length} non-shooters)`, `空间拥挤（${nonShooters.length} 名无投射点）`, -clog * 0.25);
  }
  if (stretchBig) {
    spacingScore += 11 * rsCfg.spaceWeight;
    pushNote(`Stretch-big spacing unlock (${playerShortName(stretchBig.inst.player)})`, `空间型内线拉空禁区（${playerShortName(stretchBig.inst.player)}）`, +2.8);
  }
  if (complete && spacers.length >= 4) {
    spacingScore += 8 * rsCfg.spaceWeight;
    pushNote(`${spacers.length}-Out perimeter gravity`, `${spacers.length}-Out 顶级外线空间牵制`, +2.6);
  }
  spacingScore = clamp(spacingScore, 12, 100);

  // --- AXIS 3: DEFENSIVE ARCHITECTURE & WEAK-LINK COVER (0..100) ---
  const bigDefs = active.filter((x) => x.slotIdx >= 3 || x.isBig);
  const perimDefs = active.filter((x) => x.slotIdx <= 2);
  const rimAnchor = bigDefs.length ? Math.max(...bigDefs.map((x) => x.def * 0.8 + x.reb * 0.2)) : Math.max(...active.map((x) => x.def)) - 0.5;
  const poaStopper = perimDefs.length ? Math.max(...perimDefs.map((x) => x.def)) : Math.max(...active.map((x) => x.def)) - 0.4;
  const minDef = Math.min(...active.map((x) => x.def));
  const avgDef = active.reduce((s, x) => s + x.def, 0) / active.length;
  const switchWings = active.filter((x) => x.def >= 1.25);

  let defScore = 54 + avgDef * 12 + clamp(rimAnchor, -1, 3.2) * 5.2 * rsCfg.rimWeight + clamp(poaStopper, -1, 3.0) * 4.0;
  if (rimAnchor >= 1.95 && poaStopper >= 1.55) {
    defScore += 9;
    pushNote('Lockdown POA + Rim-Anchor spine', '外线铁闸 + 禁区护框双防线', +3.0);
  } else if (complete && rimAnchor < 0.55) {
    defScore -= 16 * rsCfg.rimWeight;
    pushNote('No rim protector at PF/C', '内线缺少护框大闸', -3.6);
  }
  if (minDef < -0.35) {
    const rawLeak = (-0.35 - minDef) * 16;
    const coverMult = rimAnchor >= 1.9 ? 0.50 : 1.0;
    defScore -= rawLeak * coverMult;
    if (coverMult < 1) {
      pushNote('Rim anchor covers perimeter liability', '护框核心有效兜底外线防守短板', -rawLeak * 0.1);
    } else {
      pushNote('Unprotected defensive weak link', '存在易被点名的防守漏洞', -rawLeak * 0.22);
    }
  }
  if (switchWings.length >= 3) {
    defScore += 6;
  }
  defScore = clamp(defScore, 14, 100);

  // --- AXIS 4: PLAYMAKING HUB & P&R COMPLEMENT (0..100) ---
  const sortedPly = active.map((x) => x.ply).sort((a, b) => b - a);
  const maxPly = sortedPly[0] ?? 0;
  const secPly = sortedPly[1] ?? 0;
  const pointHub = active.find((x) => x.slotIdx >= 2 && x.ply >= 2.0);
  const rollFinisher = active.find((x) => x.slotIdx >= 3 && (x.scr >= 1.6 || x.reb >= 1.6));
  let pmScore = 50 + clamp(maxPly, -1, 3.6) * 11.5 + clamp(secPly, -0.5, 2.5) * 4.8;
  if (pointHub) {
    pmScore += 10;
    pushNote(`Point-Wing / Point-Center hub (${playerShortName(pointHub.inst.player)})`, `锋线/中锋策应轴心（${playerShortName(pointHub.inst.player)}）`, +2.8);
  }
  if (maxPly >= 1.9 && rollFinisher && rollFinisher.ply < maxPly) {
    pmScore += 7;
    pushNote('Elite Playmaker × Interior Finisher P&R', '顶级控场 × 内线终结挡拆组合', +2.1);
  }
  if (complete && maxPly < 0.75) {
    pmScore -= 20;
    pushNote('No primary half-court playmaker', '缺少阵地战核心组织大脑', -4.2);
  }
  pmScore = clamp(pmScore, 15, 100);

  // --- AXIS 5: POSITIONAL AUTHENTICITY & GLASS BALANCE (0..100) ---
  const avgPosFit = active.reduce((s, x) => s + x.posFit, 0) / active.length;
  const hardOopCount = active.filter((x) => x.posTier === 'hard_oop').length;
  const flexCount = active.filter((x) => x.posTier === 'flex').length;
  const maxReb = Math.max(...active.map((x) => x.reb));
  const avgReb = active.reduce((s, x) => s + x.reb, 0) / active.length;
  let structScore = avgPosFit * 86 + clamp(maxReb, -0.5, 3.0) * 5.0 + avgReb * 3.2;
  if (flexCount > 0) {
    structScore -= flexCount * 3;
  }
  if (hardOopCount > 0) {
    structScore -= hardOopCount * 18;
    pushNote(
      `${hardOopCount} severe out-of-position slot${hardOopCount > 1 ? 's' : ''} (0.82× in-slot impact)`,
      `${hardOopCount} 个严重错位（削弱位置战力与适配上限）`,
      -hardOopCount * 5.2
    );
  } else if (flexCount > 0 && complete) {
    pushNote(`${flexCount} adjacent flex slot${flexCount > 1 ? 's' : ''}`, `${flexCount} 个相邻位置客串（轻微适应成本）`, -flexCount * 0.9);
  } else if (complete) {
    pushNote('Authentic 5-position roster structure', '五位置完全自然契合', +1.8);
  }
  if (complete && maxReb < 0.6) {
    structScore -= 14 * rsCfg.rimWeight;
    pushNote('Vulnerable on defensive glass', '后场篮板保护偏弱', -2.8);
  }
  structScore = clamp(structScore, 15, 100);

  // --- AXIS 6: REAL-LIFE TEAMMATE CHEMISTRY (Flavor Bonus) ---
  const teammatePairs = findRealTeammatePairs(resolved);
  const teammateBonus = Math.min(8.5, teammatePairs.length * 3.6);
  if (teammatePairs.length) {
    const topPair = teammatePairs[0];
    pushNote(
      `Real-life teammate chemistry ('${String(topPair.yr).slice(-2)} ${topPair.tm}: ${playerShortName(topPair.a)} + ${playerShortName(topPair.b)})`,
      `现实同队默契加成（'${String(topPair.yr).slice(-2)} ${topPair.tm}：${playerShortName(topPair.a)} + ${playerShortName(topPair.b)}）`,
      +teammateBonus * 0.35
    );
  }

  // Weighted Fit Index (0..100) + Hard-OOP Fit Ceiling Guard (no more Curry @ C Grade A!)
  let fitIndex = clamp(
    0.26 * usageScore +
    0.22 * spacingScore +
    0.22 * defScore +
    0.16 * pmScore +
    0.14 * structScore +
    teammateBonus,
    12,
    100
  );
  if (hardOopCount >= 2) fitIndex = Math.min(fitIndex, 55.0);
  else if (hardOopCount === 1) fitIndex = Math.min(fitIndex, 68.0);

  // Effective Individual Talent Index (0..100) — applies 0.82x in-slot penalty on Hard OOPs!
  const teamDims = [0, 0, 0, 0, 0];
  for (let d = 0; d < 5; d++) {
    teamDims[d] = active.reduce((s, x) => {
      const v = x.inst.dims[d] || 0;
      return s + (v > 0 ? v * x.slotTalentMult : v);
    }, 0) / active.length;
  }
  const avgPk = active.reduce((s, x) => s + x.inst.pkScore * x.slotTalentMult, 0) / active.length;
  const avgPsi = active.reduce((s, x) => s + x.inst.psiCost * x.slotTalentMult, 0) / active.length;
  const dm = rsCfg.dimMult;
  const dmSum = 0.28 * dm[0] + 0.26 * dm[1] + 0.14 * dm[2] + 0.21 * dm[3] + 0.11 * dm[4];
  const skillBoost = ((0.28 * dm[0] * teamDims[0] + 0.26 * dm[1] * teamDims[1] + 0.14 * dm[2] * teamDims[2] + 0.21 * dm[3] * teamDims[3] + 0.11 * dm[4] * teamDims[4]) / dmSum) * 5.8;
  const rawTalent = clamp(0.46 * avgPk + 0.22 * avgPsi + 0.32 * (40 + skillBoost), 15, 100);
  const poElevAvg = active.reduce((s, x) => s + (x.inst.poElev || 0), 0) / active.length;

  // Style tags for Tactical Counter Matrix
  const styleTags = [];
  if (spacers.length >= 4) styleTags.push('5-out');
  if (bigDefs.filter((x) => x.def >= 1.7 && x.reb >= 1.3).length >= 2) styleTags.push('twin-towers');
  if (switchWings.length >= 3) styleTags.push('switch-all');
  if (nonShooters.length >= 2 && bigDefs.length >= 2) styleTags.push('slow-drop');
  if (engines.length >= 2 && avgObs < 0.72) styleTags.push('iso-heavy');
  if (maxReb < 0.8 && active.filter((x) => x.isBig).length <= 1) styleTags.push('small-ball');

  notes.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  return {
    complete,
    count: active.length,
    starters: resolved,
    profiled,
    rawTalent: Number(rawTalent.toFixed(1)),
    fitIndex: Number(fitIndex.toFixed(1)),
    grade: fitLetterGrade(fitIndex),
    axes: {
      usage: Math.round(usageScore),
      spacing: Math.round(spacingScore),
      defense: Math.round(defScore),
      playmaking: Math.round(pmScore),
      structure: Math.round(structScore),
    },
    teammatePairs,
    teammateBonus: Number(teammateBonus.toFixed(1)),
    notes: notes.slice(0, 6),
    styleTags,
    teamDims,
    poElevAvg,
    rimAnchor,
    spacersCount: spacers.length,
    nonShootersCount: nonShooters.length,
    hardOopCount,
    flexCount,
  };
}

/**
 * AXIS 7: Opponent-Aware Matchup & Tactical Counter Evaluator + 7-Game PK Win Probability.
 * `fitWeight`: fraction of outcome driven by Lineup Fit (`0.10` .. `0.45`, default `0.28`).
 */
export function evaluateDraftMatchup(evalA, evalB, { fitWeight = 0.28, ruleset = 'neutral', benchEvA = null, benchEvB = null } = {}) {
  const wFit = clamp(Number(fitWeight ?? 0.28), 0.08, 0.50);
  const wTal = 1.0 - wFit;
  const rsCfg = getRuleset(ruleset);

  const counters = [];
  let counterDeltaA = 0; // positive favors A, negative favors B

  // 1. Positional Weak-Link Hunting (slot-by-slot)
  for (let i = 0; i < 5; i++) {
    const a = evalA.profiled[i];
    const b = evalB.profiled[i];
    if (!a || !b) continue;
    // A hunts B's defensive liability at slot i
    if (b.def < -0.25 && a.scr >= 2.0) {
      const cover = evalB.rimAnchor >= 1.9 ? 0.55 : 1.0;
      const edge = clamp((a.scr - 1.5) * (-b.def + 0.35) * 1.15 * cover, 0.6, 2.4);
      counterDeltaA += edge;
      counters.push({
        side: 'A',
        val: +edge,
        text: L(
          `${playerShortName(a.inst.player)} hunts ${playerShortName(b.inst.player)} at ${SLOTS_5V5[i]}`,
          `${SLOTS_5V5[i]} 错位点名：${playerShortName(a.inst.player)} 针对 ${playerShortName(b.inst.player)}`
        ),
      });
    }
    // B hunts A's defensive liability at slot i
    if (a.def < -0.25 && b.scr >= 2.0) {
      const cover = evalA.rimAnchor >= 1.9 ? 0.55 : 1.0;
      const edge = clamp((b.scr - 1.5) * (-a.def + 0.35) * 1.15 * cover, 0.6, 2.4);
      counterDeltaA -= edge;
      counters.push({
        side: 'B',
        val: -edge,
        text: L(
          `${playerShortName(b.inst.player)} hunts ${playerShortName(a.inst.player)} at ${SLOTS_5V5[i]}`,
          `${SLOTS_5V5[i]} 错位点名：${playerShortName(b.inst.player)} 针对 ${playerShortName(a.inst.player)}`
        ),
      });
    }
  }

  // 2. Style Counter Matrix (5-Out vs Slow Drop / Twin-Towers vs Small-Ball / Switch-All vs Iso-Heavy)
  if (evalA.styleTags.includes('5-out') && evalB.styleTags.includes('slow-drop')) {
    const e = 2.2 * rsCfg.spaceWeight;
    counterDeltaA += e;
    counters.push({ side: 'A', val: +e, text: L('5-Out spacing pulls slow drop bigs out of paint', '5-Out 空间体系克制沉退双塔') });
  }
  if (evalB.styleTags.includes('5-out') && evalA.styleTags.includes('slow-drop')) {
    const e = 2.2 * rsCfg.spaceWeight;
    counterDeltaA -= e;
    counters.push({ side: 'B', val: -e, text: L('5-Out spacing pulls slow drop bigs out of paint', '5-Out 空间体系克制沉退双塔') });
  }
  if (evalA.styleTags.includes('twin-towers') && evalB.styleTags.includes('small-ball')) {
    const e = 2.3 * rsCfg.rimWeight;
    counterDeltaA += e;
    counters.push({ side: 'A', val: +e, text: L('Twin-Towers frontcourt punishes small-ball glass', '双塔内线强吃五小篮板') });
  }
  if (evalB.styleTags.includes('twin-towers') && evalA.styleTags.includes('small-ball')) {
    const e = 2.3 * rsCfg.rimWeight;
    counterDeltaA -= e;
    counters.push({ side: 'B', val: -e, text: L('Twin-Towers frontcourt punishes small-ball glass', '双塔内线强吃五小篮板') });
  }
  if (evalA.styleTags.includes('switch-all') && evalB.styleTags.includes('iso-heavy')) {
    const e = 1.9;
    counterDeltaA += e;
    counters.push({ side: 'A', val: +e, text: L('Switch-everything wing defense stalls ISO heavy attack', '无限换防铁血体系锁死单打流') });
  }
  if (evalB.styleTags.includes('switch-all') && evalA.styleTags.includes('iso-heavy')) {
    const e = 1.9;
    counterDeltaA -= e;
    counters.push({ side: 'B', val: -e, text: L('Switch-everything wing defense stalls ISO heavy attack', '无限换防铁血体系锁死单打流') });
  }

  // 3. Interior Rebounding Gap
  const glassDiff = (evalA.teamDims[4] - evalB.teamDims[4]) * rsCfg.rimWeight;
  if (Math.abs(glassDiff) >= 0.85) {
    const e = clamp(glassDiff * 1.15, -2.0, 2.0);
    counterDeltaA += e;
    counters.push({
      side: e > 0 ? 'A' : 'B',
      val: e,
      text: L('Dominant rebounding & second-chance edge', '统治级篮板与二次进攻优势'),
    });
  }

  const counterScale = 0.55 + 1.65 * wFit;
  // Cap PO Elevation bonus at ±1.5 so pre-1977 legends (with missing pre-77 PO data -> 0) aren't unfairly handicapped
  const poElevContribA = clamp(evalA.poElevAvg * 2.8, -1.5, 1.5);
  const poElevContribB = clamp(evalB.poElevAvg * 2.8, -1.5, 1.5);
  const counterPosA = counters.filter((c) => c.side === 'A').reduce((s, c) => s + Math.abs(c.val), 0);
  const counterPosB = counters.filter((c) => c.side === 'B').reduce((s, c) => s + Math.abs(c.val), 0);
  const counterEdgeA = Math.max(0, counterDeltaA) * counterScale;
  const counterEdgeB = Math.max(0, -counterDeltaA) * counterScale;

  const hasBench = Boolean(benchEvA && benchEvB && (benchEvA.count > 0 || benchEvB.count > 0));
  const benchContribA = hasBench ? clamp((Number(benchEvA.benchScore || 48) - 48) * 0.16, -4.0, 8.0) : 0;
  const benchContribB = hasBench ? clamp((Number(benchEvB.benchScore || 48) - 48) * 0.16, -4.0, 8.0) : 0;

  const totalPowerA = wTal * evalA.rawTalent + wFit * evalA.fitIndex + poElevContribA + counterEdgeA + benchContribA;
  const totalPowerB = wTal * evalB.rawTalent + wFit * evalB.fitIndex + poElevContribB + counterEdgeB + benchContribB;
  const diffA = totalPowerA - totalPowerB;

  const pGameA = 1.0 / (1.0 + Math.exp(-diffA / 7.4));
  // Exact Best-of-7 series win probability from pGameA
  const memo = new Map();
  const dp = (wa, wb) => {
    if (wa === 4) return 1.0;
    if (wb === 4) return 0.0;
    const k = `${wa}_${wb}`;
    if (memo.has(k)) return memo.get(k);
    const r = pGameA * dp(wa + 1, wb) + (1 - pGameA) * dp(wa, wb + 1);
    memo.set(k, r);
    return r;
  };
  const seriesProbA = dp(0, 0);

  return {
    fitWeight: wFit,
    totalPowerA: Number(totalPowerA.toFixed(1)),
    totalPowerB: Number(totalPowerB.toFixed(1)),
    diffA: Number(diffA.toFixed(2)),
    poElevContribA: Number(poElevContribA.toFixed(1)),
    poElevContribB: Number(poElevContribB.toFixed(1)),
    benchContribA: Number(benchContribA.toFixed(1)),
    benchContribB: Number(benchContribB.toFixed(1)),
    hasBench,
    counterScale: Number(counterScale.toFixed(2)),
    counterDeltaA: Number(counterDeltaA.toFixed(1)),
    counterEdgeA: Number(counterEdgeA.toFixed(1)),
    counterEdgeB: Number(counterEdgeB.toFixed(1)),
    counterPosA: Number(counterPosA.toFixed(1)),
    counterPosB: Number(counterPosB.toFixed(1)),
    counters: counters.sort((a, b) => Math.abs(b.val) - Math.abs(a.val)).slice(0, 5),
    pGameA,
    seriesProbA,
    seriesProbB: 1 - seriesProbA,
  };
}

/**
 * Simulate a dramatic 7-Game PK Series between the two drafted 5-man squads (deterministic when seeded!).
 */
export function simulateDraftPkSeries(evalA, evalB, matchup, seed = Date.now()) {
  const rng = seededRng(seed);
  let wA = 0;
  let wB = 0;
  const games = [];
  const pA = matchup.pGameA;

  const starPerfA = evalA.starters.map((inst) => ({ inst, pts: 0, reb: 0, ast: 0, imp: 0 }));
  const starPerfB = evalB.starters.map((inst) => ({ inst, pts: 0, reb: 0, ast: 0, imp: 0 }));

  const boxGen = (list, won, teamPts, oppPts) => {
    const starterPtsBudget = teamPts * 0.78;
    const rawW = list.map((r) => Math.max(6, r.inst.ppg) * (0.85 + rng() * 0.30));
    const sumW = rawW.reduce((a, b) => a + b, 0) || 1;
    let best = null;
    list.forEach((r, idx) => {
      const pts = Math.max(4, Math.min(44, Math.round((rawW[idx] / sumW) * starterPtsBudget)));
      const reb = Math.max(1, Math.round(r.inst.rpg * (0.78 + rng() * 0.44)));
      const ast = Math.max(0, Math.round(r.inst.apg * (0.75 + rng() * 0.5)));
      // Fair defensive anchor credit so Ben Wallace / Russell / Hakeem / KG / Draymond can win Game Star & Series MVP!
      const defZ = r.inst.dims[1] || 0;
      const defImpact = Math.max(0, defZ) * 4.8 + Math.min(0, defZ) * 1.5 + (won && oppPts <= 104 && defZ >= 1.9 ? 2.8 : 0);
      const imp = pts + reb * 1.15 + ast * 1.45 + defImpact + (won ? 3 : 0);
      r.pts += pts; r.reb += reb; r.ast += ast; r.imp += imp;
      if (!best || imp > best.imp) best = { name: r.inst.n, ver: r.inst.verLabel, pts, reb, ast, imp };
    });
    return best;
  };

  let g = 1;
  while (wA < 4 && wB < 4) {
    const aWon = rng() < pA;
    if (aWon) wA++; else wB++;
    const margin = Math.max(1, Math.min(24, Math.round(Math.abs((rng() + rng() - 1) * 14) + 3)));
    const base = Math.round(107 + (rng() - 0.5) * 12);
    const winScore = Math.max(90, base + Math.ceil(margin / 2));
    const loseScore = winScore - margin;
    const scoreA = aWon ? winScore : loseScore;
    const scoreB = aWon ? loseScore : winScore;
    const topA = boxGen(starPerfA, aWon, scoreA, scoreB);
    const topB = boxGen(starPerfB, !aWon, scoreB, scoreA);
    games.push({
      game: g,
      winner: aWon ? 'A' : 'B',
      scoreA,
      scoreB,
      series: `${wA}–${wB}`,
      mvp: aWon ? topA : topB,
    });
    g++;
  }

  const winner = wA === 4 ? 'A' : 'B';
  const nG = games.length;
  const winList = (winner === 'A' ? starPerfA : starPerfB).slice().sort((x, y) => y.imp - x.imp);
  const fmvp = winList[0];
  return {
    winner,
    wA,
    wB,
    games,
    mvp: {
      player: fmvp.inst.player,
      verLabel: fmvp.inst.verLabel,
      ppg: (fmvp.pts / nG).toFixed(1),
      rpg: (fmvp.reb / nG).toFixed(1),
      apg: (fmvp.ast / nG).toFixed(1),
    },
  };
}

/* ===================================================
   FRANCHISE & TEAM×YEAR CANDIDATE POOL BUILDERS
   =================================================== */
function rowMatchesCodes(row, codes) {
  const raw = String(row?.[2] || '').toUpperCase();
  if (!raw) return false;
  if (codes.has(raw)) return true;
  if (raw.includes('/')) {
    return raw.split('/').some((part) => codes.has(part));
  }
  return false;
}

function shrunkSeasonRsZ(row) {
  const mp = row?.[4] || 0;
  const lp = row?.[17] || 0;
  const projMp = lp > 0 ? mp / Math.max(0.15, lp) : mp;
  const effMp = lp > 0 ? (0.50 * mp + 0.50 * projMp) : mp;
  const trust = Math.min(1.0, (effMp / (effMp + 550)) * 1.18);
  const rawZ = row?.[12] || 0;
  return rawZ >= 0 ? rawZ * trust : rawZ * Math.max(0.55, trust);
}

function shrunkSeasonStrength(row) {
  const mp = row?.[4] || 0;
  const poMp = row?.[5] || 0;
  const lp = row?.[17] || 0;
  const projMp = lp > 0 ? mp / Math.max(0.15, lp) : mp;
  const effMp = lp > 0 ? (0.50 * mp + 0.50 * projMp) : mp;
  const trust = Math.min(1.0, (effMp / (effMp + 550)) * 1.18);
  const poTrust = poMp > 0 ? Math.min(1.0, poMp / (poMp + 180)) : 0;
  const rawRsZ = row?.[12] || 0;
  const rsZ = rawRsZ >= 0 ? rawRsZ * trust : rawRsZ * Math.max(0.55, trust);
  const fbPoZ = lp > 0 ? Math.min(3.0, rsZ * 0.78) : rsZ * 0.85;
  const rawPoZ = poMp > 0 ? (row?.[14] ?? fbPoZ) : fbPoZ;
  const poZ = poMp > 0 ? (rawPoZ * poTrust + fbPoZ * (1 - poTrust)) : fbPoZ;
  return 0.58 * rsZ + 0.42 * poZ;
}

export function buildFranchiseCandidatePool(franchiseId, franchises, players, excludedIds = new Set()) {
  const fr = franchises.find((f) => f.id === franchiseId);
  const codes = new Set(fr ? [...(fr.codes || []), fr.id] : [franchiseId]);
  const cands = [];
  for (const p of players) {
    if (excludedIds.has(p.id)) continue;
    const matchedSeasons = (p.s || []).filter((row) => rowMatchesCodes(row, codes));
    if (!matchedSeasons.length) continue;
    const teamMp = matchedSeasons.reduce((acc, r) => acc + (r[4] || 0), 0);
    if (teamMp < 400 && matchedSeasons.length < 2) continue;
    // Prefer legitimate rotation/star seasons (>=650 eff MP) so tiny-sample cameos never hijack default bestYear
    const qualified = matchedSeasons.filter((r) => {
      const lp = r[17] || 0;
      const projMp = lp > 0 ? (r[4] || 0) / Math.max(0.15, lp) : (r[4] || 0);
      const effMp = lp > 0 ? (0.50 * (r[4] || 0) + 0.50 * projMp) : (r[4] || 0);
      return effMp >= 650;
    });
    const pickPool = qualified.length ? qualified : matchedSeasons;
    const bestSeason = pickPool.slice().sort((a, b) => shrunkSeasonStrength(b) - shrunkSeasonStrength(a))[0];
    const bestRsZ = shrunkSeasonRsZ(bestSeason);
    const bestFranchisePk = Math.max(12, Math.min(100, 36 + shrunkSeasonStrength(bestSeason) * 14.5));
    cands.push({
      player: p,
      matchedSeasons: matchedSeasons.slice().sort((a, b) => b[0] - a[0]),
      bestYear: bestSeason[0],
      bestRsZ,
      bestFranchisePk: Number(bestFranchisePk.toFixed(1)),
      isTwilightStint: bestFranchisePk < 48,
      teamMp,
    });
  }
  cands.sort((a, b) => {
    const psiA = Array.isArray(a.player.pa) ? a.player.pa[0] : (a.player._psi || 0);
    const psiB = Array.isArray(b.player.pa) ? b.player.pa[0] : (b.player._psi || 0);
    return (b.bestFranchisePk * 0.80 + psiB * 0.20) - (a.bestFranchisePk * 0.80 + psiA * 0.20);
  });
  return cands;
}

export function buildTeamYearCandidatePool(franchiseId, year, franchises, players, excludedIds = new Set()) {
  const fr = franchises.find((f) => f.id === franchiseId);
  const codes = new Set(fr ? [...(fr.codes || []), fr.id] : [franchiseId]);
  const cands = [];
  for (const p of players) {
    if (excludedIds.has(p.id)) continue;
    const row = (p.s || []).find((r) => r[0] === year && rowMatchesCodes(r, codes));
    if (!row) continue;
    cands.push({
      player: p,
      matchedSeasons: [row],
      bestYear: year,
      bestRsZ: shrunkSeasonRsZ(row),
      teamMp: row[4] || 0,
    });
  }
  cands.sort((a, b) => (b.bestRsZ * 14 + b.teamMp / 220) - (a.bestRsZ * 14 + a.teamMp / 220));
  return cands;
}

export function pickValidTeamYearSpin(franchises, players, rng = Math.random, excludeKeys = new Set()) {
  // Pick a random franchise and a year in [1977..2027] where that franchise had >= 5 real players!
  for (let attempt = 0; attempt < 60; attempt++) {
    const fr = franchises[Math.floor(rng() * franchises.length)];
    const yr = 1977 + Math.floor(rng() * 51);
    const key = `${fr.id}_${yr}`;
    if (excludeKeys.has(key)) continue;
    const pool = buildTeamYearCandidatePool(fr.id, yr, franchises, players);
    if (pool.length >= 5) return { tm: fr.id, year: yr };
  }
  return { tm: 'LAL', year: 2001 };
}

/* ===================================================
   FAIR-SPIN PARITY BUCKETS (TIER-MATCHED & SNAKE SHARED WHEEL)
   =================================================== */
let cachedFranchiseTiers = null;
let cachedTeamYearTiers = null;

export function buildFranchiseTierBuckets(franchises, players) {
  if (cachedFranchiseTiers && cachedFranchiseTiers.nFr === franchises.length && cachedFranchiseTiers.nPl === players.length) {
    return cachedFranchiseTiers.buckets;
  }
  const scored = franchises.map((fr) => {
    const pool = buildFranchiseCandidatePool(fr.id, franchises, players);
    const top5 = pool.slice(0, 5);
    const avgTop5Psi = top5.length
      ? top5.reduce((s, c) => s + (Array.isArray(c.player.pa) ? c.player.pa[0] : (c.player._psi || 20)), 0) / top5.length
      : 15;
    return { id: fr.id, score: avgTop5Psi };
  });
  scored.sort((a, b) => b.score - a.score);
  const buckets = [[], [], [], [], []];
  const perTier = Math.max(1, Math.ceil(scored.length / 5));
  scored.forEach((item, idx) => {
    const ti = Math.min(4, Math.floor(idx / perTier));
    buckets[ti].push({ tm: item.id, year: null, tier: ti + 1 });
  });
  cachedFranchiseTiers = { nFr: franchises.length, nPl: players.length, buckets };
  return buckets;
}

export function buildTeamYearTierBuckets(franchises, players) {
  if (cachedTeamYearTiers && cachedTeamYearTiers.nFr === franchises.length && cachedTeamYearTiers.nPl === players.length) {
    return cachedTeamYearTiers.buckets;
  }
  // Single O(seasons) sweep indexing every valid (canonicalFranchise, year) >= 1977
  const codeToCanon = new Map();
  for (const fr of franchises) {
    codeToCanon.set(fr.id, fr.id);
    for (const c of fr.codes || []) codeToCanon.set(String(c).toUpperCase(), fr.id);
  }
  const map = new Map();
  for (const p of players) {
    for (const r of p.s || []) {
      const yr = r[0];
      if (yr < 1977 || yr > 2027) continue;
      const raw = String(r[2] || '').toUpperCase();
      if (!raw) continue;
      const z = shrunkSeasonRsZ(r);
      const seenHere = new Set();
      for (const part of raw.split('/')) {
        const canon = codeToCanon.get(part);
        if (!canon || seenHere.has(canon)) continue;
        seenHere.add(canon);
        const key = `${canon}_${yr}`;
        let arr = map.get(key);
        if (!arr) { arr = []; map.set(key, arr); }
        arr.push(z);
      }
    }
  }
  const valid = [];
  for (const [key, zs] of map.entries()) {
    if (zs.length < 5) continue;
    zs.sort((a, b) => b - a);
    const avg5 = (zs[0] + zs[1] + zs[2] + zs[3] + zs[4]) / 5;
    const [tm, yrStr] = key.split('_');
    valid.push({ tm, year: Number(yrStr), score: avg5 });
  }
  valid.sort((a, b) => b.score - a.score);
  const buckets = [[], [], [], [], []];
  const n = valid.length || 1;
  valid.forEach((item, idx) => {
    const ti = Math.min(4, Math.floor((idx * 5) / n));
    buckets[ti].push({ tm: item.tm, year: item.year, tier: ti + 1 });
  });
  cachedTeamYearTiers = { nFr: franchises.length, nPl: players.length, buckets };
  return buckets;
}

export function createTierSchedule(seed, count = 5) {
  const rng = seededRng(seed);
  // 5-man: exact 1 each of tiers 0..4; 8-man: balanced 2×T1, 2×T2, 2×T3, 1×T4, 1×T5 for 5 starters + 3 bench!
  const arr = count === 8 ? [0, 0, 1, 1, 2, 2, 3, 4] : [0, 1, 2, 3, 4];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function pickTieredSpin(spinRule, tierIdx, franchises, players, rng = Math.random, excludeKeys = new Set()) {
  const buckets = spinRule === 'team_year'
    ? buildTeamYearTierBuckets(franchises, players)
    : buildFranchiseTierBuckets(franchises, players);
  const ti = clamp(Number(tierIdx || 0), 0, 4);
  const bucket = buckets[ti] || [];
  const filtered = bucket.filter((x) => !excludeKeys.has(spinRule === 'team_year' ? `${x.tm}_${x.year}` : x.tm));
  const pool = filtered.length ? filtered : bucket;
  if (!pool.length) {
    return spinRule === 'team_year'
      ? { ...pickValidTeamYearSpin(franchises, players, rng, excludeKeys), tier: ti + 1 }
      : { tm: franchises[0]?.id || 'LAL', year: null, tier: ti + 1 };
  }
  const picked = pool[Math.floor(rng() * pool.length)];
  return { tm: picked.tm, year: picked.year, tier: picked.tier };
}

export function createSharedSnakeSchedule(spinRule, franchises, players, seed, count = 5) {
  const rng = seededRng((seed ^ 0x51a7e) >>> 0);
  const tiers = createTierSchedule(seed, count);
  const used = new Set();
  return tiers.map((ti) => {
    const spin = pickTieredSpin(spinRule, ti, franchises, players, rng, used);
    used.add(spinRule === 'team_year' ? `${spin.tm}_${spin.year}` : spin.tm);
    return spin;
  });
}

/**
 * Evaluate 3-man bench unit (slots 5..7) for talent depth and positional versatility (Guard + Wing + Big).
 */
export function evaluateBenchDepth(bench3, byId) {
  const insts = (bench3 || []).slice(0, 3).map((x) => resolvePlayerInstance(x, byId, { officialBaseline: true })).filter(Boolean);
  if (!insts.length) {
    return { count: 0, benchTalent: 0, hasGuard: false, hasWing: false, hasBig: false, versatilityBonus: 0, benchScore: 0 };
  }
  let hasGuard = false;
  let hasWing = false;
  let hasBig = false;
  let sumPk = 0;
  for (const inst of insts) {
    sumPk += inst.pkScore || 45;
    if (evaluateSlotPositionFit(inst, 'PG').tier === 'natural' || evaluateSlotPositionFit(inst, 'SG').tier === 'natural') hasGuard = true;
    if (evaluateSlotPositionFit(inst, 'SG').tier === 'natural' || evaluateSlotPositionFit(inst, 'SF').tier === 'natural') hasWing = true;
    if (evaluateSlotPositionFit(inst, 'PF').tier === 'natural' || evaluateSlotPositionFit(inst, 'C').tier === 'natural') hasBig = true;
  }
  const benchTalent = sumPk / insts.length;
  const rolesCovered = (hasGuard ? 1 : 0) + (hasWing ? 1 : 0) + (hasBig ? 1 : 0);
  const versatilityBonus = rolesCovered === 3 ? 4.5 : rolesCovered === 2 ? 2.0 : 0;
  return {
    count: insts.length,
    benchTalent: Number(benchTalent.toFixed(1)),
    hasGuard,
    hasWing,
    hasBig,
    versatilityBonus,
    benchScore: Number((benchTalent + versatilityBonus).toFixed(1)),
  };
}

/**
 * Smart Fit-Aware AI GM Bot: supports both 5-man and 8-man (5 Starters + 3 Bench) rosters!
 * Evaluates top 25 candidates + best natural player per open starter slot by `wTal * Talent + wFit * FitIndex`,
 * and drafts positionally balanced high-impact 6th/7th/8th men (Guard + Wing + Big) once starters lock!
 */
export function pickSmartAiDraftMove(currentRoster, candidates, byId, { fitWeight = 0.28, ruleset = 'neutral', lockExactYear = false } = {}) {
  const rosterLen = currentRoster.length >= 8 ? 8 : 5;
  const openStarters = [];
  for (let i = 0; i < 5; i++) if (!currentRoster[i]) openStarters.push(i);
  const openBench = [];
  for (let i = 5; i < rosterLen; i++) if (!currentRoster[i]) openBench.push(i);

  if (!candidates.length || (!openStarters.length && !openBench.length)) return null;

  // Fill starting 5 first (slots 0..4), then build a versatile 3-man bench (slots 5..7)!
  if (openStarters.length) {
    const poolMap = new Map();
    for (const c of candidates.slice(0, 25)) poolMap.set(c.player.id, c);
    for (const slotIdx of openStarters) {
      const slotName = SLOTS_5V5[slotIdx];
      const natHit = candidates.find((c) => {
        const inst = resolvePlayerInstance({ id: c.player.id, ver: c.bestYear }, byId, { officialBaseline: true });
        return inst && evaluateSlotPositionFit(inst, slotName).tier === 'natural';
      });
      if (natHit) poolMap.set(natHit.player.id, natHit);
    }
    const searchList = [...poolMap.values()];

    let bestMove = null;
    let bestScore = -Infinity;
    for (const cand of searchList) {
      const ver = cand.bestYear;
      for (const slotIdx of openStarters) {
        const trial = currentRoster.slice(0, 5);
        trial[slotIdx] = { id: cand.player.id, ver };
        const ev = evaluateLineupFit5v5(trial, byId, ruleset);
        const val = (1 - fitWeight) * ev.rawTalent + fitWeight * ev.fitIndex;
        if (val > bestScore) {
          bestScore = val;
          bestMove = { slotIdx, id: cand.player.id, ver, cand, previewEval: ev };
        }
      }
    }
    return bestMove;
  }

  // Bench phase (slots 5..7): maximize talent + positional coverage (Guard + Wing + Big)
  const targetSlot = openBench[0];
  const curBench = currentRoster.slice(5, 8);
  const curBenchEv = evaluateBenchDepth(curBench, byId);
  const starterEv = evaluateLineupFit5v5(currentRoster.slice(0, 5), byId, ruleset);

  let bestMove = null;
  let bestScore = -Infinity;
  for (const cand of candidates.slice(0, 25)) {
    const ver = cand.bestYear;
    const inst = resolvePlayerInstance({ id: cand.player.id, ver }, byId, { officialBaseline: true });
    if (!inst) continue;
    const trialBench = curBench.slice();
    trialBench[targetSlot - 5] = { id: cand.player.id, ver };
    const nextBenchEv = evaluateBenchDepth(trialBench, byId);
    const covGain = (nextBenchEv.versatilityBonus - curBenchEv.versatilityBonus) * 2.8;
    const score = inst.pkScore + covGain + Math.max(0, inst.dims?.[1] || 0) * 1.4;
    if (score > bestScore) {
      bestScore = score;
      bestMove = { slotIdx: targetSlot, id: cand.player.id, ver, cand, previewEval: starterEv };
    }
  }
  return bestMove;
}

/**
 * Tactical AI Reroll check: if AI is on Starter Pick #4/#5 and every available pick forces a new Hard OOP,
 * burn 1 tactical reroll to hunt a natural positional fit.
 */
export function shouldAiReroll(currentRoster, bestMove, byId, ruleset = 'neutral') {
  if (!bestMove) return true;
  if (bestMove.slotIdx >= 5) return false; // Bench slots accept any natural role without OOP
  const filledStarters = currentRoster.slice(0, 5).filter(Boolean).length;
  if (filledStarters < 3) return false;
  const curEv = evaluateLineupFit5v5(currentRoster.slice(0, 5), byId, ruleset);
  return (bestMove.previewEval?.hardOopCount || 0) > (curEv.hardOopCount || 0);
}
