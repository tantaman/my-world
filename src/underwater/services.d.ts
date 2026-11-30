// What underwater provides to the game, and so what `game.underwater` is for
// the features that come after it. Its index.js is still JavaScript, which is
// why this is said here and not beside it.

declare module '../game/game.ts' {
  interface Services {
    underwater: {
      // Nothing grows on the bed where clear(x, z) is true; undefined: not known yet.
      keepClear(clear: (x: number, z: number) => boolean | undefined): void;
      find(kind?: string, options?: { x?: number; z?: number; depth?: number; reach?: number }): { x: number; z: number; depth: number } | null;
      spawn(kind: string): string;
      fish(): unknown[];
      sea(x: number, z: number): boolean;
      readonly under: boolean;
      readonly bubbles: number;
    };
  }
}
export {};
