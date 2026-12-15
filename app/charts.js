/* Zero-dependency crisp SVG chart renderers for PSI v1.4 Calculator (Bilingual EN / 中文) */
import { L, getDimLabels, isZh } from './i18n.js';

function escXml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Render a 5-dimension skill radar SVG.
 * series: [{ label, dims: [d0..d4], stroke, fill, dashed? }]
 * Dimension Z-scores typically span [-1.5, +4.0]; mapped onto radius [0..1] via clamp((z+1.5)/5.5, 0.05, 1.0).
 */
export function renderRadarSVG(series, size = 280) {
  const DIM_LABELS = getDimLabels();
  const vw = Math.round(size * 1.40);
  const vh = size;
  const cx = vw / 2;
  const cy = vh / 2 + 6;
  const rMax = vh * 0.30;
  const n = 5;
  const zMin = -1.5;
  const zMax = 4.0;
  const mapR = (z) => {
    const t = Math.max(0.04, Math.min(1.0, (z - zMin) / (zMax - zMin)));
    return t * rMax;
  };
  const pt = (idx, r) => {
    const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
    return [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
  };

  // Concentric reference rings: z = -0.5, 0.0 (league avg), +1.5, +3.0, +4.0
  const rings = [-0.5, 0.0, 1.5, 3.0, 4.0];
  let gridSvg = '';
  for (const zv of rings) {
    const r = mapR(zv);
    const pts = Array.from({ length: n }, (_, i) => pt(i, r).map((v) => v.toFixed(1)).join(',')).join(' ');
    const isZero = zv === 0.0;
    gridSvg += `<polygon points="${pts}" fill="none" stroke="${isZero ? '#94A3B8' : '#E2E8F0'}" stroke-width="${isZero ? 1.4 : 1}" ${isZero ? 'stroke-dasharray="3 3"' : ''}/>`;
  }

  // Spokes + axis labels (generous horizontal room in wide viewBox)
  let axesSvg = '';
  for (let i = 0; i < n; i++) {
    const [x2, y2] = pt(i, rMax);
    axesSvg += `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#E2E8F0" stroke-width="1"/>`;
    const offset = i === 0 ? 15 : 16;
    const [lx, ly] = pt(i, rMax + offset);
    const anchor = Math.abs(lx - cx) < 12 ? 'middle' : lx > cx ? 'start' : 'end';
    axesSvg += `<text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="${anchor}" class="svg-axis-label">${escXml(DIM_LABELS[i])}</text>`;
  }

  // Data polygons
  let dataSvg = '';
  for (const s of series) {
    const coords = s.dims.map((z, i) => pt(i, mapR(z)));
    const polyPts = coords.map((c) => `${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
    dataSvg += `<polygon points="${polyPts}" fill="${s.fill}" stroke="${s.stroke}" stroke-width="2" ${s.dashed ? 'stroke-dasharray="4 3"' : ''}/>`;
    coords.forEach(([x, y], i) => {
      const tipTxt = `${s.label} — ${DIM_LABELS[i]}: ${s.dims[i] >= 0 ? '+' : ''}${s.dims[i].toFixed(2)} SD`;
      dataSvg += `<circle class="svg-tip-target" data-tip="${escXml(tipTxt)}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="${s.stroke}" stroke="#FFFFFF" stroke-width="1.3"><title>${escXml(tipTxt)}</title></circle>`;
    });
  }

  // Paint League Avg pill AFTER data polygons/vertices so dots never collide with the label
  const bottomY = cy + mapR(0.0) + 12;
  const lgAvgTxt = L('Lg Avg (0)', '联盟均值 (0)');
  const pillW = isZh() ? 78 : 68;
  const lgAvgPillSvg = `<rect x="${(cx - pillW / 2).toFixed(1)}" y="${(bottomY - 9.5).toFixed(1)}" width="${pillW}" height="13" rx="3" fill="#FFFFFF" fill-opacity="0.94" stroke="#E2E8F0" stroke-width="0.6"/><text x="${cx.toFixed(1)}" y="${bottomY.toFixed(1)}" text-anchor="middle" class="svg-micro-label">${escXml(lgAvgTxt)}</text>`;

  return `
    <svg viewBox="0 0 ${vw} ${vh}" class="radar-svg" role="img" aria-label="5-Dimension Skill Radar">
      ${gridSvg}
      ${axesSvg}
      ${dataSvg}
      ${lgAvgPillSvg}
    </svg>
  `;
}

/**
 * Render Full-Career Season-by-Season Strength Bar Chart (shows peaks, ABA years, missed playoffs, and negative dips).
 */
export function renderCareerTrajectorySVG(seasons, aVals, width = 680, height = 220) {
  const padL = 38;
  const padR = 14;
  const padT = 18;
  const padB = 34;
  const w = width - padL - padR;
  const h = height - padT - padB;

  const minA = Math.min(-0.6, ...aVals);
  const maxA = Math.max(2.4, ...aVals);
  const span = maxA - minA || 1;
  const yOf = (v) => padT + h - ((v - minA) / span) * h;
  const yZero = yOf(0);

  // Horizontal grid lines
  let grid = '';
  const ticks = [-1, 0, 1, 2, 3, 4].filter((t) => t >= minA - 0.1 && t <= maxA + 0.1);
  for (const t of ticks) {
    const y = yOf(t);
    const isZ = t === 0;
    grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="${isZ ? '#64748B' : '#E2E8F0'}" stroke-width="${isZ ? 1.2 : 1}" ${isZ ? '' : 'stroke-dasharray="2 3"'}/>`;
    grid += `<text x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" class="svg-micro-label">${t > 0 ? '+' + t : t}</text>`;
  }

  const n = seasons.length;
  const slot = w / Math.max(n, 1);
  const barW = Math.max(6, Math.min(24, slot * 0.68));
  const stepLabel = n > 14 ? 2 : 1;

  let bars = '';
  let labels = '';
  for (let i = 0; i < n; i++) {
    const s = seasons[i];
    const a = aVals[i];
    const cx = padL + slot * (i + 0.5);
    const x = cx - barW / 2;
    const yVal = yOf(a);
    const top = Math.min(yVal, yZero);
    const bh = Math.max(2, Math.abs(yZero - yVal));

    // Color coding: Live = emerald, NBA PO = NBA Royal Blue, Pre-77 Est. PO = muted slate-blue, ABA = crimson-slate, Negative = NBA Red, Missed PO = cool grey
    const ph = s[1];
    const lp = s[17] || 0;
    const isLive = lp > 0;
    const isABA = ph === 1 || ph === 2;
    const isPre76NBA = ph >= 3;
    const missedPO = s[5] <= 0;
    let fill = '#1D428A';
    if (a < 0) fill = '#C8102E';
    else if (isLive) fill = '#0F8A5F';
    else if (isABA) fill = '#991B3A';
    else if (missedPO) fill = '#9AA5B8';
    else if (isPre76NBA) fill = '#526DA1';

    const phNames = isZh()
      ? ['NBA', '早期ABA', '成熟ABA', 'NBA拓荒期', 'NBA经典8队', 'NBA扩军期']
      : ['NBA', 'ABA Early', 'ABA Mature', 'NBA Pioneer', 'NBA Classic', 'NBA Exp.'];
    const lgTag = isLive
      ? L(`PROVISIONAL LIVE ${s[0] - 1}-${String(s[0]).slice(-2)} (${Math.round(lp * 100)}%)`, `试运行实时 ${s[0] - 1}-${String(s[0]).slice(-2)} (${Math.round(lp * 100)}%)`)
      : (phNames[ph] || 'NBA');
    const rtsTxt = s[16] !== undefined ? ` | rTS: ${s[16] >= 0 ? '+' : ''}${s[16].toFixed(1)}%` : '';
    const isEstPo = s[19] === 1;
    const poTxt = s[5] > 0
      ? `${s[14].toFixed(2)}${isEstPo ? L(' (Est. PO)', ' (估算季后赛)') : ''}`
      : (isLive ? L('In Progress', '进行中') : L('Missed PO', '未进季后赛'));
    const tip = `${s[0]} (${lgTag} · ${s[2]}) | ${L('Season A', '赛季A值')}: ${a >= 0 ? '+' : ''}${a.toFixed(2)} | ${L('RS Z', '常规赛Z')}: ${s[12].toFixed(2)} | ${L('PO Z', '季后赛Z')}: ${poTxt}${rtsTxt} | ${s[6]}/${s[7]}/${s[8]}`;

    bars += `<rect class="traj-bar svg-tip-target" data-idx="${i}" data-tip="${escXml(tip)}" x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="2.5" fill="${fill}"><title>${escXml(tip)}</title></rect>`;

    if (i % stepLabel === 0 || i === n - 1) {
      const yrTxt = `'${String(s[0]).slice(-2)}`;
      labels += `<text x="${cx.toFixed(1)}" y="${height - 12}" text-anchor="middle" class="svg-micro-label">${yrTxt}</text>`;
    }
  }

  return `
    <svg viewBox="0 0 ${width} ${height}" class="traj-svg" role="img" aria-label="Season-by-Season Career Strength Trajectory">
      ${grid}
      ${bars}
      ${labels}
    </svg>
  `;
}

/**
 * Render Dual-Player Career Arc Overlay aligned by Career Year (1..maxN) for Head-to-Head Compare.
 */
export function renderDualTrajectorySVG(nameA, aValsA, nameB, aValsB, width = 680, height = 220) {
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const w = width - padL - padR;
  const h = height - padT - padB;

  const maxN = Math.max(aValsA.length, aValsB.length, 2);
  const allVals = [...aValsA, ...aValsB];
  const minA = Math.min(-0.5, ...allVals);
  const maxA = Math.max(2.5, ...allVals);
  const span = maxA - minA || 1;
  const yOf = (v) => padT + h - ((v - minA) / span) * h;
  const xOf = (idx) => padL + (idx / Math.max(maxN - 1, 1)) * w;

  let grid = '';
  for (const t of [-1, 0, 1, 2, 3, 4]) {
    if (t < minA - 0.1 || t > maxA + 0.1) continue;
    const y = yOf(t);
    grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="${t === 0 ? '#64748B' : '#E2E8F0'}" stroke-width="${t === 0 ? 1.2 : 1}" ${t === 0 ? '' : 'stroke-dasharray="2 3"'}/>`;
    grid += `<text x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" class="svg-micro-label">${t > 0 ? '+' + t : t}</text>`;
  }

  let xLabels = '';
  const step = maxN > 14 ? 2 : 1;
  for (let i = 0; i < maxN; i += step) {
    xLabels += `<text x="${xOf(i).toFixed(1)}" y="${height - 12}" text-anchor="middle" class="svg-micro-label">${isZh() ? `第${i + 1}年` : `Yr ${i + 1}`}</text>`;
  }

  const drawLine = (vals, color, nm) => {
    if (!vals.length) return '';
    const pts = vals.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    let out = `<polyline fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="${pts}"/>`;
    vals.forEach((v, i) => {
      const tipTxt = `${nm} — ${isZh() ? `第 ${i + 1} 年` : `Year ${i + 1}`}: ${v >= 0 ? '+' : ''}${v.toFixed(2)} A`;
      out += `<circle class="svg-tip-target" data-tip="${escXml(tipTxt)}" cx="${xOf(i).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="4.0" fill="${color}" stroke="#FFF" stroke-width="1.3"><title>${escXml(tipTxt)}</title></circle>`;
    });
    return out;
  };

  return `
    <svg viewBox="0 0 ${width} ${height}" class="traj-svg" role="img" aria-label="Dual Career Arc Overlay">
      ${grid}
      ${xLabels}
      ${drawLine(aValsA, '#1D428A', nameA)}
      ${drawLine(aValsB, '#C8102E', nameB)}
    </svg>
  `;
}

/**
 * Disciplined smart short-name formatter for tight spatial SVG diagrams (Court / Bench).
 * English: "Stephen Curry" -> "S. Curry", "Shai Gilgeous-Alexander" -> "S. Gilgeous-A."
 * Chinese: "斯蒂芬·库里" -> "库里", "朱利叶斯·欧文 (J博士)" -> "欧文 (J博士)"
 */
export function formatCourtShortName(playerObj, displayNameFn, maxEnLen = 14) {
  if (!playerObj) return '—';
  const raw = String(displayNameFn(playerObj) || '').trim();
  if (!raw) return '—';
  if (isZh()) {
    const clean = raw.replace(/\s*\([^)]*\)/g, '').trim();
    if (clean.includes('·')) {
      const parts = clean.split('·');
      const last = parts[parts.length - 1];
      return last.length > 6 ? last.slice(0, 5) + '…' : last;
    }
    return clean.length > 6 ? clean.slice(0, 5) + '…' : clean;
  }
  if (raw.length <= maxEnLen) return raw;
  const parts = raw.split(/\s+/);
  if (parts.length >= 2) {
    const firstInitial = parts[0].replace(/[^A-Za-zÀ-ÿ]/g, '').charAt(0);
    const rest = parts.slice(1).join(' ');
    const compact = `${firstInitial}. ${rest}`;
    if (compact.length <= maxEnLen) return compact;
    // Handle hyphenated surnames like Gilgeous-Alexander -> S. Gilgeous-A.
    if (rest.includes('-')) {
      const [h1, h2] = rest.split('-');
      const hyph = `${firstInitial}. ${h1}-${h2.charAt(0)}.`;
      if (hyph.length <= maxEnLen + 1) return hyph;
    }
    return compact.slice(0, maxEnLen - 1) + '…';
  }
  return raw.slice(0, maxEnLen - 1) + '…';
}

/**
 * Render an NBA Blue vs. Crimson Spatial Full-Court 8-Man Rotation SVG (5 Starters on Court + 3 Substitutes on Sideline Bench).
 * Accepts resolved player instances ({ player, verLabel, psiCost }) OR raw player objects.
 */
export function renderCourt8ManSVG(teamAName, instsA, teamBName, instsB, displayNameFn) {
  const w = 820;
  const h = 412;
  const courtH = 330;
  const posA = [
    { slot: 'PG', x: 274, y: 168 },
    { slot: 'SG', x: 196, y: 74 },
    { slot: 'SF', x: 196, y: 262 },
    { slot: 'PF', x: 96, y: 122 },
    { slot: 'C', x: 96, y: 214 },
  ];
  const posB = [
    { slot: 'PG', x: 546, y: 168 },
    { slot: 'SG', x: 624, y: 74 },
    { slot: 'SF', x: 624, y: 262 },
    { slot: 'PF', x: 724, y: 122 },
    { slot: 'C', x: 724, y: 214 },
  ];
  const benchSlots = ['6TH', '7TH', '8TH'];

  const renderNode = (cfg, inst, color) => {
    const pObj = inst?.player || (inst?.n ? inst : null);
    const fullNm = pObj ? displayNameFn(pObj) : '—';
    const shortNm = formatCourtShortName(pObj, displayNameFn, 14);
    const psiVal = inst?.psiCost ?? pObj?._psi;
    const psiTxt = psiVal !== undefined && psiVal !== null ? psiVal.toFixed(1) : '–';
    const verTxt = inst?.verLabel ? ` ${inst.verLabel}` : '';
    const tip = pObj ? `${cfg.slot} · ${fullNm}${verTxt} · PSI ${psiTxt}` : `${cfg.slot} · Empty`;
    return `
      <g class="court-node svg-tip-target" data-tip="${escXml(tip)}">
        <rect x="${cfg.x - 68}" y="${cfg.y - 22}" width="136" height="44" rx="4" fill="#FFFFFF" stroke="${color}" stroke-width="1.6"/>
        <rect x="${cfg.x - 68}" y="${cfg.y - 22}" width="26" height="44" rx="3" fill="${color}"/>
        <text x="${cfg.x - 55}" y="${cfg.y + 4}" text-anchor="middle" fill="#FFFFFF" font-size="10.5" font-weight="800" font-family="var(--font-mono)">${cfg.slot}</text>
        <text x="${cfg.x - 36}" y="${cfg.y - 4}" text-anchor="start" fill="#0C1220" font-size="10.5" font-weight="700">${escXml(shortNm)}</text>
        <text x="${cfg.x - 36}" y="${cfg.y + 12}" text-anchor="start" fill="${color}" font-size="9.8" font-weight="700" font-family="var(--font-mono)">${escXml(psiTxt + verTxt)}</text>
      </g>`;
  };

  const renderBenchChip = (slot, inst, x, y, color) => {
    const pObj = inst?.player || (inst?.n ? inst : null);
    const fullNm = pObj ? displayNameFn(pObj) : L('Empty Sub', '空缺替补');
    const shortNm = pObj ? formatCourtShortName(pObj, displayNameFn, 12) : fullNm;
    const verTxt = inst?.verLabel ? ` ${inst.verLabel}` : '';
    const psiVal = inst?.psiCost ?? pObj?._psi;
    const psiTxt = psiVal !== undefined && psiVal !== null ? psiVal.toFixed(0) : '–';
    const tip = `${slot} · ${fullNm}${verTxt} · PSI ${psiTxt}`;
    return `
      <g class="svg-tip-target" data-tip="${escXml(tip)}">
        <rect x="${x}" y="${y}" width="124" height="36" rx="3" fill="#FFFFFF" stroke="${color}" stroke-opacity="0.5" stroke-width="1.2"/>
        <rect x="${x}" y="${y}" width="28" height="36" rx="2.5" fill="${color}" fill-opacity="0.14"/>
        <text x="${x + 14}" y="${y + 21}" text-anchor="middle" fill="${color}" font-size="9.5" font-weight="800" font-family="var(--font-mono)">${slot}</text>
        <text x="${x + 34}" y="${y + 15}" text-anchor="start" fill="#0C1220" font-size="10" font-weight="700">${escXml(shortNm)}</text>
        <text x="${x + 34}" y="${y + 28}" text-anchor="start" fill="#475368" font-size="9.2" font-family="var(--font-mono)">PSI ${escXml(psiTxt + verTxt)}</text>
      </g>`;
  };

  const shortTeamHdr = (nm) => {
    const clean = String(nm || '').replace(/\s*\([^)]*\)\s*/g, '').replace(/\s*（[^）]*）\s*/g, '').trim() || String(nm || '');
    return clean.length > 30 ? clean.slice(0, 29) + '…' : clean;
  };
  const hdrA = shortTeamHdr(teamAName);
  const hdrB = shortTeamHdr(teamBName);

  return `
    <svg viewBox="0 0 ${w} ${h}" class="court-svg" role="img" aria-label="8-Man Basketball Court & Bench Formation">
      <!-- Clean Architectural Hardwood / Studio Floor -->
      <rect x="8" y="8" width="${w - 16}" height="${courtH - 8}" rx="4" fill="#FAF9F5" stroke="#D1CCC0" stroke-width="1.5"/>
      <!-- Subtle NBA Blue / Red Half Tint -->
      <rect x="9" y="9" width="${(w - 18) / 2}" height="${courtH - 10}" fill="rgba(29,66,138,0.032)"/>
      <rect x="${w / 2}" y="9" width="${(w - 18) / 2}" height="${courtH - 10}" fill="rgba(200,16,46,0.032)"/>
      <!-- Center Line & NBA Tri-Color Center Circle -->
      <line x1="${w / 2}" y1="8" x2="${w / 2}" y2="${courtH}" stroke="#D1CCC0" stroke-width="1.5"/>
      <circle cx="${w / 2}" cy="${courtH / 2 + 4}" r="38" fill="#FFFFFF" stroke="#D1CCC0" stroke-width="1.5"/>
      <path d="M ${w / 2} ${courtH / 2 - 16} A 20 20 0 0 0 ${w / 2} ${courtH / 2 + 24} Z" fill="#1D428A" opacity="0.16"/>
      <path d="M ${w / 2} ${courtH / 2 - 16} A 20 20 0 0 1 ${w / 2} ${courtH / 2 + 24} Z" fill="#C8102E" opacity="0.16"/>
      <text x="${w / 2}" y="${courtH / 2 + 8}" text-anchor="middle" fill="#0C1220" font-size="11" font-weight="800" letter-spacing="1.5">VS</text>
      <!-- Left Key & 3PT Arc (Team A) -->
      <rect x="8" y="${courtH / 2 - 54}" width="134" height="114" fill="rgba(29,66,138,0.055)" stroke="#1D428A" stroke-opacity="0.28" stroke-width="1.2"/>
      <path d="M 8 40 L 82 40 A 142 142 0 0 1 82 ${courtH - 32} L 8 ${courtH - 32}" fill="none" stroke="#1D428A" stroke-opacity="0.26" stroke-width="1.3" stroke-dasharray="4 3"/>
      <!-- Right Key & 3PT Arc (Team B) -->
      <rect x="${w - 142}" y="${courtH / 2 - 54}" width="134" height="114" fill="rgba(200,16,46,0.055)" stroke="#C8102E" stroke-opacity="0.28" stroke-width="1.2"/>
      <path d="M ${w - 8} 40 L ${w - 82} 40 A 142 142 0 0 0 ${w - 82} ${courtH - 32} L ${w - 8} ${courtH - 32}" fill="none" stroke="#C8102E" stroke-opacity="0.26" stroke-width="1.3" stroke-dasharray="4 3"/>
      <!-- Team Corner Headers -->
      <text x="20" y="26" fill="#1D428A" font-size="11" font-weight="800" letter-spacing="0.4">${escXml(hdrA)}</text>
      <text x="${w - 20}" y="26" text-anchor="end" fill="#C8102E" font-size="11" font-weight="800" letter-spacing="0.4">${escXml(hdrB)}</text>
      <!-- Starting 5 Spatial Nodes -->
      ${posA.map((cfg, i) => renderNode(cfg, instsA[i], '#1D428A')).join('')}
      ${posB.map((cfg, i) => renderNode(cfg, instsB[i], '#C8102E')).join('')}
      <!-- Sideline Bench Substitutes Strip (6TH / 7TH / 8TH) -->
      <rect x="8" y="${courtH + 8}" width="${(w - 24) / 2}" height="66" rx="4" fill="#EDF2FA" stroke="#D1CCC0" stroke-width="1"/>
      <text x="18" y="${courtH + 22}" fill="#1D428A" font-size="9.5" font-weight="800" letter-spacing="0.6">${escXml(L('TEAM A BENCH SUBSTITUTES (6TH–8TH)', '蓝队替补轮换席（6TH–8TH）'))}</text>
      ${benchSlots.map((sl, i) => renderBenchChip(sl, instsA[5 + i], 16 + i * 129, courtH + 30, '#1D428A')).join('')}

      <rect x="${w / 2 + 4}" y="${courtH + 8}" width="${(w - 24) / 2}" height="66" rx="4" fill="#FDF0F2" stroke="#D1CCC0" stroke-width="1"/>
      <text x="${w / 2 + 14}" y="${courtH + 22}" fill="#C8102E" font-size="9.5" font-weight="800" letter-spacing="0.6">${escXml(L('TEAM B BENCH SUBSTITUTES (6TH–8TH)', '红队替补轮换席（6TH–8TH）'))}</text>
      ${benchSlots.map((sl, i) => renderBenchChip(sl, instsB[5 + i], w / 2 + 12 + i * 129, courtH + 30, '#C8102E')).join('')}
    </svg>
  `;
}

/**
 * Bind custom instant hover + touch-tap floating SVG tooltips globally via delegation.
 * Replaces slow desktop-only native <title> tooltips across Trajectory, Radar, Dual Arc & Court SVGs.
 */
let svgTooltipWired = false;
export function initGlobalSvgTooltips() {
  if (svgTooltipWired || typeof document === 'undefined') return;
  svgTooltipWired = true;
  const tipEl = document.getElementById('svg-chart-tooltip');
  if (!tipEl) return;

  let activeTarget = null;
  const positionTip = (clientX, clientY) => {
    tipEl.hidden = false;
    const rect = tipEl.getBoundingClientRect();
    const pad = 10;
    let x = clientX + 12;
    let y = clientY - rect.height - 12;
    if (x + rect.width > window.innerWidth - pad) {
      x = Math.max(pad, window.innerWidth - rect.width - pad);
    }
    if (y < pad) {
      y = Math.min(window.innerHeight - rect.height - pad, clientY + 16);
    }
    tipEl.style.left = `${Math.round(x)}px`;
    tipEl.style.top = `${Math.round(y)}px`;
  };

  const showFor = (target, x, y) => {
    const text = target?.getAttribute('data-tip');
    if (!text) return;
    activeTarget = target;
    tipEl.textContent = text;
    positionTip(x, y);
  };

  const hideTip = () => {
    activeTarget = null;
    tipEl.hidden = true;
  };

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const target = e.target?.closest?.('.svg-tip-target');
    if (target) showFor(target, e.clientX, e.clientY);
    else if (activeTarget) hideTip();
  });

  document.addEventListener('click', (e) => {
    const target = e.target?.closest?.('.svg-tip-target');
    if (target) {
      const r = target.getBoundingClientRect();
      showFor(target, e.clientX || (r.left + r.width / 2), e.clientY || r.top);
    } else if (activeTarget) {
      hideTip();
    }
  });

  window.addEventListener('scroll', hideTip, { passive: true, capture: true });
}
