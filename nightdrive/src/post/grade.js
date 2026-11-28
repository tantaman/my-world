// Tone mapping and the grade, after the abduction study's, with one change
// a night asks for: its AgX keeps four or five stops of shadow detail
// (moonlit fields came out a mid grey, pines as if under snow), so here the
// curve is a filmic one (the ACES fit's shape) with a deep toe, applied to
// luminance alone so that hues hold (tail lamps stay red as they brighten)
// and bright colour rolls off toward white. Then, as there: colour a little
// washed, cool shadows and warm highlights, the blacks at zero, a slight
// S-curve. The exposure is set for a road lit by low beams: the asphalt in
// the hot spot a dark grey, the paint near white, the moonlit land a breath
// above black.
import { Fn, vec3, float, dot, mix, max, min, pow, smoothstep, clamp } from 'three/tsl';

export const GRADE = {
  exposure: 2.2,       // before tone mapping (the scene is in cd/m^2: low beams light the asphalt ten metres out to about 0.2)
  saturation: 0.88,
  contrast: 0.22,
  gamma: 1.12,
  warm: [1.05, 1.0, 0.92],
  cool: [0.93, 0.98, 1.08],
  lift: 0.0,
};

const LUMA = vec3(0.2126, 0.7152, 0.0722);

// hdr: linear scene light already times the exposure. Returns display-linear colour.
// The ACES fit (Narkowicz), on one value.
const filmic = (x) => x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14));

export const grade = Fn(([hdr]) => {
  const Y = max(dot(hdr, LUMA), 1e-6);
  const Yt = clamp(filmic(Y), 0, 1);
  let c = hdr.mul(Yt.div(Y));
  // What would go past white goes toward white instead.
  const over = max(max(c.r, c.g), c.b);
  c = mix(c.div(max(over, 1)), vec3(Yt), smoothstep(0.55, 1.0, Yt).mul(0.85)).toVar();
  const y = dot(c, LUMA);
  c = mix(vec3(y), c, GRADE.saturation);
  const tint = mix(vec3(...GRADE.cool), vec3(...GRADE.warm), smoothstep(0.02, 0.4, y));
  c = c.mul(tint);
  c = mix(c, smoothstep(0.0, 1.0, c), GRADE.contrast);
  c = max(c.add(GRADE.lift), 0);
  c = pow(c, vec3(GRADE.gamma));
  return clamp(c, 0, 1);
});
