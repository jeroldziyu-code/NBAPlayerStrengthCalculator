/* Universal Deep-Link URL Router for NBA PSI Intelligence & Scenario Lab (/lab/) */

const VALID_VIEWS = new Set(['pulse', 'archive', 'scout', 'gm', 'essays']);

export function encodeLabHash(state) {
  const params = new URLSearchParams();
  const v = VALID_VIEWS.has(state.view) ? state.view : 'pulse';

  if (v === 'gm' && (state.gmTab || 'draft') === 'draft') {
    params.set('v', 'draft');
    if (state.draft?.opponentMode === 'online' && state.draft?.roomCode) {
      params.set('room', state.draft.roomCode);
    }
    return `#${params.toString()}`;
  }

  if (v !== 'pulse') params.set('v', v);

  if (v === 'pulse' && state.pulseTab && state.pulseTab !== 'overview') {
    params.set('tab', state.pulseTab);
  } else if (v === 'archive') {
    if (state.archiveTab && state.archiveTab !== 'scatter') params.set('tab', state.archiveTab);
    if (state.scatterPreset && state.scatterPreset !== 'mountain_river') params.set('sp', state.scatterPreset);
    if (state.seasonSort && state.seasonSort !== 'a') params.set('ss', state.seasonSort);
  } else if (v === 'scout') {
    if (state.scoutTab && state.scoutTab !== 'profile') params.set('tab', state.scoutTab);
    if (state.scoutTab === 'profile' && state.scoutId) params.set('id', state.scoutId);
    if (state.scoutTab === 'multi' && state.multiIds?.length) params.set('ids', state.multiIds.join(','));
  } else if (v === 'gm') {
    if (state.gmTab) params.set('tab', state.gmTab);
    if (state.gmYear) params.set('yr', String(state.gmYear));
    if (state.tradeTeamA) params.set('ta', state.tradeTeamA);
    if (state.tradeTeamB) params.set('tb', state.tradeTeamB);
  } else if (v === 'essays') {
    if (state.essayId && state.essayId !== 'mountain') params.set('e', state.essayId);
  }

  const s = params.toString();
  return s ? `#${s}` : '';
}

export function decodeLabHash(hashStr) {
  if (!hashStr) return {};
  const clean = String(hashStr).replace(/^#/, '').trim();
  if (!clean) return {};
  const p = new URLSearchParams(clean);
  const out = {};
  const v = p.get('v');
  if (v === 'draft') {
    out.view = 'gm';
    out.tab = 'draft';
  } else if (VALID_VIEWS.has(v)) {
    out.view = v;
  }
  const tab = p.get('tab');
  if (tab) out.tab = tab;
  const room = p.get('room');
  if (room && /^[A-Z0-9]{4,8}$/i.test(room.trim())) {
    out.roomCode = room.trim().toUpperCase();
    out.view = 'gm';
    out.tab = 'draft';
  }
  const chal = p.get('chal');
  if (chal && /^[A-Za-z0-9_-]{20,600}$/.test(chal)) {
    out.challenge = chal;
    out.view = 'gm';
    out.tab = 'draft';
  }
  const sp = p.get('sp');
  if (sp) out.scatterPreset = sp;
  const ss = p.get('ss');
  if (ss) out.seasonSort = ss;
  const id = p.get('id');
  if (id && /^[a-z0-9_]+$/i.test(id)) out.scoutId = id;
  const ids = p.get('ids');
  if (ids) {
    out.multiIds = ids.split(',').filter((x) => /^[a-z0-9_]+$/i.test(x)).slice(0, 4);
  }
  const yr = p.get('yr');
  if (yr && /^\d{4}$/.test(yr)) out.gmYear = Number(yr);
  const ta = p.get('ta');
  if (ta && /^[A-Z]{2,4}$/i.test(ta)) out.tradeTeamA = ta.toUpperCase();
  const tb = p.get('tb');
  if (tb && /^[A-Z]{2,4}$/i.test(tb)) out.tradeTeamB = tb.toUpperCase();
  const e = p.get('e');
  if (['mountain', 'solo', 'prime'].includes(e)) out.essayId = e;
  return out;
}

export function buildLabShareUrl(state) {
  const hash = encodeLabHash(state);
  if (typeof window === 'undefined') return hash;
  return `${window.location.origin}${window.location.pathname}${hash}`;
}
