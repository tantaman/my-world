// A motel's own light, and what it gives its shiny things to reflect.
//
// The game's pool of lights (render/lights.js) is a few, for fires and
// lanterns in the forest. A motel at night is lit by a dozen and more: the
// lot's sodium lamps on their poles, a lamp by every door. So the road has
// lights of its own for them, always there and always the same number (a
// shader is compiled for so many lights; change it and everything is
// compiled again): spot lights for the lot's lamps, looking down, casting
// the shadows the lot is made of, and point lights for the doors. Each
// frame they go to the lamps nearest the eye, and a lamp's light fades as
// it is about to lose its place, rather than going out between one frame
// and the next. What stands at a motel doesn't move, so the spots' shadows
// are drawn once each time a spot is given a lamp, not every frame. (The
// lamps are still the game's sources too, marked `lit: false`, so the air
// glows round them as it does round a fire.)
//
// The reflections: a cube of what's round the eye, taken once at each motel
// you come to (the sky, the lit rooms, the neon), made into the scene's
// environment, so a car's paint, a window, a wet lot reflect the place
// they're in, as the abduction study's sky cube does.
import * as THREE from 'three';

export const LAMP_POOL = {
  spots: 3,              // the lot's lamps lit at once (each casting shadows)
  points: 8,             // the doors' lamps lit at once
  spotAngle: 1.12,       // rad: half the spread of a lot lamp's light
  penumbra: 0.85,
  shadowMap: 1024,       // texels a side of a lot lamp's shadow
  fade: 0.35,            // as the game's pool: how close the next one's claim is before a light starts going out
  cube: 128,             // texels a side of the reflections' cube
  eye: 1.6,              // m over the lot the cube is taken from
};

const _v = new THREE.Vector3();

export function createMotelLights({ scene, shadows, points: pointCount = LAMP_POOL.points }) {
  const spots = [];
  for (let i = 0; i < LAMP_POOL.spots; i++) {
    const l = new THREE.SpotLight(0xffffff, 0, 30, LAMP_POOL.spotAngle, LAMP_POOL.penumbra, 2);
    l.castShadow = shadows;
    l.shadow.mapSize.set(LAMP_POOL.shadowMap, LAMP_POOL.shadowMap);
    l.shadow.camera.near = 0.4;
    l.shadow.camera.far = 40;
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.03;
    l.shadow.autoUpdate = false;
    l.userData.at = null;
    scene.add(l, l.target);
    spots.push(l);
  }
  const points = [];
  for (let i = 0; i < pointCount; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 8, 2);
    scene.add(l);
    points.push(l);
  }
  const ranked = [];
  const all = [...spots, ...points];

  // Give a kind of light to the lamps of that kind that matter most from the eye.
  function give(pool, lamps, kind, eye) {
    ranked.length = 0;
    for (const L of lamps) {
      if (L.kind !== kind) continue;
      const d2 = (L.x - eye.x) ** 2 + (L.y - eye.y) ** 2 + (L.z - eye.z) ** 2;
      ranked.push({ L, claim: (L.power * L.range * L.range) / Math.max(d2, 1) });
    }
    ranked.sort((a, b) => b.claim - a.claim);
    const cut = ranked.length > pool.length ? ranked[pool.length].claim : 0;
    for (let i = 0; i < pool.length; i++) {
      const l = pool[i];
      const r = ranked[i];
      if (!r) {
        l.intensity = 0;
        l.userData.at = null;
        continue;
      }
      const { L } = r;
      const fade = cut > 0 ? Math.min(1, (r.claim / cut - 1) / LAMP_POOL.fade) : 1;
      l.color.setRGB(L.colour[0], L.colour[1], L.colour[2]);
      l.intensity = L.power * fade;
      l.distance = L.range;
      if (l.isSpotLight) {
        // (a spot's shadow is drawn again only when it's somewhere new)
        if (!l.userData.at || l.userData.at.distanceToSquared(_v.set(L.x, L.y, L.z)) > 1e-4) {
          l.userData.at = (l.userData.at ?? new THREE.Vector3()).set(L.x, L.y, L.z);
          l.shadow.needsUpdate = true;
          l.shadow.camera.far = L.range + 2;
          l.shadow.camera.updateProjectionMatrix();
        }
        l.position.set(L.x, L.y, L.z);
        l.target.position.set(L.x, L.y - 10, L.z);
        l.target.updateMatrixWorld();
      } else {
        l.position.set(L.x, L.y, L.z);
      }
    }
  }

  return {
    // lamps: [{ x, y, z (m, where it's drawn), kind: 'lot' | 'door', colour, power (cd), range (m) }]
    update(eye, lamps) {
      give(spots, lamps, 'lot', eye);
      give(points, lamps, 'door', eye);
    },
    // What's lit just now, the lot's lamps first (for the rain).
    lights: all,
    // Draw the shadows again (once what they fall on has been stood up).
    reshadow() {
      for (const l of spots) l.shadow.needsUpdate = true;
    },
  };
}

// The scene's reflections: a cube taken at a place, blurred for each
// roughness (PMREM), always the same size, so swapping one for another
// compiles nothing again.
export function createReflections({ renderer, scene }) {
  const cubeTarget = new THREE.WebGLCubeRenderTarget(LAMP_POOL.cube, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.3, 3000, cubeTarget);
  cubeCam.layers.set(0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let env = null;
  let where = null;
  return {
    // Take it from `at` (m, where it's drawn); `id` says which place it is, so it's taken once.
    take(at, id) {
      if (where === id) return false;
      where = id;
      cubeCam.position.copy(at);
      cubeCam.updateMatrixWorld();
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      cubeCam.update(renderer, scene);
      renderer.shadowMap.autoUpdate = shadows;
      env = pmrem.fromCubemap(cubeTarget.texture, env);
      scene.environment = env.texture;
      return true;
    },
    get id() {
      return where;
    },
    dispose() {
      scene.environment = null;
      env?.dispose();
      cubeTarget.dispose();
      pmrem.dispose();
    },
  };
}
