// Interstate 60: where the on-ramp is (grown from the seed, and pinned, since
// it's a place on the map people track), and the road past it: grown the
// same every time, smooth and finite however it's asked for, its lanes
// where the cross-section says, its motels where the seed says with their
// lots level and their ramps meeting the road, and the car keeping its lane
// on cruise.

import test from 'node:test';
import assert from 'node:assert/strict';
import { LANDS } from '../src/world/lands.js';
import { Dealers, clearOf as lotClear } from '../src/cars/dealers.js';
import { findGate as findHell } from '../src/hell/site.js';
import { findSite as findDryWells, clearOf as dryClear } from '../src/skirmish/site.js';
import { findSite, candidates, pickSite, clearOf, HALF, SKIRT, REACH } from '../src/interstate/site.js';
import { Route, ROADS, PLAN, SECTION } from '../src/interstate/road.js';
import { MOTEL, motelShape, motelName } from '../src/interstate/exits.js';
import { createDrive } from '../src/interstate/drive.js';
import { roadsWorld } from './helpers/roadsWorld.js';
import { matchesGolden } from './helpers/golden.js';

const SEED = 20261119;

// ── The on-ramp ─────────────────────────────────────────────────────────────

const overlaps = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
function worldOf(land) {
  const w = roadsWorld(SEED, land);
  const dealers = new Dealers(w.gen, { towns: w.towns, roads: w.roads, keepOff: lotClear({ gen: w.gen, reaches: w.keepHike, clear: w.there.clear, lines: w.lines, towns: w.towns }), ready: w.there.ready });
  const hell = findHell(w.gen, w.keepHike);
  const things = { landforms: w.landforms, there: w.there, towns: w.towns, lines: w.lines, roads: w.roads, dealers, hell };
  return { ...w, dealers, hell, things };
}

test('the on-ramp is grown from the seed: the same every time, on flat dry ground, a walk out, clear of what was there first and of the gate to Dry Wells', () => {
  for (const land of LANDS) {
    const w = worldOf(land);
    const { gen, start, towns, dealers } = w;
    const dryKeep = dryClear(w.things);
    const ring = [start.x - REACH, start.z - REACH, start.x + REACH, start.z + REACH];
    for (let n = 0; !dryKeep.ready(...ring); n++) {
      assert.ok(n < 20000, 'what might be in the way is all found in the end');
      for (const found of [w.towns, w.lines, w.pads, w.branches, w.airports, w.tracks, w.far, w.roads, w.dealers]) found.pump(2);
    }
    const gate = findDryWells(gen, start, dryKeep);
    const keepOff = clearOf({ ...w.things, gate });
    const site = findSite(gen, start, keepOff);
    assert.ok(site, `land ${land} has an on-ramp`);
    assert.deepEqual(findSite(gen, start, keepOff), site, 'and the same one again');
    assert.deepEqual(pickSite(start, candidates(gen, start), keepOff), site);
    const d = Math.hypot(site.x - start.x, site.z - start.z);
    assert.ok(d >= 500 && d <= 960, `a walk from the start (${d.toFixed(0)} m)`);
    assert.ok(d + Math.hypot(HALF.x, HALF.z) + SKIRT < REACH, 'within the reach that’s waited on');
    gen.height(site.x, site.z);
    assert.ok(gen.water.edge >= 14, 'out of the water');
    assert.ok(site.top - site.low < 2.6, `on ground that's flat enough (${(site.top - site.low).toFixed(2)} m)`);
    const b = site.box;
    assert.ok(!keepOff(b[0], b[1], b[2], b[3]), 'clear of everything it keeps clear of');
    assert.equal(towns.within(...b).length, 0, 'the towns');
    assert.equal(dealers.within(...b).length, 0, 'their dealerships');
    if (gate) assert.ok(Math.hypot(gate.x - site.x, gate.z - site.z) > 40, 'the gate to Dry Wells');
    const round = (v) => Math.round(v * 1000) / 1000;
    matchesGolden(land > 1 ? `interstate-${SEED}-land${land}` : `interstate-${SEED}`, { id: site.id, x: round(site.x), z: round(site.z), yaw: round(site.yaw), top: round(site.top) }, { tolerance: 1e-6 });
  }
});

// ── The road ────────────────────────────────────────────────────────────────

test('the same seed grows the same road, asked for in any order', () => {
  const a = new Route(7);
  const b = new Route(7);
  a.ensure(40000);
  const fa = {};
  const fb = {};
  for (let s = 39000; s > 0; s -= 997) {
    b.frame(s, fb);
    a.frame(s, fa);
    assert.ok(Math.abs(fa.x - fb.x) < 1e-6 && Math.abs(fa.z - fb.z) < 1e-6 && Math.abs(fa.y - fb.y) < 1e-6, `differs at ${s}`);
  }
});

test('both roads are smooth and finite, never tighter than their own curves, their lanes where the section says', () => {
  for (const kind of Object.keys(ROADS)) {
    const r = new Route(60, kind);
    r.ensure(50000);
    const f = {};
    const g = {};
    let last = null;
    for (let s = 0; s < 50000; s += 2.3) {
      r.frame(s, f);
      for (const k of ['x', 'y', 'z', 'theta', 'hm', 'bank', 'grade']) assert.ok(Number.isFinite(f[k]), `${kind}: ${k} at ${s}`);
      assert.ok(Math.abs(f.kappa) <= ROADS[kind].plan.kappaMax * 1.0001, `${kind}: curvature at ${s}`);
      if (last !== null) assert.ok(Math.abs(f.theta - last) < 0.02, `${kind}: heading jumps at ${s}`);
      last = f.theta;
      r.frame(s + 1, g);
      assert.ok(Math.abs(Math.hypot(g.x - f.x, g.z - f.z) - 1) < 0.01, `${kind}: a metre on is a metre on, at ${s}`);
      if (s % 37 < 2.3) {
        for (let d = -ROADS[kind].land.reach; d <= ROADS[kind].land.reach; d += 9.7) assert.ok(Number.isFinite(r.height(s, d, f)), `${kind}: ground at ${s}, ${d}`);
        assert.ok(Math.abs(r.height(s, r.laneD(s, 1, 0, f), f) - f.y) < 0.6, `${kind}: our lane at the road's height, at ${s}`);
      }
    }
  }
  assert.equal(PLAN, ROADS.interstate.plan);
  assert.equal(SECTION, ROADS.interstate.section);
});

test('before its start, a road is where it starts (and nothing about it is NaN)', () => {
  for (const kind of Object.keys(ROADS)) {
    const r = new Route(20261119, kind);
    const f = r.frame(-50, {});
    for (const k of ['x', 'y', 'z', 'theta', 'hm']) assert.ok(Number.isFinite(f[k]), `${kind}: ${k}`);
    assert.ok(Number.isFinite(r.height(-50, 3, f)), `${kind}: the ground`);
    const s0 = r.frame(0, {});
    assert.ok(Math.abs(f.x - s0.x) < 1e-6 && Math.abs(f.z - s0.z) < 1e-6, `${kind}: where it starts`);
  }
});

test('locate finds a point again', () => {
  const r = new Route(11);
  const f = {};
  const out = {};
  for (let s = 500; s < 20000; s += 413) {
    for (const d of [-40, -12, 0, 6, 30]) {
      r.frame(s, f);
      r.locate(f.x + f.rx * d, f.z + f.rz * d, s + 7, out);
      assert.ok(Math.abs(out.s - s) < 0.05 && Math.abs(out.d - d) < 0.05, `locate ${s}, ${d}: ${out.s}, ${out.d}`);
    }
  }
});

test('the motels: every few miles on a straight, their lots level with the road, their ramps leaving from the shoulder and coming to the lot', () => {
  for (const kind of Object.keys(ROADS)) {
    const r = new Route(60, kind);
    const sites = new Set();
    for (let s = 0; s < 60000; s += 50) {
      const m = r.motelAt(s);
      if (m) sites.add(m.s0);
    }
    assert.ok(sites.size >= 4, `${kind}: motels along 60 km (${sites.size})`);
    const f = {};
    for (const s0 of sites) {
      const m = motelShape(s0, kind);
      assert.ok(motelName(r.seed, s0).name.length > 2, 'each has a name');
      // straight where it stands
      for (let a = -400; a <= 400; a += 50) assert.ok(Math.abs(r.kappaAt(s0 + a)) < MOTEL.straight, `${kind}: straight round ${s0}`);
      // the lot is level, at the road's height
      r.frame(s0, f);
      const base = f.hm + r.lanesW;
      const y0 = r.height(s0, base + (m.lot.near + m.lot.far) / 2, f);
      for (const [ds, w] of [[-m.lot.half + 2, m.lot.near + 2], [m.lot.half - 2, m.lot.far - 2], [0, m.lot.far - 2]]) {
        r.frame(s0 + ds, f);
        assert.ok(Math.abs(r.height(s0 + ds, f.hm + r.lanesW + w, f) - y0) < 0.35, `${kind}: the lot at ${s0} is level`);
      }
      // a ramp starts at the road's edge and arrives at the lot
      for (const [a, b] of m.ramps) {
        const atRoad = a < s0 ? a : b;
        const atLot = a < s0 ? b : a;
        assert.ok(m.rampW(atRoad) < 7, `${kind}: a ramp leaves from the shoulder at ${s0}`);
        assert.ok(m.rampW(atLot) > m.lot.near, `${kind}: and comes to the lot`);
        const mid = (a + b) / 2;
        assert.equal(m.outside(mid, m.rampW(mid)), 0, 'and is paved along its middle');
      }
    }
  }
});

test('on cruise the car keeps its lane, past motels and round the back road’s curves', () => {
  for (const kind of Object.keys(ROADS)) {
    const route = new Route(60, kind);
    const drive = createDrive({ route, start: 4200, speed: route.speed });
    const car = drive.car;
    const f = {};
    let worst = 0;
    for (let i = 0; i < 120 * 240; i++) {
      drive.step(1 / 120, { throttle: 0, brake: 0, steer: 0 }, null);
      worst = Math.max(worst, Math.abs(car.d - route.laneD(car.s, 1, car.lane, route.frame(car.s, f))));
    }
    assert.ok(car.s > 4200 + 4000, `${kind}: it went (${(car.s - 4200).toFixed(0)} m)`);
    assert.ok(worst < 0.4, `${kind}: within ${worst.toFixed(2)} m of its lane's middle`);
    assert.ok(car.cruise, `${kind}: still on cruise`);
  }
});
