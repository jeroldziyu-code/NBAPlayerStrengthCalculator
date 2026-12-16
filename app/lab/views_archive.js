/* View 2: ARCHIVE & 2D SKILL MAP
 *  - Interactive 2D Historical Skill & Era Scatter Explorer (SVG + custom tooltips + PNG Poster)
 *  - 27,504 Greatest Single Seasons Leaderboard & Zero-SQL Visual Query Builder ("Stathead Lite")
 */

import { L, isZh, matchesPlayerQuery, playerDisplayName, playerShortName } from '../i18n.js';
import { renderAvatarHtml } from '../headshots.js';
import { posBucketOf } from './dataLab.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const SCATTER_PRESETS = {
  mountain_river: {
    en: 'Highest Mountain vs. Longest River (Prime-7 × Longevity)',
    zh: '最高的山 vs 最长的河（7年巅峰 × 生涯累积）',
    xLblEn: 'Career Cumulative Longevity (0–100)',
    xLblZh: '生涯累积长青分 (0–100)',
    yLblEn: '7-Year Exponential Prime Kernel (0–100)',
    yLblZh: '7年巅峰核统治力 (0–100)',
    qTR: ['All-Time Titans (Both)', '双峰神话（山河兼备）'],
    qTL: ['Short-Peak Supernovas', '极致巅峰流'],
    qBR: ['Ironman Longevity Legends', '极致长青流'],
    xFn: (p) => p._cm || 0,
    yFn: (p) => p._pk || 0,
    fmtX: (v) => v.toFixed(1),
    fmtY: (v) => v.toFixed(1),
  },
  two_way: {
    en: 'Two-Way Unicorns (Peak Offense × Peak Defense SD)',
    zh: '攻防一体独角兽（巅峰进攻 × 巅峰防守标准差）',
    xLblEn: 'Peak Offensive Impact & Creation (SD)',
    xLblZh: '巅峰进攻与创造力 (SD)',
    yLblEn: 'Peak Defensive Impact (SD)',
    yLblZh: '巅峰防守压制力 (SD)',
    qTR: ['Two-Way Unicorns', '攻防一体历史级'],
    qTL: ['Defensive Anchors', '铁血防守大闸'],
    qBR: ['Offensive Engines', '极致进攻引擎'],
    xFn: (p) => ((p.pd?.[0] || 0) + (p.pd?.[3] || 0)) / 2,
    yFn: (p) => p.pd?.[1] || 0,
    fmtX: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`,
    fmtY: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`,
  },
  playoff_risers: {
    en: 'Playoff Risers vs. Regular-Season Stars (Ability × PO Elev.)',
    zh: '季后赛硬汉图谱（球场硬实力 × 季后赛 OLS 跃升）',
    xLblEn: 'On-Court Ability Index (0–100)',
    xLblZh: '球场硬实力指数 (0–100)',
    yLblEn: 'Playoff Elevation OLS Residual (SD)',
    yLblZh: '季后赛跃升 OLS 残差 (SD)',
    qTR: ['Postseason Legends', '季后赛超巨硬汉'],
    qTL: ['Clutch Role Risers', '季后赛奇兵'],
    qBR: ['Regular-Season Heavy', '常规赛偏重型'],
    filterFn: (p) => p._poElevQual && p._poElev !== null,
    xFn: (p) => p._ab || 0,
    yFn: (p) => p._poElev || 0,
    fmtX: (v) => v.toFixed(1),
    fmtY: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`,
  },
  ability_honors: {
    en: 'Ability vs. Earned Honors (60/40 Tension Map)',
    zh: '硬实力 vs 官方荣誉（60/40 张力分布图）',
    xLblEn: 'Earned Honors Index (0–100)',
    xLblZh: '官方荣誉指数 (0–100)',
    yLblEn: 'On-Court Ability Index (0–100)',
    yLblZh: '球场硬实力指数 (0–100)',
    qTR: ['Unquestioned GOAT Tier', '历史顶层总统山'],
    qTL: ['Ringless / Under-Awarded Gems', '无冠/荣誉低估实力派'],
    qBR: ['Championship-Rich Icons', '冠军荣誉丰厚派'],
    xFn: (p) => p._hn || 0,
    yFn: (p) => p._ab || 0,
    fmtX: (v) => v.toFixed(1),
    fmtY: (v) => v.toFixed(1),
  },
};

function eraMatches(yrMid, era) {
  if (era === 'all') return true;
  if (era === 'pre76') return yrMid < 1977;
  if (era === '1980s') return yrMid >= 1977 && yrMid < 1990;
  if (era === '1990s') return yrMid >= 1990 && yrMid < 2000;
  if (era === '2000s') return yrMid >= 2000 && yrMid < 2010;
  if (era === '2010s') return yrMid >= 2010 && yrMid < 2020;
  if (era === '2020s') return yrMid >= 2020;
  return true;
}

function posColor(pos) {
  const b = posBucketOf(pos);
  if (b === 'G') return '#1D428A';
  if (b === 'C') return '#C8102E';
  return '#B6862C';
}

function buildScatterData(state) {
  const spKey = state.scatterPreset || 'mountain_river';
  const spec = SCATTER_PRESETS[spKey] || SCATTER_PRESETS.mountain_river;
  const topN = state.scatterTopN || 200;
  const era = state.scatterEra || 'all';
  const pos = state.scatterPos || 'all';

  let pool = state.data.ranked.slice(0, topN);
  if (spec.filterFn) pool = pool.filter(spec.filterFn);
  pool = pool.filter((p) => {
    if (pos !== 'all' && posBucketOf(p.pos) !== pos) return false;
    const mid = (p.fr + (p._to || p.to)) / 2;
    if (!eraMatches(mid, era)) return false;
    return true;
  });

  const pts = pool.map((p) => ({
    p,
    x: spec.xFn(p),
    y: spec.yFn(p),
    col: posColor(p.pos),
  }));
  return { spec, spKey, pts };
}

function renderScatterSVG(scatterInfo, highlightId) {
  const { spec, pts } = scatterInfo;
  const W = 860;
  const H = 500;
  const padL = 62;
  const padR = 30;
  const padT = 34;
  const padB = 54;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (!pts.length) {
    return `<div style="padding:48px;text-align:center;color:var(--muted)">${L('No players match these filters.', '当前筛选下暂无匹配球星。')}</div>`;
  }

  let minX = Math.min(...pts.map((d) => d.x));
  let maxX = Math.max(...pts.map((d) => d.x));
  let minY = Math.min(...pts.map((d) => d.y));
  let maxY = Math.max(...pts.map((d) => d.y));
  const spanX = Math.max(1e-3, maxX - minX);
  const spanY = Math.max(1e-3, maxY - minY);
  minX -= spanX * 0.06;
  maxX += spanX * 0.06;
  minY -= spanY * 0.08;
  maxY += spanY * 0.08;

  const sx = (v) => padL + ((v - minX) / (maxX - minX)) * plotW;
  const sy = (v) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;

  const sortedX = pts.map((d) => d.x).sort((a, b) => a - b);
  const sortedY = pts.map((d) => d.y).sort((a, b) => a - b);
  const medX = sortedX[Math.floor(sortedX.length / 2)];
  const medY = sortedY[Math.floor(sortedY.length / 2)];
  const mxPx = sx(medX);
  const myPx = sy(medY);

  // Grid ticks (5 ticks each axis)
  const xTicks = Array.from({ length: 5 }, (_, i) => minX + ((maxX - minX) * i) / 4);
  const yTicks = Array.from({ length: 5 }, (_, i) => minY + ((maxY - minY) * i) / 4);

  // Pick up to 14 non-overlapping notable labels (Top PSI + extremes + highlighted player)
  const labelCands = [];
  if (highlightId) {
    const hl = pts.find((d) => d.p.id === highlightId);
    if (hl) labelCands.push(hl);
  }
  const byRank = pts.slice().sort((a, b) => a.p._rank - b.p._rank).slice(0, 12);
  const maxXPt = pts.slice().sort((a, b) => b.x - a.x)[0];
  const maxYPt = pts.slice().sort((a, b) => b.y - a.y)[0];
  for (const cand of [...byRank, maxXPt, maxYPt]) {
    if (cand && !labelCands.includes(cand)) labelCands.push(cand);
  }

  const placedBoxes = [];
  const labelSvg = [];
  for (const d of labelCands) {
    const cx = sx(d.x);
    const cy = sy(d.y);
    const lbl = playerShortName(d.p);
    const estW = Math.max(46, lbl.length * (isZh() ? 12 : 7.5));
    const isHl = d.p.id === highlightId;
    const isTop5 = d.p._rank <= 5;
    const prefLeft = cx > W - 130;
    const baseLx = prefLeft ? cx - estW - 9 : cx + 8;
    const baseLy = cy < padT + 22 ? cy + 14 : cy - 6;

    // 2-pass collision offset candidates so Top-5 icons (#1 Jordan, #2 LeBron, #3 Kareem...) are always explicitly labeled!
    const offsets = isTop5 || isHl
      ? [
          [baseLx, baseLy],
          [baseLx, baseLy + 15],
          [baseLx, baseLy - 14],
          [cx - estW - 9, baseLy],
          [cx - estW - 9, baseLy + 15],
          [cx + 8, baseLy + 15],
        ]
      : [[baseLx, baseLy]];

    let chosen = null;
    for (const [tx, ty] of offsets) {
      const clampedX = Math.max(padL + 4, Math.min(W - padR - estW - 2, tx));
      const clampedY = Math.max(padT + 14, Math.min(padT + plotH - 6, ty));
      const box = { x1: clampedX - 2, y1: clampedY - 11, x2: clampedX + estW + 2, y2: clampedY + 4 };
      const overlaps = placedBoxes.some((b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2));
      if (!overlaps) {
        chosen = { lx: clampedX, ly: clampedY, box };
        break;
      }
    }
    if (!chosen && isHl) {
      chosen = { lx: baseLx, ly: baseLy, box: { x1: baseLx - 2, y1: baseLy - 11, x2: baseLx + estW + 2, y2: baseLy + 4 } };
    }
    if (!chosen) continue;
    placedBoxes.push(chosen.box);
    labelSvg.push(`
      <text x="${chosen.lx.toFixed(1)}" y="${chosen.ly.toFixed(1)}" font-size="${isHl ? '12.5' : '11'}" font-weight="${isHl ? '800' : '700'}"
        fill="${isHl ? '#C8102E' : '#0D1526'}" paint-order="stroke" stroke="#FFFFFF" stroke-width="3.2" stroke-linejoin="round" style="pointer-events:none">
        ${esc(lbl)}
      </text>
    `);
  }

  return `
    <svg class="scatter-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(L(spec.en, spec.zh))}">
      <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="#FAF9F5" stroke="#DDD8CE" stroke-width="1"/>
      ${xTicks.map((t) => `
        <line x1="${sx(t).toFixed(1)}" y1="${padT}" x2="${sx(t).toFixed(1)}" y2="${padT + plotH}" stroke="#ECE8DF" stroke-width="1"/>
        <text x="${sx(t).toFixed(1)}" y="${H - 28}" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="#5C687E">${spec.fmtX(t)}</text>
      `).join('')}
      ${yTicks.map((t) => `
        <line x1="${padL}" y1="${sy(t).toFixed(1)}" x2="${padL + plotW}" y2="${sy(t).toFixed(1)}" stroke="#ECE8DF" stroke-width="1"/>
        <text x="${padL - 8}" y="${(sy(t) + 3.5).toFixed(1)}" text-anchor="end" font-family="var(--font-mono)" font-size="10.5" fill="#5C687E">${spec.fmtY(t)}</text>
      `).join('')}

      <!-- Median Reference Crosshairs -->
      <line x1="${mxPx.toFixed(1)}" y1="${padT}" x2="${mxPx.toFixed(1)}" y2="${padT + plotH}" stroke="#B9B1A2" stroke-width="1.2" stroke-dasharray="4 4"/>
      <line x1="${padL}" y1="${myPx.toFixed(1)}" x2="${padL + plotW}" y2="${myPx.toFixed(1)}" stroke="#B9B1A2" stroke-width="1.2" stroke-dasharray="4 4"/>

      <!-- Quadrant Callouts -->
      <text x="${padL + plotW - 10}" y="${padT + 18}" text-anchor="end" font-family="var(--font-mono)" font-size="10.5" font-weight="700" fill="#1D428A" opacity="0.72">${esc(L(spec.qTR[0], spec.qTR[1]))}</text>
      <text x="${padL + 10}" y="${padT + 18}" text-anchor="start" font-family="var(--font-mono)" font-size="10.5" font-weight="700" fill="#5C687E" opacity="0.72">${esc(L(spec.qTL[0], spec.qTL[1]))}</text>
      <text x="${padL + plotW - 10}" y="${padT + plotH - 10}" text-anchor="end" font-family="var(--font-mono)" font-size="10.5" font-weight="700" fill="#8A6114" opacity="0.72">${esc(L(spec.qBR[0], spec.qBR[1]))}</text>

      <!-- Axis Labels -->
      <text x="${padL + plotW / 2}" y="${H - 8}" text-anchor="middle" font-size="12" font-weight="700" fill="#0D1526">${esc(L(spec.xLblEn, spec.xLblZh))}</text>
      <text x="16" y="${padT + plotH / 2}" text-anchor="middle" font-size="12" font-weight="700" fill="#0D1526" transform="rotate(-90 16 ${padT + plotH / 2})">${esc(L(spec.yLblEn, spec.yLblZh))}</text>

      <!-- Scatter Dots -->
      ${pts.map((d) => {
        const isHl = d.p.id === highlightId;
        const r = isHl ? 7.5 : (d.p._rank <= 15 ? 5.6 : d.p._rank <= 50 ? 4.5 : 3.5);
        const tip = `#${d.p._rank} ${playerDisplayName(d.p)} (${d.p.pos} · ${d.p.fr}–${d.p._to || d.p.to})<br/>PSI ${d.p._psi.toFixed(2)} · X: ${spec.fmtX(d.x)} · Y: ${spec.fmtY(d.y)}`;
        return `<circle class="scatter-dot" cx="${sx(d.x).toFixed(1)}" cy="${sy(d.y).toFixed(1)}" r="${r}"
          fill="${isHl ? '#C8102E' : d.col}" fill-opacity="${isHl ? '1' : '0.78'}"
          stroke="${isHl ? '#0D1526' : '#FFFFFF'}" stroke-width="${isHl ? '2.2' : '1'}"
          data-pid="${esc(d.p.id)}" data-tip="${esc(tip)}" />`;
      }).join('')}

      ${labelSvg.join('')}
    </svg>
  `;
}

export function renderArchiveView(container, state, cb) {
  const tab = state.archiveTab || 'scatter';

  let bodyHtml = '';

  if (tab === 'scatter') {
    const info = buildScatterData(state);
    const hlP = state.scatterHighlightId ? state.data.byId.get(state.scatterHighlightId) : null;

    bodyHtml = `
      <div class="subtabs" id="scatter-presets">
        ${Object.entries(SCATTER_PRESETS).map(([k, sp]) => `
          <button type="button" class="subtab ${info.spKey === k ? 'active' : ''}" data-sp="${k}">${esc(L(sp.en, sp.zh))}</button>
        `).join('')}
      </div>

      <div class="sheet" style="margin-bottom:14px">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">
          <label class="sheet-sub">${L('Pool:', '样本:')}</label>
          <select id="sc-topn" class="lab-select">
            <option value="120" ${(state.scatterTopN || 200) === 120 ? 'selected' : ''}>Top 120</option>
            <option value="200" ${(state.scatterTopN || 200) === 200 ? 'selected' : ''}>Top 200</option>
            <option value="400" ${(state.scatterTopN || 200) === 400 ? 'selected' : ''}>Top 400</option>
          </select>
          <select id="sc-era" class="lab-select">
            <option value="all" ${(state.scatterEra || 'all') === 'all' ? 'selected' : ''}>${L('All Eras (1947–2027)', '全部时代 (1947–2027)')}</option>
            <option value="pre76" ${state.scatterEra === 'pre76' ? 'selected' : ''}>${L('Pre-1976', '1976 合并前')}</option>
            <option value="1980s" ${state.scatterEra === '1980s' ? 'selected' : ''}>1980s</option>
            <option value="1990s" ${state.scatterEra === '1990s' ? 'selected' : ''}>1990s</option>
            <option value="2000s" ${state.scatterEra === '2000s' ? 'selected' : ''}>2000s</option>
            <option value="2010s" ${state.scatterEra === '2010s' ? 'selected' : ''}>2010s</option>
            <option value="2020s" ${state.scatterEra === '2020s' ? 'selected' : ''}>2020s</option>
          </select>
          <select id="sc-pos" class="lab-select">
            <option value="all" ${(state.scatterPos || 'all') === 'all' ? 'selected' : ''}>${L('All Positions', '全部位置')}</option>
            <option value="G" ${state.scatterPos === 'G' ? 'selected' : ''}>${L('Guards (Blue)', '后卫 (蓝)')}</option>
            <option value="F" ${state.scatterPos === 'F' ? 'selected' : ''}>${L('Forwards (Gold)', '前锋 (金)')}</option>
            <option value="C" ${state.scatterPos === 'C' ? 'selected' : ''}>${L('Centers (Red)', '中锋 (红)')}</option>
          </select>
          <div class="ac-wrap" style="flex:1 1 200px;max-width:250px">
            <input id="sc-hl-input" class="lab-input" style="width:100%" value="${esc(hlP ? playerDisplayName(hlP) : '')}" placeholder="${L('Pin / highlight a star…', '搜索高亮某位球星…')}" />
            <div id="sc-hl-list" class="ac-list"></div>
          </div>
          <button type="button" class="lab-btn lab-btn-primary" id="btn-sc-poster" style="margin-left:auto">${L('Share Map Poster', '生成图谱海报')}</button>
        </div>
      </div>

      <div class="scatter-wrap">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;font-size:12px;color:var(--muted)">
          <span style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap">
            ${hlP ? `<span class="lab-player-flex" style="background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:3px 8px 3px 4px;color:var(--ink)">${renderAvatarHtml(hlP, { size: 'xs', accent: 'gold' })}<strong>#${hlP._rank} ${esc(playerDisplayName(hlP))}</strong> <span class="num" style="color:var(--blue)">${hlP._psi.toFixed(2)}</span></span>` : ''}
            <span><strong>${info.pts.length}</strong> ${L('players plotted · Click any dot to open Scouting Lab', '位球星已定位 · 点击任意圆点直达球探档案')}</span>
          </span>
          <span style="display:flex;gap:12px">
            <span><strong style="color:#1D428A">●</strong> ${L('Guards', '后卫')}</span>
            <span><strong style="color:#B6862C">●</strong> ${L('Forwards', '前锋')}</span>
            <span><strong style="color:#C8102E">●</strong> ${L('Centers', '中锋')}</span>
          </span>
        </div>
        ${renderScatterSVG(info, state.scatterHighlightId)}
      </div>
    `;
  } else {
    // 27,504 Greatest Single Seasons & Zero-SQL Visual Query Builder ("Stathead Lite")
    const q = (state.seasonQuery || '').trim().toLowerCase();
    const pos = state.seasonPos || 'all';
    const era = state.seasonEra || 'all';
    const minPpg = Number(state.seasonMinPpg || 0);
    const minApg = Number(state.seasonMinApg || 0);
    const minRts = Number(state.seasonMinRts ?? -99);
    const ringOnly = Boolean(state.seasonRingOnly);
    const sortBy = state.seasonSort || 'a';

    const filtered = state.data.allSeasons.filter((s) => {
      if (s.mp < 900 && s.liveProg <= 0) return false;
      if (pos !== 'all' && posBucketOf(s.pos) !== pos) return false;
      if (!eraMatches(s.y, era)) return false;
      if (minPpg > 0 && s.ppg < minPpg) return false;
      if (minApg > 0 && s.apg < minApg) return false;
      if (minRts > -50 && s.rts < minRts) return false;
      if (ringOnly && !s.wonRing) return false;
      if (sortBy === 'poZ' && (s.poZ === null || s.poMp < 350 || s.estPo === 1)) return false;
      if (q) {
        const pObj = state.data.byId.get(s.pid);
        if (!s.tm.toLowerCase().includes(q) && !(pObj && matchesPlayerQuery(pObj, q))) return false;
      }
      return true;
    });

    const sortFns = {
      a: (a, b) => b.a - a.a,
      rsZ: (a, b) => b.rsZ - a.rsZ,
      poZ: (a, b) => (b.poZ ?? -99) - (a.poZ ?? -99),
      twoWay: (a, b) => b.twoWay - a.twoWay,
      rts: (a, b) => b.rts - a.rts,
      ppg: (a, b) => b.ppg - a.ppg,
    };
    filtered.sort(sortFns[sortBy] || sortFns.a);

    bodyHtml = `
      <div class="sheet sheet-blue" style="margin-bottom:16px">
        <div class="sheet-head">
          <h3>${L('Visual Query Builder ("Stathead Lite" · Zero SQL)', `可视化数据查询器（零 SQL · 覆盖 ${state.data.allSeasons.length.toLocaleString()} 赛季）`)}</h3>
          <span class="sheet-sub num">${filtered.length.toLocaleString()} / ${state.data.allSeasons.length.toLocaleString()} ${L('matching seasons', '个匹配赛季')}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <input id="sq-search" class="lab-input" type="search" style="flex:1 1 190px;max-width:250px" value="${esc(state.seasonQuery || '')}" placeholder="${L('Filter player or team (e.g. Jokić, CHI)…', '搜索球星或球队（如 约基奇、CHI）…')}" />
          <select id="sq-sort" class="lab-select">
            <option value="a" ${sortBy === 'a' ? 'selected' : ''}>${L('Sort: Overall Season A', '排序：单季综合 A 值')}</option>
            <option value="rsZ" ${sortBy === 'rsZ' ? 'selected' : ''}>${L('Sort: Peak Regular Season (RS Z)', '排序：常规赛峰值 (RS Z)')}</option>
            <option value="poZ" ${sortBy === 'poZ' ? 'selected' : ''}>${L('Sort: Peak Playoff Run (PO Z)', '排序：季后赛峰值 (PO Z)')}</option>
            <option value="twoWay" ${sortBy === 'twoWay' ? 'selected' : ''}>${L('Sort: Two-Way Dominance', '排序：攻防一体统治力')}</option>
            <option value="rts" ${sortBy === 'rts' ? 'selected' : ''}>${L('Sort: Efficiency (rTS%)', '排序：真实命中率差 (rTS%)')}</option>
            <option value="ppg" ${sortBy === 'ppg' ? 'selected' : ''}>${L('Sort: Scoring (PPG)', '排序：场均得分 (PPG)')}</option>
          </select>
          <select id="sq-pos" class="lab-select">
            <option value="all" ${pos === 'all' ? 'selected' : ''}>${L('All Pos', '全位置')}</option>
            <option value="G" ${pos === 'G' ? 'selected' : ''}>G</option>
            <option value="F" ${pos === 'F' ? 'selected' : ''}>F</option>
            <option value="C" ${pos === 'C' ? 'selected' : ''}>C</option>
          </select>
          <select id="sq-era" class="lab-select">
            <option value="all" ${era === 'all' ? 'selected' : ''}>${L('All Eras', '全时代')}</option>
            <option value="pre76" ${era === 'pre76' ? 'selected' : ''}>1947–76</option>
            <option value="1980s" ${era === '1980s' ? 'selected' : ''}>1980s</option>
            <option value="1990s" ${era === '1990s' ? 'selected' : ''}>1990s</option>
            <option value="2000s" ${era === '2000s' ? 'selected' : ''}>2000s</option>
            <option value="2010s" ${era === '2010s' ? 'selected' : ''}>2010s</option>
            <option value="2020s" ${era === '2020s' ? 'selected' : ''}>2020s</option>
          </select>
          <select id="sq-ppg" class="lab-select">
            <option value="0" ${minPpg === 0 ? 'selected' : ''}>PPG ≥ Any</option>
            <option value="20" ${minPpg === 20 ? 'selected' : ''}>PPG ≥ 20</option>
            <option value="25" ${minPpg === 25 ? 'selected' : ''}>PPG ≥ 25</option>
            <option value="30" ${minPpg === 30 ? 'selected' : ''}>PPG ≥ 30</option>
          </select>
          <select id="sq-apg" class="lab-select">
            <option value="0" ${minApg === 0 ? 'selected' : ''}>APG ≥ Any</option>
            <option value="5" ${minApg === 5 ? 'selected' : ''}>APG ≥ 5</option>
            <option value="8" ${minApg === 8 ? 'selected' : ''}>APG ≥ 8</option>
            <option value="10" ${minApg === 10 ? 'selected' : ''}>APG ≥ 10</option>
          </select>
          <select id="sq-rts" class="lab-select">
            <option value="-99" ${minRts < -50 ? 'selected' : ''}>rTS% ≥ Any</option>
            <option value="2" ${minRts === 2 ? 'selected' : ''}>rTS% ≥ +2%</option>
            <option value="5" ${minRts === 5 ? 'selected' : ''}>rTS% ≥ +5%</option>
            <option value="8" ${minRts === 8 ? 'selected' : ''}>rTS% ≥ +8%</option>
          </select>
          <label style="display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:700;cursor:pointer">
            <input id="sq-ring" type="checkbox" ${ringOnly ? 'checked' : ''} />
            <span>${L('Champions Only', '仅夺冠赛季')}</span>
          </label>
          <button type="button" class="lab-btn lab-btn-sm lab-btn-ghost" id="btn-sq-reset">${L('Reset', '重置')}</button>
        </div>
      </div>

      <div class="sheet">
        <div class="table-scroll">
          <table class="ed-table">
            <thead>
              <tr>
                <th>#</th>
                <th>${L('Season', '赛季')}</th>
                <th>${L('Player', '球员')}</th>
                <th>${L('Tm / Pos', '队/位')}</th>
                <th class="r">${L('PPG / RPG / APG', '得分/板/助')}</th>
                <th class="r">rTS%</th>
                <th class="r">RS Z</th>
                <th class="r">PO Z</th>
                <th class="r">${L('Season A', '单季 A')}</th>
                <th class="r">${L('Actions', '操作')}</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.slice(0, 60).map((s, idx) => `
                <tr>
                  <td class="num"><strong>#${idx + 1}</strong></td>
                  <td class="num"><strong>${s.y}</strong> ${s.wonRing ? '<span class="pill pill-gold">🏆</span>' : ''}</td>
                  <td><span class="lab-player-flex" style="cursor:pointer" data-scout-id="${esc(s.pid)}">${renderAvatarHtml(s.pid, { size: 'sm', ver: s.y, tm: s.tm, byId: state.data.byId })}<strong>${esc(playerDisplayName(s.n))}</strong></span></td>
                  <td class="num">${esc(s.tm)} · ${esc(s.pos)}</td>
                  <td class="r num">${s.ppg.toFixed(1)} / ${s.rpg.toFixed(1)} / ${s.apg.toFixed(1)}</td>
                  <td class="r num" style="color:${s.rts >= 0 ? 'var(--green)' : 'var(--red)'}">${s.rts >= 0 ? '+' : ''}${s.rts.toFixed(1)}%</td>
                  <td class="r num">${s.rsZ >= 0 ? '+' : ''}${s.rsZ.toFixed(2)}</td>
                  <td class="r num">${s.poZ !== null && s.estPo !== 1 ? `${s.poZ >= 0 ? '+' : ''}${s.poZ.toFixed(2)}` : '—'}</td>
                  <td class="r num" style="color:var(--blue);font-weight:800">${s.a.toFixed(2)}</td>
                  <td class="r">
                    <button type="button" class="lab-btn lab-btn-sm" data-scout-id="${esc(s.pid)}">${L('Scout', '球探')}</button>
                    <a class="lab-btn lab-btn-sm lab-btn-ghost" href="../#v=player&id=${esc(s.pid)}">${L('Calc ↗', '总榜 ↗')}</a>
                  </td>
                </tr>
              `).join('') || `<tr><td colspan="10" style="text-align:center;padding:24px;color:var(--muted)">${L('No single seasons match your query.', '无符合条件的单赛季记录。')}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="ed-hero">
      <div>
        <div class="ed-kicker">${L(`HISTORICAL ARCHIVE · 1947–2027 (${state.data.allSeasons.length.toLocaleString()} SEASONS)`, `历史全量图谱 · 1947–2027（${state.data.allSeasons.length.toLocaleString()} 个赛季）`)}</div>
        <h1 class="ed-title">${L('2D Skill Map & Single-Season Query Lab', '二维能力图谱与单季查询器')}</h1>
        <p class="ed-lead">${L(
          `Plot 80 years of basketball across Prime vs. Longevity, Offense vs. Defense, and Playoff Elevation—or filter all ${state.data.allSeasons.length.toLocaleString()} individual seasons with zero SQL.`,
          `在二维坐标系中透视 80 年 NBA 历史（巅峰 vs 长青、攻防一体、季后赛硬汉），或零代码筛选全部 ${state.data.allSeasons.length.toLocaleString()} 个独立赛季。`
        )}</p>
      </div>
    </div>

    <div class="subtabs" role="tablist">
      <button type="button" class="subtab ${tab === 'scatter' ? 'active' : ''}" data-atab="scatter">${L('Interactive 2D Skill Map', '二维能力散点图谱')}</button>
      <button type="button" class="subtab ${tab === 'seasons' ? 'active' : ''}" data-atab="seasons">${L('Greatest Single Seasons & Query Builder', '历史最强单季与查询器')}</button>
    </div>

    ${bodyHtml}
  `;

  container.querySelectorAll('[data-atab]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.archiveTab = btn.dataset.atab;
      cb.rerender();
    })
  );

  if (tab === 'scatter') {
    const info = buildScatterData(state);
    container.querySelectorAll('#scatter-presets [data-sp]').forEach((btn) =>
      btn.addEventListener('click', () => {
        state.scatterPreset = btn.dataset.sp;
        cb.rerender();
      })
    );
    document.getElementById('sc-topn')?.addEventListener('change', (e) => { state.scatterTopN = Number(e.target.value); cb.rerender(); });
    document.getElementById('sc-era')?.addEventListener('change', (e) => { state.scatterEra = e.target.value; cb.rerender(); });
    document.getElementById('sc-pos')?.addEventListener('change', (e) => { state.scatterPos = e.target.value; cb.rerender(); });
    document.getElementById('btn-sc-poster')?.addEventListener('click', () => cb.shareScatterPoster(info));

    const hlInp = document.getElementById('sc-hl-input');
    const hlList = document.getElementById('sc-hl-list');
    if (hlInp && hlList) {
      const renderAc = () => {
        const q = hlInp.value.trim().toLowerCase();
        const hits = (q ? state.data.ranked.filter((p) => matchesPlayerQuery(p, q)) : state.data.ranked).slice(0, 10);
        hlList.innerHTML = hits.map((p) => `
          <div class="ac-item" data-pid="${esc(p.id)}">
            <span><strong>#${p._rank}</strong> ${esc(playerDisplayName(p))}</span>
            <span class="num" style="color:var(--blue);font-weight:700">${p._psi.toFixed(1)}</span>
          </div>
        `).join('');
        hlList.classList.add('open');
        hlList.querySelectorAll('.ac-item').forEach((it) =>
          it.addEventListener('mousedown', (e) => {
            e.preventDefault();
            state.scatterHighlightId = it.dataset.pid;
            hlList.classList.remove('open');
            cb.rerender();
          })
        );
      };
      hlInp.addEventListener('focus', renderAc);
      hlInp.addEventListener('input', () => {
        if (!hlInp.value.trim()) state.scatterHighlightId = null;
        renderAc();
      });
      hlInp.addEventListener('blur', () => setTimeout(() => hlList.classList.remove('open'), 140));
    }

    // Wire custom hover/tap tooltips & dot click -> Scout
    container.querySelectorAll('.scatter-dot').forEach((dot) => {
      dot.addEventListener('mouseenter', (e) => cb.showTooltip(e, dot.dataset.tip));
      dot.addEventListener('mousemove', (e) => cb.moveTooltip(e));
      dot.addEventListener('mouseleave', () => cb.hideTooltip());
      dot.addEventListener('click', () => {
        cb.hideTooltip();
        cb.openScout(dot.dataset.pid);
      });
    });
  } else {
    const wire = (id, key, parse = (v) => v) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener(el.tagName === 'INPUT' && el.type === 'search' ? 'input' : 'change', (e) => {
          state[key] = el.type === 'checkbox' ? el.checked : parse(e.target.value);
          cb.rerender();
        });
      }
    };
    wire('sq-search', 'seasonQuery');
    wire('sq-sort', 'seasonSort');
    wire('sq-pos', 'seasonPos');
    wire('sq-era', 'seasonEra');
    wire('sq-ppg', 'seasonMinPpg', Number);
    wire('sq-apg', 'seasonMinApg', Number);
    wire('sq-rts', 'seasonMinRts', Number);
    wire('sq-ring', 'seasonRingOnly');
    document.getElementById('btn-sq-reset')?.addEventListener('click', () => {
      state.seasonQuery = '';
      state.seasonPos = 'all';
      state.seasonEra = 'all';
      state.seasonMinPpg = 0;
      state.seasonMinApg = 0;
      state.seasonMinRts = -99;
      state.seasonRingOnly = false;
      state.seasonSort = 'a';
      cb.rerender();
    });
    container.querySelectorAll('[data-scout-id]').forEach((el) =>
      el.addEventListener('click', () => cb.openScout(el.dataset.scoutId))
    );
  }
}
