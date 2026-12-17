/* NBA PSI v5.0 — Holographic Trading Card Tiers, 3D Tilt Controller, Particle/Confetti FX & Draft Walkout Reveal
 *
 * Inspired by NBA 2K MyTEAM rarity tiers, pokemon-cards-css 3D holographic specular foil,
 * and canvas-confetti high-FPS particle bursts. 100% zero-dependency, CSP-strict, accessible
 * (automatically honors `prefers-reduced-motion: reduce`).
 */

import { L, playerDisplayName } from './i18n.js';
import { renderAvatarHtml } from './headshots.js';
import { renderTeamLogoHtml, resolveEraIdentity } from './teamLogos.js';
import { playSfx } from './gameAudio.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/* ===================================================
   1. NBA 2K MYTEAM-STYLE RARITY TIER RESOLVER
   =================================================== */
export const CARD_TIERS = [
  {
    id: 'goat',
    min: 86,
    en: 'DARK MATTER',
    zh: '暗物质传奇',
    shortEn: 'GOAT',
    shortZh: '神迹',
    primary: '#B91C1C',
    secondary: '#D97706',
    foil: 'linear-gradient(125deg, rgba(251,191,36,0.55) 0%, rgba(239,68,68,0.45) 35%, rgba(168,85,247,0.55) 70%, rgba(56,189,248,0.45) 100%)',
    particles: ['#F59E0B', '#EF4444', '#A855F7', '#FDE68A', '#FFFFFF'],
  },
  {
    id: 'legend',
    min: 76,
    en: 'GALAXY OPAL',
    zh: '银河蛋白石',
    shortEn: 'OPAL',
    shortZh: '超巨',
    primary: '#7C3AED',
    secondary: '#06B6D4',
    foil: 'linear-gradient(125deg, rgba(56,189,248,0.48) 0%, rgba(167,139,250,0.52) 50%, rgba(244,114,182,0.48) 100%)',
    particles: ['#38BDF8', '#A78BFA', '#F472B6', '#FDE68A'],
  },
  {
    id: 'allstar',
    min: 64,
    en: 'GOLD ALL-STAR',
    zh: '黄金全明星',
    shortEn: 'GOLD',
    shortZh: '全明星',
    primary: '#B6862C',
    secondary: '#F59E0B',
    foil: 'linear-gradient(125deg, rgba(253,224,71,0.42) 0%, rgba(245,158,11,0.34) 55%, rgba(255,255,255,0.45) 100%)',
    particles: ['#F59E0B', '#FCD34D', '#1D428A'],
  },
  {
    id: 'starter',
    min: 52,
    en: 'SAPPHIRE PRO',
    zh: '蓝宝石首发',
    shortEn: 'PRO',
    shortZh: '首发',
    primary: '#1D428A',
    secondary: '#3B82F6',
    foil: 'linear-gradient(125deg, rgba(96,165,250,0.36) 0%, rgba(29,66,138,0.22) 55%, rgba(255,255,255,0.38) 100%)',
    particles: ['#3B82F6', '#93C5FD', '#FFFFFF'],
  },
  {
    id: 'role',
    min: -999,
    en: 'EMERALD ROLE',
    zh: '翡翠轮换',
    shortEn: 'ROLE',
    shortZh: '轮换',
    primary: '#0F766E',
    secondary: '#10B981',
    foil: 'linear-gradient(125deg, rgba(52,211,153,0.30) 0%, rgba(20,184,166,0.20) 55%, rgba(255,255,255,0.30) 100%)',
    particles: ['#10B981', '#6EE7B7'],
  },
];

export function getPlayerCardTier(score) {
  const s = Number(score) || 0;
  for (const t of CARD_TIERS) {
    if (s >= t.min) return t;
  }
  return CARD_TIERS[CARD_TIERS.length - 1];
}

/* ===================================================
   2. 3D POINTER-TRACKING HOLOGRAPHIC TILT CONTROLLER
   =================================================== */
export function bindHoloCards(root = document, selector = '.holo-card') {
  if (!root || typeof window === 'undefined' || prefersReducedMotion()) return;
  const isTouch = window.matchMedia && window.matchMedia('(hover: none)').matches;
  if (isTouch) return;

  const cards = root.querySelectorAll(selector);
  cards.forEach((card) => {
    if (card.dataset.holoBound === '1') return;
    card.dataset.holoBound = '1';

    card.addEventListener('pointerenter', () => {
      card.classList.add('is-tilting');
      if (card.dataset.holoSfx !== '0') playSfx('hover');
    });

    card.addEventListener('pointermove', (e) => {
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      const rx = ((0.5 - py) * 11).toFixed(2);
      const ry = ((px - 0.5) * 13).toFixed(2);
      card.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
      card.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
      card.style.setProperty('--rx', `${rx}deg`);
      card.style.setProperty('--ry', `${ry}deg`);
    });

    card.addEventListener('pointerleave', () => {
      card.classList.remove('is-tilting');
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
      card.style.setProperty('--mx', '50%');
      card.style.setProperty('--my', '50%');
    });
  });
}

/* ===================================================
   3. FULL-VIEWPORT CANVAS PARTICLE & CONFETTI ENGINE
   =================================================== */
let fxCanvas = null;
let fxCtx = null;
let fxParticles = [];
let fxRafId = null;

function ensureFxCanvas() {
  if (typeof document === 'undefined' || prefersReducedMotion()) return null;
  if (!fxCanvas || !document.body.contains(fxCanvas)) {
    fxCanvas = document.createElement('canvas');
    fxCanvas.id = 'psi-game-fx-canvas';
    fxCanvas.className = 'psi-fx-canvas';
    fxCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(fxCanvas);
    fxCtx = fxCanvas.getContext('2d');
  }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 800;
  if (fxCanvas.width !== Math.round(w * dpr) || fxCanvas.height !== Math.round(h * dpr)) {
    fxCanvas.width = Math.round(w * dpr);
    fxCanvas.height = Math.round(h * dpr);
    fxCanvas.style.width = `${w}px`;
    fxCanvas.style.height = `${h}px`;
    if (fxCtx) fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return fxCtx;
}

function tickFxCanvas() {
  if (!fxCtx || !fxCanvas) { fxRafId = null; return; }
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 800;
  fxCtx.clearRect(0, 0, w, h);

  const alive = [];
  for (const p of fxParticles) {
    p.life -= 1;
    if (p.life <= 0) continue;
    p.vy += p.gravity;
    p.vx *= p.drag;
    p.vy *= p.drag;
    p.x += p.vx;
    p.y += p.vy;
    p.rot += p.vRot;
    const alpha = Math.max(0, Math.min(1, p.life / p.fadeAt));
    fxCtx.save();
    fxCtx.globalAlpha = alpha;
    fxCtx.translate(p.x, p.y);
    fxCtx.rotate(p.rot);
    fxCtx.fillStyle = p.color;
    if (p.shape === 'rect') {
      fxCtx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
    } else {
      fxCtx.beginPath();
      fxCtx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
      fxCtx.fill();
    }
    fxCtx.restore();
    alive.push(p);
  }
  fxParticles = alive;

  if (fxParticles.length > 0) {
    fxRafId = requestAnimationFrame(tickFxCanvas);
  } else {
    fxCtx.clearRect(0, 0, w, h);
    fxRafId = null;
  }
}

export function burstParticles({
  x = null,
  y = null,
  colors = ['#1D428A', '#C8102E', '#F59E0B', '#FFFFFF'],
  count = 36,
  spread = 7.5,
  shape = 'rect',
  gravity = 0.24,
} = {}) {
  const ctx = ensureFxCanvas();
  if (!ctx) return;
  const cx = x ?? (window.innerWidth || 1280) * 0.5;
  const cy = y ?? (window.innerHeight || 800) * 0.42;

  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = (0.35 + Math.random() * 0.85) * spread;
    fxParticles.push({
      x: cx + (Math.random() - 0.5) * 16,
      y: cy + (Math.random() - 0.5) * 16,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.6,
      gravity,
      drag: 0.975,
      size: 5 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.28,
      color: colors[i % colors.length],
      shape: i % 3 === 0 ? 'circle' : shape,
      life: 44 + Math.floor(Math.random() * 34),
      fadeAt: 24,
    });
  }
  if (!fxRafId) fxRafId = requestAnimationFrame(tickFxCanvas);
}

export function celebrateChampionConfetti(side = 'A') {
  if (prefersReducedMotion()) return;
  const teamCols = side === 'B'
    ? ['#C8102E', '#EF4444', '#F59E0B', '#FDE68A', '#FFFFFF']
    : ['#1D428A', '#3B82F6', '#F59E0B', '#FDE68A', '#FFFFFF'];
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 800;
  burstParticles({ x: w * 0.22, y: h * 0.28, colors: teamCols, count: 55, spread: 10, gravity: 0.19 });
  burstParticles({ x: w * 0.78, y: h * 0.28, colors: teamCols, count: 55, spread: 10, gravity: 0.19 });
  setTimeout(() => {
    burstParticles({ x: w * 0.50, y: h * 0.22, colors: teamCols, count: 70, spread: 11, gravity: 0.18 });
  }, 240);
}

/* ===================================================
   4. TACTILE SCREEN SHAKE & SCORE POP MICRO-FX
   =================================================== */
export function triggerArenaShake(el, intensity = 'med') {
  if (!el || prefersReducedMotion()) return;
  const cls = intensity === 'heavy' ? 'is-arena-shake-heavy' : 'is-arena-shake';
  el.classList.remove('is-arena-shake', 'is-arena-shake-heavy');
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 420);
}

/* ===================================================
   5. NBA 2K MYTEAM-STYLE SKIPPABLE DRAFT WALKOUT REVEAL
   =================================================== */
let activeWalkoutEl = null;
let activeWalkoutTimer = null;

export function dismissDraftWalkout() {
  if (activeWalkoutTimer) {
    clearTimeout(activeWalkoutTimer);
    activeWalkoutTimer = null;
  }
  if (activeWalkoutEl) {
    const el = activeWalkoutEl;
    activeWalkoutEl = null;
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 220);
  }
}

export function triggerDraftWalkout({
  player,
  inst,
  slotName = 'PG',
  tm = '',
  year = null,
  side = 'A',
  accentColor = '#1D428A',
} = {}) {
  if (typeof document === 'undefined' || !player || !inst) return;
  dismissDraftWalkout();

  const tier = getPlayerCardTier(inst.pkScore);
  const isElite = tier.id === 'goat' || tier.id === 'legend';
  playSfx(isElite ? 'legendWalkout' : 'draftSlam');

  if (prefersReducedMotion()) return;

  const era = tm ? resolveEraIdentity(tm, typeof year === 'number' ? year : null) : null;
  const tmCode = era?.code || tm || '';
  const tmLogoHtml = tm ? renderTeamLogoHtml(tm, { year: typeof year === 'number' ? year : null, size: 'md' }) : '';

  const overlay = document.createElement('div');
  overlay.className = `walkout-overlay tier-${tier.id} side-${side.toLowerCase()}`;
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.style.setProperty('--walk-accent', accentColor);
  overlay.style.setProperty('--tier-primary', tier.primary);
  overlay.style.setProperty('--tier-secondary', tier.secondary);

  overlay.innerHTML = `
    <div class="walkout-tunnel-bg" aria-hidden="true"></div>
    <div class="walkout-supernova" aria-hidden="true"></div>
    <div class="walkout-spotlight" aria-hidden="true"></div>
    <div class="walkout-card-stage">
      <div class="walkout-card tier-${tier.id}">
        <div class="walkout-foil" aria-hidden="true"></div>
        <div class="walkout-top">
          <div class="walkout-ovr-box">
            <span class="walkout-ovr num">${inst.pkScore.toFixed(0)}</span>
            <span class="walkout-slot">${esc(slotName)}</span>
          </div>
          <div class="walkout-tier-pill">${esc(L(tier.en, tier.zh))}</div>
        </div>

        <div class="walkout-portrait-wrap">
          ${renderAvatarHtml(player, { size: 'xl', ver: inst.ver, tm, accent: isElite ? 'gold' : (side === 'B' ? 'red' : 'blue'), priority: true })}
        </div>

        <div class="walkout-footer">
          <div class="walkout-name">${esc(playerDisplayName(player))}</div>
          <div class="walkout-meta num">
            ${tmLogoHtml}
            <span>${esc(inst.verLabel || '')}${tmCode ? ` · ${esc(tmCode)}` : ''}</span>
          </div>
          <div class="walkout-slash num">
            <span><strong>${inst.ppg.toFixed(1)}</strong> PPG</span>
            <span><strong>${inst.rpg.toFixed(1)}</strong> RPG</span>
            <span><strong>${inst.apg.toFixed(1)}</strong> APG</span>
          </div>
        </div>
      </div>
      <div class="walkout-skip-hint">${esc(L('Click anywhere to continue', '点击任意处跳过展示'))}</div>
    </div>
  `;

  overlay.addEventListener('click', dismissDraftWalkout);
  document.body.appendChild(overlay);
  activeWalkoutEl = overlay;

  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 800;
  burstParticles({
    x: w * 0.5,
    y: h * 0.45,
    colors: tier.particles,
    count: isElite ? 52 : 24,
    spread: isElite ? 9.5 : 6.2,
  });

  // Crisp, arcade-paced reveal (~1.25s for GOAT/Opal legends, ~0.88s for standard picks — never sluggish!)
  activeWalkoutTimer = setTimeout(dismissDraftWalkout, isElite ? 1280 : 880);
}

/* ===================================================
   6. INTERACTIVE TEAR-TO-OPEN METALLIC FRANCHISE PACK
   =================================================== */
let activePackEl = null;

export function dismissPackRip() {
  if (activePackEl) {
    activePackEl.remove();
    activePackEl = null;
  }
}

export function triggerPackRipOverlay({
  tm = 'LAL',
  year = null,
  teamTitle = '',
  accentColor = '#1D428A',
  onOpened,
} = {}) {
  if (typeof document === 'undefined') {
    onOpened?.();
    return;
  }
  dismissPackRip();
  if (prefersReducedMotion()) {
    playSfx('packRip');
    onOpened?.();
    return;
  }

  const era = resolveEraIdentity(tm, year);
  const dispCode = era?.code || tm;
  const logoHtml = renderTeamLogoHtml(tm, { year, size: 'lg' });

  const overlay = document.createElement('div');
  overlay.className = 'packrip-overlay';
  overlay.style.setProperty('--pack-accent', accentColor);
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', L('Open Franchise Legend Pack', '撕开球队传奇卡包'));
  overlay.innerHTML = `
    <div class="packrip-glow" aria-hidden="true"></div>
    <div class="packrip-stage">
      <div class="packrip-kicker">${esc(L('FRANCHISE BOOSTER PACK UNLOCKED', '球队传奇卡包已解锁'))}</div>
      <div class="packrip-pouch" id="packrip-pouch" role="button" tabindex="0">
        <div class="packrip-top-wrap" id="packrip-top-wrap">
          <img class="packrip-img-top" src="./assets/game/pack_foil_top.webp" alt="" draggable="false" />
          <div class="packrip-tear-guide">✂ ${esc(L('SLIDE OR CLICK TO RIP OPEN', '滑动或点击撕开封条'))} →</div>
        </div>
        <div class="packrip-body-wrap">
          <img class="packrip-img-body" src="./assets/game/pack_foil_body.webp" alt="" draggable="false" />
          <div class="packrip-emblem-overlay">
            ${logoHtml}
            <div class="packrip-tm-code num">${esc(dispCode)}${year ? ` '${String(year).slice(-2)}` : ''}</div>
            <div class="packrip-tm-name">${esc(teamTitle || dispCode)}</div>
          </div>
        </div>
      </div>
      <button type="button" class="packrip-skip-btn" id="packrip-skip-btn">${esc(L('Click Pack or Press Space to Tear Open', '点击卡包 / 滑动封条 / 按空格撕开'))}</button>
    </div>
  `;

  let ripped = false;
  let swipeStartX = null;

  const ripNow = () => {
    if (ripped) return;
    ripped = true;
    window.removeEventListener('keydown', onKey);
    playSfx('packRip');
    overlay.classList.add('is-ripped');
    const r = overlay.querySelector('#packrip-pouch')?.getBoundingClientRect();
    const cx = r ? r.left + r.width * 0.5 : (window.innerWidth || 1280) * 0.5;
    const cy = r ? r.top + r.height * 0.25 : (window.innerHeight || 800) * 0.4;
    burstParticles({
      x: cx,
      y: cy,
      colors: [accentColor, '#F59E0B', '#FDE047', '#FFFFFF', '#38BDF8'],
      count: 58,
      spread: 10.5,
    });
    setTimeout(() => {
      dismissPackRip();
      onOpened?.();
    }, 460);
  };

  const onKey = (e) => {
    if (e.code === 'Space' || e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      ripNow();
    }
  };
  window.addEventListener('keydown', onKey);

  const pouch = overlay.querySelector('#packrip-pouch');
  pouch?.addEventListener('pointerdown', (e) => { swipeStartX = e.clientX; });
  pouch?.addEventListener('pointermove', (e) => {
    if (swipeStartX !== null && Math.abs(e.clientX - swipeStartX) > 28) {
      ripNow();
    }
  });
  pouch?.addEventListener('click', ripNow);
  overlay.querySelector('#packrip-skip-btn')?.addEventListener('click', ripNow);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) ripNow();
  });

  document.body.appendChild(overlay);
  activePackEl = overlay;
}
