// The night's weather: one of a few kinds (?weather=), each a set of
// numbers everything else reads: how wet the road is, how hard it rains,
// how thick the air is, how much cloud. Uniforms, so the shaders read them
// as they are.
import { uniform } from 'three/tsl';

export const WEATHERS = {
  // Cold and clear: stars, a thin haze low down, the road dry.
  clear: { wet: 0, rain: 0, fog: 0.0011, cloud: 0.05, haze: 0.4 },
  // Damp air, the road wet from earlier, fog lying in the low places.
  mist: { wet: 0.55, rain: 0, fog: 0.0065, cloud: 0.7, haze: 1 },
  // Steady rain: the wipers going, the paint drowned, every light doubled in the road.
  rain: { wet: 1, rain: 1, fog: 0.0035, cloud: 1, haze: 0.8 },
  // Thick fog: the headlights' beams solid in it, a hundred metres to see by.
  fog: { wet: 0.4, rain: 0, fog: 0.022, cloud: 1, haze: 1 },
};

export const weatherUniforms = {
  wet: uniform(0),
  rain: uniform(0),
  cloud: uniform(0),
};

export function setWeather(kind) {
  const w = WEATHERS[kind] ?? WEATHERS.clear;
  weatherUniforms.wet.value = w.wet;
  weatherUniforms.rain.value = w.rain;
  weatherUniforms.cloud.value = w.cloud;
  return w;
}
