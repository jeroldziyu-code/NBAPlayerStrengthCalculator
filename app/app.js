/* All-Time & Post-Merger NBA Player Strength Calculator (PSI v1.4) — Main UI Controller */

import {
  HONOR_GROUPS,
  PRESETS,
  cloneWeights,
  computeSeasonAbilityRaw,
  decodeWeightsFromHash,
  deleteFormulaProfile,
  encodeWeightsToHash,
  evaluateCustomPlayer,
  hydratePrecomputedPool,
  loadSavedProfiles,
  sanitizeWeights,
  saveFormulaProfile,
} from './engine.js';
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
  classifySimulatedRing,
  computeMatchupOdds,
  createPlayoffBracket,
  evaluateTeam8Man,
  isNaturalForSlot,
  normalizeSlotEntry,
  simFullPlayoffs,
  simNextPlayoffRound,
  simulatePlayoffSeries,
} from './sim5v5.js';
import {
  renderFranchisesView,
  renderH2HVerdictHTML,
  renderMoversDrawerHTML,
} from './views_extra.js';
import { renderSimulationLabView } from './views_sim.js';
import { pauseRulesVideo, renderRulesView } from './views_rules.js';
import {
  initGlobalSvgTooltips,
  renderCareerTrajectorySVG,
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
  getDimLabels,
  getLang,
  getPhaseShort,
  isZh,
  matchesPlayerQuery,
  playerDisplayName,
  setLang,
  t,
} from './i18n.js';

const STATE = {
  db: null,
  manifest: null,
  seasonsLoaded: false,
  seasonsPromise: null,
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
  gamesOpen: false,
  moversOpen: false,
  moversMode: 'latest',
  franchiseSubtab: 'franchise',
  selectedFranchise: 'LAL',
  selectedDraftYear: 1984,
  draftSearch: '',
  sim5v5: {
    subtab: 'matchup',
    mobilePane: 'teamA',
    bracketConfTab: 'W',
    ruleset: SIM_PRESETS[0].ruleset || 'neutral',
    activePreset: SIM_PRESETS[0].id,
    cap: SIM_PRESETS[0].cap,
    teamAName: SIM_PRESETS[0].teamAName,
    teamBName: SIM_PRESETS[0].teamBName,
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
  compareDock: [null, null],
  cmdOpen: false,
  cmdIndex: 0,
  cmdMatches: [],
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

function pushOverlayHistory(type, extra = {}) {
  try {
    if (window.history?.state?.psiOverlay === type) {
      window.history.replaceState({ psiOverlay: type, view: STATE.activeView, ...extra }, '');
    } else {
      window.history.pushState({ psiOverlay: type, view: STATE.activeView, ...extra }, '');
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

function navGroupOf(viewId) {
  if (viewId === 'leaderboard' || viewId === 'franchises') return 'rankings';
  if (viewId === 'weightlab' || viewId === 'whatif') return 'formula';
  return viewId;
}

function openLiveHub() {
  if (STATE.liveHubOpen) return;
  STATE.liveHubOpen = true;
  pushOverlayHistory('livehub');
  renderLiveStrip();
}

function closeLiveHub(fromPop = false) {
  if (!STATE.liveHubOpen) return;
  STATE.liveHubOpen = false;
  if (!fromPop) popOverlayHistoryIfActive('livehub');
  renderLiveStrip();
}

function formatLocalTime(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderLiveStrip() {
  const st = STATE.liveStatus || STATE.db?.meta?.live;
  const dot = document.getElementById('live-dot');
  const badge = document.getElementById('live-badge');
  const textEl = document.getElementById('live-status-text');
  const toggleBtn = document.getElementById('btn-toggle-live');
  const syncBtn = document.getElementById('btn-sync-now');
  const drawer = document.getElementById('live-games-drawer');
  if (!st || !textEl) return;

  const seasonLbl = st.live_season_label || st.season_label || '2026-27';
  const isSyncing = STATE.syncing || Boolean(st.syncing);
  const completed = st.completed_games || 0;
  const inProg = st.in_progress_games || 0;
  const progPct = Math.round((st.season_progress || 0) * 100);
  const latestDate = st.latest_game_date || '—';
  const updatedLocal = formatLocalTime(st.source_updated_utc);
  const intervalMin = Math.max(1, Math.round((st.auto_sync_interval_sec || 600) / 60));

  dot.className = 'live-dot' + (isSyncing ? ' syncing' : (!STATE.includeLive ? ' off' : ''));
  const triggerLbl = document.getElementById('live-trigger-label');
  if (triggerLbl) {
    triggerLbl.textContent = isSyncing
      ? L('Syncing…', '同步中…')
      : STATE.includeLive
        ? `${seasonLbl} · ${completed}`
        : L('2025–26', '截至 25–26');
  }
  const hubPanel = document.getElementById('live-hub-panel');
  const hubBd = document.getElementById('live-hub-backdrop');
  const hubBtn = document.getElementById('btn-live-hub');
  if (hubPanel) hubPanel.hidden = !STATE.liveHubOpen;
  if (hubBd) hubBd.hidden = !STATE.liveHubOpen;
  if (hubBtn) hubBtn.classList.toggle('open', STATE.liveHubOpen);
  badge.textContent = STATE.includeLive ? L(`${seasonLbl} LIVE`, `${seasonLbl} 实时`) : L('THROUGH 2025-26', '截至 2025-26');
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

  toggleBtn.textContent = STATE.includeLive
    ? L(`Live ${seasonLbl}: ON`, `实时 ${seasonLbl}: 开`)
    : L(`Live ${seasonLbl}: OFF`, `实时 ${seasonLbl}: 关`);
  toggleBtn.classList.toggle('btn-live-on', STATE.includeLive);

  syncBtn.disabled = isSyncing;
  syncBtn.textContent = isSyncing ? L('Syncing…', '同步中…') : t('btn_sync');

  drawer.hidden = !STATE.gamesOpen;
  if (STATE.gamesOpen) {
    const upcoming = st.upcoming_games || [];
    const finals = st.recent_finals || [];
    const renderPill = (g, isLive = false) => `
      <span class="game-pill ${isLive ? 'in-progress' : ''}">
        <strong class="num">${esc(g.matchup)}</strong>
        <span class="game-pill-st">${esc(g.status)}${g.label ? ' · ' + esc(g.label) : ''}</span>
        <span class="game-pill-st">${esc(String(g.date || '').slice(5))}</span>
      </span>`;
    drawer.innerHTML = `
      <div class="games-section-grid">
        <div>
          <div class="games-col-title">${L(`In Progress & Upcoming NBA Games (${inProg} live)`, `进行中与即将开打的 NBA 比赛（${inProg} 场进行中）`)}</div>
          <div class="games-pill-list">
            ${upcoming.length ? upcoming.map((g) => renderPill(g, Boolean(g.live))).join('') : `<span class="brand-meta">${L('No upcoming games scheduled', '暂无赛程')}</span>`}
          </div>
        </div>
        <div>
          <div class="games-col-title">${L('Latest Finalized Games Included in Rankings', '已纳入排名的最新完赛赛果')}</div>
          <div class="games-pill-list">
            ${finals.length ? finals.map((g) => renderPill(g, false)).join('') : `<span class="brand-meta">${L('No finalized games yet', '暂无完赛记录')}</span>`}
          </div>
        </div>
      </div>
      <div class="games-meta-foot">
        <span><strong>${L('Source', '数据源')}:</strong> ${esc(st.source_mode || 'Official stats.nba.com Automated Feed')} · ${L(`${st.live_rs_players || 0} active ${esc(seasonLbl)} players tracked`, `已追踪 ${st.live_rs_players || 0} 名 ${esc(seasonLbl)} 现役球员`)}</span>
        <span class="num">${L('Data', '版本')} v${st.data_version || STATE.dataVersion} · ${L('Last checked', '上次检查')} ${esc(formatLocalTime(st.last_checked_utc || st.last_sync_utc))}</span>
      </div>
    `;
  }

  const moversDrawer = document.getElementById('live-movers-drawer');
  if (moversDrawer) {
    moversDrawer.hidden = !STATE.moversOpen;
    if (STATE.moversOpen) {
      moversDrawer.innerHTML = renderMoversDrawerHTML(STATE.rankHistory, STATE.byId, STATE.moversMode);
      moversDrawer.querySelectorAll('.mover-mode-btn').forEach((btn) =>
        btn.addEventListener('click', () => {
          STATE.moversMode = btn.dataset.mmode;
          renderLiveStrip();
        })
      );
      moversDrawer.querySelectorAll('.mover-row').forEach((row) =>
        row.addEventListener('click', () => openDossier(row.dataset.pid))
      );
    }
  }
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
    if (STATE.manifest) {
      await hydrateSeasonsChunks(STATE.manifest, STATE.byId);
    } else {
      const resp = await fetch(`data/psi_database.json?v=${encodeURIComponent(STATE.dataVersion || Date.now())}`);
      if (resp.ok) {
        const fullDb = await resp.json();
        for (const fp of fullDb.players || []) {
          const cur = STATE.byId.get(fp.id);
          if (cur) {
            cur.s = fp.s || [];
            cur.cd = fp.cd;
            cur.pd = fp.pd;
            if (fp.rm) cur.rm = fp.rm;
            if (fp.hy) cur.hy = fp.hy;
            if (fp.he) cur.he = fp.he;
          }
        }
      }
    }
    STATE.seasonsLoaded = true;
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
  STATE.players = bundle.db.players;
  STATE.byId = new Map();
  for (const p of STATE.players) STATE.byId.set(p.id, p);
  STATE.dataVersion = bundle.db.meta?.live?.data_version || ver || STATE.dataVersion;
  await fetchRankHistory(STATE.dataVersion);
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

const ALL_VIEWS = ['leaderboard', 'compare', 'franchises', 'sim5v5', 'weightlab', 'whatif', 'rules'];

function markOtherViewsDirty() {
  for (const v of ALL_VIEWS) {
    if (v !== STATE.activeView) STATE.dirtyViews.add(v);
  }
}

function applyRankedResultAndPaint(ranked, benchmarks) {
  STATE.ranked = ranked;
  STATE.benchmarks = benchmarks;
  STATE.mcAudit = null;
  const inScope = new Set(STATE.ranked.map((p) => p.id));
  if (!inScope.has(STATE.cmpA)) STATE.cmpA = STATE.ranked[0]?.id;
  if (!inScope.has(STATE.cmpB)) STATE.cmpB = STATE.ranked[1]?.id;
  STATE.compareDock = STATE.compareDock.map((id) => (id && inScope.has(id) ? id : null));

  markOtherViewsDirty();
  updateTopStatus();
  renderLiveStrip();
  renderCompareDock();

  // Render ONLY the currently active view (lazy dirty-flag architecture!)
  if (STATE.activeView === 'leaderboard') renderLeaderboard();
  else if (STATE.activeView === 'compare') renderCompare();
  else if (STATE.activeView === 'franchises') renderFranchisesPanel();
  else if (STATE.activeView === 'sim5v5') renderSim5v5Panel();
  else if (STATE.activeView === 'weightlab') { renderLabPreview(); renderMonteCarloPanel(); }
  else if (STATE.activeView === 'whatif') renderWhatIfResult();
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
   FLOATING 2-SLOT COMPARE DOCK
   =========================== */
function pinBtnMeta(pid) {
  if (STATE.compareDock[0] === pid) return { cls: 'pinned-a', label: 'A ✓' };
  if (STATE.compareDock[1] === pid) return { cls: 'pinned-b', label: 'B ✓' };
  return { cls: '', label: '+ VS' };
}

function pinPlayerToDock(pid) {
  const d = STATE.compareDock;
  if (d[0] === pid) {
    d[0] = d[1];
    d[1] = null;
  } else if (d[1] === pid) {
    d[1] = null;
  } else if (!d[0]) {
    d[0] = pid;
  } else if (!d[1]) {
    d[1] = pid;
  } else {
    d[1] = pid;
  }
  renderCompareDock();
  renderLeaderboard();
  if (STATE.dossierId) renderDossier(STATE.dossierId);
  if (STATE.cmdOpen) renderCmdResults();
}

function renderCompareDock() {
  const dock = document.getElementById('compare-dock');
  if (!dock) return;
  const [idA, idB] = STATE.compareDock;
  const pA = idA ? STATE.byId.get(idA) : null;
  const pB = idB ? STATE.byId.get(idB) : null;
  if ((!pA && !pB) || STATE.activeView === 'compare') {
    dock.hidden = true;
    return;
  }
  dock.hidden = false;
  const slotAHtml = pA
    ? `<span class="dock-slot"><strong class="num" style="color:#93C5FD">#${pA._rank}</strong> ${esc(playerDisplayName(pA))} <button class="dock-rm" data-slot="0" title="Remove">✕</button></span>`
    : `<span class="dock-slot empty">${esc(t('dock_empty_b'))}</span>`;
  const slotBHtml = pB
    ? `<span class="dock-slot slot-b"><strong class="num" style="color:#FCA5A5">#${pB._rank}</strong> ${esc(playerDisplayName(pB))} <button class="dock-rm" data-slot="1" title="Remove">✕</button></span>`
    : `<span class="dock-slot slot-b empty">${esc(t('dock_empty_b'))}</span>`;

  dock.innerHTML = `
    ${slotAHtml}
    <span class="dock-vs">VS</span>
    ${slotBHtml}
    <button id="dock-btn-go" class="btn btn-sm btn-primary" ${pA && pB ? '' : 'disabled'}>${esc(t('dock_compare_now'))}</button>
    <button id="dock-btn-clear" class="btn btn-sm" style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.2);color:#E2E8F0">${esc(t('dock_clear'))}</button>
  `;

  dock.querySelectorAll('.dock-rm').forEach((btn) =>
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.slot);
      if (idx === 0) {
        STATE.compareDock[0] = STATE.compareDock[1];
        STATE.compareDock[1] = null;
      } else {
        STATE.compareDock[1] = null;
      }
      renderCompareDock();
      renderLeaderboard();
    })
  );
  const goBtn = document.getElementById('dock-btn-go');
  if (goBtn) {
    goBtn.addEventListener('click', () => {
      if (pA && pB) {
        STATE.cmpA = pA.id;
        STATE.cmpB = pB.id;
        switchView('compare');
      }
    });
  }
  const clrBtn = document.getElementById('dock-btn-clear');
  if (clrBtn) {
    clrBtn.addEventListener('click', () => {
      STATE.compareDock = [null, null];
      renderCompareDock();
      renderLeaderboard();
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
  if (!STATE.cmdOpen) pushOverlayHistory('cmd');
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
  el.innerHTML = `
    <div class="podium-grid">
      ${top3
        .map((p, idx) => {
          const effTo = p._to || p.to;
          const effSn = p._sn || p.sn;
          const abPctW = Math.max(0, Math.min(100, p._ab * abShare));
          const hnPctW = Math.max(0, Math.min(100 - abPctW, p._hn * hnShare));
          const pin = pinBtnMeta(p.id);
          return `
            <div class="podium-card ${idx === 0 ? 'rank-1' : ''}" data-pid="${esc(p.id)}" role="button" tabindex="0" aria-label="${esc(playerDisplayName(p))} #${idx + 1} PSI ${p._psi.toFixed(2)}">
              <div class="podium-top">
                <div class="podium-rank">#${idx + 1}${STATE.sortKey !== '_rank' ? `<span style="font-size:12px;color:var(--text-subtle);margin-left:5px;font-family:var(--font-mono)">(${L('PSI', '总榜')} #${p._rank})</span>` : ''}</div>
                <div>
                  <div class="podium-psi">${p._psi.toFixed(2)}</div>
                  <div class="podium-psi-lbl">${L('PSI SCORE', '综合 PSI')}</div>
                </div>
              </div>
              <div class="podium-name">
                <span>${esc(playerDisplayName(p))}</span>
                ${STATE.includeLive && p._hasLive && !activeMaxYear() ? `<span class="tag tag-live">${L('LIVE', '实时')}</span>` : ''}
                ${p.pm === 0 ? `<span class="tag tag-pre">${L('PRE-76', '合并前')}</span>` : ''}
              </div>
              <div class="podium-meta">${esc(p.pos)} · ${p.fr}–${String(effTo).slice(-2)} (${effSn}${L('y', '季')}) · ${p.ppg.toFixed(1)} / ${p.rpg.toFixed(1)} / ${p.apg.toFixed(1)}</div>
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
      openDossier(card.dataset.pid);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openDossier(card.dataset.pid);
      }
    });
  });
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
        <tr data-pid="${esc(p.id)}" class="${STATE.dossierId === p.id ? 'selected-row' : ''}">
          <td>
            <div class="rk-stack">
              <span class="rk-main">#${p._rank}</span>
              ${(deltaHtml || mcHtml) ? `<span class="rk-sub">${deltaHtml}${mcHtml}</span>` : ''}
            </div>
          </td>
          <td>
            <div class="player-cell">
              <div class="player-name-row">
                <span>${esc(playerDisplayName(p))}</span>
                ${p.pm === 0 ? `<span class="tag tag-pre">${L('PRE-76', '合并前')}</span>` : ''}
                ${p.aba ? '<span class="tag tag-aba">ABA</span>' : ''}
                ${statusTag}
              </div>
              <div class="player-sub-row">${esc(p.pos)} · ${p.fr}–${String(effTo).slice(-2)} (${effSn}${L('y', '季')})</div>
              <div class="player-mobile-stats num"><span style="color:var(--nba-blue)">${L('AB', '实')} ${p._ab.toFixed(0)}</span> · <span style="color:var(--nba-red)">${L('HN', '荣')} ${p._hn.toFixed(0)}</span>${p._rings ? ` · ${p._rings}${L('R', '冠')}` : ''}</div>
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

  tbody.querySelectorAll('tr').forEach((tr) => {
    tr.addEventListener('click', (e) => {
      if (e.target.closest('.btn-pin-vs')) return;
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

/* ===========================
   SLIDE-OVER PLAYER DOSSIER
   =========================== */
function renderHonorsLedgerHTML(p) {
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
    ? `${dynParts.length ? dynParts.join(', ') + ' ' : ''}(+${(g('dynasty_bonus') * (STATE.weights?.honors?.dynasty_bonus ?? 10)).toFixed(1)} ${L('raw', '分')})`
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
        .map((t) => {
          const activeRows = t.rows.filter(([, val]) => val && val !== 0 && val !== '0');
          return `
            <div class="honor-tier-card">
              <div class="honor-tier-title">${t.title}</div>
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

async function openDossier(pid) {
  const wasOpen = Boolean(STATE.dossierId);
  STATE.dossierId = pid;
  if (!wasOpen) pushOverlayHistory('dossier', { pid });
  else {
    try {
      if (window.history?.state?.psiOverlay === 'dossier') {
        window.history.replaceState({ psiOverlay: 'dossier', view: STATE.activeView, pid }, '');
      }
    } catch { /* ignore */ }
  }
  const bd = document.getElementById('dossier-backdrop');
  bd.classList.add('open');
  bd.setAttribute('aria-hidden', 'false');
  if (!STATE.seasonsLoaded) {
    const el = document.getElementById('dossier-content');
    if (el) el.innerHTML = `<div style="padding:36px 24px;color:var(--text-muted)">${L('Loading full season-by-season career log…', '正在加载完整逐季档案…')}</div>`;
    await ensureSeasonsLoaded();
    if (STATE.dossierId !== pid) return;
  }
  renderDossier(pid);
  if (STATE.activeView === 'leaderboard') renderLeaderboard();
}

function closeDossier(fromPop = false) {
  const wasOpen = Boolean(STATE.dossierId);
  STATE.dossierId = null;
  const bd = document.getElementById('dossier-backdrop');
  bd.classList.remove('open');
  bd.setAttribute('aria-hidden', 'true');
  if (wasOpen && !fromPop) popOverlayHistoryIfActive('dossier');
  renderLeaderboard();
}

function stepDossierRank(delta) {
  if (!STATE.dossierId || !STATE.ranked.length) return;
  const idx = STATE.ranked.findIndex((x) => x.id === STATE.dossierId);
  if (idx < 0) return;
  const next = STATE.ranked[idx + delta];
  if (next) openDossier(next.id);
}

function renderDossier(pid) {
  const p = STATE.byId.get(pid);
  if (!p) return;
  const maxYr = activeMaxYear();
  const { primeRaw, cum, mean, aVals, usedSeasons } = computeSeasonAbilityRaw(p.s, STATE.weights, p.act === 1, STATE.includeLive, hasLivePlayoffs(), maxYr);
  const dimLabels = getDimLabels();
  const rankIdx = STATE.ranked.findIndex((x) => x.id === pid);
  const hasPrev = rankIdx > 0;
  const hasNext = rankIdx >= 0 && rankIdx < STATE.ranked.length - 1;

  const effTo = p._to || p.to;
  const effSn = usedSeasons.length;
  const liveShiftTxt = !maxYr && STATE.includeLive && p._hasLive && p.rc > 0 && p.rc !== p.r
    ? ` · ${L('26-27 Shift', '26-27 变动')}: ${p.rc - p.r > 0 ? '+' + (p.rc - p.r) : (p.rc - p.r)}`
    : '';
  const draftTag = p.dy ? `<span class="tag tag-pos">${L(`Draft ${p.dy} #${p.dp}`, `${p.dy}届 第${p.dp}顺位`)}</span>` : '';
  const estPoNoteTag = p._hasEstPo
    ? `<span class="tag tag-estpo" title="${L('Pre-1977 playoffs lack box-derived RAPTOR/NBA.com PO logs; estimated conservatively from RS Z at 65% RS / 35% Est. PO with zero honors leakage', '1977年前缺乏高阶季后赛记录；严格基于常规赛Z值按 65%常规赛 / 35%估算季后赛 折算，零荣誉泄漏')}">${L('Pre-77 Est. PO', '77前估算季后赛')}</span>`
    : '';
  const poElevTxt = p._poElevQual && p._poElev !== null ? `${p._poElev >= 0 ? '+' : ''}${p._poElev.toFixed(2)}` : '–';
  const poElevCol = p._poElevQual && p._poElev >= 0.25 ? 'var(--green)' : (p._poElevQual && p._poElev <= -0.25 ? 'var(--nba-red)' : 'var(--text)');
  const pctStr = p._pct !== undefined ? (isZh() ? `历史 ${p._pct.toFixed(2)}% 分位` : `${p._pct.toFixed(2)}th pct`) : '';
  const pDisp = playerDisplayName(p);
  const pin = pinBtnMeta(p.id);
  const tab = STATE.dossierTab || 'overview';

  let bodyHtml = '';
  if (tab === 'overview') {
    const radarSvg = renderRadarSVG(
      [
        { label: L('Peak-5 Seasons', '巅峰 5 季'), dims: p.pd, stroke: '#1D428A', fill: 'rgba(29, 66, 138, 0.16)' },
        { label: L('Full Career', '完整生涯'), dims: p.cd, stroke: '#64748B', fill: 'rgba(100, 116, 139, 0.10)', dashed: true },
      ],
      265
    );
    const trajSvg = renderCareerTrajectorySVG(usedSeasons, aVals, 740, 215);
    bodyHtml = `
      <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:16px">
        <div class="kpi-box">
          <div class="kpi-label">${L('7-Yr Prime Kernel', '7年巅峰核')}</div>
          <div class="kpi-val num">${p._pk.toFixed(1)}</div>
          <div class="kpi-sub">${L('Raw', '原始')} ${primeRaw.toFixed(2)} · ${L('Wt', '权重')} ${Math.round(STATE.weights.peak_share * 100)}%</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${L('Career Longevity', '生涯累积')}</div>
          <div class="kpi-val num">${p._cm.toFixed(1)}</div>
          <div class="kpi-sub">${L('Raw', '原始')} ${cum.toFixed(2)} · ${L('Wt', '权重')} ${Math.round(STATE.weights.cum_share * 100)}%</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${L('Bayesian Consistency', '贝叶斯稳定')}</div>
          <div class="kpi-val num">${p._mn.toFixed(1)}</div>
          <div class="kpi-sub">${L('Raw', '原始')} ${mean.toFixed(2)} · ${L('Prior', '先验')} +${(STATE.weights.bayes_prior ?? 6).toFixed(1)}y</div>
        </div>
      </div>

      <div class="section-block">
        <div class="section-head">
          <h3>${L('5-Dimension Orthogonal Era-Adjusted Skill Profile', '五维正交时代校准能力画像')}</h3>
          <span class="brand-meta">${L('Peak-5 (Blue) vs. Full Career (Dashed)', '巅峰 5 季（蓝色）vs 完整生涯（虚线）')}</span>
        </div>
        <div class="two-col">
          <div>${radarSvg}</div>
          <div>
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
            </table>
            <div style="margin-top:8px;font-size:11.5px;color:var(--text-subtle)">
              ${L('Unit-variance standardized (μ=0, σ=1 per season) with zero defense double-counting: Off. Impact uses OBPM + OWS/48 + RAPTOR Off; Defense uses DBPM + DWS/48 + RAPTOR Def + STL/BLK + Team Rel DRtg.', '各维度按单赛季单位方差标准化（μ=0, σ=1）且杜绝防守重复计分：进攻影响力仅采用 OBPM + OWS/48 + RAPTOR 进攻；防守仅采用 DBPM + DWS/48 + RAPTOR 防守 + 抢断盖帽与球队相对防守效率。')}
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
            if (hasLiveS) items.push(`<span><i class="legend-dot" style="background:#0F8A5F"></i>${L('Live 2026–27 (Provisional)', '2026–27 实时（试运行）')}</span>`);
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
        ${renderHonorsLedgerHTML(p)}
      </div>
    `;
  } else {
    bodyHtml = `
      <div class="section-block">
        <div class="section-head">
          <h3>${L(`Season-by-Season Log (${effSn} Seasons)`, `逐赛季数据明细（共 ${effSn} 季）`)}</h3>
          <span class="brand-meta">${L(`RS ${Math.round(STATE.weights.rs_share * 100)}% / PO ${Math.round(STATE.weights.po_share * 100)}% (Pre-77 Est. PO capped at 35%)`, `常规赛 ${Math.round(STATE.weights.rs_share * 100)}% / 季后赛 ${Math.round(STATE.weights.po_share * 100)}%（77年前估算季后赛上限 35%）`)}</span>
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
                      <td class="num">${esc(s[2])}</td>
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

  const el = document.getElementById('dossier-content');
  el.innerHTML = `
    <div class="drawer-sticky-top">
      <div class="drawer-header">
        <div class="drawer-title-row">
          <div style="min-width:0;flex:1">
            <h2 class="drawer-title">
              <span style="color:${p._rank === 1 ? 'var(--nba-red)' : 'var(--nba-blue)'}">#${p._rank}</span>
              <span>${esc(pDisp)}</span>
              ${isZh() && pDisp !== p.n ? `<span style="font-size:13px;font-weight:500;font-family:var(--font-sans);color:var(--text-subtle)">${esc(p.n)}</span>` : ''}
            </h2>
            <div class="drawer-sub">
              <span class="tag tag-pos">${esc(p.pos)}</span>
              ${draftTag}
              ${p.pm === 0 ? `<span class="tag tag-pre">${L('Pre-Merger', '合并前')}</span>` : ''}
              ${estPoNoteTag}
              ${p.aba ? `<span class="tag tag-aba">ABA + NBA</span>` : ''}
              ${!maxYr && STATE.includeLive && p._hasLive ? `<span class="tag tag-live">${L('Provisional 2026–27', '2026–27 试运行')}</span>` : (p.act ? `<span class="tag tag-act">${L('Active', '现役')}</span>` : '')}
              <span class="num">${p.fr}–${effTo} (${effSn}${L('y', '季')} · ${p.g.toLocaleString()} ${L('G', '场')} · ${Math.round(p._poMpEff || p.pomp).toLocaleString()} ${L('PO min', '季后赛分')}${liveShiftTxt})</span>
            </div>
          </div>
          <button id="dos-btn-close" class="btn btn-sm btn-ghost drawer-close-btn" type="button" aria-label="${L('Close Dossier', '关闭档案')}">✕</button>
        </div>
        <div class="drawer-action-bar">
          <button id="dos-btn-prev" class="btn btn-sm" type="button" ${hasPrev ? '' : 'disabled'} title="${L('Previous Ranked Player (←)', '上一位排名球员 (←)')}">← ${L('Prev', '上一位')}</button>
          <button id="dos-btn-next" class="btn btn-sm" type="button" ${hasNext ? '' : 'disabled'} title="${L('Next Ranked Player (→)', '下一位排名球员 (→)')}">${L('Next', '下一位')} →</button>
          <button id="dos-btn-pin" class="btn btn-sm btn-pin-vs ${pin.cls}" type="button" title="${L('Pin to Compare Dock', '加入对比栏')}">${pin.label}</button>
          <button id="dos-btn-sim" class="btn btn-sm" type="button" title="${L('Load this star into Simulation Lab Team A', '将此球星直接载入模拟实验室蓝队')}">→ ${L('Sim Lab', '去模拟')}</button>
          <button id="dos-btn-clone" class="btn btn-sm" type="button">${L('What-If', '假设推演')}</button>
        </div>
      </div>

      <div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:0">
        <div class="kpi-box" style="background:var(--nba-blue-soft);border-color:rgba(29,66,138,0.28)">
          <div class="kpi-label" style="color:var(--nba-blue)">${L('Total PSI', '综合 PSI')}</div>
          <div class="kpi-val num" style="color:var(--nba-blue)">${p._psi.toFixed(2)}</div>
          <div class="kpi-sub">${pctStr}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${L('Ability Index', '球场硬实力')} (${Math.round(STATE.weights.ability_share * 100)}%)</div>
          <div class="kpi-val num" style="color:var(--nba-blue)">${p._ab.toFixed(1)}</div>
          <div class="kpi-sub">${L('Prm', '峰')} ${p._pk.toFixed(0)} · ${L('Lon', '累')} ${p._cm.toFixed(0)} · ${L('Cs', '稳')} ${p._mn.toFixed(0)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${L('Honors Index', '官方荣誉')} (${Math.round(STATE.weights.honors_share * 100)}%)</div>
          <div class="kpi-val num" style="color:var(--nba-red)">${p._hn.toFixed(1)}</div>
          <div class="kpi-sub">${p._rings}${L('R', '冠')} · ${p._fmvp}FMVP · ${p._mvp}MVP</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${L('Playoff Elev.', '季后赛跃升')}</div>
          <div class="kpi-val num" style="color:${poElevCol}">${poElevTxt}</div>
          <div class="kpi-sub">${L('OLS Residual (SD)', 'OLS 残差 (SD)')}</div>
        </div>
      </div>

      <div class="dossier-tabs" role="tablist">
        <button class="dossier-tab ${tab === 'overview' ? 'active' : ''}" data-dtab="overview">${esc(t('dos_tab_overview'))}</button>
        <button class="dossier-tab ${tab === 'honors' ? 'active' : ''}" data-dtab="honors">${esc(t('dos_tab_honors'))} (${p._rings}${L('R', '冠')})</button>
        <button class="dossier-tab ${tab === 'seasons' ? 'active' : ''}" data-dtab="seasons">${esc(t('dos_tab_seasons'))} (${effSn})</button>
      </div>
    </div>

    <div class="drawer-scroll-body">
      ${bodyHtml}
    </div>
  `;

  document.getElementById('dos-btn-close').addEventListener('click', closeDossier);
  document.getElementById('dos-btn-prev').addEventListener('click', () => stepDossierRank(-1));
  document.getElementById('dos-btn-next').addEventListener('click', () => stepDossierRank(1));
  document.getElementById('dos-btn-pin').addEventListener('click', () => pinPlayerToDock(p.id));
  document.getElementById('dos-btn-sim').addEventListener('click', () => {
    const slotIdx = Math.max(0, SLOTS_5V5.findIndex((sl) => isNaturalForSlot(p.pos, sl, p)));
    STATE.sim5v5.subtab = 'matchup';
    STATE.sim5v5.activePreset = '';
    STATE.sim5v5.teamA[slotIdx] = { id: p.id, ver: 'prime' };
    STATE.sim5v5.teamAName = L(`${playerDisplayName(p)}'s Squad`, `${playerDisplayName(p)} 领衔蓝队`);
    STATE.sim5v5.lastSeries = null;
    STATE.sim5v5.lastMC = null;
    closeDossier();
    switchView('sim5v5');
    showToast(L(`Placed ${playerDisplayName(p)} (${SLOTS_5V5[slotIdx]}) into Simulation Lab Team A!`, `已将 ${playerDisplayName(p)}（${SLOTS_5V5[slotIdx]}）放入模拟实验室蓝队！`));
  });
  document.getElementById('dos-btn-clone').addEventListener('click', () => {
    clonePlayerIntoWhatIf(p.id);
    closeDossier();
    switchView('whatif');
  });
  el.querySelectorAll('.dossier-tab').forEach((btn) =>
    btn.addEventListener('click', () => {
      STATE.dossierTab = btn.dataset.dtab;
      renderDossier(pid);
    })
  );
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
  document.querySelectorAll('#lab-subtabs .lab-subtab').forEach((b) =>
    b.classList.toggle('active', b.dataset.ltab === STATE.labTab)
  );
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
   VIEW 4: WHAT-IF CALCULATOR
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
      : [`${p.n} (What-If)`, `${playerDisplayName(p)}（假设推演）`];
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
}

const WHATIF_SEASON_ARCHETYPES = {
  mvp: {
    en: '+ MVP Peak', zh: '+ MVP 巅峰季',
    row: (yr, tm, pos = 'SF') => [yr, 0, tm, 76, 2780, 740, 29.5, 9.0, 7.5, 63.0, 11.0, 15.5, 3.6, 1.0, 3.4, 1.0, 5.5, 0, null, 0, 76, pos],
  },
  allnba: {
    en: '+ All-NBA', zh: '+ 最佳阵主力季',
    row: (yr, tm, pos = 'SF') => [yr, 0, tm, 74, 2650, 560, 25.5, 7.0, 5.8, 60.5, 7.0, 11.5, 2.5, 1.0, 2.3, 1.0, 3.0, 0, null, 0, 74, pos],
  },
  allstar: {
    en: '+ All-Star', zh: '+ 全明星季',
    row: (yr, tm, pos = 'SF') => [yr, 0, tm, 72, 2480, 360, 21.5, 6.0, 4.5, 58.5, 4.2, 8.2, 1.6, 1.0, 1.4, 0.86, 1.5, 0, null, 0, 72, pos],
  },
  twilight: {
    en: '+ Twilight', zh: '+ 生涯末期季',
    row: (yr, tm, pos = 'SF') => [yr, 0, tm, 60, 1650, 0, 13.5, 4.2, 3.0, 53.5, 0.2, 3.2, -0.2, 0.91, 0.0, 0.0, -2.0, 0, null, 0, 20, pos],
  },
};

const DECIMAL_HONOR_KEYS = new Set(['champ_role', 'dynasty_bonus', 'finals_app', 'mvp_share_rem', 'dpoy_share_rem', 'all_star']);

function renderWhatIfHonorField(it, wi) {
  const k = it.key;
  const isDec = DECIMAL_HONOR_KEYS.has(k);
  const rawVal = Number(wi.honors[k] || 0);
  const dispVal = isDec ? Number(rawVal.toFixed(2)) : Math.round(rawVal);
  const lbl = isZh() && HONOR_ITEM_ZH[k] ? HONOR_ITEM_ZH[k] : it.label;
  const hint = k === 'champ_role'
    ? `<span class="wi-field-hint">${L('1.0 ≈ #1 option · 1.35 = solo carry · 0.85 = Big 3', '1.0 ≈ 核心夺冠 · 1.35 单核奇迹 · 0.85 三巨头')}</span>`
    : k === 'dynasty_bonus'
      ? `<span class="wi-field-hint">${L('+0.15 repeat · +0.30 3-peat', '两连冠 +0.15 · 三连冠 +0.30')}</span>`
      : '';
  return `
    <label class="honor-input-item">
      <span>${esc(lbl)}${hint}</span>
      <input type="number" step="${isDec ? '0.1' : '1'}" min="0" class="wi-h" data-hk="${k}" value="${dispVal}" />
    </label>`;
}

function renderWhatIfEditor() {
  const wi = STATE.whatIf;
  const col = document.getElementById('wi-editor-col');
  const primaryGroups = HONOR_GROUPS.filter((g) => ['tier1', 'tier2', 'tier3'].includes(g.id));
  const extraGroups = HONOR_GROUPS.filter((g) => !['tier1', 'tier2', 'tier3'].includes(g.id));
  const primaryItems = primaryGroups.flatMap((g) => g.items);
  const extraItems = extraGroups.flatMap((g) => g.items);

  col.innerHTML = `
    <div class="panel-card" style="margin-bottom:14px">
      <div class="section-head">
        <h3>${L(`Profile & Career Seasons (${wi.seasons.length} Seasons)`, `球星档案与生涯赛季（共 ${wi.seasons.length} 季）`)}</h3>
        <span class="brand-meta">${L('1-Click Season Archetypes', '一键添加典型赛季模板')}</span>
      </div>
      <div style="margin-bottom:10px">
        <input id="wi-name" class="input" style="width:100%;font-weight:700" value="${esc(wi.name)}" />
      </div>
      <div class="wi-arch-bar">
        ${Object.entries(WHATIF_SEASON_ARCHETYPES)
          .map(([akey, cfg]) => `<button type="button" class="btn btn-sm ${akey === 'mvp' ? 'btn-primary' : ''} wi-add-arch" data-arch="${akey}">${esc(L(cfg.en, cfg.zh))}</button>`)
          .join('')}
      </div>
      <div style="overflow-x:auto;max-height:360px;overflow-y:auto">
        <table class="season-mini-table">
          <thead>
            <tr>
              <th>${L('Year', '年份')}</th><th>${L('Era', '时代')}</th><th>${L('Tm', '球队')}</th><th>MP</th><th>${L('PO MP', '季后分')}</th><th>${L('RS Z', '常规Z')}</th><th>${L('PO Z', '季后Z')}</th><th>rTS%</th><th></th>
            </tr>
          </thead>
          <tbody id="wi-seasons-body">
            ${wi.seasons
              .map(
                (s, i) => `
              <tr>
                <td><input type="number" class="wi-s" data-i="${i}" data-c="0" value="${s[0]}" /></td>
                <td>
                  <select class="wi-s" data-i="${i}" data-c="1" style="font-size:11.5px;padding:2px">
                    <option value="0" ${s[1] === 0 ? 'selected' : ''}>NBA</option>
                    <option value="1" ${s[1] === 1 ? 'selected' : ''}>${getPhaseShort(1)}</option>
                    <option value="2" ${s[1] === 2 ? 'selected' : ''}>${getPhaseShort(2)}</option>
                    <option value="3" ${s[1] === 3 ? 'selected' : ''}>${getPhaseShort(3)}</option>
                    <option value="4" ${s[1] === 4 ? 'selected' : ''}>${getPhaseShort(4)}</option>
                    <option value="5" ${s[1] === 5 ? 'selected' : ''}>${getPhaseShort(5)}</option>
                  </select>
                </td>
                <td><input type="text" class="wi-s" data-i="${i}" data-c="2" value="${esc(s[2])}" style="width:46px" /></td>
                <td><input type="number" class="wi-s" data-i="${i}" data-c="4" value="${s[4]}" /></td>
                <td><input type="number" class="wi-s" data-i="${i}" data-c="5" value="${s[5]}" /></td>
                <td><input type="number" step="0.1" class="wi-s" data-i="${i}" data-c="12" value="${Number(s[12] || 0).toFixed(2)}" /></td>
                <td><input type="number" step="0.1" class="wi-s" data-i="${i}" data-c="14" value="${Number(s[14] || 0).toFixed(2)}" /></td>
                <td><input type="number" step="0.5" class="wi-s" data-i="${i}" data-c="16" value="${Number(s[16] ?? 0).toFixed(1)}" /></td>
                <td><button class="btn btn-sm btn-ghost wi-del" data-i="${i}" title="${L('Remove season', '删除该赛季')}">✕</button></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel-card">
      <div class="section-head">
        <h3>${L('Complete Official Career Honors Editor (All 47 Honors)', '完整生涯官方荣誉编辑器（全 47 项）')}</h3>
        <span class="brand-meta">${L('Tiers 1–3 shown · Tiers 4–6 expandable below', '默认显示第 1–3 档 · 下方可展开第 4–6 档')}</span>
      </div>
      <div class="honors-edit-grid">
        ${primaryItems.map((it) => renderWhatIfHonorField(it, wi)).join('')}
      </div>
      <details class="wi-extra-honors">
        <summary>${L(`Show Tiers 4–6: Stat Leaders, Monthly/Weekly, Intangibles & Meta (${extraItems.length} more)`, `展开第 4–6 档：单项数据王、月/周最佳与元荣誉（共 ${extraItems.length} 项）`)}</summary>
        <div class="honors-edit-grid">
          ${extraItems.map((it) => renderWhatIfHonorField(it, wi)).join('')}
        </div>
      </details>
    </div>
  `;

  document.getElementById('wi-name').addEventListener('input', (e) => {
    STATE.whatIf.name = e.target.value;
    STATE.whatIf.titlePair = null;
    renderWhatIfResult();
  });

  col.querySelectorAll('.wi-add-arch').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cfg = WHATIF_SEASON_ARCHETYPES[btn.dataset.arch];
      if (!cfg) return;
      const lastYr = wi.seasons.length ? wi.seasons[wi.seasons.length - 1][0] + 1 : 2028;
      const lastTm = wi.seasons.length ? (wi.seasons[wi.seasons.length - 1][2] || 'PRO') : 'PRO';
      const lastPos = wi.seasons.length ? (wi.seasons[wi.seasons.length - 1][21] || wi.basePlayer?.pos || 'SF') : 'SF';
      wi.seasons.push(cfg.row(lastYr, lastTm, lastPos));
      renderWhatIfEditor();
      renderWhatIfResult();
    });
  });

  col.querySelectorAll('.wi-del').forEach((btn) => {
    btn.addEventListener('click', () => {
      wi.seasons.splice(Number(btn.dataset.i), 1);
      renderWhatIfEditor();
      renderWhatIfResult();
    });
  });

  col.querySelectorAll('.wi-s').forEach((inp) => {
    inp.addEventListener('change', () => {
      const i = Number(inp.dataset.i);
      const c = Number(inp.dataset.c);
      const s = wi.seasons[i];
      if (c === 2) {
        s[2] = inp.value.toUpperCase();
      } else {
        const v = parseFloat(inp.value) || 0;
        s[c] = c === 0 || c === 1 || c === 4 || c === 5 ? Math.round(v) : v;
        if (c === 4) s[13] = Math.min(1.0, Math.sqrt(Math.max(0, s[4]) / 2000.0));
        if (c === 5) s[15] = s[5] > 0 ? Math.min(1.0, Math.pow(s[5] / 520.0, 0.42)) : 0;
      }
      renderWhatIfResult();
    });
  });

  col.querySelectorAll('.wi-h').forEach((inp) => {
    inp.addEventListener('input', () => {
      const k = inp.dataset.hk;
      wi.honors[k] = Math.max(0, parseFloat(inp.value) || 0);
      renderWhatIfResult();
    });
  });
}

function renderWhatIfResult() {
  const wi = STATE.whatIf;
  const res = evaluateCustomPlayer(
    wi.seasons,
    wi.honors,
    STATE.weights,
    STATE.benchmarks,
    STATE.ranked,
    wi.isActive,
    STATE.includeLive,
    hasLivePlayoffs(),
    {
      basePlayer: wi.basePlayer || null,
      baseHonors: wi.baseHonors || null,
      honorKeys: STATE.db?.meta?.honor_keys || null,
      honorAvail: STATE.db?.meta?.honor_avail || null,
      completedSeason: completedSeason(),
    }
  );
  const trajSvg = renderCareerTrajectorySVG(res.usedSeasons, res.aVals, 480, 175);
  const baseP = wi.basePlayer ? STATE.byId.get(wi.basePlayer.id) : null;
  let deltaBannerHtml = '';
  if (baseP && baseP._rank) {
    const rkDelta = baseP._rank - res.estRank;
    const psiDelta = res.psi - baseP._psi;
    const cls = rkDelta > 0 || psiDelta > 0.05 ? 'is-up' : (rkDelta < 0 || psiDelta < -0.05 ? 'is-dn' : '');
    const rkTag = rkDelta > 0 ? `▲${rkDelta}` : (rkDelta < 0 ? `▼${Math.abs(rkDelta)}` : L('No Rank Change', '排名不变'));
    deltaBannerHtml = `
      <div class="wi-delta-banner ${cls}">
        <span class="num">${L('Real', '真实')} #${baseP._rank} → ${L('Projected', '推演')} #${res.estRank} (${rkTag})</span>
        <span class="num">${psiDelta >= 0 ? '+' : ''}${psiDelta.toFixed(2)} PSI</span>
      </div>`;
  }

  document.getElementById('wi-result-col').innerHTML = `
    <div class="panel-card" style="margin-bottom:14px">
      <div class="section-head">
        <h3>${esc(wi.name || L('Custom Player', '自定义球员'))}</h3>
        <span class="psi-pill num">${L('Projected', '预计排名')} #${res.estRank}</span>
      </div>
      ${deltaBannerHtml}
      <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:12px">
        <div class="kpi-box" style="background:var(--accent-soft);border-color:#BFDBFE">
          <div class="kpi-label" style="color:var(--accent)">${L('Total PSI', '综合 PSI')}</div>
          <div class="kpi-val num" style="color:var(--accent)">${res.psi.toFixed(2)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${L('Ability', '球场实力')}</div>
          <div class="kpi-val num">${res.abIdx.toFixed(1)}</div>
          <div class="kpi-sub">${L('Prm', '峰')} ${res.pkN.toFixed(0)} · ${L('Cum', '累')} ${res.cmN.toFixed(0)} · ${L('Cs', '稳')} ${res.mnN.toFixed(0)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${L('Honors', '荣誉指数')}</div>
          <div class="kpi-val num" style="color:var(--amber)">${res.hnIdx.toFixed(1)}</div>
          <div class="kpi-sub">${res.hraw.toFixed(1)} ${L('raw pts', '原始分')}</div>
        </div>
      </div>
      ${trajSvg}
    </div>

    <div class="panel-card">
      <div class="section-head">
        <h3>${L('Nearest Historical Neighbors', '相邻历史参照球员')}</h3>
        <span class="brand-meta">${L(`In current ${STATE.ranked.length.toLocaleString()}-player scope`, `当前 ${STATE.ranked.length.toLocaleString()} 人池中定位`)}</span>
      </div>
      <table class="season-mini-table">
        <thead><tr><th>${L('Rk', '排名')}</th><th>${L('Player', '球员')}</th><th class="r">PSI</th><th class="r">${L('Abil', '实力')}</th><th class="r">${L('Hon', '荣誉')}</th></tr></thead>
        <tbody>
          ${(() => {
            const customRowHtml = `<tr style="background:var(--accent-soft);font-weight:700">
              <td class="num" style="color:var(--accent)">#${res.estRank}</td>
              <td style="color:var(--accent)">★ ${esc(wi.name)}</td>
              <td class="r num" style="color:var(--accent)">${res.psi.toFixed(2)}</td>
              <td class="r num">${res.abIdx.toFixed(1)}</td>
              <td class="r num">${res.hnIdx.toFixed(1)}</td>
            </tr>`;
            let inserted = false;
            const out = [];
            for (const p of res.neighbors) {
              if (!inserted && p._rank >= res.estRank) {
                out.push(customRowHtml);
                inserted = true;
              }
              const shifted = p._rank >= res.estRank;
              const dispRk = shifted ? p._rank + 1 : p._rank;
              const shiftTag = shifted ? ' <span class="rank-shift-dn" title="' + esc(L('Displaced down 1 spot by custom entry', '因自定义球员插入顺延 1 位')) + '">↓1</span>' : '';
              out.push(`<tr>
                <td class="num">#${dispRk}${shiftTag}</td>
                <td>${esc(playerDisplayName(p))}</td>
                <td class="r num">${p._psi.toFixed(2)}</td>
                <td class="r num">${p._ab.toFixed(1)}</td>
                <td class="r num">${p._hn.toFixed(1)}</td>
              </tr>`);
            }
            if (!inserted) out.push(customRowHtml);
            return out.join('');
          })()}
        </tbody>
      </table>
    </div>
  `;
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
      showToast(`Loaded saved formula profile "${hit.name}".`);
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
    STATE.sim5v5.teamAName = label;
    STATE.sim5v5.teamA = clean;
  } else {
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
}

function renderSim5v5Panel() {
  const container = document.getElementById('sim5v5-body');
  if (!container) return;
  if (!STATE.sim5v5.leagueTeams.length && STATE.players.length) rebuildActiveLeague();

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
      if (side === 'A') STATE.sim5v5.teamAName = val || L('Team Blue', '蓝队');
      else STATE.sim5v5.teamBName = val || L('Team Red', '红队');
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
      s.teamAName = L(`Draft Squad A ($${s.cap})`, `选秀蓝队 ($${s.cap})`);
      s.teamBName = L(`Draft Squad B ($${s.cap})`, `选秀红队 ($${s.cap})`);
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
      s.lastSeries = null;
      s.lastMC = null;
      renderSim5v5Panel();
    },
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
      const base = autoBuildUnderCap(STATE.ranked, 320, new Set([anchorId, partnerId]));
      const findSlot = (p, avoidIdx = -1) => {
        for (let i = 0; i < 5; i++) {
          if (i !== avoidIdx && isNaturalForSlot(p.pos, SLOTS_5V5[i], p)) return i;
        }
        return avoidIdx === 0 ? 1 : 0;
      };
      const slotA = findSlot(pA);
      const slotB = findSlot(pB, slotA);
      base[slotA] = { id: anchorId, ver: anchorVer };
      base[slotB] = { id: partnerId, ver: 'prime' };
      STATE.sim5v5.subtab = 'matchup';
      STATE.sim5v5.mobilePane = 'court';
      STATE.sim5v5.activePreset = '';
      STATE.sim5v5.teamAName = `${playerDisplayName(pA)} + ${playerDisplayName(pB)}`;
      STATE.sim5v5.teamA = base;
      STATE.sim5v5.lastSeries = null;
      STATE.sim5v5.lastMC = null;
      renderSim5v5Panel();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(L(`Paired ${playerDisplayName(pA)} & ${playerDisplayName(pB)} into Team A (8-man rotation)!`, `已将 ${playerDisplayName(pA)} 与 ${playerDisplayName(pB)} 组队放入蓝队 8 人阵容！`));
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
}

function renderRulesPanel() {
  renderRulesView(document.getElementById('rules-body'), {
    onNavigate: (viewId) => switchView(viewId),
  });
}

function syncLabPreviewTabUI() {
  const active = STATE.labPreviewTab || 'top15';
  document.querySelectorAll('#lab-preview-tabs .lab-ptab').forEach((b) =>
    b.classList.toggle('active', b.dataset.ptab === active)
  );
  document.querySelectorAll('#lab-inspector-card .lab-ppane').forEach((pane) => {
    const show = pane.dataset.ppane === active;
    pane.classList.toggle('active', show);
    pane.hidden = !show;
  });
}

function syncSubbarsUI() {
  const grp = navGroupOf(STATE.activeView);
  const rBar = document.getElementById('rankings-subbar');
  const fBar = document.getElementById('formula-subbar');
  if (rBar) {
    rBar.hidden = grp !== 'rankings';
    const rActive = STATE.activeView === 'leaderboard' ? 'leaderboard' : STATE.franchiseSubtab;
    rBar.querySelectorAll('.subbar-tab').forEach((b) =>
      b.classList.toggle('active', b.dataset.rsub === rActive)
    );
  }
  if (fBar) {
    fBar.hidden = grp !== 'formula';
    fBar.querySelectorAll('.subbar-tab').forEach((b) =>
      b.classList.toggle('active', b.dataset.fsub === STATE.activeView)
    );
  }
}

async function ensureViewInitialized(viewId) {
  if (viewId === 'compare' || viewId === 'franchises' || viewId === 'sim5v5' || viewId === 'weightlab' || viewId === 'whatif') {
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

async function switchView(viewId, fromPop = false) {
  clearToast();
  if (STATE.activeView === 'rules' && viewId !== 'rules') {
    pauseRulesVideo();
  }
  const prevView = STATE.activeView;
  STATE.activeView = viewId;
  const grp = navGroupOf(viewId);
  document.querySelectorAll('.nav-tab, .mb-tab').forEach((el) =>
    el.classList.toggle('active', el.dataset.navGroup === grp)
  );
  document.querySelectorAll('.view-panel').forEach((p) => p.classList.toggle('active', p.id === `view-${viewId}`));
  syncSubbarsUI();
  renderCompareDock();
  if (!fromPop && prevView !== viewId) {
    try {
      window.history.pushState({ view: viewId }, '');
    } catch { /* ignore */ }
  }
  await ensureViewInitialized(viewId);
  if (STATE.activeView !== viewId) return; // User switched again while seasons hydrated

  if (viewId === 'leaderboard' && STATE.dirtyViews.has('leaderboard')) renderLeaderboard();
  if (viewId === 'compare') renderCompare();
  if (viewId === 'franchises') renderFranchisesPanel();
  if (viewId === 'sim5v5') renderSim5v5Panel();
  if (viewId === 'weightlab') { renderSavedProfilesBar(); syncLabTabUI(); syncLabPreviewTabUI(); renderLabPreview(); renderMonteCarloPanel(); }
  if (viewId === 'whatif') renderWhatIfResult();
  if (viewId === 'rules') renderRulesPanel();
  STATE.dirtyViews.delete(viewId);
}

function setScope(scope) {
  STATE.scope = scope;
  STATE.page = 1;
  document.querySelectorAll('.scope-btn').forEach((b) => b.classList.toggle('active', b.dataset.scope === scope));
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
    STATE.players = db.players;
    STATE.defaults = cloneWeights(db.defaults);
    const hashWeights = decodeWeightsFromHash(window.location.hash, db.defaults);
    STATE.weights = hashWeights ? hashWeights : cloneWeights(db.defaults);
    if (hashWeights) STATE.activePreset = '';
    STATE.dataVersion = db.meta?.live?.data_version || 0;
    STATE.timeYear = db.meta?.live?.season || 2027;
    STATE.byId = new Map();
    for (const p of STATE.players) STATE.byId.set(p.id, p);

    if (loadingEl) loadingEl.style.display = 'none';
    initGlobalSvgTooltips();

    if (!appEventsWired) {
      appEventsWired = true;

    document.getElementById('btn-live-hub').addEventListener('click', () => {
      if (STATE.liveHubOpen) closeLiveHub();
      else openLiveHub();
    });
    document.getElementById('btn-close-live-hub').addEventListener('click', () => closeLiveHub());
    const hubBdEl = document.getElementById('live-hub-backdrop');
    if (hubBdEl) hubBdEl.addEventListener('click', () => closeLiveHub());
    document.getElementById('btn-toggle-live').addEventListener('click', () => {
      STATE.includeLive = !STATE.includeLive;
      const maxYrNow = STATE.includeLive ? (STATE.db?.meta?.live?.season || 2027) : completedSeason();
      if (STATE.timeYear > maxYrNow) STATE.timeYear = maxYrNow;
      const sl = document.getElementById('sl-time-year');
      if (sl) { sl.max = String(maxYrNow); sl.value = String(STATE.timeYear); }
      recomputeAndRender();
    });
    document.getElementById('btn-toggle-movers').addEventListener('click', () => {
      STATE.moversOpen = !STATE.moversOpen;
      if (STATE.moversOpen) STATE.gamesOpen = false;
      renderLiveStrip();
    });
    document.getElementById('btn-toggle-games').addEventListener('click', () => {
      STATE.gamesOpen = !STATE.gamesOpen;
      if (STATE.gamesOpen) STATE.moversOpen = false;
      renderLiveStrip();
    });
    document.getElementById('btn-sync-now').addEventListener('click', triggerManualSync);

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

    // Franchises & Drafts Sub-tabs
    document.querySelectorAll('#fr-subtabs .chip').forEach((btn) =>
      btn.addEventListener('click', () => {
        STATE.franchiseSubtab = btn.dataset.sub;
        renderFranchisesPanel();
      })
    );

    // Simulation Lab Sub-tabs & Shared Era Ruleset Selector
    document.querySelectorAll('#sim-subtabs .chip').forEach((btn) =>
      btn.addEventListener('click', () => {
        STATE.sim5v5.subtab = btn.dataset.simtab;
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
        showToast('Enter a profile name first (e.g. "Ring Culture" or "Two-Way Defense").');
        inp.focus();
        return;
      }
      saveFormulaProfile(nm, STATE.weights);
      inp.value = '';
      renderSavedProfilesBar();
      showToast(`Saved custom formula profile "${nm}".`);
    });
    document.getElementById('btn-prof-share').addEventListener('click', async () => {
      const hash = encodeWeightsToHash(STATE.weights, STATE.defaults);
      const fullUrl = `${window.location.origin}${window.location.pathname}${hash}`;
      window.history.replaceState(null, '', hash);
      try {
        await navigator.clipboard.writeText(fullUrl);
        showToast('Copied shareable formula link to clipboard (URL updated).');
      } catch {
        showToast('Updated page URL with encoded formula hash — copy from your address bar.');
      }
    });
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
        showToast(`Imported formula weights from ${file.name}.`);
      } catch (err) {
        showToast(`Invalid JSON file: ${err.message}`);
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
      if (STATE.activeView === 'leaderboard') renderLeaderboard();
      if (STATE.cmdOpen) renderCmdResults();
      if (STATE.activeView === 'compare') renderCompare();
      if (STATE.activeView === 'franchises') renderFranchisesPanel();
      if (STATE.activeView === 'sim5v5') renderSim5v5Panel();
      if (STATE.activeView === 'weightlab') { syncLabTabUI(); syncLabPreviewTabUI(); renderLabPreview(); renderMonteCarloPanel(); }
      if (STATE.activeView === 'whatif') renderWhatIfResult();
      if (STATE.activeView === 'rules') renderRulesPanel();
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

    document.querySelectorAll('.nav-tab, .mb-tab').forEach((btn) =>
      btn.addEventListener('click', () => {
        if (STATE.liveHubOpen) closeLiveHub();
        switchView(btn.dataset.view);
      })
    );

    // Rankings contextual sub-bar (Leaderboard | Franchises | Drafts | All-Decade)
    document.querySelectorAll('#rankings-subbar .subbar-tab').forEach((btn) =>
      btn.addEventListener('click', () => {
        const sub = btn.dataset.rsub;
        if (sub === 'leaderboard') {
          switchView('leaderboard');
        } else {
          STATE.franchiseSubtab = sub;
          switchView('franchises');
        }
      })
    );
    // Formula Lab contextual sub-bar (Weight Lab | What-If Sandbox)
    document.querySelectorAll('#formula-subbar .subbar-tab').forEach((btn) =>
      btn.addEventListener('click', () => switchView(btn.dataset.fsub))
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
      if (STATE.cmdOpen) { closeCmdPalette(true); return; }
      if (STATE.liveHubOpen) { closeLiveHub(true); return; }
      if (STATE.dossierId) { closeDossier(true); return; }
      if (e.state?.view && e.state.view !== STATE.activeView) {
        switchView(e.state.view, true);
      }
    });

    // Filter Popover, Time-Travel Drawer & Column Density Controls
    const filterPop = document.getElementById('filter-popover');
    document.getElementById('btn-filters-pop').addEventListener('click', (e) => {
      e.stopPropagation();
      STATE.filtersOpen = !STATE.filtersOpen;
      filterPop.hidden = !STATE.filtersOpen;
    });
    document.addEventListener('click', (e) => {
      if (STATE.filtersOpen && !e.target.closest('.popover-anchor')) {
        STATE.filtersOpen = false;
        filterPop.hidden = true;
      }
    });
    document.getElementById('btn-time-toggle').addEventListener('click', () => {
      STATE.timeOpen = !STATE.timeOpen;
      document.getElementById('time-slider-bar').hidden = !STATE.timeOpen;
    });
    document.getElementById('btn-col-density').addEventListener('click', () => {
      STATE.compactMode = !STATE.compactMode;
      applyDensityUI();
    });

    document.getElementById('f-search').addEventListener('input', (e) => { STATE.search = e.target.value; STATE.page = 1; renderLeaderboard(); });
    document.getElementById('f-era').addEventListener('change', (e) => { STATE.era = e.target.value; STATE.page = 1; updateFilterBadge(); renderLeaderboard(); });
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
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (STATE.cmdOpen) closeCmdPalette();
        else openCmdPalette();
        return;
      }
      if (e.key === '/' && !inField && !STATE.cmdOpen) {
        e.preventDefault();
        openCmdPalette();
        return;
      }
      if (e.key === 'Escape') {
        if (STATE.cmdOpen) { closeCmdPalette(); return; }
        if (STATE.filtersOpen) { STATE.filtersOpen = false; filterPop.hidden = true; return; }
        if (STATE.liveHubOpen) { closeLiveHub(); return; }
        if (STATE.dossierId) { closeDossier(); return; }
      }
      if (STATE.dossierId && !STATE.cmdOpen && !inField) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); stepDossierRank(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); stepDossierRank(1); }
      }
    });

    buildH2HPresetsUI();
    setupAutocomplete(document.getElementById('cmp-input-a'), document.getElementById('cmp-list-a'), (pid) => { STATE.cmpA = pid; renderCompare(); });
    setupAutocomplete(document.getElementById('cmp-input-b'), document.getElementById('cmp-list-b'), (pid) => { STATE.cmpB = pid; renderCompare(); });
    const cmpSwapBtn = document.getElementById('btn-cmp-swap');
    if (cmpSwapBtn) {
      cmpSwapBtn.addEventListener('click', () => {
        [STATE.cmpA, STATE.cmpB] = [STATE.cmpB, STATE.cmpA];
        renderCompare();
      });
    }

    document.getElementById('btn-reset-weights').addEventListener('click', () => {
      STATE.activePreset = 'default';
      STATE.weights = cloneWeights(STATE.defaults);
      if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
      buildWeightLabUI();
      recomputeAndRender();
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

    applyStaticI18n();
    applyDensityUI();
    updateFilterBadge();
    await recomputeAndRender();
    await switchView('leaderboard', true);
    try { window.history.replaceState({ view: 'leaderboard' }, ''); } catch { /* ignore */ }
    if (hashWeights) showToast(L('Loaded custom formula weights from shared URL!', '已从分享链接载入自定义公式权重！'));

    // Non-blocking background hydration: fetch rank history, seasons chunks & boot Web Worker cleanly after First Paint
    fetchRankHistory(STATE.dataVersion).then(() => renderLiveStrip());
    if (!STATE.seasonsLoaded) {
      ensureSeasonsLoaded().catch(() => {});
    } else {
      initComputeWorker(STATE.players, STATE.db.meta, getLang());
    }
    await pollLiveStatus();
    setInterval(pollLiveStatus, 60000);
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
