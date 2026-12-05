/**
 * Running, worked out from where an actor is keyframed to be: which way it
 * faces, how its legs cycle, how it leans into a sprint and back into a skid.
 * Everything is a pure function of shot-local time, so any frame can be
 * rendered on its own and the soundtrack can find the same footfalls.
 */
import type { CompiledActorTrack } from '../ir/scene-dsl.ts';
import { sampleNumTrack, sampleVec3Track } from './tracks.ts';

const VELOCITY_HALF_WINDOW = 0.1; // s; also what smooths a turn
const ACCEL_HALF_WINDOW = 0.12; // s
const DISTANCE_STEP = 1 / 50; // s
const STILL_SPEED = 0.25; // units/s: below this it's standing
const RUNNING_SPEED = 1.6; // units/s: above this it's fully in its gait
const FULL_STRIDE_SPEED = 3.4; // units/s at which the legs swing fully
const RUN_BOB = 0.13; // units
const RUN_WADDLE = 7; // degrees
const LEAN_PER_SPEED = 2.6; // degrees per unit/s
const LEAN_PER_ACCEL = 0.62; // degrees per unit/s²
const FOOTFALL_STEP = 1 / 96; // s

export interface RunPose {
  readonly speed: number; // units/s over the ground
  readonly weight: number; // 0 standing .. 1 running
  readonly yawRad: number;
  readonly pitchDeg: number; // forward lean, negative when braking
  readonly phase: number; // radians through the gait
  readonly amp: number; // leg swing, 1 = full
  readonly bob: number; // units
  readonly waddleDeg: number;
}

function smooth01(a: number, b: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

function velocityAt(track: CompiledActorTrack, t: number): [number, number] {
  // The window stays inside the shot's start, or a run that opens a shot reads as half speed.
  const t0 = Math.max(0, t - VELOCITY_HALF_WINDOW);
  const t1 = t0 + VELOCITY_HALF_WINDOW * 2;
  const a = sampleVec3Track(track.at, t0);
  const b = sampleVec3Track(track.at, t1);
  return [(b[0] - a[0]) / (t1 - t0), (b[2] - a[2]) / (t1 - t0)];
}

function speedAt(track: CompiledActorTrack, t: number): number {
  const [vx, vz] = velocityAt(track, t);
  return Math.hypot(vx, vz);
}

function distanceTo(track: CompiledActorTrack, t: number): number {
  let d = 0;
  let prev = sampleVec3Track(track.at, 0);
  const n = Math.ceil(t / DISTANCE_STEP);
  for (let i = 1; i <= n; i++) {
    const p = sampleVec3Track(track.at, Math.min(t, i * DISTANCE_STEP));
    d += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
    prev = p;
  }
  return d;
}

function lerpAngle(a: number, b: number, u: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * u;
}

export function runPose(track: CompiledActorTrack, t: number): RunPose {
  const [vx, vz] = velocityAt(track, t);
  const speed = Math.hypot(vx, vz);
  const weight = smooth01(STILL_SPEED, RUNNING_SPEED, speed);
  const stillYaw = (sampleNumTrack(track.yaw, t) * Math.PI) / 180;
  const yawRad = speed > STILL_SPEED ? lerpAngle(stillYaw, Math.atan2(vx, vz), weight * (1 - track.faceBias)) : stillYaw;
  const accel =
    (speedAt(track, t + ACCEL_HALF_WINDOW) - speedAt(track, Math.max(0, t - ACCEL_HALF_WINDOW))) / (ACCEL_HALF_WINDOW * 2);
  const lean = Math.min(15, speed * LEAN_PER_SPEED) + Math.max(-18, Math.min(9, accel * LEAN_PER_ACCEL));
  const phase = track.gaitPhase + (distanceTo(track, t) / track.stride) * Math.PI * 2;
  const bobScale = sampleNumTrack(track.bobAmp, t) || RUN_BOB;
  const waddleScale = sampleNumTrack(track.waddleAmp, t) || RUN_WADDLE;
  return {
    speed,
    weight,
    yawRad,
    pitchDeg: Math.max(-18, Math.min(22, lean)),
    phase,
    amp: Math.min(1.25, speed / FULL_STRIDE_SPEED) * sampleNumTrack(track.gaitAmp, t),
    bob: Math.abs(Math.sin(phase)) * bobScale * weight,
    waddleDeg: Math.sin(phase) * waddleScale * weight,
  };
}

/** Shot-local times at which a running actor's foot lands, with how fast it was going. */
export function footfalls(track: CompiledActorTrack, duration: number): { t: number; speed: number }[] {
  const out: { t: number; speed: number }[] = [];
  let half = Math.floor(track.gaitPhase / Math.PI);
  let dist = 0;
  let prev = sampleVec3Track(track.at, 0);
  for (let t = FOOTFALL_STEP; t < duration; t += FOOTFALL_STEP) {
    const p = sampleVec3Track(track.at, t);
    dist += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
    prev = p;
    const now = Math.floor((track.gaitPhase + (dist / track.stride) * Math.PI * 2) / Math.PI);
    if (now !== half) {
      half = now;
      const speed = speedAt(track, t);
      if (speed > STILL_SPEED * 2) out.push({ t, speed });
    }
  }
  return out;
}
