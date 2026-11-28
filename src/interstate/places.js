// What grows and stands along the road, as pure functions of the seed and
// where you are on it (s, and which side): where the woods are, where the
// pavement is concrete, where a guardrail runs. The corridor's mesh, the
// trees, the roadside furniture and the sound all ask here, so they agree.
import { noise1, fbm1, smoothstep, hash } from './noise.js';

export const MILE = 1609.344;

// How wooded each side is at s, 0..1 (side +1 right, -1 left); the woods
// come and go in stretches of a few kilometres, with fields between.
export function forest(seed, s, side) {
  const region = noise1(seed + 31, s / 6500);
  const local = fbm1(seed + (side > 0 ? 33 : 35), s / 900, 2);
  return smoothstep(-0.25, 0.35, region * 0.8 + local * 0.6 + 0.15);
}

// How far beyond the shoulder's edge the woods start (m): the cleared strip
// is mowed, wider in places.
export function treeline(seed, s, side, kind = 'interstate') {
  const n = fbm1(seed + (side > 0 ? 37 : 39), s / 300, 2) * 0.5 + 0.5;
  // (a back road's verge is a few metres of mowing before the woods)
  return kind === 'back' ? 3 + 9 * n : 24 + 12 * n;
}

// The canopy over the woods: how high it stands above the land (m) at s,
// and how far out (beyond the shoulder's edge).
export function canopy(seed, s, side, beyond, kind = 'interstate') {
  const f = forest(seed, s, side);
  if (f <= 0) return 0;
  const start = treeline(seed, s, side, kind) + (kind === 'back' ? 9 : 10);
  const edge = smoothstep(start, start + 6, beyond);
  const height = 13 + 6 * fbm1(seed + 51, s / 60 + side * 13.1, 2) + 3 * fbm1(seed + 53, beyond / 40 + s / 35, 1);
  return f * edge * height;
}

// The median's own trees, where it is wide enough.
export function medianWoods(seed, s, hm) {
  return smoothstep(14, 17, hm) * smoothstep(-0.1, 0.3, noise1(seed + 61, s / 1700));
}

// Concrete pavement (0..1) instead of asphalt: long stretches of it.
export function concrete(seed, s) {
  return smoothstep(0.25, 0.32, noise1(seed + 71, s / 9000));
}

// The mile we are in, counting up as we go west (any number will do).
export function mileAt(seed, s) {
  return Math.floor(s / MILE) + 40 + Math.floor(hash(seed, 7) * 60);
}

// The towns along the way: every 20 to 60 km one is near the road (its glow
// on the horizon, its name on the signs). Names are made up from parts.
const PRE = ['Cold', 'Red', 'Lone', 'Black', 'Silver', 'Ash', 'Elk', 'Bitter', 'Salt', 'Little', 'Stone', 'Mercy', 'Grange',
  'Iron', 'Cedar', 'Wolf', 'Owl', 'Lantern', 'Coyote', 'Sparrow', 'Harrow', 'Tallow', 'Juniper', 'Quarry', 'Hollis', 'Mason'];
const POST = ['water', 'ford', 'field', ' Springs', ' Hollow', 'ville', ' Junction', ' City', 'burg', ' Falls', 'ridge', ' Bend',
  ' Rock', ' Grove', 'dale', ' Crossing', ' Flats', ' Wells'];
const TOWN_EVERY = 38000;
export function townName(seed, i) {
  return PRE[Math.floor(hash(seed, i, 1) * PRE.length)] + POST[Math.floor(hash(seed, i, 2) * POST.length)];
}
// The town's s along the road (it sits off to one side).
export function townAt(seed, i) {
  return i * TOWN_EVERY + (hash(seed, i, 3) - 0.5) * TOWN_EVERY * 0.6;
}
// The next n towns past s: [{ name, s, i }].
export function townsAhead(seed, s, n = 3) {
  const out = [];
  for (let i = Math.floor(s / TOWN_EVERY) - 1; out.length < n; i++) {
    const at = townAt(seed, i);
    if (at > s + 800) out.push({ name: townName(seed, i), s: at, i });
  }
  return out;
}

// Overpasses: a county road crossing over on a bridge, every few
// kilometres. The land is raised to an approach ridge at each (route/
// road.js), so the interstate runs through a cut under it, as it does.
export const OVERPASS = {
  every: 5300,            // m: one in each such stretch, mostly
  chance: 0.7,
  rise: 7.4,              // m: the crossing road's surface above the interstate's (16 ft under the girders)
  crest: 7,               // m: half the ridge's flat top, along the interstate
  slope: 0.5,             // the ridge's sides, rise over run
  margin: 900,            // m: none this near the start of the road
};
// The overpass nearest s, as its s, or null.
export function overpassNear(seed, s) {
  const k = Math.round(s / OVERPASS.every);
  for (const j of [k, k - 1, k + 1]) {
    if (hash(seed, j, 81) > OVERPASS.chance) continue;
    const at = j * OVERPASS.every + (hash(seed, j, 82) - 0.5) * OVERPASS.every * 0.5;
    if (at < OVERPASS.margin) continue;
    if (Math.abs(at - s) < OVERPASS.every / 2) return at;
  }
  return null;
}
