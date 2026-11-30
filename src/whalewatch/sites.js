// Where the whale watching tours leave from: a wharf on the sea, or on a
// river that runs out to it, here and there along the real coast, grown from
// the seed.
//
// Read off the land, never written into it: nothing here changes what the
// seed grows, so no cabin moves when a wharf turns up on the shore below it.
// The world is cut into squares HARBOUR.cell on a side. Only some of them
// (HARBOUR.chance) are looked in at all: the tours are few, and far between.
// In one that is, the banks of whatever water is there are looked over, and
// at each, one after another in an order of the seed's, a landing is tried:
//
//   the pier      goes out from the bank to a head alongside her berth, the
//                 first place along the line out from it where she'd lie with
//                 water enough under her and room round her (dims.js says how
//                 much), and the ground at its landward end as high as its
//                 deck
//   the way out   from her berth by water to open sea: down a river, across
//                 a harbour (route.js); and the whale ground, as far out over
//                 deep water as it stays deep
//
// and the first that has both is the square's. A square that has several
// sorts of water (the sea, a river) is as likely to have a landing on the
// one as the other, where both could have one: the seed picks which is tried
// first. Some squares have none.
//
// What a landing keeps clear of is its own business (clearOf, below): the
// real places, the old places, the towns, the caves, the railway, the other
// grown places. Nothing about the land changes for it.
//
// No three.js in here: the tests read it.
//
// A landing (cell()):
//   id        'whale:3:-1': a place on the map, and its square
//   kind      'coast' or 'river': the water she lies on
//   name      what the tour is called: 'Orca Point Whale Tours'
//   boat      her name: 'Sea Wolf'
//   x, z      where the pier leaves the shore, and the map's pin
//   door      { x, z, yaw }: where `go here` sets you down, facing the pier
//   level     the height of the water she lies on; top, of the pier's planks
//   pier      { a, b, top }: the walkway from the shore (a) to the head (b)
//   head      { x, z, yaw }: the middle of the platform along her side, and
//             her heading
//   mooring   { x, z, yaw }: her middle at her berth, her bow's way
//   kiosk     { x, z, y, yaw }: the ticket kiosk, its +z toward the water
//   route     { pts: [[x, z], ...], clear: [...], river: m }: the way from
//             her berth out to the whales (a point every few m, the room each
//             has, and how much of it is by sheltered water: a river or a
//             harbour)
//   ground    { x, z, from }: where the whale ground ends (the way's end),
//             and how far along the way (m) deep water for whales begins
//   stops     [{ s, side, off }]: where the pods are, s m along the way, off
//             to one side of it
//   box       [x0, z0, x1, z1]: round the pier, the kiosk and her berth

import { mulberry32, hash2i } from '../noise.js';
import { Searches } from '../core/searches.ts';
import { NO_WATER } from '../world/water.js';
import { BOAT, HEAD, HEAD_OFF, NEEDS, PIER, KIOSK_BACK } from './dims.js';
import { wayTo, flood, draw } from './route.js';
import { keepClear, landOf, placesOf, boxesOf } from '../world/claims.ts';
import { railsNear, NEAR } from '../railway/lines.js';
import { caveMouths } from '../caves/sites.js';
import { airfieldsOver } from '../airports/airports.js';

export const HARBOUR = {
  cell: 5120, // m: one landing at most to a square this size
  chance: 0.55, // of the squares looked in, that is, "occasionally"
  inset: 160, // m: a landing is at least this far inside its square
  scan: 36, // m between the spots looked at for a bank
  near: [2.5, 60], // m from the water a spot may be, to be a bank to try
  tries: 8, // banks (or river starts) whose way out is looked for, of each sort of water, the most (a way out is dear; a bank with no berth is cheap)
  berths: 5, // berths along a river's way tried, the most
  banks: 400, // banks looked over, of each sort of water, the most
  apart: 120, // m between the banks tried
  pier: 150, // m: no pier is longer
  march: 2, // m between the places looked at going out from a bank
  river: { depth: 1.05, lake: 1.6, least: 250, most: 2600, spacing: 40, reach: 1200 }, // m of water a river or a lake must have for her; a berth is this far (m) up from where the way ends, the least and the most, and this far apart; and a start may be this much (m) further up than the berth that's looked for
  way: { coast: 1800, river: 3400 }, // m: the way out to open sea may be this long, the most
  open: 1.5, // m: the sea this deep is open sea, where the way out ends and the way on to the whales begins
  grid: { coast: 6, river: 2.5 }, // m: the grid a way out is looked for on
  sea: { least: 1200, most: 2800, cell: 20, whale: 10, ring: 300, ringDeep: 6, run: 6, stretch: 250 }, // the way on across the sea: m of it, the least and the most (the seed picks); the grid; the water the whales are in (m deep; and, round a point of it, ring m out and ringDeep m deep); a final run of water at least `run` m deep that is `stretch` m long, the least
  length: [1500, 6500], // m: a whole way out, the least and the most
  stops: [0.3, 0.65, 1], // how far along the whale ground (a share of its length) each pod is
  off: [45, 80], // m a pod lies from her way
  clear: 30, // m round it all kept clear of anything else grown from the seed
  slope: 2.8, // m: the ground at the kiosk may be this far above or below the pier's planks, the most
  bank: 0.9, // m: the ground where the pier leaves the shore may stand this far over the planks, the most
};
// The ground at the shore end of the pier is at least this far (m) under the planks.
const MEET = 0.3;
const TRACK = 30; // m: a way found through a river is kept in cells this big, to know which starts are on it
const SALT = 0x77a1e;
const WAIT = 'wait';
const HEIGHTS_A_STEP = 48; // heights asked of the land between yields (a millisecond or two)
// How far (m) a landing looked for in a square reaches the most: the pier,
// the kiosk and her berth, off the bank it's tried from.
export const REACH = HARBOUR.pier + HEAD_OFF + BOAT.length + 40 + KIOSK_BACK;

// What a tour is called, and what she is: picked by the seed and the square.
const NAME_A = ['Orca', 'Humpback', 'Gray Whale', 'Leviathan', 'Fluke', 'Spout', 'Blue Horizon', 'Tidewater', 'Seabird', 'Saltwater', 'Northern Lights', 'Driftwood', 'Kelp', 'Harbor Seal', 'Eagle', 'Cormorant', 'Pacific', 'Misty Bay'];
const NAME_B = ['Whale Watching', 'Whale Tours', 'Wildlife Cruises', 'Whale & Wildlife Tours', 'Marine Adventures', 'Sea Safaris', 'Whale Quest', 'Whale Watch'];
const BOATS = ['Sea Wolf', 'Orca Explorer', 'Misty Dawn', 'Pacific Spirit', 'Wanderer', 'Kittiwake', 'Salish Star', 'North Star', 'Gray Ghost', 'Fluke Hunter', 'Humpback Hunter', 'Tern', 'Sea Otter', 'Fair Winds', 'Breaching Belle', 'Osprey'];
const wrap = (k, n) => ((k % n) + n) % n;
export function namesOf(seed, i, j) {
  const r = mulberry32(hash2i(i, j, seed ^ (SALT * 3)));
  return { name: `${NAME_A[Math.floor(r() * NAME_A.length)]} ${NAME_B[Math.floor(r() * NAME_B.length)]}`, boat: BOATS[wrap(Math.floor(r() * BOATS.length), BOATS.length)] };
}

// How much room there is for her at (x, z) (m of water either side of her
// middle line), and 0 if she can't go: the sea, wherever it's `deep` m deep;
// a river or a lake, as far from the banks as it's wide, if it's deep enough
// too. The water there is what the land says it is (gen.height leaves it in
// gen.water: what chunks.waterAt tells the game).
export function roomOf(gen, deep = NEEDS.deep) {
  const w = gen.water;
  const level = gen.sea ? gen.sea.level : -Infinity;
  const D = HARBOUR.river;
  return (x, z) => {
    const h = gen.height(x, z);
    if (w.level <= NO_WATER * 0.5) return 0;
    const depth = w.level - h;
    if (depth <= 0.2) return 0;
    if (w.kind === 'sea' || Math.abs(w.level - level) < 0.05) return depth >= deep ? NEEDS.clear + (depth - deep) * 8 : 0;
    if (depth < (w.kind === 'lake' ? D.lake : D.depth)) return 0;
    return Math.max(0, -w.edge);
  };
}

// How deep the sea is at (x, z) (m), 0 on the land.
export function depthOf(gen) {
  const level = gen.sea ? gen.sea.level : 0;
  return (x, z) => Math.max(0, level - gen.height(x, z));
}

// Whether (x, z) is open sea: the sea's own water, HARBOUR.open m deep, and
// not a river's, whose bed near its mouth is as low.
export function openOf(gen) {
  const level = gen.sea ? gen.sea.level : 0;
  const w = gen.water;
  return (x, z) => level - gen.height(x, z) >= HARBOUR.open && w.kind === 'sea';
}

export class Harbours {
  // gen: the WorldGen; keepOff(x0, z0, x1, z1): is any of that somewhere no
  // landing may be? (clearOf, below; with .ready and .settle where there are
  // such)
  /** @param {any} gen @param {{ keepOff?: ((x0: number, z0: number, x1: number, z1: number) => boolean) & { ready?: Function, settle?: Function } }} [opts] */
  constructor(gen, { keepOff = () => false } = {}) {
    this.gen = gen;
    this.keepOff = keepOff;
    this.searches = new Searches({
      grow: (key) => {
        const [i, j] = key.split(':').map(Number);
        return harbourSearch(gen, i, j, this.keepOff, () => this.searches.patient);
      },
    });
  }

  // The landing in square (i, j), or null: worked out now, however long
  // that takes.
  cell(i, j) {
    return this.searches.get(`${i}:${j}`);
  }

  // ...or undefined if it hasn't been worked out yet, and it's put in line
  // to be, a little a frame (pump).
  known(i, j) {
    return this.searches.peek(`${i}:${j}`);
  }

  // Already worked out, and asked of no one.
  seen(i, j) {
    return this.searches.known.get(`${i}:${j}`);
  }

  static square(x, z) {
    return [Math.floor(x / HARBOUR.cell), Math.floor(z / HARBOUR.cell)];
  }

  byId(id) {
    const m = /^whale:(-?\d+):(-?\d+)$/.exec(String(id));
    return m ? this.known(Number(m[1]), Number(m[2])) : undefined;
  }

  // Landings worked out already whose pins are in a rectangle of the world.
  within(x0, z0, x1, z1) {
    const C = HARBOUR.cell;
    const out = [];
    for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) {
      for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) {
        const s = this.seen(i, j);
        if (s && s.x >= x0 && s.x <= x1 && s.z >= z0 && s.z <= z1) out.push(s);
      }
    }
    return out;
  }
}

// ── One square ──────────────────────────────────────────────────────────────
// -> a landing, or null. A generator: it yields every few dozen heights asked
// of the land, and 'wait' while it needs something someone else is still
// finding (keepOff.ready), if patient(). (For the tests: `first`, which sort of
// water is tried first, 'river' or 'sea', instead of the seed's choice; and
// `trace(what)`, told what each try came to.)
export function* harbourSearch(gen, i, j, keepOff, patient = () => false, { first = null, trace = null } = {}) {
  const sea = gen.sea;
  if (!sea) return null;
  const C = HARBOUR.cell;
  const x0 = i * C;
  const z0 = j * C;
  const seed = gen.seed;
  // "occasionally": decided first, from the seed alone
  if (mulberry32(hash2i(i, j, seed ^ SALT))() >= HARBOUR.chance) return null;
  const rnd = mulberry32(hash2i(i, j, seed ^ (SALT * 5)));
  const w = gen.water;
  const room = roomOf(gen);
  const shoal = roomOf(gen, NEEDS.shoal);
  const inRiver = roomOf(gen, HARBOUR.river.depth); // (a river's lower reach is at sea level: shallow sea, as far as the water goes)
  const depth = depthOf(gen);
  const open = openOf(gen);
  let asked = 0;
  const look = (x, z) => {
    asked++;
    return gen.height(x, z);
  };

  // 1. what's there: dry spots a little way from the sea (banks to try a pier
  // from), and river and lake water she has room in (to find a way out from)
  const banks = [];
  const waters = [];
  const lo = HARBOUR.inset;
  const hi = C - HARBOUR.inset;
  for (let z = z0 + lo; z <= z0 + hi; z += HARBOUR.scan) {
    for (let x = x0 + lo; x <= x0 + hi; x += HARBOUR.scan) {
      const h = look(x, z);
      if (asked % HEIGHTS_A_STEP === 0) yield;
      const wet = w.level > NO_WATER * 0.5 && w.level - h > 0;
      if (wet) {
        if ((w.kind === 'river' || w.kind === 'lake') && shoal(x, z) >= NEEDS.clear) waters.push({ x, z, h });
      } else if (w.kind === 'sea' && w.edge >= HARBOUR.near[0] && w.edge <= HARBOUR.near[1]) banks.push({ x, z, h });
    }
  }
  // which sort is tried first: the seed's
  const order = (first ? first === 'river' : rnd() < 0.5) ? ['river', 'sea'] : ['sea', 'river'];
  const names = namesOf(seed, i, j);
  const clearBox = (box) => [box[0] - HARBOUR.clear, box[1] - HARBOUR.clear, box[2] + HARBOUR.clear, box[3] + HARBOUR.clear];
  // what it may not stand on, asked of the box round it (a square at a time
  // first where what must be found is found a little at a time)
  const kept = function* (box) {
    const [a, b, c, d] = clearBox(box);
    if (patient()) {
      if (keepOff.settle) yield* keepOff.settle(a, b, c, d);
      while (keepOff.ready && !keepOff.ready(a, b, c, d)) yield WAIT;
    }
    return keepOff(a, b, c, d);
  };

  for (const sort of order) {
    // 2a. the sea: the banks in an order of the seed's, a pier from each, and
    // the way out from its berth
    if (sort === 'sea') {
      for (let k = banks.length - 1; k > 0; k--) {
        const m = Math.floor(rnd() * (k + 1));
        [banks[k], banks[m]] = [banks[m], banks[k]];
      }
      const tried = [];
      let routed = 0;
      for (const b of banks.slice(0, HARBOUR.banks)) {
        if (routed >= HARBOUR.tries) break;
        if (tried.some((t) => Math.hypot(t.x - b.x, t.z - b.z) < HARBOUR.apart)) continue;
        tried.push(b);
        const fit = fitPier(gen, room, b);
        yield;
        if (!fit) continue;
        if (trace) trace(`sea bank ${Math.round(b.x)},${Math.round(b.z)} fits: ${fit.kind}, berth ${Math.round(fit.mooring.x)},${Math.round(fit.mooring.z)}`);
        if (yield* kept(fit.box)) continue;
        routed++;
        const way = yield* routeFrom(shoal, open, depth, fit, rnd, null);
        if (trace) trace(`  way: ${way ? (way.closed ? 'closed water' : `${Math.round(way.length)} m`) : 'none'}`);
        if (way && !way.closed) return siteOf(i, j, names, fit, way);
      }
      continue;
    }
    // 2b. a river or a lake: a way down to the sea from its water, then (all
    // of that river's water within reach of its mouth being gone over) berths
    // all along it, either bank, the sea's end of it first
    waters.sort((a, b) => a.h - b.h);
    const closed = []; // water with no way out: boxes of ponds and lakes already gone over
    const tracks = new Set(); // the water gone over, in cells of TRACK m: starts in it need not be tried
    const cellOf = (x, z) => `${Math.round(x / TRACK)}:${Math.round(z / TRACK)}`;
    const riverRoom = (x, z) => {
      const r = shoal(x, z);
      return r > 0 && !open(x, z) ? r : 0;
    };
    let routed = 0;
    for (const c of waters) {
      if (routed >= HARBOUR.tries) break;
      if (closed.some((q) => c.x > q[0] && c.x < q[2] && c.z > q[1] && c.z < q[3]) || tracks.has(cellOf(c.x, c.z))) continue;
      routed++;
      const out = yield* wayTo(shoal, c, { clear: NEEDS.clear, goal: open, most: HARBOUR.way.river + HARBOUR.river.reach, cell: HARBOUR.grid.river });
      if (trace) trace(`water ${Math.round(c.x)},${Math.round(c.z)}: ${out ? (out.closed ? 'closed' : `${out.cells.length} cells`) : 'none'}`);
      if (!out) continue;
      if (out.closed) {
        closed.push(out.closed.map((v, k) => v + (k < 2 ? -HARBOUR.apart : HARBOUR.apart)));
        routed--;
        continue;
      }
      // the river's end: the last of the way before the open sea, and the rest
      const m = Math.max(0, out.cells.length - 2);
      const mouth = out.cells[m];
      const tail = out.cells.slice(m + 1);
      const tailLength = lengthOf(out.cells.slice(m));
      const up = yield* flood(riverRoom, { x: mouth[0], z: mouth[1] }, { clear: NEEDS.clear, most: HARBOUR.way.river - tailLength, cell: HARBOUR.grid.river });
      for (const q of up.cells) tracks.add(cellOf(q.x, q.z));
      const reasons = {};
      const berths = yield* berthsIn(gen, inRiver, up, tail, rnd, (r) => (reasons[r] = (reasons[r] || 0) + 1));
      if (trace) trace(`  river water ${up.cells.length} cells, ${berths.length} berths; not: ${JSON.stringify(reasons)}`);
      for (const fit of berths) {
        if (yield* kept(fit.box)) continue;
        const way = yield* routeFrom(shoal, open, depth, fit, rnd, { cells: fit.cells, exit: out.exit });
        if (trace) trace(`  berth ${Math.round(fit.mooring.x)},${Math.round(fit.mooring.z)}: ${way ? (way.closed ? 'closed' : `${Math.round(way.length)} m`) : 'none'}`);
        if (way && !way.closed) return siteOf(i, j, names, fit, way);
      }
    }
  }
  return null;
}

// Berths for her in a river's water (up: what flood() found, cheapest first,
// the sea's end of it first): each a fit (as fitPier gives) with her middle in
// the channel and her heading along it, the pier out to whichever bank is
// nearer her port side, tried left then right. A berth is at least
// HARBOUR.river.least m up the river, no two in one HARBOUR.river.spacing m
// square, and not many (HARBOUR.berths): they're alike. Each has `cells`: her
// way from it to the sea, then, to the end of the way out (tail). A generator.
function* berthsIn(gen, room, up, tail, rnd, why = null) {
  const out = [];
  const R = HARBOUR.river;
  const taken = new Set();
  let looked = 0;
  // (the seed says how far up the river is to be: the berths nearest that)
  const far = up.cells.length ? up.cells[up.cells.length - 1].cost : 0;
  const prefer = R.least + rnd() * Math.max(0, Math.min(far, R.most) - R.least);
  for (const q of up.cells) {
    if (out.length >= HARBOUR.berths * 6) break;
    if (q.cost < R.least) continue;
    const key = `${Math.round(q.x / R.spacing)}:${Math.round(q.z / R.spacing)}`;
    if (taken.has(key)) continue;
    taken.add(key);
    if (++looked % 4 === 0) yield;
    // (her way from here to the mouth, and its heading a few cells ahead)
    const toMouth = up.back(q.k).reverse();
    const ahead = toMouth[Math.min(toMouth.length - 1, 4)];
    const l = Math.hypot(ahead[0] - q.x, ahead[1] - q.z);
    if (l < 1) continue;
    const tx = (ahead[0] - q.x) / l;
    const tz = (ahead[1] - q.z) / l;
    const sides = rnd() < 0.5 ? [1, -1] : [-1, 1];
    for (const side of sides) {
      const fit = fitBeside(gen, room, [q.x, q.z], tx, tz, side, why);
      if (!fit) continue;
      fit.cells = toMouth.concat(tail);
      fit.upriver = q.cost;
      out.push(fit);
      break;
    }
  }
  out.sort((a, b) => Math.abs(a.upriver - prefer) - Math.abs(b.upriver - prefer));
  return out.slice(0, HARBOUR.berths);
}

// The pier from a bank (b: a dry spot a little way from water): which way is
// water, how far out her berth is, where the pier meets the shore and the
// kiosk stands. Or null where there's nowhere. Not a generator: a few dozen
// looks at the land.
export function fitPier(gen, room, b, why = null) {
  const w = gen.water;
  const no = (reason) => {
    if (why) why(reason);
    return null;
  };
  const edgeAt = (x, z) => {
    gen.height(x, z);
    return w.edge;
  };
  // the way to water: down the slope of the distance to it
  const s = 6;
  let dx = -(edgeAt(b.x + s, b.z) - edgeAt(b.x - s, b.z));
  let dz = -(edgeAt(b.x, b.z + s) - edgeAt(b.x, b.z - s));
  const l = Math.hypot(dx, dz);
  if (l < 1e-3) return no('no way to the water');
  dx /= l;
  dz /= l;
  // her heading, with her port side (+x of her) toward the land, along the shore
  const yaw = Math.atan2(dz, -dx);
  const hx = Math.sin(yaw);
  const hz = Math.cos(yaw);
  // going out from the bank: the first place her berth is, with the pier head
  // between her and the shore
  let reached = false;
  let fit = null;
  for (let t = 0; t <= HARBOUR.pier + HEAD_OFF; t += HARBOUR.march) {
    const px = b.x + dx * t;
    const pz = b.z + dz * t;
    // (the head is the one that must be over water; the room is about her)
    const mx = px + dx * HEAD_OFF;
    const mz = pz + dz * HEAD_OFF;
    if (!reached) {
      const h = gen.height(px, pz);
      if (w.level > NO_WATER * 0.5 && w.level - h > 0.25) reached = true;
      else continue;
    }
    let ok = true;
    for (const u of [-BOAT.length / 2, -BOAT.length / 4, 0, BOAT.length / 4, BOAT.length / 2]) {
      if (room(mx + hx * u, mz + hz * u) < NEEDS.clear) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    gen.height(mx, mz);
    const level = w.level;
    const kind = w.kind === 'sea' ? 'sea' : w.kind === 'lake' ? 'lake' : 'river';
    fit = { t, mx, mz, hx: px, hz: pz, level, kind };
    break;
  }
  if (!fit) return no('no berth');
  return pierFrom(gen, { d: { x: dx, z: dz }, yaw, kind: fit.kind, level: fit.level, mooring: { x: fit.mx, z: fit.mz }, head: { x: fit.hx, z: fit.hz }, reach: fit.t + 2 }, no);
}

// A pier for her berth at the water's edge, along the line from the head,
// and the kiosk: from the head platform's centre, back toward the land (-d: d
// is the way to the water) to where the ground is as high as the planks
// (less a little), then the kiosk a little way inland of that. Or null where
// the ground won't have them (a cliff, a bank much higher or lower than the
// planks, a pier too long). `reach` m is the farthest back it looks.
// -> the fit: what harbourSearch and siteOf are handed.
function pierFrom(gen, { d, yaw, kind, level, mooring, head, reach }, no = () => null) {
  const w = gen.water;
  const { x: dx, z: dz } = d;
  const hx = Math.sin(yaw);
  const hz = Math.cos(yaw);
  const top = level + BOAT.deck;
  // where the pier meets the shore: back from the head
  const bx = head.x - dx * (HEAD.wid / 2);
  const bz = head.z - dz * (HEAD.wid / 2);
  let a = null;
  for (let u = 0; u <= reach; u += 1) {
    const ax = bx - dx * u;
    const az = bz - dz * u;
    if (gen.height(ax, az) >= top - MEET) {
      a = { x: ax, z: az, y: gen.height(ax, az) };
      break;
    }
  }
  if (!a) return no('the ground never meets the planks');
  if (a.y > top + HARBOUR.bank) return no('the bank is too high');
  const pierLen = Math.hypot(bx - a.x, bz - a.z);
  if (pierLen > HARBOUR.pier) return no('pier too long');
  // the kiosk, a little way inland of that, on dry ground not far from the
  // planks' height
  const kx = a.x - dx * KIOSK_BACK;
  const kz = a.z - dz * KIOSK_BACK;
  const ky = gen.height(kx, kz);
  if (w.level > NO_WATER * 0.5 && w.level - ky > -0.5) return no('kiosk too low');
  if (Math.abs(ky - top) > HARBOUR.slope) return no('kiosk too far from the planks in height');
  // round it all
  const pts = [
    [a.x, a.z],
    [kx - dz * 4, kz + dx * 4],
    [kx + dz * 4, kz - dx * 4],
    [head.x + hx * (HEAD.len / 2), head.z + hz * (HEAD.len / 2)],
    [head.x - hx * (HEAD.len / 2), head.z - hz * (HEAD.len / 2)],
    [mooring.x + (hx * BOAT.length) / 2 + (dx * BOAT.beam) / 2, mooring.z + (hz * BOAT.length) / 2 + (dz * BOAT.beam) / 2],
    [mooring.x - (hx * BOAT.length) / 2 + (dx * BOAT.beam) / 2, mooring.z - (hz * BOAT.length) / 2 + (dz * BOAT.beam) / 2],
  ];
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of pts) {
    x0 = Math.min(x0, x);
    z0 = Math.min(z0, z);
    x1 = Math.max(x1, x);
    z1 = Math.max(z1, z);
  }
  return {
    d: { x: dx, z: dz },
    yaw,
    kind: kind === 'sea' ? 'coast' : 'river',
    level,
    top,
    a,
    b: { x: bx, z: bz },
    head: { x: head.x, z: head.z, yaw },
    mooring: { x: mooring.x, z: mooring.z, yaw },
    kiosk: { x: kx, z: kz, y: ky, yaw: Math.atan2(dx, dz) },
    box: [x0 - 6, z0 - 6, x1 + 6, z1 + 6],
  };
}

// Her berth in a river: her middle at c (on the way through it, so there's
// room for her there), her heading along the way (tx, tz: a unit vector) if
// the bank to use is on its left (side 1), the other way round if on its
// right (-1), so that her port side is toward the bank. The pier head is
// alongside that side, and the pier from it to the bank. Or null.
export function fitBeside(gen, room, c, tx, tz, side, why = null) {
  const w = gen.water;
  const no = (reason) => {
    if (why) why(reason);
    return null;
  };
  // toward the bank (n), and the way to the water from it (d): the left of
  // the way (tz, -tx), or the right
  const nx = side > 0 ? tz : -tz;
  const nz = side > 0 ? -tx : tx;
  const yaw = side > 0 ? Math.atan2(tx, tz) : Math.atan2(-tx, -tz);
  gen.height(c[0], c[1]);
  if (w.level <= NO_WATER * 0.5) return no('no water');
  const level = w.level;
  if (room(c[0], c[1]) < NEEDS.clear) return no('no room');
  const head = { x: c[0] + nx * HEAD_OFF, z: c[1] + nz * HEAD_OFF };
  return pierFrom(gen, { d: { x: -nx, z: -nz }, yaw, kind: 'river', level, mooring: { x: c[0], z: c[1] }, head, reach: HARBOUR.pier + HEAD_OFF }, no);
}

// Her way from the berth, and the whale ground at the end of it: or null
// (no way out by water, a way too short or too long, no deep water to go on
// to), or { closed } if the water she's on is all gone over and has no way
// out. A generator.
function* routeFrom(room, open, depth, fit, rnd, known) {
  const most = fit.kind === 'river' ? HARBOUR.way.river : HARBOUR.way.coast;
  // 1. out to the open sea (found already, for a berth along a river's way)
  const out = known || (yield* wayTo(room, fit.mooring, { clear: NEEDS.clear, goal: open, most, cell: HARBOUR.grid[fit.kind] }));
  if (!out || out.closed) return out;
  // 2. on across it, as far as the seed says, to deep water with room round it
  const S = HARBOUR.sea;
  const target = S.least + rnd() * (S.most - S.least);
  const ring = [];
  for (let k = 0; k < 8; k++) ring.push([Math.sin((k * Math.PI) / 4) * S.ring, Math.cos((k * Math.PI) / 4) * S.ring]);
  const whales = (x, z) => depth(x, z) >= S.whale && ring.every(([u, v]) => depth(x + u, z + v) >= S.ringDeep);
  const end = { x: out.exit[0], z: out.exit[1] };
  const on = yield* wayTo(room, end, { clear: NEEDS.clear, goal: (x, z, cost) => cost >= target && whales(x, z), most: target * 2, cap: 80000, cell: S.cell });
  if (!on || on.closed) return null;
  // drawn as one way
  const line = yield* draw(out.cells.concat(on.cells.slice(1)), room, NEEDS.clear);
  const pts = line.pts;
  const length = lengthOf(pts);
  if (length < HARBOUR.length[0] || length > HARBOUR.length[1]) return null;
  // the whale ground: the last run of the way that is deep water (and the
  // pods lie along it)
  let from = pts.length - 1;
  while (from > 0 && depth(pts[from - 1][0], pts[from - 1][1]) >= S.run) from--;
  const deep = from * 3;
  if (length - deep < S.stretch) return null;
  // the sheltered part: as far as the way out went (a river, a harbour)
  const shelter = lengthOf(out.cells);
  const stretch = length - deep;
  const stops = HARBOUR.stops.map((f) => {
    const s = length - (1 - f) * stretch;
    const side = rnd() < 0.5 ? 'left' : 'right';
    return { s: Math.round(s * 10) / 10, side, off: Math.round(HARBOUR.off[0] + rnd() * (HARBOUR.off[1] - HARBOUR.off[0])) };
  });
  const last = pts[pts.length - 1];
  return { pts, clear: line.clear, length, shelter, ground: { x: last[0], z: last[1], from: deep }, stops };
}

const lengthOf = (pts) => {
  let m = 0;
  for (let k = 1; k < pts.length; k++) m += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
  return m;
};

function siteOf(i, j, names, fit, way) {
  const { x, z } = fit.a;
  const round = (v) => Math.round(v * 100) / 100;
  return {
    id: `whale:${i}:${j}`,
    i,
    j,
    kind: fit.kind,
    name: names.name,
    boat: names.boat,
    x,
    z,
    level: fit.level,
    top: fit.top,
    door: { x: x + fit.d.x * 1.5, z: z + fit.d.z * 1.5, yaw: Math.atan2(fit.d.x, fit.d.z) },
    pier: { a: { x: round(fit.a.x), z: round(fit.a.z) }, b: { x: round(fit.b.x), z: round(fit.b.z) }, top: fit.top },
    head: fit.head,
    mooring: fit.mooring,
    kiosk: fit.kiosk,
    route: { pts: way.pts, clear: way.clear, river: way.shelter, length: way.length },
    ground: way.ground,
    stops: way.stops,
    box: fit.box,
  };
}

// What a landing keeps clear of, all of it there first: the land of a real
// place, the old places, the towns, the mouths of caves, the railway, other
// places' boxes (boxes() -> [[x0, z0, x1, z1]]) and the airfields (as the
// cruise's piers do). -> keepOff for harbourSearch, with .ready for a search
// that may wait.
/** @param {{ landforms: any, sites: any, towns: any, caves: any, lines: any, boxes?: () => number[][], airfields?: any }} what */
export function clearOf({ landforms, sites, towns, caves, lines, boxes = () => [], airfields = null }) {
  const claims = [landOf(landforms), boxesOf(() => boxes()), placesOf(sites), placesOf(towns), caveMouths(caves, 30), railsNear(lines, NEAR.longer)];
  if (airfields) claims.push(airfieldsOver(airfields));
  return keepClear(claims);
}
