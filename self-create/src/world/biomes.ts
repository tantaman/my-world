/**
 * Pure headless deterministic biome, terrain height, water, and dirt-trail
 * field evaluator for the infinite cel-shaded open wilderness.
 *
 * All functions are allocation-free on hot paths and strictly deterministic
 * for any `(seed, x, z)` coordinate across unlimited distances.
 */

export type BiomeId = 'fields' | 'forest' | 'meadow' | 'swamp';

export type Vec3 = readonly [number, number, number];

export interface BiomePalette {
  readonly id: BiomeId;
  readonly name: string;
  readonly badgeColor: string;
  readonly mapHex: string;
  readonly sky: Vec3;
  readonly fog: Vec3;
  readonly shadowColor: Vec3;
  readonly shadowOpacity: number;
  readonly groundA: Vec3;
  readonly groundB: Vec3;
  readonly groundShade: Vec3;
  readonly trailColor: Vec3;
  readonly trailShade: Vec3;
  readonly heightScale: number;
  readonly heightOffset: number;
}

export const WATER_LEVEL = -0.26;
export const SPAWN_SAFE_RADIUS = 13.5;

function hex(h: string): Vec3 {
  const s = h.replace('#', '');
  return [
    parseInt(s.slice(0, 2), 16) / 255,
    parseInt(s.slice(2, 4), 16) / 255,
    parseInt(s.slice(4, 6), 16) / 255,
  ];
}

export const BIOME_PALETTES: Readonly<Record<BiomeId, BiomePalette>> = Object.freeze({
  fields: {
    id: 'fields',
    name: 'Golden Fields',
    badgeColor: '#d99b26',
    mapHex: '#d9cf6e',
    sky: hex('#f2ecd9'),
    fog: hex('#f2ecd9'),
    shadowColor: hex('#4f4530'),
    shadowOpacity: 0.21,
    groundA: hex('#cbd669'),
    groundB: hex('#e6c963'),
    groundShade: hex('#9ea845'),
    trailColor: hex('#e8d2a6'),
    trailShade: hex('#c7ae7f'),
    heightScale: 1.65,
    heightOffset: 0.12,
  },
  forest: {
    id: 'forest',
    name: 'Emerald Forest',
    badgeColor: '#2f8548',
    mapHex: '#639e4c',
    sky: hex('#dbeee2'),
    fog: hex('#dbeee2'),
    shadowColor: hex('#263d30'),
    shadowOpacity: 0.24,
    groundA: hex('#6ca34a'),
    groundB: hex('#55873a'),
    groundShade: hex('#466e2e'),
    trailColor: hex('#cfb68c'),
    trailShade: hex('#a68e66'),
    heightScale: 2.35,
    heightOffset: 0.35,
  },
  meadow: {
    id: 'meadow',
    name: 'Flower Meadow',
    badgeColor: '#db5a92',
    mapHex: '#a3d977',
    sky: hex('#e6f3fc'),
    fog: hex('#e6f3fc'),
    shadowColor: hex('#394c54'),
    shadowOpacity: 0.19,
    groundA: hex('#a5dc6e'),
    groundB: hex('#c4e880'),
    groundShade: hex('#7eb54a'),
    trailColor: hex('#f2e1bc'),
    trailShade: hex('#d1bd94'),
    heightScale: 1.35,
    heightOffset: 0.08,
  },
  swamp: {
    id: 'swamp',
    name: 'Misty Swamp',
    badgeColor: '#378278',
    mapHex: '#527d6d',
    sky: hex('#d3e3dc'),
    fog: hex('#d3e3dc'),
    shadowColor: hex('#1e3330'),
    shadowOpacity: 0.24,
    groundA: hex('#5d826e'),
    groundB: hex('#486b5c'),
    groundShade: hex('#375447'),
    trailColor: hex('#9e9278'),
    trailShade: hex('#786e58'),
    heightScale: 1.15,
    heightOffset: -0.36,
  },
});

export const ALL_BIOMES: readonly BiomeId[] = ['fields', 'forest', 'meadow', 'swamp'];

// ── Fast Deterministic 2D Hashing & Value-Gradient fBm ───────────────────

export function hash2i(seed: number, ix: number, iz: number): number {
  let h = (seed ^ Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hash2u(seed: number, ix: number, iz: number): number {
  let h = (seed ^ Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Smooth 2D value noise in [0, 1]. */
export function valueNoise2(seed: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fz = fade(z - iz);
  const v00 = hash2i(seed, ix, iz);
  const v10 = hash2i(seed, ix + 1, iz);
  const v01 = hash2i(seed, ix, iz + 1);
  const v11 = hash2i(seed, ix + 1, iz + 1);
  return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fz);
}

/** Multi-octave fBm in [0, 1]. */
export function fbm2(seed: number, x: number, z: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2(seed + i * 1013, x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

export interface BiomeWeights {
  readonly fields: number;
  readonly forest: number;
  readonly meadow: number;
  readonly swamp: number;
  readonly dominant: BiomeId;
}

/**
 * Evaluates smooth normalized weights across all 4 biomes at `(x, z)`.
 * Near the origin `(0, 0)` we anchor a sunny Flower Meadow crossroads with
 * all 4 biomes reachable within ~55–85m in different directions so exploration
 * immediately rewards heading around any bend!
 */
export function sampleBiomeWeights(seed: number, x: number, z: number): BiomeWeights {
  const scale = 0.0082; // ~120m biome spans for satisfying discovery pace
  const wx = x + (fbm2(seed + 17, x * 0.014, z * 0.014, 2) - 0.5) * 28;
  const wz = z + (fbm2(seed + 53, x * 0.014, z * 0.014, 2) - 0.5) * 28;

  let temp = fbm2(seed + 101, wx * scale, wz * scale, 3);
  let moist = fbm2(seed + 211, wx * scale, wz * scale, 3);

  // Gentle local directional bias within 140m of spawn so N=Meadow, S=Fields, W=Forest, E=Swamp
  // all appear reliably on first adventure, before giving way to pure infinite fBm beyond!
  const d = Math.hypot(x, z);
  const localFade = 1 - smoothstep(65, 165, d);
  if (localFade > 0.001) {
    const nx = d > 1 ? x / Math.max(48, d) : 0;
    const nz = d > 1 ? z / Math.max(48, d) : 0;
    // Temp: +Z (South) warm (fields), -Z (North) mild-cool (meadow/forest)
    // Moist: +X (East) wet (swamp), -X (West) mid-wet (forest)
    const biasTemp = 0.52 + nz * 0.34 - nx * 0.08;
    const biasMoist = 0.44 + nx * 0.38 - nz * 0.16;
    temp = lerp(temp, Math.max(0, Math.min(1, biasTemp)), localFade * 0.68);
    moist = lerp(moist, Math.max(0, Math.min(1, biasMoist)), localFade * 0.68);
  }

  // Smooth bilinear quadrant weights with crisp transition edge around 0.5
  const sharp = 7.5;
  const warm = 1 / (1 + Math.exp(-sharp * (temp - 0.50)));
  const wet = 1 / (1 + Math.exp(-sharp * (moist - 0.50)));

  // Warm+Dry -> fields, Cool+Dry -> meadow, Cool+Wet -> forest, Warm+Wet -> swamp
  let fields = warm * (1 - wet);
  let meadow = (1 - warm) * (1 - wet);
  let forest = (1 - warm) * wet;
  let swamp = warm * wet;

  // Keep the starter crossroads right around (0, 0) bright Flower Meadow
  const spawnBlend = 1 - smoothstep(10, 26, d);
  if (spawnBlend > 0) {
    fields *= 1 - spawnBlend;
    forest *= 1 - spawnBlend;
    swamp *= 1 - spawnBlend;
    meadow = meadow * (1 - spawnBlend) + spawnBlend;
  }

  const total = fields + forest + meadow + swamp || 1;
  fields /= total;
  forest /= total;
  meadow /= total;
  swamp /= total;

  let dominant: BiomeId = 'meadow';
  let best = meadow;
  if (fields > best) { best = fields; dominant = 'fields'; }
  if (forest > best) { best = forest; dominant = 'forest'; }
  if (swamp > best) { dominant = 'swamp'; }

  return { fields, forest, meadow, swamp, dominant };
}

export function sampleBiome(seed: number, x: number, z: number): BiomeId {
  return sampleBiomeWeights(seed, x, z).dominant;
}

/**
 * Returns `[0, 1]` dirt footpath intensity. Two domain-warped ribbons cross
 * right through `(0, 0)` and wind infinitely across all biomes so players always
 * have scenic paths inviting them around the next bend.
 */
export function sampleTrailFactor(seed: number, x: number, z: number): number {
  // Subtle spawn clearing plaza circle right at (0, 0)
  const d0 = Math.hypot(x, z);
  const plaza = 1 - smoothstep(4.2, 6.4, d0);

  // Domain-warped repeating highway ribbons (~88m cell pitch) intersecting at origin
  const warpX = (fbm2(seed + 409, x * 0.022, z * 0.022, 2) - 0.5) * 18.0;
  const warpZ = (fbm2(seed + 521, x * 0.022, z * 0.022, 2) - 0.5) * 18.0;
  const fadeOrigin = smoothstep(4, 18, d0);
  const period = 92;

  const gx = (((x + warpX * fadeOrigin) + period * 0.5) % period + period) % period - period * 0.5;
  const gz = (((z + warpZ * fadeOrigin) + period * 0.5) % period + period) % period - period * 0.5;

  const roadA = 1 - smoothstep(1.35, 2.55, Math.abs(gx));
  const roadB = 1 - smoothstep(1.35, 2.55, Math.abs(gz));

  return Math.max(plaza, roadA, roadB);
}

/**
 * Smooth continuous terrain height at `(x, z)` in meters.
 * Guaranteed flat near `(0, 0)` spawn crossroads and softly flattened along
 * dirt trails so running and fighting feel crisp and never snaggy.
 */
export function sampleTerrainHeight(seed: number, x: number, z: number): number {
  const bw = sampleBiomeWeights(seed, x, z);
  const hScale =
    bw.fields * BIOME_PALETTES.fields.heightScale +
    bw.forest * BIOME_PALETTES.forest.heightScale +
    bw.meadow * BIOME_PALETTES.meadow.heightScale +
    bw.swamp * BIOME_PALETTES.swamp.heightScale;
  const hOff =
    bw.fields * BIOME_PALETTES.fields.heightOffset +
    bw.forest * BIOME_PALETTES.forest.heightOffset +
    bw.meadow * BIOME_PALETTES.meadow.heightOffset +
    bw.swamp * BIOME_PALETTES.swamp.heightOffset;

  const broad = fbm2(seed + 701, x * 0.022, z * 0.022, 3) - 0.45;
  const detail = (valueNoise2(seed + 829, x * 0.075, z * 0.075) - 0.5) * 0.28;
  let h = broad * hScale + detail + hOff;

  // Carve shallow bog pools inside Misty Swamp
  if (bw.swamp > 0.25) {
    const pond = valueNoise2(seed + 919, x * 0.048, z * 0.048);
    if (pond < 0.44) {
      const dip = smoothstep(0.44, 0.20, pond) * bw.swamp;
      h -= dip * 0.72;
    }
  }

  // Keep footpaths raised cleanly just above swamp water and gently leveled
  const trail = sampleTrailFactor(seed, x, z);
  if (trail > 0.01) {
    const safeH = Math.max(WATER_LEVEL + 0.24, h * 0.72);
    h = lerp(h, safeH, trail * 0.65);
  }

  // Smooth flat welcoming spawn clearing around (0, 0)
  const d0 = Math.hypot(x, z);
  const flat = 1 - smoothstep(SPAWN_SAFE_RADIUS * 0.65, SPAWN_SAFE_RADIUS * 1.45, d0);
  h *= 1 - flat;

  return h;
}

/** Smooth analytical world-space surface normal for seamless chunk boundaries. */
export function sampleTerrainNormal(seed: number, x: number, z: number): [number, number, number] {
  const eps = 0.6;
  const hL = sampleTerrainHeight(seed, x - eps, z);
  const hR = sampleTerrainHeight(seed, x + eps, z);
  const hD = sampleTerrainHeight(seed, x, z - eps);
  const hU = sampleTerrainHeight(seed, x, z + eps);
  const nx = hL - hR;
  const ny = eps * 2;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/** Blended terrain vertex colors `(lit, shade)` in sRGB `0..1`. */
export function sampleTerrainColor(
  seed: number,
  x: number,
  z: number,
  height: number,
): { color: [number, number, number]; shade: [number, number, number] } {
  const bw = sampleBiomeWeights(seed, x, z);
  const patch = smoothstep(0.30, 0.72, fbm2(seed + 613, x * 0.065, z * 0.065, 2));

  let r = 0, g = 0, b = 0;
  let sr = 0, sg = 0, sb = 0;
  const accum = (p: BiomePalette, w: number) => {
    if (w <= 0.0001) return;
    r += lerp(p.groundA[0], p.groundB[0], patch) * w;
    g += lerp(p.groundA[1], p.groundB[1], patch) * w;
    b += lerp(p.groundA[2], p.groundB[2], patch) * w;
    sr += p.groundShade[0] * w;
    sg += p.groundShade[1] * w;
    sb += p.groundShade[2] * w;
  };
  accum(BIOME_PALETTES.fields, bw.fields);
  accum(BIOME_PALETTES.forest, bw.forest);
  accum(BIOME_PALETTES.meadow, bw.meadow);
  accum(BIOME_PALETTES.swamp, bw.swamp);

  // Subtle hilltop sunlit warmth
  const crest = smoothstep(0.9, 2.4, height) * 0.08;
  r = Math.min(1, r + crest);
  g = Math.min(1, g + crest * 0.9);
  b = Math.min(1, b + crest * 0.4);

  // Damp shoreline darkening right near swamp water level
  const wetRim = 1 - smoothstep(WATER_LEVEL - 0.05, WATER_LEVEL + 0.18, height);
  if (wetRim > 0.001) {
    r = lerp(r, 0.25, wetRim * 0.55);
    g = lerp(g, 0.36, wetRim * 0.45);
    b = lerp(b, 0.33, wetRim * 0.42);
  }

  // Blend crisp sandy-cream dirt footpath
  const trail = smoothstep(0.18, 0.72, sampleTrailFactor(seed, x, z));
  if (trail > 0.001) {
    const tr =
      bw.fields * BIOME_PALETTES.fields.trailColor[0] +
      bw.forest * BIOME_PALETTES.forest.trailColor[0] +
      bw.meadow * BIOME_PALETTES.meadow.trailColor[0] +
      bw.swamp * BIOME_PALETTES.swamp.trailColor[0];
    const tg =
      bw.fields * BIOME_PALETTES.fields.trailColor[1] +
      bw.forest * BIOME_PALETTES.forest.trailColor[1] +
      bw.meadow * BIOME_PALETTES.meadow.trailColor[1] +
      bw.swamp * BIOME_PALETTES.swamp.trailColor[1];
    const tb =
      bw.fields * BIOME_PALETTES.fields.trailColor[2] +
      bw.forest * BIOME_PALETTES.forest.trailColor[2] +
      bw.meadow * BIOME_PALETTES.meadow.trailColor[2] +
      bw.swamp * BIOME_PALETTES.swamp.trailColor[2];
    const tsr =
      bw.fields * BIOME_PALETTES.fields.trailShade[0] +
      bw.forest * BIOME_PALETTES.forest.trailShade[0] +
      bw.meadow * BIOME_PALETTES.meadow.trailShade[0] +
      bw.swamp * BIOME_PALETTES.swamp.trailShade[0];
    const tsg =
      bw.fields * BIOME_PALETTES.fields.trailShade[1] +
      bw.forest * BIOME_PALETTES.forest.trailShade[1] +
      bw.meadow * BIOME_PALETTES.meadow.trailShade[1] +
      bw.swamp * BIOME_PALETTES.swamp.trailShade[1];
    const tsb =
      bw.fields * BIOME_PALETTES.fields.trailShade[2] +
      bw.forest * BIOME_PALETTES.forest.trailShade[2] +
      bw.meadow * BIOME_PALETTES.meadow.trailShade[2] +
      bw.swamp * BIOME_PALETTES.swamp.trailShade[2];

    r = lerp(r, tr, trail * 0.92);
    g = lerp(g, tg, trail * 0.92);
    b = lerp(b, tb, trail * 0.92);
    sr = lerp(sr, tsr, trail * 0.92);
    sg = lerp(sg, tsg, trail * 0.92);
    sb = lerp(sb, tsb, trail * 0.92);
  }

  return { color: [r, g, b], shade: [sr, sg, sb] };
}

/** Smooth blended sky color for seamless biome horizon transitions. */
export function sampleSkyColor(seed: number, x: number, z: number): [number, number, number] {
  const bw = sampleBiomeWeights(seed, x, z);
  return [
    bw.fields * BIOME_PALETTES.fields.sky[0] +
      bw.forest * BIOME_PALETTES.forest.sky[0] +
      bw.meadow * BIOME_PALETTES.meadow.sky[0] +
      bw.swamp * BIOME_PALETTES.swamp.sky[0],
    bw.fields * BIOME_PALETTES.fields.sky[1] +
      bw.forest * BIOME_PALETTES.forest.sky[1] +
      bw.meadow * BIOME_PALETTES.meadow.sky[1] +
      bw.swamp * BIOME_PALETTES.swamp.sky[1],
    bw.fields * BIOME_PALETTES.fields.sky[2] +
      bw.forest * BIOME_PALETTES.forest.sky[2] +
      bw.meadow * BIOME_PALETTES.meadow.sky[2] +
      bw.swamp * BIOME_PALETTES.swamp.sky[2],
  ];
}
