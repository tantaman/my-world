/**
 * Places a camera from what it should frame. A subject is gathered as a cloud
 * of points; a shot size says how much of it matters and how much of the frame
 * it fills; the camera backs off along the asked-for angle until it fits.
 */
import type { FramingSpec, ShotSize, V3 } from '../ir/direction.ts';
import { add, cross, dot, normalize, scale, sub } from './math3.ts';

export const FRAME_ASPECT = 16 / 9;

const DEG = Math.PI / 180;
const NEAREST = 0.35; // units: no closer to the subject's middle than this

/** How much of the frame the subject fills, the tighter of height and width. */
const FILL: Record<ShotSize, number> = {
  'extreme-close': 0.9,
  close: 0.84,
  'medium-close': 0.86,
  medium: 0.84,
  full: 0.8,
  wide: 0.46,
  'extreme-wide': 0.22,
};

/** The share of a body's height, from the top, that a shot size takes in. */
const FROM_TOP: Partial<Record<ShotSize, number>> = { 'medium-close': 0.47, medium: 0.66 };

export interface SubjectShape {
  readonly points: readonly V3[]; // the whole of it
  readonly head: readonly V3[] | null; // its head, if it has one
  readonly facing: number; // radians: which way its front is
}

interface Bounds {
  lo: [number, number, number];
  hi: [number, number, number];
}

export function boundsOf(points: readonly V3[]): Bounds {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of points) {
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], p[i]);
      hi[i] = Math.max(hi[i], p[i]);
    }
  }
  return { lo, hi };
}

export function cornersOf(lo: V3, hi: V3): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < 8; i++) out.push([i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]);
  return out;
}

/** The part of a subject a shot of this size is about. */
export function framedPoints(subject: SubjectShape, size: ShotSize): V3[] {
  if ((size === 'close' || size === 'extreme-close') && subject.head) {
    const { lo, hi } = boundsOf(subject.head);
    const h = hi[1] - lo[1];
    const wide = size === 'close' ? h * 0.25 : 0;
    return cornersOf(
      [lo[0] - wide, lo[1] - (size === 'close' ? h * 0.7 : -h * 0.08), lo[2]],
      [hi[0] + wide, hi[1] + (size === 'close' ? h * 0.08 : -h * 0.08), hi[2]],
    );
  }
  const share = FROM_TOP[size];
  if (share === undefined || !subject.head) return [...subject.points]; // only a body has a waist to cut at
  const { lo, hi } = boundsOf(subject.points);
  const cut = hi[1] - (hi[1] - lo[1]) * share;
  const kept = subject.points.filter((p) => p[1] >= cut);
  const above = boundsOf(kept);
  return cornersOf([above.lo[0], cut, above.lo[2]], above.hi);
}

export interface FramedCamera {
  readonly pos: V3;
  readonly look: V3;
  readonly fov: number;
}

export function frameCamera(framing: FramingSpec, subjects: readonly SubjectShape[]): FramedCamera {
  const points = subjects.flatMap((s) => framedPoints(s, framing.size));
  const { lo, hi } = boundsOf(points);
  const middle: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];

  const heading = framing.heading !== null ? framing.heading * DEG : subjects[0].facing + framing.angle * DEG;
  const el = framing.elevation * DEG;
  const back: V3 = [Math.sin(heading) * Math.cos(el), Math.sin(el), Math.cos(heading) * Math.cos(el)];
  const right = normalize(cross([0, 1, 0], back), [1, 0, 0]);
  const up = cross(back, right);

  const tanV = Math.tan((framing.lens * DEG) / 2);
  const tanH = tanV * FRAME_ASPECT;
  const fill = FILL[framing.size];
  // Centre what's seen, not the box's middle: seen from an angle they differ.
  const seen = boundsOf(points.map((p): V3 => [dot(sub(p, middle), right), dot(sub(p, middle), up), dot(sub(p, middle), back)]));
  const cx = (seen.lo[0] + seen.hi[0]) / 2;
  const cy = (seen.lo[1] + seen.hi[1]) / 2;
  let dist = NEAREST;
  for (const p of points) {
    const d = sub(p, middle);
    const z = dot(d, back);
    dist = Math.max(dist, Math.abs(dot(d, right) - cx) / (tanH * fill) + z, Math.abs(dot(d, up) - cy) / (tanV * fill) + z);
  }

  const [u, v] = framing.place;
  const aim = add(middle, add(scale(right, cx - (u - 0.5) * 2 * tanH * dist), scale(up, cy + (v - 0.5) * 2 * tanV * dist)));
  return { pos: add(aim, scale(back, dist)), look: aim, fov: framing.lens };
}
