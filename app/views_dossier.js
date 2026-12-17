/* Modular Slide-Over Player Dossier View Renderer (PSI v1.4)
 * - Complete 6-Tier Official NBA.com & ABA Honors Ledger
 * - 5-Dimension Orthogonal Skill Radar + Full-Career Trajectory Chart
 * - Season-by-Season Log + 1-Click WeChat Moments PNG Share Card Trigger
 */

import { computeSeasonAbilityRaw } from './engine.js';
import { renderAvatarHtml } from './headshots.js';
import { renderTeamLogoHtml } from './teamLogos.js';
import { renderCareerTrajectorySVG, renderRadarSVG } from './charts.js';
import {
  classifyPlayerArchetype,
  computePositionalPercentiles,
  findStatisticalTwins,
  forecastActiveCareer,
  posBucketOf,
} from './dataStore.js';
import { renderForecastConeSVG } from './views_compare_ext.js';
import {
  L,
  getArchetypeLabel,
  getDimLabels,
  getPhaseShort,
  isZh,
  playerDisplayName,
  t,
} from './i18n.js';

function pctBarColor(pct) {
  if (pct >= 92) return '#1D428A';
  if (pct >= 75) return '#0A6B49';
  if (pct >= 45) return '#B6862C';
  return '#C8102E';
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderHonorsLedgerHTML(p, weights) {
  const h = p.h || {};
  const g = (k) => h[k] || 0;
  const ringsTot = g('champ_count') + g('aba_champ_count');
  const ringsLabel = ringsTot
    ? `${g('champ_count') ? g('champ_count') + ' NBA' : ''}${g('champ_count') && g('aba_champ_count') ? ' + ' : ''}${g('aba_champ_count') ? g('aba_champ_count') + ' ABA' : ''} (${L('Role', '含金量')}: ${g('champ_role').toFixed(2)})`
    : 0;
  const mvpLabel = g('mvp')
    ? `${g('mvp')}${g('aba_mvp_cnt') ? ` (${L('incl.', '含')} ${g('aba_mvp_cnt')} ABA)` : ''}`
    : 0;
  const fmvpLabel = g('fmvp')
    ? `${g('fmvp')}${g('aba_fmvp_cnt') ? ` (${L('incl.', '含')} ${g('aba_fmvp_cnt')} ABA)` : ''}`
    : 0;

  const dynParts = [];
  if (g('repeat_cnt')) dynParts.push(`${g('repeat_cnt')}× ${L('Repeat', '两连冠')}`);
  if (g('threepeat_cnt')) dynParts.push(`${g('threepeat_cnt')}× ${L('3-Peat+', '三连冠+')}`);
  const dynastyLabel = g('dynasty_bonus')
    ? `${dynParts.length ? dynParts.join(isZh() ? '、' : ', ') + ' ' : ''}(+${(g('dynasty_bonus') * (weights?.honors?.dynasty_bonus ?? 10)).toFixed(1)} ${L('raw', '分')})`
    : 0;
  const finalsRunLabel = g('finals_loss_cnt')
    ? `${g('finals_loss_cnt')} ${L('Finals', '次总亚')} (${L('Role', '贡献')}: ${g('finals_app').toFixed(2)})`
    : 0;

  const tiers = [
    {
      title: L('Tier 1 · Playoff & Dynasty Pinnacle', '第一档 · 季后赛与王朝巅峰'),
      rows: [
        [L('Finals / ABA Playoff MVP', '总决赛 / ABA 季后赛 MVP'), fmvpLabel],
        [L('Championships (Role-Wt)', '总冠军（含金量与贡献度）'), ringsLabel],
        [L('Dynasty Repeats / 3-Peats', '王朝连冠 / 三连冠加成'), dynastyLabel],
        [L('Finals Appearances (Non-Champ)', '总决赛亚军（非夺冠贡献）'), finalsRunLabel],
        [L('Conference Finals MVP', '分区决赛 MVP'), g('cfmvp')],
      ],
    },
    {
      title: L('Tier 2 · Major Season Trophies & Voting', '第二档 · 赛季个人大奖与票选'),
      rows: [
        [L('Regular Season MVP', '常规赛 MVP'), mvpLabel],
        [L('MVP Non-Winning Shares', 'MVP 未获奖票选份额'), g('mvp_share_rem') ? `${g('mvp_share_rem').toFixed(2)} ${L('sh', '份')}` : 0],
        [L('Defensive Player of Year', '最佳防守球员 (DPOY)'), g('dpoy')],
        [L('DPOY Non-Winning Shares', 'DPOY 未获奖票选份额'), g('dpoy_share_rem') ? `${g('dpoy_share_rem').toFixed(2)} ${L('sh', '份')}` : 0],
        [L('Rookie of the Year', '最佳新秀 (ROY)'), g('roy')],
        [L('Sixth Man of the Year', '最佳第六人 (6MOY)'), g('smoy')],
        [L('Most Improved Player', '进步最快球员 (MIP)'), g('mip')],
        [L('Clutch Player of the Year', '年度关键球员'), g('clutch_poy')],
        [L('NBA Cup MVP / Title', 'NBA 杯 MVP / 冠军'), (g('cup_mvp') || g('cup_champ')) ? `${g('cup_mvp')} MVP · ${g('cup_champ')} ${L('Title', '冠')}` : 0],
      ],
    },
    {
      title: L('Tier 3 · Official League Teams & All-Star', '第三档 · 最佳阵容与全明星'),
      rows: [
        [L('All-NBA / All-ABA 1st / 2nd / 3rd', '最佳一阵 / 二阵 / 三阵'), (g('all_nba_1') + g('all_nba_2') + g('all_nba_3')) ? `${g('all_nba_1')} / ${g('all_nba_2')} / ${g('all_nba_3')}${g('all_aba_cnt') ? ` (${g('all_aba_cnt')} ABA)` : ''}` : 0],
        [L('All-Defense 1st / 2nd', '最佳防守一阵 / 二阵'), (g('all_def_1') + g('all_def_2')) ? `${g('all_def_1')} / ${g('all_def_2')}` : 0],
        [L('All-Star Selections', '全明星入选次数'), (g('all_star_cnt') || g('all_star')) ? `${g('all_star_cnt') || g('all_star')}${g('all_star_cnt') > 10 ? ` (${g('all_star').toFixed(1)} ${L('wt', '折算')})` : ''}${g('aba_all_star_cnt') ? ` · ${g('aba_all_star_cnt')} ABA` : ''}` : 0],
        [L('All-Star Game MVP', '全明星赛 MVP'), g('asg_mvp')],
        [L('All-Rookie 1st / 2nd', '最佳新秀一阵 / 二阵'), (g('all_rookie_1') + g('all_rookie_2')) ? `${g('all_rookie_1')} / ${g('all_rookie_2')}` : 0],
        [L('NBA Cup All-Tournament', 'NBA 杯最佳阵容'), g('cup_all_tourn')],
      ],
    },
    {
      title: L('Tier 4 · Statistical League Leaders', '第四档 · 官方单项数据王'),
      rows: [
        [L('Scoring Champion (PPG)', '得分王 (PPG)'), g('scoring_title')],
        [L('Assists Leader (APG)', '助攻王 (APG)'), g('ast_title')],
        [L('Rebounds Leader (RPG)', '篮板王 (RPG)'), g('reb_title')],
        [L('Steals / Blocks Leader', '抢断王 / 盖帽王'), (g('stl_title') + g('blk_title')) ? `${g('stl_title')} ${L('STL', '断')} · ${g('blk_title')} ${L('BLK', '帽')}` : 0],
        [L('Shooting % Titles (FG/3P/FT)', '命中率王（投篮/三分/罚球）'), g('pct_title')],
      ],
    },
    {
      title: L('Tier 5 · Periodic Monthly & Weekly', '第五档 · 月最佳与周最佳'),
      rows: [
        [L('Player of Month (Pre-01 / 01+)', '月最佳（01前 / 01后）'), (g('pom_pre01') + g('pom_post01')) ? `${g('pom_pre01')} / ${g('pom_post01')}` : 0],
        [L('Defensive Player of Month', '月最佳防守球员'), g('dpom')],
        [L('Player of Week (Pre-01 / 01+)', '周最佳（01前 / 01后）'), (g('pow_pre01') + g('pow_post01')) ? `${g('pow_pre01')} / ${g('pow_post01')}` : 0],
        [L('Rookie of Month (Pre-01 / 01+)', '月最佳新秀（01前 / 01后）'), (g('rom_pre01') + g('rom_post01')) ? `${g('rom_pre01')} / ${g('rom_post01')}` : 0],
      ],
    },
    {
      title: L('Tier 6 · Intangibles, Showcase & Meta', '第六档 · 精神/拼搏奖与元荣誉'),
      rows: [
        [L('NBA Hustle Award', 'NBA 最佳拼搏奖'), g('hustle')],
        [L('Twyman-Stokes Teammate', '最佳队友奖'), g('teammate')],
        [L('Sportsmanship Award', '体育道德风尚奖'), g('sportsmanship')],
        [L('Citizenship / Social Justice', '公民奖 / 社会正义奖'), (g('citizenship') + g('social_justice')) ? `${g('citizenship')} ${L('Cit', '公民')} · ${g('social_justice')} ${L('SJ', '正义')}` : 0],
        [L('All-Star Event (Dunk/3PT/Skills)', '全明星单项赛冠军'), g('asg_event')],
        [L('Meta: 75th / 50th / HoF', '元荣誉：75大 / 50大 / 名人堂'), (g('nba_75') || g('nba_50') || g('hof')) ? `${g('nba_75') ? L('75th ', '75大 ') : ''}${g('nba_50') ? L('50th ', '50大 ') : ''}${g('hof') ? L('HoF', '名人堂') : ''}`.trim() : 0],
      ],
    },
  ];

  return `
    <div class="honors-tiers">
      ${tiers
        .map((tier) => {
          const activeRows = tier.rows.filter(([, val]) => val && val !== 0 && val !== '0');
          return `
            <div class="honor-tier-card">
              <div class="honor-tier-title">${tier.title}</div>
              ${
                activeRows.length
                  ? activeRows
                      .map(([lbl, val]) => `<div class="honor-line"><span>${lbl}</span><strong class="num">${val}</strong></div>`)
                      .join('')
                  : `<div style="font-size:12px;color:var(--text-subtle)">${L('None earned', '暂无获得')}</div>`
              }
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderDossierView(el, pid, state, cb) {
  const p = state.byId.get(pid);
  if (!p || !el) return;
  const maxYr = cb.activeMaxYear();
  const liveSeasonLabel = state.db?.meta?.live?.season_label || '2026–27';
  const liveSeasonShort = liveSeasonLabel.replace(/^20/, '');
  const { primeRaw, cum, mean, aVals, usedSeasons } = computeSeasonAbilityRaw(
    p.s,
    state.weights,
    p.act === 1,
    state.includeLive,
    cb.hasLivePlayoffs(),
    maxYr
  );
  const dimLabels = getDimLabels();
  const rankIdx = state.ranked.findIndex((x) => x.id === pid);
  const hasPrev = rankIdx > 0;
  const hasNext = rankIdx >= 0 && rankIdx < state.ranked.length - 1;

  const effTo = p._to || p.to;
  const effSn = usedSeasons.length;
  const liveShiftTxt = !maxYr && state.includeLive && p._hasLive && p.rc > 0 && p.rc !== p.r
    ? ` · ${L(`${liveSeasonShort} Shift`, `${liveSeasonShort} 变动`)}: ${p.rc - p.r > 0 ? '+' + (p.rc - p.r) : (p.rc - p.r)}`
    : '';
  const draftTag = p.dy ? `<span class="tag tag-pos">${L(`Draft ${p.dy} #${p.dp}`, `${p.dy}届 第${p.dp}顺位`)}</span>` : '';
  const estPoNoteTag = p._hasEstPo
    ? `<span class="tag tag-estpo" title="${L('Pre-1977 playoffs lack box-derived RAPTOR/NBA.com PO logs; estimated conservatively from RS Z at 65% RS / 35% Est. PO with zero honors leakage', '1977年前缺乏高阶季后赛记录；严格基于常规赛Z值按 65%常规赛 / 35%估算季后赛 折算，零荣誉泄漏')}">${L('Pre-77 Est. PO', '77前估算季后赛')}</span>`
    : '';
  const poElevTxt = p._poElevQual && p._poElev !== null ? `${p._poElev >= 0 ? '+' : ''}${p._poElev.toFixed(2)}` : '–';
  const poElevCol = p._poElevQual && p._poElev >= 0.25 ? 'var(--green)' : (p._poElevQual && p._poElev <= -0.25 ? 'var(--nba-red)' : 'var(--text)');
  const pctStr = p._pct !== undefined ? (isZh() ? `历史 ${p._pct.toFixed(2)}% 分位` : `${p._pct.toFixed(2)}th pct`) : '';
  const pDisp = playerDisplayName(p);
  const pin = cb.pinBtnMeta(p.id);
  const tab = state.dossierTab || 'overview';
  const arch = classifyPlayerArchetype(p);
  const posGrp = posBucketOf(p.pos);
  const posGrpLbl = posGrp === 'G' ? L('Guards', '后卫') : posGrp === 'C' ? L('Centers', '中锋') : L('Forwards', '前锋');
  const dimPools = state.sortedDimPools?.C?.[0]?.length
    ? state.sortedDimPools
    : (state.data?.sortedDimPools?.C?.[0]?.length ? state.data.sortedDimPools : null);
  const pcts = dimPools ? computePositionalPercentiles(p, dimPools) : null;
  const kpiStripHtml = `
    <div class="kpi-strip drawer-kpi-strip" style="margin:10px 0 0">
      <div class="kpi-cell" style="background:var(--nba-blue-soft)">
        <div class="kpi-k" style="color:var(--nba-blue)">${L('Total PSI', '综合 PSI')}</div>
        <div class="kpi-v num" style="color:var(--nba-blue);font-size:26px">${p._psi.toFixed(2)}</div>
        <div class="kpi-s">${pctStr}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${L('Ability', '球场实力')} (${Math.round(state.weights.ability_share * 100)}%)</div>
        <div class="kpi-v num" style="color:var(--nba-blue);font-size:26px">${p._ab.toFixed(1)}</div>
        <div class="kpi-s">${L('Prm', '峰')} ${p._pk.toFixed(0)} · ${L('Lon', '累')} ${p._cm.toFixed(0)} · ${L('Cs', '稳')} ${p._mn.toFixed(0)}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${L('Honors', '官方荣誉')} (${Math.round(state.weights.honors_share * 100)}%)</div>
        <div class="kpi-v num" style="color:var(--nba-red);font-size:26px">${p._hn.toFixed(1)}</div>
        <div class="kpi-s">${p._rings}${L('R', '冠')} · ${p._fmvp}FMVP · ${p._mvp}MVP</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-k">${L('Playoff Elev.', '季后赛跃升')}</div>
        <div class="kpi-v num" style="color:${poElevCol};font-size:26px">${poElevTxt}</div>
        <div class="kpi-s">${L('OLS Residual (SD)', 'OLS 残差 (SD)')}</div>
      </div>
    </div>
  `;

  let bodyHtml = '';
  if (tab === 'overview') {
    const radarSvg = renderRadarSVG(
      [
        { label: L('Peak-5 Seasons', '巅峰 5 季'), dims: p.pd, stroke: '#1D428A', fill: 'rgba(29, 66, 138, 0.16)' },
        { label: L('Full Career', '完整生涯'), dims: p.cd, stroke: '#64748B', fill: 'rgba(100, 116, 139, 0.10)', dashed: true },
      ],
      255
    );
    const trajSvg = renderCareerTrajectorySVG(usedSeasons, aVals, 740, 215);
    const pctRowsHtml = pcts
      ? `
        <div style="margin-bottom:10px">
          <div style="font-size:11px;font-weight:700;color:var(--subtle);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:4px">
            ${L(`Positional Percentiles vs. All-Time ${posGrpLbl}`, `同位置历史百分位（对比全历史${posGrpLbl}）`)}
          </div>
          ${dimLabels.map((lbl, idx) => {
            const sd = (p.pd?.[idx] || 0);
            const pc = pcts[idx];
            return `
              <div class="pct-row">
                <span style="font-weight:700;font-size:12px">${esc(lbl)}</span>
                <div class="pct-bar-bg"><div class="pct-bar-val" style="width:${pc}%;background:${pctBarColor(pc)}"></div></div>
                <span class="num" style="font-weight:800;text-align:right;color:${pctBarColor(pc)}">${pc}th</span>
                <span class="num" style="font-size:11px;text-align:right;color:var(--muted)">${sd >= 0 ? '+' : ''}${sd.toFixed(2)}</span>
              </div>`;
          }).join('')}
        </div>`
      : `
        <table class="h2h-table">
          <thead>
            <tr><th>${L('Skill Dimension', '能力维度')}</th><th class="r">${L('Peak-5 (SD)', '巅峰 5 季 (SD)')}</th><th class="r">${L('Full Career (SD)', '完整生涯 (SD)')}</th></tr>
          </thead>
          <tbody>
            ${dimLabels
              .map(
                (lbl, i) => `
                <tr>
                  <td>${lbl}</td>
                  <td class="r num" style="color:${p.pd[i] < 0 ? 'var(--nba-red)' : 'var(--nba-blue)'};font-weight:700">${p.pd[i] >= 0 ? '+' : ''}${p.pd[i].toFixed(2)}</td>
                  <td class="r num" style="color:${p.cd[i] < 0 ? 'var(--nba-red)' : 'var(--text-muted)'}">${p.cd[i] >= 0 ? '+' : ''}${p.cd[i].toFixed(2)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>`;
    bodyHtml = `
      <div class="show-mb-inline" style="width:100%;flex-direction:column;gap:8px;margin-bottom:12px">
        ${kpiStripHtml.replace('drawer-kpi-strip', '')}
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button id="dos-mb-prev" class="btn btn-sm" type="button" ${hasPrev ? '' : 'disabled'}>← ${L('Prev', '上一位')}</button>
          <button id="dos-mb-next" class="btn btn-sm" type="button" ${hasNext ? '' : 'disabled'}>${L('Next', '下一位')} →</button>
          <button id="dos-mb-sim" class="btn btn-sm" type="button">→ ${L('Arena 8v8', '去模拟')}</button>
          <button id="dos-mb-clone" class="btn btn-sm" type="button">${L('What-If', '假设推演')}</button>
          <button id="dos-mb-link" class="btn btn-sm" type="button">${L('Copy Link', '复制链接')}</button>
        </div>
      </div>

      <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:16px">
        <div class="kpi-box">
          <div class="kpi-label">${L('7-Yr Prime Kernel', '7年巅峰核')}</div>
          <div class="kpi-val num">${p._pk.toFixed(1)}</div>
          <div class="kpi-sub">${L('Raw', '原始')} ${primeRaw.toFixed(2)} · ${L('Wt', '权重')} ${Math.round(state.weights.peak_share * 100)}%</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${L('Career Longevity', '生涯累积')}</div>
          <div class="kpi-val num">${p._cm.toFixed(1)}</div>
          <div class="kpi-sub">${L('Raw', '原始')} ${cum.toFixed(2)} · ${L('Wt', '权重')} ${Math.round(state.weights.cum_share * 100)}%</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${L('Bayesian Consistency', '贝叶斯稳定')}</div>
          <div class="kpi-val num">${p._mn.toFixed(1)}</div>
          <div class="kpi-sub">${L('Raw', '原始')} ${mean.toFixed(2)} · ${L('Prior', '先验')} +${(state.weights.bayes_prior ?? 6).toFixed(1)}y</div>
        </div>
      </div>

      <div class="section-block">
        <div class="section-head">
          <h3>${L('5-Dimension Orthogonal Skill Profile & Percentiles', '五维正交能力画像与历史百分位')}</h3>
          <span class="brand-meta">${L('Peak-5 (Blue) vs. Full Career (Dashed)', '巅峰 5 季（蓝色）vs 完整生涯（虚线）')}</span>
        </div>
        <div class="two-col" style="align-items:center">
          <div>${radarSvg}</div>
          <div>
            ${pctRowsHtml}
            <div style="margin-top:8px;font-size:11.5px;color:var(--text-subtle)">
              ${L('Unit-variance standardized (μ=0, σ=1 per season) with zero defense double-counting.', '各维度按单赛季单位方差标准化（μ=0, σ=1）且杜绝防守重复计分。')}
            </div>
          </div>
        </div>
      </div>

      <div class="section-block">
        <div class="section-head">
          <h3>${L('Full-Career Season Trajectory (Every Season Included)', '完整生涯逐季实力曲线（纳入每一赛季）')}</h3>
          <span class="brand-meta">${L('Hover or tap bars for RS / PO / rTS% breakdown', '悬停或点击柱状图查看常规赛 / 季后赛 / 相对真实命中率明细')}</span>
        </div>
        ${trajSvg}
        <div class="legend-row">
          ${(() => {
            const hasLiveS = usedSeasons.some((s, i) => aVals[i] >= 0 && (s[17] || 0) > 0);
            const hasModPo = usedSeasons.some((s, i) => aVals[i] >= 0 && !(s[17] > 0) && s[1] === 0 && s[5] > 0);
            const hasPre76 = usedSeasons.some((s, i) => aVals[i] >= 0 && !(s[17] > 0) && s[1] >= 3 && s[5] > 0);
            const hasAba = usedSeasons.some((s, i) => aVals[i] >= 0 && !(s[17] > 0) && (s[1] === 1 || s[1] === 2));
            const hasMiss = usedSeasons.some((s, i) => aVals[i] >= 0 && !(s[17] > 0) && !(s[1] === 1 || s[1] === 2) && s[5] <= 0);
            const hasNeg = aVals.some((a) => a < 0);
            const items = [];
            if (hasLiveS) items.push(`<span><i class="legend-dot" style="background:#0F8A5F"></i>${L(`Live ${liveSeasonLabel} (Provisional)`, `${liveSeasonLabel} 实时（试运行）`)}</span>`);
            if (hasModPo) items.push(`<span><i class="legend-dot" style="background:#1D428A"></i>${L('Modern NBA Playoff', '现代 NBA 季后赛')}</span>`);
            if (hasPre76) items.push(`<span><i class="legend-dot" style="background:#526DA1"></i>${L('Pre-1977 Est. PO (65/35)', '1977 前估算季后赛 (65/35)')}</span>`);
            if (hasAba) items.push(`<span><i class="legend-dot" style="background:#991B3A"></i>${L('ABA Season', 'ABA 赛季')}</span>`);
            if (hasMiss) items.push(`<span><i class="legend-dot" style="background:#9AA5B8"></i>${L('Missed Playoffs', '未进季后赛')}</span>`);
            if (hasNeg) items.push(`<span><i class="legend-dot" style="background:#C8102E"></i>${L('Negative Season', '负贡献赛季')}</span>`);
            return items.join('');
          })()}
        </div>
      </div>
    `;
  } else if (tab === 'honors') {
    const ringMetaList = (p.rm || []).filter((rm) => !maxYr || rm[0] <= maxYr);
    const archClass = (arch) =>
      arch === 'Solo Carry' ? 'arch-solo' : arch === 'Big Three' ? 'arch-big3' : arch === 'Ensemble' ? 'arch-ens' : 'arch-duo';
    const ringContextHtml = ringMetaList.length
      ? `
        <div style="margin-bottom:14px">
          <div style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin-bottom:6px;text-transform:uppercase;letter-spacing:0.03em">
            ${L('Context-Weighted Championship Breakdown (Playoff Share × Teammate Support)', '总冠军含金量拆解（季后赛贡献占比 × 队友配置难度）')}
          </div>
          <div class="ring-context-grid">
            ${ringMetaList
              .map(
                ([yr, tm, arch, pts]) => `
              <span class="ring-chip ${archClass(arch)}" title="${yr} ${tm} (${getArchetypeLabel(arch)}) — ${L('Context-weighted championship value before era/availability scaling', '按季后赛贡献度与队友配置加权后的单冠基础分')}">
                ${renderTeamLogoHtml(tm, { year: yr, size: 'xs' })}
                <strong class="num">${yr} ${esc(tm)}</strong>
                <span>${esc(getArchetypeLabel(arch))}</span>
                <strong class="num" style="color:var(--text)">${Number(pts).toFixed(1)} ${L('pts', '分')}</strong>
              </span>`
              )
              .join('')}
          </div>
        </div>`
      : '';
    bodyHtml = `
      <div class="section-block">
        <div class="section-head">
          <h3>${L('Complete Official NBA.com & ABA Honors Ledger', 'NBA 官方与 ABA 完整生涯荣誉账本')}</h3>
          <span class="brand-meta">${L('Avail×Era Calibrated', '时代与奖项池校准')}: ${p._hraw.toFixed(1)} ${L('pts', '分')} · ${L('Honors Index', '荣誉指数')}: ${p._hn.toFixed(1)}</span>
        </div>
        ${ringContextHtml}
        ${renderHonorsLedgerHTML(p, state.weights)}
      </div>
    `;
  } else if (tab === 'twins') {
    const twins = findStatisticalTwins(p, state.ranked, 5);
    const fc = state.aging ? forecastActiveCareer(p, state.aging, state.ranked, 7) : null;
    bodyHtml = `
      <div class="section-block">
        <div class="section-head">
          <h3>${L('Top-5 Historical Statistical Twins', '历史 5 大风格最相似模板')}</h3>
          <span class="brand-meta">${L('Weighted 5-Skill Euclidean Similarity', '五维能力加权欧氏相似度')}</span>
        </div>
        ${twins.map((tw) => {
          const ta = classifyPlayerArchetype(tw.player);
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--surface-alt)">
              <div style="display:flex;align-items:center;gap:9px;min-width:0;cursor:pointer" data-twin-pid="${esc(tw.player.id)}">
                ${renderAvatarHtml(tw.player, { size: 'sm' })}
                <div style="min-width:0">
                  <div>
                    <strong>${esc(playerDisplayName(tw.player))}</strong>
                    <span class="pill">#${tw.player._rank}</span>
                    <span class="sheet-sub">${tw.player.fr}–${tw.player._to || tw.player.to}</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--muted)">${esc(L(ta.en, ta.zh))} · ${tw.player.ppg.toFixed(1)}/${tw.player.rpg.toFixed(1)}/${tw.player.apg.toFixed(1)}</div>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
                <span class="pill pill-blue num">${tw.simPct}%</span>
                <button type="button" class="btn btn-sm" data-twin-vs="${esc(tw.player.id)}">${L('1v1 VS', '对比')}</button>
              </div>
            </div>`;
        }).join('')}
      </div>

      <div class="section-block" style="margin-top:16px">
        <div class="section-head">
          <h3>${p.act
            ? L('Empirical Aging-Curve Career Forecaster (P10 / P50 / P90 Cone)', '实证衰老曲线生涯预测（P10 / P50 / P90 置信锥）')
            : L('Career Trajectory & Post-Retirement Benchmark Curve', '完整生涯轨迹与实证曲线对照')}</h3>
          ${fc ? `<span class="brand-meta">${L(`Tier: ${fc.tier.toUpperCase()}`, `档位：${fc.tier.toUpperCase()}`)}</span>` : ''}
        </div>
        ${fc ? `
          ${renderForecastConeSVG(p, fc)}
          ${p.act ? `
            <div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;margin-top:10px;padding-top:10px;border-top:1px solid var(--surface-alt);font-size:12.5px">
              <span><strong style="color:var(--muted)">P10 (${L('Conservative', '保守下沿')}):</strong> <span class="num">#${fc.rankP10} (${fc.psiP10.toFixed(2)} PSI)</span></span>
              <span><strong style="color:var(--blue)">P50 (${L('Median Path', '中位预期')}):</strong> <span class="num"><strong>#${fc.rankP50} (${fc.psiP50.toFixed(2)} PSI)</strong></span></span>
              <span><strong style="color:var(--green)">P90 (${L('Ceiling / Healthy Peak', '上限巅峰')}):</strong> <span class="num">#${fc.rankP90} (${fc.psiP90.toFixed(2)} PSI)</span></span>
            </div>
            <div class="sheet-sub" style="margin-top:6px">${L('Note: NOW → +1 anchors on career-prime baseline rather than partial-season 2026–27 live noise.', '注：NOW → +1 预测锚定于生涯巅峰基线，以平滑当前 2026–27 进行中赛季的小样本波动。')}</div>
          ` : ''}
        ` : `<div style="padding:20px;text-align:center;color:var(--muted)">${L('Loading empirical aging curves…', '正在加载实证衰老曲线模型…')}</div>`}
      </div>
    `;
  } else {
    bodyHtml = `
      <div class="section-block">
        <div class="section-head">
          <h3>${L(`Season-by-Season Log (${effSn} Seasons)`, `逐赛季数据明细（共 ${effSn} 季）`)}</h3>
          <span class="brand-meta">${L(`RS ${Math.round(state.weights.rs_share * 100)}% / PO ${Math.round(state.weights.po_share * 100)}% (Pre-77 Est. PO capped at 35%)`, `常规赛 ${Math.round(state.weights.rs_share * 100)}% / 季后赛 ${Math.round(state.weights.po_share * 100)}%（77年前估算季后赛上限 35%）`)}</span>
        </div>
        <div style="overflow-x:auto">
          <table class="season-mini-table">
            <thead>
              <tr>
                <th>${L('Yr', '年份')}</th><th>${L('Era', '时代')}</th><th>${L('Tm', '球队')}</th><th class="r">${L('G', '场')}</th><th class="r">MP</th><th class="r">${L('PO MP', '季后分')}</th>
                <th class="r">PPG</th><th class="r">RPG</th><th class="r">APG</th><th class="r">rTS%</th>
                <th class="r">${L('RS Z', '常规Z')}</th><th class="r">${L('PO Z', '季后Z')}</th><th class="r">${L('Season A', '赛季A')}</th>
              </tr>
            </thead>
            <tbody>
              ${usedSeasons
                .map((s, idx) => {
                  const ph = s[1];
                  const isLiveRow = (s[17] || 0) > 0;
                  const isEstPo = s[19] === 1;
                  const lg = isLiveRow ? L('LIVE', '实时') : getPhaseShort(ph);
                  const a = aVals[idx];
                  const rts = s[16] !== undefined ? s[16] : 0;
                  const lgColor = isLiveRow ? '#0F8A5F' : (ph === 1 || ph === 2 ? 'var(--teal)' : ph >= 3 ? 'var(--nba-blue)' : 'var(--text-subtle)');
                  const poCell = s[5] > 0
                    ? `${s[14].toFixed(2)}${isEstPo ? `<span class="tag-estpo" title="${L('Zero-leakage pre-1977 RS-estimated playoff rating (65/35 blend)', '1977年前基于常规赛估算的零泄漏季后赛评分（65/35折算）')}">${L('Est', '估')}</span>` : ''}`
                    : '–';
                  return `
                    <tr ${isLiveRow ? 'style="background:#ECFDF5"' : ''}>
                      <td class="num">${s[0]}</td>
                      <td class="num" style="color:${lgColor};font-weight:700">${lg}</td>
                      <td class="num"><span style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap">${renderAvatarHtml(p, { size: 'xs', ver: s[0], tm: s[2] })}${renderTeamLogoHtml(s[2], { year: s[0], size: 'xs' })}<span>${esc(s[2])}</span></span></td>
                      <td class="r num">${s[3]}</td>
                      <td class="r num">${s[4]}</td>
                      <td class="r num" style="color:${s[5] === 0 ? 'var(--text-subtle)' : 'inherit'}">${s[5] || (isLiveRow ? L('Live', '实时') : '–')}</td>
                      <td class="r num">${s[6].toFixed(1)}</td>
                      <td class="r num">${s[7].toFixed(1)}</td>
                      <td class="r num">${s[8].toFixed(1)}</td>
                      <td class="r num" style="color:${rts < -1.5 ? 'var(--nba-red)' : rts > 2.5 ? 'var(--green)' : 'inherit'}">${rts >= 0 ? '+' : ''}${rts.toFixed(1)}</td>
                      <td class="r num">${s[12].toFixed(2)}</td>
                      <td class="r num">${poCell}</td>
                      <td class="r num" style="font-weight:700;color:${a < 0 ? 'var(--nba-red)' : 'var(--text)'}">${a >= 0 ? '+' : ''}${a.toFixed(2)}</td>
                    </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  el.innerHTML = `
    <div class="drawer-sticky-top">
      <div class="drawer-header">
        <div class="drawer-title-row">
          <div class="drawer-hero-id">
            ${renderAvatarHtml(p, { size: 'xl', accent: p._rank === 1 ? 'red' : 'blue', priority: true, maxYear: maxYr })}
            <div style="min-width:0;flex:1">
              <h2 class="drawer-title">
                <span style="color:${p._rank === 1 ? 'var(--nba-red)' : 'var(--nba-blue)'}">#${p._rank}</span>
                <span>${esc(pDisp)}</span>
                ${isZh() && pDisp !== p.n ? `<span style="font-size:13px;font-weight:500;font-family:var(--font-sans);color:var(--text-subtle)">${esc(p.n)}</span>` : ''}
              </h2>
              <div class="drawer-sub">
                ${Array.isArray(p.tms) && p.tms.length ? `<span class="team-lineage-logos" style="gap:4px" title="${esc(p.tms.join(' → '))}">${p.tms.map((tc) => renderTeamLogoHtml(tc, { size: 'xs' })).join('')}</span>` : ''}
                <span class="pill ${arch.tone === 'gold' ? 'pill-gold' : arch.tone === 'red' ? 'pill-red' : 'pill-blue'}">${esc(L(arch.en, arch.zh))}</span>
                <span class="tag tag-pos">${esc(p.pos)}</span>
                ${draftTag}
                ${p.pm === 0 ? `<span class="tag tag-pre">${L('Pre-Merger', '合并前')}</span>` : ''}
                ${estPoNoteTag}
                ${p.aba ? `<span class="tag tag-aba">ABA + NBA</span>` : ''}
                ${!maxYr && state.includeLive && p._hasLive ? `<span class="tag tag-live">${L(`Provisional ${liveSeasonLabel}`, `${liveSeasonLabel} 试运行`)}</span>` : (p.act ? `<span class="tag tag-act">${L('Active', '现役')}</span>` : '')}
                <span class="num">${p.fr}–${effTo} (${effSn}${L('y', '季')} · ${p.g.toLocaleString()} ${L('G', '场')} · ${Math.round(p._poMpEff || p.pomp).toLocaleString()} ${L('PO min', '季后赛分')}${liveShiftTxt})</span>
              </div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:4px;flex-shrink:0">
            <button id="dos-btn-expand" class="btn btn-sm btn-ghost drawer-close-btn drawer-expand-btn" type="button" title="${state.dossierExpanded ? L('Restore Drawer Width', '恢复侧边抽屉宽度') : L('Expand Full-Width View', '展开宽屏视图')}" aria-label="${L('Toggle full width', '切换宽屏')}">${state.dossierExpanded ? '⤡' : '⤢'}</button>
            <button id="dos-btn-close" class="btn btn-sm btn-ghost drawer-close-btn" type="button" aria-label="${L('Close Dossier', '关闭档案')}">✕</button>
          </div>
        </div>
        <div class="drawer-action-bar">
          <button id="dos-btn-prev" class="btn btn-sm" type="button" ${hasPrev ? '' : 'disabled'} title="${L('Previous Ranked Player (←)', '上一位排名球员 (←)')}">← ${L('Prev', '上一位')}</button>
          <button id="dos-btn-next" class="btn btn-sm" type="button" ${hasNext ? '' : 'disabled'} title="${L('Next Ranked Player (→)', '下一位排名球员 (→)')}">${L('Next', '下一位')} →</button>
          <button id="dos-btn-pin" class="btn btn-sm btn-pin-vs ${pin.cls}" type="button" title="${L('Pin to Compare Dock', '加入对比栏')}">${pin.label}</button>
          <button id="dos-btn-share" class="btn btn-sm btn-primary" type="button" title="${L('Generate 1080×1350 WeChat Moments Share Poster PNG', '生成 1080×1350 微信朋友圈高清海报')}">${L('Share Poster', '生成海报')}</button>
          <button id="dos-btn-link" class="btn btn-sm" type="button" title="${L('Copy direct deep-link URL to this player Dossier', '复制直达此球星档案的分享链接')}">${L('Copy Link', '复制链接')}</button>
          <button id="dos-btn-sim" class="btn btn-sm" type="button" title="${L('Load this star into Arena 8v8 Team A', '将此球星直接载入竞技场 8v8 蓝队')}">→ ${L('Arena 8v8', '去模拟')}</button>
          <button id="dos-btn-clone" class="btn btn-sm" type="button">${L('What-If', '假设推演')}</button>
        </div>
      </div>

      ${kpiStripHtml}

      <div class="dossier-tabs" role="tablist">
        <button class="dossier-tab ${tab === 'overview' ? 'active' : ''}" role="tab" aria-selected="${tab === 'overview'}" data-dtab="overview">${esc(t('dos_tab_overview'))}</button>
        <button class="dossier-tab ${tab === 'honors' ? 'active' : ''}" role="tab" aria-selected="${tab === 'honors'}" data-dtab="honors">${esc(t('dos_tab_honors'))} (${p._rings}${L('R', '冠')})</button>
        <button class="dossier-tab ${tab === 'twins' ? 'active' : ''}" role="tab" aria-selected="${tab === 'twins'}" data-dtab="twins">${L('Twins & Forecast', '模板预测')}</button>
        <button class="dossier-tab ${tab === 'seasons' ? 'active' : ''}" role="tab" aria-selected="${tab === 'seasons'}" data-dtab="seasons">${esc(t('dos_tab_seasons'))} (${effSn})</button>
      </div>
    </div>

    <div class="drawer-scroll-body">
      ${bodyHtml}
    </div>

    <div class="drawer-mobile-foot">
      <button id="dos-mb-pin" class="btn btn-pin-vs ${pin.cls}" type="button">${pin.label}</button>
      <button id="dos-mb-share" class="btn btn-primary" type="button">${L('Share Poster', '生成海报')}</button>
    </div>
  `;

  document.getElementById('dos-btn-close')?.addEventListener('click', () => cb.closeDossier());
  document.getElementById('dos-btn-expand')?.addEventListener('click', () => cb.toggleExpand?.());
  document.getElementById('dos-btn-prev')?.addEventListener('click', () => cb.stepDossierRank(-1));
  document.getElementById('dos-btn-next')?.addEventListener('click', () => cb.stepDossierRank(1));
  document.getElementById('dos-btn-pin')?.addEventListener('click', () => cb.pinPlayerToDock(p.id));
  document.getElementById('dos-btn-share')?.addEventListener('click', () => cb.openShareCard(p));
  document.getElementById('dos-btn-link')?.addEventListener('click', () => cb.copyDeepLink && cb.copyDeepLink());
  document.getElementById('dos-btn-sim')?.addEventListener('click', () => cb.sendToSim(p));
  document.getElementById('dos-btn-clone')?.addEventListener('click', () => cb.cloneToWhatIf(p.id));
  document.getElementById('dos-mb-prev')?.addEventListener('click', () => cb.stepDossierRank(-1));
  document.getElementById('dos-mb-next')?.addEventListener('click', () => cb.stepDossierRank(1));
  document.getElementById('dos-mb-sim')?.addEventListener('click', () => cb.sendToSim(p));
  document.getElementById('dos-mb-clone')?.addEventListener('click', () => cb.cloneToWhatIf(p.id));
  document.getElementById('dos-mb-link')?.addEventListener('click', () => cb.copyDeepLink && cb.copyDeepLink());
  document.getElementById('dos-mb-pin')?.addEventListener('click', () => cb.pinPlayerToDock(p.id));
  document.getElementById('dos-mb-share')?.addEventListener('click', () => cb.openShareCard(p));
  el.querySelectorAll('.dossier-tab').forEach((btn) =>
    btn.addEventListener('click', () => cb.onTabChange(btn.dataset.dtab, pid))
  );
  el.querySelectorAll('[data-twin-pid]').forEach((row) =>
    row.addEventListener('click', () => cb.openPlayer?.(row.dataset.twinPid, 'twins'))
  );
  el.querySelectorAll('[data-twin-vs]').forEach((btn) =>
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      cb.openCompare?.(p.id, btn.dataset.twinVs);
    })
  );
}
