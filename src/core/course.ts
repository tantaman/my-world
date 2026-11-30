// A way laid out for going along it: a line of points on the ground, how far
// each is from the start, where something going along it is and which way it
// heads at any distance, and the fastest it may go there: by how much room
// it has either side, how tight the bend, and each place it is to come to a
// stand (a boat stopping to look at something), easing down to it and up
// again after. A tour boat's way round, by the water the place has.
//
//   const course = new Course(route, halts, pace);
//   course.at(s, out)     { x, z, yaw, v, clear } at distance s along
//   course.length         m
//
// Pure: it knows nothing about what goes along it. Each tour says how fast
// is fast for its boat (a Pace), and finds the way (swamptour/route.js,
// whalewatch/route.js).

import { smoothstep, lerp } from '../noise.js';

// What the boat does along a way:
//   narrow, open   m/s in the tightest water and the widest
//   clear          [m, m]: how much room either side (m) each of those is for
//   idle           m/s: it never quite stops but where it means to
//   sideways       m/s²: how hard it may be pulled round a bend
//   speedUp, slowDown   m/s²: how fast it gathers way and sheds it
export interface Pace {
  narrow: number;
  open: number;
  clear: [number, number];
  idle: number;
  sideways: number;
  speedUp: number;
  slowDown: number;
}

// The way: points ([x, z], a metre or so apart or whatever the finder gives)
// and the room (m) either side of each.
export interface Way {
  pts: number[][];
  clear: ArrayLike<number>;
  legs?: number[];
}

export interface Spot {
  x: number;
  z: number;
  yaw: number;
  v: number;
  clear: number;
}

const angle = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Course {
  readonly pts: number[][];
  readonly clear: ArrayLike<number>;
  readonly legs: number[] | undefined;
  readonly s: Float32Array;
  readonly length: number;
  readonly v: Float32Array;
  readonly heading: Float64Array;

  // route: the way; halts: distances (m) along it it comes to a stand at;
  // pace: how fast it may go.
  constructor(route: Way, halts: number[], pace: Pace) {
    const P = route.pts;
    this.pts = P;
    this.clear = route.clear;
    this.legs = route.legs;
    const n = P.length;
    this.s = new Float32Array(n);
    for (let i = 1; i < n; i++) this.s[i] = this.s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    this.length = this.s[n - 1];
    // the most it may go at each point: by how wide the water is, and how
    // tight the bend
    const v = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const wide = lerp(pace.narrow, pace.open, smoothstep(pace.clear[0], pace.clear[1], this.clear[i]));
      const a = P[Math.max(0, i - 4)];
      const b = P[i];
      const c = P[Math.min(n - 1, i + 4)];
      const turn = Math.abs(angle(Math.atan2(b[0] - a[0], b[1] - a[1]), Math.atan2(c[0] - b[0], c[1] - b[1])));
      const span = Math.max(1, Math.hypot(c[0] - a[0], c[1] - a[1]));
      const curve = turn / span; // 1/m
      v[i] = Math.min(wide, curve > 1e-4 ? Math.sqrt(pace.sideways / curve) : wide);
    }
    // to a stand at each halt, and at the ends
    v[0] = 0;
    v[n - 1] = 0;
    const stand = new Set<number>();
    for (const h of halts) {
      const i = this.index(h);
      stand.add(i);
      stand.add(Math.min(n - 1, i + 1));
    }
    for (const i of stand) v[i] = 0;
    for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * pace.speedUp * (this.s[i] - this.s[i - 1])));
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * pace.slowDown * (this.s[i + 1] - this.s[i])));
    // (it never quite stops but where it means to: idle on)
    for (let i = 1; i < n - 1; i++) if (!stand.has(i)) v[i] = Math.max(v[i], pace.idle);
    this.v = v;
    // the way it heads at each point, looked a few metres ahead and behind
    // so it doesn't twitch (at() goes smoothly from one to the next)
    this.heading = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const c = P[Math.min(n - 1, i + 3)];
      const d = P[Math.max(0, i - 2)];
      this.heading[i] = Math.atan2(c[0] - d[0], c[1] - d[1]);
    }
  }

  // the point at or before distance s
  index(s: number): number {
    let lo = 0;
    let hi = this.s.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.s[mid] <= s) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  // Where it is at distance s: x, z, yaw (the way it heads), v (the most it
  // may go), clear (m of room either side)
  at(s: number, out: Partial<Spot> = {}): Spot {
    const S = this.s;
    const i = this.index(Math.max(0, Math.min(this.length, s)));
    const j = Math.min(S.length - 1, i + 1);
    const t = j > i ? Math.max(0, Math.min(1, (s - S[i]) / (S[j] - S[i]))) : 0;
    const [a, b] = [this.pts[i], this.pts[j]];
    out.x = a[0] + (b[0] - a[0]) * t;
    out.z = a[1] + (b[1] - a[1]) * t;
    // heading: turned smoothly from this point's to the next's, not all at
    // once as it passes each, or the boat would jerk round a metre at a time
    // and lurch over with it (it leans by how fast it turns)
    const H = this.heading;
    out.yaw = H[i] + angle(H[i], H[j]) * t;
    out.v = this.v[i] + (this.v[j] - this.v[i]) * t;
    out.clear = this.clear[i];
    return out as Spot;
  }
}
