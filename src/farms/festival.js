// The fall festival, in the field beside a farm's yard: a straw path in under
// an arch with a banner over it, to a lawn with a tall pole in the middle,
// strings of lights and autumn bunting running out from its top to the stalls
// round the lawn (hot cider and donuts, caramel apples, pies and jam, pumpkin
// painting, a ring toss, bobbing for apples); a stage at the far end with a
// backdrop and a roof over it, and rows of hay bales to sit on facing it; a
// bonfire in a ring of stones with bales round it; and at the back, a maze
// cut in the corn, with a scarecrow in the middle of it. Pumpkins at the foot
// of every stall, maples gone red and orange, scarecrows all about.
//
// Like the rest of the farm, it stands on the ground as it is: each stall, the
// stage and the seats on a deck of their own that reaches down to the ground
// under it.
//
//   buildFestival(site, g, top, materials, solids, blockers, lights, textures, signs)
//     -> { group, owned, spots }
//   spots   where things are, in the farm's frame, with the height each stands at
//           (y up from the yard's top): the stalls, the band, the bonfire, the
//           pole, the lawn's edge; and the maze, for what walks in it

import * as THREE from 'three';
import { SURF } from '../build/surfaces.js';
import * as P from './plan.js';
import { Kit, PAL, col, blocker } from './parts.js';
import { Shapes } from './shapes.js';
import { banner, stallBoard } from './signs.js';
import { treeGeometry, pumpkinGeometry, squareBaleGeometry } from './crops.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

// What each stall is painted in: its awning's two colours.
const AWNING = {
  cider: [col(0x9a3a1c), col(0xf0e0b8)],
  caramel: [col(0xb0412b), col(0xf2e4c8)],
  pies: [col(0x2f6a43), col(0xf0e8cc)],
  crafts: [col(0xd9801f), col(0xf4ecd4)],
  toss: [col(0x2d5f9a), col(0xf0ecd8)],
  bob: [col(0xa02a3a), col(0xf0ecd8)],
};
const GOURD = [col(0xe8761a), col(0xdc6a14), col(0xf08a22), col(0xc2561a), col(0xe9c04a), col(0x6d8a3a)];

function rndOf(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The lowest and highest the ground is under a rectangle (in the farm's frame), as heights in it.
function groundUnder(at, x0, z0, x1, z1) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const x of [x0, (x0 + x1) / 2, x1]) {
    for (const z of [z0, (z0 + z1) / 2, z1]) {
      const h = at(x, z);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  }
  return { lo, hi };
}

export function buildFestival(site, g, top, materials, solids, blockers, lights, textures, signs) {
  const at = (x, z) => g(x, z) - top;
  const group = new THREE.Group();
  const owned = [];
  const out = new Kit(SURF.paint); // what's built
  const soft = new Shapes(); // what's soft: hay, pumpkins, bunting, scarecrows, corn
  const glow = new Shapes(); // what gives off light of its own: bulbs
  const objects = [];
  const spots = { stalls: [], band: [], bonfire: null, pole: null, lawn: P.LAWN, stage: null, maze: null, scarecrows: [] };
  const rnd = rndOf(site.seed ^ 0xfe57);

  // ── the lawn's pole ───────────────────────────────────────────────────────
  const L = P.LAWN;
  const poleBase = at(L.x, L.z);
  out.drum(L.x, poleBase - 0.3, L.z, 0.13, P.POLE_H + 0.3, PAL.woodDark, SURF.wood, 8, 0.2);
  out.drum(L.x, poleBase + P.POLE_H, L.z, 0.5, 0.12, PAL.woodDark, SURF.wood, 10);
  solids.push({ ax: L.x, az: L.z, bx: L.x, bz: L.z, r: 0.25, topA: poleBase + P.POLE_H, topB: poleBase + P.POLE_H, bottom: poleBase - 1 });
  spots.pole = { x: L.x, z: L.z, y: poleBase + P.POLE_H };
  lights.push({ x: L.x, y: poleBase + P.POLE_H - 0.5, z: L.z, color: [1, 0.82, 0.55], power: 9, range: 30, shadow: false });

  // ── a string of lights, with flags hung along it ──────────────────────────
  const FLAGS = [col(0xd8661f), col(0xc23b1c), col(0xe3a62c), col(0x8a5a2a), col(0x5e7a2a)];
  function string(a, b, sag) {
    const n = Math.max(6, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.9));
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t];
      if (prev) {
        soft.beam(prev, p, 0.014, PAL.black);
        // a flag every second step: a triangle hanging from the string
        if (i % 2 === 0) {
          const dx = p[0] - prev[0];
          const dz = p[2] - prev[2];
          const l = Math.hypot(dx, dz) || 1;
          const c = FLAGS[Math.floor(rnd() * FLAGS.length)];
          const w = 0.26;
          const ux = (dx / l) * w;
          const uz = (dz / l) * w;
          soft.quad([p[0] - ux, p[1], p[2] - uz], [p[0] + ux, p[1], p[2] + uz], [p[0], p[1] - 0.42, p[2]], [p[0], p[1] - 0.42, p[2]], c);
          soft.quad([p[0] + ux, p[1], p[2] + uz], [p[0] - ux, p[1], p[2] - uz], [p[0], p[1] - 0.42, p[2]], [p[0], p[1] - 0.42, p[2]], c);
        } else {
          glow.blob(p[0], p[1] - 0.06, p[2], 0.07, 0.09, 0.07, col(0xffd890), { detail: 0, smooth: false, dapple: 0 });
        }
      }
      prev = p;
    }
  }

  // ── the stalls ────────────────────────────────────────────────────────────
  const frameAt = (s, u, v) => ({ x: s.x + u * Math.cos(s.h) + v * Math.sin(s.h), z: s.z - u * Math.sin(s.h) + v * Math.cos(s.h) });
  for (const s of P.stallsOf()) {
    const half = [s.w / 2, s.d / 2];
    const corners = [[-half[0], -half[1]], [half[0], -half[1]], [half[0], half[1]], [-half[0], half[1]]].map(([u, v]) => frameAt(s, u, v));
    const xs = corners.map((c) => c.x);
    const zs = corners.map((c) => c.z);
    const { lo, hi } = groundUnder(at, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
    const y0 = hi + 0.08; // the deck's top
    const box = (u, v, w, d, ya, yb, color, surf = SURF.wood) => {
      const c = frameAt(s, u, v);
      out.turned(c.x, c.z, w, d, ya, yb, s.h, color, surf);
    };
    // the deck, reaching down to the ground under it
    box(0, 0, s.w + 0.2, s.d + 0.2, lo - 0.3, y0, PAL.weathered);
    // four posts and a low back
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box((u * (s.w - 0.2)) / 2, (v * (s.d - 0.2)) / 2, 0.12, 0.12, y0, y0 + 2.6, PAL.woodDark);
    box(0, -half[1] + 0.1, s.w, 0.1, y0, y0 + 1.1, PAL.weathered);
    // the counter across the front
    box(0, half[1] - 0.2, s.w - 0.1, 0.5, y0, y0 + 1.0, PAL.wood);
    box(0, half[1] - 0.2, s.w + 0.1, 0.62, y0 + 1.0, y0 + 1.07, PAL.cream);
    // its awning: stripes, sloping down to the front, and a valance
    const n = 8;
    const aw = (s.w + 0.7) / n;
    const [c1, c2] = AWNING[s.kind];
    for (let i = 0; i < n; i++) {
      const u0 = -(s.w + 0.7) / 2 + i * aw;
      const a = frameAt(s, u0, -half[1] - 0.3);
      const b = frameAt(s, u0 + aw, -half[1] - 0.3);
      const c = frameAt(s, u0 + aw, half[1] + 0.85);
      const d = frameAt(s, u0, half[1] + 0.85);
      const color = i % 2 ? c2 : c1;
      out.face([[d.x, y0 + 2.55, d.z], [c.x, y0 + 2.55, c.z], [b.x, y0 + 2.95, b.z], [a.x, y0 + 2.95, a.z]], color, SURF.cloth);
      // (its underside, from below)
      out.face([[a.x, y0 + 2.95, a.z], [b.x, y0 + 2.95, b.z], [c.x, y0 + 2.55, c.z], [d.x, y0 + 2.55, d.z]], PAL.cream, SURF.cloth);
      // the valance's scallop: a drop in front
      const e = frameAt(s, u0, half[1] + 0.85);
      const f = frameAt(s, u0 + aw, half[1] + 0.85);
      out.face([[e.x, y0 + 2.55, e.z], [f.x, y0 + 2.55, f.z], [f.x, y0 + 2.28, f.z], [e.x, y0 + 2.28, e.z]], color, SURF.cloth);
      out.face([[f.x, y0 + 2.55, f.z], [e.x, y0 + 2.55, e.z], [e.x, y0 + 2.28, e.z], [f.x, y0 + 2.28, f.z]], color, SURF.cloth);
    }
    // its board
    const tex = stallBoard(s.kind);
    textures.push(tex);
    const bm = materials.sign(tex);
    signs.push(bm);
    const bp = new THREE.Mesh(new THREE.PlaneGeometry(s.w - 0.3, 0.66), bm);
    const bc = frameAt(s, 0, half[1] + 0.9);
    bp.position.set(bc.x, y0 + 1.95, bc.z);
    bp.rotation.y = s.h;
    objects.push(bp);
    // what's on the counter
    const on = (u, v, y) => {
      const c = frameAt(s, u, half[1] - 0.2 + v);
      return [c.x, y0 + 1.07 + y, c.z];
    };
    const goods = (kind) => {
      if (kind === 'cider') {
        // an urn, cups, and stacks of donuts
        const [ux, uy, uz] = on(-1.0, 0, 0);
        out.drum(ux, uy, uz, 0.28, 0.6, PAL.steel, SURF.steel, 12);
        for (let i = 0; i < 4; i++) {
          const [px, py, pz] = on(0.0 + i * 0.32, 0.05, 0);
          soft.drum(px, py, pz, 0.05, 0.04, 0.12, col(0xf0e8d4));
        }
        for (const u of [0.5, 1.0]) for (let i = 0; i < 4; i++) {
          const [px, py, pz] = on(u, 0.02, 0.05 * i);
          soft.blob(px, py + 0.025, pz, 0.12, 0.03, 0.12, col(0xc89a56), { detail: 0, smooth: false, dapple: 0.1 });
        }
      } else if (kind === 'caramel') {
        // apples on sticks, dipped, on a tray
        for (let i = 0; i < 9; i++) {
          const [px, py, pz] = on(-1.1 + (i % 5) * 0.5, -0.1 + Math.floor(i / 5) * 0.3, 0);
          soft.blob(px, py + 0.28, pz, 0.085, 0.085, 0.085, i % 2 ? col(0x5a3418) : col(0x8a2a1c), { detail: 1, dapple: 0.1 });
          soft.box(px - 0.008, py, pz - 0.008, px + 0.008, py + 0.4, pz + 0.008, col(0xcaa86a));
        }
      } else if (kind === 'pies') {
        for (let i = 0; i < 5; i++) {
          const [px, py, pz] = on(-1.1 + i * 0.55, i % 2 ? 0.05 : -0.1, 0);
          soft.drum(px, py, pz, 0.2, 0.2, 0.06, col(0xc89a56));
          soft.drum(px, py + 0.05, pz, 0.17, 0.17, 0.03, col(0xa8461f));
        }
        for (let i = 0; i < 6; i++) {
          const [px, py, pz] = on(-1.2 + i * 0.45, 0.28, 0);
          soft.drum(px, py, pz, 0.045, 0.045, 0.11, [col(0xb4262f), col(0x7a2f55), col(0xd9a22a)][i % 3]);
        }
      } else if (kind === 'crafts') {
        for (let i = 0; i < 4; i++) {
          const [px, py, pz] = on(-1.1 + i * 0.5, 0.05, 0);
          soft.blob(px, py + 0.18, pz, 0.2, 0.17, 0.2, GOURD[i % 3], { detail: 1, dapple: 0.08 });
        }
        for (let i = 0; i < 4; i++) {
          const [px, py, pz] = on(0.9 + i * 0.16, 0.15, 0);
          soft.drum(px, py, pz, 0.05, 0.05, 0.12, [col(0x2d6a9a), col(0xc23b1c), col(0x3f7a3a), col(0xf2c04a)][i]);
        }
      } else if (kind === 'toss') {
        // bottles to ring, in rows, and a few rings on a post
        for (let i = 0; i < 8; i++) {
          const [px, py, pz] = on(-1.1 + (i % 4) * 0.55, -0.1 + Math.floor(i / 4) * 0.28, 0);
          soft.drum(px, py, pz, 0.05, 0.03, 0.3, [col(0x2f7d4a), col(0x7a4a22), col(0x2d5f9a)][i % 3]);
        }
        const [rx, ry, rz] = on(1.3, 0.2, 0);
        soft.drum(rx, ry, rz, 0.02, 0.02, 0.4, PAL.woodDark);
      } else if (kind === 'bob') {
        // a big tub of water, apples floating in it
        const c = frameAt(s, 0, 0.1);
        const yb = y0;
        out.drum(c.x, yb, c.z, 0.55, 0.85, col(0x7a5a38), SURF.wood, 14, 0.62);
        out.drum(c.x, yb + 0.8, c.z, 0.5, 0.02, col(0x3a6a8c), SURF.glass, 14);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + 0.4;
          const r = 0.12 + (i % 3) * 0.12;
          soft.blob(c.x + Math.cos(a) * r, yb + 0.84, c.z + Math.sin(a) * r, 0.07, 0.065, 0.07, i % 2 ? col(0xc4382c) : col(0x9ac03c), { detail: 1, dapple: 0.1 });
        }
      }
    };
    goods(s.kind);
    // pumpkins at its feet
    // the stall as solids: its counter, back and sides
    const cA = frameAt(s, -half[0], half[1] - 0.2);
    const cB = frameAt(s, half[0], half[1] - 0.2);
    solids.push({ ax: cA.x, az: cA.z, bx: cB.x, bz: cB.z, r: 0.32, topA: y0 + 1.07, topB: y0 + 1.07, bottom: lo - 1, surface: 'boards' });
    const bA = frameAt(s, -half[0], -half[1]);
    const bB = frameAt(s, half[0], -half[1]);
    solids.push({ ax: bA.x, az: bA.z, bx: bB.x, bz: bB.z, r: 0.2, topA: y0 + 2.6, topB: y0 + 2.6, bottom: lo - 1 });
    // the deck, to stand on
    const dA = frameAt(s, -half[0], 0);
    const dB = frameAt(s, half[0], 0);
    solids.push({ ax: dA.x, az: dA.z, bx: dB.x, bz: dB.z, r: half[1] - 0.1, topA: y0, topB: y0, bottom: lo - 1, surface: 'boards' });
    // a string from the pole to the stall's front corners
    for (const u of [-1, 1]) {
      const c = frameAt(s, (u * (s.w - 0.2)) / 2, half[1] - 0.1);
      string([L.x, poleBase + P.POLE_H - 0.3, L.z], [c.x, y0 + 2.7, c.z], 1.4);
    }
    const behind = frameAt(s, 0, -0.6);
    const inFront = frameAt(s, 0, half[1] + 1.4);
    spots.stalls.push({ kind: s.kind, x: s.x, z: s.z, h: s.h, y: y0, vendor: { x: behind.x, z: behind.z, y: y0 }, front: { x: inFront.x, z: inFront.z } });
    lights.push({ x: s.x, y: y0 + 2.4, z: s.z, color: [1, 0.78, 0.5], power: 2.2, range: 8, shadow: false });
  }

  // ── the stage ─────────────────────────────────────────────────────────────
  {
    const S = P.STAGE;
    const { lo, hi } = groundUnder(at, S.x0, S.z0, S.x1, S.z1);
    const y0 = hi + S.h;
    const xm = (S.x0 + S.x1) / 2;
    const zm = (S.z0 + S.z1) / 2;
    // the platform: boards on a frame, reaching down to the ground
    out.box(S.x0, lo - 0.3, S.z0, S.x1, y0, S.z1, PAL.weathered, SURF.wood);
    out.box(S.x0 - 0.05, y0 - 0.06, S.z0 - 0.05, S.x1 + 0.05, y0, S.z1 + 0.05, PAL.wood, SURF.wood);
    // a back wall of boards, painted, with a banner on it; and a roof over the stage on two posts
    out.box(S.x1 - 0.2, y0, S.z0, S.x1, y0 + 4.4, S.z1, PAL.barnDark, SURF.paint);
    const tex = banner('HARVEST HOEDOWN', { bg: '#7a2f1c', ink: '#ffe9bf', trim: '#e3a62c', w: 1024, h: 200 });
    textures.push(tex);
    const bm = materials.sign(tex);
    signs.push(bm);
    const bp = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.95), bm);
    bp.position.set(S.x1 - 0.23, y0 + 3.3, zm);
    bp.rotation.y = -Math.PI / 2;
    objects.push(bp);
    for (const z of [S.z0 + 0.3, S.z1 - 0.3]) out.box(S.x0 + 0.2, y0, z - 0.1, S.x0 + 0.4, y0 + 3.9, z + 0.1, PAL.woodDark, SURF.wood);
    out.face([[S.x1 + 0.4, y0 + 4.7, S.z0 - 0.6], [S.x1 + 0.4, y0 + 4.7, S.z1 + 0.6], [S.x0 - 0.2, y0 + 3.9, S.z1 + 0.6], [S.x0 - 0.2, y0 + 3.9, S.z0 - 0.6]], PAL.tin, SURF.tin);
    out.face([[S.x0 - 0.2, y0 + 3.9, S.z0 - 0.6], [S.x0 - 0.2, y0 + 3.9, S.z1 + 0.6], [S.x1 + 0.4, y0 + 4.7, S.z1 + 0.6], [S.x1 + 0.4, y0 + 4.7, S.z0 - 0.6]], PAL.woodDark, SURF.wood);
    // speakers, and bales and pumpkins at the corners
    for (const z of [S.z0 + 0.8, S.z1 - 0.8]) out.box(S.x1 - 1.1, y0, z - 0.4, S.x1 - 0.4, y0 + 1.1, z + 0.4, PAL.black, SURF.plain);
    for (const [z, k] of [[S.z0 + 0.6, 0], [S.z1 - 0.6, 1]]) {
      soft.blob(S.x0 + 0.9, y0 + 0.3, z, 0.34, 0.28, 0.34, GOURD[k], { detail: 1, dapple: 0.08 });
      soft.blob(S.x0 + 1.4, y0 + 0.26, z + (k ? -0.3 : 0.3), 0.26, 0.22, 0.26, GOURD[k + 1], { detail: 1, dapple: 0.08 });
    }
    // strings from the pole to the stage's front posts, and across it
    for (const z of [S.z0 + 0.3, S.z1 - 0.3]) string([L.x, poleBase + P.POLE_H - 0.3, L.z], [S.x0 + 0.3, y0 + 3.8, z], 1.8);
    string([S.x0 + 0.3, y0 + 3.7, S.z0 + 0.3], [S.x0 + 0.3, y0 + 3.7, S.z1 - 0.3], 0.5);
    // to stand on, and the wall behind
    solids.push({ ax: xm, az: S.z0 + 0.5, bx: xm, bz: S.z1 - 0.5, r: (S.x1 - S.x0) / 2, topA: y0, topB: y0, bottom: lo - 1, surface: 'boards' });
    blocker(blockers, S.x1 - 0.3, y0, S.z0, S.x1 + 0.1, y0 + 4.5, S.z1);
    spots.stage = { x: xm, z: zm, y: y0, x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 };
    spots.band = P.BAND.map((b) => ({ ...b, y: y0 }));
    lights.push({ x: xm - 1, y: y0 + 3.4, z: zm, color: [1, 0.86, 0.62], power: 6, range: 16, shadow: false });
  }

  // ── hay bales: the seats, the stack, the bonfire's ────────────────────────
  const baleAt = (x, y, z, yaw, tier = 0) => {
    _q.setFromAxisAngle(UP, yaw);
    return _m.compose(_p.set(x, y, z), _q, _s.set(1, 1, 1)).clone();
  };
  const bales = [];
  for (const row of P.SEATING) {
    for (let i = 0; i < row.n; i++) {
      // a row across, facing the stage: the bales side by side along z
      const z = row.z - 1.9 + i * 1.0 - row.n / 2 + 1.5;
      bales.push([row.x, at(row.x, z), z, Math.PI / 2 + (rnd() - 0.5) * 0.08]);
      solids.push({ ax: row.x, az: z, bx: row.x, bz: z, r: 0.5, topA: at(row.x, z) + 0.45, topB: at(row.x, z) + 0.45, bottom: at(row.x, z) - 1 });
    }
  }
  // the stack: three tiers, a pyramid you can climb
  {
    const H = P.HAY_STACK;
    for (let tier = 0; tier < H.tiers; tier++) {
      const n = H.w + 1 - tier;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < H.d; j++) {
          const x = H.x + (i - (n - 1) / 2) * 0.98;
          const z = H.z + (j - (H.d - 1) / 2) * 0.5;
          bales.push([x, at(H.x, H.z) + tier * 0.45, z, 0]);
        }
      }
      // as a solid, a step at a time
      const y = at(H.x, H.z) + (tier + 1) * 0.45;
      solids.push({ ax: H.x - (H.w - tier) * 0.45, az: H.z, bx: H.x + (H.w - tier) * 0.45, bz: H.z, r: 0.55, topA: y, topB: y, bottom: at(H.x, H.z) - 1 });
    }
  }
  // round the bonfire, six, with a gap to the path
  const B = P.BONFIRE;
  const bonfireY = at(B.x, B.z);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.4;
    const x = B.x + Math.cos(a) * 3.5;
    const z = B.z + Math.sin(a) * 3.5;
    bales.push([x, at(x, z), z, -a + Math.PI / 2]);
    solids.push({ ax: x, az: z, bx: x, bz: z, r: 0.5, topA: at(x, z) + 0.45, topB: at(x, z) + 0.45, bottom: at(x, z) - 1 });
  }
  // the bonfire: a ring of stones, the logs stood together, ash
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    soft.blob(B.x + Math.cos(a) * B.r, bonfireY + 0.14, B.z + Math.sin(a) * B.r, 0.28, 0.2, 0.26, col(i % 2 ? 0x7d7a72 : 0x6a675f), { detail: 0, smooth: false, seed: i, dapple: 0.2 });
  }
  soft.drum(B.x, bonfireY, B.z, 0.95, 0.95, 0.05, col(0x2b2724), { sides: 12 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    soft.beam([B.x + Math.cos(a) * 0.8, bonfireY + 0.1, B.z + Math.sin(a) * 0.8], [B.x + Math.cos(a) * 0.12, bonfireY + 1.5, B.z + Math.sin(a) * 0.12], 0.14, col(0x2f2418));
  }
  solids.push({ ax: B.x, az: B.z, bx: B.x, bz: B.z, r: B.r + 0.1, topA: bonfireY + 0.3, topB: bonfireY + 0.3, bottom: bonfireY - 1 });
  spots.bonfire = { x: B.x, z: B.z, y: bonfireY };
  lights.push({ x: B.x, y: bonfireY + 1.4, z: B.z, color: [1, 0.6, 0.3], power: 8, range: 22, shadow: false });

  // ── the arch ──────────────────────────────────────────────────────────────
  {
    const A = P.ARCH;
    const base = at(A.x, A.z);
    for (const s of [-1, 1]) out.box(A.x - 0.15, base - 0.2, A.z + s * (A.w / 2) - 0.15, A.x + 0.15, base + A.h, A.z + s * (A.w / 2) + 0.15, PAL.woodDark, SURF.wood);
    out.box(A.x - 0.2, base + A.h - 0.2, A.z - A.w / 2 - 0.4, A.x + 0.2, base + A.h + 0.1, A.z + A.w / 2 + 0.4, PAL.woodDark, SURF.wood);
    const tex = banner('FALL FESTIVAL', { w: 1024, h: 200 });
    textures.push(tex);
    const bm = materials.sign(tex);
    signs.push(bm);
    for (const s of [-1, 1]) {
      const bp = new THREE.Mesh(new THREE.PlaneGeometry(A.w + 0.4, 0.95), bm);
      bp.position.set(A.x + s * 0.23, base + A.h - 0.55, A.z);
      bp.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      objects.push(bp);
    }
    // corn shocks and pumpkins at its feet
    for (const s of [-1, 1]) {
      const z = A.z + s * (A.w / 2 + 0.9);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        soft.beam([A.x + Math.cos(a) * 0.5, base, z + Math.sin(a) * 0.5], [A.x, base + 1.9, z], 0.06, col(i % 2 ? 0xb89a4a : 0xa08a3c));
      }
      soft.blob(A.x + 0.5, base + 0.22, z - s * 0.8, 0.3, 0.24, 0.3, GOURD[(s + 1) % 3], { detail: 1, dapple: 0.08 });
    }
    solids.push({ ax: A.x, az: A.z - A.w / 2, bx: A.x, bz: A.z - A.w / 2, r: 0.2, topA: base + A.h, topB: base + A.h, bottom: base - 1 });
    solids.push({ ax: A.x, az: A.z + A.w / 2, bx: A.x, bz: A.z + A.w / 2, r: 0.2, topA: base + A.h, topB: base + A.h, bottom: base - 1 });
    lights.push({ x: A.x, y: base + A.h - 1, z: A.z, color: [1, 0.8, 0.5], power: 3, range: 10, shadow: false });
  }

  // ── a straw path in from the arch to the lawn ─────────────────────────────
  // (laid over the ground with a material that's drawn over it: the ground
  // is only known at the strip's corners, and bumps between them)
  const trail = new Shapes();
  {
    let line = [[P.ARCH.x - 2, P.ARCH.z], [P.ARCH.x + 4, P.ARCH.z - 4], [P.ARCH.x + 10, P.ARCH.z - 10], [L.x - L.r + 4, L.z + 4], [L.x - 6, L.z]];
    // rounded off (each corner cut twice), so that it bends and doesn't kink
    for (let k = 0; k < 3; k++) {
      const next = [line[0]];
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, az] = line[i];
        const [bx, bz] = line[i + 1];
        next.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
      }
      next.push(line[line.length - 1]);
      line = next;
    }
    // a strip along it, each end mitred to its neighbours', so that the pieces meet
    const side = line.map(([x, z], i) => {
      const a = line[Math.max(0, i - 1)];
      const b = line[Math.min(line.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(-(b[1] - a[1]) / l) * 1.6, ((b[0] - a[0]) / l) * 1.6];
    });
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      const [sx, sz] = side[i];
      const [tx, tz] = side[i + 1];
      trail.quad([ax - sx, at(ax - sx, az - sz) + 0.07, az - sz], [bx - tx, at(bx - tx, bz - tz) + 0.07, bz - tz], [bx + tx, at(bx + tx, bz + tz) + 0.07, bz + tz], [ax + sx, at(ax + sx, az + sz) + 0.07, az + sz], col(i % 3 === 0 ? 0xb89a52 : 0xc9ad62));
    }
  }

  // ── the corn maze ─────────────────────────────────────────────────────────
  const maze = P.mazeOf(site);
  {
    const M = P.MAZE;
    const segs = P.mazeWalls(maze);
    const greens = [col(0x6a8a2c), col(0x7a9a30), col(0x8a9a34), col(0x9a9a3a), col(0xa89a42)];
    const tassel = col(0xc2a85a);
    for (const [ax, az, bx, bz] of segs) {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / 0.6));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        const h = M.h * (0.88 + rnd() * 0.22);
        const y = at(x, z);
        const c = greens[Math.floor(rnd() * greens.length)];
        const along = Math.abs(bx - ax) > Math.abs(bz - az);
        soft.box(x - (along ? 0.34 : M.wall / 2), y - 0.2, z - (along ? M.wall / 2 : 0.34), x + (along ? 0.34 : M.wall / 2), y + h, z + (along ? M.wall / 2 : 0.34), c);
        soft.box(x - 0.05, y + h, z - 0.05, x + 0.05, y + h + 0.3, z + 0.05, tassel);
      }
      const ya = at(ax, az);
      const yb = at(bx, bz);
      solids.push({ ax, az, bx, bz, r: M.wall / 2 + 0.12, topA: ya + M.h, topB: yb + M.h, bottom: Math.min(ya, yb) - 1 });
    }
    const cell = P.cellAt(maze.entry, 0);
    spots.maze = { maze, entry: { x: cell.x, z: P.MAZE.z0 + M.cell * M.n + 0.5 }, centre: P.cellAt(Math.floor(M.n / 2), Math.floor(M.n / 2)) };
    const sign = banner('CORN MAZE', { bg: '#5a6a2a', ink: '#fff0cf', trim: '#e3a62c', w: 512, h: 128 });
    textures.push(sign);
    const sm = materials.sign(sign);
    signs.push(sm);
    const ez = P.MAZE.z0 + M.cell * M.n + 0.3;
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), sm);
    sp.position.set(cell.x, at(cell.x, ez) + 2.2, ez + 0.4);
    sp.rotation.y = 0;
    objects.push(sp);
    for (const s of [-1, 1]) out.box(cell.x + s * 1.3 - 0.06, at(cell.x, ez) - 0.1, ez + 0.35, cell.x + s * 1.3 + 0.06, at(cell.x, ez) + 2.5, ez + 0.47, PAL.woodDark, SURF.wood);
  }

  // ── scarecrows ────────────────────────────────────────────────────────────
  for (const [x, z, yaw] of P.SCARECROWS) {
    const y = at(x, z);
    if (x < P.FEST[0] - 1 && Math.abs(x) < 54) {
      // out on the farm: only the festival's farms have them, beside the way round
    }
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    soft.drum(x, y - 0.1, z, 0.04, 0.04, 2.1, PAL.woodDark, { sides: 5 });
    soft.beam([x - c * 0.95, y + 1.55, z + s * 0.95], [x + c * 0.95, y + 1.55, z - s * 0.95], 0.06, PAL.woodDark);
    soft.blob(x, y + 1.25, z, 0.3, 0.46, 0.22, col(0xa8803c), { detail: 1, dapple: 0.2 }); // sack of a body
    soft.box(x - 0.31, y + 0.95, z - 0.18, x + 0.31, y + 1.15, z + 0.18, col(0x6a3a22)); // belt of rope
    soft.blob(x, y + 1.82, z, 0.2, 0.22, 0.2, col(0xd8c08a), { detail: 1, dapple: 0.12 }); // head
    soft.drum(x, y + 1.93, z, 0.36, 0.36, 0.04, col(0x3a2c20), { sides: 10 }); // hat brim
    soft.drum(x, y + 1.95, z, 0.2, 0.15, 0.3, col(0x3a2c20), { sides: 8 }); // crown
    for (const sd of [-1, 1]) {
      soft.beam([x + c * 0.3 * sd, y + 1.5, z - s * 0.3 * sd], [x + c * 0.9 * sd, y + 1.5, z - s * 0.9 * sd], 0.15, col(sd > 0 ? 0xa83a2a : 0x3a5a8c));
      for (let i = 0; i < 4; i++) soft.beam([x + c * (0.95 + i * 0.03) * sd, y + 1.52, z - s * (0.95 + i * 0.03) * sd], [x + c * (1.15 + i * 0.03) * sd, y + 1.42 - i * 0.04, z - s * (1.15 + i * 0.03) * sd], 0.025, col(0xe3c24a));
    }
    for (let i = 0; i < 6; i++) soft.beam([x + (i - 2.5) * 0.08, y + 0.45, z + 0.1], [x + (i - 2.5) * 0.14, y + 0.15, z + 0.12], 0.025, col(0xe3c24a));
    solids.push({ ax: x, az: z, bx: x, bz: z, r: 0.35, topA: y + 2.2, topB: y + 2.2, bottom: y - 1 });
    spots.scarecrows.push({ x, z, y });
  }

  // ── pumpkins at the foot of the stalls, and the maples ────────────────────
  const pumpkins = P.festPumpkinsOf(site);
  const pm = new THREE.InstancedMesh(pumpkinGeometry(), materials.plain, Math.max(1, pumpkins.length));
  pm.count = pumpkins.length;
  pm.frustumCulled = false;
  pm.castShadow = true;
  pumpkins.forEach((p, i) => {
    _q.setFromAxisAngle(UP, p.rot);
    _m.compose(_p.set(p.x, at(p.x, p.z), p.z), _q, _s.set(p.r, p.r, p.r));
    pm.setMatrixAt(i, _m);
    pm.setColorAt(i, _c.copy(GOURD[i % 4]));
  });
  pm.instanceMatrix.needsUpdate = true;
  pm.instanceColor.needsUpdate = true;
  group.add(pm);
  owned.push(pm);
  const maples = P.MAPLES.filter(([x]) => x >= P.FEST[0]);
  const mm = new THREE.InstancedMesh(treeGeometry('maple', 1), materials.plain, Math.max(1, maples.length));
  mm.count = maples.length;
  mm.frustumCulled = false;
  mm.castShadow = true;
  mm.receiveShadow = false;
  maples.forEach(([x, z], i) => {
    _q.setFromAxisAngle(UP, i * 1.7);
    _m.compose(_p.set(x, at(x, z), z), _q, _s.set(1.1, 1.1, 1.1));
    mm.setMatrixAt(i, _m);
    solids.push({ ax: x, az: z, bx: x, bz: z, r: 0.45, topA: at(x, z) + 9, topB: at(x, z) + 9, bottom: at(x, z) - 1 });
  });
  mm.instanceMatrix.needsUpdate = true;
  group.add(mm);
  owned.push(mm);

  // ── the bales, as one mesh of instances ───────────────────────────────────
  const bm = new THREE.InstancedMesh(squareBaleGeometry(), materials.plain, Math.max(1, bales.length));
  bm.count = bales.length;
  bm.frustumCulled = false;
  bm.castShadow = true;
  bm.receiveShadow = true;
  bales.forEach(([x, y, z, yaw], i) => bm.setMatrixAt(i, baleAt(x, y, z, yaw)));
  bm.instanceMatrix.needsUpdate = true;
  group.add(bm);
  owned.push(bm);

  // ── a fence along the east side and the back ──────────────────────────────
  {
    const f = new Shapes();
    const wood = col(0x8f7e63);
    const dark = col(0x6e5f48);
    const post = (x, z) => [x, at(x, z), z];
    for (const [a, b] of [[[P.FEST[2] - 0.5, P.FEST[3] - 4], [P.FEST[2] - 0.5, P.FEST[1] + 0.5]], [[P.FEST[2] - 0.5, P.FEST[1] + 0.5], [P.FEST[0], P.FEST[1] + 0.5]]]) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.round(len / 3.2));
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const x = a[0] + ((b[0] - a[0]) * i) / n;
        const z = a[1] + ((b[1] - a[1]) * i) / n;
        const p = post(x, z);
        f.box(x - 0.08, p[1] - 0.2, z - 0.08, x + 0.08, p[1] + 1.25, z + 0.08, dark);
        if (prev) for (const h of [0.45, 0.95]) f.beam([prev[0], prev[1] + h, prev[2]], [p[0], p[1] + h, p[2]], 0.09, wood);
        prev = p;
      }
      const pieces = Math.max(1, Math.round(len / 12.8));
      for (let i = 0; i < pieces; i++) {
        const ax = a[0] + ((b[0] - a[0]) * i) / pieces;
        const az = a[1] + ((b[1] - a[1]) * i) / pieces;
        const bx = a[0] + ((b[0] - a[0]) * (i + 1)) / pieces;
        const bz = a[1] + ((b[1] - a[1]) * (i + 1)) / pieces;
        solids.push({ ax, az, bx, bz, r: 0.1, topA: at(ax, az) + 1.1, topB: at(bx, bz) + 1.1, bottom: Math.min(at(ax, az), at(bx, bz)) - 0.5 });
      }
    }
    const geo = f.build();
    owned.push(geo);
    const mesh = new THREE.Mesh(geo, materials.plain);
    mesh.castShadow = true;
    group.add(mesh);
  }

  // ── picnic tables on the lawn ─────────────────────────────────────────────
  for (const [x, z, yaw] of [[L.x - 6, L.z + 5, 0.3], [L.x + 5, L.z + 7, -0.4], [L.x - 3, L.z - 7, 1.2]]) {
    const y = at(x, z);
    out.turned(x, z, 1.9, 0.82, y + 0.74, y + 0.8, yaw, PAL.wood, SURF.wood);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (const v of [-0.7, 0.7]) out.turned(x + v * s, z + v * c, 1.9, 0.28, y + 0.4, y + 0.45, yaw, PAL.wood, SURF.wood);
    for (const u of [-0.7, 0.7]) out.turned(x + u * c, z - u * s, 0.1, 1.5, y, y + 0.74, yaw, PAL.woodDark, SURF.wood);
    solids.push({ ax: x, az: z, bx: x, bz: z, r: 1.0, topA: y + 0.8, topB: y + 0.8, bottom: y - 1 });
  }

  // ── put it together ───────────────────────────────────────────────────────
  const mesh = out.mesh(materials.out);
  if (mesh) group.add(mesh);
  for (const [s, mat, shadow] of [
    [soft, materials.plain, true],
    [glow, materials.glow, false],
    [trail, materials.flat, false],
  ]) {
    if (s.empty) continue;
    const geo = s.build();
    owned.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    group.add(m);
  }
  for (const o of objects) {
    group.add(o);
    owned.push(o.geometry);
  }
  return { group, owned, spots };
}

