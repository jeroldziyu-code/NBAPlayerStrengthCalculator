/* NBA PSI v8.0 — Broadcast-Video-Grade 3D WebGL Stadium & Multi-Phase Motion Engine
 *
 * Designed to watch like a fluid ESPN / TNT / NBA CourtOptix broadcast video:
 *  - ZERO cone spotlight meshes, ZERO sci-fi neon clutter — crisp authentic TV arena lighting
 *  - Clean Pearl-White & NBA Royal-Blue / Crimson-Red Real-Portrait Holographic Player Medallions
 *    with grounded dynamic contact shadows (shrinking on jump), stride bobbing & velocity lean!
 *  - Multi-Phase Choreographed Possession Timeline (60 FPS continuous motion):
 *      Stage 1: Live rhythmic hardwood dribble + curved off-ball cuts & screens
 *      Stage 2: Crisp chest/lob pass w/ CourtOptix glowing floor pass vector
 *      Stage 3: Authentic signature finish — airborne rim-driving Slam Dunk, step-back rainbow 3PT
 *               w/ live growing 3D Shot-Tracker Ribbon + 3D Net Swish Physics + post-swish bounce,
 *               mid-air Block deflection ricochet, passing-lane Steal lunge, or Rim-Clank Rebound!
 *  - Self-hosted Three.js r169 + restrained HDR UnrealBloomPass + 4 Blender 5.2 GLB models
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
  const loadTex = (url) => {
    const tex = loader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  // Soft radial spark sprite
  const sc = document.createElement('canvas');
  sc.width = 64;
  sc.height = 64;
  const sctx = sc.getContext('2d');
  const sg = sctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  sg.addColorStop(0, 'rgba(255,255,255,1)');
  sg.addColorStop(0.32, 'rgba(255,244,205,0.92)');
  sg.addColorStop(0.68, 'rgba(245,158,11,0.32)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 64, 64);
  const sparkTex = new THREE.CanvasTexture(sc);

  // Soft grounded contact shadow texture for players & basketball!
  const shc = document.createElement('canvas');
  shc.width = 64;
  shc.height = 64;
  const shctx = shc.getContext('2d');
  const shg = shctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  shg.addColorStop(0, 'rgba(8, 12, 24, 0.56)');
  shg.addColorStop(0.55, 'rgba(8, 12, 24, 0.24)');
  shg.addColorStop(1, 'rgba(8, 12, 24, 0)');
  shctx.fillStyle = shg;
  shctx.fillRect(0, 0, 64, 64);
  const shadowTex = new THREE.CanvasTexture(shc);

  cachedTextures = {
    stadiumBg: loadTex('./assets/game/arena_stadium_bg.webp'),
    fireRing: loadTex('./assets/game/vfx_fire_ring.webp'),
    sparkTex,
    shadowTex,
  };
  return cachedTextures;
}

/**
 * Paint crisp 2048x1088 varnished NBA Broadcast Maple Hardwood + Regulation Lines + Center Emblem.
 */
function buildCourtCanvasTexture(woodImg) {
  const W = 2048;
  const H = 1088;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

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
    g.addColorStop(0, '#D9A76C');
    g.addColorStop(0.5, '#E8BF86');
    g.addColorStop(1, '#CE9858');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Realistic arena ceiling gloss sheen across center floor
  const sheen = ctx.createRadialGradient(W * 0.5, H * 0.5, 60, W * 0.5, H * 0.5, W * 0.54);
  sheen.addColorStop(0, 'rgba(255, 250, 236, 0.22)');
  sheen.addColorStop(0.7, 'rgba(255, 248, 230, 0.04)');
  sheen.addColorStop(1, 'rgba(15, 23, 42, 0.16)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  const padX = 86;
  const padY = 64;
  const cw = W - padX * 2;
  const ch = H - padY * 2;
  const midX = W / 2;
  const midY = H / 2;

  // Classic NBA Navy Outer Court Apron
  ctx.strokeStyle = '#13223E';
  ctx.lineWidth = padY * 2;
  ctx.strokeRect(0, 0, W, H);

  // Subtle White Outer Border Stripe
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 3;
  ctx.strokeRect(padX - 18, padY - 18, cw + 36, ch + 36);

  // Painted Keys (Official NBA Royal Blue Left / NBA Crimson Red Right)
  const keyW = cw * 0.198;
  const keyH = ch * 0.325;
  ctx.fillStyle = 'rgba(29, 66, 138, 0.90)';
  ctx.fillRect(padX, midY - keyH / 2, keyW, keyH);
  ctx.fillStyle = 'rgba(200, 16, 46, 0.90)';
  ctx.fillRect(W - padX - keyW, midY - keyH / 2, keyW, keyH);

  // Crisp White Regulation Markings
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.lineWidth = 7;
  ctx.strokeRect(padX, padY, cw, ch);
  ctx.strokeRect(padX, midY - keyH / 2, keyW, keyH);
  ctx.strokeRect(W - padX - keyW, midY - keyH / 2, keyW, keyH);

  // Center line
  ctx.beginPath();
  ctx.moveTo(midX, padY);
  ctx.lineTo(midX, H - padY);
  ctx.stroke();

  // Clean White-Primary NBA Tri-Color Center Court Logo!
  ctx.save();
  ctx.beginPath();
  ctx.arc(midX, midY, 136, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#1D428A';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(midX, midY, 122, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#C8102E';
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = '900 58px "Barlow Condensed", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NBA PSI', midX, midY - 16);
  ctx.fillStyle = '#1D428A';
  ctx.font = '800 24px monospace';
  ctx.fillText('LIVE ARENA', midX, midY + 34);
  ctx.restore();

  // Free-throw circles & restricted arcs
  const ftR = keyH * 0.42;
  ctx.beginPath();
  ctx.arc(padX + keyW, midY, ftR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W - padX - keyW, midY, ftR, 0, Math.PI * 2);
  ctx.stroke();

  // 3-Point Arcs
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
 * Paint a Crisp Pearl-White & NBA Blue/Red Broadcast Player Medallion (256x316) with REAL Portrait!
 */
function buildPlayerMedallionTexture({ slotLbl, shortName, isBlue, isHot, isActor, stamina = 100, portraitImg = null }) {
  const W = 256;
  const H = 316;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const teamMain = isBlue ? '#1D428A' : '#C8102E';
  const rimCol = isHot ? '#EA580C' : isActor ? '#D97706' : teamMain;

  const traceCard = (pad) => {
    const x0 = pad;
    const x1 = W - pad;
    const y0 = pad + 8;
    const yMid = H - pad - 48;
    const yBot = H - pad - 6;
    const cut = 22;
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

  // Crisp Pearl-White Broadcast Card Body w/ Clean Drop Shadow
  ctx.save();
  ctx.shadowColor = isActor ? 'rgba(217, 119, 6, 0.55)' : 'rgba(15, 23, 42, 0.48)';
  ctx.shadowBlur = 18;
  traceCard(16);
  const bgGrad = ctx.createLinearGradient(0, 18, 0, H - 14);
  bgGrad.addColorStop(0, '#FFFFFF');
  bgGrad.addColorStop(0.70, '#F8FAFC');
  bgGrad.addColorStop(1, isBlue ? '#E0E7FF' : '#FFE4E6');
  ctx.fillStyle = bgGrad;
  ctx.fill();
  ctx.restore();

  // Official NBA Tri-Color / Gold Perimeter Trim
  ctx.save();
  traceCard(16);
  ctx.lineWidth = isActor || isHot ? 8 : 6;
  ctx.strokeStyle = rimCol;
  ctx.stroke();
  ctx.restore();

  // Portrait Spotlight Circle (large & crystal-clear!)
  const cx = W * 0.5;
  const cy = 120;
  const r = 74;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const pBg = ctx.createRadialGradient(cx, cy - 12, 8, cx, cy, r);
  pBg.addColorStop(0, isBlue ? '#EFF6FF' : '#FFF1F2');
  pBg.addColorStop(1, isBlue ? '#CBD5E1' : '#FECDD3');
  ctx.fillStyle = pBg;
  ctx.fill();
  ctx.clip();

  if (portraitImg && portraitImg.naturalWidth > 0 && portraitImg.naturalHeight > 0) {
    const iw = portraitImg.naturalWidth;
    const ih = portraitImg.naturalHeight;
    const d = r * 2;
    const scale = Math.max(d / iw, d / ih) * 1.08;
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(portraitImg, cx - dw * 0.5, cy - dh * 0.42, dw, dh);
  } else {
    const parts = String(shortName || slotLbl || '?').trim().split(/\s+/);
    const mono = parts.length >= 2
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : String(shortName || slotLbl || '?').slice(0, 2).toUpperCase();
    ctx.fillStyle = teamMain;
    ctx.font = '900 54px "Barlow Condensed", "Impact", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mono, cx, cy + 4);
  }
  ctx.restore();

  // Crisp metallic ring around portrait
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = isActor ? '#D97706' : teamMain;
  ctx.stroke();
  ctx.restore();

  // Top-Left Slot Badge (PG/SG/SF/PF/C)
  ctx.save();
  ctx.fillStyle = teamMain;
  ctx.beginPath();
  ctx.roundRect(26, 28, 56, 30, 7);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 19px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(slotLbl || 'P', 54, 44);
  ctx.restore();

  // Top-Right Hot / Ball-Carrier Badge
  if (isHot || isActor) {
    ctx.save();
    ctx.fillStyle = isHot ? '#EA580C' : '#D97706';
    ctx.beginPath();
    ctx.arc(W - 44, 44, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isHot ? '🔥' : '★', W - 44, 45);
    ctx.restore();
  }

  // Dark Navy Bold Broadcast Name Bar
  const cleanNm = (shortName || '').length > 12 ? shortName.slice(0, 11) + '…' : (shortName || '');
  ctx.fillStyle = '#0F172A';
  ctx.font = '900 28px "Barlow Condensed", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cleanNm.toUpperCase(), cx, 222);

  // Clean Live Stamina Micro-Bar
  const stPct = Math.max(0.08, Math.min(1, (Number(stamina) || 100) / 100));
  const bw = 136;
  const bh = 9;
  const bx = cx - bw * 0.5;
  const by = 246;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 5);
  ctx.fill();
  ctx.fillStyle = stPct > 0.65 ? '#059669' : stPct > 0.38 ? '#D97706' : '#DC2626';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw * stPct, bh, 5);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ===================================================
   3D TACTICAL FORMATIONS & MULTI-PHASE CHOREOGRAPHY
   =================================================== */
const OFF_3D = {
  balanced: [[3.2, 0], [5.8, -5.2], [10.4, 5.8], [7.2, 2.8], [10.2, -1.5]],
  pnr: [[4.0, -1.2], [10.5, -5.9], [10.5, 5.9], [5.8, 4.4], [6.4, -0.4]],
  motion: [[3.0, 0], [5.5, -5.5], [5.5, 5.5], [10.8, -6.0], [10.8, 6.0]],
  iso: [[4.8, 0], [10.8, -6.1], [10.8, 6.1], [4.6, -5.2], [9.6, 2.8]],
  post: [[3.6, 1.0], [6.0, -5.2], [10.4, 5.8], [7.8, -2.5], [9.6, 2.2]],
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
  if (ev?.type === 'dunk' || z === 'rim') return { x: sgn * (11.1 + jx * 0.25), z: jz * 0.9 };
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

  // Identify realistic passer (assisterId or team PG if different from shooter!)
  let passerId = ev?.assisterId || null;
  if (!passerId && ev?.shooterId && !['ft', 'tipoff', 'timeout', 'sub'].includes(ev.type)) {
    const pg = offList[0];
    if (pg && pg.id !== ev.shooterId) passerId = pg.id;
  }

  return { ev, offSide, attackLeft, hoopPos, playKey, onA, onB, offList, defList, targets, passerId };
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
   HTML SHELL FOR BROADCAST 3D ARENA STAGE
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
  const ticker = ev ? (zh ? ev.textZh : ev.textEn) : L('Broadcast 3D Arena ready — tip off!', '3D 实景转播球馆就绪，准备跳球！');
  const runSide = g.runSide;
  const runPts = g.runPts || 0;
  const runShift = runSide === 'A' ? Math.min(48, runPts * 3.8) : runSide === 'B' ? -Math.min(48, runPts * 3.8) : 0;
  const heatLeftPct = (50 - Math.max(0, runShift)).toFixed(1);

  return `
    <div class="arena3d-stage" id="simcast-court-mount" data-arena-mode="3d" data-cam-mode="${esc(camMode)}">
      <div class="arena3d-viewport" id="arena3d-viewport">
        <canvas class="arena3d-canvas" id="arena3d-canvas" aria-label="${esc(L('Interactive Broadcast 3D NBA Arena', '交互式 3D NBA 实景转播球馆'))}"></canvas>

        <!-- Clean CourtOptix Highlight Flash Overlay -->
        <div class="arena3d-vfx-burst" id="arena3d-vfx-burst" aria-hidden="true"></div>

        <!-- Top-Left Camera & View Controls -->
        <div class="arena3d-hud-tl">
          <span class="arena3d-badge-3d">● LIVE 3D</span>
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

        <!-- Center-Top Floating Broadcast Callout Banner -->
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
   3D BROADCAST SCENE, MULTI-PHASE PLAY ENGINE & VFX
   =================================================== */
export function mountArena3D(mountEl, g, { camMode = '2k', showTrophy = false, liveCtrl = null, onLiveFrame = null } = {}) {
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
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1220);
  scene.fog = new THREE.FogExp2(0x0b1220, 0.0085);

  const initW = Math.max(320, viewport.clientWidth || 720);
  const initH = Math.max(240, viewport.clientHeight || 400);
  renderer.setSize(initW, initH, false);

  const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.2, 140);
  camera.position.set(0, 13.8, 18.0);
  camera.lookAt(0, 1.3, 0);

  // Clean Restrained HDR Bloom (highlights ONLY Shot Clocks, CourtOptix Shot Arcs & Sparks — zero glare!)
  let composer = null;
  let bloomPass = null;
  try {
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(dpr);
    composer.setSize(initW, initH);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.28, 0.32, 0.86);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  } catch {
    composer = null;
  }

  const sharedTex = getSharedArenaTextures();

  // --- Clean Authentic ESPN / TNT NBA Television Arena Lighting (ZERO Cone Meshes!) ---
  const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.18);
  scene.add(hemi);

  const overheadMain = new THREE.DirectionalLight(0xfffcf5, 1.85);
  overheadMain.position.set(4, 26, 14);
  overheadMain.castShadow = true;
  overheadMain.shadow.mapSize.set(1024, 1024);
  overheadMain.shadow.camera.left = -18;
  overheadMain.shadow.camera.right = 18;
  overheadMain.shadow.camera.top = 12;
  overheadMain.shadow.camera.bottom = -12;
  scene.add(overheadMain);

  const fillBack = new THREE.DirectionalLight(0xdbeafe, 0.65);
  fillBack.position.set(-8, 16, -12);
  scene.add(fillBack);

  // --- 1. Glossy Varnished 3D Hardwood Court Plane ---
  const courtGeo = new THREE.PlaneGeometry(COURT_LEN + 2.8, COURT_WID + 2.4);
  const courtMat = new THREE.MeshStandardMaterial({
    map: buildCourtCanvasTexture(cachedWoodImg),
    roughness: 0.24,
    metalness: 0.08,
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

  // --- 2. Realistic TV Broadcast Arena Bowl + Scorer's Table + Subtle Courtside Fascia ---
  const bowlGeo = new THREE.CylinderGeometry(36, 33, 20, 48, 1, true, Math.PI * 0.55, Math.PI * 1.9);
  const bowlMat = new THREE.MeshBasicMaterial({
    map: sharedTex.stadiumBg,
    side: THREE.BackSide,
    color: 0x8ca2c2,
    transparent: true,
    opacity: 0.84,
  });
  const stadiumBowl = new THREE.Mesh(bowlGeo, bowlMat);
  stadiumBowl.position.set(0, 7.2, -1.8);
  scene.add(stadiumBowl);

  // Authentic Courtside Scorer's Table & Team Bench Sideline Tables (North Sideline)
  const tableMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55, metalness: 0.25 });
  const trimBlue = new THREE.MeshStandardMaterial({ color: 0x1d428a, emissive: 0x1d428a, emissiveIntensity: 0.42, roughness: 0.35 });
  const trimRed = new THREE.MeshStandardMaterial({ color: 0xc8102e, emissive: 0xc8102e, emissiveIntensity: 0.42, roughness: 0.35 });
  const scorersTable = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.85, 0.7), tableMat);
  scorersTable.position.set(0, 0.42, -9.1);
  scene.add(scorersTable);
  const leftAd = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.58, 0.18), trimBlue);
  leftAd.position.set(-10.2, 0.30, -9.0);
  scene.add(leftAd);
  const rightAd = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.58, 0.18), trimRed);
  rightAd.position.set(10.2, 0.30, -9.0);
  scene.add(rightAd);

  // Subtle camera flashes in upper stands
  const flashGeo = new THREE.BufferGeometry();
  const flashCount = 72;
  const flashPos = new Float32Array(flashCount * 3);
  for (let i = 0; i < flashCount; i++) {
    const ang = -Math.PI * 0.82 + Math.random() * Math.PI * 1.64;
    const rad = 22 + Math.random() * 9;
    flashPos[i * 3] = Math.sin(ang) * rad;
    flashPos[i * 3 + 1] = 2.6 + Math.random() * 7.5;
    flashPos[i * 3 + 2] = -Math.abs(Math.cos(ang)) * rad * 0.72 - 4.2;
  }
  flashGeo.setAttribute('position', new THREE.BufferAttribute(flashPos, 3));
  const flashMat = new THREE.PointsMaterial({
    map: sharedTex.sparkTex,
    color: 0xffffff,
    size: 0.46,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  scene.add(new THREE.Points(flashGeo, flashMat));

  // --- 3. Real-Time CourtOptix Luminous 3D Shot-Tracker Ribbon + Floor Pass Line + Floor Highlight ---
  const ARC_SEGS = 44;
  const arcPointsBuf = Array.from({ length: ARC_SEGS }, () => new THREE.Vector3());
  const arcLineGeo = new THREE.BufferGeometry();
  const arcPosAttr = new Float32Array(ARC_SEGS * 3);
  arcLineGeo.setAttribute('position', new THREE.BufferAttribute(arcPosAttr, 3));
  const arcRibbonMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  let activeShotTube = null;

  // Glowing CourtOptix Pass Vector Strip on the Hardwood!
  const passLineGeo = new THREE.BufferGeometry();
  passLineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const passLineMat = new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0 });
  const passLine = new THREE.Line(passLineGeo, passLineMat);
  scene.add(passLine);

  // Subtle Dribble / Impact Ripple Ring on Hardwood
  const impactRingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const impactRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.44, 32), impactRingMat);
  impactRing.rotation.x = -Math.PI / 2;
  impactRing.position.set(0, 0.04, 0);
  scene.add(impactRing);

  // Expanding Hoop / Rim Shockwave Ring on Big Plays
  const swishRingMat = new THREE.MeshBasicMaterial({
    map: sharedTex.fireRing,
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const swishRing = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), swishRingMat);
  swishRing.rotation.x = -Math.PI / 2;
  swishRing.position.set(0, 0.07, 0);
  scene.add(swishRing);

  // --- 4. 200-Particle 3D GPU Spark Fountain (Swish / Dunk / Green Release / Trophy) ---
  const MAX_SPARKS = 200;
  const sparkPos = new Float32Array(MAX_SPARKS * 3);
  const sparkCol = new Float32Array(MAX_SPARKS * 3);
  const sparkVel = Array.from({ length: MAX_SPARKS }, () => new THREE.Vector3());
  const sparkLife = new Float32Array(MAX_SPARKS);
  for (let i = 0; i < MAX_SPARKS; i++) sparkPos[i * 3 + 1] = -999;
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
  const sparkMat = new THREE.PointsMaterial({
    map: sharedTex.sparkTex,
    size: 0.56,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  scene.add(sparkPoints);

  let sparkCursor = 0;
  const emit3DSparks = (origin, hexColors, count = 56, speed = 8.0, lift = 5.0) => {
    const tmpCol = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const idx = sparkCursor % MAX_SPARKS;
      sparkCursor += 1;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.65;
      const spd = speed * (0.4 + Math.random() * 0.85);
      sparkPos[idx * 3] = origin.x + (Math.random() - 0.5) * 0.32;
      sparkPos[idx * 3 + 1] = Math.max(0.2, origin.y + (Math.random() - 0.5) * 0.25);
      sparkPos[idx * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.32;
      sparkVel[idx].set(
        Math.cos(theta) * Math.sin(phi) * spd,
        Math.cos(phi) * spd + lift * (0.4 + Math.random() * 0.55),
        Math.sin(theta) * Math.sin(phi) * spd
      );
      sparkLife[idx] = 0.55 + Math.random() * 0.55;
      tmpCol.setHex(hexColors[i % hexColors.length]);
      sparkCol[idx * 3] = tmpCol.r * 1.3;
      sparkCol[idx * 3 + 1] = tmpCol.g * 1.3;
      sparkCol[idx * 3 + 2] = tmpCol.b * 1.3;
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.color.needsUpdate = true;
  };

  // --- 5. Blender 5.2 Basketball + Grounded Ball Shadow + Sleek Luminous Ball Trail ---
  const ballGroup = new THREE.Group();
  const fallbackBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.30, 20, 16),
    new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.42, metalness: 0.05 })
  );
  fallbackBall.castShadow = true;
  ballGroup.add(fallbackBall);
  ballGroup.position.set(0, 1.6, 0);
  scene.add(ballGroup);

  // Grounded dynamic shadow right beneath the basketball (makes height instantly readable!)
  const ballShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.95),
    new THREE.MeshBasicMaterial({ map: sharedTex.shadowTex, transparent: true, opacity: 0.62, depthWrite: false })
  );
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.set(0, 0.025, 0);
  scene.add(ballShadow);

  const TRAIL_ORBS = 14;
  const trailOrbs = [];
  const trailOrbGeo = new THREE.SphereGeometry(0.14, 10, 8);
  const trailHistory = Array.from({ length: TRAIL_ORBS }, () => new THREE.Vector3(0, -10, 0));
  for (let i = 0; i < TRAIL_ORBS; i++) {
    const om = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const m = new THREE.Mesh(trailOrbGeo, om);
    m.scale.setScalar(1 - (i / TRAIL_ORBS) * 0.78);
    scene.add(m);
    trailOrbs.push(m);
  }

  const hoopsGroup = new THREE.Group();
  scene.add(hoopsGroup);
  const jumbotronGroup = new THREE.Group();
  scene.add(jumbotronGroup);
  const trophyGroup = new THREE.Group();
  trophyGroup.visible = Boolean(showTrophy);
  scene.add(trophyGroup);
  const playersGroup = new THREE.Group();
  scene.add(playersGroup);

  // Load ALL 4 Blender 5.2 GLB models (tracking separate Net meshes for real 3D Net Swish Physics!)
  let leftHoopObj = null;
  let rightHoopObj = null;
  let leftNetObj = null;
  let rightNetObj = null;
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
      const setupHoop = (hObj) => {
        let netRef = null;
        hObj.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            if (o.name?.includes('Net')) netRef = o;
            if (o.material?.name?.includes('ShotClockLED')) {
              o.material.emissive = new THREE.Color(0xff2200);
              o.material.emissiveIntensity = 1.9;
            }
          }
        });
        return netRef;
      };
      leftHoopObj = hoop.clone(true);
      leftHoopObj.position.set(-HOOP_X, 0, 0);
      leftNetObj = setupHoop(leftHoopObj);
      hoopsGroup.add(leftHoopObj);

      rightHoopObj = hoop.clone(true);
      rightHoopObj.position.set(HOOP_X, 0, 0);
      rightHoopObj.rotation.y = Math.PI;
      rightNetObj = setupHoop(rightHoopObj);
      hoopsGroup.add(rightHoopObj);
    }
    if (jumbotron) {
      jumbotronObj = jumbotron.clone(true);
      jumbotronObj.scale.setScalar(1.08);
      jumbotronObj.position.set(0, 8.6, -5.6);
      jumbotronGroup.add(jumbotronObj);
    }
    if (trophy) {
      const tClone = trophy.clone(true);
      tClone.scale.setScalar(2.15);
      tClone.position.set(0, 0.12, 0);
      trophyGroup.add(tClone);
      const tLight1 = new THREE.PointLight(0xfde047, 46, 24, 1.3);
      tLight1.position.set(3.4, 6.0, 3.6);
      trophyGroup.add(tLight1);
    }
  });

  // Instance state + Multi-Phase Play Choreography Engine!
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
    zoomTarget: new THREE.Vector3(0, 1.5, 0),
    tokens: new Map(),
    // Active multi-phase possession choreography
    choreo: null,
    // Ongoing ambient ball handler ID (dribbles realistically between plays!)
    carrierId: null,
    swishAnim: { t: 1, pos: new THREE.Vector3(0, 0.08, 0), color: 0x38bdf8 },
    impactAnim: { t: 1, pos: new THREE.Vector3(0, 0.04, 0), color: 0xffffff },
    shotArcAlpha: 0,
    passAlpha: 0,
    hoopShakeL: 0,
    hoopShakeR: 0,
    netSwishL: 0,
    netSwishR: 0,
    trophyGroup,
    fireworkCd: 0,
    rafId: null,
    lastTs: performance.now(),
    calloutTimer: null,
    // v9.0 Continuous Real-Time 5v5 Match Simulation Engine binding
    liveCtrl: liveCtrl || null,
    onLiveFrame: onLiveFrame || null,
    _lastTickerStr: '',
    _lastPlayPillSig: '',
  };

  function rebuildShotArcRibbon(startV, endV, peakY, colorHex) {
    if (activeShotTube) {
      scene.remove(activeShotTube);
      activeShotTube.geometry.dispose();
      activeShotTube = null;
    }
    const pts = [];
    for (let i = 0; i < 28; i++) {
      const u = i / 27;
      const x = THREE.MathUtils.lerp(startV.x, endV.x, u);
      const z = THREE.MathUtils.lerp(startV.z, endV.z, u);
      const y = (1 - u) * (1 - u) * startV.y + 2 * (1 - u) * u * peakY + u * u * endV.y;
      pts.push(new THREE.Vector3(x, Math.max(0.25, y), z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.065, 8, false);
    arcRibbonMat.color.setHex(colorHex);
    arcRibbonMat.opacity = 0.72;
    activeShotTube = new THREE.Mesh(tubeGeo, arcRibbonMat);
    scene.add(activeShotTube);
    inst.shotArcAlpha = 1.0;
  }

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
    const h = Math.max(220, viewport.clientHeight || 400);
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

  // Shared Broadcast Player Token Geometries (Grounded Shadow + Clean Ring + Real Portrait Medallion!)
  const shadowPlaneGeo = new THREE.PlaneGeometry(1.75, 1.75);
  const ringGeo = new THREE.RingGeometry(0.52, 0.68, 32);
  const fireFloorGeo = new THREE.PlaneGeometry(2.1, 2.1);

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
        tk.ringMat.dispose();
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

        // 1. Realistic Soft Contact Shadow on Maple Planks (shrinks when player jumps!)
        const shMat = new THREE.MeshBasicMaterial({ map: sharedTex.shadowTex, transparent: true, opacity: 0.65, depthWrite: false });
        const shadowMesh = new THREE.Mesh(shadowPlaneGeo, shMat);
        shadowMesh.rotation.x = -Math.PI / 2;
        shadowMesh.position.y = 0.02;
        grp.add(shadowMesh);

        // 2. Crisp CourtOptix Broadcast Floor Telemetry Ring
        const baseHex = isBlue ? 0x1d428a : 0xc8102e;
        const ringMat = new THREE.MeshBasicMaterial({ color: baseHex, side: THREE.DoubleSide, transparent: true, opacity: 0.88, depthWrite: false });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.035;
        grp.add(ring);

        // 3. Hot-Hand Fire Aura (strictly on players with hotStreak >= 2!)
        const fireMat = new THREE.MeshBasicMaterial({
          map: sharedTex.fireRing,
          color: 0xf97316,
          transparent: true,
          opacity: isHot ? 0.78 : 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const fireMesh = new THREE.Mesh(fireFloorGeo, fireMat);
        fireMesh.rotation.x = -Math.PI / 2;
        fireMesh.position.y = 0.04;
        grp.add(fireMesh);

        // 4. Clean Pearl-White Broadcast Player Shield Medallion w/ Real Portrait!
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
        medallion.scale.set(1.82, 2.24, 1);
        medallion.position.set(0, 1.48, 0);
        grp.add(medallion);

        grp.position.set(pt.x, 0, pt.z);
        playersGroup.add(grp);

        tk = {
          group: grp,
          shadowMesh,
          ring,
          ringMat,
          fireMesh,
          fireMat,
          medallion,
          portraitImg: null,
          targetX: pt.x,
          targetZ: pt.z,
          vx: 0,
          vz: 0,
          jumpY: 0,
          jumpVel: 0,
          airArc: null, // For true airborne rim-driving Slam Dunks!
          stridePhase: Math.random() * Math.PI * 2,
          isHot,
          isActor,
          isBlue,
          slotLbl,
          stamBucket,
        };
        inst.tokens.set(p.id, tk);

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

      const ringHex = isHot ? 0xf97316 : isActor ? 0xf59e0b : (isBlue ? 0x2563eb : 0xdc2626);
      tk.ringMat.color.setHex(ringHex);
      tk.ring.scale.setScalar(isActor ? 1.24 : 1.0);
      tk.medallion.scale.set(isActor ? 2.02 : 1.82, isActor ? 2.48 : 2.24, 1);
      tk.fireMat.opacity = isHot ? 0.78 : 0;
    }
  }

  function triggerScreenBurst(kind) {
    const burstEl = stage.querySelector('#arena3d-vfx-burst');
    if (!burstEl) return;
    burstEl.className = 'arena3d-vfx-burst';
    void burstEl.offsetWidth;
    burstEl.classList.add('is-active', `kind-${kind}`);
  }

  const PLAY_BADGES = {
    pnr: L('PICK & ROLL', '挡拆进攻'),
    motion: L('5-OUT MOTION', '五外跑轰'),
    iso: L('ISO STAR-BALL', '巨星单打'),
    post: L('PAINT POST-UP', '低位凿击'),
    transition: L('FASTBREAK', '转换快攻'),
    ft: L('FREE THROW', '罚球线'),
    balanced: L('HALF-COURT SET', '阵地战术'),
    tipoff: L('TIP-OFF', '跳球开局'),
  };

  function updateHudOverlayFromEvent(ev, nextG, playKeyOverride = null, offSideOverride = null) {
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

    const playKey = playKeyOverride || ev?.playType || 'balanced';
    const offSide = offSideOverride || ev?.offSide || nextG.possession || 'A';
    const pill = stage.querySelector('#arena3d-play-pill');
    const pillSig = `${offSide}:${playKey}`;
    if (pill && pillSig !== inst._lastPlayPillSig) {
      inst._lastPlayPillSig = pillSig;
      pill.textContent = PLAY_BADGES[playKey] || PLAY_BADGES.balanced;
      pill.className = `sc-play-pill ${offSide === 'B' ? 'is-b' : 'is-a'}`;
    }
    const tickEl = stage.querySelector('#arena3d-ticker-txt');
    if (tickEl && ev) {
      const txt = isZh() ? ev.textZh : ev.textEn;
      inst._lastTickerStr = txt;
      tickEl.textContent = txt;
    }

    const momBar = stage.querySelector('#arena3d-mom-bar');
    if (momBar && nextG) {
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
  }

  /**
   * Sync all 10 3D Player Medallions seamlessly from `liveMatchSim` continuous actors (ZERO teleport, ZERO rebuild on subs!).
   */
  function syncTokensFromLiveSim(sim, dt) {
    const activeIds = new Set(sim.actors.keys());
    for (const [id, tk] of inst.tokens.entries()) {
      if (!activeIds.has(id)) {
        playersGroup.remove(tk.group);
        tk.medallion.material.map?.dispose();
        tk.medallion.material.dispose();
        tk.ringMat.dispose();
        tk.fireMat.dispose();
        inst.tokens.delete(id);
      }
    }

    const highlightId = sim.ball.carrierId || sim.liveActorId;
    for (const act of sim.actors.values()) {
      const p = act.player;
      const isBlue = act.side === 'A';
      const isHot = (p.hotStreak || 0) >= 2;
      const isActor = act.id === highlightId;
      const slotLbl = SLOTS_5V5[act.slot] || '';
      const stamBucket = Math.round((p.stamina ?? 100) / 10);
      let tk = inst.tokens.get(act.id);

      if (!tk) {
        const grp = new THREE.Group();
        const shMat = new THREE.MeshBasicMaterial({ map: sharedTex.shadowTex, transparent: true, opacity: 0.65, depthWrite: false });
        const shadowMesh = new THREE.Mesh(shadowPlaneGeo, shMat);
        shadowMesh.rotation.x = -Math.PI / 2;
        shadowMesh.position.y = 0.02;
        grp.add(shadowMesh);

        const baseHex = isBlue ? 0x1d428a : 0xc8102e;
        const ringMat = new THREE.MeshBasicMaterial({ color: baseHex, side: THREE.DoubleSide, transparent: true, opacity: 0.88, depthWrite: false });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.035;
        grp.add(ring);

        const fireMat = new THREE.MeshBasicMaterial({
          map: sharedTex.fireRing,
          color: 0xf97316,
          transparent: true,
          opacity: isHot ? 0.78 : 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const fireMesh = new THREE.Mesh(fireFloorGeo, fireMat);
        fireMesh.rotation.x = -Math.PI / 2;
        fireMesh.position.y = 0.04;
        grp.add(fireMesh);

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
        medallion.scale.set(1.82, 2.24, 1);
        medallion.position.set(0, 1.48, 0);
        grp.add(medallion);

        grp.position.set(act.x, 0, act.z);
        playersGroup.add(grp);

        tk = {
          group: grp,
          shadowMesh,
          ring,
          ringMat,
          fireMesh,
          fireMat,
          medallion,
          portraitImg: null,
          targetX: act.x,
          targetZ: act.z,
          vx: act.vx,
          vz: act.vz,
          jumpY: act.y,
          jumpVel: 0,
          airArc: null,
          stridePhase: Math.random() * Math.PI * 2,
          isHot,
          isActor,
          isBlue,
          slotLbl,
          stamBucket,
        };
        inst.tokens.set(act.id, tk);

        loadCanvasHeadshot(p.player || p.id, { ver: p.ver, tm: p.tm, timeoutMs: 2200 }).then((img) => {
          if (!img || inst.disposed || inst.tokens.get(act.id) !== tk) return;
          tk.portraitImg = img;
          repaintMedallion(tk, p, tk.slotLbl, tk.isBlue, tk.isHot, tk.isActor);
        }).catch(() => {});
      } else if (tk.isHot !== isHot || tk.isActor !== isActor || tk.slotLbl !== slotLbl || tk.stamBucket !== stamBucket) {
        tk.isHot = isHot;
        tk.isActor = isActor;
        tk.slotLbl = slotLbl;
        tk.stamBucket = stamBucket;
        repaintMedallion(tk, p, slotLbl, isBlue, isHot, isActor);
      }

      // Apply exact continuous physics coordinates with zero teleport!
      tk.group.position.set(act.x, 0, act.z);
      tk.jumpY = act.y;
      const speed = Math.hypot(act.vx, act.vz);
      if (speed > 0.35 && tk.jumpY < 0.05) {
        tk.stridePhase += dt * (8.5 + Math.min(12, speed * 1.15));
      } else {
        tk.stridePhase += dt * 2.2;
      }
      const strideBob = speed > 0.35
        ? Math.abs(Math.sin(tk.stridePhase)) * Math.min(0.18, speed * 0.028)
        : Math.sin(tk.stridePhase) * 0.026;

      tk.medallion.position.y = 1.48 + strideBob + tk.jumpY;
      tk.medallion.material.rotation = THREE.MathUtils.clamp(-act.vx * 0.016, -0.16, 0.16);

      const shadowScale = Math.max(0.45, 1.0 - tk.jumpY * 0.22);
      tk.shadowMesh.scale.setScalar(shadowScale);
      tk.shadowMesh.material.opacity = Math.max(0.20, 0.65 - tk.jumpY * 0.18);

      const ringHex = isHot ? 0xf97316 : isActor ? 0xf59e0b : (isBlue ? 0x2563eb : 0xdc2626);
      tk.ringMat.color.setHex(ringHex);
      tk.ring.scale.setScalar(isActor ? 1.24 : 1.0);
      tk.medallion.scale.set(isActor ? 2.02 : 1.82, isActor ? 2.48 : 2.24, 1);
      tk.fireMat.opacity = isHot ? 0.78 : 0;
      if (tk.fireMat.opacity > 0.01) tk.fireMesh.rotation.z += dt * 2.2;
    }
  }

  inst.notifyLiveCommit = (nextG, { showTrophyNow = false } = {}) => {
    const ev = nextG?.events?.length ? nextG.events[nextG.events.length - 1] : null;
    inst.trophyGroup.visible = Boolean(showTrophyNow);
    playersGroup.visible = !showTrophyNow;
    ballGroup.visible = !showTrophyNow;
    ballShadow.visible = !showTrophyNow;
    updateHudOverlayFromEvent(ev, nextG);
  };

  inst.attachLiveCtrl = (nextCtrl, { onLiveFrame: nextCb = null } = {}) => {
    inst.liveCtrl = nextCtrl || null;
    if (nextCb) inst.onLiveFrame = nextCb;
  };

  /**
   * Build a fluid Multi-Phase Basketball Choreography Queue for single-step / instant-jump states!
   */
  inst.applyGameState = (nextG, { showTrophyNow = false } = {}) => {
    // If continuous sim is actively playing, only update trophy visibility & HUD callout without overwriting live physics!
    if (inst.liveCtrl && inst.liveCtrl.sim.playing && !showTrophyNow) {
      inst.notifyLiveCommit(nextG, { showTrophyNow });
      return;
    }
    const frame = build3DFrame(nextG);
    ensurePlayerTokens(frame);
    inst.trophyGroup.visible = Boolean(showTrophyNow);
    playersGroup.visible = !showTrophyNow;
    ballGroup.visible = !showTrophyNow;
    ballShadow.visible = !showTrophyNow;

    const ev = frame.ev;
    const sh = ev?.shooterId ? frame.targets.get(ev.shooterId) : null;
    const ps = frame.passerId ? frame.targets.get(frame.passerId) : null;
    const def = ev?.defenderId ? frame.targets.get(ev.defenderId) : null;
    const reb = ev?.rebounderId ? frame.targets.get(ev.rebounderId) : null;
    const hoopV = frame.hoopPos.clone();

    if (!ev || ['tipoff', 'quarter_end', 'game_end', 'timeout', 'sub', 'coach'].includes(ev.type)) {
      inst.carrierId = frame.offList[0]?.id || null;
      inst.choreo = null;
    } else if (['made_3', 'made_2', 'dunk', 'and1', 'ft'].includes(ev.type)) {
      const isDunk = ev.type === 'dunk';
      const isThree = ev.type === 'made_3';
      const color = ev.isGreen ? 0x10b981 : isThree ? 0x0ea5e9 : isDunk ? 0xf97316 : 0xf59e0b;
      const shooterPt = sh ? new THREE.Vector3(sh.x, 2.0, sh.z) : new THREE.Vector3(0, 1.8, 0);
      const passerPt = ps && ps.player.id !== ev.shooterId ? new THREE.Vector3(ps.x, 1.6, ps.z) : null;

      // For dunks: stage takeoff point 3.2m back from hoop so the dunker ACTUALLY DRIVES & FLIES to the rim!
      let takeoffPt = shooterPt.clone();
      if (isDunk && sh) {
        const dirToHoop = new THREE.Vector3(hoopV.x - sh.x, 0, hoopV.z - sh.z);
        const dist = dirToHoop.length();
        if (dist < 2.6) {
          takeoffPt.set(hoopV.x - Math.sign(hoopV.x) * 3.4, 0, sh.z * 0.7);
          const tk = inst.tokens.get(ev.shooterId);
          if (tk) { tk.group.position.x = takeoffPt.x; tk.group.position.z = takeoffPt.z; }
        }
      }

      const stages = [];
      // Stage 1: Live Dribble Lead-In (skip on Free Throws)
      if (ev.type !== 'ft') {
        stages.push({
          kind: 'dribble',
          actorId: passerPt ? frame.passerId : ev.shooterId,
          dur: 0.24,
        });
      }
      // Stage 2: Crisp Chest Pass to Shooter (when assisted or off-ball catch-and-shoot!)
      if (passerPt && ev.type !== 'ft') {
        stages.push({
          kind: 'pass',
          fromId: frame.passerId,
          toId: ev.shooterId,
          dur: 0.26,
        });
      }
      // Stage 3: Signature Finish (Airborne Rim Dunk OR High Rainbow Jump Shot!)
      if (isDunk) {
        stages.push({
          kind: 'dunk_flight',
          actorId: ev.shooterId,
          hoop: hoopV.clone(),
          attackLeft: frame.attackLeft,
          color,
          dur: 0.44,
          isGreen: Boolean(ev.isGreen),
        });
      } else {
        stages.push({
          kind: 'shot_make',
          actorId: ev.shooterId,
          hoop: hoopV.clone(),
          attackLeft: frame.attackLeft,
          peakY: isThree ? 6.6 : ev.type === 'ft' ? 4.9 : 5.2,
          color,
          dur: isThree ? 0.62 : 0.50,
          isThree,
          isGreen: Boolean(ev.isGreen),
          isClutch: Boolean(ev.isClutch),
        });
      }
      // Stage 4: Clean Net Swish & Post-Swish Drop Bounce to the Floor!
      stages.push({
        kind: 'swish_drop',
        hoop: hoopV.clone(),
        attackLeft: frame.attackLeft,
        dur: 0.36,
      });

      inst.choreo = { stages, idx: 0, t: 0, started: false };
      inst.carrierId = ev.shooterId;
    } else if (ev.type === 'block') {
      const blkPt = def ? new THREE.Vector3(def.x, 2.75, def.z) : hoopV.clone();
      const deflectEnd = new THREE.Vector3(
        blkPt.x - Math.sign(hoopV.x) * 4.5,
        0.35,
        blkPt.z + (blkPt.z >= 0 ? 3.2 : -3.2)
      );
      inst.choreo = {
        stages: [
          { kind: 'dribble', actorId: ev.shooterId, dur: 0.18 },
          { kind: 'block_apex', actorId: ev.shooterId, defId: ev.defenderId, meet: blkPt, dur: 0.24 },
          { kind: 'ricochet', start: blkPt, end: deflectEnd, peakY: 3.4, color: 0xef4444, dur: 0.46 },
        ],
        idx: 0,
        t: 0,
        started: false,
      };
      inst.carrierId = ev.defenderId || ev.shooterId;
    } else if (ev.type === 'steal') {
      inst.choreo = {
        stages: [
          { kind: 'dribble', actorId: ev.shooterId, dur: 0.16 },
          { kind: 'steal_lunge', fromId: ev.shooterId, defId: ev.defenderId, dur: 0.30 },
          { kind: 'dribble', actorId: ev.defenderId, dur: 0.34 },
        ],
        idx: 0,
        t: 0,
        started: false,
      };
      inst.carrierId = ev.defenderId;
    } else if (ev.type === 'miss' || ev.type === 'oreb') {
      const rebPt = reb ? new THREE.Vector3(reb.x, 2.1, reb.z) : new THREE.Vector3(hoopV.x - Math.sign(hoopV.x) * 2.8, 1.8, 1.4);
      const stages = [];
      if (ps && ps.player.id !== ev.shooterId) {
        stages.push({ kind: 'pass', fromId: frame.passerId, toId: ev.shooterId, dur: 0.22 });
      }
      stages.push({
        kind: 'shot_miss',
        actorId: ev.shooterId,
        hoop: hoopV.clone(),
        attackLeft: frame.attackLeft,
        peakY: ev.zone === 'three' ? 6.2 : 5.0,
        dur: 0.48,
      });
      stages.push({
        kind: 'rim_rebound',
        start: hoopV.clone(),
        end: rebPt,
        rebId: ev.rebounderId,
        peakY: 4.5,
        dur: 0.42,
      });
      inst.choreo = { stages, idx: 0, t: 0, started: false };
      inst.carrierId = ev.rebounderId || ev.shooterId;
    }

    // Update HTML Broadcast Callout & Ticker Ribbon
    updateHudOverlayFromEvent(ev, nextG, frame.playKey, frame.offSide);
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

  inst.applyGameState(g, { showTrophyNow: showTrophy });

  const desiredCamPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const curLook = new THREE.Vector3(0, 1.3, 0);

  const pushBallTrail = (bx, by, bz, colorHex, alphaScale = 0.72) => {
    for (let i = TRAIL_ORBS - 1; i > 0; i--) trailHistory[i].copy(trailHistory[i - 1]);
    trailHistory[0].set(bx, by, bz);
    for (let i = 0; i < TRAIL_ORBS; i++) {
      trailOrbs[i].position.copy(trailHistory[i]);
      trailOrbs[i].material.color.setHex(colorHex);
      trailOrbs[i].material.opacity = (1 - i / TRAIL_ORBS) * alphaScale;
    }
  };

  const tick = (now) => {
    if (inst.disposed) return;
    inst.rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.005, (now - inst.lastTs) / 1000));
    inst.lastTs = now;
    const tSec = now * 0.001;

    let trailActive = false;

    if (inst.liveCtrl && !inst.trophyGroup.visible) {
      // === v9.0 CONTINUOUS REAL-TIME 5v5 PHYSICS STREAM (ZERO TELEPORT!) ===
      inst.liveCtrl.tick(dt);
      const sim = inst.liveCtrl.sim;

      // 1. Update all 10 players smoothly from live steering & collision physics
      syncTokensFromLiveSim(sim, dt);

      // 2. Sync live 3D basketball position, spin & trail
      ballGroup.position.set(sim.ball.x, sim.ball.y, sim.ball.z);
      ballGroup.rotation.x = sim.ball.spinX;
      ballGroup.rotation.z = sim.ball.spinZ;

      if (sim.ball.mode === 'dribble' && sim.ball.y < 0.36 && inst.impactAnim.t > 0.65) {
        inst.impactAnim = { t: 0, pos: new THREE.Vector3(sim.ball.x, 0.04, sim.ball.z), color: 0xffffff };
      } else if (sim.ball.mode === 'pass') {
        pushBallTrail(sim.ball.x, sim.ball.y, sim.ball.z, 0xfbbf24, 0.42);
        trailActive = true;
      } else if (sim.ball.mode === 'shot') {
        pushBallTrail(sim.ball.x, sim.ball.y, sim.ball.z, 0x38bdf8, 0.70);
        trailActive = true;
      } else if (sim.ball.mode === 'dunk') {
        pushBallTrail(sim.ball.x, sim.ball.y, sim.ball.z, 0xf97316, 0.78);
        trailActive = true;
      } else if (sim.ball.mode === 'block_deflect') {
        pushBallTrail(sim.ball.x, sim.ball.y, sim.ball.z, 0xef4444, 0.65);
        trailActive = true;
      }

      // 3. Consume frame-exact visual triggers (pass lines, shot ribbons, net swish, rim clank, sparks!)
      const fxList = inst.liveCtrl.consumePendingFx();
      for (const fx of fxList) {
        if (fx.kind === 'pass_line') {
          const pa = passLineGeo.attributes.position;
          pa.setXYZ(0, fx.x1, 0.06, fx.z1);
          pa.setXYZ(1, fx.x2, 0.06, fx.z2);
          pa.needsUpdate = true;
          inst.passAlpha = 0.82;
        } else if (fx.kind === 'shot_arc') {
          rebuildShotArcRibbon(
            new THREE.Vector3(fx.start.x, fx.start.y, fx.start.z),
            new THREE.Vector3(fx.end.x, fx.end.y, fx.end.z),
            fx.peakY,
            fx.color || 0x38bdf8
          );
        } else if (fx.kind === 'zoom_boost') {
          inst.zoomBoost = Math.max(inst.zoomBoost, fx.amount || 0.85);
        } else if (fx.kind === 'dunk_impact') {
          if (fx.attackLeft) { inst.hoopShakeL = 1.25; inst.netSwishL = 1.0; }
          else { inst.hoopShakeR = 1.25; inst.netSwishR = 1.0; }
          inst.camShake = 0.54;
          inst.swishAnim = { t: 0, pos: new THREE.Vector3(fx.hoopX, 0.08, 0), color: fx.color || 0xf97316 };
          emit3DSparks(new THREE.Vector3(fx.hoopX, HOOP_Y, 0), [0xf97316, 0xfbbf24, 0xffffff], 76, 9.8, 5.2);
          triggerScreenBurst(fx.isGreen ? 'green' : 'dunk');
        } else if (fx.kind === 'make_impact') {
          if (fx.attackLeft) { inst.hoopShakeL = 0.45; inst.netSwishL = 1.0; }
          else { inst.hoopShakeR = 0.45; inst.netSwishR = 1.0; }
          inst.swishAnim = { t: 0, pos: new THREE.Vector3(fx.hoopX, 0.08, 0), color: fx.color || 0xf59e0b };
          emit3DSparks(
            new THREE.Vector3(fx.hoopX, HOOP_Y, 0),
            fx.isGreen ? [0x10b981, 0x34d399, 0xfef08a] : fx.isThree ? [0x0ea5e9, 0x38bdf8, 0xffffff] : [0xf59e0b, 0xfde047, 0xffffff],
            fx.isGreen || fx.isThree ? 72 : 42,
            fx.isThree ? 9.2 : 6.4,
            4.8
          );
          if (fx.isGreen || fx.isClutch) {
            inst.camShake = 0.34;
            inst.zoomBoost = 0.85;
            triggerScreenBurst(fx.isGreen ? 'green' : 'three');
          }
        } else if (fx.kind === 'rim_clank') {
          if (fx.attackLeft) inst.hoopShakeL = 0.42;
          else inst.hoopShakeR = 0.42;
        } else if (fx.kind === 'block_impact') {
          inst.camShake = 0.45;
          inst.swishAnim = { t: 0, pos: new THREE.Vector3(fx.x, 0.08, fx.z), color: 0xef4444 };
          emit3DSparks(new THREE.Vector3(fx.x, fx.y || 2.8, fx.z), [0xef4444, 0xfca5a5, 0xffffff], 60, 9.2, 4.2);
          triggerScreenBurst('block');
        } else if (fx.kind === 'steal_impact') {
          inst.swishAnim = { t: 0, pos: new THREE.Vector3(fx.x, 0.08, fx.z), color: 0xf59e0b };
          emit3DSparks(new THREE.Vector3(fx.x, 1.35, fx.z), [0xf59e0b, 0xfef08a, 0x38bdf8], 42, 7.0, 3.2);
        }
      }

      // 4. Lightweight mid-possession ticker & play-pill sync (only touches DOM when text actually changes!)
      const liveTxt = isZh() ? sim.liveStatusZh : sim.liveStatusEn;
      if (liveTxt && liveTxt !== inst._lastTickerStr) {
        inst._lastTickerStr = liveTxt;
        const tickEl = stage.querySelector('#arena3d-ticker-txt');
        if (tickEl) tickEl.textContent = liveTxt;
      }
      const pillSig = `${sim.liveOffSide}:${sim.livePlayKey}`;
      if (pillSig !== inst._lastPlayPillSig) {
        inst._lastPlayPillSig = pillSig;
        const pill = stage.querySelector('#arena3d-play-pill');
        if (pill) {
          pill.textContent = PLAY_BADGES[sim.livePlayKey] || PLAY_BADGES.balanced;
          pill.className = `sc-play-pill ${sim.liveOffSide === 'B' ? 'is-b' : 'is-a'}`;
        }
      }

      // 5. Notify HUD clock watcher (Game Clock + 24s Shot Clock)
      inst.onLiveFrame?.(sim);
    } else {
      // === LEGACY / STATIC FALLBACK MODE ===
      const damp = 1 - Math.exp(-7.8 * dt);
      for (const tk of inst.tokens.values()) {
        const prevX = tk.group.position.x;
        const prevZ = tk.group.position.z;

        if (tk.airArc) {
          tk.airArc.t = Math.min(1, tk.airArc.t + dt / tk.airArc.dur);
          const u = tk.airArc.t;
          tk.group.position.x = THREE.MathUtils.lerp(tk.airArc.sx, tk.airArc.ex, u);
          tk.group.position.z = THREE.MathUtils.lerp(tk.airArc.sz, tk.airArc.ez, u);
          tk.jumpY = Math.sin(u * Math.PI) * 1.95;
          if (u >= 1) {
            tk.airArc = null;
            tk.jumpY = 0;
          }
        } else {
          tk.group.position.x += (tk.targetX - tk.group.position.x) * damp;
          tk.group.position.z += (tk.targetZ - tk.group.position.z) * damp;
          if (tk.jumpY > 0 || tk.jumpVel > 0) {
            tk.jumpY += tk.jumpVel * dt;
            tk.jumpVel -= 19.5 * dt;
            if (tk.jumpY <= 0) { tk.jumpY = 0; tk.jumpVel = 0; }
          }
        }

        const vx = (tk.group.position.x - prevX) / dt;
        const vz = (tk.group.position.z - prevZ) / dt;
        const speed = Math.hypot(vx, vz);

        if (speed > 0.35 && tk.jumpY < 0.05) {
          tk.stridePhase += dt * (9.5 + Math.min(10, speed * 1.1));
        } else {
          tk.stridePhase += dt * 2.2;
        }
        const strideBob = speed > 0.35 ? Math.abs(Math.sin(tk.stridePhase)) * Math.min(0.18, speed * 0.032) : Math.sin(tk.stridePhase) * 0.03;

        tk.medallion.position.y = 1.48 + strideBob + tk.jumpY;
        tk.medallion.material.rotation = THREE.MathUtils.clamp(-vx * 0.018, -0.16, 0.16);

        const shadowScale = Math.max(0.45, 1.0 - tk.jumpY * 0.22);
        tk.shadowMesh.scale.setScalar(shadowScale);
        tk.shadowMesh.material.opacity = Math.max(0.20, 0.65 - tk.jumpY * 0.18);

        if (tk.fireMat.opacity > 0.01) {
          tk.fireMesh.rotation.z += dt * 2.2;
        }
      }

      if (inst.choreo && inst.choreo.idx < inst.choreo.stages.length) {
        const ch = inst.choreo;
        const st = ch.stages[ch.idx];
        if (!ch.started) {
          ch.started = true;
          if (st.kind === 'pass') {
            const fromTk = inst.tokens.get(st.fromId);
            const toTk = inst.tokens.get(st.toId);
            st.startV = fromTk ? new THREE.Vector3(fromTk.group.position.x, 1.45, fromTk.group.position.z) : ballGroup.position.clone();
            st.endV = toTk ? new THREE.Vector3(toTk.targetX, 1.45, toTk.targetZ) : ballGroup.position.clone();
            const pa = passLineGeo.attributes.position;
            pa.setXYZ(0, st.startV.x, 0.06, st.startV.z);
            pa.setXYZ(1, st.endV.x, 0.06, st.endV.z);
            pa.needsUpdate = true;
            inst.passAlpha = 0.85;
          } else if (st.kind === 'dunk_flight') {
            const tk = inst.tokens.get(st.actorId);
            if (tk) {
              const rimEdgeX = st.hoop.x - Math.sign(st.hoop.x) * 0.55;
              tk.airArc = { sx: tk.group.position.x, sz: tk.group.position.z, ex: rimEdgeX, ez: 0, t: 0, dur: st.dur };
              st.startV = new THREE.Vector3(tk.group.position.x, 1.7, tk.group.position.z);
            } else {
              st.startV = ballGroup.position.clone();
            }
            inst.zoomBoost = 0.95;
          } else if (st.kind === 'shot_make' || st.kind === 'shot_miss') {
            const tk = inst.tokens.get(st.actorId);
            if (tk) {
              tk.jumpVel = st.isThree ? 5.2 : 4.5;
              st.startV = new THREE.Vector3(tk.group.position.x, 2.25, tk.group.position.z);
            } else {
              st.startV = ballGroup.position.clone();
            }
            if (st.kind === 'shot_make') {
              rebuildShotArcRibbon(st.startV, st.hoop, st.peakY, st.color);
            }
          } else if (st.kind === 'block_apex') {
            const sTk = inst.tokens.get(st.actorId);
            const dTk = inst.tokens.get(st.defId);
            if (sTk) sTk.jumpVel = 4.6;
            if (dTk) dTk.jumpVel = 6.8;
            st.startV = sTk ? new THREE.Vector3(sTk.group.position.x, 1.7, sTk.group.position.z) : ballGroup.position.clone();
          } else if (st.kind === 'steal_lunge') {
            const fTk = inst.tokens.get(st.fromId);
            const dTk = inst.tokens.get(st.defId);
            st.startV = fTk ? new THREE.Vector3(fTk.group.position.x, 1.3, fTk.group.position.z) : ballGroup.position.clone();
            st.endV = dTk ? new THREE.Vector3(dTk.targetX, 1.3, dTk.targetZ) : ballGroup.position.clone();
            if (dTk) dTk.jumpVel = 3.2;
          } else if (st.kind === 'rim_rebound') {
            const rTk = inst.tokens.get(st.rebId);
            if (rTk) rTk.jumpVel = 5.4;
            if (st.attackLeft) inst.hoopShakeL = 0.4;
            else inst.hoopShakeR = 0.4;
          }
        }

        ch.t = Math.min(1, ch.t + dt / Math.max(0.10, st.dur));
        const u = ch.t;

        if (st.kind === 'dribble') {
          const tk = inst.tokens.get(st.actorId);
          const px = tk ? tk.group.position.x : 0;
          const pz = tk ? tk.group.position.z : 0;
          const bounce = Math.abs(Math.sin(tSec * 14.5));
          const by = 0.28 + bounce * 1.12;
          ballGroup.position.set(px + (tk?.isBlue ? 0.48 : -0.48), by, pz + 0.25);
          ballGroup.rotation.x += dt * 7;
          if (bounce < 0.14 && inst.impactAnim.t > 0.65) {
            inst.impactAnim = { t: 0, pos: new THREE.Vector3(ballGroup.position.x, 0.04, ballGroup.position.z), color: 0xffffff };
          }
        } else if (st.kind === 'pass') {
          const bx = THREE.MathUtils.lerp(st.startV.x, st.endV.x, u);
          const bz = THREE.MathUtils.lerp(st.startV.z, st.endV.z, u);
          const by = THREE.MathUtils.lerp(st.startV.y, st.endV.y, u) + Math.sin(u * Math.PI) * 0.72;
          ballGroup.position.set(bx, by, bz);
          ballGroup.rotation.x += dt * 11;
          pushBallTrail(bx, by, bz, 0xfbbf24, 0.45);
          trailActive = true;
        } else if (st.kind === 'dunk_flight') {
          const tk = inst.tokens.get(st.actorId);
          const bx = tk ? tk.group.position.x + Math.sign(st.hoop.x) * 0.35 : THREE.MathUtils.lerp(st.startV.x, st.hoop.x, u);
          const bz = tk ? tk.group.position.z : THREE.MathUtils.lerp(st.startV.z, st.hoop.z, u);
          const by = Math.min(3.7, 1.7 + Math.sin(u * Math.PI) * 2.1);
          ballGroup.position.set(bx, by, bz);
          ballGroup.rotation.z += dt * 9;
          pushBallTrail(bx, by, bz, st.color, 0.75);
          trailActive = true;
          if (u >= 1) {
            if (st.attackLeft) { inst.hoopShakeL = 1.25; inst.netSwishL = 1.0; }
            else { inst.hoopShakeR = 1.25; inst.netSwishR = 1.0; }
            inst.camShake = 0.56;
            inst.swishAnim = { t: 0, pos: new THREE.Vector3(st.hoop.x, 0.08, 0), color: st.color };
            emit3DSparks(st.hoop, [0xf97316, 0xfbbf24, 0xffffff], 76, 9.8, 5.2);
            triggerScreenBurst(st.isGreen ? 'green' : 'dunk');
          }
        } else if (st.kind === 'shot_make' || st.kind === 'shot_miss') {
          const bx = THREE.MathUtils.lerp(st.startV.x, st.hoop.x, u);
          const bz = THREE.MathUtils.lerp(st.startV.z, st.hoop.z, u);
          const by = (1 - u) * (1 - u) * st.startV.y + 2 * (1 - u) * u * st.peakY + u * u * st.hoop.y;
          ballGroup.position.set(bx, Math.max(0.32, by), bz);
          ballGroup.rotation.z -= dt * (st.attackLeft ? -14 : 14);
          ballGroup.rotation.x += dt * 4;
          pushBallTrail(bx, by, bz, st.color || 0x94a3b8, st.kind === 'shot_make' ? 0.78 : 0.35);
          trailActive = true;
          if (u >= 1 && st.kind === 'shot_make') {
            if (st.attackLeft) { inst.hoopShakeL = 0.45; inst.netSwishL = 1.0; }
            else { inst.hoopShakeR = 0.45; inst.netSwishR = 1.0; }
            inst.swishAnim = { t: 0, pos: new THREE.Vector3(st.hoop.x, 0.08, 0), color: st.color };
            emit3DSparks(
              st.hoop,
              st.isGreen ? [0x10b981, 0x34d399, 0xfef08a] : st.isThree ? [0x0ea5e9, 0x38bdf8, 0xffffff] : [0xf59e0b, 0xfde047, 0xffffff],
              st.isGreen || st.isThree ? 72 : 42,
              st.isThree ? 9.2 : 6.4,
              4.8
            );
            if (st.isGreen || st.isClutch) {
              inst.camShake = 0.34;
              inst.zoomBoost = 0.85;
              triggerScreenBurst(st.isGreen ? 'green' : 'three');
            }
          }
        } else if (st.kind === 'swish_drop') {
          const dropY = u < 0.55
            ? THREE.MathUtils.lerp(st.hoop.y, 0.30, (u / 0.55) * (u / 0.55))
            : 0.30 + Math.sin(((u - 0.55) / 0.45) * Math.PI) * 0.95;
          ballGroup.position.set(st.hoop.x - Math.sign(st.hoop.x) * (u * 0.55), dropY, 0);
          ballGroup.rotation.x += dt * 5;
        } else if (st.kind === 'block_apex') {
          const bx = THREE.MathUtils.lerp(st.startV.x, st.meet.x, u);
          const bz = THREE.MathUtils.lerp(st.startV.z, st.meet.z, u);
          const by = THREE.MathUtils.lerp(st.startV.y, st.meet.y, u);
          ballGroup.position.set(bx, by, bz);
          if (u >= 1) {
            inst.camShake = 0.45;
            inst.swishAnim = { t: 0, pos: new THREE.Vector3(st.meet.x, 0.08, st.meet.z), color: 0xef4444 };
            emit3DSparks(st.meet, [0xef4444, 0xfca5a5, 0xffffff], 60, 9.2, 4.2);
            triggerScreenBurst('block');
          }
        } else if (st.kind === 'ricochet' || st.kind === 'rim_rebound') {
          const bx = THREE.MathUtils.lerp(st.start.x, st.end.x, u);
          const bz = THREE.MathUtils.lerp(st.start.z, st.end.z, u);
          const by = (1 - u) * (1 - u) * st.start.y + 2 * (1 - u) * u * st.peakY + u * u * st.end.y;
          ballGroup.position.set(bx, Math.max(0.30, by), bz);
          ballGroup.rotation.x += dt * 13;
          ballGroup.rotation.z += dt * 10;
          if (st.kind === 'ricochet') {
            pushBallTrail(bx, by, bz, st.color, 0.65);
            trailActive = true;
          }
        } else if (st.kind === 'steal_lunge') {
          const bx = THREE.MathUtils.lerp(st.startV.x, st.endV.x, u);
          const bz = THREE.MathUtils.lerp(st.startV.z, st.endV.z, u);
          ballGroup.position.set(bx, 1.35 + Math.sin(u * Math.PI) * 0.4, bz);
          if (u >= 1) {
            inst.swishAnim = { t: 0, pos: new THREE.Vector3(st.endV.x, 0.08, st.endV.z), color: 0xf59e0b };
            emit3DSparks(st.endV, [0xf59e0b, 0xfef08a, 0x38bdf8], 42, 7.0, 3.2);
          }
        }

        if (ch.t >= 1) {
          ch.idx += 1;
          ch.t = 0;
          ch.started = false;
        }
      } else if (!inst.trophyGroup.visible) {
        const tk = inst.carrierId ? inst.tokens.get(inst.carrierId) : null;
        if (tk) {
          const bounce = Math.abs(Math.sin(tSec * 9.0));
          ballGroup.position.set(tk.group.position.x + (tk.isBlue ? 0.45 : -0.45), 0.28 + bounce * 0.95, tk.group.position.z + 0.22);
          ballGroup.rotation.x += dt * 4.5;
        }
      }
    }

    // Grounded shadow follows basketball dynamically!
    ballShadow.position.set(ballGroup.position.x, 0.025, ballGroup.position.z);
    const bShadowScale = Math.max(0.32, 1.0 - (ballGroup.position.y - 0.3) * 0.14);
    ballShadow.scale.setScalar(bShadowScale);
    ballShadow.material.opacity = Math.max(0.14, 0.62 - (ballGroup.position.y - 0.3) * 0.09);

    if (!trailActive) {
      for (let i = 0; i < TRAIL_ORBS; i++) {
        trailOrbs[i].material.opacity = Math.max(0, trailOrbs[i].material.opacity - dt * 3.4);
      }
    }

    // 3. Fade CourtOptix 3D Shot-Tracker Ribbon, Pass Vector & Floor Impact Rings
    if (inst.shotArcAlpha > 0) {
      inst.shotArcAlpha = Math.max(0, inst.shotArcAlpha - dt * 0.65);
      arcRibbonMat.opacity = inst.shotArcAlpha * 0.68;
      if (inst.shotArcAlpha <= 0 && activeShotTube) {
        scene.remove(activeShotTube);
        activeShotTube.geometry.dispose();
        activeShotTube = null;
      }
    }
    if (inst.passAlpha > 0) {
      inst.passAlpha = Math.max(0, inst.passAlpha - dt * 1.8);
      passLineMat.opacity = inst.passAlpha;
    }

    if (inst.impactAnim.t < 1) {
      inst.impactAnim.t = Math.min(1, inst.impactAnim.t + dt * 3.4);
      impactRing.position.copy(inst.impactAnim.pos);
      impactRing.scale.setScalar(0.5 + inst.impactAnim.t * 1.8);
      impactRingMat.opacity = (1 - inst.impactAnim.t) * 0.42;
    } else {
      impactRingMat.opacity = 0;
    }

    if (inst.swishAnim.t < 1) {
      inst.swishAnim.t = Math.min(1, inst.swishAnim.t + dt * 1.75);
      swishRing.position.copy(inst.swishAnim.pos);
      swishRing.scale.setScalar(0.55 + inst.swishAnim.t * 2.2);
      swishRing.rotation.z = inst.swishAnim.t * 2.2;
      swishRingMat.color.setHex(inst.swishAnim.color);
      swishRingMat.opacity = Math.max(0, (1 - inst.swishAnim.t) * 0.85);
    } else {
      swishRingMat.opacity = 0;
    }

    // 4. Authentic 3D Hoop Spring Recoil & Braided Net Swish Whip Physics!
    if (inst.hoopShakeL > 0 && leftHoopObj) {
      inst.hoopShakeL = Math.max(0, inst.hoopShakeL - dt * 2.4);
      leftHoopObj.rotation.z = Math.sin(now * 0.055) * 0.048 * inst.hoopShakeL;
    }
    if (inst.hoopShakeR > 0 && rightHoopObj) {
      inst.hoopShakeR = Math.max(0, inst.hoopShakeR - dt * 2.4);
      rightHoopObj.rotation.z = Math.sin(now * 0.055) * 0.048 * inst.hoopShakeR;
    }
    if (inst.netSwishL > 0 && leftNetObj) {
      inst.netSwishL = Math.max(0, inst.netSwishL - dt * 2.2);
      const w = Math.sin(now * 0.048) * 0.24 * inst.netSwishL;
      leftNetObj.scale.set(1 + w, 1 - w * 0.65, 1 + w);
    } else if (leftNetObj) {
      leftNetObj.scale.set(1, 1, 1);
    }
    if (inst.netSwishR > 0 && rightNetObj) {
      inst.netSwishR = Math.max(0, inst.netSwishR - dt * 2.2);
      const w = Math.sin(now * 0.048) * 0.24 * inst.netSwishR;
      rightNetObj.scale.set(1 + w, 1 - w * 0.65, 1 + w);
    } else if (rightNetObj) {
      rightNetObj.scale.set(1, 1, 1);
    }

    // 5. Advance 3D GPU Spark Fountain Physics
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
        sparkVel[i].y -= 15.0 * dt;
        sparkPos[i * 3] += sparkVel[i].x * dt;
        sparkPos[i * 3 + 1] = Math.max(0.05, sparkPos[i * 3 + 1] + sparkVel[i].y * dt);
        sparkPos[i * 3 + 2] += sparkVel[i].z * dt;
      }
      sparksDirty = true;
    }
    if (sparksDirty) sparkGeo.attributes.position.needsUpdate = true;

    if (jumbotronObj) jumbotronObj.rotation.y = Math.sin(tSec * 0.22) * 0.10;
    if (inst.trophyGroup.visible) {
      inst.trophyGroup.rotation.y += dt * 0.85;
      inst.fireworkCd -= dt;
      if (inst.fireworkCd <= 0) {
        inst.fireworkCd = 0.85;
        emit3DSparks(
          new THREE.Vector3((Math.random() - 0.5) * 4.5, 3.8 + Math.random() * 2.2, (Math.random() - 0.5) * 4.5),
          [0xfde047, 0xf59e0b, 0x3b82f6, 0xef4444, 0xffffff],
          48,
          7.2,
          4.5
        );
      }
    }
    flashMat.opacity = 0.22 + 0.14 * Math.sin(tSec * 3.8) + (inst.camShake > 0.05 ? 0.28 : 0);

    // 6. Smooth Dynamic TV Broadcast Camera Director
    const ballFocusX = THREE.MathUtils.clamp(ballGroup.position.x * 0.36, -5.6, 5.6);
    if (inst.trophyGroup.visible) {
      desiredCamPos.set(Math.sin(tSec * 0.52) * 8.0, 4.6, Math.cos(tSec * 0.52) * 8.0);
      desiredLook.set(0, 2.0, 0);
    } else if (inst.camMode === 'courtside') {
      const sideSign = ballGroup.position.x >= 0 ? 1 : -1;
      desiredCamPos.set(sideSign * 17.5, 4.8 + inst.orbitPitch * 5, 5.8 + inst.orbitYaw * 7);
      desiredLook.set(sideSign * 7.8, 2.2, 0);
    } else if (inst.camMode === 'tactical') {
      desiredCamPos.set(ballFocusX * 0.25 + inst.orbitYaw * 6, 24.0, 5.4 + inst.orbitPitch * 6);
      desiredLook.set(ballFocusX * 0.2, 0.5, 0);
    } else {
      const rad = 18.0 - inst.zoomBoost * 3.8;
      desiredCamPos.set(
        ballFocusX + Math.sin(inst.orbitYaw) * rad * 0.60,
        12.2 - inst.zoomBoost * 2.4 + inst.orbitPitch * 7,
        Math.cos(inst.orbitYaw) * rad
      );
      desiredLook.set(ballFocusX * 0.90, 1.45 + inst.zoomBoost * 0.85, 0);
    }
    inst.zoomBoost = Math.max(0, inst.zoomBoost - dt * 1.15);

    const camDamp = 1 - Math.exp(-4.4 * dt);
    camera.position.lerp(desiredCamPos, camDamp);
    curLook.lerp(desiredLook, camDamp);

    if (inst.camShake > 0.005) {
      inst.camShake = Math.max(0, inst.camShake - dt * 2.0);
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

export function attachArena3DLiveSim(mountEl, liveCtrl, opts = {}) {
  const inst = activeInstances.get(mountEl);
  if (!inst || inst.disposed) return false;
  inst.attachLiveCtrl(liveCtrl, opts);
  return true;
}

export function notifyArena3DLiveCommit(mountEl, g, opts = {}) {
  const inst = activeInstances.get(mountEl);
  if (!inst || inst.disposed) return false;
  inst.notifyLiveCommit(g, opts);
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
