// Surveying a way over the land by hand: the least costly path across a grid,
// a smooth curve through it, the height it runs at. What the roads (roads/)
// and the railway's trunk lines (railway/) are found with; each says how steep
// it may climb, how sharply it may turn and what it costs to go over this and
// that (the `P` that astar is handed: grid (m), fan (rad), grade, gradeCost,
// turnCost, turnMost).
//
// No three.js in here: the tests read it.

// The steps the survey takes from a point of its grid, in order round the
// compass, so that turning by one is the gentlest turn there is.
const MOVES = [
  [1, 0],
  [2, 1],
  [1, 1],
  [1, 2],
  [0, 1],
  [-1, 2],
  [-1, 1],
  [-2, 1],
  [-1, 0],
  [-2, -1],
  [-1, -1],
  [-1, -2],
  [0, -1],
  [1, -2],
  [1, -1],
  [2, -1],
];

// The least costly way across the grid from node `from` to node `to` (A*,
// over where and which way). It sets out within `fan` of the way `out`
// (radians, as atan2(dz, dx)) and comes in within FAN_MOST of `in`, the
// straighter the better. Each step costs its length, more for every metre
// through a costly point (extra), more again for climbing (GRADE_COST, and a
// great deal past GRADE), and for turning (TURN_COST); no step turns more
// than TURN_MOST from the last, so the way can be eased into bends a car can
// take. A generator (it yields now and then). -> [node, ...] or null.
export function* astar({ nx, nz, hg, extra, blocked }, from, to, out, inn, P) {
  const { grid: GRID, fan: FAN_MOST, grade: GRADE, gradeCost: GRADE_COST, turnCost: TURN_COST, turnMost: TURN_MOST } = P;
  const N = nx * nz;
  const D = MOVES.length;
  const gs = new Float64Array(N * D).fill(Infinity);
  const came = new Int32Array(N * D).fill(-1);
  const closed = new Uint8Array(N * D);
  const heap = new Heap();
  const tx = to % nx;
  const tz = Math.floor(to / nx);
  const guess = (k) => Math.hypot((k % nx) - tx, Math.floor(k / nx) - tz) * GRID;
  const off = (d, a) => Math.abs(Math.atan2(Math.sin(ANGLES[d] - a), Math.cos(ANGLES[d] - a)));
  for (let d = 0; d < D; d++) {
    const dev = off(d, out);
    if (dev > FAN_MOST) continue;
    const st = from * D + d;
    gs[st] = TURN_COST * dev * dev;
    heap.push(st, gs[st] + guess(from));
  }
  let best = Infinity;
  let end = -1;
  let steps = 0;
  while (heap.size) {
    if (heap.peekPriority() >= best) break;
    const st = heap.pop();
    if (closed[st]) continue;
    closed[st] = 1;
    if (++steps % 1500 === 0) yield;
    const k = Math.floor(st / D);
    const d = st % D;
    const i = k % nx;
    const j = Math.floor(k / nx);
    for (let e = -TURN_MOST; e <= TURN_MOST; e++) {
      const dn = (d + e + D) % D;
      const [di, dj] = MOVES[dn];
      const a = i + di;
      const b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const q = b * nx + a;
      const sq = q * D + dn;
      if (blocked[q] || closed[sq]) continue;
      // a long step mustn't jump over what's in the way
      if (Math.abs(di) + Math.abs(dj) === 3) {
        const mi = i + Math.trunc(di / 2);
        const mj = j + Math.trunc(dj / 2);
        if (blocked[mj * nx + mi] || blocked[j * nx + a] || blocked[b * nx + i]) continue;
      } else if (di && dj && (blocked[j * nx + a] || blocked[b * nx + i])) continue;
      const len = Math.hypot(di, dj) * GRID;
      const grade = Math.abs(hg[q] - hg[k]) / len;
      let c = len * (1 + (extra[k] + extra[q]) / 2 + GRADE_COST * (grade / GRADE) ** 2);
      if (grade > GRADE * 0.8) c += len * 300 * (grade - GRADE * 0.8);
      c += TURN_COST * turnOf(d, dn) ** 2;
      const gq = gs[st] + c;
      if (gq >= gs[sq]) continue;
      gs[sq] = gq;
      came[sq] = st;
      if (q === to) {
        const dev = off(dn, inn);
        if (dev <= FAN_MOST && gq + TURN_COST * dev * dev < best) {
          best = gq + TURN_COST * dev * dev;
          end = sq;
        }
        continue;
      }
      heap.push(sq, gq + guess(q));
    }
  }
  if (end < 0) return null;
  const path = [];
  for (let st = end; st >= 0; st = came[st]) path.push(Math.floor(st / D));
  return path.reverse();
}

// How far (radians) a step along MOVES[b] turns from one along MOVES[a].
const ANGLES = MOVES.map(([di, dj]) => Math.atan2(dj, di));
function turnOf(a, b) {
  return Math.abs(Math.atan2(Math.sin(ANGLES[b] - ANGLES[a]), Math.cos(ANGLES[b] - ANGLES[a])));
}

// A binary heap of node numbers by a priority, the lowest first (ties go to
// the lower number, so the way found never depends on anything but the land).
export class Heap {
  constructor() {
    this.k = [];
    this.p = [];
  }
  get size() {
    return this.k.length;
  }
  peekPriority() {
    return this.p[0];
  }
  _less(a, b) {
    return this.p[a] < this.p[b] || (this.p[a] === this.p[b] && this.k[a] < this.k[b]);
  }
  _swap(a, b) {
    [this.k[a], this.k[b]] = [this.k[b], this.k[a]];
    [this.p[a], this.p[b]] = [this.p[b], this.p[a]];
  }
  push(k, p) {
    this.k.push(k);
    this.p.push(p);
    let i = this.k.length - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (!this._less(i, up)) break;
      this._swap(i, up);
      i = up;
    }
  }
  pop() {
    const top = this.k[0];
    const lk = this.k.pop();
    const lp = this.p.pop();
    if (this.k.length) {
      this.k[0] = lk;
      this.p[0] = lp;
      let i = 0;
      for (;;) {
        const a = 2 * i + 1;
        const b = a + 1;
        let m = i;
        if (a < this.k.length && this._less(a, m)) m = a;
        if (b < this.k.length && this._less(b, m)) m = b;
        if (m === i) break;
        this._swap(i, m);
        i = m;
      }
    }
    return top;
  }
}


// A polyline ([[x, z], ...]) at even spacing, about `step` m, ends kept.
export function resampleOpen(poly, step) {
  const m = poly.length;
  if (m < 2) return poly.map((p) => [...p]);
  const cum = [0];
  for (let k = 1; k < m; k++) cum.push(cum[k - 1] + Math.hypot(poly[k][0] - poly[k - 1][0], poly[k][1] - poly[k - 1][1]));
  const L = cum[m - 1];
  const n = Math.max(2, Math.round(L / step) + 1);
  const out = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = (L * i) / (n - 1);
    while (k < m - 2 && cum[k + 1] < s) k++;
    const t = (s - cum[k]) / (cum[k + 1] - cum[k] || 1);
    out.push([poly[k][0] + (poly[k + 1][0] - poly[k][0]) * t, poly[k][1] + (poly[k + 1][1] - poly[k][1]) * t]);
  }
  return out;
}

// Ease each point toward its neighbours', `passes` times: the ends (the
// gates) stay where they are.
// A point that would be eased onto somewhere the way may not go (free(x, z)
// says no) stays where it was.
export function smooth(pts, passes, free = () => true) {
  const n = pts.length;
  for (let p = 0; p < passes; p++) {
    const was = pts.map((q) => [q[0], q[1]]);
    for (let k = 1; k < n - 1; k++) {
      const x = was[k][0] * 0.5 + (was[k - 1][0] + was[k + 1][0]) * 0.25;
      const z = was[k][1] * 0.5 + (was[k - 1][1] + was[k + 1][1]) * 0.25;
      if (!free(x, z)) continue;
      pts[k][0] = x;
      pts[k][1] = z;
    }
  }
}

// An open centripetal Catmull-Rom curve through pts, sampled every `step`
// m or so. -> { n, ds, x, z }
export function sampleCurve(pts, step) {
  const n = pts.length;
  const dense = [];
  const P = (k) => pts[Math.max(0, Math.min(n - 1, k))];
  const knot = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-6;
  for (let k = 0; k < n - 1; k++) {
    let p0 = P(k - 1);
    const p1 = P(k);
    const p2 = P(k + 1);
    let p3 = P(k + 2);
    // past the ends, carry straight on
    if (k === 0) p0 = [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]];
    if (k === n - 2) p3 = [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
    const t1 = knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    const per = 6;
    for (let e = 0; e < per; e++) {
      const t = t1 + ((t2 - t1) * e) / per;
      const p = [0, 0];
      for (let c = 0; c < 2; c++) {
        const a1 = ((t1 - t) * p0[c] + t * p1[c]) / t1;
        const a2 = ((t2 - t) * p1[c] + (t - t1) * p2[c]) / (t2 - t1);
        const a3 = ((t3 - t) * p2[c] + (t - t2) * p3[c]) / (t3 - t2);
        const b1 = ((t2 - t) * a1 + t * a2) / t2;
        const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
        p[c] = ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
      }
      dense.push(p);
    }
  }
  dense.push([...pts[n - 1]]);
  const even = resampleOpen(dense, step);
  const m = even.length;
  let L = 0;
  for (let k = 1; k < m; k++) L += Math.hypot(even[k][0] - even[k - 1][0], even[k][1] - even[k - 1][1]);
  return { n: m, ds: L / (m - 1), x: Float64Array.from(even, (p) => p[0]), z: Float64Array.from(even, (p) => p[1]) };
}

// The tightest bend on a sampled curve: its radius (m).
// `skip` samples at each end are left out (a road turns out of its gate
// more tightly: it's slow there, by the junction).
export function tightest({ n, ds, x, z }, skip = 0) {
  let worst = 0;
  const span = 3;
  for (let i = Math.max(span, skip); i < n - Math.max(span, skip); i++) {
    const ha = Math.atan2(x[i] - x[i - span], z[i] - z[i - span]);
    const hb = Math.atan2(x[i + span] - x[i], z[i + span] - z[i]);
    worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(hb - ha), Math.cos(hb - ha))) / (span * ds));
  }
  return worst > 0 ? 1 / worst : Infinity;
}


// The lowest road at least as high as `floor` everywhere that never climbs
// more steeply than GRADE (or, between samples i and i+1, steep[i] if given):
// a ramp down from every high point, both ways.
export function envelope(floor, ds, grade = 0.1, steep = null) {
  const n = floor.length;
  const h = Float64Array.from(floor);
  const fall = (i) => (steep ? steep[i] : grade) * ds;
  for (let i = 1; i < n; i++) if (h[i - 1] - fall(i - 1) > h[i]) h[i] = h[i - 1] - fall(i - 1);
  for (let i = n - 2; i >= 0; i--) if (h[i + 1] - fall(i) > h[i]) h[i] = h[i + 1] - fall(i);
  return h;
}

// A moving average along an open run, `half` samples either side (fewer at the ends).
export function smoothOpen(v, half) {
  const n = v.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let c = 0;
    for (let o = -half; o <= half; o++) {
      const k = i + o;
      if (k < 0 || k >= n) continue;
      sum += v[k];
      c++;
    }
    out[i] = sum / c;
  }
  return out;
}

