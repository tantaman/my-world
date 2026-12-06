/**
 * The looks a film can be drawn in. A look is how the same cast, set and light
 * are put on the screen: `cel` is the storybook look the game was made with
 * (3-band cel shading, ink outlines tinted to each colour); `linocut` is a
 * block print in two inks on paper.
 *
 * A film names a look (`defscene :look`), and each shot may name another
 * (`shot :look`), so a film can change how it is drawn at a cut. It may also
 * give the look as a map, to bend it:
 *
 *   :look :linocut
 *   :look {:is :linocut :amount 1.0 :paper (rgb "#c9a274") :ink (rgb "#241c13") :hatch 1.2}
 *
 * This file is pure data, with no renderer in it: the renderer reads what a
 * look is called and what it starts from, and nothing else here.
 */
import type { Vec3Tuple } from './scene-dsl.ts';

export const LOOK_NAMES = ['cel', 'linocut'] as const;
export type LookName = (typeof LOOK_NAMES)[number];

export function isLookName(name: string): name is LookName {
  return (LOOK_NAMES as readonly string[]).includes(name);
}

/** What a look starts from, where a film doesn't say (sRGB, 0..1). */
export interface LookDefaults {
  /** The paper: where nothing is inked. */
  readonly paper: Vec3Tuple;
  /** The ink: the one colour every mark is made in. */
  readonly ink: Vec3Tuple;
  /** How many hatch lines to a metre of surface, near enough, at hatch 1. */
  readonly hatchPerMetre: number;
}

export const LINOCUT_DEFAULTS: LookDefaults = {
  paper: [0.79, 0.64, 0.45], // kraft
  ink: [0.13, 0.1, 0.07], // a brown black
  hatchPerMetre: 20,
};
