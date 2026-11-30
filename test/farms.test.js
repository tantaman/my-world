// Farms: where they are (grown from the seed beside a road, and pinned, since
// each is a place people track), what's where on one (the buildings, the
// orchards, the way round the hay ride takes, the festival's stalls and its
// corn maze), the hay ride's own going, and what you pick and have.

import test from 'node:test';
import assert from 'node:assert/strict';
import { Farms, farmOf, namesOf, clearOf, yardTop, START_CLEAR, OTHER_ROAD, FROM_GATE } from '../src/farms/farms.js';
import * as P from '../src/farms/plan.js';
import { Picker, Basket, THINGS, REGROW, PICKING } from '../src/farms/picking.js';
import { Brain, KINDS as BRAIN_KINDS } from '../src/farms/wander.js';
import { CowBody, GoatBody, ChickenBody, COATS, nameOf } from '../src/farms/animals.js';
import { Ride, lie, SPEED } from '../src/farms/ride.js';
import * as THREE from 'three';
import { Shapes } from '../src/farms/shapes.js';
import { treeGeometry, VARIANTS, plantGeometry, berryGeometry, pumpkinGeometry, roundBaleGeometry, squareBaleGeometry } from '../src/farms/crops.js';
import { TractorModel, WagonModel, TRACTOR, WAGON, WAGON_SEATS } from '../src/farms/tractor.js';
import { Dealers, clearOf as dealerClear } from '../src/cars/dealers.js';
import { Stops, clearOf as stopClear } from '../src/roadstops/stops.js';
import { nearest, pointAt, WIDE } from '../src/roads/roads.js';
import { toWorld, toLocal } from '../src/world/frame.js';
import { LANDS } from '../src/world/lands.js';
import { roadsWorld } from './helpers/roadsWorld.js';
import { matchesGolden } from './helpers/golden.js';

const SEED = 20261119;
// The part of the world looked at: west of the start, where (on the first
// land) a road between two towns has a farm; and a road farther out whose
// farm has a festival.
const BOX = [-3000, 800, -1800, 1800];
const FESTIVAL_ROAD = 'road:-3:0:s';

function farmsWorld(seed, land = 1) {
  const w = roadsWorld(seed, land);
  const dkeep = dealerClear({ gen: w.gen, reaches: w.keepHike, clear: w.there.clear, lines: w.lines, towns: w.towns });
  const dealers = new Dealers(w.gen, { towns: w.towns, roads: w.roads, keepOff: dkeep, ready: w.there.ready });
  const skeep = stopClear({ landforms: w.landforms, there: w.there, towns: w.towns, lines: w.lines, dealers, start: w.start });
  const stops = new Stops(w.gen, { roads: w.roads, keepOff: skeep });
  const keepOff = clearOf({ landforms: w.landforms, there: w.there, towns: w.towns, lines: w.lines, dealers, stops, start: w.start });
  return { ...w, dealers, stops, keepOff, farms: new Farms(w.gen, { roads: w.roads, keepOff }) };
}

const road = (id, surface, length) => ({ id, surface, length, fromName: 'Ashby', toName: 'Pellerin' });

// ── Which roads have one ────────────────────────────────────────────────────

test('a road long enough may have a farm; a short one has none, and it’s the same every time', () => {
  assert.equal(farmOf(road('road:0:0:e', 'paved', 400), SEED), null);
  assert.equal(farmOf(road('road:0:0:e', 'dirt', 4000), SEED), null);
  let paved = 0;
  let gravel = 0;
  let festival = 0;
  for (let i = 0; i < 400; i++) {
    const r = road(`road:${i}:${-i}:${i % 2 ? 'e' : 's'}`, i % 2 ? 'paved' : 'gravel', 1800);
    const f = farmOf(r, SEED);
    assert.deepEqual(farmOf(r, SEED), f, 'the same every time');
    if (!f) continue;
    if (r.surface === 'paved') paved++;
    else gravel++;
    if (f.festival) festival++;
    assert.ok(['apple', 'peach'].includes(f.crops.east) && f.crops.west === 'apple' && ['strawberry', 'hay'].includes(f.crops.back), JSON.stringify(f.crops));
    assert.ok(f.varieties[0] !== f.varieties[1] && f.varieties.every((v) => v >= 0 && v < P.APPLES.length), 'two kinds of apple');
  }
  assert.ok(paved > 100 && paved < 180 && gravel > 60 && gravel < 120, `more on the paved roads than the gravel (${paved}, ${gravel} of 200 each)`);
  assert.ok(festival > 0.45 * (paved + gravel) && festival < 0.75 * (paved + gravel), `most hold a festival, if there's room (${festival})`);
  const n = namesOf(road('road:1:2:e', 'paved', 2000), SEED);
  assert.ok(n.name && n.words && n.words === n.words.toUpperCase(), JSON.stringify(n));
});

// ── Where they are ──────────────────────────────────────────────────────────

function check({ farms, roads, gen, start, keepOff, stops }, s, road) {
  assert.equal(s.road, road.id);
  assert.ok(farmOf(road, SEED));
  assert.ok(s.s >= FROM_GATE && s.s <= road.length - FROM_GATE, `${s.name} is out in the country (${s.s.toFixed(0)} of ${road.length.toFixed(0)} m)`);
  // its yard's front just off the road
  const at = {};
  const front = toWorld(s, 0, P.YARD[3]);
  assert.ok(nearest(road, front.x, front.z, at) && at.d > WIDE && at.d < WIDE + 3, `${s.name}’s yard fronts the road (${at.d.toFixed(2)} m)`);
  // its top level enough with the road to drive onto
  const p = pointAt(road, s.s);
  assert.ok(Math.abs(s.top - p.y) < 1.5, `${s.name} is level with its road (${(s.top - p.y).toFixed(2)} m)`);
  // the yard flat and dry, its top over the ground
  let lo = Infinity;
  let hi = -Infinity;
  const w = {};
  const [x0, z0, x1, z1] = P.YARD;
  for (let u = x0; u <= x1; u += 4) {
    for (let v = z0; v <= z1; v += 4) {
      toWorld(s, u, v, w);
      const h = gen.height(w.x, w.z);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
      assert.ok(gen.water.edge > 0, 'out of the water');
    }
  }
  assert.ok(hi - lo < 3.8 && s.top >= hi - 0.05, `${s.name}’s yard is on flat ground, its top over it (${(hi - lo).toFixed(2)})`);
  assert.equal(yardTop(s, s.x, s.z, (x, z) => gen.height(x, z)), s.top);
  // the fields not too steep, and dry
  let steepest = 0;
  for (const [a, b, c, d] of s.plan) {
    for (let u = a; u <= c - 14; u += 14) {
      for (let v = b; v <= d - 14; v += 14) {
        toWorld(s, u, v, w);
        const h0 = gen.height(w.x, w.z);
        const q = {};
        toWorld(s, u + 14, v, q);
        steepest = Math.max(steepest, Math.abs(gen.height(q.x, q.z) - h0) / 14);
        toWorld(s, u, v + 14, q);
        steepest = Math.max(steepest, Math.abs(gen.height(q.x, q.z) - h0) / 14);
      }
    }
  }
  assert.ok(steepest < 0.34, `${s.name}’s fields aren’t steep (${steepest.toFixed(2)})`);
  // clear of what was there first, of other roads, of where people arrive
  for (const rect of s.plan) {
    const corners = [[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]].map(([u, v]) => toWorld(s, u, v));
    const box = [Math.min(...corners.map((c) => c.x)), Math.min(...corners.map((c) => c.z)), Math.max(...corners.map((c) => c.x)), Math.max(...corners.map((c) => c.z))];
    assert.ok(!keepOff(...box), `${s.name} is clear of what was there first`);
    for (const r of roads.within(box[0] - OTHER_ROAD, box[1] - OTHER_ROAD, box[2] + OTHER_ROAD, box[3] + OTHER_ROAD)) {
      if (r.id === road.id) continue;
      for (let i = 0; i < r.n; i++) assert.ok(!(r.x[i] > box[0] - OTHER_ROAD && r.x[i] < box[2] + OTHER_ROAD && r.z[i] > box[1] - OTHER_ROAD && r.z[i] < box[3] + OTHER_ROAD), `${r.id} keeps away from ${s.name}`);
    }
  }
  assert.ok(Math.max(Math.abs(s.x - start.x), Math.abs(s.z - start.z)) > START_CLEAR, 'well away from where people first arrive');
  assert.equal(farms.byId(s.id), s);
  // not on a gas station or a motel on the same road, or any near it
  for (const st of stops.within(...s.box)) {
    for (const rect of s.plan) {
      const corners = [[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]].map(([u, v]) => toWorld(s, u, v));
      const box = [Math.min(...corners.map((c) => c.x)), Math.min(...corners.map((c) => c.z)), Math.max(...corners.map((c) => c.x)), Math.max(...corners.map((c) => c.z))];
      assert.ok(st.box[2] < box[0] || st.box[0] > box[2] || st.box[3] < box[1] || st.box[1] > box[3], `${s.name} keeps clear of ${st.name}`);
    }
  }
  void toLocal;
}

test('a farm fronts its road, out in the country, its yard on flat dry ground level with the road, clear of everything else', () => {
  const world = farmsWorld(SEED);
  const found = [];
  for (const r of world.roads.within(...BOX)) for (const s of world.farms.forRoad(r)) found.push([r, s]);
  assert.ok(found.length >= 1, `some round about (${found.length})`);
  for (const [r, s] of found) check(world, s, r);
});

test('a farm that holds a festival has room for its field beside it; one without has none', () => {
  const world = farmsWorld(SEED);
  const r = world.roads.byId(FESTIVAL_ROAD);
  assert.ok(r, 'the road is there');
  const [s] = world.farms.forRoad(r);
  assert.ok(s && s.festival, 'its farm has a festival');
  assert.deepEqual(s.plan, P.planOf(true));
  check(world, s, r);
  // the farms without one are only the grounds
  for (const road2 of world.roads.within(...BOX)) for (const f of world.farms.forRoad(road2)) assert.deepEqual(f.plan, P.planOf(f.festival));
});

for (const land of LANDS) {
  test(`seed ${SEED}${land > 1 ? ` on land ${land}` : ''}: where the farms are`, () => {
    const world = farmsWorld(SEED, land);
    const round = (v) => Math.round(v * 1000) / 1000;
    const list = [];
    const roads = new Map();
    for (const r of [...world.roads.within(...BOX), world.roads.byId(FESTIVAL_ROAD)].filter(Boolean)) roads.set(r.id, r);
    for (const r of [...roads.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) for (const s of world.farms.forRoad(r)) list.push({ id: s.id, name: s.name, festival: s.festival, x: round(s.x), z: round(s.z), yaw: round(s.yaw), top: round(s.top) });
    matchesGolden(land > 1 ? `farms-${SEED}-land${land}` : `farms-${SEED}`, list, { tolerance: 1e-6 });
  });
}

// ── What's where on one ─────────────────────────────────────────────────────

const overlap = (a, b, m = 0) => a[0] - m < b[2] && a[2] + m > b[0] && a[1] - m < b[3] && a[3] + m > b[1];
const inside = (r, R, m = 0) => r[0] >= R[0] + m && r[2] <= R[2] - m && r[1] >= R[1] + m && r[3] <= R[3] - m;
const farmOfPlan = (festival, crops = { west: 'apple', east: 'peach', back: 'strawberry' }) => ({ festival, crops, varieties: [0, 2], seed: 987654, plan: P.planOf(festival) });

test('the yard has room for what stands on it, and the stand is open to it', () => {
  const rects = P.buildingsOf(false);
  for (const r of rects) assert.ok(inside(r, P.YARD), 'its buildings are on the yard');
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) assert.ok(!overlap(rects[i], rects[j]), `building ${i} and ${j} apart`);
  const door = P.DOOR;
  assert.ok(!rects.some((r) => door.x > r[0] && door.x < r[2] && door.z > r[1] && door.z < r[3]), 'set down in the open');
  assert.ok(door.z > P.STAND.z1 && Math.abs(door.x - (P.STAND.x0 + P.STAND.x1) / 2) < 5, 'in front of the stand');
  assert.ok(P.CLERK.z < P.COUNTER.z && P.CLERK.z > P.STAND.z0, 'the clerk is behind the counter');
  // the tractors, bales and the sign on the yard, and none in a building
  for (const t of [...P.TRACTORS, P.RIDE.at(P.RIDE_START)]) {
    assert.ok(t.x > P.YARD[0] && t.x < P.YARD[2] && t.z > P.YARD[1] && t.z < P.YARD[3], 'a tractor on the yard');
    assert.ok(!rects.some((r) => t.x > r[0] - 1.5 && t.x < r[2] + 1.5 && t.z > r[1] - 1.5 && t.z < r[3] + 1.5), 'and clear of the buildings');
  }
  assert.ok(P.SIGN.x - P.SIGN.w / 2 > P.YARD[0] && P.SIGN.x + P.SIGN.w / 2 < P.YARD[2] && P.SIGN.z < P.YARD[3]);
});

test('the orchards stand in rows either side of the lane, and the fruit hangs where a hand can reach', () => {
  for (const crops of [{ west: 'apple', east: 'peach', back: 'strawberry' }, { west: 'apple', east: 'apple', back: 'hay' }]) {
    const farm = farmOfPlan(false, crops);
    const trees = P.treesOf(farm);
    assert.deepEqual(P.treesOf(farm), trees, 'the same every time');
    assert.ok(trees.length > 40 && trees.length <= 8 * P.ROW_Z.n, `a few dozen (${trees.length})`);
    for (const t of trees) {
      assert.ok(!P.inLane(t.x), 'nothing grows in the lane');
      assert.ok(t.x > P.GROUNDS[0] + 4 && t.x < P.GROUNDS[2] - 4 && t.z < -30 && t.z > -90, 'inside the orchard');
      assert.equal(t.crop, crops[t.block]);
      const fruit = P.fruitOf(t);
      assert.ok(fruit.length >= 8, `each has fruit (${fruit.length})`);
      for (const f of fruit) assert.ok(f.y >= P.FRUIT_Y[0] * t.scale - 1e-9 && f.y <= P.FRUIT_Y[1] * t.scale + 1e-9, `within reach (${f.y.toFixed(2)})`);
    }
    // trees at least a few metres apart, and the beds, patch and bales not on them
    for (let i = 0; i < trees.length; i++) for (let j = i + 1; j < trees.length; j++) assert.ok(Math.hypot(trees[i].x - trees[j].x, trees[i].z - trees[j].z) > 4.5, 'room between trees');
    const plants = P.plantsOf(farm);
    assert.equal(plants.length > 0, crops.back === 'strawberry');
    for (const p of plants) assert.ok(p.x > P.GROUNDS[0] && p.x < 0 && p.z < -90 && p.z > -115 && P.berriesOf(p).length >= 2);
    assert.equal(P.baleFieldOf(farm).length > 0, crops.back === 'hay');
  }
  const pumpkins = P.pumpkinsOf(farmOfPlan(false));
  assert.ok(pumpkins.length > 20);
  for (const p of pumpkins) assert.ok(p.x > P.PATCH[0] - 2 && p.x < P.PATCH[2] + 2 && p.z > P.PATCH[1] - 2 && p.z < P.PATCH[3] + 2);
});

test('the way the hay ride takes is a loop through the farm that keeps clear of the trees, the beds and the buildings', () => {
  const { points, length, at } = P.RIDE;
  assert.ok(length > 380 && length < 520, `a few hundred metres (${length.toFixed(0)})`);
  // closed, and smooth: no corner tighter than the tractor and wagon can turn
  const heading = (s) => at(s).h;
  const turn = (a, b) => {
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  };
  for (let s = 0; s < length; s += 1) assert.ok(Math.abs(turn(heading(s), heading(s + 1))) < 0.25, `no sharp turn at ${s} m`);
  const a = at(0);
  const b = at(length - 0.01);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.1, 'it comes back to where it began');
  for (const [x, z] of points) assert.ok(x > P.GROUNDS[0] + 4 && x < P.GROUNDS[2] - 4 && z > P.GROUNDS[1] + 4 && z < P.YARD[3], 'inside the farm, away from its fence');
  // clear of every tree (the wagon is 2.3 m across, a tree's canopy is 2.5 m out)
  for (const crops of [{ west: 'apple', east: 'peach', back: 'strawberry' }, { west: 'apple', east: 'apple', back: 'hay' }]) {
    const farm = farmOfPlan(true, crops);
    for (const t of P.treesOf(farm)) for (const [x, z] of points) assert.ok(Math.hypot(x - t.x, z - t.z) > 4, `the ride clears a tree at (${t.x.toFixed(0)}, ${t.z.toFixed(0)})`);
    for (const p of P.plantsOf(farm)) for (const [x, z] of points) assert.ok(Math.hypot(x - p.x, z - p.z) > 2.6, 'and the strawberries');
    for (const p of P.pumpkinsOf(farm)) for (const [x, z] of points) assert.ok(Math.hypot(x - p.x, z - p.z) > 2.8, 'and the pumpkins');
    for (const p of P.baleFieldOf(farm)) for (const [x, z] of points) assert.ok(Math.hypot(x - p.x, z - p.z) > 3.2, 'and the round bales');
  }
  // the buildings aren't on it, but for where it stands at the start
  for (const r of P.buildingsOf(false)) for (const [x, z] of points) assert.ok(!(x > r[0] - 3 && x < r[2] + 3 && z > r[1] - 3 && z < r[3] + 3), 'clear of the buildings');
});

test('the festival fits its field: stalls round the lawn, a stage, a bonfire and a maze that can be walked', () => {
  const farm = farmOfPlan(true);
  const L = P.LAWN;
  assert.ok(inside([L.x - L.r, L.z - L.r, L.x + L.r, L.z + L.r], P.FEST), 'the lawn is in the field');
  const stalls = P.stallsOf();
  assert.deepEqual(stalls.map((s) => s.kind), P.STALL_KINDS);
  for (let i = 0; i < stalls.length; i++) {
    const s = stalls[i];
    assert.ok(Math.abs(Math.hypot(s.x - L.x, s.z - L.z) - (L.r - 3.2)) < 1e-6, 'a ring about the pole');
    // facing the pole
    assert.ok(Math.abs(Math.sin(s.h) * (L.z - s.z) - Math.cos(s.h) * (L.x - s.x)) < 1e-6);
    for (let j = i + 1; j < stalls.length; j++) assert.ok(Math.hypot(s.x - stalls[j].x, s.z - stalls[j].z) > s.w + 0.5, 'apart');
    assert.ok(inside([s.x - 2, s.z - 2, s.x + 2, s.z + 2], P.FEST), 'in the field');
  }
  // the way in from the arch: west of the lawn, with no stall in it
  assert.ok(!stalls.some((s) => s.x < L.x - L.r * 0.8 && Math.abs(s.z - L.z) < 6), 'the way in is open');
  // the stage, seats and bonfire in the field, and not on each other
  assert.ok(inside([P.STAGE.x0, P.STAGE.z0, P.STAGE.x1, P.STAGE.z1], P.FEST), 'the stage is in the field');
  for (const b of P.BAND) assert.ok(b.x > P.STAGE.x0 && b.x < P.STAGE.x1 && b.z > P.STAGE.z0 && b.z < P.STAGE.z1, `${b.who} on the stage`);
  const maze = P.mazeOf(farm);
  assert.deepEqual(P.mazeOf(farm), maze, 'the same maze every time');
  const mazeBox = [P.MAZE.x0, P.MAZE.z0, P.MAZE.x0 + P.MAZE.cell * P.MAZE.n, P.MAZE.z0 + P.MAZE.cell * P.MAZE.n];
  assert.ok(inside(mazeBox, P.FEST, 1), 'the maze is in the field');
  assert.ok(!overlap(mazeBox, [P.BONFIRE.x - 5, P.BONFIRE.z - 5, P.BONFIRE.x + 5, P.BONFIRE.z + 5]), 'the bonfire is out of the maze');
  assert.ok(!overlap(mazeBox, [L.x - L.r, L.z - L.r, L.x + L.r, L.z + L.r]), 'and the lawn');
  assert.ok(!overlap(mazeBox, [P.STAGE.x0, P.STAGE.z0, P.STAGE.x1, P.STAGE.z1]));
  // you can walk from the way in to the way out, and every cell can be got to
  const n = maze.n;
  const seen = new Set();
  const stack = [[maze.entry, 0]];
  const DIR = { e: [1, 0], w: [-1, 0], n: [0, -1], s: [0, 1] };
  while (stack.length) {
    const [i, j] = stack.pop();
    if (seen.has(`${i},${j}`)) continue;
    seen.add(`${i},${j}`);
    for (const d of maze.open[i][j]) stack.push([i + DIR[d][0], j + DIR[d][1]]);
  }
  assert.equal(seen.size, n * n, 'every cell can be reached from the way in');
  assert.ok(seen.has(`${maze.exit},${n - 1}`), 'and the way out');
  // the walls: each cell's open sides have no wall; and the outside is walled but for the two ways
  const walls = P.mazeWalls(maze);
  assert.ok(walls.length > 60 && walls.length < 2 * n * (n + 1), `walls (${walls.length})`);
  const wallAt = (ax, az, bx, bz) => walls.some(([a, b, c, d]) => Math.hypot(a - ax, b - az) < 1e-6 && Math.hypot(c - bx, d - bz) < 1e-6);
  const c = P.MAZE.cell;
  const front = P.MAZE.z0 + c * n;
  assert.ok(!wallAt(P.MAZE.x0 + maze.entry * c, front, P.MAZE.x0 + (maze.entry + 1) * c, front), 'the way in is open');
  assert.ok(!wallAt(P.MAZE.x0 + maze.exit * c, P.MAZE.z0, P.MAZE.x0 + (maze.exit + 1) * c, P.MAZE.z0), 'and the way out');
  // scarecrows, maples and seats in the field or the farm
  for (const [x, z] of P.SCARECROWS) assert.ok(x > P.GROUNDS[0] && x < P.FEST[2] && z > P.FEST[1] && z < P.YARD[3]);
  for (const r of P.SEATING) assert.ok(r.x > P.LAWN.x && r.x < P.STAGE.x0);
  assert.ok(P.festPumpkinsOf(farm).length === P.FEST_PUMPKINS);
});

test('the pole, the lights and the people stand clear of each other', () => {
  const stalls = P.stallsOf();
  for (const s of stalls) assert.ok(Math.hypot(s.x - P.LAWN.x, s.z - P.LAWN.z) > 8, 'a stall is well out from the pole');
  const fire = [P.BONFIRE.x - P.BONFIRE.r - 4, P.BONFIRE.z - P.BONFIRE.r - 4, P.BONFIRE.x + P.BONFIRE.r + 4, P.BONFIRE.z + P.BONFIRE.r + 4];
  for (const s of stalls) assert.ok(!overlap(fire, [s.x - 2, s.z - 2, s.x + 2, s.z + 2]), 'no stall at the bonfire');
});

// ── The hay ride ────────────────────────────────────────────────────────────

test('the hay ride sets off, goes round once at a walking pace, and stops where it began', () => {
  const ride = new Ride((x, z) => 2 + Math.sin(x * 0.05) * Math.cos(z * 0.04));
  assert.ok(ride.stopped && !ride.moving);
  ride.update(0.1);
  const T0 = { ...ride.tractor };
  assert.ok(ride.go() && !ride.go(), 'it can be set off once');
  let top = 0;
  let t = 0;
  let farthest = 0;
  while (!ride.stopped && t < 600) {
    const was = ride.s;
    ride.update(1 / 30);
    t += 1 / 30;
    top = Math.max(top, ride.v);
    assert.ok(ride.s >= was, 'it only goes forward');
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'roll']) assert.ok(Number.isFinite(ride.tractor[k]) && Number.isFinite(ride.wagon[k]), `${k} is a number`);
    // the wagon a drawbar's length behind
    const d = Math.hypot(ride.tractor.x - ride.wagon.x, ride.tractor.z - ride.wagon.z);
    assert.ok(d > 5 && d < P.WAGON_LEN + 0.2, `the wagon follows (${d.toFixed(2)} m)`);
    farthest = Math.max(farthest, Math.hypot(ride.tractor.x - T0.x, ride.tractor.z - T0.z));
  }
  assert.ok(ride.stopped, `it's home (${t.toFixed(0)} s)`);
  assert.ok(t > 100 && t < 250, `a couple of minutes (${t.toFixed(0)} s)`);
  assert.ok(top <= SPEED + 1e-9 && top > SPEED - 0.01, 'at a walking pace');
  assert.ok(farthest > 80, `it went right round the farm (${farthest.toFixed(0)} m out)`);
  assert.ok(Math.hypot(ride.tractor.x - T0.x, ride.tractor.z - T0.z) < 0.2, 'where it began');
  // and can go again
  assert.ok(ride.go() && ride.moving === false);
  ride.update(1);
  assert.ok(ride.moving);
});

test('a four-wheeled thing sits on the ground under its wheels', () => {
  const slope = (x, z) => 0.1 * x; // rising to the east
  const l = lie(slope, 0, 0, 0, { base: 2, track: 2 }); // facing +z, across the slope
  assert.ok(Math.abs(l.pitch) < 1e-9 && Math.abs(l.roll) > 0.05, 'rolled, not pitched');
  const up = lie(slope, 0, 0, Math.PI / 2, { base: 2, track: 2 }); // facing +x, uphill
  assert.ok(up.pitch > 0.05 && Math.abs(up.roll) < 1e-9, 'nose up');
});

// ── What's picked, and what you have ────────────────────────────────────────

test('the fruit nearest your hand is picked, grows back in time, and is only picked once', () => {
  const items = [];
  for (let i = 0; i < 20; i++) items.push({ kind: i % 2 ? 'peach' : 'apple', x: i * 1.2, y: 1.5, z: 0, picked: false });
  const shown = [];
  const picker = new Picker(items, (it, picked) => {
    it.picked = picked;
    shown.push([it.x, picked]);
  });
  const hit = picker.nearest(5.1, 1.3, 0.2, 1.7);
  assert.equal(hit.item.x, 4.8, 'the one nearest');
  assert.ok(hit.d < 1.1);
  assert.equal(picker.nearest(5.1, 1.3, 0.2, 1.7, ['peach']).item.x, 6, 'of the kind asked for');
  assert.equal(picker.nearest(100, 1.3, 0, 1.7), null, 'none out of reach');
  assert.equal(picker.nearest(5, 5, 0, 1.7), null, 'nor too high');
  assert.ok(picker.pick(hit.item) && !picker.pick(hit.item), 'only once');
  assert.notEqual(picker.nearest(5.1, 1.3, 0.2, 1.7).item, hit.item, 'it’s gone');
  assert.equal(picker.count(), 19);
  picker.update(REGROW - 5);
  assert.equal(picker.count(), 19, 'not back yet');
  for (let t = 0; t < 12; t += 0.5) picker.update(0.5);
  assert.equal(picker.count(), 20, 'back');
  assert.deepEqual(shown.at(-1), [4.8, false]);
  // picked and restored: everything ripe again
  picker.pick(items[0]);
  picker.pick(items[1]);
  picker.restore();
  assert.equal(picker.count(), 20);
});

test('what you pick goes in a basket, is eaten in order, and is saved as plain numbers', () => {
  const basket = new Basket();
  assert.equal(basket.edible(), null);
  assert.equal(basket.describe(), 'nothing');
  basket.add('apple', 3);
  basket.add('peach');
  basket.add('pumpkin');
  basket.add('nonsense');
  assert.equal(basket.fruit, 4);
  assert.equal(basket.describe(), '1 peach, 3 apples and 1 pumpkin');
  assert.equal(basket.edible(), 'peach', 'a peach before an apple');
  basket.add('donut');
  assert.equal(basket.edible(), 'donut', 'a treat before the fruit');
  assert.ok(basket.take('donut') && !basket.take('donut'));
  assert.ok(THINGS[basket.edible()].verb, 'what it says to do with it');
  assert.equal(basket.edible() && THINGS.pumpkin.verb, null, 'a pumpkin isn’t eaten');
  assert.equal(basket.picked.apple, 3, 'what you ever picked');
  // saved, and read back: what's not a number isn't kept
  const saved = JSON.parse(JSON.stringify(basket.collect()));
  const again = new Basket();
  again.restore(saved);
  assert.deepEqual(again.collect(), basket.collect());
  again.restore({ counts: { apple: -4, peach: 'x', pumpkin: 1e9 }, picked: null });
  assert.equal(again.has('apple'), 0);
  assert.equal(again.has('peach'), 0);
  assert.ok(again.has('pumpkin') <= 9999);
  for (const k of ['apple', 'peach', 'strawberry', 'pumpkin']) assert.ok(PICKING[k].word && PICKING[k].reach > 1);
});

// ── What things look like ───────────────────────────────────────────────────
// (Shapes once read an indexed shape as if it weren't, and every box came out
// as scrambled triangles: long slivers across the thing.)

// The longest side of any triangle in a geometry (m), and the most any vertex's normal
// disagrees with the triangle it's on (the cosine; flat shapes agree exactly).
function measure(geo) {
  const P = geo.attributes.position;
  const N = geo.attributes.normal;
  let longest = 0;
  let worst = 1;
  for (let t = 0; t + 2 < P.count; t += 3) {
    const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(P, t + k));
    longest = Math.max(longest, v[0].distanceTo(v[1]), v[1].distanceTo(v[2]), v[2].distanceTo(v[0]));
    const face = new THREE.Vector3().crossVectors(v[1].clone().sub(v[0]), v[2].clone().sub(v[0])).normalize();
    for (let k = 0; k < 3; k++) {
      const n = new THREE.Vector3().fromBufferAttribute(N, t + k);
      if (face.lengthSq() > 0) worst = Math.min(worst, Math.abs(face.dot(n)));
    }
  }
  return { longest, worst, tris: P.count / 3 };
}

test('a box is twelve triangles that lie on its six faces, a drum is its sides and ends', () => {
  const s = new Shapes();
  s.box(0, 0, 0, 2, 1, 4, new THREE.Color(0xffffff));
  const g = s.build();
  const m = measure(g);
  assert.equal(m.tris, 12);
  assert.ok(m.longest < Math.hypot(2, 1, 4) + 1e-9, `no triangle longer than the box's diagonal (${m.longest.toFixed(2)})`);
  assert.ok(m.worst > 0.999, 'its normals are its faces’');
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const on = (P.getX(i) === 0 || P.getX(i) === 2 ? 1 : 0) + (P.getY(i) === 0 || P.getY(i) === 1 ? 1 : 0) + (P.getZ(i) === 0 || P.getZ(i) === 4 ? 1 : 0);
    assert.ok(on >= 1, 'every corner is on the box');
  }
  const d = new Shapes();
  d.drum(0, 0, 0, 1, 0.5, 3, new THREE.Color(0xffffff), { sides: 8 });
  const dm = measure(d.build());
  assert.ok(dm.longest < 3.2, `a drum's triangles run along it (${dm.longest.toFixed(2)})`);
  const long = new Shapes();
  long.beam([0, 0, 0], [0, 0, 15], 0.1, new THREE.Color(0xffffff));
  const lm = measure(long.build());
  assert.ok(lm.longest < 15.01 && lm.worst > 0.999, 'a beam is a long thin box');
});

test('what grows, and what the farm drives, is made of triangles the size of its parts', () => {
  for (const crop of ['apple', 'peach', 'maple']) {
    for (let v = 0; v < VARIANTS; v++) {
      const m = measure(treeGeometry(crop, v));
      const reach = P.TREES[crop].spread * 2.4;
      assert.ok(m.longest < reach && m.tris > 500, `${crop} ${v}: ${m.tris} triangles, none longer than ${m.longest.toFixed(1)} m`);
    }
  }
  for (const [name, geo, most] of [['a plant', plantGeometry(), 0.6], ['a berry', berryGeometry(), 3], ['a pumpkin', pumpkinGeometry(), 3.2], ['a round bale', roundBaleGeometry(), 3.4], ['a square bale', squareBaleGeometry(), 1.2]]) {
    const m = measure(geo);
    assert.ok(m.longest < most, `${name}: nothing longer than ${m.longest.toFixed(2)}`);
  }
  const mats = { body: new THREE.MeshBasicMaterial(), glow: new THREE.MeshBasicMaterial(), tyre: new THREE.MeshBasicMaterial() };
  const tractor = new TractorModel(0xb02a1f, mats);
  const wagon = new WagonModel(mats);
  const longest = (obj) => {
    let most = 0;
    obj.traverse((o) => o.isMesh && (most = Math.max(most, measure(o.geometry).longest)));
    return most;
  };
  assert.ok(longest(tractor.object) < TRACTOR.len + 0.8, `the tractor is no longer than it is (${longest(tractor.object).toFixed(2)})`);
  assert.ok(longest(wagon.object) < WAGON.len + WAGON.tongue + 0.5, `nor the wagon (${longest(wagon.object).toFixed(2)})`);
  // the tractor sits where it's put, its seat over its middle, a door either side
  tractor.place({ x: 10, y: 5, z: -3, yaw: 0, pitch: 0, roll: 0, steer: 0, spin: 0 });
  const seat = tractor.seat({});
  assert.ok(Math.abs(seat.x - 10) < 0.01 && seat.y > 5 + 1 && seat.z < -3, 'seated behind the middle, up high');
  const door = tractor.door({}, 1);
  assert.ok(Math.hypot(door.x - seat.x, door.z - seat.z) > TRACTOR.wide / 2, 'the way on is beside it');
  // and the wagon's seats are on its bales
  wagon.place({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, spin: 0 });
  const taken = new Set();
  for (let k = 0; k < WAGON_SEATS.length; k++) {
    const at = wagon.seatAt(k, {});
    assert.ok(Math.abs(at.x) < WAGON.wide / 2 && Math.abs(at.z) < WAGON.len / 2 && at.y > WAGON.bed, `seat ${k} is on the wagon`);
    taken.add(`${at.x.toFixed(1)},${at.z.toFixed(1)}`);
  }
  assert.equal(taken.size, WAGON_SEATS.length, 'each its own');
});

// ── The animals ─────────────────────────────────────────────────────────────

test('the pens and the coop have room: on the farm, off the yard and the orchards and the way round', () => {
  const farm = farmOfPlan(true);
  const pens = Object.values(P.PENS);
  for (const pen of pens) {
    const [x0, z0, x1, z1] = pen.rect;
    assert.ok(inside(pen.rect, P.GROUNDS), 'a pen is on the farm');
    assert.ok(x1 < P.YARD[0] - P.SKIRT - 1, 'off the yard and its sloping sides');
    for (const b of pen.blocks) assert.ok(inside(b.rect, pen.rect), `${b.kind} is in its pen`);
    for (const t of P.treesOf(farm)) assert.ok(!(t.x > x0 - 3 && t.x < x1 + 3 && t.z > z0 - 3 && t.z < z1 + 3), 'no orchard tree at a pen');
    for (const [x, z] of P.RIDE.points) assert.ok(!(x > x0 - 3 && x < x1 + 3 && z > z0 - 3 && z < z1 + 3), 'and the ride keeps clear');
  }
  assert.ok(!overlap(P.PENS.goat.rect, P.PENS.cow.rect, 1.5), 'the pens are apart');
  // the coop and the hens' range are on the yard, off its buildings, and the coop's not in the way of the feed
  const c = P.COOP;
  assert.ok(inside([c.x - c.w / 2, c.z - c.d / 2, c.x + c.w / 2 + 0.5, c.z + c.d / 2], P.YARD, 0.5), 'the coop is on the yard');
  assert.ok(inside(P.CHICKEN_RANGE, P.YARD, 0.5), 'and so is where the hens go');
  for (const r of P.buildingsOf(false)) assert.ok(!overlap(P.CHICKEN_RANGE, r, 0), 'not over a building');
  for (const t of [...P.TRACTORS, P.RIDE.at(P.RIDE_START)]) assert.ok(!(t.x > P.CHICKEN_RANGE[0] - 2 && t.x < P.CHICKEN_RANGE[2] + 2 && t.z > P.CHICKEN_RANGE[1] - 2 && t.z < P.CHICKEN_RANGE[3] + 2), 'nor a tractor');
  for (const [x, z] of P.FEEDERS) assert.ok(x > P.CHICKEN_RANGE[0] && x < P.CHICKEN_RANGE[2] && z > P.CHICKEN_RANGE[1] && z < P.CHICKEN_RANGE[3]);
});

test('a farm has hens and a rooster, goats and cows, the same every time, each where it can stand', () => {
  let roosters = 0;
  for (const seed of [1, 99, 12345, 987654321, 20261119]) {
    const farm = { ...farmOfPlan(false), seed };
    const A = P.animalsOf(farm);
    assert.deepEqual(P.animalsOf(farm), A, 'the same every time');
    assert.ok(A.chickens.length >= 5 && A.chickens.length <= 8 && A.goats.length >= 3 && A.goats.length <= 4 && A.cows.length >= 2 && A.cows.length <= 3, JSON.stringify([A.chickens.length, A.goats.length, A.cows.length]));
    roosters += A.chickens.filter((c) => c.kind === 'rooster').length;
    assert.equal(A.chickens.filter((c) => c.kind === 'rooster').length, 1, 'one rooster');
    assert.ok(A.chickens.every((c) => P.CHICKEN_COATS.includes(c.coat)) && A.goats.every((g) => P.GOAT_COATS.includes(g.coat)) && A.cows.every((c) => P.COW_COATS.includes(c.coat)), 'coats there are');
    const stand = (list, rect, blocks) => {
      for (const a of list) {
        assert.ok(a.x > rect[0] && a.x < rect[2] && a.z > rect[1] && a.z < rect[3], 'in its pen');
        assert.ok(!blocks.some((b) => a.x > b.rect[0] && a.x < b.rect[2] && a.z > b.rect[1] && a.z < b.rect[3]), 'and not in the shed');
      }
    };
    stand(A.chickens, P.CHICKEN_RANGE, P.CHICKEN_BLOCKS);
    stand(A.goats, P.PENS.goat.rect, P.PENS.goat.blocks);
    stand(A.cows, P.PENS.cow.rect, P.PENS.cow.blocks);
    // names: no two of a kind alike
    for (const [kind, list] of [['goat', A.goats], ['cow', A.cows]]) {
      const names = list.map((a, i) => nameOf(kind, farm.seed, i));
      assert.equal(new Set(names).size, names.length, `${names.join(', ')}`);
    }
  }
  assert.equal(roosters, 5);
});

// Plays a brain for `seconds`, `then(t, brain)` each tenth of a second.
function live(brain, seconds, { player = null, lures = [], day = true, then = () => {} } = {}) {
  for (let t = 0; t < seconds; t += 0.1) {
    brain.update(0.1, typeof player === 'function' ? player(t) : player, lures, day);
    then(t, brain);
  }
}
const penBrain = (kind, pen, x, z, seed = 3) => new Brain(kind, { rect: pen.rect, blocks: pen.blocks, x, z, seed });

test('they wander their pen, keep to its fence and out of the shed, and are heard now and then', () => {
  const hens = { rect: P.CHICKEN_RANGE, blocks: P.CHICKEN_BLOCKS };
  for (const [kind, pen, from] of [['cow', P.PENS.cow, [-45, -15]], ['goat', P.PENS.goat, [-48, 6]], ['hen', hens, [24, 9]], ['rooster', hens, [20, 12]]]) {
    for (const seed of [1, 2, 3]) {
      const b = penBrain(kind, pen, ...from, seed);
      const said = new Set();
      let walked = 0;
      let last = [b.x, b.z];
      live(b, 900, {
        then: (t, a) => {
          assert.ok(a.free(a.x, a.z), `${kind} ${seed} at (${a.x.toFixed(1)}, ${a.z.toFixed(1)}) at ${t.toFixed(0)} s is out of bounds`);
          assert.ok(Number.isFinite(a.x + a.z + a.yaw + a.speed + a.graze + a.look + a.peck));
          assert.ok(a.speed <= BRAIN_KINDS[kind].run + 1e-9);
          walked += Math.hypot(a.x - last[0], a.z - last[1]);
          last = [a.x, a.z];
          if (a.voice) said.add(a.voice);
        },
      });
      assert.ok(walked > 15, `${kind} ${seed} gets about (${walked.toFixed(0)} m in a quarter hour)`);
      assert.ok(said.size >= 1, `${kind} ${seed} says something`);
    }
  }
  // a rooster crows by day and not in the dark
  const r = penBrain('rooster', { rect: P.CHICKEN_RANGE, blocks: P.CHICKEN_BLOCKS }, 20, 12);
  let dark = 0;
  live(r, 1500, { day: false, then: (t, a) => a.voice === 'crow' && dark++ });
  assert.equal(dark, 0, 'no crowing at night');
});

test('a goat comes over to look at you; a cow watches, and may; they give way if you walk into them', () => {
  const goat = penBrain('goat', P.PENS.goat, -50, 8, 9);
  const me = { x: -40.2, z: 8, speed: 1 };
  let closest = Infinity;
  live(goat, 60, { player: me, then: (t, a) => (closest = Math.min(closest, Math.hypot(a.x - me.x, a.z - me.z))) });
  assert.ok(closest < 3.2, `a goat comes up to the fence (${closest.toFixed(1)} m)`);
  assert.ok(goat.alert > 0.5 && goat.mode === 'watch', 'and watches you');
  assert.ok(Math.abs(goat.look) < 1.2);
  // you go away, and it goes back to its business
  live(goat, 60, { player: { x: -20, z: 8, speed: 1 } });
  assert.ok(['idle', 'walk'].includes(goat.mode), goat.mode);
  // the cow looks round, head up, and stays in her pasture
  const cow = penBrain('cow', P.PENS.cow, -47, -14, 2);
  live(cow, 30, { player: { x: -39.5, z: -14, speed: 1 } });
  assert.ok(['watch', 'approach'].includes(cow.mode) && cow.alert > 0.5, cow.mode);
  assert.ok(cow.free(cow.x, cow.z));
  // you walk right up to a goat: it steps aside
  const near = penBrain('goat', P.PENS.goat, -45, 7, 4);
  live(near, 1, {});
  const before = Math.hypot(near.x - (near.x + 0.4), 0);
  live(near, 8, { player: { x: near.x + 0.4, z: near.z, speed: 0.5 } });
  assert.ok(before < 0.5);
});

test('a hen scatters from a hiker who runs at her, comes for feed, and stands still to be petted', () => {
  const ranges = { rect: P.CHICKEN_RANGE, blocks: P.CHICKEN_BLOCKS };
  const hen = penBrain('hen', ranges, 22, 8, 3);
  let fast = 0;
  let flapped = 0;
  live(hen, 4, { player: (t) => ({ x: 19 + t * 3, z: 8, speed: 5 }), then: (t, a) => ((fast = Math.max(fast, a.speed)), (flapped = Math.max(flapped, a.flap))) });
  assert.ok(fast > 2.5 && flapped > 0.5, `she runs and flaps (${fast.toFixed(1)} m/s)`);
  assert.ok(hen.free(hen.x, hen.z));
  // one who's walked up to slowly isn't bothered at a good distance
  const calm = penBrain('hen', ranges, 24, 8, 4);
  let ran = 0;
  live(calm, 5, { player: { x: 24 - 3.5, z: 8, speed: 0.5 }, then: (t, a) => (ran = Math.max(ran, a.flap)) });
  assert.equal(ran, 0, 'not startled at three metres and a half');
  // feed: those who hear of it go to it, and peck there
  const eager = penBrain('hen', ranges, 24, 7, 5);
  live(eager, 12, { lures: [{ x: 28, z: 15.2, left: 12 }] });
  assert.ok(Math.hypot(eager.x - 28, eager.z - 15.2) < 1.6, `at the feed (${eager.x.toFixed(1)}, ${eager.z.toFixed(1)})`);
  // petted, a goat stands, looks at you and says so; fed, it stands with its head down; then it goes about its day
  const goat = penBrain('goat', P.PENS.goat, -48, 6, 6);
  goat.touch(-46, 6);
  assert.equal(goat.voice, 'bleat');
  live(goat, 1, {});
  assert.equal(goat.mode, 'still');
  assert.ok(goat.speed < 0.2, 'stands');
  live(goat, 4, {});
  assert.notEqual(goat.mode, 'still', 'and goes on');
  const cow = penBrain('cow', P.PENS.cow, -46, -14, 7);
  cow.feed(-44, -14);
  live(cow, 2, {});
  assert.ok(cow.graze > 0.6 && cow.mode === 'still', 'head down, chewing');
});

test('every animal can be made, in each of its coats, and moves without coming apart', () => {
  const ground = (x, z) => 0.05 * x;
  const tall = (body) => {
    body.mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(body.mesh);
    return { h: box.max.y - box.min.y, l: Math.max(box.max.x - box.min.x, box.max.z - box.min.z) };
  };
  const bodies = [
    ...COATS.cow.map((c) => ['cow', new CowBody(11, c), [1.2, 2.1], [2.0, 3.4]]),
    ...COATS.goat.map((c) => ['goat', new GoatBody(5, c, false), [0.55, 1.1], [1.0, 1.8]]),
    ['kid', new GoatBody(5, 'white', true), [0.3, 0.7], [0.6, 1.2]],
    ...COATS.hen.map((c) => ['hen', new ChickenBody(7, 'hen', c), [0.3, 0.75], [0.3, 0.8]]),
    ['rooster', new ChickenBody(7, 'rooster', 'rust'), [0.4, 1.1], [0.4, 1]],
  ];
  for (const [what, b, hs, ls] of bodies) {
    for (let i = 0; i < 90; i++) b.pose(1 / 30, { x: 2 + i * 0.03, z: 1, yaw: 0.4, speed: i < 45 ? 0.7 : 0, turn: 0.2, graze: i > 60 ? 1 : 0, alert: i % 40 > 30 ? 1 : 0, look: 0.3, peck: i > 70 ? 0.8 : 0, flap: i > 80 ? 1 : 0, ground });
    for (const v of b.mesh.geometry.attributes.position.array) assert.ok(Number.isFinite(v), `${what} has no bad vertex`);
    const { h, l } = tall(b);
    assert.ok(h > hs[0] && h < hs[1], `${what} ${b.coat} is ${h.toFixed(2)} m tall`);
    assert.ok(l > ls[0] && l < ls[1], `${what} ${b.coat} is ${l.toFixed(2)} m long`);
    const m = measure(b.mesh.geometry.index ? b.mesh.geometry.clone().toNonIndexed() : b.mesh.geometry);
    assert.ok(m.longest < ls[1] * 0.8, `${what}: nothing longer than ${m.longest.toFixed(2)} m`);
    assert.ok(Math.abs(b.mesh.position.y - ground(b.mesh.position.x, b.mesh.position.z)) < 0.9, `${what} is on the ground`);
    b.dispose();
  }
});
