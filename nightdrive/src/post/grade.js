// Tone mapping and the grade, from the abduction study's: AgX for a gentle
// toe (night is mostly toe), colour a little washed, cool shadows and warm
// highlights, the blacks held at zero, a slight S-curve. The exposure is
// set for a road lit by low beams: the asphalt in the hot spot a dark grey,
// the paint near white, the sky a breath above black.
import { Fn, vec3, float, dot, mix, max, pow, agxToneMapping, smoothstep, clamp } from 'three/tsl';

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
export const grade = Fn(([hdr]) => {
  let c = agxToneMapping(hdr, float(1));
  const y = dot(c, LUMA);
  c = mix(vec3(y), c, GRADE.saturation);
  const tint = mix(vec3(...GRADE.cool), vec3(...GRADE.warm), smoothstep(0.02, 0.4, y));
  c = c.mul(tint);
  c = mix(c, smoothstep(0.0, 1.0, c), GRADE.contrast);
  c = max(c.add(GRADE.lift), 0);
  c = pow(c, vec3(GRADE.gamma));
  return clamp(c, 0, 1);
});
