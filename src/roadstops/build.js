// What a roadside stop looks like, made in code like everything else.
//
// A gas station: a slab of tarmac off the road, its sides sloping down to the
// ground; a canopy on steel posts over two islands of pumps, lit from under
// at night; a store of painted block behind, a glass front the length of it
// and shelves and coolers inside; the restroom on the end of it, its own
// steel door to the lot with the little man on a plate beside it; an air
// pump, an ice chest, a dumpster round the side; and the price sign tall by
// the road.
//
// A motel: a row of rooms under one roof, a covered walk along their doors,
// a number on each door, a lamp by it, curtains drawn in the window and an
// air conditioner under it; the office on the end with its window lit; the
// restroom beside the office; bays painted on the lot, nose in to the rooms;
// ice and soda machines under the walk; the sign by the road, its name over
// MOTEL in red neon and VACANCY in green.
//
// The restroom is the same at both (plan.js): tiled to shoulder height, a
// checked floor, three stalls along the back wall with what's been written
// inside their doors, two urinals, two sinks under a mirror, a hand dryer, a
// bin; a strip light in the ceiling. Its door and the stalls' doors swing
// (index.js moves them), and the feet of whoever is in a stall are under its
// partition (`neighbour`, put in a stall and shown by index.js).
//
// Everything is made in the lot's frame (+z toward the road, y up from its
// top) and the object put in the world there: nothing big goes to the
// graphics card.
//
//   buildStop(site, ground, materials) -> { object, solids, blockers, lights,
//     door, stalls, neighbour, feet, hand, signs, textures, owned }
//     blockers   boxes the camera doesn't look through ({ inv, half })
//     lights     lamps, as the game's light sources want them (in the world),
//                each with `base`, its power at night
//     door       the restroom door's hinge (a Group: turn it to swing it);
//                stalls: [{ k, pivot, door, tag }] the stalls' doors likewise
//     signs      the signs' materials, to light up after dark
//     textures, owned   what to throw away with it
//   materials: { out (the building material), inside (lit from within),
//     glow, sign(texture) -> a material for a sign }
//   ground(x, z) -> the ground's height in the world

import * as THREE from 'three';
import { Mesher } from '../build/geometry.js';
import { quad } from '../build/faces.js';
import { SURF } from '../build/surfaces.js';
import { layout } from '../build/font.js';
import { toWorld } from '../world/frame.js';
import { mulberry32 } from '../noise.js';
import * as P from './plan.js';
import { brandOf, priceSign, motelSign, board, restroomPlate, graffiti } from './signs.js';

const col = (hex) => new THREE.Color(hex);
const css = (s) => new THREE.Color(s);
const PAL = {
  tarmac: col(0x3b3c3e),
  skirt: col(0x5c5448),
  line: col(0xe6e2d6),
  yellow: col(0xe8c22a),
  concrete: col(0xb9b5ab),
  steel: col(0xc6cacd),
  dark: col(0x2a2c2e),
  glass: col(0x2c4552),
  frame: col(0x3a3d40),
  roof: col(0x77797b),
  block: col(0xe6dcc4),
  door: col(0x6f7f8a),
  // inside the restroom
  tile: col(0xb8d0c9),
  tileDark: col(0x9fbab2),
  paint: col(0xe9e3d1),
  floorA: col(0x8b908c),
  floorB: col(0xd6d5ca),
  ceiling: col(0xf0efe9),
  partition: col(0x9db7b0),
  porcelain: col(0xf4f4ef),
  chrome: col(0xd2d6da),
  black: col(0x151515),
  mirror: col(0x9aa7ad),
  counter: col(0xcfc7b6),
  // inside the store and the office
  shelf: col(0xd8d4cc),
  floorShop: col(0xe0ddd2),
  goods: [col(0xd33a2c), col(0x2f6db5), col(0xf2c230), col(0x3b9a4b), col(0xf08a1c), col(0x8c3fa8), col(0xeeeeee)],
  // the motel's walls, by its brand: a pastel of its colour
  rooms: [col(0xe7c9a6), col(0xbfd8cf), col(0xe6d39c), col(0xd8c0d8), col(0xc7d6e8), col(0xe8bfb2)],
  roomDoor: [col(0xb03a2e), col(0x2e6aa8), col(0x2f7d4a), col(0xd08a24), col(0x7a3a8a), col(0x1f7a80)],
};
const LIFT = 0.012; // m a sign or a painted line stands off what it's on

// ── A kit: faces, boxes and drums added to one mesh ─────────────────────────
class Kit {
  constructor(surf = SURF.plain) {
    this.m = new Mesher();
    this.m.surf = surf;
  }
  // A flat face through three or four corners [x, y, z], in order round it
  // (anticlockwise seen from the side it faces): build/faces.js's, of `surf`.
  face(pts, color, surf = this.m.surf) {
    const m = this.m;
    const was = m.surf;
    m.surf = surf;
    quad(m, pts[0], pts[1], pts[2], pts[3] ?? pts[2], color);
    m.surf = was;
  }
  box(x0, y0, z0, x1, y1, z1, color, surf = this.m.surf, bottom = false) {
    this.face([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], color, surf);
    if (bottom) this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], color, surf);
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color, surf);
    this.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], color, surf);
    this.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], color, surf);
    this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], color, surf);
  }
  // An upright drum: radius r (rb at its foot), from y0 to y0 + h, at (x, z).
  drum(x, y0, z, r, h, color, surf = this.m.surf, seg = 14, rb = r) {
    const g = new THREE.CylinderGeometry(r, rb, h, seg, 1, false);
    this.m.add(g, new THREE.Matrix4().makeTranslation(x, y0 + h / 2, z), () => color, null, surf);
  }
  // A drum lying along x or z.
  rod(axis, x, y, z, r, len, color, surf = this.m.surf, seg = 10) {
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false);
    const mx = new THREE.Matrix4().makeRotationZ(axis === 'x' ? Math.PI / 2 : 0);
    if (axis === 'z') mx.makeRotationX(Math.PI / 2);
    mx.setPosition(x, y, z);
    this.m.add(g, mx, () => color, null, surf);
  }
  mesh(material, shadow = true) {
    if (this.m.empty) return null;
    const mesh = new THREE.Mesh(this.m.build(), material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    return mesh;
  }
}

// Letters made of little squares, centred on (cx, cy) on a face at z facing
// +z (or, `back`, facing -z), each square `size` m.
function letters(k, text, cx, cy, z, size, color, back = false) {
  const { width, height, dots } = layout(text);
  const sx = back ? -1 : 1;
  for (const [i, j] of dots) {
    const u = cx + sx * (i - width / 2) * size;
    const v = cy + (height / 2 - j) * size;
    const q = [
      [u, v - size, z],
      [u + sx * size, v - size, z],
      [u + sx * size, v, z],
      [u, v, z],
    ];
    k.face(back ? [...q].reverse() : q, color);
  }
}

// A sign: a plane w by h at (x, y, z) facing yaw (0: +z), with a texture.
function signPlane(material, w, h, x, y, z, yaw = 0) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  return mesh;
}

// ── Solids ──────────────────────────────────────────────────────────────────
// Each a capsule in the lot's frame, measured up from its top; put into the
// world at the end.
const wall = (out, ax, az, bx, bz, h, r = 0.13) => out.push({ ax, az, bx, bz, r, topA: h, topB: h, bottom: 0 });
// a rectangle's four walls
function walls(out, x0, z0, x1, z1, h, r) {
  wall(out, x0, z0, x1, z0, h, r);
  wall(out, x1, z0, x1, z1, h, r);
  wall(out, x1, z1, x0, z1, h, r);
  wall(out, x0, z1, x0, z0, h, r);
}
// A box the camera doesn't look through: its middle, half sizes, in the lot's frame.
const blocker = (out, x0, y0, z0, x1, y1, z1) => out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], yaw: 0 });

// The slab as solids you stand on, and its sloping sides down to the ground.
function slabSolids(out, site, LOT, g, top) {
  const [x0, z0, x1, z1] = LOT;
  const rise = top - site.low;
  const rows = Math.round((x1 - x0) / 3.6);
  const R = (x1 - x0) / rows / 2;
  for (let i = 0; i < rows; i++) out.push({ ax: x0 + R * (2 * i + 1), az: z0 + R, bx: x0 + R * (2 * i + 1), bz: z1 - R, r: R + 0.05, topA: 0, topB: 0, bottom: -rise - 1, surface: 'tarmac' });
  for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const along = u ? [z0, z1] : [x0, x1];
    for (let t = along[0] + 0.6; t <= along[1] - 0.6; t += 1.2) {
      const ax = u ? (u > 0 ? x1 : x0) - u * 0.3 : t;
      const az = v ? (v > 0 ? z1 : z0) - v * 0.3 : t;
      const bx = u ? ax + u * (P.SKIRT + 0.3) : t;
      const bz = v ? az + v * (P.SKIRT + 0.3) : t;
      out.push({ ax, az, bx, bz, r: 0.6, topA: 0, topB: Math.min(0, g(bx, bz) - top), bottom: -rise - 1, surface: 'tarmac' });
    }
  }
}

// The slab: its top, and its sides sloping to the ground.
function slab(k, LOT, g, top) {
  const [x0, z0, x1, z1] = LOT;
  k.face([[x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0]], PAL.tarmac, SURF.asphalt);
  const ring = [];
  const N = 12;
  for (let i = 0; i < N; i++) ring.push([x0 + ((x1 - x0) * i) / N, z0, 0, -1]);
  for (let i = 0; i < N; i++) ring.push([x1, z0 + ((z1 - z0) * i) / N, 1, 0]);
  for (let i = 0; i < N; i++) ring.push([x1 - ((x1 - x0) * i) / N, z1, 0, 1]);
  for (let i = 0; i < N; i++) ring.push([x0, z1 - ((z1 - z0) * i) / N, -1, 0]);
  const foot = (p) => {
    const ox = p[2] || (p[0] === x0 ? -1 : p[0] === x1 ? 1 : 0);
    const oz = p[3] || (p[1] === z0 ? -1 : p[1] === z1 ? 1 : 0);
    const u = p[0] + ox * P.SKIRT;
    const v = p[1] + oz * P.SKIRT;
    return [u, Math.min(g(u, v), top) - 0.25 - top, v];
  };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    k.face([[a[0], 0, a[1]], foot(a), foot(b), [b[0], 0, b[1]]], PAL.skirt, SURF.earth);
  }
}
// A painted line on the lot, from (ax, az) to (bx, bz), w wide.
function paint(k, ax, az, bx, bz, w = 0.12, color = PAL.line) {
  const dx = bx - ax;
  const dz = bz - az;
  const l = Math.hypot(dx, dz) || 1;
  const nx = (-dz / l) * (w / 2);
  const nz = (dx / l) * (w / 2);
  const y = LIFT;
  k.face([[ax - nx, y, az - nz], [bx - nx, y, bz - nz], [bx + nx, y, bz + nz], [ax + nx, y, az + nz]].reverse(), color, SURF.plain);
}

// ── The restroom ────────────────────────────────────────────────────────────
// Its walls outside and in, its door, the stalls and what's in them. At (R.x,
// R.z) in the lot's frame, the inside of its front wall's left end.
function restroom(kind, out, inn, glow, solids, blockers, signMat, textures, owned, seed, outsideColor) {
  const { W, D, H, T } = P.RESTROOM;
  const R = P.roomOf(kind);
  const X = (u) => R.x + u;
  const Z = (v) => R.z + v;
  const rng = mulberry32(seed);
  // ── outside: the block, its flat roof, the door's frame
  const ox0 = X(-T);
  const ox1 = X(W + T);
  const oz0 = Z(-D - T);
  const oz1 = Z(T);
  const HO = H + 0.45; // the outside walls stand over the ceiling
  // back and sides
  out.box(ox0, 0, oz0, ox1, HO, oz0 + T, outsideColor, SURF.paint);
  out.box(ox0, 0, oz0, ox0 + T, HO, oz1, outsideColor, SURF.paint);
  out.box(ox1 - T, 0, oz0, ox1, HO, oz1, outsideColor, SURF.paint);
  // the front, round the door
  out.box(ox0, 0, oz1 - T, X(P.DOOR.u0), HO, oz1, outsideColor, SURF.paint);
  out.box(X(P.DOOR.u1), 0, oz1 - T, ox1, HO, oz1, outsideColor, SURF.paint);
  out.box(X(P.DOOR.u0), P.DOOR.h, oz1 - T, X(P.DOOR.u1), HO, oz1, outsideColor, SURF.paint);
  // the roof, a little over the walls
  out.box(ox0 - 0.15, HO, oz0 - 0.15, ox1 + 0.15, HO + 0.18, oz1 + 0.3, PAL.roof, SURF.tin);
  // a steel frame round the door
  out.box(X(P.DOOR.u0) - 0.06, 0, oz1 - 0.02, X(P.DOOR.u0), P.DOOR.h + 0.06, oz1 + 0.04, PAL.frame, SURF.steel);
  out.box(X(P.DOOR.u1), 0, oz1 - 0.02, X(P.DOOR.u1) + 0.06, P.DOOR.h + 0.06, oz1 + 0.04, PAL.frame, SURF.steel);
  out.box(X(P.DOOR.u0) - 0.06, P.DOOR.h, oz1 - 0.02, X(P.DOOR.u1) + 0.06, P.DOOR.h + 0.06, oz1 + 0.04, PAL.frame, SURF.steel);
  // the plate by the door, and a lamp over it
  const plate = restroomPlate();
  textures.push(plate);
  const plateMat = signMat(plate);
  const signs = [plateMat];
  const plateMesh = signPlane(plateMat, 0.32, 0.48, X(P.DOOR.u1 + 0.45), 1.55, oz1 + LIFT + 0.01);
  glow.box(X((P.DOOR.u0 + P.DOOR.u1) / 2) - 0.18, P.DOOR.h + 0.2, oz1, X((P.DOOR.u0 + P.DOOR.u1) / 2) + 0.18, P.DOOR.h + 0.34, oz1 + 0.16, col(0xfff1c8));
  // solids: its walls, the door's gap left open (the door swings in out of the way)
  wall(solids, ox0 + T / 2, oz0 + T / 2, ox1 - T / 2, oz0 + T / 2, HO);
  wall(solids, ox0 + T / 2, oz0 + T / 2, ox0 + T / 2, oz1 - T / 2, HO);
  wall(solids, ox1 - T / 2, oz0 + T / 2, ox1 - T / 2, oz1 - T / 2, HO);
  wall(solids, ox0 + T / 2, oz1 - T / 2, X(P.DOOR.u0) - 0.1, oz1 - T / 2, HO);
  wall(solids, X(P.DOOR.u1) + 0.1, oz1 - T / 2, ox1 - T / 2, oz1 - T / 2, HO);
  // the camera keeps out of its walls and under its ceiling
  blocker(blockers, ox0, 0, oz0, ox1, HO + 0.2, oz0 + T);
  blocker(blockers, ox0, 0, oz0, ox0 + T, HO + 0.2, oz1);
  blocker(blockers, ox1 - T, 0, oz0, ox1, HO + 0.2, oz1);
  blocker(blockers, ox0, 0, oz1 - T, X(P.DOOR.u0), HO + 0.2, oz1);
  blocker(blockers, X(P.DOOR.u1), 0, oz1 - T, ox1, HO + 0.2, oz1);
  blocker(blockers, X(P.DOOR.u0), P.DOOR.h, oz1 - T, X(P.DOOR.u1), HO + 0.2, oz1);
  blocker(blockers, ox0, H, oz0, ox1, HO + 0.2, oz1);

  // ── inside: the floor, tiled in checks
  const F = 0.02;
  const tile = 0.3;
  for (let u = 0; u < W - 1e-6; u += tile) {
    for (let v = 0; v > -D + 1e-6; v -= tile) {
      const c = (Math.round(u / tile) + Math.round(-v / tile)) % 2 ? PAL.floorA : PAL.floorB;
      const u1 = Math.min(W, u + tile);
      const v1 = Math.max(-D, v - tile);
      inn.face([[X(u), F, Z(v1)], [X(u), F, Z(v)], [X(u1), F, Z(v)], [X(u1), F, Z(v1)]], c);
    }
  }
  // the walls: tile to shoulder height, a darker band, paint over; the ceiling
  const TILE_H = 1.3;
  const wallIn = (pts) => {
    // pts: the wall's two ends at the floor [u, v], in order so it faces in
    const [[ua, va], [ub, vb]] = pts;
    const seg = (y0, y1, c) => inn.face([[X(ua), y0, Z(va)], [X(ub), y0, Z(vb)], [X(ub), y1, Z(vb)], [X(ua), y1, Z(va)]], c);
    seg(0, TILE_H - 0.08, PAL.tile);
    seg(TILE_H - 0.08, TILE_H, PAL.tileDark);
    seg(TILE_H, H, PAL.paint);
  };
  wallIn([[0, -D], [W, -D]]);
  wallIn([[W, -D], [W, 0]]);
  wallIn([[0, 0], [0, -D]]);
  // the front, round the door
  wallIn([[W, 0], [P.DOOR.u1, 0]]);
  wallIn([[P.DOOR.u0, 0], [0, 0]]);
  inn.face([[X(P.DOOR.u1), P.DOOR.h, Z(0)], [X(P.DOOR.u0), P.DOOR.h, Z(0)], [X(P.DOOR.u0), H, Z(0)], [X(P.DOOR.u1), H, Z(0)]], PAL.paint);
  inn.face([[X(0), H, Z(0)], [X(W), H, Z(0)], [X(W), H, Z(-D)], [X(0), H, Z(-D)]], PAL.ceiling);
  // the strip light
  glow.box(X(W / 2 - 1.1), H - 0.06, Z(-D / 2 - 0.18), X(W / 2 + 1.1), H - 0.01, Z(-D / 2 + 0.18), col(0xf4f8ff));
  glow.box(X(W / 2 - 0.6), H - 0.06, Z(-1.2 - 0.12), X(W / 2 + 0.6), H - 0.01, Z(-1.2 + 0.12), col(0xf4f8ff));

  // ── the stalls
  const S = P.STALLS;
  const v0 = -D;
  const v1 = P.STALL_FRONT;
  for (let i = 0; i <= S.n; i++) {
    const u = P.STALL_U0 + i * S.w;
    if (i < S.n) {
      // (the last partition is the right-hand wall)
      inn.box(X(u) - 0.015, S.gap, Z(v0), X(u) + 0.015, S.top, Z(v1), PAL.partition);
      // its foot and its bracket to the floor
      inn.box(X(u) - 0.03, 0, Z(v1) - 0.06, X(u) + 0.03, S.gap, Z(v1) + 0.0, PAL.chrome);
    }
  }
  // the fronts: a pilaster either side of each door, the door's own mesh apart
  const stalls = [];
  for (let k = 0; k < S.n; k++) {
    const u0 = P.STALL_U0 + k * S.w;
    const uc = P.stallU(k);
    const du0 = uc - S.door / 2;
    const du1 = uc + S.door / 2;
    inn.box(X(u0) + 0.015, 0.0, Z(v1) - 0.02, X(du0) - 0.005, S.top, Z(v1) + 0.02, PAL.partition);
    inn.box(X(du1) + 0.005, 0.0, Z(v1) - 0.02, X(u0 + S.w) - 0.015, S.top, Z(v1) + 0.02, PAL.partition);
    inn.box(X(du0) - 0.01, S.top - 0.04, Z(v1) - 0.03, X(du1) + 0.01, S.top, Z(v1) + 0.03, PAL.chrome);
    // the toilet: its bowl, its seat, the pipe and the handle on the wall
    const tv = v0 + P.TOILET.out;
    inn.drum(X(uc), 0, Z(tv), 0.19, P.TOILET.seat - 0.05, PAL.porcelain, SURF.plain, 16, 0.14);
    inn.box(X(uc) - 0.17, 0.05, Z(v0), X(uc) + 0.17, 0.4, Z(v0 + 0.12), PAL.porcelain);
    inn.drum(X(uc), P.TOILET.seat - 0.05, Z(tv), 0.205, 0.035, PAL.black, SURF.plain, 18);
    inn.rod('y', X(uc), 0.62, Z(v0 + 0.06), 0.025, 0.5, PAL.chrome);
    inn.rod('z', X(uc), 0.42, Z(v0 + 0.1), 0.02, 0.18, PAL.chrome);
    inn.box(X(uc) - 0.1, 0.8, Z(v0) + 0.01, X(uc) + 0.1, 0.93, Z(v0 + 0.12), PAL.chrome);
    inn.rod('x', X(uc) + 0.12, 0.88, Z(v0 + 0.13), 0.012, 0.16, PAL.chrome);
    // the paper, in its box on the left partition
    const pu = u0 + 0.03;
    inn.box(X(pu), 0.68, Z(tv + 0.08), X(pu) + 0.12, 0.9, Z(tv + 0.32), PAL.chrome);
    inn.rod('x', X(pu) + 0.07, 0.68, Z(tv + 0.2), 0.05, 0.1, PAL.porcelain);
    // a hook on the back of the door is the door's
    const pivot = new THREE.Group();
    pivot.position.set(X(du0), 0, Z(v1));
    const dk = new Kit();
    dk.box(0, 0.3, -0.012, S.door, 1.85, 0.012, PAL.partition);
    dk.box(S.door - 0.1, 1.05, -0.05, S.door - 0.04, 1.11, -0.012, PAL.chrome); // the latch, inside
    dk.box(S.door - 0.1, 1.05, 0.012, S.door - 0.04, 1.11, 0.03, PAL.chrome); // and its knob outside
    const sign = new Kit();
    // the little window by the latch: red for taken, green for free
    sign.box(S.door - 0.13, 1.14, 0.012, S.door - 0.04, 1.19, 0.022, col(0xffffff));
    const doorMesh = dk.mesh(null);
    pivot.add(doorMesh);
    const tag = sign.mesh(null, false);
    pivot.add(tag);
    // what people have written inside it
    const wrote = graffiti(seed * 31 + k * 977);
    textures.push(wrote);
    const scrawlMat = new THREE.MeshStandardMaterial({ map: wrote, roughness: 0.8 });
    owned.push(scrawlMat);
    const scrawl = signPlane(scrawlMat, S.door - 0.04, 1.5, S.door / 2, 1.08, -0.014, Math.PI);
    pivot.add(scrawl);
    stalls.push({ k, pivot, door: doorMesh, tag, scrawl, open: 0 });
    // solid: the front of the stall, door and all (going in is the act key's)
    wall(solids, X(u0), Z(v1), X(u0 + S.w), Z(v1), S.top, 0.06);
  }
  // the partition at the left end of the row, and the stalls' partitions, as solids
  wall(solids, X(P.STALL_U0), Z(v0), X(P.STALL_U0), Z(v1), S.top, 0.05);

  // ── the urinals, a divider between them
  for (const u of P.URINALS) {
    inn.box(X(u) - 0.2, 0.5, Z(v0), X(u) + 0.2, 1.2, Z(v0 + 0.32), PAL.porcelain);
    inn.box(X(u) - 0.16, 0.56, Z(v0 + 0.32), X(u) + 0.16, 0.62, Z(v0 + 0.36), PAL.porcelain);
    inn.rod('y', X(u), 1.38, Z(v0 + 0.05), 0.02, 0.36, PAL.chrome);
    inn.box(X(u) - 0.06, 1.48, Z(v0) + 0.01, X(u) + 0.06, 1.56, Z(v0 + 0.1), PAL.chrome);
    wall(solids, X(u) - 0.12, Z(v0 + 0.2), X(u) + 0.12, Z(v0 + 0.2), 1.2, 0.18);
  }
  const mid = (P.URINALS[0] + P.URINALS[1]) / 2;
  inn.box(X(mid) - 0.015, 0.6, Z(v0), X(mid) + 0.015, 1.65, Z(v0 + 0.55), PAL.partition);

  // ── the sinks under the mirror, the soap, the dryer, the bin
  const cv0 = P.SINKS[1] - 0.55;
  const cv1 = P.SINKS[0] + 0.55;
  inn.box(X(0), 0.78, Z(cv0), X(0.56), 0.85, Z(cv1), PAL.counter);
  inn.box(X(0), 0.62, Z(cv0), X(0.5), 0.78, Z(cv1), PAL.counter);
  for (const v of P.SINKS) {
    inn.box(X(0.12), 0.851, Z(v) - 0.2, X(0.44), 0.852, Z(v) + 0.2, PAL.porcelain);
    inn.drum(X(0.29), 0.8, Z(v), 0.13, 0.055, col(0x5d6466), SURF.plain, 14);
    inn.box(X(0.04), 0.85, Z(v) - 0.03, X(0.12), 1.06, Z(v) + 0.03, PAL.chrome);
    inn.box(X(0.04), 1.0, Z(v) - 0.025, X(0.24), 1.05, Z(v) + 0.025, PAL.chrome);
    inn.box(X(0.01), 1.12, Z(v) + 0.32, X(0.12), 1.34, Z(v) + 0.44, col(0xe8e6de));
  }
  inn.box(X(0.005), 1.1, Z(cv0 + 0.1), X(0.02), 1.95, Z(cv1 - 0.1), PAL.mirror);
  wall(solids, X(0.28), Z(cv0), X(0.28), Z(cv1), 0.85, 0.28);
  // the hand dryer, on the inside of the front wall
  inn.box(X(P.DRYER.u) - 0.15, 1.05, Z(-0.24), X(P.DRYER.u) + 0.15, 1.35, Z(0), PAL.chrome);
  inn.box(X(P.DRYER.u) - 0.04, 1.0, Z(-0.2), X(P.DRYER.u) + 0.04, 1.05, Z(-0.12), PAL.dark);
  // the bin
  inn.drum(X(P.BIN.u), 0, Z(P.BIN.v), 0.2, 0.7, col(0x5b6a74), SURF.plain, 14);
  wall(solids, X(P.BIN.u), Z(P.BIN.v), X(P.BIN.u), Z(P.BIN.v) + 0.01, 0.7, 0.22);
  // a wet-floor sign left out, now and then
  if (rng() < 0.6) {
    const wu = 2.9 + rng() * 0.6;
    const wv = -2.4 - rng() * 1.2;
    const y = col(0xf2c230);
    inn.face([[X(wu - 0.15), 0, Z(wv - 0.12)], [X(wu + 0.15), 0, Z(wv - 0.12)], [X(wu + 0.12), 0.6, Z(wv)], [X(wu - 0.12), 0.6, Z(wv)]], y);
    inn.face([[X(wu + 0.15), 0, Z(wv + 0.12)], [X(wu - 0.15), 0, Z(wv + 0.12)], [X(wu - 0.12), 0.6, Z(wv)], [X(wu + 0.12), 0.6, Z(wv)]], y);
  }

  // ── its door: steel, swinging in on its hinge at u0
  const doorPivot = new THREE.Group();
  doorPivot.position.set(X(P.DOOR.u0), 0, Z(0) + T * 0.5);
  const dk = new Kit(SURF.steel);
  dk.box(0.02, 0.0, -0.025, P.DOOR.u1 - P.DOOR.u0 - 0.02, P.DOOR.h - 0.02, 0.025, PAL.door, SURF.paint);
  dk.box(P.DOOR.u1 - P.DOOR.u0 - 0.18, 0.98, 0.025, P.DOOR.u1 - P.DOOR.u0 - 0.06, 1.06, 0.06, PAL.chrome, SURF.steel);
  dk.box(0.08, 0.95, -0.06, P.DOOR.u1 - P.DOOR.u0 - 0.08, 1.0, -0.025, PAL.chrome, SURF.steel);
  return { plateMesh, signs, stalls, doorPivot, doorKit: dk };
}

// ── The one in the stall next to yours ──────────────────────────────────────
// All you see of him: his boots, his jeans round his ankles, his shins; and
// now and then a hand, under the partition, wanting something.
function neighbourModel() {
  const k = new Kit();
  const boot = col(0x4a3220);
  const jeans = col(0x34507a);
  const sock = col(0xdedad0);
  // (his feet well apart: from a seat next door, they're what shows under the partition)
  for (const s of [-1, 1]) {
    const x = s * 0.2;
    k.box(x - 0.055, 0, -0.06, x + 0.055, 0.1, 0.24, boot);
    k.box(x - 0.05, 0.1, -0.06, x + 0.05, 0.16, 0.06, sock);
    k.box(x - 0.05, 0.16, -0.09, x + 0.05, 0.5, 0.02, jeans);
  }
  // the jeans round his ankles, bunched
  k.box(-0.32, 0.02, -0.16, 0.32, 0.2, 0.1, jeans);
  k.box(-0.3, 0.03, 0.1, 0.3, 0.12, 0.17, col(0x2c4468));
  const feet = k.mesh(null, false);
  // the hand: a sleeve and a hand, palm up, reaching
  const h = new Kit();
  h.box(-0.05, -0.04, -0.3, 0.05, 0.04, 0.0, col(0x8a2a22)); // a flannel sleeve
  h.box(-0.045, -0.03, 0.0, 0.045, 0.01, 0.14, col(0xd8a888)); // the palm
  for (let f = 0; f < 4; f++) h.box(-0.04 + f * 0.022, -0.02, 0.14, -0.026 + f * 0.022, 0.0, 0.2 - Math.abs(f - 1.5) * 0.012, col(0xd8a888));
  h.box(0.04, -0.02, 0.04, 0.06, 0.0, 0.1, col(0xd8a888));
  const hand = h.mesh(null, false);
  return { feet, hand };
}

// ── A gas station ───────────────────────────────────────────────────────────
function gasStation(site, out, inn, glow, solids, blockers, add, signMat, textures, lights) {
  const G = P.GAS;
  const brand = brandOf(site);
  const band = css(brand.band);
  const trim = css(brand.trim);
  // the islands, their kerbs, the bollards at their ends
  for (const x of G.islands) {
    const I = G.island;
    out.box(x - I.w / 2, 0, I.z0, x + I.w / 2, I.up, I.z1, PAL.concrete, SURF.concrete);
    for (const z of [I.z0 + 0.15, I.z1 - 0.15]) out.drum(x, I.up, z, 0.08, 0.9, PAL.yellow, SURF.paint, 10);
    // the pumps: a cabinet, its face lit, a hose and a nozzle each side
    for (const z of G.pumps) {
      out.box(x - 0.45, I.up, z - 0.28, x + 0.45, I.up + 1.75, z + 0.28, col(0xf2f2ee), SURF.paint);
      out.box(x - 0.47, I.up + 1.6, z - 0.3, x + 0.47, I.up + 1.9, z + 0.3, band, SURF.paint);
      for (const s of [-1, 1]) {
        glow.box(x - 0.3, I.up + 1.12, z + s * 0.281, x + 0.3, I.up + 1.4, z + s * 0.282, col(0x9ad8ff));
        out.box(x - 0.36, I.up + 0.55, z + s * 0.28, x - 0.24, I.up + 0.9, z + s * 0.36, PAL.dark, SURF.steel);
        out.rod('y', x + 0.3, I.up + 0.62, z + s * 0.33, 0.02, 0.9, PAL.black);
      }
      solids.push({ ax: x, az: z - 0.1, bx: x, bz: z + 0.1, r: 0.48, topA: I.up + 1.9, topB: I.up + 1.9, bottom: 0 });
    }
    solids.push({ ax: x, az: I.z0 + 0.4, bx: x, bz: I.z1 - 0.4, r: I.w / 2, topA: I.up, topB: I.up, bottom: -0.3 });
  }
  // the canopy: posts, its deck, the fascia of its colours, lights under it
  const C = G.canopy;
  for (const x of G.islands) {
    for (const z of [G.island.z0 + 0.6, G.island.z1 - 0.6]) {
      out.box(x - 0.17, G.island.up, z - 0.17, x + 0.17, C.h, z + 0.17, PAL.steel, SURF.steel);
      solids.push({ ax: x, az: z, bx: x, bz: z + 0.01, r: 0.2, topA: C.h, topB: C.h, bottom: 0 });
    }
  }
  out.box(C.x0, C.h, C.z0, C.x1, C.h + C.deep, C.z1, col(0xf3f3ef), SURF.paint, true);
  out.box(C.x0 - 0.05, C.h + 0.15, C.z0 - 0.05, C.x1 + 0.05, C.h + C.deep - 0.15, C.z1 + 0.05, band, SURF.paint);
  out.box(C.x0 - 0.06, C.h + C.deep - 0.15, C.z0 - 0.06, C.x1 + 0.06, C.h + C.deep - 0.05, C.z1 + 0.06, trim, SURF.paint);
  for (const x of [-7, 0, 7]) for (const z of [3, 8.5]) glow.box(x - 0.9, C.h - 0.02, z - 0.35, x + 0.9, C.h - 0.005, z + 0.35, col(0xfdfcf4));
  const name = board(site.words, { bg: brand.band, ink: brand.ink, w: 1024, h: 128 });
  textures.push(name);
  const nameMat = signMat(name);
  add(signPlane(nameMat, 9, 1.0, 0, C.h + C.deep / 2, C.z1 + 0.06 + LIFT));
  add(signPlane(nameMat, 9, 1.0, 0, C.h + C.deep / 2, C.z0 - 0.06 - LIFT, Math.PI));
  for (const x of [-6, 6]) for (const z of [3.5, 8]) lights.push({ x, y: C.h - 0.3, z, color: [1, 0.97, 0.9], power: 22, range: 20 });
  blocker(blockers, C.x0, C.h, C.z0, C.x1, C.h + C.deep, C.z1);

  // the store: painted block, a glass front, a flat roof, a board over its door
  const S = G.store;
  const block = PAL.block;
  out.box(S.x0, 0, S.z0, S.x1, S.h, S.z0 + 0.25, block, SURF.paint);
  out.box(S.x0, 0, S.z0, S.x0 + 0.25, S.h, S.z1, block, SURF.paint);
  out.box(S.x1 - 0.25, 0, S.z0, S.x1, S.h, S.z1, block, SURF.paint);
  out.box(S.x0, 0, S.z1 - 0.25, S.x1, 0.6, S.z1, block, SURF.paint); // under the windows
  out.box(S.x0, 2.6, S.z1 - 0.25, S.x1, S.h, S.z1, block, SURF.paint); // over them
  for (let x = S.x0 + 0.25; x <= S.x1 - 0.2; x += (S.x1 - S.x0 - 0.5) / 6) out.box(x - 0.05, 0.6, S.z1 - 0.2, x + 0.05, 2.6, S.z1 - 0.05, PAL.frame, SURF.steel);
  out.face([[S.x0 + 0.25, 0.6, S.z1 - 0.12], [S.x1 - 0.25, 0.6, S.z1 - 0.12], [S.x1 - 0.25, 2.6, S.z1 - 0.12], [S.x0 + 0.25, 2.6, S.z1 - 0.12]], PAL.glass, SURF.glass);
  out.box(S.x0 - 0.2, S.h, S.z0 - 0.2, S.x1 + 0.2, S.h + 0.3, S.z1 + 0.4, PAL.roof, SURF.tin);
  out.box(S.x0 - 0.2, S.h - 0.6, S.z1 + 0.05, S.x1 + 0.2, S.h + 0.3, S.z1 + 0.4, band, SURF.paint);
  const mart = board('FOOD MART · COLD DRINKS', { bg: brand.band, ink: brand.ink, w: 1024, h: 96 });
  textures.push(mart);
  add(signPlane(signMat(mart), 10, 0.85, (S.x0 + S.x1) / 2, S.h - 0.15, S.z1 + 0.4 + LIFT));
  walls(solids, S.x0 + 0.12, S.z0 + 0.12, S.x1 - 0.12, S.z1 - 0.12, S.h + 0.3, 0.14);
  blocker(blockers, S.x0, 0, S.z0, S.x1, S.h + 0.3, S.z1);
  // inside, seen through the glass: shelves of goods, coolers along the back, the counter
  inn.face([[S.x0 + 0.25, 0.01, S.z0 + 0.25], [S.x0 + 0.25, 0.01, S.z1 - 0.25], [S.x1 - 0.25, 0.01, S.z1 - 0.25], [S.x1 - 0.25, 0.01, S.z0 + 0.25]], PAL.floorShop);
  inn.face([[S.x0 + 0.26, 0, S.z0 + 0.26], [S.x1 - 0.26, 0, S.z0 + 0.26], [S.x1 - 0.26, S.h, S.z0 + 0.26], [S.x0 + 0.26, S.h, S.z0 + 0.26]], PAL.paint);
  inn.face([[S.x0 + 0.25, S.h - 0.02, S.z1 - 0.25], [S.x1 - 0.25, S.h - 0.02, S.z1 - 0.25], [S.x1 - 0.25, S.h - 0.02, S.z0 + 0.25], [S.x0 + 0.25, S.h - 0.02, S.z0 + 0.25]], PAL.ceiling);
  for (let x = S.x0 + 1.2; x < S.x1 - 1.5; x += 1.6) glow.box(x, 0.2, S.z0 + 0.27, x + 1.4, 2.1, S.z0 + 0.3, col(0xcfe8f4));
  const rng = mulberry32(Math.floor(Math.abs(site.x * 7 + site.z * 13)) >>> 0);
  for (let row = 0; row < 3; row++) {
    const z = S.z0 + 2.4 + row * 1.9;
    inn.box(S.x0 + 2, 0, z - 0.35, S.x1 - 5, 1.5, z + 0.35, PAL.shelf);
    for (let x = S.x0 + 2.05; x < S.x1 - 5.1; x += 0.22) {
      for (const sh of [0.35, 0.8, 1.25]) {
        const c = PAL.goods[Math.floor(rng() * PAL.goods.length)];
        inn.box(x, sh, z + 0.35, x + 0.18, sh + 0.22 + rng() * 0.1, z + 0.38, c);
        inn.box(x, sh, z - 0.38, x + 0.18, sh + 0.22 + rng() * 0.1, z - 0.35, c);
      }
    }
  }
  inn.box(S.x1 - 4, 0, S.z1 - 2.6, S.x1 - 0.5, 1.0, S.z1 - 1.8, col(0x8a5a3a));
  glow.box(S.x1 - 2.2, 1.0, S.z1 - 2.5, S.x1 - 1.6, 1.4, S.z1 - 2.45, col(0x6ad06a));
  lights.push({ x: (S.x0 + S.x1) / 2, y: S.h - 0.5, z: (S.z0 + S.z1) / 2, color: [0.95, 0.98, 1], power: 6, range: 10, shadow: false });

  // round about: the air pump, the ice chest, the dumpster
  out.box(G.air.x - 0.3, 0, G.air.z - 0.2, G.air.x + 0.3, 1.3, G.air.z + 0.2, col(0xc8302a), SURF.paint);
  solids.push({ ax: G.air.x, az: G.air.z, bx: G.air.x, bz: G.air.z + 0.01, r: 0.35, topA: 1.3, topB: 1.3, bottom: 0 });
  out.box(G.ice.x - 0.9, 0, G.ice.z - 0.4, G.ice.x + 0.9, 1.2, G.ice.z + 0.4, col(0xf0f2f4), SURF.paint);
  const ice = board('ICE', { bg: '#f0f2f4', ink: '#1f5fb0', w: 256, h: 96 });
  textures.push(ice);
  add(signPlane(signMat(ice), 1.2, 0.45, G.ice.x, 0.8, G.ice.z + 0.4 + LIFT));
  solids.push({ ax: G.ice.x - 0.5, az: G.ice.z, bx: G.ice.x + 0.5, bz: G.ice.z, r: 0.45, topA: 1.2, topB: 1.2, bottom: 0 });
  out.box(G.dumpster.x - 1, 0, G.dumpster.z - 0.8, G.dumpster.x + 1, 1.4, G.dumpster.z + 0.8, col(0x2f5a3a), SURF.steel);
  solids.push({ ax: G.dumpster.x, az: G.dumpster.z - 0.3, bx: G.dumpster.x, bz: G.dumpster.z + 0.3, r: 1.05, topA: 1.4, topB: 1.4, bottom: 0 });
  // bays in front of the store
  for (let x = S.x0 + 1; x <= -2; x += 3) paint(out, x, S.z1 + 0.6, x, S.z1 + 5.4);
  // the price sign by the road
  const sg = G.sign;
  for (const s of [-1, 1]) out.box(sg.x + s * (sg.w / 2 - 0.3) - 0.12, -1.5, sg.z - 0.12, sg.x + s * (sg.w / 2 - 0.3) + 0.12, sg.h, sg.z + 0.12, PAL.steel, SURF.steel);
  out.box(sg.x - sg.w / 2 - 0.1, sg.h - sg.board - 0.1, sg.z - 0.2, sg.x + sg.w / 2 + 0.1, sg.h + 0.1, sg.z + 0.2, PAL.dark, SURF.steel);
  const prices = priceSign(site);
  textures.push(prices);
  const priceMat = signMat(prices);
  add(signPlane(priceMat, sg.w, sg.board, sg.x, sg.h - sg.board / 2, sg.z + 0.2 + LIFT));
  add(signPlane(priceMat, sg.w, sg.board, sg.x, sg.h - sg.board / 2, sg.z - 0.2 - LIFT, Math.PI));
  for (const s of [-1, 1]) solids.push({ ax: sg.x + s * (sg.w / 2 - 0.3), az: sg.z, bx: sg.x + s * (sg.w / 2 - 0.3), bz: sg.z + 0.01, r: 0.16, topA: sg.h, topB: sg.h, bottom: -2 });
  lights.push({ x: sg.x, y: sg.h - sg.board / 2, z: sg.z + 1.2, color: [1, 1, 1], power: 5, range: 9, shadow: false });
  return { signs: [nameMat, priceMat] };
}

// ── A motel ─────────────────────────────────────────────────────────────────
function motel(site, out, inn, glow, solids, blockers, add, signMat, textures, lights) {
  const M = P.MOTEL;
  const brand = brandOf(site);
  const hash = Math.abs(Math.floor(site.x * 3 + site.z * 5));
  const wallC = PAL.rooms[hash % PAL.rooms.length];
  const doorC = PAL.roomDoor[(hash >> 3) % PAL.roomDoor.length];
  const rng = mulberry32(hash >>> 0);
  const R = M.rooms;
  // the row of rooms
  out.box(R.x0, 0, R.z0, R.x1, R.h, R.z0 + 0.25, wallC, SURF.paint);
  out.box(R.x0, 0, R.z0, R.x0 + 0.25, R.h, R.z1, wallC, SURF.paint);
  out.box(R.x0, 0, R.z1 - 0.25, R.x1, R.h, R.z1, wallC, SURF.paint);
  // the walk: a step of concrete, posts, and the roof over the rooms and the walk
  out.box(R.x0, 0, R.z1, R.x1, 0.15, M.walk.z1, PAL.concrete, SURF.concrete);
  solids.push({ ax: R.x0 + 0.3, az: (R.z1 + M.walk.z1) / 2, bx: R.x1 - 0.3, bz: (R.z1 + M.walk.z1) / 2, r: (M.walk.z1 - R.z1) / 2, topA: 0.15, topB: 0.15, bottom: -0.3, surface: 'tarmac' });
  const w = (R.x1 - R.x0) / R.n;
  for (let i = 0; i <= R.n; i++) {
    const x = R.x0 + i * w;
    out.box(x - 0.08, 0.15, M.walk.z1 - 0.28, x + 0.08, M.walk.h, M.walk.z1 - 0.12, col(0xf2efe6), SURF.paint);
    solids.push({ ax: x, az: M.walk.z1 - 0.2, bx: x, bz: M.walk.z1 - 0.19, r: 0.12, topA: M.walk.h, topB: M.walk.h, bottom: 0 });
  }
  // a low pitched roof from the back of the rooms out over the walk, shingled
  const eave = M.walk.z1 + 0.25;
  const ridge = R.h + 1.1;
  out.face([[R.x0 - 0.3, ridge, R.z0 + 2.2], [R.x0 - 0.3, M.walk.h, eave], [R.x1 + 0.3, M.walk.h, eave], [R.x1 + 0.3, ridge, R.z0 + 2.2]], col(0x5a4a3c), SURF.shingle);
  out.face([[R.x1 + 0.3, ridge, R.z0 + 2.2], [R.x1 + 0.3, R.h, R.z0 - 0.3], [R.x0 - 0.3, R.h, R.z0 - 0.3], [R.x0 - 0.3, ridge, R.z0 + 2.2]], col(0x5a4a3c), SURF.shingle);
  // the gable ends, up under the roof
  out.face([[R.x0, R.h, R.z0], [R.x0, R.h, R.z1], [R.x0, ridge, R.z0 + 2.2]], wallC, SURF.paint);
  out.face([[R.x1, R.h, R.z1], [R.x1, R.h, R.z0], [R.x1, ridge, R.z0 + 2.2]], wallC, SURF.paint);
  out.face([[R.x0 - 0.3, M.walk.h - 0.02, R.z1], [R.x1 + 0.3, M.walk.h - 0.02, R.z1], [R.x1 + 0.3, M.walk.h - 0.02, eave], [R.x0 - 0.3, M.walk.h - 0.02, eave]], col(0xf2efe6), SURF.paint);
  // each room: its door, its number, a lamp, a window with the curtains drawn, an air conditioner
  const face = R.z1 + 0.01;
  for (let i = 0; i < R.n; i++) {
    const x = R.x0 + (i + 0.5) * w;
    out.box(x - 1.1, 0.15, face - 0.02, x - 0.15, 2.25, face + 0.04, doorC, SURF.paint);
    out.box(x - 0.32, 1.0, face + 0.04, x - 0.25, 1.06, face + 0.09, PAL.chrome, SURF.steel);
    letters(glow, String(i + 1), x - 0.62, 1.85, face + 0.05, 0.035, col(0xf1e3b0));
    glow.box(x - 0.05, 2.05, face, x + 0.07, 2.25, face + 0.12, col(0xffe2a0));
    const lit = rng() < 0.35;
    const tv = !lit && rng() < 0.25;
    (lit || tv ? glow : out).face([[x + 0.25, 1.0, face + 0.02], [x + 1.65, 1.0, face + 0.02], [x + 1.65, 2.05, face + 0.02], [x + 0.25, 2.05, face + 0.02]], lit ? col(0xf4c983) : tv ? col(0x6c8cd8) : col(0x7a5a4a), SURF.cloth);
    out.box(x + 0.2, 0.95, face, x + 1.7, 1.0, face + 0.08, col(0xf2efe6), SURF.paint);
    out.box(x + 0.5, 0.35, face, x + 1.4, 0.85, face + 0.5, col(0xcfccc4), SURF.steel);
    solids.push({ ax: x + 0.6, az: face + 0.25, bx: x + 1.3, bz: face + 0.25, r: 0.25, topA: 0.85, topB: 0.85, bottom: 0 });
    if (i % 2 === 0) lights.push({ x, y: M.walk.h - 0.2, z: R.z1 + 0.9, color: [1, 0.85, 0.6], power: 3, range: 7, shadow: false });
  }
  walls(solids, R.x0 + 0.12, R.z0 + 0.12, R.x1 - 0.12, R.z1 - 0.12, R.h, 0.14);
  blocker(blockers, R.x0, 0, R.z0, R.x1, ridge, R.z1);
  blocker(blockers, R.x0, M.walk.h, R.z1, R.x1, ridge, eave);
  // bays on the lot, nose in to the rooms
  for (let i = 0; i <= R.n; i++) paint(out, R.x0 + i * w, M.walk.z1 + 0.6, R.x0 + i * w, M.walk.z1 + 5.6);
  // the office: a glass front, a counter and the keys behind it, OFFICE over the door
  const O = M.office;
  out.box(O.x0, 0, O.z0, O.x1, O.h, O.z0 + 0.25, wallC, SURF.paint);
  out.box(O.x1 - 0.25, 0, O.z0, O.x1, O.h, O.z1, wallC, SURF.paint);
  out.box(O.x0, 0, O.z0, O.x0 + 0.25, O.h, O.z1, wallC, SURF.paint);
  out.box(O.x0, 0, O.z1 - 0.25, O.x1, 0.7, O.z1, wallC, SURF.paint);
  out.box(O.x0, 2.5, O.z1 - 0.25, O.x1, O.h, O.z1, wallC, SURF.paint);
  out.face([[O.x0 + 0.25, 0.7, O.z1 - 0.12], [O.x1 - 0.25, 0.7, O.z1 - 0.12], [O.x1 - 0.25, 2.5, O.z1 - 0.12], [O.x0 + 0.25, 2.5, O.z1 - 0.12]], PAL.glass, SURF.glass);
  out.box(O.x0 - 0.3, O.h, O.z0 - 0.3, O.x1 + 0.3, O.h + 0.25, O.z1 + 0.6, PAL.roof, SURF.tin);
  const office = board('OFFICE', { bg: brand.band, ink: brand.ink, w: 512, h: 128 });
  textures.push(office);
  add(signPlane(signMat(office), 3.2, 0.8, (O.x0 + O.x1) / 2, 3.05, O.z1 + LIFT));
  inn.face([[O.x0 + 0.25, 0.01, O.z0 + 0.25], [O.x0 + 0.25, 0.01, O.z1 - 0.25], [O.x1 - 0.25, 0.01, O.z1 - 0.25], [O.x1 - 0.25, 0.01, O.z0 + 0.25]], col(0x7a4a3a));
  inn.face([[O.x0 + 0.26, 0, O.z0 + 0.26], [O.x1 - 0.26, 0, O.z0 + 0.26], [O.x1 - 0.26, O.h, O.z0 + 0.26], [O.x0 + 0.26, O.h, O.z0 + 0.26]], col(0xc9b48a));
  inn.box(O.x0 + 1, 0, O.z0 + 3.2, O.x1 - 1, 1.1, O.z0 + 3.9, col(0x6a4a30));
  for (let k = 0; k < R.n; k++) inn.box(O.x0 + 2 + k * 0.5, 1.6, O.z0 + 0.27, O.x0 + 2.1 + k * 0.5, 1.75, O.z0 + 0.3, PAL.chrome);
  walls(solids, O.x0 + 0.12, O.z0 + 0.12, O.x1 - 0.12, O.z1 - 0.12, O.h, 0.14);
  blocker(blockers, O.x0, 0, O.z0, O.x1, O.h + 0.25, O.z1);
  lights.push({ x: (O.x0 + O.x1) / 2, y: O.h - 0.4, z: (O.z0 + O.z1) / 2, color: [1, 0.9, 0.7], power: 5, range: 9, shadow: false });
  // the machines under the walk: ice, and soda with its front lit
  const m = M.machines;
  out.box(m.x - 1.7, 0.15, m.z - 0.6, m.x - 0.7, 1.9, m.z, col(0xe8ecef), SURF.steel);
  glow.box(m.x - 0.55, 0.3, m.z + 0.0, m.x + 0.45, 1.85, m.z + 0.02, col(0xd83a2a));
  out.box(m.x - 0.6, 0.15, m.z - 0.65, m.x + 0.5, 1.9, m.z, col(0x8a1a12), SURF.steel);
  solids.push({ ax: m.x - 1.5, az: m.z - 0.3, bx: m.x + 0.3, bz: m.z - 0.3, r: 0.35, topA: 1.9, topB: 1.9, bottom: 0 });
  // the sign by the road
  const sg = M.sign;
  out.drum(sg.x, -1.5, sg.z, 0.2, sg.h + 1.5 - sg.board, PAL.steel, SURF.steel, 12);
  out.box(sg.x - sg.w / 2 - 0.15, sg.h - sg.board - 0.15, sg.z - 0.25, sg.x + sg.w / 2 + 0.15, sg.h + 0.15, sg.z + 0.25, PAL.dark, SURF.steel);
  const neon = motelSign(site);
  textures.push(neon);
  const neonMat = signMat(neon);
  add(signPlane(neonMat, sg.w, sg.board, sg.x, sg.h - sg.board / 2, sg.z + 0.25 + LIFT));
  add(signPlane(neonMat, sg.w, sg.board, sg.x, sg.h - sg.board / 2, sg.z - 0.25 - LIFT, Math.PI));
  solids.push({ ax: sg.x, az: sg.z, bx: sg.x, bz: sg.z + 0.01, r: 0.24, topA: sg.h - sg.board, topB: sg.h - sg.board, bottom: -2 });
  lights.push({ x: sg.x, y: sg.h - sg.board / 2, z: sg.z + 1.5, color: [1, 0.35, 0.3], power: 7, range: 12, shadow: false });
  // lamps on poles over the lot
  for (const x of [-14, 4]) {
    out.drum(x, 0, 6, 0.09, 6.5, PAL.steel, SURF.steel, 8);
    out.box(x - 0.3, 6.4, 5.7, x + 0.3, 6.6, 6.6, PAL.dark, SURF.steel);
    glow.box(x - 0.25, 6.38, 5.75, x + 0.25, 6.4, 6.55, col(0xffc070));
    solids.push({ ax: x, az: 6, bx: x, bz: 6.01, r: 0.12, topA: 6.5, topB: 6.5, bottom: 0 });
    lights.push({ x, y: 6.2, z: 6.1, color: [1, 0.72, 0.4], power: 26, range: 24 });
  }
  return { signs: [neonMat] };
}

// ── The whole stop ──────────────────────────────────────────────────────────
export function buildStop(site, ground, materials) {
  const top = site.top;
  const g = (u, v) => {
    const w = toWorld(site, u, v);
    return ground(w.x, w.z);
  };
  const out = new Kit(SURF.paint);
  const inn = new Kit();
  const glow = new Kit();
  const solids = [];
  const blockers = [];
  const lights = [];
  const textures = [];
  const extras = [];
  const add = (o) => extras.push(o);
  const LOT = site.plan[0];
  slab(out, LOT, g, top);
  slabSolids(solids, site, LOT, g, top);
  const seed = Math.floor(Math.abs(site.x * 17 + site.z * 29)) >>> 0;
  const kind = site.kind;
  const made = kind === 'gas' ? gasStation(site, out, inn, glow, solids, blockers, add, materials.sign, textures, lights) : motel(site, out, inn, glow, solids, blockers, add, materials.sign, textures, lights);
  const outsideColor = kind === 'gas' ? PAL.block : PAL.rooms[Math.abs(Math.floor(site.x * 3 + site.z * 5)) % PAL.rooms.length];
  const owned = []; // materials made here, to be thrown away with it
  const room = restroom(kind, out, inn, glow, solids, blockers, materials.sign, textures, owned, seed, outsideColor);
  const R = P.roomOf(kind);
  lights.push({ x: R.x + (P.DOOR.u0 + P.DOOR.u1) / 2, y: P.DOOR.h + 0.3, z: R.z + P.RESTROOM.T + 0.4, color: [1, 0.95, 0.8], power: 3, range: 7, shadow: false });

  const object = new THREE.Group();
  object.name = `roadstops: ${site.name}`;
  object.position.set(site.x, top, site.z);
  object.rotation.y = site.yaw;
  for (const [kit, mat, shadow] of [
    [out, materials.out, true],
    [inn, materials.inside, true],
    [glow, materials.glow, false],
  ]) {
    const mesh = kit.mesh(mat, shadow);
    if (mesh) object.add(mesh);
  }
  for (const e of extras) object.add(e);
  object.add(room.plateMesh);
  // the doors: the restroom's, and the stalls'
  const doorMesh = room.doorKit.mesh(materials.out);
  room.doorPivot.add(doorMesh);
  object.add(room.doorPivot);
  for (const st of room.stalls) {
    st.door.material = materials.inside;
    // (each its own: red while someone's in it, green while it's free)
    st.tag.material = new THREE.MeshBasicMaterial({ color: 0x3ec24a });
    owned.push(st.tag.material);
    object.add(st.pivot);
  }
  // whoever's in the stall next to yours (put in a stall by index.js)
  const nb = neighbourModel();
  nb.feet.material = materials.inside;
  nb.hand.material = materials.inside;
  const neighbour = new THREE.Group();
  neighbour.add(nb.feet, nb.hand);
  neighbour.visible = false;
  nb.hand.visible = false;
  object.add(neighbour);
  object.updateMatrixWorld(true);

  // the solids, blockers and lights, from the lot's frame into the world
  const w = { x: 0, z: 0 };
  for (const s of solids) {
    toWorld(site, s.ax, s.az, w);
    const ax = w.x;
    const az = w.z;
    toWorld(site, s.bx, s.bz, w);
    Object.assign(s, { ax, az, bx: w.x, bz: w.z, topA: s.topA + top, topB: s.topB + top, bottom: s.bottom + top });
  }
  // (as boxes the camera can't see through: core/geom.js rayBox)
  const boxes = blockers.map((b) => {
    const local = new THREE.Matrix4().makeTranslation(b.x, b.y, b.z);
    return { inv: object.matrixWorld.clone().multiply(local).invert(), half: b.half };
  });
  for (const l of lights) {
    toWorld(site, l.x, l.z, w);
    Object.assign(l, { x: w.x, z: w.z, y: l.y + top, base: l.power });
  }
  return { object, solids, blockers: boxes, lights, door: room.doorPivot, stalls: room.stalls, neighbour, feet: nb.feet, hand: nb.hand, signs: [...made.signs, ...room.signs], textures, owned };
}
