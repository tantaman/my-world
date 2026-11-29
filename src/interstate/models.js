// The other vehicles (at night they are mostly their lamps, and what of
// them the headlights catch): a sedan, a pickup and a tractor-trailer,
// each merged into a few draws, one a material. The sedan is modelled
// (sedan.js: a lofted body with its chrome, glass and whitewalls, ported
// from the abduction study); the pickup and the semi are a few rounded
// boxes on wheels. Every model faces +X, its origin on the ground under
// its middle, and says where its lamps are (car-local), for traffic.js to
// light.
//
// The trailer carries the red-and-white conspicuity tape along its sides
// and across its back, which is retroreflective, so a truck ahead shows up
// in the headlights as a dotted outline long before its body does.
import { Group, Mesh, BoxGeometry, CylinderGeometry, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, Color, PlaneGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createTapeMaterial } from './look.js';
import { sedanGeometry, sedanTextures, SEDAN } from './sedan.js';

const PAINTS = ['#2b2f36', '#5a1414', '#1d2a3f', '#6b6b66', '#c9c6bc', '#14301f', '#3a2f26', '#0e0e10', '#8a8478'];

const glass = new MeshPhysicalMaterial({ color: new Color('#05070a'), roughness: 0.08, metalness: 0.3, clearcoat: 1 });
const rubber = new MeshStandardMaterial({ color: new Color('#0c0c0c'), roughness: 0.85 });
const trim = new MeshStandardMaterial({ color: new Color('#121212'), roughness: 0.6 });
const trailerSide = new MeshStandardMaterial({ color: new Color('#b9bab4'), roughness: 0.5, metalness: 0.3 });

// Lamp faces: bright enough to bloom close up (the glints carry them far off).
export const LAMPS = {
  head: { colour: [1.0, 0.9, 0.76], face: 2600 },
  tail: { colour: [1.0, 0.06, 0.03], face: 9 },
  brake: { colour: [1.0, 0.05, 0.02], face: 160 },
  marker: { colour: [1.0, 0.42, 0.05], face: 14 },
};
function lampMaterial(kind, k = 1) {
  const L = LAMPS[kind];
  return new MeshBasicMaterial({ color: new Color(L.colour[0] * L.face * k, L.colour[1] * L.face * k, L.colour[2] * L.face * k), toneMapped: false });
}
const headMat = lampMaterial('head');
const tailMat = lampMaterial('tail');
const markerMat = lampMaterial('marker');

// Conspicuity tape: alternating red and white lengths of retroreflective sheeting.
const tape = createTapeMaterial();

// The sedan's own: plated metal; lenses coloured by vertex (corner lamps,
// reversing lamps, side markers); and, parked, the head and tail lamps'
// lenses unlit, clear over a reflector and deep red.
const chrome = new MeshPhysicalMaterial({ color: new Color('#e4e3df'), metalness: 1, roughness: 0.16 });
const lens = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
const parkedHead = new MeshPhysicalMaterial({ color: new Color('#bdbdb5'), roughness: 0.18, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 });
const parkedTail = new MeshPhysicalMaterial({ color: new Color('#3a0402'), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 });
// Its paint: the colour, multiplied by the atlas's shade (seams, dirt, the
// vinyl top), its roughness and relief from the atlas's surface, under a
// clearcoat. How much coat is the shade's red (three.js reads a coat map's
// red, and the surface's red is its height): all of it on the paint, less
// on the vinyl and the dirt, none in the seams; its roughness follows the
// surface's. One material a paint; the wheels' faces one.
const SEDAN_PAINT = { metal: 0.15, bump: 1.2, coatRough: 0.35 };
const sedanPaints = new Map();
function sedanPaint(i) {
  if (!sedanPaints.has(i)) {
    const { shade, surface } = sedanTextures();
    sedanPaints.set(i, new MeshPhysicalMaterial({
      color: new Color(PAINTS[i]), map: shade, roughness: 1, roughnessMap: surface, bumpMap: surface, bumpScale: SEDAN_PAINT.bump,
      metalness: SEDAN_PAINT.metal, clearcoat: 1, clearcoatMap: shade, clearcoatRoughness: SEDAN_PAINT.coatRough, clearcoatRoughnessMap: surface,
    }));
  }
  return sedanPaints.get(i);
}
let hub = null;
function hubMaterial() {
  if (!hub) {
    const t = sedanTextures();
    hub = new MeshStandardMaterial({ map: t.hub, roughness: 1, roughnessMap: t.hubSurface, metalness: 1, metalnessMap: t.hubSurface });
  }
  return hub;
}

function paint(hex) {
  return new MeshPhysicalMaterial({ color: new Color(hex), roughness: 0.35, metalness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.1 });
}

const box = (w, h, d, x, y, z, r = 0) => {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, r) : new BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
};

function wheels(list, axles, half, r = 0.34, w = 0.24) {
  for (const x of axles) {
    for (const z of [-half, half]) {
      const g = new CylinderGeometry(r, r, w, 14);
      g.rotateX(Math.PI / 2);
      g.translate(x, r, z);
      list.push(g.toNonIndexed());
    }
  }
}

function assemble(groups) {
  const out = new Group();
  for (const [material, geoms] of groups) {
    if (!geoms.length) continue;
    const mesh = new Mesh(mergeGeometries(geoms.map((g) => (g.index ? g.toNonIndexed() : g))), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

// A sedan: a long early-eighties four-door, 5.08 m over its bumpers.
// lit: false parks it, its lamps' lenses dark.
export function sedan(paintIndex = 0, { lit = true } = {}) {
  const materials = {
    body: sedanPaint(paintIndex % PAINTS.length), chrome, glass, trim, rubber, hub: hubMaterial(), lens,
    head: lit ? headMat : parkedHead, tail: lit ? tailMat : parkedTail,
  };
  const model = new Group();
  for (const [slot, geometry] of sedanGeometry()) {
    const mesh = new Mesh(geometry, materials[slot]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    model.add(mesh);
  }
  const lamps = { head: SEDAN.lamps.head.map((p) => [...p]), tail: SEDAN.lamps.tail.map((p) => [...p]), marker: [] };
  return { model, lamps, length: SEDAN.length, kind: 'car' };
}

// A pickup: a cab and a bed, higher.
export function pickup(paintIndex = 0) {
  const p = paint(PAINTS[(paintIndex + 3) % PAINTS.length]);
  const body = [box(5.6, 0.8, 1.98, 0, 0.88, 0, 0.1), box(1.8, 0.62, 1.88, 0.55, 1.6, 0, 0.12)];
  const bed = [box(2.3, 0.08, 1.8, -1.6, 1.3, 0)];
  const tyres = [];
  wheels(tyres, [-1.7, 1.7], 0.86, 0.4, 0.28);
  const lamps = {
    head: [[2.8, 0.95, -0.7], [2.8, 0.95, 0.7]],
    tail: [[-2.8, 1.0, -0.8], [-2.8, 1.0, 0.8]],
    marker: [[0.9, 1.95, -0.5], [0.9, 1.95, 0], [0.9, 1.95, 0.5]],
  };
  const model = assemble([[p, body], [trim, bed], [rubber, tyres],
    [headMat, lamps.head.map(([x, y, z]) => box(0.04, 0.2, 0.36, x, y, z))],
    [tailMat, lamps.tail.map(([x, y, z]) => box(0.04, 0.3, 0.16, x, y, z))],
    [markerMat, lamps.marker.map(([x, y, z]) => box(0.06, 0.04, 0.08, x, y, z))]]);
  return { model, lamps, length: 5.6, kind: 'car' };
}

// A tractor-trailer: an 18 m rig, the trailer outlined in amber markers and tape.
export function semi(paintIndex = 0) {
  const p = paint(['#7a1210', '#1b2c4d', '#e6e4dc', '#1a1a1a', '#2f4a2a'][paintIndex % 5]);
  const L = 16.2;
  const tx = -1.6;                       // the trailer's middle, from the rig's
  const cab = [box(2.3, 2.1, 2.48, 6.9, 1.9, 0, 0.18), box(2.0, 0.9, 2.3, 5.4, 3.0, 0, 0.3), box(1.4, 0.9, 2.4, 7.5, 1.0, 0, 0.1)];
  const trailer = [box(L, 2.8, 2.6, tx, 2.65, 0, 0.04)];
  const under = [box(L - 1, 0.2, 2.2, tx, 1.12, 0), box(3.4, 0.3, 1.0, 5.6, 1.0, 0)];
  const tyres = [];
  wheels(tyres, [7.2, 4.9, 3.6], 1.05, 0.52, 0.3);
  wheels(tyres, [tx - L / 2 + 1.6, tx - L / 2 + 2.9], 1.05, 0.52, 0.3);
  const rear = tx - L / 2;
  const lamps = {
    head: [[8.07, 1.0, -0.95], [8.07, 1.0, 0.95]],
    tail: [[rear - 0.02, 1.15, -1.0], [rear - 0.02, 1.15, 1.0]],
    marker: [],
  };
  // Amber markers down each side, red ID lamps across the back's top, amber over the cab.
  for (let x = rear + 0.6; x < tx + L / 2; x += 3.0) for (const z of [-1.31, 1.31]) lamps.marker.push([x, 1.2, z]);
  for (const z of [-0.3, 0, 0.3]) lamps.marker.push([8.0, 3.45, z]);
  const idLamps = [[rear - 0.02, 4.0, -0.25], [rear - 0.02, 4.0, 0], [rear - 0.02, 4.0, 0.25], [rear - 0.02, 4.0, -1.2], [rear - 0.02, 4.0, 1.2]];
  lamps.tail.push(...idLamps);
  // The tape: strips along the bottom of each side, and across the back.
  const strips = [];
  for (const z of [-1.302, 1.302]) {
    const g = new PlaneGeometry(L - 0.4, 0.05);
    // (a plane faces +Z: turn the left side's to face out, -Z)
    if (z < 0) g.rotateY(Math.PI);
    g.translate(tx, 1.4, z);
    strips.push(g);
  }
  const back = new PlaneGeometry(2.4, 0.05);
  back.rotateY(-Math.PI / 2);
  back.translate(rear - 0.03, 1.45, 0);
  strips.push(back);
  const model = assemble([[p, cab], [trailerSide, trailer], [trim, under], [rubber, tyres],
    [headMat, lamps.head.map(([x, y, z]) => box(0.04, 0.22, 0.45, x, y, z))],
    [tailMat, lamps.tail.map(([x, y, z]) => box(0.04, 0.1, 0.18, x, y, z))],
    [markerMat, lamps.marker.map(([x, y, z]) => box(0.1, 0.06, 0.04, x, y, z))]]);
  const tapeMesh = new Mesh(mergeGeometries(strips.map((g) => g.toNonIndexed())), tape);
  model.add(tapeMesh);
  return { model, lamps, length: 18.4, kind: 'truck' };
}
