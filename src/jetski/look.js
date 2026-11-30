// What the jet ski rental and its skis look like, made in code like
// everything else: vertex-coloured boxes and quads gathered into one mesh
// each. Loaded when the first rental is about to be stood up (core/lazy.ts),
// so nothing here is on the way to a first look at the forest.
//
//   the dock    plank decking on posts, from the bank out over the water,
//               with cleats and a coil of line at the skis' slots
//   the shack   a little board shack behind the bank, tin roof sloping back,
//               a window with a counter facing the water, the rental's name
//               on a board over it, and life jackets on pegs beside it
//   the ski     a lofted hull, yellow over black, a seat, a handlebar
//               column and a windshield: the bow towards +z, its origin on
//               its keel, amidships
//
// The rental is placed in a frame of its own, the site's (site.js): x, z the
// bank and yaw which way is out over the water, built round that frame's
// origin and put in the world as a whole (render/origin.js).
//
//   buildRental({ site, ground }) -> {
//     object    the group, placed and turned
//     solids    capsules for the world's Solids (the dock, the shack)
//     top       the world height of the dock's planks
//   }
//   buildSki() -> { object }

import * as THREE from 'three';
import { Kit } from '../build/kit.js';
import { toWorld } from '../world/frame.js';
import { DOCK, SHACK } from './site.js';
import { SKI } from './kinds.js';

const col = (hex) => new THREE.Color(hex);
const PAL = {
  plank: [col(0x8e7a5c), col(0x7d6a4e), col(0x9a8564)],
  post: col(0x4a3d30),
  board: col(0xd9d2bd),
  boardDark: col(0xc4bda7),
  trim: col(0x1f5f7a),
  roof: col(0x8a8d90),
  rust: col(0x7c4a30),
  window: col(0x1c2327),
  counter: col(0x6c5640),
  sign: col(0xf1ede0),
  red: col(0xc23a2a),
  ink: col(0x1a2a3a),
  block: col(0x9c988e),
  cleat: col(0x2a2a2c),
  line: col(0xe7e0cc),
  jacket: [col(0xe8742a), col(0xf0a024)],
  strap: col(0x2a2a2a),
  hull: col(0xf2d22e),
  hullLow: col(0x1d1f24),
  stripe: col(0xf5f5f0),
  seat: col(0x1a1b1e),
  trimSki: col(0x2b6fb8),
  glass: col(0x2a3b46),
};

const DECK_UP = 0.5; // m the planks stand over the water
const POST_EVERY = 2.2; // m between pairs of posts

export function makeMaterials() {
  return {
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide }),
    wood: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02, side: THREE.DoubleSide }),
  };
}

let _materials = null;
const materials = () => (_materials ||= makeMaterials());

// ── The rental ──────────────────────────────────────────────────────────────

export function buildRental({ site, ground }) {
  const object = new THREE.Group();
  object.position.set(site.x, site.base, site.z);
  object.rotation.y = site.yaw;
  const k = new Kit();
  const solids = [];
  const _w = { x: 0, z: 0 };
  const world = (lx, lz) => toWorld(site, lx, lz, { x: 0, z: 0 });
  const g = (lx, lz) => {
    toWorld(site, lx, lz, _w);
    return ground(_w.x, _w.z) - site.base;
  };
  const solid = (a, b, r, bottom, top, step) => solids.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r, bottom, topA: top, topB: top, ...(step ? { step } : {}), surface: 'boards' });

  // ── The dock ──────────────────────────────────────────────────────────────
  const topW = site.level + DECK_UP;
  const top = topW - site.base;
  const hw = DOCK.w / 2;
  const len = site.len;
  for (let z = DOCK.from, n = 0; z < len; z += 0.3, n++) {
    const z1 = Math.min(len, z + 0.27);
    const c = PAL.plank[n % 3];
    // (the planks run across the dock, a gap between each; the dock's landward end is a ramp up from the bank)
    const y = z < 0 ? Math.max(g(0, z) + 0.05, top - (top - (g(0, DOCK.from) + 0.05)) * ((0 - z) / (0 - DOCK.from))) : top;
    const y1 = z1 < 0 ? Math.max(g(0, z1) + 0.05, top - (top - (g(0, DOCK.from) + 0.05)) * ((0 - z1) / (0 - DOCK.from))) : top;
    k.quad([-hw, y, z], [hw, y, z], [hw, y1, z1], [-hw, y1, z1], [0, 1, 0], c);
    if (z >= 0) {
      k.quad([hw, y, z], [hw, y - 0.07, z], [hw, y - 0.07, z1], [hw, y, z1], [1, 0, 0], c.clone().multiplyScalar(0.8));
      k.quad([-hw, y, z1], [-hw, y - 0.07, z1], [-hw, y - 0.07, z], [-hw, y, z], [-1, 0, 0], c.clone().multiplyScalar(0.8));
    }
  }
  // the posts, down into the bed, and a rail of line along the open side
  for (let z = 0; z <= len + 0.01; z += POST_EVERY) {
    for (const x of [-hw + 0.1, hw - 0.1]) {
      const zz = Math.min(z, len - 0.1);
      k.box(x - 0.09, g(x, zz) - 0.5, zz - 0.09, x + 0.09, top + (zz > len - 1 ? 0.55 : 0.25), zz + 0.09, PAL.post);
    }
  }
  // cleats where the skis tie, and a coil of line by each
  for (const s of site.slots) {
    const x = s.x > 0 ? hw - 0.25 : -hw + 0.25;
    k.box(x - 0.05, top, s.z - 0.18, x + 0.05, top + 0.1, s.z + 0.18, PAL.cleat);
    k.box(x - 0.16, top, s.z + 0.5, x + 0.16, top + 0.07, s.z + 0.78, PAL.line);
  }
  solid(world(0, DOCK.from), world(0, len), hw, topW - 3, topW, 0.55);

  // ── The shack ─────────────────────────────────────────────────────────────
  const S = SHACK;
  const sx = (S.x0 + S.x1) / 2;
  const floor = Math.max(g(S.x0, S.z0), g(S.x1, S.z0), g(S.x0, S.z1), g(S.x1, S.z1)) + 0.3;
  const H = 2.5;
  for (const [x, z] of [[S.x0 + 0.2, S.z0 + 0.2], [S.x1 - 0.2, S.z0 + 0.2], [S.x0 + 0.2, S.z1 - 0.2], [S.x1 - 0.2, S.z1 - 0.2]]) k.box(x - 0.15, g(x, z) - 0.2, z - 0.15, x + 0.15, floor, z + 0.15, PAL.block);
  k.box(S.x0, floor - 0.08, S.z0, S.x1, floor, S.z1, PAL.post);
  const wall = (x0, z0, x1, z1, n) => {
    const steps = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.2));
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const c = i % 2 ? PAL.board : PAL.boardDark;
      k.quad([x0 + (x1 - x0) * t0, floor, z0 + (z1 - z0) * t0], [x0 + (x1 - x0) * t1, floor, z0 + (z1 - z0) * t1], [x0 + (x1 - x0) * t1, floor + H, z0 + (z1 - z0) * t1], [x0 + (x1 - x0) * t0, floor + H, z0 + (z1 - z0) * t0], n, c);
    }
  };
  wall(S.x1, S.z1, S.x0, S.z1, [0, 0, 1]); // the front, facing the water
  wall(S.x0, S.z0, S.x1, S.z0, [0, 0, -1]);
  wall(S.x0, S.z1, S.x0, S.z0, [-1, 0, 0]);
  wall(S.x1, S.z0, S.x1, S.z1, [1, 0, 0]);
  // the window, with its counter and its frame
  k.box(sx - 0.9, floor + 0.95, S.z1 + 0.005, sx + 0.9, floor + 1.9, S.z1 + 0.02, PAL.window);
  k.box(sx - 1.05, floor + 0.9, S.z1, sx + 1.05, floor + 0.96, S.z1 + 0.4, PAL.counter);
  for (const x of [sx - 1, sx + 1]) k.box(x - 0.03, floor + 0.95, S.z1, x + 0.03, floor + 1.95, S.z1 + 0.04, PAL.trim);
  k.box(sx - 1, floor + 1.9, S.z1, sx + 1, floor + 1.96, S.z1 + 0.04, PAL.trim);
  // the roof, tin, sloping to the back
  const roofF = floor + H + 0.35;
  const roofB = floor + H - 0.05;
  for (let i = 0, x = S.x0 - 0.25; x < S.x1 + 0.25; x += 0.3, i++) {
    const x1 = Math.min(S.x1 + 0.25, x + 0.3);
    const c = i % 2 ? PAL.roof : PAL.roof.clone().multiplyScalar(0.88);
    k.quad([x, roofF, S.z1 + 0.45], [x1, roofF, S.z1 + 0.45], [x1, roofB, S.z0 - 0.3], [x, roofB, S.z0 - 0.3], [0, 0.98, 0.17], c);
    k.quad([x1, roofF - 0.02, S.z1 + 0.45], [x, roofF - 0.02, S.z1 + 0.45], [x, roofB - 0.02, S.z0 - 0.3], [x1, roofB - 0.02, S.z0 - 0.3], [0, -1, 0], PAL.rust);
  }
  for (const x of [S.x0, S.x1]) {
    const n = [x < sx ? -1 : 1, 0, 0];
    const a = [x, floor + H, S.z1];
    const b = [x, floor + H, S.z0];
    const c = [x, roofB + 0.02, S.z0];
    const d = [x, roofF - 0.05, S.z1];
    if (x < sx) k.quad(a, b, c, d, n, PAL.boardDark);
    else k.quad(b, a, d, c, n, PAL.boardDark);
  }
  // the name on a board along the front, under the eave: the place's own name over 'JET SKI RENTALS'
  const signY = floor + H + 0.1;
  k.box(S.x0 + 0.1, signY - 0.34, S.z1 + 0.02, S.x1 - 0.1, signY + 0.34, S.z1 + 0.06, PAL.sign);
  const place = site.name.replace(/ Jet Ski Rentals$/, '').toUpperCase();
  const width = S.x1 - S.x0 - 0.5;
  const px1 = Math.min(0.035, width / (place.length * 6));
  k.words(place, sx, signY + 0.15, S.z1 + 0.062, 0, 1, px1, PAL.ink, { deep: 0.006 });
  k.words('JET SKI RENTALS', sx, signY - 0.16, S.z1 + 0.062, 0, 1, Math.min(0.03, width / (15 * 6)), PAL.red, { deep: 0.006 });
  // life jackets hanging on pegs beside the window
  for (let i = 0; i < 4; i++) {
    const x = S.x1 - 0.5 - i * 0.28;
    if (x < sx + 1.15) break;
    const c = PAL.jacket[i % 2];
    k.box(x - 0.1, floor + 1.15, S.z1, x + 0.1, floor + 1.7, S.z1 + 0.08, c);
    k.box(x - 0.1, floor + 1.45, S.z1 + 0.08, x + 0.1, floor + 1.5, S.z1 + 0.09, PAL.strap);
    k.box(x - 0.01, floor + 1.7, S.z1 + 0.02, x + 0.01, floor + 1.78, S.z1 + 0.04, PAL.cleat);
  }
  solid(world(S.x0 + 0.3, (S.z0 + S.z1) / 2), world(S.x1 - 0.3, (S.z0 + S.z1) / 2), (S.z1 - S.z0) / 2, site.base - 1, site.base + floor + H, 0);

  const mesh = new THREE.Mesh(k.build(), materials().wood);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  object.add(mesh);
  object.updateMatrixWorld(true);
  return { object, solids, top: topW, floor: site.base + floor };
}

// ── The ski ─────────────────────────────────────────────────────────────────

// Cross-sections of the hull from stern to bow: [z, half-width, deck height, keel height].
const RINGS = [
  [-1.65, 0.4, 0.4, 0.04],
  [-1.3, 0.54, 0.5, 0.0],
  [-0.6, 0.57, 0.56, 0.0],
  [0.2, 0.52, 0.54, 0.02],
  [0.9, 0.4, 0.5, 0.1],
  [1.4, 0.24, 0.44, 0.25],
  [1.68, 0.05, 0.4, 0.34],
];

// One cross-section as a ring of points (x, y), round from the keel, up the
// right side over the deck and down the left: the keel, the chine, the side,
// the gunwale, the middle of the deck.
function ring([z, w, deck, keel]) {
  const h = deck - keel;
  return [
    [0, keel, z],
    [w * 0.55, keel + h * 0.08, z],
    [w, keel + h * 0.42, z],
    [w * 0.88, deck - h * 0.02, z],
    [w * 0.4, deck + h * 0.1, z],
    [0, deck + h * 0.14, z],
    [-w * 0.4, deck + h * 0.1, z],
    [-w * 0.88, deck - h * 0.02, z],
    [-w, keel + h * 0.42, z],
    [-w * 0.55, keel + h * 0.08, z],
  ];
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Vector3();

export function buildSki() {
  const k = new Kit();
  const rings = RINGS.map(ring);
  // each piece of hull from one section to the next: the lower hull dark, the
  // topsides yellow, a white stripe along the gunwale
  // (the ring's pieces, round from the keel: 0 keel to chine, 1 chine to side, 2 side to gunwale, 3 gunwale to deck, 4 deck to its middle, then the left side the same, back to the keel at 9)
  const colour = (i) => (i === 0 || i === 1 || i === 8 || i === 9 ? PAL.hullLow : i === 2 || i === 7 ? PAL.stripe : PAL.hull);
  for (let r = 0; r < rings.length - 1; r++) {
    const A = rings[r];
    const B = rings[r + 1];
    const mid = _m.set(0, (RINGS[r][2] + RINGS[r][3]) / 2, (RINGS[r][0] + RINGS[r + 1][0]) / 2);
    for (let i = 0; i < A.length; i++) {
      const j = (i + 1) % A.length;
      const q = [A[i], A[j], B[j], B[i]];
      _a.set(...q[1]).sub(_b.set(...q[0]));
      _n.set(...q[3]).sub(_b.set(...q[0]));
      const n = _a.clone().cross(_n).normalize();
      const c = new THREE.Vector3(...q[0]).add(new THREE.Vector3(...q[2])).multiplyScalar(0.5);
      if (n.dot(c.sub(mid)) < 0) n.negate();
      k.quad(q[0], q[1], q[2], q[3], [n.x, n.y, n.z], colour(i).clone().multiplyScalar(0.9 + 0.1 * (r % 2)));
    }
  }
  // the stern: a flat plate closing the ring
  const s0 = rings[0];
  for (let i = 1; i < s0.length - 1; i++) k.quad(s0[0], s0[i + 1], s0[i], s0[i], [0, 0, -1], PAL.hullLow);
  const deck = (z) => RINGS.reduce((best, r, i) => (i > 0 && RINGS[i - 1][0] <= z && z <= r[0] ? RINGS[i - 1][2] + ((z - RINGS[i - 1][0]) / (r[0] - RINGS[i - 1][0])) * (r[2] - RINGS[i - 1][2]) : best), 0.5);
  const dh = (z) => deck(z) + 0.07;
  // the seat: long, black, a step up at the back
  k.box(-0.19, dh(-1.2), -1.25, 0.19, dh(-1.2) + 0.13, 0.0, PAL.seat);
  k.box(-0.19, dh(-1.2) + 0.13, -1.25, 0.19, dh(-1.2) + 0.25, -0.95, PAL.seat);
  // the footwells either side of it, dark
  for (const s of [-1, 1]) k.box(s * 0.3 - 0.11, dh(-0.5) - 0.02, -1.0, s * 0.3 + 0.11, dh(-0.5) + 0.02, -0.1, PAL.hullLow);
  // the hood over the front, and the windshield on it
  k.box(-0.3, dh(0.5) - 0.02, 0.2, 0.3, dh(0.5) + 0.15, 1.05, PAL.hull);
  k.box(-0.3, dh(0.5) + 0.15, 0.55, 0.3, dh(0.5) + 0.34, 0.62, PAL.glass);
  // the handlebar column and the bars, with the throttle grips
  k.box(-0.03, dh(0.3), 0.18, 0.03, dh(0.3) + 0.42, 0.24, PAL.seat);
  k.box(-0.36, dh(0.3) + 0.4, 0.14, 0.36, dh(0.3) + 0.44, 0.22, PAL.seat);
  for (const s of [-1, 1]) k.box(s * 0.36 - 0.03, dh(0.3) + 0.38, 0.12, s * 0.36 + 0.03, dh(0.3) + 0.46, 0.27, PAL.trimSki);
  // a blue stripe along each side, and the rental's colours on the nose
  for (const s of [-1, 1]) k.box(s * 0.575 - 0.005, 0.2, -1.1, s * 0.575 + 0.005, 0.27, 0.5, PAL.trimSki);
  const mesh = new THREE.Mesh(k.build(), materials().paint);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const object = new THREE.Group();
  object.add(mesh);
  object.rotation.order = 'YXZ';
  return { object, len: SKI.len };
}
