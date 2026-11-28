// Noise for the shaders, as a texture that tiles: four channels of fractal
// gradient noise, each periodic over the texture. The world here is laid out
// along the road (s, d), and s is handed to the shaders wrapped to
// S_PERIOD metres so that it keeps its precision in 32-bit floats; any
// pattern drawn with this, at a size that divides S_PERIOD, wraps with it
// and shows no seam. (mx_noise would not.)
import { DataTexture, RGBAFormat, UnsignedByteType, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from 'three/webgpu';
import { texture, vec2 } from 'three/tsl';

export const S_PERIOD = 2048;     // metres: s as the shaders see it wraps at this
const SIZE = 256;

// Periodic gradient noise on a lattice of `cells` cells across the tile.
function periodic(cells, seed) {
  const g = new Float32Array(cells * cells * 2);
  let r = seed * 2654435761 >>> 0;
  for (let i = 0; i < cells * cells; i++) {
    r = (r * 1664525 + 1013904223) >>> 0;
    const a = (r / 4294967296) * Math.PI * 2;
    g[i * 2] = Math.cos(a);
    g[i * 2 + 1] = Math.sin(a);
  }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const dot = (cx, cy, dx, dy) => {
      const k = (((cy % cells) + cells) % cells) * cells + (((cx % cells) + cells) % cells);
      return g[k * 2] * dx + g[k * 2 + 1] * dy;
    };
    const u = fade(fx);
    const v = fade(fy);
    const a = dot(ix, iy, fx, fy);
    const b = dot(ix + 1, iy, fx - 1, fy);
    const c = dot(ix, iy + 1, fx, fy - 1);
    const d = dot(ix + 1, iy + 1, fx - 1, fy - 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function makeTexture() {
  const data = new Uint8Array(SIZE * SIZE * 4);
  // Each channel: a different base lattice, four octaves.
  const bases = [4, 6, 8, 12];
  for (let ch = 0; ch < 4; ch++) {
    const octaves = [0, 1, 2, 3].map((o) => periodic(bases[ch] << o, ch * 17 + o * 5 + 3));
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        let sum = 0;
        let amp = 0.5;
        for (let o = 0; o < 4; o++) {
          const cells = bases[ch] << o;
          sum += amp * octaves[o]((x / SIZE) * cells, (y / SIZE) * cells);
          amp *= 0.5;
        }
        data[(y * SIZE + x) * 4 + ch] = Math.max(0, Math.min(255, Math.round((sum * 1.25 + 0.5) * 255)));
      }
    }
  }
  const t = new DataTexture(data, SIZE, SIZE, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export const noiseMap = makeTexture();

// Four noises in 0..1 (about 0.5 on average) at p (metres, wrapped as s is),
// at a tile `size` metres across (a size that divides S_PERIOD).
export const tnoise = (p, size) => texture(noiseMap, vec2(p).div(size));
