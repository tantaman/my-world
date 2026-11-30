// Farms: out on the country roads between the towns, a farm with its yard
// by the road, its orchards, strawberry beds and pumpkin patch behind, and
// (at some) a fall festival in the field beside it. Walk in, pick what you
// like and bring it back to the stand to weigh; take the hay ride round the
// back on the wagon behind the tractor; drive a tractor yourself; or find
// the cider and the band and the corn maze.
//
//   farms.js      where they are, grown from the seed along a road
//   plan.js       what's where on a farm, as numbers
//   build.js      what the yard looks like; grounds.js the orchards and fields;
//                 festival.js the festival; crops.js, shapes.js, parts.js, signs.js
//   tractor.js    the tractor and the wagon; ride.js the hay ride's way round
//   picking.js    what's picked and what you have; folks.js the people
//   animals.js    the cows, goats and hens; wander.js what they do; barnyard.js
//                 what they live in
//   sound.js      picking, the bonfire, the band; pictures.js what you have, in your pack
//
// Nothing about the land changes for a farm (farms.js), and nothing about it
// is saved but what you have of it, and which you've been to.
//
// This file tells the rest of the game about them:
//   - plants are kept off their land, grass off the yard, the lawn and the beds,
//     and building away
//   - the buildings, the stalls, the stage, the trees and the fences are solid
//   - they're on the map, and found in Routes
//   - what's at hand (act: F): pick fruit, weigh it at the stand, ride the
//     hay wagon, drive a tractor, pet the goats and cows and feed them, scatter
//     feed for the hens, and at the festival, the stalls' wares
//
// From the console:
//   world.farms.list()               the farms found round you, nearest first
//   await world.farms.go(id?)        by the farm stand of the nearest (or that one)
//   await world.farms.nearby(opts)   the nearest farm (opts.festival: with a festival)
//   world.farms.state                where you are and what you're doing
//   world.farms.basket               what you have

import * as THREE from 'three';
import { Farms, clearOf, yardTop, REACH as FARM_REACH, farmOf } from './farms.js';
import { buildFarm } from './build.js';
import { setPicked } from './grounds.js';
import { Picker, Basket, THINGS, PICKING, PICK_EVERY } from './picking.js';
import { TractorModel, WagonModel, TRACTOR, PAINTS, WAGON_SEATS, WAGON } from './tractor.js';
import { Ride, lie } from './ride.js';
import { makeFolk, sitDown, playing, Walker, SAYS } from './folks.js';
import { bonfireSounds, festivalSounds } from './sound.js';
import { Brain, KINDS as BRAIN } from './wander.js';
import { bodyFor, nameOf } from './animals.js';
import * as pictures from './pictures.js';
import * as P from './plan.js';
import { Car } from '../cars/drive.js';
import { carSounds } from '../cars/sound.js';
import { farmSkins } from './skins.js';
import { onPlan, planDiscs, toWorld, toLocal } from '../world/frame.js';
import { VEG_STRIDE } from '../world/flora.js';
import { GridNearest } from '../core/nearest.js';
import { rayBox, segDist, waterSample } from '../core/geom.js';
import { formatDistance } from '../core/format.js';
import { mulberry32 } from '../noise.js';
import { SEAT_HIPS } from '../player/character.js';
import { SKY } from '../render/uniforms.js';
import { OVER } from '../render/pipeline.js';
import { flameBox, createFlameMaterial } from '../render/flame.js';
import { CELL } from '../roads/roads.js';

const SHOW = 300; // m: a farm this close is stood up...
const HIDE = 390; // ...and taken down past this
const REACH = 3200; // m round you whose roads' farms are looked for, in the background
const PREFETCH_EVERY = 2; // s between asking for the ones round you
const LOOK_EVERY = 0.6; // s between looks round for one to stand up
const ARRIVE = 45; // m from the stand that you've been to a farm
const HAND_UP = 1.3; // m over your feet that you pick from, for what grows high
const FOOT_UP = 0.4; // ...and for what grows low
const REACH_LOW = 1.4;
const STAND_REACH = 2.6; // m from the scale that you can use the stand
const STALL_REACH = 2.4; // m from a stall's front that you can ask for its wares
const TRACTOR_REACH = 2.2; // m from the side of a tractor that you can get on
const WAGON_REACH = 2.6; // m from the wagon that you can hop on
const GET_OFF = 2.5; // m/s: slower than this, you can get off a tractor
const MOVED = 3; // m: put somewhere else further than this and you're off (rides.ts)
const AROUND = 40; // m round the tractor within which the roads are looked at
const BEHIND = 1.4; // 1/s: how quickly the camera swings round behind the tractor
const BACK = [3.2, 0.12, 6]; // m further back the camera sits: standing, for each m/s, and at most
const DRIVE_UP = 0.5; // m: built things no higher than this over its wheels, a tractor drives up onto
const SAY_MS = 4200;
const OPEN = [10, 22.5]; // the hours the festival's on
const NIGHT_ON = 0.35; // how dark (SKY.uNight) before the lights come on
const SIGN_LIT = [0.05, 0.9];
// Sat on a bale, and at the wheel.
const SIT = { spread: 0.2, hang: 0.4, fwd: 0.3, lean: 0.12, reins: 0.1 };
const DRIVE = { spread: 0.2, hang: 0.4, fwd: 0.45, lean: -0.08, reins: 0.8 };
const KEEP_BACK = { pine: 2.4, broad: 2.8, birch: 2, bush: 1, fern: 0.3, rock: 1.4, log: 2.4 };
const SCALED = { rock: true, log: true };
// the map's badge: a barn
const BARN_GLYPH = ['...#...', '..###..', '.#####.', '#######', '##.#.##', '##.#.##', '#######'];

const _l = { x: 0, z: 0 };
const _w = { x: 0, z: 0 };
const _d = { x: 0, y: 0, z: 0, yaw: 0 };
const _s = { x: 0, y: 0, z: 0, yaw: 0 };
const _water = waterSample();
const _seg = { d: 0, t: 0, nx: 0, nz: 0 };
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export const after = ['render', 'ui', 'world', 'player', 'audio', 'build', 'map', 'save', 'act', 'pack', 'towns', 'railway', 'roads', 'cars', 'roadstops', 'hell', 'interstate', 'skirmish'];
export function installFarms(game) {
  const { scene, gen, chunks, grass, solids, landforms, player, input, builder, map, hud, commands, save, sound, towns, railway, roads, cars, roadstops, hell, act, pack, sky } = game;

  // ── Where they are ────────────────────────────────────────────────────────
  const keepOff = clearOf({ landforms, there: roads.there, towns: towns.towns, lines: railway.lines, dealers: cars.dealers, stops: roadstops.stops, hell: hell && hell.gate ? hell.gate : null, start: player.start });
  const farms = new Farms(gen, { roads: roads.roads, stands: roads.stands, keepOff });

  // Not where something has been built, a fire laid or a stump left (anything
  // not grown from the seed). Asked once each, after the save is in.
  const standing = new Map();
  function stands(s) {
    let yes = standing.get(s.id);
    if (yes !== undefined) return yes;
    yes = true;
    const r = Math.hypot(P.GROUNDS[2] - P.GROUNDS[0], P.GROUNDS[3] - P.GROUNDS[1]) / 2 + P.SKIRT;
    const c = toWorld(s, 0, -50);
    for (const o of builder.obstacles.built(c.x, c.z, r)) if (onPlan(s, o.x, o.z, P.SKIRT)) yes = false;
    standing.set(s.id, yes);
    return yes;
  }
  const found = (x0, z0, x1, z1, wait = false) => farms.within(x0, z0, x1, z1, wait).filter(stands);

  // ── The forest round them ─────────────────────────────────────────────────
  // (what covers a farm, a little beyond: worked out once each, asked for every plant and blade of grass)
  const covered = new Map();
  const clearedOf = (s) => {
    let r = covered.get(s.id);
    if (!r) covered.set(s.id, (r = s.plan.map(([x0, z0, x1, z1]) => [x0 - P.SKIRT, z0 - P.SKIRT, x1 + P.SKIRT, z1 + P.SKIRT])));
    return r;
  };
  function clearChunk(ch, list) {
    if (!ch.vegLists || !list.length) return;
    for (const kind in ch.vegLists) {
      const veg = ch.vegLists[kind];
      for (let o = 0, k = 0; o < veg.length; o += VEG_STRIDE, k++) {
        const scale = veg[o + 4];
        if (scale <= 0) continue;
        const back = (KEEP_BACK[kind] ?? 0.6) * (SCALED[kind] ? scale : 1);
        if (list.some((s) => onPlan(s, veg[o], veg[o + 2], back, clearedOf(s)))) chunks.hideInstance(ch, kind, k);
      }
    }
  }
  const chunkBox = (ch) => [ch.cx * chunks.size - 4, ch.cz * chunks.size - 4, ch.cx * chunks.size + chunks.size + 4, ch.cz * chunks.size + chunks.size + 4];
  chunks.on('vegetation', (ch) => clearChunk(ch, found(...chunkBox(ch))));
  farms.onSite((s) => {
    if (!stands(s)) return;
    for (const ch of chunks.chunks.values()) {
      const b = chunkBox(ch);
      if (b[0] <= s.box[2] && b[2] >= s.box[0] && b[1] <= s.box[3] && b[3] >= s.box[1]) clearChunk(ch, [s]);
    }
    grass.invalidate(...s.box);
  });
  // no grass on the yard, the lawn, the beds, the patch or in the maze
  const bares = new Map();
  const bare = (s) => {
    let rects = bares.get(s.id);
    if (!rects) {
      rects = [P.YARD, [P.BERRIES.x0 - 1, P.BERRIES.z[P.BERRIES.z.length - 1] - 1, P.BERRIES.x1 + 1, P.BERRIES.z[0] + 1], P.PATCH];
      if (s.festival) rects.push([P.MAZE.x0, P.MAZE.z0, P.MAZE.x0 + P.MAZE.cell * P.MAZE.n, P.MAZE.z0 + P.MAZE.cell * P.MAZE.n]);
      bares.set(s.id, rects);
    }
    return rects;
  };
  grass.addClearing((x0, z0, x1, z1) => {
    const list = found(x0, z0, x1, z1);
    if (!list.length) return null;
    return (x, z) =>
      list.some((s) => {
        if (onPlan(s, x, z, 0.1, bare(s))) return true;
        if (!s.festival) return false;
        toLocal(s, x, z, _l);
        return Math.hypot(_l.x - P.LAWN.x, _l.z - P.LAWN.z) < P.LAWN.r;
      });
  });
  const discs = new Map();
  builder.obstacles.addSource(
    (x, z, R, out) => {
      for (const s of found(x - R - 60, z - R - 60, x + R + 60, z + R + 60)) {
        if (!discs.has(s.id)) discs.set(s.id, planDiscs({ ...s, plan: clearedOf(s) }, 7));
        for (const c of discs.get(s.id)) {
          if (Math.hypot(c.x - x, c.z - z) > R + c.r + 1) continue;
          out.push({ x: c.x, z: c.z, what: s.name, dig: c.r + 0.3, wall: c.r + 0.2, footing: c.r + 0.5, roof: c.r, grown: true });
        }
      }
    },
    { grown: true },
  );

  // ── Materials ─────────────────────────────────────────────────────────────
  const signLit = { value: SIGN_LIT[0] };
  const signMats = new Set();
  const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  // (laid over the ground: strips that are drawn over it, from above, whichever way round they were made)
  const flat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const materials = {
    // the building material, and bark, rails, straw, mud, hay and hides, which are photographs over those (skins.js)
    ...farmSkins(plain, flat),
    plain,
    flat,
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    body: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.2, side: THREE.DoubleSide }),
    tyre: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
    // a sign: its picture, giving off a little light of its own after dark
    sign(map) {
      const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: signLit.value, roughness: 0.6, side: THREE.DoubleSide });
      signMats.add(m);
      return m;
    },
  };
  const ground = (x, z) => gen.height(x, z) + (chunks.heightOffset ? chunks.heightOffset(x, z) : 0);

  // ── What's yours: what you have, where you've been ────────────────────────
  const basket = new Basket();
  const been = new Set();
  const kept = { mazes: 0, rides: 0, weighed: 0 };
  save.register({
    id: 'farms',
    scope: 'yours',
    local: 'marks',
    collect: () => ({ ...basket.collect(), been: [...been].slice(-200), mazes: kept.mazes, rides: kept.rides, weighed: kept.weighed }),
    validate(raw) {
      const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
      return { counts: raw && raw.counts, picked: raw && raw.picked, been: raw && Array.isArray(raw.been) ? raw.been.filter((id) => typeof id === 'string').slice(-200) : [], mazes: n(raw && raw.mazes), rides: n(raw && raw.rides), weighed: n(raw && raw.weighed) };
    },
    restore(r) {
      basket.restore(r);
      been.clear();
      for (const id of r.been) been.add(id);
      kept.mazes = r.mazes;
      kept.rides = r.rides;
      kept.weighed = r.weighed;
    },
  });
  pack.have(() =>
    basket.list().map((t) => ({
      label: t.n === 1 ? t.one : t.many,
      note: t.n === 1 ? '' : `${t.n}`,
      icon: { apple: pictures.APPLE, peach: pictures.PEACH, strawberry: pictures.STRAWBERRY, pumpkin: pictures.PUMPKIN, painted: pictures.PUMPKIN, donut: pictures.DONUT, cider: pictures.CIDER, pie: pictures.PIE, caramel: pictures.CARAMEL }[t.kind],
    })),
  );

  // ── Standing them up and taking them down ─────────────────────────────────
  const shown = new Map(); // id -> the farm stood up: { site, built, picker, tractors, ride, people, ... }
  const hoursNow = () => (sky && typeof sky.hours === 'number' ? sky.hours : 12);
  const isOpen = () => hoursNow() >= OPEN[0] && hoursNow() < OPEN[1];
  const ownedOf = (e) => e.built.owned;

  // What's underfoot at (x, z) in the world: the yard's top where it is, else the ground.
  const surface = (s, x, z) => {
    const top = yardTop(s, x, z, ground);
    return top === null ? ground(x, z) : top;
  };
  // ...and in the farm's frame, up from the yard's top
  function groundHere(e, lx, lz) {
    toWorld(e.site, lx, lz, _w);
    return surface(e.site, _w.x, _w.z) - e.site.top;
  }

  function showFarm(s) {
    if (shown.has(s.id)) return;
    const built = buildFarm(s, ground, materials);
    scene.add(built.object);
    solids.set(built, built.solids);
    const sources = built.lights.map((l) => game.lights.add(scene, { ...l, power: 0 }));
    const e = { site: s, built, sources, picker: null, tractors: [], wagon: null, ride: null, people: [], walkers: [], band: [], vendors: [], clerk: null, farmer: null, passengers: [], fire: null, clock: 0, rng: mulberry32(s.seed), greetedAt: -1e9, ridden: false, owner: {}, parked: [] };
    shown.set(s.id, e);
    e.picker = new Picker(built.picks.list, setPicked);
    // the tractors, where they stand, and the wagon behind the one that pulls it
    const model = (paint) => new TractorModel(paint, materials);
    e.ride = new Ride((x, z) => groundHere(e, x, z));
    const rideModel = model(PAINTS[s.seed % PAINTS.length]);
    scene.add(rideModel.object);
    e.tractors.push({ id: 'ride', model: rideModel, ride: true, pose: e.ride.tractor });
    e.wagon = new WagonModel(materials);
    scene.add(e.wagon.object);
    for (const t of P.TRACTORS) {
      const m = model(PAINTS[(s.seed + (t.id === 'red' ? 1 : 3)) % PAINTS.length]);
      scene.add(m.object);
      const r = { id: t.id, model: m, ride: false, parked: { x: t.x, z: t.z, h: t.h }, owner: {} };
      e.tractors.push(r);
      parkTractor(e, r);
    }
    placeRide(e);
    // the people
    peopleOf(e);
    animalsOf(e);
    // the festival: its bonfire's flame
    if (built.fest) {
      const b = built.fest.spots.bonfire;
      const flame = new THREE.Mesh(flameBox(), createFlameMaterial());
      flame.layers.set(OVER);
      flame.position.set(b.x, b.y + 0.05, b.z);
      flame.scale.set(1.15, 1.9, 1.15);
      built.object.add(flame);
      e.fire = flame;
    }
  }

  function hideFarm(e) {
    if (driving && driving.entry === e) return;
    if (riding && riding.entry === e) return;
    scene.remove(e.built.object);
    solids.clear(e.built);
    for (const src of e.sources) game.lights.remove(src);
    // (a tractor's wheels are shared shapes: only its body and lamps are its own)
    const disposeModel = (o) => o.children.forEach((c) => c.isMesh && c.geometry.dispose());
    for (const t of e.tractors) {
      scene.remove(t.model.object);
      if (t.owner) solids.clear(t.owner);
      disposeModel(t.model.object);
    }
    scene.remove(e.wagon.object);
    disposeModel(e.wagon.object);
    for (const p of e.people) {
      scene.remove(p.body.mesh);
      p.body.dispose();
    }
    for (const a of e.animals) {
      scene.remove(a.body.mesh);
      a.body.dispose();
    }
    for (const o of ownedOf(e)) if (o && o.dispose) o.dispose();
    for (const t of e.built.textures) t.dispose();
    e.built.object.traverse((o) => {
      if (!o.isMesh) return;
      if (signMats.delete(o.material)) o.material.dispose();
      if (!o.isInstancedMesh && o.geometry && !(o.geometry.attributes && o.geometry.userData.shared)) o.geometry.dispose();
    });
    e.picker.restore();
    shown.delete(e.site.id);
  }

  // A tractor standing where it was left, on the ground under it, a solid.
  function parkTractor(e, t) {
    const p = t.parked;
    toWorld(e.site, p.x, p.z, _w);
    const h = e.site.yaw + p.h;
    const l = lie((x, z) => surface(e.site, x, z), _w.x, _w.z, h, { base: TRACTOR.base, track: TRACTOR.track });
    t.pose = { x: _w.x, y: l.y, z: _w.z, yaw: h, pitch: l.pitch, roll: l.roll, steer: 0, spin: 0 };
    t.model.place(t.pose);
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const half = TRACTOR.len / 2 - 0.9;
    solids.set(t.owner, [{ ax: _w.x - fx * half, az: _w.z - fz * half, bx: _w.x + fx * half, bz: _w.z + fz * half, r: 1.0, topA: l.y + TRACTOR.tall - 0.2, topB: l.y + TRACTOR.tall - 0.2, bottom: l.y - 0.5 }]);
  }

  // The ride tractor and the wagon, where the ride has them, in the world.
  function placeRide(e) {
    const rt = e.tractors.find((t) => t.ride);
    const T = e.ride.tractor;
    toWorld(e.site, T.x, T.z, _w);
    rt.pose = { x: _w.x, y: e.site.top + T.y, z: _w.z, yaw: e.site.yaw + T.yaw, pitch: T.pitch, roll: T.roll, steer: T.steer, spin: T.spin };
    rt.model.place(rt.pose);
    const W = e.ride.wagon;
    toWorld(e.site, W.x, W.z, _w);
    e.wagon.place({ x: _w.x, y: e.site.top + W.y, z: _w.z, yaw: e.site.yaw + W.yaw, pitch: W.pitch, roll: W.roll, spin: W.spin });
  }

  // ── The animals ───────────────────────────────────────────────────────────
  // Hens and a rooster in the yard, goats in their pen and cows in their
  // pasture, each a body (animals.js) and a brain (wander.js).
  function animalsOf(e) {
    const s = e.site;
    e.animals = [];
    e.lures = []; // feed thrown, and for how long the hens will come for it
    e.fedAt = -1e9;
    const A = P.animalsOf(s);
    const make = (kind, a, rect, blocks, named) => {
      const brain = new Brain(kind, { rect, blocks, x: a.x, z: a.z, seed: a.seed });
      const body = bodyFor(kind, a);
      if (kind === 'cow' || kind === 'goat') body.mesh.material = materials.hide;
      toWorld(s, a.x, a.z, _w);
      body.place(_w.x, _w.z, s.yaw + brain.yaw, (x, z) => surface(s, x, z));
      scene.add(body.mesh);
      e.animals.push({ kind: kind === 'rooster' ? 'hen' : kind, brain, body, coat: a.coat, kid: !!a.kid, name: named ? nameOf(kind, s.seed, named - 1) : '', calledAt: -1e9 });
    };
    for (const a of A.chickens) make(a.kind, a, P.CHICKEN_RANGE, P.CHICKEN_BLOCKS, 0);
    A.goats.forEach((a, i) => make('goat', a, P.PENS.goat.rect, P.PENS.goat.blocks, i + 1));
    A.cows.forEach((a, i) => make('cow', a, P.PENS.cow.rect, P.PENS.cow.blocks, i + 1));
  }
  // The animals a frame: where each goes, and what each says.
  function updateAnimals(e, dt, p, nearby) {
    const s = e.site;
    const day = SKY.uNight.value < 0.5;
    const me = nearby && p.y > -8 && p.y < 8 ? { x: p.x, z: p.z, speed: Math.hypot(player.vel.x, player.vel.z) } : null;
    for (const l of e.lures) l.left -= dt;
    while (e.lures.length && e.lures[0].left <= 0) e.lures.shift();
    for (const a of e.animals) {
      const b = a.brain;
      b.update(dt, me, e.lures, day);
      toWorld(s, b.x, b.z, _w);
      const wx = _w.x;
      const wz = _w.z;
      a.body.pose(dt, { x: wx, z: wz, yaw: s.yaw + b.yaw, speed: b.speed, turn: b.turn, graze: b.graze, alert: b.alert, look: b.look, peck: b.peck, flap: b.flap, ground: (x, z) => surface(s, x, z) });
      if (b.voice && nearby && clock - a.calledAt > 3) {
        a.calledAt = clock;
        const y = surface(s, wx, wz) + (a.kind === 'cow' ? 1.3 : a.kind === 'goat' ? 0.6 : 0.4);
        sound.call(b.voice, wx, y, wz, b.voice === 'cluck' ? { alarm: b.mode === 'flee' } : b.voice === 'bleat' ? { pitch: a.kid ? 1.5 : 0.95 + (a.body.coat === 'black' ? 0.1 : 0), short: a.kid } : {});
      }
    }
  }
  // The animal you're beside, if you are: the nearest within reach (the
  // chickens are asked for together: there's always another).
  function animalAt(e, p) {
    let best = null;
    for (const a of e.animals) {
      const K = BRAIN[a.brain.kind];
      const d = Math.max(0, Math.hypot(p.x - a.brain.x, p.z - a.brain.z) - K.radius);
      const reach = a.kind === 'hen' ? 3 : 1.3;
      if (d < reach && (!best || d < best.d)) best = { a, d };
    }
    return best;
  }
  const FEEDS = ['apple', 'peach', 'strawberry', 'pumpkin']; // what a goat or a cow is given, if you have it
  function animalDeed(e, hit, p) {
    const { a, d } = hit;
    const b = a.brain;
    if (a.kind === 'hen') {
      if (clock - e.fedAt < 6) return null;
      return {
        d,
        word: 'scatter feed for the hens',
        icon: pictures.CHICKEN,
        cue: 'scatter feed for the hens',
        run: () => {
          e.fedAt = clock;
          // a handful, thrown a little way ahead of you
          const face = player.yaw - e.site.yaw;
          const ahead = { x: p.x + Math.sin(face) * 1.6, z: p.z + Math.cos(face) * 1.6 };
          e.lures.push({ x: ahead.x, z: ahead.z, left: 9 });
          sound.sfx('farm-basket', { gain: 0.4 });
          later(0.5, () => sound.call('cluck', player.pos.x, player.pos.y + 0.5, player.pos.z, {}));
          hud.flash('chick, chick, chick…', 2200);
        },
      };
    }
    const food = FEEDS.find((k) => basket.has(k) > 0);
    const pic = a.kind === 'cow' ? pictures.COW : pictures.GOAT;
    if (food) {
      return {
        d,
        word: `feed ${a.name}`,
        icon: pic,
        cue: `feed ${a.name} ${THINGS[food].one}`,
        run: () => {
          basket.take(food);
          b.feed(p.x, p.z);
          sound.sfx('farm-crunch');
          save.touch();
          hud.flash(`${a.name} takes ${THINGS[food].one} from your hand and crunches it`, 2600);
          later(1.2, () => sound.call(a.kind === 'cow' ? 'moo' : 'bleat', player.pos.x, player.pos.y + 1, player.pos.z, { short: true }));
        },
      };
    }
    return {
      d,
      word: `pet ${a.name}`,
      icon: pic,
      cue: `pet ${a.name}${food ? '' : ' (an apple or a pumpkin would go down well)'}`,
      run: () => {
        b.touch(p.x, p.z);
        hud.flash(a.kind === 'cow' ? `${a.name} blows warm on your hand and leans in` : `${a.name} nibbles your sleeve and nudges you`, 2400);
      },
    };
  }

  // ── The people ────────────────────────────────────────────────────────────
  function addFolk(e, folk, x, z, y, yaw) {
    toWorld(e.site, x, z, _w);
    folk.body.mesh.position.set(_w.x, y ?? surface(e.site, _w.x, _w.z), _w.z);
    folk.body.mesh.rotation.y = e.site.yaw + yaw;
    scene.add(folk.body.mesh);
    e.people.push(folk);
    return folk;
  }
  function peopleOf(e) {
    const s = e.site;
    const rnd = e.rng;
    const seed = () => Math.floor(rnd() * 1e9);
    // the clerk, behind the counter
    e.clerk = addFolk(e, makeFolk('clerk', seed()), P.CLERK.x, P.CLERK.z, s.top + 0.12, P.CLERK.h);
    e.clerk.at = { x: P.CLERK.x, z: P.CLERK.z, y: s.top + 0.12 };
    // the farmer at the wheel, and a few of the family and friends on the wagon
    e.farmer = addFolk(e, makeFolk('farmer', seed()), 0, 0, s.top, 0);
    sitDown(e.farmer.body, 'tractor');
    e.passengers = [];
    for (const k of [1, 3, 4].slice(0, 2 + (s.seed % 2))) {
      const f = addFolk(e, makeFolk(rnd() < 0.4 ? 'kid' : 'visitor', seed()), 0, 0, s.top, 0);
      sitDown(f.body, 'bale');
      f.seat = k;
      e.passengers.push(f);
    }
    // visitors in the yard, and at a festival on the lawn too
    const yard = () => ({ x: -26 + rnd() * 52, z: 6 + rnd() * 9 });
    const lawn = () => {
      const a = rnd() * Math.PI * 2;
      const r = 3 + rnd() * (P.LAWN.r - 6);
      return { x: P.LAWN.x + Math.cos(a) * r, z: P.LAWN.z + Math.sin(a) * r };
    };
    const strollers = s.festival && isOpen() ? 11 : 3;
    for (let i = 0; i < strollers; i++) {
      const onLawn = s.festival && (i % 3 !== 0 || strollers > 3);
      const spots = onLawn ? lawn : yard;
      const f = makeFolk(i % 4 === 3 ? 'kid' : 'visitor', seed());
      const at = spots();
      addFolk(e, f, at.x, at.z, null, rnd() * 6);
      e.walkers.push(new Walker(f, at, rnd, spots));
    }
    // the stallholders and the band
    if (s.festival) {
      for (const st of built(e).spots.stalls) {
        const f = makeFolk('vendor', seed());
        f.kind = st.kind;
        addFolk(e, f, st.vendor.x, st.vendor.z, s.top + st.vendor.y, st.h);
        e.vendors.push({ folk: f, stall: st });
      }
      const instruments = ['banjo', 'fiddle', 'bass'];
      built(e).spots.band.forEach((b, i) => {
        const f = makeFolk('musician', seed());
        addFolk(e, f, b.x, b.z, s.top + b.y, b.h);
        e.band.push({ folk: f, instrument: instruments[i] });
      });
    }
    setOpen(e, true);
  }
  const built = (e) => e.built.fest;
  // The festival's people are there while it's on.
  function setOpen(e, force = false) {
    const open = !e.site.festival || isOpen();
    if (!force && e.open === open) return;
    e.open = open;
    for (const v of e.vendors) v.folk.body.mesh.visible = open;
    for (const b of e.band) b.folk.body.mesh.visible = open;
    e.walkers.forEach((w, i) => (w.folk.body.mesh.visible = open || i < 3));
  }

  // The camera doesn't look through a wall.
  player.cameraBlockers.push((origin, dir, max) => {
    let best = Infinity;
    for (const e of shown.values()) {
      if (Math.hypot(origin.x - e.site.x, origin.z - e.site.z) > max + 160) continue;
      for (const b of e.built.blockers) {
        const t = rayBox(origin, dir, b);
        if (t < best) best = t;
      }
    }
    return best;
  });

  // ── The tractor, driven ───────────────────────────────────────────────────
  let driving = null; // { entry, t (the tractor), hold }
  const heard = { car: null, fire: null, fest: null };
  sound.addLayer(carSounds(heard));
  sound.addLayer(bonfireSounds(heard));
  sound.addLayer(festivalSounds(heard));
  const _g = { y: 0, kind: 'ground', water: 0 };
  let near = []; // the farms' yards near the tractor
  let here = { roads: [], gates: [] };
  let drivenSolid = null;
  const tractorGround = {
    at(x, z, out) {
      out.water = 0;
      const r = roads.under(x, z, here);
      if (r) {
        out.y = r.top;
        out.kind = r.surface;
        return out;
      }
      for (const e of near) {
        const top = yardTop(e.site, x, z, ground);
        if (top !== null) {
          out.y = top;
          out.kind = 'gravel';
          return out;
        }
      }
      out.y = chunks.heightAt(x, z);
      out.kind = 'ground';
      if (chunks.waterAt(x, z, _water) && _water.depth > 0) out.water = _water.depth;
      // anything built low enough to drive up onto
      solids.forEachNear(x, z, 0.5, (s) => {
        if (s === drivenSolid) return;
        segDist(x, z, s.ax, s.az, s.bx, s.bz, _seg);
        if (_seg.d > s.r) return;
        const top = s.topA + (s.topB - s.topA) * _seg.t;
        if (top > out.y && top <= tractor.y + DRIVE_UP) {
          out.y = top;
          out.kind = 'gravel';
          out.water = 0;
        }
      });
      return out;
    },
    // trunks and boulders, and anything built that stands higher than it can drive over
    hit(x, y, z, r, out) {
      let best = 0;
      chunks.forEachCollider(x, z, (cx, cz, cr) => {
        const dx = x - cx;
        const dz = z - cz;
        const d = Math.hypot(dx, dz);
        const depth = cr + r - d;
        if (depth <= best || d < 1e-5) return;
        best = depth;
        out.nx = dx / d;
        out.nz = dz / d;
        out.depth = depth;
        out.what = cr >= 0.5 ? 'a boulder' : 'a tree';
      });
      solids.forEachNear(x, z, 1.5 + r, (s) => {
        if (s === drivenSolid) return;
        segDist(x, z, s.ax, s.az, s.bx, s.bz, _seg);
        const depth = s.r + r - _seg.d;
        if (depth <= best) return;
        const top = s.topA + (s.topB - s.topA) * _seg.t;
        if (top <= y + DRIVE_UP || y + 1.4 < s.bottom) return;
        best = depth;
        out.nx = _seg.nx;
        out.nz = _seg.nz;
        out.depth = depth;
        out.what = 'something in the way';
      });
      return best > 0;
    },
  };
  const tractor = new Car(TRACTOR, tractorGround);
  let bumped = 0;
  tractor.on('bump', (v) => {
    if (performance.now() - bumped < 400) return;
    bumped = performance.now();
    sound.sfx('car-bump', { gain: Math.min(1, v / 8) });
  });
  tractor.on('deep', () => hud.flash('too deep to drive through', 1600));
  tractor.on('steep', () => hud.flash('too steep, even for a tractor', 1600));

  const c = { throttle: 0, brake: 0, steer: 0 };
  const mover = {
    slack: MOVED,
    place(out, dt) {
      const x = tractor.x;
      const z = tractor.z;
      here = roads.around(x, z, AROUND);
      near = [...shown.values()].filter((e) => Math.hypot(e.site.x - x, e.site.z - z) < 160);
      if (input.blocked) Object.assign(c, { throttle: 0, brake: tractor.speed > 0.5 ? 1 : 0, steer: 0 });
      else {
        const ax = input.moveAxes();
        c.throttle = Math.max(0, ax.y);
        c.brake = Math.max(0, -ax.y);
        c.steer = ax.x;
        if (input.jumped()) sound.sfx('horn');
      }
      tractor.step(dt, c);
      driving.t.model.place(tractor);
      driving.t.model.seat(_s);
      out.x = _s.x;
      out.y = _s.y - SEAT_HIPS;
      out.z = _s.z;
      out.yaw = tractor.yaw;
      out.heading = tractor.yaw;
      out.grounded = !tractor.flying;
      out.behind = BEHIND;
      out.back = Math.min(BACK[2], BACK[0] + tractor.speed * BACK[1]);
      out.wade = 0;
      out.flowX = 0;
      out.flowZ = 0;
    },
  };
  builder.idleWhile(() => !!driving || !!riding);

  function getOnTractor(e, t) {
    if (driving || riding) return false;
    if (!player.rides.free) {
      hud.flash(player.rides.why());
      return false;
    }
    const hold = player.rides.take({ by: 'farms', what: 'the tractor', aboard: mover, lost: () => getOffTractor(true, false) });
    if (!hold) return false;
    driving = { entry: e, t, hold };
    solids.clear(t.owner);
    drivenSolid = null;
    tractor.use(TRACTOR);
    tractor.place(t.pose.x, t.pose.z, t.pose.yaw);
    tractor.place(t.pose.x, t.pose.z, t.pose.yaw);
    here = roads.around(tractor.x, tractor.z, AROUND);
    near = [e];
    t.model.place(tractor);
    t.model.seat(_s);
    player.pos.set(_s.x, _s.y - SEAT_HIPS, _s.z);
    player.vel.set(0, 0, 0);
    player.character.seat(DRIVE);
    sound.sfx('car-door');
    setTimeout(() => driving && sound.sfx('car-start'), 450);
    hud.flash(`on the tractor · W go · S brake, back up · A D steer · space the horn · ${act.key('get off')}, stopped, to get off`, SAY_MS + 1500);
    return true;
  }

  // Off, beside the seat (stopped, unless `force`: you were taken somewhere else).
  function getOffTractor(force = false, place = true) {
    if (!driving) return false;
    if (!force && tractor.speed > GET_OFF) {
      hud.flash('stop first (S)');
      return false;
    }
    const { entry, t, hold } = driving;
    driving = null;
    tractor.v = 0;
    if (hold && hold.held) player.vel.set(0, 0, 0);
    if (hold) hold.release();
    if (player.character.seated === DRIVE) player.character.seat(null);
    // it stays where it was left
    t.parked = { x: 0, z: 0, h: 0 };
    toLocal(entry.site, tractor.x, tractor.z, _l);
    t.parked = { x: _l.x, z: _l.z, h: tractor.yaw - entry.site.yaw };
    parkTractor(entry, t);
    if (place) {
      for (const side of [1, -1, 0, 2]) {
        t.model.door(_d, side);
        let clear = Math.abs(chunks.heightAt(_d.x, _d.z) - tractor.y) < 1.4 && !(chunks.waterAt(_d.x, _d.z, _water) && _water.depth > 0.6);
        if (clear) chunks.forEachCollider(_d.x, _d.z, (cx, cz, r) => Math.hypot(cx - _d.x, cz - _d.z) < r + 0.45 && (clear = false));
        if (clear) {
          solids.forEachNear(_d.x, _d.z, 1, (sd) => {
            segDist(_d.x, _d.z, sd.ax, sd.az, sd.bx, sd.bz, _seg);
            const top = sd.topA + (sd.topB - sd.topA) * _seg.t;
            if (_seg.d < sd.r + 0.35 && top > tractor.y + 0.4 && sd.bottom < tractor.y + 1.5) clear = false;
          });
        }
        if (clear || side === 2) break;
      }
      player.pos.set(_d.x, player.groundAt(_d.x, _d.z), _d.z);
      player.yaw = _d.yaw;
      player.grounded = true;
    }
    sound.sfx('car-door');
    return true;
  }

  // ── The hay ride ──────────────────────────────────────────────────────────
  let riding = null; // { entry, seat, hold, said }
  const rideMover = {
    slack: 5,
    place(out) {
      const e = riding.entry;
      e.wagon.seatAt(riding.seat, _s);
      out.x = _s.x;
      out.y = _s.y - SEAT_HIPS + 0.02;
      out.z = _s.z;
      out.yaw = _s.yaw;
      out.heading = _s.yaw;
      out.grounded = true;
      out.behind = 0;
      out.back = 0;
      out.wade = 0;
      out.flowX = 0;
      out.flowZ = 0;
    },
  };
  function freeSeat(e) {
    const taken = new Set(e.passengers.map((p) => p.seat));
    let best = null;
    const p = player.pos;
    for (let k = 0; k < WAGON_SEATS.length; k++) {
      if (taken.has(k)) continue;
      e.wagon.seatAt(k, _s);
      const d = Math.hypot(_s.x - p.x, _s.z - p.z);
      if (!best || d < best.d) best = { k, d };
    }
    return best ? best.k : 0;
  }
  function boardWagon(e) {
    if (riding || driving) return false;
    if (!player.rides.free) {
      hud.flash(player.rides.why());
      return false;
    }
    if (!e.ride.stopped) {
      hud.flash('wait for the wagon to come round');
      return false;
    }
    const seat = freeSeat(e);
    riding = { entry: e, seat, hold: null, said: new Set(), t: 0 };
    riding.hold = player.rides.take({ by: 'farms', what: 'the hay wagon', aboard: rideMover, lost: () => getOffWagon(true) });
    if (!riding.hold) {
      riding = null;
      return false;
    }
    e.wagon.seatAt(seat, _s);
    player.pos.set(_s.x, _s.y - SEAT_HIPS, _s.z);
    player.vel.set(0, 0, 0);
    player.character.seat(SIT);
    e.ride.go();
    kept.rides++;
    save.touch();
    sound.sfx('car-start');
    sayFarmer(e, pick(['All aboard! Hold on to your hat.', 'Everybody sat? Here we go.', 'Hay ride’s leaving — mind the bales.']));
    hud.flash(`on the hay wagon · look about · ${act.key('hop off')} to hop off`, SAY_MS);
    return true;
  }
  function getOffWagon(lost = false) {
    if (!riding) return false;
    const { entry: e, hold, seat } = riding;
    riding = null;
    if (hold && hold.held) player.vel.set(0, 0, 0);
    if (hold) hold.release();
    if (player.character.seated === SIT) player.character.seat(null);
    if (!lost) {
      // beside the wagon, on the side you were sat on
      const [across, along] = WAGON_SEATS[seat];
      const v = new THREE.Vector3(Math.sign(across) * (WAGON.wide / 2 + 1.1), 0, along);
      e.wagon.object.localToWorld(v);
      player.pos.set(v.x, player.groundAt(v.x, v.z), v.z);
      player.yaw = e.site.yaw + e.ride.wagon.yaw + Math.sign(across) * (Math.PI / 2);
      player.grounded = true;
    }
    return true;
  }
  function sayFarmer(e, text) {
    hud.flash(`${e.farmer.name}: “${text}”`, SAY_MS);
    toWorld(e.site, e.ride.tractor.x, e.ride.tractor.z, _w);
    sound.call('hello', _w.x, e.site.top + 2, _w.z, { pitch: 0.85 });
  }

  // ── The stand, the stalls, the picking: the act key (F) ───────────────────
  let clock = 0;
  const handOf = (e) => {
    toLocal(e.site, player.pos.x, player.pos.z, _l);
    return { x: _l.x, z: _l.z, y: player.pos.y - e.site.top };
  };
  const nearestShown = () => {
    let best = null;
    for (const e of shown.values()) {
      const d = Math.hypot(e.site.x - player.pos.x, e.site.z - player.pos.z);
      if (d < 260 && (!best || d < best.d)) best = { e, d };
    }
    return best && best.e;
  };
  const stallAt = (e, p) => {
    if (!e.built.fest) return null;
    let best = null;
    for (const st of e.built.fest.spots.stalls) {
      const d = Math.hypot(st.front.x - p.x, st.front.z - p.z);
      if (d < STALL_REACH && Math.abs(p.y - st.y) < 1.6 && (!best || d < best.d)) best = { st, d };
    }
    return best;
  };

  function pickOne(e, item) {
    if (!e.picker.pick(item)) return false;
    const spec = PICKING[item.kind];
    basket.add(item.kind);
    sound.sfx(spec.sound);
    if (item.kind !== 'pumpkin') setTimeout(() => sound.sfx('farm-basket', { gain: 0.5 }), 160);
    if (basket.picked[item.kind] === 1 || basket.picked[item.kind] % 25 === 0) save.touch();
    return true;
  }
  function weigh(e) {
    const total = basket.fruit;
    const pumpkins = basket.has('pumpkin') + basket.has('painted');
    sound.sfx('farm-scale');
    const lbs = (basket.has('apple') * 0.45 + basket.has('peach') * 0.55 + basket.has('strawberry') * 0.05 + pumpkins * 9).toFixed(1);
    later(0.7, () => sound.sfx('farm-bell'));
    hud.flash(`${e.clerk.name}: “Let’s see… ${basket.describe()} — ${lbs} pounds. There’s no money in the forest, so call it a gift. Have a cider donut.”`, SAY_MS + 2500);
    basket.add('donut');
    kept.weighed++;
    e.weighedAt = clock;
    save.touch();
  }
  function stallDeed(e, st) {
    const text = SAYS.vendor[st.kind];
    const vendor = e.vendors.find((v) => v.stall === st);
    const say = (line) => vendor && hud.flash(`${vendor.folk.name}: “${line}”`, SAY_MS);
    if (st.kind === 'cider') return { word: 'have hot cider and a donut', icon: pictures.CIDER, run: () => { basket.add('cider'); basket.add('donut'); sound.sfx('farm-bell'); say(pick(text)); } };
    if (st.kind === 'caramel') return { word: 'get a caramel apple', icon: pictures.CARAMEL, run: () => { basket.add('caramel'); sound.sfx('farm-bell'); say(pick(text)); } };
    if (st.kind === 'pies') return { word: 'get a slice of apple pie', icon: pictures.PIE, run: () => { basket.add('pie'); sound.sfx('farm-bell'); say(pick(text)); } };
    if (st.kind === 'crafts') {
      return {
        word: basket.has('pumpkin') ? 'paint your pumpkin' : 'paint a pumpkin',
        icon: pictures.PUMPKIN,
        run: () => {
          if (basket.take('pumpkin')) {
            basket.add('painted');
            sound.sfx('farm-basket');
            say('There you go — a jack-o’-lantern face. Isn’t he handsome?');
          } else say('You’ll want a pumpkin to paint. Pick one from the patch!');
        },
      };
    }
    if (st.kind === 'toss') {
      return {
        word: 'toss a ring',
        icon: pictures.HAND,
        run: () => {
          sound.sfx(Math.random() < 0.4 ? 'farm-clink' : 'farm-basket');
          if (Math.random() < 0.4) {
            basket.add('caramel');
            say('Ring on a bottle! Take a caramel apple.');
          } else say('Oh, so close! Try again.');
        },
      };
    }
    return {
      word: 'bob for apples',
      icon: pictures.APPLE,
      run: () => {
        sound.sfx('farm-dunk');
        if (Math.random() < 0.55) {
          basket.add('apple');
          say('Got one! With your teeth, too.');
        } else say('Hands behind your back!');
      },
    };
  }

  // What the act key would do, in order of how near: the nearest wins.
  let now = null;
  function deed() {
    if (driving) return { d: 0, word: 'get off', run: () => getOffTractor(), icon: pictures.TRACTOR, cue: tractor.stopped ? 'get off the tractor' : null };
    if (riding) return { d: 0, word: 'hop off', run: () => getOffWagon(), icon: pictures.WAGON, cue: 'hop off the wagon' };
    if (!player.rides.free) return null;
    const e = nearestShown();
    if (!e) return null;
    const p = handOf(e);
    const out = [];
    // the stand
    const sc = P.SCALE;
    const ds = Math.hypot(p.x - sc.x, p.z - (sc.z + 1.7));
    if (ds < STAND_REACH && p.y < 1.5) {
      const weighable = basket.fruit + basket.has('pumpkin') + basket.has('painted') > 0;
      out.push(
        weighable
          ? { d: ds, word: 'weigh your basket', icon: pictures.BASKET, run: () => weigh(e), cue: `weigh your basket: ${basket.describe()}` }
          : { d: ds, word: 'buy a cider donut', icon: pictures.DONUT, run: () => { basket.add('donut'); sound.sfx('farm-bell'); hud.flash(`${e.clerk.name}: “${pick(SAYS.clerk)}”`, SAY_MS); }, cue: 'ask for a cider donut' },
      );
    }
    // the hay wagon, and the tractors
    for (const t of e.tractors) {
      if (t.ride) continue;
      const m = t.pose;
      const dx = player.pos.x - m.x;
      const dz = player.pos.z - m.z;
      const along = Math.max(0, Math.abs(dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw)) - TRACTOR.len / 2);
      const across = Math.max(0, Math.abs(dx * Math.cos(m.yaw) - dz * Math.sin(m.yaw)) - TRACTOR.wide / 2);
      const d = Math.hypot(along, across);
      if (d < TRACTOR_REACH && Math.abs(player.pos.y - m.y) < 2.2) out.push({ d, word: 'get on the tractor', icon: pictures.TRACTOR, run: () => getOnTractor(e, t), cue: 'drive the tractor' });
    }
    if (e.ride.stopped) {
      const wo = e.wagon.object;
      const loc = wo.worldToLocal(new THREE.Vector3(player.pos.x, player.pos.y, player.pos.z));
      const d = Math.hypot(Math.max(0, Math.abs(loc.x) - WAGON.wide / 2), Math.max(0, Math.abs(loc.z) - WAGON.len / 2));
      if (d < WAGON_REACH && Math.abs(player.pos.y - wo.position.y) < 2) out.push({ d, word: 'ride the hay wagon', icon: pictures.WAGON, run: () => boardWagon(e), cue: 'take the hay ride' });
    }
    // the stalls
    const st = stallAt(e, p);
    if (st && e.open) {
      const dd = stallDeed(e, st.st);
      out.push({ ...dd, d: st.d, cue: dd.word });
    }
    // what's to pick
    const hi = e.picker.nearest(p.x, p.y + HAND_UP, p.z, PICKING.apple.reach, ['apple', 'peach']);
    const lo = e.picker.nearest(p.x, p.y + FOOT_UP, p.z, REACH_LOW, ['strawberry', 'pumpkin']);
    const best = hi && lo ? (hi.d <= lo.d ? hi : lo) : hi || lo;
    if (best) {
      const it = best.item;
      const word = PICKING[it.kind].word;
      out.push({
        d: best.d,
        word,
        icon: { apple: pictures.APPLE, peach: pictures.PEACH, strawberry: pictures.STRAWBERRY, pumpkin: pictures.PUMPKIN }[it.kind],
        run: () => {
          pickOne(e, it);
          pickClock = 0;
        },
        hold: (dt) => {
          pickClock += dt;
          if (pickClock < PICK_EVERY) return;
          pickClock = 0;
          // (the nearest again: the one you took is gone)
          const q = handOf(e);
          const again = (it.kind === 'apple' || it.kind === 'peach' ? e.picker.nearest(q.x, q.y + HAND_UP, q.z, PICKING.apple.reach, ['apple', 'peach']) : e.picker.nearest(q.x, q.y + FOOT_UP, q.z, REACH_LOW, [it.kind]));
          if (again) pickOne(e, again.item);
        },
        cue: `${word}${it.kind === 'apple' || it.kind === 'peach' ? ` (${it.variety})` : ''} · hold to keep picking${basket.has(it.kind) ? ` · ${basket.has(it.kind)} in your basket` : ''}`,
      });
    }
    // the animals
    const an = animalAt(e, p);
    if (an) {
      const ad = animalDeed(e, an, p);
      if (ad) out.push(ad);
    }
    out.sort((a, b) => a.d - b.d);
    return out[0] || null;
  }
  let pickClock = 0;
  act.offer({
    id: 'farms',
    at() {
      now = deed();
      if (!now) return null;
      return { d: now.d, word: now.word, run: now.run, hold: now.hold, icon: now.icon };
    },
  });
  commands.describe({ group: 'FARMS', help: 'F', pad: ['PadY'], label: 'at a farm: pick the fruit by your hand (hold F to keep picking) · weigh your basket at the stand · ride the hay wagon · get on a tractor · at the festival, its stalls' });
  commands.describe({ group: 'FARMS', help: 'W S · A D', pad: ['PadLS'], label: 'on a tractor: go, brake and back up · steer' });
  // Eat, or drink, what you've picked or been given.
  commands.add({
    id: 'farms-eat',
    group: 'FARMS',
    label: 'eat or drink what you picked or were given at a farm',
    icon: pictures.APPLE,
    run: eat,
    now: () => {
      const k = basket.edible();
      return k ? `${THINGS[k].verb} ${THINGS[k].one.replace(/^an? /, '')}` : '';
    },
  });
  function eat() {
    const k = basket.edible();
    if (!k) return hud.flash('nothing to eat', 1400);
    basket.take(k);
    sound.sfx(k === 'cider' ? 'farm-sip' : 'farm-crunch');
    hud.flash({ caramel: 'sticky, sweet, and gone', donut: 'warm, with cinnamon sugar. oh yes', cider: 'hot, sweet and spiced', pie: 'flaky, with just enough cinnamon', apple: 'crisp and sweet. crunch', peach: 'sweet, and juice down your chin', strawberry: 'warm from the sun' }[k], 2200);
    save.touch();
  }
  function cue() {
    let html = '';
    if (driving) html = tractor.stopped ? `<b>${act.key('get off')}</b> get off the tractor` : `Tractor · ${Math.round(tractor.speed * 3.6)} km/h`;
    else if (riding) {
      const e = riding.entry;
      html = `<b>${act.key('hop off')}</b> hop off the wagon · ${Math.round(e.ride.lap * 100)}% round`;
    } else if (now && now.cue) html = `<b>${act.key(now.word)}</b> ${now.cue}`;
    hud.cue(html ? { html } : null, 'farms');
  }

  // ── On the map ────────────────────────────────────────────────────────────
  const places = new Map();
  function asPlace(s) {
    const visited = been.has(s.id);
    let p = places.get(s.id);
    if (p && p.visited === visited) return p;
    const corners = ([x0, z0, x1, z1]) =>
      [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ].map(([u, v]) => {
        const w = toWorld(s, u, v);
        return [w.x, w.z];
      });
    const picks = [s.crops.west === 'apple' ? 'apples' : '', s.crops.east === 'peach' ? 'peaches' : 'apples', s.crops.back === 'strawberry' ? 'strawberries' : '', 'pumpkins'].filter((v, i, a) => v && a.indexOf(v) === i);
    p = {
      id: s.id,
      x: s.door.x,
      z: s.door.z,
      yaw: s.door.yaw,
      name: s.name,
      kind: 'farm',
      note: `pick your own ${picks.join(', ')} · hay rides${s.festival ? ' · fall festival' : ''} · on the road between ${s.fromName} and ${s.toName}`,
      words: `farm orchard apples peaches strawberries pumpkins hay ride tractor festival fall cider ${s.festival ? 'festival' : ''}`,
      glyph: BARN_GLYPH,
      visited,
      shape: P.buildingsOf(s.festival).map(corners),
      ground: [corners(P.YARD)],
    };
    places.set(s.id, p);
    return p;
  }
  map.places.addSource({
    within(x0, z0, x1, z1) {
      return found(x0 - 40, z0 - 40, x1 + 40, z1 + 40)
        .filter((s) => s.door.x >= x0 && s.door.x <= x1 && s.door.z >= z0 && s.door.z <= z1)
        .map(asPlace);
    },
    get(id) {
      if (!String(id).startsWith('farm:')) return null;
      const s = farms.byId(id);
      return s && stands(s) ? asPlace(s) : null;
    },
    list: 'farms and orchards',
    // a town's square at a time outward: its roads east and south
    nearest: (x, z) =>
      new GridNearest(x, z, {
        size: CELL,
        spill: roads.OUT + CELL + FARM_REACH,
        at(i, j) {
          const out = [];
          for (const dir of ['e', 's']) {
            const road = roads.roads.peek(i, j, dir);
            if (road === undefined) return undefined;
            if (!road || !roads.stands(road) || !farmOf(road, gen.seed)) continue;
            const list = farms.peek(road);
            if (list === undefined) return undefined;
            for (const s of list) if (stands(s)) out.push(asPlace(s));
          }
          return out;
        },
      }),
  });

  // ── Every frame ───────────────────────────────────────────────────────────
  const pending = [];
  const later = (s, fn) => pending.push({ at: clock + s, fn });
  let prefetchIn = 0;
  let lookIn = 0;
  let queue = [];
  game.budget.add({ name: 'farms', work: (ms) => farms.pump(ms) });
  game.addSystem({
    name: 'farms',
    phase: 'world',
    update({ dt }) {
      clock += dt;
      for (let i = pending.length - 1; i >= 0; i--) {
        if (pending[i].at <= clock) {
          const { fn } = pending[i];
          pending.splice(i, 1);
          fn();
        }
      }
      const f = game.focus;
      prefetchIn -= dt;
      if (prefetchIn <= 0) {
        prefetchIn = PREFETCH_EVERY;
        farms.prefetch(f.x, f.z, REACH);
      }
      // the ones near you stood up, one at a time; those far off taken down
      lookIn -= dt;
      if (lookIn <= 0) {
        lookIn = LOOK_EVERY;
        const want = found(f.x - SHOW - 200, f.z - SHOW - 200, f.x + SHOW + 200, f.z + SHOW + 200).filter((s) => centreDist(s, f) < SHOW);
        queue = want.filter((s) => !shown.has(s.id)).sort((a, b) => centreDist(a, f) - centreDist(b, f));
        for (const e of [...shown.values()]) if (centreDist(e.site, f) > HIDE) hideFarm(e);
      }
      if (queue.length) showFarm(queue.shift());

      // after dark: the lamps and the signs; and the festival's hours
      const night = SKY.uNight.value;
      const on = Math.max(0, Math.min(1, (night - NIGHT_ON * 0.5) * 2));
      signLit.value = SIGN_LIT[0] + (SIGN_LIT[1] - SIGN_LIT[0]) * on;
      for (const m of signMats) m.emissiveIntensity = signLit.value;
      let fire = null;
      let fest = null;
      let nearestFarm = null;
      let nearestD = Infinity;
      for (const e of shown.values()) {
        const open = e.open !== false;
        for (let i = 0; i < e.sources.length; i++) e.sources[i].power = e.built.lights[i].base * on * (open ? 1 : 0.35);
        setOpen(e);
        e.picker.update(dt);
        e.clock += dt;
        updateFarm(e, dt);
        const d = Math.hypot(e.site.door.x - player.pos.x, e.site.door.z - player.pos.z);
        if (d < nearestD) [nearestFarm, nearestD] = [e, d];
        if (e.built.fest) {
          const sp = e.built.fest.spots;
          if (e.fire) {
            e.fire.visible = open;
            e.fire.scale.y = 1.8 + Math.sin(clock * 9 + e.site.seed) * 0.15 + Math.sin(clock * 15) * 0.1;
          }
          const bw = toWorld(e.site, sp.bonfire.x, sp.bonfire.z);
          if (open && Math.hypot(bw.x - player.pos.x, bw.z - player.pos.z) < 90) fire = { x: bw.x, y: e.site.top + sp.bonfire.y, z: bw.z };
          const sw = toWorld(e.site, sp.stage.x, sp.stage.z);
          const lw = toWorld(e.site, sp.lawn.x, sp.lawn.z);
          if (!fest || Math.hypot(sw.x - player.pos.x, sw.z - player.pos.z) < Math.hypot(fest.x - player.pos.x, fest.z - player.pos.z)) {
            fest = { x: sw.x, y: e.site.top + sp.stage.y, z: sw.z, lawn: { x: lw.x, y: e.site.top, z: lw.z }, crowd: open ? 0.6 + 0.4 * (e.walkers.length / 12) : 0, playing: open };
          }
        }
      }
      heard.fire = fire;
      heard.fest = fest;
      if (nearestFarm && nearestD < ARRIVE && !been.has(nearestFarm.site.id)) {
        been.add(nearestFarm.site.id);
        hud.flash(`${nearestFarm.site.name} · ${nearestFarm.site.festival ? 'fall festival on' : 'pick your own'}`, 2800);
        save.touch();
      }

      // the tractor you drive: its engine, the farms about it
      heard.car = null;
      if (driving) {
        const t = tractor;
        heard.car = { x: t.x, y: t.y, z: t.z, revs: t.revs, load: t.load, v: t.speed, under: t.kindUnder, idle: TRACTOR.sound.idle, red: TRACTOR.sound.red, cyl: TRACTOR.sound.cyl };
      } else {
        // ...or the ride's, if one's about
        for (const e of shown.values()) {
          if (e.ride.phase === 'rest') continue;
          const T = e.ride.tractor;
          toWorld(e.site, T.x, T.z, _w);
          if (Math.hypot(_w.x - player.pos.x, _w.z - player.pos.z) < 220) {
            heard.car = { x: _w.x, y: e.site.top + T.y, z: _w.z, revs: Math.min(1, 0.1 + e.ride.v / 5), load: e.ride.v > 0.1 ? 0.5 : 0, v: e.ride.v, under: 'ground', idle: TRACTOR.sound.idle, red: TRACTOR.sound.red, cyl: TRACTOR.sound.cyl };
            break;
          }
        }
      }
      now = deed(); // (the pack and the key ask for it too, but not every frame)
      cue();
      if (riding) {
        riding.t += dt;
        const e = riding.entry;
        // what the farmer says along the way
        const marks = [0.04, 0.2, 0.42, 0.62, 0.8, 0.94];
        const lines = [SAYS.farmer[1], SAYS.farmer[4], SAYS.farmer[2], SAYS.farmer[3], SAYS.farmer[5], 'And that’s the lap. Everybody off for cider!'];
        marks.forEach((m, i) => {
          if (e.ride.lap > m && !riding.said.has(i)) {
            riding.said.add(i);
            sayFarmer(e, lines[i]);
          }
        });
        if (e.ride.stopped && riding.t > 6) {
          hud.flash('the wagon’s home', 1800);
          getOffWagon();
        }
      }
    },
  });
  // how far a farm's middle is from where you are (it's a big place)
  const centreOf = (s) => toWorld(s, s.festival ? 20 : 0, -50, {});
  const centreDist = (s, f) => {
    const c = centreOf(s);
    return Math.hypot(c.x - f.x, c.z - f.z);
  };

  // Everything alive at a farm that is stood up, a frame's worth.
  function updateFarm(e, dt) {
    const s = e.site;
    const p = handOf(e);
    const nearby = Math.hypot(s.x - player.pos.x, s.z - player.pos.z) < 260;
    updateAnimals(e, dt, p, nearby);
    // the hay ride: the tractor and the wagon, and who's on it
    e.ride.update(dt);
    placeRide(e);
    e.wagon.seatAt(0, _s);
    const rt = e.tractors.find((t) => t.ride);
    for (const pg of e.passengers) {
      e.wagon.seatAt(pg.seat, _s);
      pg.body.mesh.position.set(_s.x, _s.y + 0.04 - e.farmer.body.hips.userData.rest.y * pg.body.mesh.scale.y + 0.38, _s.z);
      pg.body.mesh.rotation.y = _s.yaw;
    }
    rt.model.seat(_s);
    e.farmer.body.mesh.position.set(_s.x, _s.y - e.farmer.body.hips.userData.rest.y * e.farmer.body.mesh.scale.y + 0.4, _s.z);
    e.farmer.body.mesh.rotation.y = rt.pose.yaw;
    // the clerk, turned to whoever's at the stand
    const cl = e.clerk;
    const dc = Math.hypot(p.x - P.CLERK.x, p.z - P.CLERK.z);
    cl.body.pose(dt, 0, dc < 9 ? Math.max(-1.2, Math.min(1.2, Math.atan2(p.x - P.CLERK.x, p.z - P.CLERK.z))) : null);
    if (dc < 4.5 && clock - e.greetedAt > 90 && nearby) {
      e.greetedAt = clock;
      cl.body.waving = 1.8;
      hud.flash(`${cl.name}: “${pick(SAYS.clerk)}”`, SAY_MS);
      toWorld(s, cl.at.x, cl.at.z, _w);
      sound.call('hello', _w.x, s.top + 1.8, _w.z, { pitch: cl.her ? 1.25 : 0.85 });
    }
    // those strolling about
    for (const w of e.walkers) {
      if (!w.folk.body.mesh.visible) continue;
      const said = w.update(dt, p.y > -2 && p.y < 4 ? { x: p.x, z: p.z } : null);
      toWorld(s, w.x, w.z, _w);
      w.folk.body.mesh.position.set(_w.x, surface(s, _w.x, _w.z), _w.z);
      w.folk.body.mesh.rotation.y = s.yaw + w.yaw;
      if (said && nearby) {
        const kid = w.folk.role === 'kid';
        hud.flash(`${w.folk.name}: “${pick(kid ? SAYS.kid : SAYS.visitor)}”`, SAY_MS);
        sound.call('hello', _w.x, s.top + 1.5, _w.z, { pitch: kid ? 1.7 : w.folk.her ? 1.25 : 0.85 });
      }
    }
    // the stallholders look at you, and the band plays
    for (const v of e.vendors) {
      const st = v.stall;
      const dd = Math.hypot(p.x - st.front.x, p.z - st.front.z);
      v.folk.body.pose(dt, 0, dd < 8 ? Math.max(-1.2, Math.min(1.2, Math.atan2(p.x - st.vendor.x, p.z - st.vendor.z) - st.h)) : null);
      if (dd < 3.2 && clock - (v.said || -1e9) > 60 && e.open) {
        v.said = clock;
        v.folk.body.waving = 1.8;
        hud.flash(`${v.folk.name}: “${pick(SAYS.vendor[st.kind])}”`, SAY_MS);
        toWorld(s, st.vendor.x, st.vendor.z, _w);
        sound.call('hello', _w.x, s.top + st.vendor.y + 1.6, _w.z, { pitch: v.folk.her ? 1.25 : 0.85 });
      }
    }
    for (const b of e.band) {
      if (!b.folk.body.mesh.visible) continue;
      b.folk.body.pose(dt, 0, null);
      playing(b.folk.body, b.instrument, e.clock);
    }
    // the corn maze: out the other side
    if (e.built.fest) {
      const m = e.built.fest.spots.maze;
      if (m && p.x > P.MAZE.x0 && p.x < P.MAZE.x0 + P.MAZE.cell * P.MAZE.n && p.z < P.MAZE.z0 + 1.5 && p.z > P.MAZE.z0 - 4 && !e.mazeDone) {
        e.mazeDone = true;
        kept.mazes++;
        basket.add('caramel');
        sound.sfx('farm-cheer');
        hud.flash('you made it out of the corn maze! someone hands you a caramel apple', 3600);
        save.touch();
      }
      if (p.z > P.MAZE.z0 + P.MAZE.cell * P.MAZE.n + 3) e.mazeDone = false;
    }
  }

  // ── From the console ──────────────────────────────────────────────────────
  // The nearest farm within r of (x, z) (with a festival, if you ask for one):
  // the roads that could come there, nearest first, each surveyed outright and
  // its farm looked for outright (a frame apart), until one has one.
  async function nearby(opts = {}, x = player.pos.x, z = player.pos.z, r = REACH) {
    const list = roads.roads
      ._candidates(x - r, z - r, x + r, z + r)
      .map(([ci, cj, dir]) => ({ ci, cj, dir, d: Math.hypot((ci + 0.5 + (dir === 'e' ? 0.75 : 0)) * CELL - x, (cj + 0.5 + (dir === 's' ? 0.75 : 0)) * CELL - z) }))
      .filter((c) => c.d < r + CELL)
      .sort((a, b) => a.d - b.d);
    for (const c2 of list) {
      const road = roads.roads.link(c2.ci, c2.cj, c2.dir);
      if (road && roads.stands(road) && farmOf(road, gen.seed)) {
        const got = farms.forRoad(road).filter(stands).filter((s) => !opts.festival || s.festival);
        if (got.length) return got.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      }
      await new Promise((ok) => setTimeout(ok, 0));
    }
    return null;
  }
  async function siteFor(id, opts) {
    if (id) {
      const s = farms.byId(id);
      return s && stands(s) ? s : null;
    }
    return nearby(opts);
  }
  const summary = (s) => ({ id: s.id, name: s.name, festival: s.festival, crops: s.crops, x: s.door.x, z: s.door.z });
  game.provide('farms', {
    farms,
    shown,
    found,
    stands,
    basket,
    yardTop,
    get driving() {
      return driving;
    },
    get riding() {
      return riding;
    },
    get state() {
      const e = nearestShown();
      const p = e ? handOf(e) : null;
      return {
        at: e ? e.site.id : null,
        u: p ? +p.x.toFixed(1) : null,
        v: p ? +p.z.toFixed(1) : null,
        driving: !!driving,
        riding: riding ? { seat: riding.seat, lap: +riding.entry.ride.lap.toFixed(2) } : null,
        ride: e ? { phase: e.ride.phase, speed: +e.ride.v.toFixed(2), lap: +e.ride.lap.toFixed(2) } : null,
        open: e ? e.open !== false : null,
        basket: basket.collect().counts,
        people: e ? e.people.length : 0,
      };
    },
    // the farms found within r of you, nearest first
    list(r = REACH) {
      const p = player.pos;
      return found(p.x - r, p.z - r, p.x + r, p.z + r)
        .map((s) => ({ ...summary(s), dist: Math.round(Math.hypot(s.x - p.x, s.z - p.z)), far: formatDistance(Math.hypot(s.x - p.x, s.z - p.z)), been: been.has(s.id) }))
        .sort((a, b) => a.dist - b.dist);
    },
    nearby,
    // by the farm stand, facing it
    async go(id, opts) {
      const s = await siteFor(id, opts);
      if (!s) return null;
      if (driving) getOffTractor(true, false);
      if (riding) getOffWagon(true);
      await game.api.teleport(s.door.x, s.door.z, s.door.yaw);
      showFarm(s);
      return summary(s);
    },
    // somewhere on the farm, by its frame (u across, v back from the road): a console way about
    async at(id, u, v, yaw = 0) {
      const s = await siteFor(id);
      if (!s) return null;
      toWorld(s, u, v, _w);
      await game.api.teleport(_w.x, _w.z, s.yaw + yaw);
      showFarm(s);
      return summary(s);
    },
    // at the nearest picking: beside a ripe apple, peach, strawberry or pumpkin, a hand's reach from it
    async toFruit(kind = 'apple') {
      const e = nearestShown();
      if (!e) return null;
      const low = kind === 'strawberry' || kind === 'pumpkin';
      // (tree fruit at about the height of your hand; a fruit that's picked or high is no good to walk to)
      const items = e.built.picks.list.filter((it) => it.kind === kind && !it.picked && (low || (it.y - groundHere(e, it.x, it.z) > 1.1 && it.y - groundHere(e, it.x, it.z) < 1.8)));
      if (!items.length) return null;
      const it = items[Math.floor(items.length / 2)];
      toWorld(e.site, it.x, it.z - (low ? 0.6 : 0.5), _w);
      await game.api.teleport(_w.x, _w.z, e.site.yaw);
      return { kind, x: it.x, z: it.z };
    },
    // the farm's animals: what each is, and where (in the farm's frame)
    animals(e = nearestShown()) {
      return e ? e.animals.map((a) => ({ kind: a.kind, name: a.name, coat: a.coat, kid: a.kid, x: +a.brain.x.toFixed(1), z: +a.brain.z.toFixed(1), mode: a.brain.mode })) : [];
    },
    // beside the first animal of a kind (cow, goat, hen): `gap` m off from it (a hen's shy of anyone nearer than two)
    async toAnimal(kind = 'goat', gap = kind === 'hen' ? 2.4 : 1.2) {
      const e = nearestShown();
      const a = e && e.animals.find((x) => x.kind === kind);
      if (!a) return null;
      toWorld(e.site, a.brain.x, a.brain.z - gap, _w);
      await game.api.teleport(_w.x, _w.z, e.site.yaw);
      return { kind, name: a.name };
    },
    pickOne() {
      const e = nearestShown();
      if (!e) return false;
      const p = handOf(e);
      const hit = e.picker.nearest(p.x, p.y + HAND_UP, p.z, PICKING.apple.reach) || e.picker.nearest(p.x, p.y + FOOT_UP, p.z, REACH_LOW);
      return hit ? pickOne(e, hit.item) : false;
    },
    ride() {
      const e = nearestShown();
      return e ? boardWagon(e) : false;
    },
    get(e = nearestShown()) {
      return e || null;
    },
    leave() {
      return getOffTractor(true) || getOffWagon();
    },
    drive(id = 'red') {
      const e = nearestShown();
      const t = e && e.tractors.find((x) => x.id === id);
      return t ? getOnTractor(e, t) : false;
    },
    eat,
    weigh() {
      const e = nearestShown();
      if (e) weigh(e);
      return !!e;
    },
    stall(kind) {
      const e = nearestShown();
      const v = e && e.vendors.find((x) => x.stall.kind === kind);
      if (!v) return null;
      const d = stallDeed(e, v.stall);
      d.run();
      return d.word;
    },
    tractor,
    deed: () => (now ? { word: now.word, d: +now.d.toFixed(2), cue: now.cue } : null),
  });
}
