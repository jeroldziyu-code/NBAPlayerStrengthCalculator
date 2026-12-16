/* Pillar 3 Extended Views: 2–4 Player & Exact Single-Season Comparator + Blind Resume ("Test Your Bias")
 * Also exports `renderForecastConeSVG` & `BLIND_MATCHUPS` for the Universal Player Drawer and tests.
 */

import { renderRadarSVG } from './charts.js';
import { renderAvatarHtml } from './headshots.js';
import {
  L,
  getArchetypeLabel,
  matchesPlayerQuery,
  playerDisplayName,
} from './i18n.js';
import { classifyPlayerArchetype } from './dataStore.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const MULTI_COLORS = [
  { stroke: '#1D428A', fill: 'rgba(29, 66, 138, 0.14)', cls: 'pill-blue' },
  { stroke: '#C8102E', fill: 'rgba(200, 16, 46, 0.14)', cls: 'pill-red' },
  { stroke: '#B6862C', fill: 'rgba(182, 134, 44, 0.14)', cls: 'pill-gold' },
  { stroke: '#0A6B49', fill: 'rgba(10, 107, 73, 0.14)', cls: 'pill-green' },
];

export const BLIND_MATCHUPS = [
  { id: 'duncan_kobe', a: 'duncati01', b: 'bryanko01', tagEn: 'Rings vs. Two-Way Floor', tagZh: '双冠王 vs 攻防基石' },
  { id: 'mj_lebron', a: 'jordami01', b: 'jamesle01', tagEn: 'Highest Peak vs. Longest River', tagZh: '最高的山 vs 最长的河' },
  { id: 'wilt_russell', a: 'chambwi01', b: 'russebi01', tagEn: 'Statistical God vs. 11 Rings', tagZh: '数据天神 vs 十一冠王' },
  { id: 'shaq_hakeem', a: 'onealsh01', b: 'olajuha01', tagEn: 'Paint Force vs. Two-Way Dream', tagZh: '内线巨无霸 vs 攻防大梦' },
  { id: 'curry_magic', a: 'curryst01', b: 'johnsma02', tagEn: 'Gravity Revolution vs. Showtime', tagZh: '三分革命 vs 魔术师控场' },
  { id: 'jokic_bird', a: 'jokicni01', b: 'birdla01', tagEn: 'Point-Center vs. Larry Legend', tagZh: '组织中锋 vs 伯德传奇' },
  { id: 'kg_dirk', a: 'garneke01', b: 'nowitdi01', tagEn: 'Defensive Unicorn vs. Solo Carry', tagZh: '防守独角兽 vs 单核封神' },
  { id: 'cp3_stockton', a: 'paulch01', b: 'stockjo01', tagEn: 'Point God vs. Ironman', tagZh: '控卫之神 vs 铁人助攻王' },
  { id: 'kd_drj', a: 'duranke01', b: 'ervinju01', tagEn: '7-Foot Scorer vs. ABA Icon', tagZh: '死神得分手 vs 跨越双联盟' },
  { id: 'wade_harden', a: 'wadedw01', b: 'hardeja01', tagEn: 'Playoff Flash vs. Offensive Engine', tagZh: '季后赛闪电 vs 进攻大核' },
  { id: 'sga_luka', a: 'gilgesh01', b: 'doncilu01', tagEn: 'Two-Way Prime vs. Heliocentric', tagZh: '攻防一体 vs 持球大核' },
  { id: 'kawhi_pippen', a: 'leonaka01', b: 'pippesc01', tagEn: 'Two-Way Claw vs. Dynasty Wing', tagZh: '双 FMVP 锋线 vs 王朝二当家' },
];

export function renderForecastConeSVG(player, fc) {
  const W = 680;
  const H = 250;
  const padL = 46;
  const padR = 26;
  const padT = 22;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const hist = (player.s || [])
    .slice()
    .sort((a, b) => a[0] - b[0])
    .map((s) => ({
      yr: s[0],
      a: s[5] > 0 ? 0.42 * (s[12] || 0) + 0.58 * (s[14] || 0) : (s[12] || 0) * 0.9,
      isLive: (s[17] || 0) > 0,
    }));

  const fut = fc.points;
  const allYrs = [...hist.map((h) => h.yr), ...fut.slice(1).map((f) => f.yr)];
  const minYr = Math.min(...allYrs);
  const maxYr = Math.max(...allYrs);
  const allVals = [
    ...hist.map((h) => h.a),
    ...fut.flatMap((f) => [f.p10, f.p50, f.p90]),
    0,
  ];
  const minV = Math.min(-0.8, Math.floor(Math.min(...allVals) * 2) / 2);
  const maxV = Math.max(3.2, Math.ceil(Math.max(...allVals) * 2) / 2);

  const sx = (yr) => padL + ((yr - minYr) / Math.max(1, maxYr - minYr)) * plotW;
  const sy = (v) => padT + plotH - ((v - minV) / Math.max(0.5, maxV - minV)) * plotH;

  const histPath = hist.map((h, i) => `${i === 0 ? 'M' : 'L'}${sx(h.yr).toFixed(1)},${sy(h.a).toFixed(1)}`).join(' ');
  const p50Path = fut.map((f, i) => `${i === 0 ? 'M' : 'L'}${sx(f.yr).toFixed(1)},${sy(f.p50).toFixed(1)}`).join(' ');
  const coneUpper = fut.map((f) => `${sx(f.yr).toFixed(1)},${sy(f.p90).toFixed(1)}`).join(' ');
  const coneLower = fut.slice().reverse().map((f) => `${sx(f.yr).toFixed(1)},${sy(f.p10).toFixed(1)}`).join(' ');
  const zeroY = sy(0);
  const lastHist = hist[hist.length - 1];
  const yTicks = [minV, 0, Math.round((maxV / 2) * 2) / 2, maxV];

  return `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">
      <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="#FAF9F5" stroke="#DDD8CE"/>
      ${yTicks.map((t) => `
        <line x1="${padL}" y1="${sy(t).toFixed(1)}" x2="${padL + plotW}" y2="${sy(t).toFixed(1)}" stroke="${t === 0 ? '#B9B1A2' : '#ECE8DF'}" stroke-dasharray="${t === 0 ? '4 4' : ''}"/>
        <text x="${padL - 8}" y="${(sy(t) + 3.5).toFixed(1)}" text-anchor="end" font-family="var(--font-mono)" font-size="10" fill="#5C687E">${t >= 0 ? '+' : ''}${t.toFixed(1)}</text>
      `).join('')}

      <polygon points="${coneUpper} ${coneLower}" fill="rgba(29, 66, 138, 0.14)" stroke="rgba(29, 66, 138, 0.25)" stroke-width="1"/>
      <path d="${p50Path}" fill="none" stroke="#1D428A" stroke-width="2.2" stroke-dasharray="5 4"/>

      <path d="${histPath}" fill="none" stroke="#0D1526" stroke-width="2.5" stroke-linejoin="round"/>
      ${hist.map((h) => `<circle cx="${sx(h.yr).toFixed(1)}" cy="${sy(h.a).toFixed(1)}" r="${h.isLive ? 4.5 : 3}" fill="${h.isLive ? '#C8102E' : '#0D1526'}"/>`).join('')}

      ${lastHist ? `
        <line x1="${sx(lastHist.yr).toFixed(1)}" y1="${padT}" x2="${sx(lastHist.yr).toFixed(1)}" y2="${padT + plotH}" stroke="#C8102E" stroke-width="1" stroke-dasharray="3 3" opacity="0.6"/>
        <text x="${sx(lastHist.yr).toFixed(1)}" y="${padT + 13}" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" font-weight="700" fill="#C8102E">${L('NOW', '当前')}</text>
      ` : ''}

      <text x="${padL}" y="${H - 10}" text-anchor="start" font-family="var(--font-mono)" font-size="10" fill="#5C687E">${minYr}</text>
      <text x="${padL + plotW / 2}" y="${H - 10}" text-anchor="middle" font-family="var(--font-mono)" font-size="10" fill="#5C687E">${Math.round((minYr + maxYr) / 2)}</text>
      <text x="${padL + plotW}" y="${H - 10}" text-anchor="end" font-family="var(--font-mono)" font-size="10" fill="#1D428A" font-weight="700">${maxYr} (${L('Proj.', '预测')})</text>
      <text x="${padL + plotW - 6}" y="${sy(fut[fut.length - 1].p90) - 4}" text-anchor="end" font-family="var(--font-mono)" font-size="9.5" fill="#1D428A" font-weight="700">P90</text>
      <text x="${padL + plotW - 6}" y="${sy(fut[fut.length - 1].p10) + 12}" text-anchor="end" font-family="var(--font-mono)" font-size="9.5" fill="#5C687E">P10</text>
      <line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${padL + plotW}" y2="${zeroY.toFixed(1)}" stroke="#B9B1A2" stroke-width="1" opacity="0.4"/>
    </svg>
  `;
}

export function renderMultiCompareView(container, state, cb) {
  const byId = state.data?.byId || state.byId;
  const ranked = state.data?.ranked || state.ranked || [];
  if (!Array.isArray(state.multiSlots) || state.multiSlots.length < 2) {
    state.multiSlots = [
      { id: 'jordami01', ver: 'career' },
      { id: 'jamesle01', ver: 'career' },
      { id: 'abdulka01', ver: 'career' },
      { id: 'jokicni01', ver: 'career' },
    ];
  }
  const slots = state.multiSlots.slice(0, 4);

  const presets = [
    {
      label: L('GOAT 4-Way (Career)', '历史总统山 4 人对比'),
      slots: [{ id: 'jordami01', ver: 'career' }, { id: 'jamesle01', ver: 'career' }, { id: 'abdulka01', ver: 'career' }, { id: 'russebi01', ver: 'career' }],
    },
    {
      label: L("Peak Centers ('00 Shaq / '23 Jokić / '94 Hakeem / '67 Wilt)", "中锋巅峰单季 ('00奥尼尔/'23约基奇/'94大梦/'67张伯伦)"),
      slots: [{ id: 'onealsh01', ver: '2000' }, { id: 'jokicni01', ver: '2023' }, { id: 'olajuha01', ver: '1994' }, { id: 'chambwi01', ver: '1967' }],
    },
    {
      label: L("Peak Guards ('91 MJ / '16 Curry / '87 Magic / '06 Kobe)", "后卫巅峰单季 ('91乔丹/'16库里/'87魔术师/'06科比)"),
      slots: [{ id: 'jordami01', ver: '1991' }, { id: 'curryst01', ver: '2016' }, { id: 'johnsma02', ver: '1987' }, { id: 'bryanko01', ver: '2006' }],
    },
  ];

  const resolved = slots.map((sl, idx) => {
    const p = byId.get(sl.id) || ranked[idx] || ranked[0];
    const yrNum = sl.ver !== 'career' ? Number(sl.ver) : null;
    const sRow = yrNum ? (p.s || []).find((r) => r[0] === yrNum) : null;
    const dims = sRow && Array.isArray(sRow[18]) ? sRow[18].map((v) => (v == null ? 0 : v / 10)) : (p.pd || [0, 0, 0, 0, 0]);
    const label = sRow ? `'${String(yrNum).slice(-2)} ${playerDisplayName(p)}` : playerDisplayName(p);
    return { p, ver: sRow ? String(yrNum) : 'career', sRow, dims, label, col: MULTI_COLORS[idx] };
  });

  const radarSvg = renderRadarSVG(
    resolved.map((r) => ({ label: r.label, dims: r.dims, stroke: r.col.stroke, fill: r.col.fill })),
    285
  );

  const anySeasonMode = resolved.some((r) => r.sRow);
  const metrics = anySeasonMode
    ? [
        [L('Season / Career', '对比版本'), (r) => (r.sRow ? `${r.sRow[0]} (${r.sRow[2]})` : L('Full Career', '完整生涯')), null],
        ['PPG', (r) => (r.sRow ? r.sRow[6] : r.p.ppg), (v) => v.toFixed(1)],
        ['RPG', (r) => (r.sRow ? r.sRow[7] : r.p.rpg), (v) => v.toFixed(1)],
        ['APG', (r) => (r.sRow ? r.sRow[8] : r.p.apg), (v) => v.toFixed(1)],
        ['TS% / rTS%', (r) => (r.sRow ? r.sRow[16] : r.p.pd[0]), (v, r) => (r.sRow ? `${r.sRow[9].toFixed(1)}% (${v >= 0 ? '+' : ''}${v.toFixed(1)})` : `${v >= 0 ? '+' : ''}${v.toFixed(2)} SD`)],
        ['RS Z', (r) => (r.sRow ? r.sRow[12] : r.p._pk / 25), (v, r) => (r.sRow ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}` : `${r.p._pk.toFixed(1)} Prm`)],
        ['PO Z', (r) => (r.sRow && r.sRow[5] > 0 ? r.sRow[14] : -99), (v, r) => (r.sRow && r.sRow[5] > 0 ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}` : '—')],
        [L('Defense SD', '防守标准差'), (r) => r.dims[1], (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`],
        [L('All-Time PSI', '历史综合 PSI'), (r) => r.p._psi, (v) => v.toFixed(2)],
      ]
    : [
        [L('All-Time Rank', '历史排名'), (r) => -r.p._rank, (_v, r) => `#${r.p._rank}`],
        [L('Total PSI', '综合 PSI'), (r) => r.p._psi, (v) => v.toFixed(2)],
        [L('Ability Index', '球场硬实力'), (r) => r.p._ab, (v) => v.toFixed(1)],
        [L('7-Yr Prime Kernel', '7年巅峰核'), (r) => r.p._pk, (v) => v.toFixed(1)],
        [L('Career Longevity', '生涯累积'), (r) => r.p._cm, (v) => v.toFixed(1)],
        [L('Earned Honors', '官方荣誉'), (r) => r.p._hn, (v) => v.toFixed(1)],
        [L('Rings / FMVP / MVP', '冠军/FMVP/MVP'), (r) => r.p._rings * 3 + r.p._fmvp * 2 + r.p._mvp, (_v, r) => `${r.p._rings} / ${r.p._fmvp} / ${r.p._mvp}`],
        [L('Career PPG / RPG / APG', '场均 得分/板/助'), (r) => r.p.ppg, (_v, r) => `${r.p.ppg.toFixed(1)} / ${r.p.rpg.toFixed(1)} / ${r.p.apg.toFixed(1)}`],
      ];

  container.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px">
      <div class="subtabs" id="multi-presets" style="margin-bottom:0">
        ${presets.map((pr, i) => `<button type="button" class="subtab" data-mpre="${i}">${esc(pr.label)}</button>`).join('')}
      </div>
      ${slots.length < 4 ? `<button type="button" class="lab-btn lab-btn-sm lab-btn-primary" id="btn-multi-add">+ ${L('Add Slot', '添加球员')} (${slots.length}/4)</button>` : ''}
    </div>

    <div class="grid-2" style="margin-bottom:16px">
      ${resolved.map((r, idx) => {
        const yrs = [...new Set((r.p.s || []).map((x) => x[0]))].sort((a, b) => b - a);
        return `
          <div class="sheet" style="border-top:3px solid ${r.col.stroke};padding:12px 14px">
            <div style="display:flex;gap:8px;align-items:center">
              <span style="cursor:pointer" data-open-pid="${esc(r.p.id)}">${renderAvatarHtml(r.p, { size: 'sm', ver: r.ver !== 'career' ? Number(r.ver) : null, tm: r.sRow?.[2] || null })}</span>
              <span class="pill ${r.col.cls}">P${idx + 1}</span>
              <div class="ac-wrap" style="flex:1;min-width:0">
                <input class="lab-input multi-inp" data-midx="${idx}" style="width:100%;height:30px" value="${esc(playerDisplayName(r.p))}" />
                <div class="ac-list multi-list" data-midx="${idx}"></div>
              </div>
              <select class="lab-select multi-ver" data-midx="${idx}" style="height:30px">
                <option value="career" ${r.ver === 'career' ? 'selected' : ''}>${L('Career', '生涯')}</option>
                ${yrs.map((y) => `<option value="${y}" ${r.ver === String(y) ? 'selected' : ''}>${y}</option>`).join('')}
              </select>
              ${slots.length > 2 ? `<button type="button" class="lab-btn lab-btn-sm lab-btn-ghost multi-rm" data-midx="${idx}" title="${L('Remove slot', '移除')}">✕</button>` : ''}
            </div>
          </div>`;
      }).join('')}
    </div>

    <div class="grid-12-8">
      <div class="sheet sheet-ink">
        <div class="sheet-head">
          <h3>${anySeasonMode ? L(`${resolved.length}-Way Exact Single-Season & Career Matrix`, `${resolved.length} 方单季与生涯精确对比矩阵`) : L(`${resolved.length}-Way All-Time Career Matrix`, `${resolved.length} 方历史生涯核心对比矩阵`)}</h3>
          <span class="sheet-sub">${L('Leader per row highlighted', '每项领跑者高亮')}</span>
        </div>
        <div class="table-scroll">
          <table class="ed-table">
            <thead>
              <tr>
                <th>${L('Metric', '指标')}</th>
                ${resolved.map((r) => `<th class="r" style="color:${r.col.stroke};cursor:pointer" data-open-pid="${esc(r.p.id)}">${esc(r.label)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${metrics.map(([lbl, getter, fmt]) => {
                const vals = resolved.map((r) => getter(r));
                const maxV = fmt ? Math.max(...vals.filter((v) => typeof v === 'number')) : null;
                return `
                  <tr>
                    <td><strong>${esc(lbl)}</strong></td>
                    ${resolved.map((r, i) => {
                      const v = vals[i];
                      const isWin = fmt && typeof v === 'number' && v === maxV && v > -50;
                      const txt = fmt ? fmt(v, r) : String(v);
                      return `<td class="r num" style="${isWin ? `font-weight:800;color:${r.col.stroke}` : ''}">${esc(txt)}</td>`;
                    }).join('')}
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="sheet sheet-blue">
        <div class="sheet-head">
          <h3>${L(`${resolved.length}-Way 5-Skill Radar Overlay`, `${resolved.length} 方五维能力雷达叠加`)}</h3>
        </div>
        ${radarSvg}
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:8px;font-size:12px;font-weight:700">
          ${resolved.map((r) => `<span style="color:${r.col.stroke}">● ${esc(r.label)}</span>`).join('')}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('#multi-presets [data-mpre]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.multiSlots = presets[Number(btn.dataset.mpre)].slots.map((x) => ({ ...x }));
      cb.rerender();
    })
  );
  document.getElementById('btn-multi-add')?.addEventListener('click', () => {
    if (state.multiSlots.length >= 4) return;
    const used = new Set(state.multiSlots.map((s) => s.id));
    const next = ranked.find((p) => !used.has(p.id)) || ranked[0];
    if (next) state.multiSlots.push({ id: next.id, ver: 'career' });
    cb.rerender();
  });
  container.querySelectorAll('.multi-rm').forEach((btn) =>
    btn.addEventListener('click', () => {
      if (state.multiSlots.length <= 2) return;
      state.multiSlots.splice(Number(btn.dataset.midx), 1);
      cb.rerender();
    })
  );
  container.querySelectorAll('.multi-ver').forEach((sel) =>
    sel.addEventListener('change', () => {
      state.multiSlots[Number(sel.dataset.midx)].ver = sel.value;
      cb.rerender();
    })
  );
  container.querySelectorAll('.multi-inp').forEach((inp) => {
    const idx = Number(inp.dataset.midx);
    const list = container.querySelector(`.multi-list[data-midx="${idx}"]`);
    const show = () => {
      const q = inp.value.trim().toLowerCase();
      const hits = (q ? ranked.filter((x) => matchesPlayerQuery(x, q)) : ranked).slice(0, 10);
      list.innerHTML = hits.map((x) => `
        <div class="ac-item" data-pid="${esc(x.id)}">
          <span><strong>#${x._rank}</strong> ${esc(playerDisplayName(x))}</span>
          <span class="num" style="color:var(--blue);font-weight:700">${x._psi.toFixed(1)}</span>
        </div>
      `).join('');
      list.classList.add('open');
      list.querySelectorAll('.ac-item').forEach((it) =>
        it.addEventListener('mousedown', (e) => {
          e.preventDefault();
          state.multiSlots[idx] = { id: it.dataset.pid, ver: 'career' };
          list.classList.remove('open');
          cb.rerender();
        })
      );
    };
    inp.addEventListener('focus', () => { inp.select(); show(); });
    inp.addEventListener('input', show);
    inp.addEventListener('blur', () => setTimeout(() => list.classList.remove('open'), 140));
  });
  container.querySelectorAll('[data-open-pid]').forEach((el) =>
    el.addEventListener('click', () => cb.openPlayer?.(el.dataset.openPid, 'overview'))
  );
}

function summarizeBlindRings(p) {
  const rm = p.rm || [];
  if (!rm.length) return L('0 Championships', '0 座总冠军');
  const counts = {};
  for (const r of rm) {
    const a = r[2] || 'Title';
    counts[a] = (counts[a] || 0) + 1;
  }
  const detail = Object.entries(counts)
    .map(([k, n]) => `${n}× ${getArchetypeLabel(k)}`)
    .join(' · ');
  const rings = (p.h?.champ_count || 0) + (p.h?.aba_champ_count || 0);
  return `${rings} ${L('Rings', '冠')} (${detail})`;
}

// Blind Resume always reads immutable official v1.4 baseline metrics (`p.pa`) so friends match 1:1
function officialOf(p) {
  const pa = Array.isArray(p?.pa) ? p.pa : null;
  const psi = pa ? pa[0] : (p._psi || 0);
  const pk = pa ? pa[3] : (p._pk || 0);
  const cm = pa ? pa[4] : (p._cm || 0);
  const poElev = pa ? pa[7] : p._poElev;
  const poElevQual = pa ? (((pa[9] || 0) & 1) !== 0) : Boolean(p._poElevQual);
  const rank = p.r || p._rank || 0;
  const rings = (p.h?.champ_count || 0) + (p.h?.aba_champ_count || 0);
  const fmvp = p.h?.fmvp || 0;
  const mvp = p.h?.mvp || 0;
  return { psi, pk, cm, poElev, poElevQual, rank, rings, fmvp, mvp };
}

export function renderBlindResumeView(container, state, cb) {
  const byId = state.data?.byId || state.byId;
  const fullPlayers = state.data?.players || state.db?.players || state.ranked || [];
  const bState = state.blind;
  const pA = byId.get(bState.pairA) || byId.get('duncati01');
  const pB = byId.get(bState.pairB) || byId.get('bryanko01');
  const oA = officialOf(pA);
  const oB = officialOf(pB);
  const revealed = Boolean(bState.choice);

  const radarSvg = renderRadarSVG([
    { label: revealed ? playerDisplayName(pA) : L('Player X', '匿名球员 X'), dims: pA.pd || [0, 0, 0, 0, 0], stroke: '#1D428A', fill: 'rgba(29, 66, 138, 0.16)' },
    { label: revealed ? playerDisplayName(pB) : L('Player Y', '匿名球员 Y'), dims: pB.pd || [0, 0, 0, 0, 0], stroke: '#C8102E', fill: 'rgba(200, 16, 46, 0.16)' },
  ], 270);

  const renderBlindSide = (side, p, o, label, accent) => {
    const arch = classifyPlayerArchetype(p);
    const picked = bState.choice === side;
    return `
      <div class="blind-card ${side === 'A' ? 'side-a' : 'side-b'} ${picked ? 'is-picked' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;${revealed ? 'cursor:pointer' : ''}" ${revealed ? `data-open-pid="${esc(p.id)}"` : ''}>
            ${revealed ? renderAvatarHtml(p, { size: 'lg', accent: side === 'A' ? 'blue' : 'red', priority: true }) : ''}
            <strong style="font-family:var(--font-display);font-size:28px;color:${accent}">${esc(revealed ? `#${o.rank} ${playerDisplayName(p)}` : label)}</strong>
          </div>
          <span class="pill ${side === 'A' ? 'pill-blue' : 'pill-red'}">${esc(revealed ? `${p.fr}–${p.to}` : `${p.sn} ${L('Seasons', '赛季')}`)}</span>
        </div>
        <div style="font-size:12.5px;font-weight:700;color:var(--muted);margin-bottom:12px">
          ${esc(L(arch.en, arch.zh))} · ${esc(p.pos)}
        </div>
        <table class="ed-table" style="margin-bottom:14px">
          <tbody>
            <tr><td>${L('7-Yr Prime / Longevity', '7年巅峰 / 生涯累积')}</td><td class="r num"><strong>${o.pk.toFixed(1)}</strong> / <strong>${o.cm.toFixed(1)}</strong></td></tr>
            <tr><td>${L('Playoff Elevation (OLS)', '季后赛跃升值 (OLS)')}</td><td class="r num">${o.poElevQual && o.poElev !== null ? `${o.poElev >= 0 ? '+' : ''}${o.poElev.toFixed(2)} SD` : L('Pre-77 N/A', '77年前无数据')}</td></tr>
            <tr><td>${L('Context-Weighted Rings', '含金量总冠军构成')}</td><td class="r" style="font-size:12px"><strong>${esc(summarizeBlindRings(p))}</strong></td></tr>
            <tr><td>${L('Major Awards', '核心个人奖项')}</td><td class="r num">${o.fmvp} FMVP · ${o.mvp} MVP · ${p.h?.dpoy || 0} DPOY</td></tr>
            <tr><td>${L('All-NBA 1st / All-Def 1st', '最佳一阵 / 防守一阵')}</td><td class="r num">${p.h?.all_nba_1 || 0} / ${p.h?.all_def_1 || 0}</td></tr>
            <tr><td>${L('Career PPG / RPG / APG', '生涯 得分/板/助')}</td><td class="r num">${p.ppg.toFixed(1)} / ${p.rpg.toFixed(1)} / ${p.apg.toFixed(1)}</td></tr>
          </tbody>
        </table>
        ${!revealed ? `
          <button type="button" class="lab-btn ${side === 'A' ? 'lab-btn-primary' : 'lab-btn-red'} btn-blind-vote" data-side="${side}" style="width:100%;height:40px">
            ${side === 'A' ? L('Vote Player X Higher All-Time', '盲选：球员 X 历史地位更高') : L('Vote Player Y Higher All-Time', '盲选：球员 Y 历史地位更高')}
          </button>
        ` : `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:5px;background:var(--bg)">
            <span class="num" style="font-weight:800;font-size:18px;color:${accent}">PSI ${o.psi.toFixed(2)}</span>
            <span class="sheet-sub">${picked ? L('✓ YOUR BLIND PICK', '✓ 你的盲选结果') : ''}</span>
          </div>
        `}
      </div>
    `;
  };

  const psiWinnerSide = oA.psi >= oB.psi ? 'A' : 'B';
  const agreed = revealed && bState.choice === psiWinnerSide;
  const hist = bState.history || [];
  const agreePct = hist.length ? Math.round((hist.filter((x) => x.agreed).length / hist.length) * 100) : 0;
  const peakLeanPct = hist.length ? Math.round((hist.filter((x) => x.pickedHigherPeak).length / hist.length) * 100) : 0;
  const ringLeanPct = hist.length ? Math.round((hist.filter((x) => x.pickedMoreRings).length / hist.length) * 100) : 0;

  container.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px">
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
        <button type="button" class="lab-btn lab-btn-primary" id="btn-blind-next">${L('Next Curated Debate →', '下一组经典盲测 →')}</button>
        <button type="button" class="lab-btn" id="btn-blind-rand">${L('Random Top-45 Draw', '随机抽取历史前 45')}</button>
        <span class="pill pill-blue">${L('Official v1.4 Baseline', '官方 v1.4 统一标尺')}</span>
      </div>
      ${hist.length ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;font-size:12px">
          <span class="pill pill-blue num">${L('Rounds', '已测')}: ${hist.length}</span>
          <span class="pill pill-green num">${L('PSI Match', '与PSI一致')}: ${agreePct}%</span>
          <span class="pill pill-gold num">${L('Peak Lean', '偏好巅峰')}: ${peakLeanPct}%</span>
          <span class="pill pill-red num">${L('Ring Lean', '偏好冠军')}: ${ringLeanPct}%</span>
        </div>
      ` : `<span class="sheet-sub">${L('Names, teams & eras hidden until you vote — test your narrative bias objectively.', '投票前隐藏姓名、球队与时代 — 用纯数据检验你的球星认知偏见。')}</span>`}
    </div>

    <div class="blind-grid">
      ${renderBlindSide('A', pA, oA, L('PLAYER X (BLUE)', '匿名球员 X（蓝）'), '#1D428A')}
      ${renderBlindSide('B', pB, oB, L('PLAYER Y (RED)', '匿名球员 Y（红）'), '#C8102E')}
    </div>

    ${revealed ? `
      <div class="blind-reveal-banner">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">
          <div>
            <div style="font-family:var(--font-mono);font-size:11px;color:#93C5FD;letter-spacing:0.06em">${L('IDENTITY REVEALED · PSI v1.4 VERDICT', '身份揭晓 · PSI v1.4 客观裁决')}</div>
            <div style="font-family:var(--font-display);font-size:28px;font-weight:800;margin-top:2px">
              ${L('You voted for', '你盲选了')} ${esc(playerDisplayName(bState.choice === 'A' ? pA : pB))}
              (${agreed ? L('Matches PSI v1.4!', '与 PSI v1.4 共识一致！') : L(`Upset vs. PSI v1.4 (#${psiWinnerSide === 'A' ? oA.rank : oB.rank} leads by +${Math.abs(oA.psi - oB.psi).toFixed(2)})`, `逆转 PSI v1.4（#${psiWinnerSide === 'A' ? oA.rank : oB.rank} 领先 +${Math.abs(oA.psi - oB.psi).toFixed(2)}）`)})
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="lab-btn lab-btn-red" id="btn-blind-poster">${L('Share Bias Card', '生成盲测海报')}</button>
            <button type="button" class="lab-btn" id="btn-blind-h2h">${L('Full 1v1 Verdict →', '查看完整 1v1 裁决 →')}</button>
          </div>
        </div>
      </div>
    ` : ''}

    <div class="sheet" style="margin-top:16px">
      <div class="sheet-head">
        <h3>${L('Anonymized 5-Skill Radar Comparison', '匿名五维能力雷达叠加')}</h3>
        <span class="sheet-sub">${revealed ? `${playerDisplayName(pA)} vs. ${playerDisplayName(pB)}` : L('Blue = Player X · Red = Player Y', '蓝线 = 球员 X · 红线 = 球员 Y')}</span>
      </div>
      <div style="max-width:340px;margin:0 auto">${radarSvg}</div>
    </div>
  `;

  container.querySelectorAll('.btn-blind-vote').forEach((btn) =>
    btn.addEventListener('click', () => {
      const side = btn.dataset.side;
      state.blind.choice = side;
      const picked = side === 'A' ? oA : oB;
      const other = side === 'A' ? oB : oA;
      state.blind.history.push({
        a: pA.id,
        b: pB.id,
        choice: side,
        agreed: picked.psi >= other.psi,
        pickedHigherPeak: picked.pk >= other.pk,
        pickedMoreRings: picked.rings >= other.rings,
      });
      cb.rerender();
    })
  );
  document.getElementById('btn-blind-next')?.addEventListener('click', () => {
    state.blind.idx = (state.blind.idx + 1) % BLIND_MATCHUPS.length;
    const m = BLIND_MATCHUPS[state.blind.idx];
    const flip = Math.random() < 0.5;
    state.blind.pairA = flip ? m.b : m.a;
    state.blind.pairB = flip ? m.a : m.b;
    state.blind.choice = null;
    cb.rerender();
  });
  document.getElementById('btn-blind-rand')?.addEventListener('click', () => {
    const pool = fullPlayers.slice().sort((a, b) => (a.r || 9999) - (b.r || 9999)).slice(0, 45);
    const i = Math.floor(Math.random() * pool.length);
    let j = Math.max(0, Math.min(pool.length - 1, i + (Math.random() < 0.5 ? 1 : -1) * (1 + Math.floor(Math.random() * 6))));
    if (j === i) j = (i + 1) % pool.length;
    state.blind.pairA = pool[i].id;
    state.blind.pairB = pool[j].id;
    state.blind.choice = null;
    cb.rerender();
  });
  document.getElementById('btn-blind-poster')?.addEventListener('click', () => {
    cb.shareBlindPoster?.({ pA, pB, choice: state.blind.choice, history: state.blind.history });
  });
  document.getElementById('btn-blind-h2h')?.addEventListener('click', () => {
    cb.openH2H?.(pA.id, pB.id);
  });
  container.querySelectorAll('[data-open-pid]').forEach((el) =>
    el.addEventListener('click', () => cb.openPlayer?.(el.dataset.openPid, 'overview'))
  );
}
