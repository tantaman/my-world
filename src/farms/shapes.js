// Plain shapes with a colour at every vertex, welded into one geometry: the
// trees, the fruit, the bales and pumpkins and scarecrows. What is built (the
// barn, the house) is made with the building material's own Mesher
// (build/geometry.js) so that it can say what it is made of; what grows, and
// what is soft, doesn't need to, and is drawn with an ordinary vertex-coloured
// material.
//
//   const s = new Shapes();
//   s.blob(0, 2.4, 0, 2.1, 1.5, 2.1, LEAF, { seed: 3 });  // an ellipsoid, its colour dappled
//   s.drum(0, 0, 0, 0.18, 0.12, 1.2, BARK);               // an upright cylinder: foot radius, top radius, height
//   s.box(x0, y0, z0, x1, y1, z1, color);
//   s.beam([0, 0, 0], [1, 2, 0], 0.1, color);             // a thin box from a to b
//   const mesh = new THREE.Mesh(s.build(), material);
//
// What a photograph is to be laid on (render/coat.ts) is said while it is
// added: `s.skin = 1` for the shapes that are, say, bark, and `s.skin = 0` for
// the rest (the leaves of the same tree). If any were skinned the geometry
// carries it, as `aSkin` (0..1 a vertex), and `aGrain`, which way the grain runs
// at each vertex (a beam's length, a post's height; none for round things,
// which are laid all round).
//
// Colours are THREE.Color. Nothing in here knows about the world.

import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _n = new THREE.Matrix3();
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _c = new THREE.Color();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _g = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const UP_GRAIN = [0, 1, 0]; // a box's, its height
const LONG_GRAIN = [0, 0, 1]; // a beam's, its length

const unit = new Map(); // the unit shapes, made once
function shape(key, make) {
  let g = unit.get(key);
  if (!g) unit.set(key, (g = make()));
  return g;
}

export class Shapes {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.skins = [];
    this.grains = [];
    this.skin = 0;
    this.skinned = false;
    this.n = 0;
  }

  // Add a unit shape, placed by `matrix`, coloured by color(p, n, out), where
  // p and n are its place and normal in the shape's own frame. `grain` is the
  // way its grain runs in that frame, if it is flat-sided and has one.
  add(geo, matrix, color, grain = null) {
    const P = geo.attributes.position;
    const N = geo.attributes.normal;
    const idx = geo.index;
    _n.getNormalMatrix(matrix);
    if (grain) _g.set(grain[0], grain[1], grain[2]).transformDirection(matrix);
    else _g.set(0, 0, 0);
    if (this.skin > 0) this.skinned = true;
    // (a shape may be indexed, as a box, a cylinder and a sphere are: its triangles are the indices', in order)
    const count = idx ? idx.count : P.count;
    for (let k = 0; k < count; k++) {
      const i = idx ? idx.getX(k) : k;
      _p.fromBufferAttribute(P, i);
      _v.fromBufferAttribute(N, i);
      const c = color(_p, _v, _c);
      this.col.push(c.r, c.g, c.b);
      _p.applyMatrix4(matrix);
      _v.applyMatrix3(_n).normalize();
      this.pos.push(_p.x, _p.y, _p.z);
      this.nor.push(_v.x, _v.y, _v.z);
      this.skins.push(this.skin);
      this.grains.push(_g.x, _g.y, _g.z);
    }
    this.n += count;
  }

  // An ellipsoid at (x, y, z), radii rx, ry, rz, its colour dappled (lighter
  // on top, darker under) when `dapple` is on: a clump of leaves, a fruit.
  // detail 0 is a 20-sided ball, 1 is 80. `yaw` turns it about its middle.
  blob(x, y, z, rx, ry, rz, color, { detail = 1, seed = 1, dapple = 0.22, yaw = 0, smooth = detail > 0 } = {}) {
    const g = shape(`ico${detail}${smooth ? 's' : 'f'}`, () => {
      // (three's icosahedron is all separate triangles: flat normals from them, or round ones from where each vertex is)
      const ico = new THREE.IcosahedronGeometry(1, detail);
      if (smooth) {
        const P = ico.attributes.position;
        const N = ico.attributes.normal;
        for (let i = 0; i < P.count; i++) N.setXYZ(i, P.getX(i), P.getY(i), P.getZ(i));
      } else ico.computeVertexNormals();
      return ico;
    });
    _q.setFromAxisAngle(UP, yaw);
    _m.compose(_p.set(x, y, z), _q, _s.set(rx, ry, rz));
    const base = new THREE.Color().copy(color);
    const q = seed * 1.7;
    this.add(g, _m, (p, n, out) => {
      // a slow dapple (two waves across the shape), so that it shades in
      // patches and not facet by facet; lighter on top, darker under
      const h = Math.sin(p.x * 3.3 + q) * Math.sin(p.y * 2.9 + q * 0.7) * 0.5 + Math.sin(p.z * 3.7 - q * 1.3 + p.x * 1.1) * 0.5;
      const k = 1 + h * dapple + p.y * dapple * 0.9;
      return out.copy(base).multiplyScalar(Math.max(0.35, k));
    });
  }

  // An upright cylinder from (x, y0, z) up h, radius r0 at its foot, r1 at its top.
  drum(x, y0, z, r0, r1, h, color, { sides = 8 } = {}) {
    const geo = new THREE.CylinderGeometry(r1, r0, h, sides, 1, false);
    _m.makeTranslation(x, y0 + h / 2, z);
    this.add(geo, _m, () => color);
    geo.dispose();
  }

  // A cone, apex up, at (x, y0, z).
  cone(x, y0, z, r, h, color, sides = 8) {
    const geo = new THREE.ConeGeometry(r, h, sides, 1, false);
    _m.makeTranslation(x, y0 + h / 2, z);
    this.add(geo, _m, () => color);
    geo.dispose();
  }

  // A cylinder lying along `axis` ('x' or 'z'), middled on (x, y, z).
  rod(axis, x, y, z, r, len, color, sides = 10) {
    const geo = new THREE.CylinderGeometry(r, r, len, sides, 1, false);
    if (axis === 'x') _m.makeRotationZ(Math.PI / 2);
    else _m.makeRotationX(Math.PI / 2);
    _m.setPosition(x, y, z);
    this.add(geo, _m, () => color);
    geo.dispose();
  }

  // A box, its faces flat.
  box(x0, y0, z0, x1, y1, z1, color) {
    const g = shape('box', () => new THREE.BoxGeometry(1, 1, 1));
    _m.compose(_p.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), _q.identity(), _s.set(x1 - x0, y1 - y0, z1 - z0));
    this.add(g, _m, () => color, UP_GRAIN);
  }

  // A box turned about the vertical: middled on (x, y, z), w across (x), h up, d deep (z), turned `yaw`.
  turned(x, y, z, w, h, d, yaw, color) {
    const g = shape('box', () => new THREE.BoxGeometry(1, 1, 1));
    _q.setFromAxisAngle(UP, yaw);
    _m.compose(_p.set(x, y, z), _q, _s.set(w, h, d));
    this.add(g, _m, () => color, UP_GRAIN);
  }

  // A thin box from a to b, w wide.
  beam(a, b, w, color) {
    const g = shape('box', () => new THREE.BoxGeometry(1, 1, 1));
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (len < 1e-6) return;
    _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    // its long side is z: turn z to run along a to b
    _q.setFromUnitVectors(_p.set(0, 0, 1), _v);
    _m.compose(_s.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, new THREE.Vector3(w, w, len));
    this.add(g, _m, () => color, LONG_GRAIN);
  }

  // A flat piece through four corners [x, y, z], anticlockwise seen from the front.
  quad(a, b, c, d, color) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = d[0] - a[0];
    const vy = d[1] - a[1];
    const vz = d[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    for (const p of [a, b, c, a, c, d]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(color.r, color.g, color.b);
      this.skins.push(this.skin);
      this.grains.push(0, 0, 0);
    }
    if (this.skin > 0) this.skinned = true;
    this.n += 6;
  }

  get empty() {
    return this.n === 0;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.skinned) {
      g.setAttribute('aSkin', new THREE.Float32BufferAttribute(this.skins, 1));
      g.setAttribute('aGrain', new THREE.Float32BufferAttribute(this.grains, 3));
    }
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// A colour from a hex number, in linear light (what the game's vertex colours are).
export const hexed = (hex) => new THREE.Color(hex);
