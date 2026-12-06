/**
 * Says where a film's direction can't be carried out: a hand that falls short
 * of its target or ends up inside something, a framed shot with a wall in the
 * way. An intent that can't be met has to say so, since the nearest thing to
 * it still draws a frame, and a wrong one.
 */
import type { PointSpec, PoseSpec, V3 } from '../ir/direction.ts';
import type { CompiledActorTrack, CompiledScene, CompiledShot } from '../ir/scene-dsl.ts';
import type { CompiledWorld, CompiledWorldBlock } from '../ir/world-dsl.ts';
import { evaluateCutscene } from './cutscene.ts';
import { boundsOf, framedPoints } from './framing.ts';
import { apply, compose, eulerMat, invert, length, sub } from './math3.ts';
import { limbOf } from './posing.ts';
import { bodyFrame, jointFrames, rigOf } from './rig.ts';
import type { Rig } from './rig.ts';
import { evalDistance } from './sdf-eval.ts';
import { Stage } from './stage.ts';
import type { Beings } from './stage.ts';

const SAMPLE_STEP = 0.1; // s
const REACH_TOLERANCE = 0.07; // units a socket may end short of its target
const SUNK_SHARE = 0.6; // of its size: a hand's middle this far under a surface is inside it, not touching

export interface Problem {
  readonly shot: string;
  readonly t: number; // shot-local, where it is worst
  readonly what: string;
  readonly by: number; // units
}

/** Names a pose or framing uses that don't exist. Cheap: worth doing as a film loads. */
export function directionMistakes(scene: CompiledScene, beings: Beings): string[] {
  const out: string[] = [];
  const rigFor = (id: string): Rig | null => {
    const being = beings.get(scene.cast.get(id)?.beingId ?? '');
    return being ? rigOf(being) : null;
  };
  const bone = (rig: Rig, name: string) => rig.joints.has(name) || rig.sockets.has(name) || name === 'root';
  const point = (p: PointSpec, rig: Rig | null, shot: CompiledShot, where: string) => {
    if (p.kind === 'ground') return point(p.under, rig, shot, where);
    if (p.kind === 'here' && !rig) return void out.push(`${where}: a camera has no ground of its own; use (of :who :part) or [x y z]`);
    if (p.kind !== 'bone') return;
    if (p.who === null) {
      if (!rig) out.push(`${where}: a camera has no body of its own; use (of :who :${p.name})`);
      else if (!bone(rig, p.name)) out.push(`${where}: (my :${p.name}) is no joint or socket of theirs`);
      return;
    }
    if (!shot.actors.some((a) => a.id === p.who)) return void out.push(`${where}: (of :${p.who} ...) isn't in this shot`);
    const theirs = rigFor(p.who);
    if (theirs && !bone(theirs, p.name)) out.push(`${where}: :${p.who} has no joint or socket :${p.name}`);
  };
  const pose = (p: PoseSpec, actor: CompiledActorTrack, rig: Rig, shot: CompiledShot, where: string) => {
    if (p.named !== null && !rig.poses.has(p.named)) out.push(`${where}: no pose :${p.named}`);
    for (const j of [...p.angles.keys(), ...p.free.keys()]) if (!rig.joints.has(j)) out.push(`${where}: no joint :${j}`);
    for (const [socket, reach] of p.reaches) {
      const limb = limbOf(rig, socket);
      if (typeof limb === 'string') out.push(`${where}: ${limb}`);
      point(reach.to, rig, shot, `${where} :${socket}`);
      if (reach.elbow) point(reach.elbow, rig, shot, `${where} :${socket} :elbow`);
    }
    if (p.look) {
      if (![...rig.joints.values()].some((j) => j.role === 'head')) out.push(`${where}: has no :head joint to look with`);
      point(p.look, rig, shot, `${where} :look`);
    }
    if (p.pin) {
      if (!bone(rig, p.pin.socket)) out.push(`${where}: no socket :${p.pin.socket} to pin`);
      point(p.pin.to, rig, shot, `${where} :pin`);
    }
  };
  for (const shot of scene.shots) {
    for (const actor of shot.actors) {
      if (!actor.posture) continue;
      const rig = rigFor(actor.id);
      if (!rig) {
        out.push(`shot :${shot.id} :${actor.id}: its being isn't defined`);
        continue;
      }
      for (const key of actor.posture) pose(key.pose, actor, rig, shot, `shot :${shot.id} :${actor.id}`);
    }
    for (const key of shot.camera.framing ?? []) {
      for (const s of key.framing.of) {
        if (s.kind === 'id' && !shot.actors.some((a) => a.id === s.id) && !shot.props.some((p) => p.id === s.id)) {
          out.push(`shot :${shot.id} :camera: :of :${s.id} is neither an actor nor a prop in this shot`);
        }
        if (s.kind === 'point') point(s.point, null, shot, `shot :${shot.id} :camera :of`);
      }
    }
  }
  return [...new Set(out)];
}

/** Whether the straight line from `a` to `b` passes through a box. */
function crosses(block: Extract<CompiledWorldBlock, { kind: 'box' }>, a: V3, b: V3): boolean {
  const into = invert({ m: eulerMat(block.rot[0], block.rot[1], block.rot[2]), p: block.pos });
  const from = apply(into, a);
  const along = sub(apply(into, b), from);
  let enter = 0;
  let leave = 1;
  for (let i = 0; i < 3; i++) {
    const half = block.size[i] / 2;
    if (Math.abs(along[i]) < 1e-9) {
      if (Math.abs(from[i]) > half) return false;
      continue;
    }
    const t0 = (-half - from[i]) / along[i];
    const t1 = (half - from[i]) / along[i];
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
  }
  return enter <= leave;
}

/** Every reach and framed view in a film, tried over its whole length. The worst of each kind per shot. */
export function directionProblems(scene: CompiledScene, beings: Beings, world?: CompiledWorld): Problem[] {
  const worst = new Map<string, Problem>();
  const note = (shot: string, t: number, what: string, by: number) => {
    const key = `${shot}|${what}`;
    if ((worst.get(key)?.by ?? -1) < by) worst.set(key, { shot, t, what, by });
  };
  for (const shot of scene.shots) {
    const posed = shot.actors.filter((a) => a.posture);
    const framed = shot.camera.framing;
    if (posed.length === 0 && !framed) continue;
    const stage = new Stage(scene, shot, beings);
    for (let t = 0; t < shot.to - shot.from; t += SAMPLE_STEP) {
      const frame = evaluateCutscene(scene, shot.from + t, beings);
      for (const act of frame.actors) {
        if (!act.visible || !posed.some((a) => a.id === act.id)) continue;
        for (const r of act.reached) {
          if (r.short > REACH_TOLERANCE) note(shot.id, t, `:${act.id} :${r.socket} falls short of its target`, r.short);
        }
        const body = stage.body(act);
        const frames = jointFrames(body.rig, body.rot);
        const world = bodyFrame(body.rig, act);
        for (const reach of act.reached) {
          const socket = body.rig.sockets.get(reach.socket)!;
          if (socket.r <= 0) continue;
          const at = apply(compose(world, frames.get(socket.joint)!), socket.at);
          const limb = limbOf(body.rig, socket.id);
          if (typeof limb === 'string') continue;
          for (const part of body.rig.parts) {
            if (part.joint === limb.hinge || part.joint === limb.ball) continue;
            const local = sub(apply(invert(compose(world, frames.get(part.joint)!)), at), part.offset);
            if (length(local) > 3) continue;
            const depth = -Math.min(...part.sdf.map((sdf) => evalDistance(sdf, local[0], local[1], local[2])));
            if (depth > socket.r * SUNK_SHARE) note(shot.id, t, `:${act.id} :${socket.id} is inside :${part.id}`, depth);
          }
        }
      }
      if (framed && world) {
        for (const spec of framed[0].framing.of) {
          if (spec.kind !== 'id') continue;
          const act = frame.actors.find((a) => a.id === spec.id);
          if (!act) continue;
          const { lo, hi } = boundsOf(framedPoints(stage.actorShape(act), framed[0].framing.size));
          const middle: V3 = [(lo[0] + hi[0]) / 2, lo[1] + (hi[1] - lo[1]) * 0.75, (lo[2] + hi[2]) / 2];
          for (const block of world.blocks) {
            if (block.kind !== 'box' || block.shadowPlane || !crosses(block, frame.camera.pos, middle)) continue;
            note(shot.id, t, `the view of :${spec.id} is blocked by a box at [${block.pos.map((v) => v.toFixed(2)).join(' ')}]`, 1);
          }
        }
      }
    }
  }
  return [...worst.values()];
}

export const describeProblem = (p: Problem): string => `shot :${p.shot} at ${p.t.toFixed(1)}s: ${p.what} (${p.by.toFixed(2)})`;
