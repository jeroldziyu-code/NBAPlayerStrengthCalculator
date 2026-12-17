/* NBA PSI v6.0 — Marvel Snap / Hearthstone / Balatro Drag-and-Drop Card Physics & Synergy Combo Pops
 *
 * Features:
 *  - True Pointer Drag-and-Drop (mouse + touch) from Candidate Trading Cards -> Half-Court / Bench Slots!
 *  - True Pointer Drag-and-Drop between filled Half-Court & Bench cards to physically rearrange lineups!
 *  - Velocity-based Balatro card tilt while airborne + glowing Hearthstone curved targeting tether!
 *  - Color-coded magnetic drop target highlights (Natural = Emerald, Flex = Amber, Hard OOP = Red)!
 *  - Balatro-style sequential floating multiplier/synergy combo popups with rising harmonic pitch chimes!
 */

import { SLOTS_8MAN } from './sim5v5.js';
import { playSfx } from './gameAudio.js';
import { burstParticles, prefersReducedMotion } from './gameFx.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ===================================================
   1. BALATRO-STYLE SEQUENTIAL SYNERGY COMBO POPUPS
   =================================================== */
export function spawnComboPops(anchorEl, chips = []) {
  if (!anchorEl || !chips.length || typeof document === 'undefined' || prefersReducedMotion()) return;
  const rect = anchorEl.getBoundingClientRect();
  if (!rect.width && !rect.height) return;

  chips.slice(0, 4).forEach((chip, idx) => {
    setTimeout(() => {
      const pop = document.createElement('div');
      pop.className = `balatro-combo-pop kind-${chip.kind || 'gold'}`;
      pop.textContent = chip.text;
      const offsetX = (idx - (Math.min(4, chips.length) - 1) * 0.5) * 34;
      pop.style.left = `${Math.round(rect.left + rect.width * 0.5 + offsetX)}px`;
      pop.style.top = `${Math.round(rect.top + rect.height * 0.35 - idx * 24)}px`;
      document.body.appendChild(pop);
      playSfx('comboPop', { step: idx });
      setTimeout(() => pop.remove(), 1150);
    }, idx * 140);
  });
}

/* ===================================================
   2. TRUE POINTER DRAG-AND-DROP CARD ENGINE
   =================================================== */
let activeDragTeardown = null;

export function cancelActiveCardDrag() {
  if (activeDragTeardown) {
    activeDragTeardown();
    activeDragTeardown = null;
  }
}

export function bindDraftCardDragDrop(container, {
  mySide = 'A',
  evaluateFitTier = () => 'natural',
  onDraftCardToSlot,
  onSwapSlots,
} = {}) {
  if (!container || typeof window === 'undefined') return;
  cancelActiveCardDrag();

  const startDrag = (e, dragMeta) => {
    // Only primary mouse button or touch; ignore clicks directly on <select>, <input>, or CTA <button>
    if (e.button && e.button !== 0) return;
    if (e.target.closest('select, input, option, .btn-pick-cand')) return;

    const srcEl = dragMeta.el;
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    let ghost = null;
    let tetherCanvas = null;
    let tetherCtx = null;
    let lastX = startX;
    let hoveredSlot = null;

    const dropSelector = dragMeta.kind === 'candidate'
      ? `.court-slot-card.is-empty[data-drop-side="${mySide}"]`
      : `.court-slot-card[data-swap-side="${dragMeta.side}"]`;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (ghost) { ghost.remove(); ghost = null; }
      if (tetherCanvas) { tetherCanvas.remove(); tetherCanvas = null; }
      srcEl.classList.remove('is-drag-origin');
      container.querySelectorAll('.court-slot-card').forEach((el) => {
        el.classList.remove('is-drop-ready', 'is-drop-hover', 'drop-tier-natural', 'drop-tier-flex', 'drop-tier-hard_oop');
      });
      if (activeDragTeardown === cleanup) activeDragTeardown = null;
    };
    activeDragTeardown = cleanup;

    const beginVisualDrag = () => {
      dragging = true;
      srcEl.classList.add('is-drag-origin');
      playSfx('cardLift');

      // Spawn lightweight fixed tether canvas for Hearthstone-style glowing aim curve!
      if (!prefersReducedMotion()) {
        tetherCanvas = document.createElement('canvas');
        tetherCanvas.className = 'drag-tether-canvas';
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        tetherCanvas.width = Math.round(window.innerWidth * dpr);
        tetherCanvas.height = Math.round(window.innerHeight * dpr);
        tetherCanvas.style.width = `${window.innerWidth}px`;
        tetherCanvas.style.height = `${window.innerHeight}px`;
        tetherCtx = tetherCanvas.getContext('2d');
        tetherCtx?.setTransform(dpr, 0, 0, dpr, 0, 0);
        document.body.appendChild(tetherCanvas);
      }

      // Clone card as crisp elevated ghost!
      const rect = srcEl.getBoundingClientRect();
      ghost = srcEl.cloneNode(true);
      ghost.classList.add('drag-ghost-card');
      ghost.style.width = `${Math.min(180, rect.width)}px`;
      ghost.style.left = `${startX}px`;
      ghost.style.top = `${startY}px`;
      document.body.appendChild(ghost);

      // Highlight every valid target slot on the Half-Court / Bench Dugout!
      container.querySelectorAll(dropSelector).forEach((slotEl) => {
        const sIdx = Number(slotEl.dataset.dropIdx ?? slotEl.dataset.swapIdx);
        if (dragMeta.kind === 'swap' && sIdx === dragMeta.srcIdx) return;
        const tier = dragMeta.kind === 'candidate'
          ? evaluateFitTier(dragMeta.pid, dragMeta.ver, sIdx)
          : 'natural';
        slotEl.classList.add('is-drop-ready', `drop-tier-${tier}`);
      });
    };

    const drawTether = (cx, cy, color) => {
      if (!tetherCtx || !tetherCanvas) return;
      tetherCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      const midX = (startX + cx) * 0.5;
      const midY = Math.min(startY, cy) - 65;
      tetherCtx.save();
      tetherCtx.strokeStyle = color;
      tetherCtx.lineWidth = 3.5;
      tetherCtx.setLineDash([8, 6]);
      tetherCtx.shadowColor = color;
      tetherCtx.shadowBlur = 10;
      tetherCtx.beginPath();
      tetherCtx.moveTo(startX, startY);
      tetherCtx.quadraticCurveTo(midX, midY, cx, cy);
      tetherCtx.stroke();
      tetherCtx.fillStyle = color;
      tetherCtx.beginPath();
      tetherCtx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      tetherCtx.fill();
      tetherCtx.restore();
    };

    const onMove = (ev) => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!dragging) {
        if (dist < 9) return;
        beginVisualDrag();
      }
      ev.preventDefault();
      const vx = ev.clientX - lastX;
      lastX = ev.clientX;
      const tilt = Math.max(-18, Math.min(18, vx * 0.72));
      if (ghost) {
        ghost.style.left = `${ev.clientX}px`;
        ghost.style.top = `${ev.clientY}px`;
        ghost.style.transform = `translate(-50%, -50%) scale(1.06) rotate(${tilt.toFixed(1)}deg)`;
      }

      // Hit-test valid drop slot under pointer
      const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.(dropSelector) || null;
      if (hoveredSlot && hoveredSlot !== under) hoveredSlot.classList.remove('is-drop-hover');
      hoveredSlot = under;
      let tetherCol = '#3B82F6';
      if (hoveredSlot) {
        hoveredSlot.classList.add('is-drop-hover');
        if (hoveredSlot.classList.contains('drop-tier-hard_oop')) tetherCol = '#EF4444';
        else if (hoveredSlot.classList.contains('drop-tier-flex')) tetherCol = '#F59E0B';
        else tetherCol = '#10B981';
      }
      drawTether(ev.clientX, ev.clientY, tetherCol);
    };

    const onUp = (ev) => {
      if (!dragging) {
        cleanup();
        return;
      }
      const target = hoveredSlot;
      cleanup();
      if (!target) {
        playSfx('click', { pitch: 0.75 });
        return;
      }
      const dropIdx = Number(target.dataset.dropIdx ?? target.dataset.swapIdx);
      if (!Number.isFinite(dropIdx)) return;

      const r = target.getBoundingClientRect();
      burstParticles({
        x: r.left + r.width * 0.5,
        y: r.top + r.height * 0.5,
        colors: ['#10B981', '#F59E0B', '#3B82F6', '#FFFFFF'],
        count: 26,
        spread: 6.8,
      });

      if (dragMeta.kind === 'candidate') {
        onDraftCardToSlot?.(dragMeta.pid, dragMeta.ver, dropIdx, target);
      } else if (dragMeta.kind === 'swap' && dropIdx !== dragMeta.srcIdx) {
        onSwapSlots?.(dragMeta.side, dragMeta.srcIdx, dropIdx, target);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Wire draggable candidate trading cards
  container.querySelectorAll('.draft-tc-card[data-drag-pid]').forEach((card) => {
    if (card.dataset.dragBound === '1') return;
    card.dataset.dragBound = '1';
    card.addEventListener('pointerdown', (e) => {
      startDrag(e, {
        kind: 'candidate',
        el: card,
        pid: card.dataset.dragPid,
        ver: card.dataset.dragVer,
      });
    });
  });

  // Wire draggable filled Half-Court & Bench cards for physical drag-to-swap!
  container.querySelectorAll('.court-slot-card.is-filled.is-swappable[data-swap-side]').forEach((card) => {
    if (card.dataset.dragBound === '1') return;
    card.dataset.dragBound = '1';
    card.addEventListener('pointerdown', (e) => {
      startDrag(e, {
        kind: 'swap',
        el: card,
        side: card.dataset.swapSide,
        srcIdx: Number(card.dataset.swapIdx),
      });
    });
  });
}

export function formatSlotName(idx) {
  return SLOTS_8MAN[idx] || 'PG';
}
