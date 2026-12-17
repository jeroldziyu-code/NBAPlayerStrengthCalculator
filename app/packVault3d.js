/* NBA PSI v8.1 — Full-Screen Naked-Eye 3D Pack Rip -> Poker Riffle-Shuffle -> Interactive Fan Pull & Flip
 *
 * Tactile 6-Phase Full-Viewport (100vw x 100vh) Transparent-Alpha Three.js Experience:
 *  1. `flyin`:    Pearl-White & NBA Blue/Red Blender 5.2 3D Pack swoops straight toward the viewer.
 *  2. `ready`:    Interactive swipe-to-tear (or click/Space) progressively peels Blender `PackTopCap`.
 *  3. `riffle`:   18 sleek NBA luxury playing cards burst from the torn pack, split 9-left / 9-right,
 *                 and execute an authentic rapid-fire casino RIFFLE SHUFFLE ("哗啦啦啦啦") with
 *                 synthesized cardstock riffle audio, then sweep smoothly into a wide 3D poker fan!
 *  4. `fan_pick`: Real Three.js Raycaster lets you glide across the 11 fanned 3D cards (hover lifts
 *                 each card smoothly out of the spread while neighbors part!). Click or pull upward
 *                 on ANY card to draw it out ("从里面拔出来一张")!
 *  5. `pull_flip`:Chosen card physically slides out of the fan toward your face (back side visible),
 *                 unselected cards cascade away, then executes a crisp 180-deg 3D FLIP OPEN ("再打开")
 *                 with metallic foil sparks revealing your minimalist White-Pearl Franchise Card!
 *  6. `revealed`: Interactive 3D tilt showcase -> click anywhere or auto-settles into draft candidates.
 */

import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { L } from './i18n.js';
import { playSfx } from './gameAudio.js';
import { isWebGLSupported } from './arena3d.js';

let cachedPackGlbPromise = null;
let cachedPokerBackTex = null;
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
 * Paint a sleek Theory11 x NBA Luxury Minimalist White-Pearl Playing Card Back (512x712).
 */
function getPokerBackTexture() {
  if (cachedPokerBackTex) return cachedPokerBackTex;
  const W = 512;
  const H = 712;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Crisp pure white poker card outer margin
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Subtle pearl-ivory inner court card stock
  const pad = 26;
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.roundRect(pad, pad, W - pad * 2, H - pad * 2, 18);
  ctx.fill();

  // Delicate architectural diagonal micro-grid (guilloche print feel)
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad + 8, pad + 8, W - (pad + 8) * 2, H - (pad + 8) * 2, 14);
  ctx.clip();
  ctx.strokeStyle = 'rgba(29, 66, 138, 0.065)';
  ctx.lineWidth = 1.5;
  for (let i = -H; i < W + H; i += 22) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + H, H);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + H, 0);
    ctx.lineTo(i, H);
    ctx.stroke();
  }
  ctx.restore();

  // Razor-thin NBA Royal Blue & Crimson Red split architectural outer frame
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#1D428A';
  ctx.beginPath();
  ctx.roundRect(pad, pad, W - pad * 2, H - pad * 2, 18);
  ctx.stroke();

  // Minimalist NBA Red right-bottom accent corner rule
  ctx.strokeStyle = '#C8102E';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(W * 0.5, H - pad);
  ctx.lineTo(W - pad - 18, H - pad);
  ctx.arcTo(W - pad, H - pad, W - pad, H - pad - 18, 18);
  ctx.lineTo(W - pad, H * 0.5);
  ctx.stroke();

  // Hairline inner champagne-gold rectangle
  ctx.strokeStyle = 'rgba(197, 155, 56, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pad + 12, pad + 12, W - (pad + 12) * 2, H - (pad + 12) * 2, 12);
  ctx.stroke();

  // Minimalist Center Monogram Seal (White Pearl + NBA Blue/Red Split Ring + PSI)
  const cx = W * 0.5;
  const cy = H * 0.5;

  // Vertical slender NBA Blue / Red symmetry pinstripe behind emblem
  ctx.fillStyle = 'rgba(29, 66, 138, 0.14)';
  ctx.fillRect(cx - 2, pad + 32, 2, H - (pad + 32) * 2);
  ctx.fillStyle = 'rgba(200, 16, 46, 0.14)';
  ctx.fillRect(cx, pad + 32, 2, H - (pad + 32) * 2);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(15, 23, 42, 0.10)';
  ctx.shadowBlur = 16;
  ctx.fill();
  ctx.restore();

  // Split NBA Blue & Crimson circular ring
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 84, Math.PI * 0.5, Math.PI * 1.5);
  ctx.strokeStyle = '#1D428A';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 84, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.strokeStyle = '#C8102E';
  ctx.stroke();

  // Delicate inner gold ring
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 70, 0, Math.PI * 2);
  ctx.strokeStyle = '#C59B38';
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = '900 46px "Barlow Condensed", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NBA', cx, cy - 14);
  ctx.fillStyle = '#1D428A';
  ctx.font = '800 22px monospace';
  ctx.fillText('PSI', cx, cy + 24);

  // Subtle corner playing-card diamond pips (top-left blue, bottom-right red)
  const drawPip = (px, py, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(px, py - 12);
    ctx.lineTo(px + 9, py);
    ctx.lineTo(px, py + 12);
    ctx.lineTo(px - 9, py);
    ctx.closePath();
    ctx.fill();
  };
  drawPip(68, 72, '#1D428A');
  drawPip(W - 68, H - 72, '#C8102E');

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cachedPokerBackTex = tex;
  return tex;
}

/**
 * Paint an ultra-minimalist, Swiss/Panini-Flawless White-Pearl Franchise Reveal Card Face (512x712).
 */
function buildFranchiseCardTexture({ teamCode, teamName, year, tier, teamColor, logoImg }) {
  const W = 512;
  const H = 712;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // 1. Pure Satin Pearl-White Matte Stock
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#FFFFFF');
  bg.addColorStop(1, '#F8FAFC');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 2. Slim Minimalist NBA Tri-Color Top Bar (8px clean stripe)
  ctx.fillStyle = '#1D428A';
  ctx.fillRect(0, 0, W * 0.5, 9);
  ctx.fillStyle = '#C8102E';
  ctx.fillRect(W * 0.5, 0, W * 0.5, 9);

  // 3. Whisper-Thin Architectural Double Hairline Frame (Clean, Zero Clutter!)
  ctx.strokeStyle = teamColor || '#1D428A';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(22, 26, W - 44, H - 48, 16);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(197, 155, 56, 0.58)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(32, 36, W - 64, H - 68, 12);
  ctx.stroke();

  // 4. Clean Top Metadata Row
  ctx.fillStyle = '#64748B';
  ctx.font = '800 17px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(year ? `${year} SEASON` : 'FRANCHISE DRAW', 54, 72);

  if (tier) {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(W - 116, 55, 64, 32, 16);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 17px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`T${tier}`, W - 84, 72);
  }

  // 5. Crisp Centered Franchise Emblem with Generous Whitespace
  const cx = W * 0.5;
  const cy = 304;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 134, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(15, 23, 42, 0.09)';
  ctx.shadowBlur = 24;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#E2E8F0';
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
    ctx.font = '900 92px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(teamCode || 'NBA', cx, cy);
  }

  // Subtle horizontal divider rule
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(96, 470, W - 192, 1.5);

  // 6. Refined Typography Footer
  ctx.fillStyle = '#0F172A';
  ctx.font = '900 84px "Barlow Condensed", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(teamCode || 'NBA', cx, 530);

  ctx.fillStyle = teamColor || '#1D428A';
  ctx.font = '700 28px "Segoe UI", sans-serif';
  ctx.fillText(String(teamName || '').slice(0, 24), cx, 588);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 17px monospace';
  ctx.fillText(year ? `EXACT ${year} ROSTER POOL` : 'ALL-TIME FRANCHISE POOL', cx, 636);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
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
  setTimeout(() => s.overlay?.remove?.(), 200);
}

/**
 * Launch Full-Screen Naked-Eye 3D Pack Rip -> 18-Card Poker Riffle Shuffle -> Interactive 3D Fan Pull & Flip!
 */
export function launchFullscreenPack3D({
  tm = 'LAL',
  year = null,
  teamCode = 'LAL',
  teamName = 'Los Angeles Lakers',
  teamColor = '#1D428A',
  logoUrl = '',
  tier = null,
  onComplete,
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
  overlay.setAttribute('aria-label', L('3D NBA Pack & Poker Card Draw', '3D NBA 开包与扑克洗牌抽卡'));

  overlay.innerHTML = `
    <canvas class="pack3d-fs-canvas" id="pack3d-fs-canvas"></canvas>
    <div class="pack3d-fs-hud" id="pack3d-fs-hud">
      <div class="pack3d-fs-kicker" id="pack3d-fs-kicker">
        <span class="pack3d-fs-dot"></span>
        <span id="pack3d-fs-kicker-txt">${esc(L('NBA MYSTERY PACK · NAKED-EYE 3D', 'NBA 神秘卡包 · 裸眼 3D'))}</span>
      </div>

      <div class="pack3d-swipe-rail" id="pack3d-swipe-rail">
        <div class="pack3d-swipe-track">
          <div class="pack3d-swipe-fill" id="pack3d-swipe-fill"></div>
          <div class="pack3d-swipe-knob" id="pack3d-swipe-knob">✂</div>
          <span class="pack3d-swipe-label">${esc(L('SLIDE RIGHT OR CLICK PACK TO RIP →', '向右滑动撕开封条 · 或直接点击卡包 →'))}</span>
        </div>
      </div>

      <div class="pack3d-fan-prompt" id="pack3d-fan-prompt" hidden>
        <span class="pack3d-fan-prompt-main">${esc(L('HOVER & PULL ANY CARD TO REVEAL', '滑动悬停选牌 · 点击或上拉拔出一张打开'))}</span>
      </div>

      <div class="pack3d-fs-reveal-banner" id="pack3d-fs-reveal-banner" hidden>
        <span class="pack3d-rev-code num" style="color:${esc(teamColor)}">${esc(teamCode)}${year ? ` '${String(year).slice(-2)}` : ''}</span>
        <span class="pack3d-rev-name">${esc(teamName)}</span>
        <span class="pack3d-rev-hint">${esc(L('Click anywhere to draft from this franchise →', '点击任意处进入该队选秀池 →'))}</span>
      </div>

      <button type="button" class="pack3d-fs-skip" id="pack3d-fs-skip">${esc(L('Quick Open (Space)', '快速跳过（空格）'))}</button>
    </div>
  `;

  document.body.appendChild(overlay);
  const canvas = overlay.querySelector('#pack3d-fs-canvas');
  const kickerTxt = overlay.querySelector('#pack3d-fs-kicker-txt');
  const swipeRail = overlay.querySelector('#pack3d-swipe-rail');
  const swipeFill = overlay.querySelector('#pack3d-swipe-fill');
  const swipeKnob = overlay.querySelector('#pack3d-swipe-knob');
  const fanPrompt = overlay.querySelector('#pack3d-fan-prompt');
  const revealBanner = overlay.querySelector('#pack3d-fs-reveal-banner');
  const skipBtn = overlay.querySelector('#pack3d-fs-skip');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    overlay.remove();
    onComplete?.();
    return null;
  }

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = window.innerWidth || 1280;
  const H = window.innerHeight || 800;
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.10;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 100);
  camera.position.set(0, 0.12, 6.4);
  camera.lookAt(0, 0, 0);

  // Bright Editorial Softbox Studio Environment Map (crisp brushed-platinum reflections!)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xf8fafc);
  const sb1 = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  sb1.position.set(0, 6, 4);
  sb1.lookAt(0, 0, 0);
  envScene.add(sb1);
  const sbBlue = new THREE.Mesh(new THREE.PlaneGeometry(8, 12), new THREE.MeshBasicMaterial({ color: 0x93c5fd, side: THREE.DoubleSide }));
  sbBlue.position.set(-7, 1, 2);
  sbBlue.lookAt(0, 0, 0);
  envScene.add(sbBlue);
  const sbRed = new THREE.Mesh(new THREE.PlaneGeometry(8, 12), new THREE.MeshBasicMaterial({ color: 0xfca5a5, side: THREE.DoubleSide }));
  sbRed.position.set(7, -1, 2);
  sbRed.lookAt(0, 0, 0);
  envScene.add(sbRed);
  const envRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  scene.add(new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 1.38));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
  keyLight.position.set(4.5, 6.5, 9.0);
  scene.add(keyLight);
  const rimBlue = new THREE.DirectionalLight(0x60a5fa, 0.85);
  rimBlue.position.set(-6.0, 2.5, 3.5);
  scene.add(rimBlue);
  const rimRed = new THREE.DirectionalLight(0xf87171, 0.80);
  rimRed.position.set(6.0, -2.0, 3.5);
  scene.add(rimRed);

  // 1. Blender 5.2 Pearl-White NBA 3D Booster Pack
  const packRoot = new THREE.Group();
  scene.add(packRoot);
  let packModel = null;
  let packTopCap = null;
  let capRestPos = new THREE.Vector3();

  loadMysteryPackModel().then((glb) => {
    if (!glb || session.disposed) return;
    packModel = glb.clone(true);
    packModel.scale.setScalar(1.06);
    packModel.traverse((o) => {
      if (o.name === 'PackTopCap') {
        packTopCap = o;
        capRestPos.copy(o.position);
      }
      if (o.isMesh && o.material) {
        if (o.material.name?.includes('Silver')) {
          o.material.color = new THREE.Color(0xf1f5f9);
          o.material.metalness = 0.65;
          o.material.roughness = 0.18;
        } else if (o.material.name?.includes('White')) {
          o.material.color = new THREE.Color(0xffffff);
          o.material.metalness = 0.14;
          o.material.roughness = 0.22;
        }
      }
    });
    packRoot.add(packModel);
  });

  // 2. 18 Sculpted 3D Playing Cards for Casino Riffle Shuffle + Interactive 11-Card Fan Spread!
  const DECK_N = 18;
  const FAN_N = 11;
  const cardGeo = new THREE.BoxGeometry(1.42, 1.98, 0.024);
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.35, roughness: 0.26 });
  const backMat = new THREE.MeshStandardMaterial({ map: getPokerBackTexture(), roughness: 0.24, metalness: 0.08 });
  const dummyFrontMat = new THREE.MeshStandardMaterial({ map: getPokerBackTexture(), roughness: 0.24, metalness: 0.08 });
  const revealFrontMat = new THREE.MeshStandardMaterial({
    map: buildFranchiseCardTexture({ teamCode, teamName, year, tier, teamColor, logoImg: null }),
    roughness: 0.20,
    metalness: 0.10,
  });

  if (logoUrl) {
    loadImgSafe(logoUrl).then((img) => {
      if (!img || session.disposed) return;
      const old = revealFrontMat.map;
      revealFrontMat.map = buildFranchiseCardTexture({ teamCode, teamName, year, tier, teamColor, logoImg: img });
      revealFrontMat.needsUpdate = true;
      old?.dispose?.();
    });
  }

  const deckGroup = new THREE.Group();
  scene.add(deckGroup);
  const deckCards = [];
  for (let i = 0; i < DECK_N; i++) {
    // Material slot 4 = +Z (front face, hidden initially because card starts rotated PI), slot 5 = -Z (card back facing camera!)
    const mesh = new THREE.Mesh(cardGeo, [edgeMat, edgeMat, edgeMat, edgeMat, dummyFrontMat, backMat]);
    mesh.visible = false;
    mesh.userData = { cardIdx: i };
    deckGroup.add(mesh);
    deckCards.push({
      idx: i,
      mesh,
      side: i % 2 === 0 ? -1 : 1, // Alternates Left (-1) and Right (+1) for authentic riffle interleave!
      halfIdx: Math.floor(i / 2),
      lift: 0,
      partOffset: 0,
      // Snapshot transforms when transitioning into pull_flip
      snapPos: new THREE.Vector3(),
      snapRot: new THREE.Euler(),
      snapScale: 1,
    });
  }

  // 3. 140 Crisp Metallic Foil Shards (burst on 3D card flip reveal!)
  const SHARD_N = 140;
  const shardGeo = new THREE.PlaneGeometry(0.14, 0.08);
  const shardColors = [0xffffff, 0x1d428a, 0xc8102e, 0xc59b38, hexStringToInt(teamColor)];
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

  const launch3DShards = (originY = 0.25) => {
    for (let i = 0; i < SHARD_N; i++) {
      const s = shards[i];
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 5.8;
      s.mesh.visible = true;
      s.mesh.position.set((Math.random() - 0.5) * 0.9, originY + (Math.random() - 0.5) * 0.4, 1.2);
      s.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      s.vel.set(Math.cos(ang) * spd, Math.abs(Math.sin(ang)) * spd * 0.7 + 1.8, 2.5 + Math.random() * 5.4);
      s.rotVel.set((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11, (Math.random() - 0.5) * 9);
      s.life = 0.9 + Math.random() * 0.5;
      s.mesh.material.opacity = 1;
    }
  };

  // Helper to compute exact fan target transform for card index 0..(FAN_N-1)
  function getFanTransform(idx, isNarrow, lift = 0, partOffset = 0) {
    const t = (idx / (FAN_N - 1)) * 2 - 1; // -1 .. +1
    const maxAng = isNarrow ? 0.44 : 0.64;
    const ang = t * maxAng + partOffset * 0.08;
    const fanRad = isNarrow ? 2.55 : 4.65;
    const baseY = isNarrow ? -2.35 : -4.25;
    const liftDist = lift * (isNarrow ? 0.48 : 0.72);
    const r = fanRad + liftDist;
    return {
      x: Math.sin(ang) * r + partOffset * (isNarrow ? 0.10 : 0.14),
      y: baseY + Math.cos(ang) * r,
      z: (isNarrow ? -2.25 : 0.45) + idx * 0.032 + lift * 0.55,
      rotZ: -ang * 0.92,
      rotY: Math.PI + (lift * 0.04), // Back faces viewer (`PI`), subtly gleams on hover!
      rotX: -0.06 + lift * 0.08,
      scale: (isNarrow ? 0.68 : 0.96) + lift * 0.08,
    };
  }

  // State machine: 'flyin' -> 'ready' -> 'riffle' -> 'fan_pick' -> 'pull_flip' -> 'revealed'
  const session = {
    disposed: false,
    overlay,
    renderer,
    phase: 'flyin',
    phaseT: 0,
    riffleElapsed: 0,
    riffleAudioPlayed: false,
    fanAudioPlayed: false,
    flipAudioPlayed: false,
    tearProgress: 0,
    hoveredIdx: -1,
    pickedIdx: Math.floor(FAN_N / 2),
    mouseX: 0,
    mouseY: 0,
    rafId: null,
    autoCloseTimer: null,
    finishedCallbackFired: false,
  };
  activeSession = session;

  playSfx('swap', { pitch: 1.15, volume: 0.75 });

  const raycaster = new THREE.Raycaster();
  const ndcPtr = new THREE.Vector2();

  const finishAndClose = () => {
    if (session.finishedCallbackFired) return;
    session.finishedCallbackFired = true;
    dismissFullscreenPack3D();
    onComplete?.();
  };

  const enterRiffleShuffle = () => {
    if (session.phase !== 'flyin' && session.phase !== 'ready') return;
    session.phase = 'riffle';
    session.phaseT = 0;
    session.riffleElapsed = 0;
    session.tearProgress = 1;
    if (swipeFill) swipeFill.style.width = '100%';
    if (swipeKnob) swipeKnob.style.left = '100%';
    if (swipeRail) swipeRail.hidden = true;
    if (kickerTxt) kickerTxt.textContent = L('POKER RIFFLE SHUFFLE · DEALING FAN', '扑克牌洗牌中 · 正在展开牌扇');
    if (skipBtn) skipBtn.textContent = L('Quick Draw (Space)', '直接翻牌（空格）');

    playSfx('packRip');
    for (const c of deckCards) {
      c.mesh.visible = true;
      c.mesh.position.set(0, 0.1, 0.4);
      c.mesh.rotation.set(0, Math.PI, 0);
      c.mesh.scale.setScalar(0.5);
    }
  };

  const pullAndFlipCard = (chosenIdx) => {
    if (session.phase === 'pull_flip' || session.phase === 'revealed') return;
    const idx = Math.max(0, Math.min(FAN_N - 1, chosenIdx));
    session.pickedIdx = idx;
    session.phase = 'pull_flip';
    session.phaseT = 0;
    session.flipAudioPlayed = false;

    // Assign the crisp White-Pearl Franchise reveal face to THIS EXACT pulled card!
    const picked = deckCards[idx];
    picked.mesh.material = [edgeMat, edgeMat, edgeMat, edgeMat, revealFrontMat, backMat];

    // Snapshot every card's live transform for silky continuous pull & fan-dismissal!
    for (const c of deckCards) {
      c.snapPos.copy(c.mesh.position);
      c.snapRot.copy(c.mesh.rotation);
      c.snapScale = c.mesh.scale.x;
    }

    if (fanPrompt) fanPrompt.hidden = true;
    if (skipBtn) skipBtn.hidden = true;
    if (kickerTxt) kickerTxt.textContent = L('CARD DRAWN · FLIPPING OPEN', '已抽出盲卡 · 正在翻开');
    playSfx('cardPull');
  };

  const raycastFanCard = (clientX, clientY) => {
    const ww = window.innerWidth || 1280;
    const hh = window.innerHeight || 800;
    ndcPtr.x = (clientX / ww) * 2 - 1;
    ndcPtr.y = -(clientY / hh) * 2 + 1;
    raycaster.setFromCamera(ndcPtr, camera);
    const fanMeshes = deckCards.slice(0, FAN_N).map((c) => c.mesh);
    const hits = raycaster.intersectObjects(fanMeshes, false);
    if (hits.length > 0) {
      return hits[0].object.userData.cardIdx;
    }
    return -1;
  };

  // Interactive Pointer Handling across Pack Swipe-to-Rip + Raycasted 3D Fan Pull!
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragMoved = false;
  let dragCardIdx = -1;
  let lastTickStep = 0;

  const onPointerDown = (e) => {
    if (e.target === skipBtn) return;
    if (session.phase === 'revealed') {
      finishAndClose();
      return;
    }
    if (session.phase === 'fan_pick') {
      const hitIdx = raycastFanCard(e.clientX, e.clientY);
      dragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragCardIdx = hitIdx >= 0 ? hitIdx : (session.hoveredIdx >= 0 ? session.hoveredIdx : Math.floor(FAN_N / 2));
      session.hoveredIdx = dragCardIdx;
      return;
    }
    if (session.phase === 'flyin' || session.phase === 'ready') {
      dragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
    }
  };

  const onPointerMove = (e) => {
    const ww = window.innerWidth || 1280;
    const hh = window.innerHeight || 800;
    session.mouseX = ((e.clientX / ww) - 0.5) * 2;
    session.mouseY = ((e.clientY / hh) - 0.5) * 2;

    if (session.phase === 'fan_pick') {
      if (dragging && dragCardIdx >= 0) {
        // Pulling a card upward out of the fan immediately triggers pull-and-flip!
        const dy = dragStartY - e.clientY;
        if (dy > 38) {
          dragging = false;
          pullAndFlipCard(dragCardIdx);
          return;
        }
      }
      const hitIdx = raycastFanCard(e.clientX, e.clientY);
      if (hitIdx !== session.hoveredIdx) {
        session.hoveredIdx = hitIdx;
        overlay.style.cursor = hitIdx >= 0 ? 'pointer' : 'default';
        if (hitIdx >= 0) playSfx('hover');
      }
      return;
    }

    if (!dragging || (session.phase !== 'flyin' && session.phase !== 'ready')) return;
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
    if (prog >= 0.46) {
      dragging = false;
      enterRiffleShuffle();
    }
  };

  const onPointerUp = () => {
    if (!dragging) return;
    dragging = false;
    if (session.phase === 'fan_pick') {
      pullAndFlipCard(dragCardIdx >= 0 ? dragCardIdx : Math.floor(FAN_N / 2));
      return;
    }
    if (!dragMoved && (session.phase === 'flyin' || session.phase === 'ready')) {
      enterRiffleShuffle();
    } else if (session.phase === 'ready') {
      session.tearProgress = 0;
      lastTickStep = 0;
      if (swipeFill) swipeFill.style.width = '0%';
      if (swipeKnob) swipeKnob.style.left = '0%';
    }
  };

  const handleQuickAdvance = () => {
    if (session.phase === 'flyin' || session.phase === 'ready') {
      enterRiffleShuffle();
    } else if (session.phase === 'riffle' || session.phase === 'fan_pick') {
      pullAndFlipCard(session.hoveredIdx >= 0 ? session.hoveredIdx : Math.floor(FAN_N / 2));
    } else if (session.phase === 'revealed') {
      finishAndClose();
    }
  };

  const onKeyDown = (e) => {
    if (e.code === 'Space' || e.key === 'Enter') {
      e.preventDefault();
      handleQuickAdvance();
    } else if (e.key === 'Escape') {
      e.preventDefault();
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
    try { envRT.dispose(); } catch { /* ignore */ }
  };

  let lastTs = performance.now();
  const tick = (now) => {
    if (session.disposed) return;
    session.rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.005, (now - lastTs) / 1000));
    lastTs = now;
    const tSec = now * 0.001;
    const isNarrow = (window.innerWidth || 1280) < 620;
    const restZ = isNarrow ? -0.95 : 0.85;
    const revealCardZ = isNarrow ? 0.65 : 2.35;

    if (session.phase === 'flyin') {
      session.phaseT = Math.min(1, session.phaseT + dt / 0.40);
      const u = session.phaseT;
      const ease = 1 - Math.pow(1 - u, 3);
      const pop = Math.sin(u * Math.PI) * 0.32;
      packRoot.position.set(0, THREE.MathUtils.lerp(-2.2, 0.28, ease), THREE.MathUtils.lerp(-14.0, restZ, ease) + pop);
      packRoot.rotation.set(THREE.MathUtils.lerp(0.42, 0.05, ease), THREE.MathUtils.lerp(-Math.PI * 1.1, -0.20, ease), 0);
      if (session.phaseT >= 1) session.phase = 'ready';
    } else if (session.phase === 'ready') {
      const targetRY = -0.20 + session.mouseX * 0.46 + Math.sin(tSec * 1.4) * 0.12;
      const targetRX = 0.05 + session.mouseY * 0.26 + Math.cos(tSec * 1.1) * 0.04;
      const damp = 1 - Math.exp(-8 * dt);
      packRoot.rotation.y += (targetRY - packRoot.rotation.y) * damp;
      packRoot.rotation.x += (targetRX - packRoot.rotation.x) * damp;
      packRoot.position.y = 0.28 + Math.sin(tSec * 2.4) * 0.08;
      packRoot.position.z = restZ + session.tearProgress * 0.5;
      if (packTopCap) {
        const p = session.tearProgress;
        packTopCap.position.set(capRestPos.x + p * 0.72, capRestPos.y + p * 0.32, capRestPos.z + p * 0.28);
        packTopCap.rotation.set(p * 0.45, p * 0.6, -p * 0.55);
      }
    } else if (session.phase === 'riffle') {
      // Total riffle choreography: 0..0.24s split out -> 0.24..0.96s 18-card "哗啦啦啦啦" riffle -> 0.96..1.34s grand fan spread!
      session.riffleElapsed += dt;
      const rt = session.riffleElapsed;

      // 1. Pack rips open and drops out smoothly in first 0.36s
      const packU = Math.min(1, rt / 0.36);
      const packEase = 1 - Math.pow(1 - packU, 3);
      if (packTopCap) {
        packTopCap.visible = packU < 0.85;
        packTopCap.position.set(capRestPos.x + packU * 5.0, capRestPos.y + packU * 3.8, capRestPos.z + packU * 4.2);
        packTopCap.rotation.set(packU * 3.2, packU * 4.4, -packU * 3.6);
      }
      packRoot.position.y = THREE.MathUtils.lerp(0.28, -5.2, packEase);
      packRoot.position.z = THREE.MathUtils.lerp(restZ, -2.5, packEase);
      packRoot.rotation.x = THREE.MathUtils.lerp(0.05, 0.65, packEase);
      if (packU >= 1) packRoot.visible = false;

      // Trigger casino riffle SFX right as interleaving begins!
      if (rt >= 0.22 && !session.riffleAudioPlayed) {
        session.riffleAudioPlayed = true;
        playSfx('cardRiffle');
      }
      if (rt >= 0.96 && !session.fanAudioPlayed) {
        session.fanAudioPlayed = true;
        playSfx('cardFan');
      }

      const splitX = isNarrow ? 1.05 : 1.72;
      const deckZ = isNarrow ? -0.8 : 0.65;
      const baseScale = isNarrow ? 0.78 : 0.96;

      for (let i = 0; i < DECK_N; i++) {
        const c = deckCards[i];
        const side = c.side;
        const hIdx = c.halfIdx;

        if (rt < 0.24) {
          // Burst out of torn pack & split cleanly into Left / Right 9-card poker halves!
          const u = rt / 0.24;
          const ease = 1 - Math.pow(1 - u, 3);
          c.mesh.position.set(
            THREE.MathUtils.lerp(0, side * splitX, ease),
            THREE.MathUtils.lerp(0.15, 0.22 + hIdx * 0.025, ease) + Math.sin(u * Math.PI) * 0.65,
            THREE.MathUtils.lerp(restZ, deckZ + hIdx * 0.024, ease)
          );
          c.mesh.rotation.set(
            THREE.MathUtils.lerp(0.1, -0.10, ease),
            Math.PI,
            THREE.MathUtils.lerp(0, -side * 0.34, ease)
          );
          c.mesh.scale.setScalar(THREE.MathUtils.lerp(0.55, baseScale, ease));
        } else if (rt < 0.96) {
          // AUTHENTIC RAPID-FIRE INTERLEAVED CASINO RIFFLE SHUFFLE ("哗啦啦啦啦")!
          const cardStart = 0.24 + i * 0.032;
          const cardDur = 0.16;
          if (rt < cardStart) {
            // Waiting slightly flexed in left/right stack
            c.mesh.position.set(side * splitX, 0.22 + hIdx * 0.025, deckZ + hIdx * 0.024);
            c.mesh.rotation.set(-0.10, Math.PI, -side * 0.34);
          } else {
            const u = Math.min(1, (rt - cardStart) / cardDur);
            const ease = 1 - Math.pow(1 - u, 2.4);
            // Graceful arching riffle flutter flying L->center or R->center!
            const archY = Math.sin(u * Math.PI) * 0.62;
            const flutter = Math.sin(u * Math.PI) * 0.42;
            c.mesh.position.set(
              THREE.MathUtils.lerp(side * splitX, 0, ease),
              THREE.MathUtils.lerp(0.22 + hIdx * 0.025, 0.16 + i * 0.012, ease) + archY,
              THREE.MathUtils.lerp(deckZ + hIdx * 0.024, deckZ + i * 0.022, ease)
            );
            c.mesh.rotation.set(
              -0.10 + flutter * 0.4,
              Math.PI + side * flutter * 0.35,
              THREE.MathUtils.lerp(-side * 0.34, 0, ease)
            );
          }
          c.mesh.scale.setScalar(baseScale);
        } else {
          // GRAND 3D POKER FAN SPREAD (0.96s -> 1.34s)!
          const u = Math.min(1, (rt - 0.96) / 0.38);
          const ease = 1 - Math.pow(1 - u, 3);
          if (i < FAN_N) {
            const ft = getFanTransform(i, isNarrow, 0, 0);
            c.mesh.position.set(
              THREE.MathUtils.lerp(0, ft.x, ease),
              THREE.MathUtils.lerp(0.16 + i * 0.012, ft.y, ease),
              THREE.MathUtils.lerp(deckZ + i * 0.022, ft.z, ease)
            );
            c.mesh.rotation.set(
              THREE.MathUtils.lerp(-0.08, ft.rotX, ease),
              Math.PI,
              THREE.MathUtils.lerp(0, ft.rotZ, ease)
            );
            c.mesh.scale.setScalar(THREE.MathUtils.lerp(baseScale, ft.scale, ease));
          } else {
            // Extra riffle cards sweep gracefully down behind the spread
            c.mesh.position.y = THREE.MathUtils.lerp(0.22, -4.8, ease);
            c.mesh.position.z = deckZ - 1.2 * ease;
            if (u >= 0.95) c.mesh.visible = false;
          }
        }
      }

      if (rt >= 1.34) {
        session.phase = 'fan_pick';
        session.phaseT = 0;
        if (kickerTxt) kickerTxt.textContent = L('DRAW YOUR CARD · CLICK OR PULL UP', '请从牌扇中拔出一张翻开');
        if (fanPrompt) fanPrompt.hidden = false;
        if (skipBtn) skipBtn.textContent = L('Auto Draw Center (Space)', '自动抽中间牌（空格）');
      }
    } else if (session.phase === 'fan_pick') {
      // Smooth interactive 3D fan response: hovered card slides smoothly UP & OUT while neighbors part!
      const damp = 1 - Math.exp(-12 * dt);
      for (let i = 0; i < FAN_N; i++) {
        const c = deckCards[i];
        const targetLift = i === session.hoveredIdx ? 1.0 : 0.0;
        const targetPart = session.hoveredIdx < 0 ? 0 : (i < session.hoveredIdx ? -1 : i > session.hoveredIdx ? 1 : 0) * Math.max(0, 1 - Math.abs(i - session.hoveredIdx) * 0.35);
        c.lift += (targetLift - c.lift) * damp;
        c.partOffset += (targetPart - c.partOffset) * damp;
        const ft = getFanTransform(i, isNarrow, c.lift, c.partOffset);
        const breathe = Math.sin(tSec * 2.2 + i * 0.35) * 0.025;
        c.mesh.position.set(ft.x, ft.y + breathe, ft.z);
        c.mesh.rotation.set(ft.rotX + session.mouseY * 0.06, ft.rotY + session.mouseX * 0.08, ft.rotZ);
        c.mesh.scale.setScalar(ft.scale);
      }
    } else if (session.phase === 'pull_flip') {
      // Sub-beat A (0..0.38): PULL OUT of the fan straight toward camera | Sub-beat B (0.38..1.0): 180deg 3D FLIP OPEN!
      session.phaseT = Math.min(1, session.phaseT + dt / 0.88);
      const u = session.phaseT;

      for (let i = 0; i < FAN_N; i++) {
        const c = deckCards[i];
        if (i === session.pickedIdx) {
          if (u < 0.40) {
            // Physically PULL the chosen card straight out of the fan & rush toward viewer (showing back!)
            const p = u / 0.40;
            const pe = 1 - Math.pow(1 - p, 3);
            const pullPeakY = Math.sin(p * Math.PI) * 0.65;
            c.mesh.position.set(
              THREE.MathUtils.lerp(c.snapPos.x, 0, pe),
              THREE.MathUtils.lerp(c.snapPos.y, 0.24, pe) + pullPeakY,
              THREE.MathUtils.lerp(c.snapPos.z, revealCardZ - 0.35, pe)
            );
            c.mesh.rotation.set(
              THREE.MathUtils.lerp(c.snapRot.x, 0.04, pe),
              Math.PI,
              THREE.MathUtils.lerp(c.snapRot.z, 0, pe)
            );
            c.mesh.scale.setScalar(THREE.MathUtils.lerp(c.snapScale, isNarrow ? 1.10 : 1.24, pe));
          } else {
            // Dramatic 180-degree 3D FLIP OPEN ("再打开")!
            if (!session.flipAudioPlayed) {
              session.flipAudioPlayed = true;
              playSfx('cardFlip');
              launch3DShards(0.24);
            }
            const f = (u - 0.40) / 0.60;
            const fe = 1 - Math.pow(1 - f, 3.2);
            const popZ = Math.sin(f * Math.PI) * 0.42;
            c.mesh.position.set(0, 0.24, THREE.MathUtils.lerp(revealCardZ - 0.35, revealCardZ, fe) + popZ);
            c.mesh.rotation.set(
              THREE.MathUtils.lerp(0.04, 0, fe),
              THREE.MathUtils.lerp(Math.PI, 0, fe),
              0
            );
            c.mesh.scale.setScalar(THREE.MathUtils.lerp(isNarrow ? 1.10 : 1.24, isNarrow ? 1.16 : 1.32, fe));
          }
        } else {
          // All unselected cards cascade gracefully down & off-screen!
          const dEase = Math.min(1, u * 1.85);
          const e2 = dEase * dEase;
          c.mesh.position.set(
            c.snapPos.x * (1 + e2 * 0.45),
            c.snapPos.y - e2 * 5.8,
            c.snapPos.z - e2 * 2.2
          );
          c.mesh.rotation.z = c.snapRot.z * (1 + e2 * 0.8);
          if (dEase >= 1) c.mesh.visible = false;
        }
      }

      if (u >= 1) {
        session.phase = 'revealed';
        if (kickerTxt) kickerTxt.textContent = L('FRANCHISE UNLOCKED', '球队卡包已翻开');
        if (revealBanner) revealBanner.hidden = false;
        session.autoCloseTimer = setTimeout(finishAndClose, 1650);
      }
    } else if (session.phase === 'revealed') {
      // Smooth Naked-Eye 3D interactive tilt on the flipped Franchise Card!
      const picked = deckCards[session.pickedIdx];
      if (picked) {
        const damp = 1 - Math.exp(-7 * dt);
        picked.mesh.rotation.y += (session.mouseX * 0.32 - picked.mesh.rotation.y) * damp;
        picked.mesh.rotation.x += (session.mouseY * 0.20 - picked.mesh.rotation.x) * damp;
        picked.mesh.position.y = 0.24 + Math.sin(tSec * 2.2) * 0.05;
      }
    }

    // Advance 3D Foil Confetti Shards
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
