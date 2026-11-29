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
import { motelNear, motelShape, MOTEL } from './exits.js';

export const STEP = 2;                 // metres between centreline samples

// The two kinds of road, each a plan (curves), a profile (grades), a
// cross-section and the land beside it. The interstate: long sweeping
// curves, gentle grades, two carriageways of two lanes with a median. The
// back road: one lane each way on a crowned strip with a double yellow line
// down it, curves a county road takes at 45, hills it climbs at 7 per cent.
export const ROADS = {
  interstate: {
    plan: {
      kappaMax: 1 / 1150,              // 1/m: the tightest curve, about 1150 m radius
      wavelength: 2300,                // m: how long a run of curve-or-straight lasts, about
      deadBand: 0.32,                  // of the noise: below it, straight
    },
    profile: {
      plains: 0.009,
      hills: 0.034,                    // a long climb's grade, in the hills
      regionLength: 14000,             // m: from plains to hills and back, about
      wavelength: 800,                 // m: crest to crest
      leak: 1 / 25000,                 // per metre: the height drifts back toward 0 over this long
    },
    // The cross-section (m), from the inner edge of a carriageway's left lane.
    section: {
      lane: 3.66,                      // 12 ft
      lanes: 2,
      innerShoulder: 1.2,              // paved, beside the median
      outerShoulder: 3.0,              // paved, on the right
      medianHalf: [8.5, 19],           // centreline to the inner lane edge: narrowest and widest
      medianDepth: 0.9,                // the swale in the median
      medianSlope: 1 / 6,
      crown: 0.02,                     // each carriageway drains to its outside on straights
      bankMax: 0.06,                   // the most a curve is banked (rise over run)
      designSpeed: 31,                 // m/s the banking is set for
      foreslope: 0.25,                 // 1:4 down from the shoulder
      ditchDepth: 1.1,
      ditchFloor: 1.5,                 // the ditch's flat bottom's width
      backslope: 0.4,                  // 1:2.5 up out of the ditch to the land
      round: 0.5,                      // m over which kinks are rounded
      rumble: true,                    // rumble strips in the shoulders
    },
    land: {
      hillScale: 700,                  // m: the size of a hill
      hillHeight: [7, 30],             // m: plains and hills
      near: [6, 140],                  // m beyond the ditch over which the hills come in
      lumps: 0.6,                      // m of small unevenness everywhere
      reach: 760,                      // m either side the ground is drawn
    },
    speed: 29,                         // m/s cruise is set to at the start (65 mph)
    overpasses: true,
  },
  back: {
    plan: { kappaMax: 1 / 170, wavelength: 620, deadBand: 0.2 },
    profile: { plains: 0.018, hills: 0.07, regionLength: 9000, wavelength: 320, leak: 1 / 15000 },
    section: {
      lane: 3.3, lanes: 1, innerShoulder: 0, outerShoulder: 0.5, medianHalf: [0, 0], medianDepth: 0, medianSlope: 0.1,
      crown: 0.02, bankMax: 0.06, designSpeed: 20, foreslope: 0.33, ditchDepth: 0.7, ditchFloor: 0.8, backslope: 0.5,
      round: 0.4, rumble: false,
    },
    land: { hillScale: 380, hillHeight: [5, 22], near: [3, 60], lumps: 0.45, reach: 130 },
    speed: 24.6,                       // 55 mph
    overpasses: false,
  },
};
export const KINDS = Object.keys(ROADS);

// The interstate's, for what asks without a route in hand.
export const PLAN = ROADS.interstate.plan;
export const GRADE = ROADS.interstate.profile;
export const SECTION = ROADS.interstate.section;
export const LAND = ROADS.interstate.land;
export const LANES_W = SECTION.lane * SECTION.lanes;
export const EDGE = LANES_W + SECTION.outerShoulder;   // the outer shoulder's edge, from the inner lane edge

export class Route {
  constructor(seed, kind = 'interstate') {
    this.seed = seed;
    this.kind = ROADS[kind] ? kind : 'interstate';
    const R = ROADS[this.kind];
    this.plan = R.plan;
    this.profile = R.profile;
    this.section = R.section;
    this.landSpec = R.land;
    this.speed = R.speed;
    this.overpasses = R.overpasses;
    // From the inner lane edge: the lanes' outer edge, the shoulder's edge, the ditch's far side.
    this.lanesW = R.section.lane * R.section.lanes;
    this.edge = this.lanesW + R.section.outerShoulder;
    this.ditchEnd = R.section.ditchDepth / R.section.foreslope + R.section.ditchFloor;
    this._motels = new Map();
    this._shapes = new Map();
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
    const P = this.plan;
    const n = fbm1(this.seed + 11, s / P.wavelength, 2);
    const m = Math.abs(n);
    return Math.sign(n) * smoothstep(P.deadBand, 0.85, m) * P.kappaMax;
  }

  hilliness(s) {
    return smoothstep(-0.35, 0.45, noise1(this.seed + 9, s / this.profile.regionLength));
  }

  gradeAt(s) {
    const G = this.profile;
    const g = G.plains + (G.hills - G.plains) * this.hilliness(s);
    return g * fbm1(this.seed + 5, s / G.wavelength, 2);
  }

  hmAt(s) {
    const [a, b] = this.section.medianHalf;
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
      const y = a.y[i] + g * STEP - a.y[i] * this.profile.leak * STEP;
      this._push(a.x[i] + Math.cos(mid) * STEP, a.z[i] + Math.sin(mid) * STEP, th, y);
    }
  }

  // Everything about the centreline at s, into out (reused): position (x, y,
  // z), heading, its unit forward (fx, fz) and right (rx, rz), curvature,
  // grade, the median's half width, and the bank (rise over run toward the
  // right; negative in a right-hand curve, which tilts down to the right).
  frame(s, out = {}) {
    // (before the road's start, it's where it starts: grown at least that far)
    this.ensure(Math.max(s, 0) + STEP);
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
    const S = this.section;
    const e = Math.min(S.bankMax, (Math.abs(out.kappa) * S.designSpeed ** 2) / 9.81);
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
    const L = this.landSpec;
    const h = this.hilliness(s);
    const height = L.hillHeight[0] + (L.hillHeight[1] - L.hillHeight[0]) * h;
    const near = smoothstep(L.near[0], L.near[1], beyond);
    const hills = fbm2(this.seed + 41, x / L.hillScale, z / L.hillScale, 4) * height;
    const lumps = fbm2(this.seed + 43, x / 23, z / 23, 2) * L.lumps;
    return near * hills + lumps - 0.35;
  }

  // The height of the ground at (s, d): carriageways, shoulders, median,
  // ditches and the land. With f, a frame already taken at s.
  height(s, d, f = this.frame(s, _f)) {
    const S = this.section;
    const hm = f.hm;
    const y = f.y;
    // Each carriageway's slope outward: the bank, or the crown on a straight.
    // (On a back road the two lanes are the two "carriageways", each draining
    // to its own side of the crown.)
    const slopeR = crown(f.bank, S.crown);
    const slopeL = crown(-f.bank, S.crown);
    const ad = Math.abs(d);
    const u = ad - hm;
    const K = S.round;
    if (S.innerShoulder > 0 && u < -S.innerShoulder) {
      // The median: two slopes down from the inner shoulders' edges to a swale.
      const edge = hm - S.innerShoulder;
      const hR = y - slopeR * S.innerShoulder - (edge - d) * S.medianSlope;
      const hL = y - slopeL * S.innerShoulder - (edge + d) * S.medianSlope;
      const floor = y - S.medianDepth;
      return smax(smax(hR, hL, K), floor, K);
    }
    const slope = d >= 0 ? slopeR : slopeL;
    const E = this.edge;
    if (u <= E) return d > 0 && u > this.lanesW ? this._levelled(s, u - this.lanesW, y + slope * u, f) : y + slope * u;
    // Beyond the shoulder: the ditch and the land, meeting in a cut or an embankment.
    const ye = y + slope * E;
    const beyond = u - E;
    const x = f.x + f.rx * d;
    const z = f.z + f.rz * d;
    let T = y + this.land(s, x, z, beyond);
    // Where a road crosses over, the land rises to carry it (a ridge across the cut).
    const o = this.overpasses ? overpassNear(this.seed, s) : null;
    if (o !== null) {
      const fo = this.frame(o, _g);
      const ridge = fo.y + OVERPASS.rise - Math.max(0, Math.abs(s - o) - OVERPASS.crest) * OVERPASS.slope;
      T = smax(T, ridge, 1.5);
    }
    const fore = ye - S.foreslope * beyond;
    const ditch = ye - S.ditchDepth;
    const back = ditch + S.backslope * (beyond - this.ditchEnd);
    const h = smax(fore, smin(T, smax(ditch, back, K), K), K);
    return d > 0 ? this._levelled(s, u - this.lanesW, h, f) : h;
  }

  // The ground at (s, w right of the outer lane's edge), levelled for a
  // motel's ramps and lot where there is one: flat where they are paved, and
  // banked up or down to the land round them.
  _levelled(s, w, h, f) {
    const m = this.motelAt(s);
    if (!m) return h;
    const dist = m.outside(s, w);
    const k = MOTEL.slope;
    if (dist * k > 40) return h;
    // Their level: the road's edge where a ramp leaves it, the lot's own at the lot.
    const edge = f.y + crown(f.bank, this.section.crown) * this.lanesW;
    const lotY = this.frame(m.s0, _g).y;
    const level = edge + (lotY - edge) * m.toLot(s);
    return Math.min(Math.max(h, level - k * dist), level + k * dist);
  }

  // The nearest motel's site (the middle of its lot, along the road), or null.
  motelSite(s) {
    return motelNear(this.seed, s, {
      overpassAt: (t) => (this.overpasses ? overpassNear(this.seed, t) : null),
      kappaAt: (t) => this.kappaAt(t),
      cache: this._motels,
    });
  }

  // Its shape (exits.js), from its site.
  motelShapeOf(s0) {
    let shape = this._shapes.get(s0);
    if (!shape) {
      shape = motelShape(s0, this.kind);
      if (this._shapes.size > 64) this._shapes.clear();
      this._shapes.set(s0, shape);
    }
    return shape;
  }

  // The motel whose way off or lot is near s, as its shape (exits.js), or null.
  motelAt(s) {
    const s0 = this.motelSite(s);
    if (s0 === null) return null;
    const shape = this.motelShapeOf(s0);
    return s >= shape.span[0] && s <= shape.span[1] ? shape : null;
  }

  // Where a vehicle keeps in a lane at s: d of the middle of lane `lane` (0
  // the one by the median or the centre line), going our way (dir 1) or the
  // other (-1).
  laneD(s, dir, lane, f = this.frame(s, _f)) {
    return dir * (f.hm + this.section.lane * (Math.min(lane, this.section.lanes - 1) + 0.5));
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
export function crown(e, c = SECTION.crown) {
  if (e <= 0) return Math.min(e, -c);
  if (e >= c) return e;
  return -c + 2 * e;
}

const _f = {};
const _g = {};
export { clamp };
