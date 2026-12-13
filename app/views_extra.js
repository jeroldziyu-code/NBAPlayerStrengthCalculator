/* Modular UI Renderers for:
 *  - Overnight & Season-to-Date Movers & Shakers Drawer
 *  - Automated Head-to-Head Exact Formula Verdict Card
 *  - Franchise Mt. Rushmore (30 Teams), Greatest Draft Classes (1947-2026) & All-Decade Teams
 *  - All-Time 5-on-5 Salary-Cap Lineup Builder & 7-Game Playoff Series Simulator
 */

import {
  computeDecadeTeams,
  computeDraftClassRankings,
  computeFranchiseRankings,
  computeH2HVerdict,
} from './engine.js';
import {
  SIM_PRESETS,
  SLOTS_5V5,
  computeMatchupOdds,
  evaluateTeam5v5,
  isNaturalForSlot,
} from './sim5v5.js';
import { renderCourt5v5SVG, renderRadarSVG } from './charts.js';
import {
  DECADES_ZH,
  L,
  SIM_PRESETS_ZH,
  franchiseDisplayName,
  isZh,
  matchesPlayerQuery,
  playerDisplayName,
  playerShortName,
  t,
} from './i18n.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ===================================================
   1. OVERNIGHT & SEASON-TO-DATE MOVERS & SHAKERS
   =================================================== */
export function renderMoversDrawerHTML(rankHistory, byId, mode = 'latest') {
  const snaps = rankHistory?.snapshots || [];
  if (snaps.length < 2) {
    return `<div class="brand-meta">${L('Daily rank snapshots will populate automatically after live NBA syncs complete.', '每日实时同步完成后将自动生成排名涨跌快照。')}</div>`;
  }
  const latest = snaps[snaps.length - 1];
  const prevNight = snaps.length >= 3 ? snaps[snaps.length - 2] : snaps[0];
  const baseline = snaps[0];
  const compareSnap = mode === 'season' ? baseline : prevNight;
  const hasMultipleNights = snaps.length >= 3;

  const diffs = [];
  for (const pid of Object.keys(latest.players)) {
    const cur = latest.players[pid];
    const old = compareSnap.players[pid];
    const p = byId.get(pid);
    if (!p || !cur || !old) continue;
    const rankDelta = old[0] - cur[0];
    const psiDelta = cur[1] - old[1];
    if (Math.abs(psiDelta) < 0.01 && rankDelta === 0) continue;
    diffs.push({
      id: pid,
      n: playerDisplayName(p),
      curRank: cur[0],
      oldRank: old[0],
      rankDelta,
      curPsi: cur[1],
      psiDelta,
    });
  }

  const risers = diffs
    .filter((d) => d.psiDelta > 0 || d.rankDelta > 0)
    .sort((a, b) => b.psiDelta - a.psiDelta || b.rankDelta - a.rankDelta)
    .slice(0, 8);
  const fallers = diffs
    .filter((d) => d.psiDelta < 0 || d.rankDelta < 0)
    .sort((a, b) => a.psiDelta - b.psiDelta || a.rankDelta - b.rankDelta)
    .slice(0, 8);

  const rowHtml = (d, up) => `
    <div class="honor-line mover-row" data-pid="${esc(d.id)}" style="cursor:pointer;padding:4px 2px">
      <span>
        <strong class="num">#${d.curRank}</strong> ${esc(d.n)}
        <span class="brand-meta">(${L('was', '原')} #${d.oldRank})</span>
      </span>
      <span class="num ${up ? 'delta-up' : 'delta-dn'}" style="font-weight:700">
        ${d.psiDelta >= 0 ? '+' : ''}${d.psiDelta.toFixed(2)} PSI
        ${d.rankDelta !== 0 ? ` (${d.rankDelta > 0 ? '▲' + d.rankDelta : '▼' + Math.abs(d.rankDelta)})` : ''}
      </span>
    </div>`;

  return `
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px">
      <div class="games-col-title" style="margin:0">
        ${L('Movers & Shakers', '排名涨跌榜')}: ${esc(latest.label)} vs. ${esc(compareSnap.label)}
      </div>
      <div style="display:flex;gap:6px">
        <button class="chip chip-sm mover-mode-btn ${mode === 'latest' ? 'active' : ''}" data-mmode="latest">
          ${hasMultipleNights ? L('Last Game Night', '上一比赛日') : L('Latest Update', '最新更新')}
        </button>
        <button class="chip chip-sm mover-mode-btn ${mode === 'season' ? 'active' : ''}" data-mmode="season">
          ${L('2026–27 Season-to-Date', '2026–27 赛季迄今')}
        </button>
      </div>
    </div>
    <div class="movers-grid">
      <div>
        <div class="kpi-label" style="color:var(--green);margin-bottom:4px">${L('Top PSI Risers', '涨幅居前')}</div>
        ${risers.length ? risers.map((d) => rowHtml(d, true)).join('') : `<div class="brand-meta">${L('No risers in this window', '本周期无上涨球员')}</div>`}
      </div>
      <div>
        <div class="kpi-label" style="color:var(--red);margin-bottom:4px">${L('Top PSI Fallers', '跌幅居前')}</div>
        ${fallers.length ? fallers.map((d) => rowHtml(d, false)).join('') : `<div class="brand-meta">${L('No fallers in this window', '本周期无下跌球员')}</div>`}
      </div>
    </div>
    <div class="games-meta-foot">
      <span>${L('Snapshots archived', '已归档快照')}: <strong class="num">${snaps.length}</strong> · ${L('Click any player to open their Dossier', '点击任意球员打开档案')}</span>
      <span>${hasMultipleNights ? L('Comparing consecutive daily game-night snapshots', '正在对比连续比赛日快照') : L('Day-1 baseline active — overnight day-over-day diffs log automatically after each new game night', '首日基准已就绪 — 每次新比赛日结束后自动记录隔夜涨跌')}</span>
    </div>
  `;
}

/* ===================================================
   2. AUTOMATED HEAD-TO-HEAD "WHY THEY WIN" VERDICT
   =================================================== */
export function renderH2HVerdictHTML(pA, pB, w, benchmarks) {
  const v = computeH2HVerdict(pA, pB, w, benchmarks);
  const maxAbs = Math.max(2.0, ...v.parts.map((pt) => Math.abs(pt.val)));
  const sA = playerShortName(pA);
  const sB = playerShortName(pB);

  const barsHtml = v.parts
    .map((pt) => {
      const pct = Math.min(48, (Math.abs(pt.val) / maxAbs) * 48);
      const isA = pt.val >= 0;
      const left = isA ? 50 - pct : 50;
      const color = Math.abs(pt.val) < 0.02 ? '#94A3B8' : isA ? 'var(--accent)' : 'var(--amber)';
      const ownerTag = Math.abs(pt.val) < 0.02 ? L('Even', '持平') : isA ? `${sA} +${pt.val.toFixed(2)}` : `${sB} +${Math.abs(pt.val).toFixed(2)}`;
      return `
        <div class="vbar-item">
          <div class="vbar-head">
            <span style="color:var(--text-muted);font-weight:600">${pt.label}</span>
            <strong class="num" style="color:${color}">${esc(ownerTag)}</strong>
          </div>
          <div class="vbar-track">
            <div class="vbar-center"></div>
            <div class="vbar-fill" style="left:${left.toFixed(1)}%;width:${pct.toFixed(1)}%;background:${color}"></div>
          </div>
        </div>`;
    })
    .join('');

  return `
    <div class="verdict-card ${v.aWins ? '' : 'verdict-b'}">
      <div class="section-head" style="margin-bottom:4px">
        <h3>${L('Automated Formula Verdict', '公式自动裁决')} — ${esc(v.headline)}</h3>
        <span class="brand-meta">${L('Exact Additive Breakdown', '精确加权分差拆解')} (${esc(sA)} − ${esc(sB)} = ${v.totalDiff >= 0 ? '+' : ''}${v.totalDiff.toFixed(2)})</span>
      </div>
      <p class="verdict-summary">${esc(v.summary)}</p>
      <div class="verdict-bars">${barsHtml}</div>
    </div>
  `;
}

/* ===================================================
   3. FRANCHISES, DRAFT CLASSES & ALL-DECADE TEAMS
   =================================================== */
export function renderFranchisesView(container, state, cb) {
  const sub = state.franchiseSubtab || 'franchise';
  document.querySelectorAll('#fr-subtabs .chip').forEach((c) => c.classList.toggle('active', c.dataset.sub === sub));

  if (sub === 'franchise') {
    const franchises = state.db.meta.franchises || [];
    const selId = state.selectedFranchise || 'LAL';
    const frInfo = franchises.find((f) => f.id === selId) || franchises[0];
    const frName = franchiseDisplayName(frInfo);
    const { entries, starting5 } = computeFranchiseRankings(
      state.players,
      state.weights,
      state.benchmarks,
      frInfo.id,
      state.db.meta,
      state.includeLive,
      Boolean(state.db?.meta?.live?.has_live_playoffs)
    );
    const rushmore = entries.slice(0, 4);
    const s5Ids = starting5.map((x) => x.player?.id).filter(Boolean);
    const usedFr = new Set(s5Ids);
    const frBench = entries.filter((e) => !usedFr.has(e.id)).slice(0, 3).map((e) => e.id);
    const s8Ids = [...s5Ids, ...frBench];

    container.innerHTML = `
      <div class="toolbar">
        <label class="kpi-label" for="sel-franchise">${L('Select NBA Franchise:', '选择 NBA 球队:')}</label>
        <select id="sel-franchise" class="select" style="min-width:260px">
          ${franchises
            .map((f) => `<option value="${f.id}" ${f.id === frInfo.id ? 'selected' : ''}>${f.id} — ${esc(franchiseDisplayName(f))} (${esc(f.lineage)})</option>`)
            .join('')}
        </select>
        <span class="brand-meta">${L(`Evaluated strictly on seasons & honors earned in <strong>${esc(frName)}</strong> uniform (${entries.length} players)`, `仅计入效力 <strong>${esc(frName)}</strong> 期间的赛季与荣誉（共 ${entries.length} 名球员）`)}</span>
        <div style="margin-left:auto;display:flex;gap:6px">
          <button id="btn-fr-send-a" class="btn btn-sm btn-primary">${L('Send All-Time 5 → 5v5 Team A', '导入队史一阵 → 5v5 队 A')}</button>
          <button id="btn-fr-send-b" class="btn btn-sm">${L('Send → 5v5 Team B', '导入 → 5v5 队 B')}</button>
        </div>
      </div>

      <div class="section-head">
        <h3>${esc(frName)} ${L('Mt. Rushmore (Top 4 Franchise Legends)', '队史总统山（队史四大传奇）')}</h3>
        <span class="brand-meta">${L('Lineage', '队史沿革')}: ${esc(frInfo.lineage)}</span>
      </div>
      <div class="rushmore-grid">
        ${rushmore
          .map(
            (e, idx) => `
          <div class="rushmore-card" data-pid="${esc(e.id)}">
            <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px">
              <span class="kpi-label" style="color:var(--accent)">#${idx + 1} ${L('Franchise', '队史')}</span>
              <span class="psi-pill num">${e.fPsi.toFixed(2)}</span>
            </div>
            <div style="font-size:15px;font-weight:800">${esc(playerDisplayName(e.n))}</div>
            <div class="brand-meta" style="margin:3px 0 8px">${e.fr}–${String(e.to).slice(-2)} (${e.sn}${L('y w/', '季 · ')} ${frInfo.id}) · ${esc(e.pos)}</div>
            <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-muted)">
              <span class="num">${e.ppg.toFixed(1)} / ${e.rpg.toFixed(1)} / ${e.apg.toFixed(1)}</span>
              <span class="num"><strong>${e.rings}</strong>${L('R', '冠')} · <strong>${e.fmvp}</strong>FMVP · <strong>${e.mvp}</strong>MVP</span>
            </div>
          </div>`
          )
          .join('')}
      </div>

      <div class="panel-card" style="margin-bottom:16px">
        <div class="section-head">
          <h3>${esc(frName)} ${L('Optimal All-Time Starting 5', '队史最佳首发五虎')}</h3>
          <span class="brand-meta">${L('Positional best PG / SG / SF / PF / C', '五位置最优配置 PG / SG / SF / PF / C')}</span>
        </div>
        <div class="starting5-strip">
          ${starting5
            .map(
              (x) => `
            <div class="s5-slot" data-pid="${esc(x.player?.id || '')}">
              <div class="s5-pos">${x.slot}</div>
              <div style="font-weight:700;font-size:13px;margin:2px 0">${esc(x.player ? playerDisplayName(x.player) : '—')}</div>
              <div class="brand-meta">${L('Career PSI', '生涯 PSI')} ${x.player ? x.player._psi.toFixed(1) : '—'}</div>
            </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="table-wrap">
        <table class="rank-table">
          <thead>
            <tr>
              <th>${L('Fr. Rk', '队史')}</th><th>${L('Player', '球员')}</th><th>${L(`Years w/ ${frInfo.id}`, `效力 ${frInfo.id} 年份`)}</th>
              <th class="r">${L('Franchise PSI', '队史 PSI')}</th><th class="r">${L('Ability', '实力')}</th><th class="r">${L('Honors', '荣誉')}</th>
              <th class="r">${L('Rings', '冠军')}</th><th class="r">FMVP</th><th class="r">MVP</th>
              <th class="r">${L('PPG / RPG / APG', '得分 / 篮板 / 助攻')}</th>
            </tr>
          </thead>
          <tbody>
            ${entries
              .slice(0, 25)
              .map(
                (e, i) => `
              <tr data-pid="${esc(e.id)}">
                <td class="num"><strong>#${i + 1}</strong></td>
                <td><div class="player-cell"><span>${esc(playerDisplayName(e.n))}</span><span class="tag tag-pos">${esc(e.pos)}</span></div></td>
                <td class="num" style="color:var(--text-muted)">${e.fr}–${String(e.to).slice(-2)} (${e.sn}${L('y', '季')})</td>
                <td class="r num"><span class="psi-pill">${e.fPsi.toFixed(2)}</span></td>
                <td class="r num">${e.abIdx.toFixed(1)}</td>
                <td class="r num">${e.hnIdx.toFixed(1)}</td>
                <td class="r num">${e.rings || '–'}</td>
                <td class="r num">${e.fmvp || '–'}</td>
                <td class="r num">${e.mvp || '–'}</td>
                <td class="r num" style="color:var(--text-muted)">${e.ppg.toFixed(1)} / ${e.rpg.toFixed(1)} / ${e.apg.toFixed(1)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    document.getElementById('sel-franchise').addEventListener('change', (e) => {
      state.selectedFranchise = e.target.value;
      renderFranchisesView(container, state, cb);
    });
    document.getElementById('btn-fr-send-a').addEventListener('click', () => cb.sendToSim('A', L(`All-Time ${frName}`, `${frName}队史 8 人`), s8Ids));
    document.getElementById('btn-fr-send-b').addEventListener('click', () => cb.sendToSim('B', L(`All-Time ${frName}`, `${frName}队史 8 人`), s8Ids));
    container.querySelectorAll('[data-pid]').forEach((el) =>
      el.addEventListener('click', () => el.dataset.pid && cb.openDossier(el.dataset.pid))
    );
    return;
  }

  if (sub === 'drafts') {
    const classes = computeDraftClassRankings(state.ranked);
    const selYear = state.selectedDraftYear || classes[0]?.year || 1984;
    const activeClass = classes.find((c) => c.year === selYear) || classes[0];
    const s5Ids = activeClass.starting5.map((x) => x.player?.id).filter(Boolean);
    const usedDr = new Set(s5Ids);
    const drBench = activeClass.players.filter((p) => !usedDr.has(p.id)).slice(0, 3).map((p) => p.id);
    const s8DrIds = [...s5Ids, ...drBench];

    container.innerHTML = `
      <div class="compare-grid" style="grid-template-columns:1.15fr 0.85fr;align-items:start">
        <div class="table-wrap">
          <table class="rank-table">
            <thead>
              <tr>
                <th>${L('Rk', '排名')}</th><th>${L('Draft', '届次')}</th><th class="r">${L('Class Score', '届次总分')}</th>
                <th>${L('Top 3 Legends', '前三领军人物')}</th><th class="r">${L('Rings', '总冠军')}</th><th class="r">MVPs</th>
                <th>${L('Best Steal (#15+)', '最佳捡漏（15顺位后）')}</th>
              </tr>
            </thead>
            <tbody>
              ${classes
                .slice(0, 40)
                .map(
                  (c, idx) => `
                <tr class="draft-row ${c.year === activeClass.year ? 'selected-row' : ''}" data-dy="${c.year}">
                  <td class="num"><strong>#${idx + 1}</strong></td>
                  <td class="num"><strong>${c.year}</strong></td>
                  <td class="r num"><span class="psi-pill">${c.classScore.toFixed(1)}</span></td>
                  <td style="white-space:normal;max-width:250px;font-size:12.5px">${c.top5.slice(0, 3).map((p) => esc(playerDisplayName(p))).join('、')}</td>
                  <td class="r num">${c.rings}</td>
                  <td class="r num">${c.mvps || '–'}</td>
                  <td style="font-size:12px;color:var(--text-muted)">${c.steal ? `#${c.steal.dp} ${esc(playerDisplayName(c.steal))}` : '–'}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>

        <div class="panel-card sticky-preview">
          <div class="section-head">
            <h3>${activeClass.year} ${L('NBA Draft Class', '届 NBA 选秀')}</h3>
            <span class="psi-pill num">${activeClass.classScore.toFixed(1)} ${L('pts', '分')}</span>
          </div>
          <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:10px">
            <strong>${activeClass.count}</strong> ${L('drafted players', '名中选球员')} · <strong>${activeClass.allStars}</strong> ${L('All-Stars', '位全明星')} · <strong>${activeClass.rings}</strong> ${L('Rings', '冠')} · <strong>${activeClass.mvps}</strong> MVP
          </div>
          <div style="display:flex;gap:6px;margin-bottom:12px">
            <button id="btn-dr-send-a" class="btn btn-sm btn-primary">${L(`Send ${activeClass.year} Starting 5 → Team A`, `导入 ${activeClass.year} 届五虎 → 队 A`)}</button>
            <button id="btn-dr-send-b" class="btn btn-sm">${L('Send → Team B', '导入 → 队 B')}</button>
          </div>
          <div style="max-height:460px;overflow-y:auto">
            <table class="season-mini-table">
              <thead><tr><th>${L('Pick', '顺位')}</th><th>${L('Player', '球员')}</th><th class="r">${L('All-Time', '历史排名')}</th><th class="r">PSI</th><th class="r">${L('Rings', '冠军')}</th></tr></thead>
              <tbody>
                ${activeClass.players
                  .slice(0, 25)
                  .map(
                    (p) => `
                  <tr style="cursor:pointer" data-pid="${esc(p.id)}">
                    <td class="num">#${p.dp}</td>
                    <td><strong>${esc(playerDisplayName(p))}</strong> <span class="tag tag-pos">${esc(p.pos)}</span></td>
                    <td class="r num">#${p._rank}</td>
                    <td class="r num"><strong>${p._psi.toFixed(2)}</strong></td>
                    <td class="r num">${p._rings || '–'}</td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('.draft-row').forEach((tr) =>
      tr.addEventListener('click', () => {
        state.selectedDraftYear = Number(tr.dataset.dy);
        renderFranchisesView(container, state, cb);
      })
    );
    document.getElementById('btn-dr-send-a').addEventListener('click', () => cb.sendToSim('A', L(`${activeClass.year} Draft Class`, `${activeClass.year} 届选秀 8 人`), s8DrIds));
    document.getElementById('btn-dr-send-b').addEventListener('click', () => cb.sendToSim('B', L(`${activeClass.year} Draft Class`, `${activeClass.year} 届选秀 8 人`), s8DrIds));
    container.querySelectorAll('[data-pid]').forEach((el) =>
      el.addEventListener('click', () => cb.openDossier(el.dataset.pid))
    );
    return;
  }

  // Subtab 3: All-Decade Starting 5s
  const decades = computeDecadeTeams(state.ranked);
  container.innerHTML = `
    <div class="decades-grid">
      ${decades
        .map((dec) => {
          const ids = dec.starting5.map((x) => x.player?.id).filter(Boolean).join(',');
          const dLabel = isZh() && DECADES_ZH[dec.id] ? DECADES_ZH[dec.id] : dec.label;
          return `
            <div class="panel-card">
              <div class="section-head">
                <h3>${esc(dLabel)}</h3>
                <span class="psi-pill num">${dec.totalPsi.toFixed(1)} PSI</span>
              </div>
              <table class="season-mini-table" style="margin-bottom:10px">
                <tbody>
                  ${dec.starting5
                    .map(
                      (x) => `
                    <tr style="cursor:pointer" data-pid="${esc(x.player?.id || '')}">
                      <td class="num" style="color:var(--accent);font-weight:800;width:36px">${x.slot}</td>
                      <td><strong>${esc(x.player ? playerDisplayName(x.player) : '—')}</strong></td>
                      <td class="r num">${x.player ? '#' + x.player._rank : ''}</td>
                      <td class="r num"><strong>${x.player ? x.player._psi.toFixed(1) : '—'}</strong></td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
              <div style="display:flex;gap:6px">
                <button class="btn btn-sm btn-primary dec-send" data-side="A" data-lbl="${esc(dLabel)}" data-ids="${ids}">${L('Send → Team A', '导入 → 队 A')}</button>
                <button class="btn btn-sm dec-send" data-side="B" data-lbl="${esc(dLabel)}" data-ids="${ids}">${L('Send → Team B', '导入 → 队 B')}</button>
              </div>
            </div>`;
        })
        .join('')}
    </div>
  `;
  container.querySelectorAll('.dec-send').forEach((btn) =>
    btn.addEventListener('click', () => cb.sendToSim(btn.dataset.side, btn.dataset.lbl, btn.dataset.ids.split(',').filter(Boolean)))
  );
  container.querySelectorAll('[data-pid]').forEach((el) =>
    el.addEventListener('click', () => el.dataset.pid && cb.openDossier(el.dataset.pid))
  );
}

/* ===================================================
   4. 5V5 SALARY-CAP LINEUP BUILDER & SERIES SIMULATOR
   =================================================== */
export function renderSim5v5View(container, state, cb) {
  const sim = state.sim5v5;
  const presetsEl = document.getElementById('sim-presets');
  presetsEl.innerHTML = SIM_PRESETS.map((pr) => {
    const pName = isZh() && SIM_PRESETS_ZH[pr.id] ? SIM_PRESETS_ZH[pr.id].name : pr.name;
    return `<button class="chip ${sim.activePreset === pr.id ? 'active' : ''}" data-sp="${pr.id}">${esc(pName)}</button>`;
  }).join('');
  presetsEl.querySelectorAll('.chip').forEach((btn) =>
    btn.addEventListener('click', () => cb.loadPreset(btn.dataset.sp))
  );

  const capSel = document.getElementById('sim-cap-select');
  if (capSel) capSel.value = String(sim.cap);

  const dispTeamName = (side) => {
    const raw = side === 'A' ? sim.teamAName : sim.teamBName;
    if (isZh() && sim.activePreset && SIM_PRESETS_ZH[sim.activePreset]) {
      const pr = SIM_PRESETS.find((x) => x.id === sim.activePreset);
      if (pr && raw === (side === 'A' ? pr.teamAName : pr.teamBName)) {
        return side === 'A' ? SIM_PRESETS_ZH[sim.activePreset].teamAName : SIM_PRESETS_ZH[sim.activePreset].teamBName;
      }
    }
    return raw;
  };
  const nameA = dispTeamName('A');
  const nameB = dispTeamName('B');

  const playersA = sim.teamA.map((id) => state.byId.get(id) || null);
  const playersB = sim.teamB.map((id) => state.byId.get(id) || null);
  const evalA = evaluateTeam5v5(playersA, sim.cap);
  const evalB = evaluateTeam5v5(playersB, sim.cap);
  const bothComplete = evalA.complete && evalB.complete;
  const odds = bothComplete ? computeMatchupOdds(evalA, evalB) : null;

  const renderTeamCard = (side, teamName, players, ev) => {
    const isB = side === 'B';
    const capPct = sim.cap > 0 ? Math.min(100, (ev.totalPsi / sim.cap) * 100) : Math.min(100, (ev.totalPsi / 450) * 100);
    const capText = sim.cap > 0
      ? `${ev.totalPsi.toFixed(1)} / ${sim.cap} PSI ${L('Cap', '帽')} ${ev.overCap ? L('· OVER CAP!', '· 超帽！') : `(${L(`${(sim.cap - ev.totalPsi).toFixed(1)} left`, `余 ${(sim.cap - ev.totalPsi).toFixed(1)}`)})`}`
      : `${L('Total PSI', '总 PSI')}: ${ev.totalPsi.toFixed(1)} (${L('Avg', '均值')} ${ev.avgPsi.toFixed(1)})`;

    return `
      <div class="team-card ${isB ? 'team-b' : ''}">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">
          <input class="input sim-team-name" data-side="${side}" value="${esc(teamName)}" style="font-weight:700;flex:1;height:30px" />
          <button class="btn btn-sm sim-auto-one" data-side="${side}">${L('Auto-Fill', '自动补全')}</button>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:12px;color:${ev.overCap ? 'var(--red)' : 'var(--text-muted)'};font-weight:${ev.overCap ? 700 : 500}">
          <span class="num">${capText}</span>
          <span class="num">${L('Power', '战力')}: <strong>${ev.powerRating.toFixed(1)}</strong> · ${L('Fit', '兼容')} ${ev.fitScore >= 0 ? '+' : ''}${ev.fitScore.toFixed(1)}</span>
        </div>
        <div class="cap-meter ${ev.overCap ? 'over' : ''}"><span style="width:${capPct.toFixed(1)}%"></span></div>

        <div>
          ${SLOTS_5V5.map((slot, idx) => {
            const p = players[idx];
            const badPos = p && !isNaturalForSlot(p.pos, slot, p);
            return `
              <div class="slot-row">
                <span class="slot-badge">${slot}</span>
                <div class="autocomplete-wrap">
                  <input class="input sim-slot-input" data-side="${side}" data-idx="${idx}" value="${esc(p ? playerDisplayName(p) : '')}" placeholder="${L(`Search ${slot}…`, `搜索 ${slot} 球员…`)}" style="width:100%;height:30px;font-size:12.5px" />
                  <div class="autocomplete-list sim-slot-list" data-side="${side}" data-idx="${idx}"></div>
                </div>
                <div style="display:flex;align-items:center;gap:5px">
                  ${badPos ? `<span class="tag" style="background:var(--amber-soft);color:var(--amber)" title="${L('Out of natural position (-1.4 fit)', '非自然位置错位 (-1.4 兼容性)')}">${L('OOP', '错位')}</span>` : ''}
                  <span class="psi-pill num" style="min-width:46px;font-size:12px">${p ? p._psi.toFixed(1) : '—'}</span>
                </div>
              </div>`;
          }).join('')}
        </div>

        <div style="margin-top:8px;font-size:11.5px;color:var(--text-subtle);display:flex;flex-wrap:wrap;gap:6px">
          ${ev.fitNotes.map((n) => `<span class="tag tag-pos">${esc(n)}</span>`).join('')}
        </div>
      </div>`;
  };

  const courtSvg = renderCourt5v5SVG(nameA, playersA, nameB, playersB, playerDisplayName);
  const courtCardHtml = `
    <div class="panel-card" style="margin-bottom:16px">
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
      <div class="panel-card" style="margin-bottom:16px">
        <div class="section-head">
          <h3>${L('Best-of-7 Series Win Probability (Exact Model)', '七场四胜制系列赛理论胜率（精确动态规划）')}</h3>
          <span class="brand-meta">${L('Neutral Game Win %', '中立场地单场胜率')}: ${esc(nameA)} ${(odds.pNeutralA * 100).toFixed(1)}% vs. ${esc(nameB)} ${((1 - odds.pNeutralA) * 100).toFixed(1)}%</span>
        </div>
        ${(evalA.overCap || evalB.overCap) ? `<div style="font-size:12.5px;color:var(--red);font-weight:600;margin-bottom:6px">${L(`Note: One or both rosters currently exceed the ${sim.cap} PSI Salary Cap. Trim a star or raise the cap for a legal budget matchup.`, `提示：当前有一方或双方总 PSI 超过 ${sim.cap} 工资帽，请调整球星或提高帽限。`)}</div>` : ''}
        <div class="prob-bar-wrap">
          <div class="prob-bar-a" style="width:${Math.max(12, Math.min(88, pA)).toFixed(1)}%">${esc(nameA)} · ${pA.toFixed(1)}%</div>
          <div class="prob-bar-b" style="width:${Math.max(12, Math.min(88, pB)).toFixed(1)}%">${pB.toFixed(1)}% · ${esc(nameB)}</div>
        </div>
        <div class="compare-grid" style="margin-bottom:0;align-items:center">
          <div>
            <table class="h2h-table">
              <thead>
                <tr><th>${L('Team Metric', '球队指标')}</th><th class="r" style="color:var(--accent)">${esc(nameA)}</th><th class="r" style="color:var(--amber)">${esc(nameB)}</th></tr>
              </thead>
              <tbody>
                ${cmpRow(L('Composite Power Rating', '综合战力评分'), evalA.powerRating.toFixed(1), evalB.powerRating.toFixed(1), evalA.powerRating, evalB.powerRating)}
                ${cmpRow(L('Total 5-Man PSI', '五人 PSI 总和'), evalA.totalPsi.toFixed(1), evalB.totalPsi.toFixed(1), evalA.totalPsi, evalB.totalPsi)}
                ${cmpRow(L('Roster Fit & Synergy', '阵容兼容性与化学反应'), (evalA.fitScore >= 0 ? '+' : '') + evalA.fitScore.toFixed(1), (evalB.fitScore >= 0 ? '+' : '') + evalB.fitScore.toFixed(1), evalA.fitScore, evalB.fitScore)}
                ${cmpRow(L('Avg Playoff Elevation', '场均季后赛跃升值'), (evalA.poElevAvg >= 0 ? '+' : '') + evalA.poElevAvg.toFixed(2), (evalB.poElevAvg >= 0 ? '+' : '') + evalB.poElevAvg.toFixed(2), evalA.poElevAvg, evalB.poElevAvg)}
                ${cmpRow(L('Combined Rings / FMVPs', '合计总冠军 / FMVP'), `${evalA.totalRings} / ${evalA.totalFmvps}`, `${evalB.totalRings} / ${evalB.totalFmvps}`, evalA.totalRings, evalB.totalRings)}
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
    const winColor = s.winnerSide === 'A' ? 'var(--accent)' : 'var(--amber)';
    simResultHtml += `
      <div class="panel-card" style="margin-bottom:16px">
        <div class="section-head">
          <h3 style="color:${winColor}">${L(`Series Result: ${esc(winName)} Wins ${Math.max(s.wA, s.wB)}–${Math.min(s.wA, s.wB)}`, `系列赛结果：${esc(winName)} 以 ${Math.max(s.wA, s.wB)}–${Math.min(s.wA, s.wB)} 胜出`)}</h3>
          <span class="psi-pill" style="background:${s.winnerSide === 'A' ? 'var(--accent-soft)' : 'var(--amber-soft)'};color:${winColor}">
            ${L('Series MVP', '系列赛 MVP')}: ${esc(playerDisplayName(s.mvp.player))} (${s.mvp.ppg} / ${s.mvp.rpg} / ${s.mvp.apg})
          </span>
        </div>
        <div class="series-games-grid">
          ${s.games
            .map((g) => {
              const bWin = g.winner === 'B';
              return `
                <div class="game-box-card ${bWin ? 'win-b' : ''}">
                  <div style="display:flex;justify-content:space-between;font-weight:700;margin-bottom:4px">
                    <span>${L(`Game ${g.game}`, `第 ${g.game} 场`)} ${g.ot ? L('(OT)', '(加时)') : ''} · @ ${g.home === 'A' ? esc(nameA.slice(0, 12)) : esc(nameB.slice(0, 12))}</span>
                    <span class="num">${g.seriesAfter}</span>
                  </div>
                  <div class="num" style="font-size:14px;font-weight:800;margin-bottom:4px">
                    <span style="color:${!bWin ? 'var(--accent)' : 'var(--text-muted)'}">${g.scoreA}</span>
                    –
                    <span style="color:${bWin ? 'var(--amber)' : 'var(--text-muted)'}">${g.scoreB}</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--text-subtle)">
                    ${L('Star', '单场最佳')}: <strong>${esc(playerDisplayName(g.gameMvp.name))}</strong> (${g.gameMvp.pts}${L('p', '分')} / ${g.gameMvp.reb}${L('r', '板')} / ${g.gameMvp.ast}${L('a', '助')})
                  </div>
                </div>`;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  if (sim.lastMC && bothComplete) {
    const mc = sim.lastMC;
    simResultHtml += `
      <div class="panel-card">
        <div class="section-head">
          <h3>${L(`${mc.nTrials.toLocaleString()}-Series Monte Carlo Simulation`, `${mc.nTrials.toLocaleString()} 轮系列赛蒙特卡洛模拟`)}</h3>
          <span class="brand-meta">${L('Avg Series Length', '平均场次')}: ${mc.avgGames.toFixed(2)} ${L('games', '场')}</span>
        </div>
        <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:13.5px;margin-bottom:8px">
          <span><strong style="color:var(--accent)">${esc(nameA)}:</strong> <span class="num">${mc.winPctA.toFixed(1)}%</span></span>
          <span><strong style="color:var(--amber)">${esc(nameB)}:</strong> <span class="num">${mc.winPctB.toFixed(1)}%</span></span>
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

  container.innerHTML = `
    <div class="sim-rosters-grid">
      ${renderTeamCard('A', nameA, playersA, evalA)}
      ${renderTeamCard('B', nameB, playersB, evalB)}
    </div>
    ${courtCardHtml}
    ${analyticsHtml}
    ${simResultHtml}
  `;

  // Wire team name edits, slot autocompletes, and per-team Auto-Fill
  container.querySelectorAll('.sim-team-name').forEach((inp) =>
    inp.addEventListener('change', () => {
      if (inp.dataset.side === 'A') sim.teamAName = inp.value || L('Team Blue', '蓝队');
      else sim.teamBName = inp.value || L('Team Red', '红队');
      renderSim5v5View(container, state, cb);
    })
  );
  container.querySelectorAll('.sim-auto-one').forEach((btn) =>
    btn.addEventListener('click', () => cb.autoFillOne(btn.dataset.side))
  );
  container.querySelectorAll('.sim-slot-input').forEach((inp) => {
    const side = inp.dataset.side;
    const idx = Number(inp.dataset.idx);
    const listEl = container.querySelector(`.sim-slot-list[data-side="${side}"][data-idx="${idx}"]`);
    const slot = SLOTS_5V5[idx];
    const showList = () => {
      const q = inp.value.trim().toLowerCase();
      const taken = new Set([...sim.teamA, ...sim.teamB].filter(Boolean));
      const pool = q
        ? state.ranked.filter((p) => matchesPlayerQuery(p, q))
        : state.ranked.filter((p) => isNaturalForSlot(p.pos, slot) && !taken.has(p.id));
      listEl.innerHTML = pool
        .slice(0, 12)
        .map(
          (p) => `
          <div class="autocomplete-item" data-pid="${esc(p.id)}">
            <span><strong>#${p._rank}</strong> ${esc(playerDisplayName(p))} <span class="tag tag-pos">${esc(p.pos)}</span></span>
            <span class="num" style="color:var(--accent);font-weight:700">${p._psi.toFixed(1)}</span>
          </div>`
        )
        .join('');
      listEl.classList.add('open');
      listEl.querySelectorAll('.autocomplete-item').forEach((it) =>
        it.addEventListener('mousedown', (e) => {
          e.preventDefault();
          listEl.classList.remove('open');
          cb.setSlot(side, idx, it.dataset.pid);
        })
      );
    };
    inp.addEventListener('focus', () => { inp.select(); showList(); });
    inp.addEventListener('input', showList);
    inp.addEventListener('blur', () => setTimeout(() => listEl.classList.remove('open'), 130));
  });
}
