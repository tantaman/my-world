/**
 * Who and what is where at a moment of a shot: actors with their gait and
 * pose worked out, props with their params, and the shapes of both for a
 * camera that frames them.
 */
import type { CompiledBeing } from '../ir/being-ir.ts';
import type { FramingKey, FramingSpec, PointSpec, PostureKey, SubjectSpec, V3 } from '../ir/direction.ts';
import type { CompiledActorTrack, CompiledPropTrack, CompiledScene, CompiledShot, DynamicParamValue, Vec3Tuple } from '../ir/scene-dsl.ts';
import type { PropParamValue } from '../ir/prop-nodes.ts';
import type { EvaluatedActor, EvaluatedProp } from './cutscene.ts';
import { cornersOf, frameCamera } from './framing.ts';
import type { SubjectShape } from './framing.ts';
import { add, apply, compose, eulerMat, lerp, sub } from './math3.ts';
import type { Frame } from './math3.ts';
import { runPose } from './motion.ts';
import { nodePoints } from './prop-bounds.ts';
import { blendPoses, bonePoint, solvePose } from './posing.ts';
import type { Body, OtherBody, Solved } from './posing.ts';
import { bodyFrame, gaitRotation, jointFrames, rigOf } from './rig.ts';
import type { Gait, Stance } from './rig.ts';
import { applyEasing, clamp01, sampleNumTrack, sampleStrTrack, sampleVec2Track, sampleVec3Track } from './tracks.ts';

/** The beings a scene's cast is drawn from: needed for anyone posed by target or framed. */
export type Beings = ReadonlyMap<string, CompiledBeing>;
export const NOBODY: Beings = new Map();

const DEG2RAD = Math.PI / 180;
const DEEPEST_ASKING = 3; // how far one actor aimed at another aimed at another is followed

function evalParams(
  base: ReadonlyMap<string, DynamicParamValue>,
  override: ReadonlyMap<string, DynamicParamValue>,
  localT: number,
): Record<string, PropParamValue> {
  const out: Record<string, PropParamValue> = {};
  const read = (src: ReadonlyMap<string, DynamicParamValue>) => {
    for (const [k, dv] of src) {
      if (dv.ptype === 'bool') out[k] = dv.value;
      else if (dv.ptype === 'num') out[k] = sampleNumTrack(dv.track, localT);
      else if (dv.ptype === 'vec3') out[k] = sampleVec3Track(dv.track, localT);
      else out[k] = sampleStrTrack(dv.track, localT);
    }
  };
  read(base);
  read(override);
  return out;
}

/** The keys either side of a moment, and how far between them it is. */
function between<K extends { readonly t: number; readonly ease: string }>(keys: readonly K[], t: number): [K, K, number] {
  if (t <= keys[0].t) return [keys[0], keys[0], 0];
  for (let i = 1; i < keys.length; i++) {
    if (t < keys[i].t) {
      const u = clamp01((t - keys[i - 1].t) / Math.max(1e-6, keys[i].t - keys[i - 1].t));
      return [keys[i - 1], keys[i], applyEasing(u, keys[i].ease as Parameters<typeof applyEasing>[1])];
    }
  }
  const last = keys[keys.length - 1];
  return [last, last, 0];
}

export interface FramedShot {
  readonly pos: Vec3Tuple;
  readonly look: Vec3Tuple;
  readonly fov: number;
}

export class Stage {
  private readonly scene: CompiledScene;
  private readonly shot: CompiledShot;
  private readonly beings: Beings;

  constructor(scene: CompiledScene, shot: CompiledShot, beings: Beings) {
    this.scene = scene;
    this.shot = shot;
    this.beings = beings;
  }

  being(actorId: string): CompiledBeing {
    const beingId = this.scene.cast.get(actorId)?.beingId;
    const being = beingId ? this.beings.get(beingId) : undefined;
    if (!being) {
      throw new Error(`${this.scene.id}: posing or framing :${actorId} needs its being (${beingId ?? 'not in the cast'}); hand evaluateCutscene the beings`);
    }
    return being;
  }

  private track(actorId: string): CompiledActorTrack {
    const found = this.shot.actors.find((a) => a.id === actorId);
    if (!found) throw new Error(`${this.scene.id} shot :${this.shot.id}: :${actorId} isn't in this shot`);
    return found;
  }

  /** An actor as a body that a rig can be asked about, as it stands this moment. */
  body(act: EvaluatedActor): Body {
    const rig = rigOf(this.being(act.id));
    const rot = new Map<string, V3>();
    const named = act.pose ? rig.poses.get(act.pose) : undefined;
    for (const j of rig.joints.values()) {
      const n = named?.get(j.id);
      rot.set(j.id, act.jointsRad.get(j.id) ?? (n ? [n[0] * DEG2RAD, n[1] * DEG2RAD, n[2] * DEG2RAD] : gaitRotation(j, act)));
    }
    return { rig, stance: act, rot };
  }

  actor(at: CompiledActorTrack, shotLocal: number, asked = 0): EvaluatedActor {
    const member = this.scene.cast.get(at.id)!;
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

    const stance: Stance = {
      pos: sampleVec3Track(at.at, shotLocal),
      yawRad: run ? run.yawRad : sampleNumTrack(at.yaw, shotLocal) * DEG2RAD,
      rotRad: [(rotDeg[0] + (run?.pitchDeg ?? 0)) * DEG2RAD, rotDeg[1] * DEG2RAD, rotDeg[2] * DEG2RAD],
      scale: sampleNumTrack(at.scale, shotLocal),
      bobOffsetY,
      waddleRollRad,
      vibrateOffset,
      squashY: sampleNumTrack(at.squash, shotLocal),
    };
    const gait = { gaitSpeed, gaitPhase, gaitAmp };
    const solved = at.posture ? this.posed(at, member.beingId, stance, gait, jointsRad, shotLocal, asked) : null;

    return {
      id: at.id,
      beingId: member.beingId,
      visible: at.visible,
      ...stance,
      pos: solved ? solved.pos : stance.pos,
      pose: at.pose,
      gaitSpeed,
      gaitPhase,
      gaitAmp,
      expression: at.expression ? sampleStrTrack(at.expression, shotLocal) : null,
      look: sampleVec2Track(at.look, shotLocal),
      blink: clamp01(sampleNumTrack(at.blink, shotLocal)),
      hideJoints: at.hideJoints,
      jointsRad: solved ? solved.rot : jointsRad,
      reached: solved ? solved.reached : [],
      faceOffset: at.faceOffset,
      faceScale: at.faceScale,
    };
  }

  private posed(
    at: CompiledActorTrack,
    beingId: string,
    stance: Stance,
    gait: Gait,
    own: ReadonlyMap<string, V3>,
    shotLocal: number,
    asked: number,
  ): Solved {
    const rig = rigOf(this.being(at.id));
    const rot = new Map<string, V3>();
    for (const j of rig.joints.values()) rot.set(j.id, gaitRotation(j, gait));
    const body: Body = { rig, stance, rot };
    const other: OtherBody = (who, part, off) => {
      if (asked >= DEEPEST_ASKING) throw new Error(`${this.scene.id} shot :${this.shot.id}: poses of :${at.id} and :${who} aim at each other in a circle`);
      const them = this.actor(this.track(who), shotLocal, asked + 1);
      return bonePoint(this.body(them), part, off);
    };
    const [a, b, u] = between<PostureKey>(at.posture!, shotLocal);
    try {
      return a === b ? solvePose(body, a.pose, other, own) : blendPoses(body, a.pose, b.pose, u, other, own);
    } catch (e) {
      throw new Error(`${this.scene.id} shot :${this.shot.id} :${at.id} (${beingId}): ${(e as Error).message}`);
    }
  }

  prop(pt: CompiledPropTrack, shotLocal: number, time: number): EvaluatedProp {
    const def = this.scene.props.get(pt.id)!;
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
  }

  /** The shape of one thing a framing names, as it is at a moment of the shot. */
  private subject(spec: SubjectSpec, t: number): SubjectShape {
    if (spec.kind === 'box') {
      const half: V3 = [spec.size[0] / 2, spec.size[1] / 2, spec.size[2] / 2];
      return { points: cornersOf(add(spec.at, [-half[0], -half[1], -half[2]]), add(spec.at, half)), head: null, facing: 0 };
    }
    if (spec.kind === 'point') return { points: [this.spot(spec.point, t)], head: null, facing: 0 };
    const actor = this.shot.actors.find((a) => a.id === spec.id);
    if (actor) return this.actorShape(this.actor(actor, t));
    const prop = this.shot.props.find((p) => p.id === spec.id);
    if (!prop) throw new Error(`${this.scene.id} shot :${this.shot.id}: :of :${spec.id} is neither an actor nor a prop in this shot`);
    return this.propShape(this.prop(prop, t, this.shot.from + t), t);
  }

  /** A point as a camera can name one: it has no body or ground of its own. */
  private spot(point: PointSpec, t: number): V3 {
    if (point.kind === 'world') return point.at;
    if (point.kind === 'ground') {
      const [x, , z] = this.spot(point.under, t);
      return [x, point.y, z];
    }
    if (point.kind === 'bone' && point.who !== null) return bonePoint(this.body(this.actor(this.track(point.who), t)), point.name, point.off);
    throw new Error(`${this.scene.id} shot :${this.shot.id}: a camera frames (of :who :part) or [x y z], having no body of its own`);
  }

  actorShape(act: EvaluatedActor): SubjectShape {
    const body = this.body(act);
    const frames = jointFrames(body.rig, body.rot);
    const world = bodyFrame(body.rig, act);
    const points: V3[] = [];
    let head: V3[] | null = null;
    for (const part of body.rig.parts) {
      if (act.hideJoints.includes(part.joint)) continue;
      const frame = compose(world, frames.get(part.joint)!);
      const corners = cornersOf(add(part.offset, part.lo), add(part.offset, part.hi)).map((c) => apply(frame, c));
      points.push(...corners);
      if (body.rig.joints.get(part.joint)?.role === 'head') (head ??= []).push(...corners);
    }
    return { points, head, facing: act.yawRad + act.rotRad[1] };
  }

  private propShape(prop: EvaluatedProp, t: number): SubjectShape {
    if (!prop.nodes) {
      throw new Error(`${this.scene.id} shot :${this.shot.id}: can't tell how big :${prop.id} is (${prop.kind} isn't drawn by the scene); frame {:at [x y z] :size [w h d]} instead`);
    }
    let frame: Frame = { m: eulerMat(prop.rotRad[0], prop.rotRad[1], prop.rotRad[2]), p: prop.pos };
    if (prop.attachTo) {
      const holder = this.actor(this.track(prop.attachTo), t);
      const body = this.body(holder);
      const joint = prop.attachJoint ? jointFrames(body.rig, body.rot).get(prop.attachJoint) : undefined;
      const own: Frame = { m: eulerMat(prop.attachRotRad[0], prop.attachRotRad[1], prop.attachRotRad[2]), p: prop.attachOffset };
      frame = compose(bodyFrame(body.rig, holder), joint ? compose(joint, own) : own);
    }
    const s = prop.scale;
    const points = nodePoints(prop.nodes).map((p) => apply(frame, [p[0] * s[0], p[1] * s[1], p[2] * s[2]]));
    if (points.length === 0) throw new Error(`${this.scene.id} shot :${this.shot.id}: :${prop.id} draws nothing at ${t.toFixed(2)}s, so it can't be framed`);
    return { points, head: null, facing: prop.rotRad[1] };
  }

  /**
   * The camera a framing asks for at one of its keys. One that follows an
   * actor is given relative to where that actor stood when it was set up.
   */
  private placed(framing: FramingSpec, keyT: number, keys: number, follow: CompiledActorTrack | null): FramedShot {
    const length = this.shot.to - this.shot.from;
    // A lone framing is set up on the middle of the shot; keyed ones each on their own moment.
    const when = Math.max(0, Math.min(length, framing.when ?? (keys === 1 ? length / 2 : keyT)));
    const set = frameCamera(framing, framing.of.map((s) => this.subject(s, when)));
    if (!follow) return set;
    const from = sampleVec3Track(follow.at, when);
    return { pos: sub(set.pos, from), look: sub(set.look, from), fov: set.fov };
  }

  framedCamera(keys: readonly FramingKey[], t: number, follow: CompiledActorTrack | null): FramedShot {
    const [a, b, u] = between(keys, t);
    const pa = this.placed(a.framing, a.t, keys.length, follow);
    if (a === b) return pa;
    const pb = this.placed(b.framing, b.t, keys.length, follow);
    return { pos: lerp(pa.pos, pb.pos, u), look: lerp(pa.look, pb.look, u), fov: pa.fov + (pb.fov - pa.fov) * u };
  }
}
