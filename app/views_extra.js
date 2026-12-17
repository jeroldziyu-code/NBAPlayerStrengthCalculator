/* Modular UI Renderers for:
 *  - Overnight & Season-to-Date Movers & Shakers Drawer
 *  - Automated Head-to-Head Exact Formula Verdict Card
 *  - Franchise Mt. Rushmore (30 Teams), Greatest Draft Classes (1947-2026) & All-Decade Teams
 */

import {
  computeDecadeTeams,
  computeDraftClassRankings,
  computeFranchiseRankings,
  computeH2HVerdict,
} from './engine.js';
import { renderAvatarHtml } from './headshots.js';
import { renderFranchiseLineageLogosHtml, renderTeamLogoHtml } from './teamLogos.js';
import { bindHoloCards, getPlayerCardTier } from './gameFx.js';
import { playSfx } from './gameAudio.js';
import {
  DECADES_ZH,
  L,
  franchiseDisplayName,
  isZh,
  playerDisplayName,
  playerShortName,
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
export function computeMoversDiffs(rankHistory, byId, mode = 'latest', includeHistorical = false) {
  const snaps = rankHistory?.snapshots || [];
  if (snaps.length < 2) return null;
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
    const isActiveLive = Boolean(p._hasLive || p.act === 1);
    if (!includeHistorical && !isActiveLive) continue;
    const rankDelta = old[0] - cur[0];
    const psiDelta = cur[1] - old[1];
    if (Math.abs(psiDelta) < 0.01 && rankDelta === 0) continue;
    diffs.push({
      id: pid,
      n: playerDisplayName(p),
      active: isActiveLive,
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

  return { snaps, latest, compareSnap, hasMultipleNights, risers, fallers };
}

export function renderMoversDrawerHTML(rankHistory, byId, mode = 'latest', includeHistorical = false) {
  const res = computeMoversDiffs(rankHistory, byId, mode, includeHistorical);
  if (!res) {
    return `<div class="brand-meta">${L('Daily rank snapshots will populate automatically after live NBA syncs complete.', '每日实时同步完成后将自动生成排名涨跌快照。')}</div>`;
  }
  const { snaps, latest, compareSnap, hasMultipleNights, risers, fallers } = res;

  const rowHtml = (d, up) => `
    <div class="honor-line mover-row" data-pid="${esc(d.id)}" style="cursor:pointer;padding:4px 2px">
      <span style="display:inline-flex;align-items:center;gap:6px">
        ${renderAvatarHtml(d.id, { size: 'xs', byId })}
        <strong class="num">#${d.curRank}</strong> ${esc(d.n)}
        ${!d.active ? `<span class="tag tag-pre" style="margin-left:3px">${L('RET', '退役')}</span>` : ''}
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
        ${L('Active Movers & Shakers', '现役球星涨跌榜')}: ${esc(latest.label)} vs. ${esc(compareSnap.label)}
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="chip chip-sm mover-mode-btn ${mode === 'latest' ? 'active' : ''}" data-mmode="latest" type="button">
          ${hasMultipleNights ? L('Last Game Night', '上一比赛日') : L('Latest Update', '最新更新')}
        </button>
        <button class="chip chip-sm mover-mode-btn ${mode === 'season' ? 'active' : ''}" data-mmode="season" type="button">
          ${L('2026–27 Season-to-Date', '2026–27 赛季迄今')}
        </button>
        <button id="btn-mover-hist-toggle" class="chip chip-sm ${includeHistorical ? 'active' : ''}" type="button" title="${L('Include retired legends shifted indirectly by global Top-5 anchor movement', '同时显示受全球 Top-5 标尺微调影响而间接变动的退役名宿')}">
          ${includeHistorical ? L('All Players (Incl. Anchor Shifts)', '全部球员（含历史基准微调）') : L('+ Historical Anchor Shifts', '+ 含历史基准微调')}
        </button>
      </div>
    </div>
    <div class="movers-grid">
      <div>
        <div class="kpi-label" style="color:var(--green);margin-bottom:4px">${L('Top PSI Risers', '涨幅居前')}</div>
        ${risers.length ? risers.map((d) => rowHtml(d, true)).join('') : `<div class="brand-meta">${L('No active risers in this window', '本周期无现役上涨球员')}</div>`}
      </div>
      <div>
        <div class="kpi-label" style="color:var(--red);margin-bottom:4px">${L('Top PSI Fallers', '跌幅居前')}</div>
        ${fallers.length ? fallers.map((d) => rowHtml(d, false)).join('') : `<div class="brand-meta">${L('No active fallers in this window', '本周期无现役下跌球员')}</div>`}
      </div>
    </div>
    <div class="games-meta-foot">
      <span>${L('Snapshots archived', '已归档快照')}: <strong class="num">${snaps.length}</strong> · ${L('Click any player to open their Dossier', '点击任意球员打开档案')}</span>
      <span>${hasMultipleNights ? L('Comparing consecutive daily game-night snapshots (active 2026–27 players)', '正在对比连续比赛日快照（默认仅展示现役球员）') : L('Day-1 baseline active — overnight day-over-day diffs log automatically after each new game night', '首日基准已就绪 — 每次新比赛日结束后自动记录隔夜涨跌')}</span>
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
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="brand-meta">${L('Exact Additive Breakdown', '精确加权分差拆解')} (${esc(sA)} − ${esc(sB)} = ${v.totalDiff >= 0 ? '+' : ''}${v.totalDiff.toFixed(2)})</span>
          <button id="btn-h2h-share" class="btn btn-sm btn-primary" type="button" title="${L('Generate 1080×1350 WeChat Moments Comparison Poster', '生成 1080×1350 微信朋友圈对比海报')}">${L('Share Card', '生成对比海报')}</button>
          <button id="btn-h2h-link" class="btn btn-sm" type="button" title="${L('Copy direct deep-link URL to this Head-to-Head comparison', '复制直达本组球星对比的分享链接')}">${L('Copy Link', '复制链接')}</button>
        </div>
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

    const eastFr = franchises.filter((f) => f.conference === 'E');
    const westFr = franchises.filter((f) => f.conference !== 'E');

    container.innerHTML = `
      <div class="franchise-pill-board">
        <div class="fr-conf-row">
          <span class="fr-conf-label is-east">${L('EAST', '东部')}</span>
          <div class="fr-pill-grid">
            ${eastFr
              .map((f) => `<button type="button" class="fr-pill is-east ${f.id === frInfo.id ? 'active' : ''}" data-frid="${f.id}" title="${esc(franchiseDisplayName(f))} (${esc(f.lineage)})">${renderTeamLogoHtml(f.id, { size: 'xs' })}<span>${f.id}</span></button>`)
              .join('')}
          </div>
        </div>
        <div class="fr-conf-row">
          <span class="fr-conf-label is-west">${L('WEST', '西部')}</span>
          <div class="fr-pill-grid">
            ${westFr
              .map((f) => `<button type="button" class="fr-pill is-west ${f.id === frInfo.id ? 'active' : ''}" data-frid="${f.id}" title="${esc(franchiseDisplayName(f))} (${esc(f.lineage)})">${renderTeamLogoHtml(f.id, { size: 'xs' })}<span>${f.id}</span></button>`)
              .join('')}
          </div>
        </div>
        <div class="fr-meta-bar">
          <span class="brand-meta">${L(`Evaluated strictly on seasons & honors earned in <strong>${esc(frName)}</strong> uniform (${entries.length} players)`, `仅计入效力 <strong>${esc(frName)}</strong> 期间的赛季与荣誉（共 ${entries.length} 名球员）`)}</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button id="btn-fr-send-a" class="btn btn-sm btn-primary" type="button">${L('Send 8-Man Squad → Team A', '导入队史 8 人 → 蓝队 A')}</button>
            <button id="btn-fr-send-b" class="btn btn-sm" type="button">${L('Send → Team B', '导入 → 红队 B')}</button>
          </div>
        </div>
      </div>

      <div class="section-head" style="align-items:flex-end">
        <div>
          <div class="fr-hero-lineage">
            ${renderFranchiseLineageLogosHtml(frInfo.id, { size: 'md', max: 4, showLabels: true })}
          </div>
          <h3>${esc(frName)} ${L('Mt. Rushmore (Top 4 Franchise Legends)', '队史总统山（队史四大传奇）')}</h3>
        </div>
        <span class="brand-meta">${L('Lineage', '队史沿革')}: ${esc(frInfo.lineage)}</span>
      </div>
      <div class="rushmore-grid">
        ${rushmore
          .map((e, idx) => {
            const tier = getPlayerCardTier(e.fPsi);
            return `
          <div class="rushmore-card holo-card tier-${tier.id}" data-pid="${esc(e.id)}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px">
              <span class="kpi-label" style="color:var(--accent)">#${idx + 1} ${L('Franchise', '队史')} <span class="rarity-ribbon" style="margin-left:4px">${esc(L(tier.shortEn, tier.shortZh))}</span></span>
              <span class="psi-pill num">${e.fPsi.toFixed(2)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:9px;margin-bottom:8px">
              ${renderAvatarHtml(e.id, { size: 'md', tm: frInfo.id, ver: e.to, accent: idx === 0 ? 'gold' : 'blue', byId: state.byId })}
              <div style="min-width:0;flex:1">
                <div style="font-size:15px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(playerDisplayName(e.n))}</div>
                <div class="brand-meta" style="margin-top:2px">${e.fr}–${String(e.to).slice(-2)} (${e.sn}${L('y w/', '季 · ')} ${frInfo.id}) · ${esc(e.pos)}</div>
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-muted)">
              <span class="num">${e.ppg.toFixed(1)} / ${e.rpg.toFixed(1)} / ${e.apg.toFixed(1)}</span>
              <span class="num"><strong>${e.rings}</strong>${L('R', '冠')} · <strong>${e.fmvp}</strong>FMVP · <strong>${e.mvp}</strong>MVP</span>
            </div>
          </div>`;
          })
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
              ${x.player ? `<div style="margin:4px 0 3px">${renderAvatarHtml(x.player, { size: 'md', tm: frInfo.id })}</div>` : ''}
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
                <td><div class="player-row-flex">${renderAvatarHtml(e.id, { size: 'sm', tm: frInfo.id, ver: e.to, byId: state.byId })}<div class="player-cell"><span>${esc(playerDisplayName(e.n))}</span><span class="tag tag-pos">${esc(e.pos)}</span></div></div></td>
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

    container.querySelectorAll('.fr-pill').forEach((btn) =>
      btn.addEventListener('click', () => {
        playSfx('click');
        state.selectedFranchise = btn.dataset.frid;
        renderFranchisesView(container, state, cb);
      })
    );
    document.getElementById('btn-fr-send-a').addEventListener('click', () => cb.sendToSim('A', L(`All-Time ${frName}`, `${frName}队史 8 人`), s8Ids));
    document.getElementById('btn-fr-send-b').addEventListener('click', () => cb.sendToSim('B', L(`All-Time ${frName}`, `${frName}队史 8 人`), s8Ids));
    container.querySelectorAll('[data-pid]').forEach((el) =>
      el.addEventListener('click', () => {
        if (!el.dataset.pid) return;
        playSfx('click');
        cb.openDossier(el.dataset.pid);
      })
    );
    bindHoloCards(container, '.holo-card');
    return;
  }

  if (sub === 'drafts') {
    const classes = computeDraftClassRankings(state.ranked);
    const dq = String(state.draftSearch || '').trim().toLowerCase();
    const visibleClasses = dq
      ? classes.filter((c) =>
          String(c.year).includes(dq) ||
          c.top5.some((p) => playerDisplayName(p).toLowerCase().includes(dq) || p.n.toLowerCase().includes(dq))
        )
      : classes;
    const selYear = state.selectedDraftYear || visibleClasses[0]?.year || classes[0]?.year || 1984;
    const activeClass = visibleClasses.find((c) => c.year === selYear) || visibleClasses[0] || classes[0];
    const s5Ids = activeClass.starting5.map((x) => x.player?.id).filter(Boolean);
    const usedDr = new Set(s5Ids);
    const drBench = activeClass.players.filter((p) => !usedDr.has(p.id)).slice(0, 3).map((p) => p.id);
    const s8DrIds = [...s5Ids, ...drBench];

    const draftYears = classes.map((c) => c.year);
    const minDraftYr = draftYears.length ? Math.min(...draftYears) : 1947;
    const maxDraftYr = draftYears.length ? Math.max(...draftYears) : 2026;
    container.innerHTML = `
      <div class="toolbar" style="margin-bottom:12px">
        <label class="kpi-label" for="draft-search-input">${L('Jump to Draft Year / Star:', '搜索选秀年份或球星:')}</label>
        <input id="draft-search-input" class="input" type="search" value="${esc(state.draftSearch || '')}" placeholder="${L('e.g. 1984, 2003, LeBron, Curry…', '例如 1984、2003、詹姆斯、库里…')}" style="flex:1 1 220px;max-width:300px;height:32px" />
        <span class="brand-meta" style="margin-left:auto">${L(`Showing ${visibleClasses.length} of ${classes.length} draft classes (${minDraftYr}–${maxDraftYr})`, `显示 ${visibleClasses.length} / ${classes.length} 届选秀（${minDraftYr}–${maxDraftYr}）`)}</span>
      </div>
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
              ${visibleClasses
                .slice(0, dq ? 80 : 40)
                .map((c) => {
                  const overallIdx = classes.indexOf(c) + 1;
                  return `
                <tr class="draft-row ${c.year === activeClass.year ? 'selected-row' : ''}" data-dy="${c.year}">
                  <td class="num"><strong>#${overallIdx}</strong></td>
                  <td class="num"><strong>${c.year}</strong></td>
                  <td class="r num"><span class="psi-pill">${c.classScore.toFixed(1)}</span></td>
                  <td style="white-space:normal;max-width:250px;font-size:12.5px">${c.top5.slice(0, 3).map((p) => esc(playerDisplayName(p))).join(isZh() ? '、' : ', ')}</td>
                  <td class="r num">${c.rings}</td>
                  <td class="r num">${c.mvps || '–'}</td>
                  <td style="font-size:12px;color:var(--text-muted)">${c.steal ? `#${c.steal.dp} ${esc(playerDisplayName(c.steal))}` : '–'}</td>
                </tr>`;
                })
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
          <div style="display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap">
            <button id="btn-dr-send-a" class="btn btn-sm btn-primary" type="button">${L(`Send ${activeClass.year} 8-Man Squad → Team A`, `导入 ${activeClass.year} 届 8 人 → 蓝队 A`)}</button>
            <button id="btn-dr-send-b" class="btn btn-sm" type="button">${L('Send → Team B', '导入 → 红队 B')}</button>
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
                    <td><span class="player-row-flex" style="display:inline-flex">${renderAvatarHtml(p, { size: 'xs', ver: activeClass.year + 1 })}<strong>${esc(playerDisplayName(p))}</strong> <span class="tag tag-pos">${esc(p.pos)}</span></span></td>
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

    const drInp = document.getElementById('draft-search-input');
    if (drInp) {
      drInp.addEventListener('input', (e) => {
        state.draftSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderFranchisesView(container, state, cb);
        const nextInp = document.getElementById('draft-search-input');
        if (nextInp) {
          nextInp.focus();
          try { nextInp.setSelectionRange(pos, pos); } catch { /* ignore */ }
        }
      });
    }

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
                      <td><span class="player-row-flex" style="display:inline-flex">${x.player ? renderAvatarHtml(x.player, { size: 'xs', decade: [dec.lo, dec.hi] }) : ''}<strong>${esc(x.player ? playerDisplayName(x.player) : '—')}</strong></span></td>
                      <td class="r num">${x.player ? '#' + x.player._rank : ''}</td>
                      <td class="r num"><strong>${x.player ? x.player._psi.toFixed(1) : '—'}</strong></td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
              <div style="display:flex;gap:6px">
                <button type="button" class="btn-hairline dec-send" data-side="A" data-lbl="${esc(dLabel)}" data-ids="${ids}">→ ${L('Sim A (8-Man)', '导入模拟 A')}</button>
                <button type="button" class="btn-hairline is-b dec-send" data-side="B" data-lbl="${esc(dLabel)}" data-ids="${ids}">→ ${L('Sim B', '导入模拟 B')}</button>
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
