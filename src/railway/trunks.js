// A trunk line: a long way by rail between the hubs of neighbouring hub
// squares (towns/hubs.js), faster than the little loops and with a station at
// each hub and at the places between. Going east it may run on through a hub,
// round the town's edge (a bypass), to the hub after, and so on, until a hub
// where it ends: so a ride can be tens of kilometres without changing trains.
//
// It is made to be a loop, so that everything about a line (its track, its
// trains, its timetable, riding it) works for it as it does for the others.
// Two tracks run side by side along the way, the trains going out on one and
// coming back on the other, and round a balloon loop at each end, which the
// two tracks part to reach: so a train goes from one end to the other and
// back, round and round.
//
// It is found in pieces, each on its own so that what one finds doesn't
// depend on its neighbours: a leg (the way between two hubs, from the
// balloon's place at one to the balloon's place at the other) and a bypass
// (round a hub's town, from where a leg ends to where the next begins). A
// line is a run of them (lines.js says which), and made of them here
// (buildChain).
//
// A way is found as a road's is (core/pathing.js), on a grid, with what a
// railway asks of the land: climbing no more than a logging line does,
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
const OUT = 320; // m from the edge of a hub town to the balloon
const OUTS = [OUT, 240, 160, 420, 520]; // ...or one of these, the first that is dry
const MARGIN = 500; // m the survey looks round the straight way between the ends
const BAND = 1800; // m either side of the straight way the grid is worked out for
const MIN_LENGTH = 2800; // m: no leg is shorter than this, between its ends
const MIN_RADIUS = 62; // m: the tightest bend the way itself may have (a track beside it is a little tighter)
const DETOUR = [1.5, 900]; // a leg is no longer than this many times the straight way, and this many m
const DETOUR_ROUND = [2.6, 700]; // ...and a bypass this many (it goes round a town)
const LEAD_ROUND = 60; // m of straight track at each end of a bypass
const TURN_MOST = -0.17; // cosine of the most a line turns at a hub it runs through (about 100 degrees)
const HUB_HALF = 220; // m either side of the nearest to a hub that a station is looked for
const TOWN_KEEP = 45; // m kept back from a town's lots
const LAKE_KEEP = 22; // m kept back from a lake's shore
const LOOP_KEEP = 70; // m kept back from another line's track
export const BALLOON_KEEP = BALLOON + LOOP_KEEP; // m round the middle of a balloon that another line's way keeps out of
const SLOPE_FROM = 0.09;
const SLOPE_COST = 7;
const STREAM_COST = 5;
const RIVER_COST = 22;
const POINTS_A_STEP = 20;
const CLEAR_STEP = 330;
const STATION_GAP = 2600; // m between the stations along the way
const ATTEMPTS = [[1, 0.5], [0.4, 1]]; // how much of a lead, and how wide a fan an end may leave by, to try in turn
const WAIT = 'wait';

const smoothstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// How far out from its middle a town reaches (m).
export const reachOf = (t) => Math.max(t.box[2] - t.box[0], t.box[3] - t.box[1]) / 2;

// Whether a place is dry enough for a track.
const dryAt = (gen, x, z) => {
  const w = gen.water;
  w.probe(x, z);
  return !((w.kind === 'lake' || w.kind === 'pond' || w.kind === 'sea') && w.edge < LAKE_KEEP);
};

// How far from a hub's middle, going out from it along (ux, uz), the middle
// of a way's end is: its town, the gap (OUT, or less or more where that is
// water) and room for a balloon. Only of the hub and the way out, so that
// the leg and the bypass that meet there agree.
export function reachAt(gen, hub, ux, uz) {
  const base = reachOf(hub) + BALLOON;
  for (const out of OUTS) {
    const r = base + out;
    if ([-BALLOON, 0, 120, 240].every((k) => dryAt(gen, hub.x + ux * (r + k), hub.z + uz * (r + k)))) return r;
  }
  return base + OUT;
}

const unit = (dx, dz) => {
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
};

// Where the leg from hub A to hub B begins and ends: { a, b (the points the
// tracks' middle starts and ends at, a balloon's room out from each town),
// ua, ub (the way it heads there), length }.
export function legEnds(gen, A, B) {
  const u = unit(B.x - A.x, B.z - A.z);
  const ra = reachAt(gen, A, u.x, u.z);
  const rb = reachAt(gen, B, -u.x, -u.z);
  const a = { x: A.x + u.x * ra, z: A.z + u.z * ra };
  const b = { x: B.x - u.x * rb, z: B.z - u.z * rb };
  return { a, b, ua: u, ub: u, length: Math.hypot(b.x - a.x, b.z - a.z), lead: FLARE, detour: DETOUR, minLength: MIN_LENGTH };
}

// Where the way round hub P begins and ends, coming from the hub Pp and
// going on to Pn: from where the leg from Pp ends to where the leg to Pn
// begins. null if the line would have to turn too sharply there.
export function bypassEnds(gen, P, Pp, Pn) {
  const ui = unit(P.x - Pp.x, P.z - Pp.z);
  const uo = unit(Pn.x - P.x, Pn.z - P.z);
  if (ui.x * uo.x + ui.z * uo.z < TURN_MOST) return null;
  const ri = reachAt(gen, P, -ui.x, -ui.z);
  const ro = reachAt(gen, P, uo.x, uo.z);
  const a = { x: P.x - ui.x * ri, z: P.z - ui.z * ri };
  const b = { x: P.x + uo.x * ro, z: P.z + uo.z * ro };
  return { a, b, ua: ui, ub: uo, length: Math.hypot(b.x - a.x, b.z - a.z), lead: LEAD_ROUND, detour: DETOUR_ROUND, minLength: 0 };
}

// The way between two ends (legEnds, bypassEnds): { way: [[x, z], …] (the
// leads and the grid's path between, not yet smoothed), avoid, shapes (the
// towns it keeps out of), length } or null. A generator (core/searches.ts),
// where
//   lines   the Lines (lines.js)
//   towns   the Towns, for the towns it must keep clear of
//   e       the ends
//   keep    discs ({ x, z, r }) it also keeps out of
export function* surveyWay(lines, towns, e, keep = []) {
  const gen = lines.gen;
  const TA = e.a;
  const TB = e.b;
  const Lc = e.length;
  if (Lc < e.minLength) return null;
  const u = unit(TB.x - TA.x, TB.z - TA.z);
  const ux = u.x;
  const uz = u.z;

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
  for (const k of keep) disc(k.x, k.z, k.r);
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
  // (if the way ahead of an end is blocked at once, by something at its door, with a shorter lead and a wider fan)
  let path = null;
  let pa = null;
  let pb = null;
  let from = -1;
  let to = -1;
  for (const [reach, fan] of ATTEMPTS) {
    pa = { x: TA.x + e.ua.x * e.lead * reach, z: TA.z + e.ua.z * e.lead * reach };
    pb = { x: TB.x - e.ub.x * e.lead * reach, z: TB.z - e.ub.z * e.lead * reach };
    from = free(pa);
    to = free(pb);
    if (from < 0 || to < 0) continue;
    path = yield* astar({ nx, nz, hg, extra, blocked }, from, to, Math.atan2(e.ua.z, e.ua.x), Math.atan2(e.ub.z, e.ub.x), { ...PATH, grade: GRADE_ASKED, fan });
    if (path) break;
  }
  if (!path) return null;

  // ── Whether it can be smoothed to what a train can take ──
  const way = [[TA.x, TA.z], [pa.x, pa.z]];
  for (let q = 1; q < path.length - 1; q++) way.push([nodeX(path[q] % nx), nodeZ(Math.floor(path[q] / nx))]);
  way.push([pb.x, pb.z], [TB.x, TB.z]);
  const mid = yield* smoothWay(way);
  if (!mid) return null;
  const length = (mid.n - 1) * mid.ds;
  if (length > e.detour[0] * Lc + e.detour[1]) return null;
  return { way, avoid, shapes, length };
}

// A smooth curve through a way, bent no tighter than a train can take: { n,
// ds, x, z } or null. A generator.
function* smoothWay(way) {
  const pts = resampleOpen(way, GRID);
  for (let round = 0; round < 6; round++) {
    smooth(pts, 12);
    yield;
    const mid = sampleCurve(pts, 12);
    if (tightestOpen(mid, 1) >= MIN_RADIUS) return mid;
  }
  return null;
}

// A line from the pieces it is made of, in order: legs and bypasses (what
// surveyWay found, each as { way, avoid, shapes }), and the hubs along it,
// from the first to the last ({ hub (the town), through (whether it runs on
// past it) }, one more than the legs). -> { curve (the ring, closed, sampled
// every DS m), avoid, spots, length (of the way), places } or null, where
// places says which hub, if any, each station place is (the spots come two
// to a place, one on each track). A generator.
export function* buildChain(lines, parts, hubs) {
  const way = [];
  for (const part of parts) {
    for (const p of part.way) {
      const l = way[way.length - 1];
      if (l && Math.hypot(l[0] - p[0], l[1] - p[1]) < 1) continue;
      way.push(p);
    }
  }
  const mid = yield* smoothWay(way);
  if (!mid) return null;
  const avoid = [];
  const seen = new Set();
  const shapes = new Map();
  for (const part of parts) {
    for (const a of part.avoid) {
      const k = `${a.key ?? ''}:${a.x}:${a.z}`;
      if (!seen.has(k)) {
        seen.add(k);
        avoid.push(a);
      }
    }
    for (const sh of part.shapes) shapes.set(sh.site, sh);
  }
  yield;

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
  // the track keeps out of the towns' lots (a corner cut between two grid
  // points may have gone into one: only a point well inside counts)
  const first = way[0];
  const last = way[way.length - 1];
  for (let i = 0; i < curve.n; i += 3) {
    const cx = curve.x[i];
    const cz = curve.z[i];
    if (Math.hypot(cx - first[0], cz - first[1]) < BALLOON * 2 || Math.hypot(cx - last[0], cz - last[1]) < BALLOON * 2) continue;
    for (const { site, rects } of shapes.values()) {
      if (cx < site.box[0] - 10 || cx > site.box[2] + 10 || cz < site.box[1] - 10 || cz > site.box[3] + 10) continue;
      if (onPlan(site, cx, cz, 6, rects)) return null;
    }
    if (i % 300 === 0) yield;
  }

  // ── Where the stations go ──
  // A pair at each place along the way: one on each track, opposite each
  // other. A place at each hub (the first and the last by the balloons, the
  // others where the way comes nearest the town), and others between, about
  // STATION_GAP m apart.
  const at = [];
  hubs.forEach((h, q) => {
    if (q === 0) at.push({ u: FLARE * 0.55, hub: h.hub, half: 110 });
    else if (q === hubs.length - 1) at.push({ u: Lm - FLARE * 0.55, hub: h.hub, half: 110 });
    else {
      let best = 0;
      let bd = Infinity;
      for (let i = 0; i < m; i++) {
        const d = (mid.x[i] - h.hub.x) ** 2 + (mid.z[i] - h.hub.z) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      at.push({ u: best * step, hub: h.hub, half: HUB_HALF });
    }
  });
  at.sort((a, b) => a.u - b.u);
  const places = [];
  for (let q = 0; q < at.length; q++) {
    if (q > 0) {
      const gap = at[q].u - at[q - 1].u;
      const between = Math.max(0, Math.round(gap / STATION_GAP) - 1);
      for (let k = 1; k <= between; k++) places.push({ u: at[q - 1].u + (gap * k) / (between + 1), hub: null, half: 110 });
    }
    places.push(at[q]);
  }
  const spots = [];
  for (const place of places) {
    const i = Math.max(0, Math.min(m - 1, Math.round(place.u / step)));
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
      spots.push({ s: best * curve.ds, half: place.half });
    }
    yield;
  }
  return { curve, avoid, spots, length: Lm, places: places.map((p) => p.hub) };
}
