import type {
  CompiledAudioCue,
  CompiledEndCard,
  CompiledScene,
  CompiledShot,
  DynamicParamValue,
  EasingName,
  Track,
  Vec2Tuple,
  Vec3Tuple,
} from '../ir/scene-dsl.ts';

function clamp01(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

export function applyEasing(u: number, ease: EasingName): number {
  const x = clamp01(u);
  switch (ease) {
    case 'linear':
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

export type EvaluatedParam = number | Vec3Tuple | string | boolean;

function evalParams(
  base: ReadonlyMap<string, DynamicParamValue>,
  override: ReadonlyMap<string, DynamicParamValue>,
  localT: number,
): Record<string, EvaluatedParam> {
  const out: Record<string, EvaluatedParam> = {};
  const apply = (src: ReadonlyMap<string, DynamicParamValue>) => {
    for (const [k, dv] of src) {
      if (dv.ptype === 'bool') out[k] = dv.value;
      else if (dv.ptype === 'num') out[k] = sampleNumTrack(dv.track, localT);
      else if (dv.ptype === 'vec3') out[k] = sampleVec3Track(dv.track, localT);
      else out[k] = sampleStrTrack(dv.track, localT);
    }
  };
  apply(base);
  apply(override);
  return out;
}

export interface EvaluatedCamera {
  readonly pos: Vec3Tuple;
  readonly look: Vec3Tuple;
  readonly fov: number;
  readonly rollDeg: number;
  readonly shakeX: number;
  readonly shakeY: number;
  readonly outlineDist: number | null;
}

export interface EvaluatedAtmosphere {
  readonly skyTop: Vec3Tuple;
  readonly skyBottom: Vec3Tuple;
  readonly sunGlow: number;
  readonly sunColor: Vec3Tuple;
  readonly sunPos: Vec3Tuple;
  readonly keyDir: Vec3Tuple;
  readonly lightTint: Vec3Tuple;
  readonly shadeTint: Vec3Tuple;
  readonly ambientLift: number;
  readonly fogColor: Vec3Tuple;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly fogStrength: number;
  readonly shadowOpacity: number;
}

export interface EvaluatedActor {
  readonly id: string;
  readonly beingId: string;
  readonly visible: boolean;
  readonly pos: Vec3Tuple;
  readonly yawRad: number;
  readonly rotRad: Vec3Tuple;
  readonly scale: number;
  readonly pose: string | null;
  readonly gaitSpeed: number;
  readonly gaitPhase: number;
  readonly gaitAmp: number;
  readonly bobOffsetY: number;
  readonly waddleRollRad: number;
  readonly vibrateOffset: Vec3Tuple;
  readonly squashY: number;
  readonly expression: string | null;
  readonly look: Vec2Tuple;
  readonly blink: number;
  readonly hideJoints: readonly string[];
  readonly jointsRad: ReadonlyMap<string, Vec3Tuple>;
  readonly faceOffset: Vec3Tuple | null;
  readonly faceScale: Vec2Tuple | null;
}

export interface EvaluatedProp {
  readonly id: string;
  readonly kind: string;
  readonly visible: boolean;
  readonly pos: Vec3Tuple;
  readonly rotRad: Vec3Tuple;
  readonly scale: Vec3Tuple;
  readonly opacity: number;
  readonly attachTo: string | null;
  readonly attachJoint: string | null;
  readonly attachOffset: Vec3Tuple;
  readonly attachRotRad: Vec3Tuple;
  readonly params: Record<string, EvaluatedParam>;
}

export interface EvaluatedFlash {
  readonly color: Vec3Tuple;
  readonly alpha: number;
}

export interface EvaluatedPing {
  readonly progress: number;
  readonly targetProp: string | null;
  readonly targetPos: Vec3Tuple | null;
  readonly screenFallback: Vec2Tuple | null;
  readonly offset: Vec3Tuple;
  readonly r0: number;
  readonly r1: number;
  readonly width: number;
  readonly color: Vec3Tuple;
  readonly alpha: number;
  readonly double: boolean;
}

export interface EvaluatedShockLines {
  readonly alpha: number;
  readonly count: number;
  readonly color: Vec3Tuple;
}

export interface EvaluatedCaption {
  readonly text: string;
  readonly dot: boolean;
  readonly opacity: number;
  readonly slidePx: number;
}

export interface EvaluatedSceneFrame {
  readonly sceneId: string;
  readonly time: number;
  readonly duration: number;
  readonly shotIndex: number;
  readonly shot: CompiledShot;
  readonly prevShot: CompiledShot | null;
  readonly shotLocal: number;
  readonly shotDuration: number;
  readonly xfadeAlpha: number; // 1 = fully current shot; <1 = blending from prevShot tail
  readonly fadeColor: Vec3Tuple;
  readonly fadeAlpha: number; // 0 = visible, 1 = solid fadeColor
  readonly vignette: number;
  readonly camera: EvaluatedCamera;
  readonly atmosphere: EvaluatedAtmosphere;
  readonly actors: readonly EvaluatedActor[];
  readonly props: readonly EvaluatedProp[];
  readonly flashes: readonly EvaluatedFlash[];
  readonly pings: readonly EvaluatedPing[];
  readonly shockLines: EvaluatedShockLines | null;
  readonly caption: EvaluatedCaption | null;
  readonly endCard: CompiledEndCard | null;
}

const DEG2RAD = Math.PI / 180;

export function findShotAtTime(scene: CompiledScene, time: number): { index: number; shot: CompiledShot } {
  const t = Math.max(0, Math.min(scene.duration, time));
  for (let i = 0; i < scene.shots.length; i++) {
    const s = scene.shots[i];
    if (t >= s.from && (t < s.to || i === scene.shots.length - 1)) {
      return { index: i, shot: s };
    }
  }
  return { index: scene.shots.length - 1, shot: scene.shots[scene.shots.length - 1] };
}

/** Pure, strictly deterministic evaluator for a `CompiledScene` at any timestamp `time`. */
export function evaluateCutscene(scene: CompiledScene, rawTime: number): EvaluatedSceneFrame {
  const time = Math.max(0, Math.min(scene.duration, rawTime));
  const { index: shotIndex, shot } = findShotAtTime(scene, time);
  const prevShot = shotIndex > 0 ? scene.shots[shotIndex - 1] : null;
  const shotDuration = Math.max(1e-4, shot.to - shot.from);
  const shotLocal = Math.max(0, Math.min(shotDuration, time - shot.from));

  // Crossfade from previous shot tail
  let xfadeAlpha = 1;
  if (shot.xfade > 0 && prevShot && shotLocal < shot.xfade) {
    xfadeAlpha = applyEasing(shotLocal / shot.xfade, 'ease-in-out-sine');
  }

  // Opening / closing global fade
  let fadeAlpha = 0;
  if (scene.fadeIn > 0 && time < scene.fadeIn) {
    fadeAlpha = 1 - applyEasing(time / scene.fadeIn, 'ease-out-cubic');
  } else if (scene.fadeOut > 0 && time > scene.duration - scene.fadeOut) {
    fadeAlpha = applyEasing((time - (scene.duration - scene.fadeOut)) / scene.fadeOut, 'ease-in-out-sine');
  }

  // Camera
  const camShakeAmp = sampleNumTrack(shot.camera.shakeAmp, shotLocal);
  const f = shot.camera.shakeFreq;
  const shakeX = camShakeAmp > 0 ? Math.sin(shotLocal * f * 1.13) * camShakeAmp : 0;
  const shakeY = camShakeAmp > 0 ? Math.cos(shotLocal * f * 1.47) * camShakeAmp * 0.72 : 0;
  const camera: EvaluatedCamera = {
    pos: sampleVec3Track(shot.camera.pos, shotLocal),
    look: sampleVec3Track(shot.camera.look, shotLocal),
    fov: sampleNumTrack(shot.camera.fov, shotLocal),
    rollDeg: sampleNumTrack(shot.camera.roll, shotLocal),
    shakeX,
    shakeY,
    outlineDist: shot.camera.outlineDist ? sampleNumTrack(shot.camera.outlineDist, shotLocal) : null,
  };

  // Atmosphere
  const atm = shot.atmosphere;
  const atmosphere: EvaluatedAtmosphere = {
    skyTop: sampleVec3Track(atm.skyTop, shotLocal),
    skyBottom: sampleVec3Track(atm.skyBottom, shotLocal),
    sunGlow: sampleNumTrack(atm.sunGlow, shotLocal),
    sunColor: sampleVec3Track(atm.sunColor, shotLocal),
    sunPos: sampleVec3Track(atm.sunPos, shotLocal),
    keyDir: sampleVec3Track(atm.keyDir, shotLocal),
    lightTint: sampleVec3Track(atm.lightTint, shotLocal),
    shadeTint: sampleVec3Track(atm.shadeTint, shotLocal),
    ambientLift: sampleNumTrack(atm.ambientLift, shotLocal),
    fogColor: sampleVec3Track(atm.fogColor, shotLocal),
    fogNear: sampleNumTrack(atm.fogNear, shotLocal),
    fogFar: sampleNumTrack(atm.fogFar, shotLocal),
    fogStrength: sampleNumTrack(atm.fogStrength, shotLocal),
    shadowOpacity: sampleNumTrack(atm.shadowOpacity, shotLocal),
  };

  // Actors
  const actors: EvaluatedActor[] = shot.actors.map((at) => {
    const member = scene.cast.get(at.id)!;
    const gaitSpeed = sampleNumTrack(at.gaitSpeed, shotLocal);
    const gaitPhase = at.gaitPhase + shotLocal * gaitSpeed * Math.PI * 2;
    const gaitAmp = sampleNumTrack(at.gaitAmp, shotLocal);
    const bobAmp = sampleNumTrack(at.bobAmp, shotLocal);
    const bobOffsetY =
      bobAmp > 0
        ? gaitSpeed > 0.05
          ? Math.abs(Math.sin(gaitPhase)) * bobAmp
          : Math.sin(shotLocal * at.bobFreq) * bobAmp
        : 0;
    const waddleAmp = sampleNumTrack(at.waddleAmp, shotLocal);
    const waddleRollRad =
      waddleAmp > 0 ? Math.sin(gaitSpeed > 0.05 ? gaitPhase : shotLocal * at.bobFreq) * waddleAmp * DEG2RAD : 0;
    const vib = sampleNumTrack(at.vibrate, shotLocal);
    const vibrateOffset: Vec3Tuple =
      vib > 0
        ? [
            Math.sin(shotLocal * 58.0) * vib,
            Math.cos(shotLocal * 71.0) * vib * 0.45,
            Math.sin(shotLocal * 43.0) * vib * 0.3,
          ]
        : [0, 0, 0];

    const rotDeg = sampleVec3Track(at.rot, shotLocal);
    const jointsRad = new Map<string, Vec3Tuple>();
    for (const [jid, jTrack] of at.joints) {
      const jd = sampleVec3Track(jTrack, shotLocal);
      jointsRad.set(jid, [jd[0] * DEG2RAD, jd[1] * DEG2RAD, jd[2] * DEG2RAD]);
    }

    return {
      id: at.id,
      beingId: member.beingId,
      visible: at.visible,
      pos: sampleVec3Track(at.at, shotLocal),
      yawRad: sampleNumTrack(at.yaw, shotLocal) * DEG2RAD,
      rotRad: [rotDeg[0] * DEG2RAD, rotDeg[1] * DEG2RAD, rotDeg[2] * DEG2RAD],
      scale: sampleNumTrack(at.scale, shotLocal),
      pose: at.pose,
      gaitSpeed,
      gaitPhase,
      gaitAmp,
      bobOffsetY,
      waddleRollRad,
      vibrateOffset,
      squashY: sampleNumTrack(at.squash, shotLocal),
      expression: at.expression ? sampleStrTrack(at.expression, shotLocal) : null,
      look: sampleVec2Track(at.look, shotLocal),
      blink: clamp01(sampleNumTrack(at.blink, shotLocal)),
      hideJoints: at.hideJoints,
      jointsRad,
      faceOffset: at.faceOffset,
      faceScale: at.faceScale,
    };
  });

  // Props
  const props: EvaluatedProp[] = shot.props.map((pt) => {
    const def = scene.props.get(pt.id)!;
    const rotDeg = sampleVec3Track(pt.rot, shotLocal);
    return {
      id: pt.id,
      kind: def.kind,
      visible: pt.visible,
      pos: sampleVec3Track(pt.at, shotLocal),
      rotRad: [rotDeg[0] * DEG2RAD, rotDeg[1] * DEG2RAD, rotDeg[2] * DEG2RAD],
      scale: sampleVec3Track(pt.scale, shotLocal),
      opacity: clamp01(sampleNumTrack(pt.opacity, shotLocal)),
      attachTo: pt.attachTo,
      attachJoint: pt.attachJoint,
      attachOffset: pt.attachOffset,
      attachRotRad: [
        pt.attachRot[0] * DEG2RAD,
        pt.attachRot[1] * DEG2RAD,
        pt.attachRot[2] * DEG2RAD,
      ],
      params: evalParams(def.params, pt.params, shotLocal),
    };
  });

  // FX overlays
  const flashes: EvaluatedFlash[] = [];
  const pings: EvaluatedPing[] = [];
  let shockLines: EvaluatedShockLines | null = null;
  for (const fx of shot.fx) {
    if (fx.kind === 'flash') {
      const dt = shotLocal - fx.at;
      if (dt >= 0 && dt <= fx.duration) {
        const u = clamp01(dt / fx.duration);
        const factor = fx.rampIn ? Math.pow(u, fx.power) : Math.pow(1 - applyEasing(u, fx.power > 1.5 ? 'ease-out-cubic' : 'linear'), 1);
        const a = fx.alpha * factor;
        if (a > 0.002) flashes.push({ color: fx.color, alpha: a });
      }
    } else if (fx.kind === 'ping') {
      const p = (shotLocal - fx.at) / fx.duration;
      if (p >= 0 && p <= 1.35) {
        pings.push({
          progress: p,
          targetProp: fx.targetProp,
          targetPos: fx.targetPos,
          screenFallback: fx.screenFallback,
          offset: fx.offset,
          r0: fx.r0,
          r1: fx.r1,
          width: fx.width,
          color: fx.color,
          alpha: fx.alpha,
          double: fx.double,
        });
      }
    } else if (fx.kind === 'shock-lines') {
      const a = clamp01(sampleNumTrack(fx.alpha, shotLocal));
      if (a > 0.01) {
        shockLines = { alpha: a, count: fx.count, color: fx.color };
      }
    }
  }

  // Editorial floating caption pill (exact envelope matching tick-video stitch_i2v.py)
  let caption: EvaluatedCaption | null = null;
  if (shot.caption) {
    const rem = shotDuration - shotLocal;
    const opIn = clamp01((shotLocal - shot.caption.inTime) / 0.22);
    const opOut = clamp01((rem - shot.caption.outTime) / 0.20);
    const eIn = applyEasing(opIn, 'ease-out-cubic');
    const eOut = applyEasing(opOut, 'ease-out-cubic');
    const opacity = eIn * eOut;
    if (opacity > 0.005) {
      caption = {
        text: shot.caption.text,
        dot: shot.caption.dot,
        opacity,
        slidePx: (1 - eIn) * 12,
      };
    }
  }

  return {
    sceneId: scene.id,
    time,
    duration: scene.duration,
    shotIndex,
    shot,
    prevShot,
    shotLocal,
    shotDuration,
    xfadeAlpha,
    fadeColor: scene.fadeColor,
    fadeAlpha,
    vignette: shot.endCard ? 0 : scene.vignette,
    camera,
    atmosphere,
    actors,
    props,
    flashes,
    pings,
    shockLines,
    caption,
    endCard: shot.endCard,
  };
}

/** Collects all audio cues whose trigger timestamp lies in `(prevTime, nextTime]` (or `[0, nextTime]` when starting at 0). */
export function collectAudioCuesInRange(
  scene: CompiledScene,
  prevTime: number,
  nextTime: number,
  includeStart = false,
): CompiledAudioCue[] {
  if (nextTime < prevTime) return [];
  const out: CompiledAudioCue[] = [];
  for (const c of scene.cues) {
    if (includeStart ? c.at >= prevTime && c.at <= nextTime : c.at > prevTime && c.at <= nextTime) {
      out.push(c);
    }
  }
  return out;
}
