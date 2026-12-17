/* NBA PSI v9.1 — Full-Screen Naked-Eye 3D Multi-Pack Carousel -> Team Pack Reveal -> Swipe-to-Rip -> 3D Player Cards Erupt Into Draft Candidate Area!
 *
 * Tactile 5-Act Full-Viewport (100vw x 100vh) Transparent-Alpha Three.js Experience:
 *  1. `pack_shuffle`:  9 (desktop) / 7 (mobile) Pearl-White NBA Blender 5.2 3D Booster Packs burst out
 *                      in Naked-Eye 3D, swirl/shuffle smoothly with strictly parallel Z-planes, and fan
 *                      into a wide curved 3D showcase arc!
 *  2. `pack_pick`:     Real Three.js Raycaster lets you glide across the 3D Mystery Packs (hover pulls
 *                      the pack forward toward your eyes while neighbors part!). Click or swipe up to pick!
 *  3. `pack_reveal`:   Unselected packs cascade away; your chosen 3D Booster Pack swoops close to your
 *                      face and executes a 360° reveal spin unveiling the Franchise Crest & Team Pack label!
 *  4. `pack_rip_ready`:Interactive swipe-to-tear (or click/Space) physically peels the Blender `PackTopCap`
 *                      silver crimp strip right off the team pack!
 *  5. `cards_erupt`:   The team's REAL 5-Tier Collector Player Cards (with real headshots, OVR & tier borders)
 *                      ERUPT UPWARD & FORWARD toward your face in Naked-Eye 3D out of the torn pouch, then
 *                      DIVE ONE BY ONE along 3D Cubic Bezier arcs straight down into their exact DOM slots
 *                      in the Draft Candidate Pool below!
 */

import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { L } from './i18n.js';
import { playSfx } from './gameAudio.js';
import { isWebGLSupported } from './arena3d.js';
import { loadCanvasHeadshot } from './headshots.js';

let cachedPackGlbPromise = null;
let activeSession = null;

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function loadMysteryPackModel() {
  if (cachedPackGlbPromise) return cachedPackGlbPromise;
  const loader = new GLTFLoader();
  cachedPackGlbPromise = new Promise((resolve) => {
    loader.load(
      './assets/models/mystery_pack_3d.glb',
      (gltf) => resolve(gltf.scene),
      undefined,
      () => resolve(null)
    );
  });
  return cachedPackGlbPromise;
}

function hexStringToInt(hexStr, fallback = 0x1d428a) {
  if (typeof hexStr === 'number') return hexStr;
  const clean = String(hexStr || '').replace('#', '').trim();
  const parsed = parseInt(clean, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smootherstep(t) {
  const u = clamp01(t);
  return u * u * u * (u * (u * 6 - 15) + 10);
}

function bezier1D(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function loadImgSafe(url) {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Paint a Crisp Franchise Pack Front Foil Label (512x680) affixed onto the chosen 3D Booster Pack when revealed!
 */
function buildTeamPackStickerTexture({ teamCode, teamName, year, tier, teamColor, logoImg }) {
  const W = 512;
  const H = 680;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Satin Pearl-White Foil Pack Face
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#FFFFFF');
  bg.addColorStop(0.55, '#F8FAFC');
  bg.addColorStop(1, '#EFF6FF');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Classic NBA Tri-Color Top & Bottom Foil Trim Bands
  ctx.fillStyle = '#1D428A';
  ctx.fillRect(0, 0, W * 0.5, 16);
  ctx.fillStyle = '#C8102E';
  ctx.fillRect(W * 0.5, 0, W * 0.5, 16);
  ctx.fillStyle = '#1D428A';
  ctx.fillRect(0, H - 14, W * 0.5, 14);
  ctx.fillStyle = '#C8102E';
  ctx.fillRect(W * 0.5, H - 14, W * 0.5, 14);

  // Architectural Double Foil Hairline Border in Franchise Color + Gold
  ctx.strokeStyle = teamColor || '#1D428A';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(22, 34, W - 44, H - 66, 18);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(197, 155, 56, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(34, 46, W - 68, H - 90, 12);
  ctx.stroke();

  // Header Badge Row
  ctx.fillStyle = '#1D428A';
  ctx.font = '900 20px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(year ? `${year} TEAM PACK` : 'OFFICIAL TEAM PACK', 54, 84);

  if (tier) {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(W - 118, 66, 66, 36, 18);
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    ctx.font = '900 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`T${tier}`, W - 85, 84);
  }

  // Center Franchise Medallion Emblem
  const cx = W * 0.5;
  const cy = 292;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 134, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
  ctx.shadowBlur = 24;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = teamColor || '#1D428A';
  ctx.stroke();
  ctx.restore();

  if (logoImg && logoImg.naturalWidth > 0) {
    const maxD = 194;
    const sc = Math.min(maxD / logoImg.naturalWidth, maxD / logoImg.naturalHeight);
    const dw = logoImg.naturalWidth * sc;
    const dh = logoImg.naturalHeight * sc;
    ctx.drawImage(logoImg, cx - dw * 0.5, cy - dh * 0.5, dw, dh);
  } else {
    ctx.fillStyle = teamColor || '#1D428A';
    ctx.font = '900 94px "Barlow Condensed", "Impact", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(teamCode || 'NBA', cx, cy);
  }

  // Divider Rule
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(88, 456, W - 176, 2);

  // Franchise Code & Name Typography
  ctx.fillStyle = '#0F172A';
  ctx.font = '900 84px "Barlow Condensed", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(teamCode || 'NBA', cx, 514);

  ctx.fillStyle = teamColor || '#1D428A';
  ctx.font = '800 28px "Segoe UI", sans-serif';
  ctx.fillText(String(teamName || '').slice(0, 24), cx, 568);

  ctx.fillStyle = '#64748B';
  ctx.font = '800 17px monospace';
  ctx.fillText('SWIPE TO RIP · RELEASE ROSTER', cx, 616);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const TIER_CARD_STYLES = {
  goat: {
    bgTop: '#FFFDF7', bgMid: '#FFF0EC', bgBot: '#FEF3C7',
    borderStops: ['#991B1B', '#DC2626', '#F59E0B', '#B91C1C'],
    barStops: ['#991B1B', '#DC2626', '#F59E0B'],
    ovrCol: '#B91C1C', badgeBg: '#B91C1C', badgeFg: '#FFFFFF', ringCol: '#DC2626',
  },
  legend: {
    bgTop: '#FFFFFF', bgMid: '#EFEAFF', bgBot: '#E2F8FF',
    borderStops: ['#06B6D4', '#4F46E5', '#A855F7', '#EC4899'],
    barStops: ['#06B6D4', '#4F46E5', '#EC4899'],
    ovrCol: '#4F46E5', badgeBg: '#4F46E5', badgeFg: '#FFFFFF', ringCol: '#6366F1',
  },
  allstar: {
    bgTop: '#FFFFFF', bgMid: '#FFFBEB', bgBot: '#FEF3C7',
    borderStops: ['#B45309', '#F59E0B', '#FDE047', '#D97706'],
    barStops: ['#B45309', '#F59E0B', '#FDE047'],
    ovrCol: '#B45309', badgeBg: '#D97706', badgeFg: '#FFFFFF', ringCol: '#D97706',
  },
  starter: {
    bgTop: '#FFFFFF', bgMid: '#F4F8FF', bgBot: '#EFF6FF',
    borderStops: ['#1D428A', '#2563EB', '#1D428A', '#C8102E'],
    barStops: ['#1D428A', '#2563EB', '#C8102E'],
    ovrCol: '#1D428A', badgeBg: '#1D428A', badgeFg: '#FFFFFF', ringCol: '#1D428A',
  },
  role: {
    bgTop: '#FFFFFF', bgMid: '#F8FAFC', bgBot: '#F1F5F9',
    borderStops: ['#CBD5E1', '#94A3B8', '#CBD5E1', '#94A3B8'],
    barStops: ['#0F766E', '#34D399', '#0F766E'],
    ovrCol: '#0F766E', badgeBg: '#F0FDFA', badgeFg: '#0F766E', ringCol: '#94A3B8',
  },
};

/**
 * Paint a crisp 3D 5-Tier Collector Trading Card (384x528) matching our exact v8.2 HTML cards!
 */
function buildPlayer3DCardTexture(playerInfo, portraitImg = null) {
  const W = 384;
  const H = 528;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const st = TIER_CARD_STYLES[playerInfo?.tierId] || TIER_CARD_STYLES.starter;

  // 1. 4-Side Metallic Tier Gradient Outer Frame
  const brd = ctx.createLinearGradient(0, 0, W, H);
  brd.addColorStop(0, st.borderStops[0]);
  brd.addColorStop(0.35, st.borderStops[1]);
  brd.addColorStop(0.7, st.borderStops[2]);
  brd.addColorStop(1, st.borderStops[3]);
  ctx.fillStyle = brd;
  ctx.fillRect(0, 0, W, H);

  // 2. Clean White-Primary Tinted Pearl Card Body
  const pad = playerInfo?.tierId === 'role' ? 9 : 14;
  const bg = ctx.createLinearGradient(0, pad, W, H - pad);
  bg.addColorStop(0, st.bgTop);
  bg.addColorStop(0.55, st.bgMid);
  bg.addColorStop(1, st.bgBot);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(pad, pad, W - pad * 2, H - pad * 2, 18);
  ctx.fill();

  // 3. Top Rarity Crown Bar
  const bar = ctx.createLinearGradient(pad, 0, W - pad, 0);
  bar.addColorStop(0, st.barStops[0]);
  bar.addColorStop(0.5, st.barStops[1]);
  bar.addColorStop(1, st.barStops[2]);
  ctx.fillStyle = bar;
  ctx.fillRect(pad, pad, W - pad * 2, 14);

  // 4. OVR Rating + Position + Rarity Pill
  ctx.fillStyle = st.ovrCol;
  ctx.font = '900 72px "Barlow Condensed", "Impact", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(String(playerInfo?.ovr ?? 80), 34, 42);

  ctx.fillStyle = '#64748B';
  ctx.font = '800 22px monospace';
  ctx.fillText(String(playerInfo?.pos || 'G'), 36, 114);

  const badgeTxt = String(playerInfo?.tierLabel || 'PRO').toUpperCase().slice(0, 8);
  ctx.fillStyle = st.badgeBg;
  ctx.beginPath();
  ctx.roundRect(W - 144, 48, 110, 38, 19);
  ctx.fill();
  ctx.fillStyle = st.badgeFg;
  ctx.font = '900 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeTxt, W - 89, 67);

  // 5. Real Headshot Portrait Frame
  const cx = W * 0.5;
  const cy = 248;
  const r = 92;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - r, cy - r, r * 2, r * 2, 22);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = st.ringCol;
  ctx.stroke();
  ctx.clip();

  if (portraitImg && portraitImg.naturalWidth > 0) {
    const sc = Math.max((r * 2) / portraitImg.naturalWidth, (r * 2) / portraitImg.naturalHeight) * 1.06;
    const dw = portraitImg.naturalWidth * sc;
    const dh = portraitImg.naturalHeight * sc;
    ctx.drawImage(portraitImg, cx - dw * 0.5, cy - dh * 0.44, dw, dh);
  } else {
    const nm = String(playerInfo?.name || 'NBA').trim();
    ctx.fillStyle = st.ovrCol;
    ctx.font = '900 58px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(nm.slice(0, 2).toUpperCase(), cx, cy);
  }
  ctx.restore();

  // 6. Player Name & Footer CTA Pill
  ctx.fillStyle = '#0F172A';
  ctx.font = '900 32px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(playerInfo?.name || 'All-Star').slice(0, 16), cx, 386);

  ctx.fillStyle = st.badgeBg === '#F0FDFA' ? '#0F172A' : st.badgeBg;
  ctx.beginPath();
  ctx.roundRect(42, 434, W - 84, 52, 14);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 21px sans-serif';
  ctx.fillText('DRAFT READY →', cx, 460);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Fallback procedural 3D Booster Pack mesh in case GLB is still loading on slow connections.
 */
function buildFallbackPackMesh() {
  const grp = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 2.52, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.08 })
  );
  body.name = 'PackBody';
  grp.add(body);
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(1.78, 0.28, 0.24),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.22, metalness: 0.34 })
  );
  cap.name = 'PackTopCap';
  cap.position.set(0, 1.32, 0);
  grp.add(cap);
  return grp;
}

/**
 * Project a viewport screen pixel coordinate (sx, sy) into 3D world space at plane `targetZ`!
 */
function screenToWorldAtZ(sx, sy, ww, hh, camera, targetZ) {
  const ndcX = (sx / ww) * 2 - 1;
  const ndcY = -(sy / hh) * 2 + 1;
  const v = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera);
  const dir = v.sub(camera.position).normalize();
  const dist = (targetZ - camera.position.z) / dir.z;
  return camera.position.clone().add(dir.multiplyScalar(dist));
}

export function dismissFullscreenPack3D() {
  if (!activeSession) return;
  const s = activeSession;
  activeSession = null;
  s.disposed = true;
  if (s.rafId) cancelAnimationFrame(s.rafId);
  if (s.autoCloseTimer) clearTimeout(s.autoCloseTimer);
  s.cleanup?.();
  try { s.renderer?.dispose?.(); } catch { /* ignore */ }
  s.overlay?.classList?.add('is-leaving');
  setTimeout(() => s.overlay?.remove?.(), 220);
}

/**
 * Launch Full-Screen Naked-Eye 3D Multi-Pack Carousel -> Choose 1 Pack -> Reveal Team Pack -> Swipe-to-Rip ->
 * Team's 3D Player Cards Erupt & Fly Directly Into the Draft Candidate Area!
 */
export function launchFullscreenPack3D({
  tm = 'LAL',
  year = null,
  teamCode = 'LAL',
  teamName = 'Los Angeles Lakers',
  teamColor = '#1D428A',
  logoUrl = '',
  tier = null,
  topPlayers = [],
  onRipStart = null,
  onCardLanded = null,
  onComplete = null,
} = {}) {
  if (typeof document === 'undefined' || !isWebGLSupported()) {
    playSfx('packRip');
    playSfx('cardFlip');
    onComplete?.();
    return null;
  }

  dismissFullscreenPack3D();

  const overlay = document.createElement('div');
  overlay.className = 'pack3d-fullscreen-overlay';
  overlay.id = 'pack3d-fullscreen-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', L('3D Multi-Pack Selection & Roster Eruption', '3D 多卡包抽选与球员卡飞入候选区'));

  overlay.innerHTML = `
    <canvas class="pack3d-fs-canvas" id="pack3d-fs-canvas"></canvas>
    <div class="pack3d-fs-hud" id="pack3d-fs-hud">
      <div class="pack3d-fs-kicker" id="pack3d-fs-kicker">
        <span class="pack3d-fs-dot"></span>
        <span id="pack3d-fs-kicker-txt">${esc(L('MYSTERY PACK VAULT · SHUFFLING TEAM PACKS', '3D 神秘卡包阵 · 正在洗牌展开多个卡包'))}</span>
      </div>

      <div class="pack3d-fan-prompt" id="pack3d-fan-prompt" hidden>
        <span class="pack3d-fan-prompt-main">${esc(L('HOVER & PICK ANY 3D MYSTERY PACK', '滑动悬停挑选任意一个 3D 神秘卡包 · 点击选中'))}</span>
      </div>

      <div class="pack3d-fs-reveal-banner" id="pack3d-fs-reveal-banner" hidden>
        <span class="pack3d-rev-code num" style="color:${esc(teamColor)}">${esc(teamCode)}${year ? ` '${String(year).slice(-2)}` : ''}</span>
        <span class="pack3d-rev-name">${esc(teamName)} ${esc(L('TEAM PACK', '专属卡包'))}</span>
        <span class="pack3d-rev-hint">${esc(L('Swipe right or click the pack below to RIP IT OPEN & release all players!', '向右划开或点击卡包撕开封条，释放全队球星进入选秀区！'))}</span>
      </div>

      <div class="pack3d-swipe-rail" id="pack3d-swipe-rail" hidden>
        <div class="pack3d-swipe-track">
          <div class="pack3d-swipe-fill" id="pack3d-swipe-fill"></div>
          <div class="pack3d-swipe-knob" id="pack3d-swipe-knob">✂</div>
          <span class="pack3d-swipe-label">${esc(L('SLIDE RIGHT OR CLICK PACK TO RIP OPEN →', '向右滑动撕开球队卡包 · 释放球员 →'))}</span>
        </div>
      </div>

      <button type="button" class="pack3d-fs-skip" id="pack3d-fs-skip">${esc(L('Quick Pick (Space)', '快速选包（空格）'))}</button>
    </div>
  `;

  document.body.appendChild(overlay);
  const canvas = overlay.querySelector('#pack3d-fs-canvas');
  const kickerTxt = overlay.querySelector('#pack3d-fs-kicker-txt');
  const fanPrompt = overlay.querySelector('#pack3d-fan-prompt');
  const revealBanner = overlay.querySelector('#pack3d-fs-reveal-banner');
  const swipeRail = overlay.querySelector('#pack3d-swipe-rail');
  const swipeFill = overlay.querySelector('#pack3d-swipe-fill');
  const swipeKnob = overlay.querySelector('#pack3d-swipe-knob');
  const skipBtn = overlay.querySelector('#pack3d-fs-skip');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    overlay.remove();
    onComplete?.();
    return null;
  }

  const dpr = Math.min(1.75, window.devicePixelRatio || 1);
  const W = window.innerWidth || 1280;
  const H = window.innerHeight || 800;
  const initNarrow = W < 620;
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, W / H, 0.1, 100);
  camera.position.set(0, 0.14, 6.8);
  camera.lookAt(0, 0, 0);

  // Zero-Hitch 5-Point Off-Axis Studio Lighting (keeps white foil & brushed platinum bright with ZERO glare washout!)
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 1.50));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.62);
  keyLight.position.set(4.5, 6.8, 7.8);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xf8fafc, 0.58);
  fillLight.position.set(-3.4, -3.2, 8.2);
  scene.add(fillLight);
  const rimBlue = new THREE.DirectionalLight(0x60a5fa, 0.88);
  rimBlue.position.set(-6.5, 2.2, 3.6);
  scene.add(rimBlue);
  const rimRed = new THREE.DirectionalLight(0xf87171, 0.84);
  rimRed.position.set(6.5, -1.8, 3.6);
  scene.add(rimRed);

  // =========================================================================
  // 1. MULTI-PACK 3D VAULT: 9 (Desktop) / 7 (Mobile) Blender 3D Booster Packs!
  // =========================================================================
  const PACK_N = initNarrow ? 7 : 9;
  const packsGroup = new THREE.Group();
  scene.add(packsGroup);

  // Franchise Front Sticker (mounted onto whichever pack the player selects, revealed mid-360° spin!)
  const stickerMat = new THREE.MeshStandardMaterial({
    map: buildTeamPackStickerTexture({ teamCode, teamName, year, tier, teamColor, logoImg: null }),
    roughness: 0.58,
    metalness: 0.04,
  });
  const stickerMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.54, 1.98), stickerMat);
  // Positioned flush over PackBody front face (Y in [-1.34, +0.92] -> center -0.21, max Z = 0.237)
  stickerMesh.position.set(0, -0.21, 0.255);
  stickerMesh.visible = false;

  if (logoUrl) {
    loadImgSafe(logoUrl).then((img) => {
      if (!img || session.disposed) return;
      const old = stickerMat.map;
      stickerMat.map = buildTeamPackStickerTexture({ teamCode, teamName, year, tier, teamColor, logoImg: img });
      stickerMat.needsUpdate = true;
      old?.dispose?.();
    });
  }

  const packs = [];
  const hitProxies = []; // Invisible Box hitboxes for ultra-reliable Three.js Raycasting!
  const hitGeo = new THREE.BoxGeometry(1.85, 2.70, 0.55);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  for (let i = 0; i < PACK_N; i++) {
    const root = new THREE.Group();
    const proxy = new THREE.Mesh(hitGeo, hitMat);
    proxy.userData = { packIdx: i };
    root.add(proxy);
    hitProxies.push(proxy);

    const visual = buildFallbackPackMesh();
    root.add(visual);
    packsGroup.add(root);

    packs.push({
      idx: i,
      root,
      visual,
      topCap: visual.getObjectByName('PackTopCap') || null,
      capRestPos: new THREE.Vector3(0, 1.32, 0),
      px: 0, py: -1.4, pz: -10 - i * 0.15,
      rx: 0.25, ry: -Math.PI * 0.4, rz: 0,
      sc: 0.42,
      lift: 0,
      partOffset: 0,
      snapPos: new THREE.Vector3(),
      snapRot: new THREE.Euler(),
      snapScale: 0.72,
    });
  }

  // Upgrade all PACK_N packs with our real Blender 5.2 Pearl-White NBA 3D Booster Pack GLB!
  loadMysteryPackModel().then((glb) => {
    if (!glb || session.disposed) return;
    // Tune PBR materials once cleanly so white pearl & brushed silver gleam with zero PMREM stall!
    glb.traverse((o) => {
      if (o.isMesh && o.material) {
        if (o.material.name?.includes('Silver')) {
          o.material.color = new THREE.Color(0xf1f5f9);
          o.material.metalness = 0.34;
          o.material.roughness = 0.22;
        } else if (o.material.name?.includes('White')) {
          o.material.color = new THREE.Color(0xffffff);
          o.material.metalness = 0.08;
          o.material.roughness = 0.22;
        }
      }
    });
    for (const pk of packs) {
      const cloned = glb.clone(true);
      cloned.scale.setScalar(1.0);
      let foundCap = null;
      cloned.traverse((o) => {
        if (o.name === 'PackTopCap') foundCap = o;
      });
      pk.root.remove(pk.visual);
      pk.visual = cloned;
      pk.topCap = foundCap;
      pk.capRestPos = foundCap ? foundCap.position.clone() : new THREE.Vector3(0, 1.32, 0);
      pk.root.add(cloned);
    }
    // Re-attach sticker cleanly if already revealed
    if (stickerMesh.parent && session.chosenPackIdx >= 0) {
      const chosen = packs[session.chosenPackIdx];
      if (chosen) chosen.root.add(stickerMesh);
    }
  });

  // =========================================================================
  // 2. REAL 3D PLAYER COLLECTOR CARDS (Erupt out of the torn team pack into the Candidate Area!)
  // =========================================================================
  const effectivePlayers = Array.isArray(topPlayers) && topPlayers.length > 0
    ? topPlayers.slice(0, 8)
    : Array.from({ length: 6 }, (_, idx) => ({
        id: `demo_${idx}`,
        name: `${teamCode} Star #${idx + 1}`,
        ovr: Math.max(55, 90 - idx * 6),
        pos: ['PG', 'SG', 'SF', 'PF', 'C', '6TH'][idx % 6],
        tierId: idx === 0 ? 'goat' : idx === 1 ? 'legend' : idx === 2 ? 'allstar' : 'starter',
        tierLabel: idx === 0 ? 'GOAT' : idx === 1 ? 'OPAL' : idx === 2 ? 'GOLD' : 'PRO',
      }));

  const CARD_N = effectivePlayers.length;
  const cardGeo = new THREE.BoxGeometry(1.38, 1.92, 0.026);
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.24, roughness: 0.34 });
  const cardBackMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.62, metalness: 0.04 });

  const eruptGroup = new THREE.Group();
  scene.add(eruptGroup);
  const eruptCards = [];

  for (let i = 0; i < CARD_N; i++) {
    const pInfo = effectivePlayers[i];
    const frontMat = new THREE.MeshStandardMaterial({
      map: buildPlayer3DCardTexture(pInfo, null),
      roughness: 0.60,
      metalness: 0.03,
    });
    const mesh = new THREE.Mesh(cardGeo, [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, cardBackMat]);
    // Pre-warmed at micro-scale on frame 1 so erupting has ZERO WebGL shader stall!
    mesh.visible = true;
    mesh.position.set(0, 0, -8);
    mesh.scale.setScalar(0.0001);
    eruptGroup.add(mesh);

    eruptCards.push({
      idx: i,
      pInfo,
      mesh,
      frontMat,
      // Apex burst coordinates in Naked-Eye 3D foreground (close to camera!)
      apexPos: new THREE.Vector3(),
      apexRot: new THREE.Euler(),
      // Exact projected 3D coordinates of the real HTML `.draft-tc-card` target slot below!
      landPos: new THREE.Vector3(),
      landScale: 0.52,
      landedFired: false,
    });

    // Load real player portrait asynchronously right while user picks their pack!
    if (pInfo.playerObj) {
      loadCanvasHeadshot(pInfo.playerObj, { ver: pInfo.ver, tm: pInfo.tm, timeoutMs: 2200 }).then((img) => {
        if (!img || session.disposed) return;
        const old = frontMat.map;
        frontMat.map = buildPlayer3DCardTexture(pInfo, img);
        frontMat.needsUpdate = true;
        old?.dispose?.();
      }).catch(() => {});
    }
  }

  // Pre-compile all pack & card shaders before first interaction!
  try { renderer.compile(scene, camera); } catch { /* ignore */ }

  // =========================================================================
  // 3. 140 Metallic Foil Confetti Shards (Sparks on Team Reveal & Pack Rip!)
  // =========================================================================
  const SHARD_N = 140;
  const shardGeo = new THREE.PlaneGeometry(0.14, 0.08);
  const shardColors = [0xffffff, 0x1d428a, 0xc8102e, 0xf59e0b, hexStringToInt(teamColor)];
  const shards = [];
  const shardGroup = new THREE.Group();
  scene.add(shardGroup);
  for (let i = 0; i < SHARD_N; i++) {
    const sm = new THREE.MeshBasicMaterial({ color: shardColors[i % shardColors.length], side: THREE.DoubleSide, transparent: true, opacity: 0 });
    const mesh = new THREE.Mesh(shardGeo, sm);
    mesh.visible = false;
    shardGroup.add(mesh);
    shards.push({ mesh, vel: new THREE.Vector3(), rotVel: new THREE.Vector3(), life: 0 });
  }

  const launch3DShards = (originY = 0.25, count = SHARD_N, speedMult = 1.0) => {
    const n = Math.min(SHARD_N, count);
    for (let i = 0; i < n; i++) {
      const s = shards[i];
      const ang = Math.random() * Math.PI * 2;
      const spd = (2.4 + Math.random() * 5.6) * speedMult;
      s.mesh.visible = true;
      s.mesh.position.set((Math.random() - 0.5) * 0.9, originY + (Math.random() - 0.5) * 0.4, 1.4);
      s.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      s.vel.set(Math.cos(ang) * spd, Math.abs(Math.sin(ang)) * spd * 0.72 + 1.9, (2.2 + Math.random() * 4.8) * speedMult);
      s.rotVel.set((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11, (Math.random() - 0.5) * 9);
      s.life = 0.85 + Math.random() * 0.45;
      s.mesh.material.opacity = 1;
    }
  };

  // Compute exact 3D curved arc showcase coordinates for Mystery Pack `idx` in `0..(PACK_N-1)`!
  function getPackArcTransform(idx, isNarrow, lift = 0, partOffset = 0) {
    const t = PACK_N > 1 ? (idx / (PACK_N - 1)) * 2 - 1 : 0; // -1 .. +1
    const maxAng = isNarrow ? 0.42 : 0.62;
    const ang = t * maxAng + partOffset * 0.085;
    const fanRad = isNarrow ? 2.85 : 5.05;
    const baseY = isNarrow ? -2.65 : -4.65;
    const liftDist = lift * (isNarrow ? 0.55 : 0.82);
    const r = fanRad + liftDist;
    // Strict monotonic Z-planes (`idx * 0.34`) prevent any 3D booster pack crest/body intersection!
    return {
      x: Math.sin(ang) * r + partOffset * (isNarrow ? 0.14 : 0.20),
      y: baseY + Math.cos(ang) * r,
      z: (isNarrow ? -3.4 : -1.4) + idx * 0.34 + lift * 1.35,
      rotZ: -ang * 0.84,
      rotY: -t * 0.16 + lift * 0.05,
      rotX: -0.04 + lift * 0.08,
      scale: (isNarrow ? 0.54 : 0.72) + lift * 0.14,
    };
  }

  // State machine: 'pack_shuffle' -> 'pack_pick' -> 'pack_reveal' -> 'pack_rip_ready' -> 'cards_erupt' -> 'done'
  const session = {
    disposed: false,
    overlay,
    renderer,
    phase: 'pack_shuffle',
    phaseT: 0,
    shuffleElapsed: 0,
    eruptElapsed: 0,
    shuffleSfxPlayed: false,
    revealStickerShown: false,
    tearProgress: 0,
    hoveredPackIdx: -1,
    chosenPackIdx: Math.floor(PACK_N / 2),
    mouseX: 0,
    mouseY: 0,
    rafId: null,
    autoCloseTimer: null,
    ripStarted: false,
    finishedCallbackFired: false,
  };
  activeSession = session;

  playSfx('swap', { pitch: 1.12, volume: 0.78 });

  const raycaster = new THREE.Raycaster();
  const ndcPtr = new THREE.Vector2();

  const finishAndClose = () => {
    if (session.finishedCallbackFired) return;
    session.finishedCallbackFired = true;
    // Guarantee every DOM candidate card is cleanly revealed even on instant skip!
    for (let i = 0; i < CARD_N; i++) {
      if (!eruptCards[i].landedFired) {
        eruptCards[i].landedFired = true;
        onCardLanded?.(i);
      }
    }
    dismissFullscreenPack3D();
    onComplete?.();
  };

  /**
   * ACT 3: User picked Mystery Pack `idx` -> zoom forward & spin 360° revealing WHICH TEAM PACK it is!
   */
  const selectMysteryPack = (chosenIdx) => {
    if (session.phase !== 'pack_shuffle' && session.phase !== 'pack_pick') return;
    const idx = Math.max(0, Math.min(PACK_N - 1, chosenIdx));
    session.chosenPackIdx = idx;
    session.phase = 'pack_reveal';
    session.phaseT = 0;
    session.revealStickerShown = false;

    for (const pk of packs) {
      pk.snapPos.copy(pk.root.position);
      pk.snapRot.copy(pk.root.rotation);
      pk.snapScale = pk.root.scale.x;
    }

    // Mount the franchise sticker onto the chosen pack (hidden until spin crosses 90°)
    const chosen = packs[idx];
    chosen.root.add(stickerMesh);
    stickerMesh.visible = false;

    if (fanPrompt) fanPrompt.hidden = true;
    if (kickerTxt) kickerTxt.textContent = L('PACK SELECTED · IDENTIFYING FRANCHISE...', '已选中卡包 · 正在揭晓所属球队……');
    if (skipBtn) skipBtn.textContent = L('Rip Team Pack (Space)', '立刻撕开卡包（空格）');
    playSfx('cardPull');
  };

  /**
   * ACT 5: User swipes/rips the revealed Team Pack -> REAL 3D PLAYER CARDS ERUPT OUT & DIVE INTO CANDIDATE AREA!
   */
  const ripTeamPackAndEruptCards = () => {
    if (session.phase === 'cards_erupt' || session.phase === 'done') return;
    session.phase = 'cards_erupt';
    session.eruptElapsed = 0;
    session.tearProgress = 1;
    session.ripStarted = true;

    if (swipeFill) swipeFill.style.width = '100%';
    if (swipeKnob) swipeKnob.style.left = '100%';
    if (swipeRail) swipeRail.hidden = true;
    if (revealBanner) revealBanner.hidden = true;
    if (fanPrompt) fanPrompt.hidden = true;
    if (kickerTxt) kickerTxt.textContent = L(`${teamCode} ROSTER RELEASED · FLYING TO DRAFT POOL!`, `${teamCode} 球星卡破包而出 · 正在飞入备选区！`);
    if (skipBtn) skipBtn.textContent = L('Finish (Space)', '直接完成（空格）');

    // Lighten overlay backdrop so user can CLEARLY SEE the Candidate Pool underneath as 3D cards dive straight into it!
    overlay.classList.add('is-erupting');

    // Immediately render the Candidate Grid behind the transparent 3D canvas & read real slot rects!
    const landingRects = onRipStart?.() || [];
    const ww = window.innerWidth || 1280;
    const hh = window.innerHeight || 800;
    const isNarrow = ww < 620;
    const landPlaneZ = -1.2;

    const chosen = packs[session.chosenPackIdx];
    for (let i = 0; i < PACK_N; i++) {
      if (i !== session.chosenPackIdx) packs[i].root.visible = false;
    }
    const originX = chosen ? chosen.root.position.x : 0;
    const originY = chosen ? chosen.root.position.y + 0.45 : 0.4;
    const originZ = chosen ? chosen.root.position.z + 0.15 : 0.8;

    // Configure each 3D Player Card's Naked-Eye 3D Fountain Apex + Exact Projected DOM Slot Target!
    let hasTopTier = false;
    for (let i = 0; i < CARD_N; i++) {
      const ec = eruptCards[i];
      if (ec.pInfo?.tierId === 'goat' || ec.pInfo?.tierId === 'legend') hasTopTier = true;
      ec.mesh.visible = true;
      ec.mesh.position.set(originX, originY, originZ);
      ec.mesh.rotation.set(0.18, 0, 0);
      ec.mesh.scale.setScalar(0.36);
      ec.landedFired = false;

      // Dramatic Naked-Eye 3D Pop-Out Fountain Fan cleanly framed inside viewport (`z = +1.35..+1.85`!)
      const frac = CARD_N > 1 ? (i / (CARD_N - 1)) * 2 - 1 : 0;
      const rowOff = i % 2 === 0 ? 0.34 : -0.24;
      ec.apexPos.set(
        frac * (isNarrow ? 1.15 : 2.95),
        (isNarrow ? 0.25 : 0.42) + rowOff - Math.abs(frac) * 0.28,
        (isNarrow ? 0.35 : 1.35) + (1 - Math.abs(frac)) * 0.48 + i * 0.045
      );
      ec.apexRot.set(
        -0.10 + (i % 2 ? 0.05 : -0.04),
        -frac * 0.22,
        -frac * 0.16
      );

      // Map real HTML `.draft-tc-card` slot screen center -> exact 3D world landing coordinate!
      const rect = landingRects[i];
      if (rect && rect.width > 10 && rect.height > 10) {
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        ec.landPos.copy(screenToWorldAtZ(cx, cy, ww, hh, camera, landPlaneZ));
        // Compute exact 3D world width matching the real HTML card width at `landPlaneZ`!
        const leftW = screenToWorldAtZ(rect.left, cy, ww, hh, camera, landPlaneZ);
        const rightW = screenToWorldAtZ(rect.right, cy, ww, hh, camera, landPlaneZ);
        const worldCardW = Math.abs(rightW.x - leftW.x);
        ec.landScale = Math.max(0.28, Math.min(1.15, worldCardW / 1.38));
      } else {
        // Graceful fallback lower-grid spread if DOM slot isn't visible
        const cols = isNarrow ? 2 : 4;
        const col = i % cols;
        const row = Math.floor(i / cols);
        const sx = ww * (0.18 + ((col + 0.5) / cols) * 0.64);
        const sy = hh * (0.58 + row * 0.24);
        ec.landPos.copy(screenToWorldAtZ(sx, sy, ww, hh, camera, landPlaneZ));
        ec.landScale = isNarrow ? 0.45 : 0.62;
      }
    }

    playSfx('packRip');
    playSfx('cardFan');
    if (hasTopTier) playSfx('legendWalkout', { volume: 0.55 });
    launch3DShards(0.35, SHARD_N, 1.15);
  };

  const raycastMysteryPack = (clientX, clientY) => {
    const ww = window.innerWidth || 1280;
    const hh = window.innerHeight || 800;
    ndcPtr.x = (clientX / ww) * 2 - 1;
    ndcPtr.y = -(clientY / hh) * 2 + 1;
    raycaster.setFromCamera(ndcPtr, camera);
    const hits = raycaster.intersectObjects(hitProxies, false);
    if (hits.length > 0) {
      return hits[0].object.userData.packIdx;
    }
    return -1;
  };

  // Interactive Pointer Handling for BOTH Act 2 (3D Multi-Pack Pick) AND Act 4 (Swipe-to-Rip Team Pack)!
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragMoved = false;
  let dragPackIdx = -1;
  let lastTickStep = 0;

  const onPointerDown = (e) => {
    if (e.target === skipBtn) return;
    if (session.phase === 'pack_pick') {
      const hitIdx = raycastMysteryPack(e.clientX, e.clientY);
      dragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragPackIdx = hitIdx >= 0 ? hitIdx : (session.hoveredPackIdx >= 0 ? session.hoveredPackIdx : Math.floor(PACK_N / 2));
      session.hoveredPackIdx = dragPackIdx;
      return;
    }
    if (session.phase === 'pack_rip_ready') {
      dragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      lastTickStep = 0;
    }
  };

  const onPointerMove = (e) => {
    const ww = window.innerWidth || 1280;
    const hh = window.innerHeight || 800;
    session.mouseX = ((e.clientX / ww) - 0.5) * 2;
    session.mouseY = ((e.clientY / hh) - 0.5) * 2;

    if (session.phase === 'pack_pick') {
      if (dragging && dragPackIdx >= 0) {
        const dy = dragStartY - e.clientY;
        if (dy > 38) {
          dragging = false;
          selectMysteryPack(dragPackIdx);
          return;
        }
      }
      const hitIdx = raycastMysteryPack(e.clientX, e.clientY);
      if (hitIdx !== session.hoveredPackIdx) {
        session.hoveredPackIdx = hitIdx;
        overlay.style.cursor = hitIdx >= 0 ? 'pointer' : 'default';
        if (hitIdx >= 0) playSfx('hover');
      }
      return;
    }

    if (!dragging || session.phase !== 'pack_rip_ready') return;
    const dx = Math.abs(e.clientX - dragStartX);
    if (dx > 10) dragMoved = true;
    const span = Math.min(250, ww * 0.42);
    const prog = Math.max(0, Math.min(1, dx / span));
    session.tearProgress = prog;
    if (swipeFill) swipeFill.style.width = `${(prog * 100).toFixed(0)}%`;
    if (swipeKnob) swipeKnob.style.left = `${(prog * 100).toFixed(0)}%`;
    const step = Math.floor(prog * 5);
    if (step > lastTickStep) {
      lastTickStep = step;
      playSfx('tick', { pitch: 0.9 + prog * 0.5, volume: 0.72 });
    }
    if (prog >= 0.44) {
      dragging = false;
      ripTeamPackAndEruptCards();
    }
  };

  const onPointerUp = () => {
    if (!dragging) return;
    dragging = false;
    if (session.phase === 'pack_pick') {
      selectMysteryPack(dragPackIdx >= 0 ? dragPackIdx : Math.floor(PACK_N / 2));
      return;
    }
    if (session.phase === 'pack_rip_ready') {
      if (!dragMoved) {
        ripTeamPackAndEruptCards();
      } else {
        session.tearProgress = 0;
        lastTickStep = 0;
        if (swipeFill) swipeFill.style.width = '0%';
        if (swipeKnob) swipeKnob.style.left = '0%';
      }
    }
  };

  const handleQuickAdvance = () => {
    if (session.phase === 'pack_shuffle' || session.phase === 'pack_pick') {
      selectMysteryPack(session.hoveredPackIdx >= 0 ? session.hoveredPackIdx : Math.floor(PACK_N / 2));
    } else if (session.phase === 'pack_reveal' || session.phase === 'pack_rip_ready') {
      ripTeamPackAndEruptCards();
    } else {
      finishAndClose();
    }
  };

  const onKeyDown = (e) => {
    if (e.code === 'Space' || e.key === 'Enter') {
      e.preventDefault();
      handleQuickAdvance();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (!session.ripStarted) onRipStart?.();
      finishAndClose();
    }
  };

  const onResize = () => {
    if (session.disposed) return;
    const nw = window.innerWidth || 1280;
    const nh = window.innerHeight || 800;
    renderer.setSize(nw, nh, false);
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
  };

  skipBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    handleQuickAdvance();
  });
  overlay.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);

  session.cleanup = () => {
    overlay.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
  };

  // =========================================================================
  // 4. LIQUID-SILK 60FPS ANIMATION LOOP
  // =========================================================================
  let lastTs = performance.now();
  let smoothDt = 1 / 60;

  const tick = (now) => {
    if (session.disposed) return;
    session.rafId = requestAnimationFrame(tick);
    const rawDt = Math.min(0.036, Math.max(0.004, (now - lastTs) / 1000));
    lastTs = now;
    smoothDt += (rawDt - smoothDt) * 0.45;
    const dt = smoothDt;
    const tSec = now * 0.001;
    const isNarrow = (window.innerWidth || 1280) < 620;
    const heroY = isNarrow ? 0.08 : -0.14;
    const heroZ = isNarrow ? -0.65 : 0.72;
    const heroScale = isNarrow ? 0.90 : 0.94;

    if (session.phase === 'pack_shuffle') {
      // ACT 1: Silky Multi-Pack Naked-Eye 3D Carousel Burst -> Polar-Arc Fan Spread (1.35s, zero freeze!)
      session.shuffleElapsed += dt;
      const st = session.shuffleElapsed;
      if (st >= 0.14 && !session.shuffleSfxPlayed) {
        session.shuffleSfxPlayed = true;
        playSfx('cardFan');
      }

      const maxAng = isNarrow ? 0.42 : 0.62;
      const fanRad = isNarrow ? 2.85 : 5.05;
      const baseY = isNarrow ? -2.65 : -4.65;
      const aPos = 1 - Math.exp(-20 * dt);
      const aRot = 1 - Math.exp(-18 * dt);

      for (let i = 0; i < PACK_N; i++) {
        const pk = packs[i];
        const ft = getPackArcTransform(i, isNarrow, 0, 0);
        const startT = i * 0.055;
        const u = smootherstep((st - startT) / 0.85);
        const tNorm = PACK_N > 1 ? (i / (PACK_N - 1)) * 2 - 1 : 0;
        // Polar-arc swirl burst straight out of deep screen toward viewer!
        const curAng = tNorm * maxAng * u;
        const swirlPopZ = Math.sin(u * Math.PI) * 1.1;

        const tx = Math.sin(curAng) * fanRad;
        const ty = THREE.MathUtils.lerp(-1.6, baseY + Math.cos(curAng) * fanRad, u) + Math.sin(u * Math.PI) * 0.55;
        const tz = THREE.MathUtils.lerp(-11.0, ft.z, u) + swirlPopZ;
        const rx = THREE.MathUtils.lerp(0.32, ft.rotX, u);
        const ry = THREE.MathUtils.lerp(-Math.PI * 0.75, ft.rotY, u);
        const rz = -curAng * 0.86;
        const ts = THREE.MathUtils.lerp(0.38, ft.scale, u);

        pk.px += (tx - pk.px) * aPos;
        pk.py += (ty - pk.py) * aPos;
        pk.pz += (tz - pk.pz) * aPos;
        pk.rx += (rx - pk.rx) * aRot;
        pk.ry += (ry - pk.ry) * aRot;
        pk.rz += (rz - pk.rz) * aRot;
        pk.sc += (ts - pk.sc) * aPos;

        pk.root.position.set(pk.px, pk.py, pk.pz);
        pk.root.rotation.set(pk.rx, pk.ry, pk.rz);
        pk.root.scale.setScalar(pk.sc);
      }

      if (st >= 1.32) {
        session.phase = 'pack_pick';
        if (kickerTxt) kickerTxt.textContent = L('PICK YOUR 3D MYSTERY TEAM PACK', '请挑选任意一个 3D 神秘卡包');
        if (fanPrompt) fanPrompt.hidden = false;
      }
    } else if (session.phase === 'pack_pick') {
      // ACT 2: Interactive Raycasted Naked-Eye 3D Multi-Pack Fan!
      const damp = 1 - Math.exp(-13 * dt);
      const track = 1 - Math.exp(-15 * dt);
      for (let i = 0; i < PACK_N; i++) {
        const pk = packs[i];
        const targetLift = i === session.hoveredPackIdx ? 1.0 : 0.0;
        const targetPart = session.hoveredPackIdx < 0
          ? 0
          : (i < session.hoveredPackIdx ? -1 : i > session.hoveredPackIdx ? 1 : 0)
            * Math.max(0, 1 - Math.abs(i - session.hoveredPackIdx) * 0.35);
        pk.lift += (targetLift - pk.lift) * damp;
        pk.partOffset += (targetPart - pk.partOffset) * damp;

        const ft = getPackArcTransform(i, isNarrow, pk.lift, pk.partOffset);
        const breathe = Math.sin(tSec * 2.1 + i * 0.5) * 0.035;

        pk.px += (ft.x - pk.px) * track;
        pk.py += ((ft.y + breathe) - pk.py) * track;
        pk.pz += (ft.z - pk.pz) * track;
        pk.rx += ((ft.rotX + session.mouseY * 0.09) - pk.rx) * track;
        pk.ry += ((ft.rotY + session.mouseX * 0.14) - pk.ry) * track;
        pk.rz += (ft.rotZ - pk.rz) * track;
        pk.sc += (ft.scale - pk.sc) * track;

        pk.root.position.set(pk.px, pk.py, pk.pz);
        pk.root.rotation.set(pk.rx, pk.ry, pk.rz);
        pk.root.scale.setScalar(pk.sc);
      }
    } else if (session.phase === 'pack_reveal') {
      // ACT 3: Chosen 3D Booster Pack swoops close in Naked-Eye 3D & spins 360° unveiling the Team Crest!
      session.phaseT = Math.min(1, session.phaseT + dt / 0.88);
      const u = session.phaseT;
      const e = smootherstep(u);

      for (let i = 0; i < PACK_N; i++) {
        const pk = packs[i];
        if (i === session.chosenPackIdx) {
          const popZ = Math.sin(u * Math.PI) * 0.65;
          pk.root.position.set(
            bezier1D(pk.snapPos.x, pk.snapPos.x * 0.7, pk.snapPos.x * 0.15, 0, e),
            bezier1D(pk.snapPos.y, pk.snapPos.y + 0.75, 0.38, heroY, e),
            THREE.MathUtils.lerp(pk.snapPos.z, heroZ, e) + popZ
          );
          pk.root.rotation.set(
            THREE.MathUtils.lerp(pk.snapRot.x, 0.04, e),
            THREE.MathUtils.lerp(pk.snapRot.y, Math.PI * 2 - 0.16, e),
            THREE.MathUtils.lerp(pk.snapRot.z, 0, e)
          );
          pk.root.scale.setScalar(THREE.MathUtils.lerp(pk.snapScale, heroScale, e));

          // Reveal franchise sticker right as the pack crosses edge-on mid-spin!
          if (u >= 0.42 && !session.revealStickerShown) {
            session.revealStickerShown = true;
            // Hide generic mystery emblem nodes on THIS chosen pack so the Franchise Sticker sits 100% flush!
            pk.visual.traverse((o) => {
              if (['PackCrestBall', 'PackCrestRing', 'PackShieldBlue', 'PackShieldRed', 'BarTopBlue', 'BarBotRed'].includes(o.name)) {
                o.visible = false;
              }
            });
            stickerMesh.visible = true;
            playSfx('cardFlip');
            launch3DShards(0.24, 72, 0.85);
          }
        } else {
          // Staggered organic cascade away for unselected packs
          const delay = Math.abs(i - session.chosenPackIdx) * 0.03;
          const du = smootherstep((u - delay) / 0.52);
          pk.root.position.set(
            pk.snapPos.x * (1 + du * 0.45),
            pk.snapPos.y - du * 6.0,
            pk.snapPos.z - du * 2.4
          );
          pk.root.rotation.z = pk.snapRot.z * (1 + du * 0.8);
          if (du >= 0.99) pk.root.visible = false;
        }
      }

      if (u >= 1) {
        session.phase = 'pack_rip_ready';
        if (kickerTxt) kickerTxt.textContent = L(`${teamCode} TEAM PACK · SWIPE TO RIP OPEN!`, `已抽中 ${teamCode} 球队卡包 · 划开释放全队球星！`);
        if (revealBanner) revealBanner.hidden = false;
        if (swipeRail) swipeRail.hidden = false;
        overlay.style.cursor = 'grab';
      }
    } else if (session.phase === 'pack_rip_ready') {
      // ACT 4: Revealed Team Pack floats close in Naked-Eye 3D, peeling top silver seal as user swipes!
      const pk = packs[session.chosenPackIdx];
      if (pk) {
        const damp = 1 - Math.exp(-8.5 * dt);
        const targetRY = -0.14 + session.mouseX * 0.42 + Math.sin(tSec * 1.4) * 0.10;
        const targetRX = 0.04 + session.mouseY * 0.22 + Math.cos(tSec * 1.1) * 0.035;
        // Normalize rotation near 0 after 2*PI spin
        if (pk.root.rotation.y > Math.PI) pk.root.rotation.y -= Math.PI * 2;
        pk.root.rotation.y += (targetRY - pk.root.rotation.y) * damp;
        pk.root.rotation.x += (targetRX - pk.root.rotation.x) * damp;
        pk.root.position.y = heroY + Math.sin(tSec * 2.2) * 0.06;
        pk.root.position.z = heroZ + session.tearProgress * 0.44;

        if (pk.topCap) {
          const p = session.tearProgress;
          pk.topCap.position.set(pk.capRestPos.x + p * 0.72, pk.capRestPos.y + p * 0.34, pk.capRestPos.z + p * 0.30);
          pk.topCap.rotation.set(p * 0.45, p * 0.60, -p * 0.55);
        }
      }
    } else if (session.phase === 'cards_erupt') {
      // ACT 5: Torn Pack drops away while 8 REAL 3D Player Cards ERUPT in Naked-Eye 3D & DIVE INTO THE CANDIDATE POOL!
      session.eruptElapsed += dt;
      const et = session.eruptElapsed;

      // 5A: Torn Team Pack top cap blasts away & pouch sinks cleanly
      const pk = packs[session.chosenPackIdx];
      if (pk && pk.root.visible) {
        const pU = smootherstep(et / 0.44);
        if (pk.topCap) {
          pk.topCap.visible = pU < 0.85;
          pk.topCap.position.set(pk.capRestPos.x + pU * 5.2, pk.capRestPos.y + pU * 4.2, pk.capRestPos.z + pU * 4.6);
          pk.topCap.rotation.set(pU * 3.2, pU * 4.4, -pU * 3.8);
        }
        pk.root.position.y = THREE.MathUtils.lerp(0.24, -5.8, pU);
        pk.root.position.z = THREE.MathUtils.lerp(heroZ, -3.0, pU);
        pk.root.rotation.x = THREE.MathUtils.lerp(0.04, 0.75, pU);
        if (pU >= 0.99) pk.root.visible = false;
      }

      // 5B: Each 3D Player Trading Card Erupts Out -> Hovers in Naked-Eye 3D Foreground -> Dives Into Exact DOM Slot!
      const originX = 0;
      const originY = 0.45;
      const originZ = heroZ + 0.2;
      let allLanded = true;

      for (let i = 0; i < CARD_N; i++) {
        const ec = eruptCards[i];
        const eruptStart = i * 0.032;
        const eruptDur = 0.48;
        const diveStart = 0.64 + i * 0.068;
        const diveDur = 0.44;

        if (et < diveStart) {
          allLanded = false;
          const eu = smootherstep((et - eruptStart) / eruptDur);
          const bx = bezier1D(originX, originX + ec.apexPos.x * 0.35, ec.apexPos.x * 0.92, ec.apexPos.x, eu);
          const by = bezier1D(originY, originY + 1.55, ec.apexPos.y + 0.48, ec.apexPos.y, eu);
          const bz = bezier1D(originZ, originZ + 1.1, ec.apexPos.z + 0.35, ec.apexPos.z, eu);
          const hoverBob = et > eruptStart + eruptDur ? Math.sin(tSec * 4.2 + i * 0.7) * 0.05 : 0;

          ec.mesh.position.set(bx, by + hoverBob, bz);
          ec.mesh.rotation.set(
            THREE.MathUtils.lerp(0.35, ec.apexRot.x, eu),
            THREE.MathUtils.lerp(Math.PI * 0.85, ec.apexRot.y, eu),
            THREE.MathUtils.lerp(0, ec.apexRot.z, eu)
          );
          ec.mesh.scale.setScalar(THREE.MathUtils.lerp(0.32, isNarrow ? 0.56 : 0.74, eu));
        } else {
          const du = smootherstep((et - diveStart) / diveDur);
          if (du < 0.97) {
            allLanded = false;
            const bx = bezier1D(ec.apexPos.x, ec.apexPos.x * 0.9, ec.landPos.x, ec.landPos.x, du);
            const by = bezier1D(ec.apexPos.y, ec.apexPos.y + 0.55, ec.landPos.y + 0.55, ec.landPos.y, du);
            const bz = bezier1D(ec.apexPos.z, ec.apexPos.z + 0.35, ec.landPos.z + 0.8, ec.landPos.z, du);
            ec.mesh.position.set(bx, by, bz);
            ec.mesh.rotation.set(
              THREE.MathUtils.lerp(ec.apexRot.x, 0, du),
              THREE.MathUtils.lerp(ec.apexRot.y, 0, du),
              THREE.MathUtils.lerp(ec.apexRot.z, 0, du)
            );
            ec.mesh.scale.setScalar(THREE.MathUtils.lerp(isNarrow ? 0.56 : 0.74, ec.landScale, du));
          } else {
            ec.mesh.visible = false;
            if (!ec.landedFired) {
              ec.landedFired = true;
              playSfx('comboPop', { step: Math.min(7, i), volume: 0.55 });
              onCardLanded?.(i);
            }
          }
        }
      }

      if (allLanded && et >= 0.64 + CARD_N * 0.068 + 0.36) {
        session.phase = 'done';
        finishAndClose();
      }
    }

    // Advance 3D Metallic Foil Confetti Shards
    for (let i = 0; i < SHARD_N; i++) {
      const s = shards[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.mesh.visible = false;
      } else {
        s.vel.y -= 9.5 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += s.rotVel.x * dt;
        s.mesh.rotation.y += s.rotVel.y * dt;
        s.mesh.rotation.z += s.rotVel.z * dt;
        s.mesh.material.opacity = Math.min(1, s.life * 1.4);
      }
    }

    renderer.render(scene, camera);
  };
  session.rafId = requestAnimationFrame(tick);
  return session;
}

/* Clean compatibility stubs */
export function mountPackVault3D() { return null; }
export function setPackVault3DState() { return false; }
export function disposePackVault3D() { dismissFullscreenPack3D(); }
