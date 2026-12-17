/* Pillar 4 Sub-Views: TRADE MACHINE & 5-YEAR DYNASTY SIMULATOR (Unified Root Edition) */

import {
  SLOTS_8MAN,
  buildHistoricalYearLeague,
  createPlayoffBracket,
  evaluateTeam8Man,
  normalizeSlotEntry,
  pickPrimarySlotIndex,
  resolvePlayerInstance,
  simFullPlayoffs,
  simulateRegularSeason,
} from './sim5v5.js';
import { FRANCHISE_ZH, L, isZh, playerDisplayName } from './i18n.js';
import { renderAvatarHtml } from './headshots.js';
import { renderTeamLogoHtml } from './teamLogos.js';
import { renderDraftArena, stopDraftTimers } from './views_draft.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tmLabel(tmObj) {
  if (!tmObj) return '—';
  const zh = FRANCHISE_ZH[tmObj.tm];
  return isZh() && zh ? `${tmObj.tm} · ${zh}` : tmObj.name || tmObj.tm;
}

export function formatDynastyChampLabel(r) {
  if (!r) return '—';
  const zh = FRANCHISE_ZH[r.champTm];
  if (isZh() && zh) return `${r.year} ${r.champTm} · ${zh}`;
  return r.champName ? r.champName.replace(/^\d{4}\b/, String(r.year)) : `${r.year} ${r.champTm || '—'}`;
}

export function formatDynastyOutcome(r) {
  if (!r) return '—';
  if (r.outcomeKind === 'champ') return L('🏆 NBA Champion', '🏆 总冠军');
  if (r.outcomeKind === 'runnerup') return L('Finals Runner-Up', '总决赛亚军');
  if (r.outcomeKind === 'playoffs') return L(`Playoffs (#${r.focusSeed} Seed)`, `季后赛 (#${r.focusSeed})`);
  if (r.outcomeKind === 'missed') return L('Missed Playoffs', '无缘季后赛');
  return r.focusOutcome || L('Missed Playoffs', '无缘季后赛');
}

function cloneLeague(teams) {
  return (teams || []).map((t) => ({
    ...t,
    roster: (t.roster || []).map((x) => (x ? { ...normalizeSlotEntry(x) } : null)),
  }));
}

function reorderRosterPositional(entries, byId) {
  const valid = entries.map((x) => normalizeSlotEntry(x)).filter((x) => x && byId.has(x.id));
  const starters = Array(5).fill(null);
  const overflow = [];
  valid.sort((a, b) => {
    const ia = resolvePlayerInstance(a, byId);
    const ib = resolvePlayerInstance(b, byId);
    return (ib?.pkScore || 0) - (ia?.pkScore || 0);
  });
  for (const e of valid) {
    const slot = pickPrimarySlotIndex(byId.get(e.id));
    if (!starters[slot]) starters[slot] = e;
    else overflow.push(e);
  }
  for (let i = 0; i < 5; i++) {
    if (!starters[i] && overflow.length) starters[i] = overflow.shift();
  }
  const bench = overflow.slice(0, 3);
  while (bench.length < 3) bench.push(null);
  return [...starters, ...bench];
}

export function evaluateTradeScenario(leagueTeams, tmA, tmB, outAIds, outBIds, byId, ruleset = 'neutral') {
  const preLeague = cloneLeague(leagueTeams);
  const teamA = preLeague.find((t) => t.tm === tmA);
  const teamB = preLeague.find((t) => t.tm === tmB);
  if (!teamA || !teamB) return null;

  const setA = new Set(outAIds);
  const setB = new Set(outBIds);

  const preA = evaluateTeam8Man(teamA.roster, byId, { ruleset, mode: 'playoffs' });
  const preB = evaluateTeam8Man(teamB.roster, byId, { ruleset, mode: 'playoffs' });

  const postLeague = cloneLeague(leagueTeams);
  const pTeamA = postLeague.find((t) => t.tm === tmA);
  const pTeamB = postLeague.find((t) => t.tm === tmB);

  const sentA = pTeamA.roster.filter((x) => x && setA.has(x.id));
  const sentB = pTeamB.roster.filter((x) => x && setB.has(x.id));
  const keptA = pTeamA.roster.filter((x) => x && !setA.has(x.id));
  const keptB = pTeamB.roster.filter((x) => x && !setB.has(x.id));

  pTeamA.roster = reorderRosterPositional([...keptA, ...sentB], byId);
  pTeamB.roster = reorderRosterPositional([...keptB, ...sentA], byId);

  const postA = evaluateTeam8Man(pTeamA.roster, byId, { ruleset, mode: 'playoffs' });
  const postB = evaluateTeam8Man(pTeamB.roster, byId, { ruleset, mode: 'playoffs' });

  const winsOf = (net) => Math.max(12, Math.min(73, 41 + net * 2.55));
  const preWinsA = winsOf(preA.netRtg);
  const postWinsA = winsOf(postA.netRtg);
  const preWinsB = winsOf(preB.netRtg);
  const postWinsB = winsOf(postB.netRtg);

  const titleOdds = (league) => {
    const evals = league.map((t) => ({
      tm: t.tm,
      net: evaluateTeam8Man(t.roster, byId, { ruleset, mode: 'playoffs' }).netRtg,
    }));
    const exps = evals.map((e) => Math.exp(Math.max(-10, e.net) * 0.34));
    const sum = exps.reduce((a, b) => a + b, 0) || 1;
    const map = {};
    evals.forEach((e, i) => { map[e.tm] = (exps[i] / sum) * 100; });
    return map;
  };
  const preOdds = titleOdds(preLeague);
  const postOdds = titleOdds(postLeague);

  const gradeFor = (dW) => {
    if (dW >= 8) return { g: 'A+', col: '#0A6B49' };
    if (dW >= 4) return { g: 'A', col: '#0A6B49' };
    if (dW >= 1.5) return { g: 'B+', col: '#1D428A' };
    if (dW >= -1.5) return { g: 'B', col: '#475368' };
    if (dW >= -4.5) return { g: 'C', col: '#8A6114' };
    return { g: 'D', col: '#C8102E' };
  };

  const winDeltaA = postWinsA - preWinsA;
  const winDeltaB = postWinsB - preWinsB;

  return {
    teamA,
    teamB,
    sentA,
    sentB,
    preA,
    postA,
    preB,
    postB,
    preWinsA,
    postWinsA,
    preWinsB,
    postWinsB,
    winDeltaA,
    winDeltaB,
    preTitleA: preOdds[tmA] || 0,
    postTitleA: postOdds[tmA] || 0,
    preTitleB: preOdds[tmB] || 0,
    postTitleB: postOdds[tmB] || 0,
    gradeA: gradeFor(winDeltaA),
    gradeB: gradeFor(winDeltaB),
    postLeague,
  };
}

export function advanceDynastyLeagueOneYear(leagueTeams, nextYr, byId, agingData) {
  const updated = cloneLeague(leagueTeams);
  for (const tm of updated) {
    tm.year = nextYr;
    if (tm.id) tm.id = String(tm.id).replace(/^\d{4}\b/, String(nextYr));
    if (tm.name) tm.name = String(tm.name).replace(/^\d{4}\b/, String(nextYr));
    if (tm.fullName) tm.fullName = String(tm.fullName).replace(/^\d{4}\b/, String(nextYr));
    const newRos = [];
    for (const raw of tm.roster) {
      const entry = normalizeSlotEntry(raw);
      if (!entry) {
        newRos.push(null);
        continue;
      }
      const p = byId.get(entry.id);
      if (!p) {
        newRos.push(entry);
        continue;
      }
      const hasRealNext = (p.s || []).some((r) => r[0] === nextYr);
      if (hasRealNext) {
        newRos.push({ id: entry.id, ver: nextYr });
      } else {
        const curYrs = (p.s || []).length + Math.max(0, nextYr - (p._to || p.to));
        const retRow = agingData?.overall?.[String(Math.min(20, curYrs))] || { ret: 0.85 };
        if (curYrs >= 18 && Math.random() > (retRow.ret || 0.72)) {
          newRos.push({ id: entry.id, ver: 'career' });
        } else {
          newRos.push({ id: entry.id, ver: entry.ver === 'career' ? 'career' : 'prime' });
        }
      }
    }
    tm.roster = newRos;
  }
  return updated;
}

function ensureGmLeague(state) {
  const maxYr = state.data.db.meta?.live?.season || 2027;
  if (!state.gmYear) state.gmYear = maxYr;
  if (!state.gmLeague || state.gmLeagueYear !== state.gmYear) {
    state.gmLeague = buildHistoricalYearLeague(state.gmYear, state.data.players, state.data.byId, state.data.db.meta.franchises);
    state.gmLeagueYear = state.gmYear;
    state.tradeOutA = [];
    state.tradeOutB = [];
    state.tradeResult = null;
    if (!state.gmLeague.some((t) => t.tm === state.tradeTeamA)) state.tradeTeamA = state.gmLeague[0]?.tm || 'LAL';
    if (!state.gmLeague.some((t) => t.tm === state.tradeTeamB) || state.tradeTeamB === state.tradeTeamA) {
      state.tradeTeamB = state.gmLeague.find((t) => t.tm !== state.tradeTeamA)?.tm || 'BOS';
    }
  }
}

export function renderGmView(container, state, cb, forcedTab = null) {
  ensureGmLeague(state);
  const tab = forcedTab || state.gmTab || 'draft';
  if (tab !== 'draft') stopDraftTimers();
  const maxYr = state.data.db.meta?.live?.season || 2027;
  const quickYrs = [1986, 1996, 2001, 2012, 2017, 2023, maxYr];
  const allYrs = [];
  for (let y = maxYr; y >= 1955; y--) allYrs.push(y);

  if (tab === 'draft') {
    container.innerHTML = `<div id="draft-arena-mount"></div>`;
    const mount = document.getElementById('draft-arena-mount');
    if (mount) renderDraftArena(mount, state, cb);
    return;
  }

  if (tab === 'trade') {
    const teamA = state.gmLeague.find((t) => t.tm === state.tradeTeamA) || state.gmLeague[0];
    const teamB = state.gmLeague.find((t) => t.tm === state.tradeTeamB) || state.gmLeague[1];
    const setA = new Set(state.tradeOutA || []);
    const setB = new Set(state.tradeOutB || []);

    const renderTeamRosterPicker = (side, tmObj, selSet) => {
      const isB = side === 'B';
      const ev = evaluateTeam8Man(tmObj.roster, state.data.byId, { ruleset: 'neutral', mode: 'playoffs' });
      return `
        <div class="sheet ${isB ? 'sheet-red' : 'sheet-blue'}">
          <div class="sheet-head">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              ${renderTeamLogoHtml(tmObj.tm, { year: state.gmYear, size: 'md' })}
              <select class="lab-select trade-tm-sel" data-side="${side}" style="font-weight:700;max-width:220px">
                ${state.gmLeague.map((t) => `<option value="${esc(t.tm)}" ${t.tm === tmObj.tm ? 'selected' : ''}>${esc(tmLabel(t))}</option>`).join('')}
              </select>
            </div>
            <span class="sheet-sub num">${L('Net', '净效率')} ${ev.netRtg >= 0 ? '+' : ''}${ev.netRtg.toFixed(1)} · ${L('Chem', '化学')} ${ev.fitScore >= 0 ? '+' : ''}${ev.fitScore.toFixed(1)}</span>
          </div>
          <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px">${L('Click 1–3 players to put on the trade block:', '勾选 1–3 名球员加入交易筹码：')}</div>
          ${tmObj.roster.map((raw, idx) => {
            const inst = resolvePlayerInstance(raw, state.data.byId);
            if (!inst) return '';
            const checked = selSet.has(inst.id);
            return `
              <div class="roster-check-row ${checked ? (isB ? 'selected-b' : 'selected') : ''} trade-pick-row" data-side="${side}" data-pid="${esc(inst.id)}">
                <div class="lab-player-flex">
                  <span class="pill">${SLOTS_8MAN[idx]}</span>
                  ${renderAvatarHtml(inst.player, { size: 'xs', ver: state.gmYear, tm: tmObj.tm })}
                  <span><strong>${esc(playerDisplayName(inst.player))}</strong> <span class="sheet-sub">${esc(inst.verLabel || '')}</span></span>
                </div>
                <span class="num" style="font-weight:700;color:${checked ? (isB ? 'var(--red)' : 'var(--blue)') : 'var(--muted)'}">
                  ${inst.ppg.toFixed(1)}p · PSI ${inst.psiCost.toFixed(1)} ${checked ? '✓' : ''}
                </span>
              </div>`;
          }).join('')}
        </div>
      `;
    };

    const tr = state.tradeResult;
    const verdictHtml = tr ? `
      <div class="sheet sheet-gold" style="margin-top:18px" id="trade-verdict-card">
        <div class="sheet-head">
          <div>
            <h3>${L(`Trade Impact Verdict (${state.gmYear} Season)`, `交易影响评估裁决（${state.gmYear} 赛季）`)}</h3>
            <span class="sheet-sub">
              ${esc(tr.teamA.tm)} ${L('sends', '送出')} ${tr.sentA.map((x) => playerDisplayName(state.data.byId.get(x.id))).join(', ')}
              ⇄
              ${esc(tr.teamB.tm)} ${L('sends', '送出')} ${tr.sentB.map((x) => playerDisplayName(state.data.byId.get(x.id))).join(', ')}
            </span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="lab-btn lab-btn-primary" id="btn-trade-poster">${L('Share Trade Poster', '生成交易海报')}</button>
            <button type="button" class="lab-btn lab-btn-red" id="btn-trade-to-dynasty">${L('Launch 5-Yr Dynasty With Trade →', '带此交易开启 5 年王朝模拟 →')}</button>
          </div>
        </div>
        <div class="grid-2">
          ${[
            { tm: tr.teamA, pre: tr.preA, post: tr.postA, preW: tr.preWinsA, postW: tr.postWinsA, dw: tr.winDeltaA, preT: tr.preTitleA, postT: tr.postTitleA, gr: tr.gradeA, col: 'var(--blue)' },
            { tm: tr.teamB, pre: tr.preB, post: tr.postB, preW: tr.preWinsB, postW: tr.postWinsB, dw: tr.winDeltaB, preT: tr.preTitleB, postT: tr.postTitleB, gr: tr.gradeB, col: 'var(--red)' },
          ].map((x) => `
            <div style="background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:14px 16px">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px">
                <strong style="font-family:var(--font-display);font-size:26px;color:${x.col};display:inline-flex;align-items:center;gap:7px">${renderTeamLogoHtml(x.tm.tm, { year: state.gmYear, size: 'md' })}<span>${esc(tmLabel(x.tm))}</span></strong>
                <span class="num" style="font-family:var(--font-display);font-size:30px;font-weight:800;color:${x.gr.col}">${L('Grade', '评级')} ${x.gr.g}</span>
              </div>
              <table class="ed-table">
                <tbody>
                  <tr><td>${L('Projected 82G Wins', '预计 82 场胜场')}</td><td class="r num">${x.preW.toFixed(1)} → <strong>${x.postW.toFixed(1)}</strong> (<span style="color:${x.dw >= 0 ? 'var(--green)' : 'var(--red)'};font-weight:800">${x.dw >= 0 ? '+' : ''}${x.dw.toFixed(1)}W</span>)</td></tr>
                  <tr><td>${L('Playoff Net Rating', '季后赛净效率')}</td><td class="r num">${x.pre.netRtg >= 0 ? '+' : ''}${x.pre.netRtg.toFixed(1)} → <strong>${x.post.netRtg >= 0 ? '+' : ''}${x.post.netRtg.toFixed(1)}</strong></td></tr>
                  <tr><td>${L('Lineup Chemistry', '阵容化学反应')}</td><td class="r num">${x.pre.fitScore >= 0 ? '+' : ''}${x.pre.fitScore.toFixed(1)} → <strong>${x.post.fitScore >= 0 ? '+' : ''}${x.post.fitScore.toFixed(1)}</strong></td></tr>
                  <tr><td>${L('Title Odds Swing', '夺冠概率变化')}</td><td class="r num">${x.preT.toFixed(1)}% → <strong style="color:${x.postT >= x.preT ? 'var(--green)' : 'var(--red)'}">${x.postT.toFixed(1)}% (${x.postT - x.preT >= 0 ? '+' : ''}${(x.postT - x.preT).toFixed(1)}%)</strong></td></tr>
                </tbody>
              </table>
            </div>
          `).join('')}
        </div>
      </div>
    ` : '';

    container.innerHTML = `
      <div class="sheet" style="margin-bottom:14px">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <label class="sheet-sub">${L('Season:', '赛季:')}</label>
          <select id="gm-year-sel" class="lab-select">
            ${allYrs.map((y) => `<option value="${y}" ${y === state.gmYear ? 'selected' : ''}>${y}${y === maxYr ? L(' (Live)', '（实时）') : ''}</option>`).join('')}
          </select>
          ${quickYrs.map((y) => `<button type="button" class="subtab ${y === state.gmYear ? 'active' : ''}" data-qyr="${y}">${y}</button>`).join('')}
          <button type="button" class="lab-btn lab-btn-primary" id="btn-run-trade" style="margin-left:auto" ${setA.size && setB.size ? '' : 'disabled'}>
            ${L(`Evaluate Trade (${setA.size} ↔ ${setB.size})`, `模拟交易影响（${setA.size} 换 ${setB.size}）`)}
          </button>
        </div>
      </div>

      <div class="trade-grid">
        ${renderTeamRosterPicker('A', teamA, setA)}
        ${renderTeamRosterPicker('B', teamB, setB)}
      </div>

      ${verdictHtml}
    `;

    const changeYear = (yr) => {
      state.gmYear = Number(yr);
      state.gmLeague = null;
      state.dynasty = { curYear: state.gmYear, activeLeague: null, log: [], focusTm: state.tradeTeamA, fromTrade: false };
      cb.rerender();
    };
    document.getElementById('gm-year-sel')?.addEventListener('change', (e) => changeYear(e.target.value));
    container.querySelectorAll('[data-qyr]').forEach((b) => b.addEventListener('click', () => changeYear(b.dataset.qyr)));
    container.querySelectorAll('.trade-tm-sel').forEach((sel) =>
      sel.addEventListener('change', () => {
        if (sel.dataset.side === 'A') {
          state.tradeTeamA = sel.value;
          state.tradeOutA = [];
        } else {
          state.tradeTeamB = sel.value;
          state.tradeOutB = [];
        }
        state.tradeResult = null;
        cb.rerender();
      })
    );
    container.querySelectorAll('.trade-pick-row').forEach((row) =>
      row.addEventListener('click', () => {
        const arr = row.dataset.side === 'A' ? state.tradeOutA : state.tradeOutB;
        const pid = row.dataset.pid;
        const idx = arr.indexOf(pid);
        if (idx >= 0) arr.splice(idx, 1);
        else if (arr.length < 3) arr.push(pid);
        state.tradeResult = null;
        cb.rerender();
      })
    );
    document.getElementById('btn-run-trade')?.addEventListener('click', () => {
      state.tradeResult = evaluateTradeScenario(
        state.gmLeague,
        state.tradeTeamA,
        state.tradeTeamB,
        state.tradeOutA,
        state.tradeOutB,
        state.data.byId,
        'neutral'
      );
      cb.rerender();
      setTimeout(() => document.getElementById('trade-verdict-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30);
    });
    document.getElementById('btn-trade-poster')?.addEventListener('click', () => {
      if (state.tradeResult) cb.shareTradePoster?.(state.tradeResult, state.gmYear);
    });
    document.getElementById('btn-trade-to-dynasty')?.addEventListener('click', () => {
      if (!state.tradeResult) return;
      state.dynasty = {
        curYear: state.gmYear,
        activeLeague: cloneLeague(state.tradeResult.postLeague),
        log: [],
        focusTm: state.tradeTeamA,
        fromTrade: true,
      };
      if (cb.switchArenaTab) cb.switchArenaTab('dynasty');
      else {
        state.gmTab = 'dynasty';
        cb.rerender();
      }
    });
    return;
  }

  // 5-Year Mini-Dynasty Mode
  const dyn = state.dynasty;
  const focusTm = dyn.focusTm || state.tradeTeamA || state.gmLeague[0]?.tm || 'LAL';
  const focusObj = (dyn.activeLeague || state.gmLeague).find((t) => t.tm === focusTm) || state.gmLeague[0];
  const seasonsPlayed = dyn.log.length;
  const focusRings = dyn.log.filter((r) => r.champTm === focusTm).length;
  const focusFinals = dyn.log.filter((r) => r.champTm === focusTm || r.runnerUpTm === focusTm).length;
  const totalW = dyn.log.reduce((s, r) => s + r.focusW, 0);
  const totalL = dyn.log.reduce((s, r) => s + r.focusL, 0);

  const champTallies = {};
  for (const r of dyn.log) champTallies[r.champTm] = (champTallies[r.champTm] || 0) + 1;
  const tallyArr = Object.entries(champTallies).sort((a, b) => b[1] - a[1]);

  container.innerHTML = `
    <div class="sheet sheet-blue" style="margin-bottom:16px">
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
        <label class="sheet-sub">${L('Start Year:', '起始赛季:')}</label>
        <select id="dyn-year-sel" class="lab-select" ${seasonsPlayed ? 'disabled' : ''}>
          ${allYrs.map((y) => `<option value="${y}" ${y === state.gmYear ? 'selected' : ''}>${y}</option>`).join('')}
        </select>
        <label class="sheet-sub">${L('Focus Franchise:', '追踪球队:')}</label>
        <select id="dyn-focus-sel" class="lab-select">
          ${(dyn.activeLeague || state.gmLeague).map((t) => `<option value="${esc(t.tm)}" ${t.tm === focusTm ? 'selected' : ''}>${esc(tmLabel(t))}</option>`).join('')}
        </select>
        <button type="button" class="lab-btn lab-btn-primary" id="btn-dyn-step" ${seasonsPlayed >= 5 ? 'disabled' : ''}>
          ${L(`Sim Season ${seasonsPlayed + 1}/5 (${dyn.curYear}) →`, `模拟第 ${seasonsPlayed + 1}/5 季（${dyn.curYear}）→`)}
        </button>
        <button type="button" class="lab-btn lab-btn-red" id="btn-dyn-all" ${seasonsPlayed >= 5 ? 'disabled' : ''}>
          ${L('Run Full 5-Yr Dynasty', '一键跑完 5 年王朝')}
        </button>
        <button type="button" class="lab-btn" id="btn-dyn-reset">${L('Reset', '重置')}</button>
        ${seasonsPlayed ? `<button type="button" class="lab-btn" id="btn-dyn-poster" style="margin-left:auto">${L('Share Dynasty Poster', '生成王朝海报')}</button>` : ''}
      </div>
    </div>

    <div class="kpi-strip">
      <div class="kpi-cell">
        <div class="kpi-k">${L('TRACKED FRANCHISE', '追踪球队')}</div>
        <div class="kpi-v" style="font-size:24px;color:var(--blue);display:flex;align-items:center;gap:7px">${renderTeamLogoHtml(focusTm, { year: state.gmYear, size: 'md' })}<span>${esc(tmLabel(focusObj))}</span></div>
        <div class="kpi-s">${dyn.fromTrade ? L('Custom Traded Roster Active', '已应用自定义交易阵容') : L(`Authentic ${state.gmYear} Base`, `${state.gmYear} 原始阵容`)}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${L('SEASONS SIMULATED', '已模拟赛季')}</div>
        <div class="kpi-v num">${seasonsPlayed} / 5</div>
        <div class="kpi-s">${L('82G + 16-Team Bo7 + Aging', '82场 + 16强七战 + 衰老曲线')}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${L('CUMULATIVE RECORD', '累计常规赛战绩')}</div>
        <div class="kpi-v num">${totalW}–${totalL}</div>
        <div class="kpi-s num">${totalW + totalL ? `${((100 * totalW) / (totalW + totalL)).toFixed(1)}% ${L('Win Pct', '胜率')}` : '—'}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${L('CHAMPIONSHIPS / FINALS', '总冠军 / 总决赛')}</div>
        <div class="kpi-v num" style="color:${focusRings >= 3 ? 'var(--gold-text)' : 'var(--red)'}">${focusRings} 🏆 · ${focusFinals} F</div>
        <div class="kpi-s">${focusRings >= 3 ? L('DYNASTY ACHIEVED!', '王朝铸就！') : L('Advance seasons to chase titles', '继续推进赛季冲击王朝')}</div>
      </div>
    </div>

    <div class="grid-12-8">
      <div class="sheet sheet-ink">
        <div class="sheet-head">
          <h3>${L('5-Year Dynasty Ledger (Season-by-Season)', '五年王朝推演编年史（逐季战绩）')}</h3>
          <span class="sheet-sub">${L('Real Aging Transitions Applied Each Summer', '每年休赛期自动推进实证衰老曲线')}</span>
        </div>
        ${dyn.log.length ? `
          <div class="table-scroll">
            <table class="ed-table">
              <thead>
                <tr>
                  <th>${L('Year', '年份')}</th>
                  <th>${L('NBA Champion', '总冠军')}</th>
                  <th>${L('Finals MVP', '总决赛 MVP')}</th>
                  <th>${L('Season MVP', '常规赛 MVP')}</th>
                  <th class="r">${esc(focusTm)} ${L('Record', '战绩')}</th>
                  <th class="r">${esc(focusTm)} ${L('Result', '结局')}</th>
                </tr>
              </thead>
              <tbody>
                ${dyn.log.map((r) => `
                  <tr>
                    <td class="num"><strong>${r.year}</strong></td>
                    <td><span class="team-pill-inline">${renderTeamLogoHtml(r.champTm, { year: r.year, size: 'sm' })}<strong style="color:${r.champTm === focusTm ? 'var(--gold-text)' : 'var(--ink)'}">🏆 ${esc(formatDynastyChampLabel(r))}</strong></span></td>
                    <td>${esc(playerDisplayName(r.fmvpName))}</td>
                    <td>${esc(playerDisplayName(r.mvpName))}</td>
                    <td class="r num"><strong>${r.focusW}–${r.focusL}</strong></td>
                    <td class="r"><span class="pill ${r.champTm === focusTm ? 'pill-gold' : r.focusSeed <= 8 ? 'pill-blue' : ''}">${esc(formatDynastyOutcome(r))}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div style="padding:36px;text-align:center;color:var(--muted)">${L('Click "Sim Season 1/5" or "Run Full 5-Yr Dynasty" above to watch your franchise evolve over 5 seasons.', '点击上方「模拟第 1/5 季」或「一键跑完 5 年王朝」，追踪球队 5 年阵容演变与夺冠之路。')}</div>`}
      </div>

      <div class="sheet sheet-gold">
        <div class="sheet-head">
          <h3 style="display:flex;align-items:center;gap:7px">${renderTeamLogoHtml(focusTm, { year: dyn.curYear, size: 'sm' })}<span>${L(`${focusTm} Active 8-Man Core (${dyn.curYear})`, `${focusTm} 当前 8 人轮换核心（${dyn.curYear}）`)}</span></h3>
        </div>
        ${(focusObj?.roster || []).map((raw, idx) => {
          const inst = resolvePlayerInstance(raw, state.data.byId);
          if (!inst) return '';
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--surface-alt);cursor:pointer" data-open-pid="${esc(inst.id)}">
              <span class="lab-player-flex"><span class="pill">${SLOTS_8MAN[idx]}</span>${renderAvatarHtml(inst.player, { size: 'xs', ver: typeof inst.ver === 'number' ? inst.ver : null, tm: inst.tm || null })}<span><strong>${esc(playerDisplayName(inst.player))}</strong> <span class="sheet-sub">${esc(inst.verLabel || '')}</span></span></span>
              <span class="num" style="font-size:12px;color:var(--blue);font-weight:700">${inst.ppg.toFixed(1)}p · ${inst.psiCost.toFixed(1)}</span>
            </div>`;
        }).join('')}
        ${tallyArr.length ? `
          <div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--border)">
            <div class="kpi-k" style="margin-bottom:6px">${L('TITLES WON IN THIS 5-YR WINDOW', '本五年周期夺冠次数')}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${tallyArr.map(([tm, cnt]) => `<span class="pill team-pill-inline ${tm === focusTm ? 'pill-gold' : 'pill-blue'}">${renderTeamLogoHtml(tm, { year: state.gmYear, size: 'xs' })}${esc(tm)} ×${cnt}</span>`).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    </div>
  `;

  const runOneSeason = () => {
    if (dyn.log.length >= 5) return;
    if (!dyn.activeLeague) dyn.activeLeague = cloneLeague(state.gmLeague);
    const fTm = dyn.focusTm || state.tradeTeamA;
    const rs = simulateRegularSeason(dyn.activeLeague, state.data.byId, { ruleset: 'neutral', durability: true });
    const br = createPlayoffBracket(dyn.activeLeague, state.data.byId, { ruleset: 'neutral' }, rs);
    simFullPlayoffs(br, state.data.byId);

    const focusRec = rs.overall.find((x) => x.team.tm === fTm);
    const champTm = br.champion?.team?.tm || '—';
    const finalsSeries = br.rounds[br.rounds.length - 1]?.series?.[0];
    const runnerUpTm = finalsSeries
      ? (finalsSeries.teamA?.team?.tm === champTm ? finalsSeries.teamB?.team?.tm : finalsSeries.teamA?.team?.tm)
      : '';

    let outcomeKind = 'missed';
    let focusOutcome = L('Missed Playoffs', '无缘季后赛');
    if (champTm === fTm) {
      outcomeKind = 'champ';
      focusOutcome = L('🏆 NBA Champion', '🏆 总冠军');
    } else if (runnerUpTm === fTm) {
      outcomeKind = 'runnerup';
      focusOutcome = L('Finals Runner-Up', '总决赛亚军');
    } else if (focusRec && focusRec.seed <= 8) {
      outcomeKind = 'playoffs';
      focusOutcome = L(`Playoffs (#${focusRec.seed} Seed)`, `季后赛 (#${focusRec.seed})`);
    }

    dyn.log.push({
      year: dyn.curYear,
      champTm,
      champName: `${dyn.curYear} ${champTm}`,
      runnerUpTm,
      fmvpName: br.finalsMvp?.player?.n || '—',
      mvpName: rs.awards?.mvp?.player?.n || '—',
      focusW: focusRec ? focusRec.w : 0,
      focusL: focusRec ? focusRec.l : 0,
      focusSeed: focusRec ? focusRec.seed : 15,
      outcomeKind,
      focusOutcome,
    });

    dyn.curYear += 1;
    dyn.activeLeague = advanceDynastyLeagueOneYear(dyn.activeLeague, dyn.curYear, state.data.byId, state.data.aging);
  };

  document.getElementById('dyn-year-sel')?.addEventListener('change', (e) => {
    state.gmYear = Number(e.target.value);
    state.gmLeague = null;
    state.dynasty = { curYear: state.gmYear, activeLeague: null, log: [], focusTm: state.tradeTeamA, fromTrade: false };
    cb.rerender();
  });
  document.getElementById('dyn-focus-sel')?.addEventListener('change', (e) => {
    state.dynasty.focusTm = e.target.value;
    cb.rerender();
  });
  document.getElementById('btn-dyn-step')?.addEventListener('click', () => {
    runOneSeason();
    cb.rerender();
  });
  document.getElementById('btn-dyn-all')?.addEventListener('click', () => {
    while (state.dynasty.log.length < 5) runOneSeason();
    cb.rerender();
  });
  document.getElementById('btn-dyn-reset')?.addEventListener('click', () => {
    state.dynasty = { curYear: state.gmYear, activeLeague: null, log: [], focusTm: state.dynasty.focusTm || state.tradeTeamA, fromTrade: false };
    cb.rerender();
  });
  document.getElementById('btn-dyn-poster')?.addEventListener('click', () => {
    cb.shareDynastyPoster?.(state.dynasty, state.gmYear);
  });
  container.querySelectorAll('[data-open-pid]').forEach((el) =>
    el.addEventListener('click', () => cb.openPlayer?.(el.dataset.openPid, 'overview'))
  );
}
