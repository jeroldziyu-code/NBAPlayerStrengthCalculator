/* NBA PSI v5.0 — NBA 2K SimCast Live 2D Animated Full-Court Hardwood Engine
 *
 * Syncs with EVERY single possession emitted by `pbpEngine.js`!
 * Features:
 *  - Authentic NBA-proportioned SVG hardwood court (640 x 320, Team A attacks Right hoop, Team B attacks Left hoop)
 *  - 10 smoothly gliding player tokens (5 Blue vs 5 Red) positioned by real tactical play sets
 *    (P&R, Motion 5-Out, Iso Star, Paint Post, Fastbreak Transition, Free Throws, Timeout Huddle)
 *  - Animated dashed pass trace (assister -> shooter), parabolic basketball shot arc (shooter -> hoop),
 *    net-rip splash ring on makes, metallic rim deflection on misses, block swat shockwave, and steal flash
 *  - Floating arcade callout banners right on the hardwood (+3 SPLASH!, SLAM DUNK!, BLOCKED!, STEAL!, AND-1!)
 *  - Live Momentum Heat Bar & synchronized procedural Web Audio SFX
 */

import { SLOTS_5V5 } from './sim5v5.js';
import { L, isZh, playerShortName } from './i18n.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const COURT_W = 640;
const COURT_H = 320;
const LEFT_HOOP = { x: 46, y: 160 };
const RIGHT_HOOP = { x: 594, y: 160 };

// Half-court offensive coordinate templates attacking RIGHT hoop (x=594, y=160).
// Mirror horizontally via (COURT_W - x) when Team B attacks LEFT hoop!
const OFF_FORMATIONS = {
  balanced: [
    { x: 416, y: 160 }, // PG top of key
    { x: 462, y: 54 },  // SG left wing 3
    { x: 548, y: 274 }, // SF right corner 3
    { x: 488, y: 214 }, // PF elbow / high post
    { x: 544, y: 132 }, // C dunker spot
  ],
  pnr: [
    { x: 432, y: 138 }, // PG coming off screen
    { x: 548, y: 40 },  // SG weak corner
    { x: 548, y: 280 }, // SF strong corner
    { x: 454, y: 248 }, // PF wing spacer
    { x: 468, y: 148 }, // C setting high ball screen / rolling!
  ],
  motion: [
    { x: 410, y: 160 }, // PG initiator
    { x: 456, y: 46 },  // SG top wing 3
    { x: 456, y: 274 }, // SF bottom wing 3
    { x: 556, y: 38 },  // PF deep corner 3
    { x: 556, y: 282 }, // C stretch 5 corner
  ],
  iso: [
    { x: 446, y: 160 }, // PG top iso
    { x: 554, y: 36 },  // SG cleared corner
    { x: 554, y: 284 }, // SF cleared corner
    { x: 438, y: 58 },  // PF cleared wing
    { x: 536, y: 216 }, // C low weakside dunker
  ],
  post: [
    { x: 422, y: 176 }, // PG entry passer
    { x: 464, y: 52 },  // SG weak wing
    { x: 546, y: 276 }, // SF corner reliever
    { x: 504, y: 112 }, // PF hi-lo cutter
    { x: 532, y: 204 }, // C deep low-block post up
  ],
  transition: [
    { x: 460, y: 160 }, // PG pushing middle
    { x: 516, y: 66 },  // SG filling left lane
    { x: 526, y: 254 }, // SF filling right lane
    { x: 404, y: 120 }, // PF trailer
    { x: 356, y: 196 }, // C rim runner trailing
  ],
  ft: [
    { x: 448, y: 160 }, // Shooter at FT line
    { x: 382, y: 118 }, // Guard back
    { x: 382, y: 202 }, // Wing back
    { x: 518, y: 112 }, // Lane rebounder top
    { x: 518, y: 208 }, // Lane rebounder bottom
  ],
  tipoff: [
    { x: 248, y: 160 },
    { x: 274, y: 82 },
    { x: 274, y: 238 },
    { x: 292, y: 122 },
    { x: 306, y: 160 },
  ],
};

function mirrorX(x, attackLeft) {
  return attackLeft ? COURT_W - x : x;
}

function hashJitter(seed, range) {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return ((s - Math.floor(s)) - 0.5) * 2 * range;
}

function initialsFromPlayer(p) {
  const raw = String(p?.nameEn || p?.player?.n || 'P').trim();
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return raw.slice(0, 2).toUpperCase();
}

function lastNameShort(p) {
  const nm = playerShortName(p?.player || p?.nameEn || '');
  return nm.length > 10 ? nm.slice(0, 9) + '…' : nm;
}

function resolveShooterSpot(ev, baseSpot, attackLeft, possIdx) {
  const jx = hashJitter(possIdx * 3 + 1, 14);
  const jy = hashJitter(possIdx * 5 + 2, 16);
  const z = ev?.zone || (ev?.type === 'made_3' ? 'three' : ev?.type === 'dunk' ? 'rim' : 'mid');
  if (ev?.type === 'ft') {
    return { x: mirrorX(462, attackLeft), y: 160 };
  }
  if (ev?.type === 'dunk' || z === 'rim') {
    return { x: mirrorX(566 + jx * 0.35, attackLeft), y: 160 + jy * 0.9 };
  }
  if (z === 'three' || ev?.type === 'made_3') {
    const spots = [
      { x: 406, y: 160 }, // top of arc
      { x: 444, y: 54 },  // left wing 3
      { x: 444, y: 266 }, // right wing 3
      { x: 560, y: 34 },  // top corner 3
      { x: 560, y: 286 }, // bottom corner 3
    ];
    const pick = spots[Math.abs(possIdx) % spots.length];
    return { x: mirrorX(pick.x + jx * 0.4, attackLeft), y: Math.max(24, Math.min(296, pick.y + jy * 0.4)) };
  }
  // Midrange elbow / baseline
  const midSpots = [
    { x: 472, y: 112 },
    { x: 472, y: 208 },
    { x: 514, y: 78 },
    { x: 514, y: 242 },
  ];
  const pick = midSpots[Math.abs(possIdx) % midSpots.length];
  return { x: mirrorX(pick.x + jx * 0.5, attackLeft), y: pick.y + jy * 0.5 };
}

function buildCourtFrame(g) {
  const ev = g.events && g.events.length ? g.events[g.events.length - 1] : null;
  const offSide = ev?.offSide || g.possession || 'A';
  const attackLeft = offSide === 'B'; // Team A attacks RIGHT hoop, Team B attacks LEFT hoop!
  const targetHoop = attackLeft ? LEFT_HOOP : RIGHT_HOOP;
  const possIdx = g.possCount || g.events?.length || 1;

  const isTip = !ev || ev.type === 'tipoff' || ev.type === 'quarter_end' || ev.type === 'game_end';
  const playKey = isTip ? 'tipoff' : ev.type === 'ft' ? 'ft' : (OFF_FORMATIONS[ev.playType] ? ev.playType : 'balanced');
  const tmpl = OFF_FORMATIONS[playKey] || OFF_FORMATIONS.balanced;

  const onA = g.playersA.filter((p) => p.onCourtSlot >= 0).sort((a, b) => a.onCourtSlot - b.onCourtSlot);
  const onB = g.playersB.filter((p) => p.onCourtSlot >= 0).sort((a, b) => a.onCourtSlot - b.onCourtSlot);
  const offList = offSide === 'A' ? onA : onB;
  const defList = offSide === 'A' ? onB : onA;

  const posMap = new Map();

  // Position offensive 5
  offList.forEach((p, idx) => {
    const slot = Math.min(4, Math.max(0, p.onCourtSlot ?? idx));
    const base = tmpl[slot];
    const jx = isTip ? 0 : hashJitter(possIdx * 7 + slot * 13, 9);
    const jy = isTip ? 0 : hashJitter(possIdx * 11 + slot * 17, 10);
    let x = mirrorX(base.x + jx, attackLeft);
    let y = Math.max(24, Math.min(COURT_H - 24, base.y + jy));
    if (ev && p.id === ev.shooterId && !['sub', 'timeout', 'coach'].includes(ev.type)) {
      const spot = resolveShooterSpot(ev, base, attackLeft, possIdx);
      x = spot.x;
      y = spot.y;
    }
    posMap.set(p.id, { x, y, player: p, side: offSide, slot });
  });

  // Position defensive 5 guarding between their man and the basket!
  defList.forEach((p, idx) => {
    const slot = Math.min(4, Math.max(0, p.onCourtSlot ?? idx));
    if (isTip) {
      const base = OFF_FORMATIONS.tipoff[slot];
      posMap.set(p.id, { x: mirrorX(base.x, !attackLeft), y: base.y, player: p, side: offSide === 'A' ? 'B' : 'A', slot });
      return;
    }
    const matchOff = offList.find((o) => o.onCourtSlot === slot) || offList[idx] || offList[0];
    const oppPos = (matchOff && posMap.get(matchOff.id)) || { x: mirrorX(450, attackLeft), y: 160 };
    // Pull defender 26% toward the hoop to stand between attacker and rim
    let dx = oppPos.x + (targetHoop.x - oppPos.x) * 0.24;
    let dy = oppPos.y + (targetHoop.y - oppPos.y) * 0.22;

    if (ev && p.id === ev.defenderId && ev.shooterId && posMap.has(ev.shooterId)) {
      const sh = posMap.get(ev.shooterId);
      // Contest closely right in front of the shooter!
      dx = sh.x + (targetHoop.x - sh.x) * 0.16;
      dy = sh.y + (targetHoop.y - sh.y) * 0.16;
    }
    posMap.set(p.id, {
      x: Math.max(26, Math.min(COURT_W - 26, dx)),
      y: Math.max(24, Math.min(COURT_H - 24, dy)),
      player: p,
      side: offSide === 'A' ? 'B' : 'A',
      slot,
    });
  });

  // Compute ball flight, pass line, VFX rings, and floating arcade callout!
  const shooterPos = ev?.shooterId ? posMap.get(ev.shooterId) : null;
  const assisterPos = ev?.assisterId ? posMap.get(ev.assisterId) : null;
  const defenderPos = ev?.defenderId ? posMap.get(ev.defenderId) : null;
  const rebounderPos = ev?.rebounderId ? posMap.get(ev.rebounderId) : null;

  let passLine = null;
  if (assisterPos && shooterPos && assisterPos !== shooterPos) {
    passLine = { x1: assisterPos.x, y1: assisterPos.y, x2: shooterPos.x, y2: shooterPos.y };
  }

  let shotArc = null;
  let ballEnd = { x: COURT_W / 2, y: COURT_H / 2 };
  let ringVfx = null;
  let callout = null;

  const isMadeShot = ev && ['made_3', 'made_2', 'dunk', 'and1'].includes(ev.type);
  const isFt = ev && ev.type === 'ft';
  const isMiss = ev && ['miss', 'oreb'].includes(ev.type);
  const isBlock = ev && ev.type === 'block';
  const isSteal = ev && ev.type === 'steal';

  if (isMadeShot || isFt) {
    const start = shooterPos || { x: mirrorX(450, attackLeft), y: 160 };
    const midX = (start.x + targetHoop.x) * 0.5;
    const arcLift = ev.type === 'made_3' ? 84 : ev.type === 'dunk' ? 28 : 54;
    const midY = Math.min(start.y, targetHoop.y) - arcLift;
    shotArc = { d: `M${start.x.toFixed(1)},${start.y.toFixed(1)} Q${midX.toFixed(1)},${Math.max(12, midY).toFixed(1)} ${targetHoop.x},${targetHoop.y}`, made: !isFt || (ev.deltaA || ev.deltaB) > 0 };
    ballEnd = { x: targetHoop.x, y: targetHoop.y };
    if (shotArc.made) {
      ringVfx = { x: targetHoop.x, y: targetHoop.y, kind: ev.type === 'dunk' ? 'dunk' : ev.type === 'made_3' ? 'three' : 'make' };
    }
    if (ev.type === 'made_3') {
      callout = { text: ev.isClutch ? L('🔥 CLUTCH +3!', '🔥 关键绝命三分！') : L('💦 +3 SPLASH!', '💦 三分穿针！'), kind: 'three', x: targetHoop.x, y: targetHoop.y - 38 };
    } else if (ev.type === 'dunk') {
      callout = { text: L('💥 SLAM DUNK!', '💥 暴力炸筐！'), kind: 'dunk', x: targetHoop.x, y: targetHoop.y - 38 };
    } else if (ev.type === 'and1') {
      callout = { text: L('💪 AND-1!!', '💪 强硬 2+1！'), kind: 'and1', x: targetHoop.x, y: targetHoop.y - 38 };
    } else if (ev.type === 'made_2') {
      callout = { text: ev.isClutch ? L('⚡ CLUTCH +2!', '⚡ 关键中投！') : L('+2 BUCKET', '+2 命中'), kind: 'make', x: targetHoop.x, y: targetHoop.y - 34 };
    }
  } else if (isBlock) {
    const start = shooterPos || { x: mirrorX(520, attackLeft), y: 160 };
    const blk = defenderPos || { x: mirrorX(556, attackLeft), y: 160 };
    shotArc = { d: `M${start.x.toFixed(1)},${start.y.toFixed(1)} L${blk.x.toFixed(1)},${blk.y.toFixed(1)}`, made: false };
    ballEnd = rebounderPos || blk;
    ringVfx = { x: blk.x, y: blk.y, kind: 'block' };
    callout = { text: L('✋ REJECTED!', '✋ 遮天大帽！'), kind: 'block', x: blk.x, y: Math.max(40, blk.y - 34) };
  } else if (isMiss) {
    const start = shooterPos || { x: mirrorX(450, attackLeft), y: 160 };
    const reb = rebounderPos || { x: mirrorX(535, attackLeft), y: 195 };
    const midX = (start.x + targetHoop.x) * 0.5;
    const midY = Math.max(16, Math.min(start.y, targetHoop.y) - 52);
    shotArc = { d: `M${start.x.toFixed(1)},${start.y.toFixed(1)} Q${midX.toFixed(1)},${midY.toFixed(1)} ${targetHoop.x},${targetHoop.y}`, made: false };
    ballEnd = { x: reb.x, y: reb.y };
    ringVfx = { x: targetHoop.x, y: targetHoop.y, kind: 'miss' };
    if (ev.type === 'oreb') {
      callout = { text: L('🔁 OFF REB!', '🔁 拼下前板！'), kind: 'oreb', x: reb.x, y: Math.max(40, reb.y - 30) };
    }
  } else if (isSteal) {
    const stl = defenderPos || { x: COURT_W / 2, y: COURT_H / 2 };
    ballEnd = { x: stl.x, y: stl.y };
    ringVfx = { x: stl.x, y: stl.y, kind: 'steal' };
    callout = { text: L('⚡ STEAL!', '⚡ 精准抢断！'), kind: 'steal', x: stl.x, y: Math.max(40, stl.y - 32) };
  } else if (ev?.type === 'timeout') {
    ballEnd = { x: COURT_W / 2, y: COURT_H / 2 };
    callout = { text: L('⏱ COACH TIMEOUT', '⏱ 主帅叫停布置战术'), kind: 'timeout', x: COURT_W / 2, y: 78 };
  } else if (ev?.type === 'foul_out') {
    ballEnd = { x: COURT_W / 2, y: COURT_H / 2 };
    callout = { text: L('🚨 6 PF FOULED OUT!', '🚨 六犯毕业离场！'), kind: 'block', x: COURT_W / 2, y: 78 };
  } else if (ev?.type === 'quarter_end') {
    ballEnd = { x: COURT_W / 2, y: COURT_H / 2 };
    callout = { text: `🔔 ${ev.subTag || 'END QTR'}`, kind: 'timeout', x: COURT_W / 2, y: 78 };
  } else if (ev?.type === 'game_end') {
    ballEnd = { x: COURT_W / 2, y: COURT_H / 2 };
    callout = { text: L('🏆 FINAL BUZZER!', '🏆 终场哨响！'), kind: 'three', x: COURT_W / 2, y: 78 };
  } else if (shooterPos) {
    ballEnd = { x: shooterPos.x, y: shooterPos.y };
  }

  return {
    ev,
    offSide,
    attackLeft,
    targetHoop,
    posMap,
    onA,
    onB,
    passLine,
    shotArc,
    ballEnd,
    ringVfx,
    callout,
    playKey,
  };
}

function renderCourtTokensSvg(frame) {
  const all = [...frame.onA, ...frame.onB];
  return all.map((p) => {
    const pt = frame.posMap.get(p.id);
    if (!pt) return '';
    const isBlue = pt.side === 'A';
    const isShooter = frame.ev?.shooterId === p.id;
    const isHot = p.hotStreak >= 2;
    const fill = isBlue ? '#1D428A' : '#C8102E';
    const stroke = isShooter ? '#FBBF24' : '#FFFFFF';
    const slotLbl = SLOTS_5V5[p.onCourtSlot] || '';
    const staFrac = Math.max(0.12, Math.min(1, (p.stamina || 80) / 100));
    const circ = 2 * Math.PI * 16.5;
    const dashOff = (circ * (1 - staFrac)).toFixed(1);
    const staCol = p.stamina >= 70 ? '#34D399' : p.stamina >= 52 ? '#FBBF24' : '#F87171';
    const shortNm = lastNameShort(p);
    return `
      <g class="sc-token ${isBlue ? 'is-a' : 'is-b'} ${isShooter ? 'is-actor' : ''} ${isHot ? 'is-hot' : ''}" data-sc-pid="${esc(p.id)}" style="transform:translate(${pt.x.toFixed(1)}px,${pt.y.toFixed(1)}px)">
        ${isHot ? `<circle r="21" class="sc-hot-aura" />` : ''}
        ${isShooter ? `<circle r="19.5" class="sc-actor-ring" />` : ''}
        <circle r="16.5" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2.4" />
        <circle r="16.5" fill="none" stroke="${staCol}" stroke-width="2.4" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOff}" transform="rotate(-90)" />
        <circle r="13.5" fill="${fill}" stroke="${stroke}" stroke-width="2" />
        <text y="3.8" text-anchor="middle" class="sc-token-init">${esc(slotLbl)}</text>
        <g transform="translate(0,25)">
          <rect x="-27" y="-8" width="54" height="14" rx="4" fill="rgba(12,18,32,0.82)" />
          <text y="2" text-anchor="middle" class="sc-token-name">${esc(shortNm)}</text>
        </g>
      </g>`;
  }).join('');
}

function renderLinesOverlaySvg(frame) {
  const { passLine, shotArc } = frame;
  const accentStroke = frame.offSide === 'B' ? '#F87171' : '#60A5FA';
  const passHtml = passLine
    ? `<line class="sc-pass-line" x1="${passLine.x1.toFixed(1)}" y1="${passLine.y1.toFixed(1)}" x2="${passLine.x2.toFixed(1)}" y2="${passLine.y2.toFixed(1)}" stroke="${accentStroke}" stroke-width="2.4" stroke-dasharray="5 4" />`
    : '';
  const shotHtml = shotArc
    ? `<path class="sc-shot-arc ${shotArc.made ? 'is-made' : 'is-miss'}" d="${shotArc.d}" fill="none" stroke="${shotArc.made ? '#FBBF24' : '#CBD5E1'}" stroke-width="${shotArc.made ? '3' : '2.2'}" stroke-dasharray="6 4" />`
    : '';
  return `${passHtml}${shotHtml}`;
}

function renderDynamicOverlaySvg(frame) {
  const { ballEnd, ringVfx, callout, ev } = frame;
  const playId = ev ? `${ev.q}_${ev.clockSec}_${ev.type}_${ev.scoreA}_${ev.scoreB}` : 'init';

  const ringHtml = ringVfx
    ? `
      <g class="sc-vfx-ring kind-${ringVfx.kind}" transform="translate(${ringVfx.x.toFixed(1)},${ringVfx.y.toFixed(1)})">
        <circle class="sc-vfx-c1" r="10" />
        <circle class="sc-vfx-c2" r="18" />
      </g>`
    : '';

  // Clamp callout X so long callout badge never clips outside 640px court edges
  const cx = callout ? Math.max(95, Math.min(COURT_W - 95, callout.x)) : 320;
  const cy = callout ? Math.max(36, Math.min(COURT_H - 36, callout.y)) : 80;
  const calloutHtml = callout
    ? `
      <g class="sc-callout kind-${callout.kind}" data-play-key="${esc(playId)}" transform="translate(${cx.toFixed(1)},${cy.toFixed(1)})">
        <rect x="-86" y="-15" width="172" height="28" rx="14" class="sc-callout-bg" />
        <text y="4" text-anchor="middle" class="sc-callout-txt">${esc(callout.text)}</text>
      </g>`
    : '';

  const ballHtml = `
    <g class="sc-ball" style="transform:translate(${ballEnd.x.toFixed(1)}px,${ballEnd.y.toFixed(1)}px)">
      <circle r="7.5" fill="#F97316" stroke="#7C2D12" stroke-width="1.6" />
      <path d="M-7,0 Q0,-4 7,0 M0,-7.2 L0,7.2" fill="none" stroke="#7C2D12" stroke-width="1" />
    </g>`;

  return `${ringHtml}${ballHtml}${calloutHtml}`;
}

function renderMomentumFooterHtml(g, frame) {
  const ev = frame.ev;
  const zh = isZh();
  const playBadges = {
    pnr: L('PICK & ROLL', '挡拆进攻'),
    motion: L('5-OUT MOTION', '五外跑轰'),
    iso: L('ISO STAR-BALL', '巨星单打'),
    post: L('PAINT POST-UP', '低位凿击'),
    transition: L('FASTBREAK', '转换快攻'),
    ft: L('FREE THROW', '罚球线'),
    balanced: L('HALF-COURT SET', '阵地战术'),
    tipoff: L('TIP-OFF', '跳球开局'),
  };
  const tickerText = ev ? (zh ? ev.textZh : ev.textEn) : L('Players take the floor — ready for tip-off!', '双方球员落位完毕，即将跳球开战！');
  const runSide = g.runSide;
  const runPts = g.runPts || 0;
  // Momentum bar shifts left for Blue run, right for Red run
  const runShift = runSide === 'A' ? Math.min(48, runPts * 3.8) : runSide === 'B' ? -Math.min(48, runPts * 3.8) : 0;
  const heatLeftPct = (50 - Math.max(0, runShift)).toFixed(1);
  const heatRightPct = (50 - Math.max(0, -runShift)).toFixed(1);

  return `
    <div class="sc-live-ribbon">
      <span class="sc-play-pill ${frame.offSide === 'B' ? 'is-b' : 'is-a'}">${esc(playBadges[frame.playKey] || playBadges.balanced)}</span>
      <span class="sc-live-ticker-txt">${esc(tickerText)}</span>
    </div>
    <div class="sc-momentum-bar" title="${L('Live Scoring Momentum Meter', '实时进攻势能条')}">
      <span class="sc-mom-lbl is-a">${esc(g.labelA)}</span>
      <div class="sc-mom-track">
        <div class="sc-mom-center"></div>
        ${runSide === 'A' && runPts >= 4 ? `<div class="sc-mom-fill is-a" style="left:${heatLeftPct}%;width:${Math.abs(runShift).toFixed(1)}%"></div>` : ''}
        ${runSide === 'B' && runPts >= 4 ? `<div class="sc-mom-fill is-b" style="left:50%;width:${Math.abs(runShift).toFixed(1)}%"></div>` : ''}
      </div>
      <span class="sc-mom-lbl is-b">${esc(g.labelB)}</span>
      ${runPts >= 6 && runSide ? `<span class="sc-mom-fire num">🔥 ${runPts}–0</span>` : ''}
    </div>
  `;
}

export function renderSimCastCourtHtml(g) {
  const frame = buildCourtFrame(g);
  return `
    <div class="simcast-stage" id="simcast-court-mount">
      <div class="simcast-court-shell">
        <svg viewBox="0 0 ${COURT_W} ${COURT_H}" class="simcast-court-svg" role="img" aria-label="${esc(L('2D Animated Live Basketball Court', '2D 实时动态篮球战术球场'))}">
          <defs>
            <linearGradient id="sc-wood-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#D9A76A" />
              <stop offset="50%" stop-color="#E4B87D" />
              <stop offset="100%" stop-color="#D29D5E" />
            </linearGradient>
            <pattern id="sc-planks" width="64" height="16" patternUnits="userSpaceOnUse">
              <rect width="64" height="16" fill="none" stroke="rgba(120,72,22,0.12)" stroke-width="0.8" />
              <line x1="32" y1="0" x2="32" y2="8" stroke="rgba(120,72,22,0.10)" stroke-width="0.8" />
              <line x1="0" y1="8" x2="64" y2="8" stroke="rgba(120,72,22,0.12)" stroke-width="0.8" />
            </pattern>
            <radialGradient id="sc-arena-vignette" cx="50%" cy="50%" r="70%">
              <stop offset="55%" stop-color="rgba(0,0,0,0)" />
              <stop offset="100%" stop-color="rgba(10,16,30,0.28)" />
            </radialGradient>
          </defs>

          <!-- Hardwood Floor & Planks -->
          <rect x="0" y="0" width="${COURT_W}" height="${COURT_H}" rx="12" fill="url(#sc-wood-grad)" />
          <rect x="0" y="0" width="${COURT_W}" height="${COURT_H}" rx="12" fill="url(#sc-planks)" />

          <!-- Outer Court Boundary -->
          <rect x="14" y="14" width="${COURT_W - 28}" height="${COURT_H - 28}" fill="none" stroke="#FFFFFF" stroke-width="2.4" opacity="0.92" />

          <!-- Painted Keys (Blue Home Left / Red Away Right) -->
          <rect x="14" y="102" width="122" height="116" fill="rgba(29,66,138,0.78)" stroke="#FFFFFF" stroke-width="2" />
          <rect x="${COURT_W - 136}" y="102" width="122" height="116" fill="rgba(200,16,46,0.78)" stroke="#FFFFFF" stroke-width="2" />

          <!-- Free Throw Circles -->
          <circle cx="136" cy="160" r="38" fill="none" stroke="#FFFFFF" stroke-width="2" opacity="0.88" />
          <circle cx="${COURT_W - 136}" cy="160" r="38" fill="none" stroke="#FFFFFF" stroke-width="2" opacity="0.88" />

          <!-- Left & Right 3-Point Arcs -->
          <path d="M14,34 L82,34 A138,138 0 0,1 82,286 L14,286" fill="none" stroke="#FFFFFF" stroke-width="2.2" opacity="0.92" />
          <path d="M${COURT_W - 14},34 L${COURT_W - 82},34 A138,138 0 0,0 ${COURT_W - 82},286 L${COURT_W - 14},286" fill="none" stroke="#FFFFFF" stroke-width="2.2" opacity="0.92" />

          <!-- Center Court Line & NBA PSI Crest -->
          <line x1="${COURT_W / 2}" y1="14" x2="${COURT_W / 2}" y2="${COURT_H - 14}" stroke="#FFFFFF" stroke-width="2.2" opacity="0.92" />
          <circle cx="${COURT_W / 2}" cy="160" r="42" fill="rgba(15,23,42,0.72)" stroke="#FFFFFF" stroke-width="2.4" />
          <circle cx="${COURT_W / 2}" cy="160" r="34" fill="none" stroke="rgba(251,191,36,0.55)" stroke-width="1.4" />
          <text x="${COURT_W / 2}" y="156" text-anchor="middle" fill="#FFFFFF" font-family="var(--font-display)" font-weight="800" font-size="16" letter-spacing="1.2">NBA</text>
          <text x="${COURT_W / 2}" y="172" text-anchor="middle" fill="#FBBF24" font-family="var(--font-mono)" font-weight="800" font-size="11">PSI LIVE</text>

          <!-- Restricted Area & Hoops (Left & Right) -->
          <line x1="34" y1="138" x2="34" y2="182" stroke="#FFFFFF" stroke-width="3" />
          <circle cx="${LEFT_HOOP.x}" cy="${LEFT_HOOP.y}" r="8.5" fill="none" stroke="#F97316" stroke-width="3" />
          <line x1="${COURT_W - 34}" y1="138" x2="${COURT_W - 34}" y2="182" stroke="#FFFFFF" stroke-width="3" />
          <circle cx="${RIGHT_HOOP.x}" cy="${RIGHT_HOOP.y}" r="8.5" fill="none" stroke="#F97316" stroke-width="3" />

          <!-- Subtle Broadcast Arena Vignette -->
          <rect x="0" y="0" width="${COURT_W}" height="${COURT_H}" rx="12" fill="url(#sc-arena-vignette)" pointer-events="none" />

          <!-- Pass & Shot Arc Trajectories (Below Players) -->
          <g id="sc-lines-layer">${renderLinesOverlaySvg(frame)}</g>

          <!-- Live 10 Gliding Player Tokens -->
          <g id="sc-players-layer">${renderCourtTokensSvg(frame)}</g>

          <!-- Foreground VFX Rings, Animated Basketball & Floating Callouts (Above Players!) -->
          <g id="sc-fx-layer">${renderDynamicOverlaySvg(frame)}</g>
        </svg>
      </div>
      <div class="simcast-footer" id="sc-footer-mount">
        ${renderMomentumFooterHtml(g, frame)}
      </div>
    </div>
  `;
}

/**
 * Smooth in-place GPU-accelerated court update on every single live possession!
 * Preserves existing `<g class="sc-token">` DOM elements so CSS `transform` transitions
 * smoothly glide all 10 players across the hardwood without flickering!
 */
export function updateSimCastCourt(mountEl, g) {
  if (!mountEl || !g) return false;
  const stage = mountEl.querySelector('#simcast-court-mount');
  if (!stage) return false;

  const frame = buildCourtFrame(g);
  const linesLayer = stage.querySelector('#sc-lines-layer');
  const playersLayer = stage.querySelector('#sc-players-layer');
  const fxLayer = stage.querySelector('#sc-fx-layer');
  const footerMount = stage.querySelector('#sc-footer-mount');

  if (playersLayer) {
    const existingTokens = new Map();
    playersLayer.querySelectorAll('.sc-token[data-sc-pid]').forEach((el) => {
      existingTokens.set(el.dataset.scPid, el);
    });
    const activeIds = new Set([...frame.onA, ...frame.onB].map((p) => p.id));
    let rosterChanged = existingTokens.size !== activeIds.size;
    if (!rosterChanged) {
      for (const id of activeIds) {
        if (!existingTokens.has(id)) { rosterChanged = true; break; }
      }
    }

    if (rosterChanged) {
      playersLayer.innerHTML = renderCourtTokensSvg(frame);
    } else {
      for (const p of [...frame.onA, ...frame.onB]) {
        const el = existingTokens.get(p.id);
        const pt = frame.posMap.get(p.id);
        if (!el || !pt) continue;
        el.style.transform = `translate(${pt.x.toFixed(1)}px,${pt.y.toFixed(1)}px)`;
        el.classList.toggle('is-actor', frame.ev?.shooterId === p.id);
        el.classList.toggle('is-hot', p.hotStreak >= 2);
      }
    }
  }

  if (linesLayer) {
    linesLayer.innerHTML = renderLinesOverlaySvg(frame);
  }
  if (fxLayer) {
    fxLayer.innerHTML = renderDynamicOverlaySvg(frame);
  }
  if (footerMount) {
    footerMount.innerHTML = renderMomentumFooterHtml(g, frame);
  }
  return true;
}

/* ===================================================
   v9.0 CONTINUOUS 60FPS 2D TACTICAL COURT DRIVER
   =================================================== */
const active2DLoops = new WeakMap();

export function disposeSimCastContinuous(mountEl) {
  const loop = mountEl ? active2DLoops.get(mountEl) : null;
  if (!loop) return;
  loop.disposed = true;
  if (loop.rafId) cancelAnimationFrame(loop.rafId);
  active2DLoops.delete(mountEl);
}

export function mountSimCastContinuous(mountEl, liveCtrl, { onLiveFrame = null } = {}) {
  if (!mountEl || !liveCtrl) return false;
  disposeSimCastContinuous(mountEl);
  const stage = mountEl.querySelector('#simcast-court-mount:not([data-arena-mode="3d"])');
  if (!stage) return false;

  const loop = { disposed: false, rafId: null, lastTs: performance.now(), lastTicker: '' };
  active2DLoops.set(mountEl, loop);

  const to2DX = (x) => Math.max(18, Math.min(COURT_W - 18, 320 + (x / 14.3) * 292));
  const to2DY = (z) => Math.max(18, Math.min(COURT_H - 18, 160 + (z / 7.6) * 140));

  const tick = (now) => {
    if (loop.disposed || !stage.isConnected) {
      disposeSimCastContinuous(mountEl);
      return;
    }
    loop.rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.004, (now - loop.lastTs) / 1000));
    loop.lastTs = now;

    liveCtrl.tick(dt);
    liveCtrl.consumePendingFx(); // keep fx queue drained cleanly in 2D mode
    const sim = liveCtrl.sim;

    const playersLayer = stage.querySelector('#sc-players-layer');
    if (playersLayer) {
      const highlightId = sim.ball.carrierId || sim.liveActorId;
      for (const act of sim.actors.values()) {
        const el = playersLayer.querySelector(`.sc-token[data-sc-pid="${act.id}"]`);
        if (el) {
          el.style.transition = 'none';
          el.style.transform = `translate(${to2DX(act.x).toFixed(1)}px,${to2DY(act.z).toFixed(1)}px)`;
          el.classList.toggle('is-actor', act.id === highlightId);
          el.classList.toggle('is-hot', (act.player?.hotStreak || 0) >= 2);
        }
      }
    }

    const fxLayer = stage.querySelector('#sc-fx-layer');
    if (fxLayer) {
      const bx = to2DX(sim.ball.x);
      const by = to2DY(sim.ball.z) - Math.max(0, sim.ball.y - 0.5) * 4.2;
      const bScale = (1 + Math.max(0, sim.ball.y - 0.8) * 0.10).toFixed(2);
      let ballG = fxLayer.querySelector('#sc-live-ball-g');
      if (!ballG) {
        fxLayer.innerHTML = `<g id="sc-live-ball-g"><circle r="6.2" fill="#F97316" stroke="#7C2D12" stroke-width="1.6" /><line x1="-5.5" y1="0" x2="5.5" y2="0" stroke="#7C2D12" stroke-width="1" /><line x1="0" y1="-5.5" x2="0" y2="5.5" stroke="#7C2D12" stroke-width="1" /></g>`;
        ballG = fxLayer.querySelector('#sc-live-ball-g');
      }
      if (ballG) {
        ballG.setAttribute('transform', `translate(${bx.toFixed(1)},${by.toFixed(1)}) scale(${bScale})`);
      }
    }

    const liveTxt = isZh() ? sim.liveStatusZh : sim.liveStatusEn;
    if (liveTxt && liveTxt !== loop.lastTicker) {
      loop.lastTicker = liveTxt;
      const tEl = stage.querySelector('.sc-live-ticker-txt');
      if (tEl) tEl.textContent = liveTxt;
    }

    onLiveFrame?.(sim);
  };
  loop.rafId = requestAnimationFrame(tick);
  return true;
}
