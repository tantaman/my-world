// Walking about a car while it goes: the parts of it that are only geometry,
// so they can be tried alone (the railway's index.js holds the game).
//
// A car you're on your feet in is a deck (player.deck, player/player.js): you
// walk about it where it was when you got up, or last stood at a platform (its
// `still` frame, where its floor, walls and chairs are solid, solids.js), and
// are put where that is on it now (`at`). A frame is { x, z, yaw, y }: where
// the middle of the car is, which way it faces, and how high its rail is.
//
//   toWorldFrame(f, lx, lz, out)     where (lx across, lz along) in a car at f is, flat
//   inFrame(f, x, z, out)            ...and where (x, z) in the world is in it
//   carSolids(f, doorsOpen, side)    what is solid of a car at f (solids.js's capsules)
//   exitFrame(f, o, d)               how far from o along d until it leaves the car's room (flat)
//   exitCar(matrix, o, d)            ...the same for a car as it is, tipped and all
//   standBody / readStand            where you are on your feet in a car, said to the others and heard
//   nearestSeat(lx, lz, taken)       the seat closest to where you stand, in a car's frame

import * as THREE from 'three';
import { COACH, SEATS, seatOf, solidsOf, doorSolids, stepSolids, SALOON, DOOR } from './dims.js';

// The room a camera may be in: inside the walls, under the roof (m).
const ROOM = { x: COACH.inner - 0.1, y0: COACH.floor + 0.08, y1: 3.0, z: COACH.body - 0.1 };

// How high a step you may climb onto, on what you stand on in a car (m): the
// floor from the step, and the step from the platform.
const STEP = 0.36;

export function toWorldFrame(f, lx, lz, out) {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  out.x = f.x + lx * c + lz * s;
  out.z = f.z - lx * s + lz * c;
  return out;
}

// Where (x, z) in the world is in a car at f: out.x across, out.z along.
export function inFrame(f, x, z, out) {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  out.x = (x - f.x) * c - (z - f.z) * s;
  out.z = (x - f.x) * s + (z - f.z) * c;
  return out;
}

const LOCAL = solidsOf();
const DOORS = doorSolids();
const STEPS = stepSolids();
const _p = { x: 0, z: 0 };
const _q = { x: 0, z: 0 };

// The bulkheads between a saloon and its vestibules, with the way through each.
function bulkheads() {
  const list = [];
  for (const e of [-1, 1]) {
    list.push([-COACH.inner, e * SALOON, -0.46, e * SALOON, 0.1, COACH.floor, COACH.ceiling]);
    list.push([0.46, e * SALOON, COACH.inner, e * SALOON, 0.1, COACH.floor, COACH.ceiling]);
  }
  return list;
}
const BULKHEADS = bulkheads();

// What is solid of a car at frame f, as the capsules solids.js holds:
// { ax, az, bx, bz, r, bottom, topA, topB, step? } in the world. Its doors
// are shut but for those on `side` (-1 or 1; 0 none), which stand open with a
// step down from each.
export function carSolids(f, side = 0) {
  const out = [];
  const add = (l, step) => {
    toWorldFrame(f, l[0], l[1], _p);
    toWorldFrame(f, l[2], l[3], _q);
    const o = { ax: _p.x, az: _p.z, bx: _q.x, bz: _q.z, r: l[4], bottom: f.y + l[5], topA: f.y + l[6], topB: f.y + l[6] };
    if (step) o.step = step;
    out.push(o);
  };
  for (const l of LOCAL) add(l, l[5] < COACH.floor - 0.1 ? STEP : 0);
  for (const l of BULKHEADS) add(l, 0);
  for (const l of DOORS) if (!side || Math.sign(l[0]) !== side) add(l, 0);
  if (side) for (const l of STEPS) if (Math.sign(l[0]) === side) add(l, STEP);
  return out;
}

// How far along d (a unit vector, local) from o (local) until a ray leaves the
// room: Infinity if it isn't in it.
function exitLocal(ox, oy, oz, dx, dy, dz) {
  if (Math.abs(ox) > ROOM.x || Math.abs(oz) > ROOM.z || oy < ROOM.y0 || oy > ROOM.y1) return Infinity;
  let t = Infinity;
  const axis = (o, d, lo, hi) => {
    if (d > 1e-9) t = Math.min(t, (hi - o) / d);
    else if (d < -1e-9) t = Math.min(t, (lo - o) / d);
  };
  axis(ox, dx, -ROOM.x, ROOM.x);
  axis(oy, dy, ROOM.y0, ROOM.y1);
  axis(oz, dz, -ROOM.z, ROOM.z);
  return t;
}

// ...for a car at a flat frame f (a camera while you're on your feet: you and
// it are in the car's still frame).
export function exitFrame(f, o, d) {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  const ox = o.x - f.x;
  const oz = o.z - f.z;
  const lx = ox * c - oz * s;
  const lz = ox * s + oz * c;
  const dx = d.x * c - d.z * s;
  const dz = d.x * s + d.z * c;
  return exitLocal(lx, o.y - f.y, lz, dx, d.y, dz);
}

const _i = new THREE.Matrix4();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
// ...for a car as it is, in the world (a camera while you sit).
export function exitCar(matrixWorld, o, d) {
  _i.copy(matrixWorld).invert();
  _o.set(o.x, o.y, o.z).applyMatrix4(_i);
  _d.set(d.x, d.y, d.z).transformDirection(_i);
  return exitLocal(_o.x, _o.y, _o.z, _d.x, _d.y, _d.z);
}

// The seat nearest where you stand (lx across, lz along, in the car's frame),
// that isn't `taken(k)`, and how far it is.
/** @param {number} lx @param {number} lz @param {(k: number) => boolean} [taken] */
export function nearestSeat(lx, lz, taken = () => false) {
  let best = -1;
  let bd = Infinity;
  for (let k = 0; k < SEATS; k++) {
    const s = seatOf(k, _p);
    const d = Math.hypot(s.x - lx, s.z - lz) + (taken(k) ? 50 : 0);
    if (d < bd) [bd, best] = [d, k];
  }
  return { seat: best, d: bd };
}

// Where to stand beside seat k, in the aisle: across, along.
export function aisleBeside(k, out) {
  const s = seatOf(k, _p);
  out.x = Math.sign(s.x) * 0.1;
  out.z = s.z;
  return out;
}

// What you say to the others about where you are in your car, on your feet:
// across, along and which way you face, relative to the car, to a centimetre.
const cm = (v) => Math.round(v * 100) / 100;
export function standBody(x, z, yaw) {
  return { x: cm(x), z: cm(z), yaw: cm(yaw) };
}
// ...and what's heard of it, if it is what a hiker could say: somewhere in the car.
export function readStand(b) {
  if (!b || typeof b !== 'object') return null;
  const { x, z, yaw } = b;
  if (![x, z, yaw].every(Number.isFinite)) return null;
  if (Math.abs(x) > COACH.half || Math.abs(z) > COACH.body + 0.5) return null;
  return { x, z, yaw };
}

export { DOOR };
