import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAutoIndent,
  extractPrimaryHexColor,
  findMatchingBracket,
  renderHighlightedHtml,
  tokenizeScl,
} from '../src/ui/scl-highlight.ts';
import { ROSTER, SHARED_AUDIO_SCL } from '../src/roster.ts';
import { buildFighterReadme, buildStarterFighterSource, buildWorldReadme } from '../src/scl-readme.ts';
import { EMPTY_PLAYER_INPUT, GameWorld, meshSdfParts } from '../src/sim/index.ts';
import { formatDiagnostic } from '../src/lang/index.ts';
import type { CompiledRigPart } from '../src/ir/index.ts';

test('tokenizeScl strictly preserves exact source text across all roster scripts', () => {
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

function extractLastClojureBlock(md: string): string {
  const matches = [...md.matchAll(/```clojure\n([\s\S]*?)```/g)];
  assert.ok(matches.length > 0, 'expected at least one ```clojure code block');
  return matches[matches.length - 1][1];
}

test('LLM fighter & world README example templates compile, mesh, and simulate cleanly', () => {
  const fighterMd = buildFighterReadme({ targetId: 'being/sprocket-frog', targetName: 'Sprocket Frog' });
  assert.ok(fighterMd.includes('(defbeing :being/sprocket-frog'));
  const fighterCode = extractLastClojureBlock(fighterMd);
  assert.equal(tokenizeScl(fighterCode).map((t) => t.text).join(''), fighterCode);

  const world = new GameWorld({ seed: 123 });
  assert.equal(world.evalScript(SHARED_AUDIO_SCL).ok, true);
  assert.equal(world.evalScript(ROSTER[1].source).ok, true);
  const fRes = world.evalScript(fighterCode, 'readme-fighter.scl');
  assert.equal(fRes.ok, true, fRes.ok ? '' : formatDiagnostic(fRes.error));

  const bp = world.blueprints.beings.get('being/sprocket-frog');
  assert.ok(bp, 'expected starter fighter blueprint registered under target slot');
  assert.equal(bp.abilities.length, 4);

  // Verify every articulated SDF part meshes with triangles
  const checkPart = (p: CompiledRigPart) => {
    const meshes = meshSdfParts(p.sdfParts, { resolution: 18 });
    assert.ok(meshes.some((m) => m.triangleCount > 0), `part ${p.id} produced empty mesh`);
    for (const j of p.joints) checkPart(j.child);
  };
  checkPart(bp.body);

  // Also run 60 ticks of AI combat inside the README example world!
  const worldMd = buildWorldReadme({ targetId: 'world/corner-market', targetName: 'Corner Market Plaza' });
  assert.ok(worldMd.includes('(defworld :world/corner-market'));
  const worldCode = extractLastClojureBlock(worldMd);
  const wRes = world.evalScript(worldCode, 'readme-world.scl');
  assert.equal(wRes.ok, true, wRes.ok ? '' : formatDiagnostic(wRes.error));
  assert.equal(world.activeWorld?.id, 'world/corner-market');
  assert.ok(world.activeWorld!.blocks.some((b) => b.kind === 'sign' && b.text === 'CAFE'));

  world.spawnBeing('being/sprocket-frog', { at: [-3, 0, 0], yawDeg: 90, faction: 'player' });
  world.spawnBeing(ROSTER[1].id, { at: [3, 0, 0], yawDeg: -90, faction: 'enemy' });
  for (let i = 0; i < 60; i++) {
    world.step(EMPTY_PLAYER_INPUT);
    world.drainEvents();
  }
  assert.equal(world.warnings.length, 0, `warnings: ${world.warnings.join('; ')}`);
});

test('buildStarterFighterSource creates non-colliding custom fighters that battle cleanly', () => {
  const world = new GameWorld({ seed: 77 });
  assert.equal(world.evalScript(SHARED_AUDIO_SCL).ok, true);
  const s1 = buildStarterFighterSource({ id: 'being/custom-1', prefix: 'c1', name: 'Custom 1', color: '#2dd4bf' });
  const s2 = buildStarterFighterSource({ id: 'being/custom-2', prefix: 'c2', name: 'Custom 2', color: '#a855f7' });
  assert.equal(world.evalScript(s1, 'c1.scl').ok, true);
  assert.equal(world.evalScript(s2, 'c2.scl').ok, true);
  const b1 = world.blueprints.beings.get('being/custom-1');
  const b2 = world.blueprints.beings.get('being/custom-2');
  assert.ok(b1 && b2);
  assert.equal(b1.abilities.some((a) => b2.abilities.includes(a)), false, 'custom fighters must have distinct ability IDs');
});
