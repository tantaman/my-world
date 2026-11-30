// The trains: a green express engine (a 4-6-0: a bogie in front, three pairs
// of driving wheels, a copper-capped chimney, brass dome and rails, lined out
// in gold), its tender stacked with firewood, and two crimson open cars with
// a roof, lamps and benches to ride on. Made in code like everything else,
// each car one vertex-coloured mesh, with its wheels and the engine's rods
// moving on their own.
//
// The lamps are lit: the headlamp (and, as dusk comes on, its beam), the
// cab's windows and firebox, the lamps under each car's roof, and a red lamp
// on the last car's tail. They are drawn with materials that need no light
// (`LAMP`, `BEAM`), told how dark it is by `dusk(night)` each frame.
//
// A car rests on two trucks (or, the engine, on its frame) at `pivot` m
// either side of its middle; each truck sits on the rail where it is, so a
// car rides round a curve with its ends over the outside of the bend and
// tips up or down a grade.
//
//   const train = new Train({ material, glow });
//   scene.add(train.object);
//   train.place(line, sFront, dt)   its front at sFront m round the line
//   train.seat(car, k, out)         where someone sits on bench k of car
//                                   `car`: out.x, y (the hips), z, yaw
//   train.stack(out)                the top of the smokestack, in the world
//   train.cocks(side, out)          a cylinder cock (side -1 or 1), where steam leaves it
//   dusk(night)                     how dark it is, 0 (day) .. 1 (night)
//
// Smoke is one pool for all the trains (Smoke): puffs that rise, swell and
// thin away, thrown up with each beat of the exhaust, and embers, flung up
// with them, that glow and fall.
//
// Each car is its own mesh, built round itself and put in the world, and the
// smoke is drawn from a spot kept near it, so a train a long way out is drawn
// as sharply as one in the middle (render/origin.js).

import * as THREE from 'three';
import { Mesher } from '../build/geometry.js';
import { SURF } from '../build/surfaces.js';
import { anchor } from '../render/origin.js';
import { PuffAtlas, puffMaterial } from './steam.js';
import { phash } from '../noise.js';
import { pointAt, ahead } from './lines.js';
import { CONSIST, GAP } from './timetable.js';
import { GAUGE } from './track.js';
import { box, beam } from '../build/faces.js';

const lin = (hex) => new THREE.Color(hex);
const COL = {
  green: lin(0x1c5c38), // Brunswick green: dark, and the clearcoat does the rest
  greenDeep: lin(0x113b24),
  smokebox: lin(0x1b1b1a),
  gold: lin(0xe0b040), // gold leaf: the lining
  brass: lin(0xd6a94a),
  copper: lin(0xc4682e),
  crimson: lin(0x8f1629), // crimson lake: the cars, the buffer beams, the driving wheels
  crimsonDeep: lin(0x560d1a),
  cream: lin(0xe8dcb4),
  roof: lin(0x55575d), // weathered roof paint
  frame: lin(0x1f1d1b),
  steel: lin(0xa6a49c),
  tire: lin(0x4a4844),
  wood: lin(0x7a5a3a),
  woodEnd: lin(0xb08a5a),
  panel: lin(0xb98a52), // the cars' inside walls
  velvet: lin(0x8c1f2e), // the benches' cushions
  bench: lin(0x8a6a48),
  floor: lin(0x5e4a36),
  glass: lin(0xffe2a0),
};
const DRIVER_R = 0.52; // m, the driving wheels' radius
const DRIVERS = [-0.85, 0.3, 1.45]; // m along the engine from its middle
const BOGIE = { z: [2.3, 3.1], r: 0.3 }; // the leading bogie's two axles
const TRUCK_R = 0.3; // m, the cars' and the tender's wheels
const CRANK = 0.24; // m from an axle to its crank pin
const MAIN_ROD = 1.65; // m from the middle driver's pin to the crosshead
const AXLE_Y = DRIVER_R; // the drivers' axles stand this high over the rail
// The benches of a car: rows along it, a seat either side of the aisle.
export const ROWS = [-2.75, -1.65, -0.55, 0.55, 1.65, 2.75];
const SEAT_X = 0.6;
const SEAT_TOP = 1.42; // m over the rail
export const SEATS = ROWS.length * 2;
const STACK = { z: 3.0, y: 3.6 }; // the top of the smokestack, on the engine
const COCKS = { z: 2.5, y: 0.7, x: 1.1 }; // where a cylinder's steam leaves it
const COACH_HALF = 4.1; // m, half a car's body
const WINDOWS = [1.55, 2.55]; // m over the rail: the sill and the top of the cars' windows

// What gives its own light, not needing any: seen the same by day and night,
// it is only dimmer by day (dusk()).
const LAMP = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
// The headlamp's beam, a few cones in one another, added to what's behind.
const BEAM = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const BEAM_LEN = 17; // m
const BEAM_WIDE = 3.4; // m across at the far end, as half

// How dark it is, 0 by day .. 1 in the dead of night: the lamps shine up as
// it falls, and the beam comes out of the dusk.
export function dusk(night) {
  const k = Math.min(1, Math.max(0, night));
  LAMP.color.setScalar(0.42 + 0.58 * k);
  BEAM.opacity = 0.07 + 0.3 * k;
  BEAM.visible = BEAM.opacity > 0.075;
}
dusk(0);

const _a = { x: 0, y: 0, z: 0, dx: 0, dz: 0, grade: 0 };
const _b = { x: 0, y: 0, z: 0, dx: 0, dz: 0, grade: 0 };
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);
const _c = new THREE.Color();

// ── Parts ────────────────────────────────────────────────────────────────────
const colorOf = (color) => (typeof color === 'function' ? color : (p, n, out) => out.copy(color));

// A cylinder `len` long along an axis ('x', 'y' or 'z'), radius r0 at its
// start end and r1 at the other. `open`: without its ends.
function cyl(m, x, y, z, r0, r1, len, axis, color, segs = 10, open = false) {
  const g = new THREE.CylinderGeometry(r1, r0, len, segs, 1, open);
  _e.set(axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? -Math.PI / 2 : 0);
  _m.compose(_v.set(x, y, z), _q.setFromEuler(_e), _s);
  m.add(g, _m, colorOf(color));
}

// A flat ring (a wheel's rim) in the plane across x, at x, facing outward.
function ring(m, x, r0, r1, color, segs = 20) {
  const g = new THREE.RingGeometry(r0, r1, segs);
  _m.compose(_v.set(x, 0, 0), _q.setFromEuler(_e.set(0, x > 0 ? Math.PI / 2 : -Math.PI / 2, 0)), _s);
  m.add(g, _m, colorOf(color));
}

// A set of gold lines round a rectangle on an upright face, `x` from the
// middle, between heights y0 and y1 and lengths z0 and z1.
function lined(m, x, y0, y1, z0, z1, color = COL.gold, t = 0.024) {
  const cy = (y0 + y1) / 2;
  const cz = (z0 + z1) / 2;
  const hy = (y1 - y0) / 2;
  const hz = (z1 - z0) / 2;
  box(m, x, y0, cz, 0.012, t / 2, hz, 0, color);
  box(m, x, y1, cz, 0.012, t / 2, hz, 0, color);
  box(m, x, cy, z0, 0.012, hy, t / 2, 0, color);
  box(m, x, cy, z1, 0.012, hy, t / 2, 0, color);
}

// A badge on a side: gold, with a ring of the livery's colour in it and a gold
// boss, facing out from x.
function roundel(m, x, y, z, r, color) {
  const out = Math.sign(x) * 0.01;
  cyl(m, x, y, z, r, r, 0.03, 'x', COL.gold, 18);
  cyl(m, x + out, y, z, r * 0.8, r * 0.8, 0.03, 'x', color, 18);
  cyl(m, x + out * 2, y, z, r * 0.52, r * 0.52, 0.03, 'x', COL.gold, 18);
  cyl(m, x + out * 3, y, z, r * 0.24, r * 0.24, 0.03, 'x', color, 14);
}

// A wheel in the x = 0 plane, centred on the origin: a steel tyre, a painted
// rim and spokes, a brass hub, and, if it's a driver, a weight on the side
// away from its crank pin (so you can see it turn).
function wheel(m, r, x, { counter = true, spokes = 10 } = {}) {
  const side = Math.sign(x) || 1;
  const surf = m.surf;
  m.surf = SURF.steel;
  cyl(m, x, 0, 0, r, r, 0.1, 'x', COL.tire, 18, true);
  for (const s of [-1, 1]) {
    ring(m, x + s * 0.05, r * 0.8, r, (p, n, out) => out.copy(Math.hypot(p.x, p.y) > r * 0.9 ? COL.tire : COL.steel), 18);
  }
  m.surf = SURF.paint;
  for (let k = 0; k < spokes; k++) {
    const a = ((k + 0.5) / spokes) * Math.PI * 2;
    beam(m, [x, Math.sin(a) * r * 0.2, Math.cos(a) * r * 0.2], [x, Math.sin(a) * r * 0.82, Math.cos(a) * r * 0.82], 0.05, 0.07, COL.crimson, [1, 0, 0]);
  }
  ring(m, x + side * 0.03, r * 0.7, r * 0.8, COL.crimson, 18);
  if (counter) box(m, x, -r * 0.55, 0, 0.045, r * 0.2, r * 0.32, 0, COL.crimsonDeep);
  m.surf = SURF.steel;
  cyl(m, x, 0, 0, r * 0.2, r * 0.2, 0.14, 'x', COL.crimsonDeep, 12);
  cyl(m, x + side * 0.07, 0, 0, r * 0.13, r * 0.13, 0.1, 'x', COL.brass, 10);
  m.surf = surf;
}

// A truck under a car: a side frame each side and two pairs of wheels. Its
// wheels turn with it, so it is a mesh of its own (and so are its wheels).
function truck(material) {
  const g = new THREE.Group();
  const m = new Mesher();
  for (const sx of [-1, 1]) box(m, sx * (GAUGE / 2 + 0.16), TRUCK_R, 0, 0.06, 0.12, 1.0, 0, COL.frame);
  box(m, 0, TRUCK_R + 0.17, 0, 0.9, 0.08, 0.22, 0, COL.frame);
  g.add(mesh(m, material));
  const wheels = [];
  for (const z of [-0.65, 0.65]) {
    const w = new Mesher();
    for (const sx of [-1, 1]) wheel(w, TRUCK_R, (sx * GAUGE) / 2, { counter: false, spokes: 8 });
    cyl(w, 0, 0, 0, 0.05, 0.05, GAUGE, 'x', COL.frame, 6);
    const wm = mesh(w, material);
    wm.position.set(0, TRUCK_R, z);
    g.add(wm);
    wheels.push({ mesh: wm, r: TRUCK_R });
  }
  return { group: g, wheels };
}

function mesh(m, material) {
  const out = new THREE.Mesh(m.build(), material);
  out.castShadow = true;
  out.receiveShadow = true;
  return out;
}

// What shines (made of faces, in a Mesher of its own), drawn with `material`.
function shining(m, material) {
  const out = new THREE.Mesh(m.build(), material);
  out.castShadow = false;
  out.receiveShadow = false;
  return out;
}

// A buffer: a steel stock and a round head.
function buffer(m, x, y, z, dir) {
  cyl(m, x, y, z, 0.06, 0.06, 0.34, 'z', COL.frame, 8);
  cyl(m, x, y, z + dir * 0.19, 0.13, 0.13, 0.05, 'z', COL.steel, 12);
}

// The headlamp's beam: three cones in one another, bright at the lamp and
// gone at the far end, along +z from (x, y, z).
function lightBeam(x, y, z) {
  const m = new Mesher();
  for (const [k, wide] of [[1, 1], [0.66, 0.6], [0.34, 0.3]]) {
    const g = new THREE.CylinderGeometry(BEAM_WIDE * wide * 0.5, 0.05, BEAM_LEN, 14, 1, true);
    _m.compose(_v.set(0, 0, BEAM_LEN / 2), _q.setFromEuler(_e.set(Math.PI / 2, 0, 0)), _s);
    m.add(g, _m, (p, n, out) => {
      // p.y runs from the far end (+) to the lamp (-)
      const near = 1 - (p.y + BEAM_LEN / 2) / BEAM_LEN;
      return out.setRGB(1, 0.86, 0.55).multiplyScalar(0.55 * k * (1 - near) ** 1.6);
    });
  }
  const out = shining(m, BEAM);
  out.position.set(x, y, z);
  out.renderOrder = 2;
  return out;
}

// ── The cars ─────────────────────────────────────────────────────────────────
// Each in its own frame: +z its front, x across, y up from the top of the
// rail. -> { group, wheels: [{ mesh, r }], trucks: [{ group, z }], pivot,
//            rods? }
function engine(material, glow) {
  const g = new THREE.Group();
  const m = new Mesher();
  const lit = new Mesher();
  m.surf = SURF.iron;
  // frame, buffer beam, buffers and the pilot (the cowcatcher)
  box(m, 0, 0.72, 0.1, 0.42, 0.17, 3.45, 0, COL.frame);
  m.surf = SURF.paint;
  box(m, 0, 0.72, 3.6, 1.0, 0.16, 0.08, 0, COL.crimson);
  box(m, 0, 0.72, 3.675, 0.98, 0.012, 0.012, 0, COL.gold);
  for (const sx of [-1, 1]) buffer(m, sx * 0.7, 0.76, 3.72, 1);
  for (let k = -3; k <= 3; k++) beam(m, [k * 0.13, 0.62, 3.66], [k * 0.3, 0.1, 4.15], 0.05, 0.05, COL.crimsonDeep);
  // running boards along each side, black with a gold edge, and the steps up
  for (const sx of [-1, 1]) {
    box(m, sx * 0.95, 1.18, 0.75, 0.2, 0.025, 2.6, 0, COL.frame);
    box(m, sx * 1.145, 1.18, 0.75, 0.012, 0.03, 2.6, 0, COL.gold);
    box(m, sx * 0.98, 0.95, -1.95, 0.14, 0.02, 0.14, 0, COL.frame);
    box(m, sx * 0.98, 0.73, -2.0, 0.14, 0.02, 0.14, 0, COL.frame);
  }
  // the boiler, lagged and banded in brass and gold, the smokebox and its door
  cyl(m, 0, 1.75, 0.4, 0.58, 0.58, 4.6, 'z', COL.green, 18);
  for (const sx of [-1, 1]) box(m, sx * 0.575, 1.75, 0.4, 0.012, 0.016, 2.25, 0, COL.gold);
  for (const z of [-1.2, 0.0, 1.4, 2.4]) {
    cyl(m, 0, 1.75, z, 0.6, 0.6, 0.07, 'z', COL.gold, 18);
    for (const dz of [-0.1, 0.1]) cyl(m, 0, 1.75, z + dz, 0.59, 0.59, 0.025, 'z', COL.gold, 18);
  }
  m.surf = SURF.iron;
  cyl(m, 0, 1.75, 3.05, 0.62, 0.62, 0.7, 'z', COL.smokebox, 18);
  cyl(m, 0, 1.75, 3.42, 0.52, 0.5, 0.06, 'z', lin(0x2b2a28), 18);
  m.surf = SURF.steel;
  cyl(m, 0, 1.75, 3.4, 0.54, 0.54, 0.04, 'z', COL.brass, 18);
  cyl(m, 0, 1.75, 3.47, 0.17, 0.17, 0.04, 'z', COL.brass, 14); // the number plate
  cyl(m, 0, 1.75, 3.5, 0.1, 0.1, 0.03, 'z', COL.crimsonDeep, 12);
  // the handrails along the boiler, on their stanchions
  for (const sx of [-1, 1]) {
    beam(m, [sx * 0.56, 2.1, -1.5], [sx * 0.56, 2.1, 2.9], 0.035, 0.035, COL.brass);
    for (const z of [-1.5, 0.0, 1.2, 2.4, 2.9]) cyl(m, sx * 0.5, 2.06, z, 0.015, 0.015, 0.16, 'y', COL.brass, 5);
  }
  // the chimney: a black pipe flaring up to a polished copper cap
  m.surf = SURF.iron;
  cyl(m, 0, 2.62, STACK.z, 0.2, 0.2, 0.6, 'y', COL.smokebox, 12);
  cyl(m, 0, 3.05, STACK.z, 0.22, 0.31, 0.3, 'y', COL.smokebox, 12);
  m.surf = SURF.steel;
  cyl(m, 0, 3.32, STACK.z, 0.31, 0.4, 0.25, 'y', COL.copper, 14);
  cyl(m, 0, 3.47, STACK.z, 0.41, 0.41, 0.06, 'y', COL.copper, 14);
  // the steam dome and the safety valves (brass), the sand dome, the whistle
  cyl(m, 0, 2.48, 1.15, 0.32, 0.28, 0.42, 'y', COL.brass, 14);
  cyl(m, 0, 2.74, 1.15, 0.28, 0.14, 0.12, 'y', COL.brass, 14);
  cyl(m, 0, 2.84, 1.15, 0.05, 0.05, 0.08, 'y', COL.brass, 8);
  cyl(m, 0, 2.5, -0.55, 0.13, 0.11, 0.34, 'y', COL.brass, 10);
  cyl(m, 0, 2.7, -0.55, 0.06, 0.04, 0.12, 'y', COL.brass, 8);
  m.surf = SURF.paint;
  cyl(m, 0, 2.42, 0.1, 0.24, 0.2, 0.3, 'y', COL.green, 12);
  cyl(m, 0, 2.42, 0.1, 0.25, 0.25, 0.03, 'y', COL.gold, 12);
  m.surf = SURF.steel;
  cyl(m, 0, 2.62, -1.5, 0.04, 0.04, 0.4, 'y', COL.brass, 6);
  cyl(m, 0, 2.86, -1.5, 0.06, 0.04, 0.06, 'y', COL.brass, 6);
  // the headlamp, a box on the smokebox with a brass rim and its glass to the front
  m.surf = SURF.iron;
  box(m, 0, 2.66, 3.25, 0.19, 0.19, 0.18, 0, COL.smokebox);
  box(m, 0, 2.89, 3.25, 0.13, 0.04, 0.1, 0, COL.smokebox);
  m.surf = SURF.steel;
  box(m, 0, 2.66, 3.43, 0.2, 0.2, 0.012, 0, COL.brass);
  box(lit, 0, 2.66, 3.445, 0.14, 0.14, 0.012, 0, COL.glass);
  // the cylinders either side at the front, green with brass heads, and the guides
  for (const sx of [-1, 1]) {
    m.surf = SURF.paint;
    cyl(m, sx * 0.98, 0.95, 2.95, 0.25, 0.25, 0.8, 'z', COL.green, 12);
    m.surf = SURF.steel;
    cyl(m, sx * 0.98, 0.95, 3.38, 0.26, 0.26, 0.05, 'z', COL.brass, 12);
    cyl(m, sx * 0.98, 0.95, 2.53, 0.26, 0.26, 0.05, 'z', COL.brass, 12);
    box(m, sx * 0.98, 0.95, 2.18, 0.05, 0.05, 0.4, 0, COL.steel); // the guides
    // the bogie's frames
    box(m, sx * 0.62, 0.6, (BOGIE.z[0] + BOGIE.z[1]) / 2, 0.03, 0.05, 0.55, 0, COL.frame);
  }
  // the firebox under the cab, and the cab: walls lined in gold, a rounded roof
  m.surf = SURF.paint;
  box(m, 0, 1.05, -2.1, 0.5, 0.4, 0.6, 0, lin(0x2a2522));
  const cabZ = [-3.45, -1.6];
  const cabMid = (cabZ[0] + cabZ[1]) / 2;
  const cabHalf = (cabZ[1] - cabZ[0]) / 2;
  for (const sx of [-1, 1]) {
    box(m, sx * 1.02, 1.62, cabMid, 0.04, 0.45, cabHalf, 0, COL.green); // below the window
    box(m, sx * 1.02, 2.92, cabMid, 0.04, 0.14, cabHalf, 0, COL.green); // over it
    box(m, sx * 1.02, 2.43, cabZ[0] + 0.12, 0.04, 0.36, 0.12, 0, COL.green);
    box(m, sx * 1.02, 2.43, cabZ[1] - 0.12, 0.04, 0.36, 0.12, 0, COL.green);
    box(m, sx * 1.05, 2.07, cabMid, 0.02, 0.025, cabHalf, 0, COL.gold);
    lined(m, sx * 1.065, 1.3, 1.95, cabZ[0] + 0.22, cabZ[1] - 0.22);
    lined(m, sx * 1.065, 2.14, 2.72, cabZ[0] + 0.28, cabZ[1] - 0.28, COL.brass, 0.03);
    roundel(m, sx * 1.06, 1.62, cabMid, 0.2, COL.greenDeep);
    // the window, lit from the firebox: brightest low down
    const x = sx * 1.058;
    const z0 = cabZ[0] + 0.3;
    const z1 = cabZ[1] - 0.3;
    const hot = lin(0xff8a2a);
    const dim = lin(0x5a2a10);
    quad(lit, [x, 2.14, z0], [x, 2.14, z1], [x, 2.72, z1], [x, 2.72, z0], [hot, hot, dim, dim]);
  }
  box(m, 0, 2.15, cabZ[1], 1.02, 0.95, 0.04, 0, COL.green);
  // the roof: stepped up to a crown, a rim of gold at its edge
  const roofHalf = cabHalf + 0.22;
  box(m, 0, 3.1, cabMid, 1.18, 0.04, roofHalf, 0, COL.roof);
  box(m, 0, 3.17, cabMid, 0.95, 0.04, roofHalf - 0.02, 0, COL.roof);
  box(m, 0, 3.23, cabMid, 0.62, 0.035, roofHalf - 0.04, 0, COL.roof);
  box(m, 0, 3.27, cabMid, 0.26, 0.03, roofHalf - 0.06, 0, COL.roof);
  box(m, 0, 3.06, cabMid, 1.18, 0.012, roofHalf + 0.012, 0, COL.gold);
  box(m, 0, 1.17, cabMid, 1.02, 0.03, cabHalf, 0, lin(0x3a2f26));
  // the firebox's glow, in the cab's open back, and its door
  quad(lit, [-0.34, 1.35, cabZ[1] - 0.045], [0.34, 1.35, cabZ[1] - 0.045], [0.34, 1.9, cabZ[1] - 0.045], [-0.34, 1.9, cabZ[1] - 0.045], [lin(0xff7a1c), lin(0xff7a1c), lin(0x80300a), lin(0x80300a)]);
  g.add(mesh(m, material));
  g.add(shining(lit, LAMP));
  // the lens of the headlamp is the shared glow, as at a station
  const lens = new Mesher();
  box(lens, 0, 2.66, 3.46, 0.1, 0.1, 0.012, 0, COL.glass);
  g.add(new THREE.Mesh(lens.build(), glow));
  g.add(lightBeam(0, 2.66, 3.5));
  // the axles and the bogie's wheels are their own meshes, to turn
  const wheels = [];
  for (const z of DRIVERS) {
    const w = new Mesher();
    for (const sx of [-1, 1]) wheel(w, DRIVER_R, (sx * GAUGE) / 2);
    cyl(w, 0, 0, 0, 0.07, 0.07, GAUGE, 'x', COL.frame, 6);
    const wm = mesh(w, material);
    wm.position.set(0, AXLE_Y, z);
    g.add(wm);
    wheels.push({ mesh: wm, r: DRIVER_R });
  }
  for (const z of BOGIE.z) {
    const w = new Mesher();
    for (const sx of [-1, 1]) wheel(w, BOGIE.r, (sx * GAUGE) / 2, { counter: false, spokes: 8 });
    cyl(w, 0, 0, 0, 0.05, 0.05, GAUGE, 'x', COL.frame, 6);
    const wm = mesh(w, material);
    wm.position.set(0, BOGIE.r, z);
    g.add(wm);
    wheels.push({ mesh: wm, r: BOGIE.r });
  }
  // the side rods, coupling the drivers' crank pins, and the main rod from
  // the crosshead to the middle pin; the right side a quarter turn ahead
  const rods = [];
  for (const sx of [-1, 1]) {
    const x = sx * (GAUGE / 2 + 0.15);
    const side = new Mesher();
    side.surf = SURF.steel;
    box(side, 0, 0, 0, 0.03, 0.05, (DRIVERS[2] - DRIVERS[0]) / 2 + 0.12, 0, COL.steel);
    box(side, sx * 0.035, 0, 0, 0.008, 0.012, (DRIVERS[2] - DRIVERS[0]) / 2 + 0.1, 0, COL.brass);
    const sm = mesh(side, material);
    sm.position.set(x, AXLE_Y, (DRIVERS[0] + DRIVERS[2]) / 2);
    g.add(sm);
    const main = new Mesher();
    main.surf = SURF.steel;
    box(main, 0, 0, 0, 0.03, 0.045, MAIN_ROD / 2, 0, COL.steel);
    const mm = mesh(main, material);
    mm.position.set(x + sx * 0.06, AXLE_Y, DRIVERS[1] + MAIN_ROD / 2);
    g.add(mm);
    rods.push({ side: sm, main: mm, phase: sx > 0 ? Math.PI / 2 : 0 });
  }
  return { group: g, wheels, trucks: [], pivot: 1.4, rods };
}

function tender(material) {
  const g = new THREE.Group();
  const m = new Mesher();
  m.surf = SURF.iron;
  box(m, 0, 0.78, 0, 0.98, 0.1, 2.2, 0, COL.frame);
  buffer(m, 0.7, 0.84, -2.32, -1);
  buffer(m, -0.7, 0.84, -2.32, -1);
  // the tank, round three sides of the wood, green and lined out in gold
  m.surf = SURF.paint;
  for (const sx of [-1, 1]) {
    box(m, sx * 0.88, 1.45, -0.2, 0.15, 0.58, 1.85, 0, COL.green);
    lined(m, sx * 1.04, 1.1, 1.8, -1.85, 1.45);
    lined(m, sx * 1.04, 1.15, 1.75, -1.8, 1.4, COL.brass, 0.016);
    roundel(m, sx * 1.05, 1.45, -0.2, 0.26, COL.crimson);
    box(m, sx * 0.88, 0.97, -0.2, 0.15, 0.1, 1.85, 0, COL.frame);
    box(m, sx * 1.04, 0.9, -0.2, 0.012, 0.012, 1.85, 0, COL.gold);
  }
  box(m, 0, 1.45, -2.0, 1.03, 0.58, 0.08, 0, COL.green);
  box(m, 0, 1.25, -0.2, 0.75, 0.38, 1.85, 0, COL.green);
  m.surf = SURF.steel;
  box(m, 0, 2.06, -0.2, 1.06, 0.04, 1.9, 0, COL.brass);
  box(m, 0, 1.4, 1.95, 0.98, 0.5, 0.06, 0, COL.green);
  // the brass rail round the wood, on stanchions
  for (const sx of [-1, 1]) {
    beam(m, [sx * 0.96, 2.4, -2.0], [sx * 0.96, 2.4, 1.6], 0.03, 0.03, COL.brass);
    for (const z of [-2.0, -0.7, 0.6, 1.6]) cyl(m, sx * 0.96, 2.23, z, 0.014, 0.014, 0.34, 'y', COL.brass, 5);
  }
  m.surf = SURF.wood;
  // stacked firewood: rows of log ends
  for (let row = 0; row < 3; row++) {
    for (let k = -2; k <= 2; k++) {
      const x = k * 0.26 + (row % 2) * 0.13;
      if (Math.abs(x) > 0.62) continue;
      const shade = 0.85 + phash(row, k, 3) * 0.3;
      cyl(m, x, 1.74 + row * 0.22, -0.2, 0.12, 0.12, 3.4, 'z', (p, n, out) => (Math.abs(n.y) > 0.7 ? out.copy(COL.woodEnd) : out.copy(COL.wood).multiplyScalar(shade)), 6);
    }
  }
  g.add(mesh(m, material));
  const trucks = [];
  const wheels = [];
  for (const z of [-1.35, 1.35]) {
    const t = truck(material);
    t.group.position.z = z;
    g.add(t.group);
    trucks.push({ group: t.group, z });
    wheels.push(...t.wheels);
  }
  return { group: g, wheels, trucks, pivot: 1.35 };
}

function coach(material, glow, { last = false } = {}) {
  const g = new THREE.Group();
  const m = new Mesher();
  const lit = new Mesher();
  const half = COACH_HALF;
  const [sill, head] = WINDOWS;
  const run = half - 0.6; // the length of a side's panels, from its middle
  m.surf = SURF.iron;
  // the underframe and floor, the buffers and the couplings
  box(m, 0, 0.8, 0, 1.05, 0.12, half, 0, COL.frame);
  box(m, 0, 0.94, 0, 1.08, 0.03, half + 0.05, 0, COL.floor);
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) buffer(m, sx * 0.7, 0.86, sz * (half + 0.03), sz);
    box(m, 0, 0.84, sz * (half + 0.1), 0.06, 0.04, 0.16, 0, COL.frame);
  }
  m.surf = SURF.paint;
  for (const sx of [-1, 1]) {
    // the skirt, the waist, the lining, the window frame and its posts
    box(m, sx * 1.07, 0.76, 0, 0.03, 0.13, run, 0, COL.crimsonDeep);
    box(m, sx * 1.07, 1.25, 0, 0.03, 0.3, run, 0, COL.crimson);
    box(m, sx * 1.07, 1.58, 0, 0.04, 0.035, run, 0, COL.crimson);
    box(m, sx * 1.095, 1.58, 0, 0.012, 0.012, run, 0, COL.gold);
    lined(m, sx * 1.092, 1.02, 1.48, -run + 0.3, run - 0.3);
    box(m, sx * 1.095, 0.9, 0, 0.012, 0.012, run, 0, COL.gold);
    box(m, sx * 1.07, head + 0.12, 0, 0.04, 0.12, run, 0, COL.crimson); // the cornice
    box(m, sx * 1.095, head + 0.01, 0, 0.012, 0.014, run, 0, COL.gold);
    box(m, sx * 1.095, head + 0.24, 0, 0.012, 0.014, run, 0, COL.gold);
    for (let z = -run; z <= run + 1e-6; z += (2 * run) / 7) {
      box(m, sx * 1.07, (sill + head) / 2, z, 0.04, (head - sill) / 2, 0.05, 0, COL.crimson);
      box(m, sx * 1.1, (sill + head) / 2, z, 0.012, (head - sill) / 2 - 0.02, 0.012, 0, COL.gold);
    }
    // the badge on the waist, and the walls inside, in wood
    roundel(m, sx * 1.095, 1.25, 0, 0.2, COL.crimsonDeep);
    m.surf = SURF.wood;
    box(m, sx * 1.035, 1.22, 0, 0.012, 0.28, run, 0, COL.panel);
    m.surf = SURF.paint;
  }
  // ends: a post each side the doorway, a lintel across, brass rails, the steps
  for (const sz of [-1, 1]) {
    const z = sz * (half - 0.05);
    for (const sx of [-1, 1]) {
      box(m, sx * 0.8, (0.95 + head + 0.24) / 2, z, 0.06, (head + 0.24 - 0.95) / 2, 0.035, 0, COL.crimson);
      box(m, sx * 0.8, 1.58, z + sz * 0.037, 0.05, 0.012, 0.004, 0, COL.gold);
      box(m, sx * 0.93, 1.25, z, 0.14, 0.3, 0.035, 0, COL.crimson);
      m.surf = SURF.iron;
      box(m, sx * 1.0, 0.7, sz * (half - 0.3), 0.12, 0.03, 0.12, 0, COL.frame); // steps
      m.surf = SURF.paint;
    }
    box(m, 0, head + 0.13, z, 0.86, 0.12, 0.035, 0, COL.crimson);
    box(m, 0, head + 0.01, z + sz * 0.037, 0.86, 0.012, 0.004, 0, COL.gold);
    m.surf = SURF.steel;
    for (const sx of [-1, 1]) beam(m, [sx * 0.62, 1.45, z + sz * 0.06], [sx * 0.62, 2.3, z + sz * 0.06], 0.03, 0.03, COL.brass);
    beam(m, [-0.62, 1.45, z + sz * 0.06], [0.62, 1.45, z + sz * 0.06], 0.03, 0.03, COL.brass);
    m.surf = SURF.paint;
  }
  // the roof: a deck stepped up to a clerestory, pale, with its ventilators and a gutter
  const deck = head + 0.3;
  box(m, 0, deck + 0.03, 0, 1.13, 0.035, half + 0.22, 0, COL.roof);
  box(m, 0, deck + 0.09, 0, 0.92, 0.035, half + 0.2, 0, COL.roof);
  box(m, 0, deck + 0.145, 0, 0.62, 0.03, half + 0.18, 0, COL.roof);
  box(m, 0, deck + 0.185, 0, 0.3, 0.025, half + 0.16, 0, COL.roof);
  for (const sx of [-1, 1]) {
    box(m, sx * 1.13, deck, 0, 0.012, 0.03, half + 0.22, 0, COL.gold);
    box(m, sx * 0.62, deck + 0.195, 0, 0.012, 0.045, half - 0.5, 0, COL.crimson); // the clerestory's side
  }
  m.surf = SURF.iron;
  for (const z of [-2.4, 0, 2.4]) cyl(m, 0, deck + 0.28, z, 0.11, 0.11, 0.16, 'y', COL.frame, 8);
  // the underside of the roof, pale and warm, and a lamp at each of the seats' rows
  m.surf = SURF.paint;
  box(m, 0, head + 0.255, 0, 1.0, 0.012, half, 0, COL.cream);
  const ceiling = lin(0x5a4426);
  quad(lit, [-0.98, head + 0.239, -half], [0.98, head + 0.239, -half], [0.98, head + 0.239, half], [-0.98, head + 0.239, half], [ceiling, ceiling, ceiling, ceiling]);
  m.surf = SURF.steel;
  for (const z of [-2.2, 0, 2.2]) {
    cyl(m, 0, head + 0.21, z, 0.07, 0.07, 0.05, 'y', COL.brass, 8);
    // a pool of lamplight on the ceiling, brightest under the lamp
    const y = head + 0.237;
    const hot = lin(0xffc470);
    const edge = lin(0x5a4426);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      quad(lit, [0, y, z], [sx * 0.55, y, z], [sx * 0.55, y, z + sz * 0.55], [0, y, z + sz * 0.55], [hot, edge, edge, edge]);
    }
    box(lit, 0, head + 0.17, z, 0.07, 0.06, 0.07, 0, lin(0xffd890));
  }
  // benches facing forward, each side of the aisle, the seats in velvet
  m.surf = SURF.wood;
  for (const z of ROWS) {
    for (const sx of [-1, 1]) {
      const x = sx * SEAT_X;
      box(m, x, SEAT_TOP - 0.03, z, 0.38, 0.03, 0.2, 0, COL.bench);
      box(m, x, SEAT_TOP, z, 0.35, 0.03, 0.18, 0, COL.velvet);
      box(m, x, SEAT_TOP + 0.26, z - 0.22, 0.38, 0.2, 0.025, 0, COL.bench);
      box(m, x, SEAT_TOP + 0.26, z - 0.2, 0.33, 0.16, 0.015, 0, COL.velvet);
      box(m, x, (SEAT_TOP + 0.95) / 2, z - 0.05, 0.36, (SEAT_TOP - 0.95) / 2, 0.03, 0, COL.frame);
    }
  }
  // a red lamp on the tail of the last car
  if (last) {
    for (const sx of [-1, 1]) box(lit, sx * 0.7, 1.35, -half - 0.1, 0.07, 0.07, 0.02, 0, lin(0xff2a18));
  }
  g.add(mesh(m, material));
  g.add(shining(lit, LAMP));
  const trucks = [];
  const wheels = [];
  for (const z of [-3.0, 3.0]) {
    const t = truck(material);
    t.group.position.z = z;
    g.add(t.group);
    trucks.push({ group: t.group, z });
    wheels.push(...t.wheels);
  }
  return { group: g, wheels, trucks, pivot: 3.0 };
}

const MAKE = { engine, tender, coach };

// ── A train ──────────────────────────────────────────────────────────────────
export class Train {
  constructor({ material, glow }) {
    this.object = new THREE.Group();
    this.cars = [];
    let back = 0; // m from the front of the train to the front of this car
    CONSIST.forEach((c, i) => {
      const car = MAKE[c.kind](material, glow, { last: i === CONSIST.length - 1 });
      car.kind = c.kind;
      car.len = c.len;
      car.back = back;
      this.object.add(car.group);
      this.cars.push(car);
      back += c.len + GAP;
    });
    this.s = null; // where its front was last placed
    this.turned = 0; // how far its wheels have rolled (m)
    this.v = 0;
  }

  // Put it on the line with its front at sFront.
  place(line, sFront) {
    const L = line.length;
    if (this.s !== null) this.turned += Math.min(ahead(this.s, sFront, L), 50);
    this.s = sFront;
    for (const car of this.cars) {
      const mid = sFront - car.back - car.len / 2;
      pointAt(line, mid + car.pivot, _a);
      pointAt(line, mid - car.pivot, _b);
      const g = car.group;
      g.position.set((_a.x + _b.x) / 2, (_a.y + _b.y) / 2, (_a.z + _b.z) / 2);
      const yaw = Math.atan2(_a.x - _b.x, _a.z - _b.z);
      const run = Math.hypot(_a.x - _b.x, _a.z - _b.z);
      g.rotation.set(-Math.atan2(_a.y - _b.y, run), yaw, 0, 'YXZ');
      // each truck turned to the rail under it
      for (const t of car.trucks) {
        pointAt(line, mid + t.z, _a);
        t.group.rotation.y = Math.atan2(Math.sin(Math.atan2(_a.dx, _a.dz) - yaw), Math.cos(Math.atan2(_a.dx, _a.dz) - yaw));
      }
      for (const w of car.wheels) w.mesh.rotation.x = this.turned / w.r;
      if (car.rods) {
        const a = this.turned / DRIVER_R;
        for (const r of car.rods) {
          const th = a + r.phase;
          const dy = CRANK * Math.cos(th);
          const dz = CRANK * Math.sin(th);
          r.side.position.y = AXLE_Y + dy;
          r.side.position.z = (DRIVERS[0] + DRIVERS[2]) / 2 + dz;
          // the main rod, from the middle pin forward to the crosshead
          const pinZ = DRIVERS[1] + dz;
          const reach = Math.sqrt(MAIN_ROD * MAIN_ROD - dy * dy);
          r.main.position.y = AXLE_Y + dy / 2;
          r.main.position.z = pinZ + reach / 2;
          r.main.rotation.x = Math.atan2(dy, reach);
        }
      }
    }
    this.object.updateMatrixWorld(true);
  }

  // Where someone sits on seat k (0..SEATS-1) of car `car` (an index into
  // the cars): the hips, and the way they face.
  seat(car, k, out) {
    const c = this.cars[car];
    const row = ROWS[Math.floor(k / 2)];
    _v.set(k % 2 ? SEAT_X : -SEAT_X, SEAT_TOP + 0.06, row).applyMatrix4(c.group.matrixWorld);
    out.x = _v.x;
    out.y = _v.y;
    out.z = _v.z;
    out.yaw = c.group.rotation.y;
    return out;
  }

  // The top of the smokestack, in the world.
  stack(out = new THREE.Vector3()) {
    return out.set(0, STACK.y, STACK.z).applyMatrix4(this.cars[0].group.matrixWorld);
  }

  // A cylinder cock, side -1 or 1, where the engine lets its steam out.
  cocks(side, out = new THREE.Vector3()) {
    return out.set(side * COCKS.x, COCKS.y, COCKS.z).applyMatrix4(this.cars[0].group.matrixWorld);
  }

  // The engine's headlamp end, and the middle of the train (for sound).
  middle(out = new THREE.Vector3()) {
    const c = this.cars[Math.floor(this.cars.length / 2)];
    return out.setFromMatrixPosition(c.group.matrixWorld);
  }

  dispose() {
    this.object.traverse((o) => o.isMesh && o.geometry.dispose());
  }
}

// A flat face of the Mesher's own, for what shines (corners in order round it).
function quad(m, a, b, c, d, color) {
  const nx = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]);
  const ny = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]);
  const nz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
  const l = Math.hypot(nx, ny, nz) || 1;
  const i = m.vertex(a[0], a[1], a[2], nx / l, ny / l, nz / l, color[0]);
  m.vertex(b[0], b[1], b[2], nx / l, ny / l, nz / l, color[1]);
  m.vertex(c[0], c[1], c[2], nx / l, ny / l, nz / l, color[2]);
  m.vertex(d[0], d[1], d[2], nx / l, ny / l, nz / l, color[3]);
  m.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

// Which car index is which kind: the cars you can ride in.
export const COACHES = CONSIST.map((c, i) => (c.kind === 'coach' ? i : -1)).filter((i) => i >= 0);

// How much room a car takes: half its width (m), and how high it stands
// over the rail, for keeping people out of it.
export const CAR_BOX = { half: 1.15, top: 3.4 };

// ── Smoke and embers ─────────────────────────────────────────────────────────
const PUFFS = 240;
const PUFF_LIFE = [2.8, 4.6]; // s
const BREEZE = [0.8, 0.45]; // m/s the smoke drifts, at an ordinary wind
const CARD = 2.6; // how many times a puff's size its card measures across: the cloud is round inside it
const EMBERS = 90;
const EMBER_LIFE = [0.7, 1.7]; // s
const EMBER_FALL = 3.5; // m/s² they come down at
const _o = new THREE.Object3D();
const _col = new THREE.Color();

export class Smoke {
  constructor(scene) {
    // cards of cauliflower cloud, lit as a mass (steam.js): baked a puff a frame
    this.atlas = new PuffAtlas();
    this.material = puffMaterial(this.atlas);
    const card = new THREE.PlaneGeometry(2, 2);
    this.sprite = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 2), 2);
    this.sprite.setUsage(THREE.DynamicDrawUsage);
    this.tint.setUsage(THREE.DynamicDrawUsage);
    card.setAttribute('iSprite', this.sprite);
    card.setAttribute('iTint', this.tint);
    this.mesh = new THREE.InstancedMesh(card, this.material, PUFFS);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    this.list = [];
    // sparks from the stack: glowing, and nothing to light them but themselves
    this.sparks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), EMBERS);
    this.sparks.frustumCulled = false;
    this.sparks.castShadow = false;
    this.sparks.receiveShadow = false;
    this.sparks.count = 0;
    this.sparks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.sparks);
    this.embers = [];
  }

  // A puff at p, going at (vx, vy, vz), `size` m across at its biggest;
  // grey: 0 white steam .. 1 dark wood smoke.
  // glow: how much the firebox lights it from under, 0..1.
  puff(p, vx, vy, vz, size, grey, glow = 0) {
    if (this.list.length >= PUFFS) this.list.shift();
    const life = PUFF_LIFE[0] + Math.random() * (PUFF_LIFE[1] - PUFF_LIFE[0]);
    const j = () => (Math.random() - 0.5) * 0.5;
    this.list.push({ x: p.x, y: p.y, z: p.z, vx: vx + j(), vy, vz: vz + j(), age: 0, life, size, grey, glow, spin: Math.random() * 6, turn: (Math.random() - 0.5) * 0.25, variant: Math.random() });
  }

  // A spark at p, thrown up at (vx, vy, vz).
  ember(p, vx, vy, vz) {
    if (this.embers.length >= EMBERS) this.embers.shift();
    const life = EMBER_LIFE[0] + Math.random() * (EMBER_LIFE[1] - EMBER_LIFE[0]);
    const j = () => (Math.random() - 0.5) * 2.2;
    this.embers.push({ x: p.x, y: p.y, z: p.z, vx: vx + j(), vy: vy + Math.random() * 1.5, vz: vz + j(), age: 0, life, size: 0.05 + Math.random() * 0.07 });
  }

  // wind: how hard it's blowing (the shared wind's strength, about 0..2);
  // eye: where the camera is, to draw the puffs back to front.
  update(dt, wind = 1, eye = null) {
    this.atlas.bake(); // a puff of cloud a frame, until there are all of them
    const out = [];
    const bx = BREEZE[0] * wind;
    const bz = BREEZE[1] * wind;
    for (const q of this.list) {
      q.age += dt;
      if (q.age > q.life) continue;
      // rising, slowing, and carried off on the breeze
      const k = Math.exp(-dt * 1.4);
      q.vx = q.vx * k + bx * (1 - k);
      q.vz = q.vz * k + bz * (1 - k);
      q.vy = q.vy * Math.exp(-dt * 0.9) + 0.35 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      out.push(q);
    }
    this.list = out;
    const n = Math.min(out.length, PUFFS);
    // near ones first (they cut out, and write depth, as leaves do)
    const drawn = out.slice(0, n);
    if (eye) {
      for (const q of drawn) q.far = (q.x - eye.x) ** 2 + (q.y - eye.y) ** 2 + (q.z - eye.z) ** 2;
      drawn.sort((a, b) => a.far - b.far);
    }
    // measured from a spot kept near them, not from the middle of the world
    // (render/origin.js), so they don't jitter a long way out
    const at = n ? anchor(this.mesh, out[0].x, out[0].z) : this.mesh.position;
    const baked = Math.max(1, this.atlas.baked);
    for (let i = 0; i < n; i++) {
      const q = drawn[i];
      const f = q.age / q.life;
      const grow = Math.min(1, f * 4);
      const size = q.size * (0.35 + 0.65 * grow) * (1 - f * f * f) * (0.75 + f * 1.4);
      _o.position.set(q.x - at.x, q.y, q.z - at.z);
      _o.rotation.set(0, 0, 0);
      _o.scale.setScalar(Math.max(0.001, (size * CARD) / 2));
      _o.updateMatrix();
      this.mesh.setMatrixAt(i, _o.matrix);
      // opaque at once, and thinning as it ages; ragged from the middle of its life
      const alpha = Math.min(1, q.age * 5) * (1 - f * f) * (0.88 - 0.1 * q.grey);
      this.sprite.setXYZW(i, Math.floor(q.variant * baked), q.spin + q.turn * q.age, alpha, f * f);
      this.tint.setXY(i, q.grey * 0.55, q.glow * Math.max(0, 1 - q.age / 0.9));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.sprite.needsUpdate = true;
    this.tint.needsUpdate = true;

    // the sparks: up, drifting, falling, and going from white-hot to dark red
    const live = [];
    for (const q of this.embers) {
      q.age += dt;
      if (q.age > q.life) continue;
      q.vx += (bx - q.vx) * Math.min(1, dt * 0.8);
      q.vz += (bz - q.vz) * Math.min(1, dt * 0.8);
      q.vy -= EMBER_FALL * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      live.push(q);
    }
    this.embers = live;
    const e = Math.min(live.length, EMBERS);
    const base = e ? anchor(this.sparks, live[0].x, live[0].z) : this.sparks.position;
    for (let i = 0; i < e; i++) {
      const q = live[i];
      const f = q.age / q.life;
      _o.position.set(q.x - base.x, q.y, q.z - base.z);
      _o.rotation.set(0, 0, 0);
      _o.scale.setScalar(Math.max(0.001, q.size * (1 - f * f)));
      _o.updateMatrix();
      this.sparks.setMatrixAt(i, _o.matrix);
      const heat = 1 - f;
      this.sparks.setColorAt(i, _col.setRGB(1.4 * heat + 0.25, 0.75 * heat * heat + 0.05, 0.25 * heat * heat * heat));
    }
    this.sparks.count = e;
    this.sparks.instanceMatrix.needsUpdate = true;
    if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true;
  }
}
