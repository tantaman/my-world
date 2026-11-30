// Where the farms are: out on the country roads between the towns
// (roads/), well away from either town, each with a yard that fronts the road
// and its orchards and fields behind, so you can pull in off the road in your
// car (cars/) or walk up.
//
// Which roads have one is from the seed and the road alone (farmOf, cheap): a
// road long enough to have a stretch out in the country may have a farm, and says what it grows and whether it holds a fall festival. Where it
// stands is looked for the first time it's wanted, outright (forRoad) or a
// little at a time (peek, then pump: core/searches.ts), like the roadside
// stops (roadstops/stops.js): along the road's middle stretch, either side,
// the flattest dry ground its yard will stand on, with fields behind that
// aren't too steep, clear of everything else (keepOff), and of every other
// road by a good margin. A farm that holds a festival needs room for a field
// beside it too; where there isn't any, it has none.
//
// keepOff is what a farm keeps clear of (index.js says what): everything the
// roads keep clear of, the towns, the railway, the dealerships, the roadside
// stops, the gate to Hell, and the ground round where people first arrive.
//
// Nothing about the land changes for it. The yard is one slab of packed
// gravel set on the ground as it is, its top a little over the highest corner
// and its sides sloping down to the ground; the orchards and fields stand on
// the ground as it is.
//
// No three.js in here: the tests read it.
//
// A farm:
//   id        'farm:<road id>': a place on the map
//   name      'Hollis Family Farm'; words: what its sign says big ('HOLLIS')
//   road, s   the road it fronts, and how far along it
//   fromName, toName  the towns at the ends of its road
//   x, z, yaw the farm's origin; its frame's +z points at the road
//   top       the height of the yard's top; low, the lowest ground under its skirt
//   plan      the rectangles it covers, in its frame (plan.js planOf)
//   box       [x0, z0, x1, z1] in the world, round all of it
//   festival  whether it holds a fall festival
//   crops     { west, east, back }: what each part of the farm grows
//   varieties the apples in the west and east orchards (plan.js APPLES)
//   seed      what its details are grown from
//   door      where `go here` sets you down: in front of the farm stand

import { mulberry32 } from '../noise.js';
import { toWorld } from '../world/frame.js';
import { SURNAMES } from '../core/names.js';
import { pointAt, nearest, WIDE } from '../roads/roads.js';
import { Searches } from '../core/searches.ts';
import { keepClear, landOf, placesOf, boxesOf } from '../world/claims.ts';
import { railsNear, NEAR } from '../railway/lines.js';
import { thereFirst } from '../roads/clear.js';
import { lotsOver } from '../cars/dealers.js';
import { stopsOver } from '../roadstops/stops.js';
import { REACH as RAMP_REACH } from '../interstate/site.js';
import { REACH as DRY_WELLS_REACH } from '../skirmish/site.js';
import * as P from './plan.js';

// That a road has one: a paved road, between towns people live in, and a
// gravel one, out to a ghost town or an abandoned village (a farm there is as
// lonely as it gets, and still working).
const CHANCE = { paved: 0.7, gravel: 0.45 };
const FESTIVAL = 0.6; // that a farm holds a fall festival, if it has room
const MIN_LENGTH = 1000; // m: a road shorter than this has no stretch out in the country
export const FROM_GATE = 330; // m along the road from either town's gate, at the least
const GAP = 1.2; // m between the edge of the road and the front of the yard
const STEP = 8; // m between the spots looked at along a road
const YARD_FLAT = 3.4; // m the ground may rise across the yard and its sides
const GROUND_RANGE = 16; // m the ground may rise across the fields
const GROUND_RANGE_FEST = 24; // ...and across them and a festival's field too
const GROUND_GRADE = 0.3; // the steepest the fields may be, between samples
const SAMPLE = 14; // m between the samples of the fields
const DRY = 5; // m from the yard's edge to water, at the least; the fields' ground is looked at as far as ...
const DRY_FIELD = 3; // ... this
const OFF_MIDDLE = 0.002; // m of rise a metre further from the road's middle is worth
// The yard's top against the road's, where you turn in: no more than this far
// over or under it (m), so that a car can drive up or down onto it.
const LEVEL_MOST = 1.1;
const LEVEL_COST = 1.5;
const ROAD_KEEP = WIDE + 0.5; // m from the middle of its own road to the farm, but in front
// m between a farm and any other road: more than its depth, so that two farms
// on two roads that come near each other can never stand on each other
export const OTHER_ROAD = 60;
const SALT = 0x4a3f1d;
// What a yield says: waiting for something else to be found.
const WAIT = 'wait';

const NAMES = ['{s} Family Farm', '{s} Orchards', '{s}’s Farm Stand', 'Maple Hill Farm', 'Sweetwater Orchards', 'Bramble Ridge Farm', 'Applewood Farm', 'Crooked Fence Farm', 'Pumpkin Hollow Farm', 'Red Barn Orchards', 'Harvest Moon Farm', 'Cider Mill Farm', '{s} Hill Orchard', 'Old {s} Place', 'Orchard Lane Farm', '{t} Valley Farm'];

// How far (m) a lot keeps from what's kept clear of by how near it is.
const KEEP = { rails: 12, hell: 60 };
// m round where people first arrive that no farm is in (the same as the
// roadside stops': where the gate to Dry Wells and the interstate's on-ramp
// are found).
export const START_CLEAR = Math.max(RAMP_REACH, DRY_WELLS_REACH) + 40;

// What a farm keeps clear of: everything that was there first, each as its
// owner says it's kept clear of (world/claims.ts). (Other roads, and its own
// road but for its front, are the search's own to look at: Farms.)
//   landforms   real places' land (world/landforms.js)
//   there       what the roads keep clear of (roads/clear.js firstThere's)
//   towns, lines, dealers, stops   the Towns, the railway's Lines, the
//               dealerships, the roadside stops
//   hell        the gate under the hill ({ x, z }), where there is one
//   start       where people first arrive ({ x, z })
export function clearOf({ landforms = null, there = null, towns = null, lines = null, dealers = null, stops = null, hell = null, start = null } = {}) {
  return keepClear(
    [
      landforms && landOf(landforms),
      there && thereFirst(there),
      towns && placesOf(towns),
      lines && railsNear(lines, (x0, z0, x1, z1) => NEAR.corner(x0, z0, x1, z1) + KEEP.rails),
      dealers && lotsOver(dealers),
      stops && stopsOver(stops),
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

// What a road's farm is like, from the seed and the road: null if it has
// none. Only a road long enough to have a stretch out in the country.
// (Whether there's room for its festival is the search's to find out.)
export function farmOf(road, seed) {
  const chance = road && CHANCE[road.surface];
  if (!chance || road.length < MIN_LENGTH) return null;
  const rng = mulberry32((hashOf(road.id) ^ seed ^ SALT) >>> 0);
  if (rng() >= chance) return null;
  const festival = rng() < FESTIVAL;
  const a = Math.floor(rng() * P.APPLES.length);
  const b = (a + 1 + Math.floor(rng() * (P.APPLES.length - 1))) % P.APPLES.length;
  const crops = { west: 'apple', east: rng() < 0.65 ? 'peach' : 'apple', back: rng() < 0.7 ? 'strawberry' : 'hay' };
  return { festival, crops, varieties: [a, b], seed: Math.floor(rng() * 1e9) };
}

// Its name, and what its sign says big, from the seed and the road.
export function namesOf(road, seed) {
  const rng = mulberry32((hashOf(road.id) ^ seed ^ (SALT * 3)) >>> 0);
  rng();
  const family = SURNAMES[Math.floor(rng() * SURNAMES.length)];
  const town = rng() < 0.5 ? road.fromName : road.toName;
  const name = NAMES[Math.floor(rng() * NAMES.length)].replace('{s}', family).replace('{t}', town);
  const words = name.replace(/ (Family Farm|Orchards|Farm Stand|Farm|Orchard|Place)$/, '').replace(/^Old /, '').replace(/’s$/, '').toUpperCase();
  return { name, words };
}

// roads: the Roads (roads/roads.js); stands(road): whether a road is there
// (roads/index.js); keepOff(x0, z0, x1, z1): whether that rectangle is
// somewhere a farm may not be (world/claims.ts), with keepOff.ready(box):
// whether all of that is known there yet (asking for what isn't).
export class Farms {
  constructor(gen, { roads, stands = () => true, keepOff = () => false }) {
    this.gen = gen;
    this.roads = roads;
    this.stands = stands;
    this.keepOff = keepOff;
    this.listeners = [];
    // road id -> [farm] (none: []), looked for outright or a little at a time
    this.search = new Searches({
      grow: (_id, road) => this._grow(road),
      found: (_id, list) => {
        for (const s of list) for (const fn of this.listeners) fn(s);
      },
    });
    this.known = this.search.known;
  }

  // A search may wait for the roads and what it keeps clear of (not when a
  // farm is wanted outright).
  get patient() {
    return this.search.patient;
  }

  // fn(farm) whenever a farm has been found.
  onSite(fn) {
    this.listeners.push(fn);
  }

  // A road's farm (a list of none or one), looked for now if it hasn't been.
  forRoad(road) {
    if (!farmOf(road, this.gen.seed)) return this.search.known.get(road.id) ?? this.search.set(road.id, []);
    return this.search.get(road.id, road);
  }

  // ...or undefined if it hasn't been, and then (if ask) it's queued for pump().
  peek(road, ask = true) {
    const known = this.search.known.get(road.id);
    if (known !== undefined) return known;
    if (!farmOf(road, this.gen.seed)) return this.search.set(road.id, []);
    return this.search.peek(road.id, road, ask);
  }

  // Look for those queued for up to `ms` milliseconds. -> how many are left.
  pump(ms) {
    return this.search.pump(ms);
  }

  // Ask for the farms of the roads known within r of (x, z), nearest first.
  prefetch(x, z, r) {
    const list = this.roads.within(x - r, z - r, x + r, z + r, false).filter(this.stands);
    const mid = (road) => {
      const i = road.n >> 1;
      return Math.hypot(road.x[i] - x, road.z[i] - z);
    };
    for (const road of list.sort((a, b) => mid(a) - mid(b))) this.peek(road);
  }

  // Farms whose box overlaps a rectangle of the world. With wait = false,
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

  // The farm with this id, or null.
  byId(id) {
    const m = /^farm:(road:-?\d+:-?\d+:[es])$/.exec(String(id));
    if (!m) return null;
    const road = this.roads.byId(m[1]);
    if (!road || !this.stands(road)) return null;
    return this.forRoad(road)[0] || null;
  }

  *_grow(road) {
    const gen = this.gen;
    const what = farmOf(road, gen.seed);
    if (!what) return [];
    // everything round the road known first
    const near = [road.box[0] - REACH - OTHER_ROAD, road.box[1] - REACH - OTHER_ROAD, road.box[2] + REACH + OTHER_ROAD, road.box[3] + REACH + OTHER_ROAD];
    while (this.patient && !(this.roads.allKnown(...near) && (!this.keepOff.ready || this.keepOff.ready(...near)))) yield WAIT;
    const others = this.roads.within(...near).filter((r) => r.id !== road.id && this.stands(r));
    yield;
    // with its festival, if it has one and there's room; without it, if not
    let site = what.festival ? yield* this._place(road, what, true, others) : null;
    if (!site) site = yield* this._place(road, what, false, others);
    return site ? [site] : [];
  }

  // The best spot along the road for the farm, or null.
  *_place(road, what, festival, others) {
    const gen = this.gen;
    const plan = P.planOf(festival);
    const check = festival ? CHECK_FEST : CHECK;
    const most = festival ? GROUND_RANGE_FEST : GROUND_RANGE;
    const found = [];
    const p = {};
    const w = { x: 0, z: 0 };
    const mid = road.length / 2;
    let looked = 0;
    for (let s = FROM_GATE; s <= road.length - FROM_GATE; s += STEP) {
      pointAt(road, s, p);
      for (const side of [1, -1]) {
        if (++looked % 4 === 0) yield;
        // the way from the road to the yard: to the road's right (side 1), or left
        const nx = -p.dz * side;
        const nz = p.dx * side;
        const back = WIDE + GAP + P.FRONT;
        const spot = { x: p.x + nx * back, z: p.z + nz * back, yaw: Math.atan2(-nx, -nz) };
        // the yard and its sides first: it's the part that has to be flat
        let lo = Infinity;
        let hi = -Infinity;
        let wet = false;
        for (const [u, v] of YARD_CHECK) {
          toWorld(spot, u, v, w);
          const h = gen.height(w.x, w.z);
          if (gen.water.edge < DRY) wet = true;
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
        if (wet || hi - lo > YARD_FLAT) continue;
        const step = Math.abs(hi + P.SLAB_UP - p.y);
        if (step > LEVEL_MOST) continue;
        // ...then all the ground behind it
        let flo = lo;
        let fhi = hi;
        let steep = 0;
        let dry = true;
        const last = new Map();
        for (const [u, v, i, j] of check) {
          toWorld(spot, u, v, w);
          const h = gen.height(w.x, w.z);
          if (gen.water.edge < DRY_FIELD) dry = false;
          flo = Math.min(flo, h);
          fhi = Math.max(fhi, h);
          const left = last.get(`${i - 1},${j}`);
          const up = last.get(`${i},${j - 1}`);
          if (left !== undefined) steep = Math.max(steep, Math.abs(h - left) / SAMPLE);
          if (up !== undefined) steep = Math.max(steep, Math.abs(h - up) / SAMPLE);
          last.set(`${i},${j}`, h);
          if (!dry || fhi - flo > most * 1.5) break;
        }
        if (!dry || fhi - flo > most || steep > GROUND_GRADE) continue;
        found.push({ ...spot, s, lo, hi, score: hi - lo + step * LEVEL_COST + (fhi - flo) * 0.25 + steep * 6 + Math.abs(s - mid) * OFF_MIDDLE });
      }
    }
    found.sort((a, b) => a.score - b.score || a.s - b.s);
    const _n = { d: 0, s: 0, i: 0, t: 0, side: 0 };
    for (const f of found.slice(0, 40)) {
      const site = { x: f.x, z: f.z, yaw: f.yaw, plan };
      site.box = boxOf(site, plan);
      const [x0, z0, x1, z1] = site.box;
      // a closer look at the ground all over the yard, now it's worth one
      let wet = false;
      for (const [u, v] of YARD_DENSE) {
        toWorld(site, u, v, w);
        const h = gen.height(w.x, w.z);
        if (gen.water.edge < DRY * 0.5) wet = true;
        f.lo = Math.min(f.lo, h);
        f.hi = Math.max(f.hi, h);
      }
      yield;
      if (wet || f.hi - f.lo > YARD_FLAT + 0.4 || Math.abs(f.hi + P.SLAB_UP - pointAt(road, f.s, p).y) > LEVEL_MOST + 0.3) continue;
      yield;
      // (each part of it by itself: the box round the lot is bigger than it is when it's turned)
      let taken = false;
      for (const rect of plan) if (!taken && this.keepOff(...boxOf(site, [rect]))) taken = true;
      if (taken) continue;
      yield;
      // its own road only in front of it, and no other road near it
      let clear = true;
      for (const [u, v] of edgeOf(plan)) {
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
      const names = namesOf(road, gen.seed);
      const door = toWorld(site, P.DOOR.x, P.DOOR.z);
      return {
        id: `farm:${road.id}`,
        name: names.name,
        words: names.words,
        road: road.id,
        s: f.s,
        fromName: road.fromName,
        toName: road.toName,
        x: f.x,
        z: f.z,
        yaw: f.yaw,
        top: f.hi + P.SLAB_UP,
        low: f.lo,
        plan,
        box: site.box,
        festival,
        crops: what.crops,
        varieties: what.varieties,
        seed: what.seed,
        door: { x: door.x, z: door.z, yaw: f.yaw + P.DOOR.h },
      };
    }
    return null;
  }
}

// How far (m) a farm can reach out of its road's box: across the shoulder,
// the gap and the farm, and its skirt.
export const REACH = WIDE + GAP + Math.hypot(P.FEST[2] - P.GROUNDS[0], P.GROUNDS[3] - P.FEST[1]) + P.SKIRT;

// Where the ground is looked at under the yard: its corners, the middles of
// its sides and across it, and out at the foot of its sloping sides...
const YARD_CHECK = [];
{
  const [x0, z0, x1, z1] = P.YARD;
  const S = P.SKIRT;
  for (const u of [x0 - S, x0, x0 + (x1 - x0) / 4, (x0 + x1) / 2, x1 - (x1 - x0) / 4, x1, x1 + S]) for (const v of [z0 - S, z0, (z0 + z1) / 2, z1]) YARD_CHECK.push([u, v]);
}
// ...and, for the best of them, all over it
const YARD_DENSE = [];
{
  const [x0, z0, x1, z1] = P.YARD;
  for (let u = x0; u <= x1 + 0.01; u += (x1 - x0) / 17) for (let v = z0; v <= z1 + 0.01; v += (z1 - z0) / 11) YARD_DENSE.push([u, v]);
}
// ...and, in a grid across the rest, every SAMPLE m: [u, v, i, j]
function gridOf(rects) {
  const out = [];
  for (const [r, [x0, z0, x1, z1]] of rects.entries()) {
    const nx = Math.ceil((x1 - x0) / SAMPLE);
    const nz = Math.ceil((z1 - z0) / SAMPLE);
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) out.push([Math.min(x1, x0 + i * SAMPLE), Math.min(z1, z0 + j * SAMPLE), i + r * 100, j]);
    }
  }
  return out;
}
const CHECK = gridOf([P.GROUNDS]);
const CHECK_FEST = gridOf([P.GROUNDS, P.FEST]);

// Where its road is asked whether it comes over the farm: round the edge of
// what it covers (but the front).
function edgeOf(plan) {
  const out = [];
  for (const [x0, z0, x1, z1] of plan) {
    for (let u = x0; u <= x1 + 0.01; u += 12) out.push([u, z0], [u, z1 - 1.5]);
    for (let v = z0; v <= z1 + 0.01; v += 12) out.push([x0, v], [x1, v]);
  }
  return out;
}

// The box round the farm and the yard's sloping sides, in the world.
function boxOf(s, plan) {
  const w = { x: 0, z: 0 };
  let bx0 = Infinity;
  let bz0 = Infinity;
  let bx1 = -Infinity;
  let bz1 = -Infinity;
  for (const [x0, z0, x1, z1] of plan) {
    for (const [u, v] of [
      [x0 - P.SKIRT, z0 - P.SKIRT],
      [x1 + P.SKIRT, z0 - P.SKIRT],
      [x1 + P.SKIRT, z1 + P.SKIRT],
      [x0 - P.SKIRT, z1 + P.SKIRT],
    ]) {
      toWorld(s, u, v, w);
      bx0 = Math.min(bx0, w.x);
      bz0 = Math.min(bz0, w.z);
      bx1 = Math.max(bx1, w.x);
      bz1 = Math.max(bz1, w.z);
    }
  }
  return [bx0, bz0, bx1, bz1];
}

// The top of the yard at (x, z) (m), sloping down to the ground over its
// skirt, or null off it. ground(x, z) -> the ground's height.
const _l = { x: 0, z: 0 };
export function yardTop(site, x, z, ground) {
  if (x < site.box[0] || x > site.box[2] || z < site.box[1] || z > site.box[3]) return null;
  const c = Math.cos(site.yaw);
  const n = Math.sin(site.yaw);
  const dx = x - site.x;
  const dz = z - site.z;
  _l.x = dx * c - dz * n;
  _l.z = dx * n + dz * c;
  const [x0, z0, x1, z1] = P.YARD;
  const out = Math.max(x0 - _l.x, _l.x - x1, z0 - _l.z, _l.z - z1, 0);
  if (out === 0) return site.top;
  if (out > P.SKIRT) return null;
  const g = ground(x, z);
  return site.top + (Math.min(g, site.top) - site.top) * (out / P.SKIRT);
}
