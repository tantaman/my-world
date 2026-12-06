import {
  EMPTY_MAP,
  NIL,
  SclError,
  asNum,
  asVec3,
  fullName,
  makeFloat,
  makeKey,
  makeMap,
  mapAssoc,
  makeBool,
  makeInt,
  makeStr,
  makeVec,
  mapGet,
  mapHas,
  prStr,
  valTypeName,
} from '../lang/index.ts';
import type { EvalContext, MapVal, SclRuntime, Span, Val } from '../lang/index.ts';
import { compileFormParts } from './sdf-compiler.ts';
import { stageScene } from './scene-staging.ts';
import { readFraming, readPose } from './direction.ts';
import type { FramingKey, FramingSpec, PoseSpec, PostureKey } from './direction.ts';
import { readPropNodes } from './prop-nodes.ts';
import type { PropNode, PropParamValue } from './prop-nodes.ts';
import type { CompiledSdf, SdfLimits } from './sdf-compiler.ts';
import { LOOK_NAMES, isLookName } from './looks.ts';
import type { LookName } from './looks.ts';

export type Vec2Tuple = readonly [number, number];
export type Vec3Tuple = readonly [number, number, number];

export type EasingName =
  | 'linear'
  | 'step'
  | 'ease-in-quad'
  | 'ease-out-quad'
  | 'ease-in-out-quad'
  | 'ease-in-cubic'
  | 'ease-out-cubic'
  | 'ease-in-out-cubic'
  | 'ease-in-out-sine'
  | 'ease-out-back'
  | 'bounce'
  | 'spline';

const VALID_EASINGS: ReadonlySet<string> = new Set<EasingName>([
  'linear',
  'step',
  'ease-in-quad',
  'ease-out-quad',
  'ease-in-out-quad',
  'ease-in-cubic',
  'ease-out-cubic',
  'ease-in-out-cubic',
  'ease-in-out-sine',
  'ease-out-back',
  'bounce',
  'spline',
]);

export interface Keyframe<T> {
  readonly t: number; // shot-local seconds
  readonly value: T;
  readonly ease: EasingName;
}

export type Track<T> =
  | { readonly kind: 'const'; readonly value: T }
  | { readonly kind: 'keys'; readonly keys: readonly Keyframe<T>[] };

export type DynamicParamValue =
  | { readonly ptype: 'num'; readonly track: Track<number> }
  | { readonly ptype: 'vec3'; readonly track: Track<Vec3Tuple> }
  | { readonly ptype: 'str'; readonly track: Track<string> }
  | { readonly ptype: 'bool'; readonly value: boolean };

export interface CompiledCastMember {
  readonly id: string;
  readonly beingId: string;
  readonly scale: number;
  readonly resolution: number;
}

/** A drawn prop's `:draw`, ready to ask what it's made of with these params. Pure. */
export type PropDraw = (params: Readonly<Record<string, PropParamValue>>) => readonly PropNode[];

/** Turns a `:draw` function written in SCL into one the stage can call. */
export type PropDrawMaker = (fn: Val, id: string, who: string, span?: Span) => PropDraw;

export interface CompiledPropDef {
  readonly id: string;
  readonly kind: string;
  readonly draw: PropDraw | null;
  readonly sdfParts: readonly CompiledSdf[];
  readonly resolution: number;
  readonly params: ReadonlyMap<string, DynamicParamValue>;
}

export interface CompiledCaption {
  readonly text: string;
  readonly inTime: number;
  readonly outTime: number;
  readonly dot: boolean;
}

export interface CompiledCameraTrack {
  readonly pos: Track<Vec3Tuple>;
  readonly look: Track<Vec3Tuple>;
  /** What the camera frames, when it says that instead of :pos and :look. */
  readonly framing: readonly FramingKey[] | null;
  readonly fov: Track<number>;
  readonly roll: Track<number>; // degrees
  readonly shakeAmp: Track<number>;
  readonly shakeFreq: number;
  readonly outlineDist: Track<number> | null;
  /** Actor the camera travels with: `pos` and `look` are then offsets from where it is. */
  readonly follow: string | null;
  readonly followLag: number; // seconds the camera trails its actor
  readonly handheld: Track<number>; // world units of slow operator wobble
}

export interface CompiledAtmosphereTrack {
  readonly skyTop: Track<Vec3Tuple>;
  readonly skyBottom: Track<Vec3Tuple>;
  readonly sunGlow: Track<number>;
  readonly sunColor: Track<Vec3Tuple>;
  readonly sunPos: Track<Vec3Tuple>;
  readonly keyDir: Track<Vec3Tuple>;
  readonly lightTint: Track<Vec3Tuple>;
  readonly shadeTint: Track<Vec3Tuple>;
  readonly ambientLift: Track<number>;
  readonly fogColor: Track<Vec3Tuple>;
  readonly fogNear: Track<number>;
  readonly fogFar: Track<number>;
  readonly fogStrength: Track<number>;
  readonly shadowOpacity: Track<number>;
}

/**
 * How a shot is drawn (looks.ts). `amount` says how much of the named look is
 * laid over the storybook cel look, 0..1, as a track so a shot can melt from
 * one into the other; the paper and ink are the look's own where a film says
 * nothing.
 */
export interface CompiledLook {
  readonly name: LookName;
  readonly amount: Track<number>;
  readonly paper: Track<Vec3Tuple> | null;
  readonly ink: Track<Vec3Tuple> | null;
  readonly hatch: number; // a multiplier on how close the hatch lines run
  readonly frame: number; // 0..1: a margin of paper and a ruled border round the picture, in proportion to the look
}

export interface CompiledActorTrack {
  readonly id: string;
  readonly visible: boolean;
  readonly at: Track<Vec3Tuple>;
  readonly yaw: Track<number>; // degrees
  readonly rot: Track<Vec3Tuple>; // degrees XYZ
  readonly scale: Track<number>;
  readonly pose: string | null;
  /** Poses that say where things go, or that change over the shot. */
  readonly posture: readonly PostureKey[] | null;
  readonly gaitSpeed: Track<number>;
  readonly gaitPhase: number;
  readonly gaitAmp: Track<number>;
  readonly bobAmp: Track<number>;
  readonly bobFreq: number;
  readonly waddleAmp: Track<number>;
  readonly vibrate: Track<number>;
  readonly squash: Track<number>;
  readonly expression: Track<string> | null;
  readonly look: Track<Vec2Tuple>;
  readonly blink: Track<number>;
  readonly hideJoints: readonly string[];
  readonly joints: ReadonlyMap<string, Track<Vec3Tuple>>; // degrees XYZ
  readonly faceOffset: Vec3Tuple | null;
  readonly faceScale: Vec2Tuple | null;
  /** Legs, facing and lean come from how `at` moves; `yaw` is where it looks when still. */
  readonly run: boolean;
  readonly stride: number; // world units per full gait cycle
  readonly faceBias: number; // 0 faces the way it runs, 1 keeps to `yaw`
}

export interface CompiledPropTrack {
  readonly id: string;
  readonly visible: boolean;
  readonly at: Track<Vec3Tuple>;
  readonly rot: Track<Vec3Tuple>; // degrees XYZ
  readonly scale: Track<Vec3Tuple>;
  readonly opacity: Track<number>;
  readonly attachTo: string | null;
  readonly attachJoint: string | null;
  readonly attachOffset: Vec3Tuple;
  readonly attachRot: Vec3Tuple; // degrees
  readonly params: ReadonlyMap<string, DynamicParamValue>;
}

export type CompiledShotFx =
  | {
      readonly kind: 'flash';
      readonly at: number;
      readonly duration: number;
      readonly rampIn: boolean;
      readonly color: Vec3Tuple;
      readonly alpha: number;
      readonly power: number;
    }
  | {
      readonly kind: 'ping';
      readonly at: number;
      readonly duration: number;
      readonly targetProp: string | null;
      readonly targetPos: Vec3Tuple | null;
      readonly screenFallback: Vec2Tuple | null; // normalized 0..1
      readonly offset: Vec3Tuple;
      readonly r0: number;
      readonly r1: number;
      readonly width: number;
      readonly color: Vec3Tuple;
      readonly alpha: number;
      readonly double: boolean;
    }
  | {
      readonly kind: 'shock-lines';
      readonly alpha: Track<number>;
      readonly count: number;
      readonly color: Vec3Tuple;
    };

export interface CompiledEndCard {
  readonly logo: boolean; // the Rindle mark rising over the words
  readonly headline: string;
  readonly subtitle: string;
  readonly badge: string;
  readonly paperColor: Vec3Tuple;
  readonly panelColor: Vec3Tuple;
  readonly inkColor: Vec3Tuple;
  readonly inkDimColor: Vec3Tuple;
  readonly lineColor: Vec3Tuple;
  readonly accentColor: Vec3Tuple;
}

export interface CompiledShot {
  readonly id: string;
  readonly title: string;
  readonly from: number;
  readonly to: number;
  readonly xfade: number;
  readonly caption: CompiledCaption | null;
  readonly camera: CompiledCameraTrack;
  readonly atmosphere: CompiledAtmosphereTrack;
  readonly look: CompiledLook;
  readonly actors: readonly CompiledActorTrack[];
  readonly props: readonly CompiledPropTrack[];
  readonly fx: readonly CompiledShotFx[];
  readonly endCard: CompiledEndCard | null;
  readonly hud: boolean; // whether the scene's HUD shows over this shot
}

export interface CompiledAudioCue {
  readonly at: number; // global scene seconds
  readonly soundId: string;
  readonly pitch: number;
  readonly gain: number;
}

/** A caption timed on the scene's own clock, so it can run across several cuts. */
export interface CompiledSceneCaption {
  readonly from: number;
  readonly to: number;
  readonly text: string;
  readonly dot: boolean;
}

export type BubbleKind = 'say' | 'think' | 'shout';

/** Something a character says or thinks, as a comic-book balloon. Timed on the scene's own clock. */
export interface CompiledBubble {
  readonly from: number;
  readonly to: number;
  readonly who: string | null; // cast member or prop the tail points at; null for a voice from nowhere
  readonly kind: BubbleKind;
  readonly text: string; // "\n" forces a line break; otherwise it's wrapped to fit
  readonly voice: string; // how it's said aloud, for the soundtrack: spelt out, with [directions]
  readonly mood: string; // the state it's said in; the soundtrack's tools say what each does
  readonly at: Vec2Tuple; // centre of the balloon, as fractions of the frame
  readonly aim: Vec3Tuple; // from the speaker's feet (or a prop's origin) to where the tail points
  readonly size: number; // 1 = the usual lettering
  readonly accent: Vec3Tuple | null; // a colour of its own for the outline
}

export type LedgerOp =
  | { readonly op: 'note'; readonly at: number; readonly key: string; readonly label: string; readonly value: string }
  | { readonly op: 'stale'; readonly at: number; readonly key: string }
  | { readonly op: 'conflict'; readonly at: number; readonly keys: readonly string[] }
  | { readonly op: 'live'; readonly at: number }
  | {
      readonly op: 'set';
      readonly at: number;
      readonly key: string;
      readonly label: string;
      readonly value: string;
      readonly score: number;
    };

/** The day's running tally, drawn over the shots that ask for it. All tracks are in scene seconds. */
export interface CompiledHud {
  readonly title: string; // over the list of notes
  readonly countLabel: string; // what the clock card counts
  readonly liveTitle: string; // over the rows once they're live
  readonly liveLines: readonly string[]; // small print under it
  readonly clock: Track<number>; // minutes after midnight
  readonly polls: Track<number>;
  readonly stress: Track<number>; // 0 calm .. 1 overwhelmed
  readonly ledger: readonly LedgerOp[]; // sorted by `at`
}

export interface CompiledScene {
  readonly id: string;
  readonly name: string;
  readonly worldId: string | null;
  readonly duration: number;
  readonly fps: number;
  readonly aspect: Vec2Tuple;
  readonly audioTrack: string | null;
  readonly fadeIn: number;
  readonly fadeOut: number;
  readonly fadeColor: Vec3Tuple;
  readonly vignette: number;
  readonly cast: ReadonlyMap<string, CompiledCastMember>;
  readonly props: ReadonlyMap<string, CompiledPropDef>;
  readonly shots: readonly CompiledShot[];
  readonly cues: readonly CompiledAudioCue[];
  readonly captions: readonly CompiledSceneCaption[];
  readonly bubbles: readonly CompiledBubble[];
  readonly hud: CompiledHud | null;
  /** Every named moment, in scene seconds: shots, beats, journey arrivals and named balloons. */
  readonly beats: ReadonlyMap<string, number>;
}

export interface SceneDslHooks {
  readonly registerScene: (scene: CompiledScene) => void;
  readonly sdfLimits?: Partial<SdfLimits>;
}

// ── Parsing Helpers ──────────────────────────────────────────────────────

function asMapVal(v: Val, who: string, span?: Span): MapVal {
  if (v.tag !== 'map') {
    throw new SclError({
      code: 'err/type',
      phase: 'validate',
      message: `${who} expected a map {...}, got ${valTypeName(v)} (${prStr(v)})`,
      span,
    });
  }
  return v;
}

function asKeyOrStr(v: Val, who: string, span?: Span): string {
  if (v.tag === 'key') return fullName(v);
  if (v.tag === 'str') return v.value;
  throw new SclError({
    code: 'err/type',
    phase: 'validate',
    message: `${who} expected keyword or string, got ${valTypeName(v)} (${prStr(v)})`,
    span,
  });
}

function asVec2(v: Val, who: string, span?: Span): Vec2Tuple {
  if (v.tag !== 'vec' || v.items.length < 2) {
    throw new SclError({
      code: 'err/type',
      phase: 'validate',
      message: `${who} expected [x y] vector, got ${prStr(v)}`,
      span,
    });
  }
  return [asNum(v.items[0], `${who}[0]`, span), asNum(v.items[1], `${who}[1]`, span)];
}

function optBool(m: MapVal, key: string, fallback: boolean): boolean {
  const k = makeKey(key);
  if (!mapHas(m, k)) return fallback;
  const v = mapGet(m, k);
  return !(v.tag === 'nil' || (v.tag === 'bool' && !v.value));
}

function optNum(m: MapVal, key: string, fallback: number, who: string, span?: Span): number {
  const k = makeKey(key);
  if (!mapHas(m, k)) return fallback;
  return asNum(mapGet(m, k), `${who} :${key}`, span);
}

function optStr(m: MapVal, key: string, fallback: string): string {
  const k = makeKey(key);
  if (!mapHas(m, k)) return fallback;
  const v = mapGet(m, k);
  if (v.tag === 'str') return v.value;
  if (v.tag === 'key') return fullName(v);
  return fallback;
}

function optVec3(m: MapVal, key: string, fallback: Vec3Tuple, who: string, span?: Span): Vec3Tuple {
  const k = makeKey(key);
  if (!mapHas(m, k)) return fallback;
  const [x, y, z] = asVec3(mapGet(m, k), `${who} :${key}`, span);
  return [x, y, z];
}

function isKeyframeNode(v: Val): v is MapVal {
  if (v.tag !== 'map') return false;
  const t = mapGet(v, makeKey('type'), NIL);
  return t.tag === 'key' && fullName(t) === 'scene/kf';
}

function parseEase(v: Val, who: string, span?: Span): EasingName {
  if (v.tag === 'nil') return 'linear';
  const name = asKeyOrStr(v, who, span);
  if (!VALID_EASINGS.has(name)) {
    throw new SclError({
      code: 'err/unknown-key',
      phase: 'validate',
      message: `${who}: unknown easing :${name}`,
      expected: [...VALID_EASINGS].map((e) => `:${e}`),
      span,
    });
  }
  return name as EasingName;
}

function parseTrack<T>(
  raw: Val,
  parseItem: (v: Val, who: string, span?: Span) => T,
  who: string,
  span?: Span,
): Track<T> {
  if (isKeyframeNode(raw)) {
    const t = asNum(mapGet(raw, makeKey('t'), NIL), `${who} kf :t`, span);
    const val = parseItem(mapGet(raw, makeKey('v'), NIL), `${who} kf :v`, span);
    const ease = parseEase(mapGet(raw, makeKey('ease'), NIL), `${who} kf :ease`, span);
    return { kind: 'keys', keys: [{ t, value: val, ease }] };
  }
  if (raw.tag === 'vec' && raw.items.length > 0 && isKeyframeNode(raw.items[0])) {
    const keys: Keyframe<T>[] = raw.items.map((el, idx) => {
      if (!isKeyframeNode(el)) {
        throw new SclError({
          code: 'err/type',
          phase: 'validate',
          message: `${who}[${idx}] expected (kf t value :ease)`,
          span,
        });
      }
      const t = asNum(mapGet(el, makeKey('t'), NIL), `${who}[${idx}] :t`, span);
      const val = parseItem(mapGet(el, makeKey('v'), NIL), `${who}[${idx}] :v`, span);
      const ease = parseEase(mapGet(el, makeKey('ease'), NIL), `${who}[${idx}] :ease`, span);
      return { t, value: val, ease };
    });
    keys.sort((a, b) => a.t - b.t);
    return { kind: 'keys', keys };
  }
  return { kind: 'const', value: parseItem(raw, who, span) };
}

function optNumTrack(m: MapVal, key: string, fallback: number, who: string, span?: Span): Track<number> {
  const k = makeKey(key);
  if (!mapHas(m, k)) return { kind: 'const', value: fallback };
  return parseTrack(mapGet(m, k), (v, w, s) => asNum(v, w, s), `${who} :${key}`, span);
}

function optVec2Track(m: MapVal, key: string, fallback: Vec2Tuple, who: string, span?: Span): Track<Vec2Tuple> {
  const k = makeKey(key);
  if (!mapHas(m, k)) return { kind: 'const', value: fallback };
  return parseTrack(mapGet(m, k), asVec2, `${who} :${key}`, span);
}

function optVec3Track(m: MapVal, key: string, fallback: Vec3Tuple, who: string, span?: Span): Track<Vec3Tuple> {
  const k = makeKey(key);
  if (!mapHas(m, k)) return { kind: 'const', value: fallback };
  return parseTrack(
    mapGet(m, k),
    (v, w, s) => {
      const [x, y, z] = asVec3(v, w, s);
      return [x, y, z] as Vec3Tuple;
    },
    `${who} :${key}`,
    span,
  );
}

function optScaleTrack(m: MapVal, key: string, fallback: Vec3Tuple, who: string, span?: Span): Track<Vec3Tuple> {
  const k = makeKey(key);
  if (!mapHas(m, k)) return { kind: 'const', value: fallback };
  return parseTrack(
    mapGet(m, k),
    (v, w, s) => {
      if (v.tag === 'int' || v.tag === 'float') return [v.value, v.value, v.value] as Vec3Tuple;
      const [x, y, z] = asVec3(v, w, s);
      return [x, y, z] as Vec3Tuple;
    },
    `${who} :${key}`,
    span,
  );
}

function optStrTrack(m: MapVal, key: string, who: string, span?: Span): Track<string> | null {
  const k = makeKey(key);
  if (!mapHas(m, k)) return null;
  const raw = mapGet(m, k);
  if (raw.tag === 'nil') return null;
  return parseTrack(raw, asKeyOrStr, `${who} :${key}`, span);
}

function parseDynamicParams(raw: Val, who: string, span?: Span): Map<string, DynamicParamValue> {
  const out = new Map<string, DynamicParamValue>();
  if (raw.tag !== 'map') return out;
  for (const [k, v] of raw.entries) {
    const name = asKeyOrStr(k, `${who} key`, span);
    const pWho = `${who} :${name}`;
    if (v.tag === 'bool') {
      out.set(name, { ptype: 'bool', value: v.value });
    } else if (v.tag === 'int' || v.tag === 'float') {
      out.set(name, { ptype: 'num', track: { kind: 'const', value: v.value } });
    } else if (v.tag === 'str' || v.tag === 'key') {
      out.set(name, { ptype: 'str', track: { kind: 'const', value: asKeyOrStr(v, pWho, span) } });
    } else if (v.tag === 'vec') {
      if (v.items.length > 0 && isKeyframeNode(v.items[0])) {
        const sample = mapGet(v.items[0], makeKey('v'), NIL);
        if (sample.tag === 'int' || sample.tag === 'float') {
          out.set(name, { ptype: 'num', track: parseTrack(v, (x, w, s) => asNum(x, w, s), pWho, span) });
        } else if (sample.tag === 'vec' && sample.items.length === 3) {
          out.set(name, {
            ptype: 'vec3',
            track: parseTrack(
              v,
              (x, w, s) => {
                const [a, b, c] = asVec3(x, w, s);
                return [a, b, c] as Vec3Tuple;
              },
              pWho,
              span,
            ),
          });
        } else {
          out.set(name, { ptype: 'str', track: parseTrack(v, asKeyOrStr, pWho, span) });
        }
      } else if (v.items.length === 3) {
        const [a, b, c] = asVec3(v, pWho, span);
        out.set(name, { ptype: 'vec3', track: { kind: 'const', value: [a, b, c] } });
      }
    } else if (isKeyframeNode(v)) {
      const sample = mapGet(v, makeKey('v'), NIL);
      if (sample.tag === 'int' || sample.tag === 'float') {
        out.set(name, { ptype: 'num', track: parseTrack(v, (x, w, s) => asNum(x, w, s), pWho, span) });
      } else if (sample.tag === 'vec' && sample.items.length === 3) {
        out.set(name, {
          ptype: 'vec3',
          track: parseTrack(
            v,
            (x, w, s) => {
              const [a, b, c] = asVec3(x, w, s);
              return [a, b, c] as Vec3Tuple;
            },
            pWho,
            span,
          ),
        });
      } else {
        out.set(name, { ptype: 'str', track: parseTrack(v, asKeyOrStr, pWho, span) });
      }
    }
  }
  return out;
}

const DEFAULT_ATMOSPHERE_COLORS = {
  skyTop: [0.47, 0.59, 0.70] as Vec3Tuple,
  skyBottom: [0.75, 0.82, 0.87] as Vec3Tuple,
  sunColor: [1.0, 0.94, 0.76] as Vec3Tuple,
  sunPos: [0, 24, -4] as Vec3Tuple,
  keyDir: [-0.46, 0.76, 0.56] as Vec3Tuple,
  lightTint: [1.0, 1.0, 1.0] as Vec3Tuple,
  shadeTint: [1.0, 1.0, 1.0] as Vec3Tuple,
  fogColor: [0.68, 0.76, 0.83] as Vec3Tuple,
};

/** One value, or `(kf t value :ease)`s of them in time order; each may build on the one before. */
function readKeys<T>(
  raw: Val,
  who: string,
  span: Span | undefined,
  read: (v: Val, before: T | null, who: string) => T,
): { t: number; ease: EasingName; value: T }[] {
  const nodes = isKeyframeNode(raw) ? [raw] : raw.tag === 'vec' && raw.items.length > 0 && isKeyframeNode(raw.items[0]) ? raw.items : null;
  if (!nodes) return [{ t: 0, ease: 'linear', value: read(raw, null, who) }];
  const out: { t: number; ease: EasingName; value: T }[] = [];
  nodes.forEach((node, i) => {
    if (!isKeyframeNode(node)) {
      throw new SclError({ code: 'err/type', phase: 'validate', message: `${who}[${i}] expected (kf t value :ease)`, span });
    }
    const t = asNum(mapGet(node, makeKey('t'), NIL), `${who}[${i}] :t`, span);
    const ease = parseEase(mapGet(node, makeKey('ease'), NIL), `${who}[${i}] :ease`, span);
    out.push({ t, ease, value: read(mapGet(node, makeKey('v'), NIL), out[i - 1]?.value ?? null, `${who}[${i}]`) });
  });
  return out.sort((a, b) => a.t - b.t);
}

function compileCamera(raw: Val, who: string, span?: Span): CompiledCameraTrack {
  const m = raw.tag === 'map' ? raw : EMPTY_MAP;
  let shakeAmp: Track<number> = { kind: 'const', value: 0 };
  let shakeFreq = 28;
  if (mapHas(m, makeKey('shake'))) {
    const sv = mapGet(m, makeKey('shake'));
    if (sv.tag === 'map') {
      shakeAmp = optNumTrack(sv, 'amp', 0, `${who} :shake`, span);
      shakeFreq = optNum(sv, 'freq', 28, `${who} :shake`, span);
    } else {
      shakeAmp = parseTrack(sv, (x, w, s) => asNum(x, w, s), `${who} :shake`, span);
    }
  }
  const outlineDist = mapHas(m, makeKey('outline-dist'))
    ? optNumTrack(m, 'outline-dist', 8, who, span)
    : null;
  const followV = mapGet(m, makeKey('follow'), NIL);
  let framing: FramingKey[] | null = null;
  if (mapHas(m, makeKey('frame'))) {
    const placed = ['pos', 'look', 'fov'].find((k) => mapHas(m, makeKey(k)));
    if (placed) {
      throw new SclError({ code: 'err/invalid-form', phase: 'validate', message: `${who} has both :frame and :${placed}; a framed camera is placed for you`, span });
    }
    framing = readKeys(mapGet(m, makeKey('frame'), NIL), `${who} :frame`, span, (v, before: FramingSpec | null, w) => readFraming(v, before, w, span)).map(
      (k) => ({ t: k.t, ease: k.ease, framing: k.value }),
    );
  }
  return {
    framing,
    follow: followV.tag === 'key' || followV.tag === 'str' ? asKeyOrStr(followV, `${who} :follow`, span) : null,
    followLag: Math.max(0, Math.min(2, optNum(m, 'follow-lag', 0.12, who, span))),
    handheld: optNumTrack(m, 'handheld', 0, who, span),
    pos: optVec3Track(m, 'pos', [0, 3, 10], who, span),
    look: optVec3Track(m, 'look', [0, 1.2, 0], who, span),
    fov: optNumTrack(m, 'fov', 36, who, span),
    roll: optNumTrack(m, 'roll', 0, who, span),
    shakeAmp,
    shakeFreq,
    outlineDist,
  };
}

function compileAtmosphere(raw: Val, who: string, span?: Span): CompiledAtmosphereTrack {
  const m = raw.tag === 'map' ? raw : EMPTY_MAP;
  return {
    skyTop: optVec3Track(m, 'sky-top', DEFAULT_ATMOSPHERE_COLORS.skyTop, who, span),
    skyBottom: optVec3Track(m, 'sky-bottom', DEFAULT_ATMOSPHERE_COLORS.skyBottom, who, span),
    sunGlow: optNumTrack(m, 'sun-glow', 0, who, span),
    sunColor: optVec3Track(m, 'sun-color', DEFAULT_ATMOSPHERE_COLORS.sunColor, who, span),
    sunPos: optVec3Track(m, 'sun-pos', DEFAULT_ATMOSPHERE_COLORS.sunPos, who, span),
    keyDir: optVec3Track(m, 'key-dir', DEFAULT_ATMOSPHERE_COLORS.keyDir, who, span),
    lightTint: optVec3Track(m, 'light-tint', DEFAULT_ATMOSPHERE_COLORS.lightTint, who, span),
    shadeTint: optVec3Track(m, 'shade-tint', DEFAULT_ATMOSPHERE_COLORS.shadeTint, who, span),
    ambientLift: optNumTrack(m, 'ambient-lift', 0, who, span),
    fogColor: optVec3Track(m, 'fog-color', DEFAULT_ATMOSPHERE_COLORS.fogColor, who, span),
    fogNear: optNumTrack(m, 'fog-near', 18, who, span),
    fogFar: optNumTrack(m, 'fog-far', 52, who, span),
    fogStrength: optNumTrack(m, 'fog-strength', 0, who, span),
    shadowOpacity: optNumTrack(m, 'shadow-opacity', 0.22, who, span),
  };
}

const CEL_LOOK: CompiledLook = { name: 'cel', amount: { kind: 'const', value: 0 }, paper: null, ink: null, hatch: 1, frame: 0 };
const LOOK_KEYS = [':is', ':amount', ':paper', ':ink', ':hatch', ':frame'];

function lookNamed(v: Val, who: string, span?: Span): LookName {
  const name = asKeyOrStr(v, who, span);
  if (!isLookName(name)) {
    throw new SclError({
      code: 'err/unknown-key',
      phase: 'validate',
      message: `${who}: unknown look :${name}`,
      expected: LOOK_NAMES.map((l) => `:${l}`),
      span,
    });
  }
  return name;
}

/** `:linocut`, or `{:is :linocut :amount .. :paper .. :ink .. :hatch .. :frame ..}`; nothing is the look it is given to fall back on. */
function compileLook(raw: Val, fallback: CompiledLook, who: string, span?: Span): CompiledLook {
  if (raw.tag === 'nil') return fallback;
  if (raw.tag !== 'map') {
    const name = lookNamed(raw, who, span);
    return name === 'cel'
      ? CEL_LOOK
      : { name, amount: { kind: 'const', value: 1 }, paper: null, ink: null, hatch: 1, frame: fallback.name === name ? fallback.frame : 0 };
  }
  for (const [k] of raw.entries) {
    const key = k.tag === 'key' ? `:${fullName(k)}` : '';
    if (!LOOK_KEYS.includes(key)) {
      throw new SclError({
        code: 'err/unknown-key',
        phase: 'validate',
        message: `${who}: unknown look setting ${prStr(k)}`,
        expected: LOOK_KEYS,
        span,
      });
    }
  }
  const named = mapGet(raw, makeKey('is'), NIL);
  const name = named.tag === 'nil' ? fallback.name : lookNamed(named, `${who} :is`, span);
  if (name === 'cel') return CEL_LOOK;
  return {
    name,
    amount: optNumTrack(raw, 'amount', 1, who, span),
    paper: mapHas(raw, makeKey('paper')) ? optVec3Track(raw, 'paper', [0, 0, 0], who, span) : null,
    ink: mapHas(raw, makeKey('ink')) ? optVec3Track(raw, 'ink', [0, 0, 0], who, span) : null,
    hatch: Math.max(0.1, Math.min(8, optNum(raw, 'hatch', 1, who, span))),
    frame: Math.max(0, Math.min(1, optNum(raw, 'frame', fallback.name === name ? fallback.frame : 0, who, span))),
  };
}

function compileShotFx(raw: Val, who: string, span?: Span): CompiledShotFx[] {
  if (raw.tag !== 'vec' && raw.tag !== 'list') return [];
  const out: CompiledShotFx[] = [];
  for (let i = 0; i < raw.items.length; i++) {
    const fWho = `${who}[${i}]`;
    const fm = asMapVal(raw.items[i], fWho, span);
    const kind = asKeyOrStr(mapGet(fm, makeKey('kind'), NIL), `${fWho} :kind`, span);
    if (kind === 'flash') {
      out.push({
        kind: 'flash',
        at: optNum(fm, 'at', 0, fWho, span),
        duration: Math.max(0.01, optNum(fm, 'duration', 0.12, fWho, span)),
        rampIn: optBool(fm, 'ramp-in', false),
        color: optVec3(fm, 'color', [1.0, 0.953, 0.839], fWho, span),
        alpha: optNum(fm, 'alpha', 0.25, fWho, span),
        power: optNum(fm, 'power', 1.0, fWho, span),
      });
    } else if (kind === 'ping') {
      const targetV = mapGet(fm, makeKey('target'), NIL);
      const targetProp = targetV.tag === 'key' || targetV.tag === 'str' ? asKeyOrStr(targetV, fWho, span) : null;
      const targetPos = mapHas(fm, makeKey('pos')) ? optVec3(fm, 'pos', [0, 0, 0], fWho, span) : null;
      const screenFallback = mapHas(fm, makeKey('screen'))
        ? asVec2(mapGet(fm, makeKey('screen')), `${fWho} :screen`, span)
        : null;
      out.push({
        kind: 'ping',
        at: optNum(fm, 'at', 0, fWho, span),
        duration: Math.max(0.05, optNum(fm, 'duration', 1.25, fWho, span)),
        targetProp,
        targetPos,
        screenFallback,
        offset: optVec3(fm, 'offset', [0, 0, 0], fWho, span),
        r0: optNum(fm, 'r0', 18, fWho, span),
        r1: optNum(fm, 'r1', 165, fWho, span),
        width: optNum(fm, 'width', 5.0, fWho, span),
        color: optVec3(fm, 'color', [1.0, 0.302, 0.0], fWho, span),
        alpha: optNum(fm, 'alpha', 0.88, fWho, span),
        double: optBool(fm, 'double', true),
      });
    } else if (kind === 'shock-lines') {
      out.push({
        kind: 'shock-lines',
        alpha: optNumTrack(fm, 'alpha', 0.82, fWho, span),
        count: Math.max(8, Math.min(72, Math.round(optNum(fm, 'count', 28, fWho, span)))),
        color: optVec3(fm, 'color', [1.0, 1.0, 1.0], fWho, span),
      });
    } else {
      throw new SclError({
        code: 'err/unknown-key',
        phase: 'validate',
        message: `${fWho}: unknown fx :kind :${kind}`,
        expected: [':flash', ':ping', ':shock-lines'],
        span,
      });
    }
  }
  return out;
}

function compileSceneCaptions(raw: Val, who: string, span?: Span): CompiledSceneCaption[] {
  if (raw.tag !== 'vec' && raw.tag !== 'list') return [];
  const out = raw.items.map((item, i) => {
    const cWho = `${who}[${i}]`;
    const m = asMapVal(item, cWho, span);
    const from = asNum(mapGet(m, makeKey('from'), NIL), `${cWho} :from`, span);
    const to = asNum(mapGet(m, makeKey('to'), NIL), `${cWho} :to`, span);
    if (to <= from) {
      throw new SclError({ code: 'err/domain', phase: 'validate', message: `${cWho}: :to must be > :from`, span });
    }
    return { from, to, text: optStr(m, 'text', ''), dot: optBool(m, 'dot', false) };
  });
  return out.sort((a, b) => a.from - b.from);
}

const BUBBLE_KINDS: readonly BubbleKind[] = ['say', 'think', 'shout'];
const SPEAKER_AIM = 1.3; // units above an actor's feet: about the mouth

function compileBubbles(
  raw: Val,
  who: string,
  cast: ReadonlyMap<string, unknown>,
  props: ReadonlyMap<string, unknown>,
  span?: Span,
): CompiledBubble[] {
  if (raw.tag !== 'vec' && raw.tag !== 'list') return [];
  const out = raw.items.map((item, i): CompiledBubble => {
    const bWho = `${who}[${i}]`;
    const m = asMapVal(item, bWho, span);
    const from = asNum(mapGet(m, makeKey('from'), NIL), `${bWho} :from`, span);
    const to = asNum(mapGet(m, makeKey('to'), NIL), `${bWho} :to`, span);
    if (to <= from) {
      throw new SclError({ code: 'err/domain', phase: 'validate', message: `${bWho}: :to must be > :from`, span });
    }
    const speakerVal = mapGet(m, makeKey('who'), NIL);
    const speaker = speakerVal.tag === 'nil' ? null : asKeyOrStr(speakerVal, `${bWho} :who`, span);
    if (speaker !== null && !cast.has(speaker) && !props.has(speaker)) {
      throw new SclError({
        code: 'err/unknown-key',
        phase: 'validate',
        message: `${bWho}: :who :${speaker} is neither in the cast nor a prop`,
        expected: [...cast.keys()].map((k) => `:${k}`),
        span,
      });
    }
    const kv = mapGet(m, makeKey('kind'), NIL);
    const kind = (kv.tag === 'nil' ? 'say' : asKeyOrStr(kv, `${bWho} :kind`, span)) as BubbleKind;
    if (!BUBBLE_KINDS.includes(kind)) {
      throw new SclError({
        code: 'err/unknown-key',
        phase: 'validate',
        message: `${bWho}: unknown bubble :kind :${kind}`,
        expected: BUBBLE_KINDS.map((k) => `:${k}`),
        span,
      });
    }
    const aimHeight = speaker !== null && cast.has(speaker) ? SPEAKER_AIM : 0;
    const atVal = mapGet(m, makeKey('at'), NIL);
    const moodVal = mapGet(m, makeKey('mood'), NIL);
    return {
      from,
      to,
      who: speaker,
      kind,
      text: optStr(m, 'text', ''),
      voice: optStr(m, 'voice', optStr(m, 'text', '')),
      mood: moodVal.tag === 'nil' ? 'bright' : asKeyOrStr(moodVal, `${bWho} :mood`, span),
      at: atVal.tag === 'nil' ? [0.4, 0.16] : asVec2(atVal, `${bWho} :at`, span),
      aim: optVec3(m, 'aim', [0, aimHeight, 0], bWho, span),
      size: Math.max(0.3, Math.min(3, optNum(m, 'size', 1, bWho, span))),
      accent: mapGet(m, makeKey('accent'), NIL).tag === 'nil' ? null : optVec3(m, 'accent', [0, 0, 0], bWho, span),
    };
  });
  return out.sort((a, b) => a.from - b.from);
}

function compileLedgerOp(raw: Val, who: string, span?: Span): LedgerOp {
  const m = asMapVal(raw, who, span);
  const at = asNum(mapGet(m, makeKey('at'), NIL), `${who} :at`, span);
  const op = asKeyOrStr(mapGet(m, makeKey('op'), NIL), `${who} :op`, span);
  const key = () => asKeyOrStr(mapGet(m, makeKey('key'), NIL), `${who} :key`, span);
  if (op === 'live') return { op, at };
  if (op === 'stale') return { op, at, key: key() };
  if (op === 'note') return { op, at, key: key(), label: optStr(m, 'label', ''), value: optStr(m, 'value', '') };
  if (op === 'set') {
    return { op, at, key: key(), label: optStr(m, 'label', ''), value: optStr(m, 'value', ''), score: optNum(m, 'score', 0, who, span) };
  }
  if (op === 'conflict') {
    const ks = mapGet(m, makeKey('keys'), NIL);
    const keys = ks.tag === 'vec' || ks.tag === 'list' ? ks.items.map((k) => asKeyOrStr(k, `${who} :keys`, span)) : [];
    return { op, at, keys };
  }
  throw new SclError({
    code: 'err/unknown-key',
    phase: 'validate',
    message: `${who}: unknown ledger :op :${op}`,
    expected: [':note', ':stale', ':conflict', ':live', ':set'],
    span,
  });
}

function compileHud(raw: Val, who: string, span?: Span): CompiledHud | null {
  if (raw.tag !== 'map') return null;
  const lv = mapGet(raw, makeKey('ledger'), NIL);
  const ledger = lv.tag === 'vec' || lv.tag === 'list' ? lv.items.map((v, i) => compileLedgerOp(v, `${who} :ledger[${i}]`, span)) : [];
  // A stable sort, so ops at the same instant keep the order they were written in.
  ledger.sort((a, b) => a.at - b.at);
  const lines = mapGet(raw, makeKey('live-lines'), NIL);
  return {
    title: optStr(raw, 'title', 'NOTES'),
    countLabel: optStr(raw, 'count-label', 'count'),
    liveTitle: optStr(raw, 'live-title', 'LIVE'),
    liveLines: lines.tag === 'vec' || lines.tag === 'list' ? lines.items.map((v, i) => asKeyOrStr(v, `${who} :live-lines[${i}]`, span)) : [],
    clock: optNumTrack(raw, 'clock', 540, who, span),
    polls: optNumTrack(raw, 'polls', 0, who, span),
    stress: optNumTrack(raw, 'stress', 0, who, span),
    ledger,
  };
}

export function compileScene(
  id: string,
  specVal: Val,
  sdfLimits?: Partial<SdfLimits>,
  span?: Span,
  drawMaker?: PropDrawMaker,
): CompiledScene {
  const who = `defscene :${id}`;
  const { spec: m, beats } = stageScene(id, asMapVal(specVal, who, span), span);
  const name = optStr(m, 'name', id);
  const worldVal = mapGet(m, makeKey('world'), NIL);
  const worldId = worldVal.tag === 'key' || worldVal.tag === 'str' ? asKeyOrStr(worldVal, `${who} :world`, span) : null;
  const fps = Math.max(1, Math.min(120, Math.round(optNum(m, 'fps', 24, who, span))));
  const aspect: Vec2Tuple = mapHas(m, makeKey('aspect'))
    ? asVec2(mapGet(m, makeKey('aspect')), `${who} :aspect`, span)
    : [16, 9];
  const audioVal = mapGet(m, makeKey('audio-track'), NIL);
  const audioTrack = audioVal.tag === 'str' && audioVal.value.length > 0 ? audioVal.value : null;
  const fadeIn = Math.max(0, optNum(m, 'fade-in', 0.0, who, span));
  const fadeOut = Math.max(0, optNum(m, 'fade-out', 0.0, who, span));
  const fadeColor = optVec3(m, 'fade-color', [0.09, 0.078, 0.067], who, span);
  const vignette = Math.max(0, Math.min(0.6, optNum(m, 'vignette', 0.11, who, span)));

  // How the film is drawn, unless a shot says otherwise
  const filmLook = compileLook(mapGet(m, makeKey('look'), NIL), CEL_LOOK, `${who} :look`, span);

  // Cast map {:tick {:being :being/tick :scale 1.0 :res 44}}
  const cast = new Map<string, CompiledCastMember>();
  const castVal = mapGet(m, makeKey('cast'), NIL);
  if (castVal.tag === 'map') {
    for (const [ck, cv] of castVal.entries) {
      const cid = asKeyOrStr(ck, `${who} :cast key`, span);
      const cWho = `${who} :cast :${cid}`;
      const cm = asMapVal(cv, cWho, span);
      const beingId = asKeyOrStr(mapGet(cm, makeKey('being'), NIL), `${cWho} :being`, span);
      const scale = Math.max(0.05, optNum(cm, 'scale', 1.0, cWho, span));
      const resolution = Math.max(16, Math.min(64, Math.round(optNum(cm, 'res', 42, cWho, span))));
      cast.set(cid, { id: cid, beingId, scale, resolution });
    }
  }

  // Props map {:rindle-tile {:kind :rindle-tile :params {...}}}
  const props = new Map<string, CompiledPropDef>();
  const propsVal = mapGet(m, makeKey('props'), NIL);
  if (propsVal.tag === 'map') {
    for (const [pk, pv] of propsVal.entries) {
      const pid = asKeyOrStr(pk, `${who} :props key`, span);
      const pWho = `${who} :props :${pid}`;
      const pm = asMapVal(pv, pWho, span);
      const drawVal = mapGet(pm, makeKey('draw'), NIL);
      const kindVal = mapGet(pm, makeKey('kind'), NIL);
      const kind = kindVal.tag === 'nil' && drawVal.tag !== 'nil' ? 'drawn' : asKeyOrStr(kindVal, `${pWho} :kind`, span);
      if ((kind === 'drawn') !== (drawVal.tag === 'fn') || (drawVal.tag !== 'nil' && drawVal.tag !== 'fn')) {
        throw new SclError({
          code: 'err/type',
          phase: 'validate',
          message: `${pWho}: a drawn prop is a :draw function, with :kind :drawn or none`,
          span,
        });
      }
      const draw = drawVal.tag === 'fn' ? (drawMaker?.(drawVal, pid, `${pWho} :draw`, span) ?? null) : null;
      const formVal = mapGet(pm, makeKey('form'), NIL);
      const sdfParts = formVal.tag === 'nil' ? [] : compileFormParts(formVal, sdfLimits);
      const resolution = Math.max(12, Math.min(48, Math.round(optNum(pm, 'res', 26, pWho, span))));
      const params = parseDynamicParams(mapGet(pm, makeKey('params'), NIL), `${pWho} :params`, span);
      props.set(pid, { id: pid, kind, draw, sdfParts, resolution, params });
    }
  }

  // Audio cues
  const cues: CompiledAudioCue[] = [];
  const cuesVal = mapGet(m, makeKey('cues'), NIL);
  if (cuesVal.tag === 'vec' || cuesVal.tag === 'list') {
    for (let i = 0; i < cuesVal.items.length; i++) {
      const qWho = `${who} :cues[${i}]`;
      const qm = asMapVal(cuesVal.items[i], qWho, span);
      const at = asNum(mapGet(qm, makeKey('at'), NIL), `${qWho} :at`, span);
      const soundId = asKeyOrStr(mapGet(qm, makeKey('sound'), NIL), `${qWho} :sound`, span);
      const pitch = Math.max(0.1, Math.min(8, optNum(qm, 'pitch', 1.0, qWho, span)));
      const gain = Math.max(0, Math.min(3, optNum(qm, 'gain', 1.0, qWho, span)));
      cues.push({ at, soundId, pitch, gain });
    }
    cues.sort((a, b) => a.at - b.at);
  }

  // Shots
  const shotsVal = mapGet(m, makeKey('shots'), NIL);
  if ((shotsVal.tag !== 'vec' && shotsVal.tag !== 'list') || shotsVal.items.length === 0) {
    throw new SclError({
      code: 'err/invalid-form',
      phase: 'validate',
      message: `${who} requires a non-empty :shots vector`,
      span,
    });
  }

  const shots: CompiledShot[] = [];
  let maxTo = 0;
  for (let i = 0; i < shotsVal.items.length; i++) {
    const rawShot = asMapVal(shotsVal.items[i], `${who} :shots[${i}]`, span);
    const sType = mapGet(rawShot, makeKey('type'), NIL);
    const isWrapped = sType.tag === 'key' && fullName(sType) === 'scene/shot';
    const sm = isWrapped ? asMapVal(mapGet(rawShot, makeKey('opts'), EMPTY_MAP), `${who} shot`, span) : rawShot;
    const sid = isWrapped
      ? asKeyOrStr(mapGet(rawShot, makeKey('id'), NIL), `${who} shot id`, span)
      : optStr(sm, 'id', String(i + 1).padStart(2, '0'));
    const sWho = `${who} shot:${sid}`;
    const title = optStr(sm, 'title', sid);
    const from = optNum(sm, 'from', maxTo, sWho, span);
    const to = optNum(sm, 'to', from + optNum(sm, 'duration', 3.0, sWho, span), sWho, span);
    if (to <= from) {
      throw new SclError({
        code: 'err/domain',
        phase: 'validate',
        message: `${sWho}: :to (${to}) must be > :from (${from})`,
        span,
      });
    }
    if (to > maxTo) maxTo = to;

    const xfade = Math.max(0, Math.min(to - from, optNum(sm, 'xfade', 0, sWho, span)));

    let caption: CompiledCaption | null = null;
    const capVal = mapGet(sm, makeKey('caption'), NIL);
    if (capVal.tag === 'str' && capVal.value.length > 0) {
      caption = { text: capVal.value, inTime: 0.22, outTime: 0.22, dot: false };
    } else if (capVal.tag === 'map') {
      const text = optStr(capVal, 'text', '');
      if (text.length > 0) {
        caption = {
          text,
          inTime: Math.max(0, optNum(capVal, 'in', 0.22, `${sWho} :caption`, span)),
          outTime: Math.max(0, optNum(capVal, 'out', 0.22, `${sWho} :caption`, span)),
          dot: optBool(capVal, 'dot', false),
        };
      }
    }

    const camera = compileCamera(mapGet(sm, makeKey('camera'), NIL), `${sWho} :camera`, span);
    const atmosphere = compileAtmosphere(mapGet(sm, makeKey('atmosphere'), NIL), `${sWho} :atmosphere`, span);
    const look = compileLook(mapGet(sm, makeKey('look'), NIL), filmLook, `${sWho} :look`, span);

    const actors: CompiledActorTrack[] = [];
    const actorsVal = mapGet(sm, makeKey('actors'), NIL);
    if (actorsVal.tag === 'map') {
      for (const [ak, av] of actorsVal.entries) {
        const aid = asKeyOrStr(ak, `${sWho} :actors key`, span);
        const aWho = `${sWho} :actors :${aid}`;
        if (!cast.has(aid)) {
          throw new SclError({
            code: 'err/unknown-key',
            phase: 'validate',
            message: `${aWho}: unknown cast actor :${aid}`,
            expected: [...cast.keys()].map((k) => `:${k}`),
            span,
          });
        }
        const am = asMapVal(av, aWho, span);
        const joints = new Map<string, Track<Vec3Tuple>>();
        const jVal = mapGet(am, makeKey('joints'), NIL);
        if (jVal.tag === 'map') {
          for (const [jk, jv] of jVal.entries) {
            const jid = asKeyOrStr(jk, `${aWho} :joints key`, span);
            joints.set(
              jid,
              parseTrack(
                jv,
                (x, w, s) => {
                  const [rx, ry, rz] = asVec3(x, w, s);
                  return [rx, ry, rz] as Vec3Tuple;
                },
                `${aWho} :joints :${jid}`,
                span,
              ),
            );
          }
        }
        const hideJoints: string[] = [];
        const hjVal = mapGet(am, makeKey('hide-joints'), NIL);
        if (hjVal.tag === 'vec' || hjVal.tag === 'set' || hjVal.tag === 'list') {
          for (const h of hjVal.items) hideJoints.push(asKeyOrStr(h, `${aWho} :hide-joints`, span));
        }
        const poseV = mapGet(am, makeKey('pose'), NIL);
        const pose = poseV.tag === 'key' || poseV.tag === 'str' ? asKeyOrStr(poseV, `${aWho} :pose`, span) : null;
        const posture =
          pose === null && poseV.tag !== 'nil'
            ? readKeys(poseV, `${aWho} :pose`, span, (v, _before: PoseSpec | null, w) => readPose(v, w, span)).map((k) => ({ t: k.t, ease: k.ease, pose: k.value }))
            : null;
        const faceOffset = mapHas(am, makeKey('face-offset'))
          ? optVec3(am, 'face-offset', [0, 0, 0], aWho, span)
          : null;
        const faceScale = mapHas(am, makeKey('face-scale'))
          ? asVec2(mapGet(am, makeKey('face-scale')), `${aWho} :face-scale`, span)
          : null;
        actors.push({
          id: aid,
          visible: optBool(am, 'visible', true),
          at: optVec3Track(am, 'at', [0, 0, 0], aWho, span),
          yaw: optNumTrack(am, 'yaw', 0, aWho, span),
          rot: optVec3Track(am, 'rot', [0, 0, 0], aWho, span),
          scale: optNumTrack(am, 'scale', cast.get(aid)!.scale, aWho, span),
          pose,
          posture,
          gaitSpeed: optNumTrack(am, 'gait-speed', 0, aWho, span),
          gaitPhase: optNum(am, 'gait-phase', 0, aWho, span),
          gaitAmp: optNumTrack(am, 'gait-amp', 1.0, aWho, span),
          bobAmp: optNumTrack(am, 'bob-amp', 0.0, aWho, span),
          bobFreq: optNum(am, 'bob-freq', 2.8, aWho, span),
          waddleAmp: optNumTrack(am, 'waddle-amp', 0.0, aWho, span),
          vibrate: optNumTrack(am, 'vibrate', 0.0, aWho, span),
          squash: optNumTrack(am, 'squash', 1.0, aWho, span),
          expression: optStrTrack(am, 'expression', aWho, span),
          look: optVec2Track(am, 'look', [0, 0], aWho, span),
          blink: optNumTrack(am, 'blink', 0, aWho, span),
          hideJoints,
          joints,
          faceOffset,
          faceScale,
          run: optBool(am, 'run', false),
          stride: Math.max(0.2, optNum(am, 'stride', 1.6, aWho, span)),
          faceBias: Math.max(0, Math.min(1, optNum(am, 'face-bias', 0, aWho, span))),
        });
      }
    }

    const shotProps: CompiledPropTrack[] = [];
    const sPropsVal = mapGet(sm, makeKey('props'), NIL);
    if (sPropsVal.tag === 'map') {
      for (const [pk, pv] of sPropsVal.entries) {
        const pid = asKeyOrStr(pk, `${sWho} :props key`, span);
        const pWho = `${sWho} :props :${pid}`;
        if (!props.has(pid)) {
          throw new SclError({
            code: 'err/unknown-key',
            phase: 'validate',
            message: `${pWho}: unknown prop :${pid}`,
            expected: [...props.keys()].map((k) => `:${k}`),
            span,
          });
        }
        const pm = asMapVal(pv, pWho, span);
        const attV = mapGet(pm, makeKey('attach'), NIL);
        let attachTo: string | null = null;
        let attachJoint: string | null = null;
        let attachOffset: Vec3Tuple = [0, 0, 0];
        let attachRot: Vec3Tuple = [0, 0, 0];
        if (attV.tag === 'map') {
          const av = mapGet(attV, makeKey('actor'), NIL);
          if (av.tag === 'key' || av.tag === 'str') attachTo = asKeyOrStr(av, `${pWho} :attach :actor`, span);
          const jv = mapGet(attV, makeKey('joint'), NIL);
          if (jv.tag === 'key' || jv.tag === 'str') attachJoint = asKeyOrStr(jv, `${pWho} :attach :joint`, span);
          attachOffset = optVec3(attV, 'offset', [0, 0, 0], `${pWho} :attach`, span);
          attachRot = optVec3(attV, 'rot', [0, 0, 0], `${pWho} :attach`, span);
        }
        shotProps.push({
          id: pid,
          visible: optBool(pm, 'visible', true),
          at: optVec3Track(pm, 'at', [0, 0, 0], pWho, span),
          rot: optVec3Track(pm, 'rot', [0, 0, 0], pWho, span),
          scale: optScaleTrack(pm, 'scale', [1, 1, 1], pWho, span),
          opacity: optNumTrack(pm, 'opacity', 1.0, pWho, span),
          attachTo,
          attachJoint,
          attachOffset,
          attachRot,
          params: parseDynamicParams(mapGet(pm, makeKey('params'), NIL), `${pWho} :params`, span),
        });
      }
    }

    const fx = compileShotFx(mapGet(sm, makeKey('fx'), NIL), `${sWho} :fx`, span);
    if (camera.follow && !actors.some((a) => a.id === camera.follow)) {
      throw new SclError({
        code: 'err/unknown-key',
        phase: 'validate',
        message: `${sWho} :camera :follow :${camera.follow} is not an actor in this shot`,
        expected: actors.map((a) => `:${a.id}`),
        span,
      });
    }

    let endCard: CompiledEndCard | null = null;
    const ecVal = mapGet(sm, makeKey('end-card'), NIL);
    if (ecVal.tag === 'map') {
      endCard = {
        logo: optBool(ecVal, 'logo', false),
        headline: optStr(ecVal, 'headline', ''),
        subtitle: optStr(ecVal, 'subtitle', ''),
        badge: optStr(ecVal, 'badge', ''),
        paperColor: optVec3(ecVal, 'paper', [242 / 255, 238 / 255, 231 / 255], `${sWho} :end-card`, span),
        panelColor: optVec3(ecVal, 'panel', [252 / 255, 250 / 255, 245 / 255], `${sWho} :end-card`, span),
        inkColor: optVec3(ecVal, 'ink', [23 / 255, 20 / 255, 17 / 255], `${sWho} :end-card`, span),
        inkDimColor: optVec3(ecVal, 'ink-dim', [95 / 255, 86 / 255, 75 / 255], `${sWho} :end-card`, span),
        lineColor: optVec3(ecVal, 'line', [216 / 255, 206 / 255, 188 / 255], `${sWho} :end-card`, span),
        accentColor: optVec3(ecVal, 'accent', [1.0, 77 / 255, 0.0], `${sWho} :end-card`, span),
      };
    }

    shots.push({
      id: sid,
      title,
      from,
      to,
      xfade,
      caption,
      camera,
      atmosphere,
      look,
      actors,
      props: shotProps,
      fx,
      endCard,
      hud: optBool(sm, 'hud', true),
    });
  }

  shots.sort((a, b) => a.from - b.from);
  // Every drawn prop is drawn once as each shot opens, so a mistake in one fails here and not on screen.
  for (const shot of shots) {
    for (const track of shot.props) {
      const def = props.get(track.id)!;
      if (!def.draw) continue;
      const opening: Record<string, PropParamValue> = { time: shot.from, local: 0, opacity: 1 };
      for (const [name, dv] of [...def.params, ...track.params]) {
        if (dv.ptype === 'bool') opening[name] = dv.value;
        else opening[name] = dv.track.kind === 'const' ? dv.track.value : (dv.track.keys[0]?.value ?? 0);
      }
      def.draw(opening);
    }
  }
  const duration = Math.max(0.1, optNum(m, 'duration', maxTo, who, span));

  return {
    id,
    name,
    worldId,
    duration,
    fps,
    aspect,
    audioTrack,
    fadeIn,
    fadeOut,
    fadeColor,
    vignette,
    cast,
    props,
    shots,
    cues,
    captions: compileSceneCaptions(mapGet(m, makeKey('captions'), NIL), `${who} :captions`, span),
    bubbles: compileBubbles(mapGet(m, makeKey('bubbles'), NIL), `${who} :bubbles`, cast, props, span),
    hud: compileHud(mapGet(m, makeKey('hud'), NIL), `${who} :hud`, span),
    beats,
  };
}

// What one drawn prop may spend on one frame.
const PROP_DRAW_BUDGET = { fuelLimit: 200_000, allocLimit: 200_000, maxDepth: 64 };

function paramVal(v: PropParamValue): Val {
  if (typeof v === 'number') return Number.isInteger(v) ? makeInt(v) : makeFloat(v);
  if (typeof v === 'string') return makeStr(v);
  if (typeof v === 'boolean') return makeBool(v);
  return makeVec(v.map(makeFloat));
}

function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

function propDrawMaker(runtime: SclRuntime, sdfLimits?: Partial<SdfLimits>): PropDrawMaker {
  return (fn, id, who, span) => {
    const reader = { who, span, sdfLimits, forms: new WeakMap() };
    return (params) => {
      const arg = makeMap(Object.entries(params).map(([k, v]) => [makeKey(k), paramVal(v)]));
      // No capabilities, and the same random numbers every time: a frame can be drawn again.
      const res = runtime.invoke(fn, [arg], { budget: PROP_DRAW_BUDGET, capabilities: new Set(), rngSeed: seedOf(id) });
      if (!res.ok) {
        throw new SclError({ code: res.error.code, phase: 'validate', message: `${who} failed: ${res.error.message}`, span: res.error.span ?? span });
      }
      return readPropNodes(res.value, reader);
    };
  };
}

function beatTime(beat: Val, edge: 'on' | 'done', plus: number): Val {
  return makeMap([
    [makeKey('type'), makeKey('on', 'scene')],
    [makeKey('beat'), beat],
    [makeKey('edge'), makeKey(edge)],
    [makeKey('plus'), makeFloat(plus)],
  ]);
}

function isBeatTime(v: Val): boolean {
  if (v.tag !== 'map') return false;
  const t = mapGet(v, makeKey('type'), NIL);
  return t.tag === 'key' && fullName(t) === 'scene/on';
}

/**
 * Installs the pure SCL Cutscene DSL (`kf`, `shot`, `defscene`) into an SclRuntime
 * so entire scripted animated shorts, trailers, and in-game cutscenes are authored
 * declaratively and live-edited right alongside fighters and worlds.
 */
export function installSceneDsl(runtime: SclRuntime, hooks: SceneDslHooks): void {
  const reg = (name: string, doc: string, fn: (args: readonly Val[], ctx: EvalContext, span?: Span) => Val) => {
    runtime.registerBuiltin('core', name, fn, doc);
  };

  reg(
    'kf',
    '(kf t value) or (kf t value :ease-out-cubic) — Timed keyframe in shot-local seconds.',
    (args, ctx, span) => {
      if (args.length < 2 || args.length > 3) {
        throw new SclError({ code: 'err/arity', message: `kf expected 2..3 args, got ${args.length}`, span });
      }
      const t = isBeatTime(args[0]) ? args[0] : makeFloat(asNum(args[0], 'kf time', span));
      const ease = args.length === 3 ? args[2] : makeKey('linear');
      ctx.budget.alloc(8, span);
      return makeMap([
        [makeKey('type'), makeKey('kf', 'scene')],
        [makeKey('t'), t],
        [makeKey('v'), args[1]],
        [makeKey('ease'), ease],
      ]);
    },
  );

  const onBeat = (edge: 'on' | 'done') => (args: readonly Val[], ctx: EvalContext, span?: Span): Val => {
    if (args.length < 1 || args.length > 2 || (args[0].tag !== 'key' && args[0].tag !== 'str')) {
      throw new SclError({ code: 'err/type', message: `${edge} expected (${edge} :beat seconds?)`, span });
    }
    ctx.budget.alloc(6, span);
    return beatTime(args[0], edge, args.length === 2 ? asNum(args[1], `${edge} seconds`, span) : 0);
  };
  reg('on', '(on :beat seconds?) — The moment a beat, shot or named balloon starts, plus seconds.', onBeat('on'));
  reg('done', '(done :name seconds?) — The moment a shot or named balloon is over, plus seconds.', onBeat('done'));

  reg('later', '(later time seconds) — A time, number or beat, put off by some seconds.', (args, ctx, span) => {
    if (args.length !== 2) throw new SclError({ code: 'err/arity', message: 'later expected (later time seconds)', span });
    const by = asNum(args[1], 'later seconds', span);
    if (!isBeatTime(args[0])) return makeFloat(asNum(args[0], 'later time', span) + by);
    ctx.budget.alloc(6, span);
    const t = args[0] as MapVal;
    const plus = asNum(mapGet(t, makeKey('plus'), NIL), 'later', span);
    return mapAssoc(t, makeKey('plus'), makeFloat(plus + by));
  });

  reg('mark', '(mark :name [dx dy dz]?) — A named place from the scene\'s :marks, with an offset.', (args, ctx, span) => {
    if (args.length < 1 || args.length > 2 || args[0].tag !== 'key') {
      throw new SclError({ code: 'err/type', message: 'mark expected (mark :name [dx dy dz]?)', span });
    }
    ctx.budget.alloc(5, span);
    return makeMap([
      [makeKey('type'), makeKey('mark', 'scene')],
      [makeKey('name'), args[0]],
      [makeKey('off'), args.length === 2 ? args[1] : NIL],
    ]);
  });

  const point = (entries: [string, Val][], ctx: EvalContext, span?: Span): Val => {
    ctx.budget.alloc(6, span);
    return makeMap([[makeKey('type'), makeKey('point', 'scene')], ...entries.map(([k, v]): [Val, Val] => [makeKey(k), v])]);
  };
  const arity = (fn: string, args: readonly Val[], lo: number, hi: number, span?: Span) => {
    if (args.length < lo || args.length > hi) {
      throw new SclError({ code: 'err/arity', message: `${fn} expected ${lo === hi ? lo : `${lo}..${hi}`} args, got ${args.length}`, span });
    }
  };
  reg('my', '(my :part [x y z]?) — A point on one\'s own body: a joint or socket, offset in its own frame.', (args, ctx, span) => {
    arity('my', args, 1, 2, span);
    return point([['on', makeKey('self')], ['part', args[0]], ['off', args[1] ?? NIL]], ctx, span);
  });
  reg('of', '(of :who :part [x y z]?) — A point on someone else\'s body.', (args, ctx, span) => {
    arity('of', args, 2, 3, span);
    return point([['on', makeKey('actor')], ['who', args[0]], ['part', args[1]], ['off', args[2] ?? NIL]], ctx, span);
  });
  reg('here', '(here [x y z]) — A point on one\'s own patch of ground: +Z the way one is headed, +X to the left.', (args, ctx, span) => {
    arity('here', args, 1, 1, span);
    return point([['on', makeKey('here')], ['off', args[0]]], ctx, span);
  });
  reg('ground', '(ground point y?) — Straight below (or above) a point, at height y.', (args, ctx, span) => {
    arity('ground', args, 1, 2, span);
    return point([['on', makeKey('ground')], ['under', args[0]], ['y', args[1] ?? makeFloat(0)]], ctx, span);
  });
  reg('reach', '(reach point {:elbow point}?) — Put a socket there, the middle joint resting by :elbow or :knee.', (args, ctx, span) => {
    arity('reach', args, 1, 2, span);
    ctx.budget.alloc(4, span);
    return makeMap([
      [makeKey('type'), makeKey('reach', 'scene')],
      [makeKey('to'), args[0]],
      [makeKey('opts'), args[1] ?? NIL],
    ]);
  });

  reg(
    'shot',
    '(shot :01 {:from 0.0 :to 4.0 :camera {...} :atmosphere {...} :look :linocut :actors {...} :props {...}}) — Defines a timed cutscene shot. :look is how it is drawn (:cel, :linocut), or {:is :linocut :amount 0..1 :paper (rgb ..) :ink (rgb ..) :hatch 1.0}; none means the look the film gives.',
    (args, ctx, span) => {
      if (args.length !== 2) {
        throw new SclError({ code: 'err/arity', message: `shot expected 2 args (:id opts), got ${args.length}`, span });
      }
      if (args[0].tag !== 'key' && args[0].tag !== 'str') {
        throw new SclError({ code: 'err/type', message: `shot id must be a keyword or string`, span });
      }
      if (args[1].tag !== 'map') {
        throw new SclError({ code: 'err/type', message: `shot opts must be a map {...}`, span });
      }
      ctx.budget.alloc(6, span);
      return makeMap([
        [makeKey('type'), makeKey('shot', 'scene')],
        [makeKey('id'), args[0]],
        [makeKey('opts'), args[1]],
      ]);
    },
  );

  reg(
    'defscene',
    '(defscene :scene/id {:name "..." :world :world/... :duration 52.0 :look :cel :cast {...} :props {...} :shots [...]}) — Defines a scripted cutscene blueprint. :look is how every shot is drawn unless it says otherwise.',
    (args, ctx, span) => {
      ctx.requireCapability('define', 'defscene', span);
      if (args.length !== 2) {
        throw new SclError({ code: 'err/arity', message: `defscene expected 2 args (:scene/id map), got ${args.length}`, span });
      }
      if (args[0].tag !== 'key') {
        throw new SclError({ code: 'err/type', message: `defscene id must be a keyword like :scene/intro`, span });
      }
      if (args[1].tag !== 'map') {
        throw new SclError({ code: 'err/type', message: `defscene spec must be a map {...}`, span });
      }
      const id = fullName(args[0]);
      const compiled = compileScene(id, args[1], hooks.sdfLimits, span, propDrawMaker(runtime, hooks.sdfLimits));
      hooks.registerScene(compiled);
      return args[0];
    },
  );
}
