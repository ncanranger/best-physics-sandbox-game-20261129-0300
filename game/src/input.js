// input.js — pointer and keyboard control: the tools (move, spawn, link,
// erase, ignite, shove), camera pan/zoom, and the drag state the renderer
// and the main loop share.

import { WORLD, PARTS } from './config.js';
import { jointAnchors } from './engine.js';
import { spawnPart, linkBodies } from './parts.js';
import { wakeAudio, playSound } from './audio.js';

export function makeInput(canvas, world, cam, view, ui) {
  const state = {
    tool: 'move',          // move | spawn | rod | spring | erase | ignite | shove
    partKind: 'crate',
    pointer: { x: 0, y: 0, down: false },
    drag: null,            // {body, local:[x,y], tx, ty}
    linkFirst: null,       // {body, point:[x,y]} while linking
    ghost: null,
    panning: null,
    spaceDown: false,
  };

  const toWorld = (ev) => {
    const rect = canvas.getBoundingClientRect();
    const px = (ev.clientX - rect.left) * (view.w / rect.width);
    const py = (ev.clientY - rect.top) * (view.h / rect.height);
    const scale = (view.h / 74) * cam.zoom;
    return [cam.cx + (px - view.w / 2) / scale, cam.cy + (py - view.h / 2) / scale];
  };

  const bodyAt = (x, y) => {
    for (let i = world.bodies.length - 1; i >= 0; i--) {
      const b = world.bodies[i];
      if (b.dead) continue;
      const dx = x - b.x, dy = y - b.y;
      if (b.shape.kind === 'circle') { if (Math.hypot(dx, dy) <= b.shape.r) return b; }
      else {
        const [lx, ly] = jointAnchors.worldToLocal(b, [x, y]);
        if (Math.abs(lx) <= b.shape.hw && Math.abs(ly) <= b.shape.hh) return b;
      }
    }
    return null;
  };

  const partDef = () => PARTS.find((p) => p.kind === state.partKind);

  function refreshGhost() {
    if (state.tool !== 'spawn' || state.pointer.down) { state.ghost = null; return; }
    const def = partDef();
    if (!def || def.shape === 'link') { state.ghost = null; return; }
    const [x, y] = [state.pointer.x, state.pointer.y];
    const shape = def.shape === 'circle' ? { kind: 'circle', r: def.size } : { kind: 'box', hw: def.size[0] / 2, hh: def.size[1] / 2 };
    state.ghost = { x, y, shape, ok: world.spent + def.cost <= ui.budget() };
  }

  canvas.addEventListener('pointerdown', (ev) => {
    wakeAudio();
    canvas.setPointerCapture(ev.pointerId);
    const [x, y] = toWorld(ev);
    state.pointer = { x, y, down: true };
    if (ev.button === 1 || ev.button === 2 || state.spaceDown) {
      state.panning = { x, y, cx: cam.cx, cy: cam.cy };
      return;
    }
    const hit = bodyAt(x, y);
    if (state.tool === 'move' && hit && !hit.isStatic) {
      state.drag = { body: hit, local: jointAnchors.worldToLocal(hit, [x, y]), tx: x, ty: y };
      hit.w *= 0.3;
    } else if (state.tool === 'spawn') {
      const def = partDef();
      if (def && def.shape !== 'link') {
        if (world.spent + def.cost > ui.budget()) { ui.toast('Out of budget — erase something or reset'); return; }
        if (world.bodies.filter((b) => !b.dead).length > WORLD.maxBodies) { ui.toast('The yard is full'); return; }
        const b = spawnPart(world, def, x, y, 0, world.rng);
        world.spent += def.cost;
        playSound('click');
        state.drag = { body: b, local: [0, 0], tx: x, ty: y };
      }
    } else if (state.tool === 'rod' || state.tool === 'spring') {
      if (hit) {
        if (!state.linkFirst) {
          state.linkFirst = { body: hit, point: [x, y] };
          ui.toast(state.tool === 'rod' ? 'Now click the second part to rod them together' : 'Now click the second part for the spring');
        } else if (hit !== state.linkFirst.body) {
          const a = state.linkFirst;
          linkBodies(world, state.tool, a.body, hit, a.point, [x, y],
            jointAnchors.worldToLocal(a.body, a.point), jointAnchors.worldToLocal(hit, [x, y]));
          world.spent += state.tool === 'rod' ? 1 : 2;
          playSound('click');
          state.linkFirst = null;
        }
      }
    } else if (state.tool === 'erase') {
      if (hit && !hit.isStatic) {
        hit.dead = true;
        world.joints = world.joints.filter((j) => j.a !== hit && j.b !== hit);
        playSound('pop');
      } else if (hit?.isStatic) {
        ui.toast('Terrain stays. Erase the parts you built.');
      }
    } else if (state.tool === 'ignite') {
      if (hit?.kind === 'rocket') { hit.lit = true; playSound('click'); ui.toast('Rocket lit!'); }
      else if (hit?.kind === 'bomb' && !hit.lit) { hit.lit = true; hit.fuse = 0.8; ui.toast('Bomb fuse lit…'); }
      else if (hit?.kind === 'balloon') { hit.dead = true; world.spawnFx('pop', hit.x, hit.y, 0, 0); playSound('pop'); }
      else ui.toast('Ignite works on rockets and bombs. Click one!');
    } else if (state.tool === 'shove') {
      if (hit && !hit.isStatic) {
        hit.vx += 14; hit.vy -= 7; hit.w += 2.5;
        world.shake = Math.min(1, world.shake + 0.25);
        playSound('thud', { speed: 8 });
      }
    }
    refreshGhost();
  });

  canvas.addEventListener('pointermove', (ev) => {
    const [x, y] = toWorld(ev);
    state.pointer.x = x; state.pointer.y = y;
    if (state.panning) {
      cam.cx = state.panning.cx - (x - state.panning.x);
      cam.cy = state.panning.cy - (y - state.panning.y);
    }
    if (state.drag) { state.drag.tx = x; state.drag.ty = y; }
    refreshGhost();
  });

  const endPointer = () => {
    state.pointer.down = false;
    state.drag = null;
    state.panning = null;
    refreshGhost();
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const f = ev.deltaY < 0 ? 1.12 : 0.89;
    cam.zoom = Math.max(0.45, Math.min(2.6, cam.zoom * f));
  }, { passive: false });

  window.addEventListener('keydown', (ev) => {
    if ((ev.key === 'q' || ev.key === 'Q' || ev.key === 'e' || ev.key === 'E') && state.drag) {
      // precise placement: rotate the part in hand in 15-degree steps
      const dir = ev.key.toLowerCase() === 'q' ? -1 : 1;
      state.drag.body.angle += dir * Math.PI / 12;
      state.drag.body.w = 0;
      ev.preventDefault();
      return;
    }
    if (ev.code === 'Space') { state.spaceDown = true; if (ev.target === document.body) { ev.preventDefault(); ui.togglePause(); } }
    else if (ev.key === 'g' || ev.key === 'G') ui.cycleGravity();
    else if (ev.key === 'b' || ev.key === 'B') ui.detonateAll();
    else if (ev.key === 'r' || ev.key === 'R') ui.reset();
    else if (ev.key === 'c' || ev.key === 'C') ui.clearDynamic();
    else if (/^[1-9]$/.test(ev.key)) {
      const def = PARTS[Number(ev.key) - 1];
      if (def) ui.selectPart(def.kind);
    }
  });
  window.addEventListener('keyup', (ev) => { if (ev.code === 'Space') state.spaceDown = false; });

  return state;
}

// Runs every physics step while the player drags a body: a stiff,
// speed-capped pull toward the pointer so heavy builds can be placed
// precisely but never teleported through walls.
export function applyDrag(world, state, dt) {
  const d = state.drag;
  if (!d || d.body.dead) { state.drag = null; return; }
  const [px, py] = jointAnchors.localToWorld(d.body, d.local);
  const k = 14;
  d.body.vx += ((d.tx - px) * k - d.body.vx * 0.86) * Math.min(1, dt * 22);
  d.body.vy += ((d.ty - py) * k - d.body.vy * 0.86) * Math.min(1, dt * 22);
  d.body.w *= 0.9;
}
