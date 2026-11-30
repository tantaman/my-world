// What a farm is dressed in: photographs of real surfaces (render/photos.ts,
// CC0 scans from Poly Haven, fetched by `npm run photos`) over the colours the
// code gives it. The photos are detail only: the barn is still the red that
// plan.js and parts.js paint it; the photo gives its boards their seams, their
// weathering, the way the light catches them.
//
//   const m = farmSkins(plain, flat);
//   m.out      the building material: the house and barn's boards, the tin
//              of their roofs, shingles, and the packed gravel of the yard
//   m.bark     trunks and limbs of the trees (the leaves of the same mesh are
//              left alone, by Shapes.skin); m.rail  a fence's wood, along its grain
//   m.straw    the beds the strawberries stand on, m.mud  the ruts of the way
//              round, m.hay  bales
//   m.hide     a cow's and a goat's: the faintest grain of leather
//
// All of it goes when the page is loaded with ?no=photos (the material then is
// what it was before photographs: coat() gives back what it was given).

import { photo, photosOn } from '../render/photos.ts';
import { coat } from '../render/coat.ts';
import { animalMaterial } from '../render/rig.js';
import { createBuildingMaterial } from '../build/surfaces.js';

// The building material's photographs, by surface (build/surfaces.js says what each is for).
function buildingPhotos() {
  if (!photosOn()) return null;
  const siding = photo('weathered_plank_siding', 1.57); // boards, in courses a hand's breadth and a half
  return {
    paint: siding,
    wood: siding,
    shingle: photo('grey_roof_01', 3.8), // wood shingles, weathered grey
    tin: photo('corrugated_iron_02', 2.7), // corrugated iron, its ribs a hand's breadth
    earth: photo('rocky_trail', 2), // gravel packed with stones, and the dirt between
  };
}

export function farmSkins(plain, flat) {
  // (with ?no=photos, coat() gives back what it's given, and none is fetched)
  const on = photosOn();
  const thatch = on && photo('thatch_roof_angled', 0.54); // straw, combed
  return {
    out: createBuildingMaterial({ photos: buildingPhotos() }),
    bark: coat(plain, { photo: on && photo('bark_brown_01', 1), along: 'v', sat: 0.15, contrast: 1.15, bump: 0.9, grain: true, mask: true }),
    rail: coat(plain, { photo: on && photo('wood_planks_grey', 1.5), along: 'v', sat: 0.2, contrast: 1.1, bump: 0.6, grain: true, mask: true }),
    straw: coat(flat, { photo: thatch, mode: 'ground', sat: 0.2, contrast: 1.1, bump: 0.5 }),
    mud: coat(flat, { photo: on && photo('brown_mud_dry', 1.3), mode: 'ground', sat: 0.25, contrast: 1.15, bump: 0.8 }),
    hay: coat(plain, { photo: thatch, along: 'v', sat: 0.2, contrast: 1.1, bump: 0.5 }),
    hide: coat(animalMaterial, { photo: on && photo('brown_leather', 0.4), sat: 0.1, contrast: 1.05, bump: 0 }),
  };
}
