import type { LexicalFrame, Val } from './value.ts';

export interface DefEntry {
  readonly value: Val;
  readonly doc?: string;
}

export interface NamespaceData {
  readonly name: string;
  readonly defs: Map<string, DefEntry>;
  readonly aliases: Map<string, string>;
  readonly refers: Map<string, { readonly ns: string; readonly name: string }>;
}

export interface NamespaceSnapshot {
  readonly namespaces: Map<string, NamespaceData>;
}

export function lookupLexical(frame: LexicalFrame | null, name: string): Val | undefined {
  let cur = frame;
  while (cur !== null) {
    if (cur.bindings.has(name)) {
      return cur.bindings.get(name);
    }
    cur = cur.parent;
  }
  return undefined;
}

export function extendLexical(parent: LexicalFrame | null, bindings: Map<string, Val>): LexicalFrame {
  return { bindings, parent };
}

export class NamespaceRegistry {
  private namespaces = new Map<string, NamespaceData>();

  constructor() {
    this.ensure('core');
    this.ensure('user');
  }

  ensure(name: string): NamespaceData {
    let ns = this.namespaces.get(name);
    if (!ns) {
      ns = {
        name,
        defs: new Map(),
        aliases: new Map(),
        refers: new Map(),
      };
      this.namespaces.set(name, ns);
    }
    return ns;
  }

  get(name: string): NamespaceData | undefined {
    return this.namespaces.get(name);
  }

  define(nsName: string, symName: string, value: Val, doc?: string): void {
    const ns = this.ensure(nsName);
    ns.defs.set(symName, doc !== undefined ? { value, doc } : { value });
  }

  addAlias(nsName: string, alias: string, targetNs: string): void {
    const ns = this.ensure(nsName);
    ns.aliases.set(alias, targetNs);
  }

  addRefer(nsName: string, localName: string, targetNs: string, targetName: string): void {
    const ns = this.ensure(nsName);
    ns.refers.set(localName, { ns: targetNs, name: targetName });
  }

  resolve(currentNs: string, symNs: string | null, symName: string): { ns: string; name: string; entry: DefEntry } | null {
    if (symNs !== null) {
      const cur = this.namespaces.get(currentNs);
      const targetNsName = cur?.aliases.get(symNs) ?? symNs;
      const targetNs = this.namespaces.get(targetNsName);
      const entry = targetNs?.defs.get(symName);
      return entry ? { ns: targetNsName, name: symName, entry } : null;
    }

    const cur = this.namespaces.get(currentNs);
    if (cur) {
      const own = cur.defs.get(symName);
      if (own) return { ns: currentNs, name: symName, entry: own };

      const ref = cur.refers.get(symName);
      if (ref) {
        const refEntry = this.namespaces.get(ref.ns)?.defs.get(ref.name);
        if (refEntry) return { ns: ref.ns, name: ref.name, entry: refEntry };
      }
    }

    if (currentNs !== 'core') {
      const coreEntry = this.namespaces.get('core')?.defs.get(symName);
      if (coreEntry) return { ns: 'core', name: symName, entry: coreEntry };
    }

    return null;
  }

  /** Collects visible symbol names for "did you mean" diagnostics. */
  visibleNames(currentNs: string, symNs: string | null, lexical: LexicalFrame | null): string[] {
    const names = new Set<string>();
    if (symNs !== null) {
      const cur = this.namespaces.get(currentNs);
      const targetNsName = cur?.aliases.get(symNs) ?? symNs;
      const target = this.namespaces.get(targetNsName);
      if (target) {
        for (const k of target.defs.keys()) names.add(`${symNs}/${k}`);
      }
      return [...names];
    }

    let frame = lexical;
    while (frame !== null) {
      for (const k of frame.bindings.keys()) names.add(k);
      frame = frame.parent;
    }
    const cur = this.namespaces.get(currentNs);
    if (cur) {
      for (const k of cur.defs.keys()) names.add(k);
      for (const k of cur.refers.keys()) names.add(k);
    }
    const core = this.namespaces.get('core');
    if (core) {
      for (const k of core.defs.keys()) names.add(k);
    }
    return [...names];
  }

  snapshot(): NamespaceSnapshot {
    const copy = new Map<string, NamespaceData>();
    for (const [name, data] of this.namespaces) {
      copy.set(name, {
        name,
        defs: new Map(data.defs),
        aliases: new Map(data.aliases),
        refers: new Map(data.refers),
      });
    }
    return { namespaces: copy };
  }

  restore(snap: NamespaceSnapshot): void {
    this.namespaces = snap.namespaces;
  }
}

export function suggestSimilar(target: string, candidates: readonly string[]): string | undefined {
  let best: string | undefined;
  let bestDist = Infinity;
  const maxDist = target.length <= 3 ? 1 : target.length <= 6 ? 2 : 3;

  for (const cand of candidates) {
    if (Math.abs(cand.length - target.length) > maxDist) continue;
    const d = levenshtein(target, cand, maxDist + 1);
    if (d <= maxDist && d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

function levenshtein(a: string, b: string, limit: number): number {
  const m = a.length;
  const n = b.length;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const v = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin >= limit) return limit;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}
