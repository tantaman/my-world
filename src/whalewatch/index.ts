// Whale watching: tours that leave from a pier on the coast, or down a river
// to the sea, here and there along the real shore. Walk up to the boat and
// board; the guide takes you out to where the whales are, and you watch them
// from her decks, walking about as she goes.
//
//   sites.js      where the tours are: a pier, a berth and a way out to sea, grown from the seed
//   route.js      the way a boat goes by water, a river, a harbour, the open sea
//   dims.js       how big the boat and her pier are, which the above and below agree on
//   lines.js      what the guide says, and how they say where to look
//   species.js    which whales there are, and which live where
//   look.js       everything that draws (fetched when the first pier is about to be stood up):
//     boat.js landing.js crew.js    the boat, the pier and kiosk, the guide and the skipper
//     whales.js pod.js spray.js     the whales, their pods, and their blows and splashes
//   sound.js      the whales' sounds; engine.js, the boat's
//   others.js     other people out on a tour, in theirs
//
// Nothing about the land changes for it: a pier stands out from the shore on
// piles, the plants in its way are hidden as their chunk grows, and the way
// out is found on the water the real place already has. Your tour is your
// own, though: your boat, your guide, your whales; anyone in the world with
// you sees you go by in your boat, and the people on her deck.
//
// From the console:
//   world.whalewatch.list()           the tours worked out so far
//   await world.whalewatch.go()       to the nearest tour's pier (or by id)
//   world.whalewatch.board()          aboard, and off
//   world.whalewatch.ride             how it's going: where, how fast, which pods
//   world.whalewatch.skip(m)          (for trying it out) m metres on along the way
//   world.whalewatch.leave()          back to the pier, now

import * as THREE from 'three';
import type { Game } from '../game/game.ts';
import { lazy } from '../core/lazy.ts';
import { Course } from '../core/course.ts';
import { GridNearest } from '../core/nearest.js';
import { unproject } from '../core/geo.js';
import { EARTH } from '../world/earth.js';
import { SKY } from '../render/uniforms.js';
import { toWorld } from '../world/frame.js';
import { VEG_STRIDE } from '../world/flora.js';
import { surveying } from '../railway/lines.js';
import { Harbours, HARBOUR, clearOf } from './sites.js';
import { PACE } from './route.js';
import { BOAT } from './dims.js';
import { speciesFor, SPECIES } from './species.js';
import { SAYS, REACT, sightLine, factFor, pick } from './lines.js';
import { Boats } from './others.js';
import * as pictures from './pictures.js';
import { hash2i, mulberry32, clamp } from '../noise.js';
import { wrapAngle } from '../core/geom.js';
import { formatDistance } from '../core/format.js';

// What this provides: game.whalewatch, for the console and the tests.
declare module '../game/game.ts' {
  interface Services {
    whalewatch: unknown;
  }
}

// a whale's tail, in the map's badge (7 × 7)
const GLYPH = ['.#...#.', '.##.##.', '.#####.', '..###..', '...#...', '...#...', '#######'];
const SHOW = 650; // m from a pier that it, and her at her berth, are stood up...
const HIDE = 800; // ...and taken down past this
const BOARD_REACH = 16; // m from her middle that F gets you aboard
const BOARD_TIME = 16; // s from getting aboard to casting off
const OFF_TIME = 3.5; // s: off her deck this long while she's waiting, and the tour is called off
const LINE_MS = 7000; // how long a line of the guide's stays up
const LINE_GAP = 3.2; // s between one thing the guide says and the next
const SPAWN_AHEAD = 190; // m short of a stop that its pod is put out
const DWELL = [48, 70]; // s at a pod, the least and the most (the seed picks)
const TURN_TIME = 9; // s to turn her round at the end of the way
const CREEP = { off: 1.3, stop: 0.5, in: 0.5 }; // m/s she goes at the least: leaving her berth (the first few metres of the way), coming up to a stop, and into her berth
const MANOEUVRE = 45; // m along from her berth that she goes sideways off it, turning, and comes in the same way
const LOST_FROM = 60; // m: further than this from her, carried (player.deck) as you are, and you've been taken somewhere else: you're not aboard her
const BOB = 0.03; // m she rises and falls at her berth
const LEAN = { most: 0.018, per: 0.05, ease: 3 }; // rad she leans into a turn, at the most, by how fast she turns (rad per rad/s at full pace), and how quickly (1/s)
const PITCH = 0.008; // rad her bow comes up, going fast
const TELL_EVERY = 0.25; // s between one saying where the boat is to everyone else, and the next

const _wet = { level: 0, depth: 0, flowX: 0, flowZ: 0, foam: 0, rise: 0 };
const _at = {} as { x?: number; z?: number; yaw?: number; v?: number; clear?: number };
const _ll: number[] = [0, 0];
type Site = NonNullable<ReturnType<Harbours['seen']>>;
interface SolidSpec {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  r: number;
  bottom: number;
  topA: number;
  topB: number;
  step?: number;
  surface?: string;
}
type Within = (x0: number, z0: number, x1: number, z1: number) => unknown[];
interface Untyped {
  spaceport: { sites: { within: Within } };
  videostore: { stores: Within; branches: { peek(town: unknown): unknown } };
  airports: { airports: unknown };
  abandoned: { within: Within };
  huntclub: { within: Within; known(x0: number, z0: number, x1: number, z1: number): boolean };
  cruise: { berths: ({ box: number[] } | null | undefined)[] };
}
// What's on a person's body that the types of body.js miss (it's put there as it's made)
interface Person {
  mesh: THREE.Object3D;
  dispose(): void;
}

// The features this uses, so it is installed after them (game/features.js).
export const after = ['render', 'ui', 'world', 'player', 'audio', 'build', 'map', 'save', 'act', 'pack', 'landmarks', 'towns', 'caves', 'railway', 'spaceport', 'videostore', 'airports', 'abandoned', 'huntclub', 'cruise'];
export function installWhalewatch(game: Game) {
  const { scene, camera, gen, chunks, grass, solids, landforms, player, input, builder, map, hud, commands, save, sound, peers, act, pack, landmarks, towns, caves, railway } = game;
  // (the JavaScript features that don't say what they provide: what's used of each)
  const { spaceport, videostore, airports, abandoned, huntclub, cruise } = game as unknown as Untyped;

  // ── Where the tours are ───────────────────────────────────────────────────
  // A square at a time as they're wanted, a little a frame (game/budget.ts),
  // each once what it keeps clear of is known (as the cruise's piers are).
  const fields = airports.airports;
  const common = { landforms, sites: landmarks.sites, towns: towns.towns, caves, lines: railway.lines, airfields: fields, boxes: () => cruise.berths.filter((b): b is { box: number[] } => !!b).map((b) => b.box) };
  const plain = clearOf(common);
  const placed = (x0: number, z0: number, x1: number, z1: number) => spaceport.sites.within(x0, z0, x1, z1).length > 0 || videostore.stores(x0, z0, x1, z1).length > 0 || huntclub.within(x0, z0, x1, z1).length > 0 || abandoned.within(x0, z0, x1, z1).length > 0;
  const keepOff = Object.assign((x0: number, z0: number, x1: number, z1: number) => plain(x0, z0, x1, z1) || placed(x0, z0, x1, z1), {
    settle: undefined as unknown as (x0: number, z0: number, x1: number, z1: number) => Generator,
    ready: undefined as unknown as (x0: number, z0: number, x1: number, z1: number) => boolean,
  });
  const T = towns.towns;
  const rails = surveying(railway.lines);
  keepOff.settle = function* (x0, z0, x1, z1) {
    yield* rails(x0, z0, x1, z1);
    for (let j = Math.floor(z0 / T.size) - 1; j <= Math.floor(z1 / T.size) + 1; j++) {
      for (let i = Math.floor(x0 / T.size) - 1; i <= Math.floor(x1 / T.size) + 1; i++) yield* T.steps(i, j);
    }
  };
  keepOff.ready = (x0, z0, x1, z1) => {
    // (everything asked, so that all of it is sent for at once)
    let known = true;
    for (let j = Math.floor(z0 / T.size) - 1; j <= Math.floor(z1 / T.size) + 1; j++) {
      for (let i = Math.floor(x0 / T.size) - 1; i <= Math.floor(x1 / T.size) + 1; i++) {
        const t = T.peek(i, j);
        if (t === undefined || (t && videostore.branches.peek(t) === undefined)) known = false;
      }
    }
    if (!huntclub.known(x0, z0, x1, z1)) known = false;
    const fine = !plain.ready || plain.ready(x0, z0, x1, z1);
    return known && fine;
  };
  const harbours = new Harbours(gen, { keepOff });
  game.budget.add({ name: 'whale tours', work: (ms: number) => harbours.searches.pump(ms) });

  // ── What's yours ──────────────────────────────────────────────────────────
  let tours = 0; // taken to the end
  let log: Record<string, number> = {}; // whales seen, by kind
  let biggest = 0; // m, the longest
  let breaches = 0;
  let aboard: string | null = null; // the tour you were on when you left: you open on its pier
  save.register({
    id: 'whalewatch',
    scope: 'yours',
    local: 'marks',
    collect: () => ({ tours, log, biggest, breaches, aboard }),
    validate: (r: Record<string, unknown> | null) => {
      const seen: Record<string, number> = {};
      const L = (r?.log || {}) as Record<string, unknown>;
      for (const k of Object.keys(SPECIES)) if (Number(L[k]) > 0) seen[k] = Math.floor(Number(L[k]));
      return { tours: Math.max(0, Math.floor(Number(r?.tours) || 0)), log: seen, biggest: Math.max(0, Number(r?.biggest) || 0), breaches: Math.max(0, Math.floor(Number(r?.breaches) || 0)), aboard: typeof r?.aboard === 'string' && /^whale:-?\d+:-?\d+$/.test(r.aboard) ? r.aboard : null };
    },
    restore(r: { tours: number; log: Record<string, number>; biggest: number; breaches: number; aboard: string | null }) {
      ({ tours, log, biggest, breaches } = r);
      stranded = r.aboard;
    },
  });
  let stranded: string | null = null; // (set down on its pier, once it's worked out)

  // ── What it looks like: fetched when the first pier is about to be stood up ─
  const look = lazy(() => import('./look.js'));
  type Look = NonNullable<typeof look.loaded>;
  let materials: ReturnType<Look['boatMaterials']> | null = null;
  const heard = { boat: null as null | { x: number; y: number; z: number; throttle: number; speed: number } };
  let soundOn = false;

  // ── The piers and the boats at them ───────────────────────────────────────
  interface Stand {
    site: Site;
    landing: { object: THREE.Object3D; solids: unknown[]; window: { x: number; z: number }; clear: { x: number; z: number; r: number }[]; dispose(): void } | null;
    boat: ReturnType<Look['buildBoat']> | null;
    wake: InstanceType<Look['Wake']> | null;
    guide: Person | null;
    guideName: string;
    captain: Person | null;
    moor: { x: number; z: number; yaw: number; y: number };
    deck: { still: { x: number; z: number; yaw: number; y: number }; at: { x: number; z: number; yaw: number; y: number } };
    bob: number;
    lean: number;
    waited: number;
    kinds: string;
    list: SolidSpec[]; // what's solid of her, in the world, at her berth
    gate: SolidSpec | null; // ...and the one that shuts the gangway while she's under way
  }
  const stands = new Map<string, Stand>();
  const standOf = (site: Site): Stand => {
    let S = stands.get(site.id);
    if (!S) {
      const moor = { x: site.mooring.x, z: site.mooring.z, yaw: site.mooring.yaw, y: site.level };
      stands.set(site.id, (S = { site, landing: null, boat: null, wake: null, guide: null, guideName: 'Guide', captain: null, moor, deck: { still: { ...moor }, at: { ...moor } }, bob: Math.random() * 6, lean: 0, waited: 0, kinds: '', list: [], gate: null }));
    }
    return S;
  };
  const owner = (S: Stand, what: string) => `whalewatch:${S.site.id}:${what}`;

  // The plants in the way of a pier hidden, and no grass under it, as its
  // chunk comes (and for each already here).
  const clears: { x: number; z: number; r: number }[] = [];
  function clearChunk(ch: { cx: number; cz: number; vegLists?: Record<string, Float32Array> }) {
    if (!clears.length || !ch.vegLists) return;
    const S = chunks.size;
    const x0 = ch.cx * S;
    const z0 = ch.cz * S;
    const near = clears.filter((c) => c.x + c.r > x0 && c.x - c.r < x0 + S && c.z + c.r > z0 && c.z - c.r < z0 + S);
    if (!near.length) return;
    for (const kind in ch.vegLists) {
      const list = ch.vegLists[kind];
      for (let o = 0, k = 0; o < list.length; o += VEG_STRIDE, k++) {
        if (list[o + 4] <= 0) continue;
        if (near.some((c) => Math.hypot(list[o] - c.x, list[o + 2] - c.z) < c.r)) chunks.hideInstance(ch, kind, k);
      }
    }
  }
  chunks.on('vegetation', clearChunk);
  grass.addClearing((x0: number, z0: number, x1: number, z1: number) => {
    const near = clears.filter((c) => c.x + c.r > x0 && c.x - c.r < x1 && c.z + c.r > z0 && c.z - c.r < z1);
    if (!near.length) return null;
    return (x: number, z: number) => near.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);
  });

  // The water's level at (x, z), as the chunks have it where they're grown;
  // else the pier's own.
  const levelAt = (x: number, z: number, fallback: number) => (chunks.waterAt(x, z, _wet) ? _wet.level + (_wet.rise || 0) : fallback);

  // A pier stood up: the pier and kiosk, and the sound of her.
  function standLanding(S: Stand, m: Look) {
    if (S.landing) return;
    const s = S.site;
    materials ||= m.boatMaterials();
    const L = m.buildLanding({ at: { x: s.kiosk.x, z: s.kiosk.z, y: s.kiosk.y, yaw: s.kiosk.yaw }, pier: s.pier, head: s.head, level: s.level, ground: (x: number, z: number) => gen.height(x, z), name: s.name, kind: s.kind, materials });
    S.landing = L;
    scene.add(L.object);
    solids.set(owner(S, 'landing'), L.solids);
    for (const c of L.clear) if (!clears.some((q) => q.x === c.x && q.z === c.z)) clears.push(c);
    for (const ch of chunks.chunks.values()) clearChunk(ch);
    for (const c of L.clear) grass.invalidate(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r);
    if (!soundOn) {
      soundOn = true;
      sound.addLayer(m.tourBoatSound(heard));
    }
  }
  function takeLanding(S: Stand) {
    if (!S.landing) return;
    scene.remove(S.landing.object);
    solids.clear(owner(S, 'landing'));
    S.landing.dispose();
    S.landing = null;
  }

  // Her at her berth (or wherever she is): the boat, her wake and her crew.
  function standBoat(S: Stand, m: Look) {
    if (S.boat) return;
    const s = S.site;
    materials ||= m.boatMaterials();
    const boat = m.buildBoat({ name: s.boat.toUpperCase(), materials, hue: hash2i(s.i, s.j, 7) & 3 });
    S.boat = boat;
    S.wake = new m.Wake({ name: 'whale boat wake', wash: { half: 1.8 }, arm: { out: 3.1 }, fastest: PACE.open + 2 });
    const rnd = mulberry32(hash2i(s.i, s.j, 91));
    S.guideName = pick(['Sam', 'Robin', 'Jo', 'Marina', 'Kai'], rnd);
    S.guide = m.makeGuide({ name: S.guideName, her: rnd() < 0.5 }, hash2i(s.i, s.j, 5)) as unknown as Person;
    S.captain = m.makeCaptain({ name: 'Skipper', her: rnd() < 0.3 }, hash2i(s.i, s.j, 6)) as unknown as Person;
    for (const [who, spot] of [[S.guide, boat.spots.guide], [S.captain, boat.spots.captain]] as const) {
      who.mesh.position.set(spot.x, spot.y, spot.z);
      who.mesh.rotation.y = spot.yaw || 0;
      boat.object.add(who.mesh);
    }
    scene.add(boat.object);
    scene.add(S.wake.object);
    // what she is solid in, at her berth: you walk about her where she is solid, and
    // are put where that is on her now (player.deck)
    const worldly = (c: SolidSpec): SolidSpec => {
      const a = toWorld(S.moor, c.ax, c.az);
      const b = toWorld(S.moor, c.bx, c.bz);
      return { ...c, ax: a.x, az: a.z, bx: b.x, bz: b.z, bottom: c.bottom + S.moor.y, topA: c.topA + S.moor.y, topB: c.topB + S.moor.y };
    };
    S.list = (boat.solids as SolidSpec[]).map(worldly);
    S.gate = boat.gate ? worldly(boat.gate as SolidSpec) : null;
    seal(S, false);
    poseBoat(S, S.moor.x, S.moor.z, S.moor.yaw, S.moor.y, 0, 0, 0);
  }
  // Her gangway open (the plank across it, at her berth) or shut (the chain
  // across it, and a solid in it, under way: or you could walk off her at sea).
  function seal(S: Stand, shut: boolean) {
    if (!S.boat) return;
    S.boat.parts.plank.visible = !shut;
    S.boat.parts.chain.visible = shut;
    solids.set(owner(S, 'boat'), shut && S.gate ? [...S.list, S.gate] : S.list);
  }
  function takeBoat(S: Stand) {
    if (!S.boat) return;
    scene.remove(S.boat.object);
    if (S.wake) {
      scene.remove(S.wake.object);
      S.wake.dispose();
    }
    S.guide?.dispose();
    S.captain?.dispose();
    S.boat.dispose();
    solids.clear(owner(S, 'boat'));
    S.boat = S.wake = S.guide = S.captain = null;
  }

  // Her where she is: on the water, rising and falling, her bow up when she's
  // going, leaning into a turn; her wake behind her; the skipper at the wheel.
  function poseBoat(S: Stand, x: number, z: number, yaw: number, level: number, v: number, turn: number, throttle: number, dt = 0.016) {
    const B = S.boat;
    if (!B) return;
    const k = clamp(v / PACE.open, 0, 1);
    const o = B.object;
    o.position.set(x, level + Math.sin(S.bob * 1.2) * BOB * (1 - k * 0.6), z);
    S.lean += (clamp(-turn * k * LEAN.per, -LEAN.most, LEAN.most) - S.lean) * (1 - Math.exp(-dt * LEAN.ease));
    o.rotation.set(-PITCH * k + Math.sin(S.bob * 0.9) * 0.003, yaw, S.lean + Math.sin(S.bob * 0.7) * 0.003, 'YXZ');
    if (S.wake) S.wake.update({ x, z, yaw, level, v, room: ride && ride.site === S.site ? Math.max(4, (ride.room ?? 30)) : 40 }, 0.016);
    for (const l of B.parts.lights as THREE.Object3D[]) l.visible = SKY.uNight.value > 0.25;
    S.deck.at.x = x;
    S.deck.at.z = z;
    S.deck.at.yaw = yaw;
    S.deck.at.y = o.position.y;
    heard.boat = S === current() ? { x, y: level + 2, z, throttle, speed: v } : heard.boat;
  }

  // ── On the map ────────────────────────────────────────────────────────────
  const placeOf = (s: Site) => ({
    id: s.id,
    x: s.door.x,
    z: s.door.z,
    yaw: s.door.yaw,
    kind: 'whale tour',
    name: s.name,
    note: s.kind === 'river' ? `Whale watching from a wharf up a river: down it to the sea, ${formatDistance(s.route.length)} out to where the whales are, in the ${s.boat}.` : `Whale watching from a pier on the coast: ${formatDistance(s.route.length)} out to where the whales are, in the ${s.boat}.`,
    glyph: GLYPH,
    visited: false,
  });
  map.places.addSource({
    // only what has been looked over already: the map fills in as more is
    within: (x0: number, z0: number, x1: number, z1: number) => harbours.within(x0, z0, x1, z1).map(placeOf),
    get(id: string) {
      const s = harbours.byId(id);
      return s ? placeOf(s) : null;
    },
    list: 'whale tours',
    nearest: (x: number, z: number) =>
      new GridNearest(x, z, {
        size: HARBOUR.cell,
        spill: 400,
        at(i: number, j: number) {
          const s = harbours.known(i, j);
          return s === undefined ? undefined : s ? [placeOf(s)] : [];
        },
      }),
  });

  // ── The tour ──────────────────────────────────────────────────────────────
  interface Pod {
    update(dt: number, ctx: unknown): void;
    near(x: number, z: number): { x: number; y: number; z: number } | null;
    force(what: string): void;
    leave(): void;
    dispose(): void;
    gone: boolean;
    summary: { kind: string; count: number; biggest: number; name: string; calf: boolean };
    center: { x: number; z: number };
  }
  interface Ride {
    site: Site;
    S: Stand;
    phase: 'board' | 'out' | 'watch' | 'turn' | 'back' | 'done';
    timer: number;
    s: number; // m along (out: from the berth; back: from the end of her way)
    v: number;
    stop: number; // which pod
    pods: (Pod | null)[];
    said: Set<string>;
    facts: Set<string>;
    seen: number; // pods sighted
    whales: number;
    kinds: Set<string>;
    big: number;
    breaches: number;
    quiet: number;
    out: InstanceType<typeof Course>;
    home: InstanceType<typeof Course>;
    spun: number; // 0..1 turned round
    yaw: number;
    room: number | null;
    turnAt: number; // m along her way out that she turned round at
    speech: number;
    queue: string[];
    sighted: boolean[];
    rnd: () => number;
    dwell: number[];
    turnFrom: number;
    sailed: boolean;
    tell: number;
  }
  let ride: Ride | null = null;
  builder.idleWhile(() => ride !== null && ride.phase !== 'board');
  const current = () => (ride ? ride.S : null);

  // what you say and when: one thing at a time, a little apart
  let said: string | null = null;
  function say(line: string, urgent = false) {
    if (!ride) return;
    if (urgent) ride.queue.length = 0;
    ride.queue.push(line);
    if (urgent) ride.speech = 0;
  }
  function speak(r: Ride, dt: number) {
    r.speech -= dt;
    if (r.speech > 0 || !r.queue.length) return;
    const line = r.queue.shift() as string;
    said = `${r.S.guideName}: “${line}”`;
    hud.flash(said, LINE_MS);
    r.speech = LINE_GAP;
  }

  // The whales: a pod comes up near each stop, a little before she gets there.
  function podCtx(r: Ride) {
    return {
      scene,
      surface: (x: number, z: number) => levelAt(x, z, r.site.level),
      floor: (x: number, z: number) => gen.height(x, z),
      boat: r.S.boat ? { x: r.S.deck.at.x, z: r.S.deck.at.z, v: r.v } : null,
      emit: (e: { type: string; x: number; y: number; z: number; size?: number; kind?: string }) => onWhale(r, e),
    };
  }
  let spray: InstanceType<Look['Spray']> | null = null;
  function onWhale(r: Ride, e: { type: string; x: number; y: number; z: number; size?: number; kind?: string }) {
    const m = look.loaded;
    if (!m) return;
    spray ||= new m.Spray(scene);
    spray.react(e);
    m.hearWhale(sound, e, camera.position);
    if (e.type === 'breach') {
      r.breaches++;
      if (r.breaches <= 1 || r.rnd() < 0.4) say(pick(REACT.breach, r.rnd), true);
    } else if (e.type === 'fluke' && r.rnd() < 0.5) say(pick(REACT.fluke, r.rnd));
    else if (e.type === 'slap' && r.rnd() < 0.5) say(pick(REACT.slap, r.rnd));
    else if (e.type === 'spyhop') say(pick(REACT.spyhop, r.rnd));
    else if (e.type === 'song' && r.rnd() < 0.6) say(pick(REACT.song, r.rnd));
  }
  function spawnPod(r: Ride, k: number) {
    const m = look.loaded;
    if (!m || r.pods[k] !== undefined) return;
    const st = r.site.stops[k];
    const p = r.out.at(st.s, {});
    // off to its side of the way, as the stop says
    const side = st.side === 'left' ? 1 : -1;
    const x = p.x + Math.cos(p.yaw) * side * st.off;
    const z = p.z - Math.sin(p.yaw) * side * st.off;
    unproject(x, z, EARTH.scale, _ll);
    const seed = hash2i(r.site.i * 31 + k, r.site.j, tours + 1);
    const rnd = mulberry32(seed);
    const kind = speciesFor(_ll[0], _ll[1], rnd);
    const pod = new m.Pod({ kind, seed, x, z, heading: p.yaw + (rnd() - 0.5) * 1.2, calf: rnd() < 0.35 }, podCtx(r)) as unknown as Pod;
    r.pods[k] = pod;
    r.sighted[k] = false;
  }

  // Aboard, and off: you step aboard (F by her), the guide welcomes you, and a
  // little later she casts off.
  const boatNear = (S: Stand) => !!S.boat && Math.hypot(player.pos.x - S.moor.x, player.pos.z - S.moor.z) < BOARD_REACH && player.pos.y > S.moor.y - 1;
  function nearStand(): Stand | null {
    if (ride) return null;
    for (const S of stands.values()) if (S.boat && boatNear(S) && player.rides.free) return S;
    return null;
  }
  const onBoat = (S: Stand) => {
    // in her frame: inside her, above her waterline, not down in the water beside her
    const lx = (player.pos.x - S.moor.x) * Math.cos(S.moor.yaw) - (player.pos.z - S.moor.z) * Math.sin(S.moor.yaw);
    const lz = (player.pos.x - S.moor.x) * Math.sin(S.moor.yaw) + (player.pos.z - S.moor.z) * Math.cos(S.moor.yaw);
    return Math.abs(lx) < BOAT.beam / 2 + 0.3 && Math.abs(lz) < BOAT.length / 2 + 0.3 && player.pos.y > S.moor.y + BOAT.deck - 0.6;
  };
  function board(S: Stand | null): boolean {
    if (!S || !S.boat || ride || !player.rides.free) return false;
    const s = S.site;
    // the way: out with her stops, and home (the same, the other way, with none)
    const route = { pts: s.route.pts, clear: s.route.clear };
    const out = new Course(route, s.stops.map((t: { s: number }) => t.s), PACE);
    const home = new Course({ pts: s.route.pts.slice().reverse(), clear: s.route.clear.slice().reverse() }, [], PACE);
    const rnd = mulberry32(hash2i(s.i, s.j, 1000 + tours));
    ride = { site: s, S, phase: 'board', timer: BOARD_TIME, s: 0, v: 0, stop: 0, pods: [], said: new Set(), facts: new Set(), seen: 0, whales: 0, kinds: new Set(), big: 0, breaches: 0, quiet: 0, out, home, spun: 0, yaw: S.moor.yaw, room: null, turnAt: 0, speech: 0, queue: [], sighted: [], rnd, dwell: s.stops.map(() => DWELL[0] + rnd() * (DWELL[1] - DWELL[0])), turnFrom: 0, sailed: false, tell: 0 };
    S.waited = 0;
    // (onto her deck, where you stood on the pier, or just inside her door)
    if (!onBoat(S)) {
      const b = S.boat.spots.board;
      const w = toWorld(S.moor, b.x, b.z);
      player.spawn(w.x, w.z, S.moor.yaw, S.moor.yaw + Math.PI, S.moor.y + b.y);
    }
    seal(S, false);
    say(pick(tours ? SAYS.back : SAYS.hello, rnd), true);
    say(SAYS.board);
    sound.sfx('tourboat-horn', { size: 0.3 });
    aboard = s.id;
    return true;
  }

  // Cast off: you're carried (player.deck), and she goes.
  function castOff(r: Ride) {
    const S = r.S;
    r.phase = 'out';
    r.sailed = true;
    S.deck.still = { ...S.moor };
    S.deck.at = { ...S.moor };
    player.deck = S.deck;
    seal(S, true);
    sound.sfx('tourboat-horn', { size: 0.8 });
    sound.sfx('tourboat-start');
    say(SAYS.castOff, true);
    tell();
    save.touch();
  }

  // The end of it, whichever way: off the boat on the pier if you're back
  // there, or where you are.
  function finish(whole: boolean, moved = false) {
    const r = ride;
    if (!r) return;
    ride = null;
    const S = r.S;
    if (player.deck === S.deck) player.deck = null;
    for (const p of r.pods) if (p) release(r, p);
    if (whole) tours++;
    if (r.whales) for (const k of r.kinds) log[k] = (log[k] || 0) + 1;
    biggest = Math.max(biggest, r.big);
    breaches += r.breaches;
    aboard = null;
    // (put back at her berth, whatever happened to her)
    poseBoat(S, S.moor.x, S.moor.z, S.moor.yaw, S.moor.y, 0, 0, 0);
    if (S.wake) S.wake.clear();
    seal(S, false);
    heard.boat = null;
    if (!whole && !r.sailed) hud.flash('Another time, then.', 2500);
    else if (!whole && !moved) {
      // (still out on the water: set down on her pier, with the rest)
      const w = toWorld(S.moor, S.boat ? S.boat.spots.board.x : 0, S.boat ? S.boat.spots.board.z : 0);
      player.spawn(w.x, w.z, S.moor.yaw - Math.PI / 2, S.moor.yaw + Math.PI / 2, S.moor.y + BOAT.deck + 0.05);
    }
    tell();
    save.touch();
    if (whole) setTimeout(() => hud.flash(`${r.site.name} · ${r.whales ? `${r.whales} pod${r.whales > 1 ? 's' : ''}: ${[...r.kinds].map((k) => SPECIES[k as keyof typeof SPECIES].name).join(', ')}` : 'no whales this time'}${tours > 1 ? ` · ${tours} tours` : ''}`, 6000), LINE_MS + 200);
  }
  // Pods let go of, till they've swum off, each with what it's told of the
  // water as it goes (the ride's, still).
  const leaving: { pod: Pod; ctx: () => unknown }[] = [];
  function release(r: Ride, pod: Pod) {
    if (leaving.some((l) => l.pod === pod)) return;
    pod.leave();
    leaving.push({ pod, ctx: () => podCtx(r) });
  }

  // Going: along her way at the pace it allows, stopping at each pod, round
  // at the end of it, and home.
  function drive(r: Ride, dt: number) {
    const S = r.S;
    const sp = r.site;
    // taken somewhere else all at once (the map, R): you're off her
    // (before the frame that would carry you along with her: this is the input phase)
    if (player.deck === S.deck && r.sailed && Math.hypot(player.pos.x - S.deck.at.x, player.pos.z - S.deck.at.z) > LOST_FROM) {
      finish(false, true);
      return;
    }
    r.tell -= dt;
    // the pods put out ahead of her, and each one's sighting
    if (r.phase === 'out' || r.phase === 'watch') {
      for (let k = r.stop; k < sp.stops.length; k++) if (r.pods[k] === undefined && r.s >= sp.stops[k].s - SPAWN_AHEAD) spawnPod(r, k);
    }
    switch (r.phase) {
      case 'board': {
        r.timer -= dt;
        // off her deck for a while: you've changed your mind
        S.waited = onBoat(S) ? 0 : S.waited + dt;
        if (S.waited > OFF_TIME) {
          finish(false);
          return;
        }
        if (r.timer <= 0) castOff(r);
        break;
      }
      case 'out': {
        const stop = sp.stops[r.stop];
        const toStop = stop ? stop.s - r.s : Infinity;
        const plan = r.out.at(r.s, _at).v as number;
        const want = toStop < 4 ? Math.max(0.5, plan) : plan;
        r.v += clamp(want - r.v, -1.6 * dt, 1 * dt);
        r.s += Math.max(r.v, r.s < 8 ? CREEP.off : toStop < 4 ? CREEP.stop : 0.1) * dt;
        if (stop && r.s >= stop.s - 0.1) {
          r.phase = 'watch';
          r.timer = r.dwell[r.stop];
          r.v = 0;
          r.quiet = 0;
          if (r.stop === 0) r.said.add('first');
        }
        narrate(r);
        break;
      }
      case 'watch': {
        r.v = Math.max(0, r.v - 2 * dt);
        r.timer -= dt;
        const pod = r.pods[r.stop];
        const near = pod ? pod.near(S.deck.at.x, S.deck.at.z) : null;
        r.quiet += dt;
        if (pod && near && !r.sighted[r.stop]) {
          r.sighted[r.stop] = true;
          r.seen++;
          r.whales++;
          r.kinds.add(pod.summary.kind);
          r.big = Math.max(r.big, pod.summary.biggest);
          const rel = wrapAngle(Math.atan2(near.x - S.deck.at.x, near.z - S.deck.at.z) - S.deck.at.yaw);
          say(sightLine({ kind: pod.summary.kind, count: pod.summary.count, calf: pod.summary.calf, rel, dist: Math.hypot(near.x - S.deck.at.x, near.z - S.deck.at.z), first: true, n: r.seen - 1 }, r.rnd), true);
          const fact = factFor(pod.summary.kind, r.facts, r.rnd);
          if (fact) say(fact);
          r.quiet = 0;
        } else if (pod && !near && r.quiet > 28) {
          say(pick(SAYS.quiet, r.rnd));
          r.quiet = 0;
        }
        // (a moment asked for, if nothing's happened for a while)
        if (pod && r.sighted[r.stop] && r.timer < r.dwell[r.stop] * 0.45 && !r.said.has(`moment${r.stop}`)) {
          r.said.add(`moment${r.stop}`);
          pod.force(r.rnd() < 0.5 ? 'fluke' : 'breach');
        }
        if (r.timer <= 0) {
          if (pod) release(r, pod);
          r.stop++;
          if (r.stop >= sp.stops.length) {
            r.phase = 'turn';
            r.timer = TURN_TIME;
            r.turnAt = r.s;
            r.turnFrom = (S.deck.at.yaw as number) || 0;
            if (!r.whales) say(SAYS.none);
            say(SAYS.turn);
          } else r.phase = 'out';
        }
        break;
      }
      case 'turn': {
        r.v = 0;
        r.timer -= dt;
        r.spun = clamp(1 - r.timer / TURN_TIME, 0, 1);
        if (r.timer <= 0) {
          r.phase = 'back';
          r.s = Math.max(0, r.out.length - r.turnAt);
          say(SAYS.home);
        }
        break;
      }
      case 'back': {
        const plan = r.home.at(r.s, _at).v as number;
        r.v += clamp(plan - r.v, -1.6 * dt, 1 * dt);
        r.s += Math.max(r.v, r.s < 8 ? CREEP.off : r.s > r.home.length - 4 ? CREEP.in : 0.1) * dt;
        if (r.s >= r.home.length - 0.1) {
          r.phase = 'done';
          r.timer = 2;
          r.v = 0;
          say(SAYS.done, true);
          sound.sfx('tourboat-horn', { size: 0.5 });
        }
        break;
      }
      case 'done':
        r.timer -= dt;
        if (r.timer <= 0) finish(true);
        break;
    }
  }

  // What the guide says as you go, by how far along you are.
  function narrate(r: Ride) {
    const sp = r.site;
    const shelter = sp.route.river;
    if (shelter > 120) {
      for (const a of SAYS.river) {
        if (r.said.has(a.line) || r.s < a.at * shelter) continue;
        r.said.add(a.line);
        say(a.line);
        return;
      }
    }
    if (!r.said.has('out') && r.s >= shelter + 30) {
      r.said.add('out');
      if (shelter > 120) say(SAYS.out);
    }
    const first = sp.stops[0].s;
    const span = Math.max(1, first - shelter);
    for (const a of SAYS.along) {
      if (r.said.has(a.line) || r.s < shelter + a.at * span) continue;
      r.said.add(a.line);
      say(a.line);
      return;
    }
  }

  // Where she is, and which way: out along her way (leaving her berth
  // sideways, turning as she goes), at a stop, round at the end, home the other
  // way and into her berth.
  function place(r: Ride, dt: number) {
    const S = r.S;
    const k = r.phase;
    let x = S.moor.x;
    let z = S.moor.z;
    let yaw = S.moor.yaw;
    let turn = 0;
    if (k === 'board') {
      // (waiting at her berth)
    } else if (k === 'out' || k === 'watch' || k === 'turn') {
      const p = r.out.at(k === 'turn' ? r.turnAt : r.s, _at);
      x = p.x as number;
      z = p.z as number;
      yaw = p.yaw as number;
      r.room = p.clear as number;
      // off her berth sideways, turning to her heading as she gathers way
      if (r.s < MANOEUVRE && k === 'out') {
        const t = smooth(clamp(r.s / MANOEUVRE, 0, 1));
        yaw = S.moor.yaw + wrapAngle(yaw - S.moor.yaw) * t;
      }
      if (k === 'turn') {
        // turned round on the spot, to port (the pods are mostly off to a side
        // or the other: it doesn't matter which)
        yaw = r.turnFrom + smooth(r.spun) * Math.PI;
      }
    } else {
      const p = r.home.at(k === 'done' ? r.home.length : r.s, _at);
      x = p.x as number;
      z = p.z as number;
      yaw = p.yaw as number;
      r.room = p.clear as number;
      // into her berth, turning to lie along her pier
      const left = r.home.length - r.s;
      if (left < MANOEUVRE) {
        const t = smooth(clamp(1 - left / MANOEUVRE, 0, 1));
        yaw = yaw + wrapAngle(S.moor.yaw - yaw) * t;
      }
    }
    turn = wrapAngle(yaw - r.yaw) / Math.max(dt, 1e-3);
    r.yaw = yaw;
    const level = levelAt(x, z, r.site.level);
    S.bob += dt;
    const throttle = k === 'board' || k === 'done' ? 0.06 : k === 'watch' || k === 'turn' ? 0.12 : clamp(0.2 + 0.8 * (r.v / PACE.open), 0.1, 1);
    poseBoat(S, x, z, yaw, level, r.v, turn, throttle, dt);
  }

  const smooth = (t: number) => t * t * (3 - 2 * t);

  // ── Each frame ────────────────────────────────────────────────────────────
  // The boat you're on goes first, before you're set on her (player.deck is
  // read in the 'update' phase), as a train or a plane does: otherwise you'd
  // be put where she was the frame before, a little behind where you are,
  // and jerk back and forth as the frames came quicker and slower.
  game.addSystem({
    name: 'whale boat',
    phase: 'input',
    update({ dt }: { dt: number }) {
      if (!ride) return;
      drive(ride, dt);
      if (ride) place(ride, dt);
    },
  });

  let clock = 0;
  let asked = 0;
  let welcome = -Infinity;
  const mine = (x: number, z: number) => Math.hypot(x - game.focus.x, z - game.focus.z);
  game.addSystem({
    name: 'whale watching',
    phase: 'world',
    update({ dt }: { dt: number }) {
      clock += dt;
      // the squares round you, asked for (each once, in line for the budget's
      // slices), and what's stood up: the piers near you, her at hers
      if (clock - asked > 1) {
        asked = clock;
        const [ci, cj] = Harbours.square(game.focus.x, game.focus.z);
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) harbours.known(ci + i, cj + j);
        if (stranded && !ride) setDown();
      }
      const near = harbours.within(game.focus.x - HIDE - 100, game.focus.z - HIDE - 100, game.focus.x + HIDE + 100, game.focus.z + HIDE + 100);
      for (const s of near) {
        const S = standOf(s);
        const d = mine(s.x, s.z);
        if (d < SHOW + 100) {
          const m = look.want();
          if (!m) continue;
          standLanding(S, m);
          if (!S.boat) standBoat(S, m);
        }
      }
      for (const S of stands.values()) {
        const d = Math.min(mine(S.site.x, S.site.z), mine(S.moor.x, S.moor.z));
        const mineNow = ride && ride.S === S;
        if (d > HIDE && !mineNow) {
          takeLanding(S);
          takeBoat(S);
          continue;
        }
        if (S.landing && mine(S.site.x, S.site.z) > HIDE) takeLanding(S);
        if (!S.boat || mineNow) continue;
        // moored: rising and falling a little, her people at their places
        S.bob += dt;
        poseBoat(S, S.moor.x, S.moor.z, S.moor.yaw, levelAt(S.moor.x, S.moor.z, S.site.level), 0, 0, 0.05, dt);
      }
      crew(dt);
      // each pod and its spray
      for (let k = leaving.length - 1; k >= 0; k--) {
        const { pod, ctx } = leaving[k];
        pod.update(dt, ctx());
        if (pod.gone) {
          pod.dispose();
          leaving.splice(k, 1);
        }
      }
      if (ride) {
        const c = podCtx(ride);
        for (const pod of ride.pods) if (pod && !leaving.some((l) => l.pod === pod)) pod.update(dt, c);
        speak(ride, dt);
        if (ride.tell <= 0) {
          ride.tell = TELL_EVERY;
          tell();
        }
      }
      if (spray) spray.update(dt);

      // F by the boat, the guide says hello
      const S = nearStand();
      let cue: string | null = null;
      if (S && S.boat) {
        cue = `<b>${act.key('get aboard')}</b> whale watching with the ${S.site.boat}`;
        if (clock - welcome > 150 && Math.hypot(player.pos.x - S.moor.x, player.pos.z - S.moor.z) < 14) {
          welcome = clock;
          hud.flash(`${S.site.name}: ${pick(tours ? SAYS.back : SAYS.hello)}`, LINE_MS);
        }
      }
      if (ride) {
        const r = ride;
        const seen = r.whales ? `${r.whales} pod${r.whales === 1 ? '' : 's'} seen` : 'looking for whales';
        const words = (w: string) => `<b>${act.key(w)}</b>${(input as unknown as { isTouch: boolean }).isTouch ? '' : ` ${w}`}`;
        cue = r.phase === 'board' ? `casting off in ${Math.max(0, Math.ceil(r.timer))} s · stay aboard · ${words('cast off now')}` : `on the ${r.site.boat} · ${seen}${r.phase === 'back' || r.phase === 'done' || r.phase === 'turn' ? '' : ` · ${words('head back')}`}`;
      }
      hud.cue(cue ? { html: cue } : null, 'whalewatch');
    },
  });

  // The people on her: the guide turned to where the pod is, the skipper at the wheel.
  function crew(dt: number) {
    const m = look.loaded;
    if (!m) return;
    for (const S of stands.values()) {
      if (!S.boat || !S.guide || !S.captain) continue;
      const r = ride && ride.S === S ? ride : null;
      const turn = r ? clamp(S.lean * -40, -1, 1) : 0;
      m.atTheWheel(S.captain as never, dt, { turn });
      let lookAt: number | null = null;
      let point: number | null = null;
      let bino = 0;
      const spot = S.boat.spots.guide;
      let face = spot.yaw || 0;
      if (r && r.phase === 'watch') {
        const pod = r.pods[r.stop];
        const w = pod ? pod.near(S.deck.at.x, S.deck.at.z) : null;
        if (w) {
          // (in her frame: her bow is +z)
          const rel = wrapAngle(Math.atan2(w.x - S.deck.at.x, w.z - S.deck.at.z) - S.deck.at.yaw);
          face = rel;
          point = 0;
          bino = Math.hypot(w.x - S.deck.at.x, w.z - S.deck.at.z) > 90 ? 0.6 : 0;
        }
      } else if (!r) {
        const dx = player.pos.x - S.moor.x;
        const dz = player.pos.z - S.moor.z;
        if (Math.hypot(dx, dz) < 18) {
          const toYou = wrapAngle(Math.atan2(dx, dz) - S.moor.yaw);
          lookAt = clamp(wrapAngle(toYou - face), -1.1, 1.1);
        }
      }
      S.guide.mesh.rotation.y += wrapAngle(face - S.guide.mesh.rotation.y) * (1 - Math.exp(-dt * 3));
      m.standGuiding(S.guide as never, dt, { lookAt, point, bino } as never);
    }
  }

  // ── F, the pack and the map ───────────────────────────────────────────────
  function press(): boolean {
    if (ride) {
      if (ride.phase === 'board') {
        ride.timer = 0.01;
        return true;
      }
      if (ride.phase === 'out' || ride.phase === 'watch') {
        say(SAYS.early, true);
        for (const p of ride.pods) if (p) release(ride, p);
        ride.phase = 'turn';
        ride.timer = TURN_TIME;
        ride.turnAt = ride.s;
        ride.turnFrom = ride.yaw;
        ride.v = 0;
        // (the pods that are out, let go of: they swim off)
        return true;
      }
      return false;
    }
    const S = nearStand();
    if (S) return board(S);
    const nearest = [...harbours.within(game.focus.x - 40000, game.focus.z - 40000, game.focus.x + 40000, game.focus.z + 40000)].sort((a, b) => mine(a.x, a.z) - mine(b.x, b.z))[0];
    hud.flash(nearest ? `a whale watching tour leaves from ${nearest.name}, ${formatDistance(mine(nearest.x, nearest.z))} off · it’s on the map, under whale tours` : 'whale watching tours leave from piers along the coast and up the rivers that run to it · open the map (M), Routes, whale tours', LINE_MS);
    return false;
  }
  commands.add({ id: 'whalewatch', group: 'WHALE WATCHING', label: 'whale watching: where the nearest tour leaves from', icon: pictures.TOUR_BOAT, run: press });
  commands.describe({ group: 'WHALE WATCHING', help: 'F', pad: ['PadY'], label: 'by the boat at a whale watching pier: board · on the tour: head back early' });
  act.offer({
    id: 'whalewatch',
    at() {
      if (ride) {
        if (ride.phase === 'board') return { d: 0, word: 'cast off now', run: press, icon: pictures.TOUR_BOAT };
        return ride.phase === 'out' || ride.phase === 'watch' ? { d: 0, word: 'head back', run: press, icon: pictures.TOUR_BOAT } : null;
      }
      const S = nearStand();
      if (!S || !S.boat) return null;
      // (by the boat, she's what you'd do: before floating down the river she's moored on)
      return { d: Math.min(1.5, Math.hypot(player.pos.x - S.moor.x, player.pos.z - S.moor.z) * 0.2), word: 'get aboard', run: () => board(S), icon: pictures.TOUR_BOAT };
    },
  });
  pack.have(() => {
    const kinds = Object.keys(log);
    if (!kinds.length) return null;
    return [{ label: 'whale log', note: kinds.map((k) => `${SPECIES[k as keyof typeof SPECIES]?.name ?? k} ×${log[k]}`).join(', ') + (breaches ? ` · ${breaches} breach${breaches === 1 ? '' : 'es'}` : ''), icon: pictures.WHALE_TAIL }];
  });

  // You closed the game on a tour: you open on its pier, once it's been worked
  // out (a little a frame, as the rest is: asked again each second until then).
  function setDown() {
    if (!stranded) return;
    const m = /^whale:(-?\d+):(-?\d+)$/.exec(stranded);
    if (!m) {
      stranded = null;
      return;
    }
    const s = harbours.known(Number(m[1]), Number(m[2]));
    if (s === undefined) return;
    stranded = null;
    aboard = null;
    if (s) player.spawn(s.door.x, s.door.z, s.door.yaw, s.door.yaw + Math.PI);
  }

  // ── Everyone else here ────────────────────────────────────────────────────
  // They're told where your boat is, a few times a second, and see her.
  function tell() {
    const r = ride;
    if (!r || !r.sailed || r.phase === 'board') {
      save.say('whaleboat', null);
      return;
    }
    const a = r.S.deck.at;
    save.say('whaleboat', { boat: r.site.boat.toUpperCase(), x: Math.round(a.x * 10) / 10, z: Math.round(a.z * 10) / 10, yaw: Math.round(a.yaw * 1000) / 1000, v: Math.round(r.v * 10) / 10, level: Math.round(a.y * 100) / 100 });
  }
  if (peers) {
    const boats = new Boats({ scene, peers, look: () => look.loaded });
    save.on('message', (msg: { ch: string; from: string; body: unknown }) => msg.ch === 'whaleboat' && boats.hear(msg.from, msg.body));
    peers.on('change', () => ride && tell());
    game.addSystem({ name: 'whale boats', phase: 'world', update: ({ dt }: { dt: number }) => boats.update(dt) });
  }

  // ── From the console ──────────────────────────────────────────────────────
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  game.provide('whalewatch', {
    list: () =>
      harbours
        .within(-1e9, -1e9, 1e9, 1e9)
        .map((s: Site) => ({ id: s.id, kind: s.kind, name: s.name, boat: s.boat, x: Math.round(s.x), z: Math.round(s.z), length: Math.round(s.route.length), river: Math.round(s.route.river), stood: !!stands.get(s.id)?.boat })),
    // the nearest tour to where you are, looked for outward round you, square by
    // square, as far as `rings` squares (found now, however long that takes)
    find(rings = 4) {
      const [ci, cj] = Harbours.square(game.focus.x, game.focus.z);
      let best: Site | null = null;
      for (let R = 0; R <= rings && !best; R++) {
        for (let j = -R; j <= R; j++) {
          for (let i = -R; i <= R; i++) {
            if (Math.max(Math.abs(i), Math.abs(j)) !== R) continue;
            const s = harbours.cell(ci + i, cj + j);
            if (s && (!best || mine(s.x, s.z) < mine(best.x, best.z))) best = s;
          }
        }
      }
      return best;
    },
    site: (i: number, j: number) => harbours.cell(i, j),
    stands,
    get ride() {
      if (!ride) return null;
      const r = ride;
      return { site: r.site.id, phase: r.phase, s: Math.round(r.s), of: Math.round(r.out.length), v: Math.round(r.v * 10) / 10, stop: r.stop, pods: r.pods.map((p) => (p ? { kind: p.summary.kind, count: p.summary.count, gone: p.gone, x: Math.round(p.center.x), z: Math.round(p.center.z) } : null)), seen: r.whales, breaches: r.breaches, boat: { x: Math.round(r.S.deck.at.x), z: Math.round(r.S.deck.at.z) } };
    },
    get record() {
      return { tours, log, biggest, breaches };
    },
    get said() {
      return said;
    },
    // to the foot of a pier (by id; else the nearest), once it's stood up
    async go(id?: string) {
      let s: Site | null | undefined = id ? harbours.byId(id) || undefined : undefined;
      if (id && !s) {
        const m = /^whale:(-?\d+):(-?\d+)$/.exec(id);
        s = m ? harbours.cell(Number(m[1]), Number(m[2])) : null;
      }
      if (!s) s = (this as { find: (n?: number) => Site | null }).find();
      if (!s) return null;
      await (game.api.teleport as (x: number, z: number, yaw?: number) => Promise<void>)(s.door.x, s.door.z, s.door.yaw);
      for (let i = 0; i < 1500 && !(stands.get(s.id) && stands.get(s.id)!.boat && stands.get(s.id)!.landing); i++) await frame();
      const S = stands.get(s.id);
      if (!S || !S.boat) return null;
      return { id: s.id, x: s.door.x, z: s.door.z, boat: s.boat, name: s.name, kind: s.kind };
    },
    board() {
      return board(nearStand() || [...stands.values()].find((S) => S.boat && boatNear(S)) || null);
    },
    // (for trying it out) get on with it: cast off, or on along her way m metres,
    // or done with the pod you're at, or the turning round, or home
    skip(m = 0) {
      if (!ride) return null;
      const r = ride;
      if (r.phase === 'board') r.timer = 0.01;
      else if (r.phase === 'out') {
        r.s = Math.min(r.out.length, r.s + m);
        while (r.stop < r.site.stops.length && r.site.stops[r.stop].s < r.s - 1) r.stop++;
        for (const a of [...SAYS.river, ...SAYS.along]) r.said.add(a.line);
      } else if (r.phase === 'watch' || r.phase === 'turn') r.timer = 0.01;
      else if (r.phase === 'back') r.s = Math.min(r.home.length, r.s + m);
      return r.s;
    },
    // move a stop on: the next, at a stand, now
    toStop(k = 0) {
      if (!ride || ride.phase === 'board') return null;
      const r = ride;
      r.stop = k;
      r.s = r.site.stops[k].s - 1;
      r.phase = 'out';
      return r.s;
    },
    pod: () => ride && ride.pods[ride.stop],
    leave() {
      if (!ride) return false;
      finish(false);
      return true;
    },
  });
}
