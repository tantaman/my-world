// What the trains' paint is: the building material (build/surfaces.js: the
// haze, the sky mirrored in steel and glass, the grain of wood), made glossy
// and worn the way a working engine is.
//
//   - Painted surfaces take a clearcoat, which mirrors the sky (the scene's
//     environment: render/skyLight.ts) where the paint is clean, and less and
//     less of it where the dirt is.
//   - Everything is dirtier the lower it is on the train (road dust, oil, and
//     what the wheels throw up), and what faces up has soot settled on it. Rain
//     and oil run in streaks down the sides. The metal is dirtied half as
//     much: it is wiped, and polished by the hands that use it.
//
// Where a thing is on the train is its place in its car's own frame (x
// across, y up from the rail, z along), which the vertex shader hands on.

import * as THREE from 'three';
import { createBuildingMaterial } from '../build/surfaces.js';

const VARYINGS = `
varying vec3 vTrainPos;
varying vec3 vTrainNor;`;

// How dirty it is here (0 clean .. about 0.7), the coat's strength, and
// the paint's roughness; run before the surface's colour is set.
const WEATHER = /* glsl */ `
float trainCoat = 0.0;
float trainDirt = 0.0;
if (kind != S_GLASS) {
  vec3 tp = vTrainPos;
  vec3 tn = normalize(vTrainNor);
  float low = smoothstep(1.55, 0.5, tp.y);
  float soot = smoothstep(0.55, 0.95, tn.y);
  float spot = vnoise(vec2(tp.z * 1.3 + tp.x * 3.1, tp.y * 1.7 + 5.0));
  float run = streak(vec2(tp.z * 6.0 + tp.x * 4.0, tp.y * 0.35), 0.9) * vnoise(vec2(tp.z * 0.8 + tp.x * 2.0, tp.y * 1.4));
  trainDirt = low * (0.3 + 0.5 * spot) + soot * (0.22 + 0.4 * spot) + smoothstep(0.4, 0.8, run) * 0.22;
  trainDirt = clamp(trainDirt, 0.0, 0.7);
  if (kind == S_STEEL || kind == S_IRON) trainDirt *= 0.5;
  col = mix(col, col * 0.32 + vec3(0.026, 0.021, 0.016), trainDirt);
  if (kind == S_PAINT) {
    rough = mix(0.3, 0.72, trainDirt);
    metal = 0.0;
    trainCoat = 1.0 - trainDirt * 1.25;
  }
}
`;

const COAT = /* glsl */ `
#ifdef USE_CLEARCOAT
  material.clearcoat = clamp(trainCoat, 0.0, 1.0) * 0.55;
  material.clearcoatRoughness = max(material.clearcoatRoughness, 0.0525 + 0.3 * trainDirt);
#endif`;

export function createTrainMaterial() {
  const base = createBuildingMaterial();
  const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: base.side, clearcoat: 1, clearcoatRoughness: 0.12 });
  mat.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${VARYINGS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrainPos = position;\nvTrainNor = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${VARYINGS}`)
      .replace('diffuseColor.rgb = col;', `${WEATHER}\ndiffuseColor.rgb = col;`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>${COAT}`);
  };
  mat.customProgramCacheKey = () => 'train-v1';
  return mat;
}
