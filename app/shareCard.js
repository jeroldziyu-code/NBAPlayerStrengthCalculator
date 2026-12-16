/* Pure Vanilla Canvas 2D 6-Mode WeChat Moments PNG Share Studio (1080 × 1350 · 4:5 Portrait)
 * Zero third-party dependencies (100% compatible with iOS Safari, Android Chrome & WeChat X5 WebView).
 * Visual direction: Warm Archival Studio Paper (#F7F6F2) + NBA Tri-Color Editorial Print Discipline.
 *
 * 6 Exportable Poster Modes:
 *  1. Player Dossier Card (`generatePlayerShareCardDataUrl`)
 *  2. Head-to-Head Verdict Card (`generateH2HShareCardDataUrl`)
 *  3. 8v8 Simulation Matchup / Series Card (`generateSimMatchupShareCardDataUrl`)
 *  4. Playoff Bracket Champion Card (`generateBracketChampShareCardDataUrl`)
 *  5. What-If Career Projection Card (`generateWhatIfShareCardDataUrl`)
 *  6. Custom Formula Top-10 Card (`generateFormulaTop10ShareCardDataUrl`)
 */

import { computeH2HVerdict } from './engine.js';
import { drawCanvasPortrait, loadCanvasHeadshot } from './headshots.js';
import { portraitCacheKey } from './sharePrimitives.js';
import { SLOTS_8MAN, getRuleset, normalizeSlotEntry, resolvePlayerInstance } from './sim5v5.js';
import { L, getArchetypeLabel, getDimLabels, isZh, playerDisplayName, playerShortName } from './i18n.js';

const W = 1080;
const H = 1350;

const C = {
  bg: '#F7F6F2',
  surface: '#FFFFFF',
  surfaceAlt: '#EFECE5',
  ink: '#0D1526',
  text: '#0C1220',
  muted: '#475368',
  subtle: '#525E75',
  border: '#DDD8CE',
  blue: '#1D428A',
  blueSoft: '#EDF2FA',
  red: '#C8102E',
  redSoft: '#FDF0F2',
  gold: '#B6862C',
  goldSoft: '#FBF5E6',
  goldText: '#8A6114',
  green: '#0A6B49',
  greenSoft: '#EBF8F2',
};

const FONT_DISPLAY = `'Barlow Condensed', "PingFang SC", "Microsoft YaHei", -apple-system, sans-serif`;
const FONT_SANS = `-apple-system, BlinkMacSystemFont, "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif`;
const FONT_MONO = `'JetBrains Mono', ui-monospace, Consolas, monospace`;

function fillRoundRect(ctx, x, y, w, h, r) {
  if (w <= 0 || h <= 0) return;
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  ctx.fill();
}

function strokeRoundRect(ctx, x, y, w, h, r) {
  if (w <= 0 || h <= 0) return;
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  ctx.stroke();
}

function drawClippedText(ctx, text, x, y, maxW, align = 'left') {
  ctx.textAlign = align;
  let str = String(text ?? '');
  if (ctx.measureText(str).width <= maxW) {
    ctx.fillText(str, x, y);
    return;
  }
  while (str.length > 1 && ctx.measureText(str + '…').width > maxW) {
    str = str.slice(0, -1);
  }
  ctx.fillText(str + '…', x, y);
}

function isCustomFormulaState(state) {
  if (typeof state?.isCustomWeights === 'boolean') return state.isCustomWeights;
  const d = state?.defaults || state?.db?.defaults;
  const w = state?.weights;
  if (!d || !w) return false;
  if ((d.norm_mode || 'robust') !== (w.norm_mode || 'robust')) return true;
  for (const k of ['ability_share', 'rs_share', 'peak_share', 'cum_share', 'mean_share', 'prime_decay', 'cum_decay', 'bayes_prior', 'active_aging_tax', 'weakness_mult', 'dim_scoring', 'dim_defense', 'dim_playmaking', 'dim_off_impact', 'dim_rebounding']) {
    if (Math.abs((d[k] || 0) - (w[k] || 0)) > 1e-4) return true;
  }
  if (d.honors && w.honors) {
    for (const k of Object.keys(d.honors)) {
      if (Math.abs((d.honors[k] || 0) - (w.honors[k] || 0)) > 1e-4) return true;
    }
  }
  return false;
}

function getEffectiveTimelineMeta(state) {
  const completedYr = state?.db?.meta?.completed_season || 2026;
  const includeLive = state?.includeLive !== false;
  const liveSeason = state?.db?.meta?.live?.season || completedYr;
  const liveEndYr = includeLive ? liveSeason : completedYr;
  const timeYear = state?.timeYear && state.timeYear < liveEndYr ? state.timeYear : null;
  const effEndYr = timeYear || liveEndYr;
  const startYr = state?.scope === 'postmerger' ? 1976 : 1947;
  const poolN = (state?.ranked?.length || state?.db?.meta?.alltime_count || 5479).toLocaleString();
  return { completedYr, includeLive, liveEndYr, timeYear, effEndYr, startYr, poolN };
}

function drawBasePosterFrame(ctx, kickerRight, state) {
  const isCustom = isCustomFormulaState(state);
  const tm = getEffectiveTimelineMeta(state);
  const abPct = Math.round((state?.weights?.ability_share ?? 0.6) * 100);
  const hnPct = Math.round((state?.weights?.honors_share ?? 0.4) * 100);

  // Warm cotton paper ground
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle top NBA Tri-Color broadcast ribbon (Blue | White | Red)
  ctx.fillStyle = C.blue;
  ctx.fillRect(0, 0, W * 0.494, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(W * 0.494, 0, W * 0.012, 14);
  ctx.fillStyle = C.red;
  ctx.fillRect(W * 0.506, 0, W * 0.494, 14);

  // Subtle editorial outer print margin hairline
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 40, W - 72, H - 80);

  // PSI vertical split emblem
  const ex = 68;
  const ey = 66;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ex + 8, ey);
  ctx.arcTo(ex + 48, ey, ex + 48, ey + 56, 8);
  ctx.arcTo(ex + 48, ey + 56, ex, ey + 56, 8);
  ctx.arcTo(ex, ey + 56, ex, ey, 8);
  ctx.arcTo(ex, ey, ex + 48, ey, 8);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = C.blue;
  ctx.fillRect(ex, ey, 24, 56);
  ctx.fillStyle = C.red;
  ctx.fillRect(ex + 24, ey, 24, 56);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(ex + 23, ey + 3, 2, 50);
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 21px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PSI', ex + 24, ey + 29);

  // Kicker text
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `800 28px ${FONT_DISPLAY}`;
  ctx.fillText(L('NBA PSI · PLAYER STRENGTH INDEX v1.4', 'NBA PSI 智库 · 球员实力指数 v1.4'), ex + 64, ey + 27);

  ctx.fillStyle = C.subtle;
  ctx.font = `500 17px ${FONT_MONO}`;
  const modelSub = isCustom
    ? L(`CUSTOM ${abPct}/${hnPct} MODEL · ${tm.startYr}–${tm.effEndYr} (${tm.poolN} PLAYERS)`, `自定义 ${abPct}/${hnPct} 权重 · ${tm.startYr}–${tm.effEndYr} (${tm.poolN}人)`)
    : L(`ORTHOGONAL ${abPct}/${hnPct} MODEL · ${tm.startYr}–${tm.effEndYr} (${tm.poolN} PLAYERS)`, `${abPct}/${hnPct} 正交评分模型 · ${tm.startYr}–${tm.effEndYr} (${tm.poolN}人)`);
  drawClippedText(ctx, modelSub, ex + 64, ey + 52, 610, 'left');

  // Right scope + optional CUSTOM FORMULA / TIME-TRAVEL watermark badge
  ctx.textAlign = 'right';
  if (isCustom) {
    const badgeTxt = L('CUSTOM FORMULA', '自定义公式');
    ctx.font = `800 15px ${FONT_MONO}`;
    const bw = ctx.measureText(badgeTxt).width + 20;
    ctx.fillStyle = C.redSoft;
    fillRoundRect(ctx, W - 68 - bw, ey + 2, bw, 24, 4);
    ctx.strokeStyle = 'rgba(200,16,46,0.35)';
    ctx.lineWidth = 1.2;
    strokeRoundRect(ctx, W - 68 - bw, ey + 2, bw, 24, 4);
    ctx.fillStyle = C.red;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(badgeTxt, W - 68 - bw / 2, ey + 14);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'right';
    ctx.fillStyle = C.blue;
    ctx.font = `700 16px ${FONT_MONO}`;
    drawClippedText(ctx, kickerRight, W - 68, ey + 50, 290, 'right');
  } else {
    ctx.fillStyle = C.blue;
    ctx.font = `700 18px ${FONT_MONO}`;
    drawClippedText(ctx, kickerRight, W - 68, ey + 34, 300, 'right');
  }

  // Crisp 3px ink-black editorial rule
  ctx.fillStyle = C.ink;
  ctx.fillRect(68, 144, W - 136, 3);
}

function drawFooterStamp(ctx, state) {
  const fy = H - 102;
  ctx.fillStyle = C.ink;
  ctx.fillRect(68, fy, W - 136, 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.ink;
  ctx.font = `700 20px ${FONT_MONO}`;
  ctx.fillText('nba-psi-calculator.netlify.app', 68, fy + 38);

  const tm = getEffectiveTimelineMeta(state);
  const liveDate = state?.db?.meta?.live?.latest_game_date || '2026-27';
  let rightTxt = '';
  if (tm.timeYear) {
    rightTxt = L(`TIME-TRAVEL SNAPSHOT · AS OF ${tm.timeYear}`, `历史时间轴快照 · 截至 ${tm.timeYear} 年`);
  } else if (!tm.includeLive) {
    rightTxt = L(`OPEN FORMULA · COMPLETED SEASONS 1947–${tm.completedYr}`, `公开算法 · 已完结历史赛季 1947–${tm.completedYr}`);
  } else {
    rightTxt = L(`OPEN FORMULA · LIVE THROUGH ${liveDate}`, `完全公开算法 · 实时同步截至 ${liveDate}`);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = C.subtle;
  ctx.font = `500 16.5px ${FONT_MONO}`;
  drawClippedText(ctx, rightTxt, W - 68, fy + 38, 560, 'right');
}

function drawCanvasRadar(ctx, cx, cy, rMax, seriesList, axisFontPx = 20) {
  const labels = getDimLabels();
  const n = 5;
  const zMin = -1.5;
  const zMax = 4.0;
  const mapR = (z) => Math.max(0.05, Math.min(1.0, (z - zMin) / (zMax - zMin))) * rMax;
  const pt = (idx, r) => {
    const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
    return [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
  };

  // Concentric reference rings
  const rings = [-0.5, 0.0, 1.5, 3.0, 4.0];
  for (const zv of rings) {
    const r = mapR(zv);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const [px, py] = pt(i, r);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = zv === 0.0 ? '#94A3B8' : '#DDD8CE';
    ctx.lineWidth = zv === 0.0 ? 2.2 : 1.5;
    ctx.setLineDash(zv === 0.0 ? [6, 5] : []);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Spokes + axis labels (compact & safe from left/right panel boundaries)
  for (let i = 0; i < n; i++) {
    const [x2, y2] = pt(i, rMax);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = '#DDD8CE';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const offset = i === 0 ? 24 : 20;
    const [lx, ly] = pt(i, rMax + offset);
    ctx.fillStyle = C.ink;
    ctx.font = `700 ${axisFontPx}px ${FONT_SANS}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = Math.abs(lx - cx) < 18 ? 'center' : lx > cx ? 'left' : 'right';
    ctx.fillText(labels[i], lx, ly);
  }

  // Data polygons
  for (const s of seriesList) {
    const coords = s.dims.map((z, i) => pt(i, mapR(z)));
    ctx.beginPath();
    coords.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = s.fill;
    ctx.fill();
    ctx.strokeStyle = s.stroke;
    ctx.lineWidth = s.dashed ? 2.8 : 3.5;
    ctx.setLineDash(s.dashed ? [8, 6] : []);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const [x, y] of coords) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = s.stroke;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // White pill Lg Avg (0) on bottom vertical bisector
  const by = cy + mapR(0.0) + 18;
  const lgTxt = L('Lg Avg (0)', '联盟均值 (0)');
  ctx.font = `700 15px ${FONT_MONO}`;
  const tw = ctx.measureText(lgTxt).width + 18;
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  fillRoundRect(ctx, cx - tw / 2, by - 12, tw, 24, 4);
  ctx.fillStyle = C.subtle;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(lgTxt, cx, by);
  ctx.textBaseline = 'alphabetic';
}

function formatCompactRingLines(rm) {
  if (!rm || !rm.length) return [];
  if (rm.length <= 3) {
    return [rm.map(([yr, tm, arch]) => `${yr} ${tm} (${getArchetypeLabel(arch)})`).join(' · ')];
  }
  // Group years by team so 6-to-11 ring icons (Jordan, Kareem, Bill Russell) NEVER truncate!
  const byTeam = new Map();
  const archCounts = new Map();
  for (const [yr, tm, arch] of rm) {
    if (!byTeam.has(tm)) byTeam.set(tm, []);
    byTeam.get(tm).push(`'${String(yr).slice(-2)}`);
    const aLbl = getArchetypeLabel(arch);
    archCounts.set(aLbl, (archCounts.get(aLbl) || 0) + 1);
  }
  const line1 = [...byTeam.entries()]
    .map(([tm, yrs]) => `${tm}: ${yrs.join('·')}`)
    .join('  |  ');
  const line2 = `${L('Context Breakdown', '含金量类型')}: ` + [...archCounts.entries()]
    .map(([aLbl, cnt]) => `${cnt}× ${aLbl}`)
    .join(' · ');
  return [line1, line2];
}

/* ===================================================
   MODE 1: PLAYER DOSSIER SHARE CARD (1080 × 1350)
   =================================================== */
export async function generatePlayerShareCardDataUrl(p, state) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const tm = getEffectiveTimelineMeta(state);
  const scopeLbl = tm.timeYear
    ? L(`AS OF ${tm.timeYear}`, `时间轴 · ${tm.timeYear}`)
    : (state.scope === 'alltime' ? L('ALL-TIME SCOPE', '历史全时代榜') : L('POST-MERGER 1976+', '合并后现代榜'));
  drawBasePosterFrame(ctx, scopeLbl, state);

  const dispName = playerDisplayName(p);
  const effTo = p._to || p.to;
  const effSn = p._sn || p.sn;
  const abShare = state.weights?.ability_share ?? 0.6;
  const hnShare = state.weights?.honors_share ?? 0.4;

  // Optional CORS-safe Passport Portrait (86×104) on left of header
  const portraitImg = await loadCanvasHeadshot(p, { maxYear: tm.timeYear || null });
  const hasPortrait = drawCanvasPortrait(ctx, portraitImg, 68, 174, 86, 104, {
    radius: 8,
    borderColor: p._rank === 1 ? C.red : C.blue,
    accentColor: p._rank === 1 ? C.red : C.blue,
  });
  const textStartX = hasPortrait ? 172 : 68;
  const maxNameW = hasPortrait ? 430 : 540;

  // Rank Badge
  ctx.textAlign = 'left';
  ctx.fillStyle = p._rank === 1 ? C.red : C.blue;
  ctx.font = `800 84px ${FONT_DISPLAY}`;
  const rkStr = `#${p._rank}`;
  ctx.fillText(rkStr, textStartX, 246);
  const rkW = ctx.measureText(rkStr).width;

  // Player Name
  ctx.fillStyle = C.ink;
  ctx.font = isZh() ? `800 48px ${FONT_SANS}` : `800 60px ${FONT_DISPLAY}`;
  drawClippedText(ctx, dispName, textStartX + rkW + 18, 230, maxNameW, 'left');

  // Subtitle (dynamically fill available width up to right PSI numeral)
  ctx.fillStyle = C.muted;
  ctx.font = `500 18.5px ${FONT_MONO}`;
  const subTxt = `${p.pos} · ${p.fr}–${effTo} (${effSn}${L('y', '季')}) · ${p.ppg.toFixed(1)} / ${p.rpg.toFixed(1)} / ${p.apg.toFixed(1)}`;
  const subMaxW = Math.max(460, W - 275 - (textStartX + rkW + 18));
  drawClippedText(ctx, subTxt, textStartX + rkW + 18, 266, subMaxW, 'left');

  // Right Giant PSI Numeral
  ctx.textAlign = 'right';
  ctx.fillStyle = C.ink;
  ctx.font = `800 94px ${FONT_DISPLAY}`;
  ctx.fillText(p._psi.toFixed(2), W - 68, 246);
  ctx.fillStyle = C.subtle;
  ctx.font = `700 17px ${FONT_MONO}`;
  const pctStr = p._pct !== undefined
    ? (isZh() ? `综合 PSI · 历史 ${p._pct.toFixed(1)}% 分位` : `PSI SCORE · ${p._pct.toFixed(1)}TH PCT`)
    : 'PSI SCORE';
  ctx.fillText(pctStr, W - 68, 274);

  // Proportional Ability (Blue) + Honors (Red) Split Bar
  const barX = 68;
  const barY = 302;
  const barW = W - 136;
  const barH = 16;
  ctx.fillStyle = C.surfaceAlt;
  fillRoundRect(ctx, barX, barY, barW, barH, 4);
  const abW = Math.max(0, Math.min(barW, (p._ab * abShare / 100) * barW));
  const hnW = Math.max(0, Math.min(barW - abW, (p._hn * hnShare / 100) * barW));
  ctx.fillStyle = C.blue;
  fillRoundRect(ctx, barX, barY, abW, barH, 4);
  ctx.fillStyle = C.red;
  fillRoundRect(ctx, barX + abW + 3, barY, Math.max(0, hnW - 3), barH, 4);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.blue;
  ctx.font = `700 18px ${FONT_MONO}`;
  ctx.fillText(`${L('ABILITY', '球场硬实力')} (${Math.round(abShare * 100)}%): ${p._ab.toFixed(1)}`, barX, barY + 42);
  ctx.textAlign = 'right';
  ctx.fillStyle = C.red;
  ctx.fillText(`${L('HONORS', '官方荣誉')} (${Math.round(hnShare * 100)}%): ${p._hn.toFixed(1)}`, W - 68, barY + 42);

  // 4-Column Architectural KPI Strip
  const kpiY = 368;
  const kpiH = 112;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, kpiY, W - 136, kpiH, 6);
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1.5;
  strokeRoundRect(ctx, 68, kpiY, W - 136, kpiH, 6);

  const poElevTxt = p._poElevQual && p._poElev !== null ? `${p._poElev >= 0 ? '+' : ''}${p._poElev.toFixed(2)}` : '–';
  const poElevCol = p._poElevQual && p._poElev >= 0.25 ? C.green : (p._poElevQual && p._poElev <= -0.25 ? C.red : C.ink);
  const kpis = [
    [L('7-YR PRIME', '7年巅峰核'), p._pk.toFixed(1), C.blue],
    [L('LONGEVITY', '生涯累积'), p._cm.toFixed(1), C.blue],
    [L('CONSISTENCY', '贝叶斯稳定'), p._mn.toFixed(1), C.blue],
    [L('PLAYOFF ELEV.', '季后赛跃升'), poElevTxt, poElevCol],
  ];
  const colW = (W - 136) / 4;
  kpis.forEach(([lbl, val, col], idx) => {
    const cx = 68 + colW * idx + colW / 2;
    if (idx > 0) {
      ctx.fillStyle = C.border;
      ctx.fillRect(68 + colW * idx, kpiY + 20, 1.5, kpiH - 40);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = C.subtle;
    ctx.font = `700 16px ${FONT_MONO}`;
    ctx.fillText(lbl, cx, kpiY + 35);
    ctx.fillStyle = col;
    ctx.font = `800 48px ${FONT_DISPLAY}`;
    ctx.fillText(val, cx, kpiY + 90);
  });

  // 5-Dimension Orthogonal Skill Radar Stage
  const radarCardY = 504;
  const radarCardH = 472;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, radarCardY, W - 136, radarCardH, 6);
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1.5;
  strokeRoundRect(ctx, 68, radarCardY, W - 136, radarCardH, 6);
  ctx.fillStyle = C.ink;
  ctx.fillRect(68, radarCardY, W - 136, 3);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillText(L('5-DIMENSION ORTHOGONAL SKILL PROFILE (SD)', '五维正交时代校准能力画像（标准差 SD）'), 94, radarCardY + 38);

  ctx.textAlign = 'right';
  ctx.font = `700 17px ${FONT_SANS}`;
  ctx.fillStyle = C.blue;
  ctx.fillText(`● ${L('Peak-5', '巅峰 5 季')}`, W - 210, radarCardY + 36);
  ctx.fillStyle = C.subtle;
  ctx.fillText(`◌ ${L('Career', '完整生涯')}`, W - 94, radarCardY + 36);

  drawCanvasRadar(ctx, W / 2, radarCardY + 266, 158, [
    { dims: p.pd || [0, 0, 0, 0, 0], stroke: C.blue, fill: 'rgba(29, 66, 138, 0.17)', dashed: false },
    { dims: p.cd || [0, 0, 0, 0, 0], stroke: '#64748B', fill: 'rgba(100, 116, 139, 0.09)', dashed: true },
  ], 19);

  // Trophy & Honors Archival Ledger Band (2-line zero-truncation championship summary!)
  const honY = 998;
  const honH = 224;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, honY, W - 136, honH, 6);
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1.5;
  strokeRoundRect(ctx, 68, honY, W - 136, honH, 6);
  ctx.fillStyle = C.red;
  ctx.fillRect(68, honY, W - 136, 3);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillText(L('OFFICIAL HONORS & CHAMPIONSHIP RESUME', '官方荣誉与总冠军含金量履历'), 94, honY + 36);
  ctx.textAlign = 'right';
  ctx.fillStyle = C.subtle;
  ctx.font = `700 17px ${FONT_MONO}`;
  ctx.fillText(`${L('CALIBRATED RAW', '校准荣誉分')}: ${(p._hraw || 0).toFixed(1)}`, W - 94, honY + 35);

  const h = p.h || {};
  const trophies = [
    [L('RINGS', '总冠军'), p._rings || 0, C.red],
    ['FMVP', p._fmvp || 0, C.goldText],
    ['MVP', p._mvp || 0, C.blue],
    ['DPOY', h.dpoy || 0, C.ink],
    [L('ALL-NBA 1ST', '最佳一阵'), h.all_nba_1 || 0, C.blue],
    [L('ALL-STAR', '全明星'), h.all_star_cnt || Math.round(h.all_star || 0), C.ink],
  ];
  const tColW = (W - 188) / 6;
  trophies.forEach(([lbl, cnt, col], idx) => {
    const cx = 94 + tColW * idx + tColW / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = col;
    ctx.font = `800 44px ${FONT_DISPLAY}`;
    ctx.fillText(String(cnt), cx, honY + 96);
    ctx.fillStyle = C.subtle;
    ctx.font = `700 15px ${FONT_MONO}`;
    ctx.fillText(lbl, cx, honY + 124);
  });

  const maxYr = tm.timeYear;
  const rm = (p.rm || []).filter((x) => !maxYr || x[0] <= maxYr);
  const ringLines = formatCompactRingLines(rm);
  ctx.textAlign = 'left';
  if (ringLines.length === 1) {
    ctx.fillStyle = C.muted;
    ctx.font = `600 17px ${FONT_MONO}`;
    drawClippedText(ctx, ringLines[0], 94, honY + 178, W - 188, 'left');
  } else if (ringLines.length >= 2) {
    ctx.fillStyle = C.ink;
    ctx.font = `700 17px ${FONT_MONO}`;
    drawClippedText(ctx, ringLines[0], 94, honY + 168, W - 188, 'left');
    ctx.fillStyle = C.muted;
    ctx.font = `600 16px ${FONT_SANS}`;
    drawClippedText(ctx, ringLines[1], 94, honY + 198, W - 188, 'left');
  } else {
    ctx.fillStyle = C.muted;
    ctx.font = `600 16.5px ${FONT_SANS}`;
    drawClippedText(ctx, L('Full-career official NBA.com & ABA awards calibrated by era competition & annual award pool.', '完整生涯 NBA 官方与 ABA 奖项，已按时代竞争度与逐季奖项池客观校准。'), 94, honY + 178, W - 188, 'left');
  }

  drawFooterStamp(ctx, state);
  return canvas.toDataURL('image/png');
}

/* ===================================================
   MODE 2: HEAD-TO-HEAD VERDICT SHARE CARD (1080 × 1350)
   =================================================== */
export async function generateH2HShareCardDataUrl(pA, pB, state) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const scopeLbl = state.scope === 'alltime'
    ? L('HEAD-TO-HEAD · ALL-TIME', '球星对比 · 全历史')
    : L('HEAD-TO-HEAD · 1976+', '球星对比 · 合并后');
  drawBasePosterFrame(ctx, scopeLbl, state);

  const nA = playerDisplayName(pA);
  const nB = playerDisplayName(pB);
  const sA = playerShortName(pA);
  const sB = playerShortName(pB);
  const verdict = computeH2HVerdict(pA, pB, state.weights, state.benchmarks);

  // Broadcast Tale-of-the-Tape Split Banner
  const topY = 172;
  const cardW = (W - 136 - 24) / 2;
  const cardH = 178;

  // Preload CORS-safe H2H portraits in parallel
  const h2hMaxYr = getEffectiveTimelineMeta(state).timeYear || null;
  const [imgA, imgB] = await Promise.all([
    loadCanvasHeadshot(pA, { maxYear: h2hMaxYr }),
    loadCanvasHeadshot(pB, { maxYear: h2hMaxYr }),
  ]);

  // Blue Player A Box
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, topY, cardW, cardH, 6);
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1.5;
  strokeRoundRect(ctx, 68, topY, cardW, cardH, 6);
  ctx.fillStyle = C.blue;
  ctx.fillRect(68, topY, cardW, 5);

  const hasImgA = drawCanvasPortrait(ctx, imgA, 86, topY + 22, 72, 88, {
    radius: 6,
    borderColor: C.blue,
  });
  const aTxtX = hasImgA ? 172 : 90;

  ctx.textAlign = 'left';
  ctx.fillStyle = C.blue;
  ctx.font = `800 32px ${FONT_DISPLAY}`;
  ctx.fillText(`#${pA._rank}`, aTxtX, topY + 48);
  ctx.fillStyle = C.ink;
  ctx.font = isZh() ? `800 30px ${FONT_SANS}` : `800 36px ${FONT_DISPLAY}`;
  drawClippedText(ctx, nA, aTxtX, topY + 92, cardW - (aTxtX - 68) - 22, 'left');
  ctx.fillStyle = C.muted;
  ctx.font = `500 16px ${FONT_MONO}`;
  ctx.fillText(`${pA.pos} · ${pA.fr}–${pA._to || pA.to}`, 90, topY + 148);
  ctx.fillStyle = C.blue;
  ctx.font = `800 48px ${FONT_DISPLAY}`;
  ctx.textAlign = 'right';
  ctx.fillText(pA._psi.toFixed(2), 68 + cardW - 22, topY + 54);
  ctx.fillStyle = C.subtle;
  ctx.font = `700 14px ${FONT_MONO}`;
  ctx.fillText(`AB ${pA._ab.toFixed(1)} · HN ${pA._hn.toFixed(1)}`, 68 + cardW - 22, topY + 158);

  // Red Player B Box
  const bX = 68 + cardW + 24;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, bX, topY, cardW, cardH, 6);
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1.5;
  strokeRoundRect(ctx, bX, topY, cardW, cardH, 6);
  ctx.fillStyle = C.red;
  ctx.fillRect(bX, topY, cardW, 5);

  const hasImgB = drawCanvasPortrait(ctx, imgB, bX + 18, topY + 22, 72, 88, {
    radius: 6,
    borderColor: C.red,
  });
  const bTxtX = hasImgB ? bX + 104 : bX + 22;

  ctx.textAlign = 'left';
  ctx.fillStyle = C.red;
  ctx.font = `800 32px ${FONT_DISPLAY}`;
  ctx.fillText(`#${pB._rank}`, bTxtX, topY + 48);
  ctx.fillStyle = C.ink;
  ctx.font = isZh() ? `800 30px ${FONT_SANS}` : `800 36px ${FONT_DISPLAY}`;
  drawClippedText(ctx, nB, bTxtX, topY + 92, bX + cardW - bTxtX - 22, 'left');
  ctx.fillStyle = C.muted;
  ctx.font = `500 16px ${FONT_MONO}`;
  ctx.fillText(`${pB.pos} · ${pB.fr}–${pB._to || pB.to}`, bX + 22, topY + 148);
  ctx.fillStyle = C.red;
  ctx.font = `800 48px ${FONT_DISPLAY}`;
  ctx.textAlign = 'right';
  ctx.fillText(pB._psi.toFixed(2), bX + cardW - 22, topY + 54);
  ctx.fillStyle = C.subtle;
  ctx.font = `700 14px ${FONT_MONO}`;
  ctx.fillText(`AB ${pB._ab.toFixed(1)} · HN ${pB._hn.toFixed(1)}`, bX + cardW - 22, topY + 158);

  // Center VS medallion
  ctx.beginPath();
  ctx.arc(W / 2, topY + cardH / 2, 26, 0, Math.PI * 2);
  ctx.fillStyle = C.ink;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 22px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VS', W / 2, topY + cardH / 2 + 1);
  ctx.textBaseline = 'alphabetic';

  // Automated Formula Verdict & Tug-of-War Differential Bars (clipped labels & owner tags!)
  const vY = 374;
  const vH = 228;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, vY, W - 136, vH, 6);
  ctx.strokeStyle = C.border;
  strokeRoundRect(ctx, 68, vY, W - 136, vH, 6);
  ctx.fillStyle = verdict.aWins ? C.blue : C.red;
  ctx.fillRect(68, vY, 6, vH);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = isZh() ? `800 24px ${FONT_SANS}` : `800 28px ${FONT_DISPLAY}`;
  drawClippedText(ctx, `${L('FORMULA VERDICT:', '公式裁决：')} ${verdict.headline}`, 94, vY + 42, W - 190, 'left');

  const maxAbs = Math.max(2.0, ...verdict.parts.map((pt) => Math.abs(pt.val)));
  const bGridW = (W - 188 - 20) / 2;
  verdict.parts.slice(0, 4).forEach((pt, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const px = 94 + col * (bGridW + 20);
    const py = vY + 70 + row * 72;
    const isA = pt.val >= 0;
    const fillCol = Math.abs(pt.val) < 0.02 ? '#94A3B8' : isA ? C.blue : C.red;
    const ownerTag = Math.abs(pt.val) < 0.02 ? L('Even', '持平') : isA ? `${sA} +${pt.val.toFixed(2)}` : `${sB} +${Math.abs(pt.val).toFixed(2)}`;

    ctx.fillStyle = C.muted;
    ctx.font = `700 16.5px ${FONT_SANS}`;
    drawClippedText(ctx, pt.label, px, py + 14, bGridW * 0.54, 'left');
    ctx.fillStyle = fillCol;
    ctx.font = `700 16.5px ${FONT_MONO}`;
    drawClippedText(ctx, ownerTag, px + bGridW, py + 14, bGridW * 0.44, 'right');

    ctx.fillStyle = C.surfaceAlt;
    fillRoundRect(ctx, px, py + 26, bGridW, 14, 3);
    const half = bGridW / 2;
    const wBar = Math.min(half - 2, (Math.abs(pt.val) / maxAbs) * (half - 2));
    ctx.fillStyle = fillCol;
    fillRoundRect(ctx, isA ? px + half - wBar : px + half, py + 26, wBar, 14, 2);
    ctx.fillStyle = '#64748B';
    ctx.fillRect(px + half - 1, py + 24, 2, 18);
  });

  // Lower Split: Left = Peak 5-Skill Radar Overlay (compact rMax=114 so "Rebounding" never clips!) | Right = Key Stat Face-Off
  const lowY = 626;
  const lowH = 592;
  const leftW = 508;
  const rightW = W - 136 - leftW - 20;
  const rightX = 68 + leftW + 20;

  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, lowY, leftW, lowH, 6);
  ctx.strokeStyle = C.border;
  strokeRoundRect(ctx, 68, lowY, leftW, lowH, 6);
  ctx.fillStyle = C.ink;
  ctx.fillRect(68, lowY, leftW, 3);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillText(L('PEAK 5-SKILL OVERLAY', '巅峰五维能力叠加'), 90, lowY + 40);

  drawCanvasRadar(ctx, 68 + leftW / 2 + 8, lowY + 306, 114, [
    { dims: pA.pd || [0, 0, 0, 0, 0], stroke: C.blue, fill: 'rgba(29, 66, 138, 0.18)', dashed: false },
    { dims: pB.pd || [0, 0, 0, 0, 0], stroke: C.red, fill: 'rgba(200, 16, 46, 0.18)', dashed: false },
  ], 16.5);

  ctx.textAlign = 'center';
  ctx.font = `700 18px ${FONT_SANS}`;
  ctx.fillStyle = C.blue;
  drawClippedText(ctx, `● ${sA}`, 68 + leftW * 0.28, lowY + lowH - 28, leftW * 0.44, 'center');
  ctx.fillStyle = C.red;
  drawClippedText(ctx, `● ${sB}`, 68 + leftW * 0.72, lowY + lowH - 28, leftW * 0.44, 'center');

  // Stat Comparison Table Panel
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, rightX, lowY, rightW, lowH, 6);
  ctx.strokeStyle = C.border;
  strokeRoundRect(ctx, rightX, lowY, rightW, lowH, 6);
  ctx.fillStyle = C.ink;
  ctx.fillRect(rightX, lowY, rightW, 3);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillText(L('CORE METRICS', '核心指标对比'), rightX + 22, lowY + 40);

  const cmpRows = [
    [L('Total PSI', '综合 PSI'), pA._psi.toFixed(2), pB._psi.toFixed(2), pA._psi - pB._psi],
    [L('Ability', '球场硬实力'), pA._ab.toFixed(1), pB._ab.toFixed(1), pA._ab - pB._ab],
    [L('7-Yr Prime', '7年巅峰核'), pA._pk.toFixed(1), pB._pk.toFixed(1), pA._pk - pB._pk],
    [L('Longevity', '生涯累积'), pA._cm.toFixed(1), pB._cm.toFixed(1), pA._cm - pB._cm],
    [L('Honors', '官方荣誉'), pA._hn.toFixed(1), pB._hn.toFixed(1), pA._hn - pB._hn],
    [L('Rings', '总冠军'), String(pA._rings), String(pB._rings), pA._rings - pB._rings],
    ['FMVP / MVP', `${pA._fmvp} / ${pA._mvp}`, `${pB._fmvp} / ${pB._mvp}`, (pA._fmvp + pA._mvp) - (pB._fmvp + pB._mvp)],
    [L('All-NBA 1st', '最佳一阵'), String(pA.h?.all_nba_1 || 0), String(pB.h?.all_nba_1 || 0), (pA.h?.all_nba_1 || 0) - (pB.h?.all_nba_1 || 0)],
    ['PPG', pA.ppg.toFixed(1), pB.ppg.toFixed(1), pA.ppg - pB.ppg],
  ];

  ctx.font = `700 16px ${FONT_MONO}`;
  ctx.fillStyle = C.blue;
  drawClippedText(ctx, sA, rightX + rightW - 114, lowY + 76, 94, 'right');
  ctx.fillStyle = C.red;
  drawClippedText(ctx, sB, rightX + rightW - 20, lowY + 76, 94, 'right');
  ctx.fillStyle = C.border;
  ctx.fillRect(rightX + 20, lowY + 86, rightW - 40, 1.5);

  cmpRows.forEach(([lbl, va, vb, diff], idx) => {
    const ry = lowY + 124 + idx * 51;
    if (idx > 0) {
      ctx.fillStyle = '#EFECE5';
      ctx.fillRect(rightX + 20, ry - 32, rightW - 40, 1);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = C.muted;
    ctx.font = `600 17.5px ${FONT_SANS}`;
    drawClippedText(ctx, lbl, rightX + 22, ry, rightW - 220, 'left');

    ctx.textAlign = 'right';
    ctx.font = `${diff > 0.001 ? '800' : '500'} 19.5px ${FONT_MONO}`;
    ctx.fillStyle = diff > 0.001 ? C.blue : C.text;
    ctx.fillText(va, rightX + rightW - 114, ry);

    ctx.font = `${diff < -0.001 ? '800' : '500'} 19.5px ${FONT_MONO}`;
    ctx.fillStyle = diff < -0.001 ? C.red : C.text;
    ctx.fillText(vb, rightX + rightW - 20, ry);
  });

  drawFooterStamp(ctx, state);
  return canvas.toDataURL('image/png');
}

/* ===================================================
   MODE 3: 8v8 SIMULATION MATCHUP / SERIES POSTER (1080 × 1350)
   =================================================== */
export async function generateSimMatchupShareCardDataUrl(simPayload, state) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const rsObj = getRuleset(simPayload.ruleset || 'neutral');
  const rsLbl = isZh() ? rsObj.zh : rsObj.en;
  drawBasePosterFrame(ctx, L('8v8 SIMULATION LAB', '8人轮换模拟实验室'), state);

  const { nameA, nameB, evalA, evalB, odds, lastSeries, lastMC } = simPayload;
  const pA = lastMC ? lastMC.winPctA : (odds ? odds.seriesA * 100 : 50);
  const pB = 100 - pA;

  // Top Matchup Split Cards
  const topY = 172;
  const colW = (W - 136 - 24) / 2;
  const headH = 160;
  [
    { x: 68, name: nameA, ev: evalA, pct: pA, col: C.blue, side: L('TEAM BLUE', '蓝队 A') },
    { x: 68 + colW + 24, name: nameB, ev: evalB, pct: pB, col: C.red, side: L('TEAM RED', '红队 B') },
  ].forEach((tm) => {
    ctx.fillStyle = C.surface;
    fillRoundRect(ctx, tm.x, topY, colW, headH, 6);
    ctx.strokeStyle = C.border;
    ctx.lineWidth = 1.5;
    strokeRoundRect(ctx, tm.x, topY, colW, headH, 6);
    ctx.fillStyle = tm.col;
    ctx.fillRect(tm.x, topY, colW, 5);

    ctx.fillStyle = tm.col;
    ctx.font = `700 15px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(tm.side, tm.x + 20, topY + 32);

    ctx.fillStyle = C.ink;
    ctx.font = isZh() ? `800 28px ${FONT_SANS}` : `800 34px ${FONT_DISPLAY}`;
    drawClippedText(ctx, tm.name, tm.x + 20, topY + 74, colW - 140, 'left');

    ctx.textAlign = 'right';
    ctx.fillStyle = tm.col;
    ctx.font = `800 50px ${FONT_DISPLAY}`;
    ctx.fillText(`${tm.pct.toFixed(1)}%`, tm.x + colW - 20, topY + 66);

    ctx.textAlign = 'left';
    ctx.fillStyle = C.muted;
    ctx.font = `600 16px ${FONT_MONO}`;
    const nr = tm.ev ? `${tm.ev.netRtg >= 0 ? '+' : ''}${tm.ev.netRtg.toFixed(1)}` : '—';
    ctx.fillText(
      `${L('PWR', '战力')} ${tm.ev ? tm.ev.powerRating.toFixed(1) : '—'} · ${L('NET', '净效率')} ${nr} · ${L('BENCH', '替补')} ${tm.ev ? tm.ev.benchRating.toFixed(0) : '—'}`,
      tm.x + 20,
      topY + 114
    );
    ctx.fillStyle = C.subtle;
    ctx.font = `500 15px ${FONT_MONO}`;
    ctx.fillText(
      `${L('8-MAN PSI', '8人总PSI')}: ${tm.ev ? tm.ev.totalPsi.toFixed(1) : '—'} · ${L('CHEM', '化学')}: ${tm.ev ? (tm.ev.fitScore >= 0 ? '+' : '') + tm.ev.fitScore.toFixed(1) : '—'}`,
      tm.x + 20,
      topY + 140
    );
  });

  // Win Probability / Series Result Strip
  const barY = 352;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, barY, W - 136, 118, 6);
  ctx.strokeStyle = C.border;
  strokeRoundRect(ctx, 68, barY, W - 136, 118, 6);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `800 22px ${FONT_DISPLAY}`;
  const headline = lastSeries
    ? `${L('BEST-OF-7 RESULT:', '7场模拟赛果：')} ${lastSeries.winnerSide === 'A' ? nameA : nameB} ${L('wins', '胜出')} ${Math.max(lastSeries.wA, lastSeries.wB)}–${Math.min(lastSeries.wA, lastSeries.wB)}`
    : lastMC
      ? L(`1,000-SERIES MONTE CARLO ODDS`, `1,000 轮蒙特卡洛胜率测算`)
      : L('PRE-SERIES 7-GAME WIN PROBABILITY', '赛前七场系列赛胜率预测');
  drawClippedText(ctx, headline, 92, barY + 36, W - 360, 'left');

  ctx.textAlign = 'right';
  ctx.fillStyle = C.subtle;
  ctx.font = `700 15px ${FONT_MONO}`;
  drawClippedText(ctx, rsLbl, W - 92, barY + 35, 240, 'right');

  // Split meter
  const mX = 92;
  const mW = W - 184;
  const mY = barY + 54;
  const aW = Math.max(30, Math.min(mW - 30, (pA / 100) * mW));
  ctx.fillStyle = C.blue;
  fillRoundRect(ctx, mX, mY, aW - 2, 20, 4);
  ctx.fillStyle = C.red;
  fillRoundRect(ctx, mX + aW + 2, mY, mW - aW - 2, 20, 4);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.muted;
  ctx.font = `600 16px ${FONT_SANS}`;
  const subBarTxt = lastSeries?.mvp
    ? `${L('Series MVP', '系列赛 MVP')}: ${playerDisplayName(lastSeries.mvp.player)} (${lastSeries.mvp.ppg} PPG / ${lastSeries.mvp.rpg} RPG / ${lastSeries.mvp.apg} APG)`
    : `${L('Projected Game Spread', '预计单场分差')}: ${odds && Number.isFinite(odds.margin) ? (odds.margin >= 0 ? `${nameA} +${odds.margin.toFixed(1)}` : `${nameB} +${Math.abs(odds.margin).toFixed(1)}`) : '—'}`;
  drawClippedText(ctx, subBarTxt, 92, barY + 102, W - 184, 'left');

  // Preload all 16 roster portraits in parallel keyed by `${id}|${ver}|${tm}` so duplicate multi-era stars never collide!
  const simRosterNorms = [...(simPayload.teamA || []), ...(simPayload.teamB || [])]
    .map((e) => normalizeSlotEntry(e))
    .filter((e) => e?.id);
  const simByKey = new Map();
  for (const e of simRosterNorms) {
    const key = portraitCacheKey(e.id, e.ver, e.tm);
    if (!simByKey.has(key)) simByKey.set(key, e);
  }
  const simImgEntries = await Promise.all(
    [...simByKey.entries()].map(async ([key, e]) => [key, await loadCanvasHeadshot(e.id, { ver: e.ver, tm: e.tm || null, byId: state.byId })])
  );
  const simImgMap = new Map(simImgEntries);

  // Side-by-side 8-Man Roster Cards (Starters + Bench)
  const rY = 492;
  const rH = 724;
  [
    { x: 68, title: `${nameA} ${L('(8-MAN)', '（8人）')}`, roster: simPayload.teamA, col: C.blue },
    { x: 68 + colW + 24, title: `${nameB} ${L('(8-MAN)', '（8人）')}`, roster: simPayload.teamB, col: C.red },
  ].forEach((side) => {
    ctx.fillStyle = C.surface;
    fillRoundRect(ctx, side.x, rY, colW, rH, 6);
    ctx.strokeStyle = C.border;
    strokeRoundRect(ctx, side.x, rY, colW, rH, 6);
    ctx.fillStyle = side.col;
    ctx.fillRect(side.x, rY, colW, 4);

    ctx.textAlign = 'left';
    ctx.fillStyle = C.ink;
    ctx.font = `800 22px ${FONT_DISPLAY}`;
    drawClippedText(ctx, side.title, side.x + 20, rY + 38, colW - 40, 'left');

    SLOTS_8MAN.forEach((slot, idx) => {
      const rowY = rY + 76 + idx * 78;
      if (idx === 5) {
        ctx.fillStyle = C.border;
        ctx.fillRect(side.x + 20, rowY - 28, colW - 40, 2);
      } else if (idx > 0) {
        ctx.fillStyle = '#EFECE5';
        ctx.fillRect(side.x + 20, rowY - 24, colW - 40, 1);
      }
      const entry = normalizeSlotEntry(side.roster?.[idx]);
      const inst = resolvePlayerInstance(entry, state.byId);
      const isBench = idx >= 5;

      // Slot badge
      ctx.fillStyle = isBench ? C.surfaceAlt : (side.col === C.blue ? C.blueSoft : C.redSoft);
      fillRoundRect(ctx, side.x + 20, rowY - 12, 48, 34, 4);
      ctx.fillStyle = isBench ? C.subtle : side.col;
      ctx.font = `800 15px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(slot, side.x + 44, rowY + 5);
      ctx.textBaseline = 'alphabetic';

      // Mini passport portrait (40×48) keyed by exact `${id}|${ver}|${tm}`
      const pImg = inst ? simImgMap.get(portraitCacheKey(entry?.id || inst.player.id, entry?.ver, entry?.tm)) : null;
      const drewAv = drawCanvasPortrait(ctx, pImg, side.x + 76, rowY - 18, 40, 48, {
        radius: 5,
        borderColor: C.border,
      });
      const nmX = drewAv ? side.x + 126 : side.x + 80;

      // Player Name + Version
      ctx.textAlign = 'left';
      ctx.fillStyle = C.ink;
      ctx.font = isZh() ? `700 20px ${FONT_SANS}` : `700 22px ${FONT_DISPLAY}`;
      const nm = inst ? playerDisplayName(inst.player) : '—';
      drawClippedText(ctx, nm, nmX, rowY + 7, side.x + colW - nmX - 78, 'left');

      ctx.fillStyle = C.subtle;
      ctx.font = `500 13.5px ${FONT_MONO}`;
      const verTag = inst ? `${inst.verLabel || L('Prime-7', '7年巅峰')} · ${inst.player.pos} · #${inst.player._rank}` : '';
      drawClippedText(ctx, verTag, nmX, rowY + 30, side.x + colW - nmX - 78, 'left');

      // PSI Cost
      ctx.textAlign = 'right';
      ctx.fillStyle = side.col;
      ctx.font = `800 24px ${FONT_DISPLAY}`;
      ctx.fillText(inst ? inst.psiCost.toFixed(1) : '—', side.x + colW - 20, rowY + 14);
    });
  });

  drawFooterStamp(ctx, state);
  return canvas.toDataURL('image/png');
}

/* ===================================================
   MODE 4: PLAYOFF BRACKET CHAMPION POSTER (1080 × 1350)
   =================================================== */
export async function generateBracketChampShareCardDataUrl(bracket, state) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  drawBasePosterFrame(ctx, L('PLAYOFF BRACKET CHAMPION', '季后赛模拟总冠军'), state);

  const champ = bracket.champion;
  const team = champ.team;
  const fmvp = bracket.finalsMvp;

  // Gold Championship Hero Card (with Finals MVP Passport Portrait)
  const fmvpImg = fmvp?.player ? await loadCanvasHeadshot(fmvp.player, { ver: fmvp.ver ?? null }) : null;
  const heroY = 172;
  const heroH = 216;
  ctx.fillStyle = C.goldSoft;
  fillRoundRect(ctx, 68, heroY, W - 136, heroH, 8);
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 2.5;
  strokeRoundRect(ctx, 68, heroY, W - 136, heroH, 8);

  const drewFmvp = drawCanvasPortrait(ctx, fmvpImg, 96, heroY + 46, 94, 114, {
    radius: 8,
    borderColor: C.gold,
    accentColor: C.gold,
  });
  const hCenterX = drewFmvp ? W / 2 + 48 : W / 2;
  const hMaxW = drewFmvp ? W - 310 : W - 190;

  ctx.textAlign = 'center';
  ctx.fillStyle = C.goldText;
  ctx.font = `800 20px ${FONT_MONO}`;
  ctx.fillText(L('🏆 SIMULATED NBA PLAYOFF CHAMPION', '🏆 模拟季后赛总冠军'), hCenterX, heroY + 42);

  ctx.fillStyle = C.ink;
  ctx.font = isZh() ? `800 50px ${FONT_SANS}` : `800 62px ${FONT_DISPLAY}`;
  drawClippedText(ctx, team.fullName || team.name, hCenterX, heroY + 114, hMaxW, 'center');

  ctx.fillStyle = C.muted;
  ctx.font = `700 19px ${FONT_MONO}`;
  drawClippedText(
    ctx,
    `${L('SEED', '种子')} #${champ.seed} · ${team.conf === 'E' ? L('EASTERN CONF.', '东部联盟') : L('WESTERN CONF.', '西部联盟')} · ${L('8-MAN BEST-OF-7 KNOCKOUT', '8人轮换七场四胜制')}`,
    hCenterX,
    heroY + 158,
    hMaxW,
    'center'
  );

  if (fmvp) {
    ctx.fillStyle = C.blue;
    ctx.font = `700 20px ${FONT_SANS}`;
    drawClippedText(
      ctx,
      `${L('Finals MVP', '总决赛 MVP')}: ${playerDisplayName(fmvp.player)} ${fmvp.verLabel || ''}  (${fmvp.ppg} PPG / ${fmvp.rpg} RPG / ${fmvp.apg} APG)`,
      hCenterX,
      heroY + 194,
      hMaxW,
      'center'
    );
  }

  // Path to the Title (all series involving champion)
  const pathY = 412;
  const pathH = 290;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, pathY, W - 136, pathH, 6);
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1.5;
  strokeRoundRect(ctx, 68, pathY, W - 136, pathH, 6);
  ctx.fillStyle = C.ink;
  ctx.fillRect(68, pathY, W - 136, 3);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillText(L('CHAMPIONSHIP ROAD (ROUND-BY-ROUND)', '夺冠之路（逐轮系列赛战绩）'), 94, pathY + 40);

  const champSeries = [];
  for (const rd of bracket.rounds || []) {
    for (const ser of rd.series || []) {
      if (ser.result && (ser.teamA?.team?.id === team.id || ser.teamB?.team?.id === team.id)) {
        const opp = ser.teamA?.team?.id === team.id ? ser.teamB : ser.teamA;
        const wUs = ser.teamA?.team?.id === team.id ? ser.result.wA : ser.result.wB;
        const wOpp = ser.teamA?.team?.id === team.id ? ser.result.wB : ser.result.wA;
        champSeries.push({
          round: rd.key.toUpperCase(),
          oppName: opp ? `#${opp.seed} ${opp.team.name}` : '—',
          score: `${wUs}–${wOpp}`,
          mvp: ser.result.mvp ? `${playerShortName(ser.result.mvp.player)} (${ser.result.mvp.ppg}p)` : '',
        });
      }
    }
  }
  const rdNames = {
    R1: L('1st Round', '首轮'),
    R2: L('Conf. Semis', '分区半决赛'),
    CF: L('Conf. Finals', '分区决赛'),
    FINALS: L('NBA Finals', 'NBA 总决赛'),
  };
  champSeries.forEach((cs, idx) => {
    const ry = pathY + 94 + idx * 52;
    if (idx > 0) {
      ctx.fillStyle = '#EFECE5';
      ctx.fillRect(94, ry - 32, W - 188, 1);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = cs.round === 'FINALS' ? C.goldText : C.blue;
    ctx.font = `800 18px ${FONT_MONO}`;
    ctx.fillText(rdNames[cs.round] || cs.round, 94, ry);

    ctx.fillStyle = C.ink;
    ctx.font = `700 20px ${FONT_SANS}`;
    drawClippedText(ctx, `${L('def.', '击败')} ${cs.oppName}`, 290, ry, 380, 'left');

    ctx.textAlign = 'center';
    ctx.fillStyle = C.green;
    ctx.font = `800 24px ${FONT_DISPLAY}`;
    ctx.fillText(cs.score, 740, ry + 1);

    ctx.textAlign = 'right';
    ctx.fillStyle = C.muted;
    ctx.font = `600 16px ${FONT_MONO}`;
    drawClippedText(ctx, cs.mvp, W - 94, ry, 210, 'right');
  });

  // 8-Man Championship Roster Grid
  const rosY = 726;
  const rosH = 492;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, rosY, W - 136, rosH, 6);
  ctx.strokeStyle = C.border;
  strokeRoundRect(ctx, 68, rosY, W - 136, rosH, 6);
  ctx.fillStyle = C.blue;
  ctx.fillRect(68, rosY, W - 136, 3);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillText(L('8-MAN CHAMPIONSHIP ROTATION', '夺冠核心 8 人轮换名单'), 94, rosY + 40);

  // Preload 8-man championship rotation portraits in parallel
  const champEntries = SLOTS_8MAN.map((_, idx) => normalizeSlotEntry(team.roster?.[idx]));
  const champImgs = await Promise.all(
    champEntries.map((e) => (e?.id ? loadCanvasHeadshot(e.id, { ver: e.ver, tm: e.tm || team.tm || null, byId: state.byId }) : Promise.resolve(null)))
  );

  const cellW = (W - 188 - 20) / 2;
  SLOTS_8MAN.forEach((slot, idx) => {
    const col = idx < 4 ? 0 : 1;
    const row = idx % 4;
    const cx = 94 + col * (cellW + 20);
    const cy = rosY + 84 + row * 98;
    const entry = champEntries[idx];
    const inst = resolvePlayerInstance(entry, state.byId);
    const isBench = idx >= 5;

    ctx.fillStyle = C.bg;
    fillRoundRect(ctx, cx, cy - 16, cellW, 82, 6);
    ctx.strokeStyle = C.border;
    ctx.lineWidth = 1;
    strokeRoundRect(ctx, cx, cy - 16, cellW, 82, 6);

    ctx.fillStyle = isBench ? C.surfaceAlt : C.blueSoft;
    fillRoundRect(ctx, cx + 10, cy + 4, 48, 38, 4);
    ctx.fillStyle = isBench ? C.subtle : C.blue;
    ctx.font = `800 16px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(slot, cx + 34, cy + 23);
    ctx.textBaseline = 'alphabetic';

    const drewC = drawCanvasPortrait(ctx, champImgs[idx], cx + 66, cy - 2, 42, 50, {
      radius: 5,
      borderColor: C.border,
    });
    const txtX = drewC ? cx + 116 : cx + 68;

    ctx.textAlign = 'left';
    ctx.fillStyle = C.ink;
    ctx.font = isZh() ? `700 20px ${FONT_SANS}` : `700 22px ${FONT_DISPLAY}`;
    drawClippedText(ctx, inst ? playerDisplayName(inst.player) : '—', txtX, cy + 22, cellW - (txtX - cx) - 72, 'left');
    ctx.fillStyle = C.subtle;
    ctx.font = `500 14px ${FONT_MONO}`;
    ctx.fillText(inst ? `${inst.verLabel || L('Prime', '巅峰')} · ${inst.player.pos} · #${inst.player._rank}` : '', txtX, cy + 48);

    ctx.textAlign = 'right';
    ctx.fillStyle = C.blue;
    ctx.font = `800 26px ${FONT_DISPLAY}`;
    ctx.fillText(inst ? inst.psiCost.toFixed(1) : '—', cx + cellW - 14, cy + 32);
  });

  drawFooterStamp(ctx, state);
  return canvas.toDataURL('image/png');
}

/* ===================================================
   MODE 5: WHAT-IF CAREER PROJECTION POSTER (1080 × 1350)
   =================================================== */
export async function generateWhatIfShareCardDataUrl(wi, res, baseP, state) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  drawBasePosterFrame(ctx, L('WHAT-IF SANDBOX PROJECTION', '假设推演沙盒预测'), state);

  // Hero Projected Rank + Optional Base Portrait + Name + Projected PSI
  const wiImg = baseP ? await loadCanvasHeadshot(baseP) : null;
  const drewWi = drawCanvasPortrait(ctx, wiImg, 68, 174, 80, 96, {
    radius: 7,
    borderColor: C.blue,
    accentColor: C.blue,
  });
  const wiStartX = drewWi ? 164 : 68;
  ctx.textAlign = 'left';
  ctx.fillStyle = C.blue;
  ctx.font = `800 84px ${FONT_DISPLAY}`;
  const rkTxt = `#${res.estRank}`;
  ctx.fillText(rkTxt, wiStartX, 244);
  const rkW = ctx.measureText(rkTxt).width;

  ctx.fillStyle = C.ink;
  ctx.font = isZh() ? `800 38px ${FONT_SANS}` : `800 44px ${FONT_DISPLAY}`;
  drawClippedText(ctx, wi.name || L('Custom Player', '自定义球员'), wiStartX + rkW + 18, 224, drewWi ? 440 : 540, 'left');
  ctx.fillStyle = C.muted;
  ctx.font = `500 18px ${FONT_MONO}`;
  ctx.fillText(
    `${res.usedSeasons.length} ${L('Seasons Simulated', '个模拟赛季')} · ${L('Projected All-Time Position', '预计历史总榜顺位')}`,
    wiStartX + rkW + 18,
    258
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = C.ink;
  ctx.font = `800 90px ${FONT_DISPLAY}`;
  ctx.fillText(res.psi.toFixed(2), W - 68, 244);
  ctx.fillStyle = C.subtle;
  ctx.font = `700 16px ${FONT_MONO}`;
  ctx.fillText(L('PROJECTED PSI', '推演综合 PSI'), W - 68, 272);

  // Delta Banner vs Real Player (if cloned)
  let nextY = 298;
  if (baseP && baseP._rank) {
    const rkDelta = baseP._rank - res.estRank;
    const psiDelta = res.psi - baseP._psi;
    const isUp = rkDelta > 0 || psiDelta > 0.05;
    const isDn = rkDelta < 0 || psiDelta < -0.05;
    ctx.fillStyle = isUp ? C.greenSoft : isDn ? C.redSoft : C.surface;
    fillRoundRect(ctx, 68, nextY, W - 136, 56, 6);
    ctx.strokeStyle = isUp ? 'rgba(10,107,73,0.35)' : isDn ? 'rgba(200,16,46,0.35)' : C.border;
    ctx.lineWidth = 1.5;
    strokeRoundRect(ctx, 68, nextY, W - 136, 56, 6);

    const rkTag = rkDelta > 0 ? `▲${rkDelta}` : rkDelta < 0 ? `▼${Math.abs(rkDelta)}` : L('No Change', '不变');
    ctx.fillStyle = isUp ? C.green : isDn ? C.red : C.ink;
    ctx.font = `800 22px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${L('REAL', '真实')} #${baseP._rank}  →  ${L('PROJECTED', '推演')} #${res.estRank} (${rkTag})`, 92, nextY + 36);
    ctx.textAlign = 'right';
    ctx.fillText(`${psiDelta >= 0 ? '+' : ''}${psiDelta.toFixed(2)} PSI`, W - 92, nextY + 36);
    nextY += 74;
  }

  // 3-Col KPI Strip
  const kpiH = 108;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, nextY, W - 136, kpiH, 6);
  ctx.strokeStyle = C.border;
  strokeRoundRect(ctx, 68, nextY, W - 136, kpiH, 6);
  const kpis = [
    [L('ABILITY INDEX', '球场硬实力'), res.abIdx.toFixed(1), `${L('Prm', '峰')} ${res.pkN.toFixed(0)} · ${L('Lon', '累')} ${res.cmN.toFixed(0)} · ${L('Cs', '稳')} ${res.mnN.toFixed(0)}`, C.blue],
    [L('HONORS INDEX', '官方荣誉指数'), res.hnIdx.toFixed(1), `${res.hraw.toFixed(1)} ${L('calibrated raw', '校准原始分')}`, C.red],
    [L('PROJECTED RANK', '推演历史排名'), `#${res.estRank}`, `${L('of', '/')} ${(state.ranked?.length || 5479).toLocaleString()}`, C.ink],
  ];
  const kw = (W - 136) / 3;
  kpis.forEach(([lbl, val, sub, col], i) => {
    const cx = 68 + kw * i + kw / 2;
    if (i > 0) {
      ctx.fillStyle = C.border;
      ctx.fillRect(68 + kw * i, nextY + 18, 1.5, kpiH - 36);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = C.subtle;
    ctx.font = `700 15px ${FONT_MONO}`;
    ctx.fillText(lbl, cx, nextY + 28);
    ctx.fillStyle = col;
    ctx.font = `800 44px ${FONT_DISPLAY}`;
    ctx.fillText(val, cx, nextY + 74);
    ctx.fillStyle = C.muted;
    ctx.font = `500 14px ${FONT_MONO}`;
    ctx.fillText(sub, cx, nextY + 96);
  });
  nextY += kpiH + 22;

  // Mini Canvas Season Trajectory Bar Chart
  const chartH = 220;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, nextY, W - 136, chartH, 6);
  ctx.strokeStyle = C.border;
  strokeRoundRect(ctx, 68, nextY, W - 136, chartH, 6);
  ctx.fillStyle = C.ink;
  ctx.fillRect(68, nextY, W - 136, 3);
  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `800 20px ${FONT_DISPLAY}`;
  ctx.fillText(L('SIMULATED CAREER SEASON CURVE (SEASON A-SCORE)', '推演生涯逐季表现曲线（单季 A 值）'), 92, nextY + 32);

  const aVals = res.aVals || [];
  if (aVals.length) {
    const padX = 96;
    const plotW = W - 192;
    const baseY = nextY + 178;
    const maxA = Math.max(3.5, ...aVals.map((v) => Math.abs(v)));
    const barGap = 4;
    const bw = Math.max(6, Math.min(34, (plotW - barGap * (aVals.length - 1)) / aVals.length));
    const totalBarW = bw * aVals.length + barGap * (aVals.length - 1);
    const startX = padX + (plotW - totalBarW) / 2;

    ctx.fillStyle = C.border;
    ctx.fillRect(padX, baseY, plotW, 1.5);
    aVals.forEach((v, i) => {
      const bh = Math.min(115, (Math.abs(v) / maxA) * 115);
      const bx = startX + i * (bw + barGap);
      ctx.fillStyle = v < 0 ? C.red : C.blue;
      fillRoundRect(ctx, bx, v >= 0 ? baseY - bh : baseY, bw, Math.max(3, bh), 2);
    });
  }
  nextY += chartH + 22;

  // Nearest Historical Neighbors Ladder
  const ladH = H - 122 - nextY;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, nextY, W - 136, ladH, 6);
  ctx.strokeStyle = C.border;
  strokeRoundRect(ctx, 68, nextY, W - 136, ladH, 6);
  ctx.fillStyle = C.blue;
  ctx.fillRect(68, nextY, W - 136, 3);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `800 22px ${FONT_DISPLAY}`;
  ctx.fillText(L('NEAREST HISTORICAL NEIGHBORS', '历史相邻参照顺位'), 92, nextY + 34);

  const rows = [];
  let inserted = false;
  for (const nb of (res.neighbors || []).slice(0, 7)) {
    if (!inserted && nb._rank >= res.estRank) {
      rows.push({ isCustom: true, rk: res.estRank, name: `★ ${wi.name}`, psi: res.psi, ab: res.abIdx, hn: res.hnIdx });
      inserted = true;
    }
    const dispRk = nb._rank >= res.estRank ? nb._rank + 1 : nb._rank;
    rows.push({ isCustom: false, rk: dispRk, name: playerDisplayName(nb), psi: nb._psi, ab: nb._ab, hn: nb._hn });
  }
  if (!inserted) rows.push({ isCustom: true, rk: res.estRank, name: `★ ${wi.name}`, psi: res.psi, ab: res.abIdx, hn: res.hnIdx });

  const maxRows = Math.min(rows.length, Math.max(5, Math.floor((ladH - 64) / 48)));
  rows.slice(0, maxRows).forEach((r, idx) => {
    const ry = nextY + 76 + idx * 48;
    if (r.isCustom) {
      ctx.fillStyle = C.blueSoft;
      fillRoundRect(ctx, 84, ry - 26, W - 168, 38, 4);
    } else if (idx > 0) {
      ctx.fillStyle = '#EFECE5';
      ctx.fillRect(92, ry - 28, W - 184, 1);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = r.isCustom ? C.blue : C.muted;
    ctx.font = `800 20px ${FONT_MONO}`;
    ctx.fillText(`#${r.rk}`, 98, ry);

    ctx.fillStyle = r.isCustom ? C.blue : C.ink;
    ctx.font = `${r.isCustom ? '800' : '600'} 20px ${FONT_SANS}`;
    drawClippedText(ctx, r.name, 190, ry, 460, 'left');

    ctx.textAlign = 'right';
    ctx.font = `800 21px ${FONT_MONO}`;
    ctx.fillStyle = r.isCustom ? C.blue : C.ink;
    ctx.fillText(r.psi.toFixed(2), W - 250, ry);
    ctx.font = `600 18px ${FONT_MONO}`;
    ctx.fillStyle = C.blue;
    ctx.fillText(`${L('AB', '实')} ${r.ab.toFixed(1)}`, W - 165, ry);
    ctx.fillStyle = C.red;
    ctx.fillText(`${L('HN', '荣')} ${r.hn.toFixed(1)}`, W - 92, ry);
  });

  drawFooterStamp(ctx, state);
  return canvas.toDataURL('image/png');
}

/* ===================================================
   MODE 6: CUSTOM FORMULA TOP-10 SHARE CARD (1080 × 1350)
   =================================================== */
export async function generateFormulaTop10ShareCardDataUrl(state) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const isCustom = isCustomFormulaState(state);
  drawBasePosterFrame(ctx, isCustom ? L('CUSTOM FORMULA TOP 10', '自定义公式前十榜单') : L('OFFICIAL PSI v1.4 TOP 10', 'PSI v1.4 官方前十榜单'), state);

  const w = state.weights || {};
  const abPct = Math.round((w.ability_share ?? 0.6) * 100);
  const hnPct = Math.round((w.honors_share ?? 0.4) * 100);
  const poPct = Math.round((w.po_share ?? 0.58) * 100);
  const rsPct = Math.round((w.rs_share ?? 0.42) * 100);
  const pkPct = Math.round((w.peak_share ?? 0.4) * 100);
  const cmPct = Math.round((w.cum_share ?? 0.38) * 100);
  const mnPct = Math.round((w.mean_share ?? 0.22) * 100);

  // Formula Philosophy Header Card
  const phY = 170;
  const phH = 128;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, phY, W - 136, phH, 6);
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1.5;
  strokeRoundRect(ctx, 68, phY, W - 136, phH, 6);
  ctx.fillStyle = isCustom ? C.red : C.blue;
  ctx.fillRect(68, phY, W - 136, 4);

  const pills = [
    [L('ABILITY / HONORS', '硬实力 / 荣誉'), `${abPct}% / ${hnPct}%`, C.blue],
    [L('PLAYOFFS / RS', '季后赛 / 常规赛'), `${poPct}% / ${rsPct}%`, C.red],
    [L('PRIME / LON / CONS', '巅峰 / 累积 / 稳定'), `${pkPct} / ${cmPct} / ${mnPct}`, C.ink],
    [L('SCALE', '归一化标尺'), (w.norm_mode || 'robust') === 'robust' ? L('Top-5 Robust', 'Top-5 稳健') : L('Linear Max', '线性满分'), C.goldText],
  ];
  const pw = (W - 136) / 4;
  pills.forEach(([lbl, val, col], idx) => {
    const cx = 68 + pw * idx + pw / 2;
    if (idx > 0) {
      ctx.fillStyle = C.border;
      ctx.fillRect(68 + pw * idx, phY + 22, 1.5, phH - 44);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = C.subtle;
    ctx.font = `700 14px ${FONT_MONO}`;
    ctx.fillText(lbl, cx, phY + 42);
    ctx.fillStyle = col;
    ctx.font = `800 34px ${FONT_DISPLAY}`;
    ctx.fillText(val, cx, phY + 92);
  });

  // Top-10 Editorial Table
  const tbY = 320;
  const tbH = 900;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, tbY, W - 136, tbH, 6);
  ctx.strokeStyle = C.border;
  strokeRoundRect(ctx, 68, tbY, W - 136, tbH, 6);
  ctx.fillStyle = C.ink;
  ctx.fillRect(68, tbY, W - 136, 3);

  // Table Headers
  ctx.fillStyle = C.subtle;
  ctx.font = `700 16px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.fillText(L('RK', '名次'), 94, tbY + 40);
  ctx.fillText(L('PLAYER', '球星'), 176, tbY + 40);
  ctx.textAlign = 'right';
  ctx.fillText('PSI', W - 360, tbY + 40);
  ctx.fillText(L('ABILITY', '硬实力'), W - 260, tbY + 40);
  ctx.fillText(L('HONORS', '荣誉'), W - 170, tbY + 40);
  ctx.fillText(L('VS v1.4', '较默认'), W - 94, tbY + 40);
  ctx.fillStyle = C.border;
  ctx.fillRect(92, tbY + 54, W - 184, 1.5);

  const top10 = (state.ranked || []).slice(0, 10);
  const top10Imgs = await Promise.all(top10.map((p) => loadCanvasHeadshot(p)));
  top10.forEach((p, idx) => {
    const ry = tbY + 108 + idx * 82;
    if (idx === 0) {
      ctx.fillStyle = C.blueSoft;
      fillRoundRect(ctx, 84, ry - 40, W - 168, 66, 5);
    } else {
      ctx.fillStyle = '#EFECE5';
      ctx.fillRect(92, ry - 44, W - 184, 1);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = idx === 0 ? C.red : C.blue;
    ctx.font = `800 32px ${FONT_DISPLAY}`;
    ctx.fillText(`#${p._rank}`, 94, ry + 4);

    const drewT10 = drawCanvasPortrait(ctx, top10Imgs[idx], 158, ry - 34, 44, 54, {
      radius: 5,
      borderColor: idx === 0 ? C.gold : C.border,
    });
    const t10NmX = drewT10 ? 214 : 176;

    ctx.fillStyle = C.ink;
    ctx.font = isZh() ? `700 24px ${FONT_SANS}` : `700 27px ${FONT_DISPLAY}`;
    drawClippedText(ctx, playerDisplayName(p), t10NmX, ry - 2, 350, 'left');
    ctx.fillStyle = C.subtle;
    ctx.font = `500 15px ${FONT_MONO}`;
    ctx.fillText(`${p.pos} · ${p.fr}–${p._to || p.to} · ${p._rings}${L('R', '冠')} ${p._fmvp}F ${p._mvp}M`, t10NmX, ry + 20);

    ctx.textAlign = 'right';
    ctx.fillStyle = C.ink;
    ctx.font = `800 30px ${FONT_DISPLAY}`;
    ctx.fillText(p._psi.toFixed(2), W - 360, ry + 4);

    ctx.fillStyle = C.blue;
    ctx.font = `700 22px ${FONT_MONO}`;
    ctx.fillText(p._ab.toFixed(1), W - 260, ry + 2);

    ctx.fillStyle = C.red;
    ctx.fillText(p._hn.toFixed(1), W - 170, ry + 2);

    const d = p._delta || 0;
    ctx.fillStyle = d > 0 ? C.green : d < 0 ? C.red : C.subtle;
    ctx.font = `800 20px ${FONT_MONO}`;
    ctx.fillText(d === 0 ? '—' : d > 0 ? `▲${d}` : `▼${Math.abs(d)}`, W - 94, ry + 2);
  });

  drawFooterStamp(ctx, state);
  return canvas.toDataURL('image/png');
}

/**
 * Open the WeChat-friendly PNG Share Card modal (long-press image in WeChat OR click Download PNG).
 */
export function openShareCardModal({ title, filename, dataUrl, onOpen, onClose }) {
  const bd = document.getElementById('share-modal-backdrop');
  const titleEl = document.getElementById('share-modal-title');
  const imgEl = document.getElementById('share-card-img');
  const hintEl = document.getElementById('share-modal-hint');
  const dlBtn = document.getElementById('btn-share-download');
  const closeBtn = document.getElementById('btn-share-close');
  if (!bd || !imgEl) return;

  if (titleEl) titleEl.textContent = title;
  imgEl.src = dataUrl;
  imgEl.alt = title;
  if (hintEl) {
    hintEl.textContent = L(
      'WeChat / Mobile: Long-press the card to save or share to Moments. Desktop: Click Download PNG.',
      '微信 / 手机端：长按下方图片即可保存相册或直接发朋友圈；电脑端可点击下载高清 PNG。'
    );
  }
  if (dlBtn) {
    dlBtn.textContent = L('Download HD PNG (1080×1350)', '下载高清 PNG (1080×1350)');
    dlBtn.onclick = () => {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      a.click();
    };
  }
  const doClose = () => {
    bd.classList.remove('open');
    bd.setAttribute('aria-hidden', 'true');
    if (onClose) onClose();
  };
  if (closeBtn) closeBtn.onclick = doClose;
  bd.onclick = (e) => {
    if (e.target === bd) doClose();
  };

  bd.classList.add('open');
  bd.setAttribute('aria-hidden', 'false');
  if (onOpen) onOpen();
}

export function closeShareCardModal() {
  const bd = document.getElementById('share-modal-backdrop');
  if (!bd) return;
  bd.classList.remove('open');
  bd.setAttribute('aria-hidden', 'true');
}
