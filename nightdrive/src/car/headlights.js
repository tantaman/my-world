// The headlights: two spot lights where the lamps are, one for the low beam
// (which casts the shadows: the posts' and the guardrail's thrown across the
// verge, a truck's on the road ahead) and one for the high beam, each shaped
// by its pattern (car/beam.js) rather than by a plain cone. Each frame they
// follow the car, the beam's uniforms follow them (for everything
// retroreflective), and their light in the air goes on the fog's list.
import { SpotLight, Color, Vector3 } from 'three/webgpu';
import { BEAM, beamUniforms, beamAngles, lowPattern, highPattern } from './beam.js';
import { positionWorld, Fn } from 'three/tsl';

export const LAMP = {
  colour: new Color(1.0, 0.86, 0.68),   // halogen, about 3200 K
  cone: 0.86,                          // radians: the spot's own cone, wide enough for the whole pattern
  // Their light in the air (sky/fog.js): candela times this, the beam seen
  // from behind it scatters back weakly (a narrow, low glow ahead).
  air: 0.035,
  airHalf: 0.2,
};

const _f = new Vector3();
const _r = new Vector3();
const _u = new Vector3();
const _p = new Vector3();
const _l = new Vector3();

export function createHeadlights({ scene, has }) {
  const make = (pattern, shadow) => {
    const s = new SpotLight(LAMP.colour, 0, 0, LAMP.cone, 0.12, 2);
    // (an Fn: three keys its shaders by the light's colorNode, and calls it with the light's projected coordinate)
    s.colorNode = Fn(() => {
      const a = beamAngles(positionWorld);
      return pattern(a.x, a.y);
    });
    if (shadow && has('shadows')) {
      s.castShadow = true;
      s.shadow.mapSize.set(2048, 2048);
      s.shadow.bias = -0.0004;
      s.shadow.normalBias = 0.03;
      s.shadow.camera.near = 0.4;
      s.shadow.camera.far = 160;
    }
    scene.add(s, s.target);
    return s;
  };
  const low = make(lowPattern, true);
  const high = make(highPattern, false);
  const state = { high: false, on: true };

  return {
    low,
    high,
    state,
    toggleHigh() { state.high = !state.high; },
    // car: an Object3D with the car's transform (the scene's origin taken off).
    update(carObject, scatterLights) {
      carObject.updateMatrixWorld();
      const m = carObject.matrixWorld;
      _f.setFromMatrixColumn(m, 0).normalize();
      _u.setFromMatrixColumn(m, 1).normalize();
      _r.setFromMatrixColumn(m, 2).normalize();
      _p.set(BEAM.ahead, BEAM.height, 0).applyMatrix4(m);
      // The lamps are aimed a touch down, as they are set.
      const aim = _l.copy(_f).addScaledVector(_u, -0.012).normalize();
      for (const s of [low, high]) {
        s.position.copy(_p);
        s.target.position.copy(_p).addScaledVector(aim, 10);
      }
      low.intensity = state.on ? BEAM.low : 0;
      high.intensity = state.on && state.high ? BEAM.high : 0;
      const u = beamUniforms;
      u.pos.value.copy(_p);
      u.fwd.value.copy(aim);
      u.up.value.copy(_u).addScaledVector(aim, -_u.dot(aim)).normalize();
      u.right.value.crossVectors(aim, u.up.value).normalize();
      u.low.value = state.on ? 1 : 0;
      u.high.value = state.on && state.high ? 1 : 0;
    },
  };
}
