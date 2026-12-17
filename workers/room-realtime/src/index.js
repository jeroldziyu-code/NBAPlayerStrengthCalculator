/* Cloudflare Worker + SQLite Durable Object — Real-Time Low-Latency 2P Spin-Draft Room Engine
 * Runs 100% on the Cloudflare Workers Free Plan (SQLite Durable Objects + WebSocket Hibernation API).
 *
 * Guarantees:
 *   - 100% single-threaded strong consistency per room code (eliminates KV 60s edge cache & lost-update races)
 *   - Persistent WebSocket push (`wss://.../api/room?ws=1&code=XXXX&token=...`) for sub-100ms instant updates
 *   - Granular atomic actions (`spin`, `pick`, `swap`, `rematch`, `update_meta`) + backward-compatible `sync_side`
 *   - Preserves Franchise Prime versions (`team_prime:BOS`, etc.) cleanly so 409 lockouts never happen
 *   - Automatic 24-hour SQLite cleanup via Durable Object Alarm
 */

import { DurableObject } from 'cloudflare:workers';

const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 8192;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VALID_RULESETS = new Set(['neutral', 'physical90s', 'pace2020s']);

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

function jsonResp(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

function genCode() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < 4; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function genToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function genSeed() {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return (arr[0] % 999_999_999) + 1;
}

function safeTokenEq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function cleanCode(raw) {
  const s = String(raw || '').trim().toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(s) ? s : '';
}

function sanitizeName(raw, fallback) {
  const s = String(raw || '')
    .replace(/[<>\x00-\x1f\x7f]/g, '')
    .trim()
    .slice(0, 24);
  return s || fallback;
}

function clampFinite(raw, lo, hi, fallback) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

function sanitizeVer(raw) {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1947 && raw <= 2035) {
    return raw;
  }
  const s = String(raw ?? '').trim();
  if (s === 'career') return 'career';
  if (/^\d{4}$/.test(s)) {
    const y = Number(s);
    if (y >= 1947 && y <= 2035) return y;
  }
  if (/^team_prime:[A-Z0-9]{2,4}$/i.test(s)) {
    return `team_prime:${s.slice('team_prime:'.length).toUpperCase()}`;
  }
  return 'prime';
}

function sanitizePickObj(x) {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !/^[a-z0-9_]+$/i.test(x.id)) return null;
  const tm = typeof x.tm === 'string' ? x.tm.replace(/[^A-Z0-9/]/gi, '').slice(0, 6).toUpperCase() : '';
  return { id: x.id, ver: sanitizeVer(x.ver), tm };
}

function sanitizeRoster(arr, rosterSize = 5) {
  const n = rosterSize === 8 ? 8 : 5;
  const out = Array.from({ length: n }, () => null);
  if (!Array.isArray(arr)) return out;
  for (let i = 0; i < n; i++) {
    out[i] = sanitizePickObj(arr[i]);
  }
  return out;
}

function defaultRerolls(mode, rosterSize = 5) {
  const base = mode === 'team_year' ? 2 : 1;
  return rosterSize === 8 ? base + 1 : base;
}

function sanitizeSpin(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tm = typeof raw.tm === 'string' && /^[A-Z]{2,4}$/i.test(raw.tm) ? raw.tm.toUpperCase() : '';
  if (!tm) return null;
  const yNum = Number(raw.year);
  const year = Number.isInteger(yNum) && yNum >= 1947 && yNum <= 2035 ? yNum : null;
  return { tm, year, spinning: Boolean(raw.spinning) };
}

function publicSide(side, rosterSize = 5) {
  const n = rosterSize === 8 ? 8 : 5;
  if (!side) {
    return { joined: false, name: '', roster: Array.from({ length: n }, () => null), spin: null, rerollsLeft: 1, updatedAt: 0 };
  }
  return {
    joined: Boolean(side.joined),
    name: side.name || '',
    roster: sanitizeRoster(side.roster, n),
    spin: side.spin || null,
    rerollsLeft: Number.isFinite(side.rerollsLeft) ? side.rerollsLeft : 1,
    updatedAt: side.updatedAt || 0,
  };
}

function computeTurn(turnMode, rosterA, rosterB, rosterSize = 5) {
  const n = rosterSize === 8 ? 8 : 5;
  const cntA = (rosterA || []).filter(Boolean).length;
  const cntB = (rosterB || []).filter(Boolean).length;
  if (cntA >= n && cntB >= n) return 'done';
  if (turnMode === 'alternating') return cntA <= cntB ? 'A' : 'B';
  return 'both';
}

function computeRoomView(room) {
  const rSize = room.rosterSize === 8 ? 8 : 5;
  const pubA = publicSide(room.sideA, rSize);
  const pubB = publicSide(room.sideB, rSize);
  const turn = computeTurn(room.turnMode, pubA.roster, pubB.roster, rSize);
  return {
    code: room.code,
    mode: room.mode,
    rosterSize: rSize,
    turnMode: room.turnMode,
    fitWeight: room.fitWeight,
    ruleset: room.ruleset,
    seed: room.seed,
    rematchCount: room.rematchCount || 0,
    turn,
    sideA: pubA,
    sideB: pubB,
    updatedAt: Math.max(room.updatedAt || 0, pubA.updatedAt, pubB.updatedAt),
  };
}

export class DraftRoomDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.roomCache = undefined;
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          payload TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        )
      `);
    });
  }

  loadRoom() {
    if (this.roomCache !== undefined) {
      if (this.roomCache && this.roomCache.expiresAt && this.roomCache.expiresAt < Date.now()) {
        this.deleteRoom();
        return null;
      }
      return this.roomCache;
    }
    const rows = this.ctx.storage.sql.exec('SELECT payload, expires_at FROM room_state WHERE id = 1').toArray();
    if (!rows.length) {
      this.roomCache = null;
      return null;
    }
    const row = rows[0];
    if (row.expires_at < Date.now()) {
      this.deleteRoom();
      return null;
    }
    try {
      this.roomCache = JSON.parse(row.payload);
      return this.roomCache;
    } catch {
      this.roomCache = null;
      return null;
    }
  }

  saveRoom(room) {
    this.roomCache = room;
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO room_state (id, payload, expires_at) VALUES (1, ?, ?)',
      JSON.stringify(room),
      room.expiresAt || (Date.now() + ROOM_TTL_MS)
    );
  }

  deleteRoom() {
    this.roomCache = null;
    this.ctx.storage.sql.exec('DELETE FROM room_state WHERE id = 1');
  }

  async alarm() {
    const room = this.loadRoom();
    if (!room || (room.expiresAt && room.expiresAt <= Date.now())) {
      this.deleteRoom();
      for (const ws of this.ctx.getWebSockets()) {
        try { ws.close(1000, 'Room expired'); } catch { /* ignore */ }
      }
    }
  }

  broadcastRoom(room, excludeWs = null) {
    const msg = JSON.stringify({ type: 'room_update', room: computeRoomView(room) });
    for (const ws of this.ctx.getWebSockets()) {
      if (excludeWs && ws === excludeWs) continue;
      try {
        ws.send(msg);
      } catch {
        try { ws.close(1011, 'Send failed'); } catch { /* ignore */ }
      }
    }
  }

  applyAction(body, sourceWs = null) {
    const action = String(body?.action || '');
    const now = Date.now();

    if (action === 'create') {
      const existing = this.loadRoom();
      if (existing) {
        return { status: 409, payload: { error: 'Room code collision', retry: true } };
      }
      const code = cleanCode(body.code);
      if (!code) return { status: 400, payload: { error: 'Missing valid room code' } };
      const tokenA = genToken();
      const rSize = Number(body.rosterSize) === 8 ? 8 : 5;
      const initRerolls = defaultRerolls(body.mode, rSize);
      const emptyRoster = Array.from({ length: rSize }, () => null);
      const room = {
        code,
        mode: body.mode === 'team_year' ? 'team_year' : 'franchise',
        rosterSize: rSize,
        turnMode: body.turnMode === 'alternating' ? 'alternating' : 'simultaneous',
        fitWeight: clampFinite(body.fitWeight, 0.10, 0.45, 0.28),
        ruleset: VALID_RULESETS.has(body.ruleset) ? body.ruleset : 'neutral',
        seed: genSeed(),
        rematchCount: 0,
        createdAt: now,
        updatedAt: now,
        expiresAt: now + ROOM_TTL_MS,
        sideA: {
          joined: true,
          token: tokenA,
          name: sanitizeName(body.name, 'Player A'),
          roster: emptyRoster.slice(),
          spin: null,
          rerollsLeft: initRerolls,
          updatedAt: now,
        },
        sideB: {
          joined: false,
          token: '',
          name: '',
          roster: emptyRoster.slice(),
          spin: null,
          rerollsLeft: initRerolls,
          updatedAt: now,
        },
      };
      this.saveRoom(room);
      this.ctx.storage.setAlarm(room.expiresAt).catch(() => {});
      return {
        status: 200,
        payload: { ok: true, code, side: 'A', token: tokenA, ws: true, room: computeRoomView(room) },
      };
    }

    const room = this.loadRoom();
    if (!room) return { status: 404, payload: { error: 'Room not found or expired' } };
    const code = room.code;

    if (action === 'join') {
      const reqTok = String(body.token || '');
      if (safeTokenEq(reqTok, room.sideA?.token)) {
        return { status: 200, payload: { ok: true, code, side: 'A', token: reqTok, ws: true, room: computeRoomView(room) } };
      }
      if (safeTokenEq(reqTok, room.sideB?.token)) {
        return { status: 200, payload: { ok: true, code, side: 'B', token: reqTok, ws: true, room: computeRoomView(room) } };
      }
      if (!room.sideB?.joined) {
        const tokenB = genToken();
        const rSize = room.rosterSize === 8 ? 8 : 5;
        room.updatedAt = now;
        room.sideB = {
          joined: true,
          token: tokenB,
          name: sanitizeName(body.name, 'Player B'),
          roster: Array.from({ length: rSize }, () => null),
          spin: null,
          rerollsLeft: defaultRerolls(room.mode, rSize),
          updatedAt: now,
        };
        this.saveRoom(room);
        this.broadcastRoom(room, sourceWs);
        return { status: 200, payload: { ok: true, code, side: 'B', token: tokenB, ws: true, room: computeRoomView(room) } };
      }
      return { status: 200, payload: { ok: true, code, side: 'spectator', token: '', ws: true, room: computeRoomView(room) } };
    }

    const reqTok = String(body.token || '');
    const isA = safeTokenEq(reqTok, room.sideA?.token);
    const isB = safeTokenEq(reqTok, room.sideB?.token);
    if (!isA && !isB) return { status: 403, payload: { error: 'Unauthorized room token' } };

    const sideKey = isA ? 'sideA' : 'sideB';
    const mine = room[sideKey];
    const opp = isA ? room.sideB : room.sideA;
    const rSize = room.rosterSize === 8 ? 8 : 5;

    // 1. Atomic lightweight SPIN update (never touches roster -> zero race conditions!)
    if (action === 'spin') {
      const prevRr = Number.isFinite(mine.rerollsLeft) ? mine.rerollsLeft : 1;
      const nextRr = body.rerollsLeft !== undefined
        ? Math.floor(clampFinite(body.rerollsLeft, 0, prevRr, prevRr))
        : prevRr;
      room.updatedAt = now;
      room[sideKey] = {
        ...mine,
        spin: sanitizeSpin(body.spin),
        rerollsLeft: nextRr,
        updatedAt: now,
      };
      this.saveRoom(room);
      this.broadcastRoom(room, sourceWs);
      return { status: 200, payload: { ok: true, room: computeRoomView(room) } };
    }

    // 2. Atomic single-player PICK (no full-roster overwrite!)
    if (action === 'pick') {
      const slotIdx = Number(body.slotIdx);
      const pick = sanitizePickObj(body.pick);
      if (!Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx >= rSize || !pick) {
        return { status: 400, payload: { error: 'Invalid slot index or player pick', room: computeRoomView(room) } };
      }
      const prevRoster = sanitizeRoster(mine.roster, rSize);
      if (prevRoster[slotIdx]) {
        return { status: 409, payload: { error: 'Target slot is already filled', room: computeRoomView(room) } };
      }
      if (prevRoster.some((x) => x && x.id === pick.id)) {
        return { status: 400, payload: { error: 'Duplicate player within same roster', duplicateId: pick.id, room: computeRoomView(room) } };
      }
      if (room.turnMode === 'alternating') {
        const curTurn = computeTurn(room.turnMode, room.sideA?.roster, room.sideB?.roster, rSize);
        if (curTurn !== (isA ? 'A' : 'B')) {
          return { status: 409, payload: { error: 'Not your turn to draft', turn: curTurn, room: computeRoomView(room) } };
        }
      }
      const oppIds = new Set((opp?.roster || []).filter(Boolean).map((x) => x.id));
      if (oppIds.has(pick.id)) {
        return { status: 409, payload: { error: 'Player already drafted by opponent', duplicateId: pick.id, room: computeRoomView(room) } };
      }
      const nextRoster = prevRoster.slice();
      nextRoster[slotIdx] = pick;
      const prevRr = Number.isFinite(mine.rerollsLeft) ? mine.rerollsLeft : 1;
      const nextRr = body.rerollsLeft !== undefined
        ? Math.floor(clampFinite(body.rerollsLeft, 0, prevRr, prevRr))
        : prevRr;
      room.updatedAt = now;
      room[sideKey] = {
        ...mine,
        roster: nextRoster,
        spin: null,
        rerollsLeft: nextRr,
        updatedAt: now,
      };
      this.saveRoom(room);
      this.broadcastRoom(room, sourceWs);
      return { status: 200, payload: { ok: true, room: computeRoomView(room) } };
    }

    // 3. Atomic slot SWAP (zero version-mismatch lockouts!)
    if (action === 'swap') {
      const idxA = Number(body.idxA);
      const idxB = Number(body.idxB);
      if (!Number.isInteger(idxA) || !Number.isInteger(idxB) || idxA < 0 || idxA >= rSize || idxB < 0 || idxB >= rSize || idxA === idxB) {
        return { status: 400, payload: { error: 'Invalid slot swap indices', room: computeRoomView(room) } };
      }
      const nextRoster = sanitizeRoster(mine.roster, rSize);
      const tmp = nextRoster[idxA];
      nextRoster[idxA] = nextRoster[idxB];
      nextRoster[idxB] = tmp;
      room.updatedAt = now;
      room[sideKey] = { ...mine, roster: nextRoster, updatedAt: now };
      this.saveRoom(room);
      this.broadcastRoom(room, sourceWs);
      return { status: 200, payload: { ok: true, room: computeRoomView(room) } };
    }

    // 4. Backward-compatible sync_side (with team_prime:* preserved!)
    if (action === 'sync_side') {
      const prevRoster = sanitizeRoster(mine.roster, rSize);
      const nextRoster = sanitizeRoster(body.roster, rSize);
      const seenMine = new Set();
      const prevMap = new Map();
      for (const p of prevRoster) if (p) prevMap.set(p.id, p.ver);
      const nextMap = new Map();
      for (const next of nextRoster) {
        if (!next) continue;
        if (seenMine.has(next.id)) {
          return { status: 400, payload: { error: 'Duplicate player within same roster', duplicateId: next.id, room: computeRoomView(room) } };
        }
        seenMine.add(next.id);
        nextMap.set(next.id, next.ver);
      }
      for (const [pid, pver] of prevMap.entries()) {
        if (!nextMap.has(pid) || nextMap.get(pid) !== pver) {
          return { status: 409, payload: { error: 'Locked draft player cannot be altered or removed', room: computeRoomView(room) } };
        }
      }
      let newAdded = 0;
      for (const pid of nextMap.keys()) if (!prevMap.has(pid)) newAdded++;
      if (newAdded > 1) {
        return { status: 400, payload: { error: 'Only one player may be drafted per sync', room: computeRoomView(room) } };
      }
      if (newAdded > 0 && room.turnMode === 'alternating') {
        const curTurn = computeTurn(room.turnMode, room.sideA?.roster, room.sideB?.roster, rSize);
        if (curTurn !== (isA ? 'A' : 'B')) {
          return { status: 409, payload: { error: 'Not your turn to draft', turn: curTurn, room: computeRoomView(room) } };
        }
      }
      const oppIds = new Set((opp?.roster || []).filter(Boolean).map((x) => x.id));
      for (const pick of nextRoster) {
        if (pick && oppIds.has(pick.id)) {
          return { status: 409, payload: { error: 'Player already drafted by opponent', duplicateId: pick.id, room: computeRoomView(room) } };
        }
      }
      const prevRr = Number.isFinite(mine.rerollsLeft) ? mine.rerollsLeft : 1;
      const reqRr = body.rerollsLeft !== undefined
        ? Math.floor(clampFinite(body.rerollsLeft, 0, prevRr, prevRr))
        : prevRr;
      room.updatedAt = now;
      room[sideKey] = {
        ...mine,
        name: body.name ? sanitizeName(body.name, mine.name) : mine.name,
        roster: nextRoster,
        spin: body.spin !== undefined ? sanitizeSpin(body.spin) : mine.spin,
        rerollsLeft: reqRr,
        updatedAt: now,
      };
      this.saveRoom(room);
      this.broadcastRoom(room, sourceWs);
      return { status: 200, payload: { ok: true, room: computeRoomView(room) } };
    }

    if (action === 'update_meta' || action === 'rematch') {
      room.fitWeight = body.fitWeight !== undefined ? clampFinite(body.fitWeight, 0.10, 0.45, room.fitWeight) : room.fitWeight;
      room.ruleset = VALID_RULESETS.has(body.ruleset) ? body.ruleset : room.ruleset;
      room.mode = body.mode === 'team_year' || body.mode === 'franchise' ? body.mode : room.mode;
      room.turnMode = body.turnMode === 'alternating' || body.turnMode === 'simultaneous' ? body.turnMode : room.turnMode;
      room.updatedAt = now;
      if (action === 'rematch') {
        const cntA = (room.sideA?.roster || []).filter(Boolean).length;
        const cntB = (room.sideB?.roster || []).filter(Boolean).length;
        const bothDone = cntA >= rSize && cntB >= rSize;
        const soloHost = !room.sideB?.joined || (cntA === 0 && cntB === 0);
        if (!bothDone && !soloHost) {
          return { status: 409, payload: { error: `Rematch available once both ${rSize}-man lineups finish`, room: computeRoomView(room) } };
        }
        const remRr = defaultRerolls(room.mode, rSize);
        const emptyR = Array.from({ length: rSize }, () => null);
        room.seed = genSeed();
        room.rematchCount = (room.rematchCount || 0) + 1;
        room.sideA = { ...room.sideA, roster: emptyR.slice(), spin: null, rerollsLeft: remRr, updatedAt: now };
        room.sideB = { ...room.sideB, roster: emptyR.slice(), spin: null, rerollsLeft: remRr, updatedAt: now };
      }
      this.saveRoom(room);
      this.broadcastRoom(room, sourceWs);
      return { status: 200, payload: { ok: true, room: computeRoomView(room) } };
    }

    return { status: 400, payload: { error: `Unknown action: ${action}` } };
  }

  async fetch(request) {
    const url = new URL(request.url);

    // 1. Real-Time WebSocket Upgrade (Hibernation API — persistent 1-hop push!)
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const room = this.loadRoom();
      if (!room) return jsonResp({ error: 'Room not found or expired' }, 404);
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      const token = url.searchParams.get('token') || '';
      const side = safeTokenEq(token, room.sideA?.token) ? 'A' : (safeTokenEq(token, room.sideB?.token) ? 'B' : 'spectator');
      this.ctx.acceptWebSocket(server, [side]);
      server.serializeAttachment({ side, token });
      try {
        server.send(JSON.stringify({ type: 'room_update', room: computeRoomView(room) }));
      } catch { /* ignore */ }
      return new Response(null, { status: 101, webSocket: client });
    }

    if (request.method === 'GET') {
      const room = this.loadRoom();
      if (!room) return jsonResp({ error: 'Room not found or expired' }, 404);
      const view = computeRoomView(room);
      const since = Number(url.searchParams.get('since') || 0);
      if (Number.isFinite(since) && since > 0 && view.updatedAt <= since) {
        return jsonResp({ ok: true, unchanged: true, updatedAt: view.updatedAt, ws: true });
      }
      return jsonResp({ ok: true, room: view, ws: true });
    }

    if (request.method === 'POST') {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResp({ error: 'Invalid JSON payload' }, 400);
      }
      const res = this.applyAction(body, null);
      return jsonResp(res.payload, res.status);
    }

    return jsonResp({ error: 'Method not allowed' }, 405);
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > MAX_BODY_BYTES) return;
    let msg;
    try {
      msg = JSON.parse(message);
    } catch {
      return;
    }
    if (msg.type === 'ping') {
      try { ws.send(JSON.stringify({ type: 'pong', t: msg.t || Date.now(), s: Date.now() })); } catch { /* ignore */ }
      return;
    }
    if (msg.type === 'action' && msg.payload && typeof msg.payload === 'object') {
      const att = ws.deserializeAttachment() || {};
      const payload = { ...msg.payload };
      if (!payload.token && att.token) payload.token = att.token;
      const res = this.applyAction(payload, ws);
      try {
        ws.send(JSON.stringify({
          type: 'ack',
          reqId: msg.reqId || '',
          status: res.status,
          ok: res.status >= 200 && res.status < 300,
          data: res.payload,
        }));
      } catch { /* ignore */ }
    }
  }

  async webSocketClose(ws) {
    try { ws.close(1000, 'Closed'); } catch { /* ignore */ }
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const isWs = request.headers.get('Upgrade')?.toLowerCase() === 'websocket';

    if (isWs || request.method === 'GET') {
      const code = cleanCode(url.searchParams.get('code'));
      if (!code) {
        if (isWs) return jsonResp({ error: 'Missing room code for WebSocket' }, 400);
        return jsonResp({
          ok: true,
          available: true,
          ws: true,
          provider: 'cloudflare-durable-objects-ws',
        });
      }
      const stub = env.DRAFT_ROOMS.get(env.DRAFT_ROOMS.idFromName(code));
      return stub.fetch(request);
    }

    if (request.method !== 'POST') {
      return jsonResp({ error: 'Method not allowed' }, 405);
    }

    const contentLen = Number(request.headers.get('content-length') || 0);
    if (Number.isFinite(contentLen) && contentLen > MAX_BODY_BYTES) {
      return jsonResp({ error: 'Payload too large (max 8 KB)' }, 413);
    }
    let rawText;
    try {
      rawText = await request.text();
    } catch {
      return jsonResp({ error: 'Could not read request body' }, 400);
    }
    if (new TextEncoder().encode(rawText).length > MAX_BODY_BYTES) {
      return jsonResp({ error: 'Payload too large (max 8 KB)' }, 413);
    }
    let body;
    try {
      body = JSON.parse(rawText || '{}');
    } catch {
      return jsonResp({ error: 'Invalid JSON payload' }, 400);
    }

    if (body?.action === 'create') {
      for (let attempt = 0; attempt < 6; attempt++) {
        const code = genCode();
        const stub = env.DRAFT_ROOMS.get(env.DRAFT_ROOMS.idFromName(code));
        const resp = await stub.fetch(new Request(request.url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ...body, code }),
        }));
        if (resp.status !== 409) return resp;
      }
      return jsonResp({ error: 'Could not allocate unique room code, retry' }, 503);
    }

    const code = cleanCode(body?.code);
    if (!code) return jsonResp({ error: 'Missing valid room code' }, 400);
    const stub = env.DRAFT_ROOMS.get(env.DRAFT_ROOMS.idFromName(code));
    return stub.fetch(new Request(request.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: rawText,
    }));
  },
};
