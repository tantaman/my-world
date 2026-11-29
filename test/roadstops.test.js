// Roadside stops: where the gas stations and motels are (grown from the seed
// beside a road, and pinned, since each is a place people track), what's
// where in one (a restroom you can use), and the man in the next stall.

import test from 'node:test';
import assert from 'node:assert/strict';
import { Stops, stopsOf, namesOf, clearOf, lotTop, START_CLEAR, OTHER_ROAD, FROM_GATE } from '../src/roadstops/stops.js';
import * as P from '../src/roadstops/plan.js';
import { Neighbour, BITS } from '../src/roadstops/neighbour.js';
import { Dealers, clearOf as dealerClear } from '../src/cars/dealers.js';
import { nearest, pointAt, WIDE } from '../src/roads/roads.js';
import { toWorld } from '../src/world/frame.js';
import { LANDS } from '../src/world/lands.js';
import { roadsWorld } from './helpers/roadsWorld.js';
import { matchesGolden } from './helpers/golden.js';

const SEED = 20261119;
// The part of the world looked at: west of the start, where (on the first
// land) a paved road between two towns has a gas station.
const BOX = [-3000, 800, -1800, 1800];

function stopsWorld(seed, land = 1) {
  const w = roadsWorld(seed, land);
  const dkeep = dealerClear({ gen: w.gen, reaches: w.keepHike, clear: w.there.clear, lines: w.lines, towns: w.towns });
  const dealers = new Dealers(w.gen, { towns: w.towns, roads: w.roads, keepOff: dkeep, ready: w.there.ready });
  const keepOff = clearOf({ landforms: w.landforms, there: w.there, towns: w.towns, lines: w.lines, dealers, start: w.start });
  return { ...w, dealers, keepOff, stops: new Stops(w.gen, { roads: w.roads, keepOff }) };
}

// ── Which roads have which ──────────────────────────────────────────────────

test('a road long enough may have a gas station and a motel; a short one has none, and it’s the same every time', () => {
  const road = (id, surface, length) => ({ id, surface, length, fromName: 'Ashby', toName: 'Pellerin' });
  assert.deepEqual(stopsOf(road('road:0:0:e', 'paved', 400), SEED), []);
  assert.deepEqual(stopsOf(road('road:0:0:e', 'dirt', 4000), SEED), []);
  let gas = 0;
  let motel = 0;
  for (let i = 0; i < 400; i++) {
    const r = road(`road:${i}:${-i}:${i % 2 ? 'e' : 's'}`, i % 3 ? 'paved' : 'gravel', 1800);
    const k = stopsOf(r, SEED);
    assert.deepEqual(stopsOf(r, SEED), k, 'the same every time');
    if (k.includes('gas')) gas++;
    if (k.includes('motel')) motel++;
  }
  assert.ok(gas > 200 && gas < 340 && motel > 120 && motel < 280, `most have a gas station, fewer a motel (${gas}, ${motel} of 400)`);
  const n = namesOf(road('road:1:2:e', 'paved', 2000), 'gas', SEED);
  assert.ok(n.name && n.words && n.price >= 3.19 && n.price < 3.9, JSON.stringify(n));
  assert.equal(namesOf(road('road:1:2:e', 'paved', 2000), 'motel', SEED).price, null);
});

// ── Where they are ──────────────────────────────────────────────────────────

test('a stop fronts its road, out in the country, on flat dry ground level with the road, clear of everything else', () => {
  const { stops, roads, gen, start, keepOff } = stopsWorld(SEED);
  const found = [];
  for (const road of roads.within(...BOX)) for (const s of stops.forRoad(road)) found.push([road, s]);
  assert.ok(found.length >= 1, `some round about (${found.length})`);
  const at = {};
  for (const [road, s] of found) {
    const L = s.plan[0];
    assert.equal(s.road, road.id);
    assert.ok(stopsOf(road, SEED).includes(s.kind));
    assert.ok(s.s >= FROM_GATE && s.s <= road.length - FROM_GATE, `${s.name} is out in the country (${s.s.toFixed(0)} of ${road.length.toFixed(0)} m)`);
    // its front just off the road
    const front = toWorld(s, 0, L[3]);
    assert.ok(nearest(road, front.x, front.z, at) && at.d > WIDE && at.d < WIDE + 3, `${s.name}’s lot fronts the road (${at.d.toFixed(2)} m)`);
    // its top level enough with the road to drive onto
    const p = pointAt(road, s.s);
    assert.ok(Math.abs(s.top - p.y) < 1.5, `${s.name} is level with its road (${(s.top - p.y).toFixed(2)} m)`);
    // flat and dry, its top over the ground
    let lo = Infinity;
    let hi = -Infinity;
    for (let u = L[0]; u <= L[2]; u += 4) {
      for (let v = L[1]; v <= L[3]; v += 4) {
        const q = toWorld(s, u, v);
        const h = gen.height(q.x, q.z);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
        assert.ok(gen.water.edge > 0, 'out of the water');
      }
    }
    assert.ok(hi - lo < 3.2 && s.top >= hi - 0.05, `${s.name} on flat ground, its top over it (${(hi - lo).toFixed(2)})`);
    assert.equal(lotTop(s, s.x, s.z, (x, z) => gen.height(x, z)), s.top);
    // clear of what was there first, of other roads, of where people arrive
    assert.ok(!keepOff(...s.box), `${s.name} is clear of what was there first`);
    for (const r of roads.within(s.box[0] - OTHER_ROAD, s.box[1] - OTHER_ROAD, s.box[2] + OTHER_ROAD, s.box[3] + OTHER_ROAD)) {
      if (r.id === road.id) continue;
      for (let i = 0; i < r.n; i++) assert.ok(!(r.x[i] > s.box[0] - OTHER_ROAD && r.x[i] < s.box[2] + OTHER_ROAD && r.z[i] > s.box[1] - OTHER_ROAD && r.z[i] < s.box[3] + OTHER_ROAD), `${r.id} keeps away from ${s.name}`);
    }
    assert.ok(Math.max(Math.abs(s.x - start.x), Math.abs(s.z - start.z)) > START_CLEAR, 'well away from where people first arrive');
    assert.equal(stops.byId(s.id), s);
  }
  // a gas station and a motel on the same road don't stand on each other
  for (const road of roads.within(...BOX)) {
    const [a, b] = stops.forRoad(road);
    if (a && b) assert.ok(a.box[2] < b.box[0] || b.box[2] < a.box[0] || a.box[3] < b.box[1] || b.box[3] < a.box[1], `${a.name} and ${b.name} apart`);
  }
});

for (const land of LANDS) {
  test(`seed ${SEED}${land > 1 ? ` on land ${land}` : ''}: where the stops are`, () => {
    const { stops, roads } = stopsWorld(SEED, land);
    const round = (v) => Math.round(v * 1000) / 1000;
    const list = [];
    for (const road of roads.within(...BOX).sort((a, b) => (a.id < b.id ? -1 : 1))) for (const s of stops.forRoad(road)) list.push({ id: s.id, name: s.name, x: round(s.x), z: round(s.z), yaw: round(s.yaw), top: round(s.top) });
    matchesGolden(land > 1 ? `roadstops-${SEED}-land${land}` : `roadstops-${SEED}`, list, { tolerance: 1e-6 });
  });
}

// ── What's where in one ─────────────────────────────────────────────────────

test('a lot has room for what stands on it, and the restroom has room for what’s in it', () => {
  const { W, D } = P.RESTROOM;
  for (const kind of ['gas', 'motel']) {
    const L = P.LOTS[kind];
    for (const [x0, z0, x1, z1] of P.buildingsOf(kind)) assert.ok(x0 >= L[0] && x1 <= L[2] && z0 >= L[1] && z1 <= L[3], `${kind}: its buildings on its lot`);
    const door = P.doorOf(kind);
    assert.ok(door.z < L[3] && !P.buildingsOf(kind).some(([x0, z0, x1, z1]) => door.x > x0 && door.x < x1 && door.z > z0 && door.z < z1), `${kind}: set down in the open`);
  }
  // the stalls fill the back wall from the right, the urinals to their left
  assert.ok(P.STALL_U0 > P.URINALS[1] + 0.4 && Math.abs(P.STALL_U0 + P.STALLS.n * P.STALLS.w - W) < 1e-9);
  for (let k = 0; k < P.STALLS.n; k++) {
    const seat = P.seatOf(k);
    const door = P.stallDoor(k);
    assert.ok(P.inRoom(seat.u, seat.v) && seat.v < P.STALL_FRONT, `stall ${k}: the seat is in it`);
    assert.ok(P.inRoom(door.u, door.v) && door.v > P.STALL_FRONT, `stall ${k}: in front of its door is out in the room`);
  }
  // the door is in the front wall, by the sinks' end
  assert.ok(P.DOOR.u0 > 0 && P.DOOR.u1 < P.STALL_U0 && P.SINKS.every((v) => v < -0.5 && v > -D + 1));
  assert.ok(P.inRoom(1, -1) && !P.inRoom(1, 0.5) && !P.inRoom(-0.2, -1));
});

// ── The man in the next stall ───────────────────────────────────────────────

// Plays out a neighbour for `seconds`, doing `then(t, guy)` each tenth of a second.
function play(guy, seconds, then = () => {}) {
  const said = [];
  guy.on('say', ({ text }) => said.push(text));
  for (let t = 0; t < seconds; t += 0.1) {
    then(t, guy);
    guy.update(0.1);
  }
  return said;
}

test('the phone: answer him every time, and he has to call you back', () => {
  const guy = new Neighbour(7, { bit: 'phone' });
  guy.sitDown();
  const said = play(guy, 60, (t, g) => g.asks && g.asks.word === 'answer' && g.t > g.quietUntil && g.hear('answer'));
  assert.match(said[0], /How’s it going/);
  assert.ok(said.some((s) => /what are you up to/.test(s)));
  assert.ok(said.some((s) => /call you back/.test(s) && /next stall/.test(s)), said.join(' | '));
});

test('the phone: say nothing, and he thinks he’s lost the signal', () => {
  const guy = new Neighbour(7, { bit: 'phone' });
  guy.sitDown();
  const said = play(guy, 60);
  assert.ok(said.some((s) => /Hello\?/.test(s)) && said.some((s) => /lost you/.test(s)), said.join(' | '));
  assert.ok(!said.some((s) => /weirdo/.test(s)));
});

test('the paper: his hand comes under the partition, and goes back with a roll, or without', () => {
  for (const pass of [true, false]) {
    const guy = new Neighbour(3, { bit: 'paper' });
    const hand = [];
    guy.on('hand', (on) => hand.push(on));
    guy.sitDown();
    const said = play(guy, 60, (t, g) => pass && g.asks && g.asks.word === 'pass the paper' && t > 12 && g.hear('paper'));
    assert.deepEqual(hand, [true, false], 'out, and back');
    if (pass) assert.ok(said.some((s) => /lifesaver/.test(s)), said.join(' | '));
    else assert.ok(said.some((s) => /Goodbye, sock/.test(s)), said.join(' | '));
  }
});

test('he hears what you do, and says so; flush and he tells you to wash your hands; leave without, and he says that', () => {
  const guy = new Neighbour(11, { bit: 'chatty' });
  const said = [];
  guy.on('say', ({ text }) => said.push(text));
  guy.sitDown();
  guy.update(0.1);
  guy.hear('big', 1);
  assert.equal(said.length, 1, 'a big one gets a remark');
  guy.hear('big', 1);
  assert.equal(said.length, 1, 'not two in a row');
  guy.update(8);
  guy.hear('flush');
  assert.ok(/wash|easy|travels|safe/i.test(said[said.length - 1]), said[said.length - 1]);
  const other = new Neighbour(12, { bit: 'chatty' });
  const words = [];
  other.on('say', ({ text }) => words.push(text));
  other.sitDown();
  other.update(1);
  other.hear('leave', 1);
  assert.match(words[words.length - 1], /flush|handle|leave/i);
});

test('the rival answers you with a bigger one, until you outdo him', () => {
  const guy = new Neighbour(5, { bit: 'rival' });
  const sounds = [];
  guy.on('sound', (k) => sounds.push(k));
  guy.sitDown();
  const said = play(guy, 12);
  guy.hear('fart', 0.3);
  guy.update(3);
  guy.hear('big', 1);
  const end = [];
  guy.on('say', ({ text }) => end.push(text));
  guy.update(2);
  assert.ok(sounds.filter((s) => s === 'big').length >= 2, `he lets go, and answers (${sounds})`);
  assert.ok(said.some((s) => /Sorry/.test(s)));
});

test('the shoes: he likes yours, and then he hears himself', () => {
  const guy = new Neighbour(2, { bit: 'shoes' });
  guy.sitDown();
  const said = play(guy, 40, (t, g) => g.asks && g.t > g.quietUntil && g.hear('answer'));
  assert.ok(/Nice shoes/.test(said[0]) && said.some((s) => /stop looking at your shoes/.test(s)), said.join(' | '));
});

test('when he’s done, he flushes and goes; and every bit can be had', () => {
  const guy = new Neighbour(9, { bit: 'chatty' });
  const sounds = [];
  let gone = false;
  guy.on('sound', (k) => sounds.push(k));
  guy.on('gone', () => (gone = true));
  guy.sitDown();
  play(guy, 200, (t, g) => g.asks && g.hear('answer'));
  assert.ok(gone && !guy.here && sounds.includes('flush'), 'gone, with a flush');
  const seen = new Set();
  for (let s = 1; s < 200; s++) seen.add(new Neighbour(s).bit);
  assert.deepEqual([...seen].sort(), [...BITS].sort());
});
