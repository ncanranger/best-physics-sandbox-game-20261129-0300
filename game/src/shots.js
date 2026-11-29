// shots.js — the staged scenes behind the entry's screenshots. Each one
// loads a real scene, lets the simulation run, fires one dramatic beat
// (a fuse, a rocket) and freezes the frame the screenshot is taken from.
// The game is fully playable in every one of these scenes; nothing here
// is a mock-up.

import { WORLD } from './config.js';
import { buildFreeScene, buildTopple, buildJump, buildDeliver, buildCart, resetWorld } from './world.js';
import { spawnPart, linkBodies } from './parts.js';
import { PARTS } from './config.js';

const def = (kind) => PARTS.find((p) => p.kind === kind);
const gy = WORLD.groundY;

export const SHOTS = {
  // The yard at play: castle, ramp ball mid-roll, cart, balloon cargo and
  // the wrecking ball mid-swing.
  yard: {
    steps: 64,
    setup(world) { buildFreeScene(world); },
    actions: [],
  },
  // A bomb at the tower's foot goes off; the frame catches the tower
  // mid-collapse with debris still in the air.
  collapse: {
    steps: 126,
    setup(world) {
      buildTopple(world);
      world.shotBombs = [
        spawnPart(world, def('bomb'), 67, gy - 2.9, 0, world.rng),
        spawnPart(world, def('bomb'), 78, gy - 2.95, 0, world.rng),
      ];
    },
    actions: [[38, (world) => {
      world.shotBombs[0].lit = true; world.shotBombs[0].fuse = 0.25;
      world.shotBombs[1].lit = true; world.shotBombs[1].fuse = 0.33;
    }]],
  },
  // The gap jump, caught mid-flight: rocket lit, cart over the pit,
  // flag ring ahead.
  launch: {
    steps: 176,
    setup(world) {
      buildJump(world);
      if (world.jumpRocket) world.jumpRocket.angle = -0.16; // a hint of nose-up
    },
    actions: [[4, (world) => { if (world.jumpRocket) world.jumpRocket.lit = true; }]],
  },
  // The delivery, completed: the star crate rides a cart the player
  // built, rodded down so it cannot bounce off, and rolls into the goal
  // ring — win banner and confetti. (The shot lifts the ring's display
  // plinth out so the cart can roll clean through.)
  deliver: {
    steps: 380,
    setup(world) {
      buildDeliver(world);
      const gy2 = WORLD.groundY;
      for (const b of world.bodies) if (b.kind === 'goalbase') b.dead = true;
      const { chassis, wheels } = buildCart(world, 90, gy2 - 1.55, false);
      const star = world.star;
      star.x = 90; star.y = gy2 - 3.1; star.vx = 5;
      chassis.vx = 5;
      for (const w of wheels) { w.vx = 5; w.w = 5 / 1.15; }
      linkBodies(world, 'rod', star, chassis, [89.1, gy2 - 2.0], [88.0, gy2 - 2.0], [-0.9, 1.1], [-2.0, -0.45]);
      linkBodies(world, 'rod', star, chassis, [90.9, gy2 - 2.0], [92.0, gy2 - 2.0], [0.9, 1.1], [2.0, -0.45]);
      world.deliverCart = chassis;
    },
    actions: [],
  },
};

export function runShot(world, name) {
  const shot = SHOTS[name] || SHOTS.yard;
  resetWorld(world);
  shot.setup(world);
  return shot;
}
