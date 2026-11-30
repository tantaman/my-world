// The trunk lines: long double-track lines between the hubs of neighbouring
// hub squares, with a balloon loop at each end, so that they are loops like
// the others and everything about a line works for them (src/railway/trunks.js).
// Grown from the seed, and pinned.

import test from 'node:test';
import assert from 'node:assert/strict';
import { Lines, clearOfPlaces, clearOfCaves, railsNear, NEAR, pointAt, tightest, GRADE } from '../src/railway/lines.js';
import { Timetable, runTime, DWELL } from '../src/railway/timetable.js';
import { onPlan } from '../src/world/frame.js';
import { roadsWorld } from './helpers/roadsWorld.js';
import { matchesGolden } from './helpers/golden.js';

const SEED = 20261119;
// hub squares near the start whose trunk lines to the east or south are looked at
const LINKS = [[-1, 1, 'e'], [-1, 1, 's'], [1, 1, 's'], [0, 0, 'e'], [0, 0, 's']];

let cache = null;
function grown() {
  if (cache) return cache;
  const w = roadsWorld(SEED, 1);
  const lines = new Lines(w.gen, {
    start: w.start,
    keepClear: [clearOfPlaces(w.sites), clearOfCaves((a, b, c, d) => w.caves.inBox(a, b, c, d))],
    keepOff: w.keepHike,
    towns: w.towns,
  });
  const found = LINKS.map(([I, J, d]) => lines.trunk(I, J, d)).filter(Boolean);
  cache = { ...w, lines, found };
  return cache;
}

test('there are trunk lines, and not everywhere', () => {
  const { found, lines } = grown();
  assert.ok(found.length >= 2, `trunk lines near the start (${found.length} of ${LINKS.length})`);
  assert.ok([...lines.trunks.values()].some((l) => l === null), 'some links have none');
  for (const line of found) {
    assert.equal(line.kind, 'trunk');
    assert.ok(line.length > 6000, 'a long way round (out, and back)');
    assert.equal(line.hubs.length, 2);
    assert.ok(line.trains >= 2);
    assert.equal(lines.byId(line.id), line, 'found by its id');
  }
});

test('a trunk line keeps to what a railway can do: never under the ground, no steeper than it climbs, gently bent', () => {
  for (const line of grown().found) {
    for (let i = 0; i < line.n; i++) assert.ok(line.h[i] >= line.g[i] - 1e-6, `${line.id}: never under the ground (${i})`);
    let steep = 0;
    for (let i = 0; i < line.n; i++) steep = Math.max(steep, Math.abs(line.h[(i + 1) % line.n] - line.h[i]) / line.ds);
    assert.ok(steep <= GRADE + 1e-6, `${line.id}: climbs ${steep.toFixed(3)}`);
    assert.ok(tightest(line) >= 50 - 1e-6, `${line.id}: tightest bend ${tightest(line).toFixed(0)} m`);
  }
});

test('its stations come in pairs, one on each track, on the outside of the two, a town at each end', () => {
  const { found, lines } = grown();
  for (const line of found) {
    const sts = line.stations;
    assert.ok(sts.length >= 4 && sts.length % 2 === 0, `${line.id}: a pair at each place`);
    // in the order the trains come: out along one track, and back along the other
    const names = sts.map((s) => s.name);
    const half = sts.length / 2;
    assert.deepEqual(names.slice(half).reverse(), names.slice(0, half), 'the same places coming back');
    assert.ok(names[0].endsWith('Junction') && names[half - 1].endsWith('Junction'), 'a hub at each end');
    for (const st of sts) {
      assert.equal(st.side, 1, 'the platform on the outside');
      assert.equal(lines.byId(st.id), st, 'found by its id');
      // not on the other track, which is a track's width and a platform away
      for (let i = 0; i < line.n; i++) {
        const d = Math.hypot(line.x[i] - st.x, line.z[i] - st.z);
        if (Math.abs(i - st.i) > 60 && Math.abs(i - st.i) < line.n - 60) assert.ok(d > 4.5, `${st.id}: ${d.toFixed(1)} m from the other track`);
      }
    }
  }
});

test('it keeps clear of the towns', () => {
  const { found, towns } = grown();
  for (const line of found) {
    for (let i = 0; i < line.n; i += 2) {
      const cx = Math.floor(line.x[i] / 1000);
      const cz = Math.floor(line.z[i] / 1000);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const t = towns.cell(cx + di, cz + dj);
          if (t) assert.ok(!onPlan(t, line.x[i], line.z[i], 6, t.plan), `${line.id} on ${t.id}`);
        }
      }
    }
  }
});

test('its trains are quicker than the loops’, and run to a timetable like theirs', () => {
  const { found } = grown();
  for (const line of found) {
    assert.ok(runTime(2000, line.pace) < runTime(2000) * 0.7, 'quicker');
    const tt = new Timetable(line);
    assert.equal(tt.pace, line.pace);
    const out = {};
    tt.where(0, 123, out);
    assert.ok(out.s >= 0 && out.s < line.length);
    // each station is served: a train stands at it for DWELL
    for (let k = 0; k < line.stations.length; k++) assert.ok(tt.due(k, 0).wait >= 0 && tt.due(k, 0).wait < tt.period);
    assert.ok(tt.period > DWELL * line.stations.length);
  }
});

test('what keeps clear of the rails keeps clear of a trunk line, whether or not it has been found yet', () => {
  const { found, gen, start, sites, caves, keepHike, towns } = grown();
  const line = found[0];
  // a lines that has found nothing, as the game has it when it opens
  const fresh = new Lines(gen, { start, keepClear: [clearOfPlaces(sites), clearOfCaves((a, b, c, d) => caves.inBox(a, b, c, d))], keepOff: keepHike, towns });
  const claim = railsNear(fresh, NEAR.corner);
  const m = pointAt(line, line.length * 0.37);
  const box = [m.x - 20, m.z - 20, m.x + 20, m.z + 20];
  assert.equal(claim.ready(...box), false, 'not ready: the trunk lines there have not been found');
  // found a little at a time, as the game does (the towns they run between too), until it is
  let left = 0;
  for (let turns = 0; !claim.ready(...box); turns++) {
    assert.ok(turns < 4000, 'found, in the end');
    left = fresh.pump(20) + towns.pump(20);
  }
  assert.ok(claim.holds(...box), 'the box is on the track');
  // and wanted outright, before it was found, the same
  const outright = new Lines(gen, { start, keepClear: [clearOfPlaces(sites), clearOfCaves((a, b, c, d) => caves.inBox(a, b, c, d))], keepOff: keepHike, towns });
  assert.ok(railsNear(outright, NEAR.corner).holds(...box), 'the same if asked at once');
  assert.ok(left >= 0);
});

test('where the trunk lines are is pinned', () => {
  const { found } = grown();
  const pins = found.map((l) => {
    const m = pointAt(l, l.length / 2);
    return { id: l.id, name: l.name, hubs: l.hubs, length: l.length, high: l.high, trains: l.trains, stations: l.stations.map((s) => [s.id, s.name, s.i, s.side]), start: [l.x[0], l.z[0]], middle: [m.x, m.z, m.y] };
  });
  matchesGolden(`trunks-${SEED}`, pins, { tolerance: 1e-6 });
});
