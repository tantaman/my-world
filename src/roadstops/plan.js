// What's where at a roadside stop, in its own frame (world/frame.js): +z
// points at the road it fronts, x runs across, y is up from the top of its
// lot. A gas station and a motel are laid out here once, as numbers, so the
// search for where they go (stops.js), what they look like (build.js) and
// what you do in them (index.js) all read the same plan, and the tests can.
//
// Both have the same restroom: a door in the front of a little block beside
// the store or the office, and inside, three stalls along the back wall, two
// urinals beside them, two sinks under a mirror on the left wall, a hand
// dryer by the door. It has a frame of its own: u runs across from the
// inside of its left wall, and v is 0 at the inside of its front wall and
// goes negative going in, so a spot (u, v) in it is (room.x + u, room.z + v)
// in the lot's frame (it faces the road, as the lot does: fromRoom).
//
// No three.js in here: the tests read it.

// ── The lots ────────────────────────────────────────────────────────────────
// [x0, z0, x1, z1] in the lot's frame (m): +z1 is the edge by the road.
export const LOTS = {
  gas: [-22, -16, 22, 17],
  motel: [-28, -17, 26, 17],
};
export const SKIRT = 2.2; // m the slab's sloping sides run out past its top's edge
export const SLAB_UP = 0.18; // m the top stands over the highest ground under it

// ── A gas station ───────────────────────────────────────────────────────────
// The canopy over the pumps, out front; the store behind, a box of painted
// block with a glass front; its restroom on the end, door to the lot.
export const GAS = {
  canopy: { x0: -11, x1: 11, z0: 0.5, z1: 11, h: 4.9, deep: 0.9 }, // its underside h m up, its fascia `deep`
  islands: [-4.2, 4.2], // x of the two pump islands, under the canopy
  island: { z0: 2.8, z1: 8.7, w: 1.3, up: 0.16 }, // each: from z0 to z1, w wide, a kerb up off the lot
  pumps: [3.9, 7.6], // z of the two pumps on each island
  store: { x0: -15, x1: 3.6, z0: -15, z1: -6, h: 4.0 }, // walls h m high, glass along its front
  sign: { x: 18.5, z: 14.6, h: 8.2, w: 4.2, board: 4.6 }, // the price sign by the road: post, board
  room: { x: 3.8, z: -6.2 }, // the restroom's inside front-left corner, in the lot's frame
  air: { x: -18, z: -4 }, // the air pump
  ice: { x: -13.2, z: -5.4 }, // the ice chest, out front of the store
  dumpster: { x: -19.5, z: -12 },
};

// ── A motel ─────────────────────────────────────────────────────────────────
// A row of rooms under one roof with a covered walk along their doors; the
// office on the end, its window lit; the restroom beside the office; parking
// in front, nose in to the rooms; the sign tall by the road.
export const MOTEL = {
  rooms: { x0: -26, x1: 6, z0: -16, z1: -7.5, h: 3.2, n: 8 }, // the row: n rooms across, walls h high
  walk: { z1: -5.4, h: 2.75 }, // the covered walk out front of the doors, its roof h up
  office: { x0: 6, x1: 14.8, z0: -16, z1: -6, h: 3.6 },
  room: { x: 15, z: -6.2 }, // the restroom's inside front-left corner
  sign: { x: 20.5, z: 14.4, h: 9.5, w: 5.6, board: 3.4 },
  machines: { x: 4.4, z: -6.6 }, // the ice and soda machines, under the walk by the office
};

// ── The restroom ────────────────────────────────────────────────────────────
// Inside (m): W across, D deep, H high, its walls T thick.
export const RESTROOM = { W: 7.0, D: 6.2, H: 2.7, T: 0.2 };
// Its door: in the front wall, from u0 to u1, this high. It swings in.
export const DOOR = { u0: 0.5, u1: 1.5, h: 2.1 };
// The stalls: n of them side by side along the back wall, at the right,
// each w wide and d deep; their partitions stand `gap` m off the floor and
// rise to `top`. Each has a door `door` wide in the middle of its front.
export const STALLS = { n: 3, w: 1.08, d: 1.72, gap: 0.34, top: 1.95, door: 0.64 };
export const STALL_U0 = RESTROOM.W - STALLS.n * STALLS.w; // where the first stall begins
export const STALL_FRONT = -RESTROOM.D + STALLS.d; // v of their fronts
// The toilet at the back of each stall: its seat this high, its bowl's
// middle this far out from the back wall.
export const TOILET = { seat: 0.43, out: 0.45 };
export const URINALS = [1.15, 2.45]; // u of each, on the back wall
export const SINKS = [-1.5, -2.55]; // v of each, on the left wall
export const DRYER = { u: 2.6 }; // on the inside of the front wall
export const BIN = { u: 2.4, v: -0.45 };

// A stall's middle across (u), and where you stand to go in (in front of
// its door, facing it).
export const stallU = (k) => STALL_U0 + STALLS.w * (k + 0.5);
export const stallDoor = (k) => ({ u: stallU(k), v: STALL_FRONT + 0.55 });
// Where you sit: on the seat, facing out of the stall (+v).
export const seatOf = (k) => ({ u: stallU(k), v: -RESTROOM.D + TOILET.out - 0.06, y: TOILET.seat });
// Where you stand at a sink, facing it (-u), and at a urinal, facing it (-v).
export const sinkSpot = (k) => ({ u: 0.62, v: SINKS[k] });
export const urinalSpot = (k) => ({ u: URINALS[k], v: -RESTROOM.D + 0.6 });

// The restroom's corner in the lot's frame, for a stop of this kind.
export const roomOf = (kind) => (kind === 'gas' ? GAS.room : MOTEL.room);

// From the restroom's frame (u, v) to the lot's (x, z), and back.
export function fromRoom(kind, u, v, out = {}) {
  const r = roomOf(kind);
  out.x = r.x + u;
  out.z = r.z + v;
  return out;
}
export function toRoom(kind, x, z, out = {}) {
  const r = roomOf(kind);
  out.u = x - r.x;
  out.v = z - r.z;
  return out;
}
// Whether (u, v) is inside the restroom (`margin` m in from its walls).
export const inRoom = (u, v, margin = 0) => u > margin && u < RESTROOM.W - margin && v < -margin && v > -RESTROOM.D + margin;

// What stands where on a lot, as rectangles in its frame [x0, z0, x1, z1]:
// the buildings, for the camera not to look through and the map to draw.
export function buildingsOf(kind) {
  const r = roomOf(kind);
  const { W, D, T } = RESTROOM;
  const room = [r.x - T, r.z - D - T, r.x + W + T, r.z + T];
  if (kind === 'gas') {
    const s = GAS.store;
    return [[s.x0, s.z0, s.x1, s.z1], room];
  }
  const m = MOTEL.rooms;
  const o = MOTEL.office;
  return [[m.x0, m.z0, m.x1, m.z1], [o.x0, o.z0, o.x1, o.z1], room];
}

// Where `go here` sets you down: out on the lot in front of the restroom's
// door, facing it.
export function doorOf(kind) {
  const r = roomOf(kind);
  return { x: r.x + (DOOR.u0 + DOOR.u1) / 2, z: r.z + RESTROOM.T + 4.5 };
}
