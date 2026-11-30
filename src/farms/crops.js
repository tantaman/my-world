// What grows on a farm, as shapes: the apple and peach trees and the maples,
// a strawberry plant, a berry, a fruit, a pumpkin. Each is made once and
// shared by every farm that stands one (drawn many times at once as an
// InstancedMesh: build.js), so none of it is thrown away with a farm.
//
// A tree is built in its own frame: its foot at the origin, y up, its canopy
// about TREES[crop].spread across (plan.js). A few of each kind, so that a row
// of them isn't all the same tree.

import * as THREE from 'three';
import { Shapes } from './shapes.js';
import { TREES } from './plan.js';
import { mulberry32 } from '../noise.js';

const col = (hex) => new THREE.Color(hex);
const BARK = col(0x5d4631);
const BARK_DARK = col(0x43311f);
const LEAF = {
  apple: [col(0x4a7a2e), col(0x57872f), col(0x3f6e2b)],
  peach: [col(0x6a9a38), col(0x76a63e), col(0x5c8c34)],
  // maples turned: reds, oranges and yellows
  maple: [col(0xd8661f), col(0xc23b1c), col(0xe3a62c), col(0xcf4a1a)],
};
export const VARIANTS = 3; // trees of each kind

const trees = new Map();

// A tree of this kind, variant 0..VARIANTS-1.
export function treeGeometry(crop, variant = 0) {
  const key = `${crop}:${variant}`;
  let g = trees.get(key);
  if (g) return g;
  const T = TREES[crop];
  const rnd = mulberry32(variant * 7919 + crop.charCodeAt(0) * 31);
  const s = new Shapes();
  const cy = T.trunk + (T.height - T.trunk) * 0.48;
  const ry = (T.height - T.trunk) * 0.42;
  // the trunk, a little crooked, and its limbs up into the canopy
  // (the bark gets a photograph's: render/coat.ts, by what is skinned here)
  s.skin = 1;
  s.drum(0, 0, 0, T.trunk * 0.16, T.trunk * 0.1, T.trunk + 0.12, BARK, { sides: 7 });
  const limbs = crop === 'maple' ? 5 : 4;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + rnd() * 0.6;
    const out = T.spread * (0.4 + rnd() * 0.25);
    s.beam([0, T.trunk, 0], [Math.cos(a) * out, cy - 0.05 + rnd() * 0.3, Math.sin(a) * out], T.trunk * 0.085, BARK_DARK);
  }
  s.skin = 0;
  // the canopy: many small clumps of leaf, in an ellipsoid, nearly one colour
  // (a few big ones cross each other in hard creases; these read as foliage)
  const clumps = crop === 'maple' ? 36 : 21;
  const leaf = LEAF[crop];
  const primary = leaf[variant % leaf.length];
  const R = T.spread * (crop === 'maple' ? 0.22 : 0.25);
  for (let i = 0; i < clumps; i++) {
    const a = rnd() * Math.PI * 2;
    // (the middle thinner than the edge: it's a hollow vase, as a pruned orchard tree is)
    const r = T.spread * 0.8 * (0.3 + 0.7 * Math.sqrt(rnd()));
    const h = (rnd() - 0.5) * 2;
    const rad = R * (0.75 + rnd() * 0.55);
    const color = rnd() < 0.8 ? primary : leaf[Math.floor(rnd() * leaf.length)];
    s.blob(Math.cos(a) * r, cy + h * ry * 0.8, Math.sin(a) * r, rad, rad * 0.8, rad, color, { seed: i + variant * 17, detail: 1, smooth: true, dapple: crop === 'maple' ? 0.14 : 0.18 });
  }
  s.blob(0, cy + ry * 0.75, 0, R * 1.2, R * 0.9, R * 1.2, primary, { seed: 99 + variant, detail: 1, smooth: true, dapple: 0.18 });
  g = s.build();
  trees.set(key, g);
  return g;
}

let fruit = null;
// A fruit, unit radius, round: scale it to an apple or a peach.
export function fruitGeometry() {
  if (!fruit) {
    fruit = new THREE.SphereGeometry(1, 7, 5);
    // white all over: the colour comes with each one
    fruit.deleteAttribute('uv');
    fruit.setAttribute('color', new THREE.Float32BufferAttribute(new Array(fruit.attributes.position.count * 3).fill(1), 3));
  }
  return fruit;
}

let plant = null;
// A strawberry plant: a low clump of leaves, a hand across.
export function plantGeometry() {
  if (plant) return plant;
  const s = new Shapes();
  const rnd = mulberry32(31337);
  const greens = [col(0x3f7a2b), col(0x4c8a33), col(0x356b26)];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd();
    const r = 0.07 + rnd() * 0.07;
    s.blob(Math.cos(a) * r, 0.07 + rnd() * 0.04, Math.sin(a) * r, 0.1, 0.045, 0.1, greens[i % 3], { detail: 0, smooth: false, seed: i, dapple: 0.2, yaw: a });
  }
  s.blob(0, 0.09, 0, 0.09, 0.05, 0.09, greens[1], { detail: 0, smooth: false, seed: 9 });
  // a white flower or two
  s.blob(0.06, 0.12, -0.04, 0.018, 0.012, 0.018, col(0xf4f0e0), { detail: 0, smooth: false, dapple: 0 });
  plant = s.build();
  return plant;
}

let berry = null;
// A strawberry: a little egg, unit radius (scale it); red comes with each one.
export function berryGeometry() {
  if (berry) return berry;
  const s = new Shapes();
  s.blob(0, 0, 0, 1, 1.25, 1, col(0xffffff), { detail: 0, smooth: true, dapple: 0.08 });
  berry = s.build();
  return berry;
}

let pumpkin = null;
// A pumpkin, unit radius across, its ribs and stem; orange, but for the stem.
export function pumpkinGeometry() {
  if (pumpkin) return pumpkin;
  const s = new Shapes();
  const white = col(0xffffff);
  // ribbed: ellipsoids turned about its axis, overlapping
  for (let i = 0; i < 4; i++) s.blob(0, 0.78, 0, 1, 0.8, 0.5, white, { detail: 1, yaw: (i / 4) * Math.PI, seed: 3, dapple: 0.04 });
  s.drum(0, 1.38, 0, 0.14, 0.2, 0.34, col(0x5a6a2a), { sides: 5 });
  pumpkin = s.build();
  return pumpkin;
}

let bale = null;
// A round bale of hay on its side, unit radius, as long as it is high.
export function roundBaleGeometry() {
  if (bale) return bale;
  const s = new Shapes();
  s.rod('x', 0, 1, 0, 1, 1.3, col(0xd4b45a), 14);
  s.rod('x', 0, 1, 0, 0.6, 1.34, col(0xc29c46), 10);
  bale = s.build();
  return bale;
}

let square = null;
// A square bale of hay, 0.9 across, 0.45 high, 0.45 deep, middled on its foot.
export function squareBaleGeometry() {
  if (square) return square;
  const s = new Shapes();
  const hay = col(0xd8b858);
  const dark = col(0xb89438);
  s.box(-0.45, 0, -0.23, 0.45, 0.45, 0.23, hay);
  // its two strings
  for (const x of [-0.2, 0.2]) s.box(x - 0.02, -0.004, -0.245, x + 0.02, 0.454, 0.245, dark);
  square = s.build();
  return square;
}

// What a tree looks like to the light from far off: a transparent-ish
// stand-in isn't wanted; trees are drawn, and shadowed, as they are.
export const BARK_COLOR = BARK;
