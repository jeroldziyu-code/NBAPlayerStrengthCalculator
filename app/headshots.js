/* Shared Real NBA/ABA Player Headshot Engine (v2.4 — Exhaustive Multi-Era Per-Team & Per-Year Matching)
 *
 * Cascading Multi-Tier Passport/ID Portrait Resolver (1947–2027):
 *   Tier 1A (Empirically Verified Official NBA CDN Seasonal Archive, 2015–16 through 2026–27):
 *     https://cdn.nba.com/headshots/nba/{teamId}/{seasonStartYear}/260x190/{snid}.png
 *     - Backed by build-time HEAD-verified `headshots.<hash>.json` covering 1,515+ players & 6,557+
 *       verified (year, team) tuples (stars AND obscure role players, incl. mid-season trades) with
 *       zero wasted 403 requests on 2016–2026 and automatic live lookup for 2026–27+.
 *   Tier 1B (Self-Hosted Verified Pre-2016 Multi-Team Studio WebP Archive, 2001–2015):
 *     assets/portraits/{bbref_id}/{CANON_TEAM}.webp
 *     - Covers multi-team legends AND journeyman role players prior to NBA's 2015–16 CDN folder launch
 *       (e.g., Shaq BOS/CLE/MIA/PHX + live LAL; LeBron MIA; KG BOS/BKN; Pierce BOS/BKN/WAS; Vince Carter
 *       TOR/NJN/ORL/PHX/DAL; Matt Barnes PHX/ORL/LAL/LAC; Derek Fisher GSW/LAL/DAL/OKC; etc.).
 *     - Same-origin static WebP: instant in Mainland China, zero external rate limits, and 100% CORS-safe
 *       for HTML5 <canvas> Share Cards!
 *   Tier 2 (Build-time Verified Non-Silhouette Official NBA Media-Day PNG):
 *     https://cdn.nba.com/headshots/nba/latest/260x190/{nid}.png
 *   Tier 3 (Universal 1947–2027 Historical Passport JPG incl. ABA & pre-merger legends, CORS ACAO: *):
 *     https://www.basketball-reference.com/req/202106291/images/headshots/{bbref_id}.jpg
 *   Tier 4 (Missing ancient/obscure player with no photo archive anywhere):
 *     Cleanly omits the portrait frame (.is-missing -> display: none), zero broken icons or gray silhouettes.
 *
 * Security / CSP Compliance:
 *   Uses ZERO inline `onerror="..."` attributes (strictly compatible with `script-src 'self'`).
 *   Registers a single capture-phase `document.addEventListener('error', ..., true)` listener.
 */

const NBA_TEAM_ID = {
  ATL: 1610612737,
  BOS: 1610612738,
  CLE: 1610612739,
  NOP: 1610612740,
  CHI: 1610612741,
  DAL: 1610612742,
  DEN: 1610612743,
  GSW: 1610612744,
  HOU: 1610612745,
  LAC: 1610612746,
  LAL: 1610612747,
  MIA: 1610612748,
  MIL: 1610612749,
  MIN: 1610612750,
  BKN: 1610612751,
  NYK: 1610612752,
  ORL: 1610612753,
  IND: 1610612754,
  PHI: 1610612755,
  PHX: 1610612756,
  POR: 1610612757,
  SAC: 1610612758,
  SAS: 1610612759,
  OKC: 1610612760,
  TOR: 1610612761,
  UTA: 1610612762,
  MEM: 1610612763,
  WAS: 1610612764,
  DET: 1610612765,
  CHA: 1610612766,
};

const FRANCHISE_CANON = {
  BRK: 'BKN', NJN: 'BKN', NYN: 'BKN', NYA: 'BKN', NJA: 'BKN',
  CHO: 'CHA', CHH: 'CHA',
  PHO: 'PHX',
  NOH: 'NOP', NOK: 'NOP',
  SEA: 'OKC',
  VAN: 'MEM',
  WSB: 'WAS', CAP: 'WAS', BAL: 'WAS', CHZ: 'WAS', CHP: 'WAS',
  SDC: 'LAC', BUF: 'LAC',
  KCK: 'SAC', KCO: 'SAC', CIN: 'SAC', ROC: 'SAC',
  NOJ: 'UTA',
  MNL: 'LAL',
  SYR: 'PHI',
  SFW: 'GSW', PHW: 'GSW',
  FTW: 'DET',
  STL: 'ATL', MLH: 'ATL', TRI: 'ATL',
  SDR: 'HOU',
  DNA: 'DEN', DNR: 'DEN',
  INA: 'IND',
  SAA: 'SAS', DLC: 'SAS', TEX: 'SAS',
};

// Official NBA CDN per-team/per-season portrait archive spans 2015-16 (y=2016) onward
const ARCHIVE_MIN_SEASON = 2016;
const ARCHIVE_MAX_SEASON = 2030;
const LIVE_UNVERIFIED_FLOOR = 2027;

const VALID_BBREF_RE = /^[a-z][a-z0-9]{2,15}$/i;

// Resolve local self-hosted portrait base URL cleanly from both `/` and `/lab/`
const LOCAL_PORTRAITS_BASE = (() => {
  try {
    return new URL('./assets/portraits/', import.meta.url).href;
  } catch {
    return 'assets/portraits/';
  }
})();

// Build-time verified multi-era headshot matrix loaded from chunks/headshots.<hash>.json
let HEADSHOT_MATRIX = null; // null = not yet loaded; object = { [pid]: { s?: [...], h?: [...], n?: number } }
const PARSED_HS_CACHE = new Map();

// Session-level failure caches so re-renders never flash broken images or repeat 404s
const FAILED_URLS = new Set();
const MISSING_PIDS = new Set();
const CANVAS_IMG_CACHE = new Map();

let _listenerInstalled = false;

function escAttr(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Register the build-time verified headshot matrix chunk (`{ v: 2, p: { ... } }`).
 * Safe to call multiple times; clears parsed caches automatically.
 */
export function registerHeadshotMatrix(matrixPayload) {
  const map = matrixPayload && typeof matrixPayload === 'object'
    ? (matrixPayload.p && typeof matrixPayload.p === 'object' ? matrixPayload.p : matrixPayload)
    : null;
  HEADSHOT_MATRIX = map;
  PARSED_HS_CACHE.clear();
}

export function getHeadshotMatrixStats() {
  if (!HEADSHOT_MATRIX) return { loaded: false, players: 0, seasonalTuples: 0, localPortraits: 0 };
  let seasonalTuples = 0;
  let localPortraits = 0;
  const keys = Object.keys(HEADSHOT_MATRIX);
  for (let i = 0; i < keys.length; i++) {
    const rec = HEADSHOT_MATRIX[keys[i]];
    if (Array.isArray(rec?.s)) seasonalTuples += rec.s.length;
    if (Array.isArray(rec?.h)) localPortraits += rec.h.length;
  }
  return { loaded: true, players: keys.length, seasonalTuples, localPortraits };
}

function getMatrixEntry(pid) {
  return (HEADSHOT_MATRIX && pid) ? (HEADSHOT_MATRIX[pid] || null) : null;
}

function getVerifiedSeasonalPairs(pid) {
  if (!HEADSHOT_MATRIX || !pid) return null; // null = matrix not loaded (legacy fallback mode)
  if (PARSED_HS_CACHE.has(pid)) return PARSED_HS_CACHE.get(pid);
  const raw = HEADSHOT_MATRIX[pid]?.s;
  const pairs = [];
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) {
      const code = String(raw[i] || '');
      if (code.length >= 4) {
        const yy = Number(code.slice(0, 2));
        const tm = code.slice(2).toUpperCase();
        if (Number.isInteger(yy) && NBA_TEAM_ID[tm]) {
          pairs.push({ yr: 2000 + yy, tm });
        }
      }
    }
  }
  PARSED_HS_CACHE.set(pid, pairs);
  return pairs;
}

function getLocalArchiveTeams(pid) {
  const rec = getMatrixEntry(pid);
  return Array.isArray(rec?.h) ? rec.h : [];
}

function localPortraitUrl(pid, canonTm) {
  if (!pid || !canonTm || !VALID_BBREF_RE.test(pid)) return '';
  return `${LOCAL_PORTRAITS_BASE}${pid}/${canonTm}.webp`;
}

export function isLocalPortraitUrl(url) {
  return typeof url === 'string' && url.includes('/assets/portraits/');
}

export function canonicalFranchiseOf(tmCode) {
  if (!tmCode) return '';
  const raw = String(tmCode).trim().toUpperCase();
  if (!raw) return '';
  const parts = raw.split('/').map((s) => s.trim()).filter((s) => s && !/^(TOT|\dTM)$/i.test(s));
  const code = parts.length ? parts[parts.length - 1] : raw;
  return FRANCHISE_CANON[code] || code;
}

export function resolveNbaTeamId(tmCode) {
  const canon = canonicalFranchiseOf(tmCode);
  return canon ? (NBA_TEAM_ID[canon] || null) : null;
}

function splitCanonicalTeams(tmStr) {
  if (!tmStr) return [];
  const raw = String(tmStr)
    .toUpperCase()
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && !/^(TOT|\dTM)$/i.test(s))
    .map((s) => FRANCHISE_CANON[s] || s);
  return [...new Set(raw)];
}

function seasonMatchesFranchise(tmStr, targetCanon) {
  if (!targetCanon) return false;
  return splitCanonicalTeams(tmStr).includes(targetCanon);
}

function hasRealSeasonForTeam(player, yr, targetCanon) {
  if (!player || !Number.isFinite(yr) || !targetCanon) return false;
  if (Array.isArray(player.s) && player.s.length) {
    return player.s.some((r) => Number(r?.[0]) === yr && seasonMatchesFranchise(r?.[2], targetCanon));
  }
  // Before Tier-2 seasons hydrate: only trust exact final-season team match
  const maxRealYr = Number(player._to || player.to || 0);
  return maxRealYr === yr && seasonMatchesFranchise(player.tm, targetCanon);
}

function seasonImpactScore(row) {
  const mp = Number(row?.[4] || 0);
  const rsZ = Number(row?.[12] || 0);
  return (rsZ + 2.5) * Math.sqrt(Math.max(100, mp));
}

function seasonalUrl(teamId, seasonEndYear, nid) {
  return `https://cdn.nba.com/headshots/nba/${teamId}/${seasonEndYear - 1}/260x190/${nid}.png`;
}

/**
 * Find the player's peak season end-year wearing `targetCanon` (using `player.s` when available).
 */
function findPeakYearForFranchise(player, targetCanon, yearLo = 1947, yearHi = 2035) {
  const seasons = player?.s;
  if (!Array.isArray(seasons) || !targetCanon) return null;
  const matched = seasons.filter((row) => {
    const y = Number(row?.[0]);
    return y >= yearLo && y <= yearHi && seasonMatchesFranchise(row?.[2], targetCanon);
  });
  if (!matched.length) return null;
  matched.sort((a, b) => {
    const sa = seasonImpactScore(a);
    const sb = seasonImpactScore(b);
    if (Math.abs(sb - sa) > 0.01) return sb - sa;
    return Number(b[0]) - Number(a[0]);
  });
  return Number(matched[0][0]);
}

/**
 * Find up to 2 best verified 2016+ NBA CDN archive years where `player` wore `targetCanon`.
 * Uses the empirically verified `HEADSHOT_MATRIX` when loaded (eliminating 403s on obscure/traded role players!),
 * and gracefully falls back to `player.s` when running standalone without the matrix chunk.
 */
function findTeamArchiveYears(
  id,
  player,
  targetCanon,
  preferYear = null,
  yearLo = ARCHIVE_MIN_SEASON,
  yearHi = ARCHIVE_MAX_SEASON
) {
  if (!targetCanon || !NBA_TEAM_ID[targetCanon]) return [];
  const lo = Math.max(ARCHIVE_MIN_SEASON, Number(yearLo) || ARCHIVE_MIN_SEASON);
  const hi = Math.min(ARCHIVE_MAX_SEASON, Number(yearHi) || ARCHIVE_MAX_SEASON);

  const verifiedPairs = getVerifiedSeasonalPairs(id);
  const seasons = Array.isArray(player?.s) ? player.s : [];
  const impactByYear = new Map();
  for (let i = 0; i < seasons.length; i++) {
    const r = seasons[i];
    const y = Number(r?.[0]);
    if (y >= lo && y <= hi) impactByYear.set(y, seasonImpactScore(r));
  }

  let candidateYears = [];
  if (verifiedPairs !== null) {
    // Matrix loaded: strictly use empirically verified (yr, tm) pairs for 2016..2026 + allow live >=2027
    for (let i = 0; i < verifiedPairs.length; i++) {
      const pair = verifiedPairs[i];
      if (pair.tm === targetCanon && pair.yr >= lo && pair.yr <= hi) {
        if (!candidateYears.includes(pair.yr)) candidateYears.push(pair.yr);
      }
    }
    for (let i = 0; i < seasons.length; i++) {
      const r = seasons[i];
      const y = Number(r?.[0]);
      if (y >= LIVE_UNVERIFIED_FLOOR && y >= lo && y <= hi && seasonMatchesFranchise(r?.[2], targetCanon)) {
        if (!candidateYears.includes(y)) candidateYears.push(y);
      }
    }
  } else {
    // Standalone fallback without matrix chunk
    for (let i = 0; i < seasons.length; i++) {
      const r = seasons[i];
      const y = Number(r?.[0]);
      if (y >= lo && y <= hi && seasonMatchesFranchise(r?.[2], targetCanon)) {
        if (!candidateYears.includes(y)) candidateYears.push(y);
      }
    }
  }

  if (!candidateYears.length) return [];

  if (Number.isFinite(preferYear)) {
    candidateYears.sort((a, b) => {
      const da = Math.abs(a - preferYear);
      const db = Math.abs(b - preferYear);
      if (da !== db) return da - db;
      return b - a;
    });
  } else {
    candidateYears.sort((a, b) => {
      const sa = impactByYear.get(a) ?? 0;
      const sb = impactByYear.get(b) ?? 0;
      if (Math.abs(sb - sa) > 0.01) return sb - sa;
      return b - a;
    });
  }
  return candidateYears.slice(0, 2);
}

/**
 * Resolve all canonical teams a player wore in exact season `seasonYr` (ordered last-team-first for trades).
 */
function resolveSeasonTeams(player, seasonYr) {
  const seasons = player?.s;
  if (Array.isArray(seasons) && Number.isFinite(seasonYr)) {
    const match = seasons.find((row) => Number(row?.[0]) === seasonYr);
    if (match && match[2]) {
      const list = splitCanonicalTeams(match[2]).filter((c) => Boolean(NBA_TEAM_ID[c]));
      if (list.length) return list.reverse();
    }
  }
  if (player?.tm) {
    const c = canonicalFranchiseOf(player.tm);
    if (NBA_TEAM_ID[c]) return [c];
  }
  return [];
}

function normalizePlayerRef(playerOrId, byId = null) {
  if (!playerOrId) return { id: '', nid: null, snid: null, player: null };
  if (typeof playerOrId === 'string') {
    const p = byId?.get ? byId.get(playerOrId) : null;
    const rawNid = p?.nid ?? null;
    const nid = Number.isInteger(Number(rawNid)) && Number(rawNid) > 0 ? Number(rawNid) : null;
    const mNid = getMatrixEntry(playerOrId)?.n || null;
    return {
      id: playerOrId,
      nid,
      snid: mNid || nid,
      player: p,
    };
  }
  const id = String(playerOrId.id || playerOrId.pid || '');
  const hydrated = byId?.get && id ? byId.get(id) : null;
  const rawNid = playerOrId.nid ?? hydrated?.nid ?? null;
  const nid = Number.isInteger(Number(rawNid)) && Number(rawNid) > 0 ? Number(rawNid) : null;
  const mNid = getMatrixEntry(id)?.n || null;
  return {
    id,
    nid,
    snid: mNid || nid,
    player: hydrated || playerOrId,
  };
}

/**
 * Return ordered, deduplicated list of real headshot URLs for a player with optional
 * team (`tm`), season (`ver`), decade (`decade: [lo, hi]`), or Time-Travel (`maxYear`) context.
 */
export function getHeadshotCandidates(
  playerOrId,
  { ver = null, tm = null, decade = null, maxYear = null, byId = null } = {}
) {
  const { id, nid, snid, player } = normalizePlayerRef(playerOrId, byId);
  if (!id && !nid && !snid) return [];
  const hasContextualQuery = Boolean(tm || decade || maxYear || (Number.isInteger(Number(ver)) && Number(ver) > 1940));
  if (id && MISSING_PIDS.has(id) && !hasContextualQuery) return [];

  const urls = [];
  const pushUrl = (u) => {
    if (u && !urls.includes(u) && !FAILED_URLS.has(u)) urls.push(u);
  };

  const localTeams = getLocalArchiveTeams(id);
  const hasLocalTeam = (c) => Boolean(c && localTeams.includes(c));
  const verifiedPairs = getVerifiedSeasonalPairs(id);

  const parsedYr = Number(ver);
  const isNumericYear = Number.isInteger(parsedYr) && parsedYr >= 1947 && parsedYr <= 2035;

  /**
   * Push best verified portrait(s) for `(targetCanon, preferYr)` respecting both
   * 2016–2027 official NBA CDN seasonal archive AND self-hosted pre-2016 WebP team archive.
   */
  const pushForTeam = (targetCanon, preferYr = null, yearLo = ARCHIVE_MIN_SEASON, yearHi = ARCHIVE_MAX_SEASON) => {
    if (!targetCanon || !NBA_TEAM_ID[targetCanon]) return;
    const tid = NBA_TEAM_ID[targetCanon];
    const localUrl = hasLocalTeam(targetCanon) ? localPortraitUrl(id, targetCanon) : '';
    const archYrs = snid ? findTeamArchiveYears(id, player, targetCanon, preferYr, yearLo, yearHi) : [];

    // Check if an explicit exact 2016+ year is verified (or real live season for that exact team — never hypothetical trades or future Dynasty years!)
    const hasVerifiedExact = Boolean(
      verifiedPairs !== null &&
      verifiedPairs.some((p) => p.yr === preferYr && p.tm === targetCanon)
    );
    const hasRealLiveTeamSeason = Boolean(
      preferYr >= LIVE_UNVERIFIED_FLOOR &&
      hasRealSeasonForTeam(player, preferYr, targetCanon)
    );
    const exactCdnAllowed = Boolean(
      snid &&
      Number.isFinite(preferYr) &&
      preferYr >= ARCHIVE_MIN_SEASON &&
      preferYr <= ARCHIVE_MAX_SEASON &&
      (
        hasVerifiedExact ||
        hasRealLiveTeamSeason ||
        (verifiedPairs === null && hasRealSeasonForTeam(player, preferYr, targetCanon))
      )
    );

    if (Number.isFinite(preferYr) && preferYr < ARCHIVE_MIN_SEASON) {
      // Pre-2016 season (e.g. 2005 MIA Shaq, 2009 PHX Shaq, 2014 MIA LeBron, 2008 BOS KG, 2014 LAC Matt Barnes)
      if (localUrl) pushUrl(localUrl);
      // Same-franchise bridge to closest verified 2016+ archive year (e.g. 2014 OKC KD -> 2016 OKC KD!)
      for (const y of archYrs) pushUrl(seasonalUrl(tid, y, snid));
    } else if (Number.isFinite(preferYr) && preferYr >= ARCHIVE_MIN_SEASON) {
      // Modern 2016–2027 season (e.g. 2018 GSW KD, 2023 PHX KD, 2025 BKN Cui Yongxi, 2017 SAC Matt Barnes)
      if (exactCdnAllowed) pushUrl(seasonalUrl(tid, preferYr, snid));
      for (const y of archYrs) pushUrl(seasonalUrl(tid, y, snid));
      if (localUrl) pushUrl(localUrl);
    } else {
      // Franchise / Prime context without explicit year (e.g. Franchises Mt. Rushmore, Spin-Draft Career Prime)
      const peakTmYr = findPeakYearForFranchise(player, targetCanon);
      const preferLocalFirst = Boolean(localUrl && (peakTmYr === null || peakTmYr < ARCHIVE_MIN_SEASON || !archYrs.length));
      if (preferLocalFirst) {
        pushUrl(localUrl);
        for (const y of archYrs) pushUrl(seasonalUrl(tid, y, snid));
      } else {
        for (const y of archYrs) pushUrl(seasonalUrl(tid, y, snid));
        if (localUrl) pushUrl(localUrl);
      }
    }
  };

  if (tm) {
    // Tier 1A: Explicit Team/Franchise context (Spin-Draft, Franchises, Single Seasons, Dossier Season Log, GM)
    const tmList = splitCanonicalTeams(tm).filter((c) => Boolean(NBA_TEAM_ID[c])).reverse();
    if (!tmList.length) {
      const fallbackCanon = canonicalFranchiseOf(tm);
      if (NBA_TEAM_ID[fallbackCanon]) tmList.push(fallbackCanon);
    }
    for (const c of tmList) {
      pushForTeam(c, isNumericYear ? parsedYr : null, ARCHIVE_MIN_SEASON, ARCHIVE_MAX_SEASON);
    }
  } else if (decade && Array.isArray(decade) && decade.length >= 2) {
    // Tier 1B: Decade context (All-Decade Teams & Leaderboard Era Filter)
    const lo = Number(decade[0]);
    const hi = Number(decade[1]);
    const seasons = Array.isArray(player?.s) ? player.s : [];
    const inDecade = seasons.filter((row) => {
      const y = Number(row?.[0]);
      return y >= lo && y <= hi;
    });
    if (inDecade.length) {
      const sortedDec = inDecade.slice().sort((a, b) => seasonImpactScore(b) - seasonImpactScore(a));
      const peakRow = sortedDec[0];
      const peakYr = Number(peakRow[0]);
      const peakCanon = canonicalFranchiseOf(peakRow[2]);
      pushForTeam(peakCanon, peakYr, Math.max(ARCHIVE_MIN_SEASON, lo), Math.min(ARCHIVE_MAX_SEASON, hi));
      // Secondary in-decade verified archive fallback (e.g., 2010s LeBron if MIA wasn't present -> 2016 CLE!)
      if (urls.length === 0) {
        for (const row of sortedDec.slice(0, 4)) {
          const y = Number(row[0]);
          const c = canonicalFranchiseOf(row[2]);
          pushForTeam(c, y, Math.max(ARCHIVE_MIN_SEASON, lo), Math.min(ARCHIVE_MAX_SEASON, hi));
          if (urls.length >= 2) break;
        }
      }
    } else if (verifiedPairs && snid) {
      // Before lazy seasons chunk loads, still honor decade window using verified seasonal pairs!
      const inDecPairs = verifiedPairs.filter((p) => p.yr >= lo && p.yr <= hi).sort((a, b) => b.yr - a.yr);
      if (inDecPairs.length) pushUrl(seasonalUrl(NBA_TEAM_ID[inDecPairs[0].tm], inDecPairs[0].yr, snid));
    }
  } else if (maxYear) {
    // Tier 1C: Time-Travel cutoff context (Leaderboard As-of-Year)
    const cut = Number(maxYear);
    const seasons = Array.isArray(player?.s) ? player.s : [];
    if (Number.isFinite(cut)) {
      const eligible = seasons
        .filter((row) => Number(row?.[0]) <= cut)
        .sort((a, b) => Number(b[0]) - Number(a[0]));
      if (eligible.length) {
        const latestRow = eligible[0];
        const latestYr = Number(latestRow[0]);
        const latestTms = splitCanonicalTeams(latestRow[2]).filter((c) => Boolean(NBA_TEAM_ID[c])).reverse();
        for (const c of latestTms) {
          pushForTeam(c, latestYr, ARCHIVE_MIN_SEASON, Math.min(ARCHIVE_MAX_SEASON, cut));
        }
        // If latest season had no team-specific archive, try pre-cutoff same-team bridge up to ARCHIVE_MAX_SEASON
        if (urls.length === 0 && latestTms.length) {
          pushForTeam(latestTms[0], latestYr, ARCHIVE_MIN_SEASON, ARCHIVE_MAX_SEASON);
        }
      } else if (verifiedPairs && snid) {
        const eligPairs = verifiedPairs.filter((p) => p.yr <= cut).sort((a, b) => b.yr - a.yr);
        if (eligPairs.length) pushUrl(seasonalUrl(NBA_TEAM_ID[eligPairs[0].tm], eligPairs[0].yr, snid));
      }
    }
  } else if (isNumericYear) {
    // Tier 1D: Exact Season Year without explicit team (Sim Lab 8v8 dropdown, Draft Classes, Multi-Compare)
    const seasonTms = resolveSeasonTeams(player, parsedYr);
    for (const c of seasonTms) {
      pushForTeam(c, parsedYr, ARCHIVE_MIN_SEASON, ARCHIVE_MAX_SEASON);
    }
    // If seasons array not yet hydrated, match exact year directly from verifiedPairs!
    if (urls.length === 0 && verifiedPairs && snid && parsedYr >= ARCHIVE_MIN_SEASON) {
      const exactPair = verifiedPairs.find((p) => p.yr === parsedYr);
      if (exactPair) pushUrl(seasonalUrl(NBA_TEAM_ID[exactPair.tm], exactPair.yr, snid));
    }
  }

  // Tier 2: Build-time verified real official NBA CDN portrait (guaranteed non-silhouette)
  if (nid) {
    pushUrl(`https://cdn.nba.com/headshots/nba/latest/260x190/${nid}.png`);
  }

  // Tier 3: Basketball-Reference universal historical passport headshot (1947-2027, CORS ACAO: *)
  if (id && !id.startsWith('live_') && VALID_BBREF_RE.test(id)) {
    pushUrl(`https://www.basketball-reference.com/req/202106291/images/headshots/${id}.jpg`);
  }

  // Tier 3B: If player had neither /latest/ nor BBRef, fall back cleanly to any verified local archive portrait
  if (!nid && localTeams.length > 0) {
    pushUrl(localPortraitUrl(id, localTeams[0]));
  }

  return urls;
}

export function isBrefUrl(url) {
  return typeof url === 'string' && url.includes('basketball-reference.com');
}

/**
 * Install the single global capture-phase image error handler (zero inline JS -> CSP strict!).
 */
export function initHeadshotFallbackListener() {
  if (_listenerInstalled || typeof document === 'undefined') return;
  _listenerInstalled = true;

  document.addEventListener(
    'error',
    (ev) => {
      const img = ev.target;
      if (!img || img.tagName !== 'IMG' || !img.classList?.contains('psi-avatar-img')) return;
      const failedSrc = img.getAttribute('src') || img.src || '';
      if (failedSrc) FAILED_URLS.add(failedSrc);

      const rawFb = img.dataset.fb || '';
      const queue = rawFb ? rawFb.split('|').filter((u) => u && !FAILED_URLS.has(u)) : [];
      if (queue.length > 0) {
        const nextUrl = queue.shift();
        img.dataset.fb = queue.join('|');
        const wrap = img.closest('.psi-avatar');
        if (wrap) wrap.classList.toggle('is-bref', isBrefUrl(nextUrl));
        img.src = nextUrl;
      } else {
        const pid = img.dataset.pid || '';
        const isEraOnly = img.dataset.era === '1';
        if (pid && !isEraOnly) MISSING_PIDS.add(pid);
        const wrap = img.closest('.psi-avatar');
        if (wrap) {
          wrap.classList.add('is-missing');
        } else {
          img.style.display = 'none';
        }
      }
    },
    true
  );
}

/**
 * Render crisp passport/ID-style player headshot HTML (or empty string if known missing).
 * Sizes: 'xs' (22×26) | 'sm' (32×38) | 'md' (44×52) | 'lg' (60×72) | 'xl' (74×88)
 */
export function renderAvatarHtml(
  playerOrId,
  {
    size = 'sm',
    ver = null,
    tm = null,
    decade = null,
    maxYear = null,
    accent = '',
    extraClass = '',
    priority = false,
    byId = null,
  } = {}
) {
  initHeadshotFallbackListener();
  const { id } = normalizePlayerRef(playerOrId, byId);
  const candidates = getHeadshotCandidates(playerOrId, { ver, tm, decade, maxYear, byId });
  if (!candidates.length) return '';

  const [primary, ...rest] = candidates;
  const brefCls = isBrefUrl(primary) ? ' is-bref' : '';
  const accentCls =
    accent === 'blue' ? ' is-accent-blue' : accent === 'red' ? ' is-accent-red' : accent === 'gold' ? ' is-accent-gold' : '';
  const extra = extraClass ? ` ${extraClass}` : '';
  const loadingAttr = priority ? 'eager' : 'lazy';
  const isEraUrl = (/\/headshots\/nba\/\d+\/\d{4}\//.test(primary) || isLocalPortraitUrl(primary)) ? '1' : '0';

  return (
    `<span class="psi-avatar psi-av-${escAttr(size)}${brefCls}${accentCls}${extra}" aria-hidden="true">` +
    `<img class="psi-avatar-img" src="${escAttr(primary)}"` +
    `${rest.length ? ` data-fb="${escAttr(rest.join('|'))}"` : ''}` +
    `${id ? ` data-pid="${escAttr(id)}"` : ''}` +
    ` data-era="${isEraUrl}" loading="${loadingAttr}" decoding="async" referrerpolicy="no-referrer" alt="" />` +
    `</span>`
  );
}

function loadSingleCanvasImg(url, timeoutMs, sameOrigin) {
  if (!url || FAILED_URLS.has(url)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (!sameOrigin) {
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
    }
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        finish(img);
      } else {
        FAILED_URLS.add(url);
        finish(null);
      }
    };
    img.onerror = () => {
      FAILED_URLS.add(url);
      finish(null);
    };
    img.src = url;
  });
}

/**
 * Load a CORS-safe HTMLImageElement for HTML5 <canvas> Share Cards.
 * Prioritizes same-origin self-hosted team portraits (`assets/portraits/{pid}/{tm}.webp`, 100% CORS-free!)
 * when contextual `tm`/`ver`/`decade`/`maxYear` matches, then falls back cleanly to Basketball-Reference
 * (`Access-Control-Allow-Origin: *`) so `canvas.toDataURL()` NEVER taints.
 */
export function loadCanvasHeadshot(
  playerOrId,
  { ver = null, tm = null, decade = null, maxYear = null, timeoutMs = 1800, byId = null } = {}
) {
  const { id, player } = normalizePlayerRef(playerOrId, byId);
  if (!id) return Promise.resolve(null);
  if (typeof Image === 'undefined') return Promise.resolve(null);

  const candidates = getHeadshotCandidates(playerOrId, { ver, tm, decade, maxYear, byId });
  let localUrl = candidates.find((u) => isLocalPortraitUrl(u)) || '';

  // For default (unscoped) canvas cards (Live Pulse, Player Dossier, Scout, H2H, Top-10),
  // prefer a same-origin cached WebP matching the player's latest team so 2026-27 stars & rookies
  // render crisp CORS-free official jerseys without waiting on or falling back to stale BBRef photos.
  if (!localUrl && !tm && !ver && !decade && !maxYear) {
    const localTeams = getLocalArchiveTeams(id);
    if (localTeams.length) {
      let latestTm = '';
      if (player?.tm) {
        latestTm = canonicalFranchiseOf(player.tm);
      } else if (Array.isArray(player?.s) && player.s.length) {
        const lastRow = player.s.slice().sort((a, b) => Number(a[0]) - Number(b[0]))[player.s.length - 1];
        const tms = splitCanonicalTeams(lastRow?.[2]);
        latestTm = tms[tms.length - 1] || canonicalFranchiseOf(lastRow?.[2]);
      } else {
        const vp = getVerifiedSeasonalPairs(id);
        if (vp && vp.length) {
          latestTm = vp.slice().sort((a, b) => b.yr - a.yr)[0].tm;
        }
      }
      if (latestTm && localTeams.includes(latestTm)) {
        localUrl = localPortraitUrl(id, latestTm);
      } else if (id.startsWith('live_') || MISSING_PIDS.has(id)) {
        localUrl = localPortraitUrl(id, localTeams[0]);
      }
    }
  }

  const canUseBref = !id.startsWith('live_') && VALID_BBREF_RE.test(id) && !MISSING_PIDS.has(id);
  if (!localUrl && !canUseBref) return Promise.resolve(null);
  const brefUrl = canUseBref
    ? `https://www.basketball-reference.com/req/202106291/images/headshots/${id}.jpg`
    : '';

  const cacheKey = localUrl ? `${id}|${localUrl}` : id;
  if (CANVAS_IMG_CACHE.has(cacheKey)) return CANVAS_IMG_CACHE.get(cacheKey);

  const prom = (async () => {
    if (localUrl) {
      const localImg = await loadSingleCanvasImg(localUrl, timeoutMs, true);
      if (localImg) return localImg;
    }
    if (brefUrl) {
      return loadSingleCanvasImg(brefUrl, timeoutMs, false);
    }
    return null;
  })();

  CANVAS_IMG_CACHE.set(cacheKey, prom);
  return prom;
}

/**
 * Draw a crisp passport/ID-framed portrait onto an HTML5 Canvas2D context using top-biased cover crop.
 * Safely no-ops if `img` is null/unloaded.
 */
export function drawCanvasPortrait(
  ctx,
  img,
  x,
  y,
  w,
  h,
  { radius = 8, borderColor = '#DDD8CE', bgColor = '#FFFFFF', accentColor = null } = {}
) {
  if (!ctx || !img || !img.naturalWidth || !img.naturalHeight) return false;
  const rr = Math.min(radius, w / 2, h / 2);

  const traceRR = () => {
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  };

  ctx.save();
  traceRR();
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.clip();

  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = Math.max(0, (img.naturalHeight - sh) * 0.16);
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);

  if (accentColor) {
    ctx.fillStyle = accentColor;
    ctx.fillRect(x, y, w, 4);
  }
  ctx.restore();

  ctx.save();
  traceRR();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  return true;
}

/** Reset internal failure caches (useful for unit tests). */
export function _resetHeadshotCachesForTest() {
  FAILED_URLS.clear();
  MISSING_PIDS.clear();
  CANVAS_IMG_CACHE.clear();
  PARSED_HS_CACHE.clear();
  HEADSHOT_MATRIX = null;
}
