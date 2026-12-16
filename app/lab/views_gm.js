/* View 4: GM SCENARIO STUDIO
 *  1. What-If Trade Impact Machine (1955–2027): 2-team swaps with Before/After 82G Wins, Net Rating,
 *     Chemistry/Spacing Delta, Title Odds Swing & 1080×1350 Trade Verdict PNG Poster.
 *  2. 3-to-5 Year Mini-Dynasty Simulator: Multi-season 82G + Playoffs with empirical +1 Yr Aging Progression.
 */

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
} from '../sim5v5.js';
import { FRANCHISE_ZH, L, isZh, playerDisplayName } from '../i18n.js';
import { renderAvatarHtml } from '../headshots.js';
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

function cloneLeague(teams) {
  return (teams || []).map((t) => ({
    ...t,
    roster: (t.roster || []).map((x) => (x ? { ...normalizeSlotEntry(x) } : null)),
  }));
}

function reorderRosterPositional(entries, byId) {
  const valid = entries.map((x) => normalizeSlotEntry(x)).filter((x) => x && byId.has(x.id));
  const starters = Array(5).fill(null);
  const bench = [];
  // Sort by resolved pkScore desc so top 5 claim starting slots first
  const ranked = valid
    .map((e) => ({ e, inst: resolvePlayerInstance(e, byId) }))
    .filter((x) => x.inst)
    .sort((a, b) => b.inst.pkScore - a.inst.pkScore);

  for (const item of ranked) {
    const p = item.inst.player;
    const pref = pickPrimarySlotIndex(p);
    if (!starters[pref]) {
      starters[pref] = item.e;
    } else {
      const openIdx = starters.findIndex((s) => !s);
      if (openIdx >= 0) starters[openIdx] = item.e;
      else bench.push(item.e);
    }
  }
  const combined = [...starters, ...bench.slice(0, 3)];
  while (combined.length < 8) combined.push(null);
  return combined.slice(0, 8);
}

/**
 * Pure trade evaluation helper (exported for automated testing!).
 */
export function evaluateTradeScenario(leagueTeams, tmCodeA, tmCodeB, outAIds, outBIds, byId, ruleset = 'neutral') {
  const idxA = leagueTeams.findIndex((t) => t.tm === tmCodeA);
  const idxB = leagueTeams.findIndex((t) => t.tm === tmCodeB);
  if (idxA < 0 || idxB < 0 || idxA === idxB) return null;

  const teamA = leagueTeams[idxA];
  const teamB = leagueTeams[idxB];
  const setOutA = new Set(outAIds);
  const setOutB = new Set(outBIds);

  const preA = evaluateTeam8Man(teamA.roster, byId, { ruleset, mode: 'playoffs' });
  const preB = evaluateTeam8Man(teamB.roster, byId, { ruleset, mode: 'playoffs' });

  const sentA = teamA.roster.map(normalizeSlotEntry).filter((x) => x && setOutA.has(x.id));
  const keepA = teamA.roster.map(normalizeSlotEntry).filter((x) => x && !setOutA.has(x.id));
  const sentB = teamB.roster.map(normalizeSlotEntry).filter((x) => x && setOutB.has(x.id));
  const keepB = teamB.roster.map(normalizeSlotEntry).filter((x) => x && !setOutB.has(x.id));

  const newRosterA = reorderRosterPositional([...keepA, ...sentB], byId);
  const newRosterB = reorderRosterPositional([...keepB, ...sentA], byId);

  const postA = evaluateTeam8Man(newRosterA, byId, { ruleset, mode: 'playoffs' });
  const postB = evaluateTeam8Man(newRosterB, byId, { ruleset, mode: 'playoffs' });

  // Fast Pythagorean win projection + league-wide title probability estimate (before vs. after)
  const calcLeagueTitleOdds = (teams) => {
    const evals = teams.map((t) => ({
      tm: t.tm,
      conf: t.conf,
      net: evaluateTeam8Man(t.roster, byId, { ruleset, mode: 'playoffs' }).netRtg,
    }));
    const expScores = evals.map((e) => Math.exp(Math.max(-10, Math.min(14, e.net)) * 0.42));
    const sumExp = expScores.reduce((a, b) => a + b, 0) || 1;
    const map = {};
    evals.forEach((e, i) => {
      map[e.tm] = {
        projWins: Math.max(14, Math.min(72, 41 + e.net * 2.55)),
        titlePct: (100 * expScores[i]) / sumExp,
      };
    });
    return map;
  };

  const preOdds = calcLeagueTitleOdds(leagueTeams);
  const postLeague = cloneLeague(leagueTeams);
  postLeague[idxA].roster = newRosterA;
  postLeague[idxA].custom = true;
  postLeague[idxB].roster = newRosterB;
  postLeague[idxB].custom = true;
  const postOdds = calcLeagueTitleOdds(postLeague);

  const winDeltaA = postOdds[tmCodeA].projWins - preOdds[tmCodeA].projWins;
  const winDeltaB = postOdds[tmCodeB].projWins - preOdds[tmCodeB].projWins;

  const gradeFor = (dw) => {
    if (dw >= 6.0) return { g: 'A+', col: 'var(--green)' };
    if (dw >= 2.5) return { g: 'A', col: 'var(--green)' };
    if (dw >= 0.5) return { g: 'B+', col: 'var(--blue)' };
    if (dw >= -1.5) return { g: 'B', col: 'var(--gold-text)' };
    if (dw >= -4.5) return { g: 'C', col: 'var(--red)' };
    return { g: 'D', col: 'var(--red)' };
  };

  return {
    teamA,
    teamB,
    sentA,
    sentB,
    preA,
    postA,
    preB,
    postB,
    preWinsA: preOdds[tmCodeA].projWins,
    postWinsA: postOdds[tmCodeA].projWins,
    winDeltaA,
    preWinsB: preOdds[tmCodeB].projWins,
    postWinsB: postOdds[tmCodeB].projWins,
    winDeltaB,
    preTitleA: preOdds[tmCodeA].titlePct,
    postTitleA: postOdds[tmCodeA].titlePct,
    preTitleB: preOdds[tmCodeB].titlePct,
    postTitleB: postOdds[tmCodeB].titlePct,
    gradeA: gradeFor(winDeltaA),
    gradeB: gradeFor(winDeltaB),
    postLeague,
  };
}

/**
 * Advance a full league by +1 year for Mini-Dynasty Mode:
 * - If player has real historical season `nextYr`, advance to exact `nextYr`.
 * - Otherwise step their version along empirical career progression (veterans past Y16 retire cleanly -> replaced by top league prospect/bench fit).
 */
export function advanceDynastyLeagueOneYear(leagueTeams, nextYr, byId, agingData) {
  const updated = cloneLeague(leagueTeams);
  for (const tm of updated) {
    tm.year = nextYr;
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
        // Empirical aging check: past career year 17, small chance of veteran decline to career-average or retention
        const curYrs = (p.s || []).length + Math.max(0, nextYr - (p._to || p.to));
        const retRow = agingData?.overall?.[String(Math.min(20, curYrs))] || { ret: 0.85 };
        if (curYrs >= 18 && Math.random() > (retRow.ret || 0.72)) {
          // Aging vet steps back to career-average representation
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

export function renderGmView(container, state, cb) {
  ensureGmLeague(state);
  const tab = state.gmTab || 'draft';
  if (tab !== 'draft') stopDraftTimers();
  const maxYr = state.data.db.meta?.live?.season || 2027;
  const quickYrs = [1986, 1996, 2001, 2012, 2017, 2023, maxYr];
  const allYrs = [];
  for (let y = maxYr; y >= 1955; y--) allYrs.push(y);

  let bodyHtml = '';

  if (tab === 'draft') {
    bodyHtml = `<div id="draft-arena-mount"></div>`;
  } else if (tab === 'trade') {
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
            <select class="lab-select trade-tm-sel" data-side="${side}" style="font-weight:700;max-width:230px">
              ${state.gmLeague.map((t) => `<option value="${esc(t.tm)}" ${t.tm === tmObj.tm ? 'selected' : ''}>${esc(tmLabel(t))}</option>`).join('')}
            </select>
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
              <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px">
                <strong style="font-family:var(--font-display);font-size:26px;color:${x.col}">${esc(tmLabel(x.tm))}</strong>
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

    bodyHtml = `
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
  } else {
    // 3-to-5 Year Mini-Dynasty Mode
    const dyn = state.dynasty;
    const focusTm = dyn.focusTm || state.tradeTeamA || state.gmLeague[0]?.tm || 'LAL';
    const focusObj = (dyn.activeLeague || state.gmLeague).find((t) => t.tm === focusTm) || state.gmLeague[0];
    const seasonsPlayed = dyn.log.length;
    const focusRings = dyn.log.filter((r) => r.champTm === focusTm).length;
    const focusFinals = dyn.log.filter((r) => r.champTm === focusTm || r.runnerUpTm === focusTm).length;
    const totalW = dyn.log.reduce((s, r) => s + r.focusW, 0);
    const totalL = dyn.log.reduce((s, r) => s + r.focusL, 0);

    // Championship leaderboard across simulated years
    const champTallies = {};
    for (const r of dyn.log) champTallies[r.champTm] = (champTallies[r.champTm] || 0) + 1;
    const tallyArr = Object.entries(champTallies).sort((a, b) => b[1] - a[1]);

    bodyHtml = `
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
          <div class="kpi-v" style="font-size:24px;color:var(--blue)">${esc(tmLabel(focusObj))}</div>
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
          <div class="kpi-s num">${totalW + totalL ? `${((100 * totalW) / (totalW + totalL)).toFixed(1)}% Win Pct` : '—'}</div>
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
                      <td><strong style="color:${r.champTm === focusTm ? 'var(--gold-text)' : 'var(--ink)'}">🏆 ${esc(r.champName)}</strong></td>
                      <td>${esc(playerDisplayName(r.fmvpName))}</td>
                      <td>${esc(playerDisplayName(r.mvpName))}</td>
                      <td class="r num"><strong>${r.focusW}–${r.focusL}</strong></td>
                      <td class="r"><span class="pill ${r.champTm === focusTm ? 'pill-gold' : r.focusSeed <= 8 ? 'pill-blue' : ''}">${esc(r.focusOutcome)}</span></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : `<div style="padding:36px;text-align:center;color:var(--muted)">${L('Click "Sim Season 1/5" or "Run Full 5-Yr Dynasty" above to watch your franchise evolve over 5 seasons.', '点击上方「模拟第 1/5 季」或「一键跑完 5 年王朝」，追踪球队 5 年阵容演变与夺冠之路。')}</div>`}
        </div>

        <div class="sheet sheet-gold">
          <div class="sheet-head">
            <h3>${L(`${focusTm} Active 8-Man Core (${dyn.curYear})`, `${focusTm} 当前 8 人轮换核心（${dyn.curYear}）`)}</h3>
          </div>
          ${(focusObj?.roster || []).map((raw, idx) => {
            const inst = resolvePlayerInstance(raw, state.data.byId);
            if (!inst) return '';
            return `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--surface-alt)">
                <span class="lab-player-flex"><span class="pill">${SLOTS_8MAN[idx]}</span>${renderAvatarHtml(inst.player, { size: 'xs', ver: dyn.curYear, tm: focusTm })}<span><strong>${esc(playerDisplayName(inst.player))}</strong> <span class="sheet-sub">${esc(inst.verLabel || '')}</span></span></span>
                <span class="num" style="font-size:12px;color:var(--blue);font-weight:700">${inst.ppg.toFixed(1)}p · ${inst.psiCost.toFixed(1)}</span>
              </div>`;
          }).join('')}
          ${tallyArr.length ? `
            <div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--border)">
              <div class="kpi-k" style="margin-bottom:6px">${L('TITLES WON IN THIS 5-YR WINDOW', '本五年周期夺冠次数')}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${tallyArr.map(([tm, cnt]) => `<span class="pill ${tm === focusTm ? 'pill-gold' : 'pill-blue'}">${esc(tm)} ×${cnt}</span>`).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="ed-hero">
      <div>
        <div class="ed-kicker">${L('5V5 ARENA & GM SCENARIO STUDIO · 1955–2027', '5v5 选秀对战竞技场与总经理推演室 · 1955–2027')}</div>
        <h1 class="ed-title">${tab === 'draft'
          ? L('Spin-the-Wheel 5v5 Draft PK Arena', '转盘抽队 5v5 选秀实战 PK 竞技场')
          : L('Trade Impact Machine & 5-Year Mini-Dynasty', '交易影响模拟器与五年王朝沙盒')}</h1>
        <p class="ed-lead">${tab === 'draft'
          ? L(
              'Spin NBA franchises (or exact Team × Year rosters), lock 5 positions (PG–C), and battle live online, locally, or vs. Smart AI GM under the 7-Axis Lineup Fit Engine.',
              '转动 30 支球队转盘（或硬核球队 × 年份双转盘），锁定五大首发位置，通过实时在线房间、双人同屏或挑战 AI 总经理，在七维阵容适配度引擎下展开 5v5 终极 PK。'
            )
          : L(
              'Simulate blockbuster trades in live 2027 or any historical season (1955–2027), measure exact win & championship equity swings, then carry your traded team through a 5-year aging-curve dynasty.',
              '在 2027 实时赛季或任意历史年份模拟重磅交易，量化胜场、化学反应与夺冠概率变动，并一键将交易后阵容带入 5 年衰老曲线王朝推演。'
            )}</p>
      </div>
    </div>

    <div class="subtabs" role="tablist">
      <button type="button" class="subtab ${tab === 'draft' ? 'active' : ''}" data-gmtab="draft">🏀 ${L('Spin-Draft 5v5 PK', '转盘抽队 5v5 PK')}</button>
      <button type="button" class="subtab ${tab === 'trade' ? 'active' : ''}" data-gmtab="trade">${L('What-If Trade Machine', '重磅交易影响模拟')}</button>
      <button type="button" class="subtab ${tab === 'dynasty' ? 'active' : ''}" data-gmtab="dynasty">${L('5-Year Mini-Dynasty Lab', '5 年王朝模拟沙盒')}</button>
    </div>

    ${bodyHtml}
  `;

  container.querySelectorAll('[data-gmtab]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.gmTab = btn.dataset.gmtab;
      cb.rerender();
    })
  );

  if (tab === 'draft') {
    const mount = document.getElementById('draft-arena-mount');
    if (mount) renderDraftArena(mount, state, cb);
  } else if (tab === 'trade') {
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
      if (state.tradeResult) cb.shareTradePoster(state.tradeResult, state.gmYear);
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
      state.gmTab = 'dynasty';
      cb.rerender();
    });
  } else {
    const runOneSeason = () => {
      const dyn = state.dynasty;
      if (dyn.log.length >= 5) return;
      if (!dyn.activeLeague) dyn.activeLeague = cloneLeague(state.gmLeague);
      const focusTm = dyn.focusTm || state.tradeTeamA;
      const rs = simulateRegularSeason(dyn.activeLeague, state.data.byId, { ruleset: 'neutral', durability: true });
      const br = createPlayoffBracket(dyn.activeLeague, state.data.byId, { ruleset: 'neutral' }, rs);
      simFullPlayoffs(br, state.data.byId);

      const focusRec = rs.overall.find((x) => x.team.tm === focusTm);
      const champTm = br.champion?.team?.tm || '—';
      const champName = br.champion?.team?.name || champTm;
      const finalsSeries = br.rounds[br.rounds.length - 1]?.series?.[0];
      const runnerUpTm = finalsSeries
        ? (finalsSeries.teamA?.team?.tm === champTm ? finalsSeries.teamB?.team?.tm : finalsSeries.teamA?.team?.tm)
        : '';

      let focusOutcome = L('Missed Playoffs', '无缘季后赛');
      if (champTm === focusTm) focusOutcome = L('🏆 NBA Champion', '🏆 总冠军');
      else if (runnerUpTm === focusTm) focusOutcome = L('Finals Runner-Up', '总决赛亚军');
      else if (focusRec && focusRec.seed <= 8) focusOutcome = L(`Playoffs (#${focusRec.seed} Seed)`, `季后赛 (#${focusRec.seed})`);

      dyn.log.push({
        year: dyn.curYear,
        champTm,
        champName,
        runnerUpTm,
        fmvpName: br.finalsMvp?.player?.n || '—',
        mvpName: rs.awards?.mvp?.player?.n || '—',
        focusW: focusRec ? focusRec.w : 0,
        focusL: focusRec ? focusRec.l : 0,
        focusSeed: focusRec ? focusRec.seed : 15,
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
      cb.shareDynastyPoster(state.dynasty, state.gmYear);
    });
  }
}
