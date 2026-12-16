/* Shared Real NBA/ABA Player Headshot Engine (v2.3)
 *
 * Cascading Multi-Tier Passport/ID Portrait Resolver (1947–2027):
 *   Tier 1 (Era-Specific 2016–2026 seasons, e.g. 2016 CLE LeBron vs 2020 LAL LeBron):
 *     https://ak-static.cms.nba.com/wp-content/uploads/headshots/nba/{teamId}/{seasonStartYear}/260x190/{nid}.png
 *   Tier 2 (Build-time verified real Official NBA Media-Day PNG, guaranteed non-silhouette):
 *     https://cdn.nba.com/headshots/nba/latest/260x190/{nid}.png
 *   Tier 3 (Universal 1947–2027 Historical Passport JPG incl. ABA & pre-merger legends, CORS ACAO: *):
 *     https://www.basketball-reference.com/req/202106291/images/headshots/{bbref_id}.jpg
 *   Tier 4 (Missing ancient/obscure player with no photo archive anywhere):
 *     Cleanly omits the portrait frame (.is-missing -> display: none), zero broken icons or gray silhouettes.
 *
 * Security / CSP Compliance:
 *   Uses ZERO inline `onerror="..."` attributes (strictly compatible with `script-src 'self'`).
 *   Instead registers a single capture-phase `document.addEventListener('error', ..., true)` listener.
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
  // Historical / BBRef code aliases
  BRK: 1610612751,
  NJN: 1610612751,
  CHO: 1610612766,
  CHH: 1610612766,
  PHO: 1610612756,
  NOH: 1610612740,
  NOK: 1610612740,
  SEA: 1610612760,
  VAN: 1610612763,
  WSB: 1610612764,
  SDC: 1610612746,
  KCK: 1610612758,
  NOJ: 1610612762,
};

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

export function resolveNbaTeamId(tmCode) {
  if (!tmCode) return null;
  const raw = String(tmCode).trim().toUpperCase();
  if (!raw) return null;
  // For traded slash codes like "MIA/DET", use the closing/latest team
  const parts = raw.split('/').map((s) => s.trim()).filter((s) => s && !/^(TOT|\dTM)$/i.test(s));
  const code = parts.length ? parts[parts.length - 1] : raw;
  return NBA_TEAM_ID[code] || null;
}

function resolveSeasonTeamCode(player, seasonYr, explicitTm) {
  if (explicitTm && resolveNbaTeamId(explicitTm)) return explicitTm;
  const seasons = player?.s;
  if (Array.isArray(seasons) && Number.isFinite(seasonYr)) {
    const match = seasons.find((row) => Number(row?.[0]) === seasonYr);
    if (match && match[2]) return match[2];
  }
  if (explicitTm) return explicitTm;
  if (player?.tm) return player.tm;
  return null;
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
 * Return ordered, deduplicated list of real headshot URLs for a player (and optional season/team).
 * Filters out any URLs already observed to fail in this browser session.
 */
export function getHeadshotCandidates(playerOrId, { ver = null, tm = null, byId = null } = {}) {
  const { id, nid, player } = normalizePlayerRef(playerOrId, byId);
  if (!id && !nid) return [];
  if (id && MISSING_PIDS.has(id) && !ver) return [];

  const urls = [];
  const parsedYr = Number(ver);
  const isExactEraYear = Number.isInteger(parsedYr) && parsedYr >= 2016 && parsedYr <= 2026;

  // Tier 1: Exact season/era-specific NBA official media-day headshot (2015-16 through 2025-26)
  if (nid && isExactEraYear) {
    const seasonTm = resolveSeasonTeamCode(player, parsedYr, tm);
    const teamId = resolveNbaTeamId(seasonTm);
    if (teamId) {
      urls.push(
        `https://ak-static.cms.nba.com/wp-content/uploads/headshots/nba/${teamId}/${parsedYr - 1}/260x190/${nid}.png`
      );
    }
  }

  // Tier 2: Build-time verified real official NBA CDN portrait (guaranteed non-silhouette)
  if (nid) {
    urls.push(`https://cdn.nba.com/headshots/nba/latest/260x190/${nid}.png`);
  }

  // Tier 3: Basketball-Reference universal historical passport headshot (1947-2027, CORS ACAO: *)
  if (id && !id.startsWith('live_') && VALID_BBREF_RE.test(id)) {
    urls.push(`https://www.basketball-reference.com/req/202106291/images/headshots/${id}.jpg`);
  }

  return urls.filter((u) => !FAILED_URLS.has(u));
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
 * Sizes: 'xs' (24×28) | 'sm' (32×38) | 'md' (44×52) | 'lg' (60×72) | 'xl' (74×88)
 */
export function renderAvatarHtml(
  playerOrId,
  { size = 'sm', ver = null, tm = null, accent = '', extraClass = '', priority = false, byId = null } = {}
) {
  initHeadshotFallbackListener();
  const { id } = normalizePlayerRef(playerOrId, byId);
  const candidates = getHeadshotCandidates(playerOrId, { ver, tm, byId });
  if (!candidates.length) return '';

  const [primary, ...rest] = candidates;
  const brefCls = isBrefUrl(primary) ? ' is-bref' : '';
  const accentCls = accent === 'blue' ? ' is-accent-blue' : accent === 'red' ? ' is-accent-red' : accent === 'gold' ? ' is-accent-gold' : '';
  const extra = extraClass ? ` ${extraClass}` : '';
  const loadingAttr = priority ? 'eager' : 'lazy';
  const hasEra = primary.includes('ak-static.cms.nba.com') ? '1' : '0';

  return (
    `<span class="psi-avatar psi-av-${escAttr(size)}${brefCls}${accentCls}${extra}" aria-hidden="true">` +
    `<img class="psi-avatar-img" src="${escAttr(primary)}"` +
    `${rest.length ? ` data-fb="${escAttr(rest.join('|'))}"` : ''}` +
    `${id ? ` data-pid="${escAttr(id)}"` : ''}` +
    ` data-era="${hasEra}" loading="${loadingAttr}" decoding="async" referrerpolicy="no-referrer" alt="" />` +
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

  // Compute aspect-fill (cover) with top-biased 16% focal crop so heads & collars never clip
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
