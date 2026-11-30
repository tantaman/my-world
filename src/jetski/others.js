// Other people out on jet skis. They say so to everyone here (save.say on the
// 'jetski' channel) as they get on and off; nothing about it is kept. While
// someone's on one it is drawn under them wherever they go, and they sit
// astride it as you do.
//
//   { on: true }   on a jet ski; { on: false } (or nothing) once they're off

import * as THREE from 'three';
import { SKI } from './kinds.js';
import { SEAT_HIPS } from '../player/character.js';
import { clamp } from '../noise.js';

const _v = new THREE.Vector3();

export class SkiRiders {
  // peers: everyone else here (player/peers.js); make(): a new ski's
  // object, or null while the module that draws it is on its way;
  // surface(x, z): where the water stands there, or null
  constructor({ scene, peers, make, surface }) {
    this.scene = scene;
    this.peers = peers;
    this.make = make;
    this.surface = surface;
    this.all = new Map(); // peer id -> { ski | null }
  }

  // What someone said about whether they're on one.
  hear(id, body) {
    const on = !!(body && body.on) && !!this.peers.get(id);
    const was = this.all.get(id);
    if (!on) {
      if (was) this.#drop(id, was);
      return;
    }
    if (!was) this.all.set(id, { ski: null });
  }

  update() {
    for (const [id, r] of this.all) {
      const p = this.peers.get(id);
      if (!p) {
        this.#drop(id, r);
        continue;
      }
      if (!r.ski) {
        r.ski = this.make();
        if (!r.ski) continue;
        this.scene.add(r.ski.object);
      }
      const o = r.ski.object;
      const water = this.surface(p.pos.x, p.pos.z);
      const y = water === null ? p.pos.y : water - SKI.draft;
      const trim = clamp(p.speed * 0.012, 0, 0.16);
      o.position.set(p.pos.x, y, p.pos.z);
      o.rotation.set(-trim, p.yaw, 0, 'YXZ');
      const ch = p.character;
      if (ch.seated !== SKI.pose) ch.seat(SKI.pose);
      ch.root.rotation.x = 0;
      _v.set(0, SKI.seat.y, SKI.seat.z).applyEuler(o.rotation).add(o.position);
      ch.root.position.set(_v.x, _v.y - SEAT_HIPS, _v.z);
    }
  }

  #drop(id, r) {
    if (r.ski) this.scene.remove(r.ski.object);
    this.all.delete(id);
    const p = this.peers.get(id);
    if (p) {
      p.character.seat(null);
      p.character.root.rotation.x = 0;
    }
  }

  clear() {
    for (const [id, r] of this.all) this.#drop(id, r);
  }
}
