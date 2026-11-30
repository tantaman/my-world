// The inside of a saloon car, after the Pullman cars of the great trains:
// mahogany and marquetry, a vaulted cream ceiling in ribs of gilt, brass
// racks and silk-shaded lamps, old-gold curtains under red valances, a
// Wilton carpet, and in each of three bays a table laid for dinner under its
// window with a winged velvet armchair either side of it; at each end a
// vestibule, and a clock over the way into it.
//
// It is made once, round itself (dims.js: the car's own frame), its light baked
// into it (bake.js) and its pictures drawn (paint.js), and every car
// of every train is that geometry. It's only wanted when you are near a train,
// so it is a module of its own that the railway fetches then (core/lazy.ts).
//
//   build() -> { geometry, lit, material }
//     geometry   what's lit by the day and by the lamps, a material that takes
//                the building material's surfaces (build/surfaces.js: carpet,
//                velvet, varnish, cloth...)
//     lit        what gives light of its own (the lamps' shades), drawn with
//                lamps.js's LAMP
//
// (the geometry is shared by every car: don't dispose it.)

import * as THREE from 'three';
import { Mesher } from '../build/geometry.js';
import { SURF, createBuildingMaterial } from '../build/surfaces.js';
import { photo } from '../render/photos.ts';
import { inlayAtlas, artAtlas, carpetTexture, CARPET_M } from './paint.js';
import { createBaker, bakeSteps } from './bake.js';
import { box, beam, quad } from '../build/faces.js';
import { COL, lin } from './palette.js';
import { colorOf, cyl } from './parts.js';
import { COACH, BAYS, BAY_HALF, SALOON, DOOR, SEATS, seatOf } from './dims.js';

const F = COACH.floor;
const W = COACH.inner;
const BODY = COACH.body;
const SILL = COACH.sill;
const HEAD = COACH.head;
const WALL_TOP = COACH.wall;
const CROWN = COACH.ceiling;

const C = {
  mahogany: lin(0x6e2a16),
  mahoganyDeep: lin(0x431509),
  mahoganyLight: lin(0x8a3a1d),
  inlay: lin(0xe8d29c),
  velvet: lin(0xc2232b),
  velvetDeep: lin(0x7c1019),
  valance: lin(0x9e1b25),
  gold: lin(0xd3a24a),
  brass: COL.brass,
  cream: lin(0xeadab3),
  ceiling: lin(0xe6d4a8),
  cloth: lin(0xf1e8d2),
  china: lin(0xeee7d6),
  drape: lin(0xd4a447),
  drapeDeep: lin(0x8d6420),
  silver: lin(0xc9c7c0),
  wine: lin(0x5a0e18),
  floorWood: lin(0x2d2018),
  lampGlow: lin(0xffd698),
  lampDim: lin(0xe9a65a),
  black: lin(0x141210),
};

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);
const _v = new THREE.Vector3();

// What shadows its surroundings, for the light baked into the faces
// (bake.js): boxes [x0, y0, z0, x1, y1, z1], in the car's frame.
const occluders = [];
// ...and what gives light, likewise: { x, y, z, power, soft, range, reach, shade?, down? }
const bakeLamps = [];
const occlude = (cx, y0, cz, hx, y1, hz) => occluders.push([cx - hx, y0, cz - hz, cx + hx, y1, cz + hz]);

// A flat face of four corners ([x, y, z]) that faces toward the point `to`.
function facing(m, a, b, c, d, color, to) {
  _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  _b.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  _n.crossVectors(_a, _b);
  const cx = (a[0] + c[0]) / 2;
  const cy = (a[1] + c[1]) / 2;
  const cz = (a[2] + c[2]) / 2;
  if (_n.x * (to[0] - cx) + _n.y * (to[1] - cy) + _n.z * (to[2] - cz) < 0) quad(m, d, c, b, a, Array.isArray(color) ? [color[3], color[2], color[1], color[0]] : color);
  else quad(m, a, b, c, d, color);
}

// A shape turned on a lathe: the profile [[radius, height], ...] about the
// vertical axis through (x, y, z).
function lathe(m, profile, x, y, z, color, segs = 14) {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), segs);
  _m.makeTranslation(x, y, z);
  m.add(g, _m, colorOf(color));
}

// A rounded box (w across, h up, d along, corners of radius rad) with its
// vertices spread over every face, so it can be pressed in at its buttons
// (`tuft`, run on each vertex in the box's own frame) and lit as the cushion
// it is. `yaw` turns it about its middle, (cx, cy, cz).
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
function pillow(m, cx, cy, cz, w, h, d, rad, color, tuft = null, yaw = 0) {
  const seg = (v) => Math.max(2, Math.round(v / 0.045));
  const g = new THREE.BoxGeometry(w, h, d, seg(w), seg(h), seg(d));
  const half = [w / 2, h / 2, d / 2];
  const r = Math.min(rad, w * 0.49, h * 0.49, d * 0.49);
  _m.makeRotationY(yaw).setPosition(cx, cy, cz);
  const q = [0, 0, 0];
  const deform = (p, nrm) => {
    q[0] = p.x;
    q[1] = p.y;
    q[2] = p.z;
    // crowd the vertices toward the edges, where the surface turns
    for (let k = 0; k < 3; k++) {
      const t = q[k] / half[k];
      q[k] = Math.sign(t) * Math.abs(t) ** 0.65 * half[k];
    }
    const c0 = clamp(q[0], -(half[0] - r), half[0] - r);
    const c1 = clamp(q[1], -(half[1] - r), half[1] - r);
    const c2 = clamp(q[2], -(half[2] - r), half[2] - r);
    const e0 = q[0] - c0;
    const e1 = q[1] - c1;
    const e2 = q[2] - c2;
    const l = Math.hypot(e0, e1, e2);
    if (l > 1e-6) {
      p.set(c0 + (e0 / l) * r, c1 + (e1 / l) * r, c2 + (e2 / l) * r);
      nrm.set(e0 / l, e1 / l, e2 / l);
    } else p.set(c0, c1, c2);
    if (tuft) tuft(p, nrm, half);
  };
  m.add(g, _m, typeof color === 'function' ? color : colorOf(color), deform);
}

// Diamond tufting on the +z face of a cushion: buttons every `sp` m on a
// diamond lattice, the cushion pressed in at each; and how near one is (1 at
// it, 0 between) for the colour.
const TUFT = { sp: 0.115, depth: 0.028 };
function tuftNear(x, y) {
  const u = x / TUFT.sp;
  const v = y / TUFT.sp;
  const a = u + v;
  const b = u - v;
  const da = a - Math.round(a / 2) * 2;
  const db = b - Math.round(b / 2) * 2;
  const d = Math.hypot(da, db) * 0.7071;
  return Math.exp(-d * d * 7);
}
const tuftBack = (p, n, half) => {
  if (n.z < 0.3) return;
  p.z -= TUFT.depth * tuftNear(p.x, p.y) * Math.min(1, n.z * 2 - 0.5);
};
const velvetColour = (base, deep) => (p, n, out) => out.copy(base).lerp(deep, 0.55 * tuftNear(p.x, p.y) * Math.max(0, n.z));

// A drape hung from (x, y1) down to y0, gathered into folds along z from z0
// to z1: its colour darker in the troughs. It faces `to`.
function drape(m, x, z0, z1, y0, y1, folds, depth, color, deep, to, phase = 0) {
  const n = folds * 4;
  const at = (k) => {
    const t = k / n;
    const w = Math.sin(t * folds * Math.PI * 2 + phase);
    return { z: z0 + (z1 - z0) * t, x: x + depth * w, shade: 0.5 + 0.5 * w };
  };
  for (let k = 0; k < n; k++) {
    const p = at(k);
    const q = at(k + 1);
    const c0 = color.clone().lerp(deep, 1 - p.shade);
    const c1 = color.clone().lerp(deep, 1 - q.shade);
    facing(m, [p.x, y0, p.z], [q.x, y0, q.z], [q.x, y1, q.z], [p.x, y1, p.z], [c0, c1, c1, c0], to);
  }
}

// A picture from an atlas (paint.js) on an upright face: its corners as seen by
// whoever looks at it (bottom left, bottom right, top right, top left), and
// where on the atlas it lies. `surf` is SURF.inlay or SURF.art.
const WHITE = new THREE.Color(1, 1, 1);
function pic(m, surf, a, b, c, d, rect) {
  const was = m.surf;
  m.surf = surf;
  const n = m.n;
  quad(m, a, b, c, d, WHITE);
  const [u0, v0, u1, v1] = rect;
  const uv = [u0, v0, u1, v0, u1, v1, u0, v1];
  for (let i = 0; i < 8; i++) m.uv[n * 2 + i] = uv[i];
  m.surf = was;
}

// The vault: the ceiling's height over x.
const vault = (x) => WALL_TOP + (CROWN - WALL_TOP) * (1 - (Math.min(1, Math.abs(x) / W)) ** 2.2);
const VAULT_X = [];
for (let k = 0; k <= 16; k++) VAULT_X.push((k / 16 - 0.5) * 2 * W);

function saloon(inlay, art) {
  occluders.length = 0;
  bakeLamps.length = 0;
  const m = new Mesher();
  const lit = new Mesher();
  const mid = [0, 2.2, 0];

  // ── The floor ───────────────────────────────────────────────────────────
  m.surf = SURF.carpet;
  // (in cells, so the light baked into it has more to go on than four corners)
  const cell = 0.25;
  const nx = Math.round((2 * W) / cell);
  const nz = Math.round((2 * SALOON) / cell);
  for (let i = 0; i < nx; i++) {
    for (let k = 0; k < nz; k++) {
      const x0 = -W + (2 * W * i) / nx;
      const x1 = -W + (2 * W * (i + 1)) / nx;
      const z0 = -SALOON + (2 * SALOON * k) / nz;
      const z1 = -SALOON + (2 * SALOON * (k + 1)) / nz;
      facing(m, [x0, F + 0.004, z0], [x1, F + 0.004, z0], [x1, F + 0.004, z1], [x0, F + 0.004, z1], WHITE, [0, F + 2, 0]);
    }
  }
  m.surf = SURF.wood;
  for (const e of [-1, 1]) {
    // the vestibules' boards, and a brass strip across each threshold
    box(m, 0, F + 0.002, e * (SALOON + (BODY - SALOON) / 2), W, 0.004, (BODY - SALOON) / 2, 0, C.floorWood);
    m.surf = SURF.steel;
    box(m, 0, F + 0.006, e * SALOON, W, 0.004, 0.025, 0, C.brass);
    for (const s of [-1, 1]) box(m, s * (W - 0.03), F + 0.007, e * DOOR.z, 0.07, 0.004, DOOR.half, 0, C.brass);
    m.surf = SURF.wood;
  }
  m.surf = SURF.varnish;

  // ── The side walls ──────────────────────────────────────────────────────
  for (const s of [-1, 1]) {
    const x = s * W;
    const to = [0, 2.2, 0];
    const slab = (z0, z1, y0, y1, depth, color) => box(m, s * (W - depth / 2), (y0 + y1) / 2, (z0 + z1) / 2, depth / 2, (y1 - y0) / 2, (z1 - z0) / 2, 0, color);
    const dz0 = DOOR.z - DOOR.half;
    const dz1 = DOOR.z + DOOR.half;
    // the wainscot, below the windows: a long board, a rail on it, a skirting
    m.surf = SURF.varnish;
    slab(-BODY, -dz1, F, WALL_TOP, 0.03, C.mahogany);
    slab(dz1, BODY, F, WALL_TOP, 0.03, C.mahogany);
    slab(-dz0, dz0, F, SILL, 0.03, C.mahogany);
    slab(-dz0, dz0, HEAD, WALL_TOP, 0.03, C.mahoganyDeep);
    slab(dz0, dz1, DOOR.top, WALL_TOP, 0.03, C.mahoganyDeep);
    slab(-dz1, -dz0, DOOR.top, WALL_TOP, 0.03, C.mahoganyDeep);
    slab(-dz0, dz0, SILL - 0.05, SILL, 0.05, C.mahoganyDeep);
    slab(-dz0, dz0, F, F + 0.1, 0.05, C.mahoganyDeep);
    m.surf = SURF.steel;
    slab(-dz0, dz0, F + 0.1, F + 0.116, 0.052, C.brass);
    slab(-dz0, dz0, SILL - 0.056, SILL - 0.04, 0.056, C.brass);
    m.surf = SURF.varnish;
    // under each window, a panel of marquetry: shell fans, a medallion and vines
    for (const b of BAYS) {
      const px = x - s * 0.052;
      const y0 = F + 0.18;
      const y1 = SILL - 0.12;
      slab(b - 0.72, b + 0.72, y0 - 0.02, y1 + 0.02, 0.05, C.mahoganyDeep);
      pic(m, SURF.inlay, [px, y0, b - s * 0.7], [px, y0, b + s * 0.7], [px, y1, b + s * 0.7], [px, y1, b - s * 0.7], inlay.rects.wide);
    }
    // the piers between the windows: a plaque of marquetry, a sunrise
    const piers = [];
    for (let k = 0; k < BAYS.length - 1; k++) piers.push([BAYS[k] + BAY_HALF, BAYS[k + 1] - BAY_HALF]);
    piers.push([-dz0, BAYS[0] - BAY_HALF], [BAYS[BAYS.length - 1] + BAY_HALF, dz0]);
    for (const [z0, z1] of piers) {
      const c = (z0 + z1) / 2;
      const hz = (z1 - z0) / 2;
      slab(z0, z1, SILL, HEAD, 0.04, C.mahoganyDeep);
      slab(c - hz + 0.06, c + hz - 0.06, SILL + 0.1, HEAD - 0.1, 0.055, C.mahoganyLight);
      // the plaque: an urn of flowers with rising vines
      const px = x - s * 0.058;
      pic(m, SURF.inlay, [px, SILL + 0.06, c - s * 0.15], [px, SILL + 0.06, c + s * 0.15], [px, HEAD - 0.06, c + s * 0.15], [px, HEAD - 0.06, c - s * 0.15], inlay.rects.pillar);
      m.surf = SURF.steel;
      // a sconce on it: a brass plate, an arm, and a silk shade lit from inside
      box(m, x - s * 0.06, 2.55, c, 0.012, 0.09, 0.03, 0, C.brass);
      beam(m, [x - s * 0.07, 2.52, c], [x - s * 0.2, 2.62, c], 0.025, 0.025, C.brass);
      const sx = x - s * 0.2;
      const shade = new THREE.CylinderGeometry(0.075, 0.12, 0.16, 14, 1, true);
      _m.makeTranslation(sx, 2.74, c);
      lit.add(shade, _m, (p, n, out) => out.copy(C.lampGlow).multiplyScalar(0.85 + 0.15 * (p.y + 0.08) / 0.16));
      bakeLamps.push({ x: sx, y: 2.74, z: c, power: 0.24, soft: 0.07, range: 1.5, reach: 0.12 });
      m.surf = SURF.varnish;
    }
    // the windows' frames, inside: a deep sill, a head, the jambs, a brass bead
    for (const b of BAYS) {
      const z0 = b - BAY_HALF;
      const z1 = b + BAY_HALF;
      slab(z0 - 0.04, z1 + 0.04, SILL - 0.01, SILL + 0.03, 0.09, C.mahoganyDeep);
      slab(z0 - 0.04, z1 + 0.04, HEAD - 0.02, HEAD + 0.02, 0.07, C.mahoganyDeep);
      slab(z0 - 0.04, z0 + 0.005, SILL, HEAD, 0.07, C.mahoganyDeep);
      slab(z1 - 0.005, z1 + 0.04, SILL, HEAD, 0.07, C.mahoganyDeep);
      slab(b - BAY_HALF, b + BAY_HALF, 2.55, 2.6, 0.05, C.mahoganyDeep);
      m.surf = SURF.steel;
      box(m, x - s * 0.072, HEAD - 0.025, b, 0.003, 0.006, BAY_HALF + 0.035, 0, C.brass);
      occlude(s * (W - 0.06), 2.74, b, 0.06, HEAD + 0.1, 0.95);
      for (const e of [-1, 1]) occlude(s * (W - 0.07), 1.5, b + e * 0.82, 0.07, 2.78, 0.17);
      m.surf = SURF.velvet;
      // the valance: red, hung straight, its foot in scallops under a gilt fringe
      const vx = x - s * 0.11;
      const top = HEAD + 0.1;
      const foot = 2.76;
      const scallops = 6;
      for (let k = 0; k < scallops; k++) {
        const za = b - 0.95 + (1.9 * k) / scallops;
        const zb = b - 0.95 + (1.9 * (k + 1)) / scallops;
        for (let j = 0; j < 4; j++) {
          const t0 = j / 4;
          const t1 = (j + 1) / 4;
          const sag = (t) => foot - 0.09 * Math.sin(Math.PI * t) ** 0.8;
          const p0 = za + (zb - za) * t0;
          const p1 = za + (zb - za) * t1;
          facing(m, [vx, sag(t0), p0], [vx, sag(t1), p1], [vx, top, p1], [vx, top, p0], C.valance, to);
        }
      }
      m.surf = SURF.steel;
      beam(m, [vx - s * 0.003, top, b - 0.95], [vx - s * 0.003, top, b + 0.95], 0.02, 0.02, C.gold);
      m.surf = SURF.velvet;
      // the drapes, old gold, either side, gathered and tied back
      for (const e of [-1, 1]) {
        const zc = b + e * 0.82;
        drape(m, vx - s * 0.03, zc - 0.15, zc + 0.15, 1.5, 2.78, 3, 0.03, C.drape, C.drapeDeep, to, e * 0.6);
        // the cord and its tassel, red and gold
        m.surf = SURF.steel;
        cyl(m, vx - s * 0.07, 2.02, zc - e * 0.14, 0.012, 0.012, 0.3, 'z', C.velvet, 6);
        cyl(m, vx - s * 0.07, 1.9, zc - e * 0.14, 0.03, 0.012, 0.1, 'y', C.velvet, 8);
        cyl(m, vx - s * 0.07, 1.96, zc - e * 0.14, 0.018, 0.018, 0.03, 'y', C.gold, 8);
        m.surf = SURF.velvet;
      }
      m.surf = SURF.varnish;
    }
    // a brass rack over the windows: two rails, a lattice, and the brackets
    m.surf = SURF.steel;
    const rz = SALOON - 0.05;
    beam(m, [x - s * 0.05, 3.06, -rz], [x - s * 0.05, 3.06, rz], 0.02, 0.02, C.brass);
    beam(m, [x - s * 0.3, 3.08, -rz], [x - s * 0.3, 3.08, rz], 0.02, 0.02, C.brass);
    for (let z = -rz; z <= rz + 1e-6; z += 0.2) beam(m, [x - s * 0.05, 3.065, z], [x - s * 0.3, 3.085, z], 0.01, 0.01, C.brass);
    for (const z of [-rz, -2.4, -1.2, 0, 1.2, 2.4, rz]) beam(m, [x - s * 0.04, 2.98, z], [x - s * 0.3, 3.06, z], 0.025, 0.025, C.brass);
    m.surf = SURF.varnish;
  }

  // ── The vault ───────────────────────────────────────────────────────────
  m.surf = SURF.paint;
  const toFloor = [0, F, 0];
  for (let k = 0; k < VAULT_X.length - 1; k++) {
    const x0 = VAULT_X[k];
    const x1 = VAULT_X[k + 1];
    facing(m, [x0, vault(x0), -BODY], [x1, vault(x1), -BODY], [x1, vault(x1), BODY], [x0, vault(x0), BODY], C.ceiling, toFloor);
  }
  // its ribs (mahogany, a gilt line down each), and the line along the crown
  for (const z of [-3.6, -1.2, 1.2, 3.6]) {
    for (let k = 0; k < VAULT_X.length - 1; k++) {
      const x0 = VAULT_X[k];
      const x1 = VAULT_X[k + 1];
      m.surf = SURF.varnish;
      beam(m, [x0, vault(x0) - 0.012, z], [x1, vault(x1) - 0.012, z], 0.1, 0.03, C.mahoganyDeep);
      m.surf = SURF.steel;
      beam(m, [x0, vault(x0) - 0.03, z], [x1, vault(x1) - 0.03, z], 0.03, 0.01, C.gold);
    }
  }
  m.surf = SURF.steel;
  for (const x of [-0.62, 0, 0.62]) beam(m, [x, vault(x) - 0.006, -SALOON], [x, vault(x) - 0.006, SALOON], 0.025, 0.008, C.gold);
  // the lamps in the ceiling, a brass dish and a bowl of opal glass in each bay
  for (const b of BAYS) {
    cyl(m, 0, CROWN - 0.04, b, 0.2, 0.2, 0.05, 'y', C.brass, 18);
    cyl(m, 0, CROWN - 0.075, b, 0.17, 0.21, 0.03, 'y', C.brass, 18);
    const bowl = new THREE.CylinderGeometry(0.2, 0.09, 0.12, 18, 1, false);
    _m.makeTranslation(0, CROWN - 0.15, b);
    lit.add(bowl, _m, (p, n, out) => out.copy(C.lampGlow));
    bakeLamps.push({ x: 0, y: CROWN - 0.15, z: b, power: 1.05, soft: 0.25, range: 2.8, reach: 0.18, down: true });
  }

  // ── The bulkheads: a way through under a lintel, with a plaque each side ─
  m.surf = SURF.varnish;
  for (const e of [-1, 1]) {
    const z = e * SALOON;
    const here = [0, 2.2, 0];
    const wall = (x0, x1, y0, y1, t, color) => box(m, (x0 + x1) / 2, (y0 + y1) / 2, z, (x1 - x0) / 2, (y1 - y0) / 2, t / 2, 0, color);
    occlude((0.46 + W) / 2, F, z, (W - 0.46) / 2, WALL_TOP, 0.05);
    occlude(-(0.46 + W) / 2, F, z, (W - 0.46) / 2, WALL_TOP, 0.05);
    wall(0.46, W, F, WALL_TOP, 0.06, C.mahogany);
    wall(-W, -0.46, F, WALL_TOP, 0.06, C.mahogany);
    wall(-0.46, 0.46, DOOR.top + 0.06, WALL_TOP, 0.06, C.mahoganyDeep);
    // jambs and the lintel in brass-beaded mahogany
    wall(0.44, 0.5, F, DOOR.top + 0.06, 0.1, C.mahoganyDeep);
    wall(-0.5, -0.44, F, DOOR.top + 0.06, 0.1, C.mahoganyDeep);
    wall(-0.5, 0.5, DOOR.top, DOOR.top + 0.08, 0.1, C.mahoganyDeep);
    m.surf = SURF.steel;
    box(m, 0, DOOR.top - 0.004, z, 0.44, 0.006, 0.055, 0, C.brass);
    // the vault carried over the top, in cream
    m.surf = SURF.paint;
    for (let k = 0; k < VAULT_X.length - 1; k++) {
      const x0 = VAULT_X[k];
      const x1 = VAULT_X[k + 1];
      facing(m, [x0, WALL_TOP, z], [x1, WALL_TOP, z], [x1, vault(x1), z], [x0, vault(x0), z], C.ceiling, here);
    }
    // a plaque either side of the way: an arch, a sunburst over wooded hills
    m.surf = SURF.varnish;
    for (const s of [-1, 1]) {
      const px = s * 0.8;
      const zz = z - e * 0.034;
      box(m, px, 1.9, z - e * 0.03, 0.26, 0.5, 0.006, 0, C.mahoganyLight);
      // (seen from the saloon, the right hand is toward -e x)
      pic(m, SURF.inlay, [px + e * 0.2, 1.5, zz - e * 0.004], [px - e * 0.2, 1.5, zz - e * 0.004], [px - e * 0.2, 2.3, zz - e * 0.004], [px + e * 0.2, 2.3, zz - e * 0.004], inlay.rects.arch);
    }
  }
  // the clock over the way forward: a brass ring, and its dial, drawn
  {
    const z = SALOON - 0.045;
    m.surf = SURF.steel;
    cyl(m, 0, 3.21, z, 0.2, 0.2, 0.04, 'z', C.brass, 24);
    pic(m, SURF.art, [0.17, 3.04, z - 0.025], [-0.17, 3.04, z - 0.025], [-0.17, 3.38, z - 0.025], [0.17, 3.38, z - 0.025], art.rects.clock);
  }

  // ── The vestibules: boards, a door each side, handrails, the end door ───
  for (const e of [-1, 1]) {
    const z = e * (BODY - 0.04);
    m.surf = SURF.varnish;
    box(m, 0, (F + WALL_TOP) / 2, z, W, (WALL_TOP - F) / 2, 0.025, 0, C.mahoganyDeep);
    // the end door: a leaf with two lights, a brass handle and plate
    box(m, 0, 2.05, z - e * 0.03, 0.42, 0.95, 0.018, 0, C.mahogany);
    m.surf = SURF.glass;
    for (const y of [1.6, 2.5]) box(m, 0, y, z - e * 0.05, 0.28, 0.16, 0.004, 0, lin(0x0f1519));
    m.surf = SURF.steel;
    box(m, 0.33, 2.0, z - e * 0.055, 0.02, 0.07, 0.01, 0, C.brass);
    cyl(m, 0.33, 1.98, z - e * 0.07, 0.022, 0.022, 0.03, 'z', C.brass, 8);
    // the grips beside the side doors
    for (const s of [-1, 1]) {
      for (const dz of [-1, 1]) beam(m, [s * (W - 0.09), F + 0.2, e * DOOR.z + dz * (DOOR.half + 0.07)], [s * (W - 0.09), 2.35, e * DOOR.z + dz * (DOOR.half + 0.07)], 0.032, 0.032, C.brass);
    }
    m.surf = SURF.varnish;
  }

  // ── The tables and the chairs ───────────────────────────────────────────
  for (const b of BAYS) for (const s of [-1, 1]) table(m, lit, s, b);
  for (let k = 0; k < SEATS; k++) {
    const p = seatOf(k);
    chair(m, art, p.x, p.z, p.yaw !== 0 ? -1 : 1);
  }
  return { m, lit };
}

// A table by the window of bay b, on side s: a cloth to the floor's edge, and
// the dinner laid on it: plates, napkins, cups, glasses, a silver pot, and a
// lamp with a pleated silk shade.
function table(m, lit, s, b) {
  const x0 = 0.56; // the aisle edge, from the middle
  const x1 = W - 0.01;
  const cx = s * (x0 + x1) / 2;
  const hx = (x1 - x0) / 2;
  const hz = 0.32;
  const top = F + 0.74;
  occlude(cx, F + 0.5, b, hx, top + 0.01, hz + 0.01);
  occlude(cx, F, b, 0.05, F + 0.5, 0.05);
  m.surf = SURF.varnish;
  cyl(m, s * 0.86, F + 0.37, b, 0.04, 0.04, 0.74, 'y', C.mahoganyDeep, 8);
  box(m, cx, top - 0.01, b, hx, 0.012, hz, 0, C.mahogany);
  m.surf = SURF.cloth;
  box(m, cx, top + 0.006, b, hx + 0.01, 0.006, hz + 0.01, 0, C.cloth);
  // the cloth's drop, on the three open sides
  box(m, s * (x0 - 0.004), top - 0.1, b, 0.006, 0.11, hz + 0.01, 0, C.cloth);
  for (const e of [-1, 1]) box(m, cx, top - 0.1, b + e * (hz + 0.004), hx + 0.01, 0.11, 0.006, 0, C.cloth);
  m.surf = SURF.paint;
  const y = top + 0.014;
  const tx = (u) => s * (x0 + u);
  for (const e of [-1, 1]) {
    // a plate, its gold rim, a folded napkin on it
    cyl(m, tx(0.14), y + 0.006, b + e * 0.17, 0.105, 0.09, 0.014, 'y', C.china, 18);
    cyl(m, tx(0.14), y + 0.014, b + e * 0.17, 0.07, 0.07, 0.006, 'y', lin(0xf6f0e2), 16);
    m.surf = SURF.steel;
    cyl(m, tx(0.14), y + 0.0135, b + e * 0.17, 0.103, 0.103, 0.003, 'y', C.gold, 18);
    m.surf = SURF.cloth;
    box(m, tx(0.14), y + 0.03, b + e * 0.17, 0.035, 0.012, 0.05, 0, C.cloth);
    m.surf = SURF.paint;
    // a cup on its saucer
    cyl(m, tx(0.42), y + 0.004, b + e * 0.2, 0.06, 0.05, 0.008, 'y', C.china, 14);
    lathe(m, [[0.0, 0], [0.032, 0.002], [0.045, 0.04], [0.048, 0.05], [0.044, 0.05], [0.04, 0.038], [0.0, 0.01]], tx(0.42), y + 0.008, b + e * 0.2, C.china, 14);
    // a glass of wine
    m.surf = SURF.glass;
    lathe(m, [[0.0, 0], [0.032, 0], [0.006, 0.006], [0.006, 0.07], [0.034, 0.11], [0.036, 0.17], [0.03, 0.18], [0.0, 0.18]], tx(0.3), y, b + e * 0.1, lin(0xc9d6d8), 12);
    lathe(m, [[0.0, 0.1], [0.033, 0.11], [0.033, 0.14], [0.0, 0.14]], tx(0.3), y, b + e * 0.1, C.wine, 12);
    m.surf = SURF.steel;
    // knife and fork, silver
    for (const dz of [-0.13, 0.13]) beam(m, [tx(0.04), y + 0.004, b + e * 0.17 + dz * 0.2], [tx(0.2), y + 0.004, b + e * 0.17 + dz * 0.2], 0.012, 0.004, C.silver);
    m.surf = SURF.paint;
  }
  // a silver teapot
  m.surf = SURF.steel;
  lathe(m, [[0.0, 0], [0.05, 0.004], [0.075, 0.04], [0.07, 0.08], [0.04, 0.105], [0.02, 0.115], [0.0, 0.118]], tx(0.3), y, b, C.silver, 14);
  cyl(m, tx(0.3), y + 0.13, b, 0.014, 0.014, 0.025, 'y', C.black, 6);
  beam(m, [tx(0.3), y + 0.04, b + 0.07], [tx(0.3), y + 0.1, b + 0.13], 0.014, 0.014, C.silver);
  beam(m, [tx(0.3) + s * 0.07, y + 0.03, b], [tx(0.3) + s * 0.09, y + 0.09, b], 0.012, 0.03, C.black);
  // the lamp: a brass foot and stem, the shade lit inside
  lathe(m, [[0.0, 0], [0.065, 0.004], [0.065, 0.014], [0.03, 0.03], [0.014, 0.08], [0.028, 0.12], [0.012, 0.17], [0.01, 0.24], [0.0, 0.24]], tx(0.49), y, b, C.brass, 12);
  const shade = new THREE.CylinderGeometry(0.07, 0.125, 0.15, 14, 1, true);
  _m.makeTranslation(tx(0.49), y + 0.3, b);
  lit.add(shade, _m, (p, n, out) => out.copy(C.lampGlow).multiplyScalar(0.8 + 0.2 * (p.y + 0.075) / 0.15));
  bakeLamps.push({ x: tx(0.49), y: y + 0.3, z: b, power: 0.62, soft: 0.05, range: 2.2, reach: 0.15, shade: true });
  m.surf = SURF.steel;
  cyl(m, tx(0.49), y + 0.38, b, 0.012, 0.012, 0.05, 'y', C.brass, 6);
  // the fringe of the shade, gilt
  cyl(m, tx(0.49), y + 0.226, b, 0.126, 0.126, 0.008, 'y', C.gold, 14, true);
}

// A winged armchair facing `f` (1: +z, -1: -z), its seat in the middle of
// x, z: mahogany legs and a frame, a seat and a tufted back in red velvet, arms
// rolled over, a wing at each side of the back, a cream cover at its head.
function chair(m, art, x, z, f) {
  const put = (lx, ly, lz) => [x + f * lx, F + ly, z + f * lz];
  const yaw = f > 0 ? 0 : Math.PI;
  const p = (lx, ly, lz) => put(lx, ly, lz);
  // (the seat, with its arms, and the back: boxes either way round)
  const blk = (lx, y0, lz, hx, y1, hz) => occlude(x + f * lx, F + y0, z + f * lz, hx, F + y1, hz);
  blk(0, 0.1, 0.03, 0.33, 0.6, 0.27);
  blk(0, 0.4, -0.25, 0.3, 1.12, 0.1);

  m.surf = SURF.varnish;
  // the frame: a seat rail, four turned legs on brass castors, the back's frame
  box(m, ...p(0, 0.2, 0), 0.28, 0.1, 0.25, yaw, C.mahogany);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cyl(m, ...p(sx * 0.24, 0.07, sz * 0.2), 0.03, 0.022, 0.14, 'y', C.mahoganyDeep, 8);
      m.surf = SURF.steel;
      cyl(m, ...p(sx * 0.24, 0.014, sz * 0.2), 0.022, 0.022, 0.028, 'y', C.brass, 8);
      m.surf = SURF.varnish;
    }
  }
  box(m, ...p(0, 0.76, -0.305), 0.27, 0.36, 0.02, yaw, C.mahogany);
  box(m, ...p(0, 1.12, -0.29), 0.28, 0.03, 0.035, yaw, C.mahogany);
  for (const sx of [-1, 1]) {
    // the arms: a post under a roll of velvet, a gilt stud at its end
    box(m, ...p(sx * 0.285, 0.36, 0.1), 0.02, 0.17, 0.02, yaw, C.mahogany);
    box(m, ...p(sx * 0.285, 0.36, -0.15), 0.02, 0.17, 0.02, yaw, C.mahogany);
  }
  m.surf = SURF.velvet;
  const vel = velvetColour(C.velvet, C.velvetDeep);
  const plain = colorOf(C.velvet);
  // the seat (a cushion), the back (tufted), the wings, the arm rolls
  pillow(m, ...p(0, 0.375, 0.03), 0.54, 0.15, 0.5, 0.06, plain, null, yaw);
  // (the back's front is its +z in its own frame; turned with the chair)
  pillow(m, ...p(0, 0.77, -0.235), 0.5, 0.66, 0.13, 0.05, vel, tuftBack, yaw);
  for (const sx of [-1, 1]) {
    pillow(m, ...p(sx * 0.285, 0.88, -0.15), 0.07, 0.46, 0.26, 0.032, plain, null, yaw);
    cyl(m, ...p(sx * 0.285, 0.56, 0.03), 0.042, 0.042, 0.42, 'z', C.velvet, 10);
    m.surf = SURF.steel;
    cyl(m, ...p(sx * 0.285, 0.56, 0.245), 0.03, 0.03, 0.012, 'z', C.gold, 8);
    m.surf = SURF.velvet;
  }
  // the cover over the head: linen, with a drawn-thread border, a scalloped hem and a wreath
  const zc = z - f * 0.162;
  pic(m, SURF.art, [x - f * 0.15, F + 0.84, zc], [x + f * 0.15, F + 0.84, zc], [x + f * 0.15, F + 1.14, zc], [x - f * 0.15, F + 1.14, zc], art.rects.lace);
  m.surf = SURF.varnish;
}

// ── What it's drawn with, and what comes of it ───────────────────────────────

let material = null;
let pictures = null;
// What is drawn: the saloon's faces and its lamps, and the material they're
// drawn with; the light is baked into the faces (bake.js) a little at a time,
// so this is a promise.
export async function build() {
  pictures ??= { inlay: inlayAtlas(), art: artAtlas(), carpet: carpetTexture() };
  const { m, lit } = saloon(pictures.inlay, pictures.art);
  const geometry = m.build();
  const baker = createBaker({
    boxes: occluders,
    lamps: bakeLamps,
    shell: { half: W, floor: F, top: CROWN + 0.1, end: BODY - 0.04, windows: { centres: BAYS, width: BAY_HALF * 2, sill: SILL, head: HEAD } },
  });
  const steps = bakeSteps(baker, geometry, false, 2000);
  for (let done = false; !done; ) {
    const t0 = performance.now();
    while (performance.now() - t0 < 6) if ((done = steps.next().done)) break;
    if (!done) await new Promise((r) => setTimeout(r));
  }
  // (what it's made of: scans of real mahogany and velvet for the grain and the nap, which
  // take three of a shader's 16 texture units each, and the rest drawn: paint.js)
  material ??= createBuildingMaterial({
    saloon: { inlay: pictures.inlay.texture, art: pictures.art.texture, carpet: pictures.carpet, carpetMetres: CARPET_M },
    photos: { mahogany: photo('dark_wood', 2), velvet: photo('velour_velvet', 0.28) },
  });
  return { geometry, lit: lit.build(), material };
}
