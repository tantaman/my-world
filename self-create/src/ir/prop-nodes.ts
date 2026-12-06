/**
 * What a drawn prop is made of. A prop with a `:draw` function in SCL returns
 * nodes, afresh for each frame, from its params and the clock: cel-shaded
 * solids, SDF forms, flat faces drawn on like a canvas, and groups of those.
 * Anything that moves, ticks over or drifts is that function answering
 * differently; a flock of particles is just a `for`. This reads what it
 * returned into plain typed data, and is as strict as the rest of the
 * compiler about what it doesn't know.
 */
import { NIL, SclError, fullName, makeKey, mapGet, prStr, valTypeName } from '../lang/index.ts';
import type { MapVal, Span, Val } from '../lang/index.ts';
import { compileFormParts } from './sdf-compiler.ts';
import type { CompiledSdf, SdfLimits } from './sdf-compiler.ts';

const MAX_PROP_NODES = 600;
const MAX_FACE_OPS = 400;
const MAX_FACE_PIXELS = 2048; // a side
const MAX_NODE_DEPTH = 12;

type V2 = readonly [number, number];
type V3 = readonly [number, number, number];

export type PropParamValue = number | V3 | string | boolean;

export type Paint =
  | string // a CSS colour
  | { readonly gradient: 'linear' | 'radial'; readonly at: readonly [number, number, number, number]; readonly stops: readonly (readonly [number, string])[] };

interface Ink {
  readonly fill: Paint | null;
  readonly stroke: Paint | null;
  readonly width: number; // px
  readonly alpha: number;
  readonly cap: 'butt' | 'round' | 'square';
  readonly dash: readonly number[];
}

/** One mark on a face, in its canvas's pixels, y downward. */
export type FaceOp = Ink &
  (
    | { readonly op: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly radius: number }
    | { readonly op: 'ellipse'; readonly x: number; readonly y: number; readonly rx: number; readonly ry: number; readonly rot: number }
    | { readonly op: 'path'; readonly d: string } // SVG path data
    | { readonly op: 'poly'; readonly points: readonly V2[]; readonly close: boolean }
    | {
        readonly op: 'text';
        readonly text: string;
        readonly x: number;
        readonly y: number;
        readonly size: number;
        readonly weight: number;
        readonly font: string;
        readonly align: 'left' | 'center' | 'right';
        readonly baseline: 'top' | 'middle' | 'alphabetic' | 'bottom';
        readonly maxWidth: number | null;
        readonly rot: number; // degrees, about [x y]
      }
  );

interface Placed {
  readonly at: V3;
  readonly rot: V3; // degrees XYZ
  readonly scale: V3;
}

export type SolidShape = 'box' | 'cyl' | 'sphere' | 'cone' | 'torus';

export type PropNode = Placed &
  (
    | { readonly type: 'group'; readonly children: readonly PropNode[] }
    | {
        readonly type: 'solid';
        readonly shape: SolidShape;
        readonly dims: readonly number[]; // box: w h d; cyl: rtop r h sides; sphere: r around down; cone: r h sides; torus: r tube arc
        readonly color: V3;
        readonly shade: V3 | null; // null: derived from the colour
        readonly ink: V3 | null;
        readonly emissive: V3;
        readonly metallic: number;
        readonly rim: number;
        readonly outline: number; // 0 for none
        readonly castShadow: boolean;
        readonly flat: boolean; // unlit, unoutlined: a drawn line rather than a thing
      }
    | { readonly type: 'form'; readonly parts: readonly CompiledSdf[]; readonly resolution: number }
    | {
        readonly type: 'face';
        readonly size: V2; // world units
        readonly px: V2; // canvas pixels
        readonly ops: readonly FaceOp[];
        readonly opacity: number;
        readonly depthWrite: boolean;
        readonly order: number;
        readonly anisotropy: number;
      }
  );

const COMMON_KEYS = ['node', 'at', 'rot', 'scale'];
const MATERIAL_KEYS = ['color', 'shade', 'ink', 'emissive', 'metallic', 'rim', 'outline', 'cast-shadow', 'flat'];
const NODE_KEYS: Record<string, readonly string[]> = {
  group: ['children'],
  box: ['size', ...MATERIAL_KEYS],
  cyl: ['r', 'rt', 'h', 'sides', ...MATERIAL_KEYS],
  sphere: ['r', 'segments', ...MATERIAL_KEYS],
  cone: ['r', 'h', 'sides', ...MATERIAL_KEYS],
  torus: ['r', 'tube', 'arc', ...MATERIAL_KEYS],
  form: ['form', 'res'],
  face: ['size', 'px', 'draw', 'opacity', 'depth-write', 'order', 'anisotropy'],
};
const INK_KEYS = ['op', 'fill', 'stroke', 'width', 'alpha', 'cap', 'dash'];
const OP_KEYS: Record<string, readonly string[]> = {
  rect: ['x', 'y', 'w', 'h', 'radius'],
  ellipse: ['x', 'y', 'r', 'rx', 'ry', 'rot'],
  path: ['d'],
  poly: ['points', 'close'],
  text: ['text', 'x', 'y', 'size', 'weight', 'font', 'align', 'baseline', 'max-width', 'rot'],
};
const DEFAULT_FONT = '"Avenir Next", ui-rounded, system-ui, sans-serif';

export interface PropReader {
  readonly who: string;
  readonly span?: Span;
  readonly sdfLimits?: Partial<SdfLimits>;
  /** SDF forms already compiled, so one `def`'d outside a draw function costs once. */
  readonly forms: WeakMap<Val, readonly CompiledSdf[]>;
}

class Fields {
  readonly m: MapVal;
  readonly who: string;
  readonly span: Span | undefined;

  constructor(m: MapVal, who: string, span?: Span) {
    this.m = m;
    this.who = who;
    this.span = span;
  }

  fail(message: string, expected?: readonly string[]): never {
    throw new SclError({ code: 'err/type', phase: 'validate', message: `${this.who}: ${message}`, span: this.span, expected: expected ? [...expected] : undefined });
  }

  allow(keys: readonly string[]): void {
    for (const [key] of this.m.entries) {
      const name = key.tag === 'key' ? fullName(key) : prStr(key);
      if (!keys.includes(name)) this.fail(`unknown key :${name}`, keys.map((a) => `:${a}`));
    }
  }

  raw(key: string): Val {
    return mapGet(this.m, makeKey(key), NIL);
  }

  num(key: string, fallback: number): number {
    const v = this.raw(key);
    if (v.tag === 'nil') return fallback;
    if (v.tag === 'int' || v.tag === 'float') return v.value;
    return this.fail(`:${key} expected a number, got ${prStr(v)}`);
  }

  bool(key: string, fallback: boolean): boolean {
    const v = this.raw(key);
    return v.tag === 'nil' ? fallback : !(v.tag === 'bool' && !v.value);
  }

  str(key: string, fallback: string): string {
    const v = this.raw(key);
    if (v.tag === 'nil') return fallback;
    if (v.tag === 'str') return v.value;
    if (v.tag === 'key') return fullName(v);
    return this.fail(`:${key} expected a string, got ${prStr(v)}`);
  }

  oneOf<T extends string>(key: string, options: readonly T[], fallback: T): T {
    const s = this.str(key, fallback) as T;
    return options.includes(s) ? s : this.fail(`:${key} got ${s}`, options.map((o) => `:${o}`));
  }

  numbers(v: Val, count: number | null, what: string): number[] {
    if ((v.tag !== 'vec' && v.tag !== 'list') || (count !== null && v.items.length !== count)) {
      this.fail(`${what} expected ${count ?? 'some'} numbers, got ${prStr(v)}`);
    }
    return (v as Extract<Val, { tag: 'vec' }>).items.map((x) =>
      x.tag === 'int' || x.tag === 'float' ? x.value : this.fail(`${what} expected numbers, got ${prStr(x)}`),
    );
  }

  v3(key: string, fallback: V3): V3 {
    const v = this.raw(key);
    return v.tag === 'nil' ? fallback : (this.numbers(v, 3, `:${key}`) as unknown as V3);
  }

  optV3(key: string): V3 | null {
    return this.raw(key).tag === 'nil' ? null : this.v3(key, [0, 0, 0]);
  }

  v2(key: string, fallback: V2): V2 {
    const v = this.raw(key);
    return v.tag === 'nil' ? fallback : (this.numbers(v, 2, `:${key}`) as unknown as V2);
  }

  scale(): V3 {
    const v = this.raw('scale');
    if (v.tag === 'int' || v.tag === 'float') return [v.value, v.value, v.value];
    return this.v3('scale', [1, 1, 1]);
  }

  paint(key: string): Paint | null {
    const v = this.raw(key);
    if (v.tag === 'nil') return null;
    if (v.tag === 'str') return v.value;
    if (v.tag === 'vec') {
      const [r, g, b, a = 1] = this.numbers(v, null, `:${key}`);
      return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
    }
    if (v.tag === 'map') {
      const g = new Fields(v, `${this.who} :${key}`, this.span);
      g.allow(['linear', 'radial', 'stops']);
      const gradient = g.raw('radial').tag === 'nil' ? 'linear' : 'radial';
      const at = g.numbers(g.raw(gradient), 4, `:${gradient}`) as [number, number, number, number];
      const list = g.raw('stops');
      if (list.tag !== 'vec') return g.fail(':stops expected [[offset colour] ...]');
      const stops = list.items.map((s): [number, string] => {
        if (s.tag !== 'vec' || s.items.length !== 2) return g.fail(`:stops expected [offset colour], got ${prStr(s)}`);
        const [o, c] = s.items;
        if ((o.tag !== 'int' && o.tag !== 'float') || c.tag !== 'str') return g.fail(`:stops expected [offset "colour"], got ${prStr(s)}`);
        return [o.value, c.value];
      });
      return { gradient, at, stops };
    }
    return this.fail(`:${key} expected a colour or gradient, got ${prStr(v)}`);
  }
}

/** Vectors, lists and nils nest freely, so `for` and `when` can be used to build with. */
function flatten(v: Val, out: Val[], depth = 0): Val[] {
  if (v.tag === 'nil') return out;
  if ((v.tag === 'vec' || v.tag === 'list') && depth < MAX_NODE_DEPTH) {
    for (const el of v.items) flatten(el, out, depth + 1);
  } else {
    out.push(v);
  }
  return out;
}

function readOp(v: Val, who: string, span?: Span): FaceOp {
  if (v.tag !== 'map') throw new SclError({ code: 'err/type', phase: 'validate', message: `${who} expected a drawing op, got ${valTypeName(v)}`, span });
  const f = new Fields(v, who, span);
  const op = f.str('op', '');
  const own = OP_KEYS[op];
  if (!own) f.fail(`unknown :op :${op}`, Object.keys(OP_KEYS).map((o) => `:${o}`));
  f.allow([...INK_KEYS, ...own]);
  const dash = f.raw('dash');
  const ink: Ink = {
    fill: f.paint('fill'),
    stroke: f.paint('stroke'),
    width: f.num('width', 1),
    alpha: Math.max(0, Math.min(1, f.num('alpha', 1))),
    cap: f.oneOf('cap', ['butt', 'round', 'square'], 'butt'),
    dash: dash.tag === 'nil' ? [] : f.numbers(dash, null, ':dash'),
  };
  if (op === 'rect') return { ...ink, op, x: f.num('x', 0), y: f.num('y', 0), w: f.num('w', 0), h: f.num('h', 0), radius: f.num('radius', 0) };
  if (op === 'ellipse') {
    const r = f.num('r', 0);
    return { ...ink, op, x: f.num('x', 0), y: f.num('y', 0), rx: f.num('rx', r), ry: f.num('ry', r), rot: f.num('rot', 0) };
  }
  if (op === 'path') return { ...ink, op, d: f.str('d', '') };
  if (op === 'poly') {
    const points = flatten(f.raw('points'), [], MAX_NODE_DEPTH - 1).map((p) => f.numbers(p, 2, ':points') as unknown as V2);
    return { ...ink, op, points, close: f.bool('close', true) };
  }
  const max = f.raw('max-width');
  return {
    ...ink,
    op: 'text',
    text: f.str('text', ''),
    x: f.num('x', 0),
    y: f.num('y', 0),
    size: f.num('size', 32),
    weight: f.num('weight', 700),
    font: f.str('font', DEFAULT_FONT),
    align: f.oneOf('align', ['left', 'center', 'right'], 'center'),
    baseline: f.oneOf('baseline', ['top', 'middle', 'alphabetic', 'bottom'], 'middle'),
    maxWidth: max.tag === 'nil' ? null : f.num('max-width', 0),
    rot: f.num('rot', 0),
  };
}

function readNode(v: Val, reader: PropReader, who: string, count: { n: number }, depth: number): PropNode {
  const fail = (message: string): never => {
    throw new SclError({ code: 'err/type', phase: 'validate', message: `${who}: ${message}`, span: reader.span });
  };
  if (v.tag !== 'map') return fail(`expected a prop node, got ${prStr(v)}`);
  if (++count.n > MAX_PROP_NODES) fail(`more than ${MAX_PROP_NODES} nodes`);
  const f = new Fields(v, who, reader.span);
  const type = f.str('node', '');
  const own = NODE_KEYS[type];
  if (!own) f.fail(`unknown :node :${type}`, Object.keys(NODE_KEYS).map((n) => `:${n}`));
  f.allow([...COMMON_KEYS, ...own]);
  const placed: Placed = { at: f.v3('at', [0, 0, 0]), rot: f.v3('rot', [0, 0, 0]), scale: f.scale() };

  if (type === 'group') {
    if (depth >= MAX_NODE_DEPTH) fail('groups nest too deep');
    return { ...placed, type, children: flatten(f.raw('children'), []).map((c, i) => readNode(c, reader, `${who}.${i}`, count, depth + 1)) };
  }
  if (type === 'form') {
    const form = f.raw('form');
    let parts = reader.forms.get(form);
    if (!parts) {
      parts = compileFormParts(form, reader.sdfLimits);
      reader.forms.set(form, parts);
    }
    return { ...placed, type, parts, resolution: Math.max(12, Math.min(48, Math.round(f.num('res', 26)))) };
  }
  if (type === 'face') {
    const size = f.v2('size', [1, 1]);
    const px = f.v2('px', [256, 256]);
    if (!(size[0] > 0 && size[1] > 0)) f.fail(':size must be > 0');
    if (!px.every((n) => n >= 1 && n <= MAX_FACE_PIXELS)) f.fail(`:px must be within 1..${MAX_FACE_PIXELS}`);
    const ops = flatten(f.raw('draw'), []);
    if (ops.length > MAX_FACE_OPS) f.fail(`more than ${MAX_FACE_OPS} drawing ops`);
    return {
      ...placed,
      type,
      size,
      px: [Math.round(px[0]), Math.round(px[1])],
      ops: ops.map((op, i) => readOp(op, `${who} :draw[${i}]`, reader.span)),
      opacity: Math.max(0, Math.min(1, f.num('opacity', 1))),
      depthWrite: f.bool('depth-write', true),
      order: f.num('order', 0),
      anisotropy: f.num('anisotropy', 4),
    };
  }

  const shape = type as SolidShape;
  let dims: number[];
  if (shape === 'box') dims = [...f.v3('size', [1, 1, 1])];
  else if (shape === 'cyl') dims = [f.num('rt', f.num('r', 0.5)), f.num('r', 0.5), f.num('h', 1), Math.round(f.num('sides', 16))];
  else if (shape === 'sphere') dims = [f.num('r', 0.5), ...f.v2('segments', [18, 12])];
  else if (shape === 'cone') dims = [f.num('r', 0.5), f.num('h', 1), Math.round(f.num('sides', 16))];
  else dims = [f.num('r', 0.6), f.num('tube', 0.09), f.num('arc', 360)];
  return {
    ...placed,
    type: 'solid',
    shape,
    dims,
    color: f.v3('color', [0.95, 0.9, 0.8]),
    shade: f.optV3('shade'),
    ink: f.optV3('ink'),
    emissive: f.v3('emissive', [0, 0, 0]),
    metallic: f.num('metallic', 0),
    rim: f.num('rim', 0.18),
    outline: Math.max(0, f.num('outline', 1)),
    castShadow: f.bool('cast-shadow', true),
    flat: f.bool('flat', false),
  };
}

export function readPropNodes(v: Val, reader: PropReader): PropNode[] {
  const count = { n: 0 };
  return flatten(v, []).map((n, i) => readNode(n, reader, `${reader.who} node ${i}`, count, 0));
}
