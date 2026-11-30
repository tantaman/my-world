// What the steam is drawn with: puffs of cauliflower cloud, lit as a solid mass.
//
// A puff is a card that faces the camera. What it shows was worked out once,
// here, from a real volume: a cluster of round billows (a few big, some
// middling, many small knuckles) eroded by turbulence, marched through from
// the front, so each pixel of the card knows how much steam lies behind it
// (its coverage) and which way the surface it hits faces (its normal, as the
// camera sees it). The card is then lit by the sky and the sun each frame from
// that normal: bright toward the sun, grey in the creases, dark and brown in
// the belly, and, when the sun is behind it, glowing along the thin edge
// where the light comes through (the forward scatter of a cloud).
//
//   const atlas = new PuffAtlas();   a texture of VARIANTS puffs, baked a tile
//   atlas.bake();                    at a time: call once a frame until atlas.done
//   puffMaterial(atlas)              what to draw a card of them with
//
// The baking is plain arithmetic, so it needs no graphics card: the same
// puffs come out in a test as in the game.

import * as THREE from 'three';
import { SHARED, SKY } from '../render/uniforms.js';

export const VARIANTS = 8;
const COLS = 4; // puffs across the atlas
const TILE = 112; // pixels a puff is baked at
const STEPS = 22; // how many slices the volume is marched in
const SPHERES = 30;
const SMOOTH = 0.055; // how far billows run into each other

// A small seeded generator (mulberry32).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(x, y, z) {
  let n = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801) ^ Math.imul(z, 2798796415);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Value noise in -1..1.
function noise3(x, y, z) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz);
  return (l(l(l(c(0, 0, 0), c(1, 0, 0), ux), l(c(0, 1, 0), c(1, 1, 0), ux), uy), l(l(c(0, 0, 1), c(1, 0, 1), ux), l(c(0, 1, 1), c(1, 1, 1), ux), uy), uz)) * 2 - 1;
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// The billows of one puff: [x, y, z, radius] for each, in a unit ball.
function billows(seed) {
  const r = rng(seed * 7919 + 13);
  const range = (a, b) => a + (b - a) * r();
  const out = [];
  const dir = () => {
    const z = range(-1, 1);
    const a = range(0, Math.PI * 2);
    const s = Math.sqrt(1 - z * z);
    return [Math.cos(a) * s, Math.sin(a) * s, z];
  };
  const push = (c, rad) => {
    const len = Math.hypot(...c);
    const limit = 0.8 - rad;
    const k = len > limit ? limit / len : 1;
    out.push([c[0] * k, c[1] * k, c[2] * k, rad]);
  };
  push([range(-0.08, 0.08), range(-0.1, 0.06), 0], range(0.38, 0.43));
  for (let i = 0; i < 2; i++) push(dir().map((v) => v * range(0.16, 0.26)), range(0.27, 0.34));
  const mids = [];
  for (let i = 0; i < 9; i++) {
    const d = dir();
    const dist = range(0.34, 0.52);
    push([d[0] * dist, d[1] * dist * 0.92, d[2] * dist * 0.8], range(0.17, 0.27));
    mids.push(out[out.length - 1]);
  }
  // the knuckles: small billows on the surface of the middling ones
  while (out.length < SPHERES) {
    const m = mids[Math.floor(r() * mids.length)];
    const d = dir();
    const len = Math.hypot(m[0], m[1], m[2]) || 1;
    const o = [d[0] + (m[0] / len) * 0.55, d[1] + (m[1] / len) * 0.55, d[2] + (m[2] / len) * 0.55];
    const ol = Math.hypot(...o) || 1;
    const reach = m[3] * range(0.78, 1.02);
    push([m[0] + (o[0] / ol) * reach, m[1] + (o[1] / ol) * reach, m[2] + (o[2] / ol) * reach], range(0.065, 0.13));
  }
  return out;
}

// The atlas: RGBA, per pixel the surface's normal as the camera sees it (x, y
// in red and green, as 0..1), how deep the steam lies (blue), and how much
// of the card it covers (alpha).
export class PuffAtlas {
  constructor() {
    const rows = Math.ceil(VARIANTS / COLS);
    this.width = COLS * TILE;
    this.height = rows * TILE;
    this.data = new Uint8Array(this.width * this.height * 4);
    this.texture = new THREE.DataTexture(this.data, this.width, this.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.wrapS = this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.baked = 0; // how many puffs are done
  }

  get done() {
    return this.baked >= VARIANTS;
  }

  // Bake the next puff (a few tens of milliseconds): call it a frame at a time.
  bake() {
    if (this.done) return;
    const v = this.baked++;
    const tx = (v % COLS) * TILE;
    const ty = Math.floor(v / COLS) * TILE;
    const bs = billows(v + 1);
    const n = bs.length;
    const cx = new Float32Array(n);
    const cy = new Float32Array(n);
    const cz = new Float32Array(n);
    const cr = new Float32Array(n);
    bs.forEach((b, i) => {
      cx[i] = b[0];
      cy[i] = b[1];
      cz[i] = b[2];
      cr[i] = b[3];
    });
    const seed = v * 17.31 + 3.7;
    const dz = 1.9 / STEPS;
    for (let py = 0; py < TILE; py++) {
      for (let px = 0; px < TILE; px++) {
        const x = ((px + 0.5) / TILE) * 2 - 1;
        const y = 1 - ((py + 0.5) / TILE) * 2;
        const o = ((ty + py) * this.width + tx + px) * 4;
        if (x * x + y * y > 1) continue;
        let T = 1;
        let nx = 0;
        let ny = 0;
        let nz = 0;
        let depth = 0;
        let weight = 0;
        for (let s = 0; s < STEPS && T > 0.02; s++) {
          const z = 0.95 - s * dz;
          let sdf = 10;
          let near = 10;
          let at = 0;
          for (let i = 0; i < n; i++) {
            const ddx = x - cx[i];
            const ddy = y - cy[i];
            const ddz = z - cz[i];
            const d = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz) - cr[i];
            if (d < near) {
              near = d;
              at = i;
            }
            const hh = Math.max(SMOOTH - Math.abs(sdf - d), 0) / SMOOTH;
            sdf = Math.min(sdf, d) - hh * hh * SMOOTH * 0.25;
          }
          if (sdf > 0.42) continue;
          // turbulence: |noise| makes round bumps parted by creases
          const b1 = Math.abs(noise3(x * 4.6 + seed, y * 4.6, z * 4.6));
          const b2 = Math.abs(noise3(z * 9.7 + seed, x * 9.7, y * 9.7));
          const b3 = Math.abs(noise3(y * 20.5 + seed, z * 20.5, x * 20.5));
          sdf += 0.07 - (b1 * 0.19 + b2 * 0.112 + b3 * 0.056);
          const rho = smooth(0.035, -0.05, sdf) * (0.78 + 0.22 * noise3(x * 7.3 + seed, y * 7.3, z * 7.3));
          if (rho <= 0) continue;
          const a = rho * dz * 7;
          const w = T * (1 - Math.exp(-a));
          const ex = x - cx[at];
          const ey = y - cy[at];
          const ez = z - cz[at];
          const el = Math.hypot(ex, ey, ez) || 1;
          nx += (ex / el) * w;
          ny += (ey / el) * w;
          nz += (ez / el) * w;
          depth += w * z;
          weight += w;
          T *= Math.exp(-a);
        }
        const cover = 1 - T;
        const nl = Math.hypot(nx, ny, nz) || 1;
        this.data[o] = Math.round(((nx / nl) * 0.5 + 0.5) * 255);
        this.data[o + 1] = Math.round(((ny / nl) * 0.5 + 0.5) * 255);
        this.data[o + 2] = Math.round(((weight ? depth / weight : 0) * 0.5 + 0.5) * 255);
        this.data[o + 3] = Math.round(cover * 255);
      }
    }
    this.texture.needsUpdate = true;
  }
}

// ── The card ─────────────────────────────────────────────────────────────────
// Per instance: iSprite (which puff, how turned, how opaque, how eaten away),
// iTint (soot 0..1, the glow of the firebox on it). The size and place are the
// instance's matrix: its scale is the card's radius, its place the centre.
const VERT = /* glsl */ `
attribute vec4 iSprite;
attribute vec2 iTint;
uniform vec3 uSunDir;
varying vec2 vCorner;
varying vec4 vSprite;
varying vec2 vTint;
varying vec3 vSun;
varying float vDist;
void main() {
  vCorner = position.xy;
  vSprite = iSprite;
  vTint = iTint;
  vSun = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
  float radius = length(instanceMatrix[0].xyz);
  vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vDist = length(centre.xyz);
  centre.xy += position.xy * radius;
  gl_Position = projectionMatrix * centre;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D tAtlas;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform float uNight;
uniform float uAlphaCut;
varying vec2 vCorner;
varying vec4 vSprite;
varying vec2 vTint;
varying vec3 vSun;
varying float vDist;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  float cs = cos(vSprite.y), sn = sin(vSprite.y);
  vec2 r = vec2(vCorner.x * cs - vCorner.y * sn, vCorner.x * sn + vCorner.y * cs);
  if (dot(r, r) > 1.0) discard;
  float v = floor(vSprite.x + 0.5);
  vec2 tile = vec2(mod(v, ${COLS}.0), floor(v / ${COLS}.0));
  vec2 uv = (vec2(r.x, -r.y) * 0.5 + 0.5 + tile) / vec2(${COLS}.0, ${Math.ceil(VARIANTS / COLS)}.0);
  vec4 t = texture2D(tAtlas, uv);
  float cover = t.a;
  if (cover < 0.01) discard;

  // the old steam is eaten into, ragged, and thins to wisps
  float ero = vSprite.w;
  float rag = vnoise(r * 4.0 + v * 7.0) * 0.65 + vnoise(r * 11.0 + v * 3.0) * 0.35;
  float alpha = vSprite.z * cover * smoothstep(ero * 0.9 - 0.05, ero * 0.9 + 0.3, rag * 0.7 + cover * 0.55);
  if (alpha < 0.01) discard;

  // the surface's normal, turned back from the card's own frame, and a little
  // fine roughness on it, so near steam isn't smooth as a pebble
  vec2 nxy = t.rg * 2.0 - 1.0;
  nxy = vec2(nxy.x * cs + nxy.y * sn, -nxy.x * sn + nxy.y * cs);
  nxy += (vec2(vnoise(r * 17.0 + v), vnoise(r * 17.0 + v + 9.0)) - 0.5) * 0.35 * (0.4 + ero);
  float nzv = sqrt(max(0.0, 1.0 - dot(nxy, nxy)));
  vec3 n = normalize(vec3(nxy, nzv));

  vec3 L = normalize(vSun);
  float sunUp = smoothstep(-0.06, 0.16, uSunDir.y) * (1.0 - uNight);
  // facing the sun: bright, wrapped round a little, soft into the creases
  float lit = pow(clamp((dot(n, L) + 0.32) / 1.32, 0.0, 1.0), 1.35);
  // looking into the sun through it: the thin edge glows, the thick heart goes dark
  float fs = smoothstep(0.05, 0.95, -L.z);
  float edge = pow(max(1.0 - n.z, 0.0), 1.6) * (1.0 - cover * 0.55);
  float heart = fs * smoothstep(0.35, 1.0, cover) * n.z;
  // the sky and the ground's bounce light what the sun doesn't
  vec3 sky = mix(uHorizon * 0.9, uZenith * 1.05, clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
  vec3 belly = vec3(0.67, 0.6, 0.51);
  vec3 ground = uHorizon * vec3(0.8, 0.62, 0.45);
  vec3 amb = mix(ground * belly, sky, smoothstep(-0.6, 0.5, n.y)) * 0.82;
  vec3 albedo = mix(vec3(0.97, 0.95, 0.92), vec3(0.2, 0.17, 0.15), vTint.x);
  vec3 col = albedo * (uSunColor * lit * sunUp * 1.1 + amb);
  col *= 1.0 - 0.45 * heart;
  col += uSunColor * vec3(1.0, 0.62, 0.38) * edge * fs * sunUp * 1.5;
  // a light the firebox throws up through the exhaust, under it
  col += vec3(1.0, 0.42, 0.1) * vTint.y * (0.55 + 0.45 * (1.0 - n.y)) * (1.0 - 0.5 * lit);
  // (the haze is the picture's, worked from the depth this card writes)
  col = max(col, vec3(0.0));
  if (alpha < uAlphaCut) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

export function puffMaterial(atlas) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tAtlas: { value: atlas.texture },
      uSunDir: SKY.uSunDir,
      uSunColor: SKY.uSunColor,
      uZenith: SKY.uZenith,
      uHorizon: SKY.uHorizon,
      uNight: SKY.uNight,
      uAlphaCut: SHARED.uAlphaCut,
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    // drawn as the forest's leaves are: cut out, or, where the picture is
    // multisampled, its alpha is the coverage, and it writes the depth the
    // fog and the outlines read (so it isn't hazed as the sky behind it)
    alphaToCoverage: true,
    fog: false,
  });
}
