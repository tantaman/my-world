/**
 * Core SCL standard prelude — written in SCL itself using `defmacro` and `fn`.
 * Loaded into the `core` namespace when an SclRuntime initializes.
 */
export const CORE_PRELUDE = `
(ns core)

(defmacro defn
  "Defines a named function in the current namespace."
  [name & fdecl]
  (if (string? (first fdecl))
    \`(def ~name ~(first fdecl) (fn ~name ~@(rest fdecl)))
    \`(def ~name (fn ~name ~@fdecl))))

(defmacro when
  "Evaluates body when test is truthy; otherwise returns nil."
  [test & body]
  \`(if ~test (do ~@body) nil))

(defmacro when-not
  "Evaluates body when test is falsy; otherwise returns nil."
  [test & body]
  \`(if ~test nil (do ~@body)))

(defmacro when-let
  "Evaluates body with binding when expr is truthy; otherwise returns nil."
  [bindings & body]
  (let [[form tst] bindings]
    \`(let [temp# ~tst]
       (if temp#
         (let [~form temp#]
           ~@body)
         nil))))

(defmacro if-let
  "Evaluates then with binding when expr is truthy; otherwise evaluates else."
  ([bindings then]
   \`(if-let ~bindings ~then nil))
  ([bindings then else]
   (let [[form tst] bindings]
     \`(let [temp# ~tst]
        (if temp#
          (let [~form temp#]
            ~then)
          ~else)))))

(defmacro and
  "Short-circuit logical AND returning the first falsy value or the last value."
  ([] true)
  ([x] x)
  ([x & more]
   \`(let [and# ~x]
      (if and# (and ~@more) and#))))

(defmacro or
  "Short-circuit logical OR returning the first truthy value or the last value."
  ([] nil)
  ([x] x)
  ([x & more]
   \`(let [or# ~x]
      (if or# or# (or ~@more)))))

(defmacro cond
  "Takes pairs of test/expr; evaluates expr for the first truthy test."
  [& clauses]
  (if (empty? clauses)
    nil
    (if (= (count clauses) 1)
      (throw :err/invalid-form "cond requires an even number of forms")
      \`(if ~(first clauses)
         ~(second clauses)
         (cond ~@(rest (rest clauses)))))))

(defmacro case
  "Dispatches on value equality against constant test clauses, with optional trailing default."
  [expr & clauses]
  (let [v (gensym "case__")
        build (fn build [xs]
                (cond
                  (empty? xs) nil
                  (= (count xs) 1) (first xs)
                  :else
                  (let [test-val (first xs)
                        result (second xs)
                        more (rest (rest xs))]
                    \`(if (= ~v '~test-val)
                       ~result
                       ~(build more)))))]
    \`(let [~v ~expr]
       ~(build clauses))))

(defmacro ->
  "Threads expr through forms as the first argument of each form."
  ([x] x)
  ([x form]
   (if (list? form)
     \`(~(first form) ~x ~@(rest form))
     \`(~form ~x)))
  ([x form & more]
   \`(-> (-> ~x ~form) ~@more)))

(defmacro ->>
  "Threads expr through forms as the last argument of each form."
  ([x] x)
  ([x form]
   (if (list? form)
     \`(~(first form) ~@(rest form) ~x)
     \`(~form ~x)))
  ([x form & more]
   \`(->> (->> ~x ~form) ~@more)))

(defmacro as->
  "Binds name to expr and threads it through each form in order."
  [expr name & forms]
  \`(let [~name ~expr
         ~@(mapcat (fn [f] [name f]) forms)]
     ~name))

(defmacro for
  "List/vector comprehension supporting multiple bindings, :let [...], and :when pred."
  [bindings & body]
  (if (not (vec? bindings))
    (throw :err/invalid-form "for expects a vector of bindings")
    (if (not= (mod (count bindings) 2) 0)
      (throw :err/invalid-form "for bindings must have an even number of forms")
      (if (empty? bindings)
        \`[(do ~@body)]
        (let [k (first bindings)
              v (second bindings)
              more (vec (rest (rest bindings)))]
          (cond
            (= k :let)
            \`(let ~v (for ~more ~@body))

            (= k :when)
            \`(if ~v (for ~more ~@body) [])

            :else
            \`(vec (mapcat (fn [~k] (for ~more ~@body)) ~v))))))))

(defmacro comment
  "Ignores body and yields nil."
  [& _]
  nil)

;; ── Pure Helper Functions ────────────────────────────────────────────────

(defn identity "Returns its argument unchanged." [x] x)
(defn constantly "Returns a function that always returns x." [x] (fn [& _] x))
(defn inc "Returns x + 1." [x] (+ x 1))
(defn dec "Returns x - 1." [x] (- x 1))
(defn zero? "True if x == 0." [x] (= x 0))
(defn pos? "True if x > 0." [x] (> x 0))
(defn neg? "True if x < 0." [x] (< x 0))
(defn even? "True if integer x is even." [x] (= (mod x 2) 0))
(defn odd? "True if integer x is odd." [x] (not= (mod x 2) 0))

(defn partial
  "Partially applies f to initial arguments."
  [f & bound]
  (fn [& more]
    (apply f (concat bound more))))

(defn comp
  "Composes functions right-to-left."
  ([] identity)
  ([f] f)
  ([f g] (fn [& args] (f (apply g args))))
  ([f g & more] (reduce comp (comp f g) more)))
`;
