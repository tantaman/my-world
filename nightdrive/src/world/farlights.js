// Lights out in the dark country, far from the road: a farm's yard light on
// its pole (sodium orange, the old mercury's blue-white, or a newer LED's
// white), a window or two lit in the house beside it; and now and then a
// radio mast, its red beacons slowly flashing high up. They are only
// glints (world/glints.js): points in the black that tell you how big it is
// out there, and how empty.
import { glints } from './glints.js';
import { forest } from '../route/places.js';
import { rng } from '../route/noise.js';
import { CHUNK } from './corridor.js';

export const FAR = {
  farmChance: 0.42,       // a stretch (each side) with a farm, where the land is open
  yard: [[1.0, 0.6, 0.22], [0.78, 0.9, 1.0], [1.0, 0.94, 0.86]],
  yardCd: [1200, 3200],
  windowCd: [3, 9],
  mastEvery: 26,          // stretches between masts, about
  beaconCd: 2600,
};

export function createFarLights({ route }) {
  const seed = route.seed;
  const f = {};
  const build = (k, { anchor }) => {
    const r = rng(seed, k, 515);
    const g = glints(40);
    const at = (s, d, up) => {
      route.frame(s, f);
      const x = f.x + f.rx * d;
      const z = f.z + f.rz * d;
      return { x: x - anchor.x, y: route.height(s, d, f) + up, z: z - anchor.z, fx: f.fx, fz: f.fz, rx: f.rx, rz: f.rz };
    };
    for (const side of [1, -1]) {
      const s = k * CHUNK + r() * CHUNK;
      const back = route.kind === 'back';
      if (forest(seed, s, side) < 0.45 && r() < FAR.farmChance * (back ? 1.6 : 1)) {
        route.frame(s, f);
        const d = side * (f.hm + route.edge + (back ? 30 + r() * 90 : 110 + r() * 560));
        const p = at(s, d, 7 + r() * 3);
        const colour = FAR.yard[Math.floor(r() * FAR.yard.length)];
        g.add({ ...p, colour, cd: FAR.yardCd[0] + r() * (FAR.yardCd[1] - FAR.yardCd[0]), size: 0.4 });
        // The house: a window or two, facing about toward the road.
        const n = 1 + Math.floor(r() * 2.6);
        for (let i = 0; i < n; i++) {
          const q = at(s + (r() - 0.5) * 30, d + side * (8 + r() * 14), 2 + r() * 2.5);
          g.add({ ...q, colour: [1.0, 0.66, 0.32], cd: FAR.windowCd[0] + r() * (FAR.windowCd[1] - FAR.windowCd[0]), dir: [-side * q.rx, 0, -side * q.rz], sharp: 1, size: 0.9 });
        }
      }
    }
    if (r() < 1 / FAR.mastEvery) {
      const side = r() < 0.5 ? 1 : -1;
      const s = k * CHUNK + r() * CHUNK;
      route.frame(s, f);
      const d = side * (f.hm + route.edge + (route.kind === 'back' ? 90 + r() * 30 : 380 + r() * 330));
      const height = 90 + r() * 120;
      for (const [h, blink] of [[height, true], [height * 0.5, false]]) {
        const p = at(s, d, h);
        g.add({ ...p, colour: [1, 0.05, 0.02], cd: blink ? FAR.beaconCd : FAR.beaconCd * 0.05, size: 0.6, blink });
      }
    }
    return g.count ? { objects: [g.mesh] } : null;
  };
  return { name: 'far lights', build };
}
