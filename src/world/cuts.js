// Cuts in the ground: a stretch where something else stands in for the
// terrain, and the terrain has to get out of its way — the mouth of a cave,
// where a passage runs into the hillside and the hillside is opened up to let
// it in.
//
// A cut is a passage: a tunnel along a segment a→b in plan, with a floor that
// slopes from fa to fb, w its half-width and h its height, in the shape of an
// arch (archField). Terrain inside one isn't drawn, and nor is grass rooted in
// it; whatever owns the cut draws what is there instead. The terrain is cut a
// little short of the passage's own walls (SHRINK), so that where the two
// meet, the ground overlaps the rock rather than leaving a crack of sky.
// Round the hole, within RIM, the ground is broken rock and no grass grows:
// a brow over the opening, banks either side, an apron in front.
//
// An open cut ({ open: true }) is a trench instead (trenchField): straight
// down at its sides to its floor, square across at a and at b, and open to
// the sky over it, up to h over fa. It's for something dug into the ground
// with walls of its own, like the well of a Metro entrance, which an arch,
// narrowing towards its floor and rounded at its ends, can't follow.
//
//   setCuts([{ ax, az, bx, bz, fa, fb, w, h, open? }, …])   up to MAX_CUTS, nearest first
//   setCuts([…], owner)     …for someone else who cuts the ground (the gate
//                           of src/hell/): each owner's list is its own, and
//                           the ground is cut for the first of every list,
//                           then the second, as far as there is room
//
// The same arch is what a cave's passages are carved with (src/caves/), so
// the hole in the hillside and the tunnel behind it are one shape.

import * as THREE from 'three';

export const MAX_CUTS = 4;
export const SHRINK = 0.15; // m: the ground stops this far inside the passage
export const RIM = 2.4; // m round the hole that is bare rock

// The cross-section of a passage: a flat floor, walls that bow out to their
// widest a little above it (SPRING of the height), and a rounded roof.
export const ARCH = { spring: 0.4, below: 1.35 };

// How far outside an arch a point is, roughly in metres: < 0 inside.
//   dl  distance across, from the middle of the passage
//   v   height above its floor
export function archField(dl, v, w, h) {
  const hc = h * ARCH.spring;
  const ey = v > hc ? (v - hc) / (h - hc) : (v - hc) / (hc * ARCH.below);
  const ex = dl / w;
  const e = Math.sqrt(ex * ex + ey * ey) - 1;
  const f = e * Math.min(w, h - hc);
  return f > -v ? f : -v;
}

// How far outside an open cut a point is, in metres: < 0 inside.
//   across  distance across, from the line down its middle
//   past    how far past its nearer end it is, along it (< 0 between its ends)
//   v       height above its floor
//   top     height above where its floor starts (fa)
export function trenchField(across, past, v, top, w, h) {
  return Math.max(across - w, past, -v, top - h);
}

// archField (or trenchField, for an open cut) for a cut
// { ax, az, bx, bz, fa, fb, w, h, open } at (x, y, z).
// out (optional) gets t, how far along it the nearest point is (0..1).
export function cutField(x, y, z, c, out = null) {
  const ex = c.bx - c.ax;
  const ez = c.bz - c.az;
  const l2 = ex * ex + ez * ez;
  const s = l2 > 1e-9 ? ((x - c.ax) * ex + (z - c.az) * ez) / l2 : 0;
  const t = s < 0 ? 0 : s > 1 ? 1 : s;
  if (out) out.t = t;
  const v = y - (c.fa + (c.fb - c.fa) * t);
  if (c.open) {
    const l = Math.sqrt(l2);
    const across = l > 1e-4 ? Math.abs((x - c.ax) * ez - (z - c.az) * ex) / l : Math.hypot(x - c.ax, z - c.az);
    return trenchField(across, Math.max(-s, s - 1) * l, v, y - c.fa, c.w, c.h);
  }
  const dl = Math.hypot(x - c.ax - ex * t, z - c.az - ez * t);
  return archField(dl, v, c.w, c.h);
}

// Shared by every material that has to keep out of a cut (see
// world/materials.js): .value is set in place, so one setCuts reaches them all.
// Where a cut starts is a place, so uCutAt is slid with the scene while a
// frame is drawn (world/index.js registers it with game.origin); the rest
// are lengths and heights, which the slide doesn't touch.
export const CUTS = {
  uCutAt: { value: Array.from({ length: MAX_CUTS }, () => new THREE.Vector2()) }, // ax, az
  uCutRun: { value: Array.from({ length: MAX_CUTS }, () => new THREE.Vector2()) }, // bx - ax, bz - az
  uCutB: { value: Array.from({ length: MAX_CUTS }, () => new THREE.Vector4()) }, // fa, fb, w, h (h 0: none; < 0: an open cut, -h high)
};

const owners = new Map(); // owner -> its cuts

export function setCuts(mine, owner = 'caves') {
  if (mine && mine.length) owners.set(owner, mine);
  else owners.delete(owner);
  // a turn each, so nobody's nearest is crowded out by another's fourth
  const list = [];
  for (let n = 0; list.length < MAX_CUTS; n++) {
    let any = false;
    for (const cuts of owners.values()) {
      if (n >= cuts.length) continue;
      any = true;
      if (list.length < MAX_CUTS) list.push(cuts[n]);
    }
    if (!any) break;
  }
  for (let i = 0; i < MAX_CUTS; i++) {
    const c = list[i];
    if (c) {
      CUTS.uCutAt.value[i].set(c.ax, c.az);
      CUTS.uCutRun.value[i].set(c.bx - c.ax, c.bz - c.az);
      CUTS.uCutB.value[i].set(c.fa, c.fb, c.w, c.open ? -c.h : c.h);
    } else CUTS.uCutB.value[i].set(0, 0, 1, 0);
  }
}

// groundCut(p): how far drawn point p (modelMatrix * position, which is
// where uCutAt is drawn too) is outside the nearest cut (about m; < 0 inside
// one). inCut(p): is it inside one, SHRINK in from its walls?
// cutRim(f): 0..1, how much of the rock round a hole there is at groundCut f.
export const CUT_GLSL = /* glsl */ `
uniform vec2 uCutAt[${MAX_CUTS}];
uniform vec2 uCutRun[${MAX_CUTS}];
uniform vec4 uCutB[${MAX_CUTS}];
float archField(float dl, float v, float w, float h) {
  float hc = h * ${ARCH.spring.toFixed(3)};
  float ey = v > hc ? (v - hc) / (h - hc) : (v - hc) / (hc * ${ARCH.below.toFixed(3)});
  float f = (length(vec2(dl / w, ey)) - 1.0) * min(w, h - hc);
  return max(f, -v);
}
float groundCut(vec3 p) {
  float best = 1e9;
  for (int i = 0; i < ${MAX_CUTS}; i++) {
    vec4 b = uCutB[i];
    if (b.w == 0.0) continue;
    vec2 e = uCutRun[i];
    vec2 d = p.xz - uCutAt[i];
    float l2 = max(dot(e, e), 1e-9);
    float s = dot(d, e) / l2;
    float t = clamp(s, 0.0, 1.0);
    float v = p.y - mix(b.x, b.y, t);
    if (b.w > 0.0) {
      best = min(best, archField(length(d - e * t), v, b.z, b.w));
    } else {
      // an open cut (trenchField): square across its ends, open over it
      float l = sqrt(l2);
      float f = max(abs(d.x * e.y - d.y * e.x) / l - b.z, max(-s, s - 1.0) * l);
      best = min(best, max(max(f, -v), p.y - b.x + b.w));
    }
  }
  return best;
}
bool inCut(vec3 p) {
  return groundCut(p) < -${SHRINK.toFixed(3)};
}
float cutRim(float f) {
  return 1.0 - smoothstep(${(RIM * 0.25).toFixed(3)}, ${RIM.toFixed(3)}, f);
}
`;
