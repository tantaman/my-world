// The headlights: two spot lights where the lamps are, one for the low beam
// (which casts the shadows: the posts' and the guardrail's thrown across the
// verge, a truck's on the road ahead) and one for the high beam, each
// projecting its beam's real pattern (beam.js: spotMap) rather than a plain
// cone. Each frame they follow the car, and so do the beam's uniforms that
// everything retroreflective answers.
//
// The rear-view mirror is here too: a small second camera at the back of the
// roof looking down the road behind, drawn into a texture every other frame
// for the mirror's glass (cabin.js). At night it's mostly black, until a
// pair of headlights comes up behind you. It sees only the world's layer,
// not the cabin's (CABIN_LAYER), so it doesn't see the inside of the car.
import * as THREE from 'three';
import { BEAM, BEAM_UNIFORMS, spotMap, lowPattern, highPattern } from './beam.js';

export const LAMP = { colour: new THREE.Color(1.0, 0.86, 0.68) };   // halogen, about 3200 K
export const CABIN_LAYER = 5;   // (the pipeline has 1 and 2: render/pipeline.js)
export const MIRROR = { size: [320, 80], fov: 11, share: 0.08, every: 2 };

const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _p = new THREE.Vector3();
const _a = new THREE.Vector3();

export function createHeadlights({ scene, shadows = true }) {
  const make = (pattern, peak, shadow) => {
    const map = spotMap(pattern);
    const s = new THREE.SpotLight(LAMP.colour, 0, 0, BEAM.cone, 0.12, 2);
    s.map = map.texture;
    s.userData.peak = peak * map.peak;
    if (shadow && shadows) {
      s.castShadow = true;
      s.shadow.mapSize.set(2048, 2048);
      s.shadow.bias = -0.0004;
      s.shadow.normalBias = 0.03;
      s.shadow.camera.near = 0.4;
      s.shadow.camera.far = 160;
    }
    s.layers.enableAll();
    scene.add(s, s.target);
    return s;
  };
  const low = make(lowPattern, BEAM.low, true);
  const high = make(highPattern, BEAM.high, false);
  const state = { high: false, on: true };
  return {
    low,
    high,
    state,
    toggleHigh() { state.high = !state.high; },
    // car: an Object3D with the car's transform, in the scene.
    update(car) {
      car.updateMatrixWorld();
      const m = car.matrixWorld;
      _f.setFromMatrixColumn(m, 0).normalize();
      _u.setFromMatrixColumn(m, 1).normalize();
      _r.setFromMatrixColumn(m, 2).normalize();
      _p.set(BEAM.ahead, BEAM.height, 0).applyMatrix4(m);
      // (the lamps are aimed a touch down, as they are set)
      _a.copy(_f).addScaledVector(_u, -0.012).normalize();
      for (const s of [low, high]) {
        s.position.copy(_p);
        s.target.position.copy(_p).addScaledVector(_a, 10);
        s.target.updateMatrixWorld();
      }
      low.intensity = state.on ? low.userData.peak : 0;
      high.intensity = state.on && state.high ? high.userData.peak : 0;
      const u = BEAM_UNIFORMS;
      u.uLampPos.value.copy(_p);
      u.uLampFwd.value.copy(_a);
      u.uLampUp.value.copy(_u).addScaledVector(_a, -_u.dot(_a)).normalize();
      u.uLampRight.value.crossVectors(_a, u.uLampUp.value).normalize();
      u.uLampLow.value = state.on ? 1 : 0;
      u.uLampHigh.value = state.on && state.high ? 1 : 0;
    },
  };
}

export function createMirror({ carObject }) {
  const target = new THREE.WebGLRenderTarget(MIRROR.size[0], MIRROR.size[1], { type: THREE.HalfFloatType, depthBuffer: true });
  const cam = new THREE.PerspectiveCamera(MIRROR.fov, MIRROR.size[0] / MIRROR.size[1], 0.5, 2500);
  // At the back of the roof, looking back (car-local -X), a touch down.
  cam.position.set(-1.6, 1.42, -0.1);
  cam.rotation.order = 'YXZ';
  cam.rotation.set(-0.012, Math.PI / 2, 0);
  cam.layers.set(0);
  carObject.add(cam);
  let frame = 0;
  return {
    texture: target.texture,
    share: MIRROR.share,
    draw(renderer, scene) {
      if (frame++ % MIRROR.every) return;
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.render(scene, cam);
      renderer.setRenderTarget(was);
    },
  };
}
