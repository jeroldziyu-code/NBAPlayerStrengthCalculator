/* NBA PSI v8.0 — Full-Screen Naked-Eye 3D (裸眼 3D) Mystery Pack Fly-Out & Swipe-to-Rip Engine
 *
 * Launches a full-viewport (100vw x 100vh) transparent-alpha Three.js perspective stage directly
 * over the clean light editorial workspace:
 *  1. Fly-In (0-420ms): Blender 5.2 Pearl-White & NBA Royal-Blue/Crimson 3D Booster Pack
 *     (`mystery_pack_3d.glb`) swoops from deep distance straight toward the screen with dramatic
 *     foreshortened perspective & mouse-tracking naked-eye 3D tilt parallax!
 *  2. Interactive Swipe-to-Rip: Drag/slide horizontally across the perforated top strip (or click /
 *     press Space) to progressively peel Blender's `PackTopCap` upward in real time!
 *  3. Naked-Eye 3D Climax Reveal: `PackTopCap` rips cleanly away past the camera, 180 metallic
 *     white/blue/red/gold 3D foil shards fly straight toward the lens, and a sculpted 3D Pearl-White
 *     Franchise Shield Card rockets OUT of the torn 3D pouch straight toward the viewer!
 */

import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { L } from './i18n.js';
import { playSfx } from './gameAudio.js';
import { isWebGLSupported } from './arena3d.js';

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
 * Paint a razor-sharp 512x712 Pearl-White & NBA Tri-Color Sculpted Franchise Card texture
 * mapped onto the 3D card slab that rockets out of the torn Blender 3D pack!
 */
function buildFranchiseCardTexture({ teamCode, teamName, year, tier, teamColor, logoImg }) {
  const W = 512;
  const H = 712;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // 1. Satin Pearl-White Luxury Card Stock
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#FFFFFF');
  bg.addColorStop(0.5, '#F8FAFC');
  bg.addColorStop(1, '#EEF2F7');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural radial sunburst behind center emblem
  const rg = ctx.createRadialGradient(W * 0.5, H * 0.44, 18, W * 0.5, H * 0.44, 240);
  rg.addColorStop(0, 'rgba(29, 66, 138, 0.14)');
  rg.addColorStop(0.55, 'rgba(200, 16, 46, 0.06)');
  rg.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);

  // Diagonal NBA Blue & Red Official Racing Bands at Top-Left & Bottom-Right
  ctx.fillStyle = '#1D428A';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(240, 0);
  ctx.lineTo(0, 210);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#C8102E';
  ctx.beginPath();
  ctx.moveTo(W, H);
  ctx.lineTo(W - 240, H);
  ctx.lineTo(W, H - 210);
  ctx.closePath();
  ctx.fill();

  // Crisp Double Metallic Architectural Frame
  ctx.strokeStyle = teamColor || '#1D428A';
  ctx.lineWidth = 14;
  ctx.strokeRect(18, 18, W - 36, H - 36);
  ctx.strokeStyle = '#D4AF37';
  ctx.lineWidth = 4;
  ctx.strokeRect(32, 32, W - 64, H - 64);

  // Top Header Pill: FRANCHISE PULL + Tier Chip
  ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
  ctx.beginPath();
  ctx.roundRect(54, 54, 256, 42, 21);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 18px "Barlow Condensed", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(year ? `${year} SEASON PULL` : 'NBA FRANCHISE PULL', 182, 76);

  if (tier) {
    ctx.fillStyle = '#D97706';
    ctx.beginPath();
    ctx.roundRect(W - 134, 54, 80, 42, 21);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 20px monospace';
    ctx.fillText(`T${tier}`, W - 94, 76);
  }

  // Center Spotlight Ring + Real Team Logo!
  const cx = W * 0.5;
  const cy = 308;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 136, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
  ctx.shadowBlur = 24;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = teamColor || '#1D428A';
  ctx.stroke();
  ctx.restore();

  if (logoImg && logoImg.naturalWidth > 0) {
    const maxD = 196;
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

  // Bold Team Code + Name Footer
  ctx.fillStyle = '#0F172A';
  ctx.font = '900 84px "Barlow Condensed", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(teamCode || 'NBA', cx, 520);

  ctx.fillStyle = teamColor || '#1D428A';
  ctx.font = '800 30px "Segoe UI", sans-serif';
  const nm = String(teamName || '').slice(0, 24);
  ctx.fillText(nm, cx, 582);

  if (year) {
    ctx.fillStyle = '#C8102E';
    ctx.font = '900 28px monospace';
    ctx.fillText(`★ ${year} ROSTER ★`, cx, 634);
  } else {
    ctx.fillStyle = '#64748B';
    ctx.font = '700 20px monospace';
    ctx.fillText('ALL-TIME FRANCHISE POOL', cx, 634);
  }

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
 * Launch the Full-Screen Naked-Eye 3D White NBA Pack Fly-Out & Swipe-to-Rip experience!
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
    playSfx('land');
    onComplete?.();
    return null;
  }

  dismissFullscreenPack3D();

  const overlay = document.createElement('div');
  overlay.className = 'pack3d-fullscreen-overlay';
  overlay.id = 'pack3d-fullscreen-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', L('Tear Open 3D NBA Pack', '滑动撕开 3D NBA 卡包'));

  overlay.innerHTML = `
    <canvas class="pack3d-fs-canvas" id="pack3d-fs-canvas"></canvas>
    <div class="pack3d-fs-hud" id="pack3d-fs-hud">
      <div class="pack3d-fs-kicker">
        <span class="pack3d-fs-dot"></span>
        <span>${esc(L('NBA OFFICIAL MYSTERY PACK · NAKED-EYE 3D', 'NBA 传奇球星盲盒卡包 · 裸眼 3D 拆包'))}</span>
      </div>

      <div class="pack3d-swipe-rail" id="pack3d-swipe-rail">
        <div class="pack3d-swipe-track">
          <div class="pack3d-swipe-fill" id="pack3d-swipe-fill"></div>
          <div class="pack3d-swipe-knob" id="pack3d-swipe-knob">✂</div>
          <span class="pack3d-swipe-label">${esc(L('SLIDE RIGHT OR CLICK PACK TO RIP →', '向右滑动撕开封条 · 或直接点击卡包 →'))}</span>
        </div>
      </div>

      <div class="pack3d-fs-reveal-banner" id="pack3d-fs-reveal-banner" hidden>
        <span class="pack3d-rev-code num" style="color:${esc(teamColor)}">${esc(teamCode)}${year ? ` '${String(year).slice(-2)}` : ''}</span>
        <span class="pack3d-rev-name">${esc(teamName)}</span>
        <span class="pack3d-rev-hint">${esc(L('Click anywhere to draft from this franchise →', '点击任意处进入该队选秀池 →'))}</span>
      </div>

      <button type="button" class="pack3d-fs-skip" id="pack3d-fs-skip">${esc(L('Quick Open (Space)', '一键拆开（空格）'))}</button>
    </div>
  `;

  document.body.appendChild(overlay);
  const canvas = overlay.querySelector('#pack3d-fs-canvas');
  const swipeRail = overlay.querySelector('#pack3d-swipe-rail');
  const swipeFill = overlay.querySelector('#pack3d-swipe-fill');
  const swipeKnob = overlay.querySelector('#pack3d-swipe-knob');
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
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  // Dramatic 52deg FOV creates authentic Naked-Eye 3D foreshortening as the pack & card rush toward you!
  const camera = new THREE.PerspectiveCamera(52, W / H, 0.1, 100);
  camera.position.set(0, 0.1, 6.2);
  camera.lookAt(0, 0, 0);

  // Clean Bright Editorial Studio Softbox Lighting + PMREM Reflection Map (makes Pearl-White & Platinum Chrome gleam!)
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

  scene.add(new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 1.35));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
  keyLight.position.set(4.5, 6.5, 9.0);
  scene.add(keyLight);

  const blueRim = new THREE.DirectionalLight(0x60a5fa, 1.0);
  blueRim.position.set(-6.0, 2.5, 3.5);
  scene.add(blueRim);

  const redRim = new THREE.DirectionalLight(0xf87171, 0.95);
  redRim.position.set(6.0, -2.0, 3.5);
  scene.add(redRim);

  const topSpec = new THREE.PointLight(0xffffff, 14, 22, 1.4);
  topSpec.position.set(0, 3.8, 4.5);
  scene.add(topSpec);

  const root = new THREE.Group();
  scene.add(root);

  // 1. Load our sculpted Pearl-White & NBA Blue/Red Blender 5.2 3D Pack!
  let packModel = null;
  let packTopCap = null;
  let capRestPos = new THREE.Vector3();

  loadMysteryPackModel().then((glb) => {
    if (!glb || session.disposed) return;
    packModel = glb.clone(true);
    packModel.scale.setScalar(1.08);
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
          o.material.metalness = 0.16;
          o.material.roughness = 0.22;
        }
      }
    });
    root.add(packModel);
  });

  // 2. Sculpted 3D Holographic Franchise Card Slab (hidden inside pouch until torn, then rockets toward camera!)
  const cardGeo = new THREE.BoxGeometry(1.92, 2.66, 0.055);
  const edgeChromeMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.92, roughness: 0.16 });
  const backWhiteMat = new THREE.MeshStandardMaterial({ color: 0x1d428a, metalness: 0.35, roughness: 0.3 });
  const frontCardMat = new THREE.MeshStandardMaterial({
    map: buildFranchiseCardTexture({ teamCode, teamName, year, tier, teamColor, logoImg: null }),
    roughness: 0.22,
    metalness: 0.14,
  });
  const cardMesh = new THREE.Mesh(cardGeo, [edgeChromeMat, edgeChromeMat, edgeChromeMat, edgeChromeMat, frontCardMat, backWhiteMat]);
  cardMesh.visible = false;
  cardMesh.position.set(0, -0.2, 0.0);
  scene.add(cardMesh);

  // Upgrade card texture with real high-res team logo asynchronously
  if (logoUrl) {
    loadImgSafe(logoUrl).then((img) => {
      if (!img || session.disposed) return;
      const old = frontCardMat.map;
      frontCardMat.map = buildFranchiseCardTexture({ teamCode, teamName, year, tier, teamColor, logoImg: img });
      frontCardMat.needsUpdate = true;
      old?.dispose?.();
    });
  }

  // 3. 180 Naked-Eye 3D Confetti Foil Shards (fly STRAIGHT PAST THE CAMERA LENS on rip!)
  const SHARD_N = 180;
  const shardGeo = new THREE.PlaneGeometry(0.16, 0.09);
  const shardColors = [0xffffff, 0x1d428a, 0xc8102e, 0xf59e0b, hexStringToInt(teamColor)];
  const shards = [];
  const shardGroup = new THREE.Group();
  scene.add(shardGroup);
  for (let i = 0; i < SHARD_N; i++) {
    const sm = new THREE.MeshBasicMaterial({ color: shardColors[i % shardColors.length], side: THREE.DoubleSide, transparent: true, opacity: 0 });
    const mesh = new THREE.Mesh(shardGeo, sm);
    mesh.visible = false;
    shardGroup.add(mesh);
    shards.push({
      mesh,
      vel: new THREE.Vector3(),
      rotVel: new THREE.Vector3(),
      life: 0,
    });
  }

  const launch3DShards = () => {
    for (let i = 0; i < SHARD_N; i++) {
      const s = shards[i];
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 6.4;
      s.mesh.visible = true;
      s.mesh.position.set((Math.random() - 0.5) * 1.1, 0.85 + (Math.random() - 0.5) * 0.25, 0.6);
      s.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      // Strong +Z velocity launches shards right past the camera for true Naked-Eye 3D pop-out!
      s.vel.set(Math.cos(ang) * spd, Math.abs(Math.sin(ang)) * spd * 0.75 + 2.2, 3.2 + Math.random() * 6.8);
      s.rotVel.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 10);
      s.life = 1.0 + Math.random() * 0.55;
      s.mesh.material.opacity = 1;
    }
  };

  // Animation & interaction state machine: 'flyin' -> 'ready' -> 'ripped' -> 'done'
  const session = {
    disposed: false,
    overlay,
    renderer,
    phase: 'flyin',
    phaseT: 0,
    tearProgress: 0,
    mouseX: 0,
    mouseY: 0,
    rafId: null,
    autoCloseTimer: null,
    finishedCallbackFired: false,
  };
  activeSession = session;

  playSfx('swap', { pitch: 1.15, volume: 0.75 });

  const finishAndClose = () => {
    if (session.finishedCallbackFired) return;
    session.finishedCallbackFired = true;
    dismissFullscreenPack3D();
    onComplete?.();
  };

  const triggerExplosiveRip = () => {
    if (session.phase === 'ripped' || session.phase === 'done') return;
    session.phase = 'ripped';
    session.phaseT = 0;
    session.tearProgress = 1;
    if (swipeFill) swipeFill.style.width = '100%';
    if (swipeKnob) swipeKnob.style.left = '100%';
    if (swipeRail) swipeRail.hidden = true;
    if (skipBtn) skipBtn.hidden = true;
    if (revealBanner) revealBanner.hidden = false;

    playSfx('packRip');
    setTimeout(() => { if (!session.disposed) playSfx('land'); }, 220);

    cardMesh.visible = true;
    cardMesh.position.set(0, 0.0, 0.25);
    cardMesh.rotation.set(0.15, -Math.PI, 0);
    cardMesh.scale.setScalar(0.32);
    launch3DShards();

    // Auto-settle cleanly into candidate cards after dramatic showcase beat (or immediate click anywhere!)
    session.autoCloseTimer = setTimeout(finishAndClose, 1650);
  };

  // Interactive Pointer Drag / Swipe across the screen + Naked-Eye 3D Tilt Tracking!
  let dragging = false;
  let dragStartX = 0;
  let dragMoved = false;
  let lastTickStep = 0;

  const onPointerDown = (e) => {
    if (e.target === skipBtn) return;
    if (session.phase === 'ripped') {
      finishAndClose();
      return;
    }
    dragging = true;
    dragMoved = false;
    dragStartX = e.clientX;
  };

  const onPointerMove = (e) => {
    const ww = window.innerWidth || 1280;
    const hh = window.innerHeight || 800;
    session.mouseX = ((e.clientX / ww) - 0.5) * 2;
    session.mouseY = ((e.clientY / hh) - 0.5) * 2;

    if (!dragging || session.phase === 'ripped') return;
    const dx = Math.abs(e.clientX - dragStartX);
    if (dx > 10) dragMoved = true;
    const span = Math.min(260, ww * 0.44);
    const prog = Math.max(0, Math.min(1, dx / span));
    session.tearProgress = prog;
    if (swipeFill) swipeFill.style.width = `${(prog * 100).toFixed(0)}%`;
    if (swipeKnob) swipeKnob.style.left = `${(prog * 100).toFixed(0)}%`;

    const step = Math.floor(prog * 5);
    if (step > lastTickStep) {
      lastTickStep = step;
      playSfx('tick', { pitch: 0.9 + prog * 0.5, volume: 0.75 });
    }
    if (prog >= 0.48) {
      dragging = false;
      triggerExplosiveRip();
    }
  };

  const onPointerUp = () => {
    if (!dragging) return;
    dragging = false;
    if (!dragMoved && session.phase !== 'ripped') {
      // Crisp single tap / click on pack immediately rips it open too!
      triggerExplosiveRip();
    } else if (session.phase !== 'ripped') {
      session.tearProgress = 0;
      lastTickStep = 0;
      if (swipeFill) swipeFill.style.width = '0%';
      if (swipeKnob) swipeKnob.style.left = '0%';
    }
  };

  const onKeyDown = (e) => {
    if (e.code === 'Space' || e.key === 'Enter') {
      e.preventDefault();
      if (session.phase === 'ripped') finishAndClose();
      else triggerExplosiveRip();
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
    triggerExplosiveRip();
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
    const restZ = isNarrow ? -0.95 : 0.88;
    const cardZ = isNarrow ? 0.55 : 2.15;

    if (session.phase === 'flyin') {
      session.phaseT = Math.min(1, session.phaseT + dt / 0.44);
      // Cubic ease-out with slight spring pop toward the viewer (true Naked-Eye 3D arrival!)
      const u = session.phaseT;
      const ease = 1 - Math.pow(1 - u, 3);
      const pop = Math.sin(u * Math.PI) * 0.35;
      root.position.set(0, THREE.MathUtils.lerp(-2.2, 0.28, ease), THREE.MathUtils.lerp(-14.5, restZ, ease) + pop);
      root.rotation.set(THREE.MathUtils.lerp(0.42, 0.06, ease), THREE.MathUtils.lerp(-Math.PI * 1.15, -0.22, ease), 0);
      if (session.phaseT >= 1) session.phase = 'ready';
    } else if (session.phase === 'ready') {
      // Silky naked-eye 3D 3/4 showcase tilt responding to cursor + gentle floating breath!
      const targetRY = -0.20 + session.mouseX * 0.48 + Math.sin(tSec * 1.4) * 0.14;
      const targetRX = 0.05 + session.mouseY * 0.28 + Math.cos(tSec * 1.1) * 0.04;
      const damp = 1 - Math.exp(-8 * dt);
      root.rotation.y += (targetRY - root.rotation.y) * damp;
      root.rotation.x += (targetRX - root.rotation.x) * damp;
      root.position.y = 0.28 + Math.sin(tSec * 2.4) * 0.09;
      root.position.z = restZ + session.tearProgress * 0.55;

      // Progressive real-time 3D peeling of Blender `PackTopCap` as user drags across!
      if (packTopCap) {
        const p = session.tearProgress;
        packTopCap.position.set(
          capRestPos.x + p * 0.72,
          capRestPos.y + p * 0.32,
          capRestPos.z + p * 0.28
        );
        packTopCap.rotation.set(p * 0.45, p * 0.6, -p * 0.55);
      }
    } else if (session.phase === 'ripped') {
      session.phaseT = Math.min(1, session.phaseT + dt / 0.62);
      const u = session.phaseT;
      const ease = 1 - Math.pow(1 - u, 3);

      // 1. PackTopCap rips violently upward & flies past the camera!
      if (packTopCap) {
        packTopCap.visible = u < 0.85;
        packTopCap.position.set(capRestPos.x + u * 5.2, capRestPos.y + u * 3.8, capRestPos.z + u * 4.5);
        packTopCap.rotation.set(u * 3.4, u * 4.5, -u * 3.8);
      }
      // 2. Opened PackBody drops cleanly downward out of the spotlight
      root.position.y = THREE.MathUtils.lerp(0.28, -3.6, ease);
      root.position.z = THREE.MathUtils.lerp(restZ, -1.6, ease);
      root.rotation.x = THREE.MathUtils.lerp(0, 0.55, ease);

      // 3. Sculpted 3D Pearl-White Franchise Card ROCKETS STRAIGHT OUT TOWARD YOUR FACE (Naked-Eye 3D)!
      const cardPop = Math.sin(Math.min(1, u * 1.35) * Math.PI) * 0.40;
      cardMesh.position.set(0, THREE.MathUtils.lerp(-0.2, 0.32, ease), THREE.MathUtils.lerp(0.1, cardZ, ease) + cardPop);
      cardMesh.scale.setScalar(THREE.MathUtils.lerp(0.32, isNarrow ? 0.92 : 1.02, ease));
      if (u < 1) {
        cardMesh.rotation.y = THREE.MathUtils.lerp(-Math.PI, 0, ease);
        cardMesh.rotation.x = THREE.MathUtils.lerp(0.18, 0, ease);
      } else {
        // After landing right in front of the viewer, respond smoothly to mouse 3D tilt!
        const damp = 1 - Math.exp(-7 * dt);
        cardMesh.rotation.y += (session.mouseX * 0.34 - cardMesh.rotation.y) * damp;
        cardMesh.rotation.x += (session.mouseY * 0.22 - cardMesh.rotation.x) * damp;
      }
    }

    // Advance 180 3D Confetti Foil Shards flying toward the camera!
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

/* Kept as clean no-ops for backwards API compatibility if any external test checks module shape */
export function mountPackVault3D() { return null; }
export function setPackVault3DState() { return false; }
export function disposePackVault3D() { dismissFullscreenPack3D(); }
