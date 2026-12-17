/* Spin-the-Wheel 5v5 NBA Draft PK Arena (转盘抽队 5v5 选秀实战 PK)
 * Supports:
 *  - Opponent Modes: Smart Fit-Aware AI GM | Local 2P Hot-Seat | Live Online 2P Rooms (/api/room) | Async Fair-Seed Challenge
 *  - Spin Rules: Franchise Wheel (30 teams, pick any era/season) | Hardcore Team × Year Dual Wheel (1977–2027)
 *  - Live 7-Axis Lineup Fit Telemetry (S..D Grade, 5 Axis Micro-Bars, Teammate Chemistry, Opponent Tactical Counter Matrix)
 *  - Interactive Fit Weight Calibration Slider (10%–45%, default 28%) + Deterministic Best-of-7 PK Series Simulator
 */

import { SLOTS_5V5, SLOTS_8MAN, RULESETS, evaluateSlotPositionFit, resolvePlayerInstance } from './sim5v5.js';
import { FRANCHISE_ZH, L, isZh, playerDisplayName, playerShortName } from './i18n.js';
import { renderAvatarHtml } from './headshots.js';
import {
  renderFranchiseLineageLogosHtml,
  renderTeamLogoHtml,
  resolveEraIdentity,
  resolveTeamLogoUrl,
} from './teamLogos.js';
import {
  buildFranchiseCandidatePool,
  buildTeamYearCandidatePool,
  createSharedSnakeSchedule,
  createTierSchedule,
  evaluateBenchDepth,
  evaluateDraftMatchup,
  evaluateLineupFit5v5,
  pickSmartAiDraftMove,
  pickTieredSpin,
  pickValidTeamYearSpin,
  seededRng,
  shouldAiReroll,
  simulateDraftPkSeries,
} from './fitEngine.js';
import { createCoachSeriesState } from './pbpEngine.js';
import { renderCoachBroadcastStudio, stopBroadcastPlayback } from './views_broadcast.js';
import { playSfx } from './gameAudio.js';
import { bindHoloCards, burstParticles, dismissDraftWalkout, dismissPackRip, getPlayerCardTier, triggerDraftWalkout } from './gameFx.js';
import { bindDraftCardDragDrop, cancelActiveCardDrag, spawnComboPops } from './cardDrag.js';
import { dismissFullscreenPack3D, launchFullscreenPack3D } from './packVault3d.js';

const FRANCHISE_COLORS = {
  ATL: '#C8102E', BOS: '#007A33', BKN: '#111827', CHA: '#00788C', CHI: '#CE1141',
  CLE: '#860038', DAL: '#00538C', DEN: '#0E2240', DET: '#C8102E', GSW: '#1D428A',
  HOU: '#CE1141', IND: '#002D62', LAC: '#C8102E', LAL: '#552583', MEM: '#5D76A9',
  MIA: '#98002E', MIL: '#00471B', MIN: '#0C2340', NOP: '#0C2340', NYK: '#006BB6',
  OKC: '#007AC1', ORL: '#0077C0', PHI: '#006BB6', PHX: '#1D1160', POR: '#E03A3E',
  SAC: '#5A2D81', SAS: '#1F2937', TOR: '#CE1141', UTA: '#002B5C', WAS: '#002B5C',
};

const STORAGE_ROOM_KEY = 'psi_draft_room_sessions_v1';

let spinIntervalId = null;
let decelTimeoutIds = [];
let pollTimeoutId = null;
let pollInFlight = false;
let pollIdleCount = 0;
let pollVisHandler = null;
let keyHandlerBound = null;
let roomWs = null;
let roomWsCode = '';
let roomWsPingTimer = null;
let roomWsReconnectTimer = null;
let roomWsSeq = 0;
const roomWsPending = new Map();

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function franchiseColor(tm) {
  return FRANCHISE_COLORS[tm] || '#1D428A';
}

function franchiseLabel(fr) {
  if (!fr) return '—';
  const zh = FRANCHISE_ZH[fr.id];
  return isZh() && zh ? `${fr.id} · ${zh}` : `${fr.id} · ${fr.name}`;
}

function franchiseShortName(id, franchises) {
  const fr = (franchises || []).find((f) => f.id === id);
  if (isZh() && FRANCHISE_ZH[id]) return FRANCHISE_ZH[id];
  return fr ? fr.name : id;
}

function saveRoomToken(code, side, token) {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_ROOM_KEY) || '{}');
    raw[code] = { side, token, ts: Date.now() };
    localStorage.setItem(STORAGE_ROOM_KEY, JSON.stringify(raw));
  } catch { /* ignore */ }
}

function loadRoomToken(code) {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_ROOM_KEY) || '{}');
    return raw[code] || null;
  } catch {
    return null;
  }
}

export function createInitialDraftState(rosterSize = 8) {
  const seed = Math.floor(Math.random() * 1e9);
  const rSize = rosterSize === 5 ? 5 : 8;
  const defRr = defaultRerollsForRule('franchise', rSize);
  return {
    opponentMode: 'ai',        // 'ai' | 'hotseat' | 'online'
    spinRule: 'franchise',     // 'franchise' | 'team_year'
    rosterSize: rSize,         // 8 (5 Starters + 3 Bench, default!) | 5 (5v5 Quick)
    fairMode: 'tiered',        // 'tiered' | 'snake' | 'random'
    turnMode: 'simultaneous',  // 'simultaneous' | 'alternating' (for online mode)
    ruleset: 'neutral',
    fitWeight: 0.28,
    seed,
    nameA: '',
    nameB: '',
    rosterA: Array.from({ length: rSize }, () => null),
    rosterB: Array.from({ length: rSize }, () => null),
    rerollsA: defRr,
    rerollsB: defRr,
    rerollUsedA: 0,
    rerollUsedB: 0,
    usedSpinsA: [],
    usedSpinsB: [],
    lastRerolledKey: '',
    tierScheduleA: null,
    tierScheduleB: null,
    snakeSpins: null,
    snakeRound: 0,
    snakeRoundDoneFirst: false,
    swapSource: null,          // { side, idx } for pre-lock / between-game starter <-> bench swapping
    activeSide: 'A',           // whose turn in hotseat ('A' | 'B')
    spinning: false,
    decelerating: false,
    currentSpin: null,         // { tm, year, side, tier? }
    selectedSlotIdx: null,     // target open slot index 0..(rSize-1)
    searchQuery: '',
    posFilter: 'all',
    selectedVerMap: {},        // playerId -> chosen ver ('prime' | YYYY)
    aiLog: [],                 // recent AI GM draft actions
    seriesResult: null,        // quick instant Bo7 result
    seriesRunIdx: 0,
    coachSeries: null,         // v4.0 live play-by-play & Head Coach Best-of-7 series state
    challengeInfo: null,       // { fromName, lockedSide: 'A', seed }
    showHowItWorks: false,
    mobileControlsOpen: false,
    // Live Online Room state
    roomCode: '',
    roomSide: '',              // 'A' | 'B' | 'spectator'
    roomToken: '',
    roomData: null,
    roomJoinInput: '',
    roomBusy: false,
    roomError: '',
    pendingJoinCode: '',
    roomWsSupported: false,
    roomWsConnected: false,
    roomPingMs: null,
    pickSubmitting: false,
    pendingRemoteRerender: false,
  };
}

export function stopSpinAnimation() {
  if (spinIntervalId) {
    clearInterval(spinIntervalId);
    spinIntervalId = null;
  }
  for (const t of decelTimeoutIds) clearTimeout(t);
  decelTimeoutIds = [];
}

function closeRoomWebSocket() {
  if (roomWsPingTimer) {
    clearInterval(roomWsPingTimer);
    roomWsPingTimer = null;
  }
  if (roomWsReconnectTimer) {
    clearTimeout(roomWsReconnectTimer);
    roomWsReconnectTimer = null;
  }
  for (const [, p] of roomWsPending.entries()) {
    clearTimeout(p.timer);
    p.resolve(null);
  }
  roomWsPending.clear();
  if (roomWs) {
    try {
      roomWs.onopen = null;
      roomWs.onmessage = null;
      roomWs.onclose = null;
      roomWs.onerror = null;
      roomWs.close(1000, 'Client closed');
    } catch { /* ignore */ }
    roomWs = null;
  }
  roomWsCode = '';
}

export function stopDraftTimers() {
  stopSpinAnimation();
  stopBroadcastPlayback();
  dismissDraftWalkout();
  dismissPackRip();
  dismissFullscreenPack3D();
  cancelActiveCardDrag();
  closeRoomWebSocket();
  if (pollTimeoutId) {
    clearTimeout(pollTimeoutId);
    pollTimeoutId = null;
  }
  if (pollVisHandler && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', pollVisHandler);
    pollVisHandler = null;
  }
  if (keyHandlerBound) {
    window.removeEventListener('keydown', keyHandlerBound);
    keyHandlerBound = null;
  }
}

function getAllExcludedIds(d) {
  const s = new Set();
  for (const x of d.rosterA) if (x?.id) s.add(x.id);
  for (const x of d.rosterB) if (x?.id) s.add(x.id);
  return s;
}

function getControllableSide(d) {
  if (d.opponentMode === 'online') {
    return d.roomSide === 'A' || d.roomSide === 'B' ? d.roomSide : null;
  }
  if (d.opponentMode === 'hotseat') {
    return d.activeSide;
  }
  // In AI or Async Challenge mode:
  if (d.challengeInfo) return 'B';
  return 'A';
}

function getRosterForSide(d, side) {
  return side === 'B' ? d.rosterB : d.rosterA;
}

function setRosterForSide(d, side, nextRoster) {
  if (side === 'B') d.rosterB = nextRoster;
  else d.rosterA = nextRoster;
}

function firstOpenSlot(roster) {
  return roster.findIndex((x) => !x);
}

function bestOpenSlotForPlayer(instOrPlayer, roster) {
  const rLen = roster.length >= 8 ? 8 : 5;
  const openStarters = [];
  for (let i = 0; i < 5; i++) if (!roster[i]) openStarters.push(i);
  // 1. Prefer Tier 1 'natural' starter slot, then Tier 2 'flex' starter slot
  for (const idx of openStarters) {
    if (evaluateSlotPositionFit(instOrPlayer, SLOTS_5V5[idx]).tier === 'natural') return idx;
  }
  for (const idx of openStarters) {
    if (evaluateSlotPositionFit(instOrPlayer, SLOTS_5V5[idx]).tier === 'flex') return idx;
  }
  // 2. Before forcing a Hard OOP into a starter slot, prefer an open Bench slot (6TH/7TH/8TH) if available!
  for (let i = 5; i < rLen; i++) {
    if (!roster[i]) return i;
  }
  return openStarters.length ? openStarters[0] : -1;
}

function defaultRerollsForRule(spinRule, rosterSize = 5) {
  const base = spinRule === 'team_year' ? 2 : 1;
  return rosterSize === 8 ? base + 1 : base;
}

function snakeFirstOrderFor(rosterSize = 5) {
  return rosterSize === 8
    ? ['A', 'B', 'B', 'A', 'A', 'B', 'B', 'A']
    : ['A', 'B', 'B', 'A', 'A'];
}

function canLocalSideActNow(d) {
  const side = getControllableSide(d);
  if (!side) return false;
  const myRoster = getRosterForSide(d, side);
  const targetN = d.rosterSize === 8 && myRoster.length === 8 ? 8 : 5;
  if (myRoster.filter(Boolean).length >= targetN) return false;
  if (d.opponentMode === 'online') {
    if (!d.roomCode || !d.roomData) return false;
    if (d.roomData.turnMode === 'alternating' && d.roomData.turn !== side) return false;
  }
  return true;
}

/* ===================================================
   ONLINE ROOM API + REAL-TIME WEBSOCKET CLIENT (/api/room)
   =================================================== */
function resolveRoomApiUrl(qs = '') {
  const customBase =
    typeof window !== 'undefined' && typeof window.__NBA_API_BASE__ === 'string' && window.__NBA_API_BASE__.trim()
      ? window.__NBA_API_BASE__.trim().replace(/\/+$/, '')
      : '';
  return `${customBase}/api/room${qs ? `?${qs}` : ''}`;
}

function resolveRoomWsUrl(code, token = '') {
  const baseHttp = resolveRoomApiUrl(`ws=1&code=${encodeURIComponent(code)}${token ? `&token=${encodeURIComponent(token)}` : ''}`);
  const full = /^https?:\/\//i.test(baseHttp)
    ? baseHttp
    : `${window.location.origin}${baseHttp.startsWith('/') ? '' : '/'}${baseHttp}`;
  return full.replace(/^http/i, 'ws');
}

function updateRoomPingBadgeDom(d) {
  const el = document.getElementById('draft-room-ping-pill');
  if (!el) return;
  const ms = Number.isFinite(d.roomPingMs) ? Math.round(d.roomPingMs) : null;
  const isWs = Boolean(d.roomWsConnected);
  const cls = ms !== null && ms >= 800
    ? 'pill pill-red'
    : ms !== null && ms >= 300
      ? 'pill pill-gold'
      : isWs
        ? 'pill pill-green'
        : 'pill pill-blue';
  el.className = `${cls} num`;
  if (ms !== null && ms >= 800) {
    el.textContent = isWs
      ? L(`⚠ WS ${ms}ms (Switch VPN → HK/SG/JP)`, `⚠ 延迟偏高 ${ms}ms（建议切香港/新加坡节点）`)
      : L(`⚠ ${ms}ms Lag (Switch VPN → HK/SG/JP)`, `⚠ 延迟偏高 ${ms}ms（建议切香港/新加坡节点）`);
  } else if (ms !== null) {
    el.textContent = isWs
      ? L(`⚡ Live WS · ${ms}ms`, `⚡ 实时直连 · ${ms}ms`)
      : L(`● Sync · ${ms}ms`, `● 轮询同步 · ${ms}ms`);
  } else {
    el.textContent = isWs ? L('⚡ Live WS', '⚡ 实时直连') : L('● Syncing', '● 同步中');
  }
}

async function apiRoomPost(payload, d = null) {
  const t0 = performance.now();
  const res = await fetch(resolveRoomApiUrl(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (d) {
    d.roomPingMs = Math.round(performance.now() - t0);
    if (data?.ws) d.roomWsSupported = true;
    updateRoomPingBadgeDom(d);
  }
  return { status: res.status, ok: res.ok, data };
}

async function apiRoomGet(code, since = 0, d = null) {
  const t0 = performance.now();
  const qs = since > 0 ? `code=${encodeURIComponent(code)}&since=${encodeURIComponent(since)}` : `code=${encodeURIComponent(code)}`;
  const res = await fetch(resolveRoomApiUrl(qs), { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (d) {
    d.roomPingMs = Math.round(performance.now() - t0);
    if (data?.ws) d.roomWsSupported = true;
    updateRoomPingBadgeDom(d);
  }
  return { status: res.status, ok: res.ok, data };
}

function sendViaRoomSocket(d, payload, timeoutMs = 5500) {
  if (!roomWs || roomWs.readyState !== WebSocket.OPEN || roomWsCode !== d.roomCode) {
    return Promise.resolve(null);
  }
  const reqId = `r${++roomWsSeq}`;
  const t0 = performance.now();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      roomWsPending.delete(reqId);
      resolve(null);
    }, timeoutMs);
    roomWsPending.set(reqId, {
      timer,
      resolve: (ack) => {
        if (ack) {
          d.roomPingMs = Math.round(performance.now() - t0);
          updateRoomPingBadgeDom(d);
        }
        resolve(ack);
      },
    });
    try {
      roomWs.send(JSON.stringify({ type: 'action', reqId, payload }));
    } catch {
      clearTimeout(timer);
      roomWsPending.delete(reqId);
      resolve(null);
    }
  });
}

async function sendRoomAction(d, payload) {
  const wsAck = await sendViaRoomSocket(d, payload);
  if (wsAck) return wsAck;
  return apiRoomPost(payload, d);
}

function isInteractiveOverlayBusy(d) {
  if (d.spinning || d.decelerating || d.pickSubmitting) return true;
  if (typeof document === 'undefined') return false;
  if (document.querySelector('.pack3d-fullscreen-overlay')) return true;
  if (document.activeElement?.id === 'draft-cand-search') return true;
  return false;
}

function formatRoomErrorMsg(rawErr) {
  const msg = String(rawErr || '');
  if (/already drafted by opponent/i.test(msg)) {
    return L('Opponent just drafted that player! Pick another player from your pack.', '对手抢先选走了该球星！请从当前卡包另选一位。');
  }
  if (/not your turn/i.test(msg)) {
    return L("Wait for your opponent's turn before drafting.", '当前为对手回合，请等待对手选完后再选。');
  }
  if (/slot is already filled/i.test(msg)) {
    return L('That slot was already filled — synced latest roster.', '该位置已被占用，已自动同步最新阵容。');
  }
  if (/locked draft player/i.test(msg)) {
    return L('Roster state synced with server — please try your move again.', '阵容状态已与服务器重新对齐，请重试一次。');
  }
  return msg || L('Sync conflict — refreshed latest room state.', '同步冲突，已刷新最新房间状态。');
}

function applyRoomSnapshotToDraft(d, room, { preserveLocalSide = false } = {}) {
  if (!room) return;
  const prevRematch = d.roomData?.rematchCount ?? 0;
  const rSize = room.rosterSize === 8 ? 8 : 5;
  d.roomData = room;
  d.roomCode = room.code;
  d.rosterSize = rSize;
  d.spinRule = room.mode === 'team_year' ? 'team_year' : 'franchise';
  d.turnMode = room.turnMode === 'alternating' ? 'alternating' : 'simultaneous';
  d.fitWeight = room.fitWeight ?? d.fitWeight;
  d.ruleset = room.ruleset || d.ruleset;
  d.seed = room.seed ?? d.seed;
  d.nameA = room.sideA?.name || L('Player A', '玩家 A');
  d.nameB = room.sideB?.joined ? (room.sideB?.name || L('Player B', '玩家 B')) : '';
  const srvA = Array.isArray(room.sideA?.roster) ? room.sideA.roster.slice(0, rSize) : Array.from({ length: rSize }, () => null);
  const srvB = Array.isArray(room.sideB?.roster) ? room.sideB.roster.slice(0, rSize) : Array.from({ length: rSize }, () => null);
  if (!(preserveLocalSide && d.roomSide === 'A')) {
    d.rosterA = srvA;
    d.rerollsA = room.sideA?.rerollsLeft ?? defaultRerollsForRule(d.spinRule, rSize);
  }
  if (!(preserveLocalSide && d.roomSide === 'B')) {
    d.rosterB = srvB;
    d.rerollsB = room.sideB?.rerollsLeft ?? defaultRerollsForRule(d.spinRule, rSize);
  }
  if ((room.rematchCount || 0) > prevRematch) {
    d.rosterA = srvA;
    d.rosterB = srvB;
    d.currentSpin = null;
    d.seriesResult = null;
    d.seriesRunIdx = 0;
    d.coachSeries = null;
    d.selectedSlotIdx = null;
  }
}

function handleIncomingRoomUpdate(d, nextRoom, cb) {
  if (!nextRoom) return;
  const prevUpdated = d.roomData?.updatedAt || 0;
  const prevJoined = Boolean(d.roomData?.sideB?.joined);
  const changed = nextRoom.updatedAt !== prevUpdated || Boolean(nextRoom.sideB?.joined) !== prevJoined;
  if (!changed) return;

  const mySpin = d.currentSpin;
  const busy = isInteractiveOverlayBusy(d);
  applyRoomSnapshotToDraft(d, nextRoom, { preserveLocalSide: busy });
  d.currentSpin = mySpin;

  // Update connection pill in place immediately even if full rerender is deferred during a 3D pack rip
  const connPill = document.getElementById('draft-room-conn-pill');
  if (connPill && nextRoom.sideB?.joined) {
    connPill.className = 'pill pill-green';
    connPill.textContent = L('2/2 Connected ●', '双方已连线 ●');
  }
  if (!prevJoined && nextRoom.sideB?.joined && d.roomSide === 'A') {
    cb.showToast?.(L(`${nextRoom.sideB.name || 'Friend'} joined Room ${d.roomCode}!`, `${nextRoom.sideB.name || '好友'} 已加入房间 ${d.roomCode}！`));
  }

  if (busy) {
    d.pendingRemoteRerender = true;
    return;
  }
  d.pendingRemoteRerender = false;
  cb.rerender();
}

function ensureOnlineRoomSocket(state, cb) {
  const d = state.draft;
  if (d.opponentMode !== 'online' || !d.roomCode || !d.roomWsSupported || typeof WebSocket === 'undefined') {
    if (roomWs) closeRoomWebSocket();
    d.roomWsConnected = false;
    return;
  }
  if (roomWs && roomWsCode === d.roomCode && (roomWs.readyState === WebSocket.OPEN || roomWs.readyState === WebSocket.CONNECTING)) {
    return;
  }
  closeRoomWebSocket();
  const targetCode = d.roomCode;
  roomWsCode = targetCode;
  let ws;
  try {
    ws = new WebSocket(resolveRoomWsUrl(targetCode, d.roomToken || ''));
  } catch {
    d.roomWsConnected = false;
    return;
  }
  roomWs = ws;

  ws.onopen = () => {
    if (roomWs !== ws || d.roomCode !== targetCode) return;
    d.roomWsConnected = true;
    updateRoomPingBadgeDom(d);
    try { ws.send(JSON.stringify({ type: 'ping', t: Date.now() })); } catch { /* ignore */ }
    if (roomWsPingTimer) clearInterval(roomWsPingTimer);
    roomWsPingTimer = setInterval(() => {
      if (roomWs === ws && ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: 'ping', t: Date.now() })); } catch { /* ignore */ }
      }
    }, 12000);
  };

  ws.onmessage = (ev) => {
    if (roomWs !== ws || d.roomCode !== targetCode) return;
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.type === 'pong' && Number.isFinite(msg.t)) {
      d.roomPingMs = Math.max(1, Math.round(Date.now() - msg.t));
      updateRoomPingBadgeDom(d);
      return;
    }
    if (msg.type === 'ack' && msg.reqId && roomWsPending.has(msg.reqId)) {
      const entry = roomWsPending.get(msg.reqId);
      roomWsPending.delete(msg.reqId);
      clearTimeout(entry.timer);
      entry.resolve({ status: msg.status, ok: Boolean(msg.ok), data: msg.data || {} });
      return;
    }
    if (msg.type === 'room_update' && msg.room) {
      handleIncomingRoomUpdate(d, msg.room, cb);
    }
  };

  ws.onclose = () => {
    if (roomWs !== ws) return;
    d.roomWsConnected = false;
    updateRoomPingBadgeDom(d);
    if (roomWsPingTimer) { clearInterval(roomWsPingTimer); roomWsPingTimer = null; }
    for (const [, p] of roomWsPending.entries()) {
      clearTimeout(p.timer);
      p.resolve(null);
    }
    roomWsPending.clear();
    if (d.opponentMode === 'online' && d.roomCode === targetCode && d.roomWsSupported) {
      if (roomWsReconnectTimer) clearTimeout(roomWsReconnectTimer);
      roomWsReconnectTimer = setTimeout(() => {
        roomWsReconnectTimer = null;
        if (d.opponentMode === 'online' && d.roomCode === targetCode) ensureOnlineRoomSocket(state, cb);
      }, 2200);
    }
  };

  ws.onerror = () => {
    d.roomWsConnected = false;
  };
}

export async function joinOnlineRoomByCode(state, code, cb, playerName = '') {
  const d = state.draft;
  if (d.roomBusy) return false;
  const clean = String(code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,8}$/.test(clean)) {
    d.roomError = L('Enter a valid 4-character room code.', '请输入有效的 4 位房间号。');
    cb.rerender();
    return false;
  }
  if (d.roomCode === clean && d.roomSide && d.roomSide !== 'spectator' && d.roomToken) {
    return true;
  }
  d.opponentMode = 'online';
  d.roomBusy = true;
  d.roomError = '';
  d.pendingJoinCode = '';
  cb.rerender();

  const saved = loadRoomToken(clean);
  try {
    const resp = await apiRoomPost({
      action: 'join',
      code: clean,
      token: saved?.token || '',
      name: playerName || d.nameB || L('Challenger', '挑战者'),
    }, d);
    d.roomBusy = false;
    if (!resp.ok || !resp.data?.room) {
      d.roomError = resp.data?.error || L('Room not found or expired.', '房间不存在或已过期。');
      cb.rerender();
      return false;
    }
    d.roomCode = resp.data.code;
    d.roomSide = resp.data.side;
    d.roomToken = resp.data.token || '';
    d.roomWsSupported = Boolean(resp.data.ws);
    if (d.roomToken) saveRoomToken(d.roomCode, d.roomSide, d.roomToken);
    applyRoomSnapshotToDraft(d, resp.data.room);
    d.currentSpin = null;
    d.seriesResult = null;
    cb.showToast?.(
      d.roomSide === 'spectator'
        ? L(`Joined Room ${d.roomCode} as Spectator.`, `已以观战身份进入房间 ${d.roomCode}。`)
        : L(`Connected to Live Room ${d.roomCode} as Player ${d.roomSide}!`, `已连接实时房间 ${d.roomCode}（你是玩家 ${d.roomSide}）！`)
    );
    cb.rerender();
    return true;
  } catch (err) {
    d.roomBusy = false;
    d.roomError = L(`Connection failed (${err.message}).`, `连接房间失败（${err.message}）。`);
    cb.rerender();
    return false;
  }
}

async function createOnlineRoom(state, cb) {
  const d = state.draft;
  d.roomBusy = true;
  d.roomError = '';
  cb.rerender();
  try {
    const resp = await apiRoomPost({
      action: 'create',
      mode: d.spinRule,
      rosterSize: d.rosterSize === 8 ? 8 : 5,
      turnMode: d.turnMode,
      fitWeight: d.fitWeight,
      ruleset: d.ruleset,
      name: d.nameA || L('Host GM', '房主 GM'),
    }, d);
    d.roomBusy = false;
    if (!resp.ok || !resp.data?.room) {
      d.roomError = resp.data?.error || L('Online room API unavailable in static preview.', '当前静态环境未启用实时房间服务。');
      cb.rerender();
      return;
    }
    d.roomCode = resp.data.code;
    d.roomSide = 'A';
    d.roomToken = resp.data.token;
    d.roomWsSupported = Boolean(resp.data.ws);
    saveRoomToken(d.roomCode, 'A', d.roomToken);
    applyRoomSnapshotToDraft(d, resp.data.room);
    d.currentSpin = null;
    d.seriesResult = null;
    d.challengeInfo = null;
    const inviteUrl = cb.buildDraftUrl
      ? cb.buildDraftUrl({ room: d.roomCode })
      : `${window.location.origin}${window.location.pathname}#v=draft&room=${d.roomCode}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      cb.showToast?.(L(`Room ${d.roomCode} created! Invite link copied for WeChat.`, `房间 ${d.roomCode} 已创建！微信邀请链接已复制。`));
    } catch {
      cb.showToast?.(L(`Room ${d.roomCode} created! Share the 4-char code or copy link.`, `房间 ${d.roomCode} 已创建！可分享房间号或点击复制链接。`));
    }
    cb.rerender();
  } catch (err) {
    d.roomBusy = false;
    d.roomError = L(`Could not create room (${err.message}).`, `创建房间失败（${err.message}）。`);
    cb.rerender();
  }
}

/* Lightweight fire-and-forget SPIN broadcast (ONLY updates spin indicator, NEVER touches roster!) */
function pushSpinStatusToRoom(state, spinVal) {
  const d = state.draft;
  if (d.opponentMode !== 'online' || !d.roomCode || !d.roomToken) return;
  const rerollsLeft = d.roomSide === 'B' ? d.rerollsB : d.rerollsA;
  sendRoomAction(d, {
    action: 'spin',
    code: d.roomCode,
    token: d.roomToken,
    spin: spinVal,
    rerollsLeft,
  }).catch(() => {});
}

async function pushAtomicPickToRoom(state, cb, slotIdx, pick) {
  const d = state.draft;
  if (d.opponentMode !== 'online' || !d.roomCode || !d.roomToken) return { ok: true };
  const side = d.roomSide;
  const rerollsLeft = side === 'B' ? d.rerollsB : d.rerollsA;
  try {
    let resp = await sendRoomAction(d, {
      action: 'pick',
      code: d.roomCode,
      token: d.roomToken,
      slotIdx,
      pick,
      rerollsLeft,
    });
    // Graceful backward compatibility if talking to an older relay that only implements sync_side
    if (resp.status === 400 && /unknown action/i.test(String(resp.data?.error || ''))) {
      resp = await sendRoomAction(d, {
        action: 'sync_side',
        code: d.roomCode,
        token: d.roomToken,
        roster: getRosterForSide(d, side),
        spin: null,
        rerollsLeft,
      });
    }
    if (resp.status === 409) {
      if (resp.data?.room) applyRoomSnapshotToDraft(d, resp.data.room);
      cb.showToast?.(formatRoomErrorMsg(resp.data?.error));
      cb.rerender();
      return { ok: false, conflict: true };
    }
    if (resp.ok && resp.data?.room) {
      applyRoomSnapshotToDraft(d, resp.data.room);
      return { ok: true };
    }
    if (resp.data?.error) {
      cb.showToast?.(formatRoomErrorMsg(resp.data.error));
    }
  } catch { /* ignore transient network drop */ }
  return { ok: false };
}

async function pushAtomicSwapToRoom(state, cb, idxA, idxB) {
  const d = state.draft;
  if (d.opponentMode !== 'online' || !d.roomCode || !d.roomToken) return { ok: true };
  const side = d.roomSide;
  const rerollsLeft = side === 'B' ? d.rerollsB : d.rerollsA;
  try {
    let resp = await sendRoomAction(d, {
      action: 'swap',
      code: d.roomCode,
      token: d.roomToken,
      idxA,
      idxB,
    });
    if (resp.status === 400 && /unknown action/i.test(String(resp.data?.error || ''))) {
      resp = await sendRoomAction(d, {
        action: 'sync_side',
        code: d.roomCode,
        token: d.roomToken,
        roster: getRosterForSide(d, side),
        rerollsLeft,
      });
    }
    if (resp.status === 409) {
      if (resp.data?.room) applyRoomSnapshotToDraft(d, resp.data.room);
      cb.showToast?.(formatRoomErrorMsg(resp.data?.error));
      cb.rerender();
      return { ok: false, conflict: true };
    }
    if (resp.ok && resp.data?.room) {
      applyRoomSnapshotToDraft(d, resp.data.room);
      return { ok: true };
    }
  } catch { /* ignore transient network drop */ }
  return { ok: false };
}

function ensureOnlineRoomPolling(state, cb) {
  if (pollTimeoutId) {
    clearTimeout(pollTimeoutId);
    pollTimeoutId = null;
  }
  if (pollVisHandler && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', pollVisHandler);
    pollVisHandler = null;
  }
  const d = state.draft;
  if (d.opponentMode !== 'online' || !d.roomCode) {
    if (roomWs) closeRoomWebSocket();
    d.roomWsConnected = false;
    return;
  }

  // Upgrade to zero-lag persistent WebSocket whenever Durable Object backend advertises `ws: true`
  ensureOnlineRoomSocket(state, cb);

  const nextDelayMs = () => {
    // When WebSocket push is active, HTTP polling is only an 18s backup heartbeat!
    if (d.roomWsConnected && roomWs && roomWs.readyState === WebSocket.OPEN) return 18000;
    const r = d.roomData;
    if (!r || !r.sideB?.joined) return pollIdleCount >= 8 ? 2200 : 850;
    if (r.turn === 'done') return 3500;
    return 950;
  };

  const runPoll = async () => {
    pollTimeoutId = null;
    if (d.opponentMode !== 'online' || !d.roomCode) return;
    const isActiveDraft = cb.isDraftActive
      ? cb.isDraftActive()
      : ((state.view === 'gm' && (state.gmTab || 'draft') === 'draft') ||
         (state.activeView === 'arena' && (state.arenaTab || 'draft') === 'draft'));
    if (!isActiveDraft) {
      stopDraftTimers();
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) return;
    if (pollInFlight || d.pickSubmitting) {
      pollTimeoutId = setTimeout(runPoll, 700);
      return;
    }
    pollInFlight = true;
    try {
      const since = d.roomData?.updatedAt || 0;
      const resp = await apiRoomGet(d.roomCode, since, d);
      if (resp.data?.ws && !d.roomWsConnected) {
        d.roomWsSupported = true;
        ensureOnlineRoomSocket(state, cb);
      }
      if (resp.status === 404) {
        stopDraftTimers();
        d.roomError = L('Live room expired (24h TTL). Create a new room to play again.', '实时房间已过期（超过 24 小时），请重新创建房间。');
        d.roomCode = '';
        d.roomSide = '';
        d.roomToken = '';
        d.roomData = null;
        cb.showToast?.(d.roomError);
        cb.rerender();
        return;
      }
      if (resp.ok && resp.data?.unchanged) {
        pollIdleCount = Math.min(12, pollIdleCount + 1);
      } else if (resp.ok && resp.data?.room) {
        pollIdleCount = 0;
        handleIncomingRoomUpdate(d, resp.data.room, cb);
      }
    } catch { /* ignore transient poll errors */ }
    finally {
      pollInFlight = false;
    }
    if (d.opponentMode === 'online' && d.roomCode) {
      pollTimeoutId = setTimeout(runPoll, nextDelayMs());
    }
  };

  if (typeof document !== 'undefined') {
    pollVisHandler = () => {
      if (!document.hidden && d.opponentMode === 'online' && d.roomCode) {
        if (d.roomWsSupported && !d.roomWsConnected) ensureOnlineRoomSocket(state, cb);
        if (!pollTimeoutId) {
          pollIdleCount = 0;
          pollTimeoutId = setTimeout(runPoll, 200);
        }
      }
    };
    document.addEventListener('visibilitychange', pollVisHandler);
  }
  pollTimeoutId = setTimeout(runPoll, nextDelayMs());
}

/* ===================================================
   ASYNC CHALLENGE LINK ENCODER / DECODER
   =================================================== */
export function encodeChallengePayload(d) {
  const payload = {
    v: 2,
    n: (d.nameA || 'Host GM').slice(0, 20),
    m: d.spinRule === 'team_year' ? 'ty' : 'fr',
    fm: d.fairMode || 'tiered',
    fw: Math.round((d.fitWeight || 0.28) * 100),
    rs: d.ruleset || 'neutral',
    sd: d.seed || 20270501,
    r: (d.rosterA || []).map((x) => (x ? [x.id, x.ver, x.tm || ''] : null)),
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeChallengePayload(b64) {
  if (!b64 || typeof b64 !== 'string') return null;
  try {
    const pad = b64.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    if (!obj || !Array.isArray(obj.r) || (obj.r.length !== 5 && obj.r.length !== 8)) return null;
    const roster = obj.r.map((x) => {
      if (!Array.isArray(x) || typeof x[0] !== 'string' || !/^[a-z0-9_]+$/i.test(x[0])) return null;
      return { id: x[0], ver: x[1] ?? 'prime', tm: typeof x[2] === 'string' ? x[2].slice(0, 6) : '' };
    });
    if (roster.filter(Boolean).length !== obj.r.length) return null;
    return {
      fromName: String(obj.n || 'Challenger').replace(/[<>\x00-\x1f\x7f]/g, '').trim().slice(0, 20) || 'Challenger',
      spinRule: obj.m === 'ty' ? 'team_year' : 'franchise',
      rosterSize: obj.r.length === 8 ? 8 : 5,
      fairMode: ['tiered', 'random'].includes(obj.fm) ? obj.fm : 'tiered',
      fitWeight: Number.isFinite(Number(obj.fw)) ? Math.max(0.10, Math.min(0.45, Number(obj.fw) / 100)) : 0.28,
      ruleset: ['neutral', 'physical90s', 'pace2020s'].includes(obj.rs) ? obj.rs : 'neutral',
      seed: Number.isFinite(Number(obj.sd)) ? Number(obj.sd) : 20270501,
      rosterA: roster,
    };
  } catch {
    return null;
  }
}

/* ===================================================
   HTML RENDER HELPERS
   =================================================== */
function renderFitAxisBars(ev) {
  const items = [
    [L('Usage', '球权'), ev.axes.usage],
    [L('Spacing', '空间'), ev.axes.spacing],
    [L('Defense', '防守'), ev.axes.defense],
    [L('Playmaking', '组织'), ev.axes.playmaking],
    [L('Structure', '位置'), ev.axes.structure],
  ];
  return `
    <div class="fit-axes-grid">
      ${items.map(([lbl, val]) => {
        const col = val >= 84 ? 'var(--green)' : val >= 68 ? 'var(--blue)' : val >= 54 ? 'var(--gold)' : 'var(--red)';
        return `
          <div class="fit-axis-row">
            <span class="fit-axis-lbl">${lbl}</span>
            <div class="fit-axis-track"><div class="fit-axis-fill" style="width:${val}%;background:${col}"></div></div>
            <span class="fit-axis-val num" style="color:${col}">${val}</span>
          </div>`;
      }).join('')}
    </div>
  `;
}

function renderTeamBoard(side, teamTitle, roster, ev, { isMySide, isTurn, isLockedByChallenge, canSwap, swapSource, spinMeta, franchises, byId, benchEv }) {
  const isB = side === 'B';
  const rSize = roster.length >= 8 ? 8 : 5;
  const count = roster.filter(Boolean).length;
  const starterCnt = roster.slice(0, 5).filter(Boolean).length;
  const accent = isB ? 'sheet-red' : 'sheet-blue';
  const titleColor = isB ? 'var(--red)' : 'var(--blue)';
  const swapActiveHere = Boolean(canSwap && count >= 1 && !isLockedByChallenge);

  const fitBadgeStyle = starterCnt
    ? `background:${ev.grade.bg};color:${ev.grade.color};border-color:${ev.grade.color}`
    : `background:var(--bg);color:var(--subtle);border-color:var(--border-strong)`;

  const slotNames = rSize === 8 ? SLOTS_8MAN : SLOTS_5V5;
  const chemIds = new Set();
  for (const pr of (ev.teammatePairs || [])) {
    if (pr?.a?.id) chemIds.add(pr.a.id);
    if (pr?.b?.id) chemIds.add(pr.b.id);
  }

  const renderCourtCard = (slotName, idx) => {
    const isBenchSlot = idx >= 5;
    const entry = roster[idx];
    const inst = isBenchSlot
      ? (entry ? resolvePlayerInstance(entry, byId, { officialBaseline: true }) : null)
      : ev.starters[idx];
    const prof = isBenchSlot ? null : ev.profiled[idx];
    const isSwapSrc = Boolean(swapSource && swapSource.side === side && swapSource.idx === idx);
    const swapAttrs = swapActiveHere
      ? `data-swap-side="${side}" data-swap-idx="${idx}" role="button" tabindex="0" title="${L('Click two cards to swap starters or bench', '点击任意两张球员卡互换首发或替补位置')}"`
      : '';
    if (!inst) {
      return `
        <div class="court-slot-card is-empty ${isBenchSlot ? 'is-bench-slot' : ''} ${swapActiveHere && swapSource?.side === side ? 'is-swappable' : ''}" data-drop-side="${side}" data-drop-idx="${idx}" ${swapAttrs}>
          <span class="draft-slot-pos ${isBenchSlot ? 'is-bench' : ''}">${slotName}</span>
          <span style="font-size:10.5px;opacity:0.86;line-height:1.25">${swapSource?.side === side ? L(`Move to ${slotName} ⇄`, `移至 ${slotName} ⇄`) : (isBenchSlot ? L(`Drop / Draft ${slotName}`, `拖入/待选 ${slotName}`) : L(`Drop / Draft ${slotName}`, `拖入/待选 ${slotName}`))}</span>
        </div>`;
    }
    const tier = getPlayerCardTier(inst.pkScore);
    const hasChem = !isBenchSlot && chemIds.has(inst.player?.id);
    let posBadge = '';
    if (isBenchSlot) {
      posBadge = `<span class="pill" style="font-size:9px;padding:1px 4px;background:var(--bg);color:var(--muted)">${esc(inst.pos || inst.player?.pos || '')}</span>`;
    } else {
      const pTier = prof?.posTier || 'natural';
      posBadge = pTier === 'hard_oop'
        ? `<span class="pill pill-red" style="font-size:9px;padding:1px 4px" title="${L('Severe out-of-position mismatch (−18 Structure, 0.82× in-slot impact, Fit cap)', '严重错位（结构 −18、该位置战力 0.82×、封顶适配评级）')}">${L('HARD OOP', '严重错位')}</span>`
        : pTier === 'flex'
          ? `<span class="pill pill-gold" style="font-size:9px;padding:1px 4px" title="${L('Adjacent 1-position stretch (−3 Structure, mild adaptation)', '相邻位置客串（轻微适应成本 −3）')}">${L('FLEX', '客串')}</span>`
          : '';
    }
    const tmBadge = entry?.tm || '';
    const tmYear = typeof entry?.ver === 'number' ? entry.ver : null;
    const eraTm = tmBadge ? resolveEraIdentity(tmBadge, tmYear) : null;
    const tmDisplayCode = eraTm?.code || tmBadge;
    const tmLogoHtml = tmBadge ? renderTeamLogoHtml(tmBadge, { year: tmYear, size: 'xs' }) : '';
    return `
      <div class="court-slot-card holo-card tier-${tier.id} is-filled ${isBenchSlot ? 'is-bench-slot' : ''} ${hasChem ? 'has-chem-link' : ''} ${swapActiveHere ? 'is-swappable' : ''} ${isSwapSrc ? 'is-swap-src' : ''}" data-holo-sfx="0" ${swapAttrs}>
        <div class="court-slot-head">
          <span class="draft-slot-pos ${isBenchSlot ? 'is-bench' : (isB ? 'is-b' : 'is-a')}">${slotName}</span>
          ${posBadge}
          <span class="court-slot-pk num" style="color:${tier.primary}">${inst.pkScore.toFixed(0)}</span>
        </div>
        <div class="court-slot-mid">
          ${renderAvatarHtml(inst.player, { size: isBenchSlot ? 'xs' : 'sm', ver: entry?.ver, tm: entry?.tm, accent: hasChem ? 'gold' : (isB ? 'red' : 'blue') })}
          <div class="court-slot-identity">
            <div class="court-slot-nm" title="${esc(playerDisplayName(inst.player))}">${esc(playerShortName(inst.player))}</div>
            <div class="court-slot-ver num">${tmLogoHtml}<span>${esc(inst.verLabel || '')}${tmDisplayCode ? ` · ${esc(tmDisplayCode)}` : ''}</span></div>
          </div>
        </div>
        <div class="court-slot-foot num">
          <span>${inst.ppg.toFixed(1)}p/${inst.rpg.toFixed(1)}r/${inst.apg.toFixed(1)}a</span>
          <span>${hasChem ? '⚡' : swapActiveHere ? '⇄' : L(tier.shortEn, tier.shortZh)}</span>
        </div>
      </div>`;
  };

  const chemBadgesHtml = (ev.teammatePairs || []).length
    ? `<div class="court-chem-strip">
        ${ev.teammatePairs.slice(0, 3).map((pr) => `
          <span class="court-chem-badge num">⚡ ${esc(playerShortName(pr.a))} × ${esc(playerShortName(pr.b))} ('${String(pr.yr).slice(-2)} ${esc(pr.tm)})</span>
        `).join('')}
      </div>`
    : '';

  return `
    <div class="sheet ${accent} draft-board-card ${isTurn ? 'is-active-turn' : ''}">
      <div class="draft-board-head">
        <div>
          <div class="draft-team-tag">
            <span style="color:${titleColor};font-family:var(--font-display);font-size:24px;font-weight:800;letter-spacing:0.02em">${esc(teamTitle)}</span>
            ${isMySide ? `<span class="pill ${isB ? 'pill-red' : 'pill-blue'}">${L('YOU', '你的阵营')}</span>` : ''}
            ${isLockedByChallenge ? `<span class="pill pill-gold">${L('CHALLENGE LINEUP', '擂主阵容')}</span>` : ''}
            ${spinMeta?.tm ? `<span class="pill num team-pill-inline" style="background:${franchiseColor(spinMeta.tm)};color:#fff">${renderTeamLogoHtml(spinMeta.tm, { year: spinMeta.year || null, size: 'xs' })}${esc(resolveEraIdentity(spinMeta.tm, spinMeta.year || null).code || spinMeta.tm)}${spinMeta.year ? ` '${String(spinMeta.year).slice(-2)}` : ''}</span>` : ''}
          </div>
          <div class="sheet-sub num">
            ${count}/${rSize} ${L('Drafted', '已选')} · ${L('Talent', '硬实力')} <strong>${starterCnt ? ev.rawTalent.toFixed(1) : '—'}</strong> · ${L('Fit', '适配度')} <strong style="color:${starterCnt ? ev.grade.color : 'var(--subtle)'}">${starterCnt ? ev.fitIndex.toFixed(1) : '—'}</strong>
            ${swapActiveHere ? ` · <span style="color:var(--blue);font-weight:700">⇄ ${swapSource && swapSource.side === side ? L('Tap target card to swap', '点击目标卡片互换') : L('Click 2 cards to swap', '点两卡互换首发/替补')}</span>` : ''}
          </div>
        </div>
        <div class="fit-grade-badge" style="${fitBadgeStyle}">
          <span class="fit-grade-k">${L('FIT', '适配')}</span>
          <span class="fit-grade-v">${starterCnt ? ev.grade.grade : '—'}</span>
        </div>
      </div>

      <div class="draft-court-stage ${isB ? 'is-b' : 'is-a'}">
        <div class="draft-court-arc" aria-hidden="true"></div>
        <div class="draft-court-paint" aria-hidden="true"></div>
        <div class="draft-court-ft-circle" aria-hidden="true"></div>
        <div class="draft-court-hoop" aria-hidden="true"></div>
        <div class="draft-court-formation">
          <div class="draft-court-tier is-pg">
            ${renderCourtCard('PG', 0)}
          </div>
          <div class="draft-court-tier is-wings">
            ${renderCourtCard('SG', 1)}
            ${renderCourtCard('SF', 2)}
          </div>
          <div class="draft-court-tier is-frontcourt">
            ${renderCourtCard('PF', 3)}
            ${renderCourtCard('C', 4)}
          </div>
        </div>
        ${chemBadgesHtml}
      </div>

      ${rSize === 8 ? `
        <div class="draft-bench-divider">
          <span class="kpi-k">${L('SIDELINE BENCH DUGOUT (6TH / 7TH / 8TH)', '场边替补席（6TH / 7TH / 8TH）')}</span>
          ${benchEv?.count ? `<span class="sheet-sub num">${L('Depth', '板凳战力')} <strong>${benchEv.benchScore}</strong> · ${benchEv.hasGuard ? 'G✓' : 'G·'} ${benchEv.hasWing ? 'W✓' : 'W·'} ${benchEv.hasBig ? 'B✓' : 'B·'}</span>` : ''}
        </div>
        <div class="draft-bench-dugout">
          ${['6TH', '7TH', '8TH'].map((slotName, bIdx) => renderCourtCard(slotName, 5 + bIdx)).join('')}
        </div>
      ` : ''}

      ${starterCnt ? `
        <div class="draft-fit-telemetry">
          ${renderFitAxisBars(ev)}
          ${ev.notes.length ? `
            <div class="fit-notes-wrap">
              ${ev.notes.slice(0, 3).map((n) => `
                <span class="fit-note-chip ${n.type === 'pos' ? 'is-pos' : 'is-neg'}">
                  ${n.type === 'pos' ? '▲' : '▼'} ${esc(n.label)}
                </span>
              `).join('')}
            </div>
          ` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

/* ===================================================
   MAIN RENDER FUNCTION
   =================================================== */
export function renderDraftArena(container, state, cb) {
  if (!state.draft) state.draft = createInitialDraftState();
  const d = state.draft;
  const franchises = state.data.db.meta.franchises || [];
  // Always use the full 5,479-player official pool so Time-Travel / Post-Merger Scope cannot desync Online 2P or Spin-Draft!
  const players = state.data.players || state.data.ranked || [];
  const byId = state.data.byId;

  // Backward-compatibility auto-sync if a legacy 5-man roster or 5-man challenge was injected directly
  if (d.rosterA.length === 5 && d.rosterB.length === 5 && (d.rosterA.some(Boolean) || d.rosterB.some(Boolean))) {
    d.rosterSize = 5;
  }
  const rSize = d.rosterSize === 5 ? 5 : 8;
  while (d.rosterA.length < rSize) d.rosterA.push(null);
  while (d.rosterB.length < rSize) d.rosterB.push(null);
  if (d.rosterA.length > rSize) d.rosterA = d.rosterA.slice(0, rSize);
  if (d.rosterB.length > rSize) d.rosterB = d.rosterB.slice(0, rSize);

  // Handle deep-link auto-join room if queued
  if (d.pendingJoinCode && !d.roomBusy && d.roomCode !== d.pendingJoinCode) {
    const codeToJoin = d.pendingJoinCode;
    d.pendingJoinCode = '';
    joinOnlineRoomByCode(state, codeToJoin, cb);
    return;
  }

  ensureOnlineRoomPolling(state, cb);

  const evalA = evaluateLineupFit5v5(d.rosterA.slice(0, 5), byId, d.ruleset);
  const evalB = evaluateLineupFit5v5(d.rosterB.slice(0, 5), byId, d.ruleset);
  const benchEvA = rSize === 8 ? evaluateBenchDepth(d.rosterA.slice(5, 8), byId) : null;
  const benchEvB = rSize === 8 ? evaluateBenchDepth(d.rosterB.slice(5, 8), byId) : null;
  const countA = d.rosterA.filter(Boolean).length;
  const countB = d.rosterB.filter(Boolean).length;
  const bothComplete = evalA.complete && evalB.complete && countA >= rSize && countB >= rSize;
  const matchup = bothComplete
    ? evaluateDraftMatchup(evalA, evalB, { fitWeight: d.fitWeight, ruleset: d.ruleset, benchEvA, benchEvB })
    : null;
  if (bothComplete && !d.coachSeries) {
    const initAiSide = d.opponentMode === 'hotseat' ? null : (d.challengeInfo ? 'A' : (d.opponentMode === 'online' ? null : 'B'));
    d.coachSeries = createCoachSeriesState({ aiSide: initAiSide });
  }

  const mySide = getControllableSide(d);
  const myRoster = mySide ? getRosterForSide(d, mySide) : null;
  const myCount = myRoster ? myRoster.filter(Boolean).length : 0;
  const myRerolls = mySide === 'B' ? d.rerollsB : d.rerollsA;
  const canAct = canLocalSideActNow(d);

  // Sync default selected open slot
  if (myRoster) {
    if (d.selectedSlotIdx === null || myRoster[d.selectedSlotIdx]) {
      d.selectedSlotIdx = firstOpenSlot(myRoster);
    }
  }

  const labelA = d.challengeInfo
    ? `${d.challengeInfo.fromName}`
    : (d.nameA || (d.opponentMode === 'ai' ? L('Your Squad', '你的战队') : L('Team A (Blue)', '蓝队 Player A')));
  const labelB = d.opponentMode === 'ai' && !d.challengeInfo
    ? L('Smart AI GM', 'AI 战术总经理')
    : (d.nameB || (d.challengeInfo ? L('Your Counter Squad', '你的挑战战队') : L('Team B (Red)', '红队 Player B')));

  const fitPct = Math.round(d.fitWeight * 100);
  const talPct = 100 - fitPct;

  // --- 1. Mode & Rule Control Bar ---
  const onlineLobbyHtml = d.opponentMode === 'online' ? (
    d.roomCode && d.roomData ? `
      <div class="draft-room-strip">
        <div class="draft-room-code-box">
          <span class="kpi-k">${L('LIVE ROOM', '实时房间')}</span>
          <strong class="num" id="draft-room-code-text">${esc(d.roomCode)}</strong>
          <span class="pill ${d.roomSide === 'A' ? 'pill-blue' : d.roomSide === 'B' ? 'pill-red' : ''}">
            ${d.roomSide === 'spectator' ? L('Spectator', '观战') : L(`Player ${d.roomSide}`, `玩家 ${d.roomSide}`)}
          </span>
          <span class="pill ${d.roomData.sideB?.joined ? 'pill-green' : 'pill-gold'}" id="draft-room-conn-pill">
            ${d.roomData.sideB?.joined ? L('2/2 Connected ●', '双方已连线 ●') : L('Waiting for Friend…', '等待好友加入…')}
          </span>
          <span class="pill ${d.roomPingMs !== null && d.roomPingMs >= 800 ? 'pill-red' : d.roomWsConnected ? 'pill-green' : 'pill-blue'} num" id="draft-room-ping-pill">
            ${d.roomPingMs !== null && d.roomPingMs >= 800
              ? L(`⚠ ${d.roomPingMs}ms (Switch VPN → HK/SG/JP)`, `⚠ 延迟 ${d.roomPingMs}ms（切香港/新加坡节点）`)
              : d.roomWsConnected
                ? (d.roomPingMs !== null ? L(`⚡ Live WS · ${d.roomPingMs}ms`, `⚡ 实时直连 · ${d.roomPingMs}ms`) : L('⚡ Live WS', '⚡ 实时直连'))
                : (d.roomPingMs !== null ? L(`● Sync · ${d.roomPingMs}ms`, `● 轮询同步 · ${d.roomPingMs}ms`) : L('● Syncing', '● 同步中'))}
          </span>
          <span class="pill">${d.turnMode === 'simultaneous' ? L('Simultaneous Spin', '双方同时抽签') : L('Alternating Turns', '轮流交替抽签')}</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="lab-btn lab-btn-primary lab-btn-sm" id="btn-copy-room-invite">${L('Copy WeChat Invite Link', '复制微信约战链接')}</button>
          <button type="button" class="lab-btn lab-btn-sm" id="btn-leave-room">${L('Leave Room', '退出房间')}</button>
        </div>
      </div>
    ` : `
      <div class="draft-room-strip">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <input type="text" class="lab-input" id="draft-player-name" maxlength="20" style="width:130px" value="${esc(d.nameA)}" placeholder="${L('Your nickname', '你的昵称')}" />
          <select class="lab-select" id="draft-turn-mode-sel">
            <option value="simultaneous" ${d.turnMode === 'simultaneous' ? 'selected' : ''}>${L('Simultaneous Free-Spin', '实时同时抽签（更快）')}</option>
            <option value="alternating" ${d.turnMode === 'alternating' ? 'selected' : ''}>${L('Alternating Turns', '你一轮我一轮')}</option>
          </select>
          <button type="button" class="lab-btn lab-btn-primary" id="btn-create-room" ${d.roomBusy ? 'disabled' : ''}>
            ${d.roomBusy ? L('Creating…', '创建中…') : L('Create Live 2P Room', '创建实时对战房间')}
          </button>
        </div>
        <div style="display:flex;gap:6px;align-items:center">
          <input type="text" class="lab-input num" id="draft-room-join-input" maxlength="6" style="width:110px;text-transform:uppercase;font-weight:700" value="${esc(d.roomJoinInput)}" placeholder="${L('CODE', '4位房号')}" />
          <button type="button" class="lab-btn lab-btn-red" id="btn-join-room" ${d.roomBusy ? 'disabled' : ''}>${L('Join Room →', '加入房间 →')}</button>
        </div>
        ${d.roomError ? `<div style="width:100%;color:var(--red);font-size:12.5px;font-weight:700">${esc(d.roomError)}</div>` : ''}
      </div>
    `
  ) : '';

  const modeShortLbl = d.opponentMode === 'ai'
    ? L('vs. AI GM', '对战 AI')
    : d.opponentMode === 'hotseat'
      ? L('Local 2P', '双人同屏')
      : (d.roomCode ? `${L('Room', '房间')} ${d.roomCode}` : L('Online 2P', '在线房间'));
  const ruleShortLbl = d.spinRule === 'team_year' ? L('Team×Year', '球队×年份') : L('Franchise', '队史转盘');
  const sizeShortLbl = rSize === 8 ? L('8-Man', '8人轮换') : L('5v5', '5v5');
  const fairShortLbl = d.fairMode === 'snake'
    ? L('Snake', '蛇形同池')
    : d.fairMode === 'random'
      ? L('Chaos', '纯随机')
      : L('Tier-Fair', '分层均衡');
  const fairDisabledOnline = Boolean(d.opponentMode === 'online' && d.roomCode);

  const controlsHtml = `
    <div class="sheet draft-controls-sheet ${d.mobileControlsOpen ? 'is-mobile-open' : ''}">
      <div class="draft-mobile-summary">
        <div class="draft-mb-pills">
          <span class="pill pill-blue">${esc(modeShortLbl)}</span>
          <span class="pill">${esc(sizeShortLbl)}</span>
          <span class="pill">${esc(ruleShortLbl)}</span>
          <span class="pill pill-gold">${esc(fairShortLbl)}</span>
          <span class="pill num" id="draft-mb-fit-chip">${fitPct}% ${L('Fit', '适配')}</span>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0">
          <button type="button" class="lab-btn lab-btn-sm ${d.showHowItWorks ? 'lab-btn-primary' : ''}" id="btn-draft-how-mb" aria-expanded="${d.showHowItWorks ? 'true' : 'false'}">? ${L('Rules', '算法')}</button>
          <button type="button" class="lab-btn lab-btn-sm ${d.mobileControlsOpen ? 'lab-btn-primary' : ''}" id="btn-draft-mobile-cfg" aria-expanded="${d.mobileControlsOpen ? 'true' : 'false'}">⚙ ${d.mobileControlsOpen ? L('Done', '收起') : L('Setup', '设置')}</button>
        </div>
      </div>

      <div class="draft-ctrl-body">
      <div class="draft-ctrl-row">
        <div class="draft-ctrl-group">
          <span class="kpi-k">${L('MATCH MODE', '对战模式')}</span>
          <div class="draft-seg" role="group">
            <button type="button" class="draft-seg-btn ${d.opponentMode === 'ai' ? 'active' : ''}" data-opmode="ai">${L('vs. Smart AI GM', '对战 AI 总经理')}</button>
            <button type="button" class="draft-seg-btn ${d.opponentMode === 'hotseat' ? 'active' : ''}" data-opmode="hotseat">${L('Local 2P Hot-Seat', '同屏双人轮流')}</button>
            <button type="button" class="draft-seg-btn ${d.opponentMode === 'online' ? 'active' : ''}" data-opmode="online">${L('Live Online 2P', '实时在线房间')}</button>
          </div>
        </div>

        <div class="draft-ctrl-group">
          <span class="kpi-k">${L('ROSTER FORMAT', '阵容规模')}</span>
          <div class="draft-seg" role="group">
            <button type="button" class="draft-seg-btn ${rSize === 8 ? 'active' : ''}" data-rostersize="8" ${fairDisabledOnline ? 'disabled' : ''} title="${L('Draft 5 Starters + 3 Bench Substitutes for authentic live rotations & coaching', '抽签组建 5 首发 + 3 替补完整八人轮换，支持实时换人与体能博弈')}">${L('8-Man (5+3 Bench)', '8人轮换 (5+3替补)')}</button>
            <button type="button" class="draft-seg-btn ${rSize === 5 ? 'active' : ''}" data-rostersize="5" ${fairDisabledOnline ? 'disabled' : ''} title="${L('Quick 5-starter draft (auto replacement bench in live games)', '5人首发极速抽签（实时直播自动配齐联盟平均替补）')}">${L('5v5 Quick', '5v5 极速')}</button>
          </div>
        </div>

        <div class="draft-ctrl-group">
          <span class="kpi-k">${L('WHEEL RULE', '抽签规则')}</span>
          <div class="draft-seg" role="group">
            <button type="button" class="draft-seg-btn ${d.spinRule === 'franchise' ? 'active' : ''}" data-spinrule="franchise" ${fairDisabledOnline ? 'disabled' : ''}>${L('Franchise Wheel', '队史全明星转盘')}</button>
            <button type="button" class="draft-seg-btn ${d.spinRule === 'team_year' ? 'active' : ''}" data-spinrule="team_year" ${fairDisabledOnline ? 'disabled' : ''}>${L('Team × Year Dual', '球队 × 年份双转盘')}</button>
          </div>
        </div>

        <div class="draft-ctrl-group">
          <span class="kpi-k">${L('SPIN PARITY', '公平机制')}</span>
          <div class="draft-seg" role="group">
            <button type="button" class="draft-seg-btn ${d.fairMode === 'tiered' ? 'active' : ''}" data-fairmode="tiered" ${fairDisabledOnline ? 'disabled' : ''} title="${L('Both sides draw 1 random spin from each of 5 balanced power tiers', '双方各自从 5 档战力池各抽 1 队，大幅减少纯运气碾压局')}">${L('Tier-Matched', '分层均衡')}</button>
            ${d.opponentMode !== 'online' && !d.challengeInfo ? `<button type="button" class="draft-seg-btn ${d.fairMode === 'snake' ? 'active' : ''}" data-fairmode="snake" title="${L('Both sides draft from the same 5 spun pools in A-B-B-A-A snake order', '双方共用同一批 5 次转盘结果，按 A-B-B-A-A 蛇形先手轮选')}">${L('Snake Shared', '蛇形同池')}</button>` : ''}
            <button type="button" class="draft-seg-btn ${d.fairMode === 'random' ? 'active' : ''}" data-fairmode="random" ${fairDisabledOnline ? 'disabled' : ''} title="${L('Unconstrained classic arcade randomness', '无分层限制的经典纯随机抽签')}">${L('Chaos Random', '纯随机')}</button>
          </div>
        </div>

        <div class="draft-ctrl-group">
          <span class="kpi-k">${L('ERA RULESET', '判罚尺度')}</span>
          <select id="draft-ruleset-sel" class="lab-select" style="font-size:12.5px">
            ${RULESETS.map((r) => `<option value="${r.id}" ${d.ruleset === r.id ? 'selected' : ''}>${L(r.en, r.zh)}</option>`).join('')}
          </select>
        </div>

        <div class="draft-ctrl-group" style="margin-left:auto">
          <button type="button" class="lab-btn lab-btn-sm ${d.showHowItWorks ? 'lab-btn-primary' : ''}" id="btn-draft-how" aria-expanded="${d.showHowItWorks ? 'true' : 'false'}">
            ? ${L('Why This Formula?', '为什么是这么算的？')}
          </button>
          <button type="button" class="lab-btn lab-btn-sm" id="btn-draft-reset">${L('New Draft', '重新开局')}</button>
        </div>
      </div>

      <div class="draft-slider-row">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="kpi-k">${L('7-AXIS FIT WEIGHT', '七维适配度权重')}</span>
          <strong class="num" style="color:var(--blue);font-size:13px" id="draft-fit-weight-readout">
            ${L(`${talPct}% Talent · ${fitPct}% Fit`, `${talPct}% 个人硬实力 · ${fitPct}% 阵容适配度`)}
          </strong>
        </div>
        <div class="draft-slider-wrap">
          <span class="sheet-sub">${L('10% Pure Talent', '10% 堆砌球星')}</span>
          <input type="range" id="draft-fit-slider" min="10" max="45" step="1" value="${fitPct}" aria-label="Lineup fit weight percentage" />
          <span class="sheet-sub">${L('45% Purist Fit', '45% 极致体系')}</span>
        </div>
      </div>
      </div>

      ${onlineLobbyHtml}

      ${d.challengeInfo ? `
        <div class="draft-challenge-banner">
          <span>🏆 ${rSize === 8
            ? L(`Async Challenge from ${esc(d.challengeInfo.fromName)}! Their 8-man squad is locked on the left — spin & build a counter-lineup to beat them.`, `收到来自 ${esc(d.challengeInfo.fromName)} 的微信挑战！对方八人轮换已锁定在左侧 — 抽签组建针对阵容击败他们！`)
            : L(`Async Challenge from ${esc(d.challengeInfo.fromName)}! Their 5-man squad is locked on the left — spin & build a counter-lineup to beat them.`, `收到来自 ${esc(d.challengeInfo.fromName)} 的微信挑战！对方五人组已锁定在左侧 — 抽签组建针对阵容击败他们！`)}</span>
        </div>
      ` : ''}
    </div>
  `;

  // --- 1b. Collapsible "Why Is It Calculated This Way?" Editorial Formula Panel ---
  const howPanelHtml = d.showHowItWorks ? `
    <div class="sheet sheet-blue draft-how-panel" id="draft-how-panel">
      <div class="sheet-head">
        <div>
          <div class="ed-kicker" style="margin-bottom:2px">${L('OPEN TRANSPARENT METHODOLOGY · ZERO BLACK BOX', '完全公开透明算法 · 拒绝黑箱评分')}</div>
          <h3>${L('Why Is It Calculated This Way? (Scoring & 7-Axis Fit Guide)', '为什么是这么算的？（评分逻辑与七维适配度全解）')}</h3>
        </div>
        <button type="button" class="lab-btn lab-btn-sm lab-btn-ghost" id="btn-draft-how-close">✕ ${L('Hide', '收起')}</button>
      </div>

      <div class="draft-how-grid">
        <div class="draft-how-block">
          <div class="kpi-k">${L('1. MASTER 5V5 MATCH POWER FORMULA', '1. 5v5 终局总战力与胜率公式')}</div>
          <div class="draft-formula-box num" id="draft-how-formula-live">
            Power = <strong>${talPct}%</strong> × RawTalent + <strong>${fitPct}%</strong> × FitIndex + clamp(2.8 × PO_Elev, ±1.5) + CounterEdge
          </div>
          <ul class="draft-how-list">
            <li><strong>${L(`Raw Talent (${talPct}% current):`, `个人硬实力（当前占比 ${talPct}%）：`)}</strong> ${L('Blends 46% single-season PK Score, 22% career PSI value, and 32% era-adjusted 5-skill profile (Scoring, Defense, Playmaking, Offense, Rebounding).', '由 46% 单季实战 PK 分、22% 生涯 PSI 含金量、以及 32% 时代修正五维能力（得分/防守/组织/进攻影响/篮板）加权构成。')}</li>
            <li><strong>${L(`7-Axis Lineup Fit (${fitPct}% current):`, `七维阵容适配度（当前占比 ${fitPct}%）：`)}</strong> ${L('Tunable via the slider above (10%–45%). At 28% default, cohesive S/A+ team builds can legitimately upset clunky star-stacking rosters.', '可通过上方滑块实时调节（10%–45%）。默认 28% 下，搭配合理的 S/A+ 级化学反应阵容可以真实击败胡乱堆砌球星的阵容。')}</li>
            <li><strong>${L('Best-of-7 Win Odds:', '七战四胜精确胜率：')}</strong> ${L('Power gap converts to single-game win odds via logistic curve, then solved exactly via Best-of-7 dynamic programming.', '双方总战力差经 Logistic 函数转为单场胜率，再通过动态规划精确求解七场四胜制系列赛晋级概率。')}</li>
          </ul>
        </div>

        <div class="draft-how-block">
          <div class="kpi-k">${L('2. WHY EXACT SEASON MATTERS (E.G. \'97 KOBE VS. \'08 KOBE)', '2. 为什么精准年份如此重要（以 97 科比 vs 08 科比为例）')}</div>
          <div class="draft-formula-box num">
            PK Score = clamp(36 + 14.5 × (0.58 × RS_Z + 0.42 × PO_Z), 12, 100)
          </div>
          <p class="draft-how-prose">
            ${L(
              'Single-season picks evaluate strictly what that player actually produced in that exact year—not their lifetime fame:',
              '选择具体年份时，引擎严格依据球员在<strong>该赛季的真实常规赛与季后赛表现</strong>打分，而非历史名气：'
            )}
          </p>
          <table class="ed-table" style="font-size:12px">
            <thead>
              <tr>
                <th>${L('Version', '版本')}</th>
                <th>${L('Real Season Context', '当季真实定位')}</th>
                <th class="r">${L('Slashline', '场均数据')}</th>
                <th class="r">${L('PK', '战力')}</th>
              </tr>
            </thead>
            <tbody>
              <tr><td><strong>'97 Kobe</strong></td><td>${L('18-yr bench rookie (15.5m)', '18岁替补新秀（15.5分钟）')}</td><td class="r num">7.6 / 1.9 / 1.3</td><td class="r num" style="color:var(--red);font-weight:800">36.0</td></tr>
              <tr><td><strong>'01 Kobe</strong></td><td>${L('Champion co-star (elite PO)', '冠军核心（季后赛暴走）')}</td><td class="r num">28.5 / 5.9 / 5.0</td><td class="r num" style="color:var(--blue);font-weight:800">70.1</td></tr>
              <tr><td><strong>'08 Kobe</strong></td><td>${L('MVP + Finals peak', '常规赛 MVP + 总决赛巅峰')}</td><td class="r num">28.3 / 6.3 / 5.4</td><td class="r num" style="color:var(--green);font-weight:800">74.1</td></tr>
            </tbody>
          </table>
          <p class="draft-how-prose" style="margin-top:8px;margin-bottom:0">
            ${L(
              'Tip: Career Prime is calibrated on the exact same top-5 peak ruler as single seasons (balanced consistency vs. 1-year apex). And you can click any 2 slots on your board anytime to rearrange PG–C ⇄!',
              '小技巧：「生涯巅峰」已按同一把前 5 巅峰季标尺校准（稳健持久 vs 单季极致），且选入后随时可点击己方任意两槽互换 PG–C 位置 ⇄！'
            )}
          </p>
        </div>

        <div class="draft-how-block draft-how-wide">
          <div class="kpi-k" style="margin-bottom:6px">${L('3. THE 7-AXIS LINEUP FIT BREAKDOWN (0–100 SCALE)', '3. 七维阵容适配度拆解与权重（0–100 分）')}</div>
          <div class="table-scroll">
            <table class="ed-table" style="font-size:12.5px">
              <thead>
                <tr>
                  <th>${L('Fit Axis', '适配维度')}</th>
                  <th class="c">${L('Weight', '权重')}</th>
                  <th>${L('What Gets Rewarded vs. Penalized', '加分与惩罚机制')}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>${L('1. Usage & Off-Ball Scaling', '1. 球权分配与无球兼容')}</strong></td>
                  <td class="c num"><span class="pill pill-blue">26%</span></td>
                  <td>${L('Applies quadratic "Only One Basketball" tax when stacking 2+ ball-dominant low-efficiency ISO stars; rewards 1 Playmaking Engine + 2+ high-efficiency Off-Ball Scalers.', '堆砌多名低效重持球单打手（如艾弗森+威少）触发二次方「球不够分」惩罚；奖励「1 持球引擎 × 2+ 无球终结/射手」丝滑兼容。')}</td>
                </tr>
                <tr>
                  <td><strong>${L('2. Floor Spacing Geometry', '2. 外线空间与禁区牵制')}</strong></td>
                  <td class="c num"><span class="pill pill-blue">22%</span></td>
                  <td>${L('Uses era + relative TS% and big-man touch to separate true Stretch Bigs (Jokić, Dirk) from interior paint bigs (Shaq, Ben Wallace). Rewards 4-Out/5-Out gravity; taxes 2+ non-shooters clogging the paint.', '结合时代三分权重与相对真实命中率 rTS%，精准区分空间型内线（约基奇/诺维茨基）与纯禁区巨兽（奥尼尔/大本）。奖励 4-Out/5-Out 空间牵制，重罚多名无投射点堵塞禁区。')}</td>
                </tr>
                <tr>
                  <td><strong>${L('3. Defensive Architecture', '3. 防守架构与弱点兜底')}</strong></td>
                  <td class="c num"><span class="pill pill-blue">22%</span></td>
                  <td>${L('Checks Rim Anchor (PF/C) + Point-of-Attack Stopper (PG–SF) + switchable wings. An elite Rim Anchor cuts a perimeter weak link\'s defensive leak penalty by 50%.', '综合评估禁区护框核心 + 外线领防铁闸 + 换防锋线群。拥有顶级护框大闸可替外线防守短板「兜底」，将短板惩罚减半。')}</td>
                </tr>
                <tr>
                  <td><strong>${L('4. Playmaking Hub & P&R', '4. 组织策应与挡拆互补')}</strong></td>
                  <td class="c num"><span class="pill pill-blue">16%</span></td>
                  <td>${L('Rewards primary floor generals, Point-Wing / Point-Center hubs (LeBron, Bird, Jokić), and Playmaker × Interior Finisher P&R combos; heavily penalizes rosters with no half-court creator.', '奖励阵地战核心组织大脑、锋线/中锋策应轴心（詹姆斯/伯德/约基奇）及顶级挡拆组合；缺少组织核心将遭大幅扣分。')}</td>
                </tr>
                <tr>
                  <td><strong>${L('5. 3-Tier Positional Fit & Glass', '5. 三档位置契合与篮板保护')}</strong></td>
                  <td class="c num"><span class="pill pill-blue">14%</span></td>
                  <td>${L('Uses career minutes-weighted eligibility + exact season position: Natural (0 penalty, incl. KD @ SF/PF, Ben Wallace @ C, Draymond small-ball C), Flex (−3 Structure), and Hard OOP (−18 Structure, 0.82× in-slot impact & Fit cap ≤68 B / ≤55 C).', '融合生涯分钟占比与当季位置：自然位（零惩罚，如杜兰特打 SF/PF、大本打 C、追梦五小 C）、相邻客串（仅 −3 结构）、严重错位（−18 结构、该位置战力 0.82× 且适配封顶 B/C 级）。')}</td>
                </tr>
                <tr>
                  <td><strong>${L('6. Real-Life Teammate Bonus', '6. 现实同队默契加成')}</strong></td>
                  <td class="c num"><span class="pill pill-gold">+0~8.5</span></td>
                  <td>${L('Automatically scans real NBA/ABA season records to reward historical teammates who played together on the same team & year (+3.6 per pair, up to +8.5, e.g. \'96 CHI Jordan + Pippen).', '自动扫描真实历史赛季记录，凡在真实 NBA/ABA 同队同季并肩作战过的队友触发默契加成（每对 +3.6，封顶 +8.5，如 96 公牛乔丹+皮蓬）。')}</td>
                </tr>
                <tr>
                  <td><strong>${L('7. Opponent Tactical Counters', '7. 对手针对性战术克制')}</strong></td>
                  <td class="c num"><span class="pill pill-red">${L('H2H Swing', '对战修正')}</span></td>
                  <td>${L('Evaluates head-to-head matchups after both teams lock 5/5: Positional Weak-Link Switch-Hunting, 5-Out vs. Slow Drop, Twin-Towers vs. Small-Ball, Switch-All vs. Iso-Heavy, and Rebounding Dominance.', '双方锁满五人后触发实时针对克制：同位置错位点名、5-Out 拉爆沉退双塔、双塔强吃五小篮板、无限换防锁死单打流与二次进攻压制。')}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="draft-grade-scale">
            <span class="kpi-k">${L('FIT GRADE SCALE:', '适配评级梯度：')}</span>
            <span class="pill" style="background:#FBF5E6;color:#8A6114">S (92+)</span>
            <span class="pill" style="background:#EBF8F2;color:#0A6B49">A+ (85+)</span>
            <span class="pill" style="background:#EDF2FA;color:#1D428A">A (78+)</span>
            <span class="pill" style="background:#EDF2FA;color:#1D428A">B+ (70+)</span>
            <span class="pill" style="background:#EFECE5;color:#475368">B (62+)</span>
            <span class="pill" style="background:#FBF5E6;color:#B6862C">C (52+)</span>
            <span class="pill" style="background:#FDF0F2;color:#C8102E">D (&lt;52)</span>
            <span class="sheet-sub" style="margin-left:auto">${L('Smart AI GM optimizes Talent + Fit together on every pick.', 'AI 总经理每轮均以「硬实力 + 适配度」综合最优决策选人。')}</span>
          </div>
        </div>
      </div>
    </div>
  ` : '';

  // --- 2. Wheel & Candidate Picker Stage (while draft is ongoing) ---
  let wheelStageHtml = '';
  let buildFilteredCandidates = () => [];
  let renderCandidateRowsHtml = () => '';
  if (!bothComplete) {
    const showNeedOnlineJoin = d.opponentMode === 'online' && !d.roomCode;
    const isWaitingOpponent = d.opponentMode === 'online' && d.roomCode && !canAct && myCount < rSize;
    const myFinishedWaiting = myCount >= rSize && !bothComplete;
    const activeSlotLabels = rSize === 8 ? SLOTS_8MAN : SLOTS_5V5;

    const landedFr = d.currentSpin?.tm ? franchises.find((f) => f.id === d.currentSpin.tm) : null;
    const wheelColor = landedFr ? franchiseColor(landedFr.id) : '#1D428A';
    const hasLanded = Boolean(d.currentSpin && !d.spinning && !d.decelerating);

    // Helper to build filtered candidate rows (reused on live IME-safe search without tearing down <input>)
    let activeRawPool = [];
    let activeTargetSlotIdx = 0;
    let activeTargetSlotName = 'PG';

    buildFilteredCandidates = () => {
      const q = (d.searchQuery || '').trim().toLowerCase();
      return activeRawPool.filter((c) => {
        if (d.posFilter !== 'all') {
          const chosenVer = d.spinRule === 'team_year'
            ? d.currentSpin.year
            : (d.selectedVerMap[c.player.id] ?? c.bestYear);
          const inst = resolvePlayerInstance({ id: c.player.id, ver: chosenVer }, byId, { officialBaseline: true });
          const fit = evaluateSlotPositionFit(inst || c.player, d.posFilter);
          if (fit.tier !== 'natural') return false;
        }
        if (q) {
          const en = (c.player.n || '').toLowerCase();
          const disp = playerDisplayName(c.player).toLowerCase();
          if (!en.includes(q) && !disp.includes(q)) return false;
        }
        return true;
      });
    };

    renderCandidateRowsHtml = (filteredList) => filteredList.slice(0, 40).map((c) => {
      const p = c.player;
      const tmPrimeKey = `team_prime:${d.currentSpin.tm}`;
      const chosenVer = d.spinRule === 'team_year'
        ? d.currentSpin.year
        : (d.selectedVerMap[p.id] ?? c.bestYear);
      const inst = resolvePlayerInstance({ id: p.id, ver: chosenVer, tm: d.currentSpin.tm }, byId, { officialBaseline: true });
      if (!inst) return '';
      const trial = myRoster.slice(0, 5);
      const isBenchTarget = activeTargetSlotIdx >= 5;
      if (!isBenchTarget) {
        trial[activeTargetSlotIdx] = { id: p.id, ver: chosenVer, tm: d.currentSpin.tm };
      }
      const prevEv = evaluateLineupFit5v5(trial, byId, d.ruleset);
      // 100% unified 3-tier position evaluation for starters (zero OOP penalty on Bench slots 6TH/7TH/8TH!)
      let posPillHtml = '';
      if (isBenchTarget) {
        posPillHtml = `<span class="pill pill-blue">${L(`BENCH ${activeTargetSlotName}`, `替补 ${activeTargetSlotName}`)}</span>`;
      } else {
        const posFitInfo = evaluateSlotPositionFit(inst, activeTargetSlotName);
        posPillHtml = posFitInfo.tier === 'hard_oop'
          ? `<span class="pill pill-red">${L(`HARD OOP @ ${activeTargetSlotName}`, `严重错位 ${activeTargetSlotName}`)}</span>`
          : posFitInfo.tier === 'flex'
            ? `<span class="pill pill-gold">${L(`FLEX @ ${activeTargetSlotName}`, `客串 ${activeTargetSlotName}`)}</span>`
            : '';
      }
      const twilightPill = d.spinRule === 'franchise' && c.isTwilightStint
        ? `<span class="pill pill-gold" title="${L('Late-career or low-impact stint with this franchise (PK < 48)', '在该队仅为暮年或低产出期（实战战力 < 48）')}">${L('TWILIGHT', '暮年')}</span>`
        : '';
      const seasonPosLbl = String(inst.pos || p.pos || '').toUpperCase();
      const careerPosLbl = String(p.pos || '').toUpperCase();
      const posDisplay = (inst.isSingleSeason && seasonPosLbl && seasonPosLbl !== careerPosLbl)
        ? `${seasonPosLbl} · ${L('Car', '生涯')} ${careerPosLbl}`
        : careerPosLbl;

      const spinEra = resolveEraIdentity(d.currentSpin.tm, d.spinRule === 'team_year' ? d.currentSpin.year : null);
      const verControl = d.spinRule === 'team_year'
        ? `<span class="pill num team-pill-inline">${renderTeamLogoHtml(d.currentSpin.tm, { year: d.currentSpin.year, size: 'xs' })}'${String(d.currentSpin.year).slice(-2)} ${esc(spinEra.code || d.currentSpin.tm)}</span>`
        : `<select class="lab-select draft-ver-sel" data-pid="${esc(p.id)}" style="height:28px;font-size:11.5px;padding:0 6px">
            ${c.matchedSeasons.length >= 2 ? `<option value="${esc(tmPrimeKey)}" ${chosenVer === tmPrimeKey ? 'selected' : ''}>${L(`${d.currentSpin.tm} Franchise Prime`, `${d.currentSpin.tm} 队史巅峰`)}</option>` : ''}
            ${c.matchedSeasons.map((s) => `<option value="${s[0]}" ${Number(chosenVer) === s[0] ? 'selected' : ''}>${s[0]}${s[0] === c.bestYear ? ' ★' : ''} (${s[6].toFixed(1)}p/${s[7].toFixed(1)}r/${s[8].toFixed(1)}a)</option>`).join('')}
          </select>`;

      const tier = getPlayerCardTier(inst.pkScore);
      return `
        <div class="draft-tc-card holo-card tier-${tier.id}" data-drag-pid="${esc(p.id)}" data-drag-ver="${esc(chosenVer)}">
          <div class="draft-tc-top">
            <div class="draft-tc-ovr-col">
              <span class="draft-tc-ovr num">${inst.pkScore.toFixed(0)}</span>
              <span class="draft-tc-pos">${esc(posDisplay)}</span>
            </div>
            <div class="draft-tc-top-right">
              <span class="rarity-ribbon">${esc(L(tier.shortEn, tier.shortZh))}</span>
              ${renderTeamLogoHtml(d.currentSpin.tm, { year: typeof chosenVer === 'number' ? chosenVer : (d.spinRule === 'team_year' ? d.currentSpin.year : null), size: 'xs' })}
            </div>
          </div>

          <div class="draft-tc-portrait">
            ${renderAvatarHtml(p, { size: 'md', ver: chosenVer, tm: d.currentSpin.tm, accent: tier.id === 'goat' || tier.id === 'allstar' ? 'gold' : 'blue' })}
            <span class="draft-tc-rank-chip num">#${p._rank}</span>
          </div>

          <div class="draft-tc-name" title="${esc(playerDisplayName(p))}">${esc(playerDisplayName(p))}</div>

          <div class="draft-tc-stats num">
            <span><strong>${inst.ppg.toFixed(1)}</strong>PPG</span>
            <span><strong>${inst.rpg.toFixed(1)}</strong>RPG</span>
            <span><strong>${inst.apg.toFixed(1)}</strong>APG</span>
          </div>

          <div class="draft-tc-pills">
            <span class="pill num" style="font-size:10px;background:${prevEv.grade.bg};color:${prevEv.grade.color};border:1px solid ${prevEv.grade.color}" title="${L('Projected Team Fit after drafting into this slot', '选入此位置后的球队预计适配度')}">
              → ${L('Fit', '适配')} ${prevEv.fitIndex.toFixed(0)} (${prevEv.grade.grade})
            </span>
            ${posPillHtml}
            ${twilightPill}
          </div>

          <div class="draft-tc-ver">${verControl}</div>

          <button type="button" class="lab-btn lab-btn-primary lab-btn-sm draft-tc-cta btn-pick-cand" data-pid="${esc(p.id)}" data-ver="${esc(chosenVer)}">
            ${L(`DRAFT → ${activeTargetSlotName}`, `签入 ${activeTargetSlotName}`)}
          </button>
        </div>`;
    }).join('') || `<div style="padding:20px;text-align:center;color:var(--muted);grid-column:1/-1">${L('No eligible players match your filter — clear search or switch position filter.', '没有符合条件的球员，请清空搜索或切换位置筛选。')}</div>`;

    // Build candidate pool when landed
    let candidatesHtml = '';
    if (hasLanded && mySide && myRoster && myCount < rSize) {
      const excluded = getAllExcludedIds(d);
      activeRawPool = d.spinRule === 'team_year' && d.currentSpin.year
        ? buildTeamYearCandidatePool(d.currentSpin.tm, d.currentSpin.year, franchises, players, excluded)
        : buildFranchiseCandidatePool(d.currentSpin.tm, franchises, players, excluded);

      const filtered = buildFilteredCandidates();
      activeTargetSlotIdx = d.selectedSlotIdx >= 0 && d.selectedSlotIdx < rSize && !myRoster[d.selectedSlotIdx] ? d.selectedSlotIdx : firstOpenSlot(myRoster);
      activeTargetSlotName = activeSlotLabels[activeTargetSlotIdx] || 'PG';

      const landedEra = d.spinRule === 'team_year' && d.currentSpin.year
        ? resolveEraIdentity(d.currentSpin.tm, d.currentSpin.year)
        : null;
      const landedTitle = landedEra && (landedEra.en || landedEra.zh)
        ? `${d.currentSpin.year} ${landedEra.code} · ${isZh() ? landedEra.zh : landedEra.en}`
        : (d.spinRule === 'team_year' ? `${d.currentSpin.year} ${franchiseLabel(landedFr)}` : franchiseLabel(landedFr));
      const landedLogoHtml = d.spinRule === 'team_year' && d.currentSpin.year
        ? renderTeamLogoHtml(d.currentSpin.tm, { year: d.currentSpin.year, size: 'md' })
        : renderFranchiseLineageLogosHtml(d.currentSpin.tm, { size: 'sm', max: 3 });

      candidatesHtml = `
        <div class="draft-candidates-panel" id="draft-candidates-panel">
          <div class="draft-cand-header">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              ${landedLogoHtml}
              <strong style="font-family:var(--font-display);font-size:22px;color:var(--ink)">
                ${d.spinRule === 'team_year'
                  ? L(`${landedTitle} Roster`, `${landedTitle} 当季阵容`)
                  : L(`${landedTitle} — Eligible Franchise Legends`, `${landedTitle} — 队史可选球星池`)}
              </strong>
              <span class="sheet-sub" id="draft-cand-count" style="white-space:nowrap;display:inline-block">${filtered.length} ${L('Available', '人可选')}</span>
            </div>
            <div class="draft-cand-filters">
              <input type="search" class="lab-input" id="draft-cand-search" style="width:170px;height:30px;font-size:12.5px" value="${esc(d.searchQuery)}" placeholder="${L('Search player…', '搜索球员姓名…')}" />
              <div class="draft-pos-pills">
                ${['all', ...SLOTS_5V5].map((pf) => `
                  <button type="button" class="draft-pos-pill ${d.posFilter === pf ? 'active' : ''}" data-posf="${pf}">${pf === 'all' ? L('All', '全部') : pf}</button>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="draft-target-slot-bar">
            <span class="kpi-k">${L('DRAFT INTO SLOT:', '选入位置槽位：')}</span>
            ${activeSlotLabels.map((sl, idx) => {
              const locked = Boolean(myRoster[idx]);
              const active = idx === activeTargetSlotIdx;
              const lockedName = locked ? playerShortName(byId.get(myRoster[idx].id)) : '';
              return `
                <button type="button" class="draft-slot-btn ${idx >= 5 ? 'is-bench-btn' : ''} ${active ? 'active' : ''} ${locked ? 'locked' : ''}" data-slotidx="${idx}" ${locked ? 'disabled' : ''}>
                  ${locked ? `🔒 ${sl}: ${esc(lockedName)}` : `${sl}`}
                </button>`;
            }).join('')}
            <span class="sheet-sub" style="margin-left:auto">${L('Tip: Click any 2 slots on your board anytime to rearrange Starters ⇄ Bench', '提示：选入后可随时点击战队任意两槽互换首发与替补 ⇄')}</span>
          </div>

          <div class="draft-cand-grid" id="draft-cand-list-mount">
            ${renderCandidateRowsHtml(filtered)}
          </div>
        </div>
      `;
    }

    const safeTurnName = esc(mySide === 'A' ? labelA : labelB);
    const turnBannerText = showNeedOnlineJoin
      ? L('Create a Live 2P Room or enter a friend\'s 4-char code above to begin!', '请在上方创建实时房间或输入好友的 4 位房间号开始对战！')
      : myFinishedWaiting
        ? L(`Your ${rSize}-man rotation is locked! Waiting for your opponent to complete their picks…`, `你的 ${rSize} 人轮换已全部锁定！等待对手完成剩余选秀…`)
        : isWaitingOpponent
          ? L(`Opponent's Turn — watch their picks sync live below…`, `对手回合 — 实时同步对方选秀进度中…`)
          : d.opponentMode === 'hotseat'
            ? L(`${safeTurnName}'s Turn — Pick #${myCount + 1}/${rSize}`, `轮到 ${safeTurnName} 抽签选人（第 ${myCount + 1}/${rSize} 顺位）`)
            : L(`Your Turn — Spin to Draft Slot #${myCount + 1}/${rSize}`, `你的回合 — 转动转盘选择第 ${myCount + 1}/${rSize} 位球员`);

    const curIdx = franchises.findIndex((f) => f.id === d.currentSpin?.tm);
    const frAt = (offset) => franchises.length ? franchises[(Math.max(0, curIdx) + offset + franchises.length) % franchises.length].id : '';
    const isSingleDrum = d.spinRule !== 'team_year';

    const formatAiLogEntry = (entry) => {
      if (!entry) return '';
      if (typeof entry === 'string') return entry;
      const spinStr = entry.year ? `${entry.year} ${entry.tm}` : entry.tm;
      const pName = playerShortName(entry.player || byId.get(entry.pid) || entry.name || '');
      const slot = SLOTS_8MAN[entry.slotIdx] || '';
      const rrTag = entry.rerolled ? L(' [Reroll]', ' [重抽]') : '';
      return L(
        `AI spun ${spinStr}${rrTag} → drafted ${pName} (${slot}, Fit ${entry.grade})`,
        `AI 抽中 ${spinStr}${rrTag} → 选走 ${pName}（${slot}，适配 ${entry.grade}）`
      );
    };

    const dotSideCls = canAct ? (mySide === 'B' ? 'is-live is-live-b' : 'is-live is-live-a') : '';
    const spinTierBadge = d.currentSpin?.tier
      ? `<span class="pill pill-gold num" style="font-size:10.5px">${d.fairMode === 'snake' ? L(`SNAKE R${(d.snakeRound || 0) + 1}/${rSize} · T${d.currentSpin.tier}`, `蛇形 R${(d.snakeRound || 0) + 1}/${rSize} · 第${d.currentSpin.tier}档`) : L(`TIER ${d.currentSpin.tier}/5`, `第 ${d.currentSpin.tier}/5 档`)}</span>`
      : '';

    const drumEra = d.currentSpin?.tm
      ? resolveEraIdentity(d.currentSpin.tm, d.spinRule === 'team_year' ? d.currentSpin.year : null)
      : null;
    const drumDisplayCode = drumEra?.code || d.currentSpin?.tm || 'NBA';
    const drumDisplayName = d.currentSpin?.tm
      ? ((isZh() ? drumEra?.zh : drumEra?.en) || franchiseShortName(d.currentSpin.tm, franchises))
      : L('30 NBA FRANCHISES', 'NBA 30 支球队池');
    const drumLogoUrl = d.currentSpin?.tm
      ? resolveTeamLogoUrl(d.currentSpin.tm, d.spinRule === 'team_year' ? d.currentSpin.year : null)
      : '';

    // Seamless infinite looping carousel of all 30 real NBA franchise logos gliding behind the Mystery Pack!
    const loopItemsHtml = franchises.map((f) => `
      <span class="pack-loop-chip" style="--chip-col:${franchiseColor(f.id)}">
        ${renderTeamLogoHtml(f.id, { size: 'xs' })}
        <span class="num">${esc(f.id)}</span>
      </span>
    `).join('');

    const isCharging = Boolean(d.spinning || d.decelerating);
    const packStageCls = isCharging ? 'is-charging' : hasLanded ? 'is-opened' : 'is-sealed';

    wheelStageHtml = `
      <div class="sheet sheet-ink draft-wheel-stage">
        <div class="draft-turn-bar">
          <span class="draft-turn-dot ${dotSideCls}"></span>
          <strong>${turnBannerText}</strong>
          ${spinTierBadge}
          ${d.aiLog.length && d.opponentMode === 'ai' ? `<span class="draft-ai-ticker">${esc(formatAiLogEntry(d.aiLog[d.aiLog.length - 1]))}</span>` : ''}
        </div>

        <div class="pack-pull-arena ${packStageCls}" id="draft-drum-bezel" style="--team-accent:${wheelColor}">
          <!-- Clean Light Editorial Looping Franchise Ribbon -->
          <div class="pack-loop-backdrop" aria-hidden="true">
            <div class="pack-loop-track">${loopItemsHtml}${loopItemsHtml}</div>
          </div>

          <div class="pack-pull-center">
            ${hasLanded ? `
              <!-- STATE 2: CLEAN WHITE NBA FRANCHISE UNLOCKED BADGE -->
              <div class="pack-opened-scene">
                <div class="pack-leapt-card holo-card" id="pack-leapt-card" style="--team-accent:${wheelColor}">
                  <div class="pack-leapt-top">
                    <span class="pack-leapt-badge">${d.spinRule === 'team_year' && d.currentSpin?.year ? `${d.currentSpin.year} ${L('SEASON', '赛季')}` : L('FRANCHISE PULL', '卡包抽出球队')}</span>
                    ${d.currentSpin?.tier ? `<span class="pack-leapt-tier num">T${d.currentSpin.tier}</span>` : ''}
                  </div>
                  <div class="pack-leapt-main-row">
                    ${drumLogoUrl ? `<img class="team-logo team-logo-xl" id="draft-wheel-logo" src="${esc(drumLogoUrl)}" alt="${esc(drumDisplayCode)}" decoding="async" />` : ''}
                    <div class="pack-leapt-info">
                      <div class="pack-leapt-code num" id="draft-wheel-code">${esc(drumDisplayCode)}</div>
                      <div class="pack-leapt-name" id="draft-wheel-name">${esc(drumDisplayName)}</div>
                    </div>
                  </div>
                </div>
              </div>
            ` : `
              <!-- STATE 1: CLEAN MINIMALIST WHITE-NBA PACK TRIGGER (CLICKS LAUNCH FULL-SCREEN NAKED-EYE 3D PACK!) -->
              <div class="pack-hero-pouch ${canAct && !isCharging ? 'is-interactive' : ''}" id="pack-hero-pouch" role="button" tabindex="${canAct && !isCharging ? '0' : '-1'}" aria-label="${esc(L('Launch Full-Screen 3D NBA Mystery Pack', '开启全屏裸眼 3D NBA 神秘卡包'))}">
                <div class="pack-mini-badge">
                  <div class="pack-mini-stripes" aria-hidden="true"></div>
                  <span class="pack-mini-q num" id="draft-wheel-code">NBA</span>
                  <span class="pack-mini-sub" id="draft-wheel-name">${d.spinRule === 'team_year' ? L('TEAM × YEAR 3D PACK', '球队 × 赛季 3D 卡包') : L('3D MYSTERY PACK', '裸眼 3D 神秘卡包')}</span>
                  <span class="pack-mini-pill">✂ ${L('OPEN 3D', '点击抽包')}</span>
                </div>
              </div>
            `}
          </div>

          <div class="pack-pull-actions">
            ${hasLanded ? `
              <div class="pack-pulled-cta-hint">
                <strong>${L(`${drumDisplayName} Unlocked`, `已抽出 ${drumDisplayName}`)}</strong>
                <span>${L('Click or drag any player card below onto your hardwood court ↓', '点击或直接拖拽下方球星卡放入你的木地板阵容 ↓')}</span>
              </div>
              <div class="pack-action-row">
                ${canAct && d.fairMode !== 'snake' ? `
                  <button type="button" class="lab-btn" id="btn-wheel-reroll" ${myRerolls <= 0 ? 'disabled' : ''}>
                    ↻ ${L(`Rip New 3D Pack (${myRerolls} left)`, `重抽一包（剩 ${myRerolls} 次）`)}
                  </button>
                ` : ''}
              </div>
            ` : `
              <button type="button" class="lab-btn lab-btn-primary draft-spin-cta pack-rip-main-btn" id="btn-wheel-spin" ${(!canAct || isCharging) ? 'disabled' : ''}>
                ✨ ${isCharging ? L('Opening 3D Pack…', '正在开启 3D 卡包…') : L('PULL 3D MYSTERY PACK', '抽出 3D 神秘卡包')}
              </button>
              <span class="pack-kbd-hint">${L('Rip Pack → 3D Poker Riffle Shuffle → Pull Any Card & Flip!', '撕开卡包 → 3D 扑克洗牌展扇 → 拔出一张翻开！')}</span>
            `}
          </div>
        </div>

        ${candidatesHtml}
      </div>
    `;
  }

  // --- 3. Post-Draft 5v5 PK Battle Verdict Stage (modular renderer for non-destructive slider drag!) ---
  const buildVerdictHtml = (curMatchup) => {
    if (!bothComplete || !curMatchup) return '';
    const curFitPct = Math.round(d.fitWeight * 100);
    const curTalPct = 100 - curFitPct;
    const pctA = (curMatchup.seriesProbA * 100).toFixed(1);
    const pctB = (curMatchup.seriesProbB * 100).toFixed(1);
    const favSide = curMatchup.seriesProbA >= 0.5 ? 'A' : 'B';
    const safeFavName = esc(favSide === 'A' ? labelA : labelB);
    const rawWinner = evalA.rawTalent >= evalB.rawTalent ? 'A' : 'B';
    const fitUpset = rawWinner !== favSide;
    const sr = d.seriesResult;
    const winScoreText = sr ? (sr.winner === 'A' ? `${sr.wA}–${sr.wB}` : `${sr.wB}–${sr.wA}`) : '';

    return `
      <div class="sheet sheet-gold draft-verdict-stage" id="draft-verdict-stage">
        <div class="sheet-head">
          <div>
            <div class="ed-kicker" style="margin-bottom:2px">${rSize === 8 ? L('8-MAN DRAFT PK VERDICT · 7-AXIS FIT ENGINE', '8 人轮换选秀 PK 裁决 · 七维适配度引擎') : L('5V5 DRAFT PK VERDICT · 7-AXIS FIT ENGINE', '5v5 选秀实战 PK 裁决 · 七维适配度引擎')}</div>
            <h3 style="font-size:28px">
              ${L(`${safeFavName} Favored (${favSide === 'A' ? pctA : pctB}% Series Odds)`, `${safeFavName} 占优（七战四胜胜率 ${favSide === 'A' ? pctA : pctB}%）`)}
              ${fitUpset ? `<span class="pill pill-gold" style="margin-left:8px;vertical-align:middle">⚡ ${L('FIT UPSET!', '适配度以下克上！')}</span>` : ''}
            </h3>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="lab-btn lab-btn-primary" id="btn-share-pk-poster">${L('Share PK Poster', '生成 PK 海报')}</button>
            <button type="button" class="lab-btn" id="btn-sim-pk-series" title="${L('Instant mathematical Bo7 preview (use Head Coach Broadcast Studio below for real possession-by-possession games!)', '秒速推演七场概览（如需真实逐回合直播与主帅临场指挥请使用下方演播室）')}">
              ⚡ ${sr ? L('Re-Run Quick Bo7', '重跑秒速推演') : L('Quick Bo7 Preview', '秒速七场推演')}
            </button>
            <button type="button" class="lab-btn" id="btn-copy-chal-link">${L('Copy WeChat Challenge Link', '复制微信挑战链接')}</button>
            <button type="button" class="lab-btn" id="btn-verdict-how">? ${L('Why This Score?', '评分规则')}</button>
            <button type="button" class="lab-btn" id="btn-pk-rematch">${L('Rematch', '再来一局')}</button>
          </div>
        </div>

        <div class="pk-odds-ribbon">
          <div class="pk-odds-labels">
            <span style="color:var(--blue)"><strong>${esc(labelA)}</strong> · ${L('Power', '总战力')} <span class="num">${curMatchup.totalPowerA.toFixed(1)}</span> · <strong class="num" style="font-size:20px">${pctA}%</strong></span>
            <span style="color:var(--red)"><strong class="num" style="font-size:20px">${pctB}%</strong> · ${L('Power', '总战力')} <span class="num">${curMatchup.totalPowerB.toFixed(1)}</span> · <strong>${esc(labelB)}</strong></span>
          </div>
          <div class="pk-odds-bar">
            <div class="pk-odds-fill-a" style="width:${pctA}%"></div>
            <div class="pk-odds-fill-b" style="width:${pctB}%"></div>
          </div>
        </div>

        <div class="grid-2" style="margin-top:14px">
          <div class="pk-breakdown-box">
            <div class="kpi-k" style="margin-bottom:8px">${L('TALENT VS. 7-AXIS FIT DECOMPOSITION', '个人实力 vs 七维适配度拆解')}</div>
            <table class="ed-table">
              <thead>
                <tr>
                  <th>${L('Dimension', '评估维度')}</th>
                  <th class="r" style="color:var(--blue)">${esc(labelA)}</th>
                  <th class="r" style="color:var(--red)">${esc(labelB)}</th>
                </tr>
              </thead>
              <tbody>
                <tr><td>${L(`Raw Individual Talent (${curTalPct}%)`, `球星个人硬实力 (${curTalPct}%)`)}</td><td class="r num"><strong>${evalA.rawTalent.toFixed(1)}</strong></td><td class="r num"><strong>${evalB.rawTalent.toFixed(1)}</strong></td></tr>
                <tr><td>${L(`7-Axis Lineup Fit (${curFitPct}%)`, `七维阵容适配度 (${curFitPct}%)`)}</td><td class="r num" style="color:${evalA.grade.color}"><strong>${evalA.fitIndex.toFixed(1)} (${evalA.grade.grade})</strong></td><td class="r num" style="color:${evalB.grade.color}"><strong>${evalB.fitIndex.toFixed(1)} (${evalB.grade.grade})</strong></td></tr>
                <tr style="color:var(--muted);font-size:12px"><td style="padding-left:18px">↳ ${L('Real Teammate Bonus (incl. in Fit)', '现实同队默契（已计入适配度）')}</td><td class="r num">+${evalA.teammateBonus.toFixed(1)}</td><td class="r num">+${evalB.teammateBonus.toFixed(1)}</td></tr>
                <tr><td>${L('Playoff Elevation (2.8× PO_Elev, ±1.5 cap)', '季后赛跃升修正 (2.8× 残差, ±1.5 封顶)')}</td><td class="r num" style="color:${curMatchup.poElevContribA > 0 ? 'var(--green)' : curMatchup.poElevContribA < 0 ? 'var(--red)' : 'var(--muted)'}">${curMatchup.poElevContribA >= 0 ? '+' : ''}${curMatchup.poElevContribA.toFixed(1)}</td><td class="r num" style="color:${curMatchup.poElevContribB > 0 ? 'var(--green)' : curMatchup.poElevContribB < 0 ? 'var(--red)' : 'var(--muted)'}">${curMatchup.poElevContribB >= 0 ? '+' : ''}${curMatchup.poElevContribB.toFixed(1)}</td></tr>
                <tr><td>${L(`Axis 7 Tactical Counter (×${curMatchup.counterScale})`, `第七维对手克制修正 (×${curMatchup.counterScale})`)}</td>${(() => {
                  const isOffsetTie = curMatchup.counterEdgeA === 0 && curMatchup.counterEdgeB === 0 && (curMatchup.counterPosA > 0 || curMatchup.counterPosB > 0);
                  if (isOffsetTie) {
                    const tieTxt = L(`0.0 (Tie: +${curMatchup.counterPosA.toFixed(1)} vs +${curMatchup.counterPosB.toFixed(1)})`, `0.0（抵消 +${curMatchup.counterPosA.toFixed(1)} vs +${curMatchup.counterPosB.toFixed(1)}）`);
                    return `<td class="r num" colspan="2" style="color:var(--muted);font-size:11.5px">${tieTxt}</td>`;
                  }
                  return `
                    <td class="r num" style="color:${curMatchup.counterEdgeA > 0 ? 'var(--green)' : 'var(--muted)'}">${curMatchup.counterEdgeA > 0 ? `+${curMatchup.counterEdgeA.toFixed(1)}` : '0.0'}</td>
                    <td class="r num" style="color:${curMatchup.counterEdgeB > 0 ? 'var(--green)' : 'var(--muted)'}">${curMatchup.counterEdgeB > 0 ? `+${curMatchup.counterEdgeB.toFixed(1)}` : '0.0'}</td>`;
                })()}</tr>
                ${curMatchup.hasBench && benchEvA && benchEvB ? `
                  <tr>
                    <td>${L(`8-Man Bench Depth (${benchEvA.benchScore} vs ${benchEvB.benchScore})`, `八人板凳深度修正 (${benchEvA.benchScore} vs ${benchEvB.benchScore})`)}</td>
                    <td class="r num" style="color:${curMatchup.benchContribA >= 0 ? 'var(--green)' : 'var(--red)'}">${curMatchup.benchContribA >= 0 ? '+' : ''}${curMatchup.benchContribA.toFixed(1)}</td>
                    <td class="r num" style="color:${curMatchup.benchContribB >= 0 ? 'var(--green)' : 'var(--red)'}">${curMatchup.benchContribB >= 0 ? '+' : ''}${curMatchup.benchContribB.toFixed(1)}</td>
                  </tr>
                ` : ''}
                <tr style="border-top:1.5px solid var(--border-strong);background:var(--surface)"><td><strong>${L('Total Match Power', '终局综合总战力')}</strong></td><td class="r num" style="color:var(--blue);font-size:15px"><strong>${curMatchup.totalPowerA.toFixed(1)}</strong></td><td class="r num" style="color:var(--red);font-size:15px"><strong>${curMatchup.totalPowerB.toFixed(1)}</strong></td></tr>
              </tbody>
            </table>
          </div>

          <div class="pk-breakdown-box">
            <div class="kpi-k" style="margin-bottom:8px">${L('AXIS 7 · HEAD-TO-HEAD TACTICAL COUNTER MATRIX', '第七维 · 对手针对性战术克制分析')}</div>
            ${curMatchup.counters.length ? `
              <div class="pk-counters-list">
                ${curMatchup.counters.map((c) => `
                  <div class="pk-counter-item ${c.side === 'A' ? 'is-a' : 'is-b'}">
                    <span class="pill ${c.side === 'A' ? 'pill-blue' : 'pill-red'}">${c.side === 'A' ? esc(labelA) : esc(labelB)} +${Math.abs(c.val).toFixed(1)}</span>
                    <span>${esc(c.text)}</span>
                  </div>
                `).join('')}
              </div>
            ` : `<div style="padding:18px 8px;color:var(--muted);font-size:13px">${L('Evenly matched tactical archetypes — neither roster has an exploitable weak-link or extreme scheme mismatch.', '双方战术体系势均力敌 — 均无明显可被针对的防守漏洞或极端阵型克制。')}</div>`}
          </div>
        </div>

        ${sr ? `
          <div class="pk-series-result" id="pk-series-result">
            <div class="pk-series-banner ${sr.winner === 'A' ? 'is-a' : 'is-b'}">
              <div>
                <div class="kpi-k" style="color:rgba(255,255,255,0.75)">${L('BEST-OF-7 PK SERIES FINAL', '七场四胜 PK 决战结果')}</div>
                <strong style="font-family:var(--font-display);font-size:34px;letter-spacing:0.02em">
                  🏆 ${esc(sr.winner === 'A' ? labelA : labelB)} ${L('WINS', '夺冠')} ${winScoreText}
                </strong>
              </div>
              <div style="display:flex;align-items:center;gap:10px;text-align:right">
                <div>
                  <div class="kpi-k" style="color:#FCD34D">${L('SERIES MVP', '系列赛 MVP')}</div>
                  <strong style="font-size:18px">${esc(playerDisplayName(sr.mvp.player))}</strong>
                  <div class="num" style="font-size:12.5px;opacity:0.9">${sr.mvp.ppg}p / ${sr.mvp.rpg}r / ${sr.mvp.apg}a</div>
                </div>
                ${(() => {
                  const winR = sr.winner === 'A' ? d.rosterA : d.rosterB;
                  const mvpSlot = (winR || []).find((x) => x && x.id === sr.mvp.player.id);
                  return renderAvatarHtml(sr.mvp.player, { size: 'md', ver: mvpSlot?.ver ?? sr.mvp.ver, tm: mvpSlot?.tm || null, accent: 'gold', priority: true });
                })()}
              </div>
            </div>
            <div class="table-scroll" style="margin-top:10px">
              <table class="ed-table">
                <thead>
                  <tr>
                    <th>${L('Game', '场次')}</th>
                    <th class="r"><span class="hide-mb">${esc(labelA)}</span><span class="show-mb-inline" style="color:var(--blue)">${L('Blue', '蓝队')}</span></th>
                    <th class="r"><span class="hide-mb">${esc(labelB)}</span><span class="show-mb-inline" style="color:var(--red)">${L('Red', '红队')}</span></th>
                    <th class="c">${L('Series', '总比分')}</th>
                    <th>${L('Game Star', '单场之星')}</th>
                  </tr>
                </thead>
                <tbody>
                  ${sr.games.map((g) => `
                    <tr>
                      <td class="num"><strong>G${g.game}</strong></td>
                      <td class="r num" style="font-weight:${g.winner === 'A' ? '800' : '500'};color:${g.winner === 'A' ? 'var(--blue)' : 'var(--muted)'}">${g.scoreA}</td>
                      <td class="r num" style="font-weight:${g.winner === 'B' ? '800' : '500'};color:${g.winner === 'B' ? 'var(--red)' : 'var(--muted)'}">${g.scoreB}</td>
                      <td class="c num"><span class="pill">${g.series}</span></td>
                      <td class="num draft-game-star-cell" style="font-size:12.5px">
                        <strong class="hide-mb">${esc(playerDisplayName(g.mvp.name))}</strong>
                        <strong class="show-mb-inline">${esc(playerShortName(g.mvp.name))}</strong>
                        <span class="hide-mb"> (${g.mvp.pts}p/${g.mvp.reb}r/${g.mvp.ast}a)</span>
                        <span class="show-mb-inline"> (${g.mvp.pts}/${g.mvp.reb}/${g.mvp.ast})</span>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  };

  let liveMatchup = matchup;

  // --- Assemble Full Arena HTML ---
  container.innerHTML = `
    ${controlsHtml}
    ${howPanelHtml}
    <div id="draft-verdict-mount">${buildVerdictHtml(liveMatchup)}</div>
    <div id="draft-broadcast-mount"></div>
    ${wheelStageHtml}
    <div class="draft-boards-grid">
      ${renderTeamBoard('A', labelA, d.rosterA, evalA, {
        isMySide: mySide === 'A',
        isTurn: !bothComplete && mySide === 'A' && canAct,
        isLockedByChallenge: Boolean(d.challengeInfo),
        canSwap: (d.opponentMode === 'hotseat') || (d.opponentMode === 'ai' && !d.challengeInfo) || (d.opponentMode === 'online' && d.roomSide === 'A'),
        swapSource: d.swapSource,
        spinMeta: d.opponentMode === 'online' ? d.roomData?.sideA?.spin : (mySide === 'A' ? d.currentSpin : null),
        franchises,
        byId,
        benchEv: benchEvA,
      })}
      ${renderTeamBoard('B', labelB, d.rosterB, evalB, {
        isMySide: mySide === 'B',
        isTurn: !bothComplete && mySide === 'B' && canAct,
        isLockedByChallenge: false,
        canSwap: (d.opponentMode === 'hotseat') || (d.opponentMode === 'ai' && Boolean(d.challengeInfo)) || (d.opponentMode === 'online' && d.roomSide === 'B'),
        swapSource: d.swapSource,
        spinMeta: d.opponentMode === 'online' ? d.roomData?.sideB?.spin : (mySide === 'B' ? d.currentSpin : null),
        franchises,
        byId,
        benchEv: benchEvB,
      })}
    </div>
  `;

  // Convert a completed Live Coach Broadcast Series into the Share Card's seriesResult shape (single source of truth!)
  const resolveUnifiedSeriesForPoster = () => {
    const cs = d.coachSeries;
    if (cs && cs.seriesWinner && cs.seriesMvp) {
      return {
        winner: cs.seriesWinner,
        wA: cs.winsA,
        wB: cs.winsB,
        games: cs.games.map((gm) => ({
          game: gm.gameNumber,
          winner: gm.winner,
          scoreA: gm.scoreA,
          scoreB: gm.scoreB,
          series: '',
          mvp: { name: gm.mvp.nameEn, pts: gm.mvp.pts, reb: gm.mvp.reb, ast: gm.mvp.ast },
        })),
        mvp: {
          player: cs.seriesMvp.player,
          ver: cs.seriesMvp.ver,
          ppg: cs.seriesMvp.ppg,
          rpg: cs.seriesMvp.rpg,
          apg: cs.seriesMvp.apg,
        },
      };
    }
    return d.seriesResult;
  };

  const triggerDraftPosterShare = () => {
    if (!bothComplete || !liveMatchup) return;
    cb.shareDraftPkPoster({
      labelA,
      labelB,
      rosterA: d.rosterA,
      rosterB: d.rosterB,
      evalA,
      evalB,
      matchup: liveMatchup,
      seriesResult: resolveUnifiedSeriesForPoster(),
      spinRule: d.spinRule,
      fitWeight: d.fitWeight,
    });
  };

  // Mount Live Play-by-Play & Head Coach Series Studio once both teams finish drafting!
  const mountBroadcastStudio = () => {
    const bMount = container.querySelector('#draft-broadcast-mount');
    if (!bMount) return;
    if (!bothComplete || !d.coachSeries) {
      bMount.innerHTML = '';
      stopBroadcastPlayback();
      return;
    }
    const uSide = d.opponentMode === 'hotseat'
      ? 'both'
      : d.challengeInfo
        ? 'B'
        : d.opponentMode === 'online'
          ? (d.roomSide === 'B' ? 'B' : 'A')
          : 'A';
    renderCoachBroadcastStudio(bMount, {
      series: d.coachSeries,
      rosterA: d.rosterA,
      rosterB: d.rosterB,
      labelA,
      labelB,
      byId,
      ruleset: d.ruleset,
      fitWeight: d.fitWeight,
      seed: d.seed,
      userSide: uSide,
      preGameProbA: liveMatchup?.pGameA ?? null,
      is5v5Quick: rSize === 5,
    }, {
      showToast: cb.showToast,
      onSeriesUpdated: () => {
        // Clear any separate quick-sim preview once a real Head Coach Series game finishes so zero dual-champion conflict!
        if (d.seriesResult) {
          d.seriesResult = null;
          const vMount = document.getElementById('draft-verdict-mount');
          if (vMount && liveMatchup) {
            vMount.innerHTML = buildVerdictHtml(liveMatchup);
            wireVerdictActions();
          }
        }
      },
      onShareSeriesPoster: () => triggerDraftPosterShare(),
    });
  };
  mountBroadcastStudio();

  /* ===================================================
     INTERACTIVE EVENT WIRING
     =================================================== */
  const spinKey = (sp) => (sp ? (d.spinRule === 'team_year' ? `${sp.tm}_${sp.year}` : sp.tm) : '');

  const makeSpinRng = (side, pickIdx, rerollCount) => {
    if (d.challengeInfo) {
      const salt = ((side === 'B' ? 0x5bd1e995 : 0x1b873593) ^ (pickIdx * 7919) ^ (rerollCount * 3571)) >>> 0;
      return seededRng((d.seed ^ salt) >>> 0);
    }
    return Math.random;
  };

  const ensureSchedules = () => {
    if (d.fairMode === 'tiered') {
      if (!Array.isArray(d.tierScheduleA) || d.tierScheduleA.length !== rSize) {
        d.tierScheduleA = createTierSchedule(d.seed, rSize);
      }
      if (!Array.isArray(d.tierScheduleB) || d.tierScheduleB.length !== rSize) {
        d.tierScheduleB = createTierSchedule((d.seed ^ 0x9e3779b9) >>> 0, rSize);
      }
    } else if (d.fairMode === 'snake') {
      if (!Array.isArray(d.snakeSpins) || d.snakeSpins.length !== rSize) {
        d.snakeSpins = createSharedSnakeSchedule(d.spinRule, franchises, players, d.seed, rSize);
      }
    }
  };

  const getPoolForSpin = (sp, exclIds) => (
    d.spinRule === 'team_year' && sp?.year
      ? buildTeamYearCandidatePool(sp.tm, sp.year, franchises, players, exclIds)
      : buildFranchiseCandidatePool(sp.tm, franchises, players, exclIds)
  );

  const pickNextSpinForSide = (side, extraExcludeKey = '') => {
    const usedList = side === 'B' ? (d.usedSpinsB || []) : (d.usedSpinsA || []);
    const excludeKeys = new Set(usedList);
    if (d.lastRerolledKey) excludeKeys.add(d.lastRerolledKey);
    if (extraExcludeKey) excludeKeys.add(extraExcludeKey);

    const sideRoster = getRosterForSide(d, side);
    const pickIdx = Math.min(rSize - 1, sideRoster.filter(Boolean).length);
    const rrCnt = side === 'B' ? (d.rerollUsedB || 0) : (d.rerollUsedA || 0);
    const rng = makeSpinRng(side, pickIdx, rrCnt);

    if (d.fairMode === 'snake') {
      ensureSchedules();
      const roundIdx = Math.min(rSize - 1, d.snakeRound || 0);
      const shared = d.snakeSpins[roundIdx];
      return { tm: shared.tm, year: shared.year || null, tier: shared.tier || null };
    }
    if (d.fairMode === 'tiered') {
      ensureSchedules();
      const sched = side === 'B' ? d.tierScheduleB : d.tierScheduleA;
      const tierIdx = sched[pickIdx] ?? 2;
      return pickTieredSpin(d.spinRule, tierIdx, franchises, players, rng, excludeKeys);
    }
    if (d.spinRule === 'team_year') {
      return { ...pickValidTeamYearSpin(franchises, players, rng, excludeKeys), tier: null };
    }
    const availFr = franchises.filter((f) => !excludeKeys.has(f.id));
    const srcFr = availFr.length ? availFr : franchises;
    const fr = srcFr[Math.floor(rng() * srcFr.length)];
    return { tm: fr.id, year: null, tier: null };
  };

  const resetLocalDraft = (keepMode = true, overrides = {}) => {
    stopSpinAnimation();
    stopBroadcastPlayback();
    const prevOp = d.opponentMode;
    const prevRule = d.spinRule;
    const prevSize = rSize;
    const prevFair = d.fairMode;
    const prevFw = d.fitWeight;
    const prevRs = d.ruleset;
    const prevNameA = d.nameA;
    const prevNameB = d.nameB;
    const nextSize = overrides.rosterSize !== undefined ? overrides.rosterSize : (keepMode ? prevSize : 8);
    Object.assign(d, createInitialDraftState(nextSize));
    if (keepMode) {
      d.opponentMode = prevOp;
      d.spinRule = prevRule;
      d.fairMode = prevFair;
      d.fitWeight = prevFw;
      d.ruleset = prevRs;
      d.nameA = prevNameA;
      d.nameB = prevNameB;
    }
    Object.assign(d, overrides);
    if ((d.opponentMode === 'online' || d.challengeInfo) && d.fairMode === 'snake') {
      d.fairMode = 'tiered';
    }
    const defRr = defaultRerollsForRule(d.spinRule, d.rosterSize);
    d.rerollsA = defRr;
    d.rerollsB = defRr;
    cb.rerender();
  };

  // Mode switchers
  container.querySelectorAll('[data-opmode]').forEach((b) =>
    b.addEventListener('click', () => {
      const nextMode = b.dataset.opmode;
      if (nextMode === d.opponentMode) return;
      stopDraftTimers();
      d.opponentMode = nextMode;
      d.currentSpin = null;
      d.selectedSlotIdx = null;
      d.swapSource = null;
      d.spinning = false;
      d.decelerating = false;
      d.seriesResult = null;
      d.coachSeries = null;
      if (nextMode === 'online' && d.fairMode === 'snake') {
        d.fairMode = 'tiered';
      }
      if (nextMode !== 'online') {
        d.roomCode = '';
        d.roomSide = '';
        d.roomToken = '';
        d.roomData = null;
        if (!d.challengeInfo) {
          const defRr = defaultRerollsForRule(d.spinRule, rSize);
          d.rosterA = Array.from({ length: rSize }, () => null);
          d.rosterB = Array.from({ length: rSize }, () => null);
          d.rerollsA = defRr;
          d.rerollsB = defRr;
          d.rerollUsedA = 0;
          d.rerollUsedB = 0;
          d.usedSpinsA = [];
          d.usedSpinsB = [];
          d.lastRerolledKey = '';
          d.tierScheduleA = null;
          d.tierScheduleB = null;
          d.snakeSpins = null;
          d.snakeRound = 0;
          d.snakeRoundDoneFirst = false;
          d.activeSide = 'A';
          d.aiLog = [];
        }
      }
      cb.rerender();
    })
  );

  container.querySelectorAll('[data-rostersize]').forEach((b) =>
    b.addEventListener('click', () => {
      const nextSz = Number(b.dataset.rostersize) === 5 ? 5 : 8;
      if (b.disabled || nextSz === rSize) return;
      const hadProgress = d.rosterA.some(Boolean) || d.rosterB.some(Boolean) || Boolean(d.currentSpin);
      resetLocalDraft(true, { rosterSize: nextSz });
      if (hadProgress) {
        cb.showToast?.(L(
          nextSz === 8 ? 'Switched to 8-Man Full Rotation (5 Starters + 3 Bench)!' : 'Switched to 5v5 Quick Draft!',
          nextSz === 8 ? '已切换为 8 人完整轮换（5 首发 + 3 替补）！' : '已切换为 5v5 极速模式！'
        ));
      }
    })
  );

  container.querySelectorAll('[data-spinrule]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.disabled || b.dataset.spinrule === d.spinRule) return;
      const nextRule = b.dataset.spinrule;
      const hadProgress = d.rosterA.some(Boolean) || d.rosterB.some(Boolean) || Boolean(d.currentSpin);
      resetLocalDraft(true, { spinRule: nextRule });
      if (hadProgress) {
        cb.showToast?.(L('Switched wheel rule — started a fresh draft!', '已切换抽签规则，开启新一局选秀！'));
      }
    })
  );

  container.querySelectorAll('[data-fairmode]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.disabled || b.dataset.fairmode === d.fairMode) return;
      const nextFair = b.dataset.fairmode;
      const hadProgress = d.rosterA.some(Boolean) || d.rosterB.some(Boolean) || Boolean(d.currentSpin);
      resetLocalDraft(true, { fairMode: nextFair });
      if (hadProgress) {
        cb.showToast?.(L('Switched spin parity mode — started a fresh draft!', '已切换公平抽签机制，开启新一局选秀！'));
      }
    })
  );

  // Pre-Lock & Between-Game Starter <-> Bench Slot Swapping!
  const handleSlotSwap = async (side, idx) => {
    const targetRoster = getRosterForSide(d, side);
    if (!targetRoster) return;
    if (!d.swapSource || d.swapSource.side !== side) {
      if (!targetRoster[idx]) return;
      d.swapSource = { side, idx };
      cb.rerender();
      return;
    }
    if (d.swapSource.idx === idx) {
      d.swapSource = null;
      cb.rerender();
      return;
    }
    const srcIdx = d.swapSource.idx;
    const prevRoster = targetRoster.slice();
    const nextRoster = targetRoster.slice();
    const tmp = nextRoster[srcIdx];
    nextRoster[srcIdx] = nextRoster[idx];
    nextRoster[idx] = tmp;
    setRosterForSide(d, side, nextRoster);
    d.swapSource = null;
    d.seriesResult = null;
    d.seriesRunIdx = 0;
    if (d.selectedSlotIdx === srcIdx || d.selectedSlotIdx === idx) {
      d.selectedSlotIdx = firstOpenSlot(nextRoster);
    }
    if (d.opponentMode === 'online' && d.roomCode && d.roomToken && side === d.roomSide) {
      if (d.pickSubmitting) return;
      d.pickSubmitting = true;
      let res;
      try {
        res = await pushAtomicSwapToRoom(state, cb, srcIdx, idx);
      } finally {
        d.pickSubmitting = false;
      }
      if (!res.ok && !res.conflict) {
        setRosterForSide(d, side, prevRoster);
        cb.showToast?.(L('Network error syncing slot swap — please retry.', '同步换位网络异常，请重试。'));
        cb.rerender();
        return;
      }
      if (res.conflict) return;
    }
    cb.showToast?.(L(`Rearranged ${SLOTS_8MAN[srcIdx]} ⇄ ${SLOTS_8MAN[idx]}!`, `已互换 ${SLOTS_8MAN[srcIdx]} ⇄ ${SLOTS_8MAN[idx]} 槽位！`));
    playSfx('swap');
    cb.rerender();
  };

  container.querySelectorAll('[data-swap-side][data-swap-idx]').forEach((row) => {
    row.addEventListener('click', () => handleSlotSwap(row.dataset.swapSide, Number(row.dataset.swapIdx)));
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleSlotSwap(row.dataset.swapSide, Number(row.dataset.swapIdx));
      }
    });
  });

  document.getElementById('draft-ruleset-sel')?.addEventListener('change', (e) => {
    d.ruleset = e.target.value;
    if (d.opponentMode === 'online' && d.roomCode && d.roomToken) {
      sendRoomAction(d, { action: 'update_meta', code: d.roomCode, token: d.roomToken, ruleset: d.ruleset }).catch(() => {});
    }
    cb.rerender();
  });

  // Non-destructive slider drag: patch targeted readouts & verdict mount IN-PLACE so pointer capture & `change` never drop!
  const wireVerdictActions = () => {
    document.getElementById('btn-verdict-how')?.addEventListener('click', () => {
      d.showHowItWorks = true;
      cb.rerender();
      setTimeout(() => document.getElementById('draft-how-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
    });
    document.getElementById('btn-sim-pk-series')?.addEventListener('click', () => {
      if (!bothComplete || !liveMatchup) return;
      d.seriesRunIdx = (d.seriesRunIdx || 0) + 1;
      const useSeed = (d.opponentMode === 'online' || d.challengeInfo)
        ? (d.seed + (d.seriesRunIdx - 1) * 17)
        : Math.floor(Math.random() * 1e9);
      if (d.opponentMode !== 'online' && !d.challengeInfo) d.seed = useSeed;
      d.seriesResult = simulateDraftPkSeries(evalA, evalB, liveMatchup, useSeed);
      const mount = document.getElementById('draft-verdict-mount');
      if (mount) {
        mount.innerHTML = buildVerdictHtml(liveMatchup);
        wireVerdictActions();
        setTimeout(() => document.getElementById('pk-series-result')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30);
      } else {
        cb.rerender();
      }
    });
    document.getElementById('btn-share-pk-poster')?.addEventListener('click', () => {
      triggerDraftPosterShare();
    });
    document.getElementById('btn-copy-chal-link')?.addEventListener('click', async () => {
      const chal = encodeChallengePayload(d);
      const url = cb.buildDraftUrl
        ? cb.buildDraftUrl({ chal })
        : `${window.location.origin}${window.location.pathname}#v=draft&chal=${chal}`;
      try {
        await navigator.clipboard.writeText(url);
        cb.showToast?.(rSize === 8
          ? L('Copied Async WeChat Challenge Link! Send to a friend to battle your 8-man squad.', '已复制微信挑战链接！发给好友即可直接挑战你的八人轮换阵容。')
          : L('Copied Async WeChat Challenge Link! Send to a friend to battle your 5-man squad.', '已复制微信挑战链接！发给好友即可直接挑战你的五人阵容。'));
      } catch {
        cb.showToast?.(url);
      }
    });
    document.getElementById('btn-pk-rematch')?.addEventListener('click', async () => {
      if (d.opponentMode === 'online' && d.roomCode && d.roomToken) {
        const rm = await sendRoomAction(d, { action: 'rematch', code: d.roomCode, token: d.roomToken });
        if (!rm.ok) {
          cb.showToast?.(rm.data?.error || L('Rematch available once both teams finish drafting.', '双方选满五人后即可开启新一局重赛。'));
          return;
        }
        if (rm.data?.room) applyRoomSnapshotToDraft(d, rm.data.room);
        d.currentSpin = null;
        d.seriesResult = null;
        d.seriesRunIdx = 0;
        d.coachSeries = null;
        d.swapSource = null;
        d.usedSpinsA = [];
        d.usedSpinsB = [];
        d.tierScheduleA = null;
        d.tierScheduleB = null;
        cb.rerender();
      } else {
        resetLocalDraft(true);
      }
    });
  };
  wireVerdictActions();

  document.getElementById('draft-fit-slider')?.addEventListener('input', (e) => {
    const curFitPct = Number(e.target.value);
    const curTalPct = 100 - curFitPct;
    d.fitWeight = curFitPct / 100;
    const ro = document.getElementById('draft-fit-weight-readout');
    if (ro) ro.textContent = L(`${curTalPct}% Talent · ${curFitPct}% Fit`, `${curTalPct}% 个人硬实力 · ${curFitPct}% 阵容适配度`);
    const mbChip = document.getElementById('draft-mb-fit-chip');
    if (mbChip) mbChip.textContent = `${curFitPct}% ${L('Fit', '适配')}`;
    const liveFormula = document.getElementById('draft-how-formula-live');
    if (liveFormula) {
      liveFormula.innerHTML = `Power = <strong>${curTalPct}%</strong> × RawTalent + <strong>${curFitPct}%</strong> × FitIndex + clamp(2.8 × PO_Elev, ±1.5) + CounterEdge`;
    }
    if (bothComplete) {
      liveMatchup = evaluateDraftMatchup(evalA, evalB, { fitWeight: d.fitWeight, ruleset: d.ruleset, benchEvA, benchEvB });
      const mount = document.getElementById('draft-verdict-mount');
      if (mount) {
        mount.innerHTML = buildVerdictHtml(liveMatchup);
        wireVerdictActions();
      }
    }
  });

  document.getElementById('draft-fit-slider')?.addEventListener('change', () => {
    if (d.opponentMode === 'online' && d.roomCode && d.roomToken) {
      sendRoomAction(d, { action: 'update_meta', code: d.roomCode, token: d.roomToken, fitWeight: d.fitWeight }).catch(() => {});
    }
  });

  document.getElementById('btn-draft-mobile-cfg')?.addEventListener('click', () => {
    d.mobileControlsOpen = !d.mobileControlsOpen;
    cb.rerender();
  });
  document.getElementById('btn-draft-how')?.addEventListener('click', () => {
    d.showHowItWorks = !d.showHowItWorks;
    cb.rerender();
  });
  document.getElementById('btn-draft-how-mb')?.addEventListener('click', () => {
    d.showHowItWorks = !d.showHowItWorks;
    cb.rerender();
  });
  document.getElementById('btn-draft-how-close')?.addEventListener('click', () => {
    d.showHowItWorks = false;
    cb.rerender();
  });

  document.getElementById('btn-draft-reset')?.addEventListener('click', async () => {
    if (d.opponentMode === 'online' && d.roomCode && d.roomToken) {
      const rm = await sendRoomAction(d, { action: 'rematch', code: d.roomCode, token: d.roomToken });
      if (!rm.ok) {
        cb.showToast?.(rm.data?.error || L('Rematch available once both teams finish drafting (or leave room).', '双方选满五人后可重赛，或点击「退出房间」重新开局。'));
        return;
      }
      if (rm.data?.room) applyRoomSnapshotToDraft(d, rm.data.room);
      d.currentSpin = null;
      d.seriesResult = null;
      d.seriesRunIdx = 0;
      d.swapSource = null;
      d.usedSpinsA = [];
      d.usedSpinsB = [];
      d.tierScheduleA = null;
      d.tierScheduleB = null;
      cb.rerender();
    } else {
      resetLocalDraft(true);
    }
  });

  // Online Room Lobby Controls
  document.getElementById('draft-player-name')?.addEventListener('input', (e) => { d.nameA = e.target.value; });
  document.getElementById('draft-turn-mode-sel')?.addEventListener('change', (e) => { d.turnMode = e.target.value; });
  document.getElementById('draft-room-join-input')?.addEventListener('input', (e) => { d.roomJoinInput = e.target.value.toUpperCase(); });
  document.getElementById('btn-create-room')?.addEventListener('click', () => createOnlineRoom(state, cb));
  document.getElementById('btn-join-room')?.addEventListener('click', () => {
    const code = document.getElementById('draft-room-join-input')?.value || d.roomJoinInput;
    const nm = document.getElementById('draft-player-name')?.value || '';
    joinOnlineRoomByCode(state, code, cb, nm);
  });
  document.getElementById('btn-copy-room-invite')?.addEventListener('click', async () => {
    const url = cb.buildDraftUrl
      ? cb.buildDraftUrl({ room: d.roomCode })
      : `${window.location.origin}${window.location.pathname}#v=draft&room=${d.roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      cb.showToast?.(L(`Copied Live Room ${d.roomCode} invite link!`, `已复制实时房间 ${d.roomCode} 约战链接！`));
    } catch {
      cb.showToast?.(url);
    }
  });
  document.getElementById('btn-leave-room')?.addEventListener('click', () => {
    stopDraftTimers();
    d.roomCode = '';
    d.roomSide = '';
    d.roomToken = '';
    d.roomData = null;
    d.roomWsSupported = false;
    d.roomWsConnected = false;
    d.roomPingMs = null;
    d.pickSubmitting = false;
    d.pendingRemoteRerender = false;
    d.currentSpin = null;
    d.selectedSlotIdx = null;
    d.swapSource = null;
    d.coachSeries = null;
    d.rosterA = Array.from({ length: rSize }, () => null);
    d.rosterB = Array.from({ length: rSize }, () => null);
    cb.rerender();
  });

  // --- Wheel SPIN & STOP Engine ---
  const updateDrumDom = (tm, yearVal) => {
    const codeEl = document.getElementById('draft-wheel-code');
    const nameEl = document.getElementById('draft-wheel-name');
    const yearEl = document.getElementById('draft-wheel-year');
    const logoWrap = document.getElementById('draft-wheel-logo-wrap');
    const logoImg = document.getElementById('draft-wheel-logo');
    const stripeEl = document.getElementById('draft-drum-stripe');
    const bezelEl = document.getElementById('draft-drum-bezel');
    const gLeft = document.getElementById('draft-ghost-left');
    const gRight = document.getElementById('draft-ghost-right');
    const col = franchiseColor(tm);
    const era = resolveEraIdentity(tm, d.spinRule === 'team_year' ? yearVal : null);
    const dispCode = era.code || tm;
    const dispName = (isZh() ? era.zh : era.en) || franchiseShortName(tm, franchises);
    const logoUrl = resolveTeamLogoUrl(tm, d.spinRule === 'team_year' ? yearVal : null);
    if (codeEl) codeEl.textContent = dispCode;
    if (nameEl) nameEl.textContent = dispName;
    if (yearEl && yearVal) yearEl.textContent = String(yearVal);
    if (logoImg && logoWrap) {
      if (logoUrl) {
        logoImg.src = logoUrl;
        logoImg.alt = dispCode;
        logoWrap.hidden = false;
      } else {
        logoWrap.hidden = true;
      }
    }
    if (stripeEl) stripeEl.style.background = col;
    if (bezelEl) {
      bezelEl.style.setProperty('--team-accent', col);
      bezelEl.classList.remove('is-tick-jolt');
      void bezelEl.offsetWidth;
      bezelEl.classList.add('is-tick-jolt');
    }
    if ((gLeft || gRight) && franchises.length) {
      const ci = Math.max(0, franchises.findIndex((f) => f.id === tm));
      const at = (o) => franchises[(ci + o + franchises.length) % franchises.length].id;
      if (gLeft) gLeft.textContent = `${at(-2)} · ${at(-1)}`;
      if (gRight) gRight.textContent = `${at(1)} · ${at(2)}`;
    }
  };

  const runAiPickFromPool = (aiSpin, exclIds, rerolled = false) => {
    const aiPool = getPoolForSpin(aiSpin, exclIds);
    const move = pickSmartAiDraftMove(d.rosterB, aiPool, byId, {
      fitWeight: d.fitWeight,
      ruleset: d.ruleset,
      lockExactYear: d.spinRule === 'team_year',
    });
    if (!move) return null;
    d.rosterB[move.slotIdx] = { id: move.id, ver: move.ver, tm: aiSpin.tm };
    d.aiLog.push({
      tm: aiSpin.tm,
      year: aiSpin.year || null,
      pid: move.id,
      player: move.cand.player,
      slotIdx: move.slotIdx,
      grade: move.previewEval.grade.grade,
      rerolled,
    });
    return move;
  };

  // --- Full-Screen Naked-Eye 3D (裸眼 3D) White-NBA Pack Fly-Out & Swipe-to-Rip Engine! ---
  const ripMysteryPack = () => {
    if (!canAct || d.spinning || d.decelerating || !franchises.length) return;
    stopSpinAnimation();
    d.spinning = true;
    d.decelerating = true;
    d.swapSource = null;
    d.searchQuery = '';
    d.posFilter = 'all';

    // Pick authentic parity-aware target immediately (kept hidden inside the 3D pack until user swipes/rips it!)
    const target = pickNextSpinForSide(mySide || 'A');
    d.lastRerolledKey = '';

    const tEra = resolveEraIdentity(target.tm, d.spinRule === 'team_year' ? target.year : null);
    const tCode = tEra?.code || target.tm;
    const tName = (isZh() ? tEra?.zh : tEra?.en) || franchiseShortName(target.tm, franchises);
    const tColor = franchiseColor(target.tm);
    const tLogoUrl = resolveTeamLogoUrl(target.tm, d.spinRule === 'team_year' ? target.year : null);

    let pullFinalized = false;
    let landingCardEls = [];
    const finalizePull = ({ prepareLanding = false } = {}) => {
      if (pullFinalized) {
        // Ensure every candidate card is cleanly revealed on final completion!
        if (!prepareLanding) {
          landingCardEls.forEach((el) => {
            if (!el || !el.isConnected) return;
            el.classList.remove('is-pack-incoming');
            el.classList.add('is-pack-landed');
          });
          if (d.pendingRemoteRerender) {
            d.pendingRemoteRerender = false;
            setTimeout(() => cb.rerender(), 360);
          }
        }
        return [];
      }
      pullFinalized = true;
      d.spinning = false;
      d.decelerating = false;
      d.currentSpin = { tm: target.tm, year: target.year || null, tier: target.tier || null, side: mySide };

      // Snake Shared Wheel (vs AI): on AI-first rounds, AI takes 1st pick from the shared pulled pack!
      const snakeOrder = snakeFirstOrderFor(rSize);
      if (
        d.fairMode === 'snake' &&
        d.opponentMode === 'ai' &&
        !d.challengeInfo &&
        snakeOrder[d.snakeRound || 0] === 'B' &&
        !d.snakeRoundDoneFirst &&
        firstOpenSlot(d.rosterB) >= 0
      ) {
        const excl = getAllExcludedIds(d);
        const aiMove = runAiPickFromPool(target, excl, false);
        d.snakeRoundDoneFirst = true;
        if (aiMove) {
          const pNm = playerShortName(aiMove.cand.player);
          const spLbl = target.year ? `${target.year} ${target.tm}` : target.tm;
          cb.showToast?.(L(
            `Snake R${(d.snakeRound || 0) + 1} (AI First): AI took ${pNm} from ${spLbl} — now pick from the same pack!`,
            `蛇形第 ${(d.snakeRound || 0) + 1} 轮（AI 先手）：AI 从 ${spLbl} 抢选 ${pNm} — 轮到你从同包选人！`
          ));
        }
      }

      if (d.opponentMode === 'online') {
        pushSpinStatusToRoom(state, { tm: target.tm, year: target.year || null, spinning: false });
      }
      cb.rerender();

      if (prepareLanding) {
        const listMount = document.getElementById('draft-cand-list-mount');
        if (listMount) {
          const mRect = listMount.getBoundingClientRect();
          if (mRect.top > window.innerHeight * 0.65 || mRect.bottom < 120) {
            listMount.scrollIntoView({ behavior: 'instant', block: 'center' });
          }
          landingCardEls = Array.from(listMount.querySelectorAll('.draft-tc-card')).slice(0, 8);
          landingCardEls.forEach((el) => el.classList.add('is-pack-incoming'));
          return landingCardEls.map((el) => el.getBoundingClientRect());
        }
      }
      return [];
    };

    // Pre-resolve the team's top 8 real eligible players using the EXACT same default season as the Candidate Grid!
    const previewPool = getPoolForSpin(target, getAllExcludedIds(d));
    const topPlayers = previewPool.slice(0, 8).map((c) => {
      const p = c.player;
      const ver = d.spinRule === 'team_year'
        ? target.year
        : (c.bestYear || `team_prime:${target.tm}`);
      const inst = resolvePlayerInstance({ id: p.id, ver, tm: target.tm }, byId, { officialBaseline: true });
      const ovr = Math.round(inst?.pkScore ?? c.bestFranchisePk ?? 65);
      const tierInfo = getPlayerCardTier(ovr);
      return {
        id: p.id,
        name: playerShortName(p),
        ovr,
        pos: p.pos || 'F',
        tierId: tierInfo.id,
        tierLabel: isZh() ? tierInfo.zh : (tierInfo.shortEn || tierInfo.en),
        playerObj: p,
        ver,
        tm: target.tm,
      };
    });

    // Launch Full-Screen Naked-Eye 3D Multi-Pack Carousel -> Team Pack Reveal -> Swipe-to-Rip -> 3D Cards Dive Into Candidate Grid!
    launchFullscreenPack3D({
      tm: target.tm,
      year: target.year || null,
      teamCode: tCode,
      teamName: tName,
      teamColor: tColor,
      logoUrl: tLogoUrl,
      tier: target.tier || null,
      topPlayers,
      onRipStart: () => finalizePull({ prepareLanding: true }),
      onCardLanded: (idx) => {
        const el = landingCardEls[idx];
        if (el && el.isConnected) {
          el.classList.remove('is-pack-incoming');
          el.classList.add('is-pack-landed');
        }
      },
      onComplete: () => finalizePull({ prepareLanding: false }),
    });
  };

  document.getElementById('btn-wheel-spin')?.addEventListener('click', ripMysteryPack);
  const heroPouchEl = document.getElementById('pack-hero-pouch');
  if (heroPouchEl && canAct && !d.spinning && !d.decelerating) {
    let swipeX = null;
    heroPouchEl.addEventListener('pointerdown', (e) => { swipeX = e.clientX; });
    heroPouchEl.addEventListener('pointermove', (e) => {
      if (swipeX !== null && Math.abs(e.clientX - swipeX) > 24) {
        swipeX = null;
        ripMysteryPack();
      }
    });
    heroPouchEl.addEventListener('click', ripMysteryPack);
    heroPouchEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        ripMysteryPack();
      }
    });
  }
  document.getElementById('btn-wheel-reroll')?.addEventListener('click', () => {
    if (!canAct || myRerolls <= 0 || d.fairMode === 'snake') return;
    d.lastRerolledKey = spinKey(d.currentSpin);
    if (mySide === 'B') {
      d.rerollsB -= 1;
      d.rerollUsedB = (d.rerollUsedB || 0) + 1;
    } else {
      d.rerollsA -= 1;
      d.rerollUsedA = (d.rerollUsedA || 0) + 1;
    }
    d.currentSpin = null;
    ripMysteryPack();
  });

  // Spacebar shortcut to rip open a Mystery Pack
  if (keyHandlerBound) window.removeEventListener('keydown', keyHandlerBound);
  keyHandlerBound = (e) => {
    if (e.code !== 'Space') return;
    const tag = (e.target?.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || e.target?.closest?.('[data-swap-side]')) return;
    const isActiveDraft = cb.isDraftActive
      ? cb.isDraftActive()
      : ((state.view === 'gm' && (state.gmTab || 'draft') === 'draft') ||
         (state.activeView === 'arena' && (state.arenaTab || 'draft') === 'draft'));
    if (!isActiveDraft) return;
    if (canAct && !d.spinning && !d.decelerating && !d.currentSpin) {
      e.preventDefault();
      ripMysteryPack();
    }
  };
  window.addEventListener('keydown', keyHandlerBound);

  // Shared commit helper used by BOTH click (.btn-pick-cand) AND Marvel Snap-style drag-and-drop onto court slots!
  const commitCandidatePick = async (pid, rawVer, overrideSlotIdx = null, dropAnchorEl = null, clickedBtn = null) => {
    if (!mySide || !myRoster || !d.currentSpin || d.pickSubmitting) return;
    const ver = (rawVer === 'prime' || String(rawVer).startsWith('team_prime:')) ? rawVer : Number(rawVer);
    const pickedInst = resolvePlayerInstance({ id: pid, ver, tm: d.currentSpin.tm }, byId, { officialBaseline: true });
    let slotIdx;
    if (overrideSlotIdx !== null && overrideSlotIdx >= 0 && overrideSlotIdx < rSize && !myRoster[overrideSlotIdx]) {
      slotIdx = overrideSlotIdx;
    } else {
      slotIdx = d.selectedSlotIdx >= 0 && !myRoster[d.selectedSlotIdx]
        ? d.selectedSlotIdx
        : bestOpenSlotForPlayer(pickedInst || byId.get(pid), myRoster);
    }
    if (slotIdx < 0) return;

    const landedSpin = { ...d.currentSpin };
    const prevRoster = myRoster.slice();
    const prevEval = evaluateLineupFit5v5(prevRoster.slice(0, 5), byId, d.ruleset);
    const nextRoster = myRoster.slice();
    const pickPayload = { id: pid, ver, tm: landedSpin.tm };
    nextRoster[slotIdx] = pickPayload;
    setRosterForSide(d, mySide, nextRoster);

    if (d.opponentMode === 'online') {
      d.pickSubmitting = true;
      const origBtnText = clickedBtn ? clickedBtn.textContent : '';
      if (clickedBtn) {
        clickedBtn.disabled = true;
        clickedBtn.textContent = L('Syncing…', '同步中…');
      }
      let res;
      try {
        res = await pushAtomicPickToRoom(state, cb, slotIdx, pickPayload);
      } finally {
        d.pickSubmitting = false;
        if (clickedBtn && clickedBtn.isConnected) {
          clickedBtn.disabled = false;
          clickedBtn.textContent = origBtnText;
        }
      }
      if (!res.ok) {
        if (!res.conflict) {
          setRosterForSide(d, mySide, prevRoster);
          cb.showToast?.(L('Network error syncing pick — please retry.', '同步选秀网络异常，请重试。'));
          cb.rerender();
        }
        return;
      }
    }

    const usedArr = mySide === 'B' ? d.usedSpinsB : d.usedSpinsA;
    if (Array.isArray(usedArr)) usedArr.push(spinKey(landedSpin));

    d.searchQuery = '';
    d.posFilter = 'all';
    d.selectedSlotIdx = null;
    d.swapSource = null;
    d.seriesResult = null;
    d.seriesRunIdx = 0;

    // Opponent response in AI or Hot-Seat mode (with Snake Shared Pool + Tier-Matched + Tactical AI Reroll!)
    if (d.opponentMode === 'ai' && !d.challengeInfo) {
      if (d.fairMode === 'snake') {
        if (!d.snakeRoundDoneFirst) {
          const excl = getAllExcludedIds(d);
          if (firstOpenSlot(d.rosterB) >= 0) {
            runAiPickFromPool(landedSpin, excl, false);
          }
        }
        d.snakeRound = (d.snakeRound || 0) + 1;
        d.snakeRoundDoneFirst = false;
        d.currentSpin = null;
      } else {
        d.currentSpin = null;
        const aiOpen = firstOpenSlot(d.rosterB);
        if (aiOpen >= 0) {
          const excl = getAllExcludedIds(d);
          let aiSpin = pickNextSpinForSide('B');
          let aiPool = getPoolForSpin(aiSpin, excl);
          let move = pickSmartAiDraftMove(d.rosterB, aiPool, byId, {
            fitWeight: d.fitWeight,
            ruleset: d.ruleset,
            lockExactYear: d.spinRule === 'team_year',
          });
          let aiRerolled = false;
          if (d.rerollsB > 0 && shouldAiReroll(d.rosterB, move, byId, d.ruleset)) {
            const prevKey = spinKey(aiSpin);
            d.rerollsB -= 1;
            d.rerollUsedB = (d.rerollUsedB || 0) + 1;
            const altSpin = pickNextSpinForSide('B', prevKey);
            const altPool = getPoolForSpin(altSpin, excl);
            const altMove = pickSmartAiDraftMove(d.rosterB, altPool, byId, {
              fitWeight: d.fitWeight,
              ruleset: d.ruleset,
              lockExactYear: d.spinRule === 'team_year',
            });
            if (altMove) {
              aiSpin = altSpin;
              move = altMove;
              aiRerolled = true;
            }
          }
          if (move) {
            if (Array.isArray(d.usedSpinsB)) d.usedSpinsB.push(spinKey(aiSpin));
            d.rosterB[move.slotIdx] = { id: move.id, ver: move.ver, tm: aiSpin.tm };
            d.aiLog.push({
              tm: aiSpin.tm,
              year: aiSpin.year || null,
              pid: move.id,
              player: move.cand.player,
              slotIdx: move.slotIdx,
              grade: move.previewEval.grade.grade,
              rerolled: aiRerolled,
            });
          }
        }
      }
    } else if (d.opponentMode === 'hotseat') {
      if (d.fairMode === 'snake') {
        if (!d.snakeRoundDoneFirst) {
          d.snakeRoundDoneFirst = true;
          const nextSide = mySide === 'A' ? 'B' : 'A';
          d.activeSide = nextSide;
          d.currentSpin = { ...landedSpin, side: nextSide };
        } else {
          const snakeOrder = snakeFirstOrderFor(rSize);
          d.snakeRound = (d.snakeRound || 0) + 1;
          d.snakeRoundDoneFirst = false;
          d.currentSpin = null;
          if (d.snakeRound < rSize) {
            d.activeSide = snakeOrder[d.snakeRound];
          }
        }
      } else {
        d.currentSpin = null;
        const nextSide = mySide === 'A' ? 'B' : 'A';
        if (getRosterForSide(d, nextSide).filter(Boolean).length < rSize) {
          d.activeSide = nextSide;
        }
      }
    } else {
      d.currentSpin = null;
    }

    // Balatro-style sequential synergy pops + Walkout Reveal!
    const nextEval = evaluateLineupFit5v5(nextRoster.slice(0, 5), byId, d.ruleset);
    const comboChips = [];
    if (pickedInst) {
      const t = getPlayerCardTier(pickedInst.pkScore);
      if (t.id === 'goat') comboChips.push({ text: L('⚡ DARK MATTER!', '⚡ 暗物质神迹！'), kind: 'goat' });
      else if (t.id === 'legend') comboChips.push({ text: L('✨ GALAXY OPAL!', '✨ 银河蛋白石！'), kind: 'goat' });
    }
    if ((nextEval.teammatePairs?.length || 0) > (prevEval.teammatePairs?.length || 0)) {
      comboChips.push({ text: L('⚡ +3.6 TEAMMATE CHEM!', '⚡ +3.6 队友默契连线！'), kind: 'gold' });
    }
    if (nextEval.fitIndex >= 82 && nextEval.fitIndex > prevEval.fitIndex + 2) {
      comboChips.push({ text: L(`🔥 FIT ${nextEval.grade.grade}!`, `🔥 适配飙升 ${nextEval.grade.grade}！`), kind: 'green' });
    }

    if (pickedInst && pickedInst.player) {
      triggerDraftWalkout({
        player: pickedInst.player,
        inst: pickedInst,
        slotName: SLOTS_8MAN[slotIdx] || 'PG',
        tm: landedSpin.tm,
        year: typeof ver === 'number' ? ver : null,
        side: mySide,
        accentColor: franchiseColor(landedSpin.tm),
      });
    }
    cb.rerender();
    if (comboChips.length) {
      const targetBoard = dropAnchorEl && dropAnchorEl.isConnected
        ? dropAnchorEl
        : container.querySelector(`.draft-court-stage.${mySide === 'B' ? 'is-b' : 'is-a'}`);
      if (targetBoard) spawnComboPops(targetBoard, comboChips);
    }
  };

  // Direct Drag-to-Swap between any two slots on a controllable board!
  const commitDirectSwap = async (side, srcIdx, dstIdx) => {
    d.swapSource = { side, idx: srcIdx };
    await handleSlotSwap(side, dstIdx);
  };

  const wireDragDropInteractions = () => {
    bindDraftCardDragDrop(container, {
      mySide: mySide || 'A',
      evaluateFitTier: (pid, rawVer, slotIdx) => {
        if (slotIdx >= 5) return 'natural';
        const ver = (rawVer === 'prime' || String(rawVer).startsWith('team_prime:')) ? rawVer : Number(rawVer);
        const inst = resolvePlayerInstance({ id: pid, ver, tm: d.currentSpin?.tm }, byId, { officialBaseline: true });
        return evaluateSlotPositionFit(inst || byId.get(pid), SLOTS_5V5[slotIdx] || 'SF').tier;
      },
      onDraftCardToSlot: (pid, rawVer, slotIdx, slotEl) => commitCandidatePick(pid, rawVer, slotIdx, slotEl),
      onSwapSlots: (side, srcIdx, dstIdx) => commitDirectSwap(side, srcIdx, dstIdx),
    });
  };

  // Candidate Filters, IME-Safe Search & Commit Player Pick
  const wireCandidateListActions = () => {
    const listRoot = document.getElementById('draft-cand-list-mount');
    if (!listRoot) return;
    listRoot.querySelectorAll('.draft-ver-sel').forEach((sel) =>
      sel.addEventListener('change', () => {
        const val = (sel.value === 'prime' || sel.value.startsWith('team_prime:')) ? sel.value : Number(sel.value);
        d.selectedVerMap[sel.dataset.pid] = val;
        refreshCandidateListInPlace();
      })
    );
    listRoot.querySelectorAll('.btn-pick-cand').forEach((btn) =>
      btn.addEventListener('click', () => commitCandidatePick(btn.dataset.pid, btn.dataset.ver, null, null, btn))
    );
  };

  function refreshCandidateListInPlace() {
    const listRoot = document.getElementById('draft-cand-list-mount');
    if (!listRoot || !myRoster || !d.currentSpin) return;
    const filtered = buildFilteredCandidates();
    const cntEl = document.getElementById('draft-cand-count');
    if (cntEl) cntEl.textContent = `${filtered.length} ${L('Available', '人可选')}`;
    listRoot.innerHTML = renderCandidateRowsHtml(filtered);
    wireCandidateListActions();
    bindHoloCards(listRoot, '.holo-card');
    wireDragDropInteractions();
  }

  wireCandidateListActions();
  bindHoloCards(container, '.holo-card');
  wireDragDropInteractions();

  const searchInp = document.getElementById('draft-cand-search');
  if (searchInp) {
    let imeComposing = false;
    searchInp.addEventListener('compositionstart', () => { imeComposing = true; });
    searchInp.addEventListener('compositionend', (e) => {
      imeComposing = false;
      d.searchQuery = e.target.value;
      refreshCandidateListInPlace();
    });
    searchInp.addEventListener('input', (e) => {
      if (imeComposing) return;
      d.searchQuery = e.target.value;
      refreshCandidateListInPlace();
    });
    searchInp.addEventListener('blur', () => {
      if (d.pendingRemoteRerender && !d.pickSubmitting && !d.spinning) {
        d.pendingRemoteRerender = false;
        setTimeout(() => cb.rerender(), 80);
      }
    });
  }

  container.querySelectorAll('[data-posf]').forEach((b) =>
    b.addEventListener('click', () => {
      d.posFilter = b.dataset.posf;
      cb.rerender();
    })
  );
  container.querySelectorAll('.draft-slot-btn').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.disabled) return;
      d.selectedSlotIdx = Number(b.dataset.slotidx);
      cb.rerender();
    })
  );
}
