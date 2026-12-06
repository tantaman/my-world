# Self-Create Language Specification (`SCL` v0.1)

> Working name: **Self-Create Lisp (`SCL`, `.scl`)** — a Clojure-inspired, deterministic, sandboxed Lisp and embedded world-building DSL implemented in TypeScript with a Three.js (`three/webgpu`) renderer for **self-create**.

---

## 1. Vision & Design Goals

**self-create** is a 3D game where players bring their own AI agents and ask them to build living content inside the world — boss monsters, creatures, fortresses, dungeons, landscapes, weapons, and encounters.

An agent builds content by writing `.scl` code that the game parses, macro-expands, validates, compiles into engine IRs/typed-array kernels, and executes live inside the world.

### Core Principles

1. **Language-within-a-Language (Two-Tier Design)**
   - **Core Lisp** is tiny, immutable, homoiconic, and Clojure-flavored (~10 special forms, macros, lexical closures, first-class vectors/maps/keywords).
   - **Domain DSLs** (`defbeing`, `defability`, `defstructure`, `defterrain`, `defsound`, and the **Form SDF/CSG DSL**) are layered on top via macros and pure constructors. Because DSL definitions evaluate to plain immutable data, agents can compose, parameterize, loop over, and abstract over anatomy, architecture, and behavior with ordinary functions and macros.
2. **Hybrid Execution: Compiled Blueprints + Pure-Intent Handlers**
   - Geometry (SDF/CSG trees), articulated rigs, procedural gaits, ability timelines, and state machines compile down to flat typed-array bytecode/tables executed at 60 FPS — Lisp never runs per-voxel or per-vertex.
   - Custom AI logic, boss phase transitions, and event hooks run as **fuel-bounded pure Lisp functions** `(fn [ctx] -> [intents...])` that inspect a read-only snapshot and emit declarative **Intents** validated and applied by the simulation.
3. **Deterministic & Sandboxed from Day One**
   - Evaluated by our own interpreter (never JS `eval` / `Function`), with zero access to host globals, DOM, network, wall-clock time, or `Math.random`.
   - Every evaluation is bounded by **fuel (instruction steps)**, **value allocation caps**, **stack depth**, and **world geometry/entity caps**.
   - Deterministic fixed-timestep simulation (`60 Hz`), seeded RNG streams, and deterministic map/set iteration make local-first worlds replayable, shareable, and multiplayer-ready.
4. **Agent-First Ergonomics**
   - **Transactional evaluation**: a script is parsed, expanded, validated, and compiled before mutating the live world. Errors leave the world untouched.
   - **Structured diagnostics**: every error carries source spans, offending forms, expected schemas, and hints so agents self-correct reliably.
   - **Live introspection & hot-reload**: agents can query the world around the player and redefine blueprints in place without restarting.
5. **Headless TypeScript Core + Three.js WebGPU Renderer**
   - The language runtime (`src/lang/`), blueprint IR/compiler (`src/ir/`), and deterministic world simulation (`src/sim/`) are pure TypeScript with zero DOM or Three.js dependencies — running identically in the browser, Node.js tests, local Agent/MCP bridges, and Cloudflare Workers.
   - Rendering lives in a thin `three/webgpu` layer (`src/render/`, with automatic WebGL2 fallback and TSL procedural surface shaders); CPU-heavy SDF meshing runs in a Web Worker over typed arrays (with a clean escape hatch to WebGPU compute or WASM if ever needed).

### Art Direction & Visual Style

**self-create** uses a **bold, playful 3D cel-shaded cartoon aesthetic** (chunky storybook/tinkerer-workshop silhouettes translated into 3D):

- **3-band quantized cel lighting**: crisp lit, shaded, and rim-highlighted bands with rich color-shifted shadows (never muddy grey/black PBR grime).
- **Color-tinted ink outlines**: every solid carries a crisp silhouette/crease outline automatically tinted to a deep saturated shade of its own base color (~28% brightness — forest-green ink on lime green, navy on sky blue, maroon on red, burnt umber on tangerine orange, deep plum on charcoal-violet), with an optional explicit `:ink` override in `paint`.
- **Vibrant, readable palettes & chunky proportions**: bold primary/secondary tones, oversized expressive eyes, tapered sturdy limbs, ribbed flexible hoses, flared pipes, bevelled plates, and soft cool-gray contact shadows on a bright open stage.
- **Looks**: the cel look is the default of every film, and not the only one. A film or a shot may be drawn in another (`:look`, §4.7): today the **linocut**, a block print in one ink on paper. Colour, shade and light in a cast and a set are read as *tone* in a print, so the same content can be drawn either way.
- **Why this pairs with SDF/CSG + LLM agents**: clean geometric primitives, smooth blends, and procedural character parts look charming and cohesive immediately in cel-shaded + ink-outlined 3D without needing photorealistic textures.

### Compilation & Execution Pipeline

```text
  Agent / Player (.scl source)
               │
               ▼
  ┌─────────────────────────┐
  │  Reader (src/lang/)     │  S-expressions + exact source spans
  └────────────┬────────────┘
               ▼
  ┌─────────────────────────┐
  │  Macro Expander         │  Expands DSLs (defbeing, for, ->, user macros)
  └────────────┬────────────┘
               ▼
  ┌─────────────────────────┐
  │  Fuel-Bounded Evaluator │  Evaluates Core Lisp -> Values, Closures, Blueprint Data
  └────────────┬────────────┘
               ▼
  ┌─────────────────────────┐
  │  IR Validator & Compiler│  Checks schemas/caps; compiles SDF opcodes, Rigs, FSMs
  │  (src/ir/)              │  (Fails transaction cleanly if invalid)
  └────────────┬────────────┘
               ▼
  ┌─────────────────────────┐
  │  Deterministic Sim      │  60 Hz physics, SDF meshing (Worker), IK gaits, combat,
  │  (src/sim/)             │  event dispatch -> fuel-bounded Lisp -> Intents
  └────────────┬────────────┘
               ▼
  ┌─────────────────────────┐
  │  Three.js WebGPU &      │  WebGPU/TSL renderer, WebAudio DSP, built-in REPL,
  │  Agent Bridge           │  and external Agent RPC / MCP bridge
  └─────────────────────────┘
```

---

## 2. Lexical Grammar & Value Model

### 2.1 Syntax

`SCL` adopts Clojure's clean reader syntax:

- **Comments**: `;` to end of line.
- **Whitespace**: spaces, tabs, newlines, and commas `,` (commas are whitespace so `[1, 2, 3]` and `[1 2 3]` are identical).
- **Delimiters**:
  - `(...)` — List / call / special form
  - `[...]` — Vector (ordered array; also used for 2D/3D/4D math vectors and RGB colors)
  - `{k v ...}` — Map (even number of forms)
  - `#{...}` — Set
- **Literals**:
  - `nil`
  - `true`, `false`
  - Integers (`i64`): `0`, `42`, `-17`, `1_000`
  - Floats (`f64`): `3.14`, `-0.5`, `1.5e-2` (non-finite values are rejected at engine IR boundaries)
  - Strings (UTF-8): `"hello\nworld"`
  - Keywords: `:hp`, `:on-hit`, `:being/cinder-sovereign` (interned, self-evaluating)
  - Symbols: `x`, `+`, `smooth-union`, `world/spawn`, `clamp`
- **Reader Macros**:
  - `'form` → `(quote form)`
  - `` `form `` → syntax-quote (namespace-resolves symbols for hygienic-friendly macros)
  - `~form` → unquote inside syntax-quote
  - `~@form` → unquote-splicing inside syntax-quote

### 2.2 Immutable Runtime Values

All Lisp values are immutable tagged objects (never mutated in place):

| Type | TypeScript Representation | Notes |
|---|---|---|
| `Nil` | `{ tag: 'nil' }` | Only `nil` and `false` are falsy |
| `Bool` | `{ tag: 'bool', value: boolean }` | |
| `Int` | `{ tag: 'int', value: number }` | Exact safe integer (`Number.isSafeInteger`) |
| `Float` | `{ tag: 'float', value: number }` | Checked finite (`Number.isFinite`) |
| `Str` | `{ tag: 'str', value: string }` | Immutable UTF-8 string |
| `Sym` | `{ tag: 'sym', ns: string \| null, name: string }` | Symbol (optional namespace) |
| `Key` | `{ tag: 'key', ns: string \| null, name: string }` | Keyword; callable as lookup: `(:hp m)` / `(:hp m 100)` |
| `List` | `{ tag: 'list', items: readonly Val[] }` | Sequence / code form |
| `Vec` | `{ tag: 'vec', items: readonly Val[] }` | Indexed sequence; numeric `[x y z]` acts as `Vec3` |
| `Map` | `{ tag: 'map', entries: readonly [Val, Val][] }` | **Deterministic canonical key order** (sorted by canonical value order) |
| `Set` | `{ tag: 'set', items: readonly Val[] }` | **Deterministic canonical element order** |
| `Fn` | `{ tag: 'fn', ... }` | Closure, native builtin, or macro |
| `Handle` | `{ tag: 'handle', kind: string, id: number }` | Opaque typed handle (`#entity<42>`, `#blueprint<...>`) |

> **Determinism note**: Maps and sets store entries in a canonical total order (never relying on JS object property order or insertion history across equal maps). Every collection iteration (`keys`, `vals`, `map`, `reduce`, `seq`) produces identical order across Node, browsers, and workers.

---

## 3. Core Lisp Semantics

### 3.1 Special Forms

The evaluator implements a minimal core of **10 special forms**:

1. `(quote expr)` — returns `expr` unevaluated.
2. `(if cond then)` / `(if cond then else)` — evaluates `then` if `cond` is neither `nil` nor `false`, otherwise `else` (or `nil`).
3. `(do expr1 expr2 ...)` — evaluates expressions in order, returning the last value.
4. `(def name value)` / `(def name "doc" value)` — binds `name` in the current namespace.
5. `(let [pat1 val1 pat2 val2 ...] body...)` — sequential lexical bindings with vector and map destructuring:
   - Vector destructuring: `(let [[x y z] pos] ...)` and `[head & tail]`
   - Map destructuring: `(let [{:keys [hp pos] :or {hp 100}} self] ...)`
6. `(fn [params...] body...)` / `(fn name [params...] body...)` — lexical closure, supporting `& rest` and optional keyword/destructuring params.
7. `(loop [bindings...] body...)` and `(recur args...)` — guaranteed O(1)-stack tail recursion; decrements fuel on every iteration so infinite loops always trap cleanly.
8. `(defmacro name [params...] body...)` — compile-time S-expression transformer run during macro expansion (also fuel-bounded!).
9. `(try body... (catch :err/code e handler...))` — catches recoverable user/domain errors. **Sandbox traps** (`:err/out-of-fuel`, `:err/out-of-memory`, `:err/stack-overflow`, `:err/capability-denied`) are **uncatchable** and immediately abort the current evaluation/handler.
10. `(ns name (:require [other.ns :as alias :refer [sym1]]))` — module/namespace declaration for organizing reusable libraries of parts, abilities, and structures.

### 3.2 Core Macros (Defined in `scl` Standard Prelude)

Built directly on `defmacro` so the language eats its own dogfood:

- `defn` — `(defn f [a b] ...)`
- `when`, `when-let`, `if-let`
- `cond`, `case`
- `and`, `or`
- Threading: `->` (thread-first), `->>` (thread-last), `as->`
- `for` — list/vector comprehension for generative arrays, ribs, teeth, pillars, rings:
  ```clojure
  (for [i (range 6)
        :let [angle (* i 60)]]
    (rot [0 angle 0] (at [2 0 0] (cone 0.3 1.2))))
  ```
- `defbeing`, `defability`, `defprojectile`, `defstructure`, `defterrain`, `defsound` (Section 4)

### 3.3 Core Standard Library (Pure & Deterministic)

- **Collections**: `count`, `empty?`, `get`, `get-in`, `assoc`, `assoc-in`, `dissoc`, `update`, `update-in`, `merge`, `conj`, `concat`, `first`, `second`, `rest`, `last`, `nth`, `map`, `map-indexed`, `filter`, `remove`, `reduce`, `range`, `repeat`, `take`, `drop`, `zip`, `flatten`, `sort-by`, `into`, `keys`, `vals`, `contains?`, `vec`, `set`
- **Equality & Predicates**: `=`, `not=`, `<`, `<=`, `>`, `>=`, `not`, `nil?`, `some?`, `int?`, `float?`, `number?`, `string?`, `keyword?`, `vec?`, `map?`, `set?`, `fn?`
- **Scalar Math**: `+`, `-`, `*`, `/`, `mod`, `abs`, `sign`, `min`, `max`, `clamp`, `lerp`, `smoothstep`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan2`, `sqrt`, `pow`, `floor`, `ceil`, `round`, `pi`, `tau`, `deg->rad`, `rad->deg`
  - Division by zero raises recoverable `:err/div-by-zero` (never produces `NaN`/`Inf`).
- **3D Vector Math** (native builtins over `[x y z]`):
  - `v+`, `v-`, `v*` (scalar or component-wise), `v/`, `vdot`, `vcross`, `vlen`, `vlen-sq`, `vnorm`, `vdist`, `vlerp`, `vreflect`, `vrot-y`, `vrot-axis`, `vxz` (projects to `[x 0 z]`), `vwith-y`
- **Deterministic Noise**:
  - `(noise/perlin [x y z] & {:seed 0})`
  - `(noise/fbm [x y z] & {:octaves 4 :lacunarity 2.0 :gain 0.5 :seed 0})`
  - `(noise/ridged [x y z] & {:octaves 4 :seed 0})`
  - `(noise/worley [x y z] & {:seed 0})`
- **Deterministic Seeded RNG** (seeded from world seed + entity/eval ID + tick):
  - `(rng/float)` → `[0.0, 1.0)`
  - `(rng/range a b)` → `[a, b)`
  - `(rng/int a b)` → integer in `[a, b]`
  - `(rng/chance p)` → bool
  - `(rng/pick coll)` / `(rng/weighted [[item weight] ...])`
  - `(rng/fork label)` → deterministic sub-stream
- **Strings & Formatting**: `str`, `format`, `subs`, `str/join`, `str/lower`, `str/upper`
- **Introspection**: `(doc sym)`, `(schema :being)` — returns structured docs/schemas right inside the language for agents!

### 3.4 Unit Conventions

To avoid the most common LLM 3D bugs, units are uniform across all DSLs:

- **Coordinate system**: Right-handed Y-up (`+Y` up, `+X` right, `-Z` forward in local entity space, matching Three.js/glTF).
- **Length**: Meters (`1.0` = 1 meter; human player height ≈ `1.8`).
- **Angles**: **Degrees** in all DSL transforms, joint limits, and FOVs (`(rot [0 90 0] ...)`). Trigonometric math functions (`sin`, `cos`, `atan2`) use **radians**, with `deg->rad` / `rad->deg` provided.
- **Colors**: Linear RGB vectors `[r g b]` in `0.0..1.0` (HDR allowed on `:emissive-strength`), or hex helper `(rgb "#ff5522")`.
- **Time**: Seconds (`f64`, snapped internally to `1/60s` simulation ticks).

---

## 4. The Embedded DSLs ("Language-within-a-Language")

Every DSL form evaluates to a **tagged immutable data map** (e.g., `{:type :sdf/sphere :r 1.0}`) that is validated and compiled by `scl-ir`. Because it's just data, any Lisp expression (`let`, `for`, `if`, helper functions, macros) can construct or transform DSL trees seamlessly.

---

### 4.1 Form DSL — Composable 3D SDF / CSG & Materials

The Form DSL describes 3D solid shapes shared by **beings**, **projectiles**, **structures**, and **terrain stamps**.

#### Solid Primitives

All primitives are centered at the local origin unless specified:

```clojure
(sphere r)
(ellipsoid [rx ry rz])
(box [sx sy sz])                       ; full extents (width, height, depth)
(box [sx sy sz] {:round r})            ; rounded box
(capsule {:from [x1 y1 z1] :to [x2 y2 z2] :r r})
(tapered-capsule {:from a :to b :r1 r1 :r2 r2}) ; limbs, horns, claws, tails, spikes
(cylinder {:r r :h h :round 0.0})      ; aligned along Y
(cone {:r r :h h})                     ; base at y=0, tip at y=h
(torus {:major R :minor r})            ; lies in XZ plane
(prism {:sides n :r r :h h})           ; regular n-gon prism (hex towers, crystals)
(tube {:points [[x y z] ...] :r r})    ; polyline/spline tube; :r may be a scalar or vector of per-point radii
(ribbed-tube {:points [[x y z] ...] :r r :ribs n :amp a}) ; corrugated/accordion hose limbs & cables
(arch {:width w :height h :depth d :thickness t})
(eye {:r r :pupil 0.45 :look [0 0] :lid 0.0 :iris [0.1 0.1 0.12]}) ; expressive cartoon eye (sclera, pupil, optional sloped eyelid)
```

#### CSG Combinators

```clojure
(union a b ...)                        ; hard boolean union
(smooth-union k a b ...)               ; organic polynomial smooth min (k = blend radius in meters)
(subtract base cut1 cut2 ...)          ; carves cuts out of base
(smooth-subtract k base cut1 ...)      ; soft bevelled carving (eye sockets, craters)
(intersect a b ...)                    ; hard intersection
(smooth-intersect k a b ...)           ; soft intersection
(shell thickness form)                 ; hollows solid into walls of `thickness` (buildings, skulls, armor)
(thicken radius form)                  ; expands surface outward (rounding / offsetting)
```

> **Note**: Combinators accept both variadic args and a single vector/sequence of forms (via `(union forms)` or `(apply union forms)`), making `(for [...])` effortless.

#### Spatial Transforms & Deformers

```clojure
(at [x y z] form)                      ; translate
(rot [rx ry rz] form)                  ; Euler XYZ rotation in degrees
(scale s form)                         ; uniform float or [sx sy sz]
(mirror :x form)                       ; mirrors across X=0 (or [:x :z]); great for bilateral anatomy!
(radial n {:axis :y :offset 0} form)   ; n-way rotational symmetry (crowns, ribs, tentacles, towers)
(array {:count [nx ny nz] :step [dx dy dz]} form) ; finite bounded grid repetition
(twist {:axis :y :deg angle} form)     ; helical twist
(bend {:axis :x :deg angle} form)      ; arc bending (horns, ribs, bridges)
(taper {:axis :y :from s1 :to s2} form)
(displace {:noise :fbm :freq 1.5 :amp 0.12 :octaves 3 :seed 1} form)
```

#### Materials & Stylized Cel Painting

Materials attach to any SDF node and cleanly blend across `smooth-union` / `smooth-subtract`:

```clojure
(paint
  {:color [0.46 0.41 0.52]             ; base cel albedo RGB (or (rgb "#766985"))
   :ink [0.14 0.11 0.18]               ; optional explicit ink outline color (defaults to darkened/saturated :color)
   :shade [0.30 0.25 0.38]             ; optional explicit cel shadow tint (defaults to hue-shifted darker :color)
   :rim 0.35                           ; crisp cartoon rim highlight strength (0.0 .. 1.0)
   :metallic 0.15                      ; adds a crisp cel specular band for metal/pipes (0.0 .. 1.0)
   :emissive [1.0 0.65 0.12]           ; optional glow color (eyes, furnace grates, cores)
   :emissive-strength 2.5              ; optional glow multiplier (0.0 .. 10.0)
   :pattern {:kind :stripes            ; :solid :stripes :bands :dots :cracks :scales :stone :grid :noise
             :scale 2.5
             :color2 [1.0 0.72 0.12]
             :emissive2 2.0}}
  form)
```

#### Articulated Rigs: Parts, Joints, Sockets & Weakpoints

To turn static SDF forms into animated beings or mechanical contraptions, forms are grouped into a **Rig** (a hierarchy of rigid SDF sub-meshes articulated by joints):

```clojure
(part :torso
  {:form (...)                         ; Form DSL expression meshed once at compile time
   :mass 120                           ; physics mass contribution (kg)
   :hitbox {:damage-mult 1.0}}         ; optional hitbox config
  ;; Optional child joints, sockets, weakpoints, or sub-parts:
  (socket :mouth {:at [0 0.4 -0.9] :dir [0 0 -1]})
  (weakpoint :cinder-heart
    {:at [0 0.2 -0.75]
     :form (paint glowing-core (sphere 0.35))
     :hp 180
     :damage-mult 2.5
     :on-break :heart-shattered})
  (joint :right-shoulder
    {:at [1.1 0.8 0]
     :type :ball                       ; :hinge :ball :pivot :slide :fixed
     :limits {:x [-140 140] :y [-80 80] :z [-60 90]}}
    (part :right-arm {:form (...)}
      (socket :weapon-tip {:at [0 -2.1 0] :dir [0 -1 0]}))))
```

- **Why Rigid Hierarchical SDF Parts?** Each `part`'s SDF is meshed once by `src/sim/` (via Surface Nets) and attached to its joint transform with its own color-tinted comic ink outline. Moving a limb at 60 FPS is a single matrix update — no per-frame remeshing or skinning overhead!
- **Semantic Rig Roles & 4-Layer Procedural Animation**:
  Every `(joint ...)` and `(part ...)` can declare a semantic `:role` (`:torso`, `:head`, `:eye`, `:arm-left`, `:arm-right`, `:arm`, `:leg`, `:wing`, `:wheel`, `:tread`, `:antenna`, `:ear`, `:tail`, `:grate`, `:jaw`) plus optional `:side` (`:left` | `:right`), `:phase` (`0..1`), and `:spring` parameters. At 60 FPS, `src/sim/anim.ts` blends four procedural layers automatically so any agent-created creature comes alive without hand-authored keyframes:
  1. **Idle & Look-At**: rhythmic breathing bob, subtle sway, head tracking toward target.
  2. **Procedural Locomotion**: driven from velocity & `:locomotion {:gait :biped | :quadruped | :spider | :hover | :tread}` (alternating leg stride, torso waddle/roll, forward lean, turn bank, arm counter-swing, jump stretch & landing squash).
  3. **Phased Action Choreography**: built-in cartoon motion recipes bound to semantic roles for every Action Verb (`:melee` `:swing`/`:slam`/`:thrust`/`:spin`, `:ranged` `:shoot`/`:lob`/`:volley`/`:cone`, `:aoe`, `:dash`, `:block`, `:use`, `:roar`, `:flinch`, `:stagger`, `:die`), overridable via custom `:poses` with snappy overshoot easing.
  4. **Secondary Springs & Cartoon Juice**: 2nd-order spring-damper lag on `:ear`, `:antenna`, `:tail`, volume-preserving squash-and-stretch, hitstop (2–4 frames on heavy hits), and brief white cel hit-flash on damage.

### 4.2 World Action Verbs & Player Parity

Every entity in the world — **both the Player and AI beings** — acts through the same two-channel Action Verb system:

- **Locomotion Channel (continuous)**: `idle`, `move` (`:walk` / `:run` / `:strafe`), `face`, `jump` / `leap`, `dash` / `lunge`.
- **Action Channel (phased `anticipation → active → recovery`, with `:move-policy` `:free` | `:slow` | `:locked`)**: `melee`, `ranged`, `aoe`, `block`, `use`, `pickup` / `drop` / `equip`, `tinker` (`:repair` / `:place` / `:carve`), `summon`, `emote` (`:roar` / `:taunt` / `:say`), plus engine-triggered reactions (`flinch`, `stagger`, `die`).

Player inputs map directly to the same verbs and `:abilities` as AI `:brain` intents, so agents can reskin the player, grant new abilities, or build companions and bosses with identical `.scl` primitives.

---

### 4.3 Being DSL (`defbeing`)

Defines a reusable living entity blueprint (monster, boss, NPC, wildlife, minion, construct):

```clojure
(defbeing <keyword-id>
  {:name "Display Name"
   :tags #{:boss :construct :fire}     ; queryable tags for targeting, resists, loot, cleanup
   :stats {:hp 1200
           :poise 200                  ; stagger threshold
           :armor 15                   ; flat/mitigation defense
           :speed 4.5                  ; base movement speed (m/s)
           :turn-rate 140              ; deg/s
           :radius 1.6                 ; navigation/separation radius
           :resist {:fire 0.75 :ice -0.5}}
   :locomotion {:gait :biped           ; :biped :quadruped :hexapod :slither :hover :fly :stationary
                :stride 1.8
                :step-height 0.45
                :hover-height 0.0}
   :senses {:vision-range 28
            :vision-fov 150
            :hearing-range 16
            :aggro-radius 22}
   :body (part :pelvis ...)            ; Rig from Form DSL
   :poses {:idle   {:torso [0 0 0]}
           :windup {:right-shoulder [-145 0 20] :torso [-18 0 0]}
           :slam   {:right-shoulder [35 0 -10]  :torso [25 0 0]}}
   :abilities [:ability/magma-slam :ability/ember-barrage]
   :state {:phase 1 :enraged false}    ; initial per-instance serializable blackboard
   :brain {:initial :idle
           :tick-rate 10               ; Hz for AI :tick callbacks (default 10 Hz, max 60 Hz)
           :states {...}
           :on {:spawn   (fn [ctx] ...)
                :damage  (fn [ctx] ...)
                :stagger (fn [ctx] ...)
                :weakpoint-break (fn [ctx] ...)
                :death   (fn [ctx] ...)}}})
```

#### Brain State Machine & Pure-Intent Handlers

Each state in `:states` can declare:
- `:enter (fn [ctx] [intents...])` — called on entering the state
- `:tick (fn [ctx] [intents...])` — called at `:tick-rate` Hz while active
- `:exit (fn [ctx] [intents...])` — called when leaving the state
- `:transitions [{:when (fn [ctx] bool) :to :next-state} ...]` — evaluated in order each AI tick

Every handler receives an immutable snapshot `ctx`:

```clojure
{:self   {:id #entity<7> :pos [x y z] :vel [vx vy vz] :yaw 90.0
          :hp 850 :max-hp 1200 :hp-ratio 0.708 :poise 120
          :state-name :combat :state-time 2.4 :casting? false
          :cooldowns {:ability/magma-slam 0.0}}
 :state  {:phase 1 :enraged false}     ; entity's own blackboard map
 :target {:id #entity<1> :pos [x y z] :dist 8.4 :angle -12.0 :visible? true} ; nearest/aggro target or nil
 :event  {:kind :damage :amount 45 :source #entity<1> :part :cinder-heart :tags #{:ice}}
 :tick   1420
 :dt     0.1}
```

Handlers return a vector of **Intents** (or `nil` / `[]`). The simulation validates caps/cooldowns and executes them deterministically:

| Intent | Effect |
|---|---|
| `[:state/assoc k v ...]` | Updates entity's own `:state` blackboard |
| `[:state/update k f]` | Transforms a blackboard key via pure function |
| `[:goto :state-name]` | Transitions the FSM to `:state-name` |
| `[:move/toward pos & {:speed 1.0 :stop-dist 2.0}]` | Steers entity toward `pos` (nav/obstacle aware) |
| `[:move/strafe pos & {:dir :left :dist 8.0}]` | Orbits/strafes around `pos` |
| `[:move/stop]` | Halts locomotion |
| `[:face pos]` | Turns entity toward `pos` at `:turn-rate` |
| `[:impulse [vx vy vz]]` | Applies bounded physics impulse (leaps, lunges, knockback) |
| `[:pose :pose-name & {:blend 0.25}]` | Smoothly blends joint targets to named pose |
| `[:cast :ability/id & {:target pos}]` | Starts an ability timeline if off cooldown |
| `[:action :verb & opts]` | Triggers a core world action verb (`:jump`, `:dash`, `:roar`, `:use`, `:block`) |
| `[:damage/sphere {:at pos :radius r :amount dmg ...}]` | Deals AoE damage/knockback within sphere |
| `[:damage/cone {:at pos :dir dir :range r :angle deg :amount dmg ...}]` | Deals melee/breath cone damage |
| `[:projectile/fire :proj/id {:at pos :dir dir :owner id}]` | Fires a projectile blueprint |
| `[:spawn :being/id {:at pos :tag :minion}]` | Spawns another being (subject to per-owner entity cap!) |
| `[:fx/emit kind opts]` | Spawns visual effect (`:burst`, `:ring`, `:beam`, `:trail`, `:aura`, `:shake`) |
| `[:sound/play :sound/id {:at pos :pitch 1.0 :gain 1.0}]` | Plays procedural sound |
| `[:terrain/deform op opts]` | Applies bounded runtime terrain deformation (e.g., crater) |
| `[:say text & {:duration 3.0}]` | Shows floating speech/boss subtitle |
| `[:buff/apply target {:stat :speed :mult 1.4 :duration 6.0}]` | Applies timed modifier or status effect |
| `[:despawn]` | Cleanly removes self from the world |

---

### 4.3 Ability, Projectile & Procedural Audio DSLs

#### `defability` — Phased Combat / Action Timelines

Abilities are **declarative timelines** so attacks automatically have readable telegraphs, synced poses, hitframes, VFX, and recovery windows:

```clojure
(defability :ability/magma-slam
  {:cooldown 5.5
   :range [0 7.5]
   :stages
   [{:name :telegraph
     :duration 0.9
     :lock-facing false
     :pose :windup
     :on-start (fn [{:keys [self target]}]
                 [[:sound/play :sound/charge {:at (:pos self)}]
                  [:fx/emit :telegraph-ring {:at (or (:pos target) (:pos self))
                                             :radius 5.0 :duration 0.9 :color [1.0 0.25 0.05]}]])}
    {:name :impact
     :duration 0.25
     :lock-facing true
     :pose :slam
     :on-start (fn [{:keys [self]}]
                 (let [hit-pos (v+ (:pos self) (vrot-y [0 0 -3.2] (:yaw self)))]
                   [[:damage/sphere {:at hit-pos :radius 5.0 :amount 38 :knockback 12
                                     :tags #{:fire :heavy} :ignore #{(:id self)}}]
                    [:terrain/deform :crater {:at hit-pos :radius 3.5 :depth 1.1}]
                    [:fx/emit :shockwave {:at hit-pos :radius 5.5 :color [1.0 0.4 0.05]}]
                    [:fx/emit :shake {:at hit-pos :radius 20 :intensity 0.8 :duration 0.35}]
                    [:sound/play :sound/slam {:at hit-pos}]]))}
    {:name :recovery
     :duration 0.75
     :pose :idle}]})
```

#### `defprojectile`

```clojure
(defprojectile :proj/ember-orb
  {:form (paint {:color [1.0 0.45 0.05] :emissive [1.0 0.3 0.0] :emissive-strength 5.0}
                (sphere 0.32))
   :radius 0.35
   :speed 18.0
   :gravity 2.5
   :homing 25.0                        ; deg/s turn toward target (optional)
   :lifetime 4.0
   :trail {:color [1.0 0.35 0.05] :size 0.25 :rate 30}
   :on-hit (fn [{:keys [self event]}]
             [[:damage/sphere {:at (:pos self) :radius 1.6 :amount 18 :tags #{:fire}}]
              [:fx/emit :burst {:at (:pos self) :count 16 :color [1.0 0.4 0.1]}]
              [:sound/play :sound/pop {:at (:pos self)}]])})
```

#### `defsound` — Procedural Synthesis

Zero external audio assets required; compiles to a lightweight WebAudio DSP synth graph:

```clojure
(defsound :sound/slam
  {:duration 1.1
   :layers
   [{:osc :sine :freq [110 28] :curve :exp :env {:a 0.005 :d 0.65 :s 0.0} :gain 0.9}
    {:osc :noise :filter {:type :lowpass :freq [900 180]} :env {:a 0.01 :d 0.8 :s 0.0} :gain 0.6}]})
```

---

### 4.4 Structure DSL (`defstructure`)

Buildings, ruins, bridges, towers, arenas, and interactive contraptions use the exact same **Form DSL**, plus placement anchors, lights, props, and interactive triggers:

```clojure
(defstructure :structure/obsidian-arena
  {:name "Obsidian Crucible"
   :anchor {:mode :level-pad           ; :snap-to-terrain :level-pad :embed :floating
            :pad-radius 18.0
            :blend 4.0}
   :form (let [stone {:color [0.14 0.13 0.16] :roughness 0.9 :pattern {:kind :stone :scale 1.4}}
               floor (cylinder {:r 16.0 :h 1.0})
               wall  (subtract (shell 1.2 (cylinder {:r 16.0 :h 6.0}))
                               (at [0 2.0 15.5] (arch {:width 5.0 :height 4.8 :depth 3.0 :thickness 0.8})))
               pillars (radial 8 {:axis :y}
                         (at [14.8 4.2 0]
                           (union (prism {:sides 6 :r 0.9 :h 8.4})
                                  (at [0 4.5 0] (paint {:color [1.0 0.4 0.1] :emissive [1.0 0.3 0.0] :emissive-strength 4.0}
                                                       (sphere 0.45))))))]
           (paint stone (union floor (at [0 3.0 0] wall) pillars)))
   :lights (for [i (range 8) :let [a (* i 45)]]
             {:at (vrot-y [14.8 9.0 0] a) :color [1.0 0.45 0.15] :intensity 12.0 :range 18.0})
   :markers {:boss-spawn [0 0.6 -4]
             :player-entry [0 0.6 13]}
   :triggers [{:name :arena-enter
               :volume {:kind :sphere :at [0 1.5 8] :r 4.0}
               :once true
               :on-enter (fn [ctx] [[:say "The Crucible seals behind you..."]])}]})
```

---

### 4.5 Terrain DSL (`defterrain`)

World terrain is modeled as a **base deterministic heightfield + layered volumetric SDF stamps**, allowing caves, arches, overhangs, craters, and sculpted landmarks:

```clojure
(defterrain :terrain/volcanic-caldera
  {:bounds {:radius 45.0}
   :ops
   [{:op :smooth-union :k 4.0
     :form (at [0 -2 0]
             (displace {:noise :ridged :freq 0.09 :amp 3.2 :seed 7}
               (cone {:r 42.0 :h 16.0})))}
    {:op :smooth-subtract :k 3.0
     :form (at [0 14 0] (ellipsoid [24.0 11.0 24.0]))}
    {:op :flatten :at [0 3.0 0] :radius 19.0 :blend 5.0}]
   :biome {:surface {:color [0.18 0.15 0.14] :roughness 0.95}
           :slope   {:color [0.11 0.10 0.12] :roughness 0.88}
           :scatter [{:form :prop/basalt-spire :density 0.02 :slope [12 45] :avoid-radius 18.0}]}})
```

---

### 4.6 World Queries & Top-Level Transaction Commands

#### Read-Only Queries (usable in top-level agent scripts AND entity handlers)

```clojure
(world/player)                         ; {:id ... :pos [x y z] :yaw deg :hp ...}
(world/time)                           ; {:tick u64 :seconds f64 :day-time 0.0..1.0}
(world/terrain-height x z)             ; ground Y coordinate at (x, z)
(world/raycast origin dir max-dist)    ; {:hit? bool :pos [...] :normal [...] :entity id-or-nil}
(world/entities-near pos radius)       ; sorted nearest-first; optional {:tag :boss :limit 16}
(world/inspect entity-id)              ; current transform, stats, state, active FSM state
(world/blueprints)                     ; list of registered blueprint keywords
(world/describe :being/id)             ; returns blueprint summary/schema
```

#### World Mutation Commands (top-level script transactions ONLY)

Entity tick handlers cannot call these directly (they must emit Intents). Top-level agent scripts run transactionally — if any form errors or exceeds budgets, no mutation is committed:

```clojure
(world/spawn :being/cinder-sovereign {:at [0 0 -18] :yaw 0 :tag :encounter-1})
(world/place :structure/obsidian-arena {:at [0 0 -18] :yaw 0})
(world/apply-terrain :terrain/volcanic-caldera {:at [0 0 -18]})
(world/despawn entity-id)
(world/clear-tag :encounter-1)
(world/hot-reload :being/cinder-sovereign) ; updates live instances from redefined blueprint
```

### 4.7 Scene DSL — Staging by Name & Drawn Props

A `defscene` is a film: cast, props, balloons, sound cues and shots. `src/scenes/index.ts` lists them; `?scene=tick`, `?scene=towards` and `?scene=listener` play them. *The Listener* (`listener-cast.ts`, `listener-world.ts`, `listener-scene.ts`) is a whole film, nearly six minutes, drawn throughout in the linocut and narrated. Its sound is made with ElevenLabs and kept in `audio-src/listener/`: `tools/voice-listener.mjs` (a designed narrator reads each caption), `tools/sound-listener.mjs` (a score composed to the film's parts, and its sounds), `tools/retime-listener.mjs` (each shot as long as its line), then `tools/build-listener-audio.mjs` mixes `public/audio/listener-soundtrack.m4a` with no key. The key is `ELEVEN_LABS` (or `ELVEN_LABS`) in `.env`. Every film starts with `film` (`src/film/prelude.ts`: lighting moods, journeys, balloons, prop words) and may take props off `shelf` (`src/film/prop-shelf.ts`).

#### Marks, Beats and Journeys

Name places and moments, and let the compiler work out the seconds.

```clojure
(defscene :scene/walk
  {:marks    {:bed [0 0 0] :door [6 0 0] :step (mark :door [0 1 0])}
   :journeys {:out {:from :bed :start 1.0
                    :legs [(go :door 3.0 {:beat :at-door}) (hold 0.5) (go :step 2.0 {:beat :up})]}}
   :cues     [{:at (on :at-door) :sound :sound/knock}]
   :bubbles  [(merge (say (on :at-door 0.4) nil :him 0.5 0.5 "Made it.") {:id :phew})]
   :shots    [(shot :walking {:until (on :at-door) :actors {:him {:travel :out}}})
              (shot :arrived {:until (done :phew 0.2) :actors {:him {:travel :out}}})]})
```

* Beats are shot ids, `:beats` entries (scene or shot), journey legs with `:beat`, and balloons with `:id`.
* `(on :beat secs?)` and `(done :beat secs?)` mean the same moment wherever written. A bare number is on the clock of where it is written.
* A shot starts at `:from`, or where the one before it ends; it ends at `:to`, `:until`, or after `:duration` (3 s).
* A balloon with no `:to` stays up as long as it takes to read.
* A keyword names a mark where a place is expected. Unknown names, circles, and keyframes that fall out of written order are errors.

#### Looks

How a film is put on the screen. `cel` is the default; `linocut` is a block print.

```clojure
(defscene :scene/walk
  {:look :cel                                  ; every shot's, unless it says
   :shots [(shot :morning {:atmosphere atm-morning})
           (shot :lost    {:look :linocut})    ; cut to a print for this shot
           (shot :sinking {:look {:is :linocut :amount [(kf 0.0 0.0) (kf 2.0 1.0 :ease-in-out-sine)]}})]}) ; melts in
```

* `:look` is a keyword, or a map `{:is :linocut :amount 0..1 :paper (rgb ..) :ink (rgb ..) :hatch 1.0 :frame 0..1}`. `:amount` is how much of the look is laid over the cel look, and takes keyframes; `:paper` and `:ink` default to kraft and a brown black; `:hatch` multiplies how close the lines run; `:frame` (default 0) lays a margin of paper with a ruled border round the picture, scaled by `:amount`, and sets captions in type on a ruled plate of paper (`src/render/print-frame.ts`) in place of the cel look's pill.
* A shot says its own look or has the film's. A cut between looks is a cut; with `:xfade` the two shots cross-fade, each drawn in its own.
* Unknown looks and unknown settings are errors that list what there is. The names are `LOOK_NAMES` in `src/ir/looks.ts`.
* Nothing in a cast, a set or a prop changes with the look. In the **linocut** every colour is read as a tone and cut as bare paper, a hatch of lines, a cross-hatch, or solid ink, in the object's own coordinates, so the lines stay on a thing as it moves; lines are never drawn finer than about a hundredth of the picture's height, so a far wall has fewer, coarser lines and not shimmer. Outlines are cut heavier, in ink; shadows are hatched; what is drawn flat from a picture (faces, signs, clocks) is cut in two inks so it can be read; the sky is ruled, or solid with stars and a crescent moon where it is dark.
* The code is `src/render/linocut.ts` (the shading, read by the cel rig in `cel-material.ts`); what the renderer is told for a frame is `frame.look`.

#### Drawn Props

A prop with `:draw` is a pure function of its params (plus `:time`, `:local`, `:opacity`) that returns solids, SDF forms, groups and canvas faces, afresh each frame. It has no capabilities and the same random numbers each time. Unknown keys are errors.

```clojure
(defn clock [p]
  (pgroup {}
    (pbox [0.46 0.24 0.18] {:color (rgb "#b8483f")})
    (face [0.40 0.18] [400 180] {:at [0 0 0.093]}
      (d-text (get p :face "8:47") 200 96 {:fill "#9dffc4" :size 118}))))
```

---

---

### 4.8 Scene DSL — Direction by Intent

Say what a body should be doing and what a shot is of. Angles and camera positions are worked out each frame from the rig and the set, by pure functions (`src/sim/posing.ts`, `src/sim/framing.ts`), so any frame still renders on its own.

#### What a rig has to declare

```clojure
(joint :elbow-left {:at [0.02 -0.32 0] :bend [-150 0]}          ; a hinge about X, and how far it goes
  (part :fore {:form (capsule {:from [0 0 0] :to [0 -0.31 0] :r 0.078})}
    (socket :hand-left {:at [0 -0.42 0] :r 0.056})))              ; a thing to place; :r is how big it is
```

A socket can be reached with when the joint it is on has `:bend` and sits under another joint: that pair is a limb. Looking needs a joint with `:role :head`.

#### Poses by target

An actor's `:pose` is one of the being's named poses, a map, or `(kf t pose :ease)`s of either (`pose-keys` writes those).

```clojure
(def seated
  {:pin        {:seat [-0.95 0.41 58.3]}                  ; the whole body moves so this socket lands there
   :chest      [24 0 0]                                   ; plain angles where nothing is being touched
   :free       {:chest [18 52]}                           ; or leave a lean to be found
   :foot-left  (reach (ground (here [0.17 0 0.5])) {:knee (here [0.25 1.2 1.3])})
   :hand-left  (reach (my :face [0.11 0 0.06]) {:elbow (my :knee-left [0 0.15 -0.07])})
   :hand-right (reach (my :face [-0.11 0 0.06]) {:elbow (my :knee-right [0 0.15 -0.07])})
   :look       (here [-1 1.6 3])})
```

| Point | Means |
|---|---|
| `(my :part [x y z]?)` | on one's own joint or socket, offset in its frame |
| `(of :who :part [x y z]?)` | on someone else's |
| `(here [x y z])` | on one's own patch of ground: +Z the way one is headed, +X left |
| `(ground point y?)` | straight below or above a point, at height `y` (0) |
| `[x y z]`, `(mark :name)` | in the world |

* A limb is solved exactly: its hinge never bends outside `:bend`. `:elbow` / `:knee` says where the middle joint would rest; it is a wish, the hand or foot a demand.
* `:free` joints are searched for the lean that best meets the targets, the same way every time.
* Between two poses that aim the same socket, its target travels from one to the other, across the body part when both are on it.
* `:look` turns the head up to 75° and tips it up to 45°, level with the world.

#### Framed cameras

`:camera {:frame ...}` replaces `:pos`, `:look` and `:fov`. One map, or keyframes of maps, each changing what it names from the one before.

```clojure
{:size :medium-close   ; :extreme-close :close :medium-close :medium :full :wide :extreme-wide
 :of :him              ; an actor, a drawn prop, {:at [..] :size [..]}, a point, or a vector of those
 :angle 15             ; round the subject from its front, + to its left; or :heading, round the world
 :elevation :eye       ; :low :eye :high :overhead, or degrees
 :place :left          ; where it sits: :center :left :right :low :high-left :high-right or [u v]
 :lens 32              ; vertical degrees
 :when 2.0}            ; the second of the shot to set up on (a lone framing: its middle; keys: their own)
```

With `:follow`, the camera is set up that way and then carried along with the actor.

#### What can't be done is said

Names that don't exist stop the film loading. `pnpm check:film <name>` plays the whole film and reports any reach that ends more than 0.07 short, any hand sunk inside its owner, and any framed view with a box of the set in the way, with the shot, the second and the amount. It does not check upper arms or legs passing through things, props in the way, or whether a pose looks right.

---

## 5. End-to-End Example: "The Cinder Sovereign"

A complete `.scl` script an agent could generate when a player asks *"Make me a crazy volcanic boss monster with an arena, a glowing weakpoint, and an enraged phase 2"*:

```clojure
(ns encounter.cinder-sovereign)

;; ── Reusable procedural helpers (plain Lisp functions!) ─────────────────

(def obsidian
  {:color [0.12 0.11 0.14] :roughness 0.82 :metallic 0.25
   :pattern {:kind :cracks :scale 3.2 :color2 [1.0 0.3 0.04] :emissive2 2.4}})

(def magma-core
  {:color [1.0 0.55 0.1] :roughness 0.2
   :emissive [1.0 0.35 0.04] :emissive-strength 5.0})

(defn horn-pair [spread height]
  (mirror :x
    (at [spread 0.35 -0.1]
      (bend {:axis :z :deg -38}
        (tapered-capsule {:from [0 0 0] :to [0.25 height -0.4] :r1 0.22 :r2 0.04})))))

(defn floating-crown [shards radius]
  (radial shards {:axis :y}
    (at [radius 0.85 0]
      (rot [18 0 0]
        (paint magma-core (prism {:sides 4 :r 0.14 :h 0.65}))))))

(defn spine-crest [n]
  (union
    (for [i (range n)
          :let [t (/ i (max 1 (- n 1)))
                y (lerp 0.2 2.2 t)
                z (lerp 0.65 0.85 t)
                len (lerp 0.5 0.95 (sin (* t pi)))]]
      (at [0 y z]
        (rot [35 0 0]
          (tapered-capsule {:from [0 0 0] :to [0 len 0] :r1 0.18 :r2 0.03}))))))

;; ── Procedural Audio ────────────────────────────────────────────────────

(defsound :sound/sovereign-roar
  {:duration 1.6
   :layers [{:osc :saw :freq [95 52] :filter {:type :lowpass :freq [600 220]}
             :env {:a 0.15 :d 1.2 :s 0.1} :gain 0.7}
            {:osc :noise :filter {:type :bandpass :freq [320 140]}
             :env {:a 0.1 :d 1.3 :s 0.0} :gain 0.5}]})

(defsound :sound/magma-impact
  {:duration 1.2
   :layers [{:osc :sine :freq [120 26] :curve :exp :env {:a 0.005 :d 0.75 :s 0.0} :gain 0.95}
            {:osc :noise :filter {:type :lowpass :freq [1100 160]} :env {:a 0.01 :d 0.9 :s 0.0} :gain 0.65}]})

;; ── Projectiles & Abilities ─────────────────────────────────────────────

(defprojectile :proj/cinder-bolt
  {:form (paint magma-core (tapered-capsule {:from [0 0 0.45] :to [0 0 -0.45] :r1 0.08 :r2 0.26}))
   :radius 0.3 :speed 20.0 :gravity 1.2 :homing 18.0 :lifetime 3.5
   :trail {:color [1.0 0.35 0.05] :size 0.22 :rate 28}
   :on-hit (fn [{:keys [self]}]
             [[:damage/sphere {:at (:pos self) :radius 1.8 :amount 22 :tags #{:fire}}]
              [:fx/emit :burst {:at (:pos self) :count 14 :color [1.0 0.4 0.08]}]])})

(defability :ability/magma-slam
  {:cooldown 5.0
   :range [0 8.5]
   :stages
   [{:name :windup :duration 0.95 :pose :slam-windup
     :on-start (fn [{:keys [self target]}]
                 [[:fx/emit :telegraph-ring {:at (or (:pos target) (:pos self))
                                             :radius 5.5 :duration 0.95 :color [1.0 0.25 0.05]}]])}
    {:name :strike :duration 0.25 :lock-facing true :pose :slam-hit
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 7.5 5.5)
                       hit (v+ (:pos self) (vrot-y [0 0 -3.4] (:yaw self)))]
                   [[:damage/sphere {:at hit :radius r :amount 42 :knockback 14 :tags #{:fire :heavy} :ignore #{(:id self)}}]
                    [:terrain/deform :crater {:at hit :radius (* r 0.65) :depth 1.2}]
                    [:fx/emit :shockwave {:at hit :radius (+ r 1.0) :color [1.0 0.4 0.05]}]
                    [:fx/emit :shake {:at hit :radius 24 :intensity 0.9 :duration 0.4}]
                    [:sound/play :sound/magma-impact {:at hit}]]))}
    {:name :recover :duration 0.85 :pose :idle}]})

(defability :ability/ember-nova
  {:cooldown 7.5
   :range [5.0 24.0]
   :stages
   [{:name :charge :duration 0.8 :pose :roar
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/sovereign-roar {:at (:pos self) :pitch 1.15}]
                  [:fx/emit :aura {:at (:pos self) :radius 3.5 :duration 0.8 :color [1.0 0.4 0.08]}]])}
    {:name :volley :duration 0.3 :pose :nova-release
     :on-start (fn [{:keys [self state]}]
                 (let [n (if (= (:phase state) 2) 10 6)
                       origin (v+ (:pos self) [0 3.2 0])]
                   (vec
                     (for [i (range n)
                           :let [deg (* i (/ 360.0 n))
                                 dir (vrot-y [0 0.18 -1] (+ (:yaw self) deg))]]
                       [:projectile/fire :proj/cinder-bolt {:at origin :dir (vnorm dir) :owner (:id self)}]))))}
    {:name :recover :duration 0.6 :pose :idle}]})

;; ── Boss Being Definition ───────────────────────────────────────────────

(defbeing :being/cinder-sovereign
  {:name "The Cinder Sovereign"
   :tags #{:boss :fire :construct}
   :stats {:hp 1500 :poise 260 :armor 18 :speed 4.2 :turn-rate 130 :radius 1.8
           :resist {:fire 0.8 :ice -0.5}}
   :locomotion {:gait :biped :stride 2.1 :step-height 0.55}
   :senses {:vision-range 32 :vision-fov 180 :hearing-range 22 :aggro-radius 24}

   :body
   (part :pelvis
     {:mass 90
      :form (paint obsidian (box [1.6 0.8 1.2] {:round 0.2}))}

     ;; Upper torso + spine + weakpoint core + head + arms
     (joint :waist {:at [0 0.45 0] :type :ball :limits {:x [-35 45] :y [-50 50] :z [-25 25]}}
       (part :torso
         {:mass 180
          :form (paint obsidian
                  (smooth-union 0.25
                    (at [0 1.2 0] (ellipsoid [1.45 1.35 1.05]))
                    (at [0 2.0 0] (box [2.6 0.9 1.3] {:round 0.3}))
                    (spine-crest 6)))}

         (weakpoint :cinder-heart
           {:at [0 1.35 -0.95]
            :form (paint magma-core (sphere 0.42))
            :hp 240 :damage-mult 2.5 :on-break :heart-shattered})

         (joint :neck {:at [0 2.65 -0.1] :type :ball :limits {:x [-40 40] :y [-65 65] :z [-25 25]}}
           (part :head
             {:mass 35
              :form (union
                      (paint obsidian
                        (smooth-union 0.12
                          (ellipsoid [0.55 0.62 0.6])
                          (horn-pair 0.42 1.1)))
                      (mirror :x (at [0.22 0.08 -0.52] (paint magma-core (sphere 0.1))))
                      (floating-crown 5 0.72))}))

         ;; Right arm wielding a volcanic greatmaul
         (joint :right-shoulder {:at [1.55 2.05 0] :type :ball :limits {:x [-160 120] :y [-70 70] :z [-45 110]}}
           (part :right-arm
             {:mass 75
              :form (union
                      (paint obsidian
                        (smooth-union 0.15
                          (sphere 0.55)
                          (tapered-capsule {:from [0 0 0] :to [0.15 -2.0 -0.15] :r1 0.42 :r2 0.28})
                          ;; Greatmaul haft + basalt head
                          (at [0.15 -2.0 -0.15]
                            (union (cylinder {:r 0.11 :h 2.6})
                                   (at [0 -1.35 0] (box [1.15 0.9 0.9] {:round 0.15}))))))
                      (at [0.15 -3.35 -0.15]
                        (paint magma-core (box [1.22 0.22 0.96] {:round 0.05}))))}))

         ;; Left claw arm
         (joint :left-shoulder {:at [-1.55 2.05 0] :type :ball :limits {:x [-160 120] :y [-70 70] :z [-110 45]}}
           (part :left-arm
             {:mass 55
              :form (paint obsidian
                      (smooth-union 0.14
                        (sphere 0.5)
                        (tapered-capsule {:from [0 0 0] :to [-0.15 -1.9 -0.15] :r1 0.38 :r2 0.24})))}))))

     ;; Procedural biped legs (driven automatically by :gait :biped)
     (joint :left-hip {:at [-0.65 -0.25 0] :type :ball :role :leg}
       (part :left-leg {:mass 60 :form (paint obsidian (tapered-capsule {:from [0 0 0] :to [0 -1.9 0] :r1 0.42 :r2 0.28}))}))
     (joint :right-hip {:at [0.65 -0.25 0] :type :ball :role :leg}
       (part :right-leg {:mass 60 :form (paint obsidian (tapered-capsule {:from [0 0 0] :to [0 -1.9 0] :r1 0.42 :r2 0.28}))})))

   :poses
   {:idle         {:waist [0 0 0] :right-shoulder [10 0 10] :left-shoulder [10 0 -10]}
    :slam-windup  {:waist [-22 15 0] :right-shoulder [-150 0 25] :left-shoulder [-60 0 -20]}
    :slam-hit     {:waist [30 -15 0] :right-shoulder [45 0 -10] :left-shoulder [20 0 -30]}
    :roar         {:waist [-28 0 0] :neck [-30 0 0] :right-shoulder [-90 0 55] :left-shoulder [-90 0 -55]}
    :nova-release {:waist [12 0 0] :right-shoulder [-20 0 85] :left-shoulder [-20 0 -85]}
    :staggered    {:waist [38 0 0] :neck [30 0 0] :right-shoulder [35 0 15] :left-shoulder [35 0 -15]}}

   :abilities [:ability/magma-slam :ability/ember-nova]
   :state {:phase 1}

   :brain
   {:initial :idle
    :tick-rate 10
    :states
    {:idle
     {:transitions [{:when (fn [{:keys [target]}] (some? target)) :to :combat}]}

     :combat
     {:tick (fn [{:keys [self state target]}]
              (cond
                (nil? target)
                [[:move/stop] [:goto :idle]]

                (and (= (:phase state) 1) (< (:hp-ratio self) 0.5))
                [[:goto :enrage]]

                (<= (:dist target) 7.5)
                [[:face (:pos target)]
                 [:cast :ability/magma-slam {:target (:pos target)}]]

                (and (> (:dist target) 9.0) (rng/chance 0.35))
                [[:face (:pos target)]
                 [:cast :ability/ember-nova {:target (:pos target)}]]

                :else
                [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.35 1.0)]]))}

     :enrage
     {:enter (fn [{:keys [self]}]
               [[:state/assoc :phase 2]
                [:move/stop]
                [:pose :roar :blend 0.3]
                [:say "THE CRUCIBLE BURNS ETERNAL!" :duration 3.5]
                [:sound/play :sound/sovereign-roar {:at (:pos self) :pitch 0.8}]
                [:fx/emit :shockwave {:at (:pos self) :radius 10.0 :color [1.0 0.3 0.02]}]
                [:buff/apply (:id self) {:stat :speed :mult 1.35 :duration 999}]])
      :tick (fn [{:keys [self]}]
              (when (>= (:state-time self) 1.6)
                [[:goto :combat]]))}

     :staggered
     {:enter (fn [_] [[:move/stop] [:pose :staggered :blend 0.2]])
      :tick  (fn [{:keys [self]}]
               (when (>= (:state-time self) 2.5)
                 [[:goto :combat]]))}}

    :on
    {:weakpoint-break
     (fn [{:keys [self]}]
       [[:say "MY CORE...!" :duration 2.0]
        [:fx/emit :burst {:at (:pos self) :count 32 :color [1.0 0.5 0.1]}]
        [:goto :staggered]])
     :death
     (fn [{:keys [self]}]
       [[:fx/emit :shockwave {:at (:pos self) :radius 14.0 :color [1.0 0.45 0.05]}]
        [:sound/play :sound/magma-impact {:at (:pos self) :pitch 0.6}]])}}})

;; ── Place in the world in front of the player ───────────────────────────

(let [{:keys [pos yaw]} (world/player)
      spawn-at (v+ pos (vrot-y [0 0 -22] yaw))
      ground-y (world/terrain-height (nth spawn-at 0) (nth spawn-at 2))
      site     (vwith-y spawn-at ground-y)]
  (world/clear-tag :cinder-encounter)
  (world/spawn :being/cinder-sovereign {:at site :yaw (+ yaw 180) :tag :cinder-encounter}))
```

---

## 6. Sandboxing, Resource Budgets & Structured Diagnostics

### 6.1 Default Sandbox Budgets

All limits are configurable by the host/world policy and enforced inside `src/lang/` and `src/ir/`:

| Resource | Default Limit | On Exceeded |
|---|---|---|
| Top-level eval fuel | `250,000` eval steps | Uncatchable `:err/out-of-fuel`, transaction rolled back |
| Macro expansion fuel | `100,000` eval steps | Uncatchable `:err/out-of-fuel`, transaction rolled back |
| Entity handler fuel | `5,000` eval steps / call | Uncatchable `:err/out-of-fuel`, handler aborted for this tick (entity survives; warning surfaced to agent) |
| Allocation budget per eval | `500,000` value units (nodes/chars) | Uncatchable `:err/out-of-memory` |
| Entity `:state` size | `16 KiB` serialized | Intent rejected (`:err/state-too-large`) |
| Call stack depth | `128` frames | Uncatchable `:err/stack-overflow` (`recur` does not consume stack) |
| SDF nodes per form | `256` ops | Validation error `:err/form-too-complex` |
| Parts/joints per being | `64` parts | Validation error `:err/rig-too-complex` |
| `array` / `radial` count | `64` copies | Validation error `:err/repeat-limit` |
| Bounding size per part/being | `0.05 m .. 64.0 m` | Validation error `:err/bounds-exceeded` |
| Active entities per owner | `64` beings, `128` projectiles | Spawn intent dropped with warning |
| Terrain deform radius / call | `12.0 m` radius, `6.0 m` depth | Clamped or rejected by capability policy |

### 6.2 Capability Model

Every evaluation runs under an explicit `Capabilities` bitset:
- `:cap/read` — pure queries (`world/player`, `world/terrain-height`, `world/inspect`)
- `:cap/define` — registering/redefining blueprints (`defbeing`, `defability`, `defstructure`, `defterrain`, `defsound`)
- `:cap/spawn` — spawning/despawning entities and structures
- `:cap/terrain` — mutating world terrain
- `:cap/world` — global world settings (time of day, weather, gravity)

Single-player defaults to all capabilities enabled; future multiplayer worlds can grant scoped capabilities per player or per plot.

### 6.3 Agent-Friendly Structured Diagnostics

Every failure returns a machine- and human-readable diagnostic object (also serialized to JSON over the Agent Bridge):

```json
{
  "ok": false,
  "phase": "validate",
  "error": {
    "code": "err/unknown-key",
    "message": "Unknown key :dmg in :stats of :being/cinder-sovereign",
    "span": { "file": "agent.scl", "line": 42, "col": 14, "len": 4 },
    "path": [":being/cinder-sovereign", ":stats", ":dmg"],
    "expected": ["hp", "poise", "armor", "speed", "turn-rate", "radius", "resist"],
    "hint": "Damage belongs on abilities (:damage/sphere) or projectiles, not :stats."
  }
}
```

Successful transactional evaluations return a compact receipt:

```json
{
  "ok": true,
  "fuel_used": 14820,
  "defined": [":being/cinder-sovereign", ":ability/magma-slam", ":ability/ember-nova"],
  "spawned": [{ "id": 12, "blueprint": ":being/cinder-sovereign", "pos": [0.0, 2.4, -22.0] }],
  "warnings": []
}
```

---

## 7. TypeScript + Three.js WebGPU Architecture

All language, IR, and simulation code lives in pure headless TypeScript modules under `self-create/src/`, cleanly separated from browser/WebGPU rendering and audio:

```text
self-create/
├── SPEC.md                 # This specification
├── package.json            # pnpm workspace package (three, vite, typescript)
├── src/
│   ├── lang/               # Pure headless TS Lisp: reader + spans, immutable values,
│   │                       # macro expander, fuel/alloc-bounded evaluator, stdlib, prelude, diagnostics
│   ├── ir/                 # Blueprint schemas, validator, SDF typed-array bytecode compiler,
│   │                       # Rig/FSM/Ability/Structure/Terrain IRs & canonical serialization
│   ├── sim/                # Deterministic 60Hz world sim: SDF evaluator & Surface Nets mesher
│   │                       # (Worker-ready), collision, IK gaits, combat, FSM/Intent runner, RNG
│   ├── render/             # Thin Three.js (`three/webgpu`) renderer, TSL procedural materials,
│   │                       # shadows, VFX, camera, and debug/telegraph overlays
│   ├── audio/              # WebAudio procedural synth compiler for `defsound`
│   ├── agent/              # Built-in REPL UI & external Agent RPC / MCP bridge
│   └── main.ts             # Browser entrypoint wiring sim + render + audio + REPL
└── test/                   # Fast Node native-TS tests (`pnpm self-create:test`) + browser smoke
```

### Why This Split Works Cleanly

- **`src/lang/`, `src/ir/`, and `src/sim/` have zero DOM or Three.js dependencies**: they run identically in the browser, in millisecond `node --test` unit/fuzz tests, in a standalone local MCP server for bring-your-own agents, and in Cloudflare Workers for future multiplayer/shared worlds.
- **Compiled SDF Bytecode (`src/ir/` → `src/sim/`)**: Form DSL trees compile into flat `Int32Array` + `Float32Array` instruction buffers (linear RPN/stack ops). Evaluating distance + material ID runs at tight JIT speed inside a Web Worker for Surface Nets meshing and exact collision queries without ever re-entering Lisp — and keeps a clean drop-in boundary if we ever swap the mesher to WebGPU compute or WASM.
- **Three.js WebGPU (`three/webgpu`)**: Reuses `three` from this monorepo with WebGPU + automatic WebGL2 fallback and TSL node shaders to evaluate `:cracks`, `:scales`, `:stone`, `:veins`, and emissive materials directly on the GPU without external textures.

---

## 8. Implementation Milestones

1. **Milestone 1 — `src/lang/` Core Lisp**
   - Reader with exact source spans, immutable `Val` (canonical ordered maps/sets), 10 special forms, destructuring, `loop`/`recur`, `defmacro` + syntax-quote, core prelude (`defn`, `for`, `cond`, `->`, `->>`), math/vec3/noise/seeded-RNG builtins, strict fuel/allocation/stack enforcement, structured diagnostics, full `node --test` suite.
2. **Milestone 2 — `src/ir/` Form DSL + Surface Nets Mesher + Three.js WebGPU Viewport**
   - Form DSL macros & schema validator, typed-array SDF bytecode compiler, Surface Nets mesher (`src/sim/` + Worker), `three/webgpu` viewport + TSL procedural materials + live `.scl` REPL where typing `(smooth-union 0.3 (sphere 1) (at [0.9 0 0] (box [1 1 1])))` renders a lit 3D mesh live!
3. **Milestone 3 — Articulated Beings, Gaits & Boss Combat**
   - `part`/`joint`/`socket`/`weakpoint` rigs, procedural biped/quadruped/hover IK gaits, `defbeing` FSM + pure-intent execution loop, `defability` timelines, `defprojectile`, `defsound` WebAudio synth, player controller + combat.
4. **Milestone 4 — Structures & Volumetric Terrain**
   - `defstructure` with `:level-pad` foundation grading, lights, and triggers; `defterrain` volumetric SDF layers & runtime crater deformation.
5. **Milestone 5 — Bring-Your-Own-Agent Bridge**
   - External Agent RPC / MCP server (`eval_scl`, `query_world`, `inspect_entity`, `list_blueprints`, `capture_view`) connected over WebSocket to the live game session so any user agent can iteratively build bosses, dungeons, and worlds live!
