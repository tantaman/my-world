import { SclError } from './span.ts';
import type { Diagnostic, EvalPhase } from './span.ts';
import {
  ALL_CAPABILITIES,
  DEFAULT_EVAL_BUDGET,
  DEFAULT_HANDLER_BUDGET,
  EvalBudget,
  SeededRng,
} from './budget.ts';
import type { BudgetConfig, Capability } from './budget.ts';
import { NamespaceRegistry } from './env.ts';
import { Evaluator } from './eval.ts';
import { read } from './reader.ts';
import { installStdlib } from './stdlib.ts';
import { CORE_PRELUDE } from './prelude.ts';
import { NIL } from './value.ts';
import type { NativeFnImpl, Val } from './value.ts';

export interface RuntimeOptions {
  readonly seed?: number;
  readonly defaultBudget?: Partial<BudgetConfig>;
  readonly capabilities?: ReadonlySet<Capability>;
}

export interface EvalOptions {
  readonly file?: string;
  readonly ns?: string;
  readonly budget?: Partial<BudgetConfig>;
  readonly capabilities?: ReadonlySet<Capability>;
  readonly transactional?: boolean;
  readonly rngSeed?: number;
}

export interface EvalOk {
  readonly ok: true;
  readonly value: Val;
  readonly fuelUsed: number;
  readonly allocUsed: number;
  readonly ns: string;
  readonly warnings: readonly string[];
}

export interface EvalErr {
  readonly ok: false;
  readonly phase: EvalPhase;
  readonly error: Diagnostic;
  readonly fuelUsed: number;
  readonly allocUsed: number;
}

export type EvalResult = EvalOk | EvalErr;

export class SclRuntime {
  readonly registry: NamespaceRegistry;
  readonly evaluator: Evaluator;
  readonly defaultBudget: BudgetConfig;
  readonly capabilities: ReadonlySet<Capability>;
  private readonly rng: SeededRng;

  constructor(opts: RuntimeOptions = {}) {
    this.registry = new NamespaceRegistry();
    this.evaluator = new Evaluator(this.registry);
    this.defaultBudget = {
      ...DEFAULT_EVAL_BUDGET,
      ...opts.defaultBudget,
    };
    this.capabilities = opts.capabilities ?? ALL_CAPABILITIES;
    this.rng = new SeededRng(opts.seed ?? 0x5e1f_c7ea);

    installStdlib(this.registry);

    // Boot the core prelude written in SCL itself.
    const boot = this.eval(CORE_PRELUDE, {
      file: '<core/prelude.scl>',
      ns: 'core',
      transactional: false,
    });
    if (!boot.ok) {
      throw new Error(`Failed to load SCL core prelude: ${boot.error.message}`);
    }
  }

  /** Registers a native host builtin in any namespace (used by IR/Sim/World layers). */
  registerBuiltin(ns: string, name: string, impl: NativeFnImpl, doc?: string): void {
    this.registry.define(
      ns,
      name,
      {
        tag: 'fn',
        kind: 'native',
        name: ns === 'core' ? name : `${ns}/${name}`,
        impl,
        doc,
      },
      doc,
    );
  }

  /** Evaluates an SCL source string. Transactional by default (rolls back defs on error). */
  eval(source: string, opts: EvalOptions = {}): EvalResult {
    const file = opts.file ?? '<eval>';
    const transactional = opts.transactional ?? true;
    const budget = new EvalBudget({ ...this.defaultBudget, ...opts.budget });
    const capabilities = opts.capabilities ?? this.capabilities;
    const rng = opts.rngSeed !== undefined ? new SeededRng(opts.rngSeed) : this.rng;
    const snapshot = transactional ? this.registry.snapshot() : null;

    let forms: Val[];
    try {
      forms = read(source, file);
    } catch (err) {
      return this.wrapError(err, 'read', budget);
    }

    const ctx = this.evaluator.createContext({
      budget,
      capabilities,
      rng,
      currentNs: opts.ns ?? 'user',
    });

    try {
      let last: Val = NIL;
      for (const form of forms) {
        last = this.evaluator.evalForm(form, null, ctx, false);
      }
      return {
        ok: true,
        value: last,
        fuelUsed: budget.fuelUsed,
        allocUsed: budget.allocUsed,
        ns: ctx.currentNs,
        warnings: ctx.warnings,
      };
    } catch (err) {
      if (snapshot) {
        this.registry.restore(snapshot);
      }
      return this.wrapError(err, 'eval', budget);
    }
  }

  /**
   * Invokes a compiled SCL closure (e.g. an entity's :tick or :on-hit handler)
   * with strict per-handler fuel/memory caps and an explicit seeded RNG stream.
   */
  invoke(
    fn: Val,
    args: readonly Val[],
    opts: {
      budget?: Partial<BudgetConfig>;
      capabilities?: ReadonlySet<Capability>;
      rngSeed?: number;
      ns?: string;
    } = {},
  ): EvalResult {
    const budget = new EvalBudget({ ...DEFAULT_HANDLER_BUDGET, ...opts.budget });
    const ctx = this.evaluator.createContext({
      budget,
      capabilities: opts.capabilities ?? this.capabilities,
      rng: opts.rngSeed !== undefined ? new SeededRng(opts.rngSeed) : this.rng,
      currentNs: opts.ns ?? 'user',
    });

    try {
      const value = this.evaluator.invokeValue(fn, args, ctx);
      return {
        ok: true,
        value,
        fuelUsed: budget.fuelUsed,
        allocUsed: budget.allocUsed,
        ns: ctx.currentNs,
        warnings: ctx.warnings,
      };
    } catch (err) {
      return this.wrapError(err, 'eval', budget);
    }
  }

  private wrapError(err: unknown, defaultPhase: EvalPhase, budget: EvalBudget): EvalErr {
    if (err instanceof SclError) {
      return {
        ok: false,
        phase: err.phase,
        error: err.toDiagnostic(),
        fuelUsed: budget.fuelUsed,
        allocUsed: budget.allocUsed,
      };
    }
    const msg = err instanceof Error ? err.message : String(err);
    const diag: Diagnostic = {
      code: 'err/internal',
      message: msg,
      phase: defaultPhase,
      trap: true,
    };
    return {
      ok: false,
      phase: defaultPhase,
      error: diag,
      fuelUsed: budget.fuelUsed,
      allocUsed: budget.allocUsed,
    };
  }
}
