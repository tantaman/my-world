// A trunk line: a long way by rail between the hubs of neighbouring hub
// squares (towns/hubs.js), faster than the little loops and with a station at
// each end and at the places between.
//
// It is made to be a loop, so that everything about a line (its track, its
// trains, its timetable, riding it) works for it as it does for the others.
// Two tracks run side by side along the way between the hubs, the trains
// going out on one and coming back on the other, and round a balloon loop at
// each end, which the two tracks part to reach: so a train goes from one hub
// to the other and back, round and round.
//
// The way between is found as a road's is (core/pathing.js), on a grid, with
// what a railway asks of the land: climbing no more than a logging line does,
// bending no tighter, going round the lakes, the towns, the old places, the
// loops and everything else there before it. It is only there if the land
// will take it: where a way over it can't be found, or it would need too much
// trestle, it isn't.
//
// No three.js in here: the tests read it.

import { astar, resampleOpen, smooth, sampleCurve, tightest as tightestOpen } from '../core/pathing.js';
import { onPlan } from '../world/frame.js';
import { catmullRom, resample, tightest, DS } from './lines.js';

export const SPEED = { speed: 20, accel: 0.55 }; // m/s at most, and m/s²: about 70 km/h
const GRID = 24; // m between the points of the survey's grid
const PATH = { grid: GRID, fan: 0.5, grade: 0.04, gradeCost: 1.4, turnCost: 400, turnMost: 1 };
const GRADE_ASKED = 0.04; // (the grid's slopes are gentler than the land's: the line may climb more, 0.06, when it is laid)
const BODY = 2.3; // m from the middle of the way to each track
const BALLOON = 60; // m: the radius of the loop at each end
const FLARE = 320; // m over which the tracks part, from the way's middle to a balloon's width
const OUT = 160; // m from the edge of a hub town to the balloon
const MARGIN = 500; // m the survey looks round the straight way between the ends
const BAND = 1800; // m either side of the straight way the grid is worked out for
const MIN_LENGTH = 2800; // m: no trunk is shorter than this, between its balloons
const MIN_RADIUS = 62; // m: the tightest bend the way itself may have (a track beside it is a little tighter)
const DETOUR = [1.5, 900]; // no longer than this many times the straight way, and this many m
const TOWN_KEEP = 45; // m kept back from a town's lots
const LAKE_KEEP = 22; // m kept back from a lake's shore
const LOOP_KEEP = 70; // m kept back from another line's track
const SLOPE_FROM = 0.09;
const SLOPE_COST = 7;
const STREAM_COST = 5;
const RIVER_COST = 22;
const POINTS_A_STEP = 20;
const CLEAR_STEP = 330;
const STATION_GAP = 2600; // m between the stations along the way
const WAIT = 'wait';

const smoothstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// How far out from its middle a town reaches (m).
const reachOf = (t) => Math.max(t.box[2] - t.box[0], t.box[3] - t.box[1]) / 2;

// The way (x, z of its middle, ds m apart) between two hub towns, and the
// ring round it that the line is: { way, ring: { n, ds, x, z }, targets, ... }
// or null. A generator (core/searches.ts), where
//   lines   the Lines (lines.js)
//   A, B    the hub towns
//   towns   the Towns, for the towns it must keep clear of
export function* surveyTrunk(lines, A, B, towns) {
  const gen = lines.gen;
  const dx = B.x - A.x;
  const dz = B.z - A.z;
  const D = Math.hypot(dx, dz);
  const ux = dx / D;
  const uz = dz / D;
  const reachA = reachOf(A) + OUT + BALLOON;
  const reachB = reachOf(B) + OUT + BALLOON;
  const TA = { x: A.x + ux * reachA, z: A.z + uz * reachA };
  const TB = { x: B.x - ux * reachB, z: B.z - uz * reachB };
  const Lc = Math.hypot(TB.x - TA.x, TB.z - TA.z);
  if (Lc < MIN_LENGTH) return null;
  // the ends of its straight leads, where the way over the land begins and ends
  const pa = { x: TA.x + ux * FLARE, z: TA.z + uz * FLARE };
  const pb = { x: TB.x - ux * FLARE, z: TB.z - uz * FLARE };

  const x0 = Math.min(TA.x, TB.x) - MARGIN;
  const z0 = Math.min(TA.z, TB.z) - MARGIN;
  const x1 = Math.max(TA.x, TB.x) + MARGIN;
  const z1 = Math.max(TA.z, TB.z) + MARGIN;
  if (lines.keepOff(x0, z0, x1, z1)) return null;
  yield;

  // ── What it keeps clear of ──
  const avoid = yield* lines._avoid(x0, z0, x1, z1);
  // the towns' lots, and the other lines (which are found first, so that
  // this is the same wherever it's found from)
  const shapes = [];
  const C = towns.size;
  for (let j = Math.floor(z0 / C) - 1; j <= Math.floor(z1 / C) + 1; j++) {
    for (let i = Math.floor(x0 / C) - 1; i <= Math.floor(x1 / C) + 1; i++) {
      let t = towns.peek(i, j);
      while (t === undefined && lines.patient) {
        yield WAIT;
        t = towns.peek(i, j);
      }
      if (t === undefined) t = towns.cell(i, j);
      if (t && t.box[0] <= x1 && t.box[2] >= x0 && t.box[1] <= z1 && t.box[3] >= z0) shapes.push({ site: t, rects: t.plan });
      yield;
    }
  }
  const loops = yield* lines._loopsIn(x0, z0, x1, z1);
  yield;

  // ── The grid ──
  const nx = Math.ceil((x1 - x0) / GRID) + 1;
  const nz = Math.ceil((z1 - z0) / GRID) + 1;
  const N = nx * nz;
  const hg = new Float32Array(N);
  const extra = new Float32Array(N);
  const blocked = new Uint8Array(N);
  const w = gen.water;
  const nodeX = (i) => x0 + i * GRID;
  const nodeZ = (j) => z0 + j * GRID;
  // (only a band along the straight way is worked out: the rest is kept off)
  const band = (x, z) => Math.abs((x - TA.x) * -uz + (z - TA.z) * ux) < BAND;
  for (let j = 0; j < nz; j++) {
    const z = nodeZ(j);
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const x = nodeX(i);
      if (!band(x, z)) {
        blocked[k] = 1;
        continue;
      }
      hg[k] = gen.broadHeight(x, z, 0);
      w.probe(x, z);
      if ((w.kind === 'lake' || w.kind === 'pond' || w.kind === 'sea') && w.edge < LAKE_KEEP) blocked[k] = 1;
      else if (w.edge < 0) extra[k] += w.kind === 'river' ? RIVER_COST : STREAM_COST;
      if (k % POINTS_A_STEP === POINTS_A_STEP - 1) yield;
    }
  }
  const range = (a0, a1, b0, b1) => [Math.max(0, Math.floor((a0 - x0) / GRID)), Math.min(nx - 1, Math.ceil((a1 - x0) / GRID)), Math.max(0, Math.floor((b0 - z0) / GRID)), Math.min(nz - 1, Math.ceil((b1 - z0) / GRID))];
  const disc = (cx, cz, r) => {
    const [i0, i1, j0, j1] = range(cx - r, cx + r, cz - r, cz + r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(nodeX(i) - cx, nodeZ(j) - cz) <= r) blocked[j * nx + i] = 1;
  };
  for (const a of avoid) disc(a.x, a.z, a.r + 40);
  for (const s of shapes) {
    const m = TOWN_KEEP;
    const [i0, i1, j0, j1] = range(s.site.box[0] - m, s.site.box[2] + m, s.site.box[1] - m, s.site.box[3] + m);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (onPlan(s.site, nodeX(i), nodeZ(j), m, s.rects)) blocked[j * nx + i] = 1;
    yield;
  }
  for (const line of loops) {
    for (let q = 0; q < line.n; q += 3) {
      if (line.x[q] < x0 - LOOP_KEEP || line.x[q] > x1 + LOOP_KEEP || line.z[q] < z0 - LOOP_KEEP || line.z[q] > z1 + LOOP_KEEP) continue;
      disc(line.x[q], line.z[q], LOOP_KEEP);
    }
    yield;
  }
  // a hillside across the way costs: the track would need a bank down one side
  for (let j = 1; j < nz - 1; j++) {
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (blocked[k]) continue;
      const sx = (hg[k + 1] - hg[k - 1]) / (2 * GRID);
      const sz = (hg[k + nx] - hg[k - nx]) / (2 * GRID);
      const s = Math.hypot(sx, sz);
      if (s > SLOPE_FROM) extra[k] += (s - SLOPE_FROM) * SLOPE_COST * 10;
    }
    if (j % 8 === 0) yield;
  }

  // ── The least costly way between the leads ──
  const snap = (p) => Math.round((p.z - z0) / GRID) * nx + Math.round((p.x - x0) / GRID);
  const free = (p) => {
    const k0 = snap(p);
    if (!blocked[k0]) return k0;
    const ci = k0 % nx;
    const cj = Math.floor(k0 / nx);
    let best = -1;
    let bd = Infinity;
    for (let dj = -3; dj <= 3; dj++) {
      for (let di = -3; di <= 3; di++) {
        const i = ci + di;
        const j = cj + dj;
        if (i < 0 || j < 0 || i >= nx || j >= nz || blocked[j * nx + i]) continue;
        const d = Math.hypot(di, dj);
        if (d < bd) {
          bd = d;
          best = j * nx + i;
        }
      }
    }
    return best;
  };
  const from = free(pa);
  const to = free(pb);
  if (from < 0 || to < 0) return null;
  const heading = Math.atan2(uz, ux);
  const path = yield* astar({ nx, nz, hg, extra, blocked }, from, to, heading, heading, { ...PATH, grade: GRADE_ASKED });
  if (!path) return null;

  // ── A smooth curve through it ──
  const way = [[TA.x, TA.z], [pa.x, pa.z]];
  for (let q = 1; q < path.length - 1; q++) way.push([nodeX(path[q] % nx), nodeZ(Math.floor(path[q] / nx))]);
  way.push([pb.x, pb.z], [TB.x, TB.z]);
  const pts = resampleOpen(way, GRID);
  let mid = null;
  for (let round = 0; round < 6; round++) {
    smooth(pts, 12);
    yield;
    mid = sampleCurve(pts, 12);
    if (tightestOpen(mid, 1) >= MIN_RADIUS) break;
    mid = null;
  }
  if (!mid) return null;
  if ((mid.n - 1) * mid.ds > DETOUR[0] * Lc + DETOUR[1]) return null;

  // ── Two tracks, and a balloon at each end ──
  // Along the way at sample i the tracks are a track's width either side of
  // it, parting to a balloon's width over the last FLARE m at each end.
  const { n: m, ds: step } = mid;
  const Lm = (m - 1) * step;
  const tx = new Float64Array(m);
  const tz = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(m - 1, i + 1);
    const l = Math.hypot(mid.x[b] - mid.x[a], mid.z[b] - mid.z[a]) || 1;
    tx[i] = (mid.x[b] - mid.x[a]) / l;
    tz[i] = (mid.z[b] - mid.z[a]) / l;
  }
  // (the left of the way looking along it, with x east and z south)
  const nxl = (i) => tz[i];
  const nzl = (i) => -tx[i];
  const half = (i) => {
    const u = i * step;
    const e = Math.min(u, Lm - u);
    return BODY + (BALLOON - BODY) * (1 - smoothstep(e / FLARE));
  };
  const ring = [];
  for (let i = 0; i < m; i++) ring.push([mid.x[i] - nxl(i) * half(i), mid.z[i] - nzl(i) * half(i)]);
  // round the far end, bulging forward, from the right to the left
  const K = 14;
  for (let k = 1; k < K; k++) {
    const th = (k / K) * Math.PI;
    const i = m - 1;
    ring.push([mid.x[i] + BALLOON * (-nxl(i) * Math.cos(th) + tx[i] * Math.sin(th)), mid.z[i] + BALLOON * (-nzl(i) * Math.cos(th) + tz[i] * Math.sin(th))]);
  }
  for (let i = m - 1; i >= 0; i--) ring.push([mid.x[i] + nxl(i) * half(i), mid.z[i] + nzl(i) * half(i)]);
  // ...and round the near end, bulging back
  for (let k = 1; k < K; k++) {
    const th = (k / K) * Math.PI;
    const i = 0;
    ring.push([mid.x[i] + BALLOON * (nxl(i) * Math.cos(th) - tx[i] * Math.sin(th)), mid.z[i] + BALLOON * (nzl(i) * Math.cos(th) - tz[i] * Math.sin(th))]);
  }
  const curve = resample(catmullRom(ring, 4), DS);
  yield;
  if (tightest(curve) < 50) return null;
  // the track keeps out of what the grid kept it out of (at its coarseness)
  for (let i = 0; i < curve.n; i += 3) {
    const cx = Math.round((curve.x[i] - x0) / GRID);
    const cz = Math.round((curve.z[i] - z0) / GRID);
    if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) return null;
    if (blocked[cz * nx + cx] && Math.hypot(curve.x[i] - TA.x, curve.z[i] - TA.z) > BALLOON * 2 && Math.hypot(curve.x[i] - TB.x, curve.z[i] - TB.z) > BALLOON * 2) {
      // (between two grid points a corner may be cut: only a point well inside what is kept off counts)
      for (const s of shapes) if (onPlan(s.site, curve.x[i], curve.z[i], 6, s.rects)) return null;
    }
    if (i % 300 === 0) yield;
  }

  // ── Where the stations go ──
  // A pair at each place along the way: one on each track, opposite each
  // other, the first and the last by the balloons.
  const places = Math.max(2, Math.round(Lm / STATION_GAP) + 1);
  const spots = [];
  for (let p = 0; p < places; p++) {
    const u = FLARE * 0.55 + ((Lm - 2 * FLARE * 0.55) * p) / (places - 1);
    const i = Math.round(u / step);
    for (const sign of [-1, 1]) {
      const ex = mid.x[i] + sign * nxl(i) * half(i);
      const ez = mid.z[i] + sign * nzl(i) * half(i);
      let best = 0;
      let bd = Infinity;
      for (let q = 0; q < curve.n; q++) {
        const d = (curve.x[q] - ex) ** 2 + (curve.z[q] - ez) ** 2;
        if (d < bd) {
          bd = d;
          best = q;
        }
      }
      spots.push({ s: best * curve.ds, half: 110 });
    }
    yield;
  }
  return { curve, avoid, spots, length: Lm, places };
}
