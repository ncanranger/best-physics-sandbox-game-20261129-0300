// world.js — world state, the effects system, explosions, the free-play
// yard and the three challenge scenes with their win checks.

import { WORLD, MATERIALS, EXPLOSION, PARTS } from './config.js';
import { makeBody, explode } from './engine.js';
import { spawnPart, spawnProp, spawnStatic, attachAxle, linkBodies } from './parts.js';
import { makeRandom } from './random.js';

export function makeWorld(seed = 1) {
  const world = {
    bodies: [], joints: [], touches: [], contacts: [],
    gravity: WORLD.gravity,
    rng: makeRandom(seed),
    particles: [], rings: [],
    mode: 'free',            // free | topple | deliver | jump
    spent: 0,
    won: false, winTime: 0,
    time: 0, shake: 0,
    targets: [], star: null, cart: null, goalZone: null,
    message: '',
    sound(name) {},          // wired up by main.js (audio.js)
    spawnFx(type, x, y, vx, vy) { spawnFx(world, type, x, y, vx, vy); },
    detonate(x, y) { detonate(world, x, y); },
  };
  return world;
}

// --- effects -------------------------------------------------------------
export function spawnFx(world, type, x, y, vx, vy) {
  const rng = world.rng;
  if (type === 'flame') {
    world.particles.push({ type, x, y, vx: vx + (rng() - 0.5) * 3, vy: vy + (rng() - 0.5) * 3, life: 0.32, max: 0.32, size: 0.55 + rng() * 0.5 });
  } else if (type === 'pop') {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      world.particles.push({ type: 'spark', x, y, vx: Math.cos(a) * 6, vy: Math.sin(a) * 6, life: 0.3, max: 0.3, size: 0.22, color: '#ffd94d' });
    }
  }
}

export function burst(world, x, y, type, n, color) {
  const rng = world.rng;
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, sp = 2 + rng() * (type === 'confetti' ? 9 : 13);
    world.particles.push({
      type, x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (type === 'confetti' ? 5 : 2),
      life: 0.5 + rng() * 0.7, max: 1.1, size: 0.18 + rng() * 0.3, color,
      rot: rng() * 6.28, vr: (rng() - 0.5) * 12,
    });
  }
}

export function detonate(world, x, y) {
  explode(world, x, y, EXPLOSION.radius, EXPLOSION.power);
  burst(world, x, y, 'fire', 26);
  burst(world, x, y, 'dust', 16, '#c9b18c');
  world.rings.push({ x, y, r: 1, life: 0.38, max: 0.38 });
  world.shake = Math.min(1.2, world.shake + 0.7);
  world.sound('boom');
}

export function updateEffects(world, dt) {
  world.time += dt;
  world.shake = Math.max(0, world.shake - dt * 2.2);
  for (const p of world.particles) {
    p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.type === 'confetti') { p.vy += 9 * dt; p.vx *= 0.98; p.rot += p.vr * dt; }
    else if (p.type === 'dust') { p.vy -= 1.2 * dt; p.vx *= 0.96; }
    else if (p.type === 'fire') { p.vy -= 3 * dt; }
  }
  world.particles = world.particles.filter((p) => p.life > 0);
  for (const r of world.rings) { r.life -= dt; r.r += 34 * dt; }
  world.rings = world.rings.filter((r) => r.life > 0);
  // contact dust: hard landings puff a little dirt (throttled by count)
  if (world.particles.length < 240) {
    for (const c of world.contacts) {
      const rel = Math.hypot(c.b.vx - c.a.vx, c.b.vy - c.a.vy);
      if (rel > 6 && world.rng() < 0.3) {
        world.particles.push({ type: 'dust', x: c.px, y: c.py, vx: (world.rng() - 0.5) * 2, vy: -1 - world.rng() * 2, life: 0.5, max: 0.5, size: 0.3 + world.rng() * 0.35, color: '#d8c49a' });
      }
    }
  }
}

// --- terrain ---------------------------------------------------------------
function ground(world, from = -30, to = WORLD.width + 30) {
  const w = to - from;
  spawnStatic(world, from + w / 2, WORLD.groundY + 3, w, 6, 'stone', 'ground');
}

// A target dummy: a stone post with a round head, one body so it topples
// as a single piece. Its start pose is remembered for the win check.
function spawnTarget(world, x, y) {
  const t = spawnProp(world, {
    x, y, kind: 'target',
    shape: { kind: 'box', hw: 0.55, hh: 1.7 },
    material: MATERIALS.stone,
  });
  t.startY = y; t.startAngle = 0;
  world.targets.push(t);
  return t;
}

function partDef(kind) { return PARTS.find((p) => p.kind === kind); }
function put(world, kind, x, y, angle = 0) {
  return spawnPart(world, partDef(kind), x, y, angle, world.rng);
}

// A little two-wheel cart with an optional rocket on its back.
// y is the chassis centre; wheels spawn exactly on their axle anchors so
// nothing snaps or flips on the first step.
export function buildCart(world, x, y, withRocket) {
  const chassis = put(world, 'plank', x, y);
  chassis.kind = 'cart';
  const w1 = put(world, 'wheel', x - 2.2, y + 0.4);
  const w2 = put(world, 'wheel', x + 2.2, y + 0.4);
  attachAxle(world, chassis, w1, [-2.2, 0.4]);
  attachAxle(world, chassis, w2, [2.2, 0.4]);
  let rocket = null;
  if (withRocket) {
    // a pusher rocket behind the cart, thrust line at axle height: a
    // rocket mounted on top would somersault the cart over its front
    // wheel, so it pushes from behind, braced by three rods
    rocket = put(world, 'rocket', x - 4.7, y - 0.05);
    linkBodies(world, 'rod', chassis, rocket, [x - 3.0, y - 0.4], [x - 3.45, y - 0.35], [-3.0, -0.4], [1.25, -0.3]);
    linkBodies(world, 'rod', chassis, rocket, [x - 3.0, y + 0.4], [x - 3.45, y + 0.25], [-3.0, 0.4], [1.25, 0.3]);
    linkBodies(world, 'rod', chassis, rocket, [x - 1.2, y + 0.45], [x - 4.1, y + 0.45], [-1.2, 0.45], [0.6, 0.5]);
  }
  world.cart = chassis;
  return { chassis, rocket, wheels: [w1, w2] };
}
// (buildCart is also used by shots.js to stage the delivery run.)

// --- scenes ------------------------------------------------------------------
export function buildFreeScene(world) {
  world.mode = 'free';
  ground(world);
  const gy = WORLD.groundY;
  // a castle of crates, planks and beams (kept right of the palette)
  for (let row = 0; row < 3; row++) {
    put(world, 'crate', 26, gy - 1.1 - row * 2.2);
    put(world, 'crate', 28.2, gy - 1.1 - row * 2.2);
  }
  put(world, 'plank', 27.1, gy - 7.3);
  put(world, 'beam', 25.4, gy - 10.2);
  put(world, 'beam', 28.8, gy - 10.2);
  put(world, 'plank', 27.1, gy - 13.1);
  put(world, 'crate', 27.1, gy - 14.6);
  // a ramp and a runaway ball in the middle
  const ramp = spawnStatic(world, 46, gy - 2.2, 16, 1.2, 'wood', 'ramp');
  ramp.angle = -0.32;
  const ball = put(world, 'ball', 40.5, gy - 8.6);
  ball.vx = 2.2;
  // the cart, ready to roll
  buildCart(world, 68, gy - 1.55, true);
  // a crane with a swinging wrecking ball on the right: mast, jib, cable
  spawnStatic(world, 106, gy - 23, 1.8, 46, 'steel', 'crane');
  spawnStatic(world, 98, gy - 45.2, 19, 1.8, 'steel', 'crane');
  const tip = spawnStatic(world, 90, gy - 44, 1, 2.4, 'steel', 'crane');
  const wreck = put(world, 'block', 90, gy - 30);
  wreck.kind = 'wrecking';
  linkBodies(world, 'rod', tip, wreck, [90, gy - 43], [90, gy - 30], [0, 1], [0, 0]);
  wreck.vx = 5.2; // it starts mid-swing
  // a balloon drifting up with a crate under it
  const cargo = put(world, 'crate', 84, gy - 3.4);
  const bal = put(world, 'balloon', 84, gy - 7.4);
  linkBodies(world, 'rod', cargo, bal, [84, gy - 4.4], [84, gy - 6.6], [0, -1.0], [0, 0.8]);
  world.message = 'Free play: build anything. The wrecking ball is already swinging.';
}

export function buildTopple(world) {
  world.mode = 'topple';
  ground(world);
  const gy = WORLD.groundY;
  // plinth tower with three dummies on top
  spawnStatic(world, 78, gy - 1, 26, 2, 'stone', 'plinth');
  put(world, 'crate', 68, gy - 3.1); put(world, 'crate', 88, gy - 3.1);
  put(world, 'plank', 78, gy - 4.6);
  put(world, 'beam', 72, gy - 7.4); put(world, 'beam', 84, gy - 7.4);
  put(world, 'plank', 78, gy - 10.2);
  spawnTarget(world, 70, gy - 12.6);
  spawnTarget(world, 78, gy - 12.6);
  spawnTarget(world, 86, gy - 12.6);
  // the player's tools of destruction: a cart, a bomb, loose balls
  buildCart(world, 30, gy - 1.55, true);
  put(world, 'bomb', 40, gy - 0.9);
  put(world, 'ball', 24, gy - 0.95);
  put(world, 'ball', 24, gy - 2.9);
  world.message = 'TOPPLE: knock all 3 dummies off the tower. Ram it, bomb it, drop things on it.';
}

export function buildDeliver(world) {
  world.mode = 'deliver';
  ground(world);
  const gy = WORLD.groundY;
  // star crate on a ledge at the left
  spawnStatic(world, 27, gy - 5.5, 18, 1.4, 'wood', 'ledge');
  const star = spawnProp(world, {
    x: 27, y: gy - 7.6, kind: 'star',
    shape: { kind: 'box', hw: 1.1, hh: 1.1 }, material: MATERIALS.gold,
  });
  world.star = star;
  // obstacles between the ledge and the goal
  put(world, 'crate', 44, gy - 1.1); put(world, 'crate', 44, gy - 3.3);
  put(world, 'beam', 58, gy - 2.6);
  spawnStatic(world, 74, gy - 3, 2, 6, 'stone', 'wall');
  // goal ring on the right
  world.goalZone = { x: 104, y: gy - 2.4, r: 3.4 };
  spawnStatic(world, 104, gy - 0.4, 12, 0.8, 'wood', 'goalbase');
  // gear to build a crane, a cart, or a balloon lift
  buildCart(world, 34, gy - 1.55, false);
  put(world, 'balloon', 24, gy - 1.05);
  put(world, 'plank', 34, gy - 0.45);
  put(world, 'plank', 34, gy - 1.4);
  world.message = 'DELIVER: get the gold star crate into the glowing ring. Build a crane, cart or balloon lift.';
}

export function buildJump(world) {
  world.mode = 'jump';
  const gy = WORLD.groundY;
  // two cliffs and a gap, with a pit floor below for soft landings
  spawnStatic(world, 8, gy + 11, 76, 22, 'stone', 'cliff');
  spawnStatic(world, 120, gy + 11, 76, 22, 'stone', 'cliff');
  spawnStatic(world, 64, gy + 22, 40, 4, 'stone', 'pitfloor');
  world.gap = { from: 46, to: 82 };
  // a wooden launch ramp at the cliff edge
  const ramp = spawnStatic(world, 44, gy - 1.7, 15, 1.1, 'wood', 'ramp');
  ramp.angle = -0.3;
  // the flag zone on the far cliff
  world.goalZone = { x: 116, y: gy - 2.4, r: 4.2 };
  spawnStatic(world, 116, gy - 0.4, 14, 0.8, 'wood', 'goalbase');
  const { rocket } = buildCart(world, 28, gy - 1.55, true);
  world.jumpRocket = rocket;
  world.message = 'GAP JUMP: light the rocket (Ignite tool) and fly the cart up the ramp to the flag.';
}

export const SCENES = { free: buildFreeScene, topple: buildTopple, deliver: buildDeliver, jump: buildJump };

export function resetWorld(world) {
  world.bodies = []; world.joints = []; world.particles = []; world.rings = [];
  world.targets = []; world.star = null; world.cart = null; world.goalZone = null;
  world.gap = null; world.jumpRocket = null;
  world.won = false; world.spent = 0; world.time = 0; world.shake = 0;
}

export function loadScene(world, mode) {
  resetWorld(world);
  SCENES[mode](world);
}

// --- win checks --------------------------------------------------------------
export function checkGoals(world) {
  if (world.won) return;
  if (world.mode === 'topple') {
    const down = world.targets.filter((t) => t.y > t.startY + 2.2 || Math.abs(t.angle) > 0.85);
    if (world.targets.length && down.length === world.targets.length) win(world, 'TOWER TOPPLED!');
  } else if (world.mode === 'deliver' && world.star && world.goalZone) {
    const d = Math.hypot(world.star.x - world.goalZone.x, world.star.y - world.goalZone.y);
    if (d < world.goalZone.r) win(world, 'STAR DELIVERED!');
  } else if (world.mode === 'jump' && world.cart && world.goalZone) {
    const d = Math.hypot(world.cart.x - world.goalZone.x, world.cart.y - world.goalZone.y);
    if (d < world.goalZone.r + 1.5) win(world, 'WHAT A JUMP!');
  }
}

function win(world, text) {
  world.won = true; world.winTime = world.time; world.winText = text;
  world.sound('win');
  if (world.goalZone) burst(world, world.goalZone.x, world.goalZone.y - 2, 'confetti', 42, '#ffd94d');
  burst(world, 64, 30, 'confetti', 30, '#e4572e');
}
