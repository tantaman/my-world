/**
 * The day's running tally: the clock, the poll count, how stressed things are,
 * and the list of notes. The list is a ledger of ops on the scene's clock
 * (a note taken, a note gone stale, two that disagree; later, a live query
 * whose rows change in place), replayed to whatever time is asked for.
 */
import type { CompiledHud, CompiledScene, CompiledShot, LedgerOp } from '../ir/scene-dsl.ts';
import { applyEasing, clamp01, sampleNumTrack } from './tracks.ts';

const REORDER_TIME = 0.34; // s for rows to slide to their new places
const SHOW_TIME = 0.25; // s for the HUD to fade back in after a shot without it
const BEAT_STEP = 1 / 60; // s
const BEAT_STRESS = 0.2; // no heartbeat below this
const BEAT_BPM_CALM = 66;
const BEAT_BPM_PANIC = 156;
const SECOND_THUMP = 0.15; // s after the first
const THUMP_DECAY = 11; // per second

export interface EvaluatedLedgerRow {
  readonly id: number;
  readonly label: string;
  readonly value: string;
  readonly age: number; // s since written
  readonly staleFor: number | null; // s since it went stale
  readonly conflictFor: number | null;
  readonly changedFor: number | null; // live rows: s since the value last moved
  readonly slot: number; // place in the list, 0 at the top; fractional while sliding
  readonly rank: number; // place it is heading for
  readonly enter: number; // 0 just arriving .. 1 in
}

export interface EvaluatedHud {
  readonly title: string;
  readonly countLabel: string;
  readonly liveTitle: string;
  readonly liveLines: readonly string[];
  readonly opacity: number;
  readonly clockMin: number;
  readonly polls: number;
  readonly stress: number;
  readonly pulse: number; // 0..1, the heartbeat
  readonly mode: 'notes' | 'live';
  readonly modeFor: number; // s since the mode began
  readonly rows: readonly EvaluatedLedgerRow[];
  readonly notes: number; // written so far
  readonly stale: number; // gone stale so far
}

interface Row {
  id: number;
  key: string;
  label: string;
  value: string;
  score: number;
  born: number;
  staleAt: number | null;
  conflictAt: number | null;
  changedAt: number | null;
}

interface Ledger {
  mode: 'notes' | 'live';
  modeAt: number;
  rows: Row[]; // in display order
  notes: number;
  stale: number;
  lastAt: number; // when the last op applied
}

function replay(ops: readonly LedgerOp[], time: number): Ledger {
  const led: Ledger = { mode: 'notes', modeAt: 0, rows: [], notes: 0, stale: 0, lastAt: -1 };
  let nextId = 0;
  const latest = (key: string) => led.rows.find((r) => r.key === key);
  for (const op of ops) {
    if (op.at > time) break;
    led.lastAt = op.at;
    if (op.op === 'live') {
      led.mode = 'live';
      led.modeAt = op.at;
      led.rows = [];
      led.notes = 0; // the day's paper is thrown away
      led.stale = 0;
    } else if (op.op === 'note') {
      led.notes++;
      led.rows.unshift({
        id: nextId++, key: op.key, label: op.label, value: op.value, score: 0,
        born: op.at, staleAt: null, conflictAt: null, changedAt: null,
      });
    } else if (op.op === 'stale') {
      const row = led.rows.find((r) => r.key === op.key && r.staleAt === null);
      if (row) {
        row.staleAt = op.at;
        led.stale++;
      }
    } else if (op.op === 'conflict') {
      for (const k of op.keys) {
        const row = latest(k);
        if (row) row.conflictAt = op.at;
      }
    } else {
      const row = latest(op.key);
      if (row) {
        if (row.value !== op.value || row.score !== op.score) row.changedAt = op.at;
        row.value = op.value;
        row.score = op.score;
      } else {
        led.rows.push({
          id: nextId++, key: op.key, label: op.label, value: op.value, score: op.score,
          born: op.at, staleAt: null, conflictAt: null, changedAt: null,
        });
      }
      led.rows.sort((a, b) => b.score - a.score);
    }
  }
  return led;
}

const beatCache = new WeakMap<CompiledHud, number[]>();

/** Scene times of the first thump of each heartbeat; quicker the higher the stress. */
export function heartbeatTimes(scene: CompiledScene): readonly number[] {
  const hud = scene.hud;
  if (!hud) return [];
  let beats = beatCache.get(hud);
  if (beats) return beats;
  beats = [];
  let phase = 1; // so the first beat lands as soon as stress is high enough
  for (let t = 0; t < scene.duration; t += BEAT_STEP) {
    const stress = sampleNumTrack(hud.stress, t);
    if (stress < BEAT_STRESS) {
      phase = 1;
      continue;
    }
    const bpm = BEAT_BPM_CALM + (BEAT_BPM_PANIC - BEAT_BPM_CALM) * clamp01(stress);
    phase += (bpm / 60) * BEAT_STEP;
    if (phase >= 1) {
      phase -= 1;
      beats.push(t);
    }
  }
  beatCache.set(hud, beats);
  return beats;
}

function pulseAt(scene: CompiledScene, time: number, stress: number): number {
  if (stress < BEAT_STRESS) return 0;
  let last = -10;
  for (const b of heartbeatTimes(scene)) {
    if (b > time) break;
    last = b;
  }
  const since = time - last;
  const first = Math.exp(-since * THUMP_DECAY);
  const second = since >= SECOND_THUMP ? Math.exp(-(since - SECOND_THUMP) * THUMP_DECAY) * 0.7 : 0;
  return clamp01(Math.max(first, second));
}

export function evaluateHud(
  scene: CompiledScene,
  time: number,
  shot: CompiledShot,
  prevShot: CompiledShot | null,
  shotLocal: number,
): EvaluatedHud | null {
  const hud = scene.hud;
  if (!hud) return null;
  const stress = clamp01(sampleNumTrack(hud.stress, time));
  const now = replay(hud.ledger, time);
  const before = replay(hud.ledger, now.lastAt - 1e-6);
  const slide = applyEasing(clamp01((time - now.lastAt) / REORDER_TIME), 'ease-in-out-cubic');
  const wasAt = new Map(before.mode === now.mode ? before.rows.map((r, i) => [r.id, i] as const) : []);

  const rows = now.rows.map((r, rank): EvaluatedLedgerRow => {
    const from = wasAt.get(r.id) ?? rank;
    return {
      id: r.id,
      label: r.label,
      value: r.value,
      age: time - r.born,
      staleFor: r.staleAt === null ? null : time - r.staleAt,
      conflictFor: r.conflictAt === null ? null : time - r.conflictAt,
      changedFor: r.changedAt === null ? null : time - r.changedAt,
      slot: from + (rank - from) * slide,
      rank,
      enter: clamp01((time - r.born) / REORDER_TIME),
    };
  });

  let opacity = shot.hud ? 1 : 0;
  if (shot.hud && prevShot && !prevShot.hud) opacity = clamp01(shotLocal / SHOW_TIME);

  return {
    opacity,
    title: hud.title,
    countLabel: hud.countLabel,
    liveTitle: hud.liveTitle,
    liveLines: hud.liveLines,
    clockMin: sampleNumTrack(hud.clock, time),
    polls: Math.floor(sampleNumTrack(hud.polls, time)),
    stress,
    pulse: pulseAt(scene, time, stress),
    mode: now.mode,
    modeFor: time - now.modeAt,
    rows,
    notes: now.notes,
    stale: now.stale,
  };
}
