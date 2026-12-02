// All drawing: the reef backdrop, the six enemy species and the boss, the lantern
// fish player, bullets and particles, the dense HUD (score top-centre, wave
// top-left, lives top-right, combo, mote count, dash and Overdrive bars, boss HP
// bar), the between-wave shop, pause and game-over panels.
//
// Nothing here owns game state: every function reads the world and paints it.
// Coordinates, colours and labels are the game's look — the refactor below moves
// them between helpers but never changes a number, a colour or a string.

import {
  WIDTH, HEIGHT, TAU, PALETTE as C, RULES, PLAYER,
  ENEMIES, BOSS, UPGRADES, MEDALS, LEDGER_TYPES, SHOP, shopCardRect, waveRoster,
} from './config.js';
import { clamp } from './world.js';

const FONT = 'Consolas, Menlo, monospace';
const formatNumber = (value) => Math.floor(value).toLocaleString('en-US');

function text(ctx, value, x, y, size = 14, color = C.ink, align = 'left', weight = 500) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(value, x, y);
}

function line(ctx, x1, y1, x2, y2, color, width = 1) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function dot(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}

function glow(ctx, color, blur = 14) {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
}

function clearGlow(ctx) {
  ctx.shadowBlur = 0;
}

// A dark panel with corner ticks in the given accent colour.
function panel(ctx, x, y, width, height, color = C.cyan) {
  ctx.fillStyle = '#061725f2';
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
  const tick = 17;
  const corners = [
    { px: x, py: y, dx: 1, dy: 1 },
    { px: x + width, py: y, dx: -1, dy: 1 },
    { px: x, py: y + height, dx: 1, dy: -1 },
    { px: x + width, py: y + height, dx: -1, dy: -1 },
  ];
  for (const corner of corners) {
    line(ctx, corner.px, corner.py, corner.px + corner.dx * tick, corner.py, color, 2);
    line(ctx, corner.px, corner.py, corner.px, corner.py + corner.dy * tick, color, 2);
  }
}

// A framed horizontal meter, amount in 0..1.
function bar(ctx, x, y, width, height, amount, color) {
  ctx.fillStyle = '#020b14';
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width * clamp(amount, 0, 1), height);
  ctx.strokeStyle = '#366172';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
}

function drawCaustics(ctx, world) {
  ctx.lineWidth = 1;
  for (let row = 0; row < 9; row += 1) {
    ctx.strokeStyle = row % 2 ? '#3ca4a00c' : '#6acddd0c';
    ctx.beginPath();
    for (let x = -40; x <= WIDTH + 40; x += 24) {
      const y = 145 + row * 65 + Math.sin(x * 0.009 + row * 1.7 + world.time * 0.1) * 21;
      if (x === -40) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = '#54829430';
  for (let row = 0; row < 11; row += 1) {
    for (let col = 0; col < 23; col += 1) {
      const x = 32 + col * 56 + (row % 2) * 15;
      const y = 146 + row * 49;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

function drawPlankton(ctx, world) {
  for (const mote of world.decor.plankton) {
    const x = (mote.x + Math.sin(world.time * 0.13 + mote.phase) * 17 + WIDTH) % WIDTH;
    const y = 118 + ((mote.y - world.time * mote.speed + 100000) % 557);
    ctx.globalAlpha = 0.28 + (Math.sin(world.time + mote.phase) + 1) * 0.2;
    glow(ctx, C.cyan, 7);
    dot(ctx, x, y, mote.radius, C.cyan);
  }
  ctx.globalAlpha = 1;
  clearGlow(ctx);
}

function drawBubbles(ctx, world) {
  for (const bubble of world.decor.bubbles) {
    const x = bubble.x + Math.sin(world.time * 0.5 + bubble.phase) * 10;
    const y = 120 + ((bubble.y - world.time * bubble.speed + 100000) % 563);
    ctx.strokeStyle = '#9ed8e52b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, bubble.radius, 0, TAU);
    ctx.stroke();
    dot(ctx, x - bubble.radius * 0.3, y - bubble.radius * 0.3, 0.8, '#d9ffff65');
  }
}

function background(ctx, world) {
  ctx.fillStyle = C.sea;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const light = ctx.createRadialGradient(640, 350, 20, 640, 350, 760);
  light.addColorStop(0, '#0c3041');
  light.addColorStop(0.6, '#082233');
  light.addColorStop(1, '#030b15');
  ctx.fillStyle = light;
  ctx.fillRect(0, 112, WIDTH, 572);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 113, WIDTH, 570);
  ctx.clip();
  drawCaustics(ctx, world);
  drawPlankton(ctx, world);
  drawBubbles(ctx, world);
  for (const coral of world.decor.corals) drawCoral(ctx, coral, world.time);
  ctx.restore();

  line(ctx, 23, 132, 23, 667, '#65f9ed35');
  line(ctx, 1257, 132, 1257, 667, '#65f9ed35');
}

function drawCoral(ctx, coral, time) {
  ctx.save();
  ctx.translate(coral.x, coral.y);
  ctx.scale(coral.scale, coral.scale);
  ctx.fillStyle = '#020b13';
  ctx.beginPath();
  ctx.ellipse(0, 4, 45, 16, 0, 0, TAU);
  ctx.fill();
  for (let branch = 0; branch < coral.branches; branch += 1) {
    const spread = (branch / Math.max(1, coral.branches - 1) - 0.5) * 1.6;
    const height = 48 + Math.sin(branch * 2.7 + coral.phase) * 22;
    const tipX = Math.sin(spread) * height;
    const tipY = -Math.cos(spread) * height;
    const sway = Math.sin(time * 0.7 + coral.phase + branch) * 3;
    ctx.strokeStyle = '#102b3a';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(0, 3);
    ctx.quadraticCurveTo(tipX * 0.2, tipY * 0.6, tipX + sway, tipY);
    ctx.stroke();
    glow(ctx, coral.color, 10);
    ctx.strokeStyle = coral.color;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (let fork = 1; fork <= 3; fork += 1) {
      const fraction = fork / 4;
      const bx = tipX * fraction;
      const by = tipY * fraction;
      const direction = (branch + fork) % 2 ? 1 : -1;
      line(ctx, bx, by, bx + direction * (13 + fork * 2), by - 12, coral.color, 1.2);
      dot(ctx, bx + direction * (13 + fork * 2), by - 12, 2, coral.color);
    }
    dot(ctx, tipX + sway, tipY, 2.5, C.ink);
  }
  ctx.restore();
}

function drawMotes(ctx, world) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const mote of world.motes) {
    const size = 3.4 + Math.min(4, Math.sqrt(mote.value) * 0.25);
    const bob = Math.sin(world.time * 4 + mote.phase) * 2;
    glow(ctx, C.amber, 13);
    ctx.fillStyle = C.amber;
    ctx.beginPath();
    ctx.moveTo(mote.x, mote.y + bob - size);
    ctx.lineTo(mote.x + size, mote.y + bob);
    ctx.lineTo(mote.x, mote.y + bob + size);
    ctx.lineTo(mote.x - size, mote.y + bob);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// --- One painter per species. Each runs inside the enemy's own transform
// (translated to its position, rotated to its angle), so the shapes are drawn
// facing right at the origin. ---

function paintDrifter(ctx, foe, time, color) {
  const radius = foe.radius;
  ctx.beginPath();
  for (let index = 0; index < 24; index += 1) {
    const angle = index * TAU / 24 + time * 0.35;
    const r = index % 2 ? radius * 0.72 : radius * 1.17;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  dot(ctx, 0, 0, 6, color);
  dot(ctx, 3, -2, 2, C.ink);
}

function paintDarter(ctx, foe, color) {
  ctx.beginPath();
  ctx.moveTo(23, 0);
  ctx.lineTo(-15, -12);
  ctx.lineTo(-8, 0);
  ctx.lineTo(-15, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  line(ctx, -8, 0, 11, 0, color, 3);
  dot(ctx, 6, -3, 2, C.ink);
  if (foe.mode === 'lunge') {
    line(ctx, -23, -4, -44, -4, '#65f9ed80', 2);
    line(ctx, -23, 4, -38, 4, '#65f9ed60', 2);
  }
}

function paintSpitter(ctx, foe, time, color) {
  ctx.beginPath();
  ctx.moveTo(-7, -20);
  ctx.bezierCurveTo(24, -23, 28, 22, -7, 20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  for (let index = 0; index < 5; index += 1) {
    const y = -14 + index * 7;
    ctx.beginPath();
    ctx.moveTo(-7, y);
    ctx.bezierCurveTo(-18, y + Math.sin(time * 5 + index) * 7, -24, y - 8, -34 - Math.sin(time * 4 + index) * 5, y + 4);
    ctx.stroke();
  }
  dot(ctx, 7, -6, 3, C.ink);
  dot(ctx, 7, 6, 3, C.ink);
}

function paintSplitter(ctx, foe, time, color) {
  const radius = foe.radius;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();
  ctx.stroke();
  if (foe.type === 'splitter') {
    ctx.globalAlpha *= 0.65;
    ctx.beginPath();
    ctx.arc(0, 0, radius - 5, -1.8, 0.9);
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (let index = 0; index < 3; index += 1) {
      const angle = index * TAU / 3 + time * 0.7;
      dot(ctx, Math.cos(angle) * 10, Math.sin(angle) * 10, 4, color);
    }
  } else {
    dot(ctx, 2, 0, 3, color);
    line(ctx, -10, 0, -16, -5, color, 1.5);
    line(ctx, -10, 0, -16, 5, color, 1.5);
  }
}

function paintCharger(ctx, color) {
  ctx.beginPath();
  ctx.moveTo(31, 0);
  ctx.quadraticCurveTo(4, -20, -20, -9);
  ctx.lineTo(-33, -17);
  ctx.lineTo(-28, 0);
  ctx.lineTo(-33, 17);
  ctx.lineTo(-20, 9);
  ctx.quadraticCurveTo(4, 20, 31, 0);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-5, -11);
  ctx.lineTo(3, -28);
  ctx.lineTo(11, -10);
  ctx.fill();
  ctx.stroke();
  dot(ctx, 15, -5, 3, C.ink);
  line(ctx, 11, 6, 23, 3, color, 1.5);
}

function paintBoss(ctx, color) {
  for (let index = 0; index < 16; index += 1) {
    const angle = index * TAU / 16;
    const inner = 63;
    const outer = 83 + (index % 2) * 9;
    line(ctx, Math.cos(angle) * inner, Math.sin(angle) * inner * 0.8, Math.cos(angle) * outer, Math.sin(angle) * outer * 0.8, color, 3);
  }
  ctx.beginPath();
  ctx.ellipse(0, 0, 80, 59, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = C.magenta;
  ctx.lineWidth = 1;
  for (let index = 0; index < 4; index += 1) {
    ctx.beginPath();
    ctx.ellipse(-13 + index * 11, 0, 27, 45, 0, -1.2, 1.2);
    ctx.stroke();
  }
  glow(ctx, C.red, 18);
  dot(ctx, 28, -30, 7, C.red);
  dot(ctx, 28, 30, 7, C.red);
  dot(ctx, 30, -30, 2, C.ink);
  dot(ctx, 30, 30, 2, C.ink);
  clearGlow(ctx);
  ctx.fillStyle = '#02070c';
  ctx.beginPath();
  ctx.ellipse(29, 0, 34, 23, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = C.gold;
  for (let index = 0; index < 7; index += 1) {
    const x = 4 + index * 8;
    const edge = Math.sqrt(Math.max(0, 1 - Math.pow((x - 29) / 34, 2))) * 22;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x - 3, side * edge);
      ctx.lineTo(x + 3, side * edge);
      ctx.lineTo(x, side * (edge - 10));
      ctx.fill();
    }
  }
}

function drawEnemy(ctx, foe, time) {
  const blueprint = foe.type === 'boss' ? BOSS : ENEMIES[foe.type];
  const color = foe.flash > 0 ? C.ink : blueprint.color;
  ctx.save();
  ctx.translate(foe.x, foe.y);
  ctx.rotate(foe.angle);
  ctx.globalAlpha = foe.spawn > 0 ? 0.6 + foe.spawn : 1;
  glow(ctx, color, foe.type === 'boss' ? 27 : 13);
  ctx.strokeStyle = color;
  ctx.fillStyle = '#0a2030';
  ctx.lineWidth = foe.type === 'boss' ? 3 : 2;

  if (foe.type === 'drifter') paintDrifter(ctx, foe, time, color);
  else if (foe.type === 'darter') paintDarter(ctx, foe, color);
  else if (foe.type === 'spitter') paintSpitter(ctx, foe, time, color);
  else if (foe.type === 'splitter' || foe.type === 'mini') paintSplitter(ctx, foe, time, color);
  else if (foe.type === 'charger') paintCharger(ctx, color);
  else if (foe.type === 'boss') paintBoss(ctx, color);

  clearGlow(ctx);
  ctx.restore();

  // Telegraph line while a Charger or the boss winds up a charge.
  if (foe.mode === 'windup') {
    ctx.save();
    ctx.strokeStyle = foe.type === 'boss' ? C.amber : C.red;
    ctx.globalAlpha = 0.35 + Math.sin(time * 30) * 0.15;
    ctx.lineWidth = foe.type === 'boss' ? 14 : 5;
    ctx.setLineDash([14, 12]);
    ctx.beginPath();
    ctx.moveTo(foe.x, foe.y);
    ctx.lineTo(foe.x + Math.cos(foe.angle) * 680, foe.y + Math.sin(foe.angle) * 680);
    ctx.stroke();
    ctx.restore();
  }

  if (foe.type !== 'boss' && foe.maxHp > 1 && foe.hp < foe.maxHp) {
    bar(ctx, foe.x - 17, foe.y - foe.radius - 11, 34, 4, foe.hp / foe.maxHp, blueprint.color);
  }
}

function drawPlayer(ctx, world) {
  const hero = world.player;
  const active = hero.overdriveLeft > 0;
  const color = active ? C.gold : C.cyan;
  ctx.save();
  ctx.translate(hero.x, hero.y);
  ctx.rotate(hero.angle);

  if (hero.dashLeft > 0) {
    for (let index = 1; index <= 5; index += 1) {
      ctx.globalAlpha = (1 - index / 6) * 0.27;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(-index * 19, 0, 20, 10, 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = hero.iframe > 0 ? 0.58 + Math.sin(world.time * 47) * 0.28 : 1;
  glow(ctx, color, active ? 28 : 20);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.fillStyle = '#164c59';
  const tail = Math.sin(hero.tail) * 6;
  // Tail fin.
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(-31, -12 + tail);
  ctx.lineTo(-25, tail * 0.45);
  ctx.lineTo(-31, 12 + tail);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Body.
  ctx.fillStyle = active ? '#78592b' : '#145764';
  ctx.beginPath();
  ctx.ellipse(0, 0, 21, 12, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  line(ctx, -7, 6, 1, 17, color, 1.5);
  line(ctx, -6, -7, 2, -17, color, 1.5);
  // Lantern stalk and lure.
  ctx.beginPath();
  ctx.moveTo(7, -9);
  ctx.quadraticCurveTo(9, -29, 24, -23);
  ctx.stroke();
  dot(ctx, 24, -23, 5, C.gold);
  dot(ctx, 11, -3, 4, C.ink);
  dot(ctx, 12, -3, 2, C.deep);
  line(ctx, 15, 5, 22, 3, color, 1.2);
  clearGlow(ctx);

  // A thin ring that keeps the player readable at thumbnail size.
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 27, 0, TAU);
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (hero.iframe > 0) {
    ctx.strokeStyle = '#e9fff8a0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

function drawProjectiles(ctx, world) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const bullet of world.playerBullets) {
    const color = bullet.gold ? C.gold : C.cyan;
    const direction = Math.atan2(bullet.vy, bullet.vx);
    glow(ctx, color, 12);
    line(ctx, bullet.x - Math.cos(direction) * 17, bullet.y - Math.sin(direction) * 17, bullet.x, bullet.y, color, bullet.radius * 1.3);
    dot(ctx, bullet.x, bullet.y, bullet.radius * 0.65, C.ink);
  }
  for (const bullet of world.enemyBullets) {
    glow(ctx, bullet.color, 14);
    dot(ctx, bullet.x, bullet.y, bullet.radius + 1, bullet.color);
    dot(ctx, bullet.x, bullet.y, bullet.radius * 0.45, C.ink);
  }
  for (const particle of world.particles) {
    ctx.globalAlpha = particle.life / particle.maxLife;
    glow(ctx, particle.color, 8);
    line(ctx, particle.x, particle.y, particle.x - particle.vx * 0.035, particle.y - particle.vy * 0.035, particle.color, particle.radius);
  }
  ctx.restore();
}

// One line describing what this run actually carries, for the HUD tagline.
function buildStatus(world) {
  const combat = world.stats();
  const labels = [];
  const pellets = combat.pellets === 3 ? 'TRIPLE SHOT' : combat.pellets === 2 ? 'TWIN SHOT' : 'SINGLE SHOT';
  labels.push(pellets);
  const extras = [
    [world.levels.rapid > 0, `RAPID LV${world.levels.rapid}`],
    [combat.damage > 1, `DMG ${combat.damage}`],
    [world.levels.magnet > 0, `MAGNET LV${world.levels.magnet}`],
    [world.levels.dash > 0, `DASH LV${world.levels.dash}`],
    [world.levels.cell > 0, `OD CELL LV${world.levels.cell}`],
  ];
  for (const [shown, label] of extras) {
    if (shown) labels.push(label);
  }
  return labels.join(' · ');
}

function drawHudTitle(ctx, world) {
  glow(ctx, C.cyan, 10);
  text(ctx, 'LUMEN REEF', 28, 23, 18, C.cyan, 'left', 800);
  clearGlow(ctx);
  // Build status, not a feature inventory: what this run actually carries.
  text(ctx, buildStatus(world), 190, 22, 9, C.muted);
}

function drawHudWave(ctx, world) {
  text(ctx, `WAVE ${String(world.wave).padStart(2, '0')}`, 28, 60, 28, C.ink, 'left', 800);
  const status = world.phase === 'shop' ? 'REEF SECURED' : `${world.enemies.length} HOSTILES`;
  text(ctx, status, 30, 83, 12, C.cyan);
}

function drawHudMotes(ctx, world) {
  text(ctx, `◆ ${formatNumber(world.coins)}`, 210, 59, 23, C.amber, 'left', 800);
  const hint = world.phase === 'shop' ? '1–8 / CLICK TO EVOLVE' : 'SHOP AFTER EACH WAVE';
  text(ctx, hint, 211, 82, 10, C.muted);
}

function drawHudScore(ctx, world) {
  text(ctx, 'SCORE', 650, 23, 10, C.muted, 'center');
  glow(ctx, C.cyan, 12);
  text(ctx, formatNumber(world.score), 650, 63, 42, C.ink, 'center', 800);
  clearGlow(ctx);
  if (world.comboLeft > 0 && world.combo > 1) {
    const color = world.combo >= 8 ? C.amber : C.cyan;
    text(ctx, `×${world.combo} COMBO`, 650, 92, 22, color, 'center', 800);
    bar(ctx, 573, 100, 154, 3, world.comboLeft / RULES.comboSeconds, color);
  } else {
    text(ctx, '3s CHAIN → ×16', 650, 91, 11, C.muted, 'center');
  }
}

function drawHudLives(ctx, world) {
  // Lives, top-right corner, as hearts. (Best score lives on the pause
  // screen and the game-over panel, not in the combat HUD.)
  text(ctx, 'LIVES', 1007, 18, 9, C.muted);
  for (let index = 0; index < world.player.maxLives; index += 1) {
    const alive = index < world.player.lives;
    text(ctx, '♥', 1007 + index * 28, 43, 25, alive ? C.red : '#28414c');
  }
}

function drawHudMeters(ctx, world) {
  const combat = world.stats();
  const dashReady = 1 - world.player.dashCooldown / combat.dashCooldown;
  text(ctx, 'DASH', 1008, 64, 9, C.muted);
  const dashLabel = world.player.dashCooldown > 0
    ? `${Math.max(0.1, world.player.dashCooldown).toFixed(1)}s`
    : 'READY';
  text(ctx, dashLabel, 1110, 64, 9, C.cyan, 'right');
  bar(ctx, 1008, 71, 104, 7, dashReady, C.cyan);

  text(ctx, 'OVERDRIVE', 1131, 64, 9, C.muted);
  const active = world.player.overdriveLeft > 0;
  const fill = active ? world.player.overdriveLeft / RULES.overdriveSeconds : world.overdrive;
  bar(ctx, 1131, 71, 120, 7, fill, C.amber);
  let label;
  let labelColor = C.muted;
  if (active) {
    label = `ACTIVE ${Math.max(0.1, world.player.overdriveLeft).toFixed(1)}s`;
    labelColor = C.amber;
  } else if (world.overdrive >= 1) {
    label = 'Q · READY';
    labelColor = C.amber;
  } else {
    label = `Q · ${Math.floor(world.overdrive * 100)}%`;
  }
  text(ctx, label, 1251, 94, 10, labelColor, 'right');
}

// Boss HP bar with its current phase — hidden once the run is over, so the
// game-over panel owns the screen.
function drawHudBoss(ctx, world) {
  const boss = world.enemies.find((foe) => foe.type === 'boss');
  if (boss && world.phase !== 'over') {
    // Phase from live HP, not the stored field (which lags one step behind damage).
    const phase = boss.hp > boss.maxHp * 0.66 ? 1 : boss.hp > boss.maxHp * 0.33 ? 2 : 3;
    const phaseLabel = phase === 3 ? 'ABYSSAL MAW — PHASE 3 · ENRAGED' : `ABYSSAL MAW — PHASE ${phase}`;
    const barColor = phase === 3 ? C.red : C.amber;
    text(ctx, phaseLabel, 640, 128, 11, barColor, 'center', 800);
    bar(ctx, 340, 136, 600, 9, boss.hp / boss.maxHp, barColor);
    text(ctx, `${Math.ceil(boss.hp)} / ${Math.ceil(boss.maxHp)}`, 951, 144, 10, barColor);
  } else if (world.phase === 'active') {
    text(ctx, 'NIGHT CURRENT / LIVE FIRE', 640, 133, 9, '#82a9b760', 'center');
  }
}

function drawHudFooter(ctx) {
  ctx.fillStyle = '#04111ef2';
  ctx.fillRect(0, 684, WIDTH, 36);
  line(ctx, 0, 684, WIDTH, 684, '#65f9ed50');
  text(ctx, 'WASD / ↑↓←→ MOVE   MOUSE AIM + HOLD LMB FIRE   SHIFT / SPACE DASH   Q OVERDRIVE', 25, 706, 11, C.muted);
  text(ctx, 'P / ESC PAUSE · R RESTART AFTER KO', 1254, 706, 10, C.cyan, 'right');
}

function drawHud(ctx, world) {
  ctx.fillStyle = '#04111eef';
  ctx.fillRect(0, 0, WIDTH, 112);
  line(ctx, 0, 111, WIDTH, 111, '#65f9ed66');
  drawHudTitle(ctx, world);
  drawHudWave(ctx, world);
  drawHudMotes(ctx, world);
  drawHudScore(ctx, world);
  drawHudLives(ctx, world);
  drawHudMeters(ctx, world);
  drawHudBoss(ctx, world);
  drawHudFooter(ctx);
}

// One line previewing the wave the shop leads into.
function nextWavePreview(world) {
  const roster = waveRoster(world.wave + 1);
  const counts = {};
  for (const type of roster) counts[type] = (counts[type] ?? 0) + 1;
  const parts = Object.entries(counts).map(([type, count]) => {
    const blueprint = type === 'boss' ? BOSS : ENEMIES[type];
    return `${count}× ${blueprint.label}`;
  });
  return `NEXT WAVE ${world.wave + 1}: ${parts.join(' · ')}`;
}

function drawShopCard(ctx, world, upgrade, index, pointer) {
  const rect = shopCardRect(index);
  const available = world.canBuy(index);
  const level = world.levels[upgrade.id];
  const hovered = pointer
    && pointer.x >= rect.x && pointer.x <= rect.x + rect.width
    && pointer.y >= rect.y && pointer.y <= rect.y + rect.height;
  const accent = available.ok ? C.cyan : available.reason === 'MAX LEVEL' ? C.amber : '#5c7886';
  ctx.fillStyle = hovered && available.ok ? '#163e4a' : '#0c2533';
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  ctx.strokeStyle = hovered ? C.ink : available.ok ? '#65f9ed88' : C.line;
  ctx.lineWidth = hovered ? 2 : 1;
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.width - 1, rect.height - 1);
  ctx.fillStyle = accent;
  ctx.fillRect(rect.x, rect.y, 4, rect.height);
  text(ctx, `[${index + 1}]`, rect.x + 13, rect.y + 25, 16, accent, 'left', 800);
  text(ctx, upgrade.name, rect.x + 53, rect.y + 25, 16, C.ink, 'left', 700);
  text(ctx, `LV ${level}`, rect.x + 15, rect.y + 47, 10, C.amber);
  text(ctx, upgrade.description[0], rect.x + 15, rect.y + 70, 11, C.muted);
  text(ctx, upgrade.description[1], rect.x + 15, rect.y + 87, 10, C.muted);
  const capped = available.reason === 'MAX LEVEL';
  const priceLabel = capped ? 'COMPLETE' : `◆ ${formatNumber(world.price(index))}`;
  text(ctx, priceLabel, rect.x + 15, rect.y + 115, 16, accent, 'left', 800);
  text(ctx, available.reason, rect.x + rect.width - 12, rect.y + 114, 9, accent, 'right');
}

function drawShop(ctx, world, pointer) {
  ctx.fillStyle = '#020914ae';
  ctx.fillRect(0, 113, WIDTH, 571);
  panel(ctx, SHOP.x, SHOP.y, SHOP.width, SHOP.height);
  text(ctx, 'REEF EXCHANGE', 99, 203, 28, C.cyan, 'left', 800);
  text(ctx, `WAVE ${world.wave} COMPLETE → WAVE ${world.wave + 1}`, 100, 225, 12, C.muted);
  text(ctx, `◆ ${formatNumber(world.coins)} MOTE`, 1180, 203, 27, C.amber, 'right', 800);
  text(ctx, 'PRICE ×1.5 PER LEVEL · 1–8 OR CLICK TO BUY', 1180, 225, 10, C.muted, 'right');

  UPGRADES.forEach((upgrade, index) => drawShopCard(ctx, world, upgrade, index, pointer));

  // Next-wave preview + the READY button. Combat stays frozen until the player dives in.
  text(ctx, nextWavePreview(world), 100, 566, 13, C.ink);
  const bossNext = (world.wave + 1) % RULES.bossEvery === 0;
  const warning = bossNext ? 'WARNING / ABYSSAL MAW INBOUND' : 'COMBAT IS FROZEN — TAKE YOUR TIME';
  text(ctx, warning, 1180, 566, 12, bossNext ? C.red : C.muted, 'right');
  const ready = SHOP.ready;
  const readyHover = pointer
    && pointer.x >= ready.x && pointer.x <= ready.x + ready.width
    && pointer.y >= ready.y && pointer.y <= ready.y + ready.height;
  ctx.fillStyle = readyHover ? '#1a5a44' : '#0e3a2e';
  ctx.fillRect(ready.x, ready.y, ready.width, ready.height);
  ctx.strokeStyle = readyHover ? C.ink : C.cyan;
  ctx.lineWidth = readyHover ? 2 : 1;
  ctx.strokeRect(ready.x + 0.5, ready.y + 0.5, ready.width - 1, ready.height - 1);
  text(ctx, `READY · DIVE WAVE ${world.wave + 1}`, 640, ready.y + 28, 17, C.cyan, 'center', 800);
}

function drawPause(ctx, world) {
  ctx.fillStyle = '#020914b8';
  ctx.fillRect(0, 113, WIDTH, 571);
  panel(ctx, 405, 252, 470, 230);
  text(ctx, 'CURRENT HELD', 640, 312, 32, C.cyan, 'center', 800);
  text(ctx, 'PAUSED', 640, 345, 16, C.ink, 'center');
  text(ctx, `BEST ${formatNumber(Math.max(world.best, world.score))}  ·  SEED ${world.seed}`, 640, 382, 12, C.amber, 'center');
  text(ctx, 'WASD MOVE · MOUSE AIM · HOLD LMB FIRE · SHIFT DASH · Q OVERDRIVE', 640, 410, 10, C.muted, 'center');
  text(ctx, 'P / ESC TO RESUME', 640, 440, 12, C.muted, 'center');
}

function drawGameOver(ctx, world) {
  ctx.fillStyle = '#020914bb';
  ctx.fillRect(0, 113, WIDTH, 571);
  panel(ctx, 196, 158, 888, 500, C.amber);
  text(ctx, 'GAME OVER', 640, 205, 34, C.ink, 'center', 800);
  text(ctx, 'THE REEF REMEMBERS YOUR LIGHT', 640, 229, 11, C.cyan, 'center');
  text(ctx, 'FINAL SCORE', 242, 261, 11, C.muted);
  glow(ctx, C.amber, 14);
  text(ctx, formatNumber(world.score), 242, 310, 49, C.amber, 'left', 800);
  clearGlow(ctx);
  text(ctx, `WAVE ${world.ledger.highestWave}  ·  BEST ${formatNumber(world.best)}`, 242, 335, 12, C.ink);
  line(ctx, 242, 350, 615, 350, C.line);
  text(ctx, 'REEF LEDGER / CONFIRMED KILLS', 242, 375, 11, C.cyan);
  LEDGER_TYPES.forEach((type, index) => {
    const column = index < 4 ? 0 : 1;
    const row = index < 4 ? index : index - 4;
    const x = 242 + column * 190;
    const y = 402 + row * 25;
    const blueprint = type === 'boss' ? BOSS : ENEMIES[type];
    text(ctx, blueprint.label, x, y, 11, blueprint.color);
    text(ctx, formatNumber(world.ledger.kills[type]), x + 160, y, 12, C.ink, 'right');
  });
  const accuracy = world.ledger.shots ? Math.round(world.ledger.hits / world.ledger.shots * 100) : 0;
  text(ctx, `TOTAL KILLS  ${world.totalKills}`, 242, 522, 12, C.ink);
  text(ctx, `MOTE BANKED  ${formatNumber(world.ledger.motes)}  ·  SPENT ${formatNumber(world.ledger.spent)}`, 242, 547, 12, C.amber);
  text(ctx, `ACCURACY     ${accuracy}% (${world.ledger.hits}/${world.ledger.shots})`, 242, 572, 11, C.muted);
  line(ctx, 647, 252, 647, 589, C.line);

  const earned = MEDALS.filter((medal) => world.medals.has(medal.id));
  text(ctx, `MEDALS / ${earned.length} OF 8`, 681, 271, 15, C.amber, 'left', 800);
  if (!earned.length) {
    text(ctx, 'First light still waiting.', 681, 319, 12, C.muted);
  }
  const twoColumns = earned.length > 4;
  const cardWidth = twoColumns ? 172 : 355;
  earned.forEach((medal, index) => {
    const column = twoColumns ? Math.floor(index / 4) : 0;
    const row = index % 4;
    const x = 681 + column * 182;
    const y = 292 + row * 67;
    ctx.fillStyle = '#342d1d88';
    ctx.fillRect(x, y, cardWidth, 55);
    line(ctx, x, y, x, y + 55, C.amber, 2);
    text(ctx, '◆', x + 12, y + 23, 15, C.amber);
    text(ctx, medal.name, x + 35, y + 22, twoColumns ? 10 : 13, C.ink, 'left', 800);
    if (!twoColumns) {
      text(ctx, medal.detail, x + 35, y + 41, 10, C.muted);
    }
  });
  text(ctx, 'R · DIVE AGAIN / SAME SEED, NEW DECISIONS', 640, 629, 14, C.cyan, 'center', 700);
}

function drawCrosshair(ctx, world, pointer) {
  if (!pointer || world.phase !== 'active' || world.paused) return;
  const { x, y } = pointer;
  if (y < 145 || y > 680) return;
  const color = world.player.overdriveLeft > 0 ? C.amber : C.cyan;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.arc(x, y, 9, 0, TAU);
  ctx.stroke();
  line(ctx, x - 15, y, x - 5, y, color);
  line(ctx, x + 5, y, x + 15, y, color);
  line(ctx, x, y - 15, x, y - 5, color);
  line(ctx, x, y + 5, x, y + 15, color);
  ctx.restore();
}

function drawWorldTexts(ctx, world, screenOnly) {
  for (const item of world.texts) {
    if (Boolean(item.screen) !== screenOnly) continue;
    ctx.globalAlpha = Math.min(1, item.life / (screenOnly ? 0.3 : 0.2));
    text(ctx, item.text, item.x, item.y, item.size, item.color, 'center', 800);
  }
  ctx.globalAlpha = 1;
}

export function render(ctx, world, pointer = null) {
  ctx.save();
  background(ctx, world);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 113, WIDTH, 571);
  ctx.clip();
  const shake = world.shake * 14;
  ctx.translate(Math.sin(world.time * 117) * shake, Math.cos(world.time * 93) * shake * 0.65);
  drawMotes(ctx, world);
  for (const foe of world.enemies) drawEnemy(ctx, foe, world.time);
  drawProjectiles(ctx, world);
  drawPlayer(ctx, world);
  drawWorldTexts(ctx, world, false);
  ctx.restore();

  if (world.player.overdriveLeft > 0) {
    const alpha = 0.025 + (Math.sin(world.time * 11) + 1) * 0.018;
    ctx.fillStyle = `rgba(255,210,118,${alpha})`;
    ctx.fillRect(0, 113, WIDTH, 571);
  }
  if (world.screenFlash > 0) {
    ctx.fillStyle = `rgba(255,104,124,${world.screenFlash * 0.55})`;
    ctx.fillRect(0, 113, WIDTH, 571);
  }

  drawHud(ctx, world);
  drawWorldTexts(ctx, world, true);

  if (world.phase === 'shop') drawShop(ctx, world, pointer);
  if (world.phase === 'over') drawGameOver(ctx, world);
  if (world.paused && world.phase !== 'over') drawPause(ctx, world);
  drawCrosshair(ctx, world, pointer);
  ctx.restore();
}
