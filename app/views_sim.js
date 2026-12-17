/* Simulation Lab UI Renderers (PSI v1.4)
 *  Mode 1: 8v8 Matchup & Duo Lab (5 Starters + 3 Substitutes, Exact Season Picker, Chemistry, Duo Partner Scanner)
 *  Mode 2: Full Playoff Bracket (8-Team / 16-Team Best-of-7 Knockout + Commit Ring to What-If)
 *  Mode 3: Year-by-Year 82-Game Regular Season (1955–2027 Authentic Rosters + Cross-Era Leagues + MVP/DPOY/6MOY)
 */

import {
  RULESETS,
  SIM_PRESETS,
  SLOTS_8MAN,
  computeMatchupOdds,
  evaluateTeam8Man,
  isNaturalForSlot,
  normalizeSlotEntry,
  resolvePlayerInstance,
  scanDuoPartners,
} from './sim5v5.js';
import { renderCourt8ManSVG, renderRadarSVG } from './charts.js';
import { renderAvatarHtml } from './headshots.js';
import { renderTeamLogoHtml } from './teamLogos.js';
import { createCoachSeriesState } from './pbpEngine.js';
import { renderCoachBroadcastStudio, stopBroadcastPlayback } from './views_broadcast.js';
import {
  L,
  isZh,
  matchesPlayerQuery,
  playerDisplayName,
  t,
} from './i18n.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderVersionOptions(player, currentVer) {
  if (!player) return `<option value="prime">${L('Prime', '巅峰')}</option>`;
  const curStr = String(currentVer ?? 'prime');
  const yrs = (player.s || []).map((r) => r[0]).sort((a, b) => b - a);
  const uniqYrs = [...new Set(yrs)];
  return `
    <option value="prime" ${curStr === 'prime' ? 'selected' : ''}>${L('Prime-7', '7年巅峰')}</option>
    <option value="career" ${curStr === 'career' ? 'selected' : ''}>${L('Career', '完整生涯')}</option>
    ${uniqYrs.map((y) => `<option value="${y}" ${curStr === String(y) ? 'selected' : ''}>${y}</option>`).join('')}
  `;
}

function wireSlotInputs(root, state, onPickPlayer, onChangeVer) {
  root.querySelectorAll('.sim-slot-input').forEach((inp) => {
    const scopeKey = inp.dataset.scope;
    const idx = Number(inp.dataset.idx);
    const listEl = root.querySelector(`.sim-slot-list[data-scope="${scopeKey}"][data-idx="${idx}"]`);
    const slot = SLOTS_8MAN[idx];
    const showList = () => {
      const q = inp.value.trim().toLowerCase();
      const pool = q
        ? state.ranked.filter((p) => matchesPlayerQuery(p, q))
        : state.ranked.filter((p) => isNaturalForSlot(p.pos, slot, p));
      listEl.innerHTML = pool
        .slice(0, 12)
        .map(
          (p) => `
          <div class="autocomplete-item" data-pid="${esc(p.id)}">
            <span><strong>#${p._rank}</strong> ${esc(playerDisplayName(p))} <span class="tag tag-pos">${esc(p.pos)}</span></span>
            <span class="num" style="color:var(--nba-blue);font-weight:700">${p._psi.toFixed(1)}</span>
          </div>`
        )
        .join('');
      listEl.classList.add('open');
      listEl.querySelectorAll('.autocomplete-item').forEach((it) =>
        it.addEventListener('mousedown', (e) => {
          e.preventDefault();
          listEl.classList.remove('open');
          onPickPlayer(scopeKey, idx, it.dataset.pid);
        })
      );
    };
    inp.addEventListener('focus', () => { inp.select(); showList(); });
    inp.addEventListener('input', showList);
    inp.addEventListener('blur', () => setTimeout(() => listEl.classList.remove('open'), 130));
  });

  root.querySelectorAll('.slot-ver-select').forEach((sel) =>
    sel.addEventListener('change', () => {
      const val = /^\d{4}$/.test(sel.value) ? Number(sel.value) : sel.value;
      onChangeVer(sel.dataset.scope, Number(sel.dataset.idx), val);
    })
  );
}

/* ===================================================
   SHARED LEAGUE SELECTOR & INLINE 8-MAN ROSTER EDITOR
   =================================================== */
function renderLeagueControlBar(sim, mode, state) {
  const src = sim.leagueSource || 'year';
  const yr = sim.leagueYear || 2017;
  const maxYr = state?.db?.meta?.live?.season || state?.db?.meta?.completed_season || 2027;
  const liveLabel = state?.db?.meta?.live?.season_label || `${maxYr - 1}–${String(maxYr).slice(-2)}`;
  const quickYears = [1965, 1972, 1986, 1996, 2001, 2011, 2017, 2023, maxYr];
  const allYears = [];
  for (let y = maxYr; y >= 1955; y--) allYears.push(y);

  return `
    <div class="panel-card" style="margin-bottom:12px;padding:12px 14px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px">
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
          <span class="kpi-label">${L('League Pool:', '联赛池:')}</span>
          <button class="chip chip-sm lg-src-btn ${src === 'year' ? 'active' : ''}" data-src="year">${L(`Year-by-Year (1955–${maxYr})`, `逐年真实赛季 (1955–${maxYr})`)}</button>
          <button class="chip chip-sm lg-src-btn ${src === 'dynasties16' ? 'active' : ''}" data-src="dynasties16">${L('16 Greatest Dynasties', '历史 16 大王朝')}</button>
          <button class="chip chip-sm lg-src-btn ${src === 'franchises16' ? 'active' : ''}" data-src="franchises16">${L('16 All-Time Franchises', '16 支队史全明星')}</button>
          <button class="chip chip-sm lg-src-btn ${src === 'decades8' ? 'active' : ''}" data-src="decades8">${L('8 All-Decade Cup', '8 大年代冠军杯')}</button>
        </div>
        <button id="btn-lg-inject-a" class="btn btn-sm" title="${L('Drop your custom Team A from 8v8 Matchup Lab into this league to test them against the full field!', '将 8v8 对决实验室中的自定义蓝队直接投入本联赛进行完整赛季/季后赛检验！')}">
          ${L('+ Inject Custom Team A into League', '+ 导入自定义蓝队参赛')}
        </button>
      </div>

      ${
        src === 'year'
          ? `
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding-top:8px;border-top:1px dashed var(--border)">
          <label class="kpi-label" for="sel-lg-year">${L('Season Year:', '选择赛季年份:')}</label>
          <select id="sel-lg-year" class="select season-select" style="height:28px;font-size:12px;font-family:var(--font-mono);font-weight:700">
            ${allYears.map((y) => `<option value="${y}" ${y === yr ? 'selected' : ''}>${y === maxYr ? L(`${maxYr} (Live ${liveLabel})`, `${maxYr}（实时 ${liveLabel}）`) : `${y - 1}–${String(y).slice(-2)} (${y})`}</option>`).join('')}
          </select>
          <div style="display:flex;flex-wrap:wrap;gap:4px">
            ${quickYears.map((qy) => `<button class="chip chip-sm lg-yr-chip ${qy === yr ? 'active' : ''}" data-yr="${qy}">${qy === maxYr ? L(`${maxYr} Live`, `${maxYr}实时`) : qy}</button>`).join('')}
          </div>
          <span class="brand-meta" style="margin-left:auto">${L(`${sim.leagueTeams.length} authentic NBA teams reconstructed (8-man rotations)`, `已真实还原 ${sim.leagueTeams.length} 支当年 NBA 球队（8 人轮换）`)}</span>
        </div>`
          : `
        <div style="font-size:12px;color:var(--text-subtle);padding-top:6px;border-top:1px dashed var(--border)">
          ${L(`Loaded ${sim.leagueTeams.length} cross-era 8-man teams. Click any team below to swap players from any era/season ("What if A teamed up with B?").`, `已加载 ${sim.leagueTeams.length} 支跨时代 8 人强队。点击下方任意球队即可自由换入跨年代/单季球星进行实验。`)}
        </div>`
      }
    </div>
  `;
}

function renderInlineRosterEditor(team, teamIdx, state) {
  if (!team) return '';
  const ev = evaluateTeam8Man(team.roster, state.byId, { ruleset: state.sim5v5.ruleset, mode: 'playoffs' });
  const renderRow = (idx) => {
    const slot = SLOTS_8MAN[idx];
    const entry = normalizeSlotEntry(team.roster[idx]);
    const inst = resolvePlayerInstance(entry, state.byId);
    const p = inst?.player;
    const isBench = idx >= 5;
    return `
      <div class="slot-row-v2">
        <span class="slot-badge ${isBench ? 'is-bench' : ''}">${slot}</span>
        <span class="sim-slot-av-wrap">${p ? renderAvatarHtml(p, { size: 'sm', ver: entry?.ver, tm: team.tm || null }) : ''}</span>
        <div class="autocomplete-wrap">
          <input class="input sim-slot-input" data-scope="edit" data-idx="${idx}" value="${esc(p ? playerDisplayName(p) : '')}" placeholder="${L(`Search ${slot}…`, `搜索 ${slot}…`)}" style="width:100%;height:28px;font-size:12px" />
          <div class="autocomplete-list sim-slot-list" data-scope="edit" data-idx="${idx}"></div>
        </div>
        <select class="slot-ver-select" data-scope="edit" data-idx="${idx}" title="${L('Player version / exact season', '选择球星版本 / 精确单季')}">
          ${renderVersionOptions(p, entry?.ver)}
        </select>
        <span class="psi-pill num" style="min-width:44px;font-size:13px">${inst ? inst.psiCost.toFixed(1) : '—'}</span>
      </div>`;
  };

  return `
    <div class="roster-editor-panel" id="lg-roster-editor">
      <div class="section-head" style="margin-bottom:8px">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <h3>${L('Team-Up Roster Editor', '球队阵容与双核实验编辑器')}:</h3>
          <input id="lg-edit-name" class="input" value="${esc(team.name)}" style="height:28px;font-weight:700;width:210px" />
          <span class="tag ${team.conf === 'E' ? 'tag-act' : 'tag-live'}">${team.conf === 'E' ? L('EAST', '东部') : L('WEST', '西部')}</span>
          <span class="brand-meta num">${L('PO Power', '季后赛战力')}: <strong>${ev.powerRating.toFixed(1)}</strong> · ${L('NetRtg', '净效率')}: <strong>${ev.netRtg >= 0 ? '+' : ''}${ev.netRtg.toFixed(1)}</strong> · ${L('Bench', '替补')}: <strong>${ev.benchRating.toFixed(0)}</strong></span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${team.custom ? `<button id="btn-lg-edit-reset" class="btn btn-sm" type="button" title="${L('Restore this team\'s authentic original 8-man roster', '恢复该队原始 8 人阵容')}">${L('Reset Team', '恢复原阵')}</button>` : ''}
          <button id="btn-lg-edit-close" class="btn btn-sm btn-primary" type="button">${L('Done Editing', '完成编辑')}</button>
        </div>
      </div>
      <div class="compare-grid" style="margin-bottom:8px">
        <div>
          <div class="kpi-label" style="margin-bottom:4px;color:var(--nba-blue)">${L('Starting 5 (PG / SG / SF / PF / C)', '首发五虎 (PG / SG / SF / PF / C)')}</div>
          ${[0, 1, 2, 3, 4].map(renderRow).join('')}
        </div>
        <div>
          <div class="kpi-label" style="margin-bottom:4px;color:var(--nba-red)">${L('Key Substitutes (6TH / 7TH / 8TH)', '核心替补轮换 (6TH / 7TH / 8TH)')}</div>
          ${[5, 6, 7].map(renderRow).join('')}
          <div class="chem-list" style="margin-top:10px">
            ${ev.fitNotes.map((n) => `<span class="chem-pill ${n.type}">${esc(n.text)}</span>`).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

/* ===================================================
   MODE 1: 8v8 MATCHUP & DUO CHEMISTRY LAB
   =================================================== */
function renderMatchupMode(container, state, cb) {
  const sim = state.sim5v5;
  const ruleset = sim.ruleset || 'neutral';

  const dispTeamName = (side) => {
    const pair = side === 'A' ? sim.teamANamePair : sim.teamBNamePair;
    if (Array.isArray(pair) && pair.length === 2) return L(pair[0], pair[1]);
    const raw = side === 'A' ? sim.teamAName : sim.teamBName;
    if (isZh() && sim.activePreset) {
      const pr = SIM_PRESETS.find((x) => x.id === sim.activePreset);
      if (pr && raw === (side === 'A' ? pr.teamAName : pr.teamBName)) {
        return side === 'A' ? pr.teamANameZh : pr.teamBNameZh;
      }
    }
    return raw;
  };
  const nameA = dispTeamName('A');
  const nameB = dispTeamName('B');

  const evalA = evaluateTeam8Man(sim.teamA, state.byId, { cap: sim.cap, ruleset, mode: 'playoffs' });
  const evalB = evaluateTeam8Man(sim.teamB, state.byId, { cap: sim.cap, ruleset, mode: 'playoffs' });
  const evalA_RS = evaluateTeam8Man(sim.teamA, state.byId, { cap: sim.cap, ruleset, mode: 'regular' });
  const evalB_RS = evaluateTeam8Man(sim.teamB, state.byId, { cap: sim.cap, ruleset, mode: 'regular' });
  const bothComplete = evalA.complete && evalB.complete;
  const odds = bothComplete ? computeMatchupOdds(evalA, evalB, ruleset) : null;

  const renderTeamCard = (side, teamName, roster, ev) => {
    const isB = side === 'B';
    const capPct = sim.cap > 0 ? Math.min(100, (ev.totalPsi / sim.cap) * 100) : Math.min(100, (ev.totalPsi / 640) * 100);
    const capText = sim.cap > 0
      ? `${ev.totalPsi.toFixed(1)} / ${sim.cap} PSI ${L('Cap', '帽')} ${ev.overCap ? L('· OVER CAP!', '· 超帽！') : `(${L(`${(sim.cap - ev.totalPsi).toFixed(1)} left`, `余 ${(sim.cap - ev.totalPsi).toFixed(1)}`)})`}`
      : `${L('8-Man PSI', '8人总 PSI')}: ${ev.totalPsi.toFixed(1)} <span style="white-space:nowrap">(${L('Bench', '替补')} ${ev.benchRating.toFixed(0)})</span>`;

    const renderRow = (idx) => {
      const slot = SLOTS_8MAN[idx];
      const entry = normalizeSlotEntry(roster[idx]);
      const inst = resolvePlayerInstance(entry, state.byId);
      const p = inst?.player;
      const isBench = idx >= 5;
      const badPos = !isBench && p && !isNaturalForSlot(p.pos, slot, p);
      return `
        <div class="slot-row-v2">
          <span class="slot-badge ${isBench ? 'is-bench' : ''}">${slot}</span>
          <span class="sim-slot-av-wrap">${p ? renderAvatarHtml(p, { size: 'sm', ver: entry?.ver, accent: isB ? 'red' : 'blue' }) : ''}</span>
          <div class="autocomplete-wrap">
            <input class="input sim-slot-input" data-scope="${side}" data-idx="${idx}" value="${esc(p ? playerDisplayName(p) : '')}" placeholder="${L(`Search ${slot}…`, `搜索 ${slot}…`)}" style="width:100%;height:28px;font-size:12px" />
            <div class="autocomplete-list sim-slot-list" data-scope="${side}" data-idx="${idx}"></div>
          </div>
          <select class="slot-ver-select" data-scope="${side}" data-idx="${idx}" title="${L('Choose Prime, Career, or any exact historical season', '选择巅峰、生涯或任意单赛季版本')}">
            ${renderVersionOptions(p, entry?.ver)}
          </select>
          <div style="display:flex;align-items:center;gap:4px">
            ${badPos ? `<span class="tag" style="background:var(--nba-red-soft);color:var(--nba-red)" title="${L('Out of natural position (-1.45)', '位置错位 (-1.45)')}">${L('OOP', '错位')}</span>` : ''}
            <span class="psi-pill num" style="min-width:44px;font-size:13px">${inst ? inst.psiCost.toFixed(1) : '—'}</span>
          </div>
        </div>`;
    };

    return `
      <div class="team-card ${isB ? 'team-b' : ''}">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px">
          <input class="input sim-team-name" data-side="${side}" value="${esc(teamName)}" style="font-weight:700;flex:1;height:30px" />
          <button class="btn btn-sm sim-auto-one" data-side="${side}">${L('Auto-Fill 8', '自动补齐 8 人')}</button>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:11.5px;color:${ev.overCap ? 'var(--nba-red)' : 'var(--text-muted)'};font-weight:${ev.overCap ? 700 : 600}">
          <span class="num">${capText}</span>
          <span class="num">${L('Power', '战力')}: <strong>${ev.powerRating.toFixed(1)}</strong> · ${L('Net', '净效率')}: <strong>${ev.netRtg >= 0 ? '+' : ''}${ev.netRtg.toFixed(1)}</strong> · ${L('Chem', '化学')} ${ev.fitScore >= 0 ? '+' : ''}${ev.fitScore.toFixed(1)}</span>
        </div>
        <div class="cap-meter ${ev.overCap ? 'over' : ''}"><span style="width:${capPct.toFixed(1)}%"></span></div>

        <div>
          ${[0, 1, 2, 3, 4].map(renderRow).join('')}
          <div class="bench-divider">
            <span>${L('Substitutes / Bench Rotation (6TH · 7TH · 8TH)', '替补席轮换阵容（第 6 / 7 / 8 人）')}</span>
            <span class="num">${L('RS 26% · PO 16% Min', '常规赛 26% · 季后赛 16%')}</span>
          </div>
          ${[5, 6, 7].map(renderRow).join('')}
        </div>

        <div class="chem-list">
          ${ev.fitNotes.map((n) => `<span class="chem-pill ${n.type}">${esc(n.text)}</span>`).join('')}
        </div>
      </div>`;
  };

  const courtSvg = renderCourt8ManSVG(nameA, evalA.effAll, nameB, evalB.effAll, playerDisplayName);
  const courtCardHtml = `
    <div class="panel-card" style="margin-bottom:14px">
      <div class="section-head">
        <h3>${esc(t('court_title'))}</h3>
        <span class="brand-meta">
          <strong style="color:var(--nba-blue)">${esc(nameA)}</strong> vs. <strong style="color:var(--nba-red)">${esc(nameB)}</strong>
        </span>
      </div>
      ${courtSvg}
    </div>
  `;

  let analyticsHtml = '';
  if (bothComplete) {
    const pA = odds.seriesWinProbA * 100;
    const pB = odds.seriesWinProbB * 100;
    const radarSvg = renderRadarSVG(
      [
        { label: nameA, dims: evalA.teamDims, stroke: '#1D428A', fill: 'rgba(29, 66, 138, 0.16)' },
        { label: nameB, dims: evalB.teamDims, stroke: '#C8102E', fill: 'rgba(200, 16, 46, 0.16)' },
      ],
      265
    );
    const cmpRow = (lbl, va, vb, rawA, rawB) => `
      <tr>
        <td>${lbl}</td>
        <td class="r num ${rawA > rawB ? 'win' : ''}">${va}</td>
        <td class="r num ${rawB > rawA ? 'win-b' : ''}">${vb}</td>
      </tr>`;

    analyticsHtml = `
      <div class="panel-card" style="margin-bottom:14px">
        <div class="section-head">
          <h3>${L('Best-of-7 Series Win Probability (8-Man Rotation Model)', '8 人轮换七场四胜制理论胜率（精确动态规划）')}</h3>
          <span class="brand-meta">${L('Neutral Game Win %', '中立单场胜率')}: ${esc(nameA)} ${(odds.pNeutralA * 100).toFixed(1)}% vs. ${esc(nameB)} ${((1 - odds.pNeutralA) * 100).toFixed(1)}%</span>
        </div>
        ${(evalA.overCap || evalB.overCap) ? `<div style="font-size:12px;color:var(--nba-red);font-weight:700;margin-bottom:6px">${L(`Warning: One or both 8-man rosters exceed the ${sim.cap} PSI Salary Cap.`, `提示：当前有一方或双方 8 人总 PSI 超过 ${sim.cap} 工资帽。`)}</div>` : ''}
        <div class="prob-bar-wrap">
          <div class="prob-bar-a" style="width:${Math.max(14, Math.min(86, pA)).toFixed(1)}%" title="${esc(nameA)} · ${pA.toFixed(1)}%"><span class="prob-bar-name">${esc(nameA)} · </span>${pA.toFixed(1)}%</div>
          <div class="prob-bar-b" style="width:${Math.max(14, Math.min(86, pB)).toFixed(1)}%" title="${esc(nameB)} · ${pB.toFixed(1)}%">${pB.toFixed(1)}%<span class="prob-bar-name"> · ${esc(nameB)}</span></div>
        </div>
        <div class="compare-grid" style="margin-bottom:0;align-items:center">
          <div class="sim-metric-scroll">
            <table class="h2h-table sim-metric-table">
              <thead>
                <tr><th>${L('8-Man Rotation Metric', '8 人轮换核心指标')}</th><th class="r h2h-col-ellipsis" style="color:var(--nba-blue)" title="${esc(nameA)}">${esc(nameA)}</th><th class="r h2h-col-ellipsis" style="color:var(--nba-red)" title="${esc(nameB)}">${esc(nameB)}</th></tr>
              </thead>
              <tbody>
                ${cmpRow(L('Playoff Power Rating (84/16)', '季后赛综合战力 (84/16)'), evalA.powerRating.toFixed(1), evalB.powerRating.toFixed(1), evalA.powerRating, evalB.powerRating)}
                ${cmpRow(L('Regular-Season Power (74/26)', '常规赛综合战力 (74/26)'), evalA_RS.powerRating.toFixed(1), evalB_RS.powerRating.toFixed(1), evalA_RS.powerRating, evalB_RS.powerRating)}
                ${cmpRow(L('Est. OffRtg / DefRtg (Net)', '百回合进攻 / 防守 (净效率)'), `<span class="sim-rtg-pair">${evalA.offRtg.toFixed(1)} / ${evalA.defRtg.toFixed(1)}</span> <span class="sim-rtg-net">(${evalA.netRtg >= 0 ? '+' : ''}${evalA.netRtg.toFixed(1)})</span>`, `<span class="sim-rtg-pair">${evalB.offRtg.toFixed(1)} / ${evalB.defRtg.toFixed(1)}</span> <span class="sim-rtg-net">(${evalB.netRtg >= 0 ? '+' : ''}${evalB.netRtg.toFixed(1)})</span>`, evalA.netRtg, evalB.netRtg)}
                ${cmpRow(L('Chemistry & Usage Synergy', '阵容化学反应与球权兼容'), (evalA.fitScore >= 0 ? '+' : '') + evalA.fitScore.toFixed(1), (evalB.fitScore >= 0 ? '+' : '') + evalB.fitScore.toFixed(1), evalA.fitScore, evalB.fitScore)}
                ${cmpRow(L('3-Man Bench Depth Rating', '3 人替补席深度评分'), evalA.benchRating.toFixed(1), evalB.benchRating.toFixed(1), evalA.benchRating, evalB.benchRating)}
                ${cmpRow(L('Starter Playoff Elevation', '首发场均季后赛跃升'), (evalA.poElevAvg >= 0 ? '+' : '') + evalA.poElevAvg.toFixed(2), (evalB.poElevAvg >= 0 ? '+' : '') + evalB.poElevAvg.toFixed(2), evalA.poElevAvg, evalB.poElevAvg)}
              </tbody>
            </table>
          </div>
          <div>
            ${radarSvg}
            <div class="legend-row" style="justify-content:center">
              <span><i class="legend-dot" style="background:#1D428A"></i>${esc(nameA)}</span>
              <span><i class="legend-dot" style="background:#C8102E"></i>${esc(nameB)}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  let simResultHtml = '';
  if (sim.lastSeries && bothComplete) {
    const s = sim.lastSeries;
    const winName = s.winnerSide === 'A' ? nameA : nameB;
    const winColor = s.winnerSide === 'A' ? 'var(--nba-blue)' : 'var(--nba-red)';
    simResultHtml += `
      <div id="sim-series-result" class="panel-card ${sim.flashTarget === 'series' ? 'result-flash' : ''}" style="margin-bottom:14px">
        <div class="section-head">
          <h3 style="color:${winColor}">${L(`Series Result: ${esc(winName)} Wins ${Math.max(s.wA, s.wB)}–${Math.min(s.wA, s.wB)}`, `系列赛结果：${esc(winName)} 以 ${Math.max(s.wA, s.wB)}–${Math.min(s.wA, s.wB)} 胜出`)}</h3>
          <span class="psi-pill" style="background:${s.winnerSide === 'A' ? 'var(--nba-blue-soft)' : 'var(--nba-red-soft)'};color:${winColor};font-size:14px;display:inline-flex;align-items:center;gap:7px">
            ${renderAvatarHtml(s.mvp.player, { size: 'xs', ver: s.mvp.ver, accent: s.winnerSide === 'A' ? 'blue' : 'red' })}
            ${L('Series MVP', '系列赛 MVP')}: ${esc(playerDisplayName(s.mvp.player))} ${esc(s.mvp.verLabel || '')} (${s.mvp.ppg} / ${s.mvp.rpg} / ${s.mvp.apg})
          </span>
        </div>
        <div class="series-games-grid">
          ${s.games
            .map((g) => {
              const bWin = g.winner === 'B';
              const shortVenue = (nm) => {
                const clean = String(nm || '').replace(/\s*\([^)]*\)\s*/g, '').replace(/\s*（[^）]*）\s*/g, '').trim() || String(nm || '');
                return clean.length > 18 ? clean.slice(0, 17) + '…' : clean;
              };
              return `
                <div class="game-box-card ${bWin ? 'win-b' : ''}">
                  <div style="display:flex;justify-content:space-between;font-weight:700;margin-bottom:4px;gap:6px">
                    <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${L(`Game ${g.game}`, `第 ${g.game} 场`)} ${g.ot ? L('(OT)', '(加时)') : ''} · @ ${esc(shortVenue(g.home === 'A' ? nameA : nameB))}</span>
                    <span class="num" style="flex-shrink:0">${g.seriesAfter}</span>
                  </div>
                  <div class="num" style="font-size:14px;font-weight:800;margin-bottom:4px">
                    <span style="color:${!bWin ? 'var(--nba-blue)' : 'var(--text-muted)'}">${g.scoreA}</span> –
                    <span style="color:${bWin ? 'var(--nba-red)' : 'var(--text-muted)'}">${g.scoreB}</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--text-subtle)">
                    ${L('Star', '最佳')}: <strong>${esc(playerDisplayName(g.gameMvp.name))}</strong> (${g.gameMvp.pts}${L('p', '分')}/${g.gameMvp.reb}${L('r', '板')}/${g.gameMvp.ast}${L('a', '助')})
                  </div>
                </div>`;
            })
            .join('')}
        </div>
        ${
          s.boxA && s.boxB
            ? `
          <div class="compare-grid" style="margin-top:12px;margin-bottom:0">
            ${[
              [nameA, s.boxA, 'var(--nba-blue)'],
              [nameB, s.boxB, 'var(--nba-red)'],
            ]
              .map(
                ([tNm, rows, col]) => `
              <div>
                <div class="kpi-label" style="color:${col};margin-bottom:4px">${esc(tNm)} — ${L('8-Man Series Averages', '8 人系列赛场均数据')}</div>
                <table class="season-mini-table">
                  <thead><tr><th>${L('Role', '位')}</th><th>${L('Player', '球员')}</th><th class="r">PPG</th><th class="r">RPG</th><th class="r">APG</th></tr></thead>
                  <tbody>
                    ${rows.map((r) => `<tr><td class="num" style="color:var(--text-subtle)">${r.slot}</td><td><span class="player-row-flex" style="display:inline-flex">${renderAvatarHtml(r.player, { size: 'xs', ver: r.ver })}<strong>${esc(playerDisplayName(r.player))}</strong> <span class="brand-meta">${esc(r.verLabel)}</span></span></td><td class="r num"><strong>${r.ppg}</strong></td><td class="r num">${r.rpg}</td><td class="r num">${r.apg}</td></tr>`).join('')}
                  </tbody>
                </table>
              </div>`
              )
              .join('')}
          </div>`
            : ''
        }
      </div>
    `;
  }

  if (sim.lastMC && bothComplete) {
    const mc = sim.lastMC;
    simResultHtml += `
      <div id="sim-mc-result" class="panel-card ${sim.flashTarget === 'mc' ? 'result-flash' : ''}" style="margin-bottom:14px">
        <div class="section-head">
          <h3>${L(`${mc.nTrials.toLocaleString()}-Series Monte Carlo Simulation`, `${mc.nTrials.toLocaleString()} 轮系列赛蒙特卡洛模拟`)}</h3>
          <span class="brand-meta">${L('Avg Series Length', '平均场次')}: ${mc.avgGames.toFixed(2)} ${L('games', '场')}</span>
        </div>
        <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:13.5px;margin-bottom:8px">
          <span><strong style="color:var(--nba-blue)">${esc(nameA)}:</strong> <span class="num">${mc.winPctA.toFixed(1)}%</span></span>
          <span><strong style="color:var(--nba-red)">${esc(nameB)}:</strong> <span class="num">${mc.winPctB.toFixed(1)}%</span></span>
        </div>
        <div class="mc-bars">
          ${Object.entries(mc.dist)
            .map(
              ([k, cnt]) => `
            <div class="mc-cell">
              <div class="kpi-label">${k} ${L('Finish', '终结')}</div>
              <div class="num" style="font-size:16px;font-weight:800;margin-top:2px">${((cnt / mc.nTrials) * 100).toFixed(1)}%</div>
              <div class="brand-meta">${cnt} ${L('series', '轮')}</div>
            </div>`
            )
            .join('')}
        </div>
      </div>
    `;
  }

  const mPane = sim.mobilePane || 'teamA';
  const oddsRibbonHtml = bothComplete
    ? (() => {
        const pA = odds.seriesWinProbA * 100;
        const pB = odds.seriesWinProbB * 100;
        return `
          <div id="sim-odds-ribbon" class="sim-odds-ribbon ${sim.liveBroadcastOpen ? 'is-unstick' : ''}" role="region" aria-label="${L('Live Matchup Odds', '实时系列赛胜率')}">
            <div class="sim-odds-side is-a">
              <span class="sim-odds-name" title="${esc(nameA)}">${esc(nameA)}</span>
              <strong class="num">${pA.toFixed(1)}%</strong>
            </div>
            <div class="sim-odds-meter" aria-hidden="true">
              <span class="sim-odds-fill-a" style="width:${Math.max(8, Math.min(92, pA)).toFixed(1)}%"></span>
              <span class="sim-odds-fill-b" style="width:${Math.max(8, Math.min(92, pB)).toFixed(1)}%"></span>
            </div>
            <div class="sim-odds-side is-b">
              <strong class="num">${pB.toFixed(1)}%</strong>
              <span class="sim-odds-name" title="${esc(nameB)}">${esc(nameB)}</span>
            </div>
            <div class="sim-odds-cta">
              <button id="btn-ribbon-live-pbp" class="btn btn-sm btn-primary" type="button" title="${L('Launch possession-by-possession live play-by-play & Head Coach mode', '启动实时文字直播与教练临场战术指挥')}">🎬 ${L('Live Coach PBP', '文字直播执教')}</button>
              <button id="btn-ribbon-series" class="btn btn-sm" type="button">${L('Sim 7-Game', '模拟7场')}</button>
              <button id="btn-ribbon-mc" class="btn btn-sm btn-red" type="button">${L('1,000× MC', '千轮模拟')}</button>
            </div>
          </div>`;
      })()
    : '';

  container.innerHTML = `
    <div class="preset-chips" id="sim-presets">
      ${SIM_PRESETS.map((pr) => `<button class="chip ${sim.activePreset === pr.id ? 'active' : ''}" data-sp="${pr.id}">${esc(isZh() ? pr.nameZh : pr.name)}</button>`).join('')}
    </div>
    <div class="toolbar">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <label class="kpi-label" for="sim-cap-select">${L('8-Man PSI Cap:', '8人 PSI 工资帽:')}</label>
        <select id="sim-cap-select" class="select" style="height:30px">
          <option value="0" ${sim.cap === 0 ? 'selected' : ''}>${L('Unlimited (Dream Matchup)', '无上限（梦幻对决）')}</option>
          <option value="260" ${sim.cap === 260 ? 'selected' : ''}>${L('260 PSI Cap (Tight 8-Man)', '260 PSI 帽（精打细算）')}</option>
          <option value="320" ${sim.cap === 320 ? 'selected' : ''}>${L('320 PSI Cap (Standard Draft)', '320 PSI 帽（标准选秀）')}</option>
          <option value="400" ${sim.cap === 400 ? 'selected' : ''}>${L('400 PSI Cap (Super-Teams)', '400 PSI 帽（超级战舰）')}</option>
          <option value="480" ${sim.cap === 480 ? 'selected' : ''}>${L('480 PSI Cap (All-Time Heavy)', '480 PSI 帽（历史豪阵）')}</option>
        </select>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-left:auto">
        <button id="btn-sim-autodraft" class="btn btn-sm" type="button">${L('Auto-Draft Both (8-Man)', '双队自动选 8 人')}</button>
        <button id="btn-sim-swap" class="btn btn-sm" type="button">${L('Swap Sides', '互换主客队')}</button>
        <button id="btn-sim-share" class="btn btn-sm btn-primary" type="button" title="${L('Generate 1080×1350 WeChat Matchup Poster', '生成 1080×1350 8v8 对决海报')}">${L('Share Card', '生成海报')}</button>
        <button id="btn-sim-link" class="btn btn-sm" type="button" title="${L('Copy deep-link URL to this 8v8 matchup', '复制直达当前对决的分享链接')}">${L('Copy Link', '复制链接')}</button>
      </div>
    </div>

    ${oddsRibbonHtml}
    <div id="sim-broadcast-mount"></div>

    <div class="sim-mobile-switcher" id="sim-mobile-switcher" role="tablist">
      <button type="button" class="sim-msw-btn ${mPane === 'teamA' ? 'active' : ''}" data-mpane="teamA">${L('Team A (Blue)', '蓝队阵容')}</button>
      <button type="button" class="sim-msw-btn ${mPane === 'teamB' ? 'active' : ''}" data-mpane="teamB">${L('Team B (Red)', '红队阵容')}</button>
      <button type="button" class="sim-msw-btn ${mPane === 'court' ? 'active' : ''}" data-mpane="court">${L('Court & Odds', '球场与结果')}</button>
    </div>

    <div class="sim-rosters-grid">
      <div class="sim-mobile-pane" data-mpane-hidden="${mPane !== 'teamA'}">${renderTeamCard('A', nameA, sim.teamA, evalA)}</div>
      <div class="sim-mobile-pane" data-mpane-hidden="${mPane !== 'teamB'}">${renderTeamCard('B', nameB, sim.teamB, evalB)}</div>
    </div>
    <div class="sim-mobile-pane" data-mpane-hidden="${mPane !== 'court'}">
      ${courtCardHtml}
      ${analyticsHtml}
      ${simResultHtml}
    </div>
  `;

  // Wire Mode 1 events
  const simRosterSig = [...(sim.teamA || []), ...(sim.teamB || [])].map((x) => `${x?.id || ''}:${x?.ver || ''}`).join('|');
  if (sim.liveBroadcastOpen && sim._broadcastSig && sim._broadcastSig !== simRosterSig) {
    sim.coachSeries = createCoachSeriesState();
    sim._broadcastSig = simRosterSig;
  }
  const mountSimBroadcast = () => {
    const bMount = document.getElementById('sim-broadcast-mount');
    if (!bMount) return;
    if (!sim.liveBroadcastOpen || !bothComplete) {
      stopBroadcastPlayback();
      bMount.innerHTML = '';
      return;
    }
    if (!sim.coachSeries) sim.coachSeries = createCoachSeriesState();
    sim._broadcastSig = simRosterSig;
    renderCoachBroadcastStudio(bMount, {
      series: sim.coachSeries,
      rosterA: sim.teamA,
      rosterB: sim.teamB,
      labelA: nameA,
      labelB: nameB,
      byId: state.byId,
      ruleset,
      fitWeight: 0.28,
      seed: sim.broadcastSeed || 20270501,
      userSide: 'A',
      preGameProbA: odds?.pNeutralA ?? null,
    }, {
      showToast: cb.showToast,
    });
  };
  mountSimBroadcast();

  document.getElementById('btn-ribbon-live-pbp')?.addEventListener('click', () => {
    if (!bothComplete) return;
    sim.liveBroadcastOpen = !sim.liveBroadcastOpen;
    if (sim.liveBroadcastOpen) {
      sim.broadcastSeed = Math.floor(Math.random() * 1e9);
      sim.coachSeries = createCoachSeriesState();
      sim._broadcastSig = simRosterSig;
    }
    mountSimBroadcast();
    document.getElementById('sim-odds-ribbon')?.classList.toggle('is-unstick', Boolean(sim.liveBroadcastOpen));
    if (sim.liveBroadcastOpen) {
      setTimeout(() => document.getElementById('sim-broadcast-mount')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
    }
  });

  container.querySelectorAll('#sim-mobile-switcher .sim-msw-btn').forEach((btn) =>
    btn.addEventListener('click', () => {
      sim.mobilePane = btn.dataset.mpane;
      renderMatchupMode(container, state, cb);
    })
  );
  container.querySelectorAll('#sim-presets .chip').forEach((btn) =>
    btn.addEventListener('click', () => cb.loadPreset(btn.dataset.sp))
  );
  document.getElementById('sim-cap-select').addEventListener('change', (e) => cb.setCap(Number(e.target.value)));
  document.getElementById('btn-sim-autodraft').addEventListener('click', () => cb.autoDraftBoth());
  document.getElementById('btn-sim-swap').addEventListener('click', () => cb.swapSides());
  document.getElementById('btn-sim-share')?.addEventListener('click', () => {
    if (cb.shareMatchupCard) {
      cb.shareMatchupCard({
        nameA,
        nameB,
        teamA: sim.teamA,
        teamB: sim.teamB,
        evalA,
        evalB,
        odds: odds ? { seriesA: odds.seriesWinProbA, margin: odds.netDiff } : null,
        lastSeries: sim.lastSeries,
        lastMC: sim.lastMC,
        ruleset,
      });
    }
  });
  document.getElementById('btn-sim-link')?.addEventListener('click', () => cb.copyDeepLink && cb.copyDeepLink());
  const rSer = document.getElementById('btn-ribbon-series');
  if (rSer) rSer.addEventListener('click', () => { sim.mobilePane = 'court'; cb.runSeries(); });
  const rMc = document.getElementById('btn-ribbon-mc');
  if (rMc) rMc.addEventListener('click', () => { sim.mobilePane = 'court'; cb.runSeriesMC(); });

  container.querySelectorAll('.sim-team-name').forEach((inp) =>
    inp.addEventListener('change', () => cb.renameSide(inp.dataset.side, inp.value))
  );
  container.querySelectorAll('.sim-auto-one').forEach((btn) =>
    btn.addEventListener('click', () => cb.autoFillOne(btn.dataset.side))
  );
  wireSlotInputs(
    container,
    state,
    (side, idx, pid) => cb.setSlot(side, idx, pid),
    (side, idx, ver) => cb.setSlotVer(side, idx, ver)
  );
}

/* ===================================================
   MODE 1B: DEDICATED DUO SYNERGY LAB SUB-TAB
   =================================================== */
function renderDuoMode(container, state, cb) {
  const sim = state.sim5v5;
  const ruleset = sim.ruleset || 'neutral';
  const duoScan = scanDuoPartners(sim.duoAnchorId || 'jokicni01', sim.duoAnchorVer || 'prime', state.ranked, state.byId, ruleset);
  const anchorP = duoScan?.anchor?.player;
  const quickAnchors = [
    ['jokicni01', 'Nikola Jokić', '约基奇'],
    ['jordami01', 'Michael Jordan', '乔丹'],
    ['jamesle01', 'LeBron James', '詹姆斯'],
    ['curryst01', 'Stephen Curry', '库里'],
    ['onealsh01', "Shaquille O'Neal", '奥尼尔'],
    ['wembavi01', 'Wembanyama', '文班亚马'],
  ];

  container.innerHTML = `
    <div class="preset-chips" id="duo-quick-anchors">
      ${quickAnchors.map(([id, en, zh]) => `<button type="button" class="chip ${(sim.duoAnchorId || 'jokicni01') === id ? 'active' : ''}" data-aid="${id}">${esc(L(en, zh))}</button>`).join('')}
    </div>
    ${
      duoScan
        ? `
      <div class="panel-card">
        <div class="section-head">
          <div>
            <h3>${L('Duo Partner Synergy Scanner ("What If A Teams Up With B?")', '双核化学反应扫描仪（"如果 A 与 B 联手会怎样？"）')}</h3>
            <span class="brand-meta">${L('Scans the Top 110 legends under the active Era Ruleset for spacing, defensive cover & usage fit', '在当前时代规则下扫描历史前 110 球星，测算空间牵制、防守互补与球权兼容度')}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <div class="autocomplete-wrap" style="width:205px">
              <input id="duo-anchor-input" class="input" style="width:100%;height:30px;font-size:12.5px" value="${esc(anchorP ? playerDisplayName(anchorP) : '')}" placeholder="${L('Pick anchor star…', '选择核心球星…')}" />
              <div id="duo-anchor-list" class="autocomplete-list"></div>
            </div>
            <select id="duo-anchor-ver" class="slot-ver-select">
              ${renderVersionOptions(anchorP, sim.duoAnchorVer || 'prime')}
            </select>
          </div>
        </div>
        <div class="duo-grid">
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:var(--radius);padding:10px 12px">
            <div class="kpi-label" style="color:var(--green);margin-bottom:6px">${L(`Top 6 Dream Co-Stars for ${playerDisplayName(anchorP)}`, `${playerDisplayName(anchorP)} 的 6 位最佳梦之搭档`)}</div>
            ${duoScan.best
              .map(
                (r) => `
              <div class="duo-item">
                <div style="display:flex;align-items:center;gap:8px;min-width:0">
                  ${renderAvatarHtml(r.partner, { size: 'sm' })}
                  <div>
                    <strong>${esc(playerDisplayName(r.partner))}</strong> <span class="tag tag-pos">${esc(r.partner.pos)}</span>
                    <div class="brand-meta">${r.tags.map((x) => esc(x)).join(' · ') || L('Clean all-around complement', '全面均衡互补')}</div>
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  <span class="chem-pill pos num">+${r.syn.toFixed(1)} · ~${r.projWins}W</span>
                  <button type="button" class="btn btn-sm btn-primary btn-duo-pair" data-pid="${esc(r.partner.id)}" title="${L('Pair both in Team A & open Matchup', '将这对双核放入蓝队并立即模拟')}">${L('Pair → Matchup', '组队对决')}</button>
                </div>
              </div>`
              )
              .join('')}
          </div>
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:var(--radius);padding:10px 12px">
            <div class="kpi-label" style="color:var(--nba-red);margin-bottom:6px">${L('5 Most Redundant / Clashing Superstar Fits', '5 位球权或位置最易冲突的超巨')}</div>
            ${duoScan.awkward
              .map(
                (r) => `
              <div class="duo-item">
                <div style="display:flex;align-items:center;gap:8px;min-width:0">
                  ${renderAvatarHtml(r.partner, { size: 'sm' })}
                  <div>
                    <strong>${esc(playerDisplayName(r.partner))}</strong> <span class="tag tag-pos">${esc(r.partner.pos)}</span>
                    <div class="brand-meta">${r.tags.map((x) => esc(x)).join(' · ') || L('Overlapping skill role', '功能定位高度重叠')}</div>
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  <span class="chem-pill neg num">${r.syn >= 0 ? '+' : ''}${r.syn.toFixed(1)} · ~${r.projWins}W</span>
                  <button type="button" class="btn btn-sm btn-duo-pair" data-pid="${esc(r.partner.id)}">${L('Test', '测试')}</button>
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      </div>`
        : ''
    }
  `;

  container.querySelectorAll('#duo-quick-anchors .chip').forEach((btn) =>
    btn.addEventListener('click', () => cb.setDuoAnchor(btn.dataset.aid, 'prime'))
  );
  const duoInp = document.getElementById('duo-anchor-input');
  const duoList = document.getElementById('duo-anchor-list');
  if (duoInp && duoList) {
    const showDuoList = () => {
      const q = duoInp.value.trim().toLowerCase();
      const pool = (q ? state.ranked.filter((p) => matchesPlayerQuery(p, q)) : state.ranked).slice(0, 12);
      duoList.innerHTML = pool
        .map((p) => `<div class="autocomplete-item" data-pid="${esc(p.id)}"><span><strong>#${p._rank}</strong> ${esc(playerDisplayName(p))}</span><span class="num" style="color:var(--nba-blue);font-weight:700">${p._psi.toFixed(1)}</span></div>`)
        .join('');
      duoList.classList.add('open');
      duoList.querySelectorAll('.autocomplete-item').forEach((it) =>
        it.addEventListener('mousedown', (e) => {
          e.preventDefault();
          duoList.classList.remove('open');
          cb.setDuoAnchor(it.dataset.pid, 'prime');
        })
      );
    };
    duoInp.addEventListener('focus', () => { duoInp.select(); showDuoList(); });
    duoInp.addEventListener('input', showDuoList);
    duoInp.addEventListener('blur', () => setTimeout(() => duoList.classList.remove('open'), 130));
  }
  const duoVer = document.getElementById('duo-anchor-ver');
  if (duoVer) {
    duoVer.addEventListener('change', () => {
      const val = /^\d{4}$/.test(duoVer.value) ? Number(duoVer.value) : duoVer.value;
      cb.setDuoAnchor(sim.duoAnchorId || 'jokicni01', val);
    });
  }
  container.querySelectorAll('.btn-duo-pair').forEach((btn) =>
    btn.addEventListener('click', () => cb.pairDuoIntoTeamA(sim.duoAnchorId || 'jokicni01', sim.duoAnchorVer || 'prime', btn.dataset.pid))
  );
}

/* ===================================================
   MODE 2: FULL PLAYOFF BRACKET (8-TEAM / 16-TEAM)
   =================================================== */
function renderBracketMode(container, state, cb) {
  const sim = state.sim5v5;
  const br = sim.bracket;
  const editingTeam = sim.editingTeamIdx !== null ? sim.leagueTeams[sim.editingTeamIdx] : null;

  const champBannerHtml = br?.complete && br.champion
    ? `
      <div class="champ-banner">
        <div style="display:flex;align-items:center;gap:14px;min-width:0">
          ${br.finalsMvp ? renderAvatarHtml(br.finalsMvp.player, { size: 'lg', ver: br.finalsMvp.ver, accent: 'gold', priority: true }) : ''}
          <div>
            <div class="kpi-label" style="color:var(--nba-gold)">🏆 ${L('Simulated NBA Playoff Champion', '模拟季后赛总冠军')}</div>
            <div style="font-family:var(--font-display);font-size:28px;font-weight:800;line-height:1.1;margin-top:2px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              ${br.champion.team.tm ? renderTeamLogoHtml(br.champion.team.tm, { year: br.champion.team.year || (sim.leagueSource === 'year' ? sim.leagueYear : null), size: 'md' }) : ''}
              <span>${esc(br.champion.team.fullName || br.champion.team.name)}</span>
              <span style="font-size:15px;color:var(--text-muted);font-family:var(--font-mono)">(${L('Seed', '种子')} #${br.champion.seed})</span>
            </div>
            ${
              br.finalsMvp
                ? `<div style="font-size:13px;color:var(--text-muted);margin-top:3px">
                    <strong>${L('Finals MVP', '总决赛 MVP')}:</strong>
                    <strong style="color:var(--nba-blue)">${esc(playerDisplayName(br.finalsMvp.player))} ${esc(br.finalsMvp.verLabel || '')}</strong>
                    <span class="num">(${br.finalsMvp.ppg} PPG / ${br.finalsMvp.rpg} RPG / ${br.finalsMvp.apg} APG)</span>
                  </div>`
                : ''
            }
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button id="btn-br-share" class="btn btn-sm" type="button" title="${L('Generate 1080×1350 Champion Poster', '生成 1080×1350 模拟总冠军海报')}">${L('Share Champion Card', '生成冠军海报')}</button>
          ${
            br.finalsMvp
              ? `<button id="btn-commit-whatif" class="btn btn-primary">${L('Commit Simulated Ring → What-If PSI Ranking', '将模拟总冠军导入假设推演，测算历史排名变动 →')}</button>`
              : ''
          }
        </div>
      </div>`
    : '';

  const renderSeriesCard = (ser) => {
    const a = ser.teamA;
    const b = ser.teamB;
    const res = ser.result;
    const winA = res && res.winnerSide === 'A';
    const winB = res && res.winnerSide === 'B';
    const confCls = ser.conf === 'W' ? 'conf-w' : ser.conf === 'F' ? 'conf-f' : '';
    const footTxt = res
      ? `${L('MVP', '最佳')}: ${esc(playerDisplayName(res.mvp.player))} (${res.mvp.ppg}p)`
      : a && b
        ? L('Ready', '待开打')
        : L('TBD', '待定');
    const yrCtx = sim.leagueSource === 'year' ? sim.leagueYear : null;
    const logoA = a?.team?.tm ? renderTeamLogoHtml(a.team.tm, { year: a.team.year || yrCtx, size: 'xs' }) : '';
    const logoB = b?.team?.tm ? renderTeamLogoHtml(b.team.tm, { year: b.team.year || yrCtx, size: 'xs' }) : '';
    return `
      <div class="bracket-match ${confCls}">
        <div class="bracket-team ${winA ? 'winner' : ''}">
          <span class="team-pill-inline" title="${a ? esc(a.team.name) : 'TBD'}">${a ? `<span class="num" style="opacity:0.65">#${a.seed}</span>${logoA}<span>${esc(a.team.name)}</span>` : '<span style="color:var(--text-subtle)">TBD</span>'}</span>
          <strong class="num">${res ? res.wA : '–'}</strong>
        </div>
        <div class="bracket-team ${winB ? 'winner' : ''}">
          <span class="team-pill-inline" title="${b ? esc(b.team.name) : 'TBD'}">${b ? `<span class="num" style="opacity:0.65">#${b.seed}</span>${logoB}<span>${esc(b.team.name)}</span>` : '<span style="color:var(--text-subtle)">TBD</span>'}</span>
          <strong class="num">${res ? res.wB : '–'}</strong>
        </div>
        <div class="bracket-match-foot">
          <span>${footTxt}</span>
          ${res ? `<span class="num">${res.games.length}G</span>` : ''}
        </div>
      </div>`;
  };

  let bracketGridHtml = '';
  if (br) {
    const confTab = sim.bracketConfTab || 'W';
    const byKey = Object.fromEntries(br.rounds.map((r) => [r.key, r]));
    const mirrorCols = [];
    if (br.is16 && byKey.r1) {
      mirrorCols.push({ conf: 'W', cls: 'is-west-col', title: L('West 1st Round', '西部首轮'), series: byKey.r1.series.filter((s) => s.conf === 'W') });
    }
    if (byKey.r2) {
      mirrorCols.push({ conf: 'W', cls: 'is-west-col', title: L('West Semis', '西部半决赛'), series: byKey.r2.series.filter((s) => s.conf === 'W') });
    }
    if (byKey.cf) {
      mirrorCols.push({ conf: 'W', cls: 'is-west-col', title: L('West Finals', '西部决赛'), series: byKey.cf.series.filter((s) => s.conf === 'W') });
    }
    if (byKey.finals) {
      mirrorCols.push({ conf: 'F', cls: 'is-finals-col', title: L('🏆 NBA Finals', '🏆 NBA 总决赛'), series: byKey.finals.series });
    }
    if (byKey.cf) {
      mirrorCols.push({ conf: 'E', cls: 'is-east-col', title: L('East Finals', '东部决赛'), series: byKey.cf.series.filter((s) => s.conf === 'E') });
    }
    if (byKey.r2) {
      mirrorCols.push({ conf: 'E', cls: 'is-east-col', title: L('East Semis', '东部半决赛'), series: byKey.r2.series.filter((s) => s.conf === 'E') });
    }
    if (br.is16 && byKey.r1) {
      mirrorCols.push({ conf: 'E', cls: 'is-east-col', title: L('East 1st Round', '东部首轮'), series: byKey.r1.series.filter((s) => s.conf === 'E') });
    }

    bracketGridHtml = `
      <div class="panel-card" style="margin-bottom:14px">
        <div class="section-head">
          <h3>${br.is16 ? L('Mirrored 16-Team NBA Playoff Bracket (West → Finals ← East)', 'NBA 镜像对称 16 强季后赛对阵图（西区 → 总决赛 ← 东区）') : L('Mirrored 8-Team NBA Playoff Bracket', '镜像对称 8 强季后赛对阵图')}</h3>
          <span class="brand-meta">${L('Tightened 84/16 Playoff Rotation · Playoff Elevation Active', '季后赛 84/16 缩减轮换 · 已激活季后赛跃升加成')}</span>
        </div>
        <div class="bracket-conf-tabs" id="bracket-conf-tabs" role="tablist">
          <button type="button" class="chip chip-sm ${confTab === 'W' ? 'active' : ''}" data-bconf="W">${L('West Bracket', '西部半区')}</button>
          <button type="button" class="chip chip-sm ${confTab === 'E' ? 'active' : ''}" data-bconf="E">${L('East Bracket', '东部半区')}</button>
          <button type="button" class="chip chip-sm ${confTab === 'F' ? 'active' : ''}" data-bconf="F">${L('NBA Finals', '总决赛')}</button>
        </div>
        <div class="bracket-mirror-board ${br.is16 ? '' : 'is-8'}">
          ${mirrorCols
            .map(
              (col) => `
              <div class="bracket-mirror-col ${col.cls}" data-conf-hidden="${col.conf !== confTab}">
                <div class="bracket-col-title">${col.title}</div>
                <div class="bracket-mirror-series">
                  ${col.series.map(renderSeriesCard).join('')}
                </div>
              </div>`
            )
            .join('')}
        </div>
      </div>`;
  }

  const teamCardsHtml = `
    <div class="panel-card">
      <div class="section-head">
        <h3>${L('Participating 8-Man Rosters (Click Any Team to Swap / Team Up Players)', '参赛 8 人球队名单（点击任意球队编辑换人 / 组队实验）')}</h3>
        <span class="brand-meta">${L('Blue = East · Red = West · Gold = Custom Edited', '蓝 = 东部 · 红 = 西部 · 金 = 已自定义修改')}</span>
      </div>
      <div class="team-grid-chips">
        ${sim.leagueTeams
          .map((tm, i) => {
            const ev = evaluateTeam8Man(tm.roster, state.byId, { ruleset: sim.ruleset, mode: 'playoffs' });
            const top2 = ev.starters.filter(Boolean).sort((a, b) => b.pkScore - a.pkScore).slice(0, 2);
            return `
              <div class="league-team-card ${tm.conf === 'W' ? 'conf-w' : ''} ${tm.custom ? 'is-custom' : ''}" data-tidx="${i}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                  <strong class="team-pill-inline" style="font-size:12.5px">${tm.tm ? renderTeamLogoHtml(tm.tm, { year: tm.year || (sim.leagueSource === 'year' ? sim.leagueYear : null), size: 'xs' }) : ''}<span>${esc(tm.name)}</span></strong>
                  <span class="num" style="font-size:11.5px;font-weight:800;color:var(--nba-blue)">${ev.powerRating.toFixed(1)}</span>
                </div>
                <div class="brand-meta" style="margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                  ${top2.map((x) => `${esc(playerDisplayName(x.player))}${x.verLabel ? ' ' + esc(x.verLabel) : ''}`).join(' · ')}
                </div>
              </div>`;
          })
          .join('')}
      </div>
    </div>
  `;

  container.innerHTML = `
    ${renderLeagueControlBar(sim, 'bracket', state)}
    <div class="toolbar">
      <button id="btn-br-round" class="btn btn-sm btn-primary" ${br?.complete ? 'disabled' : ''}>${L('Sim Next Round', '模拟下一轮')}</button>
      <button id="btn-br-full" class="btn btn-sm btn-red" ${br?.complete ? 'disabled' : ''}>${L('Sim Full Playoffs', '一键模拟全部季后赛')}</button>
      <button id="btn-br-reset" class="btn btn-sm">${L('Reset / Re-Seed Bracket', '重置对阵表')}</button>
      <button id="btn-br-mc" class="btn btn-sm" style="margin-left:auto">${L('100-Season Title Odds', '100 季夺冠概率测算')}</button>
    </div>
    ${renderInlineRosterEditor(editingTeam, sim.editingTeamIdx, state)}
    ${champBannerHtml}
    ${bracketGridHtml}
    ${renderLeagueMCTable(sim.leagueMC)}
    ${teamCardsHtml}
  `;

  wireLeagueSharedControls(container, state, cb);
  container.querySelectorAll('#bracket-conf-tabs .chip').forEach((btn) =>
    btn.addEventListener('click', () => {
      sim.bracketConfTab = btn.dataset.bconf;
      renderBracketMode(container, state, cb);
    })
  );
  document.getElementById('btn-br-round').addEventListener('click', () => cb.simBracketRound());
  document.getElementById('btn-br-full').addEventListener('click', () => cb.simBracketFull());
  document.getElementById('btn-br-reset').addEventListener('click', () => cb.resetBracket());
  document.getElementById('btn-br-mc').addEventListener('click', () => cb.runLeagueMC());
  const commitBtn = document.getElementById('btn-commit-whatif');
  if (commitBtn && br?.champion && br?.finalsMvp) {
    commitBtn.addEventListener('click', () => cb.commitRingToWhatIf(br.champion.team, br.finalsMvp.player.id));
  }
  const brShareBtn = document.getElementById('btn-br-share');
  if (brShareBtn && br?.champion && cb.shareBracketCard) {
    brShareBtn.addEventListener('click', () => cb.shareBracketCard(br));
  }
}

/* ===================================================
   MODE 3: YEAR-BY-YEAR 82-GAME REGULAR SEASON
   =================================================== */
function renderLeagueMCTable(mcRows) {
  if (!mcRows || !mcRows.length) return '';
  return `
    <div class="panel-card" style="margin-bottom:14px">
      <div class="section-head">
        <h3>${L('100-Season Monte Carlo Championship & Win Projections', '100 季蒙特卡洛胜场与总冠军概率')}</h3>
        <span class="brand-meta">${L('Full 82-Game Seeding Variance + 8-Man Best-of-7 Playoffs', '含 82 场排位波动与 8 人轮换季后赛模拟')}</span>
      </div>
      <div style="overflow-x:auto">
        <table class="season-mini-table">
          <thead>
            <tr>
              <th>${L('Rk', '顺位')}</th>
              <th>${L('Team', '球队')}</th>
              <th class="r">${L('Proj. Wins', '预计胜场')}</th>
              <th class="r">${L('PO Power', '季后赛战力')}</th>
              <th class="r">${L('Finals %', '进总决%')}</th>
              <th class="r">${L('Title %', '夺冠概率%')}</th>
            </tr>
          </thead>
          <tbody>
            ${mcRows
              .slice(0, 12)
              .map(
                (r, idx) => `
              <tr>
                <td class="num"><strong>#${idx + 1}</strong></td>
                <td><span class="team-pill-inline">${r.team.tm ? renderTeamLogoHtml(r.team.tm, { year: r.team.year || null, size: 'xs' }) : ''}<strong>${esc(r.team.name)}</strong></span> ${r.team.custom ? `<span class="tag tag-prov">${L('CUSTOM', '自定义')}</span>` : ''}</td>
                <td class="r num">${r.avgWins.toFixed(1)}–${(82 - r.avgWins).toFixed(1)}</td>
                <td class="r num">${r.powerPO.toFixed(1)}</td>
                <td class="r num">${r.finalsPct.toFixed(1)}%</td>
                <td class="r num"><strong style="color:${idx === 0 ? 'var(--nba-red)' : 'var(--nba-blue)'}">${r.titlePct.toFixed(1)}%</strong></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderSeasonMode(container, state, cb) {
  const sim = state.sim5v5;
  const st = sim.seasonResult;
  const editingTeam = sim.editingTeamIdx !== null ? sim.leagueTeams[sim.editingTeamIdx] : null;

  let awardsHtml = '';
  let standingsHtml = '';
  if (st) {
    const aw = st.awards;
    const fmtAw = (rec, cls, title, statTxt) =>
      rec
        ? `
          <div class="award-card ${cls}">
            <div class="kpi-label">${title}</div>
            <div style="display:flex;align-items:center;gap:9px;margin-top:5px">
              ${renderAvatarHtml(rec.player, { size: 'md', ver: rec.ver })}
              <div style="min-width:0;flex:1">
                <div style="font-size:15px;font-weight:800;line-height:1.15">${esc(playerDisplayName(rec.player))} <span class="brand-meta">${esc(rec.verLabel)}</span></div>
                <div class="brand-meta">${esc(rec.teamName)} (${rec.teamW}–${rec.teamL})</div>
                <div class="num" style="font-size:12px;font-weight:700;color:var(--nba-blue);margin-top:2px">${statTxt}</div>
              </div>
            </div>
          </div>`
        : '';

    awardsHtml = `
      <div class="awards-strip">
        ${fmtAw(aw.mvp, 'is-mvp', L('🏆 Season MVP', '🏆 常规赛 MVP'), aw.mvp ? `${aw.mvp.ppg.toFixed(1)} / ${aw.mvp.rpg.toFixed(1)} / ${aw.mvp.apg.toFixed(1)} (${aw.mvp.gp}G)` : '')}
        ${fmtAw(aw.dpoy, 'is-dpoy', L('🛡️ Def. Player of Year', '🛡️ 最佳防守球员 DPOY'), aw.dpoy ? `${aw.dpoy.ppg.toFixed(1)}p / ${aw.dpoy.rpg.toFixed(1)}r · ${aw.dpoy.teamW}W` : '')}
        ${fmtAw(aw.smoy, 'is-smoy', L('🔥 6th Man of the Year', '🔥 最佳第六人 6MOY'), aw.smoy ? `${aw.smoy.slot} · ${aw.smoy.ppg.toFixed(1)} / ${aw.smoy.rpg.toFixed(1)} / ${aw.smoy.apg.toFixed(1)}` : '')}
        ${fmtAw(aw.scoringChamp, 'is-score', L('🎯 Scoring Champion', '🎯 常规赛得分王'), aw.scoringChamp ? `${aw.scoringChamp.ppg.toFixed(1)} PPG (${aw.scoringChamp.gp}G)` : '')}
      </div>
    `;

    const renderConfTable = (rows, title, colColor, cutLine) => `
      <div class="panel-card">
        <div class="section-head">
          <h3 style="color:${colColor}">${title}</h3>
          <span class="brand-meta">${L(`Top ${cutLine} qualify for Playoffs · Click row to edit 8-man roster`, `前 ${cutLine} 名晋级季后赛 · 点击球队行即可换人实验`)}</span>
        </div>
        <div style="overflow-x:auto">
          <table class="season-mini-table">
            <thead>
              <tr>
                <th>#</th>
                <th>${L('Team', '球队')}</th>
                <th class="r">${L('W–L', '胜–负')}</th>
                <th class="r">${L('Pct', '胜率')}</th>
                <th class="r">${L('Diff', '净胜')}</th>
                <th class="r">${L('Bench', '替补')}</th>
                <th class="r">${L('Chem', '化学')}</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r, i) => `
                <tr class="lg-stand-row" data-tidx="${r.teamIdx}" style="cursor:pointer;${i + 1 === cutLine ? 'border-bottom:2px solid var(--nba-blue)' : ''};${r.team.custom ? 'background:var(--nba-gold-soft)' : ''}">
                  <td class="num"><strong>${r.seed}</strong></td>
                  <td><span class="team-pill-inline">${r.team.tm ? renderTeamLogoHtml(r.team.tm, { year: r.team.year || (sim.leagueSource === 'year' ? sim.leagueYear : null), size: 'xs' }) : ''}<strong>${esc(r.team.name)}</strong></span> ${r.team.custom ? `<span class="tag tag-prov">${L('CUSTOM', '改')}</span>` : ''}</td>
                  <td class="r num"><strong>${r.w}–${r.l}</strong></td>
                  <td class="r num">${(r.winPct * 100).toFixed(1)}%</td>
                  <td class="r num" style="color:${r.diff >= 0 ? 'var(--green)' : 'var(--nba-red)'};font-weight:700">${r.diff >= 0 ? '+' : ''}${r.diff.toFixed(1)}</td>
                  <td class="r num">${r.ev.benchRating.toFixed(0)}</td>
                  <td class="r num" style="color:${r.ev.fitScore >= 0 ? 'var(--green)' : 'var(--nba-red)'}">${r.ev.fitScore >= 0 ? '+' : ''}${r.ev.fitScore.toFixed(1)}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>`;

    const cutLine = st.east.length >= 8 && st.west.length >= 8 ? 8 : Math.min(4, st.east.length, st.west.length);
    standingsHtml = `
      <div class="standings-grid">
        ${renderConfTable(st.east, L('Eastern Conference (82 Games)', '东部联盟（82 场常规赛）'), 'var(--nba-blue)', cutLine)}
        ${renderConfTable(st.west, L('Western Conference (82 Games)', '西部联盟（82 场常规赛）'), 'var(--nba-red)', cutLine)}
      </div>
    `;
  } else {
    standingsHtml = `
      <div class="panel-card" style="margin-bottom:14px">
        <div class="section-head">
          <h3>${L('Pre-Season 8-Man Rosters (Click Any Team to Make Trades / Team-Ups Before Tip-Off)', '开赛前 8 人球队名单（点击任意球队完成交易/跨时代联手后开打）')}</h3>
          <span class="brand-meta">${L('Regular Season uses 74/26 Starter-Bench split + Optional Durability', '常规赛采用 74/26 首发替补权重，可选真实出勤伤病影响')}</span>
        </div>
        <div class="team-grid-chips">
          ${sim.leagueTeams
            .map((tm, i) => {
              const ev = evaluateTeam8Man(tm.roster, state.byId, { ruleset: sim.ruleset, mode: 'regular', durability: sim.durability });
              const top2 = ev.starters.filter(Boolean).sort((a, b) => b.pkScore - a.pkScore).slice(0, 2);
              return `
                <div class="league-team-card ${tm.conf === 'W' ? 'conf-w' : ''} ${tm.custom ? 'is-custom' : ''}" data-tidx="${i}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                    <strong class="team-pill-inline" style="font-size:12.5px">${tm.tm ? renderTeamLogoHtml(tm.tm, { year: tm.year || (sim.leagueSource === 'year' ? sim.leagueYear : null), size: 'xs' }) : ''}<span>${esc(tm.name)}</span></strong>
                    <span class="num" style="font-size:11.5px;font-weight:800;color:var(--nba-blue)">${ev.powerRating.toFixed(1)}</span>
                  </div>
                  <div class="brand-meta" style="margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                    ${top2.map((x) => `${esc(playerDisplayName(x.player))}`).join(' · ')}
                  </div>
                </div>`;
            })
            .join('')}
        </div>
      </div>`;
  }

  container.innerHTML = `
    ${renderLeagueControlBar(sim, 'season', state)}
    <div class="toolbar">
      <button id="btn-rs-sim" class="btn btn-sm btn-primary">${L('Simulate Full 82-Game Season', '模拟完整 82 场常规赛')}</button>
      ${st ? `<button id="btn-rs-to-po" class="btn btn-sm btn-red">${L('Launch Auto-Seeded Playoffs →', '按此排位开启季后赛 →')}</button>` : ''}
      <button id="btn-rs-mc" class="btn btn-sm">${L('100-Season Title Odds', '100 季夺冠概率测算')}</button>
      <label style="display:inline-flex;align-items:center;gap:6px;margin-left:auto;font-size:12px;font-weight:600;color:var(--text-muted);cursor:pointer">
        <input id="chk-rs-dur" type="checkbox" ${sim.durability ? 'checked' : ''} />
        <span>${L('Historical Durability (Real Games Played)', '启用真实赛季出勤/耐久度')}</span>
      </label>
    </div>
    ${renderInlineRosterEditor(editingTeam, sim.editingTeamIdx, state)}
    ${awardsHtml}
    ${standingsHtml}
    ${renderLeagueMCTable(sim.leagueMC)}
  `;

  wireLeagueSharedControls(container, state, cb);
  document.getElementById('btn-rs-sim').addEventListener('click', () => cb.runRegularSeason());
  document.getElementById('btn-rs-mc').addEventListener('click', () => cb.runLeagueMC());
  document.getElementById('chk-rs-dur').addEventListener('change', (e) => cb.setDurability(e.target.checked));
  const poBtn = document.getElementById('btn-rs-to-po');
  if (poBtn) poBtn.addEventListener('click', () => cb.launchSeededPlayoffs());
}

function wireLeagueSharedControls(container, state, cb) {
  container.querySelectorAll('.lg-src-btn').forEach((btn) =>
    btn.addEventListener('click', () => cb.setLeagueSource(btn.dataset.src))
  );
  const yrSel = document.getElementById('sel-lg-year');
  if (yrSel) yrSel.addEventListener('change', (e) => cb.setLeagueYear(Number(e.target.value)));
  container.querySelectorAll('.lg-yr-chip').forEach((btn) =>
    btn.addEventListener('click', () => cb.setLeagueYear(Number(btn.dataset.yr)))
  );
  const injBtn = document.getElementById('btn-lg-inject-a');
  if (injBtn) injBtn.addEventListener('click', () => cb.injectCustomTeamA());

  container.querySelectorAll('.league-team-card, .lg-stand-row').forEach((el) =>
    el.addEventListener('click', () => cb.openTeamEditor(Number(el.dataset.tidx)))
  );

  const editPanel = document.getElementById('lg-roster-editor');
  if (editPanel) {
    const resetBtn = document.getElementById('btn-lg-edit-reset');
    if (resetBtn && cb.resetLeagueTeam) {
      resetBtn.addEventListener('click', () => cb.resetLeagueTeam(state.sim5v5.editingTeamIdx));
    }
    document.getElementById('btn-lg-edit-close').addEventListener('click', () => cb.openTeamEditor(null));
    document.getElementById('lg-edit-name').addEventListener('change', (e) => cb.renameLeagueTeam(state.sim5v5.editingTeamIdx, e.target.value));
    wireSlotInputs(
      editPanel,
      state,
      (_sc, idx, pid) => cb.setLeagueTeamSlot(state.sim5v5.editingTeamIdx, idx, pid),
      (_sc, idx, ver) => cb.setLeagueTeamSlotVer(state.sim5v5.editingTeamIdx, idx, ver)
    );
  }
}

/* ===================================================
   TOP-LEVEL DISPATCHER FOR SIMULATION LAB
   =================================================== */
export function renderSimulationLabView(container, state, cb) {
  const tab = state.sim5v5.subtab || 'matchup';
  document.querySelectorAll('#sim-subtabs .chip').forEach((b) =>
    b.classList.toggle('active', b.dataset.simtab === tab)
  );
  const rsSel = document.getElementById('sim-ruleset-select');
  if (rsSel) rsSel.value = state.sim5v5.ruleset || 'neutral';

  if (tab === 'duo') renderDuoMode(container, state, cb);
  else if (tab === 'bracket') renderBracketMode(container, state, cb);
  else if (tab === 'season') renderSeasonMode(container, state, cb);
  else renderMatchupMode(container, state, cb);
}
