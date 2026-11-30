// What a farm's animals do: stand about, graze or peck, wander to some other
// spot in their pen (or about the yard, for the chickens), look up as you come
// near, and, being what they are: a goat is curious, and comes over to see
// you; a cow watches you with her head up and chews, and comes over if she
// takes a notion; a hen scatters from a running hiker, and runs to where feed
// has been thrown. They keep to their fence, out of their shed and trough.
//
// This is the brain only, as numbers: where each is, which way it points, how
// fast it's going, whether its head is down or up and where it's looking.
// animals.js turns those into bones. No three.js, and no game: the tests read
// it.
//
//   const a = new Brain('goat', { rect, blocks, x, z, seed })
//   a.update(dt, player, lures, day)
//     player   null, or { x, z, speed } (the hiker, in the farm's frame)
//     lures    [{ x, z, left }]: feed thrown, that hens run to, `left` s more
//     day      whether it's light (the rooster crows by day)
//   a.x, a.z, a.yaw     where it is, and which way it faces: (sin, cos), in the farm's frame
//   a.speed, a.turn     m/s along its way, and how fast it's turning (rad/s)
//   a.graze, a.alert, a.look, a.peck, a.flap   how it holds its head, and whether it's startled
//   a.voice             null, or what it has just said ('moo', 'bleat', 'cluck', 'crow')
//   a.touch(x, z), a.feed(x, z)    petted, and given something to eat

import { mulberry32 } from '../noise.js';
import { spotIn } from './plan.js';

// How each kind goes about its day. Speeds in m/s, times in s, distances in m.
export const KINDS = {
  cow: { radius: 0.95, walk: 0.5, run: 1.5, turn: 1.1, idle: [10, 28], near: 7, notice: 8, close: 2.2, curious: 0.3, shy: 0, margin: 1.7, voice: ['moo', [30, 80]] },
  goat: { radius: 0.4, walk: 0.75, run: 3.0, turn: 2.8, idle: [4, 12], near: 6, notice: 11, close: 1.2, curious: 0.75, shy: 0, margin: 0.9, voice: ['bleat', [14, 45]] },
  hen: { radius: 0.15, walk: 0.5, run: 2.9, turn: 8, idle: [2, 7], near: 3.2, notice: 0, close: 0, curious: 0, shy: 2.3, margin: 0.6, voice: ['cluck', [7, 24]] },
  rooster: { radius: 0.18, walk: 0.55, run: 3.0, turn: 8, idle: [3, 9], near: 4, notice: 0, close: 0, curious: 0, shy: 1.5, margin: 0.6, voice: ['crow', [40, 110]] },
};
const ACCEL = 2.5; // m/s² of getting up to speed (and slowing)
const FLEE_FOR = 1.3; // s at least that a startled hen runs
const FLEE_FAR = 6; // m away she runs
const REACHED = 0.35; // m from where it's going that it's there
const LURE_REACH = 14; // m from feed that a hen hears of it
const GIVE_WAY = 0.7; // m past its radius that you can come before it steps aside
const HOLD = 3.2; // s it stands, petted or fed

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const turnToward = (from, to, by) => {
  let d = to - from;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return { yaw: from + clamp(d, -by, by), error: d };
};

export class Brain {
  constructor(kind, { rect, blocks = [], x, z, seed = 1 }) {
    this.kind = kind;
    this.K = KINDS[kind];
    this.rect = rect;
    this.blocks = blocks;
    this.rnd = mulberry32(seed >>> 0);
    this.x = x;
    this.z = z;
    this.yaw = this.rnd() * Math.PI * 2;
    this.speed = 0;
    this.turn = 0;
    this.graze = 0;
    this.alert = 0;
    this.look = 0;
    this.peck = 0;
    this.flap = 0;
    this.voice = null;
    this.mode = 'idle';
    this.wait = this.rnd() * this.K.idle[1];
    this.to = null;
    this.t = this.rnd() * 20;
    this.curious = false;
    this.fleeFor = 0;
    this.pecking = false;
    this.peckIn = 0.5 + this.rnd();
    this.callIn = this._between(this.K.voice[1]);
    this.hold = 0;
    this.faceTo = null;
    this.happy = 0;
  }

  _between([a, b]) {
    return a + this.rnd() * (b - a);
  }

  // Could it stand at (x, z): inside its fence, and out of what's built there?
  free(x, z) {
    const m = this.K.margin;
    const [x0, z0, x1, z1] = this.rect;
    if (x < x0 + m || x > x1 - m || z < z0 + m || z > z1 - m) return false;
    for (const b of this.blocks) {
      const r = this.K.radius * 0.7;
      if (x > b.rect[0] - r && x < b.rect[2] + r && z > b.rect[1] - r && z < b.rect[3] + r) return false;
    }
    return true;
  }

  // Somewhere to go: not far, out of the blocks, in from the fence (or, if it's
  // hemmed in, anywhere there's room).
  _spot() {
    for (let k = 0; k < 24; k++) {
      const a = this.rnd() * Math.PI * 2;
      const r = (0.4 + 0.6 * this.rnd()) * this.K.near;
      const x = this.x + Math.sin(a) * r;
      const z = this.z + Math.cos(a) * r;
      if (this.free(x, z)) return { x, z };
    }
    return spotIn(this.rect, this.blocks, this.rnd, this.K.margin + 0.1);
  }

  // Petted: it stands and looks at you, and says so.
  touch(x, z) {
    this.mode = 'still';
    this.hold = HOLD;
    this.faceTo = { x, z };
    this.happy = HOLD;
    this.voice = this.K.voice[0];
    this.callIn = this._between(this.K.voice[1]);
  }

  // Given something to eat: it stands, head down, chewing.
  feed(x, z) {
    this.mode = 'still';
    this.hold = HOLD + 1.5;
    this.faceTo = { x, z };
    this.graze = 1;
    this.eating = true;
  }

  update(dt, player = null, lures = [], day = true) {
    const K = this.K;
    this.t += dt;
    this.voice = null;
    this.flap = Math.max(0, this.flap - dt * 1.1);
    this.happy = Math.max(0, this.happy - dt);
    this.callIn -= dt;
    if (this.callIn <= 0) {
      this.callIn = this._between(K.voice[1]);
      if (K.voice[0] !== 'crow' || day) this.voice = K.voice[0];
    }
    const dx = player ? player.x - this.x : 0;
    const dz = player ? player.z - this.z : 0;
    const d = player ? Math.hypot(dx, dz) : Infinity;
    const bearing = Math.atan2(dx, dz);
    let want = null; // where it's going, if anywhere
    let speed = 0;
    let faceYaw = null; // or just turning to face
    this.alert = 0;

    if (this.mode === 'still') {
      // stands where it is, looking at you, while it's being petted or chewing
      this.hold -= dt;
      if (this.faceTo) faceYaw = Math.atan2(this.faceTo.x - this.x, this.faceTo.z - this.z);
      this.alert = this.eating ? 0 : 0.7;
      if (this.hold <= 0) {
        this.eating = false;
        this.faceTo = null;
        this.mode = 'idle';
        this.wait = this._between(K.idle);
      }
    } else if (K.shy && player && d < K.shy * (player.speed > 2.5 ? 1.7 : 0.75) && this.mode !== 'flee') {
      // startled: away from you, flapping
      const away = Math.atan2(-dx, -dz) + (this.rnd() - 0.5) * 1.2;
      let to = null;
      for (let r = FLEE_FAR; r > 1.5 && !to; r -= 1.5) {
        const px = this.x + Math.sin(away) * r;
        const pz = this.z + Math.cos(away) * r;
        if (this.free(px, pz)) to = { x: px, z: pz };
      }
      this.to = to || this._spot();
      this.mode = 'flee';
      this.fleeFor = FLEE_FOR;
      this.flap = 1;
      if (K.voice[0] === 'cluck') this.voice = 'cluck';
    }
    if (this.mode === 'flee') {
      this.fleeFor -= dt;
      want = this.to;
      speed = K.run;
      this.alert = 1;
      if (this.fleeFor <= 0 && (Math.hypot(this.to.x - this.x, this.to.z - this.z) < REACHED || d > K.shy * 2.2)) {
        this.mode = 'idle';
        this.wait = this._between(K.idle);
      }
    } else if (this.mode !== 'still') {
      // feed thrown: a hen that hears of it goes to it
      let lure = null;
      if (K.voice[0] === 'cluck' || K.voice[0] === 'crow') {
        for (const l of lures) if (l.left > 0 && Math.hypot(l.x - this.x, l.z - this.z) < LURE_REACH && (!lure || l.left > lure.left)) lure = l;
      }
      if (lure && this.free(lure.x, lure.z)) {
        this.mode = 'lure';
        const near = Math.hypot(lure.x - this.x, lure.z - this.z);
        if (near > 0.7 + this.rnd() * 0.3) {
          want = { x: lure.x, z: lure.z };
          speed = K.run * 0.7;
        } else {
          this.pecking = true;
          this.peckIn = 0.4;
        }
      } else if (K.close > 0 && player && d < K.notice * (this.mode === 'watch' || this.mode === 'approach' ? 1.4 : 1)) {
        // you: look, and (a goat, mostly) come over
        if (this.mode !== 'watch' && this.mode !== 'approach') {
          this.curious = this.rnd() < K.curious;
          this.mode = this.curious ? 'approach' : 'watch';
        }
        faceYaw = bearing;
        this.alert = 1;
        if (this.mode === 'approach') {
          if (d > K.close + 0.35) {
            const tx = player.x - (dx / d) * K.close;
            const tz = player.z - (dz / d) * K.close;
            want = this.free(tx, tz) ? { x: tx, z: tz } : null;
            speed = d > 5 ? K.walk * 1.5 : K.walk;
          } else this.mode = 'watch';
        }
        // (too close: it gives way)
        if (d < K.radius + GIVE_WAY && player) {
          const tx = this.x - (dx / d) * 2.5;
          const tz = this.z - (dz / d) * 2.5;
          if (this.free(tx, tz)) {
            want = { x: tx, z: tz };
            speed = K.walk;
          }
        }
      } else {
        if (this.mode === 'watch' || this.mode === 'approach' || this.mode === 'lure') {
          this.mode = 'idle';
          this.wait = this._between(K.idle) * 0.5;
        }
        if (this.mode === 'idle') {
          this.wait -= dt;
          if (this.wait <= 0) {
            this.to = this._spot();
            this.mode = 'walk';
          }
        }
        if (this.mode === 'walk') {
          want = this.to;
          speed = K.walk;
          if (Math.hypot(this.to.x - this.x, this.to.z - this.z) < REACHED) {
            this.mode = 'idle';
            this.wait = this._between(K.idle);
            want = null;
            speed = 0;
          }
        }
      }
    }

    // ── going there ──
    let yaw = this.yaw;
    let error = 0;
    if (want) {
      const t = turnToward(yaw, Math.atan2(want.x - this.x, want.z - this.z), K.turn * dt);
      yaw = t.yaw;
      error = t.error;
      // (turning, mostly, until it points the right way)
      if (Math.abs(error) > 1.2) speed *= 0.2;
    } else if (faceYaw !== null) {
      const t = turnToward(yaw, faceYaw, K.turn * 0.6 * dt);
      yaw = t.yaw;
      error = t.error;
    }
    this.turn = (yaw - this.yaw) / Math.max(dt, 1e-4);
    this.yaw = yaw;
    this.speed += clamp(speed - this.speed, -ACCEL * dt * 1.5, ACCEL * dt);
    if (this.speed > 0.01) {
      const nx = this.x + Math.sin(yaw) * this.speed * dt;
      const nz = this.z + Math.cos(yaw) * this.speed * dt;
      if (this.free(nx, nz)) {
        this.x = nx;
        this.z = nz;
      } else if (this.free(nx, this.z)) this.x = nx;
      else if (this.free(this.x, nz)) this.z = nz;
      else {
        // against the fence or what's built: it stops, and thinks again
        this.speed = 0;
        if (this.mode === 'walk' || this.mode === 'flee' || this.mode === 'lure') {
          this.mode = 'idle';
          this.wait = 0.5 + this.rnd();
        }
      }
    }

    // ── what its head is doing ──
    const idle = (this.mode === 'idle' || this.mode === 'lure') && this.speed < 0.15;
    const eating = this.mode === 'still' && this.eating;
    const downWant = (this.kind === 'cow' || this.kind === 'goat') && (idle || eating) ? 1 : 0;
    this.graze += (downWant - this.graze) * Math.min(1, dt * 1.6);
    this.look += ((faceYaw !== null ? clamp(error, -1.1, 1.1) : 0) - this.look) * Math.min(1, dt * 4);
    // a hen pecks in bursts while she's standing about
    this.peckIn -= dt;
    if (this.peckIn <= 0) {
      this.pecking = idle && (this.kind === 'hen' || this.kind === 'rooster') && !this.pecking && this.mode !== 'still';
      this.peckIn = this.pecking ? 0.8 + this.rnd() * 1.6 : 0.5 + this.rnd() * 2;
    }
    this.peck = this.pecking && idle ? Math.abs(Math.sin(this.t * 8.5)) : 0;
  }
}
