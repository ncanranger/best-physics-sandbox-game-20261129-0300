// config.js — Gravity Yard: every constant the game shares.
// World units are metres; the renderer scales metres to pixels.

export const WORLD = {
  width: 128,          // playable metres across
  groundY: 66,         // y of the ground surface (y grows downward)
  gravity: 22,         // m/s^2, a touch heavier than Earth so impacts read
  step: 1 / 120,       // fixed physics step
  maxBodies: 260,
};

export const VIEW = {
  baseScale: 10,       // pixels per metre at zoom 1
  minZoom: 0.45,
  maxZoom: 2.6,
};

// Materials: density in kg per square metre of shape, friction 0..1,
// restitution 0..1. Pairs combine by geometric mean, like real contacts.
export const MATERIALS = {
  wood:  { density: 5.2, friction: 0.55, restitution: 0.08, label: 'Wood' },
  steel: { density: 14.0, friction: 0.35, restitution: 0.18, label: 'Steel' },
  rubber:{ density: 4.0, friction: 1.2, restitution: 0.55, label: 'Rubber' },
  stone: { density: 11.0, friction: 0.7, restitution: 0.05, label: 'Stone' },
  gold:  { density: 9.0, friction: 0.45, restitution: 0.12, label: 'Star crate' },
  balloon:{ density: 0.55, friction: 0.3, restitution: 0.4, label: 'Balloon' },
};

// The spawn palette, in toolbar order. size is [w, h] in metres for boxes,
// or a radius for round parts. cost is the yard budget each part spends.
export const PARTS = [
  { kind: 'crate',   label: 'Crate',   shape: 'box',    size: [2.2, 2.2], material: 'wood',  cost: 2 },
  { kind: 'plank',   label: 'Plank',   shape: 'box',    size: [6.4, 0.9], material: 'wood',  cost: 2 },
  { kind: 'beam',    label: 'Beam',    shape: 'box',    size: [1.1, 5.2], material: 'wood',  cost: 2 },
  { kind: 'block',   label: 'Steel block', shape: 'box', size: [2.0, 2.0], material: 'steel', cost: 3 },
  { kind: 'wheel',   label: 'Wheel',   shape: 'circle', size: 1.15,       material: 'rubber', cost: 3 },
  { kind: 'ball',    label: 'Bouncer', shape: 'circle', size: 0.95,       material: 'rubber', cost: 2 },
  { kind: 'rocket',  label: 'Rocket',  shape: 'box',    size: [2.6, 1.1], material: 'steel', cost: 5 },
  { kind: 'balloon', label: 'Balloon', shape: 'circle', size: 1.05,       material: 'balloon', cost: 3 },
  { kind: 'bomb',    label: 'Bomb',    shape: 'circle', size: 0.9,        material: 'steel', cost: 4 },
  { kind: 'spring',  label: 'Spring link', shape: 'link', size: 0,        material: 'steel', cost: 2 },
  { kind: 'rod',     label: 'Rod link', shape: 'link', size: 0,          material: 'wood',  cost: 1 },
];

export const BUDGET = 120;          // yard budget in free play
export const EXPLOSION = { radius: 11, power: 520, lift: 0.35 };
export const ROCKET = { thrust: 950, burnSeconds: 2.6 };
export const BALLOON_LIFT = 30;     // upward accel a balloon gives its cargo
