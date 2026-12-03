import { SclError, attachSpan } from './span.ts';
import type { Span } from './span.ts';
import {
  FALSE,
  NIL,
  TRUE,
  makeFloat,
  makeInt,
  makeKey,
  makeList,
  makeMap,
  makeSet,
  makeStr,
  makeSym,
  makeVec,
  parseQualifiedName,
} from './value.ts';
import type { MapEntry, Val } from './value.ts';

const MAX_READ_DEPTH = 128;

function isWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ',';
}

function isDelimiter(ch: string): boolean {
  return (
    ch === '(' ||
    ch === ')' ||
    ch === '[' ||
    ch === ']' ||
    ch === '{' ||
    ch === '}' ||
    ch === '"' ||
    ch === ';' ||
    ch === '\'' ||
    ch === '`' ||
    ch === '~'
  );
}

class Reader {
  private readonly src: string;
  private readonly file: string;
  private pos = 0;
  private line = 1;
  private col = 1;
  private depth = 0;

  constructor(src: string, file: string) {
    this.src = src;
    this.file = file;
  }

  readAll(): Val[] {
    const forms: Val[] = [];
    while (true) {
      this.skipTrivia();
      if (this.eof()) break;
      forms.push(this.readForm());
    }
    return forms;
  }

  private eof(): boolean {
    return this.pos >= this.src.length;
  }

  private peek(offset = 0): string {
    return this.src[this.pos + offset] ?? '';
  }

  private advance(): string {
    const ch = this.src[this.pos++] ?? '';
    if (ch === '\n') {
      this.line++;
      this.col = 1;
    } else {
      this.col++;
    }
    return ch;
  }

  private mark(): { offset: number; line: number; col: number } {
    return { offset: this.pos, line: this.line, col: this.col };
  }

  private spanFrom(start: { offset: number; line: number; col: number }): Span {
    return {
      file: this.file,
      offset: start.offset,
      len: Math.max(1, this.pos - start.offset),
      line: start.line,
      col: start.col,
    };
  }

  private skipTrivia(): void {
    while (!this.eof()) {
      const ch = this.peek();
      if (isWhitespace(ch)) {
        this.advance();
      } else if (ch === ';') {
        while (!this.eof() && this.peek() !== '\n') {
          this.advance();
        }
      } else {
        break;
      }
    }
  }

  private enterNesting(start: { offset: number; line: number; col: number }): void {
    this.depth++;
    if (this.depth > MAX_READ_DEPTH) {
      throw new SclError({
        code: 'err/syntax',
        phase: 'read',
        message: `Maximum nesting depth (${MAX_READ_DEPTH}) exceeded while reading`,
        span: this.spanFrom(start),
      });
    }
  }

  private exitNesting(): void {
    this.depth--;
  }

  private readForm(): Val {
    this.skipTrivia();
    const start = this.mark();
    if (this.eof()) {
      throw new SclError({
        code: 'err/syntax',
        phase: 'read',
        message: 'Unexpected end of input',
        span: this.spanFrom(start),
      });
    }

    const ch = this.peek();
    switch (ch) {
      case '(': return this.readList();
      case '[': return this.readVec();
      case '{': return this.readMap();
      case '"': return this.readString();
      case '\'': return this.readPrefix('quote');
      case '`': return this.readPrefix('syntax-quote');
      case '~': {
        this.advance();
        if (this.peek() === '@') {
          this.advance();
          return this.wrapPrefix(start, 'unquote-splicing');
        }
        return this.wrapPrefix(start, 'unquote');
      }
      case '#': return this.readDispatch();
      case ')':
      case ']':
      case '}':
        this.advance();
        throw new SclError({
          code: 'err/syntax',
          phase: 'read',
          message: `Unmatched closing delimiter '${ch}'`,
          span: this.spanFrom(start),
          hint: 'Check for an extra closing bracket/paren or a missing opening delimiter.',
        });
      default:
        return this.readAtom();
    }
  }

  private readPrefix(symName: string): Val {
    const start = this.mark();
    this.advance();
    return this.wrapPrefix(start, symName);
  }

  private wrapPrefix(start: { offset: number; line: number; col: number }, symName: string): Val {
    this.enterNesting(start);
    try {
      this.skipTrivia();
      if (this.eof()) {
        throw new SclError({
          code: 'err/syntax',
          phase: 'read',
          message: `Expected form after ${symName} reader macro`,
          span: this.spanFrom(start),
        });
      }
      const form = this.readForm();
      const span = this.spanFrom(start);
      return attachSpan(makeList([attachSpan(makeSym(symName), span), form]), span);
    } finally {
      this.exitNesting();
    }
  }

  private readDispatch(): Val {
    const start = this.mark();
    this.advance(); // consume '#'
    const next = this.peek();
    if (next === '{') {
      return this.readSet(start);
    }
    if (next === '_') {
      // Discard next form (#_form)
      this.advance();
      this.enterNesting(start);
      try {
        this.readForm();
      } finally {
        this.exitNesting();
      }
      this.skipTrivia();
      if (this.eof()) {
        return NIL;
      }
      return this.readForm();
    }
    throw new SclError({
      code: 'err/syntax',
      phase: 'read',
      message: `Unknown dispatch macro '#${next || '<eof>'}'`,
      span: this.spanFrom(start),
      expected: ['#{...} (set)', '#_form (discard)'],
    });
  }

  private readSequence(open: string, close: string, kind: string): { items: Val[]; span: Span } {
    const start = this.mark();
    this.advance(); // consume open
    this.enterNesting(start);
    const items: Val[] = [];
    try {
      while (true) {
        this.skipTrivia();
        if (this.eof()) {
          throw new SclError({
            code: 'err/syntax',
            phase: 'read',
            message: `Unclosed ${kind}: expected '${close}' before end of input`,
            span: this.spanFrom(start),
            hint: `Add a matching '${close}' for the '${open}' opened at line ${start.line}, col ${start.col}.`,
          });
        }
        if (this.peek() === close) {
          this.advance();
          break;
        }
        items.push(this.readForm());
      }
    } finally {
      this.exitNesting();
    }
    return { items, span: this.spanFrom(start) };
  }

  private readList(): Val {
    const { items, span } = this.readSequence('(', ')', 'list');
    return attachSpan({ tag: 'list', items }, span);
  }

  private readVec(): Val {
    const { items, span } = this.readSequence('[', ']', 'vector');
    return attachSpan({ tag: 'vec', items }, span);
  }

  private readMap(): Val {
    const { items, span } = this.readSequence('{', '}', 'map');
    if (items.length % 2 !== 0) {
      throw new SclError({
        code: 'err/syntax',
        phase: 'read',
        message: `Map literal must contain an even number of forms (got ${items.length})`,
        span,
        hint: 'Every key in a map literal {...} must be paired with a value.',
      });
    }
    const pairs: MapEntry[] = [];
    for (let i = 0; i < items.length; i += 2) {
      pairs.push([items[i], items[i + 1]]);
    }
    const m = makeMap(pairs);
    return attachSpan({ tag: 'map', entries: m.entries }, span);
  }

  private readSet(dispatchStart: { offset: number; line: number; col: number }): Val {
    const { items } = this.readSequence('{', '}', 'set');
    const span = this.spanFrom(dispatchStart);
    const s = makeSet(items);
    return attachSpan({ tag: 'set', items: s.items }, span);
  }

  private readString(): Val {
    const start = this.mark();
    this.advance(); // opening '"'
    let out = '';
    while (!this.eof()) {
      const ch = this.advance();
      if (ch === '"') {
        return attachSpan(makeStr(out), this.spanFrom(start));
      }
      if (ch === '\\') {
        if (this.eof()) break;
        const esc = this.advance();
        switch (esc) {
          case '"': out += '"'; break;
          case '\\': out += '\\'; break;
          case 'n': out += '\n'; break;
          case 'r': out += '\r'; break;
          case 't': out += '\t'; break;
          case 'u': {
            const hex = this.src.slice(this.pos, this.pos + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
              throw new SclError({
                code: 'err/syntax',
                phase: 'read',
                message: `Invalid unicode escape '\\u${hex}'`,
                span: this.spanFrom(start),
              });
            }
            for (let i = 0; i < 4; i++) this.advance();
            out += String.fromCharCode(parseInt(hex, 16));
            break;
          }
          default:
            throw new SclError({
              code: 'err/syntax',
              phase: 'read',
              message: `Unknown string escape '\\${esc}'`,
              span: this.spanFrom(start),
            });
        }
      } else {
        out += ch;
      }
    }
    throw new SclError({
      code: 'err/syntax',
      phase: 'read',
      message: 'Unterminated string literal',
      span: this.spanFrom(start),
    });
  }

  private readAtom(): Val {
    const start = this.mark();
    let token = '';
    while (!this.eof()) {
      const ch = this.peek();
      if (isWhitespace(ch) || isDelimiter(ch)) break;
      token += this.advance();
    }
    const span = this.spanFrom(start);

    if (token === 'nil') return NIL;
    if (token === 'true') return TRUE;
    if (token === 'false') return FALSE;

    // Keyword
    if (token.startsWith(':')) {
      const rest = token.slice(1);
      if (rest.length === 0 || rest === '/' || rest.startsWith('/') || rest.endsWith('/')) {
        throw new SclError({
          code: 'err/syntax',
          phase: 'read',
          message: `Invalid keyword '${token}'`,
          span,
          hint: 'Keywords look like :hp or :being/cinder-sovereign.',
        });
      }
      const { ns, name } = parseQualifiedName(rest);
      return attachSpan(makeKey(name, ns), span);
    }

    // Number (int or float; allow underscores as visual separators like 1_000)
    if (/^[+-]?(?:\d[\d_]*(?:\.[\d_]+)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?$/.test(token)) {
      const clean = token.replace(/_/g, '');
      const isFloat = clean.includes('.') || clean.includes('e') || clean.includes('E');
      const num = Number(clean);
      if (!Number.isFinite(num)) {
        throw new SclError({
          code: 'err/non-finite',
          phase: 'read',
          message: `Numeric literal '${token}' overflows finite float range`,
          span,
        });
      }
      if (!isFloat && Number.isSafeInteger(num)) {
        return attachSpan(makeInt(num), span);
      }
      return attachSpan(makeFloat(num), span);
    }

    // Symbol
    if (token !== '/' && (token.startsWith('/') || token.endsWith('/'))) {
      throw new SclError({
        code: 'err/syntax',
        phase: 'read',
        message: `Invalid qualified symbol '${token}'`,
        span,
      });
    }
    const { ns, name } = parseQualifiedName(token);
    return attachSpan(makeSym(name, ns), span);
  }
}

export function read(source: string, file = '<eval>'): Val[] {
  return new Reader(source, file).readAll();
}

export function readOne(source: string, file = '<eval>'): Val {
  const forms = read(source, file);
  if (forms.length === 0) return NIL;
  if (forms.length > 1) {
    throw new SclError({
      code: 'err/syntax',
      phase: 'read',
      message: `Expected a single form, got ${forms.length}`,
    });
  }
  return forms[0];
}
