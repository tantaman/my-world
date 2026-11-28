// The ground's one material (world/corridor.js draws every stretch with
// it): asphalt or concrete in the lanes, the paint, rumble strips in the
// shoulders, gravel at their edges, mowed grass going brown, leaves under
// the trees, and the woods' canopy beyond. What each fragment is comes from
// where it is across the road (d, and u, from its carriageway's inner lane
// edge, the same on both sides) and along it (s, wrapped at S_PERIOD).
//
// At night most of what this shows is lit by the car's own lamps, so what
// matters most is how the paint answers them: road paint is retroreflective
// (glass beads), sending the headlights back toward the driver far more
// strongly than the asphalt round it scatters them, so the lines glow
// ahead of the car and fade with distance. In the rain the beads drown and
// the lines all but vanish, as they do. That is emissive here, from the
// beam's own pattern (car/beam.js), not a light.
//
// The photos (CC0) give pattern and relief; colours are ours (ALBEDO).
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, attribute, vec2, vec3, vec4, float, abs, smoothstep, mix, max, min, clamp, fract, texture, fwidth, positionWorld,
  cameraViewMatrix, normalWorld, normalize, cross, dot, pow, select, step, uniform, floor, sin,
} from 'three/tsl';
import { pbr } from './textures.js';
import { tnoise, S_PERIOD } from './noiseTexture.js';
import { retroFlat } from '../car/beam.js';
import { weatherUniforms } from '../sky/weather.js';

// Linear albedos, dry.
export const ALBEDO = {
  asphalt: [0.072, 0.07, 0.068],
  asphaltNew: [0.045, 0.044, 0.043],
  shoulder: [0.085, 0.082, 0.077],
  concrete: [0.2, 0.19, 0.175],
  tar: [0.02, 0.02, 0.02],
  white: [0.62, 0.62, 0.6],
  yellow: [0.55, 0.36, 0.07],
  gravel: [0.12, 0.11, 0.095],
  grass: [0.07, 0.066, 0.038],      // late November: mostly brown
  grassGreen: [0.045, 0.06, 0.03],
  leaves: [0.075, 0.048, 0.028],
  canopy: [0.032, 0.033, 0.027],
  pine: [0.018, 0.027, 0.018],
};

// Paint (m) and its retroreflection (RL, cd/m^2/lux; worn paint is 0.1 to 0.3).
const PAINT = {
  width: 0.15,
  edgeIn: 0.12,                 // the edge lines' middle, in from the lane edge
  dash: { period: S_PERIOD / 168, on: 3.05 },   // 10 ft dashes, 40 ft apart (dividing S_PERIOD)
  rlWhite: 0.32,
  rlYellow: 0.22,
  wetLoss: 0.88,                // of RL lost when the road is wet
};
const RUMBLE = { period: S_PERIOD / 6827, groove: 0.17, in: 0.18, width: 0.4 };
const CONCRETE_JOINT = S_PERIOD / 448;   // m: transverse joints, about 15 ft
// The photos and how big a tile of each is laid (m, dividing S_PERIOD).
const PHOTOS = {
  asphalt: { tex: pbr('asphalt_04'), size: 4 },
  shoulder: { tex: pbr('asphalt_03'), size: 2 },
  concrete: { tex: pbr('brushed_concrete_03'), size: 2 },
  gravel: { tex: pbr('gravel_road'), size: 2 },
  grass: { tex: pbr('leafy_grass'), size: 2 },
  leaves: { tex: pbr('dry_decay_leaves'), size: 2 },
};

// A line of width w at distance d from its middle, without shimmer far off.
const line = (d, w) => {
  const aa = fwidth(d).max(1e-4);
  const half = w * 0.5;
  const cover = smoothstep(aa.add(half), max(float(half).sub(aa), 0), d);
  return cover.mul(min(float(w).div(aa.mul(2)), 1));
};

// A photo looked up at p twice (at its size, and twice that turned a
// quarter, which keeps it periodic), mixed by m: colour over its mean, the
// roughness it carries, and its relief as slopes (dh/ds, dh/dd).
function lookup(photo, p, m) {
  const { tex, size } = photo;
  const uvA = p.div(size);
  const uvB = vec2(p.y, p.x.negate()).div(size * 2).add(vec2(0.37, 0.61));
  const colour = mix(texture(tex.map, uvA).rgb, texture(tex.map, uvB).rgb, m).div(max(tex.mean, vec3(0.01)));
  const armA = texture(tex.arm, uvA);
  const armB = texture(tex.arm, uvB);
  const rough = mix(armA.g, armB.g, m);
  const nA = texture(tex.normal, uvA).xyz.mul(2).sub(1);
  const nB = texture(tex.normal, uvB).xyz.mul(2).sub(1);
  const sA = nA.xy.div(nA.z.max(0.3)).negate();
  const sBr = nB.xy.div(nB.z.max(0.3)).negate();
  // (B was turned a quarter: turn its slope back)
  const sB = vec2(sBr.y.negate(), sBr.x).mul(0.5);
  return { colour, rough, slope: mix(sA, sB, m) };
}

export function createCorridorMaterial(route) {
  const SECTION = route.section;
  const EDGE = route.edge;
  const LANES_W = route.lanesW;
  // (a back road has no median: its paving runs across the centre line)
  const INNER = SECTION.innerShoulder > 0 ? SECTION.innerShoulder : 1;
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  const R = attribute('road', 'vec4');
  const M = attribute('more', 'vec4');
  const s = R.x;
  const d = R.y;
  const hm = R.z;
  const can = R.w;
  const conc = M.x;
  const ad = abs(d);
  const u = ad.sub(hm).toVar();
  const p = vec2(s, d);
  const wet = weatherUniforms.wet;

  // Slow noise: four channels at 64 m and at 16 m, and fine at 4 m.
  const n64 = tnoise(p, 64).toVar();
  const n16 = tnoise(p, 16).toVar();
  const n4 = tnoise(p, 4).toVar();
  const mix2 = smoothstep(0.35, 0.65, n64.x).toVar();

  // Zones across the road. The shoulder's outer edge is ragged.
  const ragged = n4.y.sub(0.5).mul(0.25).add(n16.z.sub(0.5).mul(0.3));
  const paved = smoothstep(-INNER - 0.03, -INNER + 0.03, u)
    .mul(smoothstep(EDGE + 0.05, EDGE - 0.05, u.add(ragged.min(0)))).toVar();
  const lanes = smoothstep(SECTION.innerShoulder > 0 ? -0.02 : -INNER - 0.02, SECTION.innerShoulder > 0 ? 0.02 : -INNER + 0.02, u)
    .mul(smoothstep(LANES_W + 0.02, LANES_W - 0.02, u)).toVar();
  const shoulder = paved.sub(lanes).max(0).toVar();
  const beyond = u.sub(EDGE);
  const inMedian = u.lessThan(-INNER);
  const gravelBand = select(inMedian, smoothstep(-INNER - 0.6, -INNER - 0.2, u),
    smoothstep(1.1, 0.4, beyond.sub(ragged)));
  const gravel = gravelBand.mul(float(1).sub(paved)).toVar();
  const canopyK = smoothstep(1.5, 5.0, can).toVar();
  const leafy = smoothstep(0.35, 0.7, M.y).mul(smoothstep(12, 26, beyond.add(n16.w.sub(0.5).mul(12)))).add(M.z.mul(select(inMedian, 1, 0)).mul(smoothstep(-6, -9, u)));
  const groundOnly = float(1).sub(paved).sub(gravel).max(0).toVar();
  const leaves = groundOnly.mul(clamp(leafy, 0, 1)).mul(float(1).sub(canopyK)).toVar();
  const grass = groundOnly.mul(float(1).sub(canopyK)).sub(leaves).max(0).toVar();

  // The photos.
  const asph = lookup(PHOTOS.asphalt, p, mix2);
  const shld = lookup(PHOTOS.shoulder, p, mix2);
  const cnc = lookup(PHOTOS.concrete, p, mix2);
  const grv = lookup(PHOTOS.gravel, p, mix2);
  const grs = lookup(PHOTOS.grass, p, mix2);
  const lvs = lookup(PHOTOS.leaves, p, mix2);

  // The lanes: asphalt (older and greyer in places, new and black in
  // others), or concrete with its joints; wheel tracks polished darker; an
  // oil drip line down each lane's middle; sealed cracks (tar) wandering.
  const laneU = fract(u.div(SECTION.lane)).mul(SECTION.lane);
  const tracks = line(abs(laneU.sub(0.95)), 0.65).add(line(abs(laneU.sub(2.75)), 0.65)).mul(lanes).mul(0.5);
  const drip = line(abs(laneU.sub(1.83)), 0.5).mul(lanes).mul(n16.y.mul(0.6).add(0.2));
  const age = smoothstep(0.3, 0.7, n64.y);
  const asphaltC = mix(vec3(...ALBEDO.asphaltNew), vec3(...ALBEDO.asphalt), age).mul(pow(asph.colour.max(0.01), vec3(1.25)));
  const tarNoise = abs(tnoise(vec2(s.mul(0.25), d.mul(1.4)), 16).x.sub(0.5));
  const tar = line(tarNoise, 0.012).mul(smoothstep(0.45, 0.6, n64.z)).mul(paved).mul(float(1).sub(conc)).toVar();
  const joint = line(abs(fract(s.add(d.mul(0.12)).div(CONCRETE_JOINT)).sub(0.5)).mul(CONCRETE_JOINT), 0.012).mul(conc).mul(lanes);
  const concreteC = vec3(...ALBEDO.concrete).mul(cnc.colour).mul(n16.x.mul(0.3).add(0.85)).mul(float(1).sub(joint.mul(0.7)));
  const laneC = mix(asphaltC, concreteC, conc).mul(float(1).sub(tracks.mul(0.18))).mul(float(1).sub(drip.mul(0.3)));
  const shoulderC = mix(vec3(...ALBEDO.shoulder).mul(shld.colour), concreteC, conc.mul(0.8));

  // Rumble strips: milled grooves in each shoulder, beside the edge line.
  const rumbleBandOuter = line(abs(u.sub(LANES_W + RUMBLE.in + RUMBLE.width / 2)), RUMBLE.width);
  const rumbleBandInner = line(abs(u.add(RUMBLE.in + RUMBLE.width / 2)), RUMBLE.width);
  const groove = smoothstep(0.5 - RUMBLE.groove / RUMBLE.period / 2 - 0.08, 0.5 - RUMBLE.groove / RUMBLE.period / 2, fract(s.div(RUMBLE.period)))
    .mul(smoothstep(0.5 + RUMBLE.groove / RUMBLE.period / 2 + 0.08, 0.5 + RUMBLE.groove / RUMBLE.period / 2, fract(s.div(RUMBLE.period))));
  const rumble = rumbleBandOuter.add(rumbleBandInner).mul(groove).mul(shoulder).mul(SECTION.rumble ? 1 : 0).toVar();

  // The paint: a yellow edge line beside the median, a dashed white line
  // between the lanes, a white edge line on the right. Worn in patches.
  const wear = smoothstep(0.25, 0.6, n4.z.add(n16.w.sub(0.5).mul(0.6))).mul(0.55).add(0.45);
  const dashOn = PAINT.dash.on / PAINT.dash.period;
  const df = fract(s.div(PAINT.dash.period));
  const dash = smoothstep(0.0, 0.004, df).mul(smoothstep(dashOn + 0.004, dashOn, df));
  const yellowLine = line(abs(u.sub(PAINT.edgeIn)), PAINT.width).toVar();
  // (a dashed line between lanes, where there is more than one each way)
  const laneLine = line(abs(u.sub(SECTION.lane)), PAINT.width).mul(dash).mul(SECTION.lanes > 1 ? 1 : 0).toVar();
  const whiteLine = line(abs(u.sub(LANES_W - PAINT.edgeIn)), PAINT.width).toVar();
  const white = laneLine.add(whiteLine).mul(wear).toVar();
  const yellow = yellowLine.mul(wear).toVar();

  const pavedC = mix(mix(shoulderC, laneC, lanes), vec3(...ALBEDO.tar), tar).mul(float(1).sub(rumble.mul(0.45)));
  const roadC = mix(mix(pavedC, vec3(...ALBEDO.white), clamp(white, 0, 1)), vec3(...ALBEDO.yellow), clamp(yellow, 0, 1));

  // Off the road: gravel, grass (patches still green), leaves, the canopy.
  const grassC = mix(vec3(...ALBEDO.grass), vec3(...ALBEDO.grassGreen), smoothstep(0.45, 0.7, n16.y)).mul(grs.colour).mul(n4.x.mul(0.4).add(0.8));
  const leavesC = vec3(...ALBEDO.leaves).mul(lvs.colour);
  const gravelC = vec3(...ALBEDO.gravel).mul(grv.colour);
  const canopyC = mix(vec3(...ALBEDO.canopy), vec3(...ALBEDO.pine), smoothstep(0.4, 0.65, n64.w)).mul(n4.w.mul(0.8).add(0.6));

  const albedo = roadC.mul(paved).add(gravelC.mul(gravel)).add(grassC.mul(grass)).add(leavesC.mul(leaves)).add(canopyC.mul(canopyK));

  // Water: on a wet night the road darkens and turns glossy, and water
  // stands in the wheel ruts, at the shoulders' edges and in the low spots.
  const rut = tracks.mul(2).mul(smoothstep(0.45, 0.62, n16.x)).add(smoothstep(0.58, 0.7, n16.z).mul(paved).mul(0.8))
    .add(line(abs(u.sub(EDGE - 0.4)), 0.8).mul(0.6));
  const pool = clamp(rut, 0, 1).mul(wet).mul(paved).toVar();
  const darken = mix(float(1), mix(float(0.5), float(0.32), pool), wet.mul(paved.add(gravel).add(grass.mul(0.4)).clamp(0, 1)));
  m.colorNode = albedo.mul(darken);

  // Roughness.
  const dryRough = mix(asph.rough.mul(0.25).add(0.62), cnc.rough.mul(0.2).add(0.6), conc).sub(tracks.mul(0.12)).sub(tar.mul(0.35))
    .sub(white.add(yellow).mul(0.15));
  const roadRough = mix(dryRough, mix(float(0.16).add(asph.rough.mul(0.12)), float(0.035), pool), wet);
  const groundRough = mix(float(0.9), float(0.55), wet);
  m.roughnessNode = mix(groundRough, roadRough, paved).clamp(0.03, 1);

  // Relief: the photos' own, flattened under water, and the rumble grooves.
  const slope = asph.slope.mul(lanes.mul(float(1).sub(conc))).add(cnc.slope.mul(lanes.mul(conc).mul(0.6))).add(shld.slope.mul(shoulder))
    .add(grv.slope.mul(gravel)).add(grs.slope.mul(grass.mul(0.8))).add(lvs.slope.mul(leaves)).mul(float(1).sub(pool.mul(0.95)));
  const T = normalize(attribute('along', 'vec3'));
  const N = normalWorld;
  const B = cross(T, N);
  const nWorld = normalize(N.sub(T.mul(slope.x)).sub(B.mul(slope.y)));
  m.normalNode = cameraViewMatrix.mul(vec4(nWorld, 0)).xyz.normalize();

  // The paint's retroreflection: the beam's light sent back to the driver.
  const rl = white.mul(PAINT.rlWhite).add(yellow.mul(PAINT.rlYellow)).mul(float(1).sub(wet.mul(PAINT.wetLoss)));
  const paintColour = mix(vec3(1.0, 0.97, 0.9), vec3(1.0, 0.68, 0.18), yellow.div(white.add(yellow).max(1e-3)));
  m.emissiveNode = paintColour.mul(rl).mul(retroFlat(positionWorld));
  return m;
}
