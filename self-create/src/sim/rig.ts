/**
 * A being's skeleton as numbers: where its joints and sockets are for a given
 * set of joint rotations, how it swings them when it walks, and where all that
 * lands in the world. It follows the same chain the stage builds, so a point
 * worked out here is where it's drawn.
 */
import type { CompiledBeing, CompiledRigPart } from '../ir/being-ir.ts';
import type { CompiledSdf } from '../ir/sdf-compiler.ts';
import type { V3 } from '../ir/direction.ts';
import { meshSdfParts } from './surface-nets.ts';
import { compose, eulerMat, IDENTITY } from './math3.ts';
import type { Frame } from './math3.ts';

const MESH_RESOLUTION = 44; // as the stage meshes a being, so its feet are found at the same height

export interface RigJoint {
  readonly id: string;
  readonly parent: string; // '' is the body's root
  readonly offset: V3; // from the parent joint, in its frame
  readonly role: string | null;
  readonly phase: number;
  readonly bend: readonly [number, number] | null; // degrees about X
  readonly depth: number;
}

export interface RigSocket {
  readonly id: string;
  readonly joint: string;
  readonly at: V3; // in its joint's frame
  readonly r: number;
}

export interface RigPart {
  readonly id: string;
  readonly joint: string;
  readonly offset: V3;
  readonly sdf: readonly CompiledSdf[];
  readonly lo: V3; // box round the meshed part, in its own frame
  readonly hi: V3;
}

export interface Rig {
  readonly joints: ReadonlyMap<string, RigJoint>; // parents before children
  readonly sockets: ReadonlyMap<string, RigSocket>;
  readonly parts: readonly RigPart[];
  readonly groundOffset: number; // what lifts the lowest point to the actor's feet
  readonly poses: ReadonlyMap<string, ReadonlyMap<string, V3>>;
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const rigs = new WeakMap<CompiledBeing, Rig>();

export function rigOf(being: CompiledBeing): Rig {
  const known = rigs.get(being);
  if (known) return known;
  const joints = new Map<string, RigJoint>();
  const sockets = new Map<string, RigSocket>();
  const parts: RigPart[] = [];
  let minY = Infinity;
  const walk = (part: CompiledRigPart, joint: string, depth: number, height: number) => {
    const offset = part.offset as V3;
    for (const s of part.sockets) sockets.set(s.id, { id: s.id, joint, at: add(offset, s.at as V3), r: s.r });
    if (part.sdfParts.length > 0) {
      const lo: [number, number, number] = [Infinity, Infinity, Infinity];
      const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      for (const mesh of meshSdfParts(part.sdfParts, { resolution: MESH_RESOLUTION })) {
        if (mesh.vertexCount === 0) continue;
        for (let i = 0; i < 3; i++) {
          lo[i] = Math.min(lo[i], mesh.bounds[i]);
          hi[i] = Math.max(hi[i], mesh.bounds[i + 3]);
        }
      }
      if (lo[0] <= hi[0]) {
        parts.push({ id: part.id, joint, offset, sdf: part.sdfParts, lo, hi });
        minY = Math.min(minY, height + offset[1] + lo[1]);
      }
    }
    for (const j of part.joints) {
      const from = add(offset, j.at as V3);
      joints.set(j.id, { id: j.id, parent: joint, offset: from, role: j.role, phase: j.phase, bend: j.bend, depth: depth + 1 });
      walk(j.child, j.id, depth + 1, height + from[1]);
    }
  };
  walk(being.body, '', 0, 0);
  const poses = new Map<string, ReadonlyMap<string, V3>>();
  for (const [id, pose] of being.poses) poses.set(id, pose as ReadonlyMap<string, V3>);
  const rig: Rig = { joints, sockets, parts, groundOffset: Number.isFinite(minY) ? -minY : 0.5, poses };
  rigs.set(being, rig);
  return rig;
}

export interface Gait {
  readonly gaitSpeed: number;
  readonly gaitPhase: number;
  readonly gaitAmp: number;
}

const LEG_SWING = 0.68; // radians at full stride
const ARM_SWING = 0.52;
const FEELER_SWING = 0.14;

/** What a joint does on its own while its owner walks; zero for one standing still. */
export function gaitRotation(joint: { readonly role: string | null; readonly phase: number }, gait: Gait): V3 {
  if (Math.abs(gait.gaitSpeed) <= 0.02) return [0, 0, 0];
  const ph = gait.gaitPhase + joint.phase * Math.PI * 2;
  if (joint.role === 'leg') return [Math.sin(ph) * LEG_SWING * gait.gaitAmp, 0, 0];
  if (joint.role === 'arm-left' || joint.role === 'arm-right' || joint.role === 'arm') {
    return [Math.sin(ph + Math.PI) * ARM_SWING * gait.gaitAmp, 0, 0];
  }
  if (joint.role === 'antenna' || joint.role === 'ear') return [0, 0, Math.sin(ph * 1.5) * FEELER_SWING * gait.gaitAmp];
  return [0, 0, 0];
}

/** Every joint's frame in the body's own space, for rotations in radians (a joint left out is at rest). */
export function jointFrames(rig: Rig, rot: ReadonlyMap<string, V3>): Map<string, Frame> {
  const frames = new Map<string, Frame>([['', IDENTITY]]);
  for (const j of rig.joints.values()) {
    const r = rot.get(j.id) ?? [0, 0, 0];
    frames.set(j.id, compose(frames.get(j.parent)!, { m: eulerMat(r[0], r[1], r[2]), p: j.offset }));
  }
  return frames;
}

/** How an actor stands in the world this frame. */
export interface Stance {
  readonly pos: V3;
  readonly yawRad: number;
  readonly rotRad: V3;
  readonly scale: number;
  readonly bobOffsetY: number;
  readonly waddleRollRad: number;
  readonly vibrateOffset: V3;
  readonly squashY: number;
}

/** The actor's patch of ground: where it is and which way it's headed, before the body leans or turns. */
export function groundFrame(s: Stance): Frame {
  const c = Math.cos(s.yawRad) * s.scale;
  const n = Math.sin(s.yawRad) * s.scale;
  return { m: [c, 0, n, 0, s.scale, 0, -n, 0, c], p: add(s.pos, s.vibrateOffset) };
}

/** The body's own space, in the world. */
export function bodyFrame(rig: Rig, s: Stance): Frame {
  const sy = Math.max(0.55, Math.min(1.45, s.squashY));
  const sxz = 1 / Math.sqrt(sy);
  const m = eulerMat(s.rotRad[0], s.rotRad[1], s.rotRad[2] + s.waddleRollRad);
  const squashed = [m[0] * sxz, m[1] * sy, m[2] * sxz, m[3] * sxz, m[4] * sy, m[5] * sxz, m[6] * sxz, m[7] * sy, m[8] * sxz] as const;
  return compose(groundFrame(s), { m: squashed, p: [0, rig.groundOffset + s.bobOffsetY, 0] });
}
