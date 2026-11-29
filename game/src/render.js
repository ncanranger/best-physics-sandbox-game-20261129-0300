// render.js — everything the canvas draws: sky and yard backdrop, terrain,
// joints, textured bodies, particles, the goal ring and the win banner.
// DOM (toolbar, hints) lives in ui.js; this file is pixels only.

import { WORLD } from './config.js';

const WOOD = '#b5813f', WOOD_DARK = '#8a5f2b', STEEL = '#8d99a6', STEEL_DARK = '#5d6874',
  RUBBER = '#2f3338', STONE = '#9a917e', GOLD = '#f2b134';

export function makeCamera() {
  return { cx: 64, cy: 40, zoom: 1 };
}

export function draw(ctx, world, cam, view, drag) {
  const { w, h } = view;
  const scale = (h / 74) * cam.zoom; // ~74 metres of height on screen
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  drawSky(ctx, w, h, world.time);
  const sx = (x) => (x - cam.cx) * scale + w / 2 + (world.shake ? (Math.random() - 0.5) * world.shake * 9 : 0);
  const sy = (y) => (y - cam.cy) * scale + h / 2 + (world.shake ? (Math.random() - 0.5) * world.shake * 9 : 0);
  const S = (v) => v * scale;
  ctx.lineJoin = 'round';

  drawBackdrop(ctx, sx, sy, S);
  if (world.gap) {
    // the pit between the cliffs: dark soil walls so the gap reads as a gap
    ctx.fillStyle = '#6d5b40';
    ctx.fillRect(sx(world.gap.from), sy(WORLD.groundY), S(world.gap.to - world.gap.from), S(22));
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(sx(world.gap.from), sy(WORLD.groundY), S(1.2), S(22));
    ctx.fillRect(sx(world.gap.to - 1.2), sy(WORLD.groundY), S(1.2), S(22));
  }
  if (world.goalZone) drawGoal(ctx, world, sx, sy, S);
  for (const j of world.joints) drawJoint(ctx, j, sx, sy, S);
  for (const b of world.bodies) drawBody(ctx, b, sx, sy, S, world.time);
  drawParticles(ctx, world, sx, sy, S);
  if (drag?.ghost) drawGhost(ctx, drag.ghost, sx, sy, S);
  if (world.won) drawWinBanner(ctx, world, w, h);
  ctx.restore();
}

function drawSky(ctx, w, h, t) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#7ec3ee'); g.addColorStop(0.55, '#bfe3f7'); g.addColorStop(1, '#f7e8c8');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255, 244, 190, 0.9)';
  ctx.beginPath(); ctx.arc(w - 110, 74, 30, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 340 + t * 6) % (w + 260)) - 130, cy = 46 + (i % 3) * 34;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 44, 13, 0, 0, 7); ctx.ellipse(cx + 30, cy + 3, 30, 10, 0, 0, 7); ctx.ellipse(cx - 32, cy + 4, 26, 9, 0, 0, 7);
    ctx.fill();
  }
}

function drawBackdrop(ctx, sx, sy, S) {
  // distant hills
  ctx.fillStyle = '#a8c69a';
  ctx.beginPath();
  ctx.moveTo(sx(-40), sy(WORLD.groundY));
  for (let x = -40; x <= 170; x += 14) {
    ctx.lineTo(sx(x), sy(WORLD.groundY - 12 - Math.sin(x * 0.11) * 4 - (x % 28 === 0 ? 3 : 0)));
  }
  ctx.lineTo(sx(170), sy(WORLD.groundY)); ctx.closePath(); ctx.fill();
  // yard fence posts behind the ground line
  ctx.fillStyle = 'rgba(120, 92, 52, 0.5)';
  for (let x = -20; x < 150; x += 8) ctx.fillRect(sx(x), sy(WORLD.groundY - 3.4), S(0.35), S(3.4));
  ctx.fillRect(sx(-20), sy(WORLD.groundY - 3.1), S(170), S(0.3));
  ctx.fillRect(sx(-20), sy(WORLD.groundY - 1.6), S(170), S(0.3));
}

function drawGoal(ctx, world, sx, sy, S) {
  const z = world.goalZone;
  const pulse = 1 + Math.sin(world.time * 3.2) * 0.05;
  ctx.save();
  ctx.strokeStyle = '#ffb703'; ctx.lineWidth = S(0.32);
  ctx.setLineDash([S(1.1), S(0.7)]);
  ctx.beginPath(); ctx.arc(sx(z.x), sy(z.y), S(z.r * pulse), 0, 7); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255, 183, 3, 0.13)';
  ctx.beginPath(); ctx.arc(sx(z.x), sy(z.y), S(z.r * pulse), 0, 7); ctx.fill();
  // flag pole
  ctx.strokeStyle = '#5d4a2f'; ctx.lineWidth = S(0.22);
  ctx.beginPath(); ctx.moveTo(sx(z.x + z.r + 1.2), sy(z.y + 3.4)); ctx.lineTo(sx(z.x + z.r + 1.2), sy(z.y - 4.6)); ctx.stroke();
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.moveTo(sx(z.x + z.r + 1.2), sy(z.y - 4.6));
  ctx.lineTo(sx(z.x + z.r + 3.6), sy(z.y - 3.7));
  ctx.lineTo(sx(z.x + z.r + 1.2), sy(z.y - 2.8));
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function anchors(j) {
  const pt = (b, [lx, ly]) => {
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    return [b.x + lx * c - ly * s, b.y + lx * s + ly * c];
  };
  return [pt(j.a, j.anchorA), pt(j.b, j.anchorB)];
}

function drawJoint(ctx, j, sx, sy, S) {
  const [[ax, ay], [bx, by]] = anchors(j);
  if (j.type === 'point') {
    ctx.fillStyle = STEEL_DARK;
    ctx.beginPath(); ctx.arc(sx(ax), sy(ay), S(0.34), 0, 7); ctx.fill();
    ctx.fillStyle = '#d7dee6';
    ctx.beginPath(); ctx.arc(sx(ax), sy(ay), S(0.16), 0, 7); ctx.fill();
    return;
  }
  if (j.type === 'rod') {
    ctx.strokeStyle = WOOD_DARK; ctx.lineWidth = S(j.rodWidth || 0.3);
    ctx.beginPath(); ctx.moveTo(sx(ax), sy(ay)); ctx.lineTo(sx(bx), sy(by)); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = S(0.1);
    ctx.beginPath(); ctx.moveTo(sx(ax), sy(ay)); ctx.lineTo(sx(bx), sy(by)); ctx.stroke();
    return;
  }
  // spring: zigzag coil
  const dx = bx - ax, dy = by - ay;
  const d = Math.hypot(dx, dy) || 1;
  const nx = -dy / d, ny = dx / d;
  const coils = Math.max(3, Math.floor(d / 1.1));
  ctx.strokeStyle = STEEL; ctx.lineWidth = S(0.17);
  ctx.beginPath(); ctx.moveTo(sx(ax), sy(ay));
  for (let i = 1; i < coils; i++) {
    const t = i / coils, off = (i % 2 ? 1 : -1) * 0.42;
    ctx.lineTo(sx(ax + dx * t + nx * off), sy(ay + dy * t + ny * off));
  }
  ctx.lineTo(sx(bx), sy(by)); ctx.stroke();
}

function bodyPath(ctx, b, sx, sy, S) {
  ctx.beginPath();
  if (b.shape.kind === 'circle') {
    ctx.arc(sx(b.x), sy(b.y), S(b.shape.r), 0, 7);
  } else {
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    const { hw, hh } = b.shape;
    const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([lx, ly]) =>
      [sx(b.x + lx * c - ly * s), sy(b.y + lx * s + ly * c)]);
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }
}

function drawBody(ctx, b, sx, sy, S, t) {
  if (b.dead) return;
  ctx.save();
  // soft shadow on the ground for dynamic bodies near it
  if (!b.isStatic) {
    const hgt = Math.max(0, WORLD.groundY - b.y);
    const a = Math.max(0, 0.26 - hgt * 0.008);
    if (a > 0.02) {
      ctx.fillStyle = `rgba(60, 45, 20, ${a})`;
      ctx.beginPath();
      ctx.ellipse(sx(b.x), sy(WORLD.groundY + 0.4), S(b.shape.kind === 'circle' ? b.shape.r : b.shape.hw) * 1.05, S(0.5), 0, 0, 7);
      ctx.fill();
    }
  }
  bodyPath(ctx, b, sx, sy, S);
  const mat = b.material;
  let fill = WOOD;
  if (b.kind === 'terrain' || b.kind === 'ground' || b.kind === 'cliff' || b.kind === 'plinth' || b.kind === 'wall') fill = STONE;
  else if (b.kind === 'goalbase' || b.kind === 'ledge' || b.kind === 'ramp') fill = WOOD;
  else if (mat === undefined) fill = WOOD;
  else if (b.kind === 'balloon') fill = b.color || '#e4572e';
  else if (b.kind === 'star') fill = GOLD;
  else if (b.kind === 'bomb') fill = '#33383f';
  else if (b.kind === 'rocket') fill = '#d9534f';
  else if (b.kind === 'target') fill = '#c94f42';
  else if (mat.label === 'Steel') fill = STEEL;
  else if (mat.label === 'Rubber') fill = RUBBER;
  else if (mat.label === 'Stone') fill = STONE;
  else if (mat.label === 'Star crate') fill = GOLD;
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = S(0.09);
  ctx.strokeStyle = 'rgba(40, 28, 12, 0.55)';
  ctx.stroke();
  ctx.clip();
  drawTexture(ctx, b, sx, sy, S, t);
  ctx.restore();
  drawFaceDetails(ctx, b, sx, sy, S, t);
}

function drawTexture(ctx, b, sx, sy, S, t) {
  const x = sx(b.x), y = sy(b.y);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(b.angle);
  const isBox = b.shape.kind === 'box';
  const hw = isBox ? S(b.shape.hw) : S(b.shape.r), hh = isBox ? S(b.shape.hh) : S(b.shape.r);
  if (b.kind === 'crate' || (isBox && b.material.label === 'Wood' && !b.isStatic)) {
    ctx.strokeStyle = 'rgba(90, 58, 20, 0.5)'; ctx.lineWidth = S(0.1);
    ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
    ctx.beginPath();
    ctx.moveTo(-hw, -hh); ctx.lineTo(hw, hh); ctx.moveTo(hw, -hh); ctx.lineTo(-hw, hh);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120, 80, 30, 0.35)';
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(-hw, i * hh * 0.5); ctx.lineTo(hw, i * hh * 0.5 + S(0.2)); ctx.stroke(); }
  } else if (b.material.label === 'Steel' && b.kind !== 'bomb' && b.kind !== 'rocket') {
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-hw, -hh, hw * 2, hh * 0.5);
    ctx.fillStyle = STEEL_DARK;
    for (const [cx, cy] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) {
      ctx.beginPath(); ctx.arc(cx * hw, cy * hh, S(0.13), 0, 7); ctx.fill();
    }
  } else if (b.kind === 'ground' || b.kind === 'cliff') {
    ctx.fillStyle = '#7d7261'; ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
    ctx.fillStyle = '#86b06c'; ctx.fillRect(-hw, -hh, hw * 2, S(0.55));
    ctx.fillStyle = 'rgba(0,0,0,0.13)';
    for (let i = 0; i < 7; i++) ctx.fillRect(-hw + ((i * 37) % 100) / 100 * hw * 2, -hh + S(1 + (i % 3)), S(0.8), S(0.3));
  } else if (b.kind === 'wheel') {
    ctx.fillStyle = '#454b52';
    ctx.beginPath(); ctx.arc(0, 0, hw * 0.55, 0, 7); ctx.fill();
    ctx.strokeStyle = '#6b7178'; ctx.lineWidth = S(0.16);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * hw * 0.9, Math.sin(a) * hw * 0.9); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawFaceDetails(ctx, b, sx, sy, S, t) {
  const x = sx(b.x), y = sy(b.y);
  ctx.save(); ctx.translate(x, y); ctx.rotate(b.angle);
  if (b.kind === 'target') {
    // head and a worried face: it knows what is coming
    ctx.fillStyle = '#f2c094';
    ctx.beginPath(); ctx.arc(0, -S(2.15), S(0.62), 0, 7); ctx.fill();
    ctx.fillStyle = '#333';
    ctx.beginPath(); ctx.arc(-S(0.22), -S(2.25), S(0.08), 0, 7); ctx.arc(S(0.22), -S(2.25), S(0.08), 0, 7); ctx.fill();
    ctx.strokeStyle = '#333'; ctx.lineWidth = S(0.07);
    ctx.beginPath(); ctx.arc(0, -S(1.8), S(0.2), 3.4, 6); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillRect(-S(0.4), -S(0.9), S(0.8), S(0.5));
    ctx.fillStyle = '#c94f42';
    ctx.beginPath(); ctx.arc(0, -S(0.65), S(0.16), 0, 7); ctx.fill();
  } else if (b.kind === 'star') {
    ctx.fillStyle = '#fff3c4';
    star(ctx, 0, 0, S(0.72), S(0.3));
    ctx.fill();
  } else if (b.kind === 'bomb') {
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(-S(0.3), -S(0.32), S(0.24), 0, 7); ctx.fill();
    ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = S(0.14);
    ctx.beginPath(); ctx.moveTo(S(0.2), -S(0.8)); ctx.quadraticCurveTo(S(0.6), -S(1.3), S(0.95), -S(1.1)); ctx.stroke();
    if (b.lit) {
      ctx.fillStyle = (t * 14) % 1 < 0.5 ? '#ffd94d' : '#ff7847';
      ctx.beginPath(); ctx.arc(S(0.98), -S(1.12), S(0.2 + Math.random() * 0.1), 0, 7); ctx.fill();
    }
  } else if (b.kind === 'rocket') {
    ctx.fillStyle = '#f4f6f8';
    ctx.beginPath();
    ctx.moveTo(S(1.3), 0); ctx.lineTo(S(0.7), -S(0.55)); ctx.lineTo(S(0.7), S(0.55)); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7ec3ee';
    ctx.beginPath(); ctx.arc(S(0.25), 0, S(0.24), 0, 7); ctx.fill();
    ctx.fillStyle = '#8d99a6';
    ctx.fillRect(-S(1.3), -S(0.55), S(0.35), S(1.1));
    if (b.lit && b.fuel > 0) {
      const fl = S(1 + Math.random() * 0.9);
      ctx.fillStyle = '#ff9f43';
      ctx.beginPath(); ctx.moveTo(-S(1.3), -S(0.4)); ctx.lineTo(-S(1.3) - fl, 0); ctx.lineTo(-S(1.3), S(0.4)); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath(); ctx.moveTo(-S(1.3), -S(0.2)); ctx.lineTo(-S(1.3) - fl * 0.55, 0); ctx.lineTo(-S(1.3), S(0.2)); ctx.closePath(); ctx.fill();
    }
  } else if (b.kind === 'balloon') {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(-S(0.32), -S(0.38), S(0.22), S(0.34), -0.5, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.moveTo(-S(0.12), S(0.98)); ctx.lineTo(S(0.12), S(0.98)); ctx.lineTo(0, S(1.2)); ctx.closePath(); ctx.fill();
  } else if (b.kind === 'wrecking') {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(S(-0.9 + i * 0.6), S(-0.9 + (i % 2) * 1.8), S(0.16), 0, 7); ctx.fill(); }
  }
  ctx.restore();
}

function star(ctx, cx, cy, outer, inner) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
}

function drawParticles(ctx, world, sx, sy, S) {
  for (const r of world.rings) {
    ctx.strokeStyle = `rgba(255, 190, 80, ${r.life / r.max})`;
    ctx.lineWidth = S(0.4);
    ctx.beginPath(); ctx.arc(sx(r.x), sy(r.y), S(r.r), 0, 7); ctx.stroke();
  }
  for (const p of world.particles) {
    const a = Math.max(0, p.life / p.max);
    if (p.type === 'flame') {
      ctx.fillStyle = a > 0.55 ? `rgba(255, 217, 77, ${a})` : `rgba(255, 130, 60, ${a})`;
      ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), S(p.size * a + 0.08), 0, 7); ctx.fill();
    } else if (p.type === 'confetti') {
      ctx.save(); ctx.translate(sx(p.x), sy(p.y)); ctx.rotate(p.rot || 0);
      ctx.fillStyle = p.color || '#ffd94d'; ctx.globalAlpha = a;
      ctx.fillRect(-S(0.16), -S(0.1), S(0.32), S(0.2));
      ctx.restore(); ctx.globalAlpha = 1;
    } else if (p.type === 'fire') {
      ctx.fillStyle = a > 0.5 ? `rgba(255, 170, 60, ${a})` : `rgba(230, 90, 40, ${a})`;
      ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), S(p.size * (1.4 - a) + 0.1), 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = p.color ? hexA(p.color, a * 0.8) : `rgba(216, 196, 154, ${a * 0.8})`;
      ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), S(p.size), 0, 7); ctx.fill();
    }
  }
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function drawGhost(ctx, ghost, sx, sy, S) {
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = ghost.ok ? '#2e9e4f' : '#d23b3b';
  ctx.lineWidth = S(0.12);
  ctx.setLineDash([S(0.4), S(0.3)]);
  ctx.beginPath();
  if (ghost.shape.kind === 'circle') ctx.arc(sx(ghost.x), sy(ghost.y), S(ghost.shape.r), 0, 7);
  else ctx.rect(sx(ghost.x - ghost.shape.hw), sy(ghost.y - ghost.shape.hh), S(ghost.shape.hw * 2), S(ghost.shape.hh * 2));
  ctx.stroke();
  ctx.restore();
}

function drawWinBanner(ctx, world, w, h) {
  const pop = Math.min(1, (world.time - world.winTime) * 4 + 0.2);
  ctx.save();
  ctx.translate(w / 2, h * 0.3);
  ctx.scale(pop, pop);
  ctx.fillStyle = 'rgba(24, 32, 44, 0.82)';
  ctx.beginPath(); ctx.roundRect(-230, -46, 460, 92, 16); ctx.fill();
  ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#ffd94d';
  ctx.font = '700 40px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(world.winText || 'YOU WIN!', 0, -8);
  ctx.fillStyle = '#e8f2fb';
  ctx.font = '500 17px system-ui, sans-serif';
  ctx.fillText('Press R to play it again, or pick another challenge', 0, 26);
  ctx.restore();
}
