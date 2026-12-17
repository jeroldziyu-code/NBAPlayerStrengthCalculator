/* NBA Draft Arena — Standalone Game App Controller (v10.0)
 * Focused Draft & Live 5v5/8v8 Basketball Game Shell for Web / PWA, Android APK (Capacitor), and Windows EXE (Tauri).
 * Shares 100% single-source-of-truth data, 3D Blender packs, 3D/2D continuous match engine, and 7-axis fit logic.
 */

import { cloneWeights, hydratePrecomputedPool } from './engine.js';
import {
  buildPositionalDimPools,
  buildUnifiedDataFacade,
  markHeadshotsHydrated,
  onHeadshotsReady,
} from './dataStore.js';
import {
  fetchInitialLeaderboardBundle,
  hydrateSeasonsChunks,
  initComputeWorker,
  runSimSeriesMCAsync,
  syncWorkerLang,
} from './workers/computeClient.js';
import {
  SIM_PRESETS,
  SLOTS_5V5,
  autoBuildUnderCap,
  buildPairedDuoMatchup,
  computeMatchupOdds,
  evaluateTeam8Man,
  normalizeSlotEntry,
  simulatePlayoffSeries,
} from './sim5v5.js';
import { decodeRouteHash } from './router.js';
import { initHeadshotFallbackListener } from './headshots.js';
import { isSfxMuted, toggleSfxMuted } from './gameAudio.js';
import { initGlobalSvgTooltips } from './charts.js';
import {
  closeShareCardModal,
  generateSimMatchupShareCardDataUrl,
  openShareCardModal,
} from './shareCard.js';
import { renderSimulationLabView } from './views_sim.js';
import {
  createInitialDraftState,
  decodeChallengePayload,
  joinOnlineRoomByCode,
  renderDraftArena,
  stopDraftTimers,
} from './views_draft.js';
import { stopBroadcastPlayback } from './views_broadcast.js';
import {
  L,
  applyStaticI18n,
  getLang,
  isZh,
  playerDisplayName,
  playerShortNameLang,
  setLang,
} from './i18n.js';

let modShareLabPromise = null;
const loadShareLabMod = () => (modShareLabPromise ??= import('./shareLab.js'));

const IS_NATIVE_APP = Boolean(
  typeof window !== 'undefined' &&
  (window.__NBA_NATIVE_APP__ || window.Capacitor || window.__TAURI__ || window.__TAURI_INTERNALS__)
);

const STATE = {
  db: null,
  manifest: null,
  seasonsLoaded: false,
  seasonsPromise: null,
  sortedDimPools: null,
  data: null,
  players: [],
  byId: new Map(),
  ranked: [],
  benchmarks: null,
  defaults: null,
  weights: null,
  scope: 'alltime',
  includeLive: true,
  timeYear: 2027,
  dataVersion: 0,
  pillar: 'arena',
  pillarTab: { arena: 'draft' },
  activeMode: 'draft', // 'draft' | 'matchup'
  activeView: 'draft',
  draft: null,
  sim5v5: {
    subtab: 'matchup',
    mobilePane: 'teamA',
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
    leagueTeams: [],
    leagueOriginals: [],
    flashTarget: null,
  },
  shareOpen: false,
  shareRendering: false,
  lastFocusedEl: null,
};

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function refreshDataFacade() {
  STATE.data = buildUnifiedDataFacade(STATE);
}

let toastTimer = null;
function showToast(msg, ms = 4200) {
  const el = document.getElementById('live-toast');
  if (!el) return;
  el.innerHTML = `<span>${esc(msg)}</span><button type="button" class="toast-close-btn" aria-label="${esc(L('Dismiss', '关闭'))}">✕</button>`;
  el.hidden = false;
  const closeBtn = el.querySelector('.toast-close-btn');
  if (closeBtn) closeBtn.addEventListener('click', clearToast);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function clearToast() {
  clearTimeout(toastTimer);
  const el = document.getElementById('live-toast');
  if (el) el.hidden = true;
}

function getPosterMeta() {
  return {
    version: STATE.db?.meta?.version || 'PSI v1.4',
    seasonLabel: STATE.db?.meta?.live?.season_label || '2026–27',
    completedGames: STATE.db?.meta?.live?.completed_games || 0,
    latestDate: STATE.db?.meta?.live?.latest_game_date || '',
    playerCount: STATE.ranked.length || STATE.players.length || 5479,
  };
}

function buildGameShareBaseUrl() {
  if (typeof window !== 'undefined' && typeof window.__NBA_PUBLIC_WEB_ORIGIN__ === 'string' && window.__NBA_PUBLIC_WEB_ORIGIN__.trim()) {
    return `${window.__NBA_PUBLIC_WEB_ORIGIN__.trim().replace(/\/+$/, '')}/game.html`;
  }
  return `${window.location.origin}${window.location.pathname}`;
}

function buildDraftUrl({ room = '', chal = '' } = {}) {
  const base = buildGameShareBaseUrl();
  if (room) return `${base}#v=draft&room=${encodeURIComponent(room)}`;
  if (chal) return `${base}#v=draft&chal=${encodeURIComponent(chal)}`;
  return `${base}#v=draft`;
}

function syncGameUrlHash() {
  if (IS_NATIVE_APP) return;
  try {
    const hash = STATE.activeMode === 'matchup' ? '#v=sim5v5' : '#v=draft';
    if (window.location.hash !== hash) {
      window.history.replaceState({ mode: STATE.activeMode }, '', `${window.location.pathname}${window.location.search}${hash}`);
    }
  } catch { /* ignore */ }
}

async function openGeneratedShareCard(generatorFn, { title, filename }) {
  if (STATE.shareRendering) return;
  STATE.shareRendering = true;
  const prevEl = document.activeElement;
  try {
    const dataUrl = await generatorFn();
    openShareCardModal({
      title,
      filename,
      dataUrl,
      onOpen: () => {
        STATE.lastFocusedEl = prevEl;
        STATE.shareOpen = true;
        setTimeout(() => document.getElementById('btn-share-download')?.focus(), 20);
      },
      onClose: () => {
        STATE.shareOpen = false;
        if (STATE.lastFocusedEl && typeof STATE.lastFocusedEl.focus === 'function') {
          try { STATE.lastFocusedEl.focus(); } catch { /* ignore */ }
        }
        STATE.lastFocusedEl = null;
      },
    });
  } catch (err) {
    showToast(L(`Unable to generate share poster (${err.message}).`, `生成战报海报失败（${err.message}）。`), 4600);
  } finally {
    STATE.shareRendering = false;
  }
}

async function openDraftPkShareCard(payload) {
  if (!payload) return;
  const shareLab = await loadShareLabMod();
  await openGeneratedShareCard(() => shareLab.generateDraftPkPosterDataUrl({ ...payload, meta: getPosterMeta() }), {
    title: L(`${payload.labelA} vs. ${payload.labelB} — NBA Draft Arena`, `${payload.labelA} vs ${payload.labelB} — NBA 选秀竞技场战报`),
    filename: 'nba_draft_arena_pk.png',
  });
}

async function openSimMatchupShareCard(simPayload) {
  if (!simPayload) return;
  await openGeneratedShareCard(() => generateSimMatchupShareCardDataUrl(simPayload, STATE), {
    title: L(`${simPayload.nameA} vs. ${simPayload.nameB} — 8v8 Matchup`, `${simPayload.nameA} vs ${simPayload.nameB} — 8v8 梦幻对决海报`),
    filename: 'nba_draft_arena_8v8.png',
  });
}

function updateGameChromeText() {
  const fullTitle = document.getElementById('game-title-full');
  const shortTitle = document.getElementById('game-title-short');
  const metaBadge = document.getElementById('game-meta-badge');
  const draftLbl = document.getElementById('gtab-draft-lbl');
  const matchLbl = document.getElementById('gtab-matchup-lbl');
  const mbDraftLbl = document.getElementById('gmb-draft-lbl');
  const mbMatchLbl = document.getElementById('gmb-matchup-lbl');
  const statsLbl = document.getElementById('btn-full-stats-lbl');
  const dlLbl = document.getElementById('btn-dl-app-lbl');
  const langBtn = document.getElementById('btn-lang-toggle');
  const sfxLbl = document.getElementById('sfx-toggle-lbl');
  const sfxBtn = document.getElementById('btn-sfx-toggle');
  const sfxIc = document.getElementById('sfx-toggle-icon');

  document.title = L(
    'NBA Draft Arena — 3D Pack Draft & Live 5v5 Basketball',
    'NBA 选秀竞技场 — 3D 抽包选秀与实时 5v5 篮球对战'
  );
  if (fullTitle) fullTitle.textContent = L('NBA Draft Arena', 'NBA 选秀竞技场');
  if (shortTitle) shortTitle.textContent = L('Draft Arena', '选秀竞技场');
  const totalPlayers = (STATE.ranked.length || STATE.players.length || 5479).toLocaleString();
  if (metaBadge) {
    metaBadge.textContent = IS_NATIVE_APP
      ? L(`${totalPlayers} Players · 1947–2027 · Offline App`, `${totalPlayers} 名球员 · 1947–2027 · 离线单机+联机`)
      : L(`${totalPlayers} Players · 1947–2027 · 3D Pack & Live 5v5`, `${totalPlayers} 名球员 · 1947–2027 · 3D 抽包与实时 5v5`);
  }
  if (draftLbl) draftLbl.textContent = L('Spin-Draft 3D', '3D 抽包选秀');
  if (matchLbl) matchLbl.textContent = L('8v8 Matchup', '8v8 梦幻对决');
  if (mbDraftLbl) mbDraftLbl.textContent = L('Spin-Draft 3D', '3D 抽包选秀');
  if (mbMatchLbl) mbMatchLbl.textContent = L('8v8 Matchup', '8v8 梦幻对决');
  if (statsLbl) statsLbl.textContent = L('Rankings ↗', '完整榜单 ↗');
  if (dlLbl) dlLbl.textContent = L('⬇ APK / EXE', '⬇ 下载 APK/电脑版');
  if (langBtn) langBtn.textContent = isZh() ? 'EN' : '中文';

  const mutedNow = isSfxMuted();
  if (sfxLbl) sfxLbl.textContent = L('SFX', '音效');
  if (sfxIc) sfxIc.textContent = mutedNow ? '🔇' : '🔊';
  if (sfxBtn) {
    sfxBtn.classList.toggle('is-muted', mutedNow);
    sfxBtn.setAttribute('aria-pressed', String(!mutedNow));
    sfxBtn.title = mutedNow
      ? L('Sound FX: OFF (Click to enable arena audio)', '音效已静音（点击开启球馆音效）')
      : L('Sound FX: ON (Click to mute)', '球馆音效已开启（点击静音）');
  }
}

function makeDraftCallbacks() {
  return {
    rerender: () => renderDraftPanel(),
    showToast,
    isDraftActive: () => STATE.activeMode === 'draft',
    buildDraftUrl,
    shareDraftPkPoster: (payload) => openDraftPkShareCard(payload),
  };
}

function renderDraftPanel() {
  const container = document.getElementById('draft-body');
  if (!container) return;
  if (!STATE.draft) STATE.draft = createInitialDraftState();
  refreshDataFacade();
  renderDraftArena(container, STATE, makeDraftCallbacks());
}

function renderMatchupPanel() {
  const container = document.getElementById('sim5v5-body');
  if (!container) return;
  if (!['matchup', 'duo'].includes(STATE.sim5v5.subtab)) STATE.sim5v5.subtab = 'matchup';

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
      renderMatchupPanel();
    },
    setCap: (cap) => {
      STATE.sim5v5.cap = cap;
      STATE.sim5v5.activePreset = '';
      renderMatchupPanel();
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
      renderMatchupPanel();
    },
    setSlot: (side, idx, playerId) => {
      const s = STATE.sim5v5;
      s.activePreset = '';
      s.lastSeries = null;
      s.lastMC = null;
      const arr = side === 'A' ? s.teamA : s.teamB;
      const prev = normalizeSlotEntry(arr[idx]);
      arr[idx] = { id: playerId, ver: prev && prev.id === playerId ? prev.ver : 'prime' };
      renderMatchupPanel();
    },
    setSlotVer: (side, idx, ver) => {
      const s = STATE.sim5v5;
      s.activePreset = '';
      s.lastSeries = null;
      s.lastMC = null;
      const arr = side === 'A' ? s.teamA : s.teamB;
      const cur = normalizeSlotEntry(arr[idx]);
      if (cur) arr[idx] = { ...cur, ver };
      renderMatchupPanel();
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
      renderMatchupPanel();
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
      renderMatchupPanel();
      showToast(L(`Auto-drafted two 8-man squads under the ${s.cap} PSI cap!`, `已在 ${s.cap} PSI 工资帽下自动组建两支 8 人轮换球队！`));
    },
    swapSides: () => {
      const s = STATE.sim5v5;
      [s.teamA, s.teamB] = [s.teamB, s.teamA];
      [s.teamAName, s.teamBName] = [s.teamBName, s.teamAName];
      [s.teamANamePair, s.teamBNamePair] = [s.teamBNamePair, s.teamANamePair];
      s.lastSeries = null;
      s.lastMC = null;
      renderMatchupPanel();
    },
    shareMatchupCard: (payload) => openSimMatchupShareCard(payload),
    showToast,
    copyDeepLink: async () => {
      const url = `${buildGameShareBaseUrl()}#v=sim5v5`;
      try {
        await navigator.clipboard.writeText(url);
        showToast(L('Game link copied to clipboard!', '游戏链接已复制到剪贴板！'));
      } catch {
        showToast(url, 6000);
      }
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
      renderMatchupPanel();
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
      renderMatchupPanel();
      requestAnimationFrame(() => {
        document.getElementById('sim-mc-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      setTimeout(() => { s.flashTarget = null; }, 600);
    },
    setDuoAnchor: (pid, ver) => {
      STATE.sim5v5.duoAnchorId = pid;
      STATE.sim5v5.duoAnchorVer = ver;
      renderMatchupPanel();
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
      renderMatchupPanel();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(L(
        `Paired ${playerDisplayName(pA)} (${SLOTS_5V5[built.slotA]}) & ${playerDisplayName(pB)} (${SLOTS_5V5[built.slotB]}) vs. Equal-Cap Rival!`,
        `已将 ${playerDisplayName(pA)}（${SLOTS_5V5[built.slotA]}）与 ${playerDisplayName(pB)}（${SLOTS_5V5[built.slotB]}）组队对战！`
      ));
    },
  });
}

function switchGameMode(mode) {
  const next = mode === 'matchup' ? 'matchup' : 'draft';
  if (STATE.activeMode !== next) {
    stopDraftTimers();
    stopBroadcastPlayback();
  }
  STATE.activeMode = next;
  STATE.activeView = next === 'matchup' ? 'sim5v5' : 'draft';
  STATE.pillarTab.arena = next;

  document.querySelectorAll('[data-gmode]').forEach((btn) => {
    const isAct = btn.dataset.gmode === next;
    btn.classList.toggle('active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
  });
  document.getElementById('view-draft')?.classList.toggle('active', next === 'draft');
  document.getElementById('view-sim5v5')?.classList.toggle('active', next === 'matchup');

  if (next === 'draft') renderDraftPanel();
  else renderMatchupPanel();
  syncGameUrlHash();
}

function renderActiveMode() {
  if (STATE.activeMode === 'matchup') renderMatchupPanel();
  else renderDraftPanel();
}

let eventsWired = false;
function wireGameShellEvents() {
  if (eventsWired) return;
  eventsWired = true;

  document.getElementById('game-brand-home')?.addEventListener('click', () => {
    switchGameMode('draft');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.getElementById('game-brand-home')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      switchGameMode('draft');
    }
  });

  document.querySelectorAll('[data-gmode]').forEach((btn) =>
    btn.addEventListener('click', () => switchGameMode(btn.dataset.gmode))
  );

  document.querySelectorAll('#sim-subtabs .chip').forEach((btn) =>
    btn.addEventListener('click', () => {
      STATE.sim5v5.subtab = btn.dataset.simtab;
      renderMatchupPanel();
    })
  );

  document.getElementById('sim-ruleset-select')?.addEventListener('change', (e) => {
    STATE.sim5v5.ruleset = e.target.value;
    STATE.sim5v5.lastSeries = null;
    STATE.sim5v5.lastMC = null;
    renderMatchupPanel();
  });

  document.getElementById('btn-sfx-toggle')?.addEventListener('click', () => {
    toggleSfxMuted();
    updateGameChromeText();
  });

  document.getElementById('btn-lang-toggle')?.addEventListener('click', () => {
    const nextLang = isZh() ? 'en' : 'zh';
    setLang(nextLang);
    syncWorkerLang(nextLang);
    applyStaticI18n();
    updateGameChromeText();
    renderActiveMode();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && STATE.shareOpen) {
      STATE.shareOpen = false;
      closeShareCardModal();
    }
  });
}

async function initGameApp() {
  if (IS_NATIVE_APP) {
    document.body.classList.add('is-native-app');
  }
  initHeadshotFallbackListener();
  initGlobalSvgTooltips();
  updateGameChromeText();

  const loadingEl = document.getElementById('loading-banner');
  const errBox = document.getElementById('loading-error');
  const errMsg = document.getElementById('loading-error-msg');
  if (errBox) errBox.hidden = true;

  try {
    const bundle = await fetchInitialLeaderboardBundle();
    STATE.db = bundle.db;
    STATE.manifest = bundle.manifest;
    STATE.seasonsLoaded = bundle.seasonsLoaded;
    STATE.players = bundle.db.players;
    STATE.byId = new Map();
    for (const p of STATE.players) STATE.byId.set(p.id, p);
    if (bundle.hsMatrix) markHeadshotsHydrated(bundle.hsMatrix);
    STATE.defaults = cloneWeights(bundle.db.defaults);
    STATE.weights = cloneWeights(bundle.db.defaults);
    STATE.dataVersion = bundle.db.meta?.live?.data_version || 0;
    STATE.timeYear = bundle.db.meta?.live?.season || bundle.db.meta?.completed_season || 2027;

    // Fast precomputed ranking hydration + full seasons chunk hydration (needed immediately for Spin-Draft & 8v8!)
    const fast = hydratePrecomputedPool(STATE.players, 'alltime', bundle.db.benchmarks);
    STATE.ranked = fast.ranked;
    STATE.benchmarks = fast.benchmarks;

    if (!STATE.seasonsLoaded && STATE.manifest) {
      await hydrateSeasonsChunks(STATE.manifest, STATE.byId);
      STATE.seasonsLoaded = true;
    }
    STATE.sortedDimPools = buildPositionalDimPools(STATE.ranked);
    refreshDataFacade();
    initComputeWorker(STATE.players, STATE.db.meta, getLang());

    onHeadshotsReady(() => {
      renderActiveMode();
    });

    if (loadingEl) loadingEl.style.display = 'none';
    wireGameShellEvents();
    applyStaticI18n();
    updateGameChromeText();

    // Honor deep links (#v=sim5v5, #v=draft&room=XXXX, #v=draft&chal=...)
    const initRoute = decodeRouteHash(window.location.hash);
    if (initRoute?.draftRoom || initRoute?.draftChal) {
      STATE.draft = createInitialDraftState();
      if (initRoute.draftRoom) {
        STATE.draft.opponentMode = 'online';
        STATE.draft.pendingJoinCode = initRoute.draftRoom;
        switchGameMode('draft');
        await joinOnlineRoomByCode(STATE, initRoute.draftRoom, makeDraftCallbacks());
      } else if (initRoute.draftChal) {
        const decoded = decodeChallengePayload(initRoute.draftChal);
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
          STATE.draft.activeSide = 'B';
          STATE.draft.challengeInfo = {
            fromName: decoded.fromName || L('Challenger', '挑战者'),
            lockedSide: 'A',
            seed: decoded.seed,
          };
          switchGameMode('draft');
          showToast(L(
            `Challenge loaded from ${STATE.draft.challengeInfo.fromName} — draft your ${cSize}-man squad to beat them!`,
            `已载入来自 ${STATE.draft.challengeInfo.fromName} 的 ${cSize} 人挑战 — 立即抽队应战！`
          ));
        } else {
          switchGameMode('draft');
        }
      }
    } else if (initRoute?.view === 'sim5v5' || initRoute?.tab === 'matchup') {
      switchGameMode('matchup');
    } else {
      switchGameMode('draft');
    }

    // Register Service Worker on Web/PWA only (skip inside native Capacitor APK / Tauri EXE)
    if (!IS_NATIVE_APP && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  } catch (err) {
    if (errBox && errMsg) {
      errMsg.textContent = L(
        `Unable to load NBA Draft Arena data (${err.message}).`,
        `无法加载 NBA 选秀竞技场数据（${err.message}）。`
      );
      errBox.hidden = false;
      const retryBtn = document.getElementById('btn-retry-load');
      if (retryBtn) retryBtn.addEventListener('click', () => initGameApp(), { once: true });
    }
    console.error(err);
  }
}

initGameApp();
