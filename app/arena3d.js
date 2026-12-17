/* NBA PSI v6.0 — Real-Time 3D WebGL NBA Stadium Engine
 *
 * Powered by self-hosted Three.js r169 (zero CDN, strict CSP `script-src 'self'`),
 * authentic Blender 5.2 sculpted GLB 3D models (`pro_basketball.glb`, `nba_hoop.glb`, `larry_trophy.glb`),
 * and varnished maple hardwood court texture (`hardwood_maple.webp`).
 *
 * Features:
 *  - Regulation-proportioned 3D court (28.6m x 15.2m) with glossy maple planks, Blue/Red keys, 3PT arcs & center crest
 *  - Dual Blender 5.2 3D hoops (stanchions, transparent glass backboards, breakaway rims, braided nets with swish impulse)
 *  - Blender 5.2 3D pebbled basketball flying along true 3D gravity arcs with spin + glowing shot-type comet trails
 *  - 10 live 3D athletic player tokens (team cylinder, floor stamina arc, floating portrait/slot tag, jump & hot-hand aura)
 *  - 3 Live Camera Modes (2K Broadcast / Courtside Baseline / Overhead Tactical) + smooth pointer-drag orbit
 *  - Gleaming Blender 5.2 Gold Championship Trophy rising at center court upon Best-of-7 series clinch!
 *  - Automatic WebGL capability check + clean GPU disposal (`disposeArena3D`)
 */

import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { SLOTS_5V5 } from './sim5v5.js';
import { L, isZh, playerShortName } from './i18n.js';

const COURT_LEN = 28.6;
const COURT_WID = 15.2;
const HOOP_X = 12.6;
const HOOP_Y = 3.05;

const activeInstances = new WeakMap();
let cachedModelsPromise = null;
let cachedWoodImg = null;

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
  ]).then(([ball, hoop, trophy]) => ({ ball, hoop, trophy }));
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

/**
 * Paint a crisp 2048x1024 hardwood + regulation NBA court markings texture on an offscreen canvas!
 */
function buildCourtCanvasTexture(woodImg) {
  const W = 2048;
  const H = 1088;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // 1. Base maple hardwood planks (tiled seamlessly from our bespoke Nano Banana texture!)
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
    g.addColorStop(0, '#D9A66A');
    g.addColorStop(0.5, '#E7BB80');
    g.addColorStop(1, '#CE9858');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Subtle varnished court center glow
  const sheen = ctx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, W * 0.52);
  sheen.addColorStop(0, 'rgba(255,248,230,0.16)');
  sheen.addColorStop(1, 'rgba(24,14,4,0.14)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  const padX = 86;
  const padY = 64;
  const cw = W - padX * 2;
  const ch = H - padY * 2;
  const midX = W / 2;
  const midY = H / 2;

  // 2. Dark navy outer arena apron
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = padY * 2;
  ctx.strokeRect(0, 0, W, H);

  // 3. Painted Keys (Home Blue Left / Away Red Right)
  const keyW = cw * 0.198;
  const keyH = ch * 0.325;
  ctx.fillStyle = 'rgba(29, 66, 138, 0.86)';
  ctx.fillRect(padX, midY - keyH / 2, keyW, keyH);
  ctx.fillStyle = 'rgba(200, 16, 46, 0.86)';
  ctx.fillRect(W - padX - keyW, midY - keyH / 2, keyW, keyH);

  // 4. Crisp White Court Markings
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineWidth = 7;
  ctx.strokeRect(padX, padY, cw, ch);
  ctx.strokeRect(padX, midY - keyH / 2, keyW, keyH);
  ctx.strokeRect(W - padX - keyW, midY - keyH / 2, keyW, keyH);

  // Center line & circle
  ctx.beginPath();
  ctx.moveTo(midX, padY);
  ctx.lineTo(midX, H - padY);
  ctx.stroke();

  // Center NBA PSI Crest medallion
  ctx.save();
  ctx.beginPath();
  ctx.arc(midX, midY, 132, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.fill();
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(midX, midY, 108, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#F59E0B';
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 56px "Barlow Condensed", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NBA PSI', midX, midY - 18);
  ctx.fillStyle = '#FBBF24';
  ctx.font = '800 28px monospace';
  ctx.fillText('3D ARENA', midX, midY + 34);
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
 * Create a sharp floating billboard nametag + slot badge texture for each 3D player token.
 */
function makePlayerTagTexture(slotLbl, shortName, isBlue, isHot) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 96);

  // Dark broadcast pill with team-colored left badge
  ctx.fillStyle = 'rgba(10, 16, 30, 0.88)';
  ctx.beginPath();
  ctx.roundRect(10, 18, 236, 62, 16);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = isHot ? '#F97316' : (isBlue ? '#60A5FA' : '#F87171');
  ctx.stroke();

  // Slot badge
  ctx.fillStyle = isBlue ? '#1D428A' : '#C8102E';
  ctx.beginPath();
  ctx.roundRect(18, 26, 60, 46, 10);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 24px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(slotLbl, 48, 50);

  // Player short name
  const nm = (shortName || '').length > 11 ? shortName.slice(0, 10) + '…' : (shortName || '');
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '800 25px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(isHot ? `🔥${nm}` : nm, 88, 50);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ===================================================
   3D TACTICAL COORDINATES (MAP 2D HALF-COURT -> 3D XZ)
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
  if (ev?.type === 'dunk' || z === 'rim') return { x: sgn * (11.3 + jx * 0.3), z: jz * 1.1 };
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
   HTML SHELL FOR 3D ARENA STAGE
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
  const ticker = ev ? (zh ? ev.textZh : ev.textEn) : L('3D Arena ready — tip off!', '3D 球馆就绪，准备跳球！');
  const runSide = g.runSide;
  const runPts = g.runPts || 0;
  const runShift = runSide === 'A' ? Math.min(48, runPts * 3.8) : runSide === 'B' ? -Math.min(48, runPts * 3.8) : 0;
  const heatLeftPct = (50 - Math.max(0, runShift)).toFixed(1);

  return `
    <div class="arena3d-stage" id="simcast-court-mount" data-arena-mode="3d" data-cam-mode="${esc(camMode)}">
      <div class="arena3d-viewport" id="arena3d-viewport">
        <canvas class="arena3d-canvas" id="arena3d-canvas" aria-label="${esc(L('Interactive 3D NBA Basketball Arena', '交互式 3D NBA 实景球馆'))}"></canvas>

        <!-- Top-Left Camera & View Controls -->
        <div class="arena3d-hud-tl">
          <span class="arena3d-badge-3d">● 3D ARENA</span>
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

        <!-- Shot Meter Overlay Mount (Populated dynamically on Clutch / Manual Shot!) -->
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
   3D WEBGL SCENE LIFECYCLE & 60FPS ANIMATION LOOP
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
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070c17);
  scene.fog = new THREE.FogExp2(0x070c17, 0.0155);

  const initW = Math.max(320, viewport.clientWidth || 720);
  const initH = Math.max(220, viewport.clientHeight || 340);
  renderer.setSize(initW, initH, false);

  const camera = new THREE.PerspectiveCamera(44, initW / initH, 0.2, 120);
  camera.position.set(0, 14.2, 18.2);
  camera.lookAt(0, 1.0, 0);

  // Arena Broadcast Lighting (Warm overhead spots + cool arena fill + rim backlight)
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.65);
  keyLight.position.set(6, 22, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -18;
  keyLight.shadow.camera.right = 18;
  keyLight.shadow.camera.top = 12;
  keyLight.shadow.camera.bottom = -12;
  scene.add(keyLight);

  const blueSpot = new THREE.PointLight(0x3b82f6, 18, 30, 1.6);
  blueSpot.position.set(-12, 8, 0);
  scene.add(blueSpot);

  const redSpot = new THREE.PointLight(0xef4444, 18, 30, 1.6);
  redSpot.position.set(12, 8, 0);
  scene.add(redSpot);

  // 1. 3D Hardwood Court Plane
  const courtGeo = new THREE.PlaneGeometry(COURT_LEN + 2.4, COURT_WID + 2.2);
  const courtMat = new THREE.MeshStandardMaterial({
    map: buildCourtCanvasTexture(cachedWoodImg),
    roughness: 0.26,
    metalness: 0.06,
  });
  const courtMesh = new THREE.Mesh(courtGeo, courtMat);
  courtMesh.rotation.x = -Math.PI / 2;
  courtMesh.receiveShadow = true;
  scene.add(courtMesh);

  // Upgrade court wood texture asynchronously if not already loaded
  if (!cachedWoodImg) {
    loadHardwoodImage().then((img) => {
      if (!img || inst.disposed) return;
      const oldMap = courtMat.map;
      courtMat.map = buildCourtCanvasTexture(img);
      courtMat.needsUpdate = true;
      oldMap?.dispose();
    });
  }

  // 2. Atmospheric Dark Stadium Stands Bowl + Glowing LED Courtside Ribbon
  const standMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.1 });
  const rimLedMat = new THREE.MeshStandardMaterial({ color: 0x1d428a, emissive: 0x1d428a, emissiveIntensity: 0.65, roughness: 0.3 });
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(36, 4.6, 1.2), standMat);
  backWall.position.set(0, 2.2, -10.8);
  scene.add(backWall);
  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(31, 0.45, 0.25), rimLedMat);
  ledStrip.position.set(0, 0.55, -8.8);
  scene.add(ledStrip);
  for (let tier = 0; tier < 3; tier++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(36, 0.7, 1.8), standMat);
    step.position.set(0, 1.1 + tier * 1.15, -9.8 - tier * 1.5);
    scene.add(step);
  }
  // Twinkling arena camera flashbulbs in the stands!
  const flashGeo = new THREE.BufferGeometry();
  const flashCount = 85;
  const flashPos = new Float32Array(flashCount * 3);
  for (let i = 0; i < flashCount; i++) {
    flashPos[i * 3] = (Math.random() - 0.5) * 34;
    flashPos[i * 3 + 1] = 1.4 + Math.random() * 4.5;
    flashPos[i * 3 + 2] = -9.4 - Math.random() * 4.2;
  }
  flashGeo.setAttribute('position', new THREE.BufferAttribute(flashPos, 3));
  const flashMat = new THREE.PointsMaterial({ color: 0xfef08a, size: 0.24, transparent: true, opacity: 0.35 });
  const flashPoints = new THREE.Points(flashGeo, flashMat);
  scene.add(flashPoints);

  // 3. Fallback procedural Basketball + Hoops (immediately replaced by real Blender 5.2 GLBs within ~40ms!)
  const ballGroup = new THREE.Group();
  const fallbackBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 20, 16),
    new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45, metalness: 0.05 })
  );
  fallbackBall.castShadow = true;
  ballGroup.add(fallbackBall);
  ballGroup.position.set(0, 1.8, 0);
  scene.add(ballGroup);

  // Ball glowing aura + 3D comet trail line
  const trailMax = 22;
  const trailPositions = new Float32Array(trailMax * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  const trailMat = new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.75 });
  const trailLine = new THREE.Line(trailGeo, trailMat);
  scene.add(trailLine);

  // Expanding 3D floor/hoop shockwave ring
  const vfxRingMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0 });
  const vfxRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.72, 32), vfxRingMat);
  vfxRing.rotation.x = -Math.PI / 2;
  vfxRing.position.set(0, 0.08, 0);
  scene.add(vfxRing);

  const hoopsGroup = new THREE.Group();
  scene.add(hoopsGroup);
  const trophyGroup = new THREE.Group();
  trophyGroup.visible = Boolean(showTrophy);
  scene.add(trophyGroup);

  const playersGroup = new THREE.Group();
  scene.add(playersGroup);

  // Load real Blender 5.2 GLB assets asynchronously!
  let leftHoopObj = null;
  let rightHoopObj = null;
  loadBlenderModels().then(({ ball, hoop, trophy }) => {
    if (inst.disposed) return;
    if (ball) {
      ballGroup.remove(fallbackBall);
      const bClone = ball.clone(true);
      bClone.scale.setScalar(0.66); // crisp, highly visible broadcast basketball scale!
      bClone.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      ballGroup.add(bClone);
    }
    if (hoop) {
      leftHoopObj = hoop.clone(true);
      leftHoopObj.position.set(-HOOP_X, 0, 0);
      leftHoopObj.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      hoopsGroup.add(leftHoopObj);

      rightHoopObj = hoop.clone(true);
      rightHoopObj.position.set(HOOP_X, 0, 0);
      rightHoopObj.rotation.y = Math.PI;
      rightHoopObj.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      hoopsGroup.add(rightHoopObj);
    }
    if (trophy) {
      const tClone = trophy.clone(true);
      tClone.scale.setScalar(2.05);
      tClone.position.set(0, 0.05, 0);
      tClone.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material.metalness = Math.min(0.78, o.material.metalness ?? 0.7);
          o.material.roughness = Math.max(0.20, o.material.roughness ?? 0.22);
          if (o.material.name && o.material.name.includes('Gold')) {
            o.material.emissive = new THREE.Color(0x523405);
            o.material.emissiveIntensity = 0.45;
          }
        }
      });
      trophyGroup.add(tClone);
      const tLight1 = new THREE.PointLight(0xfde68a, 42, 22, 1.3);
      tLight1.position.set(3.2, 6.0, 3.6);
      trophyGroup.add(tLight1);
      const tLight2 = new THREE.PointLight(0xfffbeb, 32, 20, 1.3);
      tLight2.position.set(-3.2, 5.2, -3.2);
      trophyGroup.add(tLight2);
      // Glowing gold championship floor ring right under the trophy!
      const pedestalRing = new THREE.Mesh(
        new THREE.RingGeometry(1.4, 2.2, 48),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
      );
      pedestalRing.rotation.x = -Math.PI / 2;
      pedestalRing.position.y = 0.05;
      trophyGroup.add(pedestalRing);
    }
  });

  // Instance state & player token map
  const inst = {
    disposed: false,
    renderer,
    scene,
    camera,
    stage,
    viewport,
    camMode,
    orbitYaw: 0,
    orbitPitch: 0,
    camShake: 0,
    zoomBoost: 0,
    zoomTarget: new THREE.Vector3(0, 1.2, 0),
    tokens: new Map(),
    ballAnim: {
      start: new THREE.Vector3(0, 1.6, 0),
      end: new THREE.Vector3(0, 1.6, 0),
      peakY: 3.2,
      t: 1,
      dur: 0.65,
      color: 0xfbbf24,
      spin: 8,
    },
    vfxAnim: { t: 1, pos: new THREE.Vector3(0, 0.1, 0), color: 0x38bdf8 },
    hoopShakeL: 0,
    hoopShakeR: 0,
    trophyGroup,
    rafId: null,
    lastTs: performance.now(),
    calloutTimer: null,
  };

  // Pointer Orbit Drag on the 3D Viewport!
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
    inst.orbitYaw = Math.max(-0.75, Math.min(0.75, inst.orbitYaw - dx * 0.0045));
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
    const h = Math.max(210, viewport.clientHeight || 340);
    renderer.setSize(w, h, false);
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

  function ensurePlayerTokens(frame) {
    const all = [...frame.onA, ...frame.onB];
    const activeIds = new Set(all.map((p) => p.id));
    for (const [id, tk] of inst.tokens.entries()) {
      if (!activeIds.has(id)) {
        playersGroup.remove(tk.group);
        tk.tagSprite.material.map?.dispose();
        tk.tagSprite.material.dispose();
        inst.tokens.delete(id);
      }
    }
    for (const p of all) {
      const pt = frame.targets.get(p.id);
      if (!pt) continue;
      const isBlue = pt.side === 'A';
      const isHot = p.hotStreak >= 2;
      const slotLbl = SLOTS_5V5[p.onCourtSlot] || '';
      let tk = inst.tokens.get(p.id);
      if (!tk) {
        const grp = new THREE.Group();
        // Sculpted athletic jersey pillar + metallic shoulder cap
        const bodyMat = new THREE.MeshStandardMaterial({
          color: isBlue ? 0x1d428a : 0xc8102e,
          roughness: 0.34,
          metalness: 0.25,
        });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 1.38, 18), bodyMat);
        body.position.y = 0.72;
        body.castShadow = true;
        grp.add(body);

        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.28, 16, 12),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.15 })
        );
        head.position.y = 1.62;
        head.castShadow = true;
        grp.add(head);

        // Glowing floor ring (stamina / ball-carrier ring!)
        const ringMat = new THREE.MeshBasicMaterial({ color: isBlue ? 0x60a5fa : 0xf87171, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.50, 0.68, 24), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.04;
        grp.add(ring);

        // Floating crisp broadcast nametag sprite
        const tagTex = makePlayerTagTexture(slotLbl, playerShortName(p.player || p.nameEn), isBlue, isHot);
        const tagSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, transparent: true, depthTest: false }));
        tagSprite.scale.set(2.35, 0.88, 1);
        tagSprite.position.set(0, 2.55, 0);
        grp.add(tagSprite);

        grp.position.set(pt.x, 0, pt.z);
        playersGroup.add(grp);
        tk = { group: grp, ring, ringMat, tagSprite, targetX: pt.x, targetZ: pt.z, jumpY: 0, jumpVel: 0, isHot, isBlue, slotLbl };
        inst.tokens.set(p.id, tk);
      } else {
        tk.targetX = pt.x;
        tk.targetZ = pt.z;
        if (tk.isHot !== isHot || tk.slotLbl !== slotLbl) {
          tk.isHot = isHot;
          tk.slotLbl = slotLbl;
          tk.tagSprite.material.map?.dispose();
          tk.tagSprite.material.map = makePlayerTagTexture(slotLbl, playerShortName(p.player || p.nameEn), isBlue, isHot);
          tk.tagSprite.material.needsUpdate = true;
        }
      }
      const isActor = frame.ev?.shooterId === p.id;
      tk.ringMat.color.setHex(isActor ? 0xfbbf24 : isHot ? 0xf97316 : (isBlue ? 0x60a5fa : 0xf87171));
      tk.ring.scale.setScalar(isActor ? 1.28 : 1.0);
    }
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

    // Trigger jump physics on shooter / blocker / rebounder!
    if (sh && inst.tokens.has(ev.shooterId)) {
      inst.tokens.get(ev.shooterId).jumpVel = ev.type === 'dunk' ? 6.8 : 4.2;
    }
    if (def && ev?.type === 'block' && inst.tokens.has(ev.defenderId)) {
      inst.tokens.get(ev.defenderId).jumpVel = 6.2;
    }
    if (reb && ['miss', 'oreb'].includes(ev?.type) && inst.tokens.has(ev.rebounderId)) {
      inst.tokens.get(ev.rebounderId).jumpVel = 4.6;
    }

    // Configure 3D parabolic basketball trajectory & VFX!
    const startV = sh ? new THREE.Vector3(sh.x, 2.0, sh.z) : new THREE.Vector3(0, 1.8, 0);
    const hoopV = frame.hoopPos.clone();

    if (ev && ['made_3', 'made_2', 'dunk', 'and1', 'ft'].includes(ev.type)) {
      inst.ballAnim = {
        start: startV,
        end: hoopV,
        peakY: ev.type === 'made_3' ? 5.9 : ev.type === 'dunk' ? 3.85 : 4.6,
        t: 0,
        dur: ev.type === 'dunk' ? 0.42 : 0.62,
        color: ev.isGreen ? 0x10b981 : ev.type === 'made_3' ? 0x38bdf8 : ev.type === 'dunk' ? 0xf97316 : 0xfbbf24,
        spin: ev.type === 'made_3' ? 14 : 9,
      };
      inst.vfxAnim = { t: 0, pos: new THREE.Vector3(hoopV.x, 0.1, hoopV.z), color: inst.ballAnim.color };
      if (frame.attackLeft) inst.hoopShakeL = ev.type === 'dunk' ? 1.0 : 0.45;
      else inst.hoopShakeR = ev.type === 'dunk' ? 1.0 : 0.45;
      if (ev.type === 'dunk' || ev.isGreen || (ev.type === 'made_3' && ev.isClutch)) {
        inst.camShake = ev.type === 'dunk' ? 0.52 : 0.34;
        inst.zoomBoost = 1.0;
        inst.zoomTarget.copy(hoopV);
      }
    } else if (ev?.type === 'block') {
      const blkV = def ? new THREE.Vector3(def.x, 2.6, def.z) : hoopV;
      inst.ballAnim = { start: startV, end: blkV, peakY: 3.4, t: 0, dur: 0.36, color: 0xef4444, spin: 16 };
      inst.vfxAnim = { t: 0, pos: new THREE.Vector3(blkV.x, 0.1, blkV.z), color: 0xef4444 };
      inst.camShake = 0.45;
    } else if (ev && ['miss', 'oreb'].includes(ev.type)) {
      const endV = reb ? new THREE.Vector3(reb.x, 1.8, reb.z) : hoopV;
      inst.ballAnim = { start: startV, end: endV, peakY: 4.8, t: 0, dur: 0.68, color: 0x94a3b8, spin: 7 };
      inst.vfxAnim = { t: 0, pos: new THREE.Vector3(hoopV.x, 0.1, hoopV.z), color: 0x94a3b8 };
    } else if (ev?.type === 'steal' && def) {
      const stlV = new THREE.Vector3(def.x, 1.6, def.z);
      inst.ballAnim = { start: startV, end: stlV, peakY: 2.2, t: 0, dur: 0.32, color: 0xfbbf24, spin: 12 };
      inst.vfxAnim = { t: 0, pos: new THREE.Vector3(stlV.x, 0.1, stlV.z), color: 0xfbbf24 };
    }

    // Update HTML Callout Banner & Footer Ribbon
    const callout = calloutForEvent(ev);
    const cw = stage.querySelector('#arena3d-callout-wrap');
    if (cw) {
      if (callout) {
        cw.hidden = false;
        cw.innerHTML = `<div class="arena3d-callout kind-${esc(callout.kind)}">${esc(callout.text)}</div>`;
        clearTimeout(inst.calloutTimer);
        inst.calloutTimer = setTimeout(() => { if (!inst.disposed && cw) cw.hidden = true; }, 1600);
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

  // Smooth 60fps Three.js Render Loop!
  const desiredCamPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const curLook = new THREE.Vector3(0, 1.0, 0);

  const tick = (now) => {
    if (inst.disposed) return;
    inst.rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.005, (now - inst.lastTs) / 1000));
    inst.lastTs = now;

    // 1. Glide all 10 3D players smoothly + apply vertical jump gravity!
    const damp = 1 - Math.exp(-8.5 * dt);
    for (const tk of inst.tokens.values()) {
      tk.group.position.x += (tk.targetX - tk.group.position.x) * damp;
      tk.group.position.z += (tk.targetZ - tk.group.position.z) * damp;
      if (tk.jumpY > 0 || tk.jumpVel > 0) {
        tk.jumpY += tk.jumpVel * dt;
        tk.jumpVel -= 18.5 * dt;
        if (tk.jumpY <= 0) { tk.jumpY = 0; tk.jumpVel = 0; }
      }
      tk.group.position.y = tk.jumpY;
      if (tk.isHot) {
        tk.ring.rotation.z += dt * 3.5;
      }
    }

    // 2. Animate 3D Blender Basketball along parabolic gravity arc + spinning rotation + glowing comet trail!
    const ba = inst.ballAnim;
    if (ba.t < 1) {
      ba.t = Math.min(1, ba.t + dt / Math.max(0.15, ba.dur));
      const u = ba.t;
      const bx = THREE.MathUtils.lerp(ba.start.x, ba.end.x, u);
      const bz = THREE.MathUtils.lerp(ba.start.z, ba.end.z, u);
      // Quadratic Bezier vertical parabola peaking at ba.peakY!
      const by = (1 - u) * (1 - u) * ba.start.y + 2 * (1 - u) * u * ba.peakY + u * u * ba.end.y;
      ballGroup.position.set(bx, Math.max(0.35, by), bz);
      ballGroup.rotation.x += dt * ba.spin;
      ballGroup.rotation.z += dt * (ba.spin * 0.6);

      // Update comet ribbon trail points
      trailMat.color.setHex(ba.color);
      trailMat.opacity = Math.max(0.1, (1 - u * 0.65) * 0.85);
      const posAttr = trailGeo.attributes.position;
      for (let i = trailMax - 1; i > 0; i--) {
        posAttr.setXYZ(i, posAttr.getX(i - 1), posAttr.getY(i - 1), posAttr.getZ(i - 1));
      }
      posAttr.setXYZ(0, bx, Math.max(0.35, by), bz);
      posAttr.needsUpdate = true;
    } else {
      trailMat.opacity = Math.max(0, trailMat.opacity - dt * 2.5);
      ballGroup.rotation.y += dt * 1.4;
    }

    // 3. Expanding 3D VFX shockwave ring + Hoop spring recoil
    if (inst.vfxAnim.t < 1) {
      inst.vfxAnim.t = Math.min(1, inst.vfxAnim.t + dt * 1.9);
      const vt = inst.vfxAnim.t;
      vfxRing.position.copy(inst.vfxAnim.pos);
      vfxRing.scale.setScalar(0.8 + vt * 4.2);
      vfxRingMat.color.setHex(inst.vfxAnim.color);
      vfxRingMat.opacity = (1 - vt) * 0.85;
    } else {
      vfxRingMat.opacity = 0;
    }

    if (inst.hoopShakeL > 0 && leftHoopObj) {
      inst.hoopShakeL = Math.max(0, inst.hoopShakeL - dt * 2.6);
      leftHoopObj.rotation.z = Math.sin(now * 0.05) * 0.045 * inst.hoopShakeL;
    }
    if (inst.hoopShakeR > 0 && rightHoopObj) {
      inst.hoopShakeR = Math.max(0, inst.hoopShakeR - dt * 2.6);
      rightHoopObj.rotation.z = Math.sin(now * 0.05) * 0.045 * inst.hoopShakeR;
    }

    // 4. Spin gleaming Blender Championship Trophy if visible!
    if (inst.trophyGroup.visible) {
      inst.trophyGroup.rotation.y += dt * 0.85;
    }
    // Twinkle stadium crowd camera flashes
    flashMat.opacity = 0.22 + 0.16 * Math.sin(now * 0.004) + (inst.camShake > 0.05 ? 0.35 : 0);

    // 5. Dynamic 3D Camera Choreography (2K Broadcast / Courtside Baseline / Tactical Top + Orbit + Micro-Shake)
    const ballFocusX = THREE.MathUtils.clamp(ballGroup.position.x * 0.34, -5.2, 5.2);
    if (inst.trophyGroup.visible) {
      desiredCamPos.set(Math.sin(now * 0.0005) * 7.5, 4.4, Math.cos(now * 0.0005) * 7.5);
      desiredLook.set(0, 1.8, 0);
    } else if (inst.camMode === 'courtside') {
      const sideSign = ballGroup.position.x >= 0 ? 1 : -1;
      desiredCamPos.set(sideSign * 17.8, 4.6 + inst.orbitPitch * 5, 5.8 + inst.orbitYaw * 7);
      desiredLook.set(sideSign * 8.5, 2.2, 0);
    } else if (inst.camMode === 'tactical') {
      desiredCamPos.set(ballFocusX * 0.25 + inst.orbitYaw * 6, 24.5, 5.2 + inst.orbitPitch * 6);
      desiredLook.set(ballFocusX * 0.2, 0, 0);
    } else {
      // Classic NBA 2K Broadcast Camera with smooth ball tracking + dynamic highlight zoom!
      const rad = 18.6 - inst.zoomBoost * 3.8;
      desiredCamPos.set(
        ballFocusX + Math.sin(inst.orbitYaw) * rad * 0.6,
        13.2 - inst.zoomBoost * 2.6 + inst.orbitPitch * 7,
        Math.cos(inst.orbitYaw) * rad
      );
      desiredLook.set(ballFocusX * 0.9, 1.2 + inst.zoomBoost * 0.9, 0);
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
    renderer.render(scene, camera);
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
    inst.renderer.dispose();
  } catch { /* ignore */ }
  activeInstances.delete(mountEl);
}
