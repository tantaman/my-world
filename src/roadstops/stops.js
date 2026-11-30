// Where the gas stations and motels are: out on the paved country roads
// between the towns (roads/), well away from either town, each on a lot of
// its own that fronts the road, so you pull off the road onto it.
//
// Which roads have which is from the seed and the road alone (stopsOf,
// cheap): a paved road long enough to have a stretch out in the country may
// have a gas station, and may have a motel. Where each stands is looked for
// the first time it's wanted, outright (forRoad) or a little at a time
// (peek, then pump: core/searches.ts), like the dealerships (cars/dealers.js):
// along the road's middle stretch, either side, the flattest dry ground the
// lot will stand on, a little nearer the middle of the road winning over a
// little flatter, clear of everything else (keepOff), of every other road by
// a good margin, and the motel clear of the gas station.
//
// keepOff is what the stops keep clear of (index.js says what): everything
// the roads keep clear of, the towns, the railway, the dealerships, the gate
// to Hell, and the ground round where people first arrive, where the gate to
// Dry Wells and the interstate's on-ramp are found a moment after the world
// opens.
//
// Nothing about the land changes for them. A lot is one slab of tarmac set
// on the ground as it is, its top a little over the highest corner and its
// sides sloping down to the ground; what stands on it stands on that.
//
// No three.js in here: the tests read it.
//
// A stop:
//   id        'stop:<road id>:gas' or ':motel': a place on the map
//   kind      'gas' or 'motel'
//   name      'Bluebird Gas', 'Starlite Motel'; words: what its sign says big
//             ('BLUEBIRD'), and price: a gallon of regular, at a gas station
//   road, s   the road it fronts, and how far along it
//   fromName, toName  the towns at the ends of its road
//   x, z, yaw the middle of the lot; its frame's +z points at the road
//   top       the height of the lot's top; low, the lowest ground under its skirt
//   plan      [LOT]: the lot's top in its own frame (world/frame.js)
//   box       [x0, z0, x1, z1] in the world, round the lot and its skirt
//   door      where `go here` sets you down: in front of the restroom's door,
//             facing it ({ x, z, yaw })

import { mulberry32 } from '../noise.js';
import { toWorld } from '../world/frame.js';
import { SURNAMES } from '../core/names.js';
import { pointAt, nearest, WIDE } from '../roads/roads.js';
import { Searches } from '../core/searches.ts';
import { keepClear, landOf, placesOf, boxesOf } from '../world/claims.ts';
import { railsNear, NEAR } from '../railway/lines.js';
import { thereFirst } from '../roads/clear.js';
import { lotsOver } from '../cars/dealers.js';
import { REACH as RAMP_REACH } from '../interstate/site.js';
import { REACH as DRY_WELLS_REACH } from '../skirmish/site.js';
import { LOTS, SKIRT, SLAB_UP, doorOf } from './plan.js';

// That a road has each: a paved road, between towns people live in, and a
// gravel one, out to a ghost town or an abandoned village (where a stop is
// as lonely as it gets, and still open).
export const CHANCE = { paved: { gas: 0.8, motel: 0.6 }, gravel: { gas: 0.55, motel: 0.4 } };
const MIN_LENGTH = 980; // m: a road shorter than this has no stretch out in the country
export const FROM_GATE = 360; // m along the road from either town's gate, at the least
const GAP = 1.2; // m between the edge of the road and the front of a lot
const STEP = 10; // m between the spots looked at along a road
const FLAT_MOST = 2.4; // m the ground may rise across a lot and its sides
const DRY = 7; // m from a lot's edge to water, at the least
const OFF_MIDDLE = 0.003; // m of rise a metre further from the road's middle is worth
// The lot's top against the road's, where you turn in: no more than this far
// over or under it (m), so that a car can drive up or down onto it across
// the shoulder, and each metre of it counts against a spot as much as this
// many metres of rise across the lot.
const LEVEL_MOST = 1.1;
const LEVEL_COST = 1.5;
const ROAD_KEEP = WIDE + 0.5; // m from the middle of its own road to the lot, at the least
// m between a lot and any other road: more than a lot's depth, so that two
// stops on two roads that come near each other can never stand on each other
export const OTHER_ROAD = 48;
const APART = 30; // m between the gas station and the motel on the same road
const SALT = 0x6a5f0;
// What a yield says: waiting for something else to be found.
const WAIT = 'wait';

const GAS_NAMES = ['Bluebird Gas', 'Big Bear Fuel', 'Hi-Way Gas & Go', 'Red Fox Fuel', 'Lucky Seven Gas', 'Twin Pines Gas', 'Last Chance Gas', 'Pine Ridge Fuel', 'Timber Gas', 'Silver Spur Fuel', 'Crossroads Gas', 'Sunset Gas', '{s}’s Gas & Go', '{s} Fuel Stop', '{s} Gas'];
const MOTEL_NAMES = ['Starlite Motel', 'Moonlite Motor Inn', 'Sleepy Bear Motel', 'Wagon Wheel Motel', 'Twilight Motel', 'Pine Rest Motel', 'Bel Air Motel', 'Evergreen Motel', 'Hideaway Motel', 'Rest-A-While Motel', 'Driftwood Motel', 'Lamplighter Motor Inn', 'Thunderbird Motel', '{s}’s Motel', '{t} Motor Lodge'];

// How far (m) a lot keeps from what's kept clear of by how near it is.
const KEEP = { rails: 10, hell: 50 };
// m round where people first arrive that no stop is in: the gate to Dry
// Wells and the interstate's on-ramp are found in rings round it a moment
// after the world opens, each clear of what was there first, and a stop
// grown later mustn't stand where one of them will be.
export const START_CLEAR = Math.max(RAMP_REACH, DRY_WELLS_REACH) + 30;

// What a lot keeps clear of: everything that was there first, each as its
// owner says it's kept clear of (world/claims.ts). (Other roads, and its
// own road but for its front, are the search's own to look at: Stops.)
//   landforms   real places' land (world/landforms.js)
//   there       what the roads keep clear of (roads/clear.js firstThere's)
//   towns, lines, dealers   the Towns, the railway's Lines, the dealerships
//   hell        the gate under the hill ({ x, z }), where there is one
//   start       where people first arrive ({ x, z })
export function clearOf({ landforms = null, there = null, towns = null, lines = null, dealers = null, hell = null, start = null } = {}) {
  return keepClear(
    [
      landforms && landOf(landforms),
      there && thereFirst(there),
      towns && placesOf(towns),
      lines && railsNear(lines, (x0, z0, x1, z1) => NEAR.corner(x0, z0, x1, z1) + KEEP.rails),
      dealers && lotsOver(dealers),
      hell && boxesOf(() => [[hell.x - KEEP.hell, hell.z - KEEP.hell, hell.x + KEEP.hell, hell.z + KEEP.hell]]),
      start && boxesOf(() => [[start.x - START_CLEAR, start.z - START_CLEAR, start.x + START_CLEAR, start.z + START_CLEAR]]),
    ].filter(Boolean),
  );
}

// A string's hash, for a road's id.
function hashOf(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Which stops a road has, from the seed and the road: ['gas'], ['motel'],
// both or neither. Only a road long enough to have a stretch out in the
// country.
export function stopsOf(road, seed) {
  const chance = road && CHANCE[road.surface];
  if (!chance || road.length < MIN_LENGTH) return [];
  const rng = mulberry32((hashOf(road.id) ^ seed ^ SALT) >>> 0);
  const out = [];
  if (rng() < chance.gas) out.push('gas');
  if (rng() < chance.motel) out.push('motel');
  return out;
}

// Its name, what its sign says, and (at a gas station) the price of a gallon.
export function namesOf(road, kind, seed) {
  const rng = mulberry32((hashOf(road.id) ^ seed ^ (SALT * 3) ^ (kind === 'gas' ? 1 : 2)) >>> 0);
  rng();
  const family = SURNAMES[Math.floor(rng() * SURNAMES.length)];
  const town = rng() < 0.5 ? road.fromName : road.toName;
  const list = kind === 'gas' ? GAS_NAMES : MOTEL_NAMES;
  const name = list[Math.floor(rng() * list.length)].replace('{s}', family).replace('{t}', town);
  const words = name.replace(/ (Gas & Go|Gas|Fuel Stop|Fuel|Motel|Motor Inn|Motor Lodge)$/, '').toUpperCase();
  // a gallon of regular: $3.19 to $3.89, and nine tenths of a cent
  const price = kind === 'gas' ? (319 + Math.floor(rng() * 71)) / 100 : null;
  return { name, words, price };
}

// roads: the Roads (roads/roads.js); stands(road): whether a road is there
// (roads/index.js); keepOff(x0, z0, x1, z1): whether that rectangle is
// somewhere a lot may not be (world/claims.ts), with keepOff.ready(box):
// whether all of that is known there yet (asking for what isn't).
export class Stops {
  constructor(gen, { roads, stands = () => true, keepOff = () => false }) {
    this.gen = gen;
    this.roads = roads;
    this.stands = stands;
    this.keepOff = keepOff;
    this.listeners = [];
    // road id -> [stops] (none: []), looked for outright or a little at a time
    this.search = new Searches({
      grow: (_id, road) => this._grow(road),
      found: (_id, list) => {
        for (const s of list) for (const fn of this.listeners) fn(s);
      },
    });
    this.known = this.search.known;
  }

  // A search may wait for the roads and what it keeps clear of (not when a
  // stop is wanted outright).
  get patient() {
    return this.search.patient;
  }

  // fn(stop) whenever a stop has been found.
  onSite(fn) {
    this.listeners.push(fn);
  }

  // A road's stops, looked for now if they haven't been.
  forRoad(road) {
    if (!stopsOf(road, this.gen.seed).length) return this.search.known.get(road.id) ?? this.search.set(road.id, []);
    return this.search.get(road.id, road);
  }

  // ...or undefined if they haven't been, and then (if ask) they're queued for pump().
  peek(road, ask = true) {
    const known = this.search.known.get(road.id);
    if (known !== undefined) return known;
    if (!stopsOf(road, this.gen.seed).length) return this.search.set(road.id, []);
    return this.search.peek(road.id, road, ask);
  }

  // Look for those queued for up to `ms` milliseconds. -> how many are left.
  pump(ms) {
    return this.search.pump(ms);
  }

  // Ask for the stops of the roads known within r of (x, z), nearest first.
  prefetch(x, z, r) {
    const list = this.roads.within(x - r, z - r, x + r, z + r, false).filter(this.stands);
    const mid = (road) => {
      const i = road.n >> 1;
      return Math.hypot(road.x[i] - x, road.z[i] - z);
    };
    for (const road of list.sort((a, b) => mid(a) - mid(b))) this.peek(road);
  }

  // Stops whose box overlaps a rectangle of the world. With wait = false,
  // only those already found (and the roads already surveyed); the rest are
  // asked for.
  within(x0, z0, x1, z1, wait = true) {
    const out = [];
    const m = REACH;
    for (const road of this.roads.within(x0 - m, z0 - m, x1 + m, z1 + m, wait)) {
      if (!this.stands(road)) continue;
      const list = wait ? this.forRoad(road) : this.peek(road);
      if (!list) continue;
      for (const s of list) if (s.box[0] <= x1 && s.box[2] >= x0 && s.box[1] <= z1 && s.box[3] >= z0) out.push(s);
    }
    return out;
  }

  // The stop with this id, or null.
  byId(id) {
    const m = /^stop:(road:-?\d+:-?\d+:[es]):(gas|motel)$/.exec(String(id));
    if (!m) return null;
    const road = this.roads.byId(m[1]);
    if (!road || !this.stands(road)) return null;
    return this.forRoad(road).find((s) => s.kind === m[2]) || null;
  }

  *_grow(road) {
    const gen = this.gen;
    const kinds = stopsOf(road, gen.seed);
    if (!kinds.length) return [];
    // everything round the road known first
    const near = [road.box[0] - REACH - OTHER_ROAD, road.box[1] - REACH - OTHER_ROAD, road.box[2] + REACH + OTHER_ROAD, road.box[3] + REACH + OTHER_ROAD];
    while (this.patient && !(this.roads.allKnown(...near) && (!this.keepOff.ready || this.keepOff.ready(...near)))) yield WAIT;
    const others = this.roads.within(...near).filter((r) => r.id !== road.id && this.stands(r));
    yield;

    const out = [];
    for (const kind of kinds) {
      const site = yield* this._place(road, kind, others, out);
      if (site) out.push(site);
    }
    return out;
  }

  // The best spot along the road for a stop of this kind, or null.
  *_place(road, kind, others, placed) {
    const gen = this.gen;
    const LOT = LOTS[kind];
    const check = CHECK[kind];
    const found = [];
    const p = {};
    const w = { x: 0, z: 0 };
    const mid = road.length / 2;
    let looked = 0;
    for (let s = FROM_GATE; s <= road.length - FROM_GATE; s += STEP) {
      pointAt(road, s, p);
      for (const side of [1, -1]) {
        if (++looked % 6 === 0) yield;
        // the way from the road to the lot: to the road's right (side 1), or left
        const nx = -p.dz * side;
        const nz = p.dx * side;
        const back = WIDE + GAP + LOT[3];
        const spot = { x: p.x + nx * back, z: p.z + nz * back, yaw: Math.atan2(-nx, -nz) };
        let lo = Infinity;
        let hi = -Infinity;
        let wet = false;
        for (const [u, v] of check) {
          toWorld(spot, u, v, w);
          const h = gen.height(w.x, w.z);
          if (gen.water.edge < DRY) wet = true;
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
        if (wet || hi - lo > FLAT_MOST) continue;
        const step = Math.abs(hi + SLAB_UP - p.y);
        if (step > LEVEL_MOST) continue;
        found.push({ ...spot, s, lo, hi, score: hi - lo + step * LEVEL_COST + Math.abs(s - mid) * OFF_MIDDLE });
      }
    }
    found.sort((a, b) => a.score - b.score || a.s - b.s);
    const _n = { d: 0, s: 0, i: 0, t: 0, side: 0 };
    const dense = DENSE[kind];
    const edge = EDGE[kind];
    for (const f of found) {
      const site = { x: f.x, z: f.z, yaw: f.yaw, plan: [LOT] };
      site.box = boxOf(site, LOT);
      // not on the other stop on this road
      if (placed.some((o) => o.box[0] - APART <= site.box[2] && o.box[2] + APART >= site.box[0] && o.box[1] - APART <= site.box[3] && o.box[3] + APART >= site.box[1])) continue;
      // a closer look at the ground all over it, now it's worth one
      let wet = false;
      for (const [u, v] of dense) {
        toWorld(site, u, v, w);
        const h = gen.height(w.x, w.z);
        if (gen.water.edge < DRY * 0.5) wet = true;
        f.lo = Math.min(f.lo, h);
        f.hi = Math.max(f.hi, h);
      }
      yield;
      if (wet || f.hi - f.lo > FLAT_MOST + 0.5 || Math.abs(f.hi + SLAB_UP - pointAt(road, f.s, p).y) > LEVEL_MOST + 0.3) continue;
      const [x0, z0, x1, z1] = site.box;
      if (this.keepOff(x0, z0, x1, z1)) continue;
      yield;
      // its own road only in front of it, and no other road near it
      let clear = true;
      for (const [u, v] of edge) {
        toWorld(site, u, v, w);
        if (nearest(road, w.x, w.z, _n) && _n.d < ROAD_KEEP) clear = false;
      }
      for (let r = 0; clear && r < others.length; r++) {
        const o = others[r];
        if (o.box[0] > x1 + OTHER_ROAD || o.box[2] < x0 - OTHER_ROAD || o.box[1] > z1 + OTHER_ROAD || o.box[3] < z0 - OTHER_ROAD) continue;
        for (let i = 0; i < o.n && clear; i++) if (o.x[i] > x0 - OTHER_ROAD && o.x[i] < x1 + OTHER_ROAD && o.z[i] > z0 - OTHER_ROAD && o.z[i] < z1 + OTHER_ROAD) clear = false;
      }
      yield;
      if (!clear) continue;
      const names = namesOf(road, kind, gen.seed);
      const d = doorOf(kind);
      const door = toWorld(site, d.x, d.z);
      return {
        id: `stop:${road.id}:${kind}`,
        kind,
        name: names.name,
        words: names.words,
        price: names.price,
        road: road.id,
        s: f.s,
        fromName: road.fromName,
        toName: road.toName,
        x: f.x,
        z: f.z,
        yaw: f.yaw,
        top: f.hi + SLAB_UP,
        low: f.lo,
        plan: [LOT],
        box: site.box,
        door: { x: door.x, z: door.z, yaw: f.yaw + Math.PI },
      };
    }
    return null;
  }
}

// How far (m) a stop can reach out of its road's box: across the shoulder,
// the gap and the lot, and its skirt.
export const REACH = WIDE + GAP + Math.max(...Object.values(LOTS).map((L) => Math.hypot(L[2] - L[0], L[3] - L[1]))) + SKIRT;

// Where the ground is looked at under a lot: its corners, the middles of its
// sides and across it, and out at the foot of its sloping sides...
const CHECK = {};
// ...and, for the best of them, all over it...
const DENSE = {};
// ...and where it's asked whether its road comes over it: round its edge, and across it.
const EDGE = {};
for (const [kind, LOT] of Object.entries(LOTS)) {
  const [x0, z0, x1, z1] = LOT;
  const check = [];
  for (const u of [x0 - SKIRT, x0, (x0 + x1) / 2, x1, x1 + SKIRT]) for (const v of [z0 - SKIRT, z0, (z0 + z1) / 2, z1]) check.push([u, v]);
  CHECK[kind] = check;
  const dense = [];
  for (let u = x0; u <= x1 + 0.01; u += (x1 - x0) / 10) for (let v = z0; v <= z1 + 0.01; v += (z1 - z0) / 9) dense.push([u, v]);
  DENSE[kind] = dense;
  const edge = [];
  for (let k = 0; k <= 8; k++) {
    const u = x0 + ((x1 - x0) * k) / 8;
    edge.push([u, z0], [u, (z0 + z1) / 2], [u, z1 - 1.5]);
  }
  EDGE[kind] = edge;
}

// The box round a lot and its sloping sides, in the world.
function boxOf(s, LOT) {
  const [x0, z0, x1, z1] = LOT;
  const w = { x: 0, z: 0 };
  let bx0 = Infinity;
  let bz0 = Infinity;
  let bx1 = -Infinity;
  let bz1 = -Infinity;
  for (const [u, v] of [
    [x0 - SKIRT, z0 - SKIRT],
    [x1 + SKIRT, z0 - SKIRT],
    [x1 + SKIRT, z1 + SKIRT],
    [x0 - SKIRT, z1 + SKIRT],
  ]) {
    toWorld(s, u, v, w);
    bx0 = Math.min(bx0, w.x);
    bz0 = Math.min(bz0, w.z);
    bx1 = Math.max(bx1, w.x);
    bz1 = Math.max(bz1, w.z);
  }
  return [bx0, bz0, bx1, bz1];
}

// The top of a lot at (x, z) (m), sloping down to the ground over its skirt,
// or null off it. ground(x, z) -> the ground's height.
const _l = { x: 0, z: 0 };
export function lotTop(site, x, z, ground) {
  if (x < site.box[0] || x > site.box[2] || z < site.box[1] || z > site.box[3]) return null;
  const c = Math.cos(site.yaw);
  const n = Math.sin(site.yaw);
  const dx = x - site.x;
  const dz = z - site.z;
  _l.x = dx * c - dz * n;
  _l.z = dx * n + dz * c;
  const [x0, z0, x1, z1] = site.plan[0];
  const out = Math.max(x0 - _l.x, _l.x - x1, z0 - _l.z, _l.z - z1, 0);
  if (out === 0) return site.top;
  if (out > SKIRT) return null;
  const g = ground(x, z);
  return site.top + (Math.min(g, site.top) - site.top) * (out / SKIRT);
}

// The stops, as something grown after them keeps clear of (the farms): a box
// holds one if a stop's box overlaps it. The stops of the roads round it
// are looked for then and there if they haven't been (so ask ready() first).
export const stopsOver = (stops) => ({
  holds: (x0, z0, x1, z1) => stops.within(x0, z0, x1, z1).length > 0,
  ready(x0, z0, x1, z1) {
    let known = true;
    for (const road of stops.roads.within(x0 - REACH, z0 - REACH, x1 + REACH, z1 + REACH, false)) {
      if (stops.stands(road) && stops.peek(road) === undefined) known = false;
    }
    return known;
  },
});
