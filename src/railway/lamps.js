// What gives its own light in the trains: lamps, the firebox's glow, the
// headlamp's beam. They need none, so they are drawn with materials that take
// none (`LAMP`, `BEAM`), and are told how dark it is by dusk(night) each
// frame: seen the same by day and night, only dimmer by day.

import * as THREE from 'three';

// What gives its own light, not needing any: seen the same by day and night,
// it is only dimmer by day (dusk()).
export const LAMP = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
// The headlamp's beam, a few cones in one another, added to what's behind.
export const BEAM = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
export const BEAM_LEN = 17; // m
export const BEAM_WIDE = 3.4; // m across at the far end, as half

// How dark it is, 0 by day .. 1 in the dead of night: the lamps shine up as
// it falls, and the beam comes out of the dusk.
export function dusk(night) {
  const k = Math.min(1, Math.max(0, night));
  LAMP.color.setScalar(0.42 + 0.58 * k);
  BEAM.opacity = 0.07 + 0.3 * k;
  BEAM.visible = BEAM.opacity > 0.075;
}
dusk(0);
