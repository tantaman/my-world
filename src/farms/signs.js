// What the signs on a farm say, painted on canvases: the board by the road,
// the chalkboard at the farm stand, the banner over the way into the
// festival and the boards over its stalls.
//
// Each is a texture (sRGB), made when the farm is stood up and thrown away
// with it.
//
//   farmSign(site)               -> the board by the road
//   chalkboard(site, prices)     -> the stand's: what's picked, and what it costs
//   banner(text, { bg, ink })    -> a strip of words on a coloured ground
//   stallBoard(kind)             -> the board over a festival stall

import * as THREE from 'three';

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
  g.font = font.replace('{s}', s);
  while (s > 8 && g.measureText(text).width > w) {
    s -= 2;
    g.font = font.replace('{s}', s);
  }
  return s;
}

const SERIF = 'bold {s}px Georgia, "Times New Roman", serif';
const SANS = 'bold {s}px "Arial Narrow", Arial, sans-serif';

// What it says there's to pick, for a farm.
export function picksOf(site) {
  const out = ['APPLES'];
  if (site.crops.east === 'peach') out.push('PEACHES');
  if (site.crops.back === 'strawberry') out.push('STRAWBERRIES');
  out.push('PUMPKINS');
  return out;
}

// The board by the road: the farm's name, what you can pick, and what else.
export function farmSign(site) {
  const { c, g } = canvas(640, 300);
  g.fillStyle = '#f1ead6';
  g.fillRect(0, 0, 640, 300);
  g.strokeStyle = '#2f5a2c';
  g.lineWidth = 12;
  g.strokeRect(10, 10, 620, 280);
  g.strokeStyle = '#a8321f';
  g.lineWidth = 3;
  g.strokeRect(26, 26, 588, 248);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#a8321f';
  fit(g, site.words, 540, 104, SERIF);
  g.fillText(site.words, 320, 96);
  g.fillStyle = '#2f5a2c';
  const kind = /Orchard/.test(site.name) ? 'ORCHARD' : 'FARM';
  fit(g, kind, 300, 44, SERIF);
  g.fillText(kind, 320, 158);
  g.fillStyle = '#4a3a22';
  const picks = `PICK YOUR OWN · ${picksOf(site).join(' · ')}`;
  fit(g, picks, 560, 30, SANS);
  g.fillText(picks, 320, 206);
  const more = ['HAY RIDES', ...(site.festival ? ['FALL FESTIVAL'] : []), 'FARM STAND'].join(' · ');
  fit(g, more, 560, 30, SANS);
  g.fillStyle = '#a8321f';
  g.fillText(more, 320, 244);
  return texture(c);
}

// The stand's chalkboard: what there is to pick, and what a basket costs.
export function chalkboard(site) {
  const { c, g } = canvas(384, 512);
  g.fillStyle = '#2b3a33';
  g.fillRect(0, 0, 384, 512);
  g.strokeStyle = '#8a6a3c';
  g.lineWidth = 14;
  g.strokeRect(7, 7, 370, 498);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f4f0dc';
  fit(g, 'PICK YOUR OWN', 330, 50, 'bold {s}px "Comic Sans MS", "Chalkboard SE", cursive, sans-serif');
  g.fillText('PICK YOUR OWN', 192, 56);
  g.fillStyle = '#e9d27a';
  g.font = 'bold 26px "Comic Sans MS", "Chalkboard SE", cursive, sans-serif';
  g.fillText('fill a basket, then weigh it here', 192, 100);
  g.textAlign = 'left';
  const rows = [['apples', '$2'], ...(site.crops.east === 'peach' ? [['peaches', '$3']] : []), ...(site.crops.back === 'strawberry' ? [['strawberries', '$4']] : []), ['pumpkins', '$5 each']];
  rows.forEach(([what, price], k) => {
    const y = 160 + k * 52;
    g.fillStyle = '#f4f0dc';
    g.font = 'bold 36px "Comic Sans MS", "Chalkboard SE", cursive, sans-serif';
    g.fillText(what, 36, y);
    g.textAlign = 'right';
    g.fillStyle = '#9fd8a0';
    g.fillText(price, 350, y);
    g.textAlign = 'left';
  });
  g.textAlign = 'center';
  g.fillStyle = '#f2b36a';
  g.font = 'bold 30px "Comic Sans MS", "Chalkboard SE", cursive, sans-serif';
  g.fillText('hay rides · cider · donuts', 192, 420);
  if (site.festival) {
    g.fillStyle = '#ef8a52';
    g.fillText('FALL FESTIVAL this way →', 192, 466);
  }
  return texture(c);
}

// A strip of words on a coloured ground.
export function banner(text, { bg = '#c4501f', ink = '#fff0cf', trim = '#f2c04a', w = 768, h = 160 } = {}) {
  const { c, g } = canvas(w, h);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = trim;
  g.fillRect(0, 0, w, 10);
  g.fillRect(0, h - 10, w, 10);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = ink;
  fit(g, text, w - 80, h * 0.62, SERIF);
  g.fillText(text, w / 2, h / 2 + 2);
  return texture(c);
}

const STALLS = {
  cider: { text: 'HOT CIDER & DONUTS', bg: '#7a3a1c', ink: '#ffe9bf' },
  caramel: { text: 'CARAMEL APPLES', bg: '#b0412b', ink: '#fff2d4' },
  pies: { text: 'PIES & JAM', bg: '#2f6a43', ink: '#fff2d4' },
  crafts: { text: 'PUMPKIN PAINTING', bg: '#d9801f', ink: '#3a1d08' },
  toss: { text: 'RING TOSS', bg: '#2d5f9a', ink: '#fff6dc' },
  bob: { text: 'BOB FOR APPLES', bg: '#a02a3a', ink: '#fff6dc' },
};
export const stallName = (kind) => STALLS[kind].text;
export const stallBoard = (kind) => banner(STALLS[kind].text, { bg: STALLS[kind].bg, ink: STALLS[kind].ink, w: 512, h: 112 });
