/* NBA PSI v4.0 — Live Play-by-Play Broadcast Arena & Head Coach Series Studio
 *
 * Mounts inside Spin-Draft (8-Man or 5v5) and 8v8 Matchup Simulator to deliver:
 *  - Game-by-Game Best-of-7 Series progression with Pre-Game / Between-Game Head Coach Locker Room
 *  - Live second-by-second Play-by-Play Text Broadcast (EN + 中文) with 1x / 2x / 4x / Pause / Clutch controls
 *  - Live ESPN-style Scoreboard, Quarter Linescore, Bonus/Timeouts, & Win-Probability Sparkline SVG
 *  - Live On-Court 5v5 Telemetry (Stamina bars, Foul pips, Hot-hand indicator) + 3-Man Bench Manual Substitutions
 *  - Mid-Game Coach Timeout & Tactical Huddle (changes take effect on the very next possession!)
 *  - Full 8-Man Live Box Score (MIN, PTS, REB, AST, STL, BLK, TO, PF, FG, 3P, FT, +/-, STA) & Post-Game Film Room
 */

import { SLOTS_5V5, SLOTS_8MAN, evaluateSlotPositionFit } from './sim5v5.js';
import { L, isZh, playerDisplayName, playerShortName } from './i18n.js';
import { renderAvatarHtml } from './headshots.js';
import { renderTeamLogoHtml } from './teamLogos.js';
import { renderSimCastCourtHtml, updateSimCastCourt, mountSimCastContinuous, disposeSimCastContinuous } from './simcastCourt.js';
import {
  attachArena3DLiveSim,
  disposeArena3D,
  isWebGLSupported,
  mountArena3D,
  notifyArena3DLiveCommit,
  renderArena3DShellHtml,
  setArena3DCamMode,
  updateArena3D,
} from './arena3d.js';
import { createLiveMatchSim, LIVE_SPEED_PRESETS } from './liveMatchSim.js';
import { cancelActiveShotMeter, launchShotMeterOverlay, renderPlayCallDeckHtml } from './arenaGameplay.js';
import { playBroadcastEventSfx, playSfx } from './gameAudio.js';
import { celebrateChampionConfetti, triggerArenaShake } from './gameFx.js';
import {
  DEFENSIVE_SCHEMES,
  LIVE_PLAY_CARDS,
  OFFENSIVE_SYSTEMS,
  PACE_MODES,
  ROTATION_MODES,
  applyCoachPlanUpdate,
  callCoachTimeout,
  computeGameMvp,
  createCoachSeriesState,
  createLiveGameState,
  makeManualSubstitution,
  previewNextShooter,
  queueLivePlayCall,
  recordCompletedSeriesGame,
  simQuarter,
  simRestOfGame,
  simToClutch,
  stepNextPossession,
} from './pbpEngine.js';

let activeLiveSimCtrl = null;
let broadcastKeyHandler = null;
let lastMountedArenaEl = null;

export function stopBroadcastPlayback() {
  if (activeLiveSimCtrl) {
    activeLiveSimCtrl.setPlaying(false);
  }
  if (lastMountedArenaEl) {
    disposeSimCastContinuous(lastMountedArenaEl);
  }
  cancelActiveShotMeter();
  if (broadcastKeyHandler && typeof window !== 'undefined') {
    window.removeEventListener('keydown', broadcastKeyHandler);
    broadcastKeyHandler = null;
  }
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMin(sec) {
  const m = Math.floor((sec || 0) / 60);
  const s = Math.floor((sec || 0) % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtClock(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function fmtLiveClock(sec) {
  const val = Math.max(0, Number(sec) || 0);
  if (val < 60) {
    return `0:${val < 10 ? '0' : ''}${val.toFixed(1)}`;
  }
  const s = Math.floor(val);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function qTag(q) {
  return q <= 4 ? (isZh() ? `第${q}节` : `Q${q}`) : (isZh() ? `加时${q - 4}` : `OT${q - 4}`);
}

function staminaColor(sta) {
  if (sta >= 72) return '#0A6B49';
  if (sta >= 54) return '#B6862C';
  return '#C8102E';
}

function renderWinProbSparklineSvg(timeline, labelA, labelB) {
  const pts = Array.isArray(timeline) && timeline.length >= 2
    ? timeline
    : [{ elapsed: 0, winProbA: timeline?.[0]?.winProbA ?? 0.5 }, { elapsed: 2880, winProbA: timeline?.[0]?.winProbA ?? 0.5 }];
  const W = 420;
  const H = 64;
  const midY = H / 2;
  const maxT = Math.max(2880, pts[pts.length - 1].elapsed || 2880);
  const toX = (el) => ((el / maxT) * (W - 16) + 8).toFixed(1);
  const toY = (wp) => (H - 8 - wp * (H - 16)).toFixed(1);

  const lineD = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${toX(pt.elapsed)},${toY(pt.winProbA)}`).join(' ');
  const firstX = toX(pts[0].elapsed);
  const last = pts[pts.length - 1];
  const lastPctA = Math.round((last.winProbA ?? 0.5) * 100);
  const lx = toX(last.elapsed);
  const ly = toY(last.winProbA ?? 0.5);
  const areaD = `${lineD} L${lx},${midY} L${firstX},${midY} Z`;
  const dotCol = lastPctA >= 50 ? '#3B82F6' : '#EF4444';

  return `
    <div class="pbp-wp-wrap">
      <div class="pbp-wp-head">
        <span class="kpi-k">${L('LIVE WIN PROB', '实时胜率')}</span>
        <span class="pbp-wp-teams num">
          <span class="pbp-wp-side is-a" title="${esc(labelA)}"><span class="pbp-wp-nm">${esc(labelA)}</span> <strong>${lastPctA}%</strong></span>
          <span style="opacity:0.5">·</span>
          <span class="pbp-wp-side is-b" title="${esc(labelB)}"><strong>${100 - lastPctA}%</strong> <span class="pbp-wp-nm">${esc(labelB)}</span></span>
        </span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" class="pbp-wp-svg" role="img" aria-label="Win Probability Chart">
        <defs>
          <clipPath id="pbp-wp-clip-a"><rect x="0" y="0" width="${W}" height="${midY}" /></clipPath>
          <clipPath id="pbp-wp-clip-b"><rect x="0" y="${midY}" width="${W}" height="${midY}" /></clipPath>
        </defs>
        <line x1="8" y1="${midY}" x2="${W - 8}" y2="${midY}" stroke="rgba(148,163,184,0.45)" stroke-dasharray="3 3" stroke-width="1" />
        <line x1="${toX(720)}" y1="6" x2="${toX(720)}" y2="${H - 6}" stroke="rgba(148,163,184,0.22)" stroke-width="1" />
        <line x1="${toX(1440)}" y1="6" x2="${toX(1440)}" y2="${H - 6}" stroke="rgba(148,163,184,0.22)" stroke-width="1" />
        <line x1="${toX(2160)}" y1="6" x2="${toX(2160)}" y2="${H - 6}" stroke="rgba(148,163,184,0.22)" stroke-width="1" />
        <path d="${areaD}" fill="rgba(59,130,246,0.18)" clip-path="url(#pbp-wp-clip-a)" />
        <path d="${areaD}" fill="rgba(239,68,68,0.18)" clip-path="url(#pbp-wp-clip-b)" />
        <path d="${lineD}" fill="none" stroke="#60A5FA" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" clip-path="url(#pbp-wp-clip-a)" />
        <path d="${lineD}" fill="none" stroke="#F87171" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" clip-path="url(#pbp-wp-clip-b)" />
        <circle cx="${lx}" cy="${ly}" r="3.6" fill="${dotCol}" stroke="#FFFFFF" stroke-width="1.4" />
      </svg>
    </div>
  `;
}

function renderLiveTeamCompareStrip(g) {
  const agg = (players) => players.reduce((a, p) => {
    a.fgm += p.stats.fgm; a.fga += p.stats.fga;
    a.tpm += p.stats.tpm; a.tpa += p.stats.tpa;
    a.reb += p.stats.reb; a.ast += p.stats.ast;
    a.def += p.stats.stl + p.stats.blk;
    a.tov += p.stats.tov;
    return a;
  }, { fgm: 0, fga: 0, tpm: 0, tpa: 0, reb: 0, ast: 0, def: 0, tov: 0 });
  const a = agg(g.playersA);
  const b = agg(g.playersB);
  const pct = (m, att) => (att ? `${((m / att) * 100).toFixed(1)}%` : '—');
  const runHtml = g.runPts >= 6 && g.runSide
    ? `<span class="pill ${g.runSide === 'A' ? 'pill-blue' : 'pill-red'} num" style="font-size:10.5px">🔥 ${esc(g.runSide === 'A' ? g.labelA : g.labelB)} ${g.runPts}–0 ${L('Run', '攻击波')}</span>`
    : `<span class="sheet-sub num">${L('Lead Changes', '交替领先')}: <strong>${g.leadChanges}</strong> · ${L('Ties', '平分')}: <strong>${g.ties}</strong></span>`;
  const row = (lbl, valA, valB) => `
    <div class="pbp-cmp-cell">
      <span class="pbp-cmp-lbl">${lbl}</span>
      <div class="pbp-cmp-vals num">
        <strong style="color:var(--blue)">${valA}</strong>
        <span style="color:var(--subtle)">/</span>
        <strong style="color:var(--red)">${valB}</strong>
      </div>
    </div>
  `;
  return `
    <div class="pbp-live-compare-card" id="pbp-live-compare-mount">
      <div class="pbp-live-compare-head">
        <span class="kpi-k">${L('LIVE TEAM TELEMETRY', '实时球队技术对比')}</span>
        ${runHtml}
      </div>
      <div class="pbp-live-compare-grid">
        ${row('FG%', pct(a.fgm, a.fga), pct(b.fgm, b.fga))}
        ${row('3P%', pct(a.tpm, a.tpa), pct(b.tpm, b.tpa))}
        ${row(L('REB', '篮板'), a.reb, b.reb)}
        ${row(L('AST', '助攻'), a.ast, b.ast)}
        ${row(L('STL+BLK', '断+帽'), a.def, b.def)}
        ${row(L('TOV', '失误'), a.tov, b.tov)}
      </div>
    </div>
  `;
}

function renderCoachTacticsForm(plan, oppPlayers, sideKey, { compact = false } = {}) {
  const focusOptions = `
    <option value="auto" ${plan.focusTargetId === 'auto' ? 'selected' : ''}>${L('Auto (Top Opponent Scorer)', '自动盯防（对手头号得分手）')}</option>
    ${(oppPlayers || []).map((p) => `
      <option value="${esc(p.id)}" ${plan.focusTargetId === p.id ? 'selected' : ''}>
        ${esc(playerDisplayName(p.player || p.nameEn))} (${p.pos}${p.isStarter ? '' : ` · ${L('Bench', '替补')}`})
      </option>
    `).join('')}
  `;

  return `
    <div class="pbp-coach-grid ${compact ? 'is-compact' : ''}" data-coach-side="${sideKey}">
      <div class="pbp-tactic-group">
        <label class="kpi-k" for="coach-off-${sideKey}">${L('OFFENSIVE SYSTEM', '进攻体系')}</label>
        <select class="lab-select pbp-coach-sel" id="coach-off-${sideKey}" data-tactic="offense" data-side="${sideKey}">
          ${OFFENSIVE_SYSTEMS.map((o) => `<option value="${o.id}" ${plan.offense === o.id ? 'selected' : ''}>${L(o.en, o.zh)}</option>`).join('')}
        </select>
        ${!compact ? `<div class="sheet-sub">${esc(L((OFFENSIVE_SYSTEMS.find((x) => x.id === plan.offense) || OFFENSIVE_SYSTEMS[0]).descEn, (OFFENSIVE_SYSTEMS.find((x) => x.id === plan.offense) || OFFENSIVE_SYSTEMS[0]).descZh))}</div>` : ''}
      </div>

      <div class="pbp-tactic-group">
        <label class="kpi-k" for="coach-def-${sideKey}">${L('DEFENSIVE SCHEME', '防守策略')}</label>
        <select class="lab-select pbp-coach-sel" id="coach-def-${sideKey}" data-tactic="defense" data-side="${sideKey}">
          ${DEFENSIVE_SCHEMES.map((df) => `<option value="${df.id}" ${plan.defense === df.id ? 'selected' : ''}>${L(df.en, df.zh)}</option>`).join('')}
        </select>
        ${!compact ? `<div class="sheet-sub">${esc(L((DEFENSIVE_SCHEMES.find((x) => x.id === plan.defense) || DEFENSIVE_SCHEMES[0]).descEn, (DEFENSIVE_SCHEMES.find((x) => x.id === plan.defense) || DEFENSIVE_SCHEMES[0]).descZh))}</div>` : ''}
      </div>

      <div class="pbp-tactic-group">
        <label class="kpi-k" for="coach-pace-${sideKey}">${L('GAME PACE / TEMPO', '比赛节奏')}</label>
        <select class="lab-select pbp-coach-sel" id="coach-pace-${sideKey}" data-tactic="pace" data-side="${sideKey}">
          ${PACE_MODES.map((pc) => `<option value="${pc.id}" ${plan.pace === pc.id ? 'selected' : ''}>${L(pc.en, pc.zh)}</option>`).join('')}
        </select>
      </div>

      <div class="pbp-tactic-group">
        <label class="kpi-k" for="coach-rot-${sideKey}">${L('ROTATION & SUBSTITUTIONS', '轮换深度与体能管理')}</label>
        <select class="lab-select pbp-coach-sel" id="coach-rot-${sideKey}" data-tactic="rotation" data-side="${sideKey}">
          ${ROTATION_MODES.map((rt) => `<option value="${rt.id}" ${plan.rotation === rt.id ? 'selected' : ''}>${L(rt.en, rt.zh)}</option>`).join('')}
        </select>
      </div>

      <div class="pbp-tactic-group">
        <label class="kpi-k" for="coach-tgt-${sideKey}">${L('DEFENSIVE FOCUS / DOUBLE-TEAM TARGET', '重点盯防 / 包夹目标')}</label>
        <select class="lab-select pbp-coach-sel" id="coach-tgt-${sideKey}" data-tactic="focusTargetId" data-side="${sideKey}">
          ${focusOptions}
        </select>
      </div>

      <div class="pbp-tactic-group">
        <span class="kpi-k">${L('SUBSTITUTION CONTROL', '换人控制权')}</span>
        <button type="button" class="lab-btn lab-btn-sm ${plan.autoSubs !== false ? 'lab-btn-primary' : ''}" data-autosub-toggle="${sideKey}" style="justify-content:space-between;width:100%">
          <span>${plan.autoSubs !== false ? L('Auto-Subs: ON (Smart Rotation)', '自动轮换：开启') : L('Auto-Subs: OFF (100% Manual)', '自动轮换：关闭（纯手动）')}</span>
          <span class="pill" style="font-size:10px;background:rgba(255,255,255,0.18);color:inherit">${plan.autoSubs !== false ? 'AUTO' : 'MANUAL'}</span>
        </button>
      </div>
    </div>
  `;
}

function renderOnCourtPanel(g, side, sideLabel, canManualSub, subPickBenchId, logoHtml = '') {
  const players = side === 'A' ? g.playersA : g.playersB;
  const onCourt = players.filter((p) => p.onCourtSlot >= 0).sort((a, b) => a.onCourtSlot - b.onCourtSlot);
  const bench = players.filter((p) => p.onCourtSlot < 0);
  const pickedBench = canManualSub && subPickBenchId ? players.find((x) => x.id === subPickBenchId) : null;
  const accentCls = side === 'B' ? 'is-b' : 'is-a';
  const titleCol = side === 'B' ? 'var(--red)' : 'var(--blue)';

  return `
    <div class="pbp-court-card ${accentCls}" data-court-side="${side}" data-lineup-sig="${onCourt.map((p) => `${p.onCourtSlot}:${p.id}`).join(',')}">
      <div class="pbp-court-head">
        <strong style="color:${titleCol};display:inline-flex;align-items:center;gap:6px">${logoHtml}${esc(sideLabel)}</strong>
        <span class="sheet-sub num">${L('On Floor', '场上五人')}${subPickBenchId ? ` · <strong style="color:var(--blue)">${L('Tap a starter to swap in ⇄', '点选一名场上球员换下 ⇄')}</strong>` : ''}</span>
      </div>
      <div class="pbp-court-rows">
        ${onCourt.map((p) => {
          const slotLbl = SLOTS_5V5[p.onCourtSlot] || '';
          const sta = Math.round(p.stamina);
          const staCol = staminaColor(sta);
          const foulCls = p.fouls >= 5 ? 'is-crit' : p.fouls >= 4 ? 'is-warn' : '';
          const hotBadge = p.hotStreak >= 2 ? '<span title="Hot hand">🔥</span>' : '';
          let subFitChip = '';
          if (pickedBench) {
            const fit = evaluateSlotPositionFit(pickedBench.inst, slotLbl);
            subFitChip = fit.tier === 'natural'
              ? `<span class="pill pill-green" style="font-size:9.5px;padding:1px 5px">✓ ${L('Fit', '契合')}</span>`
              : fit.tier === 'flex'
                ? `<span class="pill pill-gold" style="font-size:9.5px;padding:1px 5px">${L('Flex', '客串')}</span>`
                : `<span class="pill pill-red" style="font-size:9.5px;padding:1px 5px">${L('OOP', '错位')}</span>`;
          }
          const subTargetAttrs = canManualSub && subPickBenchId
            ? `data-sub-out-side="${side}" data-sub-out-slot="${p.onCourtSlot}" role="button" tabindex="0"`
            : '';
          return `
            <div class="pbp-player-row ${canManualSub && subPickBenchId ? 'is-sub-target' : ''}" data-pbp-pid="${esc(p.id)}" ${subTargetAttrs}>
              <span class="draft-slot-pos ${accentCls}">${slotLbl}</span>
              ${renderAvatarHtml(p.player, { size: 'xs', ver: p.inst?.ver, tm: p.inst?.tm, accent: side === 'B' ? 'red' : 'blue', priority: true })}
              <div class="pbp-p-main">
                <div class="pbp-p-name">
                  <strong>${esc(playerShortName(p.player || p.nameEn))}</strong> <span data-pbp-hot>${hotBadge}</span>
                  <span class="pbp-pf-chip num ${foulCls}" data-pbp-pf>${p.fouls}${L('PF', '犯')}</span>
                  ${subFitChip}
                </div>
                <div class="pbp-p-stat num" data-pbp-stat>
                  ${p.stats.pts}p/${p.stats.reb}r/${p.stats.ast}a${p.stats.stl ? ` · ${p.stats.stl}s` : ''}${p.stats.blk ? ` · ${p.stats.blk}b` : ''}
                </div>
              </div>
              <div class="pbp-sta-box" title="${L('Stamina', '体能')} ${sta}%">
                <span class="num" data-pbp-sta-txt style="font-size:10.5px;font-weight:800;color:${staCol}">${sta}%</span>
                <div class="pbp-sta-track"><div class="pbp-sta-fill" data-pbp-sta-bar style="width:${sta}%;background:${staCol}"></div></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      ${bench.length ? `
        <div class="pbp-bench-strip">
          <div class="kpi-k" style="margin-bottom:4px">${L('BENCH ROTATION (3-MAN)', '替补席（三人轮换）')}</div>
          <div class="pbp-bench-rows">
            ${bench.map((b) => {
              const sta = Math.round(b.stamina);
              const isSelected = subPickBenchId === b.id;
              return `
                <div class="pbp-bench-pill ${isSelected ? 'is-selected' : ''} ${b.fouledOut ? 'is-out' : ''}" data-pbp-bid="${esc(b.id)}">
                  <span class="pbp-bench-nm">
                    <strong>${esc(playerShortName(b.player || b.nameEn))}</strong>
                    <span class="sheet-sub num" data-pbp-bstat>${b.pos} · ${b.stats.pts}p · ${sta}%</span>
                  </span>
                  ${b.fouledOut
                    ? `<span class="pill pill-red" style="font-size:9.5px">${L('6PF OUT', '六犯')}</span>`
                    : canManualSub
                      ? `<button type="button" class="lab-btn lab-btn-sm pbp-sub-in-btn ${isSelected ? 'lab-btn-primary' : ''}" data-sub-in-side="${side}" data-sub-in-id="${esc(b.id)}">${isSelected ? L('Cancel', '取消') : L('Sub In ⇄', '换上 ⇄')}</button>`
                      : `<span class="sheet-sub num">${b.fouls}${L('PF', '犯')}</span>`}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderPlayByPlayRowsHtml(g, filter) {
  const zh = isZh();
  const list = g.events.filter((ev) => {
    if (filter === 'all') return true;
    if (filter === 'highlights') return ev.isHighlight;
    if (filter === 'OT') return ev.q >= 5;
    if (filter.startsWith('Q')) return ev.q === Number(filter.slice(1));
    return true;
  }).slice().reverse();

  return list.slice(0, 140).map((ev, idx) => {
    const sideCls = ev.offSide === 'B' ? 'is-b' : 'is-a';
    const hlCls = ev.isHighlight ? 'is-hl' : '';
    const latestCls = idx === 0 ? 'is-latest' : '';
    const tagCls = ['made_3', 'dunk', 'and1', 'block', 'steal', 'clutch'].includes(ev.type)
      ? (ev.offSide === 'B' ? 'pill-red' : 'pill-blue')
      : ev.type === 'timeout' || ev.type === 'coach' || ev.type === 'foul_out'
        ? 'pill-gold'
        : '';
    return `
      <div class="pbp-ev-row ${sideCls} ${hlCls} ${latestCls}">
        <div class="pbp-ev-meta num">
          <span class="pbp-ev-clock">${qTag(ev.q)} ${ev.clockStr}</span>
          <span class="pbp-ev-score">${ev.scoreA}–${ev.scoreB}</span>
          ${ev.subTag ? `<span class="pill ${tagCls}" style="font-size:9.5px;padding:1px 5px">${esc(ev.subTag)}</span>` : ''}
        </div>
        <div class="pbp-ev-text">${esc(zh ? ev.textZh : ev.textEn)}</div>
      </div>
    `;
  }).join('') || `<div style="padding:20px;text-align:center;color:var(--muted)">${L('No plays match this filter yet.', '该筛选下暂无回合记录。')}</div>`;
}

function renderPlayByPlayFeed(g, filter) {
  const rowsHtml = renderPlayByPlayRowsHtml(g, filter);
  const hasOt = g.quarter >= 5 || g.quarterScoresA.length >= 5;
  const filters = ['all', 'highlights', 'Q1', 'Q2', 'Q3', 'Q4', ...(hasOt ? ['OT'] : [])];

  return `
    <div class="pbp-feed-card">
      <div class="pbp-feed-head">
        <strong>${L('LIVE PLAY-BY-PLAY BROADCAST', '实时文字直播流')}</strong>
        <div class="pbp-feed-filters">
          ${filters.map((f) => {
            const lbl = f === 'all' ? L('All', '全部') : f === 'highlights' ? L('★ Key Plays', '★ 精彩回合') : f;
            return `<button type="button" class="draft-pos-pill ${filter === f ? 'active' : ''}" data-pbp-filter="${f}">${lbl}</button>`;
          }).join('')}
        </div>
      </div>
      <div class="pbp-feed-list" id="pbp-feed-scroll">
        ${rowsHtml}
      </div>
    </div>
  `;
}

function renderScoreboardHtml(g, logoHtmlA = '', logoHtmlB = '', { displayClockSec = null, displayShotClock = null, speedMult = 2 } = {}) {
  const qCols = Math.max(4, g.quarterScoresA.length);
  const clkVal = displayClockSec !== null ? displayClockSec : g.clockSec;
  const scVal = displayShotClock !== null ? Math.ceil(displayShotClock) : (g._isSecondChancePoss ? 14 : 24);
  const scCls = scVal <= 4 ? 'is-crit' : scVal <= 7 ? 'is-warn' : '';
  return `
    <div class="pbp-scoreboard" id="pbp-sb-mount">
      <div class="pbp-sb-side is-a">
        <div class="pbp-sb-name">${logoHtmlA}<span>${esc(g.labelA)}</span> ${g.possession === 'A' && !g.finished ? '<span class="pbp-ball-dot" title="Possession">🏀</span>' : ''}</div>
        <div class="pbp-sb-score num">${g.scoreA}</div>
        <div class="pbp-sb-meta num">
          <span>${L('FOULS', '犯规')} ${g.teamFoulsA}${g.teamFoulsA >= 5 ? ` <strong class="pbp-bonus-tag">${L('BONUS', '加罚')}</strong>` : ''}</span>
          <span>${L('TO', '暂停')} ${g.timeoutsA}</span>
        </div>
      </div>

      <div class="pbp-sb-center">
        <div class="pbp-sb-clock-pill num">
          <span class="pbp-sb-q" id="pbp-live-q">${g.finished ? L('FINAL', '终场') : qTag(g.quarter)}</span>
          <span class="pbp-sb-time" id="pbp-live-clock">${g.finished ? `G${g.gameNumber}` : fmtLiveClock(clkVal)}</span>
          ${!g.finished ? `<span class="pbp-sb-shotclock ${scCls}" id="pbp-live-shotclock" title="${L('24-Second Shot Clock', '24秒进攻倒计时')}">${String(Math.max(0, Math.min(24, scVal))).padStart(2, '0')}</span>` : ''}
          ${!g.finished ? `<span class="pbp-sb-speed-tag" id="pbp-live-speed-tag">${speedMult}×</span>` : ''}
        </div>
        <div class="pbp-linescore-wrap">
          <table class="pbp-linescore num">
            <thead>
              <tr>
                <th></th>
                ${Array.from({ length: qCols }, (_, qi) => `<th>${qi < 4 ? `Q${qi + 1}` : `OT${qi - 3}`}</th>`).join('')}
                <th>T</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="color:#93C5FD;font-weight:800">${L('BLU', '蓝')}</td>
                ${Array.from({ length: qCols }, (_, qi) => `<td>${g.quarterScoresA[qi] ?? '—'}</td>`).join('')}
                <td><strong>${g.scoreA}</strong></td>
              </tr>
              <tr>
                <td style="color:#FCA5A5;font-weight:800">${L('RED', '红')}</td>
                ${Array.from({ length: qCols }, (_, qi) => `<td>${g.quarterScoresB[qi] ?? '—'}</td>`).join('')}
                <td><strong>${g.scoreB}</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
        ${renderWinProbSparklineSvg(g.timeline, g.labelA, g.labelB)}
      </div>

      <div class="pbp-sb-side is-b">
        <div class="pbp-sb-name">${g.possession === 'B' && !g.finished ? '<span class="pbp-ball-dot" title="Possession">🏀</span>' : ''}<span>${esc(g.labelB)}</span>${logoHtmlB}</div>
        <div class="pbp-sb-score num">${g.scoreB}</div>
        <div class="pbp-sb-meta num">
          <span>${L('FOULS', '犯规')} ${g.teamFoulsB}${g.teamFoulsB >= 5 ? ` <strong class="pbp-bonus-tag">${L('BONUS', '加罚')}</strong>` : ''}</span>
          <span>${L('TO', '暂停')} ${g.timeoutsB}</span>
        </div>
      </div>
    </div>
  `;
}

function renderTeamBoxTable(players, label, side) {
  const titleCol = side === 'B' ? 'var(--red)' : 'var(--blue)';
  const sorted = players.slice().sort((a, b) => (b.isStarter ? 1 : 0) - (a.isStarter ? 1 : 0) || b.stats.pts - a.stats.pts);
  const tot = players.reduce((acc, p) => {
    acc.pts += p.stats.pts; acc.reb += p.stats.reb; acc.ast += p.stats.ast;
    acc.stl += p.stats.stl; acc.blk += p.stats.blk; acc.tov += p.stats.tov;
    acc.pf += p.stats.pf; acc.fgm += p.stats.fgm; acc.fga += p.stats.fga;
    acc.tpm += p.stats.tpm; acc.tpa += p.stats.tpa; acc.ftm += p.stats.ftm; acc.fta += p.stats.fta;
    return acc;
  }, { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0 });
  const fgPct = tot.fga ? ((tot.fgm / tot.fga) * 100).toFixed(1) : '0.0';
  const tpPct = tot.tpa ? ((tot.tpm / tot.tpa) * 100).toFixed(1) : '0.0';
  const ftPct = tot.fta ? ((tot.ftm / tot.fta) * 100).toFixed(1) : '0.0';

  return `
    <div class="pbp-box-block">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;flex-wrap:wrap;gap:4px 8px">
        <strong style="color:${titleCol};font-size:14px">${esc(label)}</strong>
        <span class="sheet-sub num pbp-box-splits">FG ${tot.fgm}/${tot.fga} (${fgPct}%) · 3P ${tot.tpm}/${tot.tpa} (${tpPct}%) · FT ${tot.ftm}/${tot.fta} (${ftPct}%)</span>
      </div>
      <div class="table-scroll">
        <table class="ed-table pbp-box-table">
          <thead>
            <tr>
              <th>${L('Player', '球员')}</th>
              <th class="r">${L('MIN', '时间')}</th>
              <th class="r">${L('PTS', '得分')}</th>
              <th class="r">${L('REB', '篮板')}</th>
              <th class="r">${L('AST', '助攻')}</th>
              <th class="r">${L('STL', '抢断')}</th>
              <th class="r">${L('BLK', '盖帽')}</th>
              <th class="r">${L('TO', '失误')}</th>
              <th class="r">${L('PF', '犯规')}</th>
              <th class="r">${L('FG', '投篮')}</th>
              <th class="r">${L('3P', '三分')}</th>
              <th class="r">${L('FT', '罚球')}</th>
              <th class="r">+/-</th>
            </tr>
          </thead>
          <tbody>
            ${sorted.map((p) => {
              const s = p.stats;
              const roleTag = p.isStarter ? SLOTS_5V5[p.homeSlotIdx] : L('BN', '替');
              const pmStr = s.plusMinus > 0 ? `+${s.plusMinus}` : String(s.plusMinus);
              return `
                <tr class="${p.onCourtSlot >= 0 ? 'is-on-floor' : ''}">
                  <td style="white-space:nowrap">
                    <span class="pill" style="font-size:9.5px;padding:1px 4px;margin-right:4px">${roleTag}</span>
                    <strong>${esc(playerShortName(p.player || p.nameEn))}</strong>
                    ${p.fouledOut ? `<span class="pill pill-red" style="font-size:9px;margin-left:3px">OUT</span>` : ''}
                  </td>
                  <td class="r num">${fmtMin(p.secPlayed)}</td>
                  <td class="r num"><strong>${s.pts}</strong></td>
                  <td class="r num">${s.reb}</td>
                  <td class="r num">${s.ast}</td>
                  <td class="r num">${s.stl}</td>
                  <td class="r num">${s.blk}</td>
                  <td class="r num">${s.tov}</td>
                  <td class="r num" style="color:${p.fouls >= 5 ? 'var(--red)' : 'inherit'}">${s.pf}</td>
                  <td class="r num">${s.fgm}-${s.fga}</td>
                  <td class="r num">${s.tpm}-${s.tpa}</td>
                  <td class="r num">${s.ftm}-${s.fta}</td>
                  <td class="r num" style="color:${s.plusMinus > 0 ? 'var(--green)' : s.plusMinus < 0 ? 'var(--red)' : 'var(--muted)'}">${pmStr}</td>
                </tr>
              `;
            }).join('')}
            <tr style="border-top:1.5px solid var(--border-strong);font-weight:800;background:var(--bg)">
              <td>${L('TOTAL', '合计')}</td>
              <td class="r num">—</td>
              <td class="r num">${tot.pts}</td>
              <td class="r num">${tot.reb}</td>
              <td class="r num">${tot.ast}</td>
              <td class="r num">${tot.stl}</td>
              <td class="r num">${tot.blk}</td>
              <td class="r num">${tot.tov}</td>
              <td class="r num">${tot.pf}</td>
              <td class="r num">${tot.fgm}-${tot.fga}</td>
              <td class="r num">${tot.tpm}-${tot.tpa}</td>
              <td class="r num">${tot.ftm}-${tot.fta}</td>
              <td class="r num">—</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* ===================================================
   MAIN BROADCAST & HEAD COACH STUDIO RENDERER
   =================================================== */
export function renderCoachBroadcastStudio(mountEl, cfg, cb) {
  if (!mountEl) return;
  const {
    series,
    rosterA,
    rosterB,
    labelA,
    labelB,
    byId,
    ruleset = 'neutral',
    fitWeight = 0.28,
    seed = 20270501,
    userSide = 'A', // 'A' | 'B' | 'both' (hotseat)
    preGameProbA = null,
    is5v5Quick = false,
    logoCodeA = null,
    logoCodeB = null,
    logoYearA = null,
    logoYearB = null,
  } = cfg;

  if (!series) return;
  const effectiveAiSide = userSide === 'both' ? null : (userSide === 'B' ? 'A' : 'B');
  series.aiSide = effectiveAiSide;
  const logoHtmlA = logoCodeA ? renderTeamLogoHtml(logoCodeA, { year: logoYearA, size: 'sm' }) : '';
  const logoHtmlB = logoCodeB ? renderTeamLogoHtml(logoCodeB, { year: logoYearB, size: 'sm' }) : '';
  if (!series._uiCoachTab) series._uiCoachTab = userSide === 'B' ? 'B' : 'A';
  if (series._subPickBenchId === undefined) series._subPickBenchId = null;
  if (series._subPickSide === undefined) series._subPickSide = null;
  if (series._camMode === undefined) series._camMode = '2k';
  if (series._viewMode === undefined) series._viewMode = '3d';
  if (series.arcadeClutch === undefined) series.arcadeClutch = true;
  if (!series.speedMult) series.speedMult = 2; // Default 2x True Sim (48m NBA game in 24 real minutes!)
  const use3DArena = series._viewMode !== '2d' && isWebGLSupported();

  const myCoachSide = userSide === 'both' ? series._uiCoachTab : (userSide === 'B' ? 'B' : 'A');
  const nextGameNum = series.games.length + 1;

  // Determine which game to inspect: live activeGame OR completed replay selected via pill
  const displayGame = series.inspectGameIdx >= 0 && series.games[series.inspectGameIdx]
    ? series.games[series.inspectGameIdx].gameState
    : series.activeGame;

  const isInspectingOld = series.inspectGameIdx >= 0;

  // --- 1. Series Ribbon Header (Best-of-7 Game-by-Game Tracker) ---
  const seriesScoreHtml = `
    <div class="pbp-series-bar">
      <div class="pbp-series-title">
        <span class="kpi-k" style="color:var(--gold-text)">${L('HEAD COACH LIVE BROADCAST · BEST OF 7', '主帅临场指挥 · 七场四胜文字直播')}</span>
        <div class="pbp-series-score num">
          <span class="pbp-series-side is-a">${logoHtmlA}<span class="pbp-series-nm">${esc(labelA)}</span> <strong>${series.winsA}</strong></span>
          <span style="color:var(--subtle)">—</span>
          <span class="pbp-series-side is-b"><strong>${series.winsB}</strong> <span class="pbp-series-nm">${esc(labelB)}</span>${logoHtmlB}</span>
        </div>
      </div>
      <div class="pbp-games-strip">
        ${Array.from({ length: 7 }, (_, i) => {
          const gm = series.games[i];
          const isCurLive = !isInspectingOld && series.activeGame && series.activeGame.gameNumber === i + 1;
          const isSelected = series.inspectGameIdx === i;
          if (gm) {
            const winCls = gm.winner === 'A' ? 'is-win-a' : 'is-win-b';
            return `<button type="button" class="pbp-gm-chip ${winCls} ${isSelected ? 'is-selected' : ''}" data-inspect-gm="${i}">G${gm.gameNumber}: ${gm.scoreA}–${gm.scoreB}</button>`;
          }
          if (isCurLive) {
            return `<button type="button" class="pbp-gm-chip is-live" data-inspect-gm="-1">● G${i + 1} ${L('LIVE', '直播中')}</button>`;
          }
          if (!series.seriesWinner && i === series.games.length) {
            return `<span class="pbp-gm-chip is-next">G${i + 1} ${L('NEXT', '待战')}</span>`;
          }
          return `<span class="pbp-gm-chip is-future">G${i + 1}</span>`;
        }).join('')}
      </div>
    </div>
  `;

  // --- 2. Series Champion Banner (when 4 wins reached) ---
  let champHtml = '';
  if (series.seriesWinner && series.seriesMvp) {
    const winName = series.seriesWinner === 'A' ? labelA : labelB;
    const scoreTxt = series.seriesWinner === 'A' ? `${series.winsA}–${series.winsB}` : `${series.winsB}–${series.winsA}`;
    const winRoster = series.seriesWinner === 'A' ? rosterA : rosterB;
    const mvpSlot = (winRoster || []).find((x) => x && x.id === series.seriesMvp.player?.id);
    champHtml = `
      <div class="pk-series-banner ${series.seriesWinner === 'A' ? 'is-a' : 'is-b'}" style="margin-bottom:14px">
        <div>
          <div class="kpi-k" style="color:rgba(255,255,255,0.78)">${L('BEST-OF-7 SERIES CHAMPION', '七场四胜总冠军')}</div>
          <strong style="font-family:var(--font-display);font-size:32px;letter-spacing:0.02em">
            🏆 ${esc(winName)} ${L('WINS SERIES', '夺得系列赛')} ${scoreTxt}
          </strong>
        </div>
        <div style="display:flex;align-items:center;gap:12px;text-align:right;flex-wrap:wrap;justify-content:flex-end">
          <div>
            <div class="kpi-k" style="color:#FCD34D">${L('FINALS MVP', '系列赛 MVP')}</div>
            <strong style="font-size:17px">${esc(playerDisplayName(series.seriesMvp.player))}</strong>
            <div class="num" style="font-size:12px;opacity:0.92">${series.seriesMvp.ppg}p / ${series.seriesMvp.rpg}r / ${series.seriesMvp.apg}a</div>
          </div>
          ${renderAvatarHtml(series.seriesMvp.player, { size: 'md', ver: mvpSlot?.ver ?? series.seriesMvp.ver, tm: mvpSlot?.tm || null, accent: 'gold', priority: true })}
          ${cb?.onShareSeriesPoster ? `<button type="button" class="lab-btn lab-btn-sm" id="btn-pbp-share-champ" style="background:rgba(255,255,255,0.16);border-color:rgba(255,255,255,0.38);color:#fff">📸 ${L('Share Champion Poster', '分享总冠军海报')}</button>` : ''}
        </div>
      </div>
    `;
  }

  // --- 3. Head Coach Locker Room (when no active game is running & series not finished, OR inspecting finished game) ---
  let lockerHtml = '';
  if (!displayGame && !series.seriesWinner) {
    // Build lightweight opponent player list for defensive focus dropdown
    const previewG = createLiveGameState({
      rosterA, rosterB, labelA, labelB, byId, ruleset, fitWeight,
      coachA: series.coachA, coachB: series.coachB,
      aiSide: effectiveAiSide, preGameProbA,
      seed: seed + nextGameNum * 131, gameNumber: nextGameNum,
    });
    const oppPlayers = myCoachSide === 'A' ? previewG.playersB : previewG.playersA;
    const curPlan = myCoachSide === 'A' ? series.coachA : series.coachB;
    const aiNotes = isZh() ? series.aiAdaptNotesZh : series.aiAdaptNotesEn;

    lockerHtml = `
      <div class="pbp-locker-room" id="pbp-locker-room">
        <div class="pbp-locker-head">
          <div>
            <div class="kpi-k" style="color:var(--blue)">${L(`GAME ${nextGameNum} HEAD COACH LOCKER ROOM`, `第 ${nextGameNum} 场 · 主帅战术更衣室`)}</div>
            <h4 style="margin:2px 0 0;font-family:var(--font-display);font-size:24px;color:var(--ink)">
              ${nextGameNum === 1
                ? L('Set Your Game 1 Tactical Blueprint & Rotation', '布置 G1 首发战术体系与八人轮换策略')
                : L(`Adjust Tactics & Lineup for Game ${nextGameNum}`, `复盘调整战术与轮换，备战第 ${nextGameNum} 场`)}
            </h4>
          </div>
          ${userSide === 'both' ? `
            <div class="draft-seg" role="group">
              <button type="button" class="draft-seg-btn ${series._uiCoachTab === 'A' ? 'active' : ''}" data-coach-tab="A">${esc(labelA)}</button>
              <button type="button" class="draft-seg-btn ${series._uiCoachTab === 'B' ? 'active' : ''}" data-coach-tab="B">${esc(labelB)}</button>
            </div>
          ` : ''}
        </div>

        ${aiNotes.length && userSide !== 'both' ? `
          <div class="pbp-ai-scout-box">
            <strong style="color:var(--red)">📋 ${L(`AI Head Coach Game ${nextGameNum} Scouting Adjustment:`, `AI 主帅第 ${nextGameNum} 场针对性变阵情报：`)}</strong>
            <ul>
              ${aiNotes.map((n) => `<li>${esc(n)}</li>`).join('')}
            </ul>
          </div>
        ` : ''}

        ${renderCoachTacticsForm(curPlan, oppPlayers, myCoachSide, { compact: false })}

        <div class="pbp-locker-tip sheet-sub">
          💡 ${L('Tip: You can also click any 2 players on your Roster Board below (including 6TH/7TH/8TH bench!) to change starters before tip-off.', '提示：赛前仍可点击下方己方阵容任意两位球员（含 6TH/7TH/8TH 替补！）随时调整首发与替补名单。')}
        </div>

        <div class="pbp-locker-actions">
          <button type="button" class="lab-btn lab-btn-primary" id="btn-pbp-tipoff">
            🏀 ${L(`Tip-Off Game ${nextGameNum} (Live Play-by-Play)`, `开启第 ${nextGameNum} 场实时文字直播`)}
          </button>
          <button type="button" class="lab-btn" id="btn-pbp-instant-game">
            ⚡ ${L(`Instant Sim Game ${nextGameNum}`, `秒速模拟第 ${nextGameNum} 场`)}
          </button>
          <button type="button" class="lab-btn" id="btn-pbp-sim-rest">
            ⏩ ${L('Fast-Sim Rest of Series', '快进模拟剩余系列赛')}
          </button>
        </div>
      </div>
    `;
  }

  // --- 4. Live Game Broadcast Deck (or Completed Game Replay Deck) ---
  let liveDeckHtml = '';
  if (displayGame) {
    const g = displayGame;
    const isLivePlayable = !g.finished && !isInspectingOld;
    const qCols = Math.max(4, g.quarterScoresA.length);
    const activeCoachPlan = myCoachSide === 'A' ? g.coachA : g.coachB;
    const oppPlayers = myCoachSide === 'A' ? g.playersB : g.playersA;
    const myTimeouts = myCoachSide === 'A' ? g.timeoutsA : g.timeoutsB;

    const mvpObj = g.finished ? computeGameMvp(g) : null;

    liveDeckHtml = `
      <div class="pbp-live-arena" id="pbp-live-arena">
        ${renderScoreboardHtml(g, logoHtmlA, logoHtmlB, {
          displayClockSec: (!isInspectingOld && series._liveCtrl && series._liveCtrl.sim.g === g) ? series._liveCtrl.sim.displayClockSec : g.clockSec,
          displayShotClock: (!isInspectingOld && series._liveCtrl && series._liveCtrl.sim.g === g) ? series._liveCtrl.sim.displayShotClock : (g._isSecondChancePoss ? 14 : 24),
          speedMult: series.speedMult || 2,
        })}

        <div class="pbp-controls-strip">
          ${isLivePlayable ? `
            <div class="pbp-ctrl-left">
              <button type="button" class="lab-btn ${series.playing ? 'lab-btn-red' : 'lab-btn-primary'} lab-btn-sm" id="btn-pbp-playtoggle">
                ${series.playing ? `⏸ ${L('Pause', '暂停直播')}` : `▶ ${L('Play Live', '继续直播')}`}
              </button>
              <button type="button" class="lab-btn lab-btn-sm" id="btn-pbp-step1" title="${L('Advance 1 possession', '单回合步进')}">+1 ${L('Play', '回合')}</button>
              <div class="draft-seg pbp-speed-seg" role="group" aria-label="Real-Time Basketball Speed">
                ${LIVE_SPEED_PRESETS.map((sp) => `
                  <button type="button" class="draft-seg-btn ${(series.speedMult || 2) === sp.mult ? 'active' : ''}" data-pbp-speed="${sp.mult}" title="${esc(L(`${sp.label} Continuous Sim (${sp.subEn})`, `${sp.label} 连续模拟（${sp.subZh}）`))}">
                    ${sp.label}<span class="pbp-spd-sub"> ${esc(L(sp.subEn.split(' ')[0], sp.subZh.replace(/[^0-9分]/g, '')))}</span>
                  </button>
                `).join('')}
              </div>
              <button type="button" class="lab-btn lab-btn-sm" id="btn-pbp-sim-q">${L('End Qtr', '打完本节')}</button>
              <button type="button" class="lab-btn lab-btn-sm" id="btn-pbp-clutch">${L('→ Clutch', '直达末节关键时刻')}</button>
              <button type="button" class="lab-btn lab-btn-sm" id="btn-pbp-finish">${L('Finish Game', '直接终场')}</button>
            </div>
            <div class="pbp-ctrl-right">
              <button type="button" class="lab-btn lab-btn-sm ${series.huddleOpen ? 'lab-btn-primary' : ''}" id="btn-pbp-timeout" ${myTimeouts <= 0 && !series.huddleOpen ? 'disabled' : ''}>
                ⏱ ${series.huddleOpen ? L('Close Coach Huddle', '收起临场战术板') : L(`Timeout & Coach (${myTimeouts})`, `叫暂停调整战术 (${myTimeouts})`)}
              </button>
              <button type="button" class="lab-btn lab-btn-sm ${series.showBoxScore ? 'lab-btn-primary' : ''}" id="btn-pbp-boxtoggle">
                📊 ${L('Box Score', '技术统计')}
              </button>
            </div>
          ` : `
            <div class="pbp-ctrl-left">
              ${mvpObj ? `
                <span class="pill pill-gold">🏆 ${L(`G${g.gameNumber} MVP`, `G${g.gameNumber} 最佳`)}: ${esc(playerShortName(mvpObj.player))} (${mvpObj.stats.pts}p/${mvpObj.stats.reb}r/${mvpObj.stats.ast}a)</span>
              ` : ''}
              <button type="button" class="lab-btn lab-btn-sm ${series.showBoxScore ? 'lab-btn-primary' : ''}" id="btn-pbp-boxtoggle">
                📊 ${series.showBoxScore ? L('Hide Box Score', '收起技术统计') : is5v5Quick ? L('Full Box Score', '查看全场技术统计') : L('Full 8-Man Box Score', '查看全场 8 人数据')}
              </button>
            </div>
            <div class="pbp-ctrl-right">
              ${!series.seriesWinner ? `
                <button type="button" class="lab-btn lab-btn-primary lab-btn-sm" id="btn-pbp-next-locker">
                  📋 ${L(`Adjust Tactics for Game ${nextGameNum} →`, `进入更衣室调整战术 · 备战 G${nextGameNum} →`)}
                </button>
              ` : `
                <button type="button" class="lab-btn lab-btn-primary lab-btn-sm" id="btn-pbp-new-series">
                  ↻ ${L('Play New Best-of-7 Series', '重开七场四胜系列赛')}
                </button>
              `}
            </div>
          `}
        </div>

        ${isLivePlayable && series.huddleOpen ? `
          <div class="pbp-huddle-drawer" id="pbp-huddle-drawer">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
              <strong style="color:var(--blue)">📋 ${L('LIVE COACH HUDDLE — Changes take effect on the very next possession!', '临场战术暂停面板 — 调整后下一回合立刻生效！')}</strong>
              ${userSide === 'both' ? `
                <div class="draft-seg" role="group">
                  <button type="button" class="draft-seg-btn ${series._uiCoachTab === 'A' ? 'active' : ''}" data-coach-tab="A">${esc(labelA)}</button>
                  <button type="button" class="draft-seg-btn ${series._uiCoachTab === 'B' ? 'active' : ''}" data-coach-tab="B">${esc(labelB)}</button>
                </div>
              ` : ''}
            </div>
            ${renderCoachTacticsForm(activeCoachPlan, oppPlayers, myCoachSide, { compact: true })}
            <div class="sheet-sub" style="margin-top:6px">
              🔄 ${L('Manual Sub: Click "Sub In ⇄" on any bench player below, then click the starter you want to replace.', '手动换人：点击下方替补席球员的「换上 ⇄」，再点击场上对应位置球员即可立即完成换人。')}
            </div>
          </div>
        ` : ''}

        ${use3DArena
          ? renderArena3DShellHtml(g, { camMode: series._camMode, showTrophy: Boolean(series.seriesWinner && g.finished) })
          : `<div style="position:relative">
              ${isWebGLSupported() ? `<button type="button" class="arena3d-cam-btn" data-toggle-3d="1" style="position:absolute;top:14px;right:14px;z-index:5;background:rgba(15,23,42,0.85);color:#fff;border:1px solid rgba(255,255,255,0.22)">🎥 ${L('Switch to 3D Arena', '切换 3D 实景球馆')}</button>` : ''}
              ${renderSimCastCourtHtml(g)}
              <div class="arena3d-meter-mount" id="arena3d-meter-mount"></div>
            </div>`}

        ${renderPlayCallDeckHtml(g, myCoachSide, { arcadeClutch: series.arcadeClutch !== false, isLivePlayable })}

        <div class="pbp-stage-grid">
          <div class="pbp-courts-col" id="pbp-courts-mount">
            ${renderOnCourtPanel(g, 'A', g.labelA, isLivePlayable && (userSide === 'A' || userSide === 'both'), series._subPickSide === 'A' ? series._subPickBenchId : null, logoHtmlA)}
            ${renderOnCourtPanel(g, 'B', g.labelB, isLivePlayable && (userSide === 'B' || userSide === 'both'), series._subPickSide === 'B' ? series._subPickBenchId : null, logoHtmlB)}
          </div>
          <div class="pbp-feed-col">
            ${renderPlayByPlayFeed(g, series.filter || 'all')}
            ${renderLiveTeamCompareStrip(g)}
          </div>
        </div>

        ${(series.showBoxScore || g.finished) ? `
          <div class="pbp-boxscore-panel" id="pbp-boxscore-panel">
            <div class="pbp-hustle-strip num">
              <span>${L('Paint Pts', '内线得分')}: <strong style="color:var(--blue)">${g.teamStatsA.paintPts}</strong>–<strong style="color:var(--red)">${g.teamStatsB.paintPts}</strong></span>
              <span>${L('Fastbreak', '快攻得分')}: <strong style="color:var(--blue)">${g.teamStatsA.fbPts}</strong>–<strong style="color:var(--red)">${g.teamStatsB.fbPts}</strong></span>
              <span>${L('2nd Chance', '二次进攻')}: <strong style="color:var(--blue)">${g.teamStatsA.secondChancePts}</strong>–<strong style="color:var(--red)">${g.teamStatsB.secondChancePts}</strong></span>
              <span>${L('Bench Pts', '替补得分')}: <strong style="color:var(--blue)">${g.teamStatsA.benchPts}</strong>–<strong style="color:var(--red)">${g.teamStatsB.benchPts}</strong></span>
              <span>${L('Lead Changes', '交替领先')}: <strong>${g.leadChanges}</strong></span>
            </div>
            <div class="pbp-box-grid">
              ${renderTeamBoxTable(g.playersA, g.labelA, 'A')}
              ${renderTeamBoxTable(g.playersB, g.labelB, 'B')}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  // Preserve PBP feed reading position across full re-renders if user scrolled down!
  const prevScrollEl = mountEl.querySelector('#pbp-feed-scroll');
  const prevScrollTop = prevScrollEl ? prevScrollEl.scrollTop : 0;
  const prevScrollHeight = prevScrollEl ? prevScrollEl.scrollHeight : 0;

  // Cleanly dispose any previous 3D WebGL renderer or 2D loop before replacing DOM
  if (lastMountedArenaEl && lastMountedArenaEl !== mountEl) {
    disposeArena3D(lastMountedArenaEl);
    disposeSimCastContinuous(lastMountedArenaEl);
  }
  disposeArena3D(mountEl);
  disposeSimCastContinuous(mountEl);

  mountEl.innerHTML = `
    <div class="pbp-studio-shell">
      ${seriesScoreHtml}
      ${champHtml}
      ${lockerHtml}
      ${liveDeckHtml}
    </div>
  `;

  if (prevScrollTop > 24) {
    const nextScrollEl = mountEl.querySelector('#pbp-feed-scroll');
    if (nextScrollEl) {
      nextScrollEl.scrollTop = prevScrollTop + Math.max(0, nextScrollEl.scrollHeight - prevScrollHeight);
    }
  }

  /* ===================================================
     INTERACTIVE EVENT WIRING & v9.0 CONTINUOUS 60FPS SIM
     =================================================== */
  const repaintStudio = () => renderCoachBroadcastStudio(mountEl, cfg, cb);

  const triggerPlayFeedback = (g) => {
    const latestEv = g.events && g.events.length ? g.events[g.events.length - 1] : null;
    if (!latestEv) return;
    const approxSpeedMs = series.speedMult >= 8 ? 200 : series.speedMult >= 4 ? 380 : 600;
    playBroadcastEventSfx(latestEv, g, { speedMs: approxSpeedMs });
    if (latestEv.type === 'dunk' || latestEv.type === 'block' || latestEv.type === 'and1' || (latestEv.type === 'made_3' && latestEv.isClutch)) {
      triggerArenaShake(mountEl.querySelector('#simcast-court-mount'), latestEv.type === 'dunk' ? 'heavy' : 'med');
    }
    if (latestEv.deltaA > 0) {
      const sA = mountEl.querySelector('.pbp-sb-side.is-a .pbp-sb-score');
      if (sA) { sA.classList.remove('is-bump'); void sA.offsetWidth; sA.classList.add('is-bump'); }
    }
    if (latestEv.deltaB > 0) {
      const sB = mountEl.querySelector('.pbp-sb-side.is-b .pbp-sb-score');
      if (sB) { sB.classList.remove('is-bump'); void sB.offsetWidth; sB.classList.add('is-bump'); }
    }
  };

  const celebrateIfChampion = () => {
    if (series.seriesWinner && !series._celebratedWinner) {
      series._celebratedWinner = series.seriesWinner;
      playSfx('championFanfare');
      celebrateChampionConfetti(series.seriesWinner);
    }
  };

  // Reusable sub-button binder so in-place lineup refreshes never tear down the 3D WebGL arena!
  const bindSubPanelHandlers = () => {
    mountEl.querySelectorAll('[data-sub-in-side][data-sub-in-id]').forEach((btn) =>
      btn.addEventListener('click', () => {
        stopBroadcastPlayback();
        series.playing = false;
        const side = btn.dataset.subInSide;
        const bid = btn.dataset.subInId;
        if (series._subPickBenchId === bid && series._subPickSide === side) {
          series._subPickBenchId = null;
          series._subPickSide = null;
        } else {
          series._subPickBenchId = bid;
          series._subPickSide = side;
        }
        repaintStudio();
      })
    );

    mountEl.querySelectorAll('[data-sub-out-side][data-sub-out-slot]').forEach((row) =>
      row.addEventListener('click', () => {
        if (!series.activeGame || series.activeGame.finished || !series._subPickBenchId) return;
        const side = row.dataset.subOutSide;
        const slotIdx = Number(row.dataset.subOutSlot);
        if (side !== series._subPickSide) return;
        const ok = makeManualSubstitution(series.activeGame, side, slotIdx, series._subPickBenchId);
        series._subPickBenchId = null;
        series._subPickSide = null;
        if (ok) {
          series._liveCtrl?.syncActorsWithLineups?.(false);
          playSfx('swap');
          cb?.showToast?.(L('Substitution complete!', '换人调整已生效！'));
        }
        repaintStudio();
      })
    );
  };

  // Smooth ~10Hz in-place Game Clock & 24s Shot Clock HUD updater (ZERO DOM thrash!)
  let lastHudClockStr = '';
  let lastHudShotStr = '';
  let lastHudQStr = '';
  const syncLiveClocksInPlace = (sim) => {
    if (!sim || !mountEl.isConnected) return;
    const qStr = sim.g.finished ? L('FINAL', '终场') : qTag(sim.displayQuarter);
    const clkStr = sim.g.finished ? `G${sim.g.gameNumber}` : fmtLiveClock(sim.displayClockSec);
    const scNum = Math.max(0, Math.min(24, Math.ceil(sim.displayShotClock)));
    const scStr = String(scNum).padStart(2, '0');

    if (qStr !== lastHudQStr) {
      lastHudQStr = qStr;
      const qEl = mountEl.querySelector('#pbp-live-q');
      if (qEl) qEl.textContent = qStr;
    }
    if (clkStr !== lastHudClockStr) {
      lastHudClockStr = clkStr;
      const cEl = mountEl.querySelector('#pbp-live-clock');
      if (cEl) cEl.textContent = clkStr;
    }
    if (scStr !== lastHudShotStr) {
      lastHudShotStr = scStr;
      const sEl = mountEl.querySelector('#pbp-live-shotclock');
      if (sEl) {
        sEl.textContent = scStr;
        sEl.classList.toggle('is-crit', scNum <= 4);
        sEl.classList.toggle('is-warn', scNum > 4 && scNum <= 7);
      }
    }
  };

  const patchLiveTickInPlace = (g, { fromContinuousCommit = false } = {}) => {
    const sbMount = mountEl.querySelector('#pbp-sb-mount');
    if (sbMount) {
      const ctrl = series._liveCtrl && series._liveCtrl.sim.g === g ? series._liveCtrl : null;
      sbMount.outerHTML = renderScoreboardHtml(g, logoHtmlA, logoHtmlB, {
        displayClockSec: ctrl ? ctrl.sim.displayClockSec : g.clockSec,
        displayShotClock: ctrl ? ctrl.sim.displayShotClock : (g._isSecondChancePoss ? 14 : 24),
        speedMult: series.speedMult || 2,
      });
      lastHudClockStr = '';
      lastHudShotStr = '';
      lastHudQStr = '';
    }

    if (use3DArena) {
      if (fromContinuousCommit) {
        notifyArena3DLiveCommit(mountEl, g, { showTrophyNow: Boolean(series.seriesWinner && g.finished) });
      } else {
        updateArena3D(mountEl, g, { showTrophyNow: Boolean(series.seriesWinner && g.finished) });
      }
    } else if (!fromContinuousCommit) {
      updateSimCastCourt(mountEl, g);
    }
    triggerPlayFeedback(g);

    // Keep 4-Card Play Deck armed/active state synced cleanly!
    const deckEl = mountEl.querySelector('#arena-playdeck-bar');
    if (deckEl) {
      const qPlay = myCoachSide === 'B' ? g.queuedPlayB : g.queuedPlayA;
      deckEl.querySelectorAll('.play-card[data-playcall]').forEach((btn) => {
        const isQ = btn.dataset.playcall === qPlay;
        btn.classList.toggle('is-queued', isQ);
        const existingArm = btn.querySelector('.play-card-armed');
        if (isQ && !existingArm) {
          const sp = document.createElement('span');
          sp.className = 'play-card-armed';
          sp.textContent = L('ARMED', '已就绪');
          btn.appendChild(sp);
        } else if (!isQ && existingArm) {
          existingArm.remove();
        }
      });
      const shotBtn = deckEl.querySelector('#btn-arcade-take-shot');
      if (shotBtn) {
        const isUserP = userSide === 'both' || g.possession === myCoachSide;
        shotBtn.classList.toggle('is-def', !isUserP);
        shotBtn.innerHTML = `<span class="arcade-shot-icon">${isUserP ? '🎯' : '✋'}</span><span>${isUserP ? L('TAKE THE SHOT!', '亲自出手 (绿条)!') : L('CONTEST / SWAT!', '亲自封盖干扰!')}</span>`;
      }
    }

    const feedEl = mountEl.querySelector('#pbp-feed-scroll');
    if (feedEl) {
      const st = feedEl.scrollTop;
      const sh = feedEl.scrollHeight;
      feedEl.innerHTML = renderPlayByPlayRowsHtml(g, series.filter || 'all');
      if (st > 24) {
        feedEl.scrollTop = st + Math.max(0, feedEl.scrollHeight - sh);
      }
    }

    const cmpMount = mountEl.querySelector('#pbp-live-compare-mount');
    if (cmpMount) cmpMount.outerHTML = renderLiveTeamCompareStrip(g);

    // Patch on-court player stats/stamina/fouls in place — AND on auto-subs, patch ONLY `#pbp-courts-mount`
    // so the continuous 3D WebGL hardwood arena NEVER flashes or tears down during a 48-minute game!
    let lineupChanged = false;
    for (const side of ['A', 'B']) {
      const card = mountEl.querySelector(`.pbp-court-card[data-court-side="${side}"]`);
      const players = side === 'A' ? g.playersA : g.playersB;
      const onCourt = players.filter((p) => p.onCourtSlot >= 0).sort((a, b) => a.onCourtSlot - b.onCourtSlot);
      const sig = onCourt.map((p) => `${p.onCourtSlot}:${p.id}`).join(',');
      if (!card || card.dataset.lineupSig !== sig) {
        lineupChanged = true;
        break;
      }
      for (const p of onCourt) {
        const row = card.querySelector(`[data-pbp-pid="${p.id}"]`);
        if (!row) { lineupChanged = true; break; }
        const sta = Math.round(p.stamina);
        const staCol = staminaColor(sta);
        const statEl = row.querySelector('[data-pbp-stat]');
        if (statEl) statEl.textContent = `${p.stats.pts}p/${p.stats.reb}r/${p.stats.ast}a${p.stats.stl ? ` · ${p.stats.stl}s` : ''}${p.stats.blk ? ` · ${p.stats.blk}b` : ''}`;
        const pfEl = row.querySelector('[data-pbp-pf]');
        if (pfEl) {
          pfEl.textContent = `${p.fouls}${L('PF', '犯')}`;
          pfEl.classList.toggle('is-crit', p.fouls >= 5);
          pfEl.classList.toggle('is-warn', p.fouls === 4);
        }
        const hotEl = row.querySelector('[data-pbp-hot]');
        if (hotEl) hotEl.textContent = p.hotStreak >= 2 ? '🔥' : '';
        const staTxt = row.querySelector('[data-pbp-sta-txt]');
        if (staTxt) { staTxt.textContent = `${sta}%`; staTxt.style.color = staCol; }
        const staBar = row.querySelector('[data-pbp-sta-bar]');
        if (staBar) { staBar.style.width = `${sta}%`; staBar.style.background = staCol; }
      }
      for (const b of players.filter((p) => p.onCourtSlot < 0)) {
        const bRow = card.querySelector(`[data-pbp-bid="${b.id}"] [data-pbp-bstat]`);
        if (bRow) bRow.textContent = `${b.pos} · ${b.stats.pts}p · ${Math.round(b.stamina)}%`;
      }
    }

    if (lineupChanged) {
      const courtsCol = mountEl.querySelector('#pbp-courts-mount');
      const isLivePlayableNow = !g.finished && !isInspectingOld;
      if (courtsCol) {
        courtsCol.innerHTML =
          renderOnCourtPanel(g, 'A', g.labelA, isLivePlayableNow && (userSide === 'A' || userSide === 'both'), series._subPickSide === 'A' ? series._subPickBenchId : null, logoHtmlA)
          + renderOnCourtPanel(g, 'B', g.labelB, isLivePlayableNow && (userSide === 'B' || userSide === 'both'), series._subPickSide === 'B' ? series._subPickBenchId : null, logoHtmlB);
        bindSubPanelHandlers();
      }
    }

    // Update live timeout count label on Timeout button
    const toBtn = mountEl.querySelector('#btn-pbp-timeout');
    if (toBtn && !series.huddleOpen) {
      const myTo = myCoachSide === 'A' ? g.timeoutsA : g.timeoutsB;
      toBtn.disabled = myTo <= 0;
      toBtn.textContent = `⏱ ${L(`Timeout & Coach (${myTo})`, `叫暂停调整战术 (${myTo})`)}`;
    }

    // If Box Score is currently open, keep it synced cleanly
    if (series.showBoxScore) {
      const boxMount = mountEl.querySelector('#pbp-boxscore-panel');
      if (boxMount) {
        boxMount.innerHTML = `
          <div class="pbp-hustle-strip num">
            <span>${L('Paint Pts', '内线得分')}: <strong style="color:var(--blue)">${g.teamStatsA.paintPts}</strong>–<strong style="color:var(--red)">${g.teamStatsB.paintPts}</strong></span>
            <span>${L('Fastbreak', '快攻得分')}: <strong style="color:var(--blue)">${g.teamStatsA.fbPts}</strong>–<strong style="color:var(--red)">${g.teamStatsB.fbPts}</strong></span>
            <span>${L('2nd Chance', '二次进攻')}: <strong style="color:var(--blue)">${g.teamStatsA.secondChancePts}</strong>–<strong style="color:var(--red)">${g.teamStatsB.secondChancePts}</strong></span>
            <span>${L('Bench Pts', '替补得分')}: <strong style="color:var(--blue)">${g.teamStatsA.benchPts}</strong>–<strong style="color:var(--red)">${g.teamStatsB.benchPts}</strong></span>
            <span>${L('Lead Changes', '交替领先')}: <strong>${g.leadChanges}</strong></span>
          </div>
          <div class="pbp-box-grid">
            ${renderTeamBoxTable(g.playersA, g.labelA, 'A')}
            ${renderTeamBoxTable(g.playersB, g.labelB, 'B')}
          </div>
        `;
      }
    }
  };

  const triggerInteractiveShotMoment = ({ autoResume = false } = {}) => {
    const g = series.activeGame;
    if (!g || g.finished) return;
    const meterHost = mountEl.querySelector('#arena3d-meter-mount');
    const prev = previewNextShooter(g);
    if (!meterHost || !prev) {
      stepNextPossession(g);
      series._liveCtrl?.syncAfterInstantStep?.();
      patchLiveTickInPlace(g);
      return;
    }
    const wasPlaying = series.playing;
    stopBroadcastPlayback();
    series.playing = false;
    const isUserOff = userSide === 'both' || g.possession === myCoachSide;
    launchShotMeterOverlay({
      hostEl: meterHost,
      shooter: prev.shooter,
      zone: prev.zone,
      greenWidth: prev.greenWidth,
      mode: isUserOff ? 'shoot' : 'defend',
      onResolve: ({ timing, defContest, shooterId, zone }) => {
        if (!series.activeGame || series.activeGame.finished) return;
        stepNextPossession(series.activeGame, {
          shotTiming: isUserOff ? timing : null,
          defContest: isUserOff ? null : defContest,
          shooterId,
          zone,
        });
        series._liveCtrl?.syncAfterInstantStep?.();
        if (series.activeGame.finished) {
          recordCompletedSeriesGame(series, series.activeGame);
          triggerPlayFeedback(series.activeGame);
          celebrateIfChampion();
          cb?.onSeriesUpdated?.(series);
          repaintStudio();
        } else {
          patchLiveTickInPlace(series.activeGame);
          if (autoResume && wasPlaying) {
            series.playing = true;
            series._liveCtrl?.setPlaying(true);
            const ptBtn = mountEl.querySelector('#btn-pbp-playtoggle');
            if (ptBtn) {
              ptBtn.className = 'lab-btn lab-btn-red lab-btn-sm';
              ptBtn.textContent = `⏸ ${L('Pause', '暂停直播')}`;
            }
          }
        }
      },
    });
  };

  // Obtain or reuse the continuous 60fps 5v5 Match Simulation Controller for the active live game!
  let liveCtrl = null;
  if (displayGame && !displayGame.finished && !isInspectingOld) {
    if (!series._liveCtrl || series._liveCtrl.sim.g !== displayGame || series._liveCtrl.sim.disposed) {
      series._liveCtrl?.dispose?.();
      series._liveCtrl = createLiveMatchSim(displayGame, {
        speedMult: series.speedMult || 2,
      });
    }
    liveCtrl = series._liveCtrl;
    liveCtrl.setSpeed(series.speedMult || 2);
    liveCtrl.sim.onCommitPossession = (committedG) => {
      if (committedG.finished) {
        series.playing = false;
        liveCtrl.setPlaying(false);
        recordCompletedSeriesGame(series, committedG);
        triggerPlayFeedback(committedG);
        celebrateIfChampion();
        cb?.onSeriesUpdated?.(series);
        repaintStudio();
        return;
      }
      patchLiveTickInPlace(committedG, { fromContinuousCommit: true });

      // Auto-trigger interactive NBA 2K Clutch Shot Meter in final 90s of close Q4/OT when user has ball!
      const isUserPoss = userSide === 'both' || committedG.possession === myCoachSide;
      if (
        series.playing &&
        series.arcadeClutch !== false &&
        isUserPoss &&
        committedG.quarter >= 4 &&
        committedG.clockSec <= 90 &&
        committedG.clockSec > 3 &&
        Math.abs(committedG.scoreA - committedG.scoreB) <= 6 &&
        (committedG.possCount - (series._lastAutoClutchPoss || -99)) >= 3
      ) {
        series._lastAutoClutchPoss = committedG.possCount;
        triggerInteractiveShotMoment({ autoResume: true });
      }
    };
    liveCtrl.sim.onVisualEvent = (fx) => {
      if (fx.kind === 'whistle') playSfx('whistle', { volume: 0.65 });
      else if (fx.kind === 'rim_clank') playSfx('clank', { volume: 0.62 });
    };
    liveCtrl.sim.onQuarterBreak = () => {
      playSfx('buzzer', { dur: 0.45 });
    };
    liveCtrl.sim.onGameFinished = () => {
      series.playing = false;
    };
    activeLiveSimCtrl = liveCtrl;
    liveCtrl.setPlaying(Boolean(series.playing));
  } else {
    if (activeLiveSimCtrl) activeLiveSimCtrl.setPlaying(false);
  }

  // Mount 3D WebGL Arena OR 2D Tactical Hardwood wired directly into the continuous 60fps engine!
  if (displayGame && use3DArena) {
    const ok3d = mountArena3D(mountEl, displayGame, {
      camMode: series._camMode || '2k',
      showTrophy: Boolean(series.seriesWinner && displayGame.finished),
      liveCtrl,
      onLiveFrame: syncLiveClocksInPlace,
    });
    if (ok3d) lastMountedArenaEl = mountEl;
  } else if (displayGame && liveCtrl) {
    mountSimCastContinuous(mountEl, liveCtrl, { onLiveFrame: syncLiveClocksInPlace });
    lastMountedArenaEl = mountEl;
  }

  // Inspect completed game pill or return to live game
  mountEl.querySelectorAll('[data-inspect-gm]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.inspectGm);
      if (idx >= 0) {
        stopBroadcastPlayback();
        series.playing = false;
      }
      series.inspectGameIdx = idx;
      repaintStudio();
    })
  );

  // Coach Hot-Seat switcher (Blue vs Red)
  mountEl.querySelectorAll('[data-coach-tab]').forEach((btn) =>
    btn.addEventListener('click', () => {
      series._uiCoachTab = btn.dataset.coachTab;
      repaintStudio();
    })
  );

  // Coach Tactical Selects (work both Pre-Game in Locker Room AND Mid-Game in Live Huddle!)
  mountEl.querySelectorAll('.pbp-coach-sel').forEach((sel) =>
    sel.addEventListener('change', () => {
      const side = sel.dataset.side;
      const key = sel.dataset.tactic;
      const val = sel.value;
      const targetPlan = side === 'B' ? series.coachB : series.coachA;
      targetPlan[key] = val;
      if (series.activeGame && !series.activeGame.finished) {
        applyCoachPlanUpdate(series.activeGame, side, { [key]: val }, { announce: true });
      }
      repaintStudio();
    })
  );

  // Auto-Subs ON / OFF toggle (100% manual control option for head coaches!)
  mountEl.querySelectorAll('[data-autosub-toggle]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const side = btn.dataset.autosubToggle;
      const targetPlan = side === 'B' ? series.coachB : series.coachA;
      targetPlan.autoSubs = !(targetPlan.autoSubs !== false);
      if (series.activeGame && !series.activeGame.finished) {
        applyCoachPlanUpdate(series.activeGame, side, { autoSubs: targetPlan.autoSubs }, { announce: true });
      }
      repaintStudio();
    })
  );

  // Share Series Champion Poster CTA
  mountEl.querySelector('#btn-pbp-share-champ')?.addEventListener('click', () => {
    cb?.onShareSeriesPoster?.(series);
  });

  // Locker Room: Tip-Off Continuous Live Full-Game Basketball (Starts at Q1 12:00 Tip-Off!)
  mountEl.querySelector('#btn-pbp-tipoff')?.addEventListener('click', () => {
    series._liveCtrl?.dispose?.();
    series._liveCtrl = null;
    const g = createLiveGameState({
      rosterA, rosterB, labelA, labelB, byId, ruleset, fitWeight,
      coachA: series.coachA, coachB: series.coachB,
      aiSide: effectiveAiSide, preGameProbA,
      seed: (seed + nextGameNum * 7919) >>> 0,
      gameNumber: nextGameNum,
    });
    series.activeGame = g;
    series.inspectGameIdx = -1;
    series.huddleOpen = false;
    series.playing = true;
    series._subPickBenchId = null;
    series._subPickSide = null;
    playSfx('whistle', { volume: 0.7 });
    repaintStudio();
  });

  // Locker Room: Instant Sim Game N (full authentic possession-by-possession simulation!)
  mountEl.querySelector('#btn-pbp-instant-game')?.addEventListener('click', () => {
    stopBroadcastPlayback();
    series._liveCtrl?.dispose?.();
    series._liveCtrl = null;
    const g = createLiveGameState({
      rosterA, rosterB, labelA, labelB, byId, ruleset, fitWeight,
      coachA: series.coachA, coachB: series.coachB,
      aiSide: effectiveAiSide, preGameProbA,
      seed: (seed + nextGameNum * 7919) >>> 0,
      gameNumber: nextGameNum,
    });
    simRestOfGame(g);
    series.activeGame = g;
    series.inspectGameIdx = -1;
    series.playing = false;
    recordCompletedSeriesGame(series, g);
    playSfx('buzzer', { dur: 0.55 });
    celebrateIfChampion();
    cb?.onSeriesUpdated?.(series);
    repaintStudio();
  });

  // Locker Room: Fast-Sim Remaining Best-of-7 Series (with real AI Coach adaptations between each game!)
  mountEl.querySelector('#btn-pbp-sim-rest')?.addEventListener('click', () => {
    stopBroadcastPlayback();
    series._liveCtrl?.dispose?.();
    series._liveCtrl = null;
    let guard = 0;
    while (!series.seriesWinner && guard < 7) {
      const gn = series.games.length + 1;
      const g = createLiveGameState({
        rosterA, rosterB, labelA, labelB, byId, ruleset, fitWeight,
        coachA: series.coachA, coachB: series.coachB,
        aiSide: effectiveAiSide, preGameProbA,
        seed: (seed + gn * 7919) >>> 0,
        gameNumber: gn,
      });
      simRestOfGame(g);
      series.activeGame = g;
      recordCompletedSeriesGame(series, g);
      guard++;
    }
    series.inspectGameIdx = -1;
    series.playing = false;
    celebrateIfChampion();
    cb?.onSeriesUpdated?.(series);
    repaintStudio();
  });

  // Live Playback Controls (In-Place Play/Pause & Speed Gear-Shifting — ZERO 3D Canvas Flicker!)
  mountEl.querySelector('#btn-pbp-playtoggle')?.addEventListener('click', () => {
    if (!series.activeGame || series.activeGame.finished) return;
    series.playing = !series.playing;
    playSfx('click');
    if (series.playing && series.huddleOpen) {
      series.huddleOpen = false;
      repaintStudio();
      return;
    }
    series._liveCtrl?.setPlaying(series.playing);
    const ptBtn = mountEl.querySelector('#btn-pbp-playtoggle');
    if (ptBtn) {
      ptBtn.className = `lab-btn ${series.playing ? 'lab-btn-red' : 'lab-btn-primary'} lab-btn-sm`;
      ptBtn.textContent = series.playing ? `⏸ ${L('Pause', '暂停直播')}` : `▶ ${L('Play Live', '继续直播')}`;
    }
  });

  mountEl.querySelector('#btn-pbp-step1')?.addEventListener('click', () => {
    if (!series.activeGame || series.activeGame.finished) return;
    stopBroadcastPlayback();
    series.playing = false;
    stepNextPossession(series.activeGame);
    series._liveCtrl?.syncAfterInstantStep?.();
    if (series.activeGame.finished) {
      recordCompletedSeriesGame(series, series.activeGame);
      triggerPlayFeedback(series.activeGame);
      celebrateIfChampion();
      cb?.onSeriesUpdated?.(series);
      repaintStudio();
    } else {
      patchLiveTickInPlace(series.activeGame);
      const ptBtn = mountEl.querySelector('#btn-pbp-playtoggle');
      if (ptBtn) {
        ptBtn.className = 'lab-btn lab-btn-primary lab-btn-sm';
        ptBtn.textContent = `▶ ${L('Play Live', '继续直播')}`;
      }
    }
  });

  mountEl.querySelectorAll('[data-pbp-speed]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const nextMult = Number(btn.dataset.pbpSpeed) || 2;
      series.speedMult = nextMult;
      series._liveCtrl?.setSpeed(nextMult);
      mountEl.querySelectorAll('[data-pbp-speed]').forEach((b) =>
        b.classList.toggle('active', Number(b.dataset.pbpSpeed) === nextMult)
      );
      const spdTag = mountEl.querySelector('#pbp-live-speed-tag');
      if (spdTag) spdTag.textContent = `${nextMult}×`;
      playSfx('click', { pitch: 0.95 + nextMult * 0.05 });
    })
  );

  mountEl.querySelector('#btn-pbp-sim-q')?.addEventListener('click', () => {
    if (!series.activeGame || series.activeGame.finished) return;
    stopBroadcastPlayback();
    series.playing = false;
    simQuarter(series.activeGame);
    series._liveCtrl?.syncAfterInstantStep?.('quarter_start');
    if (series.activeGame.finished) {
      recordCompletedSeriesGame(series, series.activeGame);
      cb?.onSeriesUpdated?.(series);
    }
    repaintStudio();
  });

  mountEl.querySelector('#btn-pbp-clutch')?.addEventListener('click', () => {
    if (!series.activeGame || series.activeGame.finished) return;
    stopBroadcastPlayback();
    series.playing = false;
    simToClutch(series.activeGame);
    series._liveCtrl?.syncAfterInstantStep?.('made');
    if (series.activeGame.finished) {
      recordCompletedSeriesGame(series, series.activeGame);
      cb?.onSeriesUpdated?.(series);
    }
    repaintStudio();
  });

  mountEl.querySelector('#btn-pbp-finish')?.addEventListener('click', () => {
    if (!series.activeGame || series.activeGame.finished) return;
    stopBroadcastPlayback();
    series.playing = false;
    simRestOfGame(series.activeGame);
    series._liveCtrl?.syncAfterInstantStep?.('made');
    recordCompletedSeriesGame(series, series.activeGame);
    playSfx('buzzer', { dur: 0.55 });
    celebrateIfChampion();
    cb?.onSeriesUpdated?.(series);
    repaintStudio();
  });

  // Live Timeout & Coach Huddle
  mountEl.querySelector('#btn-pbp-timeout')?.addEventListener('click', () => {
    if (!series.activeGame || series.activeGame.finished) return;
    if (!series.huddleOpen) {
      stopBroadcastPlayback();
      series.playing = false;
      const ok = callCoachTimeout(series.activeGame, myCoachSide, 'manual');
      if (ok) playSfx('timeout');
      if (!ok) {
        cb?.showToast?.(L('No timeouts remaining — you can still adjust tactics while paused.', '暂停已用完，暂停直播状态下仍可调整战术。'));
      }
      series.huddleOpen = true;
    } else {
      series.huddleOpen = false;
    }
    repaintStudio();
  });

  mountEl.querySelector('#btn-pbp-boxtoggle')?.addEventListener('click', () => {
    series.showBoxScore = !series.showBoxScore;
    repaintStudio();
  });

  // Manual Bench Substitutions (2-step click: Sub In bench player -> click starter slot!)
  bindSubPanelHandlers();

  // Play-by-Play Filter Pills
  mountEl.querySelectorAll('[data-pbp-filter]').forEach((btn) =>
    btn.addEventListener('click', () => {
      series.filter = btn.dataset.pbpFilter;
      repaintStudio();
    })
  );

  // 3D Arena Camera Presets & 3D <-> 2D Switcher
  mountEl.querySelectorAll('.arena3d-cam-btn[data-cam]').forEach((btn) =>
    btn.addEventListener('click', () => {
      series._camMode = btn.dataset.cam;
      playSfx('click', { pitch: 1.1 });
      setArena3DCamMode(mountEl, series._camMode);
    })
  );
  mountEl.querySelector('[data-toggle-2d]')?.addEventListener('click', () => {
    series._viewMode = '2d';
    playSfx('click');
    repaintStudio();
  });
  mountEl.querySelector('[data-toggle-3d]')?.addEventListener('click', () => {
    series._viewMode = '3d';
    playSfx('click');
    repaintStudio();
  });

  // 4-Card Interactive Live Play-Calling Deck + Arcade Shot Meter CTA + Hotkeys 1..4
  const armPlayCard = (playId) => {
    if (!series.activeGame || series.activeGame.finished) return;
    const curQ = myCoachSide === 'B' ? series.activeGame.queuedPlayB : series.activeGame.queuedPlayA;
    const nextQ = curQ === playId ? null : playId;
    queueLivePlayCall(series.activeGame, myCoachSide, nextQ);
    playSfx(nextQ ? 'draftSlam' : 'click', { volume: 0.78 });
    const deckEl = mountEl.querySelector('#arena-playdeck-bar');
    if (deckEl) {
      deckEl.querySelectorAll('.play-card[data-playcall]').forEach((b) => {
        const isQ = b.dataset.playcall === nextQ;
        b.classList.toggle('is-queued', isQ);
        const arm = b.querySelector('.play-card-armed');
        if (isQ && !arm) {
          const sp = document.createElement('span');
          sp.className = 'play-card-armed';
          sp.textContent = L('ARMED', '已就绪');
          b.appendChild(sp);
        } else if (!isQ && arm) {
          arm.remove();
        }
      });
    }
  };
  mountEl.querySelectorAll('.play-card[data-playcall]').forEach((btn) =>
    btn.addEventListener('click', () => armPlayCard(btn.dataset.playcall))
  );
  mountEl.querySelector('#btn-arcade-take-shot')?.addEventListener('click', () => {
    triggerInteractiveShotMoment({ autoResume: false });
  });
  mountEl.querySelector('#btn-arcade-clutch-toggle')?.addEventListener('click', () => {
    series.arcadeClutch = !(series.arcadeClutch !== false);
    playSfx('click');
    repaintStudio();
  });

  if (broadcastKeyHandler && typeof window !== 'undefined') {
    window.removeEventListener('keydown', broadcastKeyHandler);
    broadcastKeyHandler = null;
  }
  if (displayGame && !displayGame.finished && !isInspectingOld && typeof window !== 'undefined') {
    broadcastKeyHandler = (e) => {
      const tag = (e.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!mountEl.isConnected) {
        window.removeEventListener('keydown', broadcastKeyHandler);
        broadcastKeyHandler = null;
        return;
      }
      const match = LIVE_PLAY_CARDS.find((c) => c.key === e.key);
      if (match) {
        e.preventDefault();
        armPlayCard(match.id);
      }
    };
    window.addEventListener('keydown', broadcastKeyHandler);
  }

  // Post-Game -> Enter Next Game Locker Room
  mountEl.querySelector('#btn-pbp-next-locker')?.addEventListener('click', () => {
    stopBroadcastPlayback();
    series._liveCtrl?.dispose?.();
    series._liveCtrl = null;
    series.activeGame = null;
    series.inspectGameIdx = -1;
    series.playing = false;
    series.huddleOpen = false;
    repaintStudio();
  });

  // Series Complete -> Play New Best-of-7 Series
  mountEl.querySelector('#btn-pbp-new-series')?.addEventListener('click', () => {
    stopBroadcastPlayback();
    series._liveCtrl?.dispose?.();
    series._liveCtrl = null;
    const fresh = createCoachSeriesState({ coachA: series.coachA, coachB: series.coachB, aiSide: effectiveAiSide });
    Object.assign(series, fresh);
    repaintStudio();
  });
}
