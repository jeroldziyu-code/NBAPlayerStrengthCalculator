/* Universal Deep-Link URL Hash Router for NBA PSI v1.4
 * - 100% static client-side, zero-server-rewrite compatible (Netlify / GitHub Pages / WeChat H5)
 * - Backward compatible with legacy Weight Lab `#w=...` hashes
 * - Supports deep links to Player Dossiers, Head-to-Head Compare, Franchises/Drafts/Decades,
 *   Simulation Lab Matchups/Duo/Bracket/Season, Weight Lab, What-If Sandbox & Why PSI.
 */

import { encodeWeightsToHash } from './engine.js';
import { normalizeSlotEntry } from './sim5v5.js';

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

/**
 * Serialize the active UI state into a compact, deterministic shareable URL hash.
 */
export function encodeRouteHash(state, defaults = null) {
  const params = new URLSearchParams();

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
    // Only attach custom formula hash if non-empty diff (`e30` is `{}` in base64url)
    if (wVal && wVal !== 'e30') {
      params.set('w', wVal);
    }
  }

  const str = params.toString();
  return str ? `#${str}` : '';
}

/**
 * Parse a URL hash string into a structured initial navigation directive.
 */
export function decodeRouteHash(hashStr) {
  if (!hashStr) return null;
  const clean = String(hashStr).replace(/^#/, '').trim();
  if (!clean) return null;

  // Support bare section hash aliases (#compare, #sim5v5, #sim, #rules, #weightlab, #whatif, #franchises)
  const BARE_ALIASES = {
    leaderboard: 'v=leaderboard',
    compare: 'v=compare',
    sim5v5: 'v=sim',
    sim: 'v=sim',
    rules: 'v=rules',
    weightlab: 'v=weightlab',
    whatif: 'v=whatif',
    franchises: 'v=franchise',
    drafts: 'v=drafts',
    decades: 'v=decades',
  };
  const normalized = BARE_ALIASES[clean.toLowerCase()] || clean;
  const params = new URLSearchParams(normalized);
  const v = params.get('v') || '';
  const sc = params.get('sc');
  const yrRaw = params.get('yr');
  const yr = yrRaw && /^\d{4}$/.test(yrRaw) ? Number(yrRaw) : null;

  const route = {
    view: null,
    pid: null,
    cmpA: null,
    cmpB: null,
    franchise: null,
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

  if (v === 'player') {
    const id = params.get('id');
    if (id && /^[a-z0-9_]+$/i.test(id)) {
      route.view = 'leaderboard';
      route.pid = id;
    }
  } else if (v === 'compare') {
    route.view = 'compare';
    const a = params.get('a');
    const b = params.get('b');
    if (a && /^[a-z0-9_]+$/i.test(a)) route.cmpA = a;
    if (b && /^[a-z0-9_]+$/i.test(b)) route.cmpB = b;
  } else if (v === 'franchise') {
    route.view = 'franchises';
    route.franchiseSubtab = 'franchise';
    const tm = params.get('tm');
    if (tm && /^[A-Z]{2,4}$/i.test(tm)) route.franchise = tm.toUpperCase();
  } else if (v === 'drafts') {
    route.view = 'franchises';
    route.franchiseSubtab = 'drafts';
    const dy = params.get('dy');
    if (dy && /^\d{4}$/.test(dy)) route.draftYear = Number(dy);
  } else if (v === 'decades') {
    route.view = 'franchises';
    route.franchiseSubtab = 'decades';
  } else if (v === 'sim') {
    route.view = 'sim5v5';
    const tab = params.get('tab');
    route.simTab = ['matchup', 'duo', 'bracket', 'season'].includes(tab) ? tab : 'matchup';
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
  } else if (v === 'weightlab') {
    route.view = 'weightlab';
  } else if (v === 'whatif') {
    route.view = 'whatif';
    const cl = params.get('clone');
    if (cl && /^[a-z0-9_]+$/i.test(cl)) route.whatIfClone = cl;
  } else if (v === 'rules') {
    route.view = 'rules';
  }

  return route;
}

export function buildShareableUrl(state, defaults = null) {
  const hash = encodeRouteHash(state, defaults);
  if (typeof window === 'undefined') return hash;
  return `${window.location.origin}${window.location.pathname}${hash}`;
}
