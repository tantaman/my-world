import type { RosterEntry } from './roster.ts';

/**
 * Four whimsical handcrafted cel-shaded characters:
 *  18. Tinsel Pine  (Christmas Tree)
 *  19. Prop Jet     (Toy Airplane w/ spinning propeller)
 *  20. Clover Steed (Galloping Horse)
 *  21. Sir Swirl    (Goofy Poop Monster)
 */
export const FUN_ROSTER: readonly RosterEntry[] = [
  // ── 18. Tinsel Pine (Christmas Tree) ───────────────────────────────────
  {
    id: 'being/christmas-tree',
    name: 'Tinsel Pine',
    role: 'Festive Brawler',
    gait: 'Waddle',
    color: '#22a855',
    ink: '#09381c',
    blurb: 'Jolly 3-tier evergreen decked in glowing ornaments, a 5-point gold star, and a heavy candy cane.',
    stats: { hp: 265, speed: 4.9, poise: 84, power: 7 },
    moves: { primary: 'Cane Whack', secondary: 'Bauble Toss', dash: 'Sleigh Slide' },
    source: `
(ns workshop.christmas-tree)

(def pine   {:color (rgb "#1fa852") :ink (rgb "#09361a") :shade (rgb "#127538") :rim 0.46})
(def pine2  {:color (rgb "#2bc464") :ink (rgb "#09361a") :shade (rgb "#178a43") :rim 0.50})
(def bark   {:color (rgb "#7a4a24") :ink (rgb "#2b1607") :shade (rgb "#543114")})
(def red    {:color (rgb "#f03238") :ink (rgb "#54090c") :shade (rgb "#bd1c22") :rim 0.55})
(def gold   {:color (rgb "#ffd23f") :ink (rgb "#614203") :metallic 0.62 :emissive (rgb "#ffbb00") :emissive-strength 0.55})
(def cyan   {:color (rgb "#38d9f5") :ink (rgb "#0b4252") :rim 0.60 :emissive (rgb "#1ec8f0") :emissive-strength 0.35})
(def snow   {:color (rgb "#fffaf2") :ink (rgb "#3b475c") :shade (rgb "#dce5f2") :rim 0.35})
(def dark   {:color (rgb "#1f2633") :ink (rgb "#0b0e14")})

(defsound :sound/tree-jingle
  {:duration 0.34
   :layers [{:osc :sine :freq [1180 1560] :curve :exp :env {:a 0.004 :d 0.26 :s 0.0} :gain 0.45}
            {:osc :triangle :freq [1760 2090] :curve :exp :env {:a 0.01 :d 0.22 :s 0.0} :gain 0.32}]})

(defprojectile :proj/bauble-bomb
  {:form (union
           (paint red  (sphere 0.27))
           (paint gold (at [0 0.24 0] (cylinder {:r 0.09 :h 0.12 :round 0.02})))
           (paint gold (at [0 0.0 0] (torus {:major 0.26 :minor 0.04}))))
   :radius 0.30 :speed 16.5 :gravity 3.6 :lifetime 2.6
   :damage 21 :poise-damage 18 :knockback 7.5
   :color (rgb "#ff4248")})

(defability :ability/cane-whack
  {:name "Cane Whack" :verb :melee :style :swing :move-policy :slow :move-speed-mult 0.58
   :cooldown 0.62 :range [0 3.3]
   :stages [{:name :windup :kind :telegraph :duration 0.14
             :on-start (fn [{:keys [self]}]
                         [[:sound/play :sound/tree-jingle {:at (:pos self) :pitch 0.9}]])}
            {:name :hit :kind :active :duration 0.15 :lock-facing true
             :on-start (fn [{:keys [self]}]
                         (let [hit (v+ (:pos self) (vrot-y [0 1.0 1.45] (:yaw self)))]
                           [[:damage/cone {:range 3.35 :angle 118 :amount 26 :poise 26 :knockback 8.5}]
                            [:fx/emit :burst {:at hit :count 11 :color (rgb "#ffd23f")}]
                            [:fx/emit :burst {:at hit :count 7 :color (rgb "#f03238")}]
                            [:fx/emit :shake {:intensity 0.30 :duration 0.14}]
                            [:sound/play :sound/wrench-swing {:at hit :pitch 0.88}]]))}
            {:name :recover :kind :recovery :duration 0.20}]})

(defability :ability/bauble-toss
  {:name "Bauble Toss" :verb :ranged :style :shoot :move-policy :free
   :cooldown 1.22 :range [3.2 18.0]
   :stages [{:name :aim :kind :telegraph :duration 0.13
             :on-start (fn [{:keys [self]}]
                         [[:sound/play :sound/tree-jingle {:at (:pos self) :pitch 1.2}]])}
            {:name :fire :kind :active :duration 0.12
             :on-start (fn [{:keys [self]}]
                         (let [orig (v+ (:pos self) (vrot-y [0 1.35 0.85] (:yaw self)))]
                           [[:projectile/fire :proj/bauble-bomb {:at orig :dir (vrot-y [0 0.10 1] (:yaw self))}]
                            [:fx/emit :burst {:at orig :count 6 :color (rgb "#ffd23f")}]
                            [:sound/play :sound/bolt-toss {:at orig :pitch 1.05}]]))}
            {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/sleigh-slide
  {:name "Sleigh Slide" :verb :dash :style :dodge :move-policy :free :interruptible false
   :cooldown 1.55 :range [0 7.0]
   :stages [{:name :glide :kind :active :duration 0.24 :lock-facing true
             :on-start (fn [{:keys [self]}]
                         [[:action :dash]
                          [:fx/emit :burst {:at (:pos self) :count 10 :color (rgb "#fffaf2")}]
                          [:sound/play :sound/tree-jingle {:at (:pos self) :pitch 1.35}]
                          [:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.1}]])}
            {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/starlight-burst
  {:name "Starlight Burst" :verb :aoe :style :shockwave :move-policy :locked :interruptible false
   :cooldown 3.6 :range [0 6.5]
   :stages [{:name :charge :kind :telegraph :duration 0.36
             :on-start (fn [{:keys [self]}]
                         [[:say "MERRY SMASHMAS!" :duration 2.1]
                          [:fx/emit :telegraph-ring {:at (:pos self) :radius 4.6 :duration 0.36 :color (rgb "#ffd23f")}]
                          [:sound/play :sound/owl-chime {:at (:pos self) :pitch 1.15}]])}
            {:name :boom :kind :active :duration 0.24
             :on-start (fn [{:keys [self]}]
                         [[:damage/sphere {:at (:pos self) :radius 4.8 :amount 38 :poise 48 :knockback 13.0}]
                          [:fx/emit :shockwave {:at (:pos self) :radius 4.8 :color (rgb "#ffd23f")}]
                          [:fx/emit :burst {:at (v+ (:pos self) [0 2.3 0]) :count 18 :color (rgb "#ffd23f")}]
                          [:fx/emit :shake {:intensity 0.55 :duration 0.26}]
                          [:sound/play :sound/heavy-slam {:at (:pos self) :pitch 1.15}]])}
            {:name :recover :kind :recovery :duration 0.26}]})

(defbeing :being/christmas-tree
  {:name "Tinsel Pine"
   :tags #{:fighter :festive :plant}
   :stats {:hp 265 :poise 84 :armor 7 :speed 4.9 :run-mult 1.48 :turn-rate 480 :jump-speed 8.8 :radius 0.72 :mass 72}
   :locomotion {:gait :waddle :stride 1.55 :step-height 0.22 :waddle 1.25}
   :senses {:vision-range 22 :aggro-radius 18}
   :abilities [:ability/cane-whack :ability/bauble-toss :ability/sleigh-slide :ability/starlight-burst]
   :state {:phase 1}
   :body
   (part :torso
     {:role :torso :mass 54
      :form (union
              ; Trunk + festive crimson tree-pot skirt with gold rim
              (paint bark (at [0 0.42 0] (cylinder {:r 0.26 :h 0.44 :round 0.05})))
              (paint red  (at [0 0.34 0] (cylinder {:r 0.48 :h 0.28 :round 0.07})))
              (paint gold (at [0 0.46 0] (torus {:major 0.47 :minor 0.055})))

              ; Three lush stacked pine tiers (cone base at y=0, tip at y=h)
              (paint pine  (at [0 0.50 0] (cone {:r 0.94 :h 0.96})))
              (paint pine2 (at [0 1.02 0] (cone {:r 0.74 :h 0.88})))
              (paint pine  (at [0 1.52 0] (cone {:r 0.52 :h 0.78})))

              ; Garland rings along lower & upper boughs
              (paint snow (at [0 0.56 0] (torus {:major 0.86 :minor 0.058})))
              (paint gold (at [0 1.08 0] (torus {:major 0.67 :minor 0.048})))
              (paint snow (at [0 1.56 0] (torus {:major 0.47 :minor 0.042})))

              ; Shiny colorful ornaments popping cleanly around bottom tier
              (paint red  (at [0 0.74 0.77] (sphere 0.118)))
              (mirror :x (paint gold (at [0.46 0.75 0.62] (sphere 0.112))))
              (mirror :x (paint cyan (at [0.76 0.74 0.16] (sphere 0.112))))
              (mirror :x (paint red  (at [0.58 0.75 -0.52] (sphere 0.115))))
              (paint gold (at [0 0.74 -0.77] (sphere 0.115)))
              (mirror :x (paint cyan (at [0.30 0.93 0.50] (sphere 0.095))))

              ; Middle & upper tier baubles (placed cleanly beside/behind face)
              (mirror :x (paint gold (at [0.57 1.24 0.24] (sphere 0.112))))
              (mirror :x (paint red  (at [0.51 1.26 -0.34] (sphere 0.115))))
              (paint cyan (at [0 1.28 -0.57] (sphere 0.115)))
              (paint red  (at [0 1.74 0.40] (sphere 0.095)))
              (mirror :x (paint cyan (at [0.34 1.74 0.18] (sphere 0.092))))
              (mirror :x (paint gold (at [0.28 1.75 -0.28] (sphere 0.092))))
              (mirror :x (paint red  (at [0.16 1.97 0.21] (sphere 0.078))))

              ; Cheerful glossy face flush on the middle evergreen tier (+Z)
              (mirror :x (at [0.18 1.33 0.45]
                (eye {:r 0.13 :pupil 0.48 :look [0 0.02] :lid 0.12 :lid-color (rgb "#2bc464")})))
              (mirror :x (paint red  (at [0.32 1.22 0.43] (sphere 0.068))))
              (paint dark (at [0 1.19 0.54] (ellipsoid [0.14 0.06 0.055])))
              (paint red  (at [0 1.17 0.57] (ellipsoid [0.08 0.038 0.035]))))}

     ; Glowing 5-point Christmas Star topper facing +Z (springy bounce!)
     (joint :star-top {:at [0 2.34 0] :role :antenna :side :left :phase 0.0}
       (part :ct-star
         {:form (union
                  (paint gold (sphere 0.16))
                  (paint gold (rot [90 0 0]
                                (radial 5 (rot [90 0 0] (cone {:r 0.11 :h 0.36}))))))}))

     ; Right branch arm clutching a red-and-white striped Candy Cane!
     (joint :arm-right {:at [-0.66 1.06 0.10] :role :arm-right :side :right :phase 0.5}
       (part :ct-ar
         {:form (union
                  (paint bark (capsule {:from [0 0 0] :to [-0.26 -0.18 0.18] :r 0.095}))
                  (paint red  (at [-0.28 -0.20 0.20] (sphere 0.13)))
                  ; Giant Candy Cane staff
                  (paint snow (capsule {:from [-0.30 -0.44 0.24] :to [-0.30 0.54 0.34] :r 0.082}))
                  (paint red  (at [-0.30 -0.18 0.27] (torus {:major 0.072 :minor 0.034})))
                  (paint red  (at [-0.30 0.08 0.29]  (torus {:major 0.072 :minor 0.034})))
                  (paint red  (at [-0.30 0.34 0.32]  (torus {:major 0.072 :minor 0.034})))
                  (paint snow (capsule {:from [-0.30 0.54 0.34] :to [-0.30 0.68 0.54] :r 0.082}))
                  (paint red  (capsule {:from [-0.30 0.68 0.54] :to [-0.30 0.48 0.68] :r 0.082})))}))

     ; Left branch arm holding a wrapped gift box!
     (joint :arm-left {:at [0.66 1.06 0.10] :role :arm-left :side :left :phase 0.0}
       (part :ct-al
         {:form (union
                  (paint bark (capsule {:from [0 0 0] :to [0.26 -0.18 0.18] :r 0.095}))
                  (paint red  (at [0.28 -0.20 0.20] (sphere 0.13)))
                  (paint cyan (at [0.32 -0.02 0.26] (box [0.36 0.34 0.36] {:round 0.04})))
                  (paint gold (at [0.32 -0.02 0.26] (box [0.40 0.38 0.10] {:round 0.02})))
                  (paint gold (at [0.32 -0.02 0.26] (box [0.10 0.38 0.40] {:round 0.02})))
                  (paint gold (at [0.32 0.20 0.26]  (sphere 0.09))))}))

     ; Waddling wooden boots tucked under the pot
     (joint :leg-left {:at [0.24 0.26 0] :role :leg :side :left :phase 0.0}
       (part :ct-ll
         {:form (union
                  (paint bark (at [0 -0.12 0.08] (ellipsoid [0.17 0.12 0.25])))
                  (paint snow (at [0 -0.04 0.02] (torus {:major 0.13 :minor 0.04}))))}))
     (joint :leg-right {:at [-0.24 0.26 0] :role :leg :side :right :phase 0.5}
       (part :ct-lr
         {:form (union
                  (paint bark (at [0 -0.12 0.08] (ellipsoid [0.17 0.12 0.25])))
                  (paint snow (at [0 -0.04 0.02] (torus {:major 0.13 :minor 0.04}))))})))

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
             [:say "HOLIDAY OVERDRIVE!" :duration 2.2]
             [:sound/play :sound/tree-jingle {:at (:pos self) :pitch 1.4}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.6 :color (rgb "#ffd23f")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.24 :duration 999}]]
            (and (<= (:dist target) 3.8) (rng/chance 0.14))
            [[:cast :ability/starlight-burst {:target (:pos target)}]]
            (<= (:dist target) 3.1)
            [[:face (:pos target)] [:cast :ability/cane-whack {:target (:pos target)}]]
            (and (>= (:dist target) 4.2) (rng/chance 0.36))
            [[:face (:pos target)] [:cast :ability/bauble-toss {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.24 1.02) :stop-dist 2.3]])))}}
    :on {:stagger (fn [_] [[:say "MY ORNAMENTS!" :duration 1.8]])
         :death   (fn [{:keys [self]}]
                    [[:say "TIMBERRR..." :duration 2.2]
                     [:sound/play :sound/tree-jingle {:at (:pos self) :pitch 0.55}]])}}})
`,
  },

  // ── 19. Prop Jet (Cartoon Toy Airplane) ────────────────────────────────
  {
    id: 'being/aero-ace',
    name: 'Prop Jet',
    role: 'Sky Striker',
    gait: 'Hover',
    color: '#2da6ff',
    ink: '#0a335c',
    blurb: 'Zippy retro stunt plane with a spinning brass propeller, wingtip beacons, and turbo rockets.',
    stats: { hp: 220, speed: 6.4, poise: 62, power: 7 },
    moves: { primary: 'Prop Chop', secondary: 'Toy Rocket', dash: 'Afterburner' },
    source: `
(ns workshop.aero-ace)

(def sky    {:color (rgb "#2da6ff") :ink (rgb "#0a335c") :shade (rgb "#177ad1") :rim 0.58})
(def red    {:color (rgb "#ff3b3b") :ink (rgb "#590b0b") :shade (rgb "#cc1f1f") :rim 0.52})
(def white  {:color (rgb "#f8fbff") :ink (rgb "#2f3d54") :shade (rgb "#cfdbed") :rim 0.40})
(def glass  {:color (rgb "#8cf0ff") :ink (rgb "#124b5c") :metallic 0.35 :rim 0.65})
(def brass  {:color (rgb "#ffd23f") :ink (rgb "#5c4005") :metallic 0.68 :rim 0.55})
(def chrome {:color (rgb "#dbe4f0") :ink (rgb "#283242") :metallic 0.72 :rim 0.52})
(def tire   {:color (rgb "#2a303d") :ink (rgb "#0d1017")})
(def glow   {:color (rgb "#ffe866") :ink (rgb "#5c4500") :emissive (rgb "#ffae00") :emissive-strength 0.72})

(defsound :sound/prop-buzz
  {:duration 0.28
   :layers [{:osc :saw :freq [170 290] :curve :exp :filter {:type :bandpass :freq [620 1200]}
             :env {:a 0.01 :d 0.22 :s 0.0} :gain 0.52}
            {:osc :noise :filter {:type :highpass :freq [900 1800]}
             :env {:a 0.01 :d 0.18 :s 0.0} :gain 0.30}]})

(defprojectile :proj/toy-rocket
  {:form (union
           (paint white (rot [90 0 0] (cylinder {:r 0.13 :h 0.46 :round 0.04})))
           (paint red   (at [0 0 0.20] (rot [90 0 0] (cone {:r 0.14 :h 0.24}))))
           (paint red   (at [0 0.10 -0.18] (box [0.05 0.16 0.14] {:round 0.01})))
           (paint red   (at [0 0 -0.18] (box [0.30 0.05 0.14] {:round 0.01})))
           (paint glow  (at [0 0 -0.28] (sphere 0.12))))
   :radius 0.26 :speed 21.0 :gravity 0.0 :homing 28 :lifetime 2.4
   :damage 20 :poise-damage 16 :knockback 6.5
   :color (rgb "#ff6b35")})

(defability :ability/prop-chop
  {:name "Prop Chop" :verb :melee :style :swing :move-policy :free
   :cooldown 0.50 :range [0 3.2]
   :stages [{:name :rev :kind :telegraph :duration 0.09
             :on-start (fn [{:keys [self]}]
                         [[:sound/play :sound/prop-buzz {:at (:pos self) :pitch 1.25}]])}
            {:name :slash :kind :active :duration 0.14 :lock-facing true
             :on-start (fn [{:keys [self]}]
                         (let [hit (v+ (:pos self) (vrot-y [0 1.05 1.5] (:yaw self)))]
                           [[:damage/cone {:range 3.25 :angle 110 :amount 22 :poise 20 :knockback 6.8}]
                            [:fx/emit :burst {:at hit :count 9 :color (rgb "#8cf0ff")}]
                            [:fx/emit :shake {:intensity 0.24 :duration 0.12}]
                            [:sound/play :sound/dash-whoosh {:at hit :pitch 1.35}]]))}
            {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/toy-rocket
  {:name "Toy Rocket" :verb :ranged :style :shoot :move-policy :free
   :cooldown 1.12 :range [3.5 21.0]
   :stages [{:name :lock :kind :telegraph :duration 0.11}
            {:name :launch :kind :active :duration 0.12
             :on-start (fn [{:keys [self]}]
                         (let [orig (v+ (:pos self) (vrot-y [0 0.95 1.15] (:yaw self)))]
                           [[:projectile/fire :proj/toy-rocket {:at orig :dir (vrot-y [0 0 1] (:yaw self))}]
                            [:fx/emit :smoke {:at orig :count 5}]
                            [:sound/play :sound/prop-buzz {:at orig :pitch 1.45}]]))}
            {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/afterburner
  {:name "Afterburner" :verb :dash :style :dodge :move-policy :free :interruptible false
   :cooldown 1.35 :range [0 9.0]
   :stages [{:name :boost :kind :active :duration 0.26 :lock-facing true
             :on-start (fn [{:keys [self]}]
                         [[:action :dash]
                          [:buff/apply (:id self) {:stat :speed :mult 1.45 :duration 0.9}]
                          [:fx/emit :smoke {:at (:pos self) :count 9}]
                          [:fx/emit :burst {:at (:pos self) :count 8 :color (rgb "#ffe866")}]
                          [:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.5}]])}
            {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/barrel-boom
  {:name "Sonic Boom" :verb :aoe :style :shockwave :move-policy :slow :move-speed-mult 0.5 :interruptible false
   :cooldown 3.4 :range [0 6.5]
   :stages [{:name :spool :kind :telegraph :duration 0.30
             :on-start (fn [{:keys [self]}]
                         [[:say "CLEAR FOR TAKEOFF!" :duration 2.0]
                          [:fx/emit :telegraph-ring {:at (:pos self) :radius 4.6 :duration 0.30 :color (rgb "#2da6ff")}]
                          [:sound/play :sound/prop-buzz {:at (:pos self) :pitch 1.65}]])}
            {:name :boom :kind :active :duration 0.22
             :on-start (fn [{:keys [self]}]
                         [[:damage/sphere {:at (:pos self) :radius 4.8 :amount 34 :poise 40 :knockback 13.5}]
                          [:fx/emit :shockwave {:at (:pos self) :radius 4.8 :color (rgb "#8cf0ff")}]
                          [:fx/emit :smoke {:at (:pos self) :count 14}]
                          [:fx/emit :shake {:intensity 0.52 :duration 0.24}]
                          [:sound/play :sound/heavy-slam {:at (:pos self) :pitch 1.25}]])}
            {:name :recover :kind :recovery :duration 0.22}]})

(defbeing :being/aero-ace
  {:name "Prop Jet"
   :tags #{:fighter :mech :flyer}
   :stats {:hp 220 :poise 62 :armor 5 :speed 6.4 :run-mult 1.52 :turn-rate 560 :jump-speed 10.6 :radius 0.72 :mass 48}
   :locomotion {:gait :hover :stride 2.0 :step-height 0.15 :waddle 0.55}
   :senses {:vision-range 26 :aggro-radius 20}
   :abilities [:ability/prop-chop :ability/toy-rocket :ability/afterburner :ability/barrel-boom]
   :state {:phase 1}
   :body
   (part :torso
     {:role :torso :mass 38
      :form (union
              ; Plump tapered fuselage along Z (+Z nose, -Z tail)
              (paint sky
                (smooth-union 0.14
                  (tapered-capsule {:from [0 0.96 -0.96] :to [0 0.98 0.52] :r1 0.18 :r2 0.44})
                  (at [0 0.98 0.36] (ellipsoid [0.46 0.42 0.58]))))
              ; White racing belly stripe
              (paint white (at [0 0.86 -0.10] (ellipsoid [0.43 0.22 0.76])))
              ; Bold crimson engine nose cowling
              (paint red (at [0 0.98 0.74] (rot [90 0 0] (cylinder {:r 0.40 :h 0.30 :round 0.10}))))
              ; Cute intake grin under cowling
              (paint tire (at [0 0.78 0.85] (ellipsoid [0.19 0.065 0.08])))
              ; Exhaust turbo glow pipes at rear
              (paint glow (at [0 0.95 -1.14] (sphere 0.14)))

              ; Glossy cockpit canopy with cheerful Pixar-Planes eyes facing +Z!
              (paint white (at [0 1.28 0.16] (ellipsoid [0.36 0.28 0.44])))
              (paint glass (at [0 1.33 0.24] (ellipsoid [0.32 0.26 0.36])))
              (mirror :x (at [0.135 1.39 0.56]
                (eye {:r 0.125 :pupil 0.48 :look [0 0.02] :lid 0.10 :lid-tilt -5 :lid-color (rgb "#2da6ff")})))

              ; Tail vertical fin (red rudder) & horizontal stabilizers
              (paint red (at [0 1.38 -0.88] (rot [-16 0 0] (box [0.12 0.62 0.42] {:round 0.045}))))
              (paint sky (at [0 1.04 -0.90] (box [0.98 0.10 0.32] {:round 0.04})))
              (paint red (mirror :x (at [0.46 1.04 -0.90] (box [0.14 0.11 0.33] {:round 0.035}))))

              ; Landing gear struts & cute wheels tucked below
              (mirror :x (paint chrome (capsule {:from [0.24 0.68 0.28] :to [0.34 0.38 0.32] :r 0.045})))
              (mirror :x (paint tire   (at [0.36 0.34 0.32] (rot [0 0 90] (cylinder {:r 0.15 :h 0.11 :round 0.04})))))
              (mirror :x (paint brass  (at [0.38 0.34 0.32] (sphere 0.065)))))}

     ; Continuous spinning 3-blade brass & chrome propeller!
     (joint :prop {:at [0 0.98 0.94] :role :propeller}
       (part :aa-prop
         {:form (union
                  (paint brass  (rot [90 0 0] (cone {:r 0.16 :h 0.28})))
                  (paint chrome (rot [90 0 0]
                                  (radial 3 (at [0 0.04 0.28] (box [0.11 0.045 0.48] {:round 0.02})))))
                  (paint red    (rot [90 0 0]
                                  (radial 3 (at [0 0.04 0.48] (box [0.115 0.05 0.10] {:round 0.02}))))))}))

     ; Broad left & right airplane wings with gentle lively hover flex!
     (joint :wing-left {:at [0.40 0.96 0.20] :role :wing :side :left :phase 0.0}
       (part :aa-wl
         {:form (union
                  (paint sky   (at [0.58 0.02 -0.02] (box [1.14 0.12 0.52] {:round 0.05})))
                  (paint white (at [0.84 0.04 -0.02] (box [0.16 0.13 0.50] {:round 0.03})))
                  (paint red   (at [1.04 0.02 -0.02] (box [0.22 0.125 0.50] {:round 0.045})))
                  (paint glow  (at [1.16 0.02 0.06]  (sphere 0.075))))}))
     (joint :wing-right {:at [-0.40 0.96 0.20] :role :wing :side :right :phase 0.5}
       (part :aa-wr
         {:form (union
                  (paint sky   (at [-0.58 0.02 -0.02] (box [1.14 0.12 0.52] {:round 0.05})))
                  (paint white (at [-0.84 0.04 -0.02] (box [0.16 0.13 0.50] {:round 0.03})))
                  (paint red   (at [-1.04 0.02 -0.02] (box [0.22 0.125 0.50] {:round 0.045})))
                  (paint glow  (at [-1.16 0.02 0.06]  (sphere 0.075))))})))

   :brain
   {:initial :combat :tick-rate 10
    :states
    {:combat
     {:tick
      (fn [{:keys [self state target]}]
        (when (some? target)
          (cond
            (and (= (:phase state) 1) (< (:hp-ratio self) 0.5))
            [[:state/assoc :phase 2]
             [:say "MACH 2 ENGAGED!" :duration 2.2]
             [:sound/play :sound/prop-buzz {:at (:pos self) :pitch 1.7}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.6 :color (rgb "#8cf0ff")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.25 :duration 999}]]
            (and (<= (:dist target) 3.8) (rng/chance 0.14))
            [[:cast :ability/barrel-boom {:target (:pos target)}]]
            (<= (:dist target) 3.0)
            [[:face (:pos target)] [:cast :ability/prop-chop {:target (:pos target)}]]
            (and (>= (:dist target) 4.4) (rng/chance 0.42))
            [[:face (:pos target)] [:cast :ability/toy-rocket {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.28 1.08) :stop-dist 2.4]])))}}
    :on {:stagger (fn [_] [[:say "MAYDAY! MAYDAY!" :duration 1.8]])
         :death   (fn [{:keys [self]}]
                    [[:say "EMERGENCY LANDING..." :duration 2.2]
                     [:sound/play :sound/prop-buzz {:at (:pos self) :pitch 0.48}]])}}})
`,
  },

  // ── 20. Clover Steed (Galloping Horse) ─────────────────────────────────
  {
    id: 'being/clover-horse',
    name: 'Clover Steed',
    role: 'Swift Galloper',
    gait: 'Quadruped',
    color: '#b86832',
    ink: '#3d1d09',
    blurb: 'Proud chestnut pony with a golden flowing mane, turquoise saddle blanket, and thunderous hooves.',
    stats: { hp: 245, speed: 6.5, poise: 74, power: 8 },
    moves: { primary: 'Hoof Kick', secondary: 'Horseshoe', dash: 'Full Gallop' },
    source: `
(ns workshop.clover-horse)

(def coat   {:color (rgb "#bd6b34") :ink (rgb "#3d1d08") :shade (rgb "#8c4a1e") :rim 0.48})
(def mane   {:color (rgb "#f5d073") :ink (rgb "#593e0c") :shade (rgb "#d4a846") :rim 0.44})
(def cream  {:color (rgb "#f7e8cc") :ink (rgb "#4d3a22") :shade (rgb "#dbcaa7")})
(def nose   {:color (rgb "#f0b49e") :ink (rgb "#5c2e20") :shade (rgb "#cf8f78")})
(def hoof   {:color (rgb "#302826") :ink (rgb "#120e0d") :metallic 0.25})
(def saddle {:color (rgb "#1fb5a3") :ink (rgb "#093d37") :shade (rgb "#138577") :rim 0.40})
(def red    {:color (rgb "#e63b3b") :ink (rgb "#520d0d")})
(def gold   {:color (rgb "#ffd23f") :ink (rgb "#5e4004") :metallic 0.72 :rim 0.55})

(defsound :sound/horse-neigh
  {:duration 0.42
   :layers [{:osc :saw :freq [460 720] :curve :exp :filter {:type :bandpass :freq [950 1800]}
             :env {:a 0.02 :d 0.16 :s 0.18} :gain 0.42}
            {:osc :triangle :freq [640 310] :curve :exp
             :env {:a 0.12 :d 0.26 :s 0.0} :gain 0.44}]})

(defprojectile :proj/gold-shoe
  {:form (paint gold
           (subtract
             (torus {:major 0.26 :minor 0.075})
             (at [0 0 -0.24] (box [0.30 0.24 0.24]))))
   :radius 0.29 :speed 19.0 :gravity 1.6 :lifetime 2.4
   :damage 20 :poise-damage 18 :knockback 7.5
   :color (rgb "#ffd23f")})

(defability :ability/hoof-kick
  {:name "Hoof Kick" :verb :melee :style :swing :move-policy :slow :move-speed-mult 0.65
   :cooldown 0.58 :range [0 3.3]
   :stages [{:name :rear :kind :telegraph :duration 0.12
             :on-start (fn [{:keys [self]}]
                         [[:sound/play :sound/horse-neigh {:at (:pos self) :pitch 1.1}]])}
            {:name :kick :kind :active :duration 0.14 :lock-facing true
             :on-start (fn [{:keys [self]}]
                         (let [hit (v+ (:pos self) (vrot-y [0 0.9 1.5] (:yaw self)))]
                           [[:damage/cone {:range 3.35 :angle 105 :amount 27 :poise 30 :knockback 12.0}]
                            [:fx/emit :burst {:at hit :count 10 :color (rgb "#ffd23f")}]
                            [:fx/emit :shake {:intensity 0.34 :duration 0.15}]
                            [:sound/play :sound/pipe-clang {:at hit :pitch 0.78}]]))}
            {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/horseshoe-toss
  {:name "Horseshoe" :verb :ranged :style :shoot :move-policy :free
   :cooldown 1.08 :range [3.2 19.0]
   :stages [{:name :aim :kind :telegraph :duration 0.11}
            {:name :throw :kind :active :duration 0.12
             :on-start (fn [{:keys [self]}]
                         (let [orig (v+ (:pos self) (vrot-y [0 1.45 1.05] (:yaw self)))]
                           [[:projectile/fire :proj/gold-shoe {:at orig :dir (vrot-y [0 0.04 1] (:yaw self))}]
                            [:fx/emit :burst {:at orig :count 5 :color (rgb "#ffd23f")}]
                            [:sound/play :sound/bolt-toss {:at orig :pitch 1.15}]]))}
            {:name :recover :kind :recovery :duration 0.15}]})

(defability :ability/full-gallop
  {:name "Full Gallop" :verb :dash :style :dodge :move-policy :free :interruptible false
   :cooldown 1.25 :range [0 9.0]
   :stages [{:name :sprint :kind :active :duration 0.25 :lock-facing true
             :on-start (fn [{:keys [self]}]
                         [[:action :dash]
                          [:buff/apply (:id self) {:stat :speed :mult 1.48 :duration 1.1}]
                          [:fx/emit :smoke {:at (:pos self) :count 8}]
                          [:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.15}]])}
            {:name :recover :kind :recovery :duration 0.09}]})

(defability :ability/stampede-quake
  {:name "Stampede" :verb :aoe :style :shockwave :move-policy :locked :interruptible false
   :cooldown 3.3 :range [0 6.5]
   :stages [{:name :rear :kind :telegraph :duration 0.34
             :on-start (fn [{:keys [self]}]
                         [[:say "NEIGH! YEE-HAW!" :duration 2.0]
                          [:fx/emit :telegraph-ring {:at (:pos self) :radius 4.7 :duration 0.34 :color (rgb "#f5d073")}]
                          [:sound/play :sound/horse-neigh {:at (:pos self) :pitch 0.92}]])}
            {:name :stomp :kind :active :duration 0.22
             :on-start (fn [{:keys [self]}]
                         [[:damage/sphere {:at (:pos self) :radius 4.9 :amount 38 :poise 52 :knockback 13.5}]
                          [:fx/emit :shockwave {:at (:pos self) :radius 4.9 :color (rgb "#f5d073")}]
                          [:fx/emit :smoke {:at (:pos self) :count 12}]
                          [:fx/emit :shake {:intensity 0.58 :duration 0.26}]
                          [:sound/play :sound/heavy-slam {:at (:pos self) :pitch 0.95}]])}
            {:name :recover :kind :recovery :duration 0.24}]})

(defbeing :being/clover-horse
  {:name "Clover Steed"
   :tags #{:fighter :beast :fast}
   :stats {:hp 245 :poise 74 :armor 6 :speed 6.5 :run-mult 1.54 :turn-rate 520 :jump-speed 10.2 :radius 0.72 :mass 74}
   :locomotion {:gait :quadruped :stride 2.1 :step-height 0.34 :waddle 0.25}
   :senses {:vision-range 24 :aggro-radius 18}
   :abilities [:ability/hoof-kick :ability/horseshoe-toss :ability/full-gallop :ability/stampede-quake]
   :state {:phase 1}
   :body
   (part :torso
     {:role :torso :mass 50
      :form (union
              ; Chunky barrel horse body + proud arched neck
              (paint coat
                (smooth-union 0.16
                  (at [0 0.96 0.0]   (ellipsoid [0.46 0.40 0.76]))
                  (tapered-capsule {:from [0 1.06 0.44] :to [0 1.62 0.70] :r1 0.32 :r2 0.23})))
              ; Soft cream chest tuft
              (paint cream (at [0 0.96 0.66] (ellipsoid [0.24 0.24 0.16])))

              ; Turquoise adventure saddle blanket & gold buckle belt
              (paint saddle (at [0 1.12 -0.02] (box [0.96 0.40 0.64] {:round 0.12})))
              (paint gold   (at [0 1.24 -0.02] (box [0.76 0.12 0.50] {:round 0.05})))
              (paint red    (at [0 0.96 -0.02] (rot [90 0 0] (torus {:major 0.44 :minor 0.042}))))

              ; Flowing sculpted golden-cream mane tufts along the neck crest
              (paint mane
                (smooth-union 0.08
                  (at [0 1.24 0.30] (ellipsoid [0.13 0.16 0.18]))
                  (at [0 1.44 0.40] (ellipsoid [0.13 0.17 0.18]))
                  (at [0 1.62 0.48] (ellipsoid [0.13 0.16 0.18])))))}

     ; Articulated expressive horse head with white blaze, muzzle, red bridle & perky ears!
     (joint :neck {:at [0 1.60 0.68] :role :head}
       (part :ch-head
         {:form (union
                  (paint coat
                    (smooth-union 0.11
                      (at [0 0.18 0.06] (ellipsoid [0.29 0.28 0.30]))
                      (tapered-capsule {:from [0 0.16 0.16] :to [0 0.04 0.54] :r1 0.23 :r2 0.18})))
                  ; Classic white forehead blaze stripe
                  (paint cream (tapered-capsule {:from [0 0.30 0.30] :to [0 0.15 0.54] :r1 0.075 :r2 0.055}))
                  ; Soft warm pink muzzle & cute nostrils
                  (paint nose  (at [0 0.03 0.56] (ellipsoid [0.19 0.16 0.16])))
                  (mirror :x (paint hoof (at [0.085 0.07 0.69] (sphere 0.036))))
                  (paint hoof (at [0 -0.04 0.66] (ellipsoid [0.11 0.032 0.045])))
                  ; Red leather bridle strap + gold bit rings
                  (paint red  (at [0 0.09 0.40] (rot [75 0 0] (torus {:major 0.19 :minor 0.03}))))
                  (mirror :x (paint gold (at [0.20 0.08 0.42] (sphere 0.048))))
                  ; Glossy cartoon eyes facing forward
                  (mirror :x (at [0.19 0.25 0.27]
                    (eye {:r 0.102 :pupil 0.48 :look [0 0.02] :lid 0.14 :lid-color (rgb "#bd6b34")})))
                  ; Cute golden forelock puff between two perky pointed ears!
                  (paint mane (at [0 0.42 0.18] (ellipsoid [0.14 0.12 0.16])))
                  (mirror :x (paint coat (at [0.16 0.38 0.02] (rot [12 0 -14] (cone {:r 0.095 :h 0.28})))))
                  (mirror :x (paint nose (at [0.16 0.39 0.06] (rot [12 0 -14] (cone {:r 0.052 :h 0.20}))))))}))

     ; Bouncy swishing flaxen horse tail!
     (joint :tail {:at [0 1.06 -0.72] :role :antenna :side :right :phase 0.4}
       (part :ch-tail
         {:form (paint mane
                  (smooth-union 0.10
                    (tapered-capsule {:from [0 0 0] :to [0 -0.34 -0.28] :r1 0.12 :r2 0.18})
                    (tapered-capsule {:from [0 -0.34 -0.28] :to [0 -0.60 -0.18] :r1 0.18 :r2 0.08})))}))

     ; 4 galloping legs (front/hind diagonally paired) with cream socks & dark hooves!
     (joint :leg-fl {:at [0.27 0.72 0.44] :role :leg :side :left :phase 0.0}
       (part :ch-fl
         {:form (union
                  (paint coat  (tapered-capsule {:from [0 0 0] :to [0 -0.44 0.02] :r1 0.13 :r2 0.10}))
                  (paint cream (at [0 -0.46 0.02] (cylinder {:r 0.11 :h 0.16 :round 0.03})))
                  (paint hoof  (at [0 -0.58 0.04] (cylinder {:r 0.12 :h 0.13 :round 0.03}))))}))
     (joint :leg-fr {:at [-0.27 0.72 0.44] :role :leg :side :right :phase 0.5}
       (part :ch-fr
         {:form (union
                  (paint coat  (tapered-capsule {:from [0 0 0] :to [0 -0.44 0.02] :r1 0.13 :r2 0.10}))
                  (paint cream (at [0 -0.46 0.02] (cylinder {:r 0.11 :h 0.16 :round 0.03})))
                  (paint hoof  (at [0 -0.58 0.04] (cylinder {:r 0.12 :h 0.13 :round 0.03}))))}))
     (joint :leg-bl {:at [0.27 0.72 -0.44] :role :leg :side :left :phase 0.5}
       (part :ch-bl
         {:form (union
                  (paint coat  (tapered-capsule {:from [0 0 0] :to [0 -0.44 -0.02] :r1 0.14 :r2 0.10}))
                  (paint cream (at [0 -0.46 -0.02] (cylinder {:r 0.11 :h 0.16 :round 0.03})))
                  (paint hoof  (at [0 -0.58 0.01] (cylinder {:r 0.12 :h 0.13 :round 0.03}))))}))
     (joint :leg-br {:at [-0.27 0.72 -0.44] :role :leg :side :right :phase 0.0}
       (part :ch-br
         {:form (union
                  (paint coat  (tapered-capsule {:from [0 0 0] :to [0 -0.44 -0.02] :r1 0.14 :r2 0.10}))
                  (paint cream (at [0 -0.46 -0.02] (cylinder {:r 0.11 :h 0.16 :round 0.03})))
                  (paint hoof  (at [0 -0.58 0.01] (cylinder {:r 0.12 :h 0.13 :round 0.03}))))})))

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
             [:say "WILD STALLION MODE!" :duration 2.2]
             [:sound/play :sound/horse-neigh {:at (:pos self) :pitch 1.25}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.5 :color (rgb "#f5d073")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.28 :duration 999}]]
            (and (<= (:dist target) 3.8) (rng/chance 0.14))
            [[:cast :ability/stampede-quake {:target (:pos target)}]]
            (<= (:dist target) 3.1)
            [[:face (:pos target)] [:cast :ability/hoof-kick {:target (:pos target)}]]
            (and (>= (:dist target) 4.4) (rng/chance 0.36))
            [[:face (:pos target)] [:cast :ability/horseshoe-toss {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.30 1.08) :stop-dist 2.3]])))}}
    :on {:stagger (fn [_] [[:say "WHOA THERE!" :duration 1.8]])
         :death   (fn [{:keys [self]}]
                    [[:say "BACK TO THE BARN..." :duration 2.2]
                     [:sound/play :sound/horse-neigh {:at (:pos self) :pitch 0.58}]])}}})
`,
  },

  // ── 21. Sir Swirl (Goofy Poop Monster) ─────────────────────────────────
  {
    id: 'being/poop-monster',
    name: 'Sir Swirl',
    role: 'Stinky Bruiser',
    gait: 'Waddle',
    color: '#8c5228',
    ink: '#2e1606',
    blurb: 'Jolly 3-tier soft-serve swirl monster with huge googly eyes, buzzing flies, and a roll of TP.',
    stats: { hp: 280, speed: 4.8, poise: 88, power: 8 },
    moves: { primary: 'Splat Smack', secondary: 'Mud Glob', dash: 'Flush Roll' },
    source: `
(ns workshop.poop-monster)

(def choco  {:color (rgb "#8c5228") :ink (rgb "#2b1405") :shade (rgb "#613617") :rim 0.58})
(def gloss  {:color (rgb "#a86838") :ink (rgb "#2b1405") :shade (rgb "#73421e") :rim 0.65})
(def stink  {:color (rgb "#9ae83c") :ink (rgb "#274707") :emissive (rgb "#7ee022") :emissive-strength 0.55})
(def tp     {:color (rgb "#fffdf7") :ink (rgb "#3c4657") :shade (rgb "#dde4f0")})
(def tube   {:color (rgb "#c9a070") :ink (rgb "#4d3519")})
(def pink   {:color (rgb "#ff6996") :ink (rgb "#661430")})
(def dark   {:color (rgb "#211612") :ink (rgb "#0a0604")})
(def wing   {:color (rgb "#c7f5ff") :ink (rgb "#2c5563") :rim 0.55})
(def boot   {:color (rgb "#3bb5a8") :ink (rgb "#0d403b") :shade (rgb "#25857b")})

(defsound :sound/splat-toot
  {:duration 0.36
   :layers [{:osc :saw :freq [115 62] :curve :exp :filter {:type :lowpass :freq [420 150]}
             :env {:a 0.015 :d 0.28 :s 0.05} :gain 0.72}
            {:osc :noise :filter {:type :bandpass :freq [650 240]}
             :env {:a 0.01 :d 0.22 :s 0.0} :gain 0.42}]})

(defprojectile :proj/splat-glob
  {:form (union
           (paint choco (sphere 0.26))
           (paint choco (at [0 0.16 0] (cone {:r 0.17 :h 0.22})))
           (paint stink (at [0.16 0.12 0.10] (sphere 0.09))))
   :radius 0.29 :speed 15.8 :gravity 4.2 :lifetime 2.6
   :damage 22 :poise-damage 20 :knockback 8.0
   :color (rgb "#9ae83c")})

(defability :ability/splat-smack
  {:name "Splat Smack" :verb :melee :style :swing :move-policy :slow :move-speed-mult 0.58
   :cooldown 0.60 :range [0 3.2]
   :stages [{:name :squish :kind :telegraph :duration 0.13
             :on-start (fn [{:keys [self]}]
                         [[:sound/play :sound/bubble-pop {:at (:pos self) :pitch 0.7}]])}
            {:name :splat :kind :active :duration 0.15 :lock-facing true
             :on-start (fn [{:keys [self]}]
                         (let [hit (v+ (:pos self) (vrot-y [0 0.9 1.4] (:yaw self)))]
                           [[:damage/cone {:range 3.25 :angle 120 :amount 27 :poise 28 :knockback 9.2}]
                            [:fx/emit :burst {:at hit :count 10 :color (rgb "#8c5228")}]
                            [:fx/emit :burst {:at hit :count 6 :color (rgb "#9ae83c")}]
                            [:fx/emit :shake {:intensity 0.34 :duration 0.14}]
                            [:sound/play :sound/splat-toot {:at hit :pitch 1.15}]]))}
            {:name :recover :kind :recovery :duration 0.20}]})

(defability :ability/mud-glob
  {:name "Mud Glob" :verb :ranged :style :shoot :move-policy :free
   :cooldown 1.15 :range [3.0 18.0]
   :stages [{:name :scoop :kind :telegraph :duration 0.13}
            {:name :fling :kind :active :duration 0.12
             :on-start (fn [{:keys [self]}]
                         (let [orig (v+ (:pos self) (vrot-y [0 1.15 0.85] (:yaw self)))]
                           [[:projectile/fire :proj/splat-glob {:at orig :dir (vrot-y [0 0.14 1] (:yaw self))}]
                            [:fx/emit :burst {:at orig :count 6 :color (rgb "#9ae83c")}]
                            [:sound/play :sound/spore-pop {:at orig :pitch 0.82}]]))}
            {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/flush-roll
  {:name "Flush Roll" :verb :dash :style :dodge :move-policy :free :interruptible false
   :cooldown 1.45 :range [0 7.5]
   :stages [{:name :roll :kind :active :duration 0.24 :lock-facing true
             :on-start (fn [{:keys [self]}]
                         [[:action :dash]
                          [:fx/emit :smoke {:at (:pos self) :count 8}]
                          [:fx/emit :burst {:at (:pos self) :count 7 :color (rgb "#9ae83c")}]
                          [:sound/play :sound/splat-toot {:at (:pos self) :pitch 1.35}]])}
            {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/stink-cloud
  {:name "Stink Cloud" :verb :aoe :style :shockwave :move-policy :locked :interruptible false
   :cooldown 3.5 :range [0 6.8]
   :stages [{:name :rumble :kind :telegraph :duration 0.38
             :on-start (fn [{:keys [self]}]
                         [[:say "EXCUSE ME!! *PFFFT*" :duration 2.2]
                          [:fx/emit :telegraph-ring {:at (:pos self) :radius 4.9 :duration 0.38 :color (rgb "#9ae83c")}]
                          [:sound/play :sound/heavy-charge {:at (:pos self) :pitch 0.72}]])}
            {:name :blast :kind :active :duration 0.24
             :on-start (fn [{:keys [self]}]
                         [[:damage/sphere {:at (:pos self) :radius 5.1 :amount 40 :poise 52 :knockback 13.8}]
                          [:fx/emit :shockwave {:at (:pos self) :radius 5.1 :color (rgb "#9ae83c")}]
                          [:fx/emit :burst {:at (v+ (:pos self) [0 1.0 0]) :count 18 :color (rgb "#9ae83c")}]
                          [:fx/emit :smoke {:at (:pos self) :count 12}]
                          [:fx/emit :shake {:intensity 0.60 :duration 0.28}]
                          [:sound/play :sound/splat-toot {:at (:pos self) :pitch 0.62}]])}
            {:name :recover :kind :recovery :duration 0.26}]})

(defbeing :being/poop-monster
  {:name "Sir Swirl"
   :tags #{:fighter :slime :stinky}
   :stats {:hp 280 :poise 88 :armor 8 :speed 4.8 :run-mult 1.46 :turn-rate 460 :jump-speed 8.9 :radius 0.74 :mass 76}
   :locomotion {:gait :waddle :stride 1.50 :step-height 0.24 :waddle 1.35}
   :senses {:vision-range 22 :aggro-radius 18}
   :abilities [:ability/splat-smack :ability/mud-glob :ability/flush-roll :ability/stink-cloud]
   :state {:phase 1}
   :body
   (part :torso
     {:role :torso :mass 56
      :form (union
              ; Classic 3-tier soft-serve swirl coils!
              (paint choco
                (smooth-union 0.09
                  ; Base wide swirl coil
                  (at [0 0.50 0] (torus {:major 0.52 :minor 0.27}))
                  (at [0 0.50 0] (ellipsoid [0.68 0.25 0.66]))
                  ; Middle swirl coil
                  (at [0 0.90 0] (torus {:major 0.37 :minor 0.23}))
                  (at [0 0.90 0] (ellipsoid [0.50 0.22 0.48]))
                  ; Upper swirl coil
                  (at [0 1.26 0] (torus {:major 0.21 :minor 0.18}))
                  (at [0 1.26 0] (ellipsoid [0.32 0.17 0.31]))
                  ; Iconic curled soft-serve peak tip!
                  (tapered-capsule {:from [0 1.38 0] :to [0.16 1.74 0.04] :r1 0.20 :r2 0.055})
                  (at [0.14 1.66 0.04] (rot [0 0 -30] (cone {:r 0.12 :h 0.26})))))
              ; Subtle warm glossy shine bump on top-left coil
              (paint gloss (at [-0.28 1.24 0.26] (ellipsoid [0.09 0.06 0.06])))

              ; HUGE goofy wide eyes right on the middle coil (+Z)
              (at [0.21 0.97 0.53]
                (eye {:r 0.175 :pupil 0.44 :look [-0.08 0.04]}))
              (at [-0.21 0.97 0.53]
                (eye {:r 0.175 :pupil 0.44 :look [0.08 -0.02]}))

              ; Cheeky wide grin with white cartoon teeth & pink tongue!
              (paint dark (at [0 0.62 0.72] (ellipsoid [0.28 0.12 0.09])))
              (paint tp   (at [0 0.68 0.76] (box [0.32 0.065 0.06] {:round 0.02})))
              (paint pink (at [0.07 0.54 0.77] (ellipsoid [0.105 0.065 0.06]))))}

     ; Two tiny bouncing buzzing cartoon flies & green stink puffs!
     (joint :fly-left {:at [0.58 1.56 0.08] :role :antenna :side :left :phase 0.0}
       (part :pm-fl
         {:form (union
                  (paint dark  (sphere 0.085))
                  (mirror :x (paint wing (at [0.09 0.06 -0.02] (ellipsoid [0.08 0.04 0.05]))))
                  (paint stink (at [-0.14 -0.14 -0.06] (sphere 0.075))))}))
     (joint :fly-right {:at [-0.54 1.72 -0.04] :role :antenna :side :right :phase 0.5}
       (part :pm-fr
         {:form (union
                  (paint dark  (sphere 0.078))
                  (mirror :x (paint wing (at [0.08 0.06 -0.02] (ellipsoid [0.075 0.038 0.048]))))
                  (paint stink (at [0.16 -0.16 0.04] (sphere 0.085))))}))

     ; Stubby chocolate right arm
     (joint :arm-right {:at [-0.64 0.86 0.10] :role :arm-right :side :right :phase 0.5}
       (part :pm-ar
         {:form (paint choco
                  (smooth-union 0.07
                    (capsule {:from [0 0 0] :to [-0.26 -0.18 0.18] :r 0.115})
                    (at [-0.28 -0.20 0.22] (sphere 0.155))))}))

     ; Left arm triumphantly holding a crisp roll of toilet paper!
     (joint :arm-left {:at [0.64 0.86 0.10] :role :arm-left :side :left :phase 0.0}
       (part :pm-al
         {:form (union
                  (paint choco
                    (smooth-union 0.07
                      (capsule {:from [0 0 0] :to [0.26 -0.18 0.18] :r 0.115})
                      (at [0.28 -0.20 0.22] (sphere 0.155))))
                  (paint tp   (at [0.34 0.04 0.24] (cylinder {:r 0.18 :h 0.28 :round 0.035})))
                  (paint tube (at [0.34 0.05 0.24] (cylinder {:r 0.065 :h 0.295 :round 0.01})))
                  (paint tp   (at [0.51 -0.10 0.28] (box [0.045 0.30 0.22] {:round 0.015}))))}))

     ; Chunky teal rubber boots waddling underneath!
     (joint :leg-left {:at [0.28 0.28 0] :role :leg :side :left :phase 0.0}
       (part :pm-ll
         {:form (paint boot (at [0 -0.12 0.10] (ellipsoid [0.19 0.13 0.27])))}))
     (joint :leg-right {:at [-0.28 0.28 0] :role :leg :side :right :phase 0.5}
       (part :pm-lr
         {:form (paint boot (at [0 -0.12 0.10] (ellipsoid [0.19 0.13 0.27])))})))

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
             [:say "MAXIMUM STINKINESS!" :duration 2.2]
             [:sound/play :sound/splat-toot {:at (:pos self) :pitch 0.72}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.8 :color (rgb "#9ae83c")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.24 :duration 999}]]
            (and (<= (:dist target) 4.0) (rng/chance 0.16))
            [[:cast :ability/stink-cloud {:target (:pos target)}]]
            (<= (:dist target) 3.1)
            [[:face (:pos target)] [:cast :ability/splat-smack {:target (:pos target)}]]
            (and (>= (:dist target) 4.2) (rng/chance 0.38))
            [[:face (:pos target)] [:cast :ability/mud-glob {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.24 1.02) :stop-dist 2.3]])))}}
    :on {:stagger (fn [_] [[:say "SQUISH...!" :duration 1.8]])
         :death   (fn [{:keys [self]}]
                    [[:say "FLUSHED AWAY..." :duration 2.2]
                     [:sound/play :sound/splat-toot {:at (:pos self) :pitch 0.45}]])}}})
`,
  },
];
