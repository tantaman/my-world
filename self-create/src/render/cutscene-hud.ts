/**
 * Draws the day's tally over a cutscene frame: a clock and poll counter, the
 * stack of notes (or, once things are live, the one query's rows), and the red
 * edge that closes in with the stress. All measures are pixels at 1080p,
 * scaled by `s`.
 */
import type { EvaluatedHud, EvaluatedLedgerRow } from '../sim/index.ts';
import { applyEasing } from '../sim/index.ts';

const SANS = '"Avenir Next", -apple-system, BlinkMacSystemFont, ui-sans-serif, system-ui, sans-serif';
const MONO = '"Menlo", ui-monospace, SFMono-Regular, monospace';
const INK = '#171411';
const INK_DIM = '#6b6155';
const PAPER = '#fcfaf5';
const LINE = '#d8cebc';
const ORANGE = '#ff4d00';
const RED = '#c9262b';
const GREEN = '#2f8f5b';
const AMBER = '#e08a00';

const MARGIN = 44;
const PANEL_W = 560;
const HEAD_H = 92;
const ROW_H = 62;
const MAX_ROWS = 7; // notes beyond this pile up behind the panel
const LIVE_HEAD_H = 76; // before any small print
const LIVE_LINE_H = 26;
const LIVE_SCALE = 1.16; // the payoff is read from across the room
const FLASH_TIME = 1.0; // s a changed live row stays lit

function clamp01(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function card(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, s: number, fill: string): void {
  ctx.save();
  ctx.shadowColor = 'rgba(15, 12, 10, 0.34)';
  ctx.shadowBlur = 22 * s;
  ctx.shadowOffsetY = 8 * s;
  box(ctx, x, y, w, h, 18 * s);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
  box(ctx, x, y, w, h, 18 * s);
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1, 3 * s);
  ctx.stroke();
}

function clockText(min: number): string {
  const total = Math.floor(min) % (24 * 60);
  const h24 = Math.floor(total / 60);
  const m = total % 60;
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h}:${m < 10 ? '0' : ''}${m} ${h24 < 12 ? 'AM' : 'PM'}`;
}

/** The red edge closing in, thumping with the heartbeat. Drawn under the HUD's cards. */
export function drawStressEdge(ctx: CanvasRenderingContext2D, w: number, h: number, hud: EvaluatedHud): void {
  const k = hud.stress;
  if (k < 0.05) return;
  const outer = Math.hypot(w, h) * 0.56;
  const inner = outer * (0.74 - 0.3 * k - 0.07 * hud.pulse);
  const g = ctx.createRadialGradient(w * 0.5, h * 0.5, inner, w * 0.5, h * 0.5, outer);
  g.addColorStop(0, 'rgba(120, 14, 10, 0)');
  g.addColorStop(0.62, `rgba(110, 14, 12, ${(k * k * (0.28 + 0.2 * hud.pulse)).toFixed(4)})`);
  g.addColorStop(1, `rgba(40, 4, 6, ${clamp01(k * (0.62 + 0.28 * hud.pulse)).toFixed(4)})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function drawClock(ctx: CanvasRenderingContext2D, s: number, hud: EvaluatedHud): void {
  const x = MARGIN * s;
  const y = MARGIN * s;
  const w = 330 * s;
  const h = 128 * s;
  card(ctx, x, y, w, h, s, PAPER);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.font = `800 ${Math.round(48 * s)}px ${SANS}`;
  ctx.fillText(clockText(hud.clockMin), x + 26 * s, y + 44 * s);
  const live = hud.mode === 'live';
  ctx.font = `600 ${Math.round(26 * s)}px ${MONO}`;
  ctx.fillStyle = live ? GREEN : hud.stress > 0.45 ? RED : INK_DIM;
  ctx.fillText(`${hud.countLabel}: ${live ? 0 : hud.polls.toLocaleString('en-US')}`, x + 26 * s, y + 94 * s);
}

function stamp(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, text: string, color: string, age: number): void {
  const slam = 1 + (1 - applyEasing(clamp01(age / 0.16), 'ease-out-cubic')) * 1.1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.1);
  ctx.scale(slam, slam);
  ctx.font = `900 ${Math.round(27 * s)}px ${SANS}`;
  const tw = ctx.measureText(text).width + 26 * s;
  box(ctx, -tw * 0.5, -21 * s, tw, 42 * s, 7 * s);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 3 * s;
  ctx.stroke();
  ctx.fillStyle = PAPER;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1.5 * s);
  ctx.restore();
}

function drawNoteRow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, s: number, row: EvaluatedLedgerRow): void {
  const h = ROW_H * s;
  const stale = row.staleFor !== null;
  const conflict = row.conflictFor !== null;
  // A row jolts as it's struck out.
  const jolt = stale && row.staleFor! < 0.35 ? Math.sin(row.staleFor! * 90) * 9 * s * (1 - row.staleFor! / 0.35) : 0;
  ctx.save();
  ctx.translate(x + jolt + (1 - applyEasing(row.enter, 'ease-out-back')) * 90 * s, y);
  ctx.globalAlpha *= clamp01(row.enter * 2);
  box(ctx, 10 * s, 4 * s, w - 20 * s, h - 8 * s, 10 * s);
  ctx.fillStyle = conflict ? '#fdeccd' : stale ? '#f7dcd6' : row.age < 0.8 ? '#e2f3e5' : '#f4efe3';
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(24 * s)}px ${SANS}`;
  ctx.fillStyle = stale ? INK_DIM : INK;
  ctx.fillText(row.label, 28 * s, h * 0.5);
  ctx.font = `700 ${Math.round(25 * s)}px ${MONO}`;
  const vx = 210 * s;
  ctx.fillText(row.value, vx, h * 0.5);
  if (stale) {
    const vw = ctx.measureText(row.value).width * clamp01(row.staleFor! / 0.18);
    ctx.fillStyle = RED;
    ctx.fillRect(vx - 4 * s, h * 0.5 - 2 * s, vw + 8 * s, 4 * s);
  }
  if (conflict) {
    stamp(ctx, w - 82 * s, h * 0.5, s, 'CLASH', AMBER, row.conflictFor!);
  } else if (stale) {
    stamp(ctx, w - 82 * s, h * 0.5, s, 'STALE', RED, row.staleFor!);
  } else {
    ctx.textAlign = 'right';
    ctx.font = `600 ${Math.round(21 * s)}px ${SANS}`;
    ctx.fillStyle = row.age < 0.8 ? GREEN : INK_DIM;
    ctx.fillText(row.age < 0.8 ? '✓ checked' : `${Math.floor(row.age) + 1}s old`, w - 28 * s, h * 0.5);
  }
  ctx.restore();
}

function drawNotes(ctx: CanvasRenderingContext2D, w: number, s: number, hud: EvaluatedHud): void {
  const pw = PANEL_W * s;
  const x = w - pw - MARGIN * s;
  const y = MARGIN * s;
  const shown = Math.min(MAX_ROWS, hud.rows.length);
  const hidden = hud.rows.length - shown;
  const ph = (HEAD_H + Math.max(1, shown) * ROW_H + (hidden > 0 ? 48 : 14)) * s;

  // Loose sheets behind, more and more askew as the notes pile up.
  const sheets = Math.min(9, Math.floor(hud.notes / 2));
  for (let i = sheets; i >= 1; i--) {
    const turn = Math.sin(i * 12.9) * 0.012 * i * (0.5 + hud.stress);
    ctx.save();
    ctx.translate(x + pw * 0.5, y + ph * 0.5);
    ctx.rotate(turn);
    box(ctx, -pw * 0.5, -ph * 0.5 + i * 5 * s, pw, ph, 18 * s);
    ctx.fillStyle = i % 3 === 1 ? '#f7e9a8' : '#efe7d6';
    ctx.fill();
    ctx.strokeStyle = 'rgba(23,20,17,0.55)';
    ctx.lineWidth = Math.max(1, 2 * s);
    ctx.stroke();
    ctx.restore();
  }
  card(ctx, x, y, pw, ph, s, PAPER);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.font = `800 ${Math.round(31 * s)}px ${SANS}`;
  ctx.fillText(hud.title, x + 28 * s, y + 34 * s);
  ctx.font = `600 ${Math.round(22 * s)}px ${MONO}`;
  ctx.fillStyle = INK_DIM;
  ctx.fillText(`${hud.notes} saved`, x + 28 * s, y + 68 * s);
  if (hud.stale > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = RED;
    ctx.fillText(`${hud.stale} stale`, x + pw - 28 * s, y + 68 * s);
  }
  ctx.fillStyle = LINE;
  ctx.fillRect(x + 20 * s, y + (HEAD_H - 4) * s, pw - 40 * s, 2 * s);

  if (hud.rows.length === 0) {
    ctx.textAlign = 'center';
    ctx.font = `500 ${Math.round(24 * s)}px ${SANS}`;
    ctx.fillStyle = INK_DIM;
    ctx.fillText('nothing yet', x + pw * 0.5, y + (HEAD_H + ROW_H * 0.5) * s);
    return;
  }
  ctx.save();
  box(ctx, x, y + HEAD_H * s, pw, shown * ROW_H * s + 2 * s, 2);
  ctx.clip();
  for (const row of hud.rows) {
    if (row.slot > MAX_ROWS) continue;
    drawNoteRow(ctx, x, y + (HEAD_H + row.slot * ROW_H) * s, pw, s, row);
  }
  ctx.restore();
  if (hidden > 0) {
    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.round(22 * s)}px ${SANS}`;
    ctx.fillStyle = INK_DIM;
    ctx.fillText(`+ ${hidden} older notes to reconcile`, x + pw * 0.5, y + ph - 24 * s);
  }
}

function drawLive(ctx: CanvasRenderingContext2D, w: number, frameScale: number, hud: EvaluatedHud): void {
  const s = frameScale * LIVE_SCALE;
  const pw = PANEL_W * s;
  const x = w - pw - MARGIN * frameScale;
  const y = MARGIN * frameScale;
  const headH = LIVE_HEAD_H + hud.liveLines.length * LIVE_LINE_H;
  const ph = (headH + Math.max(1, hud.rows.length) * ROW_H + 14) * s;
  ctx.save();
  ctx.globalAlpha *= clamp01(hud.modeFor / 0.3);
  card(ctx, x, y, pw, ph, s, PAPER);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ORANGE;
  ctx.beginPath();
  ctx.arc(x + 36 * s, y + 36 * s, 9 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = `800 ${Math.round(31 * s)}px ${SANS}`;
  ctx.fillText(hud.liveTitle, x + 56 * s, y + 37 * s);
  ctx.font = `500 ${Math.round(19 * s)}px ${MONO}`;
  ctx.fillStyle = INK_DIM;
  hud.liveLines.forEach((line, i) => ctx.fillText(line, x + 28 * s, y + (LIVE_HEAD_H + i * LIVE_LINE_H) * s));
  ctx.fillStyle = LINE;
  ctx.fillRect(x + 20 * s, y + (headH - 6) * s, pw - 40 * s, 2 * s);

  // Rows on the move are drawn last, so they pass over the ones making room.
  const rows = [...hud.rows].sort((a, b) => Math.abs(a.slot - a.rank) - Math.abs(b.slot - b.rank));
  for (const row of rows) {
    const lit = row.changedFor === null ? 0 : 1 - clamp01(row.changedFor / FLASH_TIME);
    const h = ROW_H * s;
    const ry = y + (headH + row.slot * ROW_H) * s;
    ctx.save();
    ctx.globalAlpha *= clamp01(row.enter * 2);
    box(ctx, x + 10 * s, ry + 4 * s, pw - 20 * s, h - 8 * s, 10 * s);
    ctx.fillStyle = '#f4efe3';
    ctx.fill();
    if (lit > 0) {
      ctx.fillStyle = `rgba(255, 77, 0, ${(lit * 0.26).toFixed(4)})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 77, 0, ${lit.toFixed(4)})`;
      ctx.lineWidth = 3 * s;
      ctx.stroke();
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(24 * s)}px ${MONO}`;
    ctx.fillStyle = INK_DIM;
    ctx.fillText(`${row.rank + 1}`, x + 28 * s, ry + h * 0.5);
    ctx.font = `700 ${Math.round(25 * s)}px ${SANS}`;
    ctx.fillStyle = INK;
    ctx.fillText(row.label, x + 70 * s, ry + h * 0.5);
    ctx.font = `700 ${Math.round(24 * s)}px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(row.value, x + pw - 30 * s, ry + h * 0.5);
    ctx.restore();
  }
  ctx.restore();
}

export function drawHud(ctx: CanvasRenderingContext2D, w: number, h: number, hud: EvaluatedHud): void {
  if (hud.opacity <= 0.005) return;
  const s = h / 1080;
  ctx.save();
  ctx.globalAlpha = hud.opacity;
  drawClock(ctx, s, hud);
  if (hud.mode === 'live') drawLive(ctx, w, s, hud);
  else drawNotes(ctx, w, s, hud);
  ctx.restore();
}
