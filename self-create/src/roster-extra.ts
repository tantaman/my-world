import type { RosterEntry } from './roster.ts';

/**
 * Expansion wave of 8 original cel-shaded workshop fighters (bringing the total roster to 16).
 * Every fighter defines its signature primary body color first via `(rgb "#...")`,
 * uses local +Z forward, exposes 4 playable abilities, custom projectiles, articulated
 * joints with secondary springs, and a 2-phase AI state machine.
 */
export const EXTRA_ROSTER: readonly RosterEntry[] = [
  // ── 9. Toaster Knight ──────────────────────────────────────────────────
  {
    id: 'being/toaster-knight',
    name: 'Toaster Knight',
    role: 'Breakfast Duelist',
    gait: 'Biped',
    color: '#ff6b81',
    ink: '#5c1424',
    blurb: 'Chivalrous retro two-slot toaster wielding a butter-blade, waffle shield, and spring-loaded toast.',
    stats: { hp: 250, speed: 5.0, poise: 88, power: 7 },
    moves: { primary: 'Butter Cleave', secondary: 'Pop-Up Toast', dash: 'Crumb Charge' },
    source: `
(ns workshop.toaster)

(def coral  {:color (rgb "#ff6b81") :ink (rgb "#5c1424") :shade (rgb "#d9435a") :rim 0.48})
(def chrome {:color (rgb "#eef2f7") :ink (rgb "#334155") :shade (rgb "#c2ccda") :metallic 0.62 :rim 0.58})
(def toast  {:color (rgb "#f5b856") :ink (rgb "#6e3e0b") :shade (rgb "#cf8828")})
(def crust  {:color (rgb "#9c5518") :ink (rgb "#452205") :shade (rgb "#733a0b")})
(def butter {:color (rgb "#fff066") :ink (rgb "#755f06") :shade (rgb "#e6c92e")})
(def coil   {:color (rgb "#ff551a") :ink (rgb "#5e1704") :emissive (rgb "#ff4500") :emissive-strength 0.6})
(def slot-d {:color (rgb "#242936") :ink (rgb "#10131a")})

(defprojectile :proj/hot-toast
  {:form (union
           (paint toast (box [0.46 0.44 0.12] {:round 0.05}))
           (paint butter (at [0 0 0.06] (box [0.20 0.20 0.04] {:round 0.015}))))
   :radius 0.30 :speed 17.5 :gravity 2.2 :lifetime 2.5
   :damage 20 :poise-damage 18 :knockback 6.5
   :color (rgb "#ffcf5c")})

(defability :ability/butter-cleave
  {:name "Butter Cleave" :verb :melee :style :swing
   :move-policy :slow :move-speed-mult 0.55
   :cooldown 0.60 :range [0 3.4]
   :stages
   [{:name :windup :kind :telegraph :duration 0.13
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/wrench-swing {:at (:pos self) :pitch 1.15}]])}
    {:name :slash :kind :active :duration 0.18 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 1.0 1.7] (:yaw self)))]
                   [[:damage/cone {:range 3.4 :angle 120 :amount 28 :poise 30 :knockback 9.0}]
                    [:fx/emit :burst {:at hit :count 8 :color (rgb "#fff066")}]
                    [:sound/play :sound/pipe-clang {:at hit :pitch 1.35 :gain 0.55}]]))}
    {:name :recover :kind :recovery :duration 0.20}]})

(defability :ability/popup-toast
  {:name "Pop-Up Toast" :verb :ranged :style :volley
   :move-policy :slow :move-speed-mult 0.5
   :cooldown 1.65 :range [3.5 18.0]
   :stages
   [{:name :heat :kind :telegraph :duration 0.20
     :on-start (fn [{:keys [self]}]
                 [[:fx/emit :burst {:at (v+ (:pos self) [0 2.0 0]) :count 5 :color (rgb "#ff551a")}]])}
    {:name :pop :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-14 0 14] [-8 8])
                       origin (v+ (:pos self) [0 1.75 0.35])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/hot-toast {:at origin :dir (vnorm (vrot-y [0 0.16 1] (+ (:yaw self) a)))}]))
                     [:sound/play :sound/toaster-ding {:at origin}])))}
    {:name :recover :kind :recovery :duration 0.20}]})

(defability :ability/crumb-charge
  {:name "Crumb Charge" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 1.55 :range [0 4.5]
   :stages
   [{:name :dash :kind :active :duration 0.24 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 0.92}]
                  [:fx/emit :burst {:at (:pos self) :count 6 :color (rgb "#f5b856")}]])}
    {:name :recover :kind :recovery :duration 0.12}]})

(defability :ability/toaster-salute
  {:name "Ding! Salute" :verb :emote :style :taunt
   :move-policy :slow :cooldown 2.0 :range [0 2.0]
   :stages
   [{:name :ding :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "ORDER UP!" :duration 2.1]
                  [:sound/play :sound/toaster-ding {:at (:pos self) :pitch 1.15}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 2.1 0]) :count 9 :color (rgb "#fff066")}]])}]})

(defbeing :being/toaster-knight
  {:name "Toaster Knight"
   :tags #{:fighter :knight :appliance}
   :stats {:hp 250 :poise 88 :armor 11 :speed 5.0 :run-mult 1.38 :turn-rate 360 :jump-speed 7.6 :radius 0.78 :mass 110}
   :locomotion {:gait :biped :stride 2.2 :step-height 0.28 :waddle 0.55}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/butter-cleave :ability/popup-toast :ability/crumb-charge :ability/toaster-salute]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 65
      :form (union
              ; Glossy rounded chrome retro toaster body with base skirt
              (paint chrome
                (smooth-union 0.10
                  (at [0 1.18 0] (taper {:axis :y :from 1.08 :to 0.90} (box [1.14 1.02 0.80] {:round 0.20})))
                  (at [0 0.68 0] (box [1.24 0.18 0.88] {:round 0.06}))))
              ; Coral knight chest stripe & decorative front dial knob
              (paint coral
                (at [0 0.74 0.42] (box [0.96 0.14 0.10] {:round 0.04})))
              (paint coral
                (at [0.42 0.94 0.41] (rot [90 0 0] (cylinder {:r 0.10 :h 0.10 :round 0.025}))))
              ; Side push-down lever slot & coral lever knob
              (paint slot-d
                (at [0.58 1.22 0] (box [0.06 0.44 0.12] {:round 0.02})))
              (paint coral
                (at [0.66 1.08 0] (box [0.16 0.10 0.18] {:round 0.04})))
              ; Two dark recessed toast slots + glowing orange coil bars on top
              (paint slot-d
                (at [0 1.66 0.14] (box [0.84 0.10 0.16] {:round 0.03})))
              (paint slot-d
                (at [0 1.66 -0.14] (box [0.84 0.10 0.16] {:round 0.03})))
              (paint coil
                (at [0 1.68 0.0] (box [0.78 0.06 0.07] {:round 0.02})))
              ; Knight visor recess + heroic coral forehead brow trim
              (paint slot-d
                (at [0 1.24 0.37] (box [0.76 0.30 0.10] {:round 0.08})))
              (paint coral
                (at [0 1.44 0.36] (box [0.88 0.14 0.18] {:round 0.05})))
              ; Brave resolute cartoon eyes inside visor slot
              (mirror :x
                (at [0.20 1.24 0.40]
                  (eye {:r 0.125 :pupil 0.46 :lid 0.28 :lid-tilt 14
                        :sclera (rgb "#fff9e6") :lid-color (rgb "#ff6b81")})))
              ; Tiny grilled chrome knight mustache/mouth vent
              (paint slot-d
                (at [-0.08 0.96 0.41] (box [0.36 0.09 0.06] {:round 0.025}))))}

     ; Springy front & back golden toast slices popping out the top!
     (joint :toast-front {:at [0 1.64 0.14] :role :ear :side :left :phase 0.0}
       (part :tf-p
         {:form (union
                  (paint crust (at [0 0.28 0] (box [0.68 0.56 0.13] {:round 0.06})))
                  (paint toast (at [0 0.28 0] (box [0.58 0.46 0.15] {:round 0.04})))
                  (paint butter (at [0.06 0.32 0.08] (rot [0 0 18] (box [0.22 0.22 0.05] {:round 0.015})))))}))
     (joint :toast-back {:at [0 1.64 -0.14] :role :ear :side :right :phase 0.5}
       (part :tb-p
         {:form (union
                  (paint crust (at [0 0.36 0] (rot [0 0 -6] (box [0.64 0.62 0.12] {:round 0.06}))))
                  (paint toast (at [0 0.36 0] (rot [0 0 -6] (box [0.54 0.52 0.14] {:round 0.04}))))
                  ; Plumed coral knight crest topping the tall toast!
                  (paint coral (at [0 0.72 0] (rot [0 0 12] (ellipsoid [0.16 0.22 0.30])))))}))

     ; Right arm: Chrome pauldron + giant gleaming Butter-Blade broadsword!
     (joint :arm-right {:at [-0.66 1.16 0.04] :role :arm-right :side :right :phase 0.5}
       (part :tk-ar
         {:form (union
                  (paint coral (sphere 0.20))
                  (paint chrome (capsule {:from [0 0 0] :to [-0.14 -0.34 0.22] :r 0.095}))
                  (paint coral (at [-0.16 -0.36 0.26] (sphere 0.13)))
                  ; Butter-knife sword
                  (at [-0.18 -0.30 0.34]
                    (rot [58 0 -10]
                      (union
                        (paint coral (cylinder {:r 0.055 :h 0.34 :round 0.02}))
                        (paint butter (at [0 0.18 0] (box [0.34 0.08 0.12] {:round 0.03})))
                        (paint chrome (at [0 0.68 0] (taper {:axis :y :from 1.0 :to 0.68} (box [0.22 0.96 0.07] {:round 0.03}))))
                        (paint butter (at [0.02 0.84 0.04] (ellipsoid [0.09 0.18 0.04])))))))}))

     ; Left arm: Chrome pauldron + round golden Waffle-Iron Shield!
     (joint :arm-left {:at [0.66 1.16 0.04] :role :arm-left :side :left :phase 0.0}
       (part :tk-al
         {:form (union
                  (paint coral (sphere 0.20))
                  (paint chrome (capsule {:from [0 0 0] :to [0.14 -0.28 0.22] :r 0.095}))
                  (at [0.22 -0.24 0.32]
                    (rot [0 -26 0]
                      (union
                        (paint crust (rot [90 0 0] (cylinder {:r 0.42 :h 0.12 :round 0.04})))
                        (paint toast (rot [90 0 0] (cylinder {:r 0.35 :h 0.14 :round 0.03})))
                        (paint butter (at [0 0 0.08] (box [0.16 0.16 0.05] {:round 0.02})))))))}))

     ; Sturdy armored legs & coral sabatons
     (joint :leg-left {:at [0.30 0.60 0] :role :leg :side :left :phase 0.0}
       (part :tk-ll {:form (union
                             (paint chrome (capsule {:from [0 0 0] :to [0.03 -0.44 0] :r 0.12}))
                             (paint coral (at [0.04 -0.48 0.10] (box [0.28 0.20 0.44] {:round 0.08}))))}))
     (joint :leg-right {:at [-0.30 0.60 0] :role :leg :side :right :phase 0.5}
       (part :tk-lr {:form (union
                             (paint chrome (capsule {:from [0 0 0] :to [-0.03 -0.44 0] :r 0.12}))
                             (paint coral (at [-0.04 -0.48 0.10] (box [0.28 0.20 0.44] {:round 0.08}))))})))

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
             [:say "EXTRA CRISPY!" :duration 2.4]
             [:sound/play :sound/toaster-ding {:at (:pos self) :pitch 0.9}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.6 :color (rgb "#ff6b81")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.25 :duration 999}]]
            (<= (:dist target) 3.4)
            [[:face (:pos target)] [:cast :ability/butter-cleave {:target (:pos target)}]]
            (and (>= (:dist target) 4.6) (rng/chance 0.34))
            [[:face (:pos target)] [:cast :ability/popup-toast {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.3 1.0) :stop-dist 2.3]])))}}
    :on {:stagger (fn [_] [[:say "BURNT CRUMB!" :duration 1.8]])
         :death   (fn [{:keys [self]}] [[:say "UNPLUGGED..." :duration 2.2]
                                        [:sound/play :sound/toaster-ding {:at (:pos self) :pitch 0.65}]])}}})
`,
  },

  // ── 10. Bubblegum Slime ────────────────────────────────────────────────
  {
    id: 'being/bubblegum-slime',
    name: 'Bubblegum Slime',
    role: 'Bouncy Grappler',
    gait: 'Waddle',
    color: '#ff5cc8',
    ink: '#66104c',
    blurb: 'Cheerful glossy pink blob wearing oversized gummy boxing gloves and firing sticky bubbles.',
    stats: { hp: 280, speed: 4.5, poise: 96, power: 8 },
    moves: { primary: 'Gummy Haymaker', secondary: 'Bubble Pop', dash: 'Squish Bounce' },
    source: `
(ns workshop.slime)

(def pink   {:color (rgb "#ff5cc8") :ink (rgb "#66104c") :shade (rgb "#d42b9b") :rim 0.62})
(def gloss  {:color (rgb "#ffb8ea") :ink (rgb "#8c1d68") :shade (rgb "#ff85d8") :rim 0.7})
(def bubble {:color (rgb "#6ef2ff") :ink (rgb "#115e73") :emissive (rgb "#42e3ff") :emissive-strength 0.35})
(def glove  {:color (rgb "#ff2e93") :ink (rgb "#590930") :shade (rgb "#c7166b") :rim 0.55})
(def mouth  {:color (rgb "#540c3c") :ink (rgb "#2b041e")})
(def tongue {:color (rgb "#ff8fc7") :ink (rgb "#66104c")})

(defprojectile :proj/gum-bubble
  {:form (union
           (paint pink (sphere 0.34))
           (paint gloss (at [-0.12 0.14 0.24] (sphere 0.10))))
   :radius 0.36 :speed 14.0 :gravity 4.2 :lifetime 2.8
   :damage 22 :poise-damage 24 :knockback 9.0
   :color (rgb "#ff85d8")})

(defability :ability/gummy-haymaker
  {:name "Gummy Haymaker" :verb :melee :style :slam
   :move-policy :slow :move-speed-mult 0.45
   :cooldown 0.85 :range [0 3.6]
   :stages
   [{:name :windup :kind :telegraph :duration 0.24
     :on-start (fn [{:keys [self]}]
                 (let [aim (v+ (:pos self) (vrot-y [0 0 1.6] (:yaw self)))]
                   [[:sound/play :sound/bubble-pop {:at (:pos self) :pitch 0.72}]
                    [:fx/emit :telegraph-ring {:at aim :radius 2.4 :duration 0.24 :color (rgb "#ff5cc8")}]]))}
    {:name :wallop :kind :active :duration 0.20 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.7 1.6] (:yaw self)))]
                   [[:damage/sphere {:at hit :radius 2.6 :amount 31 :poise 38 :knockback 12.0}]
                    [:fx/emit :shockwave {:at hit :radius 3.2 :color (rgb "#ff5cc8")}]
                    [:fx/emit :burst {:at hit :count 10 :color (rgb "#6ef2ff")}]
                    [:sound/play :sound/bubble-pop {:at hit :pitch 1.05 :gain 0.9}]]))}
    {:name :recover :kind :recovery :duration 0.30}]})

(defability :ability/bubble-pop
  {:name "Bubble Pop" :verb :ranged :style :lob
   :move-policy :free :cooldown 1.7 :range [3.5 16.5]
   :stages
   [{:name :puff :kind :telegraph :duration 0.18}
    {:name :spit :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-20 0 20] [0])
                       origin (v+ (:pos self) [0 1.25 0.55])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/gum-bubble {:at origin :dir (vnorm (vrot-y [0 0.28 1] (+ (:yaw self) a)))}]))
                     [:sound/play :sound/bubble-pop {:at origin :pitch 1.3}])))}
    {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/squish-bounce
  {:name "Squish Bounce" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.45 :range [0 4.5]
   :stages
   [{:name :hop :kind :active :duration 0.26 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/bubble-pop {:at (:pos self) :pitch 1.45}]
                  [:fx/emit :burst {:at (:pos self) :count 7 :color (rgb "#ffb8ea")}]])}
    {:name :recover :kind :recovery :duration 0.14}]})

(defability :ability/slime-taunt
  {:name "Blow a Bubble" :verb :emote :style :taunt
   :move-policy :slow :cooldown 2.0 :range [0 2.0]
   :stages
   [{:name :pop :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "STICKY TIME!" :duration 2.1]
                  [:sound/play :sound/bubble-pop {:at (:pos self) :pitch 1.1}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 1.8 0]) :count 12 :color (rgb "#ff85d8")}]])}]})

(defbeing :being/bubblegum-slime
  {:name "Bubblegum Slime"
   :tags #{:fighter :slime :grappler}
   :stats {:hp 280 :poise 96 :armor 8 :speed 4.5 :run-mult 1.40 :turn-rate 300 :jump-speed 9.2 :radius 0.92 :mass 135}
   :locomotion {:gait :waddle :stride 2.3 :step-height 0.34 :waddle 1.25}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/gummy-haymaker :ability/bubble-pop :ability/squish-bounce :ability/slime-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 80
      :form (union
              ; Plump pear-shaped glossy bubblegum body with melty drip cheeks
              (paint pink
                (smooth-union 0.24
                  (at [0 0.82 0] (ellipsoid [0.84 0.68 0.78]))
                  (at [0 1.42 0] (ellipsoid [0.64 0.56 0.60]))
                  (mirror :x (at [0.58 0.52 0.22] (sphere 0.28)))
                  (at [0 0.48 -0.44] (ellipsoid [0.56 0.32 0.36]))))
              ; Glossy cartoon specular bubbles floating on dome
              (paint gloss (at [-0.30 1.72 0.34] (ellipsoid [0.18 0.12 0.10])))
              (paint gloss (at [-0.46 1.54 0.36] (sphere 0.08)))
              ; Glowing cyan fizz bubbles embedded in flanks
              (paint bubble (at [0.46 1.58 0.28] (sphere 0.12)))
              (paint bubble (at [-0.56 1.02 0.38] (sphere 0.11)))
              (paint bubble (at [0.54 0.88 -0.26] (sphere 0.14)))
              ; Cute asymmetrical goofy cartoon eyes!
              (at [-0.24 1.38 0.52] (eye {:r 0.19 :pupil 0.44 :look [0.10 0.04]}))
              (at [0.22 1.34 0.54]  (eye {:r 0.145 :pupil 0.48 :look [-0.08 0.06]}))
              ; Rosy highlight cheeks
              (paint gloss (mirror :x (at [0.40 1.18 0.59] (ellipsoid [0.11 0.06 0.06]))))
              ; Big cheerful open gummy grin + pink tongue
              (paint mouth  (at [0 1.06 0.68] (ellipsoid [0.27 0.14 0.12])))
              (paint tongue (at [0 0.99 0.74] (ellipsoid [0.16 0.075 0.08]))))}

     ; Bouncy floating bubble-bobble crown on top!
     (joint :bobble {:at [0 1.92 0] :role :antenna :phase 0.0}
       (part :sl-crown
         {:form (union
                  (paint pink (tapered-capsule {:from [0 0 0] :to [0.06 0.28 0] :r1 0.10 :r2 0.06}))
                  (paint bubble (at [0.08 0.42 0] (sphere 0.20)))
                  (paint gloss (at [0.01 0.49 0.14] (sphere 0.06))))}))

     ; Giant squishy gummy boxing-glove arms!
     (joint :arm-left {:at [0.74 1.08 0.08] :role :arm-left :side :left :phase 0.0}
       (part :sl-al
         {:form (union
                  (paint pink (capsule {:from [0 0 0] :to [0.28 -0.18 0.28] :r 0.15}))
                  (paint glove (smooth-union 0.08
                                 (at [0.36 -0.20 0.40] (ellipsoid [0.30 0.28 0.34]))
                                 (at [0.16 -0.06 0.42] (sphere 0.15))))
                  (paint bubble (at [0.24 -0.14 0.22] (rot [48 25 0] (torus {:major 0.18 :minor 0.05})))))}))
     (joint :arm-right {:at [-0.74 1.08 0.08] :role :arm-right :side :right :phase 0.5}
       (part :sl-ar
         {:form (union
                  (paint pink (capsule {:from [0 0 0] :to [-0.28 -0.18 0.28] :r 0.15}))
                  (paint glove (smooth-union 0.08
                                 (at [-0.36 -0.20 0.40] (ellipsoid [0.30 0.28 0.34]))
                                 (at [-0.16 -0.06 0.42] (sphere 0.15))))
                  (paint bubble (at [-0.24 -0.14 0.22] (rot [48 -25 0] (torus {:major 0.18 :minor 0.05})))))}))

     ; Stubby bouncy blob feet
     (joint :leg-left {:at [0.34 0.28 0.06] :role :leg :side :left :phase 0.0}
       (part :sl-ll {:form (paint glove (at [0 -0.12 0.12] (ellipsoid [0.24 0.16 0.32])))}))
     (joint :leg-right {:at [-0.34 0.28 0.06] :role :leg :side :right :phase 0.5}
       (part :sl-lr {:form (paint glove (at [0 -0.12 0.12] (ellipsoid [0.24 0.16 0.32])))})))

   :brain
   {:initial :combat :tick-rate 8
    :states
    {:combat
     {:tick
      (fn [{:keys [self state target]}]
        (when (some? target)
          (cond
            (and (= (:phase state) 1) (< (:hp-ratio self) 0.5))
            [[:state/assoc :phase 2]
             [:say "SUGAR RUSH!!" :duration 2.4]
             [:sound/play :sound/bubble-pop {:at (:pos self) :pitch 0.7}]
             [:fx/emit :shockwave {:at (:pos self) :radius 5.0 :color (rgb "#ff5cc8")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.32 :duration 999}]]
            (<= (:dist target) 3.5)
            [[:face (:pos target)] [:cast :ability/gummy-haymaker {:target (:pos target)}]]
            (and (>= (:dist target) 4.4) (rng/chance 0.34))
            [[:face (:pos target)] [:cast :ability/bubble-pop {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.35 1.0) :stop-dist 2.2]])))}}
    :on {:stagger (fn [_] [[:say "WOBBLE...!" :duration 1.8]])
         :death   (fn [{:keys [self]}] [[:say "POPPED!" :duration 2.2]
                                        [:sound/play :sound/bubble-pop {:at (:pos self) :pitch 0.55}]
                                        [:fx/emit :burst {:at (v+ (:pos self) [0 1.0 0]) :count 16 :color (rgb "#ff85d8")}]])}}})
`,
  },

  // ── 11. Clockwork Owl ──────────────────────────────────────────────────
  {
    id: 'being/clockwork-owl',
    name: 'Clockwork Owl',
    role: 'Precision Sniper',
    gait: 'Hover',
    color: '#5c6bf2',
    ink: '#1a2061',
    blurb: 'Hovering royal-indigo automaton owl crowned with a brass wind-up key that fires razor cogs.',
    stats: { hp: 215, speed: 5.7, poise: 68, power: 8 },
    moves: { primary: 'Talon Swoop', secondary: 'Cog Feather', dash: 'Tick-Tock Blink' },
    source: `
(ns workshop.owl)

(def indigo {:color (rgb "#5c6bf2") :ink (rgb "#1a2061") :shade (rgb "#3b47bd") :rim 0.52})
(def cream  {:color (rgb "#f5f0dc") :ink (rgb "#4d4429") :shade (rgb "#d9cfb0")})
(def brass  {:color (rgb "#f0b429") :ink (rgb "#5c3c04") :shade (rgb "#c48412") :metallic 0.65 :rim 0.55})
(def glow   {:color (rgb "#fff08a") :ink (rgb "#5c4504") :emissive (rgb "#ffdc42") :emissive-strength 0.5})

(defprojectile :proj/brass-cog
  {:form (union
           (paint brass (torus {:major 0.22 :minor 0.065}))
           (paint brass (radial 6 (at [0.27 0 0] (box [0.09 0.08 0.09] {:round 0.02})))))
   :radius 0.30 :speed 22.0 :gravity 0.0 :lifetime 2.3
   :damage 17 :poise-damage 14 :knockback 5.0
   :color (rgb "#f0b429")})

(defability :ability/talon-swoop
  {:name "Talon Swoop" :verb :melee :style :thrust
   :move-policy :slow :move-speed-mult 0.6
   :cooldown 0.55 :range [0 3.3]
   :stages
   [{:name :windup :kind :telegraph :duration 0.11}
    {:name :strike :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 1.2 1.6] (:yaw self)))]
                   [[:damage/cone {:range 3.4 :angle 110 :amount 24 :poise 22 :knockback 7.5}]
                    [:fx/emit :burst {:at hit :count 7 :color (rgb "#f0b429")}]
                    [:sound/play :sound/owl-chime {:at hit :pitch 1.3}]]))}
    {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/cog-feather
  {:name "Cog Feather" :verb :ranged :style :volley
   :move-policy :free :cooldown 1.35 :range [2.5 22.0]
   :stages
   [{:name :aim :kind :telegraph :duration 0.15
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/owl-chime {:at (:pos self) :pitch 1.0 :gain 0.5}]])}
    {:name :fire :kind :active :duration 0.14 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-18 -6 6 18] [-10 0 10])
                       origin (v+ (:pos self) [0 1.55 0.55])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/brass-cog {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
                     [:sound/play :sound/bolt-toss {:at origin :pitch 1.35}])))}
    {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/tick-tock-blink
  {:name "Tick-Tock Blink" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.25 :range [0 5.5]
   :stages
   [{:name :zip :kind :active :duration 0.22 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.35}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 1.4 0]) :count 6 :color (rgb "#7dd3fc")}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/owl-taunt
  {:name "Midnight Hoot" :verb :emote :style :taunt
   :move-policy :slow :cooldown 2.0 :range [0 2.0]
   :stages
   [{:name :hoot :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "HOO-DINI!" :duration 2.1]
                  [:sound/play :sound/owl-chime {:at (:pos self) :pitch 0.9}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 2.2 0]) :count 9 :color (rgb "#fff08a")}]])}]})

(defbeing :being/clockwork-owl
  {:name "Clockwork Owl"
   :tags #{:fighter :clockwork :hover}
   :stats {:hp 215 :poise 68 :armor 7 :speed 5.7 :run-mult 1.44 :turn-rate 480 :jump-speed 8.5 :radius 0.78 :mass 72}
   :locomotion {:gait :hover :stride 2.0 :step-height 0.22 :hover-height 0.55 :waddle 0.4}
   :senses {:vision-range 32 :aggro-radius 30}
   :abilities [:ability/talon-swoop :ability/cog-feather :ability/tick-tock-blink :ability/owl-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 48
      :form (union
              ; Plump ceramic-indigo egg chassis
              (paint indigo
                (smooth-union 0.16
                  (at [0 1.28 0] (ellipsoid [0.68 0.78 0.62]))
                  (at [0 0.64 -0.34] (rot [-32 0 0] (box [0.54 0.12 0.42] {:round 0.05})))))
              ; Cream porcelain clock-face belly disc + brass bezel & clock hands!
              (paint cream  (at [0 0.98 0.54] (rot [90 0 0] (cylinder {:r 0.34 :h 0.22 :round 0.06}))))
              (paint brass  (at [0 0.98 0.63] (rot [90 0 0] (torus {:major 0.33 :minor 0.045}))))
              (paint indigo (at [0 1.07 0.67] (box [0.05 0.18 0.05] {:round 0.015})))
              (paint indigo (at [0.10 0.98 0.67] (box [0.18 0.05 0.05] {:round 0.015})))
              ; Twin brass spectacle rings around luminous amber owl eyes
              (mirror :x
                (paint brass (at [0.27 1.56 0.46] (rot [90 0 0] (torus {:major 0.22 :minor 0.05})))))
              (mirror :x
                (at [0.27 1.56 0.44]
                  (eye {:r 0.19 :pupil 0.44 :lid 0.18 :lid-tilt 16
                        :sclera (rgb "#fff7cc") :lid-color (rgb "#3b47bd")})))
              ; Crisp golden beak
              (paint brass (at [0 1.38 0.62] (rot [108 0 0] (cone {:r 0.14 :h 0.28}))))
              ; Dangling brass clockwork talons tucked beneath
              (mirror :x
                (paint brass
                  (union
                    (at [0.24 0.48 0.10] (capsule {:from [0 0.12 0] :to [0 -0.10 0.08] :r 0.065}))
                    (at [0.24 0.36 0.20] (ellipsoid [0.14 0.07 0.14]))))))}

     ; Springy triangular brass ear tufts!
     (joint :tuft-left {:at [0.40 1.92 0.10] :role :ear :side :left :phase 0.0}
       (part :ow-tl {:form (paint brass (rot [0 0 -28] (cone {:r 0.16 :h 0.42})))}))
     (joint :tuft-right {:at [-0.40 1.92 0.10] :role :ear :side :right :phase 0.5}
       (part :ow-tr {:form (paint brass (rot [0 0 28] (cone {:r 0.16 :h 0.42})))}))

     ; Iconic wind-up brass key bobbing on crown!
     (joint :windup-key {:at [0 2.02 -0.04] :role :antenna :phase 0.2}
       (part :ow-key
         {:form (paint brass
                  (union
                    (cylinder {:r 0.06 :h 0.36 :round 0.02})
                    (mirror :x (at [0.16 0.24 0] (rot [90 0 0] (torus {:major 0.14 :minor 0.048}))))))}))

     ; Wide scalloped indigo & brass clockwork wings!
     (joint :arm-left {:at [0.64 1.36 0] :role :arm-left :side :left :phase 0.0}
       (part :ow-wl
         {:form (union
                  (paint brass (sphere 0.18))
                  (paint indigo
                    (smooth-union 0.08
                      (at [0.36 0.02 -0.02] (rot [0 0 -16] (ellipsoid [0.46 0.24 0.12])))
                      (at [0.58 -0.14 -0.02] (rot [0 0 -30] (ellipsoid [0.32 0.13 0.10])))))
                  (paint glow (at [0.44 0.06 0.09] (ellipsoid [0.24 0.07 0.04]))))}))
     (joint :arm-right {:at [-0.64 1.36 0] :role :arm-right :side :right :phase 0.5}
       (part :ow-wr
         {:form (union
                  (paint brass (sphere 0.18))
                  (paint indigo
                    (smooth-union 0.08
                      (at [-0.36 0.02 -0.02] (rot [0 0 16] (ellipsoid [0.46 0.24 0.12])))
                      (at [-0.58 -0.14 -0.02] (rot [0 0 30] (ellipsoid [0.32 0.13 0.10])))))
                  (paint glow (at [-0.44 0.06 0.09] (ellipsoid [0.24 0.07 0.04]))))})))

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
             [:say "CHIMES OF MIDNIGHT!" :duration 2.4]
             [:sound/play :sound/owl-chime {:at (:pos self) :pitch 0.8}]
             [:fx/emit :shockwave {:at (:pos self) :radius 5.2 :color (rgb "#f0b429")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.28 :duration 999}]]
            (<= (:dist target) 3.1)
            [[:face (:pos target)] [:cast :ability/talon-swoop {:target (:pos target)}]]
            (<= (:dist target) 16.0)
            [[:face (:pos target)]
             (if (rng/chance 0.42)
               [:cast :ability/cog-feather {:target (:pos target)}]
               [:move/strafe (:pos target) :dir (if (= (:phase state) 2) 1 -1) :speed 1.05])]
            :else
            [[:move/toward (:pos target) :speed 1.1 :stop-dist 7.5]])))}}
    :on {:stagger (fn [_] [[:say "WOUND DOWN...!" :duration 1.8]])
         :death   (fn [{:keys [self]}] [[:say "OUT OF TIME..." :duration 2.2]
                                        [:sound/play :sound/owl-chime {:at (:pos self) :pitch 0.52}]])}}})
`,
  },

  // ── 12. Cactus Punk ────────────────────────────────────────────────────
  {
    id: 'being/cactus-punk',
    name: 'Cactus Punk',
    role: 'Spiky Striker',
    gait: 'Biped',
    color: '#1fc87a',
    ink: '#0c4a2d',
    blurb: 'Rebellious saguaro scrapper wearing terracotta-pot shorts and a blooming magenta mohawk.',
    stats: { hp: 235, speed: 5.5, poise: 78, power: 8 },
    moves: { primary: 'Prickly Hook', secondary: 'Needle Volley', dash: 'Tumble Roll' },
    source: `
(ns workshop.cactus)

(def cactus {:color (rgb "#1fc87a") :ink (rgb "#0c4a2d") :shade (rgb "#129156") :rim 0.45})
(def rib    {:color (rgb "#16a662") :ink (rgb "#0c4a2d") :shade (rgb "#0e7544")})
(def pot    {:color (rgb "#d96b38") :ink (rgb "#5e280f") :shade (rgb "#ad4b20")})
(def bloom  {:color (rgb "#ff45a8") :ink (rgb "#630d3c") :shade (rgb "#cc257e") :rim 0.55})
(def spine  {:color (rgb "#fff08a") :ink (rgb "#66550a")})
(def grin   {:color (rgb "#0e3b25") :ink (rgb "#061f13")})

(defprojectile :proj/cactus-needle
  {:form (paint spine (rot [90 0 0] (cone {:r 0.10 :h 0.48})))
   :radius 0.22 :speed 23.0 :gravity 0.4 :lifetime 1.9
   :damage 14 :poise-damage 11 :knockback 4.0
   :color (rgb "#fff08a")})

(defability :ability/prickly-hook
  {:name "Prickly Hook" :verb :melee :style :swing
   :move-policy :slow :move-speed-mult 0.58
   :cooldown 0.48 :range [0 3.2]
   :stages
   [{:name :windup :kind :telegraph :duration 0.10
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/wrench-swing {:at (:pos self) :pitch 1.25}]])}
    {:name :jab :kind :active :duration 0.15 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 1.1 1.6] (:yaw self)))]
                   [[:damage/cone {:range 3.2 :angle 115 :amount 25 :poise 26 :knockback 8.0}]
                    [:fx/emit :burst {:at hit :count 8 :color (rgb "#fff08a")}]]))}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/needle-volley
  {:name "Needle Volley" :verb :ranged :style :volley
   :move-policy :free :cooldown 1.20 :range [3.0 19.0]
   :stages
   [{:name :aim :kind :telegraph :duration 0.12}
    {:name :shoot :kind :active :duration 0.14 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-18 -9 0 9 18] [-11 0 11])
                       origin (v+ (:pos self) [0 1.35 0.45])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/cactus-needle {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
                     [:sound/play :sound/spore-pop {:at origin :pitch 1.45}])))}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/tumble-roll
  {:name "Tumble Roll" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.20 :range [0 4.5]
   :stages
   [{:name :roll :kind :active :duration 0.22 :lock-facing true
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.12}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/cactus-taunt
  {:name "Bloom Flex" :verb :emote :style :taunt
   :move-policy :slow :cooldown 1.9 :range [0 2.0]
   :stages
   [{:name :flex :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "FREE HUGS!" :duration 2.1]
                  [:sound/play :sound/spore-pop {:at (:pos self) :pitch 1.15}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 2.2 0]) :count 10 :color (rgb "#ff45a8")}]])}]})

(defbeing :being/cactus-punk
  {:name "Cactus Punk"
   :tags #{:fighter :nature :punk}
   :stats {:hp 235 :poise 78 :armor 8 :speed 5.5 :run-mult 1.44 :turn-rate 460 :jump-speed 8.4 :radius 0.68 :mass 76}
   :locomotion {:gait :biped :stride 2.15 :step-height 0.27 :waddle 0.45}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/prickly-hook :ability/needle-volley :ability/tumble-roll :ability/cactus-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 48
      :form (union
              ; Tall ribbed cartoon saguaro column torso/head
              (paint cactus
                (smooth-union 0.08
                  (capsule {:from [0 0.85 0] :to [0 1.82 0] :r 0.44})
                  (mirror :x (capsule {:from [0.34 0.90 0] :to [0.30 1.72 0] :r 0.18}))))
              (paint rib
                (mirror :x (capsule {:from [0.22 0.88 -0.28] :to [0.20 1.72 -0.26] :r 0.15})))
              ; Crisp terracotta flowerpot acting as punk shorts!
              (paint pot
                (union
                  (at [0 0.68 0] (taper {:axis :y :from 0.82 :to 1.06} (cylinder {:r 0.48 :h 0.48 :round 0.05})))
                  (at [0 0.92 0] (cylinder {:r 0.55 :h 0.15 :round 0.04}))))
              ; Studded yellow punk spines along cheeks & back
              (mirror :x
                (paint spine
                  (union
                    (at [0.46 1.56 0.14] (rot [0 0 -72] (cone {:r 0.065 :h 0.19})))
                    (at [0.48 1.24 0.12] (rot [0 0 -86] (cone {:r 0.065 :h 0.19})))
                    (at [0.38 1.88 0.0]  (rot [0 0 -42] (cone {:r 0.065 :h 0.19}))))))
              ; Cool half-lidded punk eyes + confident smirk
              (mirror :x
                (at [0.18 1.56 0.38]
                  (eye {:r 0.145 :pupil 0.46 :lid 0.36 :lid-tilt 12
                        :lid-color (rgb "#129156")})))
              (paint grin
                (at [0.02 1.28 0.43] (rot [0 0 9] (capsule {:from [-0.18 0 0] :to [0.20 0.03 0] :r 0.032}))))
              (paint spine
                (at [0.12 1.24 0.45] (rot [180 0 0] (cone {:r 0.045 :h 0.10})))))}

     ; Blooming spiky magenta desert-flower mohawk!
     (joint :mohawk {:at [0 2.18 0] :role :antenna :phase 0.0}
       (part :cp-bloom
         {:form (union
                  (paint bloom
                    (union
                      (at [0 0.16 0.18]  (rot [26 0 0] (tapered-capsule {:from [0 0 0] :to [0 0.36 0] :r1 0.14 :r2 0.04})))
                      (at [0 0.18 0.0]   (tapered-capsule {:from [0 0 0] :to [0 0.44 0] :r1 0.16 :r2 0.045}))
                      (at [0 0.14 -0.18] (rot [-28 0 0] (tapered-capsule {:from [0 0 0] :to [0 0.34 0] :r1 0.14 :r2 0.04})))
                      (mirror :x (at [0.16 0.08 0.04] (rot [0 0 -46] (ellipsoid [0.16 0.09 0.12]))))))
                  (paint spine (at [0 0.14 0.06] (sphere 0.12))))}))

     ; Classic bent-up saguaro boxing arms studded with spines!
     (joint :arm-left {:at [0.46 1.26 0.02] :role :arm-left :side :left :phase 0.0}
       (part :cp-al
         {:form (union
                  (paint cactus
                    (smooth-union 0.09
                      (capsule {:from [0 0 0] :to [0.34 0.0 0.08] :r 0.15})
                      (capsule {:from [0.34 0.0 0.08] :to [0.38 0.44 0.16] :r 0.17})))
                  (paint spine (at [0.54 0.24 0.12] (rot [0 0 -80] (cone {:r 0.06 :h 0.18}))))
                  (paint bloom (at [0.38 0.46 0.16] (rot [12 0 0] (torus {:major 0.16 :minor 0.045})))))}))
     (joint :arm-right {:at [-0.46 1.26 0.02] :role :arm-right :side :right :phase 0.5}
       (part :cp-ar
         {:form (union
                  (paint cactus
                    (smooth-union 0.09
                      (capsule {:from [0 0 0] :to [-0.34 0.0 0.08] :r 0.15})
                      (capsule {:from [-0.34 0.0 0.08] :to [-0.38 0.44 0.16] :r 0.17})))
                  (paint spine (at [-0.54 0.24 0.12] (rot [0 0 80] (cone {:r 0.06 :h 0.18}))))
                  (paint bloom (at [-0.38 0.46 0.16] (rot [12 0 0] (torus {:major 0.16 :minor 0.045})))))}))

     ; Chunky root legs & terracotta boots
     (joint :leg-left {:at [0.22 0.46 0] :role :leg :side :left :phase 0.0}
       (part :cp-ll {:form (union
                             (paint cactus (capsule {:from [0 0 0] :to [0.02 -0.34 0] :r 0.115}))
                             (paint pot (at [0.03 -0.38 0.08] (ellipsoid [0.18 0.12 0.28]))))}))
     (joint :leg-right {:at [-0.22 0.46 0] :role :leg :side :right :phase 0.5}
       (part :cp-lr {:form (union
                             (paint cactus (capsule {:from [0 0 0] :to [-0.02 -0.34 0] :r 0.115}))
                             (paint pot (at [-0.03 -0.38 0.08] (ellipsoid [0.18 0.12 0.28]))))})))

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
             [:say "FULL BLOOM MODE!" :duration 2.4]
             [:sound/play :sound/spore-pop {:at (:pos self) :pitch 0.85}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.6 :color (rgb "#ff45a8")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.28 :duration 999}]]
            (<= (:dist target) 3.1)
            [[:face (:pos target)] [:cast :ability/prickly-hook {:target (:pos target)}]]
            (and (>= (:dist target) 4.0) (rng/chance 0.40))
            [[:face (:pos target)] [:cast :ability/needle-volley {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.32 1.05) :stop-dist 2.2]])))}}
    :on {:stagger (fn [_] [[:say "MY PETALS!" :duration 1.8]])
         :death   (fn [_] [[:say "NEED WATER..." :duration 2.2]])}}})
`,
  },

  // ── 13. Anvil Crab ─────────────────────────────────────────────────────
  {
    id: 'being/anvil-crab',
    name: 'Anvil Crab',
    role: 'Armored Pinch-Tank',
    gait: 'Spider',
    color: '#3b82f6',
    ink: '#122c66',
    blurb: 'Heavy blacksmith-anvil crustacean with hydraulic forge claws and fiery rivet artillery.',
    stats: { hp: 310, speed: 4.1, poise: 108, power: 9 },
    moves: { primary: 'Forge Clamp', secondary: 'Hot Rivet', dash: 'Side Scuttle' },
    source: `
(ns workshop.crab)

(def cobalt {:color (rgb "#3b82f6") :ink (rgb "#122c66") :shade (rgb "#2059ba") :metallic 0.48 :rim 0.52})
(def steel  {:color (rgb "#64748b") :ink (rgb "#1e293b") :shade (rgb "#445266") :metallic 0.62 :rim 0.48})
(def forge  {:color (rgb "#ff6d1f") :ink (rgb "#612104") :emissive (rgb "#ff5500") :emissive-strength 0.55})
(def gold   {:color (rgb "#fbbf24") :ink (rgb "#633f05") :shade (rgb "#d9920d")})

(defprojectile :proj/hot-rivet
  {:form (union
           (paint forge (sphere 0.24))
           (paint steel (at [0 -0.14 0] (cylinder {:r 0.12 :h 0.26 :round 0.03}))))
   :radius 0.28 :speed 16.0 :gravity 5.0 :lifetime 2.5
   :damage 24 :poise-damage 26 :knockback 8.5
   :color (rgb "#ff6d1f")})

(defability :ability/forge-clamp
  {:name "Forge Clamp" :verb :melee :style :slam
   :move-policy :slow :move-speed-mult 0.4
   :cooldown 0.90 :range [0 3.8]
   :stages
   [{:name :windup :kind :telegraph :duration 0.26
     :on-start (fn [{:keys [self]}]
                 (let [aim (v+ (:pos self) (vrot-y [0 0 1.8] (:yaw self)))]
                   [[:sound/play :sound/pipe-clang {:at (:pos self) :pitch 0.78}]
                    [:fx/emit :telegraph-ring {:at aim :radius 2.7 :duration 0.26 :color (rgb "#ff6d1f")}]]))}
    {:name :clamp :kind :active :duration 0.20 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.6 1.8] (:yaw self)))]
                   [[:damage/sphere {:at hit :radius 2.9 :amount 34 :poise 46 :knockback 12.5}]
                    [:fx/emit :shockwave {:at hit :radius 3.4 :color (rgb "#3b82f6")}]
                    [:fx/emit :burst {:at hit :count 10 :color (rgb "#ff6d1f")}]
                    [:sound/play :sound/heavy-slam {:at hit :pitch 1.15 :gain 0.85}]]))}
    {:name :recover :kind :recovery :duration 0.34}]})

(defability :ability/hot-rivet
  {:name "Hot Rivet" :verb :ranged :style :lob
   :move-policy :slow :move-speed-mult 0.55
   :cooldown 2.1 :range [4.0 17.5]
   :stages
   [{:name :heat :kind :telegraph :duration 0.22}
    {:name :launch :kind :active :duration 0.18 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-22 -8 8 22] [-12 12])
                       origin (v+ (:pos self) [0 1.35 0.4])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/hot-rivet {:at origin :dir (vnorm (vrot-y [0 0.34 1] (+ (:yaw self) a)))}]))
                     [:sound/play :sound/pipe-clang {:at origin :pitch 1.2}])))}
    {:name :recover :kind :recovery :duration 0.22}]})

(defability :ability/side-scuttle
  {:name "Side Scuttle" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.65 :range [0 4.5]
   :stages
   [{:name :scuttle :kind :active :duration 0.24 :lock-facing true
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 0.88}]])}
    {:name :recover :kind :recovery :duration 0.12}]})

(defability :ability/crab-taunt
  {:name "Claw Clack" :verb :emote :style :taunt
   :move-policy :slow :cooldown 2.0 :range [0 2.0]
   :stages
   [{:name :clack :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "CLACK CLACK!" :duration 2.0]
                  [:sound/play :sound/pipe-clang {:at (:pos self) :pitch 1.4}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 1.6 0]) :count 8 :color (rgb "#ff6d1f")}]])}]})

(def crab-leg
  (fn [sx sz]
    (paint steel
      (smooth-union 0.06
        (capsule {:from [0 0 0] :to [(* sx 0.44) 0.16 (* sz 0.14)] :r 0.105})
        (tapered-capsule {:from [(* sx 0.44) 0.16 (* sz 0.14)] :to [(* sx 0.62) -0.58 (* sz 0.26)] :r1 0.11 :r2 0.065})))))

(defbeing :being/anvil-crab
  {:name "Anvil Crab"
   :tags #{:fighter :tank :spider}
   :stats {:hp 310 :poise 108 :armor 14 :speed 4.1 :run-mult 1.36 :turn-rate 260 :jump-speed 6.4 :radius 1.15 :mass 210}
   :locomotion {:gait :spider :stride 2.2 :step-height 0.28 :waddle 0.5}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/forge-clamp :ability/hot-rivet :ability/side-scuttle :ability/crab-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 135
      :form (union
              ; Wide cobalt crab under-body + flat blacksmith anvil carapace!
              (paint cobalt
                (smooth-union 0.12
                  (at [0 0.72 0] (ellipsoid [0.88 0.34 0.64]))
                  (at [0 1.02 -0.02] (taper {:axis :y :from 0.78 :to 1.18} (box [1.26 0.46 0.86] {:round 0.12})))))
              ; Heavy steel anvil top plate + pointed left anvil horn + square heel!
              (paint steel
                (smooth-union 0.08
                  (at [0 1.32 -0.02] (box [1.46 0.24 0.90] {:round 0.08}))
                  (at [-0.94 1.32 -0.02] (rot [0 0 90] (cone {:r 0.22 :h 0.62})))
                  (at [0.86 1.32 -0.02] (box [0.34 0.20 0.56] {:round 0.05}))))
              ; Glowing hot forge horseshoe resting on top of the anvil!
              (paint forge
                (subtract
                  (at [0 1.46 0.02] (torus {:major 0.24 :minor 0.065}))
                  (at [0 1.46 0.28] (box [0.34 0.26 0.28]))))
              ; Rivet studs along brow + toothy angry forge jaw!
              (mirror :x (paint gold (at [0.48 1.24 0.44] (sphere 0.07))))
              (paint forge (at [0 0.74 0.63] (box [0.56 0.15 0.14] {:round 0.04})))
              (mirror :x (paint steel (at [0.14 0.79 0.69] (box [0.08 0.08 0.06] {:round 0.02})))))}

     ; Springy twin periscope eyestalks popping off the front brow!
     (joint :eye-left {:at [0.28 1.40 0.36] :role :antenna :side :left :phase 0.0}
       (part :ac-el
         {:form (union
                  (paint cobalt (capsule {:from [0 0 0] :to [0.06 0.28 0.04] :r 0.075}))
                  (at [0.07 0.34 0.06] (eye {:r 0.17 :pupil 0.46 :lid 0.24 :lid-tilt 14
                                              :lid-color (rgb "#2059ba")})))}))
     (joint :eye-right {:at [-0.28 1.40 0.36] :role :antenna :side :right :phase 0.5}
       (part :ac-er
         {:form (union
                  (paint cobalt (capsule {:from [0 0 0] :to [-0.06 0.28 0.04] :r 0.075}))
                  (at [-0.07 0.34 0.06] (eye {:r 0.17 :pupil 0.46 :lid 0.24 :lid-tilt 14
                                              :lid-color (rgb "#2059ba")})))}))

     ; MASSIVE asymmetrical hydraulic forging claw on right arm!
     (joint :arm-right {:at [-0.74 0.84 0.32] :role :arm-right :side :right :phase 0.5}
       (part :ac-ar
         {:form (union
                  (paint gold (sphere 0.18))
                  (paint cobalt (capsule {:from [0 0 0] :to [-0.24 0.08 0.36] :r 0.14}))
                  (paint cobalt
                    (subtract
                      (at [-0.30 0.16 0.66] (rot [0 18 0] (ellipsoid [0.38 0.34 0.46])))
                      (at [-0.14 0.16 0.94] (rot [0 22 0] (box [0.36 0.62 0.46])))))
                  (paint forge (at [-0.46 0.22 0.62] (box [0.12 0.16 0.30] {:round 0.04}))))}))

     ; Snappy forge pincer claw on left arm!
     (joint :arm-left {:at [0.74 0.84 0.32] :role :arm-left :side :left :phase 0.0}
       (part :ac-al
         {:form (union
                  (paint gold (sphere 0.16))
                  (paint cobalt (capsule {:from [0 0 0] :to [0.22 0.06 0.32] :r 0.12}))
                  (paint cobalt
                    (subtract
                      (at [0.28 0.12 0.58] (rot [0 -18 0] (ellipsoid [0.28 0.26 0.36])))
                      (at [0.16 0.12 0.80] (rot [0 -22 0] (box [0.28 0.48 0.36])))))
                  (paint forge (at [0.40 0.16 0.54] (box [0.10 0.12 0.22] {:round 0.03}))))}))

     ; 4 articulated spider-crab legs
     (joint :leg-fl {:at [0.68 0.62 0.24]  :role :leg :side :left  :phase 0.0}
       (part :ac-lfl {:form (crab-leg 1 1)}))
     (joint :leg-bl {:at [0.68 0.62 -0.26] :role :leg :side :left  :phase 0.5}
       (part :ac-lbl {:form (crab-leg 1 -1)}))
     (joint :leg-fr {:at [-0.68 0.62 0.24]  :role :leg :side :right :phase 0.5}
       (part :ac-lfr {:form (crab-leg -1 1)}))
     (joint :leg-br {:at [-0.68 0.62 -0.26] :role :leg :side :right :phase 0.0}
       (part :ac-lbr {:form (crab-leg -1 -1)})))

   :brain
   {:initial :combat :tick-rate 8
    :states
    {:combat
     {:tick
      (fn [{:keys [self state target]}]
        (when (some? target)
          (cond
            (and (= (:phase state) 1) (< (:hp-ratio self) 0.5))
            [[:state/assoc :phase 2]
             [:say "WHITE-HOT SHELL!" :duration 2.5]
             [:sound/play :sound/pipe-clang {:at (:pos self) :pitch 0.7}]
             [:fx/emit :shockwave {:at (:pos self) :radius 5.4 :color (rgb "#ff6d1f")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.32 :duration 999}]]
            (<= (:dist target) 3.7)
            [[:face (:pos target)] [:cast :ability/forge-clamp {:target (:pos target)}]]
            (and (>= (:dist target) 4.6) (rng/chance 0.34))
            [[:face (:pos target)] [:cast :ability/hot-rivet {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.32 1.0) :stop-dist 2.4]])))}}
    :on {:stagger (fn [_] [[:say "DENTED...!" :duration 1.8]])
         :death   (fn [{:keys [self]}] [[:say "QUENCHED!" :duration 2.2]
                                        [:sound/play :sound/heavy-slam {:at (:pos self) :pitch 0.72}]])}}})
`,
  },

  // ── 14. Volt Beetle ────────────────────────────────────────────────────
  {
    id: 'being/volt-beetle',
    name: 'Volt Beetle',
    role: 'Spark Rammer',
    gait: 'Quadruped',
    color: '#9b5cff',
    ink: '#341170',
    blurb: 'Supercharged electric-violet AA-battery rhino beetle with a copper horn and cyan spark coils.',
    stats: { hp: 260, speed: 5.8, poise: 86, power: 8 },
    moves: { primary: 'Horn Ram', secondary: 'Volt Jolt', dash: 'Surge Dash' },
    source: `
(ns workshop.beetle)

(def violet {:color (rgb "#9b5cff") :ink (rgb "#341170") :shade (rgb "#6e2ed9") :rim 0.55})
(def copper {:color (rgb "#eb8238") :ink (rgb "#592806") :shade (rgb "#ba5916") :metallic 0.65 :rim 0.55})
(def spark  {:color (rgb "#42f5ff") :ink (rgb "#095761") :emissive (rgb "#29ecff") :emissive-strength 0.65})
(def dark-v {:color (rgb "#2a1b47") :ink (rgb "#120921")})
(def gold   {:color (rgb "#ffe047") :ink (rgb "#614e05") :metallic 0.6})

(defprojectile :proj/volt-spark
  {:form (union
           (paint spark (sphere 0.21))
           (paint gold (rot [45 45 0] (box [0.34 0.12 0.12] {:round 0.03}))))
   :radius 0.25 :speed 21.0 :gravity 0.0 :lifetime 2.2
   :damage 18 :poise-damage 16 :knockback 5.5
   :color (rgb "#42f5ff")})

(defability :ability/horn-ram
  {:name "Horn Ram" :verb :melee :style :bite
   :move-policy :slow :move-speed-mult 0.6
   :cooldown 0.56 :range [0 3.3]
   :stages
   [{:name :windup :kind :telegraph :duration 0.11}
    {:name :ram :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.85 1.7] (:yaw self)))]
                   [[:damage/cone {:range 3.3 :angle 105 :amount 29 :poise 34 :knockback 11.0}]
                    [:fx/emit :burst {:at hit :count 9 :color (rgb "#42f5ff")}]
                    [:sound/play :sound/electric-zap {:at hit :pitch 0.92}]]))}
    {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/volt-jolt
  {:name "Volt Jolt" :verb :ranged :style :shoot
   :move-policy :free :cooldown 1.35 :range [3.0 19.0]
   :stages
   [{:name :charge :kind :telegraph :duration 0.14}
    {:name :zap :kind :active :duration 0.14 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-14 0 14] [-6 6])
                       origin (v+ (:pos self) [0 1.25 0.85])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/volt-spark {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
                     [:sound/play :sound/electric-zap {:at origin :pitch 1.25}])))}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/surge-dash
  {:name "Surge Dash" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 1.30 :range [0 5.5]
   :stages
   [{:name :surge :kind :active :duration 0.24 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/electric-zap {:at (:pos self) :pitch 1.5 :gain 0.6}]
                  [:fx/emit :burst {:at (:pos self) :count 8 :color (rgb "#42f5ff")}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/beetle-taunt
  {:name "Full Charge!" :verb :emote :style :taunt
   :move-policy :slow :cooldown 1.9 :range [0 2.0]
   :stages
   [{:name :buzz :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "100% JUICE!" :duration 2.1]
                  [:sound/play :sound/electric-zap {:at (:pos self) :pitch 1.35}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 1.6 0]) :count 10 :color (rgb "#42f5ff")}]])}]})

(defbeing :being/volt-beetle
  {:name "Volt Beetle"
   :tags #{:fighter :quadruped :electric}
   :stats {:hp 260 :poise 86 :armor 10 :speed 5.8 :run-mult 1.48 :turn-rate 420 :jump-speed 7.8 :radius 0.92 :mass 125}
   :locomotion {:gait :quadruped :stride 2.5 :step-height 0.28 :waddle 0.4}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/horn-ram :ability/volt-jolt :ability/surge-dash :ability/beetle-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 72
      :form (union
              ; Chunky AA-battery cylindrical beetle carapace tilted slightly forward
              (paint violet
                (at [0 0.96 -0.10] (rot [78 0 0] (cylinder {:r 0.60 :h 1.38 :round 0.22}))))
              ; Copper top battery collar band + raised '+' button terminal on rear!
              (paint copper
                (at [0 1.04 0.34] (rot [78 0 0] (cylinder {:r 0.62 :h 0.34 :round 0.08}))))
              (paint dark-v
                (at [0 0.84 -0.76] (rot [78 0 0] (cylinder {:r 0.52 :h 0.16 :round 0.05}))))
              (paint copper
                (at [0 0.82 -0.88] (rot [78 0 0] (cylinder {:r 0.22 :h 0.14 :round 0.04}))))
              ; Glowing cyan battery charge-level ring bands around abdomen!
              (paint spark (at [0 0.96 -0.02] (rot [78 0 0] (torus {:major 0.59 :minor 0.048}))))
              (paint spark (at [0 0.91 -0.26] (rot [78 0 0] (torus {:major 0.58 :minor 0.048}))))
              (paint spark (at [0 0.86 -0.50] (rot [78 0 0] (torus {:major 0.56 :minor 0.048}))))
              ; Bold glowing gold '+' mark on top of the shell!
              (paint gold (at [0 1.58 0.26] (box [0.28 0.08 0.09] {:round 0.02})))
              (paint gold (at [0 1.58 0.26] (box [0.09 0.08 0.28] {:round 0.02}))))}

     ; Articulated armored rhino-beetle head + big curved golden horn!
     (joint :neck {:at [0 0.98 0.62] :role :head}
       (part :vb-head
         {:role :head :mass 24
          :form (union
                  (paint dark-v (at [0 -0.02 0.16] (ellipsoid [0.46 0.34 0.36])))
                  ; Big sweeping Y-tipped golden copper rhino horn!
                  (paint gold
                    (smooth-union 0.06
                      (tapered-capsule {:from [0 0.08 0.42] :to [0 0.36 0.82] :r1 0.14 :r2 0.09})
                      (tapered-capsule {:from [0 0.36 0.82] :to [0 0.82 0.68] :r1 0.095 :r2 0.055})
                      (mirror :x (at [0.09 0.86 0.66] (rot [0 0 -32] (cone {:r 0.06 :h 0.20}))))))
                  ; Glowing cyan spark tip orb cradled inside the horn fork
                  (paint spark (at [0 0.88 0.66] (sphere 0.085)))
                  ; Fierce determined eyes on head cheeks
                  (mirror :x
                    (at [0.30 0.08 0.32]
                      (eye {:r 0.155 :pupil 0.44 :lid 0.28 :lid-tilt 14
                            :sclera (rgb "#d9fbff") :lid-color (rgb "#9b5cff")}))))}

         ; Twin springy copper spark-coil antennae
         (joint :ant-l {:at [0.28 0.26 0.08] :role :antenna :side :left :phase 0.0}
           (part :vb-al {:form (union
                                 (paint copper (tapered-capsule {:from [0 0 0] :to [0.22 0.36 0.06] :r1 0.05 :r2 0.035}))
                                 (paint spark (at [0.24 0.38 0.06] (sphere 0.09))))}))
         (joint :ant-r {:at [-0.28 0.26 0.08] :role :antenna :side :right :phase 0.5}
           (part :vb-ar {:form (union
                                 (paint copper (tapered-capsule {:from [0 0 0] :to [-0.22 0.36 0.06] :r1 0.05 :r2 0.035}))
                                 (paint spark (at [-0.24 0.38 0.06] (sphere 0.09))))}))))

     ; 4 sturdy quadruped beetle legs with copper knees
     (joint :leg-fl {:at [0.46 0.56 0.36] :role :leg :side :left :phase 0.0}
       (part :vb-fl {:form (union
                             (paint copper (sphere 0.14))
                             (paint dark-v (tapered-capsule {:from [0 0 0] :to [0.16 -0.46 0.08] :r1 0.12 :r2 0.09}))
                             (paint violet (at [0.18 -0.48 0.14] (ellipsoid [0.15 0.10 0.22]))))}))
     (joint :leg-fr {:at [-0.46 0.56 0.36] :role :leg :side :right :phase 0.5}
       (part :vb-fr {:form (union
                             (paint copper (sphere 0.14))
                             (paint dark-v (tapered-capsule {:from [0 0 0] :to [-0.16 -0.46 0.08] :r1 0.12 :r2 0.09}))
                             (paint violet (at [-0.18 -0.48 0.14] (ellipsoid [0.15 0.10 0.22]))))}))
     (joint :leg-bl {:at [0.46 0.52 -0.38] :role :leg :side :left :phase 0.5}
       (part :vb-bl {:form (union
                             (paint copper (sphere 0.14))
                             (paint dark-v (tapered-capsule {:from [0 0 0] :to [0.18 -0.42 -0.06] :r1 0.13 :r2 0.09}))
                             (paint violet (at [0.20 -0.44 0.0] (ellipsoid [0.15 0.10 0.22]))))}))
     (joint :leg-br {:at [-0.46 0.52 -0.38] :role :leg :side :right :phase 0.0}
       (part :vb-br {:form (union
                             (paint copper (sphere 0.14))
                             (paint dark-v (tapered-capsule {:from [0 0 0] :to [-0.18 -0.42 -0.06] :r1 0.13 :r2 0.09}))
                             (paint violet (at [-0.20 -0.44 0.0] (ellipsoid [0.15 0.10 0.22]))))})))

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
             [:say "OVERCLOCKED!" :duration 2.4]
             [:sound/play :sound/electric-zap {:at (:pos self) :pitch 0.72}]
             [:fx/emit :shockwave {:at (:pos self) :radius 5.0 :color (rgb "#42f5ff")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.32 :duration 999}]]
            (<= (:dist target) 3.2)
            [[:face (:pos target)] [:cast :ability/horn-ram {:target (:pos target)}]]
            (and (>= (:dist target) 4.4) (rng/chance 0.36))
            [[:face (:pos target)] [:cast :ability/volt-jolt {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.38 1.08) :stop-dist 2.1]])))}}
    :on {:stagger (fn [_] [[:say "LOW BATTERY!" :duration 1.8]])
         :death   (fn [{:keys [self]}] [[:say "0% CHARGE..." :duration 2.2]
                                        [:sound/play :sound/electric-zap {:at (:pos self) :pitch 0.5}]])}}})
`,
  },

  // ── 15. Gumball Mech ───────────────────────────────────────────────────
  {
    id: 'being/gumball-mech',
    name: 'Gumball Mech',
    role: 'Candy Artillery',
    gait: 'Tread',
    color: '#e63973',
    ink: '#590d28',
    blurb: 'Vintage cherry-rose gumball dispenser tank loaded with rainbow jawbreakers and dual chutes.',
    stats: { hp: 270, speed: 4.4, poise: 92, power: 8 },
    moves: { primary: 'Chute Bash', secondary: 'Jawbreaker Volley', dash: 'Coin Turbo' },
    source: `
(ns workshop.gumball)

(def cherry {:color (rgb "#e63973") :ink (rgb "#590d28") :shade (rgb "#b81f53") :rim 0.52})
(def dome   {:color (rgb "#e3f5ff") :ink (rgb "#3a6b8c") :shade (rgb "#b8e1f7") :rim 0.75})
(def chrome {:color (rgb "#e8eef5") :ink (rgb "#364152") :shade (rgb "#bcc6d4") :metallic 0.65})
(def tread  {:color (rgb "#2b3040") :ink (rgb "#11131a")})
(def gb-yel {:color (rgb "#ffe033") :ink (rgb "#6e5a05")})
(def gb-cyn {:color (rgb "#3be3ff") :ink (rgb "#095769")})
(def gb-lim {:color (rgb "#7cf03c") :ink (rgb "#1d570a")})
(def gb-org {:color (rgb "#ff8826") :ink (rgb "#662d04")})
(def gb-pur {:color (rgb "#c06eff") :ink (rgb "#471470")})

(defprojectile :proj/jawbreaker
  {:form (union
           (paint gb-cyn (sphere 0.28))
           (paint cherry (at [0.14 0.14 0.14] (sphere 0.11)))
           (paint gb-yel (at [-0.14 -0.10 0.16] (sphere 0.10))))
   :radius 0.30 :speed 16.5 :gravity 3.6 :lifetime 2.7
   :damage 21 :poise-damage 22 :knockback 8.0
   :color (rgb "#3be3ff")})

(defability :ability/chute-bash
  {:name "Chute Bash" :verb :melee :style :swing
   :move-policy :slow :move-speed-mult 0.5
   :cooldown 0.65 :range [0 3.3]
   :stages
   [{:name :windup :kind :telegraph :duration 0.14}
    {:name :bash :kind :active :duration 0.18 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 1.0 1.6] (:yaw self)))]
                   [[:damage/cone {:range 3.3 :angle 120 :amount 27 :poise 32 :knockback 9.5}]
                    [:fx/emit :burst {:at hit :count 9 :color (rgb "#ffe033")}]
                    [:sound/play :sound/pipe-clang {:at hit :pitch 1.15 :gain 0.7}]]))}
    {:name :recover :kind :recovery :duration 0.22}]})

(defability :ability/jawbreaker-volley
  {:name "Jawbreaker Volley" :verb :ranged :style :volley
   :move-policy :slow :move-speed-mult 0.55
   :cooldown 1.65 :range [3.5 18.5]
   :stages
   [{:name :crank :kind :telegraph :duration 0.18
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/toaster-ding {:at (:pos self) :pitch 1.45 :gain 0.45}]])}
    {:name :fire :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-22 -11 0 11 22] [-12 0 12])
                       origin (v+ (:pos self) [0 1.25 0.55])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/jawbreaker {:at origin :dir (vnorm (vrot-y [0 0.22 1] (+ (:yaw self) a)))}]))
                     [:sound/play :sound/bubble-pop {:at origin :pitch 1.2}])))}
    {:name :recover :kind :recovery :duration 0.22}]})

(defability :ability/coin-turbo
  {:name "Coin Turbo" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 1.55 :range [0 5.0]
   :stages
   [{:name :roll :kind :active :duration 0.26 :lock-facing true
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.02}]])}
    {:name :recover :kind :recovery :duration 0.12}]})

(defability :ability/gumball-taunt
  {:name "Insert Quarter" :verb :emote :style :taunt
   :move-policy :slow :cooldown 2.0 :range [0 2.0]
   :stages
   [{:name :jingle :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "FREE REFILL!" :duration 2.1]
                  [:sound/play :sound/toaster-ding {:at (:pos self) :pitch 1.35}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 2.1 0]) :count 12 :color (rgb "#3be3ff")}]])}]})

(defbeing :being/gumball-mech
  {:name "Gumball Mech"
   :tags #{:fighter :mech :tread}
   :stats {:hp 270 :poise 92 :armor 11 :speed 4.4 :run-mult 1.40 :turn-rate 280 :jump-speed 6.5 :radius 0.90 :mass 155}
   :locomotion {:gait :tread :stride 2.0 :step-height 0.18 :waddle 0.3}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/chute-bash :ability/jawbreaker-volley :ability/coin-turbo :ability/gumball-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 95
      :form (union
              ; Chunky tank-tread base platform (twin dark tracks + cherry fender)
              (paint cherry (at [0 0.44 0] (taper {:axis :y :from 1.08 :to 0.92} (box [1.22 0.36 1.04] {:round 0.10}))))
              (mirror :x
                (paint tread (at [0.56 0.24 0] (box [0.28 0.38 1.08] {:round 0.14}))))
              (mirror :x
                (paint chrome
                  (union
                    (at [0.70 0.24 0.32] (rot [0 0 90] (cylinder {:r 0.11 :h 0.06})))
                    (at [0.70 0.24 -0.32] (rot [0 0 90] (cylinder {:r 0.11 :h 0.06}))))))
              ; Classic flared cherry gumball dispenser pedestal torso
              (paint cherry
                (at [0 0.98 0] (taper {:axis :y :from 1.18 :to 0.78} (cylinder {:r 0.56 :h 0.80 :round 0.08}))))
              ; Chrome collar ring + front coin-mechanism dispenser plate!
              (paint chrome (at [0 1.38 0] (cylinder {:r 0.48 :h 0.12 :round 0.04})))
              (paint chrome (at [0 0.94 0.48] (box [0.54 0.48 0.16] {:round 0.07})))
              ; Chrome twist-handle crank on belly + coin-chute door smile
              (paint cherry (at [0 1.04 0.58] (box [0.34 0.09 0.07] {:round 0.03})))
              (paint tread  (at [0 0.80 0.56] (box [0.32 0.14 0.06] {:round 0.04})))
              ; Glossy sky-glass globe head packed with giant colorful popping gumballs!
              (paint dome   (at [0 1.94 0] (sphere 0.62)))
              (paint gb-yel (at [-0.30 2.08 0.32] (sphere 0.22)))
              (paint gb-cyn (at [0.34 2.06 0.30]  (sphere 0.21)))
              (paint gb-lim (at [0.02 2.24 0.26]  (sphere 0.21)))
              (paint gb-org (at [-0.36 1.78 0.28] (sphere 0.20)))
              (paint gb-pur (at [0.38 1.76 0.26]  (sphere 0.20)))
              (paint cherry (at [0.0 2.12 -0.38]  (sphere 0.24)))
              (paint gb-yel (at [0.40 1.94 -0.26] (sphere 0.22)))
              (paint gb-lim (at [-0.40 1.96 -0.26] (sphere 0.22)))
              ; Cherry dome lid cap + chrome finial knob
              (paint cherry (at [0 2.52 0] (cylinder {:r 0.34 :h 0.14 :round 0.05})))
              (paint chrome (at [0 2.66 0] (sphere 0.12)))
              ; Big cheerful cartoon eyes mounted right on the front of the globe!
              (mirror :x
                (at [0.22 1.88 0.54]
                  (eye {:r 0.175 :pupil 0.46 :look [0.0 0.02]}))))}

     ; Springy side chrome coin-crank wheel ears!
     (joint :crank-l {:at [0.60 1.94 0] :role :ear :side :left :phase 0.0}
       (part :gb-el {:form (paint chrome (rot [0 0 90] (torus {:major 0.16 :minor 0.045})))}))
     (joint :crank-r {:at [-0.60 1.94 0] :role :ear :side :right :phase 0.5}
       (part :gb-er {:form (paint chrome (rot [0 0 90] (torus {:major 0.16 :minor 0.045})))}))

     ; Dual candy-chute cannon arms with colorful jawbreaker muzzles!
     (joint :arm-left {:at [0.58 1.08 0.06] :role :arm-left :side :left :phase 0.0}
       (part :gb-al
         {:form (union
                  (paint chrome (sphere 0.18))
                  (paint cherry (at [0.16 -0.04 0.26] (rot [80 12 0] (cylinder {:r 0.19 :h 0.54 :round 0.05}))))
                  (paint chrome (at [0.21 -0.08 0.52] (rot [80 12 0] (torus {:major 0.19 :minor 0.05}))))
                  (paint gb-cyn (at [0.22 -0.09 0.56] (sphere 0.14))))}))
     (joint :arm-right {:at [-0.58 1.08 0.06] :role :arm-right :side :right :phase 0.5}
       (part :gb-ar
         {:form (union
                  (paint chrome (sphere 0.18))
                  (paint cherry (at [-0.16 -0.04 0.26] (rot [80 -12 0] (cylinder {:r 0.19 :h 0.54 :round 0.05}))))
                  (paint chrome (at [-0.21 -0.08 0.52] (rot [80 -12 0] (torus {:major 0.19 :minor 0.05}))))
                  (paint gb-yel (at [-0.22 -0.09 0.56] (sphere 0.14))))})))

   :brain
   {:initial :combat :tick-rate 8
    :states
    {:combat
     {:tick
      (fn [{:keys [self state target]}]
        (when (some? target)
          (cond
            (and (= (:phase state) 1) (< (:hp-ratio self) 0.5))
            [[:state/assoc :phase 2]
             [:say "JACKPOT DISPENSE!" :duration 2.4]
             [:sound/play :sound/toaster-ding {:at (:pos self) :pitch 1.05}]
             [:fx/emit :shockwave {:at (:pos self) :radius 5.0 :color (rgb "#e63973")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.28 :duration 999}]]
            (<= (:dist target) 3.2)
            [[:face (:pos target)] [:cast :ability/chute-bash {:target (:pos target)}]]
            (and (>= (:dist target) 4.0) (rng/chance 0.42))
            [[:face (:pos target)] [:cast :ability/jawbreaker-volley {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.32 1.0) :stop-dist 4.8]])))}}
    :on {:stagger (fn [_] [[:say "COIN JAMMED!" :duration 1.8]])
         :death   (fn [{:keys [self]}] [[:say "SOLD OUT..." :duration 2.2]
                                        [:fx/emit :burst {:at (v+ (:pos self) [0 1.8 0]) :count 15 :color (rgb "#ffe033")}]])}}})
`,
  },

  // ── 16. Boombox Ape ────────────────────────────────────────────────────
  {
    id: 'being/boombox-ape',
    name: 'Boombox Ape',
    role: 'Sonic Heavyweight',
    gait: 'Waddle',
    color: '#e89d1c',
    ink: '#4d2f04',
    blurb: 'Retro cassette-deck gorilla with golden woofer shoulders, glowing EQ belly, and bass shockwaves.',
    stats: { hp: 315, speed: 3.9, poise: 105, power: 9 },
    moves: { primary: 'Bass Drop', secondary: 'Sonic Ring', dash: 'Amp Stomp' },
    source: `
(ns workshop.boombox)

(def gold   {:color (rgb "#e89d1c") :ink (rgb "#4d2f04") :shade (rgb "#bd7708") :metallic 0.62 :rim 0.55})
(def slate  {:color (rgb "#3a455e") :ink (rgb "#141926") :shade (rgb "#242c3d") :rim 0.45})
(def chrome {:color (rgb "#dde4f0") :ink (rgb "#2c3547") :shade (rgb "#adb8cc") :metallic 0.68})
(def eq-cyn {:color (rgb "#2cf2ff") :ink (rgb "#09515c") :emissive (rgb "#24ebff") :emissive-strength 0.65})
(def eq-pnk {:color (rgb "#ff459c") :ink (rgb "#5c0b32") :emissive (rgb "#ff3392") :emissive-strength 0.65})
(def cone-d {:color (rgb "#1c2230") :ink (rgb "#0a0d14")})

(defprojectile :proj/sonic-ring
  {:form (paint eq-cyn (rot [90 0 0] (torus {:major 0.34 :minor 0.08})))
   :radius 0.38 :speed 17.5 :gravity 0.0 :lifetime 2.3
   :damage 21 :poise-damage 24 :knockback 9.5
   :color (rgb "#2cf2ff")})

(defability :ability/bass-drop
  {:name "Bass Drop" :verb :aoe :style :slam
   :move-policy :locked :cooldown 2.4 :range [0 4.5]
   :stages
   [{:name :charge :kind :telegraph :duration 0.46
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 4.4 3.6)
                       aim (v+ (:pos self) (vrot-y [0 0 1.4] (:yaw self)))]
                   [[:sound/play :sound/heavy-charge {:at (:pos self) :pitch 1.15}]
                    [:fx/emit :telegraph-ring {:at aim :radius r :duration 0.46 :color (rgb "#e89d1c")}]]))}
    {:name :drop :kind :active :duration 0.24 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 4.4 3.6)
                       hit (v+ (:pos self) (vrot-y [0 0 1.4] (:yaw self)))]
                   [[:damage/sphere {:at hit :radius r :amount 34 :poise 48 :knockback 13.5}]
                    [:fx/emit :shockwave {:at hit :radius (+ r 0.8) :color (rgb "#2cf2ff")}]
                    [:fx/emit :burst {:at hit :count 12 :color (rgb "#ff459c")}]
                    [:fx/emit :shake {:intensity 0.72 :duration 0.30}]
                    [:sound/play :sound/bass-drop {:at hit}]]))}
    {:name :recover :kind :recovery :duration 0.46}]})

(defability :ability/sonic-ring
  {:name "Sonic Ring" :verb :ranged :style :volley
   :move-policy :slow :move-speed-mult 0.5
   :cooldown 1.95 :range [3.5 19.0]
   :stages
   [{:name :spinup :kind :telegraph :duration 0.20}
    {:name :blast :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-18 0 18] [-9 9])
                       origin (v+ (:pos self) [0 1.35 0.55])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/sonic-ring {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
                     [:sound/play :sound/bass-drop {:at origin :pitch 1.45 :gain 0.65}])))}
    {:name :recover :kind :recovery :duration 0.24}]})

(defability :ability/amp-stomp
  {:name "Amp Stomp" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 1.85 :range [0 5.0]
   :stages
   [{:name :stomp :kind :active :duration 0.26 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/bass-drop {:at (:pos self) :pitch 1.6 :gain 0.5}]
                  [:fx/emit :burst {:at (:pos self) :count 8 :color (rgb "#e89d1c")}]])}
    {:name :recover :kind :recovery :duration 0.14}]})

(defability :ability/boombox-taunt
  {:name "Turn It Up!" :verb :emote :style :roar
   :move-policy :locked :cooldown 2.2 :range [0 2.0]
   :stages
   [{:name :blast :kind :active :duration 0.60
     :on-start (fn [{:keys [self]}]
                 [[:say "CRANK TO 11!!" :duration 2.3]
                  [:sound/play :sound/bass-drop {:at (:pos self) :pitch 0.9}]
                  [:fx/emit :shockwave {:at (:pos self) :radius 3.8 :color (rgb "#ff459c")}]])}]})

(defbeing :being/boombox-ape
  {:name "Boombox Ape"
   :tags #{:fighter :boss :sonic}
   :stats {:hp 315 :poise 105 :armor 12 :speed 3.9 :run-mult 1.35 :turn-rate 210 :jump-speed 6.8 :radius 1.18 :mass 220}
   :locomotion {:gait :waddle :stride 2.6 :step-height 0.30 :waddle 1.05}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/bass-drop :ability/sonic-ring :ability/amp-stomp :ability/boombox-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 145
      :form (union
              ; Broad gorilla-shaped retro boombox chassis!
              (paint slate
                (at [0 1.24 0] (taper {:axis :y :from 0.86 :to 1.12} (box [1.58 1.08 0.86] {:round 0.16}))))
              ; Iconic overhead chrome boombox carry-handle crown!
              (paint chrome
                (union
                  (at [0 2.08 -0.02] (box [1.20 0.13 0.14] {:round 0.05}))
                  (mirror :x (at [0.54 1.90 -0.02] (box [0.13 0.36 0.14] {:round 0.04})))))
              ; Twin giant golden woofer speaker rings flanking the chest!
              (mirror :x
                (union
                  (paint gold   (at [0.52 1.22 0.43] (rot [90 0 0] (torus {:major 0.31 :minor 0.06}))))
                  (paint cone-d (at [0.52 1.22 0.41] (rot [90 0 0] (cylinder {:r 0.28 :h 0.08}))))
                  (paint gold   (at [0.52 1.22 0.45] (sphere 0.11)))))
              ; Center cassette deck window + glowing cyan/pink EQ bars!
              (paint cone-d (at [0 1.08 0.43] (box [0.44 0.34 0.08] {:round 0.03})))
              (paint eq-cyn (at [-0.11 1.04 0.47] (box [0.08 0.22 0.05] {:round 0.02})))
              (paint eq-pnk (at [0.0   1.07 0.47] (box [0.08 0.28 0.05] {:round 0.02})))
              (paint eq-cyn (at [0.11  1.01 0.47] (box [0.08 0.16 0.05] {:round 0.02})))
              ; Fierce ape brow block mounted inside the handle arch with glowing shades/eyes!
              (paint slate (at [0 1.66 0.18] (box [0.68 0.40 0.50] {:round 0.12})))
              (paint gold  (at [0 1.82 0.26] (box [0.74 0.10 0.42] {:round 0.04})))
              (mirror :x
                (at [0.16 1.66 0.43]
                  (eye {:r 0.13 :pupil 0.46 :lid 0.34 :lid-tilt 18
                        :sclera (rgb "#d6feff") :lid-color (rgb "#e89d1c")})))
              ; Top-deck gold tuner knobs
              (mirror :x (paint gold (at [0.36 1.80 0.24] (cylinder {:r 0.08 :h 0.10 :round 0.02})))))}

     ; Springy telescoping radio antenna!
     (joint :antenna {:at [0.68 1.76 -0.22] :role :antenna :phase 0.0}
       (part :bbx-ant
         {:form (union
                  (paint chrome (rot [0 0 -16] (tapered-capsule {:from [0 0 0] :to [0 0.56 0] :r1 0.045 :r2 0.025})))
                  (paint eq-pnk (at [0.16 0.56 0] (sphere 0.085))))}))

     ; Huge heavy gorilla knuckle-dragger speaker arms (right holds gold mic-mace!)
     (joint :arm-right {:at [-0.94 1.32 0.04] :role :arm-right :side :right :phase 0.5}
       (part :bbx-ar
         {:form (union
                  (paint gold (sphere 0.26))
                  (paint slate (smooth-union 0.10
                                 (tapered-capsule {:from [0 0 0] :to [-0.14 -0.82 0.14] :r1 0.24 :r2 0.30})
                                 (at [-0.16 -0.88 0.18] (box [0.46 0.36 0.46] {:round 0.12}))))
                  (paint chrome (at [-0.16 -0.88 0.40] (box [0.32 0.12 0.08] {:round 0.03}))))}))
     (joint :arm-left {:at [0.94 1.32 0.04] :role :arm-left :side :left :phase 0.0}
       (part :bbx-al
         {:form (union
                  (paint gold (sphere 0.26))
                  (paint slate (smooth-union 0.10
                                 (tapered-capsule {:from [0 0 0] :to [0.14 -0.82 0.14] :r1 0.24 :r2 0.30})
                                 (at [0.16 -0.88 0.18] (box [0.46 0.36 0.46] {:round 0.12}))))
                  (paint chrome (at [0.16 -0.88 0.40] (box [0.32 0.12 0.08] {:round 0.03}))))}))

     ; Short sturdy gorilla stomp legs with gold foot-caps
     (joint :leg-left {:at [0.42 0.66 0] :role :leg :side :left :phase 0.0}
       (part :bbx-ll {:form (union
                              (paint slate (tapered-capsule {:from [0 0 0] :to [0.06 -0.44 0.04] :r1 0.22 :r2 0.24}))
                              (paint gold  (at [0.08 -0.48 0.10] (box [0.38 0.20 0.48] {:round 0.08}))))}))
     (joint :leg-right {:at [-0.42 0.66 0] :role :leg :side :right :phase 0.5}
       (part :bbx-lr {:form (union
                              (paint slate (tapered-capsule {:from [0 0 0] :to [-0.06 -0.44 0.04] :r1 0.22 :r2 0.24}))
                              (paint gold  (at [-0.08 -0.48 0.10] (box [0.38 0.20 0.48] {:round 0.08}))))})))

   :brain
   {:initial :combat :tick-rate 8
    :states
    {:combat
     {:tick
      (fn [{:keys [self state target]}]
        (when (some? target)
          (cond
            (and (= (:phase state) 1) (< (:hp-ratio self) 0.5))
            [[:state/assoc :phase 2]
             [:say "BASS BOOST ENGAGED!" :duration 2.6]
             [:sound/play :sound/bass-drop {:at (:pos self) :pitch 0.72}]
             [:fx/emit :shockwave {:at (:pos self) :radius 6.0 :color (rgb "#ff459c")}]
             [:fx/emit :burst {:at (v+ (:pos self) [0 1.8 0]) :count 14 :color (rgb "#2cf2ff")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.32 :duration 999}]]
            (<= (:dist target) 4.2)
            [[:face (:pos target)] [:cast :ability/bass-drop {:target (:pos target)}]]
            (and (>= (:dist target) 4.8) (rng/chance 0.36))
            [[:face (:pos target)] [:cast :ability/sonic-ring {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.34 1.0) :stop-dist 2.6]])))}}
    :on {:stagger (fn [_] [[:say "TAPE SKIPPED!" :duration 1.9]])
         :death   (fn [{:keys [self]}] [[:say "SIDE B OVER..." :duration 2.4]
                                        [:sound/play :sound/bass-drop {:at (:pos self) :pitch 0.52}]])}}})
`,
  },
];
