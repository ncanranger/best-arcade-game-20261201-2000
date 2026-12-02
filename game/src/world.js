// The game's rules and state, with no drawing and no browser in it: the player,
// waves, six enemy species plus the boss, bullets, motes, the shop, combo and
// Overdrive, the Reef Ledger and medals. step() advances one fixed step and returns
// the events that happened as a list, so the caller can react (sound,
// announcements) without the world knowing about screens or audio.
//
// Determinism contract: the only randomness comes from two mulberry32 streams
// (this.random for gameplay, this.fxRandom for particles and mote drift). The
// order in which a step consumes those streams is part of the game's behaviour —
// the screenshot scenes replay from a seed — so the refactors below move code
// between methods but never reorder two draws.

import {
  WIDTH, HEIGHT, TAU, RULES, PLAYER, ENEMIES, BOSS,
  UPGRADES, MEDALS, LEDGER_TYPES, waveRoster,
} from './config.js';
import { mulberry32, range, shuffle, nextInt } from './random.js';

export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function unit(x, y) {
  const length = Math.hypot(x, y);
  if (length <= 0.00001) return { x: 1, y: 0 };
  return { x: x / length, y: y / length };
}

function readBest(enabled) {
  if (!enabled) return 0;
  try {
    const value = Number(localStorage.getItem(RULES.bestKey));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

// Decorative reef: drifting plankton, rising bubbles and glowing corals along the
// floor. Each part draws from its own seeded stream in a fixed order, so the reef
// is identical for a given seed.
function buildPlankton(random) {
  const items = [];
  for (let index = 0; index < 100; index += 1) {
    items.push({
      x: random() * WIDTH,
      y: 115 + random() * 555,
      radius: range(random, 0.6, 2.1),
      phase: random() * TAU,
      speed: range(random, 3, 14),
    });
  }
  return items;
}

function buildBubbles(random) {
  const items = [];
  for (let index = 0; index < 25; index += 1) {
    items.push({
      x: random() * WIDTH,
      y: random() * HEIGHT,
      radius: range(random, 2, 6),
      speed: range(random, 12, 31),
      phase: random() * TAU,
    });
  }
  return items;
}

function buildCoral(random, index) {
  // Floor corals sit in a row; the side clusters float mid-water instead.
  const x = index < 15
    ? 18 + index * 89
    : index < 19 ? range(random, -5, 75) : range(random, 1205, 1280);
  const y = index < 15 ? range(random, 660, 714) : range(random, 220, 650);
  return {
    x,
    y,
    scale: range(random, 0.65, 1.4),
    phase: random() * TAU,
    branches: nextInt(random, 5, 9),
    color: ['#65f9ed', '#ff65d7', '#ffd276'][index % 3],
  };
}

function buildDecor(seed) {
  const random = mulberry32(seed ^ 0xa71c9e21);
  const plankton = buildPlankton(random);
  const bubbles = buildBubbles(random);
  const corals = [];
  for (let index = 0; index < 23; index += 1) corals.push(buildCoral(random, index));
  return { plankton, bubbles, corals };
}

// Where a moving point segment first enters a circle, or null when it never does.
// The closest approach along the segment, clamped to the segment's ends.
function segmentCircle(x1, y1, x2, y2, cx, cy, radius) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const along = lengthSquared > 0
    ? clamp(((cx - x1) * dx + (cy - y1) * dy) / lengthSquared, 0, 1)
    : 0;
  const px = x1 + dx * along - cx;
  const py = y1 + dy * along - cy;
  if (px * px + py * py > radius * radius) return null;
  return along;
}

export class World {
  constructor(seed = 7, options = {}) {
    if (!Number.isFinite(seed)) throw new Error(`World needs a finite seed (got ${seed})`);
    this.seed = seed >>> 0;
    this.persist = options.persist !== false;
    this.reset();
  }

  reset() {
    this.random = mulberry32(this.seed);
    this.fxRandom = mulberry32(this.seed ^ 0x73d41ac9);
    this.decor = buildDecor(this.seed);
    this.best = readBest(this.persist);

    this.time = 0;
    this.nextId = 1;
    this.wave = 0;
    this.phase = 'active';
    this.paused = false;
    this.shopLeft = 0;

    this.score = 0;
    this.coins = 0;
    this.combo = 1;
    this.comboLeft = 0;
    this.overdrive = 0;
    this.overdriveUses = 0;
    this.purchases = 0;
    this.totalKills = 0;

    this.shake = 0;
    this.screenFlash = 0;
    this.events = [];
    this.enemies = [];
    this.playerBullets = [];
    this.enemyBullets = [];
    this.motes = [];
    this.particles = [];
    this.texts = [];
    this.medals = new Set();
    this.levels = Object.fromEntries(UPGRADES.map((upgrade) => [upgrade.id, 0]));

    this.ledger = {
      kills: Object.fromEntries(LEDGER_TYPES.map((type) => [type, 0])),
      highestWave: 1,
      motes: 0,
      spent: 0,
      shots: 0,
      hits: 0,
    };

    this.player = {
      x: 640, y: 440,
      radius: PLAYER.radius,
      angle: -Math.PI / 2,
      lives: PLAYER.initialLives,
      maxLives: PLAYER.initialLives,
      fireLeft: 0,
      dashLeft: 0,
      dashCooldown: 0,
      dashX: 1, dashY: 0,
      iframe: 0,
      overdriveLeft: 0,
      tail: 0,
    };

    this.startWave(1);
    this.events.length = 0;
  }

  // Derived combat stats from the upgrades owned so far.
  stats() {
    const fireSeconds = PLAYER.fireSeconds / Math.pow(1.12, this.levels.rapid);
    const magnet = PLAYER.magnetRadius * Math.pow(1.4, this.levels.magnet);
    const dashCooldown = PLAYER.dashCooldown * Math.pow(0.7, this.levels.dash);
    const pellets = this.levels.triple ? 3 : this.levels.twin ? 2 : 1;
    return {
      damage: PLAYER.damage + this.levels.heavy,
      pellets,
      fireSeconds: Math.max(PLAYER.minimumFireSeconds, fireSeconds),
      magnet,
      dashCooldown: Math.max(PLAYER.minimumDashCooldown, dashCooldown),
      chargeRate: Math.pow(1.25, this.levels.cell),
    };
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  award(id) {
    if (this.medals.has(id)) return;
    this.medals.add(id);
    const medal = MEDALS.find((item) => item.id === id);
    if (!medal) throw new Error(`unknown medal ${id}`);
    this.texts.push({
      x: 640, y: 168, text: `MEDAL · ${medal.name}`,
      color: '#ffd276', life: 2.3, maxLife: 2.3, size: 17, screen: true,
    });
    this.emit('medal', { id });
  }

  price(index) {
    const upgrade = UPGRADES[index];
    if (!upgrade) throw new Error(`price needs an upgrade index (got ${index})`);
    return Math.ceil(upgrade.price * Math.pow(RULES.priceGrowth, this.levels[upgrade.id]));
  }

  canBuy(index) {
    const upgrade = UPGRADES[index];
    if (!upgrade) return { ok: false, reason: 'NO ITEM' };
    if (this.phase !== 'shop') return { ok: false, reason: 'SHOP CLOSED' };
    if (this.levels[upgrade.id] >= upgrade.max) return { ok: false, reason: 'MAX LEVEL' };
    if (upgrade.id === 'hull' && this.player.maxLives >= PLAYER.maxLives) {
      return { ok: false, reason: 'MAX LEVEL' };
    }
    if (upgrade.requires && this.levels[upgrade.requires] < 1) {
      return { ok: false, reason: 'NEEDS TWIN' };
    }
    if (this.coins < this.price(index)) return { ok: false, reason: 'NOT ENOUGH MOTE' };
    return { ok: true, reason: 'BUY' };
  }

  buy(index) {
    if (!Number.isInteger(index)) return false;
    if (!this.canBuy(index).ok) return false;
    const upgrade = UPGRADES[index];
    const cost = this.price(index);
    this.coins -= cost;
    this.ledger.spent += cost;
    this.levels[upgrade.id] += 1;
    this.purchases += 1;
    if (upgrade.id === 'hull') {
      this.player.maxLives = Math.min(PLAYER.maxLives, this.player.maxLives + 1);
      this.player.lives = Math.min(this.player.maxLives, this.player.lives + 1);
    }
    if (this.purchases >= 5) this.award('shop5');
    this.emit('buy', { upgrade: upgrade.id });
    return true;
  }

  // Where one roster entry enters the arena. Wave 4 rings its four Splitters
  // around the player (the cover staging); every other spawn comes from an edge
  // and is flipped away when it would land on top of the player.
  placeSpawn(wave, index, type) {
    if (wave === 4 && index < 4) {
      const angle = index * TAU / 4 + 0.35;
      return {
        x: clamp(this.player.x + Math.cos(angle) * 275, 90, WIDTH - 90),
        y: clamp(this.player.y + Math.sin(angle) * 225, 190, 610),
      };
    }
    const side = index % 4;
    let x;
    let y;
    if (side === 0) {
      x = range(this.random, 60, WIDTH - 60);
      y = 155;
    } else if (side === 1) {
      x = WIDTH - 40;
      y = range(this.random, 180, 625);
    } else if (side === 2) {
      x = range(this.random, 60, WIDTH - 60);
      y = 645;
    } else {
      x = 40;
      y = range(this.random, 180, 625);
    }
    if (Math.hypot(x - this.player.x, y - this.player.y) < 225) {
      x = WIDTH - x;
      y = clamp(800 - y, 160, 640);
    }
    return { x, y };
  }

  startWave(wave) {
    this.wave = wave;
    this.phase = 'active';
    this.shopLeft = 0;
    this.ledger.highestWave = Math.max(this.ledger.highestWave, wave);
    if (wave >= 10) this.award('survivor');

    const roster = waveRoster(wave);
    const order = wave === 4 ? roster : shuffle(this.random, roster);
    order.forEach((type, index) => {
      if (type === 'boss') {
        this.spawnEnemy(type, 640, 318);
        return;
      }
      const spot = this.placeSpawn(wave, index, type);
      this.spawnEnemy(type, spot.x, spot.y);
    });

    this.emit('wave', { wave });
    if (wave % RULES.bossEvery === 0) this.emit('boss', { wave });
  }

  spawnEnemy(type, x, y) {
    const isBoss = type === 'boss';
    const blueprint = isBoss ? BOSS : ENEMIES[type];
    if (!blueprint) throw new Error(`spawnEnemy got an unknown type: ${type}`);
    const hpScale = isBoss || this.wave < RULES.growthStartsAt
      ? 1
      : Math.pow(RULES.enemyHpGrowth, this.wave - RULES.growthStartsAt + 1);
    const bossIndex = Math.floor(this.wave / RULES.bossEvery);
    const hp = isBoss
      ? BOSS.baseHp + BOSS.hpPerBoss * (bossIndex - 1)
      : blueprint.hp * hpScale;
    const foe = {
      id: this.nextId++,
      type, x, y,
      vx: 0, vy: 0,
      radius: blueprint.radius,
      hp, maxHp: hp,
      angle: range(this.random, 0, TAU),
      wobble: range(this.random, 0, TAU),
      timer: isBoss ? BOSS.firstAttackSeconds : range(this.random, 0.8, 1.8),
      mode: 'idle',
      pattern: 0,
      bossPhase: 1,
      flash: 0,
      spawn: 0.35,
      dead: false,
    };
    this.enemies.push(foe);
    return foe;
  }

  burst(x, y, color, count = 18, strength = 150) {
    for (let index = 0; index < count; index += 1) {
      const angle = this.fxRandom() * TAU;
      const speed = range(this.fxRandom, strength * 0.2, strength);
      const life = range(this.fxRandom, 0.23, 0.7);
      const radius = range(this.fxRandom, 1.2, 3.7);
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life, maxLife: life,
        radius,
        color,
      });
    }
    if (this.particles.length > RULES.maxParticles) {
      this.particles.splice(0, this.particles.length - RULES.maxParticles);
    }
  }

  killEnemy(foe) {
    if (foe.dead) return;
    foe.dead = true;
    const blueprint = foe.type === 'boss' ? BOSS : ENEMIES[foe.type];

    this.combo = this.comboLeft > 0 ? Math.min(RULES.comboMax, this.combo + 1) : 1;
    this.comboLeft = RULES.comboSeconds;
    const multiplier = this.player.overdriveLeft > 0 ? RULES.overdriveScoreMultiplier : 1;
    const earned = blueprint.points * this.combo * multiplier;
    this.score += earned;
    this.totalKills += 1;
    this.ledger.kills[foe.type] += 1;

    if (this.combo >= RULES.overdriveThreshold) {
      this.overdrive = Math.min(1, this.overdrive + RULES.overdriveGain * this.stats().chargeRate);
    }
    this.award('first');
    if (this.combo >= 8) this.award('combo8');
    if (this.combo >= 16) this.award('combo16');
    if (this.totalKills >= 100) this.award('kills100');

    this.motes.push({
      x: foe.x, y: foe.y,
      vx: range(this.fxRandom, -55, 55),
      vy: range(this.fxRandom, -55, 55),
      value: blueprint.points / 10,
      phase: this.fxRandom() * TAU,
    });
    this.texts.push({
      x: foe.x, y: foe.y - foe.radius,
      text: `+${earned}`,
      color: this.player.overdriveLeft > 0 ? '#ffe59a' : blueprint.color,
      life: 0.85, maxLife: 0.85, size: this.combo >= 8 ? 19 : 14,
    });
    const burstStrength = foe.type === 'boss' ? 320 : 170;
    const burstCount = foe.type === 'boss' ? 80 : 22;
    this.burst(foe.x, foe.y, blueprint.color, burstCount, burstStrength);
    this.emit('kill', { x: foe.x, y: foe.y, enemy: foe.type });

    if (foe.type === 'splitter') {
      for (let index = 0; index < ENEMIES.splitter.children; index += 1) {
        const angle = index * TAU / ENEMIES.splitter.children;
        const mini = this.spawnEnemy('mini', foe.x + Math.cos(angle) * 22, foe.y + Math.sin(angle) * 22);
        mini.vx = Math.cos(angle) * 140;
        mini.vy = Math.sin(angle) * 140;
      }
    }
    if (foe.type === 'boss') {
      this.award('boss');
      this.shake = Math.max(this.shake, 0.45);
      this.emit('bosskill', { x: foe.x, y: foe.y });
    }
  }

  collectMote(mote) {
    if (mote.dead) return;
    mote.dead = true;
    this.coins += mote.value;
    this.ledger.motes += mote.value;
    this.emit('pickup', { value: mote.value });
  }

  clearWave() {
    if (this.phase !== 'active') return;
    for (const mote of this.motes) this.collectMote(mote);
    this.motes.length = 0;
    this.playerBullets.length = 0;
    this.enemyBullets.length = 0;
    this.phase = 'shop';
    this.shopLeft = RULES.shopSeconds;
    this.emit('waveclear', { wave: this.wave });
  }

  hurtPlayer() {
    const hero = this.player;
    if (hero.iframe > 0 || this.phase !== 'active') return;
    hero.lives -= 1;
    hero.iframe = PLAYER.hitIFrames;
    this.combo = 1;
    this.comboLeft = 0;
    this.shake = 0.35;
    this.screenFlash = 0.22;
    this.burst(hero.x, hero.y, '#e9fff8', 28, 210);
    this.emit('hit', { x: hero.x, y: hero.y });
    if (hero.lives > 0) return;
    hero.lives = 0;
    this.phase = 'over';
    this.best = Math.max(this.best, this.score);
    if (this.persist) {
      try {
        localStorage.setItem(RULES.bestKey, String(this.best));
      } catch {
        // Blocked storage never stops the game.
      }
    }
    this.emit('over', { score: this.score });
  }

  firePlayer(stats) {
    const hero = this.player;
    const overdrive = hero.overdriveLeft > 0;
    const offsets = stats.pellets === 3
      ? [-0.15, 0, 0.15]
      : stats.pellets === 2 ? [-0.055, 0.055] : [0];
    for (const offset of offsets) {
      const angle = hero.angle + offset;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      this.playerBullets.push({
        x: hero.x + dx * 21,
        y: hero.y + dy * 21,
        vx: dx * PLAYER.bulletSpeed,
        vy: dy * PLAYER.bulletSpeed,
        damage: stats.damage,
        radius: PLAYER.bulletRadius + (overdrive ? 1 : 0),
        life: PLAYER.bulletLife,
        gold: overdrive,
        dead: false,
      });
      this.ledger.shots += 1;
    }
    hero.fireLeft = stats.fireSeconds / (overdrive ? RULES.overdriveFireMultiplier : 1);
    const muzzleX = hero.x + Math.cos(hero.angle) * 24;
    const muzzleY = hero.y + Math.sin(hero.angle) * 24;
    this.burst(muzzleX, muzzleY, overdrive ? '#ffe59a' : '#65f9ed', 3, 60);
    this.emit('fire');
  }

  enemyShot(x, y, angle, speed, color = '#ff65d7', radius = 5) {
    if (this.enemyBullets.length >= RULES.maxEnemyBullets) return;
    this.enemyBullets.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius,
      color,
      life: 7,
      dead: false,
    });
  }

  updatePlayer(input, dt, stats, combat) {
    const hero = this.player;
    const bounds = RULES.bounds;
    let mx = input.moveX || 0;
    let my = input.moveY || 0;
    const length = Math.hypot(mx, my);
    if (length > 1) {
      mx /= length;
      my /= length;
    }
    if (Number.isFinite(input.aimX) && Number.isFinite(input.aimY)) {
      hero.angle = Math.atan2(input.aimY - hero.y, input.aimX - hero.x);
    }

    if (combat && input.overdrive && this.overdrive >= 1 && hero.overdriveLeft <= 0) {
      this.overdrive = 0;
      hero.overdriveLeft = RULES.overdriveSeconds;
      this.overdriveUses += 1;
      if (this.overdriveUses >= 3) this.award('overdrive3');
      this.burst(hero.x, hero.y, '#ffe59a', 55, 260);
      this.emit('overdrive');
    }

    if (input.dash && hero.dashCooldown <= 0) {
      const moving = Math.hypot(mx, my) > 0.01;
      const direction = moving ? unit(mx, my) : { x: Math.cos(hero.angle), y: Math.sin(hero.angle) };
      hero.dashX = direction.x;
      hero.dashY = direction.y;
      hero.dashLeft = PLAYER.dashSeconds;
      hero.dashCooldown = stats.dashCooldown;
      hero.iframe = Math.max(hero.iframe, PLAYER.dashIFrames);
      this.emit('dash');
    }

    if (hero.dashLeft > 0) {
      hero.x += hero.dashX * PLAYER.dashSpeed * dt;
      hero.y += hero.dashY * PLAYER.dashSpeed * dt;
      this.burst(hero.x, hero.y, '#65f9ed', 2, 38);
    } else {
      hero.x += mx * PLAYER.speed * dt;
      hero.y += my * PLAYER.speed * dt;
    }
    hero.x = clamp(hero.x, bounds.left + hero.radius, bounds.right - hero.radius);
    hero.y = clamp(hero.y, bounds.top + hero.radius, bounds.bottom - hero.radius);
    const swimming = Math.hypot(mx, my) > 0.1;
    hero.tail += dt * (swimming ? 20 : 9);

    if (combat && input.shoot && hero.fireLeft <= 0) this.firePlayer(stats);
  }

  // --- Enemy AI, one method per species. Each returns the velocity the shared
  // tail of updateEnemy then smooths and integrates. ---

  // Drifters, Minis and Splitters: chase with a sideways sway.
  driftVelocity(foe, toward, blueprint) {
    const swayAmount = foe.type === 'drifter' ? blueprint.sway : 0.24;
    const sway = Math.sin(this.time * 1.8 + foe.wobble) * swayAmount;
    foe.angle = Math.atan2(this.player.y - foe.y, this.player.x - foe.x);
    return {
      vx: toward.x * blueprint.speed - toward.y * blueprint.speed * sway,
      vy: toward.y * blueprint.speed + toward.x * blueprint.speed * sway,
      direct: false,
    };
  }

  // Darters rest, then lunge in a straight line at the player's old position.
  dartVelocity(foe, aim, blueprint) {
    if (foe.timer <= 0) {
      if (foe.mode === 'lunge') {
        foe.mode = 'idle';
        foe.timer = blueprint.restSeconds;
      } else {
        foe.mode = 'lunge';
        foe.timer = blueprint.lungeSeconds;
        foe.angle = aim;
      }
    }
    if (foe.mode === 'lunge') {
      return { vx: Math.cos(foe.angle) * blueprint.lungeSpeed, vy: Math.sin(foe.angle) * blueprint.lungeSpeed, direct: true };
    }
    foe.angle = aim;
    return { vx: 0, vy: 0, direct: false };
  }

  // Spitters hold a preferred range and fire on a timer.
  spitVelocity(foe, toward, distance, aim, blueprint) {
    let direction = 0;
    if (distance > blueprint.preferredRange + blueprint.rangeTolerance) direction = 1;
    else if (distance < blueprint.preferredRange - blueprint.rangeTolerance) direction = -1;
    foe.angle = aim;
    if (foe.timer <= 0) {
      this.enemyShot(foe.x, foe.y, aim, blueprint.bulletSpeed);
      foe.timer = blueprint.shotSeconds;
    }
    return {
      vx: toward.x * blueprint.speed * direction - toward.y * 24,
      vy: toward.y * blueprint.speed * direction + toward.x * 24,
      direct: false,
    };
  }

  // Chargers telegraph (windup), charge in a straight line, then rest.
  chargeVelocity(foe, aim, blueprint) {
    if (foe.timer <= 0) {
      if (foe.mode === 'idle') {
        foe.mode = 'windup';
        foe.angle = aim;
        foe.timer = blueprint.windupSeconds;
      } else if (foe.mode === 'windup') {
        foe.mode = 'charge';
        foe.timer = blueprint.chargeSeconds;
      } else {
        foe.mode = 'idle';
        foe.timer = blueprint.restSeconds;
      }
    }
    if (foe.mode === 'windup') return { vx: 0, vy: 0, direct: false };
    if (foe.mode === 'charge') {
      return { vx: Math.cos(foe.angle) * blueprint.chargeSpeed, vy: Math.sin(foe.angle) * blueprint.chargeSpeed, direct: true };
    }
    foe.angle = aim;
    return { vx: 0, vy: 0, direct: false };
  }

  // The Abyssal Maw: three readable phases. Phase I fires a radial burst, then
  // summons Drifters, then winds up a charge; phase II is faster with wider
  // bursts; phase III is ENRAGED — spiral bursts, faster charges, shorter rests.
  bossPhaseOf(foe) {
    if (foe.hp > foe.maxHp * 0.66) return 1;
    if (foe.hp > foe.maxHp * 0.33) return 2;
    return 3;
  }

  bossVelocity(foe, aim) {
    const phase = this.bossPhaseOf(foe);
    foe.bossPhase = phase;
    const burstCount = BOSS.burstCount + (phase - 1) * 4;
    const burstRest = BOSS.burstRestSeconds - 0.2 * (phase - 1);
    const summonRest = BOSS.summonRestSeconds - 0.15 * (phase - 1);
    const chargeSpeed = BOSS.chargeSpeed + 40 * (phase - 1);
    const chargeRest = BOSS.chargeRestSeconds - 0.25 * (phase - 1);
    if (foe.timer <= 0) {
      if (foe.mode === 'windup') {
        foe.mode = 'charge';
        foe.timer = BOSS.chargeSeconds;
      } else if (foe.mode === 'charge') {
        foe.mode = 'idle';
        foe.timer = chargeRest;
      } else if (foe.pattern === 0) {
        const spin = phase === 3 ? 0.45 : 0.13;
        for (let index = 0; index < burstCount; index += 1) {
          const angle = index * TAU / burstCount + this.time * spin;
          const color = phase === 3 ? '#ff687c' : '#ffd276';
          this.enemyShot(foe.x + Math.cos(angle) * 78, foe.y + Math.sin(angle) * 78, angle, BOSS.bulletSpeed, color, 6);
        }
        foe.pattern = 1;
        foe.timer = burstRest;
        this.emit('bossburst');
      } else if (foe.pattern === 1) {
        for (let index = 0; index < BOSS.summonCount; index += 1) {
          const angle = index * TAU / BOSS.summonCount + foe.wobble;
          this.spawnEnemy(
            'drifter',
            clamp(foe.x + Math.cos(angle) * 105, 45, 1235),
            clamp(foe.y + Math.sin(angle) * 105, 155, 645),
          );
        }
        foe.pattern = 2;
        foe.timer = summonRest;
      } else {
        foe.pattern = 0;
        foe.mode = 'windup';
        foe.angle = aim;
        foe.timer = BOSS.windupSeconds;
      }
    }
    if (foe.mode === 'windup') return { vx: 0, vy: 0, direct: false };
    if (foe.mode === 'charge') {
      return { vx: Math.cos(foe.angle) * chargeSpeed, vy: Math.sin(foe.angle) * chargeSpeed, direct: true };
    }
    foe.angle = aim;
    return {
      vx: Math.cos(this.time * 0.55 + foe.wobble) * BOSS.speed * (1 + 0.25 * (phase - 1)),
      vy: Math.sin(this.time * 0.8) * BOSS.speed * 0.65,
      direct: false,
    };
  }

  updateEnemy(foe, dt) {
    if (foe.dead) return;
    const hero = this.player;
    const blueprint = foe.type === 'boss' ? BOSS : ENEMIES[foe.type];
    const dx = hero.x - foe.x;
    const dy = hero.y - foe.y;
    const distance = Math.max(0.001, Math.hypot(dx, dy));
    const aim = Math.atan2(dy, dx);
    const toward = { x: dx / distance, y: dy / distance };

    foe.timer -= dt;
    foe.flash = Math.max(0, foe.flash - dt);
    foe.spawn = Math.max(0, foe.spawn - dt);

    // The default chase, refined per species below.
    let velocity = { vx: toward.x * blueprint.speed, vy: toward.y * blueprint.speed, direct: false };
    if (foe.type === 'drifter' || foe.type === 'mini' || foe.type === 'splitter') {
      velocity = this.driftVelocity(foe, toward, blueprint);
    } else if (foe.type === 'darter') {
      velocity = this.dartVelocity(foe, aim, blueprint);
      if (foe.mode !== 'lunge') velocity = { vx: toward.x * blueprint.speed, vy: toward.y * blueprint.speed, direct: false };
    } else if (foe.type === 'spitter') {
      velocity = this.spitVelocity(foe, toward, distance, aim, blueprint);
    } else if (foe.type === 'charger') {
      velocity = this.chargeVelocity(foe, aim, blueprint);
      if (foe.mode === 'idle') velocity = { vx: toward.x * blueprint.speed, vy: toward.y * blueprint.speed, direct: false };
    } else if (foe.type === 'boss') {
      velocity = this.bossVelocity(foe, aim);
    }

    const smoothing = Math.min(1, dt * 4);
    foe.vx = velocity.direct ? velocity.vx : foe.vx + (velocity.vx - foe.vx) * smoothing;
    foe.vy = velocity.direct ? velocity.vy : foe.vy + (velocity.vy - foe.vy) * smoothing;
    foe.x += foe.vx * dt;
    foe.y += foe.vy * dt;
    foe.x = clamp(foe.x, 20 + foe.radius, WIDTH - 20 - foe.radius);
    foe.y = clamp(foe.y, 145 + foe.radius, 664 - foe.radius);

    const touching = foe.spawn <= 0
      && Math.hypot(foe.x - hero.x, foe.y - hero.y) < foe.radius + hero.radius - 3;
    if (touching) this.hurtPlayer();
  }

  updateBullets(dt) {
    for (const bullet of this.playerBullets) {
      if (bullet.dead) continue;
      const oldX = bullet.x;
      const oldY = bullet.y;
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.life -= dt;
      let target = null;
      let nearest = Infinity;
      for (const foe of this.enemies) {
        if (foe.dead) continue;
        const hit = segmentCircle(oldX, oldY, bullet.x, bullet.y, foe.x, foe.y, foe.radius + bullet.radius);
        if (hit !== null && hit < nearest) {
          nearest = hit;
          target = foe;
        }
      }
      if (target) {
        bullet.dead = true;
        target.hp -= bullet.damage;
        target.flash = 0.11;
        this.ledger.hits += 1;
        const hitX = oldX + (bullet.x - oldX) * nearest;
        const hitY = oldY + (bullet.y - oldY) * nearest;
        this.burst(hitX, hitY, '#e9fff8', 5, 85);
        this.emit('enemyhit', { enemy: target.type });
        if (target.hp <= 0) this.killEnemy(target);
      }
      const outOfBounds = bullet.life <= 0
        || bullet.x < -40 || bullet.x > WIDTH + 40
        || bullet.y < 100 || bullet.y > HEIGHT + 40;
      if (outOfBounds) bullet.dead = true;
    }

    for (const bullet of this.enemyBullets) {
      const oldX = bullet.x;
      const oldY = bullet.y;
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.life -= dt;
      const hero = this.player;
      const hitHero = hero.iframe <= 0
        && segmentCircle(oldX, oldY, bullet.x, bullet.y, hero.x, hero.y, hero.radius + bullet.radius - 2) !== null;
      if (hitHero) {
        bullet.dead = true;
        this.hurtPlayer();
      }
      const gone = bullet.life <= 0
        || bullet.x < -60 || bullet.x > WIDTH + 60
        || bullet.y < 100 || bullet.y > HEIGHT + 60;
      if (gone) bullet.dead = true;
    }
    this.playerBullets = this.playerBullets.filter((bullet) => !bullet.dead);
    this.enemyBullets = this.enemyBullets.filter((bullet) => !bullet.dead);
  }

  updateMotes(dt, stats) {
    for (const mote of this.motes) {
      const dx = this.player.x - mote.x;
      const dy = this.player.y - mote.y;
      const distance = Math.max(0.001, Math.hypot(dx, dy));
      if (distance < stats.magnet) {
        const pull = 0.35 + 0.65 * (1 - distance / stats.magnet);
        const speed = RULES.moteAttraction * pull;
        mote.vx = dx / distance * speed;
        mote.vy = dy / distance * speed;
      } else {
        const damping = Math.exp(-RULES.moteDamping * dt);
        mote.vx *= damping;
        mote.vy *= damping;
      }
      mote.x += mote.vx * dt;
      mote.y += mote.vy * dt;
      if (distance < RULES.moteCollectRadius) this.collectMote(mote);
    }
    this.motes = this.motes.filter((mote) => !mote.dead);
  }

  updateEffects(dt) {
    for (const particle of this.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      const drag = Math.exp(-2.5 * dt);
      particle.vx *= drag;
      particle.vy *= drag;
    }
    this.particles = this.particles.filter((particle) => particle.life > 0);
    for (const item of this.texts) {
      item.life -= dt;
      if (!item.screen) item.y -= dt * 30;
    }
    this.texts = this.texts.filter((item) => item.life > 0);
  }

  step(input, dt) {
    if (!input || typeof input !== 'object') throw new Error('step needs an input object');
    if (!Number.isFinite(dt) || dt <= 0) throw new Error(`step needs a positive dt (got ${dt})`);
    this.events = [];
    if (input.pause && this.phase !== 'over') this.paused = !this.paused;
    if (this.paused || this.phase === 'over') return this.events;

    this.time += dt;
    this.comboLeft = Math.max(0, this.comboLeft - dt);
    if (this.comboLeft <= 0) this.combo = 1;
    this.shake = Math.max(0, this.shake - dt);
    this.screenFlash = Math.max(0, this.screenFlash - dt);

    const hero = this.player;
    const timers = ['fireLeft', 'dashLeft', 'dashCooldown', 'iframe', 'overdriveLeft'];
    for (const key of timers) hero[key] = Math.max(0, hero[key] - dt);
    const stats = this.stats();

    if (this.phase === 'shop') {
      for (const index of input.shop || []) this.buy(index);
      this.updatePlayer(input, dt, stats, false);
      this.updateEffects(dt);
      // Combat stays frozen until the player dives in: Enter or the READY button.
      if (input.confirm) this.startWave(this.wave + 1);
      return this.events;
    }

    this.updatePlayer(input, dt, stats, true);
    // Copy the list: a boss summon must not take a second AI turn in the same step.
    for (const foe of [...this.enemies]) {
      this.updateEnemy(foe, dt);
      if (this.phase === 'over') break;
    }
    if (this.phase !== 'over') {
      this.updateBullets(dt);
      this.updateMotes(dt, stats);
    }
    this.enemies = this.enemies.filter((foe) => !foe.dead);
    this.updateEffects(dt);
    if (this.phase === 'active' && this.enemies.length === 0) {
      this.clearWave();
    }
    return this.events;
  }
}
