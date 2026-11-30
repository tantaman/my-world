// What kinds of whale there are to watch, and which live where.
//
// One table, read by everything that has to do with a whale: its body
// (whaleModel.js), how it moves and behaves (behaviour.js), its blow
// (spray.js) and what the guide says about it. No three.js in here: the
// tests read it too.
//
// Lengths are metres, speeds m/s, times seconds. A body is given as three
// outlines along it, in fractions of its length L from the nose (u = 0) to the
// tail (u = 1): the half-width W, and how far the top T and the bottom B stand
// from the spine at each of BODY_U. Whatever is lofted or measured from a
// whale measures it from these, so they can never disagree.

import { lerp, clamp } from '../noise.js';

// Where along the body (fraction of its length from the nose) the outlines
// below are given.
export const BODY_U = [0, 0.03, 0.08, 0.14, 0.22, 0.32, 0.42, 0.52, 0.62, 0.72, 0.82, 0.9, 0.95, 0.975];

export const SPECIES = {
  humpback: {
    name: 'humpback whale',
    length: [12.5, 16], // m
    speed: [1.1, 2.2], // m/s, cruising at the surface
    blowHeight: 4, // m, the plume's height
    blowShape: 'v', // two jets, a wide bushy V
    dive: 'fluke', // 'fluke': the tail goes up before a deep dive; 'roll': it doesn't
    breach: 0.5, // 0..1: how much it likes to leap
    moves: { breach: 0.5, slap: 0.35, pec: 0.4, spyhop: 0.25 }, // what it does besides, 0..1
    group: [1, 3], // animals in a pod
    calves: true,
    arcs: [3, 5], // blows at the surface before it dives
    arcT: 5.2, // s one roll at the surface takes
    gap: [6, 11], // s between rolls, just under the surface
    down: [48, 100], // s down on a long dive
    turn: 0.12, // rad/s the most it turns
    beat: 0.4, // Hz of the tail
    flipLen: 0.3, // pectoral fin, fraction of L
    flukeSpan: 0.36, // across the flukes, fraction of L
    dorsalAt: 0.66, // u of the dorsal fin
    song: true,
    says: [
      'the blow is bushy and wide, a V from two jets',
      'that long white flipper is a humpback\'s: the longest of any whale',
      'watch for the flukes: every humpback\'s tail is marked differently, like a fingerprint',
      'the knobs on its head are tubercles, and each one has a hair in it',
      'it has a small hump for a dorsal fin, and it\'s humped up when it dives',
    ],
    body: {
      W: [0, 0.045, 0.078, 0.094, 0.1, 0.103, 0.1, 0.092, 0.078, 0.06, 0.04, 0.024, 0.014, 0.008],
      T: [0, 0.03, 0.052, 0.068, 0.082, 0.09, 0.092, 0.088, 0.076, 0.06, 0.042, 0.028, 0.018, 0.011],
      B: [0, 0.036, 0.06, 0.078, 0.09, 0.096, 0.098, 0.092, 0.078, 0.06, 0.04, 0.026, 0.016, 0.01],
    },
  },
  orca: {
    name: 'orca',
    length: [5.6, 8],
    speed: [2.6, 4.6],
    blowHeight: 2.2,
    blowShape: 'bush',
    dive: 'roll',
    breach: 0.35,
    moves: { breach: 0.35, slap: 0.3, pec: 0.1, spyhop: 0.45 },
    group: [3, 6],
    calves: true,
    sync: true, // a pod comes up together, and goes down together
    arcs: [4, 8],
    arcT: 2.5,
    gap: [0.8, 2.2],
    down: [18, 40],
    turn: 0.3,
    beat: 0.8,
    flipLen: 0.17,
    flukeSpan: 0.24,
    dorsalAt: 0.42,
    song: false,
    says: [
      'orcas are the largest dolphins, and they hunt in family pods',
      'the tall straight fin is a bull\'s: it can be six feet high',
      'every orca has its own saddle patch behind the fin, and that is how they are told apart',
      'they surface together and breathe together, in sync',
      'the white patch above the eye looks like an eye, and isn\'t',
    ],
    body: {
      W: [0, 0.04, 0.066, 0.08, 0.088, 0.09, 0.086, 0.076, 0.062, 0.046, 0.032, 0.02, 0.012, 0.007],
      T: [0, 0.034, 0.056, 0.072, 0.082, 0.09, 0.088, 0.078, 0.062, 0.046, 0.032, 0.021, 0.013, 0.008],
      B: [0, 0.036, 0.058, 0.076, 0.086, 0.092, 0.09, 0.08, 0.064, 0.046, 0.03, 0.019, 0.012, 0.007],
    },
  },
  gray: {
    name: 'gray whale',
    length: [11, 14],
    speed: [1, 2],
    blowHeight: 3.2,
    blowShape: 'heart', // two jets close together, a low heart
    dive: 'fluke',
    breach: 0.25,
    moves: { breach: 0.25, slap: 0.15, pec: 0.1, spyhop: 0.45 },
    group: [1, 3],
    calves: true,
    arcs: [3, 6],
    arcT: 5.6,
    gap: [8, 14],
    down: [40, 85],
    turn: 0.1,
    beat: 0.35,
    flipLen: 0.12,
    flukeSpan: 0.3,
    dorsalAt: 0.6,
    song: false,
    says: [
      'the blow is low and heart-shaped, from two close blowholes',
      'gray whales have no dorsal fin, only a hump and a ridge of knuckles down the tail',
      'those pale patches are barnacles and whale lice, and they have been with it all its life',
      'it makes one of the longest migrations of any mammal, twice a year',
      'it feeds on its side, sucking up the mud, and so is worn smooth on one side',
    ],
    body: {
      W: [0, 0.035, 0.06, 0.078, 0.09, 0.095, 0.092, 0.082, 0.066, 0.048, 0.032, 0.02, 0.012, 0.007],
      T: [0, 0.028, 0.046, 0.062, 0.076, 0.086, 0.088, 0.08, 0.064, 0.046, 0.03, 0.019, 0.012, 0.007],
      B: [0, 0.03, 0.05, 0.066, 0.08, 0.09, 0.09, 0.08, 0.064, 0.046, 0.03, 0.019, 0.011, 0.007],
    },
  },
  minke: {
    name: 'minke whale',
    length: [6.5, 9],
    speed: [1.8, 3.6],
    blowHeight: 1.6,
    blowShape: 'bush',
    dive: 'roll',
    breach: 0.3,
    moves: { breach: 0.3, slap: 0, pec: 0, spyhop: 0.2 },
    group: [1, 1],
    calves: false,
    arcs: [3, 6],
    arcT: 3.8,
    gap: [5, 9],
    down: [26, 55],
    turn: 0.25,
    beat: 0.6,
    flipLen: 0.12,
    flukeSpan: 0.2,
    dorsalAt: 0.66,
    song: false,
    says: [
      'the minke is the smallest of the big whales, and usually comes alone',
      'the blow is so small it is often missed, so watch for the pointed snout and the hooked fin',
      'there is a white band across each flipper',
      'it shows its back and its fin together, and seldom its tail',
      'minkes are curious, and they will sometimes come right up to a boat',
    ],
    body: {
      W: [0, 0.022, 0.042, 0.058, 0.068, 0.072, 0.07, 0.062, 0.05, 0.036, 0.024, 0.015, 0.009, 0.005],
      T: [0, 0.018, 0.036, 0.05, 0.06, 0.068, 0.068, 0.062, 0.05, 0.036, 0.024, 0.015, 0.009, 0.005],
      B: [0, 0.02, 0.038, 0.052, 0.064, 0.07, 0.07, 0.062, 0.05, 0.036, 0.022, 0.014, 0.008, 0.005],
    },
  },
  blue: {
    name: 'blue whale',
    length: [22, 27],
    speed: [1.4, 2.8],
    blowHeight: 6.5,
    blowShape: 'column', // one tall straight column
    dive: 'fluke',
    breach: 0.05,
    moves: { breach: 0.05, slap: 0, pec: 0, spyhop: 0 },
    group: [1, 2],
    calves: true,
    arcs: [4, 7],
    arcT: 7.4,
    gap: [10, 16],
    down: [70, 120],
    turn: 0.07,
    beat: 0.25,
    flipLen: 0.15,
    flukeSpan: 0.22,
    dorsalAt: 0.76,
    song: true,
    says: [
      'the blow is a tall, thin column, as high as a house',
      'the blue whale is the largest animal that has ever lived',
      'the dorsal fin is tiny and far back, and it shows long after the blow',
      'its heart is the size of a small car',
      'it is mottled blue-gray, and looks blue under the water',
    ],
    body: {
      W: [0, 0.04, 0.062, 0.07, 0.074, 0.076, 0.076, 0.07, 0.058, 0.042, 0.028, 0.018, 0.01, 0.006],
      T: [0, 0.024, 0.042, 0.052, 0.06, 0.066, 0.07, 0.068, 0.056, 0.04, 0.027, 0.017, 0.01, 0.006],
      B: [0, 0.028, 0.046, 0.056, 0.064, 0.07, 0.072, 0.068, 0.056, 0.04, 0.026, 0.016, 0.009, 0.006],
    },
  },
};

export const KINDS = Object.keys(SPECIES);

// An outline's value at u (0..1 from the nose), straight between its knots.
export function outline(table, u) {
  if (u <= 0) return table[0];
  if (u >= 1) return table[table.length - 1];
  let i = 1;
  while (i < BODY_U.length - 1 && BODY_U[i] < u) i++;
  const t = (u - BODY_U[i - 1]) / (BODY_U[i] - BODY_U[i - 1]);
  return lerp(table[i - 1], table[i], clamp(t, 0, 1));
}

// How deep a whale is through the middle of its body, as a fraction of its
// length (top and bottom together), at u from the nose.
export const girth = (kind, u) => outline(SPECIES[kind].body.T, u) + outline(SPECIES[kind].body.B, u);

// ── Where each kind lives ────────────────────────────────────────────────────
// Boxes of real sea [south, north, west, east] (degrees), the first that
// holds the place winning, each with how likely each kind is there: the
// whales of that coast as the whale-watching trade there knows them. What is
// left over is a belt by latitude.
const PLACES = [
  // the Pacific Northwest, from Oregon to the Strait of Georgia: grays going by,
  // humpbacks in summer, the resident and visiting orcas
  { name: 'Pacific Northwest', box: [40, 51, -132, -122], odds: { gray: 0.36, humpback: 0.32, orca: 0.32 } },
  // Alaska and the Gulf: humpbacks and orcas
  { name: 'Alaska', box: [51, 62, -170, -128], odds: { humpback: 0.52, orca: 0.34, gray: 0.08, minke: 0.06 } },
  // California: blues and humpbacks offshore, grays going by the coast, orcas now and then
  { name: 'California', box: [32, 40, -126, -116], odds: { blue: 0.24, humpback: 0.3, gray: 0.3, orca: 0.1, minke: 0.06 } },
  // Baja and the Sea of Cortez
  { name: 'Baja', box: [22, 32, -118, -105], odds: { gray: 0.3, blue: 0.3, humpback: 0.3, orca: 0.05, minke: 0.05 } },
  // Hawaii: the humpbacks come to breed in winter
  { name: 'Hawaii', box: [18, 23.5, -161, -154], odds: { humpback: 0.88, orca: 0.04, minke: 0.08 } },
  // Sri Lanka, off the south coast: the blues that don't migrate
  { name: 'Sri Lanka', box: [4, 10, 78, 83], odds: { blue: 0.78, humpback: 0.07, orca: 0.07, minke: 0.08 } },
  // the Azores
  { name: 'Azores', box: [34, 41, -33, -24], odds: { blue: 0.32, minke: 0.24, humpback: 0.2, orca: 0.24 } },
  // the Gulf of St. Lawrence and Newfoundland
  { name: 'St. Lawrence', box: [46, 52, -70, -52], odds: { blue: 0.3, humpback: 0.3, minke: 0.3, orca: 0.1 } },
  // New England and the Gulf of Maine
  { name: 'Gulf of Maine', box: [39, 46, -72, -62], odds: { humpback: 0.58, minke: 0.34, orca: 0.04, blue: 0.04 } },
  // Iceland, Norway and the north
  { name: 'North Atlantic', box: [58, 75, -30, 35], odds: { orca: 0.38, humpback: 0.38, minke: 0.24 } },
  // East Australia and New Zealand: the humpbacks' highway
  { name: 'Australia', box: [-47, -12, 142, 180], odds: { humpback: 0.74, minke: 0.1, orca: 0.1, blue: 0.06 } },
  // the Antarctic
  { name: 'Antarctica', box: [-90, -58, -180, 180], odds: { orca: 0.3, humpback: 0.38, minke: 0.32 } },
];

// What lives in each belt of the sea where no coast is known: the cold north,
// the temperate middle, the tropics.
const BELTS = [
  { upto: 45, odds: { orca: 0.34, minke: 0.3, humpback: 0.36 } },
  { upto: 28, odds: { humpback: 0.4, minke: 0.34, orca: 0.14, blue: 0.12 } },
  { upto: 0, odds: { humpback: 0.5, minke: 0.3, orca: 0.1, blue: 0.1 } },
];

const inBox = (b, lat, lon) => lat >= b[0] && lat <= b[1] && lon >= b[2] && lon <= b[3];

// The odds of each kind (summing to 1) at a real latitude and longitude.
export function oddsAt(lat, lon) {
  let odds = null;
  for (const p of PLACES) {
    if (inBox(p.box, lat, lon)) {
      odds = p.odds;
      break;
    }
  }
  if (!odds) {
    const a = Math.abs(lat);
    odds = (BELTS.find((b) => a >= b.upto) || BELTS[BELTS.length - 1]).odds;
  }
  const total = Object.values(odds).reduce((s, v) => s + v, 0);
  const out = {};
  for (const k of Object.keys(odds)) out[k] = odds[k] / total;
  return out;
}

// Which kind of whale you meet at a real place: lat and lon in degrees, rnd a
// function giving 0..1 (Math.random if left out). Always one in SPECIES.
export function speciesFor(lat, lon, rnd = Math.random) {
  const odds = oddsAt(lat, lon);
  let x = rnd();
  let last = 'humpback';
  for (const k of Object.keys(odds)) {
    last = k;
    x -= odds[k];
    if (x < 0) return k;
  }
  return last;
}

// How big a whale is of its kind, 0 (the least) .. 1 (the most), from its
// length.
export const bigness = (kind, length) => {
  const [lo, hi] = SPECIES[kind].length;
  return clamp((length - lo) / (hi - lo), 0, 1);
};

// Each kind can say how likely it is at a real place: SPECIES.humpback.where(lat, lon) -> 0..1.
for (const k of KINDS) SPECIES[k].where = (lat, lon) => oddsAt(lat, lon)[k] ?? 0;
