// The world is grown a stretch at a time, ahead of the car, and let go
// behind it. A stretch (a chunk) is CHUNK metres of road; for each, every
// part that lives along the road (the ground, the trees, the roadside, the
// signs) is asked to build what stands there:
//
//   stream.add({ name, build(k, ctx) → { objects, anchor?, dispose? } })
//
// `objects` are placed in the scene at their anchor's world position (the
// origin taken off; world/origin.js) and moved when the origin jumps. Only
// a stretch or two is built a frame, nearest first, so driving never waits
// on more than that.
import * as THREE from 'three';
import { CHUNK } from './ground.js';

export const AHEAD = 2300;        // m of road kept built ahead of the car
export const BEHIND = 500;        // m kept behind it (the mirror, and turning round)
const PER_FRAME = 1;              // stretches built a frame once driving

export function createStream({ scene, origin, route }) {
  const parts = [];
  const chunks = new Map();       // k → { group, made: [{ dispose }] }
  const root = new THREE.Group();
  root.name = 'stream';
  scene.add(root);

  origin.onRebase((dx, dz) => {
    for (const c of chunks.values()) {
      c.group.position.x -= dx;
      c.group.position.z -= dz;
    }
  });

  function build(k) {
    const group = new THREE.Group();
    group.name = `chunk ${k}`;
    const f = route.frame(k * CHUNK);
    // Every part's objects are relative to the chunk's anchor: the centreline at its start.
    group.position.set(f.x - origin.x, 0, f.z - origin.z);
    const anchor = { x: f.x, z: f.z };
    const made = [];
    for (const p of parts) {
      const out = p.build(k, { anchor });
      if (!out) continue;
      for (const o of out.objects ?? []) group.add(o);
      made.push(out);
    }
    root.add(group);
    chunks.set(k, { group, made });
  }

  function drop(k) {
    const c = chunks.get(k);
    root.remove(c.group);
    for (const m of c.made) m.dispose?.();
    c.group.traverse((o) => {
      if (o.isMesh && !o.userData.shared) o.geometry?.dispose();
    });
    chunks.delete(k);
  }

  return {
    add(part) { parts.push(part); },
    chunks,
    // Keep what is around s built; `all` builds everything needed now (at the start).
    update(s, all = false) {
      route.ensure(s + AHEAD + CHUNK * 2);
      const k0 = Math.floor((s - BEHIND) / CHUNK);
      const k1 = Math.floor((s + AHEAD) / CHUNK);
      for (const k of [...chunks.keys()]) if (k < k0 || k > k1) drop(k);
      let built = 0;
      // Nearest first: the one under the car, then outward, ahead before behind.
      const want = [];
      for (let k = k0; k <= k1; k++) if (!chunks.has(k)) want.push(k);
      const here = Math.floor(s / CHUNK);
      want.sort((a, b) => Math.abs(a - here - 0.4) - Math.abs(b - here - 0.4));
      for (const k of want) {
        if (!all && built >= PER_FRAME) break;
        build(k);
        built++;
      }
      return want.length - built;
    },
  };
}
