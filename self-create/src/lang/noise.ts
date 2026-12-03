/**
 * Pure, deterministic 3D gradient (Perlin), fBM, ridged, and Worley cellular noise.
 * Uses integer hashing only — zero lookup-table randomness, identical across all platforms.
 */

function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 2147483647) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// 12 classic Perlin 3D unit-edge gradient directions
function grad3(hash: number, x: number, y: number, z: number): number {
  switch (hash & 15) {
    case 0: return x + y;
    case 1: return -x + y;
    case 2: return x - y;
    case 3: return -x - y;
    case 4: return x + z;
    case 5: return -x + z;
    case 6: return x - z;
    case 7: return -x - z;
    case 8: return y + z;
    case 9: return -y + z;
    case 10: return y - z;
    case 11: return -y - z;
    case 12: return y + x;
    case 13: return -y + z;
    case 14: return y - x;
    default: return -y - z;
  }
}

/** Deterministic 3D Perlin noise roughly in [-1, 1]. */
export function perlin3(x: number, y: number, z: number, seed = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);

  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;

  const u = fade(fx);
  const v = fade(fy);
  const w = fade(fz);

  const g000 = grad3(hash3(ix, iy, iz, seed), fx, fy, fz);
  const g100 = grad3(hash3(ix + 1, iy, iz, seed), fx - 1, fy, fz);
  const g010 = grad3(hash3(ix, iy + 1, iz, seed), fx, fy - 1, fz);
  const g110 = grad3(hash3(ix + 1, iy + 1, iz, seed), fx - 1, fy - 1, fz);
  const g001 = grad3(hash3(ix, iy, iz + 1, seed), fx, fy, fz - 1);
  const g101 = grad3(hash3(ix + 1, iy, iz + 1, seed), fx - 1, fy, fz - 1);
  const g011 = grad3(hash3(ix, iy + 1, iz + 1, seed), fx, fy - 1, fz - 1);
  const g111 = grad3(hash3(ix + 1, iy + 1, iz + 1, seed), fx - 1, fy - 1, fz - 1);

  const x00 = lerp(g000, g100, u);
  const x10 = lerp(g010, g110, u);
  const x01 = lerp(g001, g101, u);
  const x11 = lerp(g011, g111, u);

  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

/** Deterministic 3D fractal Brownian motion roughly in [-1, 1]. */
export function fbm3(
  x: number,
  y: number,
  z: number,
  octaves = 4,
  lacunarity = 2.0,
  gain = 0.5,
  seed = 0,
): number {
  const count = Math.max(1, Math.min(8, Math.floor(octaves)));
  let sum = 0;
  let amp = 1.0;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < count; i++) {
    sum += amp * perlin3(x * freq, y * freq, z * freq, seed + i * 1013);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

/** Deterministic 3D ridged multifractal noise in [0, 1]. */
export function ridged3(
  x: number,
  y: number,
  z: number,
  octaves = 4,
  lacunarity = 2.0,
  gain = 0.5,
  seed = 0,
): number {
  const count = Math.max(1, Math.min(8, Math.floor(octaves)));
  let sum = 0;
  let amp = 1.0;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < count; i++) {
    const n = 1.0 - Math.abs(perlin3(x * freq, y * freq, z * freq, seed + i * 1597));
    sum += amp * n * n;
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

/** Deterministic 3D Worley (cellular) nearest-feature-point distance in ~[0, 1.5]. */
export function worley3(x: number, y: number, z: number, seed = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);

  let minDistSq = Infinity;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = ix + dx;
        const cy = iy + dy;
        const cz = iz + dz;
        const h1 = hash3(cx, cy, cz, seed);
        const h2 = hash3(cx, cy, cz, seed ^ 0x9e3779b9);
        const h3 = hash3(cx, cy, cz, seed ^ 0x85ebca6b);
        const px = cx + (h1 / 4294967296);
        const py = cy + (h2 / 4294967296);
        const pz = cz + (h3 / 4294967296);
        const ddx = px - x;
        const ddy = py - y;
        const ddz = pz - z;
        const dSq = ddx * ddx + ddy * ddy + ddz * ddz;
        if (dSq < minDistSq) minDistSq = dSq;
      }
    }
  }
  return Math.sqrt(minDistSq);
}
