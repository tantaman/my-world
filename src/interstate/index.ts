// Interstate 60: an old pull-off in the woods, a green sign, a car with the
// keys in it; and, once you drive off, a road at three in the morning that
// is on no map, with nobody much on it, that goes on for as long as you
// drive, and every so often a motel's sign by an exit, red and green in the
// rain. (Or the old road beside it: two lanes and the back country.)
//
// This plugs it into the game: where the on-ramp is, standing it up as you
// come near, getting in and driving off, the interstate's keys, what's
// yours. What the on-ramp looks like and everything on the road past it are
// fetched when you first come near (core/lazy.ts), not at the start:
//
//   site.js      where the on-ramp is, grown from the seed and the land
//   grounds.js   what the forest does for it: plants hidden, building kept round, its place on the map
//   ramp.js      (fetched) the pull-off, the sign, the car waiting
//   visit.js     (fetched) being on the road: its scene, the car, walking at a motel, the view
//     road.js      the road, grown from the seed: curves, grades, its cross-section, the land
//     places.js    what stands where along it: woods, concrete, towns, overpasses
//     exits.js     the motels, and their ramps and lots
//     ground.js    the ground's grid along the road, a stretch at a time (stream.js)
//     look.js      what it's drawn with: the ground and its paint, signs, glints, neon
//     beam.js      the headlights' pattern, and what retroreflects it
//     roadside.js  reflectors, delineators, guardrail, mileposts, signs, poles
//     trees.js, overpass.js, farlights.js, motel.js
//     drive.js     the car: steering, the box, its springs, cruise and lane keeping
//     cabin.js     the inside of it; headlights.js its lamps and mirror
//     traffic.js   the others on the road; models.js what they look like
//     sky.js, rain.js
//     sound.js     the engine, the road, the wind, the rain; radio.js the radio
//
// Nothing about the forest changes for the on-ramp: see site.js. On the
// road the hiker waits by the car's place on the pull-off, out of sight
// (player.aboard); the forest isn't drawn (game.coverWhen); the keys are the
// road's own (commands.mode); and the road is drawn through the same
// pipeline in the forest's place. What's yours (whether you've been, how
// far you've driven, where you were on the road, and on which) is saved.
//
// From the console:
//   world.interstate.site          where the on-ramp is (null until it's been found)
//   await world.interstate.go()    stand by the car (finding it now, if it hasn't been)
//   await world.interstate.drive() get in and drive off (on the road you were last on)
//   world.interstate.visit         the road, while you're on it (.car, .you, .route)
//   world.interstate.leave()       back to the woods

import * as THREE from 'three';
import type { Game } from '../game/game.ts';
import { lazy } from '../core/lazy.ts';
import { CONFIG } from '../config.js';
import { Card } from '../core/card.js';
import { toWorld, onPlan } from '../world/frame.js';
import { candidates, pickSite, clearOf, REACH, NAME, FRONT } from './site.js';
import { Grounds, SITE_NAME } from './grounds.js';
import { townName, townsAhead } from './places.js';

type Site = NonNullable<ReturnType<typeof pickSite>>;
type Visit = Awaited<ReturnType<typeof import('./visit.js').openInterstate>>;
type Mix = ReturnType<typeof import('./sound.js').createMix>;
type Built = ReturnType<typeof import('./ramp.js').buildRamp>;

// What's yours of it, kept.
interface Kept {
  been: boolean;
  visits: number;
  miles: number;
  kind: 'interstate' | 'back';
  at: number | null;       // where you were on that road (m along it), while on it
  on: boolean;             // on the road when last saved
}

interface Interstate {
  readonly site: Site | null;
  readonly visit: Visit | null;
  readonly on: boolean;
  record: Kept;
  go(): Promise<{ x: number; z: number } | null>;
  drive(kind?: 'interstate' | 'back', at?: number, night?: string): Promise<boolean>;
  leave(): Promise<void>;
}

declare module '../game/game.ts' {
  interface Services {
    interstate: Interstate;
  }
}

const MODE = 'interstate';
const SHOW = 380; // m: the on-ramp is stood up this close...
const HIDE = 520; // ...and taken down this far off
const NEAR_CAR = 3.4; // m from the driver's door: near enough to get in
const DECIDE_EVERY = 0.5; // s between asking whether everything that might be in its way has been found
const SENS = 0.0022; // radians of look a pixel of mouse
const STICK = 2.4; // radians a second of look at full stick
const MILE = 1609.344;
const WEATHER_ORDER = ['clear', 'rain', 'mist', 'clear', 'fog', 'rain', 'clear', 'mist'];

// The features this uses, so it is installed after them (game/features.js):
// what the on-ramp keeps clear of (as the gate to Dry Wells does, and that
// gate too), the act key, the sound.
export const after = ['render', 'ui', 'world', 'player', 'audio', 'build', 'map', 'save', 'act', 'towns', 'railway', 'roads', 'cars', 'hell', 'skirmish'];
export function installInterstate(game: Game) {
  const { scene, camera, pipeline, gen, chunks, grass, solids, landforms, player, input, builder, map, hud, commands, save, sound, towns, railway, roads, cars, hell, skirmish, act } = game;

  // ── Where the on-ramp is ──────────────────────────────────────────────────
  const start = player.start;
  const gateOf = () => (skirmish && skirmish.site ? skirmish.site : null);
  const keepOff = clearOf({ landforms, there: roads.there, towns: towns.towns, lines: railway.lines, roads: roads.roads, dealers: cars.dealers, hell: hell ? hell.gate : null, gate: { get x() { return gateOf()?.x ?? 1e9; }, get z() { return gateOf()?.z ?? 1e9; } } });
  const spots = candidates(gen, start);
  const ring: [number, number, number, number] = [start.x - REACH, start.z - REACH, start.x + REACH, start.z + REACH];
  let site: Site | null = null;
  let decided = false;
  function decide(): Site | null {
    if (decided) return site;
    decided = true;
    site = pickSite(start, spots, keepOff);
    grounds.settle(site);
    return site;
  }
  const ground = (x: number, z: number) => gen.height(x, z) + (chunks.heightOffset ? chunks.heightOffset(x, z) : 0);

  // ── What's yours ──────────────────────────────────────────────────────────
  const record: Kept = { been: false, visits: 0, miles: 0, kind: 'interstate', at: null, on: false };
  let resume = false; // on the road when the game was closed: back on it once it can be
  save.register({
    id: 'interstate',
    scope: 'yours',
    local: 'marks',
    collect: (): Kept => ({ ...record, on: !!visit, at: visit ? Math.round(visit.s) : record.at }),
    validate: (raw: unknown): Kept => {
      const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Kept>;
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
      return {
        been: r.been === true,
        visits: Math.floor(n(r.visits)),
        miles: n(r.miles),
        kind: r.kind === 'back' ? 'back' : 'interstate',
        at: typeof r.at === 'number' && Number.isFinite(r.at) && r.at > 0 ? r.at : null,
        on: r.on === true,
      };
    },
    restore(kept: Kept) {
      Object.assign(record, kept);
      resume = kept.on;
    },
  });

  // ── The forest round it, building round it, its place on the map ──────────
  const grounds = new Grounds({ chunks, grass, builder, map, start, reach: REACH, visited: () => record.been, decide });

  // ── Standing it up ────────────────────────────────────────────────────────
  const rampLook = lazy(() => import('./ramp.js'));
  const visitLook = lazy(() => import('./visit.js'));
  const soundLook = lazy(() => import('./sound.js'));
  let built: Built | null = null;
  let shown = false;
  function show(on: boolean) {
    if (on === shown) return;
    if (on) {
      const m = rampLook.want();
      if (!m || !site) return;
      if (!built) built = m.buildRamp(site, ground);
      scene.add(built.object);
      solids.set(built, built.solids);
    } else if (built) {
      scene.remove(built.object);
      solids.clear(built);
    }
    shown = on;
  }
  const door = () => (built ? built.door : site ? { ...toWorld(site, 0, FRONT), y: site.top } : null);

  // ── On the road ───────────────────────────────────────────────────────────
  const card = new Card({ id: 'interstate' });
  let visit: Visit | null = null;
  let mix: Mix | null = null;
  let hold: { release(): void } | null = null;
  let wasVisible = true;
  let opening = false;
  let driven = 0; // m since you came on, for the miles kept
  const ambience: { [bus: string]: number } = { ambience: 1, wildlife: 1 };
  // Where the hiker is meanwhile: by the car's place on the pull-off, out of
  // sight. (Put anywhere else, by a place picked some other way, they're off
  // the road: `lost`.)
  const aboard = {
    slack: 30,
    place(out: { x: number; y: number; z: number; yaw: number }) {
      const d = door();
      if (!d) return;
      out.x = d.x;
      out.y = d.y;
      out.z = d.z;
      out.yaw = site ? site.yaw : 0;
    },
  };

  async function drive(kind: 'interstate' | 'back' = record.kind, at: number | null = null, night: string | null = null): Promise<boolean> {
    if (visit || opening || !decide()) return false;
    if (!player.rides.free) {
      hud.flash(player.rides.why());
      return false;
    }
    opening = true;
    try {
      await card.darken(true);
      const [m] = await Promise.all([visitLook.ready(), soundLook.ready()]);
      const nights = Object.keys(m.WEATHERS);
      const weather = night ?? WEATHER_ORDER[record.visits % WEATHER_ORDER.length];
      visit = await m.openInterstate({
        seed: gen.seed, kind, at, weather: nights.includes(weather) ? weather : 'clear', lights: game.lights, renderer: pipeline.renderer,
        // (as much of a motel's look as the picture's settings ask for)
        lampShadows: CONFIG.lightShadows > 0,
        doorLamps: CONFIG.lights > 3 ? 8 : 4,
        puddleMirror: CONFIG.mirror >= 28 ? 0.5 : CONFIG.mirror > 0 ? 0.3 : 0,
      });
      hold = player.rides.take({ by: 'interstate', what: `the car on ${NAME}`, aboard, lost: () => void leave(false) });
      wasVisible = player.character.root.visible;
      player.character.root.visible = false;
      commands.mode = MODE;
      document.body.classList.add('on-interstate');
      for (const bus of Object.keys(ambience)) {
        ambience[bus] = (sound.levels as { [bus: string]: number })[bus] ?? 1;
        sound.volume(bus, 0);
      }
      const ctx = (sound as unknown as { ctx?: AudioContext }).ctx;
      if (ctx && !mix) mix = soundLook.loaded!.createMix({ seed: gen.seed, ctx, out: sound.bus('interstate').dry, vehicles: () => visit?.traffic?.vehicles ?? [] });
      if (mix) (mix as unknown as { radio: { tune(i: number): void } }).radio.tune(-1);
      record.kind = kind;
      record.been = true;
      record.visits++;
      driven = 0;
      save.touch();
      const town = townsAhead(gen.seed, visit.s, 1)[0];
      card.show({ title: kind === 'back' ? 'The old road' : `${NAME} West`, lines: [`${clockAt(0)} · ${town ? `${town.name}, ${Math.max(1, Math.round((town.s - visit.s) / MILE))} miles` : ''}`] }, 6000);
      await card.darken(false);
      hud.flash(`W S A D drive · C cruise · L high beams · R radio · V view · ${kind === 'back' ? 'N the interstate' : 'N the old road'} · F get out, stopped · B back to the woods`, 7000);
      return true;
    } finally {
      opening = false;
    }
  }

  // Back to the woods, beside the car's place (or, out=false, wherever
  // something else has put you).
  async function leave(out = true) {
    if (!visit) return;
    if (out) await card.darken(true);
    record.miles += driven / MILE;
    record.at = visit.s;
    visit.close();
    visit = null;
    commands.mode = null;
    document.body.classList.remove('on-interstate');
    for (const [bus, level] of Object.entries(ambience)) sound.volume(bus, level);
    (mix as unknown as { close?(): void } | null)?.close?.();
    mix = null;
    if (hold) hold.release();
    hold = null;
    player.character.root.visible = wasVisible;
    hud.cue(null, 'interstate');
    save.touch();
    if (out) {
      const d = door();
      if (d) player.spawn(d.x, d.z, site!.yaw + Math.PI);
      await card.darken(false);
    }
  }

  // The clock on the dash: a little before three when you come on.
  const clockAt = (seconds: number) => {
    const h = 2.75 + seconds / 3600;
    const hh = Math.floor(h) % 12 || 12;
    return `${hh}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')} a.m.`;
  };

  // ── The keys, on the road ─────────────────────────────────────────────────
  const on = () => !!visit;
  const inCar = () => !!visit && visit.you.inCar;
  commands.add({ id: 'interstate-act', keys: ['KeyF', 'PadY'], mode: 'interstate', group: 'INTERSTATE 60', label: 'get out (stopped) · get back in', run: () => void visit?.act(), now: () => (visit ? visit.word() : '') });
  commands.add({ id: 'interstate-high', keys: ['KeyL', 'PadUp'], mode: 'interstate', group: 'INTERSTATE 60', label: 'high beams', run: () => visit?.toggleHigh(), now: () => (inCar() ? 'high beams' : '') });
  commands.add({ id: 'interstate-cruise', keys: ['KeyC', 'PadA'], mode: 'interstate', group: 'INTERSTATE 60', label: 'cruise, holding its lane', run: () => {
    const c = visit?.cruise();
    if (c != null) hud.flash(c ? `cruise · ${Math.round(visit!.car.setSpeed * 2.237)} mph` : 'cruise off', 1500);
  }, now: () => (inCar() ? 'cruise' : '') });
  commands.add({ id: 'interstate-radio', keys: ['KeyR', 'PadX'], mode: 'interstate', group: 'INTERSTATE 60', label: 'the radio: the next station', run: () => (mix as unknown as { radio: { next(): void } } | null)?.radio.next(), now: () => (inCar() && mix ? 'radio' : '') });
  commands.add({ id: 'interstate-radio-off', keys: ['KeyT'], mode: 'interstate', group: 'INTERSTATE 60', label: 'the radio off', run: () => (mix as unknown as { radio: { off(): void } } | null)?.radio.off() });
  commands.add({ id: 'interstate-left', keys: ['KeyQ', 'PadLB'], mode: 'interstate', group: 'INTERSTATE 60', label: 'the signal, left', run: () => visit?.signalTo('left') });
  commands.add({ id: 'interstate-right', keys: ['KeyE', 'PadRB'], mode: 'interstate', group: 'INTERSTATE 60', label: 'the signal, right', run: () => visit?.signalTo('right') });
  commands.add({ id: 'interstate-view', keys: ['KeyV', 'PadB'], mode: 'interstate', group: 'INTERSTATE 60', label: 'the view: the driver’s seat, the hood, behind', run: () => void visit?.view() });
  commands.add({ id: 'interstate-other', keys: ['KeyN'], mode: 'interstate', group: 'INTERSTATE 60', label: 'the other road: the interstate, or the old road beside it', run: () => void other(), now: () => (on() ? (visit!.kind === 'back' ? 'the interstate' : 'the old road') : '') });
  commands.add({ id: 'interstate-leave', keys: ['KeyB', 'PadRight'], mode: 'interstate', group: 'INTERSTATE 60', label: 'back to the woods', run: () => void leave(), now: () => (on() ? 'back to the woods' : '') });
  commands.describe({ group: 'INTERSTATE 60', help: 'W A S D · mouse', pad: ['PadLS', 'PadRS'], label: 'drive and steer · on foot, walk · look round' });
  async function other() {
    if (!visit) return;
    const kind = visit.kind === 'back' ? 'interstate' : 'back';
    await leave(false);
    await drive(kind);
  }

  // At the car in the woods: F gets you in and away.
  act.offer({
    id: 'interstate',
    at: () => {
      if (visit || !shown) return null;
      const d = door();
      if (!d) return null;
      const dist = Math.hypot(player.pos.x - d.x, player.pos.z - d.z);
      return dist < NEAR_CAR ? { d: dist, word: 'drive', run: () => void drive() } : null;
    },
  });

  builder.idleWhile(on);
  game.coverWhen(on);

  // ── Each frame ────────────────────────────────────────────────────────────
  // First, the road reads the controls: you're on it, not walking about out here.
  const controls = { move: { x: 0, y: 0 }, turn: { yaw: 0, pitch: 0 }, run: false };
  // (what the road reads of the controls: player/input.js, which is JavaScript)
  const keys = input as unknown as {
    consumeLook(): { x: number; y: number };
    lookRate(): { x: number; y: number };
    moveAxes(): { x: number; y: number };
    running(): boolean;
    blocked: boolean;
  };
  let clock = 0;
  game.addSystem({
    name: 'interstate-drive',
    phase: 'input',
    update({ dt }: { dt: number }) {
      if (!visit) return;
      clock += dt;
      const looked = keys.consumeLook();
      const stick = keys.lookRate();
      const blocked = map.isOpen || keys.blocked;
      const m = blocked ? { x: 0, y: 0 } : keys.moveAxes();
      controls.move.x = m.x;
      controls.move.y = m.y;
      controls.turn.yaw = blocked ? 0 : -looked.x * SENS - stick.x * STICK * dt;
      controls.turn.pitch = blocked ? 0 : -looked.y * SENS - stick.y * STICK * dt;
      controls.run = keys.running();
      const before = visit.s;
      visit.update(dt, controls);
      driven += Math.abs(visit.s - before);
      // the radio's display: its station, or the clock when it is off
      const radio = (mix as unknown as { radio: { text: string } } | null)?.radio;
      visit.radioText = radio?.text || clockAt(clock).replace(' a.m.', '');
      (mix as unknown as { update(dt: number, car: unknown, o: object): void } | null)?.update(dt, visit.car, { blink: visit.blink, rain: visit.weather.rain, wet: visit.weather.wet });
      // At a motel: its name, as you pull in.
      const motel = visit.motelHere();
      hud.cue(motel ? { html: `${motel.name.name} ${motel.name.kind}${motel.vacancy ? ' · vacancy' : ' · no vacancy'}${visit.you.inCar ? ` · ${(act as unknown as { key(w: string): string }).key('get out')} to get out, stopped` : ''}` } : null, 'interstate');
    },
  });

  let decideIn = 0;
  game.addSystem({
    name: 'interstate',
    phase: 'world',
    update({ dt }: { dt: number }) {
      if (!decided && (decideIn -= dt) <= 0) {
        decideIn = DECIDE_EVERY;
        if (keepOff.ready!(...ring)) decide();
      }
      if (!site) return;
      const p = game.focus;
      const d = Math.hypot(site.x - p.x, site.z - p.z);
      if (d < SHOW || resume) show(true);
      else if (d > HIDE && !visit) show(false);
      // Closed while on the road: back on it, where you were, once it can be.
      if (resume && shown && !visit && !opening) {
        resume = false;
        void drive(record.kind, record.at);
      }
      if (!visit && shown && Math.hypot(player.pos.x - door()!.x, player.pos.z - door()!.z) < 9 && onPlan(site, player.pos.x, player.pos.z, 2, site.cleared))
        hud.cue({ html: `${SITE_NAME} · a car with the keys in it` }, 'interstate');
      else if (!visit) hud.cue(null, 'interstate');
    },
  });

  game.addSystem({
    name: 'interstate-view',
    phase: 'render',
    update() {
      if (!visit || map.isOpen) return;
      visit.draw(pipeline, camera.aspect);
    },
  });

  // ── From the console ──────────────────────────────────────────────────────
  game.provide('interstate', {
    get site() {
      return site;
    },
    get visit() {
      return visit;
    },
    get on() {
      return !!visit;
    },
    record,
    // stand on the pull-off by the car's door (it, and the road past it, fetched first)
    async go() {
      if (!decide()) return null;
      await rampLook.ready();
      show(true);
      const d = door()!;
      player.spawn(d.x, d.z, site!.yaw + Math.PI);
      return { x: d.x, z: d.z };
    },
    drive: (kind?: 'interstate' | 'back', at?: number, night?: string) => drive(kind, at ?? null, night ?? null),
    leave: () => leave(),
  });
  void THREE;
  void townName;
}
