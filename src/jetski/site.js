// Where the jet ski rentals are.
//
// A rental stands on the shore of a large body of water: the sea, or a lake
// big enough to open a throttle on (a hundred metres of open water ahead of
// its dock, at the least). Where is grown from the seed and the land, so
// everyone in a world finds one in the same place and nothing about it is
// saved; its name is grown from the seed too.
//
// The world is cut into CELL squares, each looked over for a rental the
// first time it is asked about. In each, the open water is found on a grid,
// the shore of it walked to from there, and the best spot is the one with the
// longest open water in front of its dock, level, dry ground behind the
// bank for the shack, and water to moor the skis in beside the dock. Nothing
// about the land changes for it: the shack stands on the ground as it is, the
// dock on posts into the water, and the plants where they stand are hidden
// as they come into view.
//
// A rental's own frame (m) has its origin on the bank, +z out over the water:
//
//   the dock    runs out along z from the bank, DOCK.w wide, as long as it takes
//               to reach water deep enough to moor in (a gentle beach takes
//               a long one: DOCK.minLen to DOCK.maxLen)
//   the skis    moored side on, alongside the dock, bow out
//   the shack   on the ground behind the bank, to one side, its window
//               looking out over the water
//
// No three.js in here: the tests read it.
//
// A site:
//   id      'jetski:<i>:<j>': a place on the map
//   name    'Blue Cove Jet Ski Rentals'
//   water   'sea' | 'lake'
//   x, z    the bank; yaw: which way +z of the frame faces (out over the water)
//   base    the height of the ground at the bank
//   level   the height of the water at the dock
//   open    m of open water in front of the dock, out to FETCH_MAX
//   len     how long its dock is (m)
//   plan    [[x0, z0, x1, z1]]: the shack and the dock, in the frame, all cleared
//   box     [x0, z0, x1, z1] in the world, round the plan
//   slots   [{ x, z, yaw }] in the frame: where the skis are moored (slotsFor(len))
//   door    where `go here` sets you down: on the dock's landward end, facing
//           the water ({ x, z, yaw })

import { toWorld, boxOf } from '../world/frame.js';
import { hash2i, mulberry32 } from '../noise.js';
import { Searches } from '../core/searches.ts';

export const CELL = 3000; // m, the side of a square
const CHANCE = 0.8; // that a square with water in it has a rental
const INSET = 120; // m in from a square's edges that its water is looked for
const GRID = 48; // m between the spots looked at for where water meets land
const RING = 24; // m round a bank that's looked at to find which way the water lies
const APART = 90; // m, at the least, between the banks looked at
const MOST = 70; // the most banks looked at closely in a square
const FETCH_MIN = 110; // m of open water ahead of the dock's end, at the least
const FETCH_MAX = 400; // ...and the most that's looked for (more is no better)
const FETCH_STEP = 20;
const YIELD_EVERY = 40; // spots looked at between yields (core/searches.ts)
export const CLEAR = 12; // m round the plan kept clear of anything else grown from the seed
const FLAT_MOST = 1.6; // m the ground may rise under the shack
const DRY = 2.5; // m from the water, at the least, for the ground the shack stands on
const MOOR_DEEP = 0.7; // m of water the skis are moored in, at the least

// The dock: where it starts (m out from the bank), how wide, and how long it
// may be: the shortest, the longest, and the steps between (m).
export const DOCK = { from: -2.5, w: 2.4, minLen: 12, maxLen: 36, step: 3 };
// The shack: its walls (x0, z0, x1, z1) in the frame, behind the bank to the left of the dock.
export const SHACK = { x0: -8.6, z0: -8, x1: -3.8, z1: -4.2 };
// The skis: alongside the dock near its end, two on its right and one on its left, bow out.
export const slotsFor = (len) => [
  { x: DOCK.w / 2 + 1.3, z: len - 8.5, yaw: 0 },
  { x: DOCK.w / 2 + 1.3, z: len - 3.5, yaw: 0 },
  { x: -(DOCK.w / 2 + 1.3), z: len - 6, yaw: 0 },
];
// The plan: what's cleared of plants and kept clear of, in the frame.
export const planFor = (len) => [
  [SHACK.x0 - 1, SHACK.z0 - 1, SHACK.x1 + 1.5, SHACK.z1 + 3],
  [DOCK.from - 0.5, -3, DOCK.w / 2 + 3, len + 1],
];

const FIRST = ['Blue', 'Sunny', 'Pelican', 'Driftwood', 'Cedar', 'Osprey', 'Sandbar', 'Kingfisher', 'Gull', 'Heron', 'Tidewater', 'Loon', 'Breezy', 'Silver', 'Harbor', 'Salt'];
const SECOND = ['Cove', 'Point', 'Landing', 'Bay', 'Shores', 'Marina', 'Beach', 'Inlet', 'Reach', 'Wharf'];

// A rental's name, from its square: 'Blue Cove Jet Ski Rentals'. First words
// go round on a lattice, so squares near each other don't share one.
const wrap = (k, n) => ((k % n) + n) % n;
export function rentalName(seed, i, j) {
  const first = FIRST[wrap(i + j * 5 + seed, FIRST.length)];
  const second = SECOND[wrap(i * 3 + j * 7 + (seed >> 4), SECOND.length)];
  return `${first} ${second} Jet Ski Rentals`;
}

// What square (i, j) is to have, from the seed alone: { i, j, rng seed }, or
// null for none. (Drawn first so that what the search finds can't change it.)
export function squareOf(seed, i, j) {
  // (offset, because hash2i gives (x, z) and (-x, -z) the same hash when both are odd)
  const rng = mulberry32(hash2i(i + 7919, j + 104729, (seed ^ 0x6a37c1) >>> 0));
  if (rng() > CHANCE) return null;
  return { i, j, name: rentalName(seed, i, j), seed: Math.floor(rng() * 1e9) };
}

// ── Looking ─────────────────────────────────────────────────────────────────

// What's at (x, z) if it's open water (the sea, or a lake: not a stream, not
// a pond): its kind; else null.
function waterAt(gen, x, z) {
  gen.water.probe(x, z, gen.forestHeight(x, z, 0));
  const k = gen.water.kind;
  return (k === 'sea' || k === 'lake') && gen.water.edge < 0 ? k : null;
}

// Where the sea or a lake meets the land in a square, as banks to try: found
// on a grid, where one spot is water and the next isn't, and narrowed down
// between them. Each is { x, z, yaw (out over the water), sea }, and has open
// water ahead of it for the dock to look out on. (Not by how far a spot is
// from a shore: that's not in metres out on the real Earth's sea.) A
// generator.
function* banksIn(gen, i, j) {
  const x0 = i * CELL + INSET;
  const z0 = j * CELL + INSET;
  const n = Math.floor((CELL - 2 * INSET) / GRID);
  let prev = new Array(n + 1).fill(null);
  let row = new Array(n + 1).fill(null);
  const crossings = [];
  let looked = 0;
  for (let b = 0; b <= n; b++) {
    for (let a = 0; a <= n; a++) {
      if (++looked % YIELD_EVERY === 0) yield;
      const x = x0 + a * GRID;
      const z = z0 + b * GRID;
      row[a] = waterAt(gen, x, z);
      if (a > 0 && !!row[a] !== !!row[a - 1]) crossings.push([x - GRID, z, x, z]);
      if (b > 0 && !!row[a] !== !!prev[a]) crossings.push([x, z - GRID, x, z]);
    }
    [prev, row] = [row, prev];
  }
  // the same stretch of shore is crossed again and again: take them a way apart
  const out = [];
  const step = Math.max(1, Math.ceil(crossings.length / (MOST * 3)));
  for (let c = 0; c < crossings.length; c += step) {
    if (++looked % 8 === 0) yield;
    const [ax, az, bx, bz] = crossings[c];
    const bank = bankBetween(gen, ax, az, bx, bz);
    if (!bank) continue;
    if (out.some((o) => Math.hypot(o.x - bank.x, o.z - bank.z) < APART)) continue;
    // open water ahead, before anything dearer is looked at
    let open = 0;
    for (let d = FETCH_STEP; d <= FETCH_MIN; d += FETCH_STEP) {
      if (!waterAt(gen, bank.x + Math.sin(bank.yaw) * d, bank.z + Math.cos(bank.yaw) * d)) break;
      open = d;
    }
    if (open < FETCH_MIN - FETCH_STEP) continue; // (the dock's own look, from its end, is the dearer one)
    out.push(bank);
    if (out.length >= MOST) break;
  }
  return out;
}

// The shore between a spot and the next (one of them water, one land), to
// the metre, and which way the water lies from it. -> { x, z, yaw, sea } or null
function bankBetween(gen, ax, az, bx, bz) {
  let wet = waterAt(gen, ax, az) ? [ax, az] : [bx, bz];
  let dry = wet[0] === ax && wet[1] === az ? [bx, bz] : [ax, az];
  const kind = waterAt(gen, wet[0], wet[1]);
  for (let k = 0; k < 6; k++) {
    const m = [(wet[0] + dry[0]) / 2, (wet[1] + dry[1]) / 2];
    if (waterAt(gen, m[0], m[1])) wet = m;
    else dry = m;
  }
  const x = (wet[0] + dry[0]) / 2;
  const z = (wet[1] + dry[1]) / 2;
  // which way the water is: round a ring, every direction that's wet pulls
  let nx = 0;
  let nz = 0;
  for (let r = 0; r < 12; r++) {
    const a = (r / 12) * Math.PI * 2;
    if (waterAt(gen, x + Math.sin(a) * RING, z + Math.cos(a) * RING)) {
      nx += Math.sin(a);
      nz += Math.cos(a);
    }
  }
  if (Math.hypot(nx, nz) < 2) return null;
  return { x, z, yaw: Math.atan2(nx, nz), sea: kind === 'sea' };
}

// Is there water at (x, z) of the kind that's open?
const openAt = (gen, x, z) => !!waterAt(gen, x, z);

// The rental that would stand at a bank, or null if the ground or the water
// won't have it. The bank is walked a few metres in or out along its yaw
// until it's the water's edge to the step; then the shack's ground, the
// dock's water and the open water ahead of it are all looked at.
function plan(gen, bank) {
  const dx = Math.sin(bank.yaw);
  const dz = Math.cos(bank.yaw);
  // the waterline, to the half metre
  let wx = bank.x;
  let wz = bank.z;
  for (let d = -6; d <= 6; d += 0.5) {
    const x = bank.x + dx * d;
    const z = bank.z + dz * d;
    gen.height(x, z);
    if (gen.water.edge < 0) {
      wx = x - dx * 0.5;
      wz = z - dz * 0.5;
      break;
    }
  }
  const s = { x: wx - dx * 0.5, z: wz - dz * 0.5, yaw: bank.yaw };
  const base = gen.height(s.x, s.z);
  if (gen.water.edge < 0) return null;
  const _p = { x: 0, z: 0 };
  // the shack's ground: dry, and level
  let lo = Infinity;
  let hi = -Infinity;
  for (const [u, v] of [[SHACK.x0, SHACK.z0], [SHACK.x1, SHACK.z0], [SHACK.x0, SHACK.z1], [SHACK.x1, SHACK.z1], [(SHACK.x0 + SHACK.x1) / 2, (SHACK.z0 + SHACK.z1) / 2]]) {
    toWorld(s, u, v, _p);
    const h = gen.height(_p.x, _p.z);
    if (gen.water.edge < DRY) return null;
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  if (hi - lo > FLAT_MOST) return null;
  // the dock's water: as long a dock as it takes to get deep enough to moor
  // in, all along the skis and out to its end
  let len = 0;
  let level = null;
  for (let l = DOCK.minLen; l <= DOCK.maxLen && !len; l += DOCK.step) {
    let ok = true;
    for (const [u, v] of [[0, l], ...slotsFor(l).map((k) => [k.x, k.z])]) {
      toWorld(s, u, v, _p);
      const h = gen.height(_p.x, _p.z);
      if (gen.water.edge >= 0 || !(gen.water.kind === 'sea' || gen.water.kind === 'lake') || gen.water.level - h < MOOR_DEEP) {
        ok = false;
        break;
      }
      level = gen.water.level;
    }
    if (ok) len = l;
  }
  if (!len) return null;
  // the open water ahead of the dock's end
  toWorld(s, 0, len, _p);
  let open = 0;
  for (let d = FETCH_STEP; d <= FETCH_MAX; d += FETCH_STEP) {
    if (!openAt(gen, _p.x + dx * d, _p.z + dz * d)) break;
    open = d;
  }
  if (open < FETCH_MIN) return null;
  return { x: s.x, z: s.z, yaw: s.yaw, base, level, open, len, flat: hi - lo, sea: bank.sea };
}

const _w = { x: 0, z: 0 };

// A rental, built from a bank.
function siteOf(p, square) {
  const site = { id: `jetski:${square.i}:${square.j}`, name: square.name, water: p.sea ? 'sea' : 'lake', seed: square.seed, x: p.x, z: p.z, yaw: p.yaw, base: p.base, level: p.level, open: p.open, len: p.len, plan: planFor(p.len), slots: slotsFor(p.len) };
  site.box = boxOf(site);
  const d = toWorld(site, 0, DOCK.from + 1, _w);
  site.door = { x: d.x, z: d.z, yaw: p.yaw };
  return site;
}

// The rental in square (i, j), or null: a generator, yielding now and then,
// and, while patient() says it may, until what's dear to know round it is
// known (keepOff.ready) rather than find it there and then. keepOff(x0, z0,
// x1, z1) says whether any of that box is somewhere it may not be.
export function* findIn(gen, square, keepOff = () => false, patient = () => false) {
  if (!square) return null;
  const banks = yield* banksIn(gen, square.i, square.j);
  if (!banks.length) return null;
  // the best first: the sea over a lake, the longest open water, the nearest to the square's middle
  const mid = { x: (square.i + 0.5) * CELL, z: (square.j + 0.5) * CELL };
  const found = [];
  let looked = 0;
  for (const b of banks) {
    if (++looked % 4 === 0) yield;
    const p = plan(gen, b);
    if (!p) continue;
    found.push({ ...p, score: (p.sea ? 60 : 0) + Math.min(p.open, FETCH_MAX) / 4 - p.flat * 8 - p.len / 2 - Math.hypot(p.x - mid.x, p.z - mid.z) / 80 });
  }
  found.sort((a, b) => b.score - a.score);
  // a rental stays inside its own square
  const inside = (site) => site.box[0] >= square.i * CELL && site.box[2] <= (square.i + 1) * CELL && site.box[1] >= square.j * CELL && site.box[3] <= (square.j + 1) * CELL;
  const sites = found.map((f) => siteOf(f, square)).filter(inside);
  if (!sites.length) return null;
  const r = CELL * 0.1 + CLEAR + 60;
  const first = sites[0];
  while (patient() && keepOff.ready && !keepOff.ready(first.x - r, first.z - r, first.x + r, first.z + r)) yield 'wait'; // (not gone round and round on: core/searches.ts)
  for (const s of sites) if (!keepOff(s.box[0] - CLEAR, s.box[1] - CLEAR, s.box[2] + CLEAR, s.box[3] + CLEAR)) return s;
  return null;
}

// The rentals in the world: squares are looked over the first time they're
// asked about, outright (cell), or a little at a time (peek, then pump).
//   keepOff    as findIn's
//   away(x0, z0, x1, z1)   somewhere none may be looked for: real places
export class Rentals {
  constructor(gen, { keepOff = () => false, away = () => false } = {}) {
    this.gen = gen;
    this.keepOff = keepOff;
    this.away = away;
    // looked for outright (cell) or a little at a time (peek, then pump): core/searches.ts
    this.search = new Searches({
      grow: (k) => {
        const [i, j] = k.split(':').map(Number);
        return findIn(this.gen, squareOf(this.gen.seed, i, j), this.keepOff, () => this.search.patient);
      },
    });
    this.cells = this.search.known; // "i:j" -> site or null
  }

  get queue() {
    return this.search.queue;
  }

  // The rental in square (i, j), or null; looked for now if it hasn't been.
  cell(i, j) {
    return this.search.get(`${i}:${j}`);
  }

  // ...or undefined if it hasn't been, and it's queued for pump().
  peek(i, j) {
    const k = `${i}:${j}`;
    const known = this.cells.get(k);
    if (known !== undefined) return known;
    if (!squareOf(this.gen.seed, i, j)) return this.search.set(k, null);
    return this.search.peek(k);
  }

  // Look over queued squares for up to `ms` milliseconds. -> how many are left.
  pump(ms) {
    return this.search.pump(ms);
  }

  // Ask for the squares within r of (x, z) to be looked over in the background.
  prefetch(x, z, r) {
    this._squares(x - r, z - r, x + r, z + r, (i, j) => this.peek(i, j));
  }

  // Rentals whose box overlaps a rectangle of the world. With wait = false,
  // only those already found.
  within(x0, z0, x1, z1, wait = true) {
    const out = [];
    this._squares(x0, z0, x1, z1, (i, j) => {
      const s = wait ? this.cell(i, j) : this.cells.get(`${i}:${j}`);
      if (s && s.box[0] <= x1 && s.box[2] >= x0 && s.box[1] <= z1 && s.box[3] >= z0) out.push(s);
    });
    return out;
  }

  // The rental with this id, or null.
  byId(id) {
    const m = /^jetski:(-?\d+):(-?\d+)$/.exec(String(id));
    const s = m && this.cell(Number(m[1]), Number(m[2]));
    return s && s.id === id ? s : null;
  }

  _squares(x0, z0, x1, z1, fn) {
    for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) fn(i, j);
  }
}
