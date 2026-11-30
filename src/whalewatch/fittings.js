// The small shapes a boat and a wharf are made of that a flat-sided Kit
// (build/kit.js) has no word for: round rods and rails, upright cylinders,
// boxes standing at an angle, balls, rings, and a surface lofted through rows
// of points with its normals smoothed (a hull). Shared by boat.js, landing.js
// and crew.js, which keep their parts in vertex-coloured Kits.
//
//   const k = new Fit();
//   k.rod([0, 0, 0], [0, 1, 0], 0.02, color);           // a stanchion
//   k.cyl(x, y0, z, y1, r, color);                      // a post, a bollard
//   k.obox(ax, az, bx, bz, y0, y1, thick, color);       // a wall along a-b
//   k.grid(rows, colorAt, outward);                     // a smooth skin
//
// Every shape is in its owner's own frame, round its own origin (the world is
// too big for the graphics card to be handed places in it: render/origin.js).

import * as THREE from 'three';
import { Kit } from '../build/kit.js';
import { layout } from '../build/font.js';

export const col = (hex) => new THREE.Color(hex);
// the same colour, lighter or darker
export const shade = (c, f) => c.clone().multiplyScalar(f);

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();

// The normal of the triangle a b c (anticlockwise seen from the front), as an
// array; zero-sized triangles give up.
function normalOf(a, b, c) {
  _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  _n.crossVectors(_a, _b);
  const l = _n.length();
  return l < 1e-12 ? null : [_n.x / l, _n.y / l, _n.z / l];
}

export class Fit extends Kit {
  // one triangle, its normal worked out (or given), facing the way a b c go
  // round anticlockwise
  tri(a, b, c, color, n = null) {
    const m = n || normalOf(a, b, c);
    if (!m) return;
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(m[0], m[1], m[2]);
      this.col.push(color.r, color.g, color.b);
      this.uv.push(0, 0);
    }
  }

  // a four-cornered piece with its normal from its corners
  face(a, b, c, d, color) {
    const n = normalOf(a, b, c) || normalOf(a, c, d);
    if (n) this.quad(a, b, c, d, n, color);
  }

  // ...turned so that it faces along `ref` ([x, y, z]) whichever way round
  // the corners were given
  facing(a, b, c, d, color, ref) {
    const n = normalOf(a, b, c) || normalOf(a, c, d);
    if (!n) return;
    if (n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] < 0) this.quad(d, c, b, a, [-n[0], -n[1], -n[2]], color);
    else this.quad(a, b, c, d, n, color);
  }

  // a flat polygon (convex, as [x, z] corners) at height y, facing up or down
  poly(pts, y, color, down = false) {
    // (corners in the order x right, z down on the page, clockwise; anything
    // else is turned round)
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      area += p[0] * q[1] - q[0] * p[1];
    }
    if (area < 0) pts = [...pts].reverse();
    for (let i = 1; i < pts.length - 1; i++) {
      const a = [pts[0][0], y, pts[0][1]];
      const b = [pts[i][0], y, pts[i][1]];
      const c = [pts[i + 1][0], y, pts[i + 1][1]];
      if (down) this.tri(a, b, c, color, [0, -1, 0]);
      else this.tri(a, c, b, color, [0, 1, 0]);
    }
  }

  // an upright prism over a convex polygon [x, z]: its top (and bottom) and
  // sides, the sides facing outward
  prism(pts, y0, y1, color, sideColor = color, { bottom = false } = {}) {
    let cx = 0;
    let cz = 0;
    for (const p of pts) {
      cx += p[0] / pts.length;
      cz += p[1] / pts.length;
    }
    this.poly(pts, y1, color);
    if (bottom) this.poly(pts, y0, color, true);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      const mx = (p[0] + q[0]) / 2 - cx;
      const mz = (p[1] + q[1]) / 2 - cz;
      this.facing([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], sideColor, [mx, 0, mz]);
    }
  }

  // a round rod from a to b ([x, y, z]), r across, `seg` sides, ends capped
  // if asked
  rod(a, b, r, color, seg = 4, caps = false) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-6) return;
    const t = [dx / l, dy / l, dz / l];
    const up = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]];
    const ul = Math.hypot(...u);
    u = u.map((v) => v / ul);
    const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
    const ring = (i) => {
      const th = ((i + 0.5) / seg) * Math.PI * 2 + (seg === 4 ? 0 : 0);
      const c = Math.cos(th);
      const s = Math.sin(th);
      return [c * u[0] + s * w[0], c * u[1] + s * w[1], c * u[2] + s * w[2]];
    };
    for (let i = 0; i < seg; i++) {
      const o0 = ring(i);
      const o1 = ring(i + 1);
      const p = (base, o) => [base[0] + o[0] * r, base[1] + o[1] * r, base[2] + o[2] * r];
      this.facing(p(a, o0), p(a, o1), p(b, o1), p(b, o0), color, [o0[0] + o1[0], o0[1] + o1[1], o0[2] + o1[2]]);
      if (caps) {
        this.tri(p(a, o1), p(a, o0), a.slice(), color, [-t[0], -t[1], -t[2]]);
        this.tri(p(b, o0), p(b, o1), b.slice(), color, t);
      }
    }
  }

  // a rod through a list of points
  line(pts, r, color, seg = 4) {
    for (let i = 0; i + 1 < pts.length; i++) this.rod(pts[i], pts[i + 1], r, color, seg);
  }

  // an upright cylinder, or a cone (r0 at the bottom, r1 at the top)
  cyl(x, y0, z, y1, r0, color, seg = 10, r1 = r0, caps = true) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const b = ((i + 1) / seg) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const cb = Math.cos(b);
      const sb = Math.sin(b);
      this.facing([x + ca * r0, y0, z + sa * r0], [x + cb * r0, y0, z + sb * r0], [x + cb * r1, y1, z + sb * r1], [x + ca * r1, y1, z + sa * r1], color, [(ca + cb) / 2, 0, (sa + sb) / 2]);
      if (caps) {
        if (r1 > 1e-6) this.tri([x, y1, z], [x + cb * r1, y1, z + sb * r1], [x + ca * r1, y1, z + sa * r1], color, [0, 1, 0]);
        if (r0 > 1e-6) this.tri([x, y0, z], [x + ca * r0, y0, z + sa * r0], [x + cb * r0, y0, z + sb * r0], color, [0, -1, 0]);
      }
    }
  }

  // a cylinder lying along x or z (axis 'x' | 'z'), middled on (x, y, z), `len` long
  lying(axis, x, y, z, len, r, color, seg = 10) {
    const h = len / 2;
    const a = axis === 'x' ? [x - h, y, z] : [x, y, z - h];
    const b = axis === 'x' ? [x + h, y, z] : [x, y, z + h];
    this.rod(a, b, r, color, seg, true);
  }

  // a ball
  ball(x, y, z, r, color, seg = 8) {
    const rows = [];
    for (let j = 0; j <= seg; j++) {
      const ph = (j / seg) * Math.PI;
      const row = [];
      for (let i = 0; i <= seg * 2; i++) {
        const th = (i / (seg * 2)) * Math.PI * 2;
        row.push([x + Math.sin(ph) * Math.cos(th) * r, y + Math.cos(ph) * r, z + Math.sin(ph) * Math.sin(th) * r]);
      }
      rows.push(row);
    }
    this.grid(rows, () => color, (p) => [p[0] - x, p[1] - y, p[2] - z]);
  }

  // a ring (a life ring, a tyre): round the point c, lying in the plane square
  // to `axis`, R from its middle to the middle of its body, r thick
  ring(c, axis, R, r, color, color2 = null, seg = 18, around = 7) {
    const ax = new THREE.Vector3(...axis).normalize();
    const up = Math.abs(ax.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(up, ax).normalize();
    const v = new THREE.Vector3().crossVectors(ax, u).normalize();
    const rows = [];
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      const dir = u.clone().multiplyScalar(Math.cos(th)).addScaledVector(v, Math.sin(th));
      const row = [];
      for (let j = 0; j <= around; j++) {
        const ph = (j / around) * Math.PI * 2;
        const p = new THREE.Vector3(c[0], c[1], c[2]).addScaledVector(dir, R + Math.cos(ph) * r).addScaledVector(ax, Math.sin(ph) * r);
        row.push([p.x, p.y, p.z]);
      }
      rows.push(row);
    }
    this.grid(rows, (i) => (color2 && Math.floor((i / seg) * 8) % 2 ? color2 : color), (p) => {
      // away from the ring's core
      const d = new THREE.Vector3(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
      const along = d.dot(ax);
      const flat = d.clone().addScaledVector(ax, -along);
      const core = flat.clone().normalize().multiplyScalar(R);
      return [d.x - core.x, d.y - core.y, d.z - core.z];
    });
  }

  // a box standing along the segment a-b in plan (thick across), from y0 to
  // y1. outer: the face on the left of a→b (looking from above: +x is to the
  // left of +z... it is the side the segment's left-hand normal points to),
  // inner: the other face; ends and top in `top`.
  obox(ax, az, bx, bz, y0, y1, thick, outer, inner = outer, top = outer, skip = '') {
    const dx = bx - ax;
    const dz = bz - az;
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) return;
    // the left-hand normal of a→b seen from above, with +z up the page and
    // +x to the left: n = (dz, -dx)/l points to the right of travel
    const nx = dz / l;
    const nz = -dx / l;
    const h = thick / 2;
    const P = (s, side, y) => [s === 0 ? ax + nx * h * side : bx + nx * h * side, y, s === 0 ? az + nz * h * side : bz + nz * h * side];
    const f = (key) => !skip.includes(key);
    // the face on the +n side
    if (f('o')) this.facing(P(0, 1, y0), P(1, 1, y0), P(1, 1, y1), P(0, 1, y1), outer, [nx, 0, nz]);
    if (f('i')) this.facing(P(0, -1, y0), P(1, -1, y0), P(1, -1, y1), P(0, -1, y1), inner, [-nx, 0, -nz]);
    if (f('t')) this.facing(P(0, 1, y1), P(1, 1, y1), P(1, -1, y1), P(0, -1, y1), top, [0, 1, 0]);
    if (f('b')) this.facing(P(0, 1, y0), P(1, 1, y0), P(1, -1, y0), P(0, -1, y0), top, [0, -1, 0]);
    if (f('a')) this.facing(P(0, 1, y0), P(0, -1, y0), P(0, -1, y1), P(0, 1, y1), top, [-dx, 0, -dz]);
    if (f('e')) this.facing(P(1, 1, y0), P(1, -1, y0), P(1, -1, y1), P(1, 1, y1), top, [dx, 0, dz]);
  }

  // words laid on any plane: the text middled on `o`, reading along `u`, up
  // along `v` (unit vectors), each lit square `px` across, facing u × v
  glyphs(text, o, u, v, px, color, small = false) {
    const L = layout(text, small);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const [i, j] of L.dots) {
      const a = (i + 0.5 - L.width / 2) * px;
      const b = (L.height / 2 - j - 0.5) * px;
      const c = [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b];
      const h = px * 0.48;
      const P = (s, t) => [c[0] + u[0] * h * s + v[0] * h * t, c[1] + u[1] * h * s + v[1] * h * t, c[2] + u[2] * h * s + v[2] * h * t];
      this.quad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), n, color);
    }
    return L.width * px;
  }

  // a flat shape on a plane: pts are [a, b] corners round a star-shaped
  // outline (a to the right, b up, in the shape's own units), laid with its
  // origin at `o` and its a and b axes along `u` and `v` (each an [x, y, z]
  // that already includes the scale), facing along `ref`
  shape(pts, o, u, v, color, ref) {
    let ca = 0;
    let cb = 0;
    for (const p of pts) {
      ca += p[0] / pts.length;
      cb += p[1] / pts.length;
    }
    const P = (a, b) => [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b];
    const c = P(ca, cb);
    for (let i = 0; i < pts.length; i++) {
      const p = P(...pts[i]);
      const q = P(...pts[(i + 1) % pts.length]);
      const n = normalOf(c, p, q);
      if (!n) continue;
      if (n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] < 0) this.tri(c, q, p, color, [-n[0], -n[1], -n[2]]);
      else this.tri(c, p, q, color, n);
    }
  }

  // A smooth surface through rows[i][j] = [x, y, z] (i along, j across or up):
  // each vertex takes the average of the normals round it. outward(p) says
  // roughly which way the surface faces at p (from the middle of the part, say)
  // so the corners need not be given in any particular order.
  // colorAt(i, j) -> THREE.Color for the quad whose corner is (i, j).
  grid(rows, colorAt, outward) {
    const I = rows.length;
    const J = rows[0].length;
    const nrm = [];
    for (let i = 0; i < I; i++) {
      nrm.push([]);
      for (let j = 0; j < J; j++) {
        const acc = [0, 0, 0];
        for (const [di, dj] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
          const i2 = i + di;
          const j2 = j + dj;
          if (i2 < 0 || i2 >= I || j2 < 0 || j2 >= J) continue;
          const p = rows[i][j];
          const q = rows[i2][j];
          const r = rows[i][j2];
          // (the corner's two edges, ordered so that every corner of the grid turns the same way)
          const n = di * dj > 0 ? normalOf(p, q, r) : normalOf(p, r, q);
          if (n) {
            acc[0] += n[0];
            acc[1] += n[1];
            acc[2] += n[2];
          }
        }
        const l = Math.hypot(...acc) || 1;
        nrm[i].push([acc[0] / l, acc[1] / l, acc[2] / l]);
      }
    }
    // which way round the whole is facing, from the middle of it
    const mid = rows[Math.floor(I / 2)][Math.floor(J / 2)];
    const o = outward(mid);
    const n0 = nrm[Math.floor(I / 2)][Math.floor(J / 2)];
    const sign = n0[0] * o[0] + n0[1] * o[1] + n0[2] * o[2] < 0 ? -1 : 1;
    for (let i = 0; i + 1 < I; i++) {
      for (let j = 0; j + 1 < J; j++) {
        const c = colorAt(i, j);
        const idx = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        const order = sign > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
        for (const k of order) {
          const [ii, jj] = idx[k];
          const p = rows[ii][jj];
          const n = nrm[ii][jj];
          this.pos.push(p[0], p[1], p[2]);
          this.nor.push(n[0] * sign, n[1] * sign, n[2] * sign);
          this.col.push(c.r, c.g, c.b);
          this.uv.push(0, 0);
        }
      }
    }
  }
}

// A group of one mesh per kit, in the material it's for: returns the meshes.
export function meshes(parent, list, { shadow = true } = {}) {
  const out = [];
  for (const [kit, material, name] of list) {
    if (kit.empty) continue;
    const m = new THREE.Mesh(kit.build(), material);
    m.castShadow = shadow && !material.transparent;
    m.receiveShadow = true;
    if (name) m.name = name;
    if (material.transparent) m.renderOrder = 2;
    parent.add(m);
    out.push(m);
  }
  return out;
}

// Whale outlines for signs, flags and charts: [a, b] corners round the shape,
// a to the right and b up, about one unit across. The tail of a whale going
// down (flukes in the air), a killer whale and a humpback seen from the side.
export const FLUKE = (() => {
  const half = [[0.07, 0], [0.06, 0.28], [0.1, 0.4], [0.24, 0.5], [0.44, 0.56], [0.5, 0.7], [0.4, 0.69], [0.26, 0.64], [0.12, 0.6], [0.0, 0.62]];
  const right = half.slice(0, -1);
  const left = half.slice(1, -1).reverse().map(([a, b]) => [-a, b]);
  return [...right, [0, 0.62], ...left, [-0.07, 0]].filter((p, i, arr) => i === 0 || p[0] !== arr[i - 1][0] || p[1] !== arr[i - 1][1]);
})();
export const ORCA = [[-0.5, 0.02], [-0.42, 0.12], [-0.25, 0.17], [-0.05, 0.19], [0.0, 0.4], [0.06, 0.19], [0.28, 0.14], [0.45, 0.05], [0.52, 0.16], [0.5, 0.0], [0.52, -0.08], [0.43, -0.02], [0.25, -0.1], [0.0, -0.14], [-0.2, -0.13], [-0.4, -0.08], [-0.5, -0.02]];
export const HUMPBACK = [[-0.5, 0.0], [-0.4, 0.1], [-0.2, 0.15], [0.0, 0.17], [0.12, 0.2], [0.18, 0.16], [0.3, 0.12], [0.45, 0.06], [0.52, 0.16], [0.5, 0.0], [0.52, -0.08], [0.43, -0.03], [0.3, -0.08], [0.1, -0.13], [0.0, -0.3], [-0.06, -0.12], [-0.25, -0.12], [-0.42, -0.07]];

const lerp = (a, b, t) => a + (b - a) * t;
const STEEL = col(0xc9ced3);

// A rail along a polyline of [x, z, y0, h] (y0 the deck it stands on, h the
// height of the top rail over it), posted every `post` m, with `mids` rails
// at those shares of the way up.
export function railRun(k, pts, { post = 1.15, mids = [0.5], r = 0.022, rt = 0.028, color = STEEL, posts = null } = {}) {
  const P = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(len / post));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      P.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]);
    }
  }
  P.push(pts[pts.length - 1]);
  for (const p of P) k.rod([p[0], p[2], p[1]], [p[0], p[2] + p[3], p[1]], r, color, 6);
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i];
    const b = P[i + 1];
    k.rod([a[0], a[2] + a[3], a[1]], [b[0], b[2] + b[3], b[1]], rt, color, 6);
    for (const m of mids) k.rod([a[0], a[2] + a[3] * m, a[1]], [b[0], b[2] + b[3] * m, b[1]], r * 0.75, color, 5);
  }
  if (posts) posts.push(...P);
}
// the capsules that stop you at a rail along `pts` ([x, z]) standing on y0
export function railSolids(out, pts, y0, h = 2.2) {
  for (let i = 0; i + 1 < pts.length; i++) {
    out.push({ ax: pts[i][0], az: pts[i][1], bx: pts[i + 1][0], bz: pts[i + 1][1], r: 0.06, bottom: y0 - 0.4, topA: y0 + h, topB: y0 + h });
  }
}

// A polyline's points, [x, z, y0, h], taken again about `step` apart.
export function resample(pts, step) {
  let total = 0;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cum.push(total);
  }
  const k = Math.max(1, Math.round(total / step));
  const out = [];
  let j = 1;
  for (let i = 0; i <= k; i++) {
    const t = (total * i) / k;
    while (j < pts.length - 1 && cum[j] < t) j++;
    const f = cum[j] > cum[j - 1] ? (t - cum[j - 1]) / (cum[j] - cum[j - 1]) : 0;
    out.push(pts[j - 1].map((v, c) => lerp(v, pts[j][c], f)));
  }
  return out;
}
