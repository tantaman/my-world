/** Compiles the "Tick" scene in Node, for the tools that build its sound. */
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SELF_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => join(SELF_DIR, 'src', p);
const { GameWorld } = await import(src('sim/index.ts'));
const { ROSTER, SHARED_AUDIO_SCL } = await import(src('roster.ts'));
const { TICK_SCENE_PRESET, loadScenePreset } = await import(src('scenes/index.ts'));
const { formatDiagnostic } = await import(src('lang/index.ts'));

export function loadScene() {
  const world = new GameWorld({ seed: 1 });
  const run = (source, name) => {
    const r = world.evalScript(source, name);
    if (!r.ok) throw new Error(formatDiagnostic(r.error));
  };
  run(SHARED_AUDIO_SCL, 'shared-audio.scl');
  for (const id of ['being/sprocket-frog', 'being/magma-kettle', 'being/toaster-knight']) {
    run(ROSTER.find((r) => r.id === id).source, id);
  }
  const loaded = loadScenePreset(world, TICK_SCENE_PRESET);
  if (!loaded.ok) throw new Error(`${loaded.part}: ${formatDiagnostic(loaded.result.error)}`);
  return world.blueprints.scenes.get('scene/tick-rindle');
}
