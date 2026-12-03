import { SclError } from './span.ts';
import type { Span } from './span.ts';
import type { EvalContext } from './budget.ts';
import type { NamespaceRegistry } from './env.ts';
import { fbm3, perlin3, ridged3, worley3 } from './noise.ts';
import {
  EMPTY_LIST,
  EMPTY_MAP,
  EMPTY_SET,
  EMPTY_VEC,
  NIL,
  asNum,
  asVec3,
  compareVal,
  fullName,
  isTruthy,
  keyFromString,
  makeBool,
  makeFloat,
  makeInt,
  makeKey,
  makeList,
  makeMap,
  makeNumber,
  makeSet,
  makeStr,
  makeSym,
  makeVec,
  makeVec3,
  mapAssoc,
  mapDissoc,
  mapGet,
  mapHas,
  prStr,
  setConj,
  setDisj,
  setHas,
  symFromString,
  valEqual,
  valTypeName,
} from './value.ts';
import type { MapEntry, NativeFnImpl, NativeFnVal, Val } from './value.ts';

function checkArity(who: string, args: readonly Val[], min: number, max = min, span?: Span): void {
  if (args.length < min || args.length > max) {
    const exp = min === max ? `${min}` : max === Infinity ? `${min}+` : `${min}..${max}`;
    throw new SclError({
      code: 'err/arity',
      message: `${who} expected ${exp} argument(s), got ${args.length}`,
      span,
      expected: [exp],
    });
  }
}

function toItems(v: Val, who: string, span?: Span): readonly Val[] {
  if (v.tag === 'nil') return [];
  if (v.tag === 'list' || v.tag === 'vec' || v.tag === 'set') return v.items;
  if (v.tag === 'map') {
    return v.entries.map(([k, val]) => makeVec([k, val]));
  }
  if (v.tag === 'str') {
    return Array.from(v.value, (ch) => makeStr(ch));
  }
  throw new SclError({
    code: 'err/type',
    message: `${who} expected a collection or nil, got ${valTypeName(v)}`,
    span,
  });
}

function asStr(v: Val, who: string, span?: Span): string {
  if (v.tag !== 'str') {
    throw new SclError({
      code: 'err/type',
      message: `${who} expected a string, got ${valTypeName(v)}`,
      span,
    });
  }
  return v.value;
}

function readOptsMap(args: readonly Val[], startIdx: number, who: string, span?: Span): Val | null {
  if (args.length <= startIdx) return null;
  if (args.length === startIdx + 1 && args[startIdx].tag === 'map') {
    return args[startIdx];
  }
  const rem = args.length - startIdx;
  if (rem % 2 !== 0) {
    throw new SclError({
      code: 'err/arity',
      message: `${who} keyword options must be a map or even key/value pairs`,
      span,
    });
  }
  const pairs: MapEntry[] = [];
  for (let i = startIdx; i < args.length; i += 2) {
    pairs.push([args[i], args[i + 1]]);
  }
  return makeMap(pairs);
}

function optNum(opts: Val | null, key: string, def: number, who: string, span?: Span): number {
  if (!opts || opts.tag !== 'map') return def;
  const k = makeKey(key);
  if (!mapHas(opts, k)) return def;
  return asNum(mapGet(opts, k), `${who} :${key}`, span);
}

function makeNative(name: string, impl: NativeFnImpl, doc?: string): NativeFnVal {
  return { tag: 'fn', kind: 'native', name, impl, doc };
}

export function installStdlib(registry: NamespaceRegistry): void {
  const def = (ns: string, name: string, impl: NativeFnImpl, doc?: string) => {
    registry.define(ns, name, makeNative(ns === 'core' ? name : `${ns}/${name}`, impl, doc), doc);
  };
  const defVal = (ns: string, name: string, val: Val, doc?: string) => {
    registry.define(ns, name, val, doc);
  };

  // ── Constants ──────────────────────────────────────────────────────────
  defVal('core', 'pi', makeFloat(Math.PI), 'Ratio of circumference to diameter (3.14159...)');
  defVal('core', 'tau', makeFloat(Math.PI * 2), 'Full turn in radians (2 * pi)');

  // ── Equality & Comparison ──────────────────────────────────────────────
  def('core', '=', (args, ctx, span) => {
    checkArity('=', args, 1, Infinity, span);
    for (let i = 1; i < args.length; i++) {
      ctx.budget.step(1, span);
      if (!valEqual(args[i - 1], args[i])) return makeBool(false);
    }
    return makeBool(true);
  }, 'Structural equality across all arguments.');

  def('core', 'not=', (args, ctx, span) => {
    checkArity('not=', args, 1, Infinity, span);
    for (let i = 1; i < args.length; i++) {
      ctx.budget.step(1, span);
      if (!valEqual(args[i - 1], args[i])) return makeBool(true);
    }
    return makeBool(false);
  }, 'True if any adjacent pair of arguments is not equal.');

  const numCmp = (name: string, pred: (a: number, b: number) => boolean) => {
    def('core', name, (args, ctx, span) => {
      checkArity(name, args, 1, Infinity, span);
      let prev = asNum(args[0], name, span);
      for (let i = 1; i < args.length; i++) {
        ctx.budget.step(1, span);
        const cur = asNum(args[i], name, span);
        if (!pred(prev, cur)) return makeBool(false);
        prev = cur;
      }
      return makeBool(true);
    });
  };
  numCmp('<', (a, b) => a < b);
  numCmp('<=', (a, b) => a <= b);
  numCmp('>', (a, b) => a > b);
  numCmp('>=', (a, b) => a >= b);

  // ── Predicates ─────────────────────────────────────────────────────────
  def('core', 'not', (args, _ctx, span) => { checkArity('not', args, 1, 1, span); return makeBool(!isTruthy(args[0])); });
  def('core', 'nil?', (args, _ctx, span) => { checkArity('nil?', args, 1, 1, span); return makeBool(args[0].tag === 'nil'); });
  def('core', 'some?', (args, _ctx, span) => { checkArity('some?', args, 1, 1, span); return makeBool(args[0].tag !== 'nil'); });
  def('core', 'true?', (args, _ctx, span) => { checkArity('true?', args, 1, 1, span); return makeBool(args[0].tag === 'bool' && args[0].value); });
  def('core', 'false?', (args, _ctx, span) => { checkArity('false?', args, 1, 1, span); return makeBool(args[0].tag === 'bool' && !args[0].value); });
  def('core', 'int?', (args, _ctx, span) => { checkArity('int?', args, 1, 1, span); return makeBool(args[0].tag === 'int'); });
  def('core', 'float?', (args, _ctx, span) => { checkArity('float?', args, 1, 1, span); return makeBool(args[0].tag === 'float'); });
  def('core', 'number?', (args, _ctx, span) => { checkArity('number?', args, 1, 1, span); return makeBool(args[0].tag === 'int' || args[0].tag === 'float'); });
  def('core', 'string?', (args, _ctx, span) => { checkArity('string?', args, 1, 1, span); return makeBool(args[0].tag === 'str'); });
  def('core', 'symbol?', (args, _ctx, span) => { checkArity('symbol?', args, 1, 1, span); return makeBool(args[0].tag === 'sym'); });
  def('core', 'keyword?', (args, _ctx, span) => { checkArity('keyword?', args, 1, 1, span); return makeBool(args[0].tag === 'key'); });
  def('core', 'list?', (args, _ctx, span) => { checkArity('list?', args, 1, 1, span); return makeBool(args[0].tag === 'list'); });
  def('core', 'vec?', (args, _ctx, span) => { checkArity('vec?', args, 1, 1, span); return makeBool(args[0].tag === 'vec'); });
  def('core', 'vector?', (args, _ctx, span) => { checkArity('vector?', args, 1, 1, span); return makeBool(args[0].tag === 'vec'); });
  def('core', 'map?', (args, _ctx, span) => { checkArity('map?', args, 1, 1, span); return makeBool(args[0].tag === 'map'); });
  def('core', 'set?', (args, _ctx, span) => { checkArity('set?', args, 1, 1, span); return makeBool(args[0].tag === 'set'); });
  def('core', 'seq?', (args, _ctx, span) => { checkArity('seq?', args, 1, 1, span); return makeBool(args[0].tag === 'list' || args[0].tag === 'vec'); });
  def('core', 'coll?', (args, _ctx, span) => { checkArity('coll?', args, 1, 1, span); return makeBool(args[0].tag === 'list' || args[0].tag === 'vec' || args[0].tag === 'map' || args[0].tag === 'set'); });
  def('core', 'fn?', (args, _ctx, span) => { checkArity('fn?', args, 1, 1, span); return makeBool(args[0].tag === 'fn' && !(args[0].kind === 'closure' && args[0].isMacro)); });
  def('core', 'handle?', (args, _ctx, span) => { checkArity('handle?', args, 1, 1, span); return makeBool(args[0].tag === 'handle'); });

  // ── Scalar Math ────────────────────────────────────────────────────────
  def('core', '+', (args, _ctx, span) => {
    let sum = 0;
    let allInt = true;
    for (const a of args) {
      if (a.tag !== 'int') allInt = false;
      sum += asNum(a, '+', span);
    }
    return makeNumber(sum, allInt);
  });

  def('core', '-', (args, _ctx, span) => {
    checkArity('-', args, 1, Infinity, span);
    let allInt = args[0].tag === 'int';
    const first = asNum(args[0], '-', span);
    if (args.length === 1) return makeNumber(-first, allInt);
    let res = first;
    for (let i = 1; i < args.length; i++) {
      if (args[i].tag !== 'int') allInt = false;
      res -= asNum(args[i], '-', span);
    }
    return makeNumber(res, allInt);
  });

  def('core', '*', (args, _ctx, span) => {
    let prod = 1;
    let allInt = true;
    for (const a of args) {
      if (a.tag !== 'int') allInt = false;
      prod *= asNum(a, '*', span);
    }
    return makeNumber(prod, allInt);
  });

  def('core', '/', (args, _ctx, span) => {
    checkArity('/', args, 1, Infinity, span);
    const first = asNum(args[0], '/', span);
    if (args.length === 1) {
      if (first === 0) throw new SclError({ code: 'err/div-by-zero', message: 'Division by zero', span });
      return makeFloat(1 / first);
    }
    let res = first;
    for (let i = 1; i < args.length; i++) {
      const d = asNum(args[i], '/', span);
      if (d === 0) throw new SclError({ code: 'err/div-by-zero', message: 'Division by zero', span });
      res /= d;
    }
    return makeFloat(res);
  });

  def('core', 'quot', (args, _ctx, span) => {
    checkArity('quot', args, 2, 2, span);
    const a = asNum(args[0], 'quot', span);
    const b = asNum(args[1], 'quot', span);
    if (b === 0) throw new SclError({ code: 'err/div-by-zero', message: 'Division by zero in quot', span });
    return makeInt(Math.trunc(a / b));
  });

  def('core', 'rem', (args, _ctx, span) => {
    checkArity('rem', args, 2, 2, span);
    const allInt = args[0].tag === 'int' && args[1].tag === 'int';
    const a = asNum(args[0], 'rem', span);
    const b = asNum(args[1], 'rem', span);
    if (b === 0) throw new SclError({ code: 'err/div-by-zero', message: 'Division by zero in rem', span });
    return makeNumber(a % b, allInt);
  });

  def('core', 'mod', (args, _ctx, span) => {
    checkArity('mod', args, 2, 2, span);
    const allInt = args[0].tag === 'int' && args[1].tag === 'int';
    const a = asNum(args[0], 'mod', span);
    const b = asNum(args[1], 'mod', span);
    if (b === 0) throw new SclError({ code: 'err/div-by-zero', message: 'Division by zero in mod', span });
    return makeNumber(((a % b) + b) % b, allInt);
  });

  def('core', 'abs', (args, _ctx, span) => {
    checkArity('abs', args, 1, 1, span);
    return makeNumber(Math.abs(asNum(args[0], 'abs', span)), args[0].tag === 'int');
  });

  def('core', 'sign', (args, _ctx, span) => {
    checkArity('sign', args, 1, 1, span);
    return makeInt(Math.sign(asNum(args[0], 'sign', span)));
  });

  def('core', 'min', (args, _ctx, span) => {
    checkArity('min', args, 1, Infinity, span);
    let best = args[0];
    let bestNum = asNum(best, 'min', span);
    for (let i = 1; i < args.length; i++) {
      const n = asNum(args[i], 'min', span);
      if (n < bestNum) { bestNum = n; best = args[i]; }
    }
    return best;
  });

  def('core', 'max', (args, _ctx, span) => {
    checkArity('max', args, 1, Infinity, span);
    let best = args[0];
    let bestNum = asNum(best, 'max', span);
    for (let i = 1; i < args.length; i++) {
      const n = asNum(args[i], 'max', span);
      if (n > bestNum) { bestNum = n; best = args[i]; }
    }
    return best;
  });

  def('core', 'clamp', (args, _ctx, span) => {
    checkArity('clamp', args, 3, 3, span);
    const x = asNum(args[0], 'clamp', span);
    const lo = asNum(args[1], 'clamp', span);
    const hi = asNum(args[2], 'clamp', span);
    const allInt = args[0].tag === 'int' && args[1].tag === 'int' && args[2].tag === 'int';
    return makeNumber(Math.min(hi, Math.max(lo, x)), allInt);
  });

  def('core', 'lerp', (args, _ctx, span) => {
    checkArity('lerp', args, 3, 3, span);
    const a = asNum(args[0], 'lerp', span);
    const b = asNum(args[1], 'lerp', span);
    const t = asNum(args[2], 'lerp', span);
    return makeFloat(a + (b - a) * t);
  });

  def('core', 'smoothstep', (args, _ctx, span) => {
    checkArity('smoothstep', args, 3, 3, span);
    const e0 = asNum(args[0], 'smoothstep', span);
    const e1 = asNum(args[1], 'smoothstep', span);
    const x = asNum(args[2], 'smoothstep', span);
    if (e0 === e1) return makeFloat(x < e0 ? 0 : 1);
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return makeFloat(t * t * (3 - 2 * t));
  });

  const unaryFloat = (name: string, f: (x: number) => number) => {
    def('core', name, (args, _ctx, span) => {
      checkArity(name, args, 1, 1, span);
      return makeFloat(f(asNum(args[0], name, span)));
    });
  };
  unaryFloat('sin', Math.sin);
  unaryFloat('cos', Math.cos);
  unaryFloat('tan', Math.tan);
  unaryFloat('asin', Math.asin);
  unaryFloat('acos', Math.acos);
  unaryFloat('sqrt', Math.sqrt);
  unaryFloat('deg->rad', (d) => (d * Math.PI) / 180);
  unaryFloat('rad->deg', (r) => (r * 180) / Math.PI);

  def('core', 'atan2', (args, _ctx, span) => {
    checkArity('atan2', args, 2, 2, span);
    return makeFloat(Math.atan2(asNum(args[0], 'atan2', span), asNum(args[1], 'atan2', span)));
  });

  def('core', 'pow', (args, _ctx, span) => {
    checkArity('pow', args, 2, 2, span);
    return makeFloat(Math.pow(asNum(args[0], 'pow', span), asNum(args[1], 'pow', span)));
  });

  def('core', 'floor', (args, _ctx, span) => { checkArity('floor', args, 1, 1, span); return makeInt(Math.floor(asNum(args[0], 'floor', span))); });
  def('core', 'ceil', (args, _ctx, span) => { checkArity('ceil', args, 1, 1, span); return makeInt(Math.ceil(asNum(args[0], 'ceil', span))); });
  def('core', 'round', (args, _ctx, span) => { checkArity('round', args, 1, 1, span); return makeInt(Math.round(asNum(args[0], 'round', span))); });
  def('core', 'int', (args, _ctx, span) => { checkArity('int', args, 1, 1, span); return makeInt(Math.trunc(asNum(args[0], 'int', span))); });
  def('core', 'float', (args, _ctx, span) => { checkArity('float', args, 1, 1, span); return makeFloat(asNum(args[0], 'float', span)); });

  def('core', 'rgb', (args, _ctx, span) => {
    checkArity('rgb', args, 1, 3, span);
    if (args.length === 1) {
      const hex = asStr(args[0], 'rgb', span).replace(/^#/, '');
      if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
        throw new SclError({ code: 'err/domain', message: `Invalid hex color '${args[0].tag === 'str' ? args[0].value : ''}'`, span, hint: 'Use "#rrggbb", e.g. (rgb "#ff5522").' });
      }
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      return makeVec3(r, g, b);
    }
    checkArity('rgb', args, 3, 3, span);
    return makeVec3(asNum(args[0], 'rgb', span), asNum(args[1], 'rgb', span), asNum(args[2], 'rgb', span));
  }, 'Converts "#rrggbb" or (rgb r g b) into a [r g b] color vector.');

  // ── 3D Vector Math ─────────────────────────────────────────────────────
  def('core', 'v+', (args, ctx, span) => {
    checkArity('v+', args, 1, Infinity, span);
    let [x, y, z] = asVec3(args[0], 'v+', span);
    for (let i = 1; i < args.length; i++) {
      const [bx, by, bz] = asVec3(args[i], 'v+', span);
      x += bx; y += by; z += bz;
    }
    ctx.budget.alloc(4, span);
    return makeVec3(x, y, z);
  });

  def('core', 'v-', (args, ctx, span) => {
    checkArity('v-', args, 1, Infinity, span);
    let [x, y, z] = asVec3(args[0], 'v-', span);
    if (args.length === 1) {
      ctx.budget.alloc(4, span);
      return makeVec3(-x, -y, -z);
    }
    for (let i = 1; i < args.length; i++) {
      const [bx, by, bz] = asVec3(args[i], 'v-', span);
      x -= bx; y -= by; z -= bz;
    }
    ctx.budget.alloc(4, span);
    return makeVec3(x, y, z);
  });

  def('core', 'v*', (args, ctx, span) => {
    checkArity('v*', args, 2, 2, span);
    const [a, b] = args;
    ctx.budget.alloc(4, span);
    if (a.tag === 'vec' && (b.tag === 'int' || b.tag === 'float')) {
      const [x, y, z] = asVec3(a, 'v*', span);
      return makeVec3(x * b.value, y * b.value, z * b.value);
    }
    if ((a.tag === 'int' || a.tag === 'float') && b.tag === 'vec') {
      const [x, y, z] = asVec3(b, 'v*', span);
      return makeVec3(x * a.value, y * a.value, z * a.value);
    }
    const [ax, ay, az] = asVec3(a, 'v*', span);
    const [bx, by, bz] = asVec3(b, 'v*', span);
    return makeVec3(ax * bx, ay * by, az * bz);
  });

  def('core', 'v/', (args, ctx, span) => {
    checkArity('v/', args, 2, 2, span);
    const [ax, ay, az] = asVec3(args[0], 'v/', span);
    ctx.budget.alloc(4, span);
    if (args[1].tag === 'int' || args[1].tag === 'float') {
      const s = args[1].value;
      if (s === 0) throw new SclError({ code: 'err/div-by-zero', message: 'Vector division by zero', span });
      return makeVec3(ax / s, ay / s, az / s);
    }
    const [bx, by, bz] = asVec3(args[1], 'v/', span);
    if (bx === 0 || by === 0 || bz === 0) {
      throw new SclError({ code: 'err/div-by-zero', message: 'Component-wise vector division by zero', span });
    }
    return makeVec3(ax / bx, ay / by, az / bz);
  });

  def('core', 'vdot', (args, _ctx, span) => {
    checkArity('vdot', args, 2, 2, span);
    const [ax, ay, az] = asVec3(args[0], 'vdot', span);
    const [bx, by, bz] = asVec3(args[1], 'vdot', span);
    return makeFloat(ax * bx + ay * by + az * bz);
  });

  def('core', 'vcross', (args, ctx, span) => {
    checkArity('vcross', args, 2, 2, span);
    const [ax, ay, az] = asVec3(args[0], 'vcross', span);
    const [bx, by, bz] = asVec3(args[1], 'vcross', span);
    ctx.budget.alloc(4, span);
    return makeVec3(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
  });

  def('core', 'vlen-sq', (args, _ctx, span) => {
    checkArity('vlen-sq', args, 1, 1, span);
    const [x, y, z] = asVec3(args[0], 'vlen-sq', span);
    return makeFloat(x * x + y * y + z * z);
  });

  def('core', 'vlen', (args, _ctx, span) => {
    checkArity('vlen', args, 1, 1, span);
    const [x, y, z] = asVec3(args[0], 'vlen', span);
    return makeFloat(Math.hypot(x, y, z));
  });

  def('core', 'vnorm', (args, ctx, span) => {
    checkArity('vnorm', args, 1, 1, span);
    const [x, y, z] = asVec3(args[0], 'vnorm', span);
    const len = Math.hypot(x, y, z);
    ctx.budget.alloc(4, span);
    if (len === 0) return makeVec3(0, 0, 0);
    return makeVec3(x / len, y / len, z / len);
  });

  def('core', 'vdist', (args, _ctx, span) => {
    checkArity('vdist', args, 2, 2, span);
    const [ax, ay, az] = asVec3(args[0], 'vdist', span);
    const [bx, by, bz] = asVec3(args[1], 'vdist', span);
    return makeFloat(Math.hypot(ax - bx, ay - by, az - bz));
  });

  def('core', 'vlerp', (args, ctx, span) => {
    checkArity('vlerp', args, 3, 3, span);
    const [ax, ay, az] = asVec3(args[0], 'vlerp', span);
    const [bx, by, bz] = asVec3(args[1], 'vlerp', span);
    const t = asNum(args[2], 'vlerp', span);
    ctx.budget.alloc(4, span);
    return makeVec3(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t);
  });

  def('core', 'vreflect', (args, ctx, span) => {
    checkArity('vreflect', args, 2, 2, span);
    const [vx, vy, vz] = asVec3(args[0], 'vreflect', span);
    const [nx, ny, nz] = asVec3(args[1], 'vreflect', span);
    const d = 2 * (vx * nx + vy * ny + vz * nz);
    ctx.budget.alloc(4, span);
    return makeVec3(vx - d * nx, vy - d * ny, vz - d * nz);
  });

  def('core', 'vrot-y', (args, ctx, span) => {
    checkArity('vrot-y', args, 2, 2, span);
    const [x, y, z] = asVec3(args[0], 'vrot-y', span);
    const rad = (asNum(args[1], 'vrot-y', span) * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    ctx.budget.alloc(4, span);
    return makeVec3(x * c + z * s, y, -x * s + z * c);
  }, 'Rotates a 3D vector around the Y axis by `deg` degrees.');

  def('core', 'vrot-axis', (args, ctx, span) => {
    checkArity('vrot-axis', args, 3, 3, span);
    const [vx, vy, vz] = asVec3(args[0], 'vrot-axis', span);
    const [ax, ay, az] = asVec3(args[1], 'vrot-axis', span);
    const len = Math.hypot(ax, ay, az);
    if (len === 0) return makeVec3(vx, vy, vz);
    const kx = ax / len, ky = ay / len, kz = az / len;
    const rad = (asNum(args[2], 'vrot-axis', span) * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const dot = kx * vx + ky * vy + kz * vz;
    const cx = ky * vz - kz * vy;
    const cy = kz * vx - kx * vz;
    const cz = kx * vy - ky * vx;
    ctx.budget.alloc(4, span);
    return makeVec3(
      vx * c + cx * s + kx * dot * (1 - c),
      vy * c + cy * s + ky * dot * (1 - c),
      vz * c + cz * s + kz * dot * (1 - c),
    );
  }, 'Rodrigues rotation of vector v around axis by `deg` degrees.');

  def('core', 'vxz', (args, ctx, span) => {
    checkArity('vxz', args, 1, 1, span);
    const [x, , z] = asVec3(args[0], 'vxz', span);
    ctx.budget.alloc(4, span);
    return makeVec3(x, 0, z);
  });

  def('core', 'vwith-y', (args, ctx, span) => {
    checkArity('vwith-y', args, 2, 2, span);
    const [x, , z] = asVec3(args[0], 'vwith-y', span);
    const y = asNum(args[1], 'vwith-y', span);
    ctx.budget.alloc(4, span);
    return makeVec3(x, y, z);
  });

  // ── Collections ────────────────────────────────────────────────────────
  def('core', 'count', (args, _ctx, span) => {
    checkArity('count', args, 1, 1, span);
    const v = args[0];
    if (v.tag === 'nil') return makeInt(0);
    if (v.tag === 'list' || v.tag === 'vec' || v.tag === 'set') return makeInt(v.items.length);
    if (v.tag === 'map') return makeInt(v.entries.length);
    if (v.tag === 'str') return makeInt(v.value.length);
    throw new SclError({ code: 'err/type', message: `count not supported on ${valTypeName(v)}`, span });
  });

  def('core', 'empty?', (args, _ctx, span) => {
    checkArity('empty?', args, 1, 1, span);
    const v = args[0];
    if (v.tag === 'nil') return makeBool(true);
    if (v.tag === 'list' || v.tag === 'vec' || v.tag === 'set') return makeBool(v.items.length === 0);
    if (v.tag === 'map') return makeBool(v.entries.length === 0);
    if (v.tag === 'str') return makeBool(v.value.length === 0);
    throw new SclError({ code: 'err/type', message: `empty? not supported on ${valTypeName(v)}`, span });
  });

  def('core', 'list', (args, ctx, span) => {
    ctx.budget.alloc(args.length + 1, span);
    return makeList(args.slice());
  });

  def('core', 'vec', (args, ctx, span) => {
    checkArity('vec', args, 1, 1, span);
    if (args[0].tag === 'vec') return args[0];
    const items = toItems(args[0], 'vec', span);
    ctx.budget.alloc(items.length + 1, span);
    return makeVec(items);
  });

  def('core', 'set', (args, ctx, span) => {
    checkArity('set', args, 1, 1, span);
    if (args[0].tag === 'set') return args[0];
    const items = toItems(args[0], 'set', span);
    ctx.budget.alloc(items.length + 1, span);
    return makeSet(items);
  });

  def('core', 'hash-map', (args, ctx, span) => {
    if (args.length % 2 !== 0) {
      throw new SclError({ code: 'err/arity', message: 'hash-map expects an even number of arguments', span });
    }
    const pairs: MapEntry[] = [];
    for (let i = 0; i < args.length; i += 2) pairs.push([args[i], args[i + 1]]);
    ctx.budget.alloc(pairs.length * 2 + 1, span);
    return makeMap(pairs);
  });

  def('core', 'get', (args, _ctx, span) => {
    checkArity('get', args, 2, 3, span);
    const [coll, key] = args;
    const fallback = args.length === 3 ? args[2] : NIL;
    if (coll.tag === 'nil') return fallback;
    if (coll.tag === 'map') return mapGet(coll, key, fallback);
    if (coll.tag === 'set') return setHas(coll, key) ? key : fallback;
    if (coll.tag === 'vec' || coll.tag === 'list') {
      if (key.tag === 'int' && key.value >= 0 && key.value < coll.items.length) {
        return coll.items[key.value];
      }
      return fallback;
    }
    return fallback;
  });

  def('core', 'get-in', (args, ctx, span) => {
    checkArity('get-in', args, 2, 3, span);
    const keys = toItems(args[1], 'get-in', span);
    const fallback = args.length === 3 ? args[2] : NIL;
    let cur = args[0];
    for (const k of keys) {
      ctx.budget.step(1, span);
      if (cur.tag === 'map') {
        if (!mapHas(cur, k)) return fallback;
        cur = mapGet(cur, k);
      } else if (cur.tag === 'vec' || cur.tag === 'list') {
        if (k.tag !== 'int' || k.value < 0 || k.value >= cur.items.length) return fallback;
        cur = cur.items[k.value];
      } else {
        return fallback;
      }
    }
    return cur;
  });

  def('core', 'contains?', (args, _ctx, span) => {
    checkArity('contains?', args, 2, 2, span);
    const [coll, key] = args;
    if (coll.tag === 'nil') return makeBool(false);
    if (coll.tag === 'map') return makeBool(mapHas(coll, key));
    if (coll.tag === 'set') return makeBool(setHas(coll, key));
    if (coll.tag === 'vec' || coll.tag === 'list') {
      return makeBool(key.tag === 'int' && key.value >= 0 && key.value < coll.items.length);
    }
    return makeBool(false);
  });

  def('core', 'assoc', (args, ctx, span) => {
    checkArity('assoc', args, 3, Infinity, span);
    if ((args.length - 1) % 2 !== 0) {
      throw new SclError({ code: 'err/arity', message: 'assoc expects key/value pairs', span });
    }
    let coll = args[0];
    if (coll.tag === 'nil') coll = EMPTY_MAP;
    if (coll.tag === 'map') {
      let cur = coll;
      for (let i = 1; i < args.length; i += 2) {
        ctx.budget.step(1, span);
        cur = mapAssoc(cur, args[i], args[i + 1]);
      }
      ctx.budget.alloc(cur.entries.length + 1, span);
      return cur;
    }
    if (coll.tag === 'vec') {
      const next = coll.items.slice();
      for (let i = 1; i < args.length; i += 2) {
        ctx.budget.step(1, span);
        const idx = asNum(args[i], 'assoc', span);
        if (!Number.isInteger(idx) || idx < 0 || idx > next.length) {
          throw new SclError({ code: 'err/index', message: `Vector assoc index ${idx} out of bounds (0..${next.length})`, span });
        }
        next[idx] = args[i + 1];
      }
      ctx.budget.alloc(next.length + 1, span);
      return makeVec(next);
    }
    throw new SclError({ code: 'err/type', message: `assoc not supported on ${valTypeName(coll)}`, span });
  });

  const assocInHelper = (coll: Val, keys: readonly Val[], idx: number, value: Val, ctx: EvalContext, span?: Span): Val => {
    ctx.budget.step(1, span);
    const k = keys[idx];
    const base = coll.tag === 'nil' ? EMPTY_MAP : coll;
    if (idx === keys.length - 1) {
      if (base.tag === 'map') return mapAssoc(base, k, value);
      if (base.tag === 'vec') {
        const i = asNum(k, 'assoc-in', span);
        if (!Number.isInteger(i) || i < 0 || i > base.items.length) {
          throw new SclError({ code: 'err/index', message: `assoc-in index ${i} out of bounds`, span });
        }
        const next = base.items.slice();
        next[i] = value;
        return makeVec(next);
      }
      throw new SclError({ code: 'err/type', message: `assoc-in cannot index ${valTypeName(base)}`, span });
    }
    const child = base.tag === 'map'
      ? mapGet(base, k, EMPTY_MAP)
      : base.tag === 'vec' && k.tag === 'int' && k.value >= 0 && k.value < base.items.length
        ? base.items[k.value]
        : EMPTY_MAP;
    const updated = assocInHelper(child, keys, idx + 1, value, ctx, span);
    return assocInHelper(base, [k], 0, updated, ctx, span);
  };

  def('core', 'assoc-in', (args, ctx, span) => {
    checkArity('assoc-in', args, 3, 3, span);
    const keys = toItems(args[1], 'assoc-in', span);
    if (keys.length === 0) return args[2];
    ctx.budget.alloc(keys.length * 2 + 1, span);
    return assocInHelper(args[0], keys, 0, args[2], ctx, span);
  });

  def('core', 'dissoc', (args, ctx, span) => {
    checkArity('dissoc', args, 1, Infinity, span);
    if (args[0].tag === 'nil') return NIL;
    if (args[0].tag !== 'map') {
      throw new SclError({ code: 'err/type', message: `dissoc expects a map, got ${valTypeName(args[0])}`, span });
    }
    let cur = args[0];
    for (let i = 1; i < args.length; i++) {
      ctx.budget.step(1, span);
      cur = mapDissoc(cur, args[i]);
    }
    ctx.budget.alloc(cur.entries.length + 1, span);
    return cur;
  });

  def('core', 'disj', (args, ctx, span) => {
    checkArity('disj', args, 1, Infinity, span);
    if (args[0].tag === 'nil') return NIL;
    if (args[0].tag !== 'set') {
      throw new SclError({ code: 'err/type', message: `disj expects a set, got ${valTypeName(args[0])}`, span });
    }
    let cur = args[0];
    for (let i = 1; i < args.length; i++) {
      ctx.budget.step(1, span);
      cur = setDisj(cur, args[i]);
    }
    ctx.budget.alloc(cur.items.length + 1, span);
    return cur;
  });

  def('core', 'update', (args, ctx, span) => {
    checkArity('update', args, 3, Infinity, span);
    const [coll, key, fn, ...extra] = args;
    const prev = coll.tag === 'map'
      ? mapGet(coll, key, NIL)
      : (coll.tag === 'vec' && key.tag === 'int' && key.value >= 0 && key.value < coll.items.length)
        ? coll.items[key.value]
        : NIL;
    const nextVal = ctx.invoke(fn, [prev, ...extra], span);
    return assocInHelper(coll, [key], 0, nextVal, ctx, span);
  });

  def('core', 'update-in', (args, ctx, span) => {
    checkArity('update-in', args, 3, Infinity, span);
    const [coll, keysVal, fn, ...extra] = args;
    const keys = toItems(keysVal, 'update-in', span);
    if (keys.length === 0) return ctx.invoke(fn, [coll, ...extra], span);
    let cur = coll;
    for (const k of keys) {
      if (cur.tag === 'map') cur = mapGet(cur, k, NIL);
      else if (cur.tag === 'vec' && k.tag === 'int' && k.value >= 0 && k.value < cur.items.length) cur = cur.items[k.value];
      else { cur = NIL; break; }
    }
    const nextVal = ctx.invoke(fn, [cur, ...extra], span);
    return assocInHelper(coll, keys, 0, nextVal, ctx, span);
  });

  def('core', 'merge', (args, ctx, span) => {
    let cur = EMPTY_MAP;
    let any = false;
    for (const m of args) {
      if (m.tag === 'nil') continue;
      if (m.tag !== 'map') {
        throw new SclError({ code: 'err/type', message: `merge expects maps or nil, got ${valTypeName(m)}`, span });
      }
      any = true;
      for (const [k, v] of m.entries) {
        ctx.budget.step(1, span);
        cur = mapAssoc(cur, k, v);
      }
    }
    if (!any) return NIL;
    ctx.budget.alloc(cur.entries.length * 2 + 1, span);
    return cur;
  });

  def('core', 'conj', (args, ctx, span) => {
    checkArity('conj', args, 1, Infinity, span);
    const coll = args[0];
    const adds = args.slice(1);
    if (coll.tag === 'nil') {
      ctx.budget.alloc(adds.length + 1, span);
      return makeList(adds.slice().reverse());
    }
    if (coll.tag === 'vec') {
      ctx.budget.alloc(coll.items.length + adds.length + 1, span);
      return makeVec([...coll.items, ...adds]);
    }
    if (coll.tag === 'list') {
      ctx.budget.alloc(coll.items.length + adds.length + 1, span);
      return makeList([...adds.slice().reverse(), ...coll.items]);
    }
    if (coll.tag === 'set') {
      let cur = coll;
      for (const x of adds) {
        ctx.budget.step(1, span);
        cur = setConj(cur, x);
      }
      ctx.budget.alloc(cur.items.length + 1, span);
      return cur;
    }
    if (coll.tag === 'map') {
      let cur = coll;
      for (const x of adds) {
        ctx.budget.step(1, span);
        if (x.tag === 'vec' && x.items.length === 2) {
          cur = mapAssoc(cur, x.items[0], x.items[1]);
        } else if (x.tag === 'map') {
          for (const [k, v] of x.entries) cur = mapAssoc(cur, k, v);
        } else if (x.tag !== 'nil') {
          throw new SclError({ code: 'err/type', message: `conj on map expects [k v] pair or map, got ${valTypeName(x)}`, span });
        }
      }
      ctx.budget.alloc(cur.entries.length * 2 + 1, span);
      return cur;
    }
    throw new SclError({ code: 'err/type', message: `conj not supported on ${valTypeName(coll)}`, span });
  });

  def('core', 'concat', (args, ctx, span) => {
    const out: Val[] = [];
    for (const a of args) {
      const items = toItems(a, 'concat', span);
      ctx.budget.step(items.length + 1, span);
      ctx.budget.alloc(items.length + 1, span);
      for (const el of items) out.push(el);
    }
    return makeList(out);
  });

  def('core', 'first', (args, _ctx, span) => {
    checkArity('first', args, 1, 1, span);
    const items = toItems(args[0], 'first', span);
    return items.length > 0 ? items[0] : NIL;
  });

  def('core', 'second', (args, _ctx, span) => {
    checkArity('second', args, 1, 1, span);
    const items = toItems(args[0], 'second', span);
    return items.length > 1 ? items[1] : NIL;
  });

  def('core', 'last', (args, _ctx, span) => {
    checkArity('last', args, 1, 1, span);
    const items = toItems(args[0], 'last', span);
    return items.length > 0 ? items[items.length - 1] : NIL;
  });

  def('core', 'rest', (args, ctx, span) => {
    checkArity('rest', args, 1, 1, span);
    const items = toItems(args[0], 'rest', span);
    if (items.length <= 1) return EMPTY_LIST;
    ctx.budget.alloc(items.length, span);
    return makeList(items.slice(1));
  });

  def('core', 'next', (args, ctx, span) => {
    checkArity('next', args, 1, 1, span);
    const items = toItems(args[0], 'next', span);
    if (items.length <= 1) return NIL;
    ctx.budget.alloc(items.length, span);
    return makeList(items.slice(1));
  });

  def('core', 'nth', (args, _ctx, span) => {
    checkArity('nth', args, 2, 3, span);
    const items = toItems(args[0], 'nth', span);
    const idx = asNum(args[1], 'nth', span);
    if (!Number.isInteger(idx)) {
      throw new SclError({ code: 'err/type', message: `nth index must be an integer, got ${idx}`, span });
    }
    if (idx < 0 || idx >= items.length) {
      if (args.length === 3) return args[2];
      throw new SclError({ code: 'err/index', message: `Index ${idx} out of bounds for length ${items.length}`, span });
    }
    return items[idx];
  });

  def('core', 'keys', (args, ctx, span) => {
    checkArity('keys', args, 1, 1, span);
    if (args[0].tag === 'nil') return NIL;
    if (args[0].tag !== 'map') throw new SclError({ code: 'err/type', message: `keys expects a map, got ${valTypeName(args[0])}`, span });
    ctx.budget.alloc(args[0].entries.length + 1, span);
    return makeList(args[0].entries.map(([k]) => k));
  });

  def('core', 'vals', (args, ctx, span) => {
    checkArity('vals', args, 1, 1, span);
    if (args[0].tag === 'nil') return NIL;
    if (args[0].tag !== 'map') throw new SclError({ code: 'err/type', message: `vals expects a map, got ${valTypeName(args[0])}`, span });
    ctx.budget.alloc(args[0].entries.length + 1, span);
    return makeList(args[0].entries.map(([, v]) => v));
  });

  def('core', 'into', (args, ctx, span) => {
    checkArity('into', args, 2, 2, span);
    const [to, from] = args;
    const items = toItems(from, 'into', span);
    ctx.budget.step(items.length + 1, span);
    ctx.budget.alloc(items.length + 1, span);
    if (to.tag === 'vec') return makeVec([...to.items, ...items]);
    if (to.tag === 'list') return makeList([...items.slice().reverse(), ...to.items]);
    if (to.tag === 'set') {
      let cur = to;
      for (const x of items) cur = setConj(cur, x);
      return cur;
    }
    if (to.tag === 'map') {
      let cur = to;
      for (const x of items) {
        if (x.tag === 'vec' && x.items.length === 2) cur = mapAssoc(cur, x.items[0], x.items[1]);
        else throw new SclError({ code: 'err/type', message: `into map expects [k v] pairs, got ${prStr(x)}`, span });
      }
      return cur;
    }
    throw new SclError({ code: 'err/type', message: `into not supported for target ${valTypeName(to)}`, span });
  });

  def('core', 'range', (args, ctx, span) => {
    checkArity('range', args, 1, 3, span);
    let start = 0;
    let end: number;
    let step = 1;
    let allInt = true;
    if (args.length === 1) {
      allInt = args[0].tag === 'int';
      end = asNum(args[0], 'range', span);
    } else if (args.length === 2) {
      allInt = args[0].tag === 'int' && args[1].tag === 'int';
      start = asNum(args[0], 'range', span);
      end = asNum(args[1], 'range', span);
    } else {
      allInt = args[0].tag === 'int' && args[1].tag === 'int' && args[2].tag === 'int';
      start = asNum(args[0], 'range', span);
      end = asNum(args[1], 'range', span);
      step = asNum(args[2], 'range', span);
    }
    if (step === 0) throw new SclError({ code: 'err/domain', message: 'range step cannot be 0', span });
    const out: Val[] = [];
    if (step > 0) {
      for (let x = start; x < end; x += step) {
        ctx.budget.step(1, span);
        ctx.budget.alloc(1, span);
        out.push(makeNumber(x, allInt));
      }
    } else {
      for (let x = start; x > end; x += step) {
        ctx.budget.step(1, span);
        ctx.budget.alloc(1, span);
        out.push(makeNumber(x, allInt));
      }
    }
    return makeList(out);
  });

  def('core', 'repeat', (args, ctx, span) => {
    checkArity('repeat', args, 2, 2, span);
    const n = asNum(args[0], 'repeat', span);
    if (!Number.isInteger(n) || n < 0) {
      throw new SclError({ code: 'err/domain', message: `repeat count must be a non-negative integer, got ${n}`, span });
    }
    const out: Val[] = [];
    for (let i = 0; i < n; i++) {
      ctx.budget.step(1, span);
      ctx.budget.alloc(1, span);
      out.push(args[1]);
    }
    return makeList(out);
  });

  def('core', 'take', (args, ctx, span) => {
    checkArity('take', args, 2, 2, span);
    const n = Math.max(0, Math.floor(asNum(args[0], 'take', span)));
    const items = toItems(args[1], 'take', span);
    const sliced = items.slice(0, n);
    ctx.budget.alloc(sliced.length + 1, span);
    return makeList(sliced);
  });

  def('core', 'drop', (args, ctx, span) => {
    checkArity('drop', args, 2, 2, span);
    const n = Math.max(0, Math.floor(asNum(args[0], 'drop', span)));
    const items = toItems(args[1], 'drop', span);
    const sliced = items.slice(n);
    ctx.budget.alloc(sliced.length + 1, span);
    return makeList(sliced);
  });

  def('core', 'reverse', (args, ctx, span) => {
    checkArity('reverse', args, 1, 1, span);
    const items = toItems(args[0], 'reverse', span);
    ctx.budget.alloc(items.length + 1, span);
    return makeList(items.slice().reverse());
  });

  def('core', 'distinct', (args, ctx, span) => {
    checkArity('distinct', args, 1, 1, span);
    const items = toItems(args[0], 'distinct', span);
    let seen = EMPTY_SET;
    const out: Val[] = [];
    for (const el of items) {
      ctx.budget.step(1, span);
      if (!setHas(seen, el)) {
        seen = setConj(seen, el);
        out.push(el);
      }
    }
    ctx.budget.alloc(out.length + 1, span);
    return makeList(out);
  });

  def('core', 'flatten', (args, ctx, span) => {
    checkArity('flatten', args, 1, 1, span);
    const out: Val[] = [];
    const walk = (v: Val) => {
      ctx.budget.step(1, span);
      if (v.tag === 'list' || v.tag === 'vec' || v.tag === 'set') {
        for (const el of v.items) walk(el);
      } else if (v.tag !== 'nil') {
        ctx.budget.alloc(1, span);
        out.push(v);
      }
    };
    walk(args[0]);
    return makeList(out);
  });

  def('core', 'zip', (args, ctx, span) => {
    if (args.length === 0) return EMPTY_LIST;
    const seqs = args.map((a) => toItems(a, 'zip', span));
    const len = Math.min(...seqs.map((s) => s.length));
    const out: Val[] = [];
    for (let i = 0; i < len; i++) {
      ctx.budget.step(1, span);
      ctx.budget.alloc(seqs.length + 1, span);
      out.push(makeVec(seqs.map((s) => s[i])));
    }
    return makeList(out);
  });

  def('core', 'map', (args, ctx, span) => {
    checkArity('map', args, 2, Infinity, span);
    const fn = args[0];
    const seqs = args.slice(1).map((a) => toItems(a, 'map', span));
    const len = Math.min(...seqs.map((s) => s.length));
    const out: Val[] = [];
    for (let i = 0; i < len; i++) {
      ctx.budget.step(1, span);
      const callArgs = seqs.map((s) => s[i]);
      out.push(ctx.invoke(fn, callArgs, span));
    }
    ctx.budget.alloc(out.length + 1, span);
    return makeList(out);
  });

  def('core', 'map-indexed', (args, ctx, span) => {
    checkArity('map-indexed', args, 2, 2, span);
    const [fn, coll] = args;
    const items = toItems(coll, 'map-indexed', span);
    const out: Val[] = [];
    for (let i = 0; i < items.length; i++) {
      ctx.budget.step(1, span);
      out.push(ctx.invoke(fn, [makeInt(i), items[i]], span));
    }
    ctx.budget.alloc(out.length + 1, span);
    return makeList(out);
  });

  def('core', 'mapcat', (args, ctx, span) => {
    checkArity('mapcat', args, 2, Infinity, span);
    const fn = args[0];
    const seqs = args.slice(1).map((a) => toItems(a, 'mapcat', span));
    const len = Math.min(...seqs.map((s) => s.length));
    const out: Val[] = [];
    for (let i = 0; i < len; i++) {
      ctx.budget.step(1, span);
      const res = ctx.invoke(fn, seqs.map((s) => s[i]), span);
      const sub = toItems(res, 'mapcat', span);
      ctx.budget.alloc(sub.length + 1, span);
      for (const el of sub) out.push(el);
    }
    return makeList(out);
  });

  def('core', 'filter', (args, ctx, span) => {
    checkArity('filter', args, 2, 2, span);
    const [pred, coll] = args;
    const items = toItems(coll, 'filter', span);
    const out: Val[] = [];
    for (const el of items) {
      ctx.budget.step(1, span);
      if (isTruthy(ctx.invoke(pred, [el], span))) out.push(el);
    }
    ctx.budget.alloc(out.length + 1, span);
    return makeList(out);
  });

  def('core', 'remove', (args, ctx, span) => {
    checkArity('remove', args, 2, 2, span);
    const [pred, coll] = args;
    const items = toItems(coll, 'remove', span);
    const out: Val[] = [];
    for (const el of items) {
      ctx.budget.step(1, span);
      if (!isTruthy(ctx.invoke(pred, [el], span))) out.push(el);
    }
    ctx.budget.alloc(out.length + 1, span);
    return makeList(out);
  });

  def('core', 'reduce', (args, ctx, span) => {
    checkArity('reduce', args, 2, 3, span);
    const fn = args[0];
    if (args.length === 3) {
      let acc = args[1];
      const items = toItems(args[2], 'reduce', span);
      for (const el of items) {
        ctx.budget.step(1, span);
        acc = ctx.invoke(fn, [acc, el], span);
      }
      return acc;
    }
    const items = toItems(args[1], 'reduce', span);
    if (items.length === 0) return ctx.invoke(fn, [], span);
    let acc = items[0];
    for (let i = 1; i < items.length; i++) {
      ctx.budget.step(1, span);
      acc = ctx.invoke(fn, [acc, items[i]], span);
    }
    return acc;
  });

  def('core', 'some', (args, ctx, span) => {
    checkArity('some', args, 2, 2, span);
    const [pred, coll] = args;
    const items = toItems(coll, 'some', span);
    for (const el of items) {
      ctx.budget.step(1, span);
      const r = ctx.invoke(pred, [el], span);
      if (isTruthy(r)) return r;
    }
    return NIL;
  });

  def('core', 'every?', (args, ctx, span) => {
    checkArity('every?', args, 2, 2, span);
    const [pred, coll] = args;
    const items = toItems(coll, 'every?', span);
    for (const el of items) {
      ctx.budget.step(1, span);
      if (!isTruthy(ctx.invoke(pred, [el], span))) return makeBool(false);
    }
    return makeBool(true);
  });

  def('core', 'sort', (args, ctx, span) => {
    checkArity('sort', args, 1, 2, span);
    const cmpFn = args.length === 2 ? args[0] : null;
    const items = toItems(args[args.length - 1], 'sort', span).slice();
    ctx.budget.step(items.length + 1, span);
    ctx.budget.alloc(items.length + 1, span);
    items.sort((a, b) => {
      ctx.budget.step(1, span);
      if (!cmpFn) return compareVal(a, b);
      const r = ctx.invoke(cmpFn, [a, b], span);
      if (r.tag === 'bool') return r.value ? -1 : 1;
      return asNum(r, 'sort comparator', span);
    });
    return makeList(items);
  });

  def('core', 'sort-by', (args, ctx, span) => {
    checkArity('sort-by', args, 2, 2, span);
    const [keyFn, coll] = args;
    const items = toItems(coll, 'sort-by', span);
    const decorated = items.map((item, idx) => {
      ctx.budget.step(1, span);
      return { item, key: ctx.invoke(keyFn, [item], span), idx };
    });
    decorated.sort((a, b) => {
      ctx.budget.step(1, span);
      const c = compareVal(a.key, b.key);
      return c !== 0 ? c : a.idx - b.idx;
    });
    ctx.budget.alloc(decorated.length + 1, span);
    return makeList(decorated.map((d) => d.item));
  });

  def('core', 'apply', (args, ctx, span) => {
    checkArity('apply', args, 2, Infinity, span);
    const fn = args[0];
    const leading = args.slice(1, -1);
    const tail = toItems(args[args.length - 1], 'apply', span);
    return ctx.invoke(fn, [...leading, ...tail], span);
  });

  // ── Strings, Symbols & Keywords ────────────────────────────────────────
  def('core', 'str', (args, ctx, span) => {
    let out = '';
    for (const a of args) {
      if (a.tag === 'nil') continue;
      out += prStr(a, false);
    }
    ctx.budget.alloc(Math.max(1, out.length), span);
    return makeStr(out);
  });

  def('core', 'pr-str', (args, ctx, span) => {
    const out = args.map((a) => prStr(a, true)).join(' ');
    ctx.budget.alloc(Math.max(1, out.length), span);
    return makeStr(out);
  });

  def('core', 'subs', (args, ctx, span) => {
    checkArity('subs', args, 2, 3, span);
    const s = asStr(args[0], 'subs', span);
    const start = Math.floor(asNum(args[1], 'subs', span));
    const end = args.length === 3 ? Math.floor(asNum(args[2], 'subs', span)) : s.length;
    if (start < 0 || end < start || end > s.length) {
      throw new SclError({ code: 'err/index', message: `subs range [${start}, ${end}) out of bounds for length ${s.length}`, span });
    }
    const out = s.slice(start, end);
    ctx.budget.alloc(Math.max(1, out.length), span);
    return makeStr(out);
  });

  def('str', 'join', (args, ctx, span) => {
    checkArity('str/join', args, 1, 2, span);
    const sep = args.length === 2 ? asStr(args[0], 'str/join', span) : '';
    const items = toItems(args[args.length - 1], 'str/join', span);
    const out = items.map((x) => (x.tag === 'nil' ? '' : prStr(x, false))).join(sep);
    ctx.budget.alloc(Math.max(1, out.length), span);
    return makeStr(out);
  });

  def('str', 'lower', (args, ctx, span) => {
    checkArity('str/lower', args, 1, 1, span);
    const out = asStr(args[0], 'str/lower', span).toLowerCase();
    ctx.budget.alloc(Math.max(1, out.length), span);
    return makeStr(out);
  });

  def('str', 'upper', (args, ctx, span) => {
    checkArity('str/upper', args, 1, 1, span);
    const out = asStr(args[0], 'str/upper', span).toUpperCase();
    ctx.budget.alloc(Math.max(1, out.length), span);
    return makeStr(out);
  });

  def('str', 'trim', (args, ctx, span) => {
    checkArity('str/trim', args, 1, 1, span);
    const out = asStr(args[0], 'str/trim', span).trim();
    ctx.budget.alloc(Math.max(1, out.length), span);
    return makeStr(out);
  });

  def('str', 'split', (args, ctx, span) => {
    checkArity('str/split', args, 2, 2, span);
    const s = asStr(args[0], 'str/split', span);
    const sep = asStr(args[1], 'str/split', span);
    const parts = s.split(sep).map((p) => makeStr(p));
    ctx.budget.alloc(parts.length + s.length + 1, span);
    return makeVec(parts);
  });

  def('core', 'name', (args, _ctx, span) => {
    checkArity('name', args, 1, 1, span);
    const v = args[0];
    if (v.tag === 'str') return v;
    if (v.tag === 'key' || v.tag === 'sym') return makeStr(v.name);
    throw new SclError({ code: 'err/type', message: `name expects string, symbol, or keyword, got ${valTypeName(v)}`, span });
  });

  def('core', 'namespace', (args, _ctx, span) => {
    checkArity('namespace', args, 1, 1, span);
    const v = args[0];
    if (v.tag === 'key' || v.tag === 'sym') return v.ns ? makeStr(v.ns) : NIL;
    throw new SclError({ code: 'err/type', message: `namespace expects symbol or keyword, got ${valTypeName(v)}`, span });
  });

  def('core', 'keyword', (args, _ctx, span) => {
    checkArity('keyword', args, 1, 2, span);
    if (args.length === 2) {
      return makeKey(asStr(args[1], 'keyword', span), args[0].tag === 'nil' ? null : asStr(args[0], 'keyword', span));
    }
    const v = args[0];
    if (v.tag === 'key') return v;
    if (v.tag === 'sym') return makeKey(v.name, v.ns);
    if (v.tag === 'str') return keyFromString(v.value);
    return NIL;
  });

  def('core', 'symbol', (args, _ctx, span) => {
    checkArity('symbol', args, 1, 2, span);
    if (args.length === 2) {
      return makeSym(asStr(args[1], 'symbol', span), args[0].tag === 'nil' ? null : asStr(args[0], 'symbol', span));
    }
    const v = args[0];
    if (v.tag === 'sym') return v;
    if (v.tag === 'key') return makeSym(v.name, v.ns);
    if (v.tag === 'str') return symFromString(v.value);
    throw new SclError({ code: 'err/type', message: `symbol expects string, symbol, or keyword, got ${valTypeName(v)}`, span });
  });

  def('core', 'gensym', (args, ctx, span) => {
    checkArity('gensym', args, 0, 1, span);
    const prefix = args.length === 1 ? asStr(args[0], 'gensym', span) : 'G__';
    ctx.gensymCounter++;
    return makeSym(`${prefix}${ctx.gensymCounter}`);
  });

  // ── Deterministic Noise ────────────────────────────────────────────────
  def('noise', 'perlin', (args, _ctx, span) => {
    checkArity('noise/perlin', args, 1, Infinity, span);
    const [x, y, z] = asVec3(args[0], 'noise/perlin', span);
    const opts = readOptsMap(args, 1, 'noise/perlin', span);
    const seed = Math.trunc(optNum(opts, 'seed', 0, 'noise/perlin', span));
    return makeFloat(perlin3(x, y, z, seed));
  }, 'Deterministic 3D Perlin noise at [x y z]. Options: {:seed 0}.');

  def('noise', 'fbm', (args, ctx, span) => {
    checkArity('noise/fbm', args, 1, Infinity, span);
    const [x, y, z] = asVec3(args[0], 'noise/fbm', span);
    const opts = readOptsMap(args, 1, 'noise/fbm', span);
    const octaves = optNum(opts, 'octaves', 4, 'noise/fbm', span);
    const lacunarity = optNum(opts, 'lacunarity', 2.0, 'noise/fbm', span);
    const gain = optNum(opts, 'gain', 0.5, 'noise/fbm', span);
    const seed = Math.trunc(optNum(opts, 'seed', 0, 'noise/fbm', span));
    ctx.budget.step(Math.max(1, Math.min(8, Math.floor(octaves))), span);
    return makeFloat(fbm3(x, y, z, octaves, lacunarity, gain, seed));
  }, 'Deterministic 3D fBM noise at [x y z]. Options: :octaves, :lacunarity, :gain, :seed.');

  def('noise', 'ridged', (args, ctx, span) => {
    checkArity('noise/ridged', args, 1, Infinity, span);
    const [x, y, z] = asVec3(args[0], 'noise/ridged', span);
    const opts = readOptsMap(args, 1, 'noise/ridged', span);
    const octaves = optNum(opts, 'octaves', 4, 'noise/ridged', span);
    const lacunarity = optNum(opts, 'lacunarity', 2.0, 'noise/ridged', span);
    const gain = optNum(opts, 'gain', 0.5, 'noise/ridged', span);
    const seed = Math.trunc(optNum(opts, 'seed', 0, 'noise/ridged', span));
    ctx.budget.step(Math.max(1, Math.min(8, Math.floor(octaves))), span);
    return makeFloat(ridged3(x, y, z, octaves, lacunarity, gain, seed));
  }, 'Deterministic 3D ridged multifractal noise in [0, 1].');

  def('noise', 'worley', (args, ctx, span) => {
    checkArity('noise/worley', args, 1, Infinity, span);
    const [x, y, z] = asVec3(args[0], 'noise/worley', span);
    const opts = readOptsMap(args, 1, 'noise/worley', span);
    const seed = Math.trunc(optNum(opts, 'seed', 0, 'noise/worley', span));
    ctx.budget.step(4, span);
    return makeFloat(worley3(x, y, z, seed));
  }, 'Deterministic 3D Worley cellular distance noise.');

  // ── Deterministic Seeded RNG ───────────────────────────────────────────
  def('rng', 'float', (args, ctx, span) => {
    checkArity('rng/float', args, 0, 0, span);
    return makeFloat(ctx.rng.nextFloat());
  }, 'Returns a deterministic float in [0.0, 1.0).');

  def('rng', 'range', (args, ctx, span) => {
    checkArity('rng/range', args, 2, 2, span);
    return makeFloat(ctx.rng.range(asNum(args[0], 'rng/range', span), asNum(args[1], 'rng/range', span)));
  }, 'Returns a deterministic float in [a, b).');

  def('rng', 'int', (args, ctx, span) => {
    checkArity('rng/int', args, 2, 2, span);
    return makeInt(ctx.rng.int(asNum(args[0], 'rng/int', span), asNum(args[1], 'rng/int', span)));
  }, 'Returns a deterministic integer in [a, b] inclusive.');

  def('rng', 'chance', (args, ctx, span) => {
    checkArity('rng/chance', args, 1, 1, span);
    return makeBool(ctx.rng.chance(asNum(args[0], 'rng/chance', span)));
  }, 'Returns true with deterministic probability p in [0, 1].');

  def('rng', 'pick', (args, ctx, span) => {
    checkArity('rng/pick', args, 1, 1, span);
    const items = toItems(args[0], 'rng/pick', span);
    if (items.length === 0) return NIL;
    const idx = Math.floor(ctx.rng.nextFloat() * items.length);
    return items[idx];
  }, 'Picks one element uniformly from a collection.');

  def('rng', 'weighted', (args, ctx, span) => {
    checkArity('rng/weighted', args, 1, 1, span);
    const pairs = toItems(args[0], 'rng/weighted', span);
    let total = 0;
    const entries: { item: Val; weight: number }[] = [];
    for (const p of pairs) {
      if (p.tag !== 'vec' || p.items.length !== 2) {
        throw new SclError({ code: 'err/type', message: 'rng/weighted expects [[item weight] ...]', span });
      }
      const w = asNum(p.items[1], 'rng/weighted weight', span);
      if (w < 0) throw new SclError({ code: 'err/domain', message: 'rng/weighted weights must be >= 0', span });
      total += w;
      entries.push({ item: p.items[0], weight: w });
    }
    if (total <= 0 || entries.length === 0) return NIL;
    let r = ctx.rng.nextFloat() * total;
    for (const e of entries) {
      r -= e.weight;
      if (r < 0) return e.item;
    }
    return entries[entries.length - 1].item;
  }, 'Picks an item from [[item weight] ...] proportional to weight.');

  def('rng', 'fork', (args, ctx, span) => {
    checkArity('rng/fork', args, 1, 1, span);
    const label = args[0].tag === 'str' ? args[0].value : prStr(args[0], false);
    const child = ctx.rng.fork(label);
    return makeInt(Math.floor(child.nextFloat() * 0x7fffffff));
  }, 'Derives a deterministic integer seed from the current RNG and a label.');

  // ── Errors & Introspection ─────────────────────────────────────────────
  def('core', 'throw', (args, _ctx, span) => {
    checkArity('throw', args, 1, 2, span);
    if (args.length === 1) {
      throw new SclError({ code: 'err/user', message: prStr(args[0], false), span });
    }
    const code = args[0].tag === 'key' ? fullName(args[0]) : asStr(args[0], 'throw', span);
    // User code cannot forge uncatchable traps via `throw`:
    throw new SclError({
      code,
      message: prStr(args[1], false),
      trap: false,
      span,
    });
  }, 'Raises a recoverable error: (throw :err/domain "message").');

  def('core', 'doc', (args, ctx, span) => {
    checkArity('doc', args, 1, 1, span);
    const target = args[0];
    if (target.tag === 'sym') {
      const d = ctx.lookupDoc(target);
      return d ? makeStr(d) : NIL;
    }
    if (target.tag === 'fn' && target.doc) return makeStr(target.doc);
    return NIL;
  }, 'Returns the documentation string for a symbol (quoted) or function.');

  def('core', 'macroexpand-1', (args, ctx, span) => {
    checkArity('macroexpand-1', args, 1, 1, span);
    return ctx.macroexpand1(args[0]).expanded;
  }, 'Expands a form one macro step if it is a macro call.');

  def('core', 'macroexpand', (args, ctx, span) => {
    checkArity('macroexpand', args, 1, 1, span);
    return ctx.macroexpand(args[0]);
  }, 'Repeatedly expands a form until its outermost form is not a macro call.');

  // Ensure empty singletons remain reachable if needed
  void EMPTY_VEC;
}
