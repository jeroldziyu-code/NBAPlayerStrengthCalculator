/* Unified Canvas 2D Share Poster Primitives (1080 × 1350 Swiss Editorial Print System)
 * Shared across all 13 NBA PSI poster modes (`shareCard.js` + `shareLab.js`):
 *  - Single Split Blue/Red `PSI` Emblem & Unified `NBA PSI` Masthead
 *  - Universal `CUSTOM FORMULA` watermark badge
 *  - Collision-free `${id}|${ver}|${tm}` portrait cache key helper
 */

import { L } from './i18n.js';

export const POSTER_W = 1080;
export const POSTER_H = 1350;

export const POSTER_COLORS = {
  bg: '#F7F6F2',
  surface: '#FFFFFF',
  surfaceAlt: '#EFECE5',
  ink: '#0D1526',
  text: '#0C1220',
  muted: '#475368',
  subtle: '#525E75',
  border: '#DDD8CE',
  borderStrong: '#C8C1B4',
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

export const FONT_DISPLAY = `'Barlow Condensed', "DIN Condensed", "Arial Narrow", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", -apple-system, sans-serif`;
export const FONT_SANS = `-apple-system, BlinkMacSystemFont, "PingFang SC", "HarmonyOS Sans SC", "Segoe UI", "Helvetica Neue", Roboto, "Microsoft YaHei", sans-serif`;
export const FONT_MONO = `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;

export function portraitCacheKey(id, ver = null, tm = null) {
  return `${String(id || '')}|${ver ?? ''}|${String(tm || '').toUpperCase()}`;
}

export function fillRoundRect(ctx, x, y, w, h, r) {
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

export function strokeRoundRect(ctx, x, y, w, h, r) {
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

export function drawClippedText(ctx, text, x, y, maxW, align = 'left') {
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

/**
 * Draw the unified Split Blue/Red `PSI` Emblem used on every single poster across the platform.
 */
export function drawUnifiedPsiEmblem(ctx, x = 68, y = 72, w = 48, h = 56) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + 8, y);
  ctx.arcTo(x + w, y, x + w, y + h, 8);
  ctx.arcTo(x + w, y + h, x, y + h, 8);
  ctx.arcTo(x, y + h, x, y, 8);
  ctx.arcTo(x, y, x + w, y, 8);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = POSTER_COLORS.blue;
  ctx.fillRect(x, y, w / 2, h);
  ctx.fillStyle = POSTER_COLORS.red;
  ctx.fillRect(x + w / 2, y, w / 2, h);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x + w / 2 - 1, y + 3, 2, h - 6);
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(h * 0.38)}px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PSI', x + w / 2, y + h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

/**
 * Draw the standardized `CUSTOM FORMULA` watermark badge when Weight Lab differs from official v1.4.
 */
export function drawCustomFormulaBadge(ctx, rightX, topY) {
  const badgeTxt = L('CUSTOM FORMULA', '自定义公式');
  ctx.font = `800 15px ${FONT_MONO}`;
  const bw = ctx.measureText(badgeTxt).width + 20;
  ctx.fillStyle = POSTER_COLORS.redSoft;
  fillRoundRect(ctx, rightX - bw, topY, bw, 24, 4);
  ctx.strokeStyle = 'rgba(200,16,46,0.35)';
  ctx.lineWidth = 1.2;
  strokeRoundRect(ctx, rightX - bw, topY, bw, 24, 4);
  ctx.fillStyle = POSTER_COLORS.red;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(badgeTxt, rightX - bw / 2, topY + 12);
  ctx.textBaseline = 'alphabetic';
}
