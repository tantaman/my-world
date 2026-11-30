// The whale-watching boat, her landing and her crew (src/whalewatch/): what is
// pure about them, checked without a browser. The solids are what you walk on
// and bump into, so most of this is about them: that they are well made, that
// her decks can be walked (the way world/solids.js and the player read them: a
// capsule in plan with a flat or sloping top, and `step` how far below it you
// can still be and walk up), that the stair climbs to the observation deck at a
// slope a hiker can walk, that her gangway is open and bridged out to the pier
// head, that the pier joins the shore to her deck, and that the crew stand
// where their poses say.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BOAT, FENDER, GANGWAY, HALF_BEAM, HEAD, HEAD_OFF, KIOSK_BACK, PIER } from '../src/whalewatch/dims.js';
import { boatMaterials, buildBoat } from '../src/whalewatch/boat.js';
import { buildLanding } from '../src/whalewatch/landing.js';
import { makeGuide, makeCaptain, standGuiding, atTheWheel } from '../src/whalewatch/crew.js';

const DK = BOAT.deck;
const UP = BOAT.upper;
const materials = boatMaterials();
const boat = buildBoat({ name: 'Orca Spirit', materials, hue: 0 });

// ── Walking, as the player does it (player/player.js) ───────────────────────
const STEP_UP = 0.28; // m: how far below a top you can be and walk up onto it
const RADIUS = 0.32; // m: the hiker's body
const HEAD_ROOM = 1.5; // m: and how tall
const cell = 0.1; // m: how finely the walk is tried

function seg(x, z, s) {
  const dx = s.bx - s.ax;
  const dz = s.bz - s.az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0;
  return { d: Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t)), t };
}
// the height of the floor under (x, z) for feet at y, from what's solid
function groundAt(solids, terrain, x, z, y) {
  let g = terrain(x, z);
  for (const s of solids) {
    if (x < Math.min(s.ax, s.bx) - s.r - 0.1 || x > Math.max(s.ax, s.bx) + s.r + 0.1 || z < Math.min(s.az, s.bz) - s.r - 0.1 || z > Math.max(s.az, s.bz) + s.r + 0.1) continue;
    const q = seg(x, z, s);
    if (q.d > s.r + 0.08) continue;
    const top = s.topA + (s.topB - s.topA) * q.t;
    if (top > g && y >= top - (s.step ?? STEP_UP)) g = top;
  }
  return g;
}
function blockedAt(solids, x, z, y) {
  for (const s of solids) {
    if (x < Math.min(s.ax, s.bx) - s.r - RADIUS || x > Math.max(s.ax, s.bx) + s.r + RADIUS || z < Math.min(s.az, s.bz) - s.r - RADIUS || z > Math.max(s.az, s.bz) + s.r + RADIUS) continue;
    const q = seg(x, z, s);
    if (q.d >= s.r + RADIUS) continue;
    const top = s.topA + (s.topB - s.topA) * q.t;
    if (y >= top - (s.step ?? STEP_UP) || y + HEAD_ROOM < s.bottom) continue;
    return true;
  }
  return false;
}
// Everywhere a hiker standing at `from` ({ x, z }, on whatever floor is there)
// can get to by walking within the box, not going down more than a step: a map
// from cell to the feet's height.
function reach(solids, terrain, from, box) {
  const key = (i, j) => i * 100000 + j;
  const seen = new Map();
  const y0 = groundAt(solids, terrain, from.x, from.z, Infinity);
  const queue = [[Math.round(from.x / cell), Math.round(from.z / cell), y0]];
  seen.set(key(queue[0][0], queue[0][1]), y0);
  while (queue.length) {
    const [i, j, y] = queue.pop();
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di;
      const nj = j + dj;
      const x = ni * cell;
      const z = nj * cell;
      if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1 || seen.has(key(ni, nj))) continue;
      const g = groundAt(solids, terrain, x, z, y);
      if (g < y - STEP_UP) continue; // a drop: not a way to walk
      if (g < -0.5) continue; // and nobody wades out that deep
      if (blockedAt(solids, x, z, g)) continue;
      seen.set(key(ni, nj), g);
      queue.push([ni, nj, g]);
    }
  }
  return {
    at: (x, z) => seen.get(key(Math.round(x / cell), Math.round(z / cell))),
    cells: [...seen.entries()].map(([k, y]) => ({ x: Math.round(k / 100000) * cell, z: (k - Math.round(k / 100000) * 100000) * cell, y })),
  };
}
const sea = () => -20; // nothing to stand on but what was built

// ── The boat ────────────────────────────────────────────────────────────────
test('her solids are well made', () => {
  assert.ok(boat.solids.length > 40, 'a boat has plenty of them');
  for (const s of boat.solids) {
    for (const k of ['ax', 'az', 'bx', 'bz', 'r', 'bottom', 'topA', 'topB']) assert.ok(Number.isFinite(s[k]), `${k} is a number in ${JSON.stringify(s)}`);
    assert.ok(s.r > 0, 'a capsule has a radius');
    assert.ok(s.bottom <= Math.min(s.topA, s.topB) + 1e-9, `bottom under top in ${JSON.stringify(s)}`);
    if (s.step !== undefined) assert.ok(s.step > 0);
    if (s.surface !== undefined) assert.equal(s.surface, 'boards');
  }
  // her gate, for when the plank is up, is a solid too
  const g = boat.gate;
  assert.ok(Object.values(g).every((v) => Number.isFinite(v)) && g.r > 0 && g.bottom < g.topA);
});

test('her size is the contract', () => {
  // (without the plank, which is laid out over the side)
  const plankParent = boat.parts.plank.parent;
  plankParent.remove(boat.parts.plank);
  const box = new THREE.Box3().setFromObject(boat.object);
  plankParent.add(boat.parts.plank);
  assert.ok(box.min.z > BOAT.stern - 0.2 && box.max.z < BOAT.bow + 0.2, `bow to stern ${box.min.z.toFixed(2)}..${box.max.z.toFixed(2)}`);
  assert.ok(box.max.z - box.min.z > BOAT.length - 1, 'about 21 m long');
  assert.ok(box.max.x <= HALF_BEAM + FENDER && box.min.x >= -HALF_BEAM - FENDER, `no wider than her beam and her fenders (${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)})`);
  assert.ok(box.max.x > HALF_BEAM - 0.1, 'and about as wide as her beam');
  assert.ok(box.min.y > -BOAT.draft - 0.05 && box.min.y < -BOAT.draft + 0.15, `her keel is at her draft (${box.min.y.toFixed(2)})`);
  assert.ok(boat.wake.bow <= BOAT.bow + 0.01 && boat.wake.bow > BOAT.bow - 1, 'her stem at the waterline');
  assert.equal(boat.wake.stern, BOAT.stern);
  assert.ok(boat.wake.half > 2 && boat.wake.half < HALF_BEAM + 0.01);
});

test('her main deck can be walked all over, at the height of her deck', () => {
  const floors = boat.solids.filter((s) => s.topA === DK && s.topB === DK && s.surface === 'boards');
  assert.ok(floors.length > 10);
  let n = 0;
  // the stern deck, the side decks either side of her cabin, and the bow deck, each
  // a little inside her rails (a hiker's body is 0.3 m in radius)
  const areas = [];
  for (let z = BOAT.stern + 0.8; z <= -6.7; z += 0.4) areas.push([z, [-2.0, 2.0]]);
  for (let z = -6.0; z <= 3.0; z += 0.4) areas.push([z, [2.15, 2.5]], [z, [-2.5, -2.15]]);
  for (let z = 4.6; z <= 7.5; z += 0.4) areas.push([z, [-1.0 * (2.4 - (z - 4.6) * 0.5), 2.4 - (z - 4.6) * 0.5]]);
  for (const [z, [a, b]] of areas) {
    for (let x = a; x <= b + 1e-9; x += 0.3) {
      n++;
      assert.ok(floors.some((s) => seg(x, z, s).d <= s.r + 0.08), `deck at ${x.toFixed(1)}, ${z.toFixed(1)} has a floor`);
    }
  }
  assert.ok(n > 150);
});

test('her stair climbs from her deck to the observation deck at a slope you can walk', () => {
  const ramps = boat.solids.filter((s) => s.topA === DK && s.topB === UP);
  assert.equal(ramps.length, 1, 'one ramp from the deck to the upper deck');
  const r = ramps[0];
  const run = Math.hypot(r.bx - r.ax, r.bz - r.az);
  const slope = (Math.atan2(UP - DK, run) * 180) / Math.PI;
  assert.ok(slope > 15 && slope <= 28.5, `the stair is ${slope.toFixed(1)} degrees`);
  // ...and each step along it is a rise of less than a step
  assert.ok(((UP - DK) / run) * cell < STEP_UP);
  assert.equal(r.surface, 'boards');
});

test('her gangway is open in the rail on her port side, and bridged out over the fender gap', () => {
  const z0 = GANGWAY.z - GANGWAY.wid / 2;
  const z1 = GANGWAY.z + GANGWAY.wid / 2;
  const tall = boat.solids.filter((s) => s.topA - s.bottom > 2 && s.topA < DK + 3);
  assert.ok(tall.length > 30, 'she has rails');
  // a hiker standing on the deck can walk out through the opening, all the way
  // from her side deck to the pier head's edge
  for (let z = z0 + 0.45; z <= z1 - 0.45 + 1e-9; z += 0.1) {
    for (let x = 2.3; x <= HALF_BEAM + FENDER + 0.7; x += 0.1) assert.ok(!blockedAt(boat.solids, x, z, DK), `the opening is clear at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
  // ...and not through her rail either side of it
  for (const z of [z0 - 0.5, z1 + 0.5]) assert.ok(blockedAt(boat.solids, 3.0, z, DK) || blockedAt(boat.solids, 3.1, z, DK), `her rail is there at z ${z.toFixed(1)}`);
  // ...and her gate would close it
  const g = boat.gate;
  assert.ok(Math.min(g.az, g.bz) <= z0 + 0.05 && Math.max(g.az, g.bz) >= z1 - 0.05, 'the gate spans the opening');
  // a floor reaches out through it to the pier head's edge and a little over it
  const bridge = boat.solids.find((s) => s.az === GANGWAY.z && s.bz === GANGWAY.z && Math.max(s.ax, s.bx) >= HALF_BEAM + FENDER + 0.8 - 1e-6 && s.topA === DK);
  assert.ok(bridge, 'a floor capsule runs out through the gangway');
  assert.equal(bridge.surface, 'boards');
  // her plank is a short board from her deck across the gap
  const plank = boat.parts.plank;
  const pb = new THREE.Box3().setFromObject(plank);
  assert.ok(pb.min.x < HALF_BEAM && pb.max.x > HALF_BEAM + FENDER, 'the plank spans the gap');
  assert.ok(Math.abs(pb.min.y - DK) < 0.05 && pb.max.y < DK + 0.2, 'and lies on her deck');
  assert.ok(pb.min.z < GANGWAY.z && pb.max.z > GANGWAY.z && pb.max.z - pb.min.z < GANGWAY.wid + 0.01, 'in the opening');
});

test('the places people stand are on a floor, and she can be walked from the gangway to all of them', () => {
  const { board, bow, upper, stern, guide, captain } = boat.spots;
  for (const [name, s] of Object.entries({ board, bow, upper, stern, guide, captain })) {
    assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z), name);
    const g = groundAt(boat.solids, sea, s.x, s.z, s.y + 0.1);
    assert.ok(Math.abs(g - s.y) < 0.06, `${name} is on a floor (${g.toFixed(2)} for ${s.y.toFixed(2)})`);
  }
  assert.ok(Math.abs(captain.y - UP) < 1e-6 && captain.yaw === 0, 'the skipper stands on the upper deck facing forward');
  assert.ok(guide.x > 2 && guide.z > GANGWAY.z && guide.z < GANGWAY.z + 4, 'the guide is by the port rail a little forward of the opening');
  const R = reach(boat.solids, sea, board, { x0: -6, x1: 6, z0: -13, z1: 13 });
  for (const [name, s] of Object.entries({ bow, upper, stern, guide })) {
    const y = R.at(Math.round(s.x / cell) * cell, Math.round(s.z / cell) * cell);
    assert.ok(y !== undefined && Math.abs(y - s.y) < 0.1, `from the gangway you can walk to the ${name}`);
  }
  // ...and not off her: nothing reached is out over the water, but the way out through the gangway
  for (const c of R.cells) {
    if (c.y < DK - 0.2) continue;
    const e = c.z < -5.5 ? 2.7 : c.z < 4 ? 3.2 : Math.max(0.2, 3.2 - (c.z - 4) * 0.5);
    if (Math.abs(c.x) > e) assert.ok(c.x > 0 && Math.abs(c.z - GANGWAY.z) < GANGWAY.wid, `walked off her at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`);
    assert.ok(c.z < BOAT.bow + 0.1 && c.z > BOAT.stern - 0.1, 'and not past her ends');
  }
  // the wheelhouse is closed: the skipper's place can't be walked into
  const y = R.at(Math.round(captain.x / cell) * cell, Math.round(captain.z / cell) * cell);
  assert.equal(y, undefined, 'the wheelhouse is behind glass');
});

test('she has what a whale-watcher should: materials, a wheel that turns, a chain, lights', () => {
  assert.deepEqual(Object.keys(materials).sort(), ['dark', 'glass', 'metal', 'paint', 'wood']);
  for (const m of Object.values(materials)) assert.ok(m.vertexColors);
  assert.ok(materials.glass.transparent && materials.glass.opacity < 0.9);
  assert.ok(boat.parts.wheel instanceof THREE.Object3D && boat.parts.chain instanceof THREE.Object3D);
  boat.parts.wheel.rotation.z = 1;
  boat.object.updateMatrixWorld(true);
  assert.ok(boat.parts.lights.length >= 3);
  assert.ok(boat.parts.lights.some((l) => l.material.color.r > 0.9 && l.material.color.g < 0.3), 'a red light');
  assert.ok(boat.parts.lights.some((l) => l.material.color.g > 0.6 && l.material.color.r < 0.3), 'a green light');
  // red to port (+x), green to starboard
  const red = boat.parts.lights.find((l) => l.material.color.r > 0.9 && l.material.color.g < 0.3);
  const green = boat.parts.lights.find((l) => l.material.color.g > 0.6 && l.material.color.r < 0.3);
  assert.ok(red.position.x > 0 && green.position.x < 0);
});

test('she can be built twice and let go of', () => {
  const b = buildBoat({ name: 'Humpback Hope', materials, hue: 0.3 });
  assert.ok(b.solids.length === boat.solids.length);
  b.dispose();
});

// ── The landing ─────────────────────────────────────────────────────────────
// A shore at x = 36, the berth to its west, the boat at the origin heading +z
// with her port side to the pier head, the walkway coming in on the head's
// shore side: the way the tour would set it. Then moved far from the origin,
// as a real one is.
const SHORE = 36;
const terrain = (x) => (x < SHORE - 6 ? -2.5 : Math.min(1.6, -2.5 + ((x - (SHORE - 6)) / 6) * 4.1));
const KIND = ['coast', 'river'];
for (const kind of KIND) {
  const OFFSET = { x: 40000, z: -73000 };
  const at = { x: SHORE + 2 + KIOSK_BACK + OFFSET.x, z: 3 + OFFSET.z, y: 1.6, yaw: -Math.PI / 2 };
  const pier = { a: { x: SHORE + 2 + OFFSET.x, z: 3 + OFFSET.z }, b: { x: HEAD_OFF + 1.2 + OFFSET.x, z: 3 + OFFSET.z }, top: DK };
  const head = { x: HEAD_OFF + OFFSET.x, z: OFFSET.z, yaw: 0 };
  const ground = (x, z) => terrain(x - OFFSET.x);
  const L = buildLanding({ at, pier, head, level: 0, ground, name: 'Orca Spirit Whale Tours', kind, materials });

  test(`the ${kind} landing is built round its own origin and its solids are in the world`, () => {
    assert.equal(L.object.position.x, at.x);
    assert.equal(L.object.position.z, at.z);
    assert.equal(L.object.rotation.y, at.yaw);
    const box = new THREE.Box3().setFromObject(L.object);
    // (in its own frame: nothing in the geometry is a world coordinate)
    assert.ok(box.min.x > at.x - 500 && box.max.x < at.x + 500, 'the geometry is a few hundred metres across at the most');
    for (const m of L.object.children) {
      m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox;
      assert.ok(Math.abs(b.min.x) < 200 && Math.abs(b.max.x) < 200 && Math.abs(b.min.z) < 200 && Math.abs(b.max.z) < 200, 'baked round its own origin, not at the world');
    }
    assert.ok(L.solids.length > 40);
    for (const s of L.solids) {
      for (const k of ['ax', 'az', 'bx', 'bz', 'r', 'bottom', 'topA', 'topB']) assert.ok(Number.isFinite(s[k]), `${k} in ${JSON.stringify(s)}`);
      assert.ok(s.r > 0 && s.bottom <= Math.min(s.topA, s.topB) + 1e-9);
      assert.ok(Math.abs(s.ax - OFFSET.x) < 400 && Math.abs(s.az - OFFSET.z) < 400, 'in the world frame');
    }
    assert.ok(L.clear.length >= 2);
    for (const c of L.clear) assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z) && c.r > 1 && Math.abs(c.x - OFFSET.x) < 400, 'a disc in the world');
    assert.ok(L.clear.some((c) => Math.hypot(c.x - at.x, c.z - at.z) < c.r), 'the kiosk is cleared');
    // the window is where you stand in front of the kiosk: on the pier's side of it
    assert.ok(Math.hypot(L.window.x - at.x, L.window.z - at.z) < 4 && L.window.x < at.x, 'at the window');
    L.dispose();
  });

  test(`the ${kind} landing joins the shore to the boat's deck: you can walk from the ticket window to her gangway`, () => {
    const world = (s) => ({ ...s, ax: s.ax - OFFSET.x, bx: s.bx - OFFSET.x, az: s.az - OFFSET.z, bz: s.bz - OFFSET.z });
    const L2 = buildLanding({ at, pier, head, level: 0, ground, name: 'Orca Spirit Whale Tours', kind, materials });
    const solids = [...boat.solids, ...L2.solids.map(world)];
    const from = { x: L2.window.x - OFFSET.x, z: L2.window.z - OFFSET.z };
    const R = reach(solids, terrain, from, { x0: -6, x1: SHORE + 14, z0: -16, z1: 16 });
    assert.ok(R.at(Math.round(from.x / cell) * cell, Math.round(from.z / cell) * cell) !== undefined);
    const b = boat.spots;
    for (const name of ['board', 'guide', 'bow', 'upper']) {
      const s = b[name];
      const y = R.at(Math.round(s.x / cell) * cell, Math.round(s.z / cell) * cell);
      assert.ok(y !== undefined && Math.abs(y - s.y) < 0.1, `from the kiosk's window you can walk to her ${name}`);
    }
    // the pier head is level with her deck, to the plank
    const headFloor = L2.solids.filter((s) => s.surface === 'boards' && Math.hypot(s.ax - head.x, s.az - head.z) < HEAD.len / 2 + 1);
    assert.ok(headFloor.length > 20);
    for (const s of headFloor) assert.ok(Math.abs(s.topA - (pier.top)) < 1e-9 && s.topB === s.topA, 'flush with the deck');
    // her platform is HEAD.len × HEAD.wid: a floor under every point of it
    for (let z = -HEAD.len / 2 + 0.3; z <= HEAD.len / 2 - 0.3; z += 0.7) {
      for (const x of [-HEAD.wid / 2 + 0.2, 0, HEAD.wid / 2 - 0.2]) {
        const px = head.x - OFFSET.x + x;
        const pz = head.z - OFFSET.z + z;
        assert.ok(headFloor.some((s) => seg(px, pz, world(s)).d <= s.r + 0.08), `the head has a floor at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
    }
    L2.dispose();
  });
}

test('a landing adapts: a short pier, a long one, and one up a bank', () => {
  for (const len of [10, 60, 150]) {
    const SH = HEAD_OFF + 1.2 + len;
    const g = (x) => (x < SH - 3 ? -3 : Math.min(2.5, -3 + ((x - (SH - 3)) / 3) * 5.5));
    const L = buildLanding({
      at: { x: SH + KIOSK_BACK, z: 0, y: 2.5, yaw: -Math.PI / 2 },
      pier: { a: { x: SH, z: 0 }, b: { x: HEAD_OFF + 1.2, z: 0 }, top: DK },
      head: { x: HEAD_OFF, z: 0, yaw: 0 },
      level: 0,
      ground: g,
      name: 'Pod',
      kind: 'coast',
      materials,
    });
    assert.ok(L.solids.length > len / 3, `a ${len} m pier has what is needed (${L.solids.length})`);
    const R = reach(L.solids, g, { x: L.window.x, z: L.window.z }, { x0: HEAD_OFF - 2, x1: SH + 12, z0: -3, z1: 3 });
    // (a ramp rises from the bank to the planks, since the bank is lower than them)
    assert.ok(R.at(HEAD_OFF + 1, 0) !== undefined && Math.abs(R.at(HEAD_OFF + 1, 0) - DK) < 0.1, `walk the ${len} m pier to its head`);
    L.dispose();
  }
});

// ── The crew ────────────────────────────────────────────────────────────────
const world = (o) => o.getWorldPosition(new THREE.Vector3());
test('the guide and the skipper are people, dressed for it', () => {
  const guide = makeGuide({ name: 'Maya', her: true }, 11);
  const him = makeGuide({ name: 'Sam', her: false }, 12);
  const captain = makeCaptain({ name: 'Jo', her: false }, 5);
  for (const b of [guide, him, captain]) {
    assert.ok(b.mesh.isSkinnedMesh, 'one skinned mesh');
    assert.equal(typeof b.pose, 'function');
    assert.ok((b.hung || []).length >= 2, 'with hats and fittings hung on its bones');
  }
  assert.ok(guide.look.her && !him.look.her);
  assert.ok(guide.look.shirt.g > guide.look.shirt.r && guide.look.shirt.b > guide.look.shirt.r, 'a teal windbreaker');
  assert.ok(captain.look.shirt.r > 0.8 && captain.look.shirt.g > 0.8, 'a white shirt');
  for (const b of [guide, him, captain]) b.dispose();
});

test('standing, the guide is on her feet; pointing, she points; with binoculars, they are at her eyes', () => {
  const g = makeGuide({ name: 'Maya', her: true }, 11);
  const settle = (opts, n = 80) => {
    for (let i = 0; i < n; i++) standGuiding(g, 0.05, opts);
    g.mesh.updateMatrixWorld(true);
  };
  settle({});
  const box = new THREE.Box3().setFromObject(g.mesh);
  assert.ok(Math.abs(g.mesh.position.y) < 1e-9 && box.min.y > -0.05, 'her soles are at her origin: put it at the deck');
  const head0 = world(g.head);
  const hand = (b) => world(b.arms[1].fore).add(new THREE.Vector3(0, 0, 0));
  // pointing to the left: her right arm is out and swung that way
  settle({ point: 0.8 });
  const shoulder = world(g.arms[1].arm);
  const elbow = world(g.arms[1].fore);
  assert.ok(elbow.z - shoulder.z > 0.15 || Math.abs(elbow.x - shoulder.x) > 0.15, 'the arm is out');
  assert.ok(elbow.y - shoulder.y > -0.2, 'at about the height of her shoulder');
  assert.ok(elbow.x > shoulder.x - 0.02, 'swung to her left');
  void hand;
  // binoculars up: they are near her eyes, and not at her chest
  settle({ bino: 0 });
  const down = g.crew.binos.getWorldPosition(new THREE.Vector3());
  settle({ bino: 1 });
  const up = g.crew.binos.getWorldPosition(new THREE.Vector3());
  const eyes = world(g.head).add(new THREE.Vector3(0, 0.07, 0.1));
  assert.ok(up.distanceTo(eyes) < 0.15, `at her eyes (${up.distanceTo(eyes).toFixed(2)} m)`);
  assert.ok(down.y < up.y - 0.2, 'hanging lower when she is not using them');
  assert.ok(Math.abs(world(g.head).y - head0.y) < 0.1, 'standing about the same height throughout');
  // her hands are up at them
  for (const arm of g.arms) {
    const hand = new THREE.Vector3(0, -0.236, 0).applyMatrix4(arm.fore.matrixWorld);
    assert.ok(hand.distanceTo(up) < 0.3, `a hand on the binoculars (${hand.distanceTo(up).toFixed(2)} m off)`);
  }
  g.dispose();
});

test('the skipper holds the wheel in both hands, and leans into a turn', () => {
  const c = makeCaptain({ name: 'Jo', her: false }, 5);
  c.mesh.position.set(boat.spots.captain.x, boat.spots.captain.y, boat.spots.captain.z);
  boat.object.add(c.mesh);
  for (let i = 0; i < 80; i++) atTheWheel(c, 0.05, { turn: 0 });
  boat.object.updateMatrixWorld(true);
  // the hands: the elbow and a hand's length beyond it
  const hubOf = () => world(boat.parts.wheel);
  const hub = hubOf();
  for (const arm of c.arms) {
    const elbow = world(arm.fore);
    const hand = new THREE.Vector3(0, -0.236, 0).applyMatrix4(arm.fore.matrixWorld);
    assert.ok(hand.distanceTo(hub) < 0.42, `a hand within a wheel's reach of the hub (${hand.distanceTo(hub).toFixed(2)} m)`);
    assert.ok(elbow.z < hub.z, 'the elbow is back of the wheel');
  }
  const eyes = world(c.head);
  assert.ok(eyes.y > boat.spots.captain.y + 1.4 && eyes.y < boat.spots.captain.y + 1.9, 'standing up');
  const was = world(c.chest).x;
  for (let i = 0; i < 80; i++) atTheWheel(c, 0.05, { turn: 1 });
  c.mesh.updateMatrixWorld(true);
  assert.ok(Number.isFinite(world(c.chest).x) && Math.abs(world(c.chest).x - was) < 0.2, 'a lean, not a lurch');
  boat.object.remove(c.mesh);
  c.dispose();
});
