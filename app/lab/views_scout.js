/* View 3: SCOUT & BLIND
 *  1. Scouting Lab: Archetypes, Positional Percentile Bars, Top-5 Statistical Twins & Empirical Aging-Curve Forecaster
 *  2. 2-to-4 Player & Exact Single-Season Compare
 *  3. Blind Resume Face-Off ("Test Your Bias") with Session Bias Telemetry & Share Poster
 */

import { renderRadarSVG } from '../charts.js';
import { renderAvatarHtml } from '../headshots.js';
import {
  L,
  getArchetypeLabel,
  getDimLabels,
  isZh,
  matchesPlayerQuery,
  playerDisplayName,
} from '../i18n.js';
import {
  classifyPlayerArchetype,
  computePositionalPercentiles,
  findStatisticalTwins,
  forecastActiveCareer,
  posBucketOf,
} from './dataLab.js';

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

function renderForecastConeSVG(player, fc) {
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

  const fut = fc.points; // points[0] is anchor at lastYr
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

      <!-- Shaded P10-P90 Empirical Aging Cone -->
      <polygon points="${coneUpper} ${coneLower}" fill="rgba(29, 66, 138, 0.14)" stroke="rgba(29, 66, 138, 0.25)" stroke-width="1"/>
      <path d="${p50Path}" fill="none" stroke="#1D428A" stroke-width="2.2" stroke-dasharray="5 4"/>

      <!-- Real Career Curve -->
      <path d="${histPath}" fill="none" stroke="#0D1526" stroke-width="2.5" stroke-linejoin="round"/>
      ${hist.map((h) => `<circle cx="${sx(h.yr).toFixed(1)}" cy="${sy(h.a).toFixed(1)}" r="${h.isLive ? 4.5 : 3}" fill="${h.isLive ? '#C8102E' : '#0D1526'}"/>`).join('')}

      <!-- Present Divider -->
      ${lastHist ? `
        <line x1="${sx(lastHist.yr).toFixed(1)}" y1="${padT}" x2="${sx(lastHist.yr).toFixed(1)}" y2="${padT + plotH}" stroke="#C8102E" stroke-width="1" stroke-dasharray="3 3" opacity="0.6"/>
        <text x="${sx(lastHist.yr).toFixed(1)}" y="${padT + 13}" text-anchor="middle" font-family="var(--font-mono)" font-size="9.5" font-weight="700" fill="#C8102E">${L('NOW', '当前')}</text>
      ` : ''}

      <!-- Year Ticks -->
      <text x="${padL}" y="${H - 10}" text-anchor="start" font-family="var(--font-mono)" font-size="10" fill="#5C687E">${minYr}</text>
      <text x="${padL + plotW / 2}" y="${H - 10}" text-anchor="middle" font-family="var(--font-mono)" font-size="10" fill="#5C687E">${Math.round((minYr + maxYr) / 2)}</text>
      <text x="${padL + plotW}" y="${H - 10}" text-anchor="end" font-family="var(--font-mono)" font-size="10" fill="#1D428A" font-weight="700">${maxYr} (${L('Proj.', '预测')})</text>
      <text x="${padL + plotW - 6}" y="${sy(fut[fut.length - 1].p90) - 4}" text-anchor="end" font-family="var(--font-mono)" font-size="9.5" fill="#1D428A" font-weight="700">P90</text>
      <text x="${padL + plotW - 6}" y="${sy(fut[fut.length - 1].p10) + 12}" text-anchor="end" font-family="var(--font-mono)" font-size="9.5" fill="#5C687E">P10</text>
      <line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${padL + plotW}" y2="${zeroY.toFixed(1)}" stroke="#B9B1A2" stroke-width="1" opacity="0.4"/>
    </svg>
  `;
}

function pctBarColor(pct) {
  if (pct >= 92) return '#1D428A';
  if (pct >= 75) return '#0A6B49';
  if (pct >= 45) return '#B6862C';
  return '#C8102E';
}

function renderScoutProfileSub(state) {
  const p = state.data.byId.get(state.scoutId || 'jokicni01') || state.data.ranked[0];
  const arch = classifyPlayerArchetype(p);
  const pcts = computePositionalPercentiles(p, state.data.sortedDimPools);
  const dimLabels = getDimLabels();
  const twins = findStatisticalTwins(p, state.data.ranked, 5);
  const fc = forecastActiveCareer(p, state.data.aging, state.data.ranked, 7);
  const posGrp = posBucketOf(p.pos);
  const posGrpLbl = posGrp === 'G' ? L('Guards', '后卫') : posGrp === 'C' ? L('Centers', '中锋') : L('Forwards', '前锋');

  const quickStars = [
    ['jokicni01', 'Nikola Jokić', '约基奇'],
    ['wembavi01', 'Wembanyama', '文班亚马'],
    ['gilgesh01', 'SGA', '亚历山大'],
    ['doncilu01', 'Luka Dončić', '东契奇'],
    ['jordami01', 'Michael Jordan', '乔丹'],
    ['jamesle01', 'LeBron James', '詹姆斯'],
    ['curryst01', 'Stephen Curry', '库里'],
  ];

  const radarSvg = renderRadarSVG([
    { label: playerDisplayName(p), dims: p.pd || [0, 0, 0, 0, 0], stroke: '#1D428A', fill: 'rgba(29, 66, 138, 0.18)' },
    { label: L('Career Avg', '生涯均值'), dims: p.cd || [0, 0, 0, 0, 0], stroke: '#C8102E', fill: 'rgba(200, 16, 46, 0.08)', dashed: true },
  ], 255);

  return `
    <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:16px;min-width:0;max-width:100%">
      <div class="ac-wrap" style="flex:1 1 220px;max-width:300px;min-width:0">
        <input id="scout-search-input" class="lab-input" style="width:100%" value="${esc(playerDisplayName(p))}" placeholder="${L(`Search any of ${state.data.ranked.length.toLocaleString()} NBA/ABA players…`, `搜索 ${state.data.ranked.length.toLocaleString()} 位 NBA/ABA 球员…`)}" />
        <div id="scout-search-list" class="ac-list"></div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;min-width:0;max-width:100%">
        ${quickStars.map(([id, en, zh]) => `
          <button type="button" class="subtab ${p.id === id ? 'active' : ''}" data-qscout="${id}">${esc(L(en, zh))}</button>
        `).join('')}
      </div>
      <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="lab-btn lab-btn-primary" id="btn-scout-poster">${L('Share Scout Card', '生成球探海报')}</button>
        <a class="lab-btn" href="../#v=player&id=${esc(p.id)}">${L('Full Dossier ↗', '完整档案 ↗')}</a>
      </div>
    </div>

    <div class="scout-hero-banner">
      ${renderAvatarHtml(p, { size: 'xl', accent: p._rank === 1 ? 'red' : 'blue', priority: true })}
      <div style="min-width:0;flex:1">
        <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap">
          <span class="num" style="font-family:var(--font-display);font-size:32px;font-weight:800;color:${p._rank === 1 ? 'var(--red)' : 'var(--blue)'}">#${p._rank}</span>
          <strong style="font-family:var(--font-display);font-size:32px;font-weight:800;line-height:1;color:var(--ink)">${esc(playerDisplayName(p))}</strong>
          <span class="pill ${arch.tone === 'gold' ? 'pill-gold' : arch.tone === 'red' ? 'pill-red' : 'pill-blue'}">${esc(L(arch.en, arch.zh))}</span>
        </div>
        <div class="sheet-sub num" style="margin-top:5px">
          ${esc(p.pos)} · ${p.fr}–${p._to || p.to} (${p._sn || p.sn} ${L('yrs', '季')}) · ${p.ppg.toFixed(1)}p / ${p.rpg.toFixed(1)}r / ${p.apg.toFixed(1)}a · ${p._rings}${L('R', '冠')} ${p._fmvp}F ${p._mvp}M · PSI <strong>${p._psi.toFixed(2)}</strong>
        </div>
      </div>
    </div>

    <div class="kpi-strip">
      <div class="kpi-cell">
        <div class="kpi-k">${L('ALL-TIME RANK · PSI', '历史排名 · PSI')}</div>
        <div class="kpi-v num" style="color:var(--blue)">#${p._rank} <span style="font-size:20px;color:var(--ink)">${p._psi.toFixed(2)}</span></div>
        <div class="kpi-s">${esc(p.pos)} · ${p.fr}–${p._to || p.to} (${p._sn || p.sn} ${L('yrs', '季')})</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${L('BASKETBALL ARCHETYPE', '球员技术原型')}</div>
        <div class="kpi-v" style="font-size:22px;line-height:1.15;margin-top:4px;color:${arch.tone === 'gold' ? 'var(--gold-text)' : arch.tone === 'red' ? 'var(--red)' : 'var(--blue)'}">${esc(L(arch.en, arch.zh))}</div>
        <div class="kpi-s">${L('Derived from 5-skill peak SD', '基于巅峰五维标准差自动归类')}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${L('CAREER LINE', '生涯场均')}</div>
        <div class="kpi-v num" style="font-size:26px">${p.ppg.toFixed(1)} / ${p.rpg.toFixed(1)} / ${p.apg.toFixed(1)}</div>
        <div class="kpi-s num">${p._rings}${L('R', '冠')} · ${p._fmvp} FMVP · ${p._mvp} MVP</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${p.act ? L('PROJECTED FINAL RANK (P50)', '预计终盘历史排名 (中位)') : L('FINAL CAREER STATUS', '生涯完结状态')}</div>
        <div class="kpi-v num" style="color:${p.act ? 'var(--green)' : 'var(--ink)'};font-size:26px">
          ${p.act && fc ? `#${fc.rankP50} <span style="font-size:15px;color:var(--muted)">(#${fc.rankP90}–#${fc.rankP10})</span>` : L('Retired', '已退役')}
        </div>
        <div class="kpi-s num">${p.act && fc ? `${L('Median PSI', '中位 PSI')} ${fc.psiP50.toFixed(1)} (${fc.psiP10.toFixed(1)}–${fc.psiP90.toFixed(1)})` : `${L('Final Verified PSI', '已定格最终 PSI')} ${p._psi.toFixed(2)}`}</div>
      </div>
    </div>

    <div class="grid-12-8" style="margin-bottom:18px">
      <div class="sheet sheet-blue">
        <div class="sheet-head">
          <h3>${L(`Positional Skill Percentiles (vs. All-Time ${posGrpLbl})`, `同位置历史百分位评级（对比全历史${posGrpLbl}）`)}</h3>
          <span class="sheet-sub">${L('Peak 5-Skill Vector (SD & Percentile)', '巅峰五维标准差与百分位')}</span>
        </div>
        <div class="grid-2" style="align-items:center">
          <div>
            ${dimLabels.map((lbl, idx) => {
              const sd = (p.pd?.[idx] || 0);
              const pc = pcts[idx];
              return `
                <div class="pct-row">
                  <span style="font-weight:700;font-size:12.5px">${esc(lbl)}</span>
                  <div class="pct-bar-bg"><div class="pct-bar-val" style="width:${pc}%;background:${pctBarColor(pc)}"></div></div>
                  <span class="num" style="font-weight:800;text-align:right;color:${pctBarColor(pc)}">${pc}th</span>
                  <span class="num" style="font-size:11.5px;text-align:right;color:var(--muted)">${sd >= 0 ? '+' : ''}${sd.toFixed(2)}</span>
                </div>`;
            }).join('')}
          </div>
          <div>
            ${radarSvg}
          </div>
        </div>
      </div>

      <div class="sheet sheet-gold">
        <div class="sheet-head">
          <h3>${L('Top-5 Historical Statistical Twins', '历史 5 大风格最相似模板')}</h3>
          <span class="sheet-sub">${L('Weighted 5-Skill Euclidean Similarity', '五维能力加权欧氏相似度')}</span>
        </div>
        ${twins.map((tw) => {
          const ta = classifyPlayerArchetype(tw.player);
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--surface-alt)">
              <div style="display:flex;align-items:center;gap:9px;min-width:0">
                ${renderAvatarHtml(tw.player, { size: 'sm' })}
                <div style="min-width:0">
                  <div>
                    <strong style="cursor:pointer" data-qscout="${esc(tw.player.id)}">${esc(playerDisplayName(tw.player))}</strong>
                    <span class="pill">#${tw.player._rank}</span>
                    <span class="sheet-sub">${tw.player.fr}–${tw.player._to || tw.player.to}</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--muted)">${esc(L(ta.en, ta.zh))} · ${tw.player.ppg.toFixed(1)}/${tw.player.rpg.toFixed(1)}/${tw.player.apg.toFixed(1)}</div>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:6px">
                <span class="pill pill-blue num">${tw.simPct}%</span>
                <a class="lab-btn lab-btn-sm lab-btn-ghost" href="../#v=compare&a=${esc(p.id)}&b=${esc(tw.player.id)}">${L('VS ↗', '对比 ↗')}</a>
              </div>
            </div>`;
        }).join('')}
      </div>
    </div>

    ${fc ? `
      <div class="sheet sheet-ink">
        <div class="sheet-head">
          <div>
            <h3>${p.act
              ? L(`Empirical Aging-Curve Career Forecaster (P10 / P50 / P90 Cone)`, `实证衰老曲线生涯预测（P10 / P50 / P90 置信锥）`)
              : L(`Career Trajectory & Post-Retirement Benchmark Curve`, `完整生涯轨迹与实证曲线对照`)}</h3>
            <span class="sheet-sub">${L(`Calibrated from ${state.data.allSeasons.length.toLocaleString()} NBA/ABA seasons (Tier: ${fc.tier.toUpperCase()})`, `基于 ${state.data.allSeasons.length.toLocaleString()} 个 NBA/ABA 赛季实证拟合（档位：${fc.tier.toUpperCase()}）`)}</span>
          </div>
          <a class="lab-btn lab-btn-sm" href="../#v=whatif&clone=${esc(p.id)}">${L('Fork into Calculator What-If ↗', '导入计算器假设推演 ↗')}</a>
        </div>
        ${renderForecastConeSVG(p, fc)}
        ${p.act ? `
          <div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;margin-top:10px;padding-top:10px;border-top:1px solid var(--surface-alt);font-size:12.5px">
            <span><strong style="color:var(--muted)">P10 (${L('Conservative', '保守下沿')}):</strong> <span class="num">#${fc.rankP10} (${fc.psiP10.toFixed(2)} PSI)</span></span>
            <span><strong style="color:var(--blue)">P50 (${L('Median Path', '中位预期')}):</strong> <span class="num"><strong>#${fc.rankP50} (${fc.psiP50.toFixed(2)} PSI)</strong></span></span>
            <span><strong style="color:var(--green)">P90 (${L('Ceiling / Healthy Peak', '上限巅峰')}):</strong> <span class="num">#${fc.rankP90} (${fc.psiP90.toFixed(2)} PSI)</span></span>
          </div>
          <div class="sheet-sub" style="margin-top:6px">${L('Note: NOW → +1 anchors on career-prime baseline rather than partial-season 2026–27 live noise.', '注：NOW → +1 预测锚定于生涯巅峰基线，以平滑当前 2026–27 进行中赛季的小样本波动。')}</div>
        ` : ''}
      </div>
    ` : ''}
  `;
}

function renderMultiCompareSub(state) {
  const slots = state.multiSlots || [
    { id: 'jordami01', ver: 'career' },
    { id: 'jamesle01', ver: 'career' },
    { id: 'abdulka01', ver: 'career' },
    { id: 'jokicni01', ver: 'career' },
  ];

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
    const p = state.data.byId.get(sl.id) || state.data.ranked[idx];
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

  return `
    <div class="subtabs" id="multi-presets">
      ${presets.map((pr, i) => `<button type="button" class="subtab" data-mpre="${i}">${esc(pr.label)}</button>`).join('')}
    </div>

    <div class="grid-2" style="margin-bottom:16px">
      ${resolved.map((r, idx) => {
        const yrs = [...new Set((r.p.s || []).map((x) => x[0]))].sort((a, b) => b - a);
        return `
          <div class="sheet" style="border-top:3px solid ${r.col.stroke};padding:12px 14px">
            <div style="display:flex;gap:8px;align-items:center">
              ${renderAvatarHtml(r.p, { size: 'sm', ver: r.ver !== 'career' ? Number(r.ver) : null, tm: r.sRow?.[2] || null })}
              <span class="pill ${r.col.cls}">P${idx + 1}</span>
              <div class="ac-wrap" style="flex:1">
                <input class="lab-input multi-inp" data-midx="${idx}" style="width:100%;height:30px" value="${esc(playerDisplayName(r.p))}" />
                <div class="ac-list multi-list" data-midx="${idx}"></div>
              </div>
              <select class="lab-select multi-ver" data-midx="${idx}" style="height:30px">
                <option value="career" ${r.ver === 'career' ? 'selected' : ''}>${L('Career', '生涯')}</option>
                ${yrs.map((y) => `<option value="${y}" ${r.ver === String(y) ? 'selected' : ''}>${y}</option>`).join('')}
              </select>
            </div>
          </div>`;
      }).join('')}
    </div>

    <div class="grid-12-8">
      <div class="sheet sheet-ink">
        <div class="sheet-head">
          <h3>${anySeasonMode ? L('4-Way Exact Single-Season & Career Matrix', '四方单季与生涯精确对比矩阵') : L('4-Way All-Time Career Matrix', '四方历史生涯核心对比矩阵')}</h3>
          <span class="sheet-sub">${L('Leader per row highlighted', '每项领跑者高亮')}</span>
        </div>
        <div class="table-scroll">
          <table class="ed-table">
            <thead>
              <tr>
                <th>${L('Metric', '指标')}</th>
                ${resolved.map((r) => `<th class="r" style="color:${r.col.stroke}">${esc(r.label)}</th>`).join('')}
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
          <h3>${L('4-Way 5-Skill Radar Overlay', '四方五维能力雷达叠加')}</h3>
        </div>
        ${radarSvg}
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:8px;font-size:12px;font-weight:700">
          ${resolved.map((r) => `<span style="color:${r.col.stroke}">● ${esc(r.label)}</span>`).join('')}
        </div>
      </div>
    </div>
  `;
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
  return `${p._rings} ${L('Rings', '冠')} (${detail})`;
}

function renderBlindFaceOffSub(state) {
  const bState = state.blind;
  const pA = state.data.byId.get(bState.pairA) || state.data.byId.get('duncati01');
  const pB = state.data.byId.get(bState.pairB) || state.data.byId.get('bryanko01');
  const revealed = Boolean(bState.choice);

  const radarSvg = renderRadarSVG([
    { label: revealed ? playerDisplayName(pA) : L('Player X', '匿名球员 X'), dims: pA.pd || [0, 0, 0, 0, 0], stroke: '#1D428A', fill: 'rgba(29, 66, 138, 0.16)' },
    { label: revealed ? playerDisplayName(pB) : L('Player Y', '匿名球员 Y'), dims: pB.pd || [0, 0, 0, 0, 0], stroke: '#C8102E', fill: 'rgba(200, 16, 46, 0.16)' },
  ], 270);

  const renderBlindSide = (side, p, label, accent) => {
    const arch = classifyPlayerArchetype(p);
    const picked = bState.choice === side;
    return `
      <div class="blind-card ${side === 'A' ? 'side-a' : 'side-b'} ${picked ? 'is-picked' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
          <div style="display:flex;align-items:center;gap:10px;min-width:0">
            ${revealed ? renderAvatarHtml(p, { size: 'lg', accent: side === 'A' ? 'blue' : 'red', priority: true }) : ''}
            <strong style="font-family:var(--font-display);font-size:28px;color:${accent}">${esc(revealed ? `#${p._rank} ${playerDisplayName(p)}` : label)}</strong>
          </div>
          <span class="pill ${side === 'A' ? 'pill-blue' : 'pill-red'}">${esc(revealed ? `${p.fr}–${p._to || p.to}` : `${p._sn || p.sn} ${L('Seasons', '赛季')}`)}</span>
        </div>
        <div style="font-size:12.5px;font-weight:700;color:var(--muted);margin-bottom:12px">
          ${esc(L(arch.en, arch.zh))} · ${esc(p.pos)}
        </div>
        <table class="ed-table" style="margin-bottom:14px">
          <tbody>
            <tr><td>${L('7-Yr Prime / Longevity', '7年巅峰 / 生涯累积')}</td><td class="r num"><strong>${p._pk.toFixed(1)}</strong> / <strong>${p._cm.toFixed(1)}</strong></td></tr>
            <tr><td>${L('Playoff Elevation (OLS)', '季后赛跃升值 (OLS)')}</td><td class="r num">${p._poElevQual && p._poElev !== null ? `${p._poElev >= 0 ? '+' : ''}${p._poElev.toFixed(2)} SD` : L('Pre-77 N/A', '77年前无数据')}</td></tr>
            <tr><td>${L('Context-Weighted Rings', '含金量总冠军构成')}</td><td class="r" style="font-size:12px"><strong>${esc(summarizeBlindRings(p))}</strong></td></tr>
            <tr><td>${L('Major Awards', '核心个人奖项')}</td><td class="r num">${p._fmvp} FMVP · ${p._mvp} MVP · ${p.h?.dpoy || 0} DPOY</td></tr>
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
            <span class="num" style="font-weight:800;font-size:18px;color:${accent}">PSI ${p._psi.toFixed(2)}</span>
            <span class="sheet-sub">${picked ? L('✓ YOUR BLIND PICK', '✓ 你的盲选结果') : ''}</span>
          </div>
        `}
      </div>
    `;
  };

  const psiWinnerSide = pA._psi >= pB._psi ? 'A' : 'B';
  const agreed = revealed && bState.choice === psiWinnerSide;
  const hist = bState.history || [];
  const agreePct = hist.length ? Math.round((hist.filter((x) => x.agreed).length / hist.length) * 100) : 0;
  const peakLeanPct = hist.length ? Math.round((hist.filter((x) => x.pickedHigherPeak).length / hist.length) * 100) : 0;
  const ringLeanPct = hist.length ? Math.round((hist.filter((x) => x.pickedMoreRings).length / hist.length) * 100) : 0;

  return `
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px">
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
        <button type="button" class="lab-btn lab-btn-primary" id="btn-blind-next">${L('Next Curated Debate →', '下一组经典盲测 →')}</button>
        <button type="button" class="lab-btn" id="btn-blind-rand">${L('Random Top-45 Draw', '随机抽取历史前 45')}</button>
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
      ${renderBlindSide('A', pA, L('PLAYER X (BLUE)', '匿名球员 X（蓝）'), '#1D428A')}
      ${renderBlindSide('B', pB, L('PLAYER Y (RED)', '匿名球员 Y（红）'), '#C8102E')}
    </div>

    ${revealed ? `
      <div class="blind-reveal-banner">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">
          <div>
            <div style="font-family:var(--font-mono);font-size:11px;color:#93C5FD;letter-spacing:0.06em">${L('IDENTITY REVEALED · PSI v1.4 VERDICT', '身份揭晓 · PSI v1.4 客观裁决')}</div>
            <div style="font-family:var(--font-display);font-size:28px;font-weight:800;margin-top:2px">
              ${L('You voted for', '你盲选了')} ${esc(playerDisplayName(bState.choice === 'A' ? pA : pB))}
              (${agreed ? L('Matches PSI v1.4!', '与 PSI v1.4 共识一致！') : L(`Upset vs. PSI v1.4 (#${psiWinnerSide === 'A' ? pA._rank : pB._rank} leads by +${Math.abs(pA._psi - pB._psi).toFixed(2)})`, `逆转 PSI v1.4（#${psiWinnerSide === 'A' ? pA._rank : pB._rank} 领先 +${Math.abs(pA._psi - pB._psi).toFixed(2)}）`)})
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="lab-btn lab-btn-red" id="btn-blind-poster">${L('Share Bias Card', '生成盲测海报')}</button>
            <a class="lab-btn" href="../#v=compare&a=${esc(pA.id)}&b=${esc(pB.id)}">${L('Full H2H Breakdown ↗', '打开完整对比 ↗')}</a>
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
}

export function renderScoutView(container, state, cb) {
  const tab = state.scoutTab || 'profile';

  let bodyHtml = '';
  if (tab === 'multi') bodyHtml = renderMultiCompareSub(state);
  else if (tab === 'blind') bodyHtml = renderBlindFaceOffSub(state);
  else bodyHtml = renderScoutProfileSub(state);

  container.innerHTML = `
    <div class="ed-hero">
      <div>
        <div class="ed-kicker">${L('SCOUTING INTELLIGENCE & BIAS LAB', '球探分析 · 生涯预测 · 盲测实验')}</div>
        <h1 class="ed-title">${L('Archetypes, Aging Forecaster & Blind Resume', '球员原型、衰老预测与盲测实验室')}</h1>
        <p class="ed-lead">${L(
          'Inspect positional percentiles, historical stylistic twins, and P10/P50/P90 aging projections—or strip away names and eras in Blind Resume to test your true basketball criteria.',
          '查看同位置百分位、历史最相似模板与实证 P10/P50/P90 生涯预测，或隐藏姓名与时代进行客观盲测。'
        )}</p>
      </div>
    </div>

    <div class="subtabs" role="tablist">
      <button type="button" class="subtab ${tab === 'profile' ? 'active' : ''}" data-stab="profile">${L('Scout & Career Forecaster', '球探档案与衰老预测')}</button>
      <button type="button" class="subtab ${tab === 'multi' ? 'active' : ''}" data-stab="multi">${L('2–4 Player & Season Compare', '4人 / 单季对比')}</button>
      <button type="button" class="subtab ${tab === 'blind' ? 'active' : ''}" data-stab="blind">${L('Blind Resume ("Test Your Bias")', '盲测对战（检验偏见）')}</button>
    </div>

    ${bodyHtml}
  `;

  container.querySelectorAll('[data-stab]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.scoutTab = btn.dataset.stab;
      cb.rerender();
    })
  );

  if (tab === 'profile') {
    const p = state.data.byId.get(state.scoutId || 'jokicni01') || state.data.ranked[0];
    container.querySelectorAll('[data-qscout]').forEach((btn) =>
      btn.addEventListener('click', () => {
        state.scoutId = btn.dataset.qscout;
        cb.rerender();
      })
    );
    document.getElementById('btn-scout-poster')?.addEventListener('click', () => {
      const fc = forecastActiveCareer(p, state.data.aging, state.data.ranked, 7);
      const arch = classifyPlayerArchetype(p);
      const pcts = computePositionalPercentiles(p, state.data.sortedDimPools);
      const twins = findStatisticalTwins(p, state.data.ranked, 5);
      cb.shareScoutPoster({ player: p, arch, pcts, twins, fc });
    });

    const inp = document.getElementById('scout-search-input');
    const list = document.getElementById('scout-search-list');
    if (inp && list) {
      const show = () => {
        const q = inp.value.trim().toLowerCase();
        const hits = (q ? state.data.ranked.filter((x) => matchesPlayerQuery(x, q)) : state.data.ranked).slice(0, 12);
        list.innerHTML = hits.map((x) => `
          <div class="ac-item" data-pid="${esc(x.id)}">
            <span><strong>#${x._rank}</strong> ${esc(playerDisplayName(x))} <span class="sheet-sub">(${x.fr}–${x._to || x.to})</span></span>
            <span class="num" style="color:var(--blue);font-weight:700">${x._psi.toFixed(1)}</span>
          </div>
        `).join('');
        list.classList.add('open');
        list.querySelectorAll('.ac-item').forEach((it) =>
          it.addEventListener('mousedown', (e) => {
            e.preventDefault();
            state.scoutId = it.dataset.pid;
            list.classList.remove('open');
            cb.rerender();
          })
        );
      };
      inp.addEventListener('focus', () => { inp.select(); show(); });
      inp.addEventListener('input', show);
      inp.addEventListener('blur', () => setTimeout(() => list.classList.remove('open'), 140));
    }
  } else if (tab === 'multi') {
    const presetDefs = [
      [{ id: 'jordami01', ver: 'career' }, { id: 'jamesle01', ver: 'career' }, { id: 'abdulka01', ver: 'career' }, { id: 'russebi01', ver: 'career' }],
      [{ id: 'onealsh01', ver: '2000' }, { id: 'jokicni01', ver: '2023' }, { id: 'olajuha01', ver: '1994' }, { id: 'chambwi01', ver: '1967' }],
      [{ id: 'jordami01', ver: '1991' }, { id: 'curryst01', ver: '2016' }, { id: 'johnsma02', ver: '1987' }, { id: 'bryanko01', ver: '2006' }],
    ];
    container.querySelectorAll('#multi-presets [data-mpre]').forEach((btn) =>
      btn.addEventListener('click', () => {
        state.multiSlots = presetDefs[Number(btn.dataset.mpre)].map((x) => ({ ...x }));
        cb.rerender();
      })
    );
    container.querySelectorAll('.multi-ver').forEach((sel) =>
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.midx);
        state.multiSlots[idx].ver = sel.value;
        cb.rerender();
      })
    );
    container.querySelectorAll('.multi-inp').forEach((inp) => {
      const idx = Number(inp.dataset.midx);
      const list = container.querySelector(`.multi-list[data-midx="${idx}"]`);
      const show = () => {
        const q = inp.value.trim().toLowerCase();
        const hits = (q ? state.data.ranked.filter((x) => matchesPlayerQuery(x, q)) : state.data.ranked).slice(0, 10);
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
  } else {
    container.querySelectorAll('.btn-blind-vote').forEach((btn) =>
      btn.addEventListener('click', () => {
        const side = btn.dataset.side;
        const pA = state.data.byId.get(state.blind.pairA);
        const pB = state.data.byId.get(state.blind.pairB);
        state.blind.choice = side;
        const picked = side === 'A' ? pA : pB;
        const other = side === 'A' ? pB : pA;
        state.blind.history.push({
          a: pA.id,
          b: pB.id,
          choice: side,
          agreed: picked._psi >= other._psi,
          pickedHigherPeak: picked._pk >= other._pk,
          pickedMoreRings: picked._rings >= other._rings,
        });
        cb.rerender();
      })
    );
    document.getElementById('btn-blind-next')?.addEventListener('click', () => {
      state.blind.idx = (state.blind.idx + 1) % BLIND_MATCHUPS.length;
      const m = BLIND_MATCHUPS[state.blind.idx];
      // Randomly flip left/right sides so users cannot guess order
      const flip = Math.random() < 0.5;
      state.blind.pairA = flip ? m.b : m.a;
      state.blind.pairB = flip ? m.a : m.b;
      state.blind.choice = null;
      cb.rerender();
    });
    document.getElementById('btn-blind-rand')?.addEventListener('click', () => {
      const pool = state.data.ranked.slice(0, 45);
      const i = Math.floor(Math.random() * pool.length);
      let j = Math.max(0, Math.min(pool.length - 1, i + (Math.random() < 0.5 ? 1 : -1) * (1 + Math.floor(Math.random() * 6))));
      if (j === i) j = (i + 1) % pool.length;
      state.blind.pairA = pool[i].id;
      state.blind.pairB = pool[j].id;
      state.blind.choice = null;
      cb.rerender();
    });
    document.getElementById('btn-blind-poster')?.addEventListener('click', () => {
      const pA = state.data.byId.get(state.blind.pairA);
      const pB = state.data.byId.get(state.blind.pairB);
      cb.shareBlindPoster({ pA, pB, choice: state.blind.choice, history: state.blind.history });
    });
  }
}
