/** Sampling of keyframed tracks: what every part of a cutscene is evaluated with. */
import type { EasingName, Keyframe, Track, Vec2Tuple, Vec3Tuple } from '../ir/scene-dsl.ts';

export function clamp01(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

export function applyEasing(u: number, ease: EasingName): number {
  const x = clamp01(u);
  switch (ease) {
    case 'linear':
    case 'spline': // shapes a path through its keys; a single value just runs straight
      return x;
    case 'step':
      return x >= 1 ? 1 : 0;
    case 'ease-in-quad':
      return x * x;
    case 'ease-out-quad':
      return 1 - (1 - x) * (1 - x);
    case 'ease-in-out-quad':
      return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    case 'ease-in-cubic':
      return x * x * x;
    case 'ease-out-cubic':
      return 1 - Math.pow(1 - x, 3);
    case 'ease-in-out-cubic':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'ease-in-out-sine':
      return -(Math.cos(Math.PI * x) - 1) * 0.5;
    case 'ease-out-back': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) {
        const t = x - 1.5 / d1;
        return n1 * t * t + 0.75;
      }
      if (x < 2.5 / d1) {
        const t = x - 2.25 / d1;
        return n1 * t * t + 0.9375;
      }
      const t = x - 2.625 / d1;
      return n1 * t * t + 0.984375;
    }
  }
}

export function sampleNumTrack(track: Track<number>, localT: number): number {
  if (track.kind === 'const') return track.value;
  const keys = track.keys;
  if (keys.length === 0) return 0;
  if (localT <= keys[0].t) return keys[0].value;
  const last = keys[keys.length - 1];
  if (localT >= last.t) return last.value;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (localT >= a.t && localT <= b.t) {
      const span = b.t - a.t;
      if (span <= 1e-6) return b.value;
      const u = applyEasing((localT - a.t) / span, b.ease);
      return a.value + (b.value - a.value) * u;
    }
  }
  return last.value;
}

export function sampleVec2Track(track: Track<Vec2Tuple>, localT: number): Vec2Tuple {
  if (track.kind === 'const') return track.value;
  const keys = track.keys;
  if (keys.length === 0) return [0, 0];
  if (localT <= keys[0].t) return keys[0].value;
  const last = keys[keys.length - 1];
  if (localT >= last.t) return last.value;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (localT >= a.t && localT <= b.t) {
      const span = b.t - a.t;
      if (span <= 1e-6) return b.value;
      const u = applyEasing((localT - a.t) / span, b.ease);
      return [
        a.value[0] + (b.value[0] - a.value[0]) * u,
        a.value[1] + (b.value[1] - a.value[1]) * u,
      ];
    }
  }
  return last.value;
}

function samePoint(a: Vec3Tuple, b: Vec3Tuple): boolean {
  return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(a[2] - b[2]) < 1e-6;
}

/**
 * A cubic through the keys either side, so a path rounds its corners. A key
 * that is held (the same point as a neighbour) has no tangent: whoever is on
 * the path sets off from rest and pulls up there, without overshooting.
 */
function splinePoint(keys: readonly Keyframe<Vec3Tuple>[], i: number, u: number): Vec3Tuple {
  const a = keys[i];
  const b = keys[i + 1];
  if (samePoint(a.value, b.value)) return a.value;
  const dt = b.t - a.t;
  const tangent = (k: number, axis: number): number => {
    const before = keys[k - 1];
    const here = keys[k];
    const after = keys[k + 1];
    if (!before || !after) return 0;
    if (samePoint(before.value, here.value) || samePoint(after.value, here.value)) return 0;
    return (after.value[axis] - before.value[axis]) / Math.max(1e-6, after.t - before.t);
  };
  const u2 = u * u;
  const u3 = u2 * u;
  const out = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) {
    out[axis] =
      (2 * u3 - 3 * u2 + 1) * a.value[axis] +
      (u3 - 2 * u2 + u) * dt * tangent(i, axis) +
      (-2 * u3 + 3 * u2) * b.value[axis] +
      (u3 - u2) * dt * tangent(i + 1, axis);
  }
  return [out[0], out[1], out[2]];
}

export function sampleVec3Track(track: Track<Vec3Tuple>, localT: number): Vec3Tuple {
  if (track.kind === 'const') return track.value;
  const keys = track.keys;
  if (keys.length === 0) return [0, 0, 0];
  if (localT <= keys[0].t) return keys[0].value;
  const last = keys[keys.length - 1];
  if (localT >= last.t) return last.value;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (localT >= a.t && localT <= b.t) {
      const span = b.t - a.t;
      if (span <= 1e-6) return b.value;
      if (b.ease === 'spline') return splinePoint(keys, i, (localT - a.t) / span);
      const u = applyEasing((localT - a.t) / span, b.ease);
      return [
        a.value[0] + (b.value[0] - a.value[0]) * u,
        a.value[1] + (b.value[1] - a.value[1]) * u,
        a.value[2] + (b.value[2] - a.value[2]) * u,
      ];
    }
  }
  return last.value;
}

export function sampleStrTrack(track: Track<string>, localT: number): string {
  if (track.kind === 'const') return track.value;
  const keys = track.keys;
  if (keys.length === 0) return '';
  let cur = keys[0].value;
  for (let i = 0; i < keys.length; i++) {
    if (localT >= keys[i].t) cur = keys[i].value;
    else break;
  }
  return cur;
}
