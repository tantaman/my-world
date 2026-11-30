// Dive spots: a wreck, a drowned stand of timber, the pilings of a wharf, a
// rock reef or ruins on the bed of a deep lake or the sea, each with a name,
// on the map, and a buoy with a dive flag on the water over it to swim out
// to. Where they are is grown from the seed (sites.js); what they look like
// is in look.js, fetched when the first is about to be stood up. Diving is
// the hiker's and what's down there is src/underwater/'s: this puts
// somewhere to go in it.
//
//   - a spot is stood up as you come within SHOW of it and taken down again
//     past HIDE, one a frame
//   - it's a place on the map: look it up, track it; paler once you've dived it
//   - building keeps off it
//
// From the console:
//   world.divesites.near()            the spots near you, nearest first
//   world.divesites.sites.cell(i, j)  the spot in a square, or null

import type { Game } from '../game/game.ts';
import * as THREE from 'three';
import { DiveSites, DIVE, NOTES, clearRadius } from './sites.js';
import { lazy } from '../core/lazy.ts';
import { isNotYet } from '../core/notYet.ts';
import { GridNearest } from '../core/nearest.js';

declare module '../game/game.ts' {
  interface Services {
    divesites: unknown;
  }
}

const SHOW = 300; // m: spots this close are stood up in the world...
const HIDE = 380; // ...and taken down again past this
const LOOK_EVERY = 0.5; // s between looks round for squares to look over
const KNOWN = 1600; // m round you whose squares are looked over, for the map and for standing up
const RETRY = 1.5; // s before a square whose land hadn't come is looked at again
const ARRIVE = 24; // m from a spot (across), under the water, that you've dived it
const BOB = 0.05; // m the buoy rides up and down
// A faint light over each spot, so it can be made out in the gloom: cold, as
// what's left of daylight is at depth. Pool light (render/lights.js).
const GLOW = { color: [0.45, 0.7, 0.85], power: 60, range: 32, decay: 1.6, height: 6 }; // candela, m, m above the bed
// A diver-down flag.
const GLYPH = ['#......', '###....', '#####..', '####...', '#......', '#......', '#......'];

// The features this uses, so it is installed after them (game/features.js).
export const after = ['render', 'ui', 'world', 'player', 'build', 'map', 'underwater'];
export function installDivesites(game: Game) {
  const { scene, gen, chunks, landforms, player, builder, map, hud, save, lights, underwater } = game;
  const sites = new DiveSites(gen, { keepOff: (x0: number, z0: number, x1: number, z1: number) => !!landforms.reaches(x0, z0, x1, z1) });
  const ground = (x: number, z: number) => gen.height(x, z) + (chunks.heightOffset ? chunks.heightOffset(x, z) : 0);

  // ── Looking the squares over ──────────────────────────────────────────────
  // One a frame, so walking about never stutters; a square whose land hasn't
  // come yet is put off a little (core/notYet.ts).
  const wanted = new Set<string>(); // "i:j", asked for and not yet looked over
  const later: { at: number; key: string }[] = [];
  let clock = 0;
  const known = (i: number, j: number) => {
    const s = sites.known(i, j);
    if (s === undefined) wanted.add(`${i}:${j}`);
    return s;
  };
  function lookOne() {
    const first = wanted.values().next();
    if (first.done) return;
    wanted.delete(first.value);
    const [i, j] = first.value.split(':').map(Number);
    try {
      sites.cell(i, j);
    } catch (err) {
      if (!isNotYet(err)) throw err;
      later.push({ at: clock + RETRY, key: first.value });
    }
  }

  // ── Nothing grows on it ───────────────────────────────────────────────────
  // The weed and kelp that grow everywhere on the bed keep off a spot, so it
  // can be seen. A square not looked over yet is asked for, and the weed waits.
  underwater.keepClear((x: number, z: number) => {
    const [i, j] = DiveSites.square(x, z);
    const s = known(i, j);
    if (s === undefined) return undefined;
    return !!s && Math.hypot(x - s.x, z - s.z) < clearRadius(s);
  });

  // ── Standing them up and taking them down ─────────────────────────────────
  // What they're made of comes when the first is about to be stood up.
  const look = lazy(() => import('./look.js'));
  const shown = new Map<string, any>(); // id -> { spot, object, buoy }
  const buoyAt = (s: any) => new THREE.Vector3(s.x, s.level + 0.1, s.z);
  // A spot waits for the models it is made from (they come when it is first
  // wanted), but not for ever: where one won't come, it's built from what code
  // can make (render/models.ts).
  const WAIT = 8; // s
  const waiting = new Map<string, number>();
  function show(s: any): boolean {
    const m = look.want();
    if (!m) return false;
    const since = waiting.get(s.id) ?? clock;
    waiting.set(s.id, since);
    const here = m.needs(s).map((h: any) => !!h.want());
    if (!here.every(Boolean) && clock - since < WAIT) return false;
    waiting.delete(s.id);
    const built = m.buildSpot(s, (dx: number, dz: number) => ground(s.x + dx, s.z + dz) - s.bed);
    built.object.position.set(s.x, s.bed, s.z);
    built.buoy.object.position.copy(buoyAt(s));
    scene.add(built.object, built.buoy.object);
    const light = lights.add(scene, { x: s.x, y: s.bed + GLOW.height, z: s.z, color: GLOW.color, power: GLOW.power, range: GLOW.range, decay: GLOW.decay, shadow: false });
    shown.set(s.id, { spot: s, light, ...built });
    return true;
  }
  function hide(e: any) {
    scene.remove(e.object, e.buoy.object);
    lights.remove(e.light);
    look.loaded?.disposeSpot(e);
    shown.delete(e.spot.id);
  }

  // ── Building keeps off ────────────────────────────────────────────────────
  builder.obstacles.addSource(
    (x: number, z: number, R: number, out: any[]) => {
      for (const s of sites.within(x - R - 20, z - R - 20, x + R + 20, z + R + 20)) {
        if (Math.hypot(s.x - x, s.z - z) < R + 12) out.push({ x: s.x, z: s.z, what: 'a dive spot', dig: 10, wall: 10, footing: 10, roof: 10, grown: true });
      }
    },
    { grown: true },
  );

  // ── Having been ───────────────────────────────────────────────────────────
  const visited = new Set<string>();
  save.register({
    id: 'divesites',
    scope: 'yours',
    local: 'marks',
    collect: () => [...visited],
    validate: (raw: unknown) => (Array.isArray(raw) ? raw.filter((id) => typeof id === 'string') : []),
    restore(list: string[]) {
      visited.clear();
      for (const id of list) visited.add(id);
    },
  });
  const reached = new Set<string>(); // ...and the ones you've reached since the page opened
  function arrive(s: any) {
    reached.add(s.id);
    // the tracker says so itself when this is where you were heading
    const marks = (game as any).marks;
    if (!marks || marks.tracked !== s.id) hud.flash(`${s.name}`);
    if (!visited.has(s.id)) {
      visited.add(s.id);
      save.touch();
    }
  }

  // ── On the map ────────────────────────────────────────────────────────────
  const places = new Map<string, any>();
  function asPlace(s: any) {
    let p = places.get(s.id);
    if (p && p.visited === visited.has(s.id)) return p;
    p = { id: s.id, x: s.x, z: s.z, name: s.name, kind: 'dive spot', note: `${NOTES[s.kind as keyof typeof NOTES](s)} Swim out to the buoy, and go down.`, glyph: GLYPH, visited: visited.has(s.id) };
    places.set(s.id, p);
    return p;
  }
  map.places.addSource({
    // only what has been looked over already: the map fills in as more is
    within: (x0: number, z0: number, x1: number, z1: number) => sites.within(x0, z0, x1, z1).map(asPlace),
    get(id: string) {
      const s = sites.byId(id);
      return s ? asPlace(s) : null;
    },
    list: 'dive spots',
    nearest: (x: number, z: number) =>
      new GridNearest(x, z, {
        size: DIVE.cell,
        at(i: number, j: number) {
          const s = known(i, j);
          return s === undefined ? undefined : s ? [asPlace(s)] : [];
        },
      }),
  });

  // ── Each frame ────────────────────────────────────────────────────────────
  let lookIn = 0;
  let queue: any[] = [];
  game.addSystem({
    name: 'divesites',
    phase: 'world',
    update({ dt, now }: { dt: number; now: number }) {
      clock += dt;
      while (later.length && later[0].at <= clock) wanted.add(later.shift()!.key);
      lookOne();
      const at = game.focus;
      lookIn -= dt;
      if (lookIn <= 0) {
        lookIn = LOOK_EVERY;
        // the squares round you, nearest first
        const C = DIVE.cell;
        const r = Math.ceil(KNOWN / C);
        const [ci, cj] = DiveSites.square(at.x, at.z);
        const list: [number, number][] = [];
        for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) if (sites.known(i, j) === undefined) list.push([i, j]);
        list.sort((a, b) => Math.hypot((a[0] + 0.5) * C - at.x, (a[1] + 0.5) * C - at.z) - Math.hypot((b[0] + 0.5) * C - at.x, (b[1] + 0.5) * C - at.z));
        for (const [i, j] of list.slice(0, 12)) wanted.add(`${i}:${j}`);
        queue = sites
          .within(at.x - SHOW, at.z - SHOW, at.x + SHOW, at.z + SHOW)
          .filter((s: any) => !shown.has(s.id) && Math.hypot(s.x - at.x, s.z - at.z) < SHOW)
          .sort((a: any, b: any) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
        for (const e of [...shown.values()]) if (Math.hypot(e.spot.x - at.x, e.spot.z - at.z) > HIDE) hide(e);
      }
      // one a frame
      if (queue.length && show(queue[0])) queue.shift();

      const t = now / 1000;
      const p = player.pos;
      for (const e of shown.values()) {
        const s = e.spot;
        e.buoy.object.position.y = s.level + 0.1 + Math.sin(t * 1.2 + s.seed) * BOB;
        e.buoy.object.rotation.z = Math.sin(t * 0.8 + s.seed) * 0.05;
        if (!reached.has(s.id) && player.submerged && Math.hypot(s.x - p.x, s.z - p.z) < ARRIVE) arrive(s);
      }
    },
  });

  // From the console.
  game.provide('divesites', {
    sites,
    shown,
    visited,
    // the spots looked over within r of you, nearest first
    near(r = 1600) {
      const { x, z } = player.pos;
      return sites
        .within(x - r, z - r, x + r, z + r)
        .map((s: any) => ({ id: s.id, kind: s.kind, name: s.name, salt: s.salt, depth: Math.round(s.depth), x: Math.round(s.x), z: Math.round(s.z), dist: Math.round(Math.hypot(s.x - x, s.z - z)), visited: visited.has(s.id) }))
        .sort((a: any, b: any) => a.dist - b.dist);
    },
  });
}
