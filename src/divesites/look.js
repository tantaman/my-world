// What a dive spot looks like: a wreck, a drowned stand of timber, the
// pilings of a wharf, a rock reef, ruins on the bed; and the buoy with a dive
// flag on the water over it. All made in code, coloured in the vertices
// (silt, algae and growth on everything that has been down there a while),
// and fetched only when the first spot is about to be stood up (core/lazy.ts).
//
// A spot's pieces are built round its own origin (on the bed, in the middle
// of it) and the group is put in the world, so nothing big goes to the
// graphics card (render/origin.js). The bed isn't level under a big wreck, so
// each piece is set at the height of the ground under it: `rel(x, z)` is how
// far above the spot's own middle the bed is, at (x, z) in the spot's frame.
//
//   buildSpot(spot, bedAt) -> { object, buoy }
//
// bedAt(dx, dz) is how many metres the bed is above the spot's middle, dx and
// dz east and south of it in the world.
//
// `buoy` is { object, y }: the flag on the water over it, for the system to
// bob; the object is in the spot's frame, y a little above the water.

import * as THREE from 'three';
import { mulberry32, createSimplex2, lerp, clamp } from '../noise.js';
import { photo, photosOn, PHOTO_GLSL } from '../render/photos.ts';
import { model, fitModel, tint } from '../render/models.ts';

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _g = createSimplex2(0x5d1e);

const hex = (h) => new THREE.Color(h);

// Geometry put together, each vertex coloured by a function of where it is
// and which way it faces. `frame` is a matrix every piece is put through
// after it is set down: how a whole wreck is heeled over and sunk into the
// bed, with what is on it.
class Soup {
  constructor() {
    this.layers = {}; // surface -> { pos, nor, col, idx, count }
    this.surface = 'wood';
    this.frame = new THREE.Matrix4();
  }

  // What is added from here on is of this surface (SURFACES).
  on(surface) {
    this.surface = surface;
  }

  // geo, put at (x, y, z), turned (x, y, z radians) and scaled; color(p, n)
  // gives the vertex its THREE.Color, p and n as the piece is set down.
  add(geo, color, { at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1] } = {}) {
    _m.compose(_p.set(at[0], at[1], at[2]), _q.setFromEuler(_e.set(turn[0], turn[1], turn[2], 'YXZ')), _s.set(scale[0], scale[1], scale[2]));
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    const whole = new THREE.Matrix4().multiplyMatrices(this.frame, _m);
    const nm = new THREE.Matrix3().getNormalMatrix(whole);
    const L = (this.layers[this.surface] ??= { pos: [], nor: [], col: [], idx: [], count: 0 });
    const base = L.count;
    for (let i = 0; i < pos.count; i++) {
      _p.fromBufferAttribute(pos, i).applyMatrix4(whole);
      _n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      const c = color(_p, _n);
      L.pos.push(_p.x, _p.y, _p.z);
      L.nor.push(_n.x, _n.y, _n.z);
      L.col.push(c.r, c.g, c.b);
      L.count++;
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) L.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < pos.count; i++) L.idx.push(base + i);
    geo.dispose();
  }

  // Everything after this is put through a turn and a move, until `loose()`.
  hold(at, turn) {
    this.frame.compose(_p.set(at[0], at[1], at[2]), _q.setFromEuler(_e.set(turn[0], turn[1], turn[2], 'YXZ')), _s.set(1, 1, 1));
  }

  loose() {
    this.frame.identity();
  }

  // -> { surface: BufferGeometry }, one for each surface used.
  build() {
    const out = {};
    for (const [surface, L] of Object.entries(this.layers)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(L.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(L.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(L.col, 3));
      g.setIndex(L.idx);
      g.computeBoundingSphere();
      out[surface] = g;
    }
    return out;
  }
}

// ── Models ───────────────────────────────────────────────────────────────────
// Real things, where code can't make them look real (render/models.ts). Each
// is fetched when first wanted; until then, and in Node, the code's own
// stand-in is what is built. A spot's builder says which it uses (`needs`),
// so that the game can have them all in hand before it stands the spot up.
export const MODELS = {
  ship: model('dutch_ship_medium'), // a wooden merchantman, 69 k triangles, 8.7 MB
  cannon: model('cannon_01'),
  barrel: model('barrel_03'),
  barrelOld: model('Barrel_01'),
  crate: model('wooden_crate_01'),
  pot: model('ceramic_pot'),
  vase: model('antique_ceramic_vase_01'),
  rock: model('rock_09'), // a mossy outcrop
  stump: model('tree_stump_01'),
  bust: model('marble_bust_01'),
  buoy: model('ocean_buoy'),
};

const SHIP_DEPTH = 11; // m of water the wooden ship needs: its masts reach 18 m, lying on her side

const _bx = new THREE.Box3();
// Set a fitted model down so the lowest of it is `bury` m under `ground`.
function settle(obj, ground, bury = 0.05) {
  obj.updateMatrixWorld(true);
  _bx.setFromObject(obj);
  obj.position.y += ground - _bx.min.y - bury;
}
// A model, fitted to `fit` ({ length } or { height }), tinted the colour of
// the water it lies in, turned, and set on the bed at (x, z): or false if it
// isn't here (the stand-in is built instead).
function put(parts, handle, fit, x, z, rel, { turn = [0, 0, 0], colour = 0x8a9070, bury = 0.05, hide } = {}) {
  const scene = handle.want();
  if (!scene) return false;
  const f = fitModel(scene, fit);
  tint(f, colour, hide);
  f.rotation.set(turn[0], turn[1], turn[2], 'YXZ');
  f.position.set(x, 0, z);
  settle(f, rel(x, z), bury);
  parts.add(f);
  return true;
}

// The models a spot is built from (so the game can have them in hand before
// it stands the spot up: until it has, the stand-ins in code would be built).
export function needs(spot) {
  const list = [MODELS.buoy];
  if (spot.kind === 'wreck') list.push(...(spot.salt && spot.depth >= SHIP_DEPTH ? [MODELS.ship, MODELS.cannon, MODELS.barrelOld, MODELS.crate, MODELS.pot] : [MODELS.barrel, MODELS.crate]));
  if (spot.kind === 'timber') list.push(MODELS.stump);
  if (spot.kind === 'pilings') list.push(MODELS.barrel, MODELS.barrelOld, MODELS.crate);
  if (spot.kind === 'reef') list.push(MODELS.rock);
  if (spot.kind === 'ruins') list.push(MODELS.pot, MODELS.vase, MODELS.bust);
  return list;
}

// ── Colour ───────────────────────────────────────────────────────────────────
// What has lain on the bed a while: the base colour dulled with silt on every
// upward face, and, in patches, with the growth that takes hold (green in a
// lake, brown in the sea).
const SILT = { fresh: hex(0x5b5a3e), salt: hex(0x6d6a58) };
const GROWTH = { fresh: hex(0x3f5a2a), salt: hex(0x6a4a2c) };
function weathered(base, salt, rng, { silt = 0.4, growth = 0.35, patch = 1.3 } = {}) {
  const b = hex(base);
  const kind = salt ? 'salt' : 'fresh';
  const shade = (rng() - 0.5) * 0.12;
  return (p, n) => {
    _c.copy(b);
    _c.offsetHSL(0, 0, shade);
    const grow = clamp((_g(p.x * patch, p.z * patch + p.y * patch) + 0.15) * 1.6, 0, 1) * growth;
    _c.lerp(GROWTH[kind], grow);
    _c.lerp(SILT[kind], clamp(n.y, 0, 1) * silt);
    return _c;
  };
}
// Rock under the sea, crusted: coralline pink, orange and yellow sponge,
// white tunicates, in patches, thicker on the sides than the tops.
const CRUST = [hex(0x9a4a68), hex(0xb8742e), hex(0xbfa044), hex(0xcfcbbb)];
function encrusted(base, rng) {
  const rock = weathered(base, true, rng, { growth: 0.5, silt: 0.5, patch: 0.9 });
  const off = rng() * 50;
  return (p, n) => {
    const c = rock(p, n);
    const a = _g(p.x * 0.9 + off, p.z * 0.9 + p.y * 0.9);
    const k = _g(p.x * 0.35 + off, p.y * 0.35 + p.z * 0.35 + 9) * 0.5 + 0.5;
    const t = clamp((a - 0.05) * 2.6, 0, 1) * (1 - clamp(n.y, 0, 1) * 0.6);
    return c.lerp(CRUST[Math.min(3, Math.floor(k * 4))], t * 0.5);
  };
}

// One colour, with a little noise in it.
function colour(h, rng, jitter = 0.06) {
  const b = hex(h);
  const shade = (rng() - 0.5) * jitter * 2;
  return () => _c.copy(b).offsetHSL(0, 0, shade);
}

// ── Pieces ───────────────────────────────────────────────────────────────────
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, seg = 8) => new THREE.CylinderGeometry(r1, r0, h, seg, 1); // r0 at the bottom
const ball = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);

// A lumpy rock: an icosphere with its vertices pushed about by noise.
function rock(r, rng, lumps = 0.35, stretch = 1) {
  const g = new THREE.IcosahedronGeometry(r, 4);
  const pos = g.attributes.position;
  const seed = rng() * 100;
  for (let i = 0; i < pos.count; i++) {
    _p.fromBufferAttribute(pos, i);
    const q = 0.7 / Math.max(r, 1) * 2;
    const k = 1 + lumps * (0.7 * _g(_p.x * q + seed, _p.z * q + _p.y * q * 0.7) + 0.3 * _g(_p.x * q * 3 + seed, _p.z * q * 3 + _p.y * q * 2));
    pos.setXYZ(i, _p.x * k, _p.y * k * stretch, _p.z * k);
  }
  g.computeVertexNormals();
  return g;
}

// A hull's side: a ruled surface from the keel up to the gunwale and from
// stern (z = -len/2) to bow (+len/2), the section a curve bulging out from
// the keel. `plank` is how much of its height is still there. Open at the
// top, so the ribs and what is in the hold show.
function hullGeometry({ len, beam, depth, bow, stern, plank }) {
  const U = 18;
  const V = 6;
  const pos = [];
  const idx = [];
  // full amidships, finer to the stem, blunter at the transom
  const half = (u) => (beam / 2) * (u < 0.5 ? lerp(1 - stern, 1, Math.sin(u * Math.PI)) : Math.cos(((u - 0.5) / 0.5) * Math.PI * 0.5) ** 0.7);
  const sheer = (u) => depth * (1 + bow * u ** 2.2);
  for (const side of [-1, 1]) {
    const base = pos.length / 3;
    for (let ui = 0; ui <= U; ui++) {
      const u = ui / U;
      for (let vi = 0; vi <= V; vi++) {
        const v = (vi / V) * plank;
        pos.push(side * half(u) * Math.sin(v * Math.PI * 0.5) ** 0.8, sheer(u) * v, (u - 0.5) * len);
      }
    }
    for (let ui = 0; ui < U; ui++) {
      for (let vi = 0; vi < V; vi++) {
        const a = base + ui * (V + 1) + vi;
        idx.push(a, a + 1, a + V + 1, a + 1, a + V + 2, a + V + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, half, sheer };
}

// ── The wreck ────────────────────────────────────────────────────────────────
// A wooden merchantman on her side: sails gone, masts lying nearly flat, ribs
// of the hull furred with growth; cannon, casks and cargo about her.
function shipWreck(spot, rng, rel, parts) {
  const ship = fitModel(MODELS.ship.want(), { length: 26 });
  tint(ship, 0x8f8a6a, (m) => /sails/.test(m.name));
  ship.rotation.z = (rng() < 0.5 ? -1 : 1) * lerp(0.95, 1.25, rng());
  settle(ship, Math.min(rel(0, -9), rel(0, 0), rel(0, 9)), 0.8);
  parts.add(ship);
  for (const [x, z] of [[4.5, 3], [-5, -2]]) put(parts, MODELS.cannon, { length: 2.3 }, x, z, rel, { turn: [0, rng() * 6, (rng() - 0.5) * 0.3], colour: 0x8a8a78 });
  for (let i = 0; i < 3; i++) put(parts, MODELS.barrelOld, { height: 0.88 }, (rng() - 0.5) * 12, (rng() - 0.5) * 8 - 7, rel, { turn: [rng() < 0.5 ? 0 : Math.PI / 2, rng() * 6, 0], colour: 0x5e6650 });
  for (let i = 0; i < 2; i++) put(parts, MODELS.crate, { length: 0.9 }, (rng() - 0.5) * 10, 7 + rng() * 3, rel, { turn: [0, rng() * 6, (rng() - 0.5) * 0.4], colour: 0x5e6650 });
  for (let i = 0; i < 3; i++) put(parts, MODELS.pot, { length: 0.6 }, 5 + (rng() - 0.5) * 6, -5 + (rng() - 0.5) * 4, rel, { turn: [0, rng() * 6, rng() < 0.5 ? Math.PI / 2 : 0], colour: 0x9aa088 });
}

function wreck(spot, rng, rel, soup, parts) {
  const salt = spot.salt;
  if (salt && spot.depth >= SHIP_DEPTH && MODELS.ship.want()) return shipWreck(spot, rng, rel, parts);
  const S = salt
    ? { len: 26, beam: 6.4, depth: 3.1, bow: 0.5, stern: 0.25, hull: 0x6b4a34, rib: 0x5a3f2c, deck: 0x6b5a45, fit: 0x7a4d33 }
    : { len: 7.5, beam: 2.1, depth: 0.95, bow: 0.3, stern: 0.15, hull: 0x6f5b43, rib: 0x5d4a37, deck: 0x7a6a50, fit: 0x4a4a45 };
  const plank = lerp(0.6, 0.88, rng());
  const heel = (rng() < 0.5 ? -1 : 1) * lerp(0.15, 0.45, rng());
  const hullC = weathered(S.hull, salt, rng, { growth: 0.55 });
  const ribC = weathered(S.rib, salt, rng, { growth: 0.5 });
  const fitC = weathered(S.fit, salt, rng, { growth: 0.4, silt: 0.5 });
  const deckC = weathered(S.deck, salt, rng, { growth: 0.3 });
  const { geo, half, sheer } = hullGeometry({ ...S, plank });
  // The ground under its ends, so the whole of it sits on the bed: on its
  // lowest, and pitched a little with the slope.
  const end = (u) => rel(0, (u - 0.5) * S.len);
  const lo = Math.min(end(0), end(0.5), end(1));
  const pitch = Math.atan2(end(1) - end(0), S.len) * 0.7;
  soup.hold([0, lo - (salt ? 0.5 : 0.2), 0], [-pitch, 0, heel]);
  soup.on(salt ? 'rust' : 'wood'); // (a coaster is steel, a launch is planked)

  soup.add(geo, hullC);
  soup.add(box(0.3, 0.3, S.len * 0.96), ribC, { at: [0, 0.05, 0] }); // the keel
  // ribs standing up out of the sides, some gone, and a floor timber under each
  const ribs = salt ? 13 : 8;
  const w = salt ? 0.22 : 0.09;
  for (let i = 1; i < ribs; i++) {
    const u = i / ribs;
    const z = (u - 0.5) * S.len;
    soup.add(box(half(u) * 1.7, w * 0.8, w * 1.2), ribC, { at: [0, 0.18, z] });
    if (rng() < 0.15) continue;
    const h = sheer(u) * lerp(0.75, 1.05, rng());
    for (const side of [-1, 1]) soup.add(box(w, h, w * 1.2), ribC, { at: [side * half(u) * 0.97, h / 2, z], turn: [0, 0, -side * 0.12] });
  }
  soup.add(box(w * 1.4, S.depth * (1.2 + S.bow), w * 2), ribC, { at: [0, (S.depth * (1.2 + S.bow)) / 2, S.len / 2 - 0.1], turn: [0.18, 0, 0] }); // the stem post
  soup.add(box(half(0) * 2, S.depth * 0.8, 0.14), hullC, { at: [0, (S.depth * 0.8) / 2, -S.len / 2 + 0.07] }); // the transom
  if (salt) {
    // a steel coaster: the boiler, engine casing, the frame of a deckhouse
    // fallen in, a hatch coaming, the mast across the hold, an anchor
    soup.add(cyl(1.15, 1.15, 3.4, 12), fitC, { at: [0, 1.5, -3], turn: [0, 0, Math.PI / 2] });
    soup.add(box(3, 1.8, 3.2), fitC, { at: [0, 1, -8] });
    for (const [x, z] of [[-2.2, -6.5], [2.2, -6.5], [-2.2, -11], [2.2, -11]]) soup.add(box(0.2, 3.4, 0.2), ribC, { at: [x, 1.8, z], turn: [(rng() - 0.5) * 0.16, 0, (rng() - 0.5) * 0.16] });
    soup.add(box(5, 0.2, 5.2), deckC, { at: [0.4, 3, -8.8], turn: [0.1, 0.2, 0.28] });
    soup.add(box(2.6, 0.6, 3.6), deckC, { at: [0, 0.4, 5] });
    soup.add(cyl(0.16, 0.16, 11, 6), ribC, { at: [2.6, 3.2, 1.5], turn: [0.1, 0.5, Math.PI / 2 - 0.25] });
    soup.add(box(0.25, 1.4, 0.25), fitC, { at: [1.5, 1.2, 11.2], turn: [0, 0, 0.3] });
  } else {
    // a little launch: its engine and shaft, the posts of a canopy and what
    // is left of the roof, a thwart
    soup.on('rust');
    soup.add(box(0.75, 0.55, 0.9), fitC, { at: [0, 0.4, -1.2] });
    soup.add(cyl(0.05, 0.05, 2.2, 6), fitC, { at: [0, 0.2, -2.3], turn: [Math.PI / 2 - 0.1, 0, 0] });
    soup.on('wood');
    for (const [x, z] of [[-0.8, 0.5], [0.8, 0.5], [-0.8, 2.2], [0.8, 2.2]]) soup.add(box(0.07, 1.4, 0.07), ribC, { at: [x, 0.9, z], turn: [(rng() - 0.5) * 0.12, 0, (rng() - 0.5) * 0.12] });
    soup.add(box(1.9, 0.07, 1.9), deckC, { at: [0.1, 1.55, 1.4], turn: [0.1, 0.1, 0.25] });
    soup.add(box(1.5, 0.07, 0.4), deckC, { at: [0, 0.55, -0.1] });
  }
  soup.loose();
  // what went down with her
  put(parts, MODELS.barrel, { height: 0.9 }, S.beam * 0.9, 1.5, rel, { turn: [rng() < 0.5 ? 0 : Math.PI / 2, rng() * 6, 0], colour: 0x5e6650 });
  put(parts, MODELS.crate, { length: 0.8 }, -S.beam, -2.5, rel, { turn: [0, rng() * 6, (rng() - 0.5) * 0.4], colour: 0x5e6650 });
}

// ── A drowned stand of timber ────────────────────────────────────────────────
function timber(spot, rng, rel, soup, parts) {
  const salt = false;
  soup.on('bark');
  const n = 16 + Math.floor(rng() * 8);
  const spread = 9;
  const trunk = (h) => weathered(rng() < 0.5 ? 0x6d6554 : 0x7a6c58, salt, rng, { growth: 0.5, silt: 0.6, patch: 0.8 });
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * spread;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = lerp(2.5, 8.5, rng() ** 1.4);
    const r0 = lerp(0.18, 0.42, rng());
    const lean = (rng() - 0.5) * 0.14;
    const color = trunk(h);
    const y = rel(x, z) - 0.3;
    soup.add(cyl(r0, r0 * lerp(0.45, 0.7, rng()), h + 0.3, 7), color, { at: [x, y + h / 2, z], turn: [lean, 0, (rng() - 0.5) * 0.14] });
    // roots flaring at the foot, a few snapped-off limbs
    soup.add(cyl(r0 * 1.7, r0 * 1, 0.5, 7), color, { at: [x, y + 0.2, z] });
    for (let k = 0; k < 3; k++) {
      if (rng() < 0.4) continue;
      const hy = lerp(0.3, 0.9, rng()) * h;
      const side = rng() * Math.PI * 2;
      soup.add(cyl(0.07, 0.04, 1.1, 5), color, { at: [x + Math.cos(side) * r0, y + hy, z + Math.sin(side) * r0], turn: [Math.cos(side) * 1.1, 0, -Math.sin(side) * 1.1] });
    }
  }
  // stumps of the ones that were cut, root-balls and all
  for (let i = 0; i < 3; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * spread;
    put(parts, MODELS.stump, { length: lerp(1.2, 2.2, rng()) }, Math.cos(a) * r, Math.sin(a) * r, rel, { turn: [0, rng() * 6, 0], colour: 0x8f9275, bury: 0.15 });
  }
  // and the ones that came down
  for (let i = 0; i < 4; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * spread;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const L = lerp(4, 8, rng());
    const r0 = lerp(0.2, 0.38, rng());
    soup.add(cyl(r0, r0 * 0.6, L, 7), trunk(L), { at: [x, rel(x, z) + r0 * 0.6, z], turn: [0, rng() * Math.PI, Math.PI / 2 + (rng() - 0.5) * 0.1] });
  }
}

// ── The pilings of a wharf ───────────────────────────────────────────────────
function pilings(spot, rng, rel, soup, parts) {
  const salt = false;
  soup.on('wood');
  const rows = 2;
  const per = 7;
  const gap = [2.2, 3.4]; // m between posts along, and between rows
  const wood = () => weathered(0x6a5c48, salt, rng, { growth: 0.5, silt: 0.5 });
  const posts = [];
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < per; k++) {
      if (rng() < 0.12) continue; // one gone
      const x = (r - (rows - 1) / 2) * gap[1] + (rng() - 0.5) * 0.2;
      const z = (k - (per - 1) / 2) * gap[0] + (rng() - 0.5) * 0.3;
      const h = lerp(1.6, 4.2, rng());
      const lean = (rng() - 0.5) * 0.1;
      soup.add(cyl(0.2, 0.17, h + 0.4, 7), wood(), { at: [x, rel(x, z) + h / 2 - 0.4, z], turn: [lean, 0, (rng() - 0.5) * 0.08] });
      posts.push({ x, z, h });
    }
  }
  // cross-braces and stringers still on some, a few planks fallen off
  for (let i = 0; i + 1 < posts.length; i++) {
    const a = posts[i];
    const b = posts[i + 1];
    if (a.x !== b.x || rng() < 0.55) continue;
    const top = Math.min(a.h, b.h) - 0.2;
    soup.add(box(0.12, 0.2, Math.hypot(b.z - a.z, 0.1)), wood(), { at: [a.x, rel(a.x, (a.z + b.z) / 2) + top - 0.4, (a.z + b.z) / 2] });
  }
  for (let i = 0; i < 9; i++) {
    const x = (rng() - 0.5) * 6;
    const z = (rng() - 0.5) * 12;
    soup.add(box(0.28, 0.06, lerp(1.5, 3.4, rng())), wood(), { at: [x, rel(x, z) + 0.12, z], turn: [(rng() - 0.5) * 0.16, rng() * Math.PI, (rng() - 0.5) * 0.16] });
  }
  // what fell off it: barrels, a crate, a chain's worth of rust
  for (let i = 0; i < 3; i++) {
    const x = (rng() - 0.5) * 7;
    const z = (rng() - 0.5) * 12;
    if (put(parts, i % 2 ? MODELS.barrel : MODELS.barrelOld, { height: 0.9 }, x, z, rel, { turn: [rng() < 0.5 ? 0 : Math.PI / 2, rng() * 6, 0], colour: 0x5e6650 })) continue;
    soup.add(cyl(0.34, 0.34, 0.85, 9), weathered(0x6a4a2c, salt, rng, { growth: 0.5 }), { at: [x, rel(x, z) + 0.4, z], turn: [rng() < 0.5 ? 0 : Math.PI / 2, rng() * 3, 0] });
  }
  if (!put(parts, MODELS.crate, { length: 0.9 }, 1.6, -1, rel, { turn: [0, 0.5, 0.15], colour: 0x5e6650 })) soup.add(box(0.9, 0.6, 0.6), wood(), { at: [1.6, rel(1.6, -1) + 0.28, -1], turn: [0, 0.5, 0.15] });
}

// ── A rock reef ──────────────────────────────────────────────────────────────
function reef(spot, rng, rel, soup, parts) {
  const salt = true;
  soup.on('rock');
  const stone = () => encrusted(rng() < 0.5 ? 0x5e5a52 : 0x6a625a, rng);
  const pinnacles = 3 + Math.floor(rng() * 3);
  const heights = [];
  for (let i = 0; i < pinnacles; i++) {
    const a = rng() * Math.PI * 2;
    const r = i === 0 ? 0 : lerp(3, 8, rng());
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = i === 0 ? lerp(5.5, 8, rng()) : lerp(2.5, 5.5, rng());
    const rad = h * lerp(0.26, 0.38, rng());
    soup.add(rock(rad, rng, 0.45, (h * 0.55) / rad), stone(), { at: [x, rel(x, z) + h * 0.45, z] });
    // and a shoulder of rock at its foot, so it stands up out of a slope
    soup.add(rock(rad * 1.5, rng, 0.4, 0.45), stone(), { at: [x, rel(x, z) + rad * 0.2, z] });
    heights.push({ x, z, h, rad });
  }
  // boulders about the foot
  for (let i = 0; i < 9; i++) {
    const a = rng() * Math.PI * 2;
    const r = lerp(4, 12, rng());
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const rad = lerp(0.5, 1.5, rng());
    soup.add(rock(rad, rng, 0.3, 0.7), stone(), { at: [x, rel(x, z) + rad * 0.2, z] });
  }
  // scanned rock about the foot, in the warm colours of what grows on it
  const warm = [0xa89c90, 0xaa9f8c, 0x9c9690, 0xa8a088];
  for (let i = 0; i < 8; i++) {
    const a = rng() * Math.PI * 2;
    const r = lerp(3, 11, rng());
    put(parts, MODELS.rock, { length: lerp(2, 5, rng()) }, Math.cos(a) * r, Math.sin(a) * r, rel, { turn: [0, rng() * 6, 0], colour: warm[i % 4], bury: 0.2 });
  }
  soup.on('plain');
  // growth: where on a pinnacle's flank it takes hold, everything the
  // water's colours have on a reef
  const palette = [0xc9c4b4, 0xa8506a, 0xb87a3c, 0xc9a94a, 0x6e4a8a, 0x9a3a3a, 0x4a8076];
  for (const p of heights) {
    const count = 6 + Math.floor(p.h * 2);
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const t = rng();
      const y = lerp(0.1, 0.85, t) * p.h;
      const out = p.rad * 0.9 * (1 - (y / p.h) ** 2 * 0.5) + 0.05;
      const x = p.x + Math.cos(a) * out;
      const z = p.z + Math.sin(a) * out;
      const base = rel(x, z) - 0.2;
      const col = colour(palette[Math.floor(rng() * palette.length)], rng, 0.05);
      const kind = rng();
      if (kind < 0.4) {
        // an anemone: a squat column with a crown
        soup.add(cyl(0.2, 0.17, 0.22, 6), col, { at: [x, base + y + 0.1, z] });
        soup.add(ball(0.3, 1), col, { at: [x, base + y + 0.26, z], scale: [1, 0.5, 1] });
      } else if (kind < 0.7) {
        // a sponge: a tube, open at the top
        const r = lerp(0.14, 0.26, rng());
        soup.add(cyl(r, r * 0.8, lerp(0.5, 1.2, rng()), 7), col, { at: [x, base + y + 0.25, z], turn: [(rng() - 0.5) * 0.4, 0, (rng() - 0.5) * 0.4] });
      } else if (kind < 0.88) {
        // a sea fan: a flat fan standing off the rock
        soup.add(cyl(0.5, 0.06, 0.05, 8), col, { at: [x, base + y + 0.45, z], turn: [Math.PI / 2 - 0.2, a + Math.PI / 2, 0], scale: [1, 1, 1.3] });
      } else {
        // an urchin
        soup.add(ball(0.2, 1), colour(0x2c1a3a, rng, 0.03), { at: [x, base + y + 0.15, z] });
      }
    }
  }
}

// ── Ruins ────────────────────────────────────────────────────────────────────
function ruins(spot, rng, rel, soup, parts) {
  const salt = true;
  soup.on('stone');
  const stone = () => weathered(rng() < 0.5 ? 0x8a8068 : 0x7a7664, salt, rng, { growth: 0.5, silt: 0.55, patch: 1.0 });
  // a colonnade: columns in a row, some standing, some broken at a drum
  const n = 6;
  const gap = 3.2;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * gap + (rng() - 0.5) * 0.2;
    const z = (rng() - 0.5) * 0.4;
    const y = rel(x, z) - 0.3;
    const r = 0.55;
    const standing = rng() < 0.6 ? lerp(1.2, 5.2, rng()) : 0;
    const color = stone();
    soup.add(cyl(r * 1.25, r * 1.25, 0.5, 14), color, { at: [x, y + 0.25, z] }); // the base
    if (standing > 0) {
      soup.add(cyl(r, r * 0.88, standing, 14), color, { at: [x, y + 0.5 + standing / 2, z], turn: [(rng() - 0.5) * 0.03, 0, (rng() - 0.5) * 0.03] });
      if (standing > 4.4) soup.add(box(r * 2.5, 0.4, r * 2.5), color, { at: [x, y + 0.7 + standing, z] }); // a capital
    }
    // the rest of it, down across the paving
    const drums = Math.floor(rng() * 3);
    for (let d = 0; d < drums; d++) {
      const dx = x + (rng() - 0.5) * 3;
      const dz = z + 1 + rng() * 3;
      soup.add(cyl(r * 0.92, r * 0.92, lerp(0.9, 1.6, rng()), 14), color, { at: [dx, rel(dx, dz) + r * 0.7, dz], turn: [0, rng() * 3, Math.PI / 2] });
    }
  }
  // paving, and steps going down to nothing
  for (let i = 0; i < 12; i++) {
    const x = (rng() - 0.5) * 18;
    const z = (rng() - 0.5) * 8 + 1;
    soup.add(box(lerp(1.4, 2.8, rng()), 0.22, lerp(1.4, 2.8, rng())), stone(), { at: [x, rel(x, z) + 0.05, z], turn: [(rng() - 0.5) * 0.14, rng() * 0.4, (rng() - 0.5) * 0.14] });
  }
  for (let i = 0; i < 5; i++) {
    const x = -6 + (rng() - 0.5) * 0.2;
    const z = -5.5 - i * 0.7;
    soup.add(box(4.6, 0.4, 0.8), stone(), { at: [x, rel(x, z) + 0.1 + (4 - i) * 0.1, z], turn: [0, 0.05, 0] });
  }
  // an arch, one leg fallen
  soup.add(box(0.9, 4.2, 0.9), stone(), { at: [5.5, rel(5.5, -4) + 2.1 - 0.2, -4] });
  soup.add(box(2.8, 0.7, 0.9), stone(), { at: [7.2, rel(7.2, -3) + 0.4, -3], turn: [0.1, 0.3, 0.25] });
  // jars, dropped from a cargo
  soup.on('plain');
  const clay = () => weathered(0x9a5a38, salt, rng, { growth: 0.45, silt: 0.5 });
  for (let i = 0; i < 6; i++) {
    const x = 3 + (rng() - 0.5) * 6;
    const z = 4 + (rng() - 0.5) * 4;
    const tip = rng() < 0.5 ? Math.PI / 2 : (rng() - 0.5) * 0.2;
    if (put(parts, i % 2 ? MODELS.pot : MODELS.vase, { length: 0.7 }, x, z, rel, { turn: [0, rng() * 6, tip], colour: 0x9aa088 })) continue;
    const at = [x, rel(x, z) + (tip > 1 ? 0.3 : 0.5), z];
    soup.add(cyl(0.3, 0.34, 0.55, 9), clay(), { at, turn: [0, rng() * 3, tip] });
    soup.add(cyl(0.34, 0.12, 0.55, 9), clay(), { at: [at[0] + (tip > 1 ? 0.55 : 0), at[1] + (tip > 1 ? 0 : 0.5), at[2]], turn: [0, 0, tip] });
  }
}

// ...and a bust that fell from somewhere, on its side in the silt
function bust(spot, rng, rel, parts) {
  put(parts, MODELS.bust, { height: 0.9 }, -2.5, 2.5, rel, { turn: [1.35, rng() * 6, 0], colour: 0xa8aa98, bury: 0.12 });
}

const BUILD = { wreck, timber, pilings, reef, ruins };

// ── Surfaces ─────────────────────────────────────────────────────────────────
// Each is a photograph of the real thing under the code's own colours
// (render/photos.ts): the photo says where the wood is grained and checked,
// the steel pitted, the rock cracked, the stone worn; the vertices say what
// colour it is after years under the water. Laid from three sides by the
// surface's normal, in the spot's own coordinates, so a merged piece needs no
// texture coordinates.
//   photo   a function that asks for it (id, metres one covers), or null: only the vertex colour
//   rough   roughness, which the photo's own roughness varies about
//   bump    how far the photo's normal map tips the light
const SURFACES = {
  wood: { photo: () => photo('weathered_planks', 2), rough: 0.85, bump: 1.0 }, // planks gone grey and soft
  bark: { photo: () => photo('bark_brown_02', 1), rough: 0.9, bump: 1.2 }, // a drowned trunk's
  rock: { photo: () => photo('rock_boulder_cracked', 1.4), rough: 0.9, bump: 1.3 },
  rust: { photo: () => photo('rust_coarse_01', 2.2), rough: 0.8, bump: 1.0 }, // iron and steel, scaled and pitted
  stone: { photo: () => photo('coral_stone_wall', 2), rough: 0.9, bump: 1.1 }, // cut limestone, worn and encrusted
  plain: { photo: null, rough: 0.7, bump: 0 },
};

const VERT_HEAD = /* glsl */ `
varying vec3 vObj;
varying vec3 vObjN;
varying vec3 vAxX;
varying vec3 vAxY;
varying vec3 vAxZ;
`;
const VERT_BODY = /* glsl */ `
vObj = position;
vObjN = normalize(objectNormal);
vAxX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
vAxY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
vAxZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
`;
const FRAG_HEAD = /* glsl */ `
varying vec3 vObj;
varying vec3 vObjN;
varying vec3 vAxX;
varying vec3 vAxY;
varying vec3 vAxZ;
uniform sampler2D uPhotoMap, uPhotoArm, uPhotoNormal;
uniform float uPhotoMetres, uPhotoAmount, uSat, uBump, uRough;
${PHOTO_GLSL}
float wRough;
vec3 wTilt;
`;
// (the same three-sided lookup as interstate/weathered.js, without its dirt)
const FRAG_COLOUR = /* glsl */ `
{
  vec3 P = vObj;
  vec3 Ng = normalize(vObjN);
  vec3 wt = pow(abs(Ng), vec3(4.0));
  wt /= (wt.x + wt.y + wt.z);
  float sx = Ng.x < 0.0 ? -1.0 : 1.0;
  float sy = Ng.y < 0.0 ? -1.0 : 1.0;
  float sz = Ng.z < 0.0 ? -1.0 : 1.0;
  vec2 uvX = vec2(-P.z * sx, P.y) / uPhotoMetres;
  vec2 uvY = vec2(P.x, -P.z * sy) / uPhotoMetres;
  vec2 uvZ = vec2(P.x * sz, P.y) / uPhotoMetres;
  vec2 dxX = dFdx(uvX), dyX = dFdy(uvX);
  vec2 dxY = dFdx(uvY), dyY = dFdy(uvY);
  vec2 dxZ = dFdx(uvZ), dyZ = dFdy(uvZ);
  vec3 detail = vec3(1.0);
  float armG = 0.0;
  wTilt = vec3(0.0);
  if (uPhotoAmount > 0.0) {
    vec3 shade = photoShade(uPhotoMap, uPhotoArm, uvX, dxX, dyX, uSat) * wt.x
      + photoShade(uPhotoMap, uPhotoArm, uvY, dxY, dyY, uSat) * wt.y
      + photoShade(uPhotoMap, uPhotoArm, uvZ, dxZ, dyZ, uSat) * wt.z;
    detail = mix(vec3(1.0), shade, uPhotoAmount);
    float armMean = textureLod(uPhotoArm, vec2(0.5), PHOTO_MEAN_LEVEL).g;
    armG = (textureGrad(uPhotoArm, uvX, dxX, dyX).g * wt.x + textureGrad(uPhotoArm, uvY, dxY, dyY).g * wt.y
      + textureGrad(uPhotoArm, uvZ, dxZ, dyZ).g * wt.z - armMean) * uPhotoAmount;
    vec2 tX = photoTilt(uPhotoNormal, uvX, dxX, dyX);
    vec2 tY = photoTilt(uPhotoNormal, uvY, dxY, dyY);
    vec2 tZ = photoTilt(uPhotoNormal, uvZ, dxZ, dyZ);
    wTilt = vec3(0.0, tX.y, -tX.x * sx) * wt.x + vec3(tY.x, 0.0, -tY.y * sy) * wt.y + vec3(tZ.x * sz, tZ.y, 0.0) * wt.z;
  }
  diffuseColor.rgb *= detail;
  wRough = clamp(uRough + armG, 0.06, 1.0);
}
`;

const MATERIALS = new Map();
function surfaceMaterial(surface) {
  let mat = MATERIALS.get(surface);
  if (mat) return mat;
  const S = SURFACES[surface];
  const p = S.photo && photosOn() ? S.photo() : null;
  mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: S.rough, metalness: 0, side: THREE.DoubleSide });
  const u = {
    uPhotoMap: { value: p?.map ?? null },
    uPhotoArm: { value: p?.arm ?? null },
    uPhotoNormal: { value: p?.normal ?? null },
    uPhotoMetres: { value: p?.metres ?? 1 },
    uPhotoAmount: { value: p ? 1 : 0 },
    uSat: { value: 0.35 }, // (some of the photo's own hue: rust is rust, the code says how much)
    uBump: { value: p ? S.bump : 0 },
    uRough: { value: S.rough },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${VERT_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOUR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = wRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (wTilt.x * vAxX + wTilt.y * vAxY + wTilt.z * vAxZ) * uBump);');
  };
  mat.customProgramCacheKey = () => `divesites-surface-${photosOn()}`;
  MATERIALS.set(surface, mat);
  return mat;
}

// The buoy over a spot: a float and a pole, with the diver-down flag (red,
// with a white stripe from the hoist to the corner of the fly) on it, to be
// seen from the shore. Built with its foot at the origin.
function makeBuoy(withFloat) {
  const soup = new Soup();
  soup.on('plain');
  const orange = colour(0xe0521b, () => 0.5, 0);
  const white = colour(0xf1ece0, () => 0.5, 0);
  const red = colour(0xc4201c, () => 0.5, 0);
  if (withFloat) {
    soup.add(cyl(0.34, 0.34, 0.5, 12), orange, { at: [0, 0.05, 0] });
    soup.add(cyl(0.34, 0.1, 0.25, 12), white, { at: [0, 0.4, 0] });
  }
  soup.add(cyl(0.03, 0.03, 2.2, 5), white, { at: [0, 1.5, 0] });
  // the flag: two triangles, red and white, at the top of the pole
  const tri = (pts, color) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    soup.add(g, color);
  };
  const W = 0.9;
  const H = 0.65;
  const y0 = 1.75;
  tri([[0.03, y0, 0], [W, y0, 0], [0.03, y0 + H, 0]], red);
  tri([[W, y0, 0], [W, y0 + H, 0], [0.03, y0 + H, 0]], red);
  tri([[0.03, y0 + H * 0.5, 0.001], [W, y0 + H, 0.001], [W * 0.55, y0 + H, 0.001]], white);
  tri([[0.03, y0, 0.001], [W * 0.45, y0, 0.001], [W, y0 + H, 0.001]], white);
  return soup.build().plain;
}

// A spot, built. rel(x, z) -> m the bed is above the spot's middle, in the
// spot's own frame (x east, z south, before yaw is applied: the object is
// turned as a whole).
export function buildSpot(spot, bedAt) {
  const rng = mulberry32(spot.seed);
  const soup = new Soup();
  // the spot is built in its own frame and then turned (yaw) and scaled as a
  // whole: what the bed is under a point of it is asked in the world's
  const c = Math.cos(spot.yaw);
  const n = Math.sin(spot.yaw);
  const rel = (lx, lz) => bedAt((lx * c + lz * n) * spot.size, (-lx * n + lz * c) * spot.size) / spot.size;
  const object = new THREE.Group();
  const inner = new THREE.Group();
  BUILD[spot.kind](spot, rng, rel, soup, inner);
  if (spot.kind === 'ruins') bust(spot, rng, rel, inner);
  for (const [surface, geo] of Object.entries(soup.build())) {
    const mesh = new THREE.Mesh(geo, surfaceMaterial(surface));
    mesh.userData.own = true; // (what's made here is let go of; a model's is shared)
    inner.add(mesh);
  }
  inner.rotation.y = spot.yaw;
  inner.scale.setScalar(spot.size);
  object.add(inner);
  // the buoy: a real navigation buoy if it's here (the flag on a pole from
  // its top), else a float made in code
  const buoyObject = new THREE.Group();
  const flag = new THREE.Mesh(makeBuoy(!MODELS.buoy.want()), surfaceMaterial('plain'));
  flag.userData.own = true;
  const real = MODELS.buoy.want();
  if (real) {
    const b = fitModel(real, { height: 1.7 });
    b.position.y = -0.45; // (its foot is under the water)
    buoyObject.add(b);
    flag.position.y = 1.25;
  }
  buoyObject.add(flag);
  return { object, buoy: { object: buoyObject, y: 0 } };
}

// Let go of what a built spot holds (the shared materials stay).
export function disposeSpot(built) {
  for (const root of [built.object, built.buoy.object]) root.traverse((o) => o.isMesh && o.userData.own && o.geometry.dispose());
}
