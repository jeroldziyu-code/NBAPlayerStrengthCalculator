/* Main UI Controller for NBA PSI — Basketball Intelligence & Scenario Lab (/lab/) */

import { L, getLang, isZh, setLang } from '../i18n.js';
import { loadIntelligenceDataset, loadPulseFast } from './dataLab.js';
import { buildLabShareUrl, decodeLabHash, encodeLabHash } from './routerLab.js';
import { renderPulseView } from './views_pulse.js';
import { renderArchiveView } from './views_archive.js';
import { BLIND_MATCHUPS, renderScoutView } from './views_scout.js';
import { renderGmView } from './views_gm.js';
import { createInitialDraftState, decodeChallengePayload, stopDraftTimers } from './views_draft.js';
import { renderEssaysView } from './views_essays.js';
import {
  generateBlindPosterDataUrl,
  generateDraftPkPosterDataUrl,
  generateDynastyPosterDataUrl,
  generatePulsePosterDataUrl,
  generateScatterPosterDataUrl,
  generateScoutPosterDataUrl,
  generateTradePosterDataUrl,
} from './shareLab.js';

const STATE = {
  pulse: null,
  data: null,
  fullLoading: false,
  view: 'pulse',
  pulseTab: 'overview',
  archiveTab: 'scatter',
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
  scoutTab: 'profile',
  scoutId: 'jokicni01',
  multiSlots: [
    { id: 'jordami01', ver: 'career' },
    { id: 'jamesle01', ver: 'career' },
    { id: 'abdulka01', ver: 'career' },
    { id: 'jokicni01', ver: 'career' },
  ],
  blind: {
    idx: 0,
    pairA: BLIND_MATCHUPS[0].a,
    pairB: BLIND_MATCHUPS[0].b,
    choice: null,
    history: [],
  },
  gmTab: 'draft',
  draft: createInitialDraftState(),
  gmYear: 2027,
  gmLeague: null,
  gmLeagueYear: null,
  tradeTeamA: 'LAL',
  tradeTeamB: 'MIA',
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
  essayId: 'mountain',
  essayPeakPct: 40,
  essayArchFilter: 'all',
  essayPriorK: 6.0,
  shareRendering: false,
};

let toastTimer = null;
function showToast(msg, ms = 3800) {
  const el = document.getElementById('lab-toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function showTooltip(e, html) {
  const tip = document.getElementById('lab-tooltip');
  if (!tip || !html) return;
  tip.innerHTML = html;
  tip.hidden = false;
  moveTooltip(e);
}

function moveTooltip(e) {
  const tip = document.getElementById('lab-tooltip');
  if (!tip || tip.hidden) return;
  const x = Math.min(window.innerWidth - 270, e.clientX + 14);
  const y = Math.min(window.innerHeight - 90, e.clientY + 14);
  tip.style.left = `${Math.max(8, x)}px`;
  tip.style.top = `${Math.max(8, y)}px`;
}

function hideTooltip() {
  const tip = document.getElementById('lab-tooltip');
  if (tip) tip.hidden = true;
}

function syncChromeLabels() {
  document.documentElement.lang = isZh() ? 'zh-CN' : 'en';
  document.title = L(
    'NBA PSI — Basketball Intelligence & Scenario Lab',
    'NBA PSI — 篮球智能与推演实验室'
  );
  const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  setTxt('lab-brand-title', L('NBA PSI INTELLIGENCE LAB', 'NBA PSI 篮球智库实验室'));
  setTxt('lab-brand-title-short', L('PSI LAB', 'PSI 智库'));
  setTxt('tab-pulse', L('Live Pulse', '赛季脉搏'));
  setTxt('tab-archive', L('Archive & Map', '历史图谱'));
  setTxt('tab-scout', L('Scout & Blind', '球探盲测'));
  setTxt('tab-gm', L('Arena & GM', '对战与GM'));
  setTxt('tab-essays', L('Essays', '数据专题'));
  setTxt('mb-pulse', L('Pulse', '脉搏'));
  setTxt('mb-archive', L('Map', '图谱'));
  setTxt('mb-scout', L('Scout', '球探'));
  setTxt('mb-gm', L('Arena', '对战'));
  setTxt('mb-essays', L('Essays', '专题'));
  setTxt('lbl-back-calc', L('Calculator', '计算器'));
  setTxt('lbl-copy-link', L('Link', '链接'));
  setTxt('btn-lab-lang', isZh() ? 'EN' : '中文');
  setTxt('lab-footer-left', L(
    'NBA PSI Intelligence & Scenario Lab · Powered by Open PSI v1.4 Engine (1947–2027)',
    'NBA PSI 篮球智能与推演实验室 · 驱动自开源 PSI v1.4 引擎（1947–2027）'
  ));
  setTxt('lab-footer-calc', L('← Open PSI v1.4 Calculator', '← 返回 PSI v1.4 球员实力计算器'));

  if (STATE.data) {
    const p = STATE.data.pulse;
    setTxt('lab-meta-sub', L(
      `${p?.season_label || '2026-27'} · ${STATE.data.ranked.length.toLocaleString()} Players · ${STATE.data.allSeasons.length.toLocaleString()} Seasons`,
      `${p?.season_label || '2026-27'} · ${STATE.data.ranked.length.toLocaleString()} 球星 · ${STATE.data.allSeasons.length.toLocaleString()} 赛季`
    ));
  } else if (STATE.pulse) {
    setTxt('lab-meta-sub', L(
      `${STATE.pulse.season_label || '2026-27'} · Live Pulse · ${STATE.pulse.completed_games || 0} Finals`,
      `${STATE.pulse.season_label || '2026-27'} · 实时脉搏 · ${STATE.pulse.completed_games || 0} 场完赛`
    ));
  }
}

let routeReady = false;
function syncUrl() {
  if (!routeReady) return;
  try {
    const h = encodeLabHash(STATE);
    const target = h || window.location.pathname;
    if (window.location.hash !== h) {
      window.history.replaceState(window.history.state, '', target);
    }
  } catch { /* ignore */ }
}

async function openShareModal(genFn, title, filename) {
  if (STATE.shareRendering) return;
  STATE.shareRendering = true;
  try {
    const dataUrl = await genFn();
    const bd = document.getElementById('lab-share-backdrop');
    const img = document.getElementById('lab-share-img');
    const tEl = document.getElementById('lab-share-title');
    const hEl = document.getElementById('lab-share-hint');
    const dl = document.getElementById('btn-lab-share-dl');
    if (tEl) tEl.textContent = title;
    if (img) img.src = dataUrl;
    if (hEl) {
      hEl.textContent = L(
        'WeChat / Mobile: Long-press image to save or share to Moments. Desktop: Click Download PNG.',
        '微信 / 手机端：长按下方图片即可保存相册或发朋友圈；电脑端可点击下载高清 PNG。'
      );
    }
    if (dl) {
      dl.textContent = L('Download HD PNG (1080×1350)', '下载高清 PNG (1080×1350)');
      dl.onclick = () => {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        a.click();
      };
    }
    bd.classList.add('open');
    bd.setAttribute('aria-hidden', 'false');
  } catch (err) {
    showToast(L(`Share poster error: ${err.message}`, `海报生成失败：${err.message}`));
  } finally {
    STATE.shareRendering = false;
  }
}

function closeShareModal() {
  const bd = document.getElementById('lab-share-backdrop');
  if (!bd) return;
  bd.classList.remove('open');
  bd.setAttribute('aria-hidden', 'true');
}

const callbacks = {
  rerender: () => renderActiveView(),
  showToast,
  showTooltip,
  moveTooltip,
  hideTooltip,
  openDraftArena: () => {
    STATE.gmTab = 'draft';
    switchView('gm');
  },
  openScout: (pid) => {
    STATE.scoutId = pid;
    STATE.scoutTab = 'profile';
    switchView('scout');
  },
  sharePulsePoster: () =>
    openShareModal(
      () => generatePulsePosterDataUrl(STATE.data?.pulse || STATE.pulse, getPosterMeta()),
      L('2026–27 Morning Pulse Poster', '2026–27 实时赛季早报海报'),
      'nba_psi_live_pulse.png'
    ),
  shareScatterPoster: (info) =>
    openShareModal(
      () => generateScatterPosterDataUrl(info, getPosterMeta()),
      L('2D Historical Skill Map Poster', '历史二维能力图谱海报'),
      `nba_psi_map_${info.spKey}.png`
    ),
  shareScoutPoster: (payload) =>
    openShareModal(
      () => generateScoutPosterDataUrl(payload, getPosterMeta()),
      L(`${payload.player.n} — Scouting Forecast`, `${payload.player.n} — 球探预测海报`),
      `nba_psi_scout_${payload.player.id}.png`
    ),
  shareBlindPoster: (payload) =>
    openShareModal(
      () => generateBlindPosterDataUrl(payload, getPosterMeta()),
      L('Blind Resume Bias Result', '匿名盲测结果海报'),
      'nba_psi_blind_resume.png'
    ),
  shareTradePoster: (tr, year) =>
    openShareModal(
      () => generateTradePosterDataUrl(tr, year, STATE.data.byId, getPosterMeta()),
      L(`${year} Trade Verdict Poster`, `${year} 交易评估海报`),
      `nba_psi_trade_${year}_${tr.teamA.tm}_${tr.teamB.tm}.png`
    ),
  shareDynastyPoster: (dyn, startYear) =>
    openShareModal(
      () => generateDynastyPosterDataUrl(dyn, startYear, getPosterMeta()),
      L(`${dyn.focusTm} 5-Year Dynasty Poster`, `${dyn.focusTm} 五年王朝海报`),
      `nba_psi_dynasty_${dyn.focusTm}_${startYear}.png`
    ),
  shareDraftPkPoster: (payload) =>
    openShareModal(
      () => generateDraftPkPosterDataUrl(payload, getPosterMeta()),
      L('Spin-Draft 5v5 PK Verdict Poster', '转盘抽队 5v5 PK 裁决海报'),
      'nba_psi_spin_draft_pk.png'
    ),
};

function getPosterMeta() {
  if (STATE.data) {
    return {
      players: STATE.data.ranked.length,
      seasons: STATE.data.allSeasons.length,
    };
  }
  return null;
}

let fullDatasetPromise = null;
function ensureFullDataset() {
  if (STATE.data) return Promise.resolve(STATE.data);
  if (!fullDatasetPromise) {
    STATE.fullLoading = true;
    fullDatasetPromise = loadIntelligenceDataset(STATE.pulse)
      .then((dataset) => {
        STATE.data = dataset;
        STATE.pulse = dataset.pulse;
        STATE.fullLoading = false;
        const liveYr = dataset.db.meta?.live?.season || 2027;
        if (!STATE.gmLeague) {
          STATE.gmYear = liveYr;
          STATE.dynasty.curYear = liveYr;
        }
        applyRouteFromHash(true);
        syncChromeLabels();
        return dataset;
      })
      .catch((err) => {
        STATE.fullLoading = false;
        fullDatasetPromise = null;
        throw err;
      });
  }
  return fullDatasetPromise;
}

function renderActiveView() {
  hideTooltip();
  const v = STATE.view;
  if (v !== 'gm' || (STATE.gmTab || 'draft') !== 'draft') stopDraftTimers();
  document.querySelectorAll('.lab-tab, .lab-mb-tab').forEach((b) => {
    const act = b.dataset.view === v;
    b.classList.toggle('active', act);
    if (b.hasAttribute('aria-selected')) b.setAttribute('aria-selected', String(act));
  });
  document.querySelectorAll('.lab-view').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${v}`);
  });

  const el = document.getElementById(`view-${v}`);
  if (!el) return;

  // Stage-1 Fast Boot: Live Pulse renders instantaneously from 22 KB live_pulse.json!
  if (v === 'pulse') {
    if (!STATE.data && !STATE.pulse) return;
    renderPulseView(el, STATE, callbacks);
    syncUrl();
    return;
  }

  // Stage-2 views require historical chunks: show non-blocking skeleton until hydrated
  if (!STATE.data) {
    el.innerHTML = `
      <div class="lab-loading" style="padding:28px 0">
        <div class="lab-skel-bar" style="width:220px;height:14px"></div>
        <div class="lab-skel-bar" style="width:360px;max-width:90%;height:30px;margin-top:10px"></div>
        <div class="lab-loading-msg">${L('Hydrating 5,479 careers & full historical seasons…', '正在加载全历史 5,479 球星与完整赛季数据…')}</div>
      </div>`;
    ensureFullDataset()
      .then(() => { if (STATE.view === v) renderActiveView(); })
      .catch((err) => showToast(L(`Failed to load historical dataset (${err.message}).`, `历史数据加载失败（${err.message}）。`)));
    syncUrl();
    return;
  }

  if (v === 'archive') renderArchiveView(el, STATE, callbacks);
  else if (v === 'scout') renderScoutView(el, STATE, callbacks);
  else if (v === 'gm') renderGmView(el, STATE, callbacks);
  else if (v === 'essays') renderEssaysView(el, STATE, callbacks);
  syncUrl();
}

function switchView(viewId) {
  STATE.view = viewId;
  renderActiveView();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function applyRouteFromHash(fullHydrated = Boolean(STATE.data)) {
  const route = decodeLabHash(window.location.hash);
  if (route.view) STATE.view = route.view;
  if (route.tab) {
    if (STATE.view === 'pulse') STATE.pulseTab = route.tab;
    if (STATE.view === 'archive') STATE.archiveTab = route.tab;
    if (STATE.view === 'scout') STATE.scoutTab = route.tab;
    if (STATE.view === 'gm') STATE.gmTab = route.tab;
  }
  if (route.scatterPreset) STATE.scatterPreset = route.scatterPreset;
  if (route.seasonSort) STATE.seasonSort = route.seasonSort;
  if (route.scoutId && (!fullHydrated || STATE.data?.byId.has(route.scoutId))) {
    STATE.scoutId = route.scoutId;
    if (!route.tab && STATE.view === 'scout') STATE.scoutTab = 'profile';
  }
  if (route.multiIds?.length && fullHydrated && STATE.data) {
    STATE.multiSlots = route.multiIds.map((id) => ({ id, ver: 'career' }));
    while (STATE.multiSlots.length < 4) {
      STATE.multiSlots.push({ id: STATE.data.ranked[STATE.multiSlots.length].id, ver: 'career' });
    }
  }
  if (route.gmYear) { STATE.gmYear = route.gmYear; STATE.dynasty.curYear = route.gmYear; }
  if (route.tradeTeamA) { STATE.tradeTeamA = route.tradeTeamA; STATE.dynasty.focusTm = route.tradeTeamA; }
  if (route.tradeTeamB) STATE.tradeTeamB = route.tradeTeamB;
  if (route.essayId) STATE.essayId = route.essayId;
  if (route.roomCode) {
    STATE.view = 'gm';
    STATE.gmTab = 'draft';
    STATE.draft.opponentMode = 'online';
    STATE.draft.pendingJoinCode = route.roomCode;
  } else if (route.challenge) {
    const parsed = decodeChallengePayload(route.challenge);
    if (parsed) {
      STATE.view = 'gm';
      STATE.gmTab = 'draft';
      Object.assign(STATE.draft, createInitialDraftState(), {
        opponentMode: 'ai',
        spinRule: parsed.spinRule,
        fitWeight: parsed.fitWeight,
        ruleset: parsed.ruleset,
        seed: parsed.seed,
        nameA: parsed.fromName,
        rosterA: parsed.rosterA,
        challengeInfo: { fromName: parsed.fromName, lockedSide: 'A', seed: parsed.seed },
      });
    }
  }
}

async function init() {
  const loadEl = document.getElementById('lab-loading');
  const errEl = document.getElementById('lab-error');
  if (errEl) errEl.hidden = true;
  if (loadEl) loadEl.style.display = '';
  syncChromeLabels();

  try {
    applyRouteFromHash(false);
    // Stage 1: Fetch tiny 22 KB live_pulse.json first for instant Live Pulse FMP!
    STATE.pulse = await loadPulseFast();
    if (STATE.view === 'pulse') {
      if (loadEl) loadEl.style.display = 'none';
      syncChromeLabels();
      routeReady = true;
      renderActiveView();
      // Stage 2: Hydrate full historical chunks lazily in the background without blocking Live Pulse!
      setTimeout(() => { ensureFullDataset().catch(() => {}); }, 120);
      return;
    }

    // Direct deep-link to Archive / Scout / Arena & GM / Essays -> load full dataset now
    await ensureFullDataset();
    if (loadEl) loadEl.style.display = 'none';
    syncChromeLabels();
    routeReady = true;
    renderActiveView();
  } catch (err) {
    if (loadEl) loadEl.style.display = 'none';
    if (errEl) {
      errEl.hidden = false;
      const m = document.getElementById('lab-error-msg');
      if (m) m.textContent = L(`Unable to load Lab dataset (${err.message}).`, `无法加载实验室数据（${err.message}）。`);
    }
    console.error(err);
  }
}

window.addEventListener('hashchange', () => {
  if (!routeReady) return;
  applyRouteFromHash();
  renderActiveView();
});

// Wire Global Controls Once
document.querySelectorAll('.lab-tab, .lab-mb-tab').forEach((btn) =>
  btn.addEventListener('click', () => switchView(btn.dataset.view))
);
document.getElementById('lab-brand-home')?.addEventListener('click', () => switchView('pulse'));
document.getElementById('btn-lab-lang')?.addEventListener('click', () => {
  setLang(getLang() === 'zh' ? 'en' : 'zh');
  syncChromeLabels();
  renderActiveView();
});
document.getElementById('btn-lab-copy-link')?.addEventListener('click', async () => {
  syncUrl();
  const url = buildLabShareUrl(STATE);
  try {
    await navigator.clipboard.writeText(url);
    showToast(L('Copied shareable Lab deep-link URL!', '已复制实验室直达分享链接！'));
  } catch {
    showToast(L('Updated address bar URL — copy directly to share.', '已更新地址栏链接 — 可直接复制分享。'));
  }
});
document.getElementById('btn-lab-share-close')?.addEventListener('click', closeShareModal);
document.getElementById('lab-share-backdrop')?.addEventListener('click', (e) => {
  if (e.target.id === 'lab-share-backdrop') closeShareModal();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeShareModal();
});
document.getElementById('btn-lab-retry')?.addEventListener('click', () => init());

init();
