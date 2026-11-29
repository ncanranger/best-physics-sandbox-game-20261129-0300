// main.js — boots Gravity Yard: canvas, world, UI, input, the fixed-step
// loop, goal checks, impact sounds, and the screenshot mode (?shot=name)
// that steps a staged scene and raises window.__shotReady when the frame
// is composed.

import { WORLD } from './config.js';
import { stepWorld } from './engine.js';
import { makeWorld, loadScene, checkGoals, updateEffects } from './world.js';
import { makeCamera, draw } from './render.js';
import { makeInput, applyDrag } from './input.js';
import { buildUI } from './ui.js';
import { playSound, wakeAudio } from './audio.js';
import { runShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const view = { w: 1280, h: 800 };

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  view.w = window.innerWidth; view.h = window.innerHeight;
  canvas.width = Math.round(view.w * dpr);
  canvas.height = Math.round(view.h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const world = makeWorld(seed);
world.sound = (name, opt) => playSound(name, opt);

const cam = makeCamera();
let paused = false;
const GRAVITIES = [
  ['Earth', WORLD.gravity], ['Moon', 6], ['Zero-G', 0], ['Heavy', 38], ['Reverse', -14],
];
let gravityIdx = 0;

// remember which bodies belong to the scene so Clear only takes the player's
function loadAndTag(mode) {
  loadScene(world, mode);
  world.sceneIds = world.bodies.map((b) => b.id);
}

const ui = buildUI(document.getElementById('ui'), {
  onMode(mode) {
    loadAndTag(mode);
    ui.setMode(mode);
    ui.setBudget(world.spent);
    ui.setHint(world.message);
    playSound('click');
  },
  onTool(tool, kind) {
    input.tool = tool;
    input.partKind = kind;
    if (tool === 'rod' || tool === 'spring') input.partKind = kind;
  },
  onPause() { paused = !paused; ui.setPaused(paused); },
  onGravity() {
    gravityIdx = (gravityIdx + 1) % GRAVITIES.length;
    world.gravity = GRAVITIES[gravityIdx][1];
    ui.setGravity(GRAVITIES[gravityIdx][0]);
    ui.toast(`Gravity: ${GRAVITIES[gravityIdx][0]}`);
  },
  onBoom() {
    let n = 0;
    for (const b of world.bodies) {
      if (b.kind === 'bomb' && !b.dead) { b.lit = true; b.fuse = 0.06 + n * 0.13; n++; }
    }
    if (!n) ui.toast('No bombs in the yard. Spawn one from the palette!');
  },
  onClear() {
    const keep = new Set(world.sceneIds || []);
    let refund = 0;
    for (const b of world.bodies) {
      if (!b.isStatic && !keep.has(b.id)) { b.dead = true; refund += b.cost || 0; }
    }
    world.joints = world.joints.filter((j) => !j.a.dead && !j.b.dead);
    world.spent = Math.max(0, world.spent - refund);
    ui.setBudget(world.spent);
    playSound('click');
  },
  onReset() {
    loadAndTag(world.mode);
    ui.setBudget(world.spent);
    ui.setHint(world.message);
  },
});

const input = makeInput(canvas, world, cam, view, ui);
input.tool = 'move';

const shotName = params.get('shot');
if (shotName) {
  const shot = runShot(world, shotName);
  world.sceneIds = world.bodies.map((b) => b.id);
  ui.setMode(world.mode);
  ui.setHint(world.message);
  let step = 0;
  const byStep = new Map(shot.actions);
  const timer = setInterval(() => {
    for (let k = 0; k < 6 && step < shot.steps; k++) {
      if (byStep.has(step)) byStep.get(step)(world);
      stepWorld(world, WORLD.step);
      updateEffects(world, WORLD.step);
      checkGoals(world);
      step++;
    }
    draw(ctx, world, cam, view, {});
    if (step >= shot.steps) {
      clearInterval(timer);
      window.__shotReady = true;
    }
  }, 16);
} else {
  loadAndTag('free');
  ui.setHint(world.message);
  let acc = 0, last = performance.now(), lastSpent = -1;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.06, (now - last) / 1000);
    last = now;
    if (!paused) {
      acc += dt;
      while (acc >= WORLD.step) {
        applyDrag(world, input, WORLD.step);
        stepWorld(world, WORLD.step);
        // impact thuds from the loudest fresh contact
        for (const c of world.contacts) {
          const vn = Math.abs((c.b.vx - c.a.vx) * c.nx + (c.b.vy - c.a.vy) * c.ny);
          if (vn > 5) playSound('thud', { speed: vn });
        }
        updateEffects(world, WORLD.step);
        acc -= WORLD.step;
      }
      checkGoals(world);
      world.bodies = world.bodies.filter((b) => !b.dead);
      if (world.spent !== lastSpent) { lastSpent = world.spent; ui.setBudget(world.spent); }
    }
    draw(ctx, world, cam, view, { ghost: input.ghost });
  }
  requestAnimationFrame(frame);
  canvas.addEventListener('pointerdown', wakeAudio, { once: true });
}
