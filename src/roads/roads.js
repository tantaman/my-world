// Where the roads run: two-lane country roads between neighbouring towns,
// grown from the seed like the railway and the towns themselves.
//
// The towns are on a grid of CELL-metre squares (towns/towns.js). Each town
// may have a road east and a road south, to the town in the next square that
// way, or, if that square has none, the one beyond it: a chance (CHANCE) for
// each, kept only if the land will take a road there. So the roads make a
// network that runs on from town to town as far as the land allows, with
// gaps where it doesn't, or where the chance said no: an occasional network,
// thicker in the lowlands and hills and thin in the mountains, where few
// roads can climb, and none at all near the real places brought in from
// photos (world/landforms.js), whose land isn't the forest's.
//
// Every road comes into a town at the near end of its main street, where the
// town already has its water tower or its well "where the road comes in":
// along the street's line out to the town's gate (APPROACH), where the
// roads meet, and from there each sets out the way it is going (within
// FAN_MOST of straight on). Between the gates a road is found the way a
// surveyor would: the least costly way over the land on a grid (A*, over
// where and which way it's heading), where climbing hard, turning, crossing
// a hillside, a stream or the railway all cost, and lakes, the old places,
// the towns' lots and whatever else was there first can't be crossed at all.
// Then a smooth curve through it, no bend tighter than MIN_RADIUS, and the
// road's height along it: never steeper than GRADE (a little more for a
// short way out of a gate), never under the ground or in the water. A road that would need a bridge higher than BRIDGE_MOST,
// or too much of it on bridges or over water, isn't there.
//
// The railway is crossed on the level, where its rail is low enough over the
// ground (a level crossing): the road comes up to the top of the rail there.
// Where the rail is high on a bank or a trestle a road goes round, or isn't
// there.
//
// Nothing here changes what a seed grows (a save is the diff from it): the
// road lies on the land as it is, on a low bank where the ground falls away
// and a bridge where it falls away a long way, and the plants in its way are
// hidden as their chunk grows (index.js). Everyone in a world finds the same
// roads.
//
// Surveying a road takes 30 to 120 ms, so it is a generator that can be run
// a little at a time (pump), like the railway's lines. Asking for one
// outright (link, within) finishes it there and then.
//
// No three.js in here: the tests read it, and the map asks it what to draw.
//
// A road:
//   id        `road:${ci}:${cj}:${dir}`: its town's square, and which way
//             it goes from there ('e' or 's')
//   from, to  the towns at its ends (their ids), fromName, toName
//   surface   'paved' between western towns and villages that are lived in,
//             else 'gravel' (to a ghost town, an abandoned village, an eerie town)
//   n, ds     samples along it, ds metres apart, from the gate of `from` to
//             the gate of `to`
//   length    (m)
//   x, z      where each sample is (Float64Array)
//   h         the top of the road there (m)
//   g         the ground under its middle; gl, gr the ground WIDE m out to
//             its left and right (looking along it)
//   wet       1 where it crosses water
//   cross     1 where it crosses the railway (a level crossing)
//   box       [x0, z0, x1, z1] round it, and its banks
//
// A town's gate (gateOf): where its roads meet, out past the end of its
// street. { x, z, ax, az (the way out of town, a unit vector), ex, ez (the
// end of the street), h (the top of the road at the gate), approach: { n,
// ds, h } (the road from the street to the gate) }

import { mulberry32, hash2i } from '../noise.js';
import { toWorld, onPlan } from '../world/frame.js';
import { CELL } from '../towns/towns.js';
import { KINDS } from '../towns/kinds.js';
import { nearest as railNearest } from '../railway/lines.js';
import { Searches } from '../core/searches.ts';
import { hubIn, HUB } from '../towns/hubs.js';
import { astar, resampleOpen, smooth, sampleCurve, tightest, envelope, smoothOpen } from '../core/pathing.js';

export { tightest, envelope };

export { CELL };
export const DS = 4; // m between samples along a road
export const HALF = 3.1; // m from the middle of the road to the edge of the tarmac (two lanes)
export const SHOULDER = 1.0; // m of gravel shoulder beyond it
export const WIDE = HALF + SHOULDER; // m from the middle to the edge of what is level
export const GRADE = 0.1; // the steepest a road climbs (rise over run)
export const BED = 0.14; // m the top of the road stands over the highest ground under it, at the least
// For a closer look at the ground under the road (closer()): this many points
// across its lanes, at each sample and at this many more between one sample
// and the next.
const LOOK = { across: 9, between: 3 };
const CLEAR = 1.8; // m a road keeps above water it crosses
export const BRIDGE_FROM = 2.6; // m over the ground from which a road is on a bridge, not a bank
const BRIDGE_MOST = 12; // m: no road needs a bridge higher than this...
const BRIDGE_SHARE = 0.18; // ...nor more than this much of its length on bridges
const WET_SHARE = 0.06; // ...nor more than this much of it over water
const MIN_RADIUS = 26; // m: the tightest bend...
const GATE_BEND = 24; // ...but for this far out of a gate, where it may be half that
export const APPROACH = 18; // m from the end of a town's street out to its gate
const FAN_MOST = 1.45; // radians off the line of the street that a road may leave its gate
const GATE_KEEP = 30; // m from a gate within which a road may come near its own town's lots
const CHANCE = 0.85; // that a town has a road each way (east, south), if the land takes one
const DETOUR = [1.7, 300]; // a road no longer than this many times the straight way between its gates, and this many m
const GRID = 12; // m between the points of the survey's grid
// A survey stops to let the frame go on every millisecond or two of work
// (game/budget.ts), and nearly all of its work is asking about the land: so,
// every this many points of its grid, and every this many m of what it keeps
// clear of asked about (what's there may have to be found first).
const POINTS_A_STEP = 20;
const CLEAR_STEP = 160; // (about a square of the caves', or of the old places': one found at a time)
const MARGIN = 300; // m the survey looks round the straight way between the gates
export const OUT = 480; // m: the furthest a road strays out of its towns' squares
const START_CLEAR = 140; // m between a road and where people first arrive
const PAD_CLEAR = 30; // m between a road and a hand-placed structure
const KEEP = 6; // m between a road's edge and anything it keeps clear of
const LAKE_KEEP = 12; // m between a road and the shore of a lake or pond
const SLOPE_FROM = 0.12; // a hillside steeper than this (rise over run) across the road costs...
const SLOPE_COST = 6; // ...this, for each metre and each unit of slope over it
const GRADE_COST = 1.4; // what climbing at GRADE costs for each metre, over the metre itself
const HUG = 3; // points of the grid next to what's in the way that cost more...
const HUG_COST = 3; // ...this much more for each metre, nearest it
const TURN_COST = 90; // what turning a step costs, for each radian squared
const TURN_MOST = 2; // the most a step may turn from the last (moves round the compass: 2 is 45 degrees)
const STREAM_COST = 5; // for each metre over a stream...
const RIVER_COST = 20; // ...and a river
const RAIL_COST = 26; // for each metre over the railway, crossed on the level
export const CROSS_UP = 1.2; // m: a rail no higher than this over the ground is crossed level
const SMOOTH = [40, 6]; // passes of smoothing the surveyed way gets, and how many more rounds if it bends too tightly
const RAMP = [24, 0.17]; // m out of a gate (and either side of a level crossing) where a road may climb more steeply, and how steeply
const SOFT = 4; // samples either side over which the road's height is rounded off
export const SPUR_MAX = 5200; // m: the furthest a town's gate may be from a station or an airfield for a spur to go there
const SPUR_TRIES = 3; // towns, nearest first, a spur is tried to
const SPUR_LEAD = 36; // m: a spur's last straight run in to the front of what it comes to
const SPUR_GATE_FREE = 70; // m from its town's gate within which a spur may run beside the roads there
const SALT = 0x40ad5;
const SALT_HWY = 0x4177a1;
const HWY_NEAR = 2500; // m: a highway whose straight way between its hubs comes this near a spur's is found before it
const HWY_OUT = 650; // m from a hub's gate to its interchange, on the way to the next hub
const HWY_LEAD = 120; // m: a highway's last straight run out of a hub's gate
const HWY_CHANCE = 0.8; // that a hub has a highway each way (east, south), if the land takes one
const OFFSET = [3571, -7121];

const DIRS = { e: [1, 0], s: [0, 1] };
// What a survey asks of the land, and what it will build: a road's, and a
// highway's (a long way between hubs: straighter, gentler, over what a road
// couldn't go, across the roads and the railways on bridges).
const ROAD = { grid: GRID, margin: MARGIN, minRadius: MIN_RADIUS, gateBend: GATE_BEND, detour: DETOUR, grade: GRADE, bridgeMost: BRIDGE_MOST, bridgeShare: BRIDGE_SHARE, wetShare: WET_SHARE, smooth: SMOOTH, ramp: RAMP, turnCost: TURN_COST, turnMost: TURN_MOST, fan: FAN_MOST };
const HIGHWAY = { grid: 36, margin: 800, minRadius: 45, gateBend: 150, detour: [1.7, 1500], grade: 0.065, bridgeMost: 24, bridgeShare: 0.4, wetShare: 0.15, smooth: [8, 8], ramp: [48, 0.09], turnCost: 400, turnMost: 2, fan: 0.5, pathGrade: 0.04 };
const OVER = 5.6; // m a highway clears a road or a railway it crosses
// What the survey asks of the land (core/pathing.js)
const PATH = { grid: GRID, fan: FAN_MOST, grade: GRADE, gradeCost: GRADE_COST, turnCost: TURN_COST, turnMost: TURN_MOST };
const key = (ci, cj, dir) => `${ci}:${cj}:${dir}`;
// What a survey yields while it waits for what it keeps clear of to be found:
// the others in line are gone on with (core/searches.ts).
const WAIT = 'wait';
const _r = { d: 0, s: 0, i: 0, side: 0 };

// ── A town's gate ────────────────────────────────────────────────────────────
// Out along the line of the street from its near end (u = -len/2, where the
// road comes in), APPROACH m; the road between is the town's, whichever
// roads meet at the gate, so its height is worked out from the town alone.
const gates = new WeakMap();
export function gateOf(gen, t) {
  let g = gates.get(t);
  if (g) return g;
  const e = toWorld(t, -t.len / 2 - 3, 0);
  const o = toWorld(t, -t.len / 2 - 4, 0);
  const ax = o.x - e.x;
  const az = o.z - e.z;
  const n = Math.round(APPROACH / DS) + 1;
  const ds = APPROACH / (n - 1);
  const floor = new Float64Array(n);
  const way = { n, ds, x: new Float64Array(n), z: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    const x = (way.x[i] = e.x + ax * ds * i);
    const z = (way.z[i] = e.z + az * ds * i);
    floor[i] = Math.max(gen.height(x, z), gen.height(x + az * WIDE * 0.85, z - ax * WIDE * 0.85), gen.height(x - az * WIDE * 0.85, z + ax * WIDE * 0.85)) + BED;
  }
  const pin = new Uint8Array(n);
  pin[n - 1] = 1; // (the round where the roads meet stays where it is)
  const h = closer(gen, way, floor, envelope(floor, ds), pin);
  g = { x: e.x + ax * APPROACH, z: e.z + az * APPROACH, ax, az, ex: e.x, ez: e.z, h: h[n - 1], approach: { n, ds, h } };
  gates.set(t, g);
  return g;
}

// ── Along a road ─────────────────────────────────────────────────────────────

// Where a road is, s metres along it (clamped to its ends). Fills out.x,
// out.y (the top of the road), out.z, out.dx, out.dz (the way along, a unit
// vector) and out.grade (rise over run).
export function pointAt(road, s, out = {}) {
  const { n, ds } = road;
  const f = Math.max(0, Math.min(n - 1.000001, s / ds));
  const i = Math.floor(f);
  const j = i + 1;
  const t = f - i;
  out.x = road.x[i] + (road.x[j] - road.x[i]) * t;
  out.z = road.z[i] + (road.z[j] - road.z[i]) * t;
  out.y = road.h[i] + (road.h[j] - road.h[i]) * t;
  const dx = road.x[j] - road.x[i];
  const dz = road.z[j] - road.z[i];
  const l = Math.hypot(dx, dz) || 1;
  out.dx = dx / l;
  out.dz = dz / l;
  out.grade = (road.h[j] - road.h[i]) / l;
  return out;
}

// The way along at sample i (radians, as a yaw: (sin, cos) is the way).
export function headingAt(road, i) {
  const a = Math.max(0, i - 1);
  const b = Math.min(road.n - 1, i + 1);
  return Math.atan2(road.x[b] - road.x[a], road.z[b] - road.z[a]);
}

// ── The roads ────────────────────────────────────────────────────────────────
export class Roads {
  // gen: the WorldGen; towns: the Towns (towns/towns.js)
  // start: where people first arrive, kept clear
  // keepOff(x0, z0, x1, z1): is any of that square somewhere no road may be?
  // lines(x0, z0, x1, z1): the railway lines there (railway/lines.js Lines.within)
  // trunks(x0, z0, x1, z1): a generator of the trunk lines there, found as it goes (Lines.trunksNear)
  // clear(x0, z0, x1, z1): what else to keep clear of there: [{ box }] (a
  //   rectangle of the world), [{ site, rects }] (rectangles in a site's own
  //   frame: landmarks/sites.js onPlan) or [{ x, z, r }] (a disc)
  // ready(x0, z0, x1, z1): whether what's to be kept clear of there is all
  //   known yet (asking for what isn't): a survey run a little at a time waits
  //   for it rather than stall finding it all at once
  constructor(gen, { towns, start = gen.findSpawn(0, 0), keepOff = () => false, lines = () => [], trunks = function* () { return []; }, clear = () => [], ready = () => true } = {}) {
    this.gen = gen;
    this.towns = towns;
    this.start = start;
    this.keepOff = keepOff;
    this.lines = lines;
    this.trunks = trunks;
    this.clear = clear;
    this.ready = ready;
    this.listeners = [];
    // surveyed outright (link) or a little at a time (peek, then pump): core/searches.ts
    this.search = new Searches({
      grow: (k) => {
        const [ci, cj, dir] = k.split(':');
        return this._grow(Number(ci), Number(cj), dir);
      },
      found: (k, road) => {
        if (road) for (const fn of this.listeners) fn(road);
      },
    });
    this.links = this.search.known; // "ci:cj:dir" -> road, or null
    // The spurs: a road from a town to a station or an airfield (see
    // growSpur), found a terminal at a time. Terminals are what the features
    // that have them tell us of (addTerminal): id -> { id, kind, name, site,
    // x, z, ax, az }.
    this.terminals = new Map();
    this.spurSearch = new Searches({
      grow: (id) => this._growSpur(id),
      found: (id, road) => {
        if (road) for (const fn of this.listeners) fn(road);
      },
    });
    this.spurs = this.spurSearch.known; // terminal id -> road, or null
    // The highways: long ways between the hubs of the hub squares (see
    // _growHighway), keyed `I:J:dir` by the square they set out from.
    this.highwaySearch = new Searches({
      grow: (k) => this._growHighway(k),
      found: (k, road) => {
        if (!road) return;
        // each end of it is an interchange, which has a spur to its town like a station's
        const n = road.n - 1;
        for (const [end, i, j] of [['a', 0, 1], ['b', n, n - 1]]) {
          const dx = road.x[j] - road.x[i];
          const dz = road.z[j] - road.z[i];
          const l = Math.hypot(dx, dz) || 1;
          this.addTerminal({ id: road.ends[end], kind: 'interchange', name: end === 'a' ? road.fromName : road.toName, site: null, x: road.x[i], z: road.z[i], h: road.h[i], ax: -dx / l, az: -dz / l, skip: road.id, hub: road.hubs[end === 'a' ? 0 : 1] });
        }
        for (const fn of this.listeners) fn(road);
      },
    });
    this.highways = this.highwaySearch.known;
    // The hubs of the hub squares (towns/hubs.js): `I:J` -> the hub town, or null.
    this.hubSearch = new Searches({ grow: (key) => hubIn(this.towns, ...key.split(':').map(Number), () => this.patient) });
    this.hubs = this.hubSearch.known;
  }

  // Links asked about and not yet surveyed.
  get queue() {
    return this.search.queue;
  }

  // A survey may wait for what it keeps clear of (not when one's wanted outright).
  get patient() {
    return this.search.patient && this.spurSearch.patient && this.highwaySearch.patient && this.hubSearch.patient;
  }

  // fn(road) whenever a road has been surveyed (and is there).
  onRoad(fn) {
    this.listeners.push(fn);
  }

  // ── Spurs ──────────────────────────────────────────────────────────────────
  // A station or an airfield is somewhere to be got to: it has a spur, a road
  // from the nearest town's gate (one of the nearest few, the first that the
  // land will take) to the front of the station house, or the back of the
  // apron. Like any road it is grown from the seed alone: it waits for every
  // road that could come near it to be surveyed first, and goes round them.
  addTerminal(t) {
    if (!this.terminals.has(t.id)) this.terminals.set(t.id, t);
  }

  // The spur to a terminal: surveyed now if it hasn't been, or null (no town
  // near enough, or no way over the land).
  spur(id) {
    return this.terminals.has(id) ? this.spurSearch.get(id) : null;
  }

  // ...or undefined if it hasn't been surveyed yet, and then it's queued.
  peekSpur(id) {
    return this.terminals.has(id) ? this.spurSearch.peek(id) : null;
  }

  // The spurs from the terminals known so far that could come within a
  // rectangle of the world; those not yet surveyed are left out (and queued)
  // unless wait.
  spursWithin(x0, z0, x1, z1, wait = false) {
    const out = [];
    for (const t of this.terminals.values()) {
      if (t.x < x0 - SPUR_MAX || t.x > x1 + SPUR_MAX || t.z < z0 - SPUR_MAX || t.z > z1 + SPUR_MAX) continue;
      const road = wait ? this.spur(t.id) : this.peekSpur(t.id);
      if (road && road.box[0] <= x1 && road.box[2] >= x0 && road.box[1] <= z1 && road.box[3] >= z0) out.push(road);
    }
    return out;
  }

  // The roads between towns and the spurs, in a rectangle of the world.
  all(x0, z0, x1, z1, wait = true) {
    return [...this.within(x0, z0, x1, z1, wait), ...this.spursWithin(x0, z0, x1, z1, wait), ...this.highwaysWithin(x0, z0, x1, z1, wait)];
  }

  // ── Highways ───────────────────────────────────────────────────────────────
  // Between the hubs (towns/hubs.js) of neighbouring hub squares: east and
  // south, to the next square's hub or, if it has none, the one beyond, a
  // chance (HWY_CHANCE) of each. They come to a hub's gate as a road does, and
  // are found the way a road is, with what a highway asks of the land
  // (HIGHWAY): gentler, straighter, and across the roads and railways, on
  // bridges. Like a road it is only there if the land will take it.
  highway(I, J, dir) {
    return this.highwaySearch.get(`${I}:${J}:${dir}`);
  }

  peekHighway(I, J, dir) {
    return this.highwaySearch.peek(`${I}:${J}:${dir}`);
  }

  // The hub squares' links that could come within a rectangle: [I, J, dir].
  _hubLinks(x0, z0, x1, z1) {
    const S = HUB * CELL;
    const out = [];
    for (const dir of ['e', 's']) {
      for (let J = Math.floor((z0 - 2 * S) / S); J <= Math.floor((z1 + S) / S); J++) {
        for (let I = Math.floor((x0 - 2 * S) / S); I <= Math.floor((x1 + S) / S); I++) {
          // (it lies in its own square and the two after it, the way it goes)
          const w = dir === 'e' ? 3 : 1;
          const h = dir === 's' ? 3 : 1;
          if (I * S <= x1 && (I + w) * S >= x0 && J * S <= z1 && (J + h) * S >= z0) out.push([I, J, dir]);
        }
      }
    }
    return out;
  }

  // The highways in a rectangle of the world: those found so far, or (wait)
  // all that there are, found now.
  highwaysWithin(x0, z0, x1, z1, wait = false) {
    const out = [];
    const take = (road) => {
      if (road && road.box[0] <= x1 && road.box[2] >= x0 && road.box[1] <= z1 && road.box[3] >= z0) out.push(road);
    };
    if (wait) for (const [I, J, dir] of this._hubLinks(x0, z0, x1, z1)) take(this.highway(I, J, dir));
    else for (const road of this.highways.values()) take(road);
    return out;
  }

  // Whether a hub square's link east or south is one that a highway is tried
  // for at all (the rest of the way is whether the land takes one).
  _hwyChance(I, J, dir) {
    const rng = mulberry32(hash2i(Number(I) + OFFSET[0], Number(J) + OFFSET[1], (this.gen.seed ^ SALT_HWY ^ (dir === 's' ? 0x9e3779 : 0)) >>> 0));
    return rng() <= HWY_CHANCE;
  }

  // The hub of a hub square (towns/hubs.js), or null: found once, a step at a time.
  *_hub(I, J) {
    return yield* this.hubSearch.steps(`${I}:${J}`);
  }

  // ...or undefined if it hasn't been found yet, and then it's sent for.
  _hubKnown(I, J) {
    return this.hubSearch.peek(`${I}:${J}`);
  }

  // The highways that could come within `near` m of a rectangle: for what is
  // found round them. Each is looked up (found, if it hasn't been) once its
  // hubs show it runs that near, on the straight line between them.
  *_highwaysNear(x0, z0, x1, z1, near) {
    const out = [];
    for (const [I, J, dir] of this._hubLinks(x0 - near, z0 - near, x1 + near, z1 + near)) {
      if (!this._hwyChance(I, J, dir)) continue;
      const A = yield* this._hub(I, J);
      if (!A) continue;
      const [di, dj] = DIRS[dir];
      let B = yield* this._hub(I + di, J + dj);
      if (!B) B = yield* this._hub(I + 2 * di, J + 2 * dj);
      if (!B) continue;
      const gA = gateOf(this.gen, A);
      const gB = gateOf(this.gen, B);
      if (segBox(gA.x, gA.z, gB.x, gB.z, x0 - near, z0 - near, x1 + near, z1 + near)) {
        while (this.patient && this.peekHighway(I, J, dir) === undefined) yield WAIT;
        const hw = this.highway(I, J, dir);
        if (hw) out.push(hw);
      }
    }
    return out;
  }

  *_growHighway(k) {
    const gen = this.gen;
    const [I, J, dir] = k.split(':');
    const [i0, j0] = [Number(I), Number(J)];
    if (!this._hwyChance(i0, j0, dir)) return null;
    const [di, dj] = DIRS[dir];
    const A = yield* this._hub(i0, j0);
    if (!A) return null;
    let B = yield* this._hub(i0 + di, j0 + dj);
    if (!B) B = yield* this._hub(i0 + 2 * di, j0 + 2 * dj);
    if (!B) return null;
    const gA = gateOf(gen, A);
    const gB = gateOf(gen, B);
    yield;
    // It runs between two interchanges, a little way out of each hub on the
    // line between them, whichever way the hubs' gates face: a spur from each
    // joins it to its town.
    const dx = gB.x - gA.x;
    const dz = gB.z - gA.z;
    const L = Math.hypot(dx, dz);
    if (L < 2 * HWY_OUT + 1500) return null;
    const ux = dx / L;
    const uz = dz / L;
    const id = `hwy:${k}`;
    return yield* this._survey({ x: gA.x + ux * HWY_OUT, z: gA.z + uz * HWY_OUT, ax: ux, az: uz, site: null, lead: HWY_LEAD }, { x: gB.x - ux * HWY_OUT, z: gB.z - uz * HWY_OUT, ax: -ux, az: -uz, site: null, lead: HWY_LEAD }, {
      id,
      highway: true,
      from: `interchange:${id}:a`,
      to: `interchange:${id}:b`,
      ends: { a: `interchange:${id}:a`, b: `interchange:${id}:b` },
      hubs: [A.id, B.id],
      fromName: `${A.name} interchange`,
      toName: `${B.name} interchange`,
      surface: 'paved',
    }, false, HIGHWAY);
  }

  *_growSpur(id) {
    const gen = this.gen;
    const t = this.terminals.get(id);
    if (!t) return null;
    // the towns round it, nearest gate first
    const R = Math.ceil(SPUR_MAX / CELL);
    const ci = Math.floor(t.x / CELL);
    const cj = Math.floor(t.z / CELL);
    const near = [];
    for (let j = cj - R; j <= cj + R; j++) {
      for (let i = ci - R; i <= ci + R; i++) {
        const T = yield* this._town(i, j);
        if (!T) continue;
        const g = gateOf(gen, T);
        const d = Math.hypot(g.x - t.x, g.z - t.z);
        if (d <= SPUR_MAX) near.push({ T, g, d });
      }
    }
    // (an interchange's own hub first, then the nearest)
    near.sort((p, q) => (q.T.id === t.hub) - (p.T.id === t.hub) || p.d - q.d || (p.T.id < q.T.id ? -1 : 1));
    for (const { T, g } of near.slice(0, SPUR_TRIES)) {
      const road = yield* this._survey({ ...g, site: T }, { ...t, lead: SPUR_LEAD }, {
        id: `spur:${id}`,
        spur: true,
        from: T.id,
        to: id,
        fromName: T.name,
        toName: t.name,
        surface: lived(T) ? 'paved' : 'gravel',
      }, true);
      if (road) return road;
    }
    return null;
  }

  // The road from square (ci, cj) the way `dir` ('e', 's'), or null.
  // Surveyed now if it hasn't been.
  link(ci, cj, dir) {
    return this.search.get(key(ci, cj, dir));
  }

  // ...or undefined if it hasn't been surveyed yet, and then it's queued for pump().
  peek(ci, cj, dir) {
    return this.search.peek(key(ci, cj, dir));
  }

  // The links that could come within a rectangle of the world: [ci, cj, dir].
  _candidates(x0, z0, x1, z1) {
    const out = [];
    const C = CELL;
    for (const dir of ['e', 's']) {
      const [di, dj] = DIRS[dir];
      for (let cj = Math.floor((z0 - OUT) / C) - 2 * dj; cj <= Math.floor((z1 + OUT) / C); cj++) {
        for (let ci = Math.floor((x0 - OUT) / C) - 2 * di; ci <= Math.floor((x1 + OUT) / C); ci++) out.push([ci, cj, dir]);
      }
    }
    return out;
  }

  // Roads whose box overlaps a rectangle of the world. With wait = false,
  // links not surveyed yet are left out and queued for pump().
  within(x0, z0, x1, z1, wait = true) {
    const out = [];
    for (const [ci, cj, dir] of this._candidates(x0, z0, x1, z1)) {
      const road = wait ? this.link(ci, cj, dir) : this.peek(ci, cj, dir);
      if (road && road.box[0] <= x1 && road.box[2] >= x0 && road.box[1] <= z1 && road.box[3] >= z0) out.push(road);
    }
    return out;
  }

  // Whether every road that could come within a rectangle of the world has
  // been surveyed (asking for any that haven't).
  allKnown(x0, z0, x1, z1) {
    let all = true;
    for (const [ci, cj, dir] of this._candidates(x0, z0, x1, z1)) if (this.peek(ci, cj, dir) === undefined) all = false;
    return all;
  }

  // Roads known so far within r of (x, z); the rest are queued.
  known(x, z, r) {
    return this.within(x - r, z - r, x + r, z + r, false);
  }

  // Ask for the roads within r of (x, z) to be surveyed in the background,
  // nearest first. (Those asked for before are asked for again: what's
  // asked for last is looked for first, core/searches.ts.)
  prefetch(x, z, r) {
    const want = [];
    for (const [ci, cj, dir] of this._candidates(x - r, z - r, x + r, z + r)) {
      const k = key(ci, cj, dir);
      if (this.links.has(k)) continue;
      const [di, dj] = DIRS[dir];
      const mx = (ci + 0.5 + di * 0.75) * CELL;
      const mz = (cj + 0.5 + dj * 0.75) * CELL;
      want.push([Math.hypot(mx - x, mz - z), k]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, k] of want) this.queue.add(k);
    const spurs = [];
    for (const t of this.terminals.values()) {
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < r + SPUR_MAX && !this.spurs.has(t.id)) spurs.push([d, t.id]);
    }
    spurs.sort((a, b) => a[0] - b[0]);
    for (const [, id] of spurs) this.spurSearch.queue.add(id);
    // the highways whose way between hubs comes near (x, z): the hubs of the
    // hub squares round it are looked for first, then those that come near
    const near = Math.min(r, HWY_NEAR);
    const hw = [];
    for (const [I, J, dir] of this._hubLinks(x - near, z - near, x + near, z + near)) {
      const k = `${I}:${J}:${dir}`;
      if (this.highways.has(k) || !this._hwyChance(I, J, dir)) continue;
      const A = this._hubKnown(I, J);
      if (!A) continue;
      const [di, dj] = DIRS[dir];
      let B = this._hubKnown(I + di, J + dj);
      if (B === null) B = this._hubKnown(I + 2 * di, J + 2 * dj);
      if (!B) continue;
      const gA = gateOf(this.gen, A);
      const gB = gateOf(this.gen, B);
      if (segBox(gA.x, gA.z, gB.x, gB.z, x - near, z - near, x + near, z + near)) hw.push([Math.hypot((gA.x + gB.x) / 2 - x, (gA.z + gB.z) / 2 - z), k]);
    }
    hw.sort((a, b) => a[0] - b[0]);
    for (const [, k] of hw) this.highwaySearch.queue.add(k);
  }

  // Survey queued links for up to `ms` milliseconds. -> how many are left.
  pump(ms) {
    // (the spurs and the highways have what the roads leave of the time)
    const t0 = performance.now();
    let left = this.search.pump(ms);
    for (const search of [this.hubSearch, this.spurSearch, this.highwaySearch]) {
      const rest = ms - (performance.now() - t0);
      left += rest > 0.3 ? search.pump(rest) : search.size;
    }
    return left;
  }

  // The road with this id, or null.
  byId(id) {
    const sp = /^spur:(.+)$/.exec(String(id));
    if (sp) return this.spur(sp[1]);
    const hw = /^hwy:(-?\d+):(-?\d+):([es])$/.exec(String(id));
    if (hw) return this.highway(Number(hw[1]), Number(hw[2]), hw[3]);
    const m = /^road:(-?\d+):(-?\d+):([es])$/.exec(String(id));
    return m ? this.link(Number(m[1]), Number(m[2]), m[3]) : null;
  }

  // The roads that come into town t. With wait = false, those surveyed so
  // far (the rest queued), and `undefined` in place of the list if any of
  // its links isn't known yet.
  ofTown(t, wait = true) {
    const ci = Math.floor(t.x / CELL);
    const cj = Math.floor(t.z / CELL);
    const asks = [
      [ci, cj, 'e'],
      [ci, cj, 's'],
    ];
    for (const dir of ['e', 's']) {
      const [di, dj] = DIRS[dir];
      // from the square before it, or the one before that if that has no town
      asks.push([ci - di, cj - dj, dir]);
      const before = wait ? this.towns.cell(ci - di, cj - dj) : this.towns.peek(ci - di, cj - dj);
      if (before === undefined) return wait ? [] : undefined;
      if (!before) asks.push([ci - 2 * di, cj - 2 * dj, dir]);
    }
    const out = [];
    let all = true;
    for (const [i, j, dir] of asks) {
      const road = wait ? this.link(i, j, dir) : this.peek(i, j, dir);
      if (road === undefined) all = false;
      else if (road && (road.from === t.id || road.to === t.id)) out.push(road);
    }
    return all ? out : wait ? out : undefined;
  }

  // The town in square (i, j), or null: waited for while the towns grow it
  // themselves (a little at a time), or grown now when a road is wanted outright.
  *_town(i, j) {
    let t = this.towns.peek(i, j);
    while (t === undefined && this.patient) {
      yield WAIT;
      t = this.towns.peek(i, j);
    }
    return t === undefined ? this.towns.cell(i, j) : t;
  }

  // ── Surveying a link ───────────────────────────────────────────────────────
  // A generator: it yields now and then so it can be run a little at a
  // time, and returns the road (or null). What it finds depends only on the
  // seed and the link, never on how it was run.
  *_grow(ci, cj, dir) {
    const gen = this.gen;
    const rng = mulberry32(hash2i(ci + OFFSET[0], cj + OFFSET[1], (gen.seed ^ SALT ^ (dir === 's' ? 0x9e3779 : 0)) >>> 0));
    if (rng() > CHANCE) return null;
    const [di, dj] = DIRS[dir];
    const A = yield* this._town(ci, cj);
    if (!A) return null;
    let B = yield* this._town(ci + di, cj + dj);
    if (!B) B = yield* this._town(ci + 2 * di, cj + 2 * dj);
    if (!B) return null;

    // ── The ends ──
    const gA = gateOf(gen, A);
    const gB = gateOf(gen, B);
    yield;
    return yield* this._survey({ ...gA, site: A }, { ...gB, site: B }, {
      id: `road:${ci}:${cj}:${dir}`,
      ci,
      cj,
      dir,
      from: A.id,
      to: B.id,
      fromName: A.name,
      toName: B.name,
      surface: lived(A) && lived(B) ? 'paved' : 'gravel',
    });
  }

  // The road between two ends, or null: what it keeps clear of, the least
  // costly way over the land, the curve, how high it runs, and whether it is
  // worth building. An end is { x, z, ax, az (the unit vector pointing away
  // from what it joins), site (what is there, which the road may come near
  // at its end), h (the top of the road there; left out and worked out from
  // the ground for an end that has a lead) } and, for something that isn't a
  // town's gate, lead: the road comes up to the end by a straight run of that
  // many metres, which the way it is found over the land stops short of.
  // `meta` is what is written down about it, as it's written (id, from, to…).
  *_survey(a, b, meta, spur = false, profile = ROAD) {
    const gen = this.gen;
    // (what a road asks of the land; a highway asks otherwise)
    const { grid: GRID, margin: MARGIN, minRadius: MIN_RADIUS, gateBend: GATE_BEND, detour: DETOUR, grade: GRADE, bridgeMost: BRIDGE_MOST, bridgeShare: BRIDGE_SHARE, wetShare: WET_SHARE, smooth: SMOOTH, ramp: RAMP } = profile;
    const highway = profile === HIGHWAY;
    const gA = a;
    const gB = b;
    const A = a.site;
    const B = b.site;
    const pa = { ...endOf(a) };
    const pb = { ...endOf(b) };
    const x0 = Math.min(a.x, b.x, pa.x, pb.x) - MARGIN;
    const z0 = Math.min(a.z, b.z, pa.z, pb.z) - MARGIN;
    const x1 = Math.max(a.x, b.x, pa.x, pb.x) + MARGIN;
    const z1 = Math.max(a.z, b.z, pa.z, pb.z) + MARGIN;
    if (this.keepOff(x0, z0, x1, z1)) return null;

    // ── What it keeps clear of ──
    while (this.patient && !this.ready(x0, z0, x1, z1)) yield WAIT;
    const shapes = [{ x: this.start.x, z: this.start.z, r: START_CLEAR }];
    for (const p of gen.pads) shapes.push({ x: p.x, z: p.z, r: p.r + PAD_CLEAR });
    // every town's lots and street, these two among them
    for (let j = Math.floor(z0 / CELL) - 1; j <= Math.floor(z1 / CELL) + 1; j++) {
      for (let i = Math.floor(x0 / CELL) - 1; i <= Math.floor(x1 / CELL) + 1; i++) {
        const t = this.towns.cell(i, j);
        if (t && t.box[0] <= x1 && t.box[2] >= x0 && t.box[1] <= z1 && t.box[3] >= z0) shapes.push({ site: t, rects: t.plan });
        yield;
      }
    }
    // (asked a square at a time first, when there's no hurry: whatever has
    // to be found to answer, an old place or a cave's way in, is found a
    // little at a time, and all of it is then asked of what is known)
    if (this.patient) {
      for (let z = z0; z < z1; z += CLEAR_STEP) {
        for (let x = x0; x < x1; x += CLEAR_STEP) {
          this.clear(x, z, Math.min(x + CLEAR_STEP, x1), Math.min(z + CLEAR_STEP, z1));
          yield;
        }
      }
    }
    for (const s of this.clear(x0, z0, x1, z1)) shapes.push(s);
    yield;
    const lines = this.lines(x0, z0, x1, z1);
    yield;
    // (and the trunk lines, which are found first, a step at a time, as they need)
    for (const line of yield* this.trunks(x0, z0, x1, z1)) if (!lines.includes(line)) lines.push(line);
    yield;
    // a spur goes round the roads there (all of them, so that it is the same
    // wherever it's found from), but for where they meet at its own gate
    let roads = [];
    if (spur) {
      while (this.patient && !this.allKnown(x0, z0, x1, z1)) yield WAIT;
      roads = this.within(x0, z0, x1, z1);
      yield;
      // (a highway is there before a spur, as a road is: under it, a spur would have no room)
      for (const hw of yield* this._highwaysNear(x0, z0, x1, z1, HWY_NEAR)) {
        if (hw.id === (a.skip || b.skip)) continue;
        if (hw.box[0] <= x1 && hw.box[2] >= x0 && hw.box[1] <= z1 && hw.box[3] >= z0) roads.push(hw);
      }
      yield;
    }

    // ── The grid ──
    const nx = Math.ceil((x1 - x0) / GRID) + 1;
    const nz = Math.ceil((z1 - z0) / GRID) + 1;
    const N = nx * nz;
    const hg = new Float32Array(N); // the lie of the land
    const extra = new Float32Array(N); // what each metre through a point costs, over the metre
    const blocked = new Uint8Array(N);
    const w = gen.water;
    for (let j = 0; j < nz; j++) {
      const z = z0 + j * GRID;
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * GRID;
        const k = j * nx + i;
        hg[k] = gen.broadHeight(x, z, 0);
        w.probe(x, z);
        if ((w.kind === 'lake' || w.kind === 'pond' || w.kind === 'sea') && w.edge < LAKE_KEEP) blocked[k] = 1;
        else if (w.edge < 0) extra[k] += w.kind === 'river' ? RIVER_COST : STREAM_COST;
        if (k % POINTS_A_STEP === POINTS_A_STEP - 1) yield;
      }
    }
    const nodeX = (i) => x0 + i * GRID;
    const nodeZ = (j) => z0 + j * GRID;
    const range = (a0, a1, b0, b1) => [Math.max(0, Math.floor((a0 - x0) / GRID)), Math.min(nx - 1, Math.ceil((a1 - x0) / GRID)), Math.max(0, Math.floor((b0 - z0) / GRID)), Math.min(nz - 1, Math.ceil((b1 - z0) / GRID))];
    // (a highway's grid is coarse, and its curve cuts the corners of it)
    const m = WIDE + KEEP + (highway ? 0.3 * GRID : 0);
    for (const s of shapes) {
      let r;
      if (s.site) r = range(s.site.box[0] - m, s.site.box[2] + m, s.site.box[1] - m, s.site.box[3] + m);
      else if (s.box) r = range(s.box[0] - m, s.box[2] + m, s.box[1] - m, s.box[3] + m);
      else r = range(s.x - s.r - m, s.x + s.r + m, s.z - s.r - m, s.z + s.r + m);
      const [i0, i1, j0, j1] = r;
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = j * nx + i;
          if (blocked[k]) continue;
          if (inShape(s, nodeX(i), nodeZ(j), m)) blocked[k] = 1;
        }
      }
      yield;
    }
    for (const road of roads) {
      const keep = 2 * WIDE + KEEP + 4;
      for (let q = 0; q < road.n; q += 2) {
        const rx = road.x[q];
        const rz = road.z[q];
        if (rx < x0 - keep || rx > x1 + keep || rz < z0 - keep || rz > z1 + keep) continue;
        if (a.site && !a.lead && Math.hypot(rx - a.x, rz - a.z) < SPUR_GATE_FREE) continue;
        const [i0, i1, j0, j1] = range(rx - keep, rx + keep, rz - keep, rz + keep);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(nodeX(i) - rx, nodeZ(j) - rz) <= keep) blocked[j * nx + i] = 1;
      }
      yield;
    }
    // the railway: crossed on the level where its rail is low, gone round elsewhere
    for (const line of lines) {
      for (let q = 0; q < line.n; q++) {
        if (q % 200 === 199) yield;
        const lx = line.x[q];
        const lz = line.z[q];
        if (lx < x0 - 20 || lx > x1 + 20 || lz < z0 - 20 || lz > z1 + 20) continue;
        const up = line.h[q] - line.g[q];
        const reach = railReach(line, q) + WIDE + 1;
        const [i0, i1, j0, j1] = range(lx - reach, lx + reach, lz - reach, lz + reach);
        for (let j = j0; j <= j1; j++) {
          for (let i = i0; i <= i1; i++) {
            if (Math.hypot(nodeX(i) - lx, nodeZ(j) - lz) > reach) continue;
            const k = j * nx + i;
            if (up > CROSS_UP) blocked[k] = 1;
            else extra[k] = Math.max(extra[k], RAIL_COST);
          }
        }
      }
      for (const st of line.stations) {
        if (st === A || st === B) continue; // (the one a spur comes to)
        const [i0, i1, j0, j1] = range(st.box[0] - m, st.box[2] + m, st.box[1] - m, st.box[3] + m);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (onPlan(st, nodeX(i), nodeZ(j), m)) blocked[j * nx + i] = 1;
      }
      yield;
    }
    // keeping off what's in the way by a little more costs less, so the way
    // found doesn't hug it and can be eased into a smooth curve
    {
      const near = new Uint8Array(N).fill(HUG);
      for (let k = 0; k < N; k++) if (blocked[k]) near[k] = 0;
      for (let pass = 0; pass < HUG; pass++) {
        for (let j = 0; j < nz; j++) {
          for (let i = 0; i < nx; i++) {
            const k = j * nx + i;
            let d = near[k];
            if (i > 0) d = Math.min(d, near[k - 1] + 1);
            if (i < nx - 1) d = Math.min(d, near[k + 1] + 1);
            if (j > 0) d = Math.min(d, near[k - nx] + 1);
            if (j < nz - 1) d = Math.min(d, near[k + nx] + 1);
            near[k] = d;
          }
        }
      }
      for (let k = 0; k < N; k++) if (!blocked[k] && near[k] < HUG) extra[k] += (HUG_COST * (HUG - near[k])) / HUG;
      yield;
    }
    yield;
    // a hillside across the way costs: the road would need a bank down one side
    for (let j = 1; j < nz - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        const sx = (hg[k + 1] - hg[k - 1]) / (2 * GRID);
        const sz = (hg[k + nx] - hg[k - nx]) / (2 * GRID);
        const s = Math.hypot(sx, sz);
        if (s > SLOPE_FROM) extra[k] += (s - SLOPE_FROM) * SLOPE_COST * 10;
      }
    }
    yield;

    // ── The least costly way between the gates ──
    const snap = (p) => {
      const i = Math.round((p.x - x0) / GRID);
      const j = Math.round((p.z - z0) / GRID);
      return j * nx + i;
    };
    // (a highway's ends are looked for among the cells near them: the grid
    // is coarse, and the gate's own town may take the nearest)
    const freeNear = (p) => {
      const k0 = snap(p);
      if (!highway || !blocked[k0]) return k0;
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
      return best < 0 ? k0 : best;
    };
    const from = freeNear(pa);
    const to = freeNear(pb);
    // (a highway's lead ends on a point of the grid, so that the way found
    // goes on from where the lead stops)
    if (highway) {
      if (a.lead) {
        pa.x = nodeX(from % nx);
        pa.z = nodeZ(Math.floor(from / nx));
      }
      if (b.lead) {
        pb.x = nodeX(to % nx);
        pb.z = nodeZ(Math.floor(to / nx));
      }
    }
    if (blocked[from] || blocked[to]) return null;
    const path = yield* astar(
      { nx, nz, hg, extra, blocked },
      from,
      to,
      // (a lead is the way it sets out, however it came to end where it does)
      a.lead ? Math.atan2(pa.z - gA.z, pa.x - gA.x) : Math.atan2(gA.az, gA.ax),
      b.lead ? Math.atan2(gB.z - pb.z, gB.x - pb.x) : Math.atan2(-gB.az, -gB.ax),
      { ...PATH, grid: GRID, grade: profile.pathGrade ?? GRADE, turnCost: profile.turnCost, turnMost: profile.turnMost, fan: profile.fan },
    );
    if (!path) return null;

    // ── A smooth curve through it ──
    const way = [[gA.x, gA.z]];
    if (a.lead) way.push([pa.x, pa.z]);
    for (let q = 1; q < path.length - 1; q++) way.push([nodeX(path[q] % nx), nodeZ(Math.floor(path[q] / nx))]);
    if (b.lead) way.push([pb.x, pb.z]);
    way.push([gB.x, gB.z]);
    const pts = resampleOpen(way, highway ? 24 : 9);
    let curve = null;
    // (the gates' own towns don't count near the gates, where the grid lets them in)
    const free = (x, z) => {
      const i = Math.round((x - x0) / GRID);
      const j = Math.round((z - z0) / GRID);
      return i >= 0 && j >= 0 && i < nx && j < nz && !blocked[j * nx + i];
    };
    for (let round = 0; round <= SMOOTH[1]; round++) {
      smooth(pts, SMOOTH[0], free);
      yield;
      curve = sampleCurve(pts, DS);
      if (tightest(curve, Math.ceil(GATE_BEND / DS)) >= MIN_RADIUS && tightest(curve) >= MIN_RADIUS / 2) break;
      curve = null;
    }
    yield;
    if (!curve || (curve.n - 1) * curve.ds > DETOUR[0] * Math.hypot(gB.x - gA.x, gB.z - gA.z) + DETOUR[1]) return null;
    // none of it may stray onto what the grid kept it off (the gates and
    // their leads are allowed in by their own towns)
    {
      const { n, x, z } = curve;
      const leadA = Math.ceil(((a.lead || 0) + GATE_KEEP) / curve.ds);
      const leadB = Math.ceil(((b.lead || 0) + GATE_KEEP) / curve.ds);
      for (let i = 0; i < n; i++) {
        const nearEnd = i < leadA || i > n - 1 - leadB;
        for (const s of shapes) {
          if (nearEnd && s.site && (s.site === A || s.site === B)) continue;
          if (inShape(s, x[i], z[i], WIDE + 1)) return null;
        }
      }
    }
    yield;

    // a highway goes over the roads it meets: they are all found first
    let under = [];
    if (highway) {
      const want = new Set();
      for (let i = 0; i < curve.n; i += 8) for (const c of this._candidates(curve.x[i], curve.z[i], curve.x[i], curve.z[i])) want.add(c.join(':'));
      const links = [...want].map((k) => {
        const [ci, cj, d] = k.split(':');
        return [Number(ci), Number(cj), d];
      });
      for (const [ci, cj, d] of links) while (this.patient && this.peek(ci, cj, d) === undefined) yield WAIT;
      under = links.map(([ci, cj, d]) => this.link(ci, cj, d)).filter(Boolean);
      yield;
    }

    // ── How high it runs ──
    const { n, ds, x, z } = curve;
    const g = new Float64Array(n);
    const gl = new Float64Array(n);
    const gr = new Float64Array(n);
    const wet = new Uint8Array(n);
    const cross = new Uint8Array(n);
    const floor = new Float64Array(n);
    const pin = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      let tx = x[b] - x[a];
      let tz = z[b] - z[a];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      // (looking along the way (tx, tz), the right hand is (-tz, tx))
      gr[i] = gen.height(x[i] - tz * WIDE * 0.85, z[i] + tx * WIDE * 0.85);
      gl[i] = gen.height(x[i] + tz * WIDE * 0.85, z[i] - tx * WIDE * 0.85);
      const hc = gen.height(x[i], z[i]);
      const level = w.region > 0.5 ? w.level : -Infinity;
      g[i] = hc;
      const water = level > hc + 0.02 ? level : -Infinity;
      wet[i] = water > -Infinity ? 1 : 0;
      floor[i] = Math.max(hc, gl[i], gr[i]) + BED;
      if (wet[i]) floor[i] = Math.max(floor[i], water + CLEAR);
      if (i % 12 === 11) yield;
    }
    // over the railway, at the top of its rail (a highway, over it)
    for (const line of lines) {
      for (let i = 0; i < n; i++) {
        if (!railNearest(line, x[i], z[i], _r) || _r.d > railReach(line, _r.i) * 0.5 + 1.2) continue;
        if (highway) {
          floor[i] = Math.max(floor[i], line.h[_r.i] + OVER);
          continue;
        }
        cross[i] = 1;
        pin[i] = 1;
        floor[i] = line.h[_r.i] - 0.02;
      }
      yield;
    }
    // ...and over the roads, wherever it meets one (for a long way, if they
    // run side by side: then it is a viaduct over the road)
    if (highway) {
      for (let i = 0; i < n; i++) {
        for (const road of under) {
          if (!nearest(road, x[i], z[i], _r) || _r.d > 2 * WIDE + 3) continue;
          floor[i] = Math.max(floor[i], topAt(road, _r) + OVER);
        }
        if (i % 40 === 39) yield;
      }
    }
    // the ends meet their gates (an end that isn't one is as high as the
    // ground at it: the road has only to come up to it)
    floor[0] = gA.h ?? floor[0];
    floor[n - 1] = gB.h ?? floor[n - 1];
    // (a highway's ends stand where they come to: a spur is made to meet them)
    pin[0] = highway && gA.h === undefined ? 0 : 1;
    pin[n - 1] = highway && gB.h === undefined ? 0 : 1;
    // steeper for a short way out of a gate and up to a level crossing
    const steep = new Float64Array(n).fill(GRADE);
    const ramp = Math.ceil(RAMP[0] / ds);
    for (let i = 0; i < n; i++) {
      if (i < ramp || i >= n - 1 - ramp) steep[i] = RAMP[1];
      if (pin[i] && i > 0 && i < n - 1) for (let o = -ramp; o < ramp; o++) if (i + o >= 0 && i + o < n) steep[i + o] = Math.max(steep[i + o], RAMP[1]);
    }
    let h = envelope(floor, ds, GRADE, steep);
    // round off the tops and bottoms of the grades, but not up to the ends
    // or the railway, which stay where they are
    const soft = smoothOpen(h, SOFT);
    let since = SOFT + 1;
    const nearPin = new Uint8Array(n);
    for (let i = 0; i < n; i++) since = pin[i] ? 0 : since + 1, (nearPin[i] = since <= SOFT ? 1 : 0);
    since = SOFT + 1;
    for (let i = n - 1; i >= 0; i--) since = pin[i] ? 0 : since + 1, (nearPin[i] |= since <= SOFT ? 1 : 0);
    for (let i = 0; i < n; i++) if (!nearPin[i]) floor[i] = Math.max(soft[i], floor[i]);
    h = envelope(floor, ds, GRADE, steep);
    for (let i = 0; i < n; i++) if (pin[i] && h[i] > floor[i] + 0.05) return null;

    // ── Whether it is worth building ──
    let high = 0;
    let bridges = 0;
    let wetN = 0;
    for (let i = 0; i < n; i++) {
      const up = h[i] - g[i];
      if (up > high) high = up;
      if (up > BRIDGE_FROM) bridges++;
      wetN += wet[i];
    }
    if (high > BRIDGE_MOST || bridges > BRIDGE_SHARE * n || wetN > WET_SHARE * n) return null;
    yield;
    // lifted clear of the ground where it would come up through the top: by
    // a few centimetres here and there, after it's judged worth building, so
    // that a road on the edge of having too much bridge doesn't come and go
    h = yield* closerSteps(gen, curve, floor, h, pin, steep, GRADE);

    // ── Writing it down ──
    const road = {
      ...meta,
      n,
      ds,
      length: (n - 1) * ds,
      x,
      z,
      h,
      g,
      gl,
      gr,
      wet,
      cross,
      high,
      box: null,
    };
    road.box = boxOf(road);
    road.index = indexOf(road);
    return road;
  }
}

// Where a road's way over the land begins or ends: its end, or, for an end
// with a lead, the far end of the lead.
const endOf = (e) => (e.lead ? { x: e.x + e.ax * e.lead, z: e.z + e.az * e.lead } : e);

// Whether the segment from (ax, az) to (bx, bz) comes within a rectangle.
function segBox(ax, az, bx, bz, x0, z0, x1, z1) {
  let t0 = 0;
  let t1 = 1;
  for (const [a, d, lo, hi] of [[ax, bx - ax, x0, x1], [az, bz - az, z0, z1]]) {
    if (Math.abs(d) < 1e-9) {
      if (a < lo || a > hi) return false;
      continue;
    }
    const u = (lo - a) / d;
    const v = (hi - a) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 > t1) return false;
  }
  return true;
}

// Whether a town is lived in, and kept up (a paved road goes there).
const lived = (t) => !KINDS[t.kind].abandoned && KINDS[t.kind].style !== 'creepy';

// Whether (x, z) is within m of a shape ({ box }, { site, rects }, { x, z, r }).
function inShape(s, x, z, m) {
  if (s.site) return onPlan(s.site, x, z, m, s.rects);
  if (s.box) return x >= s.box[0] - m && x <= s.box[2] + m && z >= s.box[1] - m && z <= s.box[3] + m;
  return Math.hypot(x - s.x, z - s.z) < s.r + m;
}

// How far out (m) from its middle the railway takes up the ground at sample
// q: to the foot of its bank, or the feet of its trestle (railway/track.js).
function railReach(line, q) {
  const up = line.h[q] - line.g[q];
  if (up > 4) return 1.3 + 0.14 * up;
  return Math.min(9, 1.25 + Math.max(0.15, up - 0.2) * 1.5);
}

// ── Surveying, by hand ───────────────────────────────────────────────────────

// The highest ground under the lanes, right across them, at (x, z) on a
// road running (tx, tz) (a unit vector).
function groundAcross(gen, x, z, tx, tz) {
  let hi = -Infinity;
  for (let k = 0; k < LOOK.across; k++) {
    const off = HALF * ((2 * k) / (LOOK.across - 1) - 1);
    hi = Math.max(hi, gen.height(x - tz * off, z + tx * off));
  }
  return hi;
}

// A closer look at the ground under a road's top. The heights `h` of a way
// ({ n, ds, x, z }) were made by envelope() from `floor`, which looked at the
// ground at each sample, in the middle and either side of it; but the top is
// level across and runs straight from one sample to the next, so a hump
// across the lanes, or between two samples, can still come up through it.
// -> the heights lifted BED clear of that too, as envelope() would make them
// (with `steep`), or h as it was if that would lift a pinned sample (pin[i]:
// a gate, a crossing's rail), which stay where they are. Next to one, the
// ground isn't looked at between the samples: by a gate that stretch is
// under the round where the roads meet, and by a crossing it's the
// railway's ground.
function closer(gen, way, floor, h, pin, steep = null) {
  const steps = closerSteps(gen, way, floor, h, pin, steep);
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}
// ...as a generator, for a survey run a little at a time: it yields every
// few dozen heights it asks of the land.
function* closerSteps(gen, way, floor, h, pin, steep = null, grade = GRADE) {
  const { n, ds, x, z } = way;
  const lift = Float64Array.from(floor);
  let more = false;
  const raise = (i, by) => {
    lift[i] += by;
    more = true;
  };
  for (let i = 0; i < n; i++) {
    if (pin[i]) continue;
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const l = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1;
    const short = groundAcross(gen, x[i], z[i], (x[b] - x[a]) / l, (z[b] - z[a]) / l) + BED - lift[i];
    if (short > 0) raise(i, short);
    if (i % 3 === 2) yield;
  }
  for (let i = 0; i < n - 1; i++) {
    if (pin[i] || pin[i + 1]) continue;
    const l = Math.hypot(x[i + 1] - x[i], z[i + 1] - z[i]) || 1;
    for (let q = 1; q <= LOOK.between; q++) {
      const f = q / (LOOK.between + 1);
      const want = groundAcross(gen, x[i] + (x[i + 1] - x[i]) * f, z[i] + (z[i + 1] - z[i]) * f, (x[i + 1] - x[i]) / l, (z[i + 1] - z[i]) / l) + BED;
      const short = want - (lift[i] * (1 - f) + lift[i + 1] * f);
      if (short <= 0) continue;
      raise(i, short);
      raise(i + 1, short);
    }
    yield;
  }
  if (!more) return h;
  const out = envelope(lift, ds, grade, steep);
  for (let i = 0; i < n; i++) if (pin[i] && out[i] > h[i] + 1e-9) return h;
  return out;
}

function boxOf(road) {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < road.n; i++) {
    x0 = Math.min(x0, road.x[i]);
    z0 = Math.min(z0, road.z[i]);
    x1 = Math.max(x1, road.x[i]);
    z1 = Math.max(z1, road.z[i]);
  }
  const pad = 20;
  return [x0 - pad, z0 - pad, x1 + pad, z1 + pad];
}

// ── How far a point is from a road ───────────────────────────────────────────
// A grid of the stretches between samples, so that "how far is (x, z) from
// the road" is a handful of sums, not a walk along it.
const INDEX = 32; // m
export const REACH = 18; // m: the furthest from the road that nearest() answers

function indexOf(road) {
  const cells = new Map();
  const { n, x, z } = road;
  for (let i = 0; i < n - 1; i++) {
    const j = i + 1;
    const gx0 = Math.floor((Math.min(x[i], x[j]) - REACH) / INDEX);
    const gx1 = Math.floor((Math.max(x[i], x[j]) + REACH) / INDEX);
    const gz0 = Math.floor((Math.min(z[i], z[j]) - REACH) / INDEX);
    const gz1 = Math.floor((Math.max(z[i], z[j]) + REACH) / INDEX);
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const k = gx * 100003 + gz;
        let list = cells.get(k);
        if (!list) cells.set(k, (list = []));
        list.push(i);
      }
    }
  }
  return cells;
}

// The nearest point on a road to (x, z), if within REACH. Fills out.d (m),
// out.s (how far along), out.i (the sample before it), out.t (how far on to
// the next, 0..1), out.side (1 to the right of the way along, -1 to the
// left) and returns true.
export function nearest(road, x, z, out) {
  if (x < road.box[0] || x > road.box[2] || z < road.box[1] || z > road.box[3]) return false;
  const list = road.index.get(Math.floor(x / INDEX) * 100003 + Math.floor(z / INDEX));
  if (!list) return false;
  let best = Infinity;
  for (const i of list) {
    const ax = road.x[i];
    const az = road.z[i];
    const ex = road.x[i + 1] - ax;
    const ez = road.z[i + 1] - az;
    const l2 = ex * ex + ez * ez;
    let t = l2 > 1e-9 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - (ax + ex * t);
    const dz = z - (az + ez * t);
    const d = Math.hypot(dx, dz);
    if (d < best) {
      best = d;
      out.d = d;
      out.i = i;
      out.t = t;
      out.s = (i + t) * road.ds;
      // (looking along (ex, ez), the right hand is (-ez, ex))
      out.side = dz * ex - dx * ez > 0 ? 1 : -1;
    }
  }
  return best <= REACH;
}

// The top of the road at the point nearest() found (m).
export const topAt = (road, at) => road.h[at.i] + (road.h[at.i + 1] - road.h[at.i]) * at.t;

// fn(i, d) for each sample i of the road within r of (x, z), d its distance.
export function samplesNear(road, x, z, r, fn) {
  if (x + r < road.box[0] || x - r > road.box[2] || z + r < road.box[1] || z - r > road.box[3]) return;
  const seen = new Set();
  for (let gz = Math.floor((z - r) / INDEX); gz <= Math.floor((z + r) / INDEX); gz++) {
    for (let gx = Math.floor((x - r) / INDEX); gx <= Math.floor((x + r) / INDEX); gx++) {
      const list = road.index.get(gx * 100003 + gz);
      if (!list) continue;
      for (const i of list) {
        for (const k of [i, i + 1]) {
          if (seen.has(k)) continue;
          seen.add(k);
          const d = Math.hypot(road.x[k] - x, road.z[k] - z);
          if (d <= r) fn(k, d);
        }
      }
    }
  }
}

// The roads, as something to keep clear of (world/claims.ts), for what's
// grown after them: a box holds one if a road runs within `near` m of it.
// The roads there are surveyed then and there if they haven't been (dear: so
// ask ready() first, which says whether they have and sends for them if not).
export const roadsNear = (roads, near) => ({
  holds(x0, z0, x1, z1) {
    for (const road of roads.within(x0 - near, z0 - near, x1 + near, z1 + near)) {
      for (let i = 0; i < road.n; i++) if (road.x[i] >= x0 - near && road.x[i] <= x1 + near && road.z[i] >= z0 - near && road.z[i] <= z1 + near) return true;
    }
    return false;
  },
  ready: (x0, z0, x1, z1) => roads.allKnown(x0 - near, z0 - near, x1 + near, z1 + near),
});
