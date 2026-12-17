/* NBA PSI v9.0 — Continuous Real-Time 5v5 Full-Game Basketball Simulation Engine
 *
 * Eliminates possession-by-possession teleportation ("瞬移") completely!
 * Drives all 10 players + the basketball continuously at 60 FPS across the full 94-foot (28.6m x 15.2m)
 * regulation hardwood from Q1 12:00 Tip-Off to Q4 00:00 Final Buzzer:
 *
 *  - True Continuous Clocks: Game Clock (12:00 -> 00:00.0) & 24-second Shot Clock (14s on OREB)
 *    advance smoothly at real-time speed multipliers:
 *      * 1x Real-Time (48 real min = 48 game min)
 *      * 2x True Sim  (24 real min = 48 game min — DEFAULT!)
 *      * 4x Fast Flow (12 real min = 48 game min — still 100% continuous!)
 *      * 8x Turbo Sim (6 real min  = 48 game min — still 100% continuous!)
 *
 *  - Zero-Spoiler Shadow-Plan + Frame-Accurate Commit Architecture:
 *    Before each possession begins, we run `stepNextPossession()` on a lightweight deterministic clone
 *    of `g` (~0.04ms) to know the exact `elapsed` game-seconds (7-23s), play type, actors, and shot/rebound
 *    outcome WITHOUT mutating `g`. All 10 players physically run the full multi-beat basketball play
 *    (Inbound -> Full-Court Transition -> Multi-Pass Half-Court Set: P&R / 5-Out Motion / Star ISO / Post-Up
 *    -> Shot / Dunk / Block / Steal / Rebound) using continuous arrive-steering & collision separation.
 *    At the EXACT millisecond the ball hits the net, rim, or defender's hand, `g` commits via the exact
 *    same deterministic `stepNextPossession(g)` -> 100% statistical parity with PSI v1.4 & ZERO spoilers!
 */

import { stepNextPossession } from './pbpEngine.js';
import { L, isZh, playerShortName } from './i18n.js';

export const COURT_LEN = 28.6;
export const COURT_WID = 15.2;
export const HOOP_X = 12.6;
export const HOOP_Y = 3.05;

export const LIVE_SPEED_PRESETS = [
  { mult: 1, label: '1×', subEn: '48m Real', subZh: '48分原速' },
  { mult: 2, label: '2×', subEn: '24m True', subZh: '24分实战' },
  { mult: 4, label: '4×', subEn: '12m Fast', subZh: '12分快节奏' },
  { mult: 8, label: '8×', subEn: '6m Turbo', subZh: '6分极速流' },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smootherstep(t) {
  const u = clamp(t, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
}

function hashSigned(seed) {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

function shortNm(p) {
  return playerShortName(p?.player || p?.nameEn || p?.name || '');
}

/**
 * Lightweight, 100% deterministic shadow clone of LiveGameState `g` (~0.04ms).
 * Lets us preview the exact possession script & duration without touching live `g`.
 */
export function cloneGameStateForPlan(g) {
  const clonePlayer = (p) => ({
    ...p,
    stats: { ...p.stats },
  });
  return {
    ...g,
    quarterScoresA: g.quarterScoresA.slice(),
    quarterScoresB: g.quarterScoresB.slice(),
    teamStatsA: { ...g.teamStatsA },
    teamStatsB: { ...g.teamStatsB },
    coachA: { ...g.coachA },
    coachB: { ...g.coachB },
    playersA: g.playersA.map(clonePlayer),
    playersB: g.playersB.map(clonePlayer),
    timeline: [],
    events: [],
  };
}

function getOnCourt(g, side) {
  const list = side === 'A' ? g.playersA : g.playersB;
  return list.filter((p) => p.onCourtSlot >= 0).sort((a, b) => a.onCourtSlot - b.onCourtSlot);
}

// Base half-court offensive spots attacking RIGHT hoop (+12.6, 0). Mirror X by `sgn` (-1 for Team B attacking left).
const HALF_COURT_SETS = {
  balanced: [
    [3.4, 0.0],    // 0: PG top
    [6.1, -5.4],   // 1: SG left wing
    [10.8, 6.0],   // 2: SF right corner
    [7.4, 2.8],    // 3: PF high elbow
    [10.4, -1.6],  // 4: C dunker spot
  ],
  pnr: [
    [4.2, -1.6],   // 0: PG top-left slot
    [10.9, -6.1],  // 1: SG weak corner
    [10.9, 6.1],   // 2: SF strong corner
    [6.4, 4.6],    // 3: PF opposite wing
    [6.0, -0.7],   // 4: C setting high screen!
  ],
  motion: [
    [3.2, 0.0],    // 0: PG top initiator
    [5.8, -5.6],   // 1: SG left wing 3
    [5.8, 5.6],    // 2: SF right wing 3
    [11.0, -6.2],  // 3: PF left corner 3
    [11.0, 6.2],   // 4: C right corner 3
  ],
  iso: [
    [4.8, -0.4],   // 0: PG/ISO top
    [11.1, -6.3],  // 1: SG cleared corner
    [11.1, 6.3],   // 2: SF cleared corner
    [5.2, 5.6],    // 3: PF cleared weak wing
    [10.2, 2.6],   // 4: C weak dunker spot
  ],
  post: [
    [4.0, 1.4],    // 0: PG entry guard
    [6.0, -5.2],   // 1: SG weak wing
    [10.8, 6.0],   // 2: SF corner reliever
    [8.2, -2.8],   // 3: PF high-low cutter
    [9.8, 2.4],    // 4: C deep low-block post seal
  ],
  transition: [
    [6.8, 0.0],    // 0: PG middle push
    [9.4, -4.8],   // 1: SG left lane fill
    [9.6, 4.8],    // 2: SF right lane fill
    [4.2, -2.0],   // 3: PF trailer
    [2.6, 1.6],    // 4: C rim-runner
  ],
  ft: [
    [7.8, 0.0],    // 0: Shooter at FT stripe
    [2.0, -2.6],   // 1: Guard back
    [2.0, 2.6],    // 2: Wing back
    [9.9, -2.2],   // 3: Top lane rebounder
    [9.9, 2.2],    // 4: Bottom lane rebounder
  ],
};

function resolveShotSpot(ev, sgn, seed) {
  const jx = hashSigned(seed * 3 + 1) * 0.65;
  const jz = hashSigned(seed * 5 + 2) * 0.85;
  const z = ev?.zone || (ev?.type === 'made_3' ? 'three' : ev?.type === 'dunk' ? 'rim' : 'mid');
  if (ev?.type === 'ft') return { x: sgn * 7.8, z: 0 };
  if (ev?.type === 'dunk' || z === 'rim') {
    return { x: sgn * clamp(11.0 + jx * 0.3, 10.2, 11.7), z: clamp(jz * 1.15, -1.6, 1.6) };
  }
  if (z === 'three' || ev?.type === 'made_3') {
    const spots = [
      [4.1, 0.0],
      [5.7, -5.4],
      [5.7, 5.4],
      [11.2, -6.3],
      [11.2, 6.3],
    ];
    const p = spots[Math.abs(seed) % spots.length];
    return { x: sgn * (p[0] + jx * 0.25), z: clamp(p[1] + jz * 0.35, -6.5, 6.5) };
  }
  const mid = [
    [7.5, -2.9],
    [7.5, 2.9],
    [9.3, -4.2],
    [9.3, 4.2],
  ];
  const p = mid[Math.abs(seed) % mid.length];
  return { x: sgn * (p[0] + jx * 0.35), z: clamp(p[1] + jz * 0.45, -5.8, 5.8) };
}

function estimatePlayerMaxSpeed(p, isFastbreak = false) {
  const slot = p?.onCourtSlot ?? 2;
  const base = slot === 0 ? 7.6 : slot === 1 ? 7.4 : slot === 2 ? 7.0 : slot === 3 ? 6.5 : 6.0;
  const staFactor = 0.85 + 0.15 * clamp((p?.stamina ?? 100) / 100, 0.2, 1.0);
  return base * staFactor * (isFastbreak ? 1.24 : 1.0);
}

/**
 * Create a persistent Continuous Real-Time 5v5 Match Simulation Controller for LiveGameState `g`.
 */
export function createLiveMatchSim(g, {
  speedMult = 2,
  onCommitPossession = null,
  onVisualEvent = null,
  onQuarterBreak = null,
  onGameFinished = null,
} = {}) {
  const sim = {
    g,
    speedMult: Number(speedMult) || 2,
    playing: false,
    disposed: false,

    // Continuous smooth clocks (displayed at 10Hz on HUD without jumping!)
    displayQuarter: g.quarter || 1,
    displayClockSec: g.clockSec ?? 720,
    displayShotClock: g._isSecondChancePoss ? 14 : 24,

    // Continuous live actor entities: Map<playerId, ActorState>
    actors: new Map(),

    // Continuous live 3D basketball physics state
    ball: {
      x: 0,
      y: 1.15,
      z: 0,
      spinX: 0,
      spinZ: 0,
      mode: 'held', // 'held' | 'dribble' | 'pass' | 'shot' | 'dunk' | 'swish_drop' | 'rim_bounce' | 'block_deflect' | 'tipoff'
      carrierId: null,
      dribblePhase: 0,
      passFrom: null,
      passTo: null,
      shotArc: null, // { start, end, peakY, color, isThree, isGreen }
    },

    // Current live multi-beat possession script
    activePoss: null,
    // Remember where/how the previous possession ended so Possession N+1 starts seamlessly with ZERO teleport!
    lastEndContext: {
      reason: g.possCount === 0 ? 'tipoff' : 'made',
      holderId: null,
      x: 0,
      z: 0,
    },
    // Brief real-time pause between quarters (e.g. 1.5s real time at quarter horn)
    quarterBreakRealTimer: 0,

    // Live play-by-play micro-ticker (updates mid-possession as the play develops!)
    liveStatusEn: '',
    liveStatusZh: '',
    livePlayKey: 'tipoff',
    liveOffSide: g.possession || 'A',
    liveActorId: null,

    // Pending visual one-shot triggers consumed by Arena3D / SimCast2D / Audio
    pendingFx: [],
    // Saved newly queued play calls if user clicks a Play Card mid-possession
    _midPossUserQueueA: undefined,
    _midPossUserQueueB: undefined,

    onCommitPossession,
    onVisualEvent,
    onQuarterBreak,
    onGameFinished,
  };

  function emitFx(fx) {
    sim.pendingFx.push(fx);
    sim.onVisualEvent?.(fx);
  }

  /**
   * Ensure all 10 on-court players have continuous physics actors; new subs jog in smoothly from bench!
   */
  function syncActorsWithLineups(initialSnap = false) {
    const onA = getOnCourt(sim.g, 'A');
    const onB = getOnCourt(sim.g, 'B');
    const all = [...onA.map((p) => ({ p, side: 'A' })), ...onB.map((p) => ({ p, side: 'B' }))];
    const activeSet = new Set(all.map((x) => x.p.id));

    for (const id of sim.actors.keys()) {
      if (!activeSet.has(id)) sim.actors.delete(id);
    }

    const isTipStart = sim.g.possCount === 0 && sim.g.quarter === 1;
    all.forEach(({ p, side }, idx) => {
      const slot = clamp(p.onCourtSlot ?? (idx % 5), 0, 4);
      let act = sim.actors.get(p.id);
      if (!act) {
        let sx, sz;
        if (initialSnap) {
          if (isTipStart) {
            const tipSpots = [[-3.4, 0], [-2.1, -3.7], [-2.1, 3.7], [-1.5, -1.9], [-0.75, 0]];
            const ts = tipSpots[slot];
            sx = side === 'A' ? ts[0] : -ts[0];
            sz = ts[1];
          } else {
            const offSide = sim.g.possession || 'A';
            const sgn = offSide === 'A' ? 1 : -1;
            const base = HALF_COURT_SETS.balanced[slot];
            if (side === offSide) {
              sx = sgn * base[0];
              sz = base[1];
            } else {
              sx = sgn * base[0] + (sgn * HOOP_X - sgn * base[0]) * 0.25;
              sz = base[1] * 0.78;
            }
          }
        } else {
          // Brand-new substitution! Spawn cleanly at team bench sideline and jog onto the hardwood!
          sx = side === 'A' ? -4.2 : 4.2;
          sz = -7.35;
        }
        act = {
          id: p.id,
          player: p,
          side,
          slot,
          x: sx,
          z: sz,
          y: 0,
          vx: 0,
          vz: 0,
          vy: 0,
          targetX: sx,
          targetZ: sz,
          airArc: null,
          maxSpeed: estimatePlayerMaxSpeed(p),
          isHot: (p.hotStreak || 0) >= 2,
          stamina: p.stamina ?? 100,
        };
        sim.actors.set(p.id, act);
      } else {
        act.player = p;
        act.side = side;
        act.slot = slot;
        act.isHot = (p.hotStreak || 0) >= 2;
        act.stamina = p.stamina ?? 100;
        act.maxSpeed = estimatePlayerMaxSpeed(p);
      }
    });
  }

  /**
   * Compute realistic defensive positions for all 5 defenders given offensive target spots & Coach Defensive Scheme!
   */
  function assignDefensiveTargets(targetsMap, offList, defList, hoopX, defScheme, ballHandlerId, shooterId, playKey, isTransition) {
    const sgn = Math.sign(hoopX) || 1;
    defList.forEach((d, idx) => {
      const slot = clamp(d.onCourtSlot ?? idx, 0, 4);
      let matchOff = offList.find((o) => o.onCourtSlot === slot) || offList[idx] || offList[0];

      // In Switch-All on Pick & Roll, PG & C physically swap defensive matchups!
      if (defScheme === 'switch_all' && playKey === 'pnr' && !isTransition) {
        if (slot === 0) matchOff = offList[4] || matchOff;
        else if (slot === 4) matchOff = offList[0] || matchOff;
      }

      const op = targetsMap.get(matchOff.id) || { x: sgn * 6, z: 0 };
      let dx, dz;

      if (isTransition) {
        // Transition defense: prioritize protecting the paint first, then fanning out!
        const paintPull = slot >= 3 ? 0.44 : 0.32;
        dx = op.x + (hoopX - op.x) * paintPull;
        dz = op.z * 0.72;
      } else if (defScheme === 'drop' && slot === 4) {
        // Drop Coverage: Center protects the restricted paint & rim!
        dx = sgn * 10.6;
        dz = clamp(op.z * 0.45, -2.0, 2.0);
      } else if (defScheme === 'blitz' && (matchOff.id === ballHandlerId || (slot === 4 && playKey === 'pnr'))) {
        // Blitz / Trap: Hedge aggressively onto the ball handler!
        const bh = targetsMap.get(ballHandlerId) || op;
        dx = bh.x + (hoopX - bh.x) * 0.14;
        dz = bh.z + (slot === 4 ? (bh.z >= 0 ? -0.95 : 0.95) : 0);
      } else if (defScheme === 'zone23') {
        // Classic 2-3 Zone shell shifts dynamically toward the ball!
        const bh = targetsMap.get(ballHandlerId) || { x: sgn * 5, z: 0 };
        const shiftZ = clamp(bh.z * 0.25, -1.6, 1.6);
        const zoneSpots = [
          [6.2, -2.4 + shiftZ],
          [6.2, 2.4 + shiftZ],
          [10.2, -4.4 + shiftZ * 0.7],
          [10.2, 4.4 + shiftZ * 0.7],
          [10.8, shiftZ * 0.5],
        ];
        dx = sgn * zoneSpots[slot][0];
        dz = clamp(zoneSpots[slot][1], -6.5, 6.5);
      } else {
        // Tight Man-to-Man shading between offensive player and basket!
        const shade = matchOff.id === ballHandlerId || matchOff.id === shooterId ? 0.17 : 0.27;
        dx = op.x + (hoopX - op.x) * shade;
        dz = op.z + (0 - op.z) * (shade * 0.88);
      }

      targetsMap.set(d.id, {
        x: clamp(dx, -13.1, 13.1),
        z: clamp(dz, -6.7, 6.7),
      });
    });
  }

  /**
   * Build the complete multi-beat continuous basketball choreography for the upcoming possession!
   */
  function planNextPossession(overrides = null) {
    if (sim.g.finished) {
      sim.activePoss = null;
      return null;
    }
    syncActorsWithLineups(false);

    // Handle exact quarter-end edge (when clockSec already reached 0)
    if (sim.g.clockSec <= 0) {
      stepNextPossession(sim.g);
      sim.displayQuarter = sim.g.quarter;
      sim.displayClockSec = sim.g.clockSec;
      sim.displayShotClock = 24;
      sim.lastEndContext = { reason: 'quarter_start', holderId: null, x: 0, z: 0 };
      sim.onCommitPossession?.(sim.g, { isQuarterEvent: true });
      if (sim.g.finished) {
        sim.playing = false;
        sim.onGameFinished?.(sim.g);
        return null;
      }
      // Pause briefly (1.2s real time) so user sees quarter horn banner cleanly!
      sim.quarterBreakRealTimer = 1.25;
      sim.onQuarterBreak?.(sim.g);
      return null;
    }

    // 1. Run deterministic shadow step to discover the true possession duration, playType & actors!
    const savedQueueA = sim.g.queuedPlayA;
    const savedQueueB = sim.g.queuedPlayB;
    const shadow = cloneGameStateForPlan(sim.g);
    const startClock = sim.g.clockSec;
    const startQuarter = sim.g.quarter;
    const wasSecondChance = Boolean(sim.g._isSecondChancePoss);
    const prevPossSide = sim.g.possession || 'A';

    stepNextPossession(shadow, overrides);

    const newEvents = shadow.events || [];
    // Pick the primary basketball action event from the emitted events (prefer shot/dunk/miss/steal/block/and1/ft/foul/tov)
    const primaryEv =
      newEvents.find((e) => ['dunk', 'made_3', 'made_2', 'and1', 'block', 'steal', 'miss', 'oreb', 'tov', 'ft', 'foul'].includes(e.type))
      || newEvents[newEvents.length - 1]
      || null;

    const quarterEndedThisPoss = shadow.quarter !== startQuarter || shadow.finished || shadow.clockSec <= 0;
    const endClock = shadow.quarter !== startQuarter ? 0 : shadow.clockSec;
    const rawElapsed = Math.max(2.2, startClock - endClock);
    const totalGameDur = clamp(rawElapsed, 2.2, 24.0);

    const offSide = primaryEv?.offSide || prevPossSide;
    const defSide = offSide === 'A' ? 'B' : 'A';
    const sgn = offSide === 'A' ? 1 : -1; // +1 = Team A attacking RIGHT hoop (+12.6), -1 = Team B attacking LEFT hoop (-12.6)
    const hoopX = sgn * HOOP_X;
    const ownBaselineX = -sgn * 13.75;

    const offList = getOnCourt(sim.g, offSide);
    const defList = getOnCourt(sim.g, defSide);
    const defCoach = defSide === 'A' ? sim.g.coachA : sim.g.coachB;
    const defScheme = defCoach?.defense || 'man';

    const pg = offList[0];
    const sg = offList[1] || pg;
    const sf = offList[2] || sg;
    const pf = offList[3] || sf;
    const big = offList[4] || pf;

    const shooter = offList.find((p) => p.id === primaryEv?.shooterId) || pg;
    const assister = offList.find((p) => p.id === primaryEv?.assisterId && p.id !== shooter.id) || null;
    const defender = defList.find((p) => p.id === primaryEv?.defenderId) || defList[clamp(shooter.onCourtSlot ?? 0, 0, 4)] || defList[0];
    const all10 = [...offList, ...defList];
    const rebounder = all10.find((p) => p.id === primaryEv?.rebounderId) || defList[4] || defList[0];

    const playKey = primaryEv?.type === 'ft'
      ? 'ft'
      : (primaryEv?.playType && HALF_COURT_SETS[primaryEv.playType] ? primaryEv.playType : 'balanced');
    const isFastbreak = Boolean(primaryEv?.isFastbreak || playKey === 'transition');
    const possSeed = (sim.g.possCount + 1) * 37 + startQuarter * 13;
    const shotSpot = resolveShotSpot(primaryEv, sgn, possSeed);

    // Helper to clone a half-court formation map for a beat
    const makeHalfCourtTargets = (setKey, tweaks = null, handlerId = pg.id, isTrans = false) => {
      const m = new Map();
      const tmpl = HALF_COURT_SETS[setKey] || HALF_COURT_SETS.balanced;
      offList.forEach((p, i) => {
        const sl = clamp(p.onCourtSlot ?? i, 0, 4);
        const b = tmpl[sl];
        let x = sgn * b[0] + hashSigned(possSeed + sl * 11) * 0.42;
        let z = b[1] + hashSigned(possSeed + sl * 17) * 0.45;
        if (tweaks && tweaks.has(p.id)) {
          const tw = tweaks.get(p.id);
          x = tw.x;
          z = tw.z;
        }
        m.set(p.id, { x: clamp(x, -13.4, 13.4), z: clamp(z, -6.8, 6.8) });
      });
      assignDefensiveTargets(m, offList, defList, hoopX, defScheme, handlerId, shooter.id, setKey, isTrans);
      return m;
    };

    // Build chronological multi-beat timeline summing cleanly to `totalGameDur` game seconds!
    const beats = [];
    const addBeat = (beat) => {
      if (beat.dur > 0.05) beats.push(beat);
    };

    const isOpeningTip = sim.lastEndContext.reason === 'tipoff' && sim.g.possCount === 0;
    const evType = primaryEv?.type || 'made_2';
    const isMade = ['made_3', 'made_2', 'dunk', 'and1'].includes(evType);
    const isMiss = ['miss', 'oreb'].includes(evType);
    const isBlock = evType === 'block';
    const isSteal = evType === 'steal';
    const isFt = evType === 'ft';
    const isFoulOnly = evType === 'foul';
    const isTov = evType === 'tov';

    // Reserve clean durations for End Finish + Aftermath so every single play finishes organically!
    const finishDur = isFt ? 1.45 : evType === 'dunk' ? 1.05 : isMade || isMiss ? 1.35 : isBlock ? 1.25 : isSteal ? 0.95 : 0.90;
    const aftermathDur = isMade ? 1.05 : isMiss || isBlock ? 1.00 : 0.55;
    const actionBudget = Math.max(0.9, totalGameDur - finishDur - aftermathDur);

    // Track who currently holds the ball across beats
    let ballHolder = pg;

    // --- OPENING TIP-OFF CEREMONY (Q1 12:00) ---
    if (isOpeningTip) {
      const tipTargets = new Map();
      const tipSpots = [[-3.8, 0], [-2.2, -3.7], [-2.2, 3.7], [-1.5, -1.9], [-0.72, 0]];
      offList.forEach((p, i) => {
        const t = tipSpots[clamp(p.onCourtSlot ?? i, 0, 4)];
        tipTargets.set(p.id, { x: -sgn * Math.abs(t[0]), z: t[1] });
      });
      defList.forEach((p, i) => {
        const t = tipSpots[clamp(p.onCourtSlot ?? i, 0, 4)];
        tipTargets.set(p.id, { x: sgn * Math.abs(t[0]), z: t[1] });
      });
      addBeat({
        kind: 'tipoff',
        dur: Math.min(1.8, actionBudget * 0.24),
        targets: tipTargets,
        centerAId: offList[4]?.id || offList[0]?.id,
        centerBId: defList[4]?.id || defList[0]?.id,
        winnerId: pg.id,
        statusEn: `Jump ball at center court — ${shortNm(offList[4] || pg)} taps it to ${shortNm(pg)}!`,
        statusZh: `中圈跳球开战！${shortNm(offList[4] || pg)} 赢得跳球拍给 ${shortNm(pg)}！`,
      });
    }

    const usedTip = isOpeningTip ? (beats[0]?.dur || 0) : 0;
    let remBudget = Math.max(0.6, actionBudget - usedTip);

    // --- BEAT 1: INBOUND OR TRANSITION OUTLET (skipped on OREB & Opening Tip) ---
    if (!isOpeningTip && !wasSecondChance && !isFt && remBudget >= 2.4) {
      const needBaselineInbound = ['made', 'ft', 'tov', 'foul', 'quarter_start'].includes(sim.lastEndContext.reason);
      if (needBaselineInbound) {
        const inbounder = big.id !== pg.id ? big : pf;
        const inbDur = clamp(remBudget * 0.16, 0.9, 1.6);
        const inbTargets = new Map();
        // Inbounder steps cleanly behind own baseline; PG comes back to receive; teammates jog upcourt
        inbTargets.set(inbounder.id, { x: ownBaselineX, z: -1.4 });
        inbTargets.set(pg.id, { x: -sgn * 10.6, z: -0.6 });
        offList.forEach((p, i) => {
          if (p.id === inbounder.id || p.id === pg.id) return;
          const laneZ = i === 1 ? -4.8 : i === 2 ? 4.8 : 1.6;
          inbTargets.set(p.id, { x: -sgn * (4.2 - i * 1.1), z: laneZ });
        });
        // Defenders jog back past midcourt into transition shell
        defList.forEach((d, i) => {
          const laneZ = i === 0 ? -0.5 : i === 1 ? -4.2 : i === 2 ? 4.2 : i === 3 ? -2.0 : 1.4;
          inbTargets.set(d.id, { x: sgn * (4.0 + i * 1.1), z: laneZ });
        });
        addBeat({
          kind: 'inbound',
          dur: inbDur,
          fromId: inbounder.id,
          toId: pg.id,
          targets: inbTargets,
          statusEn: `${shortNm(inbounder)} inbounds cleanly to ${shortNm(pg)}`,
          statusZh: `${shortNm(inbounder)} 底线发球交给 ${shortNm(pg)}`,
        });
        remBudget -= inbDur;
        ballHolder = pg;
      } else if (sim.lastEndContext.holderId && sim.lastEndContext.holderId !== pg.id && offList.some((p) => p.id === sim.lastEndContext.holderId)) {
        // Real Live Outlet Pass straight from the Rebounder/Stealer to PG pushing upcourt!
        const outletFrom = offList.find((p) => p.id === sim.lastEndContext.holderId);
        const outDur = clamp(remBudget * 0.14, 0.75, 1.3);
        const outTargets = new Map();
        const actFrom = sim.actors.get(outletFrom.id);
        outTargets.set(outletFrom.id, { x: actFrom ? actFrom.x : -sgn * 10.5, z: actFrom ? actFrom.z : 0 });
        outTargets.set(pg.id, { x: -sgn * 4.5, z: -1.2 });
        offList.forEach((p, i) => {
          if (p.id === outletFrom.id || p.id === pg.id) return;
          outTargets.set(p.id, { x: sgn * (isFastbreak ? 4.5 : 1.0), z: i === 1 ? -5.2 : i === 2 ? 5.2 : 1.8 });
        });
        defList.forEach((d, i) => {
          outTargets.set(d.id, { x: sgn * (isFastbreak ? 3.5 + i * 0.9 : 5.5 + i * 0.8), z: (i - 2) * 2.1 });
        });
        addBeat({
          kind: 'pass',
          dur: outDur,
          fromId: outletFrom.id,
          toId: pg.id,
          targets: outTargets,
          isFastbreak,
          statusEn: isFastbreak
            ? `Outlet pass from ${shortNm(outletFrom)} to ${shortNm(pg)} — FASTBREAK!`
            : `${shortNm(outletFrom)} fires the outlet pass to ${shortNm(pg)}`,
          statusZh: isFastbreak
            ? `${shortNm(outletFrom)} 长传一传给 ${shortNm(pg)} —— 快攻推进！`
            : `${shortNm(outletFrom)} 出球给 ${shortNm(pg)} 组织反击`,
        });
        remBudget -= outDur;
        ballHolder = pg;
      }
    }

    // --- BEAT 2: FULL-COURT TRANSITION BRING-UP (skipped on OREB & Free Throws) ---
    if (!wasSecondChance && !isFt && remBudget >= 1.5) {
      const advDur = isFastbreak
        ? clamp(remBudget * 0.62, 1.6, 3.2)
        : clamp(remBudget * 0.34, 2.0, 4.0);
      const transTweaks = new Map();
      if (isFastbreak) {
        // Fastbreak: handler pushes aggressively right into attack range while wings sprint wide!
        const attacker = shooter;
        transTweaks.set(ballHolder.id, { x: sgn * 6.8, z: ballHolder.id === attacker.id ? shotSpot.z * 0.45 : -0.8 });
        if (attacker.id !== ballHolder.id) {
          transTweaks.set(attacker.id, { x: sgn * 8.8, z: shotSpot.z });
        }
      } else {
        transTweaks.set(ballHolder.id, { x: sgn * 3.1, z: -0.4 });
      }
      const advTargets = makeHalfCourtTargets(isFastbreak ? 'transition' : playKey, transTweaks, ballHolder.id, true);
      addBeat({
        kind: 'dribble',
        dur: advDur,
        carrierId: ballHolder.id,
        targets: advTargets,
        isFastbreak,
        statusEn: isFastbreak
          ? `${shortNm(ballHolder)} pushes full-throttle in transition!`
          : `${shortNm(ballHolder)} brings it across half-court`,
        statusZh: isFastbreak
          ? `${shortNm(ballHolder)} 全速推进转换快攻！`
          : `${shortNm(ballHolder)} 稳健运球推进过半场`,
      });
      remBudget -= advDur;
    }

    // --- BEAT 3: AUTHENTIC MULTI-BEAT HALF-COURT TACTICAL PLAY EXECUTION ---
    if (isFt) {
      // Players smoothly jog to regulation Free Throw lane slots!
      const ftTweaks = new Map();
      ftTweaks.set(shooter.id, { x: sgn * 7.8, z: 0 });
      const ftTargets = makeHalfCourtTargets('ft', ftTweaks, shooter.id, false);
      addBeat({
        kind: 'dribble',
        dur: Math.max(1.0, remBudget),
        carrierId: shooter.id,
        targets: ftTargets,
        statusEn: `${shortNm(shooter)} steps to the free-throw line`,
        statusZh: `${shortNm(shooter)} 站上罚球线准备罚球`,
      });
      ballHolder = shooter;
      remBudget = 0;
    } else if (remBudget >= 0.9) {
      const secondaryPasser = assister || (pg.id !== shooter.id ? pg : (sg.id !== shooter.id ? sg : sf));
      const wingBuddy = offList.find((p) => p.id !== ballHolder.id && p.id !== shooter.id) || sg;

      // If plenty of shot clock remains (> 5.5s), add an authentic perimeter swing / reversal beat first!
      if (remBudget >= 5.2 && !isFastbreak && wingBuddy.id !== ballHolder.id) {
        const swingDur = clamp(remBudget * 0.28, 1.3, 2.4);
        const swingTargets = makeHalfCourtTargets(playKey, null, wingBuddy.id, false);
        addBeat({
          kind: 'pass',
          dur: Math.min(0.75, swingDur * 0.45),
          fromId: ballHolder.id,
          toId: wingBuddy.id,
          targets: swingTargets,
          statusEn: `${shortNm(ballHolder)} swings it to ${shortNm(wingBuddy)} on the wing`,
          statusZh: `${shortNm(ballHolder)} 弧顶转移球给侧翼的 ${shortNm(wingBuddy)}`,
        });
        addBeat({
          kind: 'dribble',
          dur: Math.max(0.55, swingDur - Math.min(0.75, swingDur * 0.45)),
          carrierId: wingBuddy.id,
          targets: swingTargets,
          statusEn: `${shortNm(wingBuddy)} probes the defense as teammates cut`,
          statusZh: `${shortNm(wingBuddy)} 侧翼观察队友无球跑位`,
        });
        ballHolder = wingBuddy;
        remBudget -= swingDur;
      }

      // Now execute the signature Tactical Play Set (`pnr` / `motion` / `iso` / `post` / `balanced`)!
      if (playKey === 'pnr' && remBudget >= 1.4) {
        const screener = big.id !== ballHolder.id ? big : pf;
        const pnrHandler = secondaryPasser.id !== screener.id ? secondaryPasser : ballHolder;
        if (ballHolder.id !== pnrHandler.id && remBudget >= 2.2) {
          const t0 = makeHalfCourtTargets('pnr', null, pnrHandler.id, false);
          addBeat({
            kind: 'pass',
            dur: 0.65,
            fromId: ballHolder.id,
            toId: pnrHandler.id,
            targets: t0,
            statusEn: `${shortNm(ballHolder)} resets up top to ${shortNm(pnrHandler)}`,
            statusZh: `${shortNm(ballHolder)} 回传弧顶交由 ${shortNm(pnrHandler)} 发动挡拆`,
          });
          ballHolder = pnrHandler;
          remBudget -= 0.65;
        }
        // Step A: Screener sprints to top-of-key screen; handler curls tight off screen!
        const screenDur = clamp(remBudget * 0.56, 1.1, 3.0);
        const screenTw = new Map();
        screenTw.set(ballHolder.id, { x: sgn * 6.8, z: -0.4 });
        screenTw.set(screener.id, { x: sgn * 5.6, z: -1.35 });
        const tScreen = makeHalfCourtTargets('pnr', screenTw, ballHolder.id, false);
        addBeat({
          kind: 'dribble',
          dur: screenDur,
          carrierId: ballHolder.id,
          targets: tScreen,
          statusEn: `${shortNm(screener)} sets the high ball-screen — ${shortNm(ballHolder)} turns the corner!`,
          statusZh: `${shortNm(screener)} 上提掩护！${shortNm(ballHolder)} 借挡拆加速绕过防守！`,
        });
        remBudget -= screenDur;

        // Step B: Roller dives hard to rim / shooter floats to shotSpot; pocket pass or kick-out!
        const rollTw = new Map();
        rollTw.set(screener.id, { x: sgn * 10.6, z: -0.5 });
        rollTw.set(shooter.id, { x: shotSpot.x, z: shotSpot.z });
        const tRoll = makeHalfCourtTargets('pnr', rollTw, shooter.id, false);
        if (ballHolder.id !== shooter.id) {
          addBeat({
            kind: 'pass',
            dur: clamp(remBudget, 0.65, 1.4),
            fromId: ballHolder.id,
            toId: shooter.id,
            targets: tRoll,
            statusEn: `${shortNm(ballHolder)} fires the pocket pass to ${shortNm(shooter)}!`,
            statusZh: `${shortNm(ballHolder)} 击地妙传找到顺下/空位的 ${shortNm(shooter)}！`,
          });
          ballHolder = shooter;
        } else {
          addBeat({
            kind: 'dribble',
            dur: Math.max(0.6, remBudget),
            carrierId: shooter.id,
            targets: tRoll,
            statusEn: `${shortNm(shooter)} snakes off the screen into open space!`,
            statusZh: `${shortNm(shooter)} 借挡拆蛇形突破创造出手空间！`,
          });
        }
        remBudget = 0;
      } else if (playKey === 'post' && remBudget >= 1.4) {
        // Post Entry Pass + Physical Low-Block Backdown!
        const entryPasser = ballHolder.id !== shooter.id ? ballHolder : pg;
        const postEntryTw = new Map();
        postEntryTw.set(shooter.id, { x: sgn * 9.5, z: shotSpot.z >= 0 ? 2.6 : -2.6 });
        postEntryTw.set(entryPasser.id, { x: sgn * 5.6, z: shotSpot.z >= 0 ? 4.4 : -4.4 });
        const tEntry = makeHalfCourtTargets('post', postEntryTw, entryPasser.id, false);
        if (ballHolder.id !== shooter.id) {
          const pDur = clamp(remBudget * 0.42, 0.7, 1.4);
          addBeat({
            kind: 'pass',
            dur: pDur,
            fromId: ballHolder.id,
            toId: shooter.id,
            targets: tEntry,
            statusEn: `Entry pass into ${shortNm(shooter)} sealed deep on the low block!`,
            statusZh: `精准吊传内线！${shortNm(shooter)} 低位要位背身接球！`,
          });
          ballHolder = shooter;
          remBudget -= pDur;
        }
        const backTw = new Map();
        backTw.set(shooter.id, { x: shotSpot.x, z: shotSpot.z });
        const tBack = makeHalfCourtTargets('post', backTw, shooter.id, false);
        addBeat({
          kind: 'dribble',
          dur: Math.max(0.7, remBudget),
          carrierId: shooter.id,
          targets: tBack,
          isIsoWeave: true,
          statusEn: `${shortNm(shooter)} backs down ${shortNm(defender)} in the paint!`,
          statusZh: `${shortNm(shooter)} 背身强顶 ${shortNm(defender)} 往篮下凿击！`,
        });
        remBudget = 0;
      } else if (playKey === 'iso' && remBudget >= 1.2) {
        // Star ISO Clearout -> Crossover Size-Up -> Attack!
        if (ballHolder.id !== shooter.id && remBudget >= 1.8) {
          const tIsoPass = makeHalfCourtTargets('iso', new Map([[shooter.id, { x: sgn * 4.8, z: shotSpot.z * 0.6 }]]), shooter.id, false);
          addBeat({
            kind: 'pass',
            dur: 0.7,
            fromId: ballHolder.id,
            toId: shooter.id,
            targets: tIsoPass,
            statusEn: `Everyone clears out for ${shortNm(shooter)} ISO!`,
            statusZh: `全队拉开清空一侧，交由 ${shortNm(shooter)} 巨星单打！`,
          });
          ballHolder = shooter;
          remBudget -= 0.7;
        }
        const isoTw = new Map();
        isoTw.set(shooter.id, { x: shotSpot.x, z: shotSpot.z });
        const tIso = makeHalfCourtTargets('iso', isoTw, shooter.id, false);
        addBeat({
          kind: 'dribble',
          dur: Math.max(0.7, remBudget),
          carrierId: shooter.id,
          targets: tIso,
          isIsoWeave: true,
          statusEn: `${shortNm(shooter)} sizes up ${shortNm(defender)} with the crossover...`,
          statusZh: `${shortNm(shooter)} 连续胯下变向晃动 ${shortNm(defender)}……`,
        });
        remBudget = 0;
      } else {
        // 5-Out Motion / Balanced Read-and-React: Off-ball flare curl + crisp kick-out pass to Shooter!
        const setupTw = new Map();
        setupTw.set(shooter.id, { x: shotSpot.x, z: shotSpot.z });
        const tSetup = makeHalfCourtTargets(playKey, setupTw, shooter.id, false);
        if (ballHolder.id !== shooter.id) {
          const setupDrib = Math.max(0, remBudget - 0.85);
          if (setupDrib >= 0.45) {
            addBeat({
              kind: 'dribble',
              dur: setupDrib,
              carrierId: ballHolder.id,
              targets: tSetup,
              statusEn: `${shortNm(shooter)} curls off the off-ball screen to the perimeter!`,
              statusZh: `${shortNm(shooter)} 借无球掩护兜出外线寻找空位！`,
            });
          }
          addBeat({
            kind: 'pass',
            dur: Math.min(0.85, remBudget),
            fromId: ballHolder.id,
            toId: shooter.id,
            targets: tSetup,
            statusEn: `${shortNm(ballHolder)} zips the pass across to ${shortNm(shooter)}!`,
            statusZh: `${shortNm(ballHolder)} 精准横传给空位的 ${shortNm(shooter)}！`,
          });
          ballHolder = shooter;
        } else {
          addBeat({
            kind: 'dribble',
            dur: Math.max(0.6, remBudget),
            carrierId: shooter.id,
            targets: tSetup,
            statusEn: `${shortNm(shooter)} attacks downhill looking for the shot!`,
            statusZh: `${shortNm(shooter)} 持球加速寻找进攻窗口！`,
          });
        }
        remBudget = 0;
      }
    }

    // --- BEAT 4: LIVE FINISH (Shot Arc / Driving Dunk / Block / Steal / Foul / Turnover) ---
    // At the END of Beat 4 (`commitAtEnd: true`), we commit `stepNextPossession(sim.g)` at exact impact!
    const finishTw = new Map();
    if (evType === 'dunk') {
      finishTw.set(shooter.id, { x: sgn * 11.4, z: clamp(shotSpot.z * 0.4, -0.8, 0.8) });
    } else {
      finishTw.set(shooter.id, { x: shotSpot.x, z: shotSpot.z });
    }
    const tFinish = makeHalfCourtTargets(playKey, finishTw, shooter.id, false);
    // Primary defender closes out tightly right in front of shooter!
    if (defender && tFinish.has(shooter.id)) {
      const sp = tFinish.get(shooter.id);
      tFinish.set(defender.id, {
        x: clamp(sp.x + (hoopX - sp.x) * 0.16, -13.0, 13.0),
        z: clamp(sp.z + (0 - sp.z) * 0.16, -6.5, 6.5),
      });
    }

    if (evType === 'dunk') {
      addBeat({
        kind: 'dunk_finish',
        dur: finishDur,
        shooterId: shooter.id,
        defenderId: defender?.id,
        hoopX,
        sgn,
        color: primaryEv?.isGreen ? 0x10b981 : 0xf97316,
        isGreen: Boolean(primaryEv?.isGreen),
        targets: tFinish,
        commitAtEnd: true,
        statusEn: `${shortNm(shooter)} explodes toward the rim!!`,
        statusZh: `${shortNm(shooter)} 加速杀入禁区腾空起飞！！`,
      });
    } else if (isMade || isFt) {
      const isThree = evType === 'made_3';
      addBeat({
        kind: 'shot_make',
        dur: finishDur,
        shooterId: shooter.id,
        defenderId: defender?.id,
        hoopX,
        sgn,
        peakY: isThree ? 6.5 : isFt ? 4.85 : 5.25,
        color: primaryEv?.isGreen ? 0x10b981 : isThree ? 0x0ea5e9 : 0xf59e0b,
        isThree,
        isFt,
        isGreen: Boolean(primaryEv?.isGreen),
        isClutch: Boolean(primaryEv?.isClutch),
        ftMade: !isFt || (primaryEv?.deltaA || primaryEv?.deltaB) > 0,
        targets: tFinish,
        commitAtEnd: true,
        statusEn: isFt
          ? `${shortNm(shooter)} releases the free throw...`
          : isThree
            ? `${shortNm(shooter)} rises from beyond the arc!!`
            : `${shortNm(shooter)} elevates for the jumper!`,
        statusZh: isFt
          ? `${shortNm(shooter)} 罚球出手……`
          : isThree
            ? `${shortNm(shooter)} 外线三分张手就投！！`
            : `${shortNm(shooter)} 起跳出手投篮！`,
      });
    } else if (isMiss) {
      const isThree = primaryEv?.zone === 'three';
      addBeat({
        kind: 'shot_miss',
        dur: finishDur,
        shooterId: shooter.id,
        defenderId: defender?.id,
        hoopX,
        sgn,
        peakY: isThree ? 6.2 : 5.05,
        targets: tFinish,
        commitAtEnd: false, // Commits when rebounder grabs the board in Aftermath beat!
        statusEn: isThree
          ? `${shortNm(shooter)} fires from deep over ${shortNm(defender)}...`
          : `${shortNm(shooter)} puts it up in traffic...`,
        statusZh: isThree
          ? `${shortNm(shooter)} 顶着 ${shortNm(defender)} 外线出手……`
          : `${shortNm(shooter)} 迎着防守强行出手……`,
      });
    } else if (isBlock) {
      addBeat({
        kind: 'block_swat',
        dur: finishDur,
        shooterId: shooter.id,
        defenderId: defender?.id,
        hoopX,
        sgn,
        targets: tFinish,
        commitAtEnd: true,
        statusEn: `${shortNm(shooter)} goes up — ${shortNm(defender)} meets him at the apex!`,
        statusZh: `${shortNm(shooter)} 强起出手 —— ${shortNm(defender)} 腾空封盖！`,
      });
    } else if (isSteal) {
      addBeat({
        kind: 'steal_strip',
        dur: finishDur,
        fromId: shooter.id,
        stealerId: defender?.id,
        targets: tFinish,
        commitAtEnd: true,
        statusEn: `${shortNm(defender)} jumps the lane on ${shortNm(shooter)}!`,
        statusZh: `${shortNm(defender)} 预判切球直扑 ${shortNm(shooter)}！`,
      });
    } else {
      // Non-shooting foul or turnover
      addBeat({
        kind: 'whistle_stop',
        dur: finishDur,
        carrierId: shooter.id,
        targets: tFinish,
        commitAtEnd: true,
        statusEn: isFoulOnly ? `Whistle blows on ${shortNm(defender)}!` : `Heavy pressure forces a turnover!`,
        statusZh: isFoulOnly ? `裁判哨响！${shortNm(defender)} 防守犯规！` : `高强度压迫防守制造失误！`,
      });
    }

    // --- BEAT 5: PHYSICAL AFTERMATH (Swish Drop / Rim-Clank Rebound Battle / Deflection Pickup) ---
    if (isMade || (isFt && (primaryEv?.deltaA || primaryEv?.deltaB) > 0)) {
      const nextInbounder = defList[4] || defList[3] || defList[0];
      const dropTargets = new Map(tFinish);
      dropTargets.set(nextInbounder.id, { x: hoopX + sgn * 0.9, z: -0.9 });
      addBeat({
        kind: 'swish_drop',
        dur: aftermathDur,
        hoopX,
        sgn,
        targets: dropTargets,
        nextReason: 'made',
        nextHolderId: nextInbounder.id,
        statusEn: primaryEv?.textEn || '',
        statusZh: primaryEv?.textZh || '',
      });
    } else if (isMiss || isBlock) {
      const rebSpot = {
        x: clamp(hoopX - sgn * (2.2 + Math.abs(hashSigned(possSeed + 9)) * 2.1), -12.8, 12.8),
        z: clamp(hashSigned(possSeed + 23) * 3.1, -4.5, 4.5),
      };
      const rebTargets = new Map(tFinish);
      if (rebounder) rebTargets.set(rebounder.id, rebSpot);
      // Crash paint slightly with bigs
      if (offList[4] && offList[4].id !== rebounder?.id) rebTargets.set(offList[4].id, { x: hoopX - sgn * 2.1, z: -1.6 });
      if (defList[4] && defList[4].id !== rebounder?.id) rebTargets.set(defList[4].id, { x: hoopX - sgn * 1.9, z: 1.6 });

      addBeat({
        kind: isBlock ? 'block_rebound' : 'rim_rebound',
        dur: aftermathDur,
        hoopX,
        sgn,
        rebounderId: rebounder?.id,
        rebSpot,
        targets: rebTargets,
        commitAtEnd: isMiss, // Missed shots commit right as rebounder secures the board!
        nextReason: shadow._isSecondChancePoss ? 'oreb' : 'dreb',
        nextHolderId: rebounder?.id,
        statusEn: primaryEv?.textEn || `${shortNm(rebounder)} fights for the rebound!`,
        statusZh: primaryEv?.textZh || `${shortNm(rebounder)} 篮下跃起争抢篮板！`,
      });
    } else {
      addBeat({
        kind: 'settle',
        dur: aftermathDur,
        carrierId: isSteal ? defender?.id : shooter.id,
        targets: tFinish,
        nextReason: isSteal ? 'steal' : (isTov ? 'tov' : 'foul'),
        nextHolderId: isSteal ? defender?.id : null,
        statusEn: primaryEv?.textEn || '',
        statusZh: primaryEv?.textZh || '',
      });
    }

    const totalBeatDur = beats.reduce((acc, b) => acc + b.dur, 0) || totalGameDur;
    // Normalize beat durations slightly so sum matches `totalGameDur` to the millisecond!
    const normScale = totalGameDur / totalBeatDur;
    for (const b of beats) b.dur *= normScale;

    sim.activePoss = {
      beats,
      beatIdx: 0,
      beatElapsed: 0,
      beatStarted: false,
      totalGameDur,
      elapsedSoFar: 0,
      startClock,
      startQuarter,
      endClock,
      quarterEndedThisPoss,
      startShotClock: wasSecondChance ? 14 : 24,
      committed: false,
      savedQueueA,
      savedQueueB,
      overrides,
      primaryEv,
      offSide,
      playKey,
      shooterId: shooter.id,
    };

    sim.liveOffSide = offSide;
    sim.livePlayKey = playKey;
    sim.liveActorId = shooter.id;
    sim.displayShotClock = wasSecondChance ? 14 : 24;
    return sim.activePoss;
  }

  /**
   * Commit the active possession cleanly onto the real `sim.g` at the exact visual impact frame!
   */
  function commitActivePossession() {
    const p = sim.activePoss;
    if (!p || p.committed) return;
    p.committed = true;

    // Preserve any new Play Card the user armed during the in-flight possession for the NEXT play!
    const userArmedA = sim.g.queuedPlayA !== p.savedQueueA ? sim.g.queuedPlayA : null;
    const userArmedB = sim.g.queuedPlayB !== p.savedQueueB ? sim.g.queuedPlayB : null;
    sim.g.queuedPlayA = p.savedQueueA;
    sim.g.queuedPlayB = p.savedQueueB;

    stepNextPossession(sim.g, p.overrides);

    if (userArmedA) sim.g.queuedPlayA = userArmedA;
    if (userArmedB) sim.g.queuedPlayB = userArmedB;

    // Sync any newly subbed-in players smoothly from the sideline bench
    syncActorsWithLineups(false);
    sim.onCommitPossession?.(sim.g, { primaryEv: p.primaryEv });

    if (sim.g.finished) {
      sim.playing = false;
      sim.displayClockSec = 0;
      sim.onGameFinished?.(sim.g);
    }
  }

  /**
   * Advance all 10 players with smooth athletic Arrive Steering + Player-to-Player Collision Separation!
   * Note: Physics step uses `gameDt` so at 2x speed, players sprint cleanly twice as fast in real-time
   * with zero teleporting and authentic hardwood momentum!
   */
  function stepPlayerPhysics(gameDt, beat) {
    const list = Array.from(sim.actors.values());
    const targets = beat?.targets;
    const isFast = Boolean(beat?.isFastbreak);

    // 1. Arrive steering toward each player's current beat waypoint
    for (const a of list) {
      if (targets && targets.has(a.id)) {
        const tg = targets.get(a.id);
        a.targetX = tg.x;
        a.targetZ = tg.z;
      }

      if (a.airArc) {
        a.airArc.t = Math.min(1, a.airArc.t + gameDt / Math.max(0.25, a.airArc.dur));
        const u = a.airArc.t;
        const prevX = a.x;
        const prevZ = a.z;
        a.x = lerp(a.airArc.sx, a.airArc.ex, u);
        a.z = lerp(a.airArc.sz, a.airArc.ez, u);
        a.vx = (a.x - prevX) / Math.max(0.004, gameDt);
        a.vz = (a.z - prevZ) / Math.max(0.004, gameDt);
        a.y = Math.sin(u * Math.PI) * 1.95;
        if (u >= 1) {
          a.airArc = null;
          a.y = 0;
        }
        continue;
      }

      // Subtle authentic lateral crossover weave when ball handler is sizing up in ISO / Post!
      let tx = a.targetX;
      let tz = a.targetZ;
      if (beat?.isIsoWeave && a.id === beat.carrierId) {
        const w = Math.sin(sim.activePoss.beatElapsed * 5.2) * 0.72;
        tz = clamp(tz + w, -6.5, 6.5);
      }

      const dx = tx - a.x;
      const dz = tz - a.z;
      const dist = Math.hypot(dx, dz);
      const maxSpd = estimatePlayerMaxSpeed(a.player, isFast) * (dist > 7.5 ? 1.16 : 1.0);

      let desVx = 0;
      let desVz = 0;
      if (dist > 0.08) {
        // Smooth arrive ramp inside 1.8m radius so players decelerate gracefully instead of oscillating!
        const spd = dist < 1.8 ? maxSpd * (dist / 1.8) : maxSpd;
        desVx = (dx / dist) * spd;
        desVz = (dz / dist) * spd;
      }

      // Athletic acceleration damping (quick first step, natural hardwood inertia)
      const accel = 1 - Math.exp(-9.5 * gameDt);
      a.vx += (desVx - a.vx) * accel;
      a.vz += (desVz - a.vz) * accel;

      a.x += a.vx * gameDt;
      a.z += a.vz * gameDt;

      // Vertical jump gravity
      if (a.y > 0 || a.vy > 0) {
        a.y += a.vy * gameDt;
        a.vy -= 18.5 * gameDt;
        if (a.y <= 0) {
          a.y = 0;
          a.vy = 0;
        }
      }
    }

    // 2. Soft player-to-player collision separation (prevents players clipping inside each other!)
    const minSep = 1.05;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.airArc) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.airArc) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < minSep) {
          const push = (minSep - d) * 0.34;
          const nx = dx / d;
          const nz = dz / d;
          a.x -= nx * push;
          a.z -= nz * push;
          b.x += nx * push;
          b.z += nz * push;
        }
      }
      // Keep cleanly inside hardwood bounds (baseline inbounder allowed up to +-14.05)
      const maxX = beat?.kind === 'inbound' && a.id === beat.fromId ? 14.05 : 13.55;
      a.x = clamp(a.x, -maxX, maxX);
      a.z = clamp(a.z, -7.25, 7.25);
    }
  }

  /**
   * Main 60 FPS continuous simulation step!
   * Uses clean fixed-cap sub-stepping (<= 0.04s gameDt per sub-step) so 1x, 2x, 4x, and 8x speeds
   * share identical rock-solid steering & jump physics with zero overshoot!
   * @param {number} realDt - Real elapsed wall-clock seconds since previous animation frame.
   */
  function tick(realDt) {
    if (sim.disposed) return;
    const clampedRealDt = Math.min(0.05, Math.max(0.002, realDt || 0.016));
    const totalGameDt = clampedRealDt * sim.speedMult;
    const steps = sim.playing && !sim.g.finished && sim.quarterBreakRealTimer <= 0
      ? Math.max(1, Math.min(8, Math.ceil(totalGameDt / 0.04)))
      : 1;
    const stepRealDt = clampedRealDt / steps;
    for (let s = 0; s < steps; s++) {
      tickSingleStep(stepRealDt);
      if (sim.disposed || !sim.playing || sim.g.finished) break;
    }
  }

  function tickSingleStep(clampedRealDt) {
    if (sim.disposed) return;

    // When paused or game finished, keep mild ambient dribble life on court without advancing clocks
    if (!sim.playing || sim.g.finished) {
      if (sim.ball.carrierId && sim.actors.has(sim.ball.carrierId)) {
        const c = sim.actors.get(sim.ball.carrierId);
        sim.ball.dribblePhase += clampedRealDt * 7.5;
        sim.ball.x = c.x + (c.side === 'A' ? 0.45 : -0.45);
        sim.ball.z = c.z + 0.22;
        sim.ball.y = 0.28 + Math.abs(Math.sin(sim.ball.dribblePhase)) * 0.92;
      }
      return;
    }

    // Brief real-time quarter-break pause between quarters
    if (sim.quarterBreakRealTimer > 0) {
      sim.quarterBreakRealTimer = Math.max(0, sim.quarterBreakRealTimer - clampedRealDt);
      if (sim.quarterBreakRealTimer <= 0) {
        planNextPossession();
      }
      return;
    }

    if (!sim.activePoss) {
      planNextPossession();
      if (!sim.activePoss) return;
    }

    // Convert real wall-clock dt into authentic NBA game-clock dt (`2.0x` = 48 game min in 24 real min!)
    const gameDt = clampedRealDt * sim.speedMult;
    const poss = sim.activePoss;
    const beat = poss.beats[poss.beatIdx];
    if (!beat) {
      sim.activePoss = null;
      return;
    }

    // Fire one-shot beat entry animations (takeoffs, jump releases, pass vectors, ribbons!)
    if (!poss.beatStarted) {
      poss.beatStarted = true;
      sim.liveStatusEn = beat.statusEn || sim.liveStatusEn;
      sim.liveStatusZh = beat.statusZh || sim.liveStatusZh;
      sim.liveActorId = beat.shooterId || beat.carrierId || beat.toId || beat.rebounderId || sim.liveActorId;

      if (beat.kind === 'tipoff') {
        const cA = sim.actors.get(beat.centerAId);
        const cB = sim.actors.get(beat.centerBId);
        if (cA) cA.vy = 5.6;
        if (cB) cB.vy = 5.4;
        emitFx({ kind: 'whistle' });
      } else if (beat.kind === 'pass' || beat.kind === 'inbound') {
        const fA = sim.actors.get(beat.fromId);
        const tA = sim.actors.get(beat.toId);
        beat._startX = fA ? fA.x : sim.ball.x;
        beat._startZ = fA ? fA.z : sim.ball.z;
        beat._endX = tA ? tA.targetX : sim.ball.x;
        beat._endZ = tA ? tA.targetZ : sim.ball.z;
        sim.ball.carrierId = null;
        sim.ball.mode = 'pass';
        emitFx({ kind: 'pass_line', x1: beat._startX, z1: beat._startZ, x2: beat._endX, z2: beat._endZ });
      } else if (beat.kind === 'dunk_finish') {
        const sA = sim.actors.get(beat.shooterId);
        const dA = sim.actors.get(beat.defenderId);
        if (sA) {
          // Ensure clean runway & smooth airborne leap right to the rim edge!
          const rimEdgeX = beat.hoopX - beat.sgn * 0.62;
          sA.airArc = { sx: sA.x, sz: sA.z, ex: rimEdgeX, ez: 0, t: 0, dur: beat.dur };
        }
        if (dA) dA.vy = 5.2;
        sim.ball.mode = 'dunk';
        sim.ball.carrierId = beat.shooterId;
        emitFx({ kind: 'zoom_boost', amount: 0.9 });
      } else if (beat.kind === 'shot_make' || beat.kind === 'shot_miss') {
        const sA = sim.actors.get(beat.shooterId);
        const dA = sim.actors.get(beat.defenderId);
        if (sA && !beat.isFt) sA.vy = beat.isThree ? 5.1 : 4.5;
        if (dA && !beat.isFt) dA.vy = 4.9;
        beat._startX = sA ? sA.x : sim.ball.x;
        beat._startY = beat.isFt ? 2.15 : 2.38;
        beat._startZ = sA ? sA.z : sim.ball.z;
        sim.ball.mode = 'shot';
        sim.ball.carrierId = null;
        if (beat.kind === 'shot_make' && beat.ftMade !== false) {
          emitFx({
            kind: 'shot_arc',
            start: { x: beat._startX, y: beat._startY, z: beat._startZ },
            end: { x: beat.hoopX, y: HOOP_Y, z: 0 },
            peakY: beat.peakY,
            color: beat.color,
          });
        }
      } else if (beat.kind === 'block_swat') {
        const sA = sim.actors.get(beat.shooterId);
        const dA = sim.actors.get(beat.defenderId);
        if (sA) sA.vy = 4.6;
        if (dA) dA.vy = 6.6;
        beat._startX = sA ? sA.x : sim.ball.x;
        beat._startZ = sA ? sA.z : sim.ball.z;
        beat._meetX = dA ? dA.x : beat.hoopX - beat.sgn * 1.6;
        beat._meetZ = dA ? dA.z : 0;
        sim.ball.mode = 'shot';
        sim.ball.carrierId = null;
      } else if (beat.kind === 'steal_strip') {
        const fA = sim.actors.get(beat.fromId);
        const dA = sim.actors.get(beat.stealerId);
        beat._startX = fA ? fA.x : sim.ball.x;
        beat._startZ = fA ? fA.z : sim.ball.z;
        beat._endX = dA ? dA.x : beat._startX;
        beat._endZ = dA ? dA.z : beat._startZ;
        if (dA) dA.vy = 2.8;
        sim.ball.mode = 'pass';
      } else if (beat.kind === 'rim_rebound' || beat.kind === 'block_rebound') {
        const rA = sim.actors.get(beat.rebounderId);
        if (rA) rA.vy = 5.4;
        beat._startX = beat.kind === 'rim_rebound' ? beat.hoopX : sim.ball.x;
        beat._startY = beat.kind === 'rim_rebound' ? HOOP_Y : 2.8;
        beat._startZ = beat.kind === 'rim_rebound' ? 0 : sim.ball.z;
        sim.ball.mode = beat.kind === 'block_rebound' ? 'block_deflect' : 'rim_bounce';
        if (beat.kind === 'rim_rebound') {
          emitFx({ kind: 'rim_clank', attackLeft: beat.sgn < 0 });
        }
      } else if (beat.kind === 'swish_drop') {
        sim.ball.mode = 'swish_drop';
      }
    }

    // Advance smooth physical game clocks!
    poss.beatElapsed += gameDt;
    poss.elapsedSoFar = Math.min(poss.totalGameDur, poss.elapsedSoFar + gameDt);
    sim.displayQuarter = poss.startQuarter;
    sim.displayClockSec = Math.max(0, poss.startClock - poss.elapsedSoFar);
    // Shot clock pauses on dead-ball/aftermath after a made basket or whistle!
    if (!['swish_drop', 'settle', 'tipoff', 'whistle_stop'].includes(beat.kind)) {
      sim.displayShotClock = Math.max(0, poss.startShotClock - poss.elapsedSoFar);
    }

    // Step continuous 10-player physics
    stepPlayerPhysics(gameDt, beat);

    // Compute normalized beat progress u in [0, 1]
    const u = clamp(poss.beatElapsed / Math.max(0.08, beat.dur), 0, 1);

    // Step continuous 3D basketball kinematics
    if (beat.kind === 'tipoff') {
      if (u < 0.55) {
        const p = u / 0.55;
        sim.ball.x = 0;
        sim.ball.z = 0;
        sim.ball.y = 1.4 + Math.sin(p * Math.PI * 0.5) * 4.1;
      } else {
        const p = (u - 0.55) / 0.45;
        const wA = sim.actors.get(beat.winnerId);
        sim.ball.x = lerp(0, wA ? wA.x : -3.5, smootherstep(p));
        sim.ball.z = lerp(0, wA ? wA.z : 0, smootherstep(p));
        sim.ball.y = lerp(5.5, 1.35, smootherstep(p));
      }
      sim.ball.spinX += gameDt * 8;
    } else if (beat.kind === 'inbound') {
      const fA = sim.actors.get(beat.fromId);
      const tA = sim.actors.get(beat.toId);
      if (u < 0.35) {
        // Inbounder holds ball briefly behind baseline scanning court
        sim.ball.x = fA ? fA.x : beat._startX;
        sim.ball.z = fA ? fA.z : beat._startZ;
        sim.ball.y = 1.65;
        sim.ball.carrierId = beat.fromId;
      } else {
        const p = smootherstep((u - 0.35) / 0.65);
        const tx = tA ? tA.x : beat._endX;
        const tz = tA ? tA.z : beat._endZ;
        sim.ball.x = lerp(fA ? fA.x : beat._startX, tx, p);
        sim.ball.z = lerp(fA ? fA.z : beat._startZ, tz, p);
        sim.ball.y = 1.45 + Math.sin(p * Math.PI) * 0.62;
        sim.ball.carrierId = null;
        sim.ball.spinX += gameDt * 10;
      }
    } else if (beat.kind === 'dribble' || beat.kind === 'whistle_stop' || beat.kind === 'settle') {
      const cA = sim.actors.get(beat.carrierId);
      if (cA) {
        const spd = Math.hypot(cA.vx, cA.vz);
        const freq = beat.isIsoWeave ? 11.5 : (7.2 + Math.min(4.5, spd * 0.55));
        sim.ball.dribblePhase += gameDt * freq;
        const bounce = Math.abs(Math.sin(sim.ball.dribblePhase));
        const leadX = spd > 0.6 ? (cA.vx / spd) * 0.52 : (cA.side === 'A' ? 0.45 : -0.45);
        const leadZ = spd > 0.6 ? (cA.vz / spd) * 0.52 : 0.24;
        sim.ball.x = cA.x + leadX;
        sim.ball.z = cA.z + leadZ;
        sim.ball.y = beat.kind === 'whistle_stop' ? 1.35 : (0.28 + bounce * 1.04);
        sim.ball.spinX += gameDt * 6;
        sim.ball.carrierId = beat.carrierId;
        sim.ball.mode = 'dribble';
      }
    } else if (beat.kind === 'pass') {
      const tA = sim.actors.get(beat.toId);
      const p = smootherstep(u);
      const ex = tA ? tA.x : beat._endX;
      const ez = tA ? tA.z : beat._endZ;
      sim.ball.x = lerp(beat._startX, ex, p);
      sim.ball.z = lerp(beat._startZ, ez, p);
      sim.ball.y = 1.42 + Math.sin(p * Math.PI) * 0.68;
      sim.ball.spinX += gameDt * 12;
      sim.ball.mode = 'pass';
    } else if (beat.kind === 'dunk_finish') {
      const sA = sim.actors.get(beat.shooterId);
      sim.ball.x = sA ? sA.x + beat.sgn * 0.35 : lerp(sim.ball.x, beat.hoopX, u);
      sim.ball.z = sA ? sA.z : 0;
      sim.ball.y = Math.min(3.7, 1.65 + Math.sin(u * Math.PI) * 2.15);
      sim.ball.spinZ += gameDt * 9;
      sim.ball.mode = 'dunk';
    } else if (beat.kind === 'shot_make' || beat.kind === 'shot_miss') {
      // Smooth gather (first 16%) -> parabolic flight to hoop (remaining 84%)!
      if (u < 0.16) {
        const sA = sim.actors.get(beat.shooterId);
        if (sA) {
          beat._startX = sA.x;
          beat._startZ = sA.z;
          sim.ball.x = sA.x;
          sim.ball.z = sA.z;
          sim.ball.y = 1.75 + (u / 0.16) * 0.65;
        }
      } else {
        const f = (u - 0.16) / 0.84;
        sim.ball.x = lerp(beat._startX, beat.hoopX, f);
        sim.ball.z = lerp(beat._startZ, 0, f);
        sim.ball.y = (1 - f) * (1 - f) * beat._startY + 2 * (1 - f) * f * beat.peakY + f * f * HOOP_Y;
        sim.ball.spinZ -= gameDt * (beat.sgn < 0 ? -14 : 14);
        sim.ball.spinX += gameDt * 4;
      }
      sim.ball.mode = 'shot';
    } else if (beat.kind === 'swish_drop') {
      const dropY = u < 0.55
        ? lerp(HOOP_Y, 0.28, (u / 0.55) * (u / 0.55))
        : 0.28 + Math.sin(((u - 0.55) / 0.45) * Math.PI) * 0.92;
      sim.ball.x = beat.hoopX - beat.sgn * (u * 0.52);
      sim.ball.z = 0;
      sim.ball.y = dropY;
      sim.ball.spinX += gameDt * 5;
      sim.ball.mode = 'swish_drop';
    } else if (beat.kind === 'block_swat') {
      const p = clamp(u, 0, 1);
      sim.ball.x = lerp(beat._startX, beat._meetX, p);
      sim.ball.z = lerp(beat._startZ, beat._meetZ, p);
      sim.ball.y = lerp(1.65, 2.85, p);
      sim.ball.mode = 'shot';
    } else if (beat.kind === 'steal_strip') {
      const dA = sim.actors.get(beat.stealerId);
      const p = smootherstep(u);
      sim.ball.x = lerp(beat._startX, dA ? dA.x : beat._endX, p);
      sim.ball.z = lerp(beat._startZ, dA ? dA.z : beat._endZ, p);
      sim.ball.y = 1.32 + Math.sin(p * Math.PI) * 0.38;
      sim.ball.mode = 'pass';
    } else if (beat.kind === 'rim_rebound' || beat.kind === 'block_rebound') {
      const rA = sim.actors.get(beat.rebounderId);
      const ex = rA ? rA.x : beat.rebSpot.x;
      const ez = rA ? rA.z : beat.rebSpot.z;
      const peak = beat.kind === 'block_rebound' ? 3.8 : 4.5;
      sim.ball.x = lerp(beat._startX, ex, u);
      sim.ball.z = lerp(beat._startZ, ez, u);
      sim.ball.y = Math.max(0.32, (1 - u) * (1 - u) * beat._startY + 2 * (1 - u) * u * peak + u * u * 1.95);
      sim.ball.spinX += gameDt * 12;
      sim.ball.spinZ += gameDt * 9;
    }

    // Beat Completion! Fire exact impact VFX, commit pbpEngine state on impact, and advance to next beat/possession!
    if (poss.beatElapsed >= beat.dur) {
      if (beat.kind === 'dunk_finish') {
        emitFx({ kind: 'dunk_impact', hoopX: beat.hoopX, attackLeft: beat.sgn < 0, color: beat.color, isGreen: beat.isGreen });
      } else if (beat.kind === 'shot_make' && beat.ftMade !== false) {
        emitFx({
          kind: 'make_impact',
          hoopX: beat.hoopX,
          attackLeft: beat.sgn < 0,
          color: beat.color,
          isThree: beat.isThree,
          isGreen: beat.isGreen,
          isClutch: beat.isClutch,
        });
      } else if (beat.kind === 'block_swat') {
        emitFx({ kind: 'block_impact', x: beat._meetX, y: 2.85, z: beat._meetZ });
      } else if (beat.kind === 'steal_strip') {
        emitFx({ kind: 'steal_impact', x: sim.ball.x, z: sim.ball.z });
      }

      if (beat.commitAtEnd && !poss.committed) {
        commitActivePossession();
      }

      if (beat.nextReason) {
        sim.lastEndContext = {
          reason: beat.nextReason,
          holderId: beat.nextHolderId || null,
          x: sim.ball.x,
          z: sim.ball.z,
        };
      }

      poss.beatIdx += 1;
      poss.beatElapsed = 0;
      poss.beatStarted = false;

      if (poss.beatIdx >= poss.beats.length) {
        if (!poss.committed) commitActivePossession();
        sim.activePoss = null;
        if (sim.g.finished) {
          sim.playing = false;
          return;
        }
        // Immediately flow into the next possession (or brief quarter-end buzzer pause) with ZERO teleport!
        if (poss.quarterEndedThisPoss) {
          sim.displayQuarter = sim.g.quarter;
          sim.displayClockSec = sim.g.clockSec;
          sim.displayShotClock = 24;
          sim.lastEndContext = { reason: 'quarter_start', holderId: null, x: 0, z: 0 };
          sim.quarterBreakRealTimer = 1.25;
          sim.onQuarterBreak?.(sim.g);
        } else {
          planNextPossession();
        }
      }
    }
  }

  /**
   * Hard-sync when user uses instant jump controls (+1 Play, Sim Quarter, Clutch, Finish Game, Manual Shot Meter).
   */
  function syncAfterInstantStep(reason = 'made') {
    sim.activePoss = null;
    sim.quarterBreakRealTimer = 0;
    sim.displayQuarter = sim.g.quarter;
    sim.displayClockSec = sim.g.clockSec;
    sim.displayShotClock = sim.g._isSecondChancePoss ? 14 : 24;
    sim.lastEndContext = { reason, holderId: null, x: 0, z: 0 };
    syncActorsWithLineups(false);
    const ev = sim.g.events && sim.g.events.length ? sim.g.events[sim.g.events.length - 1] : null;
    if (ev) {
      sim.liveStatusEn = ev.textEn || '';
      sim.liveStatusZh = ev.textZh || '';
      sim.liveOffSide = ev.offSide || sim.g.possession || 'A';
      sim.livePlayKey = ev.playType || 'balanced';
      sim.liveActorId = ev.shooterId || null;
    }
  }

  function consumePendingFx() {
    if (!sim.pendingFx.length) return [];
    const out = sim.pendingFx.slice();
    sim.pendingFx.length = 0;
    return out;
  }

  // Initialize starting positions cleanly on creation!
  syncActorsWithLineups(true);

  return {
    sim,
    tick,
    planNextPossession,
    syncAfterInstantStep,
    syncActorsWithLineups,
    consumePendingFx,
    setPlaying(nextPlaying) {
      sim.playing = Boolean(nextPlaying) && !sim.g.finished;
      if (sim.playing && !sim.activePoss && sim.quarterBreakRealTimer <= 0) {
        planNextPossession();
      }
    },
    setSpeed(mult) {
      sim.speedMult = clamp(Number(mult) || 2, 0.5, 16);
    },
    dispose() {
      sim.disposed = true;
      sim.playing = false;
    },
  };
}
