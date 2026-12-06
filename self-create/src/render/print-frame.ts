import { LINOCUT_DEFAULTS } from '../ir/index.ts';
import type { Vec3Tuple } from '../ir/index.ts';
import type { EvaluatedCaption, EvaluatedLook } from '../sim/index.ts';

/**
 * What the linocut look does in two dimensions, over the picture: a margin of
 * paper with a ruled border, and the film's words set in type on a plate of
 * paper, in the look's own two inks. The picture itself is drawn in 3D
 * (`linocut.ts`); this is the sheet it is printed on.
 */

function css(c: Vec3Tuple, alpha = 1): string {
  const to = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));
  return `rgba(${to(c[0])},${to(c[1])},${to(c[2])},${alpha.toFixed(3)})`;
}

function inks(look: EvaluatedLook): { paper: Vec3Tuple; ink: Vec3Tuple } {
  return { paper: look.paper ?? LINOCUT_DEFAULTS.paper, ink: look.ink ?? LINOCUT_DEFAULTS.ink };
}

/** The share of the picture's height that the margin takes, at full frame. */
const MARGIN = 0.058;

/** A paper margin all round the picture, and two rules just inside it: a heavy one and a hair. `s` is the height over 1080. */
export function drawPrintFrame(ctx: CanvasRenderingContext2D, w: number, h: number, s: number, look: EvaluatedLook): void {
  const k = Math.max(0, Math.min(1, look.frame));
  if (k < 0.002) return;
  const { paper, ink } = inks(look);
  const m = MARGIN * h * k;
  ctx.save();
  ctx.fillStyle = css(paper);
  ctx.fillRect(0, 0, w, m);
  ctx.fillRect(0, h - m, w, m);
  ctx.fillRect(0, m, m, h - 2 * m);
  ctx.fillRect(w - m, m, m, h - 2 * m);
  ctx.strokeStyle = css(ink);
  // the heavy rule is where the picture ends; the hair is half a margin out
  ctx.lineWidth = Math.max(2, 7 * s) * k;
  ctx.strokeRect(m, m, w - 2 * m, h - 2 * m);
  ctx.lineWidth = Math.max(1, 2 * s) * k;
  ctx.strokeRect(m * 0.46, m * 0.46, w - 2 * m * 0.46, h - 2 * m * 0.46);
  ctx.restore();
}

const TYPEFACE = '"Hiragino Mincho ProN", "Yu Mincho", "Iowan Old Style", Georgia, "DejaVu Serif", "Times New Roman", serif';

/** Breaks `text` into lines no wider than `max`. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > max) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    lines.push(line);
  }
  return lines;
}

/**
 * The film's words, set in type on a plate of paper with a ruled edge, low in
 * the picture and inside the border. `strength` (0..1) is how much of the look
 * is on, so the plate grows in with it.
 */
export function drawPrintCaption(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: number,
  cap: EvaluatedCaption,
  look: EvaluatedLook,
): void {
  const { paper, ink } = inks(look);
  const margin = MARGIN * h * Math.max(0, Math.min(1, look.frame));
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, cap.opacity));
  const size = Math.round(36 * s);
  ctx.font = `500 ${size}px ${TYPEFACE}`;
  const lines = wrap(ctx, cap.text, w * 0.66);
  const lead = size * 1.32;
  let textW = 0;
  for (const l of lines) textW = Math.max(textW, ctx.measureText(l).width);
  const padX = 34 * s;
  const padY = 22 * s;
  const pw = textW + 2 * padX;
  const ph = lines.length * lead + 2 * padY - (lead - size) * 0.5;
  const px = (w - pw) * 0.5;
  const py = h - margin - 30 * s - ph + cap.slidePx * s;

  ctx.fillStyle = css(paper, 0.96);
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = css(ink);
  ctx.lineWidth = Math.max(2, 4 * s);
  ctx.strokeRect(px, py, pw, ph);
  ctx.lineWidth = Math.max(1, 1.5 * s);
  ctx.strokeRect(px + 7 * s, py + 7 * s, pw - 14 * s, ph - 14 * s);

  ctx.fillStyle = css(ink);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  lines.forEach((l, i) => ctx.fillText(l, w * 0.5, py + padY + size * 0.86 + i * lead));
  ctx.restore();
}
