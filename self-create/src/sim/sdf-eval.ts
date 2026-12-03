import { NoiseKind, PatternKind, SdfOp } from '../ir/sdf-compiler.ts';
import type { CompiledMaterial, CompiledSdf } from '../ir/sdf-compiler.ts';
import { fbm3, perlin3, ridged3, worley3 } from '../lang/noise.ts';

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Exact lower-bound distance from point (x,y,z) to node i's AABB (0 if inside). */
function aabbLowerBound(bounds: Float32Array, nodeIdx: number, x: number, y: number, z: number): number {
  const o = nodeIdx * 6;
  const dx = x < bounds[o] ? bounds[o] - x : x > bounds[o + 3] ? x - bounds[o + 3] : 0;
  const dy = y < bounds[o + 1] ? bounds[o + 1] - y : y > bounds[o + 4] ? y - bounds[o + 4] : 0;
  const dz = z < bounds[o + 2] ? bounds[o + 2] - z : z > bounds[o + 5] ? z - bounds[o + 5] : 0;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// ── Primitive SDF Kernels (Inigo Quilez exact 3D formulas) ───────────────

function sdRoundCone(
  px: number, py: number, pz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  r1: number, r2: number,
): number {
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  if (l2 < 1e-10) {
    return Math.hypot(px - ax, py - ay, pz - az) - Math.max(r1, r2);
  }
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1.0 / l2;
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;

  const x2x = pax * l2 - bax * y;
  const x2y = pay * l2 - bay * y;
  const x2z = paz * l2 - baz * y;
  const x2 = x2x * x2x + x2y * x2y + x2z * x2z;
  const y2 = y * y * l2;
  const z2 = z * z * l2;

  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  if (a2 <= 1e-10) {
    return Math.sqrt(x2 + y2) * il2 - r1;
  }
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

function sdCone(px: number, py: number, pz: number, r: number, h: number): number {
  // Base at y=0, tip at y=h -> shift into IQ's tip-at-origin space (ty = py - h)
  const qx = Math.hypot(px, pz);
  const qy = py - h;
  const wx = r;
  const wy = -h;
  const wLenSq = wx * wx + wy * wy;
  const t1 = clamp((qx * wx + qy * wy) / wLenSq, 0, 1);
  const ax = qx - wx * t1;
  const ay = qy - wy * t1;
  const bx = qx - wx * clamp(qx / wx, 0, 1);
  const by = qy - wy;
  const k = Math.sign(wy);
  const d = Math.min(ax * ax + ay * ay, bx * bx + by * by);
  const s = Math.max(k * (qx * wy - qy * wx), k * (qy - wy));
  return Math.sqrt(d) * Math.sign(s);
}

function sdPrism(px: number, py: number, pz: number, sides: number, r: number, hh: number, round: number): number {
  const sector = (Math.PI * 2) / sides;
  const angle = Math.atan2(pz, px);
  const folded = Math.abs((((angle % sector) + sector + sector * 0.5) % sector) - sector * 0.5);
  const rad = Math.hypot(px, pz);
  const ux = Math.cos(folded) * rad;
  const uz = Math.sin(folded) * rad;
  const apothem = r - round;
  const halfSide = apothem * Math.tan(sector * 0.5);
  const dx = ux - apothem;
  const dz = Math.max(0, Math.abs(uz) - halfSide);
  const d2d = dx > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
  const dy = Math.abs(py) - (hh - round);
  return Math.hypot(Math.max(d2d, 0), Math.max(dy, 0)) + Math.min(Math.max(d2d, dy), 0) - round;
}

function evalNodeDist(sdf: CompiledSdf, idx: number, x: number, y: number, z: number): number {
  const op = sdf.op[idx];
  const pOff = sdf.paramOffset[idx];
  const p = sdf.params;

  switch (op) {
    case SdfOp.SPHERE:
      return Math.hypot(x, y, z) - p[pOff];

    case SdfOp.ELLIPSOID: {
      const rx = p[pOff], ry = p[pOff + 1], rz = p[pOff + 2];
      const k0 = Math.hypot(x / rx, y / ry, z / rz);
      if (k0 < 1e-8) return -Math.min(rx, ry, rz);
      const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
      return (k0 * (k0 - 1.0)) / k1;
    }

    case SdfOp.BOX: {
      const hx = p[pOff], hy = p[pOff + 1], hz = p[pOff + 2], r = p[pOff + 3];
      const qx = Math.abs(x) - (hx - r);
      const qy = Math.abs(y) - (hy - r);
      const qz = Math.abs(z) - (hz - r);
      const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
      const inn = Math.min(Math.max(qx, Math.max(qy, qz)), 0);
      return out + inn - r;
    }

    case SdfOp.CAPSULE: {
      const ax = p[pOff], ay = p[pOff + 1], az = p[pOff + 2];
      const bx = p[pOff + 3], by = p[pOff + 4], bz = p[pOff + 5];
      const r = p[pOff + 6];
      const pax = x - ax, pay = y - ay, paz = z - az;
      const bax = bx - ax, bay = by - ay, baz = bz - az;
      const denom = bax * bax + bay * bay + baz * baz;
      const h = denom > 1e-10 ? clamp((pax * bax + pay * bay + paz * baz) / denom, 0, 1) : 0;
      return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
    }

    case SdfOp.TAPERED_CAPSULE:
      return sdRoundCone(
        x, y, z,
        p[pOff], p[pOff + 1], p[pOff + 2],
        p[pOff + 3], p[pOff + 4], p[pOff + 5],
        p[pOff + 6], p[pOff + 7],
      );

    case SdfOp.RIBBED_CAPSULE: {
      const ax = p[pOff], ay = p[pOff + 1], az = p[pOff + 2];
      const bx = p[pOff + 3], by = p[pOff + 4], bz = p[pOff + 5];
      const r1 = p[pOff + 6], r2 = p[pOff + 7];
      const ribFreq = p[pOff + 8], ribAmp = p[pOff + 9], arcOffset = p[pOff + 10];
      const pax = x - ax, pay = y - ay, paz = z - az;
      const bax = bx - ax, bay = by - ay, baz = bz - az;
      const lenSq = bax * bax + bay * bay + baz * baz;
      const len = Math.sqrt(lenSq);
      const h = lenSq > 1e-10 ? clamp((pax * bax + pay * bay + paz * baz) / lenSq, 0, 1) : 0;
      const distToAxis = Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h);
      const baseR = mix(r1, r2, h);
      const rib = Math.sin((arcOffset + h * len) * ribFreq) * ribAmp * baseR;
      // Scale distance slightly (<1) for Lipschitz safety with corrugated ribs
      return (distToAxis - (baseR + rib)) * 0.78;
    }

    case SdfOp.CYLINDER: {
      const r = p[pOff], hh = p[pOff + 1], round = p[pOff + 2];
      const dx = Math.hypot(x, z) - (r - round);
      const dy = Math.abs(y) - (hh - round);
      return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - round;
    }

    case SdfOp.CONE:
      return sdCone(x, y, z, p[pOff], p[pOff + 1]);

    case SdfOp.TORUS: {
      const major = p[pOff], minor = p[pOff + 1];
      const qx = Math.hypot(x, z) - major;
      return Math.hypot(qx, y) - minor;
    }

    case SdfOp.PRISM:
      return sdPrism(x, y, z, p[pOff], p[pOff + 1], p[pOff + 2], p[pOff + 3]);

    // ── Combinators ────────────────────────────────────────────────────

    case SdfOp.UNION: {
      const ca = sdf.childA[idx];
      const cb = sdf.childB[idx];
      const da = evalNodeDist(sdf, ca, x, y, z);
      // AABB pruning: skip childB if its AABB is strictly farther than da
      if (aabbLowerBound(sdf.bounds, cb, x, y, z) >= da) return da;
      const db = evalNodeDist(sdf, cb, x, y, z);
      return da < db ? da : db;
    }

    case SdfOp.SMOOTH_UNION: {
      const ca = sdf.childA[idx];
      const cb = sdf.childB[idx];
      const k = p[pOff];
      const da = evalNodeDist(sdf, ca, x, y, z);
      if (k <= 1e-6) {
        if (aabbLowerBound(sdf.bounds, cb, x, y, z) >= da) return da;
        const db = evalNodeDist(sdf, cb, x, y, z);
        return da < db ? da : db;
      }
      if (aabbLowerBound(sdf.bounds, cb, x, y, z) >= da + k) return da;
      const db = evalNodeDist(sdf, cb, x, y, z);
      const h = Math.max(k - Math.abs(da - db), 0) / k;
      return Math.min(da, db) - h * h * k * 0.25;
    }

    case SdfOp.SUBTRACT: {
      const da = evalNodeDist(sdf, sdf.childA[idx], x, y, z);
      const cb = sdf.childB[idx];
      // If query is far outside the cutter's AABB, -db is negative and won't raise da
      if (aabbLowerBound(sdf.bounds, cb, x, y, z) > 0 && da > 0) return da;
      const db = evalNodeDist(sdf, cb, x, y, z);
      return da > -db ? da : -db;
    }

    case SdfOp.SMOOTH_SUBTRACT: {
      const da = evalNodeDist(sdf, sdf.childA[idx], x, y, z);
      const db = evalNodeDist(sdf, sdf.childB[idx], x, y, z);
      const k = p[pOff];
      if (k <= 1e-6) return da > -db ? da : -db;
      const h = clamp(0.5 - (0.5 * (da + db)) / k, 0, 1);
      return mix(da, -db, h) + k * h * (1 - h);
    }

    case SdfOp.INTERSECT: {
      const da = evalNodeDist(sdf, sdf.childA[idx], x, y, z);
      const db = evalNodeDist(sdf, sdf.childB[idx], x, y, z);
      return da > db ? da : db;
    }

    case SdfOp.SMOOTH_INTERSECT: {
      const da = evalNodeDist(sdf, sdf.childA[idx], x, y, z);
      const db = evalNodeDist(sdf, sdf.childB[idx], x, y, z);
      const k = p[pOff];
      if (k <= 1e-6) return da > db ? da : db;
      const h = clamp(0.5 - (0.5 * (db - da)) / k, 0, 1);
      return mix(db, da, h) + k * h * (1 - h);
    }

    // ── Distance Modifiers ─────────────────────────────────────────────

    case SdfOp.SHELL:
      return Math.abs(evalNodeDist(sdf, sdf.childA[idx], x, y, z)) - p[pOff];

    case SdfOp.THICKEN:
      return evalNodeDist(sdf, sdf.childA[idx], x, y, z) - p[pOff];

    case SdfOp.DISPLACE: {
      const d = evalNodeDist(sdf, sdf.childA[idx], x, y, z);
      const nKind = p[pOff], freq = p[pOff + 1], amp = p[pOff + 2], oct = p[pOff + 3], seed = p[pOff + 4];
      const nx = x * freq, ny = y * freq, nz = z * freq;
      let n = 0;
      if (nKind === NoiseKind.PERLIN) n = perlin3(nx, ny, nz, seed);
      else if (nKind === NoiseKind.FBM) n = fbm3(nx, ny, nz, oct, 2.0, 0.5, seed);
      else if (nKind === NoiseKind.RIDGED) n = ridged3(nx, ny, nz, oct, 2.0, 0.5, seed) * 2 - 1;
      else n = worley3(nx, ny, nz, seed) * 2 - 1;
      return (d + amp * n) * 0.85;
    }

    // ── Domain Transforms ──────────────────────────────────────────────

    case SdfOp.TRANSLATE:
      return evalNodeDist(sdf, sdf.childA[idx], x - p[pOff], y - p[pOff + 1], z - p[pOff + 2]);

    case SdfOp.ROTATE: {
      // Apply inverse rotation M^T to p
      const qx = p[pOff] * x + p[pOff + 3] * y + p[pOff + 6] * z;
      const qy = p[pOff + 1] * x + p[pOff + 4] * y + p[pOff + 7] * z;
      const qz = p[pOff + 2] * x + p[pOff + 5] * y + p[pOff + 8] * z;
      return evalNodeDist(sdf, sdf.childA[idx], qx, qy, qz);
    }

    case SdfOp.SCALE: {
      const sx = p[pOff], sy = p[pOff + 1], sz = p[pOff + 2], minS = p[pOff + 3];
      return evalNodeDist(sdf, sdf.childA[idx], x / sx, y / sy, z / sz) * minS;
    }

    case SdfOp.MIRROR: {
      const mask = p[pOff] | 0;
      const qx = (mask & 1) ? Math.abs(x) : x;
      const qy = (mask & 2) ? Math.abs(y) : y;
      const qz = (mask & 4) ? Math.abs(z) : z;
      return evalNodeDist(sdf, sdf.childA[idx], qx, qy, qz);
    }

    case SdfOp.RADIAL: {
      const count = p[pOff], axis = p[pOff + 1] | 0, offset = p[pOff + 2];
      const sector = (Math.PI * 2) / count;
      const coords = [x, y, z];
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      const angle = Math.atan2(coords[v], coords[u]) - offset;
      const rad = Math.hypot(coords[u], coords[v]);
      const folded = (((angle % sector) + sector + sector * 0.5) % sector) - sector * 0.5;
      coords[u] = Math.cos(folded) * rad;
      coords[v] = Math.sin(folded) * rad;
      return evalNodeDist(sdf, sdf.childA[idx], coords[0], coords[1], coords[2]);
    }

    case SdfOp.ARRAY: {
      const cx = p[pOff], cy = p[pOff + 1], cz = p[pOff + 2];
      const sx = p[pOff + 3], sy = p[pOff + 4], sz = p[pOff + 5];
      const qx = cx > 1 && Math.abs(sx) > 1e-6 ? x - sx * (clamp(Math.round(x / sx + (cx - 1) * 0.5), 0, cx - 1) - (cx - 1) * 0.5) : x;
      const qy = cy > 1 && Math.abs(sy) > 1e-6 ? y - sy * (clamp(Math.round(y / sy + (cy - 1) * 0.5), 0, cy - 1) - (cy - 1) * 0.5) : y;
      const qz = cz > 1 && Math.abs(sz) > 1e-6 ? z - sz * (clamp(Math.round(z / sz + (cz - 1) * 0.5), 0, cz - 1) - (cz - 1) * 0.5) : z;
      return evalNodeDist(sdf, sdf.childA[idx], qx, qy, qz);
    }

    case SdfOp.TWIST: {
      const axis = p[pOff] | 0;
      const k = p[pOff + 1];
      const coords = [x, y, z];
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      const ang = coords[axis] * k;
      const c = Math.cos(ang), s = Math.sin(ang);
      const nu = coords[u] * c - coords[v] * s;
      const nv = coords[u] * s + coords[v] * c;
      coords[u] = nu;
      coords[v] = nv;
      return evalNodeDist(sdf, sdf.childA[idx], coords[0], coords[1], coords[2]) * 0.85;
    }

    case SdfOp.BEND: {
      const axis = p[pOff] | 0;
      const k = p[pOff + 1];
      const coords = [x, y, z];
      // Bend perpendicular plane around `axis`
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      const ang = coords[v] * k;
      const c = Math.cos(ang), s = Math.sin(ang);
      const nu = coords[u] * c - coords[v] * s;
      const nv = coords[u] * s + coords[v] * c;
      coords[u] = nu;
      coords[v] = nv;
      return evalNodeDist(sdf, sdf.childA[idx], coords[0], coords[1], coords[2]) * 0.85;
    }

    case SdfOp.TAPER: {
      const axis = p[pOff] | 0;
      const from = p[pOff + 1], to = p[pOff + 2], lo = p[pOff + 3], hi = p[pOff + 4];
      const coords = [x, y, z];
      const t = hi > lo + 1e-6 ? clamp((coords[axis] - lo) / (hi - lo), 0, 1) : 0.5;
      const s = Math.max(0.05, mix(from, to, t));
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      coords[u] /= s;
      coords[v] /= s;
      return evalNodeDist(sdf, sdf.childA[idx], coords[0], coords[1], coords[2]) * Math.min(1, s);
    }

    default:
      return 1e6;
  }
}

export function evalDistance(sdf: CompiledSdf, x: number, y: number, z: number): number {
  return evalNodeDist(sdf, sdf.root, x, y, z);
}

/** 4-sample tetrahedron gradient normal (normalized outward). */
export function evalNormal(
  sdf: CompiledSdf,
  x: number,
  y: number,
  z: number,
  eps: number,
  out: Float32Array,
  outOff: number,
): void {
  const d1 = evalNodeDist(sdf, sdf.root, x + eps, y - eps, z - eps);
  const d2 = evalNodeDist(sdf, sdf.root, x - eps, y - eps, z + eps);
  const d3 = evalNodeDist(sdf, sdf.root, x - eps, y + eps, z - eps);
  const d4 = evalNodeDist(sdf, sdf.root, x + eps, y + eps, z + eps);
  const nx = d1 - d2 - d3 + d4;
  const ny = -d1 - d2 + d3 + d4;
  const nz = -d1 + d2 - d3 + d4;
  const len = Math.hypot(nx, ny, nz);
  if (len > 1e-10) {
    out[outOff] = nx / len;
    out[outOff + 1] = ny / len;
    out[outOff + 2] = nz / len;
  } else {
    out[outOff] = 0;
    out[outOff + 1] = 1;
    out[outOff + 2] = 0;
  }
}

// ── Material Evaluation & Smooth Blending (only called at final surface vertices!) ──

export interface MaterialSample {
  d: number;
  r: number; g: number; b: number;
  ir: number; ig: number; ib: number;
  sr: number; sg: number; sb: number;
  er: number; eg: number; eb: number;
  rim: number;
  metallic: number;
}

export function createMaterialSample(): MaterialSample {
  return {
    d: 0,
    r: 0.84, g: 0.87, b: 0.94,
    ir: 0.2, ig: 0.21, ib: 0.26,
    sr: 0.58, sg: 0.6, sb: 0.72,
    er: 0, eg: 0, eb: 0,
    rim: 0.35,
    metallic: 0,
  };
}

function evalPatternMask(mat: CompiledMaterial, x: number, y: number, z: number): number {
  const s = mat.patternScale;
  switch (mat.patternKind) {
    case PatternKind.SOLID:
      return 0;
    case PatternKind.STRIPES:
      return Math.sin(x * s * Math.PI * 2) > 0.2 ? 1 : 0;
    case PatternKind.BANDS:
      return Math.sin(y * s * Math.PI * 2) > 0.2 ? 1 : 0;
    case PatternKind.DOTS: {
      const fx = Math.abs((((x * s) % 1) + 1) % 1 - 0.5);
      const fy = Math.abs((((y * s) % 1) + 1) % 1 - 0.5);
      const fz = Math.abs((((z * s) % 1) + 1) % 1 - 0.5);
      return Math.hypot(fx, fy, fz) < 0.28 ? 1 : 0;
    }
    case PatternKind.CRACKS: {
      const w = worley3(x * s, y * s, z * s, 17);
      return w < 0.16 ? 1 : 0;
    }
    case PatternKind.SCALES: {
      const n = worley3(x * s, y * s * 1.3, z * s, 29);
      return clamp((0.55 - n) * 2.5, 0, 1);
    }
    case PatternKind.STONE: {
      const n = fbm3(x * s, y * s, z * s, 3, 2.0, 0.5, 11);
      return clamp(n * 0.5 + 0.5, 0, 1);
    }
    case PatternKind.GRID: {
      const gx = Math.abs((((x * s) % 1) + 1) % 1 - 0.5);
      const gy = Math.abs((((y * s) % 1) + 1) % 1 - 0.5);
      const gz = Math.abs((((z * s) % 1) + 1) % 1 - 0.5);
      return gx > 0.44 || gy > 0.44 || gz > 0.44 ? 1 : 0;
    }
    case PatternKind.NOISE: {
      const n = perlin3(x * s, y * s, z * s, 5);
      return n > 0.1 ? 1 : 0;
    }
  }
}

function writeLeafMat(mat: CompiledMaterial, d: number, x: number, y: number, z: number, out: MaterialSample): void {
  const m = evalPatternMask(mat, x, y, z);
  out.d = d;
  out.r = mix(mat.color[0], mat.color2[0], m);
  out.g = mix(mat.color[1], mat.color2[1], m);
  out.b = mix(mat.color[2], mat.color2[2], m);
  out.ir = mat.ink[0];
  out.ig = mat.ink[1];
  out.ib = mat.ink[2];
  out.sr = mix(mat.shade[0], mat.color2[0] * 0.72, m);
  out.sg = mix(mat.shade[1], mat.color2[1] * 0.70, m);
  out.sb = mix(mat.shade[2], mat.color2[2] * 0.76, m);
  out.er = mat.emissive[0] + mat.color2[0] * mat.emissive2 * m;
  out.eg = mat.emissive[1] + mat.color2[1] * mat.emissive2 * m;
  out.eb = mat.emissive[2] + mat.color2[2] * mat.emissive2 * m;
  out.rim = mat.rim;
  out.metallic = mat.metallic;
}

function blendSamples(a: MaterialSample, b: MaterialSample, t: number, d: number, out: MaterialSample): void {
  out.d = d;
  out.r = mix(a.r, b.r, t);
  out.g = mix(a.g, b.g, t);
  out.b = mix(a.b, b.b, t);
  out.ir = mix(a.ir, b.ir, t);
  out.ig = mix(a.ig, b.ig, t);
  out.ib = mix(a.ib, b.ib, t);
  out.sr = mix(a.sr, b.sr, t);
  out.sg = mix(a.sg, b.sg, t);
  out.sb = mix(a.sb, b.sb, t);
  out.er = mix(a.er, b.er, t);
  out.eg = mix(a.eg, b.eg, t);
  out.eb = mix(a.eb, b.eb, t);
  out.rim = mix(a.rim, b.rim, t);
  out.metallic = mix(a.metallic, b.metallic, t);
}

function evalNodeMat(sdf: CompiledSdf, idx: number, x: number, y: number, z: number, out: MaterialSample): void {
  const op = sdf.op[idx];
  const pOff = sdf.paramOffset[idx];
  const p = sdf.params;

  // Leaves
  if (op < 20) {
    const d = evalNodeDist(sdf, idx, x, y, z);
    writeLeafMat(sdf.materials[sdf.matIdx[idx]], d, x, y, z, out);
    return;
  }

  switch (op) {
    case SdfOp.UNION: {
      const tmp = createMaterialSample();
      evalNodeMat(sdf, sdf.childA[idx], x, y, z, out);
      evalNodeMat(sdf, sdf.childB[idx], x, y, z, tmp);
      if (tmp.d < out.d) Object.assign(out, tmp);
      return;
    }

    case SdfOp.SMOOTH_UNION: {
      const tmp = createMaterialSample();
      evalNodeMat(sdf, sdf.childA[idx], x, y, z, out);
      evalNodeMat(sdf, sdf.childB[idx], x, y, z, tmp);
      const k = p[pOff];
      if (k <= 1e-6) {
        if (tmp.d < out.d) Object.assign(out, tmp);
        return;
      }
      const h = Math.max(k - Math.abs(out.d - tmp.d), 0) / k;
      const d = Math.min(out.d, tmp.d) - h * h * k * 0.25;
      const t = clamp(0.5 + (0.5 * (out.d - tmp.d)) / k, 0, 1);
      blendSamples(out, tmp, t, d, out);
      return;
    }

    case SdfOp.SUBTRACT: {
      const tmp = createMaterialSample();
      evalNodeMat(sdf, sdf.childA[idx], x, y, z, out);
      evalNodeMat(sdf, sdf.childB[idx], x, y, z, tmp);
      const negB = -tmp.d;
      if (negB > out.d) {
        // Keep base material unless cutter had an explicit painted interior material
        if (sdf.matIdx[sdf.childB[idx]] > 0) {
          Object.assign(out, tmp);
        }
        out.d = negB;
      }
      return;
    }

    case SdfOp.SMOOTH_SUBTRACT: {
      const tmp = createMaterialSample();
      evalNodeMat(sdf, sdf.childA[idx], x, y, z, out);
      evalNodeMat(sdf, sdf.childB[idx], x, y, z, tmp);
      const k = p[pOff];
      const h = k > 1e-6 ? clamp(0.5 - (0.5 * (out.d + tmp.d)) / k, 0, 1) : (out.d > -tmp.d ? 0 : 1);
      const d = mix(out.d, -tmp.d, h) + k * h * (1 - h);
      out.d = d;
      return;
    }

    case SdfOp.INTERSECT: {
      const tmp = createMaterialSample();
      evalNodeMat(sdf, sdf.childA[idx], x, y, z, out);
      evalNodeMat(sdf, sdf.childB[idx], x, y, z, tmp);
      if (tmp.d > out.d) Object.assign(out, tmp);
      return;
    }

    case SdfOp.SMOOTH_INTERSECT: {
      const tmp = createMaterialSample();
      evalNodeMat(sdf, sdf.childA[idx], x, y, z, out);
      evalNodeMat(sdf, sdf.childB[idx], x, y, z, tmp);
      const k = p[pOff];
      const h = k > 1e-6 ? clamp(0.5 - (0.5 * (tmp.d - out.d)) / k, 0, 1) : (tmp.d > out.d ? 0 : 1);
      const d = mix(tmp.d, out.d, h) + k * h * (1 - h);
      blendSamples(tmp, out, h, d, out);
      return;
    }

    case SdfOp.SHELL:
      evalNodeMat(sdf, sdf.childA[idx], x, y, z, out);
      out.d = Math.abs(out.d) - p[pOff];
      return;

    case SdfOp.THICKEN:
      evalNodeMat(sdf, sdf.childA[idx], x, y, z, out);
      out.d = out.d - p[pOff];
      return;

    case SdfOp.DISPLACE:
      evalNodeMat(sdf, sdf.childA[idx], x, y, z, out);
      out.d = evalNodeDist(sdf, idx, x, y, z);
      return;

    case SdfOp.TRANSLATE:
      evalNodeMat(sdf, sdf.childA[idx], x - p[pOff], y - p[pOff + 1], z - p[pOff + 2], out);
      return;

    case SdfOp.ROTATE: {
      const qx = p[pOff] * x + p[pOff + 3] * y + p[pOff + 6] * z;
      const qy = p[pOff + 1] * x + p[pOff + 4] * y + p[pOff + 7] * z;
      const qz = p[pOff + 2] * x + p[pOff + 5] * y + p[pOff + 8] * z;
      evalNodeMat(sdf, sdf.childA[idx], qx, qy, qz, out);
      return;
    }

    case SdfOp.SCALE: {
      const sx = p[pOff], sy = p[pOff + 1], sz = p[pOff + 2], minS = p[pOff + 3];
      evalNodeMat(sdf, sdf.childA[idx], x / sx, y / sy, z / sz, out);
      out.d *= minS;
      return;
    }

    case SdfOp.MIRROR: {
      const mask = p[pOff] | 0;
      evalNodeMat(
        sdf,
        sdf.childA[idx],
        (mask & 1) ? Math.abs(x) : x,
        (mask & 2) ? Math.abs(y) : y,
        (mask & 4) ? Math.abs(z) : z,
        out,
      );
      return;
    }

    case SdfOp.RADIAL: {
      const count = p[pOff], axis = p[pOff + 1] | 0, offset = p[pOff + 2];
      const sector = (Math.PI * 2) / count;
      const coords = [x, y, z];
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      const angle = Math.atan2(coords[v], coords[u]) - offset;
      const rad = Math.hypot(coords[u], coords[v]);
      const folded = (((angle % sector) + sector + sector * 0.5) % sector) - sector * 0.5;
      coords[u] = Math.cos(folded) * rad;
      coords[v] = Math.sin(folded) * rad;
      evalNodeMat(sdf, sdf.childA[idx], coords[0], coords[1], coords[2], out);
      return;
    }

    case SdfOp.ARRAY: {
      const cx = p[pOff], cy = p[pOff + 1], cz = p[pOff + 2];
      const sx = p[pOff + 3], sy = p[pOff + 4], sz = p[pOff + 5];
      const qx = cx > 1 && Math.abs(sx) > 1e-6 ? x - sx * (clamp(Math.round(x / sx + (cx - 1) * 0.5), 0, cx - 1) - (cx - 1) * 0.5) : x;
      const qy = cy > 1 && Math.abs(sy) > 1e-6 ? y - sy * (clamp(Math.round(y / sy + (cy - 1) * 0.5), 0, cy - 1) - (cy - 1) * 0.5) : y;
      const qz = cz > 1 && Math.abs(sz) > 1e-6 ? z - sz * (clamp(Math.round(z / sz + (cz - 1) * 0.5), 0, cz - 1) - (cz - 1) * 0.5) : z;
      evalNodeMat(sdf, sdf.childA[idx], qx, qy, qz, out);
      return;
    }

    case SdfOp.TWIST: {
      const axis = p[pOff] | 0, k = p[pOff + 1];
      const coords = [x, y, z];
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      const ang = coords[axis] * k;
      const c = Math.cos(ang), s = Math.sin(ang);
      const nu = coords[u] * c - coords[v] * s;
      const nv = coords[u] * s + coords[v] * c;
      coords[u] = nu; coords[v] = nv;
      evalNodeMat(sdf, sdf.childA[idx], coords[0], coords[1], coords[2], out);
      out.d *= 0.85;
      return;
    }

    case SdfOp.BEND: {
      const axis = p[pOff] | 0, k = p[pOff + 1];
      const coords = [x, y, z];
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      const ang = coords[v] * k;
      const c = Math.cos(ang), s = Math.sin(ang);
      const nu = coords[u] * c - coords[v] * s;
      const nv = coords[u] * s + coords[v] * c;
      coords[u] = nu; coords[v] = nv;
      evalNodeMat(sdf, sdf.childA[idx], coords[0], coords[1], coords[2], out);
      out.d *= 0.85;
      return;
    }

    case SdfOp.TAPER: {
      const axis = p[pOff] | 0;
      const from = p[pOff + 1], to = p[pOff + 2], lo = p[pOff + 3], hi = p[pOff + 4];
      const coords = [x, y, z];
      const t = hi > lo + 1e-6 ? clamp((coords[axis] - lo) / (hi - lo), 0, 1) : 0.5;
      const s = Math.max(0.05, mix(from, to, t));
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      coords[u] /= s; coords[v] /= s;
      evalNodeMat(sdf, sdf.childA[idx], coords[0], coords[1], coords[2], out);
      out.d *= Math.min(1, s);
      return;
    }
  }
}

export function evalMaterialSample(sdf: CompiledSdf, x: number, y: number, z: number, out: MaterialSample): void {
  evalNodeMat(sdf, sdf.root, x, y, z, out);
}
