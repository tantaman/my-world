// What a whale does, worked out with no three.js in it, so that it can be
// tested in Node: where it is and how its body is curved at any moment, and the
// state machine that decides what comes next (travel at the surface, rest,
// dive, come up somewhere else, and now and then a breach, a slap, a spyhop).
//
// A whale's body is one chain of JOINTS from the neck to the flukes, with the
// head ahead of the first and the flukes behind the last. It is laid out from
// one joint in the middle (the ANCHOR, which is where the whale is: x, y, z),
// from a handful of numbers (a CHANNEL each), so that a dive, a leap or a roll
// is a few keys in time rather than a body to be steered:
//
//   pitch  nose up (rad), the whole body            bend   its back arched (rad over its length)
//   tail   the tail raised, over the back half      roll   turned about its own length (rad)
//   wave   how hard the tail beats                  head   the head lifted off the neck
//   turn   curvature of the turn it is in (rad/m)   flipL / flipR   how far each flipper is raised
//   dep    how deep the anchor is under the water, in metres (negative: out of it)
//
// A move (an arc at the surface, a dive, a breach) is a TRACK of keys: how
// those channels are at each moment, run together smoothly. Everything in them
// is in the whale's own size (depths in body radii) and scaled to its tempo, so
// a blue whale does what a minke does, slower and bigger.
//
// Events go out through ctx.emit(event) as plain objects, each with x, y, z (a
// place in the world, metres) and `kind` (humpback, orca...):
//   blow {size}         it breathed out: size is its bulk, 1 for a humpback
//   surface             first up after a dive
//   dive                it has begun a long dive
//   fluke               its tail is up, going down
//   breach {size}       its head left the water, in a leap
//   splash {size}       it came down (size: mass of water, 0..1.6; under 0.2 is gentle)
//   slap {size, what}   tail or flipper on the water ('tail' | 'flipper')
//   spyhop              head up to look
//   song / call         a voice (humpback, blue: 'song'; orca: 'call')
// and `who`, the whale's Brain, and `whale`, the Whale (whales.js) it belongs to, so that
// the listener can tell one from another.
//
// What it is handed (ctx), every update:
//   surface(x, z) -> y   the water's surface there, swell and all
//   floor(x, z)   -> y   the sea floor there
//   boat: { x, z, v } | null   the tour boat, v its speed (m/s) or a { x, z } velocity
//   emit(event)          where events go

import { SPECIES, outline, girth } from './species.js';
import { mulberry32, clamp, lerp, smoothstep } from '../noise.js';

const TAU = Math.PI * 2;
const G = 9.8;

// ── The spine ─────────────────────────────────────────────────────────────────
export const JOINTS = 11;
export const ANCHOR = 4; // the joint in the middle of the body: where the whale is
export const U0 = 0.18; // where the first joint is along the body from the nose (the blowhole is there)
export const U1 = 0.94; // and the last (where the flukes begin)
export const DU = (U1 - U0) / (JOINTS - 1);
export const jointU = (j) => U0 + j * DU;
const UA = jointU(ANCHOR);

// The flipper's root sits on bone 2, and rests swept back and down.
export const FLIPPER_BONE = 2;
export const FLIPPER_SWEEP = 0.46; // rad back from straight out
export const FLIPPER_DROOP = 0.3; // rad down from level

// m: the least water a whale will go into, and the least it likes to be in
export const SHOAL = 8;
const COMFORT = 18;

// The shape of a whale's body at one moment, in its own frame: the anchor at
// the origin, +z its heading, +y up. Reuse one (newShape) and give it to
// shapeSpine each time.
export function newShape() {
  const v = () => ({ x: 0, y: 0, z: 0 });
  return {
    pitch: new Float64Array(JOINTS), // each segment's pitch, rad (nose up)
    yaw: new Float64Array(JOINTS), // and its turn from the heading
    pos: new Float64Array(JOINTS * 3), // each joint
    roll: 0,
    blow: v(), // the blowhole
    nose: v(), // the tip of the snout
    fluke: v(), // the middle of the flukes (the notch)
    tipL: v(), // the tips of the flukes
    tipR: v(),
    flipL: v(), // the tips of the flippers
    flipR: v(),
    dorsal: v(), // the tip of the dorsal fin
    lowest: 0, // m: the lowest point of the body, from the anchor
    highest: 0, // and the highest
  };
}

// Turn a point (x, y, z) on a bone: roll about its length, then pitch (nose up
// positive), then yaw. Writes into out.
function rot(x, y, z, roll, pitch, yaw, out) {
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const x1 = x * cr - y * sr;
  const y1 = x * sr + y * cr;
  const a = -pitch;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const y2 = y1 * ca - z * sa;
  const z2 = y1 * sa + z * ca;
  const cb = Math.cos(yaw);
  const sb = Math.sin(yaw);
  out.x = x1 * cb + z2 * sb;
  out.y = y2;
  out.z = -x1 * sb + z2 * cb;
  return out;
}

const _p = { x: 0, y: 0, z: 0 };

// A point at (ox, oy, oz) in bone j's own frame, in the whale's.
export function onBone(sh, j, ox, oy, oz, out) {
  rot(ox, oy, oz, sh.roll, sh.pitch[j], sh.yaw[j], out);
  out.x += sh.pos[j * 3];
  out.y += sh.pos[j * 3 + 1];
  out.z += sh.pos[j * 3 + 2];
  return out;
}

// How far a flipper reaches, as a rest-pose offset from its root along the fin:
// out to the side by `side`, back and down.
function flipperAxis(out) {
  out.x = Math.cos(FLIPPER_DROOP) * Math.cos(FLIPPER_SWEEP);
  out.y = -Math.sin(FLIPPER_DROOP);
  out.z = -Math.cos(FLIPPER_DROOP) * Math.sin(FLIPPER_SWEEP);
  return out;
}
const _axis = flipperAxis({ x: 0, y: 0, z: 0 });
const _f = { x: 0, y: 0, z: 0 };

// A flipper's tip in the whale's frame: side +1 left, -1 right; raise
// (rad) lifts it away from the body, sweep swings it forward.
export function flipperTip(sh, kind, L, side, raise, sweep, out) {
  const sp = SPECIES[kind];
  const u = jointU(FLIPPER_BONE);
  const len = sp.flipLen * L;
  const rootX = side * outline(sp.body.W, u) * L * 0.8;
  const rootY = -outline(sp.body.B, u) * L * 0.42;
  // the fin's rest axis, turned about y by the sweep and about z by the raise
  let x = side * _axis.x * len;
  let y = _axis.y * len;
  let z = _axis.z * len;
  const cs = Math.cos(-side * sweep);
  const ss = Math.sin(-side * sweep);
  const x1 = x * cs + z * ss;
  const z1 = -x * ss + z * cs;
  const cr = Math.cos(side * raise);
  const sr = Math.sin(side * raise);
  x = x1 * cr - y * sr;
  y = x1 * sr + y * cr;
  z = z1;
  return onBone(sh, FLIPPER_BONE, rootX + x, rootY + y, z, out);
}

// Lay the body out. L is its length (m); ch the channels (pitch, bend, tail,
// wave, beat (phase of the tail's beat, rad), turn, roll, head, flipL, flipR,
// sweepL, sweepR); sh a newShape() to write into.
export function shapeSpine(kind, L, ch, sh) {
  const sp = SPECIES[kind];
  const seg = DU * L;
  for (let j = 0; j < JOINTS; j++) {
    const u = jointU(j);
    const x = (UA - u) * L; // m ahead of the anchor
    const back = clamp((u - UA) / (1 - UA), 0, 1);
    // the tail's share of whatever lifts it: nothing at the middle, all of it at the flukes
    const tailShare = back * back * (3 - 2 * back);
    // a wave down the body, small in front, strong at the tail
    const w = 0.04 + 0.96 * Math.pow(back, 1.6);
    let th = ch.pitch - (ch.bend * x) / L - ch.tail * tailShare + ch.wave * w * 0.42 * Math.sin(ch.beat - back * 2.6);
    if (j <= 1) th += ch.head * (j === 0 ? 1 : 0.4);
    sh.pitch[j] = th;
    sh.yaw[j] = clamp(ch.turn * x, -0.7, 0.7);
  }
  sh.roll = ch.roll;
  // the anchor at the origin; out from it both ways along each segment
  let px = 0;
  let py = 0;
  let pz = 0;
  const A = ANCHOR * 3;
  sh.pos[A] = 0;
  sh.pos[A + 1] = 0;
  sh.pos[A + 2] = 0;
  for (let j = ANCHOR - 1; j >= 0; j--) {
    const c = Math.cos(sh.pitch[j]);
    px += Math.sin(sh.yaw[j]) * c * seg;
    py += Math.sin(sh.pitch[j]) * seg;
    pz += Math.cos(sh.yaw[j]) * c * seg;
    sh.pos[j * 3] = px;
    sh.pos[j * 3 + 1] = py;
    sh.pos[j * 3 + 2] = pz;
  }
  px = 0;
  py = 0;
  pz = 0;
  for (let j = ANCHOR; j < JOINTS - 1; j++) {
    const c = Math.cos(sh.pitch[j]);
    px -= Math.sin(sh.yaw[j]) * c * seg;
    py -= Math.sin(sh.pitch[j]) * seg;
    pz -= Math.cos(sh.yaw[j]) * c * seg;
    sh.pos[(j + 1) * 3] = px;
    sh.pos[(j + 1) * 3 + 1] = py;
    sh.pos[(j + 1) * 3 + 2] = pz;
  }
  // the last bone carries the flukes: a little further round than the body
  const last = JOINTS - 1;
  sh.pitch[last] = sh.pitch[last - 1] - ch.wave * 0.5 * Math.sin(ch.beat - 2.6 - 0.9) - ch.tail * 0.25;
  sh.yaw[last] = sh.yaw[last - 1];
  // the places the rest of the world cares about
  const T0 = outline(sp.body.T, jointU(0));
  onBone(sh, 0, 0, T0 * L * 0.96, 0, sh.blow);
  onBone(sh, 0, 0, 0, U0 * L, sh.nose);
  const span = sp.flukeSpan * L * 0.5;
  onBone(sh, last, 0, 0, -(1 - U1) * L, sh.fluke);
  onBone(sh, last, span, 0, -(1 - U1) * L - 0.04 * L, sh.tipL);
  onBone(sh, last, -span, 0, -(1 - U1) * L - 0.04 * L, sh.tipR);
  const fl = ch.flipL ?? 0.2;
  const fr = ch.flipR ?? 0.2;
  flipperTip(sh, kind, L, 1, fl, ch.sweepL ?? 0, sh.flipL);
  flipperTip(sh, kind, L, -1, fr, ch.sweepR ?? 0, sh.flipR);
  const du = Math.min(Math.max(0.55, sp.dorsalAt), 0.95);
  const dj = Math.round((du - U0) / DU);
  const hd = (kind === 'orca' ? 0.12 : kind === 'minke' ? 0.045 : kind === 'blue' ? 0.014 : 0.04) * L;
  onBone(sh, clamp(dj, 0, JOINTS - 1), 0, outline(sp.body.T, du) * L + hd, 0, sh.dorsal);
  // how far the body goes down and up from the anchor
  let lo = 1e9;
  let hi = -1e9;
  for (let j = 0; j < JOINTS; j++) {
    const r = outline(sp.body.T, jointU(j)) * L;
    lo = Math.min(lo, sh.pos[j * 3 + 1] - r);
    hi = Math.max(hi, sh.pos[j * 3 + 1] + r);
  }
  sh.lowest = lo;
  sh.highest = hi;
  return sh;
}

// ── Moves: keys in time ───────────────────────────────────────────────────────
// A channel of a track, in this order.
const C = { dep: 0, pitch: 1, bend: 2, tail: 3, roll: 4, head: 5, flipL: 6, flipR: 7, wave: 8, go: 9 };
const NC = 10;
const REST = [1.3, 0, 0, 0, 0, 0, 0.2, 0.2, 0.4, 1];

// One key: [time, dep, pitch, bend, tail, roll, head, flipL, flipR, wave, go].
// A key leaves out nothing: the values it doesn't change are the last key's.
const key = (t, o, prev) => {
  const k = prev ? prev.slice() : [0, ...REST];
  k[0] = t;
  for (const name of Object.keys(o)) k[1 + C[name]] = o[name];
  return k;
};

// A track from a list of [time, {changes}] (the rest carry on from the key
// before), and events at times: [time, type, extra].
function track(list, events = [], free = false) {
  const keys = [];
  for (const [t, o] of list) keys.push(key(t, o, keys[keys.length - 1]));
  return { keys, events, free, dur: keys[keys.length - 1][0] };
}

// A move's channels at time t: a smooth curve through its keys (a Hermite
// spline, so there are no corners and no stops between keys), into out[].
function sampleTrack(tr, t, out) {
  const keys = tr.keys;
  const n = keys.length;
  if (t <= keys[0][0]) {
    for (let c = 0; c < NC; c++) out[c] = keys[0][1 + c];
    return out;
  }
  if (t >= keys[n - 1][0]) {
    for (let c = 0; c < NC; c++) out[c] = keys[n - 1][1 + c];
    return out;
  }
  let i = 0;
  while (keys[i + 1][0] <= t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const h = b[0] - a[0];
  const s = (t - a[0]) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  for (let c = 0; c < NC; c++) {
    const slope = (p, q) => (q[1 + c] - p[1 + c]) / (q[0] - p[0]);
    // tangents: across the neighbours; at the ends, rest, or carry on
    const m0 = i > 0 ? slope(keys[i - 1], b) * 0.5 + slope(a, b) * 0.5 : tr.free ? slope(a, b) : 0;
    const m1 = i + 2 < n ? slope(a, keys[i + 2]) * 0.5 + slope(a, b) * 0.5 : tr.free ? slope(a, b) : 0;
    out[c] = h00 * a[1 + c] + h10 * h * m0 + h01 * b[1 + c] + h11 * h * m1;
  }
  return out;
}

// ── The moves ─────────────────────────────────────────────────────────────────
// Times here are for a whale of the middle of its kind, and are scaled to the
// whale by `tempo` and the kind's arcT; depths are in body radii.

// A roll at the surface: head and blowhole up, then the back, then the
// peduncle going under. `lift` is how high the back comes: how far it rises
// from the cruising depth, 0..1 (1: a porpoising orca's leap).
function arcTrack(sp, fast) {
  const T = sp.arcT;
  const d = (k) => k * T;
  if (fast) {
    return track([
      [0, { dep: 1.2, pitch: 0.05, bend: 0.0, wave: 0.7 }],
      [d(0.28), { dep: 0.35, pitch: 0.3, bend: 0.1, wave: 0.8 }],
      [d(0.55), { dep: -0.15, pitch: 0.0, bend: 0.28, wave: 0.6 }],
      [d(0.8), { dep: 0.45, pitch: -0.3, bend: 0.3, wave: 0.6 }],
      [d(1), { dep: 1.2, pitch: -0.05, bend: 0.05, wave: 0.7 }],
    ]);
  }
  return track([
    [0, { dep: 1.3, pitch: 0, bend: 0, wave: 0.4 }],
    [d(0.18), { dep: 0.95, pitch: 0.16, bend: 0.05, wave: 0.35 }],
    [d(0.34), { dep: 0.5, pitch: 0.12, bend: 0.15, wave: 0.3 }],
    [d(0.55), { dep: 0.4, pitch: 0, bend: 0.3, wave: 0.2 }],
    [d(0.76), { dep: 0.8, pitch: -0.14, bend: 0.38, tail: 0.05, wave: 0.25 }],
    [d(1), { dep: 1.3, pitch: -0.1, bend: 0.1, tail: 0, wave: 0.4 }],
  ]);
}

// The long dive: the last roll, the back humped, then the peduncle up, the
// flukes lifted clear and slid under, down.
function flukeDive(sp) {
  const k = sp.arcT / 5.2;
  const S = (t) => t * k;
  return track(
    [
      [0, { dep: 1.3, pitch: 0, bend: 0, wave: 0.4, go: 1 }],
      [S(1.4), { dep: 0.55, pitch: 0.14, bend: 0.12, wave: 0.3, go: 1 }],
      [S(2.8), { dep: 0.5, pitch: -0.1, bend: 0.38, wave: 0.1, go: 0.8 }],
      [S(4.2), { dep: 1.2, pitch: -0.6, bend: 0.55, tail: 0.12, wave: 0, go: 0.55 }],
      [S(5.8), { dep: 2.6, pitch: -1.05, bend: 0.45, tail: 0.3, wave: 0, go: 0.45 }],
      [S(7.4), { dep: 4.6, pitch: -1.28, bend: 0.25, tail: 0.42, wave: 0, go: 0.4 }],
      [S(9.4), { dep: 8.5, pitch: -1.38, bend: 0.1, tail: 0.3, wave: 0.1, go: 0.4 }],
      [S(12), { dep: 14, pitch: -1.3, bend: 0, tail: 0, wave: 0.3, go: 0.5 }],
    ],
    [],
    true,
  );
}

// A dive without the tail: a deeper roll, and gone.
function rollDive(sp) {
  const k = sp.arcT / 3;
  const S = (t) => t * k;
  return track(
    [
      [0, { dep: 1.25, pitch: 0.05, bend: 0, wave: 0.6, go: 1 }],
      [S(0.8), { dep: 0.4, pitch: 0.25, bend: 0.1, wave: 0.6, go: 1 }],
      [S(1.8), { dep: 0.2, pitch: -0.12, bend: 0.34, wave: 0.4, go: 0.9 }],
      [S(2.9), { dep: 1.4, pitch: -0.55, bend: 0.4, wave: 0.2, go: 0.9 }],
      [S(4.6), { dep: 4, pitch: -0.7, bend: 0.2, wave: 0.4, go: 1 }],
      [S(6.6), { dep: 7.5, pitch: -0.5, bend: 0, wave: 0.6, go: 1.1 }],
    ],
    [],
    true,
  );
}

// Up out of the deep to the surface, from `fromDep` radii down, over `T` s
// (the whale is just under the surface afterwards).
function riseTrack(fromDep, T) {
  return track(
    [
      [0, { dep: fromDep, pitch: 0.1, wave: 0.6, go: 1 }],
      [T * 0.55, { dep: fromDep * 0.4 + 0.8, pitch: 0.42, wave: 0.6, go: 1 }],
      [T, { dep: 1.3, pitch: 0.06, wave: 0.4, go: 1 }],
    ],
    [],
    false,
  );
}

// A leap: rush up from deep, clear of the water, over, and down on its back.
// roll: how far it turns in the air.
function breachTrack(sp, roll, scale) {
  const S = (t) => t * scale;
  return track(
    [
      [0, { dep: 7, pitch: 0.95, bend: 0.0, roll: 0, wave: 0.9, flipL: 0.1, flipR: 0.1, go: 1.1 }],
      [S(0.9), { dep: 3.6, pitch: 1.1, bend: 0.0, wave: 1, go: 1.8 }],
      [S(1.6), { dep: 0.2, pitch: 1.05, bend: -0.05, head: 0.25, roll: roll * 0.18, wave: 0.6, flipL: 0.5, flipR: 0.5, go: 2.4 }],
      [S(2.3), { dep: -2.0, pitch: 0.65, bend: -0.12, head: 0.1, roll: roll * 0.5, wave: 0.2, flipL: 0.9, flipR: 0.9, go: 2.4 }],
      [S(2.95), { dep: -3.1, pitch: 0.0, bend: 0.05, head: 0, roll: roll * 0.78, wave: 0, flipL: 0.9, flipR: 0.9, go: 2.2 }],
      [S(3.6), { dep: -2.0, pitch: -0.55, bend: 0.12, roll: roll * 0.95, flipL: 0.7, flipR: 0.7, go: 1.8 }],
      [S(4.2), { dep: 0.4, pitch: -0.8, bend: 0.18, roll, flipL: 0.5, flipR: 0.5, go: 1.2 }],
      [S(5.0), { dep: 2.6, pitch: -0.8, bend: 0.1, roll: roll * 0.8, flipL: 0.3, flipR: 0.3, go: 0.8 }],
      [S(6.6), { dep: 5.5, pitch: -0.4, bend: 0, roll: roll * 0.1, wave: 0.5, go: 0.8 }],
      [S(8.2), { dep: 7, pitch: 0, bend: 0, roll: 0, wave: 0.6, flipL: 0.2, flipR: 0.2, go: 1 }],
    ],
    [],
    true,
  );
}

// Head up out of the water to look: up on its tail, turning slowly, and
// down again.
function spyhopTrack(sp) {
  const k = sp.arcT / 5.2;
  const S = (t) => t * k;
  return track(
    [
      [0, { dep: 1.3, pitch: 0, wave: 0.3, go: 1 }],
      [S(2.2), { dep: 2.0, pitch: 0.85, wave: 0.2, go: 0.2, head: 0 }],
      [S(3.8), { dep: 3.0, pitch: 1.4, wave: 0.15, go: 0.05, head: 0.1, flipL: 0.6, flipR: 0.6 }],
      [S(6.4), { dep: 3.05, pitch: 1.42, roll: 0.9, go: 0, head: 0.1, flipL: 0.7, flipR: 0.7 }],
      [S(8.6), { dep: 3.1, pitch: 1.36, roll: 1.6, go: 0, head: 0.05 }],
      [S(10.2), { dep: 3.9, pitch: 1.2, roll: 1.8, go: 0.1, flipL: 0.3, flipR: 0.3 }],
      [S(12), { dep: 1.6, pitch: 0.3, roll: 0.6, go: 0.5 }],
      [S(13.4), { dep: 1.3, pitch: 0, roll: 0, flipL: 0.2, flipR: 0.2, go: 1 }],
    ],
    [[S(3.8), 'spyhop']],
    false,
  );
}

// Head down, tail in the air, and the flukes brought down flat on the water
// n times.
function slapTrack(sp, n) {
  const k = sp.arcT / 5.2;
  const S = (t) => t * k;
  const list = [
    [0, { dep: 1.3, pitch: 0, wave: 0.3, go: 1 }],
    [S(2.4), { dep: 3.2, pitch: -1.0, bend: 0.3, tail: 0.15, wave: 0, go: 0.3 }],
    [S(4), { dep: 4.0, pitch: -1.3, bend: 0.1, tail: 0.3, wave: 0, go: 0.1 }],
  ];
  const events = [];
  let t = 4;
  for (let i = 0; i < n; i++) {
    list.push([S(t + 0.9), { dep: 4.0, pitch: -1.33, tail: 0.55, wave: 0, go: 0 }]); // cocked
    list.push([S(t + 1.2), { dep: 4.0, pitch: -1.3, tail: 0.0, wave: 0, go: 0 }]); // brought down
    events.push([S(t + 1.2), 'slap']);
    list.push([S(t + 1.6), { dep: 4.0, pitch: -1.3, tail: 0.1, wave: 0, go: 0 }]);
    t += 1.6;
  }
  list.push([S(t + 1.6), { dep: 3.2, pitch: -0.9, tail: 0.1, bend: 0.2, wave: 0.1, go: 0.2 }]);
  list.push([S(t + 3.4), { dep: 1.4, pitch: -0.2, tail: 0, bend: 0.1, wave: 0.3, go: 0.8 }]);
  list.push([S(t + 4.6), { dep: 1.3, pitch: 0, bend: 0, wave: 0.4, go: 1 }]);
  return track(list, events, false);
}

// On its side or back at the surface, one long flipper up out of the water
// and brought down on it n times.
function pecTrack(sp, n, side) {
  const k = sp.arcT / 5.2;
  const S = (t) => t * k;
  const up = side > 0 ? 'flipL' : 'flipR';
  const roll = side * 1.5;
  const list = [
    [0, { dep: 1.3, roll: 0, wave: 0.3, go: 0.6 }],
    [S(1.8), { dep: 0.85, roll, wave: 0.1, go: 0.3 }],
  ];
  const events = [];
  let t = 1.8;
  for (let i = 0; i < n; i++) {
    list.push([S(t + 0.8), { dep: 0.85, roll, [up]: 2.1, go: 0.2 }]);
    list.push([S(t + 1.15), { dep: 0.85, roll, [up]: 0.1, go: 0.2 }]);
    events.push([S(t + 1.15), 'slap']);
    list.push([S(t + 1.7), { dep: 0.85, roll, [up]: 0.5, go: 0.2 }]);
    t += 1.7;
  }
  list.push([S(t + 1.6), { dep: 1.3, roll: roll * 0.3, [up]: 0.2, wave: 0.3, go: 0.6 }]);
  list.push([S(t + 3), { dep: 1.3, roll: 0, [up]: 0.2, wave: 0.4, go: 1 }]);
  return track(list, events, false);
}

// ── A whale's mind ────────────────────────────────────────────────────────────
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const bearing = (dx, dz) => Math.atan2(dx, dz); // 0 along +z, positive towards +x
const between = (rnd, [a, b]) => a + rnd() * (b - a);

// How bulky a whale of length L is, 1 for a 14 m humpback (the mass of water
// it moves when it lands goes by this).
export const bulk = (L) => (L / 14) ** 2.2;

const speedOf = (b) => (typeof b.v === 'number' ? b.v : b.v ? Math.hypot(b.v.x || 0, b.v.z || 0) : 0);

const BOAT_SHY = 55; // m: the nearest a shy whale chooses to come up to the boat
const BOAT_NEAR = 22; // m: how near a curious one comes
const BOAT_FAST = 4.5; // m/s: a boat going faster than this is not worth coming to
const SETTLE = 0.7; // s: how long it takes to ease from what it was doing into a move
const SURFACED = new Set(['travel', 'logging', 'rise', 'breach', 'slap', 'pec', 'spyhop']);

// What it is doing: 'logging' | 'travel' | 'dive' | 'deep' | 'rise' | 'breach' | 'slap' | 'pec' | 'spyhop' | 'gone'
export class Brain {
  // opts: x, z (m), yaw (rad), length (m), escort (a calf's mother, a Brain),
  // start: 'up' (about to roll at the surface, `in` s from now), 'deep' (down,
  // and up in `in` s), 'log' (resting)
  constructor(kind, seed, opts = {}) {
    this.kind = kind;
    this.sp = SPECIES[kind];
    const sp = this.sp;
    this.rnd = mulberry32(seed >>> 0 || 1);
    this.length = opts.length ?? between(this.rnd, sp.length);
    this.r = (girth(kind, UA) / 2) * this.length; // m: its body's radius at the middle
    this.tempo = clamp(Math.sqrt(this.length / ((sp.length[0] + sp.length[1]) / 2)), 0.65, 1.5);
    this.cruise = between(this.rnd, sp.speed) * (0.7 + 0.3 * this.tempo);
    this.x = opts.x ?? 0;
    this.z = opts.z ?? 0;
    this.yaw = opts.yaw ?? 0;
    this.heading = this.yaw; // where it means to go
    this.y = 0;
    this.dep = 1.3 * this.r; // m under the water
    this.speed = this.cruise * 0.5;
    this.turnRate = 0; // rad/s
    this.curve = 0; // rad/m of the turn it is in
    this.escort = opts.escort || null;
    this.owner = null; // the Whale, if there is one (whales.js)
    this.pod = null; // set by the pod: { center, heading, radius, drift, count, plan(i) }
    this.curious = this.rnd() < ({ humpback: 0.35, orca: 0.45, gray: 0.4, minke: 0.5, blue: 0.05 }[kind] ?? 0.2);
    this.visited = false;
    this.leaving = false;
    this.gone = false;
    this.pending = null; // a move asked for: { what, near }
    this.age = 0;
    this.t = 0; // s in this state
    this.bout = 0;
    this.plan = null;
    this.ch = { pitch: 0, bend: 0, tail: 0, wave: 0.4, beat: this.rnd() * TAU, turn: 0, roll: 0, head: 0, flipL: 0.2, flipR: 0.2, sweepL: 0, sweepR: 0 };
    this.shape = newShape();
    this.vals = new Float64Array(NC);
    this.vals.set(REST);
    this.track = null;
    this.trackT = 0;
    this.trackScale = 1;
    this.trackFrom = null;
    this.fired = 0;
    this.sub = 'gap';
    this.subT = 0;
    this.gap = between(this.rnd, sp.gap);
    this.arcsLeft = 0;
    this.arcCount = 0;
    this.lastArcAt = -99;
    this.seenArcs = 0;
    this.after = 'rise';
    this.target = null;
    this.remaining = 0;
    this.downFor = 40;
    this.blown = false;
    this.firstBlow = true;
    this.lastBlowAt = -99;
    this.flukeShown = false;
    this.crossed = [0, 0, 0];
    this.songAt = 20 + this.rnd() * 100;
    this.padSide = 1;
    this.calfSide = this.rnd() < 0.5 ? 1 : -1;
    this.wake = 0;
    this.sleep = 0;
    this.steerTo = null;
    this.steerCheck = 0;
    this.up = false;
    this.style = 'roll';
    this.state = 'travel';
    this._w = { x: 0, y: 0, z: 0 };
    this._b = { x: 0, y: 0, z: 0 };
    const start = opts.start || 'up';
    if (start === 'deep') {
      this.beginDeep(opts.in ?? 20, null);
      this.vals[C.dep] = 8;
      this.dep = 8 * this.r;
    } else if (start === 'log') this.beginLog();
    else this.beginTravel(opts.in ?? 1.5);
  }

  // How much water is under (x, z) (m)
  water(ctx, x, z) {
    return ctx.surface(x, z) - ctx.floor(x, z);
  }

  // A point in the whale's frame, in the world.
  world(p, out = this._w) {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    out.x = this.x + p.x * c + p.z * s;
    out.z = this.z - p.x * s + p.z * c;
    out.y = this.y + p.y;
    return out;
  }

  // The blowhole's place in the world, now.
  blowhole(out = this._b) {
    return this.world(this.shape.blow, out);
  }

  emit(ctx, type, p, extra) {
    if (ctx.emit) ctx.emit({ type, x: p.x, y: p.y, z: p.z, kind: this.kind, who: this, whale: this.owner, ...extra });
  }

  // Whether a boat would count it as up: in a series at the surface or doing
  // something there (even in the shallows of a roll, when it can be seen under
  // the water).
  get surfaced() {
    return SURFACED.has(this.state) || (this.state === 'dive' && this.trackT < 8);
  }

  // ── Asked for something ─────────────────────────────────────────────────────
  // 'breach' | 'slap' | 'pec' | 'spyhop' | 'fluke'. `near` is somewhere to do
  // it in sight of ({ x, z, min, max }); the boat if left out.
  cue(what, near = null) {
    if (this.gone || this.leaving || this.escort) return false;
    const ctx = this.ctxLast;
    if (what === 'fluke') {
      if (this.state === 'logging') this.beginTravel(0.5);
      if (this.state === 'travel') {
        this.arcsLeft = 1;
        if (this.sub === 'gap') this.subT = Math.max(this.subT, this.gap);
      }
      this.wantFluke = true;
      return true;
    }
    this.pending = { what, near };
    const s = this.state;
    if (s === 'deep') {
      this.after = what;
      this.chooseTarget(ctx, what);
      this.remaining = Math.min(this.remaining, what === 'breach' ? 7 : 6);
    } else if (s === 'dive') {
      this.after = what;
      this.downFor = Math.min(this.downFor, 8);
      this.chooseTarget(ctx, what);
    } else if (s === 'logging') {
      if (what === 'breach') this.goDeepFor(ctx, 'breach');
      else this.beginMove(what);
    } else if (s === 'travel' && this.sub === 'gap' && this.subT > 0.8) {
      if (what === 'breach') this.goDeepFor(ctx, 'breach');
      else this.beginMove(what);
    }
    // (in a roll, or in the middle of a move: at the next gap, see updateTravel)
    return true;
  }

  // The pod says: come up within `within` s.
  hurry(within) {
    if (this.state === 'deep' && !this.leaving && !this.escort) this.remaining = Math.min(this.remaining, within);
  }

  // It is to swim off and not come back.
  leave() {
    this.leaving = true;
    this.pending = null;
    if (this.state === 'deep') this.remaining = Math.min(this.remaining, 8 + this.rnd() * 10);
  }

  // ── Starting things ─────────────────────────────────────────────────────────
  // At the surface, to roll in `wait` s.
  beginTravel(wait = 1.5) {
    this.state = 'travel';
    this.t = 0;
    this.plan = this.nextPlan();
    this.arcsLeft = this.plan.arcs;
    this.gap = this.plan.gap;
    this.sub = 'gap';
    this.subT = -wait; // counts up to 0, and then it rolls: the first time up there is no gap
    this.firstArc = true;
    this.track = null;
    this.firstBlow = true;
  }

  beginLog() {
    this.state = 'logging';
    this.t = 0;
    this.logFor = between(this.rnd, [25, 60]);
    this.blowAt = 3 + this.rnd() * 4;
    this.firstBlow = true;
    this.track = null;
  }

  // What it does this time up: how many rolls and how long down.
  nextPlan() {
    const i = this.bout++;
    if (this.pod && this.sp.sync && this.pod.plan) return this.pod.plan(i);
    return { arcs: Math.round(between(this.rnd, this.sp.arcs)), down: between(this.rnd, this.sp.down), gap: between(this.rnd, this.sp.gap) };
  }

  beginTrack(tr, scale = this.tempo) {
    this.track = tr;
    this.trackT = 0;
    this.trackScale = scale;
    this.trackFrom = Float64Array.from(this.vals);
    this.fired = 0;
    this.blown = false;
    this.crossed.fill(0);
  }

  // One roll at the surface, or if it is the last, the dive.
  beginArc(ctx) {
    this.arcCount++;
    this.lastArcAt = this.age;
    if (this.arcsLeft <= 1) {
      this.beginDive(ctx, this.sp.dive === 'fluke' && this.diveStyle(ctx) === 'fluke' ? 'fluke' : 'roll');
      return;
    }
    this.sub = 'arc';
    this.subT = 0;
    this.beginTrack(arcTrack(this.sp, !!this.sp.sync || this.kind === 'minke'));
  }

  // Whether the water here is deep enough to go down tail up.
  diveStyle(ctx) {
    return this.water(ctx, this.x, this.z) > 0.55 * this.length + 10 ? 'fluke' : 'roll';
  }

  beginDive(ctx, style) {
    this.state = 'dive';
    this.t = 0;
    this.style = this.wantFluke && this.sp.dive === 'fluke' && this.diveStyle(ctx) === 'fluke' ? 'fluke' : style;
    this.wantFluke = false;
    this.flukeShown = false;
    this.beginTrack(this.style === 'fluke' ? flukeDive(this.sp) : rollDive(this.sp));
    const p = { x: this.x, y: this.y, z: this.z };
    this.emit(ctx, 'dive', p);
    this.downFor = this.escort ? 1e9 : (this.plan ? this.plan.down : between(this.rnd, this.sp.down)) * (this.sp.sync ? 1 + (this.rnd() - 0.5) * 0.1 : 1);
    if (this.pod && this.pod.lone && !this.sp.sync) this.downFor *= 0.7;
    this.after = this.decideNext(ctx);
    this.chooseTarget(ctx, this.after);
  }

  // What it will do the next time it comes up.
  decideNext(ctx) {
    if (this.pending) return this.pending.what;
    if (this.leaving || this.escort) return 'rise';
    const mv = this.sp.moves;
    const crowd = 1 / Math.sqrt(this.pod ? this.pod.count || 1 : 1);
    const r = this.rnd();
    const water = this.water(ctx, this.x, this.z);
    let a = mv.breach * 0.06 * crowd;
    if (r < a && water > 25) return 'breach';
    a += mv.slap * 0.07 * crowd;
    if (r < a) return 'slap';
    a += mv.pec * 0.07 * crowd;
    if (r < a) return 'pec';
    a += mv.spyhop * 0.09 * crowd;
    if (r < a) return 'spyhop';
    return 'rise';
  }

  // Down from here to do something from below.
  goDeepFor(ctx, what) {
    this.chooseTarget(ctx, what);
    this.after = what;
    this.beginDeep(6, ctx);
  }

  beginDeep(remaining, ctx) {
    this.state = 'deep';
    this.t = 0;
    this.track = null;
    this.remaining = this.leaving ? 10 + this.rnd() * 10 : remaining;
    if (!this.target) this.target = { x: this.x, z: this.z, heading: this.yaw };
    this.wake = 0;
    this.sleep = 0;
  }

  beginRise(ctx) {
    this.state = 'rise';
    this.t = 0;
    const T = clamp(this.dep / 3, 3.2, 9) * (this.sp.arcT / 5.2);
    this.riseFor = T;
    this.track = riseTrack(Math.max(this.vals[C.dep], 2), T);
    this.trackT = 0;
    this.trackScale = 1;
    this.trackFrom = null;
    this.firstBlow = true;
    this.blown = false;
  }

  afterRise(ctx) {
    let what = this.after !== 'rise' && this.after !== 'breach' ? this.after : null;
    if (!what && this.pending && this.pending.what !== 'breach') what = this.pending.what;
    // up beside the boat, it may well look at it
    if (!what && this.target && this.target.visit && this.rnd() < this.sp.moves.spyhop * 1.4 + 0.1) what = 'spyhop';
    if (this.target && this.target.visit) this.visited = true;
    this.beginTravel(0.2);
    this.after = 'rise';
    if (what) {
      this.arcsLeft = Math.max(this.arcsLeft, 2);
      this.beginMove(what);
    } else if (!this.sp.sync && !this.escort && this.rnd() < 0.18) this.beginLog();
  }

  beginMove(what) {
    this.pending = null;
    this.t = 0;
    this.after = 'rise';
    if (what === 'slap') {
      this.state = 'slap';
      this.beginTrack(slapTrack(this.sp, 3 + Math.floor(this.rnd() * 5)));
    } else if (what === 'pec') {
      this.state = 'pec';
      this.padSide = this.rnd() < 0.5 ? 1 : -1;
      this.beginTrack(pecTrack(this.sp, 3 + Math.floor(this.rnd() * 4), this.padSide));
    } else {
      this.state = 'spyhop';
      this.beginTrack(spyhopTrack(this.sp));
    }
    // towards the boat for a look
    if (this.ctxLast && this.ctxLast.boat && what === 'spyhop') {
      const b = this.ctxLast.boat;
      this.heading = bearing(b.x - this.x, b.z - this.z);
    }
  }

  beginBreach(ctx) {
    this.state = 'breach';
    this.t = 0;
    const roll = ({ humpback: 2.9, orca: 1.7, gray: 2.2, minke: 1.4, blue: 0.8 }[this.kind] || 2) * (this.rnd() < 0.5 ? 1 : -1);
    const fast = this.kind === 'orca' || this.kind === 'minke';
    this.beginTrack(breachTrack(this.sp, roll, 1), this.tempo * (fast ? 0.78 : 1));
    this.pending = null;
    this.after = 'rise';
    if (this.target && this.target.heading !== undefined) this.heading = this.target.heading;
    this.yaw = this.heading;
    this.speed = Math.max(this.speed, this.cruise);
  }

  // Where to come up: near the pod, on its way, in water deep enough, and not
  // under the boat's bow unless it is curious.
  chooseTarget(ctx, what) {
    if (!ctx) {
      this.target = { x: this.x, z: this.z, heading: this.yaw };
      return;
    }
    const pod = this.pod;
    const boat = ctx.boat;
    const rnd = this.rnd;
    const pnear = this.pending && this.pending.near;
    const homeX = pod ? pod.center.x : this.x;
    const homeZ = pod ? pod.center.z : this.z;
    const dir = pod ? pod.heading : this.yaw;
    const radius = pod ? pod.radius : 80;
    // in sight of the boat: if it was asked to be, or if the boat is near the pod (not
    // drawn out of the pod's water after a boat that has gone off)
    const boatNear = boat && Math.hypot(boat.x - homeX, boat.z - homeZ) < 260;
    const aimed = (what === 'breach' || what === 'spyhop' || what === 'slap' || what === 'pec') && (pnear || boatNear);
    const visit = !aimed && this.curious && !this.visited && boatNear && Math.hypot(boat.x - homeX, boat.z - homeZ) < 200 && speedOf(boat) < BOAT_FAST && !this.leaving;
    const reach = Math.max(25, 4.5 * (this.downFor > 1e8 ? 40 : this.downFor));
    let best = null;
    let bestScore = -1e9;
    for (let k = 0; k < 14; k++) {
      let x;
      let z;
      let bonus = 0;
      if (aimed) {
        const ref = pnear || boat;
        const lo = pnear && pnear.min ? pnear.min : what === 'breach' ? 60 : 38;
        const hi = pnear && pnear.max ? pnear.max : what === 'breach' ? 115 : 85;
        const a = rnd() * TAU;
        const d = lo + rnd() * (hi - lo);
        x = ref.x + Math.sin(a) * d;
        z = ref.z + Math.cos(a) * d;
      } else if (visit) {
        const a = rnd() * TAU;
        const d = BOAT_NEAR + rnd() * 14;
        x = boat.x + Math.sin(a) * d;
        z = boat.z + Math.cos(a) * d;
        bonus = 40;
      } else {
        // where the pod will be by then, and on a little: it travels while the whale is down
        const lead = (pod ? pod.drift.speed : 0) * ((this.downFor > 1e8 ? 30 : this.downFor) + 8);
        const ahead = lead + (rnd() - 0.5) * 30;
        const a = rnd() * TAU;
        const d = Math.sqrt(rnd()) * radius;
        x = homeX + Math.sin(dir) * ahead + Math.sin(a) * d;
        z = homeZ + Math.cos(dir) * ahead + Math.cos(a) * d;
      }
      // no further than it can swim in the time
      const dist = Math.hypot(x - this.x, z - this.z);
      if (dist > reach) {
        x = this.x + ((x - this.x) * reach) / dist;
        z = this.z + ((z - this.z) * reach) / dist;
      }
      const w = this.water(ctx, x, z);
      let score = Math.min(w, 60) + bonus;
      if (w < COMFORT + 4) score -= 200;
      if (boat && !aimed) {
        const bd = Math.hypot(x - boat.x, z - boat.z);
        if (!visit && bd < BOAT_SHY) score -= 150 - bd;
      }
      if (score > bestScore) {
        bestScore = score;
        best = { x, z };
      }
    }
    let heading = dir + (rnd() - 0.5) * 0.8;
    if (aimed) {
      // across the boat's view
      const ref = pnear || boat;
      heading = bearing(ref.x - best.x, ref.z - best.z) + (rnd() < 0.5 ? 1 : -1) * (Math.PI / 2 + (rnd() - 0.5) * 0.7);
    }
    let { x, z } = best;
    // a leap is run up to: it starts back from where it is to come down
    if (what === 'breach') {
      x -= Math.sin(heading) * 11;
      z -= Math.cos(heading) * 11;
    }
    this.target = { x, z, heading, visit: !!visit };
  }

  // ── Each frame ──────────────────────────────────────────────────────────────
  update(dt, ctx) {
    this.ctxLast = ctx;
    if (this.gone) return;
    dt = Math.min(dt, 0.25);
    this.age += dt;
    this.t += dt;
    const ch = this.ch;
    const v = this.vals;
    let mode = 'pod'; // where it is heading: 'pod' (along its drift), 'target', 'fixed'
    let tight = false; // whether the channels are exactly the move's (no easing)
    if (this.escort) this.calfFollows(dt, ctx);

    switch (this.state) {
      case 'logging':
        this.stateLogging(dt, ctx);
        break;
      case 'travel':
        this.stateTravel(dt, ctx);
        tight = this.sub === 'arc';
        break;
      case 'deep':
        this.stateDeep(dt, ctx);
        mode = 'target';
        break;
      case 'rise':
        this.stateRise(dt, ctx);
        mode = 'target';
        tight = true;
        break;
      case 'dive':
      case 'breach':
      case 'slap':
      case 'pec':
      case 'spyhop':
        this.stateMove(dt, ctx);
        mode = 'fixed';
        tight = true;
        break;
      default:
        break;
    }
    if (this.gone) return;

    // ── the channels settle onto what they are told ──
    const k = tight ? 1 : 1 - Math.exp(-dt / 0.3);
    const quick = this.state === 'breach' || this.state === 'spyhop' || this.state === 'pec' ? 1 : 1 - Math.exp(-dt / 0.12);
    this.dep += (v[C.dep] * this.r - this.dep) * quick;
    ch.pitch += (v[C.pitch] - ch.pitch) * k;
    ch.bend += (v[C.bend] - ch.bend) * k;
    ch.tail += (v[C.tail] - ch.tail) * k;
    ch.roll += (v[C.roll] - ch.roll) * k;
    ch.head += (v[C.head] - ch.head) * k;
    const kf = this.state === 'pec' ? 1 : 1 - Math.exp(-dt / 0.2);
    ch.flipL += (v[C.flipL] - ch.flipL) * kf;
    ch.flipR += (v[C.flipR] - ch.flipR) * kf;
    ch.wave += (v[C.wave] - ch.wave) * (1 - Math.exp(-dt / 0.4));

    this.steer(dt, ctx, mode, v[C.go]);

    // ── lay it out ──
    ch.beat += dt * TAU * this.sp.beat * (0.6 + 0.4 * Math.min(1.6, this.speed / Math.max(this.cruise, 0.1)));
    // in a swell, along the water's slope
    let swell = 0;
    if (this.dep < 2.2 * this.r && this.state !== 'breach' && this.state !== 'deep') {
      const ax = Math.sin(this.yaw) * this.length * 0.32;
      const az = Math.cos(this.yaw) * this.length * 0.32;
      swell = clamp(Math.atan2(ctx.surface(this.x + ax, this.z + az) - ctx.surface(this.x - ax, this.z - az), this.length * 0.64), -0.3, 0.3);
      swell *= 1 - smoothstep(1.0 * this.r, 2.2 * this.r, this.dep);
    }
    this.curve += (clamp(this.turnRate / Math.max(this.speed, 0.4), -0.2, 0.2) - this.curve) * (1 - Math.exp(-dt / 1.6));
    const sway = this.dep < 2 * this.r ? Math.sin(this.age * 0.7 + this.cruise) * 0.05 - this.curve * 1.3 : 0;
    const was = [ch.pitch, ch.roll];
    ch.pitch += swell;
    ch.roll += sway;
    ch.turn = this.curve;
    this.y = ctx.surface(this.x, this.z) - this.dep;
    shapeSpine(this.kind, this.length, ch, this.shape);
    ch.pitch = was[0];
    ch.roll = was[1];
    // never into the sea floor
    const floorY = ctx.floor(this.x, this.z) + 1.2;
    if (this.y + this.shape.lowest < floorY) {
      this.y = floorY - this.shape.lowest;
      this.dep = ctx.surface(this.x, this.z) - this.y;
    }
    this.detect(ctx);
    this.up = this.y + this.shape.highest > ctx.surface(this.x, this.z) + 0.05;
  }

  // Ease the move's channels toward a pose, over about `tau` s.
  ease(dt, tau, o) {
    const k = 1 - Math.exp(-dt / tau);
    const v = this.vals;
    for (const name of Object.keys(o)) v[C[name]] += (o[name] - v[C[name]]) * k;
  }

  // Breathe out at the blowhole: a blow (and, the first time up, 'surface').
  breathe(ctx) {
    if (this.age - this.lastBlowAt < 1.5) return;
    this.lastBlowAt = this.age;
    const p = this.blowhole();
    const at = { x: p.x, y: p.y, z: p.z };
    if (this.firstBlow) {
      this.firstBlow = false;
      this.emit(ctx, 'surface', at);
    }
    this.emit(ctx, 'blow', at, { size: clamp(this.length / 14, 0.3, 2) });
    // up at the surface, now and then it sings
    if (this.sp.song && this.age > this.songAt && !this.escort && this.state !== 'spyhop') {
      this.songAt = this.age + 50 + this.rnd() * 160;
      if (this.rnd() < 0.5) this.emit(ctx, 'song', { x: at.x, y: at.y - 3, z: at.z }, { size: this.length / 14 });
    }
    if (this.kind === 'orca' && this.rnd() < 0.1) this.emit(ctx, 'call', { x: at.x, y: at.y - 1, z: at.z }, { size: this.length / 7 });
  }

  stateLogging(dt, ctx) {
    // at rest, its back and blowhole just awake
    this.ease(dt, 0.8, { dep: 0.9, pitch: 0.03, bend: 0, tail: 0, roll: 0, head: 0, wave: 0.07, go: 0.12, flipL: 0.2, flipR: 0.2 });
    this.blowAt -= dt;
    if (this.blowAt < 0 && !this.escort) {
      this.blowAt = 6 + this.rnd() * 9;
      this.breathe(ctx);
    }
    if (this.leaving || (this.t > this.logFor && !this.escort)) this.beginTravel(0.5);
    if (this.pending) this.cue(this.pending.what, this.pending.near);
  }

  stateTravel(dt, ctx) {
    const v = this.vals;
    this.subT += dt;
    if (this.sub === 'gap') {
      // just under the surface, swimming on; then another roll
      this.ease(dt, 0.7, { dep: 1.3, pitch: 0, bend: 0, tail: 0, roll: 0, head: 0, wave: 0.4, go: 1, flipL: 0.25, flipR: 0.25 });
      if (this.pending && this.subT > 0.8) {
        if (this.pending.what === 'breach') this.goDeepFor(ctx, 'breach');
        else this.beginMove(this.pending.what);
        return;
      }
      if (this.leaving && this.subT > 1) {
        this.arcsLeft = 1;
        this.beginArc(ctx);
        return;
      }
      const m = this.escort;
      if (m) {
        // a calf rolls when its mother does, and between
        if (m.state === 'travel' && m.arcCount > this.seenArcs && m.age - m.lastArcAt > 0.4) {
          this.seenArcs = m.arcCount;
          this.beginArc(ctx);
        } else if (this.subT > 4.5 + (this.age % 2) && m.state === 'travel' && m.sub === 'gap') this.beginArc(ctx);
      } else if (this.subT > (this.firstArc ? 0 : this.gap)) {
        this.firstArc = false;
        this.beginArc(ctx);
      }
      return;
    }
    // in a roll
    this.trackT += dt;
    const tr = this.track;
    const u = this.trackT / this.trackScale;
    sampleTrack(tr, Math.min(u, tr.dur), v);
    const k = smoothstep(0, SETTLE, this.trackT);
    for (let c = 0; c < NC; c++) v[c] = lerp(this.trackFrom[c], v[c], k);
    if (u >= tr.dur) {
      this.arcsLeft = Math.max(1, this.arcsLeft - 1);
      this.sub = 'gap';
      this.subT = 0;
      if (!this.sp.sync) this.gap = between(this.rnd, this.sp.gap);
    }
  }

  // Dive, breach, slap, pec slap and spyhop all run a track.
  stateMove(dt, ctx) {
    this.trackT += dt;
    const tr = this.track;
    const u = this.trackT / this.trackScale;
    sampleTrack(tr, Math.min(u, tr.dur), this.vals);
    const k = smoothstep(0, SETTLE, this.trackT);
    for (let c = 0; c < NC; c++) this.vals[c] = lerp(this.trackFrom[c], this.vals[c], k);
    this.fireEvents(ctx, u);
    if (u >= tr.dur) this.trackEnded(ctx);
  }

  trackEnded(ctx) {
    const s = this.state;
    if (s === 'dive') {
      this.beginDeep(this.downFor, ctx);
    } else if (s === 'breach') {
      this.downFor = 6;
      this.chooseTarget(ctx, null);
      this.beginDeep(this.leaving ? 3 : 3 + this.rnd() * 5, ctx);
    } else {
      // a slap, a pec slap or a spyhop leaves it at the surface mid-series
      this.state = 'travel';
      this.sub = 'gap';
      this.subT = 0;
      this.gap = 1 + this.rnd() * 2;
      this.track = null;
      this.t = 0;
      this.arcsLeft = Math.max(1, this.arcsLeft);
    }
  }

  // The events that are written into a move.
  fireEvents(ctx, u) {
    const ev = this.track.events;
    while (this.fired < ev.length && ev[this.fired][0] <= u) {
      const type = ev[this.fired++][1];
      if (type === 'spyhop') {
        const p = this.world(this.shape.nose, { x: 0, y: 0, z: 0 });
        this.emit(ctx, 'spyhop', p);
        this.breathe(ctx);
      } else if (type === 'slap') {
        const flipper = this.state === 'pec';
        const p = this.world(flipper ? (this.padSide > 0 ? this.shape.flipL : this.shape.flipR) : this.shape.fluke, { x: 0, y: 0, z: 0 });
        this.emit(ctx, 'slap', { x: p.x, y: ctx.surface(p.x, p.z), z: p.z }, { size: bulk(this.length) * (flipper ? 0.3 : 0.45), what: flipper ? 'flipper' : 'tail' });
      }
    }
  }

  stateDeep(dt, ctx) {
    const v = this.vals;
    const m = this.escort;
    if (m && !this.leaving) {
      // a calf comes up when its mother does
      const up = SURFACED.has(m.state) && m.state !== 'breach';
      if (up) {
        if (!this.wake) this.wake = this.age + 0.6 + this.rnd();
        else if (this.age > this.wake) this.remaining = 0;
      } else this.remaining = 1e9;
    } else this.remaining -= dt;
    const water = this.water(ctx, this.x, this.z);
    const deepM = Math.min(clamp(9 * this.r, 2.5 * this.r, 28), Math.max(2.5, water - 4));
    const want = deepM / this.r;
    const level = this.dep >= deepM * 0.85;
    this.ease(dt, 1.5, { dep: want, pitch: level ? 0 : -0.35, bend: 0, tail: 0, roll: 0, head: 0, wave: 0.5, go: 1, flipL: 0.2, flipR: 0.2 });
    if (this.leaving) {
      if (this.remaining < 0) {
        this.gone = true;
        this.state = 'gone';
      }
      return;
    }
    if (this.remaining <= 0) {
      if (this.after === 'breach') this.beginBreach(ctx);
      else this.beginRise(ctx);
    }
  }

  stateRise(dt, ctx) {
    this.trackT += dt;
    const tr = this.track;
    sampleTrack(tr, Math.min(this.trackT, tr.dur), this.vals);
    this.remaining = Math.max(this.riseFor - this.trackT, 0.6);
    if (this.trackT >= tr.dur) this.afterRise(ctx);
  }

  // A calf goes where its mother does.
  calfFollows(dt, ctx) {
    const m = this.escort;
    if (m.gone) {
      this.escort = null;
      this.leaving = true;
      this.remaining = Math.min(this.remaining, 3);
      return;
    }
    const sy = Math.sin(m.yaw);
    const cy = Math.cos(m.yaw);
    // beside her, a little behind, tucked in close
    const ox = this.calfSide * (this.length * 0.62 + m.r * 1.15);
    const oz = -m.length * 0.1 + Math.sin(this.age * 0.4) * 0.6;
    const k = 1 - Math.exp(-dt / 0.6);
    this.x += (m.x + ox * cy + oz * sy - this.x) * k;
    this.z += (m.z - ox * sy + oz * cy - this.z) * k;
    if (this.state === 'travel' || this.state === 'logging') {
      const down = m.state === 'dive' || m.state === 'deep' || m.state === 'breach';
      if (down) {
        if (!this.sleep) this.sleep = this.age + 0.8 + this.rnd() * 0.8;
        else if (this.age > this.sleep) {
          this.sleep = 0;
          if (this.state === 'logging') this.beginTravel(0);
          this.arcsLeft = 1;
          this.sub = 'gap';
          this.subT = 99;
          this.gap = 0;
        }
      } else this.sleep = 0;
    }
  }

  // ── Going somewhere ─────────────────────────────────────────────────────────
  steer(dt, ctx, mode, go) {
    const sp = this.sp;
    const boat = ctx.boat;
    if (this.escort) {
      // (a calf's place is set in calfFollows)
      this.yaw += wrap(this.escort.yaw - this.yaw) * (1 - Math.exp(-dt / 1.2));
      this.speed = this.escort.speed;
      this.turnRate = this.escort.turnRate;
      this.heading = this.yaw;
      return;
    }
    let want = this.heading;
    let speed = this.cruise * go;
    if (mode === 'pod') {
      const pod = this.pod;
      if (pod) {
        const dx = pod.center.x - this.x;
        const dz = pod.center.z - this.z;
        const d = Math.hypot(dx, dz);
        // along the pod's way, drawn in as it strays from the pod
        const pull = clamp((d - pod.radius * 0.3) / (pod.radius * 0.7), 0, 1);
        want = pod.heading + wrap(bearing(dx, dz) - pod.heading) * pull;
        if (sp.sync && pod.drift) speed = Math.max(speed, pod.drift.speed * 1.2);
      }
      if (boat) {
        const bd = Math.hypot(boat.x - this.x, boat.z - this.z);
        const keen = this.curious && !this.visited && speedOf(boat) < BOAT_FAST;
        if (bd < 48 && !keen) {
          // out of the boat's way
          want = bearing(this.x - boat.x, this.z - boat.z);
          speed *= 1.25;
        } else if (keen && bd < 90 && bd > 24) want = bearing(boat.x - this.x, boat.z - this.z) + 0.5;
      }
      if (this.leaving) {
        want = (this.pod ? this.pod.heading : this.heading) + 0.6;
        speed = this.cruise * 1.3;
      }
      this.heading = want;
    } else if (mode === 'target') {
      const t = this.target;
      if (t) {
        const dx = t.x - this.x;
        const dz = t.z - this.z;
        const d = Math.hypot(dx, dz);
        const left = Math.max(this.remaining, 0.8);
        // at a speed that gets it there when it is time to come up
        speed = clamp(d / left, 0.4, 5.5);
        if (this.after === 'breach' && this.state === 'deep') want = d < 14 || left < 4 ? t.heading : bearing(dx, dz);
        else want = d > 6 ? bearing(dx, dz) : t.heading;
        if (d < 4) speed = Math.min(speed, 1.5);
      }
      if (this.leaving) {
        want = (this.pod ? this.pod.heading : this.heading) + 0.6;
        speed = this.cruise * 1.4;
      }
      this.heading = want;
    } else if (this.leaving && this.state !== 'breach') speed *= 1.1;
    // shoals: look ahead, now and then, and turn from them
    this.steerCheck -= dt;
    let aim = this.steerTo ?? want;
    if (mode !== 'fixed' && this.steerCheck <= 0) {
      this.steerCheck = 0.3;
      const ahead = clamp(this.speed * 12, 40, 120);
      const ok = (a) => this.water(ctx, this.x + Math.sin(a) * ahead, this.z + Math.cos(a) * ahead) >= COMFORT && this.water(ctx, this.x + Math.sin(a) * ahead * 0.5, this.z + Math.cos(a) * ahead * 0.5) >= COMFORT;
      this.steerTo = null;
      if (!ok(want)) {
        this.steerTo = want + Math.PI;
        for (const off of [0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.4, -2.4]) {
          if (ok(want + off)) {
            this.steerTo = want + off;
            break;
          }
        }
      }
    }
    aim = mode === 'fixed' ? want : this.steerTo ?? want;
    const turnMax = sp.turn * (this.state === 'deep' ? 1.6 : 1);
    const rate = clamp(wrap(aim - this.yaw) * 0.8, -turnMax, turnMax);
    this.turnRate += (rate - this.turnRate) * (1 - Math.exp(-dt / 1.2));
    if (mode === 'fixed') this.turnRate *= 0.92;
    this.yaw += this.turnRate * dt;
    this.speed += (speed - this.speed) * (1 - Math.exp(-dt * (this.state === 'breach' ? 1 : 0.6)));
    let nx = this.x + Math.sin(this.yaw) * this.speed * dt;
    let nz = this.z + Math.cos(this.yaw) * this.speed * dt;
    // never into water that is too shallow: turn in place, to the deepest way
    if (this.water(ctx, nx, nz) < SHOAL) {
      let bestA = this.yaw + Math.PI;
      let bestW = -1e9;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        const w = this.water(ctx, this.x + Math.sin(a) * 30, this.z + Math.cos(a) * 30);
        if (w > bestW) {
          bestW = w;
          bestA = a;
        }
      }
      this.heading = bestA;
      this.steerTo = bestA;
      this.yaw += clamp(wrap(bestA - this.yaw), -0.6, 0.6) * Math.min(1, dt * 2);
      this.speed *= 0.5;
      nx = this.x;
      nz = this.z;
    }
    this.x = nx;
    this.z = nz;
  }

  // ── What the body does at the water ─────────────────────────────────────────
  detect(ctx) {
    if (!ctx.emit) return;
    const st = this.state;
    // a blow when the blowhole comes up out of the water in a roll or on the way up
    if (!this.blown && ((st === 'travel' && this.sub === 'arc') || st === 'rise' || (st === 'dive' && this.trackT < this.track.dur * this.trackScale * 0.4))) {
      const b = this.blowhole();
      if (b.y > ctx.surface(b.x, b.z) - 0.03) {
        this.blown = true;
        this.breathe(ctx);
      }
    }
    if (st === 'dive' && this.style === 'fluke' && !this.flukeShown) {
      const p = this.world(this.shape.fluke, { x: 0, y: 0, z: 0 });
      if (p.y > ctx.surface(p.x, p.z) + 0.5) {
        this.flukeShown = true;
        this.emit(ctx, 'fluke', p);
      }
    }
    if (st === 'breach') this.detectBreach(ctx);
  }

  // The head coming out and the body coming down.
  detectBreach(ctx) {
    const sh = this.shape;
    const mid = { x: sh.pos[ANCHOR * 3], y: sh.pos[ANCHOR * 3 + 1], z: sh.pos[ANCHOR * 3 + 2] };
    const pts = [sh.nose, mid, sh.fluke];
    const mass = bulk(this.length);
    const w = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 3; i++) {
      this.world(pts[i], w);
      const sy = ctx.surface(w.x, w.z);
      const above = w.y > sy ? 1 : -1;
      const was = this.crossed[i];
      this.crossed[i] = above;
      if (was === 0 || was === above) continue;
      const size = clamp(mass * [0.45, 1, 0.35][i], 0.05, 1.6);
      const p = { x: w.x, y: sy, z: w.z };
      if (above === 1) {
        if (i === 0) this.emit(ctx, 'breach', p, { size: clamp(mass, 0.2, 1.5) });
        else if (i === 1) this.emit(ctx, 'splash', p, { size: size * 0.15 });
      } else this.emit(ctx, 'splash', p, { size });
    }
  }
}
