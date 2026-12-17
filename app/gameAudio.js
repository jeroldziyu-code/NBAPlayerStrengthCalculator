/* NBA PSI v5.0 — Procedural Web Audio API Arena & Game-Feel SFX Engine
 *
 * 100% Zero-Dependency, Offline-Capable, CSP-Strict (`script-src 'self'`) synthesized sports audio.
 * Unlocked automatically on first user gesture; user mute preference persists in localStorage.
 *
 * Soundboard:
 *  - UI & Draft Wheel: 'tick', 'land', 'hover', 'click', 'swap', 'draftSlam', 'legendWalkout'
 *  - Live Broadcast Court: 'swish', 'threeSplash', 'dunk', 'clank', 'block', 'steal',
 *    'whistle', 'timeout', 'buzzer', 'crowdCheer', 'championFanfare'
 */

const MUTE_KEY = 'psi_sfx_muted_v1';

let audioCtx = null;
let noiseBuf = null;
let muted = false;
let lastHoverTs = 0;

try {
  if (typeof localStorage !== 'undefined') {
    muted = localStorage.getItem(MUTE_KEY) === '1';
  }
} catch {
  muted = false;
}

export function isSfxMuted() {
  return muted;
}

export function setSfxMuted(nextMuted) {
  muted = Boolean(nextMuted);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    }
  } catch { /* ignore storage errors */ }
  return muted;
}

export function toggleSfxMuted() {
  const next = setSfxMuted(!muted);
  if (!next) {
    playSfx('click', { pitch: 1.18 });
  }
  return next;
}

function getCtx() {
  if (muted) return null;
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx) {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 1.6);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuf = buf;
  return buf;
}

function playTone(ctx, {
  type = 'sine',
  freq = 440,
  endFreq = null,
  start = 0,
  dur = 0.12,
  gain = 0.12,
  attack = 0.006,
} = {}) {
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(30, freq), t0);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t0 + dur);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, dur * 0.4));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function playFilteredNoise(ctx, {
  filterType = 'bandpass',
  freq = 1800,
  endFreq = null,
  q = 2.0,
  start = 0,
  dur = 0.16,
  gain = 0.14,
  attack = 0.01,
} = {}) {
  const t0 = ctx.currentTime + start;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.Q.setValueAtTime(q, t0);
  filter.frequency.setValueAtTime(Math.max(80, freq), t0);
  if (endFreq !== null) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), t0 + dur);
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, dur * 0.35));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.03);
}

export function playSfx(name, opts = {}) {
  const ctx = getCtx();
  if (!ctx) return false;
  const vol = Math.max(0.1, Math.min(1.4, Number(opts.volume ?? 1)));

  try {
    switch (name) {
      case 'tick': {
        // Tactile wooden wheel ratchet click (pitch rises slightly with speed)
        const pitch = Number(opts.pitch ?? 1);
        playTone(ctx, { type: 'triangle', freq: 720 * pitch, endFreq: 210 * pitch, dur: 0.032, gain: 0.11 * vol, attack: 0.002 });
        playFilteredNoise(ctx, { filterType: 'highpass', freq: 2400, q: 1.4, dur: 0.022, gain: 0.055 * vol, attack: 0.001 });
        break;
      }

      case 'land': {
        // Resonant arcade drum lock-in thud + bright chime
        playTone(ctx, { type: 'sine', freq: 145, endFreq: 52, dur: 0.22, gain: 0.22 * vol, attack: 0.004 });
        playTone(ctx, { type: 'triangle', freq: 523.25, dur: 0.16, gain: 0.10 * vol, start: 0.03 });
        playTone(ctx, { type: 'triangle', freq: 659.25, dur: 0.22, gain: 0.11 * vol, start: 0.09 });
        playTone(ctx, { type: 'sine', freq: 1046.5, dur: 0.28, gain: 0.08 * vol, start: 0.14 });
        break;
      }

      case 'hover': {
        const now = Date.now();
        if (now - lastHoverTs < 65) return false;
        lastHoverTs = now;
        playTone(ctx, { type: 'sine', freq: 520, endFreq: 680, dur: 0.028, gain: 0.032 * vol, attack: 0.003 });
        break;
      }

      case 'click': {
        const p = Number(opts.pitch ?? 1);
        playTone(ctx, { type: 'triangle', freq: 440 * p, endFreq: 280 * p, dur: 0.045, gain: 0.075 * vol, attack: 0.003 });
        break;
      }

      case 'swap': {
        // Magnetic two-beat card snap
        playTone(ctx, { type: 'sine', freq: 310, endFreq: 490, dur: 0.075, gain: 0.10 * vol, attack: 0.004 });
        playTone(ctx, { type: 'triangle', freq: 580, endFreq: 760, dur: 0.08, gain: 0.085 * vol, start: 0.055, attack: 0.004 });
        break;
      }

      case 'draftSlam': {
        // Crisp trading-card slam onto hardwood
        playTone(ctx, { type: 'sine', freq: 170, endFreq: 58, dur: 0.18, gain: 0.22 * vol, attack: 0.003 });
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 950, q: 1.5, dur: 0.08, gain: 0.12 * vol, attack: 0.003 });
        playTone(ctx, { type: 'triangle', freq: 440, dur: 0.16, gain: 0.09 * vol, start: 0.04 });
        playTone(ctx, { type: 'triangle', freq: 659.25, dur: 0.24, gain: 0.10 * vol, start: 0.10 });
        break;
      }

      case 'legendWalkout': {
        // NBA 2K MyTEAM Dark Matter / Galaxy Opal walkout sting!
        playTone(ctx, { type: 'sine', freq: 130, endFreq: 42, dur: 0.42, gain: 0.26 * vol, attack: 0.005 });
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 700, endFreq: 2600, q: 1.2, dur: 0.28, gain: 0.10 * vol, attack: 0.02 });
        const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        chord.forEach((f, i) => {
          playTone(ctx, { type: i % 2 ? 'triangle' : 'sawtooth', freq: f, dur: 0.44, gain: (0.068 - i * 0.006) * vol, start: 0.05 + i * 0.055, attack: 0.015 });
        });
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 1100, endFreq: 1600, q: 0.9, dur: 0.52, gain: 0.075 * vol, start: 0.14, attack: 0.09 });
        break;
      }

      case 'swish': {
        // Realistic nylon net rip + soft confirm chime
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 3800, endFreq: 1550, q: 2.2, dur: 0.16, gain: 0.15 * vol, attack: 0.008 });
        playTone(ctx, { type: 'sine', freq: 784, endFreq: 988, dur: 0.09, gain: 0.045 * vol, start: 0.02 });
        break;
      }

      case 'threeSplash': {
        // Crisp 3PT splash swish + bright ascending 3-point arcade chime
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 4400, endFreq: 1700, q: 2.0, dur: 0.20, gain: 0.17 * vol, attack: 0.008 });
        playTone(ctx, { type: 'triangle', freq: 659.25, dur: 0.12, gain: 0.08 * vol, start: 0.01 });
        playTone(ctx, { type: 'triangle', freq: 880, dur: 0.14, gain: 0.09 * vol, start: 0.07 });
        playTone(ctx, { type: 'sine', freq: 1318.5, dur: 0.22, gain: 0.085 * vol, start: 0.13 });
        break;
      }

      case 'dunk': {
        // Thunderous rim slam + metallic rattle + mini arena pop!
        playTone(ctx, { type: 'sine', freq: 150, endFreq: 38, dur: 0.30, gain: 0.28 * vol, attack: 0.003 });
        playTone(ctx, { type: 'square', freq: 245, endFreq: 120, dur: 0.11, gain: 0.09 * vol, start: 0.01 });
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 1650, endFreq: 800, q: 3.2, dur: 0.18, gain: 0.15 * vol, start: 0.02, attack: 0.004 });
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 920, endFreq: 1450, q: 0.85, dur: 0.42, gain: 0.085 * vol, start: 0.08, attack: 0.06 });
        break;
      }

      case 'clank': {
        // Metallic double rim clang on missed shot
        playTone(ctx, { type: 'triangle', freq: 390, endFreq: 295, dur: 0.075, gain: 0.095 * vol, attack: 0.002 });
        playTone(ctx, { type: 'square', freq: 620, endFreq: 510, dur: 0.055, gain: 0.04 * vol, start: 0.048, attack: 0.002 });
        break;
      }

      case 'block': {
        // Sharp swat transient + low rejection thump
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 2600, endFreq: 900, q: 1.8, dur: 0.09, gain: 0.19 * vol, attack: 0.002 });
        playTone(ctx, { type: 'sine', freq: 210, endFreq: 68, dur: 0.16, gain: 0.19 * vol, attack: 0.003 });
        break;
      }

      case 'steal': {
        // Quick whip-strip sound
        playFilteredNoise(ctx, { filterType: 'highpass', freq: 2200, q: 1.5, dur: 0.07, gain: 0.12 * vol, attack: 0.002 });
        playTone(ctx, { type: 'triangle', freq: 520, endFreq: 880, dur: 0.085, gain: 0.085 * vol, start: 0.02 });
        break;
      }

      case 'whistle':
      case 'timeout': {
        // Authentic dual-tone referee pea whistle trill
        const t0 = ctx.currentTime;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const g = ctx.createGain();
        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(2820, t0);
        osc2.frequency.setValueAtTime(3040, t0);
        lfo.frequency.setValueAtTime(28, t0);
        lfoGain.gain.setValueAtTime(85, t0);
        lfo.connect(lfoGain);
        lfoGain.connect(osc1.frequency);
        const dur = name === 'timeout' ? 0.34 : 0.22;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.09 * vol, t0 + 0.015);
        g.gain.setValueAtTime(0.085 * vol, t0 + dur - 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc1.connect(g);
        osc2.connect(g);
        g.connect(ctx.destination);
        osc1.start(t0); osc2.start(t0); lfo.start(t0);
        osc1.stop(t0 + dur + 0.02); osc2.stop(t0 + dur + 0.02); lfo.stop(t0 + dur + 0.02);
        break;
      }

      case 'buzzer': {
        // Arena quarter/game horn buzzer
        const dur = Number(opts.dur ?? 0.65);
        playTone(ctx, { type: 'sawtooth', freq: 118, dur, gain: 0.13 * vol, attack: 0.01 });
        playTone(ctx, { type: 'sawtooth', freq: 157, dur, gain: 0.10 * vol, attack: 0.01 });
        playTone(ctx, { type: 'square', freq: 236, dur, gain: 0.05 * vol, attack: 0.01 });
        break;
      }

      case 'crowdCheer': {
        // Warm roaring stadium swell
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 880, endFreq: 1550, q: 0.75, dur: 0.72, gain: 0.12 * vol, attack: 0.14 });
        break;
      }

      case 'championFanfare': {
        // Championship horn + victory brass triad + arena roar!
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 950, endFreq: 1750, q: 0.7, dur: 1.25, gain: 0.13 * vol, attack: 0.16 });
        const notes = [
          [523.25, 0.00, 0.18],
          [659.25, 0.14, 0.18],
          [783.99, 0.28, 0.20],
          [1046.5, 0.44, 0.58],
          [783.99, 0.44, 0.58],
          [523.25, 0.44, 0.58],
        ];
        for (const [f, st, d] of notes) {
          playTone(ctx, { type: 'triangle', freq: f, start: st, dur: d, gain: 0.11 * vol, attack: 0.012 });
        }
        break;
      }

      case 'packRip': {
        // Crisp foil tear zip + glittering pack-burst chord!
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 2600, endFreq: 5600, q: 1.4, dur: 0.22, gain: 0.16 * vol, attack: 0.008 });
        playTone(ctx, { type: 'sine', freq: 165, endFreq: 54, dur: 0.28, gain: 0.24 * vol, start: 0.12, attack: 0.005 });
        [587.33, 880, 1174.66, 1760].forEach((f, idx) => {
          playTone(ctx, { type: 'triangle', freq: f, start: 0.14 + idx * 0.045, dur: 0.34, gain: (0.08 - idx * 0.008) * vol, attack: 0.01 });
        });
        break;
      }

      case 'greenRelease': {
        // Iconic NBA 2K Green Release crystalline chime!
        playTone(ctx, { type: 'sine', freq: 880, dur: 0.14, gain: 0.14 * vol, attack: 0.003 });
        playTone(ctx, { type: 'triangle', freq: 1318.5, dur: 0.20, gain: 0.12 * vol, start: 0.045, attack: 0.004 });
        playTone(ctx, { type: 'sine', freq: 1760, dur: 0.32, gain: 0.11 * vol, start: 0.09, attack: 0.005 });
        break;
      }

      case 'cardLift': {
        playFilteredNoise(ctx, { filterType: 'highpass', freq: 2100, q: 1.2, dur: 0.045, gain: 0.06 * vol, attack: 0.002 });
        playTone(ctx, { type: 'sine', freq: 380, endFreq: 540, dur: 0.055, gain: 0.065 * vol, attack: 0.003 });
        break;
      }

      case 'cardRiffle': {
        // Authentic silky casino poker riffle-shuffle ("哗啦啦啦啦") — synced 1:1 with 0.042s 3D card arcs!
        const nFlaps = 18;
        for (let i = 0; i < nFlaps; i++) {
          const st = i * 0.042 + Math.sin(i * 0.55) * 0.003;
          const f = 1950 + (i / nFlaps) * 1650 + (i % 2 ? 240 : -120);
          playFilteredNoise(ctx, { filterType: 'bandpass', freq: f, q: 2.6, start: st, dur: 0.026, gain: (0.09 + (i / nFlaps) * 0.045) * vol, attack: 0.003 });
          playTone(ctx, { type: 'triangle', freq: 340 + i * 22, endFreq: 185, start: st, dur: 0.020, gain: 0.030 * vol, attack: 0.002 });
        }
        // Soft crisp waterfall bridge snap as the final cards interleave
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 3100, endFreq: 1350, q: 1.5, start: 0.78, dur: 0.11, gain: 0.115 * vol, attack: 0.005 });
        break;
      }

      case 'cardFan': {
        // Silky magician's ribbon-fan unroll swoosh synced with staggered 11-card polar arc!
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 1350, endFreq: 4300, q: 1.4, dur: 0.36, gain: 0.105 * vol, attack: 0.018 });
        for (let i = 0; i < 9; i++) {
          playFilteredNoise(ctx, { filterType: 'highpass', freq: 2300 + i * 200, q: 1.9, start: i * 0.026, dur: 0.026, gain: 0.048 * vol, attack: 0.002 });
        }
        break;
      }

      case 'cardPull': {
        // Tactile crisp cardstock slide-out zip ("拔出来一张")
        playFilteredNoise(ctx, { filterType: 'bandpass', freq: 2200, endFreq: 4800, q: 1.8, dur: 0.14, gain: 0.12 * vol, attack: 0.006 });
        playTone(ctx, { type: 'sine', freq: 420, endFreq: 780, dur: 0.14, gain: 0.08 * vol, attack: 0.005 });
        break;
      }

      case 'cardFlip': {
        // Crisp mid-air card snap flip + refined reveal chord ("再打开")
        playFilteredNoise(ctx, { filterType: 'highpass', freq: 2800, q: 1.6, dur: 0.055, gain: 0.13 * vol, attack: 0.002 });
        playTone(ctx, { type: 'sine', freq: 185, endFreq: 72, dur: 0.16, gain: 0.16 * vol, start: 0.04, attack: 0.004 });
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          playTone(ctx, { type: 'triangle', freq: f, start: 0.06 + idx * 0.038, dur: 0.34, gain: (0.075 - idx * 0.008) * vol, attack: 0.008 });
        });
        break;
      }

      case 'comboPop': {
        // Balatro-style ascending harmonic pitch pop for sequential synergy multipliers!
        const step = Math.max(0, Math.min(8, Number(opts.step ?? 0)));
        const baseFreq = 440 * Math.pow(1.12246, step); // ascending whole-tone / pentatonic climb!
        playTone(ctx, { type: 'triangle', freq: baseFreq, endFreq: baseFreq * 1.06, dur: 0.13, gain: 0.11 * vol, attack: 0.004 });
        playTone(ctx, { type: 'sine', freq: baseFreq * 1.5, dur: 0.15, gain: 0.06 * vol, start: 0.025, attack: 0.004 });
        break;
      }

      default:
        return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function playBroadcastEventSfx(ev, g = null, { speedMs = 450 } = {}) {
  if (!ev || muted) return false;
  // Slightly soften rapid 4x playback so fast simulation sounds crisp rather than noisy
  const vol = speedMs < 240 ? 0.55 : speedMs < 500 ? 0.82 : 1.0;
  switch (ev.type) {
    case 'dunk':
      return playSfx('dunk', { volume: vol });
    case 'made_3':
      playSfx('threeSplash', { volume: vol });
      if (ev.isClutch || (g && g.runPts >= 8)) playSfx('crowdCheer', { volume: vol * 0.75 });
      return true;
    case 'made_2':
      return playSfx('swish', { volume: vol });
    case 'and1':
      playSfx('whistle', { volume: vol * 0.75 });
      playSfx('dunk', { volume: vol * 0.75 });
      return true;
    case 'ft':
      return playSfx((ev.deltaA || ev.deltaB) ? 'swish' : 'clank', { volume: vol * 0.65 });
    case 'block':
      return playSfx('block', { volume: vol });
    case 'steal':
      return playSfx('steal', { volume: vol });
    case 'miss':
    case 'oreb':
      return playSfx('clank', { volume: vol * 0.65 });
    case 'foul':
    case 'foul_out':
      return playSfx('whistle', { volume: vol * 0.72 });
    case 'timeout':
      return playSfx('timeout', { volume: vol * 0.85 });
    case 'quarter_end':
      return playSfx('buzzer', { volume: vol * 0.85, dur: 0.45 });
    case 'game_end':
      playSfx('buzzer', { volume: 1.0, dur: 0.72 });
      playSfx('crowdCheer', { volume: 0.95 });
      return true;
    default:
      return false;
  }
}
