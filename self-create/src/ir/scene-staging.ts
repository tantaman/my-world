/**
 * Staging by name: marks (named places), beats (named moments) and journeys
 * (a way between marks at a speed, whose arrivals are beats). This pass runs
 * over a `defscene`'s data before it is compiled and turns all of that into the
 * plain seconds and positions the compiler reads, so that moving one beat moves
 * everything hung on it. A scene that names nothing comes through unchanged.
 *
 * Clocks: a bare number is on the clock of where it is written (the shot's
 * inside a shot, the scene's outside). `(on :beat)` is the same moment
 * wherever it is written.
 */
import { NIL, SclError, fullName, makeFloat, makeKey, makeMap, makeVec, mapGet, mapHas, prStr } from '../lang/index.ts';
import type { MapVal, Span, Val } from '../lang/index.ts';

const DEFAULT_SHOT_SECONDS = 3;
const READ_BASE = 0.9; // s a balloon is up before its words are counted
const READ_PER_WORD = 0.24; // s
const READ_MIN = 1.4; // s
const MIN_LEG_SECONDS = 1e-3;

export interface StagedScene {
  readonly spec: MapVal;
  /** Every named moment, in seconds on the scene's clock. */
  readonly beats: ReadonlyMap<string, number>;
}

type Vec3 = [number, number, number];

interface Stop {
  readonly t: number; // scene seconds
  readonly pos: Vec3;
  readonly ease: Val;
}

interface Journey {
  readonly stops: readonly Stop[];
  readonly beats: ReadonlyMap<string, number>;
}

interface ShotRef {
  readonly id: string;
  readonly node: MapVal; // as written, wrapped by `shot` or not
  readonly opts: MapVal;
}

interface BeatDef {
  readonly on: () => number;
  readonly done: () => number;
}

const k = (name: string) => makeKey(name);

function typeOf(v: Val): string | null {
  if (v.tag !== 'map') return null;
  const t = mapGet(v, k('type'), NIL);
  return t.tag === 'key' ? fullName(t) : null;
}

function nameOf(v: Val): string | null {
  return v.tag === 'key' ? fullName(v) : v.tag === 'str' ? v.value : null;
}

function get(m: MapVal, key: string): Val {
  return mapGet(m, k(key), NIL);
}

function has(m: MapVal, key: string): boolean {
  return mapHas(m, k(key));
}

/** `m` with the given keys set, or removed where the value is null; order is kept. */
function withKeys(m: MapVal, changes: Record<string, Val | null>): MapVal {
  const left = new Map(Object.entries(changes));
  const out: [Val, Val][] = [];
  for (const [key, value] of m.entries) {
    const name = nameOf(key);
    if (name !== null && left.has(name)) {
      const next = left.get(name)!;
      left.delete(name);
      if (next !== null) out.push([key, next]);
    } else {
      out.push([key, value]);
    }
  }
  for (const [name, next] of left) if (next !== null) out.push([k(name), next]);
  return makeMap(out);
}

function items(v: Val): readonly Val[] {
  return v.tag === 'vec' || v.tag === 'list' ? v.items : [];
}

class Stager {
  private readonly who: string;
  private readonly span: Span | undefined;
  private readonly markSpecs = new Map<string, Val>();
  private readonly marks = new Map<string, Vec3>();
  private readonly beatDefs = new Map<string, BeatDef>();
  private readonly memo = new Map<string, number>();
  private readonly journeys = new Map<string | MapVal, Journey>();
  readonly journeySpecs = new Map<string, MapVal>();
  private readonly resolving: string[] = [];

  constructor(who: string, span?: Span) {
    this.who = who;
    this.span = span;
  }

  fail(message: string, code: 'err/domain' | 'err/unknown-key' | 'err/type' = 'err/domain', expected?: string[]): never {
    throw new SclError({ code, phase: 'validate', message: `${this.who} ${message}`, span: this.span, expected });
  }

  private num(v: Val, who: string): number {
    if (v.tag === 'int' || v.tag === 'float') return v.value;
    return this.fail(`${who} expected a number, got ${prStr(v)}`, 'err/type');
  }

  // ── Places ─────────────────────────────────────────────────────────────

  defineMark(name: string, spec: Val): void {
    this.markSpecs.set(name, spec);
  }

  mark(name: string): Vec3 {
    const known = this.marks.get(name);
    if (known) return known;
    const spec = this.markSpecs.get(name);
    if (spec === undefined) {
      this.fail(`unknown mark :${name}`, 'err/unknown-key', [...this.markSpecs.keys()].map((m) => `:${m}`));
    }
    const pos = this.once(`mark :${name}`, () => this.position(spec, `:marks :${name}`));
    this.marks.set(name, pos);
    return pos;
  }

  /** A place: [x y z], a mark's keyword, or `(mark :name [dx dy dz])`. */
  position(v: Val, who: string): Vec3 {
    const name = nameOf(v);
    if (name !== null) return this.mark(name);
    if (typeOf(v) === 'scene/mark') {
      const m = v as MapVal;
      const base = this.mark(nameOf(get(m, 'name'))!);
      const off = get(m, 'off');
      if (off.tag === 'nil') return base;
      const d = this.triple(off, `${who} offset`);
      return [base[0] + d[0], base[1] + d[1], base[2] + d[2]];
    }
    return this.triple(v, who);
  }

  private triple(v: Val, who: string): Vec3 {
    const list = items(v);
    if (list.length !== 3) this.fail(`${who} expected [x y z] or a mark, got ${prStr(v)}`, 'err/type');
    return [this.num(list[0], who), this.num(list[1], who), this.num(list[2], who)];
  }

  // ── Moments ────────────────────────────────────────────────────────────

  beatNames(): string[] {
    return [...this.beatDefs.keys()];
  }

  defineBeat(name: string, def: BeatDef): void {
    if (this.beatDefs.has(name)) this.fail(`the beat :${name} is named twice`);
    this.beatDefs.set(name, def);
  }

  private once(what: string, work: () => Vec3): Vec3;
  private once(what: string, work: () => number): number;
  private once(what: string, work: () => Journey): Journey;
  private once<T>(what: string, work: () => T): T {
    if (this.resolving.includes(what)) {
      this.fail(`goes round in a circle: ${[...this.resolving.slice(this.resolving.indexOf(what)), what].join(' -> ')}`);
    }
    this.resolving.push(what);
    try {
      return work();
    } finally {
      this.resolving.pop();
    }
  }

  moment(name: string, edge: 'on' | 'done'): number {
    const key = `${edge} :${name}`;
    const known = this.memo.get(key);
    if (known !== undefined) return known;
    const def = this.beatDefs.get(name);
    if (!def) this.fail(`unknown beat :${name}`, 'err/unknown-key', [...this.beatDefs.keys()].map((b) => `:${b}`));
    const t = this.once(key, () => def[edge]());
    this.memo.set(key, t);
    return t;
  }

  /** Scene seconds for a time written where local zero falls at `origin`. */
  time(v: Val, origin: number, who: string): number {
    if (typeOf(v) === 'scene/on') {
      const m = v as MapVal;
      const edge = nameOf(get(m, 'edge')) === 'done' ? 'done' : 'on';
      return this.moment(nameOf(get(m, 'beat'))!, edge) + this.num(get(m, 'plus'), who);
    }
    return origin + this.num(v, who);
  }

  /** The same, as seconds on the local clock. Numbers pass through exactly. */
  local(v: Val, origin: number, who: string): number {
    return typeOf(v) === 'scene/on' ? this.time(v, origin, who) - origin : this.num(v, who);
  }

  // ── Journeys ───────────────────────────────────────────────────────────

  journey(ref: string | MapVal, origin: number, who: string): Journey {
    // An inline journey belongs to the shot it's written in; a named one to the scene.
    const known = this.journeys.get(ref);
    if (known) return known;
    const spec = typeof ref === 'string' ? this.namedJourney(ref) : ref;
    const from = typeof ref === 'string' ? 0 : origin;
    const label = typeof ref === 'string' ? `journey :${ref}` : who;
    const built = this.once(label, () => this.walkJourney(spec, from, label));
    this.journeys.set(ref, built);
    return built;
  }

  private namedJourney(name: string): MapVal {
    const spec = this.journeySpecs.get(name);
    if (!spec) {
      this.fail(`unknown journey :${name}`, 'err/unknown-key', [...this.journeySpecs.keys()].map((j) => `:${j}`));
    }
    return spec;
  }

  private walkJourney(spec: MapVal, origin: number, who: string): Journey {
    if (!has(spec, 'from')) this.fail(`${who} needs a :from place`);
    let pos = this.position(get(spec, 'from'), `${who} :from`);
    let t = has(spec, 'start') ? this.time(get(spec, 'start'), origin, `${who} :start`) : origin;
    const stops: Stop[] = [{ t, pos, ease: k('linear') }];
    const beats = new Map<string, number>();
    items(get(spec, 'legs')).forEach((raw, i) => {
      const lWho = `${who} leg ${i + 1}`;
      if (raw.tag !== 'map') this.fail(`${lWho} expected a map, got ${prStr(raw)}`, 'err/type');
      if (has(raw, 'wait')) {
        t += this.num(get(raw, 'wait'), `${lWho} :wait`);
      } else if (has(raw, 'to')) {
        const next = this.position(get(raw, 'to'), `${lWho} :to`);
        let seconds: number;
        if (has(raw, 'for')) {
          seconds = this.num(get(raw, 'for'), `${lWho} :for`);
        } else if (has(raw, 'until')) {
          seconds = this.time(get(raw, 'until'), origin, `${lWho} :until`) - t;
        } else if (has(raw, 'speed')) {
          const speed = this.num(get(raw, 'speed'), `${lWho} :speed`);
          if (speed <= 0) this.fail(`${lWho} :speed must be > 0`);
          seconds = Math.hypot(next[0] - pos[0], next[1] - pos[1], next[2] - pos[2]) / speed;
        } else {
          this.fail(`${lWho} needs one of :speed, :for or :until`);
        }
        if (seconds < MIN_LEG_SECONDS) this.fail(`${lWho} takes ${seconds.toFixed(3)}s: it goes nowhere, or ends before it starts`);
        t += seconds;
        pos = next;
      } else {
        this.fail(`${lWho} needs :to or :wait`);
      }
      stops.push({ t, pos, ease: has(raw, 'ease') ? get(raw, 'ease') : k('spline') });
      const beat = nameOf(get(raw, 'beat'));
      if (beat !== null) beats.set(beat, t);
    });
    return { stops, beats };
  }

  /** The keyframes a journey comes to, on the clock that starts at `origin`. */
  journeyKeys(j: Journey, origin: number): Val {
    return makeVec(
      j.stops.map((s) =>
        makeMap([
          [k('type'), makeKey('kf', 'scene')],
          [k('t'), makeFloat(s.t - origin)],
          [k('v'), makeVec(s.pos.map(makeFloat))],
          [k('ease'), s.ease],
        ]),
      ),
    );
  }

  // ── Rewriting ──────────────────────────────────────────────────────────

  /** Every `(on ...)` and `(mark ...)` in a value, made into numbers. */
  rewrite(v: Val, origin: number, who: string): Val {
    if (v.tag === 'vec' || v.tag === 'list') {
      this.checkOrder(v.items, origin, who);
      let changed = false;
      const next = v.items.map((el) => {
        const r = this.rewrite(el, origin, who);
        if (r !== el) changed = true;
        return r;
      });
      return changed ? { tag: v.tag, items: next } : v;
    }
    if (v.tag !== 'map') return v;
    const type = typeOf(v);
    if (type === 'scene/on') return makeFloat(this.local(v, origin, who));
    if (type === 'scene/mark') return makeVec(this.position(v, who).map(makeFloat));
    let changed = false;
    const next = v.entries.map(([key, value]): [Val, Val] => {
      const r = this.rewrite(value, origin, `${who} ${prStr(key)}`);
      if (r !== value) changed = true;
      return [key, r];
    });
    return changed ? makeMap(next) : v;
  }

  /** Keys hung on beats are kept in the order written: a beat that moves past its neighbour is a mistake, not a re-sort. */
  private checkOrder(list: readonly Val[], origin: number, who: string): void {
    if (list.length < 2 || !list.every((el) => typeOf(el) === 'scene/kf')) return;
    const times = list.map((el) => get(el as MapVal, 't'));
    if (!times.some((t) => typeOf(t) === 'scene/on')) return;
    let before = -Infinity;
    times.forEach((raw, i) => {
      const t = this.local(raw, origin, who);
      if (t < before - 1e-6) {
        this.fail(`${who}: keyframe ${i + 1} falls at ${t.toFixed(2)}s, before the one written ahead of it (${before.toFixed(2)}s)`);
      }
      before = t;
    });
  }

  /** A track of places: marks may be named by keyword, alone or as keyframe values. */
  places(v: Val, origin: number, who: string): Val {
    if (nameOf(v) !== null || typeOf(v) === 'scene/mark') return makeVec(this.position(v, who).map(makeFloat));
    if (typeOf(v) === 'scene/kf') {
      const m = v as MapVal;
      const value = get(m, 'v');
      const placed = nameOf(value) !== null ? makeVec(this.mark(nameOf(value)!).map(makeFloat)) : this.rewrite(value, origin, who);
      const t = this.rewrite(get(m, 't'), origin, who);
      return t === get(m, 't') && placed === value ? v : withKeys(m, { t, v: placed });
    }
    if ((v.tag === 'vec' || v.tag === 'list') && v.items.some((el) => typeOf(el) === 'scene/kf')) {
      this.checkOrder(v.items, origin, who);
      let changed = false;
      const next = v.items.map((el) => {
        const r = this.places(el, origin, who);
        if (r !== el) changed = true;
        return r;
      });
      return changed ? { tag: v.tag, items: next } : v;
    }
    return this.rewrite(v, origin, who);
  }
}

function readingSeconds(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(READ_MIN, READ_BASE + words * READ_PER_WORD);
}

function shotRefs(spec: MapVal): ShotRef[] {
  return items(get(spec, 'shots')).flatMap((node, i) => {
    if (node.tag !== 'map') return []; // the compiler says what's wrong with it
    const wrapped = typeOf(node) === 'scene/shot';
    const inner = wrapped ? get(node, 'opts') : node;
    if (inner.tag !== 'map') return [];
    const id = nameOf(get(wrapped ? node : inner, 'id')) ?? String(i + 1).padStart(2, '0');
    return [{ id, node, opts: inner }];
  });
}

/** A journey as written on an actor or prop: a name from `:journeys`, or one written there. */
function travelRef(v: Val): string | MapVal | null {
  return nameOf(v) ?? (v.tag === 'map' ? v : null);
}

export function stageScene(id: string, spec: MapVal, span?: Span): StagedScene {
  const stager: Stager = new Stager(`defscene :${id}`, span);
  const shots = shotRefs(spec);

  const marks = get(spec, 'marks');
  if (marks.tag === 'map') for (const [name, value] of marks.entries) stager.defineMark(nameOf(name)!, value);
  const journeys = get(spec, 'journeys');
  if (journeys.tag === 'map') {
    for (const [name, value] of journeys.entries) {
      if (value.tag !== 'map') stager.fail(`:journeys ${prStr(name)} expected a map`, 'err/type');
      stager.journeySpecs.set(nameOf(name)!, value);
    }
  }

  // When each shot starts and ends: its own :from, or hard on the heels of the one before.
  const froms: (() => number)[] = [];
  shots.forEach((shot, i) => {
    const sWho = `shot:${shot.id}`;
    const from = () =>
      has(shot.opts, 'from')
        ? stager.time(get(shot.opts, 'from'), 0, `${sWho} :from`)
        : i === 0
          ? 0
          : stager.moment(shots[i - 1].id, 'done');
    const done = () => {
      if (has(shot.opts, 'to')) return stager.time(get(shot.opts, 'to'), 0, `${sWho} :to`);
      const start = stager.moment(shot.id, 'on');
      if (has(shot.opts, 'until')) return stager.time(get(shot.opts, 'until'), start, `${sWho} :until`);
      return start + (has(shot.opts, 'duration') ? stager.time(get(shot.opts, 'duration'), 0, `${sWho} :duration`) : DEFAULT_SHOT_SECONDS);
    };
    stager.defineBeat(shot.id, { on: from, done });
    froms.push(() => stager.moment(shot.id, 'on'));
  });

  const point = (name: string, at: () => number) => stager.defineBeat(name, { on: at, done: at });

  const sceneBeats = get(spec, 'beats');
  if (sceneBeats.tag === 'map') {
    for (const [name, value] of sceneBeats.entries) point(nameOf(name)!, () => stager.time(value, 0, `:beats ${prStr(name)}`));
  }

  const journeyBeats = (ref: string | MapVal, legs: Val, origin: () => number, who: string) => {
    for (const leg of items(legs)) {
      const beat = leg.tag === 'map' ? nameOf(get(leg, 'beat')) : null;
      if (beat !== null) point(beat, () => stager.journey(ref, origin(), who).beats.get(beat)!);
    }
  };
  for (const [name, value] of stager.journeySpecs) journeyBeats(name, get(value, 'legs'), () => 0, `journey :${name}`);

  shots.forEach((shot, i) => {
    const local = get(shot.opts, 'beats');
    if (local.tag === 'map') {
      for (const [name, value] of local.entries) {
        point(nameOf(name)!, () => stager.time(value, froms[i](), `shot:${shot.id} :beats ${prStr(name)}`));
      }
    }
    for (const group of ['actors', 'props']) {
      const members = get(shot.opts, group);
      if (members.tag !== 'map') continue;
      for (const [who, value] of members.entries) {
        const travel = value.tag === 'map' ? get(value, 'travel') : NIL;
        if (travel.tag === 'map') journeyBeats(travel, get(travel, 'legs'), froms[i], `shot:${shot.id} ${prStr(who)} :travel`);
      }
    }
  });

  // Balloons: one with no :to stays up as long as it takes to read, and a named one is a beat.
  const bubbles = items(get(spec, 'bubbles'));
  const bubbleTimes = bubbles.map((raw, i) => {
    if (raw.tag !== 'map' || !has(raw, 'from')) return null;
    const bWho = `:bubbles[${i}]`;
    const from = () => stager.time(get(raw, 'from'), 0, `${bWho} :from`);
    const to = () => {
      if (get(raw, 'to').tag !== 'nil') return stager.time(get(raw, 'to'), 0, `${bWho} :to`);
      if (has(raw, 'for')) return from() + stager.time(get(raw, 'for'), 0, `${bWho} :for`);
      return from() + readingSeconds(nameOf(get(raw, 'text')) ?? '');
    };
    const name = nameOf(get(raw, 'id'));
    if (name === null) return { from, to };
    stager.defineBeat(name, { on: from, done: to });
    return { from: () => stager.moment(name, 'on'), to: () => stager.moment(name, 'done') };
  });

  const stagedShots = shots.map((shot, i) => {
    const origin = froms[i]();
    const sWho = `shot:${shot.id}`;
    const changes: Record<string, Val | null> = {};
    for (const [key, value] of shot.opts.entries) {
      const name = nameOf(key)!;
      if (name === 'camera' && value.tag === 'map') {
        const cam: Record<string, Val> = {};
        for (const [ck, cv] of value.entries) {
          const part = nameOf(ck)!;
          cam[part] =
            part === 'pos' || part === 'look'
              ? stager.places(cv, origin, `${sWho} :camera :${part}`)
              : stager.rewrite(cv, origin, `${sWho} :camera :${part}`);
        }
        changes[name] = withKeys(value, cam);
      } else if ((name === 'actors' || name === 'props') && value.tag === 'map') {
        const members = value.entries.map(([mk, mv]): [Val, Val] => {
          if (mv.tag !== 'map') return [mk, mv];
          const mWho = `${sWho} :${name} ${prStr(mk)}`;
          const own: Record<string, Val | null> = {};
          const travel = get(mv, 'travel');
          if (travel.tag !== 'nil') {
            if (has(mv, 'at')) stager.fail(`${mWho} has both :at and :travel`);
            const ref = travelRef(travel);
            if (ref === null) stager.fail(`${mWho} :travel expected a journey's name or a journey`, 'err/type');
            own.travel = null;
            own.at = stager.journeyKeys(stager.journey(ref, origin, `${mWho} :travel`), origin);
          }
          for (const [fk, fv] of mv.entries) {
            const field = nameOf(fk)!;
            if (field === 'travel') continue;
            own[field] = field === 'at' ? stager.places(fv, origin, `${mWho} :at`) : stager.rewrite(fv, origin, `${mWho} :${field}`);
          }
          return [mk, withKeys(mv, own)];
        });
        changes[name] = makeMap(members);
      } else if (name === 'fx') {
        changes[name] = makeVec(
          items(value).map((fx) => {
            if (fx.tag !== 'map' || !has(fx, 'pos')) return stager.rewrite(fx, origin, `${sWho} :fx`);
            const rest = stager.rewrite(withKeys(fx, { pos: null }), origin, `${sWho} :fx`) as MapVal;
            return withKeys(rest, { pos: stager.places(get(fx, 'pos'), origin, `${sWho} :fx :pos`) });
          }),
        );
      } else if (name !== 'from' && name !== 'to' && name !== 'beats' && name !== 'until' && name !== 'duration') {
        changes[name] = stager.rewrite(value, origin, `${sWho} :${name}`);
      }
    }
    changes.from = makeFloat(origin);
    changes.to = makeFloat(stager.moment(shot.id, 'done'));
    changes.beats = null;
    changes.until = null;
    changes.duration = null;
    const opts = withKeys(shot.opts, changes);
    return typeOf(shot.node) === 'scene/shot' ? withKeys(shot.node, { opts }) : opts;
  });

  const changes: Record<string, Val | null> = {};
  for (const [key, value] of spec.entries) {
    const name = nameOf(key)!;
    if (name === 'shots') {
      // Anything that isn't a shot is left for the compiler to object to.
      changes.shots = stagedShots.length === items(value).length ? makeVec(stagedShots) : value;
    } else if (name === 'bubbles') {
      changes.bubbles = makeVec(
        bubbles.map((raw, i) => {
          const times = bubbleTimes[i];
          if (!times) return raw;
          const rest = withKeys(raw as MapVal, { from: null, to: null, for: null, id: null });
          const staged = stager.rewrite(rest, 0, `:bubbles[${i}]`) as MapVal;
          return withKeys(staged, { from: makeFloat(times.from()), to: makeFloat(times.to()) });
        }),
      );
    } else if (name !== 'marks' && name !== 'journeys' && name !== 'beats' && name !== 'props' && name !== 'cast') {
      changes[name] = stager.rewrite(value, 0, `:${name}`);
    }
  }

  // Every name is worked out, used or not: a beat that can't be is a mistake wherever it is.
  const beats = new Map<string, number>();
  for (const name of stager.beatNames()) beats.set(name, stager.moment(name, 'on'));
  return { spec: withKeys(spec, changes), beats };
}
