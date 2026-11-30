// Parts the trains are made of, written into a Mesher (build/geometry.js):
// cylinders and rings, a gold line round a panel, a badge, a wheel, a truck
// with its wheels, a buffer. Each takes a colour (a THREE.Color, or a
// function of the vertex), and is drawn of whatever surface the Mesher is on.

import * as THREE from 'three';
import { Mesher } from '../build/geometry.js';
import { SURF } from '../build/surfaces.js';
import { box, beam } from '../build/faces.js';
import { GAUGE } from './track.js';
import { COL } from './palette.js';

export const TRUCK_R = 0.3; // m, the cars' and the tender's wheels
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);

export const colorOf = (color) => (typeof color === 'function' ? color : (p, n, out) => out.copy(color));

// A cylinder `len` long along an axis ('x', 'y' or 'z'), radius r0 at its
// start end and r1 at the other. `open`: without its ends.
export function cyl(m, x, y, z, r0, r1, len, axis, color, segs = 10, open = false) {
  const g = new THREE.CylinderGeometry(r1, r0, len, segs, 1, open);
  _e.set(axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? -Math.PI / 2 : 0);
  _m.compose(_v.set(x, y, z), _q.setFromEuler(_e), _s);
  m.add(g, _m, colorOf(color));
}

// A flat ring (a wheel's rim) in the plane across x, at x, facing outward.
export function ring(m, x, r0, r1, color, segs = 20) {
  const g = new THREE.RingGeometry(r0, r1, segs);
  _m.compose(_v.set(x, 0, 0), _q.setFromEuler(_e.set(0, x > 0 ? Math.PI / 2 : -Math.PI / 2, 0)), _s);
  m.add(g, _m, colorOf(color));
}

// A set of gold lines round a rectangle on an upright face, `x` from the
// middle, between heights y0 and y1 and lengths z0 and z1.
export function lined(m, x, y0, y1, z0, z1, color = COL.gold, t = 0.024) {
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
export function roundel(m, x, y, z, r, color) {
  const out = Math.sign(x) * 0.01;
  cyl(m, x, y, z, r, r, 0.03, 'x', COL.gold, 18);
  cyl(m, x + out, y, z, r * 0.8, r * 0.8, 0.03, 'x', color, 18);
  cyl(m, x + out * 2, y, z, r * 0.52, r * 0.52, 0.03, 'x', COL.gold, 18);
  cyl(m, x + out * 3, y, z, r * 0.24, r * 0.24, 0.03, 'x', color, 14);
}

// A wheel in the x = 0 plane, centred on the origin: a steel tyre, a painted
// rim and spokes, a brass hub, and, if it's a driver, a weight on the side
// away from its crank pin (so you can see it turn).
export function wheel(m, r, x, { counter = true, spokes = 10 } = {}) {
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
export function truck(material) {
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

export function mesh(m, material) {
  const out = new THREE.Mesh(m.build(), material);
  out.castShadow = true;
  out.receiveShadow = true;
  return out;
}

// What shines (made of faces, in a Mesher of its own), drawn with `material`.
export function shining(m, material) {
  const out = new THREE.Mesh(m.build(), material);
  out.castShadow = false;
  out.receiveShadow = false;
  return out;
}

// A buffer: a steel stock and a round head.
export function buffer(m, x, y, z, dir) {
  cyl(m, x, y, z, 0.06, 0.06, 0.34, 'z', COL.frame, 8);
  cyl(m, x, y, z + dir * 0.19, 0.13, 0.13, 0.05, 'z', COL.steel, 12);
}

// A flat face of the Mesher's own, for what shines (corners in order round it).
export function quad(m, a, b, c, d, color) {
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
