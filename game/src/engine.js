// engine.js — Gravity Yard's own rigid-body engine.
// Circles and oriented boxes, SAT narrowphase, sequential-impulse solver
// with friction and restitution, point / distance / spring joints, and
// radial explosions. No library: every line here is the game's own.
//
// Bodies carry gameplay fields (kind, hp, lit, ...) set by parts.js; the
// engine only reads the physical ones and the callbacks on body.hooks.

let nextId = 1;

export function makeBody(opts) {
  const shape = opts.shape; // {kind:'box',hw,hh} | {kind:'circle',r}
  const mat = opts.material;
  let area, inertia;
  if (shape.kind === 'circle') {
    area = Math.PI * shape.r * shape.r;
    inertia = 0.5 * mat.density * area * shape.r * shape.r;
  } else {
    const w = shape.hw * 2, h = shape.hh * 2;
    area = w * h;
    inertia = (mat.density * area * (w * w + h * h)) / 12;
  }
  const mass = opts.isStatic ? Infinity : mat.density * area;
  return {
    id: nextId++,
    x: opts.x, y: opts.y, angle: opts.angle || 0,
    vx: 0, vy: 0, w: 0,
    fx: 0, fy: 0, torque: 0,
    shape, material: mat,
    isStatic: !!opts.isStatic,
    invMass: opts.isStatic ? 0 : 1 / mass,
    invI: opts.isStatic ? 0 : 1 / inertia,
    mass,
    gravityScale: opts.gravityScale ?? 1,
    drag: opts.drag ?? 0.01,
    kind: opts.kind || 'prop',
    color: opts.color || null,
    sensor: !!opts.sensor,          // sensors report touches, never collide
    noCollide: opts.noCollide || 0, // group id: same positive group never collides
    sleepy: 0,
    hooks: opts.hooks || null,      // {onHit(other, speed), onStep(dt, world)}
    dead: false,
  };
}

function boxCorners(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const { hw, hh } = b.shape;
  const pts = [];
  for (const [lx, ly] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
    pts.push([b.x + lx * c - ly * s, b.y + lx * s + ly * c]);
  }
  return pts;
}

function aabb(b) {
  if (b.shape.kind === 'circle') {
    const r = b.shape.r;
    return [b.x - r, b.y - r, b.x + r, b.y + r];
  }
  const pts = boxCorners(b);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [px, py] of pts) {
    x0 = Math.min(x0, px); y0 = Math.min(y0, py);
    x1 = Math.max(x1, px); y1 = Math.max(y1, py);
  }
  return [x0, y0, x1, y1];
}

// --- narrowphase: each returns contacts [{nx,ny,pen,px,py}] with the
// normal pointing from a to b, or null. -------------------------------

function collideCircleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const rr = a.shape.r + b.shape.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2) || 0.0001;
  const nx = dx / d, ny = dy / d;
  return [{ nx, ny, pen: rr - d, px: a.x + nx * a.shape.r, py: a.y + ny * a.shape.r }];
}

function collideCircleBox(circle, box, flip) {
  const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
  let lx = (circle.x - box.x) * c - (circle.y - box.y) * s;
  let ly = (circle.x - box.x) * s + (circle.y - box.y) * c;
  const { hw, hh } = box.shape;
  const qx = Math.max(-hw, Math.min(hw, lx));
  const qy = Math.max(-hh, Math.min(hh, ly));
  let nx, ny, pen, px, py;
  if (qx === lx && qy === ly) {
    // circle centre inside the box: push out along the shallowest face
    const dxl = hw - Math.abs(lx), dyl = hh - Math.abs(ly);
    if (dxl < dyl) { nx = Math.sign(lx) || 1; ny = 0; pen = dxl + circle.shape.r; }
    else { nx = 0; ny = Math.sign(ly) || 1; pen = dyl + circle.shape.r; }
    px = lx; py = ly;
  } else {
    const dx = lx - qx, dy = ly - qy;
    const d = Math.hypot(dx, dy);
    if (d >= circle.shape.r) return null;
    nx = dx / (d || 1); ny = dy / (d || 1);
    pen = circle.shape.r - d;
    px = qx; py = qy;
  }
  // back to world space; normal must point box -> circle, then orient a->b
  const wc = Math.cos(box.angle), ws = Math.sin(box.angle);
  let wnx = nx * wc - ny * ws, wny = nx * ws + ny * wc;
  const wpx = box.x + px * wc - py * ws, wpy = box.y + px * ws + py * wc;
  if (flip) { wnx = -wnx; wny = -wny; }
  return [{ nx: wnx, ny: wny, pen, px: wpx, py: wpy }];
}

function collideBoxBox(a, b) {
  const pa = boxCorners(a), pb = boxCorners(b);
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    axes.push([c, s], [-s, c]);
  }
  let best = null;
  for (const [ax, ay] of axes) {
    let mnA = Infinity, mxA = -Infinity, mnB = Infinity, mxB = -Infinity;
    for (const [px, py] of pa) { const v = px * ax + py * ay; mnA = Math.min(mnA, v); mxA = Math.max(mxA, v); }
    for (const [px, py] of pb) { const v = px * ax + py * ay; mnB = Math.min(mnB, v); mxB = Math.max(mxB, v); }
    const overlap = Math.min(mxA, mxB) - Math.max(mnA, mnB);
    if (overlap <= 0) return null;
    if (!best || overlap < best.pen) {
      let nx = ax, ny = ay;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx * nx + dy * ny < 0) { nx = -nx; ny = -ny; }
      best = { nx, ny, pen: overlap };
    }
  }
  // contact points: vertices of each box inside the other, else midpoint
  const inside = (p, box) => {
    const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
    const lx = (p[0] - box.x) * c - (p[1] - box.y) * s;
    const ly = (p[0] - box.x) * s + (p[1] - box.y) * c;
    return Math.abs(lx) <= box.shape.hw + 0.001 && Math.abs(ly) <= box.shape.hh + 0.001;
  };
  const pts = [];
  for (const p of pa) if (inside(p, b)) pts.push(p);
  for (const p of pb) if (inside(p, a)) pts.push(p);
  if (!pts.length) pts.push([(a.x + b.x) / 2, (a.y + b.y) / 2]);
  return pts.slice(0, 3).map(([px, py]) => ({ nx: best.nx, ny: best.ny, pen: best.pen / Math.max(1, pts.length > 2 ? 1.6 : 1), px, py }));
}

export function collide(a, b) {
  if (a.shape.kind === 'circle' && b.shape.kind === 'circle') return collideCircleCircle(a, b);
  if (a.shape.kind === 'circle') return collideCircleBox(a, b, true);
  if (b.shape.kind === 'circle') return collideCircleBox(b, a, false);
  return collideBoxBox(a, b);
}

// --- joints -------------------------------------------------------------
// point: two local anchors must coincide (axles, hinges).
// rod: anchor distance must stay at rest length.
// spring: soft force link, handled in applyForces.

export function makeJoint(type, a, b, anchorA, anchorB, rest) {
  return { type, a, b, anchorA, anchorB, rest: rest ?? 0, dead: false };
}

function localToWorld(b, [lx, ly]) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return [b.x + lx * c - ly * s, b.y + lx * s + ly * c];
}
function worldToLocal(b, [wx, wy]) {
  const dx = wx - b.x, dy = wy - b.y;
  const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
  return [dx * c - dy * s, dx * s + dy * c];
}
export const jointAnchors = { localToWorld, worldToLocal };

function relVelAt(b, px, py) {
  const rx = px - b.x, ry = py - b.y;
  return [b.vx - b.w * ry, b.vy + b.w * rx];
}

function applyImpulse(b, ix, iy, px, py) {
  b.vx += ix * b.invMass; b.vy += iy * b.invMass;
  const rx = px - b.x, ry = py - b.y;
  b.w += (rx * iy - ry * ix) * b.invI;
}

// --- the world step ------------------------------------------------------

export function stepWorld(world, dt) {
  const { bodies, joints, gravity } = world;

  // per-body hooks and forces
  for (const b of bodies) {
    if (b.isStatic || b.dead) continue;
    if (b.hooks?.onStep) b.hooks.onStep(dt, world, b);
    b.fy += gravity * b.gravityScale * (b.invMass ? 1 / b.invMass : 0); // force = g * scale * mass
    if (b.hooks?.force) {
      const [fx, fy, tq] = b.hooks.force(world, b);
      b.fx += fx; b.fy += fy; b.torque += tq || 0;
    }
  }
  // springs pull as forces
  for (const j of joints) {
    if (j.type !== 'spring' || j.a.dead || j.b.dead) continue;
    const [ax, ay] = localToWorld(j.a, j.anchorA);
    const [bx, by] = localToWorld(j.b, j.anchorB);
    const dx = bx - ax, dy = by - ay;
    const d = Math.hypot(dx, dy) || 0.0001;
    const nx = dx / d, ny = dy / d;
    const va = relVelAt(j.a, ax, ay), vb = relVelAt(j.b, bx, by);
    const rel = (vb[0] - va[0]) * nx + (vb[1] - va[1]) * ny;
    const F = 900 * (d - j.rest) + 60 * rel;
    if (!j.a.isStatic) { j.a.fx += nx * F; j.a.fy += ny * F; }
    if (!j.b.isStatic) { j.b.fx -= nx * F; j.b.fy -= ny * F; }
  }
  // integrate forces
  for (const b of bodies) {
    if (b.isStatic || b.dead) continue;
    b.vx += b.fx * b.invMass * dt;
    b.vy += b.fy * b.invMass * dt;
    b.w += b.torque * b.invI * dt;
    const damp = Math.max(0, 1 - b.drag * dt * 8);
    b.vx *= damp; b.vy *= damp; b.w *= Math.max(0, 1 - b.drag * dt * 14);
    b.fx = 0; b.fy = 0; b.torque = 0;
  }

  // broadphase + narrowphase
  const contacts = [];
  const boxes = bodies.map(aabb);
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    if (a.dead) continue;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (b.dead) continue;
      if (a.isStatic && b.isStatic) continue;
      if (a.noCollide && a.noCollide === b.noCollide) continue;
      const A = boxes[i], B = boxes[j];
      if (A[2] < B[0] || B[2] < A[0] || A[3] < B[1] || B[3] < A[1]) continue;
      const hits = collide(a, b);
      if (!hits) continue;
      if (a.sensor || b.sensor) {
        world.touches.push([a, b]);
        continue;
      }
      for (const h of hits) contacts.push({ a, b, ...h, accN: 0, accT: 0, bias: 0, massN: 0, massT: 0, mu: 0, rest: 0 });
    }
  }

  // pre-step: effective masses, restitution bias, hit callbacks
  for (const c of contacts) {
    const ra = [c.px - c.a.x, c.py - c.a.y], rb = [c.px - c.b.x, c.py - c.b.y];
    const raN = ra[0] * c.ny - ra[1] * c.nx, rbN = rb[0] * c.ny - rb[1] * c.nx;
    c.massN = 1 / (c.a.invMass + c.b.invMass + c.a.invI * raN * raN + c.b.invI * rbN * rbN);
    const tx = -c.ny, ty = c.nx;
    const raT = ra[0] * ty - ra[1] * tx, rbT = rb[0] * ty - rb[1] * tx;
    c.massT = 1 / (c.a.invMass + c.b.invMass + c.a.invI * raT * raT + c.b.invI * rbT * rbT);
    c.mu = Math.sqrt(c.a.material.friction * c.b.material.friction);
    const va = relVelAt(c.a, c.px, c.py), vb = relVelAt(c.b, c.px, c.py);
    const vn = (vb[0] - va[0]) * c.nx + (vb[1] - va[1]) * c.ny;
    const e = Math.sqrt(c.a.material.restitution * c.b.material.restitution);
    c.rest = vn < -1.2 ? -e * vn : 0;
    if (vn < -2.2) {
      const speed = -vn;
      if (c.a.hooks?.onHit) c.a.hooks.onHit(c.b, speed, world, c.a);
      if (c.b.hooks?.onHit) c.b.hooks.onHit(c.a, speed, world, c.b);
    }
  }

  // velocity iterations: contacts, then point/rod joints
  const solveContact = (c) => {
    const va = relVelAt(c.a, c.px, c.py), vb = relVelAt(c.b, c.px, c.py);
    const vn = (vb[0] - va[0]) * c.nx + (vb[1] - va[1]) * c.ny;
    let lambda = (c.rest - vn) * c.massN;
    const newAcc = Math.max(0, c.accN + lambda);
    lambda = newAcc - c.accN; c.accN = newAcc;
    applyImpulse(c.a, -c.nx * lambda, -c.ny * lambda, c.px, c.py);
    applyImpulse(c.b, c.nx * lambda, c.ny * lambda, c.px, c.py);
    // friction
    const va2 = relVelAt(c.a, c.px, c.py), vb2 = relVelAt(c.b, c.px, c.py);
    const tx = -c.ny, ty = c.nx;
    const vt = (vb2[0] - va2[0]) * tx + (vb2[1] - va2[1]) * ty;
    let lt = -vt * c.massT;
    const maxF = c.mu * c.accN;
    const newT = Math.max(-maxF, Math.min(maxF, c.accT + lt));
    lt = newT - c.accT; c.accT = newT;
    applyImpulse(c.a, -tx * lt, -ty * lt, c.px, c.py);
    applyImpulse(c.b, tx * lt, ty * lt, c.px, c.py);
  };
  // One scalar constraint row along (nx, ny) between anchor points pa on
  // body a and pb on body b, with full angular terms. A point joint is two
  // of these; a rod is one along its own axis. Crucially, nothing here
  // couples the bodies' spins: an axle must let the wheel spin freely.
  const axisImpulse = (a, b, pa, pb, nx, ny) => {
    const va = relVelAt(a, pa[0], pa[1]), vb = relVelAt(b, pb[0], pb[1]);
    const vn = (vb[0] - va[0]) * nx + (vb[1] - va[1]) * ny;
    const raN = (pa[0] - a.x) * ny - (pa[1] - a.y) * nx;
    const rbN = (pb[0] - b.x) * ny - (pb[1] - b.y) * nx;
    const k = a.invMass + b.invMass + a.invI * raN * raN + b.invI * rbN * rbN;
    if (!k) return;
    const lambda = -vn / k;
    applyImpulse(a, -nx * lambda, -ny * lambda, pa[0], pa[1]);
    applyImpulse(b, nx * lambda, ny * lambda, pb[0], pb[1]);
  };
  const solveJoint = (j) => {
    if (j.a.dead || j.b.dead) return;
    const pa = localToWorld(j.a, j.anchorA);
    const pb = localToWorld(j.b, j.anchorB);
    if (j.type === 'point') {
      const mid = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
      axisImpulse(j.a, j.b, mid, mid, 1, 0);
      axisImpulse(j.a, j.b, mid, mid, 0, 1);
    } else if (j.type === 'rod') {
      const dx = pb[0] - pa[0], dy = pb[1] - pa[1];
      const d = Math.hypot(dx, dy) || 0.0001;
      axisImpulse(j.a, j.b, pa, pb, dx / d, dy / d);
    }
  };
  for (let it = 0; it < 10; it++) {
    for (const c of contacts) solveContact(c);
    for (const j of joints) if (j.type !== 'spring') solveJoint(j);
  }

  // integrate positions
  for (const b of bodies) {
    if (b.isStatic || b.dead) continue;
    b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.w * dt;
    // settle damping: slow bodies in contact calm down fast (stable stacks)
    const sp = Math.hypot(b.vx, b.vy);
    if (sp < 0.4 && Math.abs(b.w) < 0.4) {
      b.vx *= 0.94; b.vy *= 0.94; b.w *= 0.9;
    }
  }

  // position pass: push interpenetration out, re-seat joints
  for (let it = 0; it < 3; it++) {
    for (const c of contacts) {
      const fresh = collide(c.a, c.b);
      if (!fresh) continue;
      const pen = Math.max(...fresh.map((f) => f.pen)) - 0.01;
      if (pen <= 0) continue;
      const { nx, ny } = fresh[0];
      const ima = c.a.invMass, imb = c.b.invMass, k = ima + imb;
      if (!k) continue;
      const corr = (pen * 0.7) / k;
      c.a.x -= nx * corr * ima; c.a.y -= ny * corr * ima;
      c.b.x += nx * corr * imb; c.b.y += ny * corr * imb;
    }
    for (const j of joints) {
      if (j.type === 'spring' || j.a.dead || j.b.dead) continue;
      const [ax, ay] = localToWorld(j.a, j.anchorA);
      const [bx, by] = localToWorld(j.b, j.anchorB);
      const ima = j.a.invMass, imb = j.b.invMass, k = ima + imb;
      if (!k) continue;
      if (j.type === 'point') {
        const dx = bx - ax, dy = by - ay;
        j.a.x += dx * (ima / k) * 0.8; j.a.y += dy * (ima / k) * 0.8;
        j.b.x -= dx * (imb / k) * 0.8; j.b.y -= dy * (imb / k) * 0.8;
      } else if (j.type === 'rod') {
        const dx = bx - ax, dy = by - ay;
        const d = Math.hypot(dx, dy) || 0.0001;
        const err = (d - j.rest) / d;
        j.a.x += dx * err * (ima / k) * 0.8; j.a.y += dy * err * (ima / k) * 0.8;
        j.b.x -= dx * err * (imb / k) * 0.8; j.b.y -= dy * err * (imb / k) * 0.8;
      }
    }
  }
  world.contacts = contacts;
}

// Radial blast: a true impulse (power is newton-seconds at the centre,
// so a 25 kg crate leaves at ~15 m/s) with linear falloff, plus lift.
export function explode(world, x, y, radius, power) {
  for (const b of world.bodies) {
    if (b.isStatic || b.dead) continue;
    const dx = b.x - x, dy = b.y - y;
    const d = Math.hypot(dx, dy);
    if (d > radius + 3) continue;
    const fall = Math.max(0, 1 - d / (radius + 3));
    const nx = dx / (d || 1), ny = dy / (d || 1);
    const imp = power * fall;
    b.vx += nx * imp * b.invMass;
    b.vy += (ny * imp - power * 0.35 * fall) * b.invMass;
    b.w += (Math.random() - 0.5) * 6 * fall;
    if (b.hooks?.onBlast) b.hooks.onBlast(world, b, fall);
  }
}
