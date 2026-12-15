/* Bilingual Internationalization (EN / 简体中文) Module for NBA PSI v1.4 Calculator
 * - Idiomatic NBA Chinese basketball terminology
 * - Full 30-franchise Chinese names + 140+ iconic NBA/ABA legend & star names
 * - Bilingual search helper (matches English, Chinese & team codes in either mode)
 */

const LANG_KEY = 'nba_psi_lang';

let currentLang = (() => {
  try {
    if (typeof window !== 'undefined') {
      const qsLang = new URLSearchParams(window.location.search).get('lang');
      if (qsLang === 'zh' || qsLang === 'en') return qsLang;
    }
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
    if (typeof navigator !== 'undefined' && /^zh\b/i.test(navigator.language || '')) {
      return 'zh';
    }
    return 'en';
  } catch {
    return 'en';
  }
})();

export function getLang() {
  return currentLang;
}

export function isZh() {
  return currentLang === 'zh';
}

export function setLang(lang) {
  currentLang = lang === 'zh' ? 'zh' : 'en';
  try {
    localStorage.setItem(LANG_KEY, currentLang);
  } catch {
    // ignore storage errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
  }
  return currentLang;
}

/** Ergonomic inline bilingual selector */
export function L(en, zh) {
  return currentLang === 'zh' ? zh : en;
}

/* ===================================================
   STATIC DOM DICTIONARY (data-i18n / placeholder / title)
   =================================================== */
export const I18N_TEXT = {
  en: {
    page_title: 'NBA Player Strength Calculator (PSI v1.4 · Live All-Time, Franchises & 5v5)',
    app_title: 'NBA Player Strength Calculator',
    scope_alltime: 'All-Time (1947–2027)',
    scope_postmerger: 'Post-Merger (1976+)',
    nav_rankings: 'Rankings',
    nav_leaderboard: 'Leaderboard',
    nav_compare: 'Compare',
    nav_franchises: 'Franchises & Drafts',
    nav_sim5v5: 'Sim Lab',
    nav_formula: 'Formula Lab',
    nav_weightlab: 'Weight Lab',
    nav_whatif: 'What-If Sandbox',
    nav_rules: 'Why PSI',
    sub_leaderboard: 'Leaderboard',
    sub_franchises: 'Franchises',
    sub_drafts: 'Draft Classes',
    sub_decades: 'All-Decade',
    mnav_rank: 'Rank',
    mnav_h2h: 'H2H',
    mnav_sim: 'Sim',
    mnav_lab: 'Lab',
    mnav_rules: 'Rules',
    lab_ptab_top15: 'Top 15',
    lab_ptab_watch: 'Watchlist',
    lab_ptab_movers: 'Movers',
    lab_ptab_mc: 'MC Audit',
    live_prov: 'PROVISIONAL',
    live_prov_title: 'In-progress 2026–27 stats are pro-rated and provisional until playoffs conclude',
    btn_movers: 'Movers',
    btn_movers_title: 'View biggest overnight & season-to-date PSI risers and fallers',
    btn_scoreboard: 'Scoreboard',
    btn_scoreboard_title: 'Show recently finalized and in-progress NBA games',
    btn_sync: 'Sync Now',
    btn_sync_title: 'Fetch latest completed games from official NBA stats feed and rebuild rankings',
    loading_text: 'Loading full All-Time & Live 2026–27 NBA/ABA dataset…',
    time_slider_label: 'Historical Time-Slider',
    time_live_2027: 'Live 2027',
    search_placeholder: 'Search player name or team (e.g. Jordan, Jokić, LAL)…',
    era_all: 'All Eras in Scope',
    era_pre76: 'Pre-Merger Retired (1947–76)',
    era_aba: 'ABA Crossover Players',
    era_1980s: '1977–1989 Prime',
    era_1990s: '1990–1999 Prime',
    era_2000s: '2000–2009 Prime',
    era_2010s: '2010–2019 Prime',
    era_2020s: '2020–2027 Prime',
    pos_all: 'All Positions',
    pos_g: 'Guards (PG/SG)',
    pos_f: 'Forwards (SF/PF)',
    pos_c: 'Centers (C)',
    status_all: 'Active & Retired',
    status_active: 'Active (2025–27)',
    status_retired: 'Retired',
    min_1: 'Min 1 Season',
    min_4: 'Min 4 Seasons',
    min_8: 'Min 8 Seasons',
    min_12: 'Min 12 Seasons',
    btn_export_csv: 'Export CSV',
    rank_by: 'Rank By:',
    pillar_overall: 'Overall PSI',
    pillar_ability: 'On-Court Ability',
    pillar_prime: '7-Yr Prime Kernel',
    pillar_longevity: 'Career Longevity',
    pillar_consistency: 'Bayesian Consistency',
    pillar_honors: 'Earned Honors',
    pillar_poelev: 'Playoff Risers',
    summary_hint: 'Click any row for 5-Skill Radar, Context Rings & Honors Dossier. <strong>Prime-7</strong> = 7-Yr Exponential Prime Kernel · <strong>PO Elev.</strong> = OLS Playoff Residual (min 500 PO min).',
    th_rank: 'Rank',
    th_player: 'Player',
    th_career: 'Career',
    th_psi: 'PSI',
    th_prime7: 'Prime-7',
    th_longev: 'Longev.',
    th_bayes: 'Bayes Cons.',
    th_poelev: 'PO Elev.',
    th_rings: 'Rings',
    th_fmvp: 'FMVP',
    th_mvp: 'MVP',
    th_slash: 'PPG / RPG / APG',
    th_action: 'Action',
    btn_prev: 'Previous',
    btn_next: 'Next',
    cmp_player_a: 'Player A (Blue)',
    cmp_player_b: 'Player B (Red)',
    cmp_placeholder_a: 'Search Player A…',
    cmp_placeholder_b: 'Search Player B…',
    fr_tab_rushmore: 'Franchise Mt. Rushmore (30 Teams)',
    fr_tab_drafts: 'Greatest NBA Draft Classes (1947–2026)',
    fr_tab_decades: 'All-Decade Starting 5s',
    sim_cap_label: 'PSI Salary Cap:',
    sim_cap_0: 'Unlimited (Dream Matchup)',
    sim_cap_200: '200 PSI Cap (Tight Budget)',
    sim_cap_250: '250 PSI Cap (Standard Draft)',
    sim_cap_300: '300 PSI Cap (Super-Teams)',
    sim_cap_350: '350 PSI Cap (All-Time Heavy)',
    btn_sim_autodraft: 'Auto-Draft Both Under Cap',
    btn_sim_swap: 'Swap Sides',
    btn_sim_series: 'Simulate 7-Game Series',
    btn_sim_mc: 'Run 1,000-Series Monte Carlo',
    prof_placeholder: 'Name current formula…',
    btn_prof_save: 'Save Profile',
    btn_prof_share: 'Copy Share Link',
    btn_prof_export: 'Export JSON',
    btn_prof_import: 'Import JSON',
    lab_top15_title: 'Live Top 15 Preview',
    btn_reset_v14: 'Reset to PSI v1.4',
    lab_movers_title: 'Biggest Top-100 Movers',
    lab_movers_sub: 'vs. Default PSI v1.4',
    lab_mc_title: 'Monte Carlo Rank-Interval Audit',
    btn_run_mc: 'Run 300-Trial Audit',
    wi_clone_placeholder: 'Clone any real player into sandbox…',
    wi_btn_mj: 'Test: MJ Without Wizards',
    wi_btn_wemby: 'Test: Wemby +5 Prime Yrs',
    wi_btn_jokic: 'Test: Jokić +2 Titles',
    // NBA-Logo Redesign & UX Upgrades
    btn_filters: 'Filters',
    lbl_era: 'Era',
    lbl_pos: 'Position',
    lbl_status: 'Status',
    lbl_min_seasons: 'Minimum Seasons',
    btn_time_travel: 'Time-Travel',
    btn_density_compact: 'Compact',
    btn_density_full: 'All Columns',
    btn_quick_jump: 'Quick Jump',
    podium_title: 'All-Time Strength Leaders',
    podium_sub: 'Top 3 in current view · Click any card for Dossier',
    dock_empty_b: 'Pin a 2nd player to compare…',
    dock_compare_now: 'Compare Now →',
    dock_clear: 'Clear',
    cmd_placeholder: 'Jump to any of 5,479 NBA/ABA players (EN / 中文 / Team)…',
    cmd_hint: '↑↓ Navigate · Enter Open Dossier · Shift+Enter Pin to Compare · Esc Close',
    dos_tab_overview: 'Overview & Radar',
    dos_tab_honors: 'Honors Ledger',
    dos_tab_seasons: 'Season Log',
    lab_tab_core: '1. Core & Scale',
    lab_tab_skills: '2. 5-Skill Radar',
    lab_tab_career: '3. Prime & Career',
    lab_tab_eras: '4. Eras & Honors',
    lab_watchlist_title: 'Pinned Watchlist Tracker',
    lab_watchlist_ph: '+ Pin player to watch…',
    court_title: '8-Man Full-Court & Bench Rotation',
    sim_tab_matchup: '8v8 Matchup',
    sim_tab_duo: 'Duo Synergy Lab',
    sim_tab_bracket: 'Playoff Bracket',
    sim_tab_season: '82-Game Season',
    sim_ruleset_label: 'Era Ruleset:',
    rule_neutral: 'Era-Neutral Standard',
    rule_90s: '1990s Physical Hand-Check',
    rule_2020s: '2020s Pace & Space',
    wi_btn_blank: 'Blank Hypothetical',
    app_title_short: 'NBA PSI',
    aria_quick_search: 'Quick player search',
    aria_switch_lang: 'Switch language',
  },
  zh: {
    page_title: 'NBA 球员实力计算器 (PSI v1.4 · 历史全时代、队史与 8 人模拟)',
    app_title: 'NBA 球员实力计算器',
    scope_alltime: '历史全时代 (1947–2027)',
    scope_postmerger: '合并后现代 (1976+)',
    nav_rankings: '历史总榜',
    nav_leaderboard: '历史总榜',
    nav_compare: '球星对比',
    nav_franchises: '队史与选秀',
    nav_sim5v5: '模拟实验',
    nav_formula: '公式实验',
    nav_weightlab: '权重实验室',
    nav_whatif: '假设推演',
    nav_rules: '排名规则',
    sub_leaderboard: '总榜排行',
    sub_franchises: '队史总统山',
    sub_drafts: '选秀大年',
    sub_decades: '年代一阵',
    mnav_rank: '榜单',
    mnav_h2h: '对比',
    mnav_sim: '模拟',
    mnav_lab: '公式',
    mnav_rules: '规则',
    lab_ptab_top15: '前 15 榜',
    lab_ptab_watch: '关注列表',
    lab_ptab_movers: '涨跌榜',
    lab_ptab_mc: '蒙特卡洛',
    live_prov: '试运行',
    live_prov_title: '2026–27 赛季进行中的数据按赛程比例折算，在季后赛结束前为临时数据',
    btn_movers: '涨跌榜',
    btn_movers_title: '查看最新比赛日及本赛季迄今 PSI 排名涨跌幅度最大的球员',
    btn_scoreboard: '实时赛果',
    btn_scoreboard_title: '查看近期已完赛与进行中的 NBA 比赛',
    btn_sync: '立即同步',
    btn_sync_title: '从 NBA 官方数据源拉取最新赛果并实时重算历史排名',
    loading_text: '正在加载 1947–2027 全历史 NBA/ABA 及实时赛季数据…',
    time_slider_label: '历史时间轴',
    time_live_2027: '实时 2027',
    search_placeholder: '搜索球星名或球队（如 乔丹、LAL）…',
    era_all: '范围内全部时代',
    era_pre76: '合并前退役名宿 (1947–76)',
    era_aba: 'ABA 跨联盟球员',
    era_1980s: '1977–1989 巅峰期',
    era_1990s: '1990–1999 巅峰期',
    era_2000s: '2000–2009 巅峰期',
    era_2010s: '2010–2019 巅峰期',
    era_2020s: '2020–2027 巅峰期',
    pos_all: '全部位置',
    pos_g: '后卫 (PG/SG)',
    pos_f: '前锋 (SF/PF)',
    pos_c: '中锋 (C)',
    status_all: '现役与退役',
    status_active: '现役球员 (2025–27)',
    status_retired: '退役球员',
    min_1: '至少 1 赛季',
    min_4: '至少 4 赛季',
    min_8: '至少 8 赛季',
    min_12: '至少 12 赛季',
    btn_export_csv: '导出 CSV',
    rank_by: '快速榜单:',
    pillar_overall: '综合 PSI',
    pillar_ability: '球场硬实力',
    pillar_prime: '7年巅峰核',
    pillar_longevity: '生涯累积',
    pillar_consistency: '贝叶斯稳定',
    pillar_honors: '官方荣誉',
    pillar_poelev: '季后赛硬汉',
    summary_hint: '点击任意球员行查看五维能力雷达、总冠军含金量与完整荣誉档案。<strong>7年巅峰</strong> = 指数衰减巅峰核 · <strong>季后跃升</strong> = 季后赛 OLS 残差表现（满 500 分钟）。',
    th_rank: '排名',
    th_player: '球员',
    th_career: '生涯',
    th_psi: 'PSI',
    th_prime7: '7年巅峰',
    th_longev: '生涯累积',
    th_bayes: '贝叶斯稳定',
    th_poelev: '季后跃升',
    th_rings: '冠军',
    th_fmvp: 'FMVP',
    th_mvp: 'MVP',
    th_slash: '得分 / 篮板 / 助攻',
    th_action: '操作',
    btn_prev: '上一页',
    btn_next: '下一页',
    cmp_player_a: '球员 A（蓝色）',
    cmp_player_b: '球员 B（红色）',
    cmp_placeholder_a: '搜索球员 A（支持中英文）…',
    cmp_placeholder_b: '搜索球员 B（支持中英文）…',
    fr_tab_rushmore: '30 支球队队史总统山',
    fr_tab_drafts: '历史最强选秀大年 (1947–2026)',
    fr_tab_decades: '各年代最佳阵容一阵',
    sim_cap_label: 'PSI 工资帽:',
    sim_cap_0: '无上限（梦幻对决）',
    sim_cap_200: '200 PSI 工资帽（极限预算）',
    sim_cap_250: '250 PSI 工资帽（标准选秀）',
    sim_cap_300: '300 PSI 工资帽（超级战舰）',
    sim_cap_350: '350 PSI 工资帽（历史豪阵）',
    btn_sim_autodraft: '双队帽下自动选秀',
    btn_sim_swap: '互换主客队',
    btn_sim_series: '模拟 7 场季后赛系列赛',
    btn_sim_mc: '运行 1,000 轮蒙特卡洛模拟',
    prof_placeholder: '为当前自定义公式命名…',
    btn_prof_save: '保存配置',
    btn_prof_share: '复制分享链接',
    btn_prof_export: '导出 JSON',
    btn_prof_import: '导入 JSON',
    lab_top15_title: '实时前 15 排名预览',
    btn_reset_v14: '恢复 PSI v1.4 默认',
    lab_movers_title: '历史前 100 排名变动最大',
    lab_movers_sub: '对比 PSI v1.4 默认基准',
    lab_mc_title: '蒙特卡洛排名置信区间审计',
    btn_run_mc: '运行 300 次扰动审计',
    wi_clone_placeholder: '克隆任意真实球员进入沙盒…',
    wi_btn_mj: '测试：乔丹去掉奇才两年',
    wi_btn_wemby: '推演：文班亚马 +5 巅峰年',
    wi_btn_jokic: '推演：约基奇再拿 2 冠',
    // NBA-Logo Redesign & UX Upgrades
    btn_filters: '筛选',
    lbl_era: '时代范围',
    lbl_pos: '场上位置',
    lbl_status: '现役 / 退役',
    lbl_min_seasons: '最低效力赛季',
    btn_time_travel: '时间轴',
    btn_density_compact: '精简视图',
    btn_density_full: '展开全列',
    btn_quick_jump: '快速搜索',
    podium_title: '当前榜单前三领衔',
    podium_sub: '点击任意球星卡片查看完整深度档案',
    dock_empty_b: '再固定 1 位球员即可对比…',
    dock_compare_now: '立即对比 →',
    dock_clear: '清空',
    cmd_placeholder: '全局直达 5,479 位 NBA/ABA 球员（支持中文 / 英文 / 队名）…',
    cmd_hint: '↑↓ 切换 · Enter 打开档案 · Shift+Enter 加入对比栏 · Esc 关闭',
    dos_tab_overview: '总览与五维雷达',
    dos_tab_honors: '官方荣誉账本',
    dos_tab_seasons: '逐赛季明细',
    lab_tab_core: '1. 顶层与标尺',
    lab_tab_skills: '2. 五维能力权重',
    lab_tab_career: '3. 巅峰与生涯曲线',
    lab_tab_eras: '4. 时代与荣誉权重',
    lab_watchlist_title: '重点球星变动追踪',
    lab_watchlist_ph: '+ 添加关注球星…',
    court_title: '全场 8 人首发与替补站位图',
    sim_tab_matchup: '8v8 对决',
    sim_tab_duo: '双核化学实验室',
    sim_tab_bracket: '季后赛对阵图',
    sim_tab_season: '82场常规赛',
    sim_ruleset_label: '时代规则:',
    rule_neutral: '跨时代均衡规则',
    rule_90s: '90年代对抗与禁区规则',
    rule_2020s: '2020s 空间与提速规则',
    wi_btn_blank: '空白自定义球星',
    app_title_short: 'NBA 实力榜',
    aria_quick_search: '快速搜索球星',
    aria_switch_lang: '切换语言',
  },
};

export function t(key) {
  return (I18N_TEXT[currentLang] && I18N_TEXT[currentLang][key]) || I18N_TEXT.en[key] || key;
}

export function applyStaticI18n() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
  document.title = t('page_title');
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const k = el.dataset.i18n;
    if (el.dataset.i18nHtml === '1') el.innerHTML = t(k);
    else el.textContent = t(k);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  });
  document.querySelectorAll('.lang-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.lang === currentLang);
  });
  const langToggle = document.getElementById('btn-lang-toggle');
  if (langToggle) {
    langToggle.textContent = currentLang === 'zh' ? 'EN' : '中文';
    langToggle.title = currentLang === 'zh' ? 'Switch to English' : '切换为简体中文';
  }
}

/* ===================================================
   DOMAIN TRANSLATIONS (DIMENSIONS, ARCHETYPES, HONORS, PRESETS, TEAMS, PLAYERS)
   =================================================== */
export function getDimLabels() {
  return currentLang === 'zh'
    ? ['得分与创造', '防守压制', '组织传球', '进攻影响力', '篮板控制']
    : ['Scoring & Creation', 'Defense', 'Playmaking', 'Off. Impact', 'Rebounding'];
}

export function getPhaseShort(ph) {
  const en = ['NBA', 'ABA₁', 'ABA₂', 'PIO', 'CLS', 'EXP'];
  const zh = ['NBA', '早期ABA', '成熟ABA', '拓荒期', '经典8队', '扩军期'];
  return (currentLang === 'zh' ? zh[ph] : en[ph]) || 'NBA';
}

export function getArchetypeLabel(arch) {
  if (currentLang !== 'zh') return arch;
  const map = {
    'Solo Carry': '单核带队',
    'Star Duo': '双星驱动',
    'Big Three': '三巨头',
    'Ensemble': '全民皆兵',
  };
  return map[arch] || arch;
}

export const PRESETS_ZH = {
  default: { name: 'PSI v1.4 公平默认', desc: '60/40 · 7年巅峰核 · 贝叶斯稳定 · 冠军含金量 · Top-5稳健标尺' },
  ability: { name: '纯粹球场硬实力', desc: '88% 球场硬实力 / 12% 官方荣誉' },
  honors: { name: '荣誉与冠军至上', desc: '38% 硬实力 / 62% 官方荣誉 — 侧重总冠军与 MVP' },
  defense_first: { name: '攻防一体与铁血防守', desc: '防守提至 38%、篮板 14%（利好拉塞尔、大梦、邓肯、KG）' },
  peak_prime: { name: '巅峰统治力优先', desc: '58% 7年巅峰核 / 22% 生涯累积 / 20% 稳定性' },
  classic_eq: { name: '时代无差别 (全时代 1.0×)', desc: '将 1976 年前 NBA 与 ABA 时代系数全设为 1.00×' },
  aging_tax: { name: '现役衰老曲线税 (12%)', desc: '对未满 15 赛季的现役球星施加 12% 贝叶斯衰老预扣' },
  nba_only: { name: '仅计 NBA (ABA = 0×)', desc: '将 ABA 时期实力与荣誉权重归零' },
};

export const HONOR_GROUPS_ZH = {
  tier1: '第一档 — 季后赛、总冠军与王朝巅峰',
  tier2: '第二档 — 赛季重磅个人奖项与票选份额',
  tier3: '第三档 — 最佳阵容、最佳防守阵容与全明星',
  tier4: '第四档 — NBA 官方单项数据王',
  tier5: '第五档 — 月最佳与周最佳（按东西部分区校准）',
  tier6: '第六档 — 拼搏/精神奖、技巧赛与可开关元荣誉',
};

export const HONOR_ITEM_ZH = {
  fmvp: '总决赛 MVP / ABA 季后赛 MVP',
  champ_role: '总冠军（含金量与贡献度加权上限）',
  dynasty_bonus: '王朝连冠 (+15%) / 三连冠 (+30%) 加成',
  finals_app: '总决赛亚军（未夺冠核心贡献）',
  cfmvp: '分区决赛 MVP（2022 起）',
  mvp: '常规赛 MVP（NBA / ABA）',
  mvp_share_rem: 'MVP 未获奖票选份额',
  dpoy: '年度最佳防守球员 (DPOY)',
  dpoy_share_rem: 'DPOY 未获奖票选份额',
  roy: '年度最佳新秀 (ROY)',
  smoy: '年度最佳第六人 (6MOY)',
  mip: '进步最快球员 (MIP)',
  clutch_poy: '年度关键球员',
  cup_mvp: 'NBA 杯 / 季中赛 MVP',
  cup_champ: 'NBA 杯冠军',
  all_nba_1: '最佳阵容一阵（NBA / ABA）',
  all_nba_2: '最佳阵容二阵（NBA / ABA）',
  all_nba_3: '最佳阵容三阵',
  all_def_1: '最佳防守一阵',
  all_def_2: '最佳防守二阵',
  all_star: '全明星入选（11次起边际递减）',
  asg_mvp: '全明星赛 MVP',
  all_rookie_1: '最佳新秀一阵',
  all_rookie_2: '最佳新秀二阵',
  cup_all_tourn: 'NBA 杯最佳阵容',
  scoring_title: '得分王 (PPG)',
  ast_title: '助攻王 (APG)',
  reb_title: '篮板王 (RPG)',
  stl_title: '抢断王 (SPG)',
  blk_title: '盖帽王 (BPG)',
  pct_title: '命中率王（投篮/三分/罚球）',
  pom_pre01: '月最佳球员（2001 前全联盟）',
  pom_post01: '月最佳球员（2001 后东西部）',
  dpom: '月最佳防守球员（2025 起）',
  pow_pre01: '周最佳球员（2001 前全联盟）',
  pow_post01: '周最佳球员（2001 后东西部）',
  rom_pre01: '月最佳新秀（2001 前）',
  rom_post01: '月最佳新秀（2001 后）',
  hustle: 'NBA 最佳拼搏奖',
  teammate: '最佳队友奖',
  sportsmanship: '体育道德风尚奖',
  citizenship: '肯尼迪公民奖',
  social_justice: '社会正义冠军奖',
  asg_event: '全明星单项赛冠军（扣篮/三分/技巧）',
  nba_75: '[元荣誉] NBA 历史 75 大巨星',
  nba_50: '[元荣誉] NBA 历史 50 大巨星',
  hof: '[元荣誉] 奈史密斯篮球名人堂',
};

export const DECADES_ZH = {
  '1950s': '1950 年代拓荒先驱',
  '1960s': '1960 年代经典巨塔',
  '1970s': '1970 年代 NBA 与 ABA 双雄',
  '1980s': '1980 年代黑白双煞时代',
  '1990s': '1990 年代黄金时代',
  '2000s': '2000 年代孤胆与双塔',
  '2010s': '2010 年代小球空间革命',
  '2020s': '2020 年代现代全能独角兽',
};

export const FRANCHISE_ZH = {
  ATL: '亚特兰大老鹰',
  BOS: '波士顿凯尔特人',
  BKN: '布鲁克林篮网',
  CHA: '夏洛特黄蜂',
  CHI: '芝加哥公牛',
  CLE: '克利夫兰骑士',
  DAL: '达拉斯独行侠',
  DEN: '丹佛掘金',
  DET: '底特律活塞',
  GSW: '金州勇士',
  HOU: '休斯顿火箭',
  IND: '印第安纳步行者',
  LAC: '洛杉矶快船',
  LAL: '洛杉矶湖人',
  MEM: '孟菲斯灰熊',
  MIA: '迈阿密热火',
  MIL: '密尔沃基雄鹿',
  MIN: '明尼苏达森林狼',
  NOP: '新奥尔良鹈鹕',
  NYK: '纽约尼克斯',
  OKC: '俄克拉荷马城雷霆',
  ORL: '奥兰多魔术',
  PHI: '费城 76 人',
  PHX: '菲尼克斯太阳',
  POR: '波特兰开拓者',
  SAC: '萨克拉门托国王',
  SAS: '圣安东尼奥马刺',
  TOR: '多伦多猛龙',
  UTA: '犹他爵士',
  WAS: '华盛顿奇才',
};

export function franchiseDisplayName(fr) {
  if (!fr) return '';
  if (currentLang === 'zh' && FRANCHISE_ZH[fr.id]) return FRANCHISE_ZH[fr.id];
  return fr.name || fr.id;
}

/* Official Chinese names for 140+ NBA/ABA legends, All-Stars & current franchise players */
export const PLAYER_NAME_ZH = {
  'Michael Jordan': '迈克尔·乔丹',
  'LeBron James': '勒布朗·詹姆斯',
  'Kareem Abdul-Jabbar': '卡里姆·阿卜杜勒-贾巴尔',
  'Magic Johnson': '魔术师约翰逊',
  'Tim Duncan': '蒂姆·邓肯',
  "Shaquille O'Neal": '沙奎尔·奥尼尔',
  'Larry Bird': '拉里·伯德',
  'Julius Erving': '朱利叶斯·欧文 (J博士)',
  'Wilt Chamberlain': '威尔特·张伯伦',
  'Nikola Jokić': '尼古拉·约基奇',
  'Hakeem Olajuwon': '哈基姆·奥拉朱旺',
  'Kobe Bryant': '科比·布莱恩特',
  'Kevin Durant': '凯文·杜兰特',
  'Stephen Curry': '斯蒂芬·库里',
  'Giannis Antetokounmpo': '扬尼斯·阿德托昆博',
  'David Robinson': '大卫·罗宾逊',
  'Bill Russell': '比尔·拉塞尔',
  'Chris Paul': '克里斯·保罗',
  'Karl Malone': '卡尔·马龙',
  'James Harden': '詹姆斯·哈登',
  'Kawhi Leonard': '科怀·伦纳德',
  'Jerry West': '杰里·韦斯特',
  'Kevin Garnett': '凯文·加内特',
  'Charles Barkley': '查尔斯·巴克利',
  'John Stockton': '约翰·斯托克顿',
  'Dwyane Wade': '德维恩·韦德',
  'Scottie Pippen': '斯科蒂·皮蓬',
  'Dirk Nowitzki': '德克·诺维茨基',
  'Oscar Robertson': '奥斯卡·罗伯特森',
  'George Mikan': '乔治·麦肯',
  'Rick Barry': '里克·巴里',
  'Bob Pettit': '鲍勃·佩蒂特',
  'Anthony Davis': '安东尼·戴维斯',
  'Manu Ginóbili': '马努·吉诺比利',
  'Joel Embiid': '乔尔·恩比德',
  'Moses Malone': '摩西·马龙',
  'Luka Dončić': '卢卡·东契奇',
  'Shai Gilgeous-Alexander': '谢伊·吉尔杰斯-亚历山大',
  'Victor Wembanyama': '维克托·文班亚马',
  'Bob Cousy': '鲍勃·库西',
  'Elgin Baylor': '埃尔金·贝勒',
  'John Havlicek': '约翰·哈夫利切克',
  'Isiah Thomas': '伊赛亚·托马斯',
  'Clyde Drexler': '克莱德·德雷克斯勒',
  'Patrick Ewing': '帕特里克·尤因',
  'Gary Payton': '加里·佩顿',
  'Jason Kidd': '杰森·基德',
  'Steve Nash': '史蒂夫·纳什',
  'Allen Iverson': '阿伦·艾弗森',
  'Reggie Miller': '雷吉·米勒',
  'Paul Pierce': '保罗·皮尔斯',
  'Ray Allen': '雷·阿伦',
  'Chauncey Billups': '昌西·比卢普斯',
  'Ben Wallace': '本·华莱士',
  'Rasheed Wallace': '拉希德·华莱士',
  'Richard Hamilton': '理查德·汉密尔顿',
  'Tayshaun Prince': '泰肖恩·普林斯',
  'Dennis Rodman': '丹尼斯·罗德曼',
  'Russell Westbrook': '拉塞尔·威斯布鲁克',
  'Damian Lillard': '达米安·利拉德',
  'Jimmy Butler': '吉米·巴特勒',
  'Jayson Tatum': '杰森·塔图姆',
  'Jaylen Brown': '杰伦·布朗',
  'Kyrie Irving': '凯里·欧文',
  'Draymond Green': '德雷蒙德·格林',
  'Klay Thompson': '克莱·汤普森',
  'Pau Gasol': '保罗·加索尔',
  'Tony Parker': '托尼·帕克',
  'Dwight Howard': '德怀特·霍华德',
  'Carmelo Anthony': '卡梅隆·安东尼',
  'Tracy McGrady': '特雷西·麦克格雷迪',
  'Vince Carter': '文斯·卡特',
  'Paul George': '保罗·乔治',
  'Rudy Gobert': '鲁迪·戈贝尔',
  'Yao Ming': '姚明',
  'Jeremy Lin': '林书豪',
  'Robert Horry': '罗伯特·霍里',
  'Walt Frazier': '沃尔特·弗雷泽',
  'Willis Reed': '威利斯·里德',
  'Dave Cowens': '戴夫·考恩斯',
  'Bill Walton': '比尔·沃顿',
  'George Gervin': '乔治·格文',
  'Artis Gilmore': '阿蒂斯·吉尔摩',
  'Dominique Wilkins': '多米尼克·威尔金斯',
  'Kevin McHale': '凯文·麦克海尔',
  'Robert Parish': '罗伯特·帕里什',
  'James Worthy': '詹姆斯·沃西',
  'Bob McAdoo': '鲍勃·麦卡杜',
  'Elvin Hayes': '埃尔文·海耶斯',
  'Wes Unseld': '韦斯·昂塞尔德',
  'Dolph Schayes': '多尔夫·谢伊斯',
  'Sam Jones': '萨姆·琼斯',
  'Hal Greer': '哈尔·格里尔',
  'Nate Thurmond': '内特·瑟蒙德',
  'Pete Maravich': '皮特·马拉维奇',
  'Adrian Dantley': '阿德里安·丹特利',
  'Alex English': '亚历克斯·英格利什',
  'Dennis Johnson': '丹尼斯·约翰逊',
  'Joe Dumars': '乔·杜马斯',
  'Dikembe Mutombo': '迪肯贝·穆托姆博',
  'Alonzo Mourning': '阿朗佐·莫宁',
  'Grant Hill': '格兰特·希尔',
  'Penny Hardaway': '便士哈达威',
  'Chris Webber': '克里斯·韦伯',
  'Chris Bosh': '克里斯·波什',
  'Kevin Love': '凯文·乐福',
  'Rajon Rondo': '拉简·隆多',
  'Derrick Rose': '德里克·罗斯',
  'Blake Griffin': '布雷克·格里芬',
  'LaMarcus Aldridge': '拉马库斯·阿尔德里奇',
  'Kyle Lowry': '凯尔·洛瑞',
  'DeMar DeRozan': '德玛尔·德罗赞',
  'Marc Gasol': '马克·加索尔',
  'Jrue Holiday': '朱·霍勒迪',
  'Khris Middleton': '克里斯·米德尔顿',
  'Anthony Edwards': '安东尼·爱德华兹',
  'Jalen Brunson': '杰伦·布伦森',
  'Donovan Mitchell': '多诺万·米切尔',
  'Devin Booker': '德文·布克',
  'Karl-Anthony Towns': '卡尔-安东尼·唐斯',
  'Tyrese Haliburton': '泰瑞斯·哈利伯顿',
  'Chet Holmgren': '切特·霍姆格伦',
  'Jalen Williams': '杰伦·威廉姆斯',
  'Ja Morant': '贾·莫兰特',
  'Zion Williamson': '锡安·威廉姆森',
  'Bam Adebayo': '巴姆·阿德巴约',
  'Trae Young': '特雷·杨',
  "De'Aaron Fox": '达龙·福克斯',
  'Domantas Sabonis': '多曼塔斯·萨博尼斯',
  'Alperen Şengün': '阿尔佩伦·申京',
  'Paolo Banchero': '保罗·班凯罗',
  'Cade Cunningham': '凯德·坎宁安',
  'Evan Mobley': '埃文·莫布利',
  'Tyrese Maxey': '泰瑞斯·马克西',
  'Jamal Murray': '贾马尔·穆雷',
  'Aaron Gordon': '阿隆·戈登',
  'Pascal Siakam': '帕斯卡尔·西亚卡姆',
  'Derrick White': '德里克·怀特',
  'Kristaps Porziņģis': '克里斯塔普斯·波尔津吉斯',
  'Mikal Bridges': '米卡尔·布里奇斯',
  'OG Anunoby': 'OG·阿奴诺比',
  'Cooper Flagg': '库珀·弗拉格',
  'Toni Kukoč': '托尼·库科奇',
  'Tyson Chandler': '泰森·钱德勒',
  'Jason Terry': '杰森·特里',
  'Shawn Marion': '肖恩·马里昂',
  'J.J. Barea': 'JJ·巴里亚',
  'Alex Caruso': '亚历克斯·卡鲁索',
  'Isaiah Hartenstein': '以赛亚·哈尔滕施泰因',
  'Mel Daniels': '梅尔·丹尼尔斯',
  'Tom Heinsohn': '汤姆·海因索恩',
  'Shawn Kemp': '肖恩·坎普',
  'Brandon Roy': '布兰登·罗伊',
  'Arvydas Sabonis': '阿维达斯·萨博尼斯',
  'Andre Iguodala': '安德烈·伊戈达拉',
  'Steve Kerr': '史蒂夫·科尔',
  'Ron Harper': '罗恩·哈珀',
  'Luc Longley': '卢克·朗利',
  'Zaza Pachulia': '扎扎·帕楚里亚',
  'Shaun Livingston': '肖恩·利文斯顿',
  'David West': '大卫·韦斯特',
  'Bruce Bowen': '布鲁斯·鲍文',
  'Shane Battier': '肖恩·巴蒂尔',
  'Andrew Bogut': '安德鲁·博古特',
  'Bill Wennington': '比尔·温宁顿',
};

export function playerDisplayName(playerOrName) {
  const raw = typeof playerOrName === 'string' ? playerOrName : (playerOrName?.n || '');
  if (!raw) return '';
  if (currentLang === 'zh' && PLAYER_NAME_ZH[raw]) return PLAYER_NAME_ZH[raw];
  return raw;
}

export function playerShortName(playerOrName) {
  const disp = playerDisplayName(playerOrName);
  if (currentLang === 'zh') {
    const parts = disp.split('·');
    return parts[parts.length - 1];
  }
  const parts = disp.split(' ');
  return parts[parts.length - 1];
}

function foldSearchText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`.]/g, '')
    .toLowerCase();
}

export function matchesPlayerQuery(p, qLower) {
  if (!qLower) return true;
  const qFold = foldSearchText(qLower);
  if (p.n.toLowerCase().includes(qLower) || foldSearchText(p.n).includes(qFold)) return true;
  const zh = PLAYER_NAME_ZH[p.n];
  if (zh && zh.toLowerCase().includes(qLower)) return true;
  if (p.tms && p.tms.some((tm) => String(tm).toLowerCase().includes(qLower))) return true;
  if (p.s && p.s.some((s) => String(s[2]).toLowerCase().includes(qLower))) return true;
  return false;
}
