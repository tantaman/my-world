export interface ReadmeTargetOptions {
  /** Blueprint ID currently open in the editor (e.g. `being/sprocket-frog` or `world/corner-market`). */
  readonly targetId?: string;
  /** Human-readable display name of the open slot (e.g. `Sprocket Frog`). */
  readonly targetName?: string;
}

export interface StarterFighterOptions {
  /** Blueprint ID (e.g. `being/custom-1`). */
  readonly id: string;
  /** Short unique keyword prefix for ability/projectile/sound IDs (e.g. `c1` or `lamp`). */
  readonly prefix: string;
  /** Display name shown on the roster card and HUD. */
  readonly name: string;
  /** Primary body color (`#rrggbb`). */
  readonly color?: string;
  /** Shaded body color (`#rrggbb`). */
  readonly shade?: string;
  /** Ink outline color (`#rrggbb`). */
  readonly ink?: string;
  /** Glow/accent color (`#rrggbb`). */
  readonly glow?: string;
}

/**
 * Generates a clean, playable, uniquely namespaced starter fighter in pure SCL.
 * Reused by both the `+ New` roster button and the LLM character README example
 * so multiple custom fighters never collide on ability, projectile, or sound IDs.
 */
export function buildStarterFighterSource(opts: StarterFighterOptions): string {
  const {
    id,
    prefix,
    name,
    color = '#2dd4bf',
    shade = '#0d9488',
    ink = '#0b3b38',
    glow = '#fde047',
  } = opts;
  const nsSlug = prefix.replace(/[^a-z0-9-]/gi, '').toLowerCase() || 'custom';
  const safeName = name.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `(ns workshop.custom-${nsSlug})

(def body  {:color (rgb "${color}") :shade (rgb "${shade}") :ink (rgb "${ink}") :rim 0.48})
(def cream {:color (rgb "#fff5dc") :shade (rgb "#e6d2a8") :ink (rgb "#574325")})
(def brass {:color (rgb "#f59e0b") :shade (rgb "#d97706") :ink (rgb "#5c3004") :metallic 0.55})
(def spark {:color (rgb "${glow}") :ink (rgb "#665106") :emissive (rgb "${glow}") :emissive-strength 0.42})
(def dark  {:color (rgb "#283044") :shade (rgb "#181d2b") :ink (rgb "#0b0e17")})

(defsound :sound/${prefix}-ping
  {:duration 0.24
   :layers [{:osc :triangle :freq [720 1120] :curve :exp :env {:a 0.005 :d 0.19 :s 0.0} :gain 0.55}]})

(defprojectile :proj/${prefix}-orb
  {:form (union
           (paint spark (sphere 0.21))
           (paint brass (rot [90 0 0] (torus {:major 0.22 :minor 0.035}))))
   :radius 0.24 :speed 18.5 :gravity 0.4 :lifetime 2.3
   :damage 17 :poise-damage 14 :knockback 5.5
   :color (rgb "${glow}")})

(defability :ability/${prefix}-bonk
  {:name "Lantern Bonk" :verb :melee :style :swing
   :move-policy :slow :move-speed-mult 0.6 :cooldown 0.48 :range [0 3.2]
   :stages
   [{:name :windup :kind :telegraph :duration 0.09
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/wrench-swing {:at (:pos self) :pitch 1.15}]])}
    {:name :strike :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.9 1.5] (:yaw self)))]
                   [[:damage/cone {:range 3.3 :angle 115 :amount 25 :poise 30 :knockback 8.0}]
                    [:fx/emit :burst {:at hit :count 8 :color (rgb "${glow}")}]
                    [:sound/play :sound/${prefix}-ping {:at hit :pitch 0.95}]]))}
    {:name :recover :kind :recovery :duration 0.15}]})

(defability :ability/${prefix}-shot
  {:name "Glow Bolt" :verb :ranged :style :shoot
   :move-policy :free :cooldown 0.95 :range [0 18.0]
   :stages
   [{:name :aim :kind :telegraph :duration 0.08}
    {:name :fire :kind :active :duration 0.12
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-10 10] [0])
                       origin (v+ (:pos self) (vrot-y [0 1.05 0.5] (:yaw self)))]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/${prefix}-orb {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
                     [:sound/play :sound/${prefix}-ping {:at origin :pitch 1.2}])))}
    {:name :recover :kind :recovery :duration 0.12}]})

(defability :ability/${prefix}-zip
  {:name "Flash Zip" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.2 :range [0 4.5]
   :stages
   [{:name :zip :kind :active :duration 0.20 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.2}]
                  [:fx/emit :burst {:at (:pos self) :count 6 :color (rgb "${color}")}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/${prefix}-flare
  {:name "Bright Cheer" :verb :emote :style :taunt
   :move-policy :slow :cooldown 2.0 :range [0 3.0]
   :stages
   [{:name :shine :kind :active :duration 0.50
     :on-start (fn [{:keys [self]}]
                 [[:say "LIGHTS OUT!" :duration 2.0]
                  [:sound/play :sound/${prefix}-ping {:at (:pos self) :pitch 1.35}]
                  [:fx/emit :shockwave {:at (:pos self) :radius 3.4 :color (rgb "${glow}")}]])}]})

(defbeing :${id}
  {:name "${safeName}"
   :tags #{:fighter :construct :custom}
   :stats {:hp 235 :poise 76 :armor 7 :speed 5.8 :run-mult 1.44 :turn-rate 520 :jump-speed 9.2 :radius 0.62 :mass 58}
   :locomotion {:gait :biped :stride 2.0 :step-height 0.28 :waddle 0.38}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/${prefix}-bonk :ability/${prefix}-shot :ability/${prefix}-zip :ability/${prefix}-flare]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 28
      :form (union
              (paint body  (at [0 0.78 0] (cylinder {:r 0.40 :h 0.68 :round 0.12})))
              (paint brass (at [0 0.52 0] (torus {:major 0.39 :minor 0.048})))
              (paint spark (at [0 0.80 0.38] (sphere 0.14))))}

     (joint :neck {:at [0 1.15 0] :role :head}
       (part :head
         {:role :head :mass 16
          :form (union
                  (paint spark (at [0 0.28 0] (cylinder {:r 0.34 :h 0.46 :round 0.09})))
                  (paint brass (at [0 0.04 0] (cylinder {:r 0.39 :h 0.10 :round 0.03})))
                  (paint brass (at [0 0.52 0] (cylinder {:r 0.42 :h 0.10 :round 0.03})))
                  (paint body  (at [0 0.56 0] (cone {:r 0.46 :h 0.34})))
                  (paint brass (at [0 0.92 0] (rot [90 0 0] (torus {:major 0.11 :minor 0.03}))))
                  (mirror :x (at [0.15 0.30 0.31] (eye {:r 0.115 :pupil 0.48})))
                  (paint dark  (at [0 0.15 0.35] (ellipsoid [0.14 0.05 0.04]))))}))

     (joint :arm-right {:at [-0.44 0.92 0] :role :arm-right :side :right :phase 0.5}
       (part :${prefix}-ar
         {:form (union
                  (paint cream (capsule {:from [0 0 0] :to [-0.18 -0.24 0.16] :r 0.095}))
                  (paint brass (at [-0.20 -0.26 0.20] (sphere 0.12)))
                  (at [-0.22 -0.14 0.24]
                    (rot [20 0 28]
                      (union
                        (paint dark  (cylinder {:r 0.042 :h 0.82 :round 0.015}))
                        (paint spark (at [0 0.45 0] (sphere 0.17)))))))}))

     (joint :arm-left {:at [0.44 0.92 0] :role :arm-left :side :left :phase 0.0}
       (part :${prefix}-al
         {:form (union
                  (paint cream (capsule {:from [0 0 0] :to [0.18 -0.24 0.14] :r 0.095}))
                  (paint brass (at [0.20 -0.26 0.17] (sphere 0.12))))}))

     (joint :leg-left {:at [0.22 0.44 0] :role :leg :side :left :phase 0.0}
       (part :${prefix}-ll
         {:form (union
                  (paint cream (tapered-capsule {:from [0 0 0] :to [0.04 -0.30 0] :r1 0.13 :r2 0.10}))
                  (paint brass (at [0.05 -0.36 0.08] (ellipsoid [0.16 0.11 0.23]))))}))
     (joint :leg-right {:at [-0.22 0.44 0] :role :leg :side :right :phase 0.5}
       (part :${prefix}-lr
         {:form (union
                  (paint cream (tapered-capsule {:from [0 0 0] :to [-0.04 -0.30 0] :r1 0.13 :r2 0.10}))
                  (paint brass (at [-0.05 -0.36 0.08] (ellipsoid [0.16 0.11 0.23]))))})))

   :brain
   {:initial :combat :tick-rate 9
    :states
    {:combat
     {:tick
      (fn [{:keys [self state target]}]
        (when (some? target)
          (cond
            (and (= (:phase state) 1) (< (:hp-ratio self) 0.5))
            [[:state/assoc :phase 2]
             [:say "OVERBRIGHT!" :duration 2.2]
             [:sound/play :sound/${prefix}-ping {:at (:pos self) :pitch 1.4}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.0 :color (rgb "${glow}")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.24 :duration 999}]]
            (<= (:dist target) 3.1)
            [[:face (:pos target)] [:cast :ability/${prefix}-bonk {:target (:pos target)}]]
            (and (>= (:dist target) 4.4) (rng/chance 0.36))
            [[:face (:pos target)] [:cast :ability/${prefix}-shot {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed 1.08 :stop-dist 2.2]])))}} ;; closes :tick, :combat, and :states
    :on {:stagger (fn [_] [[:say "FLICKER...!" :duration 1.6]])
         :death   (fn [{:keys [self]}] [[:say "BURNED OUT..." :duration 2.0]
                                        [:sound/play :sound/${prefix}-ping {:at (:pos self) :pitch 0.55}]])}}})
`;
}

/**
 * Generates a self-contained, LLM-ready Markdown guide for authoring a playable
 * 3D cel-shaded fighter in **SCL** (`self-create` Lisp).
 *
 * When a `targetId` is provided, the guide targets that exact `(defbeing :...)`
 * slot so pasting the LLM's response straight back into the live editor
 * hot-reloads the fighter immediately with no mismatch warnings.
 */
export function buildFighterReadme(opts: ReadmeTargetOptions = {}): string {
  const targetId = opts.targetId ?? 'being/custom-fighter';
  const slotNote = opts.targetName
    ? `replacing **${opts.targetName}** (\`:${targetId}\`)`
    : `targeting \`:${targetId}\``;

  return `# self-create — SCL Character Authoring Guide (for LLMs)

You are writing a **complete, standalone 3D playable fighter** for **self-create**, a cel-shaded WebGPU arena fighting game scripted in **SCL** (a deterministic, immutable Clojure-inspired Lisp).

## Output Rules (Follow Strictly)
1. Return **one single valid SCL script** (\`\`\`clojure ... \`\`\`) ready to paste directly into the live code editor — no partial snippets and no missing parentheses/brackets/braces.
2. You MUST register the fighter with **\`(defbeing :${targetId} { ... })\`** (${slotNote}) so it hot-reloads the selected slot immediately.
3. Give every custom ability, projectile, and sound a **unique keyword prefix** (e.g. \`:ability/lamp-bonk\`, \`:proj/lamp-spark\`, \`:sound/lamp-ping\`) so they never collide with other roster fighters.
4. Put **4 abilities** in \`:abilities [primary secondary dash special]\` (mapped to \`LMB/J\`, \`RMB/K\`, \`Shift\`, \`E\`).
5. Use the first \`(rgb "#hex")\` literal in your script as the character's main signature accent color (the UI reads it for portrait cards).
6. Never use external libraries, JS interop, side effects, or \`eval\`. Keep every handler pure — handlers return a vector of intent vectors \`[[:op ...] ...]\`.

---

## Coordinate System, Scale & Common Pitfalls
- **Right-handed Y-up**, units in **meters**, rotations in **Euler XYZ degrees** \`[rx ry rz]\`.
- **\`+Z\` is forward** (toward the opponent & portrait camera). Left is \`+X\`, right is \`-X\`.
- \`cylinder\`, \`cone\`, \`prism\`, and \`torus\` are **Y-aligned** by default — rotate \`(rot [90 0 0] ...)\` to aim along \`+Z\`, or \`(rot [0 0 90] ...)\` for \`±X\`.
- Feet should touch near \`y = 0\`. Typical fighter height is **\`1.5m – 2.5m\`** (portraits auto-frame the full bust/silhouette).
- **Push facial features forward on \`+Z\`** (eyes, visor, mouth, emblem) so they sit slightly proud of the head/torso rather than buried inside the SDF.
- **\`radial\` signature**: \`(radial n form)\` or \`(radial n {:axis :y :offset 0} form)\` — the count \`n\` is the **first argument**, NOT \`{:count n}\`.
- **Colors**: always construct colors with \`(rgb "#rrggbb")\` or \`(rgb r g b)\` in \`0..1\`.
- **Double-check closing delimiters** before outputting:
  - Every \`(part ... {:form (union ...)})\` closes \`(union ...)\` **before** \`}\`, and the last child \`(joint ...)\` inside \`:torso\` adds one extra \`)\` to close \`(part :torso ...)\`.
  - Inside \`:brain\`, close **both** the state map AND the \`:states\` map (\`}}\`) before starting \`:on\`.
- **Keep \`:cooldown\` >= total stage duration** (sum of \`:duration\`s in \`:stages\`) so the HUD never shows an ability off cooldown while it is still recovering.
- **Muzzle offsets**: rotate forward offsets with \`(vrot-y [0 y z] (:yaw self))\` so projectiles spawn in front of the fighter regardless of facing direction.

---

## Visual Aesthetic Guide
Characters look like **bold, chunky cel-shaded vinyl/workshop toys** rendered with 3-band toon shading and **color-tinted dark ink outlines**:
- Define reusable material maps at the top of the file:
  \`\`\`clojure
  (def body-mat {:color (rgb "#38bdf8") :shade (rgb "#0284c7") :ink (rgb "#0c3547") :rim 0.45})
  (def metal    {:color (rgb "#f59e0b") :ink (rgb "#5c3404") :metallic 0.55})
  (def glow     {:color (rgb "#fde047") :ink (rgb "#6b5406") :emissive (rgb "#facc15") :emissive-strength 0.4})
  \`\`\`
  - \`:color\` is required; \`:shade\` and \`:ink\` auto-derive chromatically if omitted, or specify them explicitly for extra punch.
  - Optional: \`:rim\` (\`0..1\`), \`:metallic\` (\`0..1\`), \`:emissive\` \`(rgb ...)\`, \`:emissive-strength\` (\`0..2\`).
- Wrap distinct-colored parts in hard **\`(union ...)\`** — the mesher splits top-level hard unions so each part gets its own crisp chromatic ink seam!
- Use **\`(smooth-union k ...)\`** for organic transitions within one material (e.g. cheeks, ears, limb joints).
- Aim for a strong silhouette readable at thumbnail size: big expressive head/eyes, signature prop/weapon angled outward so it reads in 3/4 view, 2–3 main colors + 1 bright accent.

---

## SCL Language Quick Reference
Core forms & helpers available in \`core\`:
- **Specials / macros**: \`ns\`, \`def\`, \`defn\`, \`fn\`, \`let\`, \`if\`, \`when\`, \`cond\`, \`do\`, \`for\`, \`loop\`/\`recur\`, \`and\`, \`or\`, \`not\`, \`->\`, \`->>\`
- **Math**: \`+\`, \`-\`, \`*\`, \`/\`, \`mod\`, \`abs\`, \`min\`, \`max\`, \`floor\`, \`ceil\`, \`round\`, \`sqrt\`, \`pow\`, \`sin\`, \`cos\`, \`pi\`, \`even?\`, \`odd?\`
- **Collections**: \`range\`, \`vec\`, \`conj\`, \`concat\`, \`map\`, \`filter\`, \`count\`, \`first\`, \`rest\`, \`nth\`, \`get\`, \`assoc\`, \`some?\`, \`nil?\`, \`=\`, \`not=\`, \`<\`, \`<=\`, \`>\`, \`>=\`
- **3D vectors** (\`[x y z]\`): \`v+\`, \`v-\`, \`v*\`, \`vlen\`, \`vlen-sq\`, \`vnorm\`, \`vdist\`, \`vrot-y\` (degrees!), \`vrot-axis\` (degrees!)
- **Deterministic RNG** (safe in handlers): \`(rng/float)\`, \`(rng/range lo hi)\`, \`(rng/int lo hi)\`, \`(rng/chance p)\`, \`(rng/pick coll)\`, \`(rng/weighted [[v w] ...])\`
- **Sandbox budgets**: 250,000 eval fuel, 384 SDF ops per sub-part (768 combined across hard-union splits), max repeat count 64.

---

## Form DSL (3D SDF Sculpting)

### Primitives
- \`(sphere r)\`
- \`(ellipsoid [rx ry rz])\`
- \`(box [sx sy sz])\` or \`(box [sx sy sz] {:round r})\` *(full extents, not half-extents)*
- \`(capsule {:from [x1 y1 z1] :to [x2 y2 z2] :r r})\` or \`(capsule a b r)\`
- \`(tapered-capsule {:from a :to b :r1 r1 :r2 r2})\`
- \`(cylinder {:r r :h h :round 0})\` or \`(cylinder r h)\` *(Y-aligned, centered)*
- \`(cone {:r r :h h})\` or \`(cone r h)\` *(Y-aligned, base \`y=0\`, tip \`y=h\`)*
- \`(torus {:major R :minor r})\` or \`(torus R r)\` *(in XZ plane)*
- \`(prism {:sides n :r r :h h})\` *(regular n-gon along Y)*
- \`(tube {:points [[x y z] ...] :r r})\` *(polyline tube; \`:r\` scalar or vector)*
- \`(ribbed-tube {:points [[x y z] ...] :r r :ribs n :amp a})\` *(accordion hose)*
- \`(arch {:width w :height h :depth d :thickness t})\`
- \`(eye {:r 0.16 :pupil 0.46 :look [0 0] :lid 0.0 :lid-tilt 0.0 :lid-color (rgb "...") :sclera (rgb "#ffffff") :pupil-color (rgb "#111827")})\` *(faces \`+Z\` automatically)*

### CSG & Surface Modifiers
- \`(union a b ...)\` — hard union (splits into clean ink-outlined sub-meshes)
- \`(smooth-union k a b ...)\` — organic blend with radius \`k\` (e.g. \`0.05 – 0.14\`)
- \`(subtract base cut1 cut2 ...)\` / \`(smooth-subtract k base cut1 ...)\`
- \`(intersect a b ...)\` / \`(smooth-intersect k a b ...)\`
- \`(shell thickness form)\` — hollow wall
- \`(thicken radius form)\` — expand outward

### Transforms, Symmetry, Deformers & Paint
- \`(at [x y z] form)\` *(alias \`translate\`)*
- \`(rot [rx ry rz] form)\` *(degrees)*
- \`(scale s form)\` *(uniform scalar or \`[sx sy sz]\`)*
- \`(mirror :x form)\` or \`(mirror [:x :z] form)\`
- \`(radial n form)\` or \`(radial n {:axis :y :offset 0} form)\`
- \`(array {:count [nx ny nz] :step [dx dy dz]} form)\`
- \`(twist {:axis :y :deg angle} form)\`
- \`(bend {:axis :x :deg angle} form)\`
- \`(taper {:axis :y :from s1 :to s2} form)\`
- \`(displace {:noise :fbm :freq 1.5 :amp 0.08 :octaves 3 :seed 1} form)\`
- \`(paint mat-map form)\`

---

## Articulated Rig & Procedural Animation
Build \`:body\` with nested \`part\` and \`joint\` nodes. Geometry inside a child \`part\` is in **local coordinates relative to its parent \`joint\`'s \`:at\` pivot**:

\`\`\`clojure
(part :torso {:role :torso :mass 30 :form ...}
  (joint :neck {:at [0 1.1 0] :role :head}
    (part :head {:role :head :mass 15 :form ...}
      (joint :ear-l {:at [0.25 0.45 0] :role :ear :side :left :phase 0.0 :spring {:stiffness 120 :damping 9 :amp 0.4}}
        (part :p-ear-l {:form ...}))))
  (joint :arm-right {:at [-0.46 0.92 0] :role :arm-right :side :right :phase 0.5}
    (part :p-ar {:form ...}))
  (joint :leg-left {:at [0.24 0.46 0] :role :leg :side :left :phase 0.0}
    (part :p-ll {:form ...})))
\`\`\`

- **Valid \`:role\` keywords**: \`:torso\`, \`:pelvis\`, \`:head\`, \`:eye\`, \`:arm-left\`, \`:arm-right\`, \`:arm\`, \`:leg\`, \`:wing\`, \`:wheel\`, \`:tread\`, \`:antenna\`, \`:ear\`, \`:tail\`, \`:grate\`, \`:jaw\`, \`:prop\`
- **\`:side\`**: \`:left\`, \`:right\`, \`:center\` — pair opposing legs/arms with \`:phase 0.0\` and \`:phase 0.5\` (for spiders/quadrupeds stagger across \`0.0\`, \`0.25\`, \`0.5\`, \`0.75\`).
- **Valid \`:locomotion\` \`:gait\`**: \`:biped\`, \`:waddle\`, \`:quadruped\`, \`:spider\`, \`:hover\`, \`:tread\`, \`:stationary\`
  - Map options: \`{:gait :biped :stride 2.0 :step-height 0.28 :waddle 0.4}\`
- **Optional \`socket\`**: \`(socket :muzzle {:at [0 0 0.5] :dir [0 0 1] :role :weapon})\`

---

## Stats, Abilities, Projectiles & Sounds

### \`defbeing\` Stats (balanced reference ranges)
\`{:hp 200..340 :poise 60..120 :armor 2..18 :speed 3.4..6.8 :run-mult 1.4 :turn-rate 480 :jump-speed 9.2 :radius 0.55..0.85 :mass 45..110}\`

### \`defability\`
- \`:verb\`: \`:melee\`, \`:ranged\`, \`:aoe\`, \`:dash\`, \`:block\`, \`:use\`, \`:tinker\`, \`:summon\`, \`:emote\` *(Note: \`:verb :dash\` applies its dash velocity impulse automatically on its \`:active\` stage — do not also emit \`[:action :dash]\`.)*
- \`:style\`: \`:swing\`, \`:slam\`, \`:thrust\`, \`:spin\`, \`:bite\`, \`:shoot\`, \`:lob\`, \`:volley\`, \`:beam\`, \`:cone\`, \`:shockwave\`, \`:dodge\`, \`:charge\`, \`:guard\`, \`:interact\`, \`:repair\`, \`:roar\`, \`:taunt\`
- \`:move-policy\`: \`:free\` | \`:slow\` | \`:locked\` (optional \`:move-speed-mult 0.5\`)
- \`:cooldown\` (seconds, e.g. \`0.45\` primary, \`0.9..1.7\` ranged/aoe, \`1.1..1.6\` dash, \`1.8..2.4\` special/taunt)
- \`:range [min max]\`, optional \`:interruptible false\`
- \`:stages\`: vector of \`{:name :k :kind :telegraph|:active|:recovery :duration sec :lock-facing bool :on-start (fn [ctx] [...])}\`

### \`defprojectile\`
\`\`\`clojure
(defprojectile :proj/my-bolt
  {:form (paint glow (sphere 0.22))
   :radius 0.24 :speed 18.0 :gravity 0.5 :homing 0 :lifetime 2.4 ;; :homing is deg/sec (0 = straight, 45..120 = curving)
   :damage 18 :poise-damage 14 :knockback 5.5
   :color (rgb "#fde047")})
\`\`\`

### Preloaded Shared Sounds (ready to play via \`:sound/play\`)
\`:sound/wrench-swing\`, \`:sound/bolt-toss\`, \`:sound/dash-whoosh\`, \`:sound/heavy-charge\`, \`:sound/heavy-slam\`, \`:sound/boss-roar\`, \`:sound/electric-zap\`, \`:sound/pipe-clang\`, \`:sound/spore-pop\`, \`:sound/toaster-ding\`, \`:sound/bubble-pop\`, \`:sound/owl-chime\`, \`:sound/bass-drop\`, \`:sound/frog-croak\`, \`:sound/kettle-whistle\`, \`:sound/shutter-snap\`

Or define your own synth sound with \`defsound\`:
\`\`\`clojure
(defsound :sound/my-chime
  {:duration 0.28
   :layers [{:osc :triangle :freq [660 990] :curve :exp :env {:a 0.005 :d 0.22 :s 0.0} :gain 0.6}
            {:osc :noise :filter {:type :bandpass :freq [1800 800]} :env {:a 0.005 :d 0.10 :s 0.0} :gain 0.3}]})
\`\`\`
(\`:osc\`: \`:sine\` | \`:saw\` | \`:square\` | \`:triangle\` | \`:noise\`; \`:filter :type\`: \`:lowpass\` | \`:bandpass\` | \`:highpass\`)

---

## Handler Context & Pure Intents
Every \`:on-start\`, \`:tick\`, and \`:on\` (\`:damage\`, \`:stagger\`, \`:death\`) callback receives \`ctx\`:
- \`(:self ctx)\`: \`{:id :name :pos [x y z] :vel [x y z] :yaw deg :hp :max-hp :hp-ratio :poise :alive? :state-name :state-time :casting? :cooldowns}\`
- \`(:target ctx)\`: \`nil\` or \`{:id :pos [x y z] :dist :angle :hp-ratio :visible?}\`
- \`(:state ctx)\`: fighter's immutable blackboard map (initialized by \`:state {...}\`)
- \`(:event ctx)\`, \`(:tick ctx)\`, \`(:dt ctx)\`

Return a vector of pure intents (or \`nil\`):
- \`[:move/toward [x y z] :speed 1.0 :stop-dist 2.2]\`
- \`[:move/strafe [x y z] :dir :left|:right :dist 6.0]\`
- \`[:move/stop]\`
- \`[:face [x y z]]\`
- \`[:impulse [vx vy vz]]\`
- \`[:cast :ability/id {:target [x y z]}]\`
- \`[:action :jump]\` or \`[:action :dash]\`
- \`[:damage/cone {:range 3.3 :angle 115 :amount 26 :poise 30 :knockback 8.0}]\`
- \`[:damage/sphere {:at [x y z] :radius 3.2 :amount 32 :poise 42 :knockback 10.0}]\`
- \`[:projectile/fire :proj/id {:at [x y z] :dir [dx dy dz]}]\`
- \`[:fx/emit :burst {:at [x y z] :count 10 :color (rgb "#fde047")}]\`
- \`[:fx/emit :smoke {:at [x y z] :count 6}]\`
- \`[:fx/emit :shockwave {:at [x y z] :radius 4.2 :color (rgb "#38bdf8")}]\`
- \`[:fx/emit :telegraph-ring {:at [x y z] :radius 3.5 :duration 0.45 :color (rgb "#f97316")}]\`
- \`[:fx/emit :shake {:intensity 0.4 :duration 0.2}]\`
- \`[:sound/play :sound/id {:at [x y z] :pitch 1.0 :gain 0.8}]\`
- \`[:say "CATCHPHRASE!" :duration 2.0]\`
- \`[:buff/apply (:id self) {:stat :speed :mult 1.25 :duration 999}]\` *(currently only \`:speed\` is supported, clamped to \`0.25..2.5\`)*
- \`[:state/assoc :key val ...]\` / \`[:goto :other-state]\`

---

## Complete Verified Working Example

\`\`\`clojure
${buildStarterFighterSource({ id: targetId, prefix: 'lamp', name: 'Lantern Imp' }).trimEnd()}
\`\`\`

---

## My Character Idea
<!-- Describe the fighter you want below (species/object, colors, weapon, fighting style, catchphrases): -->
`;
}

/**
 * Generates a self-contained, LLM-ready Markdown guide for authoring a playable
 * 3D cel-shaded arena/diorama world in **SCL** (`defworld`).
 */
export function buildWorldReadme(opts: ReadmeTargetOptions = {}): string {
  const targetId = opts.targetId ?? 'world/custom-stage';
  const slotNote = opts.targetName
    ? `replacing **${opts.targetName}** (\`:${targetId}\`)`
    : `targeting \`:${targetId}\``;

  return `# self-create — SCL 3D World Authoring Guide (for LLMs)

You are writing a **complete, playable 3D cel-shaded diorama map** for **self-create**, scripted in **SCL** (a deterministic Clojure-inspired Lisp).

## Output Rules (Follow Strictly)
1. Return **one single valid SCL script** (\`\`\`clojure ... \`\`\`) ready to paste directly into the \`MAP\` live code editor.
2. Register the world with **\`(defworld :${targetId} { ... })\`** (${slotNote}) so it hot-reloads immediately.
3. Keep the **South (\`+Z\`) front open** (cutaway diorama style) so the combat camera never gets blocked by tall walls.
4. Keep **zero coplanar overlapping surfaces** (separate stacked slabs, road lines, and tiles by at least \`0.004m – 0.04m\` in Y to avoid z-fighting).
5. Respect limits: max **1,400** blocks, max **32** embedded \`wform\` SDF sculptures.

---

## Coordinate System & Gameplay Physics
- **Right-handed Y-up**, units in **meters**, rotations in **Euler XYZ degrees** \`[rx ry rz]\`.
- Use **\`:base [x y z]\`** to place a block's **bottom flush at \`y\`** (preferred for architecture!), or \`:at [x y z]\` for its center.
- Fighters auto step-up solid ledges/stairs **\`<= 0.44m\`** per step and jump ~\`2.1m\` vertically.
- \`:solid true\` turns a block into a walkable AABB platform + horizontal obstacle.
- \`:blocks-proj\` defaults to \`true\` when height \`> 0.36m\` (blocks projectiles for cover); set \`:blocks-proj false\` for low curbs/steps/tree crowns.
- \`:shadow-plane true\` on flat \`wbox\` or \`wcyl\` tops enables crisp directional shadow receiving (\`topY + 0.024m\`).
- Use either **\`:bounds [minX maxX minZ maxZ]\`** (rectangular stage) or **\`:radius r\`** (circular fighting ring).

---

## World DSL Primitives
- **\`(wbox [sx sy sz] opts)\`** — cel-shaded architectural box (\`:base\`/\`:at\`, \`:rot\`, \`:mat\`, \`:color\`, \`:outline\` \`false|num\`, \`:solid\`, \`:blocks-proj\`, \`:shadow-plane\`, \`:cast-shadow\`, \`:tag\`)
- **\`(wcyl {:r r :rt rTop :h h :sides 6..64 :base [x y z] ...})\`** — cylinder, tapered pole, or circular floor disc (supports \`:shadow-plane true\`)
- **\`(wsphere {:r r :scale [sx sy sz] :base [x y z] ...})\`** — stylized shrub, dome, or rounded prop
- **\`(wsign {:text "CAFE" :sub "" :size [w h d] :base [x y z] :bg (rgb "...") :fg (rgb "...") :border (rgb "...") :double-sided true :outline 0.7})\`** — painted comic signboard (supports CJK & emoji)
- **\`(wform sdf-form {:at [x y z] :rot [rx ry rz] :scale 1.0 :res 22 :solid true :collider [cx cy cz]})\`** — embed any Form-DSL SDF sculpture (\`sphere\`, \`cylinder\`, \`smooth-union\`, \`eye\`, \`paint\`, etc.)
- **\`(wgroup {:at [x y z] :rot [rx ry rz] :mat {...}} children...)\`** — hierarchical transform & material group (also works with Form DSL \`at\`, \`rot\`, \`paint\`)

Material map keys: \`:color (rgb "#hex")\`, optional \`:shade\`, \`:ink\`, \`:rim\`, \`:metallic\`, \`:emissive\`, \`:emissive-strength\`, \`:outline\` (\`false\` or scale like \`0.5\`), \`:cast-shadow\`.

---

## Complete Verified Working Example

\`\`\`clojure
(ns workshop.custom-map)

(def cream {:color (rgb "#fff2dc") :shade (rgb "#e6cfa8") :ink (rgb "#59432f") :rim 0.14})
(def coral {:color (rgb "#f0947c") :shade (rgb "#cf6e57") :ink (rgb "#63281b")})
(def teal  {:color (rgb "#3f6e7a") :shade (rgb "#2a4e57") :ink (rgb "#152b33")})
(def stone {:color (rgb "#dce2eb") :shade (rgb "#bcc5d4") :ink (rgb "#475063") :cast-shadow false})
(def lawn  {:color (rgb "#d9e38f") :shade (rgb "#b8c46a") :outline false :cast-shadow false})
(def wood  {:color (rgb "#6b442a") :shade (rgb "#4a2e1b") :ink (rgb "#241309")})
(def leaf  {:color (rgb "#84a83b") :shade (rgb "#618022") :ink (rgb "#2a3b0b")})

(defworld :${targetId}
  {:name "Rooftop Cafe Courtyard"
   :sky (rgb "#efe9dc")
   :shadow-color (rgb "#473c35")
   :shadow-opacity 0.20
   :outline-scale 0.62
   :bounds [-13 13 -11 10]
   :spawns
   {:p1           {:at [0 0 5.6]     :yaw 180}
    :p2           {:at [0 0 -1.2]    :yaw 0}
    :ai1          {:at [-4.4 0 0.8]  :yaw 90}
    :ai2          {:at [4.4 0 0.8]   :yaw -90}
    :preview1     {:at [-2.6 0 0.4]  :yaw 28}
    :preview2     {:at [2.6 0 0.4]   :yaw -28}
    :preview-solo {:at [0 0 0.4]     :yaw 20}}

   :blocks
   [(wbox [28 0.7 23] {:base [0 -0.76 -0.5] :mat coral :outline 0.75 :cast-shadow false})
    (wbox [26 0.06 21] {:base [0 -0.06 -0.5] :mat stone :outline false :shadow-plane true})
    (wbox [6.5 0.02 12] {:base [8.8 0.002 -3.2] :mat lawn})

    ; Back cafe pavilion with jumpable roof & signboard
    (wgroup {:at [0 0 -7.2]}
      (wbox [9.2 2.4 5.0] {:base [0 0 0] :mat cream :solid true})
      (wbox [9.5 0.22 5.3] {:base [0 2.22 0] :mat coral :outline 0.55})
      (wbox [9.0 0.08 4.8] {:base [0 2.38 0] :mat teal :outline false :shadow-plane true})
      (wsign {:text "CAFE" :size [3.4 1.3 0.2] :base [0 2.75 2.2]
              :bg (rgb "#262b33") :fg (rgb "#fffaf0") :double-sided true :outline 0.75})
      ; Climbable West stairs (0.40m per step <= 0.44m auto step-up!)
      (for [s (range 6)
            :let [sy (* (+ s 1) 0.40)
                  sz (+ 1.6 (* s -0.68))]]
        (wbox [1.4 sy 0.72] {:base [-5.4 0 sz] :mat stone :solid true :outline 0.5})))

    ; Geometric trees & jumpable cover crates
    (for [tx [7.8 10.6]]
      (wgroup {:at [tx 0 -6.4]}
        (wcyl {:r 0.22 :h 1.2 :sides 10 :base [0 0 0] :mat wood :solid true})
        (wbox [1.5 3.4 1.5] {:base [0 1.1 0] :mat leaf :solid true :blocks-proj false})))
    (wbox [1.2 0.85 1.1] {:base [-6.8 0 1.6] :rot [0 14 0] :mat coral :solid true})
    (wbox [1.1 0.75 1.1] {:base [6.4 0 2.8] :rot [0 -18 0] :mat teal :solid true})]})
\`\`\`

---

## My World Idea
<!-- Describe the stage/diorama you want below (setting, palette, landmarks, stairs/platforms, signs): -->
`;
}
