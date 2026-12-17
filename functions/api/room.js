/* Cloudflare Pages Function — Real-Time 2-Player Spin-Draft 5v5 / 8-Man Room Relay (/api/room)
 * Native V8 / Web Crypto implementation (zero Node polyfills required).
 * Storage:
 *   - Uses Cloudflare KV namespace binding `env.NBA_ROOMS` when configured (24h auto-TTL, free 100k reads/day)
 *   - Gracefully falls back to isolate memory Map when deployed without a KV binding so zero-config deploys still work.
 * Security & Parity:
 *   - Full CORS headers for cross-platform Web + Android APK (Capacitor) + Windows EXE (Tauri) rooms
 *   - 8 KB request cap, constant-time token verification, monotonic locked draft slots (with PG-C/Bench swaps),
 *     cross-team duplicate guard, alternating turn ownership, non-forged reroll counts, and 5-man/8-man rematch.
 */

const ROOM_TTL_SEC = 24 * 60 * 60;
const ROOM_TTL_MS = ROOM_TTL_SEC * 1000;
const MAX_BODY_BYTES = 8192;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VALID_RULESETS = new Set(['neutral', 'physical90s', 'pace2020s']);

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

const MEM_STORE = new Map();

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

async function readRoom(env, code) {
  const key = `rooms/${code}`;
  let data = null;
  if (env?.NBA_ROOMS) {
    data = await env.NBA_ROOMS.get(key, { type: 'json' });
  } else {
    data = MEM_STORE.get(key) || null;
  }
  if (!data) return null;
  if (data.expiresAt && data.expiresAt < Date.now()) {
    if (env?.NBA_ROOMS) await env.NBA_ROOMS.delete(key).catch(() => {});
    else MEM_STORE.delete(key);
    return null;
  }
  return data;
}

async function writeRoom(env, code, room) {
  const key = `rooms/${code}`;
  if (env?.NBA_ROOMS) {
    await env.NBA_ROOMS.put(key, JSON.stringify(room), { expirationTtl: ROOM_TTL_SEC });
  } else {
    MEM_STORE.set(key, room);
  }
}

export async function onRequest(context) {
  const { request: req, env } = context;

  // Prefer Durable Objects Real-Time WebSocket Worker when Service Binding `ROOM_REALTIME` is attached!
  if (env?.ROOM_REALTIME) {
    return env.ROOM_REALTIME.fetch(req);
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(req.url);
  if (req.method === 'GET') {
    const code = cleanCode(url.searchParams.get('code'));
    if (!code) {
      return jsonResp({
        ok: true,
        available: true,
        provider: env?.NBA_ROOMS ? 'cloudflare-pages-kv' : 'cloudflare-pages-memory',
      });
    }
    const room = await readRoom(env, code);
    if (!room) return jsonResp({ error: 'Room not found or expired' }, 404);
    const view = computeRoomView(room);
    const since = Number(url.searchParams.get('since') || 0);
    if (Number.isFinite(since) && since > 0 && view.updatedAt <= since) {
      return jsonResp({ ok: true, unchanged: true, updatedAt: view.updatedAt });
    }
    return jsonResp({ ok: true, room: view });
  }

  if (req.method !== 'POST') {
    return jsonResp({ error: 'Method not allowed' }, 405);
  }

  const contentLen = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(contentLen) && contentLen > MAX_BODY_BYTES) {
    return jsonResp({ error: 'Payload too large (max 8 KB)' }, 413);
  }

  let rawText;
  try {
    rawText = await req.text();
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
  const action = String(body?.action || '');

  if (action === 'create') {
    const now = Date.now();
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = genCode();
      const existing = await readRoom(env, code);
      if (existing) continue;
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
      await writeRoom(env, code, room);
      return jsonResp({ ok: true, code, side: 'A', token: tokenA, room: computeRoomView(room) });
    }
    return jsonResp({ error: 'Could not allocate unique room code, retry' }, 503);
  }

  const code = cleanCode(body?.code);
  if (!code) return jsonResp({ error: 'Missing valid room code' }, 400);

  const room = await readRoom(env, code);
  if (!room) return jsonResp({ error: 'Room not found or expired' }, 404);

  if (action === 'join') {
    const reqTok = String(body.token || '');
    if (safeTokenEq(reqTok, room.sideA?.token)) {
      return jsonResp({ ok: true, code, side: 'A', token: reqTok, room: computeRoomView(room) });
    }
    if (safeTokenEq(reqTok, room.sideB?.token)) {
      return jsonResp({ ok: true, code, side: 'B', token: reqTok, room: computeRoomView(room) });
    }
    if (!room.sideB?.joined) {
      const now = Date.now();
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
      await writeRoom(env, code, room);
      return jsonResp({ ok: true, code, side: 'B', token: tokenB, room: computeRoomView(room) });
    }
    return jsonResp({ ok: true, code, side: 'spectator', token: '', room: computeRoomView(room) });
  }

  if (action === 'spin') {
    const reqTok = String(body.token || '');
    const isA = safeTokenEq(reqTok, room.sideA?.token);
    const isB = safeTokenEq(reqTok, room.sideB?.token);
    if (!isA && !isB) return jsonResp({ error: 'Unauthorized room token' }, 403);
    const sideKey = isA ? 'sideA' : 'sideB';
    const mine = room[sideKey];
    const prevRerolls = Number.isFinite(mine.rerollsLeft) ? mine.rerollsLeft : 1;
    const reqRerolls = body.rerollsLeft !== undefined
      ? Math.floor(clampFinite(body.rerollsLeft, 0, prevRerolls, prevRerolls))
      : prevRerolls;
    const now = Date.now();
    room.updatedAt = now;
    room[sideKey] = { ...mine, spin: sanitizeSpin(body.spin), rerollsLeft: reqRerolls, updatedAt: now };
    await writeRoom(env, code, room);
    return jsonResp({ ok: true, room: computeRoomView(room) });
  }

  if (action === 'pick') {
    const reqTok = String(body.token || '');
    const isA = safeTokenEq(reqTok, room.sideA?.token);
    const isB = safeTokenEq(reqTok, room.sideB?.token);
    if (!isA && !isB) return jsonResp({ error: 'Unauthorized room token' }, 403);
    const sideKey = isA ? 'sideA' : 'sideB';
    const mine = room[sideKey];
    const opp = isA ? room.sideB : room.sideA;
    const rSize = room.rosterSize === 8 ? 8 : 5;
    const slotIdx = Number(body.slotIdx);
    const pick = sanitizePickObj(body.pick);
    if (!Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx >= rSize || !pick) {
      return jsonResp({ error: 'Invalid slot index or player pick', room: computeRoomView(room) }, 400);
    }
    const prevRoster = sanitizeRoster(mine.roster, rSize);
    if (prevRoster[slotIdx]) {
      return jsonResp({ error: 'Target slot is already filled', room: computeRoomView(room) }, 409);
    }
    if (prevRoster.some((x) => x && x.id === pick.id)) {
      return jsonResp({ error: 'Duplicate player within same roster', duplicateId: pick.id, room: computeRoomView(room) }, 400);
    }
    if (room.turnMode === 'alternating') {
      const curTurn = computeTurn(room.turnMode, room.sideA?.roster, room.sideB?.roster, rSize);
      if (curTurn !== (isA ? 'A' : 'B')) {
        return jsonResp({ error: 'Not your turn to draft', turn: curTurn, room: computeRoomView(room) }, 409);
      }
    }
    const oppIds = new Set((opp?.roster || []).filter(Boolean).map((x) => x.id));
    if (oppIds.has(pick.id)) {
      return jsonResp({ error: 'Player already drafted by opponent', duplicateId: pick.id, room: computeRoomView(room) }, 409);
    }
    const nextRoster = prevRoster.slice();
    nextRoster[slotIdx] = pick;
    const prevRerolls = Number.isFinite(mine.rerollsLeft) ? mine.rerollsLeft : 1;
    const reqRerolls = body.rerollsLeft !== undefined
      ? Math.floor(clampFinite(body.rerollsLeft, 0, prevRerolls, prevRerolls))
      : prevRerolls;
    const now = Date.now();
    room.updatedAt = now;
    room[sideKey] = { ...mine, roster: nextRoster, spin: null, rerollsLeft: reqRerolls, updatedAt: now };
    await writeRoom(env, code, room);
    return jsonResp({ ok: true, room: computeRoomView(room) });
  }

  if (action === 'swap') {
    const reqTok = String(body.token || '');
    const isA = safeTokenEq(reqTok, room.sideA?.token);
    const isB = safeTokenEq(reqTok, room.sideB?.token);
    if (!isA && !isB) return jsonResp({ error: 'Unauthorized room token' }, 403);
    const sideKey = isA ? 'sideA' : 'sideB';
    const mine = room[sideKey];
    const rSize = room.rosterSize === 8 ? 8 : 5;
    const idxA = Number(body.idxA);
    const idxB = Number(body.idxB);
    if (!Number.isInteger(idxA) || !Number.isInteger(idxB) || idxA < 0 || idxA >= rSize || idxB < 0 || idxB >= rSize || idxA === idxB) {
      return jsonResp({ error: 'Invalid slot swap indices', room: computeRoomView(room) }, 400);
    }
    const nextRoster = sanitizeRoster(mine.roster, rSize);
    const tmp = nextRoster[idxA];
    nextRoster[idxA] = nextRoster[idxB];
    nextRoster[idxB] = tmp;
    const now = Date.now();
    room.updatedAt = now;
    room[sideKey] = { ...mine, roster: nextRoster, updatedAt: now };
    await writeRoom(env, code, room);
    return jsonResp({ ok: true, room: computeRoomView(room) });
  }

  if (action === 'sync_side') {
    const reqTok = String(body.token || '');
    const isA = safeTokenEq(reqTok, room.sideA?.token);
    const isB = safeTokenEq(reqTok, room.sideB?.token);
    if (!isA && !isB) return jsonResp({ error: 'Unauthorized room token' }, 403);

    const sideKey = isA ? 'sideA' : 'sideB';
    const mine = room[sideKey];
    const opp = isA ? room.sideB : room.sideA;
    const rSize = room.rosterSize === 8 ? 8 : 5;
    const prevRoster = sanitizeRoster(mine.roster, rSize);
    const nextRoster = sanitizeRoster(body.roster, rSize);

    const seenMine = new Set();
    const prevMap = new Map();
    for (const p of prevRoster) if (p) prevMap.set(p.id, p.ver);
    const nextMap = new Map();
    for (const next of nextRoster) {
      if (!next) continue;
      if (seenMine.has(next.id)) {
        return jsonResp({ error: 'Duplicate player within same roster', duplicateId: next.id, room: computeRoomView(room) }, 400);
      }
      seenMine.add(next.id);
      nextMap.set(next.id, next.ver);
    }
    for (const [pid, pver] of prevMap.entries()) {
      if (!nextMap.has(pid) || nextMap.get(pid) !== pver) {
        return jsonResp({ error: 'Locked draft player cannot be altered or removed', room: computeRoomView(room) }, 409);
      }
    }
    let newAdded = 0;
    for (const pid of nextMap.keys()) if (!prevMap.has(pid)) newAdded++;
    if (newAdded > 1) {
      return jsonResp({ error: 'Only one player may be drafted per sync', room: computeRoomView(room) }, 400);
    }

    if (newAdded > 0 && room.turnMode === 'alternating') {
      const curTurn = computeTurn(room.turnMode, room.sideA?.roster, room.sideB?.roster, rSize);
      const mySideLetter = isA ? 'A' : 'B';
      if (curTurn !== mySideLetter) {
        return jsonResp({ error: 'Not your turn to draft', turn: curTurn, room: computeRoomView(room) }, 409);
      }
    }

    const oppIds = new Set((opp?.roster || []).filter(Boolean).map((x) => x.id));
    for (const pick of nextRoster) {
      if (pick && oppIds.has(pick.id)) {
        return jsonResp({ error: 'Player already drafted by opponent', duplicateId: pick.id, room: computeRoomView(room) }, 409);
      }
    }

    const prevRerolls = Number.isFinite(mine.rerollsLeft) ? mine.rerollsLeft : 1;
    const reqRerolls = body.rerollsLeft !== undefined
      ? Math.floor(clampFinite(body.rerollsLeft, 0, prevRerolls, prevRerolls))
      : prevRerolls;

    const now = Date.now();
    room.updatedAt = now;
    room[sideKey] = {
      ...mine,
      name: body.name ? sanitizeName(body.name, mine.name) : mine.name,
      roster: nextRoster,
      spin: body.spin !== undefined ? sanitizeSpin(body.spin) : mine.spin,
      rerollsLeft: reqRerolls,
      updatedAt: now,
    };
    await writeRoom(env, code, room);
    return jsonResp({ ok: true, room: computeRoomView(room) });
  }

  if (action === 'update_meta' || action === 'rematch') {
    const reqTok = String(body.token || '');
    const isA = safeTokenEq(reqTok, room.sideA?.token);
    const isB = safeTokenEq(reqTok, room.sideB?.token);
    if (!isA && !isB) return jsonResp({ error: 'Unauthorized room token' }, 403);

    const now = Date.now();
    room.fitWeight = body.fitWeight !== undefined ? clampFinite(body.fitWeight, 0.10, 0.45, room.fitWeight) : room.fitWeight;
    room.ruleset = VALID_RULESETS.has(body.ruleset) ? body.ruleset : room.ruleset;
    room.mode = body.mode === 'team_year' || body.mode === 'franchise' ? body.mode : room.mode;
    room.turnMode = body.turnMode === 'alternating' || body.turnMode === 'simultaneous' ? body.turnMode : room.turnMode;
    room.updatedAt = now;

    if (action === 'rematch') {
      const rSize = room.rosterSize === 8 ? 8 : 5;
      const cntA = (room.sideA?.roster || []).filter(Boolean).length;
      const cntB = (room.sideB?.roster || []).filter(Boolean).length;
      const bothDone = cntA >= rSize && cntB >= rSize;
      const soloHost = !room.sideB?.joined || (cntA === 0 && cntB === 0);
      if (!bothDone && !soloHost) {
        return jsonResp({ error: `Rematch available once both ${rSize}-man lineups finish`, room: computeRoomView(room) }, 409);
      }
      const remRerolls = defaultRerolls(room.mode, rSize);
      const emptyR = Array.from({ length: rSize }, () => null);
      room.seed = genSeed();
      room.rematchCount = (room.rematchCount || 0) + 1;
      room.sideA = { ...room.sideA, roster: emptyR.slice(), spin: null, rerollsLeft: remRerolls, updatedAt: now };
      room.sideB = { ...room.sideB, roster: emptyR.slice(), spin: null, rerollsLeft: remRerolls, updatedAt: now };
    }
    await writeRoom(env, code, room);
    return jsonResp({ ok: true, room: computeRoomView(room) });
  }

  return jsonResp({ error: `Unknown action: ${action}` }, 400);
}
