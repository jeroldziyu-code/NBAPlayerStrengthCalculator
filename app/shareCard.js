/* Pure Vanilla Canvas 2D WeChat Moments PNG Share Card Generator (1080 × 1350 · 4:5 Portrait)
 * Zero third-party dependencies (100% compatible with iOS Safari, Android Chrome & WeChat X5 WebView).
 * Visual direction: Warm Archival Studio Paper (#F7F6F2) + NBA Tri-Color Editorial Print Discipline.
 */

import { computeH2HVerdict } from './engine.js';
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
  goldText: '#8A6114',
  green: '#0A6B49',
};

const FONT_DISPLAY = `'Barlow Condensed', "PingFang SC", "Microsoft YaHei", -apple-system, sans-serif`;
const FONT_SANS = `-apple-system, BlinkMacSystemFont, "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif`;
const FONT_MONO = `'JetBrains Mono', ui-monospace, Consolas, monospace`;

function fillRoundRect(ctx, x, y, w, h, r) {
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

function drawBasePosterFrame(ctx, kickerRight) {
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

  // Header strip inside margin
  // PSI mini vertical split emblem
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
  ctx.fillText(L('NBA PLAYER STRENGTH INDEX · PSI v1.4', 'NBA 球员实力指数 · PSI v1.4'), ex + 64, ey + 27);

  ctx.fillStyle = C.subtle;
  ctx.font = `500 18px ${FONT_MONO}`;
  ctx.fillText(L('ORTHOGONAL 60/40 MODEL · 1947–2027 (5,479 PLAYERS)', '60/40 正交评分模型 · 1947–2027 全历史 5,479 人'), ex + 64, ey + 52);

  // Right scope pill
  ctx.textAlign = 'right';
  ctx.fillStyle = C.blue;
  ctx.font = `700 18px ${FONT_MONO}`;
  ctx.fillText(kickerRight, W - 68, ey + 34);

  // Crisp 3px ink-black editorial rule
  ctx.fillStyle = C.ink;
  ctx.fillRect(68, 144, W - 136, 3);
}

function drawFooterStamp(ctx, meta) {
  const fy = H - 102;
  ctx.fillStyle = C.ink;
  ctx.fillRect(68, fy, W - 136, 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.ink;
  ctx.font = `700 20px ${FONT_MONO}`;
  ctx.fillText('nba-psi-calculator.netlify.app', 68, fy + 38);

  const liveDate = meta?.live?.latest_game_date || '2026-27';
  const rightTxt = L(
    `OPEN FORMULA · LIVE THROUGH ${liveDate}`,
    `完全公开算法 · 实时同步截至 ${liveDate}`
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = C.subtle;
  ctx.font = `500 17px ${FONT_MONO}`;
  ctx.fillText(rightTxt, W - 68, fy + 38);
}

function drawCanvasRadar(ctx, cx, cy, rMax, seriesList) {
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

  // Spokes + axis labels
  for (let i = 0; i < n; i++) {
    const [x2, y2] = pt(i, rMax);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = '#DDD8CE';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const offset = i === 0 ? 28 : 26;
    const [lx, ly] = pt(i, rMax + offset);
    ctx.fillStyle = C.ink;
    ctx.font = `700 20px ${FONT_SANS}`;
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
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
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
  ctx.font = `700 16px ${FONT_MONO}`;
  const tw = ctx.measureText(lgTxt).width + 18;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  fillRoundRect(ctx, cx - tw / 2, by - 12, tw, 24, 4);
  ctx.fillStyle = C.subtle;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(lgTxt, cx, by);
  ctx.textBaseline = 'alphabetic';
}

/**
 * Render a 1080×1350 WeChat Moments PNG Share Card for any Player Dossier.
 */
export async function generatePlayerShareCardDataUrl(p, state) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const scopeLbl = state.scope === 'alltime'
    ? L('ALL-TIME SCOPE', '历史全时代榜')
    : L('POST-MERGER 1976+', '合并后现代榜');
  drawBasePosterFrame(ctx, scopeLbl);

  // Hero Rank + Name + Giant PSI
  const dispName = playerDisplayName(p);
  const effTo = p._to || p.to;
  const effSn = p._sn || p.sn;
  const abShare = state.weights?.ability_share ?? 0.6;
  const hnShare = state.weights?.honors_share ?? 0.4;

  // Rank Badge
  ctx.textAlign = 'left';
  ctx.fillStyle = p._rank === 1 ? C.red : C.blue;
  ctx.font = `800 92px ${FONT_DISPLAY}`;
  const rkStr = `#${p._rank}`;
  ctx.fillText(rkStr, 68, 250);
  const rkW = ctx.measureText(rkStr).width;

  // Player Name
  ctx.fillStyle = C.ink;
  ctx.font = isZh() ? `800 54px ${FONT_SANS}` : `800 66px ${FONT_DISPLAY}`;
  drawClippedText(ctx, dispName, 68 + rkW + 22, 232, 540, 'left');

  // Subtitle (EN name in ZH mode or career slash)
  ctx.fillStyle = C.muted;
  ctx.font = `500 21px ${FONT_MONO}`;
  const subTxt = `${p.pos} · ${p.fr}–${effTo} (${effSn}${L('y', '季')}) · ${p.ppg.toFixed(1)} / ${p.rpg.toFixed(1)} / ${p.apg.toFixed(1)}`;
  drawClippedText(ctx, subTxt, 68 + rkW + 22, 266, 560, 'left');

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
  const barY = 304;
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
  ctx.fillText(`${L('ABILITY', '球场硬实力')} (${Math.round(abShare * 100)}%): ${p._ab.toFixed(1)}`, barX, barY + 44);
  ctx.textAlign = 'right';
  ctx.fillStyle = C.red;
  ctx.fillText(`${L('HONORS', '官方荣誉')} (${Math.round(hnShare * 100)}%): ${p._hn.toFixed(1)}`, W - 68, barY + 44);

  // 4-Column Architectural KPI Strip (Hairline top-ruled sheet)
  const kpiY = 374;
  const kpiH = 114;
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
    ctx.fillText(lbl, cx, kpiY + 36);
    ctx.fillStyle = col;
    ctx.font = `800 50px ${FONT_DISPLAY}`;
    ctx.fillText(val, cx, kpiY + 92);
  });

  // 5-Dimension Orthogonal Skill Radar Stage
  const radarCardY = 516;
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

  // Legend top-right
  ctx.textAlign = 'right';
  ctx.font = `700 17px ${FONT_SANS}`;
  ctx.fillStyle = C.blue;
  ctx.fillText(`● ${L('Peak-5', '巅峰 5 季')}`, W - 210, radarCardY + 36);
  ctx.fillStyle = C.subtle;
  ctx.fillText(`◌ ${L('Career', '完整生涯')}`, W - 94, radarCardY + 36);

  const pd = p.pd || [0, 0, 0, 0, 0];
  const cd = p.cd || [0, 0, 0, 0, 0];
  drawCanvasRadar(ctx, W / 2, radarCardY + 266, 162, [
    { dims: pd, stroke: C.blue, fill: 'rgba(29, 66, 138, 0.17)', dashed: false },
    { dims: cd, stroke: '#64748B', fill: 'rgba(100, 116, 139, 0.09)', dashed: true },
  ]);

  // Trophy & Honors Archival Ledger Band
  const honY = 1014;
  const honH = 204;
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
  ctx.fillText(L('OFFICIAL HONORS & CHAMPIONSHIP RESUME', '官方荣誉与总冠军含金量履历'), 94, honY + 38);
  ctx.textAlign = 'right';
  ctx.fillStyle = C.subtle;
  ctx.font = `700 17px ${FONT_MONO}`;
  ctx.fillText(`${L('CALIBRATED RAW', '校准荣誉分')}: ${(p._hraw || 0).toFixed(1)}`, W - 94, honY + 36);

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
    ctx.fillText(String(cnt), cx, honY + 102);
    ctx.fillStyle = C.subtle;
    ctx.font = `700 15px ${FONT_MONO}`;
    ctx.fillText(lbl, cx, honY + 130);
  });

  // Ring context summary line (if champion)
  const rm = p.rm || [];
  ctx.textAlign = 'left';
  ctx.fillStyle = C.muted;
  ctx.font = `600 17px ${FONT_MONO}`;
  if (rm.length) {
    const rmTxt = rm.slice(0, 6).map(([yr, tm, arch]) => `${yr} ${tm} (${getArchetypeLabel(arch)})`).join(' · ');
    drawClippedText(ctx, rmTxt, 94, honY + 178, W - 188, 'left');
  } else {
    ctx.fillText(L('Full-career official NBA.com & ABA awards calibrated by era competition & annual award pool.', '完整生涯 NBA 官方与 ABA 奖项，已按时代竞争度与逐季奖项池客观校准。'), 94, honY + 178);
  }

  drawFooterStamp(ctx, state.db?.meta);
  return canvas.toDataURL('image/png');
}

/**
 * Render a 1080×1350 WeChat Moments PNG Share Card for Head-to-Head Compare.
 */
export async function generateH2HShareCardDataUrl(pA, pB, state) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const scopeLbl = state.scope === 'alltime'
    ? L('HEAD-TO-HEAD · ALL-TIME', '球星对比 · 全历史')
    : L('HEAD-TO-HEAD · 1976+', '球星对比 · 合并后');
  drawBasePosterFrame(ctx, scopeLbl);

  const nA = playerDisplayName(pA);
  const nB = playerDisplayName(pB);
  const sA = playerShortName(pA);
  const sB = playerShortName(pB);
  const verdict = computeH2HVerdict(pA, pB, state.weights, state.benchmarks);

  // Broadcast Tale-of-the-Tape Split Banner
  const topY = 172;
  const cardW = (W - 136 - 24) / 2;
  const cardH = 178;

  // Blue Player A Box
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, 68, topY, cardW, cardH, 6);
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1.5;
  strokeRoundRect(ctx, 68, topY, cardW, cardH, 6);
  ctx.fillStyle = C.blue;
  ctx.fillRect(68, topY, cardW, 5);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.blue;
  ctx.font = `800 34px ${FONT_DISPLAY}`;
  ctx.fillText(`#${pA._rank}`, 90, topY + 48);
  ctx.fillStyle = C.ink;
  ctx.font = isZh() ? `800 34px ${FONT_SANS}` : `800 40px ${FONT_DISPLAY}`;
  drawClippedText(ctx, nA, 90, topY + 94, cardW - 44, 'left');
  ctx.fillStyle = C.muted;
  ctx.font = `500 17px ${FONT_MONO}`;
  ctx.fillText(`${pA.pos} · ${pA.fr}–${pA._to || pA.to}`, 90, topY + 124);
  ctx.fillStyle = C.blue;
  ctx.font = `800 54px ${FONT_DISPLAY}`;
  ctx.textAlign = 'right';
  ctx.fillText(pA._psi.toFixed(2), 68 + cardW - 22, topY + 56);
  ctx.fillStyle = C.subtle;
  ctx.font = `700 14px ${FONT_MONO}`;
  ctx.fillText(`AB ${pA._ab.toFixed(1)} · HN ${pA._hn.toFixed(1)}`, 68 + cardW - 22, topY + 158);

  // Red Player B Box
  const bX = 68 + cardW + 24;
  ctx.fillStyle = C.surface;
  fillRoundRect(ctx, bX, topY, cardW, cardH, 6);
  ctx.strokeStyle = C.border;
  strokeRoundRect(ctx, bX, topY, cardW, cardH, 6);
  ctx.fillStyle = C.red;
  ctx.fillRect(bX, topY, cardW, 5);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.red;
  ctx.font = `800 34px ${FONT_DISPLAY}`;
  ctx.fillText(`#${pB._rank}`, bX + 22, topY + 48);
  ctx.fillStyle = C.ink;
  ctx.font = isZh() ? `800 34px ${FONT_SANS}` : `800 40px ${FONT_DISPLAY}`;
  drawClippedText(ctx, nB, bX + 22, topY + 94, cardW - 44, 'left');
  ctx.fillStyle = C.muted;
  ctx.font = `500 17px ${FONT_MONO}`;
  ctx.fillText(`${pB.pos} · ${pB.fr}–${pB._to || pB.to}`, bX + 22, topY + 124);
  ctx.fillStyle = C.red;
  ctx.font = `800 54px ${FONT_DISPLAY}`;
  ctx.textAlign = 'right';
  ctx.fillText(pB._psi.toFixed(2), bX + cardW - 22, topY + 56);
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

  // Automated Formula Verdict & Tug-of-War Differential Bars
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

    ctx.textAlign = 'left';
    ctx.fillStyle = C.muted;
    ctx.font = `700 17px ${FONT_SANS}`;
    ctx.fillText(pt.label, px, py + 14);
    ctx.textAlign = 'right';
    ctx.fillStyle = fillCol;
    ctx.font = `700 17px ${FONT_MONO}`;
    ctx.fillText(ownerTag, px + bGridW, py + 14);

    // Track
    ctx.fillStyle = C.surfaceAlt;
    fillRoundRect(ctx, px, py + 26, bGridW, 14, 3);
    const half = bGridW / 2;
    const wBar = Math.min(half - 2, (Math.abs(pt.val) / maxAbs) * (half - 2));
    ctx.fillStyle = fillCol;
    fillRoundRect(ctx, isA ? px + half - wBar : px + half, py + 26, wBar, 14, 2);
    ctx.fillStyle = '#64748B';
    ctx.fillRect(px + half - 1, py + 24, 2, 18);
  });

  // Lower Split: Left = Peak 5-Skill Radar Overlay | Right = Key Stat Face-Off
  const lowY = 626;
  const lowH = 592;
  const leftW = 500;
  const rightW = W - 136 - leftW - 20;
  const rightX = 68 + leftW + 20;

  // Radar Panel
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

  drawCanvasRadar(ctx, 68 + leftW / 2, lowY + 308, 138, [
    { dims: pA.pd || [0, 0, 0, 0, 0], stroke: C.blue, fill: 'rgba(29, 66, 138, 0.18)', dashed: false },
    { dims: pB.pd || [0, 0, 0, 0, 0], stroke: C.red, fill: 'rgba(200, 16, 46, 0.18)', dashed: false },
  ]);

  ctx.textAlign = 'center';
  ctx.font = `700 18px ${FONT_SANS}`;
  ctx.fillStyle = C.blue;
  ctx.fillText(`● ${sA}`, 68 + leftW * 0.30, lowY + lowH - 28);
  ctx.fillStyle = C.red;
  ctx.fillText(`● ${sB}`, 68 + leftW * 0.70, lowY + lowH - 28);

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

  // Column header
  ctx.font = `700 16px ${FONT_MONO}`;
  ctx.fillStyle = C.blue;
  drawClippedText(ctx, sA, rightX + rightW - 118, lowY + 76, 98, 'right');
  ctx.fillStyle = C.red;
  drawClippedText(ctx, sB, rightX + rightW - 22, lowY + 76, 98, 'right');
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
    ctx.font = `600 18px ${FONT_SANS}`;
    ctx.fillText(lbl, rightX + 22, ry);

    ctx.textAlign = 'right';
    ctx.font = `${diff > 0.001 ? '800' : '500'} 20px ${FONT_MONO}`;
    ctx.fillStyle = diff > 0.001 ? C.blue : C.text;
    ctx.fillText(va, rightX + rightW - 118, ry);

    ctx.font = `${diff < -0.001 ? '800' : '500'} 20px ${FONT_MONO}`;
    ctx.fillStyle = diff < -0.001 ? C.red : C.text;
    ctx.fillText(vb, rightX + rightW - 22, ry);
  });

  drawFooterStamp(ctx, state.db?.meta);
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
