// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game boots straight into wave 1 — there is no title
// screen; the title and the systems live in the HUD. Screens: play, shop
// (between waves), paused, game over.
//
// ?seed=N fixes the spawn pattern. ?shot=cover|shop|boss|end (with &seed=N)
// stages that scene instead of running the loop, paints it three times and sets
// window.__shotReady.

import { WIDTH, HEIGHT, STEP, DEFAULT_SEED } from './config.js';
import { Input } from './input.js';
import { World } from './world.js';
import { render } from './render.js';
import { stageShot } from './shots.js';
import { createFx } from './fx.js';

const SHOT_NAMES = new Set(['cover', 'shop', 'boss', 'end']);

// Tiny WebAudio beeps (oscillator only, no audio files, no network).
// [startHz, endHz, seconds, wave, volume, minGapSeconds]
const TONES = Object.freeze({
  fire: [720, 390, 0.035, 'triangle', 0.014, 0.045],
  kill: [230, 78, 0.085, 'triangle', 0.033, 0.025],
  pickup: [1050, 1460, 0.055, 'sine', 0.015, 0.055],
  hit: [145, 45, 0.16, 'sawtooth', 0.035, 0.1],
  boss: [65, 105, 0.28, 'sawtooth', 0.04, 0.3],
  bossburst: [130, 55, 0.16, 'triangle', 0.03, 0.15],
  bosskill: [280, 40, 0.4, 'sawtooth', 0.04, 0.3],
  overdrive: [210, 900, 0.24, 'triangle', 0.035, 0.2],
  buy: [620, 1240, 0.1, 'sine', 0.025, 0.06],
  medal: [880, 1760, 0.14, 'sine', 0.02, 0.12],
  dash: [340, 95, 0.08, 'triangle', 0.022, 0.08],
  waveclear: [440, 880, 0.18, 'sine', 0.025, 0.2],
  over: [190, 37, 0.42, 'triangle', 0.04, 0.3],
});

function readSeed(parameters) {
  const raw = parameters.get('seed');
  if (raw === null) return DEFAULT_SEED;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed >>> 0 : DEFAULT_SEED;
}

function readShot(parameters) {
  const requested = parameters.get('shot');
  return SHOT_NAMES.has(requested) ? requested : null;
}

class AudioBus {
  constructor() {
    this.context = null;
    this.disabled = false;
    this.last = new Map();
  }

  unlock() {
    if (this.disabled) return;
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) {
        this.disabled = true;
        return;
      }
      if (!this.context) this.context = new Context();
      if (this.context.state === 'suspended') this.context.resume().catch(() => {});
    } catch {
      this.disabled = true;
    }
  }

  play(name) {
    if (!this.context || this.disabled || this.context.state !== 'running') return;
    const tone = TONES[name];
    if (!tone) return;
    const [start, end, duration, type, volume, gap] = tone;
    const now = this.context.currentTime;
    const previous = this.last.get(name) ?? -Infinity;
    if (now - previous < gap) return;
    this.last.set(name, now);
    try {
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(start, now);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, end), now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(gain);
      gain.connect(this.context.destination);
      oscillator.start(now);
      oscillator.stop(now + duration + 0.025);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    } catch {
      // Audio failure never stops the loop.
    }
  }
}

const canvas = document.querySelector('#game');
const status = document.querySelector('#status');
const ctx = canvas.getContext('2d', { alpha: false });

if (!ctx) {
  status.textContent = 'Canvas 2D is not available in this browser.';
  throw new Error('Canvas 2D unavailable');
}

const parameters = new URLSearchParams(location.search);
const seed = readSeed(parameters);
const shot = readShot(parameters);

window.__shotReady = false;
window.__shotError = null;

const audio = new AudioBus();
const input = new Input(canvas);
let world = new World(seed, { persist: !shot });
const reefFx = createFx();

function resizeCanvas() {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const targetWidth = Math.round(WIDTH * ratio);
  const targetHeight = Math.round(HEIGHT * ratio);
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function paint(pointer = input.pointer) {
  resizeCanvas();
  render(ctx, world, pointer);
  reefFx.draw(ctx);
}

// The one-line spoken summary of the run, for the screen-reader status line.
function announceText() {
  const accuracy = world.ledger.shots ? Math.round(world.ledger.hits / world.ledger.shots * 100) : 0;
  if (world.phase === 'over') {
    return `Game over. Final score ${world.score}. Wave ${world.wave}. ${world.totalKills} kills. Accuracy ${accuracy} percent. ${world.medals.size} medals. Press R to dive again.`;
  }
  if (world.paused) return 'Paused. P or Escape to resume.';
  if (world.phase === 'shop') {
    return `Shop after wave ${world.wave}. ${world.coins} motes. Use keys 1 to 8 or click an upgrade card.`;
  }
  return `Wave ${world.wave}. Score ${world.score}. ${world.player.lives} lives. ${world.enemies.length} enemies left.`;
}

function announce() {
  status.textContent = announceText();
}

function unlockAudio() {
  if (!shot) audio.unlock();
}
window.addEventListener('pointerdown', unlockAudio, { passive: true });
window.addEventListener('keydown', unlockAudio);
window.addEventListener('blur', () => {
  if (!shot && world.phase !== 'over') {
    world.paused = true;
    input.clear();
    announce();
  }
});
window.addEventListener('resize', () => paint());

// Stage one screenshot scene, paint it three times (so the canvas settles),
// then stop: screenshot mode never runs the loop.
async function runShot() {
  try {
    const pointer = await stageShot(shot, world);
    paint(pointer);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    paint(pointer);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    paint(pointer);
    announce();
    window.__shotReady = true;
  } catch (error) {
    window.__shotError = String(error);
    status.textContent = String(error);
    console.error(error);
  }
}

// One fixed step of play: read input, advance the world, play its sounds,
// refresh the spoken summary when the situation changed or 2 s passed.
function advance(state, controls) {
  const events = world.step(controls, STEP);
  state.lastPhase = world.phase;
  for (const event of events) {
    audio.play(event.type);
    reefFx.react(event, world);
  }
  reefFx.update(STEP, world);
  state.announcementElapsed += STEP;
  const key = `${world.phase}:${world.wave}:${world.paused}:${world.player.lives}`;
  if (key !== state.lastAnnouncement || state.announcementElapsed >= 2) {
    announce();
    state.announcementElapsed = 0;
    state.lastAnnouncement = key;
  }
}

function runLoop() {
  let previous = performance.now();
  let accumulator = 0;
  const state = {
    lastPhase: world.phase,
    lastAnnouncement: '',
    announcementElapsed: 0,
  };

  function frame(now) {
    accumulator += Math.min(0.1, Math.max(0, (now - previous) / 1000));
    previous = now;
    while (accumulator >= STEP) {
      // Entering the shop clears held fire and queued clicks, so a shot held
      // through the last kill never becomes an accidental purchase.
      if (world.phase === 'shop' && state.lastPhase !== 'shop') input.clear();
      const controls = input.read();
      if (controls.restart && world.phase === 'over') {
        world = new World(seed);
        reefFx.reset();
        input.clear();
        state.lastAnnouncement = '';
        state.lastPhase = world.phase;
      }
      advance(state, controls);
      accumulator -= STEP;
    }
    paint();
    window.__shotReady = true;
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

async function boot() {
  // The first frame is already a live arena, including while a replay is staged.
  paint();
  announce();

  if (shot) {
    await runShot();
    return;
  }
  runLoop();
}

boot();
