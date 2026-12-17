/* NBA PSI v6.0 — Playable Arcade Gameplay Engine
 *
 * Transforms live simulation from passive watching into genuine hands-on gameplay:
 *  1. 4-Card Live Play-Calling Deck (Balatro-style tactile cards + 1-4 hotkeys)
 *  2. NBA 2K-Style Curved Arc Shot Timing Meter ("GREEN RELEASE!!")
 *     - Non-linear jump-shot animation curve (smooth gather -> crisp release peak)
 *     - Dynamic Emerald Green Window scaled to real shooter rating & stamina
 *     - Instant click/tap/Spacebar execution + multi-sensory flash & SFX
 */

import { LIVE_PLAY_CARDS } from './pbpEngine.js';
import { L, playerShortName } from './i18n.js';
import { renderAvatarHtml } from './headshots.js';
import { playSfx } from './gameAudio.js';
import { burstParticles } from './gameFx.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderPlayCallDeckHtml(g, userSide, { arcadeClutch = true, isLivePlayable = false } = {}) {
  if (!isLivePlayable || !g || g.finished) return '';
  const activeSide = userSide === 'B' ? 'B' : 'A';
  const queued = activeSide === 'B' ? g.queuedPlayB : g.queuedPlayA;
  const isUserPoss = userSide === 'both' || g.possession === activeSide;

  return `
    <div class="playdeck-bar" id="arena-playdeck-bar">
      <div class="playdeck-cards" role="group" aria-label="${esc(L('Live Play Calling Cards', '实时战术卡牌指令'))}">
        ${LIVE_PLAY_CARDS.map((card) => {
          const isActive = queued === card.id;
          return `
            <button type="button" class="play-card role-${card.role} ${isActive ? 'is-queued' : ''}" data-playcall="${card.id}" title="${esc(L(card.descEn, card.descZh))}">
              <span class="play-card-key num">${card.key}</span>
              <span class="play-card-icon">${card.icon}</span>
              <span class="play-card-name">${esc(L(card.en, card.zh))}</span>
              ${isActive ? `<span class="play-card-armed">${L('ARMED', '已就绪')}</span>` : ''}
            </button>`;
        }).join('')}
      </div>

      <div class="playdeck-actions">
        <button type="button" class="arcade-shot-cta ${isUserPoss ? '' : 'is-def'}" id="btn-arcade-take-shot" title="${esc(L('Launch interactive NBA 2K Shot Timing Meter for this possession!', '触发 NBA 2K 绿色完美出手时机条，亲自决定本回合命中！'))}">
          <span class="arcade-shot-icon">${isUserPoss ? '🎯' : '✋'}</span>
          <span>${isUserPoss ? L('TAKE THE SHOT!', '亲自出手 (绿条)!') : L('CONTEST / SWAT!', '亲自封盖干扰!')}</span>
        </button>
        <button type="button" class="lab-btn lab-btn-sm ${arcadeClutch ? 'lab-btn-primary' : ''}" id="btn-arcade-clutch-toggle" title="${esc(L('Automatically trigger Shot Timing Meter during Q4/OT Clutch moments', '末节关键时刻自动弹出 2K 绿条出手时机交互'))}">
          ⚡ ${L('Clutch Meter', '关键绿条')}: ${arcadeClutch ? L('ON', '开') : L('OFF', '关')}
        </button>
      </div>
    </div>
  `;
}

let activeMeterCleanup = null;

export function cancelActiveShotMeter() {
  if (activeMeterCleanup) {
    activeMeterCleanup();
    activeMeterCleanup = null;
  }
}

/**
 * Launch the interactive NBA 2K Curved Arc Shot Timing / Defensive Contest Meter!
 * Returns a cancel function. Calls `onResolve({ timing, defContest, shooterId, zone })` cleanly once!
 */
export function launchShotMeterOverlay({
  hostEl,
  shooter,
  zone = 'three',
  greenWidth = 0.18,
  mode = 'shoot', // 'shoot' | 'defend'
  onResolve,
} = {}) {
  cancelActiveShotMeter();
  if (!hostEl || !shooter) {
    onResolve?.({ timing: 'good', defContest: null, shooterId: shooter?.id, zone });
    return () => {};
  }

  const isDef = mode === 'defend';
  // Position green window centered around 0.72 on the curved arc (authentic 2K jump-shot peak!)
  const greenCenter = 0.72;
  const gStart = Math.max(0.48, greenCenter - greenWidth * 0.5);
  const gEnd = Math.min(0.92, greenCenter + greenWidth * 0.5);

  const zLbl = isDef
    ? L('TIMED CONTEST / SWAT!', '抓准时机起跳封盖！')
    : zone === 'three'
      ? L('DEEP 3-POINTER', '外线三分出手')
      : zone === 'rim'
        ? L('RIM ATTACK / SLAM', '强杀篮下终结')
        : L('MID-RANGE PULL-UP', '中距离干拔跳投');

  const overlay = document.createElement('div');
  overlay.className = `shotmeter-overlay ${isDef ? 'is-defend' : 'is-shoot'}`;
  overlay.innerHTML = `
    <div class="shotmeter-card">
      <div class="shotmeter-head">
        ${renderAvatarHtml(shooter.player, { size: 'sm', ver: shooter.inst?.ver, tm: shooter.inst?.tm, accent: isDef ? 'red' : 'gold', priority: true })}
        <div>
          <div class="shotmeter-kicker">${esc(zLbl)}</div>
          <div class="shotmeter-name">${esc(playerShortName(shooter.player || shooter.nameEn))}</div>
        </div>
      </div>

      <div class="shotmeter-arc-wrap">
        <div class="shotmeter-track">
          <div class="shotmeter-green-zone" style="left:${(gStart * 100).toFixed(1)}%;width:${((gEnd - gStart) * 100).toFixed(1)}%"></div>
          <div class="shotmeter-needle" id="shotmeter-needle"></div>
        </div>
        <div class="shotmeter-scale-labels">
          <span>${L('EARLY', '过早')}</span>
          <span style="color:#34D399;font-weight:800">${isDef ? L('PERFECT SWAT', '完美封盖') : L('GREEN RELEASE', '完美绿条')}</span>
          <span>${L('LATE', '过晚')}</span>
        </div>
      </div>

      <div class="shotmeter-result" id="shotmeter-result">
        ${L('CLICK / TAP / PRESS SPACE IN THE GREEN ZONE!', '在绿色区域点击屏幕或按空格键释放！')}
      </div>
    </div>
  `;
  hostEl.innerHTML = '';
  hostEl.appendChild(overlay);

  let rafId = null;
  let resolved = false;
  let startTs = performance.now();
  let curPos = 0;
  const sweepMs = 1120; // crisp NBA 2K timing window speed!

  const needle = overlay.querySelector('#shotmeter-needle');
  const resEl = overlay.querySelector('#shotmeter-result');

  const cleanup = () => {
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKey);
    overlay.removeEventListener('pointerdown', onRelease);
    if (activeMeterCleanup === cleanup) activeMeterCleanup = null;
  };
  activeMeterCleanup = cleanup;

  const commitRelease = (timedOut = false) => {
    if (resolved) return;
    resolved = true;
    cleanup();

    const inGreen = !timedOut && curPos >= gStart && curPos <= gEnd;
    const nearGreen = !timedOut && curPos >= gStart - 0.13 && curPos <= gEnd + 0.13;

    let timing = null;
    let defContest = null;
    let badgeTxt = '';
    let cls = '';

    if (isDef) {
      if (inGreen) {
        defContest = 'swat';
        badgeTxt = L('✋ PERFECT CONTEST / SWAT!', '✋ 完美时机干扰 / 血帽预警！');
        cls = 'is-green';
        playSfx('greenRelease');
      } else if (nearGreen) {
        defContest = 'tight';
        badgeTxt = L('🟡 GOOD CONTEST', '🟡 良好防守干扰');
        cls = 'is-good';
        playSfx('click');
      } else {
        defContest = null;
        badgeTxt = L('🔴 LATE CLOSEOUT', '🔴 扑防偏慢');
        cls = 'is-late';
        playSfx('clank', { volume: 0.6 });
      }
    } else {
      if (inGreen) {
        timing = 'green';
        badgeTxt = L('💚 EXCELLENT! GREEN RELEASE!!', '💚 完美绿条！手起刀落！');
        cls = 'is-green';
        playSfx('greenRelease');
        const r = overlay.getBoundingClientRect();
        burstParticles({ x: r.left + r.width * 0.5, y: r.top + r.height * 0.5, colors: ['#10B981', '#34D399', '#FDE047', '#FFFFFF'], count: 38, spread: 8.5 });
      } else if (nearGreen) {
        timing = 'good';
        badgeTxt = L('🟡 SLIGHTLY EARLY / LATE (GOOD)', '🟡 略早/略晚（正常命中率）');
        cls = 'is-good';
        playSfx('click');
      } else {
        timing = 'late';
        badgeTxt = timedOut ? L('⏱ AUTO RELEASE', '⏱ 自动出手') : L('🔴 VERY EARLY / LATE!', '🔴 出手时机偏差！');
        cls = 'is-late';
        playSfx('clank', { volume: 0.65 });
      }
    }

    overlay.classList.add(cls);
    if (resEl) resEl.textContent = badgeTxt;

    setTimeout(() => {
      overlay.remove();
      onResolve?.({ timing, defContest, shooterId: shooter.id, zone });
    }, inGreen ? 360 : 240);
  };

  const onRelease = (e) => {
    e.preventDefault();
    e.stopPropagation();
    commitRelease(false);
  };
  const onKey = (e) => {
    if (e.code === 'Space' || e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      commitRelease(false);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      commitRelease(true);
    }
  };
  overlay.addEventListener('pointerdown', onRelease);
  window.addEventListener('keydown', onKey);

  const step = (now) => {
    if (resolved) return;
    const elapsed = now - startTs;
    const raw = elapsed / sweepMs;
    if (raw >= 2.2) {
      commitRelease(true);
      return;
    }
    // Ping-pong smooth ease curve (gather -> fast release apex!)
    const cycle = raw <= 1.0 ? raw : Math.max(0, 2.0 - raw);
    // Authentic NBA 2K slightly accelerated gather curve
    curPos = Math.pow(cycle, 0.88);
    if (needle) {
      needle.style.left = `${(curPos * 100).toFixed(1)}%`;
      needle.classList.toggle('in-green', curPos >= gStart && curPos <= gEnd);
    }
    rafId = requestAnimationFrame(step);
  };
  rafId = requestAnimationFrame(step);

  return cleanup;
}
