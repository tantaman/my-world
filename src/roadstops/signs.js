// What the signs at a roadside stop say, painted on canvases: the gas
// station's price sign by the road, the motel's sign with its neon, the
// boards over the store's and the office's doors, the restroom's plate, and
// what's been written on the inside of the stall doors.
//
// Each is a texture (sRGB), made when the stop is stood up and thrown away
// with it. The look of a stop's signs (its colours) is from its name, so the
// same stop always looks the same.
//
//   brandOf(site)                    -> { band, ink, trim }: its colours, as CSS
//   priceSign(site), motelSign(site) -> a THREE.CanvasTexture
//   board(text, { bg, ink, w, h })   -> one for a board over a door
//   restroomPlate(), graffiti(seed)  -> the plate by the restroom's door, the
//                                       inside of a stall door

import * as THREE from 'three';
import { mulberry32 } from '../noise.js';

// What a stop's signs are painted in: a band of colour, its lettering, a trim.
const BRANDS = [
  { band: '#c8202a', ink: '#ffffff', trim: '#1d2d5c' },
  { band: '#1f4f9c', ink: '#ffd23a', trim: '#ffffff' },
  { band: '#1d7a3e', ink: '#ffffff', trim: '#f2c230' },
  { band: '#f08a1c', ink: '#1a2340', trim: '#ffffff' },
  { band: '#6b2b8f', ink: '#ffffff', trim: '#f5d76e' },
  { band: '#0f7f86', ink: '#fff6dc', trim: '#e2483a' },
];

function hashOf(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const brandOf = (site) => BRANDS[hashOf(site.name) % BRANDS.length];

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d') };
}
function texture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// Text as big as fits in w, at most `size` px.
function fit(g, text, w, size, font) {
  let s = size;
  g.font = `${font.replace('{s}', s)}`;
  while (s > 8 && g.measureText(text).width > w) {
    s -= 2;
    g.font = `${font.replace('{s}', s)}`;
  }
  return s;
}

// The price sign by the road: the name on a band of its colour, a gallon of
// regular, plus and diesel in white on black, each with its nine tenths, and
// what else there is.
export function priceSign(site) {
  const b = brandOf(site);
  const { c, g } = canvas(512, 560);
  g.fillStyle = '#f4f2ea';
  g.fillRect(0, 0, 512, 560);
  g.fillStyle = b.band;
  g.fillRect(12, 12, 488, 170);
  g.fillStyle = b.trim;
  g.fillRect(12, 168, 488, 14);
  g.fillStyle = b.ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fit(g, site.words, 450, 110, 'bold {s}px Impact, "Arial Black", sans-serif');
  g.fillText(site.words, 256, 92);
  const rows = [
    ['REGULAR', site.price ?? 3.49],
    ['PLUS', (site.price ?? 3.49) + 0.2],
    ['DIESEL', (site.price ?? 3.49) + 0.42],
  ];
  rows.forEach(([what, p], k) => {
    const y = 200 + k * 100;
    g.fillStyle = '#16181a';
    g.fillRect(24, y, 464, 88);
    g.fillStyle = '#e8e8e0';
    g.textAlign = 'left';
    g.font = 'bold 34px "Arial Narrow", Arial, sans-serif';
    g.fillText(what, 40, y + 46);
    g.fillStyle = k === 2 ? '#7be37a' : '#ff4a3a';
    g.textAlign = 'right';
    g.font = 'bold 66px "Courier New", monospace';
    g.fillText(p.toFixed(2), 430, y + 48);
    g.font = 'bold 30px "Courier New", monospace';
    g.fillText('9', 466, y + 30);
    g.fillRect(442, y + 52, 26, 3);
    g.fillText('10', 474, y + 70);
  });
  g.fillStyle = b.band;
  g.fillRect(12, 500, 488, 48);
  g.fillStyle = b.ink;
  g.textAlign = 'center';
  g.font = 'bold 30px Arial, sans-serif';
  g.fillText('FOOD · ICE · RESTROOMS', 256, 525);
  return texture(c);
}

// The motel's sign: its name big on a band, MOTEL under it in red neon
// tubes, VACANCY in green, and what the rooms have.
export function motelSign(site) {
  const b = brandOf(site);
  const { c, g } = canvas(640, 400);
  g.fillStyle = '#152238';
  g.fillRect(0, 0, 640, 400);
  g.fillStyle = b.band;
  g.fillRect(14, 14, 612, 150);
  g.strokeStyle = b.trim;
  g.lineWidth = 8;
  g.strokeRect(14, 14, 612, 150);
  g.fillStyle = b.ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fit(g, site.words, 560, 100, 'italic bold {s}px Georgia, "Times New Roman", serif');
  g.fillText(site.words, 320, 92);
  // the neon: a glow under the letters, then the tube
  const neon = (text, x, y, size, color) => {
    g.font = `bold ${size}px "Arial Black", Impact, sans-serif`;
    g.shadowColor = color;
    g.shadowBlur = 24;
    g.fillStyle = color;
    g.fillText(text, x, y);
    g.shadowBlur = 0;
    g.fillStyle = '#ffffff';
    g.globalAlpha = 0.55;
    g.fillText(text, x, y);
    g.globalAlpha = 1;
  };
  neon('MOTEL', 320, 232, 96, '#ff3b3b');
  neon('VACANCY', 320, 318, 54, '#4dff7a');
  g.fillStyle = '#d8d4c4';
  g.font = 'bold 22px Arial, sans-serif';
  g.fillText('COLOR TV · AIR COND. · WEEKLY RATES', 320, 376);
  return texture(c);
}

// A board over a door: its words, as big as they'll go.
export function board(text, { bg = '#1d2d5c', ink = '#ffffff', w = 512, h = 96 } = {}) {
  const { c, g } = canvas(w, h);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fit(g, text, w - 24, h * 0.72, 'bold {s}px "Arial Black", Arial, sans-serif');
  g.fillText(text, w / 2, h / 2 + 2);
  return texture(c);
}

// The plate by the restroom's door: the little man, and RESTROOM under him.
export function restroomPlate() {
  const { c, g } = canvas(128, 192);
  g.fillStyle = '#1b5fa8';
  g.fillRect(0, 0, 128, 192);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(64, 34, 16, 0, Math.PI * 2);
  g.fill();
  g.fillRect(44, 54, 40, 54);
  g.fillRect(32, 56, 12, 44);
  g.fillRect(84, 56, 12, 44);
  g.fillRect(46, 108, 15, 46);
  g.fillRect(67, 108, 15, 46);
  g.font = 'bold 20px Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('RESTROOM', 64, 176);
  return texture(c);
}

// The inside of a stall door, where people have written what people write:
// a phone number, someone's name, a joke, a crude little drawing of nothing
// in particular, scratched and markered over the paint.
const SCRAWLS = [
  'DALE WAS HERE ’97',
  'why are you reading this',
  'for a good time call 555-0142',
  'LOOK LEFT →',
  '← LOOK RIGHT',
  'no wifi. talk to each other',
  'the chili is a trap',
  'I ♥ trucks',
  'here I sit, broken hearted',
  'KEEP ON TRUCKIN',
  'RUSTY + DEB',
  'don’t talk to the guy next door',
  'flush twice. it’s a long way to the next stop',
  'THIS STALL IS HAUNTED',
  'what are you looking at',
  'ask for Brenda',
  'go Cougars',
  'Ricky owes me $20',
  'the end is near (the exit)',
  'smile :)',
];
const INKS = ['#1a1a1a', '#1b3d9a', '#a3161a', '#2a6a2a', '#5a2a7a'];
export function graffiti(seed, paint = '#9db7b0') {
  const rng = mulberry32(seed >>> 0);
  const { c, g } = canvas(256, 512);
  g.fillStyle = paint;
  g.fillRect(0, 0, 256, 512);
  // scratches in the paint
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 1;
  for (let i = 0; i < 40; i++) {
    const x = rng() * 256;
    const y = rng() * 512;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rng() - 0.5) * 40, y + (rng() - 0.5) * 18);
    g.stroke();
  }
  const used = new Set();
  const n = 5 + Math.floor(rng() * 4);
  for (let i = 0; i < n; i++) {
    let k = Math.floor(rng() * SCRAWLS.length);
    while (used.has(k)) k = (k + 1) % SCRAWLS.length;
    used.add(k);
    const text = SCRAWLS[k];
    g.save();
    g.translate(18 + rng() * 40, 40 + (i / n) * 440 + rng() * 20);
    g.rotate((rng() - 0.5) * 0.35);
    g.fillStyle = INKS[Math.floor(rng() * INKS.length)];
    const size = 14 + Math.floor(rng() * 12);
    g.font = `${rng() < 0.4 ? 'bold ' : ''}${size}px "Comic Sans MS", "Marker Felt", "Segoe Print", cursive`;
    // long ones wrap
    const words = text.split(' ');
    let line = '';
    let y = 0;
    for (const w of words) {
      if (g.measureText(`${line} ${w}`).width > 200 && line) {
        g.fillText(line, 0, y);
        line = w;
        y += size + 2;
      } else line = line ? `${line} ${w}` : w;
    }
    g.fillText(line, 0, y);
    g.restore();
  }
  // a little drawing: a smiley, or a tic-tac-toe left unfinished
  g.strokeStyle = INKS[Math.floor(rng() * INKS.length)];
  g.lineWidth = 2;
  const x = 150 + rng() * 60;
  const y = 380 + rng() * 80;
  if (rng() < 0.5) {
    g.beginPath();
    g.arc(x, y, 18, 0, Math.PI * 2);
    g.moveTo(x + 10, y + 4);
    g.arc(x, y + 4, 10, 0, Math.PI);
    g.stroke();
    g.fillStyle = g.strokeStyle;
    g.fillRect(x - 7, y - 7, 3, 4);
    g.fillRect(x + 4, y - 7, 3, 4);
  } else {
    for (let k = 1; k < 3; k++) {
      g.beginPath();
      g.moveTo(x - 24 + k * 16, y - 24);
      g.lineTo(x - 24 + k * 16, y + 24);
      g.moveTo(x - 24, y - 24 + k * 16);
      g.lineTo(x + 24, y - 24 + k * 16);
      g.stroke();
    }
    g.font = 'bold 14px sans-serif';
    g.fillText('X', x - 20, y - 12);
    g.fillText('O', x - 4, y + 4);
    g.fillText('X', x + 12, y - 12);
  }
  return texture(c);
}
