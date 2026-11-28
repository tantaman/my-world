// The motels: what you pull off the road for at three in the morning. A lot
// off its ramp (or straight off a back road), and on it a single storey of
// rooms in a row under a mansard fascia, a covered walkway along their
// doors, the office at the end with its window lit and a bell on the
// counter, ice and soda machines humming by it, a payphone. Over the lot
// two or three sodium lamps on poles, orange; by the road a tall sign, the
// name on a lit board, MOTEL in red neon, VACANCY in green, one letter not
// quite holding. A few cars stand in front of the rooms whose curtains are
// lit; behind one, a television's blue.
//
// Built per stretch (stream.js), the stretch the lot's middle is in; the
// ramps' paving by whichever stretches they cross. Laid out in the lot's own
// frame: x along the road, z away from it (from the lot's front edge), y up
// from the lot's level. What stands is also handed back as boxes in that
// frame, for walking round (visit.js), and its lights as sources for the
// game's lights (render/lights.js: the few that matter most are lit, and the
// air glows round them).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createStripMaterial, createLitMaterial, createSignMaterial } from './look.js';
import { motelName, MOTEL } from './exits.js';
import { rng } from './noise.js';
import { sedan, pickup } from './models.js';
import { CHUNK } from './ground.js';

export const MOTEL_LOOK = {
  rooms: 12,
  room: { w: 4.2, d: 8.5, h: 3.0 },
  walk: 2.6,              // m of covered walkway in front of the doors
  fascia: 1.1,            // m of sloped mansard over the walkway's roof
  office: { w: 11, d: 10 },
  back: 8,                // m from the lot's back edge to the building's back wall
  walls: [[0.42, 0.3, 0.26], [0.36, 0.38, 0.33], [0.44, 0.4, 0.32], [0.3, 0.34, 0.36]],   // painted block, by motel
  trim: [[0.05, 0.22, 0.22], [0.25, 0.06, 0.05], [0.08, 0.12, 0.2], [0.2, 0.16, 0.05]],
  sodium: { colour: [1.0, 0.58, 0.22], power: 420, range: 30, height: 9 },   // cd, m: pools of orange, dark between
  porch: { colour: [1.0, 0.78, 0.5], power: 14, range: 7 },
  window: [1.0, 0.68, 0.38],
  tv: [0.42, 0.55, 1.0],
  neonRed: [1.0, 0.09, 0.05],
  neonGreen: [0.25, 1.0, 0.35],
};

// What the motel's lot, rooms and sign look like, once (they are shared).
let mats = null;
function materials() {
  if (mats) return mats;
  const stucco = (c) => new THREE.MeshStandardMaterial({ color: new THREE.Color(...c), roughness: 0.92 });
  mats = {
    walls: MOTEL_LOOK.walls.map(stucco),
    trim: MOTEL_LOOK.trim.map(stucco),
    shingle: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.06, 0.045, 0.035), roughness: 0.95 }),
    concrete: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.22, 0.21, 0.19), roughness: 0.9 }),
    door: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.1, 0.06, 0.04), roughness: 0.6 }),
    steel: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.2, 0.2, 0.2), metalness: 0.6, roughness: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.02, 0.02, 0.022), roughness: 0.4 }),
    glassDark: new THREE.MeshStandardMaterial({ color: new THREE.Color(0.01, 0.012, 0.014), roughness: 0.08, metalness: 0.2 }),
    lot: createStripMaterial({ edges: false, stalls: MOTEL_LOOK.room.w }),
    ramp: createStripMaterial({ edges: true }),
    windowLit: createLitMaterial(MOTEL_LOOK.window, 0.85, { map: curtains() }),
    tvLit: createLitMaterial(MOTEL_LOOK.tv, 0.7, { map: curtains() }),
    officeLit: createLitMaterial([1.0, 0.85, 0.62], 2.2),
    porch: createLitMaterial(MOTEL_LOOK.porch.colour, 22),
    sodium: createLitMaterial(MOTEL_LOOK.sodium.colour, 400),
    soda: createLitMaterial([1.0, 0.9, 0.86], 3),
    ice: createLitMaterial([0.6, 0.85, 1.0], 2.4),
  };
  return mats;
}

// Drawn curtains with a lamp behind them: folds, and a gap where they don't
// quite meet.
let curtainTex = null;
function curtains() {
  if (curtainTex) return curtainTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  for (let x = 0; x < 128; x++) {
    const fold = 0.62 + 0.22 * Math.sin(x * 0.55) + 0.08 * Math.sin(x * 1.7 + 1);
    const gap = Math.exp(-(((x - 71) / 3) ** 2)) * 0.9;
    const v = Math.min(1, fold + gap);
    for (let y = 0; y < 64; y++) {
      const hem = y > 58 ? 0.75 : 1;                  // (the canvas is drawn top down)
      g.fillStyle = `rgb(${Math.round(255 * v * hem)},${Math.round(255 * v * hem)},${Math.round(255 * v * hem)})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  curtainTex = new THREE.CanvasTexture(c);
  curtainTex.colorSpace = THREE.SRGBColorSpace;
  return curtainTex;
}

// The neon: letters as glowing tubes on a dark board.
function neonTexture(text, colour, { w = 1024, h = 256, font = 'bold 180px "Arial Black", Arial, sans-serif', dim = -1 } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const [r, gg, b] = colour.map((x) => Math.round(Math.min(1, x) * 255));
  // (each letter on its own, so one can be the one that flickers)
  const widths = [...text].map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, x) => a + x, 0);
  let x = w / 2 - total / 2;
  [...text].forEach((ch, i) => {
    const cx = x + widths[i] / 2;
    x += widths[i];
    if (i === dim) return;
    g.lineWidth = 10;
    g.strokeStyle = `rgb(${r},${gg},${b})`;
    g.shadowColor = `rgb(${r},${gg},${b})`;
    g.shadowBlur = 24;
    g.strokeText(ch, cx, h / 2);
    g.lineWidth = 4;
    g.strokeStyle = '#fff';
    g.shadowBlur = 0;
    g.strokeText(ch, cx, h / 2);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function boardTexture(lines, { w = 1024, h = 400, field = '#f3ead2', ink = '#7a1a12' } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = field;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = ink;
  g.lineWidth = 14;
  g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach(([text, px, y]) => {
    g.font = `bold ${px}px Georgia, "Times New Roman", serif`;
    g.fillText(text, w / 2, y);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function numberTexture(n) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#c9b46a';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#1a1206';
  g.font = 'bold 44px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 32, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const box = (list, w, h, d, x, y, z, ry = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  _q.setFromAxisAngle(_v.set(0, 1, 0), ry);
  _m.compose(_v.set(x, y + h / 2, z), _q, _s);
  g.applyMatrix4(_m);
  list.push(g.index ? g.toNonIndexed() : g);
};
const merged = (list, mat) => {
  if (!list.length) return null;
  const mesh = new THREE.Mesh(mergeGeometries(list), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

export function createMotels({ route }) {
  const seed = route.seed;
  const f = {};

  // The paving of a ramp, or the lot, between s = a and b: a strip whose
  // middle is at w = mid(s), its half width half(s), its level level(s).
  function strip(a, b, mid, half, anchor, step = 4, material) {
    const pos = [];
    const uvs = [];
    const idx = [];
    const n = Math.max(1, Math.ceil((b - a) / step));
    for (let i = 0; i <= n; i++) {
      const s = a + ((b - a) * i) / n;
      route.frame(s, f);
      const base = f.hm + route.lanesW;
      for (const [k, side] of [[0, -1], [1, 1]]) {
        const w = mid(s) + side * half(s);
        const d = base + w;
        const y = route.height(s, d, f) + 0.04;
        pos.push(f.x + f.rx * d - anchor.x, y, f.z + f.rz * d - anchor.z);
        uvs.push(k, s);
      }
      if (i > 0) {
        const o = (i - 1) * 2;
        idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    return mesh;
  }

  const build = (k, { anchor }) => {
    const s0c = k * CHUNK;
    const s1c = s0c + CHUNK;
    const site = route.motelSite(s0c + CHUNK / 2);
    if (site === null) return null;
    const m = route.motelShapeOf(site);
    if (m.span[1] < s0c || m.span[0] > s1c) return null;
    const M = materials();
    const objects = [];
    const lights = [];
    const solids = [];
    const textures = [];
    // The ramps' paving, where they cross this stretch.
    for (const [a, b] of m.ramps) {
      const lo = Math.max(a, s0c);
      const hi = Math.min(b, s1c);
      if (hi > lo) objects.push(strip(lo, hi, m.rampW, () => MOTEL.ramp.half, anchor, 4, M.ramp));
    }
    let motel = null;
    if (site >= s0c && site < s1c) {
      motel = standUp(site, m, anchor, M, objects, lights, solids, textures);
    }
    return {
      objects,
      motel,
      lights,
      dispose() {
        for (const t of textures) t.dispose();
      },
    };
  };

  // The motel itself, in its lot.
  function standUp(site, m, anchor, M, objects, lights, solids, textures) {
    const r = rng(seed, Math.round(site), 717);
    const L = m.lot;
    // (its own frame object: strip() below asks the road for others in `f`)
    const at0 = route.frame(site, {});
    const base = at0.hm + route.lanesW;
    const level = route.height(site, base + (L.near + L.far) / 2, at0);
    const name = motelName(seed, site);
    // The lot: paving the whole of it.
    objects.push(strip(site - L.half, site + L.half, () => (L.near + L.far) / 2, () => (L.far - L.near) / 2, anchor, 6, M.lot));
    // Its frame: x along the road, z away from it, from the lot's front edge.
    const frame = new THREE.Group();
    const fx = at0.x + at0.rx * (base + L.near) - anchor.x;
    const fz = at0.z + at0.rz * (base + L.near) - anchor.z;
    frame.position.set(fx, level + 0.05, fz);
    frame.rotation.y = -at0.theta;
    // (the frame's +x is along the road, +z to the right of it: away from the road)
    objects.push(frame);
    const depth = L.far - L.near;
    const R = MOTEL_LOOK.room;
    const backZ = depth - MOTEL_LOOK.back;          // the rooms' back wall
    const frontZ = backZ - R.d;                       // their front wall, with the doors
    const walkZ = frontZ - MOTEL_LOOK.walk;           // the walkway's edge
    const nRooms = MOTEL_LOOK.rooms;
    const x0 = -L.half + 20 + MOTEL_LOOK.office.w;    // the first room's left side
    const x1 = x0 + nRooms * R.w;
    const style = Math.floor(r() * MOTEL_LOOK.walls.length);
    const walls = [];
    const trim = [];
    const shingle = [];
    const concrete = [];
    const doors = [];
    const darkGlass = [];
    const lit = { window: [], tv: [], office: [], porch: [], soda: [], ice: [], sodium: [] };
    const plain = [];
    // The rooms: one long block, its walkway slab, the roof over both, the fascia.
    box(walls, x1 - x0, R.h, R.d, (x0 + x1) / 2, 0, frontZ + R.d / 2);
    box(concrete, x1 - x0 + MOTEL_LOOK.office.w, 0.18, MOTEL_LOOK.walk, (x0 + x1 - MOTEL_LOOK.office.w) / 2, 0, walkZ + MOTEL_LOOK.walk / 2);
    box(trim, x1 - x0 + MOTEL_LOOK.office.w + 0.6, 0.25, R.d + MOTEL_LOOK.walk + 0.6, (x0 + x1 - MOTEL_LOOK.office.w) / 2, R.h, (walkZ + backZ) / 2);
    {
      // The mansard: a sloped band of shingle along the front, over the walkway.
      const len = x1 - x0 + MOTEL_LOOK.office.w + 0.8;
      const g = new THREE.BoxGeometry(len, MOTEL_LOOK.fascia, 0.25);
      g.rotateX(-0.42);
      g.translate((x0 + x1 - MOTEL_LOOK.office.w) / 2, R.h + 0.25 + MOTEL_LOOK.fascia / 2 - 0.05, walkZ - 0.1);
      shingle.push(g.toNonIndexed());
    }
    solids.push({ x0: x0 - MOTEL_LOOK.office.w, z0: frontZ, x1, z1: backZ, h: R.h });
    // The walkway's posts.
    for (let x = x0 - MOTEL_LOOK.office.w + 0.4; x <= x1 + 0.01; x += R.w) {
      box(trim, 0.16, R.h, 0.16, x, 0.18, walkZ + 0.2);
      solids.push({ x0: x - 0.15, z0: walkZ, x1: x + 0.15, z1: walkZ + 0.4, h: R.h });
    }
    // Each room: a door with its number, a window with curtains (lit, dark,
    // or the television's blue), an air conditioner under it, a lamp by the door.
    const occupied = [];
    for (let i = 0; i < nRooms; i++) {
      const xa = x0 + i * R.w;
      const doorX = xa + 0.9;
      const winX = xa + 2.75;
      box(doors, 0.92, 2.1, 0.06, doorX, 0.18, frontZ - 0.03);
      const num = numberTexture(i + 1);
      textures.push(num);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshStandardMaterial({ map: num, roughness: 0.4, metalness: 0.4 }));
      plate.position.set(doorX, 1.75, frontZ - 0.07);
      plate.rotation.y = Math.PI;
      frame.add(plate);
      const state = r();
      const room = state < 0.38 ? 'lit' : state < 0.46 ? 'tv' : 'dark';
      if (room !== 'dark') occupied.push(i);
      box(room === 'lit' ? lit.window : room === 'tv' ? lit.tv : darkGlass, 1.6, 1.15, 0.05, winX, 1.0, frontZ - 0.03);
      box(trim, 1.8, 0.1, 0.12, winX, 0.92, frontZ - 0.06);
      box(plain, 0.75, 0.45, 0.6, winX, 0.35, frontZ - 0.3);
      box(lit.porch, 0.16, 0.22, 0.08, xa + 1.65, 2.25, frontZ - 0.05);
      // (alternate rooms' lamps are lit: the light sources the game lights from)
      if (i % 2 === 0) lights.push(at(frame, xa + 1.65, 2.3, frontZ - 0.35, MOTEL_LOOK.porch));
      if (room === 'tv') lights.push({ ...at(frame, winX, 1.2, frontZ - 0.8, { colour: MOTEL_LOOK.tv, power: 8, range: 6 }), flicker: 7 });
    }
    // The office: its walls, a big window lit warm, OFFICE over the door.
    const ox = x0 - MOTEL_LOOK.office.w / 2;
    box(walls, MOTEL_LOOK.office.w, R.h, MOTEL_LOOK.office.d, ox, 0, frontZ + MOTEL_LOOK.office.d / 2 - 1.5);
    box(lit.office, 5.5, 1.7, 0.05, ox - 1.5, 0.6, frontZ - 1.53);
    box(doors, 1.0, 2.2, 0.06, ox + 2.8, 0.18, frontZ - 1.53);
    lights.push(at(frame, ox - 1.5, 2.0, frontZ - 2.6, { colour: [1.0, 0.82, 0.58], power: 160, range: 14 }));
    const officeSign = neonTexture('OFFICE', MOTEL_LOOK.neonRed, { w: 512, h: 128, font: 'bold 90px "Arial Black", Arial, sans-serif' });
    textures.push(officeSign);
    const os = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), createLitMaterial([1, 1, 1], 9, { map: officeSign }));
    os.position.set(ox + 2.8, 2.65, frontZ - 1.6);
    os.rotation.y = Math.PI;
    frame.add(os);
    // By the office: the ice and soda machines, and the payphone.
    box(plain, 1.0, 1.8, 0.8, ox + 4.6, 0.18, frontZ - 0.6);
    box(lit.soda, 0.8, 1.5, 0.03, ox + 4.6, 0.3, frontZ - 1.02);
    box(plain, 0.9, 1.5, 0.8, x0 + 0.2, 0.18, walkZ - 0.6);
    box(lit.ice, 0.7, 0.4, 0.03, x0 + 0.2, 1.1, walkZ - 1.02);
    lights.push(at(frame, ox + 4.6, 1.2, frontZ - 1.6, { colour: [0.9, 0.92, 1.0], power: 18, range: 6 }));
    solids.push({ x0: ox + 4.0, z0: frontZ - 1.1, x1: ox + 5.2, z1: frontZ, h: 2 });
    solids.push({ x0: x0 - 0.3, z0: walkZ - 1.1, x1: x0 + 0.7, z1: walkZ - 0.1, h: 2 });
    box(M.steel === null ? plain : plain, 0.12, 2.2, 0.12, ox - 7, 0, walkZ - 3);
    box(plain, 0.7, 0.9, 0.5, ox - 7, 1.4, walkZ - 3.25);
    box(lit.porch, 0.6, 0.06, 0.4, ox - 7, 2.3, walkZ - 3.25);
    solids.push({ x0: ox - 7.4, z0: walkZ - 3.6, x1: ox - 6.6, z1: walkZ - 2.8, h: 2.4 });
    // Sodium lamps on poles over the lot.
    const S = MOTEL_LOOK.sodium;
    for (const px of [-L.half * 0.45, L.half * 0.15, L.half * 0.7].slice(0, 2 + (r() < 0.5 ? 1 : 0))) {
      const pz = walkZ - 9;
      box(plain, 0.22, S.height, 0.22, px, 0, pz);
      box(plain, 1.6, 0.12, 0.12, px - 0.7, S.height - 0.2, pz);
      box(lit.sodium, 0.7, 0.12, 0.35, px - 1.3, S.height - 0.34, pz);
      lights.push(at(frame, px - 1.3, S.height - 0.5, pz, S));
      solids.push({ x0: px - 0.2, z0: pz - 0.2, x1: px + 0.2, z1: pz + 0.2, h: S.height });
    }
    // The cars of those staying, nosed in to their rooms.
    for (const i of occupied.slice(0, 5)) {
      if (r() < 0.25) continue;
      const kind = r() < 0.65 ? sedan : pickup;
      const car = kind(Math.floor(r() * 9)).model;
      const cx = x0 + i * R.w + R.w / 2;
      const cz = walkZ - 3.4;
      car.position.set(cx, 0, cz);
      car.rotation.y = -Math.PI / 2 + (r() - 0.5) * 0.08;
      frame.add(car);
      solids.push({ x0: cx - 1.0, z0: cz - 2.6, x1: cx + 1.0, z1: cz + 2.6, h: 1.5 });
    }
    // The sign by the road: a pole, the name on a lit board, MOTEL in red
    // neon, VACANCY in green (or NO VACANCY), the rates.
    const vacancy = r() < 0.8;
    const flicker = Math.floor(r() * 5);
    const signX = -L.half + 10;
    const signZ = 3;
    const poleH = 11;
    box(plain, 0.4, poleH + 2.2, 0.4, signX, 0, signZ);
    solids.push({ x0: signX - 0.3, z0: signZ - 0.3, x1: signX + 0.3, z1: signZ + 0.3, h: poleH });
    const board = boardTexture([[name.name.toUpperCase(), 120, 150], [name.kind.toUpperCase(), 90, 285]]);
    const motel = neonTexture('MOTEL', MOTEL_LOOK.neonRed, { dim: flicker });
    const motelFlicker = neonTexture('MOTEL', MOTEL_LOOK.neonRed);
    const vac = neonTexture(vacancy ? 'VACANCY' : 'NO VACANCY', MOTEL_LOOK.neonGreen, { w: 1024, h: 200, font: 'bold 120px "Arial Black", Arial, sans-serif' });
    const rates = boardTexture([['COLOR TV · AIR COND.', 64, 120], ['WEEKLY RATES', 64, 230]], { h: 320, field: '#efe6c8', ink: '#1c2a52' });
    textures.push(board, motel, motelFlicker, vac, rates);
    const face = (tex, w, h, y, mat) => {
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat ?? createLitMaterial([1, 1, 1], 1, { map: tex }));
        p.position.set(signX, y, signZ + side * 0.26);
        p.rotation.y = side < 0 ? Math.PI : 0;
        // (a sign by the road faces up and down it: turned a quarter, both ways)
        p.rotation.y += Math.PI / 2;
        p.position.set(signX + side * 0.26, y, signZ);
        frame.add(p);
      }
    };
    const signBox = [];
    box(signBox, 0.5, 3.0, 6.4, signX, poleH - 0.5, signZ);
    box(signBox, 0.4, 1.3, 6.0, signX, poleH - 2.1, signZ);
    box(signBox, 0.4, 1.4, 5.6, signX, poleH - 3.7, signZ);
    const boardLit = createLitMaterial([1.0, 0.95, 0.82], 2.4, { map: board });
    face(board, 6.0, 2.35, poleH + 1.0, boardLit);
    const neonMat = createLitMaterial([1, 1, 1], 9, { map: motel });
    face(motel, 5.6, 1.25, poleH - 1.45, neonMat);
    face(vac, 5.4, 1.05, poleH - 3.0, createLitMaterial([1, 1, 1], 7, { map: vac }));
    face(rates, 5.0, 1.2, poleH - 4.7 + 0.25, createLitMaterial([1.0, 0.96, 0.86], 1.8, { map: rates }));
    lights.push(at(frame, signX, poleH - 1.4, signZ, { colour: MOTEL_LOOK.neonRed, power: 110, range: 18, flicker: 3 }));
    lights.push(at(frame, signX, poleH - 3.0, signZ, { colour: MOTEL_LOOK.neonGreen, power: 60, range: 12 }));
    // The flickering letter: the neon swapped between its two textures now and then.
    const flick = { mat: neonMat, on: motelFlicker, off: motel, next: 0, state: false };

    for (const [list, mat] of [
      [walls, M.walls[style]], [trim, M.trim[style]], [shingle, M.shingle], [concrete, M.concrete], [doors, M.door],
      [darkGlass, M.glassDark], [plain, M.steel], [signBox, M.dark], [lit.window, M.windowLit], [lit.tv, M.tvLit],
      [lit.office, M.officeLit], [lit.porch, M.porch], [lit.soda, M.soda], [lit.ice, M.ice], [lit.sodium, M.sodium],
    ]) {
      const mesh = merged(list, mat);
      if (mesh) frame.add(mesh);
    }
    return { site, name, frame, solids, level, flick, vacancy, front: walkZ };
  }

  // A light source at a point in the lot's frame (the frame isn't in the
  // scene yet: its transform is worked out here).
  function at(frame, x, y, z, { colour, power, range, flicker }) {
    frame.updateMatrix();
    _v.set(x, y, z).applyMatrix4(frame.matrix);
    return { lx: _v.x, ly: _v.y, lz: _v.z, color: colour, power, range, flicker, shadow: power > 400 };
  }

  return { name: 'motels', build };
}

// (RoundedBoxGeometry is kept for the machines' rounded corners, later.)
void RoundedBoxGeometry;
void createSignMaterial;
