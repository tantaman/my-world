// The transit network: roads, railways and airways as one graph (src/transit/).
// A route over it takes the quickest way, counting the wait for a train or a
// plane, and says what each leg is. Here it is on a small world made by hand;
// the spurs that join the real one up are in spurs.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import { Network, route, SPEED } from '../src/transit/network.js';
import { buildNetwork } from '../src/transit/graph.js';
import { SPEED as TRUNK_PACE } from '../src/railway/trunks.js';

// Two towns 3 km apart by a road that runs straight, a station at the far
// one, and an airfield 6 km beyond it, with another across the world.
function world() {
  const net = new Network();
  net.node('town:a', 'town', 'Ash', 0, 0);
  net.node('town:b', 'town', 'Birch', 3000, 0);
  net.node('station:1', 'station', 'Birch Halt', 3100, 40);
  net.node('station:2', 'station', 'Far Halt', 3100, 6000);
  net.node('station:3', 'station', 'Last Halt', 6200, 6000);
  net.node('airfield:h', 'airfield', 'Home Field', 9000, 6000);
  net.node('airfield:w', 'airfield', 'Wide Field', 900000, 0);
  net.both({ from: 'town:a', to: 'town:b', mode: 'road', length: 3000, time: 3000 / SPEED.road, via: 'road' });
  net.both({ from: 'town:b', to: 'station:1', mode: 'road', length: 150, time: 150 / SPEED.road, via: 'road' });
  // a line of three stations, and the trains go round
  net.edge({ from: 'station:1', to: 'station:2', mode: 'rail', length: 6000, time: 600, via: 'line:1', name: 'the Hollis line' });
  net.edge({ from: 'station:2', to: 'station:3', mode: 'rail', length: 3100, time: 330, via: 'line:1', name: 'the Hollis line' });
  net.edge({ from: 'station:3', to: 'station:1', mode: 'rail', length: 9000, time: 900, via: 'line:1', name: 'the Hollis line' });
  net.both({ from: 'station:3', to: 'airfield:h', mode: 'road', length: 2800, time: 2800 / SPEED.road, via: 'road' });
  net.edge({ from: 'airfield:h', to: 'airfield:w', mode: 'flight', length: 891000, time: 150, via: 'flight' });
  net.edge({ from: 'airfield:w', to: 'airfield:h', mode: 'flight', length: 891000, time: 150, via: 'flight' });
  net.linkNear();
  return net;
}
const modes = (r) => r.legs.map((l) => l.mode);

test('a road is taken where it is quicker than walking across the country', () => {
  const r = route(world(), { x: -200, z: 0 }, { x: 3400, z: 0, name: 'Birch farm' });
  assert.deepEqual(modes(r), ['walk', 'road', 'walk']);
  assert.equal(r.legs[1].from.name, 'Ash');
  assert.deepEqual([...r.legs[1].passes, r.legs[1].to.name], ['Birch', 'Birch Halt'], 'one leg, by the town to the station beside it');
  assert.ok(r.legs[1].path.length >= 2, 'it says the way it goes, to draw it');
});

test('a train and a road make one trip: the road to the station, the line, the road to the plane', () => {
  const r = route(world(), { x: 0, z: 0, name: 'Ash' }, { x: 9000, z: 6000, name: 'Home Field', id: 'airfield:h' });
  assert.deepEqual(modes(r).filter((m) => m !== 'walk'), ['road', 'rail', 'road']);
  const rail = r.legs.find((l) => l.mode === 'rail');
  assert.equal(rail.from.name, 'Birch Halt');
  assert.equal(rail.to.name, 'Last Halt');
  assert.equal(rail.stops, 2, 'two stops, one leg');
  assert.equal(rail.name, 'the Hollis line');
});

test('a plane across the world, with a walk at the end of it', () => {
  const r = route(world(), { x: 9000, z: 6000, name: 'Home' }, { x: 900300, z: 400, name: 'the peak' });
  assert.ok(modes(r).includes('flight'));
  assert.equal(r.legs.at(-1).mode, 'walk');
  assert.equal(r.legs.at(-1).to.name, 'the peak');
  // (and not a walk of 900 km)
  assert.ok(r.time < 4000);
});

test('standing at the airfield, there is no walk to it first', () => {
  const r = route(world(), { x: 9000 + 10, z: 6000 }, { x: 900300, z: 400, name: 'the peak' });
  assert.equal(r.legs[0].mode, 'flight');
});

test('a trip the network does not shorten is a walk', () => {
  assert.equal(route(world(), { x: 0, z: 0 }, { x: 600, z: 200 }), null);
  assert.equal(route(world(), { x: 0, z: 0 }, { x: 0, z: 2000 }), null, 'off the roads, no quicker by them');
});

test('the wait for a train is counted: a short ride is not worth it', () => {
  const net = new Network();
  net.node('station:a', 'station', 'A', 0, 0);
  net.node('station:b', 'station', 'B', 700, 0);
  net.edge({ from: 'station:a', to: 'station:b', mode: 'rail', length: 700, time: 100, via: 'line:x' });
  // 700 m by train is 100 s and 35 s of waiting; on foot it is about 200 s
  assert.equal(route(net, { x: 0, z: 0 }, { x: 700, z: 0 })?.legs.some((l) => l.mode === 'rail'), true);
  const slow = new Network();
  slow.node('station:a', 'station', 'A', 0, 0);
  slow.node('station:b', 'station', 'B', 700, 0);
  slow.edge({ from: 'station:a', to: 'station:b', mode: 'rail', length: 700, time: 400, via: 'line:x' });
  assert.equal(route(slow, { x: 0, z: 0 }, { x: 700, z: 0 }), null);
});

test('with a car, the roads are driven', () => {
  const on = route(world(), { x: -200, z: 0 }, { x: 3400, z: 0 }, { car: true });
  const off = route(world(), { x: -200, z: 0 }, { x: 3400, z: 0 }, { car: false });
  assert.equal(on.legs[1].drive, true);
  assert.equal(off.legs[1].drive, undefined);
  assert.ok(on.time < off.time);
});

test('a train that goes the one way only is not ridden the other', () => {
  // Last Halt to Far Halt: the line runs Far -> Last -> Birch, so by rail it is the long way round
  const r = route(world(), { x: 6200, z: 6000, name: 'Last Halt' }, { x: 3100, z: 6000, name: 'Far Halt' });
  if (r) for (const l of r.legs.filter((x) => x.mode === 'rail')) assert.ok(l.stops >= 2, 'round by Birch Halt');
});

test('a network is put together from lines, roads and airfields found, a trunk line quicker than a loop', () => {
  // two lines of the same length with a station each end: a loop, and a trunk line
  const line = (id, pace) => ({
    id,
    name: id,
    n: 1000,
    ds: 4,
    length: 4000,
    pace,
    x: Float64Array.from({ length: 1000 }, (_, i) => i * 4),
    z: new Float64Array(1000),
    stations: [
      { id: `station:${id}:0`, name: `${id} A`, s: 0, i: 0, x: 0, z: 0 },
      { id: `station:${id}:1`, name: `${id} B`, s: 2000, i: 500, x: 2000, z: 0 },
    ],
  });
  const net = buildNetwork({ lines: [line('loop', null), line('trunk', TRUNK_PACE)], fields: [] });
  const ride = (id) => net.out.get(`station:${id}:0`).find((e) => e.mode === 'rail');
  assert.ok(ride('loop') && ride('trunk'));
  assert.ok(ride('trunk').time < ride('loop').time, 'quicker');
  assert.ok(ride('loop').path.length >= 2, 'drawn along the line');
});
