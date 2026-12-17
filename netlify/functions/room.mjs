/* Netlify Functions v2 — Real-Time 2-Player Spin-Draft 5v5 PK Room Relay (/api/room)
 * Storage: Strongly consistent Netlify Blobs using a SINGLE JSON blob per room (`rooms/<CODE>`)
 * with ETag optimistic concurrency (`getWithMetadata` + `onlyIfMatch` retry loop):
 *  - Eliminates lost-seat `join` races and cross-team duplicate TOCTOU deadlocks
 *  - Cuts Netlify Blobs read operations 3x per poll (3 blobs -> 1 blob)
 *  - Enforces server-side turn ownership, intra-roster uniqueness, monotonic locked slots,
 *    non-forged reroll counts, `Number.isFinite` clamping, `timingSafeEqual` token auth,
 *    deploy-context store isolation, and an 8 KB request body cap.
 */

import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';

const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 8192;
const MAX_CAS_RETRIES = 4;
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

function getRoomStore() {
  const ctx =
    globalThis.Netlify?.context?.deploy?.context ||
    (typeof process !== 'undefined' ? process.env?.CONTEXT : '') ||
    'production';
  const name = ctx === 'production' ? 'psi-draft-rooms' : 'psi-draft-rooms-preview';
  return getStore({ name, consistency: 'strong' });
}

function genCode() {
  let out = '';
  const bytes = crypto.randomBytes(4);
  for (let i = 0; i < 4; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function genToken() {
  return crypto.randomBytes(16).toString('hex');
}

function safeTokenEq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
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
  if (turnMode === 'alternating') {
    return cntA <= cntB ? 'A' : 'B';
  }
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

async function loadRoomEntry(store, code) {
  const key = `rooms/${code}`;
  const entry = await store.getWithMetadata(key, { type: 'json' });
  if (!entry || !entry.data) return null;
  if (entry.data.expiresAt && entry.data.expiresAt < Date.now()) {
    await store.delete(key).catch(() => {});
    return null;
  }
  return { key, room: entry.data, etag: entry.etag };
}

async function mutateRoomCas(store, code, mutator) {
  for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
    const loaded = await loadRoomEntry(store, code);
    if (!loaded) return { status: 404, payload: { error: 'Room not found or expired' } };

    const outcome = mutator(loaded.room);
    if (!outcome.mutate) {
      return { status: outcome.status || 200, payload: outcome.payload };
    }
    const writeRes = await store.setJSON(loaded.key, outcome.nextRoom, { onlyIfMatch: loaded.etag });
    if (writeRes?.modified) {
      return { status: outcome.status || 200, payload: outcome.payload };
    }
  }
  return { status: 409, payload: { error: 'Concurrent room update conflict, please retry' } };
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const store = getRoomStore();
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const code = cleanCode(url.searchParams.get('code'));
    if (!code) return jsonResp({ ok: true, available: true, provider: 'netlify-blobs-cas' });
    const loaded = await loadRoomEntry(store, code);
    if (!loaded) return jsonResp({ error: 'Room not found or expired' }, 404);
    const view = computeRoomView(loaded.room);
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
  if (Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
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
        seed: crypto.randomInt(1, 1_000_000_000),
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
      const res = await store.setJSON(`rooms/${code}`, room, { onlyIfNew: true });
      if (res?.modified) {
        return jsonResp({ ok: true, code, side: 'A', token: tokenA, room: computeRoomView(room) });
      }
    }
    return jsonResp({ error: 'Could not allocate unique room code, retry' }, 503);
  }

  const code = cleanCode(body?.code);
  if (!code) return jsonResp({ error: 'Missing valid room code' }, 400);

  if (action === 'join') {
    const reqTok = String(body.token || '');
    const res = await mutateRoomCas(store, code, (room) => {
      if (safeTokenEq(reqTok, room.sideA?.token)) {
        return { mutate: false, payload: { ok: true, code, side: 'A', token: reqTok, room: computeRoomView(room) } };
      }
      if (safeTokenEq(reqTok, room.sideB?.token)) {
        return { mutate: false, payload: { ok: true, code, side: 'B', token: reqTok, room: computeRoomView(room) } };
      }
      if (!room.sideB?.joined) {
        const now = Date.now();
        const tokenB = genToken();
        const rSize = room.rosterSize === 8 ? 8 : 5;
        const nextRoom = {
          ...room,
          updatedAt: now,
          sideB: {
            joined: true,
            token: tokenB,
            name: sanitizeName(body.name, 'Player B'),
            roster: Array.from({ length: rSize }, () => null),
            spin: null,
            rerollsLeft: defaultRerolls(room.mode, rSize),
            updatedAt: now,
          },
        };
        return {
          mutate: true,
          nextRoom,
          payload: { ok: true, code, side: 'B', token: tokenB, room: computeRoomView(nextRoom) },
        };
      }
      return { mutate: false, payload: { ok: true, code, side: 'spectator', token: '', room: computeRoomView(room) } };
    });
    return jsonResp(res.payload, res.status);
  }

  if (action === 'sync_side') {
    const reqTok = String(body.token || '');
    const res = await mutateRoomCas(store, code, (room) => {
      const isA = safeTokenEq(reqTok, room.sideA?.token);
      const isB = safeTokenEq(reqTok, room.sideB?.token);
      if (!isA && !isB) return { mutate: false, status: 403, payload: { error: 'Unauthorized room token' } };

      const sideKey = isA ? 'sideA' : 'sideB';
      const mine = room[sideKey];
      const opp = isA ? room.sideB : room.sideA;
      const rSize = room.rosterSize === 8 ? 8 : 5;
      const prevRoster = sanitizeRoster(mine.roster, rSize);
      const nextRoster = sanitizeRoster(body.roster, rSize);

      // 1. Intra-roster uniqueness & monotonic player-set guard (allows PG-C slot swaps, forbids removals/edits!)
      const seenMine = new Set();
      const prevMap = new Map();
      for (const p of prevRoster) {
        if (p) prevMap.set(p.id, p.ver);
      }
      const nextMap = new Map();
      for (const next of nextRoster) {
        if (!next) continue;
        if (seenMine.has(next.id)) {
          return {
            mutate: false,
            status: 400,
            payload: { error: 'Duplicate player within same roster', duplicateId: next.id, room: computeRoomView(room) },
          };
        }
        seenMine.add(next.id);
        nextMap.set(next.id, next.ver);
      }
      for (const [pid, pver] of prevMap.entries()) {
        if (!nextMap.has(pid) || nextMap.get(pid) !== pver) {
          return {
            mutate: false,
            status: 409,
            payload: { error: 'Locked draft player cannot be altered or removed', room: computeRoomView(room) },
          };
        }
      }
      let newAdded = 0;
      for (const pid of nextMap.keys()) {
        if (!prevMap.has(pid)) newAdded++;
      }
      if (newAdded > 1) {
        return {
          mutate: false,
          status: 400,
          payload: { error: 'Only one player may be drafted per sync', room: computeRoomView(room) },
        };
      }

      // 2. Enforce alternating turn ownership when drafting a new player
      if (newAdded > 0 && room.turnMode === 'alternating') {
        const curTurn = computeTurn(room.turnMode, room.sideA?.roster, room.sideB?.roster, rSize);
        const mySideLetter = isA ? 'A' : 'B';
        if (curTurn !== mySideLetter) {
          return {
            mutate: false,
            status: 409,
            payload: { error: 'Not your turn to draft', turn: curTurn, room: computeRoomView(room) },
          };
        }
      }

      // 3. Atomic cross-team duplicate guard (inside single-blob CAS)
      const oppIds = new Set((opp?.roster || []).filter(Boolean).map((x) => x.id));
      for (const pick of nextRoster) {
        if (pick && oppIds.has(pick.id)) {
          return {
            mutate: false,
            status: 409,
            payload: {
              error: 'Player already drafted by opponent',
              duplicateId: pick.id,
              room: computeRoomView(room),
            },
          };
        }
      }

      // 4. Non-increasing reroll count (server prevents forged rerolls)
      const prevRerolls = Number.isFinite(mine.rerollsLeft) ? mine.rerollsLeft : 1;
      const reqRerolls = body.rerollsLeft !== undefined
        ? Math.floor(clampFinite(body.rerollsLeft, 0, prevRerolls, prevRerolls))
        : prevRerolls;

      const now = Date.now();
      const updatedMine = {
        ...mine,
        name: body.name ? sanitizeName(body.name, mine.name) : mine.name,
        roster: nextRoster,
        spin: body.spin !== undefined ? sanitizeSpin(body.spin) : mine.spin,
        rerollsLeft: reqRerolls,
        updatedAt: now,
      };
      const nextRoom = {
        ...room,
        updatedAt: now,
        [sideKey]: updatedMine,
      };
      return {
        mutate: true,
        nextRoom,
        payload: { ok: true, room: computeRoomView(nextRoom) },
      };
    });
    return jsonResp(res.payload, res.status);
  }

  if (action === 'update_meta' || action === 'rematch') {
    const reqTok = String(body.token || '');
    const res = await mutateRoomCas(store, code, (room) => {
      const isA = safeTokenEq(reqTok, room.sideA?.token);
      const isB = safeTokenEq(reqTok, room.sideB?.token);
      if (!isA && !isB) return { mutate: false, status: 403, payload: { error: 'Unauthorized room token' } };

      const now = Date.now();
      const nextRoom = {
        ...room,
        fitWeight: body.fitWeight !== undefined ? clampFinite(body.fitWeight, 0.10, 0.45, room.fitWeight) : room.fitWeight,
        ruleset: VALID_RULESETS.has(body.ruleset) ? body.ruleset : room.ruleset,
        mode: body.mode === 'team_year' || body.mode === 'franchise' ? body.mode : room.mode,
        turnMode: body.turnMode === 'alternating' || body.turnMode === 'simultaneous' ? body.turnMode : room.turnMode,
        updatedAt: now,
      };
      if (action === 'rematch') {
        const rSize = room.rosterSize === 8 ? 8 : 5;
        const cntA = (room.sideA?.roster || []).filter(Boolean).length;
        const cntB = (room.sideB?.roster || []).filter(Boolean).length;
        const bothDone = cntA >= rSize && cntB >= rSize;
        const soloHost = !room.sideB?.joined || (cntA === 0 && cntB === 0);
        if (!bothDone && !soloHost) {
          return {
            mutate: false,
            status: 409,
            payload: { error: `Rematch available once both ${rSize}-man lineups finish`, room: computeRoomView(room) },
          };
        }
        const remRerolls = defaultRerolls(nextRoom.mode, rSize);
        const emptyR = Array.from({ length: rSize }, () => null);
        nextRoom.seed = crypto.randomInt(1, 1_000_000_000);
        nextRoom.rematchCount = (room.rematchCount || 0) + 1;
        nextRoom.sideA = { ...room.sideA, roster: emptyR.slice(), spin: null, rerollsLeft: remRerolls, updatedAt: now };
        nextRoom.sideB = { ...room.sideB, roster: emptyR.slice(), spin: null, rerollsLeft: remRerolls, updatedAt: now };
      }
      return {
        mutate: true,
        nextRoom,
        payload: { ok: true, room: computeRoomView(nextRoom) },
      };
    });
    return jsonResp(res.payload, res.status);
  }

  return jsonResp({ error: 'Unknown action' }, 400);
};

export const config = {
  path: '/api/room',
  method: ['GET', 'POST'],
};
