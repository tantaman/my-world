// What the tours look like, and the whales: everything that draws something,
// in one module that is fetched when the first landing is about to be stood
// up (core/lazy.ts), never from index.ts or anything it imports. The way out
// to sea, who goes where and what they say is the feature's; this is the
// boat, the pier, the crew, the whales, their spray and every sound that
// isn't a tune.
//
//   const look = lazy(() => import('./look.js'));
//   const m = look.want();   // null until it has come

export { boatMaterials, buildBoat } from './boat.js';
export { buildLanding } from './landing.js';
export { makeGuide, makeCaptain, standGuiding, atTheWheel } from './crew.js';
export { Pod } from './pod.js';
export { Spray } from './spray.js';
export { hearWhale } from './sound.js';
export { tourBoatSound } from './engine.js';
export { Wake } from '../render/wake.js';
