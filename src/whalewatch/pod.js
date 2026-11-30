// A pod: the whales you are watching, together. One animal or several, each
// with a mind of its own (behaviour.js), kept to the same stretch of sea: the
// pod has a centre that drifts slowly along a heading and turns, and every
// whale comes up again somewhere near it, so there is always something to
// see within a couple of hundred metres.
//
//   const pod = new Pod({ kind: 'humpback', count: 2, seed, x, z, heading, calf: true }, ctx);
//   // each frame:
//   pod.update(dt, ctx);
//   pod.near(boat.x, boat.z);      // the nearest whale that is up, or null
//   pod.force('breach');           // ask for a moment
//   pod.leave();                   // swim off; pod.gone says when none is left up
//   pod.dispose();
//
// ctx is what a Whale takes (surface, floor, boat, emit), and may have a
// `scene`: the pod's `group` (a Group at the origin that holds its whales,
// whose positions are in the world) is added to it, and taken out on dispose.
// Without a scene, add `pod.group` yourself.
//
// Things the pod makes sure of:
//   - at the start one animal is already coming up (in a few seconds), and the
//     rest are staggered, so the first minute has something in it;
//   - if nothing has been up for QUIET seconds, the whale due next is hurried;
//   - orcas share a plan, so they come up, roll and go down together; a calf
//     stays at its mother's side and does as she does.

import * as THREE from 'three';
import { Whale } from './whales.js';
import { SPECIES } from './species.js';
import { mulberry32, clamp, lerp } from '../noise.js';

const TAU = Math.PI * 2;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// s: how long nothing may be up before the pod hurries the next whale
const QUIET = { humpback: 42, gray: 42, blue: 50, minke: 36, orca: 36 };
// m: how far the pod looks ahead for shoals, and the least water it likes
const LOOK = 160;
const DEEP_ENOUGH = 35;
// A calf is this much of its mother's length.
const CALF = [0.42, 0.52];

export class Pod {
  // opts: kind, count (animals, a calf counted), seed, x, z (m), heading (rad),
  // calf (whether one of them is a calf), length (m, of the biggest, if you
  // want to say)
  constructor(opts, ctx = {}) {
    const kind = opts.kind;
    const sp = SPECIES[kind];
    this.kind = kind;
    this.sp = sp;
    this.seed = opts.seed >>> 0 || 1;
    const rnd = mulberry32(this.seed ^ 0x51ed270b);
    this.rnd = rnd;
    let count = opts.count ?? Math.round(sp.group[0] + rnd() * (sp.group[1] - sp.group[0]));
    const calf = !!opts.calf && sp.calves;
    if (calf) count = Math.max(2, count);
    this.count = Math.max(1, count);
    this.lone = this.count === 1;
    this.center = { x: opts.x ?? 0, z: opts.z ?? 0 };
    // it travels slowly, and turns
    const mean = (sp.speed[0] + sp.speed[1]) / 2;
    this.drift = { heading: opts.heading ?? rnd() * TAU, speed: mean * (sp.sync ? 0.7 : 0.45) };
    this.radius = clamp(55 + this.count * 14, 60, 120);
    this.group = new THREE.Group();
    this.group.name = `pod-${kind}`;
    this.whales = [];
    this.t = 0;
    this.quiet = 0;
    this.leaving = false;
    this.gone = false;
    this.plans = new Map();
    this.scene = ctx.scene || null;
    this.turnTo = null;
    this.look = 0;

    // the whales: adults first, the calf with its mother
    const adults = calf ? this.count - 1 : this.count;
    for (let i = 0; i < adults; i++) this.addWhale(i, ctx, null);
    if (calf) this.addWhale(adults, ctx, this.whales[0]);

    const lengths = this.whales.map((w) => w.length);
    this.summary = Object.freeze({
      kind,
      count: this.count,
      biggest: Math.round(Math.max(...lengths) * 10) / 10,
      name: sp.name,
      calf,
    });
    if (this.scene) this.scene.add(this.group);
  }

  // The same plan for the whole pod for bout i, for kinds that move as one: how many rolls,
  // how long down, how long between rolls.
  plan(i) {
    let p = this.plans.get(i);
    if (!p) {
      const r = mulberry32((this.seed * 31 + i * 7919 + 17) >>> 0);
      const sp = this.sp;
      p = {
        arcs: Math.round(sp.arcs[0] + r() * (sp.arcs[1] - sp.arcs[0])),
        down: sp.down[0] + r() * (sp.down[1] - sp.down[0]),
        gap: sp.gap[0] + r() * (sp.gap[1] - sp.gap[0]),
      };
      this.plans.set(i, p);
    }
    return p;
  }

  addWhale(i, ctx, mother) {
    const sp = this.sp;
    const rnd = this.rnd;
    const isCalf = !!mother;
    const water = (x, z) => (ctx.surface && ctx.floor ? ctx.surface(x, z) - ctx.floor(x, z) : 1000);
    // a loose group round the centre, in water they can go in
    let x = this.center.x;
    let z = this.center.z;
    if (i > 0 && !isCalf) {
      for (let k = 0; k < 8; k++) {
        const a = rnd() * TAU;
        const d = 14 + rnd() * 24;
        const px = this.center.x + Math.sin(a) * d;
        const pz = this.center.z + Math.cos(a) * d;
        if (water(px, pz) > 25) {
          x = px;
          z = pz;
          break;
        }
      }
    }
    // who is up first: the lead is about to be; orcas all together; the others in a while
    let start = 'up';
    let wait = 0.8;
    if (sp.sync) wait = 0.8 + i * 0.12 + rnd() * 0.5;
    else if (i > 0 && !isCalf) {
      start = rnd() < 0.5 ? 'deep' : 'up';
      wait = start === 'deep' ? 6 + rnd() * 35 : 5 + rnd() * 20;
    }
    if (isCalf) {
      start = mother.brain.state === 'deep' ? 'deep' : 'up';
      wait = 0.5;
    }
    const seed = (this.seed * 7 + i * 104729 + 3) >>> 0;
    const whale = new Whale(
      this.kind,
      seed,
      {
        x,
        z,
        yaw: this.drift.heading + (rnd() - 0.5) * 0.5,
        length: this.lengthFor(i, isCalf, mother),
        start,
        in: wait,
        escort: mother,
      },
      ctx,
    );
    whale.brain.pod = this;
    whale.pod = this;
    this.whales.push(whale);
    this.group.add(whale.object);
    return whale;
  }

  lengthFor(i, isCalf, mother) {
    const sp = this.sp;
    if (isCalf) return mother.length * lerp(CALF[0], CALF[1], this.rnd());
    // the first is a big one, the rest a little smaller
    const t = i === 0 ? 0.55 + this.rnd() * 0.45 : this.rnd() * 0.85;
    return lerp(sp.length[0], sp.length[1], t);
  }

  // Whether any is up where a boat could see it.
  get anyUp() {
    return this.whales.some((w) => w.surfaced && !w.gone);
  }

  // The whales that are still about.
  get alive() {
    return this.whales.filter((w) => !w.gone);
  }

  get heading() {
    return this.drift.heading;
  }

  update(dt, ctx) {
    dt = Math.min(dt, 0.25);
    this.t += dt;
    this.ctxLast = ctx;
    this.steerCentre(dt, ctx);
    for (const w of this.whales) w.update(dt, ctx);
    if (this.leaving) {
      if (this.whales.every((w) => w.gone)) this.gone = true;
      return;
    }
    // always something to see: if nothing has been up for a while, hurry the next one
    if (this.anyUp) this.quiet = 0;
    else {
      this.quiet += dt;
      if (this.quiet > (QUIET[this.kind] ?? 40)) {
        let next = null;
        for (const w of this.whales) {
          if (w.brain.escort || w.gone || w.brain.state !== 'deep') continue;
          if (!next || w.brain.remaining < next.brain.remaining) next = w;
        }
        if (next) next.brain.hurry(2 + this.rnd() * 3);
        this.quiet = QUIET[this.kind] * 0.75;
      }
    }
    // a calf with no mother left is on its own
    for (const w of this.whales) if (w.brain.escort && w.brain.escort.gone) w.brain.leave();
  }

  // The centre travels along the pod's heading, turning slowly, and away from
  // water that is too shallow.
  steerCentre(dt, ctx) {
    const d = this.drift;
    const c = this.center;
    this.look -= dt;
    if (ctx.surface && ctx.floor && this.look <= 0) {
      this.look = 0.6;
      const water = (a, r) => ctx.surface(c.x + Math.sin(a) * r, c.z + Math.cos(a) * r) - ctx.floor(c.x + Math.sin(a) * r, c.z + Math.cos(a) * r);
      const ok = (a) => water(a, LOOK) > DEEP_ENOUGH && water(a, LOOK * 0.5) > DEEP_ENOUGH;
      this.turnTo = null;
      if (!ok(d.heading)) {
        // the way round the nearest to where it was going
        let best = d.heading + Math.PI;
        for (const off of [0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3]) {
          if (ok(d.heading + off)) {
            best = d.heading + off;
            break;
          }
        }
        this.turnTo = best;
      }
    }
    if (this.turnTo !== null) d.heading += clamp(wrap(this.turnTo - d.heading), -0.1, 0.1) * Math.min(1, dt * 1.2);
    else d.heading += (this.rnd() - 0.5) * 0.05 * dt;
    // a leaving pod makes way
    const speed = this.leaving ? d.speed * 2 : d.speed;
    c.x += Math.sin(d.heading) * speed * dt;
    c.z += Math.cos(d.heading) * speed * dt;
  }

  // The whale nearest (x, z) that is up, or null.
  near(x, z) {
    let best = null;
    let bd = Infinity;
    for (const w of this.whales) {
      if (!w.surfaced || w.gone) continue;
      const d = Math.hypot(w.x - x, w.z - z);
      if (d < bd) {
        bd = d;
        best = w;
      }
    }
    return best;
  }

  // Ask for a moment: 'breach' | 'slap' | 'pec' | 'spyhop' | 'fluke'. `near`
  // ({ x, z, min, max }) is where to do it in sight of (the boat, if there is
  // one). -> the whale that will do it, or null.
  force(what, near = null) {
    if (this.leaving) return null;
    const boat = this.ctxLast && this.ctxLast.boat;
    const ref = near || boat;
    let best = null;
    let bs = -1e9;
    for (const w of this.whales) {
      const b = w.brain;
      if (w.gone || b.escort || b.pending) continue;
      let s = 0;
      // the biggest, and one that can do it quickest: up and between rolls, or already deep
      s += w.length * 0.1;
      if (b.state === 'deep') s += what === 'breach' ? 6 : 2;
      else if (b.state === 'travel' && b.sub === 'gap') s += 5;
      else if (b.state === 'logging') s += 5;
      else if (b.state === 'travel') s += 3;
      if (what === 'breach' && b.state === 'rise') s += 1;
      if (ref) s -= Math.hypot(w.x - ref.x, w.z - ref.z) * 0.01;
      if (s > bs) {
        bs = s;
        best = w;
      }
    }
    if (!best) return null;
    best.brain.cue(what, near);
    return best;
  }

  // Swim off and dive for good. `pod.gone` is true when none is left.
  leave() {
    this.leaving = true;
    for (const w of this.whales) w.brain.leave();
  }

  dispose() {
    for (const w of this.whales) w.dispose();
    this.whales.length = 0;
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
