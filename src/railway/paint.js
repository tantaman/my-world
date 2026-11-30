// The pictures in a saloon car, drawn on 2D canvases in code: the marquetry
// (urns and vines, shell fans, an oval medallion, an arch with a sunburst over
// wooded hills), the Wilton carpet, framed prints, the clock face, a menu card,
// the lace antimacassar. A canvas is 2D, so this runs only where there is a
// page; elsewhere (the tests) they are left out and only where each picture
// lies on its atlas is said.
//
// Ported from The Golden Line (src/train/textures.js), which is MIT licensed:
//
//   Copyright (c) 2026 Prasenjit (StarKnightt)
//   Permission is hereby granted, free of charge, to any person obtaining a
//   copy of this software and associated documentation files (the
//   "Software"), to deal in the Software without restriction, including
//   without limitation the rights to use, copy, modify, merge, publish,
//   distribute, sublicense, and/or sell copies of the Software, and to permit
//   persons to whom the Software is furnished to do so, subject to the
//   following conditions: The above copyright notice and this permission
//   notice shall be included in all copies or substantial portions of the
//   Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND
//   (full text: https://github.com/StarKnightt/golden-line/blob/master/LICENSE).
//
// What changed in the port: three.js's WebGL renderer (not WebGPU's), the
// letters and crest that name that train left out, and the atlases are made
// when asked for, not at load.
//
//   inlayAtlas()  -> { texture, rects }   marquetry: pillar, wide, oval, arch, table, band
//   carpetTexture() -> texture            a Wilton, tiling seamlessly, CARPET_M metres square
//   artAtlas()    -> { texture, rects }   paintingA, paintingB, clock, menu, notice, etched, lace
//
// Each rect is [u0, v0, u1, v1] on its atlas.

import * as THREE from 'three';
import { mulberry32 } from '../noise.js';

const HAS_CANVAS = typeof document !== 'undefined';
export const CARPET_M = 0.64;
const rand = mulberry32(4711);
const R = (a = 0, b = 1) => a + (b - a) * rand();

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, { repeat = false, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  return t;
}

/** UV rectangle [u0, v0, u1, v1] of a pixel rectangle in a W x H canvas (v up). */
const uvRect = (W, H) => ([x, y, w, h]) => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];

function goldFill(g, y0, y1) {
  const grad = g.createLinearGradient(0, y0, 0, y1);
  grad.addColorStop(0, '#fff0b8');
  grad.addColorStop(0.34, '#e8b64a');
  grad.addColorStop(0.58, '#a8731f');
  grad.addColorStop(0.8, '#e2ad45');
  grad.addColorStop(1, '#f7d98a');
  return grad;
}

/** Where each picture lies on its atlas, `inset` pixels in from its edge. */
function rectsOf(size, px, inset = 0) {
  return Object.fromEntries(Object.entries(px).map(([k, v]) => [k, uvRect(...size)([v[0] + inset, v[1] + inset, v[2] - 2 * inset, v[3] - 2 * inset])]));
}

// ------------------------------------------------------------------ mahogany
function grain(g, x0, y0, w, h, { base = '#4d160c', dark = '#1f0603', light = '#7c2c14', along = 'x', lines = 520, figure = 0.55 } = {}) {
  g.save();
  g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  g.fillStyle = base; g.fillRect(x0, y0, w, h);
  const L = along === 'x' ? w : h, S = along === 'x' ? h : w;
  g.translate(x0, y0);
  if (along === 'y') { g.translate(w, 0); g.rotate(Math.PI / 2); }
  // broad ribbon figure: alternating warm and dark bands that waver
  for (let i = 0; i < 46; i++) {
    const y = R(0, S), th = R(S * 0.012, S * 0.075), k = 1 + Math.floor(R(0, 3)), ph = R(0, 6.28), amp = R(2, S * 0.025);
    g.globalAlpha = R(0.08, 0.3) * figure * 1.5;
    g.strokeStyle = rand() < 0.5 ? light : dark;
    g.lineWidth = th;
    for (const off of [-S, 0, S]) {
      g.beginPath();
      for (let x = 0; x <= L; x += 12) {
        const yy = y + off + Math.sin((x / L) * Math.PI * 2 * k + ph) * amp;
        if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.stroke();
    }
  }
  for (let i = 0; i < lines; i++) {
    const y = R(0, S), k = 1 + Math.floor(R(0, 4)), ph = R(0, 6.28), amp = R(0.5, S * 0.012);
    g.globalAlpha = R(0.1, 0.42);
    g.strokeStyle = rand() < 0.62 ? dark : light;
    g.lineWidth = R(0.5, 2.2);
    g.beginPath();
    for (let x = 0; x <= L; x += 10) {
      const yy = y + Math.sin((x / L) * Math.PI * 2 * k + ph) * amp + Math.sin((x / L) * Math.PI * 2 * 9 + ph * 3) * 0.7;
      if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
    }
    g.stroke();
  }
  // pores
  g.fillStyle = dark;
  for (let i = 0; i < (L * S) / 190; i++) {
    g.globalAlpha = R(0.15, 0.55);
    g.fillRect(R(0, L), R(0, S), R(1.5, 5), 1);
  }
  // shimmering cross figure ("fiddleback")
  for (let i = 0; i < 150; i++) {
    const x = (i / 150) * L + R(-3, 3);
    g.globalAlpha = R(0.0, 0.11) * figure;
    g.strokeStyle = i % 2 ? '#c4602c' : '#120302';
    g.lineWidth = R(2, 7);
    g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + R(-9, 9), S * 0.33, x + R(-9, 9), S * 0.66, x, S); g.stroke();
  }
  g.restore();
}

// ------------------------------------------------------------------ marquetry
const INLAY = [1024, 1024];
const INLAY_PX = {
  pillar: [0, 0, 256, 768],
  wide: [256, 0, 768, 256],
  oval: [256, 256, 384, 384],
  arch: [640, 256, 384, 768],
  table: [256, 640, 384, 384],
  band: [0, 768, 256, 256],
};
const SATIN = '#c4904a', BOX = '#dcb271', ROSE = '#6a2412', EBONY = '#160904', OLIVE = '#7d5a28';

function stringing(g, x, y, w, h, inset, r = 0) {
  g.lineWidth = 7; g.strokeStyle = EBONY; g.beginPath(); g.roundRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset, r); g.stroke();
  g.lineWidth = 3.4; g.strokeStyle = BOX; g.beginPath(); g.roundRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset, r); g.stroke();
}

/** Crossbanded border: short staves of veneer laid across the run. */
function crossband(g, x, y, w, h, t) {
  const stave = (sx, sy, sw, sh, vertical) => {
    grain(g, sx, sy, sw, sh, { base: '#6b2510', dark: '#2a0a03', light: '#9a4520', along: vertical ? 'y' : 'x', lines: 5, figure: 0.3 });
  };
  for (let px = x; px < x + w; px += 14) { stave(px, y, Math.min(14, x + w - px), t, true); stave(px, y + h - t, Math.min(14, x + w - px), t, true); }
  for (let py = y + t; py < y + h - t; py += 14) { stave(x, py, t, Math.min(14, y + h - t - py), false); stave(x + w - t, py, t, Math.min(14, y + h - t - py), false); }
}

function leaf(g, x, y, a, len, wid, fill) {
  g.save(); g.translate(x, y); g.rotate(a);
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.45, -wid, len, 0); g.quadraticCurveTo(len * 0.45, wid, 0, 0);
  g.fillStyle = fill; g.fill();
  g.strokeStyle = 'rgba(30,12,3,0.75)'; g.lineWidth = 1.2; g.stroke();
  g.beginPath(); g.moveTo(1, 0); g.lineTo(len * 0.85, 0); g.stroke();
  g.restore();
}

function flower(g, x, y, r, petals, fill, heart) {
  for (let i = 0; i < petals; i++) leaf(g, x, y, (i / petals) * Math.PI * 2 + R(-0.1, 0.1), r, r * 0.42, fill);
  g.beginPath(); g.arc(x, y, r * 0.26, 0, Math.PI * 2); g.fillStyle = heart; g.fill();
}

function vine(g, x0, y0, cx, cy, x1, y1, leaves, size) {
  g.strokeStyle = SATIN; g.lineWidth = 3;
  g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke();
  for (let i = 1; i <= leaves; i++) {
    const t = i / (leaves + 0.4), u = 1 - t;
    const x = u * u * x0 + 2 * u * t * cx + t * t * x1, y = u * u * y0 + 2 * u * t * cy + t * t * y1;
    const dx = 2 * u * (cx - x0) + 2 * t * (x1 - cx), dy = 2 * u * (cy - y0) + 2 * t * (y1 - cy);
    const a = Math.atan2(dy, dx) + (i % 2 ? 0.85 : -0.85);
    leaf(g, x, y, a, size * R(0.8, 1.15), size * 0.34, i % 3 ? SATIN : OLIVE);
  }
}

function shellFan(g, x, y, r, a0, a1, ribs = 9) {
  for (let i = 0; i < ribs; i++) {
    const s = a0 + ((a1 - a0) * i) / ribs, e = a0 + ((a1 - a0) * (i + 1)) / ribs;
    const grad = g.createRadialGradient(x, y, r * 0.1, x, y, r);
    grad.addColorStop(0, EBONY); grad.addColorStop(0.35, i % 2 ? ROSE : OLIVE); grad.addColorStop(1, i % 2 ? BOX : SATIN);
    g.beginPath(); g.moveTo(x, y); g.arc(x, y, r * (1 - 0.0), s, e); g.closePath(); g.fillStyle = grad; g.fill();
    g.lineWidth = 1.4; g.strokeStyle = EBONY; g.stroke();
  }
  g.beginPath(); g.arc(x, y, r * 0.2, a0, a1); g.lineTo(x, y); g.fillStyle = BOX; g.fill();
}

function urn(g, cx, y, s) {
  g.fillStyle = SATIN; g.strokeStyle = EBONY; g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(cx - 14 * s, y); g.lineTo(cx + 14 * s, y); g.lineTo(cx + 7 * s, y - 14 * s);
  g.bezierCurveTo(cx + 40 * s, y - 26 * s, cx + 46 * s, y - 62 * s, cx + 26 * s, y - 74 * s);
  g.lineTo(cx - 26 * s, y - 74 * s);
  g.bezierCurveTo(cx - 46 * s, y - 62 * s, cx - 40 * s, y - 26 * s, cx - 7 * s, y - 14 * s);
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = BOX; g.fillRect(cx - 31 * s, y - 82 * s, 62 * s, 8 * s); g.strokeRect(cx - 31 * s, y - 82 * s, 62 * s, 8 * s);
  g.strokeStyle = ROSE; g.lineWidth = 3 * s;
  for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(cx + i * 7 * s, y - 20 * s); g.quadraticCurveTo(cx + i * 13 * s, y - 45 * s, cx + i * 8 * s, y - 70 * s); g.stroke(); }
  for (const d of [-1, 1]) {
    g.strokeStyle = SATIN; g.lineWidth = 4 * s;
    g.beginPath(); g.moveTo(cx + d * 28 * s, y - 72 * s); g.bezierCurveTo(cx + d * 66 * s, y - 92 * s, cx + d * 64 * s, y - 44 * s, cx + d * 39 * s, y - 48 * s); g.stroke();
  }
}

export function inlayAtlas() {
  if (!HAS_CANVAS) return { texture: null, rects: rectsOf(INLAY, INLAY_PX) };
  const [c, g] = canvas(...INLAY);
  grain(g, 0, 0, 1024, 1024, { along: 'y', lines: 900 });

  { // tall pillar panel: urn of flowers with rising scrolls
    const [x, y, w, h] = INLAY_PX.pillar;
    grain(g, x, y, w, h, { along: 'y', base: '#451308', lines: 160 });
    crossband(g, x, y, w, h, 22);
    stringing(g, x, y, w, h, 24);
    stringing(g, x, y, w, h, 44, 26);
    const cx = x + w / 2;
    urn(g, cx, y + 600, 1.25);
    vine(g, cx, y + 497, cx - 8, y + 330, cx, y + 150, 11, 40);
    vine(g, cx - 6, y + 497, cx - 106, y + 440, cx - 50, y + 290, 7, 34);
    vine(g, cx + 6, y + 497, cx + 106, y + 440, cx + 50, y + 290, 7, 34);
    vine(g, cx - 4, y + 420, cx - 96, y + 320, cx - 26, y + 205, 5, 28);
    vine(g, cx + 4, y + 420, cx + 96, y + 320, cx + 26, y + 205, 5, 28);
    flower(g, cx, y + 140, 40, 9, BOX, ROSE);
    flower(g, cx - 52, y + 280, 27, 8, SATIN, EBONY);
    flower(g, cx + 52, y + 280, 27, 8, SATIN, EBONY);
    flower(g, cx - 22, y + 202, 18, 7, BOX, ROSE);
    flower(g, cx + 22, y + 202, 18, 7, BOX, ROSE);
    shellFan(g, cx, y + 704, 44, Math.PI, Math.PI * 2, 11);
    shellFan(g, cx, y + 62, 36, 0, Math.PI, 9);
    vine(g, cx, y + 650, cx - 80, y + 660, cx - 62, y + 590, 4, 20);
    vine(g, cx, y + 650, cx + 80, y + 660, cx + 62, y + 590, 4, 20);
  }
  { // wide panel under the windows: quarter fans and a shell oval
    const [x, y, w, h] = INLAY_PX.wide;
    grain(g, x, y, w, h, { along: 'x', base: '#4a150a', lines: 260 });
    crossband(g, x, y, w, h, 20);
    stringing(g, x, y, w, h, 22);
    stringing(g, x, y, w, h, 40, 6);
    shellFan(g, x + 42, y + 42, 50, 0, Math.PI / 2, 6);
    shellFan(g, x + w - 42, y + 42, 50, Math.PI / 2, Math.PI, 6);
    shellFan(g, x + 42, y + h - 42, 50, -Math.PI / 2, 0, 6);
    shellFan(g, x + w - 42, y + h - 42, 50, Math.PI, Math.PI * 1.5, 6);
    const cx = x + w / 2, cy = y + h / 2;
    g.beginPath(); g.ellipse(cx, cy, 96, 68, 0, 0, Math.PI * 2); g.fillStyle = '#2c0c05'; g.fill(); g.lineWidth = 5; g.strokeStyle = BOX; g.stroke();
    g.save(); g.translate(cx, cy); g.scale(1.4, 1); shellFan(g, 0, 0, 54, 0, Math.PI * 2, 24); g.restore();
    for (const d of [-1, 1]) {
      vine(g, cx + d * 100, cy, cx + d * 190, cy - 76, cx + d * 288, cy - 6, 9, 30);
      vine(g, cx + d * 100, cy + 4, cx + d * 180, cy + 74, cx + d * 262, cy + 22, 7, 24);
      flower(g, cx + d * 296, cy - 4, 20, 8, BOX, ROSE);
    }
  }
  { // oval medallion
    const [x, y, w, h] = INLAY_PX.oval;
    grain(g, x, y, w, h, { along: 'y', base: '#4a150a', lines: 160 });
    const cx = x + w / 2, cy = y + h / 2;
    g.beginPath(); g.ellipse(cx, cy, 150, 178, 0, 0, Math.PI * 2); g.lineWidth = 16; g.strokeStyle = EBONY; g.stroke(); g.lineWidth = 7; g.strokeStyle = SATIN; g.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      vine(g, cx, cy, cx + Math.cos(a + 0.5) * 70, cy + Math.sin(a + 0.5) * 80, cx + Math.cos(a) * 118, cy + Math.sin(a) * 142, 4, 28);
    }
    flower(g, cx, cy, 52, 12, BOX, ROSE);
  }
  { // end wall: arched panel, a sunburst over wooded hills
    const [x, y, w, h] = INLAY_PX.arch;
    grain(g, x, y, w, h, { along: 'y', base: '#431207', lines: 220 });
    crossband(g, x, y, w, h, 20);
    stringing(g, x, y, w, h, 22);
    const cx = x + w / 2;
    g.save();
    g.beginPath(); g.moveTo(x + 60, y + 520); g.lineTo(x + 60, y + 220); g.arc(cx, y + 220, w / 2 - 60, Math.PI, 0); g.lineTo(x + w - 60, y + 520); g.closePath(); g.clip();
    const sky = g.createLinearGradient(0, y + 80, 0, y + 440);
    sky.addColorStop(0, '#7a3214'); sky.addColorStop(1, '#d29a4e');
    g.fillStyle = sky; g.fillRect(x, y, w, 540);
    for (let i = 0; i < 25; i++) {
      g.beginPath(); g.moveTo(cx, y + 360);
      const a = Math.PI + (i / 25) * Math.PI;
      g.lineTo(cx + Math.cos(a) * 400, y + 360 + Math.sin(a) * 400);
      g.lineTo(cx + Math.cos(a + 0.06) * 400, y + 360 + Math.sin(a + 0.06) * 400);
      g.fillStyle = 'rgba(232,192,120,0.55)'; g.fill();
    }
    g.beginPath(); g.arc(cx, y + 362, 44, 0, Math.PI * 2); g.fillStyle = BOX; g.fill();
    const hill = (base, amp, fill, ph) => {
      g.beginPath(); g.moveTo(x, y + 540);
      for (let px = 0; px <= w; px += 8) g.lineTo(x + px, y + base + Math.sin(px * 0.021 + ph) * amp + Math.sin(px * 0.056 + ph * 2) * amp * 0.35);
      g.lineTo(x + w, y + 540); g.fillStyle = fill; g.fill();
    };
    hill(372, 26, OLIVE, 1.2); hill(416, 22, ROSE, 3.6); hill(458, 18, '#3a1608', 5.2);
    for (let i = 0; i < 36; i++) {
      const px = R(x + 60, x + w - 60), py = R(y + 430, y + 505), s = R(6, 16);
      g.beginPath(); g.moveTo(px, py - s * 2); g.lineTo(px + s * 0.55, py); g.lineTo(px - s * 0.55, py); g.fillStyle = EBONY; g.fill();
    }
    g.restore();
    g.lineWidth = 12; g.strokeStyle = EBONY;
    g.beginPath(); g.moveTo(x + 60, y + 520); g.lineTo(x + 60, y + 220); g.arc(cx, y + 220, w / 2 - 60, Math.PI, 0); g.lineTo(x + w - 60, y + 520); g.closePath(); g.stroke();
    g.lineWidth = 5; g.strokeStyle = BOX; g.stroke();
    vine(g, cx, y + 650, cx - 100, y + 700, cx - 130, y + 590, 8, 30);
    vine(g, cx, y + 650, cx + 100, y + 700, cx + 130, y + 590, 8, 30);
    flower(g, cx, y + 648, 34, 10, BOX, ROSE);
  }
  { // polished table top: quartered veneer, banding and a corner-fanned centre
    const [x, y, w, h] = INLAY_PX.table;
    grain(g, x, y, w, h, { along: 'x', base: '#52180b', light: '#8c3418', lines: 220, figure: 0.9 });
    crossband(g, x, y, w, h, 26);
    stringing(g, x, y, w, h, 28);
    for (const [px, py, a] of [[48, 48, 0], [w - 48, 48, 1], [w - 48, h - 48, 2], [48, h - 48, 3]]) shellFan(g, x + px, y + py, 36, a * Math.PI / 2, (a + 1) * Math.PI / 2, 5);
    g.save(); g.translate(x + w / 2, y + h / 2); g.scale(1.25, 0.85); shellFan(g, 0, 0, 52, 0, Math.PI * 2, 22); g.restore();
  }
  {
    const [x, y, w, h] = INLAY_PX.band;
    grain(g, x, y, w, h, { along: 'x', base: '#45140a', lines: 90 });
    crossband(g, x, y, w, h, 20);
    stringing(g, x, y, w, h, 22);
  }
  const rects = rectsOf(INLAY, INLAY_PX, 1);
  return { texture: toTexture(c), rects };
}

// ------------------------------------------------------------------ carpet (tiles seamlessly, 0.64 m square)
export function carpetTexture() {
  if (!HAS_CANVAS) return null;
  const S = 512;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#3c070b'; g.fillRect(0, 0, S, S);
  const wrapDraw = (fn) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.save(); g.translate(ox, oy); fn(); g.restore(); } };
  wrapDraw(() => {
    // ogee lattice
    g.strokeStyle = '#97702c'; g.lineWidth = 9;
    for (const dx of [0, S / 2]) {
      g.beginPath(); g.moveTo(dx, 0);
      g.bezierCurveTo(dx + S * 0.34, S * 0.16, dx + S * 0.34, S * 0.34, dx, S * 0.5);
      g.bezierCurveTo(dx - S * 0.34, S * 0.66, dx - S * 0.34, S * 0.84, dx, S);
      g.stroke();
    }
    g.strokeStyle = '#16281c'; g.lineWidth = 3;
    for (const dx of [14, S / 2 + 14]) {
      g.beginPath(); g.moveTo(dx, 0);
      g.bezierCurveTo(dx + S * 0.34, S * 0.16, dx + S * 0.34, S * 0.34, dx, S * 0.5);
      g.bezierCurveTo(dx - S * 0.34, S * 0.66, dx - S * 0.34, S * 0.84, dx, S);
      g.stroke();
    }
    for (const [px, py] of [[S * 0.25, S * 0.25], [S * 0.75, S * 0.75], [S * 0.75, S * 0.25], [S * 0.25, S * 0.75]]) {
      const big = (px < S / 2) === (py < S / 2);
      const r = big ? 54 : 34;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        leaf(g, px + Math.cos(a) * r * 0.35, py + Math.sin(a) * r * 0.35, a, r, r * 0.3, big ? '#8d231d' : '#3d5434');
      }
      flower(g, px, py, r * 0.72, big ? 12 : 6, big ? '#b68a38' : '#a8512a', '#2a0405');
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        leaf(g, px + Math.cos(a) * r, py + Math.sin(a) * r, a, 38, 12, '#2f472a');
      }
    }
    for (const [px, py] of [[0, S * 0.25], [S / 2, S * 0.75], [0, S * 0.75], [S / 2, S * 0.25]]) {
      flower(g, px, py, 20, 5, '#c29a4a', '#53100d');
    }
  });
  // woven pile
  const img = g.getImageData(0, 0, S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = (y * S + x) * 4;
      const n = 0.78 + rand() * 0.4 + ((x % 3 === 0) ? -0.07 : 0) + ((y % 3 === 0) ? -0.07 : 0);
      img.data[k] *= n; img.data[k + 1] *= n; img.data[k + 2] *= n;
    }
  }
  g.putImageData(img, 0, 0);
  return toTexture(c, { repeat: true });
}

// ------------------------------------------------------------------ prints, clock, menu, etched glass, lace
const ART = [1024, 1024];
const ART_PX = {
  paintingA: [0, 0, 448, 320],
  paintingB: [448, 0, 448, 320],
  clock: [0, 320, 256, 256],
  menu: [256, 320, 192, 256],
  notice: [448, 336, 384, 96],
  etched: [640, 448, 256, 512],
  lace: [0, 592, 384, 400],
  white: [940, 20, 40, 40],
};

function painting(g, [x, y, w, h], dusk) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const sky = g.createLinearGradient(0, y, 0, y + h * 0.62);
  sky.addColorStop(0, dusk ? '#49567c' : '#7899b4'); sky.addColorStop(1, dusk ? '#e29a62' : '#e9d9ab');
  g.fillStyle = sky; g.fillRect(x, y, w, h);
  for (let i = 0; i < 60; i++) {
    g.globalAlpha = R(0.05, 0.2); g.fillStyle = '#fff3d8';
    g.beginPath(); g.ellipse(x + R(0, w), y + R(10, h * 0.35), R(18, 70), R(5, 16), 0, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
  const ridge = (base, amp, fill, f) => {
    g.beginPath(); g.moveTo(x, y + h);
    for (let px = 0; px <= w; px += 6) g.lineTo(x + px, y + h * base + Math.sin(px * f) * amp + Math.sin(px * f * 2.7 + 2) * amp * 0.4);
    g.lineTo(x + w, y + h); g.fillStyle = fill; g.fill();
  };
  ridge(0.52, 22, dusk ? '#6d5466' : '#8a93a0', 0.014);
  ridge(0.63, 17, dusk ? '#5a3f3c' : '#6e7551', 0.019);
  ridge(0.74, 12, dusk ? '#3f2f22' : '#7b6a2f', 0.012);
  g.fillStyle = dusk ? '#e6a95e' : '#cdd8d2';
  g.beginPath(); g.moveTo(x + w * 0.44, y + h * 0.72); g.bezierCurveTo(x + w * 0.6, y + h * 0.78, x + w * 0.3, y + h * 0.86, x + w * 0.5, y + h); g.lineTo(x + w * 0.76, y + h); g.bezierCurveTo(x + w * 0.46, y + h * 0.88, x + w * 0.72, y + h * 0.78, x + w * 0.5, y + h * 0.72); g.fill();
  // viaduct
  g.strokeStyle = '#4a352a'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(x + w * 0.1, y + h * 0.66); g.lineTo(x + w * 0.9, y + h * 0.66); g.stroke();
  g.lineWidth = 3;
  for (let i = 0; i < 12; i++) { const ax = x + w * 0.12 + i * w * 0.065; g.beginPath(); g.moveTo(ax, y + h * 0.78); g.lineTo(ax, y + h * 0.69); g.arc(ax + w * 0.026, y + h * 0.69, w * 0.026, Math.PI, 0); g.stroke(); }
  for (let i = 0; i < 150; i++) {
    const left = rand() < 0.5;
    const px = x + (left ? R(0, w * 0.3) : R(w * 0.72, w)), py = y + R(h * 0.72, h);
    g.fillStyle = ['#2c3317', '#42461d', '#6d4a17', '#1f2812'][Math.floor(R(0, 4))];
    g.beginPath(); g.ellipse(px, py, R(4, 15), R(8, 22), 0, 0, Math.PI * 2); g.fill();
  }
  // brush texture
  for (let i = 0; i < 1500; i++) { g.globalAlpha = 0.07; g.fillStyle = rand() < 0.5 ? '#fff0cc' : '#1a1008'; g.fillRect(x + R(0, w), y + R(0, h), R(2, 12), R(1, 3)); }
  g.restore();
}

export function artAtlas() {
  if (!HAS_CANVAS) return { texture: null, rects: rectsOf(ART, ART_PX) };
  const [c, g] = canvas(...ART);
  painting(g, ART_PX.paintingA, false);
  painting(g, ART_PX.paintingB, true);
  { // saloon clock
    const [x, y, w] = ART_PX.clock; const r = w / 2;
    g.save(); g.translate(x + r, y + r);
    g.beginPath(); g.arc(0, 0, r - 2, 0, Math.PI * 2); g.fillStyle = goldFill(g, -r, r); g.fill();
    g.beginPath(); g.arc(0, 0, r - 18, 0, Math.PI * 2); g.fillStyle = '#efe6cb'; g.fill();
    g.fillStyle = '#1a120a'; g.font = 'bold 24px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      g.fillText(n, Math.cos(a) * (r - 42), Math.sin(a) * (r - 42));
    });
    g.strokeStyle = '#150e08'; g.lineCap = 'round';
    g.lineWidth = 8; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(Math.PI * 0.93) * 46, Math.sin(Math.PI * 0.93) * 46); g.stroke();
    g.lineWidth = 5; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(-0.25) * 78, Math.sin(-0.25) * 78); g.stroke();
    g.restore();
  }
  { // menu card
    const [x, y, w, h] = ART_PX.menu;
    g.fillStyle = '#efe5cc'; g.fillRect(x, y, w, h);
    g.strokeStyle = '#8c6a24'; g.lineWidth = 3; g.strokeRect(x + 8, y + 8, w - 16, h - 16);
    g.fillStyle = '#4a0b10'; g.textAlign = 'center';
    g.font = 'italic bold 30px Georgia, serif'; g.fillText('Dinner', x + w / 2, y + 52);
    g.font = '13px Georgia, serif';
    ['THE DINING SALOON', '', 'Consomme Julienne', 'River Trout, Meuniere', 'Saddle of Lamb', 'New Potatoes, Peas', 'Apple Charlotte', 'Cheese and Coffee'].forEach((t, i) => g.fillText(t, x + w / 2, y + 84 + i * 21));
  }
  {
    const [x, y, w, h] = ART_PX.notice;
    g.fillStyle = '#e9dfc4'; g.fillRect(x, y, w, h);
    g.fillStyle = '#8c1410'; g.font = 'bold 30px Georgia, serif'; g.textAlign = 'center';
    g.fillText('ALARM SIGNAL', x + w / 2, y + 36);
    g.fillStyle = '#241a10'; g.font = '16px Georgia, serif';
    g.fillText('To stop the train pull down the chain', x + w / 2, y + 62);
    g.fillText('Penalty for improper use', x + w / 2, y + 84);
  }
  { // etched glass for the end doors
    const [x, y, w, h] = ART_PX.etched;
    g.fillStyle = '#5c5448'; g.fillRect(x, y, w, h);
    g.strokeStyle = '#d9d2c0'; g.lineWidth = 4;
    g.beginPath(); g.roundRect(x + 14, y + 14, w - 28, h - 28, 60); g.stroke();
    g.lineWidth = 2;
    g.beginPath(); g.roundRect(x + 26, y + 26, w - 52, h - 52, 50); g.stroke();
    const cx = x + w / 2, cy = y + h / 2;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(cx + Math.cos(a + 0.45) * 55, cy + Math.sin(a + 0.45) * 75, cx + Math.cos(a) * 82, cy + Math.sin(a) * 116);
      g.quadraticCurveTo(cx + Math.cos(a - 0.45) * 55, cy + Math.sin(a - 0.45) * 75, cx, cy); g.stroke();
    }
    g.beginPath(); g.ellipse(cx, cy, 44, 56, 0, 0, Math.PI * 2); g.fillStyle = '#5c5448'; g.fill(); g.stroke();
  }
  { // lace antimacassar: linen centre, drawn-thread border, scalloped hem
    const [x, y, w, h] = ART_PX.lace;
    g.save(); g.translate(x, y);
    g.fillStyle = '#e9e1cd';
    g.beginPath(); g.moveTo(6, 0); g.lineTo(w - 6, 0); g.lineTo(w - 6, h - 40);
    const n = 9, sw = (w - 12) / n;
    for (let i = 0; i < n; i++) {
      const px = w - 6 - i * sw;
      g.quadraticCurveTo(px - sw / 2, h - 2 + (i === 4 ? 4 : -6), px - sw, h - 40);
    }
    g.closePath(); g.fill();
    // linen weave
    for (let i = 0; i < 2200; i++) { g.globalAlpha = 0.1; g.fillStyle = rand() < 0.5 ? '#ffffff' : '#9c9078'; g.fillRect(R(6, w - 10), R(0, h - 42), R(1, 5), 1); }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < n; i++) {
      const px = 6 + sw * (i + 0.5);
      g.beginPath(); g.arc(px, h - 34, 6, 0, Math.PI * 2); g.fill();
      for (const d of [-1, 1]) { g.beginPath(); g.arc(px + d * 13, h - 44, 3.4, 0, Math.PI * 2); g.fill(); }
    }
    for (let px = 22; px < w - 20; px += 13) { g.beginPath(); g.arc(px, h - 66, 3.6, 0, Math.PI * 2); g.fill(); }
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = '#b8ab8c'; g.lineWidth = 2; g.setLineDash([5, 4]);
    g.strokeRect(20, 14, w - 40, h - 92); g.setLineDash([]);
    // embroidered wreath
    g.strokeStyle = '#9a7a34'; g.lineWidth = 2.5;
    g.beginPath(); g.ellipse(w / 2, h * 0.6, 76, 54, 0, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; leaf(g, w / 2 + Math.cos(a) * 78, h * 0.6 + Math.sin(a) * 56, a + 1.1, 18, 5, '#a98a45'); }
    g.restore();
  }
  { const [x, y, w, h] = ART_PX.white; g.fillStyle = '#ffffff'; g.fillRect(x - 10, y - 10, w + 20, h + 20); }
  const rects = rectsOf(ART, ART_PX);
  return { texture: toTexture(c), rects };
}

