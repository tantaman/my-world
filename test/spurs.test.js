// The spurs: a road from the nearest town's gate to every station and every
// airfield, so the one way in to either is by road (src/roads/roads.js,
// terminals.js). Grown from the seed like the roads, and pinned.

import test from 'node:test';
import assert from 'node:assert/strict';
import { gateOf, pointAt, nearest, GRADE, WIDE, HALF } from '../src/roads/roads.js';
import { stationTerminal, airfieldTerminal } from '../src/roads/terminals.js';
import { onPlan } from '../src/world/frame.js';
import { roadsWorld } from './helpers/roadsWorld.js';
import { matchesGolden } from './helpers/golden.js';

const SEED = 20261119;
const RAMP = 0.17; // (roads.js: steeper for a short way out of a gate)

// The home airfield, and the stations of the lines round the start.
function terminals(w) {
  const field = w.airports.site('home');
  const out = [airfieldTerminal(field)];
  for (const line of w.lines.within(-6000, -6000, 6000, 6000)) for (const st of line.stations) out.push(stationTerminal(st));
  return out;
}

function grown() {
  const w = roadsWorld(SEED, 1);
  const list = terminals(w);
  for (const t of list) w.roads.addTerminal(t);
  return { ...w, list, spurs: list.map((t) => w.roads.spur(t.id)).filter(Boolean) };
}

test('a spur ends in the open, in front of what it comes to, and points away from it', () => {
  const w = roadsWorld(SEED, 1);
  for (const t of terminals(w)) {
    assert.ok(!onPlan(t.site, t.x, t.z, 0), `${t.id}: the end is off the plan`);
    assert.ok(Math.abs(Math.hypot(t.ax, t.az) - 1) < 1e-9, 'a unit vector');
    // (away from the middle of it)
    assert.ok((t.x - t.site.x) * t.ax + (t.z - t.site.z) * t.az > 0, `${t.id}: points away`);
  }
});

test('the airfield by the start, and stations, have spurs from a town', () => {
  const { list, spurs, towns, gen } = grown();
  assert.ok(spurs.length >= 3, `spurs round the start (${spurs.length} of ${list.length})`);
  assert.ok(spurs.some((r) => r.to.startsWith('airfield:')), 'the airfield has one');
  assert.ok(spurs.some((r) => r.to.startsWith('station:')), 'a station has one');
  for (const r of spurs) {
    assert.ok(r.spur, 'marked as a spur');
    assert.equal(r.id, `spur:${r.to}`);
    const t = list.find((x) => x.id === r.to);
    const g = gateOf(gen, towns.byId(r.from));
    assert.ok(Math.hypot(r.x[0] - g.x, r.z[0] - g.z) < 1e-6, 'sets out from the town gate');
    assert.ok(Math.hypot(r.x[r.n - 1] - t.x, r.z[r.n - 1] - t.z) < 1e-6, 'comes to the terminal');
    assert.ok(r.length > 20, 'a road');
  }
});

test('a spur keeps to what a road can do, and goes round the roads', () => {
  const { spurs, roads, gen, list } = grown();
  const _n = { d: 0, s: 0, i: 0, t: 0, side: 0 };
  for (const r of spurs) {
    for (let i = 0; i < r.n; i++) assert.ok(r.h[i] >= r.g[i] - 1e-6, `${r.id}: never under the ground (${i})`);
    // (a little steeper for a short way out of either end, and up to a level crossing)
    const ramp = Math.ceil(24 / r.ds) + 1;
    const nearCross = (i) => r.cross.slice(Math.max(0, i - ramp), i + ramp + 1).some(Boolean);
    for (let i = 0; i < r.n - 1; i++) {
      const limit = i < ramp || i > r.n - 2 - ramp || nearCross(i) ? RAMP : GRADE;
      assert.ok(Math.abs(r.h[i + 1] - r.h[i]) / r.ds <= limit + 1e-6, `${r.id}: sample ${i} climbs ${(Math.abs(r.h[i + 1] - r.h[i]) / r.ds).toFixed(3)}`);
    }
    // clear of every road, but where they meet at the town's gate
    for (const other of roads.within(...r.box)) {
      for (let i = 0; i < r.n; i++) {
        if (Math.hypot(r.x[i] - r.x[0], r.z[i] - r.z[0]) < 70) continue;
        if (nearest(other, r.x[i], r.z[i], _n)) assert.ok(_n.d > 2 * HALF, `${r.id} keeps off ${other.id}: ${_n.d.toFixed(1)} m`);
      }
    }
  }
  // asked again, the same road
  const again = roads.spur(list.find((t) => spurs[0].to === t.id).id);
  assert.equal(again, spurs[0]);
});

test('where the spurs are is pinned', () => {
  const { spurs } = grown();
  const pins = spurs.map((r) => {
    const mid = pointAt(r, r.length / 2);
    return {
      id: r.id,
      from: r.from,
      surface: r.surface,
      length: r.length,
      start: [r.x[0], r.z[0]],
      middle: [mid.x, mid.z, mid.y],
      end: [r.x[r.n - 1], r.z[r.n - 1]],
    };
  });
  matchesGolden(`spurs-${SEED}`, pins, { tolerance: 1e-6 });
});
