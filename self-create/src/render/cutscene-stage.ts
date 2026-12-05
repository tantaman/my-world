import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  ConeGeometry,
  Curve,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three/webgpu';
import {
  clamp,
  dot,
  float,
  mix,
  normalize,
  positionLocal,
  pow,
  smoothstep,
  uniform,
} from 'three/tsl';
import type { CompiledBeing, CompiledPropDef, CompiledRigPart, CompiledScene, Vec3Tuple } from '../ir/index.ts';
import { deriveInkColor, deriveShadeColor } from '../ir/index.ts';
import { meshSdfParts } from '../sim/index.ts';
import type { EvaluatedActor, EvaluatedAtmosphere, EvaluatedParam, EvaluatedProp, EvaluatedSceneFrame } from '../sim/index.ts';
import { buildMeshedGeometry, srgbToLinear } from './cel-material.ts';
import type { CelMaterialRig } from './cel-material.ts';
import { computeMiterDirs } from './world-builder.ts';

export interface BeingCacheLike {
  readonly blueprint: CompiledBeing;
  readonly parts: Map<string, { readonly geometries: readonly BufferGeometry[]; readonly boundsMinY: number }>;
  readonly groundOffsetY: number;
  readonly bounds: readonly [number, number, number, number, number, number];
}

// ── Small Parameter Extraction Helpers ──────────────────────────────────

function pNum(params: Record<string, EvaluatedParam>, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function pStr(params: Record<string, EvaluatedParam>, key: string, fallback: string): string {
  const v = params[key];
  return typeof v === 'string' ? v : fallback;
}

function pBool(params: Record<string, EvaluatedParam>, key: string, fallback: boolean): boolean {
  const v = params[key];
  return typeof v === 'boolean' ? v : fallback;
}

function pVec3(params: Record<string, EvaluatedParam>, key: string, fallback: Vec3Tuple): Vec3Tuple {
  const v = params[key];
  if (Array.isArray(v) && v.length === 3) return v as Vec3Tuple;
  return fallback;
}

function hexRgb(hex: string): Vec3Tuple {
  const h = hex.replace('#', '');
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgbCss(c: Vec3Tuple, a = 1): string {
  const r = Math.max(0, Math.min(255, Math.round(c[0] * 255)));
  const g = Math.max(0, Math.min(255, Math.round(c[1] * 255)));
  const b = Math.max(0, Math.min(255, Math.round(c[2] * 255)));
  return a >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Colors a BufferGeometry with linear cel vertex attributes + mitered outline directions. */
function makeCelGeo(
  src: BufferGeometry,
  color: Vec3Tuple,
  opts: {
    shade?: Vec3Tuple;
    ink?: Vec3Tuple;
    emissive?: Vec3Tuple;
    rim?: number;
    metallic?: number;
    outlineScale?: number;
    isBox?: boolean;
  } = {},
): BufferGeometry {
  const geo = src.clone();
  const count = geo.getAttribute('position').count;
  const shade = opts.shade ?? deriveShadeColor(color);
  const ink = opts.ink ?? deriveInkColor(color);
  const em = opts.emissive ?? [0, 0, 0];
  const rim = opts.rim ?? 0.18;
  const met = opts.metallic ?? 0.0;

  const cols = new Float32Array(count * 3);
  const shds = new Float32Array(count * 3);
  const inks = new Float32Array(count * 3);
  const ems = new Float32Array(count * 3);
  const props = new Float32Array(count * 2);

  const cr = srgbToLinear(color[0]), cg = srgbToLinear(color[1]), cb = srgbToLinear(color[2]);
  const sr = srgbToLinear(shade[0]), sg = srgbToLinear(shade[1]), sb = srgbToLinear(shade[2]);
  const ir = srgbToLinear(ink[0]), ig = srgbToLinear(ink[1]), ib = srgbToLinear(ink[2]);
  const er = em[0] > 0 ? Math.pow(em[0], 2.2) : 0;
  const eg = em[1] > 0 ? Math.pow(em[1], 2.2) : 0;
  const eb = em[2] > 0 ? Math.pow(em[2], 2.2) : 0;

  for (let i = 0; i < count; i++) {
    const o = i * 3;
    cols[o] = cr; cols[o + 1] = cg; cols[o + 2] = cb;
    shds[o] = sr; shds[o + 1] = sg; shds[o + 2] = sb;
    inks[o] = ir; inks[o + 1] = ig; inks[o + 2] = ib;
    ems[o] = er; ems[o + 1] = eg; ems[o + 2] = eb;
    props[i * 2] = rim;
    props[i * 2 + 1] = met;
  }
  geo.setAttribute('color', new BufferAttribute(cols, 3));
  geo.setAttribute('aShade', new BufferAttribute(shds, 3));
  geo.setAttribute('aInk', new BufferAttribute(inks, 3));
  geo.setAttribute('aEmissive', new BufferAttribute(ems, 3));
  geo.setAttribute('aMatProps', new BufferAttribute(props, 2));

  const dirs = computeMiterDirs(geo, opts.isBox ?? false);
  const os = opts.outlineScale ?? 1.0;
  if (os !== 1.0) {
    for (let i = 0; i < dirs.length; i++) dirs[i] *= os;
  }
  geo.setAttribute('aOutlineDir', new BufferAttribute(dirs, 3));
  return geo;
}

class HelixCurve extends Curve<Vector3> {
  private readonly radius: number;
  private readonly height: number;
  private readonly turns: number;
  constructor(radius: number, height: number, turns: number) {
    super();
    this.radius = radius;
    this.height = height;
    this.turns = turns;
  }
  override getPoint(t: number, target = new Vector3()): Vector3 {
    const a = t * this.turns * Math.PI * 2;
    return target.set(Math.cos(a) * this.radius, t * this.height, Math.sin(a) * this.radius);
  }
}

// ── High-Resolution Cartoon Expression Face Painter ─────────────────────

function drawStar4(ctx: CanvasRenderingContext2D, cx: number, cy: number, rOuter: number, rInner: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? rOuter : rInner;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function paintActorFace(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  expression: string,
  lookX: number,
  lookY: number,
  blink: number,
  time: number,
): void {
  ctx.clearRect(0, 0, w, h);

  const isTeal = expression.startsWith('teal');
  const isZen = expression === 'zen';

  // Rounded dark recessed screen bezel (unless zen mode where shell is serene periwinkle!)
  if (!isZen) {
    roundedRectPath(ctx, 26, 22, w - 52, h - 110, 48);
    ctx.fillStyle = isTeal ? '#23383b' : '#2d3345';
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = isTeal ? '#102023' : '#161a26';
    ctx.stroke();

    // Subtle inner top screen shadow
    ctx.save();
    roundedRectPath(ctx, 33, 29, w - 66, h - 124, 42);
    ctx.clip();
    ctx.fillStyle = 'rgba(10, 12, 20, 0.28)';
    ctx.fillRect(26, 22, w - 52, 34);
    ctx.restore();
  }

  const eyeY = isZen ? h * 0.39 : h * 0.36;
  const eyeSep = isTeal ? 76 : 92;
  const exL = w * 0.5 - eyeSep;
  const exR = w * 0.5 + eyeSep;
  const eyeRx = isTeal ? 52 : expression === 'panic' || expression === 'conflict' || expression === 'frenzy' || expression === 'awe' ? 68 : 62;
  const eyeRy = isTeal ? 56 : expression === 'panic' || expression === 'conflict' || expression === 'frenzy' || expression === 'awe' ? 76 : 68;

  const lidFill = isTeal ? '#649ba1' : '#7b8bb5';
  const lidShade = isTeal ? '#457378' : '#586790';
  const ink = isTeal ? '#122226' : '#161a26';

  const drawWhiteEye = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    pxOff: number,
    pyOff: number,
    pupilR: number,
    lidFrac: number,
    lidTiltRad: number,
    underBag = false,
  ) => {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fbfbfd';
    ctx.fill();
    ctx.save();
    ctx.clip();

    // Soft cool sclera bottom cel shadow
    ctx.fillStyle = '#d7deed';
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.22, rx * 1.15, ry * 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbfbfd';
    ctx.beginPath();
    ctx.ellipse(cx - 4, cy - 10, rx * 0.96, ry * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pupil + crisp glossy highlight dot
    const px = cx + pxOff;
    const py = cy + pyOff;
    ctx.fillStyle = '#151822';
    ctx.beginPath();
    ctx.ellipse(px, py, pupilR, pupilR * 1.08, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px - pupilR * 0.32, py - pupilR * 0.34, Math.max(4, pupilR * 0.32), 0, Math.PI * 2);
    ctx.fill();

    // Upper eyelid
    const effLid = Math.min(1.05, Math.max(lidFrac, blink * 1.05));
    if (effLid > 0.01) {
      ctx.save();
      ctx.translate(cx, cy - ry + effLid * ry * 2.0);
      ctx.rotate(lidTiltRad);
      ctx.fillStyle = lidFill;
      ctx.fillRect(-rx * 1.8, -ry * 2.6, rx * 3.6, ry * 2.6);
      // Cel band right above lid crease
      ctx.fillStyle = lidShade;
      ctx.fillRect(-rx * 1.8, -22, rx * 3.6, 22);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(-rx * 1.8, 0);
      ctx.lineTo(rx * 1.8, 0);
      ctx.stroke();
      ctx.restore();
    }

    if (underBag) {
      ctx.fillStyle = lidShade;
      ctx.beginPath();
      ctx.ellipse(cx, cy + ry * 0.92, rx * 1.1, ry * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(cx, cy + ry * 0.25, rx * 0.92, 0.32, Math.PI - 0.32);
      ctx.stroke();
    }

    ctx.restore();
    // Outer eye ink rim
    ctx.lineWidth = 11;
    ctx.strokeStyle = ink;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  if (expression === 'burnt-out') {
    const px = lookX * 26;
    const py = -lookY * 22 + 10;
    drawWhiteEye(exL, eyeY, eyeRx, eyeRy, px, py, 22, 0.46, -0.22, true);
    drawWhiteEye(exR, eyeY, eyeRx, eyeRy, px, py, 22, 0.46, 0.22, true);
    // Sad downturned frown below bezel
    ctx.strokeStyle = ink;
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.88, 42, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
  } else if (expression === 'panic' || expression === 'teal-panic') {
    const jx = Math.sin(time * 48) * 4;
    const jy = Math.cos(time * 57) * 3;
    const pr = isTeal ? 13 : 14;
    drawWhiteEye(exL, eyeY, eyeRx, eyeRy, lookX * 28 + jx, -lookY * 22 + jy, pr, 0, 0);
    drawWhiteEye(exR, eyeY, eyeRx, eyeRy, lookX * 28 - jx * 0.6, -lookY * 22 + jy, pr, 0, 0);
    // Worried raised brows
    ctx.strokeStyle = ink;
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(exL - 44, eyeY - eyeRy + 12);
    ctx.quadraticCurveTo(exL, eyeY - eyeRy - 18, exL + 34, eyeY - eyeRy - 14);
    ctx.moveTo(exR + 44, eyeY - eyeRy + 12);
    ctx.quadraticCurveTo(exR, eyeY - eyeRy - 18, exR - 34, eyeY - eyeRy - 14);
    ctx.stroke();
    // Trembling startled open mouth
    const mw = isTeal ? 40 : 54 + Math.sin(time * 40) * 4;
    const mh = isTeal ? 18 : 30 + Math.cos(time * 36) * 3;
    const my = h * 0.81;
    ctx.fillStyle = '#241c24';
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - mw, my + 8);
    ctx.quadraticCurveTo(w * 0.5, my - mh * 1.35, w * 0.5 + mw, my + 8);
    ctx.quadraticCurveTo(w * 0.5, my + mh * 0.55, w * 0.5 - mw, my + 8);
    ctx.closePath();
    ctx.fill();
    if (!isTeal) {
      ctx.fillStyle = '#e06c7a';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, my + 6, mw * 0.45, mh * 0.34, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineWidth = 9;
    ctx.strokeStyle = ink;
    ctx.stroke();
  } else if (expression === 'stress') {
    const px = lookX * 30;
    const py = -lookY * 24;
    drawWhiteEye(exL, eyeY, eyeRx, eyeRy, px, py, 16, 0.04, -0.18);
    drawWhiteEye(exR, eyeY, eyeRx, eyeRy, px, py, 16, 0.04, 0.18);
    // Worried eyebrows
    ctx.strokeStyle = ink;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(exL - 42, eyeY - eyeRy - 2);
    ctx.lineTo(exL + 28, eyeY - eyeRy - 18);
    ctx.moveTo(exR + 42, eyeY - eyeRy - 2);
    ctx.lineTo(exR - 28, eyeY - eyeRy - 18);
    ctx.stroke();
    // Stressed open grimace mouth
    ctx.fillStyle = '#241c24';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.86, 44, Math.PI * 1.08, Math.PI * 1.92);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = ink;
    ctx.stroke();
  } else if (expression === 'frenzy') {
    const jx = Math.sin(time * 52) * 3;
    drawWhiteEye(exL, eyeY + 4, eyeRx, eyeRy * 0.96, lookX * 18 + 10 + jx, -lookY * 14 + 14, 15, 0.18, 0.34);
    drawWhiteEye(exR, eyeY + 4, eyeRx, eyeRy * 0.96, lookX * 18 - 10 - jx, -lookY * 14 + 14, 15, 0.18, -0.34);
    // Fierce thick angry V brows
    ctx.strokeStyle = ink;
    ctx.lineWidth = 16;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(exL - 52, eyeY - 68);
    ctx.lineTo(exL + 56, eyeY - 26);
    ctx.moveTo(exR + 52, eyeY - 68);
    ctx.lineTo(exR - 56, eyeY - 26);
    ctx.stroke();
    // Gritted clenched white teeth!
    const gw = 128;
    const gh = 56;
    const gx = w * 0.5 - gw * 0.5;
    const gy = h * 0.71;
    roundedRectPath(ctx, gx, gy, gw, gh, 22);
    ctx.fillStyle = '#fffdf7';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(gx, gy + gh * 0.52);
    ctx.lineTo(gx + gw, gy + gh * 0.52);
    for (let i = 1; i <= 4; i++) {
      const tx = gx + (gw * i) / 5;
      ctx.moveTo(tx, gy);
      ctx.lineTo(tx, gy + gh);
    }
    ctx.stroke();
    ctx.restore();
    ctx.lineWidth = 10;
    ctx.strokeStyle = ink;
    roundedRectPath(ctx, gx, gy, gw, gh, 22);
    ctx.stroke();
  } else if (expression === 'eager') {
    // The start of the day: wide bright eyes, lifted brows, a hopeful grin.
    drawWhiteEye(exL, eyeY, eyeRx, eyeRy, lookX * 26, -lookY * 20, 30, 0, 0);
    drawWhiteEye(exR, eyeY, eyeRx, eyeRy, lookX * 26, -lookY * 20, 30, 0, 0);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(exL, eyeY - eyeRy + 14, 40, Math.PI * 1.25, Math.PI * 1.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(exR, eyeY - eyeRy + 14, 40, Math.PI * 1.25, Math.PI * 1.75);
    ctx.stroke();
    ctx.fillStyle = '#241c24';
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 52, h * 0.75);
    ctx.quadraticCurveTo(w * 0.5, h * 0.77, w * 0.5 + 52, h * 0.75);
    ctx.quadraticCurveTo(w * 0.5, h * 0.94, w * 0.5 - 52, h * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.stroke();
  } else if (expression === 'dizzy') {
    // Overwhelmed: spirals for eyes, turning opposite ways, and a wobbling mouth.
    for (const [i, cx] of [exL, exR].entries()) {
      ctx.beginPath();
      ctx.ellipse(cx, eyeY, 66, 72, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fbfbfd';
      ctx.fill();
      ctx.lineWidth = 11;
      ctx.strokeStyle = ink;
      ctx.stroke();
      const turn = time * (i === 0 ? 11 : -13);
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let k = 0; k <= 70; k++) {
        const a = turn + k * 0.27;
        const r = 3 + k * 0.72;
        const x = cx + Math.cos(a) * r;
        const y = eyeY + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = 12;
    ctx.beginPath();
    for (let k = 0; k <= 32; k++) {
      const x = w * 0.5 - 70 + k * (140 / 32);
      const y = h * 0.84 + Math.sin(k * 0.82 + time * 17) * 12;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (expression === 'conflict') {
    const cross = Math.abs(lookX) < 0.08 ? 16 : 0;
    drawWhiteEye(exL, eyeY, eyeRx * 1.02, eyeRy * 1.05, lookX * 34 + cross, -lookY * 22, 16, 0.06, -0.2);
    drawWhiteEye(exR, eyeY, eyeRx * 1.02, eyeRy * 1.05, lookX * 34 - cross, -lookY * 22, 16, 0.06, 0.2);
    // Tiny stunned worried brows
    ctx.strokeStyle = ink;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(exL - 40, eyeY - eyeRy + 4);
    ctx.lineTo(exL + 30, eyeY - eyeRy - 14);
    ctx.moveTo(exR + 40, eyeY - eyeRy + 4);
    ctx.lineTo(exR - 30, eyeY - eyeRy - 14);
    ctx.stroke();
    // Stunned tiny gasp arc
    ctx.fillStyle = '#241c24';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.80, 24, 15, 0, Math.PI, Math.PI * 2);
    ctx.quadraticCurveTo(w * 0.5, h * 0.77, w * 0.5 - 24, h * 0.80);
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = ink;
    ctx.stroke();
  } else if (expression === 'awe') {
    // Huge wide eyes with glowing tangerine-orange discs & twinkling 4-point star highlights!
    const twinkle = 1 + Math.sin(time * 9.5) * 0.12;
    for (const cx of [exL, exR]) {
      ctx.beginPath();
      ctx.ellipse(cx, eyeY, eyeRx * 1.02, eyeRy * 1.04, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fffdf8';
      ctx.fill();
      ctx.lineWidth = 11;
      ctx.strokeStyle = ink;
      ctx.stroke();

      // Glowing orange iris looking up!
      const ix = cx + lookX * 14;
      const iy = eyeY - 12 - lookY * 14;
      ctx.fillStyle = '#ff5e00';
      ctx.beginPath();
      ctx.arc(ix, iy, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff8c24';
      ctx.beginPath();
      ctx.arc(ix - 5, iy - 6, 30, 0, Math.PI * 2);
      ctx.fill();

      // Big white 4-point star sparkle + mini twin sparkle
      ctx.fillStyle = '#fffef2';
      drawStar4(ctx, ix - 4, iy - 4, 24 * twinkle, 9 * twinkle);
      ctx.fill();
      drawStar4(ctx, ix + 18, iy + 14, 10 / twinkle, 4);
      ctx.fill();
    }
    // Small breathless 'o' mouth
    ctx.fillStyle = '#2b1e24';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.80, 20, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e06c7a';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.82, 12, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = ink;
    ctx.stroke();
  } else if (expression === 'joy') {
    // Happy curved crescent laughing eyes + sparkling cyan tears of joy!
    for (const [idx, cx] of [exL, exR].entries()) {
      ctx.beginPath();
      ctx.ellipse(cx, eyeY + 2, eyeRx * 0.96, eyeRy * 0.92, 0, 0, Math.PI * 2);
      ctx.fillStyle = lidFill;
      ctx.fill();
      // Subtle glossy top crescent sheen
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.beginPath();
      ctx.ellipse(cx - 10, eyeY - 26, 26, 12, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = ink;
      ctx.stroke();

      // Bold happy upturned arc ^_^
      ctx.strokeStyle = ink;
      ctx.lineWidth = 15;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, eyeY + 22, 38, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();

      // Sparkling cyan teardrop at outer corner!
      const side = idx === 0 ? -1 : 1;
      const bounce = Math.sin(time * 8 + idx) * 4;
      ctx.save();
      ctx.translate(cx + side * 56, eyeY + 28 + bounce);
      ctx.rotate(side * -0.58);
      ctx.fillStyle = '#6fe7ff';
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.quadraticCurveTo(22, 6, 0, 28);
      ctx.quadraticCurveTo(-22, 6, 0, -18);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#114d63';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-4, 6, 4, 8, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Big joyful open laugh mouth with pink tongue!
    const my = h * 0.72;
    ctx.fillStyle = '#241c24';
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - 64, my);
    ctx.quadraticCurveTo(w * 0.5, my + 12, w * 0.5 + 64, my);
    ctx.quadraticCurveTo(w * 0.5 + 48, my + 74, w * 0.5, my + 74);
    ctx.quadraticCurveTo(w * 0.5 - 48, my + 74, w * 0.5 - 64, my);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f2848c';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, my + 56, 36, 17, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = ink;
    ctx.stroke();
  } else if (expression === 'zen') {
    // Serene rounded periwinkle domes + peaceful closed curved eyelids + calm smile
    for (const cx of [exL, exR]) {
      ctx.beginPath();
      ctx.ellipse(cx, eyeY, eyeRx * 0.90, eyeRy * 0.88, 0, 0, Math.PI * 2);
      ctx.fillStyle = lidFill;
      ctx.fill();
      ctx.fillStyle = lidShade;
      ctx.beginPath();
      ctx.ellipse(cx, eyeY + 14, eyeRx * 0.82, eyeRy * 0.62, 0, 0, Math.PI);
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.ellipse(cx, eyeY, eyeRx * 0.90, eyeRy * 0.88, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Closed zen curve (u)
      ctx.lineWidth = 11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, eyeY - 12, 38, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();
    }
    // Gentle serene smile
    ctx.strokeStyle = ink;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.72, 34, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
  }
}

// ── Reusable Supersampled Canvas Textures ───────────────────────────────

function makeReceiptStripTexture(errLabel = false): CanvasTexture {
  const w = 128;
  const h = errLabel ? 256 : 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f6ecd6';
  ctx.fillRect(0, 0, w, h);

  // Subtle side paper shading
  ctx.fillStyle = 'rgba(180, 155, 115, 0.16)';
  ctx.fillRect(0, 0, 12, h);
  ctx.fillRect(w - 12, 0, 12, h);

  // Crisp dark sepia ink edges
  ctx.fillStyle = '#2d2318';
  ctx.fillRect(0, 0, 7, h);
  ctx.fillRect(w - 7, 0, 7, h);

  if (errLabel) {
    ctx.fillRect(0, h - 7, w, 7);
    ctx.fillStyle = '#241a12';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 44px "Menlo", ui-monospace, monospace';
    ctx.fillText('ERR', w * 0.5, h * 0.48);
    ctx.fillStyle = '#5c4b37';
    ctx.fillRect(22, h * 0.68, w - 44, 6);
    ctx.fillRect(30, h * 0.78, w - 60, 5);
  } else {
    // Printed receipt line bars
    ctx.fillStyle = '#524331';
    for (let y = 18; y < h - 14; y += 22) {
      const seed = (y * 37) % 100;
      if (seed < 14) {
        ctx.fillRect(18, y, w - 36, 3);
      } else {
        const lw = 30 + (seed % 46);
        ctx.fillRect(18, y, lw, 5);
        ctx.fillRect(w - 28, y, 12, 5);
      }
    }
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeTimerDialCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: CanvasTexture } {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return { canvas, ctx, tex };
}

function paintTimerDial(ctx: CanvasRenderingContext2D, s: number, angleDeg: number): void {
  const cx = s * 0.5;
  const cy = s * 0.5;
  const r = s * 0.46;
  ctx.clearRect(0, 0, s, s);
  ctx.fillStyle = '#fff5dc';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  // Inner warm rim shadow
  ctx.strokeStyle = '#e5cfa0';
  ctx.lineWidth = 10;
  ctx.stroke();
  // Dark ink border
  ctx.strokeStyle = '#33220a';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
  ctx.stroke();
  // 12 crisp clock ticks
  ctx.strokeStyle = '#2d1e0a';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const major = i % 3 === 0;
    ctx.lineWidth = major ? 8 : 5;
    const r0 = r * (major ? 0.68 : 0.77);
    const r1 = r * 0.90;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }
  // Rotating chunky brass pointer needle
  const ar = (angleDeg - 90) * (Math.PI / 180);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ar);
  ctx.fillStyle = '#2d1e0a';
  ctx.beginPath();
  ctx.moveTo(-10, -7);
  ctx.lineTo(r * 0.62, -2);
  ctx.lineTo(r * 0.62, 2);
  ctx.lineTo(-10, 7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d4a84b';
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#2d1e0a';
  ctx.stroke();
  ctx.restore();
}

function makeSoftHaloTexture(): CanvasTexture {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(w * 0.5, h * 0.14, 6, w * 0.5, h * 0.36, w * 0.52);
  g.addColorStop(0, 'rgba(255, 244, 184, 0.72)');
  g.addColorStop(0.35, 'rgba(255, 232, 148, 0.28)');
  g.addColorStop(0.75, 'rgba(255, 222, 130, 0.06)');
  g.addColorStop(1, 'rgba(255, 220, 120, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeSplitFlapCanvas(header: string): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: CanvasTexture;
  draw: (row1: string, row2A: string, row2B: string, flip: number, sticker: number) => void;
} {
  const w = 512;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;

  const draw = (row1: string, row2A: string, row2B: string, flip: number, sticker: number) => {
    ctx.fillStyle = '#f6efe2';
    ctx.fillRect(0, 0, w, h);

    // Outer dark ink frame
    ctx.strokeStyle = '#231e19';
    ctx.lineWidth = 18;
    roundedRectPath(ctx, 12, 12, w - 24, h - 24, 30);
    ctx.stroke();

    // Bold header
    ctx.fillStyle = '#222630';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 84px "Avenir Next", ui-rounded, system-ui, sans-serif';
    ctx.fillText(header, w * 0.5, 98);

    // Recessed dark mechanical split-flap bay
    roundedRectPath(ctx, 36, 166, w - 72, 420, 26);
    ctx.fillStyle = '#252932';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#12151c';
    ctx.stroke();

    const drawTileRow = (text: string, ry: number, tileH: number, maxCols = 9, squashY = 1) => {
      const chars = text.padEnd(maxCols, ' ').slice(0, maxCols).split('');
      const padX = 56;
      const gap = 6;
      const tw = (w - padX * 2 - gap * (maxCols - 1)) / maxCols;
      for (let i = 0; i < chars.length; i++) {
        const tx = padX + i * (tw + gap);
        ctx.save();
        ctx.translate(tx + tw * 0.5, ry + tileH * 0.5);
        ctx.scale(1, Math.max(0.08, Math.abs(squashY)));
        roundedRectPath(ctx, -tw * 0.5, -tileH * 0.5, tw, tileH, 6);
        ctx.fillStyle = squashY < 0.7 ? '#191d24' : '#313744';
        ctx.fill();
        ctx.strokeStyle = '#14171e';
        ctx.lineWidth = 3;
        ctx.stroke();
        // Letter
        ctx.fillStyle = '#fff9ee';
        ctx.font = '800 44px "Menlo", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(chars[i], 0, 2);
        // Split-flap horizontal hinge bar
        ctx.fillStyle = 'rgba(10,12,16,0.42)';
        ctx.fillRect(-tw * 0.5, -1.5, tw, 3);
        ctx.restore();
      }
    };

    drawTileRow(row1, 214, 134, Math.max(row1.length, 9), 1);

    // Animated bottom row mechanical flap!
    const f = Math.max(0, Math.min(1, flip));
    if (f <= 0.001) {
      drawTileRow(row2A, 398, 134, Math.max(row2A.length, row2B.length, 9), 1);
    } else if (f >= 0.999) {
      drawTileRow(row2B, 398, 134, Math.max(row2A.length, row2B.length, 9), 1);
    } else {
      const showB = f >= 0.5;
      const cosF = Math.cos(f * Math.PI);
      drawTileRow(showB ? row2B : row2A, 398, 134, Math.max(row2A.length, row2B.length, 9), Math.max(0.12, Math.abs(cosF)));
    }

    // Slap-on bright yellow/red SOLD OUT sticker!
    if (sticker > 0.01) {
      ctx.save();
      ctx.translate(w * 0.5, 456);
      ctx.rotate(-0.11);
      const sc = 0.72 + Math.min(1, sticker) * 0.28;
      ctx.scale(sc, sc);
      ctx.globalAlpha = Math.min(1, sticker * 2);
      roundedRectPath(ctx, -206, -68, 412, 136, 18);
      ctx.fillStyle = '#ffe033';
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#4a1b0a';
      ctx.stroke();
      ctx.fillStyle = '#d92626';
      ctx.font = '900 72px "Avenir Next", ui-rounded, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SOLD OUT', 0, 4);
      ctx.restore();
    }

    tex.needsUpdate = true;
  };

  return { canvas, ctx, tex, draw };
}

function makeStickerTexture(text: string): CanvasTexture {
  const w = 512;
  const h = 180;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  roundedRectPath(ctx, 14, 14, w - 28, h - 28, 22);
  ctx.fillStyle = '#ffe033';
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#4d1a08';
  ctx.stroke();
  ctx.fillStyle = '#db2525';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 84px "Avenir Next", ui-rounded, system-ui, sans-serif';
  const room = w - 76; // longer words are squeezed to sit inside the border
  ctx.fillText(text, w * 0.5, h * 0.53, room);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeReceiptCardTexture(
  title: string,
  line1: string,
  line2: string,
  foldedCorner = false,
): CanvasTexture {
  const w = 512;
  const h = 680;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8eed9';
  ctx.fillRect(0, 0, w, h);

  // Subtle warm bottom paper vignette
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,253,245,0.45)');
  g.addColorStop(1, 'rgba(210,185,142,0.28)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#3d2f1e';
  ctx.lineWidth = 16;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  if (foldedCorner) {
    ctx.fillStyle = '#e3d0ac';
    ctx.beginPath();
    ctx.moveTo(w - 92, 8);
    ctx.lineTo(w - 8, 92);
    ctx.lineTo(w - 92, 92);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3d2f1e';
    ctx.lineWidth = 8;
    ctx.stroke();
  }

  ctx.fillStyle = '#362718';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 72px "Avenir Next", ui-rounded, system-ui, sans-serif';
  ctx.fillText(title, w * 0.5, 96);

  // Divider line
  ctx.fillStyle = '#6e583f';
  ctx.fillRect(58, 152, w - 116, 8);

  if (line1) {
    ctx.fillStyle = '#241910';
    ctx.font = '900 104px "Avenir Next", ui-rounded, system-ui, sans-serif';
    ctx.fillText(line1, w * 0.5, 316);
  }
  if (line2) {
    ctx.fillStyle = '#241910';
    const fs = line2.length > 6 ? 70 : 108;
    ctx.font = `900 ${fs}px "Avenir Next", ui-rounded, system-ui, sans-serif`;
    ctx.fillText(line2, w * 0.5, 434);
  }

  // Receipt detail ruled lines at bottom
  ctx.fillStyle = '#735e46';
  for (let i = 0; i < 3; i++) {
    const y = 532 + i * 34;
    const lw = i === 2 ? w * 0.36 : w - 124;
    ctx.fillRect(62, y, lw, 8);
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeCrateLabelTexture(title: string, sub1 = '', sub2 = ''): CanvasTexture {
  const w = 320;
  const h = 380;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8eed8';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#362818';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);
  ctx.fillStyle = '#221810';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (sub1) {
    ctx.font = '900 58px "Avenir Next", ui-rounded, system-ui, sans-serif';
    ctx.fillText(title, w * 0.5, 118);
    const fs = sub1.length > 6 ? 44 : 60;
    ctx.font = `900 ${fs}px "Avenir Next", ui-rounded, system-ui, sans-serif`;
    ctx.fillText(sub1, w * 0.5, 198);
    if (sub2) {
      ctx.font = '800 32px "Avenir Next", ui-rounded, system-ui, sans-serif';
      ctx.fillText(sub2, w * 0.5, 256);
    }
    ctx.fillStyle = '#6c5840';
    ctx.fillRect(42, 294, w - 84, 7);
    ctx.fillRect(42, 322, w - 120, 7);
  } else {
    ctx.font = '900 62px "Avenir Next", ui-rounded, system-ui, sans-serif';
    ctx.fillText(title, w * 0.5, 92);
    ctx.fillStyle = '#5c4b37';
    for (let y = 152; y < h - 38; y += 30) {
      ctx.fillRect(36, y, 120 + ((y * 19) % 70), 8);
      ctx.fillRect(w - 72, y, 34, 8);
    }
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Exact brand logo tile matching docs2/public/favicon.svg (32x32, rx=7, closed hollow white outline + orange dot). */
function makeRindleTileTexture(includeDot = false): CanvasTexture {
  const s = 512;
  const sc = s / 32;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, s, s);

  roundedRectPath(ctx, 0, 0, s, s, 7 * sc);
  ctx.fillStyle = '#171411';
  ctx.fill();

  // Subtle matte sheen corner lift
  ctx.strokeStyle = 'rgba(255,248,236,0.12)';
  ctx.lineWidth = 6;
  roundedRectPath(ctx, 10, 10, s - 20, s - 20, 6.4 * sc);
  ctx.stroke();

  // Closed hollow paper-white rounded-square outline (7.1, 6.4, 14.6x14.6, rx=4, stroke=2.2)
  roundedRectPath(ctx, 7.1 * sc, 6.4 * sc, 14.6 * sc, 14.6 * sc, 4.0 * sc);
  ctx.strokeStyle = '#f2eee7';
  ctx.lineWidth = 2.2 * sc;
  ctx.stroke();

  if (includeDot) {
    ctx.fillStyle = '#ff4d00';
    ctx.beginPath();
    ctx.arc(23.0 * sc, 22.3 * sc, 3.4 * sc, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeLiveCardCanvas(variant: 'macro' | 'hover' | 'table'): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: CanvasTexture;
  draw: (updated: number, pulse: number) => void;
} {
  const w = 640;
  const h = 840;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;

  const draw = (updated: number, pulse: number) => {
    ctx.clearRect(0, 0, w, h);
    roundedRectPath(ctx, 10, 10, w - 20, h - 20, 46);
    ctx.fillStyle = '#fcfaf2';
    ctx.fill();
    // Subtle warm paper gradient
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#fffef9');
    g.addColorStop(1, '#f4ebd7');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#2d1e12';
    ctx.stroke();

    if (variant === 'hover') {
      ctx.fillStyle = '#241910';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 58px "Avenir Next", ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('SELECT ... JOIN', w * 0.5, 318);
      ctx.fillStyle = '#6c5c49';
      ctx.fillRect(88, 398, w - 176, 12);
      ctx.fillRect(88, 456, w - 176, 12);
      ctx.fillRect(88, 514, w - 230, 12);
      // Warm orange dot
      ctx.fillStyle = '#ff4d00';
      ctx.beginPath();
      ctx.arc(w - 114, h - 114, 42 + pulse * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#361505';
      ctx.stroke();
    } else if (variant === 'table') {
      ctx.fillStyle = '#241910';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 54px "Avenir Next", ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('SELECT ... JOIN', w * 0.5, 290);
      roundedRectPath(ctx, 56, 360, w - 112, 118, 28);
      ctx.fillStyle = 'rgba(255, 77, 0, 0.22)';
      ctx.fill();
      ctx.fillStyle = '#ff4d00';
      roundedRectPath(ctx, 56, 360, 20, 118, 10);
      ctx.fill();
      ctx.fillStyle = '#1f160f';
      ctx.font = '800 42px "Menlo", ui-monospace, monospace';
      ctx.fillText('#418: CANCELLED', w * 0.5 + 8, 420);
      // Soft glow behind orange dot
      ctx.fillStyle = `rgba(255, 77, 0, ${0.22 + pulse * 0.25})`;
      ctx.beginPath();
      ctx.arc(w - 118, h - 122, 66 + pulse * 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff4d00';
      ctx.beginPath();
      ctx.arc(w - 118, h - 122, 38, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Macro café table shot (Shot 11 — razor-sharp hero!)
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#5f564b';
      ctx.font = '500 40px "Menlo", ui-monospace, monospace';
      ctx.fillText('subscribe()', 58, 102);

      ctx.fillStyle = '#1d1611';
      ctx.font = '900 62px "Avenir Next", ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('SELECT ... JOIN', 58, 224);

      ctx.fillStyle = '#c4b69f';
      ctx.fillRect(58, 282, w - 116, 7);

      ctx.fillStyle = '#473e34';
      ctx.font = '700 48px "Avenir Next", ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('#417: SHIPPED', 64, 362);

      // Highlighted live-updating row (#418)
      const isCancelled = updated >= 0.45;
      const hiAlpha = isCancelled ? 0.22 + pulse * 0.14 : 0.14;
      roundedRectPath(ctx, 44, 412, w - 88, 106, 48);
      ctx.fillStyle = `rgba(255, 118, 48, ${hiAlpha.toFixed(3)})`;
      ctx.fill();
      // Left tangerine indicator capsule
      roundedRectPath(ctx, 44, 418, 24, 94, 12);
      ctx.fillStyle = '#ff4d00';
      ctx.fill();

      ctx.fillStyle = '#17120e';
      ctx.font = '900 48px "Avenir Next", ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(isCancelled ? '#418: CANCELLED' : '#418: OPEN', 82, 466);

      ctx.fillStyle = '#473e34';
      ctx.font = '700 48px "Avenir Next", ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('#419: PACKED', 64, 570);

      // Soft warm glow ring beneath the protruding 3D orange sphere dot at bottom-right
      const dcx = w * 0.78;
      const dcy = h * 0.855;
      const rg = ctx.createRadialGradient(dcx, dcy, 20, dcx, dcy, 96 + pulse * 26);
      rg.addColorStop(0, `rgba(255, 77, 0, ${(0.34 + pulse * 0.28).toFixed(3)})`);
      rg.addColorStop(1, 'rgba(255, 77, 0, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(dcx, dcy, 115, 0, Math.PI * 2);
      ctx.fill();
    }
    tex.needsUpdate = true;
  };
  return { canvas, ctx, tex, draw };
}

function makeComicTextTexture(text: string, fill: string, stroke: string, subAccent?: string): CanvasTexture {
  const w = 512;
  const h = 220;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fs = text.length <= 2 ? 168 : 118;
  ctx.font = `900 ${fs}px "Avenir Next", "Marker Felt", ui-rounded, system-ui, sans-serif`;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Offset comic drop shadow
  ctx.fillStyle = 'rgba(25, 18, 12, 0.28)';
  ctx.fillText(text, w * 0.5 + 6, h * 0.54 + 8);

  // Thick comic outline
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 24;
  ctx.strokeText(text, w * 0.5, h * 0.52);

  // Fill (optional 2-tone gradient)
  if (subAccent) {
    const g = ctx.createLinearGradient(0, h * 0.2, 0, h * 0.85);
    g.addColorStop(0, fill);
    g.addColorStop(1, subAccent);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = fill;
  }
  ctx.fillText(text, w * 0.5, h * 0.52);

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeSteamRibbonTexture(): CanvasTexture {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.beginPath();
  ctx.moveTo(w * 0.50, h - 18);
  ctx.bezierCurveTo(w * 0.88, h * 0.72, w * 0.16, h * 0.44, w * 0.52, 22);
  ctx.bezierCurveTo(w * 0.34, h * 0.38, w * 0.64, h * 0.68, w * 0.44, h - 18);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 250, 238, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(72, 54, 38, 0.42)';
  ctx.lineWidth = 5;
  ctx.stroke();
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeStarSparkleTexture(): CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, s, s);
  drawStar4(ctx, s * 0.5, s * 0.5, s * 0.44, s * 0.12);
  ctx.fillStyle = '#fff9d6';
  ctx.fill();
  ctx.strokeStyle = '#d98a1c';
  ctx.lineWidth = 5;
  ctx.stroke();
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeRattleSignTexture(label: string): CanvasTexture {
  const w = 512;
  const h = 216;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  // Outer periwinkle-slate frame matching Shot 12
  roundedRectPath(ctx, 20, 26, w - 40, h - 52, 22);
  ctx.fillStyle = '#8b9ac2';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#1f2638';
  ctx.stroke();
  // Inner warm cream plaque
  roundedRectPath(ctx, 42, 46, w - 84, h - 92, 14);
  ctx.fillStyle = '#e7ddc7';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#2d3448';
  ctx.stroke();
  ctx.fillStyle = '#252a36';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 72px "Avenir Next", ui-rounded, system-ui, sans-serif';
  ctx.fillText(label, w * 0.5, h * 0.52);
  // Comic vibration curved ticks outside corners
  ctx.strokeStyle = '#23201c';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(8, 66);
  ctx.quadraticCurveTo(2, 108, 10, 152);
  ctx.moveTo(w - 8, 66);
  ctx.quadraticCurveTo(w - 2, 108, w - 10, 152);
  ctx.moveTo(140, 11);
  ctx.lineTo(240, 11);
  ctx.moveTo(270, h - 11);
  ctx.lineTo(370, h - 11);
  ctx.stroke();
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ── Dynamic Cutscene Actor & Prop Visual Handles ────────────────────────

interface StageActorVisual {
  readonly id: string;
  readonly beingId: string;
  readonly blueprint: CompiledBeing;
  readonly root: Group;
  readonly animRoot: Group;
  readonly jointGroups: Map<string, Group>;
  readonly jointRoles: Map<string, { role: string | null; side: 'left' | 'right' | 'center'; phase: number }>;
  readonly groundOffsetY: number;
  readonly faceMesh: Mesh;
  readonly faceCanvas: HTMLCanvasElement;
  readonly faceCtx: CanvasRenderingContext2D;
  readonly faceTex: CanvasTexture;
  readonly defaultFaceOffset: Vec3Tuple;
  lastFaceKey: string;
}

interface StagePropHandle {
  readonly id: string;
  readonly kind: string;
  readonly def: CompiledPropDef;
  readonly group: Group;
  readonly dotAnchor: Group | null;
  readonly update: (prop: EvaluatedProp, shotLocal: number, globalTime: number) => void;
  readonly dispose: () => void;
}

/**
 * Manages the dynamic 3D cutscene stage:
 * - Procedural vertical sky gradient dome + radiant heavenly sky opening glow
 * - Deterministic articulated SDF character actors (reusing ArenaRenderer's being cache)
 *   plus high-resolution animated cartoon expression face plates
 * - Declarative 3D storyboard props (billowy cel clouds, stepped heavenly light cone,
 *   waving paper ribbons, split-flap boards, red yarn webs, crates, Rindle logo tile + halo,
 *   live SQL café cards, espresso steam, toy cars, sparkles, comic SFX callouts, etc.)
 */
export class CutsceneStage {
  readonly root = new Group();
  private readonly rig: CelMaterialRig;
  private readonly getBeingCache: (bp: CompiledBeing) => BeingCacheLike;

  private readonly skyDome: Mesh;
  private readonly skyTopU = uniform(new Color(0x6e8ca6));
  private readonly skyBottomU = uniform(new Color(0xb8cad8));
  private readonly sunColorU = uniform(new Color(0xfff2c6));
  private readonly sunDirU = uniform(new Vector3(0, 0.85, -0.52));
  private readonly sunGlowU = uniform(0.0);

  private activeSceneId: string | null = null;
  private activeSceneRef: CompiledScene | null = null;
  private readonly actors = new Map<string, StageActorVisual>();
  private readonly props = new Map<string, StagePropHandle>();

  private readonly sharedReceiptTex: CanvasTexture;
  private readonly sharedErrTex: CanvasTexture;
  private readonly sharedSteamTex: CanvasTexture;
  private readonly sharedSparkleTex: CanvasTexture;

  constructor(rig: CelMaterialRig, getBeingCache: (bp: CompiledBeing) => BeingCacheLike) {
    this.rig = rig;
    this.getBeingCache = getBeingCache;
    this.root.visible = false;

    this.sharedReceiptTex = makeReceiptStripTexture(false);
    this.sharedErrTex = makeReceiptStripTexture(true);
    this.sharedSteamTex = makeSteamRibbonTexture();
    this.sharedSparkleTex = makeStarSparkleTexture();

    // TSL Sky Gradient Dome + stepped/soft warm sun/heaven opening
    const skyGeo = new SphereGeometry(125, 32, 20);
    const skyMat = new MeshBasicNodeMaterial({
      side: BackSide,
      depthWrite: false,
      toneMapped: false,
    });
    const dir = normalize(positionLocal);
    const elev = smoothstep(float(-0.08), float(0.72), dir.y);
    const grad = mix(this.skyBottomU, this.skyTopU, elev);
    const sunDot = clamp(dot(dir, normalize(this.sunDirU)), float(0.0), float(1.0));
    const haloSoft = pow(sunDot, float(7.0)).mul(this.sunGlowU).mul(0.85);
    const haloCore = smoothstep(float(0.86), float(0.95), sunDot).mul(this.sunGlowU);
    skyMat.colorNode = mix(grad.add(this.sunColorU.mul(haloSoft)), this.sunColorU, clamp(haloCore, float(0.0), float(1.0)));
    this.skyDome = new Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -100;
    this.root.add(this.skyDome);
  }

  private clearSceneObjects(): void {
    for (const a of this.actors.values()) {
      this.root.remove(a.root);
      a.faceMesh.geometry.dispose();
      (a.faceMesh.material as MeshBasicNodeMaterial).dispose();
      a.faceTex.dispose();
    }
    this.actors.clear();
    for (const p of this.props.values()) {
      p.group.removeFromParent();
      p.dispose();
    }
    this.props.clear();
    this.activeSceneId = null;
    this.activeSceneRef = null;
  }

  private ensureSceneBuilt(scene: CompiledScene, beings: ReadonlyMap<string, CompiledBeing>): void {
    if (this.activeSceneRef === scene && this.activeSceneId === scene.id) {
      // Also check if any being blueprint was hot-reloaded!
      let stale = false;
      for (const [cid, member] of scene.cast) {
        const cur = this.actors.get(cid);
        const bp = beings.get(member.beingId);
        if (bp && (!cur || cur.blueprint !== bp)) {
          stale = true;
          break;
        }
      }
      if (!stale) return;
    }

    this.clearSceneObjects();
    this.activeSceneId = scene.id;
    this.activeSceneRef = scene;

    // Build cast actor visuals
    for (const [cid, member] of scene.cast) {
      const bp = beings.get(member.beingId);
      if (!bp) continue;
      const vis = this.buildActorVisual(cid, bp);
      vis.root.visible = false;
      this.root.add(vis.root);
      this.actors.set(cid, vis);
    }

    // Build prop visuals
    for (const [pid, def] of scene.props) {
      const handle = this.buildProp(pid, def);
      handle.group.visible = false;
      this.root.add(handle.group);
      this.props.set(pid, handle);
    }
  }

  private buildActorVisual(id: string, bp: CompiledBeing): StageActorVisual {
    const cache = this.getBeingCache(bp);
    const root = new Group();
    const animRoot = new Group();
    animRoot.position.y = cache.groundOffsetY;
    root.add(animRoot);

    const jointGroups = new Map<string, Group>();
    const jointRoles = new Map<string, { role: string | null; side: 'left' | 'right' | 'center'; phase: number }>();
    let defaultFaceOffset: Vec3Tuple = [0, 1.24, 0.375];

    const attachPart = (part: CompiledRigPart, parent: Group) => {
      const pg = new Group();
      pg.position.set(part.offset[0], part.offset[1], part.offset[2]);
      parent.add(pg);

      for (const s of part.sockets) {
        if (s.id === 'face' || s.role === 'face') {
          defaultFaceOffset = [s.at[0], s.at[1], s.at[2]];
        }
      }

      const pm = cache.parts.get(part.id);
      if (pm) {
        for (const geo of pm.geometries) {
          const body = new Mesh(geo, this.rig.bodyMaterial);
          body.castShadow = true;
          body.receiveShadow = false;
          pg.add(body);
          const out = new Mesh(geo, this.rig.outlineMaterial);
          out.castShadow = false;
          out.receiveShadow = false;
          pg.add(out);
        }
      }

      for (const j of part.joints) {
        const jg = new Group();
        jg.position.set(j.at[0], j.at[1], j.at[2]);
        pg.add(jg);
        jointGroups.set(j.id, jg);
        jointRoles.set(j.id, { role: j.role, side: j.side, phase: j.phase });
        attachPart(j.child, jg);
      }
    };

    attachPart(bp.body, animRoot);

    // High-res animated expression face plate
    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = 512;
    faceCanvas.height = 384;
    const faceCtx = faceCanvas.getContext('2d')!;
    const faceTex = new CanvasTexture(faceCanvas);
    faceTex.colorSpace = SRGBColorSpace;
    faceTex.anisotropy = 4;
    const faceMat = new MeshBasicNodeMaterial({
      map: faceTex,
      transparent: true,
      alphaTest: 0.04,
      toneMapped: false,
    });
    const faceGeo = new PlaneGeometry(0.84, 0.63);
    const faceMesh = new Mesh(faceGeo, faceMat);
    faceMesh.position.set(defaultFaceOffset[0], defaultFaceOffset[1], defaultFaceOffset[2]);
    faceMesh.visible = false;
    animRoot.add(faceMesh);

    return {
      id,
      beingId: bp.id,
      blueprint: bp,
      root,
      animRoot,
      jointGroups,
      jointRoles,
      groundOffsetY: cache.groundOffsetY,
      faceMesh,
      faceCanvas,
      faceCtx,
      faceTex,
      defaultFaceOffset,
      lastFaceKey: '',
    };
  }

  private addCelMesh(
    parent: Group,
    srcGeo: BufferGeometry,
    color: Vec3Tuple,
    ownedGeos: BufferGeometry[],
    opts: {
      shade?: Vec3Tuple;
      ink?: Vec3Tuple;
      emissive?: Vec3Tuple;
      rim?: number;
      metallic?: number;
      outline?: number;
      isBox?: boolean;
      castShadow?: boolean;
      pos?: Vec3Tuple;
      rot?: Vec3Tuple;
      scale?: Vec3Tuple;
    } = {},
  ): Mesh {
    const geo = makeCelGeo(srcGeo, color, {
      shade: opts.shade,
      ink: opts.ink,
      emissive: opts.emissive,
      rim: opts.rim,
      metallic: opts.metallic,
      outlineScale: opts.outline ?? 1.0,
      isBox: opts.isBox,
    });
    ownedGeos.push(geo);
    const body = new Mesh(geo, this.rig.bodyMaterial);
    body.castShadow = opts.castShadow ?? true;
    if (opts.pos) body.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    if (opts.rot) body.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
    if (opts.scale) body.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
    parent.add(body);
    if ((opts.outline ?? 1.0) > 0) {
      const out = new Mesh(geo, this.rig.worldOutlineMaterial);
      out.castShadow = false;
      if (opts.pos) out.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
      if (opts.rot) out.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
      if (opts.scale) out.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
      parent.add(out);
    }
    return body;
  }

  private buildProp(id: string, def: CompiledPropDef): StagePropHandle {
    const group = new Group();
    const ownedGeos: BufferGeometry[] = [];
    const ownedMats: MeshBasicNodeMaterial[] = [];
    const ownedTexs: Texture[] = [];
    const dispose = () => {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTexs) t.dispose();
    };

    const kind = def.kind;
    const baseStr = (k: string, fb: string) => {
      const dv = def.params.get(k);
      if (dv && dv.ptype === 'str' && dv.track.kind === 'const') return dv.track.value;
      return fb;
    };
    const baseNum = (k: string, fb: number) => {
      const dv = def.params.get(k);
      if (dv && dv.ptype === 'num' && dv.track.kind === 'const') return dv.track.value;
      return fb;
    };
    const baseVec = (k: string, fb: Vec3Tuple) => {
      const dv = def.params.get(k);
      if (dv && dv.ptype === 'vec3' && dv.track.kind === 'const') return dv.track.value;
      return fb;
    };
    const baseBool = (k: string, fb: boolean) => {
      const dv = def.params.get(k);
      if (dv && dv.ptype === 'bool') return dv.value;
      return fb;
    };

    // 1. Embedded Form-DSL SDF prop
    if (kind === 'form') {
      const meshed = meshSdfParts(def.sdfParts, { resolution: def.resolution });
      for (const m of meshed) {
        if (m.triangleCount === 0) continue;
        const g = buildMeshedGeometry(m);
        ownedGeos.push(g);
        const bm = new Mesh(g, this.rig.bodyMaterial);
        bm.castShadow = true;
        group.add(bm);
        group.add(new Mesh(g, this.rig.outlineMaterial));
      }
      return { id, kind, def, group, dotAnchor: null, update: () => {}, dispose };
    }

    // 2. Basic cel primitives
    if (kind === 'box' || kind === 'cyl' || kind === 'sphere' || kind === 'torus') {
      const col = baseVec('color', [0.95, 0.90, 0.80]);
      const outline = baseNum('outline', 0.9);
      const em = baseVec('emissive', [0, 0, 0]);
      const met = baseNum('metallic', 0.0);
      let src: BufferGeometry;
      if (kind === 'box') {
        const sz = baseVec('size', [1, 1, 1]);
        src = new BoxGeometry(sz[0], sz[1], sz[2]);
      } else if (kind === 'cyl') {
        src = new CylinderGeometry(baseNum('rt', baseNum('r', 0.5)), baseNum('r', 0.5), baseNum('h', 1), Math.round(baseNum('sides', 16)));
      } else if (kind === 'torus') {
        src = new TorusGeometry(baseNum('major', 0.6), baseNum('minor', 0.09), 12, 32);
      } else {
        src = new SphereGeometry(baseNum('r', 0.5), 18, 12);
      }
      this.addCelMesh(group, src, col, ownedGeos, {
        outline,
        emissive: em,
        metallic: met,
        isBox: kind === 'box',
        castShadow: baseBool('cast-shadow', true),
      });
      src.dispose();
      return { id, kind, def, group, dotAnchor: null, update: () => {}, dispose };
    }

    // 3. Billowy Cel-Shaded Parting Storm Cloud Ring / Bank (Shots 08 & 09!)
    if (kind === 'cloud-ring') {
      const leftBank = new Group();
      const rightBank = new Group();
      const upperBank = new Group();
      group.add(leftBank, rightBank, upperBank);

      const sph = new SphereGeometry(1, 20, 14);
      const isWarmHero = baseBool('warm-ring', false);

      // Self-balanced cel cloud colors with subtle emissive lift so clouds stay true
      // slate-blue + glowing warm cream-gold even under Shot 08's dark twilight street tint!
      const slateCol = hexRgb('#627b9c');
      const slateShade = hexRgb('#445b78');
      const slateInk = hexRgb('#1a2638');
      const warmCol = hexRgb('#fff4d4');
      const warmShade = hexRgb('#f7d99c');
      const warmInk = hexRgb('#5c411d');
      const midCol = hexRgb('#bcc8d6');
      const midShade = hexRgb('#7d93ad');
      const midInk = hexRgb('#233247');

      const makePuff = (
        parent: Group,
        x: number,
        y: number,
        z: number,
        rx: number,
        ry: number,
        rz: number,
        tier: 'warm' | 'mid' | 'slate',
      ) => {
        const col = tier === 'warm' ? warmCol : tier === 'mid' ? midCol : slateCol;
        const shd = tier === 'warm' ? warmShade : tier === 'mid' ? midShade : slateShade;
        const ink = tier === 'warm' ? warmInk : tier === 'mid' ? midInk : slateInk;
        const em: Vec3Tuple =
          tier === 'warm'
            ? (isWarmHero ? [0.55, 0.46, 0.28] : [0.82, 0.72, 0.46])
            : tier === 'mid'
              ? (isWarmHero ? [0.22, 0.22, 0.24] : [0.32, 0.36, 0.44])
              : (isWarmHero ? [0.10, 0.14, 0.20] : [0.22, 0.29, 0.40]);
        this.addCelMesh(parent, sph, col, ownedGeos, {
          shade: shd,
          ink,
          emissive: em,
          rim: tier === 'warm' ? 0.55 : 0.18,
          outline: 2.3,
          castShadow: false,
          pos: [x, y, z],
          scale: [rx, ry, rz],
        });
      };

      const puffSpecs: readonly [number, number, number, number, number, number, 'warm' | 'mid' | 'slate'][] = isWarmHero
        ? [
            // Fluffy warm golden-cream inner ring hugging the light cone (Shot 09)
            [2.4, 0.2, 0.0, 1.55, 1.15, 1.35, 'warm'],
            [3.2, 1.0, -0.4, 1.95, 1.35, 1.5, 'warm'],
            [2.9, -0.3, 0.6, 1.35, 0.98, 1.2, 'warm'],
            [4.5, 0.5, -0.3, 2.25, 1.55, 1.65, 'mid'],
            [5.6, 1.5, -0.7, 2.55, 1.80, 1.85, 'mid'],
            [3.9, 1.9, 0.2, 2.0, 1.45, 1.55, 'warm'],
            [6.8, 1.0, -0.4, 2.8, 2.0, 2.05, 'slate'],
            [8.0, 2.1, -0.8, 3.2, 2.2, 2.2, 'slate'],
            [5.2, -0.2, 0.5, 2.0, 1.32, 1.55, 'warm'],
          ]
        : [
            // Dramatic towering cumulus storm canyon parting into an oval golden burst overhead (Shot 08)
            // Tucked-in warm golden-cream sunlit inner rims following a curved oval sky hole
            [2.1, -1.6, -0.35, 1.45, 1.05, 1.15, 'warm'],
            [3.2, -0.1, -0.45, 1.95, 1.35, 1.25, 'warm'],
            [4.5, 1.7, -0.55, 2.35, 1.60, 1.35, 'warm'],
            [4.1, 3.6, -0.65, 2.45, 1.55, 1.35, 'warm'],
            [2.4, 5.1, -0.70, 2.20, 1.35, 1.25, 'warm'],
            // Broad billowing mid-tone cloud transition shoulders overlapping outer edge of warm rim
            [3.4, -2.6, 0.25, 2.35, 1.45, 1.45, 'mid'],
            [4.8, -0.6, 0.15, 2.75, 1.95, 1.65, 'mid'],
            [6.1, 1.9, 0.05, 3.15, 2.25, 1.80, 'mid'],
            [5.6, 4.1, -0.05, 3.05, 2.05, 1.75, 'mid'],
            // Huge rounded slate-blue outer storm cumulus domes flanking the parting sky
            [5.8, -2.0, 0.65, 3.35, 2.15, 2.15, 'slate'],
            [7.3, 0.5, 0.45, 3.95, 2.85, 2.45, 'slate'],
            [8.4, 3.3, 0.20, 4.45, 3.15, 2.60, 'slate'],
            [7.2, 5.7, 0.05, 4.20, 2.75, 2.50, 'slate'],
            [11.2, -0.6, 0.55, 4.85, 3.10, 2.85, 'slate'],
            [12.0, 2.9, 0.25, 5.20, 3.55, 2.95, 'slate'],
            [11.4, 5.9, 0.10, 5.10, 3.20, 2.85, 'slate'],
            // Sweeping horizontal low dark stratus cloud wings hovering above rooftops
            [7.8, -4.4, 1.20, 4.90, 1.45, 2.05, 'slate'],
          ];

      for (const [x, y, z, rx, ry, rz, tier] of puffSpecs) {
        makePuff(rightBank, x, y, z, rx, ry, rz, tier);
        makePuff(leftBank, -x, y * 0.96 + 0.18, z * 0.92, rx * 1.03, ry * 0.98, rz, tier);
      }

      if (!isWarmHero) {
        makePuff(leftBank, -12.0, -5.4, 2.2, 5.4, 1.35, 2.2, 'slate');
        makePuff(rightBank, 12.2, -5.0, 2.0, 5.2, 1.30, 2.2, 'slate');
      } else {
        makePuff(upperBank, 0, 1.9, -3.2, 3.6, 1.7, 1.8, 'warm');
        makePuff(upperBank, -2.6, 2.0, -2.4, 2.8, 1.5, 1.7, 'warm');
        makePuff(upperBank, 2.6, 2.0, -2.4, 2.8, 1.5, 1.7, 'warm');
      }
      sph.dispose();

      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const spread = pNum(prop.params, 'spread', 0);
          const drift = Math.sin(shotLocal * 0.8) * 0.14;
          leftBank.position.set(-spread, drift, 0);
          rightBank.position.set(spread, -drift * 0.8, 0);
          leftBank.rotation.z = spread * 0.025;
          rightBank.rotation.z = -spread * 0.025;
          upperBank.position.set(0, spread * 0.18, -spread * 0.16);
        },
        dispose,
      };
    }

    // 4. Crisp Stepped Flat-Banded Heavenly Golden-Tangerine Light Cone (Shots 08 & 09!)
    if (kind === 'light-beam') {
      const h = baseNum('height', 24);
      const topR = baseNum('top-r', 1.15);
      const botR = baseNum('bot-r', 4.6);
      const showPool = baseBool('pool', true);
      const backOnly = baseBool('back-only', showPool);
      // 4 crisp quantized flat color bands matching shot_08 & shot_09!
      // Using BackSide in Shot 09 keeps Tick & the charcoal Rindle tile razor-sharp inside the beam!
      const layers: readonly [number, number, number, number][] = backOnly
        ? [
            [1.00, 1.00, 0xe87a1a, 0.88], // Outer tangerine ray
            [0.78, 0.80, 0xffa93d, 0.88], // Warm amber band
            [0.54, 0.58, 0xffd97d, 0.90], // Bright golden band
            [0.30, 0.34, 0xfff4cf, 0.92], // Cream-white core
          ]
        : [
            [1.00, 1.00, 0xf27616, 0.88],
            [0.78, 0.80, 0xffa633, 0.88],
            [0.54, 0.58, 0xffda80, 0.90],
            [0.30, 0.34, 0xfff5d4, 0.94],
          ];
      const mats: { mat: MeshBasicNodeMaterial; baseOp: number }[] = [];
      for (let i = 0; i < layers.length; i++) {
        const [tr, br, hex, op] = layers[i];
        const geo = new CylinderGeometry(topR * tr, botR * br, h, 40, 1, true);
        ownedGeos.push(geo);
        const mat = new MeshBasicNodeMaterial({
          color: new Color(hex),
          transparent: true,
          opacity: op,
          side: BackSide,
          depthWrite: false,
          toneMapped: false,
        });
        ownedMats.push(mat);
        mats.push({ mat, baseOp: op });
        const mesh = new Mesh(geo, mat);
        mesh.position.y = h * 0.5;
        mesh.renderOrder = -4 + i;
        group.add(mesh);
      }
      // Subtle translucent outer golden veil on front of pool so characters feel bathed in light without washing out
      if (backOnly) {
        const veilGeo = new CylinderGeometry(topR, botR, h, 36, 1, true);
        ownedGeos.push(veilGeo);
        const veilMat = new MeshBasicNodeMaterial({
          color: new Color(0xffbe59),
          transparent: true,
          opacity: 0.08,
          depthWrite: false,
          toneMapped: false,
        });
        ownedMats.push(veilMat);
        mats.push({ mat: veilMat, baseOp: 0.08 });
        const vm = new Mesh(veilGeo, veilMat);
        vm.position.y = h * 0.5;
        vm.renderOrder = 3;
        group.add(vm);
      }
      if (showPool) {
        const poolGeo0 = new RingGeometry(botR * 0.97, botR * 1.03, 48);
        const poolGeo1 = new CircleGeometry(botR * 0.99, 48);
        const poolGeo2 = new CircleGeometry(botR * 0.68, 48);
        ownedGeos.push(poolGeo0, poolGeo1, poolGeo2);
        const pm0 = new MeshBasicNodeMaterial({ color: new Color(0x8c4610), transparent: true, opacity: 0.65, depthWrite: false, toneMapped: false });
        const pm1 = new MeshBasicNodeMaterial({ color: new Color(0xffcf75), transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false });
        const pm2 = new MeshBasicNodeMaterial({ color: new Color(0xfff4cf), transparent: true, opacity: 0.82, depthWrite: false, toneMapped: false });
        ownedMats.push(pm0, pm1, pm2);
        mats.push({ mat: pm0, baseOp: 0.65 }, { mat: pm1, baseOp: 0.72 }, { mat: pm2, baseOp: 0.82 });
        const p0 = new Mesh(poolGeo0, pm0); p0.rotation.x = -Math.PI / 2; p0.position.y = 0.044;
        const p1 = new Mesh(poolGeo1, pm1); p1.rotation.x = -Math.PI / 2; p1.position.y = 0.032;
        const p2 = new Mesh(poolGeo2, pm2); p2.rotation.x = -Math.PI / 2; p2.position.y = 0.038;
        group.add(p1, p2, p0);
      }

      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const pulse = 1 + Math.sin(shotLocal * 3.2) * 0.03;
          const intensity = pNum(prop.params, 'intensity', 1.0) * prop.opacity;
          for (const entry of mats) {
            entry.mat.opacity = Math.min(0.96, entry.baseOp * intensity * pulse);
          }
        },
        dispose,
      };
    }

    // 5. Dynamic Waving Receipt Paper Ribbon (dragging tail, whipping sprint tail, top slot curl, ERR slip!)
    if (kind === 'ribbon') {
      const mode = baseStr('mode', 'drag');
      const segs = mode === 'err' || mode === 'curl' ? 16 : 36;
      const width = baseNum('width', mode === 'err' ? 0.28 : 0.30);
      const length = baseNum('length', mode === 'err' ? 0.55 : mode === 'curl' ? 0.85 : 4.2);
      const geo = new PlaneGeometry(length, width, segs, 1);
      ownedGeos.push(geo);
      // Orient UVs so receipt lines run across the ribbon width!
      const uv = geo.getAttribute('uv');
      const reps = mode === 'err' ? 1 : Math.max(1, Math.round(length / 1.1));
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        // CanvasTexture has flipY=true (texV=1 is canvas top); keep ERR upright from top slot (u=0) downward (u=1)
        uv.setXY(i, v, mode === 'err' ? 1 - u : u * reps);
      }
      const tex = mode === 'err' ? this.sharedErrTex : this.sharedReceiptTex;
      if (mode !== 'err') {
        // Wrap vertically via cloned texture reference? Actually simple clamp or modulo is fine; use 0..1 sawtooth:
        for (let i = 0; i < uv.count; i++) {
          const vv = uv.getY(i);
          uv.setY(i, vv - Math.floor(vv));
        }
      }
      const mat = new MeshBasicNodeMaterial({
        map: tex,
        side: DoubleSide,
        toneMapped: false,
      });
      ownedMats.push(mat);
      const mesh = new Mesh(geo, mat);
      mesh.castShadow = mode === 'drag' || mode === 'whip';
      group.add(mesh);

      const posAttr = geo.getAttribute('position');
      const update = (prop: EvaluatedProp, shotLocal: number) => {
        const speed = pNum(prop.params, 'speed', mode === 'whip' ? 10.5 : 3.2);
        const amp = pNum(prop.params, 'amp', mode === 'whip' ? 0.34 : mode === 'drag' ? 0.16 : 0.08);
        const curLen = pNum(prop.params, 'length', length);
        const lift = pNum(prop.params, 'lift', 0.0);
        const arch = pNum(prop.params, 'arch', 1.0);
        const sideDir = pNum(prop.params, 'dir', 1.0);

        for (let ix = 0; ix <= segs; ix++) {
          const u = ix / segs; // 0 = attached origin, 1 = trailing free tip
          let cx = 0, cy = 0, cz = 0;
          let tx = 0, ty = 0, tz = 1; // ribbon width vector

          if (mode === 'drag') {
            // Exits back spool descending onto sidewalk and undulating along -X
            cx = -u * curLen;
            const drop = Math.exp(-u * 6.5) * 0.72;
            const wave = Math.max(0, Math.sin(u * 13.0 - shotLocal * speed)) * amp * Math.min(1, u * 3.5);
            cy = 0.03 + drop + wave * arch;
            cz = Math.sin(u * 6.2 - shotLocal * speed * 0.55) * 0.18 * u;
            tx = 0; ty = 0.06; tz = 1;
          } else if (mode === 'whip') {
            // Wild airborne billowing S-ribbon whipping behind sprinting bot along -X (tilted wide to camera!)
            cx = -u * curLen;
            const w1 = Math.sin(u * 10.5 - shotLocal * speed) * amp * (0.25 + u * 0.95);
            const w2 = Math.cos(u * 5.2 - shotLocal * speed * 0.7) * (amp * 0.45) * u;
            cy = lift * u + w1 + Math.sin(u * Math.PI) * 0.25 * arch;
            cz = w2;
            const twist = Math.sin(u * 5.5 - shotLocal * speed * 0.8) * 0.42 * u;
            tx = 0; ty = Math.cos(twist) * 0.78; tz = Math.sin(twist) * 0.62;
          } else if (mode === 'curl') {
            // Curled receipt shooting upward out of top slot and curling outward (broad side tilted to camera!)
            const angle = u * Math.PI * 1.12 * arch;
            const flutter = Math.sin(shotLocal * speed + u * 5.0) * amp * u;
            cx = sideDir * (1 - Math.cos(angle)) * curLen * 0.46 + flutter;
            cy = Math.sin(angle) * curLen * 0.48 + lift * u + Math.abs(flutter) * 0.25;
            cz = Math.sin(u * Math.PI) * 0.14;
            tx = -sideDir * 0.32 * Math.sin(angle); ty = 0.68; tz = 0.64;
          } else {
            // 'err' — limp drooping receipt emerging from top slot forward (+Z)
            const tremble = Math.sin(shotLocal * 8.5) * 0.022 * u;
            cx = tremble;
            cy = Math.sin(u * Math.PI * 0.65) * 0.20 - u * u * 0.36;
            cz = u * curLen * 0.86;
            tx = 1; ty = 0; tz = 0;
          }

          const hw = width * 0.5;
          // PlaneGeometry row 0 = +y, row 1 = -y
          const iTop = ix;
          const iBot = (segs + 1) + ix;
          posAttr.setXYZ(iTop, cx + tx * hw, cy + ty * hw, cz + tz * hw);
          posAttr.setXYZ(iBot, cx - tx * hw, cy - ty * hw, cz - tz * hw);
        }
        posAttr.needsUpdate = true;
        geo.computeVertexNormals();
      };
      // Seed initial pose
      update({
        id, kind, visible: true, pos: [0, 0, 0], rotRad: [0, 0, 0], scale: [1, 1, 1],
        opacity: 1, attachTo: null, attachJoint: null, attachOffset: [0, 0, 0], attachRotRad: [0, 0, 0], params: {},
      }, 0);
      return { id, kind, def, group, dotAnchor: null, update, dispose };
    }

    // 6. Standalone Brass Kitchen Timer + Helical Coiled Spring (+ optional ringing sparks!)
    if (kind === 'timer-unit' || kind === 'timer-dial') {
      const brassCol = hexRgb('#d8ab4c');
      const brassShade = hexRgb('#a37622');
      const brassInk = hexRgb('#362308');
      const steelCol = hexRgb('#6e788a');
      const steelInk = hexRgb('#1a1f29');

      const dialRadius = kind === 'timer-dial' ? baseNum('r', 0.215) : 0.25;
      const headGroup = new Group();
      group.add(headGroup);

      if (kind === 'timer-unit') {
        const springH = baseNum('spring-h', 0.36);
        const helix = new HelixCurve(0.085, springH, 4.5);
        const springGeo = new TubeGeometry(helix, 48, 0.024, 7, false);
        this.addCelMesh(group, springGeo, steelCol, ownedGeos, {
          ink: steelInk, metallic: 0.65, outline: 0.75,
        });
        springGeo.dispose();

        headGroup.position.y = springH + 0.24;
        const bodyGeo = new CylinderGeometry(0.28, 0.28, 0.16, 24);
        bodyGeo.rotateX(Math.PI / 2);
        this.addCelMesh(headGroup, bodyGeo, brassCol, ownedGeos, {
          shade: brassShade, ink: brassInk, metallic: 0.58, rim: 0.45, outline: 0.95,
        });
        bodyGeo.dispose();

        const rimGeo = new TorusGeometry(0.265, 0.032, 10, 28);
        this.addCelMesh(headGroup, rimGeo, brassCol, ownedGeos, {
          shade: brassShade, ink: brassInk, metallic: 0.65, outline: 0.7, pos: [0, 0, 0.075],
        });
        rimGeo.dispose();
      }

      const dial = makeTimerDialCanvas();
      ownedTexs.push(dial.tex);
      const dialGeo = new CircleGeometry(dialRadius, 28);
      ownedGeos.push(dialGeo);
      const dialMat = new MeshBasicNodeMaterial({ map: dial.tex, transparent: true, toneMapped: false });
      ownedMats.push(dialMat);
      const dialMesh = new Mesh(dialGeo, dialMat);
      dialMesh.position.z = kind === 'timer-unit' ? 0.088 : 0;
      headGroup.add(dialMesh);

      // Ringing golden vibration arcs + comic spark bursts!
      const ringGroup = new Group();
      headGroup.add(ringGroup);
      const sparkMat = new MeshBasicNodeMaterial({ color: new Color(0xffe14d), side: DoubleSide, toneMapped: false });
      const sparkInkMat = new MeshBasicNodeMaterial({ color: new Color(0x4a3008), side: DoubleSide, toneMapped: false });
      ownedMats.push(sparkMat, sparkInkMat);
      const arcGeo = new RingGeometry(0.32, 0.365, 16, 1, -0.58, 1.16);
      const arcGeo2 = new RingGeometry(0.41, 0.445, 16, 1, -0.48, 0.96);
      const spikeGeo = new ConeGeometry(0.055, 0.24, 4);
      ownedGeos.push(arcGeo, arcGeo2, spikeGeo);
      for (const side of [-1, 1]) {
        const a1 = new Mesh(arcGeo, sparkMat);
        if (side < 0) a1.rotation.z = Math.PI;
        ringGroup.add(a1);
        const a2 = new Mesh(arcGeo2, sparkMat);
        if (side < 0) a2.rotation.z = Math.PI;
        ringGroup.add(a2);
        for (const ang of [0.65, -0.55]) {
          const sp = new Mesh(spikeGeo, sparkMat);
          const a = side > 0 ? ang : Math.PI - ang;
          sp.position.set(Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0.02);
          sp.rotation.z = a - Math.PI * 0.5;
          ringGroup.add(sp);
        }
      }
      ringGroup.visible = false;

      let lastAngle = -999;
      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const handDeg = pNum(prop.params, 'hand', 42 + shotLocal * 30);
          const q = Math.round(handDeg * 2) * 0.5;
          if (q !== lastAngle) {
            lastAngle = q;
            paintTimerDial(dial.ctx, dial.canvas.width, q);
            dial.tex.needsUpdate = true;
          }
          const ringing = pNum(prop.params, 'ringing', 0);
          ringGroup.visible = ringing > 0.05;
          if (ringing > 0.05) {
            const s = 0.92 + Math.abs(Math.sin(shotLocal * 38)) * 0.24;
            ringGroup.scale.setScalar(s * ringing);
            headGroup.rotation.z = Math.sin(shotLocal * 68) * 0.14 * ringing;
          } else {
            headGroup.rotation.z = 0;
          }
        },
        dispose,
      };
    }

    // 7. Wooden Clipboard + Overflowing Cream Sheets
    if (kind === 'clipboard') {
      const wood = hexRgb('#c78f56');
      const brass = hexRgb('#d8ab4c');
      const paper = hexRgb('#f7eed8');
      const boardGeo = new BoxGeometry(0.48, 0.62, 0.045);
      this.addCelMesh(group, boardGeo, wood, ownedGeos, { isBox: true, outline: 0.75 });
      boardGeo.dispose();
      const clipGeo = new BoxGeometry(0.20, 0.10, 0.07);
      this.addCelMesh(group, clipGeo, brass, ownedGeos, { isBox: true, metallic: 0.55, outline: 0.6, pos: [0, 0.27, 0.03] });
      clipGeo.dispose();
      // Fanned overflowing papers
      const sheetGeo = new BoxGeometry(0.41, 0.52, 0.015);
      const angles = [-0.14, 0.11, -0.05, 0.19, 0.0];
      for (let i = 0; i < angles.length; i++) {
        this.addCelMesh(group, sheetGeo, paper, ownedGeos, {
          isBox: true,
          outline: 0.45,
          pos: [(i - 2) * 0.02, 0.02 + (i % 2) * 0.03, 0.03 + i * 0.012],
          rot: [0, 0, angles[i]],
        });
      }
      sheetGeo.dispose();
      return { id, kind, def, group, dotAnchor: null, update: () => {}, dispose };
    }

    // 8. Chunky Yellow Cartoon Pencil
    if (kind === 'pencil') {
      const cylShaft = new CylinderGeometry(0.052, 0.052, 0.48, 6);
      this.addCelMesh(group, cylShaft, hexRgb('#f2cf4e'), ownedGeos, { outline: 0.7 });
      cylShaft.dispose();
      const woodCone = new ConeGeometry(0.052, 0.14, 8);
      this.addCelMesh(group, woodCone, hexRgb('#e8c99b'), ownedGeos, { outline: 0.6, pos: [0, 0.31, 0] });
      woodCone.dispose();
      const tipCone = new ConeGeometry(0.020, 0.06, 8);
      this.addCelMesh(group, tipCone, hexRgb('#252730'), ownedGeos, { outline: 0.4, pos: [0, 0.36, 0] });
      tipCone.dispose();
      const ferrule = new CylinderGeometry(0.054, 0.054, 0.07, 10);
      this.addCelMesh(group, ferrule, hexRgb('#cfd7e3'), ownedGeos, { metallic: 0.6, outline: 0.5, pos: [0, -0.27, 0] });
      ferrule.dispose();
      const eraser = new CylinderGeometry(0.050, 0.052, 0.08, 10);
      this.addCelMesh(group, eraser, hexRgb('#f29ab0'), ownedGeos, { outline: 0.6, pos: [0, -0.34, 0] });
      eraser.dispose();
      return { id, kind, def, group, dotAnchor: null, update: () => {}, dispose };
    }

    // 9. Storefront Split-Flap A-Frame Signboard (ORDERS / STOCK — Shots 03, 04, 12!)
    if (kind === 'split-flap') {
      const header = baseStr('header', 'ORDERS');
      const boardW = baseNum('w', 1.72);
      const boardH = baseNum('h', 2.08);
      const wood = hexRgb('#87613d');
      const cream = hexRgb('#f2eadb');

      // Four chunky A-frame legs
      const legGeo = new BoxGeometry(0.14, 0.52, 0.14);
      for (const sx of [-boardW * 0.38, boardW * 0.38]) {
        this.addCelMesh(group, legGeo, wood, ownedGeos, { isBox: true, pos: [sx, 0.24, 0.12], rot: [-0.14, 0, 0] });
        this.addCelMesh(group, legGeo, wood, ownedGeos, { isBox: true, pos: [sx, 0.24, -0.32], rot: [0.22, 0, 0] });
      }
      legGeo.dispose();

      const backing = new BoxGeometry(boardW, boardH, 0.18);
      this.addCelMesh(group, backing, cream, ownedGeos, {
        isBox: true, outline: 0.95, pos: [0, 0.38 + boardH * 0.5, 0],
      });
      backing.dispose();
      // Back angled strut board
      const backStrut = new BoxGeometry(boardW * 0.94, boardH * 0.92, 0.09);
      this.addCelMesh(group, backStrut, hexRgb('#d8ceba'), ownedGeos, {
        isBox: true, outline: 0.7, pos: [0, 0.38 + boardH * 0.46, -0.24], rot: [0.16, 0, 0],
      });
      backStrut.dispose();

      const sf = makeSplitFlapCanvas(header);
      ownedTexs.push(sf.tex);
      const faceGeo = new PlaneGeometry(boardW * 0.97, boardH * 0.97);
      ownedGeos.push(faceGeo);
      const faceMat = new MeshBasicNodeMaterial({ map: sf.tex, toneMapped: false });
      ownedMats.push(faceMat);
      const face = new Mesh(faceGeo, faceMat);
      face.position.set(0, 0.38 + boardH * 0.5, 0.098);
      group.add(face);

      let lastSig = '';
      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop) => {
          const r1 = pStr(prop.params, 'row1', '#418:OPEN');
          const r2a = pStr(prop.params, 'row2a', 'PENDING');
          const r2b = pStr(prop.params, 'row2b', 'CANCELLED');
          const flip = Math.round(pNum(prop.params, 'flip', 0) * 40) / 40;
          const sticker = Math.round(pNum(prop.params, 'sticker', 0) * 40) / 40;
          const sig = `${r1}|${r2a}|${r2b}|${flip}|${sticker}`;
          if (sig !== lastSig) {
            lastSig = sig;
            sf.draw(r1, r2a, r2b, flip, sticker);
          }
        },
        dispose,
      };
    }

    // 10. Standalone Yellow/Red SOLD OUT Sticker Plaque (Shot 04!)
    if (kind === 'sticker') {
      const tex = makeStickerTexture(baseStr('text', 'SOLD OUT'));
      ownedTexs.push(tex);
      const w = baseNum('w', 1.38);
      const h = baseNum('h', 0.48);
      const geo = new PlaneGeometry(w, h);
      ownedGeos.push(geo);
      const mat = new MeshBasicNodeMaterial({ map: tex, transparent: true, side: DoubleSide, toneMapped: false });
      ownedMats.push(mat);
      group.add(new Mesh(geo, mat));
      return { id, kind, def, group, dotAnchor: null, update: () => {}, dispose };
    }

    // 11. Taut Curved Bright-Red Yarn Cord (+ optional center knot — Shots 05 & 06!)
    if (kind === 'yarn') {
      const from = baseVec('from', [-1, 0, 0]);
      const to = baseVec('to', [1, 0, 0]);
      const sag = baseNum('sag', 0.06);
      const r = baseNum('r', 0.028);
      const knot = baseBool('knot', false);
      const yarnCol = hexRgb('#c9262b');
      const yarnShade = hexRgb('#8c1419');
      const yarnInk = hexRgb('#380709');

      const mid: Vec3Tuple = [(from[0] + to[0]) * 0.5, (from[1] + to[1]) * 0.5 - sag, (from[2] + to[2]) * 0.5];
      const curve = new CatmullRomCurve3([new Vector3(...from), new Vector3(...mid), new Vector3(...to)]);
      const tubeGeo = new TubeGeometry(curve, 18, r, 7, false);
      this.addCelMesh(group, tubeGeo, yarnCol, ownedGeos, { shade: yarnShade, ink: yarnInk, outline: 0.75 });
      tubeGeo.dispose();

      if (knot) {
        const kGeo = new SphereGeometry(r * 2.1, 10, 8);
        this.addCelMesh(group, kGeo, yarnCol, ownedGeos, {
          shade: yarnShade, ink: yarnInk, pos: mid, scale: [1.15, 0.9, 1.0], outline: 0.85,
        });
        kGeo.dispose();
        // Cute dangling knotted ends
        for (const s of [-1, 1]) {
          const endC = new CatmullRomCurve3([
            new Vector3(mid[0], mid[1], mid[2]),
            new Vector3(mid[0] + s * 0.09, mid[1] - 0.12, mid[2] + 0.02),
            new Vector3(mid[0] + s * 0.14, mid[1] - 0.24, mid[2] + 0.03),
          ]);
          const eg = new TubeGeometry(endC, 10, r * 0.85, 6, false);
          this.addCelMesh(group, eg, yarnCol, ownedGeos, { shade: yarnShade, ink: yarnInk, outline: 0.65 });
          eg.dispose();
        }
      }

      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const twang = pNum(prop.params, 'twang', 0);
          if (twang > 0.001) {
            group.position.y += Math.sin(shotLocal * 54) * twang;
          }
        },
        dispose,
      };
    }

    // 12. Overflowing Red-Yarn Wooden Crate (Shots 05, 07, 09!)
    if (kind === 'crate') {
      const variant = baseStr('variant', 'frenzy');
      const w = baseNum('w', 2.05);
      const h = baseNum('h', 1.02);
      const d = baseNum('d', 1.28);
      const wood = hexRgb('#cf9652');
      const woodShade = hexRgb('#9e6c32');
      const woodInk = hexRgb('#3b240b');
      const wallT = 0.09;

      // Hollow box walls so stuffed paper & yarn sit INSIDE!
      const sideX = new BoxGeometry(wallT, h, d);
      const sideZ = new BoxGeometry(w, h, wallT);
      const floorG = new BoxGeometry(w - 0.06, 0.12, d - 0.06);
      this.addCelMesh(group, floorG, woodShade, ownedGeos, { isBox: true, pos: [0, 0.08, 0] });
      this.addCelMesh(group, sideZ, wood, ownedGeos, { isBox: true, shade: woodShade, ink: woodInk, pos: [0, h * 0.5, d * 0.5 - wallT * 0.5] });
      this.addCelMesh(group, sideZ, wood, ownedGeos, { isBox: true, shade: woodShade, ink: woodInk, pos: [0, h * 0.5, -d * 0.5 + wallT * 0.5] });
      this.addCelMesh(group, sideX, wood, ownedGeos, { isBox: true, shade: woodShade, ink: woodInk, pos: [-w * 0.5 + wallT * 0.5, h * 0.5, 0] });
      this.addCelMesh(group, sideX, wood, ownedGeos, { isBox: true, shade: woodShade, ink: woodInk, pos: [w * 0.5 - wallT * 0.5, h * 0.5, 0] });
      sideX.dispose(); sideZ.dispose(); floorG.dispose();

      // Vertical corner wood battens
      const bat = new BoxGeometry(0.11, h + 0.04, 0.11);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          this.addCelMesh(group, bat, woodShade, ownedGeos, {
            isBox: true, ink: woodInk, pos: [sx * (w * 0.5 - 0.03), h * 0.5, sz * (d * 0.5 - 0.03)], outline: 0.65,
          });
        }
      }
      bat.dispose();

      // Stuffed cream crumpled receipts, paper rolls & yellow sticky notes!
      const paperCol = hexRgb('#f7eed6');
      const stickyCol = hexRgb('#f5e069');
      const moundG = new SphereGeometry(0.32, 10, 8);
      for (let i = 0; i < 8; i++) {
        const px = ((i % 4) - 1.5) * (w * 0.21);
        const pz = (Math.floor(i / 4) - 0.5) * (d * 0.34);
        this.addCelMesh(group, moundG, i % 3 === 1 ? stickyCol : paperCol, ownedGeos, {
          pos: [px, h * 0.80 + (i % 2) * 0.08, pz],
          scale: [1.15, 0.62, 0.95],
          outline: 0.55,
        });
      }
      moundG.dispose();

      // Sticking-out curled receipt slips inside crate
      const slipG = new BoxGeometry(0.34, 0.48, 0.025);
      for (let i = 0; i < 7; i++) {
        const px = -w * 0.36 + i * (w * 0.12);
        const pz = ((i * 37) % 10 - 5) * 0.07;
        this.addCelMesh(group, slipG, i === 3 ? stickyCol : paperCol, ownedGeos, {
          isBox: true,
          pos: [px, h * 0.98 + (i % 3) * 0.07, pz],
          rot: [0.35 - (i % 3) * 0.3, (i - 3) * 0.25, ((i % 2) ? 1 : -1) * 0.32],
          outline: 0.55,
        });
      }
      slipG.dispose();

      // Blue & yellow pushpins + crisscrossing bright red yarn web!
      const pinBlue = hexRgb('#2e7de0');
      const pinYellow = hexRgb('#f5c938');
      const pinHead = new SphereGeometry(0.068, 10, 8);
      const pins: Vec3Tuple[] = [
        [-w * 0.34, h + 0.06, d * 0.44],
        [0, h + 0.06, d * 0.44],
        [w * 0.34, h + 0.06, d * 0.44],
        [-w * 0.40, h + 0.08, -d * 0.24],
        [0.08, h + 0.18, -d * 0.30],
        [w * 0.38, h + 0.08, -d * 0.10],
        [-0.08, h + 0.16, 0.04],
      ];
      for (let i = 0; i < pins.length; i++) {
        this.addCelMesh(group, pinHead, i % 2 === 0 ? pinBlue : pinYellow, ownedGeos, {
          pos: pins[i], metallic: 0.35, outline: 0.65,
        });
      }
      pinHead.dispose();

      const yarnCol = hexRgb('#cc2229');
      const yarnInk = hexRgb('#42080a');
      const edges: readonly [number, number][] = [
        [0, 4], [0, 6], [1, 3], [1, 5], [2, 6], [2, 4], [3, 5], [4, 6], [0, 5], [3, 6],
      ];
      for (const [ai, bi] of edges) {
        const a = pins[ai];
        const b = pins[bi];
        const c = new CatmullRomCurve3([
          new Vector3(...a),
          new Vector3((a[0] + b[0]) * 0.5, Math.max(a[1], b[1]) + 0.06, (a[2] + b[2]) * 0.5),
          new Vector3(...b),
        ]);
        const tg = new TubeGeometry(c, 12, 0.022, 6, false);
        this.addCelMesh(group, tg, yarnCol, ownedGeos, { ink: yarnInk, outline: 0.55 });
        tg.dispose();
      }

      // Front pinned receipt label cards
      const addPinnedCard = (x: number, y: number, rz: number, tex: CanvasTexture, pinCol: Vec3Tuple, cw: number, ch: number) => {
        ownedTexs.push(tex);
        const cg = new PlaneGeometry(cw, ch);
        ownedGeos.push(cg);
        const cm = new MeshBasicNodeMaterial({ map: tex, side: DoubleSide, toneMapped: false });
        ownedMats.push(cm);
        const card = new Mesh(cg, cm);
        card.position.set(x, y, d * 0.5 + 0.022);
        card.rotation.z = rz;
        group.add(card);
        const pg = new SphereGeometry(0.056, 10, 8);
        this.addCelMesh(group, pg, pinCol, ownedGeos, {
          pos: [x, y + ch * 0.42, d * 0.5 + 0.052], outline: 0.6,
        });
        pg.dispose();
      };

      if (variant === 'frenzy') {
        addPinnedCard(-w * 0.31, h * 0.48, -0.06, makeCrateLabelTexture('ORDERS'), pinBlue, 0.56, 0.68);
        addPinnedCard(0.0, h * 0.46, 0.04, makeCrateLabelTexture('STOCK'), pinBlue, 0.56, 0.68);
        addPinnedCard(w * 0.31, h * 0.47, -0.05, makeCrateLabelTexture('BILLING'), pinYellow, 0.56, 0.68);
      } else if (variant === 'curb') {
        addPinnedCard(-w * 0.21, h * 0.50, -0.05, makeCrateLabelTexture('#418:', 'OPEN'), pinBlue, 0.68, 0.76);
        addPinnedCard(w * 0.21, h * 0.49, 0.06, makeCrateLabelTexture('#418:', 'REFUNDED'), hexRgb('#e04638'), 0.68, 0.76);
      } else {
        // 'yarn-pile' compact crate for Shot 09 with red yarn spools piled on top
        const ball = new SphereGeometry(0.24, 12, 10);
        this.addCelMesh(group, ball, yarnCol, ownedGeos, { ink: yarnInk, pos: [-0.26, h + 0.14, 0], outline: 0.8 });
        this.addCelMesh(group, ball, yarnCol, ownedGeos, { ink: yarnInk, pos: [0.22, h + 0.16, 0.05], outline: 0.8 });
        ball.dispose();
      }

      return { id, kind, def, group, dotAnchor: null, update: () => {}, dispose };
    }

    // 13. Hero Conflict Receipt Sheet (Shot 06!)
    if (kind === 'receipt') {
      const title = baseStr('title', 'ORDERS');
      const line1 = baseStr('line1', '#418:');
      const line2 = baseStr('line2', 'OPEN');
      const folded = baseBool('folded', false);
      const pushpin = baseBool('pin', true);
      const rw = baseNum('w', 1.15);
      const rh = baseNum('h', 1.52);

      const tex = makeReceiptCardTexture(title, line1, line2, folded);
      ownedTexs.push(tex);
      const geo = new PlaneGeometry(rw, rh, 8, 8);
      // Gentle tactile curved paper bend so it looks illustrated, not stiff
      const pa = geo.getAttribute('position');
      for (let i = 0; i < pa.count; i++) {
        const px = pa.getX(i) / rw;
        const py = pa.getY(i) / rh;
        pa.setZ(i, Math.sin(px * Math.PI) * 0.03 + Math.cos(py * Math.PI) * 0.025);
      }
      pa.needsUpdate = true;
      geo.computeVertexNormals();
      ownedGeos.push(geo);
      const mat = new MeshBasicNodeMaterial({ map: tex, side: DoubleSide, toneMapped: false });
      ownedMats.push(mat);
      group.add(new Mesh(geo, mat));

      if (pushpin) {
        const pinX = baseNum('pin-x', 0.0);
        const pinY = baseNum('pin-y', rh * 0.30);
        const pg = new SphereGeometry(0.085, 12, 10);
        const pstem = new CylinderGeometry(0.04, 0.055, 0.08, 10);
        pstem.rotateX(Math.PI / 2);
        this.addCelMesh(group, pstem, hexRgb('#2568c7'), ownedGeos, { pos: [pinX, pinY, 0.06], outline: 0.6 });
        this.addCelMesh(group, pg, hexRgb('#3685f0'), ownedGeos, { pos: [pinX, pinY, 0.11], metallic: 0.3, outline: 0.7 });
        pg.dispose(); pstem.dispose();
      }
      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const tremble = pNum(prop.params, 'tremble', 0);
          if (tremble > 0) {
            group.position.x += Math.sin(shotLocal * 47 + (folded ? 1.7 : 0)) * tremble;
            group.position.y += Math.cos(shotLocal * 53 + (folded ? 2.3 : 0)) * tremble * 0.7;
          }
        },
        dispose,
      };
    }

    // 14. Matte Charcoal Rindle Logo Tile + Spinning Brass Halo (Shot 09!)
    if (kind === 'rindle-tile') {
      const sz = baseNum('size', 1.68);
      const depth = sz * 0.24;
      const bodyGroup = new Group();
      group.add(bodyGroup);

      // Thick beveled charcoal backing block
      const backing = new BoxGeometry(sz * 0.96, sz * 0.96, depth);
      this.addCelMesh(bodyGroup, backing, hexRgb('#1a1714'), ownedGeos, {
        shade: hexRgb('#0f0d0b'), ink: hexRgb('#080706'), metallic: 0.22, rim: 0.35, isBox: true, outline: 0.85,
      });
      backing.dispose();

      // Exact geometric favicon.svg rounded front plaque
      const faceTex = makeRindleTileTexture(false);
      ownedTexs.push(faceTex);
      const faceGeo = new PlaneGeometry(sz * 1.01, sz * 1.01);
      ownedGeos.push(faceGeo);
      const faceMat = new MeshBasicNodeMaterial({ map: faceTex, transparent: true, alphaTest: 0.05, toneMapped: false });
      ownedMats.push(faceMat);
      const front = new Mesh(faceGeo, faceMat);
      front.position.z = depth * 0.5 + 0.012;
      bodyGroup.add(front);

      // Protruding glossy glowing #ff4d00 tangerine sphere dot at exact favicon coord (23.0/32, 22.3/32)!
      const dotX = (23.0 / 32.0 - 0.5) * sz;
      const dotY = (0.5 - 22.3 / 32.0) * sz;
      const dotR = (3.4 / 32.0) * sz * 1.05;
      const dotAnchor = new Group();
      dotAnchor.position.set(dotX, dotY, depth * 0.5 + 0.03);
      bodyGroup.add(dotAnchor);
      const dotGeo = new SphereGeometry(dotR, 18, 14);
      this.addCelMesh(dotAnchor, dotGeo, hexRgb('#ff4d00'), ownedGeos, {
        shade: hexRgb('#cc3800'), ink: hexRgb('#3d1200'), emissive: [0.95, 0.28, 0.0], metallic: 0.5, scale: [1, 1, 0.65], outline: 0.65,
      });
      dotGeo.dispose();

      // Gleaming spinning brass halo hovering overhead!
      const haloGroup = new Group();
      haloGroup.position.set(0, sz * 0.72, 0);
      group.add(haloGroup);
      const haloGeo = new TorusGeometry(sz * 0.38, sz * 0.062, 14, 36);
      haloGeo.rotateX(Math.PI / 2);
      this.addCelMesh(haloGroup, haloGeo, hexRgb('#f2c752'), ownedGeos, {
        shade: hexRgb('#bd8a20'), ink: hexRgb('#422b06'), emissive: [0.32, 0.22, 0.04], metallic: 0.75, rim: 0.6, outline: 0.85,
      });
      haloGeo.dispose();

      return {
        id,
        kind,
        def,
        group,
        dotAnchor,
        update: (_prop, shotLocal) => {
          bodyGroup.position.y = Math.sin(shotLocal * 2.2) * 0.07;
          haloGroup.position.y = sz * 0.74 + Math.sin(shotLocal * 2.8 + 0.7) * 0.09;
          haloGroup.rotation.y = shotLocal * 1.45;
          haloGroup.rotation.x = 0.22 + Math.sin(shotLocal * 1.7) * 0.06;
          const pulse = 1 + Math.sin(shotLocal * 4.5) * 0.06;
          dotAnchor.scale.setScalar(pulse);
        },
        dispose,
      };
    }

    // 15. Bevelled Cream Live SQL Card (Shots 10 hover, 11 macro, 12 table!)
    if (kind === 'live-card') {
      const variant = baseStr('variant', 'macro') as 'macro' | 'hover' | 'table';
      const cw = baseNum('w', variant === 'macro' ? 1.15 : variant === 'hover' ? 0.82 : 0.62);
      const ch = cw * (840 / 640);
      const cd = variant === 'macro' ? 0.07 : 0.045;

      const cardGroup = new Group();
      group.add(cardGroup);

      // Backing slab with dark-brown warm outline
      const slab = new BoxGeometry(cw * 0.95, ch * 0.96, cd);
      this.addCelMesh(cardGroup, slab, hexRgb('#f2e6cc'), ownedGeos, {
        shade: hexRgb('#cbb894'), ink: hexRgb('#2d1e12'), isBox: true, outline: 0.75,
      });
      slab.dispose();

      // Kickstand behind card (macro & table variants)
      if (variant !== 'hover') {
        const stand = new BoxGeometry(cw * 0.42, ch * 0.42, 0.04);
        this.addCelMesh(cardGroup, stand, hexRgb('#3b3936'), ownedGeos, {
          isBox: true, pos: [0, -ch * 0.26, -0.14], rot: [-0.46, 0, 0], outline: 0.55,
        });
        stand.dispose();
      }

      const lc = makeLiveCardCanvas(variant);
      ownedTexs.push(lc.tex);
      const faceGeo = new PlaneGeometry(cw, ch);
      ownedGeos.push(faceGeo);
      const faceMat = new MeshBasicNodeMaterial({ map: lc.tex, transparent: true, alphaTest: 0.05, toneMapped: false });
      ownedMats.push(faceMat);
      const front = new Mesh(faceGeo, faceMat);
      front.position.z = cd * 0.5 + 0.008;
      cardGroup.add(front);

      const dotAnchor = new Group();
      const dx = variant === 'macro' ? cw * 0.28 : cw * 0.31;
      const dy = variant === 'macro' ? -ch * 0.355 : -ch * 0.355;
      dotAnchor.position.set(dx, dy, cd * 0.5 + 0.032);
      cardGroup.add(dotAnchor);

      if (variant === 'macro') {
        const dotGeo = new SphereGeometry(cw * 0.095, 22, 16);
        this.addCelMesh(dotAnchor, dotGeo, hexRgb('#ff4d00'), ownedGeos, {
          shade: hexRgb('#cf3800'), ink: hexRgb('#3d1200'), emissive: [0.85, 0.24, 0.0], metallic: 0.72, rim: 0.55,
          scale: [1, 1, 0.72], outline: 0.7,
        });
        dotGeo.dispose();
      }

      // Rotating glowing tangerine segmented orbit ring for Shot 10 ('hover')!
      let orbitRing: Group | null = null;
      if (variant === 'hover') {
        orbitRing = new Group();
        group.add(orbitRing);
        const rOuter = ch * 0.62;
        const rMat = new MeshBasicNodeMaterial({
          color: new Color(0xff7417),
          side: DoubleSide,
          transparent: true,
          opacity: 0.92,
          toneMapped: false,
        });
        ownedMats.push(rMat);
        for (let i = 0; i < 3; i++) {
          const rg = new RingGeometry(rOuter - 0.045, rOuter, 24, 1, i * ((Math.PI * 2) / 3) + 0.16, (Math.PI * 2) / 3 - 0.38);
          ownedGeos.push(rg);
          orbitRing.add(new Mesh(rg, rMat));
        }
        const spMat = new MeshBasicNodeMaterial({
          map: this.sharedSparkleTex,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        });
        ownedMats.push(spMat);
        const sg = new PlaneGeometry(0.22, 0.22);
        ownedGeos.push(sg);
        for (let i = 0; i < 3; i++) {
          const a = i * ((Math.PI * 2) / 3);
          const sm = new Mesh(sg, spMat);
          sm.position.set(Math.cos(a) * rOuter, Math.sin(a) * rOuter, 0.03);
          orbitRing.add(sm);
        }
      }

      let lastSig = '';
      return {
        id,
        kind,
        def,
        group,
        dotAnchor,
        update: (prop, shotLocal) => {
          const updated = pNum(prop.params, 'updated', 1);
          const pulse = 0.5 + 0.5 * Math.sin(shotLocal * 4.4);
          const pq = Math.round(pulse * 12) / 12;
          const uq = updated >= 0.45 ? 1 : 0;
          const sig = `${uq}|${pq}`;
          if (sig !== lastSig) {
            lastSig = sig;
            lc.draw(updated, pulse);
          }
          if (variant === 'macro') {
            dotAnchor.scale.setScalar(1 + pulse * 0.08);
          }
          if (orbitRing) {
            orbitRing.rotation.z = -shotLocal * 1.15;
            cardGroup.position.y = Math.sin(shotLocal * 3.0) * 0.05;
          }
        },
        dispose,
      };
    }

    // 16. Comic SFX Callout Plaque (DING!, ?!, BOING!)
    if (kind === 'comic-text') {
      const text = baseStr('text', 'DING!');
      const fill = baseStr('fill', '#ffe88c');
      const stroke = baseStr('stroke', '#473014');
      const accent = baseStr('accent', '#f0b840');
      const tex = makeComicTextTexture(text, fill, stroke, accent);
      ownedTexs.push(tex);
      const w = baseNum('w', 1.35);
      const h = baseNum('h', 0.58);
      const geo = new PlaneGeometry(w, h);
      ownedGeos.push(geo);
      const mat = new MeshBasicNodeMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      });
      ownedMats.push(mat);
      const mesh = new Mesh(geo, mat);
      mesh.renderOrder = 10;
      group.add(mesh);

      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const bounce = pNum(prop.params, 'bounce', 0.14);
          const freq = pNum(prop.params, 'freq', 12);
          const s = 1 + Math.sin(shotLocal * freq) * bounce;
          mesh.scale.set(s, s, 1);
          mat.opacity = prop.opacity;
        },
        dispose,
      };
    }

    // 17. Curved Dashed Comic Arc Trajectory (Shot 10 flying timer!)
    if (kind === 'dashed-arc') {
      const mat = new MeshBasicNodeMaterial({ color: new Color(0x523b21), side: DoubleSide, toneMapped: false });
      ownedMats.push(mat);
      const dashGeo = new BoxGeometry(0.18, 0.032, 0.02);
      ownedGeos.push(dashGeo);
      const span = baseNum('span', 2.2);
      const height = baseNum('height', 0.85);
      for (const lineOff of [0, -0.14]) {
        for (let i = 0; i < 8; i++) {
          const u = (i + 0.5) / 8;
          const x = u * span;
          const y = Math.sin(u * Math.PI * 0.86) * (height + lineOff);
          const dx = span / 8;
          const dy = Math.cos(u * Math.PI * 0.86) * Math.PI * 0.86 * (height + lineOff) / 8;
          const d = new Mesh(dashGeo, mat);
          d.position.set(x, y, 0);
          d.rotation.z = Math.atan2(dy, dx);
          group.add(d);
        }
      }
      return { id, kind, def, group, dotAnchor: null, update: () => {}, dispose };
    }

    // 18. Café Table, Café Chair, Espresso Cup + Steam Ribbon (Shots 11 & 12!)
    if (kind === 'cafe-table') {
      const r = baseNum('r', 0.86);
      const h = baseNum('h', 0.86);
      const woodTop = hexRgb('#9e7246');
      const woodShade = hexRgb('#734e2a');
      const woodInk = hexRgb('#2b1a0b');
      const topG = new CylinderGeometry(r, r, 0.10, 28);
      this.addCelMesh(group, topG, woodTop, ownedGeos, { shade: woodShade, ink: woodInk, pos: [0, h - 0.05, 0], outline: 0.85 });
      topG.dispose();
      const postG = new CylinderGeometry(0.08, 0.10, h - 0.12, 14);
      this.addCelMesh(group, postG, woodShade, ownedGeos, { ink: woodInk, pos: [0, (h - 0.12) * 0.5, 0], outline: 0.7 });
      postG.dispose();
      const footG = new BoxGeometry(0.76, 0.08, 0.14);
      this.addCelMesh(group, footG, woodShade, ownedGeos, { isBox: true, ink: woodInk, pos: [0, 0.04, 0], outline: 0.65 });
      this.addCelMesh(group, footG, woodShade, ownedGeos, { isBox: true, ink: woodInk, pos: [0, 0.04, 0], rot: [0, Math.PI / 2, 0], outline: 0.65 });
      footG.dispose();
      return { id, kind, def, group, dotAnchor: null, update: () => {}, dispose };
    }

    if (kind === 'cafe-chair') {
      const wood = hexRgb('#d6bc92');
      const woodShade = hexRgb('#ad9268');
      const woodInk = hexRgb('#3b2c18');
      const seat = new BoxGeometry(0.76, 0.09, 0.72);
      this.addCelMesh(group, seat, wood, ownedGeos, { isBox: true, shade: woodShade, ink: woodInk, pos: [0, 0.52, 0] });
      seat.dispose();
      const leg = new BoxGeometry(0.08, 0.52, 0.08);
      for (const sx of [-0.30, 0.30]) {
        for (const sz of [-0.28, 0.28]) {
          this.addCelMesh(group, leg, woodShade, ownedGeos, { isBox: true, ink: woodInk, pos: [sx, 0.26, sz], outline: 0.6 });
        }
      }
      leg.dispose();
      const post = new BoxGeometry(0.08, 0.72, 0.08);
      for (const sx of [-0.30, 0.30]) {
        this.addCelMesh(group, post, woodShade, ownedGeos, { isBox: true, ink: woodInk, pos: [sx, 0.88, -0.30], rot: [-0.08, 0, 0], outline: 0.6 });
      }
      post.dispose();
      const back = new BoxGeometry(0.74, 0.38, 0.07);
      this.addCelMesh(group, back, wood, ownedGeos, { isBox: true, shade: woodShade, ink: woodInk, pos: [0, 1.06, -0.32], rot: [-0.08, 0, 0], outline: 0.7 });
      back.dispose();
      return { id, kind, def, group, dotAnchor: null, update: () => {}, dispose };
    }

    if (kind === 'espresso') {
      const showSaucer = baseBool('saucer', true);
      const showSteam = baseBool('steam', true);
      const cupOnly = baseBool('saucer-only', false);
      const white = hexRgb('#faf7f0');
      const whiteShade = hexRgb('#dcd5c8');
      const ink = hexRgb('#241d17');
      if (showSaucer) {
        const sGeo = new CylinderGeometry(0.32, 0.20, 0.045, 24);
        this.addCelMesh(group, sGeo, white, ownedGeos, { shade: whiteShade, ink, pos: [0, 0.022, 0], outline: 0.7 });
        sGeo.dispose();
      }
      if (!cupOnly) {
        const cupG = new CylinderGeometry(0.19, 0.125, 0.24, 24);
        this.addCelMesh(group, cupG, white, ownedGeos, { shade: whiteShade, ink, pos: [0, 0.16, 0], rim: 0.3, outline: 0.75 });
        cupG.dispose();
        const cofG = new CylinderGeometry(0.162, 0.162, 0.02, 20);
        this.addCelMesh(group, cofG, hexRgb('#3b2314'), ownedGeos, { ink, metallic: 0.45, pos: [0, 0.274, 0], outline: 0.3 });
        cofG.dispose();
        const handleG = new TorusGeometry(0.085, 0.026, 8, 18, Math.PI * 1.25);
        this.addCelMesh(group, handleG, white, ownedGeos, {
          shade: whiteShade, ink, pos: [-0.18, 0.17, 0], rot: [0, 0, Math.PI * 0.38], outline: 0.55,
        });
        handleG.dispose();
      }
      let steamMesh: Mesh | null = null;
      if (showSteam && !cupOnly) {
        const sg = new PlaneGeometry(0.38, 0.78);
        ownedGeos.push(sg);
        const sm = new MeshBasicNodeMaterial({
          map: this.sharedSteamTex,
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
          toneMapped: false,
        });
        ownedMats.push(sm);
        steamMesh = new Mesh(sg, sm);
        steamMesh.position.set(0.0, 0.66, 0);
        steamMesh.renderOrder = 6;
        group.add(steamMesh);
      }
      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (_prop, shotLocal) => {
          if (steamMesh) {
            steamMesh.position.y = 0.65 + Math.sin(shotLocal * 1.8) * 0.05;
            steamMesh.rotation.z = Math.sin(shotLocal * 1.6) * 0.10;
            steamMesh.scale.set(1 + Math.sin(shotLocal * 2.1) * 0.08, 1 + Math.cos(shotLocal * 1.7) * 0.07, 1);
          }
        },
        dispose,
      };
    }

    // 19. Stylized Puffy White Cel-Shaded Steam / Exhaust Clouds (Shots 02, 04, 07!)
    if (kind === 'steam-puff') {
      const count = Math.round(baseNum('count', 5));
      const tint = baseVec('color', hexRgb('#f2f7fc'));
      const shade = baseVec('shade', hexRgb('#c5d8eb'));
      const ink = hexRgb('#2a3e54');
      const puffs: { m: Group; seed: number }[] = [];
      const sg = new SphereGeometry(0.24, 12, 10);
      for (let i = 0; i < count; i++) {
        const pg = new Group();
        this.addCelMesh(pg, sg, tint, ownedGeos, { shade, ink, outline: 0.85, castShadow: false });
        group.add(pg);
        puffs.push({ m: pg, seed: i });
      }
      sg.dispose();
      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const rise = pNum(prop.params, 'rise', 0.9);
          const spread = pNum(prop.params, 'spread', 0.45);
          const speed = pNum(prop.params, 'speed', 1.4);
          const dirX = pNum(prop.params, 'dir-x', 0);
          for (let i = 0; i < puffs.length; i++) {
            const p = puffs[i];
            const u = (shotLocal * speed + i / puffs.length) % 1;
            const s = Math.sin(u * Math.PI) * (0.65 + (i % 3) * 0.35) * prop.opacity;
            p.m.visible = s > 0.04;
            p.m.scale.setScalar(Math.max(0.01, s));
            p.m.position.set(
              dirX * u * spread * 3.0 + Math.sin(i * 2.3 + u * 4) * spread * 0.5,
              u * rise,
              Math.cos(i * 1.9 + u * 3) * spread * 0.35,
            );
          }
        },
        dispose,
      };
    }

    // 20. Drifting Golden 4-Point Star Sparkle Field (Shots 08, 09, 10!)
    if (kind === 'sparkle-field') {
      const count = Math.round(baseNum('count', 22));
      const radius = baseNum('radius', 3.0);
      const height = baseNum('height', 12.0);
      const baseSize = baseNum('size', 0.24);
      const sg = new PlaneGeometry(baseSize, baseSize);
      ownedGeos.push(sg);
      const sm = new MeshBasicNodeMaterial({
        map: this.sharedSparkleTex,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      });
      ownedMats.push(sm);
      const stars: { mesh: Mesh; x: number; y0: number; z: number; phase: number; sz: number }[] = [];
      for (let i = 0; i < count; i++) {
        const a = i * 2.39996;
        const rr = Math.sqrt((i + 0.5) / count) * radius;
        const mesh = new Mesh(sg, sm);
        mesh.renderOrder = 8;
        group.add(mesh);
        stars.push({
          mesh,
          x: Math.cos(a) * rr,
          y0: ((i * 0.618033) % 1) * height,
          z: Math.sin(a) * rr * 0.5,
          phase: i * 1.37,
          sz: 0.55 + ((i * 17) % 10) * 0.09,
        });
      }
      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const fall = pNum(prop.params, 'fall', 0.65);
          for (const st of stars) {
            const y = ((st.y0 - shotLocal * fall) % height + height) % height;
            const tw = 0.5 + 0.5 * Math.sin(shotLocal * 4.2 + st.phase);
            st.mesh.position.set(st.x + Math.sin(shotLocal * 1.1 + st.phase) * 0.16, y, st.z);
            st.mesh.scale.setScalar(st.sz * (0.45 + tw * 0.75) * prop.opacity);
          }
        },
        dispose,
      };
    }

    // 21. Tumbling Loose Receipt Papers & Crumpled Paper Balls (Shots 01, 05, 06, 07, 10!)
    if (kind === 'paper-flock') {
      const mode = baseStr('mode', 'tumble');
      const count = Math.round(baseNum('count', 14));
      const spanX = baseNum('span-x', 6.5);
      const spanY = baseNum('span-y', 3.4);
      const spanZ = baseNum('span-z', 2.4);
      const papers: { g: Group; x0: number; y0: number; z0: number; p: number; spd: number }[] = [];

      const sheetGeo = new PlaneGeometry(0.32, 0.42, 4, 2);
      const pa = sheetGeo.getAttribute('position');
      for (let i = 0; i < pa.count; i++) {
        pa.setZ(i, Math.sin(pa.getX(i) * 8.0) * 0.045);
      }
      pa.needsUpdate = true;
      sheetGeo.computeVertexNormals();
      const ballGeo = new SphereGeometry(0.14, 7, 6);

      const creamMat = new MeshBasicNodeMaterial({ map: this.sharedReceiptTex, side: DoubleSide, toneMapped: false });
      const yellowMat = new MeshBasicNodeMaterial({ color: new Color(0xf5e28c), side: DoubleSide, toneMapped: false });
      ownedMats.push(creamMat, yellowMat);
      ownedGeos.push(sheetGeo);

      for (let i = 0; i < count; i++) {
        const pg = new Group();
        if (mode === 'balls') {
          this.addCelMesh(pg, ballGeo, hexRgb('#f6ecd6'), ownedGeos, {
            scale: [1.1, 0.85, 0.95], outline: 0.75,
          });
        } else {
          pg.add(new Mesh(sheetGeo, i % 3 === 1 ? yellowMat : creamMat));
        }
        group.add(pg);
        const hx = (((i * 73) % 100) / 100 - 0.5) * spanX;
        const hy = (((i * 41) % 100) / 100) * spanY;
        const hz = (((i * 29) % 100) / 100 - 0.5) * spanZ;
        papers.push({ g: pg, x0: hx, y0: hy, z0: hz, p: i * 1.7, spd: 0.7 + (i % 4) * 0.28 });
      }
      ballGeo.dispose();

      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          if (mode === 'balls') {
            for (const item of papers) {
              item.g.position.set(item.x0, 0.11, item.z0);
              item.g.rotation.set(item.p, item.p * 0.7, 0);
            }
            return;
          }
          const windX = pNum(prop.params, 'wind-x', 1.4);
          const swirl = pNum(prop.params, 'swirl', 0.55);
          for (const item of papers) {
            const x = ((item.x0 + shotLocal * windX * item.spd + spanX * 0.5) % spanX + spanX) % spanX - spanX * 0.5;
            const y = item.y0 + Math.sin(shotLocal * 2.4 * item.spd + item.p) * swirl;
            const z = item.z0 + Math.cos(shotLocal * 1.9 * item.spd + item.p) * swirl * 0.5;
            item.g.position.set(x, Math.max(0.08, y), z);
            item.g.rotation.set(
              shotLocal * 2.6 * item.spd + item.p,
              shotLocal * 1.8 * item.spd,
              shotLocal * 3.1 * item.spd + item.p * 0.5,
            );
          }
        },
        dispose,
      };
    }

    // 22. Glossy Cyan Cartoon Sweat Drops (Shots 02, 04, 05!)
    if (kind === 'sweat-drops') {
      const count = Math.round(baseNum('count', 4));
      const dropGeo = new ConeGeometry(0.055, 0.17, 10);
      const tipGeo = new SphereGeometry(0.055, 10, 8);
      const col = hexRgb('#7be8ff');
      const shade = hexRgb('#30b4d9');
      const ink = hexRgb('#0f4052');
      const drops: { g: Group; side: number; ang: number; ph: number }[] = [];
      for (let i = 0; i < count; i++) {
        const dg = new Group();
        this.addCelMesh(dg, dropGeo, col, ownedGeos, { shade, ink, metallic: 0.65, pos: [0, 0.08, 0], outline: 0.7, castShadow: false });
        this.addCelMesh(dg, tipGeo, col, ownedGeos, { shade, ink, metallic: 0.65, pos: [0, 0, 0], outline: 0.7, castShadow: false });
        group.add(dg);
        const side = i % 2 === 0 ? -1 : 1;
        const ang = 0.25 + Math.floor(i / 2) * 0.42;
        drops.push({ g: dg, side, ang, ph: (i * 0.27) % 1 });
      }
      dropGeo.dispose(); tipGeo.dispose();
      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const dist = pNum(prop.params, 'dist', 0.85);
          const speed = pNum(prop.params, 'speed', 2.2);
          for (const d of drops) {
            const u = (shotLocal * speed + d.ph) % 1;
            const r = 0.42 + u * dist;
            d.g.position.set(d.side * Math.cos(d.ang) * r, Math.sin(d.ang) * r - u * u * 0.28, 0.05);
            // Pointy cone tip trails back toward Tick's head; round bulb leads outward!
            d.g.rotation.z = d.side * (Math.PI * 0.5 - d.ang + u * 0.25);
            const s = Math.sin(u * Math.PI) * 1.15 * prop.opacity;
            d.g.visible = s > 0.05;
            d.g.scale.setScalar(Math.max(0.01, s));
          }
        },
        dispose,
      };
    }

    // 23. Animated Boxy Workshop Toy Car (Mint in Shot 07, Peach in Shot 03!)
    if (kind === 'toy-car') {
      const bodyCol = baseVec('color', hexRgb('#7fd4c4'));
      const bodyShade = deriveShadeColor(bodyCol);
      const bodyInk = deriveInkColor(bodyCol);
      const cabCol = hexRgb('#fff0db');
      const glassCol = hexRgb('#95d9ca');
      const tireCol = hexRgb('#252a36');
      const white = hexRgb('#fffaf0');
      const redGlow = hexRgb('#f23d35');

      const chas = new BoxGeometry(2.85, 0.66, 1.54);
      this.addCelMesh(group, chas, bodyCol, ownedGeos, {
        isBox: true, shade: bodyShade, ink: bodyInk, metallic: 0.22, rim: 0.35, pos: [0, 0.60, 0], outline: 0.9,
      });
      chas.dispose();
      const cab = new BoxGeometry(1.58, 0.76, 1.36);
      this.addCelMesh(group, cab, cabCol, ownedGeos, { isBox: true, pos: [-0.14, 1.28, 0], outline: 0.85 });
      cab.dispose();
      const winF = new BoxGeometry(0.10, 0.54, 1.10);
      this.addCelMesh(group, winF, glassCol, ownedGeos, { isBox: true, metallic: 0.35, pos: [0.64, 1.30, 0], rot: [0, 0, -0.10], outline: 0.5 });
      this.addCelMesh(group, winF, glassCol, ownedGeos, { isBox: true, metallic: 0.35, pos: [-0.92, 1.30, 0], rot: [0, 0, 0.08], outline: 0.5 });
      winF.dispose();
      const winS = new BoxGeometry(1.16, 0.50, 1.40);
      this.addCelMesh(group, winS, glassCol, ownedGeos, { isBox: true, metallic: 0.35, pos: [-0.14, 1.31, 0], outline: 0.5 });
      winS.dispose();
      const bump = new BoxGeometry(0.18, 0.16, 1.48);
      this.addCelMesh(group, bump, white, ownedGeos, { isBox: true, pos: [1.44, 0.42, 0], outline: 0.6 });
      this.addCelMesh(group, bump, white, ownedGeos, { isBox: true, pos: [-1.44, 0.42, 0], outline: 0.6 });
      bump.dispose();
      const lightG = new BoxGeometry(0.10, 0.24, 0.22);
      for (const sz of [-0.46, 0.46]) {
        this.addCelMesh(group, lightG, hexRgb('#fff4bf'), ownedGeos, { isBox: true, emissive: [0.7, 0.65, 0.35], pos: [1.44, 0.66, sz], outline: 0.45 });
        this.addCelMesh(group, lightG, redGlow, ownedGeos, { isBox: true, emissive: [0.95, 0.18, 0.14], pos: [-1.44, 0.68, sz], outline: 0.45 });
      }
      lightG.dispose();

      const wheels: Group[] = [];
      const tGeo = new CylinderGeometry(0.32, 0.32, 0.24, 14);
      tGeo.rotateX(Math.PI / 2);
      const hGeo = new CylinderGeometry(0.14, 0.14, 0.27, 10);
      hGeo.rotateX(Math.PI / 2);
      for (const sx of [-0.88, 0.88]) {
        for (const sz of [-0.74, 0.74]) {
          const wg = new Group();
          wg.position.set(sx, 0.32, sz);
          this.addCelMesh(wg, tGeo, tireCol, ownedGeos, { outline: 0.75 });
          this.addCelMesh(wg, hGeo, white, ownedGeos, { outline: 0 });
          group.add(wg);
          wheels.push(wg);
        }
      }
      tGeo.dispose(); hGeo.dispose();

      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const spin = pNum(prop.params, 'wheel-spin', 0);
          const bounce = pNum(prop.params, 'bounce', 0);
          for (const w of wheels) w.rotation.z = -shotLocal * spin;
          if (bounce > 0) group.position.y += Math.abs(Math.sin(shotLocal * 22)) * bounce;
        },
        dispose,
      };
    }

    // 24. Rattling Storefront Signboard with Comic Shake Ticks (Shot 12!)
    if (kind === 'rattle-sign') {
      const label = baseStr('text', 'ORDERS');
      const sw = baseNum('w', 2.45);
      const sh = baseNum('h', 1.02);
      const tex = makeRattleSignTexture(label);
      ownedTexs.push(tex);
      const geo = new PlaneGeometry(sw, sh);
      ownedGeos.push(geo);
      const mat = new MeshBasicNodeMaterial({ map: tex, transparent: true, side: DoubleSide, toneMapped: false });
      ownedMats.push(mat);
      const mesh = new Mesh(geo, mat);
      group.add(mesh);
      const phase = baseNum('phase', 0);
      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const rattle = pNum(prop.params, 'rattle', 0.06);
          mesh.rotation.z = Math.sin(shotLocal * 15 + phase) * rattle;
          mesh.position.y = Math.cos(shotLocal * 21 + phase) * rattle * 0.28;
        },
        dispose,
      };
    }

    // 25. Close-up Brass Mitten + Ribbed Accordion Hose Arm (Shots 06 & 11!)
    if (kind === 'mitten-arm') {
      const side = baseNum('side', -1); // -1 = left of screen, +1 = right of screen
      const hose = hexRgb('#353c4f');
      const hoseInk = hexRgb('#12151e');
      const brass = hexRgb('#d4a84b');
      const brassShade = hexRgb('#9e7423');
      const brassInk = hexRgb('#362409');

      // 8 ribbed accordion rings receding along -X * (-side)
      const ringG = new TorusGeometry(0.145, 0.055, 8, 16);
      ringG.rotateY(Math.PI / 2);
      for (let i = 0; i < 8; i++) {
        this.addCelMesh(group, ringG, hose, ownedGeos, {
          ink: hoseInk, pos: [side * (0.28 + i * 0.095), -i * 0.015, -i * 0.02], outline: 0.65,
        });
      }
      ringG.dispose();
      // Brass wrist cuff
      const cuffG = new CylinderGeometry(0.18, 0.17, 0.13, 16);
      cuffG.rotateZ(Math.PI / 2);
      this.addCelMesh(group, cuffG, brass, ownedGeos, { shade: brassShade, ink: brassInk, metallic: 0.55, pos: [side * 0.18, 0, 0], outline: 0.75 });
      cuffG.dispose();
      // Chunky rounded brass mitten palm + thumb
      const palmG = new SphereGeometry(0.22, 16, 12);
      this.addCelMesh(group, palmG, brass, ownedGeos, {
        shade: brassShade, ink: brassInk, metallic: 0.55, rim: 0.4,
        pos: [0, 0, 0], scale: [1.18, 0.78, 0.94], outline: 0.85,
      });
      this.addCelMesh(group, palmG, brass, ownedGeos, {
        shade: brassShade, ink: brassInk, metallic: 0.55,
        pos: [-side * 0.04, 0.11, 0.14], scale: [0.68, 0.44, 0.48], rot: [0, 0, -side * 0.35], outline: 0.75,
      });
      palmG.dispose();

      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const tremble = pNum(prop.params, 'tremble', 0);
          if (tremble > 0) {
            group.position.x += Math.sin(shotLocal * 47 + (side > 0 ? 1.7 : 0)) * tremble;
            group.position.y += Math.cos(shotLocal * 53 + (side > 0 ? 2.3 : 0)) * tremble * 0.7;
          }
        },
        dispose,
      };
    }

    // 26. Warm Streetlamp Soft Radial Glow Halo (Act 1 atmospheric lamps — zero hard triangle edges!)
    if (kind === 'lamp-halo') {
      const r = baseNum('r', 1.8);
      const h = baseNum('h', 2.6);
      const tex = makeSoftHaloTexture();
      ownedTexs.push(tex);
      const geo = new PlaneGeometry(r * 2.2, h * 1.2);
      ownedGeos.push(geo);
      const mat = new MeshBasicNodeMaterial({
        map: tex,
        transparent: true,
        opacity: baseNum('opacity', 0.45),
        blending: AdditiveBlending,
        side: DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      ownedMats.push(mat);
      const m1 = new Mesh(geo, mat);
      m1.position.y = -h * 0.42;
      const m2 = new Mesh(geo, mat);
      m2.position.y = -h * 0.42;
      m2.rotation.y = Math.PI * 0.5;
      group.add(m1, m2);
      return { id, kind, def, group, dotAnchor: null, update: () => {}, dispose };
    }

    // 27. The notes Tick has saved, carried in a leaning stack that grows all day
    if (kind === 'note-stack') {
      const max = Math.round(baseNum('max', 44));
      const colors = [hexRgb('#f7eed8'), hexRgb('#f5e28c'), hexRgb('#fbf8ef'), hexRgb('#f4c9bd')];
      const slab = new BoxGeometry(0.46, 0.034, 0.34);
      const sheets: Group[] = [];
      for (let i = 0; i < max; i++) {
        const g = new Group();
        this.addCelMesh(g, slab, colors[(i * 7) % colors.length], ownedGeos, { isBox: true, outline: 0.4, castShadow: i % 3 === 0 });
        group.add(g);
        sheets.push(g);
      }
      slab.dispose();
      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const count = pNum(prop.params, 'count', 6);
          const sway = pNum(prop.params, 'sway', 0.06);
          for (let i = 0; i < sheets.length; i++) {
            const g = sheets[i];
            const in_ = Math.max(0, Math.min(1, count - i));
            g.visible = in_ > 0.01;
            if (!g.visible) continue;
            const up = i / max;
            const lean = Math.sin(shotLocal * 7.4 + i * 0.12) * sway * up * (0.4 + up * 2);
            // The newest sheet drops onto the pile.
            g.position.set(
              Math.sin(i * 91.7) * 0.045 + lean,
              i * 0.037 + (1 - in_) * 0.5,
              Math.cos(i * 53.3) * 0.035 + lean * 0.4,
            );
            g.rotation.set(0, Math.sin(i * 37.1) * 0.32, -lean * 0.7);
          }
        },
        dispose,
      };
    }

    // 28. Notes torn loose and circling: the day's paperwork as weather
    if (kind === 'note-storm') {
      const count = Math.round(baseNum('count', 120));
      const sheetGeo = new PlaneGeometry(0.3, 0.4, 3, 1);
      const pa = sheetGeo.getAttribute('position');
      for (let i = 0; i < pa.count; i++) pa.setZ(i, Math.sin(pa.getX(i) * 9) * 0.04);
      pa.needsUpdate = true;
      ownedGeos.push(sheetGeo);
      const mats = [
        new MeshBasicNodeMaterial({ map: this.sharedReceiptTex, side: DoubleSide, toneMapped: false }),
        new MeshBasicNodeMaterial({ color: new Color(0xf5e28c), side: DoubleSide, toneMapped: false }),
        new MeshBasicNodeMaterial({ color: new Color(0xf2b4a6), side: DoubleSide, toneMapped: false }),
      ];
      ownedMats.push(...mats);
      const hash = (i: number, k: number) => {
        const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
        return v - Math.floor(v);
      };
      const sheets = Array.from({ length: count }, (_, i) => {
        const m = new Mesh(sheetGeo, mats[i % 7 === 3 ? 2 : i % 3 === 1 ? 1 : 0]);
        group.add(m);
        return { m, a: hash(i, 1) * Math.PI * 2, r: hash(i, 2), y: hash(i, 3), v: 0.6 + hash(i, 4) * 0.8, tilt: hash(i, 5) * 6 };
      });
      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop, shotLocal) => {
          const radius = pNum(prop.params, 'radius', 2.6);
          const inner = pNum(prop.params, 'inner', 1.15); // keeps the middle clear, so Tick reads
          const height = pNum(prop.params, 'height', 3.6);
          const spin = pNum(prop.params, 'spin', 2.2); // radians/s, integrated by the track given as `turn`
          const turn = pNum(prop.params, 'turn', spin * shotLocal);
          const amount = pNum(prop.params, 'amount', 1);
          const shown = Math.round(count * Math.max(0, Math.min(1, amount)));
          for (let i = 0; i < sheets.length; i++) {
            const p = sheets[i];
            p.m.visible = i < shown;
            if (!p.m.visible) continue;
            const a = p.a + turn * p.v;
            const r = inner + p.r * radius;
            const y = ((p.y * height + shotLocal * 0.5 * p.v) % height + height) % height;
            p.m.position.set(Math.cos(a) * r, y + Math.sin(shotLocal * 3 * p.v + p.tilt) * 0.12, Math.sin(a) * r * 0.8);
            p.m.rotation.set(shotLocal * 3.2 * p.v + p.tilt, -a, shotLocal * 2.1 + p.tilt);
          }
        },
        dispose,
      };
    }

    // 29. One card of a hand-kept ranking: its place, what it is, what it's worth
    if (kind === 'rank-card') {
      const cw = 768;
      const ch = 160;
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d')!;
      const tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = 4;
      ownedTexs.push(tex);
      const w = baseNum('w', 2.2);
      const geo = new PlaneGeometry(w, (w * ch) / cw);
      ownedGeos.push(geo);
      const mat = new MeshBasicNodeMaterial({ map: tex, side: DoubleSide, toneMapped: false });
      ownedMats.push(mat);
      group.add(new Mesh(geo, mat));
      const pin = new SphereGeometry(0.06, 10, 8);
      this.addCelMesh(group, pin, hexRgb('#3685f0'), ownedGeos, { pos: [-w * 0.47, (w * ch) / cw * 0.38, 0.05], outline: 0.6 });
      pin.dispose();
      let lastSig = '';
      return {
        id,
        kind,
        def,
        group,
        dotAnchor: null,
        update: (prop) => {
          const rank = pStr(prop.params, 'rank', '?');
          const name = pStr(prop.params, 'name', '#418');
          const value = pStr(prop.params, 'value', '$0');
          const state = pStr(prop.params, 'state', 'ok'); // 'ok' | 'wrong'
          const sig = `${rank}|${name}|${value}|${state}`;
          if (sig === lastSig) return;
          lastSig = sig;
          const wrong = state === 'wrong';
          ctx.fillStyle = wrong ? '#f6cfc6' : '#fbf5e6';
          ctx.fillRect(0, 0, cw, ch);
          ctx.strokeStyle = wrong ? '#9e1b20' : '#33271a';
          ctx.lineWidth = 14;
          ctx.strokeRect(7, 7, cw - 14, ch - 14);
          ctx.fillStyle = wrong ? '#c9262b' : '#33271a';
          ctx.beginPath();
          ctx.arc(98, ch * 0.5, 52, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fffaf0';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '900 70px "Avenir Next", ui-rounded, system-ui, sans-serif';
          ctx.fillText(rank, 98, ch * 0.52);
          ctx.fillStyle = '#241910';
          ctx.textAlign = 'left';
          ctx.font = '900 76px "Avenir Next", ui-rounded, system-ui, sans-serif';
          ctx.fillText(name, 185, ch * 0.52);
          ctx.textAlign = 'right';
          ctx.fillStyle = wrong ? '#9e1b20' : '#241910';
          ctx.font = '800 72px "Menlo", ui-monospace, monospace';
          ctx.fillText(value, cw - 44, ch * 0.52);
          tex.needsUpdate = true;
        },
        dispose,
      };
    }

    return { id, kind, def, group, dotAnchor: null, update: () => {}, dispose };
  }

  /** Applies dynamic atmosphere uniforms to both the sky dome and shared cel shader rig. */
  applyAtmosphere(atm: EvaluatedAtmosphere, camPos: Vector3, signMaterials: readonly MeshBasicNodeMaterial[] = []): void {
    this.skyDome.position.copy(camPos);
    this.skyTopU.value.setRGB(atm.skyTop[0], atm.skyTop[1], atm.skyTop[2], SRGBColorSpace);
    this.skyBottomU.value.setRGB(atm.skyBottom[0], atm.skyBottom[1], atm.skyBottom[2], SRGBColorSpace);
    this.sunColorU.value.setRGB(atm.sunColor[0], atm.sunColor[1], atm.sunColor[2], SRGBColorSpace);
    this.sunDirU.value.set(
      atm.sunPos[0] - camPos.x,
      atm.sunPos[1] - camPos.y,
      atm.sunPos[2] - camPos.z,
    ).normalize();
    this.sunGlowU.value = atm.sunGlow;

    this.rig.keyDir.value.set(atm.keyDir[0], atm.keyDir[1], atm.keyDir[2]).normalize();
    this.rig.lightTint.value.setRGB(atm.lightTint[0], atm.lightTint[1], atm.lightTint[2], SRGBColorSpace);
    this.rig.shadeTint.value.setRGB(atm.shadeTint[0], atm.shadeTint[1], atm.shadeTint[2], SRGBColorSpace);
    this.rig.ambientLift.value = atm.ambientLift;

    this.rig.fogColor.value.setRGB(atm.fogColor[0], atm.fogColor[1], atm.fogColor[2], SRGBColorSpace);
    this.rig.fogNear.value = atm.fogNear;
    this.rig.fogFar.value = atm.fogFar;
    this.rig.fogStrength.value = atm.fogStrength;

    for (const sm of signMaterials) {
      sm.color.setRGB(atm.lightTint[0], atm.lightTint[1], atm.lightTint[2], SRGBColorSpace);
    }
  }

  /** Resets shared cel material rig lighting uniforms back to default gameplay studio light. */
  resetAtmosphere(signMaterials: readonly MeshBasicNodeMaterial[] = []): void {
    this.rig.keyDir.value.set(-0.46, 0.76, 0.56);
    this.rig.lightTint.value.setRGB(1, 1, 1);
    this.rig.shadeTint.value.setRGB(1, 1, 1);
    this.rig.ambientLift.value = 0.0;
    this.rig.fogStrength.value = 0.0;
    for (const sm of signMaterials) {
      sm.color.setRGB(1, 1, 1);
    }
  }

  private applyActorPose(vis: StageActorVisual, act: EvaluatedActor, shotLocal: number): void {
    vis.root.visible = act.visible;
    if (!act.visible) return;

    vis.root.position.set(
      act.pos[0] + act.vibrateOffset[0],
      act.pos[1] + act.vibrateOffset[1],
      act.pos[2] + act.vibrateOffset[2],
    );
    vis.root.rotation.set(0, act.yawRad, 0);
    vis.root.scale.setScalar(act.scale);

    const sy = Math.max(0.55, Math.min(1.45, act.squashY));
    const sxz = 1 / Math.sqrt(sy);
    vis.animRoot.position.set(0, vis.groundOffsetY + act.bobOffsetY, 0);
    vis.animRoot.rotation.set(act.rotRad[0], act.rotRad[1], act.rotRad[2] + act.waddleRollRad);
    vis.animRoot.scale.set(sxz, sy, sxz);

    const hidden = new Set(act.hideJoints);
    const namedPose = act.pose ? vis.blueprint.poses.get(act.pose) ?? null : null;
    const isMoving = Math.abs(act.gaitSpeed) > 0.02;
    const deg2rad = Math.PI / 180;

    for (const [jid, jg] of vis.jointGroups) {
      jg.visible = !hidden.has(jid);
      let rx = 0, ry = 0, rz = 0;

      // Deterministic procedural gait swing from gaitPhase
      const meta = vis.jointRoles.get(jid);
      if (meta && isMoving) {
        const ph = act.gaitPhase + meta.phase * Math.PI * 2;
        if (meta.role === 'leg') {
          rx = Math.sin(ph) * 0.68 * act.gaitAmp;
        } else if (meta.role === 'arm-left' || meta.role === 'arm-right' || meta.role === 'arm') {
          rx = Math.sin(ph + Math.PI) * 0.52 * act.gaitAmp;
        } else if (meta.role === 'antenna' || meta.role === 'ear') {
          rz = Math.sin(ph * 1.5) * 0.14 * act.gaitAmp;
        }
      }

      if (namedPose) {
        const np = namedPose.get(jid);
        if (np) {
          rx = np[0] * deg2rad;
          ry = np[1] * deg2rad;
          rz = np[2] * deg2rad;
        }
      }

      const ov = act.jointsRad.get(jid);
      if (ov) {
        rx = ov[0];
        ry = ov[1];
        rz = ov[2];
      }

      jg.rotation.set(rx, ry, rz);
    }

    // Animated high-res cartoon expression face plate
    if (act.expression) {
      vis.faceMesh.visible = true;
      const off = act.faceOffset ?? vis.defaultFaceOffset;
      vis.faceMesh.position.set(off[0], off[1], off[2]);
      if (act.faceScale) {
        vis.faceMesh.scale.set(act.faceScale[0], act.faceScale[1], 1);
      } else {
        vis.faceMesh.scale.set(1, 1, 1);
      }
      const lx = Math.round(act.look[0] * 25) / 25;
      const ly = Math.round(act.look[1] * 25) / 25;
      const bl = Math.round(act.blink * 20) / 20;
      const tBucket =
        act.expression === 'panic' || act.expression === 'frenzy' || act.expression === 'awe' || act.expression === 'joy' || act.expression === 'teal-panic' || act.expression === 'dizzy'
          ? Math.floor(shotLocal * 24)
          : 0;
      const key = `${act.expression}|${lx}|${ly}|${bl}|${tBucket}`;
      if (key !== vis.lastFaceKey) {
        vis.lastFaceKey = key;
        paintActorFace(vis.faceCtx, vis.faceCanvas.width, vis.faceCanvas.height, act.expression, lx, ly, bl, shotLocal);
        vis.faceTex.needsUpdate = true;
      }
    } else {
      vis.faceMesh.visible = false;
    }
  }

  /** Syncs all actors, props, attachments, and sky dome for an evaluated cutscene frame. */
  syncFrame(
    scene: CompiledScene,
    frame: EvaluatedSceneFrame,
    beings: ReadonlyMap<string, CompiledBeing>,
  ): void {
    this.ensureSceneBuilt(scene, beings);
    this.root.visible = true;

    // Hide all actors & detach/hide all props before activating current shot's entries
    for (const a of this.actors.values()) a.root.visible = false;
    for (const p of this.props.values()) {
      if (p.group.parent !== this.root) this.root.add(p.group);
      p.group.visible = false;
    }

    for (const act of frame.actors) {
      const vis = this.actors.get(act.id);
      if (vis) this.applyActorPose(vis, act, frame.shotLocal);
    }

    for (const prop of frame.props) {
      const handle = this.props.get(prop.id);
      if (!handle) continue;
      handle.group.visible = prop.visible && prop.opacity > 0.005;
      if (!handle.group.visible) continue;

      if (prop.attachTo) {
        const actorVis = this.actors.get(prop.attachTo);
        const targetParent =
          actorVis && prop.attachJoint
            ? actorVis.jointGroups.get(prop.attachJoint) ?? actorVis.animRoot
            : actorVis?.animRoot ?? this.root;
        if (handle.group.parent !== targetParent) targetParent.add(handle.group);
        handle.group.position.set(prop.attachOffset[0], prop.attachOffset[1], prop.attachOffset[2]);
        handle.group.rotation.set(prop.attachRotRad[0], prop.attachRotRad[1], prop.attachRotRad[2]);
        handle.group.scale.set(prop.scale[0], prop.scale[1], prop.scale[2]);
      } else {
        if (handle.group.parent !== this.root) this.root.add(handle.group);
        handle.group.position.set(prop.pos[0], prop.pos[1], prop.pos[2]);
        handle.group.rotation.set(prop.rotRad[0], prop.rotRad[1], prop.rotRad[2]);
        handle.group.scale.set(prop.scale[0], prop.scale[1], prop.scale[2]);
      }
      handle.update(prop, frame.shotLocal, frame.time);
    }

    this.root.updateMatrixWorld(true);
  }

  /** Returns the world-space position of a prop's hero dot anchor (or prop origin + local offset). */
  getPropWorldPoint(propId: string, localOffset: Vec3Tuple): Vector3 | null {
    const handle = this.props.get(propId);
    if (!handle || !handle.group.visible) return null;
    handle.group.updateWorldMatrix(true, false);
    if (handle.dotAnchor && localOffset[0] === 0 && localOffset[1] === 0 && localOffset[2] === 0) {
      handle.dotAnchor.updateWorldMatrix(true, false);
      return handle.dotAnchor.getWorldPosition(new Vector3());
    }
    return new Vector3(localOffset[0], localOffset[1], localOffset[2]).applyMatrix4(handle.group.matrixWorld);
  }

  hide(): void {
    this.root.visible = false;
  }

  dispose(): void {
    this.clearSceneObjects();
    this.skyDome.geometry.dispose();
    (this.skyDome.material as MeshBasicNodeMaterial).dispose();
    this.sharedReceiptTex.dispose();
    this.sharedErrTex.dispose();
    this.sharedSteamTex.dispose();
    this.sharedSparkleTex.dispose();
  }
}

export { rgbCss };
