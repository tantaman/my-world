// The overpasses: a county road crossing over the interstate on a plain
// concrete bridge, every few kilometres (route/places.js says where; the
// land there is raised into a ridge, so the interstate runs through a cut
// beneath it). A deck on four girders, parapets along its edges, bents of
// columns under a cap in the median and beyond each shoulder; and the
// county road itself running off along the ridge into the dark.
//
// Rural, so unlit: you see it when the headlights find the piers, and as
// the sky going black overhead for a moment as you pass beneath.
import { Group, Mesh, BoxGeometry, CylinderGeometry, BufferGeometry, Float32BufferAttribute } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createConcreteMaterial, createStripMaterial } from './look.js';
import { overpassNear, OVERPASS } from './places.js';
import { CHUNK } from './ground.js';

export const BRIDGE = {
  width: 11,            // m of deck, along the interstate
  deck: 0.9,
  girder: 1.4,
  reach: 31,            // m beyond the shoulder's edge the deck runs, into the ridge
  concrete: [0.2, 0.19, 0.17],
  county: 400,          // m the county road is drawn either side
};

export function createOverpasses({ route }) {
  const seed = route.seed;
  const concrete = createConcreteMaterial(BRIDGE.concrete);
  const asphalt = createStripMaterial({ centre: true });
  const f = {};

  const build = (k, { anchor }) => {
    if (!route.overpasses) return null;
    const EDGE = route.edge;
    const s0 = k * CHUNK;
    const o = overpassNear(seed, s0 + CHUNK / 2);
    if (o === null || o < s0 || o >= s0 + CHUNK) return null;
    route.frame(o, f);
    const y0 = f.y;
    const top = y0 + OVERPASS.rise;
    const half = f.hm + EDGE + BRIDGE.reach;
    const W = BRIDGE.width;
    // Built in the crossing's own frame: X along the interstate, Z across it (right), Y up.
    const group = new Group();
    group.position.set(f.x - anchor.x, 0, f.z - anchor.z);
    group.rotation.y = -f.theta;
    const solid = [];
    const box = (w, h, d, x, y, z) => { const g = new BoxGeometry(w, h, d); g.translate(x, y, z); solid.push(g); };
    // The deck, its girders, its parapets.
    box(W, BRIDGE.deck, half * 2, 0, top - BRIDGE.deck / 2 - 0.05, 0);
    for (const x of [-3.9, -1.3, 1.3, 3.9]) box(0.55, BRIDGE.girder, half * 2, x, top - BRIDGE.deck - BRIDGE.girder / 2, 0);
    for (const x of [-W / 2 + 0.2, W / 2 - 0.2]) box(0.4, 0.85, half * 2, x, top + 0.38, 0);
    // The bents: a cap under the girders, columns down to the ground.
    const capY = top - BRIDGE.deck - BRIDGE.girder - 0.45;
    const bents = [-(f.hm + EDGE + 6.8), f.hm + EDGE + 6.8];
    if (f.hm > 6) bents.push(0);
    for (const z of bents) {
      box(W - 1, 0.9, 1.3, 0, capY, z);
      const ground = route.height(o, z, f) - 0.5;
      const len = capY - 0.45 - ground;
      for (const x of [-3.3, 0, 3.3]) {
        const c = new CylinderGeometry(0.45, 0.45, len, 16);
        c.translate(x, ground + len / 2, z);
        solid.push(c.toNonIndexed());
      }
    }
    const mesh = new Mesh(mergeGeometries(solid.map((g) => (g.index ? g.toNonIndexed() : g))), concrete);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    // The road surface on the deck, and the county road off along the ridge either way.
    const pos = [];
    const uvs = [];
    const idx = [];
    const strip = (z0, z1, n) => {
      const start = pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const z = z0 + ((z1 - z0) * i) / n;
        const onDeck = Math.abs(z) <= half;
        const y = onDeck ? top + 0.02 : route.height(o, z, f) + 0.06;
        pos.push(-W / 2 + 0.6, y, z, W / 2 - 0.6, y, z);
        uvs.push(0, z, 1, z);
        if (i > 0) {
          const a = start + (i - 1) * 2;
          idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
    };
    strip(-half - BRIDGE.county, -half, 60);
    strip(-half, half, 8);
    strip(half, half + BRIDGE.county, 60);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const road = new Mesh(g, asphalt);
    road.receiveShadow = true;
    group.add(road);
    return { objects: [group] };
  };
  return { name: 'overpasses', build };
}
