/* NBA PSI v7.0 — Real-Time 3D WebGL Mystery Pack Vault (Blender 5.2 GLB + HDR Bloom)
 *
 * Renders our sculpted Blender 5.2 3D Booster Pack (`mystery_pack_3d.glb`, with separate
 * tearable `PackTopCap`, `PackBody`, and glowing `Pack_EnergyCore` nodes) floating inside the
 * futuristic obsidian-gold Walkout Tunnel (`pack_vault_bg.webp`) with real HDR UnrealBloomPass,
 * 140 orbiting 3D energy vortex particles, mouse-reactive 3D tilt, and an explosive 3D physical
 * pack tear with 200 HDR sparks & shockwave ring!
 */

import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { EffectComposer } from './vendor/three/post/EffectComposer.js';
import { RenderPass } from './vendor/three/post/RenderPass.js';
import { UnrealBloomPass } from './vendor/three/post/UnrealBloomPass.js';
import { OutputPass } from './vendor/three/post/OutputPass.js';
import { isWebGLSupported } from './arena3d.js';

const vaultInstances = new WeakMap();
let cachedPackGlbPromise = null;
let cachedVaultTex = null;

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

function getVaultTextures() {
  if (cachedVaultTex) return cachedVaultTex;
  const loader = new THREE.TextureLoader();
  const bg = loader.load('./assets/game/pack_vault_bg.webp');
  bg.colorSpace = THREE.SRGBColorSpace;
  const burst = loader.load('./assets/game/vfx_energy_burst.webp');
  burst.colorSpace = THREE.SRGBColorSpace;
  const fire = loader.load('./assets/game/vfx_fire_ring.webp');
  fire.colorSpace = THREE.SRGBColorSpace;

  const sc = document.createElement('canvas');
  sc.width = 64;
  sc.height = 64;
  const ctx = sc.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.32, 'rgba(255,235,175,0.92)');
  g.addColorStop(0.68, 'rgba(245,158,11,0.34)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const spark = new THREE.CanvasTexture(sc);

  cachedVaultTex = { bg, burst, fire, spark };
  return cachedVaultTex;
}

function hexStringToInt(hexStr, fallback = 0x1d428a) {
  if (typeof hexStr === 'number') return hexStr;
  const clean = String(hexStr || '').replace('#', '').trim();
  const parsed = parseInt(clean, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Mount the 3D HDR Pack Vault onto `#draft-drum-bezel` (`.pack-pull-arena`).
 * Gracefully returns null if WebGL is unavailable so the 2D pouch fallback stays active.
 */
export function mountPackVault3D(stageEl, { mode = 'sealed', teamColor = '#1D428A' } = {}) {
  if (!stageEl || !isWebGLSupported()) return null;
  const canvas = stageEl.querySelector('#pack-vault-canvas');
  if (!canvas) return null;

  disposePackVault3D(stageEl);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
  } catch {
    return null;
  }

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const initW = Math.max(280, stageEl.clientWidth || 720);
  const initH = Math.max(210, stageEl.clientHeight || 256);
  renderer.setPixelRatio(dpr);
  renderer.setSize(initW, initH, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050812);

  const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.1, 60);
  camera.position.set(0, 0.25, 6.2);
  camera.lookAt(0, 0.05, 0);

  // HDR Bloom Post-Processing (calibrated so Blender pack metallic embossing stays razor sharp!)
  let composer = null;
  let bloomPass = null;
  try {
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(dpr);
    composer.setSize(initW, initH);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.38, 0.40, 0.84);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  } catch {
    composer = null;
  }

  const tex = getVaultTextures();

  // Futuristic Vault Tunnel Backdrop Plane inside 3D Scene (auto-scaled to cover full ultra-wide frustum!)
  const bgPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: tex.bg, color: 0xaab8d0 })
  );
  bgPlane.position.set(0, 0.15, -7.8);
  scene.add(bgPlane);

  const fitBgPlaneToFrustum = () => {
    const dist = camera.position.z - bgPlane.position.z;
    const visH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * dist;
    const visW = visH * camera.aspect;
    const texAspect = 16 / 9;
    let w = visW * 1.14;
    let h = w / texAspect;
    if (h < visH * 1.14) {
      h = visH * 1.14;
      w = h * texAspect;
    }
    bgPlane.scale.set(w, h, 1);
  };
  fitBgPlaneToFrustum();

  // Studio Vault Rim Lighting (balanced so metallic navy/crimson/gold basketball relief pops cleanly!)
  scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 0.85));
  const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
  keyLight.position.set(3.5, 5.0, 6.5);
  scene.add(keyLight);

  const rimGold = new THREE.PointLight(0xfbbf24, 14, 18, 1.5);
  rimGold.position.set(-2.6, 2.0, 2.8);
  scene.add(rimGold);

  const teamLight = new THREE.PointLight(hexStringToInt(teamColor), 18, 20, 1.4);
  teamLight.position.set(2.4, -0.5, 3.2);
  scene.add(teamLight);

  const portalCoreLight = new THREE.PointLight(0xfde047, 10, 16, 1.5);
  portalCoreLight.position.set(0, 0.2, -1.6);
  scene.add(portalCoreLight);

  // Root container for our Blender 5.2 3D Booster Pack (positioned left-of-center on desktop, centered on mobile!)
  const packRoot = new THREE.Group();
  scene.add(packRoot);

  // Additive rotating golden energy halo directly behind the 3D pack!
  const haloMat = new THREE.MeshBasicMaterial({
    map: tex.fire,
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const haloMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 4.1), haloMat);
  haloMesh.position.set(0, 0.05, -0.75);
  packRoot.add(haloMesh);

  // Blinding additive Supernova Burst plane (fires on 3D tear!)
  const burstMat = new THREE.MeshBasicMaterial({
    map: tex.burst,
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const burstMesh = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.8), burstMat);
  burstMesh.position.set(0, 0.35, 0.4);
  packRoot.add(burstMesh);

  // 140 Orbiting 3D Energy Vortex Particles around the Booster Pack!
  const VORTEX_N = 140;
  const vPos = new Float32Array(VORTEX_N * 3);
  const vCol = new Float32Array(VORTEX_N * 3);
  const vMeta = [];
  const cGold = new THREE.Color(0xfde047);
  const cBlue = new THREE.Color(0x38bdf8);
  const cRed = new THREE.Color(0xf43f5e);
  for (let i = 0; i < VORTEX_N; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = 1.25 + Math.random() * 2.1;
    const y = (Math.random() - 0.5) * 3.0;
    const spd = (0.55 + Math.random() * 0.9) * (i % 2 === 0 ? 1 : -1);
    vMeta.push({ ang, rad, y, spd, baseRad: rad });
    vPos[i * 3] = Math.cos(ang) * rad;
    vPos[i * 3 + 1] = y;
    vPos[i * 3 + 2] = Math.sin(ang) * rad * 0.65;
    const c = i % 3 === 0 ? cGold : i % 3 === 1 ? cBlue : cRed;
    vCol[i * 3] = c.r * 1.3;
    vCol[i * 3 + 1] = c.g * 1.3;
    vCol[i * 3 + 2] = c.b * 1.3;
  }
  const vGeo = new THREE.BufferGeometry();
  vGeo.setAttribute('position', new THREE.BufferAttribute(vPos, 3));
  vGeo.setAttribute('color', new THREE.BufferAttribute(vCol, 3));
  const vMat = new THREE.PointsMaterial({
    map: tex.spark,
    size: 0.28,
    vertexColors: true,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const vortexPoints = new THREE.Points(vGeo, vMat);
  packRoot.add(vortexPoints);

  // 200 Explosion Sparks erupted on 3D Pack Tear!
  const EXP_N = 200;
  const ePos = new Float32Array(EXP_N * 3);
  const eCol = new Float32Array(EXP_N * 3);
  const eVel = Array.from({ length: EXP_N }, () => new THREE.Vector3());
  const eLife = new Float32Array(EXP_N);
  for (let i = 0; i < EXP_N; i++) ePos[i * 3 + 1] = -999;
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
  eGeo.setAttribute('color', new THREE.BufferAttribute(eCol, 3));
  const eMat = new THREE.PointsMaterial({
    map: tex.spark,
    size: 0.42,
    vertexColors: true,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const expPoints = new THREE.Points(eGeo, eMat);
  expPoints.frustumCulled = false;
  packRoot.add(expPoints);

  // Load our real Blender 5.2 `mystery_pack_3d.glb` with separate `PackTopCap` and `PackBody`!
  let packModel = null;
  let packTopCap = null;
  let packBody = null;
  let energyCore = null;
  let capRestPos = new THREE.Vector3();

  loadMysteryPackModel().then((glbScene) => {
    if (!glbScene || inst.disposed) return;
    packModel = glbScene.clone(true);
    packModel.scale.setScalar(1.06);
    packModel.position.set(0, -0.08, 0);
    packModel.traverse((o) => {
      if (o.name === 'PackTopCap') {
        packTopCap = o;
        capRestPos.copy(o.position);
      } else if (o.name === 'PackBody') {
        packBody = o;
      } else if (o.name === 'Pack_EnergyCore') {
        energyCore = o;
      }
      if (o.isMesh && o.material) {
        if (o.material.name?.includes('Gold') || o.material.name?.includes('Emblem')) {
          o.material.metalness = 0.88;
          o.material.roughness = 0.16;
          o.material.emissive = new THREE.Color(0x78350f);
          o.material.emissiveIntensity = 0.45;
        } else if (o.material.name?.includes('Energy')) {
          o.material.emissive = new THREE.Color(0xfde047);
          o.material.emissiveIntensity = 3.2;
        }
      }
    });
    packRoot.add(packModel);
    applyModeVisuals();
  });

  const inst = {
    disposed: false,
    renderer,
    composer,
    bloomPass,
    scene,
    camera,
    mode, // 'sealed' | 'charging' | 'tearing' | 'opened'
    teamHex: hexStringToInt(teamColor),
    tearT: 0,
    mouseX: 0,
    mouseY: 0,
    rafId: null,
    lastTs: performance.now(),
  };

  function emitTearExplosion(hex) {
    const cTeam = new THREE.Color(hex);
    const palette = [cTeam, new THREE.Color(0xfde047), new THREE.Color(0xf59e0b), new THREE.Color(0xffffff), new THREE.Color(0x38bdf8)];
    for (let i = 0; i < EXP_N; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 6.8;
      ePos[i * 3] = (Math.random() - 0.5) * 0.65;
      ePos[i * 3 + 1] = 0.72 + (Math.random() - 0.5) * 0.22;
      ePos[i * 3 + 2] = (Math.random() - 0.5) * 0.35;
      eVel[i].set(
        Math.cos(ang) * spd,
        Math.abs(Math.sin(ang)) * spd * 0.9 + 1.8 + Math.random() * 2.5,
        (Math.random() - 0.3) * 3.8
      );
      eLife[i] = 0.65 + Math.random() * 0.65;
      const c = palette[i % palette.length];
      eCol[i * 3] = c.r * 1.5;
      eCol[i * 3 + 1] = c.g * 1.5;
      eCol[i * 3 + 2] = c.b * 1.5;
    }
    eGeo.attributes.position.needsUpdate = true;
    eGeo.attributes.color.needsUpdate = true;
  }

  function applyModeVisuals() {
    teamLight.color.setHex(inst.teamHex);
    if (!packModel) return;
    if (inst.mode === 'opened') {
      if (packTopCap) packTopCap.visible = false;
      packModel.position.set(0, -1.55, -0.35);
      packModel.scale.setScalar(0.88);
      if (energyCore?.material) energyCore.material.emissiveIntensity = 4.2;
    } else if (inst.mode === 'sealed') {
      if (packTopCap) {
        packTopCap.visible = true;
        packTopCap.position.copy(capRestPos);
        packTopCap.rotation.set(0, 0, 0);
      }
      packModel.position.set(0, -0.08, 0);
      packModel.scale.setScalar(1.06);
      if (energyCore?.material) energyCore.material.emissiveIntensity = 2.2;
    }
  }

  inst.setState = ({ mode: nextMode, teamColor: nextCol } = {}) => {
    if (nextCol) inst.teamHex = hexStringToInt(nextCol, inst.teamHex);
    if (nextMode) inst.mode = nextMode;
    if (nextMode === 'tearing') {
      inst.tearT = 0;
      emitTearExplosion(inst.teamHex);
    }
    applyModeVisuals();
  };

  // Smooth interactive 3D tilt when moving cursor across the Pack Vault stage!
  const onPointerMove = (e) => {
    const r = stageEl.getBoundingClientRect();
    if (!r.width || !r.height) return;
    inst.mouseX = ((e.clientX - r.left) / r.width - 0.5) * 2;
    inst.mouseY = ((e.clientY - r.top) / r.height - 0.5) * 2;
  };
  const onPointerLeave = () => {
    inst.mouseX = 0;
    inst.mouseY = 0;
  };
  stageEl.addEventListener('pointermove', onPointerMove);
  stageEl.addEventListener('pointerleave', onPointerLeave);

  const onResize = () => {
    if (inst.disposed || !stageEl.isConnected) return;
    const w = Math.max(260, stageEl.clientWidth || 720);
    const h = Math.max(200, stageEl.clientHeight || 256);
    renderer.setSize(w, h, false);
    if (composer) composer.setSize(w, h);
    if (bloomPass) bloomPass.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fitBgPlaneToFrustum();
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
  ro?.observe(stageEl);

  inst.cleanup = () => {
    stageEl.removeEventListener('pointermove', onPointerMove);
    stageEl.removeEventListener('pointerleave', onPointerLeave);
    ro?.disconnect();
  };

  // Mark stage as 3D-upgraded so CSS cleanly switches to the 3D Blender Pack layout!
  stageEl.classList.add('has-vault-3d');

  const tick = (now) => {
    if (inst.disposed) return;
    inst.rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.005, (now - inst.lastTs) / 1000));
    inst.lastTs = now;
    const tSec = now * 0.001;

    // Position pack horizontally to match `.pack-pull-center` (left-balanced on desktop, centered on mobile!)
    const isNarrow = (stageEl.clientWidth || 720) < 700;
    const targetRootX = isNarrow ? 0 : -1.05;
    packRoot.position.x += (targetRootX - packRoot.position.x) * (1 - Math.exp(-8 * dt));

    // Subtle futuristic tunnel parallax
    bgPlane.position.x = -inst.mouseX * 0.45;
    bgPlane.position.y = 0.15 + inst.mouseY * 0.25;

    // Halo rotation & pulse
    haloMesh.rotation.z += dt * (inst.mode === 'charging' ? 4.2 : 0.75);
    haloMat.color.setHex(inst.mode === 'sealed' ? 0xf59e0b : inst.teamHex);
    haloMat.opacity = inst.mode === 'charging' ? 0.92 : inst.mode === 'opened' ? 0.65 : 0.44 + Math.sin(tSec * 2.5) * 0.1;

    // Vortex orbiting particles
    const speedMult = inst.mode === 'charging' ? 5.2 : inst.mode === 'tearing' ? 7.5 : 1.0;
    const radMult = inst.mode === 'charging' ? 0.68 : inst.mode === 'opened' ? 1.25 : 1.0;
    for (let i = 0; i < VORTEX_N; i++) {
      const m = vMeta[i];
      m.ang += dt * m.spd * speedMult;
      const r = m.baseRad * radMult;
      vPos[i * 3] = Math.cos(m.ang) * r;
      vPos[i * 3 + 1] = m.y + Math.sin(tSec * 2.2 + i) * 0.16;
      vPos[i * 3 + 2] = Math.sin(m.ang) * r * 0.6;
    }
    vGeo.attributes.position.needsUpdate = true;

    // Animate Blender 5.2 3D Pack across Sealed / Charging / Tearing / Opened states!
    if (packModel) {
      if (inst.mode === 'sealed') {
        const targetRY = Math.sin(tSec * 0.85) * 0.28 + inst.mouseX * 0.48;
        const targetRX = Math.cos(tSec * 0.7) * 0.08 + inst.mouseY * 0.24;
        packModel.rotation.y += (targetRY - packModel.rotation.y) * (1 - Math.exp(-6 * dt));
        packModel.rotation.x += (targetRX - packModel.rotation.x) * (1 - Math.exp(-6 * dt));
        packModel.position.y = -0.08 + Math.sin(tSec * 2.4) * 0.12;
        if (bloomPass) bloomPass.strength = 0.38;
      } else if (inst.mode === 'charging') {
        // High-energy vibration & zoom surge!
        packModel.rotation.y += dt * 4.5;
        packModel.rotation.z = Math.sin(tSec * 58) * 0.14;
        packModel.position.x = (Math.random() - 0.5) * 0.12;
        packModel.position.y = (Math.random() - 0.5) * 0.10;
        packModel.scale.setScalar(1.16 + Math.sin(tSec * 36) * 0.06);
        teamLight.intensity = 34 + Math.sin(tSec * 40) * 14;
        if (bloomPass) bloomPass.strength = 0.76;
      } else if (inst.mode === 'tearing') {
        inst.tearT = Math.min(1, inst.tearT + dt * 2.6);
        const u = inst.tearT;
        // Physically tear Blender `PackTopCap` upward & spinning off the 3D pouch!!
        if (packTopCap) {
          packTopCap.visible = u < 0.92;
          packTopCap.position.set(
            capRestPos.x + u * 3.8,
            capRestPos.y + u * 2.6,
            capRestPos.z + u * 1.4
          );
          packTopCap.rotation.set(u * 2.2, u * 3.8, -u * 2.9);
        }
        packModel.rotation.z = 0;
        packModel.rotation.y *= 0.88;
        packModel.position.x = 0;
        packModel.position.y = -0.08 - u * 0.65;
        packModel.scale.setScalar(1.14 - u * 0.15);

        // Supernova HDR flash exploding straight out of the pack!
        burstMesh.scale.setScalar(0.55 + u * 1.65);
        burstMesh.rotation.z = u * 1.4;
        burstMat.opacity = Math.sin(u * Math.PI) * 1.0;
        burstMat.color.setHex(inst.teamHex).lerp(new THREE.Color(0xffffff), 0.55);
        if (bloomPass) bloomPass.strength = 0.78 + Math.sin(u * Math.PI) * 0.95;
      } else if (inst.mode === 'opened') {
        packModel.rotation.y = Math.sin(tSec * 1.2) * 0.14;
        packModel.rotation.x = 0.12;
        packModel.position.y = -1.55 + Math.sin(tSec * 2.0) * 0.05;
        burstMat.opacity = Math.max(0, burstMat.opacity - dt * 2.5);
        if (bloomPass) bloomPass.strength = 0.68;
      }
    }

    // Advance 200 Explosion Sparks
    let expDirty = false;
    for (let i = 0; i < EXP_N; i++) {
      if (eLife[i] <= 0) {
        ePos[i * 3 + 1] = -999;
        continue;
      }
      eLife[i] -= dt;
      if (eLife[i] <= 0) {
        ePos[i * 3 + 1] = -999;
      } else {
        eVel[i].y -= 7.2 * dt;
        ePos[i * 3] += eVel[i].x * dt;
        ePos[i * 3 + 1] += eVel[i].y * dt;
        ePos[i * 3 + 2] += eVel[i].z * dt;
      }
      expDirty = true;
    }
    if (expDirty) eGeo.attributes.position.needsUpdate = true;

    if (composer) composer.render();
    else renderer.render(scene, camera);
  };

  inst.rafId = requestAnimationFrame(tick);
  vaultInstances.set(stageEl, inst);
  return inst;
}

export function setPackVault3DState(stageEl, opts) {
  const inst = vaultInstances.get(stageEl);
  if (!inst || inst.disposed) return false;
  inst.setState(opts);
  return true;
}

export function disposePackVault3D(stageEl) {
  if (!stageEl) return;
  const inst = vaultInstances.get(stageEl);
  if (!inst) return;
  inst.disposed = true;
  if (inst.rafId) cancelAnimationFrame(inst.rafId);
  inst.cleanup?.();
  try {
    inst.composer?.dispose?.();
    inst.renderer.dispose();
  } catch { /* ignore */ }
  vaultInstances.delete(stageEl);
}
