/** Compiles "The Listener" in Node, for the tools that build its sound. */
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SELF_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => join(SELF_DIR, 'src', p);
const { GameWorld } = await import(src('sim/index.ts'));
const { LISTENER_SCENE_PRESET, loadScenePreset } = await import(src('scenes/index.ts'));
const { formatDiagnostic } = await import(src('lang/index.ts'));

export function loadScene() {
  const world = new GameWorld({ seed: 1 });
  const loaded = loadScenePreset(world, LISTENER_SCENE_PRESET);
  if (!loaded.ok) throw new Error(`${loaded.part}: ${formatDiagnostic(loaded.result.error)}`);
  return world.blueprints.scenes.get(LISTENER_SCENE_PRESET.id);
}

/** How a shot is made to fit its narration (tools/retime-listener.mjs): s before a line, s of quiet after it. */
export const LEAD = 0.5;
export const TAIL = 0.7;
