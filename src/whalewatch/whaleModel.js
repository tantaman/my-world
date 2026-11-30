// What a whale looks like: one skinned mesh (one draw call), built in code,
// with its colours (dark back, pale belly, a species' markings) baked into
// the vertices.
//
//   const { object, bones, dispose } = buildWhale('humpback', seed, 14.5);
//
// The body is lofted: rings along a spine from the nose to the tail, each a
// rounded section whose width, top and bottom come from the species' outlines
// (species.js: body), so the model, the behaviour and the splash all mean the
// same body. A chain of JOINTS bones runs along it (behaviour.js says where,
// and how they bend); the tail flukes are a flat blade on the last, the two
// pectoral flippers are bones of their own on the third. The fins, the
// knobs on a humpback's head and the knuckles on a gray's back are small
// parts welded in.
//
// The frame: the whale's middle (its anchor joint) at the origin, +z the way
// it faces, +y up, in metres; the object is put at the whale's place in the
// world and turned to its heading. Nothing of its geometry is in world
// coordinates (render/origin.js).

import * as THREE from 'three';
import { SPECIES, BODY_U } from './species.js';
import { JOINTS, ANCHOR, U0, U1, DU, jointU, FLIPPER_BONE, FLIPPER_SWEEP, FLIPPER_DROOP } from './behaviour.js';
import { mulberry32, smoothstep, clamp, lerp } from '../noise.js';
import { NOISE_GLSL, NOISE3_GLSL, RELIEF_GLSL } from '../render/glsl.js';

const UA = jointU(ANCHOR);
const TAU = Math.PI * 2;
const SIDES = 40; // vertices round the body
const sgn = (x) => (x < 0 ? -1 : 1);

// Every whale shares this material: wet skin, a little glossy, lit like the
// rest of the world's animals. Its small shape (the pleats down a humpback's
// throat, the wrinkles of the hide, the line of the mouth) is drawn in the
// shader from what each vertex says of itself (aHide) rather than modelled:
// they are a few centimetres across, too fine for the mesh.
//   aHide: x the angle round the body (0 the top, pi the belly, rad), y how
//   pleated (0..1), z how many pleats round a radian;
//   aLine: x the angle of the mouth there (rad), y how much of a mouth line
//   there is there (0..1).
export const whaleMaterial = new THREE.MeshPhysicalMaterial({
  vertexColors: true,
  roughness: 0.5,
  metalness: 0,
  clearcoat: 0.25,
  clearcoatRoughness: 0.3,
});
whaleMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nattribute vec4 aHide;\nattribute vec2 aLine;\nvarying vec4 vHide;\nvarying vec2 vLine;\nvarying vec3 vHideAt;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvHide = aHide;\nvLine = aLine;\nvHideAt = position;`);
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying vec4 vHide;
      varying vec2 vLine;
      varying vec3 vHideAt;
      ${NOISE_GLSL}
      ${NOISE3_GLSL}
      ${RELIEF_GLSL}
      float gHideH;`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        float ang = acos(clamp(cos(vHide.x), -1.0, 1.0));
        // pleats: grooves down the throat, gone where they are too fine to see
        float f = fwidth(vHide.x * vHide.z);
        float fade = 1.0 - smoothstep(0.4, 0.9, f);
        float st = 0.5 + 0.5 * cos(vHide.x * vHide.z);
        float pl = vHide.y * fade;
        gHideH = pl * (st - 0.5) * 0.03;
        diffuseColor.rgb *= 1.0 - pl * 0.3 * (1.0 - st);
        // the hide: a fine crumple and a mottle
        float fn = fine(vHideAt, 0.03);
        float w1 = vnoise3(vHideAt * 7.0);
        float w2 = vnoise3(vHideAt * 31.0 + 3.0);
        gHideH += ((w1 - 0.5) * 0.012 + (w2 - 0.5) * 0.004 * fn);
        diffuseColor.rgb *= 0.93 + 0.14 * w1;
        // the line of the mouth
        if (vLine.y > 0.0) {
          float d = abs(ang - vLine.x);
          float line = (1.0 - smoothstep(0.018, 0.05, d)) * vLine.y;
          diffuseColor.rgb *= 1.0 - 0.55 * line;
          gHideH -= 0.012 * line;
        }
      }`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      normal = relief(normal, -vViewPosition, gHideH);`,
    );
};
whaleMaterial.customProgramCacheKey = () => 'whale-hide';

// ── Smooth outlines ───────────────────────────────────────────────────────────
// A curve through the species' knots that doesn't overshoot (a monotone
// cubic), so a body has no waves in it that the table didn't ask for.
function smoothCurve(ys) {
  const xs = BODY_U;
  const n = xs.length;
  const d = [];
  const m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) m[i] = m[i + 1] = 0;
    else {
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        m[i] = t * a * d[i];
        m[i + 1] = t * b * d[i];
      }
    }
  }
  return (u) => {
    if (u <= xs[0]) return ys[0];
    if (u >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (xs[i + 1] < u) i++;
    const h = xs[i + 1] - xs[i];
    const t = (u - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

// ── Noise, for colour ─────────────────────────────────────────────────────────
function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, y, z) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hash3(ix + a, iy + b, iz + c);
  return lerp(
    lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v),
    lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v),
    w,
  );
}
const fbm = (x, y, z) => vnoise(x, y, z) * 0.55 + vnoise(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3 + 9, z * 4.3) * 0.15;

// ── Colours ───────────────────────────────────────────────────────────────────
const c = (hex) => new THREE.Color(hex);
const rgb = (x) => (Array.isArray(x) ? x : [x.r, x.g, x.b]);
// A colour between a and b (each a THREE.Color, an { r, g, b } or [r, g, b]), as [r, g, b].
const mixc = (a, b, t) => {
  const p = rgb(a);
  const q = rgb(b);
  return [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
};
const scale3 = (v, s) => [v[0] * s, v[1] * s, v[2] * s];

// Each kind's skin, as a function of where: u (0 nose .. 1 tail), a (angle from
// the top of the body, 0..pi, folded: left and right the same), and p (the point
// on the whale in lengths from its middle, for noise), returning [r, g, b].
// phi is signed (+ left) for what isn't symmetric.
const PALETTES = {
  humpback: () => {
    const back = c(0x252a32);
    const flank = c(0x3d444d);
    const belly = c(0xc9cfcf);
    const pale = c(0xe4e8e6);
    const scar = c(0x8c9298);
    const barn = c(0xb2ad98);
    return (u, a, p, phi, seed) => {
      const n = fbm(p[0] * 9 + seed, p[1] * 9, p[2] * 9);
      // the line between dark and pale runs down the flank, ragged, higher at the throat
      const line = 2.0 + (u < 0.5 ? 0.35 * (1 - u * 2) : 0.25 * (u - 0.5)) + (n - 0.5) * 0.55;
      const k = smoothstep(line - 0.25, line + 0.2, a);
      let col = mixc(mixc(back, flank, smoothstep(0.6, 1.9, a) * 0.8), belly, k);
      // the throat and belly lie in pleats: fine stripes, grey in the grooves
      if (a > 1.9 && u < 0.52) {
        const stripe = 0.5 + 0.5 * Math.cos(phi * 24);
        col = scale3(col, 0.78 + 0.22 * stripe);
        col = mixc({ r: col[0], g: col[1], b: col[2] }, pale, smoothstep(2.6, 3.1, a) * 0.5);
      }
      // scars, a few pale
      const sc = smoothstep(0.7, 0.9, vnoise(p[0] * 14 + 3, p[1] * 14, p[2] * 5 + seed));
      col = mixc({ r: col[0], g: col[1], b: col[2] }, scar, sc * 0.4 * (1 - k));
      // barnacles round the head and chin
      if (u < 0.15) {
        const b = smoothstep(0.62, 0.85, vnoise(p[0] * 40 + seed, p[1] * 40, p[2] * 40));
        col = mixc({ r: col[0], g: col[1], b: col[2] }, barn, b * 0.75);
      }
      return col;
    };
  },
  orca: () => {
    const black = c(0x0b0c0f);
    const white = c(0xf0f0ec);
    const saddle = c(0x6b7076);
    return (u, a, p, phi, seed, sign) => {
      const n = fbm(p[0] * 6 + seed, p[1] * 6, p[2] * 6);
      // white from the chin along the belly, up the flank in a lobe near the tail
      let line = 2.35 - 0.0;
      if (u > 0.5 && u < 0.78) line -= 1.05 * Math.sin(((u - 0.5) / 0.28) * Math.PI) ** 1.2;
      line += (n - 0.5) * 0.15;
      if (u < 0.07) line = 2.05 + (u / 0.07) * 0.1;
      let col = mixc(black, white, smoothstep(line - 0.08, line + 0.08, a));
      // the white eye patch, above and behind the eye
      const ex = Math.abs(u - 0.115) / 0.036;
      const ey = Math.abs(a - 1.22) / 0.32;
      if (ex * ex + ey * ey < 1) col = mixc(black, white, smoothstep(1, 0.6, Math.sqrt(ex * ex + ey * ey)));
      // the grey saddle behind the dorsal fin, down the flanks in a shallow V
      const sx = (u - 0.52) / 0.07;
      const sa = a / (0.55 + 0.9 * clamp((u - 0.45) / 0.15, 0, 1));
      if (u > 0.43 && u < 0.62) {
        const s = smoothstep(1, 0.4, Math.sqrt(sx * sx * 0.5 + sa * sa * 0.9));
        col = mixc({ r: col[0], g: col[1], b: col[2] }, saddle, s * (sign > 0 ? 0.9 : 0.65));
      }
      return col;
    };
  },
  gray: () => {
    const base = c(0x565d63);
    const dark = c(0x2f353a);
    const light = c(0x7d868c);
    const crust = c(0xc3b99d);
    return (u, a, p, phi, seed) => {
      const n = fbm(p[0] * 8 + seed, p[1] * 8, p[2] * 8);
      let col = mixc(dark, light, clamp(n * 1.3 + (a > 1.8 ? 0.15 : 0) - 0.15, 0, 1));
      col = mixc(base, { r: col[0], g: col[1], b: col[2] }, 0.8);
      // scars, long and pale
      const sc = smoothstep(0.66, 0.82, vnoise(p[0] * 18 + 7, p[1] * 12, p[2] * 4 + seed));
      col = mixc({ r: col[0], g: col[1], b: col[2] }, light, sc * 0.6);
      // barnacle and lice patches: thick on the head, back and along the flukes
      const bark = u < 0.25 ? 0.42 : u > 0.6 ? 0.3 : 0.2;
      const patch = smoothstep(1 - bark, 1 - bark + 0.07, fbm(p[0] * 14 + seed * 2, p[1] * 14, p[2] * 14));
      const speck = vnoise(p[0] * 70, p[1] * 70, p[2] * 70);
      col = mixc({ r: col[0], g: col[1], b: col[2] }, crust, patch * (0.5 + 0.5 * speck) * (a < 2.2 ? 1 : 0.5));
      return col;
    };
  },
  minke: () => {
    const back = c(0x3a4047);
    const flank = c(0x7b848a);
    const belly = c(0xe5e8e7);
    const shoulder = c(0x9aa3a8);
    return (u, a, p, phi, seed) => {
      const n = fbm(p[0] * 7 + seed, p[1] * 7, p[2] * 7);
      const line = 1.95 + (n - 0.5) * 0.25;
      let col = mixc(mixc(back, flank, smoothstep(0.7, 1.7, a)), belly, smoothstep(line - 0.2, line + 0.15, a));
      // a paler chevron across the shoulders
      const ch = smoothstep(0.1, 0.0, Math.abs(u - 0.27 - a * 0.045) - 0.04) * smoothstep(1.9, 0.9, a);
      col = mixc({ r: col[0], g: col[1], b: col[2] }, shoulder, ch * 0.7);
      return col;
    };
  },
  blue: () => {
    const back = c(0x4c5e70);
    const dark = c(0x34424f);
    const spot = c(0x8d9fad);
    const belly = c(0x9aaab4);
    const tinge = c(0xb4b496);
    return (u, a, p, phi, seed) => {
      const n = fbm(p[0] * 10 + seed, p[1] * 10, p[2] * 10);
      // mottled pale on blue-grey, finest on the flanks
      const mott = smoothstep(0.42, 0.7, fbm(p[0] * 26 + seed, p[1] * 26, p[2] * 26));
      let col = mixc(dark, back, clamp(0.4 + n * 0.8, 0, 1));
      col = mixc({ r: col[0], g: col[1], b: col[2] }, spot, mott * 0.55 * smoothstep(0.3, 1.5, a));
      col = mixc({ r: col[0], g: col[1], b: col[2] }, belly, smoothstep(1.85, 2.5, a) * 0.85);
      if (u > 0.5) col = mixc({ r: col[0], g: col[1], b: col[2] }, tinge, smoothstep(2.2, 3, a) * 0.35 * smoothstep(0.5, 0.8, u));
      // a darker cap over the head
      if (u < 0.2) col = scale3(col, 0.85 + 0.15 * smoothstep(0.6, 1.4, a));
      return col;
    };
  },
};

// Fluke undersides (pale, with a dark margin), flipper colours, per kind.
const UNDER = {
  humpback: c(0xe2e6e2),
  orca: c(0xefefea),
  gray: c(0x6e767b),
  minke: c(0x8a9399),
  blue: c(0x7f8f9b),
};
const OUTER = {
  humpback: c(0x1d2127),
  orca: c(0x0b0c0f),
  gray: c(0x474e54),
  minke: c(0x3e444b),
  blue: c(0x445564),
};

const NO_HIDE = [0, 0, 8, 0, 0];

// ── Accumulating parts ────────────────────────────────────────────────────────
class Acc {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.si = [];
    this.sw = [];
    this.hide = [];
    this.line = [];
    this.idx = [];
    this.n = 0;
  }

  // pos, idx: flat arrays; per(i, x, y, z, nx, ny, nz) -> { col: [r, g, b], b0, b1, w } (w on b1).
  part(pos, idx, per, flat = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const nor = g.attributes.normal.array;
    const base = this.n;
    const n = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      const r = per(i, pos[o], pos[o + 1], pos[o + 2], nor[o], nor[o + 1], nor[o + 2]);
      this.pos.push(pos[o], pos[o + 1], pos[o + 2]);
      this.nor.push(nor[o], nor[o + 1], nor[o + 2]);
      this.col.push(r.col[0], r.col[1], r.col[2]);
      this.si.push(r.b0, r.b1, 0, 0);
      this.sw.push(1 - r.w, r.w, 0, 0);
      const h = r.hide || NO_HIDE;
      this.hide.push(h[0], h[1], h[2], 0);
      this.line.push(h[3], h[4] || 0);
      this.n++;
    }
    for (const i of idx) this.idx.push(base + i);
    g.dispose();
  }
}

// The weights of a point on the body: the two bones it is between along the
// spine, from where it is along the whale.
function skinAt(z, L) {
  const u = UA - z / L; // (z is toward the head)
  const f = clamp((u - U0) / DU, 0, JOINTS - 1 - 1e-6);
  const i = Math.floor(f);
  return { b0: i, b1: i + 1, w: f - i };
}

const grain = (x, y, z) => 1 + (hash3(x * 91.7, y * 63.1, z * 37.3) - 0.5) * 0.1;

// Where a kind is pleated (from the angle a round the body, to u along it, how
// many to a radian), and where its mouth runs (the angle it starts at, how far
// it rises along the head, how far back it goes).
const PLEATS = {
  humpback: { a0: 1.9, u1: 0.5, n: 26 },
  blue: { a0: 1.9, u1: 0.55, n: 30 },
  minke: { a0: 2.1, u1: 0.4, n: 34 },
  gray: { a0: 2.5, u1: 0.26, n: 5 },
};
const MOUTH = {
  humpback: { a0: 1.98, rise: 0.38, u1: 0.17 },
  blue: { a0: 1.92, rise: 0.3, u1: 0.18 },
  minke: { a0: 1.9, rise: 0.25, u1: 0.12 },
  gray: { a0: 2.05, rise: 0.75, u1: 0.17 },
  orca: { a0: 1.95, rise: 0.15, u1: 0.1 },
};

// ── The whale ─────────────────────────────────────────────────────────────────
export function buildWhale(kind, seed, length) {
  const sp = SPECIES[kind];
  const L = length;
  const rnd = mulberry32(seed >>> 0 || 1);
  const sd = rnd() * 30;
  const acc = new Acc();
  const palette = PALETTES[kind]();
  const W = smoothCurve(sp.body.W);
  const T = smoothCurve(sp.body.T);
  const B = smoothCurve(sp.body.B);
  const zOf = (u) => (UA - u) * L;

  // The body's outline at u, in metres: half-width, top, bottom (with the cap at each end).
  const CAPU = 0.03;
  const prof = (f, u) => {
    if (u < CAPU) {
      const t = u / CAPU;
      return f(CAPU) * L * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
    }
    if (u > 0.975) {
      const t = (u - 0.975) / 0.012;
      return f(0.975) * L * Math.sqrt(Math.max(0, 1 - Math.min(1, t) ** 2));
    }
    return f(u) * L;
  };
  const section = (u, theta, out) => {
    const w = prof(W, u);
    const top = prof(T, u);
    const bot = prof(B, u);
    const s = Math.sin(theta);
    const co = Math.cos(theta);
    // roundish; flat-topped at the head, where the rostrum is
    const n = 2.35 + (u < 0.22 ? 0.9 * (1 - u / 0.22) : 0) * (co > 0 ? 1 : 0.5);
    const e = 2 / n;
    out.x = w * sgn(s) * Math.abs(s) ** e;
    out.y = (co > 0 ? top : bot) * sgn(co) * Math.abs(co) ** e;
    // the rostrum's ridge down the middle of the top of the head
    if (co > 0 && u < 0.2) {
      const ridge = { humpback: 0.007, minke: 0.011, blue: 0.011, gray: 0.004, orca: 0 }[kind] * L;
      const wing = w > 1e-6 ? out.x / w : 0;
      out.y += ridge * Math.exp(-wing * wing * 9) * Math.sin(Math.min(1, u / 0.04) * Math.PI * 0.5) * (1 - smoothstep(0.1, 0.2, u));
    }
    return out;
  };

  // ── rings ──
  const us = [0, 0.003, 0.008, 0.015, 0.024, 0.036, 0.05];
  for (let u = 0.065; u < 0.955; u += 0.0125) us.push(u);
  us.push(0.964, 0.97, 0.975, 0.98, 0.985);
  const nr = us.length;
  const pos = [];
  const idx = [];
  const meta = []; // per vertex: u, theta
  const _s = { x: 0, y: 0, z: 0 };
  pos.push(0, 0, zOf(0));
  meta.push([0, 0]);
  const ringStart = [];
  for (let r = 1; r < nr - 1; r++) {
    ringStart[r] = meta.length;
    for (let k = 0; k < SIDES; k++) {
      const th = (k / SIDES) * TAU;
      section(us[r], th, _s);
      pos.push(_s.x, _s.y, zOf(us[r]));
      meta.push([us[r], th]);
    }
  }
  const tip = meta.length;
  pos.push(0, 0, zOf(us[nr - 1]));
  meta.push([us[nr - 1], 0]);
  // faces: a fan at each end, quads between rings (wound outward: counter-clockwise from outside)
  for (let k = 0; k < SIDES; k++) {
    idx.push(0, ringStart[1] + ((k + 1) % SIDES), ringStart[1] + k);
  }
  for (let r = 1; r < nr - 2; r++) {
    for (let k = 0; k < SIDES; k++) {
      const a = ringStart[r] + k;
      const b = ringStart[r] + ((k + 1) % SIDES);
      const c2 = ringStart[r + 1] + k;
      const d = ringStart[r + 1] + ((k + 1) % SIDES);
      idx.push(a, b, c2, b, d, c2);
    }
  }
  for (let k = 0; k < SIDES; k++) {
    idx.push(ringStart[nr - 2] + k, ringStart[nr - 2] + ((k + 1) % SIDES), tip);
  }
  acc.part(pos, idx, (i, x, y, z, nx, ny, nz) => {
    const [u, th] = meta[i];
    const a = th > Math.PI ? TAU - th : th;
    const phi = th > Math.PI ? th - TAU : th;
    const side = th > Math.PI ? -1 : 1;
    const col = palette(u, a, [x / L, y / L, z / L], phi, sd, side);
    const g = grain(x, y, z);
    // pleats down the throat and belly, from the chin back to the navel
    const pl = PLEATS[kind];
    const pleat = pl ? smoothstep(pl.a0, pl.a0 + 0.35, a) * smoothstep(0.02, 0.07, u) * (1 - smoothstep(pl.u1 - 0.08, pl.u1, u)) : 0;
    const mouth = MOUTH[kind];
    const am = mouth ? mouth.a0 - mouth.rise * smoothstep(0.02, mouth.u1, u) : 0;
    const ms = mouth ? smoothstep(0.004, 0.012, u) * (1 - smoothstep(mouth.u1 - 0.03, mouth.u1, u)) : 0;
    return { col: scale3(col, g), ...skinAt(z, L), hide: [th, pleat, pl ? pl.n : 8, am, ms] };
  });

  // ── the head: eye, knobs, blowholes ──
  const eyeU = { humpback: 0.115, orca: 0.105, gray: 0.095, minke: 0.1, blue: 0.105 }[kind];
  const eyeA = { humpback: 1.75, orca: 1.5, gray: 1.7, minke: 1.65, blue: 1.65 }[kind];
  const eyeColor = rgb(c(0x100d0b));
  for (const side of [1, -1]) {
    const th = side > 0 ? eyeA : TAU - eyeA;
    section(eyeU, th, _s);
    sphere(acc, _s.x * 0.99, _s.y * 0.99, zOf(eyeU), 0.0045 * L, 0.0052 * L, 0.006 * L, 8, 6, () => eyeColor, L);
  }
  if (kind === 'humpback') {
    // tubercles: the knobs on the snout and chin, each with a hair
    const knob = c(0x4b4f52);
    for (let i = 0; i < 34; i++) {
      const u = 0.012 + rnd() * 0.12;
      const th = (rnd() < 0.7 ? rnd() * 0.9 - 0.45 : Math.PI + rnd() * 0.8 - 0.4) + 0;
      const t2 = th < 0 ? th + TAU : th;
      section(u, t2, _s);
      const rr = (0.0035 + rnd() * 0.0035) * L;
      sphere(acc, _s.x, _s.y, zOf(u), rr, rr * 0.85, rr, 6, 4, (nx, ny, nz) => [knob.r, knob.g, knob.b], L, 0.35);
    }
  }
  if (kind === 'gray') {
    // the ridge of knuckles down the tail stock
    const kn = c(0x70777c);
    for (let i = 0; i < 8; i++) {
      const u = 0.7 + i * 0.026;
      section(u, 0.02, _s);
      const rr = (0.011 - i * 0.0007) * L;
      sphere(acc, 0, _s.y + rr * 0.1, zOf(u), rr * 0.9, rr, rr * 1.3, 7, 5, () => [kn.r, kn.g, kn.b], L);
    }
  }

  // ── the dorsal fin ──
  const dorsal = { humpback: { h: 0.034, b: 0.07, sweep: 0.5 }, orca: { h: rnd() < 0.5 ? 0.22 : 0.12, b: 0.1, sweep: 0.15 }, gray: null, minke: { h: 0.05, b: 0.055, sweep: 0.9 }, blue: { h: 0.016, b: 0.022, sweep: 0.8 } }[kind];
  if (dorsal) {
    finBlade(acc, kind, L, sp.dorsalAt, dorsal, OUTER[kind], T);
    if (kind === 'humpback') {
      // the humpback's hump, in front of the fin
      const hump = c(0x1f2329);
      const u = sp.dorsalAt - 0.05;
      section(u, 0, _s);
      sphere(acc, 0, _s.y - 0.012 * L, zOf(u), 0.016 * L, 0.02 * L, 0.05 * L, 8, 6, (nx, ny, nz) => [hump.r, hump.g, hump.b], L);
    }
  } else {
    // the gray's hump
    const hump = c(0x535a60);
    const u = sp.dorsalAt;
    section(u, 0, _s);
    sphere(acc, 0, _s.y - 0.012 * L, zOf(u), 0.032 * L, 0.024 * L, 0.06 * L, 9, 6, () => [hump.r, hump.g, hump.b], L);
  }

  // ── flukes ──
  flukes(acc, kind, L, rnd);

  // ── flippers ──
  for (const side of [1, -1]) flipper(acc, kind, L, side, rnd);

  // ── the mesh, with its bones ──
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(acc.si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(acc.sw, 4));
  g.setAttribute('aHide', new THREE.Float32BufferAttribute(acc.hide, 4));
  g.setAttribute('aLine', new THREE.Float32BufferAttribute(acc.line, 2));
  g.setIndex(acc.n > 65535 ? new THREE.Uint32BufferAttribute(acc.idx, 1) : new THREE.Uint16BufferAttribute(acc.idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), L * 0.9);

  const spine = [];
  const bones = [];
  for (let j = 0; j < JOINTS; j++) {
    const b = new THREE.Bone();
    b.name = `spine${j}`;
    if (j === 0) b.position.set(0, 0, zOf(U0));
    else b.position.set(0, 0, -DU * L);
    if (j > 0) spine[j - 1].add(b);
    spine.push(b);
    bones.push(b);
  }
  const flip = [];
  for (const side of [1, -1]) {
    const b = new THREE.Bone();
    b.name = side > 0 ? 'flipperL' : 'flipperR';
    b.position.set(side * rootOf(kind, L).x, rootOf(kind, L).y, 0);
    spine[FLIPPER_BONE].add(b);
    flip.push(b);
    bones.push(b);
  }
  const mesh = new THREE.SkinnedMesh(g, whaleMaterial);
  mesh.add(spine[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), L * 1.0);
  mesh.frustumCulled = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  const object = new THREE.Group();
  object.name = `whale-${kind}`;
  object.add(mesh);
  return {
    object,
    mesh,
    spine,
    flipperL: flip[0],
    flipperR: flip[1],
    bones,
    triangles: acc.idx.length / 3,
    vertices: acc.n,
    dispose() {
      g.dispose();
      mesh.skeleton.dispose();
    },
  };
}

// Where a flipper's root is, on the third bone: out from the middle of the body and low.
export function rootOf(kind, L) {
  const sp = SPECIES[kind];
  const u = jointU(FLIPPER_BONE);
  const lerpTable = (t) => {
    let i = 1;
    while (i < BODY_U.length - 1 && BODY_U[i] < u) i++;
    const f = (u - BODY_U[i - 1]) / (BODY_U[i] - BODY_U[i - 1]);
    return lerp(t[i - 1], t[i], clamp(f, 0, 1));
  };
  return { x: lerpTable(sp.body.W) * L * 0.8, y: -lerpTable(sp.body.B) * L * 0.42 };
}

// A small ellipsoid welded on. colorOf(nx, ny, nz) -> [r, g, b]; `sink` pushes
// it down into the surface.
function sphere(acc, cx, cy, cz, rx, ry, rz, ws, hs, colorOf, L, sink = 0) {
  const pos = [];
  const idx = [];
  for (let j = 0; j <= hs; j++) {
    const v = (j / hs) * Math.PI;
    for (let i = 0; i <= ws; i++) {
      const u = (i / ws) * TAU;
      pos.push(cx + Math.cos(u) * Math.sin(v) * rx, cy + Math.cos(v) * ry - sink * ry, cz + Math.sin(u) * Math.sin(v) * rz);
    }
  }
  for (let j = 0; j < hs; j++) {
    for (let i = 0; i < ws; i++) {
      const a = j * (ws + 1) + i;
      const b = a + 1;
      const c2 = a + ws + 1;
      const d = c2 + 1;
      if (j > 0) idx.push(a, b, c2);
      if (j < hs - 1) idx.push(b, d, c2);
    }
  }
  acc.part(pos, idx, (i, x, y, z, nx, ny, nz) => ({ col: scale3(colorOf(nx, ny, nz), grain(x, y, z)), ...skinAt(z, L) }));
}

// ── A fin ─────────────────────────────────────────────────────────────────────
// A fin stood on the back at u: h tall and b long at its base (both in
// lengths), leaning back by `sweep`, in sections of a lens.
function finBlade(acc, kind, L, u, d, color, Tcurve) {
  const S = 9;
  const R = 9;
  const h = d.h * L;
  const b = d.b * L;
  const topY = Tcurve(u) * L;
  const pos = [];
  const idx = [];
  const z0 = (UA - u) * L;
  for (let s = 0; s <= S; s++) {
    const f = s / S;
    // chord narrows, the tip curves back
    const chord = b * (1 - f) ** 0.8 * (1 - 0.18 * f) + 0.02 * b;
    const back = d.sweep * h * f ** 1.6 + (kind === 'orca' ? 0 : 0.0);
    const lead = z0 + b * 0.35 - back; // the leading edge's z
    const cz = lead - chord / 2;
    const y = topY - 0.12 * h + f * h;
    const th = chord * 0.17 * (1 - 0.5 * f) + 0.01 * h;
    for (let r = 0; r < R; r++) {
      const a = (r / R) * TAU;
      pos.push(Math.cos(a) * th * 0.5 * 1.0, y, cz + Math.sin(a) * chord * 0.5);
    }
  }
  for (let s = 0; s < S; s++) {
    for (let r = 0; r < R; r++) {
      const a = s * R + r;
      const bb = s * R + ((r + 1) % R);
      const c2 = (s + 1) * R + r;
      const dd = (s + 1) * R + ((r + 1) % R);
      idx.push(a, c2, bb, bb, c2, dd);
    }
  }
  // close the base inside the body, and the tip
  const tip = pos.length / 3;
  pos.push(0, topY - 0.12 * h + h * 1.0, z0 + b * 0.35 - d.sweep * h - b * 0.03);
  for (let r = 0; r < R; r++) idx.push(S * R + r, tip, S * R + ((r + 1) % R));
  acc.part(pos, idx, (i, x, y, z) => ({ col: scale3([color.r, color.g, color.b], grain(x, y, z)), ...skinAt(z, L) }));
}

// ── The flukes ────────────────────────────────────────────────────────────────
// Two blades from the end of the tail, swept back, with a notch between them;
// the trailing edge scalloped on a humpback. Pale underneath.
function flukes(acc, kind, L, rnd) {
  const sp = SPECIES[kind];
  const half = (sp.flukeSpan * L) / 2;
  const NS = kind === 'humpback' ? 26 : 16; // along the span
  const NC = 7; // along the chord
  const scallop = kind === 'humpback' ? 0.0095 * L : kind === 'gray' ? 0.004 * L : 0;
  const tipBack = { humpback: 0.105, orca: 0.092, gray: 0.098, minke: 0.08, blue: 0.095 }[kind];
  const notchBack = 0.06;
  const rootLE = 0.012;
  // what is behind the last bone (u = U1): the leading edge and trailing edge at s (0 root .. 1 tip)
  const zle = (s) => (rootLE - (rootLE + tipBack - 0.008) * s ** 1.25) * L;
  const zte = (s) => -(notchBack + (tipBack - notchBack) * s ** 0.9) * L + (scallop ? Math.sin(s * Math.PI * 9) * scallop * (0.35 + s) : 0);
  const thick = (s) => 0.021 * L * (1 - 0.72 * s) + 0.003 * L;
  const z0 = (UA - U1) * L; // the last joint
  const under = UNDER[kind];
  const outer = OUTER[kind];
  const edge = c(0x14171b);
  for (const side of [1, -1]) {
    const pos = [];
    const idx = [];
    const meta = [];
    // top surface, then bottom
    for (const face of [1, -1]) {
      for (let s = 0; s <= NS; s++) {
        const f = s / NS;
        const le = zle(f);
        const te = Math.min(zte(f), le - 0.006 * L);
        for (let k = 0; k <= NC; k++) {
          const cf = k / NC;
          const edgeShape = Math.pow(Math.sin(Math.PI * Math.pow(cf, 0.62)), 0.85);
          const y = face * thick(f) * edgeShape * 0.5 + f * f * 0.014 * L;
          pos.push(side * f * half, y, z0 + lerp(le, te, cf));
          meta.push([face, f, cf]);
        }
      }
    }
    const row = NC + 1;
    const half0 = (NS + 1) * row;
    for (const [off, flipW] of [[0, side < 0], [half0, side > 0]]) {
      for (let s = 0; s < NS; s++) {
        for (let k = 0; k < NC; k++) {
          const a = off + s * row + k;
          const b = a + 1;
          const c2 = a + row;
          const d = c2 + 1;
          if (flipW) idx.push(a, b, c2, b, d, c2);
          else idx.push(a, c2, b, b, c2, d);
        }
      }
    }
    // (the top face is wound for the right blade, flipped for the left)
    acc.part(pos, idx, (i, x, y, z) => {
      const [face, f, cf] = meta[i];
      let col;
      if (face > 0) {
        col = [outer.r, outer.g, outer.b];
        // a pale ragged edge, on a gray
        if (kind === 'gray') col = mixc(outer, c(0x8d9499), smoothstep(0.55, 1, cf) * 0.5);
      } else {
        // the underside: pale, with a dark edge to the trailing margin, blotched on a humpback
        const blot = smoothstep(0.4, 0.62, fbm(f * 5 + side * 9, cf * 5, 3.1 + rnd() * 0)) ;
        const margin = smoothstep(0.78, 1, cf);
        const base = kind === 'humpback' ? mixc(under, c(0x2d3339), blot * 0.7) : [under.r, under.g, under.b];
        col = mixc({ r: base[0], g: base[1], b: base[2] }, kind === 'orca' ? c(0x15171b) : edge, margin * (kind === 'orca' ? 0.9 : 0.8));
      }
      return { col: scale3(col, grain(x, y, z)), b0: JOINTS - 1, b1: JOINTS - 1, w: 0 };
    });
  }
}

// ── A flipper ─────────────────────────────────────────────────────────────────
// A flat, tapering blade, a lens in section, out from the shoulder: long and
// narrow on a humpback, a broad paddle on an orca.
const CHORDS = {
  humpback: [[0, 0.13], [0.12, 0.21], [0.45, 0.19], [0.8, 0.12], [1, 0]],
  orca: [[0, 0.3], [0.25, 0.62], [0.65, 0.58], [0.9, 0.34], [1, 0]],
  gray: [[0, 0.32], [0.35, 0.5], [0.75, 0.36], [1, 0]],
  minke: [[0, 0.22], [0.5, 0.26], [0.9, 0.12], [1, 0]],
  blue: [[0, 0.16], [0.4, 0.22], [0.85, 0.1], [1, 0]],
};
function chordAt(kind, s) {
  const t = CHORDS[kind];
  for (let i = 1; i < t.length; i++) {
    if (s <= t[i][0]) {
      const f = (s - t[i - 1][0]) / (t[i][0] - t[i - 1][0]);
      const ff = f * f * (3 - 2 * f);
      return lerp(t[i - 1][1], t[i][1], ff);
    }
  }
  return 0;
}

function flipper(acc, kind, L, side, rnd) {
  const sp = SPECIES[kind];
  const len = sp.flipLen * L;
  const root = rootOf(kind, L);
  const j = FLIPPER_BONE;
  const origin = [side * root.x, root.y, (UA - jointU(j)) * L];
  // the fin's own axes: along it (out, back and down), the chord across, and the thickness
  const ax = [side * Math.cos(FLIPPER_DROOP) * Math.cos(FLIPPER_SWEEP), -Math.sin(FLIPPER_DROOP), -Math.cos(FLIPPER_DROOP) * Math.sin(FLIPPER_SWEEP)];
  // chord: horizontal, across the axis (toward the front)
  let ch = [-ax[2], 0, ax[0]];
  const cl = Math.hypot(ch[0], ch[2]);
  ch = [ch[0] / cl, 0, ch[2] / cl];
  if (ch[2] < 0) ch = [-ch[0], 0, -ch[2]];
  // thickness
  const th = [ax[1] * ch[2] - ax[2] * ch[1], ax[2] * ch[0] - ax[0] * ch[2], ax[0] * ch[1] - ax[1] * ch[0]];
  const tl = Math.hypot(...th);
  const up = th[1] < 0 ? [-th[0] / tl, -th[1] / tl, -th[2] / tl] : [th[0] / tl, th[1] / tl, th[2] / tl];
  const NS = 12;
  const R = 10;
  const pos = [];
  const idx = [];
  const meta = [];
  const chordRoot = chordAt(kind, 0) * len;
  for (let s = 0; s <= NS; s++) {
    const f = s / NS;
    const chord = Math.max(chordAt(kind, f) * len, 0.004 * L);
    // leading edge straight; the middle of the section falls back as it narrows
    const lead = chordRoot * 0.5;
    const mid = lead - chord / 2;
    const tk = chord * (kind === 'orca' ? 0.13 : 0.15) * (1 - 0.3 * f) + 0.004 * L;
    // humpback leading-edge knobs
    const bump = kind === 'humpback' ? 1 + 0.07 * Math.sin(f * Math.PI * 7) : 1;
    for (let r = 0; r < R; r++) {
      const a = (r / R) * TAU;
      const cc = mid + Math.cos(a) * chord * 0.5 * bump;
      const tt = Math.sin(a) * tk * 0.5;
      pos.push(
        origin[0] + ax[0] * len * f + ch[0] * cc + up[0] * tt,
        origin[1] + ax[1] * len * f + ch[1] * cc + up[1] * tt,
        origin[2] + ax[2] * len * f + ch[2] * cc + up[2] * tt,
      );
      meta.push([f, a]);
    }
  }
  for (let s = 0; s < NS; s++) {
    for (let r = 0; r < R; r++) {
      const a = s * R + r;
      const b = s * R + ((r + 1) % R);
      const c2 = (s + 1) * R + r;
      const d = (s + 1) * R + ((r + 1) % R);
      if (side > 0) idx.push(a, c2, b, b, c2, d);
      else idx.push(a, b, c2, b, d, c2);
    }
  }
  const tipI = pos.length / 3;
  pos.push(origin[0] + ax[0] * len, origin[1] + ax[1] * len, origin[2] + ax[2] * len);
  meta.push([1, 0]);
  for (let r = 0; r < R; r++) {
    const a = NS * R + r;
    const b = NS * R + ((r + 1) % R);
    if (side > 0) idx.push(a, tipI, b);
    else idx.push(a, b, tipI);
  }
  const outer = OUTER[kind];
  const under = UNDER[kind];
  const white = c(0xe6eae7);
  const band = c(0xe9edee);
  const bone = FLIPPER_BONE + JOINTS - FLIPPER_BONE + (side > 0 ? 0 : 1); // flipperL, flipperR (after the spine)
  acc.part(pos, idx, (i, x, y, z, nx, ny, nz) => {
    const [f, a] = meta[i];
    // which face: the side toward `up` (the top) or away from it
    const topFace = nx * up[0] + ny * up[1] + nz * up[2] > 0;
    let col;
    if (kind === 'humpback') {
      const dark = smoothstep(0.35, 0.05, f) + smoothstep(0.62, 0.78, Math.abs(Math.cos(a)));
      col = topFace ? mixc(white, outer, clamp(dark * 0.8, 0, 1)) : [white.r, white.g, white.b];
      if (topFace && f > 0.1) col = mixc({ r: col[0], g: col[1], b: col[2] }, outer, smoothstep(0.65, 0.95, fbm(f * 6, a, side * 3)) * 0.5);
    } else if (kind === 'orca') {
      col = [outer.r, outer.g, outer.b];
      if (!topFace) col = mixc(outer, c(0x2a2b2e), 0.4);
    } else if (kind === 'minke') {
      col = topFace ? [outer.r, outer.g, outer.b] : [under.r, under.g, under.b];
      if (f > 0.42 && f < 0.64) col = [band.r, band.g, band.b];
    } else if (kind === 'blue') {
      col = topFace ? [outer.r, outer.g, outer.b] : mixc(outer, c(0xc0c9cd), 0.8);
    } else col = [outer.r, outer.g, outer.b];
    return { col: scale3(col, grain(x, y, z)), b0: bone, b1: bone, w: 0 };
  });
}
