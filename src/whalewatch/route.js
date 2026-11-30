// The way a whale watching boat goes: from her berth along whatever water
// there is (down a river, across a harbour), out into the open sea, and on
// across it to deep water, where the whales are. Pure: handed how much room
// there is for her at any point, it finds the way.
//
// It is looked for on a grid that is only worked out where the search goes:
// a Dijkstra from where she starts, wide water costing less than narrow so
// she keeps to the middle of a channel, ending at the first cell that is
// where she's going (goal(x, z, cost)). That is done twice, first to the
// open sea (as fine a grid as a river wants: a boat's width is a few cells),
// then on to the whale ground (a coarse one: it is all open water). A river
// is a few thousand cells; the sea a few tens of thousands. It is a
// generator, yielding every few dozen cells (a millisecond or two:
// game/budget.ts), as every search here is, so it can be spread over frames.
//
// Then it's drawn straight where it can be, rounded at the corners, and kept
// to the water she has room in (as the airboat's way is: swamptour/route.js).
//
// room(x, z) is m of water either side of her middle line at that point,
// and 0 where she can't go (sites.js says how it's worked out).

import { MinHeap } from '../core/heap.ts';

export const CELL = 2.5; // m: the finest grid the way is looked for on: a river is only a few boat-widths across
const NARROW = 3; // how much more a cell costs on the edge of what she can go through than in the open
const STEP = 3; // m between the points the way is kept as
const SEE = 2.5; // m between the samples a line of sight is looked at
const MARGIN = 0.92; // a line of sight must keep this share of the room she needs
const THROUGH = 40; // cells expanded between yields (each is eight looks at the land: a millisecond or so)
const MOST_COST = 2.6; // the way may cost this many times the most it's to be long
// m/s: in a river or a harbour, and in the open sea; the room (m) each is for.
// How it goes along the way: core/course.ts.
/** @type {import('../core/course.ts').Pace} */
export const PACE = { narrow: 5.5, open: 16, clear: [4.5, 45], idle: 1.6, sideways: 1.5, speedUp: 0.9, slowDown: 1.3 };

const OFF = 4096;
const SPAN = 8192;
const keyOf = (i, j) => (i + OFF) * SPAN + (j + OFF);

// The Dijkstra both of those are: from `from` ({ x, z }), cell by cell, the
// cheapest first, until goal(x, z, cost) says yes to one (cost: m of way,
// weighted: a little more than its length), or none is left, or it has gone
// as far as it may (`most`, and `cap` cells). A generator that yields as it
// goes.
// -> { hit: the cell it ended at, or undefined, why: 'goal' | 'closed' |
//    'far', g, back, done, key... } (see wayTo and flood for what's made of it)
function* dijkstra(room, from, { clear, goal = null, most, cap, cell }) {
  const rooms = new Map();
  const roomAt = (k, i, j) => {
    let r = rooms.get(k);
    if (r === undefined) {
      r = room(from.x + i * cell, from.z + j * cell);
      rooms.set(k, r);
    }
    return r;
  };
  const g = new Map(); // cell -> the cost of the cheapest way found to it
  const back = new Map(); // cell -> the cell before it on that way
  const done = new Set();
  const heap = new MinHeap();
  const k0 = keyOf(0, 0);
  const found = { g, back, done, from, cell, hit: undefined, why: 'far' };
  if (roomAt(k0, 0, 0) < clear) return found;
  g.set(k0, 0);
  heap.push(k0, 0);
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  const cost = (r) => 1 + NARROW / (1 + Math.max(0, r - clear) / 2);
  let n = 0;
  while (heap.size) {
    const k = heap.pop();
    if (done.has(k)) continue;
    done.add(k);
    const i = Math.floor(k / SPAN) - OFF;
    const j = (k % SPAN) - OFF;
    const here = roomAt(k, i, j);
    const spent = g.get(k) * cell;
    if (goal && goal(from.x + i * cell, from.z + j * cell, spent)) {
      found.hit = k;
      found.why = 'goal';
      return found;
    }
    if (spent > most * MOST_COST || done.size > cap) return found;
    if (++n % THROUGH === 0) yield;
    for (const [di, dj, len] of DIRS) {
      const a = i + di;
      const b = j + dj;
      if (Math.abs(a) >= OFF || Math.abs(b) >= OFF) continue;
      const q = keyOf(a, b);
      if (done.has(q)) continue;
      const rq = roomAt(q, a, b);
      if (rq < clear) continue;
      // (no cutting a corner between two banks)
      if (di && dj && (roomAt(keyOf(i + di, j), i + di, j) < clear || roomAt(keyOf(i, j + dj), i, j + dj) < clear)) continue;
      const ng = g.get(k) + len * (cost(here) + cost(rq)) * 0.5;
      if (ng < (g.get(q) ?? Infinity)) {
        g.set(q, ng);
        back.set(q, k);
        heap.push(q, ng);
      }
    }
  }
  found.why = 'closed';
  return found;
}

const xzOf = (f, k) => [f.from.x + (Math.floor(k / SPAN) - OFF) * f.cell, f.from.z + ((k % SPAN) - OFF) * f.cell];
// The cells from the start to cell k, along what came before each.
const chainTo = (f, k) => {
  const cells = [];
  for (let c = k; c !== undefined; c = f.back.get(c)) cells.push(xzOf(f, c));
  return cells.reverse();
};

// The way from `from` ({ x, z }) to the first place goal(x, z, cost) says yes
// to: a generator that yields as it goes, and returns { cells: [[x, z], ...],
// exit: [x, z], cost }, or null where there's no way within `most` m, or the
// search gives up after `cap` cells; or { closed: [x0, z0, x1, z1] } where the
// water she can go on is all gone over and has nowhere that goal likes (a
// pond, a lake, a bay too shallow to leave by): that is the box it fills.
//   room       (x, z) -> m of room there, 0 if she can't go
//   goal       (x, z, cost) -> whether that is where the way ends
//   clear      m of room she needs, the least
//   cell       m: the grid
export function* wayTo(room, from, { clear, goal, most = 4200, cap = 40000, cell = CELL }) {
  const f = yield* dijkstra(room, from, { clear, goal, most, cap, cell });
  if (f.why === 'goal') {
    const cells = chainTo(f, f.hit);
    return { cells, exit: cells[cells.length - 1], cost: f.g.get(f.hit) * cell };
  }
  if (f.why !== 'closed') return null;
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const k of f.done) {
    const [x, z] = xzOf(f, k);
    x0 = Math.min(x0, x);
    z0 = Math.min(z0, z);
    x1 = Math.max(x1, x);
    z1 = Math.max(z1, z);
  }
  return { closed: [x0 - cell, z0 - cell, x1 + cell, z1 + cell] };
}

// Everywhere she can go within `most` m of `from`, and the way back from
// each: a generator, returning { cells: [{ k, x, z, cost }, ...] cheapest
// first (cost: m of way, weighted), back(k) -> [[x, z], ...] the cells from
// `from` to k }.
export function* flood(room, from, { clear, most, cap = 60000, cell = CELL }) {
  const f = yield* dijkstra(room, from, { clear, most, cap, cell });
  const order = [...f.done].sort((a, b) => f.g.get(a) - f.g.get(b));
  const cells = order.map((k) => {
    const [x, z] = xzOf(f, k);
    return { k, x, z, cost: f.g.get(k) * cell };
  });
  return { cells, back: (k) => chainTo(f, k) };
}

// Her way drawn from the cells: a line of sight where she can go straight,
// the corners rounded where the room allows, then a point every STEP m, each
// with the room there is (m, kept to `top`). A generator, as wayTo is.
// -> { pts: [[x, z], ...], clear: [m, ...] }
export function* draw(cells, room, clear, top = 60) {
  const ok = (a, b) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.ceil(len / SEE);
    for (let s = 1; s < n; s++) if (room(a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n) < clear * MARGIN) return false;
    return true;
  };
  // the farthest cell it can see from a, found by doubling and then halving
  // (a straight run of open sea is a thousand cells: not one look at a time)
  const corners = [0];
  let a = 0;
  let looks = 0;
  while (a < cells.length - 1) {
    let lo = a + 1; // (the next cell is always one it can go to)
    let step = 1;
    while (lo + step < cells.length && ok(cells[a], cells[lo + step])) {
      lo += step;
      step *= 2;
      if (++looks % 8 === 0) yield;
    }
    let hi = Math.min(cells.length - 1, lo + step);
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (ok(cells[a], cells[m])) lo = m;
      else hi = m;
      if (++looks % 8 === 0) yield;
    }
    corners.push(lo);
    a = lo;
  }
  let line = corners.map((c) => cells[c]);
  const q = (p, r, t) => [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t];
  for (let pass = 0; pass < 3; pass++) {
    const out = [line[0]];
    for (let i = 1; i < line.length - 1; i++) {
      const [p, b, c] = [line[i - 1], line[i], line[i + 1]];
      const u = q(b, p, 0.25);
      const w = q(b, c, 0.25);
      if (ok(u, w)) out.push(u, w);
      else out.push(b);
    }
    out.push(line[line.length - 1]);
    line = out;
    yield;
  }
  const pts = resample(line, STEP);
  const free = [];
  for (let i = 0; i < pts.length; i++) {
    let r = room(pts[i][0], pts[i][1]);
    // (rounding a corner can clip a bank: back to the nearest cell it came by)
    if (r < clear * 0.8) {
      let best = pts[i];
      let bd = Infinity;
      for (const c of cells) {
        const d = (c[0] - pts[i][0]) ** 2 + (c[1] - pts[i][1]) ** 2;
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      pts[i] = best.slice();
      r = room(pts[i][0], pts[i][1]);
    }
    free.push(Math.min(top, r));
    if (i % 30 === 29) yield;
  }
  return { pts, clear: free };
}

// Points every `step` m along a line.
export function resample(line, step) {
  const out = [line[0].slice()];
  let left = step;
  for (let i = 0; i < line.length - 1; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-9) continue;
    let t = 0;
    while (len - t >= left) {
      t += left;
      out.push([a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len]);
      left = step;
    }
    left -= len - t;
  }
  const last = line[line.length - 1];
  const end = out[out.length - 1];
  if (Math.hypot(last[0] - end[0], last[1] - end[1]) > step * 0.3) out.push(last.slice());
  return out;
}
