/* Pure Vanilla Canvas 2D WeChat PNG Share Studio (1080 × 1350) for NBA PSI Intelligence Lab (/lab/)
 * Warm Archival Studio Paper (#F7F6F2) + NBA Tri-Color Editorial Print Discipline.
 *  1. Morning Pulse Poster (Live MVP + Title Equity + Passing Watch)
 *  2. 2D Skill Map Poster (Editorial Scatter Plot + Quadrant Callouts)
 *  3. Scout & Aging Forecast Poster (Archetype + Positional Percentiles + P10/P50/P90 Projection)
 *  4. Blind Resume Bias Poster (Identity Reveal + Bias Profile)
 *  5. GM Trade Verdict Poster (Before/After Wins, Net Rating, Title Swing & Grades)
 *  6. 5-Year Dynasty Ledger Poster (Multi-Year Rings, MVPs & Record)
 */

import { L, getDimLabels, isZh, playerDisplayName, playerShortName } from './i18n.js';
import { drawCanvasPortrait, loadCanvasHeadshot } from './headshots.js';
import { drawCustomFormulaBadge, drawUnifiedPsiEmblem, portraitCacheKey } from './sharePrimitives.js';
import { formatDynastyChampLabel, formatDynastyOutcome } from './views_gm.js';

const W = 1080;
const H = 1350;
const C = {
  bg: '#F7F6F2',
  surface: '#FFFFFF',
  surfaceAlt: '#EFECE5',
  ink: '#0D1526',
  text: '#0C1220',
  muted: '#475368',
  subtle: '#5C687E',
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

function fillRR(ctx, x, y, w, h, r) {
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

function strokeRR(ctx, x, y, w, h, r) {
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

function clipText(ctx, text, x, y, maxW, align = 'left') {
  ctx.textAlign = align;
  let str = String(text ?? '');
  if (ctx.measureText(str).width <= maxW) {
    ctx.fillText(str, x, y);
    return;
  }
  while (str.length > 1 && ctx.measureText(str + '…').width > maxW) str = str.slice(0, -1);
  ctx.fillText(str + '…', x, y);
}

function drawFrame(ctx, tagText, subDate = '', meta = null) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.blue;
  ctx.fillRect(0, 0, W / 2 - 4, 12);
  ctx.fillStyle = C.red;
  ctx.fillRect(W / 2 + 4, 0, W / 2 - 4, 12);

  ctx.strokeStyle = C.border;
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 40, W - 72, H - 80);

  // Unified Split Blue/Red PSI Emblem
  drawUnifiedPsiEmblem(ctx, 68, 70, 54, 60);

  const plStr = meta?.players ? Number(meta.players).toLocaleString() : '5,479';
  const snStr = meta?.seasons ? Number(meta.seasons).toLocaleString() : '27,506';

  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `800 32px ${FONT_DISPLAY}`;
  ctx.fillText(L('NBA PSI · PLAYER STRENGTH INDEX', 'NBA PSI 智库 · 球员实力指数'), 138, 98);
  ctx.fillStyle = C.subtle;
  ctx.font = `600 15px ${FONT_MONO}`;
  ctx.fillText(L(`OPEN PSI v1.4 ENGINE · 1947–2027 (${plStr} PLAYERS · ${snStr} SEASONS)`, `开源 PSI v1.4 引擎 · 1947–2027（${plStr} 球星 · ${snStr} 赛季）`), 138, 124);

  if (meta?.isCustom) {
    drawCustomFormulaBadge(ctx, W - 68, 70);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.blue;
    ctx.font = `800 16px ${FONT_MONO}`;
    clipText(ctx, tagText, W - 68, 114, 290, 'right');
    if (subDate) {
      ctx.fillStyle = C.subtle;
      ctx.font = `500 13.5px ${FONT_MONO}`;
      clipText(ctx, subDate, W - 68, 134, 290, 'right');
    }
  } else {
    ctx.textAlign = 'right';
    ctx.fillStyle = C.blue;
    ctx.font = `800 17px ${FONT_MONO}`;
    clipText(ctx, tagText, W - 68, 98, 290, 'right');
    if (subDate) {
      ctx.fillStyle = C.subtle;
      ctx.font = `500 14px ${FONT_MONO}`;
      clipText(ctx, subDate, W - 68, 122, 290, 'right');
    }
  }

  ctx.fillStyle = C.ink;
  ctx.fillRect(68, 148, W - 136, 3);

  // Unified Footer Stamp
  ctx.fillStyle = C.border;
  ctx.fillRect(68, H - 108, W - 136, 1.5);
  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = `700 18px ${FONT_MONO}`;
  ctx.fillText('nba-psi-calculator.netlify.app', 68, H - 72);
  ctx.textAlign = 'right';
  ctx.fillStyle = C.subtle;
  ctx.font = `600 15px ${FONT_MONO}`;
  ctx.fillText(L('100% OPEN MATH · ZERO HIDDEN WEIGHTS', '完全公开算法 · 零暗箱权重'), W - 68, H - 72);
}

/* 1. MORNING PULSE POSTER */
export async function generatePulsePosterDataUrl(pulse, meta = null) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  drawFrame(ctx, L(`${pulse.season_label} LIVE PULSE`, `${pulse.season_label} 实时早报`), `${pulse.completed_games || 0} ${L('Finals', '场完赛')} · ${pulse.latest_game_date || ''}`, meta);

  // Section 1: MVP Ladder Top 5
  const y1 = 176;
  ctx.fillStyle = C.surface; fillRR(ctx, 68, y1, W - 136, 386, 6);
  ctx.strokeStyle = C.border; strokeRR(ctx, 68, y1, W - 136, 386, 6);
  ctx.fillStyle = C.blue; ctx.fillRect(68, y1, W - 136, 4);
  ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `800 28px ${FONT_DISPLAY}`;
  ctx.fillText(L(`LIVE ${pulse.season_label} MVP LADDER (TOP 5)`, `${pulse.season_label} 实时 MVP 阶梯前五`), 94, y1 + 42);

  const mvpTop5 = (pulse.mvp_ladder || []).slice(0, 5);
  const mvpImgs = await Promise.all(mvpTop5.map((r) => loadCanvasHeadshot(r)));
  mvpTop5.forEach((r, i) => {
    const ry = y1 + 98 + i * 58;
    if (i > 0) { ctx.fillStyle = C.surfaceAlt; ctx.fillRect(94, ry - 36, W - 188, 1); }
    ctx.textAlign = 'left';
    ctx.fillStyle = i === 0 ? C.red : C.blue; ctx.font = `800 30px ${FONT_DISPLAY}`;
    ctx.fillText(`#${i + 1}`, 94, ry);
    const drewAv = drawCanvasPortrait(ctx, mvpImgs[i], 146, ry - 31, 36, 44, { radius: 4, borderColor: C.border });
    const nmX = drewAv ? 194 : 160;
    ctx.fillStyle = C.ink; ctx.font = isZh() ? `700 24px ${FONT_SANS}` : `700 26px ${FONT_DISPLAY}`;
    clipText(ctx, `${playerDisplayName(r.n)} (${r.tm})`, nmX, ry, 400, 'left');
    ctx.textAlign = 'right';
    ctx.fillStyle = C.muted; ctx.font = `600 18px ${FONT_MONO}`;
    ctx.fillText(`${r.ppg.toFixed(1)}p / ${r.rpg.toFixed(1)}r / ${r.apg.toFixed(1)}a`, W - 210, ry);
    ctx.fillStyle = C.blue; ctx.font = `800 22px ${FONT_MONO}`;
    ctx.fillText(`+${r.rs_z.toFixed(2)} Z`, W - 94, ry);
  });

  // Section 2: Title Equity Top 5
  const y2 = 584;
  ctx.fillStyle = C.surface; fillRR(ctx, 68, y2, W - 136, 344, 6);
  ctx.strokeStyle = C.border; strokeRR(ctx, 68, y2, W - 136, 344, 6);
  ctx.fillStyle = C.red; ctx.fillRect(68, y2, W - 136, 4);
  ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `800 28px ${FONT_DISPLAY}`;
  ctx.fillText(L(`CHAMPIONSHIP EQUITY (${pulse.n_sims}× MONTE CARLO)`, `总冠军概率榜（${pulse.n_sims} 季蒙特卡洛）`), 94, y2 + 42);

  (pulse.title_equity || []).slice(0, 5).forEach((t, i) => {
    const ry = y2 + 94 + i * 50;
    if (i > 0) { ctx.fillStyle = C.surfaceAlt; ctx.fillRect(94, ry - 32, W - 188, 1); }
    ctx.textAlign = 'left';
    ctx.fillStyle = C.ink; ctx.font = `800 24px ${FONT_MONO}`;
    ctx.fillText(`#${i + 1}  ${t.tm}`, 94, ry);
    ctx.fillStyle = C.muted; ctx.font = `600 17px ${FONT_MONO}`;
    ctx.fillText(`${t.avg_wins.toFixed(1)}W · ${L('Net', '净效率')} ${t.net_rtg >= 0 ? '+' : ''}${t.net_rtg.toFixed(1)}`, 245, ry);
    const barW = Math.min(340, t.title_pct * 9);
    ctx.fillStyle = C.surfaceAlt; fillRR(ctx, 510, ry - 15, 340, 16, 4);
    ctx.fillStyle = i === 0 ? C.red : C.blue; fillRR(ctx, 510, ry - 15, Math.max(8, barW), 16, 4);
    ctx.textAlign = 'right'; ctx.fillStyle = i === 0 ? C.red : C.ink; ctx.font = `800 22px ${FONT_MONO}`;
    ctx.fillText(`${t.title_pct.toFixed(1)}%`, W - 94, ry);
  });

  // Section 3: Closest All-Time Passing Watch
  const y3 = 950;
  ctx.fillStyle = C.goldSoft; fillRR(ctx, 68, y3, W - 136, 260, 6);
  ctx.strokeStyle = C.gold; strokeRR(ctx, 68, y3, W - 136, 260, 6);
  ctx.textAlign = 'left'; ctx.fillStyle = C.goldText; ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillText(L('ALL-TIME PSI PASSING WATCH', '历史总榜现役超越预警'), 94, y3 + 40);

  (pulse.milestones || []).slice(0, 3).forEach((m, i) => {
    const ry = y3 + 92 + i * 56;
    ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = isZh() ? `700 22px ${FONT_SANS}` : `700 24px ${FONT_DISPLAY}`;
    clipText(ctx, `#${m.rank} ${playerDisplayName(m.n)}  →  #${m.next_rank} ${playerDisplayName(m.next_n)}`, 94, ry, 690, 'left');
    ctx.textAlign = 'right'; ctx.fillStyle = C.goldText; ctx.font = `800 22px ${FONT_MONO}`;
    ctx.fillText(`-${m.gap_psi.toFixed(2)} PSI`, W - 94, ry);
  });

  return canvas.toDataURL('image/png');
}

/* 2. 2D SKILL MAP POSTER */
export async function generateScatterPosterDataUrl(info, meta = null) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const { spec, pts } = info;
  drawFrame(ctx, L('2D HISTORICAL MAP', '历史二维图谱'), `${pts.length} ${L('Players', '位球星')}`, meta);

  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = isZh() ? `800 38px ${FONT_SANS}` : `800 44px ${FONT_DISPLAY}`;
  clipText(ctx, L(spec.en, spec.zh), 68, 212, W - 136, 'left');

  const bx = 68; const by = 240; const bw = W - 136; const bh = 880;
  ctx.fillStyle = C.surface; fillRR(ctx, bx, by, bw, bh, 6);
  ctx.strokeStyle = C.border; strokeRR(ctx, bx, by, bw, bh, 6);

  const px = bx + 78; const py = by + 48; const pw = bw - 118; const ph = bh - 122;
  ctx.fillStyle = '#FAF9F5'; ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = C.border; ctx.strokeRect(px, py, pw, ph);

  if (pts.length) {
    let minX = Math.min(...pts.map((d) => d.x));
    let maxX = Math.max(...pts.map((d) => d.x));
    let minY = Math.min(...pts.map((d) => d.y));
    let maxY = Math.max(...pts.map((d) => d.y));
    const sxSpan = Math.max(0.1, maxX - minX);
    const sySpan = Math.max(0.1, maxY - minY);
    minX -= sxSpan * 0.06; maxX += sxSpan * 0.06;
    minY -= sySpan * 0.08; maxY += sySpan * 0.08;
    const sx = (v) => px + ((v - minX) / (maxX - minX)) * pw;
    const sy = (v) => py + ph - ((v - minY) / (maxY - minY)) * ph;

    // Median dashed lines
    const mX = pts.map((d) => d.x).sort((a, b) => a - b)[Math.floor(pts.length / 2)];
    const mY = pts.map((d) => d.y).sort((a, b) => a - b)[Math.floor(pts.length / 2)];
    ctx.save(); ctx.setLineDash([6, 6]); ctx.strokeStyle = '#B9B1A2'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(sx(mX), py); ctx.lineTo(sx(mX), py + ph); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px, sy(mY)); ctx.lineTo(px + pw, sy(mY)); ctx.stroke();
    ctx.restore();

    // Dots
    for (const d of pts) {
      ctx.beginPath();
      ctx.arc(sx(d.x), sy(d.y), d.p._rank <= 15 ? 8 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = d.col;
      ctx.globalAlpha = 0.82;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    // Labels for top 10
    ctx.font = `700 17px ${FONT_SANS}`;
    pts.slice().sort((a, b) => a.p._rank - b.p._rank).slice(0, 10).forEach((d) => {
      const cx = sx(d.x); const cy = sy(d.y);
      ctx.textAlign = cx > px + pw - 140 ? 'right' : 'left';
      const lx = cx > px + pw - 140 ? cx - 12 : cx + 12;
      ctx.lineWidth = 4; ctx.strokeStyle = '#FFFFFF'; ctx.strokeText(playerShortName(d.p), lx, cy - 6);
      ctx.fillStyle = C.ink; ctx.fillText(playerShortName(d.p), lx, cy - 6);
    });
  }

  ctx.textAlign = 'center'; ctx.fillStyle = C.ink; ctx.font = `700 19px ${FONT_SANS}`;
  ctx.fillText(L(spec.xLblEn, spec.xLblZh), px + pw / 2, by + bh - 24);
  ctx.save();
  ctx.translate(bx + 26, py + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(L(spec.yLblEn, spec.yLblZh), 0, 0);
  ctx.restore();

  return canvas.toDataURL('image/png');
}

/* 3. SCOUT & CAREER FORECAST POSTER */
export async function generateScoutPosterDataUrl({ player, arch, pcts, twins, fc }, meta = null) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  drawFrame(ctx, L('SCOUTING REPORT', '深度球探报告'), `#${player._rank} · ${player.fr}–${player._to || player.to}`, meta);

  const scoutImg = await loadCanvasHeadshot(player);
  const drewSc = drawCanvasPortrait(ctx, scoutImg, 68, 174, 80, 96, {
    radius: 7,
    borderColor: C.blue,
    accentColor: C.blue,
  });
  const scRkX = drewSc ? 164 : 68;
  const scNmX = drewSc ? 286 : 220;
  ctx.textAlign = 'left';
  ctx.fillStyle = C.blue; ctx.font = `800 76px ${FONT_DISPLAY}`;
  ctx.fillText(`#${player._rank}`, scRkX, 240);
  ctx.fillStyle = C.ink; ctx.font = isZh() ? `800 42px ${FONT_SANS}` : `800 50px ${FONT_DISPLAY}`;
  clipText(ctx, playerDisplayName(player), scNmX, 224, drewSc ? 460 : 540, 'left');
  ctx.fillStyle = C.red; ctx.font = `700 21px ${FONT_SANS}`;
  clipText(ctx, `${L(arch.en, arch.zh)}  ·  ${player.pos}  ·  ${player.ppg.toFixed(1)}/${player.rpg.toFixed(1)}/${player.apg.toFixed(1)}`, scNmX, 258, drewSc ? 460 : 540, 'left');
  ctx.textAlign = 'right'; ctx.fillStyle = C.ink; ctx.font = `800 80px ${FONT_DISPLAY}`;
  ctx.fillText(player._psi.toFixed(2), W - 68, 240);

  // Percentiles Box
  const y1 = 290;
  ctx.fillStyle = C.surface; fillRR(ctx, 68, y1, W - 136, 332, 6);
  ctx.strokeStyle = C.border; strokeRR(ctx, 68, y1, W - 136, 332, 6);
  ctx.fillStyle = C.blue; ctx.fillRect(68, y1, W - 136, 4);
  ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `800 25px ${FONT_DISPLAY}`;
  ctx.fillText(L('POSITIONAL 5-SKILL PERCENTILES (PEAK)', '同位置巅峰五维百分位评级'), 94, y1 + 42);

  const dims = getDimLabels();
  dims.forEach((lbl, i) => {
    const ry = y1 + 92 + i * 48;
    const pc = pcts[i] || 50;
    ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `700 20px ${FONT_SANS}`;
    clipText(ctx, lbl, 94, ry, 220, 'left');
    ctx.fillStyle = C.surfaceAlt; fillRR(ctx, 326, ry - 16, 490, 20, 5);
    ctx.fillStyle = pc >= 90 ? C.blue : pc >= 75 ? C.green : pc >= 45 ? C.gold : C.red;
    fillRR(ctx, 326, ry - 16, Math.max(12, (pc / 100) * 490), 20, 5);
    ctx.textAlign = 'right'; ctx.fillStyle = C.ink; ctx.font = `800 22px ${FONT_MONO}`;
    ctx.fillText(isZh() ? `${pc}%` : `${pc}th`, W - 154, ry);
    const sd = player.pd?.[i] || 0;
    ctx.fillStyle = C.muted; ctx.font = `600 17px ${FONT_MONO}`;
    ctx.fillText(`${sd >= 0 ? '+' : ''}${sd.toFixed(1)}`, W - 94, ry);
  });

  // Projection Summary + Twins
  const y2 = 644;
  ctx.fillStyle = C.surface; fillRR(ctx, 68, y2, W - 136, 232, 6);
  ctx.strokeStyle = C.border; strokeRR(ctx, 68, y2, W - 136, 232, 6);
  ctx.fillStyle = C.green; ctx.fillRect(68, y2, W - 136, 4);
  ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `800 25px ${FONT_DISPLAY}`;
  ctx.fillText(player.act ? L('EMPIRICAL AGING-CURVE CAREER FORECAST (P10 / P50 / P90)', '实证衰老曲线终盘历史顺位预测') : L('CAREER ARCHIVAL SUMMARY', '历史生涯定格总览'), 94, y2 + 42);

  const cols = player.act && fc
    ? [
        [L('CONSERVATIVE (P10)', '保守下沿 P10'), `#${fc.rankP10}`, `${fc.psiP10.toFixed(2)} PSI`, C.muted],
        [L('MEDIAN PATH (P50)', '中位预期 P50'), `#${fc.rankP50}`, `${fc.psiP50.toFixed(2)} PSI`, C.blue],
        [L('CEILING PATH (P90)', '上限巅峰 P90'), `#${fc.rankP90}`, `${fc.psiP90.toFixed(2)} PSI`, C.green],
      ]
    : [
        [L('7-YR PRIME KERNEL', '7年巅峰核'), player._pk.toFixed(1), L('Ability Peak', '巅峰峰值'), C.blue],
        [L('CAREER LONGEVITY', '生涯累积'), player._cm.toFixed(1), `${player._sn || player.sn} ${L('Seasons', '季')}`, C.ink],
        [L('EARNED HONORS', '官方荣誉'), player._hn.toFixed(1), `${player._rings}${L('R', '冠')} · ${player._fmvp}F · ${player._mvp}M`, C.red],
      ];
  const cw = (W - 136) / 3;
  cols.forEach(([k, v, s, col], i) => {
    const cx = 68 + cw * i + cw / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = C.subtle; ctx.font = `700 15px ${FONT_MONO}`; ctx.fillText(k, cx, y2 + 94);
    ctx.fillStyle = col; ctx.font = `800 58px ${FONT_DISPLAY}`; ctx.fillText(v, cx, y2 + 158);
    ctx.fillStyle = C.muted; ctx.font = `600 17px ${FONT_MONO}`; ctx.fillText(s, cx, y2 + 194);
  });

  // Historical Twins (with passport portraits!)
  const y3 = 898;
  ctx.fillStyle = C.surface; fillRR(ctx, 68, y3, W - 136, 314, 6);
  ctx.strokeStyle = C.border; strokeRR(ctx, 68, y3, W - 136, 314, 6);
  ctx.fillStyle = C.gold; ctx.fillRect(68, y3, W - 136, 4);
  ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `800 25px ${FONT_DISPLAY}`;
  ctx.fillText(L('TOP HISTORICAL STATISTICAL TWINS', '历史最相似风格模板'), 94, y3 + 42);
  const top4Twins = (twins || []).slice(0, 4);
  const twinImgs = await Promise.all(top4Twins.map((tw) => loadCanvasHeadshot(tw.player)));
  top4Twins.forEach((tw, i) => {
    const ry = y3 + 96 + i * 56;
    if (i > 0) { ctx.fillStyle = C.surfaceAlt; ctx.fillRect(94, ry - 34, W - 188, 1); }
    const drewTw = drawCanvasPortrait(ctx, twinImgs[i], 94, ry - 30, 34, 42, { radius: 4, borderColor: C.border });
    const tx = drewTw ? 140 : 94;
    ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = isZh() ? `700 22px ${FONT_SANS}` : `700 24px ${FONT_DISPLAY}`;
    clipText(ctx, `#${tw.player._rank} ${playerDisplayName(tw.player)}  (${tw.player.fr}–${tw.player._to || tw.player.to})`, tx, ry, 630, 'left');
    ctx.textAlign = 'right'; ctx.fillStyle = C.blue; ctx.font = `800 24px ${FONT_MONO}`;
    ctx.fillText(`${tw.simPct}% ${L('MATCH', '相似')}`, W - 94, ry);
  });

  return canvas.toDataURL('image/png');
}

/* 4. BLIND RESUME BIAS POSTER */
export async function generateBlindPosterDataUrl({ pA, pB, choice, history }, meta = null) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  drawFrame(ctx, L('BLIND RESUME TEST', '球星盲测报告'), `${(history || []).length} ${L('Rounds', '轮')}`, meta);

  const picked = choice === 'A' ? pA : pB;
  const other = choice === 'A' ? pB : pA;
  const agreed = picked._psi >= other._psi;

  ctx.fillStyle = C.ink; fillRR(ctx, 68, 176, W - 136, 210, 8);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#93C5FD'; ctx.font = `700 18px ${FONT_MONO}`;
  ctx.fillText(L('BLIND IDENTITY REVEALED · ZERO NAMES SHOWN BEFORE VOTE', '匿名盲测揭晓 · 投票前隐藏一切姓名与球队'), W / 2, 222);
  ctx.fillStyle = '#FFFFFF'; ctx.font = isZh() ? `800 44px ${FONT_SANS}` : `800 54px ${FONT_DISPLAY}`;
  clipText(ctx, `${L('I VOTED BLINDLY FOR', '我盲选了')} ${playerDisplayName(picked)}`, W / 2, 294, W - 190, 'center');
  ctx.fillStyle = agreed ? '#6EE7B7' : '#FCA5A5'; ctx.font = `700 21px ${FONT_SANS}`;
  clipText(ctx, agreed
    ? L(`Over ${playerDisplayName(other)} — Matches PSI v1.4 Objective Consensus!`, `击败 ${playerDisplayName(other)} — 与 PSI v1.4 客观共识完全一致！`)
    : L(`Over ${playerDisplayName(other)} — Defying PSI v1.4 (+${Math.abs(pA._psi - pB._psi).toFixed(2)} gap)!`, `击败 ${playerDisplayName(other)} — 挑战 PSI v1.4（分差 +${Math.abs(pA._psi - pB._psi).toFixed(2)}）！`),
    W / 2, 348, W - 190, 'center');

  // Side-by-side comparison cards (revealed post-vote portraits!)
  const [bImgA, bImgB] = await Promise.all([loadCanvasHeadshot(pA), loadCanvasHeadshot(pB)]);
  const colW = (W - 136 - 24) / 2;
  [
    { x: 68, p: pA, img: bImgA, col: C.blue, picked: choice === 'A' },
    { x: 68 + colW + 24, p: pB, img: bImgB, col: C.red, picked: choice === 'B' },
  ].forEach((s) => {
    ctx.fillStyle = C.surface; fillRR(ctx, s.x, 414, colW, 520, 6);
    ctx.strokeStyle = s.picked ? C.gold : C.border; ctx.lineWidth = s.picked ? 3 : 1.5;
    strokeRR(ctx, s.x, 414, colW, 520, 6);
    ctx.fillStyle = s.col; ctx.fillRect(s.x, 414, colW, 6);

    const drewB = drawCanvasPortrait(ctx, s.img, s.x + 22, 434, 72, 88, {
      radius: 6,
      borderColor: s.col,
    });
    const bTxtX = drewB ? s.x + 108 : s.x + 24;

    ctx.textAlign = 'left'; ctx.fillStyle = s.col; ctx.font = `800 30px ${FONT_DISPLAY}`;
    ctx.fillText(`#${s.p._rank}`, bTxtX, 466);
    ctx.textAlign = 'right'; ctx.fillStyle = C.ink; ctx.font = `800 46px ${FONT_DISPLAY}`;
    ctx.fillText(s.p._psi.toFixed(2), s.x + colW - 22, 470);

    ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = isZh() ? `800 28px ${FONT_SANS}` : `800 34px ${FONT_DISPLAY}`;
    clipText(ctx, playerDisplayName(s.p), bTxtX, 514, s.x + colW - bTxtX - 22, 'left');
    ctx.fillStyle = C.muted; ctx.font = `600 16px ${FONT_MONO}`;
    ctx.fillText(`${s.p.pos} · ${s.p.fr}–${s.p._to || s.p.to}`, s.x + 24, 554);

    const rows = [
      [L('7-Yr Prime', '7年巅峰'), s.p._pk.toFixed(1)],
      [L('Longevity', '生涯累积'), s.p._cm.toFixed(1)],
      [L('Honors', '官方荣誉'), s.p._hn.toFixed(1)],
      [L('Rings / FMVP / MVP', '冠 / FMVP / MVP'), `${s.p._rings} / ${s.p._fmvp} / ${s.p._mvp}`],
      [L('Career Slash', '生涯场均'), `${s.p.ppg.toFixed(1)}/${s.p.rpg.toFixed(1)}/${s.p.apg.toFixed(1)}`],
    ];
    rows.forEach(([k, v], i) => {
      const ry = 614 + i * 62;
      ctx.fillStyle = C.surfaceAlt; ctx.fillRect(s.x + 24, ry - 36, colW - 48, 1);
      ctx.textAlign = 'left'; ctx.fillStyle = C.muted; ctx.font = `600 18px ${FONT_SANS}`; ctx.fillText(k, s.x + 24, ry);
      ctx.textAlign = 'right'; ctx.fillStyle = C.ink; ctx.font = `800 22px ${FONT_MONO}`; ctx.fillText(v, s.x + colW - 24, ry);
    });
  });

  // Session Bias Telemetry Footer Card
  const hist = history || [];
  const agreePct = hist.length ? Math.round((hist.filter((x) => x.agreed).length / hist.length) * 100) : 0;
  const peakPct = hist.length ? Math.round((hist.filter((x) => x.pickedHigherPeak).length / hist.length) * 100) : 0;
  const ringPct = hist.length ? Math.round((hist.filter((x) => x.pickedMoreRings).length / hist.length) * 100) : 0;
  ctx.fillStyle = C.surface; fillRR(ctx, 68, 960, W - 136, 250, 6);
  ctx.strokeStyle = C.border; strokeRR(ctx, 68, 960, W - 136, 250, 6);
  ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillText(L('PERSONAL BLIND BIAS PROFILE', '个人盲测偏见画像'), 94, 1004);
  const bw = (W - 136) / 3;
  [
    [L('PSI v1.4 AGREEMENT', 'PSI 共识一致率'), `${agreePct}%`, C.blue],
    [L('PEAK-OVER-LONGEVITY', '巅峰偏好倾向'), `${peakPct}%`, C.goldText],
    [L('RING-CULTURE LEAN', '冠军数量偏好'), `${ringPct}%`, C.red],
  ].forEach(([k, v, col], i) => {
    const cx = 68 + bw * i + bw / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = C.subtle; ctx.font = `700 15px ${FONT_MONO}`; ctx.fillText(k, cx, 1068);
    ctx.fillStyle = col; ctx.font = `800 68px ${FONT_DISPLAY}`; ctx.fillText(v, cx, 1146);
  });

  return canvas.toDataURL('image/png');
}

/* 5. GM TRADE VERDICT POSTER */
export async function generateTradePosterDataUrl(tr, year, byId, meta = null) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  drawFrame(ctx, L(`${year} TRADE VERDICT`, `${year} 交易评估`), L('GM SCENARIO STUDIO', '总经理推演室'), meta);

  // Preload acquired player portraits (with original season team context!)
  const tradePids = [...(tr.sentA || []), ...(tr.sentB || [])];
  const tradeImgEntries = await Promise.all(
    tradePids.map(async (e) => [e.id, await loadCanvasHeadshot(byId.get(e.id) || e.id, { ver: year, byId })])
  );
  const tradeImgMap = new Map(tradeImgEntries);

  const colW = (W - 136 - 24) / 2;
  [
    { x: 68, tm: tr.teamA, sent: tr.sentB, preW: tr.preWinsA, postW: tr.postWinsA, dw: tr.winDeltaA, preT: tr.preTitleA, postT: tr.postTitleA, gr: tr.gradeA, col: C.blue },
    { x: 68 + colW + 24, tm: tr.teamB, sent: tr.sentA, preW: tr.preWinsB, postW: tr.postWinsB, dw: tr.winDeltaB, preT: tr.preTitleB, postT: tr.postTitleB, gr: tr.gradeB, col: C.red },
  ].forEach((s) => {
    ctx.fillStyle = C.surface; fillRR(ctx, s.x, 180, colW, 1020, 6);
    ctx.strokeStyle = C.border; strokeRR(ctx, s.x, 180, colW, 1020, 6);
    ctx.fillStyle = s.col; ctx.fillRect(s.x, 180, colW, 6);

    ctx.textAlign = 'left'; ctx.fillStyle = s.col; ctx.font = `800 44px ${FONT_DISPLAY}`;
    clipText(ctx, s.tm.name || s.tm.tm, s.x + 24, 248, colW - 140, 'left');
    ctx.textAlign = 'right'; ctx.fillStyle = C.ink; ctx.font = `800 68px ${FONT_DISPLAY}`;
    ctx.fillText(s.gr.g, s.x + colW - 24, 258);

    ctx.textAlign = 'left'; ctx.fillStyle = C.subtle; ctx.font = `700 16px ${FONT_MONO}`;
    ctx.fillText(L('ACQUIRES:', '交易获得：'), s.x + 24, 310);
    s.sent.forEach((e, i) => {
      const pl = byId.get(e.id);
      const ry = 358 + i * 52;
      const drewT = drawCanvasPortrait(ctx, tradeImgMap.get(e.id), s.x + 24, ry - 30, 36, 44, { radius: 4, borderColor: s.col });
      const tx = drewT ? s.x + 70 : s.x + 24;
      ctx.fillStyle = C.ink; ctx.font = isZh() ? `700 24px ${FONT_SANS}` : `700 26px ${FONT_DISPLAY}`;
      clipText(ctx, `+ ${pl ? playerDisplayName(pl) : e.id}`, tx, ry, colW - (tx - s.x) - 24, 'left');
    });

    const mY = 530;
    const rows = [
      [L('PROJECTED 82G WINS', '预计 82 场胜场'), `${s.preW.toFixed(1)} → ${s.postW.toFixed(1)}`, `${s.dw >= 0 ? '+' : ''}${s.dw.toFixed(1)} W`, s.dw >= 0 ? C.green : C.red],
      [L('TITLE ODDS SWING', '夺冠概率变化'), `${s.preT.toFixed(1)}% → ${s.postT.toFixed(1)}%`, `${s.postT - s.preT >= 0 ? '+' : ''}${(s.postT - s.preT).toFixed(1)}%`, s.postT >= s.preT ? C.green : C.red],
    ];
    rows.forEach(([k, val, delta, dcol], i) => {
      const ry = mY + i * 240;
      ctx.fillStyle = C.bg; fillRR(ctx, s.x + 22, ry, colW - 44, 200, 6);
      ctx.textAlign = 'center';
      ctx.fillStyle = C.subtle; ctx.font = `700 16px ${FONT_MONO}`; ctx.fillText(k, s.x + colW / 2, ry + 42);
      ctx.fillStyle = C.ink; ctx.font = `800 40px ${FONT_DISPLAY}`; ctx.fillText(val, s.x + colW / 2, ry + 104);
      ctx.fillStyle = dcol; ctx.font = `800 32px ${FONT_MONO}`; ctx.fillText(delta, s.x + colW / 2, ry + 162);
    });
  });

  return canvas.toDataURL('image/png');
}

/* 6. 5-YEAR DYNASTY LEDGER POSTER */
export async function generateDynastyPosterDataUrl(dyn, startYear, meta = null) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  drawFrame(ctx, L('5-YEAR DYNASTY LEDGER', '五年王朝编年史'), `${startYear}–${startYear + Math.max(0, dyn.log.length - 1)}`, meta);

  const rings = dyn.log.filter((r) => r.champTm === dyn.focusTm).length;
  const totW = dyn.log.reduce((s, r) => s + r.focusW, 0);
  const totL = dyn.log.reduce((s, r) => s + r.focusL, 0);

  ctx.fillStyle = C.goldSoft; fillRR(ctx, 68, 178, W - 136, 194, 8);
  ctx.strokeStyle = C.gold; ctx.lineWidth = 2.5; strokeRR(ctx, 68, 178, W - 136, 194, 8);
  ctx.textAlign = 'center';
  ctx.fillStyle = C.goldText; ctx.font = `800 19px ${FONT_MONO}`;
  ctx.fillText(L('FRANCHISE 5-YEAR AGING-CURVE SIMULATION', '球队五年衰老曲线王朝模拟结果'), W / 2, 224);
  ctx.fillStyle = C.ink; ctx.font = `800 62px ${FONT_DISPLAY}`;
  ctx.fillText(`${dyn.focusTm}  ·  ${rings} 🏆  ·  ${totW}–${totL}`, W / 2, 304);
  ctx.fillStyle = C.muted; ctx.font = `600 18px ${FONT_MONO}`;
  ctx.fillText(`${dyn.log.length} ${L('Seasons Completed · 82G Regular Season + Best-of-7 Playoffs', '个完整模拟赛季 · 82场常规赛 + 七战四胜季后赛')}`, W / 2, 344);

  ctx.fillStyle = C.surface; fillRR(ctx, 68, 400, W - 136, 800, 6);
  ctx.strokeStyle = C.border; strokeRR(ctx, 68, 400, W - 136, 800, 6);
  ctx.fillStyle = C.blue; ctx.fillRect(68, 400, W - 136, 4);

  ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `800 26px ${FONT_DISPLAY}`;
  ctx.fillText(L('YEAR-BY-YEAR CHAMPIONSHIP CHRONICLE', '逐年总冠军与战绩档案'), 94, 446);

  dyn.log.forEach((r, i) => {
    const ry = 516 + i * 134;
    if (i > 0) { ctx.fillStyle = C.surfaceAlt; ctx.fillRect(94, ry - 48, W - 188, 1.5); }
    ctx.textAlign = 'left';
    ctx.fillStyle = C.blue; ctx.font = `800 40px ${FONT_DISPLAY}`; ctx.fillText(String(r.year), 94, ry);
    ctx.fillStyle = C.ink; ctx.font = isZh() ? `800 26px ${FONT_SANS}` : `800 30px ${FONT_DISPLAY}`;
    clipText(ctx, `🏆 ${formatDynastyChampLabel(r)}`, 206, ry - 4, 430, 'left');
    ctx.fillStyle = C.muted; ctx.font = `600 17px ${FONT_SANS}`;
    clipText(ctx, `FMVP: ${playerDisplayName(r.fmvpName)} · MVP: ${playerDisplayName(r.mvpName)}`, 206, ry + 26, 520, 'left');
    ctx.textAlign = 'right';
    ctx.fillStyle = r.champTm === dyn.focusTm ? C.goldText : C.ink;
    ctx.font = `800 26px ${FONT_MONO}`;
    ctx.fillText(`${dyn.focusTm} ${r.focusW}–${r.focusL}`, W - 94, ry - 2);
    ctx.fillStyle = C.subtle; ctx.font = `600 16px ${FONT_SANS}`;
    ctx.fillText(formatDynastyOutcome(r), W - 94, ry + 26);
  });

  return canvas.toDataURL('image/png');
}

/* 7. SPIN-DRAFT 5V5 PK POSTER (1080 × 1350) */
export async function generateDraftPkPosterDataUrl({
  labelA,
  labelB,
  rosterA = null,
  rosterB = null,
  evalA,
  evalB,
  matchup,
  seriesResult,
  spinRule = 'franchise',
  fitWeight = 0.28,
}, meta = null) {
  try { await document.fonts.ready; } catch { /* ignore */ }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const fitPct = Math.round(fitWeight * 100);
  const modeSub = spinRule === 'team_year'
    ? L(`Team × Year · ${fitPct}% Fit Weight`, `球队×年份 · ${fitPct}% 适配权重`)
    : L(`Franchise Wheel · ${fitPct}% Fit Weight`, `队史转盘 · ${fitPct}% 适配权重`);
  drawFrame(ctx, L('SPIN-DRAFT 5V5 PK', '转盘抽队 5v5 PK'), modeSub, meta);

  const pctA = (matchup.seriesProbA * 100).toFixed(1);
  const pctB = (matchup.seriesProbB * 100).toFixed(1);
  const favSide = matchup.seriesProbA >= 0.5 ? 'A' : 'B';

  // Top Verdict Banner
  ctx.fillStyle = C.ink; fillRR(ctx, 68, 174, W - 136, 176, 8);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#93C5FD'; ctx.font = `700 17px ${FONT_MONO}`;
  ctx.fillText(
    seriesResult
      ? L('BEST-OF-7 PK SERIES FINAL VERDICT', '七场四胜 5v5 实战 PK 终局裁决')
      : L('7-AXIS LINEUP FIT & SERIES WIN PROBABILITY', '七维阵容适配度与七战四胜胜率预测'),
    W / 2, 214
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = isZh() ? `800 42px ${FONT_SANS}` : `800 50px ${FONT_DISPLAY}`;
  const winScore = seriesResult
    ? (seriesResult.winner === 'A' ? `${seriesResult.wA}–${seriesResult.wB}` : `${seriesResult.wB}–${seriesResult.wA}`)
    : '';
  const headline = seriesResult
    ? `🏆 ${seriesResult.winner === 'A' ? labelA : labelB}  ${winScore}`
    : `${favSide === 'A' ? labelA : labelB}  ${L('FAVORED', '占优')}  (${favSide === 'A' ? pctA : pctB}%)`;
  clipText(ctx, headline, W / 2, 276, W - 180, 'center');

  ctx.fillStyle = '#FCD34D'; ctx.font = `700 19px ${FONT_MONO}`;
  const subline = seriesResult && seriesResult.mvp
    ? `${L('SERIES MVP:', '系列赛 MVP:')} ${playerDisplayName(seriesResult.mvp.player)} (${seriesResult.mvp.ppg}p / ${seriesResult.mvp.rpg}r / ${seriesResult.mvp.apg}a)`
    : `${labelA} ${matchup.totalPowerA.toFixed(1)} (${pctA}%)  vs.  ${labelB} ${matchup.totalPowerB.toFixed(1)} (${pctB}%)`;
  clipText(ctx, subline, W / 2, 322, W - 180, 'center');

  // Win Odds Ribbon
  const barX = 68; const barY = 368; const barW = W - 136;
  const wA = Math.max(24, (barW * matchup.seriesProbA));
  ctx.fillStyle = C.blue; fillRR(ctx, barX, barY, wA - 3, 18, 5);
  ctx.fillStyle = C.red; fillRR(ctx, barX + wA + 3, barY, barW - wA - 3, 18, 5);

  // Preload all 10 Draft PK starter portraits keyed by `${id}|${ver}|${tm}` preserving spun franchise jersey context!
  const pairSlots = [
    ...(evalA?.starters || []).map((st, idx) => ({ st, entry: rosterA?.[idx] || null })),
    ...(evalB?.starters || []).map((st, idx) => ({ st, entry: rosterB?.[idx] || null })),
  ].filter((x) => x.st?.player);
  const draftImgEntries = await Promise.all(
    pairSlots.map(async ({ st, entry }) => {
      const effVer = entry?.ver ?? st.ver ?? null;
      const effTm = entry?.tm || st.tm || null;
      const key = portraitCacheKey(st.player.id, effVer, effTm);
      return [key, await loadCanvasHeadshot(st.player, { ver: effVer, tm: effTm })];
    })
  );
  const draftImgMap = new Map(draftImgEntries);

  // Side-by-Side 5-Man Lineups + Fit Grades
  const SLOTS = ['PG', 'SG', 'SF', 'PF', 'C'];
  const colW = (W - 136 - 24) / 2;
  [
    { x: 68, title: labelA, ev: evalA, roster: rosterA, col: C.blue },
    { x: 68 + colW + 24, title: labelB, ev: evalB, roster: rosterB, col: C.red },
  ].forEach((s) => {
    ctx.fillStyle = C.surface; fillRR(ctx, s.x, 404, colW, 560, 6);
    ctx.strokeStyle = C.border; ctx.lineWidth = 1.5; strokeRR(ctx, s.x, 404, colW, 560, 6);
    ctx.fillStyle = s.col; ctx.fillRect(s.x, 404, colW, 6);

    ctx.textAlign = 'left'; ctx.fillStyle = s.col;
    ctx.font = isZh() ? `800 28px ${FONT_SANS}` : `800 34px ${FONT_DISPLAY}`;
    clipText(ctx, s.title, s.x + 22, 452, colW - 120, 'left');
    ctx.fillStyle = C.muted; ctx.font = `600 15px ${FONT_MONO}`;
    ctx.fillText(`${L('TAL', '战力')} ${s.ev.rawTalent.toFixed(1)} · ${L('FIT', '适配')} ${s.ev.fitIndex.toFixed(1)}`, s.x + 22, 480);

    // Grade Medallion
    ctx.fillStyle = s.ev.grade.bg; fillRR(ctx, s.x + colW - 84, 422, 62, 62, 8);
    ctx.strokeStyle = s.ev.grade.color; ctx.lineWidth = 2; strokeRR(ctx, s.x + colW - 84, 422, 62, 62, 8);
    ctx.textAlign = 'center'; ctx.fillStyle = s.ev.grade.color;
    ctx.font = `800 34px ${FONT_DISPLAY}`;
    ctx.fillText(s.ev.grade.grade, s.x + colW - 53, 464);

    // 5 Slots
    SLOTS.forEach((pos, idx) => {
      const ry = 532 + idx * 78;
      ctx.fillStyle = C.surfaceAlt; ctx.fillRect(s.x + 20, ry - 34, colW - 40, 1);
      ctx.fillStyle = s.col; fillRR(ctx, s.x + 20, ry - 20, 42, 28, 4);
      ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF'; ctx.font = `800 14px ${FONT_MONO}`;
      ctx.fillText(pos, s.x + 41, ry - 1);

      const inst = s.ev.starters[idx];
      if (inst) {
        const ent = s.roster?.[idx] || null;
        const dKey = portraitCacheKey(inst.player.id, ent?.ver ?? inst.ver ?? null, ent?.tm || inst.tm || null);
        const dImg = draftImgMap.get(dKey);
        const drewD = drawCanvasPortrait(ctx, dImg, s.x + 70, ry - 26, 40, 48, {
          radius: 5,
          borderColor: C.border,
        });
        const nmX = drewD ? s.x + 120 : s.x + 74;
        ctx.textAlign = 'left'; ctx.fillStyle = C.ink;
        ctx.font = isZh() ? `700 20px ${FONT_SANS}` : `700 22px ${FONT_DISPLAY}`;
        clipText(ctx, playerDisplayName(inst.player), nmX, ry - 1, s.x + colW - nmX - 74, 'left');
        ctx.fillStyle = C.subtle; ctx.font = `600 13.5px ${FONT_MONO}`;
        clipText(ctx, `${inst.verLabel || ''}${ent?.tm ? ` · ${ent.tm}` : ''} · ${inst.ppg.toFixed(1)}p/${inst.rpg.toFixed(1)}r/${inst.apg.toFixed(1)}a`, nmX, ry + 22, s.x + colW - nmX - 74, 'left');
        ctx.textAlign = 'right'; ctx.fillStyle = s.col; ctx.font = `800 20px ${FONT_MONO}`;
        ctx.fillText(inst.pkScore.toFixed(1), s.x + colW - 22, ry + 4);
      }
    });

    // Bottom mini 5-axis summary
    ctx.fillStyle = C.bg; fillRR(ctx, s.x + 20, 900, colW - 40, 46, 5);
    ctx.textAlign = 'center'; ctx.fillStyle = C.ink; ctx.font = `700 14px ${FONT_MONO}`;
    const ax = s.ev.axes;
    ctx.fillText(
      isZh()
        ? `球权 ${ax.usage} · 空间 ${ax.spacing} · 防守 ${ax.defense} · 组织 ${ax.playmaking} · 位置 ${ax.structure}`
        : `USG ${ax.usage} · SPC ${ax.spacing} · DEF ${ax.defense} · PM ${ax.playmaking} · POS ${ax.structure}`,
      s.x + colW / 2,
      928
    );
  });

  // Bottom Axis 7 Tactical Counter Box
  const y3 = 986;
  ctx.fillStyle = C.surface; fillRR(ctx, 68, y3, W - 136, 224, 6);
  ctx.strokeStyle = C.border; ctx.lineWidth = 1.5; strokeRR(ctx, 68, y3, W - 136, 224, 6);
  ctx.fillStyle = C.gold; ctx.fillRect(68, y3, W - 136, 4);

  ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `800 24px ${FONT_DISPLAY}`;
  ctx.fillText(L('AXIS 7 · HEAD-TO-HEAD TACTICAL COUNTER VERDICT', '第七维 · 对手针对性战术克制裁决'), 94, y3 + 42);

  const counters = (matchup.counters || []).slice(0, 3);
  if (counters.length) {
    counters.forEach((c, i) => {
      const ry = y3 + 92 + i * 44;
      const badgeCol = c.side === 'A' ? C.blue : C.red;
      ctx.fillStyle = badgeCol; fillRR(ctx, 94, ry - 20, 128, 28, 4);
      ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF'; ctx.font = `800 14px ${FONT_MONO}`;
      clipText(ctx, `${c.side === 'A' ? labelA : labelB} +${Math.abs(c.val).toFixed(1)}`, 158, ry - 1, 120, 'center');
      ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `600 19px ${FONT_SANS}`;
      clipText(ctx, c.text, 236, ry - 1, W - 330, 'left');
    });
  } else {
    ctx.fillStyle = C.muted; ctx.font = `600 20px ${FONT_SANS}`;
    ctx.fillText(L('Balanced scheme matchup — decided by 5-man chemistry and execution.', '双方阵型攻防均衡 — 胜负由五人默契度与球星硬解决定。'), 94, y3 + 114);
  }

  return canvas.toDataURL('image/png');
}
