import { SclError } from './span.ts';
import type { Span } from './span.ts';
import type { EvalContext } from './budget.ts';

export type NilVal = { readonly tag: 'nil' };
export type BoolVal = { readonly tag: 'bool'; readonly value: boolean };
export type IntVal = { readonly tag: 'int'; readonly value: number };
export type FloatVal = { readonly tag: 'float'; readonly value: number };
export type StrVal = { readonly tag: 'str'; readonly value: string };
export type SymVal = { readonly tag: 'sym'; readonly ns: string | null; readonly name: string };
export type KeyVal = { readonly tag: 'key'; readonly ns: string | null; readonly name: string };
export type ListVal = { readonly tag: 'list'; readonly items: readonly Val[] };
export type VecVal = { readonly tag: 'vec'; readonly items: readonly Val[] };
export type MapEntry = readonly [Val, Val];
export type MapVal = { readonly tag: 'map'; readonly entries: readonly MapEntry[] };
export type SetVal = { readonly tag: 'set'; readonly items: readonly Val[] };
export type HandleVal = { readonly tag: 'handle'; readonly kind: string; readonly id: number };

export interface ArityClause {
  readonly params: readonly Val[];
  readonly restParam: Val | null;
  readonly body: readonly Val[];
}

export interface LexicalFrame {
  readonly bindings: ReadonlyMap<string, Val>;
  readonly parent: LexicalFrame | null;
}

export type NativeFnImpl = (args: readonly Val[], ctx: EvalContext, callSpan?: Span) => Val;

export type NativeFnVal = {
  readonly tag: 'fn';
  readonly kind: 'native';
  readonly name: string;
  readonly doc?: string;
  readonly impl: NativeFnImpl;
};

export type ClosureFnVal = {
  readonly tag: 'fn';
  readonly kind: 'closure';
  readonly name: string | null;
  readonly ns: string;
  readonly clauses: readonly ArityClause[];
  readonly env: LexicalFrame | null;
  readonly isMacro: boolean;
  readonly doc?: string;
};

export type FnVal = NativeFnVal | ClosureFnVal;

export type Val =
  | NilVal
  | BoolVal
  | IntVal
  | FloatVal
  | StrVal
  | SymVal
  | KeyVal
  | ListVal
  | VecVal
  | MapVal
  | SetVal
  | FnVal
  | HandleVal;

export const NIL: NilVal = Object.freeze({ tag: 'nil' });
export const TRUE: BoolVal = Object.freeze({ tag: 'bool', value: true });
export const FALSE: BoolVal = Object.freeze({ tag: 'bool', value: false });
export const EMPTY_LIST: ListVal = Object.freeze({ tag: 'list', items: Object.freeze([]) });
export const EMPTY_VEC: VecVal = Object.freeze({ tag: 'vec', items: Object.freeze([]) });
export const EMPTY_MAP: MapVal = Object.freeze({ tag: 'map', entries: Object.freeze([]) });
export const EMPTY_SET: SetVal = Object.freeze({ tag: 'set', items: Object.freeze([]) });

export function makeBool(b: boolean): BoolVal {
  return b ? TRUE : FALSE;
}

export function isTruthy(v: Val): boolean {
  return !(v.tag === 'nil' || (v.tag === 'bool' && !v.value));
}

export function makeInt(n: number): IntVal {
  const normalized = Object.is(n, -0) ? 0 : Math.trunc(n);
  if (!Number.isSafeInteger(normalized)) {
    throw new SclError({
      code: 'err/non-finite',
      message: `Integer out of safe range: ${n}`,
    });
  }
  return { tag: 'int', value: normalized };
}

export function makeFloat(n: number): FloatVal {
  if (!Number.isFinite(n)) {
    throw new SclError({
      code: 'err/non-finite',
      message: `Non-finite float value: ${n}`,
      hint: 'Check for overflow or invalid math input (NaN/Infinity are forbidden).',
    });
  }
  return { tag: 'float', value: Object.is(n, -0) ? 0 : n };
}

export function makeNumber(n: number, preferInt = false): IntVal | FloatVal {
  if (!Number.isFinite(n)) {
    throw new SclError({
      code: 'err/non-finite',
      message: `Non-finite numeric result: ${n}`,
    });
  }
  const normalized = Object.is(n, -0) ? 0 : n;
  if (preferInt && Number.isSafeInteger(normalized)) {
    return { tag: 'int', value: normalized };
  }
  return { tag: 'float', value: normalized };
}

export function makeStr(value: string): StrVal {
  return { tag: 'str', value };
}

export function makeSym(name: string, ns: string | null = null): SymVal {
  return { tag: 'sym', ns, name };
}

export function parseQualifiedName(raw: string): { ns: string | null; name: string } {
  if (raw === '/') return { ns: null, name: '/' };
  const idx = raw.indexOf('/');
  if (idx <= 0 || idx === raw.length - 1) {
    return { ns: null, name: raw };
  }
  return { ns: raw.slice(0, idx), name: raw.slice(idx + 1) };
}

export function makeKey(name: string, ns: string | null = null): KeyVal {
  return { tag: 'key', ns, name };
}

export function keyFromString(raw: string): KeyVal {
  const clean = raw.startsWith(':') ? raw.slice(1) : raw;
  const { ns, name } = parseQualifiedName(clean);
  return { tag: 'key', ns, name };
}

export function symFromString(raw: string): SymVal {
  const { ns, name } = parseQualifiedName(raw);
  return { tag: 'sym', ns, name };
}

export function fullName(v: SymVal | KeyVal): string {
  return v.ns ? `${v.ns}/${v.name}` : v.name;
}

export function makeList(items: readonly Val[]): ListVal {
  return items.length === 0 ? EMPTY_LIST : { tag: 'list', items };
}

export function makeVec(items: readonly Val[]): VecVal {
  return items.length === 0 ? EMPTY_VEC : { tag: 'vec', items };
}

export function makeHandle(kind: string, id: number): HandleVal {
  return { tag: 'handle', kind, id };
}

// ── Canonical Total Ordering (guarantees deterministic Map & Set order) ──

function typeRank(v: Val): number {
  switch (v.tag) {
    case 'nil': return 0;
    case 'bool': return 1;
    case 'int':
    case 'float': return 2; // numeric values share one rank so 1 == 1.0
    case 'str': return 3;
    case 'key': return 4;
    case 'sym': return 5;
    case 'list': return 6;
    case 'vec': return 7;
    case 'map': return 8;
    case 'set': return 9;
    case 'handle': return 10;
    case 'fn': return 11;
  }
}

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareVal(a: Val, b: Val): number {
  if (a === b) return 0;
  const ra = typeRank(a);
  const rb = typeRank(b);
  if (ra !== rb) return ra - rb;

  switch (a.tag) {
    case 'nil':
      return 0;
    case 'bool': {
      const bv = (b as BoolVal).value;
      return a.value === bv ? 0 : a.value ? 1 : -1;
    }
    case 'int':
    case 'float': {
      const bn = (b as IntVal | FloatVal).value;
      return a.value < bn ? -1 : a.value > bn ? 1 : 0;
    }
    case 'str':
      return cmpStr(a.value, (b as StrVal).value);
    case 'key':
    case 'sym': {
      const bk = b as SymVal | KeyVal;
      const nsA = a.ns ?? '';
      const nsB = bk.ns ?? '';
      const nsCmp = cmpStr(nsA, nsB);
      if (nsCmp !== 0) return nsCmp;
      return cmpStr(a.name, bk.name);
    }
    case 'list':
    case 'vec': {
      const bi = (b as ListVal | VecVal).items;
      const len = Math.min(a.items.length, bi.length);
      for (let i = 0; i < len; i++) {
        const c = compareVal(a.items[i], bi[i]);
        if (c !== 0) return c;
      }
      return a.items.length - bi.length;
    }
    case 'map': {
      const be = (b as MapVal).entries;
      const len = Math.min(a.entries.length, be.length);
      for (let i = 0; i < len; i++) {
        const kc = compareVal(a.entries[i][0], be[i][0]);
        if (kc !== 0) return kc;
        const vc = compareVal(a.entries[i][1], be[i][1]);
        if (vc !== 0) return vc;
      }
      return a.entries.length - be.length;
    }
    case 'set': {
      const bi = (b as SetVal).items;
      const len = Math.min(a.items.length, bi.length);
      for (let i = 0; i < len; i++) {
        const c = compareVal(a.items[i], bi[i]);
        if (c !== 0) return c;
      }
      return a.items.length - bi.length;
    }
    case 'handle': {
      const bh = b as HandleVal;
      const kc = cmpStr(a.kind, bh.kind);
      return kc !== 0 ? kc : a.id - bh.id;
    }
    case 'fn': {
      const bf = b as FnVal;
      const na = a.name ?? '';
      const nb = bf.name ?? '';
      const nc = cmpStr(na, nb);
      if (nc !== 0) return nc;
      return a === bf ? 0 : -1;
    }
  }
}

export function valEqual(a: Val, b: Val): boolean {
  if (a === b) return true;
  if (a.tag === 'fn' || b.tag === 'fn') return false;
  // In Clojure-like Lisps, lists and vectors with equal elements compare equal!
  if ((a.tag === 'list' || a.tag === 'vec') && (b.tag === 'list' || b.tag === 'vec')) {
    if (a.items.length !== b.items.length) return false;
    for (let i = 0; i < a.items.length; i++) {
      if (!valEqual(a.items[i], b.items[i])) return false;
    }
    return true;
  }
  return compareVal(a, b) === 0;
}

// ── Deterministic Ordered Map & Set Operations ───────────────────────────

function findMapIndex(entries: readonly MapEntry[], key: Val): number {
  let lo = 0;
  let hi = entries.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const c = compareVal(entries[mid][0], key);
    if (c === 0) return mid;
    if (c < 0) lo = mid + 1;
    else hi = mid - 1;
  }
  return -(lo + 1);
}

export function makeMap(pairs: readonly MapEntry[]): MapVal {
  if (pairs.length === 0) return EMPTY_MAP;
  const entries: MapEntry[] = [];
  for (const [k, v] of pairs) {
    const idx = findMapIndex(entries, k);
    if (idx >= 0) {
      entries[idx] = [k, v];
    } else {
      entries.splice(-(idx + 1), 0, [k, v]);
    }
  }
  return { tag: 'map', entries };
}

export function mapGet(m: MapVal, key: Val, notFound: Val = NIL): Val {
  const idx = findMapIndex(m.entries, key);
  return idx >= 0 ? m.entries[idx][1] : notFound;
}

export function mapHas(m: MapVal, key: Val): boolean {
  return findMapIndex(m.entries, key) >= 0;
}

export function mapAssoc(m: MapVal, key: Val, value: Val): MapVal {
  const idx = findMapIndex(m.entries, key);
  const next = m.entries.slice();
  if (idx >= 0) {
    next[idx] = [key, value];
  } else {
    next.splice(-(idx + 1), 0, [key, value]);
  }
  return { tag: 'map', entries: next };
}

export function mapDissoc(m: MapVal, key: Val): MapVal {
  const idx = findMapIndex(m.entries, key);
  if (idx < 0) return m;
  if (m.entries.length === 1) return EMPTY_MAP;
  const next = m.entries.slice();
  next.splice(idx, 1);
  return { tag: 'map', entries: next };
}

function findSetIndex(items: readonly Val[], target: Val): number {
  let lo = 0;
  let hi = items.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const c = compareVal(items[mid], target);
    if (c === 0) return mid;
    if (c < 0) lo = mid + 1;
    else hi = mid - 1;
  }
  return -(lo + 1);
}

export function makeSet(values: readonly Val[]): SetVal {
  if (values.length === 0) return EMPTY_SET;
  const items: Val[] = [];
  for (const v of values) {
    const idx = findSetIndex(items, v);
    if (idx < 0) {
      items.splice(-(idx + 1), 0, v);
    }
  }
  return { tag: 'set', items };
}

export function setHas(s: SetVal, value: Val): boolean {
  return findSetIndex(s.items, value) >= 0;
}

export function setConj(s: SetVal, value: Val): SetVal {
  const idx = findSetIndex(s.items, value);
  if (idx >= 0) return s;
  const next = s.items.slice();
  next.splice(-(idx + 1), 0, value);
  return { tag: 'set', items: next };
}

export function setDisj(s: SetVal, value: Val): SetVal {
  const idx = findSetIndex(s.items, value);
  if (idx < 0) return s;
  if (s.items.length === 1) return EMPTY_SET;
  const next = s.items.slice();
  next.splice(idx, 1);
  return { tag: 'set', items: next };
}

// ── Formatting / Printing ────────────────────────────────────────────────

function escapeStr(s: string): string {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else out += ch;
  }
  return out + '"';
}

export function prStr(v: Val, readable = true): string {
  switch (v.tag) {
    case 'nil': return 'nil';
    case 'bool': return v.value ? 'true' : 'false';
    case 'int': return String(v.value);
    case 'float': {
      const s = String(v.value);
      return s.includes('.') || s.includes('e') || s.includes('E') ? s : `${s}.0`;
    }
    case 'str': return readable ? escapeStr(v.value) : v.value;
    case 'sym': return fullName(v);
    case 'key': return `:${fullName(v)}`;
    case 'list': return `(${v.items.map((x) => prStr(x, readable)).join(' ')})`;
    case 'vec': return `[${v.items.map((x) => prStr(x, readable)).join(' ')}]`;
    case 'map':
      return `{${v.entries.map(([k, val]) => `${prStr(k, readable)} ${prStr(val, readable)}`).join(', ')}}`;
    case 'set':
      return `#{${v.items.map((x) => prStr(x, readable)).join(' ')}}`;
    case 'handle':
      return `#${v.kind}<${v.id}>`;
    case 'fn':
      if (v.kind === 'native') return `#fn<${v.name}>`;
      return v.isMacro ? `#macro<${v.name ?? 'anon'}>` : `#fn<${v.name ?? 'anon'}>`;
  }
}

export function valTypeName(v: Val): string {
  switch (v.tag) {
    case 'nil': return 'nil';
    case 'bool': return 'bool';
    case 'int': return 'int';
    case 'float': return 'float';
    case 'str': return 'string';
    case 'sym': return 'symbol';
    case 'key': return 'keyword';
    case 'list': return 'list';
    case 'vec': return 'vector';
    case 'map': return 'map';
    case 'set': return 'set';
    case 'handle': return `handle:${v.kind}`;
    case 'fn': return v.kind === 'closure' && v.isMacro ? 'macro' : 'function';
  }
}

export function asNum(v: Val, who: string, span?: Span): number {
  if (v.tag === 'int' || v.tag === 'float') return v.value;
  throw new SclError({
    code: 'err/type',
    message: `${who} expected a number, got ${valTypeName(v)} (${prStr(v)})`,
    span,
    expected: ['int', 'float'],
  });
}

export function asVec3(v: Val, who: string, span?: Span): [number, number, number] {
  if (v.tag !== 'vec' || v.items.length !== 3) {
    throw new SclError({
      code: 'err/type',
      message: `${who} expected a 3D vector [x y z], got ${prStr(v)}`,
      span,
      expected: ['[x y z]'],
    });
  }
  return [
    asNum(v.items[0], `${who}[0]`, span),
    asNum(v.items[1], `${who}[1]`, span),
    asNum(v.items[2], `${who}[2]`, span),
  ];
}

export function makeVec3(x: number, y: number, z: number): VecVal {
  return makeVec([makeFloat(x), makeFloat(y), makeFloat(z)]);
}
