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
import { COL, lin } from './palette.js';
import { cyl, lined, roundel, wheel, truck, mesh, shining, buffer, quad, TRUCK_R } from './parts.js';
import { coach } from './coach.js';
import { LAMP, BEAM, BEAM_LEN, BEAM_WIDE, dusk } from './lamps.js';
export { dusk };
import { COACH, SEATS, seatOf } from './dims.js';

const DRIVER_R = 0.52; // m, the driving wheels' radius
const DRIVERS = [-0.85, 0.3, 1.45]; // m along the engine from its middle
const BOGIE = { z: [2.3, 3.1], r: 0.3 }; // the leading bogie's two axles
const CRANK = 0.24; // m from an axle to its crank pin
const MAIN_ROD = 1.65; // m from the middle driver's pin to the crosshead
const AXLE_Y = DRIVER_R; // the drivers' axles stand this high over the rail
export { SEATS };
const STACK = { z: 3.0, y: 3.6 }; // the top of the smokestack, on the engine
const COCKS = { z: 2.5, y: 0.7, x: 1.1 }; // where a cylinder's steam leaves it

const _a = { x: 0, y: 0, z: 0, dx: 0, dz: 0, grade: 0 };
const _b = { x: 0, y: 0, z: 0, dx: 0, dz: 0, grade: 0 };
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);
const _c = new THREE.Color();
const _seat = { x: 0, y: 0, z: 0, yaw: 0 };
const _pt = { x: 0, y: 0, z: 0 };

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

const MAKE = { engine, tender, coach: (material, glow, opts) => coach(material, LAMP, opts) };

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
    this.detailed = false; // whether the insides of its cars are drawn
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
    const p = seatOf(k, _seat);
    _v.set(p.x, p.y, p.z).applyMatrix4(c.group.matrixWorld);
    out.x = _v.x;
    out.y = _v.y;
    out.z = _v.z;
    out.yaw = c.group.rotation.y + p.yaw;
    return out;
  }

  // Where (x, y, z) in car `car`'s own frame is in the world.
  point(car, x, y, z, out = { x: 0, y: 0, z: 0 }) {
    _v.set(x, y, z).applyMatrix4(this.cars[car].group.matrixWorld);
    out.x = _v.x;
    out.y = _v.y;
    out.z = _v.z;
    return out;
  }

  // Where car `car` is, flat: out.x, z its middle, yaw the way it faces, and y
  // the rail's height `along` m from its middle.
  frame(car, along, out = { x: 0, y: 0, z: 0, yaw: 0 }) {
    const g = this.cars[car].group;
    out.x = g.position.x;
    out.z = g.position.z;
    out.yaw = g.rotation.y;
    out.y = this.point(car, 0, 0, along, _pt).y;
    return out;
  }

  // Furnish the cars: their inside (saloon.js: `inside` is what build() gave),
  // drawn where the camera is near enough to see it.
  fit(inside) {
    for (const car of this.cars) {
      if (car.kind !== 'coach' || car.inside) continue;
      const lit = new THREE.Mesh(inside.lit, LAMP);
      lit.castShadow = false;
      lit.receiveShadow = false;
      const room = new THREE.Mesh(inside.geometry, inside.material);
      room.castShadow = false;
      room.receiveShadow = true;
      car.inside = [room, lit];
      car.group.add(room, lit);
      room.visible = lit.visible = this.detailed;
    }
  }

  // Draw the insides of the cars (or not): they are only seen up close.
  detail(on) {
    if (on === this.detailed) return;
    this.detailed = on;
    for (const car of this.cars) if (car.inside) for (const o of car.inside) o.visible = on;
  }

  // Open (or shut) the doors of car `car` on one side (-1 or 1), or both (0).
  doors(car, side, open) {
    const c = this.cars[car];
    if (!c.leaves) return;
    for (const s of [-1, 1]) if (!side || side === s) c.leaves[s].visible = !open;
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

// Which car index is which kind: the cars you can ride in.
export const COACHES = CONSIST.map((c, i) => (c.kind === 'coach' ? i : -1)).filter((i) => i >= 0);

// How much room a car takes: half its width (m), and how high it stands
// over the rail, for keeping people out of it.
export const CAR_BOX = { half: COACH.half + 0.1, top: 4.2 };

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
  /** @param {number} dt @param {number} [wind] @param {{ x: number, y: number, z: number } | null} [eye] */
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
