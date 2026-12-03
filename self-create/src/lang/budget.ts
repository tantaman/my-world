import { SclError } from './span.ts';
import type { Span } from './span.ts';
import type { Val } from './value.ts';

export type Capability = 'read' | 'define' | 'spawn' | 'terrain' | 'world';

export const ALL_CAPABILITIES: ReadonlySet<Capability> = new Set<Capability>([
  'read',
  'define',
  'spawn',
  'terrain',
  'world',
]);

export interface BudgetConfig {
  readonly fuelLimit: number;
  readonly allocLimit: number;
  readonly maxDepth: number;
}

export const DEFAULT_EVAL_BUDGET: BudgetConfig = Object.freeze({
  fuelLimit: 250_000,
  allocLimit: 500_000,
  maxDepth: 128,
});

export const DEFAULT_MACRO_BUDGET: BudgetConfig = Object.freeze({
  fuelLimit: 100_000,
  allocLimit: 250_000,
  maxDepth: 128,
});

export const DEFAULT_HANDLER_BUDGET: BudgetConfig = Object.freeze({
  fuelLimit: 5_000,
  allocLimit: 25_000,
  maxDepth: 64,
});

/**
 * Deterministic 32-bit PRNG (Mulberry32 + FNV-1a label hashing).
 * Pure integer math — identical output across V8, SpiderMonkey, JSC, and Node.
 */
export class SeededRng {
  private state: number;

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x6d2b79f5;
  }

  /** Returns a float in [0, 1). */
  nextFloat(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a float in [min, max). */
  range(min: number, max: number): number {
    return min + this.nextFloat() * (max - min);
  }

  /** Returns an integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(this.nextFloat() * (hi - lo + 1));
  }

  /** Returns true with probability p in [0, 1]. */
  chance(p: number): boolean {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return this.nextFloat() < p;
  }

  /** Deterministically derives an independent child stream from a string label. */
  fork(label: string): SeededRng {
    let h = (2166136261 ^ this.state) >>> 0;
    for (let i = 0; i < label.length; i++) {
      h ^= label.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return new SeededRng(h);
  }
}

export class EvalBudget {
  fuelUsed = 0;
  allocUsed = 0;
  depth = 0;
  readonly fuelLimit: number;
  readonly allocLimit: number;
  readonly maxDepth: number;

  constructor(config: Partial<BudgetConfig> = {}) {
    this.fuelLimit = config.fuelLimit ?? DEFAULT_EVAL_BUDGET.fuelLimit;
    this.allocLimit = config.allocLimit ?? DEFAULT_EVAL_BUDGET.allocLimit;
    this.maxDepth = config.maxDepth ?? DEFAULT_EVAL_BUDGET.maxDepth;
  }

  step(cost = 1, span?: Span): void {
    this.fuelUsed += cost;
    if (this.fuelUsed > this.fuelLimit) {
      throw new SclError({
        code: 'err/out-of-fuel',
        message: `Execution exceeded fuel limit (${this.fuelLimit} steps)`,
        trap: true,
        span,
        hint: 'Check for infinite loops/recursion or reduce work per script/tick.',
      });
    }
  }

  alloc(units = 1, span?: Span): void {
    this.allocUsed += units;
    if (this.allocUsed > this.allocLimit) {
      throw new SclError({
        code: 'err/out-of-memory',
        message: `Execution exceeded allocation budget (${this.allocLimit} units)`,
        trap: true,
        span,
        hint: 'Reduce collection/string sizes or unbounded growth in loops.',
      });
    }
  }

  enterFrame(span?: Span): void {
    this.depth++;
    if (this.depth > this.maxDepth) {
      throw new SclError({
        code: 'err/stack-overflow',
        message: `Call depth exceeded maximum (${this.maxDepth} frames)`,
        trap: true,
        span,
        hint: 'Use (loop [...] ... (recur ...)) for deep tail recursion.',
      });
    }
  }

  exitFrame(): void {
    this.depth--;
  }
}

export interface EvalContext {
  readonly budget: EvalBudget;
  readonly capabilities: ReadonlySet<Capability>;
  readonly rng: SeededRng;
  currentNs: string;
  gensymCounter: number;
  readonly warnings: string[];
  invoke(fn: Val, args: readonly Val[], callSpan?: Span): Val;
  macroexpand1(form: Val): { expanded: Val; changed: boolean };
  macroexpand(form: Val): Val;
  lookupDoc(sym: Val): string | null;
  requireCapability(cap: Capability, who: string, span?: Span): void;
}
