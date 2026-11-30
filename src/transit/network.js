// The network: every way of getting from one place to another that the world
// grows, as one graph, so a route can take a road to a station, a train to
// another, and a plane from the airfield beyond.
//
// Nodes are places you change from one way to another:
//
//   a town's gate        `town:3:-2`    where its roads meet
//   a station            `station:...`  where a line's trains stand
//   an airfield          `airfield:...` where the plane stands
//   an interchange       `interchange:...` where a highway begins or ends
//   a landing            `landing:...`  where a ferry ties up
//
// and the edges between them are the ways there are:
//
//   road     a road, a highway, or the spur to a station, an airfield or an
//            interchange (either way)
//   rail     the next station on a line (the way the trains go)
//   flight   from one airfield to another
//   ferry    across the water from one landing to another (either way)
//   hike     a footpath over what no road can cross (either way)
//   walk     on foot, straight across the country, between places near each
//            other (and from where you are, and to where you're going)
//
// The graph is built from what has been found so far (roads are surveyed,
// and airfields found, a little at a time: graph.js), and a route over it is
// the quickest way, counting the wait for a train or a plane. It says how
// each leg goes, so the map can write directions and draw them.
//
// No three.js in here, and nothing of the game: the tests read it.

import { runTime, DWELL } from '../railway/timetable.js';

// m/s: how fast each way is reckoned to go, for choosing between them.
export const SPEED = {
  walk: 3.4, // across the country, over what the land is
  road: 5.6, // on a road, which is flat and clear
  drive: 19, // in a car, on one
  highway: 30, // ...on a highway
  hike: 2.8, // a footpath over a pass
  ferry: 5.2,
};
export const WAIT = {
  rail: 35, // s: for a train, on average, once you're at the platform
  flight: 45, // s: to board
  ferry: 20,
};
export const FLIGHT_TIME = 150; // s: a flight, door to door (airports/README.md)
export const LINK = 260; // m: places this near each other are a walk apart whatever the way between
export const SHORT = 40; // m: a walk this short at the start of a route isn't worth saying
export const WALK_REACH = 4200; // m: the furthest from here or the goal a place may be to walk to it

const KEY = (id, via) => `${id}|${via}`;

export class Network {
  constructor() {
    this.nodes = new Map(); // id -> { id, kind, name, x, z }
    this.out = new Map(); // id -> [edge]
    this.version = 0; // counts what has been added, so a plan made of it can be told stale
  }

  node(id, kind, name, x, z) {
    if (!this.nodes.has(id)) {
      this.nodes.set(id, { id, kind, name, x, z });
      this.out.set(id, []);
      this.version++;
    }
    return this.nodes.get(id);
  }

  // An edge: { from, to, mode, length (m), time (s), via (what it runs along,
  // so that two in a row on the same one are a single leg), path ([[x, z], …]
  // to draw it by, if it isn't a straight line), name (of what it runs along) }
  edge(e) {
    if (!this.nodes.has(e.from) || !this.nodes.has(e.to)) return;
    const list = this.out.get(e.from);
    if (list.some((o) => o.to === e.to && o.mode === e.mode && o.via === e.via)) return;
    list.push(e);
    this.version++;
  }

  // An edge each way.
  both(e) {
    this.edge(e);
    this.edge({ ...e, from: e.to, to: e.from, path: e.path ? e.path.slice().reverse() : undefined });
  }

  // Places a short walk apart are one place, for changing from one way to another.
  linkNear() {
    const list = [...this.nodes.values()];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d <= LINK) this.both({ from: a.id, to: b.id, mode: 'walk', length: d, time: d / SPEED.walk, via: 'walk' });
      }
    }
  }
}

// The time a ride on a line takes from one station to the next (s): drawing
// away, running, and standing at the next.
export const rideTime = (len, pace) => runTime(len, pace || undefined) + DWELL;

// ── A route ──────────────────────────────────────────────────────────────────

class Heap {
  constructor() {
    this.a = [];
  }
  get size() {
    return this.a.length;
  }
  push(p, v) {
    const a = this.a;
    a.push([p, v]);
    let i = a.length - 1;
    while (i > 0) {
      const u = (i - 1) >> 1;
      if (a[u][0] <= a[i][0]) break;
      [a[u], a[i]] = [a[i], a[u]];
      i = u;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// The quickest way from `from` to `to` ({ x, z, id? }) over the network, as
// legs, or null if the network doesn't help (the plain walk is quicker).
//
//   car      whether you have one with you: then the roads are driven
//   reach    how far from either end a place may be for walking to it
//
// A leg: { mode, from, to (each { id, name, x, z }), distance (m), time (s),
// bearing is the map's to add, via, name, stops, path, edges }
export function route(net, from, to, { car = false, reach = WALK_REACH } = {}) {
  const A = { id: '@here', kind: 'here', name: from.name || 'here', x: from.x, z: from.z };
  const B = { id: from.id && from.id === to.id ? '@goal' : to.id || '@goal', kind: 'goal', name: to.name || 'there', x: to.x, z: to.z };
  const direct = dist(A, B);
  const walkAll = { time: direct / SPEED.walk, legs: [leg('walk', A, B, direct, direct / SPEED.walk, 'walk')] };
  if (direct < LINK * 2) return null;

  // The temporary edges: from here to the places round it, and from the
  // places round the goal to it.
  const extra = new Map();
  const add = (id, e) => {
    if (!extra.has(id)) extra.set(id, []);
    extra.get(id).push(e);
  };
  // (and the nearest airfield to each, however far: a flight may be the way
  // to somewhere across the world, and the walk at either end of it is long)
  let nearA = null;
  let nearB = null;
  for (const n of net.nodes.values()) {
    if (n.kind !== 'airfield') continue;
    if (!nearA || dist(A, n) < dist(A, nearA)) nearA = n;
    if (!nearB || dist(B, n) < dist(B, nearB)) nearB = n;
  }
  for (const n of net.nodes.values()) {
    const da = dist(A, n);
    if (da <= reach || n === nearA) add(A.id, { from: A.id, to: n.id, mode: 'walk', length: da, time: da / SPEED.walk, via: 'walk' });
    const db = dist(B, n);
    if (db <= reach || n === nearB) add(n.id, { from: n.id, to: B.id, mode: 'walk', length: db, time: db / SPEED.walk, via: 'walk' });
  }
  const edgesOf = (id) => (id === A.id ? extra.get(id) || [] : [...(net.out.get(id) || []), ...(extra.get(id) || [])]);
  const place = (id) => (id === A.id ? A : id === B.id ? B : net.nodes.get(id));

  const best = new Map(); // `${node}|${via}` -> seconds
  const came = new Map(); // same -> { key, edge }
  const heap = new Heap();
  const start = KEY(A.id, 'walk');
  best.set(start, 0);
  heap.push(0, { id: A.id, via: 'walk' });
  let end = null;
  while (heap.size) {
    const [t, cur] = heap.pop();
    const k = KEY(cur.id, cur.via);
    if (t > (best.get(k) ?? Infinity)) continue;
    if (cur.id === B.id) {
      end = k;
      break;
    }
    for (const e of edgesOf(cur.id)) {
      let c = e.time;
      // boarding: waiting for a train, a plane, a boat, when you weren't on it already
      if (e.mode !== 'walk' && e.mode !== 'road' && e.mode !== 'hike' && e.via !== cur.via) c += WAIT[e.mode] ?? 0;
      if (e.mode === 'road' && car) c = e.length / (e.fast ? SPEED.highway : SPEED.drive);
      const nt = t + c;
      const nk = KEY(e.to, e.via);
      if (nt < (best.get(nk) ?? Infinity)) {
        best.set(nk, nt);
        came.set(nk, { key: k, edge: e });
        heap.push(nt, { id: e.to, via: e.via });
      }
    }
  }
  if (!end) return null;
  const edges = [];
  for (let k = end; came.has(k); k = came.get(k).key) edges.push(came.get(k).edge);
  edges.reverse();
  // the network has to save something over the plain walk
  const total = best.get(end);
  if (total > walkAll.time * 0.92 || edges.every((e) => e.mode === 'walk')) return null;

  // Edges that run along the same thing are one leg.
  const legs = [];
  for (const e of edges) {
    const last = legs[legs.length - 1];
    const t = e.time;
    if (last && last.via === e.via && last.mode === e.mode && e.mode !== 'flight') {
      last.edges.push(e);
      last.passes.push(last.to.name);
      last.to = place(e.to);
      last.distance += e.length;
      last.time += t;
      if (e.mode === 'rail') last.stops++;
      continue;
    }
    const l = leg(e.mode, place(e.from), place(e.to), e.length, t, e.via);
    l.name = e.name;
    l.edges = [e];
    l.stops = e.mode === 'rail' ? 1 : 0;
    l.passes = [];
    legs.push(l);
  }
  for (const l of legs) {
    if (l.mode === 'road' && car) l.drive = true;
    if (l.mode === 'rail' || l.mode === 'flight' || l.mode === 'ferry') l.time += WAIT[l.mode];
    // the way it goes, to draw it by
    l.path = l.edges.flatMap((e) => e.path || [[place(e.from).x, place(e.from).z], [place(e.to).x, place(e.to).z]]);
  }
  // (a few steps to the first place aren't a leg)
  if (legs.length > 1 && legs[0].mode === 'walk' && legs[0].distance < SHORT) legs.shift();
  return { time: total, legs };
}

function leg(mode, from, to, distance, time, via) {
  return { mode, from, to, distance, time, via, edges: [], stops: 0 };
}
