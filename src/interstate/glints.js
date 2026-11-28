// Small bright things: the reflectors in the road and on the posts, a
// truck's marker lamps, a farmhouse's yard light a mile off, a radio mast's
// red beacon. Each is far smaller than a pixel most of the time, and at
// night they are most of what you see, so they are drawn as glints
// (look.js's createGlintMaterial): a billboard never less than about a pixel
// and a half across, with its light spread over whatever it covers, so a
// reflector far off is a crisp point, not a flicker, and blooms as it nears.
//
//   const g = glints(n)  →  g.add({ x, y, z, colour, cd | ra, dir, size, sharp, blink })
//   g.mesh              one draw, in the parent's frame (a stretch's, or the scene's)
import * as THREE from 'three';
import { createGlintMaterial } from './look.js';

let shared = null;
// One material for every glint (its uniforms are the beam's and the air's).
export function glintMaterial() {
  shared ??= createGlintMaterial();
  return shared;
}

export function glints(count) {
  const base = new THREE.PlaneGeometry(2, 2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  const pos = new Float32Array(count * 4);   // xyz, size (m)
  const col = new Float32Array(count * 4);   // rgb times strength (cd or cd/lux), kind (0 lamp, 1 reflector, 2 beacon)
  const dir = new Float32Array(count * 4);   // facing xyz (0 = all round), sharpness k
  geo.setAttribute('gPos', new THREE.InstancedBufferAttribute(pos, 4));
  geo.setAttribute('gCol', new THREE.InstancedBufferAttribute(col, 4));
  geo.setAttribute('gDir', new THREE.InstancedBufferAttribute(dir, 4));
  geo.instanceCount = 0;
  const mesh = new THREE.Mesh(geo, glintMaterial());
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.userData.shared = false;

  let n = 0;
  const dirty = () => {
    geo.attributes.gPos.needsUpdate = true;
    geo.attributes.gCol.needsUpdate = true;
    geo.attributes.gDir.needsUpdate = true;
  };
  const api = {
    mesh,
    get count() { return n; },
    clear() { n = 0; geo.instanceCount = 0; },
    add(g) {
      if (n >= count) return -1;
      api.set(n, g);
      n++;
      geo.instanceCount = n;
      return n - 1;
    },
    set(i, { x, y, z, colour = [1, 1, 1], cd, ra, dir: d = null, size = 0.1, sharp = 2, blink = false }) {
      pos.set([x, y, z, size], i * 4);
      const k = ra != null ? ra : cd;
      col.set([colour[0] * k, colour[1] * k, colour[2] * k, ra != null ? 1 : blink ? 2 : 0], i * 4);
      dir.set(d ? [d[0], d[1], d[2], sharp] : [0, 0, 0, 0], i * 4);
      dirty();
    },
  };
  return api;
}
