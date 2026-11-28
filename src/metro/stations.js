// What the Metro's stations look like, made in code.
//
// Under the street, a level is the station everyone knows: a barrel vault
// of coffered concrete over the tracks and the platforms, twenty-two coffers
// round its arch, each a wide shallow box with splayed sides between flat
// ribs. Nothing lights it from above. Its lamps are in rows along it,
// hidden: behind a parapet along each wall's foot, where the vault comes
// down past the platform; on a low wall between the tracks, where two run
// side by side; on the pylons, where the platform is between them. They
// throw their light up the vault, and the vault lights everything else
// (light.js works that out, and under.js draws by it, pixel by pixel). What
// is built here is what each thing is and what colour; and, corner by
// corner, how much of that light it's out of: the back of a coffer in the
// shade of its own lip, the floor under the mezzanine.
//
// Its platforms are paved in red-brown hexagonal tile, edged in pale
// granite with a row of round lights set in the granite (which flash as a
// train comes in: `edges`) and a strip of bumps inside that; the edge
// overhangs the trackbed, with a dark slot under it. Brown pylons stand
// along each platform with the station's name on them, facing the tracks;
// benches between; and over the platform, on posts, the boards that say
// when the next trains come (`board`: painted by the feature from the
// clock). Where a platform has the vault's wall behind it, the station's
// name is along the wall, over the parapet, and against the parapet stand
// lit cases with the system's map in them. At one end a mezzanine spans the
// vault, with escalators down to each platform; at both ends the tracks run
// on into their tunnels.
//
// Over the street, a level is its platforms, on the viaduct or on the
// ground, under the canopies Metro's open-air stations have: a concrete roof
// that rises to either side like a pair of wings, on a row of columns.
//
// At each of a station's entrances, the brown pylon with its M and a band
// for each line; under the street, the escalators going down beside it,
// walled in granite, under a canopy of glass on steel ribs.
//
//   buildLevel(L, room, { ground, mats, vault }) -> { group, edges, board, under, spots, posts }
//     group:  everything, built round itself; edges: the material of its
//     platform-edge lights; board: its arrival boards' sign (signs.js:
//     arrivalBoard), or null where there's nothing to paint on; under:
//     whether it's under the street; spots: the foot of each platform's
//     escalator ({ x, y, z, yaw }), where you go up; posts: what stands on
//     its platforms, as solids (world/solids.js)
//     (vault: false leaves out the coffered vault, to be built in parts:)
//   buildVault(L, room, mats, part, parts) -> Mesh
//   buildEntrance(e, station, { ground, mats, under }) -> Group
//
// Everything is placed in a level's own frame (along it, a; across it, c, +
// to the right), and turned into the world's at the end (fromLevel).

import * as THREE from 'three';
import { Mesher } from '../build/geometry.js';
import { SURF } from '../build/surfaces.js';
import { quad, box } from '../build/faces.js';
import { fromLevel, TUBE, ENTRANCE } from './network.js';
import { meshOf } from './track.js';
import { pylonTop, nameBoard, arrivalBoard } from './signs.js';
import { MADE, onFloorLayer } from './under.js';
import { roomLight, lit, vaultPoint, ALBEDO, BETWEEN } from './light.js';

// A coffer: m along the station (as near as fits a whole number); how many
// round the arch; the flat rib between two; how deep it's set, and how far
// its sides splay in on the way; and the dark slot low in the back of the
// lower ones (the sound-deadening panel's): which rows up from each foot
// have one, m wide and high, m up from the back's lower edge.
const COFFER = { along: 2.25, round: 22, rib: 0.24, depth: 0.2, splay: 0.11, slot: { rows: [1, 3], wide: 0.75, high: 0.09, up: 0.1 } };
// How much of the light round it a coffer's inside is open to: its sides at
// the lip, and at the back; the back along its edges, and across its middle.
// And its ribs, which stand proud and take the dust: against the
// photographs, a rib is a shade darker than the back of the coffer beside it.
const NOOK = { lip: 0.86, deep: 0.68, edge: 0.82, middle: 0.98, rib: 0.82 };
const PENUMBRA = 0.1; // m: how soft the edge of a lip's shadow is on a coffer's back
const MEZZ = { from: 6, deep: 12, up: 5.4, slab: 0.7 }; // m in from the vault's end; how far it spans; its floor over the platform's
// The platform under the mezzanine is in its shade: this much of the light, coming on over this many m
const MEZZ_SHADE = { light: 0.45, over: 5 };
const ESCALATOR = { run: 9.4, half: 0.62, every: 1.5 }; // m it takes to climb to the mezzanine; half its width; between them
const EDGE_GRANITE = 0.45; // m of granite along a platform's edge
const EDGE_DOMES = 0.6; // m of bumps inside that, under the street
const EDGE_LIGHTS = { every: 1.22, in: 0.24, r: 0.065 }; // m between the lights in it; in from the edge; their radius
const LIP = { under: 0.5, thick: 0.25 }; // m the platform's edge overhangs the trackbed; how thick it is there
// m along a platform: from its end to the first pylon, and between them
// (a bench half way between each two)
const PYLON_FIRST = 15;
const PYLON_EVERY = 46;
const PLAT_PYLON = { half: 0.5, thick: 0.12, h: 2.75, sign: 0.42 }; // half its width, half its thickness, height; its name's height
const BENCH = { half: 1.1, depth: 0.44, seat: 0.46 };
const BOARD = { w: 1.9, h: 0.48, low: 2.55, at: [0.32, 0.68] }; // an arrival board: m wide, high, its bottom over the floor; where along
// The parapet along each wall's foot, with the lamps in the gap behind it:
// m thick, its top over the platforms' floor, its granite cap; and the
// floor of the gap, under the platforms' floor.
const PARAPET = { thick: 0.3, h: 1.05, cap: 0.06, gap: 0.25 };
// The low wall between two tracks with its lamps on top: half its width at
// the most, and the room it leaves each side between it and a car (m).
const BETWEEN_WALL = { half: 0.45, clear: 0.3, car: 1.55 };
// Against a parapet, on a platform that has one behind it: the lit cases
// with the system's map in them (m wide, its bottom and top over the floor,
// how thick; from the platform's end to the first, and between them). And
// on the wall behind, over the parapet, the station's name (m wide and
// high, its middle over the floor; from the end to the first, and between).
const CASE = { w: 1.15, low: 0.32, high: 2.12, thick: 0.16, first: 26, every: 42 };
const WALL_NAME = { w: 2.0, h: 0.75, up: 1.95, first: 12, every: 28 };
const CANOPY = { up: 3.7, wing: 0.85, thick: 0.32, every: 14 };
const WELL = ENTRANCE.well; // an entrance's escalator well (network.js)
const ENTRY_ROOF = { run: 7.5, up: 3.4, rib: 1.5 }; // the glass canopy over a well's top: how far down it, how high, m between ribs
const STAIR = { run: 0.4 }; // m along a step of the stairs between a well's escalators
const FLOOR_UNDER = 0.13; // m a well's floor is under its escalators' steps
const SILL_DROP = 0.3; // m the sill at the front of a well's roof comes down under it
const PYLON = ENTRANCE.pylon; // the brown pylon at an entrance

const lin = (hex) => new THREE.Color(hex);
const rgb = ([r, g, b]) => new THREE.Color().setRGB(r, g, b);
export const PAL = {
  tile: lin(0x9c5844),
  granite: lin(0xc9c5bc),
  wall: lin(0x9a8f7f),
  bronze: lin(0x4a3426),
  bronzeLight: lin(0x6b4c37),
  edgeLight: lin(0xfff1c8),
  steel: lin(0xa7aaad),
  step: lin(0x3c3d3f),
  stepEdge: lin(0xd9b232),
  handrail: lin(0x18181a),
  bench: lin(0x5a5550),
  canopy: lin(0xa29c91),
  canopyUnder: lin(0x8d877d),
  column: lin(0x958f84),
  rail: lin(0x55575a),
  board: lin(0x141414),
  glass: lin(0x6f8590),
  rib: lin(0xb7bbbf),
};
// Under a vault, a thing's colour is how much of the light on it it gives
// back (light.js works a station's light out from the same three).
const DEEP = {
  vault: rgb(ALBEDO.vault),
  wall: rgb(ALBEDO.vault.map((v) => v * 0.9)),
  tile: rgb(ALBEDO.tile),
  bed: rgb(ALBEDO.bed),
  granite: rgb([0.6, 0.585, 0.55]),
  domes: rgb([0.5, 0.45, 0.34]),
  slot: rgb([0.035, 0.034, 0.032]),
  gap: rgb([0.2, 0.195, 0.185]), // the floor of the lamps' gap, dusty
  bench: rgb([0.4, 0.39, 0.37]),
};
// What a row of lamps looks like, seen: far brighter than anything it
// lights. The tubes behind a parapet; the lit top of the wall between the
// tracks; the top of a pylon that shines upward.
const GLOW = { tube: rgb([5.2, 4.8, 4.0]), between: rgb([3.4, 3.15, 2.7]), pylon: rgb([2.6, 2.4, 2.05]) };

// What each thing is made of. Under the street the station's own
// (under.js); over it, as a building's, all concrete.
const OPEN = Object.fromEntries(Object.keys(MADE).map((k) => [k, SURF.concrete]));

const _c = new THREE.Color();
const _w = { x: 0, z: 0 };
const _four = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];
const _e = [0, 0, 0];
const _f = [0, 0, 0];

// A point a along, c across and y up a level, in the world.
function W(L, a, c, y) {
  fromLevel(L, a, c, _w);
  return [_w.x, y, _w.z];
}

// A face from four corners, turned to face `toward` (a direction [x, y, z]).
function face(m, a, b, c, d, color, toward) {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] >= 0) quad(m, a, b, c, d, color);
  else quad(m, a, d, c, b, color);
}

// The way a face with corners P (in a level's frame: [a, c, y] each) looks,
// of its two, that is nearer `into` (likewise): a unit [a, c, y].
function facing(P, into, out = [0, 0, 0]) {
  const [p0, p1, , p3] = P;
  const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const e2 = [p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]];
  let na = e1[1] * e2[2] - e1[2] * e2[1];
  let nc = e1[2] * e2[0] - e1[0] * e2[2];
  let ny = e1[0] * e2[1] - e1[1] * e2[0];
  const l = Math.hypot(na, nc, ny) || 1;
  const s = na * into[0] + nc * into[1] + ny * into[2] < 0 ? -1 / l : 1 / l;
  out[0] = na * s;
  out[1] = nc * s;
  out[2] = ny * s;
  return out;
}

// A face given by its corners in a level's frame ([a, c, y]), looking n
// (likewise, a unit vector: facing()'s), coloured `col`: one colour, or one
// for each corner.
function levelFace(m, L, P, col, n) {
  const toward = [L.dx * n[0] - L.dz * n[1], n[2], L.dz * n[0] + L.dx * n[1]];
  const w = P.map(([a, c, y]) => W(L, a, c, y));
  if (Array.isArray(col)) {
    // (face() may go round it the other way: the colours go with their corners)
    const e1 = [w[1][0] - w[0][0], w[1][1] - w[0][1], w[1][2] - w[0][2]];
    const e2 = [w[3][0] - w[0][0], w[3][1] - w[0][1], w[3][2] - w[0][2]];
    const nx = e1[1] * e2[2] - e1[2] * e2[1];
    const ny = e1[2] * e2[0] - e1[0] * e2[2];
    const nz = e1[0] * e2[1] - e1[1] * e2[0];
    if (nx * toward[0] + ny * toward[1] + nz * toward[2] >= 0) quad(m, w[0], w[1], w[2], w[3], col);
    else quad(m, w[0], w[3], w[2], w[1], [col[0], col[3], col[2], col[1]]);
  } else face(m, w[0], w[1], w[2], w[3], col, toward);
}

const luma = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function buildLevel(L, room, { ground, mats, vault = true }) {
  const group = new THREE.Group();
  const under = room.under;
  const m = new Mesher(); // what's built of boxes, seen from all round
  const shell = new Mesher(); // the walls, the trackbed, the vault: seen from inside
  const tile = new Mesher(); // the platforms' tile
  const granite = new Mesher(); // and their granite edges
  const glow = new Mesher();
  const edgeMesh = new Mesher();
  const K = under ? MADE : OPEN;
  m.surf = K.concrete;
  shell.surf = K.concrete;
  tile.surf = under ? MADE.tile : SURF.plain;
  granite.surf = under ? MADE.granite : SURF.plain;
  const up = [0, 1, 0];
  const yaw = Math.atan2(L.dx, L.dz);
  const spots = [];
  // what stands on the platforms, to walk round: capsules (world/solids.js)
  const posts = [];
  const post = (a0, a1, c, r, top) => {
    const [x0, , z0] = W(L, a0, c, 0);
    const [x1, , z1] = W(L, a1, c, 0);
    posts.push({ ax: x0, az: z0, bx: x1, bz: z1, r, bottom: L.floor - 0.5, topA: L.floor + top, topB: L.floor + top });
  };
  const bed = L.rail - 0.35;
  // a box of `made`, square to the level
  const block = (made, a, c, y, hc, hy, ha, col, into = m) => {
    into.surf = made;
    box(into, ...W(L, a, c, y), hc, hy, ha, yaw, col);
  };
  // the outermost of the platforms and the tracks, each side: under the
  // street, where the parapets stand
  const cs = L.platforms.map((p) => [p.c0, p.c1]).flat();
  const outer = { [-1]: Math.min(...cs, ...L.tracks.map((t) => t - TUBE.half)), 1: Math.max(...cs, ...L.tracks.map((t) => t + TUBE.half)) };
  // the mezzanine: where along, how high, and across as far as the vault
  // leaves headroom over it
  const mezz = { front: room.a1 - MEZZ.from - MEZZ.deep, end: room.a1, deck: L.floor + MEZZ.up, c0: room.mid, c1: room.mid, is: false };
  if (under) {
    while (mezz.c0 > room.c0 && roofOf(room, mezz.c0 - 0.25) > mezz.deck + 2.4) mezz.c0 -= 0.25;
    while (mezz.c1 < room.c1 && roofOf(room, mezz.c1 + 0.25) > mezz.deck + 2.4) mezz.c1 += 0.25;
    mezz.is = mezz.c1 - mezz.c0 > 4;
  }

  if (under) {
    const light = roomLight(room);
    const am = (room.a0 + room.a1) / 2;
    const len = (room.a1 - room.a0) / 2;
    // ── the vault (or a part of it, on its own: buildVault) ──
    if (vault) vaultPart(shell, L, room, 0, 1);
    // ── its ends: a wall each, with the tunnels' mouths in it ──
    shell.surf = MADE.concrete;
    for (const [a, sign] of [[room.a0, 1], [room.a1, -1]]) {
      const into = [sign, 0, 0];
      const n = Math.round((room.c1 - room.c0) / 0.5);
      for (let i = 0; i < n; i++) {
        const c0 = room.c0 + ((room.c1 - room.c0) * i) / n;
        const c1 = room.c0 + ((room.c1 - room.c0) * (i + 1)) / n;
        const cm = (c0 + c1) / 2;
        const onTrack = L.tracks.some((t) => Math.abs(cm - t) < TUBE.half);
        const bottom = onTrack ? L.rail + TUBE.top - 0.4 : bed;
        if (Math.min(roofOf(room, c0), roofOf(room, c1)) <= bottom) continue;
        levelFace(shell, L, [[a, c0, bottom], [a, c1, bottom], [a, c1, roofOf(room, c1)], [a, c0, roofOf(room, c0)]], DEEP.wall, into);
      }
    }
    // ── the trackbed ──
    shell.surf = MADE.bed;
    face(shell, W(L, room.a0, room.c0, bed), W(L, room.a1, room.c0, bed), W(L, room.a1, room.c1, bed), W(L, room.a0, room.c1, bed), DEEP.bed, up);
    shell.surf = MADE.concrete;
    // ── along each wall's foot: a parapet, and behind it the gap the lamps
    // are in, where the vault comes down past the platform ──
    const gap = L.floor - PARAPET.gap;
    for (const s of [-1, 1]) {
      const wall = s < 0 ? room.c0 : room.c1;
      const inner = outer[s];
      if ((wall - inner) * s < PARAPET.thick + 0.2) continue;
      // what the parapet stands on, up to the gap's floor
      block(MADE.concrete, am, (inner + wall) / 2, (bed + gap) / 2, Math.abs(wall - inner) / 2, (gap - bed) / 2, len, DEEP.gap);
      block(MADE.concrete, am, inner + (s * PARAPET.thick) / 2, (gap + L.floor + PARAPET.h) / 2, PARAPET.thick / 2, (L.floor + PARAPET.h - gap) / 2, len, DEEP.wall);
      block(MADE.granite, am, inner + (s * PARAPET.thick) / 2, L.floor + PARAPET.h + PARAPET.cap / 2, PARAPET.thick / 2 + 0.03, PARAPET.cap / 2, len, DEEP.granite);
      // the wall behind, up to where the vault springs
      shell.surf = MADE.concrete;
      levelFace(shell, L, [[room.a0, wall, gap], [room.a1, wall, gap], [room.a1, wall, room.spring + 0.02], [room.a0, wall, room.spring + 0.02]], DEEP.vault, [0, -s, 0]);
    }
    // ── the rows of lamps ──
    for (const l of light.lamps) {
      if (l.kind === 'foot') block(MADE.matte, am, l.c, l.y - 0.03, 0.06, 0.025, len - 0.4, GLOW.tube, glow);
      if (l.kind === 'between') {
        // a low wall between the tracks, as wide as leaves room for the cars, its top lit
        const near = Math.min(...L.tracks.map((t) => Math.abs(t - l.c)));
        const half = Math.min(BETWEEN_WALL.half, near - BETWEEN_WALL.car - BETWEEN_WALL.clear);
        if (half < 0.08) continue;
        const top = L.rail + BETWEEN.up - 0.05;
        block(MADE.concrete, am, l.c, (bed + top) / 2, half, (top - bed) / 2, len - 0.2, DEEP.wall);
        block(MADE.matte, am, l.c, top + 0.012, half - 0.04, 0.012, len - 0.5, GLOW.between, glow);
      }
    }
  }

  // ── the platforms ──
  const signMat = (tex) => mats.sign(tex, under);
  const name = nameBoard(L.station.name, L.lines.map((id) => mats.colour(id)));
  const board = arrivalBoard();
  const boardMat = board ? new THREE.MeshBasicMaterial({ map: board.texture, toneMapped: false }) : null;
  const island = (p) => L.tracks.filter((t) => Math.abs(t - p.c0) < 2.2 || Math.abs(t - p.c1) < 2.2).length >= 2;
  for (const p of L.platforms) {
    const bottom = under ? bed : L.what === 'bridge' ? L.rail - 2.05 : Math.min(L.rail - 0.4, ground(...W(L, (p.a0 + p.a1) / 2, (p.c0 + p.c1) / 2, 0).filter((_, i) => i !== 1)) - 0.3);
    const am = (p.a0 + p.a1) / 2;
    const cm = (p.c0 + p.c1) / 2;
    const halfA = (p.a1 - p.a0) / 2;
    // its edges beside a track: where, and which way is in from them
    const edges = L.tracks.flatMap((t) => (Math.abs(t - p.c0) < 2.2 ? [[p.c0, 1]] : Math.abs(t - p.c1) < 2.2 ? [[p.c1, -1]] : []));
    // the slab, set back under its edges, where the edge overhangs the trackbed
    let s0 = p.c0;
    let s1 = p.c1;
    for (const [c, inward] of edges) {
      if (inward > 0) s0 = c + LIP.under;
      else s1 = c - LIP.under;
    }
    block(K.concrete, am, (s0 + s1) / 2, (L.floor - 0.06 + bottom) / 2, (s1 - s0) / 2, (L.floor - 0.06 - bottom) / 2, halfA, under ? DEEP.bed : PAL.wall);
    // the granite along each edge beside a track, its lights set in it;
    // under the street, the strip of bumps inside that; then the tile
    let t0 = p.c0;
    let t1 = p.c1;
    for (const [c, inward] of edges) {
      let cb = c + inward * EDGE_GRANITE;
      box(granite, ...W(L, am, (c + cb) / 2, L.floor - LIP.thick / 2), EDGE_GRANITE / 2, LIP.thick / 2, halfA, yaw, under ? DEEP.granite : PAL.granite);
      for (let a = p.a0 + 0.8; a < p.a1 - 0.5; a += EDGE_LIGHTS.every) disc(edgeMesh, L, a, c + inward * EDGE_LIGHTS.in, L.floor + 0.003, EDGE_LIGHTS.r, PAL.edgeLight);
      if (under) {
        const cd = cb + inward * EDGE_DOMES;
        tile.surf = MADE.domes;
        face(tile, W(L, p.a0, cb, L.floor), W(L, p.a1, cb, L.floor), W(L, p.a1, cd, L.floor), W(L, p.a0, cd, L.floor), DEEP.domes, up);
        tile.surf = MADE.tile;
        cb = cd;
      }
      if (inward > 0) t0 = cb;
      else t1 = cb;
    }
    if (under && mezz.is && mezz.front < p.a1) {
      // (in the mezzanine's shade, at that end)
      const dim = _c.copy(DEEP.tile).multiplyScalar(MEZZ_SHADE.light).clone();
      const [e0, e1] = [Math.max(p.a0, mezz.front - MEZZ_SHADE.over), Math.min(p.a1, mezz.front + 1)];
      const strip = (a0, a1, col) => a1 > a0 && quad(tile, W(L, a0, t0, L.floor), W(L, a0, t1, L.floor), W(L, a1, t1, L.floor), W(L, a1, t0, L.floor), col);
      strip(p.a0, e0, DEEP.tile);
      strip(e0, e1, [DEEP.tile, DEEP.tile, dim, dim]);
      strip(e1, p.a1, dim);
    } else face(tile, W(L, p.a0, t0, L.floor), W(L, p.a1, t0, L.floor), W(L, p.a1, t1, L.floor), W(L, p.a0, t1, L.floor), under ? DEEP.tile : PAL.tile, up);
    // pylons along it with the name on, benches between, and the boards
    // over it that say when the trains come
    const wide = p.c1 - p.c0;
    const boards = BOARD.at.map((f) => p.a0 + (p.a1 - p.a0) * f);
    const clear = (a) => boards.every((b) => Math.abs(a - b) > 4);
    if (wide > 2.6) {
      for (let a = p.a0 + PYLON_FIRST; a < p.a1 - 12; a += PYLON_EVERY) {
        if (clear(a)) {
          pylonAt(L, a, cm, yaw, m, K, group, name && signMat(name));
          // (between the tracks, its top shines up the vault)
          if (under && island(p)) block(MADE.matte, a, cm, L.floor + PLAT_PYLON.h + 0.006, PLAT_PYLON.thick * 0.7, 0.006, PLAT_PYLON.half * 0.85, GLOW.pylon, glow);
          post(a - PLAT_PYLON.half, a + PLAT_PYLON.half, cm, PLAT_PYLON.thick + 0.08, PLAT_PYLON.h);
        }
        const b = a + PYLON_EVERY / 2;
        if (b < p.a1 - 12 && clear(b)) {
          benchAt(m, K, L, b, cm, yaw);
          post(b - BENCH.half, b + BENCH.half, cm, BENCH.depth / 2 + 0.05, BENCH.seat);
        }
      }
      for (const a of boards) {
        boardAt(m, K, L, a, cm, yaw, group, boardMat, mats.signPlane);
        post(a, a, cm, 0.12, BOARD.low + BOARD.h);
      }
    }
    // with the vault's wall behind it: the station's name along the wall,
    // and the lit cases against the parapet
    for (const s of under ? [-1, 1] : []) {
      const back = s < 0 ? p.c0 : p.c1;
      const wall = s < 0 ? room.c0 : room.c1;
      if (Math.abs(back - outer[s]) > 0.05 || (wall - back) * s < PARAPET.thick + 0.2) continue;
      const turn = yaw + (s * Math.PI) / 2; // facing in, off the wall
      const hang = (mat, a, c, y, w, h) => {
        const sign = new THREE.Mesh(mats.signPlane, mat);
        sign.position.set(...W(L, a, c, y));
        sign.rotation.y = turn;
        sign.scale.set(w, h, 1);
        group.add(sign);
      };
      if (name) {
        // (how far the vault has come in from its foot, that high)
        const up = L.floor + WALL_NAME.up;
        const c = wall - s * (room.half * (1 - Math.sqrt(1 - ((up - room.spring) / (room.crown - room.spring)) ** 2)) + 0.08);
        for (let a = p.a0 + WALL_NAME.first; a < p.a1 - 6; a += WALL_NAME.every) {
          block(MADE.satin, a, c + s * 0.025, up, 0.02, WALL_NAME.h / 2 + 0.04, WALL_NAME.w / 2 + 0.04, PAL.bronze);
          hang(signMat(name), a, c - s * 0.002, up, WALL_NAME.w, WALL_NAME.h);
        }
      }
      const map = mats.systemMap();
      for (let a = p.a0 + CASE.first; map && a < p.a1 - 22; a += CASE.every) {
        const c = back - (s * CASE.thick) / 2;
        block(MADE.satin, a, c, L.floor + (CASE.low + CASE.high) / 2, CASE.thick / 2, (CASE.high - CASE.low) / 2, CASE.w / 2, PAL.bronze);
        for (const e of [-1, 1]) block(MADE.satin, a + e * (CASE.w / 2 - 0.08), c, L.floor + CASE.low / 2, 0.03, CASE.low / 2, 0.03, PAL.bronze);
        const w = CASE.w - 0.12;
        hang(map, a, back - s * (CASE.thick + 0.004), L.floor + (CASE.low + CASE.high) / 2, w, Math.min(w * 1.5, CASE.high - CASE.low - 0.12));
        post(a - CASE.w / 2, a + CASE.w / 2, c, CASE.thick / 2 + 0.04, CASE.high);
      }
    }
    // under the open sky, a canopy
    if (!under) {
      m.surf = SURF.concrete;
      for (const a of canopy(L, p, m)) post(a, a, cm, 0.24, CANOPY.up);
    }
  }

  // ── the mezzanine, and the escalators up to it ──
  if (under) {
    const { front, end, deck, c0, c1 } = mezz;
    if (mezz.is) {
      block(MADE.concrete, (front + end) / 2, (c0 + c1) / 2, deck - MEZZ.slab / 2, (c1 - c0) / 2, MEZZ.slab / 2, (end - front) / 2, DEEP.wall);
      // its parapet along the front, in granite, and the bronze rail on it
      block(MADE.granite, front + 0.15, (c0 + c1) / 2, deck + 0.5, (c1 - c0) / 2, 0.5, 0.15, DEEP.granite);
      block(MADE.satin, front + 0.15, (c0 + c1) / 2, deck + 1.06, (c1 - c0) / 2, 0.04, 0.09, PAL.bronzeLight);
      // the fare gates across it
      for (let c = c0 + 1.2; c < c1 - 1.2; c += 0.95) block(MADE.steel, front + MEZZ.deep * 0.55, c, deck + 0.5, 0.12, 0.5, 0.7, PAL.steel);
      // escalators: from the foot, on each platform, up to the mezzanine's front
      for (const p of L.platforms) {
        const foot = front - ESCALATOR.run;
        if (foot < p.a0 + 10) continue;
        const cm = (p.c0 + p.c1) / 2;
        const n = Math.max(1, Math.min(3, Math.floor((p.c1 - p.c0 - 0.8) / ESCALATOR.every)));
        for (let k = 0; k < n; k++) {
          const c = cm + (k - (n - 1) / 2) * ESCALATOR.every;
          escalator(m, K, L, foot, front, L.floor, deck, c, yaw);
          post(foot + 0.4, front, c, ESCALATOR.half, MEZZ.up);
        }
        const at = W(L, foot - 1.6, cm, L.floor);
        spots.push({ x: at[0], y: L.floor, z: at[2], yaw, level: L });
      }
    }
  } else {
    // up from the street at each end of each platform
    for (const p of L.platforms) {
      const at = W(L, p.a1 - 4, (p.c0 + p.c1) / 2, L.floor);
      spots.push({ x: at[0], y: L.floor, z: at[2], yaw, level: L });
    }
  }

  if (under) {
    // (lit by the room's own lamps: under.js)
    const room_ = mats.room(room);
    if (!shell.empty) group.add(meshOf(shell, room_.shell));
    if (!m.empty) group.add(meshOf(m, room_.solid));
    // (the platforms mirror what's round them)
    for (const part of [tile, granite]) if (!part.empty) group.add(onFloorLayer(meshOf(part, room_.floor)));
  } else {
    if (!m.empty) group.add(meshOf(m, mats.solid));
    if (!tile.empty) group.add(meshOf(tile, mats.tileOpen));
    if (!granite.empty) group.add(meshOf(granite, mats.graniteOpen));
  }
  if (!glow.empty) group.add(meshOf(glow, mats.glow));
  const edges = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
  if (!edgeMesh.empty) group.add(meshOf(edgeMesh, edges));
  return { group, edges, board, boardMat, under, spots, posts };
}

// A round light, flat on the floor: a fan of triangles.
function disc(m, L, a, c, y, r, col) {
  const n = 8;
  const mid = W(L, a, c, y);
  for (let k = 0; k < n; k++) {
    const t0 = (k / n) * Math.PI * 2;
    const t1 = ((k + 1) / n) * Math.PI * 2;
    face(m, mid, W(L, a + Math.cos(t0) * r, c + Math.sin(t0) * r, y), W(L, a + Math.cos(t1) * r, c + Math.sin(t1) * r, y), mid, col, [0, 1, 0]);
  }
}

// The coffered vault over a level, or the `part`th of `parts` of it along
// its length (so that building one is never one long step).
export function buildVault(L, room, mats, part = 0, parts = 1) {
  const shell = new Mesher();
  vaultPart(shell, L, room, part, parts);
  return meshOf(shell, mats.room(room).shell);
}

// One ring of coffers is the same all the way along: so each ring's coffer
// is worked out once (its faces, and how much of the light each corner is
// out of), and set down along the station.
function vaultPart(shell, L, room, part, parts) {
  const light = roomLight(room);
  const nTh = COFFER.round;
  const nA = Math.max(4, Math.round((room.a1 - room.a0) / COFFER.along));
  const A = (room.a1 - room.a0) / nA;
  const r = COFFER.rib / 2;
  const [sp, D] = [COFFER.splay, COFFER.depth];
  for (let i = 0; i < nTh; i++) {
    const p0 = vaultPoint(room, (i / nTh) * Math.PI);
    const p1 = vaultPoint(room, ((i + 1) / nTh) * Math.PI);
    const S = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    // round the arch, and looking in from it
    const [tc, ty] = [(p1[0] - p0[0]) / S, (p1[1] - p0[1]) / S];
    const [nc, ny] = [ty, -tc];
    const into = [0, nc, ny];
    // a spot of this ring's coffer: a along from its start, s round from
    // the ring's first edge, d back into the concrete
    const at = ([a, s, d]) => [a, p0[0] + tc * s - nc * d, p0[1] + ty * s - ny * d];
    // each row of lamps, as this ring sees it: how far round, and how far out in front
    const lamps = light.lamps.map((l) => ({ s: (l.c - p0[0]) * tc + (l.y - p0[1]) * ty, d: -((l.c - p0[0]) * nc + (l.y - p0[1]) * ny) }));
    // How much of the light that would fall on a spot of the coffer's
    // inside does: less what its lips hide of each row of lamps.
    const shade = ([, s, d], n, [, c, y]) => {
      if (d < 1e-4) return 1;
      const full = luma(lit(light, c, y, n, _e));
      const seen = luma(
        lit(light, c, y, n, _f, (k) => {
          const l = lamps[k];
          if (l.d >= 0) return 0;
          // where the way to the row crosses the coffer's mouth
          const x = s + ((l.s - s) * d) / (d - l.d);
          return smooth(r - PENUMBRA, r + PENUMBRA, x) * (1 - smooth(S - r - PENUMBRA, S - r + PENUMBRA, x));
        }),
      );
      return full > 1e-6 ? seen / full : 1;
    };
    // the coffer's faces: corners [a, s, d], and how open each corner is
    const faces = [];
    const add = (corners, open, made = MADE.concrete, col = DEEP.vault) => {
      const P = corners.map(at);
      const n = facing(P, into, [0, 0, 0]);
      faces.push({ P, n, made, col, k: corners.map((q, j) => open[j] * shade(q, n, P[j])) });
    };
    const [a0, a1, s0, s1] = [r, A - r, r, S - r]; // its mouth
    const [b0, b1, u0, u1] = [r + sp, A - r - sp, r + sp, S - r - sp]; // its back
    const flat = [1, 1, 1, 1];
    // the ribs round it
    const rib = [NOOK.rib, NOOK.rib, NOOK.rib, NOOK.rib];
    add([[0, 0, 0], [A, 0, 0], [a1, s0, 0], [a0, s0, 0]], rib);
    add([[0, S, 0], [A, S, 0], [a1, s1, 0], [a0, s1, 0]], rib);
    add([[0, 0, 0], [0, S, 0], [a0, s1, 0], [a0, s0, 0]], rib);
    add([[A, 0, 0], [A, S, 0], [a1, s1, 0], [a1, s0, 0]], rib);
    // its splayed sides
    const side = [NOOK.lip, NOOK.lip, NOOK.deep, NOOK.deep];
    add([[a0, s0, 0], [a1, s0, 0], [b1, u0, D], [b0, u0, D]], side);
    add([[a0, s1, 0], [a1, s1, 0], [b1, u1, D], [b0, u1, D]], side);
    add([[a0, s0, 0], [a0, s1, 0], [b0, u1, D], [b0, u0, D]], side);
    add([[a1, s0, 0], [a1, s1, 0], [b1, u1, D], [b1, u0, D]], side);
    // its back, in three bands round the arch (for the lips' shadows to fall across)
    const bands = 3;
    for (let k = 0; k < bands; k++) {
      const [v0, v1] = [u0 + ((u1 - u0) * k) / bands, u0 + ((u1 - u0) * (k + 1)) / bands];
      const [o0, o1] = [k === 0 ? NOOK.edge : NOOK.middle, k === bands - 1 ? NOOK.edge : NOOK.middle];
      add([[b0, v0, D], [b1, v0, D], [b1, v1, D], [b0, v1, D]], [o0, o0, o1, o1]);
    }
    // the dark slot low in the back of the lower rows
    const row = Math.min(i, nTh - 1 - i);
    if (row >= COFFER.slot.rows[0] && row <= COFFER.slot.rows[1]) {
      const { wide, high, up } = COFFER.slot;
      const [v0, v1] = i < nTh / 2 ? [u0 + up, u0 + up + high] : [u1 - up - high, u1 - up];
      add([[A / 2 - wide / 2, v0, D - 0.006], [A / 2 + wide / 2, v0, D - 0.006], [A / 2 + wide / 2, v1, D - 0.006], [A / 2 - wide / 2, v1, D - 0.006]], flat, MADE.matte, DEEP.slot);
    }
    for (let j = Math.floor((nA * part) / parts); j < Math.floor((nA * (part + 1)) / parts); j++) {
      const from = room.a0 + A * j;
      // (a little of each coffer's own: concrete poured in forms is never quite even)
      const one = 0.94 + 0.12 * hash(i, j);
      for (const f of faces) {
        shell.surf = f.made;
        for (let q = 0; q < 4; q++) _four[q].copy(f.col).multiplyScalar(f.k[q] * (f.made === MADE.concrete ? one : 1));
        levelFace(shell, L, f.P.map(([a, c, y]) => [from + a, c, y]), _four, f.n);
      }
    }
  }
}

const hash = (i, j) => {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function roofOf(room, c) {
  const u = Math.min(1, Math.abs(c - room.mid) / room.half);
  return room.spring + (room.crown - room.spring) * Math.sqrt(1 - u * u);
}

// An escalator, from (foot, y0) to (top, y1) along the level, c across:
// its steps, dark with a yellow nose; its balustrades of steel with the
// black handrail along their tops; its landings; and its truss under it.
// (K: what each is made of, as buildLevel has it.)
function escalator(m, K, L, foot, top, y0, y1, c, yaw) {
  const n = Math.ceil(Math.hypot(top - foot, y1 - y0) / 0.4);
  const steel = PAL.steel;
  const step = PAL.step;
  const nose = PAL.stepEdge;
  m.surf = K.matte;
  for (let k = 0; k < n; k++) {
    const u = (k + 0.5) / n;
    const a = foot + (top - foot) * u;
    const y = y0 + (y1 - y0) * u;
    box(m, ...W(L, a, c, y - 0.05), ESCALATOR.half - 0.08, 0.06, 0.19, yaw, step);
    box(m, ...W(L, a + 0.17, c, y + 0.012), ESCALATOR.half - 0.1, 0.006, 0.025, yaw, nose);
  }
  // the landings, a plate of steel at each end
  m.surf = K.steel;
  box(m, ...W(L, foot - 0.6, c, y0 + 0.01), ESCALATOR.half, 0.01, 0.6, yaw, steel);
  box(m, ...W(L, top + 0.6, c, y1 + 0.01), ESCALATOR.half, 0.01, 0.6, yaw, steel);
  // balustrades either side: a sloping panel, and the handrail on it
  for (const s of [-1, 1]) {
    const cc = c + s * ESCALATOR.half;
    const a0 = W(L, foot, cc, y0);
    const a1 = W(L, top, cc, y1);
    const b0 = W(L, foot, cc, y0 + 0.95);
    const b1 = W(L, top, cc, y1 + 0.95);
    m.surf = K.steel;
    quad(m, a0, a1, b1, b0, steel);
    quad(m, a0, b0, b1, a1, steel);
    const r0 = W(L, foot - 0.4, cc, y0 + 1.0);
    const r1 = W(L, top + 0.4, cc, y1 + 1.0);
    const dx = r1[0] - r0[0];
    const dy = r1[1] - r0[1];
    const dz = r1[2] - r0[2];
    const len = Math.hypot(dx, dy, dz);
    const mid = [(r0[0] + r1[0]) / 2, (r0[1] + r1[1]) / 2, (r0[2] + r1[2]) / 2];
    m.surf = K.satin;
    handrail(m, mid, len, Math.atan2(dy, Math.hypot(dx, dz)), yaw, PAL.handrail);
  }
  // its truss underneath, down to the floor, clad in steel
  m.surf = K.steel;
  const under = [W(L, foot, c - ESCALATOR.half, y0), W(L, top, c - ESCALATOR.half, y1 - 0.4), W(L, top, c + ESCALATOR.half, y1 - 0.4), W(L, foot, c + ESCALATOR.half, y0)];
  quad(m, under[0], under[3], under[2], under[1], steel);
  quad(m, under[0], under[1], under[2], under[3], steel);
  m.surf = K.concrete;
}

// A handrail: a flat black band, len long, climbing at `pitch`, along yaw.
function handrail(m, mid, len, pitch, yaw, col) {
  const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
  const h = len / 2;
  const cp = Math.cos(pitch) * h;
  const sp = Math.sin(pitch) * h;
  const a = [mid[0] - fx * cp, mid[1] - sp, mid[2] - fz * cp];
  const b = [mid[0] + fx * cp, mid[1] + sp, mid[2] + fz * cp];
  const w = 0.045;
  const t = 0.03;
  const [rx, rz] = [-fz * w, fx * w];
  const P = (p, s, y) => [p[0] + rx * s, p[1] + y, p[2] + rz * s];
  face(m, P(a, -1, t), P(b, -1, t), P(b, 1, t), P(a, 1, t), col, [0, 1, 0]);
  face(m, P(a, -1, -t), P(b, -1, -t), P(b, -1, t), P(a, -1, t), col, [-fz, 0, fx]);
  face(m, P(a, 1, -t), P(b, 1, -t), P(b, 1, t), P(a, 1, t), col, [fz, 0, -fx]);
}

// A pylon on a platform: brown, slim, and its name at the top on either face.
function pylonAt(L, a, c, yaw, m, K, group, mat) {
  m.surf = K.satin;
  box(m, ...W(L, a, c, L.floor + PLAT_PYLON.h / 2), PLAT_PYLON.thick, PLAT_PYLON.h / 2, PLAT_PYLON.half, yaw, PAL.bronze);
  m.surf = K.concrete;
  if (!mat) return;
  for (const s of [-1, 1]) {
    const plane = new THREE.Mesh(planeGeo, mat);
    const p = W(L, a, c + s * (PLAT_PYLON.thick + 0.005), L.floor + PLAT_PYLON.h - PLAT_PYLON.sign / 2 - 0.08);
    plane.position.set(p[0], p[1], p[2]);
    plane.rotation.y = yaw + (s > 0 ? -Math.PI / 2 : Math.PI / 2);
    plane.scale.set(PLAT_PYLON.half * 2 - 0.06, PLAT_PYLON.sign, 1);
    group.add(plane);
  }
}
const planeGeo = new THREE.PlaneGeometry(1, 1);

// A bench: a slab of dark stone on two pedestals.
function benchAt(m, K, L, a, c, yaw) {
  m.surf = K.granite;
  box(m, ...W(L, a, c, L.floor + BENCH.seat - 0.04), BENCH.depth / 2, 0.04, BENCH.half, yaw, K === MADE ? DEEP.bench : PAL.bench);
  m.surf = K.concrete;
  for (const s of [-1, 1]) box(m, ...W(L, a + s * (BENCH.half - 0.35), c, L.floor + (BENCH.seat - 0.08) / 2), BENCH.depth / 2 - 0.08, (BENCH.seat - 0.08) / 2, 0.12, yaw, PAL.wall);
}

// An arrival board on its post: a black box, its lights on both faces,
// read along the platform.
function boardAt(m, K, L, a, c, yaw, group, mat, plane) {
  const y = L.floor + BOARD.low + BOARD.h / 2;
  m.surf = K.satin;
  box(m, ...W(L, a, c, L.floor + BOARD.low / 2), 0.06, BOARD.low / 2, 0.06, yaw, PAL.bronze);
  box(m, ...W(L, a, c, y), BOARD.w / 2 + 0.06, BOARD.h / 2 + 0.06, 0.09, yaw, PAL.board);
  m.surf = K.concrete;
  if (!mat) return;
  for (const s of [-1, 1]) {
    const face = new THREE.Mesh(plane, mat);
    const p = W(L, a + s * 0.095, c, y);
    face.position.set(p[0], p[1], p[2]);
    face.rotation.y = yaw + (s > 0 ? 0 : Math.PI);
    face.scale.set(BOARD.w, BOARD.h, 1);
    group.add(face);
  }
}

// The wings over an open platform: a row of columns down its middle, and a
// roof that rises from over them to either side.
function canopy(L, p, m) {
  const cm = (p.c0 + p.c1) / 2;
  const half = (p.c1 - p.c0) / 2 + 0.4;
  const a0 = p.a0 + 4;
  const a1 = p.a1 - 4;
  const y = L.floor + CANOPY.up;
  const yaw = Math.atan2(L.dx, L.dz);
  const columns = [];
  for (let a = a0 + 3; a < a1 - 2; a += CANOPY.every) {
    box(m, ...W(L, a, cm, L.floor + CANOPY.up / 2), 0.22, CANOPY.up / 2, 0.22, yaw, PAL.column);
    columns.push(a);
  }
  for (const s of [-1, 1]) {
    const cIn = cm;
    const cOut = cm + s * half;
    const yIn = y;
    const yOut = y + CANOPY.wing;
    const t = CANOPY.thick;
    const pts = (a) => [W(L, a, cIn, yIn + t), W(L, a, cOut, yOut + t), W(L, a, cOut, yOut), W(L, a, cIn, yIn)];
    const [A0, A1, A2, A3] = pts(a0);
    const [B0, B1, B2, B3] = pts(a1);
    face(m, A0, B0, B1, A1, PAL.canopy, [0, 1, 0]);
    face(m, A3, B3, B2, A2, PAL.canopyUnder, [0, -1, 0]);
    face(m, A1, B1, B2, A2, PAL.canopy, [-L.dz * s, 0, L.dx * s]);
    face(m, A0, A1, A2, A3, PAL.canopy, [-L.dx, 0, -L.dz]);
    face(m, B0, B1, B2, B3, PAL.canopy, [L.dx, 0, L.dz]);
  }
  return columns;
}

// An entrance: its pylon, and (under the street) the escalators going down
// beside it, in a well walled with granite, under a canopy of glass.
export function buildEntrance(e, station, { ground, mats, under }) {
  const group = new THREE.Group();
  const m = new Mesher();
  m.surf = SURF.concrete;
  const dx = Math.sin(e.yaw);
  const dz = Math.cos(e.yaw);
  const [rx, rz] = [-dz, dx];
  const g0 = ground(e.x, e.z);
  // the pylon, to one side of the top of the well
  const px = e.x + rx * (WELL.half + 0.9);
  const pz = e.z + rz * (WELL.half + 0.9);
  const pg = ground(px, pz);
  box(m, px, pg + PYLON.h / 2, pz, PYLON.half, PYLON.h / 2, PYLON.half, e.yaw, PAL.bronze);
  const tex = pylonTop(station.lines.map((id) => mats.colour(id)));
  if (tex) {
    const mat = mats.sign(tex);
    for (let k = 0; k < 4; k++) {
      const a = e.yaw + (k * Math.PI) / 2;
      const sign = new THREE.Mesh(mats.signPlane, mat);
      sign.position.set(px + Math.sin(a) * (PYLON.half + 0.005), pg + PYLON.h - PYLON.top / 2 - 0.05, pz + Math.cos(a) * (PYLON.half + 0.005));
      sign.rotation.y = a;
      sign.scale.set(PYLON.half * 2 - 0.04, PYLON.top, 1);
      group.add(sign);
    }
  }
  if (under) {
    // the well: its walls going down, the escalators in it, its parapet round the top
    const at = (u, c, y) => [e.x + dx * u + rx * c, y, e.z + dz * u + rz * c];
    const depth = WELL.run * WELL.slope;
    m.surf = SURF.stone;
    // The ground beside it isn't level: how low and how high it goes along
    // a side (c across, at the parapet's outside), or across the far end.
    const groundAt = (u, c) => ground(e.x + dx * u + rx * c, e.z + dz * u + rz * c);
    const along = (c) => {
      let [lo, hi] = [g0, g0];
      for (let u = 0; u <= WELL.run + 0.3; u += 1) {
        const g = groundAt(u, c);
        [lo, hi] = [Math.min(lo, g), Math.max(hi, g)];
      }
      return [lo, hi];
    };
    const P = WELL.parapet;
    const outside = WELL.half + P;
    for (const s of [-1, 1]) {
      const c = s * WELL.half;
      const [lo, hi] = along(s * outside);
      // the wall, inside, up to the ground beside it where that's higher
      const top = Math.max(g0, hi) + 0.1;
      face(m, at(0, c, top), at(WELL.run, c, top), at(WELL.run, c, g0 - depth - 0.5), at(0, c, g0 - 0.5), PAL.granite, [-rx * s, 0, -rz * s]);
      // the parapet along the top
      box(m, ...at(WELL.run / 2, c + (s * P) / 2, g0 + WELL.wall / 2 - 0.1), P / 2, WELL.wall / 2 + 0.1, WELL.run / 2 + P / 2, e.yaw, PAL.granite);
      // and its outside on down, where the ground falls away from it
      if (lo < g0 - 0.15) face(m, at(0, s * outside, g0 - 0.2), at(WELL.run + P, s * outside, g0 - 0.2), at(WELL.run + P, s * outside, lo - 0.3), at(0, s * outside, lo - 0.3), PAL.granite, [rx * s, 0, rz * s]);
    }
    // and across the far end, and the end wall below it
    box(m, ...at(WELL.run + P / 2, 0, g0 + WELL.wall / 2 - 0.1), outside, WELL.wall / 2 + 0.1, P / 2, e.yaw, PAL.granite);
    let end = g0;
    for (let c = -outside; c <= outside; c += 1) end = Math.min(end, groundAt(WELL.run + P, c));
    if (end < g0 - 0.15) face(m, at(WELL.run + P, -outside, g0 - 0.2), at(WELL.run + P, outside, g0 - 0.2), at(WELL.run + P, outside, end - 0.3), at(WELL.run + P, -outside, end - 0.3), PAL.granite, [dx, 0, dz]);
    // The ground is cut away over the whole well, and across to under its
    // parapets (network.js: wellCut), so nothing of the street is left in it
    // or over it, however the street lies round it: all there is is what's
    // built here. Where its roof starts, a granite sill across it, from under
    // the roof to over its top;
    const roofAt = WELL.run * WELL.roof;
    box(m, ...at(roofAt + P / 2, 0, g0 + (0.1 - 0.25 - SILL_DROP) / 2), WELL.half, (0.1 + 0.25 + SILL_DROP) / 2, P / 2, e.yaw, PAL.granite);
    // the top step's edge, down to the floor under it
    face(m, at(0, -WELL.half, g0 + 0.02), at(0, WELL.half, g0 + 0.02), at(0, WELL.half, g0 - 0.5), at(0, -WELL.half, g0 - 0.5), PAL.granite, [dx, 0, dz]);
    m.surf = SURF.concrete;
    face(m, at(WELL.run, -WELL.half, g0 + 0.1), at(WELL.run, WELL.half, g0 + 0.1), at(WELL.run, WELL.half, g0 - depth - 3), at(WELL.run, -WELL.half, g0 - depth - 3), PAL.wall, [-dx, 0, -dz]);
    // the roof over the lower end (where it goes in under the street): its
    // underside, and its top, level with the street at the well's top
    const roofSlab = (y, toward) => face(m, at(roofAt, -WELL.half, y), at(WELL.run, -WELL.half, y), at(WELL.run, WELL.half, y), at(roofAt, WELL.half, y), PAL.wall, toward);
    roofSlab(g0 - 0.25, [0, -1, 0]);
    roofSlab(g0, [0, 1, 0]);
    // and the floor, wall to wall, under the escalators and the stairs
    face(m, at(0, -WELL.half, g0 - FLOOR_UNDER), at(WELL.run, -WELL.half, g0 - depth - FLOOR_UNDER), at(WELL.run, WELL.half, g0 - depth - FLOOR_UNDER), at(0, WELL.half, g0 - FLOOR_UNDER), PAL.wall, [0, 1, 0]);
    // two escalators, and stairs between
    m.surf = SURF.stone;
    {
      const n = Math.ceil(WELL.run / STAIR.run);
      const half = 1.05 - ESCALATOR.half - 0.02;
      const rise = depth / n;
      for (let k = 0; k < n; k++) {
        // a step: its tread level with the escalators' at its middle, down to the floor
        const y = g0 - depth * ((k + 0.5) / n);
        const bottom = y - rise / 2 - FLOOR_UNDER;
        box(m, ...at(((k + 0.5) / n) * WELL.run, 0, (y + bottom) / 2), half, (y - bottom) / 2, WELL.run / n / 2, e.yaw, PAL.granite);
      }
    }
    m.surf = SURF.concrete;
    for (const c of [-1.05, 1.05]) {
      const n = Math.ceil(WELL.run / 0.4);
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) / n;
        box(m, ...at(WELL.run * u, c, g0 - depth * u - 0.05), ESCALATOR.half - 0.08, 0.06, 0.19, e.yaw, PAL.step);
        box(m, ...at(WELL.run * u + 0.17, c, g0 - depth * u + 0.012), ESCALATOR.half - 0.1, 0.006, 0.025, e.yaw, PAL.stepEdge);
      }
      for (const s of [-1, 1]) {
        const cc = c + s * ESCALATOR.half;
        quad(m, at(0, cc, g0), at(WELL.run, cc, g0 - depth), at(WELL.run, cc, g0 - depth + 0.95), at(0, cc, g0 + 0.95), PAL.steel);
        quad(m, at(0, cc, g0), at(0, cc, g0 + 0.95), at(WELL.run, cc, g0 - depth + 0.95), at(WELL.run, cc, g0 - depth), PAL.steel);
        const len = Math.hypot(WELL.run, depth);
        const mid = at(WELL.run / 2, cc, g0 - depth / 2 + 1.0);
        handrail(m, mid, len, -Math.atan2(depth, WELL.run), e.yaw, PAL.handrail);
      }
    }
    // the canopy over its top: steel ribs arched over it, glass between
    const R = ENTRY_ROOF;
    const ribs = Math.round(R.run / R.rib);
    const arc = 10;
    const ribAt = (u, k, out = 0) => {
      // k round the arch, 0..arc: up from the parapet on one side, over, down the other
      const t = (k / arc) * Math.PI;
      const c = -Math.cos(t) * (WELL.half + 0.3 + out);
      const y = g0 + WELL.wall + Math.sin(t) * (R.up - WELL.wall) + out;
      return at(u, c, y);
    };
    m.surf = SURF.glass;
    for (let i = 0; i < ribs; i++) {
      const u0 = (i / ribs) * R.run;
      const u1 = ((i + 1) / ribs) * R.run;
      for (let k = 0; k < arc; k++) {
        const P = [ribAt(u0, k), ribAt(u1, k), ribAt(u1, k + 1), ribAt(u0, k + 1)];
        quad(m, P[0], P[1], P[2], P[3], PAL.glass);
        quad(m, P[0], P[3], P[2], P[1], PAL.glass);
      }
    }
    m.surf = SURF.steel;
    for (let i = 0; i <= ribs; i++) {
      const u = (i / ribs) * R.run;
      for (let k = 0; k < arc; k++) {
        const a = ribAt(u, k, 0.03);
        const b = ribAt(u, k + 1, 0.03);
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        const run = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        // a rib's piece: a box turned across the well, sloping as the arch does
        ribPiece(m, mid, run, Math.atan2(b[1] - a[1], (b[0] - a[0]) * rx + (b[2] - a[2]) * rz), e.yaw, PAL.rib);
      }
    }
  }
  group.add(meshOf(m, mats.solid));
  return group;
}

// A piece of a canopy's rib: across the well (sloping at `pitch` up from
// level across it), at `mid`, `run` long.
function ribPiece(m, mid, run, pitch, yaw, col) {
  const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
  const [rx, rz] = [-fz, fx];
  const h = run / 2;
  const cp = Math.cos(pitch) * h;
  const sp = Math.sin(pitch) * h;
  const a = [mid[0] - rx * cp, mid[1] - sp, mid[2] - rz * cp];
  const b = [mid[0] + rx * cp, mid[1] + sp, mid[2] + rz * cp];
  const w = 0.05;
  const P = (p, s, y) => [p[0] + fx * w * s, p[1] + y, p[2] + fz * w * s];
  for (const s of [-1, 1]) face(m, P(a, s, -0.06), P(b, s, -0.06), P(b, s, 0.06), P(a, s, 0.06), col, [fx * s, 0, fz * s]);
  face(m, P(a, -1, 0.06), P(b, -1, 0.06), P(b, 1, 0.06), P(a, 1, 0.06), col, [-Math.sin(pitch) * rx, Math.cos(pitch), -Math.sin(pitch) * rz]);
  face(m, P(a, -1, -0.06), P(b, -1, -0.06), P(b, 1, -0.06), P(a, 1, -0.06), col, [Math.sin(pitch) * rx, -Math.cos(pitch), Math.sin(pitch) * rz]);
}
