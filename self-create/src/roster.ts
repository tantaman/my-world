import { EXTRA_ROSTER } from './roster-extra.ts';

export interface RosterEntry {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly gait: string;
  readonly color: string;
  readonly ink: string;
  readonly blurb: string;
  readonly stats: {
    readonly hp: number;
    readonly speed: number;
    readonly poise: number;
    readonly power: number; // 1..10 summary bar for character select
  };
  readonly moves: {
    readonly primary: string;
    readonly secondary: string;
    readonly dash: string;
  };
  readonly source: string;
}

export const SHARED_AUDIO_SCL = `
(ns workshop.roster)

;; ── Shared Procedural WebAudio Library ──────────────────────────────────

(defsound :sound/wrench-swing
  {:duration 0.22
   :layers [{:osc :triangle :freq [420 140] :curve :exp :env {:a 0.005 :d 0.16 :s 0.0} :gain 0.7}
            {:osc :noise :filter {:type :bandpass :freq [1800 700]} :env {:a 0.005 :d 0.12 :s 0.0} :gain 0.45}]})

(defsound :sound/bolt-toss
  {:duration 0.18
   :layers [{:osc :sine :freq [580 920] :curve :exp :env {:a 0.005 :d 0.14 :s 0.0} :gain 0.55}]})

(defsound :sound/dash-whoosh
  {:duration 0.20
   :layers [{:osc :noise :filter {:type :highpass :freq [1200 400]} :env {:a 0.01 :d 0.16 :s 0.0} :gain 0.55}
            {:osc :sine :freq [240 420] :curve :exp :env {:a 0.01 :d 0.14 :s 0.0} :gain 0.4}]})

(defsound :sound/heavy-charge
  {:duration 0.75
   :layers [{:osc :saw :freq [90 190] :curve :linear :filter {:type :lowpass :freq [420 950]}
             :env {:a 0.1 :d 0.6 :s 0.2} :gain 0.48}]})

(defsound :sound/heavy-slam
  {:duration 0.90
   :layers [{:osc :sine :freq [115 28] :curve :exp :env {:a 0.005 :d 0.62 :s 0.0} :gain 0.95}
            {:osc :noise :filter {:type :lowpass :freq [980 180]} :env {:a 0.01 :d 0.70 :s 0.0} :gain 0.62}]})

(defsound :sound/boss-roar
  {:duration 1.10
   :layers [{:osc :saw :freq [115 58] :filter {:type :lowpass :freq [740 260]}
             :env {:a 0.10 :d 0.88 :s 0.1} :gain 0.70}
            {:osc :noise :filter {:type :bandpass :freq [420 180]}
             :env {:a 0.08 :d 0.92 :s 0.0} :gain 0.45}]})

(defsound :sound/electric-zap
  {:duration 0.24
   :layers [{:osc :square :freq [820 210] :curve :exp :filter {:type :lowpass :freq [2400 620]}
             :env {:a 0.004 :d 0.20 :s 0.0} :gain 0.42}]})

(defsound :sound/pipe-clang
  {:duration 0.34
   :layers [{:osc :triangle :freq [520 260] :curve :exp :env {:a 0.004 :d 0.28 :s 0.0} :gain 0.7}
            {:osc :square :freq [880 620] :curve :exp :filter {:type :bandpass :freq [1400 900]}
             :env {:a 0.003 :d 0.20 :s 0.0} :gain 0.35}]})

(defsound :sound/bark
  {:duration 0.22
   :layers [{:osc :saw :freq [320 520] :curve :exp :filter {:type :bandpass :freq [1100 600]}
             :env {:a 0.01 :d 0.16 :s 0.0} :gain 0.58}]})

(defsound :sound/spore-pop
  {:duration 0.30
   :layers [{:osc :sine :freq [180 460] :curve :exp :env {:a 0.01 :d 0.22 :s 0.0} :gain 0.55}
            {:osc :noise :filter {:type :lowpass :freq [700 220]} :env {:a 0.01 :d 0.24 :s 0.0} :gain 0.35}]})

(defsound :sound/toaster-ding
  {:duration 0.42
   :layers [{:osc :sine :freq [1320 1310] :curve :linear :env {:a 0.002 :d 0.38 :s 0.0} :gain 0.55}
            {:osc :triangle :freq [2640 2600] :curve :linear :env {:a 0.002 :d 0.22 :s 0.0} :gain 0.25}]})

(defsound :sound/bubble-pop
  {:duration 0.22
   :layers [{:osc :sine :freq [240 880] :curve :exp :env {:a 0.004 :d 0.14 :s 0.0} :gain 0.62}
            {:osc :noise :filter {:type :bandpass :freq [1400 900]} :env {:a 0.004 :d 0.06 :s 0.0} :gain 0.28}]})

(defsound :sound/owl-chime
  {:duration 0.48
   :layers [{:osc :triangle :freq [660 880] :curve :exp :env {:a 0.006 :d 0.40 :s 0.0} :gain 0.50}
            {:osc :sine :freq [1320 1320] :curve :linear :env {:a 0.01 :d 0.35 :s 0.0} :gain 0.24}]})

(defsound :sound/bass-drop
  {:duration 0.80
   :layers [{:osc :sine :freq [150 32] :curve :exp :env {:a 0.005 :d 0.68 :s 0.0} :gain 0.95}
            {:osc :saw :freq [95 36] :curve :exp :filter {:type :lowpass :freq [620 140]}
             :env {:a 0.008 :d 0.45 :s 0.0} :gain 0.45}]})
`;

const BASE_ROSTER: readonly RosterEntry[] = [
  // ── 1. Tinkerer Goblin ─────────────────────────────────────────────────
  {
    id: 'being/tinker-goblin',
    name: 'Tinkerer Goblin',
    role: 'Agile Brawler',
    gait: 'Biped',
    color: '#8ef043',
    ink: '#1c5410',
    blurb: 'Nimble workshop scrapper armed with a hefty C-wrench and flying hex-bolts.',
    stats: { hp: 220, speed: 6.2, poise: 70, power: 7 },
    moves: { primary: 'Wrench Cleave', secondary: 'Hex-Bolt Toss', dash: 'Tinker Roll' },
    source: `
(ns workshop.goblin)

(def lime   {:color (rgb "#8ef043") :ink (rgb "#1c5410") :shade (rgb "#5ec425") :rim 0.42})
(def horn   {:color (rgb "#f5e342") :ink (rgb "#5a4908")})
(def wrench {:color (rgb "#d4dce8") :ink (rgb "#354052") :metallic 0.55 :rim 0.5})
(def fang   {:color (rgb "#ffffff") :ink (rgb "#243022")})

(defprojectile :proj/hex-bolt
  {:form (paint wrench (prism {:sides 6 :r 0.22 :h 0.16 :round 0.02}))
   :radius 0.26 :speed 19.0 :gravity 1.4 :lifetime 2.4
   :damage 18 :poise-damage 14 :knockback 5.0
   :color (rgb "#cfe2ff")})

(defability :ability/wrench-swing
  {:name "Wrench Cleave" :verb :melee :style :swing
   :move-policy :slow :move-speed-mult 0.55
   :cooldown 0.46 :range [0 3.0]
   :stages
   [{:name :windup :kind :telegraph :duration 0.09
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/wrench-swing {:at (:pos self)}]])}
    {:name :strike :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.8 1.5] (:yaw self)))]
                   [[:damage/cone {:range 3.1 :angle 115 :amount 26 :poise 28 :knockback 8.5}]
                    [:fx/emit :burst {:at hit :count 7 :color (rgb "#d4ecff")}]]))}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/bolt-toss
  {:name "Hex-Bolt Toss" :verb :ranged :style :shoot
   :move-policy :free :cooldown 0.85 :range [0 18.0]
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
  {:name "Tinker Roll" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.2 :range [0 4.0]
   :stages
   [{:name :dash :kind :active :duration 0.22 :lock-facing true
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/dash-whoosh {:at (:pos self)}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/goblin-taunt
  {:name "Tinker Cheer" :verb :emote :style :taunt
   :move-policy :slow :cooldown 1.8 :range [0 2.0]
   :stages
   [{:name :cheer :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "TIME TO TINKER!" :duration 2.0]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 1.5 0]) :count 8 :color (rgb "#8ef043")}]])}]})

(defbeing :being/tinker-goblin
  {:name "Tinkerer Goblin"
   :tags #{:fighter :tinker}
   :stats {:hp 220 :poise 70 :armor 6 :speed 6.2 :run-mult 1.45 :turn-rate 540 :jump-speed 8.4 :radius 0.58 :mass 52}
   :locomotion {:gait :biped :stride 2.1 :step-height 0.26 :waddle 0.35}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/wrench-swing :ability/bolt-toss :ability/goblin-dash :ability/goblin-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 22
      :form (paint lime (tapered-capsule {:from [0 0.46 0] :to [0 1.02 0] :r1 0.30 :r2 0.24}))}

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
         (joint :ear-left {:at [0.44 0.40 -0.02] :role :ear :side :left :phase 0.0}
           (part :ear-l {:form (paint lime (rot [0 -10 24] (tapered-capsule {:from [0 0 0] :to [0.48 0.16 -0.06] :r1 0.16 :r2 0.035})))}))
         (joint :ear-right {:at [-0.44 0.40 -0.02] :role :ear :side :right :phase 0.5}
           (part :ear-r {:form (paint lime (rot [0 10 -24] (tapered-capsule {:from [0 0 0] :to [-0.48 0.16 -0.06] :r1 0.16 :r2 0.035})))}))))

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
                            (at [-0.02 -0.52 0] (box [0.14 0.24 0.22]))))))))}))

     (joint :arm-left {:at [0.28 0.94 0.02] :role :arm-left :side :left :phase 0.0}
       (part :arm-l
         {:form (paint lime (smooth-union 0.08
                  (capsule {:from [0 0 0] :to [0.20 -0.26 0.10] :r 0.105})
                  (at [0.22 -0.28 0.13] (sphere 0.13))))}))

     (joint :leg-left {:at [0.16 0.46 0] :role :leg :side :left :phase 0.0}
       (part :leg-l
         {:form (paint lime (smooth-union 0.07
                  (tapered-capsule {:from [0 0 0] :to [0.04 -0.34 0] :r1 0.13 :r2 0.11})
                  (at [0.06 -0.38 0.09] (ellipsoid [0.16 0.10 0.25]))))}))
     (joint :leg-right {:at [-0.16 0.46 0] :role :leg :side :right :phase 0.5}
       (part :leg-r
         {:form (paint lime (smooth-union 0.07
                  (tapered-capsule {:from [0 0 0] :to [-0.04 -0.34 0] :r1 0.13 :r2 0.11})
                  (at [-0.06 -0.38 0.09] (ellipsoid [0.16 0.10 0.25]))))})))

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
             [:say "OVERCLOCKED WRENCH!" :duration 2.4]
             [:buff/apply (:id self) {:stat :speed :mult 1.25 :duration 999}]
             [:fx/emit :shockwave {:at (:pos self) :radius 3.5 :color (rgb "#8ef043")}]]

            (<= (:dist target) 3.0)
            [[:face (:pos target)]
             [:cast :ability/wrench-swing {:target (:pos target)}]]

            (and (>= (:dist target) 4.2) (rng/chance 0.26))
            [[:face (:pos target)]
             [:cast :ability/bolt-toss {:target (:pos target)}]]

            (and (>= (:dist target) 5.5) (rng/chance 0.12))
            [[:face (:pos target)]
             [:cast :ability/goblin-dash {:target (:pos target)}]]

            :else
            [[:move/toward (:pos target) :speed 1.05 :stop-dist 2.0]])))}}
    :on {:stagger (fn [_] [[:say "WHOA, STARS!" :duration 1.8]])
         :death   (fn [_] [[:say "MY WRENCH...!" :duration 2.2]])}}})
`,
  },

  // ── 2. Furnace Golem ───────────────────────────────────────────────────
  {
    id: 'being/furnace-golem',
    name: 'Furnace Golem',
    role: 'Heavy Juggernaut',
    gait: 'Waddle',
    color: '#847896',
    ink: '#241d2e',
    blurb: 'Grumpy cast-iron furnace that crushes foes with glowing slams and magma volleys.',
    stats: { hp: 320, speed: 3.6, poise: 105, power: 9 },
    moves: { primary: 'Furnace Smash', secondary: 'Cinder Volley', dash: 'Steam Surge' },
    source: `
(ns workshop.furnace)

(def plum  {:color (rgb "#847896") :ink (rgb "#241d2e") :rim 0.4})
(def steel {:color (rgb "#a8a3b3") :ink (rgb "#2a2634") :metallic 0.38 :rim 0.45})
(def coal  {:color (rgb "#2d2633") :ink (rgb "#16111c")})
(def ember {:color (rgb "#ffb71b") :ink (rgb "#4d2700")
            :emissive (rgb "#ff9008") :emissive-strength 0.35})

(defprojectile :proj/cinder-orb
  {:form (paint {:color (rgb "#ffb71b") :ink (rgb "#5e2200")
                 :emissive (rgb "#ff6c08") :emissive-strength 0.65}
           (sphere 0.26))
   :radius 0.30 :speed 12.5 :gravity 0.8 :homing 20.0 :lifetime 3.4
   :damage 16 :poise-damage 14 :knockback 7.5
   :color (rgb "#ff9014")})

(defability :ability/furnace-slam
  {:name "Furnace Smash" :verb :melee :style :slam
   :move-policy :locked :interruptible false :cooldown 3.6 :range [0 4.8]
   :stages
   [{:name :telegraph :kind :telegraph :duration 0.78 :lock-facing false
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 4.4 3.6)
                       aim (v+ (:pos self) (vrot-y [0 0 2.0] (:yaw self)))]
                   [[:sound/play :sound/heavy-charge {:at (:pos self)}]
                    [:fx/emit :telegraph-ring {:at aim :radius r :duration 0.78 :color (rgb "#ff6c14")}]]))}
    {:name :impact :kind :active :duration 0.28 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 4.4 3.6)
                       hit (v+ (:pos self) (vrot-y [0 0 2.0] (:yaw self)))]
                   [[:damage/sphere {:at hit :radius r :amount 34 :poise 48 :knockback 13.0}]
                    [:fx/emit :shockwave {:at hit :radius (+ r 0.6) :color (rgb "#ff9014")}]
                    [:fx/emit :smoke {:at hit :count 10}]
                    [:fx/emit :shake {:intensity 0.7 :duration 0.3}]
                    [:sound/play :sound/heavy-slam {:at hit}]]))}
    {:name :recover :kind :recovery :duration 0.65}]})

(defability :ability/cinder-belch
  {:name "Cinder Volley" :verb :ranged :style :volley
   :move-policy :locked :cooldown 4.8 :range [4.0 16.0]
   :stages
   [{:name :charge :kind :telegraph :duration 0.62
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/heavy-charge {:at (:pos self) :pitch 1.2}]
                  [:fx/emit :smoke {:at (v+ (:pos self) [0.35 2.4 0]) :count 6}]])}
    {:name :volley :kind :active :duration 0.24 :lock-facing true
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
                     [:sound/play :sound/boss-roar {:at origin :pitch 1.25 :gain 0.7}]
                     [:fx/emit :burst {:at origin :count 10 :color (rgb "#ffb71b")}])))}
    {:name :recover :kind :recovery :duration 0.50}]})

(defability :ability/steam-surge
  {:name "Steam Surge" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 2.4 :range [0 5.0]
   :stages
   [{:name :dash :kind :active :duration 0.28 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 0.6}]
                  [:fx/emit :smoke {:at (v+ (:pos self) [0.35 2.3 0]) :count 8}]])}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/furnace-taunt
  {:name "Stoke Roar" :verb :emote :style :roar
   :move-policy :locked :cooldown 2.5 :range [0 2.0]
   :stages
   [{:name :roar :kind :active :duration 0.65
     :on-start (fn [{:keys [self]}]
                 [[:say "CHOO-CHOO, CHUMP!" :duration 2.2]
                  [:sound/play :sound/boss-roar {:at (:pos self)}]
                  [:fx/emit :smoke {:at (v+ (:pos self) [0.35 2.4 0]) :count 10}]])}]})

(defbeing :being/furnace-golem
  {:name "Furnace Golem"
   :tags #{:fighter :boss :construct :fire}
   :stats {:hp 320 :poise 105 :armor 14 :speed 3.6 :turn-rate 165 :jump-speed 6.0 :radius 1.22 :mass 220}
   :locomotion {:gait :waddle :stride 2.6 :step-height 0.34 :waddle 1.2}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/furnace-slam :ability/cinder-belch :ability/steam-surge :ability/furnace-taunt]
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
              (paint coal (at [0 0.90 0.50] (taper {:axis :y :from 1.15 :to 0.85} (box [0.68 0.56 0.16] {:round 0.05}))))
              (union
                (for [i (range 4) :let [x (lerp -0.21 0.21 (/ i 3.0))]]
                  (paint ember (at [x 0.88 0.56] (box [0.075 0.42 0.08] {:round 0.02}))))
                (paint ember (at [0 1.14 0.55] (box [0.54 0.08 0.08] {:round 0.02}))))
              (mirror :x (at [0.27 1.50 0.46] (eye {:r 0.145 :pupil 0.54 :lid 0.48 :lid-tilt -6 :lid-color (rgb "#847896")}))))}

     (joint :antenna-a {:at [-0.36 2.02 -0.04] :role :antenna :side :right :phase 0.0}
       (part :ant-a {:form (paint steel (tapered-capsule {:from [0 0 0] :to [-0.04 0.42 0] :r1 0.048 :r2 0.026}))}))
     (joint :antenna-b {:at [-0.22 1.98 -0.08] :role :antenna :side :right :phase 0.4}
       (part :ant-b {:form (paint steel (tapered-capsule {:from [0 0 0] :to [0 0.28 0] :r1 0.042 :r2 0.022}))}))

     (joint :arm-left {:at [0.78 1.18 0.02] :role :arm-left :side :left :phase 0.0}
       (part :limb-l
         {:form (union
                  (paint steel (rot [0 0 90] (cylinder {:r 0.28 :h 0.34 :round 0.08})))
                  (paint coal (at [0.05 -0.20 0.03] (cylinder {:r 0.21 :h 0.10 :round 0.02})))
                  (paint plum (at [0.08 -0.68 0.03] (taper {:axis :y :from 1.18 :to 0.72} (box [0.54 0.94 0.56] {:round 0.12})))))}))
     (joint :arm-right {:at [-0.78 1.18 0.02] :role :arm-right :side :right :phase 0.5}
       (part :limb-r
         {:form (union
                  (paint steel (rot [0 0 90] (cylinder {:r 0.28 :h 0.34 :round 0.08})))
                  (paint coal (at [-0.05 -0.20 0.03] (cylinder {:r 0.21 :h 0.10 :round 0.02})))
                  (paint plum (at [-0.08 -0.68 0.03] (taper {:axis :y :from 1.18 :to 0.72} (box [0.54 0.94 0.56] {:round 0.12})))))})))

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
          [[:face (:pos target)] [:cast :ability/furnace-slam {:target (:pos target)}]]
          (and (>= (:dist target) 5.2) (<= (:dist target) 15.0) (rng/chance 0.30))
          [[:face (:pos target)] [:cast :ability/cinder-belch {:target (:pos target)}]]
          :else
          [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.38 1.0) :stop-dist 2.6]]))}
     :enrage
     {:enter
      (fn [{:keys [self]}]
        [[:state/assoc :phase 2] [:move/stop]
         [:say "STOKED TO THE BRIM!" :duration 3.0]
         [:sound/play :sound/boss-roar {:at (:pos self) :pitch 0.85}]
         [:fx/emit :shockwave {:at (:pos self) :radius 6.0 :color (rgb "#ff6c14")}]
         [:fx/emit :smoke {:at (v+ (:pos self) [0.35 2.4 0]) :count 12}]
         [:buff/apply (:id self) {:stat :speed :mult 1.35 :duration 999}]])
      :tick (fn [{:keys [self]}] (when (>= (:state-time self) 1.0) [[:goto :combat]]))}}
    :on {:stagger (fn [{:keys [self]}] [[:say "CLANG... DIZZY!" :duration 2.0]
                                        [:fx/emit :smoke {:at (v+ (:pos self) [0.35 2.4 0]) :count 8}]])
         :death   (fn [{:keys [self]}] [[:say "FURNACE... OUT..." :duration 2.5]
                                        [:sound/play :sound/heavy-slam {:at (:pos self) :pitch 0.65}]
                                        [:fx/emit :shockwave {:at (:pos self) :radius 7.0 :color (rgb "#ffb71b")}]])}}})
`,
  },

  // ── 3. Frame-Spider Bot ────────────────────────────────────────────────
  {
    id: 'being/frame-spider',
    name: 'Frame-Spider Bot',
    role: 'Skittering Zoner',
    gait: 'Spider',
    color: '#ff9412',
    ink: '#632e04',
    blurb: 'Hollow-framed arachnid with corrugated pincer tentacles that strafes and zaps.',
    stats: { hp: 210, speed: 5.4, poise: 65, power: 6 },
    moves: { primary: 'Pincer Snap', secondary: 'Amber Zap', dash: 'Skitter Hop' },
    source: `
(ns workshop.spider)

(def orange {:color (rgb "#ff9412") :ink (rgb "#632e04") :shade (rgb "#db6a08") :rim 0.45})
(def bronze {:color (rgb "#c98b34") :ink (rgb "#4d2d06") :metallic 0.25 :rim 0.35})

(defprojectile :proj/amber-spark
  {:form (paint {:color (rgb "#ffaa1c") :ink (rgb "#5a2800")
                 :emissive (rgb "#ff8800") :emissive-strength 0.55}
           (ellipsoid [0.16 0.16 0.30]))
   :radius 0.24 :speed 16.5 :gravity 0.0 :lifetime 2.6
   :damage 15 :poise-damage 10 :knockback 4.5
   :color (rgb "#ffaa1c")})

(defability :ability/pincer-snap
  {:name "Pincer Snap" :verb :melee :style :swing
   :move-policy :slow :cooldown 0.62 :range [0 3.2]
   :stages
   [{:name :windup :kind :telegraph :duration 0.12}
    {:name :snap :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 1.0 1.6] (:yaw self)))]
                   [[:damage/cone {:range 3.2 :angle 120 :amount 22 :poise 20 :knockback 9.0}]
                    [:sound/play :sound/pipe-clang {:at hit :pitch 1.4}]
                    [:fx/emit :burst {:at hit :count 7 :color (rgb "#ffaa1c")}]]))}
    {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/spider-zap
  {:name "Amber Zap" :verb :ranged :style :shoot
   :move-policy :free :cooldown 1.35 :range [2.0 15.0]
   :stages
   [{:name :windup :kind :telegraph :duration 0.22}
    {:name :fire :kind :active :duration 0.14
     :on-start (fn [{:keys [self state]}]
                 (let [origin (v+ (:pos self) (v+ [0 1.25 0] (vrot-y [0 0 0.6] (:yaw self))))
                       angles (if (= (:phase state) 2) [-10 0 10] [0])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/amber-spark {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
                     [:sound/play :sound/electric-zap {:at origin}]
                     [:fx/emit :burst {:at origin :count 6 :color (rgb "#ffaa1c")}])))}
    {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/skitter-hop
  {:name "Skitter Hop" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.3 :range [0 4.5]
   :stages
   [{:name :dash :kind :active :duration 0.20 :lock-facing true
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.4}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/spider-taunt
  {:name "Frame Wink" :verb :emote :style :taunt
   :move-policy :slow :cooldown 2.0 :range [0 2.0]
   :stages
   [{:name :taunt :kind :active :duration 0.50
     :on-start (fn [_] [[:say "NICE VIEW FROM HERE!" :duration 2.0]])}]})

(defn spider-claw [sign]
  (union
    (paint bronze (ribbed-tube {:points [[0 0 0] [(* sign 0.28) 0.02 0.18] [(* sign 0.44) 0.26 0.28]] :r 0.08 :ribs 8 :amp 0.15}))
    (paint orange (at [(* sign 0.48) 0.30 0.28] (sphere 0.11)))
    (paint bronze
      (at [(* sign 0.56) 0.32 0.32]
        (mirror :y (at [(* sign 0.05) 0.07 0] (box [0.15 0.06 0.09] {:round 0.02})))))))

(defbeing :being/frame-spider
  {:name "Frame-Spider Bot"
   :tags #{:fighter :construct :spider}
   :stats {:hp 210 :poise 65 :armor 5 :speed 5.4 :turn-rate 340 :jump-speed 7.4 :radius 0.85 :mass 75}
   :locomotion {:gait :spider :stride 1.9 :step-height 0.26}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/pincer-snap :ability/spider-zap :ability/skitter-hop :ability/spider-taunt]
   :state {:phase 1}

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
              (mirror :x (at [0.15 0.86 0.17] (eye {:r 0.105 :pupil 0.5 :lid 0.38 :lid-tilt 8 :lid-color (rgb "#ff9412")}))))}

     (joint :ant-1 {:at [0.14 1.98 0] :role :antenna :side :left :phase 0.0}
       (part :a1 {:form (paint orange (union (tapered-capsule {:from [0 0 0] :to [-0.04 0.38 0] :r1 0.032 :r2 0.02})
                                             (at [-0.05 0.45 0] (ellipsoid [0.055 0.12 0.035]))))}))
     (joint :ant-2 {:at [0.30 1.98 0] :role :antenna :side :left :phase 0.4}
       (part :a2 {:form (paint orange (union (tapered-capsule {:from [0 0 0] :to [0.04 0.24 0] :r1 0.028 :r2 0.018})
                                             (at [0.05 0.30 0] (ellipsoid [0.045 0.08 0.035]))))}))

     (joint :arm-left {:at [0.64 1.18 0.04] :role :arm-left :side :left :phase 0.0}
       (part :sp-arm-l {:form (spider-claw 1)}))
     (joint :arm-right {:at [-0.64 1.18 0.04] :role :arm-right :side :right :phase 0.5}
       (part :sp-arm-r {:form (spider-claw -1)}))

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
   {:initial :skitter :tick-rate 8
    :states
    {:skitter
     {:tick
      (fn [{:keys [self state target]}]
        (when (some? target)
          (cond
            (and (= (:phase state) 1) (< (:hp-ratio self) 0.5))
            [[:state/assoc :phase 2]
             [:say "TRIPLE-BEAM LOCK!" :duration 2.4]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.0 :color (rgb "#ff9412")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.25 :duration 999}]]

            (<= (:dist target) 3.0)
            [[:face (:pos target)] [:cast :ability/pincer-snap {:target (:pos target)}]]

            (and (<= (:dist target) 14.0) (rng/chance 0.35))
            [[:face (:pos target)] [:cast :ability/spider-zap {:target (:pos target)}]]

            :else
            [[:move/strafe (:pos target) :dir :right :dist 6.8]])))}}
    :on {:stagger (fn [_] [[:say "SIGNAL LOST!" :duration 1.8]])
         :death   (fn [_] [[:say "OUT OF FRAME..." :duration 2.2]])}}})
`,
  },

  // ── 4. Pipe-Hauler Mech ────────────────────────────────────────────────
  {
    id: 'being/pipe-hauler',
    name: 'Pipe-Hauler Mech',
    role: 'Industrial Bruiser',
    gait: 'Biped',
    color: '#f22c1d',
    ink: '#590b08',
    blurb: 'Goofy fire-red titan swinging a massive bundle of steel pipes and venting steam bombs.',
    stats: { hp: 290, speed: 4.3, poise: 95, power: 8 },
    moves: { primary: 'Pipe Bash', secondary: 'Steam Barrage', dash: 'Boiler Charge' },
    source: `
(ns workshop.pipe)

(def red    {:color (rgb "#f22c1d") :ink (rgb "#590b08") :shade (rgb "#bf1712") :rim 0.45})
(def dark   {:color (rgb "#8c281b") :ink (rgb "#3b0c06")})
(def silver {:color (rgb "#e2e6ef") :ink (rgb "#414857") :metallic 0.48 :rim 0.5})
(def hose   {:color (rgb "#bfc6d4") :ink (rgb "#3a404f") :metallic 0.25 :rim 0.4})

(defprojectile :proj/steam-pipe
  {:form (paint silver (rot [90 0 0] (cylinder {:r 0.14 :h 0.65 :round 0.03})))
   :radius 0.28 :speed 13.5 :gravity 5.5 :lifetime 2.8
   :damage 20 :poise-damage 18 :knockback 8.5
   :color (rgb "#e2e6ef")})

(defability :ability/pipe-bash
  {:name "Pipe Bash" :verb :melee :style :swing
   :move-policy :slow :cooldown 0.95 :range [0 3.8]
   :stages
   [{:name :windup :kind :telegraph :duration 0.26
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0 2.0] (:yaw self)))]
                   [[:fx/emit :telegraph-ring {:at hit :radius 2.4 :duration 0.26 :color (rgb "#f22c1d")}]]))}
    {:name :strike :kind :active :duration 0.20 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 1.0 1.9] (:yaw self)))]
                   [[:damage/cone {:range 3.9 :angle 130 :amount 32 :poise 34 :knockback 11.0}]
                    [:sound/play :sound/pipe-clang {:at hit}]
                    [:fx/emit :burst {:at hit :count 10 :color (rgb "#ffffff")}]
                    [:fx/emit :shake {:intensity 0.4 :duration 0.18}]]))}
    {:name :recover :kind :recovery :duration 0.28}]})

(defability :ability/steam-barrage
  {:name "Steam Barrage" :verb :ranged :style :lob
   :move-policy :locked :cooldown 3.8 :range [4.0 15.0]
   :stages
   [{:name :charge :kind :telegraph :duration 0.45
     :on-start (fn [{:keys [self]}]
                 [[:fx/emit :smoke {:at (v+ (:pos self) [0 2.7 -0.2]) :count 7}]
                  [:sound/play :sound/heavy-charge {:at (:pos self) :pitch 1.35}]])}
    {:name :fire :kind :active :duration 0.22 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-24 -8 8 24] [-14 0 14])
                       origin (v+ (:pos self) [0 2.5 0])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/steam-pipe {:at origin :dir (vnorm (vrot-y [0 0.32 1] (+ (:yaw self) a)))}]))
                     [:sound/play :sound/pipe-clang {:at origin :pitch 0.85}])))}
    {:name :recover :kind :recovery :duration 0.35}]})

(defability :ability/boiler-charge
  {:name "Boiler Charge" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 2.0 :range [0 5.0]
   :stages
   [{:name :dash :kind :active :duration 0.26 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 0.75}]
                  [:fx/emit :smoke {:at (v+ (:pos self) [0 2.4 0]) :count 6}]])}
    {:name :recover :kind :recovery :duration 0.14}]})

(defability :ability/pipe-taunt
  {:name "Vent Steam" :verb :emote :style :roar
   :move-policy :slow :cooldown 2.2 :range [0 2.0]
   :stages
   [{:name :roar :kind :active :duration 0.55
     :on-start (fn [{:keys [self]}]
                 [[:say "DELIVERY COMING THROUGH!" :duration 2.2]
                  [:sound/play :sound/pipe-clang {:at (:pos self)}]
                  [:fx/emit :smoke {:at (v+ (:pos self) [0 2.6 0]) :count 8}]])}]})

(defbeing :being/pipe-hauler
  {:name "Pipe-Hauler Mech"
   :tags #{:fighter :boss :construct}
   :stats {:hp 290 :poise 95 :armor 11 :speed 4.3 :turn-rate 210 :jump-speed 6.6 :radius 1.05 :mass 165}
   :locomotion {:gait :biped :stride 2.4 :step-height 0.30 :waddle 0.55}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/pipe-bash :ability/steam-barrage :ability/boiler-charge :ability/pipe-taunt]
   :state {:phase 1}

   :body
   (part :pelvis
     {:role :pelvis :mass 40
      :form (union
              (paint red (at [0 0.88 0] (ellipsoid [0.34 0.22 0.26])))
              (paint hose (ribbed-tube {:points [[0 1.24 0] [0 0.98 0]] :r 0.14 :ribs 5 :amp 0.15}))
              ; Main red bulbous chest + exhaust stacks + dial
              (paint red
                (smooth-union 0.14
                  (at [0 1.68 0] (ellipsoid [0.72 0.48 0.46]))
                  (mirror :x (at [0.74 1.76 0] (sphere 0.26)))
                  (at [0 2.08 0.16] (ellipsoid [0.36 0.28 0.30]))))
              (paint silver (at [0 1.54 0.44] (rot [90 0 0] (torus {:major 0.17 :minor 0.045}))))
              (paint dark (at [0 1.54 0.43] (rot [90 0 0] (cylinder {:r 0.14 :h 0.06}))))
              (mirror :x (at [0.24 2.12 0.38] (eye {:r 0.135 :pupil 0.46 :look [0 0.05]})))
              (paint dark (at [0 2.02 0.45] (capsule {:from [-0.12 0.02 0] :to [0.12 0.02 0] :r 0.024})))
              ; Trio of silver exhaust stacks on back
              (paint silver
                (for [[x h r] [[-0.42 0.72 0.13] [-0.14 0.88 0.15] [0.36 0.82 0.14]]]
                  (at [x (+ 2.15 (* h 0.42)) -0.26]
                    (union (cylinder {:r r :h h :round 0.02})
                           (at [0 (* h 0.48) 0] (torus {:major r :minor 0.035})))))))}

     ; Tiny springy red roof antenna
     (joint :ant {:at [0.10 2.34 -0.02] :role :antenna :phase 0.0}
       (part :ant-p {:form (paint red (tapered-capsule {:from [0 0 0] :to [0.06 0.34 0] :r1 0.04 :r2 0.02}))}))

     ; Right arm carrying heavy silver pipe bundle!
     (joint :arm-right {:at [-0.78 1.68 0] :role :arm-right :side :right :phase 0.5}
       (part :ph-arm-r
         {:form (union
                  (paint hose (ribbed-tube {:points [[0 0 0] [-0.22 -0.20 0.16] [-0.16 0.02 0.36]] :r 0.10 :ribs 8 :amp 0.15}))
                  (paint red (at [-0.12 0.04 0.40] (torus {:major 0.22 :minor 0.065})))
                  (paint silver
                    (at [-0.12 0.08 0.38]
                      (rot [12 0 -22]
                        (for [[ox oz] [[-0.08 0] [0.08 0] [0 0.11] [0 -0.11]]]
                          (at [ox 0 oz] (cylinder {:r 0.072 :h 1.42 :round 0.015})))))))}))

     ; Left ribbed flexible hose arm
     (joint :arm-left {:at [0.78 1.64 0] :role :arm-left :side :left :phase 0.0}
       (part :ph-arm-l
         {:form (paint hose (ribbed-tube {:points [[0 0 0] [0.16 -0.44 0.10] [-0.10 -0.78 0.28]] :r 0.10 :ribs 10 :amp 0.15}))}))

     ; Sturdy articulated legs & red boots
     (joint :leg-left {:at [0.22 0.78 0] :role :leg :side :left :phase 0.0}
       (part :ph-leg-l
         {:form (union
                  (paint dark (tapered-capsule {:from [0 0 0] :to [0.06 -0.42 0] :r1 0.13 :r2 0.12}))
                  (paint red (at [0.08 -0.60 0.06] (box [0.30 0.34 0.42] {:round 0.08}))))}))
     (joint :leg-right {:at [-0.22 0.78 0] :role :leg :side :right :phase 0.5}
       (part :ph-leg-r
         {:form (union
                  (paint dark (tapered-capsule {:from [0 0 0] :to [-0.06 -0.42 0] :r1 0.13 :r2 0.12}))
                  (paint red (at [-0.08 -0.60 0.06] (box [0.30 0.34 0.42] {:round 0.08}))))})))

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
             [:say "FULL PRESSURE!" :duration 2.8]
             [:sound/play :sound/boss-roar {:at (:pos self) :pitch 1.1}]
             [:fx/emit :smoke {:at (v+ (:pos self) [0 2.7 0]) :count 12}]
             [:fx/emit :shockwave {:at (:pos self) :radius 5.0 :color (rgb "#f22c1d")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.3 :duration 999}]]

            (<= (:dist target) 3.8)
            [[:face (:pos target)] [:cast :ability/pipe-bash {:target (:pos target)}]]

            (and (>= (:dist target) 5.0) (rng/chance 0.28))
            [[:face (:pos target)] [:cast :ability/steam-barrage {:target (:pos target)}]]

            :else
            [[:move/toward (:pos target) :speed 1.05 :stop-dist 2.4]])))}}
    :on {:stagger (fn [_] [[:say "LOOSE BOLTS!" :duration 1.8]])
         :death   (fn [{:keys [self]}] [[:say "PRESSURE... ZERO..." :duration 2.4]
                                        [:fx/emit :smoke {:at (:pos self) :count 12}]])}}})
`,
  },

  // ── 5. Bolt-Hound (Golden Robo-Dog from reference image!) ──────────────
  {
    id: 'being/bolt-hound',
    name: 'Bolt-Hound',
    role: 'Relentless Charger',
    gait: 'Quadruped',
    color: '#f5cb16',
    ink: '#5c4304',
    blurb: 'Golden robo-hound chomping an iron bone — fast pounces, floppy ears, and wagging tail.',
    stats: { hp: 235, speed: 6.0, poise: 75, power: 7 },
    moves: { primary: 'Bone Crunch', secondary: 'Bone Boomerang', dash: 'Turbo Pounce' },
    source: `
(ns workshop.hound)

(def gold   {:color (rgb "#f5cb16") :ink (rgb "#5c4304") :shade (rgb "#cc9b08") :rim 0.45})
(def bronze {:color (rgb "#c29315") :ink (rgb "#4a3303") :metallic 0.3})
(def collar {:color (rgb "#8c5b32") :ink (rgb "#3b220d")})
(def bone   {:color (rgb "#f7f8fa") :ink (rgb "#3d424d") :rim 0.35})

(defn cartoon-bone [len r]
  (paint bone
    (union
      (rot [0 0 90] (cylinder {:r r :h len :round 0.02}))
      (mirror :x
        (union
          (at [(* len 0.5) (* r 0.75) 0] (sphere (* r 1.15)))
          (at [(* len 0.5) (* r -0.75) 0] (sphere (* r 1.15))))))))

(defprojectile :proj/iron-bone
  {:form (cartoon-bone 0.55 0.08)
   :radius 0.28 :speed 17.0 :gravity 1.8 :lifetime 2.4
   :damage 19 :poise-damage 16 :knockback 6.5
   :color (rgb "#f7f8fa")})

(defability :ability/bone-crunch
  {:name "Bone Crunch" :verb :melee :style :swing
   :move-policy :slow :cooldown 0.56 :range [0 3.0]
   :stages
   [{:name :windup :kind :telegraph :duration 0.11}
    {:name :bite :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.75 1.4] (:yaw self)))]
                   [[:damage/cone {:range 3.1 :angle 100 :amount 25 :poise 24 :knockback 8.0}]
                    [:sound/play :sound/bark {:at hit}]
                    [:fx/emit :burst {:at hit :count 8 :color (rgb "#f5cb16")}]]))}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/bone-toss
  {:name "Bone Boomerang" :verb :ranged :style :shoot
   :move-policy :free :cooldown 1.45 :range [3.0 16.0]
   :stages
   [{:name :windup :kind :telegraph :duration 0.14}
    {:name :fire :kind :active :duration 0.14
     :on-start (fn [{:keys [self]}]
                 (let [dir (vrot-y [0 0.05 1] (:yaw self))
                       origin (v+ (:pos self) (v+ [0 0.95 0] (v* dir 0.9)))]
                   [[:projectile/fire :proj/iron-bone {:at origin :dir dir}]
                    [:sound/play :sound/bark {:at origin :pitch 1.3}]]))}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/turbo-pounce
  {:name "Turbo Pounce" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 1.35 :range [0 5.5]
   :stages
   [{:name :pounce :kind :active :duration 0.24 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.2}]
                  [:fx/emit :burst {:at (:pos self) :count 6 :color (rgb "#f5cb16")}]])}
    {:name :recover :kind :recovery :duration 0.12}]})

(defability :ability/hound-taunt
  {:name "Good Boy Bark" :verb :emote :style :roar
   :move-policy :slow :cooldown 1.8 :range [0 2.0]
   :stages
   [{:name :bark :kind :active :duration 0.45
     :on-start (fn [{:keys [self]}]
                 [[:say "ARF! CLANK! ARF!" :duration 2.0]
                  [:sound/play :sound/bark {:at (:pos self) :pitch 1.1}]])}]})

(defn dog-leg [is-front]
  (union
    (paint gold
      (smooth-union 0.08
        (tapered-capsule {:from [0 0 0] :to [0 -0.58 0.06] :r1 (if is-front 0.20 0.18) :r2 0.16})
        (at [0 -0.62 0.14] (ellipsoid [0.19 0.12 0.24]))))
    (paint bronze
      (for [ox [-0.09 0 0.09]]
        (at [ox -0.66 0.31] (sphere 0.055))))))

(defbeing :being/bolt-hound
  {:name "Bolt-Hound"
   :tags #{:fighter :construct :beast}
   :stats {:hp 235 :poise 75 :armor 8 :speed 6.0 :run-mult 1.45 :turn-rate 420 :jump-speed 8.2 :radius 0.92 :mass 88}
   :locomotion {:gait :quadruped :stride 2.2 :step-height 0.28}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/bone-crunch :ability/bone-toss :ability/turbo-pounce :ability/hound-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 48
      :form (union
              (paint gold
                (smooth-union 0.14
                  (at [0 0.88 0.10] (ellipsoid [0.46 0.40 0.68]))
                  (at [0 0.94 0.46] (sphere 0.36))))
              ; Leather-brown mechanical collar
              (paint collar (at [0 0.98 0.64] (rot [65 0 0] (torus {:major 0.34 :minor 0.09}))))
              ; White bone emblem badges on flanks!
              (mirror :x (at [0.46 0.88 -0.10] (rot [0 90 0] (cartoon-bone 0.26 0.055)))))}

     ; Tiny golden back antennae
     (joint :ant-back {:at [0 1.24 -0.18] :role :antenna :phase 0.0}
       (part :ab {:form (paint bronze (union
                                        (tapered-capsule {:from [0 0 0] :to [-0.08 0.28 -0.06] :r1 0.032 :r2 0.015})
                                        (tapered-capsule {:from [0.06 0 0] :to [0.10 0.22 -0.04] :r1 0.028 :r2 0.014})))}))

     ; Wagging springy tail!
     (joint :tail {:at [0 1.02 -0.58] :role :tail :phase 0.2}
       (part :tail-p {:form (paint gold (tapered-capsule {:from [0 0 0] :to [0 0.42 -0.26] :r1 0.11 :r2 0.055}))}))

     ; Expressive angular robo-dog head chomping a cartoon bone!
     (joint :neck {:at [0 1.08 0.72] :role :head}
       (part :head
         {:role :head :mass 16
          :form (union
                  (paint gold
                    (smooth-union 0.08
                      (at [0 0.10 0.06] (box [0.56 0.46 0.50] {:round 0.13}))
                      ; Angular beveled snout
                      (at [0 -0.02 0.44] (taper {:axis :z :from 1.15 :to 0.72} (box [0.40 0.30 0.48] {:round 0.08})))))
                  ; Dark bronze nose tip
                  (paint {:color (rgb "#3b2c0a") :ink (rgb "#1c1303")}
                    (at [0 0.06 0.68] (ellipsoid [0.10 0.07 0.07])))
                  ; Determined eyes
                  (mirror :x (at [0.18 0.18 0.31] (eye {:r 0.105 :pupil 0.52 :lid 0.30 :lid-tilt -8 :lid-color (rgb "#c29315")})))
                  ; Iconic white bone chomped across jaw!
                  (at [0 -0.14 0.44] (cartoon-bone 0.76 0.075)))}
         ; Big pointed springy dog ears!
         (joint :ear-left {:at [0.22 0.32 -0.02] :role :ear :side :left :phase 0.0}
           (part :hel {:form (paint gold (rot [-8 0 14] (cone {:r 0.15 :h 0.44})))}))
         (joint :ear-right {:at [-0.22 0.32 -0.02] :role :ear :side :right :phase 0.5}
           (part :her {:form (paint gold (rot [-8 0 -14] (cone {:r 0.15 :h 0.44})))}))))

     ; 4 diagonal-trot quadruped legs with oversized golden paws
     (joint :leg-fl {:at [ 0.36 0.72  0.42] :role :leg :side :left  :phase 0.0} (part :dl-fl {:form (dog-leg true)}))
     (joint :leg-fr {:at [-0.36 0.72  0.42] :role :leg :side :right :phase 0.5} (part :dl-fr {:form (dog-leg true)}))
     (joint :leg-bl {:at [ 0.38 0.72 -0.36] :role :leg :side :left  :phase 0.5} (part :dl-bl {:form (dog-leg false)}))
     (joint :leg-br {:at [-0.38 0.72 -0.36] :role :leg :side :right :phase 0.0} (part :dl-br {:form (dog-leg false)})))

   :brain
   {:initial :hunt :tick-rate 9
    :states
    {:hunt
     {:tick
      (fn [{:keys [self state target]}]
        (when (some? target)
          (cond
            (and (= (:phase state) 1) (< (:hp-ratio self) 0.5))
            [[:state/assoc :phase 2]
             [:say "BARK! OVERDRIVE!" :duration 2.4]
             [:sound/play :sound/bark {:at (:pos self) :pitch 0.85}]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.2 :color (rgb "#f5cb16")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.32 :duration 999}]]

            (<= (:dist target) 3.0)
            [[:face (:pos target)] [:cast :ability/bone-crunch {:target (:pos target)}]]

            (and (>= (:dist target) 5.5) (rng/chance 0.18))
            [[:face (:pos target)] [:cast :ability/turbo-pounce {:target (:pos target)}]]

            (and (>= (:dist target) 4.8) (rng/chance 0.22))
            [[:face (:pos target)] [:cast :ability/bone-toss {:target (:pos target)}]]

            :else
            [[:move/toward (:pos target) :speed 1.12 :stop-dist 2.0]])))}}
    :on {:stagger (fn [_] [[:say "YELP...!" :duration 1.7]])
         :death   (fn [_] [[:say "NEED... OIL... TREAT..." :duration 2.2]])}}})
`,
  },

  // ── 6. Drafter Bot (Sky-Blue Multi-Arm Tank Bot from reference image!) ─
  {
    id: 'being/drafter-bot',
    name: 'Drafter Bot',
    role: 'Tactical Artificer',
    gait: 'Tread',
    color: '#7ec8ff',
    ink: '#102d6e',
    blurb: 'Tank-tread architect wielding a hammer, yellow pencil darts, and cobalt blueprint.',
    stats: { hp: 255, speed: 4.6, poise: 85, power: 7 },
    moves: { primary: 'Mallet Bonk', secondary: 'Pencil Volley', dash: 'Tread Boost' },
    source: `
(ns workshop.drafter)

(def sky    {:color (rgb "#9ed8ff") :ink (rgb "#123278") :shade (rgb "#6db8f2") :rim 0.48})
(def cyan   {:color (rgb "#4db2ff") :ink (rgb "#102b6b") :rim 0.45})
(def cobalt {:color (rgb "#1442e8") :ink (rgb "#091c6e") :rim 0.35})
(def steel  {:color (rgb "#dce4f2") :ink (rgb "#24355c") :metallic 0.5 :rim 0.5})
(def tread  {:color (rgb "#2a3859") :ink (rgb "#0e1529")})
(def pencil {:color (rgb "#f5d742") :ink (rgb "#544106")})
(def lens   {:color (rgb "#6d28d9") :ink (rgb "#1e1040") :emissive (rgb "#8b5cf6") :emissive-strength 0.6})

(defprojectile :proj/pencil-dart
  {:form (paint pencil (rot [90 0 0] (tapered-capsule {:from [0 -0.28 0] :to [0 0.28 0] :r1 0.08 :r2 0.02})))
   :radius 0.22 :speed 21.0 :gravity 0.4 :lifetime 2.4
   :damage 14 :poise-damage 11 :knockback 4.0
   :color (rgb "#4db2ff")})

(defability :ability/mallet-bonk
  {:name "Mallet Bonk" :verb :melee :style :slam
   :move-policy :slow :cooldown 1.15 :range [0 3.6]
   :stages
   [{:name :windup :kind :telegraph :duration 0.30
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0 1.8] (:yaw self)))]
                   [[:fx/emit :telegraph-ring {:at hit :radius 2.4 :duration 0.30 :color (rgb "#4db2ff")}]]))}
    {:name :bonk :kind :active :duration 0.20 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.6 1.8] (:yaw self)))]
                   [[:damage/sphere {:at hit :radius 2.5 :amount 28 :poise 34 :knockback 10.5}]
                    [:sound/play :sound/pipe-clang {:at hit :pitch 1.15}]
                    [:fx/emit :shockwave {:at hit :radius 2.8 :color (rgb "#4db2ff")}]
                    [:fx/emit :shake {:intensity 0.35 :duration 0.16}]]))}
    {:name :recover :kind :recovery :duration 0.24}]})

(defability :ability/pencil-volley
  {:name "Pencil Volley" :verb :ranged :style :shoot
   :move-policy :free :cooldown 1.55 :range [3.0 16.0]
   :stages
   [{:name :aim :kind :telegraph :duration 0.18}
    {:name :fire :kind :active :duration 0.16
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-12 -4 4 12] [-6 6])
                       origin (v+ (:pos self) (v+ [0 1.35 0] (vrot-y [0 0 0.7] (:yaw self))))]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/pencil-dart {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
                     [:sound/play :sound/bolt-toss {:at origin :pitch 1.25}]
                     [:fx/emit :burst {:at origin :count 6 :color (rgb "#7ec8ff")}])))}
    {:name :recover :kind :recovery :duration 0.18}]})

(defability :ability/tread-boost
  {:name "Tread Boost" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.6 :range [0 4.5]
   :stages
   [{:name :dash :kind :active :duration 0.24 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch 1.05}]
                  [:fx/emit :burst {:at (:pos self) :count 6 :color (rgb "#9ed8ff")}]])}
    {:name :recover :kind :recovery :duration 0.12}]})

(defability :ability/drafter-taunt
  {:name "Check Blueprint" :verb :emote :style :taunt
   :move-policy :slow :cooldown 2.0 :range [0 2.0]
   :stages
   [{:name :check :kind :active :duration 0.55
     :on-start (fn [_] [[:say "MEASURED TWICE!" :duration 2.1]])}]})

(defbeing :being/drafter-bot
  {:name "Drafter Bot"
   :tags #{:fighter :construct :tinker}
   :stats {:hp 255 :poise 85 :armor 10 :speed 4.6 :turn-rate 260 :jump-speed 6.4 :radius 0.98 :mass 135}
   :locomotion {:gait :tread :stride 2.0 :step-height 0.15}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/mallet-bonk :ability/pencil-volley :ability/tread-boost :ability/drafter-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 95
      :form (union
              ; Sloped tank chassis base
              (paint sky (at [0 0.58 0] (taper {:axis :y :from 1.08 :to 0.88} (box [1.26 0.62 1.18] {:round 0.12}))))
              ; Tank tread runners
              (mirror :x (paint tread (at [0.56 0.22 0] (box [0.28 0.34 1.24] {:round 0.14}))))
              ; Round sky-blue dome body & steel visor band
              (paint sky (at [0 1.44 -0.02] (sphere 0.58)))
              (paint steel (at [0 1.26 -0.02] (cylinder {:r 0.54 :h 0.28 :round 0.06})))
              ; Cyan shoulder ear-pods
              (mirror :x (paint cyan (at [0.56 1.44 0] (ellipsoid [0.16 0.24 0.22]))))
              ; Iconic single big cartoon eye + twin violet sensor lenses!
              (at [-0.10 1.40 0.50] (eye {:r 0.19 :pupil 0.48 :look [0.10 0]}))
              (paint lens (at [0.18 1.45 0.52] (sphere 0.065)))
              (paint lens (at [0.18 1.32 0.52] (sphere 0.065)))
              ; Bright cobalt blueprint scroll draped across the front desk!
              (paint cobalt
                (union
                  (at [0 0.96 0.46] (rot [28 0 0] (box [0.76 0.46 0.07] {:round 0.02})))
                  (at [0 1.16 0.36] (rot [0 0 90] (cylinder {:r 0.07 :h 0.82 :round 0.02}))))))}

     ; Spinning track rollers driven automatically by :role :wheel!
     (joint :wheel-l {:at [0.56 0.22 0.34] :role :wheel :side :left}
       (part :wl {:form (paint steel (rot [0 0 90] (cylinder {:r 0.13 :h 0.32})))}))
     (joint :wheel-r {:at [-0.56 0.22 0.34] :role :wheel :side :right}
       (part :wr {:form (paint steel (rot [0 0 90] (cylinder {:r 0.13 :h 0.32})))}))

     ; Springy twin antennae
     (joint :ant-l {:at [0.08 2.00 0] :role :antenna :side :left :phase 0.0}
       (part :dal {:form (paint cyan (tapered-capsule {:from [0 0 0] :to [0.06 0.30 0] :r1 0.032 :r2 0.016}))}))
     (joint :ant-r {:at [-0.08 2.00 0] :role :antenna :side :right :phase 0.4}
       (part :dar {:form (paint cyan (tapered-capsule {:from [0 0 0] :to [-0.04 0.24 0] :r1 0.028 :r2 0.015}))}))

     ; Upper right arm raising a chunky drafting hammer!
     (joint :arm-right {:at [-0.56 1.56 0.08] :role :arm-right :side :right :phase 0.5}
       (part :db-hammer-arm
         {:form (union
                  (paint sky (capsule {:from [0 0 0] :to [-0.22 0.36 0.14] :r 0.11}))
                  (paint cyan (at [-0.22 0.42 0.16] (sphere 0.14)))
                  (paint steel
                    (at [-0.14 0.56 0.20]
                      (rot [0 0 28]
                        (union
                          (box [0.10 0.56 0.09] {:round 0.02})
                          (at [0 0.28 0] (box [0.46 0.18 0.18] {:round 0.04})))))))}))

     ; Left arm wielding a bright yellow drafting pencil!
     (joint :arm-left {:at [0.56 1.46 0.12] :role :arm-left :side :left :phase 0.0}
       (part :db-pencil-arm
         {:form (union
                  (paint sky (capsule {:from [0 0 0] :to [0.28 0.12 0.24] :r 0.105}))
                  (paint cyan (at [0.30 0.14 0.26] (sphere 0.13)))
                  (paint pencil (at [0.36 0.18 0.38] (rot [75 0 -18] (tapered-capsule {:from [0 -0.26 0] :to [0 0.28 0] :r1 0.055 :r2 0.018})))))})))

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
             [:say "REVISION 2.0!" :duration 2.6]
             [:fx/emit :shockwave {:at (:pos self) :radius 4.6 :color (rgb "#4db2ff")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.28 :duration 999}]]

            (<= (:dist target) 3.5)
            [[:face (:pos target)] [:cast :ability/mallet-bonk {:target (:pos target)}]]

            (and (>= (:dist target) 4.2) (rng/chance 0.34))
            [[:face (:pos target)] [:cast :ability/pencil-volley {:target (:pos target)}]]

            :else
            [[:move/strafe (:pos target) :dir :left :dist 5.5]])))}}
    :on {:stagger (fn [_] [[:say "SYNTAX ERROR!" :duration 1.8]])
         :death   (fn [_] [[:say "BACK TO DRAWING BOARD..." :duration 2.4]])}}})
`,
  },

  // ── 7. Tesla Cyclops (Original Hovering Storm Boss!) ───────────────────
  {
    id: 'being/tesla-cyclops',
    name: 'Tesla Cyclops',
    role: 'Hovering Storm Boss',
    gait: 'Hover',
    color: '#28c4b8',
    ink: '#07403e',
    blurb: 'Floating brass-coiled storm eye firing radial cyan plasma rings and arc novas.',
    stats: { hp: 245, speed: 5.1, poise: 75, power: 8 },
    moves: { primary: 'Arc Nova', secondary: 'Plasma Ring', dash: 'Blink Zip' },
    source: `
(ns workshop.tesla)

(def teal  {:color (rgb "#28c4b8") :ink (rgb "#07403e") :shade (rgb "#178f89") :rim 0.5})
(def brass {:color (rgb "#d9923b") :ink (rgb "#4f2c06") :metallic 0.5 :rim 0.5})
(def cyan  {:color (rgb "#5cf7ff") :ink (rgb "#094e5c")
            :emissive (rgb "#2be8ff") :emissive-strength 0.6})

(defprojectile :proj/plasma-orb
  {:form (paint cyan (sphere 0.22))
   :radius 0.24 :speed 14.5 :gravity 0.0 :lifetime 2.8
   :damage 14 :poise-damage 11 :knockback 5.0
   :color (rgb "#4cf6ff")})

(defability :ability/arc-nova
  {:name "Arc Nova" :verb :aoe :style :shockwave
   :move-policy :slow :cooldown 3.2 :range [0 4.5]
   :stages
   [{:name :charge :kind :telegraph :duration 0.68
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 4.6 3.8)]
                   [[:sound/play :sound/heavy-charge {:at (:pos self) :pitch 1.7}]
                    [:fx/emit :telegraph-ring {:at (:pos self) :radius r :duration 0.68 :color (rgb "#2be8ff")}]]))}
    {:name :pulse :kind :active :duration 0.24
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 4.6 3.8)]
                   [[:damage/sphere {:at (:pos self) :radius r :amount 30 :poise 38 :knockback 12.0}]
                    [:fx/emit :shockwave {:at (:pos self) :radius (+ r 0.8) :color (rgb "#4cf6ff")}]
                    [:fx/emit :burst {:at (v+ (:pos self) [0 1.4 0]) :count 14 :color (rgb "#5cf7ff")}]
                    [:fx/emit :shake {:intensity 0.55 :duration 0.22}]
                    [:sound/play :sound/electric-zap {:at (:pos self) :pitch 0.65 :gain 1.1}]]))}
    {:name :recover :kind :recovery :duration 0.45}]})

(defability :ability/plasma-ring
  {:name "Plasma Ring" :verb :ranged :style :volley
   :move-policy :free :cooldown 3.4 :range [3.5 16.0]
   :stages
   [{:name :charge :kind :telegraph :duration 0.42
     :on-start (fn [{:keys [self]}]
                 [[:fx/emit :burst {:at (v+ (:pos self) [0 2.3 0]) :count 6 :color (rgb "#5cf7ff")}]])}
    {:name :fire :kind :active :duration 0.20
     :on-start (fn [{:keys [self state]}]
                 (let [n (if (= (:phase state) 2) 8 5)
                       origin (v+ (:pos self) [0 1.35 0])]
                   (conj
                     (vec (for [i (range n)
                                :let [ang (+ (:yaw self) (* i (/ 360.0 n)))]]
                            [:projectile/fire :proj/plasma-orb {:at origin :dir (vrot-y [0 0 1] ang)}]))
                     [:sound/play :sound/electric-zap {:at origin :pitch 1.25}])))}
    {:name :recover :kind :recovery :duration 0.30}]})

(defability :ability/blink-zip
  {:name "Blink Zip" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.4 :range [0 5.0]
   :stages
   [{:name :zip :kind :active :duration 0.18 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/electric-zap {:at (:pos self) :pitch 1.7}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 1.3 0]) :count 8 :color (rgb "#5cf7ff")}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/tesla-taunt
  {:name "Static Hum" :verb :emote :style :roar
   :move-policy :free :cooldown 2.0 :range [0 2.0]
   :stages
   [{:name :hum :kind :active :duration 0.50
     :on-start (fn [{:keys [self]}]
                 [[:say "SHOCKING DEVELOPMENT!" :duration 2.2]
                  [:sound/play :sound/electric-zap {:at (:pos self)}]])}]})

(defbeing :being/tesla-cyclops
  {:name "Tesla Cyclops"
   :tags #{:fighter :boss :construct :electric}
   :stats {:hp 245 :poise 75 :armor 7 :speed 5.1 :turn-rate 300 :jump-speed 8.0 :radius 0.95 :mass 95}
   :locomotion {:gait :hover :stride 2.0 :step-height 0.2 :hover-height 0.38}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/arc-nova :ability/plasma-ring :ability/blink-zip :ability/tesla-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 60
      :form (union
              (paint teal (at [0 1.25 0] (sphere 0.68)))
              ; Brass equatorial & stacked Tesla coil rings
              (paint brass (at [0 1.25 0] (torus {:major 0.72 :minor 0.08})))
              (paint brass (at [0 1.88 0] (cylinder {:r 0.28 :h 0.24 :round 0.05})))
              (paint brass (at [0 0.52 0] (tapered-capsule {:from [0 0 0] :to [0 -0.28 0] :r1 0.26 :r2 0.08})))
              (paint cyan (at [0 0.22 0] (sphere 0.12)))
              ; Giant expressive cyclops eye framed cleanly in front of the brass ring!
              (paint brass (at [0 1.30 0.58] (rot [90 0 0] (torus {:major 0.30 :minor 0.055}))))
              (at [0 1.30 0.58]
                (eye {:r 0.27 :pupil 0.46 :lid 0.16 :lid-color (rgb "#28c4b8")
                      :pupil-color (rgb "#093c4d")})))}

     ; Springy lightning-rod crown spire
     (joint :spire {:at [0 1.98 0] :role :antenna :phase 0.0}
       (part :spire-p
         {:form (union
                  (paint brass (cylinder {:r 0.06 :h 0.48}))
                  (paint brass (at [0 0.10 0] (torus {:major 0.20 :minor 0.045})))
                  (paint brass (at [0 0.26 0] (torus {:major 0.15 :minor 0.04})))
                  (paint cyan (at [0 0.46 0] (sphere 0.15))))}))

     ; Floating orbiting shock-fists!
     (joint :arm-left {:at [0.98 1.22 0.10] :role :arm-left :side :left :phase 0.0}
       (part :tc-fl {:form (union (paint brass (sphere 0.22))
                                  (paint cyan (at [0 0 0.16] (torus {:major 0.20 :minor 0.05}))))}))
     (joint :arm-right {:at [-0.98 1.22 0.10] :role :arm-right :side :right :phase 0.5}
       (part :tc-fr {:form (union (paint brass (sphere 0.22))
                                  (paint cyan (at [0 0 0.16] (torus {:major 0.20 :minor 0.05}))))})))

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
             [:say "MAXIMUM VOLTAGE!" :duration 2.8]
             [:sound/play :sound/electric-zap {:at (:pos self) :pitch 0.7}]
             [:fx/emit :shockwave {:at (:pos self) :radius 5.5 :color (rgb "#4cf6ff")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.3 :duration 999}]]

            (<= (:dist target) 4.0)
            [[:face (:pos target)] [:cast :ability/arc-nova {:target (:pos target)}]]

            (and (<= (:dist target) 14.0) (rng/chance 0.30))
            [[:face (:pos target)] [:cast :ability/plasma-ring {:target (:pos target)}]]

            :else
            [[:move/strafe (:pos target) :dir :left :dist 6.0]])))}}
    :on {:stagger (fn [_] [[:say "SHORT CIRCUIT!" :duration 1.8]])
         :death   (fn [{:keys [self]}] [[:say "POWER... DOWN..." :duration 2.3]
                                        [:fx/emit :burst {:at (:pos self) :count 16 :color (rgb "#5cf7ff")}]])}}})
`,
  },

  // ── 8. Bramble Brute (Original Primal Moss Titan Boss!) ────────────────
  {
    id: 'being/bramble-brute',
    name: 'Bramble Brute',
    role: 'Primal Moss Titan',
    gait: 'Waddle',
    color: '#3a9d5d',
    ink: '#0d3b1d',
    blurb: 'Moss-draped timber giant with mushroom-cap shoulders, root clubs, and magenta spores.',
    stats: { hp: 330, speed: 3.5, poise: 110, power: 9 },
    moves: { primary: 'Root Quake', secondary: 'Spore Lob', dash: 'Timber Rush' },
    source: `
(ns workshop.bramble)

(def moss  {:color (rgb "#3a9d5d") :ink (rgb "#0d3b1d") :shade (rgb "#246e40") :rim 0.4})
(def bark  {:color (rgb "#805333") :ink (rgb "#2e190b") :shade (rgb "#5c3921") :rim 0.3})
(def cap   {:color (rgb "#e83b8c") :ink (rgb "#4f0c2e") :emissive (rgb "#f04299") :emissive-strength 0.25 :rim 0.45})
(def leaf  {:color (rgb "#79d948") :ink (rgb "#1c520d")})
(def spore {:color (rgb "#ff5cb3") :ink (rgb "#5c0e38") :emissive (rgb "#ff42a6") :emissive-strength 0.65})

(defprojectile :proj/spore-bomb
  {:form (paint spore (sphere 0.28))
   :radius 0.32 :speed 11.5 :gravity 4.8 :lifetime 3.2
   :damage 20 :poise-damage 18 :knockback 7.5
   :color (rgb "#ff5cb3")})

(defability :ability/root-quake
  {:name "Root Quake" :verb :melee :style :slam
   :move-policy :locked :interruptible false :cooldown 3.8 :range [0 4.9]
   :stages
   [{:name :windup :kind :telegraph :duration 0.84 :lock-facing false
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 4.8 3.9)
                       aim (v+ (:pos self) (vrot-y [0 0 2.1] (:yaw self)))]
                   [[:sound/play :sound/heavy-charge {:at (:pos self) :pitch 0.78}]
                    [:fx/emit :telegraph-ring {:at aim :radius r :duration 0.84 :color (rgb "#3a9d5d")}]]))}
    {:name :smash :kind :active :duration 0.28 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [r (if (= (:phase state) 2) 4.8 3.9)
                       hit (v+ (:pos self) (vrot-y [0 0 2.1] (:yaw self)))]
                   [[:damage/sphere {:at hit :radius r :amount 36 :poise 52 :knockback 14.0}]
                    [:fx/emit :shockwave {:at hit :radius (+ r 0.7) :color (rgb "#79d948")}]
                    [:fx/emit :burst {:at hit :count 12 :color (rgb "#ff5cb3")}]
                    [:fx/emit :shake {:intensity 0.75 :duration 0.32}]
                    [:sound/play :sound/heavy-slam {:at hit :pitch 0.82}]]))}
    {:name :recover :kind :recovery :duration 0.68}]})

(defability :ability/spore-lob
  {:name "Spore Lob" :verb :ranged :style :lob
   :move-policy :locked :cooldown 4.4 :range [4.0 16.0]
   :stages
   [{:name :charge :kind :telegraph :duration 0.50
     :on-start (fn [{:keys [self]}]
                 [[:fx/emit :burst {:at (v+ (:pos self) [0 2.2 0]) :count 6 :color (rgb "#ff5cb3")}]])}
    {:name :lob :kind :active :duration 0.24 :lock-facing true
     :on-start (fn [{:keys [self state]}]
                 (let [angles (if (= (:phase state) 2) [-28 -14 0 14 28] [-16 0 16])
                       origin (v+ (:pos self) [0 2.1 0.3])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/spore-bomb {:at origin :dir (vnorm (vrot-y [0 0.36 1] (+ (:yaw self) a)))}]))
                     [:sound/play :sound/spore-pop {:at origin}])))}
    {:name :recover :kind :recovery :duration 0.42}]})

(defability :ability/timber-rush
  {:name "Timber Rush" :verb :dash :style :charge
   :move-policy :free :interruptible false :cooldown 2.4 :range [0 5.0]
   :stages
   [{:name :rush :kind :active :duration 0.28 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/heavy-slam {:at (:pos self) :pitch 1.4 :gain 0.5}]
                  [:fx/emit :burst {:at (:pos self) :count 8 :color (rgb "#79d948")}]])}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/bramble-taunt
  {:name "Forest Roar" :verb :emote :style :roar
   :move-policy :locked :cooldown 2.4 :range [0 2.0]
   :stages
   [{:name :roar :kind :active :duration 0.65
     :on-start (fn [{:keys [self]}]
                 [[:say "STAY OFF MY MOSS!" :duration 2.3]
                  [:sound/play :sound/boss-roar {:at (:pos self) :pitch 0.72}]
                  [:fx/emit :burst {:at (v+ (:pos self) [0 2.0 0]) :count 10 :color (rgb "#ff5cb3")}]])}]})

(defbeing :being/bramble-brute
  {:name "Bramble Brute"
   :tags #{:fighter :boss :nature}
   :stats {:hp 330 :poise 110 :armor 13 :speed 3.5 :turn-rate 160 :jump-speed 5.8 :radius 1.25 :mass 240}
   :locomotion {:gait :waddle :stride 2.7 :step-height 0.32 :waddle 1.1}
   :senses {:vision-range 30 :aggro-radius 28}
   :abilities [:ability/root-quake :ability/spore-lob :ability/timber-rush :ability/bramble-taunt]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 160
      :form (union
              ; Chunky timber bark core + lush moss hump
              (paint bark
                (smooth-union 0.16
                  (at [0 1.22 0] (taper {:axis :y :from 0.90 :to 1.18} (box [1.26 1.36 1.02] {:round 0.28})))
                  ; Curved wooden horns
                  (mirror :x (at [0.46 1.88 0.04] (rot [0 0 -30] (tapered-capsule {:from [0 0 0] :to [0.16 0.56 -0.06] :r1 0.15 :r2 0.04}))))))
              (paint moss
                (smooth-union 0.14
                  (at [0 1.76 -0.06] (ellipsoid [0.76 0.36 0.62]))
                  (mirror :x (at [0.58 1.56 -0.02] (sphere 0.32)))))
              ; Glowing magenta mushroom cap shoulder pads!
              (mirror :x
                (paint cap
                  (at [0.68 1.86 -0.04]
                    (rot [0 0 -18] (ellipsoid [0.32 0.14 0.30])))))
              ; Glowing fierce cartoon eyes
              (mirror :x
                (at [0.24 1.38 0.50]
                  (eye {:r 0.145 :pupil 0.48 :lid 0.36 :lid-tilt -14
                        :sclera (rgb "#ffefb8") :lid-color (rgb "#3a9d5d")})))
              ; Grumpy wood-plank brow/jaw grin
              (paint {:color (rgb "#2e190b") :ink (rgb "#170b04")}
                (at [0 1.02 0.52] (box [0.54 0.12 0.08] {:round 0.03}))))}

     ; Springy leafy sprout crown!
     (joint :sprout {:at [0 2.08 0] :role :antenna :phase 0.0}
       (part :sprout-p
         {:form (paint leaf
                  (union
                    (tapered-capsule {:from [0 0 0] :to [0 0.28 0] :r1 0.05 :r2 0.03})
                    (mirror :x (at [0.16 0.30 0] (rot [0 0 -32] (ellipsoid [0.20 0.08 0.11]))))))}))

     ; Huge heavy club-root arms
     (joint :arm-left {:at [0.84 1.32 0.04] :role :arm-left :side :left :phase 0.0}
       (part :bb-al {:form (paint bark (smooth-union 0.12
                                         (tapered-capsule {:from [0 0 0] :to [0.14 -0.92 0.08] :r1 0.26 :r2 0.34})
                                         (at [0.16 -0.98 0.10] (paint moss (sphere 0.32)))))}))
     (joint :arm-right {:at [-0.84 1.32 0.04] :role :arm-right :side :right :phase 0.5}
       (part :bb-ar {:form (paint bark (smooth-union 0.12
                                         (tapered-capsule {:from [0 0 0] :to [-0.14 -0.92 0.08] :r1 0.26 :r2 0.34})
                                         (at [-0.16 -0.98 0.10] (paint moss (sphere 0.32)))))}))

     ; Short sturdy tree-stump legs
     (joint :leg-left {:at [0.40 0.56 0] :role :leg :side :left :phase 0.0}
       (part :bb-ll {:form (paint bark (tapered-capsule {:from [0 0 0] :to [0.06 -0.46 0.04] :r1 0.24 :r2 0.28}))}))
     (joint :leg-right {:at [-0.40 0.56 0] :role :leg :side :right :phase 0.5}
       (part :bb-lr {:form (paint bark (tapered-capsule {:from [0 0 0] :to [-0.06 -0.46 0.04] :r1 0.24 :r2 0.28}))})))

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
          (<= (:dist target) 4.6)
          [[:face (:pos target)] [:cast :ability/root-quake {:target (:pos target)}]]
          (and (>= (:dist target) 5.2) (rng/chance 0.30))
          [[:face (:pos target)] [:cast :ability/spore-lob {:target (:pos target)}]]
          :else
          [[:move/toward (:pos target) :speed (if (= (:phase state) 2) 1.35 1.0) :stop-dist 2.7]]))}
     :enrage
     {:enter
      (fn [{:keys [self]}]
        [[:state/assoc :phase 2] [:move/stop]
         [:say "THE GROVE AWAKENS!" :duration 3.0]
         [:sound/play :sound/boss-roar {:at (:pos self) :pitch 0.68}]
         [:fx/emit :shockwave {:at (:pos self) :radius 6.2 :color (rgb "#79d948")}]
         [:fx/emit :burst {:at (v+ (:pos self) [0 2.0 0]) :count 14 :color (rgb "#ff5cb3")}]
         [:buff/apply (:id self) {:stat :speed :mult 1.35 :duration 999}]])
      :tick (fn [{:keys [self]}] (when (>= (:state-time self) 1.0) [[:goto :combat]]))}}
    :on {:stagger (fn [_] [[:say "TIMBERRR...!" :duration 2.0]])
         :death   (fn [{:keys [self]}] [[:say "BACK TO SOIL..." :duration 2.5]
                                        [:sound/play :sound/heavy-slam {:at (:pos self) :pitch 0.6}]
                                        [:fx/emit :burst {:at (:pos self) :count 16 :color (rgb "#ff5cb3")}]])}}})
`,
  },
];

export const ROSTER: readonly RosterEntry[] = [...BASE_ROSTER, ...EXTRA_ROSTER];

export function findRosterEntry(id: string): RosterEntry | undefined {
  return ROSTER.find((r) => r.id === id);
}
