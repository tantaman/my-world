/**
 * Complete playable starter world authored in pure SCL:
 * - Procedural WebAudio sounds (`defsound`)
 * - Projectiles (`defprojectile`)
 * - Phased Action Abilities (`defability`)
 * - Articulated rigged Beings (`defbeing`):
 *   - :being/tinker-goblin (Player — biped gait, springy ears, wrench swing, bolt toss, dodge dash)
 *   - :being/furnace-golem (Boss — heavy waddle gait, springy antennae, telegraphed ground slam, 2-phase enrage)
 *   - :being/frame-spider  (Skittering ranged bot — 4-leg spider gait, ribbed pincer arms, strafing AI)
 */
export const STARTER_WORLD_SCL = `
(ns workshop.arena)

;; ── Procedural Audio ────────────────────────────────────────────────────

(defsound :sound/wrench-swing
  {:duration 0.22
   :layers [{:osc :triangle :freq [420 140] :curve :exp :env {:a 0.005 :d 0.16 :s 0.0} :gain 0.7}
            {:osc :noise :filter {:type :bandpass :freq [1800 700]} :env {:a 0.005 :d 0.12 :s 0.0} :gain 0.45}]})

(defsound :sound/bolt-toss
  {:duration 0.18
   :layers [{:osc :sine :freq [580 920] :curve :exp :env {:a 0.005 :d 0.14 :s 0.0} :gain 0.55}]})

(defsound :sound/goblin-dash
  {:duration 0.20
   :layers [{:osc :noise :filter {:type :highpass :freq [1200 400]} :env {:a 0.01 :d 0.16 :s 0.0} :gain 0.55}
            {:osc :sine :freq [240 420] :curve :exp :env {:a 0.01 :d 0.14 :s 0.0} :gain 0.4}]})

(defsound :sound/furnace-charge
  {:duration 0.75
   :layers [{:osc :saw :freq [90 190] :curve :linear :filter {:type :lowpass :freq [420 950]}
             :env {:a 0.1 :d 0.6 :s 0.2} :gain 0.5}]})

(defsound :sound/furnace-slam
  {:duration 0.95
   :layers [{:osc :sine :freq [115 28] :curve :exp :env {:a 0.005 :d 0.65 :s 0.0} :gain 0.95}
            {:osc :noise :filter {:type :lowpass :freq [980 180]} :env {:a 0.01 :d 0.75 :s 0.0} :gain 0.65}]})

(defsound :sound/furnace-roar
  {:duration 1.2
   :layers [{:osc :saw :freq [110 58] :filter {:type :lowpass :freq [720 260]}
             :env {:a 0.12 :d 0.95 :s 0.1} :gain 0.75}
            {:osc :noise :filter {:type :bandpass :freq [420 180]}
             :env {:a 0.08 :d 1.0 :s 0.0} :gain 0.5}]})

(defsound :sound/spider-zap
  {:duration 0.24
   :layers [{:osc :square :freq [760 220] :curve :exp :filter {:type :lowpass :freq [2200 600]}
             :env {:a 0.005 :d 0.2 :s 0.0} :gain 0.45}]})

;; ── Projectiles ─────────────────────────────────────────────────────────

(defprojectile :proj/hex-bolt
  {:form (paint {:color (rgb "#d4dce8") :ink (rgb "#354052") :metallic 0.65 :rim 0.5}
           (prism {:sides 6 :r 0.22 :h 0.16 :round 0.02}))
   :radius 0.26 :speed 19.0 :gravity 1.5 :lifetime 2.4
   :damage 18 :poise-damage 12 :knockback 5.0
   :color (rgb "#cfe2ff")})

(defprojectile :proj/cinder-orb
  {:form (paint {:color (rgb "#ffb71b") :ink (rgb "#5e2200")
                 :emissive (rgb "#ff6c08") :emissive-strength 0.65}
           (sphere 0.26))
   :radius 0.30 :speed 12.5 :gravity 0.8 :homing 20.0 :lifetime 3.4
   :damage 16 :poise-damage 14 :knockback 7.5
   :color (rgb "#ff9014")})

(defprojectile :proj/amber-spark
  {:form (paint {:color (rgb "#ffaa1c") :ink (rgb "#5a2800")
                 :emissive (rgb "#ff8800") :emissive-strength 0.55}
           (ellipsoid [0.16 0.16 0.30]))
   :radius 0.22 :speed 15.5 :gravity 0.0 :lifetime 2.6
   :damage 10 :poise-damage 6 :knockback 4.0
   :color (rgb "#ffaa1c")})

;; ── Player Abilities (Tinkerer Goblin) ──────────────────────────────────

(defability :ability/wrench-swing
  {:name "Wrench Cleave"
   :verb :melee :style :swing
   :move-policy :slow :move-speed-mult 0.55
   :cooldown 0.45 :range [0 2.8]
   :stages
   [{:name :windup :kind :telegraph :duration 0.09
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/wrench-swing {:at (:pos self)}]])}
    {:name :strike :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.8 1.5] (:yaw self)))]
                   [[:damage/cone {:range 3.1 :angle 115 :amount 26 :poise 28 :knockback 8.5}]
                    [:fx/emit :burst {:at hit :count 7 :color (rgb "#d4ecff")}]]))}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/bolt-toss
  {:name "Hex-Bolt Toss"
   :verb :ranged :style :shoot
   :move-policy :free
   :cooldown 0.75 :range [0 18.0]
   :stages
   [{:name :aim :kind :telegraph :duration 0.08}
    {:name :fire :kind :active :duration 0.12
     :on-start (fn [{:keys [self]}]
                 (let [dir (vrot-y [0 0 1] (:yaw self))
                       origin (v+ (:pos self) (v+ [0 1.0 0] (v* dir 0.8)))]
                   [[:projectile/fire :proj/hex-bolt {:at origin :dir dir}]
                    [:sound/play :sound/bolt-toss {:at origin}]]))}
    {:name :recover :kind :recovery :duration 0.12}]})

(defability :ability/goblin-dash
  {:name "Tinker Roll"
   :verb :dash :style :dodge
   :move-policy :free :interruptible false
   :cooldown 1.2 :range [0 4.0]
   :stages
   [{:name :dash :kind :active :duration 0.22 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/goblin-dash {:at (:pos self)}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/goblin-taunt
  {:name "Tinker Cheer"
   :verb :emote :style :taunt
   :move-policy :slow
   :cooldown 1.8 :range [0 2.0]
   :stages
   [{:name :cheer :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "TIME TO TINKER!" :duration 2.0]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 1.5 0]) :count 8 :color (rgb "#8ef043")}]])}]})

;; ── Boss & Enemy Abilities ──────────────────────────────────────────────

(defability :ability/furnace-slam
  {:name "Furnace Smash"
   :verb :melee :style :slam
   :move-policy :locked :interruptible false
   :cooldown 4.2 :range [0 4.8]
   :stages
   [{:name :telegraph :kind :telegraph :duration 0.82 :lock-facing false
     :on-start (fn [{:keys [self state target]}]
                 (let [r (if (= (:phase state) 2) 4.4 3.6)
                       aim (v+ (:pos self) (vrot-y [0 0 2.0] (:yaw self)))]
                   [[:sound/play :sound/furnace-charge {:at (:pos self)}]
                    [:fx/emit :telegraph-ring {:at aim :radius r :duration 0.82 :color (rgb "#ff6c14")}]]))}
    {:name :impact :kind :active :duration 0.28 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 4.4 3.6)
                       hit (v+ (:pos self) (vrot-y [0 0 2.0] (:yaw self)))]
                   [[:damage/sphere {:at hit :radius r :amount 28 :poise 45 :knockback 13.0}]
                    [:fx/emit :shockwave {:at hit :radius (+ r 0.6) :color (rgb "#ff9014")}]
                    [:fx/emit :smoke {:at hit :count 10}]
                    [:fx/emit :shake {:intensity 0.7 :duration 0.3}]
                    [:sound/play :sound/furnace-slam {:at hit}]]))}
    {:name :recover :kind :recovery :duration 0.72}]})

(defability :ability/cinder-belch
  {:name "Cinder Volley"
   :verb :ranged :style :volley
   :move-policy :locked
   :cooldown 5.8 :range [4.0 16.0]
   :stages
   [{:name :charge :kind :telegraph :duration 0.68
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/furnace-charge {:at (:pos self) :pitch 1.2}]
                  [:fx/emit :smoke {:at (v+ (:pos self) [0.35 2.4 0]) :count 6}]])}
    {:name :volley :kind :active :duration 0.26 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [n (if (= (:phase state) 2) 5 3)
                       spread (if (= (:phase state) 2) 64.0 42.0)
                       origin (v+ (:pos self) (v+ [0 1.05 0] (vrot-y [0 0 0.85] (:yaw self))))]
                   (conj
                     (vec
                       (for [i (range n)
                             :let [t (if (= n 1) 0 (- (/ (* i 2.0) (- n 1)) 1.0))
                                   ang (+ (:yaw self) (* t spread 0.5))
                                   dir (vrot-y [0 0.06 1] ang)]]
                         [:projectile/fire :proj/cinder-orb {:at origin :dir dir}]))
                     [:sound/play :sound/furnace-roar {:at origin :pitch 1.25 :gain 0.7}]
                     [:fx/emit :burst {:at origin :count 10 :color (rgb "#ffb71b")}]))) }
    {:name :recover :kind :recovery :duration 0.55}]})

(defability :ability/spider-zap
  {:name "Amber Zap"
   :verb :ranged :style :shoot
   :move-policy :slow
   :cooldown 2.4 :range [2.0 14.0]
   :stages
   [{:name :windup :kind :telegraph :duration 0.35}
    {:name :fire :kind :active :duration 0.16
     :on-start (fn [{:keys [self]}]
                 (let [dir (vrot-y [0 0 1] (:yaw self))
                       origin (v+ (:pos self) (v+ [0 1.2 0] (v* dir 0.6)))]
                   [[:projectile/fire :proj/amber-spark {:at origin :dir dir}]
                    [:sound/play :sound/spider-zap {:at origin}]
                    [:fx/emit :burst {:at origin :count 6 :color (rgb "#ffaa1c")}]]))}
    {:name :recover :kind :recovery :duration 0.25}]})

;; ── Playable Hero: Rigged Tinkerer Goblin ───────────────────────────────

(def lime   {:color (rgb "#8ef043") :ink (rgb "#1c5410") :shade (rgb "#5ec425") :rim 0.42})
(def horn   {:color (rgb "#f5e342") :ink (rgb "#5a4908")})
(def wrench {:color (rgb "#d4dce8") :ink (rgb "#354052") :metallic 0.55 :rim 0.5})
(def fang   {:color (rgb "#ffffff") :ink (rgb "#243022")})

(defbeing :being/tinker-goblin
  {:name "Tinkerer Goblin"
   :tags #{:player :tinker}
   :stats {:hp 140 :poise 55 :armor 6 :speed 6.0 :run-mult 1.45 :turn-rate 540 :jump-speed 8.4 :radius 0.55 :mass 48 :faction :player}
   :locomotion {:gait :biped :stride 2.1 :step-height 0.26 :waddle 0.35}
   :abilities [:ability/wrench-swing :ability/bolt-toss :ability/goblin-dash :ability/goblin-taunt]

   :body
   (part :torso
     {:role :torso :mass 22
      :form (paint lime
              (tapered-capsule {:from [0 0.46 0] :to [0 1.02 0] :r1 0.30 :r2 0.24}))}

     ; Articulated head with expressive eyes, smile, fang, and springy ears!
     (joint :neck {:at [0 1.06 0] :role :head}
       (part :head
         {:role :head :mass 12
          :form (union
                  (paint lime
                    (smooth-union 0.12
                      (at [0 0.34 0] (ellipsoid [0.50 0.44 0.45]))
                      (mirror :x (at [0.22 0.22 0.20] (sphere 0.20)))
                      (at [-0.14 0.72 0.04] (rot [0 0 36] (tapered-capsule {:from [0 0 0] :to [0 0.38 0] :r1 0.18 :r2 0.03})))
                      (at [0.04 0.74 0.0]  (rot [0 0 12] (tapered-capsule {:from [0 0 0] :to [0 0.32 0] :r1 0.15 :r2 0.03})))
                      (at [-0.28 0.64 0.08] (rot [0 0 62] (tapered-capsule {:from [0 0 0] :to [0 0.25 0] :r1 0.13 :r2 0.03})))))
                  (paint horn (at [0.16 0.76 -0.04] (rot [0 0 -16] (cone {:r 0.095 :h 0.22}))))
                  (mirror :x (at [0.19 0.38 0.38] (eye {:r 0.145 :pupil 0.48 :look [-0.08 0.05]})))
                  (paint {:color (rgb "#1c5410") :ink (rgb "#123808")}
                    (at [0 0.12 0.44] (rot [0 0 5] (capsule {:from [-0.18 0 0] :to [0.20 0.04 0] :r 0.022}))))
                  (paint fang (at [-0.14 0.06 0.45] (rot [180 0 0] (cone {:r 0.048 :h 0.10})))))}

         ; Springy floppy cartoon ears!
         (joint :ear-left {:at [0.44 0.40 -0.02] :role :ear :side :left :phase 0.0}
           (part :ear-l {:form (paint lime (rot [0 -10 24] (tapered-capsule {:from [0 0 0] :to [0.48 0.16 -0.06] :r1 0.16 :r2 0.035})))}))
         (joint :ear-right {:at [-0.44 0.40 -0.02] :role :ear :side :right :phase 0.5}
           (part :ear-r {:form (paint lime (rot [0 10 -24] (tapered-capsule {:from [0 0 0] :to [-0.48 0.16 -0.06] :r1 0.16 :r2 0.035})))}))))

     ; Right arm clutching the iconic cartoon silver C-wrench!
     (joint :arm-right {:at [-0.28 0.94 0.02] :role :arm-right :side :right :phase 0.5}
       (part :arm-r
         {:form (union
                  (paint lime
                    (smooth-union 0.08
                      (capsule {:from [0 0 0] :to [-0.20 -0.26 0.16] :r 0.105})
                      (at [-0.22 -0.28 0.20] (sphere 0.135))))
                  (paint wrench
                    (at [-0.24 -0.26 0.28]
                      (rot [72 0 10]
                        (union
                          (box [0.11 0.72 0.08] {:round 0.025})
                          (subtract
                            (at [0 0.42 0] (rot [90 0 0] (cylinder {:r 0.20 :h 0.09 :round 0.02})))
                            (at [0.02 0.52 0] (box [0.15 0.26 0.22])))
                          (subtract
                            (at [0 -0.42 0] (rot [90 0 0] (cylinder {:r 0.18 :h 0.09 :round 0.02})))
                            (at [-0.02 -0.52 0] (box [0.14 0.24 0.22]))))))))}
         (socket :weapon {:at [-0.24 -0.26 0.75] :dir [0 0 1] :role :weapon})))

     ; Left arm
     (joint :arm-left {:at [0.28 0.94 0.02] :role :arm-left :side :left :phase 0.0}
       (part :arm-l
         {:form (paint lime
                  (smooth-union 0.08
                    (capsule {:from [0 0 0] :to [0.20 -0.26 0.10] :r 0.105})
                    (at [0.22 -0.28 0.13] (sphere 0.13))))}))

     ; Articulated legs & big cartoon feet
     (joint :leg-left {:at [0.16 0.46 0] :role :leg :side :left :phase 0.0}
       (part :leg-l
         {:form (paint lime
                  (smooth-union 0.07
                    (tapered-capsule {:from [0 0 0] :to [0.04 -0.34 0] :r1 0.13 :r2 0.11})
                    (at [0.06 -0.38 0.09] (ellipsoid [0.16 0.10 0.25]))))}))
     (joint :leg-right {:at [-0.16 0.46 0] :role :leg :side :right :phase 0.5}
       (part :leg-r
         {:form (paint lime
                  (smooth-union 0.07
                    (tapered-capsule {:from [0 0 0] :to [-0.04 -0.34 0] :r1 0.13 :r2 0.11})
                    (at [-0.06 -0.38 0.09] (ellipsoid [0.16 0.10 0.25]))))})))})

;; ── Boss Monster: Rigged Furnace Golem ──────────────────────────────────

(def plum  {:color (rgb "#847896") :ink (rgb "#241d2e") :rim 0.4})
(def steel {:color (rgb "#a8a3b3") :ink (rgb "#2a2634") :metallic 0.38 :rim 0.45})
(def coal  {:color (rgb "#2d2633") :ink (rgb "#16111c")})
(def ember {:color (rgb "#ffb71b") :ink (rgb "#4d2700")
            :emissive (rgb "#ff9008") :emissive-strength 0.35})

(defbeing :being/furnace-golem
  {:name "Furnace Golem"
   :tags #{:boss :construct :fire}
   :stats {:hp 320 :poise 95 :armor 12 :speed 3.4 :turn-rate 160 :jump-speed 6.0 :radius 1.25 :mass 220 :faction :enemy}
   :locomotion {:gait :waddle :stride 2.6 :step-height 0.34 :waddle 1.2}
   :senses {:vision-range 28 :aggro-radius 24}
   :abilities [:ability/furnace-slam :ability/cinder-belch]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 140
      :form (union
              (paint plum
                (smooth-union 0.14
                  (taper {:axis :y :from 1.18 :to 0.82}
                    (at [0 1.28 0] (box [1.30 1.26 1.06] {:round 0.28})))
                  (at [0.36 2.02 -0.02] (cylinder {:r 0.24 :h 0.46 :round 0.04}))
                  (at [0.36 2.26 -0.02] (torus {:major 0.23 :minor 0.055}))))
              ; Furnace mouth & glowing golden grate slats
              (paint coal
                (at [0 0.90 0.50]
                  (taper {:axis :y :from 1.15 :to 0.85}
                    (box [0.68 0.56 0.16] {:round 0.05}))))
              (union
                (for [i (range 4)
                      :let [x (lerp -0.21 0.21 (/ i 3.0))]]
                  (paint ember (at [x 0.88 0.56] (box [0.075 0.42 0.08] {:round 0.02}))))
                (paint ember (at [0 1.14 0.55] (box [0.54 0.08 0.08] {:round 0.02}))))
              ; Grumpy half-lidded eyes
              (mirror :x
                (at [0.27 1.50 0.46]
                  (eye {:r 0.145 :pupil 0.54 :lid 0.48 :lid-tilt -6 :lid-color (rgb "#847896")}))))}

     ; Springy roof antennae that wobble on every waddle & slam!
     (joint :antenna-a {:at [-0.36 2.02 -0.04] :role :antenna :side :right :phase 0.0}
       (part :ant-a {:form (paint steel (tapered-capsule {:from [0 0 0] :to [-0.04 0.42 0] :r1 0.048 :r2 0.026}))}))
     (joint :antenna-b {:at [-0.22 1.98 -0.08] :role :antenna :side :right :phase 0.4}
       (part :ant-b {:form (paint steel (tapered-capsule {:from [0 0 0] :to [0 0.28 0] :r1 0.042 :r2 0.022}))}))

     ; Massive chunky articulated arm/leg pillars (both walk waddle AND raise overhead for slams!)
     (joint :arm-left {:at [0.78 1.18 0.02] :role :arm-left :side :left :phase 0.0}
       (part :limb-l
         {:form (union
                  (paint steel (rot [0 0 90] (cylinder {:r 0.28 :h 0.34 :round 0.08})))
                  (paint coal (at [0.05 -0.20 0.03] (cylinder {:r 0.21 :h 0.10 :round 0.02})))
                  (paint plum (at [0.08 -0.68 0.03]
                                (taper {:axis :y :from 1.18 :to 0.72}
                                  (box [0.54 0.94 0.56] {:round 0.12})))))}))

     (joint :arm-right {:at [-0.78 1.18 0.02] :role :arm-right :side :right :phase 0.5}
       (part :limb-r
         {:form (union
                  (paint steel (rot [0 0 90] (cylinder {:r 0.28 :h 0.34 :round 0.08})))
                  (paint coal (at [-0.05 -0.20 0.03] (cylinder {:r 0.21 :h 0.10 :round 0.02})))
                  (paint plum (at [-0.08 -0.68 0.03]
                                (taper {:axis :y :from 1.18 :to 0.72}
                                  (box [0.54 0.94 0.56] {:round 0.12})))))})))

   :brain
   {:initial :idle
    :tick-rate 8
    :states
    {:idle
     {:transitions [{:when (fn [{:keys [target]}] (some? target)) :to :combat}]}

     :combat
     {:tick
      (fn [{:keys [self state target]}]
        (cond
          (nil? target)
          [[:move/stop] [:goto :idle]]

          (and (= (:phase state) 1) (< (:hp-ratio self) 0.5))
          [[:goto :enrage]]

          (<= (:dist target) 4.4)
          [[:face (:pos target)]
           [:cast :ability/furnace-slam {:target (:pos target)}]]

          (and (>= (:dist target) 5.5) (<= (:dist target) 14.0) (rng/chance 0.30))
          [[:face (:pos target)]
           [:cast :ability/cinder-belch {:target (:pos target)}]]

          :else
          [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.38 1.0) :stop-dist 2.6]]))}

     :enrage
     {:enter
      (fn [{:keys [self]}]
        [[:state/assoc :phase 2]
         [:move/stop]
         [:say "STOKED TO THE BRIM!" :duration 3.0]
         [:sound/play :sound/furnace-roar {:at (:pos self) :pitch 0.85}]
         [:fx/emit :shockwave {:at (:pos self) :radius 6.0 :color (rgb "#ff6c14")}]
         [:fx/emit :smoke {:at (v+ (:pos self) [0.35 2.4 0]) :count 12}]
         [:buff/apply (:id self) {:stat :speed :mult 1.35 :duration 999}]])
      :tick
      (fn [{:keys [self]}]
        (when (>= (:state-time self) 1.1)
          [[:goto :combat]]))}}

    :on
    {:stagger
     (fn [{:keys [self]}]
       [[:say "CLANG... DIZZY!" :duration 2.0]
        [:fx/emit :smoke {:at (v+ (:pos self) [0.35 2.4 0]) :count 8}]])
     :death
     (fn [{:keys [self]}]
       [[:say "FURNACE... OUT..." :duration 2.5]
        [:sound/play :sound/furnace-slam {:at (:pos self) :pitch 0.65}]
        [:fx/emit :shockwave {:at (:pos self) :radius 7.5 :color (rgb "#ffb71b")}]])}}})

;; ── Bonus Enemy: Rigged 4-Legged Frame-Spider Bot ───────────────────────

(def orange {:color (rgb "#ff9412") :ink (rgb "#632e04") :shade (rgb "#db6a08") :rim 0.45})
(def bronze {:color (rgb "#c98b34") :ink (rgb "#4d2d06") :metallic 0.25 :rim 0.35})

(defbeing :being/frame-spider
  {:name "Frame-Spider Bot"
   :tags #{:enemy :construct :spider}
   :stats {:hp 95 :poise 40 :armor 4 :speed 4.5 :turn-rate 260 :jump-speed 6.5 :radius 0.85 :mass 75 :faction :enemy}
   :locomotion {:gait :spider :stride 1.9 :step-height 0.26}
   :senses {:vision-range 24 :aggro-radius 22}
   :abilities [:ability/spider-zap]

   :body
   (part :torso
     {:role :torso :mass 35
      :form (union
              (paint orange
                (union
                  (subtract
                    (at [0 1.34 0] (box [1.28 1.08 0.34] {:round 0.08}))
                    (at [0 1.36 0] (box [0.92 0.72 0.52] {:round 0.04})))
                  (at [0 0.70 0] (ellipsoid [0.38 0.20 0.28]))
                  (at [0.20 1.92 0] (box [0.40 0.11 0.22] {:round 0.04}))))
              (mirror :x
                (at [0.15 0.86 0.17]
                  (eye {:r 0.105 :pupil 0.5 :lid 0.38 :lid-tilt 8 :lid-color (rgb "#ff9412")}))))}

     ; Springy paddle antennae
     (joint :ant-1 {:at [0.14 1.98 0] :role :antenna :side :left :phase 0.0}
       (part :a1 {:form (paint orange (union (tapered-capsule {:from [0 0 0] :to [-0.04 0.38 0] :r1 0.032 :r2 0.02})
                                             (at [-0.05 0.45 0] (ellipsoid [0.055 0.12 0.035]))))}))
     (joint :ant-2 {:at [0.30 1.98 0] :role :antenna :side :left :phase 0.4}
       (part :a2 {:form (paint orange (union (tapered-capsule {:from [0 0 0] :to [0.04 0.24 0] :r1 0.028 :r2 0.018})
                                             (at [0.05 0.30 0] (ellipsoid [0.045 0.08 0.035]))))}))

     ; Articulated ribbed tentacle arms with pincer claws!
     (joint :arm-left {:at [0.64 1.18 0.04] :role :arm-left :side :left :phase 0.0}
       (part :sp-arm-l
         {:form (union
                  (paint bronze (ribbed-tube {:points [[0 0 0] [0.28 0.02 0.18] [0.44 0.26 0.28]] :r 0.08 :ribs 8 :amp 0.15}))
                  (paint orange (at [0.48 0.30 0.28] (sphere 0.11))))}))
     (joint :arm-right {:at [-0.64 1.18 0.04] :role :arm-right :side :right :phase 0.5}
       (part :sp-arm-r
         {:form (union
                  (paint bronze (ribbed-tube {:points [[0 0 0] [-0.28 0.02 0.18] [-0.44 0.26 0.28]] :r 0.08 :ribs 8 :amp 0.15}))
                  (paint orange (at [-0.48 0.30 0.28] (sphere 0.11))))}))

     ; 4 phase-offset spider legs (driven automatically by :gait :spider!)
     (joint :leg-fl {:at [ 0.30 0.68  0.10] :role :leg :side :left  :phase 0.0}
       (part :lfl {:form (paint orange (smooth-union 0.07 (capsule {:from [0 0 0] :to [0.30 -0.10 0.22] :r 0.095})
                                                          (tapered-capsule {:from [0.30 -0.10 0.22] :to [0.40 -0.64 0.32] :r1 0.12 :r2 0.085})))}))
     (joint :leg-fr {:at [-0.30 0.68  0.10] :role :leg :side :right :phase 0.5}
       (part :lfr {:form (paint orange (smooth-union 0.07 (capsule {:from [0 0 0] :to [-0.30 -0.10 0.22] :r 0.095})
                                                          (tapered-capsule {:from [-0.30 -0.10 0.22] :to [-0.40 -0.64 0.32] :r1 0.12 :r2 0.085})))}))
     (joint :leg-bl {:at [ 0.28 0.68 -0.10] :role :leg :side :left  :phase 0.5}
       (part :lbl {:form (paint orange (smooth-union 0.07 (capsule {:from [0 0 0] :to [0.24 -0.10 -0.22] :r 0.09})
                                                          (tapered-capsule {:from [0.24 -0.10 -0.22] :to [0.32 -0.64 -0.30] :r1 0.11 :r2 0.08})))}))
     (joint :leg-br {:at [-0.28 0.68 -0.10] :role :leg :side :right :phase 0.0}
       (part :lbr {:form (paint orange (smooth-union 0.07 (capsule {:from [0 0 0] :to [-0.24 -0.10 -0.22] :r 0.09})
                                                          (tapered-capsule {:from [-0.24 -0.10 -0.22] :to [-0.32 -0.64 -0.30] :r1 0.11 :r2 0.08})))})))

   :brain
   {:initial :skitter
    :tick-rate 8
    :states
    {:skitter
     {:tick
      (fn [{:keys [target]}]
        (when (some? target)
          (cond
            (and (<= (:dist target) 12.0) (rng/chance 0.28))
            [[:face (:pos target)]
             [:cast :ability/spider-zap {:target (:pos target)}]]

            :else
            [[:move/strafe (:pos target) :dir :right :dist 7.5]])))}}}})

;; ── Initial Arena Setup ─────────────────────────────────────────────────

(world/spawn :being/tinker-goblin {:at [0 0 5.5] :yaw 180 :player? true})
(world/spawn :being/furnace-golem {:at [0 0 -4.0] :yaw 0 :tag :encounter})
`;

export const AGENT_SNIPPET_DEFAULT = `; Live Agent Console — run SCL directly in the live arena (⌘↵)!
; Examples:
;   (world/spawn :being/frame-spider {:at [4.5 0 -2] :yaw -35 :tag :encounter})
;   (world/clear-tag :encounter)
;   (world/blueprints)

(world/spawn :being/frame-spider {:at [4.5 0 -2.0] :yaw -35 :tag :encounter})
`;
