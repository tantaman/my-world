// The on-ramp in the forest (fetched as you first come near it): a slab of
// old asphalt worn grey, its edge crumbling into the leaves; a green sign
// on two posts, the interstate's shield over WEST and, under it, NOT ON ANY
// MAP; and the car, a long maroon sedan from about 1984, waiting across the
// back of it with the keys in. Get in and drive (index.ts).
//
// Laid out in the site's own frame (world/frame.js): x across the slab, z
// toward its front. Handed back: the object to stand in the forest, what is
// solid of it, and where the car's door is.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toWorld } from '../world/frame.js';
import { HALF, SKIRT, CAR_AT } from './site.js';
import { sedan } from './models.js';
import { routeTexture } from './signs.js';

export function buildRamp(site, ground) {
  const group = new THREE.Group();
  group.position.set(site.x, 0, site.z);
  group.rotation.y = site.yaw;
  // The slab: its top level, its skirt running down to the ground.
  const n = 8;
  const pos = [];
  const idx = [];
  const W = HALF.x + SKIRT;
  const D = HALF.z + SKIRT;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const u = -W + (2 * W * i) / n;
      const v = -D + (2 * D * j) / n;
      const inside = Math.abs(u) <= HALF.x && Math.abs(v) <= HALF.z;
      const w = toWorld(site, u, v);
      const y = inside ? site.top : Math.min(site.top, ground(w.x, w.z) + 0.02);
      pos.push(u, y, v);
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  }
  const slab = new THREE.BufferGeometry();
  slab.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  slab.setIndex(idx);
  slab.computeVertexNormals();
  const asphalt = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.1, 0.098, 0.095), roughness: 0.9 });
  const slabMesh = new THREE.Mesh(slab, asphalt);
  slabMesh.receiveShadow = true;
  group.add(slabMesh);
  // The sign: two posts, the shield over WEST.
  const steel = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.25, 0.25, 0.24), metalness: 0.6, roughness: 0.5 });
  const posts = [];
  for (const u of [HALF.x - 3.2, HALF.x - 1.6]) {
    const g = new THREE.BoxGeometry(0.1, 3.4, 0.1);
    g.translate(u, site.top + 1.7, HALF.z - 0.6);
    posts.push(g.toNonIndexed());
  }
  group.add(new THREE.Mesh(mergeGeometries(posts), steel));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.0), new THREE.MeshStandardMaterial({ map: routeTexture(60, 'WEST'), roughness: 0.45 }));
  face.position.set(HALF.x - 2.4, site.top + 2.6, HALF.z - 0.54);
  group.add(face);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.0), steel);
  back.position.copy(face.position).add(new THREE.Vector3(0, 0, -0.02));
  back.rotation.y = Math.PI;
  group.add(back);
  // The car, across the back of the slab, nose toward -x.
  const car = sedan(1, { lit: false }).model;
  car.position.set(CAR_AT.x, site.top, CAR_AT.z);
  car.rotation.y = Math.PI;
  group.add(car);
  group.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  // What's solid: the car, and the posts.
  const at = (u, v) => toWorld(site, u, v);
  const a = at(CAR_AT.x - 2.4, CAR_AT.z);
  const b = at(CAR_AT.x + 2.4, CAR_AT.z);
  const solids = [{ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.95, bottom: site.top - 0.2, topA: site.top + 1.4, topB: site.top + 1.4 }];
  // The driver's door: on the car's left, which (nose to -x) is toward +z, the slab's front.
  const door = at(CAR_AT.x - 0.2, CAR_AT.z + 1.5);
  return { object: group, solids, door: { x: door.x, z: door.z, y: site.top } };
}
