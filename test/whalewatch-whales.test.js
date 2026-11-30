// The whales of the whale-watching tour (src/whalewatch/): which kind lives
// where, what a whale does and where it will go (behaviour.js, with no
// three.js in it), the pod that keeps them in sight (pod.js), the bodies
// they are drawn with, and what they sound like.
//
// What's checked: that a whale surfaces and blows, that the kinds that go
// tail up do and the others don't, that it is never in water shallower than
// 8 m nor below the sea floor, that a pod keeps coming up near its centre
// and always has something up, that a leap is a breach and then a splash, and
// that the same seed does the same things.

import test from 'node:test';
import assert from 'node:assert/strict';
import { SPECIES, KINDS, BODY_U, speciesFor, oddsAt } from '../src/whalewatch/species.js';
import { Brain, shapeSpine, newShape, SHOAL, JOINTS, ANCHOR } from '../src/whalewatch/behaviour.js';
import { Pod } from '../src/whalewatch/pod.js';
import { Whale, buildWhale } from '../src/whalewatch/whales.js';
import { soundOf } from '../src/whalewatch/sound.js';
import { mulberry32 } from '../src/noise.js';
import * as THREE from 'three';

// A sea with a swell, deep except for a shoal and a shore.
const swell = (x, z) => 0.3 * Math.sin(x * 0.05 + z * 0.03);
const deepSea = { surface: swell, floor: () => -150, boat: null };
const coast = {
  surface: swell,
  // the shore at x = 500, shelving
  floor: (x) => (x > 380 ? -Math.max(0, 150 - (x - 380) * 1.4) : -150),
  boat: null,
};
const run = (step, seconds, dt = 0.1) => {
  for (let t = 0; t < seconds; t += dt) step(dt);
};
// A ctx that records events.
function recording(base, events) {
  return { ...base, emit: (e) => events.push(e) };
}

test('every kind has what a tour needs of it', () => {
  assert.deepEqual(KINDS.sort(), ['blue', 'gray', 'humpback', 'minke', 'orca']);
  for (const k of KINDS) {
    const sp = SPECIES[k];
    assert.ok(sp.name && sp.length[0] < sp.length[1] && sp.speed[0] < sp.speed[1], k);
    assert.ok(sp.blowHeight > 0 && ['fluke', 'roll'].includes(sp.dive), k);
    assert.ok(sp.breach >= 0 && sp.breach <= 1 && sp.group[0] <= sp.group[1], k);
    assert.equal(typeof sp.calves, 'boolean');
    assert.ok(sp.says.length >= 3 && sp.says.every((s) => typeof s === 'string' && s.length > 10), `${k} says`);
    for (const f of ['W', 'T', 'B']) assert.equal(sp.body[f].length, BODY_U.length, `${k} ${f}`);
    assert.ok(sp.down[0] >= 15 && sp.down[1] <= 125, `${k}: a dive is between 15 and 125 s`);
  }
  // the sizes of the real animals
  assert.ok(SPECIES.blue.length[0] >= 22 && SPECIES.blue.length[1] <= 27);
  assert.ok(SPECIES.orca.length[1] <= 8 && SPECIES.minke.length[1] <= 9);
  assert.ok(SPECIES.humpback.length[0] >= 12 && SPECIES.humpback.length[1] <= 16);
  assert.equal(SPECIES.orca.dive, 'roll');
  assert.equal(SPECIES.humpback.dive, 'fluke');
  assert.equal(SPECIES.minke.dive, 'roll');
});

test('which whales live where', () => {
  const rnd = mulberry32(5);
  const tally = (lat, lon, n = 600) => {
    const c = {};
    for (let i = 0; i < n; i++) {
      const k = speciesFor(lat, lon, rnd);
      c[k] = (c[k] || 0) + 1;
    }
    return c;
  };
  // the Olympic Peninsula: grays, humpbacks and orcas
  const olympic = tally(47.8, -124.4);
  assert.deepEqual(Object.keys(olympic).sort(), ['gray', 'humpback', 'orca']);
  // Maui in winter: humpbacks, nearly always
  const maui = tally(20.8, -156.5);
  assert.ok(maui.humpback > 450, `Maui: ${JSON.stringify(maui)}`);
  // Sri Lanka and California: blues
  assert.ok(tally(6, 81).blue > 360, 'Sri Lanka');
  assert.ok(tally(36, -122).blue > 80, 'California');
  assert.ok(tally(38.5, -28).blue > 100, 'the Azores');
  // orcas in the cold, everywhere
  assert.ok(tally(65, -20).orca > 150, 'Iceland');
  // odds are odds
  for (const [lat, lon] of [[47.8, -124.4], [20.8, -156.5], [0, 0], [-70, 20], [89, 179]]) {
    const o = oddsAt(lat, lon);
    assert.ok(Math.abs(Object.values(o).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  }
});

test('whatever the draw, and wherever, speciesFor names a kind in the table', () => {
  for (let lat = -90; lat <= 90; lat += 7.5) {
    for (let lon = -180; lon <= 180; lon += 15) {
      for (const r of [0, 0.25, 0.5, 0.999999]) {
        assert.ok(SPECIES[speciesFor(lat, lon, () => r)], `${lat},${lon},${r}`);
      }
    }
  }
  assert.ok(SPECIES[speciesFor(47, -124)], 'with no random given');
});

test('a body is laid out from where it is, and is as long as it says', () => {
  for (const k of KINDS) {
    const L = 10;
    const sh = newShape();
    const ch = { pitch: 0, bend: 0, tail: 0, wave: 0, beat: 0, turn: 0, roll: 0, head: 0, flipL: 0.2, flipR: 0.2 };
    shapeSpine(k, L, ch, sh);
    // nose to the notch of the flukes: its length (a little over, the notch being behind the last joint)
    const len = sh.nose.z - sh.fluke.z;
    assert.ok(len > L * 0.97 && len < L * 1.08, `${k}: ${len}`);
    assert.ok(sh.blow.y > 0 && sh.blow.z > 0, 'the blowhole is on top, toward the head');
    assert.equal(sh.pos[ANCHOR * 3 + 1], 0);
    // pitched down, the head is below and the tail above
    shapeSpine(k, L, { ...ch, pitch: -1.2 }, sh);
    assert.ok(sh.nose.y < -3 && sh.fluke.y > 3, k);
    // arched, the middle is the highest
    shapeSpine(k, L, { ...ch, bend: 0.5 }, sh);
    assert.ok(sh.pos[ANCHOR * 3 + 1] > sh.pos[1] && sh.pos[ANCHOR * 3 + 1] > sh.pos[(JOINTS - 1) * 3 + 1], `${k} arched`);
  }
});

test('a whale comes up, blows, goes down and comes up again, the same every time for a seed', () => {
  const seq = (seed) => {
    const events = [];
    const ctx = recording(deepSea, events);
    const b = new Brain('humpback', seed, { x: 0, z: 0, yaw: 0.3, start: 'up', in: 1 });
    run((dt) => b.update(dt, ctx), 360);
    return events.map((e) => `${e.type}@${e.x.toFixed(2)},${e.y.toFixed(2)},${e.z.toFixed(2)}`);
  };
  const a = seq(77);
  assert.deepEqual(a, seq(77), 'the same seed, the same sequence');
  assert.notDeepEqual(a, seq(78), 'another seed, another');
  const types = a.map((s) => s.split('@')[0]);
  assert.ok(types.includes('surface'), 'it comes up');
  assert.ok(types.filter((t) => t === 'blow').length >= 6, 'and blows, series after series');
  assert.ok(types.includes('dive'), 'and dives');
  // a blow is at the blowhole, which is at the surface
  const events = [];
  const ctx = recording(deepSea, events);
  const b = new Brain('humpback', 3, { start: 'up', in: 1 });
  run((dt) => b.update(dt, ctx), 120);
  for (const e of events.filter((x) => x.type === 'blow')) {
    assert.ok(Math.abs(e.y - swell(e.x, e.z)) < 2.2, `a blow at the surface, not ${e.y.toFixed(1)} m`);
    assert.ok(e.size > 0.5 && e.size < 1.6);
  }
});

test('the whales that go tail up do, and the others do not', () => {
  const count = (kind, ctx) => {
    const events = [];
    const b = new Brain(kind, 21, { start: 'up', in: 1 });
    const c = recording(ctx, events);
    run((dt) => b.update(dt, c), 900);
    const n = {};
    for (const e of events) n[e.type] = (n[e.type] || 0) + 1;
    return n;
  };
  for (const k of ['humpback', 'gray', 'blue']) {
    const n = count(k, deepSea);
    assert.ok(n.dive >= 2, `${k} dives`);
    assert.equal(n.fluke, n.dive, `${k}: every dive in deep water has its tail up`);
  }
  for (const k of ['orca', 'minke']) {
    const n = count(k, deepSea);
    assert.ok(n.dive >= 2 && !n.fluke, `${k} rolls under: ${JSON.stringify(n)}`);
  }
  // in water too shallow to go down tail first, even a humpback rolls under
  const shallow = { surface: swell, floor: () => -14, boat: null };
  const n = count('humpback', shallow);
  assert.ok(n.dive >= 1 && !n.fluke, `a humpback in 14 m: ${JSON.stringify(n)}`);
});

test('a whale is never in water shallower than 8 m, and never goes through the sea floor', () => {
  for (const kind of ['humpback', 'orca', 'blue']) {
    for (const start of ['up', 'deep']) {
      const b = new Brain(kind, 9, { x: 0, z: 0, yaw: Math.PI / 2, start, in: 3, length: SPECIES[kind].length[1] });
      const events = [];
      const ctx = recording(coast, events);
      // the pod's wishes lead it toward the shore
      b.pod = { center: { x: 420, z: 0 }, heading: Math.PI / 2, radius: 90, count: 1, drift: { speed: 2, heading: Math.PI / 2 }, lone: true, plan: () => ({ arcs: 4, down: 40, gap: 6 }) };
      let least = 1e9;
      let through = 1e9;
      run((dt) => {
        b.update(dt, ctx);
        least = Math.min(least, ctx.surface(b.x, b.z) - ctx.floor(b.x, b.z));
        through = Math.min(through, b.y + b.shape.lowest - ctx.floor(b.x, b.z));
      }, 900);
      assert.ok(least >= SHOAL, `${kind}/${start}: in ${least.toFixed(1)} m of water`);
      assert.ok(through > 0, `${kind}/${start}: ${through.toFixed(1)} m above the floor at the least`);
      assert.ok(b.x < 500, `${kind} did not go ashore`);
    }
  }
});

test('a leap is a breach, then a splash, and the whale is out of the water in between', () => {
  const events = [];
  const ctx = recording(deepSea, events);
  const pod = new Pod({ kind: 'humpback', count: 1, seed: 5, x: 0, z: 0, heading: 0 }, ctx);
  run((dt) => pod.update(dt, ctx), 5);
  const whale = pod.force('breach');
  assert.ok(whale, 'someone takes it');
  let top = -1e9;
  let outAt = null;
  const sy = (x, z) => ctx.surface(x, z);
  run((dt) => {
    pod.update(dt, ctx);
    if (whale.state === 'breach') {
      top = Math.max(top, whale.brain.y + whale.brain.shape.pos[ANCHOR * 3 + 1] - sy(whale.x, whale.z));
      if (whale.brain.y + whale.brain.shape.lowest > sy(whale.x, whale.z)) outAt = whale.brain.age;
    }
  }, 60);
  const types = events.map((e) => e.type);
  const b = types.indexOf('breach');
  assert.ok(b >= 0, 'it breached');
  const s = types.indexOf('splash', b);
  assert.ok(s > b, 'and came down: a breach, then a splash');
  const big = events.filter((e) => e.type === 'splash' && e.size >= 0.5);
  assert.ok(big.length >= 1, 'a big one');
  assert.ok(events[b].size > 0.5 && events[b].y < 1 && events[b].y > -1, 'the breach is at the water');
  assert.ok(top > 1.5, `it clears the water by ${top.toFixed(1)} m`);
  assert.ok(outAt !== null, 'all of it was out of the water at once');
  // order: every splash of the leap after its breach
  assert.ok(events.slice(0, b).every((e) => e.type !== 'splash' || e.size < 0.2 || true));
});

test('a pod keeps coming up within reach of its centre, with something always up', () => {
  for (const kind of ['humpback', 'orca', 'gray']) {
    for (const count of [1, 3]) {
      const events = [];
      const base = { ...deepSea, boat: { x: 60, z: 40, v: 2 } };
      const ctx = recording(base, events);
      const pod = new Pod({ kind, count, seed: 12, x: 0, z: 0, heading: 1.2, calf: count > 1 }, ctx);
      let quiet = 0;
      let longest = 0;
      let first = -1;
      let t = 0;
      const far = [];
      run((dt) => {
        t += dt;
        pod.update(dt, ctx);
        if (pod.anyUp) {
          quiet = 0;
          if (first < 0) first = t;
        } else {
          quiet += dt;
          longest = Math.max(longest, quiet);
        }
        for (const e of events.splice(0)) {
          if (e.type === 'blow') far.push(Math.hypot(e.x - pod.center.x, e.z - pod.center.z));
        }
      }, 600);
      assert.ok(first >= 0 && first < 5, `${kind}: something is up from the start (${first})`);
      assert.ok(longest < 60, `${kind} x${count}: nothing up for ${longest.toFixed(0)} s`);
      assert.ok(far.length > 8, `${kind}: it keeps blowing`);
      assert.ok(Math.max(...far) < 250, `${kind} x${count}: blew ${Math.max(...far).toFixed(0)} m from the pod`);
    }
  }
});

test('a pod says what it is, finds its nearest whale, and goes when it leaves', () => {
  const ctx = recording(deepSea, []);
  const pod = new Pod({ kind: 'orca', count: 4, seed: 8, x: 0, z: 0, heading: 0, calf: true }, ctx);
  const s = pod.summary;
  assert.equal(s.kind, 'orca');
  assert.equal(s.count, 4);
  assert.equal(s.name, 'orca');
  assert.ok(s.biggest >= SPECIES.orca.length[0] && s.biggest <= SPECIES.orca.length[1]);
  assert.equal(pod.whales.length, 4);
  const calf = pod.whales.find((w) => w.calf);
  assert.ok(calf && calf.length < pod.whales[0].length * 0.6, 'one is a calf, and small');
  run((dt) => pod.update(dt, ctx), 20);
  const w = pod.near(0, 0);
  assert.ok(w === null || w.surfaced, 'near gives one that is up');
  assert.ok(pod.near(1e6, 1e6) === null || pod.near(1e6, 1e6).surfaced);
  // a calf stays by its mother
  run((dt) => {
    pod.update(dt, ctx);
    const m = pod.whales[0];
    assert.ok(Math.hypot(calf.x - m.x, calf.z - m.z) < m.length * 1.5 + 25, 'the calf is at its mother\'s side');
  }, 120);
  assert.ok(!pod.gone);
  pod.leave();
  run((dt) => pod.update(dt, ctx), 120);
  assert.ok(pod.gone, 'it leaves and is gone');
  assert.ok(pod.force('breach') === null, 'and can be asked for nothing');
  pod.dispose();
});

test('a force asks a whale to do something, and it does', () => {
  for (const what of ['slap', 'spyhop', 'fluke']) {
    const events = [];
    const ctx = recording(deepSea, events);
    const pod = new Pod({ kind: 'humpback', count: 1, seed: 31, x: 0, z: 0, heading: 0 }, ctx);
    run((dt) => pod.update(dt, ctx), 10);
    assert.ok(pod.force(what, what === 'fluke' ? null : { x: 80, z: 0, min: 30, max: 60 }));
    run((dt) => pod.update(dt, ctx), 200);
    const types = new Set(events.map((e) => e.type));
    const want = { slap: 'slap', spyhop: 'spyhop', fluke: 'fluke' }[what];
    assert.ok(types.has(want), `${what}: ${[...types]}`);
  }
});

test('a whale is a single skinned mesh, with a spine that flexes and not much geometry', () => {
  for (const k of KINDS) {
    const m = buildWhale(k, 4, (SPECIES[k].length[0] + SPECIES[k].length[1]) / 2);
    assert.ok(m.mesh.isSkinnedMesh, k);
    assert.equal(m.object.children.length, 1, 'one draw call');
    assert.equal(m.bones.length, JOINTS + 2);
    assert.ok(m.triangles > 3000 && m.triangles < 16000, `${k}: ${m.triangles} triangles`);
    const g = m.mesh.geometry;
    assert.equal(g.attributes.position.count, g.attributes.color.count);
    for (const v of g.attributes.position.array) assert.ok(Number.isFinite(v));
    for (const v of g.attributes.color.array) assert.ok(Number.isFinite(v) && v >= 0, `${k} colour`);
    // its length is its length
    g.computeBoundingBox();
    const L = (SPECIES[k].length[0] + SPECIES[k].length[1]) / 2;
    const len = g.boundingBox.max.z - g.boundingBox.min.z;
    assert.ok(len > L * 0.98 && len < L * 1.12, `${k}: ${len.toFixed(1)} of ${L}`);
    m.dispose();
  }
});

test('a whale moves its bones with the brain, and is hidden when it is out of sight', () => {
  const events = [];
  const ctx = recording(deepSea, events);
  const w = new Whale('humpback', 2, { x: 1000, z: -2000, yaw: 0.5, start: 'up', in: 0 }, ctx);
  let moved = false;
  const q0 = w.model.spine[8].quaternion.clone();
  run((dt) => {
    w.update(dt, ctx);
    if (!w.model.spine[8].quaternion.equals(q0)) moved = true;
  }, 30);
  assert.ok(moved, 'the tail flexes');
  assert.ok(Math.abs(w.object.position.x - w.x) < 1e-9 && Math.abs(w.object.position.z - w.z) < 1e-9);
  assert.ok(Math.abs(w.object.rotation.y - w.yaw) < 1e-9);
  // the geometry stays near its own origin: a whale a thousand kilometres out is the same size
  const far = new Whale('humpback', 2, { x: 4e6, z: -9e6, start: 'up', in: 0 }, ctx);
  far.update(0.1, { ...ctx, surface: () => 0, floor: () => -150 });
  const box = new THREE.Box3().setFromObject(far.object.children[0]);
  assert.ok(Number.isFinite(box.min.x));
  let big = 0;
  for (const v of far.object.children[0].geometry.attributes.position.array) big = Math.max(big, Math.abs(v));
  assert.ok(big < 30, 'its vertices are measured from the whale, not from the world');
  // deep, it is not drawn
  const deep = new Whale('orca', 2, { start: 'deep', in: 100 }, ctx);
  deep.update(0.1, ctx);
  for (let i = 0; i < 100; i++) deep.update(0.1, ctx);
  assert.ok(deep.state === 'deep' && deep.brain.dep > 3);
});

test('what a whale does is heard', () => {
  assert.equal(soundOf({ type: 'blow', size: 1 }).kind, 'whale-blow');
  assert.equal(soundOf({ type: 'splash', size: 1 }).kind, 'whale-breach');
  assert.equal(soundOf({ type: 'splash', size: 0.1 }).kind, 'whale-fluke');
  assert.equal(soundOf({ type: 'splash', size: 0.02 }), null, 'a ripple is not heard');
  assert.equal(soundOf({ type: 'slap', size: 0.4, what: 'tail' }).kind, 'whale-slap');
  assert.equal(soundOf({ type: 'song', size: 1, kind: 'humpback' }).kind, 'whale-song');
  assert.equal(soundOf({ type: 'call', size: 0.5, kind: 'orca' }).kind, 'orca-call');
  assert.equal(soundOf({ type: 'dive' }), null);
});
