// The hay ride: the tractor takes the wagon down the lane, round the back of
// the farm past the strawberries and the pumpkin patch, and home again to
// where it started. No three.js, and no game: the tests read it.
//
// The way is a loop (plan.js RIDE), and the tractor is a distance along it.
// It pulls away gently, goes at a walking pace, and comes to a stop where it
// started after a lap; the wagon is the same loop a drawbar's length behind.
// Where each stands, and how it sits on the ground under its wheels, is worked
// out here, in the farm's frame (y up from its yard's top).
//
//   const ride = new Ride((x, z) => groundHeight)
//   ride.go()          set off
//   ride.update(dt)
//   ride.tractor, ride.wagon    { x, y, z, yaw, pitch, roll, spin }
//   ride.lap           0..1 how far round
//   ride.moving        whether it's under way
//   ride.stopped       whether it's at rest at the start (it's finished a lap, or hasn't gone)

import { RIDE, RIDE_START, WAGON_LEN } from './plan.js';

export const SPEED = 3.1; // m/s: a walking pace, a little brisk
export const PULL = 0.9; // m/s²: pulling away
export const EASE = 1.2; // m/s²: coming to a stop
const SETTLE = 7; // 1/s: how quickly the bodies tip to the lie of their wheels
// the tractor's wheelbase and track, the wagon's (m)
const TRACTOR_WHEELS = { base: 2.1, track: 1.9, wheel: 0.78 };
const WAGON_WHEELS = { base: 3.0, track: 2.6, wheel: 0.5 };

const _p = { x: 0, z: 0, h: 0 };

// How something with four wheels sits at (x, z) heading h: the height under
// its middle, and its pitch (nose up) and roll (to the right).
export function lie(ground, x, z, h, { base, track }) {
  const fx = Math.sin(h);
  const fz = Math.cos(h);
  const rx = -fz;
  const rz = fx;
  const a = base / 2;
  const b = track / 2;
  const y = (u, v) => ground(x + fx * u + rx * v, z + fz * u + rz * v);
  const fl = y(a, -b);
  const fr = y(a, b);
  const rl = y(-a, -b);
  const rr = y(-a, b);
  const front = (fl + fr) / 2;
  const rear = (rl + rr) / 2;
  const left = (fl + rl) / 2;
  const right = (fr + rr) / 2;
  return { y: (front + rear) / 2, pitch: Math.atan2(front - rear, base), roll: Math.atan2(left - right, track) };
}

export class Ride {
  constructor(ground) {
    this.ground = ground;
    this.start = RIDE_START;
    this.length = RIDE.length;
    this.s = RIDE_START; // where the tractor is along the loop
    this.v = 0;
    this.gone = 0; // how far it's gone since it set off
    this.phase = 'rest'; // 'rest', 'going', 'home' (stopping where it started)
    this.spin = 0;
    this.tractor = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, spin: 0, steer: 0 };
    this.wagon = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, spin: 0 };
    this._put(0);
  }

  get lap() {
    return Math.min(1, this.gone / this.length);
  }

  get moving() {
    return this.v > 0.05;
  }

  get stopped() {
    return this.phase === 'rest';
  }

  // Set off, if it's at rest.
  go() {
    if (this.phase !== 'rest') return false;
    this.phase = 'going';
    this.gone = 0;
    return true;
  }

  // Back to rest at the start, whatever it was doing.
  reset() {
    this.phase = 'rest';
    this.v = 0;
    this.s = this.start;
    this.gone = 0;
    this._put(0);
  }

  update(dt) {
    if (this.phase === 'rest') {
      this._put(dt);
      return;
    }
    const left = this.length - this.gone;
    if (this.phase === 'going' && left < (this.v * this.v) / (2 * EASE) + 1) this.phase = 'home';
    if (this.phase === 'going') this.v = Math.min(SPEED, this.v + PULL * dt);
    else {
      // brake so as to stop where it started: v² / 2d
      const want = Math.max(0.25, Math.sqrt(Math.max(0, 2 * EASE * left)));
      this.v = Math.min(this.v, want);
      if (left <= 0.05 || this.v < 0.26) {
        this.v = 0;
        this.phase = 'rest';
        // (still only ever forward: a lap on, and the same place)
        this.s = this.start + this.length * Math.round((this.s - this.start) / this.length);
        this.gone = this.length;
        this._put(dt);
        return;
      }
    }
    const d = this.v * dt;
    this.s += d;
    this.gone += d;
    this.spin += d;
    this._put(dt);
  }

  // Where each is, from where the tractor is along the loop.
  _put(dt) {
    const T = this.tractor;
    RIDE.at(this.s, _p);
    const lt = lie(this.ground, _p.x, _p.z, _p.h, TRACTOR_WHEELS);
    const ease = 1 - Math.exp(-SETTLE * Math.max(dt, 1 / 60));
    const first = T.y === 0 && T.x === 0;
    const yawWas = T.yaw;
    Object.assign(T, { x: _p.x, z: _p.z, yaw: _p.h, spin: this.spin / TRACTOR_WHEELS.wheel });
    T.y = first ? lt.y : T.y + (lt.y - T.y) * Math.min(1, ease * 2);
    T.pitch = first ? lt.pitch : T.pitch + (lt.pitch - T.pitch) * ease;
    T.roll = first ? lt.roll : T.roll + (lt.roll - T.roll) * ease;
    // the front wheels turn as the way bends
    let turn = _p.h - yawWas;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const bend = dt > 0 && this.v > 0.1 ? turn / dt / Math.max(this.v, 0.5) : 0;
    T.steer += (Math.max(-0.7, Math.min(0.7, -bend * TRACTOR_WHEELS.base)) - T.steer) * Math.min(1, 6 * Math.max(dt, 1 / 60));
    // the wagon: a drawbar's length back along the loop
    const W = this.wagon;
    RIDE.at(this.s - WAGON_LEN, _p);
    const lw = lie(this.ground, _p.x, _p.z, _p.h, WAGON_WHEELS);
    const wFirst = W.y === 0 && W.x === 0;
    Object.assign(W, { x: _p.x, z: _p.z, yaw: _p.h, spin: this.spin / WAGON_WHEELS.wheel });
    W.y = wFirst ? lw.y : W.y + (lw.y - W.y) * Math.min(1, ease * 2);
    W.pitch = wFirst ? lw.pitch : W.pitch + (lw.pitch - W.pitch) * ease;
    W.roll = wFirst ? lw.roll : W.roll + (lw.roll - W.roll) * ease;
  }
}
