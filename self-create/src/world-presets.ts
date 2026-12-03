import { ROSTER, SHARED_AUDIO_SCL } from './roster.ts';

const frogSource = ROSTER.find((r) => r.id === 'being/sprocket-frog')!.source;
const kettleSource = ROSTER.find((r) => r.id === 'being/magma-kettle')!.source;
const shutterSource = ROSTER.find((r) => r.id === 'being/shutter-bug')!.source;

/**
 * Complete playable starter world authored in pure SCL (composing original roster fighters):
 * - Procedural WebAudio sounds (`defsound`)
 * - Projectiles (`defprojectile`)
 * - Phased Action Abilities (`defability`)
 * - Articulated rigged Beings (`defbeing`):
 *   - :being/sprocket-frog (Player — biped gait, springy scarf, plunger smack, lily disc, lily hop)
 *   - :being/magma-kettle  (Boss — heavy waddle gait, springy lid cap, telegraphed boil slam, 2-phase enrage)
 *   - :being/shutter-bug   (Skittering ranged bot — 4-leg spider gait, flash burst, strafing AI)
 */
export const STARTER_WORLD_SCL = `
${SHARED_AUDIO_SCL}
${frogSource}
${kettleSource}
${shutterSource}

(ns workshop.arena)
(world/spawn :being/sprocket-frog {:at [0 0 5.5] :yaw 180 :player? true :faction :player})
(world/spawn :being/magma-kettle {:at [0 0 -4.0] :yaw 0 :faction :enemy :tag :encounter})
`;
