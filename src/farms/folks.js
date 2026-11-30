// The people on a farm: the clerk at the stand, the farmer who drives the
// tractor, visitors strolling the yard and the lawn, the stallholders and the
// band at a festival, and whoever's sat on the wagon waiting for the hay ride.
//
// Each is a people/body.js Body (one skinned mesh), dressed for a farm: straw
// hats and plaid, aprons and boots. What each looks like is from the farm's
// seed, so everyone meets the same people. Nothing about them is saved.
//
//   makeFolk(role, seed)           -> { body, role, name, her }
//   sitDown(body, how)             sat on a seat ('tractor', 'bale', 'stool')
//   playing(body, instrument, t)   arms to an instrument, as it's played at time t
//   class Walker                   someone who strolls about a place, stops, turns to look
//   SAYS                           what each has to say, by role

import { Body, lookOf } from '../people/body.js';
import { mulberry32 } from '../noise.js';
import { lin } from '../render/rig.js';

const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];

// Who there is: names for the ones who say who they are.
const NAMES = {
  her: ['Marge', 'Dolores', 'Wanda', 'Beverly', 'Ruth', 'Patsy', 'Lorna', 'June'],
  him: ['Earl', 'Walt', 'Harlan', 'Dale', 'Gus', 'Cletus', 'Orville', 'Abe'],
};

export const SAYS = {
  clerk: ['Welcome! Baskets are by the door — pick what you like and bring it back here to weigh.', 'The Honeycrisps are in this week. Go on, have a look.', 'Hay ride’s leaving whenever you’re ready.', 'Fill a basket, then we’ll weigh it. Cider donut while you’re here?'],
  farmer: ['Hold on to your hat!', 'On your left, the apple orchard. Eight rows, planted by my granddad.', 'That’s the pumpkin patch coming up. Pick yourself a big one when we’re back.', 'Mind the ruts — she gets bumpy back here.', 'Peaches over there, strawberries yonder. Best in the county.', 'Round the back we go, and then home for cider.'],
  visitor: ['Have you tried the cider?', 'The apples here are the best I’ve had.', 'The kids love the hay ride.', 'Lovely day for it.', 'I could eat a whole pie.', 'Don’t miss the corn maze.', 'Is that a Honeycrisp? Oh, that’s a good one.'],
  kid: ['Look at my pumpkin!', 'Can I have another donut?', 'I got lost in the maze!', 'Are we going on the hay ride again?', 'I picked a strawberry!'],
  vendor: {
    cider: ['Hot cider and donuts! On the house today.', 'Fresh pressed this morning!'],
    caramel: ['Caramel apples, still warm!', 'Get one while they’re hot.'],
    pies: ['Apple, peach, and a berry one. All homemade.', 'Try the jam — made it myself.'],
    crafts: ['Pick a pumpkin and I’ll paint it for you!', 'Pumpkin painting, right here.'],
    toss: ['Ring a bottle and win a prize! Step right up.', 'Three rings for the price of nothing!'],
    bob: ['Hands behind your back — teeth only!', 'Bob for apples! Get your face wet!'],
  },
};

// What a person looks like on a farm: the village's way of dressing, in
// plaid and denim, and a straw hat or a cap.
const PLAID = [0xa83a2a, 0x3a5a8c, 0x5a7a3a, 0xc88a2a, 0x7a3a5a].map((h) => lin(h));
const DENIM = [0x3a4a6a, 0x4a5a7a, 0x34405a, 0x5a4a3a].map((h) => lin(h));

export function makeFolk(role, seed) {
  const rnd = mulberry32(seed >>> 0);
  const look = lookOf('village', rnd);
  const her = look.her;
  if (role === 'kid') {
    look.child = true;
    look.height = 0.62 + rnd() * 0.08;
    look.hat = 'none';
    look.dress = her ? look.dress : null;
  } else if (look.child) {
    look.child = false;
    look.height = 0.95 + rnd() * 0.1;
  }
  if (role === 'farmer') {
    look.her = false;
    look.dress = null;
    look.apron = false;
    look.hat = 'straw';
    look.hatColor = lin(0xd8c070);
    look.shirt = PLAID[0];
    look.legs = DENIM[0];
    look.beard = rnd() < 0.7;
    look.vest = null;
    look.height = 1;
    look.build = 1.1;
  } else if (role === 'clerk') {
    look.apron = true;
    look.dress = look.her ? look.dress : null;
    look.shirt = PLAID[1 + Math.floor(rnd() * 3)];
    look.hat = look.her ? 'none' : 'cap';
  } else if (role === 'vendor') {
    look.apron = true;
    look.shirt = pick(PLAID, rnd);
    look.legs = pick(DENIM, rnd);
  } else if (role === 'musician') {
    look.her = false;
    look.dress = null;
    look.hat = rnd() < 0.7 ? 'cowboy' : 'straw';
    look.hatColor = lin(rnd() < 0.5 ? 0x3a2a1c : 0xc8b490);
    look.shirt = pick(PLAID, rnd);
    look.legs = pick(DENIM, rnd);
    look.beard = rnd() < 0.6;
  }
  const body = new Body(look, Math.floor(rnd() * 1e9));
  return { body, role, name: pick(look.her ? NAMES.her : NAMES.him, rnd), her: !!look.her };
}

// Sat down: thighs forward, knees bent, hips lowered, hands where they go.
export function sitDown(body, how = 'bale') {
  for (const l of body.legs) {
    l.thigh.rotation.x = -1.45;
    l.shin.rotation.x = 1.5;
    l.foot.rotation.x = -0.1;
  }
  body.hips.position.y = body.hips.userData.rest.y - (how === 'stool' ? 0.1 : 0.04);
  const reach = how === 'tractor' ? -1.0 : -0.35;
  for (const a of body.arms) {
    a.arm.rotation.x = reach;
    a.arm.rotation.z = a.side * 0.1;
    a.fore.rotation.x = how === 'tractor' ? -0.5 : -0.9;
  }
  body.sitting = how;
}

// How high a seated person's hips are over where their feet would be, standing: so
// that it's their hips that are put on the seat.
export const hipsOf = (body) => body.hips.userData.rest.y;

// Arms to an instrument: 'banjo' (the left hand up the neck, the right
// strumming), 'fiddle' (the left up under the chin, the right drawing a bow),
// 'bass' (both hands on the neck and strings). t is seconds.
export function playing(body, instrument, t) {
  const [left, right] = body.arms[0].side < 0 ? [body.arms[0], body.arms[1]] : [body.arms[1], body.arms[0]];
  if (instrument === 'banjo') {
    left.arm.rotation.x = -1.15;
    left.arm.rotation.z = 0.2 * left.side;
    left.fore.rotation.x = -0.5;
    right.arm.rotation.x = -0.75;
    right.arm.rotation.z = 0.1 * right.side;
    right.fore.rotation.x = -1.2 + Math.sin(t * 8.4) * 0.25;
  } else if (instrument === 'fiddle') {
    left.arm.rotation.x = -1.5;
    left.arm.rotation.z = 0.4 * left.side;
    left.fore.rotation.x = -1.6;
    right.arm.rotation.x = -0.9 + Math.sin(t * 2.1) * 0.12;
    right.arm.rotation.z = -0.3 * right.side;
    right.fore.rotation.x = -0.9 - Math.sin(t * 4.2) * 0.45;
  } else {
    left.arm.rotation.x = -1.2;
    left.fore.rotation.x = -0.4;
    right.arm.rotation.x = -0.7;
    right.fore.rotation.x = -0.9 + Math.sin(t * 4.2) * 0.2;
  }
  // tapping a foot
  const tap = Math.max(0, Math.sin(t * 7.4));
  body.legs[0].shin.rotation.x = 0.05 + tap * 0.12;
  body.head.rotation.x = 0.1 + Math.sin(t * 3.7) * 0.03;
}

// ── Someone who strolls ─────────────────────────────────────────────────────
// Walks between spots about a place (a lawn, a yard), stops to stand and
// look about, and turns to the hiker who comes near, and greets them. The
// place is `spots()`: where it may go, in the farm's frame.
const WALK = [0.8, 1.15]; // m/s
const STOP = [3, 11]; // s stood about
const NOTICE = 7; // m: closer than this, they turn to look
const GREET = 3.4; // m: ...and closer than this, they wave and say something
const AGAIN = 60; // s before they greet you again

export class Walker {
  constructor(folk, spot, rnd, spots) {
    this.folk = folk;
    this.rnd = rnd;
    this.spots = spots;
    this.x = spot.x;
    this.z = spot.z;
    this.yaw = rnd() * Math.PI * 2; // in the farm's frame: where they face
    this.to = null;
    this.wait = rnd() * STOP[1];
    this.speed = 0;
    this.pace = WALK[0] + rnd() * (WALK[1] - WALK[0]);
    this.greeted = -Infinity;
    this.t = 0;
  }

  // dt s; near: { x, z } the hiker in the farm's frame, or null
  update(dt, near) {
    this.t += dt;
    let speed = 0;
    let look = null;
    const d = near ? Math.hypot(near.x - this.x, near.z - this.z) : Infinity;
    if (d < NOTICE) {
      // turn to the hiker, and stand
      const want = Math.atan2(near.x - this.x, near.z - this.z);
      let turn = want - this.yaw;
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      this.yaw += turn * Math.min(1, dt * 3);
      look = 0;
    } else if (this.to) {
      const dx = this.to.x - this.x;
      const dz = this.to.z - this.z;
      const l = Math.hypot(dx, dz);
      if (l < 0.4) {
        this.to = null;
        this.wait = STOP[0] + this.rnd() * (STOP[1] - STOP[0]);
      } else {
        const want = Math.atan2(dx, dz);
        let turn = want - this.yaw;
        while (turn > Math.PI) turn -= 2 * Math.PI;
        while (turn < -Math.PI) turn += 2 * Math.PI;
        this.yaw += turn * Math.min(1, dt * 4);
        speed = this.pace;
        this.x += Math.sin(this.yaw) * speed * dt;
        this.z += Math.cos(this.yaw) * speed * dt;
      }
    } else {
      this.wait -= dt;
      if (this.wait <= 0) this.to = this.spots();
    }
    this.speed = speed;
    this.folk.body.pose(dt, speed, look);
    // a greeting, if they'd give one
    if (d < GREET && this.t - this.greeted > AGAIN) {
      this.greeted = this.t;
      this.folk.body.waving = 1.8;
      return true;
    }
    return false;
  }
}
