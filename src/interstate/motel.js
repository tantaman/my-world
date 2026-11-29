// The motels: what you pull off the road for at three in the morning, as in
// Identity, Kalifornia, The Way of the Gun. A lot off its ramp (or straight
// off a back road), and on it a single storey of rooms in an L: a row along
// the back with the office at its end and a wing coming forward, under a
// shingled mansard over a covered walk, posts along its edge, a gutter and
// downspouts; numbered steel doors with a lantern by each, aluminium
// windows with the curtains drawn (a lamp on behind some, a television's
// blue behind one), an air conditioner under each; the office's window lit,
// its counter and its keys behind the glass; ice and soda machines, a
// payphone, a dumpster, a chair outside a door; concrete wheel stops and a
// few cars nosed in, maybe a rig asleep at the front of the lot; sodium
// lamps over it all on their poles; a service drop from a wooden pole by
// the road; and by the road a tall sign, the name on a lit board, MOTEL in
// red neon (one letter not quite holding), VACANCY in green, an arrow, the
// rates.
//
// Built per stretch (stream.js), the stretch the lot's middle is in; the
// ramps' paving by whichever stretches they cross. Laid out in the lot's own
// frame: x along the road from the lot's middle, z away from it from the
// lot's front edge, y up from the lot's level, its parts merged by material
// (motelKit.js). What stands is also handed back as boxes in that frame, for
// walking round (visit.js); its lamps, for the road's own lights (lamps.js);
// and what else gives light, as sources for the game's lights
// (render/lights.js), so the air glows round it all.
import * as THREE from 'three';
import { createStripMaterial, createLitMaterial, plain } from './look.js';
import { motelName, MOTEL } from './exits.js';
import { rng } from './noise.js';
import { sedan, semi } from './models.js';
import { CHUNK } from './ground.js';
import { lotMaterial, PUDDLE_UNIFORMS } from './puddles.js';
import {
  Kit, motelMaterials, placed, box, rbox, cyl, door, window, airConditioner, lantern, wheelStop, lotLamp,
  iceMachine, sodaMachine, dumpster, chair, numberTexture, LIGHT,
} from './motelKit.js';

export const MOTEL_LOOK = {
  room: { w: 4.2, d: 8.5, h: 3.0 },
  walk: 2.6,              // m of covered walk in front of the doors
  mansard: { rise: 1.1, run: 0.8 },
  back: 8,                // m from the lot's back edge to the rooms' back wall
  main: 12,               // rooms along the back
  wing: 6,                // rooms in the wing coming forward
  office: { w: 11, forward: 1.5 },
  corner: 4,              // m between the back row's last room and the wing's walk
  neonRed: [1.0, 0.09, 0.05],
  neonGreen: [0.25, 1.0, 0.35],
  neonAmber: [1.0, 0.55, 0.08],
};

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const rowMatrix = (x, z, turn) => new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), _q.setFromAxisAngle(Y, turn), ONE);
const turnOf = (m) => Math.atan2(m.elements[8], m.elements[0]);

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}
function texture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The neon: letters as glowing tubes on a painted backer (each letter on its
// own, so one can be the one that doesn't hold).
function neonTexture(text, colour, { w = 1024, h = 256, font = 'bold 180px "Arial Black", Arial, sans-serif', dim = -1, backing = '#000' } = {}) {
  const [c, g] = canvas(w, h);
  g.fillStyle = backing;
  g.fillRect(0, 0, w, h);
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const [r, gg, b] = colour.map((x) => Math.round(Math.min(1, x) * 255));
  const widths = [...text].map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, x) => a + x, 0);
  let x = w / 2 - total / 2;
  [...text].forEach((ch, i) => {
    const cx = x + widths[i] / 2;
    x += widths[i];
    if (i === dim) {
      // (out: the tube's glass, dull)
      g.lineWidth = 6;
      g.strokeStyle = 'rgb(46,22,18)';
      g.strokeText(ch, cx, h / 2);
      return;
    }
    g.lineWidth = 10;
    g.strokeStyle = `rgb(${r},${gg},${b})`;
    g.shadowColor = `rgb(${r},${gg},${b})`;
    g.shadowBlur = 22;
    g.strokeText(ch, cx, h / 2);
    g.lineWidth = 3.5;
    g.strokeStyle = '#fff';
    g.shadowBlur = 0;
    g.strokeText(ch, cx, h / 2);
  });
  return texture(c);
}

// An arrow in neon tube, pointing along +u.
function arrowTexture(colour, backing) {
  const [c, g] = canvas(512, 256);
  g.fillStyle = backing;
  g.fillRect(0, 0, 512, 256);
  const [r, gg, b] = colour.map((x) => Math.round(Math.min(1, x) * 255));
  const path = () => {
    g.beginPath();
    g.moveTo(40, 100);
    g.lineTo(330, 100);
    g.lineTo(330, 50);
    g.lineTo(470, 128);
    g.lineTo(330, 206);
    g.lineTo(330, 156);
    g.lineTo(40, 156);
    g.closePath();
  };
  g.lineJoin = 'round';
  g.lineWidth = 12;
  g.strokeStyle = `rgb(${r},${gg},${b})`;
  g.shadowColor = g.strokeStyle;
  g.shadowBlur = 22;
  path();
  g.stroke();
  g.shadowBlur = 0;
  g.lineWidth = 4;
  g.strokeStyle = '#fff';
  path();
  g.stroke();
  return texture(c);
}

// A lit board: words on a light field (lit from inside by tubes, a little
// brighter along its middle), each line fitted to the width.
function boardTexture(lines, { w = 1024, h = 400, field = '#f3ead2', ink = '#7a1a12', rim = true } = {}) {
  const [c, g] = canvas(w, h);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, field);
  grad.addColorStop(0.5, '#fffaf0');
  grad.addColorStop(1, field);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  if (rim) {
    g.strokeStyle = ink;
    g.lineWidth = 12;
    g.strokeRect(14, 14, w - 28, h - 28);
  }
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [text, px, y, style = 'bold'] of lines) {
    let size = px;
    g.font = `${style} ${size}px Georgia, "Times New Roman", serif`;
    while (g.measureText(text).width > w * 0.86 && size > 20) {
      size -= 4;
      g.font = `${style} ${size}px Georgia, "Times New Roman", serif`;
    }
    g.fillText(text, w / 2, y);
  }
  return texture(c);
}

// The office's inside, as seen through its window: panelled walls, the keys
// on their board, a calendar, a clock, a print of somewhere else.
function officeBackTexture() {
  const [c, g] = canvas(512, 256);
  for (let x = 0; x < 512; x += 16) {
    g.fillStyle = (x / 16) % 2 ? '#6a4a2c' : '#5e4026';
    g.fillRect(x, 0, 16, 256);
    g.fillStyle = '#3a2614';
    g.fillRect(x, 0, 1, 256);
  }
  g.fillStyle = '#2a1a0c';
  g.fillRect(150, 60, 180, 90);
  for (let i = 0; i < 20; i++) {
    const kx = 162 + (i % 10) * 16;
    const ky = 78 + Math.floor(i / 10) * 40;
    g.fillStyle = '#c9a548';
    g.fillRect(kx, ky, 3, 8);
    if (i % 3 !== 1) {
      g.fillStyle = i % 2 ? '#a02020' : '#2050a0';
      g.fillRect(kx - 3, ky + 8, 9, 14);
    }
  }
  g.fillStyle = '#f0eadc';
  g.fillRect(380, 50, 60, 80);
  g.fillStyle = '#b03030';
  g.fillRect(380, 50, 60, 18);
  g.fillStyle = '#ddd';
  g.beginPath();
  g.arc(80, 70, 22, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#4a6a80';
  g.fillRect(20, 120, 100, 70);
  return texture(c);
}

export function createMotels({ route }) {
  const seed = route.seed;
  const f = {};
  const lot = lotMaterial();
  const rampMat = createStripMaterial({ edges: true });
  const wood = plain.wood();

  // The paving of a ramp, or the lot, between s = a and b: a strip whose
  // middle is at w = mid(s), its half width half(s). With `frame` (the
  // lot's site and its front edge, w), its texture coordinates are where it
  // is in the lot's frame; it carries the road's heading either way.
  function strip(a, b, mid, half, anchor, step, material, frame = null) {
    const pos = [];
    const uvs = [];
    const axis = [];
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
        if (frame) uvs.push(s - frame.site, w - frame.near);
        else uvs.push(k, s);
        axis.push(f.fx, f.fz);
      }
      if (i > 0) {
        const o = (i - 1) * 2;
        idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute('lotAxis', new THREE.Float32BufferAttribute(axis, 2));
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
    const objects = [];
    const lights = [];
    const lamps = [];
    const solids = [];
    const owned = [];
    // The ramps' paving, where they cross this stretch.
    for (const [a, b] of m.ramps) {
      const lo = Math.max(a, s0c);
      const hi = Math.min(b, s1c);
      if (hi > lo) objects.push(strip(lo, hi, m.rampW, () => MOTEL.ramp.half, anchor, 4, rampMat));
    }
    let motel = null;
    if (site >= s0c && site < s1c) motel = standUp(site, m, anchor, objects, lights, lamps, solids, owned);
    return {
      objects,
      motel,
      lights,
      lamps,
      dispose() {
        for (const o of owned) o.dispose();
      },
    };
  };

  // The motel itself, in its lot.
  function standUp(site, m, anchor, objects, lights, lamps, solids, owned) {
    const r = rng(seed, Math.round(site), 717);
    const L = m.lot;
    // (its own frame object: strip() asks the road for others in `f`)
    const at0 = route.frame(site, {});
    const base = at0.hm + route.lanesW;
    const level = route.height(site, base + (L.near + L.far) / 2, at0);
    const name = motelName(seed, site);
    objects.push(strip(site - L.half, site + L.half, () => (L.near + L.far) / 2, () => (L.far - L.near) / 2, anchor, 6, lot, { site, near: L.near }));
    // Its frame: x along the road, z away from it, from the lot's front edge.
    const frame = new THREE.Group();
    frame.position.set(at0.x + at0.rx * (base + L.near) - anchor.x, level + 0.05, at0.z + at0.rz * (base + L.near) - anchor.z);
    frame.rotation.y = -at0.theta;
    frame.updateMatrix();
    objects.push(frame);
    // (a light's place in the stretch's group, worked out now: the frame isn't in the scene yet)
    const inGroup = (p) => _v.copy(p).applyMatrix4(frame.matrix);
    const source = (p, { colour, power, range, flicker }) => {
      inGroup(p);
      return { lx: _v.x, ly: _v.y, lz: _v.z, color: colour, power, range, flicker, shadow: power > 40 };
    };
    const style = Math.floor(r() * 5);
    const M = motelMaterials(style);
    owned.push(M.wall, M.trim, M.door);
    const kit = new Kit();
    const R = MOTEL_LOOK.room;
    const WALK = MOTEL_LOOK.walk;
    const depth = L.far - L.near;
    const backZ = depth - MOTEL_LOOK.back;
    const frontZ = backZ - R.d;
    const kerbA = frontZ - WALK;
    const nMain = MOTEL_LOOK.main;
    const nWing = MOTEL_LOOK.wing;
    const O = MOTEL_LOOK.office;
    const officeX0 = -L.half + 20;
    const x0 = officeX0 + O.w;                  // the first room's left side
    const x1 = x0 + nMain * R.w;                // the last's right
    const kerbB = x1 + MOTEL_LOOK.corner;       // the wing's kerb (x)
    const wingFront = kerbB + WALK;             // its doors' wall
    const wingBack = wingFront + R.d;
    const wingZ0 = kerbA;                       // where its rooms start, coming forward (z)
    // the stalls, for the lot's shader
    PUDDLE_UNIFORMS.uStalls.value.set(x0, R.w, kerbA, 0);
    PUDDLE_UNIFORMS.uStallSpan.value.set(x0, x1);
    PUDDLE_UNIFORMS.uStallsB.value.set(wingZ0, R.w, kerbB, 0);
    PUDDLE_UNIFORMS.uStallSpanB.value.set(wingZ0 - nWing * R.w, wingZ0 - R.w);

    // What's solid, as boxes in the lot's frame: a box in some row's frame, turned into it.
    const solid = (at, ax0, az0, ax1, az1, h) => {
      let lx = Infinity;
      let lz = Infinity;
      let hx = -Infinity;
      let hz = -Infinity;
      for (const [x, z] of [[ax0, az0], [ax1, az0], [ax0, az1], [ax1, az1]]) {
        _v.set(x, 0, z);
        if (at) _v.applyMatrix4(at);
        lx = Math.min(lx, _v.x);
        lz = Math.min(lz, _v.z);
        hx = Math.max(hx, _v.x);
        hz = Math.max(hz, _v.z);
      }
      solids.push({ x0: lx, z0: lz, x1: hx, z1: hz, h });
    };

    // A row of rooms, in its own frame: along +x from 0, its doors' wall at
    // z = 0 facing -z, the walk in front, the roof over both. Gives each
    // room's stall, in the lot's frame, and whether anyone's in.
    let number = 1;
    function row(at, n, { canopyFrom = 0, canopyTo = n * R.w, skipStall = -1 } = {}) {
      const len = n * R.w;
      kit.add(M.wall, placed(box(len, R.h, R.d), len / 2, 0, R.d / 2, 0, at));
      kit.add(M.wall, placed(box(len + 0.3, 0.35, R.d + 0.15), len / 2, R.h, R.d / 2 + 0.07, 0, at));
      solid(at, 0, 0, len, R.d, R.h);
      // the walk, its kerb, the soffit over it, the mansard over that, its gutter
      const cl = canopyTo - canopyFrom;
      const cx = (canopyFrom + canopyTo) / 2;
      kit.add(M.walk, placed(box(cl, 0.15, WALK), cx, 0, -WALK / 2, 0, at));
      kit.add(M.concrete, placed(box(cl, 0.15, 0.14), cx, 0, -WALK + 0.07, 0, at));
      kit.add(M.soffit, placed(new THREE.PlaneGeometry(cl, WALK + 0.35).rotateX(Math.PI / 2), cx, R.h - 0.02, -(WALK + 0.35) / 2, 0, at));
      const ms = MOTEL_LOOK.mansard;
      const slope = Math.atan2(ms.rise, ms.run);
      const sl = Math.hypot(ms.rise, ms.run);
      kit.add(M.shingle, placed(new THREE.BoxGeometry(cl + 0.5, 0.12, sl).rotateX(-slope), cx, R.h + ms.rise / 2 - 0.02, -WALK - 0.35 + ms.run / 2, 0, at));
      kit.add(M.trim, placed(box(cl + 0.5, 0.28, 0.06), cx, R.h - 0.22, -WALK - 0.38, 0, at));
      kit.add(M.aluminium, placed(box(cl + 0.5, 0.1, 0.13), cx, R.h - 0.02, -WALK - 0.47, 0, at));
      kit.add(M.shingle, placed(box(cl, 0.08, R.d + WALK - ms.run + 0.4), cx, R.h + ms.rise - 0.1, (R.d - WALK + ms.run + 0.35) / 2 - 0.2, 0, at));
      // the posts along the walk's edge, a downspout every third
      for (let x = canopyFrom + 0.1; x <= canopyTo + 0.01; x += R.w) {
        kit.add(M.trim, placed(box(0.1, R.h - 0.15, 0.1), x, 0.15, -WALK + 0.2, 0, at));
        kit.add(M.steel, placed(box(0.2, 0.01, 0.2), x, 0.15, -WALK + 0.2, 0, at));
        solid(at, x - 0.08, -WALK + 0.12, x + 0.08, -WALK + 0.28, R.h);
      }
      for (let x = canopyFrom + 0.3; x <= canopyTo; x += R.w * 3) {
        kit.add(M.aluminium, placed(box(0.08, R.h - 0.1, 0.06), x, 0.05, -WALK - 0.48, 0, at));
        kit.add(M.aluminium, placed(box(0.08, 0.06, 0.35), x, 0.02, -WALK - 0.6, 0, at));
      }
      const rooms = [];
      for (let i = 0; i < n; i++) {
        if (number === 13) number++;
        const xa = i * R.w;
        const doorX = xa + 0.85;
        const winX = xa + 2.75;
        door(kit, M, doorX, at);
        const num = numberTexture(number);
        if (num) {
          const plateMat = new THREE.MeshStandardMaterial({ map: num, roughness: 0.35, metalness: 0.6 });
          owned.push(num, plateMat);
          const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.14), plateMat);
          plate.position.set(doorX, 1.95, -0.07).applyMatrix4(at);
          plate.rotation.y = Math.PI + turnOf(at);
          frame.add(plate);
        }
        const state = r();
        const room = state < 0.36 ? 'lit' : state < 0.44 ? 'tv' : 'dark';
        window(kit, M, winX, room === 'lit' ? M.curtainLit : room === 'tv' ? M.curtainTv : M.curtainDark, at);
        airConditioner(kit, M, winX, at);
        lamps.push({ ...LIGHT.door, kind: 'door', at: lantern(kit, M, xa + 1.65, at) });
        if (room === 'tv') lights.push(source(new THREE.Vector3(winX, 1.3, -0.6).applyMatrix4(at), { colour: [0.42, 0.55, 1.0], power: 7, range: 6, flicker: 7 + i }));
        // the stall in front: its wheel stop, and where a car would stand
        if (i !== skipStall) {
          wheelStop(kit, M, xa + R.w / 2, -WALK - 0.75, 0, r() < 0.4, at);
          rooms.push({ number, room, stall: new THREE.Vector3(xa + R.w / 2, 0, -WALK - 2.9).applyMatrix4(at), turn: turnOf(at) });
        }
        // a chair outside, now and then
        if (room !== 'dark' && r() < 0.35) chair(kit, M, xa + 2.0 + r() * 0.3, -0.55, (r() - 0.5) * 0.5, at);
        number++;
      }
      return rooms;
    }

    // The back row with the office at its left, the corner, the wing.
    const rooms = row(rowMatrix(x0, frontZ, 0), nMain, { canopyFrom: -O.w, canopyTo: wingFront - x0 });
    // the corner: a block joining the two, its door the ice room's, the ice machine
    kit.add(M.wall, placed(box(wingBack - x1, R.h, backZ - frontZ), (x1 + wingBack) / 2, 0, (frontZ + backZ) / 2));
    kit.add(M.wall, placed(box(wingBack - wingFront, R.h, frontZ - kerbA), (wingFront + wingBack) / 2, 0, (kerbA + frontZ) / 2));
    kit.add(M.wall, placed(box(wingBack - x1 + 0.3, 0.35, backZ - frontZ + 0.15), (x1 + wingBack) / 2, R.h, (frontZ + backZ) / 2));
    solid(null, x1, frontZ, wingBack, backZ, R.h);
    solid(null, wingFront, kerbA, wingBack, frontZ, R.h);
    kit.add(M.door, placed(rbox(1.6, 2.1, 0.05, 0.008), x1 + 1.3, 0.15, frontZ - 0.03));
    iceMachine(kit, M, x1 + 3.1, frontZ - 0.5, 0);
    solid(null, x1 + 2.6, frontZ - 0.95, x1 + 3.6, frontZ, 1.9);
    lights.push(source(new THREE.Vector3(x1 + 3.1, 1.6, frontZ - 1.2), { colour: [0.6, 0.8, 1.0], power: 5, range: 5 }));
    // the wing: doors facing the lot's middle, coming toward the road (its first stall is the back row's)
    rooms.push(...row(rowMatrix(wingFront, wingZ0, Math.PI / 2), nWing, { skipStall: 0 }));
    const wingEnd = wingZ0 - nWing * R.w;
    dumpster(kit, M, wingFront + 2.4, wingEnd - 1.6, 0.05);
    solid(null, wingFront + 1.3, wingEnd - 2.5, wingFront + 3.5, wingEnd - 0.7, 1.5);

    // The office: block walls round a window on the lot and its door;
    // inside, the counter and the keys, lit.
    {
      const ox0 = officeX0;
      const ox1 = x0;
      const oz0 = frontZ - O.forward;
      const oz1 = backZ;
      const t = 0.22;
      const win = [ox0 + 1.4, ox0 + 6.8];
      const dx = [ox0 + 7.7, ox0 + 8.7];
      const H = R.h;
      const wall = (xa, xb, ya, yb) => kit.add(M.wall, placed(box(xb - xa, yb - ya, t), (xa + xb) / 2, ya, oz0));
      wall(ox0, win[0], 0, H);
      wall(win[0], win[1], 0, 0.55);
      wall(win[0], win[1], 2.65, H);
      wall(win[1], dx[0], 0, H);
      wall(dx[0], dx[1], 2.3, H);
      wall(dx[1], ox1, 0, H);
      kit.add(M.wall, placed(box(t, H, oz1 - oz0), ox0 + t / 2, 0, (oz0 + oz1) / 2));
      kit.add(M.wall, placed(box(ox1 - ox0, H, t), (ox0 + ox1) / 2, 0, oz1 - t));
      kit.add(M.wall, placed(box(ox1 - ox0 + 0.3, 0.35, oz1 - oz0 + 0.15), (ox0 + ox1) / 2, H, (oz0 + oz1) / 2));
      solid(null, ox0, oz0 - 0.1, ox1, oz1, H);
      // the storefront: aluminium, glass, the door's glass
      const wy0 = 0.55;
      const wy1 = 2.65;
      const pane = (w, h) => new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(0, h / 2, 0);
      kit.add(M.glass, placed(pane(win[1] - win[0], wy1 - wy0), (win[0] + win[1]) / 2, wy0, oz0 + 0.1));
      for (const x of [win[0] + 0.03, (win[0] + win[1]) / 2, win[1] - 0.03]) kit.add(M.aluminium, placed(box(0.06, wy1 - wy0, 0.1), x, wy0, oz0 + 0.1));
      for (const y of [wy0, wy1 - 0.05]) kit.add(M.aluminium, placed(box(win[1] - win[0], 0.05, 0.1), (win[0] + win[1]) / 2, y, oz0 + 0.1));
      const dm = (dx[0] + dx[1]) / 2;
      kit.add(M.glass, placed(pane(0.9, 2.1), dm, 0.15, oz0 + 0.1));
      kit.add(M.aluminium, placed(box(1.0, 0.08, 0.08), dm, 2.22, oz0 + 0.1));
      kit.add(M.aluminium, placed(box(0.06, 2.15, 0.08), dx[0] + 0.03, 0.15, oz0 + 0.1));
      kit.add(M.aluminium, placed(box(0.06, 2.15, 0.08), dx[1] - 0.03, 0.15, oz0 + 0.1));
      kit.add(M.aluminium, placed(box(0.9, 0.1, 0.06), dm, 1.0, oz0 + 0.1));
      // inside: a floor, a panelled partition with the keys, a counter, a lit ceiling
      const inside = new THREE.Group();
      const iz0 = oz0 + t;
      const back = officeBackTexture();
      const panel = new THREE.MeshStandardMaterial({ map: back, roughness: 0.6, emissive: new THREE.Color(0.9, 0.7, 0.5), emissiveMap: back, emissiveIntensity: 0.3 });
      const floor = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.25, 0.22, 0.16), roughness: 0.35, emissive: new THREE.Color(0.05, 0.04, 0.025) });
      const counter = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.16, 0.08, 0.035), roughness: 0.45, emissive: new THREE.Color(0.04, 0.02, 0.01) });
      const ceiling = createLitMaterial([1.0, 0.93, 0.8], 1.6);
      owned.push(back, panel, floor, counter, ceiling);
      const add = (geo, mat) => inside.add(new THREE.Mesh(geo, mat));
      const iw = ox1 - ox0 - 2 * t;
      add(new THREE.PlaneGeometry(iw, 4.5).rotateX(-Math.PI / 2).translate((ox0 + ox1) / 2, 0.16, iz0 + 2.25), floor);
      add(new THREE.PlaneGeometry(iw, H - 0.2).rotateY(Math.PI).translate((ox0 + ox1) / 2, (H - 0.2) / 2 + 0.1, iz0 + 4.5), panel);
      add(new THREE.PlaneGeometry(4.5, H - 0.2).rotateY(Math.PI / 2).translate(ox0 + t + 0.01, (H - 0.2) / 2 + 0.1, iz0 + 2.25), panel);
      add(placed(box(4.2, 1.0, 0.7), win[0] + 2.4, 0.16, iz0 + 2.8), counter);
      add(placed(box(4.4, 0.05, 0.85), win[0] + 2.4, 1.16, iz0 + 2.8), counter);
      add(new THREE.PlaneGeometry(1.2, 0.6).rotateX(Math.PI / 2).translate(win[0] + 2.4, H - 0.15, iz0 + 1.8), ceiling);
      add(new THREE.PlaneGeometry(iw, 4.5).rotateX(Math.PI / 2).translate((ox0 + ox1) / 2, H - 0.12, iz0 + 2.25), floor);
      frame.add(inside);
      lights.push(source(new THREE.Vector3((win[0] + win[1]) / 2, 2.3, oz0 - 0.6), { colour: [1.0, 0.86, 0.66], power: 70, range: 12 }));
      // OFFICE in neon over the door, the soda machine by it, the payphone out front, a bin
      const os = neonTexture('OFFICE', MOTEL_LOOK.neonRed, { w: 512, h: 128, font: 'bold 90px "Arial Black", Arial, sans-serif', backing: '#140808' });
      const osMat = createLitMaterial([1, 1, 1], 7, { map: os });
      owned.push(os, osMat);
      const osm = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.5), osMat);
      osm.position.set(dm, 2.72, oz0 - 0.02);
      osm.rotation.y = Math.PI;
      frame.add(osm);
      lights.push(source(new THREE.Vector3(dm, 2.7, oz0 - 0.8), { colour: MOTEL_LOOK.neonRed, power: 12, range: 7 }));
      sodaMachine(kit, M, ox0 + 0.7, oz0 - 0.55, 0);
      solid(null, ox0 + 0.1, oz0 - 1.0, ox0 + 1.3, oz0, 1.9);
      lights.push(source(new THREE.Vector3(ox0 + 0.7, 1.1, oz0 - 1.3), { colour: [1.0, 0.45, 0.35], power: 10, range: 6 }));
      const px = ox0 - 2.2;
      const pz = kerbA - 1.2;
      kit.add(M.steel, placed(box(0.1, 1.3, 0.1), px, 0, pz));
      kit.add(M.steel, placed(rbox(0.36, 0.6, 0.2, 0.03), px, 1.1, pz - 0.12));
      kit.add(M.aluminium, placed(box(0.62, 0.03, 0.45), px, 1.82, pz - 0.16));
      kit.add(M.aluminium, placed(box(0.03, 0.75, 0.45), px - 0.3, 1.1, pz - 0.16));
      kit.add(M.aluminium, placed(box(0.03, 0.75, 0.45), px + 0.3, 1.1, pz - 0.16));
      solid(null, px - 0.35, pz - 0.4, px + 0.35, pz + 0.1, 1.9);
      kit.add(M.dumpster, placed(cyl(0.28, 0.25, 0.9, 14), ox1 - 0.9, 0.15, oz0 - 0.5));
    }

    // The lot's lamps on their poles, their arms out over the lot.
    for (const [px, pz, ry] of [[-L.half * 0.4, depth * 0.48, Math.PI], [L.half * 0.06, depth * 0.48, Math.PI], [-L.half * 0.78, depth * 0.22, -Math.PI / 2]]) {
      lamps.push({ ...LIGHT.lot, kind: 'lot', at: lotLamp(kit, M, px, pz, ry) });
      solid(null, px - 0.36, pz - 0.36, px + 0.36, pz + 0.36, 9);
    }

    // The cars of those staying, nosed in to their rooms; maybe a rig asleep at the front.
    for (const o of rooms) {
      if (o.room === 'dark' || r() < 0.3) continue;
      const car = sedan(Math.floor(r() * 9), { lit: false }).model;
      const turn = o.turn - Math.PI / 2 + (r() - 0.5) * 0.06;
      car.position.copy(o.stall);
      car.rotation.y = turn;
      frame.add(car);
      const along = Math.abs(Math.cos(turn)) > 0.5;
      const hx = along ? 2.6 : 1.0;
      const hz = along ? 1.0 : 2.6;
      solids.push({ x0: o.stall.x - hx, z0: o.stall.z - hz, x1: o.stall.x + hx, z1: o.stall.z + hz, h: 1.5 });
    }
    if (r() < 0.55) {
      const rig = semi(Math.floor(r() * 5)).model;
      const rx = -L.half * 0.1 + r() * 10;
      const rz = depth * 0.12;
      rig.position.set(rx, 0, rz);
      rig.rotation.y = Math.PI + (r() - 0.5) * 0.04;
      frame.add(rig);
      solids.push({ x0: rx - 9.5, z0: rz - 1.4, x1: rx + 9.5, z1: rz + 1.4, h: 4 });
    }

    // The service drop: a wooden pole by the road, its transformer, a wire to the office.
    {
      const px = -L.half + 4;
      const pz = depth * 0.3;
      const pole = new THREE.Mesh(cyl(0.13, 0.16, 10.5, 10), wood);
      pole.position.set(px, 0, pz);
      const arm = new THREE.Mesh(box(1.8, 0.1, 0.1), wood);
      arm.position.set(px, 9.6, pz);
      const can = new THREE.Mesh(cyl(0.26, 0.26, 0.8, 12), M.steel);
      can.position.set(px + 0.35, 7.6, pz);
      for (const o of [pole, arm, can]) {
        o.castShadow = true;
        frame.add(o);
      }
      const end = new THREE.Vector3(officeX0 + 0.2, R.h + 0.2, frontZ + 2);
      const start = new THREE.Vector3(px, 9.5, pz);
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const p = start.clone().lerp(end, t);
        p.y -= Math.sin(t * Math.PI) * 0.9;
        pts.push(p);
      }
      frame.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 4), M.housing));
      solid(null, px - 0.2, pz - 0.2, px + 0.2, pz + 0.2, 10);
    }

    // The sign by the road: two poles, the name on a lit board, MOTEL in red
    // neon on a painted backer, VACANCY in green (or NO VACANCY), an arrow, the rates.
    const vacancy = r() < 0.8;
    const flicker = Math.floor(r() * 5);
    const signX = -L.half + 9;
    const signZ = 3;
    const poleH = 11;
    for (const dz of [-1.6, 1.6]) {
      kit.add(M.steel, placed(cyl(0.16, 0.16, poleH + 2.4, 12), signX, 0, signZ + dz));
      kit.add(M.concrete, placed(cyl(0.35, 0.4, 0.5, 14), signX, 0, signZ + dz));
      solid(null, signX - 0.35, signZ + dz - 0.35, signX + 0.35, signZ + dz + 0.35, poleH);
    }
    const board = boardTexture([[name.name.toUpperCase(), 150, 150, 'bold italic'], [name.kind.toUpperCase(), 84, 290]]);
    const motel = neonTexture('MOTEL', MOTEL_LOOK.neonRed, { dim: flicker, backing: '#1a0a08' });
    const motelFlicker = neonTexture('MOTEL', MOTEL_LOOK.neonRed, { backing: '#1a0a08' });
    const vac = neonTexture(vacancy ? 'VACANCY' : 'NO VACANCY', MOTEL_LOOK.neonGreen, { w: 1024, h: 200, font: 'bold 120px "Arial Black", Arial, sans-serif', backing: '#081208' });
    const arrow = arrowTexture(MOTEL_LOOK.neonAmber, '#140c04');
    const rates = boardTexture([['COLOR TV · AIR COND.', 64, 110], ['WEEKLY RATES', 64, 215]], { h: 320, field: '#efe6c8', ink: '#1c2a52' });
    const boardLit = createLitMaterial([1.0, 0.95, 0.84], 2.0, { map: board });
    const neonMat = createLitMaterial([1, 1, 1], 8, { map: motel });
    const vacMat = createLitMaterial([1, 1, 1], 6, { map: vac });
    const arrowMat = createLitMaterial([1, 1, 1], 6, { map: arrow });
    const ratesMat = createLitMaterial([1.0, 0.96, 0.86], 1.5, { map: rates });
    owned.push(board, motel, motelFlicker, vac, arrow, rates, boardLit, neonMat, vacMat, arrowMat, ratesMat);
    // (a sign by the road faces up and down it: a face each way, off a cabinet `half` thick)
    const face = (w, h, y, mat, z = signZ, half = 0.27) => {
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        p.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
        p.position.set(signX + side * half, y, z);
        frame.add(p);
      }
    };
    const cabinet = (w, h, y, d = 0.5, z = signZ) => kit.add(M.housing, placed(rbox(d, h, w, 0.04), signX, y - h / 2, z));
    cabinet(6.4, 2.6, poleH + 1.0);
    cabinet(6.0, 1.45, poleH - 1.45, 0.42);
    cabinet(5.6, 1.15, poleH - 3.0, 0.42);
    cabinet(5.2, 1.3, poleH - 4.75, 0.42);
    face(6.2, 2.4, poleH + 1.0, boardLit);
    face(5.8, 1.3, poleH - 1.45, neonMat, signZ, 0.22);
    face(5.4, 1.05, poleH - 3.0, vacMat, signZ, 0.22);
    face(5.0, 1.15, poleH - 4.75, ratesMat, signZ, 0.22);
    // the arrow, off the end of the cabinet, pointing in to the lot
    cabinet(2.3, 1.0, poleH - 2.2, 0.3, signZ + 4.0);
    face(2.2, 0.95, poleH - 2.2, arrowMat, signZ + 4.0, 0.16);
    lights.push(source(new THREE.Vector3(signX, poleH - 1.4, signZ), { colour: MOTEL_LOOK.neonRed, power: 90, range: 18, flicker: 3 }));
    lights.push(source(new THREE.Vector3(signX, poleH - 3.0, signZ), { colour: MOTEL_LOOK.neonGreen, power: 45, range: 12 }));
    lights.push(source(new THREE.Vector3(signX, poleH + 1.0, signZ), { colour: [1.0, 0.92, 0.78], power: 40, range: 14 }));
    const flick = { mat: neonMat, on: motelFlicker, off: motel, next: 0, state: false };

    kit.build(frame);
    // where the lamps are in the stretch's group; and the air glowing round them (the game's lights)
    for (const l of lamps) {
      inGroup(l.at);
      l.lx = _v.x;
      l.ly = _v.y;
      l.lz = _v.z;
      lights.push({ lx: _v.x, ly: _v.y, lz: _v.z, color: l.colour, power: l.power, range: l.range, lit: false, shadow: false });
    }
    return { site, name, frame, solids, level, flick, vacancy, front: kerbA, centre: new THREE.Vector3(x0, 1.6, kerbA - 12) };
  }

  return { name: 'motels', build };
}
