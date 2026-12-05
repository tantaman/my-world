import { WAVE1_ROSTER } from './roster-wave1.ts';
import { EXTRA_ROSTER } from './roster-extra.ts';
import { FUN_ROSTER } from './roster-fun.ts';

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

(defsound :sound/frog-croak
  {:duration 0.26
   :layers [{:osc :saw :freq [155 310] :curve :exp :filter {:type :bandpass :freq [480 980]}
             :env {:a 0.015 :d 0.20 :s 0.0} :gain 0.58}]})

(defsound :sound/kettle-whistle
  {:duration 0.55
   :layers [{:osc :sine :freq [1180 1560] :curve :linear :env {:a 0.06 :d 0.42 :s 0.1} :gain 0.42}
            {:osc :noise :filter {:type :highpass :freq [2200 1800]} :env {:a 0.04 :d 0.46 :s 0.0} :gain 0.28}]})

(defsound :sound/shutter-snap
  {:duration 0.14
   :layers [{:osc :noise :filter {:type :highpass :freq [2600 900]} :env {:a 0.002 :d 0.08 :s 0.0} :gain 0.65}
            {:osc :triangle :freq [1480 620] :curve :exp :env {:a 0.002 :d 0.09 :s 0.0} :gain 0.42}]})
`;

const CORE_ORIGINALS: readonly RosterEntry[] = [
  // ── 7. Tesla Cyclops ───────────────────────────────────────────────────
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

  // ── 8. Bramble Brute ───────────────────────────────────────────────────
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

const BOSS_ROSTER: readonly RosterEntry[] = [
  // ── 17. The Unmaker (World Ender) ──────────────────────────────────────
  {
    id: 'being/the-unmaker',
    name: 'The Unmaker',
    role: 'World Ender',
    gait: 'Biped',
    color: '#b91c1c',
    ink: '#160303',
    blurb: 'Horned obsidian demon crowned in gold, unleashing World Ender slashes, homing hellfire, and apocalyptic shockwaves.',
    stats: { hp: 340, speed: 5.2, poise: 120, power: 10 },
    moves: { primary: 'World Ender', secondary: 'Doom Bolt', dash: 'Void Step' },
    source: `
(ns workshop.the-unmaker)

;; THE UNMAKER — WORLD ENDER (polished from GPT's SCL character!)

(def infernal  {:color (rgb "#c92424") :shade (rgb "#6e0f0f") :ink (rgb "#1f0404") :rim 0.72})
(def abyss     {:color (rgb "#2b213a") :shade (rgb "#161021") :ink (rgb "#08050d") :metallic 0.42 :rim 0.35})
(def bone      {:color (rgb "#ece2ce") :shade (rgb "#a8977e") :ink (rgb "#2b201a")})
(def fire      {:color (rgb "#ff5500") :shade (rgb "#b82000") :ink (rgb "#360700")
                :emissive (rgb "#ff2a00") :emissive-strength 1.15})
(def gold      {:color (rgb "#f2ad3d") :shade (rgb "#9c5210") :ink (rgb "#381800") :metallic 0.68})
(def void-glow {:color (rgb "#d938ff") :ink (rgb "#3c004a")
                :emissive (rgb "#b000ff") :emissive-strength 1.1})

;; SOUNDS

(defsound :sound/unmaker-roar
  {:duration 1.0
   :layers [{:osc :saw :freq [95 28] :curve :exp
             :env {:a 0.03 :d 0.75 :s 0.1} :gain 0.85}
            {:osc :noise :filter {:type :lowpass :freq [450 90]}
             :env {:a 0.02 :d 0.88 :s 0.0} :gain 0.72}]})

(defsound :sound/unmaker-doom
  {:duration 0.65
   :layers [{:osc :square :freq [58 22] :curve :exp
             :env {:a 0.01 :d 0.58 :s 0.0} :gain 0.72}
            {:osc :saw :freq [180 42] :curve :exp
             :env {:a 0.01 :d 0.54 :s 0.0} :gain 0.52}]})

;; PROJECTILE

(defprojectile :proj/unmaker-hellfire
  {:form (union
           (paint fire (sphere 0.34))
           (paint void-glow (at [0 0 0.20] (sphere 0.16)))
           (paint gold (rot [90 0 0] (torus 0.39 0.05))))
   :radius 0.38
   :speed 18.5
   :gravity 0.0
   :homing 55.0
   :lifetime 3.2
   :damage 22
   :poise-damage 24
   :knockback 8.5
   :color (rgb "#ff3300")})

;; ABILITY 1 — WORLD ENDER

(defability :ability/unmaker-claw
  {:name "World Ender"
   :verb :melee
   :style :swing
   :move-policy :slow
   :move-speed-mult 0.62
   :cooldown 0.54
   :range [0 4.2]
   :stages
   [{:name :windup :kind :telegraph :duration 0.11
     :on-start
     (fn [{:keys [self]}]
       [[:sound/play :sound/unmaker-doom {:at (:pos self) :pitch 0.85}]])}
    {:name :obliterate :kind :active :duration 0.22 :lock-facing true
     :on-start
     (fn [{:keys [self]}]
       (let [hit (v+ (:pos self) (vrot-y [0 1.1 1.7] (:yaw self)))]
         [[:damage/cone {:range 4.2 :angle 135 :amount 36 :poise 40 :knockback 11.5}]
          [:fx/emit :burst {:at hit :count 14 :color (rgb "#ff2a00")}]
          [:fx/emit :shake {:intensity 0.55 :duration 0.22}]
          [:sound/play :sound/unmaker-roar {:at hit :pitch 1.05 :gain 0.75}]]))}
    {:name :recovery :kind :recovery :duration 0.14}]})

;; ABILITY 2 — DOOM BOLT

(defability :ability/unmaker-hellfire
  {:name "Doom Bolt"
   :verb :ranged
   :style :shoot
   :move-policy :free
   :cooldown 1.25
   :range [0 26.0]
   :stages
   [{:name :charge :kind :telegraph :duration 0.12
     :on-start
     (fn [{:keys [self]}]
       [[:fx/emit :burst {:at (v+ (:pos self) [0 1.4 0]) :count 7 :color (rgb "#b000ff")}]])}
    {:name :fire :kind :active :duration 0.12
     :on-start
     (fn [{:keys [self state]}]
       (let [origin (v+ (:pos self) (vrot-y [0 1.45 0.75] (:yaw self)))
             angles (if (:enraged state) [-12 12] [0])]
         (conj
           (vec (for [a angles]
                  [:projectile/fire :proj/unmaker-hellfire
                   {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
           [:sound/play :sound/unmaker-doom {:at origin :pitch 1.3}])))}
    {:name :recover :kind :recovery :duration 0.10}]})

;; ABILITY 3 — VOID STEP

(defability :ability/unmaker-voidstep
  {:name "Void Step"
   :verb :dash
   :style :dodge
   :move-policy :free
   :interruptible false
   :cooldown 1.35
   :range [0 9.0]
   :stages
   [{:name :vanish :kind :active :duration 0.24 :lock-facing true
     :on-start
     (fn [{:keys [self]}]
       [[:buff/apply (:id self) {:stat :speed :mult 1.45 :duration 0.8}]
        [:fx/emit :smoke {:at (:pos self) :count 12}]
        [:fx/emit :burst {:at (:pos self) :count 10 :color (rgb "#b000ff")}]
        [:sound/play :sound/unmaker-doom {:at (:pos self) :pitch 1.6 :gain 0.7}]])}
    {:name :return :kind :recovery :duration 0.08}]})

;; ABILITY 4 — APOCALYPSE

(defability :ability/unmaker-apocalypse
  {:name "Apocalypse"
   :verb :aoe
   :style :shockwave
   :move-policy :locked
   :interruptible false
   :cooldown 3.6
   :range [0 12.0]
   :stages
   [{:name :judgment :kind :telegraph :duration 0.48
     :on-start
     (fn [{:keys [self]}]
       [[:say "YOUR WORLD ENDS NOW." :duration 2.3]
        [:fx/emit :telegraph-ring
         {:at (:pos self) :radius 7.2 :duration 0.48 :color (rgb "#ff2200")}]
        [:sound/play :sound/unmaker-roar {:at (:pos self) :pitch 0.65}]])}
    {:name :annihilation :kind :active :duration 0.36
     :on-start
     (fn [{:keys [self]}]
       [[:damage/sphere
         {:at (:pos self) :radius 7.4 :amount 48 :poise 62 :knockback 16.0}]
        [:fx/emit :shockwave
         {:at (:pos self) :radius 7.4 :color (rgb "#ff2200")}]
        [:fx/emit :burst
         {:at (v+ (:pos self) [0 1.0 0]) :count 24 :color (rgb "#b000ff")}]
        [:fx/emit :shake {:intensity 0.95 :duration 0.45}]
        [:sound/play :sound/unmaker-doom {:at (:pos self) :pitch 0.55}]])}
    {:name :recovery :kind :recovery :duration 0.24}]})

;; CHARACTER DEFINITION

(defbeing :being/the-unmaker
  {:name "The Unmaker"
   :tags #{:fighter :demon :boss :ancient}
   :stats
   {:hp 340
    :poise 120
    :armor 14
    :speed 5.2
    :run-mult 1.48
    :turn-rate 560
    :jump-speed 9.6
    :radius 0.76
    :mass 110}
   :locomotion {:gait :biped :stride 2.3 :step-height 0.34 :waddle 0.15}
   :senses {:vision-range 42 :aggro-radius 38}
   :abilities
   [:ability/unmaker-claw
    :ability/unmaker-hellfire
    :ability/unmaker-voidstep
    :ability/unmaker-apocalypse]
   :state {:phase 1 :enraged false}

   :body
   (part :torso
     {:role :torso :mass 55
      :form
      (union
        (paint abyss    (at [0 0.96 0] (ellipsoid [0.64 0.70 0.40])))
        (paint infernal (at [0 1.06 0.26] (ellipsoid [0.40 0.44 0.19])))
        (paint fire     (at [0 1.08 0.41] (sphere 0.19)))
        (paint gold     (at [0 1.08 0.40] (rot [90 0 0] (torus 0.27 0.045))))
        (paint gold     (at [0 0.54 0] (torus 0.49 0.05)))
        (mirror :x (paint abyss    (at [0.62 1.32 0] (ellipsoid [0.29 0.31 0.31]))))
        (mirror :x (paint infernal (at [0.68 1.50 0.06] (rot [0 0 -16] (cone 0.16 0.44))))))}

     ;; HEAD
     (joint :neck {:at [0 1.54 0] :role :head}
       (part :head
         {:role :head :mass 25
          :form
          (union
            (paint abyss    (at [0 0.24 0] (ellipsoid [0.43 0.46 0.36])))
            (paint infernal (at [0 0.34 0.18] (ellipsoid [0.33 0.27 0.24])))
            (mirror :x (paint bone (at [0.30 0.52 0] (rot [12 0 -24] (cone 0.135 0.78)))))
            ;; Glowing hellfire eyes + void pupils seated flush on the crimson mask
            (mirror :x (paint fire      (at [0.16 0.34 0.38] (ellipsoid [0.105 0.09 0.06]))))
            (mirror :x (paint void-glow (at [0.16 0.34 0.43] (sphere 0.048))))
            ;; Snarling dark maw + downward bone fangs
            (paint abyss    (at [0 0.06 0.33] (ellipsoid [0.23 0.095 0.08])))
            (mirror :x (paint bone (at [0.12 0.10 0.39] (rot [180 0 0] (cone 0.045 0.14)))))
            ;; Floating gold demon crown halo
            (paint gold     (at [0 0.68 0.02] (torus 0.29 0.052))))}))

     ;; RIGHT ARM + FORWARD-SLASHING BONE CLAWS
     (joint :arm-right {:at [-0.62 1.28 0.02] :role :arm-right :side :right :phase 0.5}
       (part :un-ar
         {:role :arm :mass 16
          :form
          (union
            (paint abyss    (capsule {:from [0 0 0] :to [-0.14 -0.48 0.14] :r 0.20}))
            (paint infernal (at [-0.15 -0.52 0.16] (sphere 0.21)))
            (paint bone     (at [-0.18 -0.60 0.26] (rot [130 0 0]  (cone 0.095 0.42))))
            (paint bone     (at [-0.04 -0.60 0.27] (rot [128 10 0] (cone 0.095 0.42))))
            (paint bone     (at [-0.30 -0.57 0.20] (rot [132 -14 0] (cone 0.085 0.36)))))}))

     ;; LEFT ARM + FORWARD-SLASHING BONE CLAWS
     (joint :arm-left {:at [0.62 1.28 0.02] :role :arm-left :side :left :phase 0.0}
       (part :un-al
         {:role :arm :mass 16
          :form
          (union
            (paint abyss    (capsule {:from [0 0 0] :to [0.14 -0.48 0.14] :r 0.20}))
            (paint infernal (at [0.15 -0.52 0.16] (sphere 0.21)))
            (paint bone     (at [0.18 -0.60 0.26] (rot [130 0 0]   (cone 0.095 0.42))))
            (paint bone     (at [0.04 -0.60 0.27] (rot [128 -10 0] (cone 0.095 0.42))))
            (paint bone     (at [0.30 -0.57 0.20] (rot [132 14 0]  (cone 0.085 0.36)))))}))

     ;; WINGS
     (joint :wing-left {:at [0.50 1.44 -0.16] :role :wing :side :left :phase 0.0}
       (part :un-wl
         {:role :wing
          :form
          (union
            (paint abyss    (at [0.48 0.18 -0.16] (rot [0 -14 -14] (ellipsoid [0.50 0.62 0.11]))))
            (paint infernal (at [0.68 0.30 -0.15] (rot [0 0 -22] (cone 0.15 0.72))))
            (paint bone     (at [0.84 0.58 -0.14] (rot [0 0 -30] (cone 0.08 0.58)))))}))

     (joint :wing-right {:at [-0.50 1.44 -0.16] :role :wing :side :right :phase 0.5}
       (part :un-wr
         {:role :wing
          :form
          (union
            (paint abyss    (at [-0.48 0.18 -0.16] (rot [0 14 14] (ellipsoid [0.50 0.62 0.11]))))
            (paint infernal (at [-0.68 0.30 -0.15] (rot [0 0 22] (cone 0.15 0.72))))
            (paint bone     (at [-0.84 0.58 -0.14] (rot [0 0 30] (cone 0.08 0.58)))))}))

     ;; LEGS + FORWARD TOE CLAWS
     (joint :leg-left {:at [0.28 0.44 0] :role :leg :side :left :phase 0.0}
       (part :un-ll
         {:role :leg :mass 15
          :form
          (union
            (paint abyss    (tapered-capsule {:from [0 0 0] :to [0.04 -0.34 0] :r1 0.22 :r2 0.15}))
            (paint infernal (at [0.04 -0.37 0.11] (ellipsoid [0.21 0.12 0.29])))
            (paint bone     (at [0.04 -0.40 0.34] (rot [88 0 0] (cone 0.085 0.24)))))}))

     (joint :leg-right {:at [-0.28 0.44 0] :role :leg :side :right :phase 0.5}
       (part :un-lr
         {:role :leg :mass 15
          :form
          (union
            (paint abyss    (tapered-capsule {:from [0 0 0] :to [-0.04 -0.34 0] :r1 0.22 :r2 0.15}))
            (paint infernal (at [-0.04 -0.37 0.11] (ellipsoid [0.21 0.12 0.29])))
            (paint bone     (at [-0.04 -0.40 0.34] (rot [88 0 0] (cone 0.085 0.24)))))}))

     ;; TAIL
     (joint :tail {:at [0 0.60 -0.30] :role :tail :phase 0.3}
       (part :un-tail
         {:role :tail
          :form
          (union
            (paint abyss
              (tube {:points [[0 0 0] [0.10 -0.10 -0.35] [0.28 -0.04 -0.70] [0.35 0.15 -1.0]]
                     :r 0.105}))
            (paint infernal
              (at [0.35 0.15 -1.0] (rot [-68 -14 0] (cone 0.15 0.40)))))})))

   :brain
   {:initial :combat
    :tick-rate 8
    :states
    {:combat
     {:tick
      (fn [{:keys [self target state]}]
        (when (some? target)
          (cond
            (and (< (:hp-ratio self) 0.5) (not (:enraged state)))
            [[:state/assoc :enraged true :phase 2]
             [:say "I AM ETERNAL. I AM INEVITABLE." :duration 2.8]
             [:sound/play :sound/unmaker-roar {:at (:pos self) :pitch 0.7}]
             [:fx/emit :shockwave {:at (:pos self) :radius 7.5 :color (rgb "#ff2200")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.38 :duration 999}]]

            (<= (:dist target) 3.9)
            [[:face (:pos target)]
             [:cast :ability/unmaker-claw {:target (:pos target)}]]

            (and (<= (:dist target) 6.8) (rng/chance 0.18))
            [[:face (:pos target)]
             [:cast :ability/unmaker-apocalypse {:target (:pos target)}]]

            (and (>= (:dist target) 8.0) (rng/chance 0.28))
            [[:face (:pos target)]
             [:cast :ability/unmaker-voidstep {:target (:pos target)}]]

            (and (>= (:dist target) 4.8) (rng/chance 0.38))
            [[:face (:pos target)]
             [:cast :ability/unmaker-hellfire {:target (:pos target)}]]

            :else
            [[:move/toward (:pos target) :speed (if (:enraged state) 1.30 1.08) :stop-dist 2.6]])))}}
    :on
    {:stagger
     (fn [{:keys [self]}]
       [[:say "YOU CANNOT HURT ME." :duration 2.0]
        [:fx/emit :burst {:at (:pos self) :count 14 :color (rgb "#b000ff")}]])
     :death
     (fn [{:keys [self]}]
       [[:say "THIS... IS NOT... THE END..." :duration 2.8]
        [:sound/play :sound/unmaker-roar {:at (:pos self) :pitch 0.5}]
        [:fx/emit :shockwave {:at (:pos self) :radius 9.0 :color (rgb "#b000ff")}]
        [:fx/emit :shake {:intensity 1.0 :duration 0.6}]])}}})
`,
  },
];

export const ROSTER: readonly RosterEntry[] = [
  ...WAVE1_ROSTER,
  ...CORE_ORIGINALS,
  ...EXTRA_ROSTER,
  ...BOSS_ROSTER,
  ...FUN_ROSTER,
];

export function findRosterEntry(id: string): RosterEntry | undefined {
  return ROSTER.find((r) => r.id === id);
}
