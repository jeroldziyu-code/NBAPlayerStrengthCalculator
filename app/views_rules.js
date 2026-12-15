/* Why This Ranking / Methodology & Formula Story View (PSI v1.4)
 * - Embeds the bilingual stop-motion collage explainer film (app/assets/psi_v14_explainer_bilingual.mp4)
 * - 8 click-to-seek chapters synced live via timeupdate (preserves video playback across EN/ZH toggles!)
 * - 6 structured "Why We Rank Players This Way" architectural rule cards with jump-to-timestamp links
 */

import { L, isZh } from './i18n.js';

export const RULES_CHAPTERS = [
  {
    id: 'ch0',
    start: 0.0,
    time: '00:00',
    ver: 'v0.0',
    enTitle: 'The GOAT Debate Paradox',
    zhTitle: '历史最佳之争的尺子悖论',
    enSub: '5,479 careers across 80 seasons—why every fan debate collapses into noise without open math.',
    zhSub: '5,479 段跨越 80 载的生涯：为什么没有公开公式的排名之争最终都会沦为各执一词。',
  },
  {
    id: 'ch1',
    start: 29.63,
    time: '00:30',
    ver: 'v1.0',
    enTitle: '60/40 Balance & Full-Career Truth',
    zhTitle: '60/40 平衡与完整生涯真实性',
    enSub: '60% on-court ability + 40% official honors; every season included—even MJ’s Wizards twilight.',
    zhSub: '60% 球场硬实力 + 40% 官方荣誉；每一季如实入账，绝不截断乔丹奇才末期。',
  },
  {
    id: 'ch2',
    start: 56.40,
    time: '00:56',
    ver: 'v1.1',
    enTitle: '5-Skill Orthogonality & Shrinkage',
    zhTitle: '五维正交与季后赛贝叶斯收缩',
    enSub: 'Eliminating double-counted defense (OFF ⊥ DEF), 1.15× weakness penalty & 58% shrunk playoffs.',
    zhSub: '消除综合指标暗中重复计防，引入 1.15× 短板惩罚与小样本季后赛平滑收缩。',
  },
  {
    id: 'ch3',
    start: 102.88,
    time: '01:43',
    ver: 'v1.2→1.4',
    enTitle: 'Active Prime Paradox & 7-Yr Kernel',
    zhTitle: '现役巅峰悖论与七年指数巅峰核',
    enSub: 'Replacing hard 15-yr cliffs with +6.0 Bayesian prior, 0.72<sup>k</sup> 7-yr prime &amp; 0.92<sup>k</sup> longevity.',
    zhSub: '用 +6.0 贝叶斯先验取代 15 年断崖，以 0.72<sup>k</sup> 巅峰核融合 0.92<sup>k</sup> 长青累积。',
  },
  {
    id: 'ch4',
    start: 150.23,
    time: '02:30',
    ver: 'v1.3',
    enTitle: 'Rewinding to 1947, ABA & Award Pools',
    zhTitle: '回溯 1947、ABA 与客观奖项池',
    enSub: '6 era phases (positive-only scaling) for Wilt, Russell & Dr. J—zero invented retroactive trophies.',
    zhSub: '六阶段竞争校准涵盖张伯伦、拉塞尔与 J 博士，仅作用于正赛季且绝不伪造复古奖杯。',
  },
  {
    id: 'ch5',
    start: 180.00,
    time: '03:00',
    ver: 'v1.4',
    enTitle: 'Context-Weighted Rings & Dynasties',
    zhTitle: '总冠军含金量解构与王朝连冠加成',
    enSub: 'Solo Carry (2011 Dirk) vs. Big Three vs. 2004 Pistons ensemble, plus capped repeat/3-peat bonus.',
    zhSub: '区分单核奇迹（11 诺维茨基）、三巨头与 04 活塞五虎，并叠加封顶王朝连冠加成。',
  },
  {
    id: 'ch6',
    start: 212.94,
    time: '03:33',
    ver: 'AUDIT',
    enTitle: 'Peer Review, Tanh Tail & Monte Carlo',
    zhTitle: 'AI 评审、双曲正切尾与蒙特卡洛',
    enSub: 'Outlier-proof Top-5 anchor + smooth tanh ceiling, stress-tested across 300 ±20% weight runs.',
    zhSub: '前五均值锚点 + tanh 平滑尾杜绝极端值挤压，经 300 次 ±20% 权重扰动验证稳健性。',
  },
  {
    id: 'ch7',
    start: 242.06,
    time: '04:02',
    ver: 'LIVE',
    enTitle: 'Live 2H Sync, Weight Lab & 8-Man Sim',
    zhTitle: '实况同步、权重实验室与八人模拟',
    enSub: 'Auto-synced every 2 hours with NBA.com, live customizable sliders & cross-era 8-man simulation.',
    zhSub: '每两小时同步 NBA 官网赛果，自由拖动权重并在八人跨时代实验室验证「如果联手」。',
  },
];

const CORE_PILLARS = [
  {
    num: '01',
    ver: 'v1.0',
    accent: 'blue',
    jumpSec: 29.63,
    enTitle: '60/40 Balance & Full-Career Truth',
    zhTitle: '60/40 硬平衡与完整生涯真实性',
    formulaEn: 'PSI = 0.60 · A<sub>idx</sub> + 0.40 · H<sub>idx</sub> &nbsp;|&nbsp; ∀t ∈ {1…N}',
    formulaZh: 'PSI = 0.60 · A<sub>idx</sub> + 0.40 · H<sub>idx</sub> &nbsp;|&nbsp; ∀t ∈ {1…N}',
    enDesc: 'On-court basketball ability (60%) and official NBA.com honors (40%) are normalized independently to 0–100 before blending. Every season enters the math—never cropping peaks or hiding Michael Jordan’s Washington twilight.',
    zhDesc: '纯球场硬实力（60%）与官网荣誉（40%）先各自独立映射至百分制再融合。每一季如实代入方程——绝不截头去尾，哪怕乔丹奇才末期两年也完整计入。',
  },
  {
    num: '02',
    ver: 'v1.1',
    accent: 'red',
    jumpSec: 70.36,
    enTitle: '5 Orthogonal Skills & Shrunk Playoffs',
    zhTitle: '五维严格正交与季后赛收缩',
    formulaEn: 'OFF ⊥ DEF (28 / 26 / 21 / 14 / 11%) · 1.15× Penalty · 58% PO',
    formulaZh: '攻 ⊥ 防正交 (28 / 26 / 21 / 14 / 11%) · 1.15× 短板惩罚 · 58% 季后赛',
    enDesc: 'Separates Offense from Defense so holistic box metrics never double-count defense. Every dimension is unit-variance standardized (σ = 1) with a 1.15× negative-flaw multiplier, while 58%-weighted playoffs use Bayesian shrinkage against tiny hot streaks.',
    zhDesc: '将能力正交拆分为得分、防守、进攻影响、组织、篮板五个单位方差维度，杜绝重复计防；负向短板施加 1.15× 惩罚，58% 权重的季后赛引入贝叶斯收缩平滑小样本爆发。',
  },
  {
    num: '03',
    ver: 'v1.2 → v1.4',
    accent: 'teal',
    jumpSec: 125.00,
    enTitle: 'Bayesian Prior, 7-Yr Prime & Longevity',
    zhTitle: '贝叶斯稳定先验、七年巅峰与长青',
    formulaEn: 'A<sub>career</sub> = 0.40·Prime<sub>7</sub>(0.72<sup>k</sup>) + 0.38·Cum(0.92<sup>k</sup>) + 0.22·Cons<sub>Bayes</sub>(+6)',
    formulaZh: 'A<sub>career</sub> = 0.40·巅峰<sub>7</sub>(0.72<sup>k</sup>) + 0.38·累积(0.92<sup>k</sup>) + 0.22·稳定<sub>贝叶斯</sub>(+6)',
    enDesc: 'Solves the Active Prime Paradox (Jokić & SGA having no aging dip yet) without an artificial 15-year cliff by adding 6 neutral phantom seasons to the denominator, and blends an exponential 7-year peak kernel with slow-decay longevity.',
    zhDesc: '在分母平滑加入 6 个中性虚拟赛季，彻底消除现役巅峰虚高且无 15 年硬断崖；并将 0.72<sup>k</sup> 七年指数巅峰核与 0.92<sup>k</sup> 长青累积融合，让短爆发与二十年铁人公平对话。',
  },
  {
    num: '04',
    ver: 'v1.3',
    accent: 'gold',
    jumpSec: 161.29,
    enTitle: '1947–2027 Era & Award-Pool Calibration',
    zhTitle: '1947–2027 六阶段时代与奖项池校准',
    formulaEn: 'k<sub>era</sub> ∈ [0.68, 1.00] (A ≥ 0 only) · AvailComp = (210.9 / Pool)<sup>0.5</sup>',
    formulaZh: 'k<sub>era</sub> ∈ [0.68, 1.00]（仅正向赛季）· 奖项池校准 = (210.9 / Pool)<sup>0.5</sup>',
    enDesc: 'Integrates Wilt Chamberlain, Bill Russell, and Julius Erving’s ABA years through 6 competition-calibrated phases applied strictly to positive seasons (poor early seasons are never softened), plus objective annual award-pool scaling with zero invented trophies.',
    zhDesc: '通过六阶段竞争校准将张伯伦、拉塞尔与 ABA 时期纳入统一标尺——系数仅作用于正向赛季绝不美化早期低谷；按逐季真实奖项池客观校准，绝不伪造复古奖杯。',
  },
  {
    num: '05',
    ver: 'v1.4',
    accent: 'red',
    jumpSec: 193.56,
    enTitle: 'Context-Weighted Rings & Dynasty Bonus',
    zhTitle: '总冠军含金量解构与王朝连冠加成',
    formulaEn: 'rw<sub>i</sub> = clamp((0.08 + 0.92(s<sub>i</sub>/0.28)<sup>1.15</sup>)·M<sub>sup</sub>, 0.08, 1.35) · M<sub>dyn</sub>',
    formulaZh: 'rw<sub>i</sub> = clamp((0.08 + 0.92(s<sub>i</sub>/0.28)<sup>1.15</sup>)·M<sub>sup</sub>, 0.08, 1.35) · M<sub>dyn</sub>',
    enDesc: 'Decomposes every title roster using uncapped playoff carry share and top-three teammate support—distinguishing 2011 Dirk’s Solo Carry (1.35×) from Big Threes (0.88×) and 2004 Detroit’s Ensemble (0.78×)—plus a capped +15% repeat / +30% 3-peat dynasty multiplier.',
    zhDesc: '结合季后赛贡献占比与前三队友支援系数，自动归类单核（11 诺维茨基 1.35×）、双星、三巨头（0.88×）与全民皆兵（04 活塞 0.78×），并叠加封顶 +15%/+30% 王朝连冠加成。',
  },
  {
    num: '06',
    ver: 'AUDIT',
    accent: 'blue',
    jumpSec: 219.60,
    enTitle: 'Outlier-Proof Tanh Tail & Monte Carlo',
    zhTitle: '双曲正切抗极值与 300 次蒙特卡洛',
    formulaEn: 'S<sub>robust</sub>: 90·(v/A<sub>top5</sub>) → 90 + 10·tanh((v − A<sub>top5</sub>) / (0.35·A<sub>top5</sub>))',
    formulaZh: 'S<sub>robust</sub>: 90·(v/A<sub>top5</sub>) → 90 + 10·tanh((v − A<sub>top5</sub>) / (0.35·A<sub>top5</sub>))',
    enDesc: 'Replaces linear max scaling so no single historical statistical outlier crushes the entire field. Verified by 300 Monte Carlo runs perturbing every parameter by ±20%, producing transparent 90% rank confidence intervals.',
    zhDesc: '以前五均值锚点 + 双曲正切平滑尾取代线性最大值缩放，防止极端数据挤压全历史；并对全部参数施加 ±20% 扰动执行 300 次蒙特卡洛审计，给出透明 90% 置信区间。',
  },
];

let rulesState = {
  mounted: false,
  activeIdx: 0,
  rate: 1,
};

function getChapterIndexForTime(sec) {
  let idx = 0;
  for (let i = 0; i < RULES_CHAPTERS.length; i++) {
    if (sec >= RULES_CHAPTERS[i].start - 0.15) idx = i;
  }
  return idx;
}

function updateActiveChapterHighlight(container, idx) {
  rulesState.activeIdx = idx;
  const ch = RULES_CHAPTERS[idx] || RULES_CHAPTERS[0];
  container.querySelectorAll('.rules-ch-btn').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
  });
  const nowEl = container.querySelector('#rules-now-playing');
  if (nowEl) {
    nowEl.textContent = `${ch.time} · ${ch.ver} — ${L(ch.enTitle, ch.zhTitle)}`;
  }
}

export function pauseRulesVideo() {
  const vid = document.getElementById('rules-explainer-video');
  if (vid && !vid.paused) {
    try {
      vid.pause();
    } catch {
      // ignore playback pause errors
    }
  }
}

function renderDynamicCopy(container, onNavigate) {
  const headerSlot = container.querySelector('#rules-header-slot');
  if (headerSlot) {
    headerSlot.innerHTML = `
      <div class="rules-kicker">
        <span class="rules-kicker-bar"></span>
        <span>${L('PSI v1.4 · OPEN METHODOLOGY & DESIGN STORY', 'PSI v1.4 · 公开排名理念与算法演进纪录短片')}</span>
      </div>
      <h2 class="rules-headline">${L('Why We Rank NBA Players This Way', '我们为何这样给 NBA 历史球星排名')}</h2>
      <p class="rules-lead">${L(
        'Watch the 4-minute stop-motion documentary breaking down every formula iteration from v1.0 to v1.4—or jump directly to any chapter or rule below and test every weight live.',
        '观看 4 分 30 秒中英双语定格动画纪录片，完整拆解从 v1.0 到 v1.4 发现漏洞并重构公式的全过程；也可点击下方/侧边章节或规则卡片随时跳转。'
      )}</p>
    `;
  }

  const vid = container.querySelector('#rules-explainer-video');
  if (vid && vid.paused && vid.currentTime === 0) {
    vid.poster = isZh() ? 'assets/psi_v14_explainer_poster.jpg' : 'assets/psi_v14_explainer_poster_en.svg';
  }
  const fb = container.querySelector('#rules-vid-fallback');
  if (fb) fb.textContent = L('Your browser does not support HTML5 MP4 video playback.', '当前浏览器暂不支持 HTML5 MP4 视频播放。');

  const chHead = container.querySelector('#rules-ch-head');
  if (chHead) {
    chHead.innerHTML = `
      <span>${L('VIDEO CHAPTERS (8 ACTS)', '视频章节导览（共 8 幕）')}</span>
      <span class="num" style="color:var(--text-subtle);font-size:11px">04:30 · ${L('EN Audio + EN/ZH Subtitles', '英文旁白 · 中英双语字幕')}</span>
    `;
  }

  const chList = container.querySelector('#rules-ch-list');
  if (chList) {
    chList.innerHTML = RULES_CHAPTERS.map((ch, i) => `
      <button type="button" class="rules-ch-btn ${i === rulesState.activeIdx ? 'active' : ''}" data-ch-idx="${i}">
        <div class="rules-ch-top">
          <span class="rules-ch-time num">${ch.time}</span>
          <span class="rules-ch-ver">${ch.ver}</span>
          <span class="rules-ch-title">${L(ch.enTitle, ch.zhTitle)}</span>
        </div>
        <div class="rules-ch-sub">${L(ch.enSub, ch.zhSub)}</div>
      </button>
    `).join('');
  }

  const footerActions = container.querySelector('#rules-video-actions');
  if (footerActions) {
    footerActions.innerHTML = `
      <div class="rules-speed-group" role="group" aria-label="Playback speed">
        ${[1, 1.25, 1.5].map((r) => `
          <button type="button" class="btn btn-sm rules-rate-btn ${rulesState.rate === r ? 'btn-primary' : ''}" data-rate="${r}">${r}×</button>
        `).join('')}
      </div>
      <button type="button" class="btn btn-sm" id="rules-go-lab">${L('Tweak Formula in Weight Lab →', '前往权重实验室亲手调参 →')}</button>
    `;
  }

  const pillarsHead = container.querySelector('#rules-pillars-head');
  if (pillarsHead) {
    pillarsHead.innerHTML = `
      <div>
        <h3>${L('The 6 Core Scoring Rules (v1.0 → v1.4)', '六大核心计分规则与演进逻辑（v1.0 → v1.4）')}</h3>
        <span class="brand-meta">${L('Click any timestamp pill to watch that exact equation explained in the film.', '点击任意卡片右上角的时间标签，即可直接跳转观看该公式的动画拆解。')}</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-sm btn-primary" id="rules-cta-lab">${L('Open Weight Lab', '打开权重实验室')}</button>
        <button type="button" class="btn btn-sm" id="rules-cta-lb">${L('Back to All-Time Leaderboard', '返回历史总榜')}</button>
      </div>
    `;
  }

  const pillarsGrid = container.querySelector('#rules-pillars-grid');
  if (pillarsGrid) {
    pillarsGrid.innerHTML = CORE_PILLARS.map((p) => {
      const chIdx = getChapterIndexForTime(p.jumpSec);
      const mm = String(Math.floor(p.jumpSec / 60)).padStart(2, '0');
      const ss = String(Math.floor(p.jumpSec % 60)).padStart(2, '0');
      return `
        <article class="rules-pillar-card accent-${p.accent}">
          <div class="rules-pillar-top">
            <div style="display:flex;align-items:center;gap:8px">
              <span class="rules-pillar-num num">${p.num}</span>
              <span class="rules-pillar-ver">${p.ver}</span>
            </div>
            <button type="button" class="rules-jump-pill" data-jump-sec="${p.jumpSec}" data-jump-ch="${chIdx}">
              ▶ ${mm}:${ss} ${L('Watch', '看讲解')}
            </button>
          </div>
          <h4>${L(p.enTitle, p.zhTitle)}</h4>
          <div class="rules-formula-strip num">${L(p.formulaEn, p.formulaZh)}</div>
          <p>${L(p.enDesc, p.zhDesc)}</p>
        </article>
      `;
    }).join('');
  }

  const vidFb = container.querySelector('#rules-vid-fallback');
  if (vidFb) {
    vidFb.textContent = L('Your browser does not support HTML5 MP4 video playback.', '当前浏览器暂不支持 HTML5 MP4 视频播放。');
  }

  updateActiveChapterHighlight(container, rulesState.activeIdx);

  // Wire dynamic buttons
  const seekAndPlay = (sec, chIdx) => {
    const vid = container.querySelector('#rules-explainer-video');
    if (!vid) return;
    const go = () => {
      try {
        vid.currentTime = sec;
        vid.play().catch(() => {});
      } catch {
        // ignore seek errors before metadata
      }
      updateActiveChapterHighlight(container, chIdx);
    };
    if (vid.readyState >= 1) {
      go();
    } else {
      vid.addEventListener('loadedmetadata', go, { once: true });
      vid.load();
    }
    if (window.innerWidth <= 960) {
      vid.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  container.querySelectorAll('.rules-ch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.chIdx || 0);
      seekAndPlay(RULES_CHAPTERS[idx].start, idx);
    });
  });

  container.querySelectorAll('.rules-jump-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sec = Number(btn.dataset.jumpSec || 0);
      const idx = Number(btn.dataset.jumpCh || 0);
      seekAndPlay(sec, idx);
      const vid = container.querySelector('#rules-explainer-video');
      if (vid) vid.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  container.querySelectorAll('.rules-rate-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = Number(btn.dataset.rate || 1);
      rulesState.rate = r;
      const vid = container.querySelector('#rules-explainer-video');
      if (vid) vid.playbackRate = r;
      container.querySelectorAll('.rules-rate-btn').forEach((b) => {
        b.classList.toggle('btn-primary', Number(b.dataset.rate) === r);
      });
    });
  });

  const goLab = container.querySelector('#rules-go-lab');
  if (goLab) goLab.addEventListener('click', () => onNavigate('weightlab'));
  const ctaLab = container.querySelector('#rules-cta-lab');
  if (ctaLab) ctaLab.addEventListener('click', () => onNavigate('weightlab'));
  const ctaLb = container.querySelector('#rules-cta-lb');
  if (ctaLb) ctaLb.addEventListener('click', () => onNavigate('leaderboard'));
}

export function renderRulesView(container, { onNavigate }) {
  if (!container) return;

  // Mount the <video> shell ONCE so switching EN <-> 中文 never interrupts video playback!
  if (!rulesState.mounted || !container.querySelector('#rules-explainer-video')) {
    container.innerHTML = `
      <div class="rules-hero" id="rules-header-slot"></div>

      <div class="rules-cinema-grid">
        <div class="rules-video-col">
          <div class="rules-video-frame">
            <video
              id="rules-explainer-video"
              class="rules-video-el"
              controls
              playsinline
              webkit-playsinline="true"
              x5-video-player-type="h5"
              x5-playsinline="true"
              preload="none"
              poster="assets/psi_v14_explainer_poster.jpg"
            >
              <source src="assets/psi_v14_explainer_bilingual.mp4" type="video/mp4" />
              <source src="https://cdn.jsdelivr.net/gh/jeroldziyu-code/NBAPlayerStrengthCalculator@main/app/assets/psi_v14_explainer_bilingual.mp4" type="video/mp4" />
              <span id="rules-vid-fallback">${L('Your browser does not support HTML5 MP4 video playback.', '当前浏览器暂不支持 HTML5 MP4 视频播放。')}</span>
            </video>
          </div>
          <div class="rules-video-bar">
            <div class="rules-now-wrap">
              <span class="rules-now-dot"></span>
              <span id="rules-now-playing" class="num">00:00 · v0.0</span>
            </div>
            <div id="rules-video-actions" class="rules-video-actions"></div>
          </div>
        </div>

        <aside class="rules-chapters-panel">
          <div class="rules-ch-head" id="rules-ch-head"></div>
          <div class="rules-ch-list" id="rules-ch-list"></div>
        </aside>
      </div>

      <section class="rules-pillars-section">
        <div class="rules-pillars-head" id="rules-pillars-head"></div>
        <div class="rules-pillars-grid" id="rules-pillars-grid"></div>
      </section>
    `;

    const vid = container.querySelector('#rules-explainer-video');
    if (vid) {
      vid.addEventListener('timeupdate', () => {
        const idx = getChapterIndexForTime(vid.currentTime || 0);
        if (idx !== rulesState.activeIdx) {
          updateActiveChapterHighlight(container, idx);
        }
      });
    }
    rulesState.mounted = true;
  }

  renderDynamicCopy(container, onNavigate);
}
