// What a farm looks like, made in code like everything else.
//
// The yard is a slab of packed gravel off the road, its sides sloping down to
// the ground. On it: a white farmhouse with a porch, a red gambrel barn with
// its big doors and a hayloft door over them, a concrete silo with a tin
// dome, and the farm stand, open-fronted under a striped awning, with a
// counter, a scale, crates of apples and pumpkins and a chalkboard of what's
// to pick. The board by the road says what the farm's called and what there
// is. Tractors stand in the yard (tractor.js; index.js puts them there).
//
// Behind the yard are the orchards, the strawberry beds, the pumpkin patch
// and the lane and way round the hay ride takes (grounds.js); beside it,
// where there is one, the festival (festival.js).
//
// Everything is made in the farm's frame (+z toward the road, y up from its
// yard's top) and the object put in the world there: nothing big goes to the
// graphics card.
//
//   buildFarm(site, ground, materials) -> {
//     object, solids, blockers, lights, textures, owned,
//     picks     everything that can be picked, for picking.js
//     fest      what index.js needs of the festival (null: none)
//     signs     the signs' materials, to light after dark
//   }
//   materials: { out (the building material), plain (vertex-coloured),
//     flat (plain, drawn over the ground), glow, sign(texture) }
//   ground(x, z) -> the ground's height in the world

import * as THREE from 'three';
import { SURF, UPRIGHT } from '../build/surfaces.js';
import { toWorld } from '../world/frame.js';
import * as P from './plan.js';
import { Kit, PAL, col, wall, walls, blocker, gable } from './parts.js';
import { farmSign, chalkboard, banner } from './signs.js';
import { buildGrounds } from './grounds.js';
import { buildBarnyard } from './barnyard.js';
import { Shapes } from './shapes.js';
import { buildFestival } from './festival.js';

const LIFT = 0.012;

// ── The yard ────────────────────────────────────────────────────────────────
// The slab: its top, and its sides sloping to the ground.
function slab(k, R, g, top) {
  const [x0, z0, x1, z1] = R;
  k.face([[x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0]], PAL.gravel, SURF.earth);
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

// The slab as solids you stand on, and its sloping sides down to the ground.
function slabSolids(out, site, R, g, top) {
  const [x0, z0, x1, z1] = R;
  const rise = top - site.low;
  const rows = Math.round((x1 - x0) / 3.6);
  const r = (x1 - x0) / rows / 2;
  for (let i = 0; i < rows; i++) out.push({ ax: x0 + r * (2 * i + 1), az: z0 + r, bx: x0 + r * (2 * i + 1), bz: z1 - r, r: r + 0.05, topA: 0, topB: 0, bottom: -rise - 1, surface: 'gravel' });
  for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const along = u ? [z0, z1] : [x0, x1];
    for (let t = along[0] + 0.6; t <= along[1] - 0.6; t += 1.2) {
      const ax = u ? (u > 0 ? x1 : x0) - u * 0.3 : t;
      const az = v ? (v > 0 ? z1 : z0) - v * 0.3 : t;
      const bx = u ? ax + u * (P.SKIRT + 0.3) : t;
      const bz = v ? az + v * (P.SKIRT + 0.3) : t;
      out.push({ ax, az, bx, bz, r: 0.6, topA: 0, topB: Math.min(0, g(bx, bz) - top), bottom: -rise - 1, surface: 'gravel' });
    }
  }
}

// A window in a side wall (facing ±x, `dir`), at (x, cy, cz).
function sideWindow(k, x, cy, cz, w, h, dir, frame = PAL.trim) {
  const t = 0.06;
  const f = (z0, y0, z1, y1, c, xx) => {
    const q = [[xx, y0, z0], [xx, y0, z1], [xx, y1, z1], [xx, y1, z0]];
    k.face(dir > 0 ? q : [...q].reverse(), c, SURF.paint);
  };
  f(cz - w / 2 - t, cy - h / 2 - t, cz + w / 2 + t, cy + h / 2 + t, frame, x + dir * LIFT);
  const q = [[x + dir * LIFT * 2, cy - h / 2, cz - w / 2], [x + dir * LIFT * 2, cy - h / 2, cz + w / 2], [x + dir * LIFT * 2, cy + h / 2, cz + w / 2], [x + dir * LIFT * 2, cy + h / 2, cz - w / 2]];
  k.face(dir > 0 ? q : [...q].reverse(), PAL.glass, SURF.glass);
  f(cz - t / 2, cy - h / 2, cz + t / 2, cy + h / 2, frame, x + dir * LIFT * 3);
  f(cz - w / 2, cy - t / 2, cz + w / 2, cy + t / 2, frame, x + dir * LIFT * 3);
}

// ── The farmhouse ───────────────────────────────────────────────────────────
function farmhouse(k, solids, blockers, seed) {
  const H = P.HOUSE;
  const xm = (H.x0 + H.x1) / 2;
  const paint = seed % 3 === 0 ? PAL.cream : PAL.house;
  // a stone foundation, and the walls over it
  k.box(H.x0 - 0.08, 0, H.z0 - 0.08, H.x1 + 0.08, 0.55, H.z1 + 0.08, PAL.stone, SURF.stone);
  k.box(H.x0, 0.55, H.z0, H.x1, H.h, H.z1, paint, SURF.paint);
  // the roof, and the chimney through it
  gable(k, { x0: H.x0, x1: H.x1, z0: H.z0, z1: H.z1, y0: H.h, rise: 3.5, over: 0.6, along: 'x', color: PAL.shingle, gables: paint });
  k.box(H.x1 - 3.2, H.h - 0.5, (H.z0 + H.z1) / 2 - 0.45, H.x1 - 2.2, H.h + 4.9, (H.z0 + H.z1) / 2 + 0.45, PAL.chimney, SURF.masonry);
  k.box(H.x1 - 3.3, H.h + 4.8, (H.z0 + H.z1) / 2 - 0.55, H.x1 - 2.1, H.h + 5.0, (H.z0 + H.z1) / 2 + 0.55, PAL.stone, SURF.stone);
  // the front: a door, and windows either side of it on both floors, with shutters
  const z = H.z1;
  k.box(xm - 0.55, 0.55, z, xm + 0.55, 2.6, z + 0.06, PAL.door, SURF.paint);
  k.box(xm - 0.7, 0.55, z, xm - 0.55, 2.7, z + 0.08, PAL.trim, SURF.paint);
  k.box(xm + 0.55, 0.55, z, xm + 0.7, 2.7, z + 0.08, PAL.trim, SURF.paint);
  k.box(xm - 0.7, 2.6, z, xm + 0.7, 2.76, z + 0.08, PAL.trim, SURF.paint);
  for (const dx of [-4.2, -2.4, 2.4, 4.2]) {
    for (const cy of [1.75, 3.9]) {
      k.window(xm + dx, cy, z, 0.9, 1.3, PAL.trim);
      for (const s of [-1, 1]) k.box(xm + dx + s * 0.62 - 0.17, cy - 0.65, z, xm + dx + s * 0.62 + 0.17, cy + 0.65, z + 0.05, PAL.shutter, SURF.paint);
    }
  }
  k.window(xm, 3.9, z, 0.9, 1.3, PAL.trim);
  // the sides and back
  for (const [x, dir] of [[H.x0, -1], [H.x1, 1]]) for (const cz of [H.z0 + 3.2, H.z0 + 7.8]) for (const cy of [1.75, 3.9]) sideWindow(k, x, cy, cz, 0.9, 1.3, dir);
  for (const dx of [-4, 0, 4]) for (const cy of [1.75, 3.9]) k.window(xm + dx, cy, H.z0, 0.9, 1.3, PAL.trim, PAL.glass, true);
  // the porch: its floor, posts, rail, roof, and three steps down
  const p = H.porch;
  k.box(H.x0 + 0.4, 0, z, H.x1 - 0.4, 0.5, z + p, PAL.weathered, SURF.wood);
  for (let i = 0; i <= 5; i++) {
    const x = H.x0 + 0.7 + ((H.x1 - H.x0 - 1.4) * i) / 5;
    k.box(x - 0.09, 0.5, z + p - 0.2, x + 0.09, 2.7, z + p - 0.02, PAL.trim, SURF.paint);
  }
  k.face([[H.x0 + 0.2, 2.7, z + p + 0.2], [H.x1 - 0.2, 2.7, z + p + 0.2], [H.x1 - 0.2, 3.35, z], [H.x0 + 0.2, 3.35, z]], PAL.tin, SURF.tin);
  k.face([[H.x0 + 0.2, 2.7, z + p + 0.2], [H.x0 + 0.2, 3.35, z], [H.x1 - 0.2, 3.35, z], [H.x1 - 0.2, 2.7, z + p + 0.2]], PAL.woodDark, SURF.wood);
  k.box(H.x0 + 0.5, 1.2, z + p - 0.15, H.x1 - 0.5, 1.3, z + p - 0.05, PAL.trim, SURF.paint);
  for (let i = 0; i < 3; i++) k.box(xm - 1.1, i * 0.17, z + p + i * 0.3, xm + 1.1, 0.17 * (i + 1) - 0.01, z + p + i * 0.3 + 0.3, PAL.weathered, SURF.wood);
  // a rocking chair, and a pumpkin on the step
  k.box(H.x0 + 1.2, 0.5, z + 1.2, H.x0 + 1.9, 0.95, z + 1.9, PAL.woodDark, SURF.wood);
  k.box(H.x0 + 1.2, 0.95, z + 1.2, H.x0 + 1.9, 1.5, z + 1.28, PAL.woodDark, SURF.wood);
  k.ball(xm + 1.4, 0.18 + 0.5, z + p - 0.5, 0.26, 0.2, 0.26, col(0xe07a1a), SURF.plain, 10);
  // the house is a wall, a porch, and a roof over both
  walls(solids, H.x0, H.z0, H.x1, H.z1, H.h, 0.2);
  wall(solids, H.x0 + 0.4, z + p, H.x1 - 0.4, z + p, 1.3, 0.1);
  blocker(blockers, H.x0, 0, H.z0, H.x1, H.h + 3.5, H.z1);
}

// ── The barn ────────────────────────────────────────────────────────────────
function barn(k, solids, blockers) {
  const B = P.BARN;
  const xm = (B.x0 + B.x1) / 2;
  const hw = (B.x1 - B.x0) / 2;
  const knee = 3;
  const kneeY = B.h + 2.8;
  // the walls
  k.box(B.x0 - 0.05, 0, B.z0 - 0.05, B.x1 + 0.05, 0.5, B.z1 + 0.05, PAL.stone, SURF.stone);
  // (its boards run up and down)
  const boards = SURF.paint | UPRIGHT;
  k.box(B.x0, 0.5, B.z0, B.x1, B.h, B.z1, PAL.barn, boards);
  // the gables, front and back: the gambrel's profile in red boards
  for (const [z, face] of [[B.z1, 1], [B.z0, -1]]) {
    const q1 = [[B.x0, B.h, z], [B.x1, B.h, z], [B.x1 - knee, kneeY, z], [B.x0 + knee, kneeY, z]];
    const q2 = [[B.x0 + knee, kneeY, z], [B.x1 - knee, kneeY, z], [xm, B.peak - 0.25, z]];
    k.face(face > 0 ? q1 : [...q1].reverse(), PAL.barn, boards);
    k.face(face > 0 ? q2 : [...q2].reverse(), PAL.barn, boards);
  }
  // the roof, in tin: a steep lower slope and a shallower upper one each side
  const rz0 = B.z0 - 0.5;
  const rz1 = B.z1 + 0.7;
  const lo = 0.55;
  for (const s of [-1, 1]) {
    const e = xm + s * (hw + lo);
    const kx = xm + s * (hw - knee);
    const slopes = [
      [[e, B.h - 0.08, rz1], [kx, kneeY, rz1], [kx, kneeY, rz0], [e, B.h - 0.08, rz0]],
      [[kx, kneeY, rz1], [xm, B.peak, rz1], [xm, B.peak, rz0], [kx, kneeY, rz0]],
    ];
    for (const sl of slopes) {
      // (drawn the other way round on the right, to face outward)
      k.face(s > 0 ? [sl[1], sl[0], sl[3], sl[2]] : sl, PAL.tin, SURF.tin);
    }
  }
  k.box(xm - 0.14, B.peak - 0.04, rz0, xm + 0.14, B.peak + 0.14, rz1, PAL.tinDark, SURF.tin);
  // the big doors, with their white frames and braces, and the hayloft door above
  const dw = 2.6;
  const dh = 4.4;
  const z = B.z1;
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? xm - dw : xm + 0.04;
    const x1 = s < 0 ? xm - 0.04 : xm + dw;
    k.box(x0, 0.5, z, x1, 0.5 + dh, z + 0.1, PAL.barnDark, boards);
    // the frame
    for (const [a, b, c, d] of [[x0, 0.5, x0 + 0.14, 0.5 + dh], [x1 - 0.14, 0.5, x1, 0.5 + dh], [x0, 0.5 + dh - 0.14, x1, 0.5 + dh], [x0, 0.5, x1, 0.64]]) k.box(a, b, z, c, d, z + 0.14, PAL.trim, SURF.paint);
    // the braces
    k.face([[x0 + 0.1, 0.6, z + 0.15], [x0 + 0.26, 0.6, z + 0.15], [x1 - 0.1, 0.5 + dh - 0.2, z + 0.15], [x1 - 0.26, 0.5 + dh - 0.2, z + 0.15]], PAL.trim, SURF.paint);
    k.face([[x1 - 0.26, 0.6, z + 0.15], [x1 - 0.1, 0.6, z + 0.15], [x0 + 0.26, 0.5 + dh - 0.2, z + 0.15], [x0 + 0.1, 0.5 + dh - 0.2, z + 0.15]], PAL.trim, SURF.paint);
  }
  k.box(xm - 0.07, 0.5, z, xm + 0.07, 0.5 + dh, z + 0.16, PAL.trim, SURF.paint);
  k.box(xm - 1.0, 7.0, z, xm + 1.0, 8.9, z + 0.08, PAL.barnDark, boards);
  for (const [a, b, c, d] of [[xm - 1.1, 6.9, xm - 0.95, 9.0], [xm + 0.95, 6.9, xm + 1.1, 9.0], [xm - 1.1, 8.85, xm + 1.1, 9.0], [xm - 1.1, 6.9, xm + 1.1, 7.05]]) k.box(a, b, z, c, d, z + 0.12, PAL.trim, SURF.paint);
  k.box(xm - 0.05, 9.6, z, xm + 0.05, 10.0, z + 0.7, PAL.woodDark, SURF.wood); // the hoist beam
  // white corners, and the sides' little windows
  for (const x of [B.x0, B.x1 - 0.18]) k.box(x, 0.5, B.z1, x + 0.18, B.h, B.z1 + 0.04, PAL.trim, SURF.paint);
  for (const [x, dir] of [[B.x0, -1], [B.x1, 1]]) for (let i = 0; i < 3; i++) sideWindow(k, x, 4.3, B.z0 + 3.6 + i * 6.2, 0.8, 1.0, dir);
  // the cupola on the ridge: a little house with louvres, a roof and a vane
  const cz = (B.z0 + B.z1) / 2;
  k.box(xm - 0.8, B.peak - 0.1, cz - 0.8, xm + 0.8, B.peak + 1.3, cz + 0.8, PAL.trim, SURF.paint);
  gable(k, { x0: xm - 0.8, x1: xm + 0.8, z0: cz - 0.8, z1: cz + 0.8, y0: B.peak + 1.3, rise: 0.9, over: 0.25, along: 'x', color: PAL.tinDark, surf: SURF.tin, gables: PAL.trim });
  k.rod('x', xm, B.peak + 2.8, cz, 0.02, 0.9, PAL.black, SURF.iron, 4);
  k.box(xm - 0.01, B.peak + 2.2, cz - 0.01, xm + 0.01, B.peak + 2.9, cz + 0.01, PAL.black, SURF.iron);
  walls(solids, B.x0, B.z0, B.x1, B.z1, B.h, 0.25);
  blocker(blockers, B.x0, 0, B.z0, B.x1, B.peak, B.z1);
}

// ── The silo ────────────────────────────────────────────────────────────────
function silo(k, solids, blockers) {
  const S = P.SILO;
  k.drum(S.x, 0, S.z, S.r + 0.1, 0.6, PAL.stone, SURF.stone, 20);
  k.drum(S.x, 0.6, S.z, S.r, S.h - 1.6, PAL.silo, SURF.concrete, 20);
  for (let y = 1.4; y < S.h - 1.6; y += 1.45) k.drum(S.x, y, S.z, S.r + 0.05, 0.12, PAL.band, SURF.iron, 20);
  k.ball(S.x, S.h - 1.0, S.z, S.r + 0.02, 1.9, S.r + 0.02, PAL.tin, SURF.tin, 18);
  k.drum(S.x, S.h + 0.6, S.z, 0.15, 0.5, PAL.tinDark, SURF.tin, 6);
  // its ladder, and the chute down it
  k.box(S.x - 0.5, 0.6, S.z + S.r - 0.05, S.x + 0.5, S.h - 2.0, S.z + S.r + 0.12, PAL.tinDark, SURF.tin);
  wall(solids, S.x, S.z, S.x, S.z, S.h, S.r + 0.05);
  blocker(blockers, S.x - S.r, 0, S.z - S.r, S.x + S.r, S.h + 1, S.z + S.r);
}

// ── The farm stand ──────────────────────────────────────────────────────────
function farmStand(k, solids, blockers, textures, signs, objects, mats) {
  const S = P.STAND;
  const C = P.COUNTER;
  // the floor, the back and side walls of boards, the roof sloping to the back
  k.box(S.x0, 0, S.z0, S.x1, 0.12, S.z1 + 1.2, PAL.weathered, SURF.wood);
  k.box(S.x0, 0.12, S.z0, S.x1, S.h, S.z0 + 0.16, PAL.weathered, SURF.wood);
  for (const x of [S.x0, S.x1 - 0.16]) k.box(x, 0.12, S.z0, x + 0.16, 2.5, S.z1 + 0.2, PAL.weathered, SURF.wood);
  for (const x of [S.x0 + 0.1, S.x1 - 0.1]) k.box(x - 0.1, 0, S.z1 + 1.1, x + 0.1, S.h - 0.4, S.z1 + 1.3, PAL.woodDark, SURF.wood);
  const y0 = S.h;
  k.face([[S.x0 - 0.5, y0 + 0.25, S.z0 - 0.4], [S.x1 + 0.5, y0 + 0.25, S.z0 - 0.4], [S.x1 + 0.5, y0 - 0.45, S.z1 + 1.5], [S.x0 - 0.5, y0 - 0.45, S.z1 + 1.5]].reverse(), PAL.tin, SURF.tin);
  k.face([[S.x0 - 0.5, y0 + 0.25, S.z0 - 0.4], [S.x0 - 0.5, y0 - 0.45, S.z1 + 1.5], [S.x1 + 0.5, y0 - 0.45, S.z1 + 1.5], [S.x1 + 0.5, y0 + 0.25, S.z0 - 0.4]].reverse(), PAL.woodDark, SURF.wood);
  // a striped awning over the counter: red and cream
  const n = 14;
  const aw = (S.x1 - S.x0 + 0.8) / n;
  for (let i = 0; i < n; i++) {
    const x = S.x0 - 0.4 + i * aw;
    const c = i % 2 ? PAL.cream : PAL.red;
    k.face([[x, y0 - 0.5, S.z1 + 1.5], [x + aw, y0 - 0.5, S.z1 + 1.5], [x + aw, y0 - 1.15, S.z1 + 3.0], [x, y0 - 1.15, S.z1 + 3.0]], c, SURF.cloth);
    k.face([[x, y0 - 1.15, S.z1 + 3.0], [x + aw, y0 - 1.15, S.z1 + 3.0], [x + aw, y0 - 1.5, S.z1 + 3.0], [x, y0 - 1.5, S.z1 + 3.0]], c, SURF.cloth);
  }
  // two posts for the awning's front
  for (const x of [S.x0 - 0.2, S.x1 + 0.2]) k.box(x - 0.08, 0, S.z1 + 2.8, x + 0.08, y0 - 1.1, S.z1 + 2.96, PAL.woodDark, SURF.wood);
  // the counter, and the scale on it
  k.box(C.x0, 0.12, C.z - 0.4, C.x1, 1.0, C.z + 0.4, PAL.wood, SURF.wood);
  k.box(C.x0 - 0.06, 1.0, C.z - 0.46, C.x1 + 0.06, 1.07, C.z + 0.46, PAL.cream, SURF.wood);
  const sc = P.SCALE;
  k.box(sc.x - 0.3, 1.07, sc.z - 0.22, sc.x + 0.3, 1.2, sc.z + 0.22, PAL.steel, SURF.steel);
  k.drum(sc.x, 1.2, sc.z, 0.05, 0.22, PAL.steel, SURF.steel, 8);
  k.drum(sc.x, 1.42, sc.z, 0.28, 0.04, PAL.steel, SURF.steel, 14);
  // shelves on the back wall, jars and crates on them
  const jars = [col(0xb4262f), col(0xd9a22a), col(0x7a2f55), col(0xc96a1c), col(0xd24a3a)];
  for (const y of [1.4, 2.0, 2.6]) {
    k.box(S.x0 + 0.2, y, S.z0 + 0.16, S.x1 - 0.2, y + 0.05, S.z0 + 0.7, PAL.woodDark, SURF.wood);
    for (let x = S.x0 + 0.5, i = 0; x < S.x1 - 0.4; x += 0.55, i++) k.drum(x, y + 0.05, S.z0 + 0.45, 0.11, 0.26, jars[(i + Math.floor(y * 3)) % jars.length], SURF.glass, 8);
  }
  // crates out front: apples, pumpkins, gourds
  const crate = (x, z, c, yaw) => {
    k.turned(x, z, 0.9, 0.6, 0, 0.32, yaw, PAL.wood, SURF.wood);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      k.ball(x + Math.cos(a + yaw) * (i === 6 ? 0 : 0.26), 0.34, z + Math.sin(a + yaw) * (i === 6 ? 0 : 0.17), 0.1, 0.1, 0.1, c, SURF.plain, 8);
    }
  };
  crate(S.x0 + 1.2, S.z1 + 2.2, col(0xc4382c), 0.1);
  crate(S.x0 + 2.4, S.z1 + 2.5, col(0x9ac03c), -0.15);
  crate((S.x0 + S.x1) / 2, S.z1 + 2.4, col(0xe9b43a), 0.05);
  for (let i = 0; i < 3; i++) k.ball(S.x1 - 2.6 + i * 0.7, 0.3, S.z1 + 2.3 + (i % 2) * 0.3, 0.3, 0.24, 0.3, col(0xe07a1a), SURF.plain, 9);
  // the chalkboard on its easel, and the stand's own board over the awning
  const board = chalkboard(mats.site);
  textures.push(board);
  k.box(S.x1 + 1.6, 0, S.z1 + 2.3, S.x1 + 1.72, 1.9, S.z1 + 2.42, PAL.woodDark, SURF.wood);
  k.box(S.x1 + 2.9, 0, S.z1 + 2.3, S.x1 + 3.02, 1.9, S.z1 + 2.42, PAL.woodDark, SURF.wood);
  const bm = mats.sign(board);
  const bp = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.7), bm);
  bp.position.set(S.x1 + 2.31, 1.1, S.z1 + 2.46);
  objects.push(bp);
  signs.push(bm);
  const fascia = banner('FARM STAND · PICK YOUR OWN', { bg: '#2f5a2c', ink: '#fff2d4', trim: '#c4382c', w: 768, h: 128 });
  textures.push(fascia);
  const fm = mats.sign(fascia);
  const fp = new THREE.Mesh(new THREE.PlaneGeometry(S.x1 - S.x0 + 0.6, 0.8), fm);
  fp.position.set((S.x0 + S.x1) / 2, S.h - 1.5 + 0.05, S.z1 + 3.03);
  objects.push(fp);
  signs.push(fm);
  // you can't walk through the counter or the walls
  wall(solids, C.x0, C.z, C.x1, C.z, 1.07, 0.45);
  wall(solids, S.x0, S.z0, S.x1, S.z0, S.h, 0.2);
  wall(solids, S.x0, S.z0, S.x0, S.z1, 2.5, 0.2);
  wall(solids, S.x1, S.z0, S.x1, S.z1, 2.5, 0.2);
  blocker(blockers, S.x0, 0, S.z0 - 0.4, S.x1, S.h + 0.3, S.z0 + 0.2);
}

// ── The board by the road ───────────────────────────────────────────────────
function roadSign(k, site, textures, signs, objects, mats, solids) {
  const S = P.SIGN;
  const tex = farmSign(site);
  textures.push(tex);
  for (const s of [-1, 1]) k.box(S.x + s * (S.w / 2 - 0.1) - 0.1, 0, S.z - 0.1, S.x + s * (S.w / 2 - 0.1) + 0.1, S.post, S.z + 0.1, PAL.woodDark, SURF.wood);
  k.box(S.x - S.w / 2 - 0.1, S.post - S.h - 0.1, S.z - 0.12, S.x + S.w / 2 + 0.1, S.post - S.h, S.z + 0.12, PAL.woodDark, SURF.wood);
  k.box(S.x - S.w / 2 - 0.1, S.post, S.z - 0.12, S.x + S.w / 2 + 0.1, S.post + 0.1, S.z + 0.12, PAL.woodDark, SURF.wood);
  const m = mats.sign(tex);
  signs.push(m);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(S.w, S.h), m);
  front.position.set(S.x, S.post - S.h / 2, S.z + 0.14);
  objects.push(front);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(S.w, S.h), m);
  back.position.set(S.x, S.post - S.h / 2, S.z - 0.14);
  back.rotation.y = Math.PI;
  objects.push(back);
  wall(solids, S.x - S.w / 2 + 0.1, S.z, S.x - S.w / 2 + 0.1, S.z, S.post, 0.14);
  wall(solids, S.x + S.w / 2 - 0.1, S.z, S.x + S.w / 2 - 0.1, S.z, S.post, 0.14);
}

// A picnic table, turned yaw.
function picnicTable(k, x, z, yaw) {
  k.turned(x, z, 1.9, 0.82, 0.74, 0.8, yaw, PAL.wood, SURF.wood);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (const v of [-0.7, 0.7]) k.turned(x + v * s, z + v * c, 1.9, 0.28, 0.4, 0.45, yaw, PAL.wood, SURF.wood);
  for (const u of [-0.7, 0.7]) k.turned(x + u * c, z - u * s, 0.1, 1.5, 0, 0.74, yaw, PAL.woodDark, SURF.wood);
}

// A few square bales of hay stacked against the barn.
function bales(k, solids) {
  for (const [x, z, yaw] of P.BALES) {
    k.turned(x, z, 0.9, 0.46, 0, 0.45, yaw, PAL.hay, SURF.plain);
    k.turned(x, z, 0.9, 0.46, 0.45, 0.9, yaw + 0.1, PAL.hayDark, SURF.plain);
  }
  wall(solids, P.BALES[0][0], P.BALES[0][1], P.BALES[1][0], P.BALES[1][1], 0.9, 0.5);
}

// ── The whole farm ──────────────────────────────────────────────────────────
export function buildFarm(site, ground, materials) {
  const top = site.top;
  const g = (u, v) => {
    const w = toWorld(site, u, v);
    return ground(w.x, w.z);
  };
  const out = new Kit(SURF.paint);
  const solids = [];
  const blockers = [];
  const lights = [];
  const textures = [];
  const signs = [];
  const owned = [];
  const objects = [];
  const seed = site.seed >>> 0;
  slab(out, P.YARD, g, top);
  slabSolids(solids, site, P.YARD, g, top);
  farmhouse(out, solids, blockers, seed);
  barn(out, solids, blockers);
  silo(out, solids, blockers);
  const mats = { site, sign: materials.sign };
  farmStand(out, solids, blockers, textures, signs, objects, mats);
  roadSign(out, site, textures, signs, objects, mats, solids);
  for (const [x, z, yaw] of [[-27, 8, 0.2], [-22, 12, -0.4], [20, 10, 0.1]]) picnicTable(out, x, z, yaw);
  // the animals' coop, pens and what's in them
  const soft = new Shapes();
  buildBarnyard(out, soft, (u, v) => g(u, v) - top, solids, blockers);
  bales(out, solids);

  const object = new THREE.Group();
  object.name = `farms: ${site.name}`;
  object.position.set(site.x, top, site.z);
  object.rotation.y = site.yaw;
  const mesh = out.mesh(materials.out);
  if (mesh) object.add(mesh);
  if (!soft.empty) {
    const geo = soft.build();
    owned.push(geo);
    const sm = new THREE.Mesh(geo, materials.plain);
    sm.castShadow = true;
    sm.receiveShadow = true;
    object.add(sm);
  }
  for (const o of objects) object.add(o);

  // what grows, and the way round
  const land = buildGrounds(site, g, top, materials, solids);
  object.add(land.group);
  // the festival, if it has one
  let fest = null;
  if (site.festival) {
    fest = buildFestival(site, g, top, materials, solids, blockers, lights, textures, signs);
    object.add(fest.group);
  }
  object.updateMatrixWorld(true);

  // the solids, blockers and lights, from the farm's frame into the world
  const w = { x: 0, z: 0 };
  for (const s of solids) {
    toWorld(site, s.ax, s.az, w);
    const ax = w.x;
    const az = w.z;
    toWorld(site, s.bx, s.bz, w);
    Object.assign(s, { ax, az, bx: w.x, bz: w.z, topA: s.topA + top, topB: s.topB + top, bottom: s.bottom + top });
  }
  const boxes = blockers.map((b) => {
    const local = new THREE.Matrix4().makeTranslation(b.x, b.y, b.z);
    return { inv: object.matrixWorld.clone().multiply(local).invert(), half: b.half };
  });
  for (const l of lights) {
    toWorld(site, l.x, l.z, w);
    Object.assign(l, { x: w.x, z: w.z, y: l.y + top, base: l.power });
  }
  return { object, solids, blockers: boxes, lights, textures, owned: [...owned, ...land.owned, ...(fest ? fest.owned : [])], signs, picks: land.picks, fest, land };
}

