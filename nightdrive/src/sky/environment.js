// The night sky as light, as in the abduction study (its light/environment.js):
// our own sky dome drawn once into a small cube and set as the scene's
// environment. It is the faint cool fill on everything the headlights miss
// (what lets the treeline read against the sky, and the median's grass be
// more than black), and the sky that the wet road, the car's hood and the
// glass reflect. Drawn again when the weather changes.
import { Scene, Mesh, CubeCamera, CubeRenderTarget, HalfFloatType, LinearMipmapLinearFilter } from 'three/webgpu';

export const ENVIRONMENT = {
  size: 64,           // pixels a cube face
  strength: 1.0,      // scene.environmentIntensity
};

export function createEnvironment({ renderer, scene, sky }) {
  const target = new CubeRenderTarget(ENVIRONMENT.size, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  const cubeCamera = new CubeCamera(1, 4000, target);
  const own = new Scene();
  const dome = new Mesh(sky.object.geometry, sky.object.material);
  dome.frustumCulled = false;
  own.add(dome, cubeCamera);
  scene.environment = target.texture;
  scene.environmentIntensity = ENVIRONMENT.strength;
  let drawn = false;
  return {
    redraw() { drawn = false; },
    update() {
      if (!drawn) { cubeCamera.update(renderer, own); drawn = true; }
    },
  };
}
