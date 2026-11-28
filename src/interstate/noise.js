// Seeded noise on the CPU, in double precision: what the road and the land
// are grown from. Every function here is pure: the same seed and the same
// place give the same answer, so the road can be grown again exactly.

// A hash of integers to 0..1 (from a 32-bit mix; good enough for placement).
export function hash(...n) {
  let h = 0x811c9dc5;
  for (const v of n) {
    h ^= Math.imul((v | 0) + 0x9e3779b9, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

// Smooth 1D gradient noise in about -1..1, period-free.
export function noise1(seed, x) {
  const i = Math.floor(x);
  const f = x - i;
  const g0 = hash(seed, i) * 2 - 1;
  const g1 = hash(seed, i + 1) * 2 - 1;
  return 2 * (g0 * f + (g1 * (f - 1) - g0 * f) * fade(f));
}

// Smooth 2D gradient noise in about -1..1.
export function noise2(seed, x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const grad = (cx, cy, dx, dy) => {
    const a = hash(seed, cx, cy) * Math.PI * 2;
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const u = fade(fx);
  const v = fade(fy);
  const a = grad(ix, iy, fx, fy);
  const b = grad(ix + 1, iy, fx - 1, fy);
  const c = grad(ix, iy + 1, fx, fy - 1);
  const d = grad(ix + 1, iy + 1, fx - 1, fy - 1);
  return 1.41 * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
}

// Fractal sums of the above, in about -1..1.
export function fbm1(seed, x, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise1(seed + o * 101, x * f);
    f *= 2.03;
    amp *= 0.5;
  }
  return sum / (1 - 0.5 ** octaves);
}

export function fbm2(seed, x, y, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    // (each octave turned a little, so their grids do not line up)
    const c = Math.cos(o * 0.7);
    const s = Math.sin(o * 0.7);
    sum += amp * noise2(seed + o * 131, (x * c - y * s) * f, (x * s + y * c) * f);
    f *= 2.07;
    amp *= 0.5;
  }
  return sum / (1 - 0.5 ** octaves);
}

export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;

// A smooth max and min (polynomial, over k): for rounding the kinks where
// an embankment meets the land.
export function smax(a, b, k) {
  const h = clamp(0.5 + (0.5 * (a - b)) / k);
  return lerp(b, a, h) + k * h * (1 - h);
}
export function smin(a, b, k) {
  return -smax(-a, -b, k);
}

// A small seeded random stream, for placing many things from one seed.
export function rng(...seed) {
  let s = Math.floor(hash(...seed) * 4294967296) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
