// A saloon car, outside: a crimson-lake body lined out in gold, tall windows
// with cream surrounds and a gilt bead, a pair of oval lights and a door in
// each side of the vestibules, a vaulted roof in dark paint with its
// ventilators, black diaphragms and brass rails at the ends, and under it
// the frame, the truss rods, the steps and the trucks. The windows are real
// openings through the wall, with panes of glass in them (the car's inside is
// saloon.js, seen through them).
//
// Made once, round itself, and every car of every train is that geometry:
//
//   const car = coach(material, glass, { last });
//   car.group           the car, in its own frame (dims.js)
//   car.wheels          [{ mesh, r }], to turn
//   car.trucks          [{ group, z }], to turn to the rail
//   car.pivot           m from the middle to each truck
//   car.leaves          { [-1]: Mesh, [1]: Mesh }: the side doors, shut; hidden to open them
//
// (the meshes of one train share the geometry of another's: don't dispose it.)

import * as THREE from 'three';
import { Mesher } from '../build/geometry.js';
import { SURF } from '../build/surfaces.js';
import { box, beam, quad } from '../build/faces.js';
import { COL, lin } from './palette.js';
import { colorOf, cyl, lined, roundel, buffer, truck } from './parts.js';
import { COACH, BAYS, BAY_HALF, DOOR } from './dims.js';

const H = COACH.half;
const BODY = COACH.body;
const BOTTOM = 0.92; // m over the rail: the foot of the body's sides
const TW = 0.07; // m: the thickness of a side wall
const TRANSOM = 2.58; // m: the bar across the windows, a third of the way down from the head
const STAIN = lin(0x1d1816);
const CREAM = lin(0xe3d3a8);
const ROOF = lin(0x16181d);
const GOLD = COL.gold;

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _n = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

// Where the roof is, over x (half across, 0 in the middle): the eaves, rising
// to a crown, flat at the middle. And how far its dome has come down by z m
// along it, at the ends.
const ROOF_STEPS = 12;
function roofY(x) {
  const k = Math.min(1, Math.abs(x) / H);
  return COACH.eaves + (COACH.crown - COACH.eaves) * (1 - k ** 2.6);
}
const domeAt = (z) => {
  const k = Math.max(0, (Math.abs(z) - (BODY - 0.5)) / 0.55);
  return 1 - 0.55 * k * k;
};

// A flat face of four corners ([x, y, z]) that faces away from `from`.
function outward(m, a, b, c, d, color, from) {
  _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  _b.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  _n.crossVectors(_a, _b);
  const away = (a[0] + c[0]) / 2 - from[0];
  const ay = (a[1] + c[1]) / 2 - from[1];
  const az = (a[2] + c[2]) / 2 - from[2];
  if (_n.x * away + _n.y * ay + _n.z * az < 0) quad(m, d, c, b, a, color);
  else quad(m, a, b, c, d, color);
}

// A disc, oval, standing in the x = const plane at (x, y, z), rz along the car
// and ry up it, `t` thick.
function oval(m, x, y, z, rz, ry, t, color) {
  const g = new THREE.CylinderGeometry(1, 1, t, 28, 1, false);
  _e.set(0, 0, -Math.PI / 2);
  _m.compose(_v.set(x, y, z), _q.setFromEuler(_e), _s.set(ry, 1, rz));
  m.add(g, _m, colorOf(color));
}

// The body: everything painted that doesn't move.
function body(last) {
  const m = new Mesher();
  const lit = new Mesher();
  const glass = new Mesher();
  const leaves = { [-1]: new Mesher(), [1]: new Mesher() };
  const dz0 = DOOR.z - DOOR.half;
  const dz1 = DOOR.z + DOOR.half;
  m.surf = SURF.iron;
  // the underframe and floor, the truss rods, the battery boxes
  box(m, 0, 0.78, 0, 0.95, 0.1, BODY + 0.05, 0, COL.frame);
  for (const s of [-1, 1]) {
    box(m, s * 0.7, 0.62, -1.2, 0.2, 0.1, 0.7, 0, COL.frame);
    box(m, s * 0.7, 0.62, 1.2, 0.2, 0.1, 0.7, 0, COL.frame);
    beam(m, [s * 0.9, 0.56, -3.4], [s * 0.9, 0.56, 3.4], 0.025, 0.025, COL.frame);
    for (const z of [-2.4, 2.4]) beam(m, [s * 0.9, 0.56, z], [s * 0.9, 0.7, z], 0.03, 0.03, COL.frame);
    // the steps under each door
    for (const z of [-DOOR.z, DOOR.z]) {
      box(m, s * (H + 0.07), 0.745, z, 0.17, 0.02, DOOR.half - 0.08, 0, COL.frame);
      for (const e of [-1, 1]) beam(m, [s * (H + 0.02), 0.92, z + e * (DOOR.half - 0.1)], [s * (H + 0.2), 0.74, z + e * (DOOR.half - 0.1)], 0.03, 0.03, COL.frame);
    }
  }
  box(m, 0, 0.975, 0, H - 0.03, 0.07, BODY, 0, COL.frame); // (its top is the floor: dims.js)
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) buffer(m, sx * 0.7, 0.86, sz * (BODY + 0.03), sz);
    box(m, 0, 0.84, sz * (BODY + 0.1), 0.06, 0.04, 0.16, 0, COL.frame);
  }
  m.surf = SURF.paint;
  for (const s of [-1, 1]) {
    const wall = (z0, z1, y0, y1, color, grow = 0) => box(m, s * (H - TW / 2 + grow), (y0 + y1) / 2, (z0 + z1) / 2, TW / 2, (y1 - y0) / 2, (z1 - z0) / 2, 0, color);
    // the lower side, to the sills: a gap at each door, a lined panel under each window
    wall(-BODY, -dz1, BOTTOM, 3.3, COL.crimson);
    wall(dz1, BODY, BOTTOM, 3.3, COL.crimson);
    wall(-dz0, dz0, BOTTOM, COACH.sill, COL.crimson);
    wall(dz0, dz1, BOTTOM, COACH.floor, COL.crimsonDeep);
    wall(-dz1, -dz0, BOTTOM, COACH.floor, COL.crimsonDeep);
    wall(dz0, dz1, DOOR.top, 3.3, COL.crimson);
    wall(-dz1, -dz0, DOOR.top, 3.3, COL.crimson);
    // the window band: the piers between the windows, the fascia over them
    const piers = [];
    for (let k = 0; k < BAYS.length - 1; k++) piers.push([BAYS[k] + BAY_HALF, BAYS[k + 1] - BAY_HALF]);
    piers.push([-dz0, BAYS[0] - BAY_HALF], [BAYS[BAYS.length - 1] + BAY_HALF, dz0]);
    wall(-dz0, dz0, COACH.head, 3.3, COL.crimson);
    // (the piers are the lower side's, already: the wall is whole but for the windows, so draw them as a wall of the body's colour proud of it)
    for (const [z0, z1] of piers) {
      wall(z0, z1, COACH.sill, COACH.head, COL.crimson);
      // the pier's lined panel
      lined(m, s * (H + 0.006), COACH.sill + 0.12, COACH.head - 0.12, z0 + 0.09, z1 - 0.09, GOLD, 0.018);
    }
    // the window's own, cut through the wall
    for (const b of BAYS) {
      // the surround, cream, with a gilt bead inside it; the transom across
      const z0 = b - BAY_HALF;
      const z1 = b + BAY_HALF;
      const x = s * (H + 0.008);
      const frame = (cy, hy, cz, hz, c) => box(m, x, cy, cz, 0.016, hy, hz, 0, c);
      frame(COACH.sill - 0.03, 0.04, b, BAY_HALF + 0.06, CREAM);
      frame(COACH.head + 0.03, 0.04, b, BAY_HALF + 0.06, CREAM);
      frame((COACH.sill + COACH.head) / 2, (COACH.head - COACH.sill) / 2 + 0.01, z0 - 0.03, 0.04, CREAM);
      frame((COACH.sill + COACH.head) / 2, (COACH.head - COACH.sill) / 2 + 0.01, z1 + 0.03, 0.04, CREAM);
      frame(TRANSOM, 0.022, b, BAY_HALF, CREAM);
      m.surf = SURF.steel;
      box(m, s * (H + 0.026), COACH.sill + 0.004, b, 0.006, 0.008, BAY_HALF + 0.01, 0, GOLD);
      box(m, s * (H + 0.026), COACH.head - 0.004, b, 0.006, 0.008, BAY_HALF + 0.01, 0, GOLD);
      box(m, s * (H + 0.026), (COACH.sill + COACH.head) / 2, z0, 0.006, (COACH.head - COACH.sill) / 2, 0.008, 0, GOLD);
      box(m, s * (H + 0.026), (COACH.sill + COACH.head) / 2, z1, 0.006, (COACH.head - COACH.sill) / 2, 0.008, 0, GOLD);
      // a drop handle under the glass
      box(m, s * (H + 0.03), COACH.sill - 0.06, b, 0.012, 0.012, 0.07, 0, COL.brass);
      m.surf = SURF.paint;
      // the glass
      const gx = s * (H - 0.03);
      quad(glass, [gx, COACH.sill, z0], [gx, COACH.head, z0], [gx, COACH.head, z1], [gx, COACH.sill, z1], lin(0xffffff));
    }
    // under each window, a lined panel, a double line
    for (const b of BAYS) {
      lined(m, s * (H + 0.006), 1.12, COACH.sill - 0.18, b - 0.72, b + 0.72, GOLD, 0.02);
      lined(m, s * (H + 0.006), 1.17, COACH.sill - 0.23, b - 0.67, b + 0.67, GOLD, 0.012);
    }
    // the fascia, lined out as a letterboard; the cantrail's gilt line; the waist
    lined(m, s * (H + 0.006), COACH.head + 0.1, 3.22, -BODY + 0.4, BODY - 0.4, GOLD, 0.018);
    m.surf = SURF.steel;
    box(m, s * (H + 0.012), 3.3, 0, 0.012, 0.014, BODY, 0, GOLD);
    box(m, s * (H + 0.01), COACH.sill - 0.22, 0, 0.01, 0.01, BODY, 0, GOLD);
    box(m, s * (H + 0.01), BOTTOM + 0.04, 0, 0.01, 0.014, BODY, 0, GOLD);
    m.surf = SURF.paint;
    // the badge in the middle of the panel under the middle window
    roundel(m, s * (H + 0.012), 1.45, 0, 0.2, COL.crimsonDeep);
    // the oval lights in the piers beside each door: a gilt ring, the glass behind
    for (const ez of [-1, 1]) {
      const z = ez * SALOON_PIER;
      oval(m, s * (H + 0.006), 2.42, z, 0.255, 0.345, 0.012, CREAM);
      m.surf = SURF.steel;
      oval(m, s * (H + 0.014), 2.42, z, 0.23, 0.32, 0.012, GOLD);
      m.surf = SURF.glass;
      oval(m, s * (H + 0.02), 2.42, z, 0.2, 0.29, 0.012, lin(0x10161b));
      m.surf = SURF.paint;
    }
    // the doors: a leaf in each doorway, panelled, with a light in it and a brass handle
    const L = leaves[s];
    L.surf = SURF.paint;
    for (const ez of [-1, 1]) {
      const z = ez * DOOR.z;
      const x = s * (H - 0.04);
      box(L, x, (COACH.floor + DOOR.top) / 2, z, 0.03, (DOOR.top - COACH.floor) / 2, DOOR.half, 0, COL.crimson);
      lined(L, s * (H - 0.008), 1.15, 1.85, z - DOOR.half + 0.1, z + DOOR.half - 0.1, GOLD, 0.016);
      // the light in the leaf, in a frame of cream and brass
      box(L, s * (H - 0.005), 2.2, z, 0.014, 0.33, DOOR.half - 0.1, 0, CREAM);
      L.surf = SURF.glass;
      box(L, s * (H + 0.004), 2.2, z, 0.006, 0.28, DOOR.half - 0.16, 0, lin(0x14181c));
      L.surf = SURF.steel;
      box(L, s * (H + 0.014), 1.78, z + ez * (DOOR.half - 0.13), 0.014, 0.014, 0.07, 0, COL.brass);
      cyl(L, s * (H + 0.02), 1.55, z + ez * (DOOR.half - 0.1), 0.02, 0.02, 0.03, 'x', COL.brass, 8);
      L.surf = SURF.paint;
    }
  }
  // the ends: a wall across, an end door in it, the diaphragm round that, brass rails
  for (const e of [-1, 1]) {
    const z = e * (BODY - 0.03);
    box(m, 0, (BOTTOM + 3.3) / 2, z, H - 0.01, (3.3 - BOTTOM) / 2, 0.03, 0, COL.crimsonDeep);
    box(m, 0, 2.15, z + e * 0.04, 0.42, 0.95, 0.012, 0, COL.crimson);
    box(m, 0, 2.15, z + e * 0.05, 0.36, 0.89, 0.006, 0, COL.crimsonDeep);
    // the diaphragm: the black gangway's rubber face, a frame round the door
    m.surf = SURF.cloth;
    box(m, 0, 2.15, z + e * 0.13, 0.46, 1.0, 0.04, 0, lin(0x23261f));
    m.surf = SURF.iron;
    for (const s of [-1, 1]) box(m, s * 0.48, 2.15, z + e * 0.13, 0.04, 1.0, 0.06, 0, lin(0x1b1b1b));
    box(m, 0, 3.17, z + e * 0.13, 0.5, 0.03, 0.06, 0, lin(0x1b1b1b));
    m.surf = SURF.steel;
    for (const s of [-1, 1]) beam(m, [s * 0.75, 1.4, z + e * 0.12], [s * 0.75, 2.6, z + e * 0.12], 0.03, 0.03, COL.brass);
    beam(m, [-0.75, 1.5, z + e * 0.12], [0.75, 1.5, z + e * 0.12], 0.025, 0.025, COL.brass);
    m.surf = SURF.paint;
  }
  // the roof: a vault of dark paint along the car, domed down at each end
  // (long flat spans, and short steps where the dome comes down at each end)
  const steps = [];
  for (let k = 0; k <= 5; k++) steps.push(-(BODY + 0.08) + k * 0.116);
  for (let k = 0; k <= 5; k++) steps.push(BODY - 0.5 + k * 0.116);
  const profile = [];
  for (let k = 0; k <= ROOF_STEPS * 2; k++) profile.push(((k / ROOF_STEPS) - 1) * (H + 0.06));
  const roofAt = (x, z) => {
    const f = domeAt(z);
    const y = roofY(x);
    return [x, COACH.eaves + (y - COACH.eaves) * f, z];
  };
  const above = [0, 2.0, 0];
  for (let zi = 0; zi < steps.length - 1; zi++) {
    for (let k = 0; k < profile.length - 1; k++) {
      outward(m, roofAt(profile[k], steps[zi]), roofAt(profile[k + 1], steps[zi]), roofAt(profile[k + 1], steps[zi + 1]), roofAt(profile[k], steps[zi + 1]), ROOF, above);
    }
  }
  for (const e of [-1, 1]) {
    const z = e * (BODY + 0.08);
    for (let k = 0; k < profile.length - 1; k++) {
      outward(m, roofAt(profile[k], z), roofAt(profile[k + 1], z), [0, COACH.eaves - 0.04, z], [0, COACH.eaves - 0.04, z], ROOF, [0, 3, 0]);
    }
  }
  // the eaves' gilt line and the roof's ventilators, brass-capped
  m.surf = SURF.steel;
  for (const s of [-1, 1]) beam(m, [s * (H + 0.02), 3.3, -BODY], [s * (H + 0.02), 3.3, BODY], 0.016, 0.016, COL.brass);
  m.surf = SURF.iron;
  for (const z of [-3.2, -1.6, 0, 1.6, 3.2]) {
    cyl(m, 0, COACH.crown + 0.1, z, 0.1, 0.1, 0.2, 'y', COL.frame, 10);
    m.surf = SURF.steel;
    cyl(m, 0, COACH.crown + 0.22, z, 0.13, 0.04, 0.06, 'y', COL.brass, 10);
    m.surf = SURF.iron;
  }
  // a red lamp on the tail of the last car
  if (last) {
    for (const sx of [-1, 1]) box(lit, sx * 0.7, 1.35, -BODY - 0.1, 0.07, 0.07, 0.02, 0, lin(0xff2a18));
  }
  return { m, lit, glass, leaves };
}

const SALOON_PIER = (BAYS[BAYS.length - 1] + BAY_HALF + DOOR.z - DOOR.half) / 2; // m: the middle of the pier between the last window and the door

// What each kind of body is, made once.
const made = new Map();
function geometries(last) {
  const key = last ? 'last' : 'car';
  let g = made.get(key);
  if (!g) {
    const b = body(last);
    g = { m: b.m.build(), lit: b.lit.build(), glass: b.glass.build(), leaves: { [-1]: b.leaves[-1].build(), [1]: b.leaves[1].build() } };
    made.set(key, g);
  }
  return g;
}

// The panes: glass, with a little of the sky's colour, that you can see the
// saloon through.
export const GLASS = new THREE.MeshStandardMaterial({
  vertexColors: true,
  color: 0xb9c7c9,
  transparent: true,
  opacity: 0.16,
  roughness: 0.04,
  metalness: 0.2,
  side: THREE.DoubleSide,
  depthWrite: false,
});

export function coach(material, lampMaterial, { last = false } = {}) {
  const g = new THREE.Group();
  const geo = geometries(last);
  const body = new THREE.Mesh(geo.m, material);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  g.add(new THREE.Mesh(geo.lit, lampMaterial));
  const glass = new THREE.Mesh(geo.glass, GLASS);
  glass.renderOrder = 3;
  glass.castShadow = false;
  glass.receiveShadow = false;
  g.add(glass);
  const leaves = {};
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(geo.leaves[s], material);
    l.castShadow = true;
    l.receiveShadow = true;
    g.add(l);
    leaves[s] = l;
  }
  const trucks = [];
  const wheels = [];
  for (const z of [-COACH.pivot, COACH.pivot]) {
    const t = truck(material);
    t.group.position.z = z;
    g.add(t.group);
    trucks.push({ group: t.group, z });
    wheels.push(...t.wheels);
  }
  return { group: g, wheels, trucks, pivot: COACH.pivot, leaves };
}
