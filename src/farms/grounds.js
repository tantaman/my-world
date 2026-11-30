// The farm behind its yard: the orchards (four rows of apple trees on the left
// of the lane, four of peach or apple on the right, each tree with its fruit
// hanging low enough to pick), the strawberry beds on straw (or, where there
// are none, a hay field with round bales), the pumpkin patch and its vines,
// the lane's two-track way round that the hay ride takes, and the split-rail
// fence round the lot.
//
// Everything here stands on the ground as it is, each tree and bed and
// pumpkin at its own height (ground(x, z) in the world; `g` here, in the
// farm's frame). Trees, fruit, berries, pumpkins and bales are drawn as
// instances of shapes made once (crops.js), so a farm of three hundred trees
// is a handful of draw calls; and a fruit picked is an instance shrunk to
// nothing (`pickable`), and grown back later.
//
//   buildGrounds(site, g, top, materials, solids) -> { group, picks, owned }
//   picks.list   everything that can be picked, ripe or not: { kind, x, y, z
//                (the farm's frame; y up from the yard's top), size, mesh, i, ... }
//   picks.trees  each tree: { crop, variety, x, z, ... }
//   setPicked(item, picked)    show or hide one

import * as THREE from 'three';
import * as P from './plan.js';
import { Shapes } from './shapes.js';
import { treeGeometry, VARIANTS, fruitGeometry, plantGeometry, berryGeometry, pumpkinGeometry, roundBaleGeometry } from './crops.js';
import { PAL, col } from './parts.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// An item of fruit (or a berry, or a pumpkin) shown, or picked and gone.
export function setPicked(item, picked) {
  item.picked = picked;
  item.mesh.setMatrixAt(item.i, picked ? ZERO : item.matrix);
  item.mesh.instanceMatrix.needsUpdate = true;
}

// An InstancedMesh of `count` of a shape, in `material`; fill it with place().
function instanced(geo, material, count, { shadow = false, receive = true } = {}) {
  const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, count));
  mesh.count = count;
  mesh.castShadow = shadow;
  mesh.receiveShadow = receive;
  mesh.frustumCulled = false;
  return mesh;
}
function place(mesh, i, x, y, z, yaw, sx, sy = sx, sz = sx) {
  _q.setFromAxisAngle(UP, yaw);
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  mesh.setMatrixAt(i, _m);
  return _m.clone();
}

// A ribbon laid on the ground along a line [[x, z], ...], w wide, `up` over
// it, in a colour; `taper` brings its sides down to the ground.
function ribbon(s, line, g, top, w, up, color, taper = 0) {
  const at = (x, z) => g(x, z) - top;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const l = Math.hypot(dx, dz) || 1;
    const nx = (-dz / l) * (w / 2);
    const nz = (dx / l) * (w / 2);
    const ya = at(ax, az) + up;
    const yb = at(bx, bz) + up;
    s.quad([ax - nx, ya, az - nz], [bx - nx, yb, bz - nz], [bx + nx, yb, bz + nz], [ax + nx, ya, az + nz], color);
    if (taper) {
      const tx = nx * (1 + taper);
      const tz = nz * (1 + taper);
      const lo = (x, z) => at(x, z) + 0.01;
      s.quad([ax + nx, ya, az + nz], [bx + nx, yb, bz + nz], [bx + tx, lo(bx + tx, bz + tz), bz + tz], [ax + tx, lo(ax + tx, az + tz), az + tz], color);
      s.quad([ax - tx, lo(ax - tx, az - tz), az - tz], [bx - tx, lo(bx - tx, bz - tz), bz - tz], [bx - nx, yb, bz - nz], [ax - nx, ya, az - nz], color);
    }
  }
}
// A straight line [a, b] broken into pieces of at most `step` m.
function along([ax, az], [bx, bz], step) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
  const out = [];
  for (let i = 0; i <= n; i++) out.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
  return out;
}

// A split-rail fence along a line, on the ground: posts every 3.2 m, two rails.
function fence(s, solids, a, b, g, top) {
  s.skin = 1; // (its wood gets a photograph's grain: render/coat.ts)
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.round(len / 3.2));
  const wood = col(0x8f7e63);
  const dark = col(0x6e5f48);
  const post = (x, z) => {
    const y = g(x, z) - top;
    return [x, y, z];
  };
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / n;
    const z = a[1] + ((b[1] - a[1]) * i) / n;
    const p = post(x, z);
    s.box(x - 0.08, p[1] - 0.2, z - 0.08, x + 0.08, p[1] + 1.25, z + 0.08, dark);
    if (prev) for (const h of [0.45, 0.95]) s.beam([prev[0], prev[1] + h, prev[2]], [p[0], p[1] + h, p[2]], 0.09, wood);
    prev = p;
  }
  // (as solids, in lengths of about 13 m: a low fence, that can be climbed over)
  const pieces = Math.max(1, Math.round(len / 12.8));
  for (let i = 0; i < pieces; i++) {
    const t0 = i / pieces;
    const t1 = (i + 1) / pieces;
    const ax = a[0] + (b[0] - a[0]) * t0;
    const az = a[1] + (b[1] - a[1]) * t0;
    const bx = a[0] + (b[0] - a[0]) * t1;
    const bz = a[1] + (b[1] - a[1]) * t1;
    solids.push({ ax, az, bx, bz, r: 0.1, topA: g(ax, az) - top + 1.1, topB: g(bx, bz) - top + 1.1, bottom: Math.min(g(ax, az), g(bx, bz)) - top - 0.5 });
  }
  s.skin = 0;
}

export function buildGrounds(site, g, top, materials, solids) {
  const group = new THREE.Group();
  const owned = [];
  const picks = { list: [], trees: [], meshes: [] };
  const at = (x, z) => g(x, z) - top;
  const rnd = (n) => (((Math.imul(n | 0, 2654435761) >>> 0) % 1000) / 1000);

  // ── the trees ─────────────────────────────────────────────────────────────
  const trees = P.treesOf(site);
  const groups = new Map(); // `${crop}:${variant}` -> [tree]
  for (const t of trees) {
    const key = `${t.crop}:${t.seed % VARIANTS}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  for (const [key, list] of groups) {
    const [crop, v] = key.split(':');
    // (a tree's own leaves don't shade each other: it's the clumps that make the shadows, and they read as facets)
    const mesh = instanced(treeGeometry(crop, Number(v)), materials.bark, list.length, { shadow: true, receive: false });
    list.forEach((t, i) => place(mesh, i, t.x, at(t.x, t.z), t.z, t.rot, t.scale));
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    owned.push(mesh);
  }
  for (const t of trees) picks.trees.push({ crop: t.crop, variety: t.variety, block: t.block, x: t.x, z: t.z, y: at(t.x, t.z) });
  // the fruit, a mesh for each block: apples (or peaches) of each colour
  for (const block of ['west', 'east']) {
    const crop = site.crops[block];
    const T = P.TREES[crop];
    const list = trees.filter((t) => t.block === block);
    const slots = [];
    for (const t of list) for (const f of P.fruitOf(t)) slots.push({ t, f });
    if (!slots.length) continue;
    const mesh = instanced(fruitGeometry(), materials.plain, slots.length);
    const apple = P.APPLES[block === 'west' ? site.varieties[0] : site.varieties[1]];
    const kind = crop === 'peach' ? P.PEACH : apple;
    const c0 = col(kind.color);
    const c1 = col(kind.blush);
    slots.forEach(({ t, f }, i) => {
      const c = Math.cos(t.rot);
      const s = Math.sin(t.rot);
      const x = t.x + f.x * c + f.z * s;
      const z = t.z - f.x * s + f.z * c;
      const y = at(t.x, t.z) + f.y;
      const size = T.size * (0.9 + rnd(t.seed + f.k) * 0.25);
      const matrix = place(mesh, i, x, y, z, rnd(t.seed * 3 + f.k) * 6, size, size * (crop === 'peach' ? 0.95 : 0.9), size);
      mesh.setColorAt(i, _c.copy(c0).lerp(c1, rnd(t.seed + f.k * 7) * 0.55));
      picks.list.push({ kind: crop, variety: kind.name, x, y, z, size, mesh, i, matrix, picked: false });
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
    owned.push(mesh);
    picks.meshes.push(mesh);
  }

  // ── the strawberry beds, or a hay field ───────────────────────────────────
  const plants = P.plantsOf(site);
  if (plants.length) {
    const s = new Shapes();
    for (const z of P.BERRIES.z) {
      const line = along([P.BERRIES.x0 - 0.5, z], [P.BERRIES.x1 + 0.5, z], 3);
      ribbon(s, line, g, top, P.BERRIES.width, 0.1, col(0xb89a58), 0.5);
    }
    const geo = s.build();
    owned.push(geo);
    const beds = new THREE.Mesh(geo, materials.straw);
    beds.receiveShadow = true;
    group.add(beds);
    const leaves = instanced(plantGeometry(), materials.plain, plants.length);
    const berries = [];
    for (const p of plants) for (const b of P.berriesOf(p)) berries.push({ p, b });
    const fruits = instanced(berryGeometry(), materials.plain, berries.length);
    plants.forEach((p, i) => place(leaves, i, p.x, at(p.x, p.z) + 0.1, p.z, p.rot, p.scale));
    const red = col(0xd22a2a);
    const pale = col(0xe8574a);
    berries.forEach(({ p, b }, i) => {
      const x = p.x + b.x;
      const z = p.z + b.z;
      const y = at(p.x, p.z) + 0.1 + b.y;
      const size = 0.027 + rnd(p.seed + b.k) * 0.01;
      const matrix = place(fruits, i, x, y, z, 0, size);
      fruits.setColorAt(i, _c.copy(red).lerp(pale, rnd(p.seed + b.k * 5) * 0.5));
      picks.list.push({ kind: 'strawberry', variety: 'strawberries', x, y, z, size, mesh: fruits, i, matrix, picked: false });
    });
    for (const m of [leaves, fruits]) {
      m.instanceMatrix.needsUpdate = true;
      group.add(m);
      owned.push(m);
    }
    fruits.instanceColor.needsUpdate = true;
    picks.meshes.push(fruits);
  } else {
    const bales = P.baleFieldOf(site);
    if (bales.length) {
      const mesh = instanced(roundBaleGeometry(), materials.hay, bales.length, { shadow: true });
      bales.forEach((b, i) => place(mesh, i, b.x, at(b.x, b.z), b.z, b.rot, 0.85, 0.85, 0.85));
      mesh.instanceMatrix.needsUpdate = true;
      group.add(mesh);
      owned.push(mesh);
      for (const b of bales) solids.push({ ax: b.x, az: b.z, bx: b.x, bz: b.z, r: 1.0, topA: at(b.x, b.z) + 1.7, topB: at(b.x, b.z) + 1.7, bottom: at(b.x, b.z) - 1 });
    }
  }

  // ── the pumpkin patch ─────────────────────────────────────────────────────
  const pumpkins = P.pumpkinsOf(site);
  {
    const mesh = instanced(pumpkinGeometry(), materials.plain, pumpkins.length, { shadow: true });
    const base = [col(0xe8761a), col(0xdc6a14), col(0xf08a22), col(0xd45e12)];
    const s = new Shapes();
    pumpkins.forEach((p, i) => {
      const y = at(p.x, p.z);
      const matrix = place(mesh, i, p.x, y, p.z, p.rot, p.r, p.r, p.r);
      mesh.setColorAt(i, _c.copy(base[p.seed % base.length]));
      picks.list.push({ kind: 'pumpkin', variety: 'pumpkin', x: p.x, y: y + p.r * 0.75, z: p.z, size: p.r, mesh, i, matrix, picked: false });
      // its vine's leaves, flat on the ground
      for (let k = 0; k < 3; k++) {
        const a = rnd(p.seed + k) * 6.28;
        const d = p.r + 0.35 + rnd(p.seed * 2 + k) * 0.6;
        s.blob(p.x + Math.cos(a) * d, y + 0.06, p.z + Math.sin(a) * d, 0.3, 0.035, 0.26, col(k % 2 ? 0x3f7a2b : 0x4c8a33), { detail: 0, smooth: false, seed: p.seed + k, yaw: a, dapple: 0.15 });
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
    owned.push(mesh);
    picks.meshes.push(mesh);
    const geo = s.build();
    owned.push(geo);
    const vines = new THREE.Mesh(geo, materials.plain);
    vines.receiveShadow = true;
    group.add(vines);
  }

  // ── the way round: two ruts through the grass, and a fence ────────────────
  {
    const s = new Shapes();
    const line = [];
    for (let d = 0; d <= P.RIDE.length + 2; d += 2) {
      const q = P.RIDE.at(d);
      line.push([q.x, q.z]);
    }
    // each rut its own ribbon, a wheel's width, either side of the middle
    const left = [];
    const right = [];
    for (let i = 0; i < line.length; i++) {
      const a = line[Math.max(0, i - 1)];
      const b = line[Math.min(line.length - 1, i + 1)];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      left.push([line[i][0] - (dz / l) * 0.95, line[i][1] + (dx / l) * 0.95]);
      right.push([line[i][0] + (dz / l) * 0.95, line[i][1] - (dx / l) * 0.95]);
    }
    ribbon(s, left, g, top, 0.55, 0.03, PAL.dirt);
    ribbon(s, right, g, top, 0.55, 0.03, PAL.dirt);
    const geo = s.build();
    owned.push(geo);
    const ruts = new THREE.Mesh(geo, materials.mud);
    ruts.receiveShadow = true;
    group.add(ruts);
  }
  {
    const s = new Shapes();
    const [x0, z0, x1, z1] = P.GROUNDS;
    // down the west side and the back, and down the east side unless the festival is there
    fence(s, solids, [x0, z1 - 4], [x0, z0], g, top);
    fence(s, solids, [x0, z0], [x1, z0], g, top);
    if (!site.festival) fence(s, solids, [x1, z0], [x1, z1 - 4], g, top);
    else fence(s, solids, [x1, z0], [x1, -112 + 0], g, top);
    const geo = s.build();
    owned.push(geo);
    const mesh = new THREE.Mesh(geo, materials.rail);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  // the pens: a fence round each (the west side is the farm's own), with a gate
  // left open in the east side, between two tall posts
  {
    const s = new Shapes();
    const wood = col(0x7a6a52);
    for (const pen of Object.values(P.PENS)) {
      const [x0, z0, x1, z1] = pen.rect;
      const zc = (z0 + z1) / 2;
      fence(s, solids, [x0, z0], [x1, z0], g, top);
      fence(s, solids, [x0, z1], [x1, z1], g, top);
      fence(s, solids, [x1, z0], [x1, zc - 1.6], g, top);
      fence(s, solids, [x1, zc + 1.6], [x1, z1], g, top);
      s.skin = 1;
      for (const z of [zc - 1.6, zc + 1.6]) {
        const y = at(x1, z);
        s.box(x1 - 0.1, y - 0.3, z - 0.1, x1 + 0.1, y + 1.7, z + 0.1, wood);
      }
      s.skin = 0;
    }
    const geo = s.build();
    owned.push(geo);
    const mesh = new THREE.Mesh(geo, materials.rail);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  // two maples at the edge of the yard, turned
  {
    const maples = [[-52, 8], [52, -6]];
    const mesh = instanced(treeGeometry('maple', 0), materials.bark, maples.length, { shadow: true, receive: false });
    maples.forEach(([x, z], i) => place(mesh, i, x, at(x, z), z, i * 2.1, 1.05));
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    owned.push(mesh);
    for (const [x, z] of maples) solids.push({ ax: x, az: z, bx: x, bz: z, r: 0.45, topA: at(x, z) + 9, topB: at(x, z) + 9, bottom: at(x, z) - 1 });
  }
  // the trees' trunks, as things to walk round
  for (const t of trees) solids.push({ ax: t.x, az: t.z, bx: t.x, bz: t.z, r: 0.2 * t.scale, topA: at(t.x, t.z) + 3, topB: at(t.x, t.z) + 3, bottom: at(t.x, t.z) - 1 });
  return { group, picks, owned };
}
