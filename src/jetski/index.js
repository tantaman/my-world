// Jet ski rentals: on the shore of the sea, and of lakes big enough to open a
// throttle on, there's a rental: a board shack with its name over the
// window, a dock out over the water, and a few jet skis moored alongside it.
// Walk out on the dock, climb on one, and go.
//
//   site.js     where the rentals are, grown from the seed and the land
//   kinds.js    the jet ski: its size, how you sit on it, how it carries you
//   look.js     the shack, the dock and the ski (fetched when the first is stood up)
//   others.js   other people here out on one
//   sound.js    the engine, the starter, climbing on
//   pictures.js what a ski looks like in your pack, and the map's badge
//
// Riding, the ski carries you (Player.carrier: afloat, with a keel that keeps
// it off the shallows), you sit astride it (Character.seat), and the tools
// are put away (builder.idleWhile). It's a rental: the skis belong to the
// place, so when you get off, wherever that is, the ski goes back to its
// mooring (nothing about a ski is left lying about, and nothing about one is
// saved). How many rides you've taken, the fastest you've gone and which
// rentals you've been to are yours.
//
// Nothing about the land changes for a rental: the shack stands on the
// ground as it is, the dock on posts, and the plants in the way are hidden as
// their chunk grows.
//
// From the console:
//   world.jetski.list()            the rentals found so far, nearest first
//   await world.jetski.go(id?)     to the foot of a rental's dock (the nearest, or that id)
//   world.jetski.board()           onto the nearest moored ski, or off the one you're on
//   world.jetski.ride              how it's going: how fast, which rental
//   world.jetski.record            rides taken, the fastest (m/s)

import * as THREE from 'three';
import { SKI, BOARD_REACH, DOCK_REACH, SPRAY_FROM, KMH } from './kinds.js';
import { Rentals, CELL, CLEAR, DOCK } from './site.js';
import { SkiRiders } from './others.js';
import { jetskiSound } from './sound.js';
import * as pictures from './pictures.js';
import { stepOut } from '../boats/shore.js';
import { lazy } from '../core/lazy.ts';
import { GridNearest } from '../core/nearest.js';
import { keepClear, landOf, placesOf } from '../world/claims.ts';
import { caveMouths } from '../caves/sites.js';
import { railsNear, NEAR } from '../railway/lines.js';
import { airfieldsOver } from '../airports/airports.js';
import { toWorld, toLocal, planDiscs } from '../world/frame.js';
import { VEG_STRIDE } from '../world/flora.js';
import { SEAT_HIPS } from '../player/character.js';
import { waterSample } from '../core/geom.js';
import { clamp } from '../noise.js';

const PREFETCH = 3600; // m round you within which rentals are looked for ahead of time
const SHOW = 420; // m: a rental is stood up this close...
const HIDE = 520; // ...and taken down past this
const LOOK_EVERY = 0.5; // s between looks round for rentals to stand up
const SAY = 4600; // ms a sentence stays on the screen
const SLIP = 4; // s: F again within this long slips you over the side
const MOUTH_CLEAR = 30; // m from a cave's mouth
const SPRAY_EVERY = 0.045; // s between puffs of spray
const BOB = { lift: 0.035, tip: 0.02, rate: 1.4 }; // a moored ski rocking on the water
// a jet ski cutting across a wave, on the map's badge
const GLYPH = ['.......', '....##.', '...###.', '#######', '.#####.', '#.#.#.#', '.......'];
const WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

const _w = waterSample();
const _v = new THREE.Vector3();
const _l = { x: 0, z: 0 };

// The features this uses, so it is installed after them (game/features.js):
// the places a rental keeps clear of (landmarks, towns, caves, railway,
// airports), splashes for the spray, act for F.
export const after = ['render', 'ui', 'world', 'player', 'audio', 'build', 'map', 'save', 'splashes', 'landmarks', 'towns', 'caves', 'railway', 'airports', 'act'];
export function installJetski(game) {
  const { scene, gen, chunks, grass, solids, landforms, player, input, builder, map, hud, commands, save, sound, splashes, peers, landmarks, towns, caves, railway, airports, act } = game;

  // ── Where they are ────────────────────────────────────────────────────────
  // Clear of everything there first: a real place's land, the old places,
  // towns, the mouths of caves, the railway and the airfields.
  const keepOff = keepClear([landOf(landforms), placesOf(landmarks.sites), placesOf(towns.towns), caveMouths(caves, MOUTH_CLEAR), railsNear(railway.lines, NEAR.longer), airfieldsOver(airports.airports)]);
  const rentals = new Rentals(gen, { keepOff });
  game.budget.add({ name: 'jetski', work: (ms) => rentals.pump(ms) });

  const look = lazy(() => import('./look.js'));

  // ── What's yours ──────────────────────────────────────────────────────────
  let rides = 0; // rides taken
  let fastest = 0; // m/s, the most
  const been = new Set(); // rentals you've rented from, by id
  save.register({
    id: 'jetski',
    scope: 'yours',
    local: 'marks',
    collect: () => ({ rides, fastest: Math.round(fastest * 10) / 10, been: [...been] }),
    validate: (r) => ({ rides: Math.max(0, Number(r?.rides) || 0), fastest: Math.max(0, Number(r?.fastest) || 0), been: Array.isArray(r?.been) ? r.been.filter((s) => typeof s === 'string').slice(-200) : [] }),
    restore(r) {
      rides = r.rides;
      fastest = r.fastest;
      been.clear();
      for (const id of r.been) been.add(id);
    },
  });

  // ── The land and the water ────────────────────────────────────────────────
  const world = {
    ground: (x, z) => chunks.heightAt(x, z),
    depth: (x, z) => (chunks.waterAt(x, z, _w) ? Math.max(0, _w.depth) : 0),
    surface: (x, z) => (chunks.waterAt(x, z, _w) && _w.depth > 0 ? _w.level : null),
  };
  const trunkNear = (x, z, r) => {
    let hit = false;
    chunks.forEachCollider(x, z, (cx, cz, cr) => {
      if (Math.hypot(cx - x, cz - z) < cr + r) hit = true;
    });
    return hit;
  };

  // ── The forest round a rental ─────────────────────────────────────────────
  // The trees, bushes and stones where it stands are hidden, as each chunk's
  // plants come and those already there when it's found; no grass under the
  // shack or the dock.
  const clears = []; // { x, z, r }
  const cleared = new Set(); // ids
  function clearChunk(ch) {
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
  grass.addClearing((x0, z0, x1, z1) => {
    const near = clears.filter((c) => c.x + c.r > x0 && c.x - c.r < x1 && c.z + c.r > z0 && c.z - c.r < z1);
    if (!near.length) return null;
    return (x, z) => near.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);
  });
  function claim(site) {
    if (cleared.has(site.id)) return;
    cleared.add(site.id);
    clears.push(...planDiscs(site).map((d) => ({ ...d, r: d.r + 1.2 })));
    for (const ch of chunks.chunks.values()) clearChunk(ch);
    grass.invalidate(...site.box);
  }
  // what else is built, kept off the dock and the shack
  builder.obstacles.addSource((x, z, R, out) => {
    for (const s of rentals.within(x - R - 20, z - R - 20, x + R + 20, z + R + 20, false)) {
      for (const d of planDiscs(s, 2.5)) if (Math.hypot(d.x - x, d.z - z) < R + d.r) out.push({ x: d.x, z: d.z, what: 'a jet ski rental', dig: d.r + 0.4, wall: d.r, footing: d.r + 0.5, roof: d.r });
    }
  });

  // ── Standing one up ───────────────────────────────────────────────────────
  // A stood-up rental: its shack and dock, and each of its skis moored.
  //   { site, rental, skis: [{ slot, object, out: bool, x, z, yaw, phase }] }
  const stood = new Map();
  const slotAt = (site, slot) => {
    toWorld(site, slot.x, slot.z, _l);
    return { x: _l.x, z: _l.z, yaw: site.yaw + slot.yaw };
  };
  function standUp(site) {
    const m = look.want();
    if (!m) return;
    const rental = m.buildRental({ site, ground: (x, z) => gen.height(x, z) });
    scene.add(rental.object);
    solids.set(rental, rental.solids);
    const skis = site.slots.map((slot, i) => {
      const { object } = m.buildSki();
      scene.add(object);
      const at = slotAt(site, slot);
      return { slot, object, out: false, x: at.x, z: at.z, yaw: at.yaw, phase: i * 2.1 + site.x * 0.01 };
    });
    stood.set(site.id, { site, rental, skis });
    for (const s of skis) moor(s, site, 0);
  }
  function takeDown(id) {
    const st = stood.get(id);
    if (!st || (riding && riding.st === st)) return;
    scene.remove(st.rental.object);
    solids.clear(st.rental);
    for (const s of st.skis) scene.remove(s.object);
    stood.delete(id);
  }
  // A ski on its mooring, rocking a little on the water.
  function moor(s, site, t) {
    if (s.out) return;
    const level = world.surface(s.x, s.z);
    const o = s.object;
    o.position.set(s.x, (level ?? site.level) - SKI.draft + Math.sin(t * BOB.rate + s.phase) * BOB.lift, s.z);
    o.rotation.set(Math.sin(t * BOB.rate * 0.8 + s.phase * 2) * BOB.tip, s.yaw, Math.sin(t * BOB.rate + s.phase) * BOB.tip, 'YXZ');
  }

  // ── On the map ────────────────────────────────────────────────────────────
  const places = new Map(); // site id -> its place (the map's)
  function placeOf(s) {
    let p = places.get(s.id);
    if (!p) {
      p = { id: s.id, x: s.door.x, z: s.door.z, yaw: s.door.yaw, name: s.name, kind: 'jet ski rental', note: `jet skis to rent, out on the ${s.water === 'sea' ? 'sea' : 'lake'}`, words: 'jet ski jetski rental rent water bike wave runner', glyph: GLYPH, visited: false };
      places.set(s.id, p);
    }
    p.visited = been.has(s.id);
    return p;
  }
  map.places.addSource({
    list: 'jet ski rentals',
    within: (x0, z0, x1, z1) => {
      // (asked for as far as the map shows, and filled in as they're found)
      rentals.prefetch((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2);
      return rentals.within(x0 - 40, z0 - 40, x1 + 40, z1 + 40, false).filter((s) => s.door.x >= x0 && s.door.x <= x1 && s.door.z >= z0 && s.door.z <= z1).map(placeOf);
    },
    get: (id) => {
      const s = typeof id === 'string' && id.startsWith('jetski:') ? rentals.byId(id) : null;
      return s ? placeOf(s) : null;
    },
    nearest: (x, z) =>
      new GridNearest(x, z, {
        size: CELL,
        spill: 0,
        at(i, j) {
          const s = rentals.peek(i, j);
          return s === undefined ? undefined : s ? [placeOf(s)] : [];
        },
      }),
  });

  // ── The sound of it ───────────────────────────────────────────────────────
  const heard = { ski: null };
  sound.addLayer(jetskiSound(heard));

  // ── On a ski ──────────────────────────────────────────────────────────────
  let riding = null; // { st, s (the ski), site, t, spray, top }
  let hold = null; // what you're held by while you're on it (player/rides.ts)
  let slipAt = -Infinity; // when you were told F again slips you over the side
  let time = 0;
  let sprayIn = 0;
  builder.idleWhile(() => riding !== null);

  // The nearest moored ski within reach, or null: { st, s, d }.
  function nearSki() {
    let best = null;
    for (const st of stood.values()) {
      for (const s of st.skis) {
        if (s.out) continue;
        const d = Math.hypot(player.pos.x - s.x, player.pos.z - s.z);
        if (d < BOARD_REACH + 0.8 && (!best || d < best.d) && Math.abs(player.pos.y - s.object.position.y) < 3.5) best = { st, s, d };
      }
    }
    return best;
  }

  function board({ st, s }) {
    if (riding || s.out) return false;
    if (!player.rides.free) {
      hud.flash(`${player.rides.why()}: you can’t climb onto a jet ski from here`);
      return false;
    }
    const h = player.rides.take({ by: 'jetski', what: 'the jet ski', carrier: { ...SKI.carrier }, lost: () => riding && leave() });
    if (!h) return false;
    hold = h;
    s.out = true;
    riding = { st, s, site: st.site, top: 0 };
    been.add(st.site.id);
    rides++;
    const at = slotAt(st.site, s.slot);
    player.pos.set(at.x, (world.surface(at.x, at.z) ?? st.site.level) - SKI.carrier.depth, at.z);
    player.vel.set(0, 0, 0);
    player.yaw = at.yaw;
    player.grounded = true;
    player.character.seat(SKI.pose);
    sound.sfx('jetski-board');
    sound.sfx('jetski-start', { delay: 0.35 });
    hud.flash('on the jet ski · W A S D to ride · shift for full throttle · F to get off', SAY);
    save.touch();
    tell();
    return true;
  }

  // Off it, and the ski back on its mooring.
  function leave() {
    const r = riding;
    if (!r) return;
    riding = null;
    heard.ski = null;
    if (hold) hold.release();
    hold = null;
    player.character.seat(null);
    player.character.root.rotation.x = 0;
    r.s.out = false;
    moor(r.s, r.site, time);
    save.touch();
    tell();
  }

  function dockSpot(site, x, z) {
    const l = toLocal(site, x, z, { x: 0, z: 0 });
    const hw = DOCK.w / 2;
    if (Math.abs(l.x) > hw + DOCK_REACH || l.z < DOCK.from || l.z > site.len + 3) return null;
    const lx = clamp(l.x, -hw + 0.5, hw - 0.5);
    const lz = clamp(l.z, 1, site.len - 0.6);
    return toWorld(site, lx, lz, { x: 0, z: 0 });
  }

  // F: up onto the dock if it's at hand, or onto the nearest bank, or (asked
  // twice) over the side to swim.
  function getOff() {
    if (!riding) return false;
    const { site } = riding;
    const x = player.pos.x;
    const z = player.pos.z;
    const yaw = player.yaw;
    const dock = dockSpot(site, x, z);
    const spot = dock || stepOut(world, SKI, x, z, yaw, (px, pz) => trunkNear(px, pz, 0.35));
    if (!spot && time - slipAt > SLIP) {
      slipAt = time;
      hud.flash('no bank or dock within reach · F again to slip over the side and swim', SAY);
      return false;
    }
    leave();
    const at = spot || { x: x + Math.sin(yaw + Math.PI / 2) * (SKI.beam / 2 + 0.7), z: z + Math.cos(yaw + Math.PI / 2) * (SKI.beam / 2 + 0.7) };
    // (up on the dock, standing on its planks)
    player.pos.set(at.x, dock ? player.groundAt(at.x, at.z, site.level + 1.2) : player.groundAt(at.x, at.z), at.z);
    player.vel.set(0, 0, 0);
    player.grounded = true;
    sound.sfx('jetski-board');
    if (!spot) hud.flash('over the side, into the water');
    return true;
  }

  // Each frame you're on it: it goes where you steer it, and you sit astride it.
  function carry(dt) {
    const r = riding;
    const o = r.s.object;
    const speed = Math.hypot(player.vel.x, player.vel.z);
    r.s.x = player.pos.x;
    r.s.z = player.pos.z;
    r.top = Math.max(r.top, speed);
    if (speed > fastest) fastest = speed;
    // the bow comes up as it gets up to speed, and it leans into a turn
    const trim = clamp(speed * 0.011, 0, 0.17);
    const lean = clamp(-player.turnRate * speed * 0.018, -0.4, 0.4);
    const afloat = player.swimming;
    const bob = afloat ? 1 : 0;
    o.position.set(player.pos.x, player.pos.y + SKI.carrier.depth - SKI.draft + Math.sin(time * 6) * 0.015 * bob * clamp(speed / 10, 0, 1), player.pos.z);
    o.rotation.set(-trim + Math.sin(time * 1.7) * BOB.tip * bob, player.yaw, lean, 'YXZ');
    // sit on it
    const ch = player.character;
    ch.root.rotation.x = 0;
    _v.set(0, SKI.seat.y, SKI.seat.z).applyEuler(o.rotation).add(o.position);
    ch.root.position.set(_v.x, _v.y - SEAT_HIPS, _v.z);
    // the throttle: what the engine says, and the spray it throws up
    heard.ski = { x: o.position.x, y: o.position.y + 0.4, z: o.position.z, throttle: clamp(speed / SKI.carrier.swimRun, 0, 1), running: true };
    sprayIn -= dt;
    if (afloat && speed > SPRAY_FROM && sprayIn <= 0) {
      sprayIn = SPRAY_EVERY;
      const sx = player.pos.x - Math.sin(player.yaw) * 1.4;
      const sz = player.pos.z - Math.cos(player.yaw) * 1.4;
      if (chunks.waterAt(sx, sz, _w) && _w.depth > 0) {
        const n = Math.round(clamp(speed * 0.7, 4, 22));
        splashes.burst(sx, _w.level + 0.03, sz, _w.level, n, { up: 1.2 + speed * 0.12, spread: 0.5 + speed * 0.015, vx: -player.vel.x * 0.15, vz: -player.vel.z * 0.15 });
      }
    }
  }

  // ── Getting on and off: the act key (F) ───────────────────────────────────
  act.offer({
    id: 'jetski',
    at() {
      if (riding) return { d: 0, word: 'get off', run: getOff, icon: pictures.JETSKI };
      if (!player.rides.free) return null;
      const n = nearSki();
      // (measured to the hull's side, so beside a ski it beats the tube's offer of the water beside the dock)
      return n ? { d: Math.max(0, n.d - SKI.beam), word: 'get on', run: () => board(n), icon: pictures.JETSKI } : null;
    },
  });
  commands.describe({ group: 'JET SKIS', help: 'F', pad: ['PadY'], label: 'by a moored jet ski at a rental: get on · on it: get off, onto the dock or the nearest bank' });
  commands.describe({ group: 'JET SKIS', help: 'W A S D', label: 'on a jet ski: ride (shift: full throttle)' });
  // Somewhere to ask where the nearest is: in the pack, no key of its own.
  commands.add({ id: 'jetski', group: 'JET SKIS', label: 'jet ski rental: where the nearest one is', icon: pictures.JETSKI, run: tellWhere });

  const way = (dx, dz) => WAYS[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
  // The nearest rental found so far, and where it is from here.
  function nearestKnown() {
    let best = null;
    for (const s of rentals.cells.values()) {
      if (!s) continue;
      const d = Math.hypot(s.door.x - player.pos.x, s.door.z - player.pos.z);
      if (!best || d < best.d) best = { s, d };
    }
    return best;
  }
  function tellWhere() {
    rentals.prefetch(player.pos.x, player.pos.z, PREFETCH);
    const n = nearestKnown();
    if (!n) return void hud.flash('no jet ski rentals found yet: they stand on the shore of the sea and the big lakes · they fill in on the map (M) as they are found', SAY);
    const km = n.d < 950 ? `about ${Math.max(10, Math.round(n.d / 10) * 10)} m` : `about ${(n.d / 1000).toFixed(1)} km`;
    hud.flash(`${n.s.name}: ${km} to the ${way(n.s.door.x - player.pos.x, n.s.door.z - player.pos.z)} · it’s on your map (M)`, SAY);
  }

  // What F would do here, and what's happening, said in place of the tool's prompt.
  function cue() {
    let html = '';
    if (riding) {
      const out = act.key('get off');
      const kmh = Math.round(Math.hypot(player.vel.x, player.vel.z) * KMH);
      const near = dockSpot(riding.site, player.pos.x, player.pos.z) ? 'onto the dock' : 'at the bank';
      html = player.swimming ? `<b>${kmh}</b> km/h · <b>shift</b> full throttle · <b>${out}</b> get off${near === 'onto the dock' ? ' onto the dock' : ''}` : `aground: ride out into deeper water · <b>${out}</b> get off`;
    } else if (player.rides.free) {
      const n = nearSki();
      if (n) {
        const t = builder.tgt;
        if (!t || (!t.prompt && !t.type)) html = `<b>${act.key('get on')}</b> get on the jet ski`;
      }
    }
    hud.cue(html ? { html } : null, 'jetski');
  }

  // ── Everyone else here ────────────────────────────────────────────────────
  function tell() {
    save.say('jetski', { on: riding !== null });
  }
  if (peers) {
    const riders = new SkiRiders({ scene, peers, make: () => (look.want() ? look.loaded.buildSki() : null), surface: world.surface });
    save.on('message', (msg) => msg.ch === 'jetski' && riders.hear(msg.from, msg.body));
    // someone new: tell them you're out on one
    peers.on('change', () => riding && tell());
    game.addSystem({ name: 'jetski riders', phase: 'world', update: () => riders.update() });
  }

  // ── Every frame ───────────────────────────────────────────────────────────
  let lookIn = 0;
  let prefetchIn = 0;
  game.addSystem({
    name: 'jetski',
    phase: 'update',
    update({ dt }) {
      time += dt;
      const p = player.pos;
      prefetchIn -= dt;
      if (prefetchIn <= 0) {
        prefetchIn = 2;
        rentals.prefetch(p.x, p.z, PREFETCH);
      }
      lookIn -= dt;
      if (lookIn <= 0) {
        lookIn = LOOK_EVERY;
        // the rentals found round you: kept clear of, and stood up when you're near
        for (const s of rentals.within(p.x - PREFETCH, p.z - PREFETCH, p.x + PREFETCH, p.z + PREFETCH, false)) {
          claim(s);
          if (!stood.has(s.id) && Math.hypot(s.x - p.x, s.z - p.z) < SHOW) standUp(s);
        }
        for (const [id, st] of stood) if (Math.hypot(st.site.x - p.x, st.site.z - p.z) > HIDE) takeDown(id);
      }
      for (const st of stood.values()) for (const s of st.skis) moor(s, st.site, time);
      // (moved a long way by something else, the map or R, you're already off: player/rides.ts tells leave())
      if (riding) carry(dt);
      else heard.ski = null;
      cue();
    },
  });

  // ── From the console (and the play-through) ───────────────────────────────
  const listed = () =>
    [...rentals.cells.values()]
      .filter(Boolean)
      .map((s) => ({ id: s.id, name: s.name, water: s.water, x: Math.round(s.x), z: Math.round(s.z), open: s.open, dist: Math.round(Math.hypot(s.door.x - player.pos.x, s.door.z - player.pos.z)) }))
      .sort((a, b) => a.dist - b.dist);
  game.provide('jetski', {
    rentals,
    list: listed,
    get record() {
      return { rides, fastest: Math.round(fastest * 10) / 10, been: [...been] };
    },
    get ride() {
      return riding ? { rental: riding.site.id, speed: Math.round(Math.hypot(player.vel.x, player.vel.z) * 10) / 10, top: Math.round(riding.top * 10) / 10, afloat: player.swimming } : null;
    },
    // the rental with this id, or the nearest: looked for now if it isn't known
    async find(id = null) {
      if (id) return rentals.byId(id);
      for (let r = 0; r < 4; r++) {
        const ci = Math.floor(player.pos.x / CELL);
        const cj = Math.floor(player.pos.z / CELL);
        for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) === r) rentals.cell(i, j);
        const n = nearestKnown();
        if (n) return n.s;
      }
      return null;
    },
    // to the foot of a rental's dock, and wait for it to be stood up
    async go(id = null) {
      const s = await this.find(id);
      if (!s) return null;
      await game.api.teleport(s.door.x, s.door.z, s.door.yaw);
      for (let i = 0; i < 600 && !stood.has(s.id); i++) await new Promise((r) => requestAnimationFrame(r));
      return stood.has(s.id) ? { id: s.id, x: Math.round(s.door.x), z: Math.round(s.door.z) } : null;
    },
    board() {
      if (riding) return getOff();
      const n = nearSki();
      return n ? board(n) : false;
    },
    getOff,
    where: tellWhere,
  });
}
