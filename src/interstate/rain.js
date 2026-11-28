// Rain: thin short streaks in a box that follows the eye, each drop's place
// a function of its seed and the time (so it needs no state), stretched
// along the way it moves past you (its fall, less the car's speed), and lit
// by what lights it: the car's own beams most of all (beam.js), which is
// what rain at night looks like from behind a windshield, and a little by
// the night itself.
import * as THREE from 'three';
import { BEAM_GLSL, BEAM_UNIFORMS } from './beam.js';

export const RAIN = {
  count: 14000,
  box: [44, 18, 44],       // m round the eye
  fall: 8.5,               // m/s
  wind: [1.2, 0.5],        // m/s, x and z
  width: 0.007,            // m
  shutter: 1 / 90,         // s of travel in a streak
  ambient: 0.004,          // cd/m^2 a drop has with nothing lighting it
  beam: 0.0009,            // of the beam's light a drop gathers (per lux it is lit by)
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
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      ${BEAM_GLSL}
      uniform float uTime;
      uniform vec3 uCentre;
      uniform vec3 uCarVel;
      attribute vec3 aSeed;
      varying float vLit;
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
        float len = length(past) * ${RAIN.shutter.toFixed(4)} * (0.7 + 0.6 * aSeed.x);
        vec3 world = p + along * position.y * len + side * position.x * ${RAIN.width.toFixed(4)};
        float d = max(length(p - uLampPos), 0.5);
        float lit = beamCandela(p) / (d * d) * ${RAIN.beam.toFixed(5)};
        float far = smoothstep(4.0, 20.0, length(p - cameraPosition));
        vLit = (lit / (lit / 0.6 + 1.0) + ${RAIN.ambient.toFixed(4)}) * (1.0 - far * 0.6);
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vLit;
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
    // eye: in the scene; carV: the car's speed (m/s), and whether you're in it
    update(t, dt, eye, carV, inCar) {
      uniforms.uTime.value = t;
      uniforms.uCentre.value.copy(eye);
      const f = BEAM_UNIFORMS.uLampFwd.value;
      uniforms.uCarVel.value.copy(f).multiplyScalar(inCar ? carV : 0).setY(0);
    },
  };
}
