// Sign faces: retroreflective sheeting over aluminium. By day a sign is its
// colours; at night it is what the headlights send back: the white legend
// and border far brighter than the green (or blue, or red) round them,
// because white sheeting returns ten times what coloured sheeting does. So
// a face is lit as any surface (a little, by the sky and passing lamps) and
// gives back the beam as emissive, by its pattern (car/beam.js), in
// proportion to how white each part of the face is.
//
//   signMaterial(canvasTexture)          the face
//   signs are painted on a canvas: paintSign(kind, lines) → CanvasTexture
import { MeshStandardNodeMaterial, CanvasTexture, SRGBColorSpace } from 'three/webgpu';
import { texture, uv, dot, vec3, mix, positionWorld, normalWorld, float, smoothstep } from 'three/tsl';
import { retro } from '../car/beam.js';

export const SHEETING = {
  white: 260,       // cd per lux per m^2 (high-intensity prismatic, aged)
  colour: 0.12,     // coloured sheeting, of white's
  dirt: 0.7,        // what the grime of a few winters leaves
  knee: 0.035,      // lux (as returned): where what a face sends back starts to roll off
};

export function signMaterial(map, { gain = 1 } = {}) {
  const m = new MeshStandardNodeMaterial({ roughness: 0.42, metalness: 0 });
  const c = texture(map, uv()).rgb;
  m.colorNode = c.mul(0.8);
  const y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // How white this part of the face is: legend and border, or the field.
  const whiteness = smoothstep(0.25, 0.75, y);
  const ra = mix(float(SHEETING.white * SHEETING.colour), float(SHEETING.white), whiteness).mul(SHEETING.dirt * gain);
  // (with a knee on the light it returns: a face under high beams near by
  // would be hundreds of cd/m^2, white and green alike past white on screen;
  // held under the knee, the legend stays brighter than its field, as the
  // eye sees it)
  const E = retro(positionWorld, normalWorld);
  m.emissiveNode = c.mul(ra).mul(E.div(E.div(SHEETING.knee).add(1)));
  return m;
}

const GREEN = '#0e5c36';
const BLUE = '#1f4aa0';
const INK = '#f6f6ef';
let fontReady = null;
// The type: Overpass stands in for the highway's own Clearview and Gothic.
export function signFonts() {
  if (!fontReady) {
    fontReady = Promise.race([
      Promise.all(['700 64px Overpass', '400 64px Overpass'].map((f) => document.fonts?.load(f))).catch(() => {}),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
  }
  return fontReady;
}
const FONT = (px, w = 700) => `${w} ${px}px Overpass, "Helvetica Neue", Arial, sans-serif`;

function canvasFor(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function framed(ctx, w, h, field, r = 0.06) {
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, h * r);
  ctx.fill();
  ctx.fillStyle = field;
  const b = h * 0.035;
  ctx.beginPath();
  ctx.roundRect(b, b, w - 2 * b, h - 2 * b, h * r * 0.8);
  ctx.fill();
}

function tex(canvas) {
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// A milepost: green, "MILE" over the number. ~0.3 by 0.6 m.
export function milepostTexture(n) {
  const [c, ctx] = canvasFor(96, 192);
  framed(ctx, 96, 192, GREEN, 0.05);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = FONT(26);
  ctx.fillText('MILE', 48, 44);
  const digits = String(n);
  ctx.font = FONT(digits.length > 2 ? 40 : 54);
  for (let i = 0; i < digits.length; i++) ctx.fillText(digits[i], 48, 92 + i * (digits.length > 2 ? 32 : 0) + (digits.length > 2 ? -8 : 10));
  return tex(c);
}

// Distances to the towns ahead: rows of name and miles. ~ 4.8 by 2.4 m.
export function distanceTexture(rows) {
  const W = 960;
  const H = 120 + rows.length * 120;
  const [c, ctx] = canvasFor(W, H);
  framed(ctx, W, H, GREEN, 0.04);
  ctx.fillStyle = INK;
  ctx.textBaseline = 'middle';
  ctx.font = FONT(80);
  rows.forEach(([name, miles], i) => {
    const y = 120 + i * 120;
    ctx.textAlign = 'left';
    ctx.fillText(name, 70, y);
    ctx.textAlign = 'right';
    ctx.fillText(String(miles), W - 70, y);
  });
  return { texture: tex(c), aspect: W / H };
}

// The route marker: the interstate's shield over its direction. ~1.2 by 1.6 m.
export function routeTexture(number, direction) {
  const [c, ctx] = canvasFor(240, 320);
  framed(ctx, 240, 320, GREEN, 0.05);
  // The shield.
  const sx = 40, sy = 40, sw = 160, sh = 170;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(sx, sy + 10);
  ctx.quadraticCurveTo(sx + sw / 2, sy - 10, sx + sw, sy + 10);
  ctx.lineTo(sx + sw, sy + sh * 0.5);
  ctx.quadraticCurveTo(sx + sw, sy + sh * 0.9, sx + sw / 2, sy + sh);
  ctx.quadraticCurveTo(sx, sy + sh * 0.9, sx, sy + sh * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = BLUE;
  ctx.save();
  ctx.translate(sx + sw / 2, sy + sh / 2);
  ctx.scale(0.88, 0.88);
  ctx.translate(-(sx + sw / 2), -(sy + sh / 2));
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#b8202a';
  ctx.fillRect(sx + 14, sy + 14, sw - 28, 34);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = FONT(20);
  ctx.fillText('INTERSTATE', sx + sw / 2, sy + 32);
  ctx.font = FONT(84);
  ctx.fillText(String(number), sx + sw / 2, sy + 112);
  ctx.font = FONT(46);
  ctx.fillText(direction, 120, 272);
  return tex(c);
}

// A white regulatory sign: SPEED LIMIT over the number. ~0.9 by 1.2 m.
export function speedTexture(mph) {
  const [c, ctx] = canvasFor(180, 240);
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.roundRect(0, 0, 180, 240, 14);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(6, 6, 168, 228, 10);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = FONT(34);
  ctx.fillText('SPEED', 90, 48);
  ctx.fillText('LIMIT', 90, 88);
  ctx.font = FONT(96);
  ctx.fillText(String(mph), 90, 170);
  return tex(c);
}

// A blue services sign, or a brown one: lines of text.
export function plainTexture(lines, field = BLUE, w = 640) {
  const H = 60 + lines.length * 90;
  const [c, ctx] = canvasFor(w, H);
  framed(ctx, w, H, field, 0.05);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = FONT(64);
  lines.forEach((t, i) => ctx.fillText(t, w / 2, 75 + i * 90));
  return { texture: tex(c), aspect: w / H };
}

// A yellow diamond warning sign: a curve's arrow (left or right), or a deer
// leaping. ~0.9 m a side; and its advisory speed plate.
export function warningTexture(kind) {
  const N = 256;
  const [c, ctx] = canvasFor(N, N);
  ctx.translate(N / 2, N / 2);
  ctx.rotate(Math.PI / 4);
  const a = N * 0.69;
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.roundRect(-a / 2, -a / 2, a, a, 12);
  ctx.fill();
  ctx.fillStyle = '#f2c21b';
  ctx.beginPath();
  ctx.roundRect(-a / 2 + 7, -a / 2 + 7, a - 14, a - 14, 8);
  ctx.fill();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#111';
  ctx.strokeStyle = '#111';
  if (kind === 'deer') {
    // A deer mid-leap, in a few strokes.
    ctx.translate(N / 2, N / 2 + 6);
    ctx.beginPath();
    ctx.ellipse(0, 0, 44, 17, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    for (const [x0, y0, x1, y1] of [[30, -4, 56, -42], [-34, 4, -62, 30], [-28, 8, -40, 44], [26, 6, 50, 34], [24, 6, 30, 44]]) {
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(60, -48, 12, 8, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    for (const [x0, y0, x1, y1] of [[58, -56, 50, -74], [52, -66, 42, -70], [62, -56, 66, -76]]) {
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
  } else {
    // A curve: a thick arrow bending to its side.
    const dir = kind === 'curveR' ? 1 : -1;
    ctx.translate(N / 2, N / 2);
    ctx.scale(dir, 1);
    ctx.lineWidth = 20;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(-10, 62);
    ctx.lineTo(-10, 6);
    ctx.quadraticCurveTo(-10, -30, 26, -38);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(22, -66);
    ctx.lineTo(58, -40);
    ctx.lineTo(22, -12);
    ctx.closePath();
    ctx.fill();
  }
  return tex(c);
}

export function advisoryTexture(mph) {
  const [c, ctx] = canvasFor(160, 128);
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.roundRect(0, 0, 160, 128, 10);
  ctx.fill();
  ctx.fillStyle = '#f2c21b';
  ctx.beginPath();
  ctx.roundRect(5, 5, 150, 118, 7);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = FONT(62);
  ctx.fillText(String(mph), 80, 50);
  ctx.font = FONT(30);
  ctx.fillText('MPH', 80, 100);
  return tex(c);
}
