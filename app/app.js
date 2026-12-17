/* NBA PSI — Unified All-Time Rankings, Live Pulse, Compare, 5v5 Arena & Formula Studio (PSI v1.4 · v3.0 SPA) */

import {
  HONOR_GROUPS,
  PRESETS,
  cloneWeights,
  computeSeasonAbilityRaw,
  decodeWeightsFromHash,
  deleteFormulaProfile,
  encodeWeightsToHash,
  hydratePrecomputedPool,
  loadSavedProfiles,
  resolveComparePairInScope,
  sanitizeWeights,
  saveFormulaProfile,
} from './engine.js';
import {
  buildAllSeasonsIndex,
  buildPositionalDimPools,
  buildUnifiedDataFacade,
  classifyPlayerArchetype,
  computePositionalPercentiles,
  fetchAgingTier3,
  fetchPulseTier0,
  findStatisticalTwins,
  forecastActiveCareer,
  markHeadshotsHydrated,
  onHeadshotsReady,
} from './dataStore.js';
import {
  computePoolAsync,
  fetchInitialLeaderboardBundle,
  hydrateSeasonsChunks,
  initComputeWorker,
  runMcAuditAsync,
  runSimLeagueMCAsync,
  runSimSeasonAsync,
  runSimSeriesMCAsync,
  syncWorkerLang,
} from './workers/computeClient.js';
import {
  SIM_PRESETS,
  SLOTS_5V5,
  autoBuildUnderCap,
  buildCrossEraLeague,
  buildHistoricalYearLeague,
  buildPairedDuoMatchup,
  classifySimulatedRing,
  computeMatchupOdds,
  createPlayoffBracket,
  evaluateTeam8Man,
  isNaturalForSlot,
  normalizeSlotEntry,
  pickPrimarySlotIndex,
  simFullPlayoffs,
  simNextPlayoffRound,
  simulatePlayoffSeries,
} from './sim5v5.js';
import {
  buildShareableUrl,
  decodeRouteHash,
  encodeRouteHash,
} from './router.js';
import {
  initHeadshotFallbackListener,
  renderAvatarHtml,
} from './headshots.js';
import { renderTeamLogoHtml } from './teamLogos.js';
import { isSfxMuted, playSfx, toggleSfxMuted } from './gameAudio.js';
import { bindHoloCards, getPlayerCardTier } from './gameFx.js';
import {
  renderFranchisesView,
  renderH2HVerdictHTML,
  renderMoversDrawerHTML,
} from './views_extra.js';
import { renderDossierView } from './views_dossier.js';
import { renderWhatIfEditorView, renderWhatIfResultView } from './views_whatif.js';
import {
  closeShareCardModal,
  generateBracketChampShareCardDataUrl,
  generateFormulaTop10ShareCardDataUrl,
  generateH2HShareCardDataUrl,
  generatePlayerShareCardDataUrl,
  generateSimMatchupShareCardDataUrl,
  generateWhatIfShareCardDataUrl,
  openShareCardModal,
} from './shareCard.js';
import { renderSimulationLabView } from './views_sim.js';
import { pauseRulesVideo, renderRulesView } from './views_rules.js';
import {
  initGlobalSvgTooltips,
  renderDualTrajectorySVG,
  renderRadarSVG,
} from './charts.js';
import {
  HONOR_GROUPS_ZH,
  HONOR_ITEM_ZH,
  L,
  PRESETS_ZH,
  applyStaticI18n,
  getArchetypeLabel,
  getLang,
  isZh,
  matchesPlayerQuery,
  playerDisplayName,
  playerDisplayNameLang,
  playerShortNameLang,
  setLang,
  t,
} from './i18n.js';

// Lazy dynamic ES module caches (loaded on first visit to non-default pillars — zero boot penalty!)
let modPulsePromise = null;
let modArchivePromise = null;
let modCompareExtPromise = null;
let modDraftPromise = null;
let modGmPromise = null;
let modEssaysPromise = null;
let modShareLabPromise = null;
let draftModuleRef = null;

const loadPulseMod = () => (modPulsePromise ??= import('./views_pulse.js'));
const loadArchiveMod = () => (modArchivePromise ??= import('./views_archive.js'));
const loadCompareExtMod = () => (modCompareExtPromise ??= import('./views_compare_ext.js'));
const loadDraftMod = () => (modDraftPromise ??= import('./views_draft.js').then((m) => { draftModuleRef = m; return m; }));
const loadGmMod = () => (modGmPromise ??= import('./views_gm.js'));
const loadEssaysMod = () => (modEssaysPromise ??= import('./views_essays.js'));
const loadShareLabMod = () => (modShareLabPromise ??= import('./shareLab.js'));

const STATE = {
  db: null,
  manifest: null,
  seasonsLoaded: false,
  seasonsPromise: null,
  agingLoaded: false,
  agingPromise: null,
  pulse: null,
  aging: null,
  allSeasons: null,
  sortedDimPools: null,
  data: null,
  dirtyViews: new Set(),
  initializedViews: new Set(),
  players: [],
  byId: new Map(),
  ranked: [],
  benchmarks: null,
  defaults: null,
  weights: null,
  scope: 'alltime', // 'alltime' (1947-2027) | 'postmerger' (1976-2027)
  timeYear: 2027,
  includeLive: true,
  liveStatus: null,
  rankHistory: null,
  dataVersion: 0,
  syncing: false,
  moversMode: 'latest',
  moversIncludeRetired: false,
  pillar: 'rankings',
  pillarTab: {
    rankings: 'alltime',
    live: 'briefing',
    compare: 'h2h',
    arena: 'draft',
    studio: 'weights',
  },
  cohortSub: 'drafts',
  liveWatchMode: 'milestones',
  tickerDismissed: false,
  dossierExpanded: false,
  franchiseSubtab: 'franchise',
  selectedFranchise: 'LAL',
  selectedDraftYear: 1984,
  draftSearch: '',
  // Pillar 1B/1C: Single Seasons & 2D Skill Map
  scatterPreset: 'mountain_river',
  scatterTopN: 200,
  scatterEra: 'all',
  scatterPos: 'all',
  scatterHighlightId: null,
  seasonQuery: '',
  seasonSort: 'a',
  seasonPos: 'all',
  seasonEra: 'all',
  seasonMinPpg: 0,
  seasonMinApg: 0,
  seasonMinRts: -99,
  seasonRingOnly: false,
  // Pillar 3B/3C: Multi (2-4) & Blind Resume
  multiSlots: [
    { id: 'jordami01', ver: 'career' },
    { id: 'jamesle01', ver: 'career' },
    { id: 'jokicni01', ver: 'career' },
  ],
  blind: {
    idx: 0,
    pairA: 'duncati01',
    pairB: 'bryanko01',
    choice: null,
    history: [],
  },
  // Pillar 4A/4C/4E: Spin-Draft 5v5 PK, Trade Machine, 5-Yr Dynasty
  draft: null,
  gmYear: 2027,
  gmLeague: null,
  tradeTeamA: 'LAL',
  tradeTeamB: 'MIL',
  tradeOutA: [],
  tradeOutB: [],
  tradeResult: null,
  dynasty: {
    curYear: 2027,
    activeLeague: null,
    log: [],
    focusTm: 'LAL',
    fromTrade: false,
  },
  // Pillar 5C: Interactive Visual Essays
  essayId: 'mountain',
  essayPeakPct: 40,
  essayArchFilter: 'all',
  essayPriorK: 6.0,
  sim5v5: {
    subtab: 'matchup',
    mobilePane: 'teamA',
    bracketConfTab: 'W',
    ruleset: SIM_PRESETS[0].ruleset || 'neutral',
    activePreset: SIM_PRESETS[0].id,
    cap: SIM_PRESETS[0].cap,
    teamAName: SIM_PRESETS[0].teamAName,
    teamBName: SIM_PRESETS[0].teamBName,
    teamANamePair: null,
    teamBNamePair: null,
    teamA: SIM_PRESETS[0].teamA.map((x) => ({ ...x })),
    teamB: SIM_PRESETS[0].teamB.map((x) => ({ ...x })),
    lastSeries: null,
    lastMC: null,
    duoAnchorId: 'jokicni01',
    duoAnchorVer: 'prime',
    leagueSource: 'year',
    leagueYear: 2017,
    durability: true,
    leagueTeams: [],
    leagueOriginals: [],
    editingTeamIdx: null,
    seasonResult: null,
    bracket: null,
    leagueMC: null,
  },
  activePreset: 'default',
  activeView: 'leaderboard',
  mcAudit: null,
  liveHubOpen: false,
  filtersOpen: false,
  timeOpen: false,
  compactMode: true,
  compareDock: [],
  cmdOpen: false,
  cmdIndex: 0,
  cmdMatches: [],
  shareOpen: false,
  shareRendering: false,
  kbRowIndex: -1,
  lastFocusedEl: null,
  dossierTab: 'overview',
  labTab: 'core',
  labPreviewTab: 'top15',
  watchlist: ['bryanko01', 'curryst01', 'russebi01', 'nowitdi01', 'gilgesh01'],
  search: '',
  era: 'all',
  pos: 'all',
  status: 'all',
  minSeasons: 1,
  sortKey: '_rank',
  sortDir: 1,
  page: 1,
  pageSize: 50,
  dossierId: null,
  cmpA: 'jamesle01',
  cmpB: 'jordami01',
  preferredCmpA: 'jamesle01',
  preferredCmpB: 'jordami01',
  whatIf: {
    name: 'Michael Jordan (Bulls Only — No Wizards)',
    seasons: [],
    honors: {},
    isActive: false,
  },
};

const H2H_MATCHUPS = [
  ['LeBron vs. Jordan', '詹姆斯 vs 乔丹', 'jamesle01', 'jordami01'],
  ['Wilt vs. Bill Russell', '张伯伦 vs 拉塞尔', 'chambwi01', 'russebi01'],
  ['Kareem vs. Wilt', '贾巴尔 vs 张伯伦', 'abdulka01', 'chambwi01'],
  ['Magic vs. Bird', '魔术师 vs 伯德', 'johnsma02', 'birdla01'],
  ['Duncan vs. Kobe', '邓肯 vs 科比', 'duncati01', 'bryanko01'],
  ['Shaq vs. Jokić', '奥尼尔 vs 约基奇', 'onealsh01', 'jokicni01'],
  ['Curry vs. KD', '库里 vs 杜兰特', 'curryst01', 'duranke01'],
  ['Dr. J vs. Hakeem', 'J博士 vs 奥拉朱旺', 'ervinju01', 'olajuha01'],
];

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function completedSeason() {
  return STATE.db?.meta?.completed_season || 2026;
}

function posBucket(pos) {
  const p = (pos || '').toUpperCase();
  if (p.startsWith('C')) return 'C';
  if (p.includes('G') && !p.startsWith('F') && !p.startsWith('C')) return 'G';
  return 'F';
}

function isDefaultWeights() {
  const d = STATE.defaults;
  const w = STATE.weights;
  if ((d.norm_mode || 'robust') !== (w.norm_mode || 'robust')) return false;
  const keys = [
    'ability_share', 'rs_share', 'peak_share', 'cum_share', 'mean_share',
    'prime_decay', 'cum_decay', 'bayes_prior', 'active_aging_tax', 'weakness_mult',
    'dim_scoring', 'dim_defense', 'dim_playmaking', 'dim_off_impact', 'dim_rebounding',
    'aba_ability_early', 'aba_ability_late', 'aba_honors_early', 'aba_honors_late',
    'nba_ability_pioneer', 'nba_ability_classic', 'nba_ability_expansion',
    'nba_honors_pioneer', 'nba_honors_classic', 'nba_honors_expansion',
  ];
  for (const k of keys) {
    if (Math.abs((d[k] || 0) - (w[k] || 0)) > 1e-4) return false;
  }
  for (const k of Object.keys(d.honors)) {
    if (Math.abs((d.honors[k] || 0) - (w.honors[k] || 0)) > 1e-4) return false;
  }
  return true;
}

function updateTopStatus() {
  const pill = document.getElementById('weight-status-pill');
  const abPct = Math.round(STATE.weights.ability_share * 100);
  const hnPct = Math.round(STATE.weights.honors_share * 100);
  const poPct = Math.round(STATE.weights.po_share * 100);
  const scaleTag = (STATE.weights.norm_mode || 'robust') === 'robust' ? L('Robust', '稳健标尺') : L('Linear', '线性满分');
  if (isDefaultWeights()) {
    pill.textContent = L(`PSI v1.4 Default`, `PSI v1.4 默认`);
    pill.classList.remove('custom');
    pill.hidden = true;
  } else {
    pill.textContent = L(`Custom (${abPct}/${hnPct} · ${poPct}% PO · ${scaleTag})`, `自定义 (${abPct}/${hnPct} · 季后赛${poPct}% · ${scaleTag})`);
    pill.classList.add('custom');
    pill.hidden = false;
  }

  const liveEndYr = STATE.includeLive && STATE.db?.meta?.live?.season ? STATE.db.meta.live.season : completedSeason();
  const effEndYr = STATE.timeYear < liveEndYr ? STATE.timeYear : liveEndYr;
  const timeTag = STATE.timeYear < liveEndYr ? L(` · As of ${STATE.timeYear}`, ` · 截至 ${STATE.timeYear}`) : '';
  const scopeLabel = STATE.scope === 'alltime'
    ? L(`1947–${effEndYr}${timeTag} (${STATE.ranked.length.toLocaleString()})`, `全历史 1947–${effEndYr}${timeTag}（${STATE.ranked.length.toLocaleString()}人）`)
    : L(`1976–${effEndYr}${timeTag} (${STATE.ranked.length.toLocaleString()})`, `合并后 1976–${effEndYr}${timeTag}（${STATE.ranked.length.toLocaleString()}人）`);
  document.getElementById('meta-badge').textContent = `${STATE.db.meta.version} · ${scopeLabel}`;

  const cutoffEl = document.getElementById('time-cutoff-label');
  if (cutoffEl) {
    cutoffEl.textContent = STATE.timeYear >= liveEndYr ? L(`Live ${liveEndYr}`, `实时 ${liveEndYr}`) : L(`As of ${STATE.timeYear}`, `截至 ${STATE.timeYear} 年`);
  }
  const timeToggleBtn = document.getElementById('btn-time-toggle');
  if (timeToggleBtn) {
    timeToggleBtn.style.borderColor = STATE.timeYear < liveEndYr ? 'var(--nba-red)' : '';
    timeToggleBtn.style.background = STATE.timeYear < liveEndYr ? 'var(--nba-red-soft)' : '';
  }

  const thAb = document.querySelector('th[data-sort="_ab"]');
  const thHn = document.querySelector('th[data-sort="_hn"]');
  if (thAb) thAb.textContent = L(`Ability (${abPct}%)`, `硬实力 (${abPct}%)`);
  if (thHn) thHn.textContent = L(`Honors (${hnPct}%)`, `荣誉 (${hnPct}%)`);

  const sfxLbl = document.getElementById('sfx-toggle-lbl');
  if (sfxLbl) sfxLbl.textContent = L('SFX', '音效');
  const sfxBtn = document.getElementById('btn-sfx-toggle');
  if (sfxBtn) {
    const m = isSfxMuted();
    sfxBtn.title = m
      ? L('Sound FX: OFF (Click to enable arena audio)', '音效已静音（点击开启球馆音效）')
      : L('Sound FX: ON (Click to mute)', '球馆音效已开启（点击静音）');
  }
}

function updateFilterBadge() {
  const badge = document.getElementById('filter-active-badge');
  const btn = document.getElementById('btn-filters-pop');
  if (!badge) return;
  let cnt = 0;
  if (STATE.era !== 'all') cnt++;
  if (STATE.pos !== 'all') cnt++;
  if (STATE.status !== 'all') cnt++;
  if (STATE.minSeasons > 1) cnt++;
  badge.textContent = String(cnt);
  badge.hidden = cnt === 0;
  if (btn) {
    btn.style.borderColor = cnt > 0 ? 'var(--nba-blue)' : '';
    btn.style.background = cnt > 0 ? 'var(--nba-blue-soft)' : '';
  }
}

function applyDensityUI() {
  const tbl = document.getElementById('lb-table');
  const btn = document.getElementById('btn-col-density');
  if (tbl) tbl.classList.toggle('compact-mode', STATE.compactMode);
  if (btn) btn.textContent = t(STATE.compactMode ? 'btn_density_full' : 'btn_density_compact');
}

let toastTimer = null;
function showToast(msg, ms = 4800) {
  const el = document.getElementById('live-toast');
  if (!el) return;
  el.innerHTML = `<span>${esc(msg)}</span><button type="button" class="toast-close-btn" aria-label="${esc(L('Dismiss', '关闭'))}">✕</button>`;
  const closeBtn = el.querySelector('.toast-close-btn');
  if (closeBtn) closeBtn.addEventListener('click', clearToast);
  el.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function clearToast() {
  const el = document.getElementById('live-toast');
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  if (el) el.hidden = true;
}

/* ===================================================
   WECHAT SWIPE-BACK / HISTORY OVERLAY ROUTING
   =================================================== */
let suppressNextPop = false;
let routeSyncReady = false;
let lastWrittenHash = '';

function refreshDataFacade() {
  if (STATE.ranked?.length && (!STATE.sortedDimPools || !STATE.sortedDimPools.C?.[0]?.length)) {
    STATE.sortedDimPools = buildPositionalDimPools(STATE.ranked);
  }
  STATE.data = buildUnifiedDataFacade(STATE);
  return STATE.data;
}

function showLabTooltip(e, rawTip) {
  const tipEl = document.getElementById('svg-chart-tooltip');
  if (!tipEl || !rawTip) return;
  tipEl.textContent = '';
  const lines = String(rawTip).split(/<br\s*\/?>/i);
  lines.forEach((line, i) => {
    if (i > 0) tipEl.appendChild(document.createElement('br'));
    tipEl.appendChild(document.createTextNode(line));
  });
  tipEl.hidden = false;
  moveLabTooltip(e);
}

function moveLabTooltip(e) {
  const tipEl = document.getElementById('svg-chart-tooltip');
  if (!tipEl || tipEl.hidden) return;
  const rect = tipEl.getBoundingClientRect();
  const pad = 10;
  let x = (e.clientX || 0) + 14;
  let y = (e.clientY || 0) - rect.height - 12;
  if (x + rect.width > window.innerWidth - pad) x = Math.max(pad, window.innerWidth - rect.width - pad);
  if (y < pad) y = Math.min(window.innerHeight - rect.height - pad, (e.clientY || 0) + 16);
  tipEl.style.left = `${Math.round(x)}px`;
  tipEl.style.top = `${Math.round(y)}px`;
}

function hideLabTooltip() {
  const tipEl = document.getElementById('svg-chart-tooltip');
  if (tipEl) tipEl.hidden = true;
}

function getPosterMeta() {
  return {
    players: STATE.players?.length || 5479,
    seasons: STATE.allSeasons?.length || 27506,
    isCustom: STATE.defaults && STATE.weights ? !isDefaultWeights() : false,
  };
}

function buildDraftUrl(params = {}) {
  const base = `${window.location.origin}${window.location.pathname}${window.location.search || ''}`;
  const sp = new URLSearchParams();
  sp.set('v', 'arena');
  sp.set('tab', 'draft');
  if (params.room) sp.set('room', params.room);
  if (params.chal) sp.set('chal', params.chal);
  return `${base}#${sp.toString()}`;
}

function syncUrlHash() {
  if (!routeSyncReady || !STATE.defaults || !STATE.weights) return;
  try {
    const hash = encodeRouteHash(STATE, STATE.defaults);
    const search = window.location.search || '';
    const target = `${window.location.pathname}${search}${hash}`;
    if (window.location.hash !== hash) {
      lastWrittenHash = hash;
      window.history.replaceState(window.history.state, '', target);
    }
  } catch {
    // ignore restricted history environments
  }
}

async function copyCurrentDeepLink() {
  syncUrlHash();
  const fullUrl = buildShareableUrl(STATE, STATE.defaults);
  try {
    await navigator.clipboard.writeText(fullUrl);
    showToast(L('Copied shareable deep-link URL to clipboard!', '已复制直达当前页面的分享链接！'));
  } catch {
    showToast(L('Address bar updated with deep-link URL — copy directly to share.', '地址栏已同步更新为分享链接 — 可直接复制分享。'));
  }
}

function pushOverlayHistory(type, extra = {}) {
  try {
    const payload = {
      psiOverlay: type,
      pillar: STATE.pillar,
      tab: STATE.pillarTab[STATE.pillar],
      view: STATE.activeView,
      ...extra,
    };
    if (window.history?.state?.psiOverlay === type) {
      window.history.replaceState(payload, '');
    } else {
      window.history.pushState(payload, '');
    }
  } catch {
    // ignore restricted history environments
  }
}

function popOverlayHistoryIfActive(type) {
  try {
    if (window.history?.state?.psiOverlay === type) {
      suppressNextPop = true;
      window.history.back();
    }
  } catch {
    // ignore
  }
}

function openLiveHub() {
  if (STATE.liveHubOpen) return;
  STATE.lastFocusedEl = document.activeElement;
  STATE.liveHubOpen = true;
  pushOverlayHistory('livehub');
  renderLiveStrip();
  setTimeout(() => document.getElementById('btn-close-live-hub')?.focus(), 10);
}

function closeLiveHub(fromPop = false) {
  if (!STATE.liveHubOpen) return;
  STATE.liveHubOpen = false;
  if (!fromPop) popOverlayHistoryIfActive('livehub');
  renderLiveStrip();
  restoreLastFocus();
}

function restoreLastFocus() {
  const el = STATE.lastFocusedEl;
  STATE.lastFocusedEl = null;
  if (el && typeof el.focus === 'function' && document.contains(el)) {
    try { el.focus(); } catch { /* ignore */ }
  }
}

function trapModalFocus(containerEl, e) {
  if (!containerEl || e.key !== 'Tab') return;
  const focusables = [...containerEl.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter((n) => n.offsetParent !== null);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function closeShareCard(fromPop = false) {
  if (!STATE.shareOpen) return;
  STATE.shareOpen = false;
  closeShareCardModal();
  if (!fromPop) popOverlayHistoryIfActive('share');
  restoreLastFocus();
}

async function openGeneratedShareCard(generatorFn, { title, filename, requireSeasons = true, showPlayerSwitch = false }) {
  if (STATE.shareRendering) return;
  STATE.shareRendering = true;
  const prevEl = document.activeElement;
  const modeSwitch = document.getElementById('share-mode-switch');
  if (modeSwitch) modeSwitch.hidden = !showPlayerSwitch;
  try {
    if (requireSeasons && !STATE.seasonsLoaded) await ensureSeasonsLoaded();
    const dataUrl = await generatorFn();
    openShareCardModal({
      title,
      filename,
      dataUrl,
      onOpen: () => {
        STATE.lastFocusedEl = prevEl;
        if (!STATE.shareOpen) pushOverlayHistory('share');
        STATE.shareOpen = true;
        setTimeout(() => document.getElementById('btn-share-download')?.focus(), 20);
      },
      onClose: () => {
        const wasOpen = STATE.shareOpen;
        STATE.shareOpen = false;
        if (modeSwitch) modeSwitch.hidden = true;
        if (wasOpen) popOverlayHistoryIfActive('share');
        restoreLastFocus();
      },
    });
  } catch (err) {
    if (modeSwitch) modeSwitch.hidden = true;
    showToast(L(`Unable to generate share card (${err.message}).`, `生成分享海报失败（${err.message}）。`), 5000);
  } finally {
    STATE.shareRendering = false;
  }
}

async function openPlayerShareCard(p, initialMode = 'dossier') {
  if (!p) return;
  const slug = String(p.id || p.n || 'player').replace(/[^a-z0-9_-]/gi, '_');
  const buildCardForMode = async (mode) => {
    if (mode === 'scout') {
      const [shareLab] = await Promise.all([loadShareLabMod(), ensureAgingLoaded()]);
      if (!STATE.sortedDimPools?.C?.[0]?.length) STATE.sortedDimPools = buildPositionalDimPools(STATE.ranked);
      const arch = classifyPlayerArchetype(p);
      const pcts = computePositionalPercentiles(p, STATE.sortedDimPools);
      const twins = findStatisticalTwins(p, STATE.ranked, 5);
      const fc = p.act ? forecastActiveCareer(p, STATE.aging, STATE.ranked) : null;
      return {
        title: L(`${playerDisplayName(p)} — Scout & Forecast Poster`, `${playerDisplayName(p)} — 球探模板与预测海报`),
        filename: `nba_psi_scout_${slug}.png`,
        dataUrl: await shareLab.generateScoutPosterDataUrl({ player: p, arch, pcts, twins, fc }, getPosterMeta()),
      };
    }
    return {
      title: L(`${playerDisplayName(p)} — NBA PSI Dossier Card`, `${playerDisplayName(p)} — NBA PSI 实力档案海报`),
      filename: `nba_psi_v14_${slug}.png`,
      dataUrl: await generatePlayerShareCardDataUrl(p, STATE),
    };
  };

  let curMode = initialMode === 'scout' ? 'scout' : 'dossier';
  const first = await buildCardForMode(curMode);
  await openGeneratedShareCard(() => Promise.resolve(first.dataUrl), {
    title: first.title,
    filename: first.filename,
    showPlayerSwitch: true,
  });

  const modeSwitch = document.getElementById('share-mode-switch');
  if (modeSwitch) {
    modeSwitch.hidden = false;
    modeSwitch.querySelectorAll('.share-mode-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.smode === curMode);
      btn.onclick = async () => {
        const nextMode = btn.dataset.smode;
        if (nextMode === curMode || STATE.shareRendering) return;
        curMode = nextMode;
        modeSwitch.querySelectorAll('.share-mode-pill').forEach((b) =>
          b.classList.toggle('active', b.dataset.smode === curMode)
        );
        STATE.shareRendering = true;
        try {
          const nextCard = await buildCardForMode(curMode);
          const titleEl = document.getElementById('share-modal-title');
          const imgEl = document.getElementById('share-card-img');
          const dlBtn = document.getElementById('btn-share-download');
          if (titleEl) titleEl.textContent = nextCard.title;
          if (imgEl) { imgEl.src = nextCard.dataUrl; imgEl.alt = nextCard.title; }
          if (dlBtn) {
            dlBtn.onclick = () => {
              const a = document.createElement('a');
              a.href = nextCard.dataUrl;
              a.download = nextCard.filename;
              a.click();
            };
          }
        } catch (err) {
          showToast(L(`Unable to switch card mode (${err.message}).`, `切换海报模式失败（${err.message}）。`), 4000);
        } finally {
          STATE.shareRendering = false;
        }
      };
    });
  }
}

async function openPulseShareCard() {
  if (!STATE.pulse) return;
  const shareLab = await loadShareLabMod();
  await openGeneratedShareCard(() => shareLab.generatePulsePosterDataUrl(STATE.pulse, getPosterMeta()), {
    title: L(`NBA PSI Morning Pulse (${STATE.pulse.season_label || '2026–27'})`, `NBA PSI 晨间实况简报（${STATE.pulse.season_label || '2026–27'}）`),
    filename: `nba_psi_pulse_${STATE.pulse.latest_game_date || 'live'}.png`,
    requireSeasons: false,
  });
}

async function openScatterShareCard(info) {
  if (!info) return;
  const shareLab = await loadShareLabMod();
  await openGeneratedShareCard(() => shareLab.generateScatterPosterDataUrl(info, getPosterMeta()), {
    title: L('NBA PSI — 2D Skill Map Poster', 'NBA PSI — 二维球星技能图谱海报'),
    filename: `nba_psi_map_${info.spKey || 'scatter'}.png`,
    requireSeasons: false,
  });
}

async function openBlindShareCard(payload) {
  if (!payload) return;
  const shareLab = await loadShareLabMod();
  await openGeneratedShareCard(() => shareLab.generateBlindPosterDataUrl(payload, getPosterMeta()), {
    title: L('Blind Resume — Bias Audit Card', '盲测履历 — 偏见揭晓海报'),
    filename: `nba_psi_blind_${payload.pA?.id || 'a'}_vs_${payload.pB?.id || 'b'}.png`,
    requireSeasons: false,
  });
}

async function openTradeShareCard(tr, year) {
  if (!tr) return;
  const shareLab = await loadShareLabMod();
  await openGeneratedShareCard(() => shareLab.generateTradePosterDataUrl(tr, year, STATE.byId, getPosterMeta()), {
    title: L(`${tr.tmA} ↔ ${tr.tmB} Trade Verdict (${year})`, `${tr.tmA} ↔ ${tr.tmB} 交易裁决海报（${year}）`),
    filename: `nba_psi_trade_${year}_${tr.tmA}_${tr.tmB}.png`,
  });
}

async function openDynastyShareCard(dyn, startYear) {
  if (!dyn) return;
  const shareLab = await loadShareLabMod();
  await openGeneratedShareCard(() => shareLab.generateDynastyPosterDataUrl(dyn, startYear, getPosterMeta()), {
    title: L(`${dyn.focusTm || 'NBA'} 5-Year Dynasty Ledger`, `${dyn.focusTm || 'NBA'} 五年王朝推演战报`),
    filename: `nba_psi_dynasty_${startYear}_${dyn.focusTm || 'nba'}.png`,
  });
}

async function openDraftPkShareCard(payload) {
  if (!payload) return;
  const shareLab = await loadShareLabMod();
  await openGeneratedShareCard(() => shareLab.generateDraftPkPosterDataUrl({ ...payload, meta: getPosterMeta() }), {
    title: L(`${payload.labelA} vs. ${payload.labelB} — Spin-Draft 5v5 PK`, `${payload.labelA} vs ${payload.labelB} — 转盘 5v5 选秀实战海报`),
    filename: `nba_psi_draft_pk.png`,
  });
}

async function openH2HShareCard(pA, pB) {
  if (!pA || !pB) return;
  const slug = `${pA.id}_vs_${pB.id}`.replace(/[^a-z0-9_-]/gi, '_');
  await openGeneratedShareCard(() => generateH2HShareCardDataUrl(pA, pB, STATE), {
    title: L(`${playerDisplayName(pA)} vs. ${playerDisplayName(pB)}`, `${playerDisplayName(pA)} vs ${playerDisplayName(pB)}`),
    filename: `nba_psi_h2h_${slug}.png`,
  });
}

async function openSimMatchupShareCard(simPayload) {
  if (!simPayload) return;
  await openGeneratedShareCard(() => generateSimMatchupShareCardDataUrl(simPayload, STATE), {
    title: L(`${simPayload.nameA} vs. ${simPayload.nameB} — 8v8 Card`, `${simPayload.nameA} vs ${simPayload.nameB} — 8v8 对决海报`),
    filename: `nba_psi_sim_matchup.png`,
  });
}

async function openBracketChampShareCard(bracket) {
  if (!bracket?.champion) return;
  const slug = String(bracket.champion.team?.tm || 'champ').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
  await openGeneratedShareCard(() => generateBracketChampShareCardDataUrl(bracket, STATE), {
    title: L(`${bracket.champion.team.name} — Playoff Champion Card`, `${bracket.champion.team.name} — 季后赛冠军海报`),
    filename: `nba_psi_champion_${slug}.png`,
  });
}

async function openWhatIfShareCard(wi, res, baseP) {
  if (!wi || !res) return;
  const slug = String(baseP?.id || 'custom').replace(/[^a-z0-9_-]/gi, '_');
  await openGeneratedShareCard(() => generateWhatIfShareCardDataUrl(wi, res, baseP, STATE), {
    title: L(`${wi.name || 'What-If'} — Projection Card`, `${wi.name || '假设推演'} — 推演海报`),
    filename: `nba_psi_whatif_${slug}.png`,
  });
}

async function openFormulaTop10ShareCard() {
  await openGeneratedShareCard(() => generateFormulaTop10ShareCardDataUrl(STATE), {
    title: L('Formula Top-10 Poster (1080×1350)', '自定义公式前十海报 (1080×1350)'),
    filename: `nba_psi_formula_top10.png`,
    requireSeasons: false,
  });
}

function formatLocalTime(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderRankingsLiveTicker() {
  const el = document.getElementById('rankings-live-ticker');
  if (!el) return;
  if (STATE.tickerDismissed || !STATE.includeLive) {
    el.hidden = true;
    return;
  }
  const st = STATE.liveStatus || STATE.db?.meta?.live;
  const pulse = STATE.pulse;
  if (!st && !pulse) {
    el.hidden = true;
    return;
  }
  const seasonLbl = st?.live_season_label || st?.season_label || pulse?.season_label || '2026-27';
  const completed = st?.completed_games ?? pulse?.completed_games ?? 0;
  const mvp1 = pulse?.mvp_ladder?.[0];
  const fav1 = pulse?.title_equity?.[0];
  el.hidden = false;
  el.innerHTML = `
    <span class="live-ticker-dot" aria-hidden="true"></span>
    <span class="live-ticker-item num"><strong>${esc(seasonLbl)} LIVE</strong> · ${completed} ${L('Finals', '场完赛')}</span>
    ${mvp1 ? `<span class="live-ticker-sep">·</span><span class="live-ticker-item">MVP #1 <strong style="color:var(--nba-blue)">${esc(playerDisplayName(mvp1.n))}</strong></span>` : ''}
    ${fav1 ? `<span class="live-ticker-sep hide-mb">·</span><span class="live-ticker-item hide-mb">${L('Title Fav', '夺冠热门')}: <strong style="color:var(--nba-red)">${esc(fav1.tm)} ${fav1.title_pct.toFixed(0)}%</strong></span>` : ''}
    <div class="live-ticker-actions">
      <button type="button" class="live-ticker-cta" id="btn-ticker-live">${L('Live Center →', '进入实况中心 →')}</button>
      <button type="button" class="live-ticker-cta is-red" id="btn-ticker-draft">🏀 ${L('Spin-Draft 5v5 →', '转盘 5v5 选秀 →')}</button>
      <button type="button" class="live-ticker-dismiss" id="btn-ticker-dismiss" title="${L('Dismiss banner', '关闭提示条')}" aria-label="${L('Dismiss', '关闭')}">✕</button>
    </div>
  `;
  document.getElementById('btn-ticker-live')?.addEventListener('click', () => navigateTo('live', 'briefing'));
  document.getElementById('btn-ticker-draft')?.addEventListener('click', () => navigateTo('arena', 'draft'));
  document.getElementById('btn-ticker-dismiss')?.addEventListener('click', () => {
    STATE.tickerDismissed = true;
    el.hidden = true;
  });
}

function renderLiveStrip() {
  const st = STATE.liveStatus || STATE.db?.meta?.live;
  const dot = document.getElementById('live-dot');
  const badge = document.getElementById('live-badge');
  const textEl = document.getElementById('live-status-text');
  const toggleBtn = document.getElementById('btn-toggle-live');
  const syncBtn = document.getElementById('btn-sync-now');
  renderRankingsLiveTicker();
  if (!st || !textEl) return;

  const seasonLbl = st.live_season_label || st.season_label || '2026-27';
  const isSyncing = STATE.syncing || Boolean(st.syncing);
  const completed = st.completed_games || 0;
  const inProg = st.in_progress_games || 0;
  const progPct = Math.round((st.season_progress || 0) * 100);
  const latestDate = st.latest_game_date || '—';
  const updatedLocal = formatLocalTime(st.source_updated_utc);
  const intervalMin = Math.max(1, Math.round((st.auto_sync_interval_sec || 600) / 60));

  if (dot) dot.className = 'live-dot' + (isSyncing ? ' syncing' : (!STATE.includeLive ? ' off' : ''));
  const triggerLbl = document.getElementById('live-trigger-label');
  if (triggerLbl) {
    if (isSyncing) {
      triggerLbl.textContent = L('Syncing…', '同步中…');
    } else if (STATE.includeLive) {
      triggerLbl.innerHTML = `<span class="live-yr-prefix">${esc(seasonLbl)} · </span>${Number(completed) || 0}`;
    } else {
      triggerLbl.textContent = L('25–26', '截至25–26');
    }
  }
  const hubPanel = document.getElementById('live-hub-panel');
  const hubBd = document.getElementById('live-hub-backdrop');
  const hubBtn = document.getElementById('btn-live-hub');
  if (hubPanel) hubPanel.hidden = !STATE.liveHubOpen;
  if (hubBd) hubBd.hidden = !STATE.liveHubOpen;
  if (hubBtn) {
    hubBtn.classList.toggle('open', STATE.liveHubOpen);
    hubBtn.setAttribute('aria-expanded', String(STATE.liveHubOpen));
  }
  if (badge) badge.textContent = STATE.includeLive ? L(`${seasonLbl} LIVE`, `${seasonLbl} 实时`) : L('THROUGH 2025-26', '截至 2025-26');
  const provEl = document.getElementById('live-prov-badge');
  if (provEl) provEl.hidden = !STATE.includeLive;

  if (isSyncing) {
    textEl.innerHTML = L(
      `<strong>Syncing official NBA stats…</strong> Downloading latest game results and rebuilding rankings.`,
      `<strong>正在同步 NBA 官方数据…</strong> 正在拉取最新赛果并重算全历史榜单。`
    );
  } else if (STATE.includeLive) {
    const progPart = inProg > 0 ? ` · <strong style="color:#047857">${inProg} ${L('Live Now', '场激战中')}</strong>` : '';
    textEl.innerHTML = isZh()
      ? `已完赛 <strong class="num">${completed}</strong> 场${progPart}（截至 <span class="num">${esc(latestDate)}</span> · 赛程 <span class="num">${progPct}%</span>）· 数据更新 <span class="num">${esc(updatedLocal)}</span> · 每 ${intervalMin} 分钟自动同步`
      : `<strong class="num">${completed}</strong> Finals${progPart} through <span class="num">${esc(latestDate)}</span> (<span class="num">${progPct}%</span> season) · Feed updated <span class="num">${esc(updatedLocal)}</span> · Auto-syncs every ${intervalMin}m`;
  } else {
    textEl.innerHTML = isZh()
      ? `当前仅显示<strong>已完结历史赛季（1947–2026）</strong>。开启实时 ${esc(seasonLbl)} 即可纳入截至 ${esc(latestDate)} 的 ${completed} 场完赛数据。`
      : `Showing <strong>completed seasons only (1947–2026)</strong>. Toggle Live ${esc(seasonLbl)} ON to include ${completed} finalized games through ${esc(latestDate)}.`;
  }

  if (toggleBtn) {
    toggleBtn.textContent = STATE.includeLive
      ? L(`Live ${seasonLbl}: ON`, `实时 ${seasonLbl}: 开`)
      : L(`Live ${seasonLbl}: OFF`, `实时 ${seasonLbl}: 关`);
    toggleBtn.classList.toggle('btn-live-on', STATE.includeLive);
  }
  if (syncBtn) {
    syncBtn.disabled = isSyncing;
    syncBtn.textContent = isSyncing ? L('Syncing…', '同步中…') : t('btn_sync');
  }

  if (STATE.pillar === 'live' && STATE.pulse) {
    renderLivePanel();
  }
}

async function ensurePulseLoaded(forceRefresh = false) {
  if (!forceRefresh && STATE.pulse) return STATE.pulse;
  try {
    STATE.pulse = await fetchPulseTier0(forceRefresh);
    refreshDataFacade();
    renderRankingsLiveTicker();
    return STATE.pulse;
  } catch {
    return null;
  }
}

async function ensureAgingLoaded() {
  if (STATE.agingLoaded && STATE.aging) return STATE.aging;
  if (STATE.agingPromise) return STATE.agingPromise;
  STATE.agingPromise = fetchAgingTier3()
    .then((ag) => {
      STATE.aging = ag;
      STATE.agingLoaded = true;
      refreshDataFacade();
      return ag;
    })
    .catch(() => {
      STATE.agingPromise = null;
      return null;
    });
  return STATE.agingPromise;
}

function ensureAllSeasonsIndex() {
  if (!STATE.seasonsLoaded) return [];
  if (!STATE.allSeasons) {
    STATE.allSeasons = buildAllSeasonsIndex(STATE.ranked, STATE.weights || STATE.defaults, hasLivePlayoffs());
    refreshDataFacade();
  }
  return STATE.allSeasons;
}

async function fetchRankHistory(ver = '') {
  try {
    const r = await fetch(`data/rank_history.json?v=${encodeURIComponent(ver || Date.now())}`, { cache: 'no-store' });
    if (r.ok) STATE.rankHistory = await r.json();
  } catch {
    // Non-critical if absent
  }
}

async function ensureSeasonsLoaded() {
  if (STATE.seasonsLoaded) return true;
  if (STATE.seasonsPromise) return STATE.seasonsPromise;
  STATE.seasonsPromise = (async () => {
    if (!STATE.manifest) {
      const mResp = await fetch(`data/manifest.json?v=${encodeURIComponent(STATE.dataVersion || Date.now())}`, { cache: 'no-store' });
      if (!mResp.ok) throw new Error(`HTTP ${mResp.status} loading data/manifest.json`);
      STATE.manifest = await mResp.json();
    }
    await hydrateSeasonsChunks(STATE.manifest, STATE.byId);
    STATE.seasonsLoaded = true;
    STATE.allSeasons = null;
    STATE.sortedDimPools = buildPositionalDimPools(STATE.ranked);
    refreshDataFacade();
    // Boot off-main-thread Web Worker once full seasons are hydrated
    initComputeWorker(STATE.players, STATE.db?.meta || null, getLang());
    return true;
  })();
  try {
    return await STATE.seasonsPromise;
  } catch (err) {
    STATE.seasonsPromise = null;
    throw err;
  }
}

async function reloadDatabase(ver, fromAuto = false) {
  const bundle = await fetchInitialLeaderboardBundle(ver || Date.now());
  STATE.db = bundle.db;
  STATE.manifest = bundle.manifest;
  STATE.seasonsLoaded = bundle.seasonsLoaded;
  STATE.seasonsPromise = null;
  STATE.allSeasons = null;
  STATE.sortedDimPools = null;
  STATE.players = bundle.db.players;
  STATE.byId = new Map();
  for (const p of STATE.players) STATE.byId.set(p.id, p);
  if (bundle.hsMatrix) markHeadshotsHydrated(bundle.hsMatrix);
  STATE.dataVersion = bundle.db.meta?.live?.data_version || ver || STATE.dataVersion;
  await Promise.all([fetchRankHistory(STATE.dataVersion), ensurePulseLoaded(true)]);
  if (!STATE.seasonsLoaded) {
    await ensureSeasonsLoaded();
  } else {
    initComputeWorker(STATE.players, STATE.db.meta, getLang());
  }
  await recomputeAndRender();
  renderLiveStrip();
  if (fromAuto) {
    const c = bundle.db.meta?.live?.completed_games || 0;
    showToast(L(
      `NBA games finalized — rankings auto-updated (${c} games through ${bundle.db.meta?.live?.latest_game_date || 'today'}).`,
      `NBA 赛果已完赛 — 全历史榜单已自动更新（截至 ${bundle.db.meta?.live?.latest_game_date || '今日'} 共 ${c} 场）。`
    ));
  }
}

const IS_LOCAL_SYNC_SERVER =
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1'].includes(window.location.hostname) &&
  Boolean(window.location.port);
let localApiUnavailable = false;
let manualSyncSupported = false;

async function pollLiveStatus() {
  try {
    let resp = null;
    if (IS_LOCAL_SYNC_SERVER && !localApiUnavailable) {
      resp = await fetch('/api/status', { cache: 'no-store' }).catch(() => null);
      if (!resp || resp.status === 404 || resp.status === 405 || resp.status === 501) {
        localApiUnavailable = true;
        manualSyncSupported = false;
      }
    }
    if (!resp || !resp.ok) {
      resp = await fetch(`data/live_status.json?t=${Date.now()}`, { cache: 'no-store' });
    }
    if (!resp.ok) return;
    const st = await resp.json();
    if (st.capabilities && typeof st.capabilities.manual_sync === 'boolean') {
      manualSyncSupported = st.capabilities.manual_sync;
    }
    STATE.liveStatus = st;
    if (st.data_version && STATE.dataVersion && st.data_version > STATE.dataVersion) {
      await reloadDatabase(st.data_version, true);
    } else {
      if (!STATE.dataVersion && st.data_version) STATE.dataVersion = st.data_version;
      renderLiveStrip();
    }
  } catch {
    // Silent retry on next interval
  }
}

async function triggerManualSync() {
  if (STATE.syncing) return;
  STATE.syncing = true;
  renderLiveStrip();
  try {
    if (!IS_LOCAL_SYNC_SERVER || localApiUnavailable || !manualSyncSupported) {
      const resp = await fetch(`data/live_status.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const st = await resp.json();
      STATE.liveStatus = st;
      const c = st.completed_games || 0;
      const d = st.latest_game_date || '';
      if (st.data_version && st.data_version > STATE.dataVersion) {
        await reloadDatabase(st.data_version, false);
        showToast(L(`Loaded newer published NBA snapshot (${c} finals through ${d}).`, `已加载最新发布的 NBA 数据快照（截至 ${d} 共 ${c} 场完赛）。`));
      } else {
        showToast(L(`Already on the latest published NBA snapshot (${c} finals through ${d}).`, `当前已是最新发布的 NBA 数据快照（截至 ${d} 共 ${c} 场完赛）。`));
      }
      return;
    }
    const resp = await fetch('/api/sync', { method: 'POST' });
    if (!resp.ok) {
      const errJson = await resp.json().catch(() => ({}));
      throw new Error(errJson.error || `HTTP ${resp.status}`);
    }
    const payload = await resp.json();
    if (payload.status) STATE.liveStatus = payload.status;
    if (resp.status === 202 || payload.already_running) {
      showToast(L('Live NBA sync is already running in the background — rankings will refresh automatically once finished.', 'NBA 实时同步已在后台运行中 — 完成后榜单将自动刷新。'));
      return;
    }
    const newVer = payload.status?.data_version || Date.now();
    await reloadDatabase(newVer, false);
    const c = payload.status?.completed_games || 0;
    const d = payload.status?.latest_game_date || '';
    showToast(L(
      `Synced ${payload.status?.live_season_label || '2026-27'} live NBA data (${c} finals through ${d}) in ${payload.status?.elapsed_sec || '—'}s.`,
      `已同步 ${payload.status?.live_season_label || '2026-27'} 实时 NBA 数据（截至 ${d} 共 ${c} 场完赛，耗时 ${payload.status?.elapsed_sec || '—'} 秒）。`
    ));
  } catch (err) {
    showToast(L(`Live sync failed: ${err.message}.`, `实时同步失败：${err.message}。`), 6000);
  } finally {
    STATE.syncing = false;
    renderLiveStrip();
  }
}

function hasLivePlayoffs() {
  return Boolean(STATE.db?.meta?.live?.has_live_playoffs);
}

function activeMaxYear() {
  const liveEndYr = STATE.includeLive && STATE.db?.meta?.live?.season ? STATE.db.meta.live.season : completedSeason();
  return STATE.timeYear < liveEndYr ? STATE.timeYear : null;
}

function renderPoElevBadge(p) {
  if (!p._poElevQual || p._poElev === null || p._poElev === undefined) {
    return '<span style="color:var(--text-subtle)">–</span>';
  }
  const v = p._poElev;
  const cls = v >= 0.25 ? 'po-elev-up' : v <= -0.25 ? 'po-elev-dn' : 'po-elev-flat';
  const lbl = v >= 0.25 ? L('Playoff Riser', '季后赛硬汉') : v <= -0.25 ? L('Playoff Dip', '季后赛下滑') : L('Steady in PO', '季后赛稳定');
  return `<span class="po-elev ${cls}" title="${lbl} (${L('OLS PO residual across', '季后赛残差，累计')} ${Math.round(p._poMpEff)} ${L('PO min', '分钟')})">${v >= 0 ? '+' : ''}${v.toFixed(2)}</span>`;
}

const ALL_VIEWS = [
  'leaderboard', 'seasons', 'map', 'franchises',
  'live',
  'compare', 'multi', 'blind',
  'draft', 'sim5v5', 'trade', 'dynasty',
  'weightlab', 'whatif', 'essays', 'rules',
];

function markOtherViewsDirty() {
  for (const v of ALL_VIEWS) {
    if (v !== STATE.activeView) STATE.dirtyViews.add(v);
  }
}

function applyRankedResultAndPaint(ranked, benchmarks) {
  STATE.ranked = ranked;
  STATE.benchmarks = benchmarks;
  STATE.mcAudit = null;
  STATE.sortedDimPools = buildPositionalDimPools(ranked);
  STATE.allSeasons = null;
  refreshDataFacade();

  const inScope = new Set(STATE.ranked.map((p) => p.id));
  const [resolvedA, resolvedB] = resolveComparePairInScope(
    STATE.preferredCmpA,
    STATE.preferredCmpB,
    STATE.cmpA,
    STATE.cmpB,
    STATE.ranked
  );
  STATE.cmpA = resolvedA;
  STATE.cmpB = resolvedB;
  STATE.compareDock = (STATE.compareDock || []).filter((id) => id && inScope.has(id));

  markOtherViewsDirty();
  updateTopStatus();
  renderLiveStrip();
  renderCompareDock();
  syncUrlHash();

  // Render ONLY the currently active unified view (lazy dirty-flag architecture!)
  renderActiveView();
  STATE.dirtyViews.delete(STATE.activeView);

  if (STATE.dossierId && inScope.has(STATE.dossierId)) renderDossier(STATE.dossierId);
  else if (STATE.dossierId) closeDossier();
  if (STATE.cmdOpen) renderCmdResults();
}

async function recomputeAndRender() {
  const maxYr = activeMaxYear();
  // Instant <3ms hydration path before lazy seasons chunks finish downloading (default live weights only)
  if (!STATE.seasonsLoaded && isDefaultWeights() && STATE.includeLive && !maxYr && STATE.db?.benchmarks) {
    const fast = hydratePrecomputedPool(STATE.players, STATE.scope, STATE.db.benchmarks);
    applyRankedResultAndPaint(fast.ranked, fast.benchmarks);
    return;
  }
  await ensureSeasonsLoaded();
  const res = await computePoolAsync(
    STATE.players,
    STATE.byId,
    STATE.db?.meta || null,
    STATE.weights,
    STATE.scope,
    STATE.includeLive,
    hasLivePlayoffs(),
    maxYr
  );
  if (res.stale) return;
  applyRankedResultAndPaint(res.ranked, res.benchmarks);
}

let rafRecomputePending = false;
function scheduleRecompute() {
  if (rafRecomputePending) return;
  rafRecomputePending = true;
  requestAnimationFrame(() => {
    rafRecomputePending = false;
    recomputeAndRender();
  });
}

/* ===========================
   FLOATING 2–4 SLOT COMPARE DOCK
   =========================== */
const DOCK_LABELS = ['A', 'B', 'C', 'D'];
const DOCK_COLORS = ['#93C5FD', '#FCA5A5', '#FDE68A', '#6EE7B7'];

function pinBtnMeta(pid) {
  const idx = (STATE.compareDock || []).indexOf(pid);
  if (idx === 0) return { cls: 'pinned-a', label: 'A ✓' };
  if (idx === 1) return { cls: 'pinned-b', label: 'B ✓' };
  if (idx >= 2) return { cls: 'pinned-a', label: `${DOCK_LABELS[idx]} ✓` };
  return { cls: '', label: '+ VS' };
}

function pinPlayerToDock(pid) {
  if (!Array.isArray(STATE.compareDock)) STATE.compareDock = [];
  const idx = STATE.compareDock.indexOf(pid);
  if (idx >= 0) {
    STATE.compareDock.splice(idx, 1);
  } else if (STATE.compareDock.length < 4) {
    STATE.compareDock.push(pid);
  } else {
    STATE.compareDock[3] = pid;
  }
  renderCompareDock();
  if (STATE.activeView === 'leaderboard') renderLeaderboard();
  if (STATE.dossierId) renderDossier(STATE.dossierId);
  if (STATE.cmdOpen) renderCmdResults();
}

function renderCompareDock() {
  const dock = document.getElementById('compare-dock');
  if (!dock) return;
  const pinned = (STATE.compareDock || []).map((id) => STATE.byId.get(id)).filter(Boolean);
  if (!pinned.length || STATE.pillar === 'compare') {
    dock.hidden = true;
    return;
  }
  dock.hidden = false;
  const slotsHtml = pinned.map((p, idx) => `
    <span class="dock-slot ${idx === 1 ? 'slot-b' : ''}">
      ${renderAvatarHtml(p, { size: 'xs', accent: idx === 1 ? 'red' : 'blue' })}
      <strong class="num" style="color:${DOCK_COLORS[idx] || '#93C5FD'}">#${p._rank}</strong>
      ${esc(playerDisplayName(p))}
      <button class="dock-rm" data-slot="${idx}" title="${L('Remove', '移除')}">✕</button>
    </span>`).join('<span class="dock-vs">·</span>');

  const emptyHint = pinned.length === 1
    ? `<span class="dock-vs">VS</span><span class="dock-slot slot-b empty">${esc(t('dock_empty_b'))}</span>`
    : '';
  const goLabel = pinned.length >= 3
    ? L(`Compare ${pinned.length} Players →`, `开启 ${pinned.length} 人对比 →`)
    : t('dock_compare_now');

  dock.innerHTML = `
    ${slotsHtml}
    ${emptyHint}
    <button id="dock-btn-go" class="btn btn-sm btn-primary" ${pinned.length >= 2 ? '' : 'disabled'}>${esc(goLabel)}</button>
    <button id="dock-btn-clear" class="btn btn-sm" style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.2);color:#E2E8F0">${esc(t('dock_clear'))}</button>
  `;

  dock.querySelectorAll('.dock-rm').forEach((btn) =>
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.slot);
      STATE.compareDock.splice(idx, 1);
      renderCompareDock();
      if (STATE.activeView === 'leaderboard') renderLeaderboard();
      if (STATE.dossierId) renderDossier(STATE.dossierId);
    })
  );
  const goBtn = document.getElementById('dock-btn-go');
  if (goBtn) {
    goBtn.addEventListener('click', () => {
      if (pinned.length === 2) {
        STATE.cmpA = pinned[0].id;
        STATE.cmpB = pinned[1].id;
        STATE.preferredCmpA = pinned[0].id;
        STATE.preferredCmpB = pinned[1].id;
        navigateTo('compare', 'h2h');
      } else if (pinned.length >= 3) {
        STATE.multiSlots = pinned.slice(0, 4).map((p) => ({ id: p.id, ver: 'career' }));
        navigateTo('compare', 'multi');
      }
    });
  }
  const clrBtn = document.getElementById('dock-btn-clear');
  if (clrBtn) {
    clrBtn.addEventListener('click', () => {
      STATE.compareDock = [];
      renderCompareDock();
      if (STATE.activeView === 'leaderboard') renderLeaderboard();
      if (STATE.dossierId) renderDossier(STATE.dossierId);
    });
  }
}

/* ===========================
   GLOBAL COMMAND PALETTE (/ or CTRL+K)
   =========================== */
function openCmdPalette() {
  const bd = document.getElementById('cmd-backdrop');
  const inp = document.getElementById('cmd-input');
  if (!bd || !inp) return;
  if (!STATE.cmdOpen) {
    STATE.lastFocusedEl = document.activeElement;
    pushOverlayHistory('cmd');
  }
  STATE.cmdOpen = true;
  STATE.cmdIndex = 0;
  bd.classList.add('open');
  bd.setAttribute('aria-hidden', 'false');
  inp.value = '';
  renderCmdResults();
  setTimeout(() => inp.focus(), 10);
}

function closeCmdPalette(fromPop = false) {
  const bd = document.getElementById('cmd-backdrop');
  if (!bd) return;
  const wasOpen = STATE.cmdOpen;
  STATE.cmdOpen = false;
  bd.classList.remove('open');
  bd.setAttribute('aria-hidden', 'true');
  if (wasOpen && !fromPop) popOverlayHistoryIfActive('cmd');
  restoreLastFocus();
}

function renderCmdResults() {
  const inp = document.getElementById('cmd-input');
  const box = document.getElementById('cmd-results');
  if (!inp || !box) return;
  const q = inp.value.trim().toLowerCase();
  const matches = (q ? STATE.ranked.filter((p) => matchesPlayerQuery(p, q)) : STATE.ranked).slice(0, 12);
  STATE.cmdMatches = matches;
  if (STATE.cmdIndex >= matches.length) STATE.cmdIndex = 0;

  if (!matches.length) {
    box.innerHTML = `<div style="padding:18px;text-align:center;color:var(--text-subtle)">${L('No matching players in current scope.', '当前范围内未找到匹配球员。')}</div>`;
    return;
  }

  box.innerHTML = matches
    .map((p, i) => {
      const disp = playerDisplayName(p);
      const pin = pinBtnMeta(p.id);
      const effTo = p._to || p.to;
      return `
        <div class="cmd-item ${i === STATE.cmdIndex ? 'active' : ''}" data-pid="${esc(p.id)}" data-idx="${i}">
          <div style="display:flex;align-items:center;gap:10px;min-width:0">
            <span class="display-num" style="font-size:18px;font-weight:800;color:${p._rank === 1 ? 'var(--nba-red)' : 'var(--nba-blue)'};min-width:34px">#${p._rank}</span>
            ${renderAvatarHtml(p, { size: 'sm', ...activeAvatarContext() })}
            <div style="min-width:0">
              <div style="font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                ${esc(disp)}${isZh() && disp !== p.n ? ` <span style="font-size:11.5px;font-weight:500;color:var(--text-subtle)">${esc(p.n)}</span>` : ''}
              </div>
              <div style="font-size:11px;color:var(--text-subtle);font-family:var(--font-mono)">
                ${esc(p.pos)} · ${p.fr}–${String(effTo).slice(-2)} · ${p._rings}${L('R', '冠')} ${p._fmvp}FMVP ${p._mvp}MVP
              </div>
            </div>
          </div>
          <div class="cmd-item-actions">
            <span class="psi-pill" style="font-size:15px;min-width:48px">${p._psi.toFixed(1)}</span>
            <button class="btn btn-sm btn-pin-vs ${pin.cls} cmd-pin" data-pid="${esc(p.id)}" type="button">${pin.label}</button>
          </div>
        </div>`;
    })
    .join('');

  box.querySelectorAll('.cmd-item').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('.cmd-pin')) return;
      closeCmdPalette();
      openDossier(row.dataset.pid);
    });
  });
  box.querySelectorAll('.cmd-pin').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      pinPlayerToDock(btn.dataset.pid);
    });
  });
}

/* ===========================
   VIEW 1: LEADERBOARD
   =========================== */
function getFilteredPlayers() {
  const q = STATE.search.trim().toLowerCase();
  const list = STATE.ranked.filter((p) => {
    if ((p._sn || p.sn) < STATE.minSeasons) return false;
    if (STATE.status === 'active' && !p.act) return false;
    if (STATE.status === 'retired' && p.act) return false;
    if (STATE.pos !== 'all' && posBucket(p.pos) !== STATE.pos) return false;
    if (STATE.era === 'aba' && !p.aba) return false;
    if (STATE.era === 'pre76' && p.pm === 1) return false;
    if (!['all', 'aba', 'pre76'].includes(STATE.era)) {
      const mid = (p.fr + (p._to || p.to)) / 2;
      if (STATE.era === '1980s' && !(mid >= 1975 && mid < 1990)) return false;
      if (STATE.era === '1990s' && !(mid >= 1990 && mid < 2000)) return false;
      if (STATE.era === '2000s' && !(mid >= 2000 && mid < 2010)) return false;
      if (STATE.era === '2010s' && !(mid >= 2010 && mid < 2020)) return false;
      if (STATE.era === '2020s' && !(mid >= 2020)) return false;
    }
    if (q) {
      if (!matchesPlayerQuery(p, q)) return false;
    }
    return true;
  });

  const k = STATE.sortKey;
  const dir = STATE.sortDir;
  list.sort((a, b) => {
    if (k === '_poElev') {
      const qa = a._poElevQual ? a._poElev : (dir > 0 ? 999 : -999);
      const qb = b._poElevQual ? b._poElev : (dir > 0 ? 999 : -999);
      return (qa - qb) * dir;
    }
    const va = a[k];
    const vb = b[k];
    if (typeof va === 'string') return va.localeCompare(vb) * dir;
    return ((va || 0) - (vb || 0)) * dir;
  });
  return list;
}

function activeAvatarContext() {
  const maxYr = activeMaxYear();
  if (maxYr) return { maxYear: maxYr };
  const eraRanges = {
    '2000s': [2000, 2009],
    '2010s': [2010, 2019],
    '2020s': [2020, 2029],
  };
  if (eraRanges[STATE.era]) return { decade: eraRanges[STATE.era] };
  return {};
}

function renderPodium(filtered) {
  const el = document.getElementById('lb-podium');
  if (!el) return false;
  if (STATE.page !== 1 || STATE.search.trim() || filtered.length < 3) {
    el.hidden = true;
    el.innerHTML = '';
    return false;
  }
  el.hidden = false;
  const top3 = filtered.slice(0, 3);
  const abShare = STATE.weights.ability_share;
  const hnShare = STATE.weights.honors_share;
  const avCtx = activeAvatarContext();
  el.innerHTML = `
    <div class="podium-grid">
      ${top3
        .map((p, idx) => {
          const effTo = p._to || p.to;
          const effSn = p._sn || p.sn;
          const abPctW = Math.max(0, Math.min(100, p._ab * abShare));
          const hnPctW = Math.max(0, Math.min(100 - abPctW, p._hn * hnShare));
          const pin = pinBtnMeta(p.id);
          const tmsHtml = Array.isArray(p.tms) && p.tms.length
            ? `<span class="team-lineage-logos" style="gap:3px;margin-right:3px" title="${esc(p.tms.join(' · '))}">${p.tms.slice(0, 3).map((tc) => renderTeamLogoHtml(tc, { size: 'xs' })).join('')}</span>`
            : '';
          const tier = getPlayerCardTier(p._psi);
          return `
            <div class="podium-card holo-card tier-${tier.id} ${idx === 0 ? 'rank-1' : ''}" data-pid="${esc(p.id)}" role="button" tabindex="0" aria-label="${esc(playerDisplayName(p))} #${idx + 1} PSI ${p._psi.toFixed(2)}">
              <div class="podium-top">
                <div class="podium-rank">#${idx + 1}${STATE.sortKey !== '_rank' ? `<span style="font-size:12px;color:var(--text-subtle);margin-left:5px;font-family:var(--font-mono)">(${L('PSI', '总榜')} #${p._rank})</span>` : ''} <span class="rarity-ribbon" style="margin-left:6px;vertical-align:middle">${esc(L(tier.shortEn, tier.shortZh))}</span></div>
                <div>
                  <div class="podium-psi">${p._psi.toFixed(2)}</div>
                  <div class="podium-psi-lbl">${L('PSI SCORE', '综合 PSI')}</div>
                </div>
              </div>
              <div class="podium-id-row">
                ${renderAvatarHtml(p, { size: 'md', accent: idx === 0 ? 'gold' : 'blue', priority: true, ...avCtx })}
                <div class="podium-id-body">
                  <div class="podium-name">
                    <span>${esc(playerDisplayName(p))}</span>
                    ${STATE.includeLive && p._hasLive && !activeMaxYear() ? `<span class="tag tag-live">${L('LIVE', '实时')}</span>` : ''}
                    ${p.pm === 0 ? `<span class="tag tag-pre">${L('PRE-76', '合并前')}</span>` : ''}
                  </div>
                  <div class="podium-meta" style="margin-bottom:0">${tmsHtml}${esc(p.pos)} · ${p.fr}–${String(effTo).slice(-2)} (${effSn}${L('y', '季')}) · ${p.ppg.toFixed(1)} / ${p.rpg.toFixed(1)} / ${p.apg.toFixed(1)}</div>
                </div>
              </div>
              <div class="podium-split-bar" title="${L('Ability', '实力')} ${p._ab.toFixed(1)} (${Math.round(abShare * 100)}%) · ${L('Honors', '荣誉')} ${p._hn.toFixed(1)} (${Math.round(hnShare * 100)}%)">
                <span class="podium-split-ab" style="width:${abPctW.toFixed(1)}%"></span>
                <span class="podium-split-hn" style="width:${hnPctW.toFixed(1)}%"></span>
              </div>
              <div class="podium-scale-note">
                <span>${Math.round(abShare * 100)}% ${L('AB', '实力')} · ${Math.round(hnShare * 100)}% ${L('HN', '荣誉')}</span>
                <span>0–100 ${L('scale', '满分')}</span>
              </div>
              <div class="podium-foot">
                <span class="num">
                  <strong style="color:var(--nba-blue)">${L('AB', '实')} ${p._ab.toFixed(1)}</strong> ·
                  <strong style="color:var(--nba-red)">${L('HN', '荣')} ${p._hn.toFixed(1)}</strong> ·
                  ${p._rings}${L('R', '冠')} ${p._fmvp}F ${p._mvp}M
                </span>
                <button class="btn btn-sm btn-pin-vs ${pin.cls}" data-pid="${esc(p.id)}" type="button">${pin.label}</button>
              </div>
            </div>`;
        })
        .join('')}
    </div>
  `;

  el.querySelectorAll('.podium-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.btn-pin-vs')) return;
      playSfx('click');
      openDossier(card.dataset.pid);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        playSfx('click');
        openDossier(card.dataset.pid);
      }
    });
  });
  bindHoloCards(el, '.holo-card');
  el.querySelectorAll('.btn-pin-vs').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      pinPlayerToDock(btn.dataset.pid);
    });
  });
  return true;
}

function resetAllLeaderboardFilters() {
  STATE.search = '';
  STATE.era = 'all';
  STATE.pos = 'all';
  STATE.status = 'all';
  STATE.minSeasons = 1;
  STATE.page = 1;
  const sEl = document.getElementById('f-search'); if (sEl) sEl.value = '';
  const eEl = document.getElementById('f-era'); if (eEl) eEl.value = 'all';
  const pEl = document.getElementById('f-pos'); if (pEl) pEl.value = 'all';
  const stEl = document.getElementById('f-status'); if (stEl) stEl.value = 'all';
  const msEl = document.getElementById('f-minseasons'); if (msEl) msEl.value = '1';
  updateFilterBadge();
  renderLeaderboard();
}

function renderActiveFilterChips() {
  const wrap = document.getElementById('active-filter-chips');
  if (!wrap) return;
  const chips = [];
  if (STATE.search.trim()) {
    chips.push({ key: 'search', label: `${L('Search', '搜索')}: "${STATE.search.trim()}"` });
  }
  if (STATE.era !== 'all') {
    const sel = document.getElementById('f-era');
    const txt = sel?.options?.[sel.selectedIndex]?.text || STATE.era;
    chips.push({ key: 'era', label: `${L('Era', '时代')}: ${txt}` });
  }
  if (STATE.pos !== 'all') {
    const sel = document.getElementById('f-pos');
    const txt = sel?.options?.[sel.selectedIndex]?.text || STATE.pos;
    chips.push({ key: 'pos', label: `${L('Pos', '位置')}: ${txt}` });
  }
  if (STATE.status !== 'all') {
    const sel = document.getElementById('f-status');
    const txt = sel?.options?.[sel.selectedIndex]?.text || STATE.status;
    chips.push({ key: 'status', label: `${L('Status', '状态')}: ${txt}` });
  }
  if (STATE.minSeasons > 1) {
    chips.push({ key: 'minSeasons', label: L(`Min ${STATE.minSeasons}+ Seasons`, `至少 ${STATE.minSeasons} 季`) });
  }

  if (!chips.length) {
    wrap.hidden = true;
    wrap.innerHTML = '';
    return;
  }
  wrap.hidden = false;
  wrap.innerHTML = `
    ${chips.map((c) => `<button type="button" class="filter-chip" data-fchip="${c.key}">${esc(c.label)} <span>✕</span></button>`).join('')}
    <button type="button" class="filter-chip-clear" id="btn-clear-filter-chips">${L('Reset All', '清空筛选')}</button>
  `;
  wrap.querySelectorAll('.filter-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.fchip;
      if (k === 'search') { STATE.search = ''; const el = document.getElementById('f-search'); if (el) el.value = ''; }
      if (k === 'era') { STATE.era = 'all'; const el = document.getElementById('f-era'); if (el) el.value = 'all'; }
      if (k === 'pos') { STATE.pos = 'all'; const el = document.getElementById('f-pos'); if (el) el.value = 'all'; }
      if (k === 'status') { STATE.status = 'all'; const el = document.getElementById('f-status'); if (el) el.value = 'all'; }
      if (k === 'minSeasons') { STATE.minSeasons = 1; const el = document.getElementById('f-minseasons'); if (el) el.value = '1'; }
      STATE.page = 1;
      updateFilterBadge();
      renderLeaderboard();
    });
  });
  const clr = document.getElementById('btn-clear-filter-chips');
  if (clr) clr.addEventListener('click', resetAllLeaderboardFilters);
}

function renderLeaderboard() {
  renderActiveFilterChips();
  const filtered = getFilteredPlayers();
  const podiumShown = renderPodium(filtered);
  const totalPages = Math.max(1, Math.ceil(filtered.length / STATE.pageSize));
  if (STATE.page > totalPages) STATE.page = totalPages;
  const start = (STATE.page - 1) * STATE.pageSize;
  // Deduplicate Top 3 on Page 1 when Podium is visible (table begins cleanly at #4)
  const tableStart = podiumShown && STATE.page === 1 ? 3 : start;
  const slice = filtered.slice(tableStart, start + STATE.pageSize);

  const scopeName = STATE.scope === 'alltime' ? L('all-time NBA/ABA/BAA', '全历史 NBA/ABA/BAA') : L('post-merger NBA', '合并后 NBA');
  document.getElementById('lb-count-label').textContent = isZh()
    ? `当前显示 ${filtered.length.toLocaleString()} / ${STATE.ranked.length.toLocaleString()} 名${scopeName}球员`
    : `Showing ${filtered.length.toLocaleString()} of ${STATE.ranked.length.toLocaleString()} ${scopeName} players`;
  document.getElementById('pg-info').textContent = isZh()
    ? `第 ${STATE.page} / ${totalPages} 页（第 ${filtered.length ? start + 1 : 0}–${Math.min(start + STATE.pageSize, filtered.length)} 名）`
    : `Page ${STATE.page} of ${totalPages} (${filtered.length ? start + 1 : 0}–${Math.min(start + STATE.pageSize, filtered.length)})`;
  document.getElementById('pg-prev').disabled = STATE.page <= 1;
  document.getElementById('pg-next').disabled = STATE.page >= totalPages;

  const isCustom = !isDefaultWeights();
  const isTimeSliced = Boolean(activeMaxYear());
  const avCtx = activeAvatarContext();
  const tbody = document.getElementById('lb-tbody');
  if (!filtered.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="15" style="white-space:normal">
          <div class="empty-state-card">
            <div class="empty-state-title">${L('No Players Match These Filters', '当前筛选条件下暂无匹配球员')}</div>
            <div class="empty-state-sub">${L('Try broadening your era, position, status, or search term.', '请放宽时代、位置、状态或搜索词，或一键重置所有筛选条件。')}</div>
            <button id="btn-empty-reset" class="btn btn-sm btn-primary" type="button">${L('Reset All Filters', '重置所有筛选条件')}</button>
          </div>
        </td>
      </tr>`;
    const rBtn = document.getElementById('btn-empty-reset');
    if (rBtn) rBtn.addEventListener('click', resetAllLeaderboardFilters);
    return;
  }
  tbody.innerHTML = slice
    .map((p) => {
      let deltaHtml = '';
      if (!isTimeSliced && isCustom && p._delta !== 0) {
        const cls = p._delta > 0 ? 'delta-up' : 'delta-dn';
        deltaHtml = `<span class="delta ${cls}" title="${esc(L('Shift vs. Default PSI v1.4', '相对 PSI v1.4 默认排名的变动'))}">${p._delta > 0 ? '▲' + p._delta : '▼' + Math.abs(p._delta)}</span>`;
      } else if (!isTimeSliced && !isCustom && STATE.includeLive && STATE.scope === 'alltime' && p._hasLive) {
        if (p.rc === 0) {
          deltaHtml = `<span class="delta delta-up" title="${esc(L('2026-27 NBA Rookie', '2026–27 赛季 NBA 新秀'))}">${L('NEW', '新秀')}</span>`;
        } else if (p.rc > 0 && p.rc !== p._rank) {
          const ldiff = p.rc - p._rank;
          const cls = ldiff > 0 ? 'delta-up' : 'delta-dn';
          deltaHtml = `<span class="delta ${cls}" title="${esc(L('2026-27 Provisional Shift vs. Completed Through 2025-26', '纳入 2026–27 实时赛季后相对截至 2025–26 完赛排名的变动'))}">${ldiff > 0 ? '▲' + ldiff : '▼' + Math.abs(ldiff)}</span>`;
        }
      }
      const mcRec = STATE.mcAudit?.byId?.get(p.id);
      const mcHtml = mcRec
        ? `<span class="tag-mc" title="${esc(L(`90% Monte Carlo Rank Interval across ${STATE.mcAudit.runs} ±20% weight perturbations (Median #${mcRec.med})`, `${STATE.mcAudit.runs} 轮 ±20% 权重扰动下的 90% 排名置信区间（中位数 #${mcRec.med}）`))}">#${mcRec.p05}–${mcRec.p95}</span>`
        : '';
      const abBar = Math.max(0, Math.min(100, p._ab));
      const hnBar = Math.max(0, Math.min(100, p._hn));
      const effTo = p._to || p.to;
      const effSn = p._sn || p.sn;
      const statusTag = isTimeSliced
        ? (effTo === STATE.timeYear ? `<span class="tag tag-act">${L('ACT', '现役')}</span>` : '')
        : (STATE.includeLive && p._hasLive)
          ? `<span class="tag tag-live" title="${L('Includes provisional live 2026-27 stats', '含 2026–27 试运行实时数据')}">${L('LIVE', '实时')}</span>`
          : (p.act ? `<span class="tag tag-act">${L('ACT', '现役')}</span>` : '');
      const pin = pinBtnMeta(p.id);
      const hnSub = (p._rings || p._fmvp || p._mvp)
        ? `${p._rings}${L('R', '冠')} · ${p._fmvp}F · ${p._mvp}M`
        : '–';
      return `
        <tr data-pid="${esc(p.id)}" tabindex="0" class="${STATE.dossierId === p.id ? 'selected-row' : ''}">
          <td>
            <div class="rk-stack">
              <span class="rk-main">#${p._rank}</span>
              ${(deltaHtml || mcHtml) ? `<span class="rk-sub">${deltaHtml}${mcHtml}</span>` : ''}
            </div>
          </td>
          <td>
            <div class="player-row-flex">
              ${renderAvatarHtml(p, { size: 'sm', priority: p._rank <= 15, ...avCtx })}
              <div class="player-cell">
                <div class="player-name-row">
                  <span>${esc(playerDisplayName(p))}</span>
                  ${p.pm === 0 ? `<span class="tag tag-pre">${L('PRE-76', '合并前')}</span>` : ''}
                  ${p.aba ? '<span class="tag tag-aba">ABA</span>' : ''}
                  ${statusTag}
                </div>
                <div class="player-sub-row">${Array.isArray(p.tms) && p.tms.length ? `<span class="team-lineage-logos" style="gap:3px;margin-right:3px" title="${esc(p.tms.join(' · '))}">${p.tms.slice(0, 3).map((tc) => renderTeamLogoHtml(tc, { size: 'xs' })).join('')}</span>` : ''}${esc(p.pos)} · ${p.fr}–${String(effTo).slice(-2)} (${effSn}${L('y', '季')})</div>
                <div class="player-mobile-stats num"><span style="color:var(--nba-blue)">${L('AB', '实')} ${p._ab.toFixed(0)}</span> · <span style="color:var(--nba-red)">${L('HN', '荣')} ${p._hn.toFixed(0)}</span>${p._rings ? ` · ${p._rings}${L('R', '冠')}` : ''}</div>
              </div>
            </div>
          </td>
          <td class="num col-detail" style="color:var(--text-muted)">${p.fr}–${String(effTo).slice(-2)} <span style="font-size:11px;color:var(--text-subtle)">(${effSn}${L('y', '季')})</span></td>
          <td class="r num"><span class="psi-pill">${p._psi.toFixed(2)}</span></td>
          <td class="r num">
            <div class="metric-stack">
              <div class="bar-cell">
                <div class="mini-bar mini-bar-ab"><span style="width:${abBar.toFixed(0)}%"></span></div>
                <strong>${p._ab.toFixed(1)}</strong>
              </div>
              <span class="metric-sub">${L('Prm', '峰')} ${p._pk.toFixed(0)} · ${L('Lon', '累')} ${p._cm.toFixed(0)}</span>
            </div>
          </td>
          <td class="r num col-detail">${p._pk.toFixed(1)}</td>
          <td class="r num col-detail">${p._cm.toFixed(1)}</td>
          <td class="r num col-detail">${p._mn.toFixed(1)}</td>
          <td class="r num">${renderPoElevBadge(p)}</td>
          <td class="r num">
            <div class="metric-stack">
              <div class="bar-cell">
                <div class="mini-bar mini-bar-hn"><span style="width:${hnBar.toFixed(0)}%"></span></div>
                <strong>${p._hn.toFixed(1)}</strong>
              </div>
              <span class="metric-sub">${hnSub}</span>
            </div>
          </td>
          <td class="r num col-detail">${p._rings || '–'}</td>
          <td class="r num col-detail">${p._fmvp || '–'}</td>
          <td class="r num col-detail">${p._mvp || '–'}</td>
          <td class="r num" style="color:var(--text-muted)">${p.ppg.toFixed(1)} / ${p.rpg.toFixed(1)} / ${p.apg.toFixed(1)}</td>
          <td class="r">
            <button class="btn btn-sm btn-pin-vs ${pin.cls}" data-pid="${esc(p.id)}" type="button" title="${L('Pin to Floating Compare Dock', '固定到底部双槽对比栏')}">${pin.label}</button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('tr').forEach((tr, rowIdx) => {
    if (rowIdx === STATE.kbRowIndex) tr.classList.add('kb-focus');
    tr.addEventListener('focus', () => {
      STATE.kbRowIndex = rowIdx;
      tbody.querySelectorAll('tr').forEach((r, i) => r.classList.toggle('kb-focus', i === rowIdx));
    });
    tr.addEventListener('click', (e) => {
      if (e.target.closest('.btn-pin-vs')) return;
      STATE.kbRowIndex = rowIdx;
      openDossier(tr.dataset.pid);
    });
  });
  tbody.querySelectorAll('.btn-pin-vs').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      pinPlayerToDock(btn.dataset.pid);
    });
  });
}

function updateLeaderboardKbFocus(delta) {
  const rows = [...document.querySelectorAll('#lb-tbody tr[data-pid]')];
  if (!rows.length) return;
  const activeRow = document.activeElement?.closest?.('#lb-tbody tr[data-pid]');
  if (activeRow) {
    const activeIdx = rows.indexOf(activeRow);
    if (activeIdx >= 0) STATE.kbRowIndex = activeIdx;
  }
  if (STATE.kbRowIndex < 0) STATE.kbRowIndex = delta > 0 ? 0 : rows.length - 1;
  else STATE.kbRowIndex = Math.max(0, Math.min(rows.length - 1, STATE.kbRowIndex + delta));
  rows.forEach((tr, i) => tr.classList.toggle('kb-focus', i === STATE.kbRowIndex));
  rows[STATE.kbRowIndex]?.focus({ preventScroll: true });
  rows[STATE.kbRowIndex]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ===========================
   UNIVERSAL 4-TAB SLIDE-OVER PLAYER PROFILE DRAWER (views_dossier.js)
   =========================== */
async function openDossier(pid, tab = null) {
  if (!pid || !STATE.byId.has(pid)) return;
  const wasOpen = Boolean(STATE.dossierId);
  STATE.dossierId = pid;
  if (tab && ['overview', 'honors', 'twins', 'seasons'].includes(tab)) {
    STATE.dossierTab = tab;
  }
  if (!wasOpen) {
    STATE.lastFocusedEl = document.activeElement;
    pushOverlayHistory('dossier', { pid });
  } else {
    try {
      if (window.history?.state?.psiOverlay === 'dossier') {
        window.history.replaceState({
          psiOverlay: 'dossier',
          pillar: STATE.pillar,
          tab: STATE.pillarTab[STATE.pillar],
          view: STATE.activeView,
          pid,
        }, '');
      }
    } catch { /* ignore */ }
  }
  const bd = document.getElementById('dossier-backdrop');
  const drawerEl = document.getElementById('dossier-drawer');
  if (drawerEl) drawerEl.classList.toggle('is-expanded', Boolean(STATE.dossierExpanded));
  bd.classList.add('open');
  bd.setAttribute('aria-hidden', 'false');
  if (!STATE.seasonsLoaded) {
    const el = document.getElementById('dossier-content');
    if (el) el.innerHTML = `<div style="padding:36px 24px;color:var(--text-muted)">${L('Loading full season-by-season career log…', '正在加载完整逐季档案…')}</div>`;
    await ensureSeasonsLoaded();
    if (STATE.dossierId !== pid) return;
  }
  if (STATE.dossierTab === 'twins' && !STATE.agingLoaded) {
    ensureAgingLoaded().then(() => {
      if (STATE.dossierId === pid && STATE.dossierTab === 'twins') renderDossier(pid);
    });
  }
  renderDossier(pid);
  syncUrlHash();
  if (!wasOpen) setTimeout(() => document.getElementById('dos-btn-close')?.focus(), 15);
  if (STATE.activeView === 'leaderboard') renderLeaderboard();
}

function closeDossier(fromPop = false) {
  const wasOpen = Boolean(STATE.dossierId);
  STATE.dossierId = null;
  const bd = document.getElementById('dossier-backdrop');
  bd.classList.remove('open');
  bd.setAttribute('aria-hidden', 'true');
  if (wasOpen && !fromPop) popOverlayHistoryIfActive('dossier');
  syncUrlHash();
  if (STATE.activeView === 'leaderboard') renderLeaderboard();
  restoreLastFocus();
}

function stepDossierRank(delta) {
  if (!STATE.dossierId || !STATE.ranked.length) return;
  const idx = STATE.ranked.findIndex((x) => x.id === STATE.dossierId);
  if (idx < 0) return;
  const next = STATE.ranked[idx + delta];
  if (next) openDossier(next.id);
}

function renderDossier(pid) {
  const drawerEl = document.getElementById('dossier-drawer');
  if (drawerEl) drawerEl.classList.toggle('is-expanded', Boolean(STATE.dossierExpanded));
  renderDossierView(document.getElementById('dossier-content'), pid, STATE, {
    activeMaxYear,
    hasLivePlayoffs,
    pinBtnMeta,
    closeDossier: () => closeDossier(),
    toggleExpand: () => {
      STATE.dossierExpanded = !STATE.dossierExpanded;
      if (drawerEl) drawerEl.classList.toggle('is-expanded', STATE.dossierExpanded);
      renderDossier(pid);
      syncUrlHash();
    },
    stepDossierRank,
    pinPlayerToDock,
    openShareCard: (p) => openPlayerShareCard(p, STATE.dossierTab === 'twins' ? 'scout' : 'dossier'),
    copyDeepLink: () => copyCurrentDeepLink(),
    openPlayer: (targetPid, ptab = 'overview') => openDossier(targetPid, ptab),
    openCompare: (aId, bId) => {
      STATE.cmpA = aId;
      STATE.cmpB = bId;
      STATE.preferredCmpA = aId;
      STATE.preferredCmpB = bId;
      closeDossier();
      navigateTo('compare', 'h2h');
    },
    sendToSim: (p) => {
      const slotIdx = pickPrimarySlotIndex(p);
      STATE.sim5v5.subtab = 'matchup';
      STATE.sim5v5.activePreset = '';
      STATE.sim5v5.teamA[slotIdx] = { id: p.id, ver: 'prime' };
      STATE.sim5v5.teamANamePair = [
        `${playerDisplayNameLang(p, 'en')}'s Squad`,
        `${playerDisplayNameLang(p, 'zh')} 领衔蓝队`,
      ];
      STATE.sim5v5.teamAName = L(STATE.sim5v5.teamANamePair[0], STATE.sim5v5.teamANamePair[1]);
      STATE.sim5v5.lastSeries = null;
      STATE.sim5v5.lastMC = null;
      closeDossier();
      navigateTo('arena', 'matchup');
      showToast(L(`Placed ${playerDisplayName(p)} (${SLOTS_5V5[slotIdx]}) into Arena 8v8 Team A!`, `已将 ${playerDisplayName(p)}（${SLOTS_5V5[slotIdx]}）放入竞技场 8v8 蓝队！`));
    },
    cloneToWhatIf: (targetPid) => {
      clonePlayerIntoWhatIf(targetPid);
      closeDossier();
      navigateTo('studio', 'whatif');
    },
    onTabChange: (dtab, targetPid) => {
      STATE.dossierTab = dtab;
      if (dtab === 'twins' && !STATE.agingLoaded) {
        ensureAgingLoaded().then(() => {
          if (STATE.dossierId === targetPid && STATE.dossierTab === 'twins') renderDossier(targetPid);
        });
      }
      renderDossier(targetPid);
      syncUrlHash();
    },
  });
}

/* ===========================
   VIEW 2: HEAD-TO-HEAD COMPARE
   =========================== */
function setupAutocomplete(inputEl, listEl, onPick) {
  const showMatches = () => {
    const q = inputEl.value.trim().toLowerCase();
    const matches = (q
      ? STATE.ranked.filter((p) => matchesPlayerQuery(p, q))
      : STATE.ranked
    ).slice(0, 12);
    listEl.innerHTML = matches
      .map(
        (p) => `
        <div class="autocomplete-item" data-pid="${esc(p.id)}">
          <span><strong>#${p._rank}</strong> ${esc(playerDisplayName(p))} <span style="color:var(--text-subtle);font-size:11.5px">(${p.fr}–${String(p.to).slice(-2)})</span></span>
          <span class="num" style="color:var(--accent);font-weight:700">${p._psi.toFixed(1)}</span>
        </div>`
      )
      .join('');
    listEl.classList.add('open');
    listEl.querySelectorAll('.autocomplete-item').forEach((item) => {
      item.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const pid = item.dataset.pid;
        listEl.classList.remove('open');
        onPick(pid);
      });
    });
  };
  inputEl.addEventListener('focus', showMatches);
  inputEl.addEventListener('input', showMatches);
  inputEl.addEventListener('blur', () => setTimeout(() => listEl.classList.remove('open'), 120));
}

function buildH2HPresetsUI() {
  const h2hEl = document.getElementById('h2h-presets');
  if (!h2hEl) return;
  h2hEl.innerHTML = H2H_MATCHUPS.map(
    ([enLbl, zhLbl, a, b]) => `<button class="chip" data-a="${a}" data-b="${b}">${esc(L(enLbl, zhLbl))}</button>`
  ).join('');
  h2hEl.querySelectorAll('.chip').forEach((c) =>
    c.addEventListener('click', () => {
      const pA = STATE.byId.get(c.dataset.a);
      const pB = STATE.byId.get(c.dataset.b);
      if (STATE.scope === 'postmerger' && ((pA && pA.pm === 0) || (pB && pB.pm === 0))) {
        setScope('alltime');
      }
      STATE.cmpA = c.dataset.a;
      STATE.cmpB = c.dataset.b;
      STATE.preferredCmpA = c.dataset.a;
      STATE.preferredCmpB = c.dataset.b;
      renderCompare();
    })
  );
}

function renderCompare() {
  if (!STATE.seasonsLoaded) {
    const body = document.getElementById('compare-body');
    if (body) body.innerHTML = `<div class="panel-card" style="padding:28px;text-align:center;color:var(--text-muted)">${L('Loading career arcs & radar data…', '正在加载生涯曲线与雷达数据…')}</div>`;
    ensureSeasonsLoaded().then(() => { if (STATE.activeView === 'compare') renderCompare(); });
    return;
  }
  const pA = STATE.byId.get(STATE.cmpA) || STATE.ranked[0];
  const pB = STATE.byId.get(STATE.cmpB) || STATE.ranked[1];
  const nA = playerDisplayName(pA);
  const nB = playerDisplayName(pB);
  document.getElementById('cmp-input-a').value = nA;
  document.getElementById('cmp-input-b').value = nB;
  const bA = document.getElementById('cmp-badge-a');
  const bB = document.getElementById('cmp-badge-b');
  if (bA) bA.textContent = `#${pA._rank} · ${pA._psi.toFixed(2)} PSI`;
  if (bB) bB.textContent = `#${pB._rank} · ${pB._psi.toFixed(2)} PSI`;
  document.querySelectorAll('#h2h-presets .chip').forEach((c) => {
    const match = (c.dataset.a === pA.id && c.dataset.b === pB.id) || (c.dataset.a === pB.id && c.dataset.b === pA.id);
    c.classList.toggle('active', match);
  });

  const maxYr = activeMaxYear();
  const { aVals: aValsA } = computeSeasonAbilityRaw(pA.s, STATE.weights, pA.act === 1, STATE.includeLive, hasLivePlayoffs(), maxYr);
  const { aVals: aValsB } = computeSeasonAbilityRaw(pB.s, STATE.weights, pB.act === 1, STATE.includeLive, hasLivePlayoffs(), maxYr);

  const radarSvg = renderRadarSVG(
    [
      { label: nA, dims: pA.pd, stroke: '#1D428A', fill: 'rgba(29, 66, 138, 0.16)' },
      { label: nB, dims: pB.pd, stroke: '#C8102E', fill: 'rgba(200, 16, 46, 0.16)' },
    ],
    280
  );
  const arcSvg = renderDualTrajectorySVG(nA, aValsA, nB, aValsB, 680, 225);

  const cmpWin = (va, vb, lowerBetter = false) =>
    va === vb ? 'T' : (lowerBetter ? va < vb : va > vb) ? 'A' : 'B';

  const peA = pA._poElevQual ? pA._poElev : null;
  const peB = pB._poElevQual ? pB._poElev : null;
  const peWin = peA !== null && peB !== null ? cmpWin(peA, peB) : 'T';

  const rows = [
    [L('Overall Rank', '综合历史排名'), `#${pA._rank}`, `#${pB._rank}`, cmpWin(pA._rank, pB._rank, true)],
    [L('Total PSI Score', '综合 PSI 总分'), pA._psi.toFixed(2), pB._psi.toFixed(2), cmpWin(pA._psi, pB._psi)],
    [L('Ability Index', '球场硬实力指数'), pA._ab.toFixed(1), pB._ab.toFixed(1), cmpWin(pA._ab, pB._ab)],
    [L('  · 7-Yr Prime Kernel', '  · 7年巅峰核'), pA._pk.toFixed(1), pB._pk.toFixed(1), cmpWin(pA._pk, pB._pk)],
    [L('  · Career Longevity', '  · 生涯累积'), pA._cm.toFixed(1), pB._cm.toFixed(1), cmpWin(pA._cm, pB._cm)],
    [L('  · Bayesian Consistency', '  · 贝叶斯稳定性'), pA._mn.toFixed(1), pB._mn.toFixed(1), cmpWin(pA._mn, pB._mn)],
    [L('Playoff Elevation (OLS)', '季后赛跃升值 (OLS)'), peA !== null ? `${peA >= 0 ? '+' : ''}${peA.toFixed(2)} SD` : '–', peB !== null ? `${peB >= 0 ? '+' : ''}${peB.toFixed(2)} SD` : '–', peWin],
    [L('Honors Index', '官方荣誉指数'), pA._hn.toFixed(1), pB._hn.toFixed(1), cmpWin(pA._hn, pB._hn)],
    [L('  · Avail×Era Honor Points', '  · 时代校准荣誉原始分'), pA._hraw.toFixed(1), pB._hraw.toFixed(1), cmpWin(pA._hraw, pB._hraw)],
    [L('Championships (NBA+ABA)', '总冠军数（NBA+ABA）'), pA._rings, pB._rings, cmpWin(pA._rings, pB._rings)],
    [L('Finals / ABA Playoff MVP', '总决赛 / ABA 季后赛 MVP'), pA._fmvp, pB._fmvp, cmpWin(pA._fmvp, pB._fmvp)],
    [L('Regular Season MVP', '常规赛 MVP'), pA._mvp, pB._mvp, cmpWin(pA._mvp, pB._mvp)],
    [L('DPOY', '最佳防守球员 (DPOY)'), pA.h.dpoy || 0, pB.h.dpoy || 0, cmpWin(pA.h.dpoy || 0, pB.h.dpoy || 0)],
    [L('All-NBA / All-ABA 1st', '最佳阵容一阵'), pA.h.all_nba_1 || 0, pB.h.all_nba_1 || 0, cmpWin(pA.h.all_nba_1 || 0, pB.h.all_nba_1 || 0)],
    [L('All-Defensive 1st', '最佳防守一阵'), pA.h.all_def_1 || 0, pB.h.all_def_1 || 0, cmpWin(pA.h.all_def_1 || 0, pB.h.all_def_1 || 0)],
    [L('All-Star Selections', '全明星入选次数'), pA.h.all_star_cnt || pA.h.all_star || 0, pB.h.all_star_cnt || pB.h.all_star || 0, cmpWin(pA.h.all_star_cnt || pA.h.all_star || 0, pB.h.all_star_cnt || pB.h.all_star || 0)],
    [L('Scoring Titles', '得分王'), pA.h.scoring_title || 0, pB.h.scoring_title || 0, cmpWin(pA.h.scoring_title || 0, pB.h.scoring_title || 0)],
    [L('Player of Month / Week', '月最佳 / 周最佳'), `${(pA.h.pom_pre01 || 0) + (pA.h.pom_post01 || 0)} / ${(pA.h.pow_pre01 || 0) + (pA.h.pow_post01 || 0)}`, `${(pB.h.pom_pre01 || 0) + (pB.h.pom_post01 || 0)} / ${(pB.h.pow_pre01 || 0) + (pB.h.pow_post01 || 0)}`, 'T'],
    [L('Career PPG / RPG / APG', '生涯场均 得分 / 篮板 / 助攻'), `${pA.ppg.toFixed(1)} / ${pA.rpg.toFixed(1)} / ${pA.apg.toFixed(1)}`, `${pB.ppg.toFixed(1)} / ${pB.rpg.toFixed(1)} / ${pB.apg.toFixed(1)}`, 'T'],
  ];

  const diff = pA._psi - pB._psi;
  const edgeText = Math.abs(diff) < 0.05
    ? L('Dead Even', '几乎持平')
    : L(`${diff > 0 ? nA : nB} leads by +${Math.abs(diff).toFixed(2)} PSI`, `${diff > 0 ? nA : nB} 领先 +${Math.abs(diff).toFixed(2)} PSI`);
  const verdictHtml = renderH2HVerdictHTML(pA, pB, STATE.weights, STATE.benchmarks);

  document.getElementById('compare-body').innerHTML = `
    <div class="cmp-hero-strip">
      <div class="cmp-hero-card">
        ${renderAvatarHtml(pA, { size: 'lg', accent: 'blue', priority: true, maxYear: maxYr })}
        <div style="min-width:0;flex:1">
          <div class="num" style="font-size:12px;font-weight:800;color:var(--nba-blue)">#${pA._rank} · ${pA._psi.toFixed(2)} PSI</div>
          <div style="font-family:var(--font-display);font-size:24px;font-weight:800;line-height:1.05;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(nA)}</div>
          <div class="brand-meta">${esc(pA.pos)} · ${pA.fr}–${pA._to || pA.to} · ${pA._rings}${L('R', '冠')} ${pA._fmvp}F ${pA._mvp}M</div>
        </div>
      </div>
      <div class="cmp-hero-vs">VS</div>
      <div class="cmp-hero-card is-b">
        ${renderAvatarHtml(pB, { size: 'lg', accent: 'red', priority: true, maxYear: maxYr })}
        <div style="min-width:0;flex:1">
          <div class="num" style="font-size:12px;font-weight:800;color:var(--nba-red)">#${pB._rank} · ${pB._psi.toFixed(2)} PSI</div>
          <div style="font-family:var(--font-display);font-size:24px;font-weight:800;line-height:1.05;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(nB)}</div>
          <div class="brand-meta">${esc(pB.pos)} · ${pB.fr}–${pB._to || pB.to} · ${pB._rings}${L('R', '冠')} ${pB._fmvp}F ${pB._mvp}M</div>
        </div>
      </div>
    </div>
    ${verdictHtml}
    <div class="compare-grid">
      <div class="panel-card">
        <div class="section-head">
          <h3>${L('Face-Off Breakdown', '核心指标逐项对比')}</h3>
          <span class="brand-meta" style="font-weight:700;color:${diff >= 0 ? 'var(--accent)' : 'var(--amber)'}">${esc(edgeText)}</span>
        </div>
        <table class="h2h-table">
          <thead>
            <tr>
              <th>${L('Metric', '指标')}</th>
              <th class="r" style="color:var(--accent)">${esc(nA)}</th>
              <th class="r" style="color:var(--amber)">${esc(nB)}</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                ([lbl, va, vb, w]) => `
                <tr>
                  <td>${lbl}</td>
                  <td class="r num ${w === 'A' ? 'win' : ''}">${va}</td>
                  <td class="r num ${w === 'B' ? 'win-b' : ''}">${vb}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="panel-card">
          <div class="section-head">
            <h3>${L('Peak 5-Dimension Skill Overlay', '巅峰五维能力雷达叠加')}</h3>
            <span class="brand-meta">${L('Era-Adjusted SD', '时代校准标准差')}</span>
          </div>
          ${radarSvg}
          <div class="legend-row" style="justify-content:center">
            <span><i class="legend-dot" style="background:#1D428A"></i>${esc(nA)}</span>
            <span><i class="legend-dot" style="background:#C8102E"></i>${esc(nB)}</span>
          </div>
        </div>

        <div class="panel-card">
          <div class="section-head">
            <h3>${L('Career Strength Arc (Year 1 → Finish)', '生涯实力轨迹对比（第 1 年 → 终点）')}</h3>
            <span class="brand-meta">${L('Includes peaks, playoffs & twilight dips', '完整包含巅峰、季后赛与生涯末期下滑')}</span>
          </div>
          ${arcSvg}
          <div class="legend-row" style="justify-content:center">
            <span><i class="legend-dot" style="background:#1D428A"></i>${esc(nA)} (${pA.sn} ${L('yrs', '季')})</span>
            <span><i class="legend-dot" style="background:#C8102E"></i>${esc(nB)} (${pB.sn} ${L('yrs', '季')})</span>
          </div>
        </div>
      </div>
    </div>
  `;
  const h2hShareBtn = document.getElementById('btn-h2h-share');
  if (h2hShareBtn) {
    h2hShareBtn.addEventListener('click', () => openH2HShareCard(pA, pB));
  }
  const h2hLinkBtn = document.getElementById('btn-h2h-link');
  if (h2hLinkBtn) {
    h2hLinkBtn.addEventListener('click', () => copyCurrentDeepLink());
  }
  syncUrlHash();
}

/* ===========================
   VIEW 3: FORMULA WEIGHT LAB
   =========================== */
function buildWeightLabUI() {
  const presetsEl = document.getElementById('lab-presets');
  presetsEl.innerHTML = Object.entries(PRESETS)
    .map(([id, pr]) => {
      const pName = isZh() && PRESETS_ZH[id] ? PRESETS_ZH[id].name : pr.name;
      const pDesc = isZh() && PRESETS_ZH[id] ? PRESETS_ZH[id].desc : pr.desc;
      return `<button class="chip ${STATE.activePreset === id ? 'active' : ''}" data-preset="${id}" title="${esc(pDesc)}">${esc(pName)}</button>`;
    })
    .join('');
  presetsEl.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.preset;
      STATE.activePreset = id;
      STATE.weights = cloneWeights(STATE.defaults);
      Object.assign(STATE.weights, PRESETS[id].patch);
      buildWeightLabUI();
      recomputeAndRender();
    });
  });

  const w = STATE.weights;
  const normMode = w.norm_mode || 'robust';
  const col = document.getElementById('lab-sliders-col');
  col.innerHTML = `
    <div class="lab-tab-pane" data-ltab-pane="core">
    <div class="slider-group">
      <h3>${L('1. Top-Level Pillar, Playoff & Normalization Mode', '1. 顶层权重、季后赛占比与标准化标尺')}</h3>
      <div class="slider-row">
        <label>${L('Ability vs. Honors Share', '球场硬实力 vs 官方荣誉')}</label>
        <input id="sl-ability-share" type="range" min="0.10" max="0.95" step="0.01" value="${w.ability_share}" />
        <span class="num r" id="vl-ability-share">${Math.round(w.ability_share * 100)}/${Math.round(w.honors_share * 100)}</span>
      </div>
      <div class="slider-row">
        <label>${L('Playoffs vs. Regular Season', '季后赛 vs 常规赛权重')}</label>
        <input id="sl-po-share" type="range" min="0.20" max="0.85" step="0.01" value="${w.po_share}" />
        <span class="num r" id="vl-po-share">${Math.round(w.po_share * 100)}/${Math.round(w.rs_share * 100)}</span>
      </div>
      <div class="slider-row" style="grid-template-columns:210px 1fr">
        <label title="${L('Top-5 Robust Anchor compresses extreme single-pillar outliers smoothly in 90-100; Classic Linear divides by #1 max', 'Top-5 稳健标尺在 90–100 区间平滑压缩极端单项离群值；经典线性满分直接除以历史第 1')}">${L('Index Normalization Scale', '指数归一化模式')}</label>
        <div class="norm-toggle" id="norm-mode-toggle">
          <button type="button" data-nmode="robust" class="${normMode === 'robust' ? 'active' : ''}">${L('Top-5 Robust Anchor', 'Top-5 稳健锚点')}</button>
          <button type="button" data-nmode="linear" class="${normMode === 'linear' ? 'active' : ''}">${L('Classic Linear Max', '经典线性满分')}</button>
        </div>
      </div>
    </div>
    </div>

    <div class="lab-tab-pane" data-ltab-pane="skills">
    <div class="slider-group">
      <h3>${L('2. Live 5-Dimension Orthogonal Skill Weights', '2. 五维正交球场能力实时权重')}</h3>
      <div style="font-size:11.5px;color:var(--text-subtle);margin:-4px 0 8px">
        ${L('Unit-variance standardized (0% defense double-counting) — automatically renormalizes to 100%.', '各维度按单季单位方差标准化（零防守重复计分）— 拖动时自动归一化为 100%。')}
      </div>
      <div class="slider-row">
        <label>${L('Scoring & Creation (Pts/75 · rTS · Usage)', '得分与创造（Pts/75 · rTS · 球权）')}</label>
        <input id="sl-dim0" type="range" min="0.05" max="0.60" step="0.01" value="${w.dim_scoring}" />
        <span class="num r" id="vl-dim0">${Math.round(w.dim_scoring * 100)}%</span>
      </div>
      <div class="slider-row">
        <label>${L('Defense (DBPM · DWS/48 · RAPTOR Def)', '防守压制（DBPM · DWS/48 · RAPTOR防）')}</label>
        <input id="sl-dim1" type="range" min="0.05" max="0.60" step="0.01" value="${w.dim_defense}" />
        <span class="num r" id="vl-dim1">${Math.round(w.dim_defense * 100)}%</span>
      </div>
      <div class="slider-row">
        <label>${L('Playmaking & Ball Security (AST% · AST/TO)', '组织传球（助攻率 · 助失比）')}</label>
        <input id="sl-dim2" type="range" min="0.02" max="0.45" step="0.01" value="${w.dim_playmaking}" />
        <span class="num r" id="vl-dim2">${Math.round(w.dim_playmaking * 100)}%</span>
      </div>
      <div class="slider-row">
        <label>${L('Offensive Impact (OBPM · OWS/48 · RAPTOR Off)', '进攻影响力（OBPM · OWS/48 · RAPTOR攻）')}</label>
        <input id="sl-dim3" type="range" min="0.05" max="0.50" step="0.01" value="${w.dim_off_impact}" />
        <span class="num r" id="vl-dim3">${Math.round(w.dim_off_impact * 100)}%</span>
      </div>
      <div class="slider-row">
        <label>${L('Rebounding (ORB% · DRB%)', '篮板控制（前场板% · 后场板%）')}</label>
        <input id="sl-dim4" type="range" min="0.02" max="0.35" step="0.01" value="${w.dim_rebounding}" />
        <span class="num r" id="vl-dim4">${Math.round(w.dim_rebounding * 100)}%</span>
      </div>
      <div class="slider-row">
        <label title="${L('Asymmetric penalty multiplier on negative skill dimensions (1.15x = penalizes defensive/efficiency liabilities)', '对负值短板维度的放大系数（1.15× 惩罚明显防守或效率黑洞）')}">${L('Skill Weakness Multiplier', '短板惩罚倍率')}</label>
        <input id="sl-weakness" type="range" min="1.00" max="1.60" step="0.05" value="${w.weakness_mult}" />
        <span class="num r" id="vl-weakness">${w.weakness_mult.toFixed(2)}×</span>
      </div>
    </div>
    </div>

    <div class="lab-tab-pane" data-ltab-pane="career">
    <div class="slider-group">
      <h3>${L('3. 7-Year Prime Kernel & Smooth Bayesian Career Curve', '3. 7年指数巅峰核与平滑贝叶斯生涯曲线')}</h3>
      <div class="slider-row">
        <label>${L('7-Yr Exponential Prime Share', '7年巅峰核占比')}</label>
        <input id="sl-peak" type="range" min="0.05" max="0.75" step="0.01" value="${w.peak_share}" />
        <span class="num r" id="vl-peak">${Math.round(w.peak_share * 100)}%</span>
      </div>
      <div class="slider-row">
        <label>${L('Career Cumulative Longevity Share', '生涯累积长青占比')}</label>
        <input id="sl-cum" type="range" min="0.05" max="0.75" step="0.01" value="${w.cum_share}" />
        <span class="num r" id="vl-cum">${Math.round(w.cum_share * 100)}%</span>
      </div>
      <div class="slider-row">
        <label>${L('Smooth Bayesian Consistency Share', '贝叶斯稳定性占比')}</label>
        <input id="sl-mean" type="range" min="0.00" max="0.60" step="0.01" value="${w.mean_share}" />
        <span class="num r" id="vl-mean">${Math.round(w.mean_share * 100)}%</span>
      </div>
      <div class="slider-row">
        <label title="${L('Exponential decay across top 7 seasons (0.72 = rewards short, standard & extended primes smoothly without a cliff)', '生涯前 7 佳赛季的指数衰减率（0.72 平滑兼容短巅峰、常规巅峰与长巅峰）')}">${L('Prime Kernel Decay (Top 7 Yrs)', '巅峰核衰减率（前 7 佳）')}</label>
        <input id="sl-pdecay" type="range" min="0.50" max="0.92" step="0.01" value="${w.prime_decay}" />
        <span class="num r" id="vl-pdecay">${w.prime_decay.toFixed(2)}</span>
      </div>
      <div class="slider-row">
        <label title="${L('Slow-decay career accumulation curve across all positive seasons', '生涯所有正贡献赛季的缓衰减累计率')}">${L('Cumulative Longevity Decay', '生涯累积衰减率')}</label>
        <input id="sl-decay" type="range" min="0.80" max="0.99" step="0.01" value="${w.cum_decay}" />
        <span class="num r" id="vl-decay">${w.cum_decay.toFixed(2)}</span>
      </div>
      <div class="slider-row">
        <label title="${L('Bayesian prior seasons in sum(Aw)/(sum(w)+k) — smoothly guards active stars without any hard career-length cliff', '公式 sum(Aw)/(sum(w)+k) 中的贝叶斯先验赛季数 — 无硬悬崖平滑防止现役样本虚高')}">${L('Bayesian Prior Seasons (k)', '贝叶斯先验赛季 (k)')}</label>
        <input id="sl-prior" type="range" min="1.0" max="12.0" step="0.5" value="${w.bayes_prior}" />
        <span class="num r" id="vl-prior">+${w.bayes_prior.toFixed(1)}y</span>
      </div>
      <div class="slider-row">
        <label title="${L('Optional extra aging-curve reserve for active players under 15 seasons (0% = strict earned-only default)', '可选：对未满 15 赛季现役球星施加额外衰老曲线预扣（默认 0% 严格按已达成表现计分）')}">${L('Active Aging-Curve Tax (Opt.)', '现役衰老预扣税（可选）')}</label>
        <input id="sl-aging" type="range" min="0.0" max="0.30" step="0.02" value="${w.active_aging_tax}" />
        <span class="num r" id="vl-aging">${Math.round(w.active_aging_tax * 100)}%</span>
      </div>
    </div>
    </div>

    <div class="lab-tab-pane" data-ltab-pane="eras">
    <div class="slider-group">
      <h3>${L('4. Six-Phase Pure Era Competition Strength (Paired w/ Per-Season Award Pool)', '4. 六阶段纯粹时代竞争强度（搭配逐季奖项池客观校准）')}</h3>
      <div style="font-size:11.5px;color:var(--text-subtle);margin:-4px 0 8px">
        ${L('Missing historical awards (pre-69 FMVP/All-Def, pre-83 DPOY, 2022+ Cup/CFMVP) are already normalized objectively per season.', '各年代缺失奖项（如 69 年前无 FMVP/防阵、83 年前无 DPOY、22 年起新增 NBA 杯/西东决 MVP）均已按赛季自动客观校准。')}
      </div>
      <div class="slider-row">
        <label>${L('NBA Pioneer Ability (1947–54)', 'NBA 拓荒期实力 (1947–54)')}</label>
        <input class="sl-era" data-ekey="nba_ability_pioneer" type="range" min="0.40" max="1.00" step="0.02" value="${w.nba_ability_pioneer}" />
        <span class="num r" id="vl-e-nba_ability_pioneer">${w.nba_ability_pioneer.toFixed(2)}×</span>
      </div>
      <div class="slider-row">
        <label>${L('NBA Pioneer Honors Comp. (1947–54)', 'NBA 拓荒期荣誉竞争度 (1947–54)')}</label>
        <input class="sl-era" data-ekey="nba_honors_pioneer" type="range" min="0.40" max="1.20" step="0.02" value="${w.nba_honors_pioneer}" />
        <span class="num r" id="vl-e-nba_honors_pioneer">${w.nba_honors_pioneer.toFixed(2)}×</span>
      </div>
      <div class="slider-row">
        <label>${L('NBA 8-Team Classic Ability (1955–66)', 'NBA 经典8队实力 (1955–66)')}</label>
        <input class="sl-era" data-ekey="nba_ability_classic" type="range" min="0.50" max="1.00" step="0.02" value="${w.nba_ability_classic}" />
        <span class="num r" id="vl-e-nba_ability_classic">${w.nba_ability_classic.toFixed(2)}×</span>
      </div>
      <div class="slider-row">
        <label>${L('NBA 8-Team Classic Honors Comp. (1955–66)', 'NBA 经典8队荣誉竞争度 (1955–66)')}</label>
        <input class="sl-era" data-ekey="nba_honors_classic" type="range" min="0.50" max="1.20" step="0.02" value="${w.nba_honors_classic}" />
        <span class="num r" id="vl-e-nba_honors_classic">${w.nba_honors_classic.toFixed(2)}×</span>
      </div>
      <div class="slider-row">
        <label>${L('NBA Expansion Ability (1967–76)', 'NBA 扩军期实力 (1967–76)')}</label>
        <input class="sl-era" data-ekey="nba_ability_expansion" type="range" min="0.60" max="1.00" step="0.02" value="${w.nba_ability_expansion}" />
        <span class="num r" id="vl-e-nba_ability_expansion">${w.nba_ability_expansion.toFixed(2)}×</span>
      </div>
      <div class="slider-row">
        <label>${L('NBA Expansion Honors Comp. (1967–76)', 'NBA 扩军期荣誉竞争度 (1967–76)')}</label>
        <input class="sl-era" data-ekey="nba_honors_expansion" type="range" min="0.60" max="1.20" step="0.02" value="${w.nba_honors_expansion}" />
        <span class="num r" id="vl-e-nba_honors_expansion">${w.nba_honors_expansion.toFixed(2)}×</span>
      </div>
      <div class="slider-row">
        <label>${L('Early ABA Ability (1968–71)', '早期 ABA 实力 (1968–71)')}</label>
        <input class="sl-era" data-ekey="aba_ability_early" type="range" min="0.00" max="1.00" step="0.02" value="${w.aba_ability_early}" />
        <span class="num r" id="vl-e-aba_ability_early">${w.aba_ability_early.toFixed(2)}×</span>
      </div>
      <div class="slider-row">
        <label>${L('Early ABA Honors Comp. (1968–71)', '早期 ABA 荣誉竞争度 (1968–71)')}</label>
        <input class="sl-era" data-ekey="aba_honors_early" type="range" min="0.00" max="1.00" step="0.02" value="${w.aba_honors_early}" />
        <span class="num r" id="vl-e-aba_honors_early">${w.aba_honors_early.toFixed(2)}×</span>
      </div>
      <div class="slider-row">
        <label>${L('Mature ABA Ability (1972–76)', '成熟 ABA 实力 (1972–76)')}</label>
        <input class="sl-era" data-ekey="aba_ability_late" type="range" min="0.00" max="1.00" step="0.02" value="${w.aba_ability_late}" />
        <span class="num r" id="vl-e-aba_ability_late">${w.aba_ability_late.toFixed(2)}×</span>
      </div>
      <div class="slider-row">
        <label>${L('Mature ABA Honors Comp. (1972–76)', '成熟 ABA 荣誉竞争度 (1972–76)')}</label>
        <input class="sl-era" data-ekey="aba_honors_late" type="range" min="0.00" max="1.00" step="0.02" value="${w.aba_honors_late}" />
        <span class="num r" id="vl-e-aba_honors_late">${w.aba_honors_late.toFixed(2)}×</span>
      </div>
    </div>

    ${HONOR_GROUPS.map(
      (grp) => `
      <details class="slider-group" ${grp.id === 'tier1' ? 'open' : ''}>
        <summary style="cursor:pointer;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:0.03em;color:var(--text-muted);margin-bottom:8px">${isZh() && HONOR_GROUPS_ZH[grp.id] ? HONOR_GROUPS_ZH[grp.id] : grp.title}</summary>
        ${grp.items
          .map(
            (it) => `
          <div class="slider-row">
            <label>${isZh() && HONOR_ITEM_ZH[it.key] ? HONOR_ITEM_ZH[it.key] : it.label}</label>
            <input class="sl-honor" data-hkey="${it.key}" type="range" min="0" max="${it.max}" step="${it.step}" value="${w.honors[it.key] ?? 0}" />
            <span class="num r" id="vl-h-${it.key}">${Number(w.honors[it.key] ?? 0).toFixed(it.step < 0.1 ? 2 : 1)}</span>
          </div>`
          )
          .join('')}
      </details>`
    ).join('')}
    </div>
  `;

  const clearPreset = () => {
    STATE.activePreset = '';
    document.querySelectorAll('#lab-presets .chip').forEach((c) => c.classList.remove('active'));
  };

  // Visual PSI v1.4 default tick marks + double-click single-parameter reset
  const sliderDefaultSpec = new Map([
    ['sl-ability-share', () => STATE.defaults.ability_share],
    ['sl-po-share', () => STATE.defaults.po_share],
    ['sl-dim0', () => STATE.defaults.dim_scoring],
    ['sl-dim1', () => STATE.defaults.dim_defense],
    ['sl-dim2', () => STATE.defaults.dim_playmaking],
    ['sl-dim3', () => STATE.defaults.dim_off_impact],
    ['sl-dim4', () => STATE.defaults.dim_rebounding],
    ['sl-weakness', () => STATE.defaults.weakness_mult],
    ['sl-peak', () => STATE.defaults.peak_share],
    ['sl-cum', () => STATE.defaults.cum_share],
    ['sl-mean', () => STATE.defaults.mean_share],
    ['sl-pdecay', () => STATE.defaults.prime_decay],
    ['sl-decay', () => STATE.defaults.cum_decay],
    ['sl-prior', () => STATE.defaults.bayes_prior],
    ['sl-aging', () => STATE.defaults.active_aging_tax],
  ]);

  col.querySelectorAll('.slider-row input[type="range"]').forEach((inp) => {
    let defVal = null;
    if (sliderDefaultSpec.has(inp.id)) {
      defVal = sliderDefaultSpec.get(inp.id)();
    } else if (inp.dataset.ekey) {
      defVal = STATE.defaults[inp.dataset.ekey];
    } else if (inp.dataset.hkey) {
      defVal = STATE.defaults.honors?.[inp.dataset.hkey] ?? 0;
    }
    if (defVal === null || defVal === undefined) return;
    const mn = parseFloat(inp.min);
    const mx = parseFloat(inp.max);
    const pct = mx > mn ? Math.max(0, Math.min(100, ((defVal - mn) / (mx - mn)) * 100)) : 0;
    const wrap = document.createElement('div');
    wrap.className = 'slider-track-wrap';
    const tick = document.createElement('span');
    tick.className = 'slider-default-tick';
    tick.style.left = `${pct.toFixed(1)}%`;
    tick.title = L(`PSI v1.4 Default: ${defVal}`, `PSI v1.4 默认值：${defVal}`);
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(tick);
    wrap.appendChild(inp);

    const row = wrap.closest('.slider-row');
    const lbl = row?.querySelector('label');
    const resetSingle = () => {
      inp.value = String(defVal);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      showToast(L(`Reset "${lbl?.textContent?.trim() || 'parameter'}" to PSI v1.4 default.`, `已将「${lbl?.textContent?.trim() || '该参数'}」恢复为 PSI v1.4 默认值。`), 2200);
    };
    inp.title = L('Double-click to reset to PSI v1.4 default', '双击恢复 PSI v1.4 默认值');
    inp.addEventListener('dblclick', resetSingle);
    if (lbl) {
      lbl.dataset.resetHint = '1';
      lbl.title = (lbl.title ? lbl.title + ' · ' : '') + L('Double-click to reset', '双击恢复默认');
      lbl.addEventListener('dblclick', resetSingle);
    }
  });

  document.getElementById('sl-ability-share').addEventListener('input', (e) => {
    clearPreset();
    const v = parseFloat(e.target.value);
    STATE.weights.ability_share = v;
    STATE.weights.honors_share = Math.max(0, 1 - v);
    document.getElementById('vl-ability-share').textContent = `${Math.round(v * 100)}/${Math.round((1 - v) * 100)}`;
    scheduleRecompute();
  });

  document.getElementById('sl-po-share').addEventListener('input', (e) => {
    clearPreset();
    const v = parseFloat(e.target.value);
    STATE.weights.po_share = v;
    STATE.weights.rs_share = Math.max(0, 1 - v);
    document.getElementById('vl-po-share').textContent = `${Math.round(v * 100)}/${Math.round((1 - v) * 100)}`;
    scheduleRecompute();
  });

  col.querySelectorAll('#norm-mode-toggle button').forEach((btn) => {
    btn.addEventListener('click', () => {
      clearPreset();
      STATE.weights.norm_mode = btn.dataset.nmode;
      col.querySelectorAll('#norm-mode-toggle button').forEach((b) => b.classList.toggle('active', b === btn));
      scheduleRecompute();
    });
  });

  const dimIds = ['sl-dim0', 'sl-dim1', 'sl-dim2', 'sl-dim3', 'sl-dim4'];
  const dimKeys = ['dim_scoring', 'dim_defense', 'dim_playmaking', 'dim_off_impact', 'dim_rebounding'];
  const syncDimWeights = () => {
    clearPreset();
    const raw = dimIds.map((id) => parseFloat(document.getElementById(id).value));
    const sum = raw.reduce((a, b) => a + b, 0) || 1;
    raw.forEach((v, idx) => {
      const nv = v / sum;
      STATE.weights[dimKeys[idx]] = nv;
      document.getElementById(`vl-dim${idx}`).textContent = `${Math.round(nv * 100)}%`;
    });
    scheduleRecompute();
  };
  dimIds.forEach((id) => document.getElementById(id).addEventListener('input', syncDimWeights));

  document.getElementById('sl-weakness').addEventListener('input', (e) => {
    clearPreset();
    const v = parseFloat(e.target.value);
    STATE.weights.weakness_mult = v;
    document.getElementById('vl-weakness').textContent = `${v.toFixed(2)}×`;
    scheduleRecompute();
  });

  const syncCareerTriplet = () => {
    clearPreset();
    let pk = parseFloat(document.getElementById('sl-peak').value);
    let cm = parseFloat(document.getElementById('sl-cum').value);
    let mn = parseFloat(document.getElementById('sl-mean').value);
    const sum = pk + cm + mn || 1;
    pk /= sum; cm /= sum; mn /= sum;
    STATE.weights.peak_share = pk;
    STATE.weights.cum_share = cm;
    STATE.weights.mean_share = mn;
    document.getElementById('vl-peak').textContent = `${Math.round(pk * 100)}%`;
    document.getElementById('vl-cum').textContent = `${Math.round(cm * 100)}%`;
    document.getElementById('vl-mean').textContent = `${Math.round(mn * 100)}%`;
    scheduleRecompute();
  };
  ['sl-peak', 'sl-cum', 'sl-mean'].forEach((id) =>
    document.getElementById(id).addEventListener('input', syncCareerTriplet)
  );

  document.getElementById('sl-pdecay').addEventListener('input', (e) => {
    clearPreset();
    const v = parseFloat(e.target.value);
    STATE.weights.prime_decay = v;
    document.getElementById('vl-pdecay').textContent = v.toFixed(2);
    scheduleRecompute();
  });
  document.getElementById('sl-decay').addEventListener('input', (e) => {
    clearPreset();
    const v = parseFloat(e.target.value);
    STATE.weights.cum_decay = v;
    document.getElementById('vl-decay').textContent = v.toFixed(2);
    scheduleRecompute();
  });
  document.getElementById('sl-prior').addEventListener('input', (e) => {
    clearPreset();
    const v = parseFloat(e.target.value);
    STATE.weights.bayes_prior = v;
    document.getElementById('vl-prior').textContent = `+${v.toFixed(1)}y`;
    scheduleRecompute();
  });
  document.getElementById('sl-aging').addEventListener('input', (e) => {
    clearPreset();
    const v = parseFloat(e.target.value);
    STATE.weights.active_aging_tax = v;
    document.getElementById('vl-aging').textContent = `${Math.round(v * 100)}%`;
    scheduleRecompute();
  });

  col.querySelectorAll('.sl-era').forEach((el) => {
    el.addEventListener('input', (e) => {
      clearPreset();
      const k = el.dataset.ekey;
      const v = parseFloat(e.target.value);
      STATE.weights[k] = v;
      document.getElementById(`vl-e-${k}`).textContent = `${v.toFixed(2)}×`;
      scheduleRecompute();
    });
  });

  col.querySelectorAll('.sl-honor').forEach((el) => {
    el.addEventListener('input', (e) => {
      clearPreset();
      const k = el.dataset.hkey;
      const v = parseFloat(e.target.value);
      STATE.weights.honors[k] = v;
      const dec = parseFloat(el.step) < 0.1 ? 2 : 1;
      document.getElementById(`vl-h-${k}`).textContent = v.toFixed(dec);
      scheduleRecompute();
    });
  });

  syncLabTabUI();
  renderLabPreview();
  renderMonteCarloPanel();
}

function syncLabTabUI() {
  document.querySelectorAll('#lab-subtabs .lab-subtab').forEach((b) => {
    const active = b.dataset.ltab === STATE.labTab;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('#lab-sliders-col .lab-tab-pane').forEach((pane) => {
    pane.hidden = pane.dataset.ltabPane !== STATE.labTab;
  });
}

function renderWatchlist() {
  const box = document.getElementById('lab-watchlist-body');
  if (!box) return;
  const inScopeMap = new Map(STATE.ranked.map((p) => [p.id, p]));
  const rows = STATE.watchlist.map((id) => inScopeMap.get(id)).filter(Boolean);
  if (!rows.length) {
    box.innerHTML = `<div class="brand-meta">${L('Pin any player above to watch their exact rank & PSI react live as you adjust weights.', '在上方添加任意球星，拖动权重时实时追踪其排名与 PSI 变化。')}</div>`;
    return;
  }
  box.innerHTML = `
    <table class="season-mini-table">
      <thead>
        <tr>
          <th>${L('Rk', '排名')}</th>
          <th>${L('Player', '球员')}</th>
          <th class="r">PSI</th>
          <th class="r">Δ</th>
          <th style="width:24px"></th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map((p) => {
            const d = p._delta;
            const dHtml = d === 0 ? '–' : `<span class="${d > 0 ? 'delta-up' : 'delta-dn'}">${d > 0 ? '▲' + d : '▼' + Math.abs(d)}</span>`;
            return `
              <tr style="cursor:pointer" data-pid="${esc(p.id)}">
                <td class="num"><strong>#${p._rank}</strong></td>
                <td>${esc(playerDisplayName(p))}</td>
                <td class="r num"><strong>${p._psi.toFixed(2)}</strong></td>
                <td class="r num">${dHtml}</td>
                <td class="r"><button class="btn btn-sm btn-ghost watch-rm" data-pid="${esc(p.id)}" style="height:20px;padding:0 4px;font-size:11px" title="${L('Unpin', '移除')}">✕</button></td>
              </tr>`;
          })
          .join('')}
      </tbody>
    </table>
  `;
  box.querySelectorAll('tr[data-pid]').forEach((tr) =>
    tr.addEventListener('click', (e) => {
      if (e.target.closest('.watch-rm')) return;
      openDossier(tr.dataset.pid);
    })
  );
  box.querySelectorAll('.watch-rm').forEach((btn) =>
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      STATE.watchlist = STATE.watchlist.filter((x) => x !== btn.dataset.pid);
      renderWatchlist();
    })
  );
}

function renderMonteCarloPanel() {
  const body = document.getElementById('lab-mc-body');
  if (!body) return;
  const mc = STATE.mcAudit;
  if (!mc) {
    body.innerHTML = `
      <div style="font-size:12.5px;color:var(--text-subtle)">
        ${L(
          'Test ranking stability by randomly perturbing Pillar, Playoff, Prime, Skill-Dimension & Era weights by <strong>±20%</strong> across <strong>300 simulations</strong> to compute every Top-35 player\'s <strong>90% Rank Interval</strong> and <strong>#1 GOAT probability</strong>.',
          '通过对顶层、季后赛、巅峰、五维能力及时代权重施加 <strong>±20% 随机扰动</strong>并运行 <strong>300 轮蒙特卡洛模拟</strong>，测算历史前 35 位球星的 <strong>90% 排名置信区间</strong>与 <strong>历史第一概率</strong>。'
        )}
      </div>`;
    return;
  }
  const maxBarRk = Math.max(25, ...mc.summary.slice(0, 20).map((x) => x.p95));
  body.innerHTML = `
    <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:6px">
      <strong>${L('#1 Overall Probability', '历史第一概率')}</strong> (${mc.runs} ${L('runs', '轮')} · ±${Math.round(mc.jitter * 100)}% ${L('weight jitter · also shown as #p5–p95 pills on Leaderboard', '权重扰动 · 已同步至总榜置信标签')}):
    </div>
    <div class="mc-odds-row">
      ${mc.goatOdds
        .slice(0, 4)
        .map((g) => `<span class="mc-odd-pill num">${esc(playerDisplayName(g.name))}: ${g.pct.toFixed(1)}%</span>`)
        .join('')}
    </div>
    <div style="max-height:310px;overflow-y:auto">
      <table class="season-mini-table">
        <thead>
          <tr><th>${L('Rk', '排名')}</th><th>${L('Player', '球员')}</th><th class="r">${L('Med', '中位')}</th><th class="r">${L('90% Interval', '90% 区间')}</th><th class="r">${L('Spread', '波动')}</th></tr>
        </thead>
        <tbody>
          ${mc.summary
            .slice(0, 25)
            .map((r) => {
              const leftPct = Math.min(95, ((r.p05 - 1) / maxBarRk) * 100);
              const widPct = Math.max(5, ((r.p95 - r.p05 + 1) / maxBarRk) * 100);
              return `
                <tr style="cursor:pointer" data-pid="${esc(r.id)}">
                  <td class="num"><strong>#${r.baseRank}</strong></td>
                  <td>${esc(playerDisplayName(r.player))}</td>
                  <td class="r num">#${r.med}</td>
                  <td class="r num"><strong>#${r.p05}–#${r.p95}</strong></td>
                  <td class="r">
                    <span class="mc-bar-track" title="${L('Full min-max range', '全量极值范围')}: #${r.minRk} – #${r.maxRk}">
                      <span class="mc-bar-fill" style="left:${leftPct.toFixed(1)}%;width:${Math.min(100 - leftPct, widPct).toFixed(1)}%"></span>
                    </span>
                  </td>
                </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
  body.querySelectorAll('tr[data-pid]').forEach((tr) =>
    tr.addEventListener('click', () => openDossier(tr.dataset.pid))
  );
}

function renderLabPreview() {
  const top15 = STATE.ranked.slice(0, 15);
  document.getElementById('lab-preview-table').innerHTML = `
    <table class="season-mini-table">
      <thead><tr><th>${L('Rk', '排名')}</th><th>${L('Player', '球员')}</th><th class="r">PSI</th><th class="r">${L('Abil', '实力')}</th><th class="r">${L('Hon', '荣誉')}</th><th class="r">Δ</th></tr></thead>
      <tbody>
        ${top15
          .map((p) => {
            const d = p._delta;
            const dHtml = d === 0 ? '–' : `<span class="${d > 0 ? 'delta-up' : 'delta-dn'}">${d > 0 ? '+' + d : d}</span>`;
            return `<tr style="cursor:pointer" data-pid="${esc(p.id)}">
              <td class="num"><strong>#${p._rank}</strong></td>
              <td>${esc(playerDisplayName(p))}</td>
              <td class="r num"><strong>${p._psi.toFixed(2)}</strong></td>
              <td class="r num">${p._ab.toFixed(1)}</td>
              <td class="r num">${p._hn.toFixed(1)}</td>
              <td class="r num">${dHtml}</td>
            </tr>`;
          })
          .join('')}
      </tbody>
    </table>
  `;
  document.querySelectorAll('#lab-preview-table tr[data-pid]').forEach((tr) =>
    tr.addEventListener('click', () => openDossier(tr.dataset.pid))
  );
  renderWatchlist();

  const top100Def = STATE.ranked.filter((p) => p._baseRank > 0 && p._baseRank <= 100);
  const risers = top100Def.filter((p) => p._delta > 0).sort((a, b) => b._delta - a._delta).slice(0, 5);
  const fallers = top100Def.filter((p) => p._delta < 0).sort((a, b) => a._delta - b._delta).slice(0, 5);

  if (!risers.length && !fallers.length) {
    document.getElementById('lab-movers').innerHTML =
      `<div style="font-size:12.5px;color:var(--text-subtle)">${L(`Adjust any slider or click a preset above to see real-time rank shifts across all ${STATE.ranked.length.toLocaleString()} players in scope.`, `拖动任意滑块或点击上方预设，实时查看范围内全部 ${STATE.ranked.length.toLocaleString()} 名球员的排名变化。`)}</div>`;
    return;
  }

  document.getElementById('lab-movers').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:12.5px">
      <div>
        <div class="kpi-label" style="color:var(--green);margin-bottom:4px">${L('Top Risers', '涨幅居前')}</div>
        ${risers.map((p) => `<div class="honor-line"><span>${esc(playerDisplayName(p))} (#${p._rank})</span><strong class="num delta-up">+${p._delta}</strong></div>`).join('') || '–'}
      </div>
      <div>
        <div class="kpi-label" style="color:var(--red);margin-bottom:4px">${L('Top Fallers', '跌幅居前')}</div>
        ${fallers.map((p) => `<div class="honor-line"><span>${esc(playerDisplayName(p))} (#${p._rank})</span><strong class="num delta-dn">${p._delta}</strong></div>`).join('') || '–'}
      </div>
    </div>
  `;
}

/* ===========================
   VIEW 4: WHAT-IF CALCULATOR (MODULARIZED IN views_whatif.js)
   =========================== */
function clonePlayerIntoWhatIf(pid, transformFn = null, customTitlePair = null) {
  const p = STATE.byId.get(pid);
  if (!p) return;
  const seasons = p.s.map((row) => row.slice());
  const honors = { ...p.h };
  const baseHonors = { ...p.h };
  const titlePair = Array.isArray(customTitlePair)
    ? customTitlePair
    : customTitlePair
      ? [customTitlePair, customTitlePair]
      : [`${p.n} (What-If)`, `${playerDisplayNameLang(p, 'zh')}（假设推演）`];
  const obj = {
    name: L(titlePair[0], titlePair[1]),
    titlePair,
    seasons,
    honors,
    basePlayer: p,
    baseHonors,
    isActive: p.act === 1,
  };
  if (transformFn) transformFn(obj);
  STATE.whatIf = obj;
  STATE.initializedViews.add('whatif');
  renderWhatIfEditor();
  renderWhatIfResult();
  syncUrlHash();
}

function renderWhatIfEditor() {
  renderWhatIfEditorView(document.getElementById('wi-editor-col'), STATE, {
    onFullUpdate: () => {
      renderWhatIfEditor();
      renderWhatIfResult();
    },
    onResultUpdate: () => renderWhatIfResult(),
  });
}

function renderWhatIfResult() {
  renderWhatIfResultView(document.getElementById('wi-result-col'), STATE, {
    hasLivePlayoffs,
    completedSeason,
    shareWhatIfCard: (wi, res, baseP) => openWhatIfShareCard(wi, res, baseP),
  });
}

/* ===========================
   CSV EXPORT & NAVIGATION
   =========================== */
function csvCell(v) {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function exportFilteredCSV() {
  const rows = getFilteredPlayers();
  const header = ['Rank', 'Player', 'Pos', 'From', 'To', 'Seasons', 'PostMerger', 'ABA', 'PSI', 'Percentile', 'AbilityIdx', 'Prime7', 'Longevity', 'BayesCons', 'HonorsIdx', 'HonorsRaw', 'Rings', 'FMVP', 'MVP', 'PPG', 'RPG', 'APG'];
  const lines = [header.join(',')];
  for (const p of rows) {
    lines.push([
      p._rank, csvCell(p.n), csvCell(p.pos), p.fr, p.to, p.sn, p.pm, p.aba,
      p._psi.toFixed(2), (p._pct ?? 0).toFixed(2), p._ab.toFixed(2), p._pk.toFixed(2), p._cm.toFixed(2), p._mn.toFixed(2),
      p._hn.toFixed(2), p._hraw.toFixed(2), p._rings, p._fmvp, p._mvp,
      p.ppg.toFixed(1), p.rpg.toFixed(1), p.apg.toFixed(1),
    ].join(','));
  }
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nba_psi_v14_${STATE.scope}_${rows.length}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ===========================
   SAVED PROFILES, FRANCHISES & 5V5 CONTROLLERS
   =========================== */
function renderSavedProfilesBar() {
  const el = document.getElementById('saved-profiles-list');
  if (!el) return;
  const list = loadSavedProfiles();
  if (!list.length) {
    el.innerHTML = `<span class="brand-meta">${L('No saved custom profiles yet — tweak any sliders and save your favorite formula philosophy above.', '暂无已保存的自定义方案 — 拖动滑块后可在上方命名保存你的评分流派。')}</span>`;
    return;
  }
  el.innerHTML = list
    .map(
      (pr) => `
      <span class="profile-chip">
        <button class="prof-load" data-prid="${esc(pr.id)}" title="Load saved formula profile">${esc(pr.name)}</button>
        <button class="prof-del" data-prid="${esc(pr.id)}" title="Delete profile">✕</button>
      </span>`
    )
    .join('');

  el.querySelectorAll('.prof-load').forEach((btn) =>
    btn.addEventListener('click', () => {
      const hit = loadSavedProfiles().find((x) => x.id === btn.dataset.prid);
      if (!hit) return;
      STATE.activePreset = '';
      STATE.weights = sanitizeWeights(hit.weights, STATE.defaults);
      buildWeightLabUI();
      recomputeAndRender();
      showToast(L(`Loaded saved formula profile "${hit.name}".`, `已载入已保存的公式配置「${hit.name}」。`));
    })
  );
  el.querySelectorAll('.prof-del').forEach((btn) =>
    btn.addEventListener('click', () => {
      deleteFormulaProfile(btn.dataset.prid);
      renderSavedProfilesBar();
    })
  );
}

function sendLineupToSim(side, label, ids) {
  const validIds = ids.filter((id) => STATE.byId.has(id));
  const clean = validIds.slice(0, 8).map((id) => ({ id, ver: 'prime' }));
  // Auto-fill bench substitutes if a 5-man lineup was sent
  if (clean.length < 8) {
    const used = new Set(clean.map((x) => x.id));
    const extras = STATE.ranked.filter((p) => !used.has(p.id) && p._psi >= 18 && p._psi <= 48).slice(0, 8 - clean.length);
    for (const ex of extras) clean.push({ id: ex.id, ver: 'prime' });
  }
  while (clean.length < 8) clean.push(null);
  STATE.sim5v5.subtab = 'matchup';
  STATE.sim5v5.activePreset = '';
  STATE.sim5v5.lastSeries = null;
  STATE.sim5v5.lastMC = null;
  if (side === 'A') {
    STATE.sim5v5.teamANamePair = null;
    STATE.sim5v5.teamAName = label;
    STATE.sim5v5.teamA = clean;
  } else {
    STATE.sim5v5.teamBNamePair = null;
    STATE.sim5v5.teamBName = label;
    STATE.sim5v5.teamB = clean;
  }
  switchView('sim5v5');
  showToast(L(`Loaded "${label}" (8-man rotation) into Simulation Lab Team ${side}!`, `已将「${label}」（8人轮换）导入模拟实验室队 ${side}！`));
}

function rebuildActiveLeague() {
  const sim = STATE.sim5v5;
  if (sim.leagueSource === 'year') {
    sim.leagueTeams = buildHistoricalYearLeague(sim.leagueYear, STATE.players, STATE.byId, STATE.db?.meta?.franchises || []);
  } else {
    sim.leagueTeams = buildCrossEraLeague(sim.leagueSource, STATE.players, STATE.ranked, STATE.byId, STATE.db?.meta);
  }
  // Keep authentic deep snapshot so "Reset Team" can restore any edited roster cleanly
  sim.leagueOriginals = sim.leagueTeams.map((t) => ({
    ...t,
    roster: t.roster.map((x) => (x ? { ...normalizeSlotEntry(x) } : null)),
  }));
  sim.editingTeamIdx = null;
  sim.seasonResult = null;
  sim.leagueMC = null;
  sim.bracket = createPlayoffBracket(sim.leagueTeams, STATE.byId, { ruleset: sim.ruleset });
}

function renderFranchisesPanel() {
  const container = document.getElementById('franchises-body');
  if (!container) return;
  renderFranchisesView(container, STATE, {
    openDossier,
    sendToSim: sendLineupToSim,
  });
  syncUrlHash();
}

function renderSim5v5Panel() {
  const container = document.getElementById('sim5v5-body');
  if (!container) return;
  if (!STATE.sim5v5.leagueTeams.length && STATE.players.length) rebuildActiveLeague();
  syncSubbarsUI();

  renderSimulationLabView(container, STATE, {
    loadPreset: (pid) => {
      const pr = SIM_PRESETS.find((x) => x.id === pid);
      if (!pr) return;
      const s = STATE.sim5v5;
      s.activePreset = pr.id;
      s.cap = pr.cap;
      s.ruleset = pr.ruleset || s.ruleset;
      s.teamAName = pr.teamAName;
      s.teamBName = pr.teamBName;
      s.teamANamePair = null;
      s.teamBNamePair = null;
      s.teamA = pr.teamA.map((x) => ({ ...x }));
      s.teamB = pr.teamB.map((x) => ({ ...x }));
      s.lastSeries = null;
      s.lastMC = null;
      renderSim5v5Panel();
    },
    setCap: (cap) => {
      STATE.sim5v5.cap = cap;
      STATE.sim5v5.activePreset = '';
      renderSim5v5Panel();
    },
    renameSide: (side, val) => {
      if (side === 'A') {
        STATE.sim5v5.teamANamePair = null;
        STATE.sim5v5.teamAName = val || L('Team Blue', '蓝队');
      } else {
        STATE.sim5v5.teamBNamePair = null;
        STATE.sim5v5.teamBName = val || L('Team Red', '红队');
      }
      STATE.sim5v5.activePreset = '';
      renderSim5v5Panel();
    },
    setSlot: (side, idx, playerId) => {
      const s = STATE.sim5v5;
      s.activePreset = '';
      s.lastSeries = null;
      s.lastMC = null;
      const arr = side === 'A' ? s.teamA : s.teamB;
      const prev = normalizeSlotEntry(arr[idx]);
      arr[idx] = { id: playerId, ver: prev && prev.id === playerId ? prev.ver : 'prime' };
      renderSim5v5Panel();
    },
    setSlotVer: (side, idx, ver) => {
      const s = STATE.sim5v5;
      s.activePreset = '';
      s.lastSeries = null;
      s.lastMC = null;
      const arr = side === 'A' ? s.teamA : s.teamB;
      const cur = normalizeSlotEntry(arr[idx]);
      if (cur) arr[idx] = { ...cur, ver };
      renderSim5v5Panel();
    },
    autoFillOne: (side) => {
      const s = STATE.sim5v5;
      const otherIds = new Set((side === 'A' ? s.teamB : s.teamA).map((x) => normalizeSlotEntry(x)?.id).filter(Boolean));
      const picked = autoBuildUnderCap(STATE.ranked, s.cap || 360, otherIds);
      s.activePreset = '';
      s.lastSeries = null;
      s.lastMC = null;
      if (side === 'A') s.teamA = picked;
      else s.teamB = picked;
      renderSim5v5Panel();
    },
    autoDraftBoth: () => {
      const s = STATE.sim5v5;
      if (!s.cap) s.cap = 320;
      const tA = autoBuildUnderCap(STATE.ranked, s.cap, new Set());
      const tB = autoBuildUnderCap(STATE.ranked, s.cap, new Set(tA.map((x) => x?.id).filter(Boolean)));
      s.activePreset = '';
      s.teamANamePair = [`Draft Squad A ($${s.cap})`, `选秀蓝队 ($${s.cap})`];
      s.teamBNamePair = [`Draft Squad B ($${s.cap})`, `选秀红队 ($${s.cap})`];
      s.teamAName = L(s.teamANamePair[0], s.teamANamePair[1]);
      s.teamBName = L(s.teamBNamePair[0], s.teamBNamePair[1]);
      s.teamA = tA;
      s.teamB = tB;
      s.lastSeries = null;
      s.lastMC = null;
      renderSim5v5Panel();
      showToast(L(`Auto-drafted two 8-man squads under the ${s.cap} PSI cap!`, `已在 ${s.cap} PSI 工资帽下自动选出两支 8 人轮换球队！`));
    },
    swapSides: () => {
      const s = STATE.sim5v5;
      [s.teamA, s.teamB] = [s.teamB, s.teamA];
      [s.teamAName, s.teamBName] = [s.teamBName, s.teamAName];
      [s.teamANamePair, s.teamBNamePair] = [s.teamBNamePair, s.teamANamePair];
      s.lastSeries = null;
      s.lastMC = null;
      renderSim5v5Panel();
    },
    shareMatchupCard: (payload) => openSimMatchupShareCard(payload),
    shareBracketCard: (bracket) => openBracketChampShareCard(bracket),
    copyDeepLink: () => copyCurrentDeepLink(),
    runSeries: () => {
      const s = STATE.sim5v5;
      const evA = evaluateTeam8Man(s.teamA, STATE.byId, { cap: s.cap, ruleset: s.ruleset, mode: 'playoffs' });
      const evB = evaluateTeam8Man(s.teamB, STATE.byId, { cap: s.cap, ruleset: s.ruleset, mode: 'playoffs' });
      if (!evA.complete || !evB.complete) {
        showToast(L('Fill all 5 starting slots on both teams before simulating.', '请先填满双方全部 5 个首发位置再开始模拟。'));
        return;
      }
      const odds = computeMatchupOdds(evA, evB, s.ruleset);
      s.lastSeries = simulatePlayoffSeries(evA, evB, odds, s.ruleset);
      s.flashTarget = 'series';
      renderSim5v5Panel();
      requestAnimationFrame(() => {
        document.getElementById('sim-series-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      setTimeout(() => { s.flashTarget = null; }, 600);
    },
    runSeriesMC: async () => {
      const s = STATE.sim5v5;
      const evA = evaluateTeam8Man(s.teamA, STATE.byId, { cap: s.cap, ruleset: s.ruleset, mode: 'playoffs' });
      const evB = evaluateTeam8Man(s.teamB, STATE.byId, { cap: s.cap, ruleset: s.ruleset, mode: 'playoffs' });
      if (!evA.complete || !evB.complete) {
        showToast(L('Fill all 5 starting slots on both teams first.', '请先填满双方全部 5 个首发位置。'));
        return;
      }
      const odds = computeMatchupOdds(evA, evB, s.ruleset);
      s.lastMC = await runSimSeriesMCAsync(odds, 1000);
      s.flashTarget = 'mc';
      renderSim5v5Panel();
      requestAnimationFrame(() => {
        document.getElementById('sim-mc-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      setTimeout(() => { s.flashTarget = null; }, 600);
    },
    setDuoAnchor: (pid, ver) => {
      STATE.sim5v5.duoAnchorId = pid;
      STATE.sim5v5.duoAnchorVer = ver;
      renderSim5v5Panel();
    },
    pairDuoIntoTeamA: (anchorId, anchorVer, partnerId) => {
      const pA = STATE.byId.get(anchorId);
      const pB = STATE.byId.get(partnerId);
      if (!pA || !pB) return;
      const built = buildPairedDuoMatchup(anchorId, anchorVer, partnerId, STATE.ranked, STATE.byId, STATE.sim5v5.ruleset);
      if (!built) return;
      STATE.sim5v5.subtab = 'matchup';
      STATE.sim5v5.mobilePane = 'court';
      STATE.sim5v5.activePreset = '';
      STATE.sim5v5.cap = 0;
      STATE.sim5v5.teamANamePair = [
        `${playerShortNameLang(pA, 'en')} + ${playerShortNameLang(pB, 'en')}`,
        `${playerShortNameLang(pA, 'zh')} + ${playerShortNameLang(pB, 'zh')}`,
      ];
      STATE.sim5v5.teamBNamePair = [
        `Equal-Cap Rival (${built.rivalCap})`,
        `同等实力挑战队 (${built.rivalCap})`,
      ];
      STATE.sim5v5.teamAName = L(STATE.sim5v5.teamANamePair[0], STATE.sim5v5.teamANamePair[1]);
      STATE.sim5v5.teamBName = L(STATE.sim5v5.teamBNamePair[0], STATE.sim5v5.teamBNamePair[1]);
      STATE.sim5v5.teamA = built.teamA;
      STATE.sim5v5.teamB = built.teamB;
      STATE.sim5v5.lastSeries = null;
      STATE.sim5v5.lastMC = null;
      renderSim5v5Panel();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(L(
        `Paired ${playerDisplayName(pA)} (${SLOTS_5V5[built.slotA]}) & ${playerDisplayName(pB)} (${SLOTS_5V5[built.slotB]}) vs. non-overlapping Equal-Cap Rival!`,
        `已将 ${playerDisplayName(pA)}（${SLOTS_5V5[built.slotA]}）与 ${playerDisplayName(pB)}（${SLOTS_5V5[built.slotB]}）组队，并生成零重叠同等实力挑战队！`
      ));
    },
    // Shared League / Bracket / Season callbacks
    setLeagueSource: (src) => {
      STATE.sim5v5.leagueSource = src;
      rebuildActiveLeague();
      renderSim5v5Panel();
    },
    setLeagueYear: (yr) => {
      STATE.sim5v5.leagueSource = 'year';
      STATE.sim5v5.leagueYear = yr;
      rebuildActiveLeague();
      renderSim5v5Panel();
    },
    setDurability: (val) => {
      STATE.sim5v5.durability = val;
      STATE.sim5v5.seasonResult = null;
      STATE.sim5v5.leagueMC = null;
      renderSim5v5Panel();
    },
    openTeamEditor: (idx) => {
      const opening = idx !== null && STATE.sim5v5.editingTeamIdx !== idx;
      STATE.sim5v5.editingTeamIdx = STATE.sim5v5.editingTeamIdx === idx ? null : idx;
      renderSim5v5Panel();
      if (opening) {
        requestAnimationFrame(() => {
          document.getElementById('lg-roster-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    },
    resetLeagueTeam: (tidx) => {
      const orig = STATE.sim5v5.leagueOriginals?.[tidx];
      if (!orig) return;
      STATE.sim5v5.leagueTeams[tidx] = {
        ...orig,
        roster: orig.roster.map((x) => (x ? { ...normalizeSlotEntry(x) } : null)),
        custom: false,
      };
      STATE.sim5v5.seasonResult = null;
      STATE.sim5v5.leagueMC = null;
      STATE.sim5v5.bracket = createPlayoffBracket(STATE.sim5v5.leagueTeams, STATE.byId, { ruleset: STATE.sim5v5.ruleset });
      renderSim5v5Panel();
      showToast(L(`Restored "${orig.name}" to its authentic original 8-man roster.`, `已将「${orig.name}」恢复为原始 8 人阵容。`));
    },
    renameLeagueTeam: (tidx, nm) => {
      const tm = STATE.sim5v5.leagueTeams[tidx];
      if (!tm) return;
      tm.name = nm || tm.name;
      tm.fullName = tm.name;
      tm.custom = true;
      renderSim5v5Panel();
    },
    setLeagueTeamSlot: (tidx, slotIdx, pid) => {
      const tm = STATE.sim5v5.leagueTeams[tidx];
      if (!tm) return;
      tm.roster[slotIdx] = { id: pid, ver: 'prime' };
      tm.custom = true;
      STATE.sim5v5.seasonResult = null;
      STATE.sim5v5.leagueMC = null;
      STATE.sim5v5.bracket = createPlayoffBracket(STATE.sim5v5.leagueTeams, STATE.byId, { ruleset: STATE.sim5v5.ruleset });
      renderSim5v5Panel();
    },
    setLeagueTeamSlotVer: (tidx, slotIdx, ver) => {
      const tm = STATE.sim5v5.leagueTeams[tidx];
      if (!tm) return;
      const cur = normalizeSlotEntry(tm.roster[slotIdx]);
      if (cur) tm.roster[slotIdx] = { ...cur, ver };
      tm.custom = true;
      STATE.sim5v5.seasonResult = null;
      STATE.sim5v5.leagueMC = null;
      STATE.sim5v5.bracket = createPlayoffBracket(STATE.sim5v5.leagueTeams, STATE.byId, { ruleset: STATE.sim5v5.ruleset });
      renderSim5v5Panel();
    },
    injectCustomTeamA: () => {
      const s = STATE.sim5v5;
      if (!s.leagueTeams.length) rebuildActiveLeague();
      const targetIdx = 0;
      const old = s.leagueTeams[targetIdx];
      s.leagueTeams[targetIdx] = {
        id: 'custom_team_a',
        tm: 'EXP',
        year: s.leagueYear,
        conf: old?.conf || 'E',
        name: s.teamAName.slice(0, 26),
        fullName: s.teamAName,
        roster: s.teamA.map((x) => (x ? { ...normalizeSlotEntry(x) } : null)),
        custom: true,
      };
      s.seasonResult = null;
      s.leagueMC = null;
      s.editingTeamIdx = targetIdx;
      s.bracket = createPlayoffBracket(s.leagueTeams, STATE.byId, { ruleset: s.ruleset });
      renderSim5v5Panel();
      showToast(L(`Injected "${s.teamAName}" into the league — ready to simulate 82 games or Playoffs!`, `已将「${s.teamAName}」投入本联赛 — 现可直接模拟 82 场常规赛或季后赛！`));
    },
    runRegularSeason: async () => {
      const s = STATE.sim5v5;
      const btn = document.getElementById('btn-rs-sim');
      if (btn) { btn.disabled = true; btn.textContent = L('Simulating 82G…', '正在模拟 82 场…'); }
      s.seasonResult = await runSimSeasonAsync(s.leagueTeams, STATE.byId, { ruleset: s.ruleset, durability: s.durability }, getLang());
      s.bracket = createPlayoffBracket(s.leagueTeams, STATE.byId, { ruleset: s.ruleset }, s.seasonResult);
      renderSim5v5Panel();
      const top = s.seasonResult?.overall?.[0];
      if (top) {
        showToast(L(`82-Game Season complete! #1 Seed: ${top.team.name} (${top.w}–${top.l}) · MVP: ${playerDisplayName(s.seasonResult.awards.mvp?.player)}`, `82 场常规赛模拟完成！联盟第一：${top.team.name} (${top.w}–${top.l}) · MVP：${playerDisplayName(s.seasonResult.awards.mvp?.player)}`));
      }
    },
    launchSeededPlayoffs: () => {
      const s = STATE.sim5v5;
      s.bracket = createPlayoffBracket(s.leagueTeams, STATE.byId, { ruleset: s.ruleset }, s.seasonResult);
      s.subtab = 'bracket';
      renderSim5v5Panel();
    },
    simBracketRound: () => {
      const s = STATE.sim5v5;
      if (!s.bracket) s.bracket = createPlayoffBracket(s.leagueTeams, STATE.byId, { ruleset: s.ruleset }, s.seasonResult);
      simNextPlayoffRound(s.bracket, STATE.byId);
      renderSim5v5Panel();
    },
    simBracketFull: () => {
      const s = STATE.sim5v5;
      if (!s.bracket) s.bracket = createPlayoffBracket(s.leagueTeams, STATE.byId, { ruleset: s.ruleset }, s.seasonResult);
      simFullPlayoffs(s.bracket, STATE.byId);
      renderSim5v5Panel();
    },
    resetBracket: () => {
      const s = STATE.sim5v5;
      s.bracket = createPlayoffBracket(s.leagueTeams, STATE.byId, { ruleset: s.ruleset }, s.seasonResult);
      renderSim5v5Panel();
    },
    runLeagueMC: async () => {
      const s = STATE.sim5v5;
      const b1 = document.getElementById('btn-br-mc');
      const b2 = document.getElementById('btn-rs-mc');
      if (b1) { b1.disabled = true; b1.textContent = L('Running 100×…', '模拟 100 季中…'); }
      if (b2) { b2.disabled = true; b2.textContent = L('Running 100×…', '模拟 100 季中…'); }
      s.leagueMC = await runSimLeagueMCAsync(s.leagueTeams, STATE.byId, { ruleset: s.ruleset, durability: s.durability }, 100, getLang());
      renderSim5v5Panel();
      const fav = s.leagueMC[0];
      if (fav) showToast(L(`100-Season Monte Carlo complete — Favorite: ${fav.team.name} (${fav.titlePct.toFixed(0)}% title odds, ~${fav.avgWins.toFixed(1)}W).`, `100 季蒙特卡洛模拟完成 — 夺冠头号热门：${fav.team.name}（夺冠率 ${fav.titlePct.toFixed(0)}%，均胜 ${fav.avgWins.toFixed(1)} 场）。`));
    },
    commitRingToWhatIf: (champTeam, heroId) => {
      const p = STATE.byId.get(heroId);
      if (!p) return;
      const { arch, rolePts } = classifySimulatedRing(champTeam, heroId, STATE.byId);
      clonePlayerIntoWhatIf(
        heroId,
        (o) => {
          const lastYr = o.seasons.length ? o.seasons[o.seasons.length - 1][0] + 1 : 2028;
          const best = o.seasons.slice().sort((a, b) => b[12] - a[12])[0];
          const simS = best ? best.slice() : [lastYr, 0, champTeam.tm || 'SIM', 76, 2700, 740, p.ppg, p.rpg, p.apg, 61.0, 9.0, 14.0, 3.2, 1.0, 3.1, 1.0, 4.0, 0, null, 0, 76, p.pos || 'SF'];
          simS[0] = lastYr;
          simS[2] = champTeam.tm || 'SIM';
          simS[5] = Math.max(680, simS[5] || 720);
          simS[17] = 0;
          o.seasons.push(simS);
          o.honors.fmvp = (o.honors.fmvp || 0) + 1;
          o.honors.champ_role = Number(((o.honors.champ_role || 0) + rolePts).toFixed(2));
          o.honors.all_nba_1 = (o.honors.all_nba_1 || 0) + 1;
          o.honors.all_star = (o.honors.all_star || 0) + 1;
        },
        [
          `${p.n} (+Simulated ${arch} Title w/ ${champTeam.name})`,
          `${playerDisplayName(p)}（+模拟「${getArchetypeLabel(arch)}」总冠军 · ${champTeam.name}）`,
        ]
      );
      switchView('whatif');
      showToast(L(`Committed simulated ${arch} Title (+${rolePts.toFixed(2)} role pts) & FMVP for ${playerDisplayName(p)} into What-If Sandbox!`, `已将「${getArchetypeLabel(arch)}」模拟总冠军（+${rolePts.toFixed(2)} 含金量分）与 FMVP 导入 ${playerDisplayName(p)} 的假设推演！`));
    },
  });
  syncUrlHash();
}

function renderRulesPanel() {
  renderRulesView(document.getElementById('rules-body'), {
    onNavigate: (viewId) => switchView(viewId),
  });
}

/* ===================================================
   UNIFIED v3.0 LAZY PILLAR VIEW RENDERERS
   =================================================== */
function renderLoadingPlaceholder(container, msgEn, msgZh) {
  if (!container) return;
  container.innerHTML = `<div class="sheet" style="padding:36px 24px;text-align:center;color:var(--muted)">${L(msgEn, msgZh)}</div>`;
}

async function renderLivePanel() {
  const container = document.getElementById('live-body');
  if (!container) return;
  if (!STATE.pulse) {
    renderLoadingPlaceholder(container, 'Loading 2026–27 live pulse & 500× title simulations…', '正在加载 2026–27 实时战报与 500 季夺冠模拟…');
    await ensurePulseLoaded();
    if (STATE.pillar !== 'live') return;
  }
  const mod = await loadPulseMod();
  if (STATE.pillar !== 'live') return;
  refreshDataFacade();
  mod.renderPulseView(container, STATE, {
    openPlayer: (pid, ptab = 'overview') => openDossier(pid, ptab),
    openCompare: (a, b) => {
      STATE.cmpA = a;
      STATE.cmpB = b;
      STATE.preferredCmpA = a;
      STATE.preferredCmpB = b;
      navigateTo('compare', 'h2h');
    },
    openDraftArena: () => navigateTo('arena', 'draft'),
    sharePulsePoster: () => openPulseShareCard(),
    rerender: () => {
      renderLivePanel();
      syncUrlHash();
    },
  });
}

async function renderSeasonsPanel() {
  const container = document.getElementById('seasons-body');
  if (!container) return;
  if (!STATE.seasonsLoaded) {
    renderLoadingPlaceholder(container, 'Loading all 27,506 single-season records (1947–2027)…', '正在加载 1947–2027 全部 27,506 条单赛季记录…');
    await ensureSeasonsLoaded();
    if (STATE.activeView !== 'seasons') return;
  }
  ensureAllSeasonsIndex();
  const mod = await loadArchiveMod();
  if (STATE.activeView !== 'seasons') return;
  mod.renderArchiveView(container, STATE, {
    openPlayer: (pid, ptab = 'seasons') => openDossier(pid, ptab),
    showTooltip: showLabTooltip,
    moveTooltip: moveLabTooltip,
    hideTooltip: hideLabTooltip,
    rerender: () => {
      renderSeasonsPanel();
      syncUrlHash();
    },
  }, 'seasons');
}

async function renderMapPanel() {
  const container = document.getElementById('map-body');
  if (!container) return;
  const mod = await loadArchiveMod();
  if (STATE.activeView !== 'map') return;
  refreshDataFacade();
  mod.renderArchiveView(container, STATE, {
    openPlayer: (pid, ptab = 'overview') => openDossier(pid, ptab),
    shareScatterPoster: (info) => openScatterShareCard(info),
    showTooltip: showLabTooltip,
    moveTooltip: moveLabTooltip,
    hideTooltip: hideLabTooltip,
    rerender: () => {
      renderMapPanel();
      syncUrlHash();
    },
  }, 'map');
}

async function renderMultiPanel() {
  const container = document.getElementById('multi-body');
  if (!container) return;
  if (!STATE.seasonsLoaded) {
    renderLoadingPlaceholder(container, 'Loading full single-season archive for 2–4 player comparison…', '正在加载完整单季档案以支持 2–4 人横向对比…');
    await ensureSeasonsLoaded();
    if (STATE.activeView !== 'multi') return;
  }
  const mod = await loadCompareExtMod();
  if (STATE.activeView !== 'multi') return;
  refreshDataFacade();
  mod.renderMultiCompareView(container, STATE, {
    openPlayer: (pid, ptab = 'overview') => openDossier(pid, ptab),
    rerender: () => {
      renderMultiPanel();
      syncUrlHash();
    },
  });
}

async function renderBlindPanel() {
  const container = document.getElementById('blind-body');
  if (!container) return;
  const mod = await loadCompareExtMod();
  if (STATE.activeView !== 'blind') return;
  refreshDataFacade();
  mod.renderBlindResumeView(container, STATE, {
    openPlayer: (pid, ptab = 'overview') => openDossier(pid, ptab),
    openH2H: (a, b) => {
      STATE.cmpA = a;
      STATE.cmpB = b;
      STATE.preferredCmpA = a;
      STATE.preferredCmpB = b;
      navigateTo('compare', 'h2h');
    },
    shareBlindPoster: (payload) => openBlindShareCard(payload),
    rerender: () => renderBlindPanel(),
  });
}

function makeDraftCallbacks() {
  return {
    rerender: () => {
      renderDraftPanel();
      syncUrlHash();
    },
    showToast,
    isDraftActive: () => STATE.pillar === 'arena' && STATE.pillarTab.arena === 'draft',
    buildDraftUrl,
    shareDraftPkPoster: (payload) => openDraftPkShareCard(payload),
  };
}

async function renderDraftPanel() {
  const container = document.getElementById('draft-body');
  if (!container) return;
  if (!STATE.seasonsLoaded) {
    renderLoadingPlaceholder(container, 'Loading 5,479 NBA/ABA players & franchise rosters for Spin-Draft 5v5…', '正在加载 5,479 名历史球星与 30 支队史名册以启动转盘 5v5 选秀…');
    await ensureSeasonsLoaded();
    if (STATE.activeView !== 'draft') return;
  }
  const mod = await loadDraftMod();
  if (STATE.activeView !== 'draft') return;
  if (!STATE.draft) STATE.draft = mod.createInitialDraftState();
  refreshDataFacade();
  mod.renderDraftArena(container, STATE, makeDraftCallbacks());
}

async function renderTradePanel() {
  const container = document.getElementById('trade-body');
  if (!container) return;
  if (!STATE.seasonsLoaded) {
    renderLoadingPlaceholder(container, 'Loading historical 8-man league rosters for Trade Machine…', '正在加载各赛季 8 人轮换名册以启动交易模拟器…');
    await ensureSeasonsLoaded();
    if (STATE.activeView !== 'trade') return;
  }
  const mod = await loadGmMod();
  if (STATE.activeView !== 'trade') return;
  refreshDataFacade();
  mod.renderGmView(container, STATE, {
    openPlayer: (pid, ptab = 'overview') => openDossier(pid, ptab),
    shareTradePoster: (tr, yr) => openTradeShareCard(tr, yr),
    switchArenaTab: (tab) => navigateTo('arena', tab),
    rerender: () => {
      renderTradePanel();
      syncUrlHash();
    },
  }, 'trade');
}

async function renderDynastyPanel() {
  const container = document.getElementById('dynasty-body');
  if (!container) return;
  if (!STATE.seasonsLoaded || !STATE.agingLoaded) {
    renderLoadingPlaceholder(container, 'Loading aging curves & league rosters for 5-Year Dynasty…', '正在加载历史年龄曲线与球队阵容以启动五年王朝模拟…');
    await Promise.all([ensureSeasonsLoaded(), ensureAgingLoaded()]);
    if (STATE.activeView !== 'dynasty') return;
  }
  const mod = await loadGmMod();
  if (STATE.activeView !== 'dynasty') return;
  refreshDataFacade();
  mod.renderGmView(container, STATE, {
    openPlayer: (pid, ptab = 'overview') => openDossier(pid, ptab),
    shareDynastyPoster: (dyn, yr) => openDynastyShareCard(dyn, yr),
    switchArenaTab: (tab) => navigateTo('arena', tab),
    rerender: () => {
      renderDynastyPanel();
      syncUrlHash();
    },
  }, 'dynasty');
}

async function renderEssaysPanel() {
  const container = document.getElementById('essays-body');
  if (!container) return;
  if (!STATE.seasonsLoaded) {
    renderLoadingPlaceholder(container, 'Loading 5,479 full careers for Interactive Visual Essays…', '正在加载 5,479 位球星完整档案以驱动交互式数据专题…');
    await ensureSeasonsLoaded();
    if (STATE.activeView !== 'essays') return;
  }
  const mod = await loadEssaysMod();
  if (STATE.activeView !== 'essays') return;
  refreshDataFacade();
  mod.renderEssaysView(container, STATE, {
    openPlayer: (pid, ptab = 'overview') => openDossier(pid, ptab),
    showTooltip: showLabTooltip,
    moveTooltip: moveLabTooltip,
    hideTooltip: hideLabTooltip,
    rerender: () => {
      renderEssaysPanel();
      syncUrlHash();
    },
  });
}

function resolveSectionFor(pillar, tab) {
  if (pillar === 'rankings') {
    if (tab === 'seasons') return 'seasons';
    if (tab === 'map') return 'map';
    if (tab === 'franchises' || tab === 'cohorts') return 'franchises';
    return 'leaderboard';
  }
  if (pillar === 'live') return 'live';
  if (pillar === 'compare') {
    if (tab === 'multi') return 'multi';
    if (tab === 'blind') return 'blind';
    return 'compare';
  }
  if (pillar === 'arena') {
    if (tab === 'draft') return 'draft';
    if (tab === 'trade') return 'trade';
    if (tab === 'dynasty') return 'dynasty';
    return 'sim5v5';
  }
  if (pillar === 'studio') {
    if (tab === 'whatif') return 'whatif';
    if (tab === 'essays') return 'essays';
    if (tab === 'rules') return 'rules';
    return 'weightlab';
  }
  return 'leaderboard';
}

function renderActiveView() {
  const v = STATE.activeView;
  if (v === 'leaderboard') renderLeaderboard();
  else if (v === 'seasons') renderSeasonsPanel();
  else if (v === 'map') renderMapPanel();
  else if (v === 'franchises') renderFranchisesPanel();
  else if (v === 'live') renderLivePanel();
  else if (v === 'compare') renderCompare();
  else if (v === 'multi') renderMultiPanel();
  else if (v === 'blind') renderBlindPanel();
  else if (v === 'draft') renderDraftPanel();
  else if (v === 'sim5v5') renderSim5v5Panel();
  else if (v === 'trade') renderTradePanel();
  else if (v === 'dynasty') renderDynastyPanel();
  else if (v === 'weightlab') { renderSavedProfilesBar(); syncLabTabUI(); syncLabPreviewTabUI(); renderLabPreview(); renderMonteCarloPanel(); }
  else if (v === 'whatif') renderWhatIfResult();
  else if (v === 'essays') renderEssaysPanel();
  else if (v === 'rules') renderRulesPanel();
}

function syncLabPreviewTabUI() {
  const active = STATE.labPreviewTab || 'top15';
  document.querySelectorAll('#lab-preview-tabs .lab-ptab').forEach((b) => {
    const isAct = b.dataset.ptab === active;
    b.classList.toggle('active', isAct);
    b.setAttribute('aria-selected', String(isAct));
  });
  document.querySelectorAll('#lab-inspector-card .lab-ppane').forEach((pane) => {
    const show = pane.dataset.ppane === active;
    pane.classList.toggle('active', show);
    pane.hidden = !show;
  });
}

function syncSubbarsUI() {
  const pillar = STATE.pillar;
  const tab = STATE.pillarTab[pillar];
  const barSpec = [
    ['rankings', 'rankings-subbar', 'rtab'],
    ['live', 'live-subbar', 'ltab'],
    ['compare', 'compare-subbar', 'ctab'],
    ['arena', 'arena-subbar', 'atab'],
    ['studio', 'studio-subbar', 'stab'],
  ];
  for (const [pKey, barId, attr] of barSpec) {
    const bar = document.getElementById(barId);
    if (!bar) continue;
    bar.hidden = pillar !== pKey;
    if (pillar === pKey) {
      bar.querySelectorAll('.subbar-tab').forEach((b) => {
        const isAct = b.dataset[attr] === tab;
        b.classList.toggle('active', isAct);
        b.setAttribute('aria-selected', String(isAct));
      });
    }
  }

  // Contextual sub-switches inside Franchises/Cohorts and Arena 8v8/Season
  const cohSw = document.getElementById('cohorts-switch');
  if (cohSw) {
    cohSw.hidden = !(pillar === 'rankings' && tab === 'cohorts');
    cohSw.querySelectorAll('.subtab').forEach((b) =>
      b.classList.toggle('active', b.dataset.csub === (STATE.cohortSub || 'drafts'))
    );
  }
  const simBar = document.getElementById('sim-subtabs');
  if (simBar && pillar === 'arena' && (tab === 'matchup' || tab === 'season')) {
    const showMatchup = tab === 'matchup';
    simBar.querySelectorAll('[data-simtab]').forEach((b) => {
      const k = b.dataset.simtab;
      const visible = showMatchup ? (k === 'matchup' || k === 'duo') : (k === 'season' || k === 'bracket');
      b.hidden = !visible;
      b.classList.toggle('active', k === STATE.sim5v5.subtab);
    });
  }
}

async function ensureViewInitialized(viewId) {
  if (['compare', 'franchises', 'sim5v5', 'weightlab', 'whatif'].includes(viewId)) {
    if (!STATE.seasonsLoaded) {
      await ensureSeasonsLoaded();
    }
  }
  if (viewId === 'weightlab' && !STATE.initializedViews.has('weightlab')) {
    STATE.initializedViews.add('weightlab');
    buildWeightLabUI();
    renderSavedProfilesBar();
  }
  if (viewId === 'whatif' && !STATE.initializedViews.has('whatif')) {
    STATE.initializedViews.add('whatif');
    if (!STATE.whatIf.seasons.length) {
      clonePlayerIntoWhatIf('jordami01', (o) => {
        o.seasons = o.seasons.filter((s) => s[0] <= 1998);
      }, ['Michael Jordan (Bulls Only — No Wizards)', '迈克尔·乔丹（仅公牛时期，去除奇才两年）']);
    }
  }
  if (viewId === 'sim5v5' && !STATE.initializedViews.has('sim5v5')) {
    STATE.initializedViews.add('sim5v5');
    if (!STATE.sim5v5.leagueTeams.length && STATE.players.length) rebuildActiveLeague();
  }
}

async function navigateTo(pillar, tab = null, opts = {}) {
  const fromPop = Boolean(opts.fromPop);
  clearToast();
  hideLabTooltip();

  const nextPillar = ['rankings', 'live', 'compare', 'arena', 'studio'].includes(pillar) ? pillar : 'rankings';
  const nextTab = tab || STATE.pillarTab[nextPillar];
  const prevPillar = STATE.pillar;
  const prevTab = STATE.pillarTab[prevPillar];
  const prevView = STATE.activeView;

  // Lifecycle cleanup when leaving media or timer views
  if (prevView === 'rules' && !(nextPillar === 'studio' && nextTab === 'rules')) {
    pauseRulesVideo();
  }
  if (prevView === 'draft' && !(nextPillar === 'arena' && nextTab === 'draft')) {
    draftModuleRef?.stopDraftTimers?.();
  }

  STATE.pillar = nextPillar;
  STATE.pillarTab[nextPillar] = nextTab;

  // Keep nested sub-modes cleanly aligned with the selected Level-2 tab
  if (nextPillar === 'rankings') {
    if (nextTab === 'franchises') STATE.franchiseSubtab = 'franchise';
    else if (nextTab === 'cohorts') STATE.franchiseSubtab = STATE.cohortSub || 'drafts';
  } else if (nextPillar === 'arena') {
    if (nextTab === 'matchup' && !['matchup', 'duo'].includes(STATE.sim5v5.subtab)) {
      STATE.sim5v5.subtab = 'matchup';
    } else if (nextTab === 'season' && !['season', 'bracket'].includes(STATE.sim5v5.subtab)) {
      STATE.sim5v5.subtab = 'season';
    }
  }

  const sectionId = resolveSectionFor(nextPillar, nextTab);
  STATE.activeView = sectionId;
  document.body.classList.toggle('is-arena-dark', nextPillar === 'arena');

  document.querySelectorAll('.nav-tab, .mb-tab').forEach((el) => {
    const isAct = el.dataset.pillar === nextPillar;
    el.classList.toggle('active', isAct);
    el.setAttribute('aria-selected', String(isAct));
  });
  document.querySelectorAll('.view-panel').forEach((p) =>
    p.classList.toggle('active', p.id === `view-${sectionId}`)
  );
  syncSubbarsUI();
  renderCompareDock();

  if (!fromPop && (prevPillar !== nextPillar || prevTab !== nextTab)) {
    try {
      window.history.pushState({ pillar: nextPillar, tab: nextTab, view: sectionId }, '');
    } catch { /* ignore */ }
  }

  await ensureViewInitialized(sectionId);
  if (STATE.pillar !== nextPillar || STATE.pillarTab[nextPillar] !== nextTab) return;

  if (sectionId === 'leaderboard') {
    if (STATE.dirtyViews.has('leaderboard') || !document.querySelector('#lb-tbody tr')) renderLeaderboard();
    renderRankingsLiveTicker();
  } else {
    renderActiveView();
  }
  STATE.dirtyViews.delete(sectionId);
  syncUrlHash();
}

async function switchView(viewId, fromPop = false) {
  if (viewId === 'leaderboard') return navigateTo('rankings', 'alltime', { fromPop });
  if (viewId === 'franchises') {
    const tab = STATE.franchiseSubtab === 'franchise' ? 'franchises' : 'cohorts';
    if (tab === 'cohorts') STATE.cohortSub = STATE.franchiseSubtab === 'decades' ? 'decades' : 'drafts';
    return navigateTo('rankings', tab, { fromPop });
  }
  if (viewId === 'compare') return navigateTo('compare', 'h2h', { fromPop });
  if (viewId === 'sim5v5') {
    const tab = ['season', 'bracket'].includes(STATE.sim5v5.subtab) ? 'season' : 'matchup';
    return navigateTo('arena', tab, { fromPop });
  }
  if (viewId === 'weightlab') return navigateTo('studio', 'weights', { fromPop });
  if (viewId === 'whatif') return navigateTo('studio', 'whatif', { fromPop });
  if (viewId === 'rules') return navigateTo('studio', 'rules', { fromPop });
  return navigateTo('rankings', 'alltime', { fromPop });
}

function setScope(scope) {
  STATE.scope = scope;
  STATE.page = 1;
  document.querySelectorAll('.scope-btn').forEach((b) => b.classList.toggle('active', b.dataset.scope === scope));
  const mbSel = document.getElementById('f-scope-mb');
  if (mbSel) mbSel.value = scope;
  recomputeAndRender();
}

/* ===========================
   BOOTSTRAP
   =========================== */
let appEventsWired = false;

async function init() {
  const loadingEl = document.getElementById('loading-banner');
  const errBox = document.getElementById('loading-error');
  const errMsg = document.getElementById('loading-error-msg');
  if (errBox) errBox.hidden = true;
  if (loadingEl) loadingEl.style.display = '';

  try {
    const bundle = await fetchInitialLeaderboardBundle();
    const db = bundle.db;
    STATE.db = db;
    STATE.manifest = bundle.manifest;
    STATE.seasonsLoaded = bundle.seasonsLoaded;
    STATE.seasonsPromise = null;
    STATE.allSeasons = null;
    STATE.sortedDimPools = null;
    STATE.players = db.players;
    STATE.defaults = cloneWeights(db.defaults);
    const hashWeights = decodeWeightsFromHash(window.location.hash, db.defaults);
    STATE.weights = hashWeights ? hashWeights : cloneWeights(db.defaults);
    if (hashWeights) STATE.activePreset = '';
    STATE.dataVersion = db.meta?.live?.data_version || 0;
    STATE.timeYear = db.meta?.live?.season || db.meta?.completed_season || 2027;
    STATE.gmYear = STATE.timeYear;
    STATE.dynasty.curYear = STATE.timeYear;
    const initSl = document.getElementById('sl-time-year');
    if (initSl) {
      initSl.max = String(STATE.timeYear);
      initSl.value = String(STATE.timeYear);
    }
    const liveChip = document.querySelector('#time-quick-chips .chip:last-child');
    if (liveChip) liveChip.dataset.yr = String(STATE.timeYear);
    STATE.byId = new Map();
    for (const p of STATE.players) STATE.byId.set(p.id, p);
    if (bundle.hsMatrix) markHeadshotsHydrated(bundle.hsMatrix);

    if (loadingEl) loadingEl.style.display = 'none';
    initGlobalSvgTooltips();
    initHeadshotFallbackListener();

    if (!appEventsWired) {
      appEventsWired = true;

    onHeadshotsReady(() => {
      if (STATE.pillar === 'live' && STATE.pulse) renderLivePanel();
    });

    // Brand Home button
    const brandHome = document.getElementById('brand-home');
    if (brandHome) {
      brandHome.addEventListener('click', () => {
        if (STATE.liveHubOpen) closeLiveHub();
        navigateTo('rankings', 'alltime');
      });
      brandHome.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          navigateTo('rankings', 'alltime');
        }
      });
    }

    document.getElementById('btn-live-hub')?.addEventListener('click', () => {
      if (STATE.liveHubOpen) closeLiveHub();
      else openLiveHub();
    });
    document.getElementById('btn-close-live-hub')?.addEventListener('click', () => closeLiveHub());
    document.getElementById('live-hub-backdrop')?.addEventListener('click', () => closeLiveHub());
    document.getElementById('btn-open-live-center')?.addEventListener('click', () => {
      closeLiveHub();
      navigateTo('live', 'briefing');
    });
    document.getElementById('btn-toggle-live')?.addEventListener('click', () => {
      STATE.includeLive = !STATE.includeLive;
      const maxYrNow = STATE.includeLive ? (STATE.db?.meta?.live?.season || 2027) : completedSeason();
      if (STATE.timeYear > maxYrNow) STATE.timeYear = maxYrNow;
      const sl = document.getElementById('sl-time-year');
      if (sl) { sl.max = String(maxYrNow); sl.value = String(STATE.timeYear); }
      recomputeAndRender();
    });
    document.getElementById('btn-sync-now')?.addEventListener('click', triggerManualSync);

    // Mobile Era Scope dropdown inside Filter Popover
    document.getElementById('f-scope-mb')?.addEventListener('change', (e) => setScope(e.target.value));

    // Historical Time-Slider
    const setTimeYear = (yr) => {
      STATE.timeYear = Number(yr);
      const sl = document.getElementById('sl-time-year');
      if (sl) sl.value = String(STATE.timeYear);
      document.querySelectorAll('#time-quick-chips .chip').forEach((c) =>
        c.classList.toggle('active', Number(c.dataset.yr) === STATE.timeYear)
      );
      STATE.page = 1;
      recomputeAndRender();
    };
    document.getElementById('sl-time-year').addEventListener('input', (e) => setTimeYear(e.target.value));
    document.querySelectorAll('#time-quick-chips .chip').forEach((c) =>
      c.addEventListener('click', () => setTimeYear(c.dataset.yr))
    );

    // Drafts & All-Decade Cohort Toggle
    document.querySelectorAll('#cohorts-switch .subtab').forEach((btn) =>
      btn.addEventListener('click', () => {
        STATE.cohortSub = btn.dataset.csub;
        STATE.franchiseSubtab = STATE.cohortSub;
        syncSubbarsUI();
        renderFranchisesPanel();
      })
    );

    // 1v1 Compare -> Multi & Seasons (2-4) bridge CTA
    document.getElementById('btn-h2h-to-multi')?.addEventListener('click', () => {
      const a = STATE.cmpA || 'jamesle01';
      const b = STATE.cmpB || 'jordami01';
      const extra = (STATE.ranked || []).find((p) => p.id !== a && p.id !== b)?.id || 'jokicni01';
      STATE.multiSlots = [
        { id: a, ver: 'career' },
        { id: b, ver: 'career' },
        { id: extra, ver: 'career' },
      ];
      navigateTo('compare', 'multi');
    });

    // Simulation Lab Sub-tabs & Shared Era Ruleset Selector
    document.querySelectorAll('#sim-subtabs .chip').forEach((btn) =>
      btn.addEventListener('click', () => {
        STATE.sim5v5.subtab = btn.dataset.simtab;
        syncSubbarsUI();
        renderSim5v5Panel();
      })
    );
    document.getElementById('sim-ruleset-select').addEventListener('change', (e) => {
      STATE.sim5v5.ruleset = e.target.value;
      STATE.sim5v5.lastSeries = null;
      STATE.sim5v5.lastMC = null;
      STATE.sim5v5.seasonResult = null;
      STATE.sim5v5.leagueMC = null;
      if (STATE.sim5v5.leagueTeams.length) {
        STATE.sim5v5.bracket = createPlayoffBracket(STATE.sim5v5.leagueTeams, STATE.byId, { ruleset: STATE.sim5v5.ruleset });
      }
      renderSim5v5Panel();
    });

    // Saved Formula Profiles & Shareable URL Hash
    document.getElementById('btn-prof-save').addEventListener('click', () => {
      const inp = document.getElementById('prof-name-input');
      const nm = (inp.value || '').trim();
      if (!nm) {
        showToast(L('Enter a profile name first (e.g. "Ring Culture" or "Two-Way Defense").', '请先输入公式名称（例如「冠军至上」或「攻防一体」）。'));
        inp.focus();
        return;
      }
      saveFormulaProfile(nm, STATE.weights);
      inp.value = '';
      renderSavedProfilesBar();
      showToast(L(`Saved custom formula profile "${nm}".`, `已保存自定义公式「${nm}」。`));
    });
    document.getElementById('btn-prof-share').addEventListener('click', () => copyCurrentDeepLink());
    const profCardBtn = document.getElementById('btn-prof-card');
    if (profCardBtn) profCardBtn.addEventListener('click', () => openFormulaTop10ShareCard());
    document.getElementById('btn-prof-export').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ version: 'PSI v1.4', weights: STATE.weights }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nba_psi_formula_profile.json';
      a.click();
      URL.revokeObjectURL(url);
    });
    document.getElementById('btn-prof-import').addEventListener('click', () => {
      document.getElementById('prof-import-file').click();
    });
    document.getElementById('prof-import-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const src = parsed && typeof parsed === 'object' ? (parsed.weights || parsed) : null;
        if (!src || typeof src !== 'object') throw new Error('Expected a JSON weights object');
        STATE.weights = sanitizeWeights(src, STATE.defaults);
        STATE.activePreset = '';
        buildWeightLabUI();
        recomputeAndRender();
        showToast(L(`Imported formula weights from ${file.name}.`, `已从 ${file.name} 导入自定义公式权重。`));
      } catch (err) {
        showToast(L(`Invalid JSON file: ${err.message}`, `无效的 JSON 配置文件：${err.message}`));
      }
      e.target.value = '';
    });

    document.querySelectorAll('.scope-btn').forEach((btn) =>
      btn.addEventListener('click', () => setScope(btn.dataset.scope))
    );
    const onSwitchLang = (targetLang) => {
      setLang(targetLang);
      syncWorkerLang(targetLang);
      applyStaticI18n();
      if (STATE.whatIf?.titlePair) {
        STATE.whatIf.name = L(STATE.whatIf.titlePair[0], STATE.whatIf.titlePair[1]);
      }
      buildH2HPresetsUI();
      if (STATE.initializedViews.has('weightlab')) {
        buildWeightLabUI();
        renderSavedProfilesBar();
      }
      if (STATE.initializedViews.has('whatif')) {
        renderWhatIfEditor();
      }
      markOtherViewsDirty();
      updateTopStatus();
      applyDensityUI();
      renderLiveStrip();
      renderCompareDock();
      renderActiveView();
      if (STATE.cmdOpen) renderCmdResults();
      if (STATE.dossierId) renderDossier(STATE.dossierId);
      STATE.dirtyViews.delete(STATE.activeView);
    };
    document.querySelectorAll('.lang-btn').forEach((btn) =>
      btn.addEventListener('click', () => onSwitchLang(btn.dataset.lang))
    );
    const langToggleBtn = document.getElementById('btn-lang-toggle');
    if (langToggleBtn) {
      langToggleBtn.addEventListener('click', () => onSwitchLang(isZh() ? 'en' : 'zh'));
    }

    // Primary 5-Pillar Desktop & Mobile Bottom Bar Navigation
    document.querySelectorAll('.nav-tab, .mb-tab').forEach((btn) =>
      btn.addEventListener('click', () => {
        if (STATE.liveHubOpen) closeLiveHub();
        navigateTo(btn.dataset.pillar);
      })
    );

    // Level-2 Contextual Sub-Bars across all 5 Pillars
    document.querySelectorAll('#rankings-subbar .subbar-tab').forEach((btn) =>
      btn.addEventListener('click', () => navigateTo('rankings', btn.dataset.rtab))
    );
    document.querySelectorAll('#live-subbar .subbar-tab').forEach((btn) =>
      btn.addEventListener('click', () => navigateTo('live', btn.dataset.ltab))
    );
    document.querySelectorAll('#compare-subbar .subbar-tab').forEach((btn) =>
      btn.addEventListener('click', () => navigateTo('compare', btn.dataset.ctab))
    );
    document.querySelectorAll('#arena-subbar .subbar-tab').forEach((btn) =>
      btn.addEventListener('click', () => navigateTo('arena', btn.dataset.atab))
    );
    document.querySelectorAll('#studio-subbar .subbar-tab').forEach((btn) =>
      btn.addEventListener('click', () => navigateTo('studio', btn.dataset.stab))
    );

    // Consolidated Weight Lab 4-tab Inspector
    document.querySelectorAll('#lab-preview-tabs .lab-ptab').forEach((btn) =>
      btn.addEventListener('click', () => {
        STATE.labPreviewTab = btn.dataset.ptab;
        syncLabPreviewTabUI();
      })
    );

    // WeChat Swipe-Back & Browser Back Button overlay handling
    window.addEventListener('popstate', (e) => {
      if (suppressNextPop) {
        suppressNextPop = false;
        return;
      }
      if (STATE.shareOpen) { closeShareCard(true); return; }
      if (STATE.cmdOpen) { closeCmdPalette(true); return; }
      if (STATE.liveHubOpen) { closeLiveHub(true); return; }
      if (STATE.dossierId) { closeDossier(true); return; }
      if (e.state?.pillar) {
        navigateTo(e.state.pillar, e.state.tab, { fromPop: true });
      } else if (e.state?.view && e.state.view !== STATE.activeView) {
        switchView(e.state.view, true);
      }
    });

    window.addEventListener('hashchange', () => {
      if (window.location.hash === lastWrittenHash) return;
      const r = decodeRouteHash(window.location.hash);
      if (!r) return;
      if (r.pillar) {
        if (r.cohortSub) STATE.cohortSub = r.cohortSub;
        if (r.liveWatchMode) STATE.liveWatchMode = r.liveWatchMode;
        if (r.cmpA && STATE.byId.has(r.cmpA)) { STATE.cmpA = r.cmpA; STATE.preferredCmpA = r.cmpA; }
        if (r.cmpB && STATE.byId.has(r.cmpB)) { STATE.cmpB = r.cmpB; STATE.preferredCmpB = r.cmpB; }
        if (r.multiSlots) STATE.multiSlots = r.multiSlots;
        navigateTo(r.pillar, r.tab, { fromPop: true });
      }
      const targetPid = r.player || r.pid;
      if (targetPid && STATE.byId.has(targetPid)) {
        openDossier(targetPid, r.ptab || 'overview');
      }
    });

    // Filter Popover, Time-Travel Drawer & Column Density Controls
    const filterPop = document.getElementById('filter-popover');
    const filtersBtn = document.getElementById('btn-filters-pop');
    const timeBtn = document.getElementById('btn-time-toggle');
    filtersBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      STATE.filtersOpen = !STATE.filtersOpen;
      filterPop.hidden = !STATE.filtersOpen;
      filtersBtn.setAttribute('aria-expanded', String(STATE.filtersOpen));
    });
    document.addEventListener('click', (e) => {
      if (STATE.filtersOpen && !e.target.closest('.popover-anchor')) {
        STATE.filtersOpen = false;
        filterPop.hidden = true;
        filtersBtn.setAttribute('aria-expanded', 'false');
      }
    });
    timeBtn.addEventListener('click', () => {
      STATE.timeOpen = !STATE.timeOpen;
      document.getElementById('time-slider-bar').hidden = !STATE.timeOpen;
      timeBtn.setAttribute('aria-expanded', String(STATE.timeOpen));
    });
    document.getElementById('btn-col-density').addEventListener('click', () => {
      STATE.compactMode = !STATE.compactMode;
      applyDensityUI();
    });

    document.getElementById('f-search').addEventListener('input', (e) => { STATE.search = e.target.value; STATE.page = 1; renderLeaderboard(); });
    document.getElementById('f-era').addEventListener('change', (e) => {
      STATE.era = e.target.value;
      STATE.page = 1;
      updateFilterBadge();
      renderLeaderboard();
      if (!STATE.seasonsLoaded && ['2000s', '2010s', '2020s'].includes(STATE.era)) {
        ensureSeasonsLoaded().then(() => { if (STATE.activeView === 'leaderboard') renderLeaderboard(); }).catch(() => {});
      }
    });
    document.getElementById('f-pos').addEventListener('change', (e) => { STATE.pos = e.target.value; STATE.page = 1; updateFilterBadge(); renderLeaderboard(); });
    document.getElementById('f-status').addEventListener('change', (e) => { STATE.status = e.target.value; STATE.page = 1; updateFilterBadge(); renderLeaderboard(); });
    document.getElementById('f-minseasons').addEventListener('change', (e) => { STATE.minSeasons = Number(e.target.value); STATE.page = 1; updateFilterBadge(); renderLeaderboard(); });
    document.getElementById('btn-export-csv').addEventListener('click', exportFilteredCSV);
    document.getElementById('pg-prev').addEventListener('click', () => { if (STATE.page > 1) { STATE.page--; renderLeaderboard(); } });
    document.getElementById('pg-next').addEventListener('click', () => { STATE.page++; renderLeaderboard(); });

    const syncPillarSortUI = () => {
      document.querySelectorAll('#pillar-quick-tabs .pillar-tab').forEach((c) =>
        c.classList.toggle('active', c.dataset.psort === STATE.sortKey)
      );
      document.querySelectorAll('.rank-table th.sortable').forEach((x) =>
        x.classList.toggle('sorted', x.dataset.sort === STATE.sortKey)
      );
    };

    document.querySelectorAll('#pillar-quick-tabs .pillar-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.psort;
        STATE.sortKey = k;
        STATE.sortDir = k === '_rank' ? 1 : -1;
        STATE.page = 1;
        syncPillarSortUI();
        renderLeaderboard();
      });
    });

    document.querySelectorAll('.rank-table th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const k = th.dataset.sort;
        if (STATE.sortKey === k) STATE.sortDir *= -1;
        else {
          STATE.sortKey = k;
          STATE.sortDir = k === '_rank' || k === 'n' || k === 'fr' ? 1 : -1;
        }
        syncPillarSortUI();
        STATE.page = 1;
        renderLeaderboard();
      });
    });

    // Global Sound FX Toggle Button (Web Audio Sports Soundboard)
    const sfxBtn = document.getElementById('btn-sfx-toggle');
    const syncSfxBtn = () => {
      if (!sfxBtn) return;
      const mutedNow = isSfxMuted();
      sfxBtn.classList.toggle('is-muted', mutedNow);
      sfxBtn.setAttribute('aria-pressed', String(!mutedNow));
      sfxBtn.title = mutedNow
        ? L('Sound FX: OFF (Click to enable arena audio)', '音效已静音（点击开启球馆音效）')
        : L('Sound FX: ON (Click to mute)', '球馆音效已开启（点击静音）');
      const ic = document.getElementById('sfx-toggle-icon');
      if (ic) ic.textContent = mutedNow ? '🔇' : '🔊';
      const lbl = document.getElementById('sfx-toggle-lbl');
      if (lbl) lbl.textContent = L('SFX', '音效');
    };
    syncSfxBtn();
    sfxBtn?.addEventListener('click', () => {
      toggleSfxMuted();
      syncSfxBtn();
    });

    // Global Command Palette + Keyboard Shortcuts
    document.getElementById('btn-cmd-open').addEventListener('click', openCmdPalette);
    document.getElementById('cmd-close').addEventListener('click', closeCmdPalette);
    document.getElementById('cmd-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'cmd-backdrop') closeCmdPalette();
    });
    const cmdInput = document.getElementById('cmd-input');
    cmdInput.addEventListener('input', () => {
      STATE.cmdIndex = 0;
      renderCmdResults();
    });
    cmdInput.addEventListener('keydown', (e) => {
      if (!STATE.cmdMatches.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        STATE.cmdIndex = (STATE.cmdIndex + 1) % STATE.cmdMatches.length;
        renderCmdResults();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        STATE.cmdIndex = (STATE.cmdIndex - 1 + STATE.cmdMatches.length) % STATE.cmdMatches.length;
        renderCmdResults();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const hit = STATE.cmdMatches[STATE.cmdIndex];
        if (!hit) return;
        if (e.shiftKey) {
          pinPlayerToDock(hit.id);
        } else {
          closeCmdPalette();
          openDossier(hit.id);
        }
      }
    });

    // Segmented Weight Lab Tabs + Pinned Watchlist Autocomplete
    document.querySelectorAll('#lab-subtabs .lab-subtab').forEach((btn) =>
      btn.addEventListener('click', () => {
        STATE.labTab = btn.dataset.ltab;
        syncLabTabUI();
      })
    );
    setupAutocomplete(document.getElementById('lab-watch-input'), document.getElementById('lab-watch-list'), (pid) => {
      document.getElementById('lab-watch-input').value = '';
      if (!STATE.watchlist.includes(pid)) STATE.watchlist.unshift(pid);
      renderWatchlist();
    });

    document.getElementById('dossier-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'dossier-backdrop') closeDossier();
    });
    window.addEventListener('keydown', (e) => {
      // Focus traps for open modal dialogs (WAI-ARIA APG)
      if (STATE.shareOpen) trapModalFocus(document.querySelector('#share-modal-backdrop .share-modal-dialog'), e);
      else if (STATE.cmdOpen) trapModalFocus(document.querySelector('#cmd-backdrop .cmd-dialog'), e);
      else if (STATE.liveHubOpen) trapModalFocus(document.getElementById('live-hub-panel'), e);
      else if (STATE.dossierId) trapModalFocus(document.querySelector('#dossier-backdrop .drawer'), e);

      const tag = (document.activeElement?.tagName || '').toUpperCase();
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (STATE.cmdOpen) closeCmdPalette();
        else openCmdPalette();
        return;
      }
      if (e.key === '/' && !inField && !STATE.cmdOpen && !STATE.shareOpen) {
        e.preventDefault();
        openCmdPalette();
        return;
      }
      if (e.key === 'Escape') {
        if (STATE.shareOpen) { closeShareCard(); return; }
        if (STATE.cmdOpen) { closeCmdPalette(); return; }
        if (STATE.filtersOpen) { STATE.filtersOpen = false; filterPop.hidden = true; filtersBtn.setAttribute('aria-expanded', 'false'); return; }
        if (STATE.liveHubOpen) { closeLiveHub(); return; }
        if (STATE.dossierId) { closeDossier(); return; }
      }
      if (STATE.dossierId && !STATE.cmdOpen && !STATE.shareOpen && !inField) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); stepDossierRank(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); stepDossierRank(1); }
        return;
      }
      // Linear-style Leaderboard keyboard navigation (↑/↓ row focus, Enter Dossier, c Pin Compare)
      if (STATE.activeView === 'leaderboard' && !STATE.dossierId && !STATE.cmdOpen && !STATE.shareOpen && !STATE.liveHubOpen && !inField) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          updateLeaderboardKbFocus(1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          updateLeaderboardKbFocus(-1);
        } else if (e.key === 'Enter' && STATE.kbRowIndex >= 0) {
          if (e.target?.closest?.('button, a')) return;
          const focusedTr = document.querySelectorAll('#lb-tbody tr[data-pid]')[STATE.kbRowIndex];
          if (focusedTr?.dataset?.pid) {
            e.preventDefault();
            openDossier(focusedTr.dataset.pid);
          }
        } else if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey && !e.altKey && STATE.kbRowIndex >= 0) {
          const focusedTr = document.querySelectorAll('#lb-tbody tr[data-pid]')[STATE.kbRowIndex];
          if (focusedTr?.dataset?.pid) {
            e.preventDefault();
            pinPlayerToDock(focusedTr.dataset.pid);
          }
        }
      }
    });

    buildH2HPresetsUI();
    setupAutocomplete(document.getElementById('cmp-input-a'), document.getElementById('cmp-list-a'), (pid) => {
      STATE.cmpA = pid;
      STATE.preferredCmpA = pid;
      renderCompare();
    });
    setupAutocomplete(document.getElementById('cmp-input-b'), document.getElementById('cmp-list-b'), (pid) => {
      STATE.cmpB = pid;
      STATE.preferredCmpB = pid;
      renderCompare();
    });
    const cmpSwapBtn = document.getElementById('btn-cmp-swap');
    if (cmpSwapBtn) {
      cmpSwapBtn.addEventListener('click', () => {
        [STATE.cmpA, STATE.cmpB] = [STATE.cmpB, STATE.cmpA];
        [STATE.preferredCmpA, STATE.preferredCmpB] = [STATE.preferredCmpB, STATE.preferredCmpA];
        renderCompare();
      });
    }

    document.getElementById('btn-reset-weights').addEventListener('click', () => {
      STATE.activePreset = 'default';
      STATE.weights = cloneWeights(STATE.defaults);
      buildWeightLabUI();
      recomputeAndRender();
      syncUrlHash();
    });

    document.getElementById('btn-run-mc-audit').addEventListener('click', async () => {
      const btn = document.getElementById('btn-run-mc-audit');
      btn.disabled = true;
      btn.textContent = L('Running 300…', '正在运行 300 轮…');
      await ensureSeasonsLoaded();
      const t0 = performance.now();
      STATE.mcAudit = await runMcAuditAsync(
        STATE.ranked,
        STATE.byId,
        STATE.db?.meta || null,
        STATE.weights,
        STATE.includeLive,
        hasLivePlayoffs(),
        {
          runs: 300,
          jitter: 0.20,
          maxYear: activeMaxYear(),
        }
      );
      const ms = Math.round(performance.now() - t0);
      btn.disabled = false;
      btn.textContent = L('Re-Run 300-Trial Audit', '重新运行 300 次审计');
      renderMonteCarloPanel();
      STATE.dirtyViews.add('leaderboard');
      if (STATE.activeView === 'leaderboard') renderLeaderboard();
      const leader = STATE.mcAudit.goatOdds[0];
      showToast(L(
        `Monte Carlo Audit (300 trials · ±20% weights) finished in ${ms}ms — #1 Odds: ${leader ? `${leader.name} (${leader.pct.toFixed(0)}%)` : 'ready'}.`,
        `蒙特卡洛审计（300 轮 · ±20% 权重）耗时 ${ms}ms 完成 — 历史第一概率：${leader ? `${playerDisplayName(leader.name)} (${leader.pct.toFixed(0)}%)` : '已就绪'}。`
      ));
    });

    setupAutocomplete(document.getElementById('wi-clone-input'), document.getElementById('wi-clone-list'), (pid) => {
      document.getElementById('wi-clone-input').value = '';
      clonePlayerIntoWhatIf(pid);
    });
    document.getElementById('wi-mj-no-wiz').addEventListener('click', () => {
      clonePlayerIntoWhatIf('jordami01', (o) => {
        o.seasons = o.seasons.filter((s) => s[0] <= 1998);
      }, ['Michael Jordan (Bulls Only — No Wizards)', '迈克尔·乔丹（仅公牛时期，去除奇才两年）']);
    });
    document.getElementById('wi-wemby-proj').addEventListener('click', () => {
      clonePlayerIntoWhatIf('wembavi01', (o) => {
        const startYr = o.seasons.length ? o.seasons[o.seasons.length - 1][0] + 1 : 2028;
        for (let yr = startYr; yr < startYr + 5; yr++) {
          o.seasons.push([yr, 0, 'SAS', 75, 2650, 720, 28.5, 11.8, 5.2, 62.5, 11.5, 15.0, 3.6, 1.0, 3.4, 1.0, 4.5, 0, null, 0, 75, 'C']);
        }
        o.honors.mvp = (o.honors.mvp || 0) + 2;
        o.honors.dpoy = (o.honors.dpoy || 0) + 3;
        o.honors.fmvp = (o.honors.fmvp || 0) + 2;
        o.honors.champ_role = (o.honors.champ_role || 0) + 2.0;
        o.honors.all_nba_1 = (o.honors.all_nba_1 || 0) + 5;
        o.honors.all_def_1 = (o.honors.all_def_1 || 0) + 5;
        o.honors.all_star = (o.honors.all_star || 0) + 5;
      }, ['Victor Wembanyama (+5 Projected Peak Yrs & 2 Titles)', '维克托·文班亚马（推演 +5 巅峰季与 2 冠）']);
    });
    document.getElementById('wi-jokic-proj').addEventListener('click', () => {
      clonePlayerIntoWhatIf('jokicni01', (o) => {
        const startYr = o.seasons.length ? o.seasons[o.seasons.length - 1][0] + 1 : 2028;
        for (let yr = startYr; yr < startYr + 3; yr++) {
          o.seasons.push([yr, 0, 'DEN', 74, 2580, 740, 27.5, 12.2, 9.8, 66.0, 12.5, 16.0, 3.8, 1.0, 3.4, 1.0, 7.5, 0, null, 0, 74, 'C']);
        }
        o.honors.mvp = (o.honors.mvp || 0) + 1;
        o.honors.fmvp = (o.honors.fmvp || 0) + 2;
        o.honors.champ_role = (o.honors.champ_role || 0) + 2.0;
        o.honors.all_nba_1 = (o.honors.all_nba_1 || 0) + 3;
        o.honors.all_star = (o.honors.all_star || 0) + 3;
      }, ['Nikola Jokić (+3 Prime Yrs, 2 More Titles & 1 MVP)', '尼古拉·约基奇（推演 +3 巅峰季、再夺 2 冠与 1 MVP）']);
    });
    document.getElementById('wi-blank').addEventListener('click', () => {
      const tp = ['Custom All-Time Star', '自定义历史巨星'];
      STATE.whatIf = {
        name: L(tp[0], tp[1]),
        titlePair: tp,
        seasons: [
          [2020, 0, 'CUS', 78, 2800, 620, 26.0, 7.0, 6.5, 60.0, 7.5, 12.0, 2.8, 1.0, 2.6, 1.0, 3.0, 0, null, 0, 78, 'SF'],
          [2021, 0, 'CUS', 76, 2750, 710, 28.5, 7.5, 7.0, 61.5, 9.0, 14.0, 3.3, 1.0, 3.1, 1.0, 4.0, 0, null, 0, 76, 'SF'],
          [2022, 0, 'CUS', 79, 2850, 740, 29.0, 7.8, 7.2, 62.0, 9.5, 14.5, 3.4, 1.0, 3.2, 1.0, 4.5, 0, null, 0, 79, 'SF'],
          [2023, 0, 'CUS', 75, 2700, 580, 27.0, 7.2, 6.8, 60.5, 8.0, 12.5, 2.9, 1.0, 2.4, 1.0, 3.2, 0, null, 0, 75, 'SF'],
        ],
        honors: { mvp: 1, fmvp: 1, champ_role: 1.0, all_nba_1: 3, all_star: 4 },
        isActive: false,
      };
      renderWhatIfEditor();
      renderWhatIfResult();
    });

    } // end if (!appEventsWired)

    // Apply initial Universal Deep-Link Route from URL hash (zero-server-rewrite compatible)
    const initRoute = decodeRouteHash(window.location.hash);
    const maxInitYr = db.meta?.live?.season || db.meta?.completed_season || 2027;
    if (initRoute?.scope) {
      STATE.scope = initRoute.scope;
      document.querySelectorAll('.scope-btn').forEach((b) => b.classList.toggle('active', b.dataset.scope === STATE.scope));
      const mbScope = document.getElementById('f-scope-mb');
      if (mbScope) mbScope.value = STATE.scope;
    }
    if (initRoute?.timeYear && initRoute.timeYear >= 1955 && initRoute.timeYear <= maxInitYr) {
      STATE.timeYear = initRoute.timeYear;
      if (initSl) initSl.value = String(STATE.timeYear);
      document.querySelectorAll('#time-quick-chips .chip').forEach((c) =>
        c.classList.toggle('active', Number(c.dataset.yr) === STATE.timeYear)
      );
    }
    if (initRoute?.cmpA && STATE.byId.has(initRoute.cmpA)) {
      STATE.cmpA = initRoute.cmpA;
      STATE.preferredCmpA = initRoute.cmpA;
    }
    if (initRoute?.cmpB && STATE.byId.has(initRoute.cmpB)) {
      STATE.cmpB = initRoute.cmpB;
      STATE.preferredCmpB = initRoute.cmpB;
    }
    if (initRoute?.multiSlots) STATE.multiSlots = initRoute.multiSlots;
    if (initRoute?.franchiseSubtab) STATE.franchiseSubtab = initRoute.franchiseSubtab;
    if (initRoute?.cohortSub) STATE.cohortSub = initRoute.cohortSub;
    if (initRoute?.liveWatchMode) STATE.liveWatchMode = initRoute.liveWatchMode;
    if (initRoute?.franchise) STATE.selectedFranchise = initRoute.franchise;
    if (initRoute?.draftYear) STATE.selectedDraftYear = initRoute.draftYear;
    if (initRoute?.scatterPreset) STATE.scatterPreset = initRoute.scatterPreset;
    if (initRoute?.seasonSort) STATE.seasonSort = initRoute.seasonSort;
    if (initRoute?.essayId) STATE.essayId = initRoute.essayId;
    if (initRoute?.gmYear) {
      STATE.gmYear = initRoute.gmYear;
      STATE.dynasty.curYear = initRoute.gmYear;
    }
    if (initRoute?.tradeTeamA) {
      STATE.tradeTeamA = initRoute.tradeTeamA;
      STATE.dynasty.focusTm = initRoute.tradeTeamA;
    }
    if (initRoute?.tradeTeamB) STATE.tradeTeamB = initRoute.tradeTeamB;
    if (initRoute?.pfull) STATE.dossierExpanded = true;

    if (initRoute?.view === 'sim5v5' || (initRoute?.pillar === 'arena' && ['matchup', 'season'].includes(initRoute?.tab))) {
      const s = STATE.sim5v5;
      if (initRoute.simTab) s.subtab = initRoute.simTab;
      else if (initRoute.simMode) s.subtab = initRoute.simMode;
      if (initRoute.simRuleset) s.ruleset = initRoute.simRuleset;
      if (initRoute.simCap !== null && initRoute.simCap !== undefined) s.cap = initRoute.simCap;
      if (initRoute.simPreset) {
        const pr = SIM_PRESETS.find((x) => x.id === initRoute.simPreset);
        if (pr) {
          s.activePreset = pr.id;
          s.cap = initRoute.simCap !== null && initRoute.simCap !== undefined ? initRoute.simCap : pr.cap;
          s.ruleset = initRoute.simRuleset || pr.ruleset || s.ruleset;
          s.teamAName = pr.teamAName;
          s.teamBName = pr.teamBName;
          s.teamANamePair = null;
          s.teamBNamePair = null;
          s.teamA = pr.teamA.map((x) => ({ ...x }));
          s.teamB = pr.teamB.map((x) => ({ ...x }));
        }
      } else if (initRoute.simTeamA || initRoute.simTeamB) {
        s.activePreset = '';
        s.teamANamePair = null;
        s.teamBNamePair = null;
        if (initRoute.simTeamA) s.teamA = initRoute.simTeamA;
        if (initRoute.simTeamB) s.teamB = initRoute.simTeamB;
      }
      if (initRoute.simDuoAnchor && STATE.byId.has(initRoute.simDuoAnchor)) s.duoAnchorId = initRoute.simDuoAnchor;
      if (initRoute.simDuoVer) s.duoAnchorVer = initRoute.simDuoVer;
      if (initRoute.simLeagueSource) s.leagueSource = initRoute.simLeagueSource;
      if (initRoute.simLeagueYear) s.leagueYear = initRoute.simLeagueYear;
    }

    applyStaticI18n();
    applyDensityUI();
    updateFilterBadge();
    await recomputeAndRender();

    const initPillar = initRoute?.pillar || 'rankings';
    const initTab = initRoute?.tab || STATE.pillarTab[initPillar];
    await navigateTo(initPillar, initTab, { fromPop: true });

    // Handle Spin-Draft Live Room (#room=) or Async Challenge (#chal=) deep links
    if (initRoute?.draftRoom || initRoute?.draftChal) {
      await ensureSeasonsLoaded();
      const draftMod = await loadDraftMod();
      if (!STATE.draft) STATE.draft = draftMod.createInitialDraftState();
      refreshDataFacade();
      if (initRoute.draftRoom) {
        STATE.draft.opponentMode = 'online';
        STATE.draft.pendingJoinCode = initRoute.draftRoom;
        await draftMod.joinOnlineRoomByCode(STATE, initRoute.draftRoom, makeDraftCallbacks());
      } else if (initRoute.draftChal) {
        const decoded = draftMod.decodeChallengePayload(initRoute.draftChal);
        if (decoded) {
          const cRule = decoded.spinRule || 'franchise';
          const cSize = decoded.rosterSize === 8 ? 8 : 5;
          const cRr = (cRule === 'team_year' ? 2 : 1) + (cSize === 8 ? 1 : 0);
          STATE.draft.opponentMode = 'ai';
          STATE.draft.spinRule = cRule;
          STATE.draft.rosterSize = cSize;
          STATE.draft.fairMode = decoded.fairMode === 'random' ? 'random' : 'tiered';
          STATE.draft.ruleset = decoded.ruleset || 'neutral';
          STATE.draft.fitWeight = decoded.fitWeight ?? 0.28;
          STATE.draft.seed = decoded.seed || STATE.draft.seed;
          STATE.draft.nameA = decoded.fromName || '';
          STATE.draft.rosterA = decoded.rosterA;
          STATE.draft.rosterB = Array.from({ length: cSize }, () => null);
          STATE.draft.rerollsA = cRr;
          STATE.draft.rerollsB = cRr;
          STATE.draft.rerollUsedA = 0;
          STATE.draft.rerollUsedB = 0;
          STATE.draft.usedSpinsA = [];
          STATE.draft.usedSpinsB = [];
          STATE.draft.lastRerolledKey = '';
          STATE.draft.tierScheduleA = null;
          STATE.draft.tierScheduleB = null;
          STATE.draft.swapSource = null;
          STATE.draft.coachSeries = null;
          STATE.draft.activeSide = 'B';
          STATE.draft.challengeInfo = {
            fromName: decoded.fromName || L('Challenger', '挑战者'),
            lockedSide: 'A',
            seed: decoded.seed,
          };
          renderDraftPanel();
          showToast(L(`Challenge loaded from ${STATE.draft.challengeInfo.fromName} — draft your ${cSize}-man squad to beat them!`, `已载入来自 ${STATE.draft.challengeInfo.fromName} 的 ${cSize} 人挑战 — 立即抽队应战！`));
        }
      }
    }

    if (initRoute?.whatIfClone && STATE.byId.has(initRoute.whatIfClone)) {
      await ensureSeasonsLoaded();
      clonePlayerIntoWhatIf(initRoute.whatIfClone);
    }

    try {
      const search = window.location.search || '';
      window.history.replaceState(
        { pillar: STATE.pillar, tab: STATE.pillarTab[STATE.pillar], view: STATE.activeView },
        '',
        `${window.location.pathname}${search}${window.location.hash}`
      );
    } catch { /* ignore */ }

    routeSyncReady = true;
    const initPid = initRoute?.player || initRoute?.pid;
    if (initPid && STATE.byId.has(initPid)) {
      await openDossier(initPid, initRoute.ptab || 'overview');
    } else {
      syncUrlHash();
    }
    if (hashWeights) showToast(L('Loaded custom formula weights from shared URL!', '已从分享链接载入自定义公式权重！'));

    // Non-blocking background hydration: Tier 0 pulse + rank history + seasons chunks + Web Worker after First Paint
    ensurePulseLoaded().then(() => {
      if (STATE.pillar === 'live') renderLivePanel();
    });
    fetchRankHistory(STATE.dataVersion).then(() => {
      renderLiveStrip();
      if (STATE.pillar === 'live') renderLivePanel();
    });
    if (!STATE.seasonsLoaded) {
      ensureSeasonsLoaded().catch(() => {});
    } else {
      initComputeWorker(STATE.players, STATE.db.meta, getLang());
    }
    await pollLiveStatus();
    setInterval(pollLiveStatus, 60000);

    // Offline-First PWA Service Worker registration (cache-first immutable chunks + network-first app shell & live status)
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && window.location.protocol !== 'file:') {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let swReloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || swReloading) return;
        swReloading = true;
        window.location.reload();
      });
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  } catch (err) {
    if (errBox && errMsg) {
      errMsg.textContent = L(`Unable to load NBA PSI dataset (${err.message}). Check network and retry.`, `无法加载 NBA PSI 数据集（${err.message}），请检查网络后重试。`);
      errBox.hidden = false;
      const retryBtn = document.getElementById('btn-retry-load');
      if (retryBtn) {
        retryBtn.onclick = () => init();
      }
    } else if (loadingEl) {
      loadingEl.textContent = `Error loading dataset: ${err.message}`;
    }
    console.error(err);
  }
}

init();
