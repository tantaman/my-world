// The size and layout of a saloon car, in its own frame: origin on the rail
// at the middle of the car, +z the way it goes, x across, y up from the top
// of the rail. Everything that has to agree about where a wall, a door or an
// armchair is takes it from here: the outside (coach.js), the inside
// (saloon.js), where you sit and walk (walk.js) and the camera.
//
// A car is a Pullman saloon: three bays, each with a table by each window and
// an armchair either side of it, a vestibule at each end with a door each
// side onto the platform and one at the end, and an aisle down the middle.

// Over the buffers a car is `len` m (timetable.js's CONSIST); its body is
// `body` m either side of its middle.
export const COACH = {
  half: 1.24, // m, the body's half width at the waist
  inner: 1.15, // ...and inside, wall to wall
  body: 4.85, // m from the middle to the end of the body
  floor: 1.05, // m over the rail: the floor
  sill: 1.86, // the window's sill and head
  head: 2.88,
  eaves: 3.3, // where the roof begins
  crown: 3.92, // the top of the roof
  ceiling: 3.4, // the top of the vault inside
  wall: 3.02, // where the walls end and the vault begins, inside
  pivot: 3.4, // m from the middle to each truck
};

// The saloon's three bays: where each table and its window are, along the car.
export const BAYS = [-2.4, 0, 2.4];
export const BAY_HALF = 0.78; // m: half the width of a window
// The vestibules: the saloon ends this far from the middle, and a door in
// each side opens at DOOR.z (and the end door, along the car) DOOR.half wide.
export const SALOON = 3.65;
export const DOOR = { z: 4.22, half: 0.44, top: 2.55 };

// The seats: 12 to a car, three bays of four. Seat k is in bay k >> 2, on
// the side (k & 1 ? +1 : -1), and either facing forward (k & 2 is 0, in the
// back of the pair across its table) or back.
export const SEATS = 12;
export const SEAT = { x: 0.82, across: 0.62, rise: 0.46 }; // m: from the middle, from the table, and up from the floor to the hips
export function seatOf(k, out = { x: 0, y: 0, z: 0, yaw: 0 }) {
  const bay = BAYS[(k >> 2) % BAYS.length];
  const back = (k & 2) !== 0; // sits at the far end of the pair, facing back
  out.x = (k & 1 ? 1 : -1) * SEAT.x;
  out.z = bay + (back ? SEAT.across : -SEAT.across);
  out.y = COACH.floor + SEAT.rise;
  out.yaw = back ? Math.PI : 0;
  return out;
}

// What stops you in a car (walk.js), as upright capsules in the car's own
// frame: [x0, z0, x1, z1, radius, bottom, top] (m, the heights over the
// rail). The floor is the car's, and its walls, its ends, its chairs and
// tables; the gaps in its sides are doorSolids(), closed whenever the train
// is not standing at a station.
const WALL_R = 0.14; // m: the thickness a wall is as a solid, to either side of its line
export function solidsOf() {
  const list = [];
  const F = COACH.floor;
  const W = COACH.inner;
  const T = COACH.ceiling;
  // the floor, as overlapping discs, in rows (a capsule's ends are round)
  for (let z = -COACH.body + 0.3; z <= COACH.body - 0.3 + 1e-6; z += 0.4) list.push([0, z, 0, z, 1.2, F - 0.3, F]);
  // the walls, along the sides (but for the doors) and across the ends
  for (const s of [-1, 1]) {
    const x = s * (W + 0.12);
    // (a capsule's ends are round and its radius is part of it: it stops short of a door by that)
    const g0 = DOOR.z - DOOR.half - WALL_R;
    const g1 = DOOR.z + DOOR.half + WALL_R;
    list.push([x, -COACH.body, x, -g1, WALL_R, F, T]);
    list.push([x, -g0, x, g0, WALL_R, F, T]);
    list.push([x, g1, x, COACH.body, WALL_R, F, T]);
  }
  for (const s of [-1, 1]) {
    const z = s * (COACH.body + 0.12);
    // the end wall (its door is shut: the cars aren't walked between)
    list.push([-W, z, W, z, 0.14, F, T]);
  }
  // the tables, by the windows, and the chairs
  for (const b of BAYS) {
    for (const s of [-1, 1]) {
      list.push([s * 0.86, b - 0.2, s * 0.86, b + 0.2, 0.3, F, F + 0.76]);
    }
  }
  for (let k = 0; k < SEATS; k++) {
    const p = seatOf(k);
    const back = p.yaw !== 0;
    // the seat and the arms; and the back of it, behind where you sit
    list.push([p.x - 0.07, p.z, p.x + 0.07, p.z, 0.26, F, F + 0.9]);
    const bz = p.z + (back ? 0.32 : -0.32);
    list.push([p.x - 0.07, bz, p.x + 0.07, bz, 0.12, F, F + 1.1]);
  }
  return list;
}

// The gaps in the sides, closed while the train is going: [x0, z0, x1, z1, radius, bottom, top]
export function doorSolids() {
  const F = COACH.floor;
  const list = [];
  for (const s of [-1, 1]) {
    const x = s * (COACH.inner + 0.12);
    list.push([x, DOOR.z - DOOR.half, x, DOOR.z + DOOR.half, 0.14, F, COACH.ceiling]);
    list.push([x, -(DOOR.z - DOOR.half), x, -(DOOR.z + DOOR.half), 0.14, F, COACH.ceiling]);
  }
  return list;
}

// The step down from each door: a tread over the platform, to climb to the
// floor in two (the platform is PLATFORM_UP m over the rail).
export const STEP = { x0: COACH.half - 0.06, x1: COACH.half + 0.2, top: 0.75 };
export function stepSolids() {
  const list = [];
  for (const s of [-1, 1]) {
    for (const z of [DOOR.z, -DOOR.z]) {
      const x = s * (COACH.half + 0.07);
      list.push([x, z - DOOR.half + 0.1, x, z + DOOR.half - 0.1, 0.17, 0.2, STEP.top]);
    }
  }
  return list;
}
