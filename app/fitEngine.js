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

import { slotFitBonus } from './engine.js';
import {
  SLOTS_5V5,
  getRuleset,
  isNaturalForSlot,
  normalizeSlotEntry,
  resolvePlayerInstance,
} from './sim5v5.js';
import { L, playerShortName } from './i18n.js';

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
    0.32 + 0.25 * Math.max(-0.5, scr) + 0.19 * Math.max(-0.5, ply) + Math.max(0, (inst.ppg - 18) * 0.028),
    0.15,
    1.45
  );

  // Perimeter Gravity / Floor Spacing (0.0 .. 1.0)
  // Carefully separates true perimeter shooters / stretch bigs from interior dunkers (Shaq/Gobert/Ben Wallace)
  // and inefficient high-volume slashers (Iverson/Westbrook) using rTS%, era, rebounding/assist signature, and position.
  const rts = inst.rts || 0;
  let grav;
  if (isBig) {
    const isPureCenter = pos === 'C' || pos === 'C-F';
    const isModernStretchC = isPureCenter && yr >= 2015 && (
      (inst.apg >= 4.2 && rts >= 2.5) ||                // Point-Center perimeter hubs (Jokić, Sabonis)
      (inst.ppg >= 18 && reb < 2.15 && rts >= 2.5)      // Modern stretch-5s (KAT, Wemby, Porziņģis, Embiid)
    );
    const isStretchPF = !isPureCenter && yr >= 1998 && inst.ppg >= 14.5 && rts >= 1.8 && (reb < 2.35 || rts >= 4.5);
    if (isModernStretchC) {
      grav = clamp(0.56 + Math.min(0.28, rts * 0.025) + (inst.apg >= 6 ? 0.08 : 0), 0.56, 0.88);
    } else if (isStretchPF) {
      grav = clamp(0.46 + Math.min(0.38, rts * 0.048) + (yr >= 2010 ? 0.08 : 0), 0.48, 0.88);
    } else {
      // Classic interior post/rim-running bigs (Shaq, Wilt, Kareem, Ben Wallace, Gobert, Duncan, Hakeem)
      grav = clamp(0.10 + (yr >= 2000 && !isPureCenter && inst.ppg >= 15 ? 0.16 : 0) + (inst.apg >= 3.5 && yr >= 2000 ? 0.06 : 0), 0.08, 0.34);
    }
  } else {
    // Guards & Wings: spacing is anchored by efficiency above league average (rTS%) + 3PT era, NOT raw usage
    const eraBase = yr >= 2013 ? 0.42 : yr >= 1995 ? 0.34 : yr >= 1980 ? 0.24 : 0.16;
    grav = eraBase + rts * 0.068;
    if (rts >= 4.5 && yr >= 1990) grav += 0.14;
    if (rts >= 7.5 && yr >= 2000) grav += 0.10;
    if (rts < 1.2) grav -= (1.2 - rts) * 0.07;
    if (scr >= 2.2 && rts < 1.0) grav -= 0.08; // High-volume inefficient ball-dominant slasher
    grav = clamp(grav, 0.08, 1.0);
  }

  // Off-Ball Scalability (OBS): how cleanly this star scales WITHOUT dominating the basketball
  const obs = clamp(
    0.34 + grav * 0.56 + (def >= 1.2 ? 0.14 : 0) - Math.max(0, obd - 0.85) * 0.58 + (rts >= 4.5 && !isBig ? 0.14 : 0),
    0.10,
    1.25
  );

  // Exact Positional Authenticity score for assigned slot (0..1)
  const slot = SLOTS_5V5[slotIdx];
  const natural = isNaturalForSlot(inst.pos, slot, inst.player);
  const bonus = inst.player ? slotFitBonus(inst.player, slot) : 0;
  let posFit = 1.0;
  if (!natural) posFit = bonus > -50 ? 0.58 : 0.22;
  else if (bonus < 0) posFit = 0.84;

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
    isSpacer: grav >= 0.60,
    isNonShooter: grav < 0.35,
    isSlasher: !isBig && scr >= 1.8 && grav < 0.58,
  };
}

/**
 * Detect real historical teammates from p.s ([year, ph, team, ...]).
 */
export function findRealTeammatePairs(starters) {
  const valid = starters.filter((x) => x && x.player && Array.isArray(x.player.s));
  const pairs = [];
  const teamYearSets = valid.map((x) => {
    const s = new Set();
    for (const row of x.player.s) {
      const rawTm = String(row[2] || '').toUpperCase();
      if (!rawTm) continue;
      for (const tm of rawTm.split('/')) {
        if (tm && !['TOT', '2TM', '3TM', '4TM'].includes(tm)) {
          s.add(`${row[0]}_${tm}`);
        }
      }
    }
    return s;
  });

  for (let i = 0; i < valid.length; i++) {
    for (let j = i + 1; j < valid.length; j++) {
      let shared = null;
      let sharedCnt = 0;
      for (const k of teamYearSets[i]) {
        if (teamYearSets[j].has(k)) {
          sharedCnt++;
          if (!shared || k > shared) shared = k;
        }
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
  const totObd = active.reduce((s, x) => s + x.obd, 0) / fillRatio;
  const avgObs = active.reduce((s, x) => s + x.obs, 0) / active.length;
  const isoStars = active.filter((x) => x.obd >= 0.96 && x.obs < 0.62);
  let usageScore = 82;
  if (totObd > 3.55) {
    const excess = totObd - 3.55;
    const rawTax = 16.5 * Math.pow(excess, 1.45) * rsCfg.usageTaxMult;
    // High off-ball scalability dampens ball-dominance clash
    const damp = clamp(1.15 - (avgObs - 0.55) * 0.55, 0.52, 1.25);
    const tax = rawTax * damp;
    usageScore -= tax;
    if (tax >= 5) pushNote('Ball-dominance overlap ("only one ball")', '高球权单打重叠（球权分配拥挤）', -tax * 0.28);
  } else if (complete && totObd < 2.25) {
    const def = 2.25 - totObd;
    const pen = 18 * def;
    usageScore -= pen;
    if (pen >= 5) pushNote('Low on-ball shot creation', '自主持球进攻开发不足', -pen * 0.25);
  }
  if (isoStars.length >= 2) {
    const isoTax = (isoStars.length - 1) * 7.5 * rsCfg.usageTaxMult;
    usageScore -= isoTax;
    pushNote(`${isoStars.length} ball-dominant ISO scorers clash`, `${isoStars.length} 名重持球单打手球权冲突`, -isoTax * 0.25);
  }
  const offBallStars = active.filter((x) => x.obs >= 0.84 && x.scr >= 1.2);
  const engines = active.filter((x) => x.obd >= 0.88 && x.ply >= 1.2);
  if (engines.length >= 1 && offBallStars.length >= 2) {
    usageScore += 11;
    pushNote('Seamless engine + off-ball scaling', '持球引擎 × 无球射手丝滑兼容', +3.2);
  } else if (engines.length >= 1 && offBallStars.length === 1) {
    usageScore += 5;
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
  const oopCount = active.filter((x) => x.posFit < 0.7).length;
  const maxReb = Math.max(...active.map((x) => x.reb));
  const avgReb = active.reduce((s, x) => s + x.reb, 0) / active.length;
  let structScore = avgPosFit * 84 + clamp(maxReb, -0.5, 3.0) * 5.2 + avgReb * 3.5;
  if (oopCount > 0) {
    structScore -= oopCount * 10;
    pushNote(`${oopCount} out-of-position slot${oopCount > 1 ? 's' : ''}`, `${oopCount} 个位置存在强行错位`, -oopCount * 2.6);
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

  // Weighted Fit Index (0..100)
  const fitIndex = clamp(
    0.26 * usageScore +
    0.22 * spacingScore +
    0.22 * defScore +
    0.16 * pmScore +
    0.14 * structScore +
    teammateBonus,
    12,
    100
  );

  // Raw Individual Talent Index (0..100)
  const teamDims = [0, 0, 0, 0, 0];
  for (let d = 0; d < 5; d++) {
    teamDims[d] = active.reduce((s, x) => s + (x.inst.dims[d] || 0), 0) / active.length;
  }
  const avgPk = active.reduce((s, x) => s + x.inst.pkScore, 0) / active.length;
  const avgPsi = active.reduce((s, x) => s + x.inst.psiCost, 0) / active.length;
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
  };
}

/**
 * AXIS 7: Opponent-Aware Matchup & Tactical Counter Evaluator + 7-Game PK Win Probability.
 * `fitWeight`: fraction of outcome driven by Lineup Fit (`0.10` .. `0.45`, default `0.28`).
 */
export function evaluateDraftMatchup(evalA, evalB, { fitWeight = 0.28, ruleset = 'neutral' } = {}) {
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
  const totalPowerA = wTal * evalA.rawTalent + wFit * evalA.fitIndex + evalA.poElevAvg * 2.8 + Math.max(0, counterDeltaA) * counterScale;
  const totalPowerB = wTal * evalB.rawTalent + wFit * evalB.fitIndex + evalB.poElevAvg * 2.8 + Math.max(0, -counterDeltaA) * counterScale;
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
    counterDeltaA: Number(counterDeltaA.toFixed(1)),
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

  const boxGen = (list, won, teamPts) => {
    const starterPtsBudget = teamPts * 0.78;
    const rawW = list.map((r) => Math.max(6, r.inst.ppg) * (0.85 + rng() * 0.30));
    const sumW = rawW.reduce((a, b) => a + b, 0) || 1;
    let best = null;
    list.forEach((r, idx) => {
      const pts = Math.max(4, Math.min(44, Math.round((rawW[idx] / sumW) * starterPtsBudget)));
      const reb = Math.max(1, Math.round(r.inst.rpg * (0.78 + rng() * 0.44)));
      const ast = Math.max(0, Math.round(r.inst.apg * (0.75 + rng() * 0.5)));
      const imp = pts + reb * 1.15 + ast * 1.45 + (r.inst.dims[1] || 0) * 2.2 + (won ? 3 : 0);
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
    const topA = boxGen(starPerfA, aWon, scoreA);
    const topB = boxGen(starPerfB, !aWon, scoreB);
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
  const effMp = lp > 0 ? mp / Math.max(0.15, lp) : mp;
  const trust = Math.min(1.0, (effMp / (effMp + 550)) * 1.18);
  const rawZ = row?.[12] || 0;
  return rawZ >= 0 ? rawZ * trust : rawZ * Math.max(0.55, trust);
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
      const effMp = lp > 0 ? (r[4] || 0) / Math.max(0.15, lp) : (r[4] || 0);
      return effMp >= 650;
    });
    const pickPool = qualified.length ? qualified : matchedSeasons;
    const bestSeason = pickPool.slice().sort((a, b) => shrunkSeasonRsZ(b) - shrunkSeasonRsZ(a))[0];
    const bestRsZ = shrunkSeasonRsZ(bestSeason);
    cands.push({
      player: p,
      matchedSeasons: matchedSeasons.slice().sort((a, b) => b[0] - a[0]),
      bestYear: bestSeason[0],
      bestRsZ,
      teamMp,
    });
  }
  cands.sort((a, b) => {
    const psiA = Array.isArray(a.player.pa) ? a.player.pa[0] : (a.player._psi || 0);
    const psiB = Array.isArray(b.player.pa) ? b.player.pa[0] : (b.player._psi || 0);
    return (b.bestRsZ * 12 + psiB * 0.82) - (a.bestRsZ * 12 + psiA * 0.82);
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

export function pickValidTeamYearSpin(franchises, players, rng = Math.random) {
  // Pick a random franchise and a year in [1977..2027] where that franchise had >= 5 real players!
  for (let attempt = 0; attempt < 40; attempt++) {
    const fr = franchises[Math.floor(rng() * franchises.length)];
    const yr = 1977 + Math.floor(rng() * 51);
    const pool = buildTeamYearCandidatePool(fr.id, yr, franchises, players);
    if (pool.length >= 5) return { tm: fr.id, year: yr };
  }
  return { tm: 'LAL', year: 2001 };
}

/**
 * Smart Fit-Aware AI GM Bot: evaluates candidate × open-slot combinations by incremental
 * `wTal * Talent + wFit * FitIndex` so the AI genuinely builds cohesive championship lineups!
 */
export function pickSmartAiDraftMove(currentRoster5, candidates, byId, { fitWeight = 0.28, ruleset = 'neutral', lockExactYear = false } = {}) {
  const openSlots = [];
  for (let i = 0; i < 5; i++) if (!currentRoster5[i]) openSlots.push(i);
  if (!openSlots.length || !candidates.length) return null;

  let bestMove = null;
  let bestScore = -Infinity;
  const topCands = candidates.slice(0, 14);

  for (const cand of topCands) {
    const ver = cand.bestYear;
    for (const slotIdx of openSlots) {
      const trial = currentRoster5.slice();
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
