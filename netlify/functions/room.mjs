/* Netlify Functions v2 — Real-Time 2-Player Spin-Draft 5v5 PK Room Relay (/api/room)
 * Storage: Strongly consistent Netlify Blobs with zero-contention per-side keys:
 *  - rooms/<CODE>/meta  (written once with onlyIfNew, 24h TTL)
 *  - rooms/<CODE>/sideA (written exclusively by Player A using tokenA)
 *  - rooms/<CODE>/sideB (written exclusively by Player B using tokenB)
 */

import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';

const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function jsonResp(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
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

function cleanCode(raw) {
  const s = String(raw || '').trim().toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(s) ? s : '';
}

function sanitizeName(raw, fallback) {
  const s = String(raw || '').trim().slice(0, 24);
  return s || fallback;
}

function sanitizeRoster(arr) {
  const out = [null, null, null, null, null];
  if (!Array.isArray(arr)) return out;
  for (let i = 0; i < 5; i++) {
    const x = arr[i];
    if (x && typeof x === 'object' && typeof x.id === 'string' && /^[a-z0-9_]+$/i.test(x.id)) {
      const ver = typeof x.ver === 'number'
        ? x.ver
        : (x.ver === 'career' ? 'career' : (/^\d{4}$/.test(String(x.ver || '')) ? Number(x.ver) : 'prime'));
      out[i] = { id: x.id, ver, tm: typeof x.tm === 'string' ? x.tm.slice(0, 6) : '' };
    }
  }
  return out;
}

function sanitizeSpin(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tm = typeof raw.tm === 'string' && /^[A-Z]{2,4}$/i.test(raw.tm) ? raw.tm.toUpperCase() : '';
  if (!tm) return null;
  const year = raw.year && Number.isInteger(Number(raw.year)) ? Number(raw.year) : null;
  return { tm, year, spinning: Boolean(raw.spinning) };
}

function publicSide(side) {
  if (!side) {
    return { joined: false, name: '', roster: [null, null, null, null, null], spin: null, rerollsLeft: 1, updatedAt: 0 };
  }
  return {
    joined: Boolean(side.joined),
    name: side.name || '',
    roster: sanitizeRoster(side.roster),
    spin: side.spin || null,
    rerollsLeft: Number.isFinite(side.rerollsLeft) ? side.rerollsLeft : 1,
    updatedAt: side.updatedAt || 0,
  };
}

function computeRoomView(meta, sideA, sideB) {
  const pubA = publicSide(sideA);
  const pubB = publicSide(sideB);
  const cntA = pubA.roster.filter(Boolean).length;
  const cntB = pubB.roster.filter(Boolean).length;
  let turn = 'both';
  if (meta.turnMode === 'alternating') {
    if (cntA >= 5 && cntB >= 5) turn = 'done';
    else if (cntA <= cntB) turn = 'A';
    else turn = 'B';
  } else if (cntA >= 5 && cntB >= 5) {
    turn = 'done';
  }
  return {
    code: meta.code,
    mode: meta.mode,
    turnMode: meta.turnMode,
    fitWeight: meta.fitWeight,
    ruleset: meta.ruleset,
    seed: meta.seed,
    rematchCount: meta.rematchCount || 0,
    turn,
    sideA: pubA,
    sideB: pubB,
    updatedAt: Math.max(meta.updatedAt || 0, pubA.updatedAt, pubB.updatedAt),
  };
}

async function loadRoom(store, code) {
  const [meta, sideA, sideB] = await Promise.all([
    store.get(`rooms/${code}/meta`, { type: 'json' }),
    store.get(`rooms/${code}/sideA`, { type: 'json' }),
    store.get(`rooms/${code}/sideB`, { type: 'json' }),
  ]);
  if (!meta) return null;
  if (meta.expiresAt && meta.expiresAt < Date.now()) {
    await Promise.all([
      store.delete(`rooms/${code}/meta`),
      store.delete(`rooms/${code}/sideA`),
      store.delete(`rooms/${code}/sideB`),
    ]).catch(() => {});
    return null;
  }
  return { meta, sideA, sideB };
}

export default async (req) => {
  const store = getStore({ name: 'psi-draft-rooms', consistency: 'strong' });
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const code = cleanCode(url.searchParams.get('code'));
    if (!code) return jsonResp({ ok: true, available: true, provider: 'netlify-blobs' });
    const loaded = await loadRoom(store, code);
    if (!loaded) return jsonResp({ error: 'Room not found or expired' }, 404);
    return jsonResp({ ok: true, room: computeRoomView(loaded.meta, loaded.sideA, loaded.sideB) });
  }

  if (req.method !== 'POST') {
    return jsonResp({ error: 'Method not allowed' }, 405);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return jsonResp({ error: 'Invalid JSON payload' }, 400);
  }
  const action = String(body?.action || '');

  if (action === 'create') {
    const now = Date.now();
    let code = '';
    for (let attempt = 0; attempt < 6; attempt++) {
      const cand = genCode();
      const meta = {
        code: cand,
        mode: body.mode === 'team_year' ? 'team_year' : 'franchise',
        turnMode: body.turnMode === 'alternating' ? 'alternating' : 'simultaneous',
        fitWeight: Math.max(0.10, Math.min(0.45, Number(body.fitWeight ?? 0.28))),
        ruleset: ['neutral', 'physical90s', 'pace2020s'].includes(body.ruleset) ? body.ruleset : 'neutral',
        seed: Math.floor(Math.random() * 1e9),
        rematchCount: 0,
        createdAt: now,
        updatedAt: now,
        expiresAt: now + ROOM_TTL_MS,
      };
      const res = await store.setJSON(`rooms/${cand}/meta`, meta, { onlyIfNew: true });
      if (res?.modified) {
        code = cand;
        const tokenA = genToken();
        const sideA = {
          joined: true,
          token: tokenA,
          name: sanitizeName(body.name, 'Player A'),
          roster: [null, null, null, null, null],
          spin: null,
          rerollsLeft: 1,
          updatedAt: now,
        };
        const sideB = {
          joined: false,
          token: '',
          name: '',
          roster: [null, null, null, null, null],
          spin: null,
          rerollsLeft: 1,
          updatedAt: now,
        };
        await Promise.all([
          store.setJSON(`rooms/${code}/sideA`, sideA),
          store.setJSON(`rooms/${code}/sideB`, sideB),
        ]);
        return jsonResp({ ok: true, code, side: 'A', token: tokenA, room: computeRoomView(meta, sideA, sideB) });
      }
    }
    return jsonResp({ error: 'Could not allocate unique room code, retry' }, 503);
  }

  const code = cleanCode(body?.code);
  if (!code) return jsonResp({ error: 'Missing valid room code' }, 400);
  const loaded = await loadRoom(store, code);
  if (!loaded) return jsonResp({ error: 'Room not found or expired' }, 404);
  const { meta, sideA, sideB } = loaded;

  if (action === 'join') {
    const reqTok = String(body.token || '');
    if (reqTok && sideA?.token === reqTok) {
      return jsonResp({ ok: true, code, side: 'A', token: reqTok, room: computeRoomView(meta, sideA, sideB) });
    }
    if (reqTok && sideB?.token === reqTok) {
      return jsonResp({ ok: true, code, side: 'B', token: reqTok, room: computeRoomView(meta, sideA, sideB) });
    }
    if (!sideB?.joined) {
      const tokenB = genToken();
      const nextB = {
        joined: true,
        token: tokenB,
        name: sanitizeName(body.name, 'Player B'),
        roster: [null, null, null, null, null],
        spin: null,
        rerollsLeft: 1,
        updatedAt: Date.now(),
      };
      await store.setJSON(`rooms/${code}/sideB`, nextB);
      return jsonResp({ ok: true, code, side: 'B', token: tokenB, room: computeRoomView(meta, sideA, nextB) });
    }
    return jsonResp({ ok: true, code, side: 'spectator', token: '', room: computeRoomView(meta, sideA, sideB) });
  }

  if (action === 'sync_side') {
    const reqTok = String(body.token || '');
    const isA = Boolean(reqTok && sideA?.token === reqTok);
    const isB = Boolean(reqTok && sideB?.token === reqTok);
    if (!isA && !isB) return jsonResp({ error: 'Unauthorized room token' }, 403);

    const mine = isA ? sideA : sideB;
    const opp = isA ? sideB : sideA;
    const nextRoster = sanitizeRoster(body.roster);

    // Prevent cross-team duplicate picks in live head-to-head rooms
    const oppIds = new Set((opp?.roster || []).filter(Boolean).map((x) => x.id));
    for (const pick of nextRoster) {
      if (pick && oppIds.has(pick.id)) {
        return jsonResp({
          error: 'Player already drafted by opponent',
          duplicateId: pick.id,
          room: computeRoomView(meta, sideA, sideB),
        }, 409);
      }
    }

    const updatedMine = {
      ...mine,
      name: body.name ? sanitizeName(body.name, mine.name) : mine.name,
      roster: nextRoster,
      spin: body.spin !== undefined ? sanitizeSpin(body.spin) : mine.spin,
      rerollsLeft: body.rerollsLeft !== undefined ? Math.max(0, Math.min(3, Number(body.rerollsLeft))) : mine.rerollsLeft,
      updatedAt: Date.now(),
    };
    const key = isA ? `rooms/${code}/sideA` : `rooms/${code}/sideB`;
    await store.setJSON(key, updatedMine);
    return jsonResp({
      ok: true,
      room: computeRoomView(meta, isA ? updatedMine : sideA, isB ? updatedMine : sideB),
    });
  }

  if (action === 'update_meta' || action === 'rematch') {
    const reqTok = String(body.token || '');
    if (!reqTok || (sideA?.token !== reqTok && sideB?.token !== reqTok)) {
      return jsonResp({ error: 'Unauthorized room token' }, 403);
    }
    const now = Date.now();
    const nextMeta = {
      ...meta,
      fitWeight: body.fitWeight !== undefined ? Math.max(0.10, Math.min(0.45, Number(body.fitWeight))) : meta.fitWeight,
      mode: body.mode === 'team_year' || body.mode === 'franchise' ? body.mode : meta.mode,
      turnMode: body.turnMode === 'alternating' || body.turnMode === 'simultaneous' ? body.turnMode : meta.turnMode,
      updatedAt: now,
    };
    if (action === 'rematch') {
      nextMeta.seed = Math.floor(Math.random() * 1e9);
      nextMeta.rematchCount = (meta.rematchCount || 0) + 1;
      const resetA = { ...sideA, roster: [null, null, null, null, null], spin: null, rerollsLeft: 1, updatedAt: now };
      const resetB = { ...sideB, roster: [null, null, null, null, null], spin: null, rerollsLeft: 1, updatedAt: now };
      await Promise.all([
        store.setJSON(`rooms/${code}/meta`, nextMeta),
        store.setJSON(`rooms/${code}/sideA`, resetA),
        store.setJSON(`rooms/${code}/sideB`, resetB),
      ]);
      return jsonResp({ ok: true, room: computeRoomView(nextMeta, resetA, resetB) });
    }
    await store.setJSON(`rooms/${code}/meta`, nextMeta);
    return jsonResp({ ok: true, room: computeRoomView(nextMeta, sideA, sideB) });
  }

  return jsonResp({ error: 'Unknown action' }, 400);
};

export const config = {
  path: '/api/room',
  method: ['GET', 'POST'],
};
