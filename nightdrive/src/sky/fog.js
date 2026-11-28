// The air, in two layers, as the abduction study has it (its weather/fog.js):
//
// 1. Distance fog on every material, thicker near the ground: the optical
//    depth of an exponential-height fog along the view ray, in closed form.
//    Heights are taken from the road's level where the car is (`floor`),
//    so the fog lies in the land whatever height the road has reached.
// 2. Light scattered toward the eye by the air round each lamp, added in the
//    lens pass from the depth buffer and a list of lights. For a point
//    source in even fog the light gathered along a view ray has a closed
//    form, so beams, halos and the glow of a lit sign cost no geometry and
//    no marching; stopping at the depth hides the glow behind things.
//    Here that is what makes the headlights' beams stand in fog and rain,
//    and an oncoming car's lamps swell in the haze long before you see it.
import { Vector4, Color } from 'three/webgpu';
import {
  Fn, uniform, uniformArray, vec3, float, Loop, dot, length, normalize, atan, clamp, max, exp, smoothstep, positionWorld,
  cameraPosition, abs, select, int, mix, mx_noise_float, min,
} from 'three/tsl';

export const FOG = {
  colour: new Color(0.0016, 0.0018, 0.0023),   // linear: the haze lit by the night sky alone
  falloff: 0.012,      // per metre of height: thins higher up, so it lies in the valleys
  start: 4,            // metres of clear air before it begins
};

export const fogUniforms = {
  colour: uniform(FOG.colour.clone()),
  density: uniform(0.001),
  falloff: uniform(FOG.falloff),
  floor: uniform(0),
};

// 0 (clear) .. 1 (all fog) for the current fragment, for scene.fogNode.
export const fogFactor = Fn(() => {
  const eye = cameraPosition;
  const dv = positionWorld.sub(eye);
  const dist = length(dv);
  const ry = dv.y.div(max(dist, 1e-3));
  const b = fogUniforms.falloff;
  const k = b.mul(ry).mul(dist);
  const shape = select(abs(k).lessThan(1e-3), float(1).sub(k.mul(0.5)), float(1).sub(exp(k.negate())).div(k));
  const od = fogUniforms.density.mul(exp(b.negate().mul(eye.y.sub(fogUniforms.floor)))).mul(max(dist.sub(FOG.start), 0)).mul(shape);
  return float(1).sub(exp(od.negate()));
});

// The light list for the scattering: each entry a position, a colour times
// strength, an aim and the cosine of its cone (below -1 for no cone).
export const SCATTER_MAX = 20;

export function createScatterLights() {
  const pos = Array.from({ length: SCATTER_MAX }, () => new Vector4());
  const col = Array.from({ length: SCATTER_MAX }, () => new Vector4());
  const aim = Array.from({ length: SCATTER_MAX }, () => new Vector4(0, -1, 0, -2));
  const u = {
    pos: uniformArray(pos, 'vec4'),
    col: uniformArray(col, 'vec4'),
    aim: uniformArray(aim, 'vec4'),
    count: uniform(0, 'int'),
  };
  let n = 0;
  return {
    uniforms: u,
    begin() { n = 0; },
    // position (Vector3), colour (Color), strength, aim (Vector3 or null), cone
    // half-angle (radians), softness 0..1, and the share of its glow that is
    // a halo all round it rather than in the cone (0..1)
    add(p, colour, strength, dir = null, half = Math.PI, soft = 0.25, halo = 0) {
      if (n >= SCATTER_MAX || strength <= 0) return;
      pos[n].set(p.x, p.y, p.z, halo);
      col[n].set(colour.r * strength, colour.g * strength, colour.b * strength, Math.cos(Math.max(0, half * (1 - soft))));
      if (dir) aim[n].set(dir.x, dir.y, dir.z, Math.cos(half));
      else aim[n].set(0, -1, 0, -2);
      n++;
    },
    end() { u.count.value = n; },
  };
}

// The light gathered along the ray eye + ray * t, 0 < t < dist, from every
// light in the list, in air of the given density (per metre). time drifts
// the wisps.
export const scatter = Fn(([eye, ray, dist, lights, time, density, floorY]) => {
  const sum = vec3(0).toVar();
  Loop(lights.count, ({ i }) => {
    const p = lights.pos.element(i).xyz.toVar();
    const c = lights.col.element(i).toVar();
    const a = lights.aim.element(i).toVar();
    const rel = p.sub(eye);
    const b = dot(rel, ray).toVar();
    const h = max(length(rel.sub(ray.mul(b))), 0.08).toVar();
    const glow = atan(dist.sub(b).div(h)).add(atan(b.div(h))).div(h);
    // The cone: is the ray inside it where it passes the light? Three points
    // round the nearest one, so a cone crossed beside its lamp still shows.
    const coneSum = float(0).toVar();
    const wispSum = float(0).toVar();
    Loop({ start: int(-1), end: int(2), type: 'int', condition: '<', name: 'j' }, ({ j }) => {
      const t = clamp(b.add(h.mul(float(j)).mul(1.2)), 0, dist);
      const q = eye.add(ray.mul(t));
      const v = normalize(q.sub(p));
      const inCone = select(a.w.lessThan(-1.5), float(1), smoothstep(a.w, c.w, dot(v, a.xyz)));
      coneSum.addAssign(inCone);
      // Wisps: slow 3D noise, denser low down.
      const n = mx_noise_float(q.mul(vec3(0.18, 0.3, 0.18)).add(vec3(time.mul(0.4), time.mul(-0.03), time.mul(0.25))));
      wispSum.addAssign(n.mul(0.5).add(0.8).mul(exp(q.y.sub(floorY).mul(-0.04))));
    });
    const near = clamp(b, 0, dist);
    const atten = exp(density.mul(near).mul(-1.0));
    const shaped = mix(coneSum.div(3), float(1), lights.pos.element(i).w);
    sum.addAssign(c.xyz.mul(glow).mul(shaped).mul(wispSum.div(3)).mul(atten));
  });
  return sum.mul(density);
});

// The car's own beams in the air, marched along the view ray: what the
// closed form above cannot do for a lamp seen from just behind it, whose
// light all goes away from the eye in a sharply cut pattern. At each of
// BEAM_STEPS points (spaced more closely near the car, jittered per pixel so
// the steps do not band) the beam's candela toward that point over the
// distance squared, times how much the air sends back toward the eye
// (Henyey-Greenstein: haze scatters mostly forward, so a beam seen from
// behind is faint unless the air is thick), times the air's density.
export const BEAM_AIR = { steps: 14, far: 140, g: 0.75, back: -0.4, backShare: 0.06 };

const hg = (cosT, g) => float((1 - g * g) / (4 * Math.PI)).div(float(1 + g * g).sub(cosT.mul(2 * g)).pow(1.5));
// Droplets scatter mostly forward, with a little lobe straight back (the
// glory): what makes your own beams a grey wall in thick fog.
export const phase = (cosT) => hg(cosT, BEAM_AIR.g).mul(1 - BEAM_AIR.backShare).add(hg(cosT, BEAM_AIR.back).mul(BEAM_AIR.backShare));

export const beamAir = Fn(([eye, ray, dist, density, floorY, candela, lampPos, jitter]) => {
  const sum = vec3(0).toVar();
  const far = min(dist, BEAM_AIR.far);
  Loop(BEAM_AIR.steps, ({ i }) => {
    // Quadratic spacing: fine near the car, coarse far off.
    const a = float(i).add(jitter).div(BEAM_AIR.steps);
    const b = float(i).add(1).add(jitter).div(BEAM_AIR.steps);
    const t0 = a.mul(a).mul(far);
    const t1 = b.mul(b).mul(far);
    const t = t0.add(t1).mul(0.5);
    const p = eye.add(ray.mul(t));
    const toP = p.sub(lampPos);
    const r2 = max(dot(toP, toP), 0.25);
    // (the angle between the light's way, lamp to here, and the way back to the eye)
    const cosT = dot(normalize(toP), ray.negate());
    const air = density.mul(exp(p.y.sub(floorY).mul(-FOG.falloff)));
    sum.addAssign(candela(p).div(r2).mul(phase(cosT)).mul(air).mul(t1.sub(t0)).mul(exp(air.mul(t).negate())));
  });
  return sum;
});
