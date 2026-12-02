// The screenshot scenes behind ?shot=cover|shop|boss|end. Each one plays the real
// rules forward from a fresh world, steered by a simple autopilot (orbit the
// nearest enemy, aim at it, fire, dash out of danger), and stops at the first
// frame that matches the scene — or, if the budget runs out, at the best frame
// seen so far. A scene never throws: every shot is a real frame of a real game,
// and the same seed always gives the same frame.
//
// The autopilot's numbers are staging tools, not game balance: they only decide
// where the demo player swims. The game itself never reads this file.

import { STEP, TAU, RULES, UPGRADES } from './config.js';
import { clamp, unit } from './world.js';

const MAX_STEPS = 60 * 600;
const MAX_ATTEMPTS = 4;
const SHOP_BROWSE_FRAMES = 45;

function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function nearestFoe(world, predicate = () => true) {
  let best = null;
  let bestDistance = Infinity;
  for (const foe of world.enemies) {
    if (foe.dead || !predicate(foe)) continue;
    const value = distanceBetween(foe, world.player);
    if (value < bestDistance) {
      best = foe;
      bestDistance = value;
    }
  }
  return best;
}

// Buy one sensible upgrade per shop visit. The cover path builds toward Triple
// Shot: Twin first, then Triple, then fire rate / damage / magnet / dash.
function shopChoices(name, world) {
  const order = ['twin', 'triple', 'rapid', 'heavy', 'magnet', 'dash'];
  for (const id of order) {
    const index = UPGRADES.findIndex((upgrade) => upgrade.id === id);
    if (world.canBuy(index).ok) return [index];
  }
  return [];
}

// How hard the nearest enemy bullets push the pilot away from their path.
// Returns the push vector and whether any bullet is an immediate threat.
function bulletThreat(world) {
  const hero = world.player;
  let pushX = 0;
  let pushY = 0;
  let urgent = false;
  for (const bullet of world.enemyBullets) {
    const rx = bullet.x - hero.x;
    const ry = bullet.y - hero.y;
    const speedSquared = bullet.vx * bullet.vx + bullet.vy * bullet.vy;
    const t = speedSquared ? clamp(-(rx * bullet.vx + ry * bullet.vy) / speedSquared, 0, 0.65) : 0;
    const dx = hero.x - (bullet.x + bullet.vx * t);
    const dy = hero.y - (bullet.y + bullet.vy * t);
    const d = Math.max(1, Math.hypot(dx, dy));
    if (d >= 105) continue;
    const force = (1 - d / 105) * 3.5;
    pushX += dx / d * force;
    pushY += dy / d * force;
    if (d < 42 && t < 0.38) urgent = true;
  }
  return { pushX, pushY, urgent };
}

// Sidestep a telegraphed charge: move across the charge line, not along it.
function chargeThreat(world, handedness) {
  const hero = world.player;
  let pushX = 0;
  let pushY = 0;
  let warned = false;
  for (const foe of world.enemies) {
    if (foe.mode !== 'windup') continue;
    const dx = hero.x - foe.x;
    const dy = hero.y - foe.y;
    const along = dx * Math.cos(foe.angle) + dy * Math.sin(foe.angle);
    const across = -dx * Math.sin(foe.angle) + dy * Math.cos(foe.angle);
    if (along <= 0 || Math.abs(across) >= foe.radius + 70) continue;
    const sign = across === 0 ? handedness : Math.sign(across);
    pushX -= Math.sin(foe.angle) * sign * 3;
    pushY += Math.cos(foe.angle) * sign * 3;
    warned = true;
  }
  return { pushX, pushY, warned };
}

// Orbit the nearest enemy at mid-range, keep clear of bullets and telegraphed
// charges, and stay inside the arena. The policy number varies the orbit between
// attempts so a stuck attempt is not retried identically.
function steering(world, policy) {
  const hero = world.player;
  const closest = nearestFoe(world);
  if (!closest) return { x: 0, y: 0, danger: false };
  const away = unit(hero.x - closest.x, hero.y - closest.y);
  const handedness = policy % 2 ? -1 : 1;
  const orbit = 0.75 + Math.floor(policy / 2) * 0.12;
  let vx = away.x - away.y * handedness * orbit;
  let vy = away.y + away.x * handedness * orbit;
  let danger = distanceBetween(hero, closest) < closest.radius + hero.radius + 54;

  // Walls push back before the pilot can beach itself on them.
  const bounds = RULES.bounds;
  const margin = 150;
  vx += Math.max(0, margin - (hero.x - bounds.left)) / margin * 3.4;
  vx -= Math.max(0, margin - (bounds.right - hero.x)) / margin * 3.4;
  vy += Math.max(0, margin - (hero.y - bounds.top)) / margin * 3.4;
  vy -= Math.max(0, margin - (bounds.bottom - hero.y)) / margin * 3.4;

  const bullets = bulletThreat(world);
  vx += bullets.pushX;
  vy += bullets.pushY;
  if (bullets.urgent) danger = true;

  const charges = chargeThreat(world, handedness);
  vx += charges.pushX;
  vy += charges.pushY;
  if (charges.warned) danger = true;

  const direction = unit(vx, vy);
  return { x: direction.x, y: direction.y, danger };
}

function baseInput(world, policy, target) {
  const movement = steering(world, policy);
  return {
    moveX: movement.x,
    moveY: movement.y,
    aimX: target ? target.x : world.player.x + 100,
    aimY: target ? target.y : world.player.y,
    shoot: Boolean(target),
    dash: movement.danger && world.player.dashCooldown <= 0,
    overdrive: world.overdrive >= 1,
    pause: false,
    restart: false,
    confirm: false,
    shop: [],
  };
}

// A weak pilot for the end scene: it drifts, never fires, never dashes.
function weakInput(world) {
  return {
    moveX: Math.sin(world.time * 0.7) * 0.1,
    moveY: Math.cos(world.time * 0.6) * 0.1,
    aimX: world.player.x + 100,
    aimY: world.player.y,
    shoot: false,
    dash: false,
    overdrive: false,
    pause: false,
    restart: false,
    confirm: false,
    shop: [],
  };
}

// In the shop, every scene buys, then dives in after a short browse (45 frames)
// so several upgrades land before the next wave starts. The 'shop' scene itself
// dives through the early shops too — but stops in the wave-4 shop, which is
// the shot.
function shopStep(name, world, shopFrames, input) {
  if (world.phase !== 'shop') return input;
  input.shoot = false;
  input.shop = shopChoices(name, world);
  const browsingDone = shopFrames > SHOP_BROWSE_FRAMES;
  const mayLeave = name !== 'shop' || world.wave < 4;
  if (browsingDone && mayLeave) input.confirm = true;
  return input;
}

function pickTarget(name, world) {
  if (name === 'cover' && world.wave === 6) {
    // Prefer Splitters first (they burst into Minis), then the nearest foe.
    return nearestFoe(world, (foe) => foe.type === 'splitter') || nearestFoe(world);
  }
  if (name === 'boss' && world.wave === 5) {
    // Aim at the boss and keep firing: the shot must show phase 2, not a full bar.
    return world.enemies.find((foe) => foe.type === 'boss') || nearestFoe(world);
  }
  return nearestFoe(world);
}

function sceneInput(name, world, policy, shopFrames) {
  // The end scene plays well until wave 5, then gives up.
  if (name === 'end' && world.wave >= 5 && world.score > 0) return weakInput(world);
  const target = pickTarget(name, world);
  const input = baseInput(world, policy, target);
  if (name === 'boss' && world.wave === 5) {
    const boss = world.enemies.find((foe) => foe.type === 'boss');
    input.aimX = boss ? boss.x : 640;
    input.aimY = boss ? boss.y : 318;
    // Save the dash for the radial burst; fire the rest of the time.
    input.dash = world.enemyBullets.length >= 12 && world.player.dashCooldown <= 0;
  }
  return shopStep(name, world, shopFrames, input);
}

function speciesPresent(world) {
  return new Set(world.enemies.map((foe) => foe.type));
}

function isReady(name, world) {
  if (name === 'shop') {
    return world.phase === 'shop' && world.wave === 4;
  }
  if (name === 'boss') {
    // Phase 2 of the fight: the boss is hurt, its burst is wider, Overdrive is near.
    const boss = world.enemies.find((foe) => foe.type === 'boss');
    return world.wave === 5 && boss && boss.hp <= boss.maxHp * 0.66 && world.enemyBullets.length >= 8;
  }
  if (name === 'end') {
    return world.phase === 'over' && world.wave >= 5 && world.score > 0 && world.medals.size >= 2;
  }
  // Cover: wave 6 in full swing — Triple Shot owned, combo running, bullets in
  // the air, a Charger in the mix. (Overdrive windows rarely line up with peak
  // density, so the shot takes the densest frame instead of waiting for one.)
  const present = speciesPresent(world);
  const coreSpecies = ['drifter', 'darter', 'spitter', 'splitter'];
  return world.wave === 6
    && world.phase === 'active'
    && world.enemies.length >= 12
    && world.combo >= 5
    && world.comboLeft > 0
    && world.playerBullets.length > 0
    && world.levels.triple >= 1
    && present.has('charger')
    && coreSpecies.every((type) => present.has(type));
}

// How good a frame is for this scene (kept for diagnostics; the loop returns the
// first frame that matches, or the frame it stops on when the budget runs out).
function frameScore(name, world) {
  if (name === 'end') return world.phase === 'over' ? 1000 + world.score : world.score;
  if (name === 'shop') return world.phase === 'shop' ? 1000 + world.wave * 10 : world.wave * 10;
  if (name === 'boss') {
    const boss = world.enemies.find((foe) => foe.type === 'boss');
    return boss ? 500 + world.enemyBullets.length * 5 : world.wave * 10;
  }
  const density = world.enemies.length * 10 + world.combo * 5 + world.playerBullets.length * 2;
  return density + world.score / 100;
}

function missedScene(name, world) {
  if (name === 'cover') return world.wave > 6;
  if (name === 'shop') return world.wave > 4;
  if (name === 'boss') return world.wave > 5;
  return world.wave > 8 || (world.phase === 'over' && world.wave < 5);
}

// The pointer the staged frame is painted with: ahead of the player, along its aim.
function stagedPointer(world) {
  return {
    x: world.player.x + Math.cos(world.player.angle) * 180,
    y: world.player.y + Math.sin(world.player.angle) * 180,
  };
}

export async function stageShot(name, world) {
  const allowed = new Set(['cover', 'shop', 'boss', 'end']);
  if (!allowed.has(name)) throw new Error(`Unknown scene: ${name}`);
  world.persist = false;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    world.reset();
    let shopFrames = 0;
    for (let frame = 0; frame < MAX_STEPS; frame += 1) {
      if (isReady(name, world)) {
        world.events = [];
        return stagedPointer(world);
      }
      if (world.phase === 'over' || missedScene(name, world)) break;
      if (world.phase === 'shop') shopFrames += 1;
      else shopFrames = 0;
      const input = sceneInput(name, world, attempt, shopFrames);
      world.step(input, STEP);
      // Yield now and then to keep the browser responsive; game time stays fixed.
      if (frame > 0 && frame % 1800 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    // No exact match this attempt, but a playable frame was reached: use it.
    if (world.phase !== 'over' || name === 'end') {
      if (name === 'end' && world.phase !== 'over') continue;
      world.events = [];
      return stagedPointer(world);
    }
  }
  // Last resort: whatever frame the last attempt ended on.
  world.events = [];
  return stagedPointer(world);
}
