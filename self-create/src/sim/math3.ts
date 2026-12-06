/** Small pure vector and rigid-frame arithmetic, with three.js's XYZ Euler order. */
import type { V3 } from '../ir/direction.ts';

export type Mat = readonly [number, number, number, number, number, number, number, number, number]; // row major

export interface Frame {
  readonly m: Mat;
  readonly p: V3;
}

export const IDENTITY: Frame = { m: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 0] };

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const lerp = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

export function normalize(a: V3, fallback: V3 = [0, 0, 1]): V3 {
  const l = length(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : fallback;
}

export function eulerMat(rx: number, ry: number, rz: number): Mat {
  const a = Math.cos(rx), b = Math.sin(rx);
  const c = Math.cos(ry), d = Math.sin(ry);
  const e = Math.cos(rz), f = Math.sin(rz);
  return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
}

export function matEuler(m: Mat): V3 {
  const ry = Math.asin(Math.max(-1, Math.min(1, m[2])));
  if (Math.abs(m[2]) < 0.9999999) return [Math.atan2(-m[5], m[8]), ry, Math.atan2(-m[1], m[0])];
  return [Math.atan2(m[7], m[4]), ry, 0];
}

export function turn(m: Mat, v: V3): V3 {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}

export function mulMat(a: Mat, b: Mat): Mat {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}

export const apply = (f: Frame, v: V3): V3 => add(turn(f.m, v), f.p);
export const compose = (a: Frame, b: Frame): Frame => ({ m: mulMat(a.m, b.m), p: apply(a, b.p) });

/** Undoes a frame, scaled and squashed ones included. */
export function invert(f: Frame): Frame {
  const m = f.m;
  const c0 = m[4] * m[8] - m[5] * m[7];
  const c1 = m[5] * m[6] - m[3] * m[8];
  const c2 = m[3] * m[7] - m[4] * m[6];
  const det = m[0] * c0 + m[1] * c1 + m[2] * c2;
  const k = 1 / (det || 1e-12);
  const inv: Mat = [
    c0 * k, (m[2] * m[7] - m[1] * m[8]) * k, (m[1] * m[5] - m[2] * m[4]) * k,
    c1 * k, (m[0] * m[8] - m[2] * m[6]) * k, (m[2] * m[3] - m[0] * m[5]) * k,
    c2 * k, (m[1] * m[6] - m[0] * m[7]) * k, (m[0] * m[4] - m[1] * m[3]) * k,
  ];
  const p = turn(inv, f.p);
  return { m: inv, p: [-p[0], -p[1], -p[2]] };
}

/** Rotations in radians, mixed the short way round. */
export function slerpEuler(a: V3, b: V3, u: number): V3 {
  if (u <= 0) return a;
  if (u >= 1) return b;
  const qa = quat(a);
  let qb = quat(b);
  let cos = qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3];
  if (cos < 0) {
    qb = [-qb[0], -qb[1], -qb[2], -qb[3]];
    cos = -cos;
  }
  let ka = 1 - u;
  let kb = u;
  if (cos < 0.9995) {
    const angle = Math.acos(cos);
    ka = Math.sin((1 - u) * angle) / Math.sin(angle);
    kb = Math.sin(u * angle) / Math.sin(angle);
  }
  const q = [0, 1, 2, 3].map((i) => qa[i] * ka + qb[i] * kb);
  const l = Math.hypot(...q);
  const [x, y, z, w] = q.map((v) => v / l);
  return matEuler([
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ]);
}

function quat(r: V3): [number, number, number, number] {
  const c1 = Math.cos(r[0] / 2), c2 = Math.cos(r[1] / 2), c3 = Math.cos(r[2] / 2);
  const s1 = Math.sin(r[0] / 2), s2 = Math.sin(r[1] / 2), s3 = Math.sin(r[2] / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}
