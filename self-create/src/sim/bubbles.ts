/**
 * Which speech and thought balloons are up at a moment, and how far into
 * popping up or away each is. Pure, on the scene's own clock, so a balloon can
 * stay put across a cut. Where its tail points is worked out when it's drawn,
 * once the camera is known.
 */
import type { CompiledBubble, CompiledScene } from '../ir/scene-dsl.ts';
import { applyEasing, clamp01 } from './tracks.ts';

const POP_TIME = 0.2; // s to spring up
const LEAVE_TIME = 0.12; // s to shrink away
const POP_FROM = 0.45; // size it springs from

export interface EvaluatedBubble {
  readonly bubble: CompiledBubble;
  readonly age: number; // s since it appeared
  readonly scale: number;
  readonly opacity: number;
}

export function evaluateBubbles(scene: CompiledScene, time: number): EvaluatedBubble[] {
  const out: EvaluatedBubble[] = [];
  for (const bubble of scene.bubbles) {
    if (time < bubble.from || time >= bubble.to) continue;
    const age = time - bubble.from;
    const stay = clamp01((bubble.to - time) / LEAVE_TIME);
    const pop = applyEasing(clamp01(age / POP_TIME), 'ease-out-back');
    out.push({
      bubble,
      age,
      scale: (POP_FROM + (1 - POP_FROM) * pop) * (0.9 + 0.1 * stay),
      opacity: clamp01(age / (POP_TIME * 0.35)) * stay,
    });
  }
  return out;
}
