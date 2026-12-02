// Every tuning number and colour in one place. The playfield is a fixed 1280x720
// logical area; the renderer scales it to the window, so no rule below depends on
// the screen size. Art direction: "Noctilucent Filigree" — a dark reef lit by
// cyan, magenta and amber glow.
//
// The tables at the bottom are validated on import (see checkTuning): a bad number
// in here fails loudly at boot instead of silently warping a run.

export const WIDTH = 1280;
export const HEIGHT = 720;
export const STEP = 1 / 60;
export const DEFAULT_SEED = 7;
export const TAU = Math.PI * 2;

export const PALETTE = Object.freeze({
  sea: '#06121f',
  deep: '#030a13',
  panel: '#081d2b',
  panelLight: '#103344',
  line: '#28576a',
  ink: '#e9fff8',
  muted: '#82a9b7',
  cyan: '#65f9ed',
  magenta: '#ff65d7',
  amber: '#ffd276',
  purple: '#b794ff',
  orange: '#ffac62',
  red: '#ff687c',
  gold: '#ffe59a',
});

export const RULES = Object.freeze({
  // Playable bounds: below the HUD (y 112) and above the footer bar (y 684).
  bounds: { left: 28, right: 1252, top: 145, bottom: 656 },
  shopSeconds: 4,
  comboSeconds: 3,
  comboMax: 16,
  overdriveThreshold: 8,
  overdriveGain: 0.1,
  overdriveSeconds: 6,
  overdriveFireMultiplier: 2,
  overdriveScoreMultiplier: 2,
  enemyHpGrowth: 1.08,
  growthStartsAt: 6,
  bossEvery: 5,
  bossEscort: 6,
  priceGrowth: 1.5,
  maxParticles: 650,
  maxEnemyBullets: 650,
  moteDamping: 3,
  moteAttraction: 850,
  moteCollectRadius: 19,
  bestKey: 'lumen-reef.best.v1',
});

export const PLAYER = Object.freeze({
  radius: 15,
  speed: 290,
  initialLives: 3,
  maxLives: 5,
  fireSeconds: 0.19,
  minimumFireSeconds: 0.035,
  bulletSpeed: 1000,
  bulletRadius: 4,
  bulletLife: 1.35,
  damage: 1,
  magnetRadius: 88,
  hitIFrames: 1.25,
  dashCooldown: 2.5,
  minimumDashCooldown: 0.4,
  dashSeconds: 0.2,
  dashSpeed: 880,
  dashIFrames: 0.25,
});

// One builder for the six hostile species so every entry carries the same shape:
// a label, a colour and the numbers its AI reads. hp / points / radius / speed
// are mandatory; the rest is per-species behaviour.
function species(label, color, values) {
  const spec = { label, color, ...values };
  const required = ['hp', 'points', 'radius', 'speed'];
  for (const key of required) {
    if (!Number.isFinite(spec[key]) || spec[key] <= 0) {
      throw new Error(`species ${label} needs a positive ${key}`);
    }
  }
  return Object.freeze(spec);
}

export const ENEMIES = Object.freeze({
  drifter: species('DRIFTER', PALETTE.purple, { hp: 1, points: 50, radius: 18, speed: 49, sway: 0.55 }),
  darter: species('DARTER', PALETTE.cyan, { hp: 1, points: 80, radius: 14, speed: 72, lungeSpeed: 365, restSeconds: 1.65, lungeSeconds: 0.46 }),
  spitter: species('SPITTER', PALETTE.magenta, { hp: 2, points: 120, radius: 21, speed: 63, preferredRange: 265, rangeTolerance: 38, shotSeconds: 1.85, bulletSpeed: 165 }),
  splitter: species('SPLITTER', PALETTE.orange, { hp: 3, points: 150, radius: 27, speed: 46, children: 3 }),
  mini: species('MINI', PALETTE.orange, { hp: 1, points: 30, radius: 10, speed: 106 }),
  charger: species('CHARGER', PALETTE.red, { hp: 4, points: 200, radius: 23, speed: 77, windupSeconds: 0.6, chargeSeconds: 0.52, chargeSpeed: 635, restSeconds: 1.8 }),
});

export const BOSS = Object.freeze({
  label: 'ABYSSAL MAW',
  color: PALETTE.amber,
  radius: 72,
  baseHp: 60,
  hpPerBoss: 20,
  points: 2000,
  speed: 43,
  firstAttackSeconds: 0.8,
  burstCount: 12,
  bulletSpeed: 190,
  burstRestSeconds: 1.45,
  summonCount: 4,
  summonRestSeconds: 1.65,
  windupSeconds: 0.6,
  chargeSeconds: 0.68,
  chargeSpeed: 485,
  chargeRestSeconds: 1.5,
});

// Eight upgrades in the between-wave Reef Exchange. Prices grow x1.5 per level owned.
export const UPGRADES = Object.freeze([
  { id: 'rapid', name: 'Rapid Fins', price: 78, max: Infinity, description: ['Fire rate +12% / level', 'Stack for a bullet stream.'] },
  { id: 'twin', name: 'Twin Shot', price: 100, max: 1, description: ['Two pellets per salvo', 'Unlocks Triple Shot.'] },
  { id: 'triple', name: 'Triple Shot', price: 160, max: 1, requires: 'twin', description: ['Three pellets per salvo', 'Needs Twin Shot first.'] },
  { id: 'heavy', name: 'Heavy Rounds', price: 100, max: Infinity, description: ['Damage +1 / pellet / level', 'Melts armoured hosts.'] },
  { id: 'magnet', name: 'Magnet', price: 45, max: Infinity, description: ['Mote radius +40% / level', 'Collect from safer range.'] },
  { id: 'hull', name: 'Hull Plating', price: 95, max: 2, description: ['+1 max life and +1 life', 'Life cap: 5 hearts.'] },
  { id: 'dash', name: 'Dash Recharge', price: 90, max: Infinity, description: ['Dash cooldown x0.70', 'Floor: 0.40 seconds.'] },
  { id: 'cell', name: 'Overdrive Cell', price: 85, max: Infinity, description: ['Overdrive charge +25% / level', 'Q: 6 seconds full power.'] },
]);

export const MEDALS = Object.freeze([
  { id: 'first', name: 'FIRST BLOOD', detail: 'First kill' },
  { id: 'boss', name: 'WAVE 5', detail: 'Beat the first boss' },
  { id: 'combo8', name: 'COMBO x8', detail: 'Reach combo eight' },
  { id: 'combo16', name: 'COMBO x16', detail: 'Reach combo sixteen' },
  { id: 'overdrive3', name: 'TRIPLE OVERDRIVE', detail: 'Trigger Overdrive 3x in one run' },
  { id: 'kills100', name: '100 KILLS', detail: 'Defeat 100 creatures' },
  { id: 'shop5', name: 'SHOPAHOLIC', detail: 'Buy 5 upgrades' },
  { id: 'survivor', name: 'SURVIVOR', detail: 'Reach wave 10' },
]);

export const LEDGER_TYPES = Object.freeze([
  'drifter', 'darter', 'spitter', 'splitter', 'mini', 'charger', 'boss',
]);

export const SHOP = Object.freeze({
  x: 76, y: 166, width: 1128, height: 474,
  cardX: 96, cardY: 254, cardWidth: 260, cardHeight: 132, gapX: 16, gapY: 16,
  // The READY button: combat stays frozen until the player presses Enter or clicks it.
  ready: { x: 490, y: 580, width: 300, height: 44 },
});

export function shopCardRect(index) {
  if (!Number.isInteger(index) || index < 0 || index >= UPGRADES.length) {
    throw new Error(`shopCardRect needs a card index 0..${UPGRADES.length - 1} (got ${index})`);
  }
  const column = index % 4;
  const row = Math.floor(index / 4);
  return {
    x: SHOP.cardX + column * (SHOP.cardWidth + SHOP.gapX),
    y: SHOP.cardY + row * (SHOP.cardHeight + SHOP.gapY),
    width: SHOP.cardWidth,
    height: SHOP.cardHeight,
  };
}

// The wave roster: boss waves every 5th wave, then a fixed mix that grows with the
// wave number. The first four waves are hand-written; later waves cycle a pool.
const EARLY_ROSTERS = Object.freeze({
  1: ['drifter', 'drifter', 'drifter', 'drifter', 'drifter', 'drifter'],
  2: ['drifter', 'darter', 'drifter', 'darter', 'drifter', 'darter', 'drifter', 'darter'],
  3: ['drifter', 'spitter', 'darter', 'drifter', 'spitter', 'darter', 'drifter', 'spitter', 'darter', 'drifter'],
  4: ['splitter', 'splitter', 'splitter', 'splitter', 'drifter', 'darter', 'spitter', 'drifter', 'drifter', 'darter', 'spitter', 'drifter'],
});
const LATE_POOL = Object.freeze(['drifter', 'darter', 'spitter', 'charger', 'splitter', 'charger', 'spitter', 'darter']);

export function waveRoster(wave) {
  if (!Number.isInteger(wave) || wave < 1) throw new Error(`waveRoster needs wave >= 1 (got ${wave})`);
  if (wave % RULES.bossEvery === 0) {
    return ['boss', ...Array(RULES.bossEscort).fill('drifter')];
  }
  const early = EARLY_ROSTERS[wave];
  if (early) return [...early];
  const count = 4 + wave * 2;
  const roster = [];
  for (let index = 0; index < count; index += 1) roster.push(LATE_POOL[index % LATE_POOL.length]);
  return roster;
}

// Fail loudly at import time if any table above is malformed: a zero price, a
// missing prerequisite, a duplicate medal id or an unknown ledger type would
// otherwise surface mid-run as a confusing shop or ledger bug.
function checkTuning() {
  const problems = [];
  const finite = (value) => Number.isFinite(value) && value > 0;
  if (!finite(RULES.comboSeconds) || !finite(RULES.overdriveSeconds)) problems.push('RULES has a bad timer');
  if (!finite(PLAYER.speed) || !finite(PLAYER.bulletSpeed)) problems.push('PLAYER has a bad speed');
  if (!finite(BOSS.baseHp) || !finite(BOSS.burstCount)) problems.push('BOSS has a bad number');
  const ids = new Set();
  for (const upgrade of UPGRADES) {
    if (ids.has(upgrade.id)) problems.push(`duplicate upgrade ${upgrade.id}`);
    ids.add(upgrade.id);
    if (!finite(upgrade.price)) problems.push(`upgrade ${upgrade.id} has a bad price`);
    if (upgrade.requires && !ids.has(upgrade.requires) && !UPGRADES.some((item) => item.id === upgrade.requires)) {
      problems.push(`upgrade ${upgrade.id} requires unknown ${upgrade.requires}`);
    }
  }
  const medalIds = new Set();
  for (const medal of MEDALS) {
    if (medalIds.has(medal.id)) problems.push(`duplicate medal ${medal.id}`);
    medalIds.add(medal.id);
  }
  for (const type of LEDGER_TYPES) {
    if (type !== 'boss' && !ENEMIES[type]) problems.push(`ledger type ${type} is not an enemy`);
  }
  if (problems.length > 0) throw new Error(`bad tuning: ${problems.join('; ')}`);
}

checkTuning();
