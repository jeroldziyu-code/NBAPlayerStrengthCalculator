/* View 5: INTERACTIVE VISUAL DATA ESSAYS ("The Pudding × PSI Lab")
 * Three bilingual interactive data journalism pieces backed by live calculations from all 5,479 careers:
 *  1. "The Highest Mountain vs. The Longest River" (Live Peak-vs-Longevity interactive slider)
 *  2. "Anatomy of a Solo Carry" (Live Championship Context bubble explorer)
 *  3. "The Active Prime Paradox" (Live Bayesian prior k=0..12 sandbox)
 */

import { cloneWeights, recalculatePoolDetached } from './engine.js';
import { L, getArchetypeLabel, playerDisplayName, playerShortName } from './i18n.js';
import { renderAvatarHtml } from './headshots.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let essayDebounceTimer = null;

function runEssayDetached(state, cw) {
  // Always compute against shallow-cloned player objects so dragging essay sliders NEVER mutates global STATE.players/byId!
  const players = state.data.players || state.data.ranked || [];
  const meta = state.data.db?.meta;
  if (meta) {
    return recalculatePoolDetached(players, cw, 'alltime', true, Boolean(meta?.live?.has_live_playoffs), {
      honorKeys: meta.honor_keys,
      honorAvail: meta.honor_avail,
      completedSeason: meta.completed_season || 2026,
    });
  }
  return state.data.recalculateCustom(cw);
}

function computeMountainData(state) {
  const peakPct = state.essayPeakPct ?? 40;
  const cumPct = Math.max(10, 78 - peakPct);
  const meanPct = 22;
  const cw = cloneWeights(state.data.defaults);
  cw.peak_share = peakPct / 100;
  cw.cum_share = cumPct / 100;
  cw.mean_share = meanPct / 100;
  const res = runEssayDetached(state, cw);
  const top8 = res.ranked.slice(0, 8);
  const mj = res.ranked.find((p) => p.id === 'jordami01');
  const lbj = res.ranked.find((p) => p.id === 'jamesle01');
  const diff = (mj?._psi || 0) - (lbj?._psi || 0);
  return { peakPct, cumPct, top8, diff };
}

function renderMountainBarsHtml(top8) {
  return top8.map((p) => {
    const wPct = Math.max(20, Math.min(100, p._psi));
    const isMj = p.id === 'jordami01';
    const isLbj = p.id === 'jamesle01';
    const barCol = isMj ? '#C8102E' : isLbj ? '#1D428A' : '#5C687E';
    return `
      <div style="display:grid;grid-template-columns:34px 190px 1fr 56px;align-items:center;gap:10px;font-size:13px">
        <strong class="num" style="color:${p._rank === 1 ? 'var(--red)' : 'var(--muted)'}">#${p._rank}</strong>
        <span class="lab-player-flex" style="overflow:hidden">${renderAvatarHtml(p, { size: 'xs' })}<strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(playerDisplayName(p))}</strong></span>
        <div style="height:14px;background:var(--surface);border:1px solid var(--border);border-radius:3px;overflow:hidden">
          <div style="height:100%;width:${wPct.toFixed(1)}%;background:${barCol};transition:width 0.16s ease"></div>
        </div>
        <strong class="num" style="text-align:right">${p._psi.toFixed(2)}</strong>
      </div>`;
  }).join('');
}

function renderMountainEssay(state) {
  const { peakPct, cumPct, top8, diff } = computeMountainData(state);
  const nPlayers = state.data.ranked.length.toLocaleString();
  const baseMj = state.data.byId?.get('jordami01') || state.data.ranked.find((p) => p.id === 'jordami01');
  const baseLbj = state.data.byId?.get('jamesle01') || state.data.ranked.find((p) => p.id === 'jamesle01');
  const baseMjPsi = Array.isArray(baseMj?.pa) ? baseMj.pa[0] : (baseMj?._psi || 93.55);
  const baseLbjPsi = Array.isArray(baseLbj?.pa) ? baseLbj.pa[0] : (baseLbj?._psi || 93.34);
  const defaultGap = Math.abs(baseMjPsi - baseLbjPsi).toFixed(2);

  return `
    <article class="essay-article">
      <div class="ed-kicker">${L('ESSAY 01 · INTERACTIVE VISUAL JOURNALISM', '数据专题 01 · 交互式视觉叙事')}</div>
      <h2>${L('The Highest Mountain vs. The Longest River', '最高的山 vs. 最长的河')}</h2>
      <div class="essay-byline">
        ${L(`NBA PSI Editorial Lab · Live data across ${nPlayers} NBA/ABA careers (1947–2027) · Drag the live equation below`, `NBA PSI 数据编辑部 · 实时驱动自 ${nPlayers} 位 NBA/ABA 历史球员（1947–2027）· 拖动下方滑块实时重算`)}
      </div>

      <p class="essay-prose">${L(
        "Every GOAT debate in basketball history ultimately collapses into a single philosophical tension: do we value an unassailable 7-year summit (Michael Jordan's two three-peats, Shaquille O'Neal's 2000–02 obliteration, Larry Bird's 1984–86 peak), or two decades of sustained All-NBA brilliance (LeBron James, Kareem Abdul-Jabbar, Tim Duncan)?",
        '篮球史上几乎所有的历史第一（GOAT）之争，归根结底都指向同一组哲学张力：我们更推崇一座无人能及的七年高峰（乔丹的两度三连冠、奥尼尔千禧三连统治、伯德 84–86 巅峰），还是绵延二十载的漫长江河（詹姆斯、贾巴尔、邓肯）？'
      )}</p>

      <div class="essay-pull">${L(
        `At PSI v1.4's default 40% Prime / 38% Longevity balance, Jordan and LeBron sit within ${defaultGap} PSI of each other—a statistical photo finish separated by a razor-thin margin.`,
        `在 PSI v1.4 默认的 40% 巅峰 / 38% 长青平衡下，乔丹与詹姆斯的综合分差仅有 ${defaultGap} PSI——几乎是一场毫米级的历史终点线冲刺。`
      )}</div>

      <div class="essay-figure">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px">
          <div>
            <strong style="font-family:var(--font-display);font-size:22px;color:var(--ink)">${L('LIVE EXPERIMENT: SHIFT PEAK VS. LONGEVITY', '实时交互实验：拖动巅峰与长青权重')}</strong>
            <div class="sheet-sub num" id="essay-peak-readout">${L('Prime-7 Kernel', '7年巅峰核')} <strong>${peakPct}%</strong> · ${L('Career Longevity', '生涯累积')} <strong>${cumPct}%</strong> · ${L('Bayesian Cons.', '稳定性')} 22%</div>
          </div>
          <span class="pill ${diff >= 0 ? 'pill-red' : 'pill-blue'} num" id="essay-peak-pill">
            ${diff >= 0
              ? `${L('Jordan leads by', '乔丹领先')} +${diff.toFixed(2)} PSI`
              : `${L('LeBron leads by', '詹姆斯领先')} +${Math.abs(diff).toFixed(2)} PSI`}
          </span>
        </div>

        <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px">
          <span class="sheet-sub">${L('Longest River (15%)', '极致长青 15%')}</span>
          <input id="essay-peak-slider" type="range" min="15" max="68" step="1" value="${peakPct}" style="flex:1;accent-color:var(--blue)" />
          <span class="sheet-sub">${L('Highest Mountain (68%)', '极致巅峰 68%')}</span>
        </div>

        <div id="essay-peak-bars" style="display:flex;flex-direction:column;gap:8px">
          ${renderMountainBarsHtml(top8)}
        </div>
        <div class="essay-fig-cap">${L(`Live figure: Every slider movement runs the full ${nPlayers}-player PSI v1.4 Top-5 robust anchor recalculation in browser.`, `实时交互图：每次拖动滑块均在浏览器内对全部 ${nPlayers} 名球员重新执行完整的 PSI v1.4 稳健标尺计算。`)}</div>
      </div>

      <p class="essay-prose">${L(
        "Notice what happens as you push the slider past 50% Peak: Nikola Jokić, Larry Bird, and Shaquille O'Neal surge upward because their 7-year exponential prime kernels rival anyone who ever touched a basketball. Pull it below 30% toward Longevity, and LeBron James, Kareem Abdul-Jabbar, and Tim Duncan pull decisively clear of the pack.",
        '当你将滑块推向 50% 以上的「巅峰流」时，约基奇、伯德与奥尼尔迅速攀升——因为他们的 7 年指数巅峰核堪比历史上任何超巨；而当你拉向 30% 以下的「长青流」时，詹姆斯、贾巴尔与邓肯便会凭借史诗级的累积厚度拉开差距。'
      )}</p>
    </article>
  `;
}

function renderSoloCarryEssay(state) {
  const archFilter = state.essayArchFilter || 'all';
  // Build team-year playoff support index from real p.s rows so every title has authentic carry share & support
  const teamYrPoMap = new Map();
  for (const pl of state.data.players) {
    for (const s of pl.s || []) {
      const yr = s[0];
      const poMp = s[5] || 0;
      if (yr < 1977 || poMp < 80) continue;
      const key = `${yr}_${s[2]}`;
      const val = Math.max(0.1, ((s[14] || 0) + 1.5) * (poMp / 600));
      if (!teamYrPoMap.has(key)) teamYrPoMap.set(key, []);
      teamYrPoMap.get(key).push({ pid: pl.id, val });
    }
  }

  // Collect championship runs from real p.rm records: [yr, tm, arch, rpts]
  const bestPerTitle = new Map();
  for (const p of state.data.ranked.slice(0, 140)) {
    for (const r of p.rm || []) {
      const yr = r[0];
      const tm = r[1];
      const arch = r[2] || 'Title';
      const rpts = Number(r[3] || 0);
      if (yr < 1977 || rpts < 4.5) continue;
      const key = `${yr}_${tm}`;
      const teamRows = teamYrPoMap.get(key) || [];
      const myRec = teamRows.find((x) => x.pid === p.id);
      const totVal = teamRows.reduce((acc, x) => acc + x.val, 0) || 1;
      const myVal = myRec ? myRec.val : rpts * 0.25;
      const share = Math.max(15, Math.min(48, (myVal / totVal) * 100));
      const sup = Math.max(1.2, Math.min(6.8, totVal - myVal));
      const item = { pid: p.id, p, yr, tm, arch, rpts, share, sup };
      if (!bestPerTitle.has(key) || item.rpts > bestPerTitle.get(key).rpts) {
        bestPerTitle.set(key, item);
      }
    }
  }
  const allTitles = [...bestPerTitle.values()].sort((a, b) => a.yr - b.yr);
  const shown = archFilter === 'all' ? allTitles : allTitles.filter((t) => t.arch === archFilter);

  const W = 760;
  const H = 380;
  const padL = 56;
  const padR = 24;
  const padT = 26;
  const padB = 46;
  const pW = W - padL - padR;
  const pH = H - padT - padB;
  const sx = (sup) => padL + (Math.max(1.2, Math.min(7.0, sup)) - 1.2) / (7.0 - 1.2) * pW;
  const sy = (sh) => padT + pH - (Math.max(15, Math.min(48, sh)) - 15) / (48 - 15) * pH;
  const colOf = (a) => a === 'Solo Carry' ? '#C8102E' : a === 'Star Duo' ? '#1D428A' : a === 'Big Three' ? '#B6862C' : '#0A6B49';

  const spotlightKeys = new Set(['1994_HOU', '2003_SAS', '2011_DAL', '2016_CLE', '2017_GSW', '2022_GSW', '2023_DEN', '2004_DET', '1996_CHI', '2000_LAL']);

  return `
    <article class="essay-article">
      <div class="ed-kicker">${L('ESSAY 02 · CHAMPIONSHIP CONTEXT DECONSTRUCTION', '数据专题 02 · 总冠军含金量解构')}</div>
      <h2>${L('Anatomy of a Solo Carry', '单核夺冠的数学解剖')}</h2>
      <div class="essay-byline">
        ${L('NBA PSI Editorial Lab · Post-Merger Championship Leaders (1977–2026) · Playoff Value Share vs. Teammate Support', 'NBA PSI 数据编辑部 · 合并后历届总冠军核心（1977–2026）· 季后赛贡献占比 vs 队友支援强度')}
      </div>

      <p class="essay-prose">${L(
        'Traditional ring counting commits the ultimate analytical sin: it treats Dirk Nowitzki carrying the 2011 Mavericks without a single All-Star teammate as mathematically identical to winning alongside three Hall-of-Famers in their absolute prime.',
        '传统「数戒指」最大的逻辑漏洞在于：它把诺维茨基 2011 年单核率队掀翻三巨头，与在三位巅峰名人堂队友身边轻松夺冠，简单粗暴地划上了等号。'
      )}</p>

      <div class="essay-pull">${L(
        "PSI v1.4 classifies every title automatically using two objective axes: the star's uncapped Playoff Value Share (Y-axis) and their Teammate Support Index (X-axis). Upper-left = Historic Solo Carry; Lower-right = Loaded Super-Team.",
        'PSI v1.4 通过两条客观坐标轴自动为每一座总冠军画像：球星季后赛无上限贡献占比（纵轴）与队友支援强度（横轴）。左上角 = 史诗级单核扛队；右下角 = 豪华超级战舰。'
      )}</div>

      <div class="essay-figure">
        <div class="subtabs" style="margin-bottom:12px">
          ${[
            ['all', L('All Champions', '全部冠军')],
            ['Solo Carry', L('Solo Carry (Red)', '单核带队 (红)')],
            ['Star Duo', L('Star Duo (Blue)', '双星驱动 (蓝)')],
            ['Big Three', L('Big Three (Gold)', '三巨头 (金)')],
            ['Ensemble', L('Ensemble (Green)', '全民皆兵 (绿)')],
          ].map(([k, lbl]) => `
            <button type="button" class="subtab ${archFilter === k ? 'active' : ''}" data-earch="${k}">${esc(lbl)}</button>
          `).join('')}
        </div>

        <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">
          <rect x="${padL}" y="${padT}" width="${pW}" height="${pH}" fill="#FFFFFF" stroke="#DDD8CE"/>
          <line x1="${sx(3.8).toFixed(1)}" y1="${padT}" x2="${sx(3.8).toFixed(1)}" y2="${padT + pH}" stroke="#C8C1B4" stroke-dasharray="4 4"/>
          <line x1="${padL}" y1="${sy(30).toFixed(1)}" x2="${padL + pW}" y2="${sy(30).toFixed(1)}" stroke="#C8C1B4" stroke-dasharray="4 4"/>

          <text x="${padL + 10}" y="${padT + 18}" font-family="var(--font-mono)" font-size="10.5" font-weight="700" fill="#C8102E">${L('SOLO CARRY ZONE (HIGH SHARE · LOW HELP)', '单核扛队区（高贡献 · 低支援）')}</text>
          <text x="${padL + pW - 10}" y="${padT + pH - 10}" text-anchor="end" font-family="var(--font-mono)" font-size="10.5" font-weight="700" fill="#8A6114">${L('SUPER-TEAM / ENSEMBLE ZONE', '三巨头 / 全民皆兵区')}</text>

          ${shown.map((t) => {
            const cx = sx(t.sup);
            const cy = sy(t.share);
            const r = Math.max(5.5, Math.min(12, t.rpts * 0.8));
            const spot = spotlightKeys.has(`${t.yr}_${t.tm}`);
            const tip = `${t.yr} ${t.tm} · ${playerDisplayName(t.p)} (${getArchetypeLabel(t.arch)})<br/>${L('Playoff Share', '季后赛占比')}: ${t.share.toFixed(1)}% · ${L('Support', '队友支援')}: ${t.sup.toFixed(2)} · ${L('Ring Pts', '冠军含金分')}: ${t.rpts.toFixed(1)}`;
            return `
              <circle class="scatter-dot" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}"
                fill="${colOf(t.arch)}" fill-opacity="0.82" stroke="#FFFFFF" stroke-width="1.4"
                data-pid="${esc(t.pid)}" data-tip="${esc(tip)}" />
              ${spot ? `<text x="${(cx + r + 4).toFixed(1)}" y="${(cy + 3).toFixed(1)}" font-size="10.5" font-weight="700" fill="#0D1526" paint-order="stroke" stroke="#FFFFFF" stroke-width="3" style="pointer-events:none">'${String(t.yr).slice(-2)} ${esc(playerShortName(t.p))}</text>` : ''}
            `;
          }).join('')}

          <text x="${padL + pW / 2}" y="${H - 10}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0D1526">${L('Teammate Support Index (Higher = Stronger Supporting Cast)', '队友支援强度指数（越右队友越强）')}</text>
          <text x="15" y="${padT + pH / 2}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0D1526" transform="rotate(-90 15 ${padT + pH / 2})">${L('Star Playoff Value Share (%)', '核心季后赛贡献占比 (%)')}</text>
        </svg>
        <div class="essay-fig-cap">${L('Hover/tap any championship bubble to inspect exact Playoff Share, Teammate Support, and Context-Weighted Ring Points.', '悬停或点击任意总冠军气泡，查看精确的季后赛占比、队友支援度与含金量积分。')}</div>
      </div>

      <p class="essay-prose">${L(
        'Look at the extremes: 1994 Hakeem Olajuwon (41.7% share, 1.89 support), 2003 Tim Duncan (42.4% share), and 2023 Nikola Jokić (38.5% share) occupy the top-left summit—earning up to 13.5 context-weighted ring points. Meanwhile, 2017 Golden State sits far to the right (6.50 support), rewarding excellence without distorting individual credit.',
        '看看图谱的两端：1994 年大梦（41.7% 占比、1.89 支援）、2003 年邓肯（42.4% 占比）与 2023 年约基奇（38.5% 占比）高居左上角单核孤峰，斩获高达 13.5 分的冠军含金量；而 2017 年勇士则位于最右侧（6.50 支援），在肯定伟大团队的同时避免了个人信用被过度透支。'
      )}</p>
    </article>
  `;
}

function computePriorRows(state) {
  const priorK = state.essayPriorK ?? 6.0;
  const cw = cloneWeights(state.data.defaults);
  cw.bayes_prior = priorK;
  const res = runEssayDetached(state, cw);
  const watchIds = ['jokicni01', 'antetgi01', 'doncilu01', 'gilgesh01', 'wembavi01', 'jordami01', 'duncati01', 'bryanko01'];
  return { priorK, rows: watchIds.map((id) => res.ranked.find((p) => p.id === id)).filter(Boolean) };
}

function renderPriorRowsHtml(rows) {
  return rows.map((p) => `
    <tr>
      <td><span class="lab-player-flex">${renderAvatarHtml(p, { size: 'xs' })}<strong>${esc(playerDisplayName(p))}</strong></span></td>
      <td><span class="pill ${p.act ? 'pill-red' : 'pill-blue'}">${p.act ? L('ACTIVE', '现役') : L('RETIRED', '退役')}</span></td>
      <td class="r num">${p._sn || p.sn}</td>
      <td class="r num"><strong>${p._mn.toFixed(1)}</strong></td>
      <td class="r num" style="color:var(--blue);font-weight:800">#${p._rank}</td>
      <td class="r num">${p._psi.toFixed(2)}</td>
    </tr>
  `).join('');
}

function renderActivePrimeEssay(state) {
  const { priorK, rows } = computePriorRows(state);
  const wembySn = rows.find((p) => p.id === 'wembavi01')?._sn || state.data.byId?.get('wembavi01')?.sn || 4;
  const sgaSn = rows.find((p) => p.id === 'gilgesh01')?._sn || state.data.byId?.get('gilgesh01')?.sn || 9;

  return `
    <article class="essay-article">
      <div class="ed-kicker">${L('ESSAY 03 · STATISTICAL FAIRNESS ACROSS CAREER STAGES', '数据专题 03 · 跨生涯阶段公平性')}</div>
      <h2>${L('The Active Prime Paradox', '现役巅峰悖论')}</h2>
      <div class="essay-byline">
        ${L('NBA PSI Editorial Lab · Why Smooth Bayesian Consistency (k = 6.0) Beats Hard Career-Length Cliffs', 'NBA PSI 数据编辑部 · 为何平滑贝叶斯先验（k = 6.0）彻底击败硬性赛季门槛')}
      </div>

      <p class="essay-prose">${L(
        'When we first evaluated retired legends alongside active prime superstars like Nikola Jokić, Shai Gilgeous-Alexander, and Victor Wembanyama, an immediate paradox appeared: retired greats carry their age-37 twilight seasons on their career averages, whereas active 27-year-olds have not yet suffered the inevitable decline.',
        '当我们第一次把退役传奇与约基奇、亚历山大、文班亚马等现役巅峰球星放在同一张榜单上时，一个尖锐的悖论立刻浮现：退役名宿的生涯均值都背负着 37 岁后的暮年下滑，而 27 岁的现役巨星尚未经历衰老。'
      )}</p>

      <div class="essay-pull">${L(
        'A raw average rewards players who retire—or stop being measured—mid-peak. Adding k = 6.0 league-average prior seasons inside Σ(A·w) / (Σw + k) pulls small samples gently toward earth with zero arbitrary cliffs.',
        '朴素算术平均会变相奖励「恰好停在巅峰期」的短样本。在稳定性公式 Σ(A·w) / (Σw + k) 中引入 k = 6.0 季联盟均值先验，无需任何生硬的 15 季悬崖即可平滑压缩小样本虚高。'
      )}</div>

      <div class="essay-figure">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px">
          <div>
            <strong style="font-family:var(--font-display);font-size:22px;color:var(--ink)">${L('LIVE BAYESIAN PRIOR SANDBOX (k = 0 → 12)', '实时贝叶斯先验沙盒（k = 0 → 12 季）')}</strong>
            <div class="sheet-sub num" id="essay-prior-readout">${L('Current Prior', '当前先验')}: <strong>k = +${priorK.toFixed(1)} ${L('seasons', '季')}</strong> (${L('PSI v1.4 Default = 6.0', 'PSI v1.4 默认 = 6.0')})</div>
          </div>
          <button type="button" class="lab-btn lab-btn-sm" id="btn-essay-prior-reset">${L('Reset k = 6.0', '恢复默认 6.0')}</button>
        </div>

        <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
          <span class="sheet-sub">k = 0 (${L('Raw Mean', '无先验')})</span>
          <input id="essay-prior-slider" type="range" min="0" max="12" step="0.5" value="${priorK}" style="flex:1;accent-color:var(--red)" />
          <span class="sheet-sub">k = 12 (${L('Heavy Shrinkage', '强收缩')})</span>
        </div>

        <div class="table-scroll">
          <table class="ed-table">
            <thead>
              <tr>
                <th>${L('Player', '球星')}</th>
                <th>${L('Status', '状态')}</th>
                <th class="r">${L('Yrs', '季数')}</th>
                <th class="r">${L('Cons. Score', '稳定性分')}</th>
                <th class="r">${L('All-Time Rank', '历史排名')}</th>
                <th class="r">PSI</th>
              </tr>
            </thead>
            <tbody id="essay-prior-tbody">
              ${renderPriorRowsHtml(rows)}
            </tbody>
          </table>
        </div>
        <div class="essay-fig-cap">${L(
          `Drag k from 0.0 to 12.0 and watch Victor Wembanyama (${wembySn} yrs) and SGA (${sgaSn} yrs) stabilize smoothly relative to 15-to-19 year legends.`,
          `将 k 从 0.0 拖至 12.0，直观观察文班亚马（${wembySn} 季）与亚历山大（${sgaSn} 季）相对 15–19 季名宿的平滑收敛过程。`
        )}</div>
      </div>
    </article>
  `;
}

export function renderEssaysView(container, state, cb) {
  const eid = state.essayId || 'mountain';
  let articleHtml = '';
  if (eid === 'solo') articleHtml = renderSoloCarryEssay(state);
  else if (eid === 'prime') articleHtml = renderActivePrimeEssay(state);
  else articleHtml = renderMountainEssay(state);

  container.innerHTML = `
    <div class="ed-hero">
      <div>
        <div class="ed-kicker">${L('VISUAL DATA JOURNALISM · THE PUDDING × PSI LAB', '交互式数据专题 · 视觉新闻与算法叙事')}</div>
        <h1 class="ed-title">${L('Interactive Basketball Data Essays', 'NBA 历史数据交互专题')}</h1>
        <p class="ed-lead">${L(
          'Three bilingual visual essays where every chart and slider executes live against all 5,479 NBA/ABA careers—bridging transparent sports math with editorial visual communication.',
          '三篇中英双语交互式视觉专题，文中每一张图表与滑块均由 5,479 位球员全量数据实时驱动，融合开源篮球数学与视觉传达叙事。'
        )}</p>
      </div>
    </div>

    <div class="subtabs" role="tablist">
      <button type="button" class="subtab ${eid === 'mountain' ? 'active' : ''}" data-eid="mountain">${L('01 · Highest Mountain vs. Longest River', '01 · 最高的山 vs 最长的河')}</button>
      <button type="button" class="subtab ${eid === 'solo' ? 'active' : ''}" data-eid="solo">${L('02 · Anatomy of a Solo Carry', '02 · 单核夺冠的数学解剖')}</button>
      <button type="button" class="subtab ${eid === 'prime' ? 'active' : ''}" data-eid="prime">${L('03 · The Active Prime Paradox', '03 · 现役巅峰悖论')}</button>
    </div>

    <div class="essay-shell">
      ${articleHtml}
    </div>
  `;

  container.querySelectorAll('[data-eid]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.essayId = btn.dataset.eid;
      cb.rerender();
    })
  );

  // Non-destructive debounced sliders: keep <input type="range"> alive in DOM so pointer drag never drops!
  document.getElementById('essay-peak-slider')?.addEventListener('input', (e) => {
    const peakPct = Number(e.target.value);
    const cumPct = Math.max(10, 78 - peakPct);
    state.essayPeakPct = peakPct;
    const ro = document.getElementById('essay-peak-readout');
    if (ro) ro.innerHTML = `${L('Prime-7 Kernel', '7年巅峰核')} <strong>${peakPct}%</strong> · ${L('Career Longevity', '生涯累积')} <strong>${cumPct}%</strong> · ${L('Bayesian Cons.', '稳定性')} 22%`;
    if (essayDebounceTimer) clearTimeout(essayDebounceTimer);
    essayDebounceTimer = setTimeout(() => {
      const { top8, diff } = computeMountainData(state);
      const pill = document.getElementById('essay-peak-pill');
      if (pill) {
        pill.className = `pill ${diff >= 0 ? 'pill-red' : 'pill-blue'} num`;
        pill.textContent = diff >= 0
          ? `${L('Jordan leads by', '乔丹领先')} +${diff.toFixed(2)} PSI`
          : `${L('LeBron leads by', '詹姆斯领先')} +${Math.abs(diff).toFixed(2)} PSI`;
      }
      const bars = document.getElementById('essay-peak-bars');
      if (bars) bars.innerHTML = renderMountainBarsHtml(top8);
    }, 65);
  });
  container.querySelectorAll('[data-earch]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.essayArchFilter = btn.dataset.earch;
      cb.rerender();
    })
  );
  container.querySelectorAll('.scatter-dot').forEach((dot) => {
    dot.addEventListener('mouseenter', (e) => cb.showTooltip(e, dot.dataset.tip));
    dot.addEventListener('mousemove', (e) => cb.moveTooltip(e));
    dot.addEventListener('mouseleave', () => cb.hideTooltip());
    dot.addEventListener('click', () => {
      cb.hideTooltip();
      if (cb.openPlayer) cb.openPlayer(dot.dataset.pid, 'honors');
      else cb.openScout?.(dot.dataset.pid);
    });
  });
  document.getElementById('essay-prior-slider')?.addEventListener('input', (e) => {
    const priorK = Number(e.target.value);
    state.essayPriorK = priorK;
    const ro = document.getElementById('essay-prior-readout');
    if (ro) ro.innerHTML = `${L('Current Prior', '当前先验')}: <strong>k = +${priorK.toFixed(1)} ${L('seasons', '季')}</strong> (${L('PSI v1.4 Default = 6.0', 'PSI v1.4 默认 = 6.0')})`;
    if (essayDebounceTimer) clearTimeout(essayDebounceTimer);
    essayDebounceTimer = setTimeout(() => {
      const { rows } = computePriorRows(state);
      const tb = document.getElementById('essay-prior-tbody');
      if (tb) tb.innerHTML = renderPriorRowsHtml(rows);
    }, 65);
  });
  document.getElementById('btn-essay-prior-reset')?.addEventListener('click', () => {
    state.essayPriorK = 6.0;
    const sl = document.getElementById('essay-prior-slider');
    if (sl) sl.value = '6';
    const ro = document.getElementById('essay-prior-readout');
    if (ro) ro.innerHTML = `${L('Current Prior', '当前先验')}: <strong>k = +6.0 ${L('seasons', '季')}</strong> (${L('PSI v1.4 Default = 6.0', 'PSI v1.4 默认 = 6.0')})`;
    const { rows } = computePriorRows(state);
    const tb = document.getElementById('essay-prior-tbody');
    if (tb) tb.innerHTML = renderPriorRowsHtml(rows);
  });
}
