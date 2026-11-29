// What a motel is put together from (motel.js lays it out): its materials,
// and the small things made the same everywhere, built as geometry in the
// lot's frame and handed to a Kit, which merges everything of a material
// into one mesh. Doors in steel frames with a lever, a kick plate and a
// number; windows in aluminium with glass that reflects the night and
// curtains behind; the air conditioner under each window, its grille, its
// drip; a lantern by each door; concrete wheel stops; the lot's lamps,
// a shoebox on an arm on a square pole on a concrete base; the ice and soda
// machines; a dumpster; a white resin chair or two.
//
// The surfaces are the weathered material (weathered.js): photographed
// paint, concrete and shingle under the code's colours, streaked, dirtied,
// damp. What gives light is lit (look.js createLitMaterial). The pictures
// on things (numbers, the soda machine's front, the grilles) are painted
// on canvases here.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createLitMaterial } from './look.js';
import { createWeatheredMaterial } from './weathered.js';

// Linear colours, by motel (each takes one of each).
export const PALETTE = {
  walls: [[0.42, 0.33, 0.25], [0.36, 0.4, 0.36], [0.46, 0.42, 0.33], [0.3, 0.35, 0.38], [0.5, 0.44, 0.38]],
  bands: [[0.16, 0.1, 0.07], [0.08, 0.14, 0.12], [0.2, 0.14, 0.08], [0.06, 0.09, 0.14], [0.22, 0.08, 0.06]],
  trim: [[0.05, 0.2, 0.2], [0.26, 0.05, 0.04], [0.08, 0.12, 0.22], [0.22, 0.16, 0.04], [0.04, 0.04, 0.045]],
  doors: [[0.04, 0.16, 0.17], [0.22, 0.04, 0.03], [0.1, 0.06, 0.035], [0.3, 0.24, 0.08], [0.16, 0.16, 0.15]],
};

export const LIGHT = {
  lot: { colour: [1.0, 0.6, 0.26], power: 520, range: 34 },   // high-pressure sodium: candela down, m
  door: { colour: [1.0, 0.74, 0.46], power: 40, range: 9 },    // a 60 W bulb in a lantern
  lensLot: 22,         // the luminaire's lens, seen (cd/m^2 in the picture's units): orange, not white
  lensDoor: 6,
};

// Shared things, made once.
let shared = null;
function sharedMaterials() {
  if (shared) return shared;
  shared = {
    soffit: createWeatheredMaterial({ colour: [0.42, 0.4, 0.35], courses: null, streaks: 0.25, dirt: 0, outdoors: 0, rough: 0.9 }),
    walk: createWeatheredMaterial({ photo: 'concrete', colour: [0.2, 0.195, 0.18], streaks: 0, dirt: 0.2, dirtHeight: 0.05, outdoors: 0.35, rough: 0.85, sat: 0.15 }),
    concrete: createWeatheredMaterial({ photo: 'concrete', colour: [0.27, 0.26, 0.24], streaks: 0.3, dirt: 0.7, dirtHeight: 0.12, outdoors: 1, rough: 0.9, sat: 0.15 }),
    shingle: createWeatheredMaterial({ photo: 'shingle', colour: [0.075, 0.07, 0.068], streaks: 0.5, dirt: 0, outdoors: 1, rough: 0.92, bump: 1.2, sat: 0.2 }),
    yellow: createWeatheredMaterial({ colour: [0.48, 0.33, 0.04], streaks: 0.2, dirt: 0.6, dirtHeight: 0.1, outdoors: 1, rough: 0.7 }),
    aluminium: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.32, 0.31, 0.29), metalness: 0.85, roughness: 0.42 }),
    steel: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.18, 0.18, 0.18), metalness: 0.7, roughness: 0.5 }),
    stainless: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.5, 0.49), metalness: 0.95, roughness: 0.28 }),
    brass: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.62, 0.48, 0.24), metalness: 1, roughness: 0.32 }),
    rubber: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.02, 0.02, 0.02), roughness: 0.85 }),
    housing: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.06, 0.06, 0.06), metalness: 0.5, roughness: 0.55 }),
    beige: createWeatheredMaterial({ colour: [0.42, 0.39, 0.32], streaks: 0.5, dirt: 0.2, outdoors: 0.3, rough: 0.6, metal: 0.2 }),
    resin: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.6, 0.6, 0.57), roughness: 0.55 }),
    dumpster: createWeatheredMaterial({ colour: [0.035, 0.09, 0.05], streaks: 0.8, dirt: 0.9, dirtHeight: 0.5, outdoors: 1, rough: 0.6, metal: 0.4 }),
    // glass that only reflects: black, added over what's behind it
    glass: new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.04, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    lensLot: createLitMaterial([1.0, 0.72, 0.42], LIGHT.lensLot),
    lensDoor: createLitMaterial([1.0, 0.8, 0.55], LIGHT.lensDoor),
    grille: new THREE.MeshStandardMaterial({ map: grilleTexture(), color: new THREE.Color(0.5, 0.48, 0.42), roughness: 0.6, metalness: 0.3 }),
    curtainLit: createLitMaterial([1.0, 0.66, 0.36], 0.8, { map: curtainTexture() }),
    curtainTv: createLitMaterial([0.42, 0.55, 1.0], 0.55, { map: curtainTexture() }),
    curtainDark: new THREE.MeshStandardMaterial({ map: curtainTexture(), color: new THREE.Color(0.09, 0.07, 0.05), roughness: 0.95 }),
    soda: createLitMaterial([1, 1, 1], 2.2, { map: sodaTexture() }),
    iceSign: createLitMaterial([1, 1, 1], 2.0, { map: iceTexture() }),
  };
  shared.glass.envMapIntensity = 1.4;
  return shared;
}

// Each motel's own: its paint.
export function motelMaterials(style) {
  const S = sharedMaterials();
  const k = (list) => list[style % list.length];
  return {
    ...S,
    wall: createWeatheredMaterial({ colour: k(PALETTE.walls), band: { colour: k(PALETTE.bands), height: 0.55 }, courses: [0.4, 0.2], streaks: 0.45, dirt: 0.5, dirtHeight: 0.5, outdoors: 0.6, rough: 0.88 }),
    trim: createWeatheredMaterial({ colour: k(PALETTE.trim), streaks: 0.3, dirt: 0.3, outdoors: 0.7, rough: 0.6, vary: 0.08 }),
    door: createWeatheredMaterial({ colour: k(PALETTE.doors), streaks: 0.15, dirt: 0.35, dirtHeight: 0.35, outdoors: 0.2, rough: 0.42, vary: 0.06, bump: 0.4 }),
  };
}

// Geometry to merge, by material; merged once, at the end.
export class Kit {
  constructor() {
    this.parts = new Map();
  }
  add(material, geometry) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(g);
    return g;
  }
  // into `parent`, a mesh a material
  build(parent) {
    for (const [material, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material);
      mesh.castShadow = !material.transparent && !material.isMeshBasicMaterial;
      mesh.receiveShadow = !material.isMeshBasicMaterial;
      parent.add(mesh);
      for (const g of list) g.dispose();
    }
    this.parts.clear();
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _y = new THREE.Vector3(0, 1, 0);

// Where a part goes: a place and a turn about y, applied to geometry made at the origin.
export function placed(g, x, y, z, ry = 0, m = null) {
  _q.setFromAxisAngle(_y, ry);
  _m.compose(_p.set(x, y, z), _q, _s);
  g.applyMatrix4(_m);
  if (m) g.applyMatrix4(m);
  return g;
}

// A box standing on y (its bottom at y), and the same with rounded edges.
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
export const rbox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)).translate(0, h / 2, 0);
export const cyl = (rt, rb, h, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg).translate(0, h / 2, 0);

// ── Things a room has (in a row's own frame: x along it, the front wall at
// z = 0 facing -z, y up from the lot), each passed `at` (the row's matrix) ─

// The door: steel frame, the slab set in it, lever, kick plate.
export function door(kit, M, x, at) {
  const W = 0.92;
  const H = 2.1;
  const t = 0.05;
  const base = 0.15;   // the walk's top
  kit.add(M.trim, placed(box(W + 2 * t, t, 0.08), x, base + H, -0.02, 0, at));
  kit.add(M.trim, placed(box(t, H, 0.08), x - W / 2 - t / 2, base, -0.02, 0, at));
  kit.add(M.trim, placed(box(t, H, 0.08), x + W / 2 + t / 2, base, -0.02, 0, at));
  kit.add(M.door, placed(rbox(W, H - 0.01, 0.05, 0.008), x, base, -0.03, 0, at));
  kit.add(M.brass, placed(box(W - 0.06, 0.24, 0.006), x, base + 0.03, -0.058, 0, at));
  kit.add(M.brass, placed(rbox(0.05, 0.06, 0.05, 0.015), x + W / 2 - 0.1, base + 0.98, -0.075, 0, at));
  kit.add(M.brass, placed(rbox(0.14, 0.025, 0.03, 0.01), x + W / 2 - 0.15, base + 0.995, -0.105, 0, at));
  kit.add(M.steel, placed(cyl(0.012, 0.012, 0.01, 8).rotateX(Math.PI / 2), x, base + 1.5, -0.06, 0, at));
}

// The window: an aluminium frame, glass that reflects, curtains behind
// (`curtain`: the material, lit or dark), a sill.
export function window(kit, M, x, curtain, at) {
  const W = 1.8;
  const H = 1.25;
  const y0 = 0.95;
  const t = 0.045;
  kit.add(curtain, placed(new THREE.PlaneGeometry(W - 2 * t, H - 2 * t).rotateY(Math.PI).translate(0, H / 2, 0), x, y0, -0.015, 0, at));
  kit.add(M.glass, placed(new THREE.PlaneGeometry(W - 2 * t, H - 2 * t).rotateY(Math.PI).translate(0, H / 2, 0), x, y0, -0.035, 0, at));
  kit.add(M.aluminium, placed(box(W, t, 0.06), x, y0, -0.03, 0, at));
  kit.add(M.aluminium, placed(box(W, t, 0.06), x, y0 + H - t, -0.03, 0, at));
  kit.add(M.aluminium, placed(box(t, H, 0.06), x - W / 2 + t / 2, y0, -0.03, 0, at));
  kit.add(M.aluminium, placed(box(t, H, 0.06), x + W / 2 - t / 2, y0, -0.03, 0, at));
  kit.add(M.aluminium, placed(box(t * 0.8, H, 0.05), x + 0.1, y0, -0.035, 0, at));
  kit.add(M.concrete, placed(box(W + 0.16, 0.06, 0.12), x, y0 - 0.06, -0.06, 0, at));
}

// The air conditioner through the wall under the window, with its grille.
export function airConditioner(kit, M, x, at) {
  kit.add(M.beige, placed(rbox(1.06, 0.42, 0.34, 0.02), x, 0.3, -0.17, 0, at));
  kit.add(M.grille, placed(new THREE.PlaneGeometry(0.92, 0.3).rotateY(Math.PI).translate(0, 0.15, 0), x, 0.36, -0.342, 0, at));
}

// A lantern on the wall by the door: a dark cage round a lit lens. Gives
// where its light comes from, in the row's frame.
export function lantern(kit, M, x, at) {
  const y = 2.05;
  kit.add(M.housing, placed(box(0.12, 0.2, 0.04), x, y, -0.02, 0, at));
  kit.add(M.housing, placed(rbox(0.18, 0.05, 0.16, 0.01), x, y + 0.27, -0.1, 0, at));
  kit.add(M.lensDoor, placed(box(0.13, 0.22, 0.11), x, y + 0.04, -0.1, 0, at));
  kit.add(M.housing, placed(box(0.16, 0.03, 0.14), x, y + 0.01, -0.1, 0, at));
  return new THREE.Vector3(x, y + 0.16, -0.22).applyMatrix4(at);
}

// A concrete wheel stop, some painted yellow on top.
export function wheelStop(kit, M, x, z, ry, painted, at) {
  kit.add(M.concrete, placed(rbox(1.8, 0.13, 0.16, 0.025), x, 0.0, z, ry, at));
  if (painted) kit.add(M.yellow, placed(box(1.6, 0.005, 0.1), x, 0.131, z, ry, at));
}

// ── Things that stand on the lot (in the lot's frame) ────────────────────────

// A lot lamp: concrete base, square pole, an arm, a shoebox with its lens
// under it. Gives where its light comes from.
export function lotLamp(kit, M, x, z, ry, height = 9) {
  kit.add(M.concrete, placed(cyl(0.32, 0.36, 0.75, 16), x, 0, z));
  kit.add(M.steel, placed(box(0.2, height - 0.75, 0.2), x, 0.75, z));
  kit.add(M.steel, placed(box(0.34, 0.03, 0.34), x, 0.75, z));
  const ax = -Math.sin(ry);
  const az = -Math.cos(ry);
  kit.add(M.steel, placed(box(0.09, 0.09, 1.3), x + ax * 0.65, height - 0.2, z + az * 0.65, ry));
  const hx = x + ax * 1.55;
  const hz = z + az * 1.55;
  kit.add(M.housing, placed(rbox(0.6, 0.2, 0.9, 0.04), hx, height - 0.32, hz, ry));
  kit.add(M.lensLot, placed(box(0.48, 0.02, 0.74), hx, height - 0.34, hz, ry));
  return new THREE.Vector3(hx, height - 0.45, hz);
}

// The ice machine: stainless, ICE lit along its top.
export function iceMachine(kit, M, x, z, ry) {
  kit.add(M.stainless, placed(rbox(0.85, 1.75, 0.8, 0.03), x, 0.15, z, ry));
  kit.add(M.iceSign, placed(new THREE.PlaneGeometry(0.75, 0.24).rotateY(Math.PI).translate(0, 0.12, 0), x - Math.sin(ry) * 0.405, 1.6, z - Math.cos(ry) * 0.405, ry));
  kit.add(M.steel, placed(box(0.5, 0.35, 0.04), x - Math.sin(ry) * 0.41, 0.75, z - Math.cos(ry) * 0.41, ry));
}

// The soda machine: its lit front, a dark body.
export function sodaMachine(kit, M, x, z, ry) {
  kit.add(M.housing, placed(rbox(1.0, 1.85, 0.82, 0.03), x, 0.15, z, ry));
  kit.add(M.soda, placed(new THREE.PlaneGeometry(0.92, 1.66).rotateY(Math.PI).translate(0, 0.83, 0), x - Math.sin(ry) * 0.412, 0.24, z - Math.cos(ry) * 0.412, ry));
}

// The dumpster: a steel bin, its lids, its skids.
export function dumpster(kit, M, x, z, ry) {
  kit.add(M.dumpster, placed(rbox(1.9, 1.25, 1.5, 0.05), x, 0.12, z, ry));
  const lid = (dx) => placed(rbox(0.93, 0.05, 1.62, 0.02).rotateX(-0.08), dx, 1.4, 0, 0);
  for (const dx of [-0.48, 0.48]) kit.add(M.rubber, placed(lid(dx), x, 0, z, ry));
  for (const dz of [-0.6, 0.6]) kit.add(M.steel, placed(box(2.0, 0.12, 0.12).translate(0, 0, dz), x, 0, z, ry));
}

// A white resin chair, the kind left outside a door.
export function chair(kit, M, x, z, ry, at = null) {
  const g = [];
  g.push(box(0.46, 0.04, 0.44).translate(0, 0.42, 0));
  g.push(box(0.46, 0.42, 0.04).rotateX(-0.18).translate(0, 0.62, 0.22));
  for (const [a, b] of [[-0.2, -0.19], [0.2, -0.19], [-0.2, 0.19], [0.2, 0.19]]) g.push(box(0.04, 0.42, 0.04).translate(a, 0, b));
  for (const side of [-1, 1]) g.push(box(0.04, 0.03, 0.42).translate(side * 0.23, 0.62, 0));
  const one = mergeGeometries(g.map((x) => x.toNonIndexed()));
  kit.add(M.resin, placed(one, x, 0.15, z, ry, at));
}

// ── The pictures ─────────────────────────────────────────────────────────────

function canvas(w, h, draw) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Drawn curtains with a lamp behind them: folds, and a gap where they don't quite meet.
function curtainTexture() {
  return canvas(256, 128, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      const fold = 0.6 + 0.2 * Math.sin(x * 0.29) + 0.08 * Math.sin(x * 0.83 + 1) + 0.04 * Math.sin(x * 2.1);
      const gap = Math.exp(-(((x - 142) / 5) ** 2)) * 0.9;
      const v = Math.min(1, fold + gap);
      for (let y = 0; y < h; y += 2) {
        const hem = y > h - 10 ? 0.72 : y < 6 ? 0.8 : 1;
        const l = Math.round(255 * v * hem);
        g.fillStyle = `rgb(${l},${l},${l})`;
        g.fillRect(x, y, 1, 2);
      }
    }
  });
}

// The air conditioner's grille: horizontal louvres.
function grilleTexture() {
  return canvas(128, 64, (g, w, h) => {
    g.fillStyle = '#9a958a';
    g.fillRect(0, 0, w, h);
    for (let y = 4; y < h - 2; y += 5) {
      g.fillStyle = '#2a2824';
      g.fillRect(4, y, w - 8, 2);
    }
  });
}

// The soda machine's front: a lit panel, its words, a column of buttons.
function sodaTexture() {
  return canvas(256, 460, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#8c1410');
    grad.addColorStop(0.5, '#c42a1c');
    grad.addColorStop(1, '#8c1410');
    g.fillStyle = grad;
    g.fillRect(0, 0, w * 0.74, h);
    g.fillStyle = '#151515';
    g.fillRect(w * 0.74, 0, w * 0.26, h);
    g.fillStyle = '#fff6e8';
    g.font = 'bold italic 46px Georgia, serif';
    g.textAlign = 'center';
    g.save();
    g.translate(w * 0.37, h * 0.5);
    g.rotate(-Math.PI / 2);
    g.fillText('Ice Cold Drinks', 0, 16);
    g.restore();
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 3 === 0 ? '#f0e0b0' : '#d8d0c0';
      g.fillRect(w * 0.79, 30 + i * 34, w * 0.16, 22);
    }
    g.fillStyle = '#333';
    g.fillRect(w * 0.79, h - 90, w * 0.16, 60);
  });
}

function iceTexture() {
  return canvas(256, 80, (g, w, h) => {
    g.fillStyle = '#0b2a4a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8f6ff';
    g.font = 'bold 64px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ICE', w / 2, h / 2 + 3);
  });
}

// A room's number, on a brass plate.
export function numberTexture(n) {
  return canvas(64, 64, (g) => {
    g.fillStyle = '#b89a52';
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#5a4520';
    g.lineWidth = 3;
    g.strokeRect(2, 2, 60, 60);
    g.fillStyle = '#1a1206';
    g.font = 'bold 38px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), 32, 35);
  });
}
