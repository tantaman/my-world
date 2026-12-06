/**
 * Works a pose that names targets ("hands to the face, elbows on the knees,
 * feet on the floor") into joint rotations. Limbs are a ball joint over a
 * hinge, solved exactly, so a hinge never bends backwards; what can't be
 * reached is reported, not faked. Everything is a pure function of the frame.
 */
import type { PointSpec, PoseSpec, ReachSpec, V3 } from '../ir/direction.ts';
import { add, apply, compose, cross, dot, invert, length, lerp, matEuler, mulMat, normalize, scale, slerpEuler, sub, turn as applyTurn } from './math3.ts';
import type { Frame, Mat } from './math3.ts';
import { bodyFrame, groundFrame, jointFrames } from './rig.ts';
import type { Rig, RigSocket, Stance } from './rig.ts';

const DEG = Math.PI / 180;
const HEAD_TURN = 75 * DEG; // as far as a head turns to look
const HEAD_TIP = 45 * DEG; // and tips
const ELBOW_WEIGHT = 0.3; // how much an elbow's resting place counts against a hand's target
const MIDDLE_WEIGHT = 1e-4; // a leaning joint with nothing to decide it settles mid-range
const SEARCH_STOP = 0.2 * DEG;

/** Someone else's body, for a pose aimed at it. */
export type OtherBody = (who: string, part: string, off: V3) => V3;

export interface Body {
  readonly rig: Rig;
  readonly stance: Stance; // pos here is where the actor was put, before any pinning
  readonly rot: ReadonlyMap<string, V3>; // radians, every joint
}

export interface Reached {
  readonly socket: string;
  readonly short: number; // how far the socket ended from its target, world units
  readonly elbow: number | null; // and the middle joint from its resting place
}

export interface Solved {
  readonly pos: V3;
  readonly rot: Map<string, V3>;
  readonly reached: readonly Reached[];
}

/** A socket and the two joints that carry it: the hinge it hangs from and the ball joint above that. */
export function limbOf(rig: Rig, socket: string): { socket: RigSocket; hinge: string; ball: string } | string {
  const s = rig.sockets.get(socket);
  if (!s) return `there is no socket :${socket}`;
  const hinge = rig.joints.get(s.joint);
  if (!hinge || !hinge.bend) return `:${socket} can't be reached with: the joint it's on has no :bend`;
  const ball = rig.joints.get(hinge.parent);
  if (!ball) return `:${socket} can't be reached with: there's no joint above its hinge`;
  return { socket: s, hinge: hinge.id, ball: ball.id };
}

/** Where a joint or socket is in the world, with an offset in its own frame. */
export function bonePoint(body: Body, name: string, off: V3, frames = jointFrames(body.rig, body.rot)): V3 {
  const socket = body.rig.sockets.get(name);
  const joint = socket ? socket.joint : name === 'root' ? '' : name;
  const frame = frames.get(joint);
  if (!frame) throw new Error(`no joint or socket :${name}`);
  return apply(bodyFrame(body.rig, body.stance), apply(frame, socket ? add(socket.at, off) : off));
}

export function pointAt(body: Body, spec: PointSpec, other: OtherBody, frames?: Map<string, Frame>): V3 {
  if (spec.kind === 'world') return spec.at;
  if (spec.kind === 'here') return apply(groundFrame(body.stance), spec.off);
  if (spec.kind === 'ground') {
    const p = pointAt(body, spec.under, other, frames);
    return [p[0], spec.y, p[2]];
  }
  if (spec.who !== null) return other(spec.who, spec.name, spec.off);
  return bonePoint(body, spec.name, spec.off, frames);
}

/** An orthonormal basis, as columns, from a main direction and one that leans off it. */
function basis(main: V3, lean: V3): Mat {
  const a = normalize(main);
  const b = normalize(sub(lean, scale(a, dot(lean, a))), normalize(cross(a, [1, 0, 0]), [0, 1, 0]));
  const c = cross(a, b);
  return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
}

const transpose = (m: Mat): Mat => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/** A frame's turning alone, its scale and squash taken out. */
function rotationOf(m: Mat): Mat {
  const x = normalize([m[0], m[3], m[6]]);
  const y = normalize(sub([m[1], m[4], m[7]], scale(x, dot(x, [m[1], m[4], m[7]]))));
  const z = cross(x, y);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Turns the ball joint and hinge so the socket is on `target`, the hinge nearest `pole`. */
function solveLimb(body: Body, rot: Map<string, V3>, socketName: string, target: V3, pole: V3 | null, pos: V3): Reached {
  const limb = limbOf(body.rig, socketName);
  if (typeof limb === 'string') throw new Error(limb);
  const hinge = body.rig.joints.get(limb.hinge)!;
  const ball = body.rig.joints.get(limb.ball)!;
  const placed: Body = { ...body, stance: { ...body.stance, pos }, rot };
  const frames = jointFrames(body.rig, rot);
  const world = bodyFrame(body.rig, placed.stance);
  const into = invert(compose(world, frames.get(ball.parent)!)); // into the space the ball joint sits in
  const goal = sub(apply(into, target), ball.offset);
  const a = hinge.offset; // ball -> hinge
  const b = limb.socket.at; // hinge -> socket

  // The hinge: how far it must close for the socket to be that far from the ball joint.
  const lo = hinge.bend![0] * DEG;
  const hi = hinge.bend![1] * DEG;
  const A = a[1] * b[1] + a[2] * b[2];
  const B = a[2] * b[1] - a[1] * b[2];
  const C = (dot(goal, goal) - dot(a, a) - dot(b, b)) / 2 - a[0] * b[0];
  const R = Math.hypot(A, B);
  const mid = Math.atan2(B, A);
  const spread = Math.acos(Math.max(-1, Math.min(1, C / (R || 1e-9))));
  const miss = (t: number) => (t < lo ? lo - t : t > hi ? t - hi : 0);
  const angle = [wrap(mid + spread), wrap(mid - spread)].sort((x, y) => miss(x) - miss(y))[0];
  const bent = Math.max(lo, Math.min(hi, angle));
  const bentB: V3 = [b[0], b[1] * Math.cos(bent) - b[2] * Math.sin(bent), b[1] * Math.sin(bent) + b[2] * Math.cos(bent)];
  const end = add(a, bentB); // the socket, from the ball joint, before the ball joint turns

  // The ball joint: swing the bent limb onto the target, rolled so the hinge lies toward the pole.
  const way = normalize(goal, [0, -1, 0]);
  const reach = length(end);
  const la = length(a);
  const along = reach > 1e-6 ? (la * la + reach * reach - length(bentB) ** 2) / (2 * reach) : 0;
  const out = Math.sqrt(Math.max(0, la * la - along * along));
  const side = ball.offset[0] >= 0 ? 1 : -1;
  const rest: V3 = ball.role === 'leg' ? [side * 0.1, 0, 1] : [side * 0.6, -0.7, -0.4];
  const hint = pole ? sub(sub(apply(into, pole), ball.offset), scale(way, along)) : rest;
  const radial = normalize(sub(hint, scale(way, dot(hint, way))), normalize(cross(way, [1, 0, 0]), [0, 0, 1]));
  const elbow = add(scale(way, along), scale(radial, out));
  const turned = mulMat(basis(scale(way, reach), elbow), transpose(basis(end, a)));

  rot.set(ball.id, matEuler(turned));
  rot.set(hinge.id, [bent, 0, 0]);
  const after = jointFrames(body.rig, rot);
  return {
    socket: socketName,
    short: length(sub(bonePoint(placed, socketName, [0, 0, 0], after), target)),
    elbow: pole ? length(sub(bonePoint(placed, hinge.id, [0, 0, 0], after), pole)) : null,
  };
}

/**
 * Turns the head to a point, as far as a neck goes toward it, and keeps it
 * level: turning in a leaning chest's own frame would cock it to one side.
 */
function lookAt(body: Body, rot: Map<string, V3>, target: V3, pos: V3): void {
  const head = [...body.rig.joints.values()].find((j) => j.role === 'head');
  if (!head) throw new Error('has no joint with :role :head to look with');
  const eyes = body.rig.sockets.get('face');
  const lift: V3 = eyes && eyes.joint === head.id ? [0, eyes.at[1], 0] : [0, 0, 0];
  const frames = jointFrames(body.rig, rot);
  const parent = compose(bodyFrame(body.rig, { ...body.stance, pos }), frames.get(head.parent)!);
  const held = rotationOf(parent.m);
  const to = sub(target, apply(parent, add(head.offset, lift)));
  const chest = applyTurn(held, [0, 0, 1]);
  const heading = Math.hypot(chest[0], chest[2]) > 0.3 ? Math.atan2(chest[0], chest[2]) : body.stance.yawRad + body.stance.rotRad[1];
  const turn = heading + Math.max(-HEAD_TURN, Math.min(HEAD_TURN, wrap(Math.atan2(to[0], to[2]) - heading)));
  const drop = Math.max(-HEAD_TIP, Math.min(HEAD_TIP, Math.atan2(-to[1], Math.hypot(to[0], to[2]))));
  const forward: V3 = [Math.sin(turn) * Math.cos(drop), -Math.sin(drop), Math.cos(turn) * Math.cos(drop)];
  const right = normalize(cross([0, 1, 0], forward), [1, 0, 0]);
  const up = cross(forward, right);
  const level: Mat = [right[0], up[0], forward[0], right[1], up[1], forward[1], right[2], up[2], forward[2]];
  rot.set(head.id, matEuler(mulMat(transpose(held), level)));
}

interface Aims {
  readonly pin: { socket: string; to: (b: Body) => V3 } | null;
  readonly look: ((b: Body, frames: Map<string, Frame>) => V3) | null;
  readonly limbs: readonly { socket: string; to: (b: Body, frames: Map<string, Frame>) => V3; pole: ((b: Body, frames: Map<string, Frame>) => V3) | null }[];
}

/** Moves the body onto its pin, then aims head and limbs, nearest the root first. */
function settle(body: Body, rot: Map<string, V3>, aims: Aims): Solved {
  let pos = body.stance.pos;
  if (aims.pin) {
    const now = bonePoint({ ...body, rot }, aims.pin.socket, [0, 0, 0]);
    pos = add(pos, sub(aims.pin.to(body), now));
  }
  const headDepth = [...body.rig.joints.values()].find((j) => j.role === 'head')?.depth ?? 99;
  const depthOf = (socket: string) => {
    const limb = limbOf(body.rig, socket);
    return typeof limb === 'string' ? 0 : body.rig.joints.get(limb.ball)!.depth;
  };
  const steps: { depth: number; run: () => Reached | null }[] = aims.limbs.map((l) => ({
    depth: depthOf(l.socket),
    run: () => {
      const here: Body = { ...body, stance: { ...body.stance, pos }, rot };
      const frames = jointFrames(body.rig, rot);
      // A point of one's own is found on the moved body; a spot on the ground stays put.
      return solveLimb(body, rot, l.socket, l.to(here, frames), l.pole ? l.pole(here, frames) : null, pos);
    },
  }));
  if (aims.look) {
    steps.push({
      depth: headDepth - 0.5,
      run: () => {
        const here: Body = { ...body, stance: { ...body.stance, pos }, rot };
        lookAt(body, rot, aims.look!(here, jointFrames(body.rig, rot)), pos);
        return null;
      },
    });
  }
  steps.sort((a, b) => a.depth - b.depth);
  const reached: Reached[] = [];
  for (const step of steps) {
    const r = step.run();
    if (r) reached.push(r);
  }
  return { pos, rot, reached };
}

function aimsOf(pose: PoseSpec, other: OtherBody): Aims {
  const aim = (spec: PointSpec) => (b: Body, frames?: Map<string, Frame>) => pointAt(b, spec, other, frames);
  return {
    pin: pose.pin ? { socket: pose.pin.socket, to: aim(pose.pin.to) } : null,
    look: pose.look ? aim(pose.look) : null,
    limbs: [...pose.reaches].map(([socket, r]) => ({ socket, to: aim(r.to), pole: r.elbow ? aim(r.elbow) : null })),
  };
}

/** One pose on a body: its angles, then whatever leaning it's allowed, then its targets. */
export function solvePose(body: Body, pose: PoseSpec, other: OtherBody, fixed: ReadonlyMap<string, V3> = new Map()): Solved {
  const base = new Map(body.rot);
  const degrees = (v: V3): V3 => [v[0] * DEG, v[1] * DEG, v[2] * DEG];
  if (pose.named) for (const [j, v] of body.rig.poses.get(pose.named)!) base.set(j, degrees(v));
  for (const [j, v] of pose.angles) base.set(j, degrees(v));
  for (const [j, v] of fixed) base.set(j, v); // the actor's own :joints tracks
  const aims = aimsOf(pose, other);
  const free = [...pose.free];
  const values = free.map(([, [lo, hi]]) => ((lo + hi) / 2) * DEG);
  const attempt = (v: readonly number[]): Solved => {
    const rot = new Map(base);
    free.forEach(([j], i) => rot.set(j, [v[i], rot.get(j)?.[1] ?? 0, rot.get(j)?.[2] ?? 0]));
    return settle(body, rot, aims);
  };
  if (free.length === 0) return attempt(values);
  const cost = (v: readonly number[]): number => {
    const s = attempt(v);
    let sum = 0;
    for (const r of s.reached) sum += r.short ** 2 + ELBOW_WEIGHT * (r.elbow ?? 0) ** 2;
    free.forEach(([, [lo, hi]], i) => (sum += MIDDLE_WEIGHT * ((v[i] - ((lo + hi) / 2) * DEG) / ((hi - lo) * DEG)) ** 2));
    return sum;
  };
  // The same search from the same start every time, so a frame always comes out the same.
  let best = cost(values);
  for (let step = 12 * DEG; step > SEARCH_STOP; ) {
    let moved = false;
    free.forEach(([, [lo, hi]], i) => {
      for (const dir of [1, -1]) {
        const next = values.slice();
        next[i] = Math.max(lo * DEG, Math.min(hi * DEG, next[i] + dir * step));
        const c = cost(next);
        if (c < best - 1e-12) {
          best = c;
          values[i] = next[i];
          moved = true;
          break;
        }
      }
    });
    if (!moved) step /= 2;
  }
  return attempt(values);
}

/**
 * Part way from one pose to the next. Joints turn the short way round; a limb
 * both poses aim keeps hold, its target travelling from the one to the other,
 * so a hand stays on a face or a foot on the floor while the body moves.
 */
export function blendPoses(body: Body, a: PoseSpec, b: PoseSpec, u: number, other: OtherBody, fixed: ReadonlyMap<string, V3> = new Map()): Solved {
  if (u <= 0) return solvePose(body, a, other, fixed);
  if (u >= 1) return solvePose(body, b, other, fixed);
  const sa = solvePose(body, a, other, fixed);
  const sb = solvePose(body, b, other, fixed);
  const rot = new Map<string, V3>();
  for (const id of body.rig.joints.keys()) rot.set(id, slerpEuler(sa.rot.get(id) ?? [0, 0, 0], sb.rot.get(id) ?? [0, 0, 0], u));
  const pos = lerp(sa.pos, sb.pos, u);
  const mix = (x: PointSpec, y: PointSpec) => (here: Body, frames?: Map<string, Frame>): V3 => {
    // Both on the same part: travel across that part, wherever it is by now.
    if (x.kind === 'bone' && y.kind === 'bone' && x.who === y.who && x.name === y.name) {
      return pointAt(here, { ...x, off: lerp(x.off, y.off, u) }, other, frames);
    }
    return lerp(pointAt(here, x, other, frames), pointAt(here, y, other, frames), u);
  };
  const limbs: Aims['limbs'][number][] = [];
  for (const [socket, ra] of a.reaches) {
    const rb: ReachSpec | undefined = b.reaches.get(socket);
    if (!rb) continue;
    // An end with no say about its elbow keeps it where that pose had it.
    const restOf = (solved: Solved): PointSpec => {
      const limb = limbOf(body.rig, socket) as Exclude<ReturnType<typeof limbOf>, string>;
      return { kind: 'world', at: bonePoint({ rig: body.rig, stance: { ...body.stance, pos: solved.pos }, rot: solved.rot }, limb.hinge, [0, 0, 0]) };
    };
    const pole = ra.elbow || rb.elbow ? mix(ra.elbow ?? restOf(sa), rb.elbow ?? restOf(sb)) : null;
    limbs.push({ socket, to: mix(ra.to, rb.to), pole });
  }
  const look = a.look && b.look ? mix(a.look, b.look) : null;
  const held = settle({ ...body, stance: { ...body.stance, pos } }, rot, { pin: null, look, limbs });
  return { pos: held.pos, rot: held.rot, reached: held.reached };
}

