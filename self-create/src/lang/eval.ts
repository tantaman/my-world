import { SclError, getSpan } from './span.ts';
import type { Span } from './span.ts';
import type { Capability, EvalBudget, EvalContext, SeededRng } from './budget.ts';
import {
  NamespaceRegistry,
  extendLexical,
  lookupLexical,
  suggestSimilar,
} from './env.ts';
import {
  NIL,
  fullName,
  isTruthy,
  makeKey,
  makeList,
  makeMap,
  makeSet,
  makeStr,
  makeSym,
  makeVec,
  mapGet,
  mapHas,
  prStr,
  setHas,
  valTypeName,
} from './value.ts';
import type {
  ArityClause,
  ClosureFnVal,
  KeyVal,
  LexicalFrame,
  ListVal,
  MapEntry,
  MapVal,
  SymVal,
  Val,
  VecVal,
} from './value.ts';

const SPECIAL_FORMS: ReadonlySet<string> = new Set([
  'quote',
  'syntax-quote',
  'unquote',
  'unquote-splicing',
  'if',
  'do',
  'def',
  'let',
  'fn',
  'loop',
  'recur',
  'defmacro',
  'try',
  'catch',
  'ns',
  '&',
]);

class RecurSignal {
  readonly args: readonly Val[];
  readonly span?: Span;
  constructor(args: readonly Val[], span?: Span) {
    this.args = args;
    this.span = span;
  }
}

export class Evaluator {
  readonly registry: NamespaceRegistry;

  constructor(registry: NamespaceRegistry) {
    this.registry = registry;
  }

  createContext(opts: {
    budget: EvalBudget;
    capabilities: ReadonlySet<Capability>;
    rng: SeededRng;
    currentNs?: string;
  }): EvalContext {
    const self = this;
    const ctx: EvalContext = {
      budget: opts.budget,
      capabilities: opts.capabilities,
      rng: opts.rng,
      currentNs: opts.currentNs ?? 'user',
      gensymCounter: 0,
      warnings: [],
      invoke(fn: Val, args: readonly Val[], callSpan?: Span): Val {
        return self.invokeValue(fn, args, ctx, callSpan);
      },
      macroexpand1(form: Val): { expanded: Val; changed: boolean } {
        return self.macroexpand1(form, null, ctx);
      },
      macroexpand(form: Val): Val {
        return self.macroexpand(form, null, ctx);
      },
      lookupDoc(sym: Val): string | null {
        if (sym.tag !== 'sym') return null;
        const resolved = self.registry.resolve(ctx.currentNs, sym.ns, sym.name);
        if (!resolved) return null;
        if (resolved.entry.doc) return resolved.entry.doc;
        if (resolved.entry.value.tag === 'fn' && resolved.entry.value.doc) {
          return resolved.entry.value.doc;
        }
        return null;
      },
      requireCapability(cap: Capability, who: string, span?: Span): void {
        if (!ctx.capabilities.has(cap)) {
          throw new SclError({
            code: 'err/capability-denied',
            message: `${who} requires capability :cap/${cap}`,
            trap: true,
            span,
          });
        }
      },
    };
    return ctx;
  }

  evalForm(form: Val, env: LexicalFrame | null, ctx: EvalContext, inTail = false): Val {
    const span = getSpan(form);
    ctx.budget.step(1, span);

    switch (form.tag) {
      case 'nil':
      case 'bool':
      case 'int':
      case 'float':
      case 'str':
      case 'key':
      case 'fn':
      case 'handle':
        return form;

      case 'sym':
        return this.evalSym(form, env, ctx, span);

      case 'vec': {
        const items: Val[] = new Array(form.items.length);
        for (let i = 0; i < form.items.length; i++) {
          items[i] = this.evalForm(form.items[i], env, ctx, false);
        }
        ctx.budget.alloc(items.length + 1, span);
        return makeVec(items);
      }

      case 'map': {
        const pairs: MapEntry[] = new Array(form.entries.length);
        for (let i = 0; i < form.entries.length; i++) {
          const [k, v] = form.entries[i];
          const ek = this.evalForm(k, env, ctx, false);
          const ev = this.evalForm(v, env, ctx, false);
          pairs[i] = [ek, ev];
        }
        ctx.budget.alloc(pairs.length * 2 + 1, span);
        return makeMap(pairs);
      }

      case 'set': {
        const items: Val[] = new Array(form.items.length);
        for (let i = 0; i < form.items.length; i++) {
          items[i] = this.evalForm(form.items[i], env, ctx, false);
        }
        ctx.budget.alloc(items.length + 1, span);
        return makeSet(items);
      }

      case 'list':
        return this.evalList(form, env, ctx, inTail, span);
    }
  }

  private evalSym(sym: SymVal, env: LexicalFrame | null, ctx: EvalContext, span?: Span): Val {
    if (sym.ns === null) {
      const local = lookupLexical(env, sym.name);
      if (local !== undefined) return local;
    }
    const resolved = this.registry.resolve(ctx.currentNs, sym.ns, sym.name);
    if (resolved) return resolved.entry.value;

    const visible = this.registry.visibleNames(ctx.currentNs, sym.ns, env);
    const suggestion = suggestSimilar(fullName(sym), visible);
    throw new SclError({
      code: 'err/unbound',
      message: `Unbound symbol '${fullName(sym)}'`,
      span,
      hint: suggestion ? `Did you mean '${suggestion}'?` : undefined,
    });
  }

  private evalList(
    list: ListVal,
    env: LexicalFrame | null,
    ctx: EvalContext,
    inTail: boolean,
    span?: Span,
  ): Val {
    if (list.items.length === 0) return list;

    const head = list.items[0];
    if (head.tag === 'sym' && head.ns === null && lookupLexical(env, head.name) === undefined) {
      switch (head.name) {
        case 'quote': return this.evalQuote(list, span);
        case 'syntax-quote': return this.evalSyntaxQuoteForm(list, env, ctx, span);
        case 'if': return this.evalIf(list, env, ctx, inTail, span);
        case 'do': return this.evalDo(list.items.slice(1), env, ctx, inTail);
        case 'def': return this.evalDef(list, env, ctx, span);
        case 'let': return this.evalLet(list, env, ctx, inTail, span);
        case 'fn': return this.evalFn(list, env, ctx, false, span);
        case 'loop': return this.evalLoop(list, env, ctx, span);
        case 'recur': return this.evalRecur(list, env, ctx, inTail, span);
        case 'defmacro': return this.evalDefmacro(list, env, ctx, span);
        case 'try': return this.evalTry(list, env, ctx, inTail, span);
        case 'ns': return this.evalNs(list, ctx, span);
        case 'unquote':
        case 'unquote-splicing':
          throw new SclError({
            code: 'err/invalid-form',
            message: `'${head.name}' is only valid inside a syntax-quote (\`...)`,
            span,
          });
      }
    }

    // Macro call check
    if (head.tag === 'sym') {
      const macro = this.resolveMacro(head, env, ctx);
      if (macro) {
        const expanded = this.applyMacro(macro, list.items.slice(1), ctx, span);
        return this.evalForm(expanded, env, ctx, inTail);
      }
    }

    // Regular function / keyword / map / set invocation
    const callee = this.evalForm(head, env, ctx, false);
    const args: Val[] = new Array(list.items.length - 1);
    for (let i = 1; i < list.items.length; i++) {
      args[i - 1] = this.evalForm(list.items[i], env, ctx, false);
    }
    return this.invokeValue(callee, args, ctx, span);
  }

  private resolveMacro(sym: SymVal, env: LexicalFrame | null, ctx: EvalContext): ClosureFnVal | null {
    if (sym.ns === null && lookupLexical(env, sym.name) !== undefined) {
      return null;
    }
    const resolved = this.registry.resolve(ctx.currentNs, sym.ns, sym.name);
    if (resolved && resolved.entry.value.tag === 'fn' && resolved.entry.value.kind === 'closure' && resolved.entry.value.isMacro) {
      return resolved.entry.value;
    }
    return null;
  }

  private applyMacro(macro: ClosureFnVal, rawArgs: readonly Val[], ctx: EvalContext, span?: Span): Val {
    try {
      return this.invokeClosure(macro, rawArgs, ctx, span);
    } catch (err) {
      if (err instanceof SclError) {
        throw err.withPhase('expand').withSpan(span);
      }
      throw err;
    }
  }

  macroexpand1(form: Val, env: LexicalFrame | null, ctx: EvalContext): { expanded: Val; changed: boolean } {
    if (form.tag !== 'list' || form.items.length === 0) {
      return { expanded: form, changed: false };
    }
    const head = form.items[0];
    if (head.tag !== 'sym') return { expanded: form, changed: false };
    const macro = this.resolveMacro(head, env, ctx);
    if (!macro) return { expanded: form, changed: false };
    const expanded = this.applyMacro(macro, form.items.slice(1), ctx, getSpan(form));
    return { expanded, changed: true };
  }

  macroexpand(form: Val, env: LexicalFrame | null, ctx: EvalContext): Val {
    let cur = form;
    while (true) {
      const { expanded, changed } = this.macroexpand1(cur, env, ctx);
      if (!changed) return cur;
      cur = expanded;
    }
  }

  // ── Special Forms ──────────────────────────────────────────────────────

  private evalQuote(list: ListVal, span?: Span): Val {
    if (list.items.length !== 2) {
      throw new SclError({
        code: 'err/arity',
        message: `quote expects 1 argument, got ${list.items.length - 1}`,
        span,
      });
    }
    return list.items[1];
  }

  private evalSyntaxQuoteForm(list: ListVal, env: LexicalFrame | null, ctx: EvalContext, span?: Span): Val {
    if (list.items.length !== 2) {
      throw new SclError({
        code: 'err/arity',
        message: `syntax-quote expects 1 argument, got ${list.items.length - 1}`,
        span,
      });
    }
    const gensyms = new Map<string, SymVal>();
    return this.expandSyntaxQuote(list.items[1], env, ctx, gensyms);
  }

  private expandSyntaxQuote(
    form: Val,
    env: LexicalFrame | null,
    ctx: EvalContext,
    gensyms: Map<string, SymVal>,
  ): Val {
    const span = getSpan(form);
    ctx.budget.step(1, span);

    if (form.tag === 'list' && form.items.length > 0 && form.items[0].tag === 'sym' && form.items[0].ns === null) {
      if (form.items[0].name === 'unquote') {
        if (form.items.length !== 2) {
          throw new SclError({ code: 'err/arity', message: 'unquote expects 1 argument', span });
        }
        return this.evalForm(form.items[1], env, ctx, false);
      }
      if (form.items[0].name === 'unquote-splicing') {
        throw new SclError({
          code: 'err/invalid-form',
          message: 'unquote-splicing (~@) is only valid inside a list, vector, or set',
          span,
        });
      }
    }

    switch (form.tag) {
      case 'sym': {
        if (form.ns === null && form.name.endsWith('#') && form.name.length > 1) {
          let gen = gensyms.get(form.name);
          if (!gen) {
            ctx.gensymCounter++;
            gen = makeSym(`${form.name.slice(0, -1)}__${ctx.gensymCounter}`);
            gensyms.set(form.name, gen);
          }
          return gen;
        }
        if (form.ns !== null || SPECIAL_FORMS.has(form.name)) {
          return form;
        }
        const resolved = this.registry.resolve(ctx.currentNs, null, form.name);
        if (resolved) {
          return makeSym(resolved.name, resolved.ns);
        }
        return form;
      }

      case 'list': {
        const out = this.expandSyntaxQuoteSeq(form.items, env, ctx, gensyms, span);
        ctx.budget.alloc(out.length + 1, span);
        return makeList(out);
      }

      case 'vec': {
        const out = this.expandSyntaxQuoteSeq(form.items, env, ctx, gensyms, span);
        ctx.budget.alloc(out.length + 1, span);
        return makeVec(out);
      }

      case 'set': {
        const out = this.expandSyntaxQuoteSeq(form.items, env, ctx, gensyms, span);
        ctx.budget.alloc(out.length + 1, span);
        return makeSet(out);
      }

      case 'map': {
        const pairs: MapEntry[] = [];
        for (const [k, v] of form.entries) {
          const ek = this.expandSyntaxQuote(k, env, ctx, gensyms);
          const ev = this.expandSyntaxQuote(v, env, ctx, gensyms);
          pairs.push([ek, ev]);
        }
        ctx.budget.alloc(pairs.length * 2 + 1, span);
        return makeMap(pairs);
      }

      default:
        return form;
    }
  }

  private expandSyntaxQuoteSeq(
    items: readonly Val[],
    env: LexicalFrame | null,
    ctx: EvalContext,
    gensyms: Map<string, SymVal>,
    parentSpan?: Span,
  ): Val[] {
    const out: Val[] = [];
    for (const item of items) {
      if (
        item.tag === 'list' &&
        item.items.length > 0 &&
        item.items[0].tag === 'sym' &&
        item.items[0].ns === null &&
        item.items[0].name === 'unquote-splicing'
      ) {
        if (item.items.length !== 2) {
          throw new SclError({ code: 'err/arity', message: 'unquote-splicing expects 1 argument', span: getSpan(item) ?? parentSpan });
        }
        const spliced = this.evalForm(item.items[1], env, ctx, false);
        if (spliced.tag === 'nil') continue;
        if (spliced.tag === 'list' || spliced.tag === 'vec' || spliced.tag === 'set') {
          for (const el of spliced.items) out.push(el);
        } else {
          throw new SclError({
            code: 'err/type',
            message: `unquote-splicing (~@) expected a sequence or nil, got ${valTypeName(spliced)}`,
            span: getSpan(item) ?? parentSpan,
          });
        }
      } else {
        out.push(this.expandSyntaxQuote(item, env, ctx, gensyms));
      }
    }
    return out;
  }

  private evalIf(
    list: ListVal,
    env: LexicalFrame | null,
    ctx: EvalContext,
    inTail: boolean,
    span?: Span,
  ): Val {
    if (list.items.length < 3 || list.items.length > 4) {
      throw new SclError({
        code: 'err/arity',
        message: `if expects 2 or 3 arguments, got ${list.items.length - 1}`,
        span,
      });
    }
    const cond = this.evalForm(list.items[1], env, ctx, false);
    if (isTruthy(cond)) {
      return this.evalForm(list.items[2], env, ctx, inTail);
    }
    if (list.items.length === 4) {
      return this.evalForm(list.items[3], env, ctx, inTail);
    }
    return NIL;
  }

  private evalDo(exprs: readonly Val[], env: LexicalFrame | null, ctx: EvalContext, inTail: boolean): Val {
    if (exprs.length === 0) return NIL;
    for (let i = 0; i < exprs.length - 1; i++) {
      this.evalForm(exprs[i], env, ctx, false);
    }
    return this.evalForm(exprs[exprs.length - 1], env, ctx, inTail);
  }

  private evalDef(list: ListVal, env: LexicalFrame | null, ctx: EvalContext, span?: Span): Val {
    if (list.items.length < 3 || list.items.length > 4) {
      throw new SclError({
        code: 'err/arity',
        message: `def expects (def name value) or (def name "doc" value), got ${list.items.length - 1} args`,
        span,
      });
    }
    const sym = list.items[1];
    if (sym.tag !== 'sym' || sym.ns !== null) {
      throw new SclError({
        code: 'err/invalid-form',
        message: `def name must be an unqualified symbol, got ${prStr(sym)}`,
        span: getSpan(sym) ?? span,
      });
    }
    let doc: string | undefined;
    let valExpr: Val;
    if (list.items.length === 4) {
      const docVal = list.items[2];
      if (docVal.tag !== 'str') {
        throw new SclError({
          code: 'err/type',
          message: `def docstring must be a string, got ${valTypeName(docVal)}`,
          span: getSpan(docVal) ?? span,
        });
      }
      doc = docVal.value;
      valExpr = list.items[3];
    } else {
      valExpr = list.items[2];
    }
    const val = this.evalForm(valExpr, env, ctx, false);
    this.registry.define(ctx.currentNs, sym.name, val, doc);
    return val;
  }

  private evalLet(
    list: ListVal,
    env: LexicalFrame | null,
    ctx: EvalContext,
    inTail: boolean,
    span?: Span,
  ): Val {
    if (list.items.length < 2) {
      throw new SclError({
        code: 'err/arity',
        message: 'let expects a binding vector and body',
        span,
      });
    }
    const bindVec = list.items[1];
    if (bindVec.tag !== 'vec' || bindVec.items.length % 2 !== 0) {
      throw new SclError({
        code: 'err/invalid-form',
        message: 'let bindings must be a vector with an even number of forms',
        span: getSpan(bindVec) ?? span,
      });
    }

    let curEnv = env;
    for (let i = 0; i < bindVec.items.length; i += 2) {
      const pattern = bindVec.items[i];
      const val = this.evalForm(bindVec.items[i + 1], curEnv, ctx, false);
      const nextMap = new Map<string, Val>();
      this.bindPattern(pattern, val, curEnv, ctx, nextMap);
      curEnv = extendLexical(curEnv, nextMap);
    }

    return this.evalDo(list.items.slice(2), curEnv, ctx, inTail);
  }

  private parseFnClauses(
    rawForms: readonly Val[],
    who: string,
    span?: Span,
  ): { name: string | null; doc?: string; clauses: ArityClause[] } {
    let idx = 0;
    let name: string | null = null;
    let doc: string | undefined;

    if (idx < rawForms.length && rawForms[idx].tag === 'sym') {
      const s = rawForms[idx] as SymVal;
      if (s.ns !== null) {
        throw new SclError({ code: 'err/invalid-form', message: `${who} name must be unqualified`, span: getSpan(s) ?? span });
      }
      name = s.name;
      idx++;
    }

    if (who === 'defmacro' && idx < rawForms.length && rawForms[idx].tag === 'str') {
      doc = (rawForms[idx] as { tag: 'str'; value: string }).value;
      idx++;
    }

    if (idx >= rawForms.length) {
      throw new SclError({ code: 'err/invalid-form', message: `${who} is missing parameter vector`, span });
    }

    const first = rawForms[idx];
    if (first.tag === 'vec') {
      const parsed = this.parseParamVec(first, who);
      return {
        name,
        doc,
        clauses: [{ ...parsed, body: rawForms.slice(idx + 1) }],
      };
    }

    // Multi-arity: (fn ([x] ...) ([x y] ...))
    const clauses: ArityClause[] = [];
    for (let i = idx; i < rawForms.length; i++) {
      const clause = rawForms[i];
      if (clause.tag !== 'list' || clause.items.length === 0 || clause.items[0].tag !== 'vec') {
        throw new SclError({
          code: 'err/invalid-form',
          message: `${who} multi-arity clause must be ([params...] body...)`,
          span: getSpan(clause) ?? span,
        });
      }
      const parsed = this.parseParamVec(clause.items[0], who);
      clauses.push({ ...parsed, body: clause.items.slice(1) });
    }
    return { name, doc, clauses };
  }

  private parseParamVec(vec: VecVal, who: string): { params: readonly Val[]; restParam: Val | null } {
    const params: Val[] = [];
    let restParam: Val | null = null;
    for (let i = 0; i < vec.items.length; i++) {
      const p = vec.items[i];
      if (p.tag === 'sym' && p.ns === null && p.name === '&') {
        if (i + 2 !== vec.items.length) {
          throw new SclError({
            code: 'err/invalid-form',
            message: `${who} '&' must be followed by a single rest parameter`,
            span: getSpan(vec),
          });
        }
        restParam = vec.items[i + 1];
        break;
      }
      params.push(p);
    }
    return { params, restParam };
  }

  private evalFn(
    list: ListVal,
    env: LexicalFrame | null,
    ctx: EvalContext,
    isMacro: boolean,
    span?: Span,
  ): ClosureFnVal {
    const parsed = this.parseFnClauses(list.items.slice(1), isMacro ? 'defmacro' : 'fn', span);
    ctx.budget.alloc(2, span);
    return {
      tag: 'fn',
      kind: 'closure',
      name: parsed.name,
      ns: ctx.currentNs,
      clauses: parsed.clauses,
      env,
      isMacro,
      doc: parsed.doc,
    };
  }

  private evalDefmacro(list: ListVal, env: LexicalFrame | null, ctx: EvalContext, span?: Span): Val {
    if (list.items.length < 3) {
      throw new SclError({
        code: 'err/arity',
        message: 'defmacro expects (defmacro name [params...] body...)',
        span,
      });
    }
    const nameForm = list.items[1];
    if (nameForm.tag !== 'sym' || nameForm.ns !== null) {
      throw new SclError({
        code: 'err/invalid-form',
        message: `defmacro name must be an unqualified symbol, got ${prStr(nameForm)}`,
        span: getSpan(nameForm) ?? span,
      });
    }
    const macroVal = this.evalFn(list, env, ctx, true, span);
    this.registry.define(ctx.currentNs, nameForm.name, macroVal, macroVal.doc);
    return macroVal;
  }

  private evalLoop(list: ListVal, env: LexicalFrame | null, ctx: EvalContext, span?: Span): Val {
    if (list.items.length < 2) {
      throw new SclError({ code: 'err/arity', message: 'loop expects a binding vector and body', span });
    }
    const bindVec = list.items[1];
    if (bindVec.tag !== 'vec' || bindVec.items.length % 2 !== 0) {
      throw new SclError({
        code: 'err/invalid-form',
        message: 'loop bindings must be a vector with an even number of forms',
        span: getSpan(bindVec) ?? span,
      });
    }

    const patterns: Val[] = [];
    let curEnv = env;
    for (let i = 0; i < bindVec.items.length; i += 2) {
      const pat = bindVec.items[i];
      patterns.push(pat);
      const val = this.evalForm(bindVec.items[i + 1], curEnv, ctx, false);
      const nextMap = new Map<string, Val>();
      this.bindPattern(pat, val, curEnv, ctx, nextMap);
      curEnv = extendLexical(curEnv, nextMap);
    }

    const body = list.items.slice(2);
    while (true) {
      try {
        return this.evalDo(body, curEnv, ctx, true);
      } catch (sig) {
        if (!(sig instanceof RecurSignal)) throw sig;
        if (sig.args.length !== patterns.length) {
          throw new SclError({
            code: 'err/arity',
            message: `recur expected ${patterns.length} arguments for loop, got ${sig.args.length}`,
            span: sig.span ?? span,
          });
        }
        ctx.budget.step(1, sig.span ?? span);
        const nextMap = new Map<string, Val>();
        for (let i = 0; i < patterns.length; i++) {
          this.bindPattern(patterns[i], sig.args[i], env, ctx, nextMap);
        }
        curEnv = extendLexical(env, nextMap);
      }
    }
  }

  private evalRecur(
    list: ListVal,
    env: LexicalFrame | null,
    ctx: EvalContext,
    inTail: boolean,
    span?: Span,
  ): Val {
    if (!inTail) {
      throw new SclError({
        code: 'err/invalid-recur',
        message: 'recur can only be used in tail position of loop or fn',
        span,
      });
    }
    const args: Val[] = new Array(list.items.length - 1);
    for (let i = 1; i < list.items.length; i++) {
      args[i - 1] = this.evalForm(list.items[i], env, ctx, false);
    }
    throw new RecurSignal(args, span);
  }

  private evalTry(
    list: ListVal,
    env: LexicalFrame | null,
    ctx: EvalContext,
    inTail: boolean,
    span?: Span,
  ): Val {
    const bodyExprs: Val[] = [];
    const catches: { code: string | null; bindSym: string; body: readonly Val[]; span?: Span }[] = [];

    for (let i = 1; i < list.items.length; i++) {
      const item = list.items[i];
      if (
        item.tag === 'list' &&
        item.items.length >= 3 &&
        item.items[0].tag === 'sym' &&
        item.items[0].ns === null &&
        item.items[0].name === 'catch'
      ) {
        const cSpan = getSpan(item) ?? span;
        if (item.items[1].tag === 'key') {
          if (item.items.length < 4 || item.items[2].tag !== 'sym' || item.items[2].ns !== null) {
            throw new SclError({
              code: 'err/invalid-form',
              message: 'catch expects (catch :err/code e body...) or (catch e body...)',
              span: cSpan,
            });
          }
          catches.push({
            code: fullName(item.items[1]),
            bindSym: item.items[2].name,
            body: item.items.slice(3),
            span: cSpan,
          });
        } else if (item.items[1].tag === 'sym' && item.items[1].ns === null) {
          catches.push({
            code: null,
            bindSym: item.items[1].name,
            body: item.items.slice(2),
            span: cSpan,
          });
        } else {
          throw new SclError({
            code: 'err/invalid-form',
            message: 'catch expects (catch :err/code e body...) or (catch e body...)',
            span: cSpan,
          });
        }
      } else {
        if (catches.length > 0) {
          throw new SclError({
            code: 'err/invalid-form',
            message: 'try body forms must appear before catch clauses',
            span: getSpan(item) ?? span,
          });
        }
        bodyExprs.push(item);
      }
    }

    try {
      return this.evalDo(bodyExprs, env, ctx, false);
    } catch (err) {
      if (err instanceof RecurSignal) throw err;
      if (!(err instanceof SclError)) throw err;
      // CRITICAL SANDBOX INVARIANT: sandbox traps can NEVER be caught by user code.
      if (err.trap) throw err;

      for (const c of catches) {
        if (c.code === null || c.code === err.code) {
          const errMap = makeMap([
            [makeKey('code'), makeKey(err.code.includes('/') ? err.code.split('/')[1] : err.code, err.code.includes('/') ? err.code.split('/')[0] : null)],
            [makeKey('message'), makeStr(err.message)],
          ]);
          const nextMap = new Map<string, Val>();
          if (c.bindSym !== '_') nextMap.set(c.bindSym, errMap);
          return this.evalDo(c.body, extendLexical(env, nextMap), ctx, inTail);
        }
      }
      throw err;
    }
  }

  private evalNs(list: ListVal, ctx: EvalContext, span?: Span): Val {
    if (list.items.length < 2 || list.items[1].tag !== 'sym' || list.items[1].ns !== null) {
      throw new SclError({
        code: 'err/invalid-form',
        message: 'ns expects (ns namespace.name (:require ...))',
        span,
      });
    }
    const nsName = list.items[1].name;
    this.registry.ensure(nsName);
    ctx.currentNs = nsName;

    for (let i = 2; i < list.items.length; i++) {
      const clause = list.items[i];
      if (clause.tag !== 'list' || clause.items.length === 0 || clause.items[0].tag !== 'key') {
        throw new SclError({
          code: 'err/invalid-form',
          message: `Invalid ns clause: ${prStr(clause)}`,
          span: getSpan(clause) ?? span,
          expected: ['(:require [other.ns :as alias :refer [sym]])'],
        });
      }
      const key = clause.items[0] as KeyVal;
      if (fullName(key) !== 'require') {
        throw new SclError({
          code: 'err/unknown-key',
          message: `Unsupported ns directive :${fullName(key)}`,
          span: getSpan(clause) ?? span,
          expected: [':require'],
        });
      }
      for (let j = 1; j < clause.items.length; j++) {
        const spec = clause.items[j];
        if (spec.tag === 'sym' && spec.ns === null) {
          this.registry.ensure(spec.name);
          continue;
        }
        if (spec.tag !== 'vec' || spec.items.length === 0 || spec.items[0].tag !== 'sym') {
          throw new SclError({
            code: 'err/invalid-form',
            message: `Invalid :require spec: ${prStr(spec)}`,
            span: getSpan(spec) ?? span,
          });
        }
        const targetNs = fullName(spec.items[0]);
        for (let k = 1; k < spec.items.length; k += 2) {
          const opt = spec.items[k];
          const val = spec.items[k + 1];
          if (!opt || opt.tag !== 'key' || !val) {
            throw new SclError({
              code: 'err/invalid-form',
              message: `Invalid :require option in ${prStr(spec)}`,
              span: getSpan(spec) ?? span,
            });
          }
          const optName = fullName(opt);
          if (optName === 'as') {
            if (val.tag !== 'sym' || val.ns !== null) {
              throw new SclError({ code: 'err/type', message: ':as expects an unqualified symbol', span: getSpan(val) ?? span });
            }
            this.registry.addAlias(nsName, val.name, targetNs);
          } else if (optName === 'refer') {
            if (val.tag === 'key' && fullName(val) === 'all') {
              const target = this.registry.get(targetNs);
              if (target) {
                for (const defName of target.defs.keys()) {
                  this.registry.addRefer(nsName, defName, targetNs, defName);
                }
              }
            } else if (val.tag === 'vec') {
              for (const sym of val.items) {
                if (sym.tag !== 'sym' || sym.ns !== null) {
                  throw new SclError({ code: 'err/type', message: ':refer vector expects unqualified symbols', span: getSpan(sym) ?? span });
                }
                this.registry.addRefer(nsName, sym.name, targetNs, sym.name);
              }
            } else {
              throw new SclError({ code: 'err/type', message: ':refer expects a vector of symbols or :all', span: getSpan(val) ?? span });
            }
          } else {
            throw new SclError({
              code: 'err/unknown-key',
              message: `Unknown :require option :${optName}`,
              span: getSpan(opt) ?? span,
              expected: [':as', ':refer'],
            });
          }
        }
      }
    }
    return NIL;
  }

  // ── Destructuring ──────────────────────────────────────────────────────

  private bindPattern(
    pattern: Val,
    value: Val,
    env: LexicalFrame | null,
    ctx: EvalContext,
    out: Map<string, Val>,
  ): void {
    const span = getSpan(pattern);
    if (pattern.tag === 'sym') {
      if (pattern.ns !== null) {
        throw new SclError({
          code: 'err/invalid-destructure',
          message: `Cannot bind qualified symbol '${fullName(pattern)}'`,
          span,
        });
      }
      if (pattern.name !== '_') {
        out.set(pattern.name, value);
      }
      return;
    }

    if (pattern.tag === 'vec') {
      let items: readonly Val[];
      if (value.tag === 'nil') {
        items = [];
      } else if (value.tag === 'vec' || value.tag === 'list') {
        items = value.items;
      } else {
        throw new SclError({
          code: 'err/invalid-destructure',
          message: `Cannot vector-destructure ${valTypeName(value)} (${prStr(value)})`,
          span,
        });
      }

      let idx = 0;
      for (let i = 0; i < pattern.items.length; i++) {
        const p = pattern.items[i];
        if (p.tag === 'sym' && p.ns === null && p.name === '&') {
          const restPat = pattern.items[i + 1];
          if (!restPat) {
            throw new SclError({ code: 'err/invalid-destructure', message: "Expected pattern after '&'", span });
          }
          const restVal = idx < items.length ? makeList(items.slice(idx)) : NIL;
          this.bindPattern(restPat, restVal, env, ctx, out);
          i++;
          continue;
        }
        if (p.tag === 'key' && fullName(p) === 'as') {
          const asPat = pattern.items[i + 1];
          if (!asPat) {
            throw new SclError({ code: 'err/invalid-destructure', message: 'Expected symbol after :as', span });
          }
          this.bindPattern(asPat, value, env, ctx, out);
          i++;
          continue;
        }
        const elem = idx < items.length ? items[idx] : NIL;
        this.bindPattern(p, elem, env, ctx, out);
        idx++;
      }
      return;
    }

    if (pattern.tag === 'map') {
      let mapVal: MapVal | null = null;
      if (value.tag === 'map') {
        mapVal = value;
      } else if (value.tag !== 'nil') {
        throw new SclError({
          code: 'err/invalid-destructure',
          message: `Cannot map-destructure ${valTypeName(value)} (${prStr(value)})`,
          span,
        });
      }

      const orExprs = new Map<string, Val>();
      const orRaw = mapGet(pattern, makeKey('or'));
      if (orRaw.tag === 'map') {
        for (const [ok, ov] of orRaw.entries) {
          if (ok.tag === 'sym' && ok.ns === null) {
            orExprs.set(ok.name, ov);
          }
        }
      }

      const resolveDefault = (symName: string): Val => {
        const defExpr = orExprs.get(symName);
        if (!defExpr) return NIL;
        return this.evalForm(defExpr, extendLexical(env, out), ctx, false);
      };

      const lookupInMap = (k: Val, symName?: string): Val => {
        if (mapVal && mapHas(mapVal, k)) {
          return mapGet(mapVal, k);
        }
        return symName ? resolveDefault(symName) : NIL;
      };

      for (const [k, v] of pattern.entries) {
        if (k.tag === 'key') {
          const kName = fullName(k);
          if (kName === 'or') continue;
          if (kName === 'as') {
            this.bindPattern(v, value, env, ctx, out);
            continue;
          }
          if (kName === 'keys' || kName === 'strs' || kName === 'syms') {
            if (v.tag !== 'vec') {
              throw new SclError({
                code: 'err/invalid-destructure',
                message: `:${kName} destructuring expects a vector of symbols`,
                span: getSpan(v) ?? span,
              });
            }
            for (const sym of v.items) {
              if (sym.tag !== 'sym') {
                throw new SclError({
                  code: 'err/invalid-destructure',
                  message: `:${kName} entries must be symbols, got ${prStr(sym)}`,
                  span: getSpan(sym) ?? span,
                });
              }
              const lookupKey =
                kName === 'keys'
                  ? makeKey(sym.name, sym.ns)
                  : kName === 'strs'
                    ? makeStr(sym.name)
                    : sym;
              out.set(sym.name, lookupInMap(lookupKey, sym.name));
            }
            continue;
          }
        }

        // General form: {local-pat key-expr}
        const evalKey = this.evalForm(v, env, ctx, false);
        const defaultName = k.tag === 'sym' && k.ns === null ? k.name : undefined;
        const found = lookupInMap(evalKey, defaultName);
        this.bindPattern(k, found, env, ctx, out);
      }
      return;
    }

    throw new SclError({
      code: 'err/invalid-destructure',
      message: `Invalid binding pattern: ${prStr(pattern)}`,
      span,
    });
  }

  // ── Invocation ─────────────────────────────────────────────────────────

  invokeValue(callee: Val, args: readonly Val[], ctx: EvalContext, span?: Span): Val {
    ctx.budget.step(1, span);

    if (callee.tag === 'fn') {
      if (callee.kind === 'native') {
        ctx.budget.enterFrame(span);
        try {
          return callee.impl(args, ctx, span);
        } catch (err) {
          if (err instanceof SclError) throw err.withSpan(span);
          throw err;
        } finally {
          ctx.budget.exitFrame();
        }
      }
      if (callee.isMacro) {
        throw new SclError({
          code: 'err/type',
          message: `Cannot invoke macro '${callee.name ?? 'anon'}' as a runtime value`,
          span,
          hint: 'Macros expand at compile time and cannot be passed to map/apply directly.',
        });
      }
      return this.invokeClosure(callee, args, ctx, span);
    }

    // Keywords as functions: (:hp m) or (:hp m default)
    if (callee.tag === 'key') {
      if (args.length < 1 || args.length > 2) {
        throw new SclError({
          code: 'err/arity',
          message: `Keyword ${prStr(callee)} expects 1 or 2 arguments, got ${args.length}`,
          span,
        });
      }
      const target = args[0];
      const fallback = args.length === 2 ? args[1] : NIL;
      if (target.tag === 'map') return mapGet(target, callee, fallback);
      if (target.tag === 'set') return setHas(target, callee) ? callee : fallback;
      if (target.tag === 'nil') return fallback;
      return fallback;
    }

    // Maps as functions: (m k) or (m k default)
    if (callee.tag === 'map') {
      if (args.length < 1 || args.length > 2) {
        throw new SclError({
          code: 'err/arity',
          message: `Map lookup expects 1 or 2 arguments, got ${args.length}`,
          span,
        });
      }
      return mapGet(callee, args[0], args.length === 2 ? args[1] : NIL);
    }

    // Sets as functions: (#{:a :b} :a) -> :a or nil
    if (callee.tag === 'set') {
      if (args.length !== 1) {
        throw new SclError({
          code: 'err/arity',
          message: `Set lookup expects 1 argument, got ${args.length}`,
          span,
        });
      }
      return setHas(callee, args[0]) ? args[0] : NIL;
    }

    throw new SclError({
      code: 'err/type',
      message: `Cannot call ${valTypeName(callee)} (${prStr(callee)}) as a function`,
      span,
    });
  }

  private selectClause(fn: ClosureFnVal, argCount: number, span?: Span): ArityClause {
    let variadic: ArityClause | null = null;
    for (const c of fn.clauses) {
      if (c.restParam === null) {
        if (c.params.length === argCount) return c;
      } else if (argCount >= c.params.length) {
        variadic = c;
      }
    }
    if (variadic) return variadic;

    const expected = fn.clauses.map((c) =>
      c.restParam ? `${c.params.length}+` : `${c.params.length}`,
    );
    throw new SclError({
      code: 'err/arity',
      message: `Wrong number of arguments (${argCount}) passed to ${fn.name ?? 'fn'}`,
      span,
      expected,
    });
  }

  private bindClauseArgs(
    fn: ClosureFnVal,
    clause: ArityClause,
    args: readonly Val[],
    ctx: EvalContext,
  ): LexicalFrame {
    const bindings = new Map<string, Val>();
    if (fn.name !== null) {
      bindings.set(fn.name, fn);
    }
    for (let i = 0; i < clause.params.length; i++) {
      this.bindPattern(clause.params[i], args[i], fn.env, ctx, bindings);
    }
    if (clause.restParam !== null) {
      const rest = args.length > clause.params.length ? makeList(args.slice(clause.params.length)) : NIL;
      this.bindPattern(clause.restParam, rest, fn.env, ctx, bindings);
    }
    return extendLexical(fn.env, bindings);
  }

  private invokeClosure(fn: ClosureFnVal, args: readonly Val[], ctx: EvalContext, span?: Span): Val {
    ctx.budget.enterFrame(span);
    const savedNs = ctx.currentNs;
    ctx.currentNs = fn.ns;
    try {
      let curArgs = args;
      let clause = this.selectClause(fn, curArgs.length, span);
      while (true) {
        const frame = this.bindClauseArgs(fn, clause, curArgs, ctx);
        try {
          return this.evalDo(clause.body, frame, ctx, true);
        } catch (sig) {
          if (!(sig instanceof RecurSignal)) throw sig;
          ctx.budget.step(1, sig.span ?? span);
          curArgs = sig.args;
          clause = this.selectClause(fn, curArgs.length, sig.span ?? span);
        }
      }
    } finally {
      ctx.currentNs = savedNs;
      ctx.budget.exitFrame();
    }
  }
}
