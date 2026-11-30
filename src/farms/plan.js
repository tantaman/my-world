// What's where on a farm, in its own frame (world/frame.js): +z points at the
// road it fronts, x runs across, y is up from the top of its yard. A farm is
// laid out here once, as numbers, so the search for where it goes (farms.js),
// what it looks like (build.js), what you do on it (index.js) and the tests
// all read the same plan.
//
// From the road, going back:
//
//   the yard      a slab of packed gravel by the road: the farm stand and a
//                 place to park, the farmhouse, the barn and its silo, and
//                 where the tractors stand
//   the lane      the middle of the farm, running back from the yard between
//                 the orchards; the hay ride goes down it
//   the orchards  four rows of trees each side of the lane: apples to the
//                 left, peaches (or a second kind of apple) to the right
//   the back      strawberry beds (or a hay field) to the left, the pumpkin
//                 patch to the right, and the ride's way round them
//   the barnyard  down the west side, fenced pens for the goats and the cows;
//                 and in the yard, the hens' coop and where they go
//   the festival  some farms have a fall festival in a field beside the
//                 yard: a lawn with stalls round a pole hung with lights, a
//                 stage and a band, a bonfire and a corn maze
//
// Only the yard is laid on the land (a slab, as a roadside stop's lot is).
// Everything else stands on the ground as it is, each tree and bed and
// pumpkin at its own height; build.js asks the ground.
//
// A heading `h` in here is a direction in the farm's frame: (sin h, cos h),
// so 0 faces the road.
//
// No three.js in here: the tests read it.

import { mulberry32 } from '../noise.js';

// ── The land it covers ──────────────────────────────────────────────────────
// [x0, z0, x1, z1] in the farm's frame (m): +z1 is the edge by the road.
export const YARD = [-34, -28, 34, 18];
export const GROUNDS = [-56, -124, 56, 18];
// The field the fall festival is held in, beside the grounds.
export const FEST = [56, -106, 120, 18];
export const SKIRT = 2.2; // m the yard's sloping sides run out past its top's edge
export const SLAB_UP = 0.18; // m the yard's top stands over the highest ground under it
export const FRONT = YARD[3];

// What a farm covers, with or without a festival.
export const planOf = (festival) => (festival ? [GROUNDS, FEST] : [GROUNDS]);

// ── The yard ────────────────────────────────────────────────────────────────
// Boxes, walls `h` high, their front (+z) toward the road.
export const HOUSE = { x0: -33, x1: -20, z0: -26, z1: -13, h: 4.8, porch: 3 };
export const STAND = { x0: -22, x1: -10.5, z0: -4, z1: 3, h: 3.1 };
export const BARN = { x0: 11, x1: 28, z0: -27, z1: -8, h: 6.4, peak: 10.8 };
export const SILO = { x: 31.4, z: -15.5, r: 2.6, h: 13 };
export const SIGN = { x: -26, z: 16.2, w: 5.2, h: 2.4, post: 3.6 };
// Where the tractors stand besides the one that pulls the wagon (which
// stands on the ride, RIDE_START): a free one to drive, and an old one by the
// barn. Each at (x, z) heading h.
export const TRACTORS = [
  { id: 'red', x: -13, z: -21, h: 0.35 },
  { id: 'old', x: 31, z: -3.5, h: -0.5 },
];
export const BALES = [
  [24, -4.6, 0.2],
  [26, -4.4, -0.1],
  [25, -4.6, 0.15],
];
// A box on the yard (for the map, and to stand things round).
export const buildingsOf = (festival) => [
  [HOUSE.x0, HOUSE.z0, HOUSE.x1, HOUSE.z1],
  [STAND.x0, STAND.z0, STAND.x1, STAND.z1],
  [BARN.x0, BARN.z0, BARN.x1, BARN.z1],
  [SILO.x - SILO.r, SILO.z - SILO.r, SILO.x + SILO.r, SILO.z + SILO.r],
  ...(festival ? [[STAGE.x0, STAGE.z0, STAGE.x1, STAGE.z1]] : []),
];

// Where `go here` sets you down: in front of the farm stand, facing it.
export const DOOR = { x: -16, z: 6.5, h: Math.PI };
export const CLERK = { x: -16, z: -1.2, h: 0 }; // behind the counter
export const COUNTER = { x0: -21.4, x1: -11.1, z: 1.6 }; // along the stand's front
export const SCALE = { x: -18, z: 1.9 }; // where it's weighed

// ── The barnyard ────────────────────────────────────────────────────────────
// Down the west side of the farm, between the yard and its fence: a pen for
// the goats (by the road, with the maple in it for shade) and a pasture for the
// cows behind it. Each is fenced, and has what its animals need: a shed open
// to the east, a trough, and for the goats some crates to stand on. The
// chickens are free range: they have the front of the yard on the barn's side,
// and their coop in it.
//
// `blocks` are what the animals keep out of (and what's built there):
// { kind, rect: [x0, z0, x1, z1] } in the farm's frame.
export const PENS = {
  goat: {
    rect: [-55, -2, -39, 12],
    blocks: [
      { kind: 'shed', rect: [-55, -1.6, -51.2, 2.0], h: 2.3 },
      { kind: 'trough', rect: [-47.2, 10.2, -43.2, 11.3] },
      { kind: 'crates', rect: [-46.4, 2.4, -44.8, 4.0] },
      { kind: 'tree', rect: [-52.7, 7.3, -51.3, 8.7] },
    ],
  },
  cow: {
    rect: [-55, -28, -39, -6],
    blocks: [
      { kind: 'shed', rect: [-55, -26.5, -50.2, -14.5], h: 2.9 },
      { kind: 'trough', rect: [-51.5, -8.7, -44.5, -7.7] },
      { kind: 'tub', rect: [-43.2, -26, -41, -23.8] },
    ],
  },
};
export const PEN_NEAR = 0.9; // m an animal keeps in from its fence
export const COOP = { x: 28.5, z: 12.5, w: 2.5, d: 1.8, up: 0.55, h: 1.25 };
export const CHICKEN_RANGE = [12, 3, 33.2, 16.5];
export const CHICKEN_BLOCKS = [
  { kind: 'coop', rect: [COOP.x - COOP.w / 2 - 0.3, COOP.z - COOP.d / 2 - 0.3, COOP.x + COOP.w / 2 + 0.3, COOP.z + COOP.d / 2 + 0.3] },
  { kind: 'table', rect: [18.8, 9.2, 21.2, 10.8] },
];
// Feed and water by the coop.
export const FEEDERS = [[25.6, 14.8], [31.8, 10.4]];

// The animals a farm has, from its seed: who and what they look like, and
// where each begins. Nothing about them is saved: they're the farm's.
//   chickens  [{ kind: 'hen' | 'rooster', coat, seed, x, z }]
//   goats     [{ kid, coat, seed, x, z }]
//   cows      [{ coat, seed, x, z }]
export const CHICKEN_COATS = ['rust', 'white', 'barred', 'black', 'buff'];
export const GOAT_COATS = ['white', 'brown', 'pied', 'black'];
export const COW_COATS = ['holstein', 'jersey', 'angus', 'hereford'];
const inRect = (x, z, [x0, z0, x1, z1], m = 0) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;
// A spot in a rectangle, kept in from its edges by `m`, out of the blocks.
export function spotIn(rect, blocks, rnd, m = PEN_NEAR) {
  for (let k = 0; k < 40; k++) {
    const x = rect[0] + m + rnd() * (rect[2] - rect[0] - 2 * m);
    const z = rect[1] + m + rnd() * (rect[3] - rect[1] - 2 * m);
    if (!blocks.some((b) => inRect(x, z, b.rect, 0.8))) return { x, z };
  }
  return { x: (rect[0] + rect[2]) / 2, z: (rect[1] + rect[3]) / 2 };
}
export function animalsOf(farm) {
  const rnd = mulberry32((farm.seed ^ 0xa11a5) >>> 0);
  const seed = () => Math.floor(rnd() * 1e9);
  const chickens = [];
  const nh = 5 + Math.floor(rnd() * 4);
  for (let i = 0; i < nh; i++) {
    const at = spotIn(CHICKEN_RANGE, CHICKEN_BLOCKS, rnd, 1);
    chickens.push({ kind: i === 0 ? 'rooster' : 'hen', coat: CHICKEN_COATS[Math.floor(rnd() * CHICKEN_COATS.length)], seed: seed(), ...at });
  }
  const goats = [];
  const ng = 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < ng; i++) {
    const at = spotIn(PENS.goat.rect, PENS.goat.blocks, rnd);
    goats.push({ kid: i === ng - 1 && rnd() < 0.7, coat: GOAT_COATS[Math.floor(rnd() * GOAT_COATS.length)], seed: seed(), ...at });
  }
  const cows = [];
  const nc = 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < nc; i++) {
    const at = spotIn(PENS.cow.rect, PENS.cow.blocks, rnd, 1.6);
    cows.push({ coat: COW_COATS[Math.floor(rnd() * COW_COATS.length)], seed: seed(), ...at });
  }
  return { chickens, goats, cows };
}

// ── The way round: the hay ride ─────────────────────────────────────────────
// A loop of the lane and the back of the farm, in corners of radius RIDE_R.
// It starts where the wagon stands, on the lane's right.
export const RIDE_R = 6;
export const RIDE_CORNERS = [
  [6, -2],
  [6, -87],
  [50, -87],
  [50, -118],
  [-50, -118],
  [-50, -87],
  [-6, -87],
  [-6, -2],
];
export const WAGON_LEN = 6.5; // m behind the tractor's middle that the wagon's middle is
export const RIDE_START = 17.5; // m along the loop where the tractor stands, wagon behind it

// The loop as a ring of points a metre or so apart, and where a distance
// along it is: { x, z, h } (h: which way it's going).
export function rideLoop() {
  const out = [];
  const P = RIDE_CORNERS;
  const n = P.length;
  const R = RIDE_R;
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n];
    const b = P[i];
    const c = P[(i + 1) % n];
    const d0 = unit(b[0] - a[0], b[1] - a[1]);
    const d1 = unit(c[0] - b[0], c[1] - b[1]);
    // the fillet's ends: R back along the way in, R on along the way out
    const p0 = [b[0] - d0[0] * R, b[1] - d0[1] * R];
    const p1 = [b[0] + d1[0] * R, b[1] + d1[1] * R];
    // its centre: R in from p0 toward the inside of the turn
    const cx = p0[0] + d1[0] * R;
    const cz = p0[1] + d1[1] * R;
    const a0 = Math.atan2(p0[1] - cz, p0[0] - cx);
    let da = Math.atan2(p1[1] - cz, p1[0] - cx) - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const steps = Math.max(8, Math.ceil((Math.abs(da) * R) / 0.4));
    for (let k = 0; k <= steps; k++) {
      const t = a0 + (da * k) / steps;
      out.push([cx + Math.cos(t) * R, cz + Math.sin(t) * R]);
    }
  }
  // distance along it, round to the start again
  const len = [0];
  for (let i = 1; i <= out.length; i++) {
    const p = out[i - 1];
    const q = out[i % out.length];
    len.push(len[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  }
  const length = len[out.length];
  const at = (s, o = {}) => {
    let d = ((s % length) + length) % length;
    // (binary search for the piece it's on)
    let lo = 0;
    let hi = out.length;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (len[m] <= d) lo = m;
      else hi = m;
    }
    const p = out[lo];
    const q = out[(lo + 1) % out.length];
    const f = (d - len[lo]) / Math.max(1e-6, len[lo + 1] - len[lo]);
    o.x = p[0] + (q[0] - p[0]) * f;
    o.z = p[1] + (q[1] - p[1]) * f;
    o.h = Math.atan2(q[0] - p[0], q[1] - p[1]);
    return o;
  };
  return { points: out, length, at };
}
const unit = (x, z) => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};
export const RIDE = rideLoop();

// Where you sit on the wagon: the bales along its two sides.
export const SEATS = 6;

// ── The orchards ────────────────────────────────────────────────────────────
export const ROWS = { west: [-42, -34, -26, -18], east: [18, 26, 34, 42] };
export const ROW_Z = { from: -40, step: 6, n: 7 };
// m a tree's fruit can be picked from: a hand's reach from where you stand.
export const REACH = 1.7;
export const FRUIT_Y = [1.05, 2.75]; // m up, the fruit that can be reached

export const TREES = {
  apple: { name: 'apple', trunk: 1.15, height: 3.9, spread: 2.3, fruit: [14, 22], size: 0.062, scale: [0.9, 1.15] },
  peach: { name: 'peach', trunk: 0.95, height: 3.4, spread: 2.5, fruit: [12, 18], size: 0.07, scale: [0.9, 1.1] },
  maple: { name: 'maple', trunk: 1.8, height: 7.4, spread: 3.6, fruit: [0, 0], size: 0, scale: [0.9, 1.2] },
};
// Apples come in several kinds: what the fruit looks like, and what the tree
// is called at a stand's sign.
export const APPLES = [
  { name: 'Honeycrisp', color: 0xd4413a, blush: 0xe8c04a },
  { name: 'Granny Smith', color: 0x8fc24c, blush: 0xb4d65a },
  { name: 'Golden Delicious', color: 0xe6c648, blush: 0xd0a436 },
  { name: 'McIntosh', color: 0xb02a30, blush: 0x84783a },
  { name: 'Fuji', color: 0xc9564a, blush: 0xe0b668 },
];
export const PEACH = { name: 'Elberta', color: 0xf0985a, blush: 0xe05a44 };

// What fruit a tree has, as offsets in the tree's own frame (m, x and z
// across, y up from its foot): each ripe, until picked. Always the same for
// the same tree.
export function fruitOf(tree) {
  const T = TREES[tree.crop];
  const rnd = mulberry32((tree.seed ^ 0x5eed) >>> 0);
  const n = Math.round(T.fruit[0] + rnd() * (T.fruit[1] - T.fruit[0]));
  const out = [];
  const cy = T.trunk + (T.height - T.trunk) * 0.48;
  const ry = (T.height - T.trunk) * 0.42;
  for (let i = 0; i < n; i++) {
    // on the underside and the sides of the canopy, where it hangs
    const a = rnd() * Math.PI * 2;
    const t = (rnd() - 0.5) * 2;
    const y = Math.max(FRUIT_Y[0], Math.min(FRUIT_Y[1], cy + t * ry * 0.85 - ry * 0.18));
    const r = T.spread * (0.45 + 0.5 * Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2)));
    out.push({ x: Math.cos(a) * r * tree.scale, y: y * tree.scale, z: Math.sin(a) * r * tree.scale, k: i });
  }
  return out;
}

// Every tree in the orchards: { crop, block, variety, x, z, rot, scale, seed }.
export function treesOf(farm) {
  const rnd = mulberry32((farm.seed ^ 0x7ee5) >>> 0);
  const out = [];
  for (const block of ['west', 'east']) {
    const crop = farm.crops[block];
    const T = TREES[crop];
    for (const [r, x] of ROWS[block].entries()) {
      for (let i = 0; i < ROW_Z.n; i++) {
        if (rnd() < 0.04) continue; // a gap in the row
        out.push({
          crop,
          block,
          variety: block === 'west' ? farm.varieties[0] : farm.varieties[1],
          row: r,
          x: x + (rnd() - 0.5) * 0.7,
          z: ROW_Z.from - i * ROW_Z.step + (rnd() - 0.5) * 0.7,
          rot: rnd() * Math.PI * 2,
          scale: T.scale[0] + rnd() * (T.scale[1] - T.scale[0]),
          seed: Math.floor(rnd() * 1e9),
        });
      }
    }
  }
  return out;
}

// ── The back ────────────────────────────────────────────────────────────────
export const BERRIES = { x0: -46, x1: -16, z: [-96, -100, -104, -108, -112], gap: 0.55, width: 1.15 };
export const PATCH = [18, -113, 44, -95];
export const BERRY_REACH = 1.35;

// The strawberry beds: [{ x0, x1, z }], and every plant in them.
export function plantsOf(farm) {
  if (farm.crops.back !== 'strawberry') return [];
  const rnd = mulberry32((farm.seed ^ 0xbe44) >>> 0);
  const out = [];
  for (const [b, z] of BERRIES.z.entries()) {
    for (let x = BERRIES.x0 + 0.5; x < BERRIES.x1; x += BERRIES.gap) {
      out.push({ bed: b, x: x + (rnd() - 0.5) * 0.12, z: z + (rnd() - 0.5) * 0.3, rot: rnd() * 6.28, scale: 0.85 + rnd() * 0.4, seed: Math.floor(rnd() * 1e9) });
    }
  }
  return out;
}
// A plant's berries, as offsets from its middle (m).
export function berriesOf(plant) {
  const rnd = mulberry32((plant.seed ^ 0xb3e) >>> 0);
  const n = 2 + Math.floor(rnd() * 3);
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 0.1 + rnd() * 0.13;
    out.push({ x: Math.cos(a) * r * plant.scale, y: 0.07 + rnd() * 0.05, z: Math.sin(a) * r * plant.scale, k: i });
  }
  return out;
}
// Round bales in the hay field, where there are no strawberries.
export function baleFieldOf(farm) {
  if (farm.crops.back !== 'hay') return [];
  const rnd = mulberry32((farm.seed ^ 0xba1e) >>> 0);
  const out = [];
  for (let i = 0; i < 9; i++) out.push({ x: -44 + (i % 3) * 11 + (rnd() - 0.5) * 3, z: -98 - Math.floor(i / 3) * 6.5 + (rnd() - 0.5) * 2, rot: rnd() * 3.14 });
  return out;
}

// Pumpkins in the patch: { x, z, r (m), rot, seed }.
export function pumpkinsOf(farm) {
  const rnd = mulberry32((farm.seed ^ 0x9a4b) >>> 0);
  const out = [];
  for (let x = PATCH[0] + 1.5; x < PATCH[2]; x += 3.6) {
    for (let z = PATCH[1] + 1.5; z < PATCH[3]; z += 4.1) {
      if (rnd() < 0.15) continue;
      out.push({ x: x + (rnd() - 0.5) * 2, z: z + (rnd() - 0.5) * 2.2, r: 0.2 + rnd() * 0.18, rot: rnd() * 6.28, seed: Math.floor(rnd() * 1e9) });
    }
  }
  return out;
}

// ── The festival ────────────────────────────────────────────────────────────
// A lawn with a pole in the middle hung with lights, stalls in a ring round it
// (but for the way in, west, and the stage, east), a stage and a band, a
// bonfire with hay bales to sit on, and a corn maze at the back.
export const LAWN = { x: 86, z: -22, r: 19 };
export const POLE_H = 7.2;
export const STAGE = { x0: 111, x1: 119, z0: -34, z1: -10, h: 1.05, facing: -Math.PI / 2 };
export const ARCH = { x: 58, z: -2, w: 5.2, h: 4.4 };
export const BONFIRE = { x: 80, z: -54, r: 1.25 };
export const MAZE = { x0: 68, z0: -104, cell: 4.5, n: 8, wall: 1.1, h: 2.5 };
export const STALL_KINDS = ['cider', 'caramel', 'pies', 'crafts', 'toss', 'bob'];
// The stalls: where each stands, facing the pole. Angles round the lawn.
export function stallsOf() {
  const ANG = [55, 90, 125, 235, 270, 305];
  return STALL_KINDS.map((kind, i) => {
    const a = (ANG[i] * Math.PI) / 180;
    const r = LAWN.r - 3.2;
    const x = LAWN.x + Math.cos(a) * r;
    const z = LAWN.z + Math.sin(a) * r;
    // facing the pole: (sin h, cos h) points from the stall to the middle
    return { kind, x, z, h: Math.atan2(LAWN.x - x, LAWN.z - z), w: 3.4, d: 2.2 };
  });
}
export const BAND = [
  { who: 'banjo', x: 116.2, z: -27, h: STAGE.facing },
  { who: 'fiddle', x: 116.2, z: -22, h: STAGE.facing },
  { who: 'bass', x: 116.4, z: -17, h: STAGE.facing },
];
export const SCARECROWS = [
  [60, 12, 0.4],
  [LAWN.x - 14, LAWN.z + 20, -0.3],
  [MAZE.x0 + (MAZE.cell * MAZE.n) / 2, MAZE.z0 + (MAZE.cell * MAZE.n) / 2, 0],
  [-52, -70, 0.9],
  [52, -100, -1.2],
];
// Rows of hay bales to sit on, facing the stage; and round the bonfire.
export const SEATING = [
  { x: 102, z: -30, h: STAGE.facing, n: 4 },
  { x: 102, z: -22, h: STAGE.facing, n: 4 },
  { x: 102, z: -14, h: STAGE.facing, n: 4 },
];
export const HAY_STACK = { x: 109, z: -8, w: 2, d: 2, tiers: 3 };
export const FEST_PUMPKINS = 26;
export const MAPLES = [
  [60, -20],
  [62, -48],
  [100, 8],
  [-52, 8],
  [52, -6],
];

// The corn maze, as walls on a grid of cells: which walls stand. From the
// farm's seed, so everyone finds the same maze. `open[i][j]` is a list of the
// ways out of cell (i, j) (i across, j back): 'e', 'w', 'n' (toward the
// road), 's'. In from the road at `entry`, out at the back at `exit`.
export function mazeOf(farm) {
  const n = MAZE.n;
  const rnd = mulberry32((farm.seed ^ 0x3a2e) >>> 0);
  const open = Array.from({ length: n }, () => Array.from({ length: n }, () => new Set()));
  const seen = Array.from({ length: n }, () => new Array(n).fill(false));
  const DIR = { e: [1, 0, 'w'], w: [-1, 0, 'e'], n: [0, -1, 's'], s: [0, 1, 'n'] };
  // depth first, from the middle of the front
  const stack = [[Math.floor(n / 2) - 1, 0]];
  seen[stack[0][0]][0] = true;
  while (stack.length) {
    const [i, j] = stack[stack.length - 1];
    const next = Object.keys(DIR)
      .map((d) => [d, i + DIR[d][0], j + DIR[d][1]])
      .filter(([, a, b]) => a >= 0 && b >= 0 && a < n && b < n && !seen[a][b]);
    if (!next.length) {
      stack.pop();
      continue;
    }
    const [d, a, b] = next[Math.floor(rnd() * next.length)];
    open[i][j].add(d);
    open[a][b].add(DIR[d][2]);
    seen[a][b] = true;
    stack.push([a, b]);
  }
  // a few walls knocked through, so that it isn't one long way
  for (let k = 0; k < n; k++) {
    const i = 1 + Math.floor(rnd() * (n - 2));
    const j = 1 + Math.floor(rnd() * (n - 2));
    const d = rnd() < 0.5 ? 'e' : 's';
    const a = i + DIR[d][0];
    const b = j + DIR[d][1];
    if (a < n && b < n) {
      open[i][j].add(d);
      open[a][b].add(DIR[d][2]);
    }
  }
  const entry = Math.floor(n / 2) - 1;
  const exit = Math.floor(rnd() * n);
  return { n, open, entry, exit };
}
// Where cell (i, j)'s middle is, in the farm's frame: j counts back from the
// road, so the front of the maze (j = 0) is its +z side.
export const cellAt = (i, j) => ({
  x: MAZE.x0 + (i + 0.5) * MAZE.cell,
  z: MAZE.z0 + MAZE.cell * MAZE.n - (j + 0.5) * MAZE.cell,
});
// The maze's walls as segments [x0, z0, x1, z1] in the farm's frame.
export function mazeWalls(maze) {
  const { n, open, entry, exit } = maze;
  const c = MAZE.cell;
  const xs = (i) => MAZE.x0 + i * c;
  const zs = (j) => MAZE.z0 + MAZE.cell * n - j * c; // the line j cells back from the front
  const out = [];
  // the vertical lines: between cell (i - 1, j) and (i, j)
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j < n; j++) {
      const wall = i === 0 || i === n || !open[i][j].has('w');
      if (wall) out.push([xs(i), zs(j), xs(i), zs(j + 1)]);
    }
  }
  // the horizontal lines: between cell (i, j - 1) and (i, j)
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i < n; i++) {
      let wall = j === 0 || j === n || !open[i][j].has('n');
      if (j === 0 && i === entry) wall = false;
      if (j === n && i === exit) wall = false;
      if (wall) out.push([xs(i), zs(j), xs(i + 1), zs(j)]);
    }
  }
  return out;
}

// Pumpkins and mums set about the festival: { x, z, r, rot }.
export function festPumpkinsOf(farm) {
  const rnd = mulberry32((farm.seed ^ 0xfe57) >>> 0);
  const out = [];
  const stalls = stallsOf();
  for (let i = 0; i < FEST_PUMPKINS; i++) {
    const s = stalls[i % stalls.length];
    // by the foot of a stall, beside it
    const side = (i % 2 ? 1 : -1) * (s.w / 2 + 0.7 + rnd() * 0.6);
    const u = [Math.cos(s.h), -Math.sin(s.h)];
    out.push({ x: s.x + u[0] * side + Math.sin(s.h) * (rnd() * 1.4), z: s.z + u[1] * side + Math.cos(s.h) * (rnd() * 1.4), r: 0.2 + rnd() * 0.15, rot: rnd() * 6.28 });
  }
  return out;
}

// A farm's trees as the farm sees them in the world: x, z of each, given the
// farm's own frame. (Nothing grows in the lane.)
export const inLane = (x) => Math.abs(x) < 14;
