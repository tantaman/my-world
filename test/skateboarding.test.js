// Skateboarding: the physics of rolling on the tarmac, on ground made up for
// the purpose, and the judging and naming of what you did in the air.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Skater, PUSH, JETS, JETS_CARVE, TURN, rolls, setsOff } from '../src/skateboarding/skater.js';
import { Pose } from '../src/skateboarding/pose.js';
import { bail, nameOf, score, counts, LAND } from '../src/skateboarding/tricks.js';
import { Session, LINE } from '../src/skateboarding/session.js';

// Tarmac everywhere, falling away to +z at `slope` (rise over run), unless
// told otherwise: `surface(x, z)`, `height(x, z, reach)`, `hit(...)`.
const ground = ({ slope = 0, surface = () => 'tarmac', height = null, hit = () => false } = {}) => ({
  at(x, z, reach, out) {
    out.y = height ? height(x, z, reach) : -slope * z;
    out.surface = surface(x, z);
    out.what = out.surface === 'ground' ? 'the grass' : '';
    out.water = 0;
    return out;
  },
  hit,
});
const idle = { push: false, brake: 0, steer: 0, crouch: false, pop: false, flip: 0, shove: false, jets: 0 };
// Ride for `secs`, with controls that can change as it goes; what happened.
function ride(sk, secs, ctl = () => idle, dt = 1 / 60) {
  const events = [];
  for (const e of ['push', 'takeoff', 'land', 'touch', 'crash', 'up', 'off', 'brush']) sk.on(e, (...a) => events.push([e, ...a]));
  for (let t = 0; t < secs; t += dt) sk.step(dt, { ...idle, ...ctl(t, sk) });
  return events;
}
const named = (events, e) => events.filter((x) => x[0] === e);
// An ollie at speed v, with `air(t)` the controls once in the air (t: s since the pop).
function ollie(air = () => ({}), v = 4, extra = {}) {
  const sk = new Skater(ground(extra));
  sk.start(0, 0, 0, v);
  const events = ride(sk, 2.5, (t) => (t < 1 / 60 ? { pop: true } : air(t - 1 / 60)));
  return { sk, events, land: named(events, 'land')[0]?.[1], crash: named(events, 'crash')[0] };
}

test('pushing gets you going on the flat, to about a run and no faster; let go, and you roll on a long way', () => {
  const sk = new Skater(ground());
  sk.start(0, 0, 0);
  const events = ride(sk, 12, () => ({ push: true }));
  assert.ok(sk.v > 4 && sk.v <= PUSH.top, `pushing on (${sk.v.toFixed(2)} m/s)`);
  assert.ok(named(events, 'push').length > 10, `a foot down for each push (${named(events, 'push').length})`);
  const from = sk.z;
  ride(sk, 60);
  assert.equal(sk.v, 0, 'you roll to a stop in the end');
  assert.ok(sk.z - from > 30, `but a good way first (${(sk.z - from).toFixed(0)} m)`);
  assert.equal(sk.pushing, false, 'both feet back on the board');
});

test('down a hill you pick up speed, faster crouched, and the air holds you to something sensible', () => {
  const sk = new Skater(ground({ slope: 0.1 }));
  sk.start(0, 0, 0, 1);
  ride(sk, 60);
  const top = sk.v;
  assert.ok(top > 9 && top < 14, `down a road as steep as a road gets (${(top * 3.6).toFixed(0)} km/h)`);
  ride(sk, 40, () => ({ crouch: true }));
  assert.ok(sk.v > top + 2, `crouched, faster (${(sk.v * 3.6).toFixed(0)} km/h)`);
  assert.ok(sk.grounded && Math.abs(sk.y + 0.1 * sk.z) < 0.01, 'and on the ground all the way');
  // pointed up it, you slow, stop, and roll back down backwards: fakie
  const up = new Skater(ground({ slope: 0.1 }));
  up.start(0, 0, Math.PI, 3);
  ride(up, 6);
  assert.ok(up.fakie, 'rolling back down it, you ride fakie');
  assert.ok(up.vz > 0.5, 'down the hill');
});

test('the jets on your back push you on past any hill, faster crouched, and the foot comes back on the board', () => {
  const sk = new Skater(ground());
  sk.start(0, 0, 0);
  ride(sk, 40, () => ({ push: true, jets: 1 }));
  const standing = sk.v;
  assert.ok(standing > 3 * PUSH.top, `standing up, far past what a foot can do (${(standing * 3.6).toFixed(0)} km/h, where a push does ${(PUSH.top * 3.6).toFixed(0)})`);
  assert.equal(sk.pushing, false, 'and the foot back on the board: there is nothing it could add');
  assert.equal(sk.jets, 1, 'the jets full on');
  ride(sk, 40, () => ({ push: true, jets: 1, crouch: true }));
  assert.ok(sk.v > standing + 5, `crouched down out of the wind, faster still (${(sk.v * 3.6).toFixed(0)} km/h)`);
  assert.ok(sk.v < 40, `though the air still holds them to something (${(sk.v * 3.6).toFixed(0)} km/h)`);
  assert.ok(sk.grounded && sk.down < 0, 'and the wheels on the ground the whole way');
  // let go, and the air has it off you again
  ride(sk, 30);
  assert.equal(sk.jets, 0, 'let go, and nothing is pushing you');
  assert.ok(sk.v < standing / 2, `the air taking most of it back (${(sk.v * 3.6).toFixed(0)} km/h)`);
});

test('the jets push the way the board goes: round a carve, and never fakie', () => {
  const sk = new Skater(ground());
  sk.start(0, 0, 0, 2);
  ride(sk, 1, () => ({ push: true, jets: 1, steer: 1 }));
  assert.ok(sk.heading < -0.5, `carving under them turns you round (${sk.heading.toFixed(2)} rad)`);
  assert.ok(Math.abs(Math.hypot(sk.vx, sk.vz) - sk.v) < 1e-9, 'and you go where the board points, as ever');
  // rolling backwards, the jets on your back turn you round first, as a kick does
  const back = new Skater(ground());
  back.start(0, 0, 0, 2);
  back.face = Math.PI;
  assert.ok(back.fakie, 'riding fakie');
  ride(back, 1, () => ({ push: true, jets: 1 }));
  assert.equal(back.fakie, false, 'the jets turn you round to face the way you are going');
});

test('with the jets lit you carve far harder, swung out of the turn: round a bend at their speed the wheels alone would never hold', () => {
  const carve = (ctl) => {
    const sk = new Skater(ground());
    sk.start(0, 0, 0, 26); // 95 km/h, what the jets do standing up
    ride(sk, 1, () => ctl);
    return { sk, radius: (sk.v * sk.v) / Math.abs(sk.lateral) };
  };
  const wheels = carve({ steer: 1 });
  const jets = carve({ push: true, jets: 1, steer: 1 });
  assert.ok(wheels.radius > 75, `on the wheels alone, a wide sweep (${wheels.radius.toFixed(0)} m across the turn)`);
  assert.ok(jets.radius < 45, `with the jets, a road's bend (${jets.radius.toFixed(0)} m)`);
  assert.ok(Math.abs(jets.sk.lateral) > Math.abs(wheels.sk.lateral) + JETS_CARVE * 0.9, `that much harder (${jets.sk.lateral.toFixed(1)} m/s² round it, to ${wheels.sk.lateral.toFixed(1)})`);
  assert.ok(jets.sk.round < -0.9, `the jets pushing you round to the right their hardest (${jets.sk.round.toFixed(2)})`);
  assert.ok(jets.sk.v > 24 && jets.sk.grounded && jets.sk.down < 0, `still going at their speed, on the board (${(jets.sk.v * 3.6).toFixed(0)} km/h)`);
  assert.ok(Math.abs(Math.hypot(jets.sk.vx, jets.sk.vz) - jets.sk.v) < 1e-9, 'and going where the board points');
  // a gentle carve the wheels hold on their own: the jets push you only along
  const gentle = carve({ push: true, jets: 1, steer: 0.15 });
  assert.equal(gentle.sk.round, 0, 'a gentle carve, the wheels hold');
  // let go of them in the bend, and it's the wheels' grip alone again
  const after = jets.sk;
  ride(after, 0.5, () => ({ steer: 1 }));
  assert.equal(after.round, 0);
  assert.ok(Math.abs(after.lateral) < Math.abs(wheels.sk.lateral) + 1, `let go, and you run wide (${after.lateral.toFixed(1)} m/s²)`);
});

test('carving with the jets, the shoulders twist round into the turn and they push you round it', () => {
  const sk = new Skater(ground());
  sk.start(0, 0, 0, 20);
  const pose = new Pose({ object: new THREE.Group(), turn: new THREE.Group() });
  const go = (secs, ctl = {}) => {
    for (let t = 0; t < secs; t += 1 / 60) {
      sk.step(1 / 60, { ...idle, ...ctl });
      pose.update(1 / 60, sk);
    }
  };
  // which way round from along the board the jets push you (+ to the left)
  const swung = () => {
    const a = pose.along;
    const t = pose.toward;
    assert.ok(Math.abs(Math.hypot(t.x, t.y, t.z) - 1) < 1e-6, 'a way, not a speed');
    return Math.atan2(a.z * t.x - a.x * t.z, a.x * t.x + a.z * t.z);
  };
  go(1, { push: true, jets: 1 });
  assert.ok(Math.abs(swung()) < 0.01, `straight along, the jets point straight back (${swung().toFixed(3)} rad)`);
  go(1, { push: true, jets: 1, steer: 1 });
  assert.ok(swung() < -0.4, `carving right, they push you round to the right (${swung().toFixed(2)} rad)`);
  assert.ok(pose.stance.twist < -0.4 && Math.abs(pose.stance.twist - swung()) < 0.05, `the shoulders twisted round with them, for them to point that way (${pose.stance.twist.toFixed(2)} rad)`);
  assert.ok(pose.lean < -0.7, `leaning right over into it, further than on the wheels alone (${pose.lean.toFixed(2)} rad)`);
  go(1, { push: true, jets: 1, steer: -1 });
  assert.ok(swung() > 0.4 && pose.stance.twist > 0.4, `and the other way, to the left (${swung().toFixed(2)} rad)`);
  go(1);
  assert.ok(Math.abs(swung()) < 0.01, 'let go of them, and back along the board');
});

test('the jets burn on in the air, carrying you a little further over a gap', () => {
  const gap = (jets) => {
    const sk = new Skater(ground());
    sk.start(0, 0, 0, 20);
    let from = 0;
    let to = 0;
    sk.on('takeoff', () => (from = sk.z));
    sk.on('land', () => (to = to || sk.z));
    const events = ride(sk, 3, (t) => (t < 1 / 60 ? { pop: true, jets } : { jets }));
    assert.deepEqual(named(events, 'crash'), [], 'landed it');
    return to - from;
  };
  const off = gap(0);
  const held = gap(1);
  assert.ok(off > 10, `an ollie at that speed goes a long way anyway (${off.toFixed(1)} m)`);
  assert.ok(held > off + 0.5, `and further with them held (${held.toFixed(1)} m, at ${JETS} m/s²)`);
});

test('with the jets pushing you square up across the board, and it says which way it goes along the ground for them to point back along', () => {
  const sk = new Skater(ground({ slope: 0.1 }));
  sk.start(0, 0, 0, 2); // down the hill
  const pose = new Pose({ object: new THREE.Group(), turn: new THREE.Group() });
  const go = (secs, ctl = {}) => {
    for (let t = 0; t < secs; t += 1 / 60) {
      sk.step(1 / 60, { ...idle, ...ctl });
      pose.update(1 / 60, sk);
    }
  };
  go(1);
  const riding = pose.stance.twist;
  assert.ok(riding > 0.3, `riding, the shoulders turned round toward the nose (${riding.toFixed(2)} rad)`);
  go(1, { push: true, jets: 1 });
  assert.ok(Math.abs(pose.stance.twist) < 0.01, `squared up across the board while the jets push (${pose.stance.twist.toFixed(3)} rad)`);
  const a = pose.along;
  assert.ok(Math.abs(Math.hypot(a.x, a.y, a.z) - 1) < 1e-9, 'a way, not a speed');
  assert.ok(a.z > 0.99 && Math.abs(a.y + 0.1 / Math.hypot(1, 0.1)) < 0.005, `down the hill, tipped with it (${a.x.toFixed(3)}, ${a.y.toFixed(3)}, ${a.z.toFixed(3)})`);
  go(1);
  assert.ok(Math.abs(pose.stance.twist - riding) < 0.01, 'and turned back round once they let go');
});

test('steering carves you round; braking drags a foot, or slides the board out at speed', () => {
  const sk = new Skater(ground());
  sk.start(0, 0, 0, 6);
  ride(sk, 1, () => ({ steer: 1 }));
  assert.ok(sk.heading < -0.5, `steering right turns you right (${sk.heading.toFixed(2)})`);
  assert.ok(sk.v > 5, 'and carving keeps your speed');
  const fast = new Skater(ground());
  fast.start(0, 0, 0, 9);
  let slid = 0;
  ride(fast, 4, (t, s) => {
    slid = Math.max(slid, s.slide);
    return { brake: 1 };
  });
  assert.ok(slid > 0.6, `at speed, a powerslide (${slid.toFixed(2)})`);
  assert.equal(fast.v, 0, 'to a stop');
  assert.ok(fast.z < 12, `and quickly (${fast.z.toFixed(1)} m)`);
  const slow = new Skater(ground());
  slow.start(0, 0, 0, 2.5);
  let dragged = false;
  ride(slow, 0.5, (t, s) => {
    dragged ||= s.dragging && s.slide < 0.3;
    return { brake: 1 };
  });
  assert.ok(dragged, 'slowly, a foot dragged');
  const still = new Skater(ground());
  still.start(0, 0, 0);
  ride(still, 0.5, () => ({ steer: -1 }));
  assert.ok(still.yaw > 0.5 && still.v === 0, 'at a standstill, kicked round where you are');
});

test('crouch into a carve and you put a hand down on the tarmac: a hard carve, much tighter, the glove scrubbing a little speed', () => {
  const pose = new Pose({ object: new THREE.Group(), turn: new THREE.Group() });
  const carve = (ctl, p = null) => {
    const sk = new Skater(ground());
    sk.start(0, 0, 0, 11); // 40 km/h
    for (let t = 0; t < 1; t += 1 / 60) {
      sk.step(1 / 60, { ...idle, ...ctl });
      if (p) p.update(1 / 60, sk);
    }
    return { sk, radius: (sk.v * sk.v) / Math.abs(sk.lateral) };
  };
  const standing = carve({ steer: 1 });
  const hard = carve({ steer: 1, crouch: true }, pose);
  assert.equal(standing.sk.hand, 0, 'standing up, both hands up');
  assert.ok(hard.sk.hand < -0.9, `crouched, a hand down on the inside of a right turn (${hard.sk.hand.toFixed(2)})`);
  assert.ok(Math.abs(hard.sk.lateral) > TURN.hard * 0.95, `as hard as the wheels will hold (${hard.sk.lateral.toFixed(1)} m/s², to ${standing.sk.lateral.toFixed(1)} standing)`);
  assert.ok(hard.radius < standing.radius * 0.6, `a much tighter line (${hard.radius.toFixed(0)} m round, to ${standing.radius.toFixed(0)})`);
  assert.ok(hard.sk.v < standing.sk.v && hard.sk.v > standing.sk.v - 1.5, `the glove scrubbing a little speed (${hard.sk.v.toFixed(2)} m/s, to ${standing.sk.v.toFixed(2)})`);
  assert.ok(Math.abs(Math.hypot(hard.sk.vx, hard.sk.vz) - hard.sk.v) < 1e-9 && hard.sk.down < 0, 'and still on the board, going where it points');
  assert.ok(pose.stance.reach > 0.8, `reaching down to the tarmac (${pose.stance.reach.toFixed(2)})`);
  assert.ok(pose.lean < -0.7, `leaning right over into it (${pose.lean.toFixed(2)} rad)`);
  // a gentle carve crouched, or a tuck straight down the road: no hand
  assert.equal(carve({ steer: 0.3, crouch: true }).sk.hand, 0, 'a gentle carve the wheels hold anyway');
  assert.equal(carve({ crouch: true }).sk.hand, 0, 'tucked, going straight');
  // let go of the crouch, and it's the standing carve again
  ride(hard.sk, 0.5, () => ({ steer: 1 }));
  assert.equal(hard.sk.hand, 0);
  assert.ok(Math.abs(hard.sk.lateral) < TURN.carve + 0.5, `up again, the wheels' standing grip (${hard.sk.lateral.toFixed(1)} m/s²)`);
});

test('an ollie pops you up off the ground and back down on the board', () => {
  const { sk, events, land } = ollie();
  const air = named(events, 'takeoff');
  assert.equal(air[0][1], true, 'popped');
  assert.ok(land, 'landed');
  assert.equal(land.name, 'ollie');
  assert.ok(land.points > 0);
  assert.ok(land.air.time > 0.5 && land.air.time < 0.9, `in the air a moment (${land.air.time.toFixed(2)} s)`);
  assert.ok(sk.grounded && sk.v > 3, 'and rolling on');
});

test('in the air the board flips, turns under you, and you turn with it; let go and it finishes', () => {
  const kick = ollie((t) => ({ flip: t < 0.05 ? 1 : 0 }));
  assert.equal(kick.land?.name, 'kickflip', 'a tap of W: a kickflip');
  const heel = ollie((t) => ({ flip: t < 0.05 ? -1 : 0 }));
  assert.equal(heel.land?.name, 'heelflip', 'of S: a heelflip');
  const shove = ollie((t) => ({ shove: t < 0.05 }));
  assert.equal(shove.land?.name, 'pop shove-it', 'shift: the board half way round under you');
  const tre = ollie((t) => ({ flip: t < 0.05 ? 1 : 0, shove: t < 0.35 }));
  assert.equal(tre.land?.name, '360 flip', 'a flip and a whole turn under you: a 360 flip');
  const fs = ollie((t) => ({ steer: t < 0.22 ? -1 : 0 }));
  assert.equal(fs.land?.name, 'frontside 180');
  assert.ok(fs.land.fakie && fs.sk.fakie, 'and you roll away fakie');
  assert.ok(fs.land.points > kick.land.points / 2);
  // held all the way down, the board is still flipping as you land
  const held = ollie(() => ({ flip: 1 }));
  assert.ok(held.crash, 'held too long: you bail');
  assert.match(held.crash[1], /edge|wheels up/);
});

test('keys held as you leave the ground do nothing in the air until pressed again', () => {
  const sk = new Skater(ground());
  sk.start(0, 0, 0, 4);
  const events = ride(sk, 2.5, (t) => ({ pop: t < 1 / 60, push: true, steer: 1 }));
  const land = named(events, 'land')[0]?.[1];
  assert.ok(land, 'landed');
  assert.equal(land.name, 'ollie', 'no kickflip from the push, no spin from the carve');
});

test('off the hard stuff the wheels dig in: step off slowly, thrown off fast', () => {
  const grass = (x, z) => (z > 3 ? 'ground' : 'tarmac');
  const slow = new Skater(ground({ surface: grass }));
  slow.start(0, 0, 0, 2);
  const a = ride(slow, 3);
  assert.equal(named(a, 'off')[0]?.[1], 'the grass', 'slowly: off, and run it out');
  assert.equal(named(a, 'crash').length, 0);
  const fast = new Skater(ground({ surface: grass }));
  fast.start(0, 0, 0, 6);
  const b = ride(fast, 1);
  assert.match(named(b, 'crash')[0]?.[1] || '', /into the grass/, 'fast: thrown');
  assert.ok(fast.loose, 'the board shoots off on its own');
  ride(fast, 6);
  assert.equal(fast.down, -1, 'and a moment later you are up');
  assert.equal(fast.loose, null, 'with the board back');
  // gravel rolls, badly, and a stone in it can throw you
  assert.ok(rolls('gravel') && !setsOff('gravel') && setsOff('tarmac') && !rolls('ground'));
  const gravel = new Skater(ground({ surface: () => 'gravel' }), { rnd: () => 0 });
  gravel.start(0, 0, 0, 6);
  assert.match(named(ride(gravel, 1), 'crash')[0]?.[1] || '', /stone/, 'a stone stops the wheels');
});

test('into something solid: glance off it slowly, bail into it fast', () => {
  // a wall along z = 5, standing well over the wheels
  const wall = (x, y, z, r, out) => {
    if (z + r < 5) return false;
    out.nx = 0;
    out.nz = -1;
    out.depth = z + r - 5;
    out.what = 'a wall';
    return true;
  };
  const fast = new Skater(ground({ hit: wall }));
  fast.start(0, 0, 0, 6);
  assert.match(named(ride(fast, 2), 'crash')[0]?.[1] || '', /into a wall/);
  const slow = new Skater(ground({ hit: wall }));
  slow.start(0, 0, 0.2, 2);
  const e = ride(slow, 3);
  assert.equal(named(e, 'crash').length, 0, 'slowly, no bail');
  assert.ok(slow.z <= 4.71 && slow.x > 0.5, 'glancing along it');
});

test('roll off a ledge and drop to the ground; a step up stops the wheels, so ollie up it', () => {
  // a slab 0.4 m high from z = 0 to 5
  const slab = (x, z, reach) => (z >= -2 && z < 5 && reach >= 0.4 ? 0.4 : 0);
  const sk = new Skater(ground({ height: slab }));
  sk.start(0, 0, 0, 5);
  const e = ride(sk, 3);
  assert.equal(named(e, 'crash').length, 0, 'off the end of it and down');
  assert.ok(sk.grounded && sk.y === 0 && sk.z > 7, 'rolling on beyond it');
  // the land rising in a step in front of you
  const step = (x, z) => (z > 3 ? 0.3 : 0);
  const blocked = new Skater(ground({ height: step }));
  blocked.start(0, 0, 0, 2);
  ride(blocked, 2);
  assert.ok(blocked.z < 3 && blocked.v === 0, 'stopped at the step');
  const thrown = new Skater(ground({ height: step }));
  thrown.start(0, 0, 0, 6);
  assert.ok(named(ride(thrown, 2), 'crash').length, 'too fast into it: thrown');
  const up = new Skater(ground({ height: step }));
  up.start(0, 1, 0, 4);
  ride(up, 2, (t) => ({ pop: t < 1 / 60 }));
  assert.ok(up.grounded && Math.abs(up.y - 0.3) < 1e-6 && up.down < 0, 'ollied up onto it');
});

test('a bump or a dip in the road is rolled over: you stay on the board, whatever you do with the keys', () => {
  const hump = (h, z0, len) => (x, z) => (z >= z0 && z < z0 + len ? h : 0);
  const dip = (h, z0, len) => (x, z) => (z >= z0 && z < z0 + len ? -h : 0);
  const weave = (t) => ({ steer: Math.sin(t * 14) > 0 ? 1 : -1, push: true, crouch: Math.sin(t * 9) > 0 });
  for (const [what, height] of [['a hump', hump(0.06, 20, 0.3)], ['a hump with a drop after', hump(0.09, 20, 1.2)], ['a dip', dip(0.05, 20, 0.5)], ['a seam', hump(0.2, 20, 100)]]) {
    for (const v of [4, 7, 10]) {
      const sk = new Skater(ground({ height, surface: () => 'tarmac' }));
      // (the ground says a seam is something to roll up, as a road's does)
      const g = sk.ground.at;
      sk.ground.at = (x, z, reach, out) => {
        g(x, z, reach, out);
        out.seam = 0.3;
        return out;
      };
      sk.start(0, 0, 0, v);
      // steering, pushing and crouching all the way over it, as someone staying on a road would
      const e = ride(sk, 20 / v + 1.5, (t) => (Math.abs(sk.z - 20) < 4 ? weave(t) : {}));
      assert.equal(named(e, 'crash').length, 0, `${what} at ${v} m/s: no bail (${named(e, 'crash')[0]?.[1]})`);
      assert.ok(sk.grounded && sk.down < 0 && sk.z > 20, `${what} at ${v} m/s: rolling on`);
    }
  }
});

test('a hop that is no air takes no tricks, but a real air still does', () => {
  // off a 0.4 m ledge: an air, with a spin allowed in it once it's long enough
  const ledge = (x, z) => (z < 2 ? 0.4 : 0);
  const sk = new Skater(ground({ height: ledge }));
  sk.start(0, 0, 0, 5);
  let spun = 0;
  ride(sk, 1.5, () => {
    spun = Math.max(spun, Math.abs(sk.air.spin));
    return { steer: sk.grounded ? 0 : 1 };
  });
  assert.ok(spun > 0.5, `a drop is long enough to turn in (${spun.toFixed(2)} rad)`);
});

test('what a trick is called and what it is worth', () => {
  const air = (o) => ({ time: 0.6, height: 0.5, spin: 0, flip: 0, shove: 0, popped: true, fakie: false, ...o });
  const T = Math.PI * 2;
  assert.equal(nameOf(air()), 'ollie');
  assert.equal(nameOf(air({ flip: T })), 'kickflip');
  assert.equal(nameOf(air({ flip: -2 * T })), 'double heelflip');
  assert.equal(nameOf(air({ flip: T, shove: Math.PI })), 'varial kickflip');
  assert.equal(nameOf(air({ flip: T, shove: -T })), '360 flip');
  assert.equal(nameOf(air({ flip: -T, shove: T })), 'laser flip');
  assert.equal(nameOf(air({ shove: T })), '360 shove-it');
  assert.equal(nameOf(air({ spin: -Math.PI, flip: T })), 'backside 180 kickflip');
  assert.equal(nameOf(air({ spin: 2 * Math.PI })), 'frontside 360');
  assert.equal(nameOf(air({ fakie: true, flip: -T })), 'fakie heelflip');
  assert.equal(nameOf(air({ popped: false, time: 1 })), 'big drop');
  assert.equal(nameOf(air({ popped: false, time: 0.2, height: 0.1 })), '');
  assert.equal(counts(air({ popped: false, time: 0.2, height: 0.1 })), false, 'a hop off a kerb is not an air');
  assert.ok(score(air({ flip: T })) > score(air()), 'a kickflip is worth more than an ollie');
  assert.ok(score(air({ flip: T, shove: T })) > score(air({ flip: T })), 'a 360 flip more again');
  assert.ok(score(air(), { fakie: true }) > score(air()), 'rolling away fakie, a little more');
  const clean = { skew: 0, roll: 0, shove: 0, impact: 2 };
  assert.equal(bail(clean), null);
  assert.equal(bail({ ...clean, roll: T }), null, 'a whole flip comes down wheels down');
  assert.equal(bail({ ...clean, shove: Math.PI }), null, 'half a turn under you comes down along you');
  assert.match(bail({ ...clean, roll: Math.PI }), /wheels up/);
  assert.match(bail({ ...clean, roll: 1.2 }), /edge/);
  assert.match(bail({ ...clean, shove: Math.PI / 2 }), /across/);
  assert.match(bail({ ...clean, skew: LAND.skew + 0.1 }), /sideways/);
  assert.match(bail({ ...clean, impact: LAND.impact + 1 }), /too hard/);
});

test('a line: tricks one after another, banked once you have rolled on a while, lost if you bail', () => {
  const s = new Session();
  s.landed('ollie', 50);
  s.landed('kickflip', 200);
  assert.equal(s.pending, 500, 'times how many');
  assert.equal(s.update(LINE / 2, 0, 1, 4, true), 0);
  assert.equal(s.update(LINE, 0, 2, 4, true), 500, 'banked');
  assert.equal(s.points, 500);
  s.landed('pop shove-it', 100);
  assert.equal(s.bail(), 100, 'lost');
  assert.equal(s.points, 500);
  assert.equal(s.best.name, 'kickflip');
  assert.equal(s.distance, 2);
});
