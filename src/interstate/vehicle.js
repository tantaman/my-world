// What a lofted car is built from besides its skin (loft.js): sweeps of a
// small profile along a path, for bumpers, rails and trim; a lathed tyre
// with round shoulders, and a wheel's face lathed to take a painted disc;
// glass and trim draped on the skin; and a bag of parts that comes out
// merged into one geometry a material, so a car costs one draw for each.
// Every model faces +X with its origin on the ground under its middle.
//
// Ported from the abduction study (abduction/src/props/vehicle.js), less
// its node materials (models.js has the game's) and with fewer segments
// round a wheel; the draped glass and trim are new, since the game's
// windows are glass, where the study painted them on the skin.
import { BufferGeometry, Float32BufferAttribute, LatheGeometry, Vector2, Vector3, Matrix4, Euler } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const WHEEL_SEGMENTS = 28;   // round a tyre and its face (the study's had 48)

// A profile [[n, b], ...] swept along a path of points: n along `out(p, i)`
// (made square to the path), b square to both. Smooth normals; the ends
// are open unless `caps`, which closes each with a flat fan (for a convex
// profile: a bumper's square ends). closed: false leaves the profile open
// (a bumper's back).
export function sweep(profile, path, out, { closed = true, caps = false } = {}) {
  const pos = [], uvs = [], idx = [];
  const P = path.map((p) => new Vector3(...p));
  const t = new Vector3(), n = new Vector3(), b = new Vector3(), o = new Vector3();
  let along = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[Math.max(0, i - 1)], c = P[Math.min(P.length - 1, i + 1)];
    t.subVectors(c, a).normalize();
    o.set(...out(path[i], i));
    n.copy(o).addScaledVector(t, -o.dot(t)).normalize();
    b.crossVectors(t, n);
    if (i > 0) along += P[i].distanceTo(P[i - 1]);
    for (let k = 0; k < profile.length; k++) {
      const [pn, pb] = profile[k];
      pos.push(P[i].x + n.x * pn + b.x * pb, P[i].y + n.y * pn + b.y * pb, P[i].z + n.z * pn + b.z * pb);
      uvs.push(along, k / (profile.length - 1));
    }
  }
  const w = profile.length;
  const ring = closed ? w : w - 1;
  for (let i = 0; i < P.length - 1; i++) {
    for (let k = 0; k < ring; k++) {
      const k1 = (k + 1) % w;
      const a = i * w + k, bb = i * w + k1, c = (i + 1) * w + k, d = (i + 1) * w + k1;
      idx.push(a, bb, c, bb, d, c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (!caps) return g;
  // Each end a fan round its own middle, facing out along the path, with
  // its own flat normal (kept apart from the tube's smooth ones).
  const ends = [g];
  for (const [i, j] of [[0, 1], [P.length - 1, P.length - 2]]) {
    o.subVectors(P[i], P[j]).normalize();
    const ring = [];
    for (let k = 0; k < w; k++) ring.push(new Vector3(pos[(i * w + k) * 3], pos[(i * w + k) * 3 + 1], pos[(i * w + k) * 3 + 2]));
    const c = ring.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(w);
    // Which way the ring runs round the path decides the winding.
    n.subVectors(ring[0], c).cross(t.subVectors(ring[1], c));
    const flip = n.dot(o) < 0;
    const fp = [c.x, c.y, c.z], fi = [];
    for (const p of ring) fp.push(p.x, p.y, p.z);
    for (let k = 0; k < w; k++) {
      const a = 1 + k, b2 = 1 + ((k + 1) % w);
      fi.push(0, flip ? b2 : a, flip ? a : b2);
    }
    const e = new BufferGeometry();
    e.setAttribute('position', new Float32BufferAttribute(fp, 3));
    e.setAttribute('normal', new Float32BufferAttribute(Array.from({ length: w + 1 }, () => [o.x, o.y, o.z]).flat(), 3));
    e.setAttribute('uv', new Float32BufferAttribute(new Float32Array((w + 1) * 2), 2));
    e.setIndex(fi);
    ends.push(e);
  }
  return mergeGeometries(ends, false);
}

// A rounded rectangle as a closed profile, w x h, corner radius r, for sweeps.
export function roundedRect(w, h, r, per = 3) {
  const out = [];
  const corners = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 0.5], [-w / 2 + r, -h / 2 + r, 1], [w / 2 - r, -h / 2 + r, 1.5]];
  for (const [cx, cy, a0] of corners) {
    for (let k = 0; k <= per; k++) {
      const a = (a0 + (k / per) * 0.5) * Math.PI;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return out;
}

// A tyre's cross-section, lathed: radius R, width w, sitting on a rim of
// radius rim. The axle is along Z, the outer face toward +Z. The inner
// side, which only shows from under the arch, is plainer than the outer.
export function tyreGeometry(R, w, rim) {
  const h = w / 2;
  const prof = [
    [rim, -h * 0.82], [rim + (R - rim) * 0.45, -h * 1.0], [R - 0.02, -h * 0.92],
    [R, -h * 0.6], [R + 0.002, 0], [R, h * 0.6],
    [R - 0.012, h * 0.86], [R - 0.035, h * 0.98], [rim + (R - rim) * 0.45, h * 1.0], [rim + 0.012, h * 0.94], [rim, h * 0.82],
  ];
  const g = new LatheGeometry(prof.map(([r, y]) => new Vector2(r, y)), WHEEL_SEGMENTS);
  g.rotateX(Math.PI / 2);
  return g;
}

// A wheel's face, lathed from [r, depth] (depth toward the outside, +Z
// once turned), outside in, with texture coordinates laid flat across it so
// a painted disc of radius `disc` fits it.
export function wheelFace(prof, disc) {
  const g = new LatheGeometry(prof.map(([r, y]) => new Vector2(r, y)), WHEEL_SEGMENTS);
  const p = g.attributes.position;
  const uvs = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uvs[i * 2] = 0.5 + p.getX(i) / (2 * disc);
    uvs[i * 2 + 1] = 0.5 - p.getZ(i) / (2 * disc);
  }
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  g.rotateX(Math.PI / 2);
  return g;
}

// A sheet laid on a surface a little proud of it: `outline` a closed
// polygon in the surface's own two coordinates (u, v), and
// drape(u, v) -> { p: [x, y, z], n: [x, y, z] } the surface's point and
// outward normal there. A pane: the outline filled (a fan from its middle,
// for a convex outline), each edge cut into `cuts` so it follows the
// surface. `lift` m off the surface.
export function drapedPane(outline, drape, { lift = 0.004, cuts = 4 } = {}) {
  const ring = subdivide(outline, cuts);
  let cu = 0, cv = 0;
  for (const [u, v] of ring) { cu += u; cv += v; }
  cu /= ring.length; cv /= ring.length;
  // Rings from the middle out, so a curved surface is followed inside too.
  const RINGS = 3;
  const pos = [], nor = [], idx = [];
  const put = (u, v) => {
    const { p, n } = drape(u, v);
    pos.push(p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift);
    nor.push(...n);
  };
  put(cu, cv);
  for (let r = 1; r <= RINGS; r++) {
    const f = r / RINGS;
    for (const [u, v] of ring) put(cu + (u - cu) * f, cv + (v - cv) * f);
  }
  const M = ring.length;
  for (let j = 0; j < M; j++) idx.push(0, 1 + j, 1 + ((j + 1) % M));
  for (let r = 1; r < RINGS; r++) {
    const a0 = 1 + (r - 1) * M, b0 = 1 + r * M;
    for (let j = 0; j < M; j++) {
      const j1 = (j + 1) % M;
      idx.push(a0 + j, b0 + j, b0 + j1, a0 + j, b0 + j1, a0 + j1);
    }
  }
  return windOut(geometry(pos, nor, idx), drape(cu, cv).n);
}

// A rounded strip along a closed outline (a window's chrome surround):
// `width` across, centred on the outline, its middle `crown` m prouder
// than its edges, which sit `lift` (inside, over the pane) and `liftOut`
// (outside, on the paint) off the surface. Normals lean out over the
// edges, so it catches the light as a rounded moulding does.
export function drapedTrim(outline, drape, { width = 0.018, lift = 0.005, liftOut = 0.0015, crown = 0.003, cuts = 4 } = {}) {
  const ring = subdivide(outline, cuts);
  const M = ring.length;
  // Which way round the outline runs, so "inside" is known.
  let area = 0;
  for (let j = 0; j < M; j++) { const [a, b] = ring[j], [c, d] = ring[(j + 1) % M]; area += a * d - c * b; }
  const turn = area > 0 ? 1 : -1;
  const pos = [], nor = [], idx = [];
  const LEAN = 0.6;    // how far the edges' normals lean out, as a share of the across direction
  for (let j = 0; j < M; j++) {
    const prev = ring[(j + M - 1) % M], here = ring[j], next = ring[(j + 1) % M];
    // The inward direction at here: the mean of the two edges' inward normals (a miter, kept modest).
    const e1 = norm2([here[0] - prev[0], here[1] - prev[1]]);
    const e2 = norm2([next[0] - here[0], next[1] - here[1]]);
    const n1 = [-e1[1] * turn, e1[0] * turn], n2 = [-e2[1] * turn, e2[0] * turn];
    const m = norm2([n1[0] + n2[0], n1[1] + n2[1]]);
    const k = Math.min(2, 1 / Math.max(0.3, m[0] * n1[0] + m[1] * n1[1]));
    const h = (width / 2) * k;
    const at = (s, off, leanIn) => {
      const u = here[0] + m[0] * h * s, v = here[1] + m[1] * h * s;
      const { p, n } = drape(u, v);
      // The across direction on the surface, toward the inside, for leaning the normal.
      const q = drape(u + m[0] * 0.002, v + m[1] * 0.002).p;
      const across = norm3([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
      const nn = norm3([n[0] + across[0] * leanIn, n[1] + across[1] * leanIn, n[2] + across[2] * leanIn]);
      pos.push(p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off);
      nor.push(...nn);
    };
    at(1, lift, LEAN);
    at(0, Math.max(lift, liftOut) + crown, 0);
    at(-1, liftOut, -LEAN);
  }
  for (let j = 0; j < M; j++) {
    const a = j * 3, b = ((j + 1) % M) * 3;
    for (let r = 0; r < 2; r++) idx.push(a + r, b + r, a + r + 1, a + r + 1, b + r, b + r + 1);
  }
  return windOut(geometry(pos, nor, idx), drape(...centre(ring)).n);
}

function subdivide(outline, cuts) {
  const out = [];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    for (let k = 0; k < cuts; k++) out.push([a[0] + ((b[0] - a[0]) * k) / cuts, a[1] + ((b[1] - a[1]) * k) / cuts]);
  }
  return out;
}
const centre = (ring) => {
  let u = 0, v = 0;
  for (const p of ring) { u += p[0]; v += p[1]; }
  return [u / ring.length, v / ring.length];
};
const norm2 = ([a, b]) => { const l = Math.hypot(a, b) || 1; return [a / l, b / l]; };
const norm3 = ([a, b, c]) => { const l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };

function geometry(pos, nor, idx) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  return g;
}

// Turn every triangle to face along `out` (the drape's outward normal at
// its middle), whichever way its outline ran.
function windOut(g, out) {
  const p = g.attributes.position, idx = g.index.array;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  a.fromBufferAttribute(p, idx[0]); b.fromBufferAttribute(p, idx[1]); c.fromBufferAttribute(p, idx[2]);
  const n = b.sub(a).cross(c.sub(a));
  if (n.x * out[0] + n.y * out[1] + n.z * out[2] < 0) {
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
  return g;
}

// A bag of parts, each in a slot (what it will be drawn with), placed;
// merged() gives one indexed geometry a slot, with position, normal and
// uv, and a colour too in the slots asked for (each part one colour).
export class Parts {
  constructor({ coloured = [] } = {}) {
    this.slots = new Map();
    this.coloured = new Set(coloured);
  }

  add(slot, geometry, { at = [0, 0, 0], turn = [0, 0, 0], colour = null } = {}) {
    const g = geometry.clone();
    const m = new Matrix4().makeRotationFromEuler(new Euler(turn[0], turn[1], turn[2]));
    m.setPosition(at[0], at[1], at[2]);
    g.applyMatrix4(m);
    if (!g.index) {
      const n = g.attributes.position.count;
      g.setIndex(Array.from({ length: n }, (_, i) => i));
    }
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (this.coloured.has(slot)) {
      const c = colour ?? [1, 1, 1];
      const n = g.attributes.position.count;
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set(c, i * 3);
      g.setAttribute('color', new Float32BufferAttribute(a, 3));
    }
    if (!this.slots.has(slot)) this.slots.set(slot, []);
    this.slots.get(slot).push(g);
    return this;
  }

  merged() {
    const out = new Map();
    for (const [slot, list] of this.slots) {
      out.set(slot, mergeGeometries(list, false));
      for (const g of list) g.dispose();
    }
    return out;
  }
}
