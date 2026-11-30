// What the farm's buildings are made of, piece by piece: a Kit (faces, boxes,
// drums, rods and roofs welded into one mesh, each piece saying what it is
// made of so that the building material draws it: paint, shingle, tin,
// stone), the paints, and the solids and blockers a building leaves.
//
// All of it is in the farm's frame (+z toward the road, y up from the top of
// its yard) and put in the world by build.js: nothing big goes to the
// graphics card.

import * as THREE from 'three';
import { Mesher } from '../build/geometry.js';
import { quad } from '../build/faces.js';
import { SURF } from '../build/surfaces.js';

export const col = (hex) => new THREE.Color(hex);
export const PAL = {
  gravel: col(0x938b7a),
  gravelDark: col(0x7a7262),
  skirt: col(0x6a5d49),
  white: col(0xf2eee2),
  cream: col(0xe9e1c8),
  trim: col(0xfbf8ee),
  house: col(0xeee8d6),
  shutter: col(0x2f5a3a),
  door: col(0x7b2a22),
  glass: col(0x34505e),
  shingle: col(0x4b4540),
  chimney: col(0x9a4a35),
  stone: col(0x8b867b),
  barn: col(0x9a2a21),
  barnDark: col(0x6e1d17),
  tin: col(0x9ba2a6),
  tinDark: col(0x6d7479),
  wood: col(0x9a7a50),
  woodDark: col(0x6b5236),
  weathered: col(0x8c8372),
  rail: col(0x9a8b72),
  silo: col(0xc9c4b4),
  band: col(0x6f757a),
  red: col(0xc4382c),
  green: col(0x3f7a3a),
  dirt: col(0x6b5a3c),
  straw: col(0xc9ad62),
  hay: col(0xd8b858),
  hayDark: col(0xb89438),
  black: col(0x1c1c1c),
  steel: col(0xc8ccce),
};

const LIFT = 0.012; // m something painted on the ground stands off it

// ── A kit: faces, boxes and drums added to one mesh ─────────────────────────
export class Kit {
  constructor(surf = SURF.plain) {
    this.m = new Mesher();
    this.m.surf = surf;
  }
  // A flat face through three or four corners [x, y, z], in order round it
  // (anticlockwise seen from the side it faces).
  face(pts, color, surf = this.m.surf) {
    const m = this.m;
    const was = m.surf;
    m.surf = surf;
    quad(m, pts[0], pts[1], pts[2], pts[3] ?? pts[2], color);
    m.surf = was;
  }
  // A box (the underside only if `bottom`).
  box(x0, y0, z0, x1, y1, z1, color, surf = this.m.surf, bottom = false) {
    this.face([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], color, surf);
    if (bottom) this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], color, surf);
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color, surf);
    this.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], color, surf);
    this.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], color, surf);
    this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], color, surf);
  }
  // A box turned about the vertical: its middle (x, z), w across, d deep, from y0 to y1.
  turned(x, z, w, d, y0, y1, yaw, color, surf = this.m.surf) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const at = (u, v, y) => [x + u * c + v * s, y, z - u * s + v * c];
    const a = [-w / 2, -d / 2];
    const b = [w / 2, -d / 2];
    const e = [w / 2, d / 2];
    const f = [-w / 2, d / 2];
    this.face([at(...f, y1), at(...e, y1), at(...b, y1), at(...a, y1)], color, surf);
    this.face([at(...f, y0), at(...e, y0), at(...e, y1), at(...f, y1)], color, surf);
    this.face([at(...b, y0), at(...a, y0), at(...a, y1), at(...b, y1)], color, surf);
    this.face([at(...e, y0), at(...b, y0), at(...b, y1), at(...e, y1)], color, surf);
    this.face([at(...a, y0), at(...f, y0), at(...f, y1), at(...a, y1)], color, surf);
  }
  // An upright drum: radius r (rb at its foot), from y0 to y0 + h, at (x, z).
  drum(x, y0, z, r, h, color, surf = this.m.surf, seg = 14, rb = r) {
    const g = new THREE.CylinderGeometry(r, rb, h, seg, 1, false);
    this.m.add(g, new THREE.Matrix4().makeTranslation(x, y0 + h / 2, z), () => color, null, surf);
    g.dispose();
  }
  // A drum lying along x or z.
  rod(axis, x, y, z, r, len, color, surf = this.m.surf, seg = 10) {
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false);
    const mx = new THREE.Matrix4().makeRotationZ(axis === 'x' ? Math.PI / 2 : 0);
    if (axis === 'z') mx.makeRotationX(Math.PI / 2);
    mx.setPosition(x, y, z);
    this.m.add(g, mx, () => color, null, surf);
    g.dispose();
  }
  // A ball, or an egg, at (x, y, z).
  ball(x, y, z, rx, ry, rz, color, surf = this.m.surf, seg = 12) {
    const g = new THREE.SphereGeometry(1, seg, Math.max(4, seg >> 1));
    this.m.add(g, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(rx, ry, rz)), () => color, null, surf);
    g.dispose();
  }
  // A window: a pane of glass in a frame, in the plane z = `z` facing +z (or -z, `back`).
  window(cx, cy, z, w, h, frame, glass = PAL.glass, back = false) {
    const t = 0.06;
    const dz = back ? -LIFT : LIFT;
    const f = (x0, y0, x1, y1, c, zz) => {
      const q = [[x0, y0, zz], [x1, y0, zz], [x1, y1, zz], [x0, y1, zz]];
      this.face(back ? [...q].reverse() : q, c, SURF.paint);
    };
    f(cx - w / 2 - t, cy - h / 2 - t, cx + w / 2 + t, cy + h / 2 + t, frame, z + dz);
    const g = [[cx - w / 2, cy - h / 2, z + dz * 2], [cx + w / 2, cy - h / 2, z + dz * 2], [cx + w / 2, cy + h / 2, z + dz * 2], [cx - w / 2, cy + h / 2, z + dz * 2]];
    this.face(back ? [...g].reverse() : g, glass, SURF.glass);
    f(cx - t / 2, cy - h / 2, cx + t / 2, cy + h / 2, frame, z + dz * 3);
    f(cx - w / 2, cy - t / 2, cx + w / 2, cy + t / 2, frame, z + dz * 3);
  }
  mesh(material, shadow = true) {
    if (this.m.empty) return null;
    const mesh = new THREE.Mesh(this.m.build(), material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    return mesh;
  }
}

// ── Solids ──────────────────────────────────────────────────────────────────
// Each a capsule in the farm's frame, measured up from the top of its yard
// (build.js puts them into the world).
export const wall = (out, ax, az, bx, bz, h, r = 0.13, bottom = 0) => out.push({ ax, az, bx, bz, r, topA: h, topB: h, bottom });
// a rectangle's four walls
export function walls(out, x0, z0, x1, z1, h, r) {
  wall(out, x0, z0, x1, z0, h, r);
  wall(out, x1, z0, x1, z1, h, r);
  wall(out, x1, z1, x0, z1, h, r);
  wall(out, x0, z1, x0, z0, h, r);
}
// A box the camera doesn't look through: its corners, in the farm's frame.
export const blocker = (out, x0, y0, z0, x1, y1, z1) => out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], yaw: 0 });

// A gable roof over a rectangle: its ridge along z (`along: 'z'`) or x, the
// eaves at y0, the ridge `rise` over them, the roof overhanging by `over` all
// round, with a gable wall at each end if `gables` (coloured `wallColor`).
export function gable(k, { x0, x1, z0, z1, y0, rise, over = 0.5, along = 'z', color, ridge = null, surf = SURF.shingle, gables = null, gableSurf = SURF.paint }) {
  const ox0 = x0 - over;
  const ox1 = x1 + over;
  const oz0 = z0 - over;
  const oz1 = z1 + over;
  const ridgeColor = ridge || color;
  if (along === 'z') {
    const xm = (x0 + x1) / 2;
    const up = y0 + rise;
    // the two slopes (a little thick: the edge shows)
    k.face([[ox0, y0 - 0.1 * 0, oz1], [xm, up, oz1], [xm, up, oz0], [ox0, y0, oz0]], color, surf);
    k.face([[xm, up, oz1], [ox1, y0, oz1], [ox1, y0, oz0], [xm, up, oz0]], color, surf);
    // (and their undersides, from inside)
    k.face([[ox0, y0, oz0], [xm, up, oz0], [xm, up, oz1], [ox0, y0, oz1]], PAL.woodDark, SURF.wood);
    k.face([[xm, up, oz0], [ox1, y0, oz0], [ox1, y0, oz1], [xm, up, oz1]], PAL.woodDark, SURF.wood);
    k.box(xm - 0.12, up - 0.04, oz0, xm + 0.12, up + 0.1, oz1, ridgeColor, surf);
    if (gables) {
      k.face([[x0, y0, z1], [x1, y0, z1], [xm, up - 0.05, z1]], gables, gableSurf);
      k.face([[x1, y0, z0], [x0, y0, z0], [xm, up - 0.05, z0]], gables, gableSurf);
    }
  } else {
    const zm = (z0 + z1) / 2;
    const up = y0 + rise;
    k.face([[ox0, y0, oz1], [ox1, y0, oz1], [ox1, up, zm], [ox0, up, zm]], color, surf);
    k.face([[ox0, up, zm], [ox1, up, zm], [ox1, y0, oz0], [ox0, y0, oz0]], color, surf);
    k.face([[ox0, up, zm], [ox1, up, zm], [ox1, y0, oz1], [ox0, y0, oz1]].reverse(), PAL.woodDark, SURF.wood);
    k.face([[ox0, y0, oz0], [ox1, y0, oz0], [ox1, up, zm], [ox0, up, zm]].reverse(), PAL.woodDark, SURF.wood);
    k.box(ox0, up - 0.04, zm - 0.12, ox1, up + 0.1, zm + 0.12, ridgeColor, surf);
    if (gables) {
      k.face([[x0, y0, z0], [x0, y0, z1], [x0, up - 0.05, zm]], gables, gableSurf);
      k.face([[x1, y0, z1], [x1, y0, z0], [x1, up - 0.05, zm]], gables, gableSurf);
    }
  }
}

// A painted stripe on the ground (a track, a path edge), from (ax, az) to
// (bx, bz), w wide, standing a hair over y.
export function stripe(k, ax, az, bx, bz, w, color, y = LIFT, surf = SURF.plain) {
  const dx = bx - ax;
  const dz = bz - az;
  const l = Math.hypot(dx, dz) || 1;
  const nx = (-dz / l) * (w / 2);
  const nz = (dx / l) * (w / 2);
  k.face([[ax - nx, y, az - nz], [bx - nx, y, bz - nz], [bx + nx, y, bz + nz], [ax + nx, y, az + nz]].reverse(), color, surf);
}
