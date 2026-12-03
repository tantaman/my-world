import type { RosterEntry } from './roster.ts';

/**
 * Six original lead workshop fighters (Row 1, slots 1–6), completing a 100%
 * original 16-fighter roster with balanced gaits and distinct cel-shaded palettes.
 */
export const WAVE1_ROSTER: readonly RosterEntry[] = [
  // ── 1. Sprocket Frog ───────────────────────────────────────────────────
  {
    id: 'being/sprocket-frog',
    name: 'Sprocket Frog',
    role: 'Agile Brawler',
    gait: 'Biped',
    color: '#7ee830',
    ink: '#1a4d09',
    blurb: 'Bouncy lime workshop frog sporting aviator goggles and a trusty heavy-duty plunger lance.',
    stats: { hp: 225, speed: 6.2, poise: 74, power: 7 },
    moves: { primary: 'Plunger Smack', secondary: 'Lily Disc', dash: 'Lily Hop' },
    source: `
(ns workshop.frog)

(def lime   {:color (rgb "#7ee830") :ink (rgb "#1a4d09") :shade (rgb "#52b814") :rim 0.48})
(def belly  {:color (rgb "#eef786") :ink (rgb "#4c590c") :shade (rgb "#cdd955")})
(def goggle {:color (rgb "#3be3ff") :ink (rgb "#0b4e61") :emissive (rgb "#24d4f5") :emissive-strength 0.30})
(def brass  {:color (rgb "#f2a922") :ink (rgb "#5c3904") :metallic 0.55})
(def red    {:color (rgb "#f23d3d") :ink (rgb "#5c0d0d") :shade (rgb "#c22121") :rim 0.45})
(def wood   {:color (rgb "#d49557") :ink (rgb "#523110") :shade (rgb "#a86d34")})
(def tongue {:color (rgb "#ff69a8") :ink (rgb "#661237") :shade (rgb "#d94382")})
(def mouth  {:color (rgb "#1c4a0d") :ink (rgb "#0d2405")})

(defprojectile :proj/lily-disc
  {:form (union
           (paint lime (subtract
                         (cylinder {:r 0.30 :h 0.08 :round 0.025})
                         (at [0 0 0.24] (rot [0 45 0] (box [0.18 0.20 0.18])))))
           (paint tongue (at [0 0.06 -0.04] (sphere 0.09))))
   :radius 0.28 :speed 19.5 :gravity 0.8 :lifetime 2.3
   :damage 18 :poise-damage 15 :knockback 5.5
   :color (rgb "#a2ff54")})

(defability :ability/plunger-smack
  {:name "Plunger Smack" :verb :melee :style :swing
   :move-policy :slow :move-speed-mult 0.58
   :cooldown 0.46 :range [0 3.2]
   :stages
   [{:name :windup :kind :telegraph :duration 0.09
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/wrench-swing {:at (:pos self) :pitch 1.12}]])}
    {:name :strike :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.9 1.55] (:yaw self)))]
                   [[:damage/cone {:range 3.3 :angle 120 :amount 28 :poise 34 :knockback 8.5}]
                    [:fx/emit :burst {:at hit :count 8 :color (rgb "#a2ff54")}]
                    [:sound/play :sound/bubble-pop {:at hit :pitch 0.95 :gain 0.7}]]))}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/lily-disc
  {:name "Lily Disc" :verb :ranged :style :shoot
   :move-policy :free :cooldown 0.85 :range [0 18.0]
   :stages
   [{:name :aim :kind :telegraph :duration 0.08}
    {:name :toss :kind :active :duration 0.12
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-10 10] [0])
                       origin (v+ (:pos self) [0 1.05 0.55])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/lily-disc {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
                     [:sound/play :sound/bolt-toss {:at origin :pitch 1.08}])))}
    {:name :recover :kind :recovery :duration 0.12}]})

(defability :ability/lily-hop
  {:name "Lily Hop" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.15 :range [0 4.5]
   :stages
   [{:name :hop :kind :active :duration 0.22 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/frog-croak {:at (:pos self) :pitch 1.35 :gain 0.6}]
                  [:fx/emit :burst {:at (:pos self) :count 6 :color (rgb "#eef786")}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/frog-taunt
  {:name "Ribbit Rally" :verb :emote :style :taunt
   :move-policy :slow :cooldown 1.8 :range [0 2.0]
   :stages
   [{:name :croak :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "RIBBIT & ROLL!" :duration 2.1]
                  [:sound/play :sound/frog-croak {:at (:pos self)}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 1.7 0]) :count 9 :color (rgb "#7ee830")}]])}]})

(defbeing :being/sprocket-frog
  {:name "Sprocket Frog"
   :tags #{:fighter :amphibian :agile}
   :stats {:hp 225 :poise 74 :armor 6 :speed 6.2 :run-mult 1.46 :turn-rate 540 :jump-speed 9.4 :radius 0.62 :mass 56}
   :locomotion {:gait :biped :stride 2.15 :step-height 0.30 :waddle 0.45}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/plunger-smack :ability/lily-disc :ability/lily-hop :ability/frog-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 26
      :form (union
              ; Plump round frog torso + bright lemon-cream belly patch
              (paint lime (at [0 0.78 0] (ellipsoid [0.46 0.42 0.40])))
              (paint belly (at [0 0.74 0.18] (ellipsoid [0.34 0.30 0.27])))
              ; Utility red tool-belt buckle around waist
              (paint brass (at [0 0.56 0] (torus {:major 0.40 :minor 0.045})))
              (paint red   (at [0 0.56 0.41] (box [0.16 0.13 0.08] {:round 0.03}))))}

     ; Big joyful frog head with twin eye-bumps, pilot goggles & playful tongue!
     (joint :neck {:at [0 1.12 0.02] :role :head}
       (part :head
         {:role :head :mass 16
          :form (union
                  (paint lime
                    (smooth-union 0.12
                      (at [0 0.24 0.04] (ellipsoid [0.56 0.34 0.46]))
                      (mirror :x (at [0.28 0.54 0.12] (sphere 0.22)))))
                  ; Big bright frog eyes perched atop the head mounds!
                  (mirror :x
                    (at [0.28 0.56 0.24]
                      (eye {:r 0.165 :pupil 0.46 :look [-0.04 0.02]})))
                  ; Retro brass & cyan pilot goggles strap band + forehead lenses
                  (paint red (at [0 0.38 -0.06] (rot [12 0 0] (torus {:major 0.48 :minor 0.055}))))
                  (paint brass (mirror :x (at [0.28 0.56 0.23] (rot [90 0 0] (torus {:major 0.18 :minor 0.036})))))
                  ; Wide happy frog grin + rosy cheek blush + sticking-out pink tongue!
                  (paint mouth  (at [0 0.16 0.44] (ellipsoid [0.36 0.085 0.09])))
                  (paint tongue (at [0.18 0.11 0.50] (rot [18 0 -18] (ellipsoid [0.11 0.085 0.11]))))
                  (paint goggle (at [0 0.46 -0.26] (box [0.26 0.14 0.09] {:round 0.04}))))}

         ; Springy frog scarf-tails / helmet flap on back of head
         (joint :scarf-l {:at [0.16 0.30 -0.40] :role :ear :side :left :phase 0.0}
           (part :sf-sl {:form (paint red (rot [-24 18 0] (tapered-capsule {:from [0 0 0] :to [0.12 0.10 -0.34] :r1 0.09 :r2 0.04})))}))
         (joint :scarf-r {:at [-0.16 0.30 -0.40] :role :ear :side :right :phase 0.5}
           (part :sf-sr {:form (paint red (rot [-18 -20 0] (tapered-capsule {:from [0 0 0] :to [-0.14 0.06 -0.30] :r1 0.085 :r2 0.038})))}))))

     ; Right arm clutching a bold red rubber Plunger Lance!
     (joint :arm-right {:at [-0.42 0.94 0.04] :role :arm-right :side :right :phase 0.5}
       (part :sf-ar
         {:form (union
                  (paint lime
                    (smooth-union 0.07
                      (capsule {:from [0 0 0] :to [-0.20 -0.24 0.18] :r 0.105})
                      (at [-0.22 -0.26 0.22] (sphere 0.135))))
                  (at [-0.26 -0.14 0.24]
                    (rot [18 0 32]
                      (union
                        (paint wood (cylinder {:r 0.052 :h 0.92 :round 0.02}))
                        (paint brass (at [0 0.44 0] (cylinder {:r 0.085 :h 0.09 :round 0.02})))
                        (paint red
                          (subtract
                            (at [0 0.58 0] (sphere 0.25))
                            (at [0 0.78 0] (box [0.62 0.34 0.62]))))
                        (paint red (at [0 0.61 0] (torus {:major 0.24 :minor 0.048})))))))}))

     ; Left arm with webbed lime fist + brass wristband
     (joint :arm-left {:at [0.42 0.94 0.04] :role :arm-left :side :left :phase 0.0}
       (part :sf-al
         {:form (union
                  (paint lime
                    (smooth-union 0.07
                      (capsule {:from [0 0 0] :to [0.22 -0.22 0.14] :r 0.105})
                      (at [0.24 -0.24 0.18] (sphere 0.14))))
                  (paint brass (at [0.16 -0.16 0.11] (rot [45 0 -38] (torus {:major 0.12 :minor 0.035})))))}))

     ; Springy frog legs & oversized bright-red workshop rain-boots!
     (joint :leg-left {:at [0.24 0.46 0] :role :leg :side :left :phase 0.0}
       (part :sf-ll
         {:form (union
                  (paint lime (tapered-capsule {:from [0 0 0] :to [0.06 -0.30 0.02] :r1 0.15 :r2 0.11}))
                  (paint red  (at [0.07 -0.36 0.11] (ellipsoid [0.19 0.13 0.28]))))}))
     (joint :leg-right {:at [-0.24 0.46 0] :role :leg :side :right :phase 0.5}
       (part :sf-lr
         {:form (union
                  (paint lime (tapered-capsule {:from [0 0 0] :to [-0.06 -0.30 0.02] :r1 0.15 :r2 0.11}))
                  (paint red  (at [-0.07 -0.36 0.11] (ellipsoid [0.19 0.13 0.28]))))})))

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
             [:say "TURBO HOP MODE!" :duration 2.3]
             [:sound/play :sound/frog-croak {:at (:pos self) :pitch 1.25}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.4 :color (rgb "#7ee830")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.26 :duration 999}]]
            (<= (:dist target) 3.1)
            [[:face (:pos target)] [:cast :ability/plunger-smack {:target (:pos target)}]]
            (and (>= (:dist target) 4.2) (rng/chance 0.38))
            [[:face (:pos target)] [:cast :ability/lily-disc {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.32 1.06) :stop-dist 2.2]])))}}
    :on {:stagger (fn [_] [[:say "CROAK...!" :duration 1.8]])
         :death   (fn [{:keys [self]}] [[:say "BACK TO THE POND..." :duration 2.2]
                                        [:sound/play :sound/frog-croak {:at (:pos self) :pitch 0.65}]])}}})
`,
  },

  // ── 2. Magma Kettle ────────────────────────────────────────────────────
  {
    id: 'being/magma-kettle',
    name: 'Magma Kettle',
    role: 'Heavy Juggernaut',
    gait: 'Waddle',
    color: '#f03824',
    ink: '#540d06',
    blurb: 'Hot-headed crimson whistling tea-kettle titan packing lava shockwaves and boiling arcs.',
    stats: { hp: 320, speed: 3.6, poise: 100, power: 9 },
    moves: { primary: 'Boil Slam', secondary: 'Scald Volley', dash: 'Steam Surge' },
    source: `
(ns workshop.kettle)

(def red    {:color (rgb "#f03824") :ink (rgb "#540d06") :shade (rgb "#bd1f10") :rim 0.55})
(def chrome {:color (rgb "#e6ecf5") :ink (rgb "#2f394a") :shade (rgb "#b8c3d4") :metallic 0.68 :rim 0.55})
(def iron   {:color (rgb "#313645") :ink (rgb "#12151c") :shade (rgb "#1f232e") :metallic 0.45})
(def brass  {:color (rgb "#f5b82e") :ink (rgb "#5e3e05") :metallic 0.62})
(def magma  {:color (rgb "#ffcf24") :ink (rgb "#663600") :emissive (rgb "#ff8800") :emissive-strength 0.68})

(defprojectile :proj/scald-drop
  {:form (union
           (paint magma (sphere 0.25))
           (paint red (at [0 0.16 0] (cone {:r 0.16 :h 0.24}))))
   :radius 0.28 :speed 15.0 :gravity 4.6 :lifetime 2.7
   :damage 22 :poise-damage 22 :knockback 8.0
   :color (rgb "#ff9d1c")})

(defability :ability/boil-slam
  {:name "Boil Slam" :verb :aoe :style :slam
   :move-policy :locked :cooldown 2.3 :range [0 4.6]
   :stages
   [{:name :heat :kind :telegraph :duration 0.52
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 4.4 3.5)
                       aim (v+ (:pos self) (vrot-y [0 0 1.6] (:yaw self)))]
                   [[:sound/play :sound/heavy-charge {:at (:pos self)}]
                    [:fx/emit :telegraph-ring {:at aim :radius r :duration 0.52 :color (rgb "#f03824")}]]))}
    {:name :slam :kind :active :duration 0.26 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 4.4 3.5)
                       hit (v+ (:pos self) (vrot-y [0 0 1.6] (:yaw self)))]
                   [[:damage/sphere {:at hit :radius r :amount 35 :poise 48 :knockback 13.5}]
                    [:fx/emit :shockwave {:at hit :radius (+ r 0.7) :color (rgb "#ffcf24")}]
                    [:fx/emit :smoke {:at (v+ (:pos self) [0 2.3 0]) :count 6}]
                    [:fx/emit :shake {:intensity 0.72 :duration 0.30}]
                    [:sound/play :sound/heavy-slam {:at hit}]]))}
    {:name :recover :kind :recovery :duration 0.50}]})

(defability :ability/scald-volley
  {:name "Scald Volley" :verb :ranged :style :lob
   :move-policy :locked :cooldown 3.4 :range [4.0 17.5]
   :stages
   [{:name :puff :kind :telegraph :duration 0.32
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/kettle-whistle {:at (:pos self) :gain 0.5}]])}
    {:name :pour :kind :active :duration 0.22 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-24 -12 0 12 24] [-14 0 14])
                       origin (v+ (:pos self) [0 1.35 0.75])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/scald-drop {:at origin :dir (vnorm (vrot-y [0 0.34 1] (+ (:yaw self) a)))}]))
                     [:sound/play :sound/heavy-slam {:at origin :pitch 1.5 :gain 0.55}])))}
    {:name :recover :kind :recovery :duration 0.34}]})

(defability :ability/steam-surge
  {:name "Steam Surge" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 2.1 :range [0 5.0]
   :stages
   [{:name :surge :kind :active :duration 0.26 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/kettle-whistle {:at (:pos self) :pitch 1.25 :gain 0.55}]
                  [:fx/emit :smoke {:at (:pos self) :count 6}]])}
    {:name :recover :kind :recovery :duration 0.14}]})

(defability :ability/kettle-taunt
  {:name "Whistle Roar" :verb :emote :style :roar
   :move-policy :locked :cooldown 2.2 :range [0 2.0]
   :stages
   [{:name :whistle :kind :active :duration 0.65
     :on-start (fn [{:keys [self]}]
                 [[:say "AT FULL BOIL!" :duration 2.3]
                  [:sound/play :sound/kettle-whistle {:at (:pos self)}]
                  [:fx/emit :smoke {:at (v+ (:pos self) [0 2.2 0]) :count 8}]])}]})

(defbeing :being/magma-kettle
  {:name "Magma Kettle"
   :tags #{:fighter :boss :kettle}
   :stats {:hp 320 :poise 100 :armor 12 :speed 3.6 :run-mult 1.34 :turn-rate 190 :jump-speed 6.0 :radius 1.18 :mass 225}
   :locomotion {:gait :waddle :stride 2.6 :step-height 0.28 :waddle 1.05}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/boil-slam :ability/scald-volley :ability/steam-surge :ability/kettle-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 150
      :form (union
              ; Glossy crimson domed stovetop tea-kettle body!
              (paint red
                (smooth-union 0.14
                  (at [0 1.08 0] (taper {:axis :y :from 1.22 :to 0.76} (cylinder {:r 0.80 :h 1.04 :round 0.26})))
                  (at [0 1.48 0] (ellipsoid [0.68 0.30 0.66]))))
              ; Heavy chrome base skirt + glowing magma burner ring beneath!
              (paint chrome (at [0 0.62 0] (cylinder {:r 0.90 :h 0.14 :round 0.05})))
              (paint magma  (at [0 0.56 0] (torus {:major 0.84 :minor 0.048})))
              ; Chrome collar rim + arched insulated black carry-handle overhead!
              (paint chrome (at [0 1.66 0] (torus {:major 0.44 :minor 0.06})))
              (paint iron
                (union
                  (at [0 2.20 -0.04] (box [0.96 0.15 0.16] {:round 0.07}))
                  (mirror :x (at [0.44 1.92 -0.04] (rot [0 0 12] (capsule {:from [0 -0.26 0] :to [0 0.28 0] :r 0.075}))))))
              ; Prominent curved brass-tipped pour spout nose pointing front-center!
              (paint chrome
                (smooth-union 0.08
                  (tapered-capsule {:from [0 0.96 0.72] :to [0 1.28 1.02] :r1 0.22 :r2 0.15})))
              (paint brass (at [0 1.32 1.06] (rot [48 0 0] (torus {:major 0.15 :minor 0.045}))))
              (paint magma (at [0 1.30 1.04] (sphere 0.11)))
              ; Glowing front temperature-gauge dial cheek stripes + fierce grumpy eyes!
              (mirror :x
                (paint magma (at [0.56 0.96 0.60] (rot [0 36 0] (box [0.18 0.16 0.08] {:round 0.03})))))
              (mirror :x
                (at [0.30 1.34 0.62]
                  (eye {:r 0.165 :pupil 0.46 :lid 0.42 :lid-tilt 16
                        :sclera (rgb "#fff5cc") :lid-color (rgb "#bd1f10")}))))}

     ; Springy whistling chrome lid cap bouncing when kettle boils!
     (joint :lid-cap {:at [0 1.68 0] :role :antenna :phase 0.0}
       (part :mk-lid
         {:form (union
                  (paint brass (cylinder {:r 0.36 :h 0.10 :round 0.04}))
                  (paint iron  (at [0 0.14 0] (cylinder {:r 0.09 :h 0.14 :round 0.02})))
                  (paint red   (at [0 0.24 0] (sphere 0.14))))}))

     ; Huge heavy cast-iron oven-mitt punch arms!
     (joint :arm-left {:at [0.88 1.08 0.04] :role :arm-left :side :left :phase 0.0}
       (part :mk-al
         {:form (union
                  (paint chrome (sphere 0.22))
                  (paint iron (smooth-union 0.10
                                (tapered-capsule {:from [0 0 0] :to [0.14 -0.68 0.12] :r1 0.20 :r2 0.28})
                                (at [0.16 -0.74 0.16] (ellipsoid [0.32 0.28 0.34]))))
                  (paint magma (at [0.16 -0.46 0.20] (rot [70 0 0] (torus {:major 0.24 :minor 0.04})))))}))
     (joint :arm-right {:at [-0.88 1.08 0.04] :role :arm-right :side :right :phase 0.5}
       (part :mk-ar
         {:form (union
                  (paint chrome (sphere 0.22))
                  (paint iron (smooth-union 0.10
                                (tapered-capsule {:from [0 0 0] :to [-0.14 -0.68 0.12] :r1 0.20 :r2 0.28})
                                (at [-0.16 -0.74 0.16] (ellipsoid [0.32 0.28 0.34]))))
                  (paint magma (at [-0.16 -0.46 0.20] (rot [70 0 0] (torus {:major 0.24 :minor 0.04})))))}))

     ; Short sturdy cast-iron stove legs
     (joint :leg-left {:at [0.38 0.50 0] :role :leg :side :left :phase 0.0}
       (part :mk-ll {:form (paint iron (at [0.04 -0.22 0.06] (taper {:axis :y :from 1.15 :to 0.85} (cylinder {:r 0.23 :h 0.44 :round 0.08}))))}))
     (joint :leg-right {:at [-0.38 0.50 0] :role :leg :side :right :phase 0.5}
       (part :mk-lr {:form (paint iron (at [-0.04 -0.22 0.06] (taper {:axis :y :from 1.15 :to 0.85} (cylinder {:r 0.23 :h 0.44 :round 0.08}))))})))

   :brain
   {:initial :idle :tick-rate 8
    :states
    {:idle {:transitions [{:when (fn [{:keys [target]}] (some? target)) :to :combat}]}
     :combat
     {:tick
      (fn [{:keys [self state target]}]
        (cond
          (nil? target) [[:move/stop] [:goto :idle]]
          (and (= (:phase state) 1) (< (:hp-ratio self) 0.5)) [[:goto :enrage]]
          (<= (:dist target) 4.4)
          [[:face (:pos target)] [:cast :ability/boil-slam {:target (:pos target)}]]
          (and (>= (:dist target) 4.8) (rng/chance 0.32))
          [[:face (:pos target)] [:cast :ability/scald-volley {:target (:pos target)}]]
          :else
          [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.35 1.0) :stop-dist 2.5]]))}
     :enrage
     {:enter
      (fn [{:keys [self]}]
        [[:state/assoc :phase 2] [:move/stop]
         [:say "FULL BOIL ENGAGED!" :duration 3.0]
         [:sound/play :sound/kettle-whistle {:at (:pos self) :pitch 0.9}]
         [:fx/emit :shockwave {:at (:pos self) :radius 6.0 :color (rgb "#ffcf24")}]
         [:fx/emit :smoke {:at (v+ (:pos self) [0 2.2 0]) :count 10}]
         [:buff/apply (:id self) {:stat :speed :mult 1.35 :duration 999}]])
      :tick (fn [{:keys [self]}] (when (>= (:state-time self) 0.9) [[:goto :combat]]))}}
    :on {:stagger (fn [_] [[:say "PRESSURE DROP!" :duration 2.0]])
         :death   (fn [{:keys [self]}] [[:say "SIMMERED OUT..." :duration 2.4]
                                        [:sound/play :sound/heavy-slam {:at (:pos self) :pitch 0.65}]])}}})
`,
  },

  // ── 3. Shutter Bug ─────────────────────────────────────────────────────
  {
    id: 'being/shutter-bug',
    name: 'Shutter Bug',
    role: 'Flash Zoner',
    gait: 'Spider',
    color: '#ff8c1a',
    ink: '#5c2b03',
    blurb: 'Retro tangerine instant-camera tripod bot blinding foes with blazing flash-bulb volleys.',
    stats: { hp: 210, speed: 5.5, poise: 64, power: 7 },
    moves: { primary: 'Tripod Snap', secondary: 'Flash Burst', dash: 'Shutter Skitter' },
    source: `
(ns workshop.shutter)

(def orange {:color (rgb "#ff8c1a") :ink (rgb "#5c2b03") :shade (rgb "#d46404") :rim 0.50})
(def cream  {:color (rgb "#fff4e0") :ink (rgb "#5c4a2e") :shade (rgb "#e0d0b4")})
(def dark   {:color (rgb "#272d3d") :ink (rgb "#0f121a") :metallic 0.45})
(def chrome {:color (rgb "#e2e8f2") :ink (rgb "#333f54") :metallic 0.68})
(def flash  {:color (rgb "#fff799") :ink (rgb "#665908") :emissive (rgb "#ffea47") :emissive-strength 0.72})
(def red    {:color (rgb "#f23047") :ink (rgb "#5e0914")})

(defprojectile :proj/flash-orb
  {:form (union
           (paint flash (sphere 0.24))
           (paint orange (rot [0 0 45] (torus {:major 0.26 :minor 0.04}))))
   :radius 0.28 :speed 21.5 :gravity 0.0 :lifetime 2.2
   :damage 16 :poise-damage 13 :knockback 5.0
   :color (rgb "#fff799")})

(defability :ability/tripod-snap
  {:name "Tripod Snap" :verb :melee :style :swing
   :move-policy :slow :move-speed-mult 0.6
   :cooldown 0.55 :range [0 3.2]
   :stages
   [{:name :windup :kind :telegraph :duration 0.10}
    {:name :snap :kind :active :duration 0.15 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 1.0 1.6] (:yaw self)))]
                   [[:damage/cone {:range 3.2 :angle 115 :amount 22 :poise 22 :knockback 8.5}]
                    [:fx/emit :burst {:at hit :count 8 :color (rgb "#fff799")}]
                    [:sound/play :sound/shutter-snap {:at hit}]]))}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/flash-burst
  {:name "Flash Burst" :verb :ranged :style :shoot
   :move-policy :free :cooldown 1.05 :range [2.5 21.0]
   :stages
   [{:name :focus :kind :telegraph :duration 0.12}
    {:name :flash :kind :active :duration 0.12 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-12 0 12] [-6 6])
                       origin (v+ (:pos self) [0 1.25 0.62])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/flash-orb {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
                     [:sound/play :sound/shutter-snap {:at origin :pitch 1.15}]
                     [:fx/emit :burst {:at origin :count 5 :color (rgb "#fff799")}])))}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/shutter-skitter
  {:name "Shutter Skitter" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.20 :range [0 5.0]
   :stages
   [{:name :zip :kind :active :duration 0.22 :lock-facing true
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.3}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/shutter-taunt
  {:name "Say Cheese!" :verb :emote :style :taunt
   :move-policy :slow :cooldown 1.9 :range [0 2.0]
   :stages
   [{:name :cheese :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "SAY CHEESE!" :duration 2.1]
                  [:sound/play :sound/shutter-snap {:at (:pos self)}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 1.9 0.3]) :count 12 :color (rgb "#fff799")}]])}]})

(def tripod-leg
  (fn [sx sz]
    (union
      (paint chrome
        (smooth-union 0.05
          (capsule {:from [0 0 0] :to [(* sx 0.38) 0.14 (* sz 0.18)] :r 0.085})
          (tapered-capsule {:from [(* sx 0.38) 0.14 (* sz 0.18)] :to [(* sx 0.58) -0.82 (* sz 0.34)] :r1 0.09 :r2 0.055})))
      (paint orange (at [(* sx 0.58) -0.84 (* sz 0.34)] (sphere 0.12))))))

(defbeing :being/shutter-bug
  {:name "Shutter Bug"
   :tags #{:fighter :spider :zoner}
   :stats {:hp 210 :poise 64 :armor 5 :speed 5.5 :run-mult 1.46 :turn-rate 500 :jump-speed 8.4 :radius 0.88 :mass 68}
   :locomotion {:gait :spider :stride 2.3 :step-height 0.30 :waddle 0.45}
   :senses {:vision-range 32 :aggro-radius 30}
   :abilities [:ability/tripod-snap :ability/flash-burst :ability/shutter-skitter :ability/shutter-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 44
      :form (union
              ; Chunky retro instant-camera tangerine chassis + cream leather grip band!
              (paint orange (at [0 1.26 0] (box [1.34 0.88 0.72] {:round 0.15})))
              (paint cream  (at [0 1.24 0] (box [1.38 0.46 0.66] {:round 0.10})))
              (paint chrome (at [0 1.66 0] (box [1.28 0.14 0.66] {:round 0.06})))
              ; Red shutter trigger button & little side viewfinder window!
              (paint red    (at [-0.46 1.78 0.08] (cylinder {:r 0.11 :h 0.14 :round 0.03})))
              (paint dark   (at [0.46 1.54 0.36] (box [0.22 0.16 0.08] {:round 0.03})))
              ; Lower instant-photo exit slot + tiny peeking white photo tongue!
              (paint dark   (at [0 0.90 0.36] (box [0.68 0.09 0.07] {:round 0.02})))
              (paint cream  (at [0 0.88 0.46] (rot [14 0 0] (box [0.48 0.045 0.24] {:round 0.015}))))
              ; HUGE telescopic cyclops brass/chrome camera lens framing expressive eye!
              (paint dark   (at [0 1.28 0.42] (rot [90 0 0] (cylinder {:r 0.38 :h 0.30 :round 0.06}))))
              (paint chrome (at [0 1.28 0.56] (rot [90 0 0] (torus {:major 0.36 :minor 0.055}))))
              (paint orange (at [0 1.28 0.44] (rot [90 0 0] (torus {:major 0.39 :minor 0.04}))))
              (at [0 1.28 0.46]
                (eye {:r 0.27 :pupil 0.46 :lid 0.14 :lid-tilt 0
                      :sclera (rgb "#e8f8ff") :lid-color (rgb "#ff8c1a")}))) }

     ; Springy pop-up retro glowing flash-bulb cube on top!
     (joint :flash-cube {:at [0 1.72 0.02] :role :antenna :phase 0.0}
       (part :sb-flash
         {:form (union
                  (paint dark   (cylinder {:r 0.08 :h 0.22 :round 0.02}))
                  (paint chrome (at [0 0.28 0] (box [0.46 0.34 0.28] {:round 0.07})))
                  (paint flash  (at [0 0.28 0.13] (box [0.34 0.22 0.08] {:round 0.03}))))}))

     ; Flexible articulated strobe/film-spool arms!
     (joint :arm-left {:at [0.68 1.24 0.06] :role :arm-left :side :left :phase 0.0}
       (part :sb-al
         {:form (union
                  (paint dark (ribbed-tube {:points [[0 0 0] [0.24 0.04 0.18] [0.36 0.22 0.28]] :r 0.075 :ribs 7 :amp 0.15}))
                  (paint orange (at [0.38 0.25 0.30] (sphere 0.14)))
                  (paint flash  (at [0.40 0.26 0.41] (sphere 0.085))))}))
     (joint :arm-right {:at [-0.68 1.24 0.06] :role :arm-right :side :right :phase 0.5}
       (part :sb-ar
         {:form (union
                  (paint dark (ribbed-tube {:points [[0 0 0] [-0.24 0.04 0.18] [-0.36 0.22 0.28]] :r 0.075 :ribs 7 :amp 0.15}))
                  (paint orange (at [-0.38 0.25 0.30] (sphere 0.14)))
                  (paint flash  (at [-0.40 0.26 0.41] (sphere 0.085))))}))

     ; 4 sleek telescoping tripod spider legs
     (joint :leg-fl {:at [0.48 0.86 0.22]  :role :leg :side :left  :phase 0.0}
       (part :sb-fl {:form (tripod-leg 1 1)}))
     (joint :leg-bl {:at [0.48 0.86 -0.22] :role :leg :side :left  :phase 0.5}
       (part :sb-bl {:form (tripod-leg 1 -1)}))
     (joint :leg-fr {:at [-0.48 0.86 0.22]  :role :leg :side :right :phase 0.5}
       (part :sb-fr {:form (tripod-leg -1 1)}))
     (joint :leg-br {:at [-0.48 0.86 -0.22] :role :leg :side :right :phase 0.0}
       (part :sb-br {:form (tripod-leg -1 -1)})))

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
             [:say "BURST SHUTTER ON!" :duration 2.4]
             [:sound/play :sound/shutter-snap {:at (:pos self) :pitch 0.85}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.8 :color (rgb "#fff799")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.28 :duration 999}]]
            (<= (:dist target) 3.0)
            [[:face (:pos target)] [:cast :ability/tripod-snap {:target (:pos target)}]]
            (<= (:dist target) 16.5)
            [[:face (:pos target)]
             (if (rng/chance 0.44)
               [:cast :ability/flash-burst {:target (:pos target)}]
               [:move/strafe (:pos target) :dir (if (= (:phase state) 2) -1 1) :speed 1.05])]
            :else
            [[:move/toward (:pos target) :speed 1.12 :stop-dist 7.2]])))}}
    :on {:stagger (fn [_] [[:say "OUT OF FOCUS!" :duration 1.8]])
         :death   (fn [_] [[:say "OUT OF FILM..." :duration 2.2]])}}})
`,
  },

  // ── 4. Arcade Cab ──────────────────────────────────────────────────────
  {
    id: 'being/arcade-cab',
    name: 'Arcade Cab',
    role: 'Combo Bruiser',
    gait: 'Biped',
    color: '#8e82e8',
    ink: '#292161',
    blurb: 'Retro lavender CRT arcade cabinet brawler throwing glowing pixel fists and quarter blasts.',
    stats: { hp: 285, speed: 4.5, poise: 94, power: 8 },
    moves: { primary: 'Power Glove', secondary: 'Pixel Blast', dash: 'Quarter Dash' },
    source: `
(ns workshop.arcade)

(def lav    {:color (rgb "#8e82e8") :ink (rgb "#292161") :shade (rgb "#6658bf") :rim 0.52})
(def bezel  {:color (rgb "#23283b") :ink (rgb "#0d101a")})
(def screen {:color (rgb "#1b3a4b") :ink (rgb "#0c1c26") :emissive (rgb "#175e78") :emissive-strength 0.35})
(def cyan   {:color (rgb "#3cf5ff") :ink (rgb "#095763") :emissive (rgb "#26ecff") :emissive-strength 0.6})
(def pink   {:color (rgb "#ff4db2") :ink (rgb "#5e0c3b") :emissive (rgb "#ff33a6") :emissive-strength 0.5})
(def yellow {:color (rgb "#ffe03d") :ink (rgb "#635105") :emissive (rgb "#ffd21f") :emissive-strength 0.35})
(def cream  {:color (rgb "#edf0f7") :ink (rgb "#373f54") :shade (rgb "#c8cfe0")})

(defprojectile :proj/pixel-cube
  {:form (union
           (paint cyan (box [0.34 0.34 0.34] {:round 0.04}))
           (paint pink (at [0 0 0] (box [0.40 0.14 0.14] {:round 0.02}))))
   :radius 0.28 :speed 18.5 :gravity 0.0 :lifetime 2.3
   :damage 20 :poise-damage 18 :knockback 7.0
   :color (rgb "#3cf5ff")})

(defability :ability/power-glove
  {:name "Power Glove" :verb :melee :style :swing
   :move-policy :slow :move-speed-mult 0.52
   :cooldown 0.58 :range [0 3.4]
   :stages
   [{:name :windup :kind :telegraph :duration 0.12
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/wrench-swing {:at (:pos self) :pitch 0.9}]])}
    {:name :uppercut :kind :active :duration 0.18 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 1.1 1.7] (:yaw self)))]
                   [[:damage/cone {:range 3.4 :angle 120 :amount 30 :poise 34 :knockback 10.5}]
                    [:fx/emit :burst {:at hit :count 9 :color (rgb "#ff4db2")}]
                    [:sound/play :sound/pipe-clang {:at hit :pitch 1.1 :gain 0.7}]]))}
    {:name :recover :kind :recovery :duration 0.20}]})

(defability :ability/pixel-blast
  {:name "Pixel Blast" :verb :ranged :style :volley
   :move-policy :slow :move-speed-mult 0.55
   :cooldown 1.55 :range [3.5 19.0]
   :stages
   [{:name :charge :kind :telegraph :duration 0.16}
    {:name :fire :kind :active :duration 0.14 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-15 0 15] [-7 7])
                       origin (v+ (:pos self) [0 1.45 0.55])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/pixel-cube {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
                     [:sound/play :sound/electric-zap {:at origin :pitch 1.35}])))}
    {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/quarter-dash
  {:name "Quarter Dash" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 1.45 :range [0 4.8]
   :stages
   [{:name :dash :kind :active :duration 0.24 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/toaster-ding {:at (:pos self) :pitch 1.5 :gain 0.5}]
                  [:fx/emit :burst {:at (:pos self) :count 7 :color (rgb "#ffe03d")}]])}
    {:name :recover :kind :recovery :duration 0.12}]})

(defability :ability/arcade-taunt
  {:name "Insert Coin" :verb :emote :style :taunt
   :move-policy :slow :cooldown 2.0 :range [0 2.0]
   :stages
   [{:name :coin :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "NEW HIGH SCORE!" :duration 2.2]
                  [:sound/play :sound/toaster-ding {:at (:pos self) :pitch 1.4}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 2.2 0]) :count 10 :color (rgb "#3cf5ff")}]])}]})

(defbeing :being/arcade-cab
  {:name "Arcade Cab"
   :tags #{:fighter :mech :retro}
   :stats {:hp 285 :poise 94 :armor 11 :speed 4.5 :run-mult 1.38 :turn-rate 310 :jump-speed 7.2 :radius 0.84 :mass 145}
   :locomotion {:gait :biped :stride 2.3 :step-height 0.26 :waddle 0.55}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/power-glove :ability/pixel-blast :ability/quarter-dash :ability/arcade-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 88
      :form (union
              ; Classic tall retro upright lavender arcade cabinet silhouette!
              (paint lav
                (smooth-union 0.08
                  (at [0 1.46 0] (box [1.14 1.56 0.84] {:round 0.12}))
                  (at [0 2.24 0.14] (box [1.18 0.30 0.88] {:round 0.08}))
                  (at [0 1.18 0.34] (box [1.18 0.24 0.58] {:round 0.07}))))
              ; Illuminated sunny-yellow top marquee light-box!
              (paint yellow (at [0 2.24 0.56] (box [0.94 0.18 0.09] {:round 0.03})))
              ; Recessed CRT monitor bezel + glowing teal CRT screen!
              (paint bezel  (at [0 1.66 0.38] (box [0.94 0.68 0.14] {:round 0.07})))
              (paint screen (at [0 1.66 0.44] (box [0.78 0.52 0.08] {:round 0.06})))
              ; Expressive glowing cartoon eyes right on the CRT display + happy pixel mouth!
              (mirror :x
                (at [0.19 1.72 0.45]
                  (eye {:r 0.135 :pupil 0.44 :lid 0.20 :lid-tilt 10
                        :sclera (rgb "#c7feff") :lid-color (rgb "#3cf5ff")})))
              (paint cyan (at [0 1.50 0.48] (box [0.32 0.07 0.05] {:round 0.02})))
              ; Control deck console shelf with chunky colored arcade buttons!
              (paint bezel  (at [0 1.30 0.44] (box [1.02 0.06 0.36] {:round 0.02})))
              (paint pink   (at [0.16 1.34 0.48] (cylinder {:r 0.075 :h 0.07 :round 0.02})))
              (paint cyan   (at [0.34 1.34 0.44] (cylinder {:r 0.075 :h 0.07 :round 0.02})))
              (paint yellow (at [-0.02 1.34 0.44] (cylinder {:r 0.075 :h 0.07 :round 0.02})))
              ; Front glowing coin-return door on lower belly
              (paint bezel  (at [0 0.88 0.42] (box [0.46 0.32 0.07] {:round 0.03})))
              (mirror :x (paint pink (at [0.10 0.90 0.45] (box [0.10 0.14 0.05] {:round 0.02})))))}

     ; Iconic springy red/pink ball-top arcade joystick bobbing on its marquee crown!
     (joint :joystick {:at [0 2.38 0.08] :role :antenna :phase 0.0}
       (part :ac-joy
         {:form (union
                  (paint bezel (cylinder {:r 0.18 :h 0.06 :round 0.02}))
                  (paint cream (at [0 0.22 0] (cylinder {:r 0.05 :h 0.38 :round 0.02})))
                  (paint pink  (at [0 0.42 0] (sphere 0.17))))}))

     ; Ribbed power-cord arms & big retro cream/cyan Power-Glove fists!
     (joint :arm-right {:at [-0.64 1.48 0.04] :role :arm-right :side :right :phase 0.5}
       (part :ac-ar
         {:form (union
                  (paint pink (sphere 0.18))
                  (paint bezel (ribbed-tube {:points [[0 0 0] [-0.22 -0.22 0.16] [-0.28 -0.32 0.32]] :r 0.095 :ribs 7 :amp 0.15}))
                  (paint cream (at [-0.30 -0.34 0.40] (box [0.36 0.32 0.38] {:round 0.11})))
                  (paint cyan  (at [-0.30 -0.26 0.56] (box [0.24 0.10 0.08] {:round 0.03}))))}))
     (joint :arm-left {:at [0.64 1.48 0.04] :role :arm-left :side :left :phase 0.0}
       (part :ac-al
         {:form (union
                  (paint cyan (sphere 0.18))
                  (paint bezel (ribbed-tube {:points [[0 0 0] [0.22 -0.22 0.16] [0.28 -0.32 0.32]] :r 0.095 :ribs 7 :amp 0.15}))
                  (paint cream (at [0.30 -0.34 0.40] (box [0.36 0.32 0.38] {:round 0.11})))
                  (paint pink  (at [0.30 -0.26 0.56] (box [0.24 0.10 0.08] {:round 0.03}))))}))

     ; Chunky retro sneaker-boot robot legs
     (joint :leg-left {:at [0.30 0.66 0] :role :leg :side :left :phase 0.0}
       (part :ac-ll {:form (union
                             (paint bezel (capsule {:from [0 0 0] :to [0.02 -0.44 0] :r 0.13}))
                             (paint cream (at [0.03 -0.50 0.10] (box [0.32 0.22 0.48] {:round 0.09})))
                             (paint cyan  (at [0.03 -0.46 0.28] (box [0.26 0.10 0.12] {:round 0.03}))))}))
     (joint :leg-right {:at [-0.30 0.66 0] :role :leg :side :right :phase 0.5}
       (part :ac-lr {:form (union
                             (paint bezel (capsule {:from [0 0 0] :to [-0.02 -0.44 0] :r 0.13}))
                             (paint cream (at [-0.03 -0.50 0.10] (box [0.32 0.22 0.48] {:round 0.09})))
                             (paint pink  (at [-0.03 -0.46 0.28] (box [0.26 0.10 0.12] {:round 0.03}))))})))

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
             [:say "PLAYER 1 READY!!" :duration 2.4]
             [:sound/play :sound/toaster-ding {:at (:pos self) :pitch 1.2}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.8 :color (rgb "#3cf5ff")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.28 :duration 999}]]
            (<= (:dist target) 3.4)
            [[:face (:pos target)] [:cast :ability/power-glove {:target (:pos target)}]]
            (and (>= (:dist target) 4.4) (rng/chance 0.36))
            [[:face (:pos target)] [:cast :ability/pixel-blast {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.32 1.0) :stop-dist 2.3]])))}}
    :on {:stagger (fn [_] [[:say "TILT!! TILT!!" :duration 1.8]])
         :death   (fn [_] [[:say "GAME OVER (9..8..)" :duration 2.4]])}}})
`,
  },

  // ── 5. Dozer Bull ──────────────────────────────────────────────────────
  {
    id: 'being/dozer-bull',
    name: 'Dozer Bull',
    role: 'Heavy Charger',
    gait: 'Quadruped',
    color: '#f7c916',
    ink: '#5c4403',
    blurb: 'Construction-yellow mechanical bull fitted with a steel plow jaw, nose ring, and warning beacon.',
    stats: { hp: 255, speed: 6.0, poise: 86, power: 8 },
    moves: { primary: 'Dozer Gore', secondary: 'Rubble Toss', dash: 'Turbo Ram' },
    source: `
(ns workshop.dozer)

(def yellow {:color (rgb "#f7c916") :ink (rgb "#5c4403") :shade (rgb "#cf9a06") :rim 0.52})
(def steel  {:color (rgb "#cbd5e1") :ink (rgb "#2c3847") :shade (rgb "#94a3b8") :metallic 0.65 :rim 0.5})
(def dark   {:color (rgb "#2a2e38") :ink (rgb "#0f1117")})
(def beacon {:color (rgb "#ff6a14") :ink (rgb "#5e2103") :emissive (rgb "#ff5500") :emissive-strength 0.62})
(def ivory  {:color (rgb "#fff7db") :ink (rgb "#5c4e24") :shade (rgb "#e0d2a2")})

(defprojectile :proj/rubble-block
  {:form (union
           (paint steel (box [0.38 0.32 0.34] {:round 0.06}))
           (paint yellow (box [0.42 0.12 0.14] {:round 0.03})))
   :radius 0.30 :speed 16.5 :gravity 4.8 :lifetime 2.5
   :damage 21 :poise-damage 24 :knockback 9.0
   :color (rgb "#f7c916")})

(defability :ability/dozer-gore
  {:name "Dozer Gore" :verb :melee :style :bite
   :move-policy :slow :move-speed-mult 0.62
   :cooldown 0.54 :range [0 3.4]
   :stages
   [{:name :windup :kind :telegraph :duration 0.11}
    {:name :gore :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.8 1.7] (:yaw self)))]
                   [[:damage/cone {:range 3.4 :angle 115 :amount 29 :poise 34 :knockback 11.5}]
                    [:fx/emit :burst {:at hit :count 9 :color (rgb "#f7c916")}]
                    [:sound/play :sound/pipe-clang {:at hit :pitch 0.9 :gain 0.75}]]))}
    {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/rubble-toss
  {:name "Rubble Toss" :verb :ranged :style :lob
   :move-policy :free :cooldown 1.55 :range [3.5 17.5]
   :stages
   [{:name :scoop :kind :telegraph :duration 0.16}
    {:name :heave :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-15 0 15] [0])
                       origin (v+ (:pos self) [0 1.15 0.90])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/rubble-block {:at origin :dir (vnorm (vrot-y [0 0.32 1] (+ (:yaw self) a)))}]))
                     [:sound/play :sound/heavy-slam {:at origin :pitch 1.45 :gain 0.55}])))}
    {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/turbo-ram
  {:name "Turbo Ram" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 1.30 :range [0 5.5]
   :stages
   [{:name :ram :kind :active :duration 0.26 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 0.82}]
                  [:fx/emit :smoke {:at (:pos self) :count 4}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/dozer-taunt
  {:name "Horn Honk!" :verb :emote :style :roar
   :move-policy :slow :cooldown 1.9 :range [0 2.0]
   :stages
   [{:name :honk :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "BEEP BEEP, MOVE!" :duration 2.2]
                  [:sound/play :sound/boss-roar {:at (:pos self) :pitch 1.25 :gain 0.7}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 1.7 0.2]) :count 8 :color (rgb "#ff6a14")}]])}]})

(defbeing :being/dozer-bull
  {:name "Dozer Bull"
   :tags #{:fighter :quadruped :charger}
   :stats {:hp 255 :poise 86 :armor 10 :speed 6.0 :run-mult 1.48 :turn-rate 430 :jump-speed 7.6 :radius 0.94 :mass 140}
   :locomotion {:gait :quadruped :stride 2.55 :step-height 0.28 :waddle 0.45}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/dozer-gore :ability/rubble-toss :ability/turbo-ram :ability/dozer-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 82
      :form (union
              ; Broad stocky Tonka-yellow bulldozer bull body with cab hump!
              (paint yellow
                (smooth-union 0.14
                  (at [0 0.98 -0.05] (box [0.98 0.76 1.32] {:round 0.22}))
                  (at [0 1.34 0.18]  (box [0.82 0.34 0.68] {:round 0.14}))))
              ; Dark charcoal hazard stripe wrap across flanks + radiator side vents
              (paint dark (at [0 0.88 -0.10] (box [1.02 0.16 1.18] {:round 0.05})))
              (paint steel (mirror :x (at [0.46 1.16 -0.26] (box [0.12 0.20 0.40] {:round 0.03})))))}

     ; Flashing orange construction beacon dome bobbing on shoulders!
     (joint :beacon {:at [0 1.50 0.18] :role :antenna :phase 0.0}
       (part :db-bcn
         {:form (union
                  (paint dark   (cylinder {:r 0.16 :h 0.08 :round 0.02}))
                  (paint beacon (at [0 0.14 0] (cylinder {:r 0.13 :h 0.20 :round 0.08}))))}))

     ; Twin little chrome exhaust pipe tail bobbing out back
     (joint :tail {:at [0 1.18 -0.70] :role :tail :phase 0.2}
       (part :db-tail
         {:form (union
                  (paint dark  (rot [-36 0 0] (capsule {:from [0 0 0] :to [0 0.26 -0.20] :r 0.06})))
                  (paint steel (at [0 0.24 -0.34] (sphere 0.10))))}))

     ; Articulated armored bull head with curved horns, nose ring & steel dozer blade!
     (joint :neck {:at [0 1.06 0.62] :role :head}
       (part :db-head
         {:role :head :mass 32
          :form (union
                  (paint yellow (at [0 0.06 0.22] (box [0.76 0.62 0.60] {:round 0.16})))
                  ; Dark charcoal snout block + gleaming golden/ivory nose ring!
                  (paint dark   (at [0 -0.10 0.50] (box [0.58 0.26 0.20] {:round 0.09})))
                  (paint steel  (at [0 -0.20 0.60] (rot [90 0 0] (torus {:major 0.13 :minor 0.038}))))
                  ; Wide curved steel bulldozer plow-blade under chin!
                  (paint steel  (at [0 -0.30 0.52] (rot [22 0 0] (box [1.08 0.26 0.12] {:round 0.04}))))
                  ; Bold curved ivory bull horns sweeping up & forward!
                  (mirror :x
                    (paint ivory
                      (smooth-union 0.06
                        (tapered-capsule {:from [0.34 0.26 0.16] :to [0.64 0.36 0.28] :r1 0.13 :r2 0.09})
                        (tapered-capsule {:from [0.64 0.36 0.28] :to [0.58 0.68 0.44] :r1 0.095 :r2 0.035}))))
                  ; Fierce construction-boss cartoon eyes under yellow visor brow!
                  (paint dark (at [0 0.30 0.48] (box [0.78 0.10 0.14] {:round 0.04})))
                  (mirror :x
                    (at [0.22 0.14 0.49]
                      (eye {:r 0.145 :pupil 0.46 :lid 0.34 :lid-tilt 16
                            :lid-color (rgb "#cf9a06")}))))}))

     ; 4 chunky rubber-tire quadruped hoof legs!
     (joint :leg-fl {:at [0.42 0.56 0.40] :role :leg :side :left :phase 0.0}
       (part :db-fl {:form (union
                             (paint yellow (tapered-capsule {:from [0 0 0] :to [0.06 -0.44 0.04] :r1 0.17 :r2 0.14}))
                             (paint dark   (at [0.07 -0.46 0.08] (cylinder {:r 0.18 :h 0.20 :round 0.06}))))}))
     (joint :leg-fr {:at [-0.42 0.56 0.40] :role :leg :side :right :phase 0.5}
       (part :db-fr {:form (union
                             (paint yellow (tapered-capsule {:from [0 0 0] :to [-0.06 -0.44 0.04] :r1 0.17 :r2 0.14}))
                             (paint dark   (at [-0.07 -0.46 0.08] (cylinder {:r 0.18 :h 0.20 :round 0.06}))))}))
     (joint :leg-bl {:at [0.42 0.56 -0.44] :role :leg :side :left :phase 0.5}
       (part :db-bl {:form (union
                             (paint yellow (tapered-capsule {:from [0 0 0] :to [0.06 -0.44 -0.02] :r1 0.18 :r2 0.14}))
                             (paint dark   (at [0.07 -0.46 0.02] (cylinder {:r 0.18 :h 0.20 :round 0.06}))))}))
     (joint :leg-br {:at [-0.42 0.56 -0.44] :role :leg :side :right :phase 0.0}
       (part :db-br {:form (union
                             (paint yellow (tapered-capsule {:from [0 0 0] :to [-0.06 -0.44 -0.02] :r1 0.18 :r2 0.14}))
                             (paint dark   (at [-0.07 -0.46 0.02] (cylinder {:r 0.18 :h 0.20 :round 0.06}))))})))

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
             [:say "DEMOLITION TIME!" :duration 2.4]
             [:sound/play :sound/boss-roar {:at (:pos self) :pitch 1.15 :gain 0.75}]
             [:fx/emit :shockwave {:at (:pos self) :radius 5.0 :color (rgb "#f7c916")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.32 :duration 999}]]
            (<= (:dist target) 3.3)
            [[:face (:pos target)] [:cast :ability/dozer-gore {:target (:pos target)}]]
            (and (>= (:dist target) 4.6) (rng/chance 0.34))
            [[:face (:pos target)] [:cast :ability/rubble-toss {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.38 1.08) :stop-dist 2.2]])))}}
    :on {:stagger (fn [_] [[:say "CHECK ENGINE!" :duration 1.8]])
         :death   (fn [_] [[:say "SHIFT OVER..." :duration 2.2]])}}})
`,
  },

  // ── 6. Pengu-Tank ──────────────────────────────────────────────────────
  {
    id: 'being/pengu-tank',
    name: 'Pengu-Tank',
    role: 'Frost Artillery',
    gait: 'Tread',
    color: '#5cc2ff',
    ink: '#103e66',
    blurb: 'Plucky penguin commander steering a glacier-blue snowplow half-track packed with snowballs.',
    stats: { hp: 255, speed: 4.7, poise: 86, power: 7 },
    moves: { primary: 'Plow Bonk', secondary: 'Snowball Volley', dash: 'Ice Drift' },
    source: `
(ns workshop.pengu)

(def sky    {:color (rgb "#5cc2ff") :ink (rgb "#103e66") :shade (rgb "#2d92d9") :rim 0.55})
(def navy   {:color (rgb "#28436e") :ink (rgb "#0d1a30") :shade (rgb "#1a2d4d") :rim 0.45})
(def snow   {:color (rgb "#f5fbff") :ink (rgb "#3e6280") :shade (rgb "#cfe5f5") :rim 0.6})
(def orange {:color (rgb "#ff8524") :ink (rgb "#612a03") :shade (rgb "#d95f08")})
(def tread  {:color (rgb "#262d3b") :ink (rgb "#0e1117")})
(def ice    {:color (rgb "#a8f0ff") :ink (rgb "#1c6c82") :emissive (rgb "#6be5ff") :emissive-strength 0.35})

(defprojectile :proj/snowball
  {:form (union
           (paint snow (sphere 0.26))
           (paint ice  (at [-0.08 0.10 0.16] (sphere 0.10))))
   :radius 0.28 :speed 17.5 :gravity 2.8 :lifetime 2.6
   :damage 18 :poise-damage 18 :knockback 6.8
   :color (rgb "#a8f0ff")})

(defability :ability/plow-bonk
  {:name "Plow Bonk" :verb :melee :style :swing
   :move-policy :slow :move-speed-mult 0.55
   :cooldown 0.60 :range [0 3.4]
   :stages
   [{:name :windup :kind :telegraph :duration 0.12}
    {:name :bonk :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.9 1.6] (:yaw self)))]
                   [[:damage/cone {:range 3.4 :angle 120 :amount 26 :poise 28 :knockback 9.5}]
                    [:fx/emit :burst {:at hit :count 9 :color (rgb "#a8f0ff")}]
                    [:sound/play :sound/bubble-pop {:at hit :pitch 0.85 :gain 0.75}]]))}
    {:name :recover :kind :recovery :duration 0.20}]})

(defability :ability/snowball-volley
  {:name "Snowball Volley" :verb :ranged :style :volley
   :move-policy :slow :move-speed-mult 0.6
   :cooldown 1.35 :range [3.0 19.5]
   :stages
   [{:name :pack :kind :telegraph :duration 0.14}
    {:name :launch :kind :active :duration 0.14 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-18 -6 6 18] [-11 0 11])
                       origin (v+ (:pos self) [0 1.25 0.58])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/snowball {:at origin :dir (vnorm (vrot-y [0 0.18 1] (+ (:yaw self) a)))}]))
                     [:sound/play :sound/bolt-toss {:at origin :pitch 1.2}])))}
    {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/ice-drift
  {:name "Ice Drift" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 1.40 :range [0 5.0]
   :stages
   [{:name :drift :kind :active :duration 0.26 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.25}]
                  [:fx/emit :burst {:at (:pos self) :count 8 :color (rgb "#f5fbff")}]])}
    {:name :recover :kind :recovery :duration 0.12}]})

(defability :ability/pengu-taunt
  {:name "Happy Waddle" :verb :emote :style :taunt
   :move-policy :slow :cooldown 1.9 :range [0 2.0]
   :stages
   [{:name :salute :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "STAY FROSTY!" :duration 2.1]
                  [:sound/play :sound/owl-chime {:at (:pos self) :pitch 1.35}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 2.0 0]) :count 10 :color (rgb "#a8f0ff")}]])}]})

(defbeing :being/pengu-tank
  {:name "Pengu-Tank"
   :tags #{:fighter :tread :frost}
   :stats {:hp 255 :poise 86 :armor 10 :speed 4.7 :run-mult 1.42 :turn-rate 310 :jump-speed 6.8 :radius 0.90 :mass 145}
   :locomotion {:gait :tread :stride 2.1 :step-height 0.18 :waddle 0.32}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/plow-bonk :ability/snowball-volley :ability/ice-drift :ability/pengu-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 92
      :form (union
              ; Glacier-blue armored snowplow half-track tank tub!
              (paint sky
                (at [0 0.54 0] (taper {:axis :y :from 1.08 :to 0.92} (box [1.28 0.54 1.10] {:round 0.13}))))
              ; Icy white front snowplow bumper bar!
              (paint ice (at [0 0.44 0.58] (rot [18 0 0] (box [1.34 0.24 0.14] {:round 0.05}))))
              ; Twin dark rubber snow-treads + silver road wheels
              (mirror :x
                (paint tread (at [0.58 0.26 0] (box [0.28 0.40 1.16] {:round 0.15}))))
              (mirror :x
                (paint snow
                  (union
                    (at [0.72 0.26 0.34]  (rot [0 0 90] (cylinder {:r 0.11 :h 0.06})))
                    (at [0.72 0.26 0.0]   (rot [0 0 90] (cylinder {:r 0.11 :h 0.06})))
                    (at [0.72 0.26 -0.34] (rot [0 0 90] (cylinder {:r 0.11 :h 0.06}))))))
              ; Plump heroic penguin pilot popping out of the turret hatch!
              (paint navy (at [0 1.28 0] (ellipsoid [0.58 0.62 0.54])))
              (paint snow (at [0 1.24 0.18] (ellipsoid [0.46 0.48 0.42])))
              ; Cozy bright tangerine winter scarf wrapped around neck!
              (paint orange (at [0 0.94 0.02] (torus {:major 0.50 :minor 0.10})))
              ; Sky-blue knit aviator helmet cap + glowing frost-visor rim!
              (paint sky  (at [0 1.66 -0.02] (ellipsoid [0.54 0.32 0.52])))
              (paint snow (at [0 1.56 0.02] (torus {:major 0.50 :minor 0.07})))
              ; Cute bright orange penguin beak + bright cheerful expressive eyes!
              (paint orange (at [0 1.24 0.58] (rot [96 0 0] (cone {:r 0.16 :h 0.30}))))
              (mirror :x
                (at [0.22 1.40 0.47]
                  (eye {:r 0.145 :pupil 0.48 :lid 0.12 :lid-tilt 8
                        :lid-color (rgb "#28436e")}))))}

     ; Bouncy white winter pom-pom bobble atop aviator hat!
     (joint :pompom {:at [0 1.96 -0.02] :role :antenna :phase 0.0}
       (part :pt-pom
         {:form (union
                  (paint orange (cylinder {:r 0.06 :h 0.12}))
                  (paint snow   (at [0 0.12 0] (sphere 0.18))))}))

     ; Fluttering tangerine scarf tails!
     (joint :scarf {:at [0.46 0.92 -0.22] :role :ear :side :left :phase 0.2}
       (part :pt-sc {:form (paint orange (rot [-16 32 -14] (box [0.16 0.10 0.46] {:round 0.04})))}))

     ; Right flipper arm hoisting an icy Snowball Scoop / Cannon!
     (joint :arm-right {:at [-0.58 1.22 0.04] :role :arm-right :side :right :phase 0.5}
       (part :pt-ar
         {:form (union
                  (paint navy (rot [0 0 28] (ellipsoid [0.16 0.34 0.14])))
                  (paint sky  (at [-0.20 -0.10 0.24] (rot [82 -10 0] (cylinder {:r 0.18 :h 0.52 :round 0.05}))))
                  (paint snow (at [-0.24 -0.14 0.50] (sphere 0.17))))}))

     ; Left flipper waving with a mini blue frost shield/paddle!
     (joint :arm-left {:at [0.58 1.22 0.04] :role :arm-left :side :left :phase 0.0}
       (part :pt-al
         {:form (union
                  (paint navy (at [0.10 0.12 0.04] (rot [0 0 -46] (ellipsoid [0.15 0.36 0.13]))))
                  (paint orange (at [0.28 0.26 0.10] (rot [0 0 -20] (cylinder {:r 0.045 :h 0.44}))))
                  (paint ice (at [0.36 0.48 0.10] (sphere 0.16))))})))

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
             [:say "BLIZZARD BARRAGE!" :duration 2.4]
             [:sound/play :sound/owl-chime {:at (:pos self) :pitch 1.1}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.8 :color (rgb "#5cc2ff")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.28 :duration 999}]]
            (<= (:dist target) 3.3)
            [[:face (:pos target)] [:cast :ability/plow-bonk {:target (:pos target)}]]
            (and (>= (:dist target) 3.8) (rng/chance 0.42))
            [[:face (:pos target)] [:cast :ability/snowball-volley {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.32 1.0) :stop-dist 5.0]])))}}
    :on {:stagger (fn [_] [[:say "BRAIN FREEZE!" :duration 1.8]])
         :death   (fn [_] [[:say "MELTED..." :duration 2.2]])}}})
`,
  },
];
