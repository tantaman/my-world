// Mounts: a horse, a turtle, an eagle and a pegasus, living wild somewhere
// in every world. You don't start with one. Word comes of where to look (a circle on
// the map, a call from far off, signs once you're close); walk up to one
// quietly and hold Z beside it until it trusts you; then it's yours to ride,
// and to whistle for wherever you are.
//
//   haunts.js   where each lives, grown from the seed; the circles on the map
//   hints.js    what you know of where they are, and when you hear more
//   taming.js   winning a wild one over
//   kinds.js    the four of them: temperaments, how they carry you, words
//   mount.js    one mount: wild, tame or ridden
//   bodies.js   what they look like and how they move
//   onMap.js    how they show on the map
//   sound.js    whinny, splash, scream, wingbeat; your whistle
//   others.js   what other people here are riding
//
// Riding, the mount carries you (Player.carrier), you sit astride it
// (Character.seat), and the tools are put away (builder.idleWhile). High up
// on the eagle, Z lets go of it and your hang glider opens (gliding); Z again
// while you glide whistles it back to catch you.
//
// Which ones are yours, where you left them and what you've heard is yours,
// not the world's (the 'mounts' domain): in a shared world each person finds
// and tames their own, as they meet their own wildlife. What you're riding
// is passed on as you ride, so they see you on it.
//
// From the console:
//   world.mounts.list()          where they are and how they're doing
//   world.mounts.tame('horse')   skip the finding and the taming
//   world.mounts.tameAll()       all four at once, each where it lives
//                                (the map's "acquire all mounts")

import * as THREE from 'three';
import { MOUNTS, REACH, NEAR, COME } from './kinds.js';
import { KINDS, STAGE, findHaunts, bearing } from './haunts.js';
import { Hints } from './hints.js';
import { Mount } from './mount.js';
import { BODIES } from './bodies.js';
import { mountLayer } from './onMap.js';
import * as pictures from './pictures.js';
import { Riders } from './others.js';
import './sound.js';
import { standHeight } from '../player/player.js';
import { SEAT_HIPS } from '../player/character.js';
import { segDist, waterSample, rand } from '../core/geom.js';
import { clamp } from '../noise.js';

// A wild one is about (and drawn) while you're within this many metres of it.
const PRESENT = 260;
// You've seen it if it's in view this close (m), or this close whatever (m).
const SIGHT = 70;
const FELT = 30;
// A wild one's call carries word of it while you're within this (m) of it,
// every so often (s).
const HEARD_FROM = 450;
const HEARD_EVERY = [45, 90];
// How long (ms) a sentence stays on the screen.
const SAY = 5200;
// A second press of Z within this long (s) of a whistle calls the next one instead.
const NEXT_CALL = 4;
// While you fly, how often (s) everyone here is told how high you are.
const TELL_EVERY = 0.25;
// Higher than this (m) over the ground on the eagle, Z lets go of it and your
// glider opens (with room to fill and clear the trees); lower, it comes in to land.
const GLIDE_FROM = 15;
// Let go of, the eagle comes down to wait about this far (m) ahead of where
// you let go of it, and this far off to the side, out of your way.
const WAIT_AHEAD = [60, 160];
const WAIT_ASIDE = 30;

// 'the horse, the turtle and the eagle', as you would say it.
const listOf = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

const _v = new THREE.Vector3();
const _o = new THREE.Vector3();
const _w = waterSample();
const _seg = { d: 0, nx: 0, nz: 0, t: 0 };
const _sphere = new THREE.Sphere();
const _pm = new THREE.Matrix4();

// The features this uses, so it is installed after them (game/features.js).
export const after = ['render', 'ui', 'world', 'player', 'audio', 'build', 'map', 'save', 'splashes', 'gliding', 'pack', 'act'];
export function installMounts(game) {
  const { scene, camera, gen, chunks, solids, player, input, hud, commands, save, sound, builder, map, splashes, peers, gliding, pack, act } = game;

  // ── Where they live, and what you know of it ──────────────────────────────
  const start = player.start;
  const haunts = findHaunts(gen, start);
  const mounts = {};
  for (const kind of KINDS) if (haunts[kind]) mounts[kind] = new Mount({ kind, def: MOUNTS[kind], haunt: haunts[kind], Body: BODIES[kind] });
  const all = Object.values(mounts);
  const hints = new Hints({ haunts, seed: gen.seed, start });

  // ── What a mount may ask of the world (see mount.js) ──────────────────────
  const frustum = new THREE.Frustum();
  const water = (x, z) => (chunks.waterAt(x, z, _w) ? Math.max(0, _w.depth) : 0);
  const trunkNear = (x, z, r) => {
    let hit = false;
    chunks.forEachCollider(x, z, (cx, cz, cr) => {
      if (Math.hypot(cx - x, cz - z) < cr + r) hit = true;
    });
    return hit;
  };
  const ctx = {
    ground: (x, z) => chunks.heightAt(x, z),
    stand: (x, z, depth) => standHeight(chunks, x, z, depth),
    water,
    pushOut(m, r) {
      chunks.forEachCollider(m.x, m.z, (cx, cz, cr) => {
        const dx = m.x - cx;
        const dz = m.z - cz;
        const d = Math.hypot(dx, dz);
        const min = cr + r;
        if (d < min && d > 1e-5) {
          m.x += (dx / d) * (min - d);
          m.z += (dz / d) * (min - d);
        }
      });
      if (!solids) return;
      solids.forEachNear(m.x, m.z, r + 1, (s) => {
        segDist(m.x, m.z, s.ax, s.az, s.bx, s.bz, _seg);
        const min = s.r + r;
        if (_seg.d >= min) return;
        const top = s.topA + (s.topB - s.topA) * _seg.t;
        if (top - chunks.heightAt(m.x, m.z) < 0.3) return; // low enough to step over
        m.x += _seg.nx * (min - _seg.d);
        m.z += _seg.nz * (min - _seg.d);
      });
    },
    inView(x, y, z, r = 1) {
      _sphere.center.set(x, y + r * 0.5, z);
      _sphere.radius = r;
      return frustum.intersectsSphere(_sphere);
    },
    // Somewhere out of sight round (x, z) that suits it. -> { x, z } or null
    place(kind, x, z, minD, maxD) {
      let fallback = null;
      for (let i = 0; i < 24; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = rand(minD, maxD);
        const px = x + Math.sin(a) * d;
        const pz = z + Math.cos(a) * d;
        const w = water(px, pz);
        if (kind === 'turtle' ? w < 0.9 : w > 0.3) continue;
        if (kind !== 'eagle' && trunkNear(px, pz, 1.2)) continue;
        if (gen.padClearance(px, pz) < 2) continue;
        fallback = fallback || { x: px, z: pz };
        if (!ctx.inView(px, chunks.heightAt(px, pz), pz, 2.5)) return { x: px, z: pz };
      }
      return fallback;
    },
    // Water deep enough to swim in, near (x, z): the nearest. -> { x, z } or null
    waterNear(x, z, reach = 30) {
      for (let r = 0; r <= reach; r += 2) {
        const n = Math.max(1, Math.round((r * Math.PI * 2) / 3));
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const px = x + Math.cos(a) * r;
          const pz = z + Math.sin(a) * r;
          if (water(px, pz) > 0.9) return { x: px, z: pz };
        }
      }
      return null;
    },
  };

  // What you sound like to a mount: where you are, how fast you're going,
  // whether your hand is out to it, and whether you're up in the air.
  const youFor = (m, holding) => {
    const p = player.pos;
    const v = player.vel;
    return { x: p.x, y: p.y, z: p.z, d: Math.hypot(m.x - p.x, m.z - p.z), speed: Math.hypot(v.x, v.z), holding, vx: v.x, vy: v.y, vz: v.z, air: !player.grounded };
  };

  // Hooves, feet, strokes and wingbeats.
  const stepSound = (m) => (x, y, z, what) => {
    if (what === 'wing') return sound.call('wingbeat', x, y, z);
    if (chunks.waterAt(x, z, _w) && _w.depth > 0.05) {
      const n = Math.round(clamp(m.speed * 3, 4, 26));
      splashes.burst(x, _w.level + 0.03, z, _w.level, n, { up: 1.2 + m.speed * 0.25, spread: 0.7 + m.speed * 0.08, vx: Math.sin(m.yaw) * m.speed * 0.4, vz: Math.cos(m.yaw) * m.speed * 0.4 });
      if (m.riding) sound.footstep('water', clamp(m.speed / 8, 0.2, 1), m.swimming ? 'swim' : 'step', _w.depth);
      return;
    }
    if (m.like === 'horse') sound.call('hoof', x, y, z, { size: clamp(m.speed / 7, 0.4, 1) });
    else sound.call('thump', x, y, z, { size: 0.35 });
  };

  // ── Riding ────────────────────────────────────────────────────────────────
  let riding = null; // the mount carrying you
  let hold = null; // ...and what you're held by while it does (player/rides.ts)
  let last = null; // the kind you rode last
  builder.idleWhile(() => riding !== null);

  function ride(m) {
    if (!m.body) m.show(scene, ctx).onStep = stepSound(m);
    gliding.stow(); // (caught in the air: off the glider and onto its back)
    const c = m.def.carrier;
    // In a boat, on a train: not from there. (Taken from you some other way
    // than by getting off, it's left where it stands.)
    const taken = player.rides.take({ by: 'mounts', what: `your ${m.def.name}`, carrier: { ...c, fly: c.fly ? { ...c.fly } : null, landing: false }, lost: () => left() });
    if (!taken) return void hud.flash(player.rides.why());
    hold = taken;
    riding = m;
    m.riding = true;
    m.caught = false;
    player.pos.set(m.x, m.y, m.z);
    if (m.flying) player.vel.set(m.vx, m.vy, m.vz);
    else player.vel.set(0, 0, 0);
    player.yaw = m.yaw;
    player.grounded = !m.flying;
    player.character.seat(m.body.seat);
    last = m.kind;
    if (m.like === 'horse') sound.call('nicker', m.x, m.y + 1.5, m.z);
    hud.flash(`on your ${m.def.name} · ${m.def.keys.replace(/<\/?b>/g, '')}`, SAY);
    save.touch();
    tell();
  }

  function getOff() {
    const m = riding;
    if (!m) return;
    // step down on its left, or wherever there's room
    const yaw = m.yaw;
    let spot = null;
    for (const a of [Math.PI / 2, -Math.PI / 2, Math.PI, 0]) {
      const r = m.body ? m.body.radius + 0.2 : 1.2;
      const x = m.x + Math.sin(yaw + a) * r;
      const z = m.z + Math.cos(yaw + a) * r;
      if (!trunkNear(x, z, 0.35)) {
        spot = { x, z };
        break;
      }
    }
    spot = spot || { x: m.x, z: m.z };
    riding = null;
    m.riding = false;
    hold.release();
    hold = null;
    player.flying = false;
    player.character.seat(null);
    player.pos.set(spot.x, player.groundAt(spot.x, spot.z), spot.z);
    player.vel.set(0, 0, 0);
    player.grounded = true;
    m.flying = false;
    m.speed = 0;
    m.settle(ctx);
    m.rest();
    save.touch();
    tell();
  }

  // No longer on it, though you never got off (see ride): it stays where it is.
  function left() {
    const m = riding;
    if (!m) return;
    riding = null;
    hold = null;
    m.riding = false;
    player.flying = false;
    player.character.seat(null);
    m.flying = false;
    m.speed = 0;
    m.settle(ctx);
    m.rest();
    save.touch();
    tell();
  }

  // High up on the eagle: let go of it, and your glider opens over you. It
  // flies on, peels off and comes down to wait for you somewhere ahead.
  function jumpOff() {
    const m = riding;
    const v = player.vel;
    const p = player.pos;
    riding = null;
    m.riding = false;
    hold.release();
    hold = null;
    player.flying = false;
    player.character.seat(null);
    player.character.root.rotation.x = 0;
    m.letGo(waitFor(p.x, p.z, player.yaw), v.x, v.y, v.z);
    gliding.open({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, yaw: player.yaw });
    calling = null;
    hud.flash(`you let go of your ${m.def.name}, and your hang glider opens · Z whistles it back to catch you`, SAY);
    save.touch();
    tell();
  }

  // Somewhere dry for an eagle you've let go of to come down and wait: out
  // ahead the way you were going, off to one side. -> { x, z }
  function waitFor(x, z, yaw) {
    const side = Math.random() < 0.5 ? 1 : -1;
    for (let i = 0; i < 8; i++) {
      const ahead = rand(...WAIT_AHEAD);
      const aside = side * WAIT_ASIDE * (1 + i * 0.5);
      const wx = x + Math.sin(yaw) * ahead + Math.cos(yaw) * aside;
      const wz = z + Math.cos(yaw) * ahead - Math.sin(yaw) * aside;
      if (water(wx, wz) < 0.3) return { x: wx, z: wz };
    }
    return { x, z };
  }

  // Whistled for while you glide: it comes to catch you, from out of sight
  // if it has to (behind you, a little higher).
  function whistleToCatch(m) {
    sound.sfx('whistle');
    const you = youFor(m, false);
    if (you.d > COME || !m.body) {
      const back = player.yaw + Math.PI + rand(-0.6, 0.6);
      const d = rand(50, 70);
      m.moveTo(you.x + Math.sin(back) * d, you.z + Math.cos(back) * d, ctx, player.yaw);
      m.y = Math.max(m.y, you.y + 8);
      m.flying = true;
      m.grounded = false;
      m.vx = you.vx;
      m.vy = 0;
      m.vz = you.vz;
      if (!m.body) m.show(scene, ctx).onStep = stepSound(m);
    }
    m.catch();
    calling = { kind: m.kind, t: time };
    hud.flash(`you whistle for your ${m.def.name}: it's coming to catch you`, 2400);
  }

  // Each frame you ride: it goes where you go, and you sit on its back.
  function carry(dt) {
    const m = riding;
    const c = player.carrier;
    if (c.landing && player.grounded) {
      getOff();
      return;
    }
    m.x = player.pos.x;
    m.y = player.pos.y;
    m.z = player.pos.z;
    m.yaw = player.yaw;
    m.speed = Math.hypot(player.vel.x, player.vel.z);
    m.turn = player.turnRate;
    m.vy = player.vel.y;
    m.grounded = player.grounded;
    m.flying = player.flying;
    m.climbing = player.climbing;
    m.swimming = player.swimming;
    m.graze = 0;
    m.alert = 0;
    m.look = 0;
    m.shy = false;
    m.pose(dt, ctx);
    const root = player.character.root;
    root.rotation.x = m.body.tilt * 0.8;
    m.body.saddle(_v);
    _o.set(0, SEAT_HIPS, 0).applyEuler(root.rotation);
    root.position.copy(_v).sub(_o);
  }

  // ── Calm, ride, get off (the act key); whistle (Z) ────────────────────────
  let held = false; // the act key is held down this frame, beside a wild one
  let doing = ''; // what Z would do here, in a word ('call'): see cue()
  let calling = null; // { kind, t } the one you last whistled for
  let time = 0;

  // ── Everyone else here ────────────────────────────────────────────────────
  // They're told what you're riding (and how high you are, flying), and you
  // see what they're riding.
  let toldAt = 0;
  let toldFlying = false;
  function tell() {
    const kind = riding ? riding.kind : null;
    toldAt = time;
    toldFlying = !!kind && player.flying;
    save.say('mount', toldFlying ? { kind, y: Math.round(player.pos.y * 10) / 10 } : { kind });
  }
  if (peers) {
    const riders = new Riders({ scene, peers, stand: ctx.stand, water });
    save.on('message', (msg) => msg.ch === 'mount' && riders.hear(msg.from, msg.body));
    // someone new: tell them what you're on
    peers.on('change', () => riding && tell());
    game.addSystem({ name: 'riders', phase: 'world', update: ({ dt }) => riders.update(dt) });
  }

  const tameOnes = () => all.filter((m) => m.tame);
  // The ones that are yours are listed in your pack, with where each is.
  const PICTURE_OF = { horse: pictures.HORSE, turtle: pictures.TURTLE, eagle: pictures.EAGLE, pegasus: pictures.PEGASUS };
  pack.have(() => tameOnes().map((m) => ({ label: `your ${m.def.name}`, note: m.riding ? 'carrying you' : bearing(player.pos.x, player.pos.z, m.x, m.z).words, icon: PICTURE_OF[m.kind] })));
  const nearest = (list, within) => {
    let best = null;
    let bd = within;
    for (const m of list) {
      const d = Math.hypot(m.x - player.pos.x, m.z - player.pos.z);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    return best;
  };
  // the wild one your hand would be out to, if any
  const wildInReach = () => {
    let best = null;
    for (const m of all) {
      if (m.tame || !m.body) continue;
      const d = Math.hypot(m.x - player.pos.x, m.z - player.pos.z);
      if (d < m.def.taming.reach + 1.5 && (!best || d < best.d)) best = { m, d };
    }
    return best ? best.m : null;
  };

  // Z: a whistle for yours, wherever it is (gliding, the eagle comes to
  // catch you); with none of your own yet, where to look for one. Getting on
  // and off, and calming a wild one, are the act key's (F), as with
  // everything at hand.
  function press() {
    if (riding) return hud.flash(input.isTouch ? '“get off” gets you down' : 'F gets you down');
    if (gliding.active) {
      const eagle = mounts.eagle;
      if (eagle && eagle.tame) {
        if (eagle.mode !== 'catch') whistleToCatch(eagle);
      } else if (tameOnes().length) whistle();
      else tellWhereToLook();
      return;
    }
    if (tameOnes().length) return whistle();
    tellWhereToLook();
  }

  // Off the one you're riding: down off it on the ground, in to land in the
  // air, and high up on the eagle, letting go of it to glide.
  function dismount() {
    if (player.flying && player.height > GLIDE_FROM && riding.kind === 'eagle') jumpOff();
    else if (player.flying) {
      player.carrier.landing = true;
      hud.flash('coming in to land');
    } else getOff();
  }
  // ...what that is called
  const dismounting = () => (player.flying && player.height > GLIDE_FROM && riding.kind === 'eagle' ? 'let go' : player.flying ? 'land' : 'get off');

  // On and off yours, and calming a wild one (held down), with the act key
  // (F), as with everything else at hand.
  act.offer({
    id: 'mount',
    at() {
      if (riding) return player.carrier && player.carrier.landing ? null : { d: 0, word: dismounting(), run: dismount, icon: PICTURE_OF[riding.kind] };
      if (gliding.active || !player.rides.free) return null;
      const mine = nearest(tameOnes(), REACH + 0.6);
      if (mine) return { d: Math.hypot(mine.x - player.pos.x, mine.z - player.pos.z), word: 'ride', run: () => ride(mine), icon: PICTURE_OF[mine.kind] };
      const wild = wildInReach();
      if (wild) return { d: Math.hypot(wild.x - player.pos.x, wild.z - player.pos.z), word: 'calm', run() {}, hold: () => (held = true), icon: PICTURE_OF[wild.kind] };
      return null;
    },
  });

  // Which of yours to call: the next one if you've just called, else the
  // turtle if you're by water, else the one you rode last.
  function choose() {
    const mine = tameOnes();
    if (calling && time - calling.t < NEXT_CALL) {
      const i = mine.findIndex((m) => m.kind === calling.kind);
      return mine[(i + 1) % mine.length];
    }
    const wet = ctx.waterNear(player.pos.x, player.pos.z, 10);
    const turtle = mine.find((m) => m.kind === 'turtle');
    if (wet && turtle) return turtle;
    const dry = mine.filter((m) => m.kind !== 'turtle');
    return dry.find((m) => m.kind === last) || dry[0] || mine[0];
  }

  function whistle() {
    const m = choose();
    sound.sfx('whistle');
    const you = youFor(m, false);
    const others = tameOnes().length > 1;
    const next = others ? ` · Z again for another` : '';
    calling = { kind: m.kind, t: time };
    if (!m.call(you, ctx)) {
      hud.flash(`you whistle, but your turtle can't reach you here: it needs water to swim to you${next}`, SAY);
      return;
    }
    // from far off, it turns up out of sight and comes the rest of the way
    if (you.d > COME || !m.body) {
      const goal = m.goal || you;
      const p = m.kind === 'turtle' ? ctx.place('turtle', goal.x, goal.z, 8, 25) || goal : ctx.place(m.kind, you.x, you.z, m.kind === 'eagle' ? 50 : 30, m.kind === 'eagle' ? 70 : 45);
      if (p) {
        m.moveTo(p.x, p.z, ctx, Math.atan2(you.x - p.x, you.z - p.z));
        if (m.kind === 'eagle') {
          m.y += 25;
          m.flying = true;
          m.grounded = false;
        }
        if (!m.body) m.show(scene, ctx).onStep = stepSound(m);
      }
    }
    m.arrived = false;
    hud.flash(`you whistle for your ${m.def.name}${next}`, 2400);
  }

  function tellWhereToLook() {
    let kind = hints.order.find((k) => hints.stage[k] > STAGE.NONE && hints.stage[k] < STAGE.SEEN && !mounts[k].tame);
    if (!kind) kind = hints.rumour();
    if (!kind) kind = hints.order.find((k) => !mounts[k].tame);
    if (!kind) return;
    say(kind, hints.stage[kind], true);
  }

  // The news about one, on the screen: now if you asked, or else as soon as
  // the screen isn't saying something else.
  const news = [];
  function say(kind, stage, now = false) {
    const d = MOUNTS[kind];
    const m = mounts[kind];
    let text;
    const far = Math.hypot(m.x - player.pos.x, m.z - player.pos.z) > 40;
    if (stage === STAGE.SEEN && now && far) text = `you saw ${d.wild} ${bearing(player.pos.x, player.pos.z, m.x, m.z).words} · it's on your map (M)`;
    else if (stage === STAGE.SEEN) text = `${d.seen} · ${d.howTo} ${input.isTouch ? '“calm”' : 'F'} beside it`;
    else if (stage === STAGE.SIGNS) text = `${d.signs} · the map (M) narrows it down`;
    else {
      const a = hints.area(kind) || m.haunt;
      text = `word is ${d.rumour}, ${bearing(player.pos.x, player.pos.z, a.x, a.z).words} · it's on your map (M)`;
    }
    if (now) hud.flash(text, SAY);
    else news.push(text);
    save.touch();
  }

  commands.add({
    id: 'mount',
    keys: ['KeyZ', 'PadX'],
    group: 'WANDER',
    help: 'Z',
    label: 'whistle for your mount · with none yet: where to look for one',
    icon: pictures.HORSESHOE,
    run: press,
    now: () => doing,
  });
  commands.describe({ group: 'WANDER', help: 'F', pad: ['PadY'], label: 'beside your mount: ride · get off · hold beside a wild one: calm it' });
  commands.describe({ group: 'WANDER', help: 'F, high on the eagle', pad: ['PadY'], label: 'let go of it and glide down · Z: it comes to catch you' });

  // While you glide, what Z does.
  gliding.cueAlso(() => {
    const eagle = mounts.eagle;
    if (!eagle || !eagle.tame) return '';
    if (eagle.mode === 'catch') return `your ${eagle.def.name} is coming`;
    return `<b>${input.isTouch ? 'call' : 'Z'}</b> call your ${eagle.def.name}`;
  });

  // ── On the map ────────────────────────────────────────────────────────────
  map.addLayer(
    mountLayer(() => {
      const out = [];
      for (const kind of hints.order) {
        const m = mounts[kind];
        const d = MOUNTS[kind];
        if (m.tame) {
          if (!m.riding) out.push({ kind, colour: d.colour, at: { x: m.x, z: m.z }, label: `your ${d.name}` });
        } else if (hints.stage[kind] === STAGE.SEEN) out.push({ kind, colour: d.colour, at: { x: m.x, z: m.z }, label: d.wild });
        else {
          const area = hints.area(kind);
          if (area) out.push({ kind, colour: d.colour, area, label: `${d.wild}, somewhere here` });
        }
      }
      return out;
    }),
  );

  // An option under the lists beside the map, for skipping the looking and
  // the winning over: all four at once, each left where it lives.
  map.addAction({
    id: 'mounts-all',
    label: 'acquire all mounts',
    title: 'the horse, the turtle, the eagle and the pegasus, without the finding and the taming',
    run: tameAll,
    enabled: () => tameOnes().length < all.length,
  });

  // ── Saving ────────────────────────────────────────────────────────────────
  // { known: { horse: 0..3, … }, tame: { horse: { x, z, yaw }, … }, riding, last }
  let ridePending = null;
  const where = (m) => ({ x: Math.round(m.x * 100) / 100, z: Math.round(m.z * 100) / 100, yaw: Math.round(m.yaw * 1000) / 1000 });
  save.register({
    id: 'mounts',
    scope: 'yours',
    collect: () => ({
      known: hints.save(),
      tame: Object.fromEntries(tameOnes().map((m) => [m.kind, where(m)])),
      riding: riding ? riding.kind : null,
      last,
    }),
    validate(raw) {
      const r = raw && typeof raw === 'object' ? raw : {};
      const tame = {};
      for (const k of KINDS) {
        const t = r.tame && r.tame[k];
        if (t && Number.isFinite(t.x) && Number.isFinite(t.z)) tame[k] = { x: t.x, z: t.z, yaw: Number.isFinite(t.yaw) ? t.yaw : 0 };
      }
      const kind = (v) => (KINDS.includes(v) ? v : null);
      return { known: r.known && typeof r.known === 'object' ? r.known : {}, tame, riding: kind(r.riding), last: kind(r.last) };
    },
    restore(data) {
      hints.load(data.known);
      for (const m of all) {
        const t = data.tame[m.kind];
        if (!t) continue;
        m.tame = true;
        m.taming.trust = 1;
        hints.won(m.kind);
        m.x = t.x;
        m.z = t.z;
        m.yaw = t.yaw;
        m.placed = false;
        m.home = { x: t.x, z: t.z, r: 4 };
        m.set(m.like === 'horse' ? 'graze' : m.like === 'turtle' ? 'bask' : 'perch', 10);
      }
      last = data.last;
      ridePending = data.riding && mounts[data.riding] && mounts[data.riding].tame ? data.riding : null;
    },
  });
  // Back on it where you left off: it's wherever you are.
  game.on('ready', () => {
    if (!ridePending) return;
    const m = mounts[ridePending];
    ridePending = null;
    m.moveTo(player.pos.x, player.pos.z, ctx, player.yaw);
    ride(m);
  });

  // ── Every frame ───────────────────────────────────────────────────────────
  const heardAt = Object.fromEntries(KINDS.map((k) => [k, rand(...HEARD_EVERY) * 0.5]));
  const seen = (kind) => {
    const m = mounts[kind];
    if (!m.body) return false;
    const d = Math.hypot(m.x - player.pos.x, m.z - player.pos.z);
    return d < FELT || (d < SIGHT && ctx.inView(m.x, m.y, m.z, 1.5));
  };
  game.addSystem({
    name: 'mounts',
    phase: 'update',
    update({ dt }) {
      time += dt;
      const hand = held;
      held = false;
      camera.updateMatrixWorld();
      _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(_pm);

      // what you've found out
      for (const n of hints.update(dt, player.pos, seen)) say(n.kind, n.stage);

      const target = riding ? null : wildInReach();
      for (const m of all) {
        const d = Math.hypot(m.x - player.pos.x, m.z - player.pos.z);
        const want = m.riding || (m.tame ? d < NEAR : d < PRESENT) || m.mode === 'come' || m.mode === 'catch';
        if (want && !m.body) m.show(scene, ctx).onStep = stepSound(m);
        else if (!want && m.body) m.hide(scene);
        if (m.riding || !m.body) continue;
        const was = m.taming.mood;
        m.update(dt, ctx, youFor(m, hand && m === target));
        if (!m.tame && m.taming.mood === 'bolt' && was !== 'bolt') {
          if (m.like === 'horse') sound.call('snort', m.x, m.y + 1.5, m.z);
          if (m.kind === 'turtle') sound.call('plunge', m.x, m.y, m.z);
          if (m.kind === 'eagle') sound.call('eagle', m.x, m.y + 1, m.z);
        }
        if (!m.tame && m.taming.trust >= 1) won(m);
        // it has caught you in the air: on its back again
        if (m.caught && !riding) {
          calling = null;
          ride(m);
          continue;
        }
        if (m.tame && m.arrived) {
          m.arrived = false;
          if (calling && calling.kind === m.kind) {
            hud.flash(`your ${m.def.name} is here · ${input.isTouch ? '“ride”' : 'F'} to get on`, 2400);
            if (m.like === 'horse') sound.call('nicker', m.x, m.y + 1.5, m.z);
            calling = null;
          }
          save.touch();
        }
      }
      // reaching out to it
      if (target && hand) player.character.play('reach', 1, true);
      if (riding) carry(dt);
      if (riding && (player.flying ? time - toldAt > TELL_EVERY : toldFlying)) tell();

      // calls from far off, while you're still looking
      for (const m of all) {
        const st = hints.stage[m.kind];
        if (m.tame || st === STAGE.NONE || st === STAGE.SEEN) continue;
        heardAt[m.kind] -= dt;
        if (heardAt[m.kind] > 0) continue;
        heardAt[m.kind] = rand(...HEARD_EVERY);
        const d = Math.hypot(m.x - player.pos.x, m.z - player.pos.z);
        if (d > HEARD_FROM) continue;
        sound.call(m.def.call, m.x, m.y + (m.kind === 'eagle' ? 20 : 1), m.z);
        news.push(`${m.def.heard}, off to the ${bearing(player.pos.x, player.pos.z, m.x, m.z).way}`);
      }
      if (news.length && !hud.showing) hud.flash(news.shift(), SAY);

      cue(target);
    },
  });

  // It's yours from now on, and stays where it is. (What is said about it is
  // the caller's: one of them wins over three at once.)
  function claim(m) {
    m.tame = true;
    m.taming.trust = 1;
    m.rest();
    hints.won(m.kind);
    last = last || m.kind;
  }

  function won(m) {
    claim(m);
    if (m.like === 'horse') sound.call('nicker', m.x, m.y + 1.5, m.z);
    if (m.kind === 'pegasus') sound.call('pegasus', m.x, m.y + 1.5, m.z, { gain: 0.6 });
    if (m.kind === 'eagle') sound.call('eagle', m.x, m.y + 1, m.z, { gain: 0.5 });
    hud.flash(`the ${m.def.name} trusts you: it's yours · ${input.isTouch ? '“ride”' : 'F'} to get on, and Z to whistle for it from anywhere`, SAY);
    save.touch();
  }

  // All of them at once, from the map, for whoever would rather not go
  // looking. Each stays where it lives, so a whistle (Z) is what brings the
  // first one to you.
  function tameAll() {
    const wild = all.filter((m) => !m.tame);
    if (!wild.length) return hud.flash(`all ${all.length} are yours already · Z whistles for one`, SAY);
    for (const m of wild) claim(m);
    save.touch();
    const names = wild.map((m) => `the ${m.def.name}`);
    hud.flash(`${listOf(names)} ${wild.length > 1 ? 'are' : 'is'} yours · Z whistles for one, wherever you are`, SAY);
  }

  // What the act key (F) would do here, said in place of the tool's prompt;
  // and what Z would do, in a word (`doing`: 'call', with a mount of your own
  // to whistle for and nothing else to say), which is what the pack lists it
  // by and a touch screen's button says.
  function cue(wild) {
    const touch = input.isTouch;
    let html = '';
    let progress = null;
    let bad = false;
    let word = '';
    const K = (w) => {
      word = w;
      return touch ? w : 'Z';
    };
    if (gliding.active) {
      // (the glider says what the keys do, Z among them: see cueAlso above)
      const eagle = mounts.eagle;
      if (eagle && eagle.tame && eagle.mode !== 'catch') K('call');
      doing = word;
      hud.cue(null, 'mounts');
      return;
    }
    // (on and off: the act key, whose button on a touch screen says so)
    const A = (w) => act.key(w);
    if (riding) {
      const d = riding.def;
      if (player.carrier.landing) html = 'coming in to land…';
      else if (player.flying && riding.kind === 'eagle' && player.height > GLIDE_FROM) html = `<b>space</b> climb · <b>shift</b> stoop · <b>${A('let go')}</b> let go and glide`;
      else if (player.flying) html = `<b>space</b> climb · <b>shift</b> stoop · <b>${A('land')}</b> land`;
      else if (riding.kind === 'turtle' && !player.swimming) html = `<b>${A('get off')}</b> get off · slow on land: find water`;
      else html = `<b>${A('get off')}</b> get off · ${d.keys}`;
    } else if (wild) {
      const d = wild.def;
      if (wild.taming.mood === 'bolt' || wild.shy) {
        html = `the ${d.name} is wary: walk up slowly`;
        bad = true;
      } else {
        html = `<b>hold ${A('calm')}</b> calm the ${d.wild.replace(/^an? /, '')}`;
        progress = wild.taming.trust > 0 ? wild.taming.trust : null;
      }
    } else {
      // (not from a boat or a train: whatever has you says what its own key does)
      const mine = player.rides.free ? nearest(tameOnes(), REACH + 0.6) : null;
      if (mine) html = `<b>${A('ride')}</b> ride your ${mine.def.name}`;
      else if (tameOnes().length) K('call');
    }
    hud.cue(html ? { html, bad, progress } : null, 'mounts');
    doing = word;
  }

  // ── From the console ──────────────────────────────────────────────────────
  game.provide('mounts', {
    haunts,
    hints,
    get riding() {
      return riding ? riding.kind : null;
    },
    list: () =>
      all.map((m) => ({
        kind: m.kind,
        tame: m.tame,
        riding: m.riding,
        mode: m.mode,
        trust: Math.round(m.taming.trust * 100) / 100,
        known: hints.stage[m.kind],
        x: Math.round(m.x),
        z: Math.round(m.z),
        dist: Math.round(Math.hypot(m.x - player.pos.x, m.z - player.pos.z)),
      })),
    // all of them at once, each left where it lives: the map's option
    tameAll: () => {
      tameAll();
      return all.map((m) => m.kind);
    },
    // skip finding and taming it: it's yours, beside you
    tame(kind) {
      const m = mounts[kind];
      if (!m) return `no ${kind} here: try ${Object.keys(mounts).join(', ')}`;
      if (!m.tame) won(m);
      const p = kind === 'turtle' ? ctx.waterNear(player.pos.x, player.pos.z) : { x: player.pos.x + Math.sin(player.yaw) * 3, z: player.pos.z + Math.cos(player.yaw) * 3 };
      if (!p) return `your ${kind} is back at its lake: it needs water to come to you`;
      m.moveTo(p.x, p.z, ctx, Math.atan2(player.pos.x - p.x, player.pos.z - p.z));
      m.rest();
      return `your ${kind} at ${Math.round(p.x)}, ${Math.round(p.z)}`;
    },
    ride(kind) {
      const m = mounts[kind];
      if (!m || !m.tame) return `no ${kind} of yours`;
      if (riding) getOff();
      m.moveTo(player.pos.x, player.pos.z, ctx, player.yaw);
      ride(m);
      return `on your ${kind}`;
    },
    getOff,
  });
}
