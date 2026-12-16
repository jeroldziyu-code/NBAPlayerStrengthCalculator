/* Universal Deep-Link URL Hash Router for NBA PSI v3.0 (Unified 5-Pillar SPA)
 * - Canonical v3.0 Schema: `#v=<pillar>&tab=<subview>&player=<pid>&ptab=<tab>`
 *   Pillars: rankings | live | compare | arena | studio
 * - Zero collision with legacy `#v=sim&p=<preset>` (never uses `p=` for pillar!)
 * - 100% backward compatible with ALL legacy `/` hashes AND ALL legacy `/lab/` hashes
 *   (including `#v=draft&room=XXXX`, `#v=draft&chal=...`, `#v=player&id=...`, `#w=...`, bare aliases)
 */

import { encodeWeightsToHash } from './engine.js';
import { normalizeSlotEntry } from './sim5v5.js';

export const VALID_PILLARS = new Set(['rankings', 'live', 'compare', 'arena', 'studio']);

const PILLAR_DEFAULT_TAB = {
  rankings: 'alltime',
  live: 'briefing',
  compare: 'h2h',
  arena: 'draft',
  studio: 'weights',
};

const VALID_TABS = {
  rankings: new Set(['alltime', 'seasons', 'map', 'franchises', 'cohorts']),
  live: new Set(['briefing', 'awards', 'watch']),
  compare: new Set(['h2h', 'multi', 'blind']),
  arena: new Set(['draft', 'matchup', 'trade', 'season', 'dynasty']),
  studio: new Set(['weights', 'whatif', 'essays', 'rules']),
};

const VALID_PTABS = new Set(['overview', 'honors', 'twins', 'seasons']);

function encodeRosterSlots(roster) {
  return (roster || [])
    .slice(0, 8)
    .map((entry) => {
      const n = normalizeSlotEntry(entry);
      if (!n) return '';
      const v = n.ver && n.ver !== 'prime' ? `:${n.ver}` : '';
      return `${n.id}${v}`;
    })
    .join(',');
}

function decodeRosterSlots(raw) {
  if (!raw) return null;
  const parts = String(raw).split(',').slice(0, 8);
  if (parts.length < 5) return null;
  const out = parts.map((tok) => {
    if (!tok) return null;
    const [id, ver] = tok.split(':');
    if (!id || !/^[a-z0-9_]+$/i.test(id)) return null;
    const cleanVer = !ver ? 'prime' : (/^\d{4}$/.test(ver) ? Number(ver) : (ver === 'career' ? 'career' : 'prime'));
    return { id, ver: cleanVer };
  });
  while (out.length < 8) out.push(null);
  return out;
}

function encodeMultiSlots(slots) {
  return (slots || [])
    .slice(0, 4)
    .filter((s) => s && s.id)
    .map((s) => (s.ver && s.ver !== 'career' ? `${s.id}:${s.ver}` : s.id))
    .join(',');
}

function decodeMultiSlots(raw) {
  if (!raw) return null;
  const out = String(raw)
    .split(',')
    .slice(0, 4)
    .map((tok) => {
      const [id, ver] = tok.trim().split(':');
      if (!id || !/^[a-z0-9_]+$/i.test(id)) return null;
      const cleanVer = ver && /^\d{4}$/.test(ver) ? ver : 'career';
      return { id, ver: cleanVer };
    })
    .filter(Boolean);
  return out.length >= 2 ? out : null;
}

/**
 * Serialize active UI state into a compact, deterministic shareable URL hash.
 * Supports both unified v3.0 state (`state.pillar`) and legacy v1.5 test state (`state.activeView`).
 */
export function encodeRouteHash(state, defaults = null) {
  const params = new URLSearchParams();

  // Legacy v1.5 call compatibility (used by automated parity unit tests passing `{ activeView, dossierId }`)
  if (!state.pillar && state.activeView) {
    if (state.dossierId) {
      params.set('v', 'player');
      params.set('id', state.dossierId);
    } else if (state.activeView === 'compare') {
      params.set('v', 'compare');
      if (state.cmpA) params.set('a', state.cmpA);
      if (state.cmpB) params.set('b', state.cmpB);
    } else if (state.activeView === 'franchises') {
      const sub = state.franchiseSubtab || 'franchise';
      if (sub === 'drafts') {
        params.set('v', 'drafts');
        if (state.selectedDraftYear) params.set('dy', String(state.selectedDraftYear));
      } else if (sub === 'decades') {
        params.set('v', 'decades');
      } else {
        params.set('v', 'franchise');
        if (state.selectedFranchise) params.set('tm', state.selectedFranchise);
      }
    } else if (state.activeView === 'sim5v5') {
      const sim = state.sim5v5 || {};
      params.set('v', 'sim');
      const st = sim.subtab || 'matchup';
      if (st !== 'matchup') params.set('tab', st);
      if (st === 'matchup') {
        if (sim.activePreset) {
          params.set('p', sim.activePreset);
        } else {
          const ta = encodeRosterSlots(sim.teamA);
          const tb = encodeRosterSlots(sim.teamB);
          if (ta) params.set('ta', ta);
          if (tb) params.set('tb', tb);
        }
        if (sim.cap) params.set('cap', String(sim.cap));
      } else if (st === 'duo') {
        if (sim.duoAnchorId) params.set('anchor', sim.duoAnchorId);
        if (sim.duoAnchorVer && sim.duoAnchorVer !== 'prime') params.set('aver', String(sim.duoAnchorVer));
      } else {
        if (sim.leagueSource && sim.leagueSource !== 'year') params.set('ls', sim.leagueSource);
        else if (sim.leagueYear) params.set('ly', String(sim.leagueYear));
      }
      if (sim.ruleset && sim.ruleset !== 'neutral') params.set('rs', sim.ruleset);
    } else if (state.activeView === 'weightlab') {
      params.set('v', 'weightlab');
    } else if (state.activeView === 'whatif') {
      params.set('v', 'whatif');
      if (state.whatIf?.basePlayer?.id) params.set('clone', state.whatIf.basePlayer.id);
    } else if (state.activeView === 'rules') {
      params.set('v', 'rules');
    }
  } else {
    // Canonical v3.0 Unified 5-Pillar Hash Encoding
    const pillar = VALID_PILLARS.has(state.pillar) ? state.pillar : 'rankings';
    const rawTab = state.pillarTab?.[pillar] || PILLAR_DEFAULT_TAB[pillar];
    const tab = VALID_TABS[pillar]?.has(rawTab) ? rawTab : PILLAR_DEFAULT_TAB[pillar];

    if (pillar !== 'rankings' || tab !== 'alltime') {
      params.set('v', pillar);
    }
    if (tab !== PILLAR_DEFAULT_TAB[pillar]) {
      params.set('tab', tab);
    }

    if (pillar === 'rankings') {
      if (tab === 'franchises' && state.selectedFranchise) params.set('tm', state.selectedFranchise);
      if (tab === 'cohorts') {
        if (state.cohortSub === 'decades') params.set('sub', 'decades');
        else if (state.selectedDraftYear) params.set('dy', String(state.selectedDraftYear));
      }
      if (tab === 'map' && state.scatterPreset && state.scatterPreset !== 'mountain_river') {
        params.set('sp', state.scatterPreset);
      }
      if (tab === 'seasons' && state.seasonSort && state.seasonSort !== 'a') {
        params.set('ss', state.seasonSort);
      }
    } else if (pillar === 'live') {
      if (tab === 'watch' && state.liveWatchMode === 'title') params.set('sub', 'title');
    } else if (pillar === 'compare') {
      if (tab === 'h2h') {
        if (state.cmpA) params.set('a', state.cmpA);
        if (state.cmpB) params.set('b', state.cmpB);
      } else if (tab === 'multi' && state.multiSlots?.length) {
        const enc = encodeMultiSlots(state.multiSlots);
        if (enc) params.set('ids', enc);
      }
    } else if (pillar === 'arena') {
      if (tab === 'draft') {
        if (state.draft?.opponentMode === 'online' && state.draft?.roomCode) {
          params.set('room', state.draft.roomCode);
        }
      } else if (tab === 'matchup') {
        const sim = state.sim5v5 || {};
        if (sim.subtab === 'duo') {
          params.set('mode', 'duo');
          if (sim.duoAnchorId) params.set('anchor', sim.duoAnchorId);
          if (sim.duoAnchorVer && sim.duoAnchorVer !== 'prime') params.set('aver', String(sim.duoAnchorVer));
        } else {
          if (sim.activePreset) {
            params.set('p', sim.activePreset);
          } else {
            const ta = encodeRosterSlots(sim.teamA);
            const tb = encodeRosterSlots(sim.teamB);
            if (ta) params.set('ta', ta);
            if (tb) params.set('tb', tb);
          }
          if (sim.cap) params.set('cap', String(sim.cap));
        }
        if (sim.ruleset && sim.ruleset !== 'neutral') params.set('rs', sim.ruleset);
      } else if (tab === 'trade') {
        if (state.gmYear) params.set('gy', String(state.gmYear));
        if (state.tradeTeamA) params.set('ta', state.tradeTeamA);
        if (state.tradeTeamB) params.set('tb', state.tradeTeamB);
      } else if (tab === 'season') {
        const sim = state.sim5v5 || {};
        if (sim.subtab === 'bracket') params.set('mode', 'bracket');
        if (sim.leagueSource && sim.leagueSource !== 'year') params.set('ls', sim.leagueSource);
        else if (sim.leagueYear) params.set('ly', String(sim.leagueYear));
        if (sim.ruleset && sim.ruleset !== 'neutral') params.set('rs', sim.ruleset);
      } else if (tab === 'dynasty') {
        if (state.gmYear) params.set('gy', String(state.gmYear));
        if (state.dynasty?.focusTm) params.set('tm', state.dynasty.focusTm);
      }
    } else if (pillar === 'studio') {
      if (tab === 'whatif' && state.whatIf?.basePlayer?.id) {
        params.set('clone', state.whatIf.basePlayer.id);
      } else if (tab === 'essays' && state.essayId && state.essayId !== 'mountain') {
        params.set('e', state.essayId);
      }
    }

    // Orthogonal Universal Player Drawer overlay
    if (state.dossierId) {
      params.set('player', state.dossierId);
      const pt = state.dossierTab || 'overview';
      if (pt !== 'overview' && VALID_PTABS.has(pt)) params.set('ptab', pt);
      if (state.dossierExpanded) params.set('pfull', '1');
    }
  }

  if (state.scope && state.scope !== 'alltime') {
    params.set('sc', state.scope);
  }

  const liveEndYr = state.includeLive && state.db?.meta?.live?.season
    ? state.db.meta.live.season
    : (state.db?.meta?.completed_season || 2026);
  if (state.timeYear && state.timeYear < liveEndYr) {
    params.set('yr', String(state.timeYear));
  }

  if (defaults && state.weights) {
    const wHash = encodeWeightsToHash(state.weights, defaults);
    const wVal = wHash.startsWith('#w=') ? wHash.slice(3) : '';
    if (wVal && wVal !== 'e30') {
      params.set('w', wVal);
    }
  }

  const str = params.toString();
  return str ? `#${str}` : '';
}

/**
 * Parse ANY canonical v3.0 hash OR legacy `/` or `/lab/` hash into a unified route object.
 */
export function decodeRouteHash(hashStr) {
  if (!hashStr) return null;
  const clean = String(hashStr).replace(/^#/, '').trim();
  if (!clean) return null;

  const BARE_ALIASES = {
    rankings: 'v=rankings',
    leaderboard: 'v=rankings&tab=alltime',
    live: 'v=live',
    pulse: 'v=live&tab=briefing',
    compare: 'v=compare',
    arena: 'v=arena',
    draft: 'v=arena&tab=draft',
    sim5v5: 'v=sim',
    sim: 'v=sim',
    studio: 'v=studio',
    rules: 'v=rules',
    weightlab: 'v=weightlab',
    whatif: 'v=whatif',
    essays: 'v=studio&tab=essays',
    franchises: 'v=franchise',
    drafts: 'v=drafts',
    decades: 'v=decades',
    archive: 'v=rankings&tab=map',
    scout: 'v=compare&tab=multi',
    blind: 'v=compare&tab=blind',
    trade: 'v=arena&tab=trade',
    dynasty: 'v=arena&tab=dynasty',
  };
  const normalized = BARE_ALIASES[clean.toLowerCase()] || clean;
  const params = new URLSearchParams(normalized);
  const v = (params.get('v') || '').toLowerCase();
  const tabRaw = (params.get('tab') || '').toLowerCase();
  const subRaw = (params.get('sub') || '').toLowerCase();
  const modeRaw = (params.get('mode') || '').toLowerCase();
  const sc = params.get('sc');
  const yrRaw = params.get('yr');
  const yr = yrRaw && /^\d{4}$/.test(yrRaw) ? Number(yrRaw) : null;
  const gyRaw = params.get('gy');
  const gy = gyRaw && /^\d{4}$/.test(gyRaw) ? Number(gyRaw) : null;

  const route = {
    // Unified v3.0 fields
    pillar: null,
    tab: null,
    player: null,
    ptab: null,
    pfull: params.get('pfull') === '1',
    cohortSub: null,
    liveWatchMode: null,
    simMode: null,
    roomCode: null,
    draftRoom: null,
    challenge: null,
    draftChal: null,
    multiSlots: null,
    scatterPreset: null,
    seasonSort: null,
    gmYear: gy,
    tradeTeamA: null,
    tradeTeamB: null,
    essayId: null,
    // Backward-compatible legacy fields
    view: null,
    pid: null,
    cmpA: null,
    cmpB: null,
    franchise: null,
    franchiseSubtab: null,
    draftYear: null,
    simTab: null,
    simPreset: null,
    simTeamA: null,
    simTeamB: null,
    simCap: null,
    simRuleset: null,
    simDuoAnchor: null,
    simDuoVer: null,
    simLeagueSource: null,
    simLeagueYear: null,
    whatIfClone: null,
    scope: sc === 'postmerger' || sc === 'alltime' ? sc : null,
    timeYear: yr,
    hasCustomWeights: Boolean(params.get('w')),
  };

  // Universal orthogonal player drawer param
  const playerParam = params.get('player');
  if (playerParam && /^[a-z0-9_]+$/i.test(playerParam)) {
    route.player = playerParam;
    route.pid = playerParam;
  }
  const ptabParam = (params.get('ptab') || '').toLowerCase();
  if (VALID_PTABS.has(ptabParam)) route.ptab = ptabParam;

  // Room & Challenge deep links always route directly to Arena -> Spin-Draft 5v5
  const room = params.get('room');
  if (room && /^[A-Z0-9]{4,8}$/i.test(room.trim())) {
    const cleanRoom = room.trim().toUpperCase();
    route.roomCode = cleanRoom;
    route.draftRoom = cleanRoom;
    route.pillar = 'arena';
    route.tab = 'draft';
  }
  const chal = params.get('chal');
  if (chal && /^[A-Za-z0-9_-]{20,600}$/.test(chal)) {
    route.challenge = chal;
    route.draftChal = chal;
    route.pillar = 'arena';
    route.tab = 'draft';
  }

  // Common shared query helpers
  const parseSimExtras = () => {
    const pr = params.get('p');
    if (pr) route.simPreset = pr;
    const ta = decodeRosterSlots(params.get('ta'));
    const tb = decodeRosterSlots(params.get('tb'));
    if (ta) route.simTeamA = ta;
    if (tb) route.simTeamB = tb;
    const cap = params.get('cap');
    if (cap && /^\d+$/.test(cap)) route.simCap = Number(cap);
    const rs = params.get('rs');
    if (['neutral', 'physical90s', 'pace2020s'].includes(rs)) route.simRuleset = rs;
    const anc = params.get('anchor');
    if (anc && /^[a-z0-9_]+$/i.test(anc)) route.simDuoAnchor = anc;
    const aver = params.get('aver');
    if (aver) route.simDuoVer = /^\d{4}$/.test(aver) ? Number(aver) : aver;
    const ls = params.get('ls');
    if (['year', 'dynasties16', 'franchises16', 'decades8'].includes(ls)) route.simLeagueSource = ls;
    const ly = params.get('ly');
    if (ly && /^\d{4}$/.test(ly)) route.simLeagueYear = Number(ly);
  };

  if (route.roomCode || route.challenge) {
    return route;
  }

  // Canonical v3.0 Pillars
  if (v === 'rankings' || v === 'leaderboard') {
    route.pillar = 'rankings';
    route.view = 'leaderboard';
    route.tab = VALID_TABS.rankings.has(tabRaw) ? tabRaw : 'alltime';
    const tm = params.get('tm');
    if (tm && /^[A-Z]{2,4}$/i.test(tm)) route.franchise = tm.toUpperCase();
    const dy = params.get('dy');
    if (dy && /^\d{4}$/.test(dy)) route.draftYear = Number(dy);
    if (subRaw === 'decades' || subRaw === 'drafts') route.cohortSub = subRaw;
    const sp = params.get('sp');
    if (sp) route.scatterPreset = sp;
    const ss = params.get('ss');
    if (ss) route.seasonSort = ss;
  } else if (v === 'live' || v === 'pulse') {
    route.pillar = 'live';
    if (tabRaw === 'awards') route.tab = 'awards';
    else if (tabRaw === 'watch' || tabRaw === 'milestones' || tabRaw === 'title') {
      route.tab = 'watch';
      route.liveWatchMode = tabRaw === 'title' ? 'title' : (subRaw === 'title' ? 'title' : 'milestones');
    } else {
      route.tab = 'briefing';
    }
  } else if (v === 'compare') {
    route.pillar = 'compare';
    route.view = 'compare';
    const ids = decodeMultiSlots(params.get('ids'));
    if (ids) route.multiSlots = ids;
    if (tabRaw === 'multi' || (ids && !tabRaw)) route.tab = 'multi';
    else if (tabRaw === 'blind') route.tab = 'blind';
    else route.tab = 'h2h';
    const a = params.get('a');
    const b = params.get('b');
    if (a && /^[a-z0-9_]+$/i.test(a)) route.cmpA = a;
    if (b && /^[a-z0-9_]+$/i.test(b)) route.cmpB = b;
  } else if (v === 'arena') {
    route.pillar = 'arena';
    route.tab = VALID_TABS.arena.has(tabRaw) ? tabRaw : 'draft';
    if (route.tab === 'matchup') {
      route.view = 'sim5v5';
      route.simTab = modeRaw === 'duo' ? 'duo' : 'matchup';
      route.simMode = route.simTab;
      parseSimExtras();
    } else if (route.tab === 'season') {
      route.view = 'sim5v5';
      route.simTab = modeRaw === 'bracket' ? 'bracket' : 'season';
      route.simMode = route.simTab;
      parseSimExtras();
    } else if (route.tab === 'trade' || route.tab === 'dynasty') {
      if (!route.gmYear && yr) route.gmYear = yr;
      const ta = params.get('ta');
      const tb = params.get('tb');
      const tm = params.get('tm');
      if (ta && /^[A-Z]{2,4}$/i.test(ta)) route.tradeTeamA = ta.toUpperCase();
      if (tb && /^[A-Z]{2,4}$/i.test(tb)) route.tradeTeamB = tb.toUpperCase();
      if (tm && /^[A-Z]{2,4}$/i.test(tm)) route.tradeTeamA = tm.toUpperCase();
    }
  } else if (v === 'studio') {
    route.pillar = 'studio';
    route.tab = VALID_TABS.studio.has(tabRaw) ? tabRaw : 'weights';
    if (route.tab === 'weights') route.view = 'weightlab';
    else if (route.tab === 'whatif') {
      route.view = 'whatif';
      const cl = params.get('clone') || params.get('id');
      if (cl && /^[a-z0-9_]+$/i.test(cl)) route.whatIfClone = cl;
    } else if (route.tab === 'essays') {
      const e = params.get('e');
      if (['mountain', 'solo', 'prime'].includes(e)) route.essayId = e;
    } else if (route.tab === 'rules') {
      route.view = 'rules';
    }
  } else if (v === 'player') {
    const id = params.get('id');
    if (id && /^[a-z0-9_]+$/i.test(id)) {
      route.pillar = 'rankings';
      route.tab = 'alltime';
      route.view = 'leaderboard';
      route.player = id;
      route.pid = id;
      if (!route.ptab) route.ptab = 'overview';
    }
  } else if (v === 'franchise') {
    route.pillar = 'rankings';
    route.tab = 'franchises';
    route.view = 'franchises';
    route.franchiseSubtab = 'franchise';
    const tm = params.get('tm');
    if (tm && /^[A-Z]{2,4}$/i.test(tm)) route.franchise = tm.toUpperCase();
  } else if (v === 'drafts') {
    route.pillar = 'rankings';
    route.tab = 'cohorts';
    route.cohortSub = 'drafts';
    route.view = 'franchises';
    route.franchiseSubtab = 'drafts';
    const dy = params.get('dy');
    if (dy && /^\d{4}$/.test(dy)) route.draftYear = Number(dy);
  } else if (v === 'decades') {
    route.pillar = 'rankings';
    route.tab = 'cohorts';
    route.cohortSub = 'decades';
    route.view = 'franchises';
    route.franchiseSubtab = 'decades';
  } else if (v === 'archive') {
    route.pillar = 'rankings';
    route.tab = tabRaw === 'seasons' ? 'seasons' : 'map';
    const sp = params.get('sp');
    if (sp) route.scatterPreset = sp;
    const ss = params.get('ss');
    if (ss) route.seasonSort = ss;
  } else if (v === 'scout') {
    if (tabRaw === 'multi') {
      route.pillar = 'compare';
      route.tab = 'multi';
      const ids = decodeMultiSlots(params.get('ids'));
      if (ids) route.multiSlots = ids;
    } else if (tabRaw === 'blind') {
      route.pillar = 'compare';
      route.tab = 'blind';
    } else {
      route.pillar = 'rankings';
      route.tab = 'alltime';
      const id = params.get('id') || params.get('pid');
      if (id && /^[a-z0-9_]+$/i.test(id)) {
        route.player = id;
        route.pid = id;
        route.ptab = 'twins';
      }
    }
  } else if (v === 'draft') {
    route.pillar = 'arena';
    route.tab = 'draft';
  } else if (v === 'gm') {
    route.pillar = 'arena';
    route.tab = tabRaw === 'trade' ? 'trade' : tabRaw === 'dynasty' ? 'dynasty' : 'draft';
    if (!route.gmYear && yr) route.gmYear = yr;
    const ta = params.get('ta');
    const tb = params.get('tb');
    if (ta && /^[A-Z]{2,4}$/i.test(ta)) route.tradeTeamA = ta.toUpperCase();
    if (tb && /^[A-Z]{2,4}$/i.test(tb)) route.tradeTeamB = tb.toUpperCase();
  } else if (v === 'sim') {
    route.pillar = 'arena';
    route.view = 'sim5v5';
    const st = ['matchup', 'duo', 'bracket', 'season'].includes(tabRaw) ? tabRaw : 'matchup';
    route.simTab = st;
    route.tab = (st === 'season' || st === 'bracket') ? 'season' : 'matchup';
    route.simMode = st;
    parseSimExtras();
  } else if (v === 'weightlab') {
    route.pillar = 'studio';
    route.tab = 'weights';
    route.view = 'weightlab';
  } else if (v === 'whatif') {
    route.pillar = 'studio';
    route.tab = 'whatif';
    route.view = 'whatif';
    const cl = params.get('clone') || params.get('id');
    if (cl && /^[a-z0-9_]+$/i.test(cl)) route.whatIfClone = cl;
  } else if (v === 'essays') {
    route.pillar = 'studio';
    route.tab = 'essays';
    const e = params.get('e');
    if (['mountain', 'solo', 'prime'].includes(e)) route.essayId = e;
  } else if (v === 'rules') {
    route.pillar = 'studio';
    route.tab = 'rules';
    route.view = 'rules';
  }

  return route;
}

export function buildShareableUrl(state, defaults = null) {
  const hash = encodeRouteHash(state, defaults);
  if (typeof window === 'undefined') return hash;
  const search = window.location.search || '';
  return `${window.location.origin}${window.location.pathname}${search}${hash}`;
}
