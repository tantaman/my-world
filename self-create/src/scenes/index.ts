import { TICK_CAST_SCL } from './tick-cast.ts';
import { TICK_MARKET_WORLD_SCL } from './tick-market-world.ts';
import { TICK_SCENE_SCL } from './tick-scene.ts';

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

export const SCENE_PRESETS: readonly ScenePreset[] = [TICK_SCENE_PRESET];

export const DEFAULT_SCENE_PRESET: ScenePreset = TICK_SCENE_PRESET;

export function findScenePreset(query: string | null | undefined): ScenePreset | undefined {
  if (!query) return undefined;
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  if (q === '1' || q === 'true' || q === 'tick' || q === 'tick-video' || q === 'rindle') {
    return TICK_SCENE_PRESET;
  }
  return SCENE_PRESETS.find((s) => s.id === q || s.id === `scene/${q}`);
}

export { TICK_CAST_SCL, TICK_MARKET_WORLD_SCL, TICK_SCENE_SCL };
