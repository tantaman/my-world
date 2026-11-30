// The colours the trains are painted: linear, as the building material takes
// them (build/surfaces.js). Shared by the engine, tender and cars.

import * as THREE from 'three';

export const lin = (hex) => new THREE.Color(hex);
export const COL = {
  green: lin(0x1c5c38), // Brunswick green: dark, and the clearcoat does the rest
  greenDeep: lin(0x113b24),
  smokebox: lin(0x1b1b1a),
  gold: lin(0xe0b040), // gold leaf: the lining
  brass: lin(0xd6a94a),
  copper: lin(0xc4682e),
  crimson: lin(0x8f1629), // crimson lake: the cars, the buffer beams, the driving wheels
  crimsonDeep: lin(0x560d1a),
  cream: lin(0xe8dcb4),
  roof: lin(0x55575d), // weathered roof paint
  frame: lin(0x1f1d1b),
  steel: lin(0xa6a49c),
  tire: lin(0x4a4844),
  wood: lin(0x7a5a3a),
  woodEnd: lin(0xb08a5a),
  panel: lin(0xb98a52), // the cars' inside walls
  velvet: lin(0x8c1f2e), // the benches' cushions
  bench: lin(0x8a6a48),
  floor: lin(0x5e4a36),
  glass: lin(0xffe2a0),
};
