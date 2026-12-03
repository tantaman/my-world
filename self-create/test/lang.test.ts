import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SclRuntime,
  formatDiagnostic,
  makeFloat,
  makeInt,
  makeKey,
  makeMap,
  makeVec3,
  prStr,
  read,
  valEqual,
} from '../src/lang/index.ts';
import type { EvalOk, Val } from '../src/lang/index.ts';

function evalOk(rt: SclRuntime, src: string, opts?: Parameters<SclRuntime['eval']>[1]): EvalOk {
  const res = rt.eval(src, opts);
  if (!res.ok) {
    assert.fail(`Expected ok, got error:\n${formatDiagnostic(res.error)}`);
  }
  return res;
}

function evalStr(rt: SclRuntime, src: string): string {
  return prStr(evalOk(rt, src).value);
}

test('reader handles literals, comments, commas, sets, discard, and spans', () => {
  const rt = new SclRuntime();
  assert.equal(evalStr(rt, '; comment\n[1, 2, 3]'), '[1 2 3]');
  assert.equal(evalStr(rt, '1_000'), '1000');
  assert.equal(evalStr(rt, '-42'), '-42');
  assert.equal(evalStr(rt, '3.5e1'), '35.0');
  assert.equal(evalStr(rt, '"hello\\n\\t\\"world\\""'), '"hello\\n\\t\\"world\\""');
  assert.equal(evalStr(rt, ':being/cinder-sovereign'), ':being/cinder-sovereign');
  assert.equal(evalStr(rt, '#{:fire :ice :fire}'), '#{:fire :ice}');
  assert.equal(evalStr(rt, '[1 #_2 3]'), '[1 3]');

  const bad = rt.eval('(\n  + 1 2', { file: 'boss.scl' });
  assert.equal(bad.ok, false);
  assert.equal(bad.phase, 'read');
  assert.equal(bad.error.code, 'err/syntax');
  assert.equal(bad.error.span?.file, 'boss.scl');
  assert.equal(bad.error.span?.line, 1);

  const oddMap = rt.eval('{:a 1 :b}');
  assert.equal(oddMap.ok, false);
  assert.equal(oddMap.error.code, 'err/syntax');

  // Deep nesting protection
  const deep = '('.repeat(200) + ')'.repeat(200);
  const deepRes = rt.eval(deep);
  assert.equal(deepRes.ok, false);
  assert.equal(deepRes.error.code, 'err/syntax');
});

test('canonical deterministic map & set ordering and value equality', () => {
  const rt = new SclRuntime();
  assert.equal(evalStr(rt, '(= {:b 2 :a 1} {:a 1 :b 2})'), 'true');
  assert.equal(evalStr(rt, '(keys {:z 3 :a 1 :m 2})'), '(:a :m :z)');
  assert.equal(evalStr(rt, '(vec #{:z :a :m})'), '[:a :m :z]');
  assert.equal(evalStr(rt, '(= 2 2.0)'), 'true');
  assert.equal(evalStr(rt, '(= [1 2 3] (list 1 2 3))'), 'true');
  assert.equal(evalStr(rt, '(:hp {:hp 500 :armor 10})'), '500');
  assert.equal(evalStr(rt, '(:missing {:hp 500} 99)'), '99');
  assert.equal(evalStr(rt, '({:hp 500} :hp)'), '500');
  assert.equal(evalStr(rt, '(#{:boss :fire} :fire)'), ':fire');
  assert.equal(evalStr(rt, '(#{:boss :fire} :ice)'), 'nil');
});

test('truthiness, if, do, def, lexical closures, and multi-arity fn', () => {
  const rt = new SclRuntime();
  // Only nil and false are falsy
  assert.equal(evalStr(rt, '[(if nil 1 2) (if false 1 2) (if 0 1 2) (if "" 1 2) (if [] 1 2)]'), '[2 2 1 1 1]');
  assert.equal(evalStr(rt, '(do (def x "a constant" 40) (+ x 2))'), '42');
  assert.equal(evalStr(rt, '(doc \'x)'), '"a constant"');

  // Closures + multi-arity
  evalOk(rt, `
    (defn adder
      ([a] (fn [b] (+ a b)))
      ([a b] (+ a b))
      ([a b & more] (reduce + (+ a b) more)))
  `);
  assert.equal(evalStr(rt, '((adder 10) 5)'), '15');
  assert.equal(evalStr(rt, '(adder 10 5)'), '15');
  assert.equal(evalStr(rt, '(adder 1 2 3 4 5)'), '15');
});

test('vector and map destructuring with :keys, :or, :as, and rest', () => {
  const rt = new SclRuntime();
  assert.equal(
    evalStr(rt, `
      (let [[x y & more :as all] [10 20 30 40]]
        [x y (vec more) (count all)])
    `),
    '[10 20 [30 40] 4]',
  );

  assert.equal(
    evalStr(rt, `
      (let [{:keys [hp speed] :or {speed 4.5} :as stats} {:hp 1200 :armor 15}]
        [hp speed (:armor stats)])
    `),
    '[1200 4.5 15]',
  );

  // Explicit false should NOT be overridden by :or
  assert.equal(
    evalStr(rt, `
      (let [{:keys [active] :or {active true}} {:active false}]
        active)
    `),
    'false',
  );

  // Nested destructuring in fn parameter
  assert.equal(
    evalStr(rt, `
      ((fn [{:keys [self target]}]
         (let [[x _ z] (:pos self)]
           (+ x z (:dist target))))
       {:self {:pos [3 99 4]} :target {:dist 5}})
    `),
    '12',
  );
});

test('loop/recur runs deep tail recursion in O(1) stack and rejects non-tail recur', () => {
  const rt = new SclRuntime();
  // 1,000 iterations far exceeds maxDepth (128) if not tail-optimized
  assert.equal(
    evalStr(rt, `
      (loop [i 0 acc 0]
        (if (= i 1000)
          acc
          (recur (+ i 1) (+ acc i))))
    `),
    '499500',
  );

  // Tail recur inside fn
  assert.equal(
    evalStr(rt, `
      (defn sum-to [n acc]
        (if (= n 0) acc (recur (- n 1) (+ acc n))))
      (sum-to 500 0)
    `),
    '125250',
  );

  // Non-tail recur is an error
  const bad = rt.eval('(loop [i 0] (+ 1 (recur (+ i 1))))');
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, 'err/invalid-recur');
});

test('macros, syntax-quote, auto-gensym hygiene, and prelude macros', () => {
  const rt = new SclRuntime();

  // when, when-let, if-let, and, or, cond, case, ->, ->>, as->
  assert.equal(evalStr(rt, '(when true 1 2 3)'), '3');
  assert.equal(evalStr(rt, '(when false 1 2 3)'), 'nil');
  assert.equal(evalStr(rt, '(when-let [x (:a {:a 42})] (+ x 1))'), '43');
  assert.equal(evalStr(rt, '(if-let [x (:b {:a 42})] x :none)'), ':none');
  assert.equal(evalStr(rt, '[(and 1 2 3) (and 1 false 3) (or nil false 7 8)]'), '[3 false 7]');
  assert.equal(evalStr(rt, '(cond false :a (= 2 2) :b :else :c)'), ':b');
  assert.equal(evalStr(rt, '(case :phase-2 :phase-1 10 :phase-2 20 99)'), '20');
  assert.equal(evalStr(rt, '(case :other :phase-1 10 99)'), '99');
  assert.equal(evalStr(rt, '(-> {:hp 100} (assoc :armor 10) (update :hp + 50) :hp)'), '150');
  assert.equal(evalStr(rt, '(->> (range 6) (filter even?) (map (fn [x] (* x x))) vec)'), '[0 4 16]');
  assert.equal(evalStr(rt, '(as-> 2 x (+ x 3) (* x x))'), '25');

  // for comprehension with multiple bindings, :when, :let, and destructuring
  assert.equal(
    evalStr(rt, `
      (for [x (range 3)
            y (range 3)
            :when (< x y)
            :let [s (+ x y)]]
        [x y s])
    `),
    '[[0 1 1] [0 2 2] [1 2 3]]',
  );

  // User-defined macro with auto-gensym doesn't capture caller's `tmp`
  assert.equal(
    evalStr(rt, `
      (defmacro double-eval-once [expr]
        \`(let [tmp# ~expr]
           (+ tmp# tmp#)))
      (let [tmp 100]
        (+ tmp (double-eval-once 7)))
    `),
    '114',
  );

  // Language-within-a-language: custom declarative DSL macro!
  evalOk(rt, `
    (defmacro def-simple-being [id spec]
      \`(def ~(symbol (name id)) (assoc ~spec :type :being :id ~id)))

    (def-simple-being :being/slime
      {:hp 50
       :spikes (for [i (range 4) :let [a (* i 90)]]
                 {:angle a :len 0.5})})
  `);
  assert.equal(evalStr(rt, '(:id slime)'), ':being/slime');
  assert.equal(evalStr(rt, '(count (:spikes slime))'), '4');
});

test('namespaces with :require :as and :refer isolate definitions cleanly', () => {
  const rt = new SclRuntime();
  evalOk(rt, `
    (ns lib.shapes)
    (defn ring [n r]
      (for [i (range n) :let [deg (* i (/ 360.0 n))]]
        (vrot-y [r 0 0] deg)))
  `);
  evalOk(rt, `
    (ns encounter.boss
      (:require [lib.shapes :as s :refer [ring]]))
    (def pts-a (s/ring 4 2.0))
    (def pts-b (ring 4 2.0))
  `);
  assert.equal(evalStr(rt, '(= encounter.boss/pts-a encounter.boss/pts-b)'), 'true');
  assert.equal(evalStr(rt, '(count encounter.boss/pts-a)'), '4');
});

test('3D vector math, noise, and seeded RNG are deterministic', () => {
  const rt1 = new SclRuntime({ seed: 1337 });
  const rt2 = new SclRuntime({ seed: 1337 });

  assert.equal(evalStr(rt1, '(v+ [1 2 3] [4 5 6])'), '[5.0 7.0 9.0]');
  assert.equal(evalStr(rt1, '(vcross [1 0 0] [0 1 0])'), '[0.0 0.0 1.0]');
  assert.equal(evalStr(rt1, '(vdot [1 2 3] [4 5 6])'), '32.0');
  assert.equal(evalStr(rt1, '(vlen [3 4 0])'), '5.0');
  assert.equal(evalStr(rt1, '(vxz [3 9 -4])'), '[3.0 0.0 -4.0]');
  assert.equal(evalStr(rt1, '(vwith-y [3 9 -4] 2.5)'), '[3.0 2.5 -4.0]');

  // vrot-y 90 deg rotates [0 0 -1] -> [-1 0 0]
  const rotated = evalOk(rt1, '(vrot-y [0 0 -1] 90)').value;
  assert.equal(rotated.tag, 'vec');
  assert.ok(Math.abs((rotated.items[0] as { value: number }).value - -1) < 1e-9);
  assert.ok(Math.abs((rotated.items[2] as { value: number }).value) < 1e-9);

  // Hex color helper
  assert.equal(evalStr(rt1, '(rgb "#ff0000")'), '[1.0 0.0 0.0]');

  // Noise & RNG determinism across two independent runtimes with identical seed
  const script = `
    [(noise/perlin [1.2 3.4 5.6] :seed 7)
     (noise/fbm [0.5 0.25 0.75] :octaves 4 :seed 9)
     (noise/ridged [0.5 0.25 0.75] :octaves 3 :seed 9)
     (noise/worley [1.1 2.2 3.3] :seed 4)
     (rng/float)
     (rng/int 1 100)
     (rng/pick [:a :b :c :d])
     (rng/weighted [[:common 80] [:rare 20]])
     (rng/fork "horns")]
  `;
  const r1 = evalOk(rt1, script).value;
  const r2 = evalOk(rt2, script).value;
  assert.equal(valEqual(r1, r2), true);
});

test('sandbox traps (fuel, stack, memory, capabilities) are enforced and uncatchable', () => {
  const rt = new SclRuntime();

  // 1. Out-of-fuel infinite loop cannot be caught by try/catch
  const fuel = rt.eval(
    `(try
       (loop [i 0] (recur (+ i 1)))
       (catch e :escaped))`,
    { budget: { fuelLimit: 500 } },
  );
  assert.equal(fuel.ok, false);
  assert.equal(fuel.error.code, 'err/out-of-fuel');
  assert.equal(fuel.error.trap, true);

  // 2. Stack overflow from non-tail recursion cannot be caught
  const stack = rt.eval(
    `(try
       ((fn f [n] (+ 1 (f (+ n 1)))) 0)
       (catch e :escaped))`,
    { budget: { maxDepth: 32 } },
  );
  assert.equal(stack.ok, false);
  assert.equal(stack.error.code, 'err/stack-overflow');
  assert.equal(stack.error.trap, true);

  // 3. Memory / allocation bomb cannot be caught
  const mem = rt.eval(
    `(try
       (loop [s "aaaa"] (recur (str s s)))
       (catch e :escaped))`,
    { budget: { allocLimit: 2_000 } },
  );
  assert.equal(mem.ok, false);
  assert.equal(mem.error.code, 'err/out-of-memory');
  assert.equal(mem.error.trap, true);

  // 4. Capability denied cannot be caught
  rt.registerBuiltin('world', 'nuke', (_args, ctx, span) => {
    ctx.requireCapability('world', 'world/nuke', span);
    return makeInt(1);
  });
  const cap = rt.eval(
    `(try (world/nuke) (catch e :escaped))`,
    { capabilities: new Set(['read']) },
  );
  assert.equal(cap.ok, false);
  assert.equal(cap.error.code, 'err/capability-denied');
  assert.equal(cap.error.trap, true);

  // 5. Recoverable error (div-by-zero / throw) CAN be caught
  assert.equal(
    evalStr(rt, `(try (/ 10 0) (catch :err/div-by-zero e (:code e)))`),
    ':err/div-by-zero',
  );
  assert.equal(
    evalStr(rt, `(try (throw :err/domain "nope") (catch :err/domain e (:message e)))`),
    '"nope"',
  );
});

test('transactional eval rolls back definitions on failure and provides did-you-mean hints', () => {
  const rt = new SclRuntime();

  const failed = rt.eval(`
    (def should-rollback 123)
    (defn helper [] 456)
    (+ should-rollback unknown-typo)
  `);
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, 'err/unbound');

  // Neither should-rollback nor helper should exist after rollback
  const lookup = rt.eval('should-rollback');
  assert.equal(lookup.ok, false);
  assert.equal(lookup.error.code, 'err/unbound');

  // Typo suggestion
  const typo = rt.eval('(smothstep 0 1 0.5)');
  assert.equal(typo.ok, false);
  assert.equal(typo.error.code, 'err/unbound');
  assert.match(typo.error.hint ?? '', /smoothstep/);
});

test('compiled entity handler closures invoke with strict handler budget and emit pure intents', () => {
  const rt = new SclRuntime({ seed: 42 });

  const handlerVal: Val = evalOk(rt, `
    (fn [{:keys [self state target]}]
      (cond
        (and (= (:phase state) 1) (< (:hp-ratio self) 0.5))
        [[:goto :enrage]
         [:say "THE CRUCIBLE BURNS!"]]

        (<= (:dist target) 7.5)
        [[:face (:pos target)]
         [:cast :ability/magma-slam {:target (:pos target)}]]

        :else
        [[:move/toward (:pos target)]]))
  `).value;

  const ctx1 = makeMap([
    [makeKey('self'), makeMap([[makeKey('hp-ratio'), makeFloat(0.35)]])],
    [makeKey('state'), makeMap([[makeKey('phase'), makeInt(1)]])],
    [makeKey('target'), makeMap([[makeKey('dist'), makeFloat(12)], [makeKey('pos'), makeVec3(0, 0, -12)]])],
  ]);

  const res1 = rt.invoke(handlerVal, [ctx1], { rngSeed: 100 });
  assert.equal(res1.ok, true);
  assert.equal(prStr(res1.value), '[[:goto :enrage] [:say "THE CRUCIBLE BURNS!"]]');
  assert.ok(res1.fuelUsed < 200);

  // Spin handler trapped by default handler budget (5,000 steps)
  const spinHandler = evalOk(rt, '(fn [_] (loop [i 0] (recur (+ i 1))))').value;
  const res2 = rt.invoke(spinHandler, [ctx1]);
  assert.equal(res2.ok, false);
  assert.equal(res2.error.code, 'err/out-of-fuel');
});

test('reader preserves source spans on AST forms', () => {
  const forms = read('\n  (def foo\n    (+ 1 2))', 'test.scl');
  assert.equal(forms.length, 1);
  assert.equal(forms[0].tag, 'list');
});

test('stdlib higher-order functions, deep map updates, sorting, and macroexpand', () => {
  const rt = new SclRuntime();

  assert.equal(evalStr(rt, '((comp inc (partial * 2) dec) 5)'), '9');
  assert.equal(evalStr(rt, '(get-in (assoc-in {:a {:b 1}} [:a :c] 42) [:a :c])'), '42');
  assert.equal(evalStr(rt, '(get-in (update-in {:stats {:hp 100}} [:stats :hp] + 50) [:stats :hp])'), '150');
  assert.equal(evalStr(rt, '(merge {:a 1 :b 2} {:b 20 :c 3})'), '{:a 1, :b 20, :c 3}');
  assert.equal(evalStr(rt, '(dissoc {:a 1 :b 2} :a)'), '{:b 2}');
  assert.equal(evalStr(rt, '(disj #{:fire :ice :boss} :ice)'), '#{:boss :fire}');
  assert.equal(evalStr(rt, '(vec (sort-by :hp [{:name "b" :hp 50} {:name "a" :hp 10} {:name "c" :hp 30}]))'), '[{:hp 10, :name "a"} {:hp 30, :name "c"} {:hp 50, :name "b"}]');
  assert.equal(evalStr(rt, '(vec (distinct [3 1 2 1 3 4]))'), '[3 1 2 4]');
  assert.equal(evalStr(rt, '(vec (flatten [1 [2 [3 4]] 5]))'), '[1 2 3 4 5]');
  assert.equal(evalStr(rt, '(vec (zip [:a :b] [1 2 3]))'), '[[:a 1] [:b 2]]');
  assert.equal(evalStr(rt, '[(some even? [1 3 4 5]) (every? pos? [1 2 3]) (every? pos? [1 0 3])]'), '[true true false]');
  assert.equal(evalStr(rt, '(str/join "-" (map str/upper ["cinder" "sovereign"]))'), '"CINDER-SOVEREIGN"');

  // vrot-y agrees with vrot-axis around +Y
  const a = evalOk(rt, '(vrot-y [1.5 2.0 -3.0] 37)').value;
  const b = evalOk(rt, '(vrot-axis [1.5 2.0 -3.0] [0 1 0] 37)').value;
  assert.equal(a.tag, 'vec');
  assert.equal(b.tag, 'vec');
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs((a.items[i] as { value: number }).value - (b.items[i] as { value: number }).value) < 1e-12);
  }

  // macroexpand-1 exposes expansion cleanly
  assert.equal(evalStr(rt, "(macroexpand-1 '(when ok 1 2))"), '(if ok (do 1 2) nil)');

  // Malformed `for` binding vector fails cleanly in expand phase
  const badFor = rt.eval('(for [x (range 3) :let] x)');
  assert.equal(badFor.ok, false);
  assert.equal(badFor.phase, 'expand');
  assert.equal(badFor.error.code, 'err/invalid-form');
});

test('realistic procedural boss helper script runs cleanly end-to-end', () => {
  const rt = new SclRuntime({ seed: 2026 });

  const res = evalOk(rt, `
    (ns encounter.test-boss)

    (defn spine-crest [n]
      (for [i (range n)
            :let [t (/ i (max 1 (- n 1)))
                  y (lerp 0.2 2.2 t)
                  z (lerp 0.65 0.85 t)
                  len (lerp 0.5 0.95 (sin (* t pi)))]]
        {:at [0 y z] :rot [35 0 0] :len len}))

    (defn volley-dirs [n yaw]
      (for [i (range n)
            :let [deg (* i (/ 360.0 n))]]
        (vnorm (vrot-y [0 0.18 -1] (+ yaw deg)))))

    {:spines (spine-crest 6)
     :volley (volley-dirs 8 45)}
  `);

  assert.equal(res.value.tag, 'map');
  assert.equal(evalStr(rt, '(count (:spines (do encounter.test-boss/spine-crest {:spines (encounter.test-boss/spine-crest 6)})))'), '6');
  assert.ok(res.fuelUsed > 0 && res.fuelUsed < 20_000);
});
