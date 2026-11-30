// The white of a whale: the vapour of a blow, and the spray and foam of a leap,
// a slap, a fluke going under.
//
//   const spray = new Spray(scene);
//   spray.blow({ x, y, z, size, kind, yaw });  // a whale breathed out at (x, y, z) (the blowhole)
//   spray.splash({ x, y, z, size });           // something came down on the water at (x, y: its surface, z)
//   spray.react(event);                        // or hand it a Whale event (blow, splash, slap, breach...)
//   spray.update(dt);                          // every frame
//   spray.dispose();
//
// A blow is a puff of soft round particles thrown up out of the blowhole in the
// shape the kind makes (a tall single column for a blue, a wide V for a humpback,
// two close jets for a gray, a short bush for an orca or a minke), that rise
// and slow, then hang and drift off down the wind (world/wind.js), growing and
// thinning. A splash is a crown of drops that go up and come down again, a
// mist that rises with them, and a ring of foam on the water that spreads, and
// is left a while as a boil of white.
//
// How it is drawn: two meshes of instanced quads, so nothing is as small as
// a point or limited by the card's point size. Particles are kept in world
// coordinates here (64-bit numbers) and written into the buffers from a spot
// near the particles (render/origin.js: anchor), which the meshes stand at;
// so nothing big goes to the card. Both are on the OVER layer
// (render/pipeline.js): drawn over the water rather than seen through it,
// and still hidden by what stands in front. The soft round shapes are drawn
// in the shader from noise: there are no textures.

import * as THREE from 'three';
import { SKY } from '../render/uniforms.js';
import { NOISE_GLSL } from '../render/glsl.js';
import { anchor } from '../render/origin.js';
import { OVER } from '../render/pipeline.js';
import { WIND } from '../world/wind.js';
import { SPECIES } from './species.js';
import { clamp } from '../noise.js';

const POOL = 900; // particles at once
const FOAM = 28; // foam rings at once
const GRAVITY = 9.8; // m/s²
const WIND_SPEED = 3; // m/s: how fast a puff drifts off
const REACH = 400; // m: how far from its mesh a particle may get before the mesh is moved
const TAU = Math.PI * 2;

const VAPOUR = 0;
const DROP = 1;
const MIST = 2;

// What each kind's blow looks like: jets (their angle from the vertical in the
// plane across the whale, rad), how high (m) it goes at size 1 (the table's
// blowHeight), how much it spreads, how many particles, how big a puff gets (m).
const SHAPES = {
  column: { jets: [0], spread: 0.3, n: 52, grow: 1.9, speedK: 1 },
  v: { jets: [-0.3, 0.3], spread: 0.5, n: 64, grow: 1.7, speedK: 1 },
  heart: { jets: [-0.46, 0.46], spread: 0.55, n: 48, grow: 1.9, speedK: 0.95 },
  bush: { jets: [0], spread: 0.95, n: 36, grow: 1.7, speedK: 0.9 },
};

export class Spray {
  constructor(scene) {
    this.scene = scene;
    // ── the particles, in world coordinates ──
    this.x = new Float64Array(POOL);
    this.y = new Float64Array(POOL);
    this.z = new Float64Array(POOL);
    this.vx = new Float32Array(POOL);
    this.vy = new Float32Array(POOL);
    this.vz = new Float32Array(POOL);
    this.age = new Float32Array(POOL);
    this.life = new Float32Array(POOL); // 0: not in use
    this.s0 = new Float32Array(POOL); // m, at first
    this.s1 = new Float32Array(POOL); // m, at the end
    this.peak = new Float32Array(POOL); // its most opaque
    this.kind = new Uint8Array(POOL);
    this.tone = new Float32Array(POOL);
    this.seed = new Float32Array(POOL);
    this.floorY = new Float32Array(POOL); // drops end at the water
    this.next = 0;
    this.live = 0;
    // ── the foam, in world coordinates ──
    this.fx = new Float64Array(FOAM);
    this.fy = new Float64Array(FOAM);
    this.fz = new Float64Array(FOAM);
    this.fage = new Float32Array(FOAM);
    this.flife = new Float32Array(FOAM);
    this.fr = new Float32Array(FOAM); // m, how far it spreads
    this.fstrength = new Float32Array(FOAM);
    this.fseed = new Float32Array(FOAM);
    this.fnext = 0;
    this.fliveN = 0;
    this._wind = new THREE.Vector2();
    this.makeParticles();
    this.makeFoam();
  }

  // ── blow ──────────────────────────────────────────────────────────────────
  // A whale breathed out at (x, y, z). size: its bulk (1 for a humpback), kind
  // (humpback, orca...) for the shape, yaw its heading (for which way the V is
  // across it).
  blow({ x, y, z, size = 1, kind = 'humpback', yaw = Math.random() * TAU }) {
    const sp = SPECIES[kind] || SPECIES.humpback;
    const sh = SHAPES[sp.blowShape] || SHAPES.v;
    const H = sp.blowHeight * clamp(Math.sqrt(size), 0.7, 1.25);
    const DRAG = 1.5;
    const v0 = H * DRAG * 1.1 * sh.speedK; // (a rise that slows to a stop H up, in about 2 s)
    // across the whale: to its left, in the world
    const ax = Math.cos(yaw);
    const az = -Math.sin(yaw);
    const n = Math.round(sh.n * (0.7 + 0.3 * clamp(size, 0.4, 1.6)));
    for (let i = 0; i < n; i++) {
      const jet = sh.jets[i % sh.jets.length];
      const k = this.take();
      const lean = jet + (Math.random() - 0.5) * sh.spread * 0.5;
      const sp0 = v0 * (0.2 + 0.85 * Math.pow(Math.random(), 0.85));
      const side = Math.sin(lean) * sp0 + (Math.random() - 0.5) * sh.spread * 1.2;
      const along = (Math.random() - 0.5) * sh.spread * 1.6;
      this.x[k] = x + (Math.random() - 0.5) * 0.25;
      this.y[k] = y + 0.05;
      this.z[k] = z + (Math.random() - 0.5) * 0.25;
      this.vx[k] = ax * side + Math.sin(yaw) * along;
      this.vz[k] = az * side + Math.cos(yaw) * along;
      this.vy[k] = Math.cos(lean) * sp0;
      this.age[k] = -Math.random() * 0.4; // not all at once: the jet takes a moment
      this.life[k] = 2.6 + Math.random() * 2;
      this.s0[k] = 0.25 + Math.random() * 0.25;
      this.s1[k] = (0.7 + Math.random() * 0.8) * sh.grow * (0.7 + 0.3 * size) * (0.55 + 0.45 * (sp0 / v0));
      this.peak[k] = 0.3 + Math.random() * 0.2;
      this.kind[k] = VAPOUR;
      this.tone[k] = 0.85 + Math.random() * 0.15;
      this.seed[k] = Math.random() * 100;
    }
    // a few drops thrown out with it
    for (let i = 0; i < 8; i++) {
      this.drop(x, y + 0.1, z, 1.6 + Math.random() * 1.6, 3 + Math.random() * 4, y - 0.4, Math.random() * TAU, 0.5);
    }
    this.foamAt(x, y - 0.05, z, 1.4 + size, 0.2 + 0.3 * size, 1.6);
  }

  // ── splash ────────────────────────────────────────────────────────────────
  // Something came down on the water (x, z), whose surface is at y. size: the
  // mass of water, 0..1.6 (a humpback landing from a leap is about 1).
  splash({ x, y, z, size = 0.5 }) {
    const s = clamp(size, 0.02, 2);
    const root = Math.sqrt(s);
    // the crown: drops thrown up and out, coming down in a ring
    const nd = Math.round(14 + 200 * s);
    for (let i = 0; i < nd; i++) {
      const a = Math.random() * TAU;
      const out = (0.8 + Math.random() * 5.5) * root;
      const up = (3 + Math.random() * 11) * root;
      this.drop(x + Math.cos(a) * 0.6 * root, y, z + Math.sin(a) * 0.6 * root, out, up, y - 0.05, a);
    }
    // the mist that goes up with it
    const nm = Math.round(5 + 62 * s);
    for (let i = 0; i < nm; i++) {
      const k = this.take();
      const a = Math.random() * TAU;
      const out = Math.random() * 2.4 * root;
      this.x[k] = x + Math.cos(a) * 0.8 * root;
      this.y[k] = y + 0.2;
      this.z[k] = z + Math.sin(a) * 0.8 * root;
      this.vx[k] = Math.cos(a) * out;
      this.vz[k] = Math.sin(a) * out;
      this.vy[k] = (2.5 + Math.random() * 9) * root;
      this.age[k] = -Math.random() * 0.15;
      this.life[k] = 1.8 + Math.random() * 2.2 * root;
      this.s0[k] = (0.6 + Math.random() * 0.9) * root + 0.2;
      this.s1[k] = (2.4 + Math.random() * 3.4) * root + 0.6;
      this.peak[k] = 0.25 + Math.random() * 0.2;
      this.kind[k] = MIST;
      this.tone[k] = 0.9;
      this.seed[k] = Math.random() * 100;
    }
    // the ring of foam, and the boil it leaves
    this.foamAt(x, y, z, 2.5 + 15 * s, 0.55 + 0.4 * Math.min(1, s), 4 + 7 * s);
  }

  // A drop thrown out at `out` m/s across and `up` up from (x, y, z), landing at `floor`.
  drop(x, y, z, out, up, floor, a = Math.random() * TAU, fine = 1) {
    const k = this.take();
    this.x[k] = x;
    this.y[k] = y;
    this.z[k] = z;
    this.vx[k] = Math.cos(a) * out;
    this.vz[k] = Math.sin(a) * out;
    this.vy[k] = up;
    this.age[k] = 0;
    this.life[k] = 4;
    this.s0[k] = this.s1[k] = (0.07 + Math.random() * 0.16) * fine;
    this.peak[k] = 0.75;
    this.kind[k] = DROP;
    this.tone[k] = 1;
    this.seed[k] = Math.random() * 100;
    this.floorY[k] = floor;
  }

  take() {
    const k = this.next;
    this.next = (this.next + 1) % POOL;
    return k;
  }

  // A ring of foam on the water at (x, y, z), spreading out to r m over `life` s.
  foamAt(x, y, z, r, strength, life) {
    const k = this.fnext;
    this.fnext = (this.fnext + 1) % FOAM;
    this.fx[k] = x;
    this.fy[k] = y + 0.03;
    this.fz[k] = z;
    this.fage[k] = 0;
    this.flife[k] = life;
    this.fr[k] = r;
    this.fstrength[k] = strength;
    this.fseed[k] = Math.random() * 100;
  }

  // ── events ────────────────────────────────────────────────────────────────
  // What a whale's events do here: a blow, a splash, a slap, a leap, a tail
  // going up. (Whatever else comes in is left alone.)
  react(e) {
    switch (e.type) {
      case 'blow':
        this.blow({ x: e.x, y: e.y, z: e.z, size: e.size, kind: e.kind, yaw: e.who ? e.who.yaw : undefined });
        break;
      case 'splash':
        this.splash(e);
        break;
      case 'slap':
        this.splash({ x: e.x, y: e.y, z: e.z, size: (e.size ?? 0.4) * 1.2 });
        break;
      case 'breach':
        // the head leaving the water, streaming
        this.splash({ x: e.x, y: e.y, z: e.z, size: (e.size ?? 0.5) * 0.3 });
        break;
      case 'surface':
        this.foamAt(e.x, e.y - 0.3, e.z, 2.5, 0.35, 3);
        break;
      case 'fluke':
        this.foamAt(e.x, e.y - 1, e.z, 3.5, 0.3, 5);
        break;
      default:
        break;
    }
  }

  // ── each frame ────────────────────────────────────────────────────────────
  update(dt) {
    dt = Math.min(dt, 0.1);
    const wind = this._wind.copy(WIND).multiplyScalar(WIND_SPEED);
    let live = 0;
    let ax = null;
    let az = null;
    // the world position of the first live thing, for the meshes to stand at
    for (let k = 0; k < POOL; k++) {
      if (this.life[k] <= 0) continue;
      this.age[k] += dt;
      const age = this.age[k];
      if (age < 0) {
        live++;
        continue;
      }
      if (age >= this.life[k]) {
        this.life[k] = 0;
        continue;
      }
      const kind = this.kind[k];
      if (kind === DROP) {
        this.vy[k] -= GRAVITY * dt;
        const d = Math.exp(-0.25 * dt);
        this.vx[k] *= d;
        this.vz[k] *= d;
        this.x[k] += this.vx[k] * dt;
        this.y[k] += this.vy[k] * dt;
        this.z[k] += this.vz[k] * dt;
        if (this.vy[k] < 0 && this.y[k] < this.floorY[k]) {
          this.life[k] = 0;
          continue;
        }
      } else {
        // vapour and mist: thrown up, slowed by the air, then hung and drifted on the wind
        const kv = kind === MIST ? 1.2 : 1.5;
        const dv = Math.exp(-kv * dt);
        const dh = Math.exp(-0.9 * dt);
        this.vy[k] = this.vy[k] * dv + (kind === MIST ? -0.5 : 0.18) * (1 - dv);
        this.vx[k] = wind.x + (this.vx[k] - wind.x) * dh;
        this.vz[k] = wind.y + (this.vz[k] - wind.y) * dh;
        this.x[k] += this.vx[k] * dt;
        this.y[k] += this.vy[k] * dt;
        this.z[k] += this.vz[k] * dt;
      }
      live++;
      if (ax === null) {
        ax = this.x[k];
        az = this.z[k];
      }
    }
    this.live = live;
    // the foam
    let flive = 0;
    for (let k = 0; k < FOAM; k++) {
      if (this.flife[k] <= 0) continue;
      this.fage[k] += dt;
      if (this.fage[k] >= this.flife[k]) {
        this.flife[k] = 0;
        continue;
      }
      flive++;
      if (ax === null) {
        ax = this.fx[k];
        az = this.fz[k];
      }
    }
    this.fliveN = flive;
    this.parts.visible = live > 0;
    this.foam.visible = flive > 0;
    if (ax === null) return;
    this.write(ax, az);
  }

  // Put what is live into the buffers, measured from where the meshes stand.
  write(ax, az) {
    // (the meshes are put down again, on a whole metre, when what is live is a long way from them)
    const at = anchor(this.parts, ax, az, REACH);
    anchor(this.foam, ax, az, REACH);
    const ox = at.x;
    const oz = at.z;
    const pos = this.iPos.array;
    const dat = this.iData.array;
    let n = 0;
    for (let k = 0; k < POOL; k++) {
      if (this.life[k] <= 0 || this.age[k] < 0) continue;
      const f = this.age[k] / this.life[k];
      const kind = this.kind[k];
      let alpha;
      let size;
      if (kind === DROP) {
        size = this.s0[k];
        alpha = this.peak[k] * (1 - smooth(0.7, 1, f));
      } else {
        const e = 1 - (1 - f) * (1 - f);
        size = this.s0[k] + (this.s1[k] - this.s0[k]) * e;
        alpha = this.peak[k] * smooth(0, 0.1, f) * (1 - smooth(0.4, 1, f));
      }
      pos[n * 3] = this.x[k] - ox;
      pos[n * 3 + 1] = this.y[k];
      pos[n * 3 + 2] = this.z[k] - oz;
      dat[n * 4] = size;
      dat[n * 4 + 1] = alpha;
      dat[n * 4 + 2] = this.tone[k] + kind * 10; // (the kind rides with the tone: tone, +10 for a drop, +20 for mist)
      dat[n * 4 + 3] = this.seed[k];
      n++;
    }
    this.parts.geometry.instanceCount = n;
    this.iPos.needsUpdate = true;
    this.iData.needsUpdate = true;
    // foam
    const fo = this.foam;
    const fp = this.fPos.array;
    const fd = this.fData.array;
    let m = 0;
    for (let k = 0; k < FOAM; k++) {
      if (this.flife[k] <= 0) continue;
      const f = this.fage[k] / this.flife[k];
      fp[m * 3] = this.fx[k] - fo.position.x;
      fp[m * 3 + 1] = this.fy[k];
      fp[m * 3 + 2] = this.fz[k] - fo.position.z;
      fd[m * 4] = this.fr[k];
      fd[m * 4 + 1] = f;
      fd[m * 4 + 2] = this.fstrength[k];
      fd[m * 4 + 3] = this.fseed[k];
      m++;
    }
    fo.geometry.instanceCount = m;
    this.fPos.needsUpdate = true;
    this.fData.needsUpdate = true;
  }

  // ── what it is drawn with ─────────────────────────────────────────────────
  makeParticles() {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('corner', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.iData = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.iPos);
    geo.setAttribute('iData', this.iData);
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uZenith: SKY.uZenith, uHorizon: SKY.uHorizon, uSunColor: SKY.uSunColor, uSunDir: SKY.uSunDir },
      vertexShader: /* glsl */ `
        attribute vec2 corner;
        attribute vec3 iPos;
        attribute vec4 iData; // size, alpha, tone (+10 drop, +20 mist), seed
        varying vec2 vUv;
        varying vec4 vData;
        void main() {
          vUv = corner;
          vData = iData;
          vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
          mv.xy += corner * iData.x * 0.5;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec4 vData;
        ${NOISE_GLSL}
        void main() {
          float r = length(vUv);
          if (r >= 1.0 || vData.y <= 0.002) discard;
          float drop = step(9.5, vData.z) * step(vData.z, 19.5);
          // a drop is a bright bead; vapour a soft round puff with a ragged edge
          float soft = 1.0 - smoothstep(0.1, 1.0, r);
          float n = vnoise(vUv * 2.6 + vData.w) * 0.65 + vnoise(vUv * 6.0 + vData.w * 1.7) * 0.35;
          float a = mix(soft * soft * (0.55 + 0.9 * n), 1.0 - smoothstep(0.55, 1.0, r), drop);
          // lit by the sky and the sun: white in the day, dark at night
          vec3 sky = mix(uHorizon, uZenith, 0.35);
          float lum = dot(sky, vec3(0.3, 0.59, 0.11)) * 1.7 + max(uSunDir.y, 0.0) * 0.45;
          vec3 c = mix(vec3(0.82, 0.9, 0.96), vec3(1.0), 0.6 + 0.4 * n) * clamp(lum, 0.04, 1.5);
          c += uSunColor * 0.25 * clamp(uSunDir.y * 3.0, 0.0, 1.0);
          gl_FragColor = vec4(c, clamp(a * vData.y, 0.0, 1.0));
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.parts = new THREE.Mesh(geo, mat);
    this.parts.frustumCulled = false;
    this.parts.visible = false;
    this.parts.layers.set(OVER); // thrown up out of the water: drawn over it (render/pipeline.js)
    this.parts.renderOrder = 2;
    this.scene.add(this.parts);
  }

  makeFoam() {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('corner', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.fPos = new THREE.InstancedBufferAttribute(new Float32Array(FOAM * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.fData = new THREE.InstancedBufferAttribute(new Float32Array(FOAM * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.fPos);
    geo.setAttribute('iData', this.fData);
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uZenith: SKY.uZenith, uHorizon: SKY.uHorizon, uSunColor: SKY.uSunColor, uSunDir: SKY.uSunDir },
      vertexShader: /* glsl */ `
        attribute vec2 corner;
        attribute vec3 iPos;
        attribute vec4 iData; // radius, age 0..1, strength, seed
        varying vec2 vUv;
        varying vec4 vData;
        void main() {
          vUv = corner;
          vData = iData;
          vec3 p = iPos + vec3(corner.x, 0.0, corner.y) * iData.x;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec4 vData;
        ${NOISE_GLSL}
        void main() {
          float r = length(vUv);
          if (r >= 1.0) discard;
          float e = vData.y;
          // a ring that runs out and thins, and a boil of white left where it began
          float out_ = 1.0 - (1.0 - e) * (1.0 - e);
          float ringR = mix(0.1, 0.95, out_);
          float w = mix(0.1, 0.36, out_);
          float ring = smoothstep(ringR - w, ringR - w * 0.2, r) * (1.0 - smoothstep(ringR - 0.015, ringR + 0.04, r));
          float n = vnoise(vUv * 7.0 + vData.w) * 0.55 + vnoise(vUv * 17.0 + vData.w * 3.0) * 0.3 + vnoise(vUv * 41.0 - vData.w) * 0.15;
          float boil = (1.0 - smoothstep(0.0, mix(0.4, 0.92, out_), r)) * (1.0 - smoothstep(0.3, 1.0, e));
          float a = (ring * (1.0 - e * 0.8) * 0.85 + boil * 0.8) * smoothstep(0.28, 0.7, n + 0.18) * vData.z;
          a *= 1.0 - smoothstep(0.7, 1.0, e);
          vec3 sky = mix(uHorizon, uZenith, 0.35);
          float lum = dot(sky, vec3(0.3, 0.59, 0.11)) * 1.7 + max(uSunDir.y, 0.0) * 0.45;
          vec3 c = mix(vec3(0.8, 0.9, 0.94), vec3(1.0), n) * clamp(lum, 0.04, 1.5);
          c += uSunColor * 0.2 * clamp(uSunDir.y * 3.0, 0.0, 1.0);
          gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
        }`,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    });
    this.foam = new THREE.Mesh(geo, mat);
    this.foam.frustumCulled = false;
    this.foam.visible = false;
    this.foam.layers.set(OVER);
    this.foam.renderOrder = 1;
    this.scene.add(this.foam);
  }

  dispose() {
    for (const m of [this.parts, this.foam]) {
      this.scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
