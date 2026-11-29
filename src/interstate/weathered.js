// What the motels are built of: painted block, poured concrete, shingle,
// painted steel. One material for all of it, as the abduction study has
// (its materials/weathered.js, made again here in GLSL for the game's
// standard materials): the code's own colour, with a photograph of a real
// surface under it for its lumps and stains (render/photos.ts), and over
// that what years by a highway do: streaks running down, dirt splashed up
// the foot of a wall, a darker painted band at the foot if there is one,
// the block's courses showing through the paint, and the night's damp,
// darker and smoother, more so on what faces up and isn't under a roof.
//
// The photo is laid from three sides by the surface's normal (triplanar),
// in the coordinates of the mesh itself: a motel's parts are built in its
// lot's frame (motel.js), metres from the lot's front corner, y up from the
// lot, so a merged box needs no texture coordinates, nothing jumps as the
// road's origin moves, and the dirt knows where the ground is.
//
// Every knob is a uniform and every part is always in the shader, so all
// the weathered surfaces share one program.
import * as THREE from 'three';
import { NOISE_GLSL } from '../render/glsl.js';
import { photo, photosOn, PHOTO_GLSL } from '../render/photos.ts';
import { WEATHER_UNIFORMS } from './look.js';

// The photographs, and the metres one covers.
export const WEATHERED_PHOTOS = {
  paint: () => photo('painted_concrete_02', 4),        // paint over concrete: brush marks, chips, stains
  concrete: () => photo('concrete_floor_worn_001', 3),   // a walk worn by feet and cars
  // shingles, 27 courses to a repeat: at an asphalt shingle's 14 cm, 3.8 m
  // (Poly Haven says 8, which would make them clay tiles)
  shingle: () => photo('grey_roof_01', 3.8),
};

const DEFAULTS = {
  colour: [0.4, 0.38, 0.34],   // linear albedo
  photo: 'paint',              // which of WEATHERED_PHOTOS, or null
  sat: 0.3,                    // 0: only the photo's light and dark; 1: its hue too
  photoAmount: 1,              // how much of its light and dark is kept
  bump: 0.8,                   // how much its normal map tips the light
  courses: null,               // [w, h] m: block courses showing through the paint
  streaks: 0.4,                // dark streaks running down, 0..1
  dirt: 0.5,                   // dirt up the foot, 0..1
  dirtHeight: 0.6,             // m it reaches up
  band: null,                  // { colour, height }: a painted band at the foot
  rough: 0.8,
  metal: 0,
  outdoors: 1,                 // 0..1: how much of the weather's wet reaches it
  vary: 0.12,                  // how much the colour wanders, in broad blotches
};

// A uniform for each knob, from the options.
function knobs(o) {
  const p = o.photo && photosOn() ? WEATHERED_PHOTOS[o.photo]() : null;
  return {
    uColour: { value: new THREE.Color(...o.colour) },
    uBand: { value: new THREE.Color(...(o.band?.colour ?? [0, 0, 0])) },
    uBandHeight: { value: o.band ? o.band.height : -1 },
    uPhotoMap: { value: p?.map ?? null },
    uPhotoArm: { value: p?.arm ?? null },
    uPhotoNormal: { value: p?.normal ?? null },
    uPhotoMetres: { value: p?.metres ?? 1 },
    uPhotoAmount: { value: p ? o.photoAmount : 0 },
    uSat: { value: o.sat },
    uBump: { value: p ? o.bump : 0 },
    uCourses: { value: new THREE.Vector2(...(o.courses ?? [0, 0])) },
    uStreaks: { value: o.streaks },
    uDirt: { value: o.dirt },
    uDirtHeight: { value: o.dirtHeight },
    uRough: { value: o.rough },
    uMetal: { value: o.metal },
    uOutdoors: { value: o.outdoors },
    uVary: { value: o.vary },
  };
}

const VERT_HEAD = /* glsl */ `
varying vec3 vObj;
varying vec3 vObjN;
varying vec3 vAxX;
varying vec3 vAxY;
varying vec3 vAxZ;
`;
const VERT_BODY = /* glsl */ `
vObj = position;
vObjN = normalize(objectNormal);
vAxX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
vAxY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
vAxZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vObj;
varying vec3 vObjN;
varying vec3 vAxX;
varying vec3 vAxY;
varying vec3 vAxZ;
uniform vec3 uColour, uBand;
uniform float uBandHeight;
uniform sampler2D uPhotoMap, uPhotoArm, uPhotoNormal;
uniform float uPhotoMetres, uPhotoAmount, uSat, uBump;
uniform vec2 uCourses;
uniform float uStreaks, uDirt, uDirtHeight, uRough, uMetal, uOutdoors, uVary;
uniform float uWet;
${NOISE_GLSL}
${PHOTO_GLSL}
float wRough;
float wWet;
vec3 wTilt;
`;

// Worked out in the colour's place, used again for the roughness and the normal.
const FRAG_COLOUR = /* glsl */ `
{
  vec3 P = vObj;
  vec3 Ng = normalize(vObjN);
  // the three sides' weights, and coordinates that run so that each side's
  // tangent, bitangent and normal are right-handed, as the normal map was made
  vec3 wt = pow(abs(Ng), vec3(4.0));
  wt /= (wt.x + wt.y + wt.z);
  float sx = Ng.x < 0.0 ? -1.0 : 1.0;
  float sy = Ng.y < 0.0 ? -1.0 : 1.0;
  float sz = Ng.z < 0.0 ? -1.0 : 1.0;
  vec2 uvX = vec2(-P.z * sx, P.y) / uPhotoMetres;
  vec2 uvY = vec2(P.x, -P.z * sy) / uPhotoMetres;
  vec2 uvZ = vec2(P.x * sz, P.y) / uPhotoMetres;
  vec2 dxX = dFdx(uvX), dyX = dFdy(uvX);
  vec2 dxY = dFdx(uvY), dyY = dFdy(uvY);
  vec2 dxZ = dFdx(uvZ), dyZ = dFdy(uvZ);
  vec3 detail = vec3(1.0);
  float armG = 0.0;
  wTilt = vec3(0.0);
  if (uPhotoAmount > 0.0) {
    vec3 shade = photoShade(uPhotoMap, uPhotoArm, uvX, dxX, dyX, uSat) * wt.x
      + photoShade(uPhotoMap, uPhotoArm, uvY, dxY, dyY, uSat) * wt.y
      + photoShade(uPhotoMap, uPhotoArm, uvZ, dxZ, dyZ, uSat) * wt.z;
    detail = mix(vec3(1.0), shade, uPhotoAmount);
    float armMean = textureLod(uPhotoArm, vec2(0.5), PHOTO_MEAN_LEVEL).g;
    armG = (textureGrad(uPhotoArm, uvX, dxX, dyX).g * wt.x + textureGrad(uPhotoArm, uvY, dxY, dyY).g * wt.y
      + textureGrad(uPhotoArm, uvZ, dxZ, dyZ).g * wt.z - armMean) * uPhotoAmount;
    vec2 tX = photoTilt(uPhotoNormal, uvX, dxX, dyX);
    vec2 tY = photoTilt(uPhotoNormal, uvY, dxY, dyY);
    vec2 tZ = photoTilt(uPhotoNormal, uvZ, dxZ, dyZ);
    wTilt = vec3(0.0, tX.y, -tX.x * sx) * wt.x + vec3(tY.x, 0.0, -tY.y * sy) * wt.y + vec3(tZ.x * sz, tZ.y, 0.0) * wt.z;
  }
  // where on the face this is, in metres: along it and up it
  vec2 face = abs(Ng.y) > 0.6 ? P.xz : (abs(Ng.x) > abs(Ng.z) ? vec2(P.z, P.y) : vec2(P.x, P.y));
  float faceAA = max(fwidth(face.x), fwidth(face.y)) + 1e-4;   // (outside any branch)
  float blot = fbm4(face * 0.45 + vec2(P.y * 0.3)) - 0.5;
  vec3 c = uColour * (1.0 + blot * uVary * 2.0) * detail;
  // the block's courses, in running bond, as shallow grooves the paint fills
  if (uCourses.x > 0.0 && abs(Ng.y) < 0.6) {
    float row = floor(face.y / uCourses.y);
    float u = face.x / uCourses.x + 0.5 * mod(row, 2.0);
    vec2 g = vec2(abs(fract(u) - 0.5) * uCourses.x, abs(fract(face.y / uCourses.y) - 0.5) * uCourses.y);
    vec2 edge = 0.5 * uCourses - g;   // m to the nearest joint, each way
    float aa = faceAA;
    float joint = 1.0 - smoothstep(0.004, 0.008 + aa, min(edge.x, edge.y));
    c *= 1.0 - joint * 0.28;
    // (the groove's sides tip the light: toward the joint, across it)
    float sideV = (1.0 - smoothstep(0.0, 0.012 + aa, edge.y)) * sign(fract(face.y / uCourses.y) - 0.5);
    float sideU = (1.0 - smoothstep(0.0, 0.012 + aa, edge.x)) * sign(fract(u) - 0.5);
    vec3 alongU = abs(Ng.x) > abs(Ng.z) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    wTilt += (alongU * sideU + vec3(0.0, 1.0, 0.0) * sideV) * 0.35;
  }
  // streaks running down from what's above
  float streak = smoothstep(0.45, 0.85, fbm4(vec2(face.x * 3.1, P.y * 0.22) + 7.3)) * uStreaks;
  c *= 1.0 - streak * 0.4;
  // a painted band at the foot, its edge a little uneven
  float inBand = 1.0 - smoothstep(-0.006, 0.006, P.y - uBandHeight + (vnoise(vec2(face.x * 2.0, 1.0)) - 0.5) * 0.02);
  c = mix(c, uBand * (1.0 + blot * uVary) * detail, inBand * step(0.0, uBandHeight));
  // dirt splashed up from the ground
  float dirt = (1.0 - smoothstep(0.0, uDirtHeight, P.y + (fbm4(face * 1.7) - 0.5) * 0.3)) * uDirt;
  c *= 1.0 - dirt * 0.5;
  // the night's damp: more where it faces up, none under a roof
  wWet = uWet * uOutdoors * (0.45 + 0.55 * max(Ng.y, 0.0));
  c *= 1.0 - wWet * 0.3;
  diffuseColor.rgb = c;
  wRough = clamp(uRough + armG + blot * 0.1 + streak * 0.05 - wWet * 0.4, 0.06, 1.0);
}
`;

let made = 0;

// A weathered surface (see DEFAULTS for the options).
export function createWeatheredMaterial(options = {}) {
  const o = { ...DEFAULTS, ...options };
  const u = knobs(o);
  const mat = new THREE.MeshStandardMaterial({ roughness: o.rough, metalness: o.metal });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u, WEATHER_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${VERT_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOUR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = wRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = uMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (wTilt.x * vAxX + wTilt.y * vAxY + wTilt.z * vAxZ) * uBump);');
  };
  mat.customProgramCacheKey = () => `interstate-weathered-${photosOn()}`;
  mat.userData.knobs = u;
  mat.userData.id = made++;
  return mat;
}
