export type SclTokenKind =
  | 'plain'
  | 'comment'
  | 'string'
  | 'number'
  | 'keyword'
  | 'bool'
  | 'def'
  | 'special'
  | 'dsl-rig'
  | 'dsl-sdf'
  | 'dsl-math'
  | 'symbol'
  | 'paren'
  | 'dispatch';

export interface SclToken {
  readonly kind: SclTokenKind;
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly depth?: number;
  readonly hexColor?: string;
}

export type BracketMatch =
  | { readonly open: number; readonly close: number }
  | { readonly unmatched: number };

const DEF_FORMS: ReadonlySet<string> = new Set([
  'ns', 'def', 'defn', 'defmacro', 'defonce',
  'defbeing', 'defability', 'defprojectile', 'defsound', 'defworld', 'defscene',
]);

const SPECIAL_FORMS: ReadonlySet<string> = new Set([
  'fn', 'let', 'if', 'if-not', 'if-let', 'do', 'when', 'when-not', 'when-let',
  'cond', 'case', 'loop', 'recur', 'for', 'and', 'or', 'not',
  'try', 'catch', 'throw', 'quote', 'syntax-quote',
  '->', '->>', 'as->', 'some->', 'some->>', 'doto', 'comment', 'require',
]);

const DSL_RIG_FORMS: ReadonlySet<string> = new Set([
  'part', 'joint', 'socket', 'weakpoint',
  'wbox', 'wcyl', 'wsphere', 'wsign', 'wform', 'wgroup',
  'shot', 'kf',
  'world/spawn', 'world/hot-reload', 'world/despawn', 'world/clear-tag',
  'world/player', 'world/time', 'world/entities-near', 'world/blueprints',
  'world/set-player', 'world/terrain-height', 'world/set-world', 'world/add-block',
  'world/play-scene', 'world/stop-scene', 'world/scenes',
]);

const DSL_SDF_FORMS: ReadonlySet<string> = new Set([
  'sphere', 'ellipsoid', 'box', 'capsule', 'tapered-capsule', 'cylinder',
  'cone', 'torus', 'prism', 'tube', 'ribbed-tube', 'arch', 'eye',
  'union', 'smooth-union', 'subtract', 'smooth-subtract',
  'intersect', 'smooth-intersect', 'shell', 'thicken',
  'at', 'translate', 'rot', 'scale', 'mirror', 'radial', 'array',
  'twist', 'bend', 'taper', 'displace', 'paint',
  'rgb', 'rgba', 'hsv', 'hsl',
]);

const DSL_MATH_FORMS: ReadonlySet<string> = new Set([
  'v+', 'v-', 'v*', 'v/', 'vlen', 'vnorm', 'vdot', 'vcross', 'vdist',
  'vrot-y', 'vrot-axis', 'vlerp', 'vec3',
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2',
  'abs', 'sqrt', 'pow', 'min', 'max', 'clamp', 'lerp', 'smoothstep',
  'floor', 'ceil', 'round', 'mod', 'rem', 'pi', 'tau', 'deg->rad', 'rad->deg',
  'noise', 'fbm', 'ridged', 'worley', 'rand', 'rand-range', 'rand-int',
  'some?', 'nil?', 'empty?', 'zero?', 'pos?', 'neg?', 'even?', 'odd?',
  'count', 'first', 'rest', 'next', 'last', 'nth', 'get', 'get-in',
  'assoc', 'assoc-in', 'dissoc', 'update', 'update-in', 'merge', 'conj', 'into',
  'map', 'mapv', 'filter', 'filterv', 'reduce', 'apply', 'comp', 'partial',
  'concat', 'range', 'repeat', 'vec', 'list', 'set', 'str', 'keyword', 'symbol',
  'sort', 'sort-by', 'reverse', 'inc', 'dec',
  '+', '-', '*', '/', '=', 'not=', '<', '<=', '>', '>=',
]);

const BOOL_LITERALS: ReadonlySet<string> = new Set(['true', 'false', 'nil']);

const NUMBER_RE = /^[+-]?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)$/;
const HEX_COLOR_RE = /^"#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})"$/;

function isWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ',';
}

function isTokenBoundary(ch: string): boolean {
  return (
    isWhitespace(ch) ||
    ch === '(' || ch === ')' ||
    ch === '[' || ch === ']' ||
    ch === '{' || ch === '}' ||
    ch === '"' || ch === ';' ||
    ch === '\'' || ch === '`' || ch === '~'
  );
}

function isOpenBracket(ch: string): boolean {
  return ch === '(' || ch === '[' || ch === '{';
}

function isCloseBracket(ch: string): boolean {
  return ch === ')' || ch === ']' || ch === '}';
}

function bracketsMatch(open: string, close: string): boolean {
  return (
    (open === '(' && close === ')') ||
    (open === '[' && close === ']') ||
    (open === '{' && close === '}')
  );
}

function expandHex(raw: string): string {
  if (raw.length === 4) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
  }
  return raw;
}

/**
 * Full-fidelity SCL tokenizer whose emitted tokens concatenate to the exact
 * input string (preserving every whitespace byte and newline).
 */
export function tokenizeScl(source: string): SclToken[] {
  const tokens: SclToken[] = [];
  const len = source.length;
  let i = 0;
  let depth = 0;

  while (i < len) {
    const ch = source[i];

    // Whitespace (including Clojure commas treated as trivia)
    if (isWhitespace(ch)) {
      const start = i;
      while (i < len && isWhitespace(source[i])) i++;
      tokens.push({ kind: 'plain', text: source.slice(start, i), start, end: i });
      continue;
    }

    // Line comment
    if (ch === ';') {
      const start = i;
      while (i < len && source[i] !== '\n') i++;
      tokens.push({ kind: 'comment', text: source.slice(start, i), start, end: i });
      continue;
    }

    // String literal (with escape handling + inline hex color detection)
    if (ch === '"') {
      const start = i;
      i++;
      while (i < len) {
        const c = source[i++];
        if (c === '\\' && i < len) {
          i++;
        } else if (c === '"') {
          break;
        }
      }
      const text = source.slice(start, i);
      const hexMatch = HEX_COLOR_RE.exec(text);
      tokens.push({
        kind: 'string',
        text,
        start,
        end: i,
        hexColor: hexMatch ? expandHex(`#${hexMatch[1]}`) : undefined,
      });
      continue;
    }

    // Reader dispatch (#{, #_)
    if (ch === '#' && i + 1 < len && (source[i + 1] === '{' || source[i + 1] === '_')) {
      if (source[i + 1] === '{') {
        tokens.push({ kind: 'dispatch', text: '#', start: i, end: i + 1 });
        i++;
        const d = depth % 4;
        depth++;
        tokens.push({ kind: 'paren', text: '{', start: i, end: i + 1, depth: d });
        i++;
      } else {
        tokens.push({ kind: 'dispatch', text: '#_', start: i, end: i + 2 });
        i += 2;
      }
      continue;
    }

    // Quote / syntax-quote / unquote / unquote-splicing
    if (ch === '\'' || ch === '`') {
      tokens.push({ kind: 'dispatch', text: ch, start: i, end: i + 1 });
      i++;
      continue;
    }
    if (ch === '~') {
      const end = source[i + 1] === '@' ? i + 2 : i + 1;
      tokens.push({ kind: 'dispatch', text: source.slice(i, end), start: i, end });
      i = end;
      continue;
    }

    // Delimiters with cyclic rainbow depth
    if (isOpenBracket(ch)) {
      const d = depth % 4;
      depth++;
      tokens.push({ kind: 'paren', text: ch, start: i, end: i + 1, depth: d });
      i++;
      continue;
    }
    if (isCloseBracket(ch)) {
      depth = Math.max(0, depth - 1);
      const d = depth % 4;
      tokens.push({ kind: 'paren', text: ch, start: i, end: i + 1, depth: d });
      i++;
      continue;
    }

    // Atom: keyword, number, boolean/nil, or classified symbol
    const start = i;
    while (i < len && !isTokenBoundary(source[i])) i++;
    const text = source.slice(start, i);

    let kind: SclTokenKind = 'symbol';
    if (text.startsWith(':')) {
      kind = 'keyword';
    } else if (BOOL_LITERALS.has(text)) {
      kind = 'bool';
    } else if (NUMBER_RE.test(text)) {
      kind = 'number';
    } else if (DEF_FORMS.has(text)) {
      kind = 'def';
    } else if (SPECIAL_FORMS.has(text)) {
      kind = 'special';
    } else if (DSL_RIG_FORMS.has(text)) {
      kind = 'dsl-rig';
    } else if (DSL_SDF_FORMS.has(text)) {
      kind = 'dsl-sdf';
    } else if (DSL_MATH_FORMS.has(text)) {
      kind = 'dsl-math';
    }

    tokens.push({ kind, text, start, end: i });
  }

  return tokens;
}

/**
 * Finds the matching delimiter for a cursor positioned right before or after
 * a `(`, `)`, `[`, `]`, `{`, or `}`, ignoring delimiters inside strings and comments.
 */
export function findMatchingBracket(source: string, cursor: number): BracketMatch | null {
  const tokens = tokenizeScl(source);
  const parenTokens = tokens.filter((t) => t.kind === 'paren');
  if (parenTokens.length === 0) return null;

  // Prefer delimiter immediately before cursor (standard editor feel), else right at cursor
  let targetIdx = -1;
  for (let i = 0; i < parenTokens.length; i++) {
    if (parenTokens[i].start === cursor - 1) {
      targetIdx = i;
      break;
    }
  }
  if (targetIdx === -1) {
    for (let i = 0; i < parenTokens.length; i++) {
      if (parenTokens[i].start === cursor) {
        targetIdx = i;
        break;
      }
    }
  }
  if (targetIdx === -1) return null;

  const target = parenTokens[targetIdx];
  const ch = target.text;

  if (isOpenBracket(ch)) {
    const stack: string[] = [ch];
    for (let i = targetIdx + 1; i < parenTokens.length; i++) {
      const c = parenTokens[i].text;
      if (isOpenBracket(c)) {
        stack.push(c);
      } else {
        const top = stack.pop();
        if (!top || !bracketsMatch(top, c)) {
          return { unmatched: target.start };
        }
        if (stack.length === 0) {
          return { open: target.start, close: parenTokens[i].start };
        }
      }
    }
    return { unmatched: target.start };
  }

  // Close bracket: scan backward
  const stack: string[] = [ch];
  for (let i = targetIdx - 1; i >= 0; i--) {
    const c = parenTokens[i].text;
    if (isCloseBracket(c)) {
      stack.push(c);
    } else {
      const top = stack.pop();
      if (!top || !bracketsMatch(c, top)) {
        return { unmatched: target.start };
      }
      if (stack.length === 0) {
        return { open: parenTokens[i].start, close: target.start };
      }
    }
  }
  return { unmatched: target.start };
}

/**
 * Computes sensible Lisp auto-indentation for inserting a newline at `cursor`.
 */
export function computeAutoIndent(source: string, cursor: number): string {
  const before = source.slice(0, cursor);
  const tokens = tokenizeScl(before);
  const openStack: { start: number; ch: string }[] = [];

  for (const t of tokens) {
    if (t.kind !== 'paren') continue;
    if (isOpenBracket(t.text)) {
      openStack.push({ start: t.start, ch: t.text });
    } else if (openStack.length > 0) {
      openStack.pop();
    }
  }

  if (openStack.length === 0) {
    return '';
  }

  const top = openStack[openStack.length - 1];
  const lineStart = before.lastIndexOf('\n', top.start) + 1;
  const col = top.start - lineStart;
  // Vectors/maps align inside the opening bracket (+1); list forms indent +2
  const extra = top.ch === '(' ? 2 : 1;
  return ' '.repeat(Math.min(48, col + extra));
}

/**
 * Extracts the first `#rrggbb` (or `#rgb`) literal inside an `(rgb "...")` call
 * (ignoring comments), so edited fighters can dynamically tint their card & HP bar.
 */
export function extractPrimaryHexColor(source: string): string | null {
  const tokens = tokenizeScl(source);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind === 'dsl-sdf' && (t.text === 'rgb' || t.text === 'rgba')) {
      for (let j = i + 1; j < Math.min(tokens.length, i + 4); j++) {
        if (tokens[j].kind === 'plain') continue;
        if (tokens[j].kind === 'string' && tokens[j].hexColor) {
          return tokens[j].hexColor ?? null;
        }
        break;
      }
    }
  }
  return null;
}

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function renderHighlightedHtml(
  source: string,
  match: BracketMatch | null = null,
): string {
  const tokens = tokenizeScl(source);
  let out = '';

  const openPos = match && 'open' in match ? match.open : -1;
  const closePos = match && 'close' in match ? match.close : -1;
  const badPos = match && 'unmatched' in match ? match.unmatched : -1;

  for (const t of tokens) {
    const esc = escapeHtml(t.text);
    if (t.kind === 'plain') {
      out += esc;
      continue;
    }
    if (t.kind === 'paren') {
      let cls = `tok-paren tok-p${t.depth ?? 0}`;
      if (t.start === openPos || t.start === closePos) cls += ' tok-match';
      else if (t.start === badPos) cls += ' tok-unmatched';
      out += `<span class="${cls}">${esc}</span>`;
      continue;
    }
    if (t.kind === 'string' && t.hexColor) {
      // Zero-width underline swatch preserves exact monospace character alignment with <textarea>
      out += `<span class="tok-string tok-hex" style="--hex:${t.hexColor}">${esc}</span>`;
      continue;
    }
    out += `<span class="tok-${t.kind}">${esc}</span>`;
  }

  // Trailing space ensures a blank final line renders with full line height
  if (source.endsWith('\n') || source.length === 0) {
    out += ' ';
  }
  return out;
}
