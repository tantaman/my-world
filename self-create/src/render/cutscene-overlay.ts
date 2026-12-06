import type { CompiledEndCard, Vec3Tuple } from '../ir/index.ts';
import type { EvaluatedCaption, EvaluatedFlash, EvaluatedSceneFrame, EvaluatedShockLines } from '../sim/index.ts';
import { applyEasing } from '../sim/index.ts';
import { drawBubble } from './cutscene-bubbles.ts';
import type { Point } from './cutscene-bubbles.ts';
import { drawHud, drawStressEdge } from './cutscene-hud.ts';
import { drawPrintCaption, drawPrintFrame } from './print-frame.ts';

export interface ProjectedPing {
  readonly cx: number;
  readonly cy: number;
  readonly progress: number;
  readonly r0: number;
  readonly r1: number;
  readonly width: number;
  readonly color: Vec3Tuple;
  readonly alpha: number;
  readonly double: boolean;
}

function clamp01(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function rgbStr(c: Vec3Tuple, alpha = 1): string {
  const r = Math.max(0, Math.min(255, Math.round(c[0] * 255)));
  const g = Math.max(0, Math.min(255, Math.round(c[1] * 255)));
  const b = Math.max(0, Math.min(255, Math.round(c[2] * 255)));
  return alpha >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha.toFixed(4)})`;
}

function roundedRect(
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

function easeOutBackCustom(u: number, c1 = 2.1): number {
  const x = clamp01(u);
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Resolution-independent 2D cinema compositor layered seamlessly over the WebGPU canvas.
 * Scaled cleanly relative to a 1920x1080 reference frame so typography, ping rings,
 * comic shock lines, golden bloom flashes, crossfades, captions, and the pixel-exact
 * Rindle vector End Card look identical at any viewport size or 1080p export.
 */
export class CutsceneOverlay {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 1920;
  private height = 1080;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  resize(pixelW: number, pixelH: number): void {
    const w = Math.max(1, Math.round(pixelW));
    const h = Math.max(1, Math.round(pixelH));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.width = w;
      this.height = h;
    }
  }

  clear(): void {
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  /** Renders all 2D cutscene layers for `frame` directly onto the overlay canvas (or a supplied target ctx). */
  render(
    frame: EvaluatedSceneFrame,
    pings: readonly ProjectedPing[],
    opts: {
      showCaptions?: boolean; // captions and speech balloons
      speakers?: readonly (Point | null)[]; // where each of the frame's balloons points
      prevTail?: HTMLCanvasElement | null;
      skipGlobalFade?: boolean;
      targetCtx?: CanvasRenderingContext2D;
      width?: number;
      height?: number;
    } = {},
  ): void {
    const ctx = opts.targetCtx ?? this.ctx;
    const w = opts.width ?? this.width;
    const h = opts.height ?? this.height;
    const s = h / 1080; // reference scale anchored to 1080p vertical height

    if (!opts.targetCtx) {
      ctx.clearRect(0, 0, w, h);
    }

    if (frame.endCard) {
      this.drawEndCard(ctx, w, h, s, frame.endCard, frame.shotLocal);
    } else {
      // 1. Flickering radial white comic shock lines (Shot 02!)
      if (frame.shockLines) {
        this.drawShockLines(ctx, w, h, s, frame.shockLines, frame.shotLocal);
      }

      // 2. Auto-projected 3D->2D concentric #ff4d00 ping ripples
      for (const p of pings) {
        this.drawPingRing(ctx, p.cx, p.cy, p.progress, p.r0 * s, p.r1 * s, p.width * s, p.color, p.alpha, p.double);
      }

      // 3. Warm golden bloom / flash punches
      for (const fl of frame.flashes) {
        this.drawFlash(ctx, w, h, fl);
      }

      // 4. Subtle editorial vignette
      if (frame.vignette > 0.002) {
        this.drawVignette(ctx, w, h, frame.vignette);
      }
    }

    // 5. Crossfade from previous shot tail (matches stitch_i2v.py ease-in-out-sine blend!)
    if (frame.xfadeAlpha < 0.999 && opts.prevTail) {
      ctx.save();
      ctx.globalAlpha = clamp01(1 - frame.xfadeAlpha);
      ctx.drawImage(opts.prevTail, 0, 0, w, h);
      ctx.restore();
    }

    // 6. The day closing in: stress edge, then the clock and notes over it
    if (frame.hud && !frame.endCard) {
      drawStressEdge(ctx, w, h, frame.hud);
      drawHud(ctx, w, h, frame.hud);
    }

    // 6b. A print has its margin of paper and its ruled border
    if (!frame.endCard) drawPrintFrame(ctx, w, h, s, frame.look);

    // 7. Floating Rindle editorial caption pill, or in a print, the words set in type
    if (opts.showCaptions !== false && frame.caption) {
      if (frame.look.name === 'linocut' && frame.look.amount >= 0.5) drawPrintCaption(ctx, w, h, s, frame.caption, frame.look);
      else this.drawCaptionPill(ctx, w, h, s, frame.caption);
    }

    if (opts.showCaptions !== false && !frame.endCard) {
      frame.bubbles.forEach((b, i) => drawBubble(ctx, w, h, s, b, opts.speakers?.[i] ?? null));
    }

    // 8. Opening / closing global fade to #171411 ink
    if (!opts.skipGlobalFade && frame.fadeAlpha > 0.002) {
      ctx.fillStyle = rgbStr(frame.fadeColor, clamp01(frame.fadeAlpha));
      ctx.fillRect(0, 0, w, h);
    }
  }

  private drawShockLines(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    s: number,
    sl: EvaluatedShockLines,
    shotLocal: number,
  ): void {
    const cx = w * 0.5;
    const cy = h * 0.48;
    const maxR = Math.hypot(w, h) * 0.62;
    const flickerStep = Math.floor(shotLocal * 18);
    ctx.save();
    for (let i = 0; i < sl.count; i++) {
      const hash = Math.sin((i + 1) * 127.1 + flickerStep * 31.7) * 43758.5453;
      const frac = hash - Math.floor(hash);
      const a = (i / sl.count) * Math.PI * 2 + (frac - 0.5) * 0.09;
      const rIn = maxR * (0.48 + frac * 0.20);
      const halfSpread = (0.008 + (i % 3) * 0.0045) * (0.8 + frac * 0.4);
      ctx.fillStyle = rgbStr(sl.color, sl.alpha * (0.52 + frac * 0.36));
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      ctx.lineTo(cx + Math.cos(a - halfSpread) * maxR, cy + Math.sin(a - halfSpread) * maxR);
      ctx.lineTo(cx + Math.cos(a + halfSpread) * maxR, cy + Math.sin(a + halfSpread) * maxR);
      ctx.closePath();
      ctx.fill();
    }
    // Crisp white outer radial speed rim accent
    ctx.strokeStyle = rgbStr(sl.color, sl.alpha * 0.16);
    ctx.lineWidth = 4 * s;
    ctx.restore();
  }

  private drawPingRing(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    progress: number,
    rStart: number,
    rEnd: number,
    strokeW: number,
    color: Vec3Tuple,
    maxAlpha: number,
    double: boolean,
  ): void {
    if (progress < 0 || progress > 1.35) return;
    const rings: [number, number, number][] = [[progress, 1.0, strokeW]];
    if (double) rings.push([progress - 0.16, 0.58, strokeW * 0.7]);

    ctx.save();
    for (const [p, mult, sw] of rings) {
      if (p < 0 || p > 1) continue;
      const u = applyEasing(p, 'ease-out-cubic');
      const rad = lerp(rStart, rEnd, u);
      const alpha = maxAlpha * mult * Math.pow(1 - p, 1.45) * Math.min(1, p / 0.07);
      if (alpha <= 0.008) continue;
      ctx.strokeStyle = rgbStr(color, alpha);
      ctx.lineWidth = Math.max(1, sw * (1 - 0.35 * u));
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (progress >= 0 && progress <= 0.24) {
      const fu = Math.sin((Math.PI * progress) / 0.24);
      const fr = rStart * 1.15;
      ctx.fillStyle = `rgba(255, 225, 195, ${(0.65 * fu).toFixed(4)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, fr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFlash(ctx: CanvasRenderingContext2D, w: number, h: number, fl: EvaluatedFlash): void {
    if (fl.alpha <= 0.002) return;
    ctx.fillStyle = rgbStr(fl.color, clamp01(fl.alpha));
    ctx.fillRect(0, 0, w, h);
  }

  private drawVignette(ctx: CanvasRenderingContext2D, w: number, h: number, strength: number): void {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rOuter = Math.hypot(w * 0.54, h * 0.56);
    const g = ctx.createRadialGradient(cx, cy, rOuter * 0.56, cx, cy, rOuter);
    g.addColorStop(0, 'rgba(14, 12, 16, 0)');
    g.addColorStop(1, `rgba(14, 12, 16, ${strength.toFixed(4)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  private drawCaptionPill(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    s: number,
    cap: EvaluatedCaption,
  ): void {
    ctx.save();
    ctx.globalAlpha = clamp01(cap.opacity);
    const fontSize = Math.round(42 * s);
    ctx.font = `600 ${fontSize}px "Avenir Next", -apple-system, BlinkMacSystemFont, ui-sans-serif, system-ui, sans-serif`;
    const metrics = ctx.measureText(cap.text);
    const tw = metrics.width;
    const th = fontSize * 1.05;
    const padX = 34 * s;
    const padY = 18 * s;
    const dotSpace = cap.dot ? 26 * s : 0;
    const pw = tw + padX * 2 + dotSpace;
    const ph = th + padY * 2;
    const px = (w - pw) * 0.5;
    const py = h * (968 / 1080) - ph * 0.5 + cap.slidePx * s;

    // Soft editorial shadow
    ctx.save();
    ctx.shadowColor = 'rgba(15, 12, 10, 0.42)';
    ctx.shadowBlur = 18 * s;
    ctx.shadowOffsetY = 6 * s;
    roundedRect(ctx, px, py, pw, ph, ph * 0.5);
    ctx.fillStyle = 'rgba(23, 20, 17, 0.91)';
    ctx.fill();
    ctx.restore();

    // Subtle hairline border (--line #d8cebc)
    roundedRect(ctx, px, py, pw, ph, ph * 0.5);
    ctx.strokeStyle = 'rgba(216, 206, 188, 0.49)';
    ctx.lineWidth = Math.max(1, 2 * s);
    ctx.stroke();

    if (cap.dot) {
      const dr = 6.5 * s;
      ctx.fillStyle = '#ff4d00';
      ctx.beginPath();
      ctx.arc(px + padX + dr, py + ph * 0.5, dr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#f2eee7';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(cap.text, px + padX + dotSpace, py + ph * 0.5 + 1 * s);
    ctx.restore();
  }

  /** Pixel-faithful animated Rindle vector End Card (Shot 13, matching stitch_i2v.py + favicon.svg). */
  private drawEndCard(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    s: number,
    ec: CompiledEndCard,
    local: number,
  ): void {
    // Warm --paper background
    ctx.fillStyle = rgbStr(ec.paperColor);
    ctx.fillRect(0, 0, w, h);

    // Subtle dot grid (every 44px @ 1080p)
    const step = 44 * s;
    ctx.fillStyle = 'rgb(224, 217, 202)';
    const dotR = Math.max(0.8, 1.3 * s);
    for (let y = 22 * s; y < h; y += step) {
      for (let x = 24 * s; x < w; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Soft warm center glow + subtle edge shading
    const rg = ctx.createRadialGradient(w * 0.5, h * 0.48, 0, w * 0.5, h * 0.48, w * 0.58);
    rg.addColorStop(0, 'rgba(255, 253, 248, 0.24)');
    rg.addColorStop(0.55, 'rgba(255, 253, 248, 0)');
    rg.addColorStop(1, 'rgba(130, 118, 100, 0.14)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);

    // 1. Rising Rindle charcoal logo tile (32x32, rx=7, closed hollow white outline)
    const et = applyEasing(clamp01((local - 0.12) / 0.52), 'ease-out-cubic');
    const logoSize = 188 * s;
    const lx = (w - logoSize) * 0.5;
    const ly = (298 - (1 - et) * 24) * s;
    const u = logoSize / 32;

    if (ec.logo && et > 0.004) {
      ctx.save();
      ctx.globalAlpha = et;
      ctx.save();
      ctx.shadowColor = 'rgba(23, 20, 17, 0.22)';
      ctx.shadowBlur = 22 * s;
      ctx.shadowOffsetY = 9 * s;
      roundedRect(ctx, lx, ly, logoSize, logoSize, 7 * u);
      ctx.fillStyle = rgbStr(ec.inkColor);
      ctx.fill();
      ctx.restore();

      // Exact closed hollow paper-white outline: (7.1, 6.4, 14.6x14.6, rx=4, stroke=2.2)
      roundedRect(ctx, lx + 7.1 * u, ly + 6.4 * u, 14.6 * u, 14.6 * u, 4.0 * u);
      ctx.strokeStyle = rgbStr(ec.paperColor);
      ctx.lineWidth = 2.2 * u;
      ctx.stroke();
      ctx.restore();
    }

    // 2. #ff4d00 tangerine dot spring pop + double concentric ping ripple!
    const dotCx = lx + 23.0 * u;
    const dotCy = ly + 22.3 * u;
    const uDot = (local - 0.65) / 0.36;
    if (ec.logo && uDot > 0) {
      this.drawPingRing(ctx, dotCx, dotCy, (local - 0.68) / 1.15, 18 * s, 150 * s, 5.0 * s, ec.accentColor, 0.72, true);
      const sc = easeOutBackCustom(clamp01(uDot), 2.1);
      ctx.save();
      ctx.globalAlpha = clamp01(uDot * 3.0);
      ctx.fillStyle = rgbStr(ec.accentColor);
      ctx.beginPath();
      ctx.arc(dotCx, dotCy, Math.max(1, 3.4 * u * sc), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Bold editorial headline
    const eh = applyEasing(clamp01((local - 0.85) / 0.48), 'ease-out-cubic');
    if (eh > 0.004) {
      ctx.save();
      ctx.globalAlpha = eh;
      ctx.fillStyle = rgbStr(ec.inkColor);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(66 * s)}px "Avenir Next", -apple-system, ui-sans-serif, system-ui, sans-serif`;
      ctx.fillText(ec.headline, w * 0.5, (574 + (1 - eh) * 18) * s);
      ctx.restore();
    }

    // 4. Subtitle
    const es = applyEasing(clamp01((local - 1.28) / 0.45), 'ease-out-cubic');
    if (es > 0.004) {
      ctx.save();
      ctx.globalAlpha = es;
      ctx.fillStyle = rgbStr(ec.inkDimColor);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `500 ${Math.round(30 * s)}px "Avenir Next", -apple-system, ui-sans-serif, system-ui, sans-serif`;
      ctx.fillText(ec.subtitle, w * 0.5, (656 + (1 - es) * 14) * s);
      ctx.restore();
    }

    // 5. Monospace URL pill badge (`• rindle.sh`)
    const eb = applyEasing(clamp01((local - 1.72) / 0.42), 'ease-out-cubic');
    if (ec.badge && eb > 0.004) {
      ctx.save();
      ctx.globalAlpha = eb;
      const fs = Math.round(26 * s);
      ctx.font = `500 ${fs}px "Menlo", ui-monospace, SFMono-Regular, monospace`;
      const tw = ctx.measureText(ec.badge).width;
      const pxPad = 30 * s;
      const pyPad = 15 * s;
      const dsp = 24 * s;
      const pw = tw + pxPad * 2 + dsp;
      const ph = fs + pyPad * 2;
      const bx = (w - pw) * 0.5;
      const by = (734 + (1 - eb) * 14) * s;

      roundedRect(ctx, bx, by, pw, ph, ph * 0.5);
      ctx.fillStyle = rgbStr(ec.panelColor);
      ctx.fill();
      ctx.strokeStyle = rgbStr(ec.lineColor);
      ctx.lineWidth = Math.max(1, 2 * s);
      ctx.stroke();

      const dr = 6 * s;
      ctx.fillStyle = rgbStr(ec.accentColor);
      ctx.beginPath();
      ctx.arc(bx + pxPad + dr, by + ph * 0.5, dr, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = rgbStr(ec.inkColor);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(ec.badge, bx + pxPad + dsp, by + ph * 0.5 + 1 * s);
      ctx.restore();
    }
  }
}
