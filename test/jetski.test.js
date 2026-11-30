// Jet ski rentals: where they are in a world grown from a seed (on the shore
// of the sea or of a lake big enough to ride on, with level dry ground for the
// shack and water deep enough to moor in), the same every time; and what a
// ski asks of the water.

import test from 'node:test';
import assert from 'node:assert/strict';
import { growWorld, LANDS } from '../src/world/lands.js';
import { Rentals, CELL, CLEAR, DOCK, SHACK, squareOf, rentalName } from '../src/jetski/site.js';
import { SKI } from '../src/jetski/kinds.js';
import { toWorld } from '../src/world/frame.js';
import { floats, stepOut } from '../src/boats/shore.js';

const SEEDS = [20261119, 42];

for (const land of LANDS) for (const seed of SEEDS) {
  test(`seed ${seed}${land > 1 ? ` on land ${land}` : ''}: a rental stands on the shore of open water, level and dry, with the skis moored in deep enough water`, () => {
    const gen = growWorld(seed, [], land);
    const rentals = new Rentals(gen);
    const found = [];
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const s = rentals.cell(i, j);
      if (s) found.push(s);
    }
    assert.ok(found.length > 0, 'some rental is found within a few squares of the start');
    assert.ok(found.length < 25, 'and not one in every square');
    const _p = { x: 0, z: 0 };
    for (const s of found) {
      assert.match(s.id, /^jetski:-?\d+:-?\d+$/);
      assert.match(s.name, / Jet Ski Rentals$/);
      assert.ok(s.water === 'sea' || s.water === 'lake');
      assert.ok(s.open >= 110, `open water ahead of the dock (${s.open} m)`);
      // inside its own square
      const [i, j] = s.id.split(':').slice(1).map(Number);
      assert.ok(s.box[0] >= i * CELL && s.box[2] <= (i + 1) * CELL && s.box[1] >= j * CELL && s.box[3] <= (j + 1) * CELL, 'a rental stays inside its square');
      // the shack on dry level ground
      let lo = Infinity;
      let hi = -Infinity;
      for (const [u, v] of [[SHACK.x0, SHACK.z0], [SHACK.x1, SHACK.z1], [SHACK.x0, SHACK.z1], [SHACK.x1, SHACK.z0]]) {
        toWorld(s, u, v, _p);
        const h = gen.height(_p.x, _p.z);
        assert.ok(gen.water.edge > 2, 'the shack is on dry ground');
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      assert.ok(hi - lo < 1.7, `and level (${(hi - lo).toFixed(2)} m)`);
      // the dock's end and every mooring in water deep enough for a ski
      assert.ok(s.len >= DOCK.minLen && s.len <= DOCK.maxLen, `a dock of a sensible length (${s.len} m)`);
      for (const [u, v] of [[0, s.len], ...s.slots.map((k) => [k.x, k.z])]) {
        toWorld(s, u, v, _p);
        const h = gen.height(_p.x, _p.z);
        assert.ok(gen.water.edge < 0, 'the dock reaches water');
        assert.ok(gen.water.level - h >= 0.7, `deep enough to moor in (${(gen.water.level - h).toFixed(2)} m)`);
      }
      // where `go here` sets you down: at the foot of the dock, facing the water
      assert.ok(Math.hypot(s.door.x - s.x, s.door.z - s.z) < 3, 'at the foot of the dock');
      assert.equal(s.door.yaw, s.yaw);
    }
    // the same seed, the same rentals
    const again = new Rentals(growWorld(seed, [], land));
    for (const s of found) {
      const [i, j] = s.id.split(':').slice(1).map(Number);
      const t = again.cell(i, j);
      assert.equal(t.x, s.x);
      assert.equal(t.z, s.z);
      assert.equal(t.name, s.name);
    }
  });
}

test('a square far from any water has no rental, and one that has water may', () => {
  const gen = growWorld(42, [], 1);
  const rentals = new Rentals(gen);
  let none = 0;
  let some = 0;
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
    if (!squareOf(42, i, j)) continue;
    if (rentals.cell(i, j)) some++;
    else none++;
  }
  assert.ok(some > 0 && none > 0, `${some} with one, ${none} without`);
});

test('names: from the seed and the square, the same every time, and a different one beside it', () => {
  assert.equal(rentalName(7, 3, 4), rentalName(7, 3, 4));
  assert.notEqual(rentalName(7, 3, 4), rentalName(7, 4, 4));
  assert.notEqual(rentalName(7, 3, 4), rentalName(7, 3, 5));
  assert.match(rentalName(7, 3, 4), /^\w+ \w+ Jet Ski Rentals$/);
});

test('a jet ski is fast, quick to turn, and floats like a boat', () => {
  const c = SKI.carrier;
  assert.ok(c.swim >= 10 && c.swimRun > c.swim, 'fast on the throttle, faster flat out');
  assert.ok(c.swimRun >= 20, 'quicker than anyone paddles (a canoe is 4.4 m/s)');
  assert.ok(Number.isFinite(c.keel) && c.keel > 0 && Number.isFinite(c.bow), 'it has a keel, so it keeps off the shallows');
  for (const k of ['walk', 'run', 'swim', 'depth', 'radius', 'height', 'eye', 'back', 'agility', 'turn', 'push']) assert.ok(Number.isFinite(c[k]), k);
  assert.equal(c.fly, null);
  // the boats' own questions of the water work for it
  const pool = { ground: () => -2, depth: (x) => (x < 10 ? 2 : 0), surface: (x) => (x < 10 ? 0 : null) };
  assert.equal(floats(pool, SKI, 5, 0), true);
  assert.equal(floats(pool, SKI, 12, 0), false);
  const out = stepOut(pool, SKI, 8.6, 0, Math.PI / 2, () => false);
  assert.ok(out === null || out.x >= 0, 'and it can be got off onto a bank');
});

test('the plan keeps clear of its own square’s edges', () => {
  assert.ok(CLEAR > 0 && CELL > 2 * (DOCK.maxLen + 20));
});
