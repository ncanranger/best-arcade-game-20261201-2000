// LUMEN REEF — reef celebration layer.
//
// A thin overlay that turns big moments into light: expanding shockwave
// rings and floating score text. It only ever reads the world (score,
// combo, player position, the fx random stream) and never writes game
// state, so it cannot change score, waves, kills or determinism. Main
// feeds it the events world.step produced, ticks it once per fixed step,
// and paints it after the main render. Staged screenshots never feed it
// events, so their pixels do not move.

import { WIDTH, HEIGHT, TAU } from './config.js';

const MAX_RINGS = 24;
const MAX_FLOATERS = 32;
const RING_SPEED = 420;
const FLOATER_RISE = 46;
const GOLD = '#ffe59a';
const PALE = '#8ff5e6';
const CORAL = '#ff7a90';
const INK = '#06231f';

function makeRing(x, y, color, maxRadius, width) {
  return { x, y, color, maxRadius, width, radius: 6, life: 0.55, maxLife: 0.55 };
}

function makeFloater(x, y, text, color, size) {
  return { x, y, text, color, size, life: 1.15, maxLife: 1.15 };
}

export function createFx() {
  const rings = [];
  const floaters = [];
  let lastScore = 0;
  let lastCombo = 1;

  function pushRing(x, y, color, maxRadius, width = 5) {
    if (rings.length >= MAX_RINGS) rings.shift();
    rings.push(makeRing(x, y, color, maxRadius, width));
  }

  function pushFloater(x, y, text, color, size = 22) {
    if (floaters.length >= MAX_FLOATERS) floaters.shift();
    floaters.push(makeFloater(x, y, text, color, size));
  }

  function jitter(world) {
    const source = world && typeof world.fxRandom === 'function' ? world.fxRandom : Math.random;
    return (source() - 0.5) * 36;
  }

  function playerSpot(world) {
    const hero = world && world.player ? world.player : { x: WIDTH / 2, y: HEIGHT / 2 };
    return { x: hero.x, y: hero.y };
  }

  function react(event, world) {
    if (!event || !event.type) return;
    switch (event.type) {
      case 'kill': {
        const earned = Math.max(0, world.score - lastScore);
        lastScore = world.score;
        const hot = world.combo >= 8;
        pushFloater(event.x + jitter(world), event.y - 18, `+${earned}`, hot ? GOLD : PALE, hot ? 26 : 20);
        if (world.combo === 8 && lastCombo < 8) {
          pushRing(event.x, event.y, GOLD, 150, 6);
          pushFloater(event.x, event.y - 52, 'COMBO x8', GOLD, 26);
        }
        if (world.combo === 16 && lastCombo < 16) {
          pushRing(event.x, event.y, GOLD, 210, 7);
          pushFloater(event.x, event.y - 52, 'COMBO x16', GOLD, 30);
        }
        lastCombo = world.combo;
        break;
      }
      case 'bosskill': {
        pushRing(event.x, event.y, GOLD, 260, 8);
        pushRing(event.x, event.y, PALE, 190, 5);
        pushRing(event.x, event.y, CORAL, 120, 4);
        pushFloater(event.x, event.y - 64, 'ABYSSAL MAW DOWN', GOLD, 30);
        break;
      }
      case 'overdrive': {
        const spot = playerSpot(world);
        pushRing(spot.x, spot.y, GOLD, 230, 7);
        pushFloater(spot.x, spot.y - 56, 'OVERDRIVE', GOLD, 28);
        break;
      }
      case 'wave': {
        pushFloater(WIDTH / 2, 148, `WAVE ${event.wave}`, PALE, 30);
        const spot = playerSpot(world);
        pushRing(spot.x, spot.y, PALE, 170, 5);
        break;
      }
      case 'waveclear': {
        const spot = playerSpot(world);
        pushRing(spot.x, spot.y, PALE, 200, 6);
        pushFloater(spot.x, spot.y - 56, 'WAVE CLEAR', PALE, 26);
        break;
      }
      case 'hit': {
        pushRing(event.x, event.y, CORAL, 130, 6);
        break;
      }
      case 'medal': {
        const spot = playerSpot(world);
        pushFloater(spot.x, spot.y - 56, `MEDAL ${event.id}`, GOLD, 24);
        break;
      }
      default:
        break;
    }
  }

  function update(dt, world) {
    if (world && typeof world.combo === 'number') lastCombo = Math.min(lastCombo, world.combo);
    for (const ring of rings) {
      ring.radius += RING_SPEED * dt;
      ring.life -= dt;
    }
    for (let i = rings.length - 1; i >= 0; i -= 1) {
      if (rings[i].life <= 0 || rings[i].radius >= rings[i].maxRadius) rings.splice(i, 1);
    }
    for (const floater of floaters) {
      floater.y -= FLOATER_RISE * dt;
      floater.life -= dt;
    }
    for (let i = floaters.length - 1; i >= 0; i -= 1) {
      if (floaters[i].life <= 0) floaters.splice(i, 1);
    }
  }

  function draw(ctx) {
    if (rings.length === 0 && floaters.length === 0) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ring of rings) {
      const fade = Math.max(0, ring.life / ring.maxLife);
      ctx.globalAlpha = fade * 0.9;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(1, ring.width * fade);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius, 0, TAU);
      ctx.stroke();
    }
    for (const floater of floaters) {
      const fade = Math.max(0, floater.life / floater.maxLife);
      ctx.globalAlpha = Math.min(1, fade * 1.4);
      ctx.font = `700 ${floater.size}px system-ui, sans-serif`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = INK;
      ctx.strokeText(floater.text, floater.x, floater.y);
      ctx.fillStyle = floater.color;
      ctx.fillText(floater.text, floater.x, floater.y);
    }
    ctx.restore();
  }

  function reset() {
    rings.length = 0;
    floaters.length = 0;
    lastScore = 0;
    lastCombo = 1;
  }

  return { rings, floaters, react, update, draw, reset };
}
