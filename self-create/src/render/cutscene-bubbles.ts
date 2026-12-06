/**
 * Comic-book balloons: speech with a curved tail, thought as a cloud with a
 * trail of puffs, and a shout as a jagged burst. All measures are pixels at
 * 1080p, scaled by `s`.
 *
 * Each outline is drawn by stroking every piece of the shape first and filling
 * them all afterwards, so body and tail come out as one outline.
 */
import type { EvaluatedBubble } from '../sim/index.ts';

export const SPEECH_FONT = '"Comic Neue", "Comic Sans MS", "Chalkboard SE", cursive';
export const SHOUT_FONT = '"Bangers", "Comic Neue", "Comic Sans MS", Impact, sans-serif';
/** What to load before the first frame, or the canvas letters in a stand-in. */
export const BUBBLE_FONTS = ['700 40px "Comic Neue"', '400 40px "Bangers"'];

const INK = '#171411';
const PAPER = '#ffffff';
const SHOUT_PAPER = '#fff06b';

const SAY_SIZE = 64; // px lettering
const SHOUT_SIZE = 86;
const LINE_HEIGHT = 1.08; // of the lettering
const WRAP_WIDTH = 660; // px of text before it takes another line
const PAD_X = 46;
const PAD_Y = 28;
const ROUNDNESS = 2.7; // superellipse power: 2 is an ellipse, higher is boxier
const OUTLINE = 7; // px of ink round the shape
const MARGIN = 18; // px kept clear at the frame's edges
const TAIL_LENGTH = 290; // px, at most
const TAIL_GAP = 66; // px short of the speaker's face
const TAIL_SPREAD = 0.2; // radians either side, where the tail leaves the body
const PUFF = 30; // px radius of a thought cloud's bumps

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Splits text into lines no wider than `width`, then narrows it while the count holds, so lines come out even. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const greedy = (para: string, max: number): string[] => {
    const lines: string[] = [];
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > max) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    return lines;
  };
  return text.split('\n').flatMap((para) => {
    const count = greedy(para, width).length;
    let lo = width * 0.35;
    let hi = width;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) * 0.5;
      if (greedy(para, mid).length > count) lo = mid;
      else hi = mid;
    }
    return greedy(para, hi);
  });
}

function onBody(cx: number, cy: number, rx: number, ry: number, t: number): Point {
  const c = Math.cos(t);
  const n = Math.sin(t);
  return {
    x: cx + rx * Math.sign(c) * Math.abs(c) ** (2 / ROUNDNESS),
    y: cy + ry * Math.sign(n) * Math.abs(n) ** (2 / ROUNDNESS),
  };
}

function bodyPath(cx: number, cy: number, rx: number, ry: number): Path2D {
  const p = new Path2D();
  for (let i = 0; i <= 72; i++) {
    const q = onBody(cx, cy, rx, ry, (i / 72) * Math.PI * 2);
    if (i === 0) p.moveTo(q.x, q.y);
    else p.lineTo(q.x, q.y);
  }
  p.closePath();
  return p;
}

function circle(x: number, y: number, r: number): Path2D {
  const p = new Path2D();
  p.arc(x, y, r, 0, Math.PI * 2);
  return p;
}

const hash = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Where the tail runs: from the body toward the speaker, stopping short of them. */
function tail(cx: number, cy: number, rx: number, ry: number, to: Point, s: number) {
  const dx = to.x - cx;
  const dy = to.y - cy;
  const dist = Math.hypot(dx, dy) || 1;
  const t = Math.atan2(dy / ry, dx / rx);
  const edge = onBody(cx, cy, rx, ry, t);
  const edgeDist = Math.hypot(edge.x - cx, edge.y - cy);
  const reach = Math.max(edgeDist + 34 * s, Math.min(dist - TAIL_GAP * s, edgeDist + TAIL_LENGTH * s));
  const ux = dx / dist;
  const uy = dy / dist;
  return { t, edge, tip: { x: cx + ux * reach, y: cy + uy * reach }, ux, uy, length: reach - edgeDist };
}

export function drawBubble(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: number,
  ev: EvaluatedBubble,
  speaker: Point | null,
): void {
  const b = ev.bubble;
  if (ev.opacity <= 0.005) return;
  const shout = b.kind === 'shout';
  const size = (shout ? SHOUT_SIZE : SAY_SIZE) * b.size * s;
  ctx.save();
  ctx.font = shout ? `400 ${Math.round(size)}px ${SHOUT_FONT}` : `700 ${Math.round(size)}px ${SPEECH_FONT}`;
  const lines = wrap(ctx, b.text, WRAP_WIDTH * b.size * s);
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const lineH = size * LINE_HEIGHT;
  const textH = lines.length * lineH;

  // A body big enough that the corners of the lettering stay inside its curve.
  let rx = textW * 0.5 + PAD_X * b.size * s;
  let ry = textH * 0.5 + PAD_Y * b.size * s;
  const crowd = (textW * 0.5 / rx) ** ROUNDNESS + (textH * 0.44 / ry) ** ROUNDNESS;
  if (crowd > 0.92) {
    const grow = (crowd / 0.92) ** (1 / ROUNDNESS);
    rx *= grow;
    ry *= grow;
  }
  const spread = shout ? 1.3 : b.kind === 'think' ? 1.12 : 1; // what the burst or the puffs add
  const keep = (v: number, half: number, max: number) => Math.max(half + MARGIN * s, Math.min(max - half - MARGIN * s, v));
  let cx = keep(b.at[0] * w, rx * spread, w);
  let cy = keep(b.at[1] * h, ry * spread, h);
  if (shout) {
    // A shout shakes.
    cx += Math.sin(ev.age * 61) * 3.5 * s;
    cy += Math.cos(ev.age * 47) * 3 * s;
  }

  ctx.globalAlpha = ev.opacity;
  ctx.translate(cx, cy);
  ctx.scale(ev.scale, ev.scale);
  if (shout) ctx.rotate(-0.035);
  ctx.translate(-cx, -cy);

  const pieces: Path2D[] = [];
  const aim = speaker ? tail(cx, cy, rx * (shout ? 1.08 : 1), ry * (shout ? 1.08 : 1), speaker, s) : null;
  if (b.kind === 'say') {
    pieces.push(bodyPath(cx, cy, rx, ry));
    if (aim) {
      const from = onBody(cx, cy, rx * 0.94, ry * 0.94, aim.t - TAIL_SPREAD);
      const back = onBody(cx, cy, rx * 0.94, ry * 0.94, aim.t + TAIL_SPREAD);
      const bend = aim.length * 0.22;
      const mx = (aim.edge.x + aim.tip.x) * 0.5 - aim.uy * bend;
      const my = (aim.edge.y + aim.tip.y) * 0.5 + aim.ux * bend;
      const p = new Path2D();
      p.moveTo(from.x, from.y);
      p.quadraticCurveTo(mx, my, aim.tip.x, aim.tip.y);
      p.quadraticCurveTo(mx, my, back.x, back.y);
      p.closePath();
      pieces.push(p);
    }
  } else if (b.kind === 'think') {
    const r = PUFF * b.size * s;
    const around = Math.PI * (rx + ry);
    const count = Math.max(10, Math.round(around / (r * 1.45)));
    pieces.push(bodyPath(cx, cy, rx - r * 0.2, ry - r * 0.2));
    for (let i = 0; i < count; i++) {
      const q = onBody(cx, cy, rx - r * 0.3, ry - r * 0.3, ((i + 0.5) / count) * Math.PI * 2);
      pieces.push(circle(q.x, q.y, r * (0.82 + 0.3 * hash(i + b.from))));
    }
    if (aim) {
      const steps: [number, number][] = [[0.34, 19], [0.68, 13], [0.97, 8]];
      const run = Math.max(aim.length, 96 * s);
      for (const [u, pr] of steps) {
        pieces.push(circle(aim.edge.x + aim.ux * (r * 0.7 + run * u), aim.edge.y + aim.uy * (r * 0.7 + run * u), pr * b.size * s));
      }
    }
  } else {
    const spikes = Math.max(13, Math.round((rx + ry) / (30 * s)));
    const flick = Math.floor(ev.age * 9) % 2;
    const p = new Path2D();
    for (let i = 0; i < spikes * 2; i++) {
      const out = i % 2 === 0;
      const j = hash(i * 3.1 + b.from + (out ? flick : 0));
      const q = onBody(cx, cy, rx * (out ? 1.2 + 0.14 * j : 1.0), ry * (out ? 1.28 + 0.22 * j : 1.06), (i / (spikes * 2)) * Math.PI * 2);
      if (i === 0) p.moveTo(q.x, q.y);
      else p.lineTo(q.x, q.y);
    }
    p.closePath();
    pieces.push(p);
    if (aim) {
      const from = onBody(cx, cy, rx * 0.95, ry * 0.95, aim.t - TAIL_SPREAD);
      const back = onBody(cx, cy, rx * 0.95, ry * 0.95, aim.t + TAIL_SPREAD);
      const t = new Path2D();
      t.moveTo(from.x, from.y);
      t.lineTo(aim.tip.x, aim.tip.y);
      t.lineTo(back.x, back.y);
      t.closePath();
      pieces.push(t);
    }
  }

  // A hard offset shadow lifts it off the picture, as print does.
  ctx.save();
  ctx.translate(9 * s, 11 * s);
  ctx.fillStyle = 'rgba(23, 20, 17, 0.3)';
  const shadow = new Path2D();
  for (const p of pieces) shadow.addPath(p);
  ctx.fill(shadow, 'nonzero');
  ctx.restore();

  ctx.lineJoin = shout ? 'miter' : 'round';
  ctx.miterLimit = 6;
  ctx.strokeStyle = b.accent ? `rgb(${b.accent.map((c) => Math.round(c * 255)).join(',')})` : INK;
  ctx.lineWidth = OUTLINE * (b.accent ? 2.9 : 2) * s;
  for (const p of pieces) ctx.stroke(p);
  ctx.fillStyle = shout ? SHOUT_PAPER : PAPER;
  for (const p of pieces) ctx.fill(p);

  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => ctx.fillText(line, cx, cy - textH * 0.5 + (i + 0.54) * lineH));
  ctx.restore();
}
