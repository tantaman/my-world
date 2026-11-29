// Roadside stops: gas stations and motels out on the country roads between
// the towns, each with a restroom you can use.
//
//   stops.js      where they are, grown from the seed along a road
//   plan.js       what's where on a lot, and in the restroom
//   build.js      what they look like; signs.js what their signs say
//   neighbour.js  the man in the next stall, and what he says
//   sound.js      the restroom, the business, the flush, the dryer
//   pictures.js   what you do there, in your pack
//
// Nothing about the land changes for a stop (stops.js), and nothing about it
// is saved but which you've been to.
//
// This file tells the rest of the game about them:
//   - plants are kept off their lots, grass off them, and building away
//   - the lot, the buildings, the restroom's walls and its fittings are solid
//   - they're on the map, and found in Routes
//   - in the restroom: its door swings, the stalls, the sinks and the dryer
//     are at hand (act: F), the room's sounds, and the man in the next stall
//
// From the console:
//   world.roadstops.list()              the stops found round you, nearest first
//   await world.roadstops.go(id?)       outside the restroom's door of the nearest (or that one)
//   await world.roadstops.enter(id?)    ...or just inside it
//   world.roadstops.sit(k?)             into a stall and sat down (the first free one)
//   world.roadstops.state               where you are, what you're doing, who's next door

import * as THREE from 'three';
import { Stops, clearOf, lotTop, REACH as STOP_REACH, stopsOf } from './stops.js';
import { buildStop } from './build.js';
import { Neighbour } from './neighbour.js';
import { restroomSounds } from './sound.js';
import * as P from './plan.js';
import * as pictures from './pictures.js';
import { createBuildingMaterial } from '../build/surfaces.js';
import { onPlan, planDiscs, toWorld, toLocal } from '../world/frame.js';
import { VEG_STRIDE } from '../world/flora.js';
import { GridNearest } from '../core/nearest.js';
import { rayBox } from '../core/geom.js';
import { formatDistance } from '../core/format.js';
import { mulberry32 } from '../noise.js';
import { Voices } from '../core/speech.ts';
import { SEAT_HIPS } from '../player/character.js';
import { SKY } from '../render/uniforms.js';
import { CELL } from '../roads/roads.js';

const SHOW = 300; // m: a stop this close is stood up...
const HIDE = 380; // ...and taken down past this
const REACH = 3000; // m round you whose roads' stops are looked for, in the background
const PREFETCH_EVERY = 2; // s between asking for the ones round you
const LOOK_EVERY = 0.5; // s between looks round for one to stand up
const ARRIVE = 14; // m from the restroom's door that you've been to a stop
// In the restroom:
const DOOR_NEAR = 1.7; // m from its door that it swings open
const DOOR_OPEN = 1.45; // radians it swings to
const DOOR_SPEED = 2.5; // its share of the way, a second
const STALL_REACH = 0.85; // m from in front of a stall's door that you can go in
const SINK_REACH = 0.75; // m from a sink, or the dryer, to use it
const AJAR = 0.5; // radians a free stall's door stands open
const CAM_IN = 2.2; // m the camera comes in to, inside
const ENTER_IN = 2.6; // m in from its door that enter() sets you down
const QUIET = 0.55; // how shut in you are inside: the forest muffled
const HUSH = 0.75; // how much the forest's own sounds are turned down inside
const LIT = 0.55; // how much of its own colour the inside gives off, lit by its strip light
const OVERHEAD = { power: 4, range: 8, decay: 1.4 }; // the light over you inside
const SIGN_LIT = [0.3, 1.1]; // how brightly the signs give off light: by day, after dark
// Sitting down: knees up, feet on the floor, leaning on your elbows a little.
const SIT = { spread: 0.22, hang: 0.4, fwd: 0.32, lean: 0.22, reins: 0.15 };
const EYE_UP = 0.22; // m your eyes are lifted, sat down, over where the hiker's would be (a seated eye is higher than a standing one, put down)
const SIT_PITCH = 0.32; // how far down you look, sat down (radians)
const LEAN_OVER = 0.14; // m the man next door sits off the middle of his seat, toward your side
const STAND_AFTER = 1.2; // s sat before the walking keys get you up
const STRAIN_EVERY = 0.85; // s between grunts while you strain
const LET_GO = 2; // frames without the key held that you've let go of a strain
const NEIGHBOUR = 0.92; // that somebody's in a stall when you come in
const SAY_MS = [2600, 0.06]; // how long a line stays up: at least, and ms a letter
// What a strain of so long gets you (s): nothing much, something, a lot.
const STRAIN = { little: 0.5, big: 2.2 };
const GONE_ALL = 1; // how much there is to do, in all

const _l = { x: 0, z: 0 };
const _r = { u: 0, v: 0 };
const _w = { x: 0, z: 0 };
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const NAME_OF = { gas: 'gas station', motel: 'motel' };
// The map's badges (7×7): a gas pump, for a gas station; a bed, for a motel.
const PUMP_GLYPH = ['.......', '.###...', '.#.#.#.', '.###.#.', '.###.#.', '.###...', '.......'];
const BED_GLYPH = ['.......', '#......', '#..##..', '#######', '#######', '#.....#', '.......'];

// The features this uses, so it is installed after them (game/features.js):
// the roads it stands beside and everything they keep clear of; the towns,
// the railway, the dealerships, the gate to Hell, and the gates round the
// start (Dry Wells, the interstate), which it keeps clear of too; and act,
// whose key (F) does what's at hand in the restroom.
export const after = ['render', 'ui', 'world', 'player', 'audio', 'build', 'map', 'save', 'act', 'towns', 'railway', 'roads', 'cars', 'hell', 'interstate', 'skirmish'];
export function installRoadstops(game) {
  const { scene, gen, chunks, grass, solids, landforms, player, input, builder, map, hud, commands, save, sound, towns, railway, roads, cars, hell, act } = game;

  // ── Where they are ────────────────────────────────────────────────────────
  const keepOff = clearOf({ landforms, there: roads.there, towns: towns.towns, lines: railway.lines, dealers: cars.dealers, hell: hell && hell.gate ? hell.gate : null, start: player.start });
  const stops = new Stops(gen, { roads: roads.roads, stands: roads.stands, keepOff });

  // Not where something has been built, a fire laid or a stump left (anything
  // not grown from the seed). Asked once each, after the save is in.
  const standing = new Map();
  function stands(s) {
    let yes = standing.get(s.id);
    if (yes !== undefined) return yes;
    yes = true;
    const L = s.plan[0];
    const r = Math.hypot(L[2] - L[0], L[3] - L[1]) / 2 + P.SKIRT;
    for (const o of builder.obstacles.built(s.x, s.z, r)) if (onPlan(s, o.x, o.z, P.SKIRT)) yes = false;
    standing.set(s.id, yes);
    return yes;
  }
  const found = (x0, z0, x1, z1, wait = false) => stops.within(x0, z0, x1, z1, wait).filter(stands);

  // ── The forest round them ─────────────────────────────────────────────────
  const KEEP_BACK = { pine: 2, broad: 2.4, birch: 1.6, bush: 0.8, fern: 0.3, rock: 1.2, log: 2.2 };
  const SCALED = { rock: true, log: true };
  const clearedOf = (s) => {
    const [x0, z0, x1, z1] = s.plan[0];
    return [[x0 - P.SKIRT, z0 - P.SKIRT, x1 + P.SKIRT, z1 + P.SKIRT]];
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
  stops.onSite((s) => {
    if (!stands(s)) return;
    for (const ch of chunks.chunks.values()) {
      const b = chunkBox(ch);
      if (b[0] <= s.box[2] && b[2] >= s.box[0] && b[1] <= s.box[3] && b[3] >= s.box[1]) clearChunk(ch, [s]);
    }
    grass.invalidate(...s.box);
  });
  grass.addClearing((x0, z0, x1, z1) => {
    const list = found(x0, z0, x1, z1);
    if (!list.length) return null;
    return (x, z) => list.some((s) => onPlan(s, x, z, 0.1, clearedOf(s)));
  });
  const discs = new Map();
  builder.obstacles.addSource(
    (x, z, R, out) => {
      for (const s of found(x - R - 40, z - R - 40, x + R + 40, z + R + 40)) {
        if (!discs.has(s.id)) discs.set(s.id, planDiscs({ ...s, plan: clearedOf(s) }, 2.5));
        for (const c of discs.get(s.id)) {
          if (Math.hypot(c.x - x, c.z - z) > R + c.r + 1) continue;
          out.push({ x: c.x, z: c.z, what: s.name, dig: c.r + 0.3, wall: c.r + 0.2, footing: c.r + 0.5, roof: c.r, grown: true });
        }
      }
    },
    { grown: true },
  );

  // ── Materials ─────────────────────────────────────────────────────────────
  // The inside lights itself (its strip lights, whatever the sun is doing).
  const lit = { value: LIT };
  const inside = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, side: THREE.DoubleSide });
  inside.onBeforeCompile = (shader) => {
    shader.uniforms.uLit = lit;
    shader.fragmentShader = `uniform float uLit;\n${shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += vColor.rgb * uLit;')}`;
  };
  inside.customProgramCacheKey = () => 'roadstops-inside';
  const signLit = { value: SIGN_LIT[0] };
  const signMats = new Set();
  const materials = {
    out: createBuildingMaterial(),
    inside,
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    // a sign: its picture, giving off its own light after dark
    sign(map) {
      const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: signLit.value, roughness: 0.5, side: THREE.FrontSide });
      signMats.add(m);
      return m;
    },
  };
  const ground = (x, z) => gen.height(x, z) + (chunks.heightOffset ? chunks.heightOffset(x, z) : 0);

  // ── What's yours: where you've been ───────────────────────────────────────
  const been = new Set();
  const kept = { visits: 0, flushed: 0 }; // times you've used a stall, and flushed
  save.register({
    id: 'roadstops',
    scope: 'yours',
    local: 'marks',
    collect: () => ({ been: [...been].slice(-200), visits: kept.visits, flushed: kept.flushed }),
    validate(raw) {
      const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
      return {
        been: raw && Array.isArray(raw.been) ? raw.been.filter((id) => typeof id === 'string').slice(-200) : [],
        visits: n(raw && raw.visits),
        flushed: n(raw && raw.flushed),
      };
    },
    restore(r) {
      been.clear();
      for (const id of r.been) been.add(id);
      kept.visits = r.visits;
      kept.flushed = r.flushed;
    },
  });

  // ── Standing them up and taking them down ─────────────────────────────────
  const shown = new Map(); // id -> { site, built, sources, door }
  function showStop(s) {
    if (shown.has(s.id)) return;
    const built = buildStop(s, ground, materials);
    scene.add(built.object);
    solids.set(built, [...built.solids, ...floorOf(s)]);
    const sources = built.lights.map((l) => game.lights.add(scene, { ...l, power: 0 }));
    for (const st of built.stalls) st.pivot.rotation.y = AJAR;
    shown.set(s.id, { site: s, built, sources, door: 0 });
  }
  function hideStop(e) {
    if (visit && visit.entry === e) leaveRoom(true);
    scene.remove(e.built.object);
    solids.clear(e.built);
    for (const src of e.sources) game.lights.remove(src);
    e.built.object.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      // (a sign's material is its own, made with it)
      if (signMats.delete(o.material)) o.material.dispose();
    });
    for (const t of e.built.textures) t.dispose();
    for (const m of e.built.owned) m.dispose();
    shown.delete(e.site.id);
  }
  // The restroom's floor, tiled: to walk on (and hear underfoot) a hair over the lot.
  function floorOf(s) {
    const R = P.roomOf(s.kind);
    const out = [];
    const r = 0.5;
    for (let u = r; u <= P.RESTROOM.W - r + 0.01; u += 2 * r) {
      const a = toWorld(s, R.x + u, R.z - r);
      const b = toWorld(s, R.x + u, R.z - P.RESTROOM.D + r);
      out.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: r + 0.02, topA: s.top + 0.02, topB: s.top + 0.02, bottom: s.top - 0.4, surface: 'tile' });
    }
    return out;
  }

  // The camera doesn't look through a wall.
  player.cameraBlockers.push((origin, dir, max) => {
    let best = Infinity;
    for (const e of shown.values()) {
      if (Math.hypot(origin.x - e.site.x, origin.z - e.site.z) > max + 60) continue;
      for (const b of e.built.blockers) {
        const t = rayBox(origin, dir, b);
        if (t < best) best = t;
      }
    }
    return best;
  });

  // ── In the restroom ───────────────────────────────────────────────────────
  // here: the stop whose restroom you're in or at the door of: { entry, u, v,
  // inside }; visit: from coming in to going out, who's in which stall.
  let here = null;
  let visit = null; // { entry, taken (the stall he's in, or -1), guy, hand: 0..1, handOut }
  let sat = null; // { k, hold, went, wiped, flushed, strain: { t, next } | null, held, since, seat: { x, y, z, yaw } }
  const heard = { inside: 0, near: 0 };
  sound.addLayer(restroomSounds(heard));
  const voices = new Voices();
  const overhead = new THREE.PointLight(0xf4f8ff, 0, OVERHEAD.range, OVERHEAD.decay);
  overhead.castShadow = false;
  scene.add(overhead);
  const hushedLevels = { ambience: 1, wildlife: 1 };
  let hushed = false;
  let camBefore = null;
  let mySight = null;

  // Where you are, in the restroom's frame, at a stop that's stood up.
  function whereIn(e) {
    const p = player.pos;
    toLocal(e.site, p.x, p.z, _l);
    P.toRoom(e.site.kind, _l.x, _l.z, _r);
    return { u: _r.u, v: _r.v, inside: P.inRoom(_r.u, _r.v) && Math.abs(p.y - e.site.top) < 2.2 };
  }
  const roomToWorld = (e, u, v) => {
    const r = P.fromRoom(e.site.kind, u, v, {});
    return toWorld(e.site, r.x, r.z);
  };

  function cameIn(e) {
    visit = { entry: e, taken: -1, guy: null, hand: 0, handOut: false, side: 1 };
    const seed = Math.floor(Math.random() * 1e9);
    if (Math.random() < NEIGHBOUR) {
      visit.taken = Math.floor(Math.random() * P.STALLS.n);
      visit.guy = new Neighbour(seed);
      wireUp(visit.guy);
    }
    const b = e.built;
    for (const st of b.stalls) {
      const busy = st.k === visit.taken;
      st.pivot.rotation.y = busy ? 0 : AJAR;
      st.tag.material.color.set(busy ? 0xd8322a : 0x3ec24a);
    }
    b.neighbour.visible = visit.taken >= 0;
    b.hand.visible = false;
    if (visit.taken >= 0) {
      const R = P.roomOf(e.site.kind);
      b.neighbour.position.set(R.x + P.stallU(visit.taken), 0, R.z - P.RESTROOM.D + P.TOILET.out + 0.5);
      b.neighbour.rotation.y = 0;
    }
    sound.sfx('restroom-door');
    camBefore = player.camDist;
    player.camDist = Math.min(player.camDist, CAM_IN);
    for (const bus of Object.keys(hushedLevels)) hushedLevels[bus] = sound.levels[bus] ?? 1;
    hushed = true;
    for (const [bus, level] of Object.entries(hushedLevels)) sound.volume(bus, level * (1 - HUSH));
  }
  function leaveRoom(quietly = false) {
    if (sat) standUp(true);
    voices.stop();
    if (!quietly) sound.sfx('restroom-door');
    if (camBefore !== null && Math.abs(player.camDist - CAM_IN) < 0.01) player.camDist = camBefore;
    camBefore = null;
    if (hushed) for (const [bus, level] of Object.entries(hushedLevels)) sound.volume(bus, level);
    hushed = false;
    visit = null;
    hud.cue(null, 'roadstops');
  }

  // ── The man next door ─────────────────────────────────────────────────────
  // What he says is said aloud (core/speech.ts) and put up on the screen;
  // what he does is heard through the partition, from his side.
  const him = { id: 'roadstops:neighbour', voice: { pitch: 0.82, rate: 1.04 } };
  const you = { id: 'roadstops:you', voice: { pitch: 1.0, rate: 1.0 } };
  const panOf = () => {
    if (!visit || visit.taken < 0 || !sat) return 0;
    // sat facing out of the stall (+v): a stall at a lower u is to your right
    return Math.max(-0.85, Math.min(0.85, (sat.k - visit.taken) * 0.8));
  };
  function wireUp(guy) {
    guy.on('say', ({ text, quiet }) => {
      if (!visit || visit.guy !== guy || !here || !here.inside) return;
      const who = sat ? (Math.abs(sat.k - visit.taken) > 1 ? 'two stalls down' : 'the next stall') : 'a stall';
      hud.flash(`${quiet ? `${who}, muttering` : who}: “${text}”`, Math.max(SAY_MS[0], text.length * SAY_MS[1] * 1000));
      if (sound.enabled && sound.running && voices.available) voices.say(text, him, quiet ? 0.45 : 0.85);
      else sound.sfx('stall-mumble', { length: 0.4 + text.length * 0.055, pan: panOf(), muffle: true, gain: quiet ? 0.5 : 0.9 });
    });
    guy.on('sound', (kind) => {
      if (!visit || visit.guy !== guy || !here || !here.inside) return;
      const o = { pan: panOf(), muffle: true, gain: 0.7 };
      if (kind === 'grunt') sound.sfx('restroom-strain', { ...o, length: 0.9, pitch: 92 });
      else if (kind === 'fart') sound.sfx('restroom-fart', { ...o, size: 0.3 });
      else if (kind === 'big') sound.sfx('restroom-fart', { ...o, size: 0.95, gain: 0.9 });
      else if (kind === 'plop') sound.sfx('toilet-plop', o);
      else if (kind === 'rustle') sound.sfx('toilet-paper', o);
      else if (kind === 'flush') sound.sfx('toilet-flush', { ...o, gain: 0.8 });
    });
    guy.on('hand', (on) => {
      if (visit && visit.guy === guy) visit.handOut = on;
    });
    guy.on('shuffle', () => {
      if (!visit || visit.guy !== guy) return;
      const n = visit.entry.built.neighbour;
      const feet = visit.entry.built.feet;
      feet.rotation.y = (Math.random() - 0.5) * 0.25;
      feet.position.x = (Math.random() - 0.5) * 0.06;
      void n;
    });
    guy.on('gone', () => {
      if (!visit || visit.guy !== guy) return;
      const b = visit.entry.built;
      setTimeout(() => {
        if (!visit || visit.guy !== guy) return;
        b.neighbour.visible = false;
        const st = b.stalls[visit.taken];
        st.pivot.rotation.y = AJAR;
        st.tag.material.color.set(0x3ec24a);
        sound.sfx('stall-door', { pan: panOf() });
        visit.taken = -1;
      }, 3500);
    });
  }
  // Where his hand comes out: under the partition between his stall and
  // yours, reaching into yours.
  function placeHand(dt) {
    const b = visit.entry.built;
    const out = visit.handOut && sat && Math.abs(sat.k - visit.taken) === 1;
    visit.hand += ((out ? 1 : 0) - visit.hand) * Math.min(1, dt * 4);
    b.hand.visible = visit.hand > 0.02;
    if (!b.hand.visible) return;
    const R = P.roomOf(visit.entry.site.kind);
    const side = Math.sign(sat.k - visit.taken); // +1: you're at higher u
    const edge = P.STALL_U0 + P.STALLS.w * Math.max(sat.k, visit.taken);
    // (in his group, which stands where his feet are)
    b.hand.position.set(R.x + edge + side * (visit.hand * 0.28 - 0.1) - b.neighbour.position.x, 0.16, R.z - P.RESTROOM.D + 0.95 - b.neighbour.position.z);
    b.hand.rotation.y = side * (Math.PI / 2);
  }

  // ── Into a stall, and out ─────────────────────────────────────────────────
  const seatMover = {
    slack: 3,
    place(out) {
      const s = sat.seat;
      out.x = s.x;
      out.y = s.y - SEAT_HIPS + EYE_UP;
      out.z = s.z;
      out.yaw = s.yaw;
      out.heading = s.yaw;
      out.grounded = true;
      out.behind = 0;
      out.back = 0;
      out.wade = 0;
      out.flowX = 0;
      out.flowZ = 0;
      // the walking keys get you up, once you're sat
      if (!input.blocked && sat.since > STAND_AFTER) {
        const ax = input.moveAxes();
        if (Math.abs(ax.y) > 0.5 || Math.abs(ax.x) > 0.5) queueMicrotask(() => sat && standUp());
      }
    },
  };
  function freeStall() {
    if (!here || !here.inside || sat || !visit) return null;
    let best = null;
    for (let k = 0; k < P.STALLS.n; k++) {
      if (k === visit.taken) continue;
      const d0 = P.stallDoor(k);
      const d = Math.hypot(here.u - d0.u, here.v - d0.v);
      if (d < STALL_REACH && (!best || d < best.d)) best = { k, d };
    }
    return best;
  }
  function sitDown(k) {
    if (!here || !here.inside || sat || !visit || k === visit.taken) return false;
    if (!player.rides.free) {
      hud.flash(player.rides.why());
      return false;
    }
    const e = here.entry;
    const seat = P.seatOf(k);
    const w = roomToWorld(e, seat.u, seat.v);
    sat = { k, hold: null, went: 0, wiped: false, flushed: false, strain: null, held: -1, since: 0, seat: { x: w.x, y: e.site.top + seat.y, z: w.z, yaw: e.site.yaw } };
    const hold = player.rides.take({ by: 'roadstops', what: 'the stall', aboard: seatMover, lost: () => standUp(true, false) });
    if (!hold) {
      sat = null;
      return false;
    }
    sat.hold = hold;
    player.character.seat(SIT);
    player.vel.set(0, 0, 0);
    // out of your own eyes, looking at the back of the door
    if (!player.sight) {
      mySight = { zoom: 1 };
      player.sight = mySight;
    }
    player.camYaw = e.site.yaw + Math.PI;
    player.camPitch = SIT_PITCH;
    const st = e.built.stalls[k];
    st.pivot.rotation.y = 0;
    st.tag.material.color.set(0xd8322a);
    sound.sfx('stall-door');
    setTimeout(() => sat && sound.sfx('stall-latch'), 350);
    setTimeout(() => sat && sound.sfx('toilet-sit'), 800);
    kept.visits++;
    save.touch();
    if (visit.guy) {
      visit.guy.sitDown(Math.abs(k - visit.taken) > 1);
      // he shifts on his seat toward your side, as people do (and his boots
      // come where you can see them under the partition)
      if (visit.taken >= 0) e.built.neighbour.position.x = P.roomOf(e.site.kind).x + P.stallU(visit.taken) + Math.sign(k - visit.taken) * LEAN_OVER;
    }
    hud.flash(`${act.key('push')} push: hold it, and let go · W get up`, 4200);
    return true;
  }
  // Up and out of the stall: in front of its door, facing out (unless
  // `place` is false: something else put you somewhere).
  function standUp(quietly = false, place = true) {
    if (!sat) return;
    const s = sat;
    sat = null;
    if (s.hold && s.hold.held) s.hold.release();
    if (player.character.seated === SIT) player.character.seat(null);
    if (mySight && player.sight === mySight) player.sight = null;
    mySight = null;
    const e = here && here.entry;
    if (visit && visit.guy) {
      if (s.went > 0 && !s.flushed && !quietly) visit.guy.hear('leave', 1);
      visit.guy.standUp();
    }
    if (!e) return;
    const st = e.built.stalls[s.k];
    st.tag.material.color.set(0x3ec24a);
    if (!quietly) {
      sound.sfx('stall-latch');
      setTimeout(() => sound.sfx('stall-door'), 250);
      if (s.went > 0 && !s.flushed) hud.flash('you leave without flushing. classy.', 2600);
    }
    st.pivot.rotation.y = AJAR;
    if (place) {
      const d = P.stallDoor(s.k);
      const w = roomToWorld(e, d.u, d.v + 0.25);
      player.pos.set(w.x, e.site.top + 0.02, w.z);
      player.vel.set(0, 0, 0);
      player.yaw = e.site.yaw;
      player.camYaw = e.site.yaw + Math.PI;
      player.grounded = true;
    }
  }

  // ── The business ──────────────────────────────────────────────────────────
  // Hold the key to strain; let go, and what comes of it depends on how long.
  function strain() {
    if (!sat || sat.went >= GONE_ALL) return;
    if (!sat.strain) {
      sat.strain = { t: 0, next: 0 };
      sat.held = tick;
    }
  }
  function straining(dt) {
    if (!sat || !sat.strain) return;
    const s = sat.strain;
    s.t += dt;
    sat.held = tick;
    s.next -= dt;
    if (s.next <= 0) {
      s.next = STRAIN_EVERY;
      sound.sfx('restroom-strain', { length: STRAIN_EVERY + 0.15, pitch: 100 + Math.min(60, s.t * 14) });
    }
  }
  function letGo() {
    const s = sat.strain;
    sat.strain = null;
    const t = s.t;
    const guy = visit && visit.guy;
    if (guy) guy.hear('strain', t);
    let size = 0;
    if (t < STRAIN.little) {
      if (Math.random() < 0.6) {
        sound.sfx('restroom-fart', { size: 0.12 + Math.random() * 0.1 });
        if (guy) guy.hear('fart', 0.15);
        sat.went += 0.12;
      } else hud.flash('nothing yet. hold it longer.', 1800);
      return;
    }
    if (t < STRAIN.big) {
      size = 0.3 + ((t - STRAIN.little) / (STRAIN.big - STRAIN.little)) * 0.35;
      if (Math.random() < 0.7) {
        sound.sfx('restroom-fart', { size });
        if (guy) guy.hear('fart', size);
      }
      later(0.35 + Math.random() * 0.3, () => {
        sound.sfx('toilet-plop', { size: 0.4 });
        if (visit && visit.guy) visit.guy.hear('plop');
      });
      sat.went += 0.38;
    } else {
      sound.sfx('restroom-fart', { size: 0.95, wet: Math.random() < 0.5 });
      later(0.9, () => sound.sfx('toilet-splash'));
      later(1.25, () => sound.sfx('toilet-plop', { size: 0.7 }));
      later(1.5, () => sound.sfx('toilet-plop', { size: 0.5 }));
      if (guy) guy.hear('big', 1);
      sat.went += 0.75;
      hud.flash('oh no. oh yes.', 1800);
    }
    if (sat.went >= GONE_ALL) {
      sat.went = GONE_ALL;
      later(2, () => {
        if (!sat) return;
        sound.sfx('restroom-sigh');
        hud.flash(`ahh. relief. · ${act.key('wipe')} wipe`, 2800);
      });
    }
  }
  function wipe() {
    if (!sat) return;
    sound.sfx('toilet-paper');
    later(1.3, () => sat && sound.sfx('toilet-paper'));
    if (visit && visit.guy) visit.guy.hear('wipe');
    sat.wiped = true;
  }
  function flush() {
    if (!sat) return;
    sat.flushed = true;
    sound.sfx('toilet-flush');
    kept.flushed++;
    save.touch();
    if (visit && visit.guy) visit.guy.hear('flush');
    later(1.6, () => sat && standUp());
  }
  // Say back what he's waiting to hear, or hand him what he's asking for.
  function answer() {
    const guy = visit && visit.guy;
    if (!guy || !guy.asks) return;
    const a = guy.asks;
    if (a.word === 'pass the paper') {
      sound.sfx('toilet-paper', { gain: 0.6 });
      hud.flash(a.reply, 2400);
      guy.hear('paper');
      return;
    }
    hud.flash(`you: “${a.reply}”`, 2600);
    if (sound.enabled && sound.running && voices.available) voices.say(a.reply, you, 0.8);
    guy.hear('answer');
  }
  // the sink: the tap runs, and he hears it
  let busyUntil = 0;
  function wash() {
    sound.sfx('restroom-tap', { length: 3.2 });
    busyUntil = clock + 3.2;
    if (visit && visit.guy) visit.guy.hear('wash');
    hud.flash('you wash your hands. well done.', 2200);
  }
  function dry() {
    sound.sfx('hand-dryer', { length: 5.5 });
    busyUntil = clock + 5.5;
    hud.flash('the hand dryer roars. your hands are still wet.', 2600);
  }
  // Things to happen a little later, on the game's clock; and the frames, counted.
  let clock = 0;
  let tick = 0;
  const pending = [];
  const later = (s, fn) => pending.push({ at: clock + s, fn });

  // ── What the act key (F) does here ────────────────────────────────────────
  function deed() {
    if (sat) {
      const guy = visit && visit.guy;
      if (guy && guy.asks) return { word: guy.asks.word, run: answer, icon: guy.asks.word === 'answer' ? pictures.SPEECH : pictures.ROLL, cue: guy.asks.word === 'answer' ? `answer: “${guy.asks.reply}”` : 'pass the paper, under the partition' };
      if (sat.went < GONE_ALL) return { word: 'push', run: strain, hold: straining, icon: pictures.TOILET, cue: sat.strain ? `push… ${sat.strain.t.toFixed(1)} s` : 'push: hold it, and let go' };
      if (!sat.wiped) return { word: 'wipe', run: wipe, icon: pictures.ROLL, cue: 'wipe' };
      if (!sat.flushed) return { word: 'flush', run: flush, icon: pictures.TOILET, cue: 'flush, and out you go' };
      return null;
    }
    if (!here || !here.inside || clock < busyUntil) return null;
    const st = freeStall();
    if (st) return { d: st.d, word: 'use the stall', run: () => sitDown(st.k), icon: pictures.TOILET, cue: 'use the stall' };
    for (let k = 0; k < P.SINKS.length; k++) {
      const s = P.sinkSpot(k);
      const d = Math.hypot(here.u - s.u, here.v - s.v);
      if (d < SINK_REACH) return { d, word: 'wash your hands', run: wash, icon: pictures.TAP, cue: 'wash your hands' };
    }
    const dd = Math.hypot(here.u - P.DRYER.u, here.v + 0.55);
    if (dd < SINK_REACH) return { d: dd, word: 'dry your hands', run: dry, icon: pictures.TAP, cue: 'dry your hands' };
    if (visit && visit.taken >= 0) {
      const d0 = P.stallDoor(visit.taken);
      if (Math.hypot(here.u - d0.u, here.v - d0.v) < STALL_REACH) return { d: 9, word: '', run: () => hud.flash('occupied.', 1400), cue: 'occupied: someone’s in there', none: true };
    }
    return null;
  }
  let now = null;
  act.offer({
    id: 'roadstops',
    at() {
      now = deed();
      if (!now || now.none) return null;
      return { d: now.d ?? 0, word: now.word, run: now.run, hold: now.hold, icon: now.icon };
    },
  });
  commands.describe({ group: 'ROADSIDE STOPS', help: 'F', pad: ['PadY'], label: 'in a restroom: use a stall, wash your hands, dry them · in a stall: push (hold it), wipe, flush · answer the man next door' });
  commands.describe({ group: 'ROADSIDE STOPS', help: 'W', pad: ['PadLS'], label: 'in a stall: get up' });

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
    p = {
      id: s.id,
      x: s.door.x,
      z: s.door.z,
      yaw: s.door.yaw,
      name: s.name,
      kind: NAME_OF[s.kind],
      note: `${s.kind === 'gas' ? `gas $${s.price.toFixed(2)}, a store,` : 'rooms, and'} a restroom, on the road between ${s.fromName} and ${s.toName}`,
      words: 'restroom bathroom toilet loo gas station motel road stop',
      glyph: s.kind === 'gas' ? PUMP_GLYPH : BED_GLYPH,
      visited,
      shape: P.buildingsOf(s.kind).map(corners),
      ground: [corners(s.plan[0])],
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
      if (!String(id).startsWith('stop:')) return null;
      const s = stops.byId(id);
      return s && stands(s) ? asPlace(s) : null;
    },
    list: 'gas stations and motels',
    // a town's square at a time outward: its roads east and south
    nearest: (x, z) =>
      new GridNearest(x, z, {
        size: CELL,
        spill: roads.OUT + CELL + STOP_REACH,
        at(i, j) {
          const out = [];
          for (const dir of ['e', 's']) {
            const road = roads.roads.peek(i, j, dir);
            if (road === undefined) return undefined;
            if (!road || !roads.stands(road) || !stopsOf(road, gen.seed).length) continue;
            const list = stops.peek(road);
            if (list === undefined) return undefined;
            for (const s of list) if (stands(s)) out.push(asPlace(s));
          }
          return out;
        },
      }),
  });

  // ── Every frame ───────────────────────────────────────────────────────────
  let prefetchIn = 0;
  let lookIn = 0;
  let queue = [];
  game.budget.add({ name: 'roadstops', work: (ms) => stops.pump(ms) });
  game.addSystem({
    name: 'roadstops',
    phase: 'world',
    update({ dt }) {
      clock += dt;
      tick++;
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
        stops.prefetch(f.x, f.z, REACH);
      }
      // the ones near you stood up, one a frame; those far off taken down
      lookIn -= dt;
      if (lookIn <= 0) {
        lookIn = LOOK_EVERY;
        const want = found(f.x - SHOW - 60, f.z - SHOW - 60, f.x + SHOW + 60, f.z + SHOW + 60).filter((s) => Math.hypot(s.x - f.x, s.z - f.z) < SHOW);
        queue = want.filter((s) => !shown.has(s.id)).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z));
        for (const e of [...shown.values()]) if (Math.hypot(e.site.x - f.x, e.site.z - f.z) > HIDE) hideStop(e);
      }
      if (queue.length) showStop(queue.shift());

      // after dark: the lamps, the signs
      const night = SKY.uNight.value;
      const on = Math.min(1, night * 1.5);
      signLit.value = SIGN_LIT[0] + (SIGN_LIT[1] - SIGN_LIT[0]) * on;
      for (const m of signMats) m.emissiveIntensity = signLit.value;
      for (const e of shown.values()) for (let i = 0; i < e.sources.length; i++) e.sources[i].power = e.built.lights[i].base * on;

      // the restroom you're at: its door, whether you're in, coming in and going out
      let at = null;
      let best = Infinity;
      for (const e of shown.values()) {
        const d = Math.hypot(e.site.door.x - player.pos.x, e.site.door.z - player.pos.z);
        if (d < best) [at, best] = [e, d];
      }
      const was = here;
      here = at && best < 40 ? { entry: at, ...whereIn(at) } : null;
      if (sat && was && was.inside && (!here || !here.inside)) here = { ...was, entry: was.entry };
      if (sat && here) here.inside = true;
      for (const e of shown.values()) {
        let want = 0;
        if (here && here.entry === e && !sat) {
          const du = here.u - (P.DOOR.u0 + P.DOOR.u1) / 2;
          if (Math.abs(du) < DOOR_NEAR && Math.abs(here.v) < DOOR_NEAR + 0.4) want = 1;
        }
        e.door += Math.sign(want - e.door) * Math.min(Math.abs(want - e.door), DOOR_SPEED * dt);
        e.built.door.rotation.y = e.door * DOOR_OPEN;
      }
      if (here && !been.has(here.entry.site.id) && best < ARRIVE) {
        been.add(here.entry.site.id);
        hud.flash(`${here.entry.site.name} · restroom by the door`, 2600);
        save.touch();
      }
      const isIn = !!(here && here.inside);
      if (isIn && (!visit || visit.entry !== here.entry)) {
        if (visit) leaveRoom(true);
        cameIn(here.entry);
      } else if (!isIn && visit) leaveRoom();

      // the room heard, the forest muffled, the light over you
      heard.inside += ((isIn ? 1 : 0) - heard.inside) * Math.min(1, dt * 4);
      heard.near = !isIn && here ? Math.max(0, 1 - best / 8) * (here.entry.door > 0.3 ? 1 : 0.3) : 0;
      if (heard.inside > 0.01) sound.setEnclosed(Math.max(sound.enclosed || 0, QUIET * heard.inside));
      overhead.intensity = heard.inside * OVERHEAD.power;
      if (here) {
        const c = roomToWorld(here.entry, P.RESTROOM.W / 2, -P.RESTROOM.D / 2);
        overhead.position.set(c.x, here.entry.site.top + P.RESTROOM.H - 0.3, c.z);
      }

      // sat down: straining (let go?), how long you've sat, his hand
      if (sat) {
        sat.since += dt;
        if (sat.strain && tick - sat.held > LET_GO) letGo();
      }
      if (visit) {
        if (visit.guy) visit.guy.update(dt);
        if (visit.taken >= 0 && visit.guy) placeHand(dt);
      }

      // what F would do, on the HUD
      const d = isIn || sat ? deed() : null;
      hud.cue(d ? { html: d.word ? `<b>${act.key(d.word)}</b> ${d.cue}` : d.cue } : null, 'roadstops');
    },
  });

  // ── From the console ──────────────────────────────────────────────────────
  // A stop near (x, z), within r: the roads that could come there, nearest
  // first, each surveyed outright and its stops looked for outright (a frame
  // apart), until one has one. The nearest of that road's.
  async function nearby(x = player.pos.x, z = player.pos.z, r = REACH) {
    const list = roads.roads
      ._candidates(x - r, z - r, x + r, z + r)
      .map(([ci, cj, dir]) => ({ ci, cj, dir, d: Math.hypot((ci + 0.5 + (dir === 'e' ? 0.75 : 0)) * CELL - x, (cj + 0.5 + (dir === 's' ? 0.75 : 0)) * CELL - z) }))
      .filter((c) => c.d < r + CELL)
      .sort((a, b) => a.d - b.d);
    for (const c of list) {
      const road = roads.roads.link(c.ci, c.cj, c.dir);
      if (road && roads.stands(road) && stopsOf(road, gen.seed).length) {
        const here = stops.forRoad(road).filter(stands);
        if (here.length) return here.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      }
      await new Promise((ok) => setTimeout(ok, 0));
    }
    return null;
  }
  async function siteFor(id) {
    if (id) {
      const s = stops.byId(id);
      return s && stands(s) ? s : null;
    }
    return nearby();
  }
  game.provide('roadstops', {
    stops,
    shown,
    found,
    stands,
    lotTop,
    get here() {
      return here;
    },
    get sat() {
      return sat;
    },
    get visit() {
      return visit;
    },
    // where you are and what's going on, in plain numbers
    get state() {
      return {
        at: here ? here.entry.site.id : null,
        inside: !!(here && here.inside),
        u: here ? +here.u.toFixed(2) : null,
        v: here ? +here.v.toFixed(2) : null,
        sat: sat ? { k: sat.k, went: sat.went, wiped: sat.wiped, flushed: sat.flushed, straining: !!sat.strain } : null,
        neighbour: visit && visit.guy ? { stall: visit.taken, bit: visit.guy.bit, here: visit.guy.here, asks: visit.guy.asks, hand: +visit.hand.toFixed(2) } : null,
        door: here ? +here.entry.door.toFixed(2) : null,
      };
    },
    // the stops found within r of you, nearest first
    list(r = REACH) {
      const p = player.pos;
      return found(p.x - r, p.z - r, p.x + r, p.z + r)
        .map((s) => ({ id: s.id, kind: s.kind, name: s.name, road: s.road, x: Math.round(s.x), z: Math.round(s.z), dist: Math.round(Math.hypot(s.x - p.x, s.z - p.z)), far: formatDistance(Math.hypot(s.x - p.x, s.z - p.z)), been: been.has(s.id) }))
        .sort((a, b) => a.dist - b.dist);
    },
    nearby,
    // outside the restroom's door, facing it
    async go(id) {
      const s = await siteFor(id);
      if (!s) return null;
      if (sat) standUp(true);
      await game.api.teleport(s.door.x, s.door.z, s.door.yaw);
      showStop(s);
      return { id: s.id, name: s.name, kind: s.kind, x: s.door.x, z: s.door.z };
    },
    // ...or just inside it, facing in
    async enter(id) {
      const s = await siteFor(id);
      if (!s) return null;
      if (sat) standUp(true);
      const R = P.roomOf(s.kind);
      const w = toWorld(s, R.x + P.DOOR.u1 + 0.6, R.z - ENTER_IN);
      await game.api.teleport(w.x, w.z, s.yaw + Math.PI);
      showStop(s);
      return { id: s.id, name: s.name, kind: s.kind };
    },
    // stand in front of stall k's door, facing it
    toStall(k) {
      if (!here) return false;
      const d = P.stallDoor(k);
      const w = roomToWorld(here.entry, d.u, d.v);
      player.pos.set(w.x, here.entry.site.top + 0.02, w.z);
      player.yaw = here.entry.site.yaw + Math.PI;
      player.camYaw = here.entry.site.yaw;
      return true;
    },
    // into stall k (or the first that's free) and sat down
    sit(k = null) {
      if (!visit) return false;
      if (k === null) for (let i = 0; i < P.STALLS.n && k === null; i++) if (i !== visit.taken) k = i;
      return sitDown(k);
    },
    // up out of the stall
    up: () => standUp(),
    answer,
  });
}
