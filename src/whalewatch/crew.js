// The people aboard the whale-watching boat: the naturalist guide, who tells
// you what you're looking at, and the skipper at the wheel. Both are Bodies
// (people/body.js, one skinned mesh each) dressed in what the crew wear: a
// teal company windbreaker, a beanie or a cap and binoculars on a strap for the
// guide; a white uniform shirt with epaulettes, a captain's cap and sunglasses
// for the skipper. What isn't part of a Body's own look (the hats, the
// binoculars, the shoulder boards, the glasses, the badge) is made of a few
// vertex-coloured pieces hung on its bones, so it moves as they do.
//
//   makeGuide(who, seed) -> Body     who = { name, her }
//   makeCaptain(who, seed) -> Body
//   standGuiding(body, dt, { lookAt, point, bino, rail })
//       poses a standing guide, smoothly, every frame: weight on both feet, a
//       hand resting on the rail (or hanging, if `rail` is false), the head
//       turned to `lookAt` (radians, relative to which way they face, or null
//       for straight ahead), the right arm out at `point` (the same angles, or
//       null for not pointing), `bino` 0..1 raising the binoculars to the eyes
//       with both hands
//   atTheWheel(body, dt, { turn })
//       poses the skipper standing at the wheel, both hands on it, head up and
//       looking ahead, leaning a little into `turn` (-1..1, how hard she is
//       turning: positive to port, the left)
//
// To stand one on a deck: `body.mesh.position.set(x, y, z)` with y the deck's
// height (the soles are at the mesh's origin), `body.mesh.rotation.y = yaw`
// (facing +z at yaw 0, as everything else), and add `body.mesh` to the boat's
// group. The wheel the skipper holds is 0.3 m ahead of him and 1.0 m up.
//
// A positive angle is to the left (+x in the body's own frame, like a yaw).

import * as THREE from 'three';
import { Body } from '../people/body.js';
import { mulberry32, clamp, lerp } from '../noise.js';
import { Fit, col, shade, FLUKE } from './fittings.js';

const SKIN = [0xe8c4a8, 0xdcae90, 0xc68c6c, 0xa86f50, 0x8a5a3c];
const HAIR = [0x2a1c14, 0x4a3020, 0x6a4a2a, 0x8a6a3a, 0xb89a6a, 0x9a9a9a, 0x1a1a1a];
const TEAL = col(0x0d5c60);
const TEAL_DARK = col(0x0a4448);
const WHITE = col(0xf1f2ee);
const NAVY = col(0x1c2433);
const GOLD = col(0xc8a050);
const BLACK = col(0x16171a);

// what hangs on a Body's bones shares one material (vertex colours)
const hung = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide });
const glossy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.3, side: THREE.DoubleSide });

// an ellipsoid (or the top of one: `from` and `to` are the latitudes, 0 at the top pole
// to 1 at the bottom), middled on c, as rows for a Fit.grid
function ellipsoid(k, c, r, color, { from = 0, to = 1, seg = 12 } = {}) {
  const rows = [];
  const n = Math.max(2, Math.round(seg * (to - from)));
  for (let j = 0; j <= n; j++) {
    const ph = (from + ((to - from) * j) / n) * Math.PI;
    const row = [];
    for (let i = 0; i <= seg * 2; i++) {
      const th = (i / (seg * 2)) * Math.PI * 2;
      row.push([c[0] + Math.sin(ph) * Math.cos(th) * r[0], c[1] + Math.cos(ph) * r[1], c[2] + Math.sin(ph) * Math.sin(th) * r[2]]);
    }
    rows.push(row);
  }
  k.grid(rows, () => color, (p) => [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]]);
}

// A kit's mesh, hung on a bone; everything hung is remembered to dispose of.
function hang(body, bone, kit, material = hung) {
  const mesh = new THREE.Mesh(kit.build(), material);
  mesh.castShadow = true;
  bone.add(mesh);
  (body.hung || (body.hung = [])).push(mesh);
  return mesh;
}

// Make `body.dispose` let go of what was hung on it too.
function disposing(body) {
  const was = body.dispose.bind(body);
  body.dispose = () => {
    was();
    for (const m of body.hung || []) {
      m.geometry.dispose();
      m.parent?.remove(m);
    }
  };
}

function lookFor(who, rnd, extra) {
  const c = (hex) => new THREE.Color(hex);
  return {
    her: !!who.her,
    child: false,
    dark: false,
    height: 0.97 + rnd() * 0.07,
    build: 0.98 + rnd() * 0.1,
    skin: c(SKIN[Math.floor(rnd() * SKIN.length)]),
    hair: c(HAIR[Math.floor(rnd() * HAIR.length)]),
    vest: null,
    dress: null,
    apron: false,
    coat: false,
    hat: 'none',
    ...extra,
  };
}

// ── The guide ───────────────────────────────────────────────────────────────
export function makeGuide(who, seed) {
  const rnd = mulberry32(seed + 4421);
  const look = lookFor(who, rnd, { shirt: TEAL.clone(), legs: col(0x2a3342), hatColor: TEAL.clone(), beard: !who.her && rnd() < 0.5 });
  const body = new Body(look, seed);
  disposing(body);
  const B = look.build;

  // the windbreaker: a zip down the front, a company badge (a whale's tail) on
  // the left breast, a reflective stripe round each sleeve's cuff
  {
    const k = new Fit();
    k.box(-0.006, -0.22, 0.118, 0.006, 0.16, 0.128, TEAL_DARK);
    // (on the chest bone, whose front is about 0.12 m forward of it)
    k.shape(FLUKE, [0.09 * B, 0.015, 0.128], [0.075, 0, 0], [0, 0.075, 0], WHITE, [0, 0, 1]);
    k.box(-0.16 * B, -0.075, 0.1, 0.16 * B, -0.063, 0.122, shade(WHITE, 0.9));
    hang(body, body.chest, k);
    for (const { fore } of body.arms) {
      const s = new Fit();
      s.cyl(0, -0.085, 0, -0.07, 0.052, shade(WHITE, 0.92), 10, 0.052, false);
      hang(body, fore, s);
    }
  }
  // a beanie for her, a cap for him: teal, a cuff, a bobble
  const head = new Fit();
  if (who.her) {
    ellipsoid(head, [0, 0.1, -0.005], [0.118, 0.13, 0.126], TEAL, { from: 0, to: 0.5, seg: 10 });
    head.cyl(0, 0.07, -0.005, 0.12, 0.119, TEAL_DARK, 14, 0.12, false);
    head.cyl(0, 0.118, -0.005, 0.124, 0.12, WHITE, 14, 0.12, false);
    head.ball(0, 0.235, -0.005, 0.03, WHITE, 5);
  } else {
    ellipsoid(head, [0, 0.14, 0.005], [0.116, 0.07, 0.128], TEAL, { from: 0, to: 0.5, seg: 10 });
    head.box(-0.1, 0.125, 0.05, 0.1, 0.138, 0.2, TEAL_DARK);
    head.ball(0, 0.185, 0.115, 0.012, WHITE, 4);
  }
  hang(body, body.head, head);

  // the binoculars, hung on a strap round the neck, raised to the eyes
  const bino = new Fit();
  for (const x of [-0.04, 0.04]) {
    bino.lying('z', x, 0, 0.02, 0.15, 0.034, BLACK, 10);
    bino.lying('z', x, 0, 0.105, 0.03, 0.04, shade(BLACK, 1.6), 10);
    bino.lying('z', x, 0, -0.05, 0.04, 0.026, shade(BLACK, 1.4), 10);
  }
  bino.box(-0.04, -0.012, -0.01, 0.04, 0.012, 0.05, shade(BLACK, 1.5));
  const binos = new THREE.Mesh(bino.build(), glossy);
  binos.castShadow = true;
  body.chest.add(binos);
  (body.hung || (body.hung = [])).push(binos);
  // the strap: two ribbons from the collar to the binoculars, redrawn as they move
  const strap = new THREE.BufferGeometry();
  strap.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(2 * 4 * 3), 3));
  strap.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  strap.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(2 * 4 * 3).fill(0.08), 3));
  strap.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const strapMesh = new THREE.Mesh(strap, hung);
  strapMesh.frustumCulled = false;
  body.chest.add(strapMesh);
  (body.hung || (body.hung = [])).push(strapMesh);
  body.crew = { binos, strap: strapMesh, up: 0, shown: -1, pointing: 0, turn: 0 };
  placeBinos(body, 0);
  return body;
}

// Where the binoculars are, 0 hanging at the chest and 1 at the eyes (in the
// chest bone's frame, turned with the head), and the strap from the collar.
const _a = new THREE.Vector3();
function placeBinos(body, up) {
  const { binos, strap } = body.crew;
  const yaw = (body.neck.rotation.y + body.head.rotation.y) * up;
  const down = [0, 0.04, 0.2];
  const eyes = [0, 0.375, 0.17];
  const p = [lerp(down[0], eyes[0], up), lerp(down[1], eyes[1], up), lerp(down[2], eyes[2], up)];
  // (turned about the neck, which is straight up the chest bone)
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  binos.position.set(p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c);
  binos.rotation.set(lerp(0.55, 0, up), yaw, 0);
  // the two ribbons: the collar's back corners to the binoculars' top edge
  const pos = strap.geometry.attributes.position;
  let i = 0;
  for (const side of [1, -1]) {
    const from = [side * 0.07, 0.2, 0.1];
    _a.set(side * 0.04, 0.03, -0.03).applyEuler(binos.rotation).add(binos.position);
    const w = 0.009;
    const q = (x, y, z) => {
      pos.setXYZ(i++, x, y, z);
    };
    // a ribbon facing forward, w wide, from one end to the other
    q(from[0] - w, from[1], from[2]);
    q(from[0] + w, from[1], from[2]);
    q(_a.x + w, _a.y, _a.z);
    q(_a.x - w, _a.y, _a.z);
  }
  pos.needsUpdate = true;
  body.crew.shown = up;
}

// ── The skipper ─────────────────────────────────────────────────────────────
export function makeCaptain(who, seed) {
  const rnd = mulberry32(seed + 9137);
  const look = lookFor(who, rnd, { shirt: col(0xf0f0ea), legs: NAVY.clone(), hatColor: WHITE.clone(), beard: !who.her && rnd() < 0.35 });
  const body = new Body(look, seed);
  disposing(body);
  const B = look.build;
  // the cap: a white crown a little wider than the band, a black band and
  // peak, a gold badge
  {
    const k = new Fit();
    k.cyl(0, 0.138, 0.0, 0.17, 0.122, shade(WHITE, 0.97), 14, 0.122, false);
    ellipsoid(k, [0, 0.17, 0.005], [0.13, 0.05, 0.14], WHITE, { from: 0, to: 0.5, seg: 12 });
    k.cyl(0, 0.125, 0.0, 0.158, 0.118, BLACK, 14, 0.118, false);
    k.box(-0.085, 0.118, 0.1, 0.085, 0.128, 0.215, BLACK);
    k.ball(0, 0.15, 0.122, 0.022, GOLD, 5);
    k.ball(0, 0.15, 0.13, 0.012, WHITE, 4);
    hang(body, body.head, k);
  }
  // sunglasses: dark lenses either side of the nose, a bridge, arms back to the ears
  {
    const k = new Fit();
    for (const side of [1, -1]) {
      k.box(side * 0.039 - 0.028, 0.052, 0.098, side * 0.039 + 0.028, 0.086, 0.108, col(0x0d1418));
      k.rod([side * 0.067, 0.07, 0.1], [side * 0.098, 0.07, 0.02], 0.005, BLACK, 4);
    }
    k.rod([-0.012, 0.075, 0.106], [0.012, 0.075, 0.106], 0.004, BLACK, 4);
    hang(body, body.head, k, glossy);
  }
  // epaulettes: white shoulder boards with three gold bars, on the shoulders
  {
    const k = new Fit();
    for (const side of [1, -1]) {
      const x = side * 0.19 * B;
      k.box(x - 0.045, 0.205, -0.07, x + 0.045, 0.218, 0.07, WHITE);
      k.box(x - 0.045, 0.218, -0.07, x + 0.045, 0.22, 0.07, shade(WHITE, 0.9));
      for (const z of [-0.035, 0, 0.035]) k.box(x - 0.045, 0.22, z - 0.007, x + 0.045, 0.2235, z + 0.007, GOLD);
      k.box(x - 0.045, 0.205, 0.07, x + 0.045, 0.22, 0.078, GOLD);
    }
    // a pocket and a name badge on the breast, a black tie under the collar
    k.box(0.04, 0.03, 0.123, 0.12, 0.034, 0.128, shade(WHITE, 0.85));
    k.box(0.04, 0.0, 0.123, 0.044, 0.034, 0.128, shade(WHITE, 0.85));
    k.box(0.116, 0.0, 0.123, 0.12, 0.034, 0.128, shade(WHITE, 0.85));
    k.box(-0.11, 0.06, 0.124, -0.05, 0.085, 0.13, BLACK);
    k.box(-0.012, -0.06, 0.12, 0.012, 0.19, 0.126, BLACK);
    hang(body, body.chest, k);
  }
  body.crew = { turn: 0 };
  return body;
}

// ── Poses ───────────────────────────────────────────────────────────────────
// All of these are set after body.pose() has done its breathing and turned the
// head, so what they set stays set for the frame.

export function standGuiding(body, dt, { lookAt = null, point = null, bino = 0, rail = true } = {}) {
  const C = body.crew;
  const k = clamp(dt * 4, 0, 1);
  C.pointing = lerp(C.pointing, point === null ? 0 : 1, k);
  C.up = lerp(C.up, clamp(bino, 0, 1), clamp(dt * 3, 0, 1));
  const across = point === null ? C.across || 0 : clamp(point, -1.4, 1.4);
  C.across = lerp(C.across || 0, across, k);
  // the torso turns toward what's pointed at, and the head follows it
  const turn = C.across * 0.35 * C.pointing;
  const eyes = lookAt === null ? (point === null ? null : point) : lookAt;
  body.pose(dt, 0, eyes === null ? null : eyes - turn);
  body.chest.rotation.y = turn;
  // feet a little apart, knees easy, a touch of sway
  const sway = Math.sin(body.t * 0.6) * 0.012;
  for (const { side, thigh, shin, foot } of body.legs) {
    thigh.rotation.x = -0.04;
    thigh.rotation.z = side * 0.05;
    shin.rotation.x = 0.07;
    foot.rotation.x = -0.03;
  }
  body.hips.rotation.z = sway;
  const [left, right] = body.arms; // the left is +x
  // the left hand on the rail, or hanging
  const p = C.pointing;
  const b = C.up;
  if (rail) {
    left.arm.rotation.x = -0.72;
    left.arm.rotation.z = 0.1;
    left.fore.rotation.x = -0.55;
  }
  // the right: hanging, or out at what is pointed at
  right.arm.rotation.x = lerp(right.arm.rotation.x, -1.5, p);
  right.arm.rotation.z = lerp(right.arm.rotation.z, clamp(C.across, -1.4, 1.4) * 0.65, p);
  right.fore.rotation.x = lerp(right.fore.rotation.x, -0.12, p);
  right.fore.rotation.z = lerp(right.fore.rotation.z, 0, p);
  // both hands up to the binoculars at the eyes
  left.arm.rotation.x = lerp(left.arm.rotation.x, -0.95, b);
  left.arm.rotation.z = lerp(left.arm.rotation.z, -0.2, b);
  left.fore.rotation.x = lerp(left.fore.rotation.x, -2.15, b);
  left.fore.rotation.z = lerp(left.fore.rotation.z, -0.25, b);
  right.arm.rotation.x = lerp(right.arm.rotation.x, -0.95, b);
  right.arm.rotation.z = lerp(right.arm.rotation.z, 0.2, b);
  right.fore.rotation.x = lerp(right.fore.rotation.x, -2.15, b);
  right.fore.rotation.z = lerp(right.fore.rotation.z, 0.25, b);
  // the head tips up a little to look through them
  body.neck.rotation.x = -0.05 * b;
  placeBinos(body, b);
}

export function atTheWheel(body, dt, { turn = 0 } = {}) {
  const C = body.crew;
  C.turn = lerp(C.turn, clamp(turn, -1, 1), clamp(dt * 3, 0, 1));
  const t = C.turn;
  // head up, looking ahead, a little into the turn
  body.pose(dt, 0, t * 0.3);
  const sway = Math.sin(body.t * 0.45) * 0.01;
  for (const { side, thigh, shin, foot } of body.legs) {
    thigh.rotation.x = -0.03;
    thigh.rotation.z = side * 0.07;
    shin.rotation.x = 0.06;
    foot.rotation.x = -0.02;
  }
  body.hips.rotation.z = sway - t * 0.04;
  body.chest.rotation.x = 0.1;
  body.chest.rotation.y = -t * 0.08;
  body.chest.rotation.z = -t * 0.03;
  // both hands on the wheel's rim at nine and three, which turns with the helm
  const [left, right] = body.arms;
  left.arm.rotation.x = -0.98 - t * 0.2;
  left.arm.rotation.z = -0.02;
  left.fore.rotation.x = -0.35;
  left.fore.rotation.z = 0;
  right.arm.rotation.x = -0.98 + t * 0.2;
  right.arm.rotation.z = 0.02;
  right.fore.rotation.x = -0.35;
  right.fore.rotation.z = 0;
}
