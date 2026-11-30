// Whale watching: where the tours leave from (grown from the seed without
// changing what it grows, and pinned: a tour's id is in your save once you've
// tracked it), the way a boat goes by water to the whales (a river, a
// harbour, the open sea), and going along it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { growWorld, NEWEST_LAND } from '../src/world/lands.js';
import { Harbours, HARBOUR, harbourSearch, roomOf, depthOf, namesOf } from '../src/whalewatch/sites.js';
import { wayTo, flood, draw, resample, PACE } from '../src/whalewatch/route.js';
import { Course } from '../src/core/course.ts';
import { MinHeap } from '../src/core/heap.ts';
import { BOAT, HEAD_OFF, HEAD, NEEDS } from '../src/whalewatch/dims.js';
import { clockWord, sideWord, yards, sightLine, factFor, SAYS, REACT } from '../src/whalewatch/lines.js';
import { SPECIES } from '../src/whalewatch/species.js';
import { matchesGolden } from './helpers/golden.js';
import { earthAtFirst } from './helpers/earth.js';

const run = (g) => {
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
};

// ── The route, on water made up for it ─────────────────────────────────────
// A river 14 m wide running east along z = 0 from x = 0 and widening into the
// open sea at x = 1000, with a dead-end pond off it.
const RIVER = 7;
const SEA_X = 1000;
const room = (x, z) => {
  if (x >= SEA_X) return 400;
  if (x < 0) return 0;
  // (the pond: a disc to the north, joined by a 14 m neck)
  if (Math.hypot(x - 400, z - 80) < 30) return 30 - Math.hypot(x - 400, z - 80);
  if (Math.abs(x - 400) < RIVER && z > 0 && z < 80) return RIVER - Math.abs(x - 400);
  return Math.max(0, RIVER - Math.abs(z));
};
const open = (x) => x >= SEA_X + 30;

test('a heap gives the least first, whatever order it was filled in', () => {
  const h = new MinHeap();
  for (const p of [5, 1, 9, 3, 7, 3, 0, 8]) h.push(p * 10, p);
  const out = [];
  while (h.size) out.push(h.pop() / 10);
  assert.deepEqual(out, [0, 1, 3, 3, 5, 7, 8, 9]);
});

test('a way is found down a river to the open sea, along its middle', () => {
  const r = run(wayTo(room, { x: 20, z: 1 }, { clear: 3, goal: open, most: 2000, cell: 2.5 }));
  assert.ok(r && r.cells, 'a way');
  const len = r.cells.reduce((m, c, k) => (k ? m + Math.hypot(c[0] - r.cells[k - 1][0], c[1] - r.cells[k - 1][1]) : 0), 0);
  assert.ok(len > 1000 && len < 1080, `about as long as the river: ${len.toFixed(0)} m`);
  assert.ok(r.exit[0] >= SEA_X + 30, 'it ends in the open sea');
  const off = Math.max(...r.cells.filter((c) => c[0] < SEA_X - 10).map((c) => Math.abs(c[1])));
  assert.ok(off < 3.5, `kept to the middle of a 14 m river: ${off.toFixed(1)} m off`);
});

test('water with no way out says so, and what it fills', () => {
  // a pond on its own, 30 m across, beside the river
  const pond = (x, z) => (Math.hypot(x - 300, z - 200) < 30 ? 30 - Math.hypot(x - 300, z - 200) : room(x, z));
  const r = run(wayTo(pond, { x: 300, z: 200 }, { clear: 3, goal: open, most: 4000, cell: 2.5 }));
  assert.ok(r && Array.isArray(r.closed), 'the pond is closed water');
  const [x0, z0, x1, z1] = r.closed;
  assert.ok(x0 < 275 && x1 > 325 && z0 < 175 && z1 > 225 && x1 - x0 < 80, `and the box is the pond's: ${r.closed.map(Math.round)}`);
  // no room for her where she starts: no way at all
  assert.equal(run(wayTo(room, { x: 20, z: 6.5 }, { clear: 3, goal: open, most: 2000, cell: 2.5 })), null);
  // too far to be worth it
  assert.equal(run(wayTo(room, { x: 20, z: 1 }, { clear: 3, goal: open, most: 200, cell: 2.5 })), null, 'given up on, not closed');
});

test('a flood goes up the river from its mouth, each cell with the way back', () => {
  const f = run(flood((x, z) => (x >= SEA_X ? 0 : room(x, z)), { x: SEA_X - 5, z: 0 }, { clear: 3, most: 700, cell: 2.5 }));
  assert.ok(f.cells.length > 700 * 14 / 2.5 / 2.5 * 0.3, `a good many cells: ${f.cells.length}`);
  for (let k = 1; k < f.cells.length; k++) assert.ok(f.cells[k].cost >= f.cells[k - 1].cost - 1e-6, 'cheapest first');
  const far = f.cells[f.cells.length - 1];
  assert.ok(far.x < SEA_X - 5 - 400, `the furthest is a good way up: x ${far.x.toFixed(0)}`);
  const back = f.back(far.k);
  assert.ok(Math.hypot(back[0][0] - (SEA_X - 5), back[0][1]) < 1e-9, 'its way back starts at the mouth');
  assert.ok(Math.hypot(back[back.length - 1][0] - far.x, back[back.length - 1][1] - far.z) < 1e-9, 'and ends at the cell');
});

test('a way is drawn straight where she can go straight, with the room each point has', () => {
  const r = run(wayTo(room, { x: 20, z: 1 }, { clear: 3, goal: open, most: 2000, cell: 2.5 }));
  const d = run(draw(r.cells, room, 3));
  const dev = Math.max(...d.pts.filter((p) => p[0] < SEA_X - 10).map((p) => Math.abs(p[1])));
  assert.ok(dev < 3.5, `along the river's middle: ${dev.toFixed(2)}`);
  assert.equal(d.pts.length, d.clear.length);
  for (const c of d.clear) assert.ok(c >= 3 * 0.8, 'every point has room for her');
  const steps = d.pts.slice(1).map((p, k) => Math.hypot(p[0] - d.pts[k][0], p[1] - d.pts[k][1]));
  assert.ok(Math.max(...steps) < 3.2, 'a point every few metres');
  assert.equal(resample([[0, 0], [10, 0]], 3).length, 5, 'a point every 3 m, and the end');
});

test('she goes along a way as fast as the room and the bends let her, and comes to a stand where she should', () => {
  const r = run(wayTo(room, { x: 20, z: 1 }, { clear: 3, goal: open, most: 2000, cell: 2.5 }));
  const d = run(draw(r.cells, room, 3));
  const C = new Course({ pts: d.pts, clear: d.clear }, [500], PACE);
  assert.ok(C.length > 1000);
  assert.equal(C.at(0).v, 0, 'at rest at the start');
  assert.ok(C.at(C.length).v < 1e-6 + 1, 'and at the end');
  assert.ok(C.at(500).v < 0.5, 'at a stand at the stop');
  assert.ok(C.at(300).v < C.at(900).v + 1e-6 || C.at(300).v <= PACE.open, 'slower in a narrow river than the open sea allows');
  for (let s = 0; s < C.length; s += 25) assert.ok(C.at(s).v <= PACE.open + 1e-6, 'never faster than the open sea allows');
  assert.ok(Math.abs(C.at(300).yaw - Math.PI / 2) < 0.2, `heading east along the river: ${C.at(300).yaw.toFixed(2)}`);
});

// ── Where the tours are, on the real coast ──────────────────────────────────
const EARTH = await earthAtFirst();
const SEED = 20261119;
const gen = growWorld(SEED, [], NEWEST_LAND, [], EARTH);
const harbours = new Harbours(gen);
// squares round the start: a river tour, another, and two on the coast, the
// Strait of Juan de Fuca a long walk north and the Pacific further west
const SQUARES = [[-2, -3], [3, 0], [-3, -3], [-2, -1]];
const sites = SQUARES.map(([i, j]) => harbours.cell(i, j));

test('some squares have a tour and some have none, and it is on the coast or a river', () => {
  const some = sites.filter(Boolean);
  assert.ok(some.length >= 3, `${some.length} of ${SQUARES.length}`);
  assert.ok(some.some((s) => s.kind === 'river') && some.some((s) => s.kind === 'coast'), 'both sorts: ' + some.map((s) => s.kind).join(' '));
  for (const s of some) assert.match(s.id, /^whale:-?\d+:-?\d+$/);
});

test('the same seed grows the same tours; another seed grows others', () => {
  const again = new Harbours(growWorld(SEED, [], NEWEST_LAND, [], EARTH));
  for (const [k, [i, j]] of SQUARES.entries()) assert.deepEqual(again.cell(i, j), sites[k], `square ${i},${j}`);
  const other = new Harbours(growWorld(42, [], NEWEST_LAND, [], EARTH));
  const o = other.cell(SQUARES[0][0], SQUARES[0][1]);
  assert.notDeepEqual(o && [o.x, o.z], sites[0] && [sites[0].x, sites[0].z]);
  assert.equal(harbours.byId(sites.find(Boolean).id).id, sites.find(Boolean).id, 'found again by id');
});

test('a tour is one square’s at most, and only a share of the squares are looked in at all', () => {
  const C = HARBOUR.cell;
  for (const s of sites.filter(Boolean)) {
    assert.equal(Math.floor(s.x / C), s.i);
    assert.equal(Math.floor(s.z / C), s.j);
  }
  // (decided from the seed alone, before anything is looked for: an unwanted
  // square is answered on the spot, a wanted one starts looking)
  let wanted = 0;
  for (let j = -8; j < 8; j++) for (let i = -8; i < 8; i++) if (!harbourSearch(gen, i, j, () => true).next().done) wanted++;
  assert.ok(Math.abs(wanted / 256 - HARBOUR.chance) < 0.12, `${wanted} of 256 squares are looked in (chance ${HARBOUR.chance})`);
});

test('the pier meets the planks, the berth has water and room, and her way out is water all along', () => {
  const shoal = roomOf(gen, NEEDS.shoal);
  const berth = roomOf(gen, HARBOUR.river.depth);
  for (const s of sites.filter(Boolean)) {
    assert.ok(Math.abs(s.top - s.level - BOAT.deck) < 1e-9, `${s.id}: the planks are level with her deck`);
    assert.ok(Math.abs(Math.hypot(s.head.x - s.mooring.x, s.head.z - s.mooring.z) - HEAD_OFF) < 1e-6, `${s.id}: the head is alongside her`);
    assert.equal(s.head.yaw, s.mooring.yaw);
    assert.ok(berth(s.mooring.x, s.mooring.z) >= NEEDS.clear, `${s.id}: water and room at her berth`);
    // her port side (+x of her) is toward the pier
    const px = Math.cos(s.mooring.yaw);
    const pz = -Math.sin(s.mooring.yaw);
    assert.ok((s.head.x - s.mooring.x) * px + (s.head.z - s.mooring.z) * pz > HEAD_OFF * 0.99, `${s.id}: port side to the pier`);
    // the pier runs from the shore toward the head
    assert.ok(Math.hypot(s.pier.b.x - s.head.x, s.pier.b.z - s.head.z) <= HEAD.wid / 2 + 1e-6 + 0.01, `${s.id}: the pier ends at the head`);
    assert.ok(Math.hypot(s.pier.a.x - s.pier.b.x, s.pier.a.z - s.pier.b.z) <= HARBOUR.pier + 1, `${s.id}: not too long a pier`);
    const R = s.route;
    assert.equal(R.pts.length, R.clear.length);
    assert.ok(Math.hypot(R.pts[0][0] - s.mooring.x, R.pts[0][1] - s.mooring.z) < 3.5, `${s.id}: her way starts at her berth`);
    assert.ok(R.length >= HARBOUR.length[0] && R.length <= HARBOUR.length[1], `${s.id}: ${R.length.toFixed(0)} m`);
    let worst = Infinity;
    for (const [x, z] of R.pts) worst = Math.min(worst, shoal(x, z));
    assert.ok(worst >= NEEDS.clear * 0.8, `${s.id}: water all along her way (the least room ${worst.toFixed(1)} m)`);
    // the whales: three pods, in order along the deep part of the way, each off to a side
    assert.equal(s.stops.length, 3);
    const depth = depthOf(gen);
    s.stops.forEach((t, k) => {
      assert.ok(t.s > R.river && t.s <= R.length + 1e-6, `${s.id}: stop ${k} is out at sea`);
      if (k) assert.ok(t.s > s.stops[k - 1].s, 'in order');
      assert.ok(['left', 'right'].includes(t.side) && t.off >= HARBOUR.off[0] && t.off <= HARBOUR.off[1]);
    });
    const last = R.pts[R.pts.length - 1];
    assert.ok(depth(last[0], last[1]) >= HARBOUR.sea.whale * 0.8, `${s.id}: deep water at the end of her way`);
  }
});

test('a river tour goes down a river, and it is longer than the sheltered water of a coast one', () => {
  const rivers = sites.filter((s) => s && s.kind === 'river');
  const coasts = sites.filter((s) => s && s.kind === 'coast');
  assert.ok(rivers.length && coasts.length);
  for (const s of rivers) assert.ok(s.route.river >= HARBOUR.river.least * 0.5, `${s.id}: ${s.route.river.toFixed(0)} m of river`);
  for (const s of coasts) assert.ok(s.route.river < 250, `${s.id}: the berth is on the sea (${s.route.river.toFixed(0)} m sheltered)`);
});

test('what a tour is called comes from the seed and its square', () => {
  const a = namesOf(SEED, 3, 4);
  assert.deepEqual(a, namesOf(SEED, 3, 4));
  assert.notDeepEqual(a, namesOf(SEED, 4, 3));
  assert.match(a.name, /\S+ \S+/);
  assert.ok(a.boat.length > 2);
});

test('the tours are pinned: a tour’s id is in your save once you have tracked it', () => {
  const list = sites.filter(Boolean).map((s) => ({
    id: s.id,
    kind: s.kind,
    name: s.name,
    boat: s.boat,
    x: Math.round(s.x),
    z: Math.round(s.z),
    mooring: [Math.round(s.mooring.x), Math.round(s.mooring.z)],
    pier: Math.round(Math.hypot(s.pier.a.x - s.pier.b.x, s.pier.a.z - s.pier.b.z)),
    length: Math.round(s.route.length / 10) * 10,
    sheltered: Math.round(s.route.river / 10) * 10,
    stops: s.stops.length,
  }));
  matchesGolden(`whalewatch-sites-${SEED}`, list, { tolerance: 1e-6 });
});

// ── What the guide says ─────────────────────────────────────────────────────
test('a guide says where to look as a clock position from the bow, left being nine', () => {
  assert.equal(clockWord(0), 'twelve o’clock');
  assert.equal(clockWord(Math.PI / 2), 'nine o’clock', 'to port, the left');
  assert.equal(clockWord(-Math.PI / 2), 'three o’clock', 'to starboard, the right');
  assert.equal(clockWord(Math.PI), 'six o’clock');
  assert.equal(clockWord(-Math.PI / 6), 'one o’clock');
  assert.equal(clockWord(Math.PI * 2 + 0.01), 'twelve o’clock', 'whatever the turn');
  assert.equal(sideWord(0.05), 'dead ahead');
  assert.equal(sideWord(1), 'off the port side');
  assert.equal(sideWord(-1), 'off the starboard side');
  assert.equal(yards(100), 110);
  assert.ok(yards(3) >= 10);
});

test('a pod that comes up is described by what it is, how many, and where', () => {
  const rnd = () => 0;
  const one = sightLine({ kind: 'humpback', count: 1, rel: 0.5, dist: 120, first: true, n: 0 }, rnd);
  assert.match(one, /humpback whale/);
  assert.match(one, /o’clock/);
  assert.match(one, /130 yards/);
  const pod = sightLine({ kind: 'orca', count: 4, calf: true, rel: -1.2, dist: 80, first: true, n: 1 }, rnd);
  assert.match(pod, /4 orcas/);
  assert.match(pod, /calf/);
  assert.match(sightLine({ kind: 'gray', count: 1, rel: 2, dist: 50, first: false }), /^And there!/);
  for (const k of Object.keys(SPECIES)) assert.ok(sightLine({ kind: k, count: 2, rel: 0.2, dist: 90, first: true, n: 0 }, rnd).length > 20, k);
});

test('the guide has a fact for each kind, and doesn’t say one twice', () => {
  const said = new Set();
  const facts = [];
  for (let k = 0; k < 20; k++) {
    const f = factFor('humpback', said);
    if (f) facts.push(f);
  }
  assert.equal(facts.length, SPECIES.humpback.says.length, 'each said once');
  assert.equal(new Set(facts).size, facts.length);
  assert.equal(factFor('no such whale'), null);
  for (const line of Object.values(REACT).flat()) assert.ok(line.length > 8);
  assert.ok(SAYS.river.every((l, k) => !k || l.at > SAYS.river[k - 1].at), 'in order');
  assert.ok(SAYS.along.every((l, k) => !k || l.at > SAYS.along[k - 1].at), 'in order');
});
