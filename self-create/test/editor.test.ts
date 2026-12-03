import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAutoIndent,
  extractPrimaryHexColor,
  findMatchingBracket,
  renderHighlightedHtml,
  tokenizeScl,
} from '../src/ui/scl-highlight.ts';
import { ROSTER } from '../src/roster.ts';

test('tokenizeScl strictly preserves exact source text across all 8 roster scripts', () => {
  for (const entry of ROSTER) {
    const tokens = tokenizeScl(entry.source);
    const rebuilt = tokens.map((t) => t.text).join('');
    assert.equal(rebuilt, entry.source, `token concatenation drifted for ${entry.id}`);
    for (let i = 0; i < tokens.length; i++) {
      assert.equal(tokens[i].end - tokens[i].start, tokens[i].text.length);
      if (i > 0) {
        assert.equal(tokens[i].start, tokens[i - 1].end);
      }
    }
  }
});

test('tokenizeScl classifies SCL definitions, DSL primitives, keywords, numbers, comments, and hex colors', () => {
  const sample = `;; header\n(defbeing :being/demo {:hp 250 :ok true :body (part :t {:form (paint {:color (rgb "#8ef043")} (sphere 0.5))})})`;
  const tokens = tokenizeScl(sample);
  const byText = (txt: string) => tokens.find((t) => t.text === txt);

  assert.equal(byText(';; header')?.kind, 'comment');
  assert.equal(byText('defbeing')?.kind, 'def');
  assert.equal(byText(':being/demo')?.kind, 'keyword');
  assert.equal(byText('250')?.kind, 'number');
  assert.equal(byText('true')?.kind, 'bool');
  assert.equal(byText('part')?.kind, 'dsl-rig');
  assert.equal(byText('paint')?.kind, 'dsl-sdf');
  assert.equal(byText('sphere')?.kind, 'dsl-sdf');
  assert.equal(byText('"#8ef043"')?.kind, 'string');
  assert.equal(byText('"#8ef043"')?.hexColor, '#8ef043');

  const html = renderHighlightedHtml(sample);
  assert.match(html, /tok-hex" style="--hex:#8ef043"/);
  assert.match(html, /<span class="tok-def">defbeing<\/span>/);
});

test('findMatchingBracket matches nested pairs and ignores brackets inside strings and comments', () => {
  const src = `(def s "fake ) ]") ; comment )\n(at [1 2 3] (sphere 1))`;
  // Cursor right after opening '(' of (def ...)
  const m1 = findMatchingBracket(src, 1);
  assert.deepEqual(m1, { open: 0, close: 17 });

  // Cursor right after closing ')' at very end
  const m2 = findMatchingBracket(src, src.length);
  assert.deepEqual(m2, { open: src.indexOf('(at'), close: src.length - 1 });

  // Cursor inside string literal on fake ')' returns null
  const fakeIdx = src.indexOf(')');
  assert.equal(findMatchingBracket(src, fakeIdx + 1), null);

  // Unmatched bracket reports unmatched index
  const broken = `(union (sphere 1)`;
  assert.deepEqual(findMatchingBracket(broken, 1), { unmatched: 0 });
});

test('computeAutoIndent indents Lisp lists (+2) and maps/vectors (+1)', () => {
  assert.equal(computeAutoIndent('(defbeing :a', 12), '  ');
  assert.equal(computeAutoIndent('  (part :head\n    {:role :head', 30), '     ');
  assert.equal(computeAutoIndent('(sphere 1)', 10), '');
});

test('extractPrimaryHexColor skips comments and returns first rgb hex literal', () => {
  const src = `;; (rgb "#000000")\n(def body {:color (rgb "#f0a")})\n(def alt {:color (rgb "#112233")})`;
  assert.equal(extractPrimaryHexColor(src), '#ff00aa');
  assert.equal(extractPrimaryHexColor('(sphere 1)'), null);
});
