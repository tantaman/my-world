// Rain on the windshield, drawn in the lens pass (post/pipeline.js) over
// whatever is seen through the glass (anything nearer than GLASS_DEPTH is
// the cabin, and is left dry).
//
// Drops land at random all the time it rains, in three sizes, each in a cell
// of a grid on the glass (one drop at most to a cell, landing again every
// few seconds); a drop is there if it landed after the wipers last crossed
// its place. Each is a little lens: it shows the scene behind it upside
// down and blurred, so at night a drop is dark until a light is behind it,
// and then it holds a tiny bright copy of the light, and its rim catches
// the glare. At speed the wind pushes the bigger drops up the glass.
//
// The wipers: two blades sweeping up from the bottom of the glass and back,
// off, intermittent, on or fast (car/wipers on the CPU sets when each sweep
// began). For each pixel, the last time a blade crossed it is worked out
// from the sweep's shape, so clearing costs nothing to remember. The blades
// themselves are dark bars, smeared by their speed.
import { Vector2 } from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, float, floor, fract, hash, length, smoothstep, max, min, mix, step, clamp, atan, acos, abs,
  screenSize, select, PI, sqrt, cos,
} from 'three/tsl';
import { weatherUniforms } from '../sky/weather.js';

export const WIPERS = {
  sweep: [1.15, 0.78],      // seconds a sweep (up and back) takes: on, fast
  pause: 3.5,               // seconds between sweeps when intermittent
  angle: 1.95,              // radians a blade sweeps through
  // Each blade: its pivot (in units of the picture's height, from the
  // picture's bottom middle; x right, y up) and its reach.
  blades: [
    { pivot: [-0.62, 0.28], inner: 0.14, outer: 0.8 },
    { pivot: [0.22, 0.26], inner: 0.14, outer: 0.74 },
  ],
  width: 0.012,             // the blade's width, in picture heights
};

const GLASS_DEPTH = 1.12;  // m: nearer than this is the cabin, and dry
const LAYERS = [
  { cell: 0.06, every: [2.5, 7], size: [0.12, 0.36], drift: 1.0 },
  { cell: 0.028, every: [1.5, 5], size: [0.1, 0.34], drift: 0.45 },
  { cell: 0.013, every: [1.0, 3.5], size: [0.12, 0.38], drift: 0.0 },
];

export function createWindshield({ viewZ, time }) {
  const u = {
    rain: weatherUniforms.rain,
    // The two most recent sweeps' start times (seconds), and how long a sweep takes.
    sweepA: uniform(-100),
    sweepB: uniform(-100),
    sweepT: uniform(1.15),
    speed: uniform(0),            // the car's, m/s
    look: uniform(new Vector2()), // the head turned (radians yaw, pitch): the glass moves the other way
    wetSince: uniform(-1000),     // when the glass first got wet
  };

  // A blade's angle at phase f (0..1) of a sweep: up and back, easing at the ends.
  const bladeAngle = (f) => float(WIPERS.angle).mul(float(1).sub(cos(f.mul(PI.mul(2))))).mul(0.5);

  // The last time a blade crossed a point at angle a (from its rest) and radius r of it.
  const lastWiped = Fn(([a, r, inner, outer]) => {
    const within = step(inner, r).mul(step(r, outer)).mul(step(0, a)).mul(step(a, WIPERS.angle));
    // The phases at which the blade's angle equals a: going up, and coming back.
    const fu = acos(clamp(float(1).sub(a.mul(2 / WIPERS.angle)), -1, 1)).div(PI.mul(2));
    const fd = float(1).sub(fu);
    const T = u.sweepT;
    const cands = [u.sweepA.add(fu.mul(T)), u.sweepA.add(fd.mul(T)), u.sweepB.add(fu.mul(T)), u.sweepB.add(fd.mul(T))];
    const best = float(-1000).toVar();
    for (const c of cands) best.assign(select(c.lessThanEqual(time), max(best, c), best));
    return select(within.greaterThan(0.5), best, float(-1000));
  });

  // (A plain function, not an Fn: it hands back several nodes, built inside the lens pass's Fn.)
  const at = (suv) => {
    const aspect = screenSize.x.div(screenSize.y);
    // On the glass: x right, y up, in picture heights from the bottom middle,
    // shifted as the head turns.
    const g = vec2(suv.x.sub(0.5).mul(aspect), float(1).sub(suv.y)).add(vec2(u.look.x.mul(-1.1), u.look.y.mul(1.1)));
    const onGlass = smoothstep(GLASS_DEPTH - 0.05, GLASS_DEPTH + 0.05, viewZ.negate());

    // When the wipers last crossed this point (the later of the two blades).
    const wiped = float(-1000).toVar();
    const blade = float(0).toVar();
    const nowF = clamp(time.sub(u.sweepA).div(u.sweepT), 0, 1);
    const nowA = select(time.sub(u.sweepA).lessThan(u.sweepT), bladeAngle(nowF), float(0));
    for (const b of WIPERS.blades) {
      const rel = g.sub(vec2(...b.pivot));
      const r = length(rel);
      // Angle up from the blade's rest (pointing right along the bottom).
      const a = atan(rel.y, rel.x);
      wiped.assign(max(wiped, lastWiped(a, r, float(b.inner), float(b.outer))));
      // The blade, now: a dark bar, wider when it moves fast.
      const moving = abs(nowA.sub(bladeAngle(clamp(time.sub(u.sweepA).sub(0.016).div(u.sweepT), 0, 1))));
      const w = float(WIPERS.width).add(moving.mul(r).mul(0.5));
      const off = abs(a.sub(nowA)).mul(r);
      blade.assign(max(blade, smoothstep(w, w.mul(0.4), off).mul(step(b.inner * 0.6, r)).mul(step(r, b.outer)).mul(smoothstep(-0.05, 0.02, a))));
    }

    const offset = vec2(0).toVar();
    const inDrop = float(0).toVar();
    const rim = float(0).toVar();
    const rain = u.rain;
    for (const L of LAYERS) {
      const q = g.div(L.cell);
      const cell = floor(q);
      const id = cell.x.mul(157.1).add(cell.y.mul(311.7)).add(L.cell * 9173);
      const every = mix(float(L.every[0]), float(L.every[1]), hash(id)).div(max(rain, 0.05));
      const phase = hash(id.add(3.7)).mul(every);
      const k = floor(time.add(phase).div(every));
      const landed = k.mul(every).sub(phase);
      const age = time.sub(landed);
      const kid = id.add(k.mul(7.13));
      const size = mix(float(L.size[0]), float(L.size[1]), hash(kid.add(1.1)).pow(2));
      // At speed, the wind pushes it up the glass.
      const push = age.mul(u.speed.div(30).pow(2)).mul(L.drift * 0.35).mul(smoothstep(0.2, 0.35, size));
      const centre = vec2(hash(kid.add(2.3)).mul(0.5).add(0.25), hash(kid.add(5.9)).mul(0.5).add(0.25).add(push));
      const f = fract(q).sub(centre);
      const dist = length(f).div(size);
      const there = step(wiped.add(0.05), landed).mul(step(landed, u.wetSince.add(1e5))).mul(step(u.wetSince, landed))
        .mul(step(hash(kid.add(8.8)), rain.mul(0.9).add(0.1))).mul(step(centre.y.add(size), 1.0));
      const inside = smoothstep(1.0, 0.85, dist).mul(there);
      // A lens: the view through it flipped and pulled in toward its middle.
      const bulge = sqrt(max(float(1).sub(dist.mul(dist)), 0));
      offset.addAssign(f.mul(L.cell).mul(-2.2).mul(bulge).mul(inside).div(vec2(aspect, -1)));
      inDrop.assign(max(inDrop, inside));
      rim.assign(max(rim, smoothstep(0.55, 0.95, dist).mul(inside)));
    }
    const wet = onGlass.mul(step(0.001, rain));
    return {
      offset: offset.mul(wet),
      blur: inDrop.mul(0.75).mul(wet),
      glint: rim.mul(0.9).mul(wet),
      shade: float(1).sub(blade.mul(onGlass).mul(0.92)),
    };
  };

  return {
    uniforms: u,
    at,
  };
}

// The wipers on the CPU: which setting, and when each sweep began.
export function createWipers(glass) {
  const MODES = ['off', 'intermittent', 'on', 'fast'];
  let mode = 0;
  let nextSweep = 0;
  const u = glass?.uniforms;
  return {
    get mode() { return MODES[mode]; },
    set(m) { mode = Math.max(0, MODES.indexOf(m)); },
    cycle() { mode = (mode + 1) % MODES.length; },
    // Begin a sweep at time t (e.g. for a still).
    sweepAt(t) {
      if (!u) return;
      u.sweepB.value = u.sweepA.value;
      u.sweepA.value = t;
    },
    update(t, sweeping) {
      if (!u) return false;
      const T = mode === 3 ? 1 : 0;
      u.sweepT.value = mode === 3 ? 0.78 : 1.15;
      if (mode === 0) return false;
      const gap = mode === 1 ? u.sweepT.value + 3.5 : u.sweepT.value + (T ? 0.05 : 0.15);
      if (t >= nextSweep) {
        u.sweepB.value = u.sweepA.value;
        u.sweepA.value = t;
        nextSweep = t + gap;
        sweeping?.();
        return true;
      }
      return false;
    },
  };
}
