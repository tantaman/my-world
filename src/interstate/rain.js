// Rain: thin short streaks in a box that follows the eye, each drop's place
// a function of its seed and the time (so it needs no state), stretched
// along the way it moves past you (its fall, less the car's speed), and lit
// by what lights it: the car's own beams most of all (beam.js), which is
// what rain at night looks like from behind a windshield; at a motel, its
// lamps (the nearest few of lamps.js's lights), which is what it looks like
// from under the walk; and a little by the night itself.
import * as THREE from 'three';
import { BEAM_GLSL, BEAM_UNIFORMS } from './beam.js';

export const RAIN = {
  count: 14000,
  box: [44, 18, 44],       // m round the eye
  fall: 8.5,               // m/s
  wind: [1.2, 0.5],        // m/s, x and z
  width: 0.007,            // m
  shutter: 1 / 90,         // s of travel in a streak, seen from a moving car
  shutterFoot: 1 / 35,     // and standing still: rain under a lamp is all long streaks
  minPixels: 0.9,          // a streak is never drawn thinner than this, its light spread to match
  ambient: 0.004,          // cd/m^2 a drop has with nothing lighting it
  beam: 0.0009,            // of the beam's light a drop gathers (per lux it is lit by)
  lamps: 6,                // the motel's lamps a drop is lit by, at the most
  lampGather: 0.006,       // of a lamp's light a drop gives back (per lux): seen across the light, each drop a glint of it
  spotCos: 0.43,           // a lot lamp lights the rain within this of straight down (cosine)
};

export function createRain({ rate = 1 }) {
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('uv', base.getAttribute('uv'));
  const seeds = new Float32Array(RAIN.count * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
  geo.instanceCount = Math.round(RAIN.count * rate);
  const uniforms = {
    ...BEAM_UNIFORMS,
    uTime: { value: 0 },
    uCentre: { value: new THREE.Vector3() },
    uCarVel: { value: new THREE.Vector3() },
    uShutter: { value: RAIN.shutter },
    uScreenH: { value: 1080 },
    uLampAt: { value: Array.from({ length: RAIN.lamps }, () => new THREE.Vector4()) },     // xyz, and 1 for a lamp that looks down
    uLampCol: { value: Array.from({ length: RAIN.lamps }, () => new THREE.Vector3()) },    // its colour times its candela
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      ${BEAM_GLSL}
      uniform float uTime;
      uniform vec3 uCentre;
      uniform vec3 uCarVel;
      uniform float uShutter, uScreenH;
      uniform vec4 uLampAt[${RAIN.lamps}];
      uniform vec3 uLampCol[${RAIN.lamps}];
      attribute vec3 aSeed;
      varying vec3 vLit;
      varying vec2 vUv;
      void main() {
        vec3 box = vec3(${RAIN.box.map((x) => x.toFixed(1)).join(', ')});
        vec3 vel = vec3(${RAIN.wind[0].toFixed(2)}, -${RAIN.fall.toFixed(2)}, ${RAIN.wind[1].toFixed(2)});
        vec3 travelled = aSeed * box + vel * uTime;
        vec3 rel = mod(travelled - uCentre + box * 0.5, box) - box * 0.5;
        vec3 p = uCentre + rel;
        // The streak: along the way it moves past the eye, facing the eye.
        vec3 past = vel - uCarVel;
        vec3 along = normalize(past);
        vec3 toCam = normalize(cameraPosition - p);
        vec3 side = normalize(cross(along, toCam));
        float len = length(past) * uShutter * (0.7 + 0.6 * aSeed.x);
        // (no thinner than a pixel or so: a hair-thin streak flickers in and out; its light spread to match)
        float pixel = 2.0 * length(cameraPosition - p) / (projectionMatrix[1][1] * uScreenH);
        float width = max(${RAIN.width.toFixed(4)}, pixel * ${RAIN.minPixels.toFixed(2)});
        vec3 world = p + along * position.y * len + side * position.x * width;
        float d = max(length(p - uLampPos), 0.5);
        float lit = beamCandela(p) / (d * d) * ${RAIN.beam.toFixed(5)};
        vec3 lamps = vec3(0.0);
        for (int i = 0; i < ${RAIN.lamps}; i++) {
          vec3 to = uLampAt[i].xyz - p;
          float d2 = max(dot(to, to), 0.25);
          float down = uLampAt[i].w > 0.5 ? smoothstep(${RAIN.spotCos.toFixed(3)}, ${(RAIN.spotCos + 0.2).toFixed(3)}, to.y / sqrt(d2)) : 1.0;
          lamps += uLampCol[i] / d2 * down;
        }
        vec3 all = vec3(lit) + lamps * ${RAIN.lampGather.toFixed(5)};
        float far = smoothstep(4.0, 20.0, length(p - cameraPosition));
        vLit = (all / (all / 0.6 + 1.0) + ${RAIN.ambient.toFixed(4)}) * (1.0 - far * 0.6) * (${RAIN.width.toFixed(4)} / width);
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vLit;
      varying vec2 vUv;
      void main() {
        float across = abs(vUv.x - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(0.85, 0.88, 0.95) * vLit * (1.0 - across), 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return {
    object: mesh,
    // eye: in the scene; carV: the car's speed (m/s), and whether you're in it;
    // lamps: the lights at hand (three.js lights: where, how bright, which kind)
    update(t, dt, eye, carV, inCar, lamps = [], screenH = 1080) {
      uniforms.uTime.value = t;
      uniforms.uShutter.value = inCar ? RAIN.shutter : RAIN.shutterFoot;
      uniforms.uScreenH.value = screenH;
      for (let i = 0; i < RAIN.lamps; i++) {
        const l = lamps[i];
        if (!l || !(l.intensity > 0)) {
          uniforms.uLampCol.value[i].set(0, 0, 0);
          continue;
        }
        uniforms.uLampAt.value[i].set(l.position.x, l.position.y, l.position.z, l.isSpotLight ? 1 : 0);
        uniforms.uLampCol.value[i].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity);
      }
      uniforms.uCentre.value.copy(eye);
      const f = BEAM_UNIFORMS.uLampFwd.value;
      uniforms.uCarVel.value.copy(f).multiplyScalar(inCar ? carV : 0).setY(0);
    },
  };
}
