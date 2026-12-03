export interface Span {
  readonly file: string;
  readonly offset: number;
  readonly len: number;
  readonly line: number;
  readonly col: number;
}

export type EvalPhase = 'read' | 'expand' | 'eval' | 'validate';

export type ErrorCode =
  | 'err/syntax'
  | 'err/unbound'
  | 'err/type'
  | 'err/arity'
  | 'err/div-by-zero'
  | 'err/non-finite'
  | 'err/index'
  | 'err/invalid-form'
  | 'err/invalid-destructure'
  | 'err/invalid-recur'
  | 'err/unknown-key'
  | 'err/domain'
  | 'err/user'
  // Uncatchable sandbox traps:
  | 'err/out-of-fuel'
  | 'err/out-of-memory'
  | 'err/stack-overflow'
  | 'err/capability-denied';

export const TRAP_CODES: ReadonlySet<string> = new Set<ErrorCode>([
  'err/out-of-fuel',
  'err/out-of-memory',
  'err/stack-overflow',
  'err/capability-denied',
]);

export interface Diagnostic {
  readonly code: string;
  readonly message: string;
  readonly phase: EvalPhase;
  readonly trap: boolean;
  readonly span?: Span;
  readonly path?: readonly string[];
  readonly expected?: readonly string[];
  readonly hint?: string;
}

export class SclError extends Error {
  readonly code: string;
  readonly phase: EvalPhase;
  readonly trap: boolean;
  readonly span?: Span;
  readonly path?: readonly string[];
  readonly expected?: readonly string[];
  readonly hint?: string;

  constructor(opts: {
    code: string;
    message: string;
    phase?: EvalPhase;
    trap?: boolean;
    span?: Span;
    path?: readonly string[];
    expected?: readonly string[];
    hint?: string;
  }) {
    super(opts.message);
    this.name = 'SclError';
    this.code = opts.code;
    this.phase = opts.phase ?? 'eval';
    this.trap = opts.trap ?? TRAP_CODES.has(opts.code);
    this.span = opts.span;
    this.path = opts.path;
    this.expected = opts.expected;
    this.hint = opts.hint;
  }

  withSpan(span: Span | undefined): SclError {
    if (this.span || !span) return this;
    return new SclError({
      code: this.code,
      message: this.message,
      phase: this.phase,
      trap: this.trap,
      span,
      path: this.path,
      expected: this.expected,
      hint: this.hint,
    });
  }

  withPhase(phase: EvalPhase): SclError {
    if (this.phase === phase) return this;
    return new SclError({
      code: this.code,
      message: this.message,
      phase,
      trap: this.trap,
      span: this.span,
      path: this.path,
      expected: this.expected,
      hint: this.hint,
    });
  }

  toDiagnostic(): Diagnostic {
    const diag: Diagnostic = {
      code: this.code,
      message: this.message,
      phase: this.phase,
      trap: this.trap,
      ...(this.span ? { span: this.span } : {}),
      ...(this.path ? { path: this.path } : {}),
      ...(this.expected ? { expected: this.expected } : {}),
      ...(this.hint ? { hint: this.hint } : {}),
    };
    return diag;
  }
}

// WeakMap attaches optional source spans to parsed Val objects without
// polluting value equality or serialization.
const spanTable = new WeakMap<object, Span>();

export function attachSpan<T extends object>(val: T, span: Span): T {
  spanTable.set(val, span);
  return val;
}

export function getSpan(val: object | null | undefined): Span | undefined {
  if (!val) return undefined;
  return spanTable.get(val);
}

export function formatDiagnostic(d: Diagnostic): string {
  const loc = d.span ? `${d.span.file}:${d.span.line}:${d.span.col}` : '<eval>';
  const lines = [`[${d.code}] (${d.phase}) ${loc}: ${d.message}`];
  if (d.path && d.path.length > 0) {
    lines.push(`  at: ${d.path.join(' -> ')}`);
  }
  if (d.expected && d.expected.length > 0) {
    lines.push(`  expected: ${d.expected.join(', ')}`);
  }
  if (d.hint) {
    lines.push(`  hint: ${d.hint}`);
  }
  return lines.join('\n');
}
