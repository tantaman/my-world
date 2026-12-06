import { Color } from 'three/webgpu';
import {
  abs,
  clamp,
  dot,
  float,
  fract,
  fwidth,
  length,
  max,
  normalize,
  mix,
  mx_cell_noise_float,
  materialColor,
  materialOpacity,
  mx_noise_float,
  floor,
  positionView,
  positionWorld,
  exp2,
  log2,
  select,
  smoothstep,
  sqrt,
  step,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, NodeMaterial, UniformNode } from 'three/webgpu';
import { LINOCUT_DEFAULTS } from '../ir/looks.ts';

/**
 * The linocut look: a block print in one ink on paper. It is laid over the cel
 * look by `amount` (0 = not at all), so a film can cut to it, or melt into it,
 * with nothing in the scene changed: every colour a cast, set or prop already
 * has is read as a *tone*, and the tone is cut as paper, a hatch of lines, a
 * cross-hatch, or solid ink.
 *
 * The lines are laid in the object's own coordinates, not the screen's, so they
 * stay put on a thing as it moves and the camera goes round it. Where lines
 * would be closer than a pixel or two they give way to their average, so a far
 * wall goes to an even tone and not to shimmer.
 */
export interface LookUniforms {
  /** 0 = the cel look, 1 = all linocut. */
  readonly amount: UniformNode<'float', number>;
  /** Linear colours. */
  readonly paper: UniformNode<'color', Color>;
  readonly ink: UniformNode<'color', Color>;
  /** Hatch lines to a metre of surface, where the surface is near. */
  readonly hatch: UniformNode<'float', number>;
  /** tan of half the camera's vertical field of view, to know how big a metre is on the screen. */
  readonly tanHalfFov: UniformNode<'float', number>;
}

export function createLookUniforms(): LookUniforms {
  const paper = new Color().setRGB(...LINOCUT_DEFAULTS.paper, 'srgb');
  const ink = new Color().setRGB(...LINOCUT_DEFAULTS.ink, 'srgb');
  return {
    amount: uniform(0),
    paper: uniform(paper),
    ink: uniform(ink),
    hatch: uniform(LINOCUT_DEFAULTS.hatchPerMetre),
    tanHalfFov: uniform(Math.tan((55 * Math.PI) / 360)),
  };
}

/** How far apart hatch lines are drawn at least, as a share of the height of the picture. */
const LINE_PERIOD = 0.0115;

/** How much ink a colour asks for: 0 = bare paper, 1 = solid. Judged by how light it looks, not how bright it is. */
export function inkWanted(color: Node<'vec3'>): Node<'float'> {
  const lum = dot(clamp(color, 0, 1), vec3(0.2126, 0.7152, 0.0722));
  return smoothstep(0.16, 0.97, float(1).sub(sqrt(lum)));
}

/**
 * Lines `x` along (one a unit), `thick` of each unit inked, soft by a pixel.
 * Where the lines are too close to tell apart, the share inked.
 */
function lines(x: Node<'float'>, thick: Node<'float'>): Node<'float'> {
  const centre = abs(fract(x).sub(0.5)).mul(2); // 0 on a line's middle, 1 half way between two
  const soft = fwidth(x).mul(2).add(0.0001);
  const inked = float(1).sub(smoothstep(thick.sub(soft), thick.add(soft), centre)).mul(step(0.01, thick));
  return mix(inked, thick, smoothstep(0.3, 0.9, soft));
}

/** What a run of ink looks like at 0..1 across the rungs of the ladder: bare, hatched, cross-hatched, solid. */
function ladder(want: Node<'float'>, u1: Node<'float'>, u2: Node<'float'>): Node<'float'> {
  const t1 = smoothstep(0.08, 0.5, want).mul(0.78);
  const t2 = smoothstep(0.42, 0.8, want).mul(0.7);
  const solid = smoothstep(0.74, 0.9, want);
  return max(max(lines(u1, t1), lines(u2, t2)), solid);
}

/**
 * The linocut of a surface: `color` is what the cel look made of it, `p` and `n`
 * its place and facing in the object's own frame.
 */
export function printSurface(color: Node<'vec3'>, p: Node<'vec3'>, n: Node<'vec3'>, look: LookUniforms): Node<'vec3'> {
  const want = inkWanted(color);

  // Floors and roofs are hatched on the diagonal; walls and the sides of things in courses, with a cross-cut on the slant.
  const an = abs(n);
  const flat = step(0.62, an.y);
  const run = select(an.x.greaterThan(an.z), p.z, p.x); // along the wall, whichever way it faces
  const a = select(flat.greaterThan(0.5), p.x.add(p.z).mul(0.7071), p.y);
  const b = select(flat.greaterThan(0.5), p.x.sub(p.z).mul(0.7071), run.add(p.y).mul(0.7071));
  // A cutter's hand wanders: a slow wobble in where each line falls
  const wander = mx_noise_float(p.mul(1.9)).mul(0.22);
  const u1 = a.mul(look.hatch);
  const u2 = b.mul(look.hatch).add(0.37);

  // A carver cuts lines at the size of the picture, not of the world: where a metre of surface is
  // only a few pixels, lines would be finer than the eye or the cutter, so they step out to twice
  // and four times the spacing, and cross-fade between steps so none pops. This is worked out
  // from how big the picture is, not how many pixels it has, so a still looks the same at any size.
  const reach = length(positionView);
  const periodWanted = reach.mul(look.tanHalfFov).mul(2 * LINE_PERIOD); // m between lines, to be this far across the frame
  const octave = max(log2(periodWanted.mul(look.hatch)), 0);
  const step1 = floor(octave);
  const mixIn = fract(octave);
  const near = exp2(step1.negate());
  const far = near.mul(0.5);

  const finer = ladder(want, u1.mul(near).add(wander), u2.mul(near).add(wander.mul(1.3)));
  const coarser = ladder(want, u1.mul(far).add(wander), u2.mul(far).add(wander.mul(1.3)));
  let ink = mix(finer, coarser, mixIn);
  // Where a block is solid, the paper shows through in flecks; where it is bare, a speck of ink catches
  const fleck = smoothstep(0.52, 0.6, mx_noise_float(p.mul(46)));
  const catches = smoothstep(0.7, 0.76, mx_noise_float(p.mul(33).add(7.3))).mul(0.8);
  ink = max(ink.mul(float(1).sub(fleck.mul(0.55).mul(smoothstep(0.7, 0.95, want)))), catches.mul(float(1).sub(smoothstep(0.0, 0.2, want)).mul(0.35)));
  return mix(look.paper, look.ink, clamp(ink, 0, 1));
}

/**
 * The linocut of the sky: `color` is the sky's gradient, `dir` the way one is
 * looking. Dark skies are solid, with stars left bare in them; lighter ones are
 * ruled across in lines; the sun or moon is a bare disc with a cut ring round it.
 */
export function printSky(
  color: Node<'vec3'>,
  dir: Node<'vec3'>,
  sunDir: Node<'vec3'>,
  sunGlow: Node<'float'>,
  look: LookUniforms,
): Node<'vec3'> {
  const want = inkWanted(color);
  const wander = mx_noise_float(dir.mul(5.5)).mul(0.35);
  const u1 = dir.y.mul(46).add(wander);
  const u2 = dir.x.add(dir.z).mul(30).add(dir.y.mul(30)).add(wander);
  let ink = ladder(want, u1, u2);
  const night = smoothstep(0.5, 0.7, want);

  // stars: one cell in thirty of a fine grid holds one, a bare dot, and only where the sky is dark
  const grid = dir.mul(80);
  const within = fract(grid).sub(0.5);
  const lit = step(0.97, mx_cell_noise_float(floor(grid)));
  const size = mx_cell_noise_float(floor(grid).add(11)).mul(0.12).add(0.14);
  const star = lit.mul(float(1).sub(smoothstep(size.sub(0.05), size, length(within)))).mul(night);
  ink = ink.mul(float(1).sub(star));

  // the sun is a bare disc with a cut ring round it; the moon, when it is night, a small crescent
  const on = step(0.01, sunGlow);
  const toward = dot(dir, normalize(sunDir));
  const disc = step(0.97, toward);
  const bite = step(0.9965, dot(dir, normalize(sunDir.add(vec3(0.014, 0.011, 0)))));
  const crescent = step(0.9965, toward).mul(float(1).sub(bite));
  const body = mix(disc, crescent, night).mul(on);
  const ring = step(0.958, toward).mul(float(1).sub(step(0.964, toward))).mul(float(1).sub(night)).mul(on);
  ink = max(ink.mul(float(1).sub(body)), ring);
  return mix(look.paper, look.ink, clamp(ink, 0, 1));
}

/**
 * Something drawn flat from a picture (a face, a sign, the numbers on a clock)
 * is cut in two inks and no hatching, so what is written on it can still be read.
 * The material keeps its own alpha and its own colour for when the look is not on.
 */
export function printFlat(material: NodeMaterial, look: LookUniforms): void {
  if (material.userData.printed) return;
  material.userData.printed = true;
  // (what a material draws with may be a colour, a vec3 or a vec4; the node typings won't say it all converts to vec4, but NodeMaterial does it itself)
  const own = vec4((material.colorNode ?? materialColor) as unknown as Node<'vec4'>);
  const mark = smoothstep(0.4, 0.62, inkWanted(own.rgb));
  material.colorNode = mix(own, vec4(mix(look.paper, look.ink, mark), own.a), look.amount);
  material.needsUpdate = true;
}

/** The shadow a thing throws on the ground is not grey but hatched: slanted lines across the ground, in ink. */
export function printShadow(material: NodeMaterial, look: LookUniforms): void {
  if (material.userData.printed) return;
  material.userData.printed = true;
  const wander = mx_noise_float(positionWorld.mul(0.9)).mul(0.25);
  const across = positionWorld.x.sub(positionWorld.z).mul(0.7071).mul(look.hatch).mul(0.9).add(wander);
  material.colorNode = mix(vec4(materialColor as unknown as Node<'vec4'>), vec4(look.ink.rgb, 1), look.amount);
  material.opacityNode = mix(materialOpacity, lines(across, float(0.6)).mul(0.92), look.amount);
  material.needsUpdate = true;
}
