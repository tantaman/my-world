// Which town is a region's hub: the longer ways (the highways, the trunk
// railways) run between hubs, not between every pair of towns.
//
// The towns are on a grid of CELL-metre squares. The hubs are on a coarser
// one, HUB squares of towns to the side: each hub square's hub is the biggest
// town that is lived in (the most people, then the lower id) among a few of
// its squares, which the seed picks for each hub square (so that finding one
// means growing only a few towns, not all 36), or none if those have no such
// town.
//
//   const hub = yield* hubIn(towns, I, J, patient)   a generator, for a search
//
// `patient()` says whether the search may wait (`yield 'wait'`) for a town
// that hasn't been found yet, as roads/roads.js does, or must find it itself.
//
// No three.js in here.

import { KINDS } from './kinds.js';
import { mulberry32, hash2i } from '../noise.js';

export const HUB = 6; // towns' squares to a hub square's side
const LOOK = 7; // squares of a hub square looked at, at the most, for its hub
const SALT = 0x4b0b5;

const lived = (t) => !KINDS[t.kind].abandoned && KINDS[t.kind].style !== 'creepy';
const WAIT = 'wait';

// The squares of a hub square in the order they are looked at: [i, j].
export function lookOrder(seed, I, J) {
  const rng = mulberry32(hash2i(I + 7001, J - 3571, (seed ^ SALT) >>> 0));
  const cells = [];
  for (let j = J * HUB; j < (J + 1) * HUB; j++) for (let i = I * HUB; i < (I + 1) * HUB; i++) cells.push([i, j]);
  for (let k = cells.length - 1; k > 0; k--) {
    const q = Math.floor(rng() * (k + 1));
    [cells[k], cells[q]] = [cells[q], cells[k]];
  }
  return cells.slice(0, LOOK);
}

export function* hubIn(towns, I, J, patient = () => true) {
  let best = null;
  for (const [i, j] of lookOrder(towns.gen.seed, I, J)) {
    let t = towns.peek(i, j);
    while (t === undefined && patient()) {
      yield WAIT;
      t = towns.peek(i, j);
    }
    if (t === undefined) t = towns.cell(i, j);
    if (!t || !lived(t)) continue;
    if (!best || t.people > best.people || (t.people === best.people && t.id < best.id)) best = t;
  }
  return best;
}

// The hub square a point is in.
export const hubSquare = (x, z, cell) => [Math.floor(x / (cell * HUB)), Math.floor(z / (cell * HUB))];
