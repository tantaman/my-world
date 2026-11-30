// The landing a whale-watching tour leaves from, made in code like everything
// else: vertex-coloured boxes, rods and quads gathered into a few meshes.
//
//   the walkway   plank decking on piles from the shore out to the pier head,
//                 stringers and bearers under it, rails along both sides, a
//                 lamp post every so often; as long as the site wants (10 to
//                 150 m), and up a ramp from the shore if the ground is lower
//   the pier head a platform along the boat's port side, level with her deck:
//                 fender piles and tyres on the boat's side, bollards, rails
//                 all round but at her gangway and where the walkway comes
//                 in, a life ring station, lamp posts, a bench, a bin, a coil
//                 of rope, crates and lobster traps
//   the kiosk     a little ticket hut on the shore, blue shingles, a window
//                 with a counter and a striped awning facing the pier, the
//                 tour's name on a board over it, a chalkboard sign out front
//                 saying WHALES TODAY! with a whale's tail on it, a rack of
//                 life jackets, flags; and a signpost by the water with a big
//                 whale tail on it
//
// Everything is built in the kiosk's own frame, `at` (x, z, and the ground's
// height there; yaw so that its +z faces the pier), and put in the world as a
// whole (render/origin.js). The walkway and head are given in world terms,
// and drawn there. Piles go down to the ground, wherever it is.
//
//   buildLanding({ at, pier, head, level, ground, name, kind, materials }) -> {
//     object   the group, placed and turned
//     solids   capsules in the world frame (world/solids.js): the walkway and
//              ramp, the head, rails, the kiosk, benches, crates...
//     window   { x, z }: where you stand to buy a ticket, in world terms
//     clear    [{ x, z, r }]: discs in world terms to keep plants off
//   }
//   at     { x, z, y, yaw }
//   pier   { a: { x, z }, b: { x, z }, top }   shore end, head end, planks' height
//   head   { x, z, yaw }   the middle of the head, and the boat's heading
//   level  the water's height at the berth
//   ground (x, z) -> the world height of the ground, or the seabed
//   kind   'coast' (a harbour pier) or 'river' (a smaller wooden landing)
//   materials  { paint, dark, metal, wood, glass } from boat.js's boatMaterials()

import * as THREE from 'three';
import { GANGWAY, HEAD, PIER } from './dims.js';
import { Fit, col, shade, meshes, railRun, railSolids, FLUKE } from './fittings.js';

const PAL = {
  plank: [col(0x8c7c64), col(0x7e6e58), col(0x9a8a70), col(0x72644f)],
  plankEdge: col(0x4f4333),
  pile: col(0x3e342a),
  pileWet: col(0x2f3a30),
  pileBand: col(0x6a6f72),
  beam: col(0x5b4c3a),
  rail: col(0xcfc9ba),
  ropeRail: col(0xd8cfb4),
  steel: col(0xaab0b5),
  iron: col(0x2a2d30),
  hiVis: col(0xe8b420),
  rubber: col(0x18181a),
  white: col(0xf1f2ee),
  teal: col(0x0d5c60),
  tealDeep: col(0x0f4650),
  orange: col(0xec7424),
  red: col(0xc23a2a),
  cream: col(0xf1e8d2),
  ink: col(0x15262a),
  wall: [col(0xd4dde0), col(0xc9d3d7)],
  trim: col(0xf4f4f0),
  underRoof: col(0xc9bb9c),
  underDeck: col(0x2a241c),
  shingle: [col(0x2f5f8a), col(0x2a5580), col(0x376b98), col(0x264d75)],
  counter: col(0x9a7a50),
  glass: col(0x1a2f3a),
  teak: col(0x8e6a3f),
  teakLight: col(0xb48a55),
  crate: [col(0xb59a6a), col(0xa88e60), col(0xc2a878)],
  crateDark: col(0x6e5a3a),
  trapWood: col(0x8a7050),
  trapMesh: col(0x7e8f6a),
  chalk: col(0xeeeee4),
  board: col(0x2d3a34),
  vest: col(0xe2541c),
  lamp: col(0xffe9b8),
  bin: col(0x2c4a3a),
  gravel: [col(0xb3a68e), col(0xa49880), col(0xbdb299)],
  paving: [col(0x9a9a96), col(0x8e8e8a)],
  stone: col(0x8a8780),
  buoy: [col(0xec7424), col(0xf1f2ee), col(0xd13a2a)],
};
const BUNTING = [col(0xd13a2a), col(0xf1f2ee), col(0x1f5fa8), col(0xe8c21a), col(0x23a65a)];

const DECK_W = 0.23; // m: a plank's width, laid 0.04 apart
const PILE_EVERY = 3; // m between pairs of piles
const LAMP_EVERY = 16; // m between lamp posts along the walkway
const KIOSK = { w: 2.8, d: 2.6, h: 2.4, ridge: 1.05 }; // m: the hut, and how far its ridge stands over its walls

const lerp = (a, b, t) => a + (b - a) * t;
const solid = (out, a, b, r, bottom, topA, topB = topA, extra = {}) => out.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r, bottom, topA, topB, ...extra });

export function buildLanding({ at, pier, head, level, ground, name, kind = 'coast', materials }) {
  const object = new THREE.Group();
  object.name = 'whale-landing';
  object.position.set(at.x, at.y, at.z);
  object.rotation.y = at.yaw;
  const C = Math.cos(at.yaw);
  const S = Math.sin(at.yaw);
  // the kiosk's frame ↔ the world's
  const local = (x, z) => [(x - at.x) * C - (z - at.z) * S, (x - at.x) * S + (z - at.z) * C];
  const world = (lx, lz) => ({ x: at.x + lx * C + lz * S, z: at.z - lx * S + lz * C });
  const gl = (lx, lz) => {
    const w = world(lx, lz);
    return ground(w.x, w.z) - at.y; // the ground's height in the kiosk's frame
  };
  const K = { paint: new Fit(), dark: new Fit(), metal: new Fit(), wood: new Fit(), glass: new Fit() };
  const solids = [];
  const clear = [];
  const river = kind === 'river';
  const nameText = String(name || 'WHALE TOURS').toUpperCase().replace(/[^A-Z0-9 '’.&!-]/g, '') || 'WHALE TOURS';
  const top = pier.top - at.y; // the planks' height in the kiosk's frame
  const lev = level - at.y;

  // ── Piles ─────────────────────────────────────────────────────────────────
  // a pile from the ground (or seabed) at (lx, lz) up to y: dark with a wet,
  // greener foot below the water, and a steel band at the waterline on a coast
  const pile = (lx, lz, y, r = river ? 0.1 : 0.14, cap = false) => {
    const foot = gl(lx, lz) - 0.7;
    const wet = Math.min(y, lev + 0.45);
    if (foot < wet) K.wood.cyl(lx, foot, lz, wet, r, PAL.pileWet, 8, r, false);
    K.wood.cyl(lx, Math.max(foot, wet), lz, y, r, PAL.pile, 8, r, true);
    if (!river && y > lev + 0.6) K.metal.cyl(lx, lev + 0.45, lz, lev + 0.52, r + 0.008, PAL.pileBand, 8, r + 0.008, false);
    if (cap) K.wood.ball(lx, y, lz, r * 0.95, PAL.pile, 4);
  };
  // a timber from a to b ([x, z]) at heights y0..y1, thick across
  const beam = (a, b, y0, y1, thick, color = PAL.beam) => K.wood.obox(a[0], a[1], b[0], b[1], y0, y1, thick, color, shade(color, 0.85), shade(color, 1.1));
  const lamp = (lx, lz, nx, nz, h = 3.1) => {
    // a black post, an arm over the walk, a lantern hung from its end
    K.metal.cyl(lx, top, lz, top + h, 0.04, PAL.iron, 8, 0.03);
    K.metal.cyl(lx, top, lz, top + 0.25, 0.07, PAL.iron, 8, 0.045);
    const ex = lx + nx * 0.55;
    const ez = lz + nz * 0.55;
    K.metal.rod([lx, top + h - 0.05, lz], [ex, top + h, ez], 0.022, PAL.iron, 6);
    K.metal.rod([lx, top + h - 0.5, lz], [lx + nx * 0.4, top + h - 0.08, lz + nz * 0.4], 0.014, PAL.iron, 4);
    K.metal.cyl(ex, top + h - 0.32, ez, top + h - 0.02, 0.09, PAL.lamp, 8, 0.12, false);
    K.metal.cyl(ex, top + h - 0.02, ez, top + h + 0.1, 0.13, PAL.iron, 8, 0.02);
    K.metal.cyl(ex, top + h - 0.36, ez, top + h - 0.32, 0.07, PAL.iron, 8);
  };

  // ── The walkway ───────────────────────────────────────────────────────────
  const hw = PIER.wid / 2;
  const A = local(pier.a.x, pier.a.z);
  let B = local(pier.b.x, pier.b.z);
  // the pier head, as a rectangle in the kiosk's frame
  const phi = head.yaw - at.yaw;
  const HC = local(head.x, head.z);
  const ex = [Math.cos(phi), -Math.sin(phi)]; // the head's +x
  const ez = [Math.sin(phi), Math.cos(phi)]; // the head's +z, her heading
  const hp = (x, z) => [HC[0] + ex[0] * x + ez[0] * z, HC[1] + ex[1] * x + ez[1] * z]; // head's frame -> kiosk's
  const inHead = (p) => {
    const dx = p[0] - HC[0];
    const dz = p[1] - HC[1];
    return [dx * ex[0] + dz * ex[1], dx * ez[0] + dz * ez[1]];
  };
  // the walkway runs a→b and ends where it meets the head: cut it there (or
  // run it on to the head if b falls short)
  {
    const ux0 = B[0] - A[0];
    const uz0 = B[1] - A[1];
    const l0 = Math.hypot(ux0, uz0) || 1;
    const dir = [ux0 / l0, uz0 / l0];
    const a = inHead(A);
    const d = [dir[0] * ex[0] + dir[1] * ex[1], dir[0] * ez[0] + dir[1] * ez[1]]; // direction in the head's frame
    // where the line a + t·d first enters the rectangle |x| ≤ w/2, |z| ≤ len/2
    let t0 = -Infinity;
    let t1 = Infinity;
    for (const [p, q, h] of [[a[0], d[0], HEAD.wid / 2], [a[1], d[1], HEAD.len / 2]]) {
      if (Math.abs(q) < 1e-9) {
        if (Math.abs(p) > h) t0 = Infinity;
        continue;
      }
      const ta = (-h - p) / q;
      const tb = (h - p) / q;
      t0 = Math.max(t0, Math.min(ta, tb));
      t1 = Math.min(t1, Math.max(ta, tb));
    }
    if (t0 < t1 && t0 > 0 && Number.isFinite(t0)) B = [A[0] + dir[0] * (t0 + 0.05), A[1] + dir[1] * (t0 + 0.05)];
  }
  const len = Math.max(0.5, Math.hypot(B[0] - A[0], B[1] - A[1]));
  const u = [(B[0] - A[0]) / len, (B[1] - A[1]) / len];
  const v = [u[1], -u[0]];
  const P = (s, t, y) => [A[0] + u[0] * s + v[0] * t, y, A[1] + u[1] * s + v[1] * t];
  const P2 = (s, t) => [A[0] + u[0] * s + v[0] * t, A[1] + u[1] * s + v[1] * t];
  // (a dark underlay, so the gaps between the planks are dark rather than water)
  K.wood.obox(...P2(0, 0), ...P2(len, 0), top - 0.1, top - 0.06, PIER.wid, PAL.underDeck, PAL.underDeck, PAL.underDeck, 'ae');
  // planks, a few shades, their ends dressed alike
  for (let s = 0, n = 0; s < len - 0.01; s += DECK_W + 0.04, n++) {
    const s1 = Math.min(len, s + DECK_W);
    const c = PAL.plank[(n * 7 + Math.floor(n / 5)) % 4];
    K.wood.facing(P(s, -hw, top), P(s, hw, top), P(s1, hw, top), P(s1, -hw, top), c, [0, 1, 0]);
    for (const t of [-hw, hw]) K.wood.facing(P(s, t, top), P(s1, t, top), P(s1, t, top - 0.07), P(s, t, top - 0.07), shade(c, 0.75), [v[0] * t, 0, v[1] * t]);
  }
  // stringers along each side, bearers across every pair of piles
  for (const t of [-hw + 0.13, hw - 0.13]) beam(P2(0, t), P2(len, t), top - 0.34, top - 0.07, 0.14);
  const nPairs = Math.max(1, Math.round(len / PILE_EVERY));
  for (let i = 0; i <= nPairs; i++) {
    const s = Math.min(len - 0.15, Math.max(0.15, (len * i) / nPairs));
    beam(P2(s, -hw - 0.04), P2(s, hw + 0.04), top - 0.3, top - 0.1, 0.12);
    for (const t of [-hw + 0.13, hw - 0.13]) {
      const p = P2(s, t);
      pile(p[0], p[1], top - 0.34);
    }
  }
  // her rails, along both sides: a timber post at each pair of piles, a top
  // rail, and below it a rope (a river landing) or a second rail
  const railTop = PIER.rail;
  const rails = [];
  for (const t of [-hw + 0.06, hw - 0.06]) {
    const pts = [];
    const sEnd = len;
    const k = Math.max(1, Math.round(sEnd / 2));
    for (let i = 0; i <= k; i++) {
      const p = P2(0.2 + ((sEnd - 0.2) * i) / k, t);
      pts.push([p[0], p[1], top, railTop]);
    }
    railRun(K.wood, pts, { post: 99, mids: river ? [0.45] : [0.4, 0.7], r: river ? 0.035 : 0.04, rt: river ? 0.04 : 0.05, color: river ? PAL.beam : PAL.rail });
    rails.push(pts.map((p) => [p[0], p[1]]));
  }
  for (const r of rails) {
    const w = r.map(([x, z]) => world(x, z));
    railSolids(solids, w.map((p) => [p.x, p.z]), pier.top);
  }
  // lamp posts along one side, and the shore end's
  for (let i = 1; i * (LAMP_EVERY / 2) < len; i += 1) {
    const s = (i * LAMP_EVERY) / 2 - LAMP_EVERY / 4;
    if (s > len - 1) break;
    if (len < 18 && i > 1) break;
    const side = i % 2 ? 1 : -1;
    const p = P2(s, side * (hw - 0.06));
    lamp(p[0], p[1], v[0] * -side, v[1] * -side);
  }
  // the shore end: a ramp up from the ground if the ground is lower than the planks
  {
    const g0 = gl(...P2(-0.2, 0));
    const dh = top - g0;
    if (dh > 0.3) {
      const rl = Math.min(14, Math.max(1.6, dh * 5));
      for (let s = -rl, n = 0; s < 0; s += DECK_W + 0.04, n++) {
        const s1 = Math.min(0, s + DECK_W);
        const y0 = lerp(g0 + 0.03, top, (s + rl) / rl);
        const y1 = lerp(g0 + 0.03, top, (s1 + rl) / rl);
        K.wood.facing(P(s, -hw, y0), P(s, hw, y0), P(s1, hw, y1), P(s1, -hw, y1), PAL.plank[n % 4], [0, 1, 0]);
      }
      for (const t of [-hw + 0.13, hw - 0.13]) beam(P2(-rl, t), P2(0, t), g0 - 0.1, g0 + 0.15, 0.14);
      solid(solids, world(...P2(-rl, 0)), world(...P2(0, 0)), hw, pier.top - 3, ground(...Object.values(world(...P2(-rl, 0)))) + 0.04, pier.top, { surface: 'boards' });
      clear.push({ ...world(...P2(-rl / 2, 0)), r: rl / 2 + 2.5 });
    }
  }
  solid(solids, world(...P2(-0.3, 0)), world(...P2(len, 0)), hw, pier.top - 3, pier.top, pier.top, { step: 0.5, surface: 'boards' });
  clear.push({ ...world(...P2(0, 0)), r: 3.5 });

  // ── The pier head ─────────────────────────────────────────────────────────
  // a platform HEAD.len × HEAD.wid, its planks across it, level with the boat's deck
  const hl = HEAD.len / 2;
  const hwid = HEAD.wid / 2;
  const hq = (x, y, z) => {
    const p = hp(x, z);
    return [p[0], y, p[1]];
  };
  K.wood.prism([hp(-hwid, -hl), hp(hwid, -hl), hp(hwid, hl), hp(-hwid, hl)], top - 0.1, top - 0.06, PAL.underDeck, PAL.underDeck);
  for (let z = -hl, n = 0; z < hl - 0.01; z += DECK_W + 0.04, n++) {
    const z1 = Math.min(hl, z + DECK_W);
    const c = PAL.plank[(n * 5 + 1) % 4];
    K.wood.facing(hq(-hwid, top, z), hq(hwid, top, z), hq(hwid, top, z1), hq(-hwid, top, z1), c, [0, 1, 0]);
  }
  // the fascia round its edge, and the bearers under it
  for (const [a, b] of [[[-hwid, -hl], [-hwid, hl]], [[hwid, -hl], [hwid, hl]], [[-hwid, -hl], [hwid, -hl]], [[-hwid, hl], [hwid, hl]]]) beam(hp(...a), hp(...b), top - 0.4, top - 0.01, 0.1, PAL.plankEdge);
  for (let z = -hl + 0.5; z < hl; z += PILE_EVERY) beam(hp(-hwid, z), hp(hwid, z), top - 0.34, top - 0.12, 0.14);
  for (let z = -hl + 0.15, i = 0; z <= hl + 0.01; z += (HEAD.len - 0.3) / 8, i++) {
    // piles along both long sides: those on her side stand up beside the deck as fender piles
    const pa = hp(-hwid, z);
    pile(pa[0], pa[1], top + 0.38, 0.14, true);
    const pb = hp(hwid - 0.1, z);
    pile(pb[0], pb[1], top - 0.34);
  }
  for (const z of [-hl + 0.15, hl - 0.15]) {
    const p = hp(0, z);
    pile(p[0], p[1], top - 0.34);
  }
  // bollards along her side, not in front of her gangway, and a tyre hung on
  // her side of the platform between them
  const open = (z) => Math.abs(z - GANGWAY.z) < GANGWAY.wid / 2 + 0.5;
  for (const z of [-hl + 1.4, -7, -4.2, 3, 6.5, 9.5, hl - 1.4]) {
    if (open(z)) continue;
    const p = hp(-hwid + 0.3, z);
    K.metal.cyl(p[0], top, p[1], top + 0.42, 0.09, PAL.iron, 10, 0.075);
    K.metal.cyl(p[0], top + 0.42, p[1], top + 0.47, 0.13, PAL.iron, 10);
    K.metal.cyl(p[0], top + 0.34, p[1], top + 0.36, 0.115, PAL.hiVis, 10);
    solid(solids, world(...p), world(...p), 0.13, pier.top - 0.3, pier.top + 0.45);
  }
  for (let z = -hl + 2.6; z < hl - 1; z += 2.7) {
    if (open(z) || open(z + 0.7)) continue;
    const c = hp(-hwid - 0.1, z);
    K.dark.ring([c[0] + ex[0] * 0, top - 0.36, c[1]], [ex[0], 0, ex[1]], 0.25, 0.1, PAL.rubber, null, 14, 6);
    const e = hp(-hwid, z);
    K.metal.rod([e[0], top - 0.05, e[1]], [c[0], top - 0.2, c[1]], 0.012, PAL.iron, 4);
  }
  // her rails: along her side except in front of her gangway, along the far
  // side, and across the ends, with a gap where the walkway comes in
  {
    const entry = inHead(B); // where the walkway meets the head, in its frame
    const gapSide = Math.abs(entry[0]) > hwid - 0.3 ? (entry[0] > 0 ? 'x+' : 'x-') : Math.abs(entry[1]) > hl - 0.3 ? (entry[1] > 0 ? 'z+' : 'z-') : null;
    const gapAt = gapSide && gapSide[0] === 'x' ? entry[1] : entry[0];
    const gapW = hw + 0.15;
    const run = (side, from, to, gaps) => {
      // a rail along one side of the platform (side 'x-': x = -hwid..., along z)
      const list = [];
      let cur = from;
      for (const [g0, g1] of gaps) {
        if (g0 > cur) list.push([cur, g0]);
        cur = Math.max(cur, g1);
      }
      if (cur < to) list.push([cur, to]);
      for (const [a, b] of list) {
        const k = Math.max(1, Math.round((b - a) / 2));
        const seg = [];
        for (let i = 0; i <= k; i++) {
          const w = lerp(a, b, i / k);
          const p = side[0] === 'x' ? hp((side === 'x+' ? 1 : -1) * (hwid - 0.06), w) : hp(w, (side === 'z+' ? 1 : -1) * (hl - 0.06));
          seg.push([p[0], p[1], top, railTop]);
        }
        railRun(K.wood, seg, { post: 99, mids: river ? [0.45] : [0.4, 0.7], r: river ? 0.035 : 0.04, rt: river ? 0.04 : 0.05, color: river ? PAL.beam : PAL.rail });
        const wpts = seg.map((p) => world(p[0], p[1]));
        railSolids(solids, wpts.map((p) => [p.x, p.z]), pier.top);
      }
    };
    const gapsFor = (s) => (gapSide === s ? [[gapAt - gapW, gapAt + gapW]] : []);
    run('x+', -hl + 0.06, hl - 0.06, gapsFor('x+'));
    run('x-', -hl + 0.06, hl - 0.06, [[GANGWAY.z - GANGWAY.wid / 2 - 0.2, GANGWAY.z + GANGWAY.wid / 2 + 0.2], ...gapsFor('x-')]);
    run('z+', -hwid + 0.06, hwid - 0.06, gapsFor('z+'));
    run('z-', -hwid + 0.06, hwid - 0.06, gapsFor('z-'));
  }
  // the platform as floor: rows of capsules across it
  for (let z = -hl + 0.5; z <= hl - 0.4; z += 0.95) {
    const a = world(...hp(-hwid + 0.7, z));
    const b = world(...hp(hwid - 0.7, z));
    solid(solids, a, b, 0.72, pier.top - 3, pier.top, pier.top, { step: 0.5, surface: 'boards' });
  }
  // the head's lamps, the life ring station, a bench and a bin, a coil of rope
  for (const z of [-hl + 2.2, hl - 2.2]) {
    const p = hp(hwid - 0.25, z);
    const d = hp(hwid - 0.25 - 1, z);
    lamp(p[0], p[1], d[0] - p[0], d[1] - p[1], 3.2);
    solid(solids, world(...p), world(...p), 0.1, pier.top - 0.3, pier.top + 3);
  }
  {
    const z = 7.4;
    const p = hp(hwid - 0.35, z);
    // a white post, the ring on a hook, a sign
    K.paint.box(p[0] - 0.06, top, p[1] - 0.06, p[0] + 0.06, top + 1.7, p[1] + 0.06, PAL.white);
    K.paint.ring([p[0] + ex[0] * -0.12, top + 1.1, p[1] + ex[1] * -0.12], [ex[0], 0, ex[1]], 0.27, 0.065, PAL.white, PAL.orange, 20, 6);
    K.paint.glyphs('LIFE RING', [p[0] + ex[0] * -0.07, top + 1.55, p[1] + ex[1] * -0.07], [ez[0], 0, ez[1]], [0, 1, 0], 0.012, PAL.red, true);
    solid(solids, world(...p), world(...p), 0.1, pier.top - 0.3, pier.top + 1.7);
  }
  // a bench facing her, against the far rail, and a bin beside it
  {
    const z = -7.5;
    const cx = hwid - 0.55;
    const bp = (x, zz) => hp(x, zz);
    for (const [x0, x1, y0, y1, c] of [[cx - 0.25, cx + 0.25, 0.42, 0.46, PAL.teak], [cx + 0.2, cx + 0.25, 0.46, 0.9, PAL.teak]]) {
      const a = bp(x0, z - 0.8);
      const b = bp(x1, z + 0.8);
      const aa = bp(x0, z + 0.8);
      const bb = bp(x1, z - 0.8);
      K.wood.prism([a, bb, b, aa], top + y0, top + y1, c, shade(c, 0.85));
    }
    for (const dz of [-0.65, 0.65]) {
      const a = bp(cx - 0.22, z + dz - 0.03);
      const b = bp(cx + 0.22, z + dz + 0.03);
      K.metal.box(Math.min(a[0], b[0]), top, Math.min(a[1], b[1]), Math.max(a[0], b[0]), top + 0.42, Math.max(a[1], b[1]), PAL.iron);
    }
    const a = world(...bp(cx, z - 0.65));
    const b = world(...bp(cx, z + 0.65));
    solid(solids, a, b, 0.3, pier.top - 0.3, pier.top + 0.46);
    // the bin
    const bn = bp(cx, z + 1.4);
    K.dark.cyl(bn[0], top, bn[1], top + 0.75, 0.22, PAL.bin, 12, 0.25);
    K.dark.cyl(bn[0], top + 0.75, bn[1], top + 0.8, 0.27, shade(PAL.bin, 0.8), 12);
    solid(solids, world(...bn), world(...bn), 0.27, pier.top - 0.3, pier.top + 0.8);
  }
  {
    const p = hp(-0.2, hl - 1.2);
    K.dark.ring([p[0], top + 0.05, p[1]], [0, 1, 0], 0.26, 0.07, PAL.ropeRail, shade(PAL.ropeRail, 0.8), 16, 5);
    K.dark.ring([p[0], top + 0.12, p[1]], [0, 1, 0], 0.2, 0.06, PAL.ropeRail, shade(PAL.ropeRail, 0.85), 14, 5);
  }
  // crates and lobster traps stacked at the far end
  {
    const crate = (x, z, y, yaw, s = 0.6) => {
      const c = PAL.crate[Math.abs(Math.round(x * 7 + z * 3)) % 3];
      const p = (a, b) => {
        const q = hp(x + a * Math.cos(yaw) + b * Math.sin(yaw), z - a * Math.sin(yaw) + b * Math.cos(yaw));
        return q;
      };
      const h = s / 2;
      K.wood.prism([p(-h, -h), p(h, -h), p(h, h), p(-h, h)], top + y, top + y + s * 0.8, c, shade(c, 0.9));
      // the slats
      for (const dy of [0.18, 0.4, 0.62]) {
        const a = p(-h - 0.004, -h - 0.004);
        const b = p(h + 0.004, h + 0.004);
        const aa = p(-h - 0.004, h + 0.004);
        const bb = p(h + 0.004, -h - 0.004);
        K.wood.prism([a, bb, b, aa], top + y + dy * s, top + y + dy * s + 0.025, PAL.crateDark, PAL.crateDark);
      }
    };
    crate(0.7, 11.4, 0, 0.2);
    crate(0.55, 12.2, 0, -0.1);
    crate(-0.45, 12.2, 0, 0.05);
    crate(0.65, 11.8, 0.48, 0.3, 0.55);
    const trap = (x, z, y, yaw) => {
      // a lobster trap: a wooden frame, a half-round of netting over it, a funnel at the end
      const p = (a, b) => hp(x + a * Math.cos(yaw) + b * Math.sin(yaw), z - a * Math.sin(yaw) + b * Math.cos(yaw));
      const q = (a, yy, b) => {
        const w = p(a, b);
        return [w[0], top + y + yy, w[1]];
      };
      const L = 0.45;
      const W = 0.28;
      K.wood.prism([p(-L, -W), p(L, -W), p(L, W), p(-L, W)], top + y, top + y + 0.04, PAL.trapWood, PAL.trapWood);
      for (const a of [-L, L]) for (const b of [-W, W]) K.wood.rod(q(a, 0, b), q(a, 0.28, b), 0.02, PAL.trapWood, 4);
      for (const b of [-W, W]) K.wood.rod(q(-L, 0.28, b), q(L, 0.28, b), 0.018, PAL.trapWood, 4);
      // the netting, as a few hoops and rails
      for (let i = 0; i <= 8; i++) {
        const a = lerp(-L, L, i / 8);
        const arc = [];
        for (let j = 0; j <= 6; j++) {
          const th = (j / 6) * Math.PI;
          arc.push(q(a, 0.28 + Math.sin(th) * 0.12, -W * Math.cos(th)));
        }
        K.wood.line(arc, 0.004, PAL.trapMesh, 4);
      }
      for (let j = 1; j < 6; j++) {
        const th = (j / 6) * Math.PI;
        K.wood.rod(q(-L, 0.28 + Math.sin(th) * 0.12, -W * Math.cos(th)), q(L, 0.28 + Math.sin(th) * 0.12, -W * Math.cos(th)), 0.004, PAL.trapMesh, 4);
      }
    };
    trap(-0.2, 10.7, 0, 0.1);
    trap(-0.15, 10.75, 0.4, -0.05);
    trap(0.8, 9.9, 0, 1.5);
    // a buoy on a line
    const b = hp(-0.9, 11.0);
    K.paint.ball(b[0], top + 0.2, b[1], 0.18, PAL.buoy[0], 6);
    K.paint.cyl(b[0], top + 0.34, b[1], top + 0.5, 0.025, PAL.white, 6);
    for (const [x, z] of [[0.7, 11.4], [-0.45, 12.2]]) {
      const w = world(...hp(x, z));
      solid(solids, w, w, 0.42, pier.top - 0.3, pier.top + 0.9);
    }
    for (const [x, z] of [[-0.2, 10.7], [0.8, 9.9]]) {
      const w = world(...hp(x, z));
      solid(solids, w, w, 0.38, pier.top - 0.3, pier.top + 0.7);
    }
  }
  clear.push({ ...world(...HC), r: Math.max(HEAD.len, HEAD.wid) / 2 + 2 });

  const { window: windowAt } = kiosk({ K, solids, clear, at, A, u, v, len, top, gl, world, local, nameText, river, hw, P2 });

  const mats = materials;
  meshes(object, [
    [K.paint, mats.paint, 'paint'],
    [K.dark, mats.dark, 'dark'],
    [K.metal, mats.metal, 'metal'],
    [K.wood, mats.wood, 'wood'],
    [K.glass, mats.glass, 'glass'],
  ]);
  return {
    object,
    solids,
    window: windowAt,
    clear,
    dispose() {
      object.traverse((o) => o.isMesh && o.geometry.dispose());
    },
  };
}

// ── The kiosk ───────────────────────────────────────────────────────────────
// A ticket hut on the shore: its +z faces the pier. Heights are in the
// kiosk's frame (y = 0 at the ground under its middle); `gl` gives the ground's.
function kiosk(E) {
  const { K, solids, clear, at, A, gl, world, nameText, river } = E;
  const D = KIOSK;
  const x0 = -D.w / 2;
  const x1 = D.w / 2;
  const z0 = -D.d / 2;
  const z1 = D.d / 2;
  const PORCH = 1.25; // m the porch stands out in front
  // the floor: a little above the highest ground under the hut and its porch
  const y0 = Math.max(gl(x0, z0), gl(x1, z0), gl(x0, z1 + PORCH), gl(x1, z1 + PORCH), gl(0, 0)) + 0.14;
  const wy = (y) => y + at.y; // a height in the kiosk's frame → the world's
  const wallC = PAL.wall[0];
  const sol = (a, b, r, bottom, top, extra = {}) => solid(solids, world(a[0], a[1]), world(b[0], b[1]), r, wy(bottom), wy(top), wy(top), extra);

  // on stone blocks at the corners and a skirt board, off the damp ground
  for (const [x, z] of [[x0 + 0.2, z0 + 0.2], [x1 - 0.2, z0 + 0.2], [x0 + 0.2, z1 - 0.2], [x1 - 0.2, z1 - 0.2], [0, z0 + 0.2], [0, z1 - 0.2]]) K.paint.box(x - 0.16, gl(x, z) - 0.25, z - 0.16, x + 0.16, y0 - 0.1, z + 0.16, PAL.stone);
  K.wood.box(x0, y0 - 0.12, z0, x1, y0, z1, PAL.beam);
  // the porch in front: boards across, a lip, and a step down if the ground falls away
  for (let z = z1, n = 0; z < z1 + PORCH; z += 0.16, n++) K.wood.box(-1.5, y0 - 0.06, z, 1.5, y0, Math.min(z1 + PORCH, z + 0.14), PAL.plank[n % 4]);
  K.wood.box(-1.5, y0 - 0.18, z1 + PORCH - 0.04, 1.5, y0 - 0.04, z1 + PORCH, PAL.beam);
  K.wood.box(-1.5, y0 - 0.18, z1, -1.46, y0 - 0.04, z1 + PORCH, PAL.beam);
  K.wood.box(1.46, y0 - 0.18, z1, 1.5, y0 - 0.04, z1 + PORCH, PAL.beam);
  const gF = Math.min(gl(-1.3, z1 + PORCH + 0.4), gl(1.3, z1 + PORCH + 0.4), gl(0, z1 + PORCH + 0.4));
  let stepTop = null;
  if (y0 - gF > 0.25) {
    stepTop = (y0 + gF) / 2;
    K.wood.box(-1.2, gF - 0.2, z1 + PORCH, 1.2, stepTop, z1 + PORCH + 0.7, PAL.plank[1]);
    K.wood.box(-1.2, stepTop, z1 + PORCH, 1.2, stepTop + 0.03, z1 + PORCH + 0.7, PAL.plank[2]);
  }

  // the walls: clapboards, the front with its window
  const box = (a, b, c, d, e, f, color) => K.paint.box(a, b, c, d, e, f, color);
  box(x0, y0, z1 - 0.1, x1, y0 + 1.0, z1, wallC);
  box(x0, y0 + 1.95, z1 - 0.1, x1, y0 + D.h, z1, wallC);
  box(x0, y0 + 1.0, z1 - 0.1, -0.75, y0 + 1.95, z1, wallC);
  box(0.75, y0 + 1.0, z1 - 0.1, x1, y0 + 1.95, z1, wallC);
  box(x0, y0, z0, x1, y0 + D.h, z0 + 0.1, wallC);
  box(x0, y0, z0, x0 + 0.1, y0 + D.h, z1, wallC);
  box(x1 - 0.1, y0, z0, x1, y0 + D.h, z1, wallC);
  box(x0, y0, z0, x1, y0 + 0.02, z1, PAL.counter); // the floor inside
  // the grooves between the boards, drawn as thin dark lines a hair proud
  const groove = shade(wallC, 0.78);
  for (let y = y0 + 0.14; y < y0 + D.h - 0.05; y += 0.14) {
    const fl = (xa, xb) => K.paint.quad([xa, y, z1 + 0.002], [xb, y, z1 + 0.002], [xb, y + 0.012, z1 + 0.002], [xa, y + 0.012, z1 + 0.002], [0, 0, 1], groove);
    if (y < y0 + 0.98 || y > y0 + 1.95) fl(x0, x1);
    else {
      fl(x0, -0.78);
      fl(0.78, x1);
    }
    K.paint.quad([x0, y, z0 - 0.002], [x0, y + 0.012, z0 - 0.002], [x1, y + 0.012, z0 - 0.002], [x1, y, z0 - 0.002], [0, 0, -1], groove);
    K.paint.quad([x0 - 0.002, y, z0], [x0 - 0.002, y, z1], [x0 - 0.002, y + 0.012, z1], [x0 - 0.002, y + 0.012, z0], [-1, 0, 0], groove);
    K.paint.quad([x1 + 0.002, y, z1], [x1 + 0.002, y, z0], [x1 + 0.002, y + 0.012, z0], [x1 + 0.002, y + 0.012, z1], [1, 0, 0], groove);
  }
  // corner boards
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) K.paint.box(x - 0.06, y0, z - 0.06, x + 0.06, y0 + D.h, z + 0.06, PAL.trim);
  // the window: trimmed in white, dark glass behind, a mullion, the inside seen through it
  K.glass.facing([-0.75, y0 + 1.0, z1 - 0.05], [0.75, y0 + 1.0, z1 - 0.05], [0.75, y0 + 1.95, z1 - 0.05], [-0.75, y0 + 1.95, z1 - 0.05], PAL.glass, [0, 0, 1]);
  K.paint.box(-0.78, y0 + 1.95, z1, 0.78, y0 + 2.0, z1 + 0.04, PAL.trim);
  K.paint.box(-0.8, y0 + 0.97, z1, 0.8, y0 + 1.0, z1 + 0.04, PAL.trim);
  for (const x of [-0.78, 0.75]) K.paint.box(x, y0 + 1.0, z1, x + 0.03, y0 + 1.95, z1 + 0.04, PAL.trim);
  K.paint.box(-0.012, y0 + 1.0, z1 - 0.04, 0.012, y0 + 1.95, z1 + 0.01, PAL.trim);
  // (the inside: a shelf of things and a till, seen through the glass)
  K.dark.box(-0.7, y0 + 0.02, z0 + 0.1, 0.7, y0 + 0.9, z0 + 0.4, PAL.counter);
  K.dark.box(-0.3, y0 + 0.9, z0 + 0.15, 0.1, y0 + 1.05, z0 + 0.4, PAL.iron);
  K.paint.box(-0.6, y0 + 1.3, z0 + 0.1, 0.6, y0 + 1.34, z0 + 0.3, PAL.teakLight);
  for (let i = 0; i < 5; i++) K.paint.box(-0.55 + i * 0.22, y0 + 1.34, z0 + 0.12, -0.55 + i * 0.22 + 0.14, y0 + 1.34 + 0.1 + (i % 2) * 0.06, z0 + 0.28, PAL.buoy[i % 3]);
  // the counter shelf, on brackets, with a bell on it
  K.wood.box(-0.95, y0 + 1.0, z1, 0.95, y0 + 1.045, z1 + 0.4, PAL.counter);
  for (const x of [-0.85, 0.85]) K.wood.rod([x, y0 + 0.62, z1 + 0.02], [x, y0 + 1.0, z1 + 0.34], 0.018, PAL.beam, 4);
  K.metal.cyl(0.55, y0 + 1.045, z1 + 0.22, y0 + 1.1, 0.045, col(0xc8a050), 8, 0.03);
  K.metal.ball(0.55, y0 + 1.1, z1 + 0.22, 0.02, col(0xc8a050), 4);
  // the awning: stripes of teal and white sloping out over the counter
  for (let i = 0; i < 11; i++) {
    const xa = -1.1 + i * 0.2;
    const c = i % 2 ? PAL.white : PAL.teal;
    const f = [xa, y0 + 1.98, z1 + 0.95];
    K.paint.facing([xa, y0 + 2.22, z1 + 0.02], [xa + 0.2, y0 + 2.22, z1 + 0.02], [xa + 0.2, y0 + 1.98, z1 + 0.95], f, c, [0, 1, 0.2]);
    K.paint.facing([xa, y0 + 2.215, z1 + 0.02], [xa + 0.2, y0 + 2.215, z1 + 0.02], [xa + 0.2, y0 + 1.975, z1 + 0.95], [xa, y0 + 1.975, z1 + 0.95], shade(c, 0.8), [0, -1, -0.2]);
    K.paint.facing([xa, y0 + 1.98, z1 + 0.95], [xa + 0.2, y0 + 1.98, z1 + 0.95], [xa + 0.2, y0 + 1.8, z1 + 0.97], [xa, y0 + 1.8, z1 + 0.97], c, [0, 0, 1]);
  }
  for (const x of [-1.1, 1.1]) K.metal.rod([x, y0 + 2.22, z1 + 0.02], [x, y0 + 1.97, z1 + 0.95], 0.014, PAL.iron, 4);
  // TICKETS, on a little board hung under the awning's edge
  K.paint.box(-0.5, y0 + 1.6, z1 + 0.5, 0.5, y0 + 1.76, z1 + 0.515, PAL.tealDeep);
  K.paint.glyphs('TICKETS', [0, y0 + 1.68, z1 + 0.52], [1, 0, 0], [0, 1, 0], 0.017, PAL.cream, true);
  for (const x of [-0.45, 0.45]) K.metal.rod([x, y0 + 1.76, z1 + 0.505], [x, y0 + 1.95, z1 + 0.56], 0.006, PAL.iron, 4);
  // the board of tours by the window
  K.wood.box(0.85, y0 + 1.05, z1, 1.3, y0 + 1.85, z1 + 0.025, PAL.board);
  K.paint.glyphs('TOURS', [1.075, y0 + 1.72, z1 + 0.027], [1, 0, 0], [0, 1, 0], 0.016, PAL.chalk, true);
  K.paint.glyphs('DAILY', [1.075, y0 + 1.58, z1 + 0.027], [1, 0, 0], [0, 1, 0], 0.016, PAL.chalk, true);
  K.paint.glyphs('10 1 3', [1.075, y0 + 1.4, z1 + 0.027], [1, 0, 0], [0, 1, 0], 0.016, PAL.cream, true);
  K.paint.glyphs('ADULT 40', [1.075, y0 + 1.22, z1 + 0.027], [1, 0, 0], [0, 1, 0], 0.011, PAL.chalk, true);
  // a door in the side, plank, with a handle; a life ring on the other wall
  K.wood.box(x1, y0 + 0.02, -0.2, x1 + 0.03, y0 + 2.05, 0.7, PAL.beam);
  K.metal.rod([x1 + 0.04, y0 + 1.0, 0.55], [x1 + 0.04, y0 + 1.2, 0.55], 0.014, PAL.iron, 4);
  K.paint.ring([x0 - 0.05, y0 + 1.5, 0.1], [1, 0, 0], 0.3, 0.07, PAL.white, PAL.orange, 20, 6);

  // the roof: a gable, ridge along x, blue shingles in rows, overhanging
  const yE = y0 + D.h - 0.05; // the eaves
  const yR = y0 + D.h + D.ridge; // the ridge
  const hx = D.w / 2 + 0.28;
  for (const side of [1, -1]) {
    const zE = side * (z1 + 0.5);
    const rows = 10;
    const cols = Math.ceil((hx * 2) / 0.25);
    for (let r = 0; r < rows; r++) {
      const t0 = r / rows;
      const t1 = (r + 1) / rows;
      const at_ = (t, x) => [x, lerp(yE, yR, t), lerp(zE, 0, t)];
      for (let c = 0; c < cols; c++) {
        const xa = -hx + (c * hx * 2) / cols;
        const xb = -hx + ((c + 1) * hx * 2) / cols - 0.012;
        const col2 = PAL.shingle[(r * 3 + c * 5 + (r % 2) * 2) % 4];
        const nrm = [0, 1.0, side * 0.55];
        K.paint.facing(at_(t0, xa), at_(t0, xb), at_(t1, xb), at_(t1, xa), col2, nrm);
        // the thickness of each shingle's lower edge
        const lo = (x) => [x, lerp(yE, yR, t0) - 0.025, lerp(zE, 0, t0)];
        K.paint.facing(at_(t0, xa), at_(t0, xb), lo(xb), lo(xa), shade(col2, 0.6), [0, 0, side]);
      }
    }
    // its underside
    K.paint.facing([-hx, yE - 0.03, zE], [hx, yE - 0.03, zE], [hx, yR - 0.03, 0], [-hx, yR - 0.03, 0], PAL.underRoof, [0, -1, -side * 0.55]);
    // the fascia along the eave
    K.paint.box(-hx, yE - 0.12, side * (z1 + 0.5) - 0.03, hx, yE + 0.02, side * (z1 + 0.5) + 0.03, PAL.trim);
  }
  K.paint.box(-hx, yR - 0.02, -0.07, hx, yR + 0.06, 0.07, PAL.shingle[3]);
  // the gable ends under the roof, and the barge boards along its edges
  for (const x of [x0, x1]) {
    const n = [x < 0 ? -1 : 1, 0, 0];
    const f = (z, y) => [x, y, z];
    K.paint.facing(f(z0, y0 + D.h), f(z1, y0 + D.h), f(0, yR - 0.05), f(0, yR - 0.05), PAL.wall[1], n);
  }
  for (const x of [-hx, hx]) for (const side of [1, -1]) K.metal.rod([x, yE, side * (z1 + 0.5)], [x, yR, 0], 0.025, PAL.trim, 4);

  // its name on a board standing over the front eave, two lines in raised letters
  {
    const words = nameText.split(' ');
    const half2 = Math.ceil(words.length / 2);
    const lines = words.length > 1 ? [words.slice(0, half2).join(' '), words.slice(half2).join(' ')] : [nameText];
    const longest = Math.max(...lines.map((l) => l.length));
    const px = Math.min(0.032, 1.9 / (longest * 6));
    const bh = lines.length * (px * 8) + 0.14;
    const zb = z1 + 0.46;
    const yb = yE + 0.05;
    K.wood.box(-1.35, yb, zb - 0.03, 1.35, yb + bh, zb + 0.03, PAL.tealDeep);
    K.wood.box(-1.38, yb - 0.02, zb - 0.04, 1.38, yb + 0.03, zb + 0.04, PAL.beam);
    K.wood.box(-1.38, yb + bh - 0.03, zb - 0.04, 1.38, yb + bh + 0.02, zb + 0.04, PAL.beam);
    lines.forEach((l, i) => K.paint.words(l, 0, yb + bh - 0.07 - px * 3.5 - i * px * 8, zb + 0.032, 0, 1, px, i ? PAL.orange : PAL.cream, { deep: 0.008 }));
    for (const x of [-1.18, 1.18]) K.paint.shape(FLUKE, [x, yb + bh * 0.2, zb + 0.032], [0.3, 0, 0], [0, 0.3, 0], PAL.cream, [0, 0, 1]);
    for (const x of [-1.2, 1.2]) K.metal.rod([x, yb, zb], [x * 1.02, yE - 0.05 + 0.18, zb - 0.3], 0.012, PAL.iron, 4);
  }

  // out front: the life jackets on a rail, between two posts
  {
    const rx0 = 1.7;
    const rx1 = 3.4;
    const rz = z1 + 0.5;
    for (const x of [rx0, rx1]) K.wood.box(x - 0.045, gl(x, rz) - 0.3, rz - 0.045, x + 0.045, gl(x, rz) + 1.85, rz + 0.045, PAL.beam);
    K.wood.box(rx0, gl(rx0, rz) + 1.68, rz - 0.03, rx1, gl(rx1, rz) + 1.74, rz + 0.03, PAL.beam);
    const gR = gl((rx0 + rx1) / 2, rz);
    for (let i = 0; i < 7; i++) {
      const x = rx0 + 0.15 + i * ((rx1 - rx0 - 0.3) / 6);
      K.dark.box(x - 0.14, gR + 1.15, rz - 0.07, x + 0.14, gR + 1.68, rz + 0.07, PAL.vest);
      K.dark.box(x - 0.14, gR + 1.46, rz - 0.075, x + 0.14, gR + 1.5, rz + 0.075, PAL.rubber);
      K.dark.box(x - 0.025, gR + 1.15, rz - 0.075, x + 0.025, gR + 1.68, rz + 0.075, PAL.rubber);
    }
    K.paint.box(rx0 + 0.2, gR + 1.78, rz - 0.015, rx1 - 0.2, gR + 1.95, rz + 0.015, PAL.cream);
    K.paint.glyphs('LIFE JACKETS', [(rx0 + rx1) / 2, gR + 1.865, rz + 0.02], [1, 0, 0], [0, 1, 0], 0.011, PAL.red, true);
    K.paint.glyphs('LIFE JACKETS', [(rx0 + rx1) / 2, gR + 1.865, rz - 0.02], [-1, 0, 0], [0, 1, 0], 0.011, PAL.red, true);
    sol([rx0, rz], [rx1, rz], 0.2, gR - 1, gR + 1.8);
  }

  // the chalkboard A-frame, out in front, a little turned
  {
    const cx = -1.95;
    const cz = z1 + 1.55;
    const yaw = 0.35;
    const cy = gl(cx, cz);
    const Cy = Math.cos(yaw);
    const Sy = Math.sin(yaw);
    const pt = (x, y, z) => [cx + x * Cy + z * Sy, cy + y, cz - x * Sy + z * Cy];
    const dir = (x, y, z) => [x * Cy + z * Sy, y, -x * Sy + z * Cy];
    const H = 0.95;
    const W = 0.62;
    const lean = 0.28;
    for (const side of [1, -1]) {
      // the board, framed in wood: top at the hinge, foot out toward `side`
      const top0 = [0, H, 0];
      const foot = [0, 0, side * lean];
      const along = [0, top0[1] - foot[1], top0[2] - foot[2]];
      const L = Math.hypot(...along);
      const v = [0, along[1] / L, along[2] / L];
      const mid = [0, H / 2, (side * lean) / 2];
      const P4 = (a, b) => pt(a, mid[1] + v[1] * b, mid[2] + v[2] * b);
      const u2 = dir(side, 0, 0); // across it, to the right seen from the front
      const v2 = dir(0, v[1], v[2]);
      // the board face
      const nf = dir(0, Math.abs(v[2]) * 1, side * Math.abs(v[1]) * 0.3);
      K.wood.facing(P4(-W / 2, -L / 2), P4(W / 2, -L / 2), P4(W / 2, L / 2), P4(-W / 2, L / 2), side > 0 ? PAL.board : shade(PAL.board, 0.9), nf);
      // the frame
      for (const [a, b, c2, d] of [[-W / 2, -L / 2, W / 2, -L / 2], [-W / 2, L / 2, W / 2, L / 2], [-W / 2, -L / 2, -W / 2, L / 2], [W / 2, -L / 2, W / 2, L / 2]]) K.wood.rod(P4(a, b), P4(c2, d), 0.022, PAL.teakLight, 4);
      if (side > 0) {
        const face = (yy, text, px, color, small = false) => K.paint.glyphs(text, [P4(0, yy)[0], P4(0, yy)[1], P4(0, yy)[2]].map((q, i) => q + nf[i] * 0.012), u2.map((q) => q * (side > 0 ? 1 : -1)), v2, px, color, small);
        face(0.3, 'WHALES', 0.0135, PAL.chalk);
        face(0.17, 'TODAY!', 0.0135, PAL.chalk);
        // a whale's tail in chalk, with waves under it
        const tc = P4(0, -0.31);
        const off = nf.map((q) => (q / Math.hypot(...nf)) * 0.008);
        K.paint.shape(FLUKE, [tc[0] + off[0], tc[1] + off[1], tc[2] + off[2]], u2.map((q) => q * 0.34), v2.map((q) => q * 0.34), PAL.chalk, nf);
        for (let k = 0; k < 6; k++) {
          const a = P4(-0.2 + k * 0.08, -0.33);
          const b = P4(-0.2 + k * 0.08 + 0.06, -0.33 + 0.025 * (k % 2 ? -1 : 1));
          K.paint.rod([a[0] + off[0], a[1] + off[1], a[2] + off[2]], [b[0] + off[0], b[1] + off[1], b[2] + off[2]], 0.006, PAL.chalk, 4);
        }
      }
    }
    K.wood.rod(pt(0, H, 0), pt(0, H - 0.08, 0), 0.03, PAL.teakLight, 4);
    const w = world(cx, cz);
    solid(solids, w, w, 0.34, wy(cy - 1), wy(cy + H));
  }

  // flags: two poles in front of the hut, a pennant string between them
  {
    const poles = [[-2.05, z1 + 0.3], [2.1, z1 + 2.3]];
    const tops = [];
    poles.forEach(([x, z], i) => {
      const g = gl(x, z);
      const h = i ? 4.4 : 4.9;
      K.metal.rod([x, g - 0.3, z], [x, g + h, z], 0.032, PAL.steel, 6, true);
      K.metal.ball(x, g + h + 0.04, z, 0.05, col(0xd8b050), 5);
      tops.push([x, g + h - 0.15, z]);
      // the flag, flying toward +x
      const fw = 0.95;
      const fh = 0.6;
      const y = g + h - 0.08;
      for (const side of [1, -1]) {
        K.paint.facing([x, y, z + side * 0.003], [x + fw, y - 0.02, z + side * 0.003], [x + fw, y - fh, z + side * 0.003], [x, y - fh + 0.02, z + side * 0.003], i ? PAL.orange : PAL.teal, [0, 0, side]);
        if (!i) K.paint.shape(FLUKE, [x + fw * 0.5, y - fh * 0.9, z + side * 0.008], [side * 0.5, 0, 0], [0, 0.55, 0], PAL.white, [0, 0, side]);
        else K.paint.shape([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([a, b]) => [a * 0.3, b * 0.3]), [x + fw * 0.5, y - fh * 0.5, z + side * 0.008], [side, 0, 0], [0, 1, 0], PAL.white, [0, 0, side]);
      }
    });
    // the line between them, sagging, with pennants hung from it
    const [pa, pb] = tops;
    const N = 16;
    const at2 = (t) => [lerp(pa[0], pb[0], t), lerp(pa[1], pb[1], t) - Math.sin(t * Math.PI) * 0.45, lerp(pa[2], pb[2], t)];
    const pts = [];
    for (let i = 0; i <= N; i++) pts.push(at2(i / N));
    K.dark.line(pts, 0.006, PAL.rubber, 4);
    for (let i = 0; i < N; i++) {
      const a = at2((i + 0.15) / N);
      const b = at2((i + 0.85) / N);
      const m = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 0.32, (a[2] + b[2]) / 2];
      const c = BUNTING[i % BUNTING.length];
      K.paint.tri(a, b, m, c, [0, 0, 1]);
      K.paint.tri(b, a, m, c, [0, 0, -1]);
    }
    for (const [x, z] of poles) {
      const w = world(x, z);
      solid(solids, w, w, 0.07, wy(gl(x, z) - 1), wy(gl(x, z) + 4));
    }
  }

  // the signpost by the water, at the shore end of the pier: a big whale's tail
  {
    const sp = E.P2(-2.6, -(E.hw + 1.5));
    const g = gl(sp[0], sp[1]);
    const ux = E.u[0];
    const uz = E.u[1];
    K.wood.box(sp[0] - 0.08, g - 0.5, sp[1] - 0.08, sp[0] + 0.08, g + 3.0, sp[1] + 0.08, PAL.beam);
    const R = 0.72;
    const cy = g + 2.25;
    const disc = [];
    for (let i = 0; i < 28; i++) disc.push([Math.cos((i / 28) * Math.PI * 2) * R, Math.sin((i / 28) * Math.PI * 2) * R]);
    // the board faces along the walkway (±u): "right" across it is the walkway's other side
    const right = [E.v[0], 0, E.v[1]];
    for (const side of [1, -1]) {
      const nrm = [ux * side, 0, uz * side];
      const o = [sp[0] + nrm[0] * 0.1, cy, sp[1] + nrm[2] * 0.1];
      const rr = right.map((q) => q * side * -1);
      K.paint.shape(disc, o, rr, [0, 1, 0], PAL.teal, nrm);
      K.paint.shape(disc.map(([a, b]) => [a * 0.92, b * 0.92]), [o[0] + nrm[0] * 0.004, o[1], o[2] + nrm[2] * 0.004], rr, [0, 1, 0], PAL.tealDeep, nrm);
      const so = [o[0] + nrm[0] * 0.01, cy - 0.34, o[2] + nrm[2] * 0.01];
      K.paint.shape(FLUKE, so, rr.map((q) => q * 1.0), [0, 1, 0], PAL.cream, nrm);
      // waves along the bottom of the disc
      for (let k = 0; k < 7; k++) {
        const a = -0.45 + k * 0.13;
        const p0 = [o[0] + rr[0] * a + nrm[0] * 0.012, cy - 0.42 + (k % 2) * 0.03, o[2] + rr[2] * a + nrm[2] * 0.012];
        const p1 = [o[0] + rr[0] * (a + 0.1) + nrm[0] * 0.012, cy - 0.42 + ((k + 1) % 2) * 0.03, o[2] + rr[2] * (a + 0.1) + nrm[2] * 0.012];
        K.paint.rod(p0, p1, 0.01, PAL.cream, 4);
      }
    }
    // the plank: WHALE WATCH TOURS, across the post
    const rr = [E.v[0], 0, E.v[1]];
    const pc = [sp[0], g + 1.45, sp[1]];
    K.wood.obox(pc[0] - rr[0] * 0.65, pc[2] - rr[2] * 0.65, pc[0] + rr[0] * 0.65, pc[2] + rr[2] * 0.65, pc[1] - 0.16, pc[1] + 0.16, 0.2, PAL.teakLight, PAL.teakLight, PAL.teak);
    for (const side of [1, -1]) {
      const nrm = [ux * side, 0, uz * side];
      K.paint.glyphs('WHALE WATCH', [pc[0] + nrm[0] * 0.104, pc[1], pc[2] + nrm[2] * 0.104], rr.map((q) => q * side), [0, 1, 0], 0.016, PAL.tealDeep);
    }
    const w = world(sp[0], sp[1]);
    solid(solids, w, w, 0.14, wy(g - 1), wy(g + 3));
    clear.push({ ...w, r: 2 });
  }

  // a path from the porch to the pier's shore end: gravel on a river, flags of
  // paving on a coast
  {
    const from = [0, z1 + PORCH + 0.4 + (stepTop === null ? 0 : 0.7)];
    const to = [A[0], A[1]];
    const dl = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (dl > 0.5 && dl < 60) {
      const dx = (to[0] - from[0]) / dl;
      const dz = (to[1] - from[1]) / dl;
      const px = dz;
      const pz = -dx;
      const hwid = river ? 0.9 : 1.1;
      const steps = Math.max(1, Math.ceil(dl / 0.9));
      for (let i = 0; i < steps; i++) {
        const s0 = (dl * i) / steps;
        const s1 = (dl * (i + 1)) / steps - (river ? 0 : 0.04);
        const q = (s, t) => {
          const x = from[0] + dx * s + px * t;
          const z = from[1] + dz * s + pz * t;
          return [x, gl(x, z) + 0.025, z];
        };
        const c = river ? PAL.gravel[(i * 7) % 3] : PAL.paving[i % 2];
        K.wood.facing(q(s0, -hwid), q(s0, hwid), q(s1, hwid), q(s1, -hwid), c, [0, 1, 0]);
        if (river) {
          // stones along its edges
          for (const t of [-hwid - 0.06, hwid + 0.06]) {
            const m = q((s0 + s1) / 2 + ((i * 13) % 5) * 0.08, t);
            K.paint.ball(m[0], m[1] + 0.04, m[2], 0.08 + ((i * 7) % 3) * 0.03, PAL.stone, 4);
          }
        }
      }
      const mid = world((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
      clear.push({ ...mid, r: dl / 2 + 2 });
    }
  }

  // what is solid: the hut, the porch, its step, the counter shelf
  for (const x of [-1.0, 0, 1.0]) sol([x, -0.9], [x, 0.9], 0.45, -3, y0 + D.h);
  sol([-0.9, z1 + 0.62], [0.9, z1 + 0.62], 0.65, -3, y0, { step: 0.5, surface: 'boards' });
  if (stepTop !== null) sol([-0.8, z1 + PORCH + 0.35], [0.8, z1 + PORCH + 0.35], 0.4, -3, stepTop, { step: 0.5, surface: 'boards' });
  sol([-0.85, z1 + 0.2], [0.85, z1 + 0.2], 0.22, y0 + 0.5, y0 + 1.05);
  clear.push({ ...world(0, 0), r: 4.2 });
  return { window: world(0, z1 + 0.95) };
}
