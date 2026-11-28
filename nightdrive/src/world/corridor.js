// The ground for one stretch of road: a grid laid along it, rows every ROW
// metres down the road and columns at fixed places across it (the median's
// swale, each lane edge, the shoulders, the ditch, then wider and wider out
// to the land at the horizon's foot), mirrored either side. The whole world
// near the road is this grid: carriageways, median, verges, land, and the
// woods' canopy raised over the land where the trees stand (route/places.js),
// so the far treeline is a silhouette against the sky without a tree in it.
//
// The surface itself (asphalt, paint, grass, leaves) is drawn by
// materials/corridor.js from where each fragment is across the road (d) and
// along it (s, wrapped), which the grid hands it as attributes, so lines are
// sharp whatever the grid's spacing. The curves are gentle enough (route/
// road.js) that the widest column never folds over on a curve's inside.
import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute } from 'three/webgpu';
import { canopy, concrete, medianWoods, forest } from '../route/places.js';
import { S_PERIOD } from '../materials/noiseTexture.js';
import { fbm1 } from '../route/noise.js';

export const CHUNK = 256;           // metres of road a piece of ground covers
export const ROW = 4;               // metres between rows

// Columns on one side, as [kind, value]: 'm' a fraction of the way from the
// centreline to the inner shoulder's edge; 'u' metres from the inner lane
// edge; 'b' metres beyond the outer shoulder's edge. Out as far as the
// road's kind draws its land (on a back road's tight curves, a column wider
// than the curve would fold over on its inside).
const BEYOND = [1.4, 4.4, 5.9, 8.5, 13, 19, 26, 33, 40, 47, 60, 80, 110, 150, 210, 290, 400, 540, 700];
const SKIRT = 60;                   // m the last column drops, so no gap shows under the far edge

function sideColumns(route) {
  const S = route.section;
  const cols = [];
  if (S.innerShoulder > 0) cols.push(['m', 0.3], ['m', 0.62], ['m', 0.86], ['u', -S.innerShoulder], ['u', 0]);
  for (let l = 1; l <= S.lanes; l++) cols.push(['u', S.lane * l]);
  cols.push(['u', route.edge]);
  const reach = route.landSpec.reach;
  const beyond = route.kind === 'back' ? [0.8, 2.1, 2.9, 4.2, 6.5, 9.5, 13, 17, 22, 28, 35, 44, 56, 72, 92, 112] : BEYOND;
  for (const b of beyond) if (b < reach) cols.push(['b', b]);
  cols.push(['b', reach]);
  return cols;
}

function columnD(route, kind, v, hm) {
  if (kind === 'm') return v * (hm - route.section.innerShoulder);
  if (kind === 'u') return hm + v;
  return hm + route.edge + v;
}

const columnsCache = new WeakMap();
function columns(route) {
  if (!columnsCache.has(route)) {
    const side = sideColumns(route);
    columnsCache.set(route, { side, all: [...side.slice().reverse().map(([k, v]) => [k, v, -1]), ['m', 0, 1], ...side.map(([k, v]) => [k, v, 1])], last: side[side.length - 1][1] });
  }
  return columnsCache.get(route);
}

// Build the ground for chunk k (s from k * CHUNK to (k + 1) * CHUNK). Returns
// { geometry, anchor: { x, z } }: positions are relative to the anchor, the
// centreline's point at the chunk's start, so that they stay small.
export function buildCorridor(route, k) {
  const seed = route.seed;
  const s0 = k * CHUNK;
  const rows = CHUNK / ROW + 1;
  const { all: COLS, last } = columns(route);
  const nc = COLS.length;
  const f = {};
  route.frame(s0, f);
  const ax = f.x;
  const az = f.z;
  const sBase = Math.floor(s0 / S_PERIOD) * S_PERIOD;

  // Positions with a ghost row either end, for the normals.
  const R = rows + 2;
  const P = new Float64Array(R * nc * 3);
  const road = new Float32Array(rows * nc * 4);
  const more = new Float32Array(rows * nc * 4);
  for (let r = 0; r < R; r++) {
    const s = s0 + (r - 1) * ROW;
    route.frame(s, f);
    const conc = concrete(seed, s);
    const med = medianWoods(seed, s, f.hm);
    for (let c = 0; c < nc; c++) {
      const [kind, v, side] = COLS[c];
      const d = side * columnD(route, kind, v, f.hm);
      let h = route.height(s, d, f);
      let can = 0;
      if (kind === 'b') {
        can = canopy(seed, s, side, v, route.kind);
        if (v === last) h -= SKIRT;
      } else if (kind === 'm' && v <= 0.62) {
        // The median's own woods, in its middle.
        can = med * (13 + 4 * fbm1(seed + 57, s / 50, 2)) * (v === 0 ? 1 : 0.55);
      }
      const i = (r * nc + c) * 3;
      P[i] = f.x + f.rx * d - ax;
      P[i + 1] = h + can;
      P[i + 2] = f.z + f.rz * d - az;
      if (r >= 1 && r <= rows) {
        const j = ((r - 1) * nc + c) * 4;
        road[j] = s - sBase;
        road[j + 1] = d;
        road[j + 2] = f.hm;
        road[j + 3] = can;
        more[j] = conc;
        more[j + 1] = forest(seed, s, side);
        more[j + 2] = med;
        more[j + 3] = 0;
      }
    }
  }

  const position = new Float32Array(rows * nc * 3);
  const normal = new Float32Array(rows * nc * 3);
  const along = new Float32Array(rows * nc * 3);
  const at = (r, c, o) => P[(r * nc + c) * 3 + o];
  for (let r = 1; r <= rows; r++) {
    for (let c = 0; c < nc; c++) {
      const o = ((r - 1) * nc + c) * 3;
      position[o] = at(r, c, 0);
      position[o + 1] = at(r, c, 1);
      position[o + 2] = at(r, c, 2);
      // Along the road, and across it, by central differences (one-sided at the ends).
      const c0 = Math.max(0, c - 1);
      const c1 = Math.min(nc - 1, c + 1);
      const sx = at(r + 1, c, 0) - at(r - 1, c, 0);
      const sy = at(r + 1, c, 1) - at(r - 1, c, 1);
      const sz = at(r + 1, c, 2) - at(r - 1, c, 2);
      const dx = at(r, c1, 0) - at(r, c0, 0);
      const dy = at(r, c1, 1) - at(r, c0, 1);
      const dz = at(r, c1, 2) - at(r, c0, 2);
      // across x along
      let nx = dy * sz - dz * sy;
      let ny = dz * sx - dx * sz;
      let nz = dx * sy - dy * sx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      normal[o] = nx;
      normal[o + 1] = ny;
      normal[o + 2] = nz;
      const sl = Math.hypot(sx, sy, sz) || 1;
      along[o] = sx / sl;
      along[o + 1] = sy / sl;
      along[o + 2] = sz / sl;
    }
  }

  const index = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < nc - 1; c++) {
      const a = r * nc + c;
      const b = a + 1;
      const d = a + nc;
      const e = d + 1;
      index.push(a, b, d, d, b, e);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('along', new Float32BufferAttribute(along, 3));
  g.setAttribute('road', new Float32BufferAttribute(road, 4));
  g.setAttribute('more', new Float32BufferAttribute(more, 4));
  g.setIndex(new Uint16BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return { geometry: g, anchor: { x: ax, z: az } };
}
