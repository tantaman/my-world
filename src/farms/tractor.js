// A tractor, and the hay wagon it pulls, made in code like the cars.
//
// The tractor has big lugged wheels behind and small ones in front that
// steer, a hood over the engine with a grille and a tall exhaust, a seat
// and a steering wheel under a canopy on four posts, a drawbar at the back,
// and lamps. It's built round the point on the ground under the middle of
// its wheelbase, where it is put (place), and it pitches and rolls about it:
// +z is forward, +x its left, +y up (as cars/models.js).
//
// The wagon is a flat bed on four wheels with low board sides, a tongue to
// hitch to the tractor, and bales along its sides to sit on, and a load of
// them down the middle.
//
//   TRACTOR       what it is, as a car's kind is (cars/kinds.js): its size and
//                 how it drives: handed to cars/drive.js's Car
//   new TractorModel(paint, materials)    materials: { body, glow, tyre }
//     object, place(car), lit(on), seat(out), door(out, side)
//   new WagonModel(materials)
//     object, place({ x, y, z, yaw, pitch, roll, spin })
//     seats      where each of the places to sit is, in the wagon's frame
//     seatAt(k, out)    where seat k is, in the world

import * as THREE from 'three';
import { Shapes } from './shapes.js';

const col = (hex) => new THREE.Color(hex);
const C = {
  tyre: col(0x1c1c1d),
  rim: col(0xd9b32c),
  hub: col(0x8c9094),
  grille: col(0x2b2c2e),
  chrome: col(0xc4c8cb),
  seat: col(0x2c2a28),
  engine: col(0x3b3d40),
  lamp: col(0xf6f0d6),
  tail: col(0xb3241c),
  wood: col(0x9a7a50),
  woodDark: col(0x6b5236),
  hay: col(0xd8b858),
  hayDark: col(0xb89438),
  iron: col(0x4a4d50),
};

// The paints it comes in: red, green and blue, the old way.
export const PAINTS = [0xb02a1f, 0x2f6a35, 0x2d5f9a, 0xd4721a];

// What it is, as cars/kinds.js's entries are, and how it drives.
export const TRACTOR = {
  name: 'Tractor',
  blurb: 'a farm tractor: slow, loud, and happy anywhere',
  body: 'tractor',
  len: 3.9,
  wide: 2.3,
  tall: 2.75,
  base: 2.1,
  track: 1.9,
  wheel: 0.78,
  clear: 0.5,
  seat: { across: 0, up: 1.35, along: -0.85 },
  top: 10.5,
  accel: 2.6,
  brake: 6,
  reverse: 3.5,
  steer: 0.75,
  grip: 6.5,
  rough: 0.9,
  climb: 0.85,
  wade: 0.9,
  paints: PAINTS,
  sound: { idle: 700, red: 2300, gears: 4, cyl: 4 },
};

const wheels = new Map();
// A wheel's geometry, lugs and rim: radius r, width w, lugs around it.
function wheelGeometry(r, w, lugs) {
  const key = `${r}:${w}:${lugs}`;
  let g = wheels.get(key);
  if (g) return g;
  const s = new Shapes();
  s.rod('x', 0, 0, 0, r * 0.93, w, C.tyre, 18);
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * Math.PI * 2;
    const y = Math.sin(a) * r * 0.96;
    const z = Math.cos(a) * r * 0.96;
    s.beam([-w * 0.48, y, z], [w * 0.48, y, z], r * 0.1, C.tyre);
  }
  // the rim, a little proud of the tyre's sides, and the hub
  s.rod('x', 0, 0, 0, r * 0.55, w * 1.04, C.rim, 14);
  s.rod('x', 0, 0, 0, r * 0.2, w * 1.14, C.hub, 8);
  g = s.build();
  wheels.set(key, g);
  return g;
}

export class TractorModel {
  constructor(paint, materials) {
    this.k = TRACTOR;
    const K = TRACTOR;
    const body = col(paint);
    const s = new Shapes();
    const glow = new Shapes();
    // the engine and the hood over it
    s.box(-0.34, 0.5, -0.3, 0.34, 0.9, 1.85, C.engine);
    s.box(-0.37, 0.88, 0.05, 0.37, 1.52, 1.82, body);
    s.box(-0.3, 1.52, 0.2, 0.3, 1.58, 1.7, body);
    // the grille, with its slots
    s.box(-0.32, 0.9, 1.82, 0.32, 1.46, 1.9, C.grille);
    for (let i = 0; i < 5; i++) s.box(-0.26, 0.98 + i * 0.09, 1.9, 0.26, 1.02 + i * 0.09, 1.93, C.chrome);
    // the exhaust, standing up beside the hood
    s.drum(0.22, 1.55, 1.25, 0.05, 0.05, 0.85, C.iron, { sides: 6 });
    s.blob(0.22, 2.44, 1.25, 0.075, 0.03, 0.075, C.iron, { detail: 0, smooth: false, dapple: 0 });
    // the back: the transmission, between the wheels
    s.box(-0.5, 0.55, -1.75, 0.5, 1.28, 0.05, body);
    s.box(-0.62, 0.6, -1.75, -0.48, 1.0, -0.45, C.engine);
    s.box(0.48, 0.6, -1.75, 0.62, 1.0, -0.45, C.engine);
    // fenders over the rear wheels, with a lip
    for (const x of [-1, 1]) {
      s.box(x * 0.68 - 0.34, 1.64, -2.05, x * 0.68 + 0.34 + x * 0.55, 1.72, -0.1, body);
      s.box(x * 1.2 - 0.04, 1.4, -2.05, x * 1.2 + 0.04, 1.72, -0.1, body);
    }
    // the seat and its back, the steering wheel on its column
    s.box(-0.26, 1.28, -1.25, 0.26, 1.38, -0.7, C.seat);
    s.box(-0.26, 1.38, -1.3, 0.26, 1.9, -1.2, C.seat);
    s.beam([0, 1.3, 0.05], [0, 1.78, -0.28], 0.05, C.iron);
    s.drum(0, 1.76, -0.28, 0.21, 0.21, 0.035, C.seat, { sides: 14 });
    s.box(-0.015, 1.62, 0.08, 0.015, 1.72, 0.12, C.iron);
    // the canopy: four posts, a roof
    for (const [x, z] of [[-0.62, -1.55], [0.62, -1.55], [-0.62, -0.35], [0.62, -0.35]]) s.box(x - 0.035, 1.45, z - 0.035, x + 0.035, 2.72, z + 0.035, C.iron);
    s.box(-0.8, 2.72, -1.75, 0.8, 2.78, -0.15, body);
    // the drawbar
    s.box(-0.1, 0.55, -2.15, 0.1, 0.65, -1.7, C.iron);
    s.drum(0, 0.65, -2.1, 0.03, 0.03, 0.2, C.iron, { sides: 6 });
    // the lamps: front, in the grille's corners; and a tail lamp each side
    for (const x of [-1, 1]) {
      glow.box(x * 0.43 - 0.07, 1.2, 1.74, x * 0.43 + 0.07, 1.36, 1.84, C.lamp);
      glow.box(x * 0.62 - 0.05, 1.05, -2.0, x * 0.62 + 0.05, 1.16, -1.95, C.tail);
    }
    this.object = new THREE.Group();
    this.object.rotation.order = 'YXZ';
    const mesh = new THREE.Mesh(s.build(), materials.body);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.object.add(mesh);
    this.lamps = new THREE.Mesh(glow.build(), materials.glow);
    this.object.add(this.lamps);
    this.glowMat = materials.glow;
    // the wheels: big at the back, small at the front, which steer
    this.wheels = [];
    const tyre = materials.tyre;
    for (const [along, side] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const front = along > 0;
      const r = front ? 0.45 : K.wheel;
      const w = front ? 0.24 : 0.52;
      const pivot = new THREE.Group();
      pivot.position.set(side * (front ? 0.66 : 0.98), r, (along * K.base) / 2);
      const spin = new THREE.Group();
      const m = new THREE.Mesh(wheelGeometry(r, w, front ? 14 : 18), tyre);
      m.castShadow = true;
      spin.add(m);
      pivot.add(spin);
      this.object.add(pivot);
      this.wheels.push({ pivot, spin, front, r });
    }
    this.on = false;
  }

  // where it is and how it sits: { x, y, z, yaw, pitch, roll, steer, spin }, as a Car has them
  place(car) {
    const o = this.object;
    o.position.set(car.x, car.y, car.z);
    o.rotation.set(-car.pitch, car.yaw, car.roll);
    for (const w of this.wheels) {
      // (the wheels turn as far as they roll: the small ones faster)
      w.spin.rotation.x = (car.spin * TRACTOR.wheel) / w.r;
      w.pivot.rotation.y = w.front ? -car.steer : 0;
    }
    o.updateMatrixWorld(true);
  }

  lit(on) {
    this.on = on;
    this.lamps.visible = true;
  }

  // Where the driver's hips are, in the world.
  seat(out) {
    const s = this.k.seat;
    const v = new THREE.Vector3(s.across, s.up, s.along);
    this.object.localToWorld(v);
    out.x = v.x;
    out.y = v.y;
    out.z = v.z;
    out.yaw = this.object.rotation.y;
    return out;
  }

  // Where to stand to get on: beside the seat, facing the tractor (side -1:
  // the other side; 0: behind it; 2: in front of it).
  door(out, side = 1) {
    const v = new THREE.Vector3();
    if (side === 0 || side === 2) v.set(0, 0, (side === 2 ? 1 : -1) * (this.k.len / 2 + 0.9));
    else v.set(side * (this.k.wide / 2 + 0.7), 0, this.k.seat.along);
    this.object.localToWorld(v);
    out.x = v.x;
    out.y = v.y;
    out.z = v.z;
    out.yaw = side === 0 ? this.object.rotation.y : side === 2 ? this.object.rotation.y + Math.PI : this.object.rotation.y - (side * Math.PI) / 2;
    return out;
  }
}

// ── The wagon ───────────────────────────────────────────────────────────────
export const WAGON = { len: 4.9, wide: 2.3, bed: 0.74, tongue: 2.1, wheel: 0.5 };
// where each place to sit is on the wagon, on a bale along its sides: [across, along]
export const WAGON_SEATS = [[-0.86, -1.7], [-0.86, 0], [-0.86, 1.7], [0.86, -1.7], [0.86, 0], [0.86, 1.7]];
export const BALE_TOP = 0.46; // m a bale stands up from the bed

export class WagonModel {
  constructor(materials) {
    const W = WAGON;
    const s = new Shapes();
    // the bed, on two axles, its side boards and ends
    s.box(-W.wide / 2, W.bed - 0.1, -W.len / 2, W.wide / 2, W.bed, W.len / 2, C.wood);
    for (const x of [-1, 1]) {
      s.box(x * (W.wide / 2) - 0.04, W.bed, -W.len / 2, x * (W.wide / 2) + 0.04, W.bed + 0.55, W.len / 2, C.woodDark);
      s.box(x * (W.wide / 2 - 0.08) - 0.05, W.bed - 0.4, -W.len / 2 + 0.3, x * (W.wide / 2 - 0.08) + 0.05, W.bed - 0.1, W.len / 2 - 0.3, C.iron);
    }
    s.box(-W.wide / 2, W.bed, -W.len / 2 - 0.04, W.wide / 2, W.bed + 0.55, -W.len / 2 + 0.04, C.woodDark);
    s.box(-W.wide / 2, W.bed, W.len / 2 - 0.04, W.wide / 2, W.bed + 0.55, W.len / 2 + 0.04, C.woodDark);
    for (const z of [-W.len / 2 + 0.7, W.len / 2 - 0.7]) s.box(-W.wide / 2 + 0.1, W.bed - 0.18, z - 0.06, W.wide / 2 - 0.1, W.bed - 0.1, z + 0.06, C.iron);
    // the tongue, forward to the tractor's drawbar
    s.box(-0.07, W.bed - 0.22, W.len / 2, 0.07, W.bed - 0.12, W.len / 2 + W.tongue, C.iron);
    s.drum(0, W.bed - 0.12, W.len / 2 + W.tongue - 0.1, 0.07, 0.07, 0.12, C.iron, { sides: 6 });
    // bales to sit on, along both sides, and a load down the middle
    for (const [x, z] of WAGON_SEATS) {
      s.box(x - 0.43, W.bed, z - 0.45, x + 0.43, W.bed + BALE_TOP, z + 0.45, C.hay);
      for (const dz of [-0.2, 0.2]) s.box(x - 0.435, W.bed - 0.002, z + dz - 0.012, x + 0.435, W.bed + BALE_TOP + 0.002, z + dz + 0.012, C.hayDark);
    }
    for (const z of [-1.4, 0, 1.4]) {
      s.box(-0.4, W.bed, z - 0.5, 0.4, W.bed + BALE_TOP, z + 0.5, C.hay);
      s.box(-0.4, W.bed + BALE_TOP, z - 0.5, 0.4, W.bed + 2 * BALE_TOP, z + 0.5, C.hayDark);
    }
    this.object = new THREE.Group();
    this.object.rotation.order = 'YXZ';
    const mesh = new THREE.Mesh(s.build(), materials.body);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.object.add(mesh);
    this.wheels = [];
    for (const [z, side] of [[1.5, 1], [1.5, -1], [-1.5, 1], [-1.5, -1]]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * (W.wide / 2 + 0.12), W.wheel, z);
      const spin = new THREE.Group();
      const m = new THREE.Mesh(wheelGeometry(W.wheel, 0.2, 14), materials.tyre);
      m.castShadow = true;
      spin.add(m);
      pivot.add(spin);
      this.object.add(pivot);
      this.wheels.push({ pivot, spin });
    }
  }

  place(p) {
    const o = this.object;
    o.position.set(p.x, p.y, p.z);
    o.rotation.set(-p.pitch, p.yaw, p.roll);
    for (const w of this.wheels) w.spin.rotation.x = p.spin;
    o.updateMatrixWorld(true);
  }

  // Where you sit on seat k (your hips), in the world: on its bale.
  seatAt(k, out) {
    const [across, along] = WAGON_SEATS[k % WAGON_SEATS.length];
    const v = new THREE.Vector3(across, WAGON.bed + BALE_TOP, along);
    this.object.localToWorld(v);
    out.x = v.x;
    out.y = v.y;
    out.z = v.z;
    out.yaw = this.object.rotation.y + (across > 0 ? -Math.PI / 2 : Math.PI / 2);
    return out;
  }
}
