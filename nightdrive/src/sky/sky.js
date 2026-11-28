// The night sky: a dome round the eye, never fogged, drawn first.
//
// What a rural sky at 3 a.m. has, at about its real brightness (cd/m^2, the
// units the lights are in): a floor of airglow, darker overhead and paler
// toward the horizon; the glow of towns over the horizon, warm, in a few
// directions; stars, as points a pixel wide whose brightnesses fall off as
// real magnitudes do; the Milky Way when the moon is down; the moon itself,
// with its phase, lighting the air round it blue; and cloud, from a few
// wisps to a low overcast lit from below by the towns. Cloud hides the stars.
//
// Stars are laid on a cube's faces (a grid on each, one star at most to a
// cell, kept inside it), so each pixel need look in one cell only.
import { Mesh, SphereGeometry, MeshBasicNodeMaterial, BackSide, Vector3, Color } from 'three/webgpu';
import {
  Fn, vec2, vec3, float, positionLocal, normalize, max, min, mix, smoothstep, exp, dot, uniform, clamp, abs, pow, floor,
  fract, hash, select, fwidth, length, mx_fractal_noise_float, color, sqrt,
} from 'three/tsl';
import { weatherUniforms } from './weather.js';
import { fogUniforms } from './fog.js';

export const SKY = {
  zenith: new Color(0.00011, 0.00014, 0.00024),     // airglow overhead, moonless (21.5 mag/arcsec^2 is about 0.00017)
  horizon: new Color(0.0009, 0.00095, 0.0011),       // paler and warmer low down
  townGlow: new Color(0.006, 0.0036, 0.0016),        // sodium and LED over the towns, at the horizon
  moonSky: new Color(0.0025, 0.0045, 0.009),         // the air lit by a full moon, overhead (blue)
  moonDisc: 1800,                                    // cd/m^2 of the full moon's face (it is 2500; the grade keeps it a disc)
  moonRadius: 0.0068,                                // radians: a little larger than real (0.0045), as a lens with a long throw shows it
  overcast: new Color(0.0011, 0.0009, 0.0008),       // a low cloud deck lit from below, far from towns
  starCells: 900,                                    // cells across each cube face
  starChance: 0.045,                                 // of a cell holding a star
  starFaint: 0.00025,                                // the faintest star, of the brightest
  starBright: 1.6,                                   // cd/m^2 a pixel of the brightest stars reaches, about
  milky: 0.00035,
};

const RADIUS = 2000;

export function createSky({ seed, moon }) {
  // Where the moon is: low in the south-west, in the world's own directions.
  const az = 2.2 + (seed % 7) * 0.4;
  const el = 0.32;
  const moonDir = new Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
  const u = {
    time: uniform(0),
    moon: uniform(moon),
    moonDir: uniform(moonDir.clone()),
    // The towns over the horizon: three directions and strengths.
    towns: [0, 1, 2].map((k) => ({ dir: uniform(new Vector3()), strength: uniform(0) })),
    galPole: uniform(new Vector3(0.3, 0.55, -0.78).normalize()),
  };
  for (let k = 0; k < 3; k++) {
    const a = ((seed * 0.37 + k * 2.1) % 6.283);
    u.towns[k].dir.value.set(Math.cos(a), 0, Math.sin(a));
    u.towns[k].strength.value = [1, 0.45, 0.25][k];
  }

  const stars = Fn(([dir]) => {
    const a = abs(dir);
    // The cube face this direction is on, and where on it (-1..1).
    const fx = a.x.greaterThan(a.y).and(a.x.greaterThan(a.z));
    const fy = a.y.greaterThan(a.z).and(fx.not());
    const face = select(fx, select(dir.x.greaterThan(0), float(0), float(1)), select(fy, select(dir.y.greaterThan(0), float(2), float(3)), select(dir.z.greaterThan(0), float(4), float(5))));
    const uv = select(fx, dir.yz.div(a.x), select(fy, dir.xz.div(a.y), dir.xy.div(a.z)));
    const g = uv.mul(0.5).add(0.5).mul(SKY.starCells);
    const cell = floor(g);
    // (kept under 2^24, where a float still counts every integer: past it, neighbouring cells share an id)
    const id = cell.x.add(cell.y.mul(SKY.starCells)).add(face.mul(SKY.starCells * SKY.starCells));
    const has = hash(id).lessThan(SKY.starChance);
    const at = vec2(hash(id.add(0.31)), hash(id.add(0.77))).mul(0.6).add(0.2);
    // The spot, measured in pixels on the screen (a cell is not square on
    // screen near a face's edge), about a pixel and a half across.
    const px = vec2(max(fwidth(g.x), 1e-5), max(fwidth(g.y), 1e-5));
    const dpx = fract(g).sub(at).div(px);
    const spot = exp(dot(dpx, dpx).div(-0.55));
    // Brightness: a power law, as magnitudes go (the number brighter than L
    // falls as L^-1.25: most stars faint, a few bright).
    const m = min(float(1), pow(max(hash(id.add(0.53)), 1e-4), -0.8).mul(SKY.starFaint));
    const energy = m.mul(SKY.starBright);
    // Colour by temperature: blue-white to orange.
    const t = hash(id.add(0.91));
    const tint = mix(vec3(1.0, 0.78, 0.55), vec3(0.75, 0.85, 1.0), smoothstep(0.2, 0.8, t));
    // A little twinkle, more low down.
    const tw = float(1).sub(hash(id.add(floor(u.time.mul(12)))).mul(0.35).mul(float(1).sub(smoothstep(0.0, 0.4, dir.y))));
    return select(has, tint.mul(energy).mul(spot).mul(tw), vec3(0));
  });

  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
  material.colorNode = Fn(() => {
    const dir = normalize(positionLocal);
    const up = max(dir.y, 0);
    const moonUp = smoothstep(-0.05, 0.1, u.moonDir.y).mul(u.moon);
    const cloud = weatherUniforms.cloud;
    // Airglow: from the horizon's to the zenith's.
    const base = mix(color(SKY.horizon), color(SKY.zenith), smoothstep(0.0, 0.6, up)).toVar();
    // The towns' glow, low over the horizon in their directions.
    let towns = vec3(0);
    for (const t of u.towns) {
      const along = dot(normalize(vec3(dir.x, 0, dir.z)), t.dir).max(0);
      towns = towns.add(color(SKY.townGlow).mul(t.strength).mul(pow(along, 6.0)).mul(exp(up.mul(-9.0))));
    }
    // The air lit by the moon: brightest round it, blue.
    const toMoon = dot(dir, u.moonDir);
    const moonAir = color(SKY.moonSky).mul(moonUp).mul(float(0.55).add(pow(toMoon.max(0), 6.0).mul(1.5)).add(exp(toMoon.sub(1).mul(300)).mul(6)));
    // Stars and the Milky Way, behind any cloud.
    const gal = dot(dir, u.galPole);
    const band = exp(gal.mul(gal).div(-0.03));
    const clumps = mx_fractal_noise_float(dir.mul(5.0), 4, 2.0, 0.55).mul(0.6).add(0.7).max(0);
    const lanes = smoothstep(0.1, -0.15, mx_fractal_noise_float(dir.mul(9.0).add(3.1), 3, 2.0, 0.5)).mul(exp(gal.mul(gal).div(-0.004))).mul(0.6);
    const milky = vec3(0.85, 0.9, 1.0).mul(band.mul(clumps).mul(float(1).sub(lanes))).mul(SKY.milky).mul(float(1).sub(moonUp.mul(0.85)));
    const extinction = smoothstep(0.0, 0.25, up);
    const starfield = stars(dir).add(milky).mul(extinction);
    // Cloud: patches thinning to an overcast as `cloud` rises, lit from below by the towns.
    const flat = dir.xz.div(dir.y.add(0.08));
    const cn = mx_fractal_noise_float(vec3(flat.mul(0.9).add(vec2(u.time.mul(0.004), u.time.mul(0.0015))), 1.7), 4, 2.0, 0.5).mul(0.5).add(0.5);
    const cover = smoothstep(float(1).sub(cloud).sub(0.1), float(1).sub(cloud).add(0.25), cn).mul(smoothstep(0.0, 0.08, up)).toVar();
    cover.assign(max(cover, smoothstep(0.75, 1.0, cloud)));
    const cloudLit = color(SKY.overcast).mul(cn.mul(0.7).add(0.5)).add(towns.mul(2.2)).add(color(SKY.moonSky).mul(moonUp).mul(cn).mul(1.2));
    // The moon: its disc, with the phase as a terminator, behind cloud too.
    const ang = sqrt(max(float(2).sub(toMoon.mul(2)), 0));
    const disc = smoothstep(SKY.moonRadius, SKY.moonRadius * 0.85, ang);
    const local = dir.sub(u.moonDir).div(SKY.moonRadius);
    const phaseEdge = float(1).sub(u.moon.mul(2));
    const lit = smoothstep(phaseEdge.sub(0.08), phaseEdge.add(0.08), local.x.mul(0.7).add(local.y.mul(0.7)));
    const maria = mx_fractal_noise_float(local.mul(2.2).add(vec3(5, 1, 2)), 3, 2.0, 0.5).mul(0.25).add(0.85);
    const moonFace = vec3(1.0, 0.97, 0.9).mul(SKY.moonDisc).mul(disc).mul(lit).mul(maria).mul(smoothstep(0.0, 0.05, u.moon));
    const clear = base.add(towns).add(moonAir).add(starfield).add(moonFace);
    let c = mix(clear, cloudLit.add(moonFace.mul(0.002)), cover).toVar();
    // Toward the horizon, the haze.
    c.assign(mix(c, vec3(fogUniforms.colour).add(towns.mul(0.5)), smoothstep(0.08, 0.0, up)));
    return c;
  })();

  const mesh = new Mesh(new SphereGeometry(RADIUS, 64, 32), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  return {
    object: mesh,
    uniforms: u,
    moonDir,
    update(t, camera) {
      u.time.value = t;
      camera.getWorldPosition(mesh.position);
    },
  };
}
