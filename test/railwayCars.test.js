// The railway's saloon cars: where the seats, the tables and the walls are, so
// that the aisle and the doors can be walked and nothing else; and that the
// car, outside and in, is made of faces with no bad number in them.

import test from 'node:test';
import assert from 'node:assert/strict';
import { COACH, BAYS, SEATS, SEAT, DOOR, SALOON, seatOf, solidsOf, doorSolids, stepSolids } from '../src/railway/dims.js';
import { carSolids, toWorldFrame, inFrame, exitFrame, exitCar, nearestSeat, aisleBeside, standBody, readStand } from '../src/railway/walk.js';
import { Peers } from '../src/player/peers.js';
import { segDist } from '../src/core/geom.js';
import * as THREE from 'three';

const R = 0.32; // m: the hiker's radius (player/player.js)

// How near (x, z) is to the nearest of solids (that you'd bump into: not a floor).
const _o = { d: 0, t: 0, nx: 0, nz: 0 };
function clearance(list, x, z, y) {
  let best = Infinity;
  for (const s of list) {
    if (y + 1.4 < s.bottom || y > Math.max(s.topA, s.topB) - 0.05) continue;
    segDist(x, z, s.ax, s.az, s.bx, s.bz, _o);
    best = Math.min(best, _o.d - s.r);
  }
  return best;
}
// The car's solids in its own frame: a flat frame at the origin, the rail at 0.
const FLAT = { x: 0, z: 0, y: 0, yaw: 0 };
const walls = (side = 0) => carSolids(FLAT, side);

test('there are twelve seats, each at a different place, each facing its table', () => {
  assert.equal(SEATS, 12);
  const at = new Set();
  for (let k = 0; k < SEATS; k++) {
    const p = seatOf(k);
    at.add(`${p.x.toFixed(2)},${p.z.toFixed(2)}`);
    const bay = BAYS[k >> 2];
    // it sits to one side of its table, facing it
    assert.ok(Math.abs(Math.abs(p.z - bay) - SEAT.across) < 1e-9, `seat ${k} is across from its table`);
    assert.ok((p.z - bay) * Math.cos(p.yaw) < 0, `seat ${k} faces the table (yaw ${p.yaw})`);
    assert.ok(Math.abs(p.x) > 0.5 && Math.abs(p.x) < COACH.inner, `seat ${k} is by a window, not in the aisle`);
    assert.ok(Math.abs(p.z) < SALOON, 'and inside the saloon');
  }
  assert.equal(at.size, SEATS);
});

test('the aisle is clear from end to end, through both bulkheads', () => {
  const list = walls();
  for (let z = -SALOON - 0.7; z <= SALOON + 0.7; z += 0.1) {
    const c = clearance(list, 0, z, COACH.floor);
    assert.ok(c > R, `the aisle at z=${z.toFixed(1)} has ${c.toFixed(2)} m to spare, a hiker needs ${R}`);
  }
});

test('the walls, the ends, the tables and the chairs stop you', () => {
  const list = walls();
  for (const [x, z, what] of [
    [COACH.inner + 0.05, 0, 'the side wall'],
    [-COACH.inner - 0.05, 1.3, 'the side wall'],
    [0, COACH.body + 0.1, 'the end wall'],
    [0, -COACH.body - 0.1, 'the end wall'],
    [0.9, BAYS[1], 'a table'],
    [0.82, BAYS[0] - SEAT.across, 'a chair'],
    [-0.82, BAYS[2] + SEAT.across, 'a chair'],
    [0.9, SALOON, 'the bulkhead'],
  ]) assert.ok(clearance(list, x, z, COACH.floor) < R, `${what} at (${x}, ${z}) stops you`);
});

test('a door is a gap while it is open, and a wall while it is shut', () => {
  for (const side of [-1, 1]) {
    for (const z of [-DOOR.z, DOOR.z]) {
      const shut = carSolids(FLAT, 0);
      const open = carSolids(FLAT, side);
      assert.ok(clearance(shut, side * (COACH.inner + 0.12), z, COACH.floor) < R, `door ${side}/${z} shut`);
      // open: a hiker can walk from the aisle out through the doorway, over the step
      for (let u = 0; u <= COACH.inner + 0.3; u += 0.05) {
        const c = clearance(open, side * u, z, COACH.floor);
        assert.ok(c > R - 0.005, `the way through door ${side}/${z} has ${c.toFixed(2)} m to spare at ${u.toFixed(2)} m, a hiker needs ${R}`);
      }
    }
  }
  // the doors on the other side of the car stay shut
  assert.ok(clearance(carSolids(FLAT, 1), -(COACH.inner + 0.12), DOOR.z, COACH.floor) < R);
});

test('the step is a step: a tread between the platform and the floor', () => {
  const steps = stepSolids();
  assert.equal(steps.length, 4);
  for (const [, , , , , bottom, top] of steps) {
    assert.ok(top > 0.42 && top < COACH.floor, 'between the platform (0.42) and the floor');
    assert.ok(top - 0.42 <= 0.36 && COACH.floor - top <= 0.36, 'each rise within a hiker\'s step');
    assert.ok(bottom < top);
  }
  assert.equal(doorSolids().length, 4);
  assert.ok(solidsOf().length > 40);
});

test('frames: where it is in a car, and in the world, are each other\'s inverse', () => {
  const f = { x: 1234.5, z: -987.25, y: 11, yaw: 0.9 };
  const w = { x: 0, z: 0 };
  const l = { x: 0, z: 0 };
  for (const [lx, lz] of [[0, 0], [0.8, -2.4], [-1.1, 4.2]]) {
    toWorldFrame(f, lx, lz, w);
    inFrame(f, w.x, w.z, l);
    assert.ok(Math.abs(l.x - lx) < 1e-9 && Math.abs(l.z - lz) < 1e-9, `(${lx}, ${lz}) comes back as (${l.x}, ${l.z})`);
  }
  // a car facing +z (yaw 0) has its local +z along the world's
  toWorldFrame({ x: 0, z: 0, y: 0, yaw: 0 }, 0.5, 2, w);
  assert.ok(Math.abs(w.x - 0.5) < 1e-9 && Math.abs(w.z - 2) < 1e-9);
});

test('the camera is kept in the car: from inside, the rays end at its walls; from outside, not at all', () => {
  const o = { x: 0, y: COACH.floor + 1.4, z: 0 };
  const side = exitFrame(FLAT, o, { x: 1, y: 0, z: 0 });
  assert.ok(side > 0.9 && side < COACH.inner, `to the side wall: ${side}`);
  assert.ok(exitFrame(FLAT, o, { x: 0, y: 0, z: 1 }) > COACH.body - 1);
  assert.ok(exitFrame(FLAT, { x: 3, y: 2, z: 0 }, { x: -1, y: 0, z: 0 }) === Infinity, 'outside it is no concern of the car');
  // a car tipped on a grade, and turned: the same answer, in its own frame
  const g = new THREE.Object3D();
  g.rotation.set(-0.05, 1.2, 0, 'YXZ');
  g.position.set(500, 12, -300);
  g.updateMatrixWorld(true);
  const p = new THREE.Vector3(0, COACH.floor + 1.4, 0).applyMatrix4(g.matrixWorld);
  const d = new THREE.Vector3(1, 0, 0).transformDirection(g.matrixWorld);
  const t = exitCar(g.matrixWorld, p, d);
  assert.ok(t > 0.9 && t < COACH.inner + 0.1, `tipped: ${t}`);
});

test('you stand in the aisle beside the seat you rose from', () => {
  const l = { x: 0, z: 0 };
  for (let k = 0; k < SEATS; k++) {
    aisleBeside(k, l);
    assert.ok(Math.abs(l.x) < 0.3 && clearance(walls(), l.x, l.z, COACH.floor) > R - 0.01, `by seat ${k}`);
    const near = nearestSeat(l.x, l.z);
    assert.equal(near.seat, k, `and it is the nearest seat to you: ${near.seat}`);
  }
});

// ── What it's made of ──────────────────────────────────────────────────────
function checkGeometry(g, what) {
  const pos = g.attributes.position;
  assert.ok(pos.count > 0, `${what} has faces`);
  for (let i = 0; i < pos.array.length; i++) assert.ok(Number.isFinite(pos.array[i]), `${what}: a bad number at ${i}`);
  for (const name of ['normal', 'color']) for (let i = 0; i < g.attributes[name].array.length; i++) assert.ok(Number.isFinite(g.attributes[name].array[i]), `${what}: a bad ${name}`);
  assert.equal(g.attributes.aSurf.count, pos.count, `${what}: every vertex says what it is made of (or it isn't drawn)`);
  assert.equal(g.attributes.aUV.count, pos.count, `${what}: ...and where it is on it`);
  for (const i of g.index.array) assert.ok(i < pos.count, `${what}: an index out of range`);
  g.computeBoundingBox();
  return g.boundingBox;
}

test('the saloon is made, inside the car, with every vertex good', async () => {
  const { build } = await import('../src/railway/saloon.js');
  const { geometry, lit, material } = await build();
  const box = checkGeometry(geometry, 'the saloon');
  assert.ok(box.min.x > -COACH.half && box.max.x < COACH.half, 'inside the sides');
  assert.ok(box.min.z > -COACH.body - 0.1 && box.max.z < COACH.body + 0.1, 'inside the ends');
  assert.ok(box.min.y > COACH.floor - 0.05 && box.max.y < COACH.crown, 'between the floor and the roof');
  assert.ok(lit.attributes.position.count > 0, 'the lamps give light');
  const bake = geometry.attributes.aBake;
  assert.equal(bake.count, geometry.attributes.position.count, 'every vertex has its light baked');
  assert.equal(bake.itemSize, 4);
  for (let i = 0; i < bake.array.length; i++) assert.ok(Number.isFinite(bake.array[i]) && bake.array[i] >= 0, `a bad bake at ${i}`);
  let lamp = 0;
  let sky = 0;
  for (let i = 0; i < bake.count; i++) {
    lamp += bake.array[i * 4 + 2];
    sky += bake.array[i * 4 + 1] + bake.array[i * 4 + 3];
  }
  assert.ok(lamp > 0 && sky > 0, 'there is light from the lamps and through the windows');
  // the pictures lie on their atlases
  const uv = geometry.attributes.aUV;
  const kind = geometry.attributes.aSurf;
  let pictured = 0;
  for (let i = 0; i < kind.count; i++) {
    if (Math.floor(kind.array[i]) === 23 || Math.floor(kind.array[i]) === 24) {
      pictured++;
      assert.ok(uv.array[i * 2] >= 0 && uv.array[i * 2] <= 1 && uv.array[i * 2 + 1] >= 0 && uv.array[i * 2 + 1] <= 1, 'a picture on its atlas');
    }
  }
  assert.ok(pictured > 100, `marquetry and prints are drawn (${pictured} vertices)`);
  assert.ok(geometry.attributes.position.count < 120000, `a saloon is ${geometry.attributes.position.count} vertices: kept light enough to draw in each car`);
  assert.ok(material.isMaterial);
});

test('the car outside is made, with its windows glazed and its doors on the sides', async () => {
  const { coach } = await import('../src/railway/coach.js');
  const car = coach(new THREE.MeshStandardMaterial({ vertexColors: true }), new THREE.MeshBasicMaterial({ vertexColors: true }), { last: true });
  const meshes = [];
  car.group.traverse((o) => o.isMesh && meshes.push(o));
  for (const m of meshes) checkGeometry(m.geometry, 'a part of the car');
  assert.equal(car.trucks.length, 2);
  assert.equal(car.pivot, COACH.pivot);
  assert.ok(car.leaves[-1] && car.leaves[1], 'a door leaf each side');
  assert.ok(car.leaves[1].visible && car.leaves[-1].visible, 'shut to begin with');
  // two cars of one kind share their geometry
  const b = coach(new THREE.MeshStandardMaterial({ vertexColors: true }), new THREE.MeshBasicMaterial({ vertexColors: true }), { last: true });
  assert.equal(b.leaves[1].geometry, car.leaves[1].geometry);
});

// ── Others, seeing you walk about ──────────────────────────────────────────
test('where you are on your feet in a car is said to a centimetre, and only believed if it is in the car', () => {
  const said = standBody(0.123456, -2.987654, 1.5708);
  assert.deepEqual(said, { x: 0.12, z: -2.99, yaw: 1.57 });
  assert.deepEqual(readStand(JSON.parse(JSON.stringify(said))), said, 'it comes through the wire as it went');
  for (const bad of [null, 'x', {}, { x: 0, z: 0 }, { x: 'a', z: 0, yaw: 0 }, { x: 9, z: 0, yaw: 0 }, { x: 0, z: 40, yaw: 0 }, { x: NaN, z: 0, yaw: 0 }]) {
    assert.equal(readStand(bad), null, `not ${JSON.stringify(bad)}`);
  }
});

test('someone placed by a feature is where it says, and walks as fast as it says, not as fast as the world sees them go', () => {
  const peers = new Peers(new THREE.Scene(), () => 0);
  peers.at({ id: 'p1', x: 0, z: 0, yaw: 0, name: 'A' });
  const p = peers.get('p1');
  // the world says they are racing along at 11 m/s, as a train does; the car says they stand still
  for (let i = 0; i < 120; i++) {
    peers.at({ id: 'p1', x: i * 0.18, z: 0, yaw: 0 });
    p.pose = { x: 5, y: 1, z: 7, yaw: 1, speed: 0 };
    peers.update(1 / 60);
  }
  assert.ok(Math.abs(p.character.root.position.x - 5) < 1e-9 && Math.abs(p.character.root.position.z - 7) < 1e-9 && p.character.root.position.y === 1, 'put where it said');
  assert.ok(Math.abs(p.character.root.rotation.y - 1) < 1e-9, 'facing as it said');
  assert.ok(p.speed < 0.05, `and not running (${p.speed.toFixed(2)} m/s)`);
  p.pose = null;
  peers.at({ id: 'p1', x: 40, z: 0, yaw: 0 });
  peers.update(1 / 60);
  assert.ok(p.character.root.position.x !== 5, 'let go, they are eased on to where the world has them');
  peers.clear();
});
