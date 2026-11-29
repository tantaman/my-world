// The car's headlights, as a pattern of intensity over angle, written once
// (in GLSL and in JavaScript) and used three ways:
//   - as a picture projected by the headlights' spot light (spotMap), so the
//     road is lit in the shape a real low beam lights it;
//   - by everything retroreflective (BEAM_GLSL's retro, retroFlat): road
//     paint, reflectors, signs, a trailer's tape, which send the beam back to
//     the driver's eye a little above the lamps, far brighter than anything
//     round them scatters it;
//   - by the glow of the beams in the air, where it is thick.
//
// The low beam is a US one: a hot spot a degree and a half down and a little
// right; a sharp cutoff at the horizon on the left, where oncoming drivers
// are, rising toward the right (the kick-up that lights the shoulder and the
// signs); a wide spread low down; a little spill above the cutoff. The high
// beam is a tighter, far stronger spot on the horizon. Angles in degrees in
// the lamps' own frame: h to the right, v up.
import * as THREE from 'three';

export const BEAM = {
  low: 26000,          // cd at the low beam's hot spot (both lamps together)
  high: 70000,         // cd at the high beam's
  height: 0.68,        // m: the lamps above the ground
  ahead: 2.05,         // m: the lamps ahead of the car's middle
  cone: 0.86,          // radians: the spot light's own cone, wide enough for the whole pattern
  // Retroreflection: how far the driver's eye is from the lamps (m), which
  // sets the observation angle, and the angle at which a reflector has
  // fallen to half its strength (degrees).
  eyeOffset: 0.8,
  halfAngle: 0.55,
};

// Where the lamps are and which way they point (in the interstate's scene),
// and which beams are on: set each frame by headlights.js.
export const BEAM_UNIFORMS = {
  uLampPos: { value: new THREE.Vector3() },
  uLampFwd: { value: new THREE.Vector3(1, 0, 0) },
  uLampRight: { value: new THREE.Vector3(0, 0, 1) },
  uLampUp: { value: new THREE.Vector3(0, 1, 0) },
  uLampLow: { value: 1 },
  uLampHigh: { value: 0 },
};

const gauss = (x, w) => Math.exp(-(x / w) * (x / w));
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Relative intensity (peak about 1) of each beam at (h, v) degrees.
export function lowPattern(h, v) {
  const cut = -0.55 + 1.55 * sstep(-0.5, 7, h);
  const below = sstep(cut + 0.3, cut - 0.3, v);
  const hot = gauss(h - 2, 8) * gauss(v + 1.6, 1.5);
  const body = gauss(h, 19) * gauss(v + 3, 4.5) * 0.32;
  const wide = gauss(h, 42) * sstep(-28, -4, v) * 0.07;
  const spill = gauss(h, 25) * gauss(Math.max(v - cut, 0), 7) * 0.018;
  return (hot + body + wide) * below + spill;
}
export function highPattern(h, v) {
  return gauss(h, 5.5) * gauss(v + 0.3, 2) + gauss(h, 16) * gauss(v + 1.2, 5) * 0.28;
}

export const BEAM_GLSL = /* glsl */ `
uniform vec3 uLampPos;
uniform vec3 uLampFwd;
uniform vec3 uLampRight;
uniform vec3 uLampUp;
uniform float uLampLow;
uniform float uLampHigh;
float beamGauss(float x, float w) { float t = x / w; return exp(-t * t); }
float lowPattern(float h, float v) {
  float cut = -0.55 + 1.55 * smoothstep(-0.5, 7.0, h);
  float below = smoothstep(cut + 0.3, cut - 0.3, v);
  float hot = beamGauss(h - 2.0, 8.0) * beamGauss(v + 1.6, 1.5);
  float body = beamGauss(h, 19.0) * beamGauss(v + 3.0, 4.5) * 0.32;
  float wide = beamGauss(h, 42.0) * smoothstep(-28.0, -4.0, v) * 0.07;
  float spill = beamGauss(h, 25.0) * beamGauss(max(v - cut, 0.0), 7.0) * 0.018;
  return (hot + body + wide) * below + spill;
}
float highPattern(float h, float v) {
  return beamGauss(h, 5.5) * beamGauss(v + 0.3, 2.0) + beamGauss(h, 16.0) * beamGauss(v + 1.2, 5.0) * 0.28;
}
// Candela from the lamps that are on toward a point (in the scene).
float beamCandela(vec3 p) {
  vec3 rel = p - uLampPos;
  float z = max(dot(rel, uLampFwd), 0.001);
  float h = degrees(atan(dot(rel, uLampRight), z));
  float v = degrees(atan(dot(rel, uLampUp), z));
  float ahead = smoothstep(-0.2, 0.05, dot(normalize(rel), uLampFwd));
  return (lowPattern(h, v) * uLampLow * ${BEAM.low.toFixed(1)} + highPattern(h, v) * uLampHigh * ${BEAM.high.toFixed(1)}) * ahead;
}
// How much a retroreflector loses as the eye moves off the lamps' line, at distance d.
float retroLoss(float d) {
  float a = degrees(atan(${BEAM.eyeOffset.toFixed(3)}, d)) / ${BEAM.halfAngle.toFixed(3)};
  return 1.0 / (a * a + 1.0);
}
// What a retroreflector at p facing n sends back to the driver, per unit of
// its coefficient (cd per lux, or per lux per m^2 for sheeting).
float retro(vec3 p, vec3 n) {
  vec3 rel = p - uLampPos;
  float d = max(length(rel), 0.5);
  return beamCandela(p) / (d * d) * retroLoss(d) * clamp(dot(n, -rel / d), 0.0, 1.0);
}
// ...for paint lying on the road, whose coefficient (RL) is measured at 30 m.
float retroFlat(vec3 p) {
  vec3 rel = p - uLampPos;
  float d = max(length(rel), 0.5);
  return beamCandela(p) / (d * d) * retroLoss(d) / retroLoss(30.0) * smoothstep(3.0, 9.0, d);
}
`;

// The low beam (or the high), as a picture for a spot light to project:
// relative intensity over the cone (the light's shadow camera looks along
// it with a field of view of twice the cone, so a pixel at (u, v) is the
// direction whose tangents are (2u - 1, 2v - 1) times the cone's).
export function spotMap(pattern = lowPattern, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const t = Math.tan(BEAM.cone);
  let peak = 0;
  const vals = new Float32Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size) * 2 - 1;
      const y = 1 - ((j + 0.5) / size) * 2; // (the canvas's top is up)
      const h = (Math.atan(x * t) * 180) / Math.PI;
      const v = (Math.atan(y * t) * 180) / Math.PI;
      const val = pattern(h, v);
      vals[j * size + i] = val;
      peak = Math.max(peak, val);
    }
  }
  for (let k = 0; k < size * size; k++) {
    // (stored gamma-encoded, so the faint spill keeps some steps of 8 bits; read back linear as sRGB is)
    const s = Math.round((vals[k] / peak) ** (1 / 2.2) * 255);
    img.data[k * 4] = img.data[k * 4 + 1] = img.data[k * 4 + 2] = s;
    img.data[k * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { texture: tex, peak };
}
