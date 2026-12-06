/**
 * Direction by intent: a pose that says where the hands go instead of how the
 * joints turn, and a camera that says what it frames instead of where it
 * stands. This reads both out of a scene's data; `sim/` works them into
 * angles and positions, since that needs the rig and the set.
 */
import { NIL, SclError, fullName, makeKey, mapGet, mapHas, prStr } from '../lang/index.ts';
import type { MapVal, Span, Val } from '../lang/index.ts';

export type V3 = readonly [number, number, number];

/** A place something is aimed at, worked out afresh each frame. */
export type PointSpec =
  | { readonly kind: 'bone'; readonly who: string | null; readonly name: string; readonly off: V3 } // a joint or socket; who null is oneself
  | { readonly kind: 'here'; readonly off: V3 } // on one's own patch of ground, +Z the way one is headed
  | { readonly kind: 'world'; readonly at: V3 }
  | { readonly kind: 'ground'; readonly under: PointSpec; readonly y: number }; // straight down (or up) to a height

export interface ReachSpec {
  readonly to: PointSpec;
  readonly elbow: PointSpec | null; // where the middle joint would rest, if the arm or leg has a choice
}

export interface PoseSpec {
  readonly named: string | null; // one of the being's own :poses
  readonly angles: ReadonlyMap<string, V3>; // joint -> degrees
  readonly reaches: ReadonlyMap<string, ReachSpec>; // socket -> where it goes
  readonly look: PointSpec | null;
  readonly pin: { readonly socket: string; readonly to: PointSpec } | null; // the whole body moves so this lands there
  readonly free: ReadonlyMap<string, readonly [number, number]>; // joints the solver may lean, degrees about X
}

export interface PostureKey {
  readonly t: number;
  readonly ease: string;
  readonly pose: PoseSpec;
}

export const SHOT_SIZES = ['extreme-close', 'close', 'medium-close', 'medium', 'full', 'wide', 'extreme-wide'] as const;
export type ShotSize = (typeof SHOT_SIZES)[number];

export type SubjectSpec =
  | { readonly kind: 'id'; readonly id: string } // an actor or a prop
  | { readonly kind: 'point'; readonly point: PointSpec }
  | { readonly kind: 'box'; readonly at: V3; readonly size: V3 };

export interface FramingSpec {
  readonly size: ShotSize;
  readonly of: readonly SubjectSpec[];
  readonly angle: number; // degrees round the subject from its front, + to its left
  readonly heading: number | null; // or degrees round the world from +Z, for a subject that turns
  readonly elevation: number; // degrees above level
  readonly place: readonly [number, number]; // where in the frame the subject sits, 0..1
  readonly lens: number; // vertical field of view, degrees
  readonly when: number | null; // shot-local second to look at the subject; null: this key's own, or mid-shot
}

export interface FramingKey {
  readonly t: number;
  readonly ease: string;
  readonly framing: FramingSpec;
}

const ANGLES: Record<string, number> = { front: 0, 'three-quarter': 35, 'three-quarter-right': -35, profile: 90, 'profile-right': -90, behind: 180 };
const ELEVATIONS: Record<string, number> = { low: -12, eye: 3, high: 24, overhead: 62 };
const PLACES: Record<string, readonly [number, number]> = {
  center: [0.5, 0.5],
  left: [0.34, 0.5],
  right: [0.66, 0.5],
  low: [0.5, 0.64],
  'high-left': [0.34, 0.4],
  'high-right': [0.66, 0.4],
};
const DEFAULT_LENS = 32;

function fail(who: string, message: string, span?: Span, expected?: readonly string[]): never {
  throw new SclError({ code: 'err/type', phase: 'validate', message: `${who}: ${message}`, span, expected: expected ? [...expected] : undefined });
}

const name = (v: Val): string | null => (v.tag === 'key' ? fullName(v) : v.tag === 'str' ? v.value : null);
const get = (m: MapVal, k: string): Val => mapGet(m, makeKey(k), NIL);

export function typeTag(v: Val): string | null {
  if (v.tag !== 'map') return null;
  const t = get(v, 'type');
  return t.tag === 'key' ? fullName(t) : null;
}

function num(v: Val, who: string, span?: Span): number {
  if (v.tag === 'int' || v.tag === 'float') return v.value;
  return fail(who, `expected a number, got ${prStr(v)}`, span);
}

function isTriple(v: Val): boolean {
  return (v.tag === 'vec' || v.tag === 'list') && v.items.length === 3 && v.items.every((i) => i.tag === 'int' || i.tag === 'float');
}

function triple(v: Val, who: string, span?: Span): V3 {
  if (v.tag !== 'vec' && v.tag !== 'list') return fail(who, `expected [x y z], got ${prStr(v)}`, span);
  if (v.items.length !== 3) return fail(who, `expected [x y z], got ${prStr(v)}`, span);
  return [num(v.items[0], who, span), num(v.items[1], who, span), num(v.items[2], who, span)];
}

export function readPoint(v: Val, who: string, span?: Span): PointSpec {
  if (isTriple(v)) return { kind: 'world', at: triple(v, who, span) };
  if (typeTag(v) !== 'scene/point') return fail(who, `expected a point: (my :part), (of :who :part), (here [x y z]), (ground point) or [x y z]; got ${prStr(v)}`, span);
  const m = v as MapVal;
  const on = name(get(m, 'on'));
  const off = mapHas(m, makeKey('off')) && get(m, 'off').tag !== 'nil' ? triple(get(m, 'off'), `${who} offset`, span) : ([0, 0, 0] as V3);
  if (on === 'here') return { kind: 'here', off };
  if (on === 'ground') return { kind: 'ground', under: readPoint(get(m, 'under'), who, span), y: num(get(m, 'y'), who, span) };
  const part = name(get(m, 'part'));
  if (part === null) return fail(who, 'a point on a body needs the name of a part', span);
  const other = on === 'actor' ? name(get(m, 'who')) : null;
  return { kind: 'bone', who: other, name: part, off };
}

function readReach(v: Val, who: string, span?: Span): ReachSpec {
  if (typeTag(v) === 'scene/point') return { to: readPoint(v, who, span), elbow: null };
  const m = v as MapVal;
  const opts = get(m, 'opts');
  let elbow: PointSpec | null = null;
  if (opts.tag === 'map') {
    for (const [k, value] of opts.entries) {
      if (name(k) !== 'elbow' && name(k) !== 'knee') return fail(who, `unknown option ${prStr(k)}`, span, [':elbow', ':knee']);
      elbow = readPoint(value, `${who} ${prStr(k)}`, span);
    }
  }
  return { to: readPoint(get(m, 'to'), who, span), elbow };
}

export function readPose(v: Val, who: string, span?: Span): PoseSpec {
  const angles = new Map<string, V3>();
  const reaches = new Map<string, ReachSpec>();
  const free = new Map<string, readonly [number, number]>();
  let look: PointSpec | null = null;
  let pin: PoseSpec['pin'] = null;
  const named = name(v);
  if (named === null) {
    if (v.tag !== 'map') return fail(who, `expected a pose map or one of the being's poses, got ${prStr(v)}`, span);
    for (const [k, value] of v.entries) {
      const key = name(k);
      if (key === null) return fail(who, `pose keys are keywords, got ${prStr(k)}`, span);
      const kWho = `${who} :${key}`;
      if (key === 'look') {
        if (value.tag !== 'nil') look = readPoint(value, kWho, span);
      } else if (key === 'pin') {
        if (value.tag === 'nil') continue;
        if (value.tag !== 'map' || value.entries.length !== 1) return fail(kWho, 'expected {:socket point}', span);
        const [sk, at] = value.entries[0];
        pin = { socket: name(sk) ?? fail(kWho, 'expected {:socket point}', span), to: readPoint(at, kWho, span) };
      } else if (key === 'free') {
        if (value.tag === 'nil') continue;
        if (value.tag !== 'map') return fail(kWho, 'expected {:joint [lowest highest]}', span);
        for (const [jk, range] of value.entries) {
          if (range.tag !== 'vec' || range.items.length !== 2) return fail(kWho, 'expected [lowest highest] degrees', span);
          free.set(name(jk)!, [num(range.items[0], kWho, span), num(range.items[1], kWho, span)]);
        }
      } else if (typeTag(value) === 'scene/reach' || typeTag(value) === 'scene/point') {
        reaches.set(key, readReach(value, kWho, span));
      } else if (value.tag !== 'nil') {
        angles.set(key, triple(value, kWho, span));
      }
    }
  }
  return { named, angles, reaches, look, pin, free };
}

export function readFraming(v: Val, before: FramingSpec | null, who: string, span?: Span): FramingSpec {
  if (v.tag !== 'map') return fail(who, `expected a framing map, got ${prStr(v)}`, span);
  const known = ['size', 'of', 'angle', 'heading', 'elevation', 'place', 'lens', 'when'];
  for (const [k] of v.entries) {
    if (!known.includes(name(k) ?? '')) return fail(who, `unknown key ${prStr(k)}`, span, known.map((n) => `:${n}`));
  }
  const has = (k: string) => mapHas(v, makeKey(k));
  const word = <T>(k: string, table: Record<string, T>, other: (value: Val) => T, fallback: T): T => {
    if (!has(k)) return fallback;
    const value = get(v, k);
    const n = name(value);
    if (n === null) return other(value);
    if (!(n in table)) return fail(`${who} :${k}`, `unknown word :${n}`, span, Object.keys(table).map((t) => `:${t}`));
    return table[n];
  };

  let size = before?.size ?? 'medium';
  if (has('size')) {
    const n = name(get(v, 'size')) as ShotSize;
    if (!SHOT_SIZES.includes(n)) return fail(`${who} :size`, `unknown shot size ${prStr(get(v, 'size'))}`, span, SHOT_SIZES.map((s) => `:${s}`));
    size = n;
  }

  let of = before?.of ?? [];
  if (has('of')) {
    const one = (s: Val): SubjectSpec => {
      const n = name(s);
      if (n !== null) return { kind: 'id', id: n };
      if (s.tag === 'map' && typeTag(s) === null) {
        return { kind: 'box', at: triple(get(s, 'at'), `${who} :of :at`, span), size: triple(get(s, 'size'), `${who} :of :size`, span) };
      }
      return { kind: 'point', point: readPoint(s, `${who} :of`, span) };
    };
    const value = get(v, 'of');
    of = (value.tag === 'vec' || value.tag === 'list') && !isTriple(value) ? value.items.map(one) : [one(value)];
  }
  if (of.length === 0) return fail(who, 'needs :of, what it is a shot of', span);

  return {
    size,
    of,
    angle: word('angle', ANGLES, (x) => num(x, `${who} :angle`, span), before?.angle ?? 0),
    heading: has('heading') ? num(get(v, 'heading'), `${who} :heading`, span) : has('angle') ? null : (before?.heading ?? null),
    elevation: word('elevation', ELEVATIONS, (x) => num(x, `${who} :elevation`, span), before?.elevation ?? ELEVATIONS.eye),
    place: word<readonly [number, number]>(
      'place',
      PLACES,
      (x) => (x.tag === 'vec' && x.items.length === 2 ? [num(x.items[0], who, span), num(x.items[1], who, span)] : fail(`${who} :place`, 'expected a word or [x y]', span)),
      before?.place ?? PLACES.center,
    ),
    lens: has('lens') ? num(get(v, 'lens'), `${who} :lens`, span) : (before?.lens ?? DEFAULT_LENS),
    when: has('when') ? num(get(v, 'when'), `${who} :when`, span) : (before?.when ?? null),
  };
}
