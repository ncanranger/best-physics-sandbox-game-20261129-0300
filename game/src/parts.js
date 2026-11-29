// parts.js — the yard's part factories. Each spawn returns an engine body
// with gameplay hooks: rockets burn, balloons lift and pop, bombs fuse and
// chain, targets report when they fall.

import { makeBody, makeJoint } from './engine.js';
import { MATERIALS, ROCKET, BALLOON_LIFT } from './config.js';

const BALLOON_COLORS = ['#e4572e', '#2e86e4', '#f2b134', '#7bc950', '#b565d8'];

export function spawnPart(world, def, x, y, angle = 0, rng) {
  const mat = MATERIALS[def.material];
  const shape = def.shape === 'circle'
    ? { kind: 'circle', r: def.size }
    : { kind: 'box', hw: def.size[0] / 2, hh: def.size[1] / 2 };
  const body = makeBody({
    x, y, angle, shape, material: mat,
    kind: def.kind,
    color: def.kind === 'balloon' ? BALLOON_COLORS[Math.floor(rng() * BALLOON_COLORS.length)] : null,
    drag: def.kind === 'balloon' ? 0.5 : 0.012,
    gravityScale: def.kind === 'balloon' ? -0.25 : 1,
  });
  body.cost = def.cost;

  if (def.kind === 'rocket') {
    body.lit = false; body.fuel = ROCKET.burnSeconds;
    body.hooks = {
      force(w, b) {
        if (!b.lit || b.fuel <= 0) return [0, 0, 0];
        b.fuel -= 1 / 120;
        const dirx = Math.cos(b.angle), diry = Math.sin(b.angle);
        // thrust along the rocket's nose; the burn also damps the rocket's
        // own spin hard, so a mounted rocket pushes straight instead of
        // corkscrewing its vehicle around
        w.spawnFx('flame', b.x - dirx * 1.6, b.y - diry * 1.6, -dirx * 6, -diry * 6);
        return [dirx * ROCKET.thrust * b.mass * 0.12, diry * ROCKET.thrust * b.mass * 0.12, -b.w * b.mass * 22];
      },
    };
  }
  if (def.kind === 'balloon') {
    body.hooks = {
      force(w, b) {
        // buoyancy, not weight: a flat, strong lift so one balloon can
        // haul a crate and two can haul a small machine
        return [0, -BALLOON_LIFT * 50, 0];
      },
      onHit(other, speed, w, b) {
        if (speed > 8.5 && !b.dead) { b.dead = true; w.spawnFx('pop', b.x, b.y, 0, 0); w.sound('pop'); }
      },
    };
  }
  if (def.kind === 'bomb') {
    body.lit = false; body.fuse = 0;
    body.hooks = {
      onStep(dt, w, b) {
        if (!b.lit || b.dead) return;
        b.fuse -= dt;
        if (b.fuse <= 0) { b.dead = true; w.detonate(b.x, b.y); }
      },
      onBlast(w, b, fall) {
        if (!b.lit && fall > 0.25) { b.lit = true; b.fuse = 0.12 + Math.random() * 0.2; }
      },
      onHit(other, speed, w, b) {
        if (speed > 13 && !b.lit) { b.lit = true; b.fuse = 0.3; }
      },
    };
  }
  world.bodies.push(body);
  return body;
}

// A plain prop with an explicit shape/material (terrain dressing, dummies).
export function spawnProp(world, opts) {
  const body = makeBody(opts);
  world.bodies.push(body);
  return body;
}

// Static terrain block (ground, cliffs, plinths). Drawn by render.js.
export function spawnStatic(world, x, y, w, h, material = 'stone', kind = 'terrain') {
  const body = makeBody({
    x, y, isStatic: true, kind,
    shape: { kind: 'box', hw: w / 2, hh: h / 2 },
    material: MATERIALS[material],
  });
  world.bodies.push(body);
  return body;
}

// Axle: a wheel pinned to a chassis point so it can spin freely.
export function attachAxle(world, chassis, wheel, localPoint) {
  const j = makeJoint('point', chassis, wheel, localPoint, [0, 0]);
  world.joints.push(j);
  return j;
}

// Rod or spring between two bodies through world points grabbed by the player.
export function linkBodies(world, type, a, b, worldPtA, worldPtB, localA, localB) {
  const rest = Math.hypot(worldPtB[0] - worldPtA[0], worldPtB[1] - worldPtA[1]);
  const j = makeJoint(type, a, b, localA, localB, rest);
  j.rodWidth = type === 'rod' ? 0.34 : 0.16;
  world.joints.push(j);
  return j;
}
