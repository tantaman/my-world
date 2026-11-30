// The whale-watching boat, made in code like everything else: a 21 m
// passenger vessel, white with a deep-teal boot stripe and a thin orange line,
// her bow pointed and flared and her sheer sweeping up to it.
//
//   the hull        lofted from her keel to her sheer, smooth: pointed at the
//                   stem, which is raked, narrower at the transom; her name
//                   along both bows and across her stern; a black rubbing
//                   strake and hung fenders along her sides
//   the main deck   teak planking all round: an open BOW deck with a rail
//                   all round, side decks 1 m wide, an open STERN deck, and
//                   between them the enclosed CABIN (big windows with dark
//                   glass, benches, tables, a little snack counter, a sliding
//                   door each side)
//   the stair       an open exterior stair up the starboard side of the cabin,
//                   with a locker under it, to a landing on the observation deck
//   the upper deck  the cabin's roof: an open OBSERVATION deck with benches and
//                   a rail all round; on it forward the WHEELHOUSE (windows all
//                   round, the console and the wheel, a place for the skipper to
//                   stand), and over that the mast with its radar and aerials;
//                   the exhaust stack, a life raft in its cradle, life rings
//   the gangway     a gap in the port rail where people step on from the pier
//                   head, flush with the deck, and a plank to lay across it
//
// Built round her own origin: amidships, on the waterline, +z toward the bow,
// +x to PORT (the left, looking at the bow), +y up. Placed in the world as a
// whole (render/origin.js); nothing in here is a world coordinate. Sizes are
// whalewatch/dims.js's.
//
//   boatMaterials() -> { paint, dark, metal, wood, glass }
//   buildBoat({ name, materials, hue }) -> {
//     object   the group
//     solids   capsules in her frame to walk on and bump into (world/solids.js)
//     spots    { board, bow, upper, stern, guide, captain }: each { x, y, z, yaw? }
//     wake     { bow, stern, half }: z of her stem and transom at the waterline
//     parts    { plank, wheel, chain, lights }
//     gate     a solid to add while the plank is off, to close the gangway
//     dispose()
//   }

import * as THREE from 'three';
import { BOAT, HALF_BEAM, FENDER, GANGWAY } from './dims.js';
import { Fit, col, shade, meshes, railRun, railSolids, resample, FLUKE, ORCA, HUMPBACK } from './fittings.js';
import { layout } from '../build/font.js';

const DK = BOAT.deck; // the main deck, over the waterline
const UP = BOAT.upper; // the observation deck

const PAL = {
  white: col(0xf1f2ee),
  inner: col(0xdfe3df),
  teal: col(0x0d5c60),
  antifoul: col(0x172a2e),
  orange: col(0xec7424),
  plank: [col(0xb39469), col(0xa88a60), col(0xbc9f74)],
  seam: col(0x5a4733),
  teak: col(0x8e6a3f),
  teakLight: col(0xb48a55),
  rubber: col(0x16171a),
  steel: col(0xc9ced3),
  steelDark: col(0x8f979e),
  glass: col(0x1a2f3a),
  ink: col(0x0e3f43),
  cabin: col(0xf4f5f1),
  cabinIn: col(0xdde6e4),
  floor: col(0x5d6e72),
  floorLine: col(0x4a5a5e),
  ceiling: col(0xeceeea),
  vinyl: col(0x1d5f78),
  vinylEdge: col(0x174a5e),
  tableTop: col(0xd9d4c4),
  counter: col(0xe4e0d2),
  counterTop: col(0x4a4e52),
  roofDeck: [col(0xc9cdc9), col(0xbfc4bf), col(0xd2d6d1)],
  red: col(0xd13a2a),
  green: col(0x23a65a),
  lifeOrange: col(0xee5a1a),
  cream: col(0xe9e2cf),
  yellow: col(0xe8c21a),
  console: col(0x2b3236),
  screen: col(0x1d3a36),
};

const TRIM = { teal: PAL.teal.clone(), ink: PAL.ink.clone() };

// ── Her lines ───────────────────────────────────────────────────────────────
// Everything about her shape is a function of where along her (zn, her
// "nominal" station) and how high (y). At the bow the stations are carried
// forward as they go up (the rake of the stem) and back as they go down (the
// forefoot), so the stem leans over the water; the plan itself is below.

const MAX_HALF = HALF_BEAM - 0.06; // m: the topsides' half-beam at the deck, widest
const STEM = 9.9; // m: nominal stem, at the waterline
const RAKE = 0.26; // m forward per metre up the stem
const FOREFOOT = 1.4; // m back per metre down it
const BOW_FROM = 1.5; // m: where she starts to narrow toward the bow
const ZS = BOAT.stern;

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

// her half-beam at the deck, outside her plating, at station z
function deckHalf(z) {
  if (z <= -5.5) return lerp(2.4, MAX_HALF, smooth(ZS, -5.5, z));
  if (z <= BOW_FROM) return MAX_HALF;
  const t = clamp01((z - BOW_FROM) / (STEM - BOW_FROM));
  return MAX_HALF * (1 - Math.pow(t, 1.85));
}
// how much narrower she is at the waterline than at the deck (the flare)
const flare = (z) => 0.14 + 0.2 * smooth(0, 9, z);
// how deep her keel is, at station z: it rises toward her stern
const keelDepth = (z) => BOAT.draft * (1 - 0.62 * smooth(-5, ZS, z));
// the height of her sheer over the waterline: low aft, rising to the bow
const sheer = (z) => DK + (z < 0 ? 0.3 + 0.08 * smooth(ZS, -3, z) : 0.38 + 0.62 * Math.pow(smooth(1, STEM, z), 1.5));

// her half-beam at station z, height y
function half(z, y) {
  const dh = deckHalf(z);
  if (y >= DK) return dh + 0.02 * (y - DK);
  const wl = Math.max(0, dh - flare(z));
  if (y >= 0) return Math.max(0, wl + (dh - wl) * Math.pow(y / DK, 1.25));
  const D = keelDepth(z);
  const u = clamp01(-y / D);
  return wl * Math.pow(1 - Math.pow(u, 2.4), 1 / 2.4);
}
// how far forward of its station the stem leans at height y (negative: back)
const bowWeight = (z) => Math.pow(smooth(1, STEM, z), 1.2);
const lean = (z, y) => bowWeight(z) * (y >= 0 ? RAKE * y : FOREFOOT * y);
// where a point of her skin really is: { x, z }
const skinAt = (z, y, side = 1) => ({ x: side * half(z, y), z: z + lean(z, y) });

// The stations she is lofted through, nearest her gangway included so the rail
// can be cut square.
const GANG = { z0: GANGWAY.z - GANGWAY.wid / 2, z1: GANGWAY.z + GANGWAY.wid / 2 };
const STATIONS = [ZS, -9.5, -8.5, -7.5, -6.5, -5.5, -4.5, -3.5, GANG.z0, GANG.z1, 0.5, 1.5, 2.5, 3.5, 4.5, 5.4, 6.2, 6.9, 7.5, 8.05, 8.55, 8.95, 9.3, 9.6, 9.8, STEM];
const WALL = 0.09; // m: the bulwark's thickness
const CAP = 0.03; // m: the capping rail overhangs outboard by this

// the heights she is cut at, at station z (the same number for each, so they
// loft): keel, round the bilge, the antifouling's top, the waterline, the
// boot stripe's top and the orange line's, up her side, the deck, the middle
// of her bulwark and the sheer.
function rowsAt(z) {
  const D = keelDepth(z);
  const top = sheer(z);
  return [-D, -0.85 * D, -0.65 * D, -0.45 * D, -0.12, 0, 0.4, 0.45, 0.8, 1.1, DK, (DK + top) / 2, top];
}
const bandColor = (y) => (y < -0.115 ? PAL.antifoul : y < 0.395 ? PAL.teal : y < 0.445 ? PAL.orange : PAL.white);

// ── Small helpers ───────────────────────────────────────────────────────────
function solidAt(out, ax, az, bx, bz, r, bottom, topA, topB = topA, extra = {}) {
  out.push({ ax, az, bx, bz, r, bottom, topA, topB, ...extra });
}

export function boatMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o });
  return {
    paint: std({ roughness: 0.42, metalness: 0.08 }),
    dark: std({ roughness: 0.75, metalness: 0.04 }),
    metal: std({ roughness: 0.32, metalness: 0.65 }),
    wood: std({ roughness: 0.85, metalness: 0.02 }),
    glass: std({ roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.55, depthWrite: false }),
  };
}

// ── The boat ────────────────────────────────────────────────────────────────
export function buildBoat({ name = 'WHALE WATCHER', materials, hue = 0 }) {
  // her trim colours, turned round the colour wheel by `hue` (a fraction of a
  // turn; 0 is her teal). They are baked into her vertices below, at once.
  PAL.teal.copy(TRIM.teal).offsetHSL(hue, 0, 0);
  PAL.ink.copy(TRIM.ink).offsetHSL(hue, 0, 0);
  const K = { paint: new Fit(), dark: new Fit(), metal: new Fit(), wood: new Fit(), glass: new Fit() };
  const solids = [];
  const object = new THREE.Group();
  object.name = 'whale-boat';
  const ctx = { owned: [], K, solids, name: String(name).toUpperCase().replace(/[^A-Z0-9 '’.&-]/g, '') || 'WHALE WATCHER', object, hue };

  buildHull(ctx);
  hullNames(ctx);
  cabin(ctx);
  interior(ctx);
  roof(ctx);
  stair(ctx);
  wheelhouse(ctx);
  upperDeck(ctx);
  decks(ctx);

  meshes(object, [
    [K.paint, materials.paint, 'paint'],
    [K.dark, materials.dark, 'dark'],
    [K.metal, materials.metal, 'metal'],
    [K.wood, materials.wood, 'wood'],
    [K.glass, materials.glass, 'glass'],
  ]);
  const parts = buildParts(ctx, materials);
  object.add(parts.plank, parts.chain, parts.wheelTilt);

  // where people are: on the deck by her gangway, at her bow, at the head of
  // her stair, at her stern, the guide by the port rail a little forward of the
  // opening, the skipper at the wheel
  const spots = {
    board: { x: 2.55, y: DK, z: GANGWAY.z, yaw: -Math.PI / 2 },
    bow: { x: 0, y: DK, z: 7.4, yaw: 0 },
    upper: { x: (LANDING.x0 + LANDING.x1) / 2, y: UP, z: (LANDING.z0 + LANDING.z1) / 2, yaw: Math.PI / 2 },
    stern: { x: 0, y: DK, z: -9.0, yaw: Math.PI },
    guide: { x: 2.6, y: DK, z: 0.1, yaw: Math.PI / 2 },
    captain: { x: CAPTAIN.x, y: UP, z: CAPTAIN.z, yaw: 0 },
  };
  const x = ctx.gateX;
  const gate = { ax: x, az: GANG.z0, bx: x, bz: GANG.z1, r: 0.1, bottom: DK - 0.4, topA: DK + 2.2, topB: DK + 2.2 };
  return {
    object,
    solids,
    spots,
    wake: { bow: STEM, stern: ZS, half: half(0, 0) },
    parts,
    gate,
    dispose() {
      object.traverse((o) => o.isMesh && o.geometry.dispose());
      for (const m of ctx.owned) m.dispose();
    },
  };
}

// The parts that move or come and go: the plank across the gap at the
// gangway, the chain that shuts it, the wheel, the lights.
function buildParts(ctx, materials) {
  const owned = (ctx.owned = []);
  // the plank: teak boards with cleats across it, from her deck to the pier head
  const plank = new THREE.Group();
  plank.name = 'plank';
  plank.position.set(3.25, DK, GANGWAY.z);
  {
    const k = new Fit();
    const k2 = new Fit();
    const w = 1.1;
    k.box(-0.7, 0.0, -w / 2, 0.7, 0.05, w / 2, PAL.teak);
    k.box(-0.7, 0.05, -w / 2, 0.7, 0.09, -w / 2 + 0.05, PAL.teak);
    k.box(-0.7, 0.05, w / 2 - 0.05, 0.7, 0.09, w / 2, PAL.teak);
    for (let x = -0.6; x <= 0.61; x += 0.15) k2.box(x - 0.012, 0.05, -w / 2 + 0.05, x + 0.012, 0.062, w / 2 - 0.05, PAL.rubber);
    meshes(plank, [[k, materials.wood], [k2, materials.dark]], { shadow: false });
  }
  // the chain across her gap: two runs of rope between the gate posts
  const chain = new THREE.Group();
  chain.name = 'chain';
  {
    const k = new Fit();
    const y = sheer(GANG.z0);
    const x = half(GANG.z0, y) - 0.045;
    for (const h of [0.45, 0.9]) {
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        pts.push([x, DK + h - Math.sin(t * Math.PI) * 0.06, lerp(GANG.z0, GANG.z1, t)]);
      }
      k.line(pts, 0.012, PAL.cream, 4);
    }
    meshes(chain, [[k, materials.dark]], { shadow: false });
  }
  // the wheel: a spoked wheel in a tilted frame, turned about its own axis
  const wheelTilt = new THREE.Group();
  wheelTilt.name = 'helm';
  wheelTilt.position.set(HELM.x, HELM.y, HELM.z);
  wheelTilt.rotation.set(0.45, Math.PI, 0);
  const wheel = new THREE.Group();
  wheelTilt.add(wheel);
  {
    const wood = new Fit();
    const metal = new Fit();
    const R = 0.24;
    wood.ring([0, 0, 0], [0, 0, 1], R, 0.016, PAL.teak, null, 24, 5);
    metal.lying('z', 0, 0, 0, 0.1, 0.045, PAL.steelDark, 10);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      wood.rod([c * 0.04, s * 0.04, 0], [c * (R + 0.075), s * (R + 0.075), 0], 0.012, PAL.teak, 6);
      wood.ball(c * (R + 0.075), s * (R + 0.075), 0, 0.02, PAL.teak, 5);
    }
    meshes(wheel, [[wood, materials.wood], [metal, materials.metal]], { shadow: false });
  }
  // the pedestal under it, on the console
  {
    const k = new Fit();
    k.rod([0, -0.1, 0.05], [0, -0.55, 0.12], 0.05, PAL.steelDark, 8, true);
    meshes(wheelTilt, [[k, materials.metal]], { shadow: false });
  }
  // the lights: red to port (+x), green to starboard, white at the masthead and
  // the stern, and a lamp at the stern deck's corner
  const lamp = (color, x, y, z, r = 0.07) => {
    const m = new THREE.MeshBasicMaterial({ color });
    owned.push(m);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), m);
    mesh.position.set(x, y, z);
    mesh.name = 'light';
    return mesh;
  };
  const lights = [
    lamp(0xff2a1a, 1.5, WH_TOP - 0.3, 2.3),
    lamp(0x22e070, -1.5, WH_TOP - 0.3, 2.3),
    lamp(0xfff2cc, ctx.mast.x, ctx.mast.y + 3.25, ctx.mast.z, 0.06),
    lamp(0xfff2cc, 0, DK + 0.5, ZS - 0.04, 0.05),
  ];
  for (const l of lights) ctx.object.add(l);
  return { plank, chain, wheel, wheelTilt, lights };
}

// ── The hull ────────────────────────────────────────────────────────────────
function buildHull(ctx) {
  const { K } = ctx;
  const N = STATIONS.length;
  // the points of her skin: skin[side][i][j]
  const grid = (side) =>
    STATIONS.map((z) =>
      rowsAt(z).map((y) => {
        const p = skinAt(z, y, side);
        return [p.x, y, p.z];
      }),
    );
  const rowsY = STATIONS.map(rowsAt);
  for (const side of [1, -1]) {
    const g = grid(side);
    // her skin, up to the deck (and on up through the bulwark, but not through
    // the gangway on the port side)
    const whole = (i, j) => rowsY[i][j] >= DK - 1e-6;
    const cut = (i) => side > 0 && STATIONS[i] >= GANG.z0 - 1e-6 && STATIONS[i + 1] <= GANG.z1 + 1e-6;
    // one piece below the deck, then the bulwark in pieces
    const low = g.map((row) => row.slice(0, 11));
    K.paint.grid(low, (i, j) => bandColor((rowsY[i][j] + rowsY[i][j + 1]) / 2), (p) => [side * 1, 0, 0]);
    // the bulwark outside: skipped through the gangway
    let run = [];
    const flush = () => {
      if (run.length > 1) K.paint.grid(run.map((i) => g[i].slice(10)), () => PAL.white, () => [side, 0, 0]);
      run = [];
    };
    for (let i = 0; i < N - 1; i++) {
      if (cut(i)) {
        if (run.length) {
          run.push(i);
          flush();
        }
        continue;
      }
      if (!run.length) run.push(i);
      run.push(i + 1);
    }
    flush();
    // the bulwark inside, and its capping rail
    const inner = STATIONS.map((z, i) =>
      rowsY[i].slice(10).map((y) => {
        const p = skinAt(z, y, side);
        const h = Math.max(0.01, half(z, y) - WALL);
        return [side * h, y, p.z];
      }),
    );
    let irun = [];
    const iflush = () => {
      if (irun.length > 1) K.paint.grid(irun.map((i) => inner[i]), () => PAL.inner, () => [-side, 0, 0]);
      irun = [];
    };
    for (let i = 0; i < N - 1; i++) {
      if (cut(i)) {
        if (irun.length) {
          irun.push(i);
          iflush();
        }
        continue;
      }
      if (!irun.length) irun.push(i);
      irun.push(i + 1);
    }
    iflush();
    // the capping rail: teak along the top, a little proud of the plating
    for (let i = 0; i < N - 1; i++) {
      if (cut(i)) continue;
      const t = (m) => {
        const z = STATIONS[m];
        const y = sheer(z);
        const p = skinAt(z, y, side);
        return [
          [side * (half(z, y) + CAP), y + 0.015, p.z],
          [side * Math.max(0.01, half(z, y) - WALL), y + 0.015, p.z],
        ];
      };
      const [a0, a1] = t(i);
      const [b0, b1] = t(i + 1);
      K.wood.facing(a0, b0, b1, a1, PAL.teak, [0, 1, 0]);
      // and its outer edge
      const ya = sheer(STATIONS[i]);
      const yb = sheer(STATIONS[i + 1]);
      K.wood.facing([a0[0], ya - 0.04, a0[2]], [b0[0], yb - 0.04, b0[2]], [b0[0], yb + 0.015, b0[2]], [a0[0], ya + 0.015, a0[2]], shade(PAL.teak, 0.85), [side, 0, 0]);
    }
    // her rubbing strake, black, along her side just under the deck
    for (let i = 0; i < N - 1; i++) {
      const pt = (m, y, out) => {
        const z = STATIONS[m];
        const p = skinAt(z, y, side);
        return [side * (half(z, y) + out), y, p.z];
      };
      const [y0, y1] = [1.0, 1.13];
      K.dark.facing(pt(i, y0, 0.05), pt(i + 1, y0, 0.05), pt(i + 1, y1, 0.05), pt(i, y1, 0.05), PAL.rubber, [side, 0, 0]);
      K.dark.facing(pt(i, y1, 0.05), pt(i + 1, y1, 0.05), pt(i + 1, y1, 0), pt(i, y1, 0), PAL.rubber, [0, 1, 0]);
      K.dark.facing(pt(i, y0, 0.05), pt(i + 1, y0, 0.05), pt(i + 1, y0, 0), pt(i, y0, 0), PAL.rubber, [0, -1, 0]);
    }
    // the bulwark's ends at the gangway
    if (side > 0) {
      for (const z of [GANG.z0, GANG.z1]) {
        const y = sheer(z);
        const o = half(z, DK);
        K.paint.facing([o, DK, z], [o - WALL, DK, z], [o - WALL, y, z], [o, y, z], PAL.white, [0, 0, z === GANG.z0 ? -1 : 1]);
        K.wood.facing([o + CAP, y - 0.04, z], [o - WALL, y - 0.04, z], [o - WALL, y + 0.015, z], [o + CAP, y + 0.015, z], PAL.teak, [0, 0, z === GANG.z0 ? -1 : 1]);
      }
    }
  }
  // her transom: flat, across her stern, from the keel up to her sheer
  {
    const z = ZS;
    const ys = rowsAt(z);
    for (let j = 0; j + 1 < ys.length; j++) {
      const w0 = half(z, ys[j]);
      const w1 = half(z, ys[j + 1]);
      K.paint.facing([-w0, ys[j], z], [w0, ys[j], z], [w1, ys[j + 1], z], [-w1, ys[j + 1], z], bandColor((ys[j] + ys[j + 1]) / 2), [0, 0, -1]);
    }
  }
  deck(ctx);
}

// The deck: the planking, between the bulwarks, from the transom to the
// stem, and its seams.
function deck(ctx) {
  const { K } = ctx;
  const inset = (z, side) => half(z, DK) - (side > 0 && z > GANG.z0 - 1e-6 && z < GANG.z1 + 1e-6 ? 0 : WALL);
  for (let i = 0; i + 1 < STATIONS.length; i++) {
    const [za, zb] = [STATIONS[i], STATIONS[i + 1]];
    const ta = za + lean(za, DK);
    const tb = zb + lean(zb, DK);
    const c = PAL.plank[i % 3];
    const wa = inset(za, 1);
    const wb = inset(zb, 1);
    const sa = inset(za, -1);
    const sb = inset(zb, -1);
    K.wood.facing([-sa, DK, ta], [wa, DK, ta], [wb, DK, tb], [-sb, DK, tb], c, [0, 1, 0]);
  }
}

// ── Her name ────────────────────────────────────────────────────────────────
// Along both bows, in letters laid on her side (following it round as it
// curves in toward the stem), and across her transom.
function hullNames(ctx) {
  const { K, name } = ctx;
  const L = layout(name);
  const H = 0.3; // m: the letters' height
  const y = 0.72;
  const px = Math.min(H / 7, 4.6 / (L.width + 1));
  const total = L.width * px;
  for (const side of [1, -1]) {
    // the skin at that height from z0 to z1, by arc length
    const z0 = 1.2;
    const z1 = 9.0;
    const table = [];
    let s = 0;
    let prev = null;
    for (let zn = z0; zn <= z1; zn += 0.04) {
      const p = skinAt(zn, y, side);
      if (prev) s += Math.hypot(p.x - prev.x, p.z - prev.z);
      table.push({ s, zn, x: p.x, z: p.z });
      prev = p;
    }
    // the name starts at the stern end on her starboard side and at the bow end
    // on her port, so it reads forward from outside on both
    const start = Math.max(0, Math.min(s - total, s * 0.5 - total / 2));
    const at = (u) => {
      // arc length u from the stern end of the lettered stretch
      const t = Math.min(s, Math.max(0, u));
      let i = 1;
      while (i < table.length - 1 && table[i].s < t) i++;
      const a = table[i - 1];
      const b = table[i];
      const f = b.s > a.s ? (t - a.s) / (b.s - a.s) : 0;
      return { zn: lerp(a.zn, b.zn, f), tx: b.x - a.x, tz: b.z - a.z };
    };
    for (const [i, j] of L.dots) {
      const u = side < 0 ? start + (i + 0.5) * px : start + total - (i + 0.5) * px;
      const q = at(u);
      const yj = y + H / 2 - (j + 0.5) * px;
      const p = skinAt(q.zn, yj, side);
      const tl = Math.hypot(q.tx, q.tz) || 1;
      const tx = (q.tx / tl) * px * 0.48;
      const tz = (q.tz / tl) * px * 0.48;
      const o = 0.006;
      const ox = side * o;
      const dy = px * 0.48;
      K.paint.facing([p.x + ox - tx, yj - dy, p.z - tz], [p.x + ox + tx, yj - dy, p.z + tz], [p.x + ox + tx, yj + dy, p.z + tz], [p.x + ox - tx, yj + dy, p.z - tz], PAL.ink, [side, 0, 0]);
    }
  }
  // across the transom: her name big, what she does small under it
  const big = 0.34 / 7;
  K.paint.words(name, 0, 1.12, ZS - 0.006, 0, -1, Math.min(big, 4.2 / (L.width + 1)), PAL.ink);
  K.paint.words('WHALE WATCHING', 0, 0.7, ZS - 0.006, 0, -1, 0.017, PAL.teal, { small: true });
}

// ── The cabin ───────────────────────────────────────────────────────────────
const CABIN = [[2.0, -6.2], [2.0, 3.0], [1.3, 4.1], [-1.3, 4.1], [-2.0, 3.0], [-2.0, -6.2]];
const ROOF = [[2.12, -6.32], [2.12, 3.02], [1.4, 4.22], [-1.4, 4.22], [-2.12, 3.02], [-2.12, -6.32]];
const SILL = DK + 0.95; // m: up to the window sills
const WIN_TOP = UP - 0.5; // m: the windows' tops
const DOOR_H = DK + 2.4; // m: the doors' tops
const CEIL = UP - 0.3; // m: the cabin's ceiling
const T = 0.1; // m: the cabin walls' thickness
const DOORS = { port: { z0: GANG.z0 + 0.2, z1: GANG.z1 - 0.2 }, starboard: { z0: 1.6, z1: 2.6 }, aft: { x0: -0.5, x1: 0.5 } };

// `n` windows of equal width between s0 and s1 along a wall, with pillars
// `pill` wide between them
function windowsIn(s0, s1, n, pill = 0.2) {
  const w = (s1 - s0 - (n - 1) * pill) / n;
  return Array.from({ length: n }, (_, i) => ({ s0: s0 + i * (w + pill), s1: s0 + i * (w + pill) + w, kind: 'win' }));
}

// One wall of the cabin from a to b (so that its outside is on the right of
// the way a→b seen from above), standing on the deck up to the roof, with its
// windows and doors. Returns the capsules for what is wall (not the doors).
function wall(ctx, a, b, open, g = {}) {
  const { K, solids } = ctx;
  const { y0 = DK, y1 = UP, sill = SILL, head = WIN_TOP, doorTop = DOOR_H, bottom = DK - 0.4 } = g;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / L;
  const uz = (b[1] - a[1]) / L;
  const nx = uz;
  const nz = -ux;
  const at = (s, off = 0) => [a[0] + ux * s + nx * off, a[1] + uz * s + nz * off];
  const piece = (s0, s1, y0, y1, thick = T, off = 0, outer = PAL.cabin, inner = PAL.cabinIn) => {
    const p = at(s0, off);
    const q = at(s1, off);
    K.paint.obox(p[0], p[1], q[0], q[1], y0, y1, thick, outer, inner, PAL.cabin);
  };
  const frame = (s0, s1, y0, y1, color = PAL.cabin) => {
    const f = 0.045;
    piece(s0 - f, s1 + f, y0 - f, y0, 0.05, 0.05, color, color);
    piece(s0 - f, s1 + f, y1, y1 + f, 0.05, 0.05, color, color);
    piece(s0 - f, s0, y0, y1, 0.05, 0.05, color, color);
    piece(s1, s1 + f, y0, y1, 0.05, 0.05, color, color);
  };
  const sorted = [...open].sort((p, q) => p.s0 - q.s0);
  let s = 0;
  const gaps = [];
  for (const o of sorted) {
    if (o.s0 > s + 1e-6) piece(s, o.s0, y0, y1);
    if (o.kind === 'win') {
      piece(o.s0, o.s1, y0, sill);
      piece(o.s0, o.s1, head, y1);
      const g0 = at(o.s0);
      const g1 = at(o.s1);
      K.glass.facing([g0[0], sill, g0[1]], [g1[0], sill, g1[1]], [g1[0], head, g1[1]], [g0[0], head, g0[1]], PAL.glass, [nx, 0, nz]);
      frame(o.s0, o.s1, sill, head);
      if (o.s1 - o.s0 > 1.05) {
        const m = (o.s0 + o.s1) / 2;
        piece(m - 0.015, m + 0.015, sill, head, 0.05, 0.02, PAL.cabin, PAL.cabin);
      }
      // the sill, a shelf inside
      const i0 = at(o.s0, -T / 2 - 0.05);
      const i1 = at(o.s1, -T / 2 - 0.05);
      K.paint.obox(i0[0], i0[1], i1[0], i1[1], sill - 0.02, sill + 0.02, 0.1, PAL.cabinIn, PAL.cabinIn, PAL.cabinIn);
    } else if (o.kind === 'door') {
      piece(o.s0, o.s1, doorTop, y1);
      // the door frame
      piece(o.s0 - 0.05, o.s0, y0, doorTop, 0.05, 0.05, PAL.steelDark, PAL.steelDark);
      piece(o.s1, o.s1 + 0.05, y0, doorTop, 0.05, 0.05, PAL.steelDark, PAL.steelDark);
      gaps.push(o);
    }
    s = o.s1;
  }
  if (s < L - 1e-6) piece(s, L, y0, y1);
  // the wall as capsules, between the doors
  let c0 = 0;
  for (const g of [...gaps, { s0: L, s1: L }]) {
    if (g.s0 > c0 + 0.05) {
      const p = at(c0);
      const q = at(g.s0);
      solidAt(solids, p[0], p[1], q[0], q[1], T / 2 + 0.01, bottom, y1);
    }
    c0 = g.s1;
  }
  return { at, L, nx, nz, ux, uz };
}

function cabin(ctx) {
  const { K } = ctx;
  // port: the windows aft of the door, the door at the gangway, the windows forward
  const portDoor = [DOORS.port.z0 - ZS_CAB, DOORS.port.z1 - ZS_CAB];
  wall(ctx, CABIN[0], CABIN[1], [...windowsIn(0.12, portDoor[0] - 0.08, 3), { s0: portDoor[0], s1: portDoor[1], kind: 'door' }, ...windowsIn(portDoor[1] + 0.08, 9.08, 3)]);
  wall(ctx, CABIN[1], CABIN[2], windowsIn(0.2, 1.1, 1));
  wall(ctx, CABIN[2], CABIN[3], windowsIn(0.15, 2.45, 2, 0.25));
  wall(ctx, CABIN[3], CABIN[4], windowsIn(0.2, 1.1, 1));
  // starboard: the stair's locker side, solid, and the door forward of it
  wall(ctx, CABIN[4], CABIN[5], [{ s0: 3.0 - DOORS.starboard.z1, s1: 3.0 - DOORS.starboard.z0, kind: 'door' }]);
  // aft: a door in the middle and a window either side
  wall(ctx, CABIN[5], CABIN[0], [...windowsIn(0.2, 1.4, 1), { s0: 2.0 + DOORS.aft.x0, s1: 2.0 + DOORS.aft.x1, kind: 'door' }, ...windowsIn(2.6, 3.8, 1)]);
  // the floor, the ceiling and its beams
  K.paint.poly(FLOOR, DK + 0.012, PAL.floor);
  for (let z = -6; z < 2.9; z += 0.5) K.paint.poly([[-1.9, z], [1.9, z], [1.9, z + 0.02], [-1.9, z + 0.02]], DK + 0.014, PAL.floorLine);
  K.paint.poly(ROOF.map(([x, z]) => [x, z]), CEIL, PAL.ceiling, true);
  for (const z of [-5.2, -3.4, -1.6, 0.2, 1.8, 3.2]) K.paint.obox(-1.9, z, 1.9, z, CEIL - 0.12, CEIL, 0.16, PAL.ceiling, PAL.ceiling, PAL.ceiling);
}
const FLOOR = [[1.9, -6.1], [1.9, 2.95], [1.25, 3.98], [-1.25, 3.98], [-1.9, 2.95], [-1.9, -6.1]]; // the cabin's floor, inside her walls
const ZS_CAB = CABIN[0][1]; // -6.2: where the port wall starts, to measure along it

// ── The roof, which is the observation deck's floor ─────────────────────────
function roof(ctx) {
  const { K } = ctx;
  // the deck's planking
  K.wood.poly(ROOF, UP, PAL.roofDeck[0]);
  const front = (x) => (Math.abs(x) <= 1.4 ? 4.22 : lerp(4.22, 3.02, (Math.abs(x) - 1.4) / 0.72));
  for (let x = -2.06; x <= 2.07; x += 0.15) {
    K.wood.quad([x - 0.006, UP + 0.003, -6.28], [x + 0.006, UP + 0.003, -6.28], [x + 0.006, UP + 0.003, front(x) - 0.04], [x - 0.006, UP + 0.003, front(x) - 0.04], [0, 1, 0], shade(PAL.roofDeck[0], 0.6));
  }
  // its fascia, teal, with a low lip round the edge
  for (let i = 0; i < ROOF.length; i++) {
    const a = ROOF[i];
    const b = ROOF[(i + 1) % ROOF.length];
    // (outside on the right of a→b)
    K.paint.obox(a[0], a[1], b[0], b[1], CEIL - 0.04, UP + 0.1, 0.08, PAL.teal, PAL.white, PAL.white);
  }
}

// ── Inside the cabin ────────────────────────────────────────────────────────
// Benches along the walls with a table in front of each length of them, a clear
// aisle down the middle, a little snack counter at the front, life jackets on
// the wall, and a board for the whales seen.
const BENCH = 0.5; // m: how deep a bench is
const SEAT = 0.42; // m: how high its seat is
const INNER = 1.94; // m: the cabin's inside, from her middle
function benchRun(ctx, side, z0, z1) {
  const { K, solids } = ctx;
  const [xa, xb] = side > 0 ? [INNER - BENCH, INNER] : [-INNER, -INNER + BENCH];
  K.paint.box(xa, DK, z0, xb, DK + SEAT - 0.1, z1, PAL.cabin, 'y-');
  K.dark.box(xa, DK + SEAT - 0.1, z0, xb, DK + SEAT, z1, PAL.vinyl);
  const [ba, bb] = side > 0 ? [INNER - 0.1, INNER] : [-INNER, -INNER + 0.1];
  K.dark.box(ba, DK + SEAT, z0, bb, DK + 0.95, z1, PAL.vinylEdge);
  // the seams of its cushions
  for (let z = z0 + 0.75; z < z1 - 0.3; z += 0.75) K.dark.box(xa, DK + SEAT + 0.001, z - 0.008, xb, DK + SEAT + 0.003, z + 0.008, PAL.vinylEdge);
  solidAt(solids, (xa + xb) / 2, z0 + 0.2, (xa + xb) / 2, z1 - 0.2, 0.28, DK - 0.2, DK + SEAT);
}
function tableAt(ctx, side, zc, len = 1.0) {
  const { K, solids } = ctx;
  const x = side * 1.1;
  const top = DK + 0.74;
  K.paint.box(x - 0.3, top - 0.04, zc - len / 2, x + 0.3, top, zc + len / 2, PAL.tableTop);
  K.dark.box(x - 0.31, top - 0.045, zc - len / 2 - 0.01, x + 0.31, top - 0.03, zc + len / 2 + 0.01, PAL.steelDark);
  K.metal.cyl(x, DK, zc, top - 0.04, 0.035, PAL.steelDark, 8);
  K.metal.cyl(x, DK, zc, DK + 0.03, 0.15, PAL.steelDark, 10);
  solidAt(solids, x, zc - len / 2 + 0.3, x, zc + len / 2 - 0.3, 0.32, DK - 0.2, top);
}
function interior(ctx) {
  const { K, solids } = ctx;
  benchRun(ctx, 1, -5.95, -2.15);
  benchRun(ctx, 1, -0.85, 2.55);
  benchRun(ctx, -1, -5.95, 1.45);
  for (const z of [-5.0, -3.3]) tableAt(ctx, 1, z);
  for (const z of [0.5, 1.9]) tableAt(ctx, 1, z);
  for (const z of [-4.9, -3.4, -1.9, -0.4]) tableAt(ctx, -1, z);
  // ceiling lights: flat white lamps between the beams
  for (const z of [-4.3, -2.5, -0.7, 1.0, 2.5]) for (const x of [-0.85, 0.85]) K.paint.cyl(x, CEIL - 0.014, z, CEIL, 0.13, col(0xfff6dc), 12);
  // exit signs over each door, inside
  for (const [x, z, nx, nz] of [[INNER, -1.5, -1, 0], [-INNER, 2.1, 1, 0], [0, -6.1, 0, 1]]) {
    const y = DOOR_H + 0.3;
    K.paint.panel(x + nx * 0.02, y, z + nz * 0.02, nx, nz, 0.5, 0.17, PAL.green);
    K.paint.words('EXIT', x + nx * 0.035, y, z + nz * 0.035, nx, nz, 0.016, PAL.white, {});
  }
  // the snack counter at the front, on the port side: a counter with a front,
  // a dark top, an urn, a till, a case of cookies, cups, and a menu board over
  const C = { x0: 0.2, x1: 1.66, z0: 2.7, z1: 3.3 };
  K.paint.box(C.x0, DK, C.z0, C.x1, DK + 1.0, C.z1, PAL.counter);
  K.paint.box(C.x0, DK + 0.1, C.z0 - 0.012, C.x1, DK + 0.9, C.z0, PAL.teal);
  K.dark.box(C.x0 - 0.03, DK + 1.0, C.z0 - 0.05, C.x1 + 0.03, DK + 1.04, C.z1, PAL.counterTop);
  K.metal.cyl(C.x0 + 0.3, DK + 1.04, 3.05, DK + 1.5, 0.12, PAL.steel, 10);
  K.metal.cyl(C.x0 + 0.3, DK + 1.5, 3.05, DK + 1.56, 0.08, PAL.steelDark, 8);
  K.dark.box(C.x0 + 0.62, DK + 1.04, 2.95, C.x0 + 0.86, DK + 1.2, 3.2, PAL.console);
  K.paint.box(C.x0 + 0.95, DK + 1.04, 2.85, C.x0 + 1.35, DK + 1.34, 3.2, col(0xd8d4c4));
  K.glass.box(C.x0 + 0.95, DK + 1.04, 2.82, C.x0 + 1.35, DK + 1.34, 2.85, PAL.glass);
  for (let i = 0; i < 5; i++) K.dark.cyl(C.x0 + 1.0 + (i % 3) * 0.1, DK + 1.06 + 0.07 * Math.floor(i / 3), 3.0, DK + 1.1 + 0.07 * Math.floor(i / 3), 0.045, col(0xc08a4a), 8);
  for (let i = 0; i < 6; i++) K.paint.cyl(C.x0 + 0.14 + (i % 3) * 0.07, DK + 1.04, 2.82 + Math.floor(i / 3) * 0.08, DK + 1.14, 0.03, PAL.white, 8);
  // (the cups, the menu board)
  K.dark.box(C.x0 + 0.1, DK + 2.28, 3.62, C.x1, DK + 2.9, 3.66, PAL.console);
  K.paint.words('SNACKS', (C.x0 + C.x1) / 2, DK + 2.72, 3.612, 0, -1, 0.02, PAL.white);
  K.paint.words('COFFEE 3', (C.x0 + C.x1) / 2, DK + 2.5, 3.612, 0, -1, 0.012, PAL.yellow, { small: true });
  K.paint.words('COOKIES 2', (C.x0 + C.x1) / 2, DK + 2.38, 3.612, 0, -1, 0.012, PAL.yellow, { small: true });
  solidAt(solids, C.x0 + 0.3, (C.z0 + C.z1) / 2, C.x1 - 0.3, (C.z0 + C.z1) / 2, 0.38, DK - 0.2, DK + 1.04);

  // life jackets on the starboard wall, aft: orange vests on a rail
  for (let i = 0; i < 6; i++) {
    const z = -5.6 + i * 0.28;
    K.dark.box(-INNER, DK + 1.2, z - 0.1, -INNER + 0.1, DK + 1.7, z + 0.1, PAL.lifeOrange);
    K.dark.box(-INNER + 0.095, DK + 1.2, z - 0.025, -INNER + 0.105, DK + 1.7, z - 0.012, PAL.rubber);
  }
  K.metal.rod([-INNER + 0.03, DK + 1.74, -5.8], [-INNER + 0.03, DK + 1.74, -3.85], 0.014, PAL.steel, 6);
  K.paint.words('LIFE JACKETS', -INNER + 0.02, DK + 1.88, -4.8, 1, 0, 0.018, PAL.lifeOrange);
  // the board of whales seen, and a chart of who is who
  const bz = -2.6;
  K.paint.box(-INNER, DK + 1.15, bz - 0.75, -INNER + 0.03, DK + 2.35, bz + 0.75, col(0xf4f4ee));
  K.paint.words('WHALES SEEN TODAY', -INNER + 0.032, DK + 2.2, bz, 1, 0, 0.014, PAL.ink);
  const species = [['ORCA', PAL.ink, 3], ['HUMPBACK', PAL.teal, 4], ['MINKE', PAL.orange, 1], ['GRAY', col(0x6a6a66), 0], ['DOLPHIN', PAL.vinyl, 2]];
  species.forEach(([label, c, n], i) => {
    const y = DK + 2.0 - i * 0.16;
    K.paint.words(label, -INNER + 0.032, y, bz - 0.38, 1, 0, 0.011, PAL.ink, { small: true });
    for (let t = 0; t < n; t++) K.paint.box(-INNER + 0.03, y - 0.04, bz + 0.1 + t * 0.14, -INNER + 0.036, y + 0.04, bz + 0.1 + t * 0.14 + 0.1, c);
  });
  const cz = -0.5;
  K.paint.box(-INNER, DK + 1.15, cz - 0.55, -INNER + 0.03, DK + 2.35, cz + 0.55, col(0xe9eee8));
  K.paint.words('WHO IS WHO', -INNER + 0.032, DK + 2.2, cz, 1, 0, 0.012, PAL.teal);
  const mk = (pts, yy, zz, w, c) => K.paint.shape(pts, [-INNER + 0.034, yy, zz], [0, 0, w], [0, w, 0], c, [1, 0, 0]);
  mk(ORCA, DK + 1.9, cz, 0.7, PAL.ink);
  mk(HUMPBACK, DK + 1.55, cz, 0.7, PAL.teal);
  // a clock over the aft door, the fire extinguisher by the port door
  K.paint.cyl(0.9, DK + 3.3, -6.12, DK + 3.34, 0.17, PAL.white, 16);
  K.metal.cyl(INNER - 0.1, DK + 0.9, -2.3, DK + 1.35, 0.07, PAL.red, 10);
}

// ── The stair ───────────────────────────────────────────────────────────────
// Up the outside of the cabin on her starboard side from her stern deck to a
// landing on the observation deck, shallow, with a locker under it.
const STAIR = { x0: -2.92, x1: -2.06, z0: -5.9, z1: 0.1, steps: 17 };
const LANDING = { x0: -2.96, x1: -2.12, z0: 0.1, z1: 1.3 };
const stairY = (z) => DK + ((z - STAIR.z0) * (UP - DK)) / (STAIR.z1 - STAIR.z0);
function stair(ctx) {
  const { K } = ctx;
  const S = STAIR;
  const run = (S.z1 - S.z0) / S.steps;
  const rise = (UP - DK) / S.steps;
  for (let k = 0; k < S.steps; k++) {
    const za = S.z0 + k * run;
    const y = DK + (k + 0.5) * rise;
    K.wood.box(S.x0, y - 0.04, za - 0.03, S.x1, y, za + run, PAL.teakLight, 'z-');
    K.dark.box(S.x0, y, za - 0.03, S.x1, y + 0.006, za + 0.04, PAL.rubber);
    K.paint.box(S.x0, y - rise, za - 0.012, S.x1, y - 0.04, za, PAL.white, 'z+');
  }
  // the outer side: a white panel from the deck to the treads, a wedge, with the
  // doors of the lockers on it; the end of the wedge at the head
  const f = (x, z, y) => [x, y, z];
  K.paint.facing(f(S.x0, S.z0, DK), f(S.x0, S.z1, DK), f(S.x0, S.z1, UP - 0.04), f(S.x0, S.z1, UP - 0.04), PAL.white, [-1, 0, 0]);
  K.paint.facing(f(S.x0, S.z1, DK), f(S.x1, S.z1, DK), f(S.x1, S.z1, UP - 0.04), f(S.x0, S.z1, UP - 0.04), PAL.white, [0, 0, 1]);
  for (const [za, zb] of [[-3.9, -2.9], [-2.7, -1.7], [-1.5, -0.5]]) {
    const top = Math.min(DK + 1.4, stairY(za) - 0.2);
    if (top < DK + 0.4) continue;
    const x = S.x0 - 0.008;
    K.paint.facing(f(x, za, DK + 0.12), f(x, zb, DK + 0.12), f(x, zb, top), f(x, za, top), shade(PAL.white, 0.9), [-1, 0, 0]);
    for (let y = DK + 0.2; y < top - 0.08; y += 0.1) K.paint.facing(f(x - 0.004, za + 0.08, y), f(x - 0.004, zb - 0.08, y), f(x - 0.004, zb - 0.08, y + 0.03), f(x - 0.004, za + 0.08, y + 0.03), shade(PAL.white, 0.7), [-1, 0, 0]);
    K.metal.rod(f(x - 0.012, zb - 0.1, DK + 0.5), f(x - 0.012, zb - 0.1, DK + 0.75), 0.012, PAL.steel, 5);
  }
  // the head's end, written on
  K.paint.words('LIFE JACKETS', -2.5, DK + 2.2, 0.112, 0, 1, 0.022, PAL.lifeOrange);
  // its handrails: along the cabin wall, and posted along the outer edge
  const hr = (x, z0, z1, h, r) => K.metal.rod([x, stairY(z0) + h, z0], [x, stairY(z1) + h, z1], r, PAL.steel, 6);
  hr(-2.08, S.z0, S.z1, 0.95, 0.024);
  for (let z = S.z0 + 0.3; z < S.z1; z += 1.5) K.metal.rod([-2.05, stairY(z) + 0.95, z], [-2.1, stairY(z) + 0.95, z], 0.016, PAL.steel, 5);
  railRun(K.metal, [[-2.94, S.z0, DK, 1.0], [-2.94, S.z1, UP, 1.0]], { post: 1.0, mids: [0.5] });
  // the landing at the top, over the side deck
  const L = LANDING;
  K.wood.poly([[L.x0, L.z0], [L.x1, L.z0], [L.x1, L.z1], [L.x0, L.z1]], UP, PAL.roofDeck[1]);
  K.paint.obox(L.x0 - 0.03, L.z0, L.x0 - 0.03, L.z1 + 0.03, UP - 0.3, UP + 0.1, 0.08, PAL.teal, PAL.white, PAL.white);
  K.paint.obox(L.x0 - 0.03, L.z1 + 0.03, L.x1, L.z1 + 0.03, UP - 0.3, UP + 0.1, 0.08, PAL.teal, PAL.white, PAL.white);
  K.paint.box(L.x0 - 0.04, DK, L.z1 - 0.05, L.x0 + 0.06, UP - 0.3, L.z1 + 0.05, PAL.white);
}

// ── The wheelhouse ──────────────────────────────────────────────────────────
// On the observation deck, forward: windows all round, the console across the
// front with the wheel before where the skipper stands, and a mast over it.
const WX = 1.2; // m: the wheelhouse's half-width, which leaves a walk 0.7 m wide either side of it on the roof
const WH = [[WX, 1.3], [WX, 2.75], [WX - 0.4, 3.4], [-(WX - 0.4), 3.4], [-WX, 2.75], [-WX, 1.3]];
const WH_TOP = UP + 2.1;
const WH_GEO = { y0: UP, y1: WH_TOP, sill: UP + 0.85, head: UP + 1.95, doorTop: UP + 2.0, bottom: UP - 0.3 };
const HELM = { x: 0, z: 2.9, y: UP + 1.0 }; // the middle of the wheel
const CAPTAIN = { x: 0, z: 2.6 }; // where the skipper stands: the wheel is 0.3 m in front of him, 1 m up (crew.js's atTheWheel)

function wheelhouse(ctx) {
  const { K } = ctx;
  wall(ctx, WH[0], WH[1], windowsIn(0.15, 1.3, 1), WH_GEO);
  wall(ctx, WH[1], WH[2], windowsIn(0.1, 0.66, 1), WH_GEO);
  wall(ctx, WH[2], WH[3], windowsIn(0.1, 1.5, 2, 0.15), WH_GEO);
  wall(ctx, WH[3], WH[4], windowsIn(0.1, 0.66, 1), WH_GEO);
  wall(ctx, WH[4], WH[5], windowsIn(0.15, 1.3, 1), WH_GEO);
  wall(ctx, WH[5], WH[0], windowsIn(0.12, 0.69, 1).concat(windowsIn(1.71, 2.28, 1)), WH_GEO);
  // the door in the back, shut: teal, a little window, a handle, a step
  K.paint.box(-0.43, UP, 1.24, 0.43, UP + 1.95, 1.3, PAL.teal);
  K.glass.box(-0.2, UP + 1.25, 1.235, 0.2, UP + 1.75, 1.24, PAL.glass);
  K.metal.rod([0.34, UP + 0.95, 1.22], [0.34, UP + 1.2, 1.22], 0.014, PAL.steel, 6);
  // the roof, with a deep teal fascia and a little overhang
  const out = WH.map(([x, z]) => [x + Math.sign(x) * 0.15, z + (z < 2 ? -0.15 : z > 3 ? 0.15 : 0.0)]);
  K.paint.poly(out, WH_TOP + 0.08, PAL.white);
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    const b = out[(i + 1) % out.length];
    K.paint.obox(a[0], a[1], b[0], b[1], WH_TOP - 0.02, WH_TOP + 0.08, 0.05, PAL.teal, PAL.white, PAL.white);
  }
  K.paint.poly(out, WH_TOP - 0.02, PAL.ceiling, true);
  // the console across the front: a dark desk with the screens in it
  const C = { z0: 3.0, z1: 3.32, h: UP + 0.95 };
  K.dark.prism([[-0.7, 3.08], [0.7, 3.08], [0.7, 3.36], [-0.7, 3.36]], UP, C.h, PAL.console, PAL.console);
  K.dark.prism([[-1.0, 2.4], [-0.7, 3.08], [-0.7, 3.36], [-1.0, 2.78]], UP, C.h - 0.05, PAL.console, PAL.console);
  K.dark.prism([[1.0, 2.4], [0.7, 3.08], [0.7, 3.36], [1.0, 2.78]], UP, C.h - 0.05, PAL.console, PAL.console);
  // (the screens: two, tilted up toward the skipper, and the little ones)
  for (const [x, w] of [[-0.45, 0.4], [0.4, 0.4]]) {
    K.dark.facing([x - w / 2, C.h, 3.14], [x + w / 2, C.h, 3.14], [x + w / 2, C.h + 0.26, 3.28], [x - w / 2, C.h + 0.26, 3.28], PAL.console, [0, 0.5, -1]);
    K.glass.facing([x - w / 2 + 0.03, C.h + 0.02, 3.147], [x + w / 2 - 0.03, C.h + 0.02, 3.147], [x + w / 2 - 0.03, C.h + 0.24, 3.273], [x - w / 2 + 0.03, C.h + 0.24, 3.273], PAL.screen, [0, 0.5, -1]);
  }
  K.paint.box(-0.15, C.h, 3.12, 0.15, C.h + 0.1, 3.26, col(0xd8dcdc));
  // the compass in its binnacle, and the throttles at the right hand
  K.metal.cyl(-0.58, C.h, 2.95, C.h + 0.16, 0.07, PAL.steelDark, 8);
  K.paint.ball(-0.58, C.h + 0.18, 2.95, 0.08, col(0xe8e2c8), 6);
  for (const dx of [0, 0.07]) K.dark.rod([0.5 + dx, C.h, 2.97], [0.5 + dx, C.h + 0.13, 2.9], 0.012, PAL.red, 5, true);
  K.paint.box(0.42, C.h, 2.95, 0.64, C.h + 0.04, 3.08, PAL.console);
  // the radio and a shelf over the front windows
  K.dark.box(-0.4, UP + 1.55, 1.34, 0.4, UP + 1.7, 1.45, PAL.console);
  for (let i = 0; i < 5; i++) K.paint.box(-0.35 + i * 0.16, UP + 1.58, 1.345, -0.35 + i * 0.16 + 0.1, UP + 1.65, 1.35, i % 2 ? PAL.green : PAL.yellow);

  // the mast: a tapering pole from the roof, a crosstree with the radar, a
  // dome, aerials, the lights at its head
  const M = { x: 0, z: 2.1, y: WH_TOP + 0.08 };
  K.metal.cyl(M.x, M.y, M.z, M.y + 0.12, 0.14, PAL.steelDark, 10);
  K.paint.cyl(M.x, M.y + 0.1, M.z, M.y + 2.6, 0.07, PAL.white, 10, 0.045);
  K.paint.box(M.x - 0.55, M.y + 1.55, M.z - 0.03, M.x + 0.55, M.y + 1.6, M.z + 0.03, PAL.white);
  K.metal.rod([M.x - 0.45, M.y + 1.57, M.z], [M.x, M.y + 0.2, M.z + 0.4], 0.01, PAL.steelDark, 4);
  K.metal.rod([M.x + 0.45, M.y + 1.57, M.z], [M.x, M.y + 0.2, M.z + 0.4], 0.01, PAL.steelDark, 4);
  // the radar: a bar on a pedestal, turned a little
  K.metal.cyl(M.x, M.y + 1.6, M.z + 0.02, M.y + 1.78, 0.07, PAL.steelDark, 8);
  K.paint.box(M.x - 0.6, M.y + 1.78, M.z - 0.05, M.x + 0.6, M.y + 1.9, M.z + 0.09, col(0xd0d4d2));
  // aerials and the dome of the satellite compass
  K.metal.rod([M.x - 0.5, M.y + 1.6, M.z], [M.x - 0.5, M.y + 3.0, M.z], 0.008, PAL.steel, 4);
  K.metal.rod([M.x + 0.5, M.y + 1.6, M.z], [M.x + 0.5, M.y + 2.5, M.z], 0.008, PAL.steel, 4);
  K.metal.rod([M.x, M.y + 2.6, M.z], [M.x, M.y + 3.2, M.z], 0.008, PAL.steel, 4);
  K.paint.ball(M.x + 0.55, M.y + 0.2, M.z + 0.7, 0.2, PAL.white, 8);
  K.metal.cyl(M.x + 0.55, M.y, M.z + 0.7, M.y + 0.1, 0.1, PAL.steelDark, 8);
  K.paint.ball(M.x - 0.5, M.y + 0.12, M.z - 0.1, 0.1, PAL.white, 6);
  ctx.mast = M;
  // a work lamp at the front edge of the roof, and a horn
  K.dark.box(-0.2, WH_TOP + 0.08, 3.45, 0.2, WH_TOP + 0.2, 3.58, PAL.console);
  K.paint.box(-0.18, WH_TOP + 0.2, 3.45, 0.18, WH_TOP + 0.34, 3.55, col(0xfff6dc));
  // solids for the console: you can't walk into the glass
  solidAt(ctx.solids, -0.6, 3.22, 0.6, 3.22, 0.3, UP - 0.1, C.h);
}

// ── On the observation deck ─────────────────────────────────────────────────
const ROOF_RAIL = [[-2.07, 0.1], [-2.07, -6.27], [2.07, -6.27], [2.07, 3.0], [1.37, 4.17], [-1.37, 4.17], [-2.07, 3.0], [-2.07, 1.3], [-2.94, 1.3], [-2.94, 0.1]];
const RAIL_H = 1.05; // m: a rail's height over the deck it stands on
function upperDeck(ctx) {
  const { K, solids } = ctx;
  railRun(K.metal, ROOF_RAIL.map(([x, z]) => [x, z, UP + 0.1, RAIL_H - 0.1]), { post: 1.1, mids: [0.35, 0.68] });
  railSolids(solids, ROOF_RAIL, UP);
  // benches along both sides, facing out, teak slats on white legs
  for (const side of [1, -1]) {
    const x0 = side > 0 ? 1.58 : -2.0;
    const x1 = side > 0 ? 2.0 : -1.58;
    const z0 = -5.6;
    const z1 = -0.3;
    for (let i = 0; i < 5; i++) {
      const a = x0 + i * ((x1 - x0) / 5);
      K.wood.box(a + 0.008, UP + 0.4, z0, a + (x1 - x0) / 5 - 0.008, UP + 0.43, z1, PAL.teak);
    }
    const bx = side > 0 ? x0 : x1 - 0.06;
    for (let i = 0; i < 4; i++) {
      const a = UP + 0.5 + i * 0.1;
      K.wood.box(bx, a, z0, bx + 0.06, a + 0.07, z1, PAL.teak);
    }
    for (const z of [z0 + 0.1, (z0 + z1) / 2, z1 - 0.1]) {
      K.paint.box(x0 + 0.02, UP, z - 0.04, x1 - 0.02, UP + 0.4, z + 0.04, PAL.white);
      K.paint.box(bx, UP + 0.43, z - 0.04, bx + 0.06, UP + 0.9, z + 0.04, PAL.white);
    }
    solidAt(solids, (x0 + x1) / 2, z0 + 0.2, (x0 + x1) / 2, z1 - 0.2, 0.24, UP - 0.2, UP + 0.42);
    // a life ring on the rail beside it
    K.paint.ring([side * 2.0, UP + 0.62, -2.9], [1, 0, 0], 0.27, 0.065, PAL.white, PAL.lifeOrange, 20, 6);
  }
  // the life raft in its cradle across the back, white with an orange band
  const R = { x: 0, z: -5.45, y: UP + 0.42 };
  K.paint.lying('x', R.x, R.y, R.z, 1.5, 0.3, PAL.cream, 12);
  K.paint.lying('x', R.x, R.y, R.z, 0.2, 0.31, PAL.lifeOrange, 12);
  for (const x of [-0.5, 0.5]) {
    K.paint.box(x - 0.1, UP, R.z - 0.25, x + 0.1, UP + 0.2, R.z + 0.25, PAL.white);
    K.dark.rod([x - 0.08, R.y + 0.32, R.z], [x + 0.08, R.y + 0.32, R.z], 0.02, PAL.rubber, 4);
  }
  K.paint.words('LIFE RAFT', 0.45, R.y, R.z + 0.304, 0, 1, 0.014, PAL.ink, { small: true });
  solidAt(solids, -0.6, R.z, 0.6, R.z, 0.34, UP - 0.1, UP + 0.75);
  // the exhaust stack, behind the wheelhouse: a casing, a pipe, a band, a cap
  const E = { x: 0.85, z: 0.62 };
  K.paint.prism([[E.x - 0.3, E.z - 0.3], [E.x + 0.3, E.z - 0.3], [E.x + 0.3, E.z + 0.3], [E.x - 0.3, E.z + 0.3]], UP, UP + 0.55, PAL.white, PAL.white);
  K.dark.cyl(E.x, UP + 0.55, E.z, UP + 1.95, 0.17, col(0x3b3f43), 12, 0.15);
  K.paint.cyl(E.x, UP + 1.5, E.z, UP + 1.7, 0.172, PAL.teal, 12, 0.165);
  K.metal.cyl(E.x, UP + 1.95, E.z, UP + 2.0, 0.19, PAL.steelDark, 12);
  K.metal.cyl(E.x, UP + 2.08, E.z, UP + 2.12, 0.2, PAL.steelDark, 12);
  K.metal.rod([E.x - 0.12, UP + 2.0, E.z], [E.x - 0.12, UP + 2.1, E.z], 0.01, PAL.steelDark, 4);
  K.metal.rod([E.x + 0.12, UP + 2.0, E.z], [E.x + 0.12, UP + 2.1, E.z], 0.01, PAL.steelDark, 4);
  solidAt(solids, E.x, E.z, E.x, E.z, 0.34, UP - 0.1, UP + 2.0);
  // a vent cowl and a hatch in the deck
  K.paint.cyl(-0.9, UP, 0.7, UP + 0.4, 0.1, PAL.white, 10);
  K.paint.cyl(-0.9, UP + 0.4, 0.7, UP + 0.42, 0.13, PAL.white, 10);
  K.paint.box(-0.4, UP, -0.4, 0.4, UP + 0.07, 0.4, PAL.white);
  K.dark.box(-0.38, UP + 0.07, -0.38, 0.38, UP + 0.075, 0.38, shade(PAL.white, 0.7));
  // the nav lights, side lights at the wheelhouse's corners: red to port, green to starboard
}

// ── The main deck: rails, floors, and what is stowed on it ──────────────────
// Where the inside of her bulwark is at a true z (not a station's), halved.
function innerHalf(z) {
  let zn = z;
  for (let i = 0; i < 4; i++) zn = z - lean(zn, DK);
  return Math.max(0, half(zn, DK) - WALL);
}
// The points of a rail along one side of her from za to zb, [x, z, y0, h]: on
// her capping rail, every `step` m round the curve of her.
function sideRail(side, za, zb, step = 1.1) {
  const dense = [];
  const n = Math.max(2, Math.ceil(Math.abs(zb - za) / 0.2));
  for (let i = 0; i <= n; i++) {
    const zn = lerp(za, zb, i / n);
    const y = sheer(zn);
    const top = DK + Math.max(1.07, y - DK + 0.4);
    dense.push([side * (half(zn, y) - 0.045), zn + lean(zn, y), y, top - y]);
  }
  return resample(dense, step);
}
// her four rails: round the stern from the gangway to the foot of the stair,
// and round the bow from the gangway back to the head of it (the stair has its
// own side)
function mainRails() {
  const aftPort = sideRail(1, ZS + 0.06, GANG.z0).reverse(); // gangway → stern
  const aftStbd = sideRail(-1, ZS + 0.06, STAIR.z0);
  const xs = aftPort[aftPort.length - 1][0];
  const transom = [[xs, ZS + 0.06, sheer(ZS), DK + 1.07 - sheer(ZS)], [-xs, ZS + 0.06, sheer(ZS), DK + 1.07 - sheer(ZS)]];
  const stern = [...aftPort, ...transom, ...aftStbd];
  const foreP = sideRail(1, GANG.z1, STEM - 0.01);
  const foreS = sideRail(-1, STAIR.z1, STEM - 0.01).reverse();
  return { stern, bow: [...foreP, ...foreS] };
}

function decks(ctx) {
  const { K, solids } = ctx;
  const rails = mainRails();
  for (const run of [rails.stern, rails.bow]) {
    railRun(K.metal, run, { post: 99, mids: [0.3, 0.62] });
    railSolids(solids, run.map((p) => [p[0] + Math.sign(p[0]) * 0.05 * Math.min(1, Math.abs(p[0]) / 0.3), p[1]]), DK);
  }
  // her gangway: stout posts either side of the opening, and the chain that
  // closes it when no plank is out (parts.chain)
  const gate = (z) => {
    const y = sheer(z);
    const x = half(z, y) - 0.045;
    K.metal.rod([x, y, z], [x, DK + 1.1, z], 0.04, PAL.steel, 8, true);
    K.metal.ball(x, DK + 1.12, z, 0.045, PAL.steel, 5);
    return x;
  };
  ctx.gateX = gate(GANG.z0);
  gate(GANG.z1);
  // the floor of her: rows of capsules across her, from her stern to her stem,
  // as wide as her deck is inside her bulwark
  for (let z = ZS + 0.15; z < 10.4; ) {
    const e = Math.min(innerHalf(z - 0.5), innerHalf(z), innerHalf(z + 0.5));
    const r = Math.min(1.3, Math.max(0.2, e - 0.05));
    if (e > 0.12) solidAt(solids, -(e - r), z, e - r, z, r, -BOAT.draft, DK, DK, { surface: 'boards' });
    z += Math.max(0.25, r * 0.8);
  }
  // ...and out through the gangway to where the pier head is
  solidAt(solids, 2.7, GANGWAY.z, HALF_BEAM + FENDER + 0.8, GANGWAY.z, 0.62, DK - 0.5, DK, DK, { surface: 'boards' });
  // the observation deck's floor, the cabin's roof, and the landing
  for (let z = ZS_CAB - 0.1; z < 4.3; ) {
    const e = z < 3.02 ? 2.12 : lerp(2.12, 1.4, Math.min(1, (z - 3.02) / 1.2));
    const e2 = Math.min(e, z + 0.9 < 3.02 ? 2.12 : lerp(2.12, 1.4, Math.min(1, (z + 0.9 - 3.02) / 1.2)));
    const r = Math.min(1.0, Math.max(0.2, e2 - 0.15));
    solidAt(solids, -(e2 - r), z, e2 - r, z, r, UP - 0.3, UP, UP, { surface: 'boards' });
    z += r * 1.3;
  }
  solidAt(solids, (LANDING.x0 + LANDING.x1) / 2, (LANDING.z0 + LANDING.z1) / 2, (LANDING.x0 + LANDING.x1) / 2, (LANDING.z0 + LANDING.z1) / 2 + 0.0, 0.62, UP - 0.3, UP, UP, { surface: 'boards' });
  // the stair, as a ramp, and its outer side as a rail you can't climb over
  solidAt(solids, (STAIR.x0 + STAIR.x1) / 2, STAIR.z0, (STAIR.x0 + STAIR.x1) / 2, STAIR.z1, 0.45, DK - 0.4, DK, UP, { surface: 'boards' });
  solidAt(solids, -2.96, STAIR.z0, -2.96, STAIR.z1, 0.05, DK - 0.4, DK + 2.2, UP + 2.2);
  // and a stout column under the landing's corner
  solidAt(solids, -2.94, 1.3, -2.94, 1.3, 0.08, DK - 0.4, UP);

  fittings(ctx);
}

function fittings(ctx) {
  const { K, solids } = ctx;
  // fenders hung over her sides: white, from her capping rail on a line
  const fender = (side, z) => {
    const x = side * (half(z, DK) + 0.16);
    K.paint.cyl(x, DK - 0.4, z, DK + 0.3, 0.14, col(0xf2f2ee), 10);
    K.paint.ball(x, DK + 0.3, z, 0.14, col(0xf2f2ee), 5);
    K.paint.ball(x, DK - 0.4, z, 0.14, col(0xf2f2ee), 5);
    K.dark.rod([x, DK + 0.46, z], [side * (half(z, sheer(z)) - 0.03), sheer(z) + 0.02, z], 0.012, PAL.cream, 4);
  };
  for (const z of [-7.0, -4.2, 1.4, 3.8]) fender(1, z);
  for (const z of [-7.0, 1.4, 3.8]) fender(-1, z);
  // mooring cleats on the deck at her quarters and amidships, and a fairlead
  // through her bulwark by each
  const cleat = (side, z) => {
    const x = side * (innerHalf(z) - 0.22);
    K.metal.box(x - 0.04, DK, z - 0.17, x + 0.04, DK + 0.035, z + 0.17, PAL.steelDark);
    K.metal.box(x - 0.025, DK + 0.035, z - 0.17, x + 0.025, DK + 0.09, z - 0.04, PAL.steelDark);
    K.metal.box(x - 0.025, DK + 0.035, z + 0.04, x + 0.025, DK + 0.09, z + 0.17, PAL.steelDark);
    K.metal.box(x - 0.025, DK + 0.075, z - 0.17, x + 0.025, DK + 0.105, z + 0.17, PAL.steelDark);
    const y = sheer(z);
    const hx = half(z, y);
    K.metal.box(Math.min(side * (hx - 0.1), side * (hx + 0.05)), y - 0.04, z - 0.12, Math.max(side * (hx - 0.1), side * (hx + 0.05)), y + 0.03, z + 0.12, PAL.steelDark);
  };
  for (const z of [-9.0, -3.4, 4.0, 6.4]) {
    cleat(-1, z);
    if (z < GANG.z0 - 0.6 || z > GANG.z1 + 0.6) cleat(1, z);
  }
  // the stern deck: benches against the transom, the flag, the stern light,
  // a coil of rope, a box, and the extinguisher by the cabin
  for (const side of [1, -1]) {
    const x0 = side > 0 ? 0.5 : -2.15;
    const x1 = side > 0 ? 2.15 : -0.5;
    K.paint.box(x0, DK, -10.3, x1, DK + 0.3, -9.85, PAL.white);
    K.wood.box(x0 - 0.02, DK + 0.3, -10.32, x1 + 0.02, DK + 0.34, -9.82, PAL.teak);
    solidAt(solids, (x0 + x1) / 2 - 0.3, -10.05, (x0 + x1) / 2 + 0.3, -10.05, 0.3, DK - 0.2, DK + 0.34);
  }
  const FL = { z: -10.25, top: DK + 2.3 };
  K.metal.rod([0, DK + 0.34, FL.z], [0, FL.top, FL.z], 0.024, PAL.steel, 8, true);
  K.metal.ball(0, FL.top + 0.03, FL.z, 0.04, col(0xd8b050), 5);
  // the flag, teal with a whale's tail, streaming to starboard from the staff's head
  {
    const fw = 0.9; // m: how far it flies
    const fh = 0.58;
    const y0 = FL.top - 0.04;
    for (const side of [1, -1]) {
      const z = FL.z + side * 0.003;
      K.paint.facing([-0.03, y0, z], [-0.03 - fw, y0 + 0.02, z], [-0.03 - fw, y0 - fh * 0.97, z], [-0.03, y0 - fh, z], PAL.teal, [0, 0, side]);
      K.paint.shape(FLUKE, [-0.03 - fw * 0.5, y0 - fh * 0.92, FL.z + side * 0.008], [-side * 0.5, 0, 0], [0, 0.52, 0], PAL.white, [0, 0, side]);
    }
  }
  K.paint.ring([1.35, DK + 0.05, -8.7], [0, 1, 0], 0.22, 0.06, PAL.cream, shade(PAL.cream, 0.82), 14, 5);
  K.paint.box(-2.0, DK, -9.0, -1.1, DK + 0.5, -8.4, PAL.teal);
  K.wood.box(-2.02, DK + 0.5, -9.02, -1.08, DK + 0.54, -8.38, PAL.teak);
  K.paint.words('FENDERS', -1.55, DK + 0.25, -8.398, 0, 1, 0.016, PAL.white, { small: true });
  solidAt(solids, -2.0, -8.7, -1.2, -8.7, 0.32, DK - 0.2, DK + 0.54);
  K.paint.cyl(1.7, DK, -6.35, DK + 0.4, 0.06, PAL.red, 10);
  // life rings: one on the transom rail, one by the gangway
  K.paint.ring([1.0, DK + 0.75, -10.2], [0, 0, 1], 0.28, 0.065, PAL.white, PAL.lifeOrange, 20, 6);
  K.paint.ring([2.88, DK + 0.75, 0.9], [1, 0, 0], 0.28, 0.065, PAL.white, PAL.lifeOrange, 20, 6);
  // the bow: lockers to sit on either side, a hatch, the windlass with its
  // chain, a samson post, a pole for the jack
  for (const side of [1, -1]) {
    const x0 = side > 0 ? 1.1 : -1.8;
    const x1 = side > 0 ? 1.8 : -1.1;
    K.paint.box(x0, DK, 5.2, x1, DK + 0.38, 5.9, PAL.white);
    K.wood.box(x0 - 0.02, DK + 0.38, 5.18, x1 + 0.02, DK + 0.42, 5.92, PAL.teak);
    solidAt(solids, (x0 + x1) / 2, 5.55, (x0 + x1) / 2, 5.55, 0.37, DK - 0.2, DK + 0.42);
  }
  K.wood.box(-0.4, DK, 5.4, 0.4, DK + 0.07, 6.2, PAL.teak);
  K.metal.box(-0.33, DK + 0.07, 5.47, 0.33, DK + 0.085, 6.13, PAL.steelDark);
  K.metal.box(-0.28, DK, 8.05, 0.28, DK + 0.32, 8.55, PAL.steelDark);
  K.metal.lying('x', 0, DK + 0.4, 8.3, 0.7, 0.09, PAL.steel, 10);
  K.metal.line([[0, DK + 0.4, 8.55], [0, DK + 0.06, 9.0], [0, DK + 0.03, 9.35]], 0.02, PAL.steelDark, 4);
  K.metal.cyl(0, DK, 9.35, DK + 0.38, 0.07, PAL.steel, 10);
  K.metal.cyl(0, DK + 0.38, 9.35, DK + 0.4, 0.1, PAL.steel, 10);
  solidAt(solids, 0, 8.3, 0, 8.3, 0.34, DK - 0.2, DK + 0.4);
  // the jackstaff at the stem, with a little pennant
  const jz = 9.75 + lean(9.75, DK + 1.0);
  K.metal.rod([0, DK + 0.1, jz], [0, DK + 1.9, jz], 0.014, PAL.steel, 6);
  K.paint.tri([0, DK + 1.9, jz], [0, DK + 1.62, jz], [0, DK + 1.76, jz - 0.55], PAL.orange, [1, 0, 0]);
  K.paint.tri([0, DK + 1.9, jz], [0, DK + 1.76, jz - 0.55], [0, DK + 1.62, jz], PAL.orange, [-1, 0, 0]);
  // the bow light, a white lamp on its post, and her name's emblem under her sheer
  K.paint.ball(0, DK + 0.95, 9.0, 0.06, col(0xfff6dc), 5);
}
