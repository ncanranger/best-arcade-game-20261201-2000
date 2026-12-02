// Keyboard and pointer input. Held keys give a steering direction and the aim point;
// one-shot presses (dash, overdrive, pause, restart, confirm, shop keys) are queued
// and taken once by the loop, so a press between two frames is never lost and never
// counted twice. Shop clicks land as card indexes; the world decides in shop phase
// whether a click may buy, so a click held through a wave clear cannot spend motes.

import { WIDTH, HEIGHT, SHOP, UPGRADES, shopCardRect } from './config.js';

const BLOCKED_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight', 'Escape',
]);

function insideRect(point, rect) {
  return point.x >= rect.x
    && point.x <= rect.x + rect.width
    && point.y >= rect.y
    && point.y <= rect.y + rect.height;
}

export class Input {
  constructor(canvas) {
    if (!canvas || typeof canvas.addEventListener !== 'function') {
      throw new Error('Input needs a canvas element');
    }
    this.canvas = canvas;
    this.heldKeys = new Set();
    this.queuedPresses = new Set();
    this.cardClicks = [];
    this.readyPressed = false;
    this.pointer = { x: 860, y: 350, down: false };
    this.listeners = [];

    this.listen(window, 'keydown', (event) => this.onKeyDown(event));
    this.listen(window, 'keyup', (event) => this.onKeyUp(event));
    this.listen(canvas, 'pointermove', (event) => this.updatePointer(event));
    this.listen(canvas, 'pointerdown', (event) => this.onPointerDown(event));
    this.listen(window, 'pointerup', (event) => {
      if (event.button === 0) this.pointer.down = false;
    });
    this.listen(window, 'pointercancel', () => {
      this.pointer.down = false;
    });
    this.listen(window, 'blur', () => this.clear());
    this.listen(canvas, 'contextmenu', (event) => event.preventDefault());
  }

  listen(target, name, callback) {
    target.addEventListener(name, callback, { passive: false });
    this.listeners.push([target, name, callback]);
  }

  onKeyDown(event) {
    if (BLOCKED_KEYS.has(event.code)) event.preventDefault();
    if (!event.repeat) this.queuedPresses.add(event.code);
    this.heldKeys.add(event.code);
  }

  onKeyUp(event) {
    if (BLOCKED_KEYS.has(event.code)) event.preventDefault();
    this.heldKeys.delete(event.code);
  }

  onPointerDown(event) {
    if (event.button !== 0) return;
    event.preventDefault();
    this.canvas.focus({ preventScroll: true });
    this.updatePointer(event);
    this.pointer.down = true;
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is not required to play.
    }
    for (let index = 0; index < UPGRADES.length; index += 1) {
      if (insideRect(this.pointer, shopCardRect(index))) {
        this.cardClicks.push(index);
        break;
      }
    }
    if (insideRect(this.pointer, SHOP.ready)) this.readyPressed = true;
  }

  updatePointer(event) {
    const rect = this.canvas.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return;
    const x = (event.clientX - rect.left) * WIDTH / rect.width;
    const y = (event.clientY - rect.top) * HEIGHT / rect.height;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      this.pointer.x = x;
      this.pointer.y = y;
    }
  }

  read() {
    const down = (...keys) => keys.some((key) => this.heldKeys.has(key));
    const once = (...keys) => keys.some((key) => this.queuedPresses.has(key));
    const shop = this.cardClicks.splice(0);
    for (let index = 0; index < UPGRADES.length; index += 1) {
      if (once(`Digit${index + 1}`, `Numpad${index + 1}`)) shop.push(index);
    }
    const result = {
      moveX: Number(down('KeyD', 'ArrowRight')) - Number(down('KeyA', 'ArrowLeft')),
      moveY: Number(down('KeyS', 'ArrowDown')) - Number(down('KeyW', 'ArrowUp')),
      aimX: this.pointer.x,
      aimY: this.pointer.y,
      shoot: this.pointer.down,
      dash: once('ShiftLeft', 'ShiftRight', 'Space'),
      overdrive: once('KeyQ'),
      pause: once('KeyP', 'Escape'),
      restart: once('KeyR'),
      confirm: once('Enter', 'NumpadEnter') || this.readyPressed,
      shop,
    };
    this.queuedPresses.clear();
    this.readyPressed = false;
    return result;
  }

  clear() {
    this.heldKeys.clear();
    this.queuedPresses.clear();
    this.cardClicks.length = 0;
    this.readyPressed = false;
    this.pointer.down = false;
  }

  destroy() {
    for (const [target, name, callback] of this.listeners) {
      target.removeEventListener(name, callback);
    }
    this.listeners.length = 0;
  }
}
