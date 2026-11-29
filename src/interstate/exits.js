// The motels, and the ways off the road to them.
//
// Every so many kilometres, on a straight, there is a motel on the right:
// on the interstate at an exit of its own, an off-ramp peeling away from the
// right lane to its lot and an on-ramp back; on a back road its lot opens
// straight off the road. Where they are is grown from the seed (motelNear);
// what shape the ramps and the lot are is worked out here in the road's own
// terms (s along it, w metres to the right of the outer lane's edge), so the
// land (road.js: height), the drawing (look of the ramps and the lot), the
// roadside (which keeps off them) and the car (which drives on them) agree.
//
// No three.js in here: the tests read it.
import { hash, smoothstep } from './noise.js';

export const MOTEL = {
  every: 6400,             // m: one in each such stretch of road, mostly
  chance: 0.85,
  first: 2600,             // m: none nearer the start of the road than this
  straight: 1 / 1700,      // 1/m: the road is at least this straight where one stands
  clearOfOverpass: 900,    // m between one and an overpass
  // The lot, beyond the outer lane's edge (w) and along the road (s from the site).
  lot: { half: 62, near: 36, far: 104 },
  lotBack: { half: 58, near: 4.5, far: 70 },   // on a back road: straight off the shoulder
  ramp: { length: 380, half: 3.6, taper: 2.2 },  // m: how long, half its paved width, where it leaves (w)
  slope: 0.42,             // the banks round what is levelled for them (rise over run)
};

// The motel nearest s (the middle of its lot, along the road), or null.
// overpassAt(s): the nearest overpass's s, or null; kappaAt(s): the road's curvature.
// cache: a Map the caller keeps (one a road), of what each stretch was found to have.
export function motelNear(seed, s, { overpassAt = () => null, kappaAt = () => 0, cache = new Map() } = {}) {
  const k = Math.round(s / MOTEL.every);
  for (const j of [k, k - 1, k + 1]) {
    const at = siteOf(seed, j, overpassAt, kappaAt, cache);
    if (at !== null && Math.abs(at - s) < MOTEL.every / 2) return at;
  }
  return null;
}

// The j-th stretch's motel, if it has one. Each stretch looks at a few spots
// in turn for one straight enough and clear of the overpasses.
function siteOf(seed, j, overpassAt, kappaAt, cache) {
  const key = j;
  if (cache.has(key)) return cache.get(key);
  let found = null;
  if (hash(seed, j, 91) < MOTEL.chance) {
    for (let t = 0; t < 6 && found === null; t++) {
      const at = j * MOTEL.every + (hash(seed, j, 92 + t) - 0.5) * MOTEL.every * 0.6;
      if (at < MOTEL.first) continue;
      const o = overpassAt(at);
      if (o !== null && Math.abs(o - at) < MOTEL.clearOfOverpass) continue;
      let straight = true;
      for (let a = -400; a <= 400 && straight; a += 50) straight = Math.abs(kappaAt(at + a)) < MOTEL.straight;
      if (straight) found = at;
    }
  }
  if (cache.size > 4000) cache.clear();
  cache.set(key, found);
  return found;
}

// The shape of a motel's way off and its lot, round its site s0, for a road
// of a kind: where (s, w) is paved for it, and how far outside it is.
//   lot: [s0 - half, s0 + half] × [near, far] in w
//   off: the off-ramp, s0 - lot.half - length .. s0 - lot.half + 8, its middle at w = rampW(s)
//   on:  the on-ramp, mirrored after the lot
export function motelShape(s0, kind) {
  const back = kind === 'back';
  const lot = back ? MOTEL.lotBack : MOTEL.lot;
  const R = MOTEL.ramp;
  const offA = s0 - lot.half - R.length;
  const offB = s0 - lot.half + 8;
  const onA = s0 + lot.half - 8;
  const onB = s0 + lot.half + R.length;
  const mid = lot.near + R.half + 3;      // where a ramp meets the lot (w of its middle)
  // A ramp's middle at s: leaving from the shoulder, easing out to the lot.
  const rampW = (s) => {
    if (s < s0) return R.taper + R.half + (mid - R.taper - R.half) * smoothstep(offA, offB - 30, s);
    return R.taper + R.half + (mid - R.taper - R.half) * smoothstep(onB, onA + 30, s);
  };
  return {
    s0,
    back,
    lot,
    span: back ? [s0 - lot.half - 20, s0 + lot.half + 20] : [offA - 40, onB + 40],
    ramps: back ? [] : [[offA, offB], [onA, onB]],
    rampW,
    // How far (m) (s, w) is outside what is paved for the motel: 0 on it.
    outside(s, w) {
      // the lot
      const ds = Math.max(0, Math.abs(s - s0) - lot.half);
      const dw = Math.max(0, lot.near - w, w - lot.far);
      let d = Math.hypot(ds, dw);
      for (const [a, b] of this.ramps) {
        if (s < a - 30 || s > b + 30) continue;
        const da = Math.max(0, a - s, s - b);
        const dr = Math.max(0, Math.abs(w - rampW(Math.min(b, Math.max(a, s)))) - R.half - 1.2);
        d = Math.min(d, Math.hypot(da, dr));
      }
      return d;
    },
    // How far along a ramp toward the lot (0 at the road, 1 at the lot): where its level is between the two.
    toLot(s) {
      if (s >= s0 - lot.half && s <= s0 + lot.half) return 1;
      if (back) return 1;
      if (s < s0) return smoothstep(offA + 40, offB - 20, s);
      return smoothstep(onB - 40, onA + 20, s);
    },
  };
}

// A motel's name, from the seed and where it is.
const NAMES = ['Starlite', 'Lantern', 'Bluebird', 'Desert Rose', 'Sleepy Hollow', 'Whispering Pines', 'Sundowner', 'Wagon Wheel',
  'Paradise', 'Rest-Well', 'Moonlite', 'Driftwood', 'Westward', 'Silver Spur', 'Twilight', 'Arrowhead', 'Royal', 'Hi-Way', 'Lamplighter', 'El Rancho'];
const KINDS = ['Motel', 'Motor Inn', 'Motor Lodge', 'Motel', 'Court', 'Inn'];
export function motelName(seed, s0) {
  const k = Math.round(s0);
  return { name: NAMES[Math.floor(hash(seed, k, 3) * NAMES.length)], kind: KINDS[Math.floor(hash(seed, k, 4) * KINDS.length)] };
}
