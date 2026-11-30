// What the animals live in, made in code like the rest of the farm: the
// chickens' coop on its legs with its ramp, nest box and perch, and the feed
// and water set out by it; and in the goats' pen and the cows' pasture, a shed
// open to the east, a trough with hay in it, a tub of water, and crates for the
// goats to stand on. The fences round the pens are grounds.js's.
//
// Everything is in the farm's frame (+z toward the road, y up from its yard's
// top). The coop and its feed are on the yard (y = 0); what's in the pens
// stands on the ground as it is, each on a footing that reaches down to the
// lowest ground under it, as the festival's stalls do.
//
//   buildBarnyard(k, soft, at, solids, blockers, rnd)
//     k       a parts.js Kit: what's built, in the building material
//     soft    a shapes.js Shapes: what's soft (hay, straw, water)
//     at(x, z)   the ground's height in the farm's frame (pens)

import { SURF } from '../build/surfaces.js';
import * as P from './plan.js';
import { PAL, col, wall, blocker, gable } from './parts.js';

const WATER = col(0x4f7f9a);
const STRAW = col(0xd2b565);

// The lowest and highest ground under a rectangle.
function under(at, [x0, z0, x1, z1]) {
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

// ── The coop ────────────────────────────────────────────────────────────────
function coop(k, soft, solids, blockers) {
  const C = P.COOP;
  const x0 = C.x - C.w / 2;
  const x1 = C.x + C.w / 2;
  const z0 = C.z - C.d / 2;
  const z1 = C.z + C.d / 2;
  const y0 = C.up;
  // four legs, the floor, the walls (red, with white corners), a pitched roof
  for (const [x, z] of [[x0 + 0.1, z0 + 0.1], [x1 - 0.1, z0 + 0.1], [x0 + 0.1, z1 - 0.1], [x1 - 0.1, z1 - 0.1]]) k.box(x - 0.06, 0, z - 0.06, x + 0.06, y0, z + 0.06, PAL.woodDark, SURF.wood);
  k.box(x0, y0 - 0.06, z0, x1, y0, z1, PAL.weathered, SURF.wood);
  k.box(x0, y0, z0, x1, y0 + C.h, z1, PAL.barn, SURF.paint);
  for (const [a, b] of [[x0, z0], [x1 - 0.1, z0], [x0, z1 - 0.1], [x1 - 0.1, z1 - 0.1]]) k.box(a, y0, b, a + 0.1, y0 + C.h, b + 0.1, PAL.trim, SURF.paint);
  gable(k, { x0, x1, z0, z1, y0: y0 + C.h, rise: 0.7, over: 0.25, along: 'x', color: PAL.shingle, gables: PAL.barn });
  // the pop hole on its west side, with a ramp down to the yard, and cleats on it
  k.box(x0 - 0.01, y0 + 0.12, C.z - 0.2, x0 + 0.02, y0 + 0.75, C.z + 0.2, PAL.black, SURF.plain);
  const rampLen = 1.5;
  k.face([[x0, y0 + 0.02, C.z - 0.18], [x0, y0 + 0.02, C.z + 0.18], [x0 - rampLen, 0.03, C.z + 0.18], [x0 - rampLen, 0.03, C.z - 0.18]], PAL.wood, SURF.wood);
  k.face([[x0, y0 + 0.02, C.z - 0.18], [x0 - rampLen, 0.03, C.z - 0.18], [x0 - rampLen, 0.03, C.z + 0.18], [x0, y0 + 0.02, C.z + 0.18]], PAL.wood, SURF.wood);
  for (let i = 1; i < 5; i++) {
    const t = i / 5;
    k.box(x0 - rampLen * t - 0.02, 0.03 + (y0 - 0.01) * (1 - t), C.z - 0.18, x0 - rampLen * t + 0.02, 0.06 + (y0 - 0.01) * (1 - t), C.z + 0.18, PAL.woodDark, SURF.wood);
  }
  // a nest box on its east side: a lid on it, and straw
  k.box(x1, y0 + 0.2, z0 + 0.2, x1 + 0.45, y0 + 0.7, z1 - 0.2, PAL.weathered, SURF.wood);
  k.face([[x1 - 0.02, y0 + 0.7, z0 + 0.15], [x1 + 0.5, y0 + 0.78, z0 + 0.15], [x1 + 0.5, y0 + 0.78, z1 - 0.15], [x1 - 0.02, y0 + 0.7, z1 - 0.15]].reverse(), PAL.tin, SURF.tin);
  // a window with a shutter on the south side
  k.window((x0 + x1) / 2 + 0.4, y0 + C.h * 0.6, z1, 0.5, 0.4, PAL.trim);
  // under it, straw for them to scratch in
  soft.box(x0 - 0.8, 0.01, z0 - 0.4, x1 + 0.8, 0.05, z1 + 0.4, STRAW);
  wall(solids, x0, z0, x1, z0, y0 + C.h, 0.1);
  wall(solids, x1, z0, x1, z1, y0 + C.h, 0.1);
  wall(solids, x1, z1, x0, z1, y0 + C.h, 0.1);
  wall(solids, x0, z1, x0, z0, y0 + C.h, 0.1);
  blocker(blockers, x0, 0, z0, x1 + 0.5, y0 + C.h + 0.8, z1);
  // feed: a hanging feeder and a water dish on a stand, set out
  for (const [i, [x, z]] of P.FEEDERS.entries()) {
    if (i === 0) {
      k.drum(x, 0.02, z, 0.22, 0.34, col(0xb8bcc0), SURF.tin, 12);
      k.drum(x, 0.34, z, 0.07, 0.1, col(0xb8bcc0), SURF.tin, 8, 0.22);
      k.drum(x, 0.06, z, 0.33, 0.04, col(0xb8bcc0), SURF.tin, 12);
    } else {
      k.drum(x, 0.02, z, 0.3, 0.08, col(0x5a6a8a), SURF.tin, 12);
      soft.drum(x, 0.09, z, 0.26, 0.26, 0.02, WATER, { sides: 12 });
    }
  }
}

// ── A shed open to the east ─────────────────────────────────────────────────
function shed(k, soft, at, solids, blockers, b) {
  const [x0, z0, x1, z1] = b.rect;
  const { lo, hi } = under(at, b.rect);
  const y0 = hi + 0.05;
  const h = b.h;
  // a footing, a back wall and two sides of boards, posts at the front, a roof sloping back
  k.box(x0, lo - 0.3, z0, x1, y0, z1, PAL.stone, SURF.stone);
  k.box(x0, y0, z0, x0 + 0.15, y0 + h, z1, PAL.weathered, SURF.wood);
  for (const z of [z0, z1 - 0.15]) k.box(x0, y0, z, x1, y0 + h * 0.92, z + 0.15, PAL.weathered, SURF.wood);
  for (const z of [z0 + 0.08, z1 - 0.08]) k.box(x1 - 0.1, y0, z - 0.08, x1 + 0.06, y0 + h, z + 0.08, PAL.woodDark, SURF.wood);
  k.box(x1 - 0.08, y0 + h - 0.1, z0 - 0.1, x1 + 0.08, y0 + h + 0.02, z1 + 0.1, PAL.woodDark, SURF.wood);
  const over = 0.45;
  k.face([[x0 - over, y0 + h + 0.55, z0 - over], [x0 - over, y0 + h + 0.55, z1 + over], [x1 + over, y0 + h, z1 + over], [x1 + over, y0 + h, z0 - over]], PAL.tin, SURF.tin);
  k.face([[x0 - over, y0 + h + 0.55, z0 - over], [x1 + over, y0 + h, z0 - over], [x1 + over, y0 + h, z1 + over], [x0 - over, y0 + h + 0.55, z1 + over]], PAL.woodDark, SURF.wood);
  // straw on the floor, and a bale at the back
  soft.box(x0 + 0.15, y0 + 0.01, z0 + 0.15, x1 - 0.1, y0 + 0.12, z1 - 0.15, STRAW);
  soft.box(x0 + 0.2, y0 + 0.1, z0 + 0.3, x0 + 1.1, y0 + 0.55, z0 + 1.3, col(0xd8b858));
  wall(solids, x0, z0, x0, z1, y0 + h - 0.2, 0.15);
  wall(solids, x0, z0, x1, z0, y0 + h - 0.2, 0.15);
  wall(solids, x0, z1, x1, z1, y0 + h - 0.2, 0.15);
  blocker(blockers, x0, y0, z0, x1, y0 + h + 0.6, z1);
}

// ── A trough with hay in it ─────────────────────────────────────────────────
function trough(k, soft, at, solids, b) {
  const [x0, z0, x1, z1] = b.rect;
  const { lo, hi } = under(at, b.rect);
  const y0 = hi + 0.05;
  k.box(x0, lo - 0.2, z0, x1, y0 + 0.55, z0 + 0.1, PAL.wood, SURF.wood);
  k.box(x0, lo - 0.2, z1 - 0.1, x1, y0 + 0.55, z1, PAL.wood, SURF.wood);
  for (const x of [x0, x1 - 0.1]) k.box(x, lo - 0.2, z0, x + 0.1, y0 + 0.55, z1, PAL.wood, SURF.wood);
  k.box(x0 + 0.1, lo - 0.2, z0 + 0.1, x1 - 0.1, y0 + 0.12, z1 - 0.1, PAL.woodDark, SURF.wood);
  for (let i = 0; i < 4; i++) soft.blob(x0 + 0.5 + i * ((x1 - x0 - 1) / 3), y0 + 0.4, (z0 + z1) / 2, 0.45, 0.22, 0.28, col(0xd8b858), { detail: 1, dapple: 0.2, seed: i });
  wall(solids, x0 + 0.1, (z0 + z1) / 2, x1 - 0.1, (z0 + z1) / 2, y0 + 0.55, (z1 - z0) / 2);
}

// ── A tub of water ──────────────────────────────────────────────────────────
function tub(k, soft, at, solids, b) {
  const [x0, z0, x1, z1] = b.rect;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const r = (x1 - x0) / 2;
  const { lo, hi } = under(at, b.rect);
  k.drum(cx, lo - 0.2, cz, r, hi + 0.6 - lo + 0.2, col(0x9a9ea2), SURF.tin, 16);
  soft.drum(cx, hi + 0.5, cz, r - 0.07, r - 0.07, 0.03, WATER, { sides: 16 });
  wall(solids, cx, cz, cx, cz, hi + 0.6, r);
}

// ── Crates for the goats ────────────────────────────────────────────────────
function crates(k, at, solids, b) {
  const [x0, z0, x1, z1] = b.rect;
  const { lo, hi } = under(at, b.rect);
  const y0 = hi + 0.02;
  k.box(x0, lo - 0.2, z0, x1, y0 + 0.75, z1, PAL.wood, SURF.wood);
  for (const y of [y0 + 0.25, y0 + 0.5]) k.box(x0 - 0.01, y, z0 - 0.01, x1 + 0.01, y + 0.03, z1 + 0.01, PAL.woodDark, SURF.wood);
  k.box(x0 + 0.2, y0 + 0.75, z0 + 0.2, x1 - 0.2, y0 + 1.4, z1 - 0.2, PAL.weathered, SURF.wood);
  wall(solids, (x0 + x1) / 2, (z0 + z1) / 2, (x0 + x1) / 2, (z0 + z1) / 2, y0 + 1.4, (x1 - x0) / 2);
}

export function buildBarnyard(k, soft, at, solids, blockers) {
  coop(k, soft, solids, blockers);
  for (const pen of Object.values(P.PENS)) {
    for (const b of pen.blocks) {
      if (b.kind === 'shed') shed(k, soft, at, solids, blockers, b);
      else if (b.kind === 'trough') trough(k, soft, at, solids, b);
      else if (b.kind === 'tub') tub(k, soft, at, solids, b);
      else if (b.kind === 'crates') crates(k, at, solids, b);
    }
  }
}

