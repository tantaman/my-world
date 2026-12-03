import {
  EMPTY_MAP,
  NIL,
  SclError,
  fullName,
  makeKey,
  makeMap,
  makeVec,
  prStr,
  valTypeName,
} from '../lang/index.ts';
import type { EvalContext, MapVal, SclRuntime, Span, Val } from '../lang/index.ts';
import {
  compileAbility,
  compileBeing,
  compileProjectile,
  compileSound,
} from './being-ir.ts';
import type { BlueprintStore } from './being-ir.ts';
import type { SdfLimits } from './sdf-compiler.ts';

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

function asIdKey(v: Val, who: string, span?: Span): string {
  if (v.tag === 'key') return fullName(v);
  throw new SclError({
    code: 'err/type',
    message: `${who} id must be a keyword like :being/golem, got ${valTypeName(v)} (${prStr(v)})`,
    span,
  });
}

function asOptsMap(v: Val, who: string, span?: Span): MapVal {
  if (v.tag !== 'map') {
    throw new SclError({
      code: 'err/type',
      message: `${who} options must be a map {...}, got ${valTypeName(v)}`,
      span,
    });
  }
  return v;
}

export interface BeingDslHooks {
  readonly store: BlueprintStore;
  readonly sdfLimits?: Partial<SdfLimits>;
  readonly onDefine?: (kind: 'being' | 'ability' | 'projectile' | 'sound', id: string) => void;
}

/**
 * Installs Rig constructors (`part`, `joint`, `socket`, `weakpoint`) and
 * Blueprint definitions (`defbeing`, `defability`, `defprojectile`, `defsound`)
 * into an SclRuntime.
 */
export function installBeingDsl(runtime: SclRuntime, hooks: BeingDslHooks): void {
  const reg = (name: string, doc: string, fn: (args: readonly Val[], ctx: EvalContext, span?: Span) => Val) => {
    runtime.registerBuiltin('core', name, fn, doc);
  };

  // ── Rig Hierarchy Constructors ─────────────────────────────────────────

  reg(
    'part',
    '(part :id {:form ... :role :torso :mass 50} children...) — Rigid articulated SDF body part.',
    (args, ctx, span) => {
      checkArity('part', args, 2, Infinity, span);
      const id = args[0];
      if (id.tag !== 'key') {
        throw new SclError({ code: 'err/type', message: `part id must be a keyword, got ${prStr(id)}`, span });
      }
      const opts = asOptsMap(args[1], 'part', span);
      const children: Val[] = [];
      for (let i = 2; i < args.length; i++) {
        const c = args[i];
        if (c.tag === 'nil') continue;
        if (c.tag === 'vec' || c.tag === 'list') {
          for (const el of c.items) if (el.tag !== 'nil') children.push(el);
        } else {
          children.push(c);
        }
      }
      ctx.budget.alloc(children.length + 6, span);
      return makeMap([
        [makeKey('type'), makeKey('part', 'rig')],
        [makeKey('id'), id],
        [makeKey('opts'), opts],
        [makeKey('children'), makeVec(children)],
      ]);
    },
  );

  reg(
    'joint',
    '(joint :id {:at [x y z] :role :arm-right :side :right :phase 0.0 :spring {...}} child-part) — Articulated joint pivot.',
    (args, ctx, span) => {
      checkArity('joint', args, 3, 3, span);
      const id = args[0];
      if (id.tag !== 'key') {
        throw new SclError({ code: 'err/type', message: `joint id must be a keyword, got ${prStr(id)}`, span });
      }
      const opts = asOptsMap(args[1], 'joint', span);
      ctx.budget.alloc(6, span);
      return makeMap([
        [makeKey('type'), makeKey('joint', 'rig')],
        [makeKey('id'), id],
        [makeKey('opts'), opts],
        [makeKey('child'), args[2]],
      ]);
    },
  );

  reg(
    'socket',
    '(socket :id {:at [x y z] :dir [0 0 1] :role :weapon}) — Named attachment/muzzle point on a part.',
    (args, ctx, span) => {
      checkArity('socket', args, 1, 2, span);
      const id = args[0];
      if (id.tag !== 'key') {
        throw new SclError({ code: 'err/type', message: `socket id must be a keyword, got ${prStr(id)}`, span });
      }
      const opts = args.length === 2 ? asOptsMap(args[1], 'socket', span) : EMPTY_MAP;
      ctx.budget.alloc(5, span);
      return makeMap([
        [makeKey('type'), makeKey('socket', 'rig')],
        [makeKey('id'), id],
        [makeKey('opts'), opts],
      ]);
    },
  );

  reg(
    'weakpoint',
    '(weakpoint :id {:at [x y z] :form ... :hp 120 :damage-mult 2.5 :on-break :stagger}) — Destructible boss weakpoint.',
    (args, ctx, span) => {
      checkArity('weakpoint', args, 2, 2, span);
      const id = args[0];
      if (id.tag !== 'key') {
        throw new SclError({ code: 'err/type', message: `weakpoint id must be a keyword, got ${prStr(id)}`, span });
      }
      const opts = asOptsMap(args[1], 'weakpoint', span);
      ctx.budget.alloc(5, span);
      return makeMap([
        [makeKey('type'), makeKey('weakpoint', 'rig')],
        [makeKey('id'), id],
        [makeKey('opts'), opts],
      ]);
    },
  );

  // ── Blueprint Registration Forms ───────────────────────────────────────

  reg('defbeing', '(defbeing :being/id {...}) — Validates, compiles, and registers a living being blueprint.', (args, ctx, span) => {
    checkArity('defbeing', args, 2, 2, span);
    ctx.requireCapability('define', 'defbeing', span);
    const id = asIdKey(args[0], 'defbeing', span);
    const compiled = compileBeing(id, args[1], hooks.sdfLimits);
    hooks.store.beings.set(id, compiled);
    hooks.onDefine?.('being', id);
    return args[0];
  });

  reg('defability', '(defability :ability/id {...}) — Validates and registers a phased action/ability blueprint.', (args, ctx, span) => {
    checkArity('defability', args, 2, 2, span);
    ctx.requireCapability('define', 'defability', span);
    const id = asIdKey(args[0], 'defability', span);
    const compiled = compileAbility(id, args[1]);
    hooks.store.abilities.set(id, compiled);
    hooks.onDefine?.('ability', id);
    return args[0];
  });

  reg('defprojectile', '(defprojectile :proj/id {...}) — Validates, compiles, and registers a projectile blueprint.', (args, ctx, span) => {
    checkArity('defprojectile', args, 2, 2, span);
    ctx.requireCapability('define', 'defprojectile', span);
    const id = asIdKey(args[0], 'defprojectile', span);
    const compiled = compileProjectile(id, args[1], hooks.sdfLimits);
    hooks.store.projectiles.set(id, compiled);
    hooks.onDefine?.('projectile', id);
    return args[0];
  });

  reg('defsound', '(defsound :sound/id {...}) — Validates and registers a procedural WebAudio sound synth.', (args, ctx, span) => {
    checkArity('defsound', args, 2, 2, span);
    ctx.requireCapability('define', 'defsound', span);
    const id = asIdKey(args[0], 'defsound', span);
    const compiled = compileSound(id, args[1]);
    hooks.store.sounds.set(id, compiled);
    hooks.onDefine?.('sound', id);
    return args[0];
  });

  void NIL;
}
