/* Shared Real NBA/ABA Player Headshot Engine (v2.3.1 — Team & Era Jersey Matching)
 *
 * Cascading Multi-Tier Passport/ID Portrait Resolver (1947–2027):
 *   Tier 1 (Team & Era-Accurate Official NBA Media-Day Portraits, 2015–16 through 2026–27):
 *     https://cdn.nba.com/headshots/nba/{teamId}/{seasonStartYear}/260x190/{nid}.png
 *     - Explicit Team Context (`tm`, e.g. Spin-Draft OKC, Franchises Mt. Rushmore, Trade Machine):
 *       Matches the exact requested season if within 2016–2027, AND automatically bridges
 *       pre-2016 or 'prime' selections (e.g. 2014 MVP OKC KD, 2010 CLE LeBron, 2004 MIN KG)
 *       to that player's closest verified 2016–2027 season wearing THAT exact franchise jersey!
 *     - Decade Context (`decade: [lo, hi]`, e.g. All-Decade 2010s / 2020s, Era Filter):
 *       Matches the player's jersey from their peak season inside that decade (never leaking
 *       2026–27 Rockets KD or Lakers LeBron into the 2010s All-Decade Team!).
 *     - Time-Travel Context (`maxYear`, e.g. As of 2016 / 2019 / 2022 / 2024):
 *       Matches the player's jersey as of that historical cutoff year.
 *     - Exact-Year Context (`ver`, e.g. Sim Lab 8v8, Single Seasons, Multi-Compare):
 *       Resolves the player's team in that season and bridges pre-2016 years to the same team's
 *       closest 2016–2027 archive portrait whenever available.
 *   Tier 2 (Build-time verified real Official NBA Media-Day PNG, guaranteed non-silhouette):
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

// Official NBA CDN per-team/per-season portrait archive spans 2015-16 (y=2016) through 2026-27 (y=2027)
const ARCHIVE_MIN_SEASON = 2016;
const ARCHIVE_MAX_SEASON = 2027;

const VALID_BBREF_RE = /^[a-z][a-z0-9]{2,15}$/i;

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
  return String(tmStr)
    .toUpperCase()
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && !/^(TOT|\dTM)$/i.test(s))
    .map((s) => FRANCHISE_CANON[s] || s);
}

function seasonMatchesFranchise(tmStr, targetCanon) {
  if (!targetCanon) return false;
  return splitCanonicalTeams(tmStr).includes(targetCanon);
}

function seasonImpactScore(row) {
  const mp = Number(row?.[4] || 0);
  const rsZ = Number(row?.[12] || 0);
  return (rsZ + 2.5) * Math.sqrt(Math.max(100, mp));
}

function seasonalUrl(teamId, seasonEndYear, nid) {
  return `https://cdn.nba.com/headshots/nba/${teamId}/${seasonEndYear - 1}/260x190/${nid}.png`;
}

function resolveSeasonTeamCode(player, seasonYr, explicitTm) {
  if (explicitTm && resolveNbaTeamId(explicitTm)) return canonicalFranchiseOf(explicitTm);
  const seasons = player?.s;
  if (Array.isArray(seasons) && Number.isFinite(seasonYr)) {
    const match = seasons.find((row) => Number(row?.[0]) === seasonYr);
    if (match && match[2]) {
      const c = canonicalFranchiseOf(match[2]);
      if (NBA_TEAM_ID[c]) return c;
    }
  }
  if (explicitTm) return canonicalFranchiseOf(explicitTm);
  if (player?.tm) return canonicalFranchiseOf(player.tm);
  return '';
}

/**
 * Find up to 2 best archive season end-years (2016..2027) where `player` wore `targetCanon` jersey.
 * If `preferYear` is numeric, picks closest year(s) in time; otherwise picks peak impact season first.
 */
function findTeamArchiveYears(player, targetCanon, preferYear = null, yearLo = ARCHIVE_MIN_SEASON, yearHi = ARCHIVE_MAX_SEASON) {
  const seasons = player?.s;
  if (!Array.isArray(seasons) || !targetCanon || !NBA_TEAM_ID[targetCanon]) return [];
  const lo = Math.max(ARCHIVE_MIN_SEASON, Number(yearLo) || ARCHIVE_MIN_SEASON);
  const hi = Math.min(ARCHIVE_MAX_SEASON, Number(yearHi) || ARCHIVE_MAX_SEASON);
  const matched = seasons.filter((row) => {
    const y = Number(row?.[0]);
    return y >= lo && y <= hi && seasonMatchesFranchise(row?.[2], targetCanon);
  });
  if (!matched.length) return [];

  if (Number.isFinite(preferYear)) {
    matched.sort((a, b) => {
      const da = Math.abs(Number(a[0]) - preferYear);
      const db = Math.abs(Number(b[0]) - preferYear);
      if (da !== db) return da - db;
      return Number(b[0]) - Number(a[0]);
    });
  } else {
    matched.sort((a, b) => {
      const sa = seasonImpactScore(a);
      const sb = seasonImpactScore(b);
      if (Math.abs(sb - sa) > 0.01) return sb - sa;
      return Number(b[0]) - Number(a[0]);
    });
  }

  const yrs = [];
  for (const r of matched) {
    const y = Number(r[0]);
    if (!yrs.includes(y)) yrs.push(y);
    if (yrs.length >= 2) break;
  }
  return yrs;
}

/**
 * Resolve best (teamId, seasonEndYear) archive pair(s) for a decade window `[lo, hi]`
 * (e.g., 2010s -> [2010, 2019] puts KD in OKC/GSW, LeBron in CLE, Harden in HOU, AD in NOP).
 */
function findDecadeArchivePairs(player, decadeRange) {
  const seasons = player?.s;
  if (!Array.isArray(seasons) || !Array.isArray(decadeRange) || decadeRange.length < 2) return [];
  const lo = Number(decadeRange[0]);
  const hi = Number(decadeRange[1]);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [];

  const inDecade = seasons.filter((row) => {
    const y = Number(row?.[0]);
    return y >= lo && y <= hi;
  });
  if (!inDecade.length) return [];

  // Identify player's peak season inside this decade
  const peakRow = inDecade.slice().sort((a, b) => seasonImpactScore(b) - seasonImpactScore(a))[0];
  const peakYr = Number(peakRow[0]);
  const peakCanon = canonicalFranchiseOf(peakRow[2]);

  const pairs = [];
  const pushPair = (canon, yr) => {
    const tid = NBA_TEAM_ID[canon];
    if (!tid || yr < ARCHIVE_MIN_SEASON || yr > ARCHIVE_MAX_SEASON) return;
    if (!pairs.some((p) => p.tid === tid && p.yr === yr)) pairs.push({ tid, yr });
  };

  // 1. Exact peak season in decade if it falls inside 2016..2027
  if (peakYr >= ARCHIVE_MIN_SEASON && peakYr <= ARCHIVE_MAX_SEASON && NBA_TEAM_ID[peakCanon]) {
    pushPair(peakCanon, peakYr);
  }

  // 2. If peak season was pre-2016 (e.g. 2014 OKC KD), check if player still wore that same team in 2016..hi (e.g. 2016 OKC KD!)
  if (peakCanon && NBA_TEAM_ID[peakCanon]) {
    const sameTmYrs = findTeamArchiveYears(player, peakCanon, peakYr, Math.max(ARCHIVE_MIN_SEASON, lo), Math.min(ARCHIVE_MAX_SEASON, hi));
    for (const y of sameTmYrs) pushPair(peakCanon, y);
  }

  // 3. Otherwise use the player's strongest archive season inside the decade window (e.g. 2016 CLE LeBron for 2010s!)
  const archInDecade = inDecade
    .filter((row) => {
      const y = Number(row?.[0]);
      return y >= ARCHIVE_MIN_SEASON && y <= ARCHIVE_MAX_SEASON && Boolean(NBA_TEAM_ID[canonicalFranchiseOf(row?.[2])]);
    })
    .sort((a, b) => seasonImpactScore(b) - seasonImpactScore(a));
  for (const row of archInDecade.slice(0, 2)) {
    pushPair(canonicalFranchiseOf(row[2]), Number(row[0]));
  }

  return pairs.slice(0, 2);
}

/**
 * Resolve best archive pair(s) for Leaderboard Time-Travel cutoff `maxYear` (e.g., As of 2016 -> KD OKC, LeBron CLE).
 */
function findMaxYearArchivePairs(player, maxYear) {
  const seasons = player?.s;
  const cut = Number(maxYear);
  if (!Array.isArray(seasons) || !Number.isFinite(cut)) return [];
  const eligible = seasons
    .filter((row) => Number(row?.[0]) <= cut)
    .sort((a, b) => Number(b[0]) - Number(a[0]));
  if (!eligible.length) return [];

  const latestRow = eligible[0];
  const latestYr = Number(latestRow[0]);
  const latestCanon = canonicalFranchiseOf(latestRow[2]);
  const pairs = [];
  const pushPair = (canon, yr) => {
    const tid = NBA_TEAM_ID[canon];
    if (!tid || yr < ARCHIVE_MIN_SEASON || yr > ARCHIVE_MAX_SEASON) return;
    if (!pairs.some((p) => p.tid === tid && p.yr === yr)) pairs.push({ tid, yr });
  };

  if (latestYr >= ARCHIVE_MIN_SEASON && latestYr <= ARCHIVE_MAX_SEASON && NBA_TEAM_ID[latestCanon]) {
    pushPair(latestCanon, latestYr);
  }
  // Pre-2016 cutoff (e.g., As of 2014 -> OKC KD, CLE/MIA LeBron): bridge to same team's earliest archive year if available!
  if (latestCanon && NBA_TEAM_ID[latestCanon]) {
    const bridgeYrs = findTeamArchiveYears(player, latestCanon, latestYr);
    for (const y of bridgeYrs) pushPair(latestCanon, y);
  }
  return pairs.slice(0, 2);
}

function normalizePlayerRef(playerOrId, byId = null) {
  if (!playerOrId) return { id: '', nid: null, player: null };
  if (typeof playerOrId === 'string') {
    const p = byId?.get ? byId.get(playerOrId) : null;
    return {
      id: playerOrId,
      nid: Number.isInteger(p?.nid) && p.nid > 0 ? p.nid : null,
      player: p,
    };
  }
  const id = String(playerOrId.id || playerOrId.pid || '');
  const hydrated = byId?.get && id ? byId.get(id) : null;
  const rawNid = playerOrId.nid ?? hydrated?.nid ?? null;
  const nid = Number.isInteger(Number(rawNid)) && Number(rawNid) > 0 ? Number(rawNid) : null;
  return {
    id,
    nid,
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
  const { id, nid, player } = normalizePlayerRef(playerOrId, byId);
  if (!id && !nid) return [];
  const hasContextualQuery = Boolean(tm || decade || maxYear || (Number.isInteger(Number(ver)) && Number(ver) > 1940));
  if (id && MISSING_PIDS.has(id) && !hasContextualQuery) return [];

  const urls = [];
  const pushUrl = (u) => {
    if (u && !urls.includes(u) && !FAILED_URLS.has(u)) urls.push(u);
  };

  const parsedYr = Number(ver);
  const isNumericYear = Number.isInteger(parsedYr) && parsedYr >= 1947 && parsedYr <= 2035;
  const isExactArchiveYear = isNumericYear && parsedYr >= ARCHIVE_MIN_SEASON && parsedYr <= ARCHIVE_MAX_SEASON;

  if (nid) {
    // Tier 1A: Explicit Team/Franchise context (Spin-Draft, Franchises Mt. Rushmore, Single Seasons, Trade Machine)
    const explicitCanon = tm ? canonicalFranchiseOf(tm) : '';
    const explicitTid = explicitCanon ? (NBA_TEAM_ID[explicitCanon] || null) : null;
    if (explicitTid) {
      if (isExactArchiveYear) {
        pushUrl(seasonalUrl(explicitTid, parsedYr, nid));
      }
      // Always also resolve closest archive year(s) wearing THIS exact franchise jersey
      // (bridges pre-2016 seasons like 2014 OKC KD and 'prime' picks to 2015-16 OKC KD!)
      const tmArchiveYrs = findTeamArchiveYears(player, explicitCanon, isNumericYear ? parsedYr : null);
      for (const y of tmArchiveYrs) {
        pushUrl(seasonalUrl(explicitTid, y, nid));
      }
    } else if (decade) {
      // Tier 1B: Decade context (All-Decade Teams & Leaderboard Era Filter)
      const decPairs = findDecadeArchivePairs(player, decade);
      for (const { tid, yr } of decPairs) {
        pushUrl(seasonalUrl(tid, yr, nid));
      }
    } else if (maxYear) {
      // Tier 1C: Time-Travel cutoff context (Leaderboard As-of-Year)
      const mtPairs = findMaxYearArchivePairs(player, maxYear);
      for (const { tid, yr } of mtPairs) {
        pushUrl(seasonalUrl(tid, yr, nid));
      }
    } else if (isNumericYear) {
      // Tier 1D: Exact Season Year without explicit team (Sim Lab 8v8 dropdown, Multi-Compare)
      const seasonCanon = resolveSeasonTeamCode(player, parsedYr, null);
      const seasonTid = seasonCanon ? (NBA_TEAM_ID[seasonCanon] || null) : null;
      if (seasonTid) {
        if (isExactArchiveYear) {
          pushUrl(seasonalUrl(seasonTid, parsedYr, nid));
        }
        // Bridge pre-2016 seasons (e.g., 2014 OKC KD, 2010 CLE LeBron, 2004 MIN KG) to same-team archive portrait!
        const tmArchiveYrs = findTeamArchiveYears(player, seasonCanon, parsedYr);
        for (const y of tmArchiveYrs) {
          pushUrl(seasonalUrl(seasonTid, y, nid));
        }
      }
    }

    // Tier 2: Build-time verified real official NBA CDN portrait (guaranteed non-silhouette)
    pushUrl(`https://cdn.nba.com/headshots/nba/latest/260x190/${nid}.png`);
  }

  // Tier 3: Basketball-Reference universal historical passport headshot (1947-2027, CORS ACAO: *)
  if (id && !id.startsWith('live_') && VALID_BBREF_RE.test(id)) {
    pushUrl(`https://www.basketball-reference.com/req/202106291/images/headshots/${id}.jpg`);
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
  const isEraUrl = /\/headshots\/nba\/\d+\/\d{4}\//.test(primary) ? '1' : '0';

  return (
    `<span class="psi-avatar psi-av-${escAttr(size)}${brefCls}${accentCls}${extra}" aria-hidden="true">` +
    `<img class="psi-avatar-img" src="${escAttr(primary)}"` +
    `${rest.length ? ` data-fb="${escAttr(rest.join('|'))}"` : ''}` +
    `${id ? ` data-pid="${escAttr(id)}"` : ''}` +
    ` data-era="${isEraUrl}" loading="${loadingAttr}" decoding="async" referrerpolicy="no-referrer" alt="" />` +
    `</span>`
  );
}

/**
 * Load a CORS-safe HTMLImageElement for HTML5 <canvas> Share Cards.
 * Uses Basketball-Reference headshots (verified `Access-Control-Allow-Origin: *`) so `canvas.toDataURL()`
 * NEVER taints. Resolves to `HTMLImageElement` or `null` cleanly on 404/offline/timeout.
 */
export function loadCanvasHeadshot(playerOrId, { timeoutMs = 1800, byId = null } = {}) {
  const { id } = normalizePlayerRef(playerOrId, byId);
  if (!id || id.startsWith('live_') || !VALID_BBREF_RE.test(id) || MISSING_PIDS.has(id)) {
    return Promise.resolve(null);
  }
  if (typeof Image === 'undefined') return Promise.resolve(null);

  const url = `https://www.basketball-reference.com/req/202106291/images/headshots/${id}.jpg`;
  if (FAILED_URLS.has(url)) return Promise.resolve(null);
  if (CANVAS_IMG_CACHE.has(id)) return CANVAS_IMG_CACHE.get(id);

  const prom = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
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

  CANVAS_IMG_CACHE.set(id, prom);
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
}
