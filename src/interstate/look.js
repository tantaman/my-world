// What the interstate is drawn with (fetched with the rest of the visit):
// the ground, its paint and its verges; sign faces; the small bright things
// (glints); a trailer's tape; neon; and the plainer stuff, posts, steel,
// wood, bark, needles, concrete. In the game's way (render/README.md):
// standard materials with GLSL let into them, photographs of real surfaces
// for the fine detail (render/photos.ts) and the code's own colours.
//
// The ground's patterns are laid on where a pixel is along the road (s,
// wrapped at the world's PERIOD so a float keeps it exact) and across it
// (d), which the ground's grid hands over as attributes: so the paint is
// sharp whatever the grid's spacing, and nothing jumps as the origin moves.
//
// What is retroreflective answers the car's own lamps (beam.js), by the
// beam's pattern, not by the lights: paint (whose glass beads drown in the
// rain), the reflectors, the signs' sheeting, a trailer's tape.
import * as THREE from 'three';
import { NOISE_GLSL, WORLD_NOISE_GLSL, PERIOD } from '../render/glsl.js';
import { SHARED } from '../render/uniforms.js';
import { photo, PHOTO_GLSL } from '../render/photos.ts';
import { BEAM_GLSL, BEAM_UNIFORMS } from './beam.js';

// The world's period, as the ground's s is wrapped (ground.js).
export const S_PERIOD = PERIOD;
// What the weather does to every surface: how wet (0..1).
export const WEATHER_UNIFORMS = { uWet: { value: 0 } };

// The ground's colours (linear albedo, dry), and its paint (m; RL in cd/m^2/lux).
export const GROUND = {
  asphalt: [0.072, 0.07, 0.068],
  asphaltNew: [0.045, 0.044, 0.043],
  shoulder: [0.085, 0.082, 0.077],
  concrete: [0.2, 0.19, 0.175],
  tar: [0.02, 0.02, 0.02],
  white: [0.62, 0.62, 0.6],
  yellow: [0.55, 0.36, 0.07],
  gravel: [0.12, 0.11, 0.095],
  grass: [0.07, 0.066, 0.038],     // late November: mostly brown
  grassGreen: [0.045, 0.06, 0.03],
  leaves: [0.075, 0.048, 0.028],
  canopy: [0.032, 0.033, 0.027],
  pine: [0.018, 0.027, 0.018],
  paint: { width: 0.15, edgeIn: 0.12, dash: PERIOD / 336, on: 3.05, rlWhite: 0.32, rlYellow: 0.22, wetLoss: 0.88 },
};

const f1 = (x) => Number(x).toFixed(5);

// The ground, for a road of a kind (its section: road.js).
export function createGroundMaterial(route) {
  const S = route.section;
  const asphalt = photo('asphalt_02', 3.5);
  const concrete = photo('brushed_concrete', 2.5);
  const litter = photo('forrest_ground_03', 2.5);
  const leaves = photo('forest_leaves_02', 2.5);
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const P = GROUND.paint;
  const INNER = S.innerShoulder > 0 ? S.innerShoulder : 1;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, BEAM_UNIFORMS, WEATHER_UNIFORMS, {
      uAsphalt: { value: asphalt.map }, uAsphaltN: { value: asphalt.normal }, uAsphaltA: { value: asphalt.arm },
      uConcrete: { value: concrete.map }, uConcreteN: { value: concrete.normal }, uConcreteA: { value: concrete.arm },
      uLitter: { value: litter.map }, uLitterA: { value: litter.arm },
      uLeaves: { value: leaves.map }, uLeavesA: { value: leaves.arm },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 road;
        attribute vec4 more;
        attribute vec3 along;
        varying vec4 vRoad;
        varying vec4 vMore;
        varying vec3 vAlong;
        varying vec3 vUp;
        varying vec3 vDrawn;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vRoad = road;
        vMore = more;
        vAlong = normalize(mat3(modelMatrix) * along);
        vUp = normalize(mat3(modelMatrix) * objectNormal);
        vDrawn = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vRoad;
        varying vec4 vMore;
        varying vec3 vAlong;
        varying vec3 vUp;
        varying vec3 vDrawn;
        uniform float uWet;
        uniform sampler2D uAsphalt, uAsphaltN, uAsphaltA, uConcrete, uConcreteN, uConcreteA, uLitter, uLitterA, uLeaves, uLeavesA;
        const float PERIOD = ${PERIOD.toFixed(1)};
        ${NOISE_GLSL}
        ${WORLD_NOISE_GLSL}
        ${PHOTO_GLSL}
        ${BEAM_GLSL}
        float gRough;
        vec3 gNormal;
        vec3 gEmit;
        float paintLine(float dist, float w) {
          float aa = max(fwidth(dist), 1e-4);
          float h = w * 0.5;
          float cover = smoothstep(aa + h, max(h - aa, 0.0), dist);
          return cover * min(w / (aa * 2.0), 1.0);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float s = vRoad.x;
          float d = vRoad.y;
          float hm = vRoad.z;
          float can = vRoad.w;
          float conc = vMore.x;
          float u = abs(d) - hm;
          vec2 p = vec2(s, d);
          float n64 = wnoise(p, 1.0 / 64.0);
          float n64b = wnoise(p, 1.0 / 64.0, vec2(3.7, 9.1));
          float n16 = wnoise(p, 1.0 / 16.0, vec2(1.3, 4.4));
          float n16b = wnoise(p, 1.0 / 16.0, vec2(7.9, 2.2));
          float n4 = wnoise(p, 0.25, vec2(5.5, 0.7));
          float n4b = wnoise(p, 0.25, vec2(8.1, 3.3));
          // Zones across the road. The shoulder's outer edge is ragged.
          float ragged = (n4 - 0.5) * 0.25 + (n16 - 0.5) * 0.3;
          float paved = smoothstep(${f1(-INNER - 0.03)}, ${f1(-INNER + 0.03)}, u) * smoothstep(${f1(route.edge + 0.05)}, ${f1(route.edge - 0.05)}, u + min(ragged, 0.0));
          float lanes = ${S.innerShoulder > 0 ? 'smoothstep(-0.02, 0.02, u)' : `smoothstep(${f1(-INNER - 0.02)}, ${f1(-INNER + 0.02)}, u)`} * smoothstep(${f1(route.lanesW + 0.02)}, ${f1(route.lanesW - 0.02)}, u);
          float shoulder = max(paved - lanes, 0.0);
          float beyond = u - ${f1(route.edge)};
          bool inMedian = u < ${f1(-INNER)};
          float gravelBand = inMedian ? smoothstep(${f1(-INNER - 0.6)}, ${f1(-INNER - 0.2)}, u) : smoothstep(1.1, 0.4, beyond - ragged);
          float gravel = gravelBand * (1.0 - paved);
          float canopyK = smoothstep(1.5, 5.0, can);
          float leafy = clamp(smoothstep(0.35, 0.7, vMore.y) * smoothstep(12.0, 26.0, beyond + (n16b - 0.5) * 12.0) + (inMedian ? vMore.z * smoothstep(-6.0, -9.0, u) : 0.0), 0.0, 1.0);
          float groundOnly = max(1.0 - paved - gravel, 0.0);
          float leafK = groundOnly * leafy * (1.0 - canopyK);
          float grassK = max(groundOnly * (1.0 - canopyK) - leafK, 0.0);

          // The photos, round their own averages (render/photos.ts).
          vec2 uvA = p / ${f1(asphalt.metres)};
          vec2 uvC = p / ${f1(concrete.metres)};
          vec2 uvL = p / ${f1(litter.metres)};
          vec2 uvF = p / ${f1(leaves.metres)};
          vec3 asphShade = photoShade(uAsphalt, uAsphaltA, uvA, dFdx(uvA), dFdy(uvA), 0.4);
          vec3 concShade = photoShade(uConcrete, uConcreteA, uvC, dFdx(uvC), dFdy(uvC), 0.3);
          vec3 litShade = photoShade(uLitter, uLitterA, uvL, dFdx(uvL), dFdy(uvL), 0.6);
          vec3 leafShade = photoShade(uLeaves, uLeavesA, uvF, dFdx(uvF), dFdy(uvF), 0.6);
          vec2 tiltA = photoTilt(uAsphaltN, uvA, dFdx(uvA), dFdy(uvA));
          vec2 tiltC = photoTilt(uConcreteN, uvC, dFdx(uvC), dFdy(uvC));

          // The lanes: asphalt (older and greyer in places, new and black in
          // others), or concrete with its joints; wheel tracks polished; an
          // oil drip line down each lane; sealed cracks (tar) wandering.
          float laneU = fract(u / ${f1(S.lane)}) * ${f1(S.lane)};
          float tracks = (paintLine(abs(laneU - 0.95), 0.65) + paintLine(abs(laneU - 2.75), 0.65)) * lanes * 0.5;
          float drip = paintLine(abs(laneU - 1.83), 0.5) * lanes * (n16b * 0.6 + 0.2);
          float age = smoothstep(0.3, 0.7, n64b);
          vec3 asphaltC = mix(vec3(${GROUND.asphaltNew.join(', ')}), vec3(${GROUND.asphalt.join(', ')}), age) * asphShade;
          float tarN = abs(wnoise(vec2(s * 0.25, d * 1.4), 1.0 / 16.0, vec2(2.0)) - 0.5);
          float tar = paintLine(tarN, 0.012) * smoothstep(0.45, 0.6, n64) * paved * (1.0 - conc);
          float jd = abs(fract((s + d * 0.12) / ${f1(PERIOD / 896)}) - 0.5) * ${f1(PERIOD / 896)};
          float joint = paintLine(jd, 0.012) * conc * lanes;
          vec3 concreteC = vec3(${GROUND.concrete.join(', ')}) * concShade * (n16 * 0.3 + 0.85) * (1.0 - joint * 0.7);
          vec3 laneC = mix(asphaltC, concreteC, conc) * (1.0 - tracks * 0.18) * (1.0 - drip * 0.3);
          vec3 shoulderC = mix(vec3(${GROUND.shoulder.join(', ')}) * asphShade, concreteC, conc * 0.8);
          // Rumble strips: milled grooves in each shoulder, beside the edge line.
          float rp = ${f1(PERIOD / 13653)};
          float g = fract(s / rp);
          float groove = smoothstep(0.08, 0.2, g) * smoothstep(0.66, 0.54, g);
          float rumble = ${S.rumble ? '1.0' : '0.0'} * (paintLine(abs(u - ${f1(route.lanesW + 0.38)}), 0.4) + paintLine(abs(u + 0.38), 0.4)) * groove * shoulder;
          // The paint: yellow by the median (or a double yellow down a back
          // road's crown), dashed white between lanes, white at the right edge. Worn.
          float wear = smoothstep(0.25, 0.6, n4b + (n16b - 0.5) * 0.6) * 0.55 + 0.45;
          float df = fract(s / ${f1(P.dash)});
          float dashOn = ${f1(P.on / P.dash)};
          float dash = smoothstep(0.0, 0.004, df) * smoothstep(dashOn + 0.004, dashOn, df);
          float yellow = paintLine(abs(u - ${f1(P.edgeIn)}), ${f1(P.width)}) * wear;
          float laneLine = ${S.lanes > 1 ? '1.0' : '0.0'} * paintLine(abs(u - ${f1(S.lane)}), ${f1(P.width)}) * dash;
          float white = (laneLine + paintLine(abs(u - ${f1(route.lanesW - P.edgeIn)}), ${f1(P.width)})) * wear;
          vec3 pavedC = mix(mix(shoulderC, laneC, lanes), vec3(${GROUND.tar.join(', ')}), tar) * (1.0 - rumble * 0.45);
          vec3 roadC = mix(mix(pavedC, vec3(${GROUND.white.join(', ')}), clamp(white, 0.0, 1.0)), vec3(${GROUND.yellow.join(', ')}), clamp(yellow, 0.0, 1.0));
          // Off the road: gravel, grass going brown (patches still green), leaves, the canopy.
          vec3 grassC = mix(vec3(${GROUND.grass.join(', ')}), vec3(${GROUND.grassGreen.join(', ')}), smoothstep(0.45, 0.7, n16)) * litShade * (n4 * 0.4 + 0.8);
          vec3 leavesC = vec3(${GROUND.leaves.join(', ')}) * leafShade;
          vec3 gravelC = vec3(${GROUND.gravel.join(', ')}) * litShade;
          vec3 canopyC = mix(vec3(${GROUND.canopy.join(', ')}), vec3(${GROUND.pine.join(', ')}), smoothstep(0.4, 0.65, n64)) * (n4b * 0.8 + 0.6);
          vec3 albedo = roadC * paved + gravelC * gravel + grassC * grassK + leavesC * leafK + canopyC * canopyK;
          // Wet: darker and glossy, water standing in the ruts, at the edges, in the low spots.
          float rut = clamp(tracks * 2.0 * smoothstep(0.45, 0.62, n16) + smoothstep(0.58, 0.7, n16b) * paved * 0.8 + paintLine(abs(u - ${f1(route.edge - 0.4)}), 0.8) * 0.6, 0.0, 1.0);
          float pool = rut * uWet * paved;
          float darken = mix(1.0, mix(0.5, 0.32, pool), uWet * clamp(paved + gravel + grassK * 0.4, 0.0, 1.0));
          diffuseColor.rgb = albedo * darken;
          float dryRough = mix(0.72, 0.68, conc) - tracks * 0.12 - tar * 0.35 - (white + yellow) * 0.15;
          float roadRough = mix(dryRough, mix(0.2, 0.035, pool), uWet);
          gRough = clamp(mix(mix(0.9, 0.55, uWet), roadRough, paved), 0.03, 1.0);
          // Relief: the photos' own, flattened under water.
          vec2 tilt = (tiltA * lanes * (1.0 - conc) + tiltC * lanes * conc * 0.6 + tiltA * shoulder) * (1.0 - pool * 0.95) * 0.6;
          vec3 T = normalize(vAlong);
          vec3 N = normalize(vUp);
          vec3 B = cross(T, N);
          gNormal = normalize(N + T * tilt.x + B * tilt.y);
          // The paint's retroreflection: the beam sent back to the driver.
          float rl = (white * ${f1(P.rlWhite)} + yellow * ${f1(P.rlYellow)}) * (1.0 - uWet * ${f1(P.wetLoss)});
          vec3 paintCol = mix(vec3(1.0, 0.97, 0.9), vec3(1.0, 0.68, 0.18), yellow / max(white + yellow, 1e-3));
          gEmit = paintCol * rl * retroFlat(vDrawn);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize((viewMatrix * vec4(gNormal, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += gEmit;');
  };
  mat.customProgramCacheKey = () => `interstate-ground-${route.kind}`;
  return mat;
}

// Sign faces: retroreflective sheeting. Lit as any surface, and giving back
// the beam as emissive, in proportion to how white each part of the face is
// (white sheeting returns ten times what green does), with a knee on what it
// returns so the legend stays brighter than the field under high beams.
export const SHEETING = { white: 260, colour: 0.12, dirt: 0.7, knee: 0.035 };
export function createSignMaterial(map) {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.42, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, BEAM_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDrawn;\nvarying vec3 vUp;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvDrawn = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvUp = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vDrawn;\nvarying vec3 vUp;\n${BEAM_GLSL}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float white = smoothstep(0.25, 0.75, dot(c, vec3(0.2126, 0.7152, 0.0722)));
          float ra = mix(${f1(SHEETING.white * SHEETING.colour)}, ${f1(SHEETING.white)}, white) * ${f1(SHEETING.dirt)};
          float E = retro(vDrawn, normalize(vUp) * (gl_FrontFacing ? 1.0 : -1.0));
          totalEmissiveRadiance += c * ra * E / (E / ${f1(SHEETING.knee)} + 1.0);
        }`);
  };
  mat.customProgramCacheKey = () => 'interstate-sign';
  return mat;
}

// A trailer's conspicuity tape: red and white lengths of sheeting.
export function createTapeMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, BEAM_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDrawn;\nvarying vec3 vUp;\nvarying vec2 vTape;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvDrawn = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvUp = normalize(mat3(modelMatrix) * objectNormal);\nvTape = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vDrawn;\nvarying vec3 vUp;\nvarying vec2 vTape;\n${BEAM_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float tapeWhite = step(0.5, fract(vTape.x * 8.0));
        diffuseColor.rgb = mix(vec3(0.6, 0.03, 0.02), vec3(0.85, 0.85, 0.82), tapeWhite);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * mix(60.0, 330.0, tapeWhite) * retro(vDrawn, normalize(vUp) * (gl_FrontFacing ? 1.0 : -1.0));`);
  };
  mat.customProgramCacheKey = () => 'interstate-tape';
  return mat;
}

// Small bright things (glints.js): billboards at least a pixel and a half
// across, their light spread over what they cover. A lamp gives its own
// candela toward its facing; a reflector the beam it sends back; a beacon
// flashes. Additive, after the opaque world, never writing depth.
export function createGlintMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...BEAM_UNIFORMS, uTime: SHARED.uTime, uLines: SHARED.uLines, uAir: { value: 0.001 } },
    vertexShader: /* glsl */ `
      ${BEAM_GLSL}
      uniform float uTime;
      uniform float uLines;
      uniform float uAir;
      attribute vec4 gPos;   // xyz, size (m)
      attribute vec4 gCol;   // rgb times strength, kind (0 lamp, 1 reflector, 2 beacon)
      attribute vec4 gDir;   // facing (0: all round), sharpness
      varying vec3 vEnergy;
      varying vec2 vQuad;
      float hash1(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        vec4 viewC = modelViewMatrix * vec4(gPos.xyz, 1.0);
        float dist = max(-viewC.z, 0.05);
        float pxPerM = projectionMatrix[1][1] * uLines / (dist * 2.0);
        float half_ = max(gPos.w * 0.5, 0.8 / pxPerM);
        vec3 world = (modelMatrix * vec4(gPos.xyz, 1.0)).xyz;
        vec3 toEye = normalize(cameraPosition - world);
        bool round_ = length(gDir.xyz) < 0.5;
        float facing = round_ ? 1.0 : pow(clamp(dot(normalize(gDir.xyz), toEye), 0.0, 1.0), gDir.w);
        float cd;
        if (gCol.w < 0.5) cd = facing;
        else if (gCol.w < 1.5) cd = retro(world, round_ ? toEye : normalize(gDir.xyz));
        else {
          float ph = hash1(gPos.x * 0.37 + gPos.z * 1.31);
          float f = fract(uTime * 0.42 + ph);
          cd = smoothstep(0.0, 0.04, f) * smoothstep(0.42, 0.36, f);
        }
        // (lost in the air on the way, as the fog takes what is behind it)
        float air = exp(-uAir * max(dist - 4.0, 0.0) * 0.5);
        vEnergy = gCol.rgb * cd * air / (half_ * half_ * 0.785);
        vQuad = position.xy;
        gl_Position = projectionMatrix * vec4(viewC.xy + position.xy * half_, viewC.z, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vEnergy;
      varying vec2 vQuad;
      void main() {
        float r = length(vQuad);
        gl_FragColor = vec4(vEnergy * exp(-4.0 * r * r), 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// Something that gives light of its own (neon, a lit window, a lamp's
// face): a colour times a brightness (cd/m^2), unlit.
export function createLitMaterial(color, strength, { map = null, side = THREE.FrontSide } = {}) {
  const c = new THREE.Color(...color).multiplyScalar(strength);
  return new THREE.MeshBasicMaterial({ color: c, map, side, toneMapped: false });
}

// Plain stuff.
export const plain = {
  galvanised: () => new THREE.MeshStandardMaterial({ color: new THREE.Color(0.24, 0.245, 0.24), metalness: 0.6, roughness: 0.48 }),
  rail: () => new THREE.MeshStandardMaterial({ color: new THREE.Color(0.28, 0.285, 0.28), metalness: 0.6, roughness: 0.42, side: THREE.DoubleSide }),
  white: () => new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.5, 0.47), roughness: 0.6 }),
  back: () => new THREE.MeshStandardMaterial({ color: new THREE.Color(0.16, 0.16, 0.155), roughness: 0.55, metalness: 0.4 }),
  wood: () => new THREE.MeshStandardMaterial({ color: new THREE.Color(0.045, 0.03, 0.02), roughness: 0.9 }),
  bark: () => new THREE.MeshStandardMaterial({ color: new THREE.Color(0.11, 0.095, 0.08), roughness: 0.92 }),
  needles: () => new THREE.MeshStandardMaterial({ color: new THREE.Color(0.022, 0.034, 0.02), roughness: 0.85 }),
  cedar: () => new THREE.MeshStandardMaterial({ color: new THREE.Color(0.02, 0.028, 0.017), roughness: 0.85 }),
};

// Concrete (the overpasses, a kerb), its photo laid on each face by its own axes.
export function createConcreteMaterial(albedo = [0.2, 0.19, 0.17]) {
  const c = photo('concrete_wall_008', 2.5);
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(...albedo), roughness: 0.85 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uC = { value: c.map };
    shader.uniforms.uCA = { value: c.arm };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;\nvarying vec3 vLocalN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvLocal = position;\nvLocalN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLocal;\nvarying vec3 vLocalN;\nuniform sampler2D uC, uCA;\n${PHOTO_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 an = abs(vLocalN);
          vec2 st = (an.y > 0.6 ? vLocal.xz : (an.x > an.z ? vLocal.zy : vLocal.xy)) / ${f1(c.metres)};
          diffuseColor.rgb *= photoShade(uC, uCA, st, dFdx(st), dFdy(st), 0.3);
        }`);
  };
  mat.customProgramCacheKey = () => 'interstate-concrete';
  return mat;
}

// A paved surface laid in strips (a ramp, a lot, a county road), its uv
// running across (u, 0..1) and along (v, metres): asphalt with edge lines,
// and a centre line if it's a road.
export function createStripMaterial({ centre = false, edges = true, stalls = 0 } = {}) {
  const a = photo('asphalt_02', 3.5);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, BEAM_UNIFORMS, WEATHER_UNIFORMS, { uA: { value: a.map }, uAA: { value: a.arm } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStrip;\nvarying vec3 vDrawn;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvStrip = uv;\nvDrawn = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vStrip;\nvarying vec3 vDrawn;\nuniform sampler2D uA, uAA;\nuniform float uWet;\n${PHOTO_GLSL}\n${BEAM_GLSL}
        float stripLine(float dist, float w) { float aa = max(fwidth(dist), 1e-4); float h = w * 0.5; return smoothstep(aa + h, max(h - aa, 0.0), dist) * min(w / (aa * 2.0), 1.0); }
        float gStripPaint;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 st = vec2(vStrip.x * 6.0, vStrip.y) / ${f1(a.metres)};
          vec3 base = vec3(0.06, 0.058, 0.056) * photoShade(uA, uAA, st, dFdx(st), dFdy(st), 0.4);
          float w = 0.0;
          ${edges ? 'w += stripLine(abs(vStrip.x - 0.04), 0.02) + stripLine(abs(vStrip.x - 0.96), 0.02);' : ''}
          ${centre ? 'w += stripLine(abs(vStrip.x - 0.5), 0.015) * step(0.5, fract(vStrip.y / 12.0));' : ''}
          ${stalls ? `w += stripLine(abs(fract(vStrip.y / ${f1(stalls)} + 0.5) - 0.5) * ${f1(stalls)}, 0.1) * step(0.62, vStrip.x) * step(vStrip.x, 0.97);` : ''}
          gStripPaint = clamp(w, 0.0, 1.0);
          diffuseColor.rgb = mix(base * mix(1.0, 0.5, uWet), vec3(0.55, 0.55, 0.52), gStripPaint);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.78, 0.12, uWet);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * gStripPaint * 0.25 * (1.0 - uWet * 0.85) * retroFlat(vDrawn);');
  };
  mat.customProgramCacheKey = () => `interstate-strip-${centre}-${edges}-${stalls}`;
  return mat;
}
