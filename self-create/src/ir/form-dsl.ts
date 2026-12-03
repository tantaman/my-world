import {
  NIL,
  SclError,
  asNum,
  asVec3,
  makeFloat,
  makeInt,
  makeKey,
  makeMap,
  makeVec,
  makeVec3,
  mapGet,
  mapHas,
  prStr,
  valTypeName,
} from '../lang/index.ts';
import type { EvalContext, MapEntry, MapVal, SclRuntime, Span, Val } from '../lang/index.ts';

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

function asMap(v: Val, who: string, span?: Span): MapVal {
  if (v.tag !== 'map') {
    throw new SclError({
      code: 'err/type',
      message: `${who} expected an options map {...}, got ${valTypeName(v)} (${prStr(v)})`,
      span,
      expected: ['map'],
    });
  }
  return v;
}

function flattenForms(args: readonly Val[], who: string, span?: Span): Val[] {
  const out: Val[] = [];
  const visit = (v: Val) => {
    if (v.tag === 'nil') return;
    if (v.tag === 'list' || v.tag === 'vec') {
      for (const el of v.items) visit(el);
      return;
    }
    if (v.tag === 'map') {
      out.push(v);
      return;
    }
    throw new SclError({
      code: 'err/type',
      message: `${who} expected form node(s), got ${valTypeName(v)} (${prStr(v)})`,
      span,
    });
  };
  for (const a of args) visit(a);
  if (out.length === 0) {
    throw new SclError({
      code: 'err/arity',
      message: `${who} requires at least 1 form`,
      span,
    });
  }
  return out;
}

function tagged(typeName: string, extra: readonly MapEntry[], ctx: EvalContext, span?: Span): MapVal {
  ctx.budget.alloc(extra.length * 2 + 3, span);
  return makeMap([[makeKey('type'), makeKey(typeName, 'sdf')], ...extra]);
}

function readNumOrMap(args: readonly Val[], who: string, keyNames: readonly string[], span?: Span): MapVal {
  if (args.length === 1 && args[0].tag === 'map') return args[0];
  if (args.length === keyNames.length) {
    const pairs: MapEntry[] = keyNames.map((k, i) => [makeKey(k), args[i]]);
    return makeMap(pairs);
  }
  throw new SclError({
    code: 'err/arity',
    message: `${who} expects an options map or positional args (${keyNames.join(' ')})`,
    span,
  });
}

function optNum(m: MapVal, key: string, fallback: number, who: string, span?: Span): number {
  const k = makeKey(key);
  if (!mapHas(m, k)) return fallback;
  return asNum(mapGet(m, k), `${who} :${key}`, span);
}

/**
 * Installs the Form DSL (3D SDF/CSG primitives, combinators, transforms,
 * deformers, stylized cartoon primitives, and cel painting) into an SclRuntime.
 */
export function installFormDsl(runtime: SclRuntime): void {
  const reg = (name: string, doc: string, fn: (args: readonly Val[], ctx: EvalContext, span?: Span) => Val) => {
    runtime.registerBuiltin('core', name, fn, doc);
  };

  // ── Solid Primitives ───────────────────────────────────────────────────

  reg('sphere', '(sphere r) — Sphere centered at origin with radius r.', (args, ctx, span) => {
    checkArity('sphere', args, 1, 1, span);
    const r = asNum(args[0], 'sphere', span);
    return tagged('sphere', [[makeKey('r'), makeFloat(r)]], ctx, span);
  });

  reg('ellipsoid', '(ellipsoid [rx ry rz]) — Ellipsoid with semi-axes rx, ry, rz.', (args, ctx, span) => {
    checkArity('ellipsoid', args, 1, 1, span);
    const [rx, ry, rz] = asVec3(args[0], 'ellipsoid', span);
    return tagged('ellipsoid', [[makeKey('r'), makeVec3(rx, ry, rz)]], ctx, span);
  });

  reg('box', '(box [sx sy sz]) or (box [sx sy sz] {:round r}) — Box with full extents.', (args, ctx, span) => {
    checkArity('box', args, 1, 2, span);
    const [sx, sy, sz] = asVec3(args[0], 'box', span);
    let round = 0;
    if (args.length === 2) {
      const opts = asMap(args[1], 'box', span);
      round = optNum(opts, 'round', 0, 'box', span);
    }
    return tagged(
      'box',
      [
        [makeKey('size'), makeVec3(sx, sy, sz)],
        [makeKey('round'), makeFloat(round)],
      ],
      ctx,
      span,
    );
  });

  reg('capsule', '(capsule {:from a :to b :r r}) or (capsule a b r) — Rounded capsule segment.', (args, ctx, span) => {
    const opts = readNumOrMap(args, 'capsule', ['from', 'to', 'r'], span);
    const a = asVec3(mapGet(opts, makeKey('from'), NIL), 'capsule :from', span);
    const b = asVec3(mapGet(opts, makeKey('to'), NIL), 'capsule :to', span);
    const r = asNum(mapGet(opts, makeKey('r'), NIL), 'capsule :r', span);
    return tagged(
      'capsule',
      [
        [makeKey('from'), makeVec3(a[0], a[1], a[2])],
        [makeKey('to'), makeVec3(b[0], b[1], b[2])],
        [makeKey('r'), makeFloat(r)],
      ],
      ctx,
      span,
    );
  });

  reg(
    'tapered-capsule',
    '(tapered-capsule {:from a :to b :r1 r1 :r2 r2}) — Rounded cone/limb tapering from r1 to r2.',
    (args, ctx, span) => {
      const opts = readNumOrMap(args, 'tapered-capsule', ['from', 'to', 'r1', 'r2'], span);
      const a = asVec3(mapGet(opts, makeKey('from'), NIL), 'tapered-capsule :from', span);
      const b = asVec3(mapGet(opts, makeKey('to'), NIL), 'tapered-capsule :to', span);
      const r1 = asNum(mapGet(opts, makeKey('r1'), NIL), 'tapered-capsule :r1', span);
      const r2 = asNum(mapGet(opts, makeKey('r2'), NIL), 'tapered-capsule :r2', span);
      return tagged(
        'tapered-capsule',
        [
          [makeKey('from'), makeVec3(a[0], a[1], a[2])],
          [makeKey('to'), makeVec3(b[0], b[1], b[2])],
          [makeKey('r1'), makeFloat(r1)],
          [makeKey('r2'), makeFloat(r2)],
        ],
        ctx,
        span,
      );
    },
  );

  reg('cylinder', '(cylinder {:r r :h h :round 0}) or (cylinder r h) — Y-aligned cylinder.', (args, ctx, span) => {
    const opts = readNumOrMap(args, 'cylinder', ['r', 'h'], span);
    const r = asNum(mapGet(opts, makeKey('r'), NIL), 'cylinder :r', span);
    const h = asNum(mapGet(opts, makeKey('h'), NIL), 'cylinder :h', span);
    const round = optNum(opts, 'round', 0, 'cylinder', span);
    return tagged(
      'cylinder',
      [
        [makeKey('r'), makeFloat(r)],
        [makeKey('h'), makeFloat(h)],
        [makeKey('round'), makeFloat(round)],
      ],
      ctx,
      span,
    );
  });

  reg('cone', '(cone {:r r :h h}) or (cone r h) — Y-aligned cone with base at y=0, tip at y=h.', (args, ctx, span) => {
    const opts = readNumOrMap(args, 'cone', ['r', 'h'], span);
    const r = asNum(mapGet(opts, makeKey('r'), NIL), 'cone :r', span);
    const h = asNum(mapGet(opts, makeKey('h'), NIL), 'cone :h', span);
    return tagged(
      'cone',
      [
        [makeKey('r'), makeFloat(r)],
        [makeKey('h'), makeFloat(h)],
      ],
      ctx,
      span,
    );
  });

  reg('torus', '(torus {:major R :minor r}) or (torus R r) — Torus in the XZ plane.', (args, ctx, span) => {
    const opts = readNumOrMap(args, 'torus', ['major', 'minor'], span);
    const major = asNum(mapGet(opts, makeKey('major'), NIL), 'torus :major', span);
    const minor = asNum(mapGet(opts, makeKey('minor'), NIL), 'torus :minor', span);
    return tagged(
      'torus',
      [
        [makeKey('major'), makeFloat(major)],
        [makeKey('minor'), makeFloat(minor)],
      ],
      ctx,
      span,
    );
  });

  reg('prism', '(prism {:sides n :r r :h h}) — Regular n-gon prism aligned along Y.', (args, ctx, span) => {
    checkArity('prism', args, 1, 1, span);
    const opts = asMap(args[0], 'prism', span);
    const sides = Math.round(asNum(mapGet(opts, makeKey('sides'), NIL), 'prism :sides', span));
    const r = asNum(mapGet(opts, makeKey('r'), NIL), 'prism :r', span);
    const h = asNum(mapGet(opts, makeKey('h'), NIL), 'prism :h', span);
    const round = optNum(opts, 'round', 0, 'prism', span);
    return tagged(
      'prism',
      [
        [makeKey('sides'), makeInt(sides)],
        [makeKey('r'), makeFloat(r)],
        [makeKey('h'), makeFloat(h)],
        [makeKey('round'), makeFloat(round)],
      ],
      ctx,
      span,
    );
  });

  reg('tube', '(tube {:points [[x y z] ...] :r r}) — Polyline tube with scalar or per-point radii.', (args, ctx, span) => {
    checkArity('tube', args, 1, 1, span);
    const opts = asMap(args[0], 'tube', span);
    const pts = mapGet(opts, makeKey('points'), NIL);
    const r = mapGet(opts, makeKey('r'), NIL);
    const blend = optNum(opts, 'blend', 0.0, 'tube', span);
    return tagged(
      'tube',
      [
        [makeKey('points'), pts],
        [makeKey('r'), r],
        [makeKey('blend'), makeFloat(blend)],
      ],
      ctx,
      span,
    );
  });

  reg(
    'ribbed-tube',
    '(ribbed-tube {:points [[x y z] ...] :r r :ribs n :amp a}) — Corrugated accordion hose.',
    (args, ctx, span) => {
      checkArity('ribbed-tube', args, 1, 1, span);
      const opts = asMap(args[0], 'ribbed-tube', span);
      const pts = mapGet(opts, makeKey('points'), NIL);
      const r = mapGet(opts, makeKey('r'), NIL);
      const ribs = Math.round(optNum(opts, 'ribs', 10, 'ribbed-tube', span));
      const amp = optNum(opts, 'amp', 0.22, 'ribbed-tube', span);
      return tagged(
        'ribbed-tube',
        [
          [makeKey('points'), pts],
          [makeKey('r'), r],
          [makeKey('ribs'), makeInt(ribs)],
          [makeKey('amp'), makeFloat(amp)],
        ],
        ctx,
        span,
      );
    },
  );

  reg('arch', '(arch {:width w :height h :depth d :thickness t}) — Arched opening/frame.', (args, ctx, span) => {
    checkArity('arch', args, 1, 1, span);
    const opts = asMap(args[0], 'arch', span);
    const width = asNum(mapGet(opts, makeKey('width'), NIL), 'arch :width', span);
    const height = asNum(mapGet(opts, makeKey('height'), NIL), 'arch :height', span);
    const depth = asNum(mapGet(opts, makeKey('depth'), NIL), 'arch :depth', span);
    const thickness = optNum(opts, 'thickness', Math.min(width, depth) * 0.25, 'arch', span);
    return tagged(
      'arch',
      [
        [makeKey('width'), makeFloat(width)],
        [makeKey('height'), makeFloat(height)],
        [makeKey('depth'), makeFloat(depth)],
        [makeKey('thickness'), makeFloat(thickness)],
      ],
      ctx,
      span,
    );
  });

  // ── Expressive Cartoon Eye Helper (returns composed Form DSL tree!) ────
  reg(
    'eye',
    '(eye {:r r :pupil 0.45 :look [0 0] :lid 0.0 :lid-tilt 0.0 :lid-color [...] :sclera [...] :pupil-color [...]}) — Expressive cel-shaded cartoon eye.',
    (args, ctx, span) => {
      checkArity('eye', args, 0, 1, span);
      const opts = args.length === 1 ? asMap(args[0], 'eye', span) : makeMap([]);
      const r = optNum(opts, 'r', 0.22, 'eye', span);
      const pupilRatio = optNum(opts, 'pupil', 0.48, 'eye', span);
      const lid = optNum(opts, 'lid', 0.0, 'eye', span); // 0 = wide open, 0.5 = half-lidded
      const lidTilt = optNum(opts, 'lid-tilt', 0.0, 'eye', span); // degrees (+ = grumpy inward slant)
      const lookVal = mapGet(opts, makeKey('look'), NIL);
      let lx = 0;
      let ly = 0;
      if (lookVal.tag === 'vec' && lookVal.items.length >= 2) {
        lx = asNum(lookVal.items[0], 'eye :look[0]', span);
        ly = asNum(lookVal.items[1], 'eye :look[1]', span);
      }

      const scleraColor = mapGet(opts, makeKey('sclera'), makeVec3(0.98, 0.98, 0.99));
      const pupilColor = mapGet(opts, makeKey('pupil-color'), makeVec3(0.08, 0.09, 0.12));
      const lidColor = mapGet(opts, makeKey('lid-color'), makeVec3(0.38, 0.35, 0.44));

      const sclera = tagged(
        'paint',
        [
          [
            makeKey('material'),
            makeMap([
              [makeKey('color'), scleraColor],
              [makeKey('ink'), makeVec3(0.14, 0.14, 0.18)],
              [makeKey('shade'), makeVec3(0.84, 0.86, 0.92)],
              [makeKey('rim'), makeFloat(0.15)],
            ]),
          ],
          [makeKey('child'), tagged('sphere', [[makeKey('r'), makeFloat(r)]], ctx, span)],
        ],
        ctx,
        span,
      );

      // Pupil protrudes slightly forward (-Z is front in entity space, +Z supported via rot)
      const pr = r * pupilRatio;
      const px = lx * r * 0.38;
      const py = ly * r * 0.35;
      const pz = r * 0.82;
      const pupil = tagged(
        'paint',
        [
          [
            makeKey('material'),
            makeMap([
              [makeKey('color'), pupilColor],
              [makeKey('ink'), makeVec3(0.04, 0.04, 0.06)],
              [makeKey('shade'), pupilColor],
              [makeKey('metallic'), makeFloat(0.65)],
              [makeKey('rim'), makeFloat(0.1)],
            ]),
          ],
          [
            makeKey('child'),
            tagged(
              'at',
              [
                [makeKey('offset'), makeVec3(px, py, pz)],
                [makeKey('child'), tagged('ellipsoid', [[makeKey('r'), makeVec3(pr, pr * 1.12, pr * 0.45)]], ctx, span)],
              ],
              ctx,
              span,
            ),
          ],
        ],
        ctx,
        span,
      );

      const parts: Val[] = [sclera, pupil];

      if (lid > 0.01) {
        // Upper eyelid cap sliced cleanly at y = r * (1 - 2*lid)
        const lidShell = tagged('sphere', [[makeKey('r'), makeFloat(r * 1.12)]], ctx, span);
        const cutY = r * (1.0 - lid * 1.75) - r * 1.3;
        const cutter = tagged(
          'at',
          [
            [makeKey('offset'), makeVec3(0, cutY, 0)],
            [makeKey('child'), tagged('box', [[makeKey('size'), makeVec3(r * 3, r * 2.6, r * 3)], [makeKey('round'), makeFloat(0)]], ctx, span)],
          ],
          ctx,
          span,
        );
        const rawLid = tagged('subtract', [[makeKey('children'), makeVec([lidShell, cutter])]], ctx, span);
        const tiltedLid =
          lidTilt !== 0
            ? tagged('rot', [[makeKey('deg'), makeVec3(0, 0, lidTilt)], [makeKey('child'), rawLid]], ctx, span)
            : rawLid;
        const paintedLid = tagged(
          'paint',
          [
            [makeKey('material'), makeMap([[makeKey('color'), lidColor]])],
            [makeKey('child'), tiltedLid],
          ],
          ctx,
          span,
        );
        parts.push(paintedLid);
      }

      return tagged('union', [[makeKey('children'), makeVec(parts)]], ctx, span);
    },
  );

  // ── CSG Combinators ────────────────────────────────────────────────────

  reg('union', '(union a b ...) — Hard boolean union of forms.', (args, ctx, span) => {
    const children = flattenForms(args, 'union', span);
    if (children.length === 1) return children[0];
    return tagged('union', [[makeKey('children'), makeVec(children)]], ctx, span);
  });

  reg('smooth-union', '(smooth-union k a b ...) — Organic polynomial smooth union with blend radius k.', (args, ctx, span) => {
    checkArity('smooth-union', args, 2, Infinity, span);
    const k = asNum(args[0], 'smooth-union k', span);
    const children = flattenForms(args.slice(1), 'smooth-union', span);
    if (children.length === 1) return children[0];
    return tagged(
      'smooth-union',
      [
        [makeKey('k'), makeFloat(k)],
        [makeKey('children'), makeVec(children)],
      ],
      ctx,
      span,
    );
  });

  reg('subtract', '(subtract base cut1 cut2 ...) — Hard boolean subtraction.', (args, ctx, span) => {
    checkArity('subtract', args, 2, Infinity, span);
    const children = flattenForms(args, 'subtract', span);
    if (children.length < 2) {
      throw new SclError({ code: 'err/arity', message: 'subtract requires a base form and at least 1 cut form', span });
    }
    return tagged('subtract', [[makeKey('children'), makeVec(children)]], ctx, span);
  });

  reg('smooth-subtract', '(smooth-subtract k base cut1 ...) — Soft bevelled subtraction.', (args, ctx, span) => {
    checkArity('smooth-subtract', args, 3, Infinity, span);
    const k = asNum(args[0], 'smooth-subtract k', span);
    const children = flattenForms(args.slice(1), 'smooth-subtract', span);
    if (children.length < 2) {
      throw new SclError({ code: 'err/arity', message: 'smooth-subtract requires k, base, and at least 1 cut form', span });
    }
    return tagged(
      'smooth-subtract',
      [
        [makeKey('k'), makeFloat(k)],
        [makeKey('children'), makeVec(children)],
      ],
      ctx,
      span,
    );
  });

  reg('intersect', '(intersect a b ...) — Hard boolean intersection.', (args, ctx, span) => {
    checkArity('intersect', args, 2, Infinity, span);
    const children = flattenForms(args, 'intersect', span);
    return tagged('intersect', [[makeKey('children'), makeVec(children)]], ctx, span);
  });

  reg('smooth-intersect', '(smooth-intersect k a b ...) — Soft boolean intersection.', (args, ctx, span) => {
    checkArity('smooth-intersect', args, 3, Infinity, span);
    const k = asNum(args[0], 'smooth-intersect k', span);
    const children = flattenForms(args.slice(1), 'smooth-intersect', span);
    return tagged(
      'smooth-intersect',
      [
        [makeKey('k'), makeFloat(k)],
        [makeKey('children'), makeVec(children)],
      ],
      ctx,
      span,
    );
  });

  reg('shell', '(shell thickness form) — Hollows a solid into walls of `thickness`.', (args, ctx, span) => {
    checkArity('shell', args, 2, 2, span);
    const thickness = asNum(args[0], 'shell thickness', span);
    return tagged(
      'shell',
      [
        [makeKey('thickness'), makeFloat(thickness)],
        [makeKey('child'), args[1]],
      ],
      ctx,
      span,
    );
  });

  reg('thicken', '(thicken radius form) — Expands surface outward by `radius`.', (args, ctx, span) => {
    checkArity('thicken', args, 2, 2, span);
    const radius = asNum(args[0], 'thicken radius', span);
    return tagged(
      'thicken',
      [
        [makeKey('radius'), makeFloat(radius)],
        [makeKey('child'), args[1]],
      ],
      ctx,
      span,
    );
  });

  // ── Transforms & Deformers ─────────────────────────────────────────────

  const atFn = (args: readonly Val[], ctx: EvalContext, span?: Span) => {
    checkArity('at', args, 2, 2, span);
    const [x, y, z] = asVec3(args[0], 'at', span);
    return tagged(
      'at',
      [
        [makeKey('offset'), makeVec3(x, y, z)],
        [makeKey('child'), args[1]],
      ],
      ctx,
      span,
    );
  };
  reg('at', '(at [x y z] form) — Translates a form by [x y z] meters.', atFn);
  reg('translate', '(translate [x y z] form) — Alias for `at`.', atFn);

  reg('rot', '(rot [rx ry rz] form) — Rotates a form by Euler XYZ degrees.', (args, ctx, span) => {
    checkArity('rot', args, 2, 2, span);
    const [rx, ry, rz] = asVec3(args[0], 'rot', span);
    return tagged(
      'rot',
      [
        [makeKey('deg'), makeVec3(rx, ry, rz)],
        [makeKey('child'), args[1]],
      ],
      ctx,
      span,
    );
  });

  reg('scale', '(scale s form) — Scales a form uniformly (scalar) or non-uniformly ([sx sy sz]).', (args, ctx, span) => {
    checkArity('scale', args, 2, 2, span);
    let s: [number, number, number];
    if (args[0].tag === 'int' || args[0].tag === 'float') {
      const v = args[0].value;
      s = [v, v, v];
    } else {
      s = asVec3(args[0], 'scale', span);
    }
    return tagged(
      'scale',
      [
        [makeKey('scale'), makeVec3(s[0], s[1], s[2])],
        [makeKey('child'), args[1]],
      ],
      ctx,
      span,
    );
  });

  reg('mirror', '(mirror :x form) or (mirror [:x :z] form) — Mirrors form across axis plane(s).', (args, ctx, span) => {
    checkArity('mirror', args, 2, 2, span);
    const axesVal = args[0].tag === 'vec' ? args[0] : makeVec([args[0]]);
    return tagged(
      'mirror',
      [
        [makeKey('axes'), axesVal],
        [makeKey('child'), args[1]],
      ],
      ctx,
      span,
    );
  });

  reg('radial', '(radial n {:axis :y :offset 0} form) or (radial n form) — n-way rotational symmetry.', (args, ctx, span) => {
    checkArity('radial', args, 2, 3, span);
    const count = Math.round(asNum(args[0], 'radial count', span));
    let axis: Val = makeKey('y');
    let offset = 0;
    let child: Val;
    if (args.length === 2) {
      child = args[1];
    } else {
      const opts = asMap(args[1], 'radial', span);
      axis = mapGet(opts, makeKey('axis'), makeKey('y'));
      offset = optNum(opts, 'offset', 0, 'radial', span);
      child = args[2];
    }
    return tagged(
      'radial',
      [
        [makeKey('count'), makeInt(count)],
        [makeKey('axis'), axis],
        [makeKey('offset'), makeFloat(offset)],
        [makeKey('child'), child],
      ],
      ctx,
      span,
    );
  });

  reg('array', '(array {:count [nx ny nz] :step [dx dy dz]} form) — Bounded grid repetition.', (args, ctx, span) => {
    checkArity('array', args, 2, 2, span);
    const opts = asMap(args[0], 'array', span);
    const count = asVec3(mapGet(opts, makeKey('count'), makeVec3(1, 1, 1)), 'array :count', span);
    const step = asVec3(mapGet(opts, makeKey('step'), makeVec3(1, 1, 1)), 'array :step', span);
    return tagged(
      'array',
      [
        [makeKey('count'), makeVec([makeInt(Math.round(count[0])), makeInt(Math.round(count[1])), makeInt(Math.round(count[2]))])],
        [makeKey('step'), makeVec3(step[0], step[1], step[2])],
        [makeKey('child'), args[1]],
      ],
      ctx,
      span,
    );
  });

  reg('twist', '(twist {:axis :y :deg angle} form) — Helical twist along axis.', (args, ctx, span) => {
    checkArity('twist', args, 2, 2, span);
    const opts = asMap(args[0], 'twist', span);
    const axis = mapGet(opts, makeKey('axis'), makeKey('y'));
    const deg = asNum(mapGet(opts, makeKey('deg'), NIL), 'twist :deg', span);
    return tagged(
      'twist',
      [
        [makeKey('axis'), axis],
        [makeKey('deg'), makeFloat(deg)],
        [makeKey('child'), args[1]],
      ],
      ctx,
      span,
    );
  });

  reg('bend', '(bend {:axis :x :deg angle} form) — Arc bending around axis.', (args, ctx, span) => {
    checkArity('bend', args, 2, 2, span);
    const opts = asMap(args[0], 'bend', span);
    const axis = mapGet(opts, makeKey('axis'), makeKey('z'));
    const deg = asNum(mapGet(opts, makeKey('deg'), NIL), 'bend :deg', span);
    return tagged(
      'bend',
      [
        [makeKey('axis'), axis],
        [makeKey('deg'), makeFloat(deg)],
        [makeKey('child'), args[1]],
      ],
      ctx,
      span,
    );
  });

  reg('taper', '(taper {:axis :y :from s1 :to s2} form) — Smoothly scales perpendicular axes along axis.', (args, ctx, span) => {
    checkArity('taper', args, 2, 2, span);
    const opts = asMap(args[0], 'taper', span);
    const axis = mapGet(opts, makeKey('axis'), makeKey('y'));
    const from = optNum(opts, 'from', 1.0, 'taper', span);
    const to = optNum(opts, 'to', 0.5, 'taper', span);
    return tagged(
      'taper',
      [
        [makeKey('axis'), axis],
        [makeKey('from'), makeFloat(from)],
        [makeKey('to'), makeFloat(to)],
        [makeKey('child'), args[1]],
      ],
      ctx,
      span,
    );
  });

  reg(
    'displace',
    '(displace {:noise :fbm :freq 1.5 :amp 0.1 :octaves 3 :seed 1} form) — Procedural noise displacement.',
    (args, ctx, span) => {
      checkArity('displace', args, 2, 2, span);
      const opts = asMap(args[0], 'displace', span);
      const noise = mapGet(opts, makeKey('noise'), makeKey('fbm'));
      const freq = optNum(opts, 'freq', 1.5, 'displace', span);
      const amp = optNum(opts, 'amp', 0.1, 'displace', span);
      const octaves = Math.round(optNum(opts, 'octaves', 3, 'displace', span));
      const seed = Math.round(optNum(opts, 'seed', 0, 'displace', span));
      return tagged(
        'displace',
        [
          [makeKey('noise'), noise],
          [makeKey('freq'), makeFloat(freq)],
          [makeKey('amp'), makeFloat(amp)],
          [makeKey('octaves'), makeInt(octaves)],
          [makeKey('seed'), makeInt(seed)],
          [makeKey('child'), args[1]],
        ],
        ctx,
        span,
      );
    },
  );

  // ── Cel Material Painting ──────────────────────────────────────────────

  reg(
    'paint',
    '(paint {:color [r g b] :ink [...] :shade [...] :rim 0.3 :metallic 0.0 :emissive [...] :emissive-strength 1.0} form) — Paints a form with a stylized cel material.',
    (args, ctx, span) => {
      checkArity('paint', args, 2, 2, span);
      const mat = asMap(args[0], 'paint', span);
      return tagged(
        'paint',
        [
          [makeKey('material'), mat],
          [makeKey('child'), args[1]],
        ],
        ctx,
        span,
      );
    },
  );
}
