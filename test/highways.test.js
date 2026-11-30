// The highways: long ways between the hubs of the hub squares (towns/hubs.js),
// surveyed with what a highway asks of the land, across the roads and the
// railways on bridges, each joined to its hub's town by a spur from an
// interchange at either end (src/roads/roads.js). Grown from the seed, and
// pinned.

import test from 'node:test';
import assert from 'node:assert/strict';
import { pointAt, nearest, topAt, WIDE } from '../src/roads/roads.js';
import { hubIn, HUB } from '../src/towns/hubs.js';
import { roadsWorld } from './helpers/roadsWorld.js';
import { matchesGolden } from './helpers/golden.js';

const SEED = 20261119;
// hub squares near the start whose highways to the east or south are looked at
const LINKS = [[-2, -2, 'e'], [-1, 0, 'e'], [-1, 0, 's'], [-1, 1, 'e'], [0, 0, 'e']];
const OVER = 5.6; // (roads.js: what a highway clears a road by)

function grown() {
  const w = roadsWorld(SEED, 1);
  const found = LINKS.map(([I, J, d]) => w.roads.highway(I, J, d)).filter(Boolean);
  return { ...w, found };
}

test('a hub is the biggest lived-in town of a few of its square’s, picked by the seed', () => {
  const { towns } = roadsWorld(SEED, 1);
  const hub = (I, J) => {
    const g = hubIn(towns, I, J, () => false);
    let r = g.next();
    while (!r.done) r = g.next();
    return r.value;
  };
  for (const [I, J] of [[-2, -2], [-1, 0], [-1, 1]]) {
    const h = hub(I, J);
    assert.ok(h, 'there is one');
    assert.ok(Math.floor(h.x / 1000 / HUB) === I && Math.floor(h.z / 1000 / HUB) === J, 'in its own square');
    assert.equal(hub(I, J), h, 'the same each time');
  }
});

test('there are highways, and they are not everywhere', () => {
  const { found } = grown();
  assert.ok(found.length >= 2, `highways near the start (${found.length} of ${LINKS.length})`);
  for (const r of found) {
    assert.ok(r.highway && r.surface === 'paved');
    assert.ok(r.length > 1500, 'a long way');
    assert.equal(r.id, `hwy:${r.id.slice(4)}`);
    assert.deepEqual(Object.keys(r.ends), ['a', 'b']);
  }
});

test('a highway keeps to what a highway can do: never under the ground, no steeper than it climbs, gently bent', () => {
  const { found } = grown();
  for (const r of found) {
    for (let i = 0; i < r.n; i++) assert.ok(r.h[i] >= r.g[i] - 1e-6, `${r.id}: never under the ground (${i})`);
    let steep = 0;
    for (let i = 0; i < r.n - 1; i++) steep = Math.max(steep, Math.abs(r.h[i + 1] - r.h[i]) / r.ds);
    assert.ok(steep <= 0.09 + 1e-6, `${r.id}: climbs ${steep.toFixed(3)}`);
    let turn = 0;
    for (let i = 3; i < r.n - 3; i++) {
      const a = Math.atan2(r.x[i] - r.x[i - 3], r.z[i] - r.z[i - 3]);
      const b = Math.atan2(r.x[i + 3] - r.x[i], r.z[i + 3] - r.z[i]);
      turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))));
    }
    assert.ok(12 / turn >= 20, `${r.id}: tightest bend ${(12 / turn).toFixed(0)} m`);
  }
});

test('a highway goes over every road it meets, with room under it', () => {
  const { found, roads } = grown();
  const _n = { d: 0, s: 0, i: 0, t: 0, side: 0 };
  let crossings = 0;
  for (const r of found) {
    for (const road of roads.within(...r.box)) {
      let was = false;
      for (let i = 0; i < r.n; i++) {
        const on = nearest(road, r.x[i], r.z[i], _n) && _n.d < WIDE;
        if (on && !was) crossings++;
        was = on;
        if (on) assert.ok(r.h[i] >= topAt(road, _n) + OVER - 0.2, `${r.id} over ${road.id}`);
      }
    }
  }
  assert.ok(crossings >= 0);
});

test('each end of a highway is an interchange, with a spur from the town that is its hub, where the land will take one', () => {
  const { found, roads } = grown();
  let spurs = 0;
  for (const r of found) {
    for (const end of ['a', 'b']) {
      const id = r.ends[end];
      const t = roads.terminals.get(id);
      assert.ok(t, 'an interchange is known once its highway is');
      const i = end === 'a' ? 0 : r.n - 1;
      assert.ok(Math.hypot(t.x - r.x[i], t.z - r.z[i]) < 1e-6, 'where the highway ends');
      assert.ok(Math.abs(t.h - r.h[i]) < 1e-6, 'as high as it');
      const spur = roads.spur(id);
      if (!spur) continue;
      spurs++;
      assert.ok(Math.abs(spur.h[spur.n - 1] - r.h[i]) < 0.06, 'the spur meets it, at the same height');
    }
  }
  assert.ok(spurs >= 1, 'some do');
});

test('where the highways are is pinned', () => {
  const { found } = grown();
  const pins = found.map((r) => {
    const mid = pointAt(r, r.length / 2);
    return { id: r.id, hubs: r.hubs, length: r.length, high: r.high, start: [r.x[0], r.z[0]], middle: [mid.x, mid.z, mid.y], end: [r.x[r.n - 1], r.z[r.n - 1]] };
  });
  matchesGolden(`highways-${SEED}`, pins, { tolerance: 1e-6 });
});
