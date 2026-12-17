/* NBA PSI v7.0 — World-Class HDR Bloom 3D WebGL Broadcast Stadium Engine
 *
 * Powered by:
 *  - Self-hosted Three.js r169 + EffectComposer + UnrealBloomPass + OutputPass (zero CDN, strict CSP)
 *  - 4 Real Blender 5.2 Sculpted GLB Models:
 *      `pro_basketball.glb`, `nba_hoop.glb` (w/ LED 24s Shot Clock), `larry_trophy.glb`, `arena_jumbotron.glb`
 *  - Bespoke Studio Textures & VFX:
 *      `hardwood_maple.webp`, `arena_stadium_bg.webp`, `vfx_energy_burst.webp`, `vfx_fire_ring.webp` (Canva MCP)
 *
 * Visual Highlights (Zero Bowling Pins!):
 *  - True HDR UnrealBloomPass lighting on Jumbotron screens, LED court apron, Shot Clocks, trails & bursts
 *  - 10 AAA Holographic Floating Player Shield Medallions displaying REAL CORS-safe player portraits,
 *    sculpted metallic bezels, stamina meters, neon floor discs & spinning additive Canva fire rings when Hot
 *  - Curved panoramic dark championship stadium backdrop + 4 volumetric spotlight god-ray cones
 *  - 220-particle 3D GPU spark & fireworks explosion engine + tapering HDR energy comet trail behind the 3D ball
 *  - 3 Live Camera Modes (2K Broadcast / Courtside Rim / Tactical Overhead) + drag orbit + micro-shake & highlight zoom
 */

import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { EffectComposer } from './vendor/three/post/EffectComposer.js';
import { RenderPass } from './vendor/three/post/RenderPass.js';
import { UnrealBloomPass } from './vendor/three/post/UnrealBloomPass.js';
import { OutputPass } from './vendor/three/post/OutputPass.js';
import { SLOTS_5V5 } from './sim5v5.js';
import { L, isZh, playerShortName } from './i18n.js';
import { loadCanvasHeadshot } from './headshots.js';

const COURT_LEN = 28.6;
const COURT_WID = 15.2;
const HOOP_X = 12.6;
const HOOP_Y = 3.05;

const activeInstances = new WeakMap();
let cachedModelsPromise = null;
let cachedWoodImg = null;
let cachedTextures = null;

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isWebGLSupported() {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

function loadBlenderModels() {
  if (cachedModelsPromise) return cachedModelsPromise;
  const loader = new GLTFLoader();
  const loadOne = (url) => new Promise((resolve) => {
    loader.load(url, (gltf) => resolve(gltf.scene), undefined, () => resolve(null));
  });
  cachedModelsPromise = Promise.all([
    loadOne('./assets/models/pro_basketball.glb'),
    loadOne('./assets/models/nba_hoop.glb'),
    loadOne('./assets/models/larry_trophy.glb'),
    loadOne('./assets/models/arena_jumbotron.glb'),
  ]).then(([ball, hoop, trophy, jumbotron]) => ({ ball, hoop, trophy, jumbotron }));
  return cachedModelsPromise;
}

function loadHardwoodImage() {
  if (cachedWoodImg) return Promise.resolve(cachedWoodImg);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { cachedWoodImg = img; resolve(img); };
    img.onerror = () => resolve(null);
    img.src = './assets/game/hardwood_maple.webp';
  });
}

function getSharedArenaTextures() {
  if (cachedTextures) return cachedTextures;
  const loader = new THREE.TextureLoader();
  const loadTex = (url, srgb = true) => {
    const tex = loader.load(url);
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  // Procedural glowing soft spark particle sprite (pure additive)
  const sc = document.createElement('canvas');
  sc.width = 64;
  sc.height = 64;
  const sctx = sc.getContext('2d');
  const sg = sctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  sg.addColorStop(0, 'rgba(255,255,255,1)');
  sg.addColorStop(0.28, 'rgba(255,245,210,0.92)');
  sg.addColorStop(0.62, 'rgba(255,190,80,0.32)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 64, 64);
  const sparkTex = new THREE.CanvasTexture(sc);

  cachedTextures = {
    stadiumBg: loadTex('./assets/game/arena_stadium_bg.webp', true),
    energyBurst: loadTex('./assets/game/vfx_energy_burst.webp', true),
    fireRing: loadTex('./assets/game/vfx_fire_ring.webp', true),
    sparkTex,
  };
  return cachedTextures;
}

/**
 * Paint a crisp 2048x1088 varnished maple hardwood + regulation NBA court markings texture.
 */
function buildCourtCanvasTexture(woodImg) {
  const W = 2048;
  const H = 1088;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // 1. Base maple hardwood planks
  if (woodImg) {
    const pat = ctx.createPattern(woodImg, 'repeat');
    if (pat) {
      ctx.save();
      ctx.scale(0.55, 0.55);
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, W / 0.55, H / 0.55);
      ctx.restore();
    } else {
      ctx.drawImage(woodImg, 0, 0, W, H);
    }
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#D49E62');
    g.addColorStop(0.5, '#E4B87C');
    g.addColorStop(1, '#C79050');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Dramatic arena spotlight pool sheen in center + deep vignette at edges
  const sheen = ctx.createRadialGradient(W * 0.5, H * 0.5, 60, W * 0.5, H * 0.5, W * 0.55);
  sheen.addColorStop(0, 'rgba(255, 248, 224, 0.22)');
  sheen.addColorStop(0.65, 'rgba(20, 14, 6, 0.05)');
  sheen.addColorStop(1, 'rgba(4, 8, 18, 0.42)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  const padX = 86;
  const padY = 64;
  const cw = W - padX * 2;
  const ch = H - padY * 2;
  const midX = W / 2;
  const midY = H / 2;

  // 2. Dark obsidian-gold arena outer apron
  ctx.strokeStyle = '#060A14';
  ctx.lineWidth = padY * 2;
  ctx.strokeRect(0, 0, W, H);

  // Subtle metallic gold inner apron trim
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(padX - 18, padY - 18, cw + 36, ch + 36);

  // 3. Rich Painted Keys (Home Royal Blue Left / Away Crimson Red Right)
  const keyW = cw * 0.198;
  const keyH = ch * 0.325;
  const gLeft = ctx.createLinearGradient(padX, midY, padX + keyW, midY);
  gLeft.addColorStop(0, 'rgba(18, 46, 108, 0.94)');
  gLeft.addColorStop(1, 'rgba(29, 66, 138, 0.84)');
  ctx.fillStyle = gLeft;
  ctx.fillRect(padX, midY - keyH / 2, keyW, keyH);

  const gRight = ctx.createLinearGradient(W - padX - keyW, midY, W - padX, midY);
  gRight.addColorStop(0, 'rgba(200, 16, 46, 0.84)');
  gRight.addColorStop(1, 'rgba(136, 12, 32, 0.94)');
  ctx.fillStyle = gRight;
  ctx.fillRect(W - padX - keyW, midY - keyH / 2, keyW, keyH);

  // 4. Crisp White Regulation Court Lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineWidth = 7;
  ctx.strokeRect(padX, padY, cw, ch);
  ctx.strokeRect(padX, midY - keyH / 2, keyW, keyH);
  ctx.strokeRect(W - padX - keyW, midY - keyH / 2, keyW, keyH);

  // Center line
  ctx.beginPath();
  ctx.moveTo(midX, padY);
  ctx.lineTo(midX, H - padY);
  ctx.stroke();

  // Luxury Center Court NBA PSI Gold-Obsidian Emblem
  ctx.save();
  ctx.beginPath();
  ctx.arc(midX, midY, 140, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(7, 11, 22, 0.95)';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#F59E0B';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(midX, midY, 122, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.stroke();

  // Split blue/red subtle top/bottom crest arcs
  ctx.beginPath();
  ctx.arc(midX, midY, 112, Math.PI, Math.PI * 2);
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.75)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(midX, midY, 112, 0, Math.PI);
  ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 56px "Barlow Condensed", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NBA PSI', midX, midY - 18);
  ctx.fillStyle = '#FDE047';
  ctx.font = '800 26px monospace';
  ctx.fillText('CHAMPIONSHIP', midX, midY + 34);
  ctx.restore();

  // Free-throw circles
  const ftR = keyH * 0.42;
  ctx.beginPath();
  ctx.arc(padX + keyW, midY, ftR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W - padX - keyW, midY, ftR, 0, Math.PI * 2);
  ctx.stroke();

  // Left & Right 3-Point Arcs
  const arcR = ch * 0.452;
  const cornerLen = cw * 0.095;
  const cornerY = 66;
  ctx.beginPath();
  ctx.moveTo(padX, padY + cornerY);
  ctx.lineTo(padX + cornerLen, padY + cornerY);
  ctx.arc(padX + cw * 0.056, midY, arcR, -Math.PI * 0.41, Math.PI * 0.41, false);
  ctx.lineTo(padX, H - padY - cornerY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(W - padX, padY + cornerY);
  ctx.lineTo(W - padX - cornerLen, padY + cornerY);
  ctx.arc(W - padX - cw * 0.056, midY, arcR, Math.PI + Math.PI * 0.41, Math.PI - Math.PI * 0.41, true);
  ctx.lineTo(W - padX, H - padY - cornerY);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Paint an AAA Holographic Floating Player Shield Medallion (256x320) with REAL player portrait!
 * Completely replaces basic geometric bowling pins with broadcast-grade sports game medallions.
 */
function buildPlayerMedallionTexture({ slotLbl, shortName, isBlue, isHot, isActor, stamina = 100, portraitImg = null }) {
  const W = 256;
  const H = 316;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const primary = isHot ? '#F97316' : isActor ? '#FBBF24' : (isBlue ? '#3B82F6' : '#EF4444');
  const darkBase = isBlue ? '#0B1836' : '#2D0A14';
  const accentGlow = isHot ? 'rgba(249,115,22,0.75)' : isActor ? 'rgba(251,191,36,0.8)' : (isBlue ? 'rgba(59,130,246,0.65)' : 'rgba(239,68,68,0.65)');

  // Outer sculpted chamfered shield path
  const traceShield = (pad) => {
    const x0 = pad;
    const x1 = W - pad;
    const y0 = pad + 8;
    const yMid = H - pad - 54;
    const yBot = H - pad - 8;
    const cut = 26;
    ctx.beginPath();
    ctx.moveTo(x0 + cut, y0);
    ctx.lineTo(x1 - cut, y0);
    ctx.lineTo(x1, y0 + cut);
    ctx.lineTo(x1, yMid);
    ctx.lineTo(W * 0.5, yBot);
    ctx.lineTo(x0, yMid);
    ctx.lineTo(x0, y0 + cut);
    ctx.closePath();
  };

  // Ambient outer neon aura
  ctx.save();
  ctx.shadowColor = accentGlow;
  ctx.shadowBlur = 22;
  traceShield(16);
  const bgGrad = ctx.createLinearGradient(0, 20, 0, H - 16);
  bgGrad.addColorStop(0, isHot ? '#3B1206' : darkBase);
  bgGrad.addColorStop(0.65, '#070B14');
  bgGrad.addColorStop(1, '#03050A');
  ctx.fillStyle = bgGrad;
  ctx.fill();
  ctx.restore();

  // Metallic gradient bevel border
  ctx.save();
  traceShield(16);
  const rimGrad = ctx.createLinearGradient(0, 16, W, H - 16);
  rimGrad.addColorStop(0, '#FFFBEB');
  rimGrad.addColorStop(0.28, primary);
  rimGrad.addColorStop(0.65, '#FDE047');
  rimGrad.addColorStop(1, primary);
  ctx.lineWidth = isActor || isHot ? 8 : 6;
  ctx.strokeStyle = rimGrad;
  ctx.stroke();

  // Subtle inner metallic hairline
  traceShield(24);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.stroke();
  ctx.restore();

  // Circular Portrait Spotlight Window (center at W/2, y=126, r=74)
  const cx = W * 0.5;
  const cy = 122;
  const r = 74;

  // Radial glow backdrop behind portrait
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const pBg = ctx.createRadialGradient(cx, cy - 12, 8, cx, cy, r);
  pBg.addColorStop(0, isHot ? '#EA580C' : (isBlue ? '#2563EB' : '#DC2626'));
  pBg.addColorStop(1, '#060A14');
  ctx.fillStyle = pBg;
  ctx.fill();
  ctx.clip();

  if (portraitImg && portraitImg.naturalWidth > 0 && portraitImg.naturalHeight > 0) {
    // Top-biased cover crop so player face + jersey collar shine cleanly!
    const iw = portraitImg.naturalWidth;
    const ih = portraitImg.naturalHeight;
    const d = r * 2;
    const scale = Math.max(d / iw, d / ih) * 1.06;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = cx - dw * 0.5;
    const dy = cy - dh * 0.42;
    ctx.drawImage(portraitImg, dx, dy, dw, dh);
  } else {
    // Sculpted metallic monogram crest fallback (never blank or bowling-pin!)
    const parts = String(shortName || slotLbl || '?').trim().split(/\s+/);
    const mono = parts.length >= 2
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : String(shortName || slotLbl || '?').slice(0, 2).toUpperCase();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(cx, cy + 56, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 54px "Barlow Condensed", "Impact", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mono, cx, cy + 4);
  }
  ctx.restore();

  // Crisp gold/neon portrait ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = isActor ? '#FDE047' : isHot ? '#FB923C' : '#FFFFFF';
  ctx.stroke();
  ctx.restore();

  // Top-Left Slot Badge Pill (PG / SG / SF / PF / C)
  ctx.save();
  ctx.fillStyle = isBlue ? '#1D428A' : '#C8102E';
  ctx.beginPath();
  ctx.roundRect(28, 30, 60, 32, 8);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#FDE047';
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 20px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(slotLbl || 'P', 58, 47);
  ctx.restore();

  // Top-Right Hot / Actor Emblem
  if (isHot || isActor) {
    ctx.save();
    ctx.fillStyle = isHot ? '#EA580C' : '#D97706';
    ctx.beginPath();
    ctx.arc(W - 48, 46, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isHot ? '🔥' : '★', W - 48, 47);
    ctx.restore();
  }

  // Player Short Name Banner
  const cleanNm = (shortName || '').length > 12 ? shortName.slice(0, 11) + '…' : (shortName || '');
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
  ctx.font = '900 28px "Barlow Condensed", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.95)';
  ctx.shadowBlur = 8;
  ctx.fillText(cleanNm.toUpperCase(), cx, 224);
  ctx.restore();

  // Live Stamina Energy Bar right under name
  const stPct = Math.max(0.08, Math.min(1, (Number(stamina) || 100) / 100));
  const bw = 136;
  const bh = 9;
  const bx = cx - bw * 0.5;
  const by = 248;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 5);
  ctx.fill();
  ctx.fillStyle = stPct > 0.65 ? '#34D399' : stPct > 0.38 ? '#FBBF24' : '#EF4444';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw * stPct, bh, 5);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ===================================================
   3D TACTICAL COORDINATES (HALF-COURT -> 3D XZ)
   =================================================== */
const OFF_3D = {
  balanced: [[3.4, 0], [5.8, -5.2], [10.4, 5.8], [7.2, 2.8], [10.2, -1.5]],
  pnr: [[4.4, -1.2], [10.5, -5.9], [10.5, 5.9], [5.8, 4.4], [6.4, -0.4]],
  motion: [[3.2, 0], [5.5, -5.5], [5.5, 5.5], [10.8, -6.0], [10.8, 6.0]],
  iso: [[5.2, 0], [10.8, -6.1], [10.8, 6.1], [4.6, -5.2], [9.6, 2.8]],
  post: [[3.8, 1.0], [6.0, -5.2], [10.4, 5.8], [7.8, -2.5], [9.6, 2.2]],
  transition: [[6.2, 0], [8.8, -4.6], [9.2, 4.6], [3.2, -2.2], [1.2, 1.8]],
  ft: [[7.8, 0], [2.2, -2.4], [2.2, 2.4], [9.6, -2.2], [9.6, 2.2]],
  tipoff: [[-3.2, 0], [-2.0, -3.6], [-2.0, 3.6], [-1.3, -1.8], [-0.7, 0]],
};

function hashJit(seed, r) {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return ((s - Math.floor(s)) - 0.5) * 2 * r;
}

function resolveShooter3D(ev, attackLeft, possIdx) {
  const sgn = attackLeft ? -1 : 1;
  const jx = hashJit(possIdx * 3 + 1, 0.7);
  const jz = hashJit(possIdx * 5 + 2, 0.9);
  const z = ev?.zone || (ev?.type === 'made_3' ? 'three' : ev?.type === 'dunk' ? 'rim' : 'mid');
  if (ev?.type === 'ft') return { x: sgn * 7.8, z: 0 };
  if (ev?.type === 'dunk' || z === 'rim') return { x: sgn * (11.2 + jx * 0.3), z: jz * 1.1 };
  if (z === 'three' || ev?.type === 'made_3') {
    const spots = [[4.2, 0], [5.8, -5.4], [5.8, 5.4], [11.2, -6.3], [11.2, 6.3]];
    const p = spots[Math.abs(possIdx) % spots.length];
    return { x: sgn * (p[0] + jx * 0.3), z: Math.max(-6.6, Math.min(6.6, p[1] + jz * 0.3)) };
  }
  const mid = [[7.4, -2.8], [7.4, 2.8], [9.2, -4.1], [9.2, 4.1]];
  const p = mid[Math.abs(possIdx) % mid.length];
  return { x: sgn * (p[0] + jx * 0.4), z: p[1] + jz * 0.4 };
}

function build3DFrame(g) {
  const ev = g.events && g.events.length ? g.events[g.events.length - 1] : null;
  const offSide = ev?.offSide || g.possession || 'A';
  const attackLeft = offSide === 'B';
  const hoopPos = new THREE.Vector3(attackLeft ? -HOOP_X : HOOP_X, HOOP_Y, 0);
  const possIdx = g.possCount || g.events?.length || 1;
  const isTip = !ev || ev.type === 'tipoff' || ev.type === 'quarter_end' || ev.type === 'game_end';
  const playKey = isTip ? 'tipoff' : ev.type === 'ft' ? 'ft' : (OFF_3D[ev.playType] ? ev.playType : 'balanced');
  const tmpl = OFF_3D[playKey] || OFF_3D.balanced;
  const sgn = attackLeft ? -1 : 1;

  const onA = g.playersA.filter((p) => p.onCourtSlot >= 0).sort((a, b) => a.onCourtSlot - b.onCourtSlot);
  const onB = g.playersB.filter((p) => p.onCourtSlot >= 0).sort((a, b) => a.onCourtSlot - b.onCourtSlot);
  const offList = offSide === 'A' ? onA : onB;
  const defList = offSide === 'A' ? onB : onA;

  const targets = new Map();
  offList.forEach((p, idx) => {
    const slot = Math.min(4, Math.max(0, p.onCourtSlot ?? idx));
    const b = tmpl[slot];
    let x = sgn * b[0] + (isTip ? 0 : hashJit(possIdx * 7 + slot * 11, 0.55));
    let z = b[1] + (isTip ? 0 : hashJit(possIdx * 9 + slot * 13, 0.55));
    if (ev && p.id === ev.shooterId && !['sub', 'timeout', 'coach'].includes(ev.type)) {
      const sp = resolveShooter3D(ev, attackLeft, possIdx);
      x = sp.x;
      z = sp.z;
    }
    targets.set(p.id, { x: Math.max(-13.2, Math.min(13.2, x)), z: Math.max(-6.6, Math.min(6.6, z)), player: p, side: offSide, slot });
  });

  defList.forEach((p, idx) => {
    const slot = Math.min(4, Math.max(0, p.onCourtSlot ?? idx));
    if (isTip) {
      const b = OFF_3D.tipoff[slot];
      targets.set(p.id, { x: -sgn * b[0], z: b[1], player: p, side: offSide === 'A' ? 'B' : 'A', slot });
      return;
    }
    const matchOff = offList.find((o) => o.onCourtSlot === slot) || offList[idx] || offList[0];
    const op = (matchOff && targets.get(matchOff.id)) || { x: sgn * 6, z: 0 };
    let x = op.x + (hoopPos.x - op.x) * 0.25;
    let z = op.z + (hoopPos.z - op.z) * 0.24;
    if (ev && p.id === ev.defenderId && ev.shooterId && targets.has(ev.shooterId)) {
      const sh = targets.get(ev.shooterId);
      x = sh.x + (hoopPos.x - sh.x) * 0.17;
      z = sh.z + (hoopPos.z - sh.z) * 0.17;
    }
    targets.set(p.id, { x: Math.max(-13.0, Math.min(13.0, x)), z: Math.max(-6.5, Math.min(6.5, z)), player: p, side: offSide === 'A' ? 'B' : 'A', slot });
  });

  return { ev, offSide, attackLeft, hoopPos, playKey, onA, onB, targets };
}

function calloutForEvent(ev) {
  if (!ev) return null;
  if (ev.isGreen && ['made_3', 'made_2', 'dunk'].includes(ev.type)) {
    return { text: L('💚 GREEN RELEASE!! SPLASH!', '💚 完美绿条！空心穿针！'), kind: 'green' };
  }
  switch (ev.type) {
    case 'made_3': return { text: ev.isClutch ? L('🔥 CLUTCH +3!', '🔥 关键绝命三分！') : L('💦 +3 SPLASH!', '💦 三分穿针！'), kind: 'three' };
    case 'dunk': return { text: L('💥 SLAM DUNK!', '💥 暴力炸筐！'), kind: 'dunk' };
    case 'and1': return { text: L('💪 AND-1!!', '💪 强硬 2+1！'), kind: 'and1' };
    case 'made_2': return { text: ev.isClutch ? L('⚡ CLUTCH +2!', '⚡ 关键中投！') : L('+2 BUCKET', '+2 命中'), kind: 'make' };
    case 'block': return { text: L('✋ REJECTED!', '✋ 遮天大帽！'), kind: 'block' };
    case 'steal': return { text: L('⚡ STEAL!', '⚡ 精准抢断！'), kind: 'steal' };
    case 'oreb': return { text: L('🔁 OFF REB!', '🔁 拼下前板！'), kind: 'oreb' };
    case 'timeout': return { text: L('⏱ COACH TIMEOUT', '⏱ 主帅暂停布置战术'), kind: 'timeout' };
    case 'foul_out': return { text: L('🚨 6 PF FOULED OUT!', '🚨 六犯毕业离场！'), kind: 'block' };
    case 'quarter_end': return { text: `🔔 ${ev.subTag || 'END QTR'}`, kind: 'timeout' };
    case 'game_end': return { text: L('🏆 FINAL BUZZER!', '🏆 终场哨响！'), kind: 'three' };
    default: return null;
  }
}

/* ===================================================
   HTML SHELL FOR HDR 3D ARENA STAGE
   =================================================== */
export function renderArena3DShellHtml(g, { camMode = '2k', showTrophy = false } = {}) {
  const ev = g.events && g.events.length ? g.events[g.events.length - 1] : null;
  const zh = isZh();
  const offSide = ev?.offSide || g.possession || 'A';
  const playBadges = {
    pnr: L('PICK & ROLL', '挡拆进攻'),
    motion: L('5-OUT MOTION', '五外跑轰'),
    iso: L('ISO STAR-BALL', '巨星单打'),
    post: L('PAINT POST-UP', '低位凿击'),
    transition: L('FASTBREAK', '转换快攻'),
    ft: L('FREE THROW', '罚球线'),
    balanced: L('HALF-COURT SET', '阵地战术'),
    tipoff: L('TIP-OFF', '跳球开局'),
  };
  const playKey = ev?.playType || 'balanced';
  const ticker = ev ? (zh ? ev.textZh : ev.textEn) : L('HDR 3D Arena ready — tip off!', 'HDR 3D 球馆就绪，准备跳球！');
  const runSide = g.runSide;
  const runPts = g.runPts || 0;
  const runShift = runSide === 'A' ? Math.min(48, runPts * 3.8) : runSide === 'B' ? -Math.min(48, runPts * 3.8) : 0;
  const heatLeftPct = (50 - Math.max(0, runShift)).toFixed(1);

  return `
    <div class="arena3d-stage" id="simcast-court-mount" data-arena-mode="3d" data-cam-mode="${esc(camMode)}">
      <div class="arena3d-viewport" id="arena3d-viewport">
        <canvas class="arena3d-canvas" id="arena3d-canvas" aria-label="${esc(L('Interactive HDR 3D NBA Basketball Arena', '交互式 HDR 3D NBA 实景球馆'))}"></canvas>

        <!-- Additive Supernova Screen Flash Overlay on Big Plays -->
        <div class="arena3d-vfx-burst" id="arena3d-vfx-burst" aria-hidden="true"></div>

        <!-- Top-Left Camera & View Controls -->
        <div class="arena3d-hud-tl">
          <span class="arena3d-badge-3d">● HDR 3D</span>
          <div class="arena3d-cam-pills" role="group" aria-label="3D Camera Angle">
            <button type="button" class="arena3d-cam-btn ${camMode === '2k' ? 'active' : ''}" data-cam="2k">🎥 2K</button>
            <button type="button" class="arena3d-cam-btn ${camMode === 'courtside' ? 'active' : ''}" data-cam="courtside">🎯 ${L('RIM', '篮下')}</button>
            <button type="button" class="arena3d-cam-btn ${camMode === 'tactical' ? 'active' : ''}" data-cam="tactical">🛰 ${L('TOP', '俯视')}</button>
            <button type="button" class="arena3d-cam-btn" data-toggle-2d="1" title="${L('Switch to 2D Tactical Court', '切换 2D 战术板视图')}">2D</button>
          </div>
        </div>

        <!-- Top-Right Drag Orbit Hint & Trophy Tag -->
        <div class="arena3d-hud-tr">
          ${showTrophy ? `<span class="arena3d-trophy-pill">🏆 ${L('3D CHAMPIONSHIP TROPHY', '3D 总冠军奖杯')}</span>` : `<span class="arena3d-orbit-hint">${L('Drag to Orbit 3D', '拖拽旋转视角')}</span>`}
        </div>

        <!-- Center-Top Floating Arcade Callout Banner -->
        <div class="arena3d-callout-wrap" id="arena3d-callout-wrap" hidden></div>

        <!-- Shot Meter Overlay Mount -->
        <div class="arena3d-meter-mount" id="arena3d-meter-mount"></div>
      </div>

      <div class="simcast-footer" id="sc-footer-mount">
        <div class="sc-live-ribbon">
          <span class="sc-play-pill ${offSide === 'B' ? 'is-b' : 'is-a'}" id="arena3d-play-pill">${esc(playBadges[playKey] || playBadges.balanced)}</span>
          <span class="sc-live-ticker-txt" id="arena3d-ticker-txt">${esc(ticker)}</span>
        </div>
        <div class="sc-momentum-bar" id="arena3d-mom-bar" title="${L('Live Scoring Momentum Meter', '实时进攻势能条')}">
          <span class="sc-mom-lbl is-a">${esc(g.labelA)}</span>
          <div class="sc-mom-track">
            <div class="sc-mom-center"></div>
            ${runSide === 'A' && runPts >= 4 ? `<div class="sc-mom-fill is-a" style="left:${heatLeftPct}%;width:${Math.abs(runShift).toFixed(1)}%"></div>` : ''}
            ${runSide === 'B' && runPts >= 4 ? `<div class="sc-mom-fill is-b" style="left:50%;width:${Math.abs(runShift).toFixed(1)}%"></div>` : ''}
          </div>
          <span class="sc-mom-lbl is-b">${esc(g.labelB)}</span>
          ${runPts >= 6 && runSide ? `<span class="sc-mom-fire num">🔥 ${runPts}–0</span>` : ''}
        </div>
      </div>
    </div>
  `;
}

/* ===================================================
   3D WEBGL SCENE LIFECYCLE, HDR BLOOM & 60FPS LOOP
   =================================================== */
export function mountArena3D(mountEl, g, { camMode = '2k', showTrophy = false } = {}) {
  const stage = mountEl?.querySelector?.('#simcast-court-mount[data-arena-mode="3d"]');
  const canvas = stage?.querySelector?.('#arena3d-canvas');
  const viewport = stage?.querySelector?.('#arena3d-viewport');
  if (!stage || !canvas || !viewport || !isWebGLSupported()) return null;

  disposeArena3D(mountEl);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
  } catch {
    return null;
  }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040711);
  scene.fog = new THREE.FogExp2(0x040711, 0.011);

  const initW = Math.max(320, viewport.clientWidth || 720);
  const initH = Math.max(240, viewport.clientHeight || 390);
  renderer.setSize(initW, initH, false);

  const camera = new THREE.PerspectiveCamera(44, initW / initH, 0.2, 140);
  camera.position.set(0, 14.0, 18.0);
  camera.lookAt(0, 1.4, 0);

  // Real HDR Bloom Post-Processing Pipeline!
  let composer = null;
  let bloomPass = null;
  try {
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(dpr);
    composer.setSize(initW, initH);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.44, 0.38, 0.80);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  } catch {
    composer = null;
  }

  const sharedTex = getSharedArenaTextures();

  // --- Arena Broadcast Studio Lighting ---
  const hemi = new THREE.HemisphereLight(0xc7d2fe, 0x0f172a, 0.85);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.75);
  keyLight.position.set(5, 24, 15);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -18;
  keyLight.shadow.camera.right = 18;
  keyLight.shadow.camera.top = 12;
  keyLight.shadow.camera.bottom = -12;
  scene.add(keyLight);

  const blueSpot = new THREE.PointLight(0x3b82f6, 26, 36, 1.4);
  blueSpot.position.set(-12.5, 9.5, 0);
  scene.add(blueSpot);

  const redSpot = new THREE.PointLight(0xef4444, 26, 36, 1.4);
  redSpot.position.set(12.5, 9.5, 0);
  scene.add(redSpot);

  const goldCenterLight = new THREE.PointLight(0xfbbf24, 18, 28, 1.5);
  goldCenterLight.position.set(0, 11, 2);
  scene.add(goldCenterLight);

  // --- 1. Glossy Varnished 3D Hardwood Court Plane ---
  const courtGeo = new THREE.PlaneGeometry(COURT_LEN + 2.8, COURT_WID + 2.4);
  const courtMat = new THREE.MeshStandardMaterial({
    map: buildCourtCanvasTexture(cachedWoodImg),
    roughness: 0.22,
    metalness: 0.12,
  });
  const courtMesh = new THREE.Mesh(courtGeo, courtMat);
  courtMesh.rotation.x = -Math.PI / 2;
  courtMesh.receiveShadow = true;
  scene.add(courtMesh);

  if (!cachedWoodImg) {
    loadHardwoodImage().then((img) => {
      if (!img || inst.disposed) return;
      const oldMap = courtMat.map;
      courtMat.map = buildCourtCanvasTexture(img);
      courtMat.needsUpdate = true;
      oldMap?.dispose();
    });
  }

  // --- 2. Panoramic Sold-Out Dark Championship Stadium Backdrop + Glowing HDR LED Ribbons ---
  const bowlGeo = new THREE.CylinderGeometry(36, 33, 22, 48, 1, true, Math.PI * 0.55, Math.PI * 1.9);
  const bowlMat = new THREE.MeshBasicMaterial({
    map: sharedTex.stadiumBg,
    side: THREE.BackSide,
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.92,
  });
  const stadiumBowl = new THREE.Mesh(bowlGeo, bowlMat);
  stadiumBowl.position.set(0, 7.6, -1.5);
  scene.add(stadiumBowl);

  // Courtside Glowing HDR LED Fascia Ribbons (North, West, East)
  const ledMatA = new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x3b82f6, emissiveIntensity: 1.45, roughness: 0.25 });
  const ledMatB = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 1.45, roughness: 0.25 });
  const ledMatGold = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xfbbf24, emissiveIntensity: 1.35, roughness: 0.2 });

  const northLedL = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.42, 0.22), ledMatA);
  northLedL.position.set(-7.6, 0.36, -8.9);
  scene.add(northLedL);
  const northLedR = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.42, 0.22), ledMatB);
  northLedR.position.set(7.6, 0.36, -8.9);
  scene.add(northLedR);
  const centerLedBar = new THREE.Mesh(new THREE.BoxGeometry(31.2, 0.12, 0.26), ledMatGold);
  centerLedBar.position.set(0, 0.64, -8.9);
  scene.add(centerLedBar);

  // --- 3. 4 Dramatic Volumetric Stadium Spotlight God-Ray Cones ---
  const spotlightCones = [];
  const beamGeo = new THREE.ConeGeometry(4.4, 22, 24, 1, true);
  const beamSpecs = [
    { pos: [-11.5, 9.2, -5.5], rot: [0.34, 0, -0.26], col: 0x60a5fa },
    { pos: [11.5, 9.2, -5.5], rot: [0.34, 0, 0.26], col: 0xf87171 },
    { pos: [-4.5, 10.0, -6.5], rot: [0.40, 0, -0.10], col: 0xfde68a },
    { pos: [4.5, 10.0, -6.5], rot: [0.40, 0, 0.10], col: 0xfde68a },
  ];
  for (const bs of beamSpecs) {
    const bm = new THREE.MeshBasicMaterial({
      color: bs.col,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const cone = new THREE.Mesh(beamGeo, bm);
    cone.position.set(...bs.pos);
    cone.rotation.set(...bs.rot);
    scene.add(cone);
    spotlightCones.push(cone);
  }

  // Twinkling arena camera flashbulbs in upper crowd bowl
  const flashGeo = new THREE.BufferGeometry();
  const flashCount = 110;
  const flashPos = new Float32Array(flashCount * 3);
  for (let i = 0; i < flashCount; i++) {
    const ang = -Math.PI * 0.88 + Math.random() * Math.PI * 1.76;
    const rad = 21 + Math.random() * 10;
    flashPos[i * 3] = Math.sin(ang) * rad;
    flashPos[i * 3 + 1] = 2.4 + Math.random() * 8.5;
    flashPos[i * 3 + 2] = -Math.abs(Math.cos(ang)) * rad * 0.72 - 4.0;
  }
  flashGeo.setAttribute('position', new THREE.BufferAttribute(flashPos, 3));
  const flashMat = new THREE.PointsMaterial({
    map: sharedTex.sparkTex,
    color: 0xfef9c3,
    size: 0.65,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  scene.add(new THREE.Points(flashGeo, flashMat));

  // --- 4. Real 3D 220-Particle GPU Explosion Fountain (3PT / Dunk / Green Release / Fireworks) ---
  const MAX_SPARKS = 220;
  const sparkPos = new Float32Array(MAX_SPARKS * 3);
  const sparkCol = new Float32Array(MAX_SPARKS * 3);
  const sparkVel = Array.from({ length: MAX_SPARKS }, () => new THREE.Vector3());
  const sparkLife = new Float32Array(MAX_SPARKS);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
  const sparkMat = new THREE.PointsMaterial({
    map: sharedTex.sparkTex,
    size: 0.72,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  scene.add(sparkPoints);

  let sparkCursor = 0;
  const emit3DSparks = (origin, hexColors, count = 68, speed = 8.5, lift = 5.5) => {
    const tmpCol = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const idx = sparkCursor % MAX_SPARKS;
      sparkCursor += 1;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.68;
      const spd = speed * (0.4 + Math.random() * 0.85);
      sparkPos[idx * 3] = origin.x + (Math.random() - 0.5) * 0.4;
      sparkPos[idx * 3 + 1] = Math.max(0.2, origin.y + (Math.random() - 0.5) * 0.3);
      sparkPos[idx * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.4;
      sparkVel[idx].set(
        Math.cos(theta) * Math.sin(phi) * spd,
        Math.cos(phi) * spd + lift * (0.4 + Math.random() * 0.6),
        Math.sin(theta) * Math.sin(phi) * spd
      );
      sparkLife[idx] = 0.65 + Math.random() * 0.65;
      tmpCol.setHex(hexColors[i % hexColors.length]);
      sparkCol[idx * 3] = tmpCol.r * 1.45;
      sparkCol[idx * 3 + 1] = tmpCol.g * 1.45;
      sparkCol[idx * 3 + 2] = tmpCol.b * 1.45;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.color.needsUpdate = true;
  };

  // --- 5. Blender 5.2 Basketball + Volumetric HDR Tapering Comet Trail ---
  const ballGroup = new THREE.Group();
  const fallbackBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 20, 16),
    new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4, metalness: 0.08 })
  );
  fallbackBall.castShadow = true;
  ballGroup.add(fallbackBall);
  ballGroup.position.set(0, 1.8, 0);
  scene.add(ballGroup);

  // Tapering HDR Glowing Spheres Comet Trail!
  const TRAIL_ORBS = 16;
  const trailOrbs = [];
  const trailOrbGeo = new THREE.SphereGeometry(0.18, 10, 8);
  const trailHistory = Array.from({ length: TRAIL_ORBS }, () => new THREE.Vector3(0, -10, 0));
  for (let i = 0; i < TRAIL_ORBS; i++) {
    const om = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const m = new THREE.Mesh(trailOrbGeo, om);
    const s = 1 - (i / TRAIL_ORBS) * 0.78;
    m.scale.setScalar(s);
    scene.add(m);
    trailOrbs.push(m);
  }

  // Additive Expanding 3D Shockwave Ring (Canva Fire Ring + Supernova Energy Burst!)
  const vfxPlaneMat = new THREE.MeshBasicMaterial({
    map: sharedTex.fireRing,
    color: 0xfbbf24,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const vfxPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), vfxPlaneMat);
  vfxPlane.rotation.x = -Math.PI / 2;
  vfxPlane.position.set(0, 0.08, 0);
  scene.add(vfxPlane);

  const rimBurstMat = new THREE.SpriteMaterial({
    map: sharedTex.energyBurst,
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const rimBurstSprite = new THREE.Sprite(rimBurstMat);
  rimBurstSprite.position.set(0, 3.0, 0);
  scene.add(rimBurstSprite);

  const hoopsGroup = new THREE.Group();
  scene.add(hoopsGroup);
  const jumbotronGroup = new THREE.Group();
  scene.add(jumbotronGroup);
  const trophyGroup = new THREE.Group();
  trophyGroup.visible = Boolean(showTrophy);
  scene.add(trophyGroup);
  const playersGroup = new THREE.Group();
  scene.add(playersGroup);

  // Load ALL 4 Blender 5.2 GLB models asynchronously!
  let leftHoopObj = null;
  let rightHoopObj = null;
  let jumbotronObj = null;
  loadBlenderModels().then(({ ball, hoop, trophy, jumbotron }) => {
    if (inst.disposed) return;
    if (ball) {
      ballGroup.remove(fallbackBall);
      const bClone = ball.clone(true);
      bClone.scale.setScalar(0.68);
      bClone.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      ballGroup.add(bClone);
    }
    if (hoop) {
      const enhanceHoop = (hObj) => {
        hObj.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            if (o.material?.name?.includes('ShotClockLED')) {
              o.material.emissive = new THREE.Color(0xff2200);
              o.material.emissiveIntensity = 2.4;
            }
          }
        });
      };
      leftHoopObj = hoop.clone(true);
      leftHoopObj.position.set(-HOOP_X, 0, 0);
      enhanceHoop(leftHoopObj);
      hoopsGroup.add(leftHoopObj);

      rightHoopObj = hoop.clone(true);
      rightHoopObj.position.set(HOOP_X, 0, 0);
      rightHoopObj.rotation.y = Math.PI;
      enhanceHoop(rightHoopObj);
      hoopsGroup.add(rightHoopObj);
    }
    if (jumbotron) {
      jumbotronObj = jumbotron.clone(true);
      jumbotronObj.scale.setScalar(1.12);
      jumbotronObj.position.set(0, 8.2, -5.2);
      jumbotronObj.traverse((o) => {
        if (o.isMesh && o.material) {
          if (o.material.name?.includes('Halo')) {
            o.material.emissiveIntensity = 1.15;
          } else if (o.material.name?.includes('Screen')) {
            o.material.emissiveIntensity = 1.1;
          }
        }
      });
      jumbotronGroup.add(jumbotronObj);
    }
    if (trophy) {
      const tClone = trophy.clone(true);
      tClone.scale.setScalar(2.15);
      tClone.position.set(0, 0.12, 0);
      tClone.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material.metalness = 0.82;
          o.material.roughness = 0.18;
          if (o.material.name && o.material.name.includes('Gold')) {
            o.material.emissive = new THREE.Color(0x92400e);
            o.material.emissiveIntensity = 0.72;
          }
        }
      });
      trophyGroup.add(tClone);
      const tLight1 = new THREE.PointLight(0xfde047, 56, 26, 1.2);
      tLight1.position.set(3.4, 6.2, 3.6);
      trophyGroup.add(tLight1);
      const tLight2 = new THREE.PointLight(0xfffbeb, 42, 24, 1.2);
      tLight2.position.set(-3.4, 5.4, -3.4);
      trophyGroup.add(tLight2);
      // Spinning golden fire-ring under the Championship Trophy!
      const pedestalFire = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 5.6),
        new THREE.MeshBasicMaterial({
          map: sharedTex.fireRing,
          color: 0xfbbf24,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      pedestalFire.rotation.x = -Math.PI / 2;
      pedestalFire.position.y = 0.06;
      trophyGroup.add(pedestalFire);
      inst.trophyFire = pedestalFire;
    }
  });

  // Instance state
  const inst = {
    disposed: false,
    renderer,
    composer,
    bloomPass,
    scene,
    camera,
    stage,
    viewport,
    camMode,
    orbitYaw: 0,
    orbitPitch: 0,
    camShake: 0,
    zoomBoost: 0,
    zoomTarget: new THREE.Vector3(0, 1.4, 0),
    tokens: new Map(),
    ballAnim: {
      start: new THREE.Vector3(0, 1.8, 0),
      end: new THREE.Vector3(0, 1.8, 0),
      peakY: 3.4,
      t: 1,
      dur: 0.65,
      color: 0xfbbf24,
      spin: 8,
    },
    vfxAnim: { t: 1, pos: new THREE.Vector3(0, 0.1, 0), rimPos: new THREE.Vector3(0, 3.0, 0), color: 0x38bdf8, big: false },
    hoopShakeL: 0,
    hoopShakeR: 0,
    trophyGroup,
    trophyFire: null,
    fireworkCd: 0,
    rafId: null,
    lastTs: performance.now(),
    calloutTimer: null,
  };

  // Pointer Orbit Drag on the 3D Viewport
  let dragging = false;
  let lastPx = 0;
  let lastPy = 0;
  const onDown = (e) => {
    if (e.target.closest('button')) return;
    dragging = true;
    lastPx = e.clientX;
    lastPy = e.clientY;
    canvas.style.cursor = 'grabbing';
  };
  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastPx;
    const dy = e.clientY - lastPy;
    lastPx = e.clientX;
    lastPy = e.clientY;
    inst.orbitYaw = Math.max(-0.85, Math.min(0.85, inst.orbitYaw - dx * 0.0045));
    inst.orbitPitch = Math.max(-0.28, Math.min(0.32, inst.orbitPitch + dy * 0.0035));
  };
  const onUp = () => {
    dragging = false;
    canvas.style.cursor = 'grab';
  };
  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  const onResize = () => {
    if (inst.disposed || !viewport.isConnected) return;
    const w = Math.max(300, viewport.clientWidth || 720);
    const h = Math.max(220, viewport.clientHeight || 390);
    renderer.setSize(w, h, false);
    if (composer) composer.setSize(w, h);
    if (bloomPass) bloomPass.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
  ro?.observe(viewport);

  inst.cleanupListeners = () => {
    canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    ro?.disconnect();
  };

  // Shared geometries for AAA Holographic Player Medallions (zero bowling pins!)
  const puckGeo = new THREE.CylinderGeometry(0.56, 0.66, 0.14, 24);
  const puckObsidianMat = new THREE.MeshStandardMaterial({ color: 0x0b1120, roughness: 0.25, metalness: 0.78 });
  const rimTorusGeo = new THREE.TorusGeometry(0.62, 0.055, 10, 32);
  const beamCylGeo = new THREE.CylinderGeometry(0.38, 0.56, 0.92, 18, 1, true);
  const fireFloorGeo = new THREE.PlaneGeometry(2.35, 2.35);

  function repaintMedallion(tk, p, slotLbl, isBlue, isHot, isActor) {
    const tex = buildPlayerMedallionTexture({
      slotLbl,
      shortName: playerShortName(p.player || p.nameEn || p.name),
      isBlue,
      isHot,
      isActor,
      stamina: p.stamina ?? 100,
      portraitImg: tk.portraitImg || null,
    });
    tk.medallion.material.map?.dispose();
    tk.medallion.material.map = tex;
    tk.medallion.material.needsUpdate = true;
  }

  function ensurePlayerTokens(frame) {
    const all = [...frame.onA, ...frame.onB];
    const activeIds = new Set(all.map((p) => p.id));
    for (const [id, tk] of inst.tokens.entries()) {
      if (!activeIds.has(id)) {
        playersGroup.remove(tk.group);
        tk.medallion.material.map?.dispose();
        tk.medallion.material.dispose();
        tk.torusMat.dispose();
        tk.beamMat.dispose();
        tk.fireMat.dispose();
        inst.tokens.delete(id);
      }
    }

    for (const p of all) {
      const pt = frame.targets.get(p.id);
      if (!pt) continue;
      const isBlue = pt.side === 'A';
      const isHot = (p.hotStreak || 0) >= 2;
      const isActor = frame.ev?.shooterId === p.id;
      const slotLbl = SLOTS_5V5[p.onCourtSlot] || '';
      const stamBucket = Math.round((p.stamina ?? 100) / 10);
      let tk = inst.tokens.get(p.id);

      if (!tk) {
        const grp = new THREE.Group();

        // 1. Sleek Obsidian-Metallic Energy Base Puck locked on hardwood
        const puck = new THREE.Mesh(puckGeo, puckObsidianMat);
        puck.position.y = 0.07;
        puck.receiveShadow = true;
        grp.add(puck);

        // 2. HDR Emissive Neon Perimeter Ring (blooms cleanly!)
        const baseHex = isBlue ? 0x3b82f6 : 0xef4444;
        const torusMat = new THREE.MeshStandardMaterial({
          color: baseHex,
          emissive: baseHex,
          emissiveIntensity: 1.85,
          roughness: 0.2,
          metalness: 0.4,
        });
        const torus = new THREE.Mesh(rimTorusGeo, torusMat);
        torus.rotation.x = Math.PI / 2;
        torus.position.y = 0.12;
        grp.add(torus);

        // 3. Subtle Vertical Holographic Light Projection Beam
        const beamMat = new THREE.MeshBasicMaterial({
          color: baseHex,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const beam = new THREE.Mesh(beamCylGeo, beamMat);
        beam.position.y = 0.56;
        grp.add(beam);

        // 4. Spinning Canva Additive Fire Aura Floor Ring (ignites when Hot or Ball-Handler!)
        const fireMat = new THREE.MeshBasicMaterial({
          map: sharedTex.fireRing,
          color: 0xf97316,
          transparent: true,
          opacity: isHot ? 0.85 : 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const fireMesh = new THREE.Mesh(fireFloorGeo, fireMat);
        fireMesh.rotation.x = -Math.PI / 2;
        fireMesh.position.y = 0.04;
        grp.add(fireMesh);

        // 5. Floating Upright 3D Holographic Shield Medallion with Real Portrait!
        const initTex = buildPlayerMedallionTexture({
          slotLbl,
          shortName: playerShortName(p.player || p.nameEn || p.name),
          isBlue,
          isHot,
          isActor,
          stamina: p.stamina ?? 100,
          portraitImg: null,
        });
        const medallion = new THREE.Sprite(new THREE.SpriteMaterial({
          map: initTex,
          transparent: true,
          depthWrite: false,
        }));
        medallion.scale.set(1.88, 2.32, 1);
        medallion.position.set(0, 1.72, 0);
        grp.add(medallion);

        grp.position.set(pt.x, 0, pt.z);
        playersGroup.add(grp);

        tk = {
          group: grp,
          torus,
          torusMat,
          beam,
          beamMat,
          fireMesh,
          fireMat,
          medallion,
          portraitImg: null,
          targetX: pt.x,
          targetZ: pt.z,
          jumpY: 0,
          jumpVel: 0,
          isHot,
          isActor,
          isBlue,
          slotLbl,
          stamBucket,
          phase: Math.random() * Math.PI * 2,
        };
        inst.tokens.set(p.id, tk);

        // Asynchronously composite the player's REAL CORS-safe headshot onto their 3D Medallion!
        loadCanvasHeadshot(p.player || p.id, { ver: p.ver, tm: p.tm, timeoutMs: 2200 }).then((img) => {
          if (!img || inst.disposed || inst.tokens.get(p.id) !== tk) return;
          tk.portraitImg = img;
          repaintMedallion(tk, p, tk.slotLbl, tk.isBlue, tk.isHot, tk.isActor);
        }).catch(() => {});
      } else {
        tk.targetX = pt.x;
        tk.targetZ = pt.z;
        if (tk.isHot !== isHot || tk.isActor !== isActor || tk.slotLbl !== slotLbl || tk.stamBucket !== stamBucket) {
          tk.isHot = isHot;
          tk.isActor = isActor;
          tk.slotLbl = slotLbl;
          tk.stamBucket = stamBucket;
          repaintMedallion(tk, p, slotLbl, isBlue, isHot, isActor);
        }
      }

      const ringHex = isHot ? 0xf97316 : isActor ? 0xfbbf24 : (isBlue ? 0x3b82f6 : 0xef4444);
      tk.torusMat.color.setHex(ringHex);
      tk.torusMat.emissive.setHex(ringHex);
      tk.torusMat.emissiveIntensity = isActor ? 2.6 : isHot ? 2.3 : 1.5;
      tk.beamMat.color.setHex(ringHex);
      tk.beamMat.opacity = isActor ? 0.30 : isHot ? 0.24 : 0.13;
      tk.torus.scale.setScalar(isActor ? 1.24 : 1.0);
      tk.medallion.scale.set(isActor ? 2.12 : 1.88, isActor ? 2.62 : 2.32, 1);
      tk.fireMat.opacity = isHot ? 0.88 : isActor ? 0.42 : 0;
      tk.fireMat.color.setHex(isHot ? 0xf97316 : 0xfbbf24);
    }
  }

  function triggerScreenBurst(kind) {
    const burstEl = stage.querySelector('#arena3d-vfx-burst');
    if (!burstEl) return;
    burstEl.className = 'arena3d-vfx-burst';
    void burstEl.offsetWidth;
    burstEl.classList.add('is-active', `kind-${kind}`);
  }

  inst.applyGameState = (nextG, { showTrophyNow = false } = {}) => {
    const frame = build3DFrame(nextG);
    ensurePlayerTokens(frame);
    inst.trophyGroup.visible = Boolean(showTrophyNow);
    playersGroup.visible = !showTrophyNow;
    ballGroup.visible = !showTrophyNow;

    const ev = frame.ev;
    const sh = ev?.shooterId ? frame.targets.get(ev.shooterId) : null;
    const def = ev?.defenderId ? frame.targets.get(ev.defenderId) : null;
    const reb = ev?.rebounderId ? frame.targets.get(ev.rebounderId) : null;

    if (sh && inst.tokens.has(ev.shooterId)) {
      inst.tokens.get(ev.shooterId).jumpVel = ev.type === 'dunk' ? 7.4 : 4.4;
    }
    if (def && ev?.type === 'block' && inst.tokens.has(ev.defenderId)) {
      inst.tokens.get(ev.defenderId).jumpVel = 6.6;
    }
    if (reb && ['miss', 'oreb'].includes(ev?.type) && inst.tokens.has(ev.rebounderId)) {
      inst.tokens.get(ev.rebounderId).jumpVel = 4.8;
    }

    const startV = sh ? new THREE.Vector3(sh.x, 2.2, sh.z) : new THREE.Vector3(0, 1.9, 0);
    const hoopV = frame.hoopPos.clone();

    if (ev && ['made_3', 'made_2', 'dunk', 'and1', 'ft'].includes(ev.type)) {
      const isBigPlay = ev.type === 'dunk' || ev.isGreen || ev.type === 'made_3' || ev.type === 'and1';
      const trailHex = ev.isGreen ? 0x10b981 : ev.type === 'made_3' ? 0x38bdf8 : ev.type === 'dunk' ? 0xf97316 : 0xfbbf24;
      inst.ballAnim = {
        start: startV,
        end: hoopV,
        peakY: ev.type === 'made_3' ? 6.2 : ev.type === 'dunk' ? 3.9 : 4.8,
        t: 0,
        dur: ev.type === 'dunk' ? 0.40 : 0.60,
        color: trailHex,
        spin: ev.type === 'made_3' ? 15 : 10,
      };
      inst.vfxAnim = {
        t: 0,
        pos: new THREE.Vector3(hoopV.x, 0.08, hoopV.z),
        rimPos: hoopV.clone(),
        color: trailHex,
        big: isBigPlay,
      };
      if (frame.attackLeft) inst.hoopShakeL = ev.type === 'dunk' ? 1.15 : 0.50;
      else inst.hoopShakeR = ev.type === 'dunk' ? 1.15 : 0.50;

      // Erupt 3D GPU Spark Fountain right at the hoop!
      const sparkPalette = ev.isGreen
        ? [0x34d399, 0x10b981, 0xfef08a, 0xffffff]
        : ev.type === 'dunk'
          ? [0xf97316, 0xef4444, 0xfbbf24, 0xffffff]
          : ev.type === 'made_3'
            ? [0x38bdf8, 0x818cf8, 0xfde047, 0xffffff]
            : [0xfbbf24, 0xfef08a, 0xffffff];
      emit3DSparks(hoopV, sparkPalette, isBigPlay ? 88 : 44, isBigPlay ? 10.2 : 6.8, isBigPlay ? 6.2 : 4.0);

      if (ev.type === 'dunk' || ev.isGreen || (ev.type === 'made_3' && ev.isClutch)) {
        inst.camShake = ev.type === 'dunk' ? 0.62 : 0.38;
        inst.zoomBoost = 1.0;
        inst.zoomTarget.copy(hoopV);
        triggerScreenBurst(ev.isGreen ? 'green' : ev.type === 'dunk' ? 'dunk' : 'three');
      }
    } else if (ev?.type === 'block') {
      const blkV = def ? new THREE.Vector3(def.x, 2.7, def.z) : hoopV;
      inst.ballAnim = { start: startV, end: blkV, peakY: 3.5, t: 0, dur: 0.35, color: 0xef4444, spin: 16 };
      inst.vfxAnim = { t: 0, pos: new THREE.Vector3(blkV.x, 0.08, blkV.z), rimPos: blkV.clone(), color: 0xef4444, big: true };
      emit3DSparks(blkV, [0xef4444, 0xfca5a5, 0xfbbf24], 72, 9.5, 4.5);
      inst.camShake = 0.48;
      triggerScreenBurst('block');
    } else if (ev && ['miss', 'oreb'].includes(ev.type)) {
      const endV = reb ? new THREE.Vector3(reb.x, 1.9, reb.z) : hoopV;
      inst.ballAnim = { start: startV, end: endV, peakY: 4.9, t: 0, dur: 0.66, color: 0x94a3b8, spin: 7 };
      inst.vfxAnim = { t: 0, pos: new THREE.Vector3(hoopV.x, 0.08, hoopV.z), rimPos: hoopV.clone(), color: 0x94a3b8, big: false };
    } else if (ev?.type === 'steal' && def) {
      const stlV = new THREE.Vector3(def.x, 1.7, def.z);
      inst.ballAnim = { start: startV, end: stlV, peakY: 2.3, t: 0, dur: 0.30, color: 0xfbbf24, spin: 12 };
      inst.vfxAnim = { t: 0, pos: new THREE.Vector3(stlV.x, 0.08, stlV.z), rimPos: stlV.clone(), color: 0xfbbf24, big: false };
      emit3DSparks(stlV, [0xfbbf24, 0xfef08a, 0x38bdf8], 42, 7.2, 3.6);
    }

    // Update HTML Callout Banner & Footer Ribbon
    const callout = calloutForEvent(ev);
    const cw = stage.querySelector('#arena3d-callout-wrap');
    if (cw) {
      if (callout) {
        cw.hidden = false;
        cw.innerHTML = `<div class="arena3d-callout kind-${esc(callout.kind)}">${esc(callout.text)}</div>`;
        clearTimeout(inst.calloutTimer);
        inst.calloutTimer = setTimeout(() => { if (!inst.disposed && cw) cw.hidden = true; }, 1650);
      } else {
        cw.hidden = true;
      }
    }

    const playBadges = {
      pnr: L('PICK & ROLL', '挡拆进攻'),
      motion: L('5-OUT MOTION', '五外跑轰'),
      iso: L('ISO STAR-BALL', '巨星单打'),
      post: L('PAINT POST-UP', '低位凿击'),
      transition: L('FASTBREAK', '转换快攻'),
      ft: L('FREE THROW', '罚球线'),
      balanced: L('HALF-COURT SET', '阵地战术'),
      tipoff: L('TIP-OFF', '跳球开局'),
    };
    const pill = stage.querySelector('#arena3d-play-pill');
    if (pill) {
      pill.textContent = playBadges[frame.playKey] || playBadges.balanced;
      pill.className = `sc-play-pill ${frame.offSide === 'B' ? 'is-b' : 'is-a'}`;
    }
    const tickEl = stage.querySelector('#arena3d-ticker-txt');
    if (tickEl && ev) tickEl.textContent = isZh() ? ev.textZh : ev.textEn;

    const momBar = stage.querySelector('#arena3d-mom-bar');
    if (momBar) {
      const runSide = nextG.runSide;
      const runPts = nextG.runPts || 0;
      const runShift = runSide === 'A' ? Math.min(48, runPts * 3.8) : runSide === 'B' ? -Math.min(48, runPts * 3.8) : 0;
      const heatLeftPct = (50 - Math.max(0, runShift)).toFixed(1);
      momBar.innerHTML = `
        <span class="sc-mom-lbl is-a">${esc(nextG.labelA)}</span>
        <div class="sc-mom-track">
          <div class="sc-mom-center"></div>
          ${runSide === 'A' && runPts >= 4 ? `<div class="sc-mom-fill is-a" style="left:${heatLeftPct}%;width:${Math.abs(runShift).toFixed(1)}%"></div>` : ''}
          ${runSide === 'B' && runPts >= 4 ? `<div class="sc-mom-fill is-b" style="left:50%;width:${Math.abs(runShift).toFixed(1)}%"></div>` : ''}
        </div>
        <span class="sc-mom-lbl is-b">${esc(nextG.labelB)}</span>
        ${runPts >= 6 && runSide ? `<span class="sc-mom-fire num">🔥 ${runPts}–0</span>` : ''}
      `;
    }
  };

  inst.setCamMode = (nextCam) => {
    inst.camMode = nextCam;
    inst.orbitYaw = 0;
    inst.orbitPitch = 0;
    stage.dataset.camMode = nextCam;
    stage.querySelectorAll('.arena3d-cam-btn[data-cam]').forEach((b) =>
      b.classList.toggle('active', b.dataset.cam === nextCam)
    );
  };

  // Seed initial positions
  inst.applyGameState(g, { showTrophyNow: showTrophy });

  const desiredCamPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const curLook = new THREE.Vector3(0, 1.4, 0);

  const tick = (now) => {
    if (inst.disposed) return;
    inst.rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.005, (now - inst.lastTs) / 1000));
    inst.lastTs = now;
    const tSec = now * 0.001;

    // 1. Glide all 10 3D Holographic Medallions + vertical jump & idle hover!
    const damp = 1 - Math.exp(-8.5 * dt);
    for (const tk of inst.tokens.values()) {
      tk.group.position.x += (tk.targetX - tk.group.position.x) * damp;
      tk.group.position.z += (tk.targetZ - tk.group.position.z) * damp;
      if (tk.jumpY > 0 || tk.jumpVel > 0) {
        tk.jumpY += tk.jumpVel * dt;
        tk.jumpVel -= 19.0 * dt;
        if (tk.jumpY <= 0) { tk.jumpY = 0; tk.jumpVel = 0; }
      }
      // Puck stays planted on court; medallion & light beam rise cleanly on jump + hover gently!
      const idleBob = Math.sin(tSec * 3.1 + tk.phase) * 0.08;
      tk.medallion.position.y = 1.72 + idleBob + tk.jumpY;
      tk.beam.position.y = 0.56 + tk.jumpY * 0.45;
      if (tk.fireMat.opacity > 0.01) {
        tk.fireMesh.rotation.z += dt * (tk.isHot ? 2.4 : 1.1);
      }
    }

    // 2. Animate 3D Blender Basketball + Tapering HDR Comet Orbs!
    const ba = inst.ballAnim;
    if (ba.t < 1) {
      ba.t = Math.min(1, ba.t + dt / Math.max(0.15, ba.dur));
      const u = ba.t;
      const bx = THREE.MathUtils.lerp(ba.start.x, ba.end.x, u);
      const bz = THREE.MathUtils.lerp(ba.start.z, ba.end.z, u);
      const by = (1 - u) * (1 - u) * ba.start.y + 2 * (1 - u) * u * ba.peakY + u * u * ba.end.y;
      ballGroup.position.set(bx, Math.max(0.35, by), bz);
      ballGroup.rotation.x += dt * ba.spin;
      ballGroup.rotation.z += dt * (ba.spin * 0.65);

      for (let i = TRAIL_ORBS - 1; i > 0; i--) {
        trailHistory[i].copy(trailHistory[i - 1]);
      }
      trailHistory[0].set(bx, Math.max(0.35, by), bz);
      for (let i = 0; i < TRAIL_ORBS; i++) {
        trailOrbs[i].position.copy(trailHistory[i]);
        trailOrbs[i].material.color.setHex(ba.color);
        trailOrbs[i].material.opacity = Math.max(0, (1 - i / TRAIL_ORBS) * (1 - u * 0.45) * 0.85);
      }
    } else {
      ballGroup.rotation.y += dt * 1.6;
      for (let i = 0; i < TRAIL_ORBS; i++) {
        trailOrbs[i].material.opacity = Math.max(0, trailOrbs[i].material.opacity - dt * 3.2);
      }
    }

    // 3. Expanding Fire Floor Ring + Rim Supernova Burst + Hoop Spring Recoil
    if (inst.vfxAnim.t < 1) {
      inst.vfxAnim.t = Math.min(1, inst.vfxAnim.t + dt * 1.65);
      const vt = inst.vfxAnim.t;
      vfxPlane.position.copy(inst.vfxAnim.pos);
      vfxPlane.scale.setScalar(0.6 + vt * (inst.vfxAnim.big ? 2.6 : 1.7));
      vfxPlane.rotation.z = vt * 2.4;
      vfxPlaneMat.color.setHex(inst.vfxAnim.color);
      vfxPlaneMat.opacity = Math.max(0, (1 - vt) * 0.95);

      if (inst.vfxAnim.big) {
        rimBurstSprite.position.copy(inst.vfxAnim.rimPos);
        const s = 1.4 + vt * 5.2;
        rimBurstSprite.scale.set(s, s, 1);
        rimBurstMat.color.setHex(inst.vfxAnim.color);
        rimBurstMat.opacity = Math.max(0, (1 - vt) * 0.92);
      } else {
        rimBurstMat.opacity = 0;
      }
    } else {
      vfxPlaneMat.opacity = 0;
      rimBurstMat.opacity = 0;
    }

    if (inst.hoopShakeL > 0 && leftHoopObj) {
      inst.hoopShakeL = Math.max(0, inst.hoopShakeL - dt * 2.5);
      leftHoopObj.rotation.z = Math.sin(now * 0.055) * 0.05 * inst.hoopShakeL;
    }
    if (inst.hoopShakeR > 0 && rightHoopObj) {
      inst.hoopShakeR = Math.max(0, inst.hoopShakeR - dt * 2.5);
      rightHoopObj.rotation.z = Math.sin(now * 0.055) * 0.05 * inst.hoopShakeR;
    }

    // 4. Advance 3D GPU Spark Fountain Physics!
    let sparksDirty = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (sparkLife[i] <= 0) {
        sparkPos[i * 3 + 1] = -999;
        continue;
      }
      sparkLife[i] -= dt;
      if (sparkLife[i] <= 0) {
        sparkPos[i * 3 + 1] = -999;
      } else {
        sparkVel[i].y -= 14.5 * dt;
        sparkPos[i * 3] += sparkVel[i].x * dt;
        sparkPos[i * 3 + 1] = Math.max(0.05, sparkPos[i * 3 + 1] + sparkVel[i].y * dt);
        sparkPos[i * 3 + 2] += sparkVel[i].z * dt;
      }
      sparksDirty = true;
    }
    if (sparksDirty) sparkGeo.attributes.position.needsUpdate = true;

    // 5. Gently sway volumetric stadium spotlights & rotate Overhead Jumbotron / Championship Trophy
    spotlightCones.forEach((cone, i) => {
      cone.rotation.z += Math.sin(tSec * 0.7 + i * 1.4) * dt * 0.04;
    });
    if (jumbotronObj) {
      jumbotronObj.rotation.y = Math.sin(tSec * 0.25) * 0.12;
    }
    if (inst.trophyGroup.visible) {
      inst.trophyGroup.rotation.y += dt * 0.9;
      if (inst.trophyFire) inst.trophyFire.rotation.z -= dt * 1.4;
      inst.fireworkCd -= dt;
      if (inst.fireworkCd <= 0) {
        inst.fireworkCd = 0.85;
        emit3DSparks(
          new THREE.Vector3((Math.random() - 0.5) * 4.5, 3.8 + Math.random() * 2.4, (Math.random() - 0.5) * 4.5),
          [0xfde047, 0xf59e0b, 0x38bdf8, 0xef4444, 0xffffff],
          54,
          7.6,
          4.8
        );
      }
    }
    flashMat.opacity = 0.28 + 0.18 * Math.sin(tSec * 4.2) + (inst.camShake > 0.05 ? 0.35 : 0);

    // 6. Dynamic 3D Camera Choreography
    const ballFocusX = THREE.MathUtils.clamp(ballGroup.position.x * 0.34, -5.2, 5.2);
    if (inst.trophyGroup.visible) {
      desiredCamPos.set(Math.sin(tSec * 0.55) * 8.2, 4.8, Math.cos(tSec * 0.55) * 8.2);
      desiredLook.set(0, 2.2, 0);
    } else if (inst.camMode === 'courtside') {
      const sideSign = ballGroup.position.x >= 0 ? 1 : -1;
      desiredCamPos.set(sideSign * 17.6, 5.0 + inst.orbitPitch * 5, 6.0 + inst.orbitYaw * 7);
      desiredLook.set(sideSign * 7.8, 2.4, 0);
    } else if (inst.camMode === 'tactical') {
      desiredCamPos.set(ballFocusX * 0.25 + inst.orbitYaw * 6, 24.0, 5.4 + inst.orbitPitch * 6);
      desiredLook.set(ballFocusX * 0.2, 0.5, 0);
    } else {
      const rad = 18.2 - inst.zoomBoost * 4.0;
      desiredCamPos.set(
        ballFocusX + Math.sin(inst.orbitYaw) * rad * 0.62,
        12.4 - inst.zoomBoost * 2.5 + inst.orbitPitch * 7,
        Math.cos(inst.orbitYaw) * rad
      );
      desiredLook.set(ballFocusX * 0.88, 1.5 + inst.zoomBoost * 0.85, 0);
    }
    inst.zoomBoost = Math.max(0, inst.zoomBoost - dt * 1.15);

    const camDamp = 1 - Math.exp(-4.8 * dt);
    camera.position.lerp(desiredCamPos, camDamp);
    curLook.lerp(desiredLook, camDamp);

    if (inst.camShake > 0.005) {
      inst.camShake = Math.max(0, inst.camShake - dt * 1.9);
      camera.position.x += (Math.random() - 0.5) * inst.camShake;
      camera.position.y += (Math.random() - 0.5) * inst.camShake * 0.7;
    }
    camera.lookAt(curLook);

    if (composer) composer.render();
    else renderer.render(scene, camera);
  };
  inst.rafId = requestAnimationFrame(tick);

  activeInstances.set(mountEl, inst);
  return inst;
}

export function updateArena3D(mountEl, g, opts = {}) {
  const inst = activeInstances.get(mountEl);
  if (!inst || inst.disposed) return false;
  inst.applyGameState(g, opts);
  return true;
}

export function setArena3DCamMode(mountEl, camMode) {
  const inst = activeInstances.get(mountEl);
  if (!inst || inst.disposed) return false;
  inst.setCamMode(camMode);
  return true;
}

export function disposeArena3D(mountEl) {
  if (!mountEl) return;
  const inst = activeInstances.get(mountEl);
  if (!inst) return;
  inst.disposed = true;
  if (inst.rafId) cancelAnimationFrame(inst.rafId);
  clearTimeout(inst.calloutTimer);
  inst.cleanupListeners?.();
  try {
    inst.composer?.dispose?.();
    inst.renderer.dispose();
  } catch { /* ignore */ }
  activeInstances.delete(mountEl);
}
