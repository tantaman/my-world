// A whale: its body (whaleModel.js) driven by its mind (behaviour.js).
//
//   const whale = new Whale('humpback', seed, { x, z, yaw }, ctx);
//   scene.add(whale.object);          // the caller adds it (a Pod does)
//   whale.update(dt, ctx);            // every frame
//
// What ctx must give is at the top of behaviour.js: surface(x, z), floor(x, z),
// boat, emit(event). The object is placed in the world (its position is the
// whale's, in metres) and everything of its shape is within a body's length of
// that, so it is safe far from the origin (render/origin.js).

import * as THREE from 'three';
import { Brain, JOINTS, SHOAL } from './behaviour.js';
import { buildWhale } from './whaleModel.js';
import { SPECIES, speciesFor, KINDS } from './species.js';
import { mulberry32, lerp } from '../noise.js';

export { SPECIES, speciesFor, KINDS, buildWhale, SHOAL };

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _prev = new THREE.Quaternion();

// Past this deep (m) it can't be seen from the surface, and isn't drawn.
const UNSEEN = 38;

export class Whale {
  // opts: x, z, yaw, length (m; else from the species by the seed), scale
  // (of that: a calf's), start ('up' | 'deep' | 'log') and `in` (s), escort (a
  // calf's mother, a Whale)
  constructor(kind, seed, opts = {}, ctx = null) {
    const sp = SPECIES[kind];
    const rnd = mulberry32((seed >>> 0) ^ 0x9e3779b9);
    const length = (opts.length ?? lerp(sp.length[0], sp.length[1], rnd())) * (opts.scale ?? 1);
    this.kind = kind;
    this.seed = seed;
    this.length = length;
    this.calf = !!opts.escort || (opts.scale ?? 1) < 0.8;
    this.brain = new Brain(kind, seed, { x: opts.x, z: opts.z, yaw: opts.yaw, length, start: opts.start, in: opts.in, escort: opts.escort ? opts.escort.brain : null });
    this.brain.owner = this;
    this.model = buildWhale(kind, seed, length);
    this.object = this.model.object;
    this.object.userData.whale = this;
    this.mother = opts.escort || null;
    this.pose();
  }

  get x() {
    return this.brain.x;
  }
  get y() {
    return this.brain.y;
  }
  get z() {
    return this.brain.z;
  }
  get yaw() {
    return this.brain.yaw;
  }
  get state() {
    return this.brain.state;
  }
  // Whether it is up where a boat could see it (in a series, or doing something).
  get surfaced() {
    return this.brain.surfaced;
  }
  // Whether any of it is out of the water just now.
  get up() {
    return this.brain.up;
  }
  get gone() {
    return this.brain.gone;
  }
  get speed() {
    return this.brain.speed;
  }
  get name() {
    return SPECIES[this.kind].name;
  }

  update(dt, ctx) {
    this.brain.update(dt, ctx);
    this.pose();
  }

  // Put the bones where the brain says.
  pose() {
    const b = this.brain;
    const sh = b.shape;
    const m = this.model;
    const obj = this.object;
    obj.position.set(b.x, b.y, b.z);
    obj.rotation.y = b.yaw;
    obj.visible = !b.gone && b.dep < UNSEEN;
    if (!obj.visible) return;
    const spine = m.spine;
    spine[0].position.set(sh.pos[0], sh.pos[1], sh.pos[2]);
    _prev.identity();
    for (let j = 0; j < JOINTS; j++) {
      _e.set(-sh.pitch[j], sh.yaw[j], sh.roll, 'YXZ');
      _q.setFromEuler(_e);
      spine[j].quaternion.copy(_prev).invert().multiply(_q);
      _prev.copy(_q);
    }
    const ch = b.ch;
    const wig = Math.sin(b.age * 1.7 + this.seed) * 0.05;
    _e.set(0, -ch.sweepL, ch.flipL + wig, 'ZYX');
    m.flipperL.quaternion.setFromEuler(_e);
    _e.set(0, ch.sweepR, -(ch.flipR - wig), 'ZYX');
    m.flipperR.quaternion.setFromEuler(_e);
  }

  dispose() {
    this.model.dispose();
    if (this.object.parent) this.object.parent.remove(this.object);
  }
}
