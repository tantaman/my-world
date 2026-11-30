// What a farm's animals look like and how they move: cows and goats, which
// are made of the wildlife's four-legged skeleton and gaits (wildlife/
// quadruped.js, as the mounts' horse is: proportions, and the parts hung on
// the bones), and hens and a rooster, which have a small rig of their own:
// body, neck and head, tail, two wings and two legs.
//
// Each is ONE skinned mesh built from primitives with colour baked into the
// vertices, like the wildlife. A body is handed what its brain says each frame
// (wander.js) and works out its bones:
//
//   const body = new CowBody(seed, coat)       also GoatBody(seed, coat, kid), ChickenBody(seed, kind, coat)
//   body.mesh                  add it to the scene
//   body.pose(dt, s)           s = { x, z, yaw (world), speed, turn, graze, alert, look,
//                                peck, flap, ground(x, z) }
//   body.dispose()
//   body.onStep                set by whoever wants to hear a hoof: (x, y, z) when one lands

import * as THREE from 'three';
import { RigBuilder, lin, at, along, ellipsoid, stick, cone, disposeAnimal } from '../render/rig.js';
import { quadSkeleton, Quad } from '../wildlife/quadruped.js';
import { torso, legs, hooves, tail, eyes, ears, neck, mix } from '../wildlife/mammals.js';
import { lerp, smoothstep } from '../noise.js';

const ss = THREE.MathUtils.smoothstep;
const _v = new THREE.Vector3();

// A soft blotch pattern (0..1) from where a vertex is, for patched coats.
const blotch = (w, k, a, b, c) => Math.sin(w.x * k + a) * 0.5 + Math.sin(w.y * k * 0.8 + w.z * k * 0.6 + b) * 0.35 + Math.sin(w.z * k * 0.7 - w.x * k * 0.5 + c) * 0.35;

// ── Proportions (see the deer in wildlife/mammals.js for what each is) ──────
const COW = {
  hipH: 1.25, shoulderH: 1.3, bodyLen: 1.3, hipW: 0.2, shW: 0.19,
  hindU: 0.6, hindL: 0.72, foreU: 0.58, foreL: 0.72,
  neck: { y: 0.12, z: 0.14, len: 0.62, angle: 1.05 },
  tail: { y: 0.3, z: -0.1, len: 1.0, segs: 3, rest: -1.35, upAngle: 0.6, curl: 0.04, swish: 0.28, swishRate: 1.7, runLift: 0.5, flutter: 0.1 },
  ears: { x: 0.15, y: 0.09, z: -0.07, back: 0.05, droop: 0.9, runBack: 0.15, alertFwd: 0.25 },
  trotAt: 1.4, runAt: 99, run: 'trot', gaitRef: { walk: 0.9, trot: 2.4, gallop: 6 },
  neckGraze: 1.05, headGraze: -0.55, grazePitch: 0.1, neckAlert: 0.1, headRest: 0.8, nod: 0.05,
};
const GOAT = {
  hipH: 0.62, shoulderH: 0.64, bodyLen: 0.6, hipW: 0.075, shW: 0.075,
  hindU: 0.3, hindL: 0.34, foreU: 0.29, foreL: 0.35,
  neck: { y: 0.07, z: 0.09, len: 0.32, angle: 0.8 },
  tail: { y: 0.15, z: -0.05, len: 0.16, segs: 2, rest: 0.9, upAngle: 0.5, curl: 0.1, swish: 0.3, swishRate: 4, runLift: 0.3, flutter: 0.1 },
  ears: { x: 0.06, y: 0.05, z: -0.03, back: 0.05, droop: 1.15, runBack: 0.3, alertFwd: 0.3 },
  trotAt: 1.2, runAt: 2.4, run: 'gallop', gaitRef: { walk: 0.75, trot: 1.8, gallop: 6 },
  neckGraze: 1.35, headGraze: -0.7, grazePitch: 0.1, neckAlert: 0.2, headRest: 0.45, nod: 0.06,
};

// What each coat is: its colours.
const COWS = {
  holstein: { base: 0xf0ece4, patch: 0x1c1b1c, belly: 0xf0ece4, muzzle: 0xd9a9a0, hoof: 0x2a2724 },
  jersey: { base: 0xb98a5a, belly: 0xd8bc92, muzzle: 0x3a2a22, hoof: 0x2a2220, dark: 0x8a6240 },
  angus: { base: 0x1d1b1a, belly: 0x2a2726, muzzle: 0x2a2220, hoof: 0x1a1816 },
  hereford: { base: 0x8f4624, belly: 0xefe8dc, face: 0xf0ebe0, muzzle: 0xd9a9a0, hoof: 0x2a2724, white: true },
};
const GOATS = {
  white: { base: 0xefe8da, belly: 0xf4efe4, muzzle: 0xc9a99a, horn: 0xb8aa92 },
  brown: { base: 0x8a5a32, belly: 0xa88058, muzzle: 0x3a2a22, horn: 0x6a5a48, stripe: 0x2a1c14 },
  pied: { base: 0xefe8da, patch: 0x7a4a28, belly: 0xf4efe4, muzzle: 0xc9a99a, horn: 0xb8aa92 },
  black: { base: 0x1f1c1c, belly: 0x2e2a2a, muzzle: 0x2a2424, horn: 0x5a5148, stripe: 0xe8e0d0 },
};
const HENS = {
  rust: { body: 0x9a4a22, wing: 0x7a3a1a, tail: 0x2c1c14, neck: 0xb0602a },
  white: { body: 0xf2eee6, wing: 0xe4dfd4, tail: 0xf2eee6, neck: 0xf4f0e8 },
  barred: { body: 0x56524e, wing: 0x46423e, tail: 0x2c2a28, neck: 0x6a6660, bars: 0xd8d4cc },
  black: { body: 0x1f1d1e, wing: 0x1a1819, tail: 0x141214, neck: 0x252324, sheen: 0x2a5a4a },
  buff: { body: 0xd8a85a, wing: 0xc4923e, tail: 0x3a2a1c, neck: 0xe0b46a },
};
export const COATS = { cow: Object.keys(COWS), goat: Object.keys(GOATS), hen: Object.keys(HENS) };

// ── A cow ───────────────────────────────────────────────────────────────────
function buildCow(seed, coat) {
  const r = new RigBuilder(seed);
  const d = COW;
  const sk = quadSkeleton(r, d);
  const C = COWS[coat] ?? COWS.holstein;
  const base = lin(C.base);
  const patch = C.patch ? lin(C.patch) : null;
  const belly = lin(C.belly);
  const white = lin(0xf0ebe0);
  const dark = lin(0x1a1614);
  const pink = lin(C.muzzle);
  const s1 = (seed % 97) * 0.37;
  const fur = (p, n, w) => {
    let c = mix(belly, base, ss(n.y, -0.55, -0.1));
    if (patch && blotch(w, 5.2, s1, s1 * 2, s1 * 3) > 0.32) c = mix(c, patch, ss(blotch(w, 5.2, s1, s1 * 2, s1 * 3), 0.32, 0.45));
    if (C.dark && n.y > 0.7) c = mix(c, lin(C.dark), 0.5);
    return c;
  };
  const leg = (p, n, w) => (C.white || (patch && w.y < 0.5) ? white : fur(p, n, w));
  torso(r, sk, d, { z0: -1.0, z1: 0.92, prof: [[0, 0.22, 0.3, 0.02], [0.15, 0.3, 0.4, -0.02], [0.5, 0.35, 0.45, -0.09], [0.82, 0.31, 0.43, -0.06], [1, 0.2, 0.3, -0.02]], color: fur });
  legs(r, sk, {
    color: fur,
    hind: { upper: [0.1, 0.07], lower: [0.06, 0.045], muscle: [0.15, 0.3, 0.2], muscleY: 0.2, muscleColor: fur, lowerColor: leg },
    fore: { upper: [0.09, 0.065], lower: [0.058, 0.044], muscle: [0.13, 0.26, 0.15], muscleY: 0.22, muscleColor: fur, lowerColor: leg },
    foot: hooves(lin(C.hoof), 0.065, 0.1),
  });
  // the udder, under the rump, with its four teats
  r.part(sk.body, ellipsoid(0.14, 0.14, 0.2, 8, 6), { matrix: at(0, -0.4, 0.32), color: lin(0xe3b4a8) });
  for (const [x, z] of [[-0.06, 0.26], [0.06, 0.26], [-0.06, 0.4], [0.06, 0.4]]) r.part(sk.body, ellipsoid(0.016, 0.05, 0.016, 5, 3), { matrix: at(x, -0.52, z), color: lin(0xd9a498) });
  // a thick neck with a dewlap, and a big head with a wide muzzle
  neck(r, sk, d, 0.2, 0.15, 1.3, fur, 0.05);
  r.part(sk.neck, ellipsoid(0.17, 0.2, 0.2, 8, 6), { matrix: at(0, -0.06, -0.02), color: fur });
  r.part(sk.neck, ellipsoid(0.09, 0.16, 0.16, 7, 5), { matrix: at(0, -0.22, 0.12), color: fur });
  const head = sk.head;
  const face = C.face ? lin(C.face) : base;
  r.part(head, ellipsoid(0.13, 0.17, 0.2, 9, 7), { matrix: at(0, -0.03, 0.02), color: (p, n, w) => (C.face ? face : patch && blotch(w, 6, s1, 1, 2) > 0.5 ? patch : base) });
  r.part(head, ellipsoid(0.115, 0.1, 0.12, 8, 6), { matrix: at(0, -0.14, 0.23), color: pink });
  r.mirror((side) => [head, ellipsoid(0.02, 0.02, 0.015, 4, 3), { matrix: at(side * 0.045, -0.12, 0.34), color: lin(0x120d0c), grain: 0 }]);
  eyes(r, head, 0.12, 0.05, 0.1, 0.027);
  ears(r, sk, { w: 0.07, len: 0.2, thin: 0.3, tilt: -0.1, out: 1.35, color: base, inner: lin(0xd9aaa0) });
  // short curved horns on some
  if (seed % 3 !== 0) {
    r.mirror((side) => [head, stick(0.025, 0.008, 5), { matrix: along(side * 0.1, 0.13, 0.0, side * 0.12, 0.1, -0.03, 1, 1), color: lin(0xe4dccb) }]);
  }
  // a tuft on the forehead, and the tail's switch
  r.part(head, ellipsoid(0.07, 0.04, 0.06, 6, 4), { matrix: at(0, 0.13, 0.0), color: (p, n, w) => (patch ? dark : mix(base, lin(0x000000), 0.15)) });
  tail(r, sk, { r0: 0.032, r1: 0.02, bush: 0.0, tipBall: true, color: (p, n, w, t) => (t > 0.78 ? (patch ? dark : mix(base, lin(0x000000), 0.35)) : fur(p, n, w)) });
  return { mesh: r.build(), sk };
}

// ── A goat ──────────────────────────────────────────────────────────────────
function buildGoat(seed, coat) {
  const r = new RigBuilder(seed);
  const d = GOAT;
  const sk = quadSkeleton(r, d);
  const C = GOATS[coat] ?? GOATS.white;
  const base = lin(C.base);
  const belly = lin(C.belly);
  const patch = C.patch ? lin(C.patch) : null;
  const stripe = C.stripe ? lin(C.stripe) : null;
  const horn = lin(C.horn);
  const s1 = (seed % 89) * 0.41;
  const fur = (p, n, w) => {
    let c = mix(belly, base, ss(n.y, -0.5, -0.1));
    if (patch && blotch(w, 9, s1, s1 * 2, s1 * 3) > 0.25) c = patch;
    if (stripe && n.y > 0.8 && Math.abs(w.x) < 0.04) c = mix(c, stripe, 0.8);
    return c;
  };
  torso(r, sk, d, { z0: -0.5, z1: 0.46, prof: [[0, 0.09, 0.13, 0.02], [0.2, 0.12, 0.17, 0.0], [0.5, 0.135, 0.18, -0.03], [0.8, 0.12, 0.18, -0.02], [1, 0.09, 0.14, 0.0]], color: fur });
  legs(r, sk, {
    color: fur,
    hind: { upper: [0.045, 0.028], lower: [0.024, 0.018], muscle: [0.065, 0.14, 0.09], muscleY: 0.27, muscleColor: fur, lowerColor: fur },
    fore: { upper: [0.04, 0.026], lower: [0.022, 0.017], muscle: [0.05, 0.11, 0.07], muscleY: 0.25, muscleColor: fur, lowerColor: fur },
    foot: hooves(lin(0x2a2420), 0.028, 0.045),
  });
  neck(r, sk, d, 0.08, 0.055, 1.2, fur);
  r.part(sk.neck, ellipsoid(0.08, 0.1, 0.1, 7, 5), { matrix: at(0, -0.02, -0.03), color: fur });
  const head = sk.head;
  r.part(head, ellipsoid(0.055, 0.065, 0.085, 8, 6), { matrix: at(0, 0, 0.02), color: fur });
  r.part(head, stick(0.04, 0.028, 6), { matrix: along(0, -0.015, 0.05, 0, -0.045, 0.14, 1, 1.05), color: (p, n, w) => (p.y > 0.85 ? lin(C.muzzle) : fur(p, n, w)) });
  eyes(r, head, 0.048, 0.025, 0.05, 0.013, lin(0x3a2a10));
  ears(r, sk, { w: 0.04, len: 0.12, thin: 0.35, tilt: 0.0, out: 1.3, color: fur, inner: lin(0xd9aaa0) });
  // horns sweeping back, and a little beard
  r.mirror((side) => [head, stick(0.014, 0.004, 4), { matrix: along(side * 0.025, 0.055, -0.02, side * 0.012, 0.12, -0.1, 1, 1), color: horn }]);
  r.part(head, cone(0.015, 0.07, 5), { matrix: at(0, -0.075, 0.13, Math.PI), color: mix(fur(null, { y: 0 }, { x: 0, y: 0, z: 0 }), lin(0xd8d0c0), 0.4) });
  tail(r, sk, { r0: 0.02, r1: 0.014, flat: 0.6, color: () => base });
  return { mesh: r.build(), sk };
}

// The shared part of a cow's and a goat's body: one skinned mesh, and the gait.
class QuadBody {
  constructor(built, dims, scale = 1) {
    this.mesh = built.mesh;
    this.sk = built.sk;
    this.mesh.rotation.order = 'YXZ';
    this.mesh.scale.setScalar(scale);
    this.quad = new Quad(this.mesh, this.sk, dims);
    this.onStep = null;
    this.quad.onStep = (leg) => {
      if (!this.onStep) return;
      leg.foot.getWorldPosition(_v);
      this.onStep(_v.x, _v.y, _v.z);
    };
  }

  pose(dt, s) {
    const q = this.quad;
    const m = this.mesh;
    m.position.x = s.x;
    m.position.z = s.z;
    m.rotation.y = s.yaw;
    q.speed = s.speed;
    q.turn = s.turn;
    q.graze = lerp(q.graze, s.graze ?? 0, 1 - Math.exp(-dt * 2));
    q.alert = lerp(q.alert, s.alert ?? 0, 1 - Math.exp(-dt * 4));
    q.lookYaw = lerp(q.lookYaw, s.look ?? 0, 1 - Math.exp(-dt * 3));
    q.update(dt, s.ground);
  }

  // Put it somewhere at once.
  place(x, z, yaw, ground) {
    this.mesh.position.set(x, ground(x, z), z);
    this.mesh.rotation.y = yaw;
    this.quad.y = NaN;
  }

  dispose() {
    disposeAnimal(this.mesh);
  }
}

export class CowBody extends QuadBody {
  constructor(seed = 1, coat = 'holstein') {
    super(buildCow(seed, coat), COW, 1);
    this.kind = 'cow';
    this.coat = coat;
    this.height = 1.45; // m at the withers: where a hand goes
  }
}

export class GoatBody extends QuadBody {
  constructor(seed = 1, coat = 'white', kid = false) {
    super(buildGoat(seed, coat), GOAT, kid ? 0.62 : 1);
    this.kind = 'goat';
    this.coat = coat;
    this.height = kid ? 0.4 : 0.66;
  }
}

// ── A hen, or a rooster ─────────────────────────────────────────────────────
function buildChicken(seed, kind, coat) {
  const rooster = kind === 'rooster';
  const s = rooster ? 1.28 : 1;
  const C = HENS[rooster ? (coat === 'white' ? 'white' : 'rust') : coat] ?? HENS.rust;
  const r = new RigBuilder(seed);
  r.grain = 0.14;
  const legH = 0.16 * s;
  const red = lin(0xc4281c);
  const body = r.bone(null, 0, legH + 0.11 * s, 0, 'body');
  const neckB = r.bone(body, 0, 0.07 * s, 0.1 * s, 'neck');
  const head = r.bone(neckB, 0, 0.1 * s, 0.045 * s, 'head');
  const tailB = r.bone(body, 0, 0.06 * s, -0.14 * s, 'tail');
  const wing = [1, -1].map((side) => r.bone(body, side * 0.095 * s, 0.025 * s, 0.01 * s, side > 0 ? 'wingL' : 'wingR'));
  const leg = [1, -1].map((side) => r.bone(body, side * 0.05 * s, -0.075 * s, 0.0, side > 0 ? 'legL' : 'legR'));
  const body0 = lin(C.body);
  const wing0 = lin(C.wing);
  const tail0 = lin(C.tail);
  const neck0 = lin(C.neck);
  const bars = C.bars ? lin(C.bars) : null;
  const sheen = C.sheen ? lin(C.sheen) : null;
  const feather = (base, p, w) => {
    let c = base;
    if (bars && Math.sin(w.z * 70 + w.y * 25) > 0.35) c = mix(base, bars, 0.75);
    if (sheen && p && p.y > 0.4) c = mix(base, sheen, 0.5);
    return c;
  };
  // the body, deep in the breast, and its back sloping up to the tail
  r.part(body, ellipsoid(0.1 * s, 0.115 * s, 0.17 * s, 9, 7), { matrix: at(0, 0, 0, -0.18), color: (p, n, w) => feather(n.y < -0.5 ? mix(body0, lin(0xd8c8b0), 0.25) : body0, p, w) });
  r.part(body, ellipsoid(0.085 * s, 0.1 * s, 0.09 * s, 8, 6), { matrix: at(0, 0.01 * s, 0.1 * s), color: (p, n, w) => feather(body0, p, w) });
  // the neck, with a hackle of long feathers at its base
  r.part(neckB, stick(0.04 * s, 0.028 * s, 6), { matrix: along(0, -0.01 * s, -0.01 * s, 0, 0.11 * s, 0.04 * s, 1, 1), color: (p, n, w) => feather(neck0, p, w) });
  r.part(neckB, ellipsoid(0.065 * s, 0.05 * s, 0.075 * s, 7, 5), { matrix: at(0, 0.0, -0.01 * s), color: (p, n, w) => feather(neck0, p, w) });
  // the head: a beak, a comb, a wattle, a bright eye
  r.part(head, ellipsoid(0.038 * s, 0.043 * s, 0.05 * s, 8, 6), { color: (p, n) => (n.z > 0.2 && n.y < 0.3 && Math.abs(n.x) < 0.5 ? mix(neck0, red, 0.45) : neck0) });
  r.part(head, cone(0.02 * s, 0.05 * s, 5), { matrix: at(0, -0.01 * s, 0.05 * s, Math.PI / 2 + 0.12), color: lin(0xd8a83a), grain: 0.05 });
  const comb = rooster ? [0.012, 0.04, 0.07] : [0.009, 0.022, 0.04];
  r.part(head, ellipsoid(comb[0] * s, comb[1] * s, comb[2] * s, 6, 4), { matrix: at(0, 0.045 * s, 0.0), color: red, grain: 0.04 });
  r.part(head, ellipsoid(0.012 * s, (rooster ? 0.035 : 0.02) * s, 0.012 * s, 5, 3), { matrix: at(0, -0.05 * s, 0.035 * s), color: red, grain: 0.04 });
  r.mirror((side) => [head, ellipsoid(0.008 * s, 0.01 * s, 0.006 * s, 4, 3), { matrix: at(side * 0.033 * s, 0.012 * s, 0.025 * s), color: lin(0x120a04), grain: 0 }]);
  // the tail: a fan of feathers, longer and arching on the cock
  const fan = rooster ? 5 : 3;
  for (let i = 0; i < fan; i++) {
    const a = (i - (fan - 1) / 2) * 0.28;
    const len = (rooster ? 0.22 : 0.11) * s;
    r.part(tailB, ellipsoid(0.014 * s, len, 0.03 * s, 5, 4), { matrix: at(Math.sin(a) * 0.02, len * 0.85, -0.01 - Math.abs(a) * 0.02, -0.55 - (rooster ? 0.35 : 0), 0, -a * 0.9), color: (p, n, w) => (rooster && i % 2 ? mix(tail0, lin(0x2a6a4a), 0.55) : tail0) });
  }
  // the wings, folded on the flanks
  r.mirror((side) => [wing[side > 0 ? 0 : 1], ellipsoid(0.02 * s, 0.075 * s, 0.12 * s, 6, 5), { matrix: at(side * 0.01 * s, -0.02 * s, -0.07 * s, -0.12, 0, side * -0.12), color: (p, n, w) => feather(wing0, p, w) }]);
  // legs and toes
  for (const lg of leg) {
    r.part(lg, stick(0.012 * s, 0.009 * s, 4), { matrix: along(0, 0, 0, 0, -legH * 1.1, 0.01 * s, 1, 1), color: lin(0xd0a83a), grain: 0 });
    for (const a of [-0.45, 0, 0.45]) r.part(lg, ellipsoid(0.007 * s, 0.006 * s, 0.045 * s, 4, 3), { matrix: at(Math.sin(a) * 0.03 * s, -legH * 1.08, Math.cos(a) * 0.035 * s, 0, a, 0), color: lin(0xd0a83a), grain: 0 });
  }
  const mesh = r.build({ shadow: true });
  return { mesh, body, neck: neckB, head, tail: tailB, wing, leg, legH, restY: body.position.y, s };
}

export class ChickenBody {
  constructor(seed = 1, kind = 'hen', coat = 'rust') {
    const b = buildChicken(seed, kind, coat);
    this.rig = b;
    this.mesh = b.mesh;
    this.kind = kind;
    this.coat = coat;
    this.height = 0.4 * b.s;
    this.phase = (seed % 100) / 100;
    this.time = Math.random() * 20;
    this.move = 0;
    this.peckSmooth = 0;
    this.onStep = null;
    this.stepped = 0;
  }

  pose(dt, s) {
    const g = this.rig;
    const m = this.mesh;
    this.time += dt;
    m.position.set(s.x, s.ground(s.x, s.z), s.z);
    m.rotation.y = s.yaw;
    const moving = smoothstep(0.03, 0.5, s.speed);
    this.move = lerp(this.move, moving, 1 - Math.exp(-dt * 8));
    const mv = this.move;
    this.phase += (s.speed / (0.22 * g.s)) * dt;
    const cyc = Math.PI * 2 * this.phase;
    const sw = Math.sin(cyc);
    const run = smoothstep(1.2, 2.6, s.speed);
    // legs stride in turn; the body dips a little each step, the head bobs
    g.leg[0].rotation.x = sw * 0.75 * mv;
    g.leg[1].rotation.x = -sw * 0.75 * mv;
    if (this.onStep && mv > 0.5) {
      const st = Math.floor(this.phase * 2);
      if (st !== this.stepped) {
        this.stepped = st;
        this.onStep(s.x, s.ground(s.x, s.z), s.z);
      }
    }
    this.peckSmooth = lerp(this.peckSmooth, s.peck ?? 0, 1 - Math.exp(-dt * 25));
    const peck = this.peckSmooth;
    const flap = s.flap ?? 0;
    g.body.position.y = g.restY + Math.abs(sw) * 0.012 * g.s * mv - peck * 0.025 * g.s + flap * 0.05 * g.s * Math.abs(Math.sin(this.time * 30));
    g.body.rotation.x = peck * 0.5 - run * 0.12 - flap * 0.15;
    g.neck.rotation.x = peck * 0.85 - (s.alert ?? 0) * 0.15 - run * 0.2;
    g.head.position.z = g.head.userData.rest.z + Math.sin(cyc * 2 - 0.5) * 0.022 * g.s * mv * (1 - peck);
    g.head.rotation.y = (s.look ?? 0) * 0.8 + Math.sin(this.time * 0.9) * 0.1 * (1 - mv);
    g.head.rotation.x = peck * 0.3;
    // the wings beat when she's startled; the tail twitches
    const beat = flap > 0.05 ? Math.sin(this.time * 34) * 0.9 * Math.min(1, flap * 1.5) : 0;
    g.wing[0].rotation.z = -0.1 - (flap > 0.05 ? 0.9 * Math.min(1, flap * 1.5) : 0) - beat * 0.5;
    g.wing[1].rotation.z = 0.1 + (flap > 0.05 ? 0.9 * Math.min(1, flap * 1.5) : 0) + beat * 0.5;
    g.tail.rotation.x = 0.1 + Math.sin(this.time * 1.7) * 0.04 + peck * 0.2 + run * 0.2;
  }

  place(x, z, yaw, ground) {
    this.mesh.position.set(x, ground(x, z), z);
    this.mesh.rotation.y = yaw;
  }

  dispose() {
    disposeAnimal(this.mesh);
  }
}

// What each kind of body is, from a brain's kind and an animal's description
// (plan.js animalsOf): the body to stand it up with.
export function bodyFor(kind, a) {
  if (kind === 'cow') return new CowBody(a.seed, a.coat);
  if (kind === 'goat') return new GoatBody(a.seed, a.coat, a.kid);
  return new ChickenBody(a.seed, kind, a.coat);
}

// Names, for the cows and the goats (the hens go without).
const NAMES = {
  cow: ['Bessie', 'Daisy', 'Clover', 'Buttercup', 'Maple', 'Penny', 'Molly', 'Rosie', 'Hazel', 'Marigold'],
  goat: ['Billy', 'Pepper', 'Biscuit', 'Nutmeg', 'Clyde', 'Gus', 'Pickle', 'Willow', 'Juniper', 'Ziggy'],
};
// The `i`th of a farm's animals of a kind (from the farm's seed): always the same name, and no two alike.
export const nameOf = (kind, seed, i = 0) => (NAMES[kind] ? NAMES[kind][((seed % NAMES[kind].length) + i) % NAMES[kind].length] : '');
