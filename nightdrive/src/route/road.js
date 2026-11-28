// The road: an interstate that is on no map, grown from a seed for as far as
// anyone drives. Everything else in the world is placed along it, so this is
// the one thing that knows where anything is.
//
// The centreline is a function of distance along it, s (metres, doubles):
// its curvature comes from slow noise, with a dead band so that most of it
// is long straights and sweeping curves joined by easements (curvature
// changes smoothly, as a clothoid's does), never tighter than KAPPA_MAX, as
// a road built for 70 mph is. Heading and position are its integrals, taken
// every STEP metres. Its height climbs and falls by noise too, at grades an
// interstate allows, more in the hills than on the plains.
//
// Across it, at a signed distance d (positive to the right of the way we
// drive): two carriageways of two lanes each, a grass median between them
// that widens and narrows, paved shoulders, a ditch, and the land, which
// meets the road in a cut or an embankment (height()). Curves are banked
// toward their inside; on straights each carriageway drains to its outside.
//
// Frame: y up; heading theta has the road running along (cos θ, 0, sin θ);
// positive curvature turns right; right of the road is (-sin θ, 0, cos θ).
import { hash, noise1, fbm1, fbm2, smoothstep, clamp, smax, smin } from './noise.js';
import { overpassNear, OVERPASS } from './places.js';

export const STEP = 2;                 // metres between centreline samples

// The plan: curves.
export const PLAN = {
  kappaMax: 1 / 1150,                  // 1/m: the tightest curve, about 1150 m radius
  wavelength: 2300,                    // m: how long a run of curve-or-straight lasts, about
  deadBand: 0.32,                      // of the noise: below it, straight
};

// The profile: grades (fractions) and the rolling of the land.
export const GRADE = {
  plains: 0.009,
  hills: 0.034,                        // a long climb's grade, in the hills
  regionLength: 14000,                 // m: from plains to hills and back, about
  wavelength: 800,                     // m: crest to crest
  leak: 1 / 25000,                     // per metre: the height drifts back toward 0 over this long
};

// The cross-section (m), from the inner edge of a carriageway's left lane.
export const SECTION = {
  lane: 3.66,                          // 12 ft
  lanes: 2,
  innerShoulder: 1.2,                  // paved, beside the median
  outerShoulder: 3.0,                  // paved, on the right
  medianHalf: [8.5, 19],               // centreline to the inner lane edge: narrowest and widest
  medianDepth: 0.9,                    // the swale in the median
  medianSlope: 1 / 6,
  crown: 0.02,                         // each carriageway drains to its outside on straights
  bankMax: 0.06,                       // the most a curve is banked (rise over run)
  designSpeed: 31,                     // m/s the banking is set for
  foreslope: 0.25,                     // 1:4 down from the shoulder
  ditchDepth: 1.1,
  ditchFloor: 1.5,                     // the ditch's flat bottom's width
  backslope: 0.4,                      // 1:2.5 up out of the ditch to the land
  round: 0.5,                          // m over which kinks are rounded
};
export const LANES_W = SECTION.lane * SECTION.lanes;
export const EDGE = LANES_W + SECTION.outerShoulder;   // the outer shoulder's edge, from the inner lane edge
const DITCH_END = SECTION.ditchDepth / SECTION.foreslope + SECTION.ditchFloor;

// The land beside the road.
export const LAND = {
  hillScale: 700,                      // m: the size of a hill
  hillHeight: [7, 30],                 // m: plains and hills
  near: [6, 140],                      // m beyond the ditch over which the hills come in
  lumps: 0.6,                          // m of small unevenness everywhere
};

export class Route {
  constructor(seed) {
    this.seed = seed;
    this.n = 0;
    this.cap = 0;
    this.grow(4096);
    // The first sample: at the origin, heading a way chosen by the seed.
    this._push(0, 0, hash(seed, 1) * Math.PI * 2, 0);
  }

  grow(cap) {
    const old = this.a;
    this.cap = cap;
    const keys = ['x', 'z', 'theta', 'kappa', 'y', 'grade', 'hm'];
    this.a = Object.fromEntries(keys.map((k) => {
      const arr = new Float64Array(cap);
      if (old) arr.set(old[k].subarray(0, this.n));
      return [k, arr];
    }));
  }

  // The curvature, grade and median at s: pure functions of s and the seed.
  kappaAt(s) {
    const n = fbm1(this.seed + 11, s / PLAN.wavelength, 2);
    const m = Math.abs(n);
    return Math.sign(n) * smoothstep(PLAN.deadBand, 0.85, m) * PLAN.kappaMax;
  }

  hilliness(s) {
    return smoothstep(-0.35, 0.45, noise1(this.seed + 9, s / GRADE.regionLength));
  }

  gradeAt(s) {
    const g = GRADE.plains + (GRADE.hills - GRADE.plains) * this.hilliness(s);
    return g * fbm1(this.seed + 5, s / GRADE.wavelength, 2);
  }

  hmAt(s) {
    const [a, b] = SECTION.medianHalf;
    return a + (b - a) * smoothstep(-0.15, 0.55, noise1(this.seed + 21, s / 2900));
  }

  _push(x, z, theta, y) {
    if (this.n >= this.cap) this.grow(this.cap * 2);
    const i = this.n++;
    const s = i * STEP;
    const a = this.a;
    a.x[i] = x;
    a.z[i] = z;
    a.theta[i] = theta;
    a.kappa[i] = this.kappaAt(s);
    a.y[i] = y;
    a.grade[i] = this.gradeAt(s);
    a.hm[i] = this.hmAt(s);
  }

  // Grow the centreline to cover s (and a little past it).
  ensure(s) {
    const need = Math.ceil(s / STEP) + 2;
    while (this.n < need) {
      // (read afresh each time: a push may grow the arrays into new ones)
      const a = this.a;
      const i = this.n - 1;
      const s0 = i * STEP;
      // Heading by the trapezoid rule; position and height along the mean heading.
      const k0 = a.kappa[i];
      const k1 = this.kappaAt(s0 + STEP);
      const th = a.theta[i] + 0.5 * (k0 + k1) * STEP;
      const mid = 0.5 * (a.theta[i] + th);
      const g = 0.5 * (a.grade[i] + this.gradeAt(s0 + STEP));
      const y = a.y[i] + g * STEP - a.y[i] * GRADE.leak * STEP;
      this._push(a.x[i] + Math.cos(mid) * STEP, a.z[i] + Math.sin(mid) * STEP, th, y);
    }
  }

  // Everything about the centreline at s, into out (reused): position (x, y,
  // z), heading, its unit forward (fx, fz) and right (rx, rz), curvature,
  // grade, the median's half width, and the bank (rise over run toward the
  // right; negative in a right-hand curve, which tilts down to the right).
  frame(s, out = {}) {
    this.ensure(s + STEP);
    const a = this.a;
    const f = Math.max(0, s / STEP);
    const i = Math.min(this.n - 2, Math.floor(f));
    const t = f - i;
    // Position: cubic Hermite through the two samples with their headings,
    // so the line is smooth between them.
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const th0 = a.theta[i];
    const th1 = a.theta[i + 1];
    out.x = h00 * a.x[i] + h10 * STEP * Math.cos(th0) + h01 * a.x[i + 1] + h11 * STEP * Math.cos(th1);
    out.z = h00 * a.z[i] + h10 * STEP * Math.sin(th0) + h01 * a.z[i + 1] + h11 * STEP * Math.sin(th1);
    out.y = h00 * a.y[i] + h10 * STEP * a.grade[i] + h01 * a.y[i + 1] + h11 * STEP * a.grade[i + 1];
    out.theta = th0 + (th1 - th0) * t;
    out.fx = Math.cos(out.theta);
    out.fz = Math.sin(out.theta);
    out.rx = -out.fz;
    out.rz = out.fx;
    out.kappa = a.kappa[i] + (a.kappa[i + 1] - a.kappa[i]) * t;
    out.grade = a.grade[i] + (a.grade[i + 1] - a.grade[i]) * t;
    out.hm = a.hm[i] + (a.hm[i + 1] - a.hm[i]) * t;
    const e = Math.min(SECTION.bankMax, (Math.abs(out.kappa) * SECTION.designSpeed ** 2) / 9.81);
    out.bank = -Math.sign(out.kappa) * e;
    out.s = s;
    return out;
  }

  // The world point (x, z) at (s, d), into out.
  point(s, d, out = {}) {
    const f = this.frame(s, _f);
    out.x = f.x + f.rx * d;
    out.z = f.z + f.rz * d;
    return out;
  }

  // How far the hills rise here, and the land's own height at a world point
  // relative to the road's (before the cut or embankment meets it).
  land(s, x, z, beyond) {
    const h = this.hilliness(s);
    const height = LAND.hillHeight[0] + (LAND.hillHeight[1] - LAND.hillHeight[0]) * h;
    const near = smoothstep(LAND.near[0], LAND.near[1], beyond);
    const hills = fbm2(this.seed + 41, x / LAND.hillScale, z / LAND.hillScale, 4) * height;
    const lumps = fbm2(this.seed + 43, x / 23, z / 23, 2) * LAND.lumps;
    return near * hills + lumps - 0.35;
  }

  // The height of the ground at (s, d): carriageways, shoulders, median,
  // ditches and the land. With f, a frame already taken at s.
  height(s, d, f = this.frame(s, _f)) {
    const hm = f.hm;
    const y = f.y;
    // Each carriageway's slope outward: the bank, or the crown on a straight.
    const slopeR = crown(f.bank);
    const slopeL = crown(-f.bank);
    const ad = Math.abs(d);
    const u = ad - hm;
    const K = SECTION.round;
    if (u < -SECTION.innerShoulder) {
      // The median: two slopes down from the inner shoulders' edges to a swale.
      const edge = hm - SECTION.innerShoulder;
      const hR = y - slopeR * SECTION.innerShoulder - (edge - d) * SECTION.medianSlope;
      const hL = y - slopeL * SECTION.innerShoulder - (edge + d) * SECTION.medianSlope;
      const floor = y - SECTION.medianDepth;
      return smax(smax(hR, hL, K), floor, K);
    }
    const slope = d >= 0 ? slopeR : slopeL;
    if (u <= EDGE) return y + slope * u;
    // Beyond the shoulder: the ditch and the land, meeting in a cut or an embankment.
    const ye = y + slope * EDGE;
    const beyond = u - EDGE;
    const x = f.x + f.rx * d;
    const z = f.z + f.rz * d;
    let T = y + this.land(s, x, z, beyond);
    // Where a road crosses over, the land rises to carry it (a ridge across the cut).
    const o = overpassNear(this.seed, s);
    if (o !== null) {
      const fo = this.frame(o, _g);
      const ridge = fo.y + OVERPASS.rise - Math.max(0, Math.abs(s - o) - OVERPASS.crest) * OVERPASS.slope;
      T = smax(T, ridge, 1.5);
    }
    const fore = ye - SECTION.foreslope * beyond;
    const ditch = ye - SECTION.ditchDepth;
    const back = ditch + SECTION.backslope * (beyond - DITCH_END);
    return smax(fore, smin(T, smax(ditch, back, K), K), K);
  }

  // The nearest centreline point to a world point, searching from sGuess:
  // its s, and d, the signed distance to the right.
  locate(x, z, sGuess, out = {}) {
    let s = sGuess;
    const f = _f;
    for (let k = 0; k < 4; k++) {
      this.frame(s, f);
      s += (x - f.x) * f.fx + (z - f.z) * f.fz;
    }
    this.frame(s, f);
    out.s = s;
    out.d = (x - f.x) * f.rx + (z - f.z) * f.rz;
    return out;
  }
}

// A carriageway's cross slope (rise over run outward) for a bank toward its
// outside of e: the crown's fall on a straight, rotating through level to
// the full bank (as a real road's runoff does), continuous.
export function crown(e) {
  const c = SECTION.crown;
  if (e <= 0) return Math.min(e, -c);
  if (e >= c) return e;
  return -c + 2 * e;
}

const _f = {};
const _g = {};
export { clamp };
