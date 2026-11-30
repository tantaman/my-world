// Where a spur meets what it comes to: the front of a station house, the
// back of an airfield's apron. Each is a terminal for Roads (roads.js):
//
//   id, kind, name   as the station or the airfield has them
//   site             the station or the airfield itself (a road may come near
//                    it at its end, and nowhere else)
//   x, z             where the road ends
//   ax, az           a unit vector pointing away from it, out into the open
//
// No three.js in here: the tests read it.

import { toWorld } from '../world/frame.js';
import { HOUSE } from '../railway/lines.js';
import { APRON } from '../airports/airports.js';

const STATION_FRONT = 3; // m past the station house's far wall that the road ends
const FIELD_BACK = 5; // m past the back of the apron

// The way out of a frame, for a local direction (lx, lz) (unit).
function away(s, lx, lz) {
  const o = toWorld(s, 0, 0);
  const p = toWorld(s, lx, lz);
  return [p.x - o.x, p.z - o.z];
}

// Out from the side of the track the station house is on.
export function stationTerminal(st) {
  const e = toWorld(st, st.side * (HOUSE[1] + STATION_FRONT), 0);
  const [ax, az] = away(st, st.side, 0);
  return { id: st.id, kind: 'station', name: st.name, site: st, x: e.x, z: e.z, ax, az };
}

// Out from the back of the apron, which is on the strip's +x side.
export function airfieldTerminal(f) {
  const e = toWorld(f, APRON[2] + FIELD_BACK, 0);
  const [ax, az] = away(f, 1, 0);
  return { id: f.id, kind: 'airfield', name: f.name, site: f, x: e.x, z: e.z, ax, az };
}
