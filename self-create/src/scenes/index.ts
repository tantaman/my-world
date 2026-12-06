import type { Diagnostic, EvalResult } from '../lang/index.ts';
import { directionMistakes } from '../sim/index.ts';
import type { GameWorld } from '../sim/index.ts';
import { FILM_PRELUDE_SCL } from '../film/prelude.ts';
import { PROP_SHELF_SCL } from '../film/prop-shelf.ts';
import { TICK_CAST_SCL } from './tick-cast.ts';
import { TICK_MARKET_WORLD_SCL } from './tick-market-world.ts';
import { TICK_SCENE_SCL } from './tick-scene.ts';
import { TOWARDS_CAST_SCL } from './towards-cast.ts';
import { TOWARDS_WORLD_SCL } from './towards-world.ts';
import { TOWARDS_SCENE_SCL } from './towards-scene.ts';
import { LISTENER_CAST_SCL } from './listener-cast.ts';
import { LISTENER_WORLD_SCL } from './listener-world.ts';
import { LISTENER_SCENE_SCL } from './listener-scene.ts';

export interface ScenePreset {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly duration: number;
  readonly swatch: string;
  readonly worldId: string;
  readonly castSource: string;
  readonly worldSource: string;
  readonly sceneSource: string;
}

export const TICK_SCENE_PRESET: ScenePreset = {
  id: 'scene/tick-rindle',
  name: 'Tick — Rindle Short',
  label: 'Tick (76s)',
  duration: 76.0,
  swatch: '#ff4d00',
  worldId: 'world/tick-market-plaza',
  castSource: TICK_CAST_SCL,
  worldSource: TICK_MARKET_WORLD_SCL,
  sceneSource: TICK_SCENE_SCL,
};

export const TOWARDS_SCENE_PRESET: ScenePreset = {
  id: 'scene/towards-what',
  name: 'Towards What?',
  label: 'Towards What? (50s)',
  duration: 49.7,
  swatch: '#5f7891',
  worldId: 'world/towards-campus',
  castSource: TOWARDS_CAST_SCL,
  worldSource: TOWARDS_WORLD_SCL,
  sceneSource: TOWARDS_SCENE_SCL,
};

export const LISTENER_SCENE_PRESET: ScenePreset = {
  id: 'scene/the-listener',
  name: 'The Listener',
  label: 'The Listener (linocut)',
  duration: 347.8,
  swatch: '#1e1a24',
  worldId: 'world/listener-village',
  castSource: LISTENER_CAST_SCL,
  worldSource: LISTENER_WORLD_SCL,
  sceneSource: LISTENER_SCENE_SCL,
};

/**
 * Evaluates everything a film is made of, in order: what every film starts
 * with, its cast, its set, then the scene (or an edited copy of it). Stops at
 * the first that fails, and says which.
 */
export function loadScenePreset(
  world: GameWorld,
  preset: ScenePreset,
  sceneSource: string = preset.sceneSource,
): { ok: true } | { ok: false; part: string; result: Extract<EvalResult, { ok: false }> } {
  const parts: [string, string][] = [
    ['film-prelude.scl', FILM_PRELUDE_SCL],
    ['prop-shelf.scl', PROP_SHELF_SCL],
    [`${preset.id}-cast.scl`, preset.castSource],
    [`${preset.worldId}.scl`, preset.worldSource],
    [`${preset.id}.scl`, sceneSource],
  ];
  for (const [part, source] of parts) {
    const result = world.evalScript(source, part);
    if (!result.ok) return { ok: false, part, result };
  }
  // A pose or framing that names nothing would only fail once that shot came round.
  const scene = world.blueprints.scenes.get(preset.id);
  const mistakes = scene ? directionMistakes(scene, world.blueprints.beings) : [];
  if (mistakes.length > 0) {
    const error: Diagnostic = { code: 'err/unknown-key', phase: 'validate', trap: false, message: mistakes.join('\n') };
    return { ok: false, part: `${preset.id}.scl`, result: { ok: false, phase: 'validate', error, fuelUsed: 0, allocUsed: 0 } };
  }
  return { ok: true };
}

export const SCENE_PRESETS: readonly ScenePreset[] = [TICK_SCENE_PRESET, TOWARDS_SCENE_PRESET, LISTENER_SCENE_PRESET];

export const DEFAULT_SCENE_PRESET: ScenePreset = TICK_SCENE_PRESET;

export function findScenePreset(query: string | null | undefined): ScenePreset | undefined {
  if (!query) return undefined;
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  if (q === '1' || q === 'true' || q === 'tick' || q === 'tick-video' || q === 'rindle') {
    return TICK_SCENE_PRESET;
  }
  if (q === 'towards') return TOWARDS_SCENE_PRESET;
  if (q === 'listener') return LISTENER_SCENE_PRESET;
  return SCENE_PRESETS.find((s) => s.id === q || s.id === `scene/${q}`);
}

export { TICK_CAST_SCL, TICK_MARKET_WORLD_SCL, TICK_SCENE_SCL };
