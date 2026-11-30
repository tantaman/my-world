// The railway: a few narrow-gauge loop lines out in the forest, a line every
// few kilometres where the land allows one, each with three to five
// stations and two or three little trains going round and round it.
//
//   lines.js      where the lines run, grown from the seed; their stations
//   timetable.js  where every train is, by the clock on the wall
//   track.js      what the track and the stations look like
//   trains.js     the engine, tender and cars, wheels and rods; the smoke
//   coach.js      a saloon car outside; saloon.js (fetched when a train is near)
//                 its inside; dims.js their size and where the seats are
//   walk.js       walking about a car: its solids, its frame, the camera's room
//   sound.js      chuff, clatter, hiss, brakes, the whistle; ballast underfoot
//   onMap.js      the lines and the trains on the map
//   panel.js      the stations to go to (a tab beside the map, or Y)
//
// Like the old places and the caves, nothing about a line is saved and
// nothing about the land changes for it: everyone in a world finds the same line, the trains
// run by the clock so everyone sees the same train in the same place, and
// the plants in the way are hidden as their chunk grows. A line that would
// run where someone had already built something isn't there, so an old save
// never wakes up with a railway through its cabin. Which train you're on is
// yours, and is passed on so the others see you riding it.
//
// This file tells the rest of the game about it:
//   - plants are kept off the track, grass off its bank, and building away
//   - the bank, the trestles and the platforms are solids, to walk on
//   - the stations are places on the map, and the lines and trains drawn on it
//   - the stations tab beside the map, which Y opens: the stations to go to;
//     beside a standing train, F (the act key) gets on, and at a station, off
//     (player.rides); in your seat, F stands you up to walk the car while it
//     goes (player.deck), and by a seat sits you down again; and at a station
//     you can walk out of its open doors, or in
//   - a layer of sound for the trains near you
//
// From the console:
//   world.railway.list()        the stations within reach, and when trains are due
//   world.railway.go(id)        to a station's platform
//   world.railway.soon(id, 5)   (for trying it out) the next train there in 5 s

import * as THREE from 'three';
import type { Game } from '../game/game.ts';
import { Lines, CELL, clearOfPlaces, clearOfCaves, pointAt, nearest, samplesNear, ahead, PLATFORM, PLATFORM_EDGE, PLATFORM_W } from './lines.js';
import { Timetable, TRAIN_LEN } from './timetable.js';
import { buildPiece, buildStation, pieceCount, pieceRange, footprint, PIECE } from './track.js';
import { Train, Smoke, COACHES, SEATS, CAR_BOX, dusk } from './trains.js';
import { createTrainMaterial } from './livery.js';
import { trainSounds } from './sound.js';
import { railLayer, STATION_GLYPH } from './onMap.js';
import { StationPanel } from './panel.js';
import * as pictures from './pictures.js';
import { onPlan, planDiscs, toWorld } from '../world/frame.js';
import { VEG_STRIDE } from '../world/flora.js';
import { SEAT_HIPS } from '../player/character.js';
import { SHARED, SKY } from '../render/uniforms.js';
import { formatDistance } from '../core/format.js';
import { createBuildingMaterial } from '../build/surfaces.js';
import { GridNearest } from '../core/nearest.js';
import { lazy } from '../core/lazy.ts';
import { COACH, DOOR } from './dims.js';
import { carSolids, inFrame, toWorldFrame, exitFrame, exitCar, nearestSeat, aisleBeside, standBody, readStand } from './walk.js';

const SHOW = 300; // m: track and stations this close are stood up...
const HIDE = 370; // ...and taken down again past this
const TRAINS_SHOW = 480; // m: trains this close are drawn
const LOOK_EVERY = 0.5; // s between looks round for track to stand up
const BUILD_MS = 4; // ms a frame spent standing track up, when there's some to do
const REACH = 7000; // m round you whose stations the panel lists
const PREFETCH_EVERY = 2; // s between asking for the lines round you
const BOARD = 3.5; // m from the side of a car you can climb into it
const STOOD = 0.25; // m/s: slower than this, a train is standing
const LISTED = 12; // stations listed in the panel at most
const ARRIVE = 14; // m from a platform's middle where you've come to its station
const HEARD = 3; // trains given a voice at once
const DETAIL = 140; // m: the insides of the cars are drawn this close
const NEAR_CAR = 40; // m: the cars standing at a platform this near are somewhere to walk into
const SIT = 1.1; // m: you're by a seat this near
const LEFT_CAR = 0.45; // m past a car's side you're out of it, on the platform
// Sitting on a bench: knees together, feet on the floor in front.
const BENCH = { spread: 0.14, hang: 0.5, fwd: 0.4, lean: -0.04, reins: 0 };
const NEAR_WHISTLE = 16; // s before it stands at a station, a train whistles
const CROSSING = [50, 80]; // m short of a footpath crossing it whistles, going fast enough
// How far (m) plants of each kind are kept back from what the track stands
// on (a rock and a fallen log by their size).
const KEEP: Record<string, number> = { pine: 3.4, broad: 3.8, birch: 3.0, bush: 2.2, fern: 1.3, rock: 1.6, log: 2.4 };
const SCALED: Record<string, boolean> = { rock: true, log: true };
const PUFFS_MOST = 7; // puffs a second from a stack, at most
const DRIVER_TURN = 2 * Math.PI * 0.52; // m to a turn of the driving wheels
const SAY = 4200; // ms a sentence stays on the screen

const _n = { d: 0, s: 0, i: 0, side: 0 };
const _g = { d: 0, s: 0, i: 0, side: 0 };
const _p = { x: 0, y: 0, z: 0, dx: 0, dz: 0, grade: 0 };
const _seat = { x: 0, y: 0, z: 0, yaw: 0 };
const _v = new THREE.Vector3();
const _w = { x: 0, y: 0, z: 0 };

// The features this uses, so it is installed after them (game/features.js).
// The lines keep clear of the old places and the caves' mouths, which were
// there first, and off the real land the hikes bring in (world/landforms.js);
// and after act, whose key (F) gets you on and off a train too.
export const after = ['render', 'ui', 'world', 'player', 'audio', 'build', 'map', 'landmarks', 'towns', 'caves', 'save', 'act'];
// What index.js uses of a line and a station (lines.js: the rest is in them).
type Station = { id: string; line: string; k: number; s: number; side: number; x: number; z: number; yaw: number; name: string; box: number[]; bare?: unknown; shape: number[][] };
type Line = { id: string; name: string; n: number; ds: number; length: number; x: Float64Array; z: Float64Array; stations: Station[] };
// and of the lines (lines.js's Lines), said as it is used here
type LinesView = {
  within(x0: number, z0: number, x1: number, z1: number, wait?: boolean): Line[];
  known(x: number, z: number, r: number): Line[];
  byId(id: string): (Line & Station) | null;
  peek(ci: number, cj: number): Line | null | undefined;
  prefetch(x: number, z: number, r: number): void;
  pump(ms: number): number;
  queue: Set<string>;
};
type Piece = { key: string; x: number; z: number; r: number; d: number; build: () => { object: THREE.Object3D; blockers?: any[]; solids: any[] } };
type Shown = { key: string; x: number; z: number; r: number; object: THREE.Object3D; blockers: any[] };
type Near = { e: Entry; car: number; d: number; seat: number };
type Saloon = { geometry: THREE.BufferGeometry; lit: THREE.BufferGeometry; material: THREE.Material };
type Where = { s: number; v: number; at: number; next: number; due: number; leaves: number };
type Spot = { x: number; y: number; z: number; yaw: number };
type Carrier = { place(out: Spot): void };
type Hold = { release(): void };
type Vec = { x: number; y: number; z: number };
// A train in sight: its entry in `trains`.
type Entry = {
  key: string;
  line: Line;
  j: number;
  train: InstanceType<typeof Train>;
  w: Where;
  was: Where | null;
  puff: number;
  blew: Record<string, number>;
  doorSide?: number;
  heard?: { id: string; d: number; stack: THREE.Vector3; mid: THREE.Vector3; v: number; odo: number; braking: boolean };
};
type Aboard = { key: string; line: Line; j: number; car: number; seat: number };
// What this provides: game.railway, for the features that come after it (and the console).
type Railway = {
  lines: Lines;
  trains: Map<string, Entry>;
  shown: Map<string, Shown>;
  readonly aboard: { line: string; train: number; car: number; seat: number; standing: boolean } | null;
  door(): { inside: Vec; out: Vec } | null;
  list(r?: number): Array<{ id: string; name: string; line: string; x: number; z: number; dist: number; due: number; leaves: number }>;
  go(id: string): boolean;
  board(): boolean;
  getOff(): boolean;
  soon(id: string, inSeconds?: number): number | null;
  wait(seconds: number): void;
  panel: StationPanel;
};
declare module '../game/game.ts' {
  interface Services {
    railway: Railway;
  }
}
type Frame = { x: number; y: number; z: number; yaw: number };
type Lamp = { x: number; y: number; z: number; color: number[]; power: number; range: number; decay: number; shadow: boolean };

export function installRailway(game: Game) {
  const { scene, camera, gen, landforms, chunks, grass, solids, player, input, builder, map, hud, commands, save, sound, landmarks, towns, caves, peers, act } = game;
  type Keep = (x0: number, z0: number, x1: number, z1: number) => boolean;
  const keepClear: Keep[] = [];
  if (landmarks) keepClear.push(clearOfPlaces(landmarks.sites));
  if (caves) keepClear.push(clearOfCaves((x0: number, z0: number, x1: number, z1: number) => caves.inBox(x0, z0, x1, z1)));
  // and none on real land, or near enough it that the land isn't the forest's alone
  const keepOff = (x0: number, z0: number, x1: number, z1: number) => !!(landforms && landforms.reaches(x0, z0, x1, z1));
  const lines = new Lines(gen, { start: player.start, keepClear, keepOff, towns: towns && towns.towns });
  const L = lines as unknown as LinesView;
  const material = createBuildingMaterial(); // (build/surfaces.js)
  const paint = createTrainMaterial(); // the trains': glossy, and worn (livery.js)
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const ground = (x: number, z: number) => gen.height(x, z) + (chunks.heightOffset ? chunks.heightOffset(x, z) : 0);
  const tables = new Map<string, InstanceType<typeof Timetable>>();
  const table = (line: Line) => {
    let t = tables.get(line.id);
    if (!t) tables.set(line.id, (t = new Timetable(line)));
    return t;
  };
  let shift = 0; // s added to the clock: only ever from the console, to try things out
  const clock = () => Date.now() / 1000 + shift;
  const lineOf = (st: Station) => L.byId(st.line) as Line | null;

  // ── Whether a line is there at all ────────────────────────────────────────
  // Not where something has been built, or a fire laid, on its track or a
  // station: anything not grown from the seed. Asked once per line, after
  // the save is in.
  const standing = new Map<string, boolean>();
  function stands(line: Line) {
    let yes = standing.get(line.id);
    if (yes !== undefined) return yes;
    yes = true;
    for (let i = 0; i < line.n && yes; i += 2) {
      for (const o of builder.obstacles.built(line.x[i], line.z[i], footprint(line, i) + 1)) {
        if (!o.clear) {
          yes = false;
          break;
        }
      }
    }
    for (const st of line.stations) {
      const r = Math.hypot(st.box[2] - st.box[0], st.box[3] - st.box[1]) / 2;
      for (const o of builder.obstacles.built(st.x, st.z, r + 1)) if (!o.clear && onPlan(st, o.x, o.z, 0.5)) yes = false;
    }
    standing.set(line.id, yes);
    return yes;
  }
  const near = (x: number, z: number, r: number, wait = true) => L.within(x - r, z - r, x + r, z + r, wait).filter(stands);

  // ── Keeping the forest off it ─────────────────────────────────────────────
  chunks.on('vegetation', (ch: any) => {
    const S = chunks.size;
    const x0 = ch.cx * S;
    const z0 = ch.cz * S;
    const here = L.within(x0 - 16, z0 - 16, x0 + S + 16, z0 + S + 16).filter(stands);
    if (!here.length) return;
    for (const kind in ch.vegLists) {
      const list = ch.vegLists[kind];
      const keep0 = KEEP[kind] ?? 1.5;
      for (let o = 0, k = 0; o < list.length; o += VEG_STRIDE, k++) {
        const scale = list[o + 4];
        if (scale <= 0) continue;
        const px = list[o];
        const pz = list[o + 2];
        const keep = keep0 * (SCALED[kind] ? scale : 1);
        for (const line of here) {
          if ((nearest(line, px, pz, _n) && _n.d < keep + footprint(line, _n.i, false, _n.side)) || line.stations.some((st: Station) => onPlan(st, px, pz, keep * 0.6))) {
            chunks.hideInstance(ch, kind, k);
            break;
          }
        }
      }
    }
  });
  // no grass on the bank or the platforms (it grows on under a trestle)
  grass.addClearing((x0: number, z0: number, x1: number, z1: number) => {
    const list = L.within(x0 - 12, z0 - 12, x1 + 12, z1 + 12, false).filter(stands);
    if (!list.length) return null;
    return (x: number, z: number) => list.some((line: Line) => (nearest(line, x, z, _g) && _g.d < footprint(line, _g.i, true, _g.side)) || line.stations.some((st: Station) => onPlan(st, x, z, 0.1, st.bare)));
  });
  // building goes round it
  const discs = new Map<string, any[]>();
  builder.obstacles.addSource((x: number, z: number, R: number, out: any) => {
    for (const line of L.within(x - R - 12, z - R - 12, x + R + 12, z + R + 12, false)) {
      if (!stands(line)) continue;
      samplesNear(line, x, z, R + 9, (i: number) => {
        const r = footprint(line, i);
        out.push({ x: line.x[i], z: line.z[i], what: 'the railway', dig: r + 0.7, wall: r + 0.5, footing: r + 0.9, roof: r + 0.3, grown: true });
      });
      for (const st of line.stations) {
        if (Math.hypot(st.x - x, st.z - z) > R + 30) continue;
        let list = discs.get(st.id);
        if (!list) discs.set(st.id, (list = planDiscs(st)));
        for (const d of list) {
          if (Math.hypot(d.x - x, d.z - z) > R + d.r + 1) continue;
          out.push({ x: d.x, z: d.z, what: 'the station', dig: d.r + 0.3, wall: d.r + 0.2, footing: d.r + 0.5, roof: d.r, grown: true });
        }
      }
    }
  }, { grown: true });

  // ── Standing the track up and taking it down ──────────────────────────────
  const shown = new Map<string, Shown>(); // key -> { key, x, z, r, object }
  let queue: Piece[] = [];
  function wanted(at: Vec) {
    const out: Piece[] = [];
    for (const line of near(at.x, at.z, SHOW)) {
      const count = pieceCount(line);
      for (let p = 0; p < count; p++) {
        const [i0, i1] = pieceRange(line, p);
        const mid = Math.floor((i0 + i1) / 2) % line.n;
        const x = line.x[mid];
        const z = line.z[mid];
        const d = Math.hypot(x - at.x, z - at.z) - PIECE / 2;
        if (d < SHOW) out.push({ key: `${line.id}#${p}`, x, z, r: PIECE / 2, d, build: () => buildPiece(line, p, ground, material) });
      }
      for (const st of line.stations) {
        const d = Math.hypot(st.x - at.x, st.z - at.z) - PLATFORM;
        if (d < SHOW) out.push(stationEntry(line, st, d));
      }
    }
    return out;
  }
  const stationEntry = (line: Line, st: Station, d = 0): Piece => ({ key: st.id, x: st.x, z: st.z, r: PLATFORM + 6, d, build: () => buildStation(line, st, ground, material, glow) });
  function show(entry: any) {
    if (shown.has(entry.key)) return;
    const built = entry.build();
    const e = { key: entry.key, x: entry.x, z: entry.z, r: entry.r, object: built.object, blockers: built.blockers || [] };
    scene.add(e.object);
    solids.set(e, built.solids);
    shown.set(e.key, e);
  }
  function hide(e: Shown) {
    scene.remove(e.object);
    e.object.traverse((o: any) => o.isMesh && o.geometry.dispose());
    solids.clear(e);
    shown.delete(e.key);
  }

  // The camera doesn't look through a station house's walls.
  player.cameraBlockers.push((origin: Vec, dir: Vec, max: number) => {
    let best = Infinity;
    for (const e of shown.values()) {
      if (!e.blockers.length || Math.hypot(origin.x - e.x, origin.z - e.z) > max + e.r + 10) continue;
      for (const b of e.blockers) best = Math.min(best, rayBox(origin, dir, b));
    }
    return best;
  });

  // ── The trains ────────────────────────────────────────────────────────────
  const smoke = new Smoke(scene);
  // What the cars are furnished with (saloon.js), fetched when there is a
  // train in sight, and made once for all of them.
  const saloon = lazy(() => import('./saloon.js'));
  let furnished: Saloon | null = null;
  let furnishing = false;
  const trains = new Map<string, Entry>(); // `${line.id}#${j}` -> { key, line, j, train, w, was, ... }
  const spare: Array<InstanceType<typeof Train>> = [];
  function placeTrains(t: number) {
    const at = game.focus;
    const want = new Set();
    if (trains.size) {
      const mod = saloon.want();
      if (mod && !furnished && !furnishing) {
        // (its light is baked a little at a time: it comes in a few frames)
        furnishing = true;
        mod.build().then((f: Saloon) => (furnished = f));
      }
    }
    for (const line of near(at.x, at.z, TRAINS_SHOW, false)) {
      const tt = table(line);
      for (let j = 0; j < tt.trains; j++) {
        const key = `${line.id}#${j}`;
        const w = tt.where(j, t);
        pointAt(line, w.s - TRAIN_LEN / 2, _p);
        const mine = aboard && aboard.key === key;
        if (!mine && Math.hypot(_p.x - at.x, _p.z - at.z) > TRAINS_SHOW) continue;
        want.add(key);
        let e = trains.get(key);
        if (!e) {
          const train = spare.pop() || new Train({ material: paint, glow });
          train.s = null;
          scene.add(train.object);
          e = { key, line, j, train, w: { ...w }, was: null, puff: Math.random(), blew: {} };
          trains.set(key, e);
        }
        e.was = { ...e.w };
        Object.assign(e.w, w);
        e.train.place(line, w.s);
        if (furnished) e.train.fit(furnished);
        e.train.detail(mine || Math.hypot(_p.x - at.x, _p.z - at.z) < DETAIL);
      }
    }
    for (const [key, e] of trains) {
      if (want.has(key)) continue;
      scene.remove(e.train.object);
      spare.push(e.train);
      trains.delete(key);
    }
  }
  game.addSystem({ name: 'trains', phase: 'input', update: () => placeTrains(clock()) });

  // Keep out of the cars: anyone standing where one comes is shouldered aside.
  function shoulder() {
    if (aboard) return;
    const p = player.pos;
    for (const e of trains.values()) {
      const head = e.train.cars[0].group.position;
      if (Math.hypot(head.x - p.x, head.z - p.z) > TRAIN_LEN + 10) continue;
      for (const [idx, car] of e.train.cars.entries()) {
        // (a car you can walk into has its own walls)
        if (walkable.has(`${e.key}:${idx}`)) continue;
        const g = car.group;
        const yaw = g.rotation.y;
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        const dx = p.x - g.position.x;
        const dz = p.z - g.position.z;
        const along = dx * fx + dz * fz;
        const across = dx * fz - dz * fx;
        const room = CAR_BOX.half + 0.32;
        if (Math.abs(along) > car.len / 2 || Math.abs(across) > room) continue;
        if (p.y > g.position.y + CAR_BOX.top || p.y < g.position.y - 2) continue;
        const push = Math.sign(across || 1) * room - across;
        p.x += fz * push;
        p.z -= fx * push;
        const vn = player.vel.x * fz - player.vel.z * fx;
        if (vn * Math.sign(across || 1) < 0) {
          player.vel.x -= fz * vn;
          player.vel.z += fx * vn;
        }
      }
    }
  }
  game.addSystem({ name: 'trains-in-the-way', phase: 'update', update: shoulder });

  // ── Riding ────────────────────────────────────────────────────────────────
  let aboard: Aboard | null = null;
  let hold: Hold | null = null; // what you're held by while you're aboard (player/rides.ts)
  builder.idleWhile(() => aboard !== null);
  const seatPlace: Carrier = {
    place(out: Spot) {
      const a = aboard;
      const e = a && trains.get(a.key);
      if (!a || !e) {
        out.x = player.pos.x;
        out.y = player.pos.y;
        out.z = player.pos.z;
        out.yaw = player.yaw;
        return;
      }
      e.train.seat(a.car, a.seat, _seat);
      out.x = _seat.x;
      out.y = _seat.y - SEAT_HIPS;
      out.z = _seat.z;
      out.yaw = _seat.yaw;
    },
  };
  const stationAt = (e: Entry) => (e.w.at >= 0 ? e.line.stations[e.w.at] : null);
  const nextStop = (e: Entry) => e.line.stations[e.w.at >= 0 ? (e.w.at + 1) % e.line.stations.length : e.w.next];

  function board(e: Entry, car: number, seat: number, quiet = false) {
    // not on a horse, nor in anything else: and taken off the train some
    // other way than by getting off, your seat is simply empty
    const taken = player.rides.take({
      by: 'railway',
      what: 'the train',
      aboard: seatPlace,
      lost() {
        aboard = hold = null;
        if (onFeet) letGo();
        player.character.seat(null);
        save.touch();
        tell();
      },
    });
    if (!taken) return void hud.flash(player.rides.why());
    hold = taken;
    aboard = { key: e.key, line: e.line, j: e.j, car, seat };
    player.vel.set(0, 0, 0);
    player.character.seat(BENCH);
    if (!quiet) hud.flash(`aboard, on ${e.line.name} · next stop ${nextStop(e).name}`, SAY);
    save.touch();
    tell();
  }

  // Off the train: onto the platform beside your car, if it's standing at
  // a station (or `anywhere`, when you're going somewhere else).
  function leave(anywhere = false) {
    if (!aboard) return false;
    const e = trains.get(aboard.key);
    const st = e && stationAt(e);
    if (!anywhere) {
      if (!e) return false;
      if (!st) {
        hud.flash(`next stop ${nextStop(e).name}, in ${when(e.w.due)} · get off there`, SAY);
        return false;
      }
    }
    const was = aboard;
    aboard = null;
    letGo();
    if (hold) hold.release();
    hold = null;
    player.character.seat(null);
    player.vel.set(0, 0, 0);
    if (st) {
      const car = e.train.cars[was.car].group.position;
      nearest(e.line, car.x, car.z, _n);
      const spot = platformSpot(e.line, st, _n.s - st.s);
      player.pos.set(spot.x, player.groundAt(spot.x, spot.z), spot.z);
      player.yaw = spot.yaw + Math.PI;
      player.grounded = true;
    }
    save.touch();
    tell();
    return true;
  }

  // A spot on a station's platform, `along` m from its middle: where you
  // stand, and the way that faces the track.
  function platformSpot(line: Line, st: Station, along = 0) {
    const a = Math.max(-PLATFORM + 2, Math.min(PLATFORM - 2, along));
    pointAt(line, st.s + a, _p);
    const off = (PLATFORM_EDGE + PLATFORM_W / 2) * st.side;
    return { x: _p.x + _p.dz * off, z: _p.z - _p.dx * off, yaw: Math.atan2(-_p.dz * st.side, _p.dx * st.side) };
  }

  // The car you could climb into from where you are: the nearest coach of
  // a train that's here, and the seat nearest you in it.
  function coachNear(): Near | null {
    let best: { e: Entry; car: number; d: number; seat?: number } | null = null;
    const p = player.pos;
    for (const e of trains.values()) {
      for (const c of COACHES) {
        const g = e.train.cars[c].group;
        if (Math.abs(g.position.y - p.y) > 3) continue;
        const yaw = g.rotation.y;
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        const dx = p.x - g.position.x;
        const dz = p.z - g.position.z;
        const along = Math.max(0, Math.abs(dx * fx + dz * fz) - e.train.cars[c].len / 2);
        const across = Math.max(0, Math.abs(dx * fz - dz * fx) - CAR_BOX.half);
        const d = Math.hypot(along, across);
        if (d < BOARD && (!best || d < best.d)) best = { e, car: c, d };
      }
    }
    if (!best) return null;
    let seat = 0;
    let sd = Infinity;
    for (let k = 0; k < SEATS; k++) {
      best.e.train.seat(best.car, k, _seat);
      const d = Math.hypot(_seat.x - p.x, _seat.z - p.z) + (taken(best.e.key, best.car, k) ? 50 : 0);
      if (d < sd) {
        sd = d;
        seat = k;
      }
    }
    best.seat = seat;
    return best as Near;
  }

  // ── The stations (Y), getting on and getting off (F) ──────────────────────
  // The stations are a tab beside the map.
  const showing = () => map.isOpen && map.tab === 'rail';
  const panel = new StationPanel({ onPick: (id: string) => go(id), showing, onClose: () => map.close() });
  map.addTab({
    id: 'rail',
    label: 'stations',
    el: panel.el,
    shown() {
      L.prefetch(player.pos.x, player.pos.z, REACH);
      refreshPanel();
    },
  });
  // Y: the stations to go to. (Getting on and off is the act key's, F, as
  // with everything else you get into.)
  commands.add({ id: 'railway', keys: ['KeyY'], group: 'WANDER', label: 'railway: the stations to go to', icon: pictures.TRAIN, run: () => map.open('rail') });
  commands.describe({ group: 'WANDER', help: 'F', pad: ['PadY'], label: 'beside a standing train: get on · aboard: stand up, sit down · at a station: get off' });
  act.offer({
    id: 'train',
    at() {
      if (aboard) {
        const e = trains.get(aboard.key);
        const stood = !!e && standingAt(e);
        const off = { d: 0, word: 'get off', run: () => leave(), icon: pictures.TRAIN };
        if (onFeet) {
          // on your feet: into a seat you're by; or off, at a station
          const seat = seatNear();
          if (seat !== null) return { d: 0, word: 'sit down', run: () => sitDown(seat), icon: pictures.TRAIN };
          return stood ? off : null;
        }
        // in your seat: off, at a station; or up, to walk about
        return stood ? off : { d: 0, word: 'stand up', run: () => getUp(), icon: pictures.TRAIN };
      }
      if (!player.rides.free) return null;
      const c = coachNear();
      if (!c) return null;
      return { d: c.d, word: 'get on', run: () => (c.e.w.v < STOOD ? board(c.e, c.car, c.seat) : hud.flash('wait for it to stop at a station')), icon: pictures.TRAIN };
    },
  });

  // ── Walking about your car ────────────────────────────────────────────────
  // On your feet in the car (aboard, but not in a seat), it carries you
  // (player.deck): you walk about it where it was when you got up, or last
  // stood at a station (`still`: there its floor, walls and chairs are solid,
  // as solids), and are put where that is on it now (`at`), going round the
  // bends and up and down the grades with it. Standing at a station, its
  // doors on the platform's side are open: walk out of one onto the platform,
  // or in from it. (walk.js has the geometry.)
  let onFeet = false;
  const carDeck = { still: { x: 0, y: 0, z: 0, yaw: 0 }, at: { x: 0, y: 0, z: 0, yaw: 0 } };
  const _l = { x: 0, z: 0 };
  const _f = { x: 0, y: 0, z: 0, yaw: 0 };
  const walkable = new Map(); // `${train}:${car}` -> the frame and doors its solids are at
  const standingAt = (e: Entry) => e.w.at >= 0 && e.w.v < STOOD;
  const yoursNow = (e: Entry, c: number) => onFeet && aboard && aboard.key === e.key && aboard.car === c;

  // Off the train, whichever way: on your own feet, carried by nothing.
  function letGo() {
    onFeet = false;
    if (player.deck === carDeck) player.deck = null;
  }
  // Up out of your seat, into the aisle beside it.
  function getUp() {
    const a = aboard;
    const e = a && trains.get(a.key);
    if (!a || !e || onFeet) return;
    if (hold) hold.release();
    hold = null;
    player.character.seat(null);
    aisleBeside(a.seat, _l);
    onFeet = true;
    e.train.frame(a.car, _l.z, carDeck.at);
    Object.assign(carDeck.still, carDeck.at);
    putCars();
    player.deck = carDeck;
    toWorldFrame(carDeck.still, _l.x, _l.z, _p);
    e.train.seat(a.car, a.seat, _seat);
    player.spawnOnDeck(_p.x, _p.z, _seat.yaw, _seat.yaw + Math.PI, carDeck.still.y + COACH.floor);
    stand.x = _l.x;
    stand.z = _l.z;
    stand.yaw = _seat.yaw - carDeck.still.yaw;
    save.touch();
    tell();
  }
  // On your feet, into a seat.
  function sitDown(seat: number) {
    const a = aboard;
    const e = a && trains.get(a.key);
    if (!a || !e || !onFeet) return;
    if (!player.rides.free) return void hud.flash(player.rides.why());
    const car = a.car;
    letGo();
    board(e, car, seat, true);
  }
  // The seat you're by, on your feet in a car, if you are by one.
  function seatNear() {
    const a = aboard;
    if (!onFeet || !a) return null;
    inFrame(carDeck.at, player.pos.x, player.pos.z, _l);
    const { seat, d } = nearestSeat(_l.x, _l.z, (k: number) => taken(a.key, a.car, k));
    return d < SIT ? seat : null;
  }
  // What is solid of each car you could walk about, where it is.
  function putCars() {
    const p = player.pos;
    for (const e of trains.values()) {
      const st = standingAt(e) ? stationAt(e) : null;
      const side = st ? st.side : 0;
      if (e.doorSide !== side) {
        e.doorSide = side;
        for (const c of COACHES) {
          e.train.doors(c, 0, false);
          if (side) e.train.doors(c, side, true);
        }
      }
      for (const c of COACHES) {
        const id = `${e.key}:${c}`;
        const yours = yoursNow(e, c);
        const g = e.train.cars[c].group;
        const near = st && Math.abs(g.position.x - p.x) < NEAR_CAR && Math.abs(g.position.z - p.z) < NEAR_CAR && Math.abs(g.position.y - p.y) < 6;
        if (!yours && !near) {
          if (walkable.delete(id)) solids.clear(id);
          continue;
        }
        const f = yours ? carDeck.still : e.train.frame(c, 0, _f);
        const stamp = `${f.x.toFixed(3)},${f.z.toFixed(3)},${f.y.toFixed(3)},${f.yaw.toFixed(4)},${side}`;
        if (walkable.get(id) === stamp) continue;
        walkable.set(id, stamp);
        solids.set(id, carSolids(f, side));
      }
    }
    for (const id of walkable.keys()) {
      if (!trains.has(id.slice(0, id.lastIndexOf(':')))) {
        walkable.delete(id);
        solids.clear(id);
      }
    }
  }
  // Each frame, once the trains are where they are now and before you move:
  // carried in the car you're on your feet in, or not, and the cars put
  // where they are.
  game.addSystem({
    name: 'train-cars',
    phase: 'input',
    update() {
      const p = player.pos;
      if (onFeet && aboard) {
        const e = trains.get(aboard.key);
        inFrame(carDeck.at, p.x, p.z, _l);
        if (!e || Math.abs(_l.x) > COACH.half + LEFT_CAR || Math.abs(_l.z) > COACH.body + 0.6 || Math.abs(p.y - carDeck.at.y - COACH.floor) > 1.8) {
          // out of an open door onto the platform (or somewhere else altogether)
          const st = e && standingAt(e) ? stationAt(e) : null;
          aboard = null;
          letGo();
          if (hold) hold.release();
          hold = null;
          if (st) hud.flash(st.name, SAY);
          save.touch();
          tell();
        } else {
          e.train.frame(aboard.car, Math.max(-COACH.body, Math.min(COACH.body, _l.z)), carDeck.at);
          // standing at a station, where you walk about it is where it is
          if (standingAt(e)) Object.assign(carDeck.still, carDeck.at);
          // tell the others where you are in it, a few times a second while you move
          const moved = Math.abs(_l.x - stand.x) > 0.03 || Math.abs(_l.z - stand.z) > 0.03 || Math.abs(player.yaw - carDeck.at.yaw - stand.yaw) > 0.1;
          if (moved) {
            stand.x = _l.x;
            stand.z = _l.z;
            stand.yaw = player.yaw - carDeck.at.yaw;
            if (performance.now() - stand.said > 150) tell();
          }
        }
      }
      putCars();
      // walked in through an open door
      if (!aboard && player.rides.free) {
        for (const e of trains.values()) {
          if (!standingAt(e)) continue;
          for (const c of COACHES) {
            if (!walkable.has(`${e.key}:${c}`)) continue;
            const f = e.train.frame(c, 0, _f);
            inFrame(f, p.x, p.z, _l);
            if (Math.abs(_l.x) > COACH.inner - 0.05 || Math.abs(_l.z) > COACH.body - 0.05 || Math.abs(p.y - f.y - COACH.floor) > 0.45) continue;
            aboard = { key: e.key, line: e.line, j: e.j, car: c, seat: nearestSeat(_l.x, _l.z, (k: number) => taken(e.key, c, k)).seat };
            onFeet = true;
            e.train.frame(c, _l.z, carDeck.at);
            Object.assign(carDeck.still, carDeck.at);
            stand.x = _l.x;
            stand.z = _l.z;
            stand.yaw = player.yaw - carDeck.at.yaw;
            player.deck = carDeck;
            putCars();
            hud.flash(`aboard, on ${e.line.name} · next stop ${nextStop(e).name}`, SAY);
            save.touch();
            tell();
            return;
          }
        }
      }
    },
  });
  // The camera keeps inside the car you're in, as it would in a real one: it
  // comes in as near as it has to. (On your feet, it's worked out where you
  // walk about the car: `still`.)
  player.cameraBlockers.push((origin: Vec, dir: Vec) => {
    const a = aboard;
    const e = a && trains.get(a.key);
    if (!a || !e) return Infinity;
    return onFeet ? exitFrame(carDeck.still, origin, dir) : exitCar(e.train.cars[a.car].group.matrixWorld, origin, dir);
  });
  // Lamps in the cars, lit by the pool of real lights (render/lights.js): over
  // the aisle where you are, and one in each car near you.
  const lamps: Lamp[] = [];
  const lampAt = (i: number): Lamp => lamps[i] || (lamps[i] = { x: 0, y: 0, z: 0, color: [1, 0.78, 0.5], power: 0, range: 7, decay: 1.4, shadow: false });
  game.lights.addSource(scene, (eye: Vec, out: any) => {
    const night = SKY.uNight.value;
    let n = 0;
    for (const e of trains.values()) {
      for (const c of COACHES) {
        const g = e.train.cars[c].group;
        if (!e.train.detailed || Math.abs(g.position.x - eye.x) > 60 || Math.abs(g.position.z - eye.z) > 60) continue;
        if (aboard && aboard.key === e.key && aboard.car === c) {
          for (const z of [-2.4, 0, 2.4]) {
            const l = lampAt(n++);
            e.train.point(c, 0, COACH.ceiling - 0.2, z, l);
            l.power = 0.5 + 2.4 * night;
            l.range = 5;
            out.push(l);
          }
        } else {
          const l = lampAt(n++);
          e.train.point(c, 0, COACH.ceiling - 0.2, 0, l);
          l.power = 1.5 + 4 * night;
          l.range = 9;
          out.push(l);
        }
      }
    }
  });

  // Off to a station: onto its platform, facing the track.
  let arriving: { st: Station; spot: ReturnType<typeof platformSpot> & { cam?: number }; frames: number } | null = null;
  function go(id: string) {
    const st = L.byId(id) as Station | null;
    const line = st && lineOf(st);
    if (!st || !line || !stands(line)) return false;
    if (!aboard && !player.rides.free) {
      hud.flash(player.rides.why());
      return false;
    }
    if (aboard) leave(true);
    map.close();
    show(stationEntry(line, st));
    const spot = platformSpot(line, st);
    // looking along the platform, the track to one side: whichever way a
    // train comes, it comes into view
    const cam = spot.yaw + Math.PI + 1.15 * st.side;
    player.spawn(spot.x, spot.z, spot.yaw, cam);
    player.camPitch = 0.22;
    arriving = { st, spot: { ...spot, cam }, frames: 0 };
    reached.add(st.id);
    const due = table(line).due(st.k, clock());
    hud.flash(`${st.name}, on ${line.name} · ${due.wait < 1 ? `a train is in, leaving in ${when(due.leaves)}` : `the next train is in ${when(due.wait)}`}`, SAY);
    return true;
  }

  // ── Everyone else here ────────────────────────────────────────────────────
  // They're told which train you're on, and you see them on theirs.
  const riders = new Map<string, { key: string; car: number; seat: number; stand: { x: number; z: number; yaw: number } | null; at?: { x: number; z: number; yaw: number } }>(); // peer id -> { key, car, seat }
  // (on your feet, where you are in the car comes too, which the others place you by)
  const stand = { x: 0, z: 0, yaw: 0, said: 0 };
  function tell() {
    if (!aboard) return void save.say('train', { line: null });
    const body: Record<string, unknown> = { line: aboard.line.id, train: aboard.j, car: aboard.car, seat: aboard.seat };
    if (onFeet) body.stand = standBody(stand.x, stand.z, stand.yaw);
    save.say('train', body);
    stand.said = performance.now();
  }
  const taken = (key: string, car: number, seat: number) => {
    for (const r of riders.values()) if (r.key === key && r.car === car && r.seat === seat) return true;
    return false;
  };
  save.on('message', (msg: { ch: string; from: string; body?: any }) => {
    if (msg.ch !== 'train') return;
    const b = msg.body || {};
    const ok = typeof b.line === 'string' && Number.isInteger(b.train) && COACHES.includes(b.car) && Number.isInteger(b.seat) && b.seat >= 0 && b.seat < SEATS;
    if (ok) {
      const was = riders.get(msg.from);
      riders.set(msg.from, { key: `${b.line}#${b.train}`, car: b.car, seat: b.seat, stand: readStand(b.stand), at: was?.at });
    }
    else unseat(msg.from);
  });
  function unseat(id: string) {
    riders.delete(id);
    const p = peers && peers.get(id);
    if (p) {
      p.character.seat(null);
      p.pose = null;
    }
  }
  if (peers) peers.on('change', () => aboard && tell());
  function seatRiders(dt: number) {
    if (!peers) return;
    for (const [id, r] of riders) {
      const p = peers.get(id);
      if (!p) {
        riders.delete(id);
        continue;
      }
      const e = trains.get(r.key);
      if (!e) {
        if (p.character.seated) p.character.seat(null);
        p.pose = null;
        continue;
      }
      const ch = p.character;
      if (r.stand) {
        // on their feet: where they say they are in the car, eased, and walking as fast as that goes
        if (ch.seated) ch.seat(null);
        const c = r.at || (r.at = { ...r.stand });
        const k = 1 - Math.exp(-8 * dt);
        const dx = (r.stand.x - c.x) * k;
        const dz = (r.stand.z - c.z) * k;
        c.x += dx;
        c.z += dz;
        let turn = (r.stand.yaw - c.yaw) % (Math.PI * 2);
        if (turn > Math.PI) turn -= Math.PI * 2;
        if (turn < -Math.PI) turn += Math.PI * 2;
        c.yaw += turn * k;
        const at = e.train.point(r.car, c.x, COACH.floor, c.z, _w);
        p.pose = { x: at.x, y: at.y, z: at.z, yaw: e.train.cars[r.car].group.rotation.y + c.yaw, speed: Math.hypot(dx, dz) / Math.max(dt, 1e-4) };
        continue;
      }
      p.pose = null;
      r.at = undefined;
      e.train.seat(r.car, r.seat, _seat);
      ch.root.position.set(_seat.x, _seat.y - SEAT_HIPS, _seat.z);
      ch.root.rotation.y = _seat.yaw;
      p.flag.position.set(_seat.x, _seat.y + 1.35, _seat.z);
    }
  }

  // ── Saving: which train you're on, so you're still on it next time ────────
  let pending: any = null;
  save.register({
    id: 'train',
    scope: 'yours',
    collect: () => (aboard ? { line: aboard.line.id, train: aboard.j, car: aboard.car, seat: aboard.seat } : null),
    validate: (r: any) => (r && typeof r.line === 'string' && Number.isInteger(r.train) && COACHES.includes(r.car) && Number.isInteger(r.seat) && r.seat >= 0 && r.seat < SEATS ? r : null),
    restore(r) {
      pending = null;
      const line = r && L.byId(r.line);
      if (!line || !stands(line) || r.train >= table(line).trains) return;
      // the train has gone on without you: you open where it is now
      const w = table(line).where(r.train, clock());
      pointAt(line, w.s - TRAIN_LEN / 2, _p);
      player.arrival = { x: _p.x, z: _p.z, yaw: Math.atan2(_p.dx, _p.dz) };
      pending = r;
    },
  });
  game.on('ready', () => {
    if (!pending) return;
    const r = pending;
    pending = null;
    placeTrains(clock());
    const e = trains.get(`${r.line}#${r.train}`);
    if (e) board(e, r.car, r.seat);
  });

  // ── On the map ────────────────────────────────────────────────────────────
  const places = new Map<string, any>();
  function asPlace(line: Line, st: Station) {
    let p = places.get(st.id);
    if (p) return p;
    const tt = table(line);
    const every = Math.round(tt.period / tt.trains / 60);
    p = { id: st.id, x: st.x, z: st.z, name: st.name, kind: 'station', note: `on ${line.name} · a train about every ${every} minutes`, glyph: STATION_GLYPH, visited: false, shape: st.shape.map((r: number[]) => corners(st, r)) };
    places.set(st.id, p);
    return p;
  }
  map.places.addSource({
    within(x0: number, z0: number, x1: number, z1: number) {
      const out: any[] = [];
      for (const line of L.within(x0, z0, x1, z1, false)) {
        if (!stands(line)) continue;
        for (const st of line.stations) if (st.x >= x0 && st.x <= x1 && st.z >= z0 && st.z <= z1) out.push(asPlace(line, st));
      }
      return out;
    },
    get(id: string) {
      if (!String(id).startsWith('station:')) return null;
      const st = L.byId(id) as Station | null;
      const line = st && lineOf(st);
      return st && line && stands(line) ? asPlace(line, st) : null;
    },
    // (a line keeps inside its own square)
    list: 'stations',
    nearest: (x: number, z: number) =>
      new GridNearest(x, z, {
        size: CELL,
        at(i: number, j: number) {
          const line = L.peek(i, j);
          return line === undefined ? undefined : line && stands(line) ? line.stations.map((st: Station) => asPlace(line, st)) : [];
        },
      }),
  });
  map.addLayer(
    railLayer(() => {
      const at = player.pos;
      const t = clock();
      const known = L.known(at.x, at.z, REACH).filter(stands);
      const marks: any[] = [];
      for (const line of known) {
        const tt = table(line);
        for (let j = 0; j < tt.trains; j++) {
          pointAt(line, tt.where(j, t).s - TRAIN_LEN / 2, _p);
          marks.push({ x: _p.x, z: _p.z, dx: _p.dx, dz: _p.dz, len: TRAIN_LEN });
        }
      }
      return { lines: known, trains: marks };
    }),
  );

  // ── Sound ─────────────────────────────────────────────────────────────────
  const heard: { heard: any[]; whistles: Array<{ id: string; pattern: string }> } = { heard: [], whistles: [] };
  sound.addLayer(trainSounds(heard));
  const blow = (e: Entry, pattern: string) => heard.whistles.push({ id: e.key, pattern });
  // where each line crosses a footpath, for the whistle
  const crossings = new Map<string, number[]>();
  function crossingsOf(line: Line) {
    let list = crossings.get(line.id);
    if (list) return list;
    list = [];
    let run = -1;
    for (let i = 0; i <= line.n; i++) {
      const k = i % line.n;
      gen.pathMask(line.x[k], line.z[k]);
      const on = i < line.n && (gen.pathEdgeMain ?? 0) < 0;
      if (on && run < 0) run = i;
      if (!on && run >= 0) {
        const s = ((run + i - 1) / 2) * line.ds;
        if (line.stations.every((st: Station) => Math.abs(ahead(st.s, s, line.length) - line.length / 2) < line.length / 2 - 80)) list.push(s);
        run = -1;
      }
    }
    crossings.set(line.id, list);
    return list;
  }

  // ── Every frame ───────────────────────────────────────────────────────────
  let lookIn = 0;
  let prefetchIn = 0;
  let panelIn = 0;
  const reached = new Set<string>();
  // Where the lines are further off is looked for a little at a time, out of
  // what the frame can spare (game/budget.ts).
  game.budget.add({ name: 'railway', work: (ms) => L.pump(ms) });
  game.addSystem({
    name: 'railway',
    phase: 'world',
    update({ dt }) {
      const at = game.focus;
      // whistles not heard last frame (the sound off) are let go
      heard.whistles.length = 0;
      // what's stood up round you
      lookIn -= dt;
      if (lookIn <= 0) {
        lookIn = LOOK_EVERY;
        const want = wanted(at);
        const keys = new Set(want.map((w) => w.key));
        queue = want.filter((w) => !shown.has(w.key)).sort((a, b) => a.d - b.d);
        for (const e of shown.values()) if (!keys.has(e.key) && Math.hypot(e.x - at.x, e.z - at.z) - e.r > HIDE) hide(e);
      }
      const t0 = performance.now();
      while (queue.length && (performance.now() - t0 < BUILD_MS || arriving)) {
        show(queue.shift());
        if (arriving) break;
      }
      // the lines further off, a little at a time
      prefetchIn -= dt;
      if (prefetchIn <= 0) {
        prefetchIn = PREFETCH_EVERY;
        L.prefetch(at.x, at.z, REACH);
      }
      if (showing()) {
        panelIn -= dt;
        if (panelIn <= 0) refreshPanel();
      }

      // just arrived somewhere: stand on the platform once it's there
      if (arriving) {
        arriving.frames++;
        const { spot } = arriving;
        player.pos.x = spot.x;
        player.pos.z = spot.z;
        if (chunks.isFullyLoaded() || arriving.frames > 240) {
          player.spawn(spot.x, spot.z, spot.yaw, spot.cam);
          arriving = null;
        }
      }

      // the trains: smoke, whistles, and how they sound
      const list: NonNullable<Entry['heard']>[] = [];
      for (const e of trains.values()) {
        const w = e.w;
        const was = e.was || w;
        steam(e, dt);
        if (w.at >= 0 && w.leaves < 1.4 && !e.blew.leave) {
          e.blew.leave = 1;
          blow(e, 'leave');
        }
        if (w.at < 0) e.blew.leave = 0;
        if (w.at < 0 && w.due < NEAR_WHISTLE && e.blew.near !== w.next) {
          e.blew.near = w.next;
          blow(e, 'near');
        }
        if (w.at < 0 && w.v > 5) {
          for (const c of crossingsOf(e.line)) {
            const d = ahead(w.s, c, e.line.length);
            if (d > CROSSING[0] && d < CROSSING[1] && e.blew.crossing !== c) {
              e.blew.crossing = c;
              blow(e, 'crossing');
            }
          }
        }
        // arriving, with you aboard
        if (aboard && aboard.key === e.key && w.at >= 0 && was.at < 0) hud.flash(`${e.line.stations[w.at].name} · ${(input as any).isTouch ? 'get off here' : 'F to get off'}`, SAY);
        const h = e.heard || (e.heard = { id: e.key, d: 0, stack: new THREE.Vector3(), mid: new THREE.Vector3(), v: 0, odo: 0, braking: false });
        e.train.stack(h.stack);
        e.train.middle(h.mid);
        h.d = h.mid.distanceTo(camera.position);
        h.v = w.v;
        h.odo = e.train.turned;
        h.braking = w.at < 0 && w.v < (was.v ?? w.v) - 1e-4;
        list.push(h);
      }
      list.sort((a, b) => a.d - b.d);
      heard.heard = list.slice(0, HEARD);
      dusk(SKY.uNight.value);
      smoke.update(dt, SHARED.uWind.value, camera.position);
      seatRiders(dt);

      // coming to a station on foot
      if (!aboard) {
        for (const line of near(at.x, at.z, 40, false)) {
          for (const st of line.stations) {
            if (reached.has(st.id) || Math.hypot(st.x - at.x, st.z - at.z) > ARRIVE) continue;
            reached.add(st.id);
            if (!game.marks || game.marks.tracked !== st.id) hud.flash(`${st.name} · ${line.name}`);
          }
        }
      }
      cue();
    },
  });

  // Smoke from the stack: thick and grey working hard, a thin white wisp
  // standing.
  function steam(e: Entry, dt: number) {
    const w = e.w;
    const working = w.v > STOOD;
    const rate = working ? Math.min(PUFFS_MOST, (4 * w.v) / DRIVER_TURN) : 2.2;
    e.puff += dt * rate;
    if (e.puff < 1) return;
    e.puff -= Math.floor(e.puff);
    pointAt(e.line, w.s, _p);
    const stack = e.train.stack(_v);
    const pulling = working && w.v < 9;
    const up = working ? 2.2 + Math.random() * 0.8 : 0.9 + Math.random() * 0.4;
    smoke.puff(stack, _p.dx * w.v * 0.55, up, _p.dz * w.v * 0.55, working ? (pulling ? 1.5 : 1.1) : 0.55, working ? 0.6 : 0.1, working ? 0.7 * SKY.uNight.value : 0);
    // sparks off the fire, more of them in the dark where they show
    if (working && Math.random() < 0.35 + 0.65 * SKY.uNight.value) {
      for (let k = 0; k < 1 + (Math.random() < 0.5 ? 1 : 0); k++) smoke.ember(stack, _p.dx * w.v * 0.6, 2.5 + Math.random() * 2.5, _p.dz * w.v * 0.6);
    }
    // pulling away, the cylinder cocks blow white steam either side
    if (working && w.v < 3.5) {
      for (const side of [-1, 1]) smoke.puff(e.train.cocks(side, _v), _p.dx * w.v * 0.7 + side * 0.7, 0.35, _p.dz * w.v * 0.7, 0.7, 0);
    }
  }

  // What the act key would do here, said in place of the tool's prompt.
  function cue() {
    const K = (word: string) => act.key(word);
    let html = '';
    if (aboard) {
      const e = trains.get(aboard.key);
      if (e) {
        const st = stationAt(e);
        const sit = onFeet ? seatNear() : null;
        if (st) html = `<b>${K('get off')}</b> get off at ${st.name}${onFeet ? ' (or walk out of a door)' : ''} · it leaves in ${when(e.w.leaves)}`;
        else if (sit !== null) html = `<b>${K('sit down')}</b> sit down · next stop ${nextStop(e).name} · ${when(e.w.due)}`;
        else if (onFeet) html = `next stop ${nextStop(e).name} · ${when(e.w.due)}`;
        else html = `<b>${K('stand up')}</b> stand up · next stop ${nextStop(e).name} · ${when(e.w.due)}`;
      }
    } else {
      const c = coachNear();
      if (c && c.e.w.v < STOOD) html = `<b>${K('get on')}</b> get on · ${c.e.line.name} · next stop ${nextStop(c.e).name}`;
      else if (c) html = 'the train is moving';
    }
    hud.cue(html ? { html } : null, 'railway');
  }

  // The panel's list: the stations within reach, nearest first, and when
  // the next train is due at each.
  function refreshPanel() {
    panelIn = 0.5;
    const p = player.pos;
    const t = clock();
    const rows: any[] = [];
    for (const line of L.known(p.x, p.z, REACH)) {
      if (!stands(line)) continue;
      const tt = table(line);
      line.stations.forEach((st: Station, k: number) => {
        const d = Math.hypot(st.x - p.x, st.z - p.z);
        if (d > REACH) return;
        const due = tt.due(k, t);
        rows.push({
          id: st.id,
          name: st.name,
          line: line.name.replace(/^the /, ''),
          d,
          far: d < 30 ? '' : formatDistance(d),
          way: compass(p.x, p.z, st.x, st.z),
          due: due.wait < 1 ? `a train is in · leaves ${when(due.leaves)}` : `next train ${when(due.wait)}`,
          here: d < 30,
        });
      });
    }
    rows.sort((a, b) => a.d - b.d);
    panel.show(
      rows.slice(0, LISTED).map(({ d, ...r }) => r),
      L.queue.size > 0,
    );
  }

  // ── From the console ──────────────────────────────────────────────────────
  game.provide('railway', {
    lines,
    trains,
    shown,
    get aboard() {
      return aboard ? { line: aboard.line.id, train: aboard.j, car: aboard.car, seat: aboard.seat, standing: onFeet } : null;
    },
    // (for trying things out) where the open door of your car on the platform's
    // side is, standing at a station: the aisle in front of it, and the platform outside
    door() {
      const e = aboard && trains.get(aboard.key);
      const a = aboard;
      const st = e && standingAt(e) ? stationAt(e) : null;
      if (!a || !e || !st) return null;
      const inside = e.train.point(a.car, st.side * 0.1, 0, DOOR.z, { x: 0, y: 0, z: 0 });
      const out = e.train.point(a.car, st.side * (COACH.half + 1.4), 0, DOOR.z, { x: 0, y: 0, z: 0 });
      return { inside, out };
    },
    // the stations within r of you, nearest first, and when trains are due
    list(r = REACH) {
      const p = player.pos;
      const t = clock();
      const out: any[] = [];
      for (const line of near(p.x, p.z, r)) {
        const tt = table(line);
        line.stations.forEach((st: Station, k: number) => {
          const due = tt.due(k, t);
          out.push({ id: st.id, name: st.name, line: line.name, x: Math.round(st.x), z: Math.round(st.z), dist: Math.round(Math.hypot(st.x - p.x, st.z - p.z)), due: Math.round(due.wait), leaves: Math.round(due.leaves) });
        });
      }
      return out.sort((a, b) => a.dist - b.dist);
    },
    go,
    // get on the train beside you, standing at a station
    board() {
      const c = coachNear();
      return c && c.e.w.v < STOOD ? (board(c.e, c.car, c.seat), true) : false;
    },
    getOff: () => leave(),
    // (for trying things out) the next train to stand at a station in `in` s
    soon(id: string, inSeconds = 5) {
      const st = L.byId(id) as Station | null;
      const line = st && lineOf(st);
      if (!st || !line) return null;
      const due = table(line).due(st.k, clock());
      if (due.wait > inSeconds) shift += due.wait - inSeconds;
      return Math.round(table(line).due(st.k, clock()).wait * 10) / 10;
    },
    wait(seconds: number) {
      shift += seconds;
    },
    panel,
  });
}

// m:ss, for a wait
function when(s: number) {
  const t = Math.max(0, Math.round(s));
  if (t >= 600) return `${Math.round(t / 60)} min`;
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

const WAYS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function compass(x: number, z: number, tx: number, tz: number) {
  const a = Math.atan2(tx - x, -(tz - z));
  return WAYS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}

// A plan rectangle's corners in the world, for the map to draw.
function corners(s: Station, [x0, z0, x1, z1]: number[]) {
  return [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ].map(([lx, lz]) => {
    const p = toWorld(s, lx, lz);
    return [p.x, p.z];
  });
}

// How far along a ray (origin, dir: THREE.Vector3s) it meets an upright box
// turned to a yaw ({ x, y, z, half, yaw }), or Infinity. A ray that starts
// inside one isn't stopped by it.
function rayBox(origin: Vec, dir: Vec, b: { x: number; y: number; z: number; half: number[]; yaw: number }) {
  const c = Math.cos(b.yaw);
  const s = Math.sin(b.yaw);
  const ox = origin.x - b.x;
  const oz = origin.z - b.z;
  const o = [ox * c - oz * s, origin.y - b.y, ox * s + oz * c];
  const d = [dir.x * c - dir.z * s, dir.y, dir.x * s + dir.z * c];
  let t0 = 0;
  let t1 = Infinity;
  for (let a = 0; a < 3; a++) {
    const h = b.half[a];
    if (Math.abs(d[a]) < 1e-9) {
      if (o[a] < -h || o[a] > h) return Infinity;
      continue;
    }
    let u = (-h - o[a]) / d[a];
    let v = (h - o[a]) / d[a];
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t0 > t1) return Infinity;
  }
  const inside = Math.abs(o[0]) < b.half[0] && Math.abs(o[1]) < b.half[1] && Math.abs(o[2]) < b.half[2];
  return inside ? Infinity : t0;
}
