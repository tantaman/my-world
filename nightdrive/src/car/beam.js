// The headlights' beam, as a pattern of intensity over angle, written once
// and used twice: as the colour of the headlights' spot lights (so the road
// is lit in the right shape) and by everything retroreflective (paint,
// signs, reflectors, eyes), which sends the light that reaches it back to
// the driver, a little above the lamps.
//
// The low beam is a US one: a hot spot a degree and a half down and a little
// right, a sharp cutoff at the horizon on the left (where oncoming drivers
// are) that rises toward the right (the kick-up that lights the shoulder and
// the signs), a wide spread low down, and a little spill above the cutoff.
// The high beam is a tighter, much stronger spot on the horizon.
//
// Angles are in degrees in the lamps' own frame: h to the right, v up.
import { Vector3 } from 'three/webgpu';
import { Fn, uniform, vec3, float, exp, max, smoothstep, mix, dot, normalize, length, atan, clamp } from 'three/tsl';

export const BEAM = {
  low: 26000,          // cd at the low beam's hot spot (both lamps together)
  high: 70000,         // cd at the high beam's
  height: 0.68,        // m: the lamps above the ground
  ahead: 2.05,         // m: the lamps ahead of the car's middle
  // Retroreflection: how far the driver's eye is from the lamps (m), which
  // sets the observation angle, and that angle at which a reflector has
  // dropped to half its strength (degrees).
  eyeOffset: 0.8,
  halfAngle: 0.55,
};

// Where the lamps are and which way they point (world, the scene's origin),
// and which beams are on: set each frame by car/headlights.js.
export const beamUniforms = {
  pos: uniform(new Vector3()),
  fwd: uniform(new Vector3(1, 0, 0)),
  right: uniform(new Vector3(0, 0, 1)),
  up: uniform(new Vector3(0, 1, 0)),
  low: uniform(1),     // 0 or 1
  high: uniform(0),
};

const DEG = 180 / Math.PI;

const gauss = (x, w) => exp(x.div(w).mul(x.div(w)).negate());

// Relative intensity (peak 1) of the low beam at angles (h, v).
export const lowPattern = Fn(([h, v]) => {
  const cut = mix(float(-0.55), float(1.0), smoothstep(-0.5, 7.0, h));
  const below = smoothstep(cut.add(0.3), cut.sub(0.3), v);
  const hot = gauss(h.sub(2.0), 8.0).mul(gauss(v.add(1.6), 1.5));
  const body = gauss(h, 19.0).mul(gauss(v.add(3.0), 4.5)).mul(0.32);
  const wide = gauss(h, 42.0).mul(smoothstep(-28.0, -4.0, v)).mul(0.07);
  const spill = gauss(h, 25.0).mul(gauss(max(v.sub(cut), 0), 7.0)).mul(0.018);
  return hot.add(body).add(wide).mul(below).add(spill);
});

// Relative intensity (peak 1) of the high beam.
export const highPattern = Fn(([h, v]) => {
  const hot = gauss(h, 5.5).mul(gauss(v.add(0.3), 2.0));
  const body = gauss(h, 16.0).mul(gauss(v.add(1.2), 5.0)).mul(0.28);
  return hot.add(body);
});

// The angles (degrees) from the lamps to a world point.
export const beamAngles = Fn(([p]) => {
  const u = beamUniforms;
  const rel = p.sub(u.pos);
  const z = max(dot(rel, u.fwd), 0.001);
  const h = atan(dot(rel, u.right), z).mul(DEG);
  const v = atan(dot(rel, u.up), z).mul(DEG);
  return vec3(h, v, length(rel));
});

// Candela toward world point p from the lamps that are on.
export const beamCandela = Fn(([p]) => {
  const a = beamAngles(p);
  const u = beamUniforms;
  const ahead = smoothstep(-0.2, 0.05, dot(normalize(p.sub(u.pos)), u.fwd));
  return lowPattern(a.x, a.y).mul(u.low).mul(BEAM.low).add(highPattern(a.x, a.y).mul(u.high).mul(BEAM.high)).mul(ahead);
});

// The light a retroreflector at p (facing n) sends back to the driver, per
// unit of its coefficient (cd per lux per m^2): the illuminance on it from
// the lamps, times how well it returns light at the angle between lamps
// and eye as seen from it, times how squarely it faces the lamps.
// Returns a luminance (cd/m^2) once multiplied by the coefficient.
export const retro = Fn(([p, n]) => {
  const u = beamUniforms;
  const rel = p.sub(u.pos);
  const d = max(length(rel), 0.5);
  const E = beamCandela(p).div(d.mul(d));
  const alpha = atan(float(BEAM.eyeOffset), d).mul(DEG);
  const k = float(1).div(alpha.div(BEAM.halfAngle).mul(alpha.div(BEAM.halfAngle)).add(1));
  const facing = clamp(dot(n, rel.div(d).negate()), 0, 1);
  return E.mul(k).mul(facing);
});

// As retro, for paint on the road: the coefficient (RL, cd/m^2/lux) is
// measured lying flat, at 30 m, so the illuminance is taken square to the
// light and the observation-angle loss is relative to that at 30 m.
const ALPHA_30 = Math.atan(BEAM.eyeOffset / 30) * DEG;
const K_30 = 1 / ((ALPHA_30 / BEAM.halfAngle) ** 2 + 1);
export const retroFlat = Fn(([p]) => {
  const u = beamUniforms;
  const rel = p.sub(u.pos);
  const d = max(length(rel), 0.5);
  const E = beamCandela(p).div(d.mul(d));
  const alpha = atan(float(BEAM.eyeOffset), d).mul(DEG);
  const k = float(1).div(alpha.div(BEAM.halfAngle).mul(alpha.div(BEAM.halfAngle)).add(1)).div(K_30);
  // (paint very near the car, seen steeply, returns less)
  return E.mul(k).mul(smoothstep(3.0, 9.0, d));
});
