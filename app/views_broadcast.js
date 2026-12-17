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

import { SLOTS_5V5, SLOTS_8MAN } from './sim5v5.js';
import { L, isZh, playerDisplayName, playerShortName } from './i18n.js';
import { renderAvatarHtml } from './headshots.js';
import {
  DEFENSIVE_SCHEMES,
  OFFENSIVE_SYSTEMS,
  PACE_MODES,
  ROTATION_MODES,
  applyCoachPlanUpdate,
  callCoachTimeout,
  computeGameMvp,
  createCoachSeriesState,
  createLiveGameState,
  makeManualSubstitution,
  recordCompletedSeriesGame,
  simQuarter,
  simRestOfGame,
  simToClutch,
  stepNextPossession,
} from './pbpEngine.js';

let liveTickTimer = null;

export function stopBroadcastPlayback() {
  if (liveTickTimer) {
    clearInterval(liveTickTimer);
    liveTickTimer = null;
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
    : [{ elapsed: 0, winProbA: 0.5 }, { elapsed: 2880, winProbA: 0.5 }];
  const W = 420;
  const H = 64;
  const maxT = Math.max(2880, pts[pts.length - 1].elapsed || 2880);
  const toX = (el) => ((el / maxT) * (W - 16) + 8).toFixed(1);
  const toY = (wp) => (H - 8 - wp * (H - 16)).toFixed(1);

  const lineD = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${toX(pt.elapsed)},${toY(pt.winProbA)}`).join(' ');
  const last = pts[pts.length - 1];
  const lastPctA = Math.round((last.winProbA ?? 0.5) * 100);
  const lx = toX(last.elapsed);
  const ly = toY(last.winProbA ?? 0.5);
  const dotCol = lastPctA >= 50 ? '#1D428A' : '#C8102E';

  return `
    <div class="pbp-wp-wrap">
      <div class="pbp-wp-head">
        <span class="kpi-k">${L('LIVE WIN PROBABILITY', '实时胜率走势')}</span>
        <span class="num" style="font-size:11.5px;font-weight:700">
          <span style="color:var(--blue)">${esc(labelA)} ${lastPctA}%</span>
          ·
          <span style="color:var(--red)">${100 - lastPctA}% ${esc(labelB)}</span>
        </span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" class="pbp-wp-svg" role="img" aria-label="Win Probability Chart">
        <line x1="8" y1="${H / 2}" x2="${W - 8}" y2="${H / 2}" stroke="#CBD5E1" stroke-dasharray="3 3" stroke-width="1" />
        <line x1="${toX(720)}" y1="6" x2="${toX(720)}" y2="${H - 6}" stroke="#E2E8F0" stroke-width="1" />
        <line x1="${toX(1440)}" y1="6" x2="${toX(1440)}" y2="${H - 6}" stroke="#E2E8F0" stroke-width="1" />
        <line x1="${toX(2160)}" y1="6" x2="${toX(2160)}" y2="${H - 6}" stroke="#E2E8F0" stroke-width="1" />
        <path d="${lineD}" fill="none" stroke="${dotCol}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />
        <circle cx="${lx}" cy="${ly}" r="3.6" fill="${dotCol}" stroke="#FFFFFF" stroke-width="1.4" />
      </svg>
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

      <div class="pbp-tactic-group pbp-tactic-wide">
        <label class="kpi-k" for="coach-tgt-${sideKey}">${L('DEFENSIVE FOCUS / DOUBLE-TEAM TARGET', '重点盯防 / 包夹目标')}</label>
        <select class="lab-select pbp-coach-sel" id="coach-tgt-${sideKey}" data-tactic="focusTargetId" data-side="${sideKey}">
          ${focusOptions}
        </select>
      </div>
    </div>
  `;
}

function renderOnCourtPanel(g, side, sideLabel, canManualSub, subPickBenchId) {
  const players = side === 'A' ? g.playersA : g.playersB;
  const onCourt = players.filter((p) => p.onCourtSlot >= 0).sort((a, b) => a.onCourtSlot - b.onCourtSlot);
  const bench = players.filter((p) => p.onCourtSlot < 0);
  const accentCls = side === 'B' ? 'is-b' : 'is-a';
  const titleCol = side === 'B' ? 'var(--red)' : 'var(--blue)';

  return `
    <div class="pbp-court-card ${accentCls}">
      <div class="pbp-court-head">
        <strong style="color:${titleCol}">${esc(sideLabel)}</strong>
        <span class="sheet-sub num">${L('On Floor', '场上五人')}${subPickBenchId ? ` · <strong style="color:var(--blue)">${L('Tap a starter to swap in ⇄', '点选一名场上球员换下 ⇄')}</strong>` : ''}</span>
      </div>
      <div class="pbp-court-rows">
        ${onCourt.map((p) => {
          const slotLbl = SLOTS_5V5[p.onCourtSlot] || '';
          const sta = Math.round(p.stamina);
          const staCol = staminaColor(sta);
          const foulCls = p.fouls >= 5 ? 'is-crit' : p.fouls >= 4 ? 'is-warn' : '';
          const hotBadge = p.hotStreak >= 2 ? '<span title="Hot hand">🔥</span>' : '';
          const subTargetAttrs = canManualSub && subPickBenchId
            ? `data-sub-out-side="${side}" data-sub-out-slot="${p.onCourtSlot}" role="button" tabindex="0"`
            : '';
          return `
            <div class="pbp-player-row ${canManualSub && subPickBenchId ? 'is-sub-target' : ''}" ${subTargetAttrs}>
              <span class="draft-slot-pos ${accentCls}">${slotLbl}</span>
              ${renderAvatarHtml(p.player, { size: 'xs', ver: p.inst?.ver, tm: p.inst?.tm, accent: side === 'B' ? 'red' : 'blue' })}
              <div class="pbp-p-main">
                <div class="pbp-p-name">
                  <strong>${esc(playerShortName(p.player || p.nameEn))}</strong> ${hotBadge}
                  <span class="pbp-pf-chip num ${foulCls}">${p.fouls}${L('PF', '犯')}</span>
                </div>
                <div class="pbp-p-stat num">
                  ${p.stats.pts}p/${p.stats.reb}r/${p.stats.ast}a${p.stats.stl ? ` · ${p.stats.stl}s` : ''}${p.stats.blk ? ` · ${p.stats.blk}b` : ''}
                </div>
              </div>
              <div class="pbp-sta-box" title="${L('Stamina', '体能')} ${sta}%">
                <span class="num" style="font-size:10.5px;font-weight:800;color:${staCol}">${sta}%</span>
                <div class="pbp-sta-track"><div class="pbp-sta-fill" style="width:${sta}%;background:${staCol}"></div></div>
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
                <div class="pbp-bench-pill ${isSelected ? 'is-selected' : ''} ${b.fouledOut ? 'is-out' : ''}">
                  <span class="pbp-bench-nm">
                    <strong>${esc(playerShortName(b.player || b.nameEn))}</strong>
                    <span class="sheet-sub num">${b.pos} · ${b.stats.pts}p · ${sta}%</span>
                  </span>
                  ${b.fouledOut
                    ? `<span class="pill pill-red" style="font-size:9.5px">${L('6PF OUT', '六犯')}</span>`
                    : canManualSub
                      ? `<button type="button" class="lab-btn lab-btn-sm ${isSelected ? 'lab-btn-primary' : ''}" data-sub-in-side="${side}" data-sub-in-id="${esc(b.id)}" style="padding:2px 7px;min-height:24px;font-size:11px">${isSelected ? L('Cancel', '取消') : L('Sub In ⇄', '换上 ⇄')}</button>`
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

function renderPlayByPlayFeed(g, filter) {
  const zh = isZh();
  const list = g.events.filter((ev) => {
    if (filter === 'all') return true;
    if (filter === 'highlights') return ev.isHighlight;
    if (filter === 'OT') return ev.q >= 5;
    if (filter.startsWith('Q')) return ev.q === Number(filter.slice(1));
    return true;
  }).slice().reverse(); // newest play at top like ESPN/腾讯体育 live ticker!

  const rowsHtml = list.slice(0, 140).map((ev, idx) => {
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
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;flex-wrap:wrap;gap:6px">
        <strong style="color:${titleCol};font-size:14px">${esc(label)}</strong>
        <span class="sheet-sub num">FG ${tot.fgm}/${tot.fga} (${fgPct}%) · 3P ${tot.tpm}/${tot.tpa} (${tpPct}%) · FT ${tot.ftm}/${tot.fta} (${ftPct}%)</span>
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
  } = cfg;

  if (!series) return;
  if (!series._uiCoachTab) series._uiCoachTab = userSide === 'B' ? 'B' : 'A';
  if (series._subPickBenchId === undefined) series._subPickBenchId = null;
  if (series._subPickSide === undefined) series._subPickSide = null;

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
          <span style="color:var(--blue)">${esc(labelA)} <strong>${series.winsA}</strong></span>
          <span style="color:var(--subtle)">—</span>
          <span style="color:var(--red)"><strong>${series.winsB}</strong> ${esc(labelB)}</span>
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
        <div style="display:flex;align-items:center;gap:10px;text-align:right">
          <div>
            <div class="kpi-k" style="color:#FCD34D">${L('FINALS MVP', '系列赛 MVP')}</div>
            <strong style="font-size:17px">${esc(playerDisplayName(series.seriesMvp.player))}</strong>
            <div class="num" style="font-size:12px;opacity:0.92">${series.seriesMvp.ppg}p / ${series.seriesMvp.rpg}r / ${series.seriesMvp.apg}a</div>
          </div>
          ${renderAvatarHtml(series.seriesMvp.player, { size: 'md', ver: mvpSlot?.ver ?? series.seriesMvp.ver, tm: mvpSlot?.tm || null, accent: 'gold', priority: true })}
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
      coachA: series.coachA, coachB: series.coachB, seed: seed + nextGameNum * 131, gameNumber: nextGameNum,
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
        <div class="pbp-scoreboard">
          <div class="pbp-sb-side is-a">
            <div class="pbp-sb-name">${esc(g.labelA)} ${g.possession === 'A' && !g.finished ? '<span class="pbp-ball-dot" title="Possession">🏀</span>' : ''}</div>
            <div class="pbp-sb-score num">${g.scoreA}</div>
            <div class="pbp-sb-meta num">
              <span>${L('FOULS', '犯规')} ${g.teamFoulsA}${g.teamFoulsA >= 5 ? ` <strong class="pbp-bonus-tag">${L('BONUS', '加罚')}</strong>` : ''}</span>
              <span>${L('TO', '暂停')} ${g.timeoutsA}</span>
            </div>
          </div>

          <div class="pbp-sb-center">
            <div class="pbp-sb-clock-pill num">
              <span class="pbp-sb-q">${g.finished ? L('FINAL', '终场') : qTag(g.quarter)}</span>
              <span class="pbp-sb-time">${g.finished ? `G${g.gameNumber}` : fmtClock(g.clockSec)}</span>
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
                    <td style="color:var(--blue);font-weight:800">${L('BLU', '蓝')}</td>
                    ${Array.from({ length: qCols }, (_, qi) => `<td>${g.quarterScoresA[qi] ?? '—'}</td>`).join('')}
                    <td><strong>${g.scoreA}</strong></td>
                  </tr>
                  <tr>
                    <td style="color:var(--red);font-weight:800">${L('RED', '红')}</td>
                    ${Array.from({ length: qCols }, (_, qi) => `<td>${g.quarterScoresB[qi] ?? '—'}</td>`).join('')}
                    <td><strong>${g.scoreB}</strong></td>
                  </tr>
                </tbody>
              </table>
            </div>
            ${renderWinProbSparklineSvg(g.timeline, g.labelA, g.labelB)}
          </div>

          <div class="pbp-sb-side is-b">
            <div class="pbp-sb-name">${g.possession === 'B' && !g.finished ? '<span class="pbp-ball-dot" title="Possession">🏀</span>' : ''} ${esc(g.labelB)}</div>
            <div class="pbp-sb-score num">${g.scoreB}</div>
            <div class="pbp-sb-meta num">
              <span>${L('FOULS', '犯规')} ${g.teamFoulsB}${g.teamFoulsB >= 5 ? ` <strong class="pbp-bonus-tag">${L('BONUS', '加罚')}</strong>` : ''}</span>
              <span>${L('TO', '暂停')} ${g.timeoutsB}</span>
            </div>
          </div>
        </div>

        <div class="pbp-controls-strip">
          ${isLivePlayable ? `
            <div class="pbp-ctrl-left">
              <button type="button" class="lab-btn ${series.playing ? 'lab-btn-red' : 'lab-btn-primary'} lab-btn-sm" id="btn-pbp-playtoggle">
                ${series.playing ? `⏸ ${L('Pause', '暂停直播')}` : `▶ ${L('Play Live', '继续直播')}`}
              </button>
              <button type="button" class="lab-btn lab-btn-sm" id="btn-pbp-step1" title="${L('Advance 1 possession', '单回合步进')}">+1 ${L('Play', '回合')}</button>
              <div class="draft-seg" role="group" aria-label="Broadcast Speed">
                <button type="button" class="draft-seg-btn ${series.speedMs >= 800 ? 'active' : ''}" data-pbp-speed="900">1×</button>
                <button type="button" class="draft-seg-btn ${series.speedMs >= 350 && series.speedMs < 800 ? 'active' : ''}" data-pbp-speed="450">2×</button>
                <button type="button" class="draft-seg-btn ${series.speedMs < 350 ? 'active' : ''}" data-pbp-speed="170">4×</button>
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
                📊 ${series.showBoxScore ? L('Hide Box Score', '收起技术统计') : L('Full 8-Man Box Score', '查看全场 8 人数据')}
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

        <div class="pbp-stage-grid">
          <div class="pbp-courts-col">
            ${renderOnCourtPanel(g, 'A', g.labelA, isLivePlayable && (userSide === 'A' || userSide === 'both'), series._subPickSide === 'A' ? series._subPickBenchId : null)}
            ${renderOnCourtPanel(g, 'B', g.labelB, isLivePlayable && (userSide === 'B' || userSide === 'both'), series._subPickSide === 'B' ? series._subPickBenchId : null)}
          </div>
          <div class="pbp-feed-col">
            ${renderPlayByPlayFeed(g, series.filter || 'all')}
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

  mountEl.innerHTML = `
    <div class="pbp-studio-shell">
      ${seriesScoreHtml}
      ${champHtml}
      ${lockerHtml}
      ${liveDeckHtml}
    </div>
  `;

  /* ===================================================
     INTERACTIVE EVENT WIRING & LIVE TIMER LOOP
     =================================================== */
  const repaintStudio = () => renderCoachBroadcastStudio(mountEl, cfg, cb);

  const startLiveLoop = () => {
    stopBroadcastPlayback();
    if (!series.activeGame || series.activeGame.finished) {
      series.playing = false;
      return;
    }
    series.playing = true;
    liveTickTimer = setInterval(() => {
      if (!series.activeGame || series.activeGame.finished || !series.playing) {
        stopBroadcastPlayback();
        series.playing = false;
        if (series.activeGame?.finished) {
          recordCompletedSeriesGame(series, series.activeGame);
          cb?.onSeriesUpdated?.(series);
        }
        repaintStudio();
        return;
      }
      stepNextPossession(series.activeGame);
      if (series.activeGame.finished) {
        stopBroadcastPlayback();
        series.playing = false;
        recordCompletedSeriesGame(series, series.activeGame);
        cb?.onSeriesUpdated?.(series);
      }
      repaintStudio();
    }, series.speedMs || 450);
  };

  // Keep live timer synced if currently playing across re-renders
  if (series.playing && series.activeGame && !series.activeGame.finished && !isInspectingOld) {
    startLiveLoop();
  } else {
    stopBroadcastPlayback();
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

  // Locker Room: Tip-Off Live Play-by-Play Game N
  mountEl.querySelector('#btn-pbp-tipoff')?.addEventListener('click', () => {
    const g = createLiveGameState({
      rosterA, rosterB, labelA, labelB, byId, ruleset, fitWeight,
      coachA: series.coachA, coachB: series.coachB,
      seed: (seed + nextGameNum * 7919) >>> 0,
      gameNumber: nextGameNum,
    });
    series.activeGame = g;
    series.inspectGameIdx = -1;
    series.huddleOpen = false;
    series.playing = true;
    series._subPickBenchId = null;
    series._subPickSide = null;
    // Step 1 opening possession right away so user immediately sees live action!
    stepNextPossession(g);
    repaintStudio();
  });

  // Locker Room: Instant Sim Game N (full authentic possession-by-possession simulation!)
  mountEl.querySelector('#btn-pbp-instant-game')?.addEventListener('click', () => {
    stopBroadcastPlayback();
    const g = createLiveGameState({
      rosterA, rosterB, labelA, labelB, byId, ruleset, fitWeight,
      coachA: series.coachA, coachB: series.coachB,
      seed: (seed + nextGameNum * 7919) >>> 0,
      gameNumber: nextGameNum,
    });
    simRestOfGame(g);
    series.activeGame = g;
    series.inspectGameIdx = -1;
    series.playing = false;
    recordCompletedSeriesGame(series, g);
    cb?.onSeriesUpdated?.(series);
    repaintStudio();
  });

  // Locker Room: Fast-Sim Remaining Best-of-7 Series (with real AI Coach adaptations between each game!)
  mountEl.querySelector('#btn-pbp-sim-rest')?.addEventListener('click', () => {
    stopBroadcastPlayback();
    let guard = 0;
    while (!series.seriesWinner && guard < 7) {
      const gn = series.games.length + 1;
      const g = createLiveGameState({
        rosterA, rosterB, labelA, labelB, byId, ruleset, fitWeight,
        coachA: series.coachA, coachB: series.coachB,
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
    cb?.onSeriesUpdated?.(series);
    repaintStudio();
  });

  // Live Playback Controls
  mountEl.querySelector('#btn-pbp-playtoggle')?.addEventListener('click', () => {
    if (!series.activeGame || series.activeGame.finished) return;
    series.playing = !series.playing;
    if (series.playing) series.huddleOpen = false;
    repaintStudio();
  });

  mountEl.querySelector('#btn-pbp-step1')?.addEventListener('click', () => {
    if (!series.activeGame || series.activeGame.finished) return;
    stopBroadcastPlayback();
    series.playing = false;
    stepNextPossession(series.activeGame);
    if (series.activeGame.finished) {
      recordCompletedSeriesGame(series, series.activeGame);
      cb?.onSeriesUpdated?.(series);
    }
    repaintStudio();
  });

  mountEl.querySelectorAll('[data-pbp-speed]').forEach((btn) =>
    btn.addEventListener('click', () => {
      series.speedMs = Number(btn.dataset.pbpSpeed) || 450;
      repaintStudio();
    })
  );

  mountEl.querySelector('#btn-pbp-sim-q')?.addEventListener('click', () => {
    if (!series.activeGame || series.activeGame.finished) return;
    stopBroadcastPlayback();
    series.playing = false;
    simQuarter(series.activeGame);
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
    recordCompletedSeriesGame(series, series.activeGame);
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
      if (ok) cb?.showToast?.(L('Substitution complete!', '换人调整已生效！'));
      repaintStudio();
    })
  );

  // Play-by-Play Filter Pills
  mountEl.querySelectorAll('[data-pbp-filter]').forEach((btn) =>
    btn.addEventListener('click', () => {
      series.filter = btn.dataset.pbpFilter;
      repaintStudio();
    })
  );

  // Post-Game -> Enter Next Game Locker Room
  mountEl.querySelector('#btn-pbp-next-locker')?.addEventListener('click', () => {
    stopBroadcastPlayback();
    series.activeGame = null;
    series.inspectGameIdx = -1;
    series.playing = false;
    series.huddleOpen = false;
    repaintStudio();
  });

  // Series Complete -> Play New Best-of-7 Series
  mountEl.querySelector('#btn-pbp-new-series')?.addEventListener('click', () => {
    stopBroadcastPlayback();
    const fresh = createCoachSeriesState({ coachA: series.coachA, coachB: series.coachB });
    Object.assign(series, fresh);
    repaintStudio();
  });
}
