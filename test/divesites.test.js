// Dive spots: grown from the seed without changing what it grows, and pinned
// (a spot's id is in your save once you've dived it or are tracking it); each
// over open water of the right depth, with a bed to lay it on; and what each
// kind is made of is whole.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { growWorld, LANDS } from '../src/world/lands.js';
import { DiveSites, DIVE, NOTES } from '../src/divesites/sites.js';
import { buildSpot, disposeSpot } from '../src/divesites/look.js';
import { HIKES } from '../src/world/hikes.js';
import { Landforms } from '../src/world/landforms.js';
import { matchesGolden } from './helpers/golden.js';
import { earthAtFirst } from './helpers/earth.js';
// The real Earth under the world, as the game has it when it opens (world/earth.js).
const EARTH = await earthAtFirst();

const SEED = 20261119;
const gen = growWorld(SEED, [], 1, [], EARTH);
// the squares round the start, out to the sea off the coast, and some lakes
const AROUND = { i: [-22, 22], j: [-12, 12] };
const around = (s) => {
  const list = [];
  for (let j = AROUND.j[0]; j <= AROUND.j[1]; j++) for (let i = AROUND.i[0]; i <= AROUND.i[1]; i++) {
    const d = s.cell(i, j);
    if (d) list.push(d);
  }
  return list;
};
const sites = new DiveSites(gen);
const found = around(sites);

for (const land of LANDS) for (const seed of [SEED, 42]) {
  test(`seed ${seed}, land ${land}: where the dive spots are`, () => {
    const s = seed === SEED && land === 1 ? sites : new DiveSites(growWorld(seed, [], land, [], EARTH));
    const list = around(s).map((d) => ({ id: d.id, name: d.name, kind: d.kind, salt: d.salt, x: d.x, z: d.z, depth: d.depth, yaw: d.yaw, size: d.size }));
    assert.ok(list.length >= 10, `${list.length} squares have one`);
    matchesGolden(land > 1 ? `divesites-${seed}-land${land}` : `divesites-${seed}`, list, { tolerance: 1e-6 });
  });
}

test('spots are grown from the seed: the same every time, in the sea and in lakes', () => {
  const again = new DiveSites(growWorld(SEED, [], 1, [], EARTH));
  for (const d of found.slice(0, 40)) assert.deepEqual(again.cell(d.i, d.j), d);
  assert.ok(found.some((d) => d.salt), 'some are in the sea');
  assert.ok(found.some((d) => !d.salt), 'some are in lakes');
  const other = new DiveSites(growWorld(42, [], 1, [], EARTH));
  assert.notDeepEqual(around(other).map((d) => d.id), found.map((d) => d.id));
});

test('each is over water deep enough to dive in, on a bed it can lie on, away from the shore', () => {
  for (const d of found) {
    const here = sites.water(d.x, d.z);
    assert.ok(here, `${d.id} is over a lake or the sea`);
    assert.equal(here.salt, d.salt);
    assert.ok(d.depth >= DIVE.depth[0] && d.depth <= DIVE.depth[1], `${d.id}: ${d.depth.toFixed(1)} m of water`);
    assert.ok(Math.abs(here.bed - d.bed) < 1e-6 && Math.abs(here.level - d.level) < 1e-6);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const w = sites.water(d.x + Math.cos(a) * DIVE.room.r, d.z + Math.sin(a) * DIVE.room.r);
      assert.ok(w && w.depth >= DIVE.room.shore, `${d.id}: open water round it`);
    }
    const ok = d.salt ? ['wreck', 'reef', 'ruins'] : ['wreck', 'timber', 'pilings'];
    assert.ok(ok.includes(d.kind), `${d.id}: a ${d.kind} ${d.salt ? 'in the sea' : 'in a lake'}`);
    assert.match(NOTES[d.kind](d), /m down/);
    assert.ok(d.x >= d.i * DIVE.cell && d.x < (d.i + 1) * DIVE.cell && d.z >= d.j * DIVE.cell && d.z < (d.j + 1) * DIVE.cell, `${d.id} is in its square`);
  }
});

test('no spot is grown where a real place reaches, and everywhere else they are as they were', () => {
  // told from the hikes' cards alone: their land is never fetched here
  const landforms = new Landforms(HIKES);
  const keep = new DiveSites(gen, { keepOff: (x0, z0, x1, z1) => !!landforms.reaches(x0, z0, x1, z1) });
  for (const card of HIKES) {
    const [i, j] = DiveSites.square(...card.at);
    assert.equal(keep.cell(i, j), null, `none on ${card.id}`);
  }
  for (const d of found.slice(0, 40)) {
    const C = DIVE.cell;
    const pad = DIVE.room.r + 10;
    if (!landforms.reaches(d.i * C - pad, d.j * C - pad, (d.i + 1) * C + pad, (d.j + 1) * C + pad)) assert.deepEqual(keep.cell(d.i, d.j), d);
  }
});

test('a spot changes nothing the seed grows', () => {
  const before = found.slice(0, 20).map((d) => gen.height(d.x + 5, d.z - 5));
  const after = found.slice(0, 20).map((d) => growWorld(SEED, [], 1, [], EARTH).height(d.x + 5, d.z - 5));
  assert.deepEqual(after, before);
});

// ── What they're made of ────────────────────────────────────────────────────

for (const [kind, salt] of [['wreck', false], ['timber', false], ['pilings', false], ['wreck', true], ['reef', true], ['ruins', true]]) {
  test(`${salt ? 'a sea' : 'a lake'} ${kind} is whole geometry, on the bed and about the size of a dive spot`, () => {
    const spot = { id: 'dive:0:0', kind, salt, yaw: 0.7, size: 1.1, seed: 12345, x: 0, z: 0, bed: -10, level: 0, depth: 10 };
    // a bed that slopes a little, so each piece has to find it
    const built = buildSpot(spot, (dx, dz) => dx * 0.04 + dz * 0.02);
    const meshes = built.object.children[0].children;
    assert.ok(meshes.length >= 1);
    const box = new THREE.Box3();
    let verts = 0;
    for (const m of meshes) {
      const geo = m.geometry;
      const pos = geo.attributes.position;
      const col = geo.attributes.color;
      verts += pos.count;
      for (let i = 0; i < pos.count; i++) {
        assert.ok(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i)), 'a finite point');
        assert.ok(col.getX(i) >= 0 && col.getX(i) <= 1 && col.getY(i) >= 0 && col.getY(i) <= 1 && col.getZ(i) >= 0 && col.getZ(i) <= 1, 'a colour');
      }
      geo.computeBoundingBox();
      box.union(geo.boundingBox);
    }
    assert.ok(verts > 200, `${verts} vertices`);
    assert.ok(box.max.y - box.min.y > 1 && box.max.y - box.min.y < 20, `${(box.max.y - box.min.y).toFixed(1)} m tall`);
    assert.ok(box.max.x - box.min.x < 40 && box.max.z - box.min.z < 40, 'under 40 m across');
    assert.ok(box.min.y > -3, `nothing far under the bed (${box.min.y.toFixed(1)})`);
    // and the buoy over it is made too
    assert.ok(built.buoy.object.children[0].geometry.attributes.position.count > 30);
    disposeSpot(built);
  });
}
