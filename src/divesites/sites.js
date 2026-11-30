// Where the dive spots are: something to see on the bed of a deep lake or the
// sea, grown from the seed.
//
// Read off the land, never written into it: nothing here changes what the
// seed grows, so no cabin moves when a wreck turns up under the lake beside
// it. The world is cut into squares DIVE.cell on a side, and a square holds
// one spot or none: by chance, and by whether it has open water deep enough
// to dive in, with a bed flat enough to lay something on, clear of the
// shore. Of the candidates in a square the best is taken: the nearest to a
// good depth to dive (not so shallow that it is a paddle, not so deep that
// the light has gone), on the flattest ground.
//
// What it is depends on the water. A lake has a wreck (a little launch that
// went down at its moorings), a drowned stand of timber (trees that were
// standing when the water came up) or the pilings of a wharf; the sea has a
// wreck (a coaster, ribs and bow), a reef of rock hung with growth, or the
// ruins of something a long way older than anyone's records.
//
// A square any of which is within reach of a real place brought in from a
// photo has no spot (keepOff: world/landforms.js reaches): told from the
// hikes' cards alone, so a square's spot never waits on, or changes with, a
// hike's land arriving. Where a spot's land hasn't come yet (the real Earth's
// tile under it) asking throws NotYet (core/notYet.ts), and nothing is kept.
//
// No three.js in here: the tests read it.
//
// A spot (cell()):
//   id, i, j       'dive:3:-1', and its square
//   x, z           where it lies, on the bed
//   bed, level     m: the bed's height there, and the water's over it
//   depth          m of water over it
//   salt           in the sea (else fresh water)
//   kind           'wreck', 'timber', 'pilings' (fresh); 'wreck', 'reef', 'ruins' (salt)
//   name           what it's called on the map
//   yaw            which way it lies
//   size           how big, 0.85..1.2 times the standard
//   seed           for what it's made of: the same every time

import { mulberry32, hash2i, lerp } from '../noise.js';

export const DIVE = {
  cell: 360, // m: one spot at most to a square this size
  chance: 0.6, // that a square has one, if it has water for it
  inset: 50, // m: a spot is at least this far inside its square
  step: 24, // m between the places looked at
  depth: [4, 38], // m of water that will do
  best: 14, // m: the depth that scores best
  room: { r: 14, ring: 8, off: 4, shore: 1.5 }, // the bed within this far (m) is open water, the least this deep (m), and its depth differs from the middle's by no more than this (m)
  kinds: {
    fresh: [['wreck', 0.4], ['timber', 0.35], ['pilings', 0.25]],
    salt: [['wreck', 0.35], ['reef', 0.4], ['ruins', 0.25]],
  },
};

export const SHIP_DEPTH = 11; // m of water a sea wreck needs to be the wooden ship: her masts reach 18 m, lying on her side

// How far (m) from a spot's middle nothing grows on the bed: the weed and kelp
// that grow everywhere keep off it, so it can be seen.
export const clearRadius = (spot) => (spot.kind === 'wreck' && spot.salt && spot.depth >= SHIP_DEPTH ? 20 : 14);

const SALT = 0x4d1e;
const wrap = (k, n) => ((k % n) + n) % n;

// A wreck is named after the boat. The rest are a word out of the water's
// own country and what sort of place it is. Each goes round a lattice on the
// square (i + 4j, of 16), so no two squares within three of each other either
// way share a word.
const BOATS = ['Annie B', 'Lena May', 'Osprey', 'Marguerite', 'Dolly Varden', 'Kittiwake', 'Ruth Ellen', 'Gannet', 'Silver Spray', 'Wanderer', 'Bessie Lou', 'Heron', 'Mary Alden', 'Northern Light', 'Teal', 'Cormorant'];
const WORDS = {
  fresh: ['Pike', 'Perch', 'Heron', 'Loon', 'Caddis', 'Otter', 'Mink', 'Trout', 'Merganser', 'Bullhead', 'Dragonfly', 'Cattail', 'Beaver', 'Osprey', 'Sturgeon', 'Kingfisher'],
  salt: ['Anemone', 'Wolf-eel', 'Octopus', 'Rockfish', 'Sea Star', 'Urchin', 'Lingcod', 'Sculpin', 'Nudibranch', 'Cormorant', 'Sea Lion', 'Gunnel', 'Cabezon', 'Kelp', 'Scallop', 'Skate'],
};
const SORTS = { timber: ['Timbers', 'Drowned Wood', 'Snags', 'Sunken Forest'], pilings: ['Pilings', 'Old Wharf', 'Landing', 'Stumps'], reef: ['Reef', 'Pinnacle', 'Gardens', 'Wall'], ruins: ['Ruins', 'Columns', 'Steps', 'Stones'] };
export function spotName(seed, i, j, kind, salt) {
  const n = i + j * 4 + seed;
  if (kind === 'wreck') return `Wreck of the ${BOATS[wrap(n, BOATS.length)]}`;
  const words = WORDS[salt ? 'salt' : 'fresh'];
  const s = SORTS[kind];
  return `${words[wrap(n, words.length)]} ${s[wrap(i * 3 + j + (seed >> 3), s.length)]}`;
}

// What a spot holds, as the map says it.
export const NOTES = {
  wreck: (s) => `The wreck of a ${s.salt ? 'coaster, ribs and bow standing up off the bed' : 'little launch that went down at its moorings'}, ${Math.round(s.depth)} m down.`,
  timber: (s) => `A stand of trees that were standing when the water came up, ${Math.round(s.depth)} m down.`,
  pilings: (s) => `The pilings of an old wharf, and what fell off it, ${Math.round(s.depth)} m down.`,
  reef: (s) => `A rock reef hung with growth, ${Math.round(s.depth)} m down.`,
  ruins: (s) => `Cut stone, columns and steps, a long way older than anyone's records, ${Math.round(s.depth)} m down.`,
};

export class DiveSites {
  // gen: the WorldGen; keepOff(x0, z0, x1, z1): is any of that somewhere no
  // spot may be (a real place's reach)?
  /** @param {any} gen @param {{ keepOff?: (x0: number, z0: number, x1: number, z1: number) => boolean }} [options] */
  constructor(gen, { keepOff = () => false } = {}) {
    this.gen = gen;
    this.keepOff = keepOff;
    this.cells = new Map(); // "i:j" -> spot or null
  }

  // The spot in square (i, j), or null (worked out the first time it's asked).
  cell(i, j) {
    const k = `${i}:${j}`;
    let s = this.cells.get(k);
    if (s === undefined) {
      s = this._look(i, j); // (throws NotYet where the land hasn't come: nothing is kept)
      this.cells.set(k, s);
    }
    return s;
  }

  // ...or undefined if it hasn't been worked out yet.
  known(i, j) {
    return this.cells.get(`${i}:${j}`);
  }

  // The square (i, j) a point is in.
  static square(x, z) {
    return [Math.floor(x / DIVE.cell), Math.floor(z / DIVE.cell)];
  }

  // The spot with this id, or null.
  byId(id) {
    const m = /^dive:(-?\d+):(-?\d+)$/.exec(String(id));
    return m ? this.cell(Number(m[1]), Number(m[2])) : null;
  }

  // Spots already worked out that lie in a rectangle of the world.
  within(x0, z0, x1, z1) {
    const C = DIVE.cell;
    const out = [];
    for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) {
      for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) {
        const s = this.known(i, j);
        if (s && s.x >= x0 && s.x <= x1 && s.z >= z0 && s.z <= z1) out.push(s);
      }
    }
    return out;
  }

  // The water at (x, z): { bed, level, depth, salt } if it is open water of
  // a lake or the sea, else null.
  water(x, z) {
    const g = this.gen;
    const bed = g.height(x, z);
    const w = g.water; // (what the call above left there)
    if (!w.region || (w.kind !== 'lake' && w.kind !== 'sea')) return null;
    return { bed, level: w.level, depth: w.level - bed, salt: w.kind === 'sea' };
  }

  _look(i, j) {
    const C = DIVE.cell;
    const rng = mulberry32(hash2i(i, j, (this.gen.seed ^ SALT) | 0));
    const chance = rng();
    const pick = rng();
    const yaw = rng() * Math.PI * 2;
    const size = lerp(0.85, 1.2, rng());
    const pad = DIVE.room.r + 10;
    if (this.keepOff(i * C - pad, j * C - pad, (i + 1) * C + pad, (j + 1) * C + pad)) return null;
    if (chance > DIVE.chance) return null;
    let best = null;
    for (let z = j * C + DIVE.inset; z <= (j + 1) * C - DIVE.inset; z += DIVE.step) {
      for (let x = i * C + DIVE.inset; x <= (i + 1) * C - DIVE.inset; x += DIVE.step) {
        const c = this._candidate(x, z);
        if (c && (!best || c.score > best.score)) best = c;
      }
    }
    if (!best) return null;
    const table = DIVE.kinds[best.salt ? 'salt' : 'fresh'];
    let kind = table[table.length - 1][0];
    let acc = 0;
    for (const [k, p] of table) {
      acc += p;
      if (pick < acc) {
        kind = k;
        break;
      }
    }
    const seed = hash2i(i + 7, j - 3, (this.gen.seed ^ (SALT + 1)) | 0);
    return {
      id: `dive:${i}:${j}`,
      i,
      j,
      x: best.x,
      z: best.z,
      bed: best.bed,
      level: best.level,
      depth: best.depth,
      salt: best.salt,
      kind,
      name: spotName(this.gen.seed, i, j, kind, best.salt),
      yaw,
      size,
      seed,
    };
  }

  // How good a spot (x, z) is to lay something on: or null if it won't do.
  _candidate(x, z) {
    const R = DIVE.room;
    const mid = this.water(x, z);
    if (!mid || mid.depth < DIVE.depth[0] || mid.depth > DIVE.depth[1]) return null;
    // open water all round, a flat bed under it, and no shore near
    let worst = 0;
    for (let k = 0; k < R.ring; k++) {
      const a = (k / R.ring) * Math.PI * 2;
      const w = this.water(x + Math.cos(a) * R.r, z + Math.sin(a) * R.r);
      if (!w || w.salt !== mid.salt || w.depth < R.shore) return null;
      worst = Math.max(worst, Math.abs(w.depth - mid.depth));
      if (worst > R.off) return null;
    }
    const score = -Math.abs(mid.depth - DIVE.best) / DIVE.best - worst / R.off;
    return { x, z, ...mid, score };
  }
}
