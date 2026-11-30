// Which town is a region's hub: the longer ways (the highways, the trunk
// railways) run between hubs, not between every pair of towns.
//
// The towns are on a grid of CELL-metre squares. The hubs are on a coarser
// one, HUB squares of towns to the side: each hub square's hub is its biggest
// town that is lived in (the most people, then the lower id), or none if it
// has no such town.
//
//   const hub = yield* hubIn(towns, I, J, patient)   a generator, for a search
//
// `patient()` says whether the search may wait (`yield 'wait'`) for a town
// that hasn't been found yet, as roads/roads.js does, or must find it itself.
//
// No three.js in here.

import { KINDS } from './kinds.js';

export const HUB = 6; // towns' squares to a hub square's side

const lived = (t) => !KINDS[t.kind].abandoned && KINDS[t.kind].style !== 'creepy';
const WAIT = 'wait';

export function* hubIn(towns, I, J, patient = () => true) {
  let best = null;
  for (let j = J * HUB; j < (J + 1) * HUB; j++) {
    for (let i = I * HUB; i < (I + 1) * HUB; i++) {
      let t = towns.peek(i, j);
      while (t === undefined && patient()) {
        yield WAIT;
        t = towns.peek(i, j);
      }
      if (t === undefined) t = towns.cell(i, j);
      if (!t || !lived(t)) continue;
      if (!best || t.people > best.people || (t.people === best.people && t.id < best.id)) best = t;
    }
  }
  return best;
}

// The hub square a point is in.
export const hubSquare = (x, z, cell) => [Math.floor(x / (cell * HUB)), Math.floor(z / (cell * HUB))];
