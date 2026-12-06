import type {
  CompiledAudioCue,
  CompiledEndCard,
  CompiledScene,
  CompiledShot,
  DynamicParamValue,
  Vec2Tuple,
  Vec3Tuple,
} from '../ir/scene-dsl.ts';
import type { PropNode, PropParamValue } from '../ir/prop-nodes.ts';
import { evaluateHud } from './hud.ts';
import type { EvaluatedHud } from './hud.ts';
import { runPose } from './motion.ts';
import { evaluateBubbles } from './bubbles.ts';
import type { EvaluatedBubble } from './bubbles.ts';
import { applyEasing, clamp01, sampleNumTrack, sampleStrTrack, sampleVec2Track, sampleVec3Track } from './tracks.ts';

export { applyEasing, sampleNumTrack, sampleStrTrack, sampleVec2Track, sampleVec3Track };

export type EvaluatedParam = PropParamValue;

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
  readonly nodes: readonly PropNode[] | null; // what a drawn prop is made of at this moment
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
  readonly bubbles: readonly EvaluatedBubble[];
  readonly endCard: CompiledEndCard | null;
  readonly hud: EvaluatedHud | null;
}

const DEG2RAD = Math.PI / 180;

const STRESS_HANDHELD = 0.045; // units of wobble the camera picks up at full stress

/** Slow, uneven wobble of a camera held by someone hurrying to keep up. */
function handheldNoise(time: number, seed: number): number {
  return (
    Math.sin(time * 7.3 + seed) * 0.55 + Math.sin(time * 12.9 + seed * 2.7) * 0.3 + Math.sin(time * 21.7 + seed * 5.1) * 0.15
  );
}

function evaluateCamera(shot: CompiledShot, shotLocal: number, time: number, stress: number): EvaluatedCamera {
  const cam = shot.camera;
  const shakeAmp = sampleNumTrack(cam.shakeAmp, shotLocal);
  const f = cam.shakeFreq;
  let pos = sampleVec3Track(cam.pos, shotLocal);
  let look = sampleVec3Track(cam.look, shotLocal);
  const followed = cam.follow ? shot.actors.find((a) => a.id === cam.follow) : undefined;
  if (followed) {
    // The body trails further behind than the eye, as an operator does.
    const body = sampleVec3Track(followed.at, Math.max(0, shotLocal - cam.followLag));
    const eye = sampleVec3Track(followed.at, Math.max(0, shotLocal - cam.followLag * 0.5));
    pos = [pos[0] + body[0], pos[1] + body[1], pos[2] + body[2]];
    look = [look[0] + eye[0], look[1] + eye[1], look[2] + eye[2]];
  }
  const held = shot.endCard ? 0 : sampleNumTrack(cam.handheld, shotLocal) + stress * stress * STRESS_HANDHELD;
  if (held > 0) {
    pos = [pos[0] + handheldNoise(time, 0.4) * held, pos[1] + handheldNoise(time, 1.9) * held * 0.8, pos[2]];
    look = [look[0] + handheldNoise(time, 3.3) * held * 1.3, look[1] + handheldNoise(time, 4.8) * held, look[2]];
  }
  return {
    pos,
    look,
    fov: sampleNumTrack(cam.fov, shotLocal),
    rollDeg: sampleNumTrack(cam.roll, shotLocal) + (held > 0 ? handheldNoise(time, 6.2) * held * 9 : 0),
    shakeX: shakeAmp > 0 ? Math.sin(shotLocal * f * 1.13) * shakeAmp : 0,
    shakeY: shakeAmp > 0 ? Math.cos(shotLocal * f * 1.47) * shakeAmp * 0.72 : 0,
    outlineDist: cam.outlineDist ? sampleNumTrack(cam.outlineDist, shotLocal) : null,
  };
}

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

/** The caption pill: one timed on the scene's clock if there is one, or the shot's own. */
function evaluateCaption(
  scene: CompiledScene,
  shot: CompiledShot,
  time: number,
  shotLocal: number,
  shotDuration: number,
): EvaluatedCaption | null {
  let text: string;
  let dot: boolean;
  let since: number;
  let left: number;
  const spanning = scene.captions.find((c) => time >= c.from && time < c.to);
  if (spanning) {
    ({ text, dot } = spanning);
    since = time - spanning.from;
    left = spanning.to - time;
  } else if (shot.caption) {
    ({ text, dot } = shot.caption);
    since = shotLocal - shot.caption.inTime;
    left = shotDuration - shotLocal - shot.caption.outTime;
  } else {
    return null;
  }
  const eIn = applyEasing(clamp01(since / 0.22), 'ease-out-cubic');
  const eOut = applyEasing(clamp01(left / 0.2), 'ease-out-cubic');
  const opacity = eIn * eOut;
  return opacity > 0.005 ? { text, dot, opacity, slidePx: (1 - eIn) * 12 } : null;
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

  const hud = scene.hud ? evaluateHud(scene, time, shot, prevShot, shotLocal) : null;
  const camera = evaluateCamera(shot, shotLocal, time, hud?.stress ?? 0);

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
    const run = at.run ? runPose(at, shotLocal) : null;
    const gaitSpeed = run ? (run.weight > 0.02 ? run.speed / at.stride : 0) : sampleNumTrack(at.gaitSpeed, shotLocal);
    const gaitPhase = run ? run.phase : at.gaitPhase + shotLocal * gaitSpeed * Math.PI * 2;
    const gaitAmp = run ? run.amp : sampleNumTrack(at.gaitAmp, shotLocal);
    const bobAmp = sampleNumTrack(at.bobAmp, shotLocal);
    const bobOffsetY = run
      ? run.bob
      : bobAmp > 0
        ? gaitSpeed > 0.05
          ? Math.abs(Math.sin(gaitPhase)) * bobAmp
          : Math.sin(shotLocal * at.bobFreq) * bobAmp
        : 0;
    const waddleAmp = sampleNumTrack(at.waddleAmp, shotLocal);
    const waddleRollRad = run
      ? run.waddleDeg * DEG2RAD
      : waddleAmp > 0
        ? Math.sin(gaitSpeed > 0.05 ? gaitPhase : shotLocal * at.bobFreq) * waddleAmp * DEG2RAD
        : 0;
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
      yawRad: run ? run.yawRad : sampleNumTrack(at.yaw, shotLocal) * DEG2RAD,
      rotRad: [(rotDeg[0] + (run?.pitchDeg ?? 0)) * DEG2RAD, rotDeg[1] * DEG2RAD, rotDeg[2] * DEG2RAD],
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
    const opacity = clamp01(sampleNumTrack(pt.opacity, shotLocal));
    const params = evalParams(def.params, pt.params, shotLocal);
    const nodes =
      def.draw && pt.visible && opacity > 0.005 ? def.draw({ ...params, time, local: shotLocal, opacity }) : null;
    return {
      id: pt.id,
      kind: def.kind,
      nodes,
      visible: pt.visible,
      pos: sampleVec3Track(pt.at, shotLocal),
      rotRad: [rotDeg[0] * DEG2RAD, rotDeg[1] * DEG2RAD, rotDeg[2] * DEG2RAD],
      scale: sampleVec3Track(pt.scale, shotLocal),
      opacity,
      attachTo: pt.attachTo,
      attachJoint: pt.attachJoint,
      attachOffset: pt.attachOffset,
      attachRotRad: [
        pt.attachRot[0] * DEG2RAD,
        pt.attachRot[1] * DEG2RAD,
        pt.attachRot[2] * DEG2RAD,
      ],
      params,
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

  const caption = evaluateCaption(scene, shot, time, shotLocal, shotDuration);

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
    bubbles: evaluateBubbles(scene, time),
    endCard: shot.endCard,
    hud,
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
