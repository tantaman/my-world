/**
 * Pure SCL blueprints for the Tick animated short's custom characters and
 * procedural WebAudio fallback SFX cues:
 *   - :being/tick      — Exhausted slate-periwinkle receipt-printer polling bot
 *   - :being/teal-bot  — Panicked teal-sage rival timer-bot (Shots 11–12)
 *
 * Cameo characters (:being/sprocket-frog, :being/magma-kettle, :being/toaster-knight)
 * are reused directly from the core self-create fighter roster!
 */
export const TICK_CAST_SCL = `
(ns rindle.tick.cast)

;; ── Procedural Cutscene Sound Library (fallback when mastered audio-track is off) ─

(defsound :sound/tick-clock
  {:duration 0.06
   :layers [{:osc :triangle :freq [1800 540] :curve :exp :env {:a 0.001 :d 0.035 :s 0.0} :gain 0.32}
            {:osc :noise :filter {:type :highpass :freq [2400 1800]} :env {:a 0.001 :d 0.025 :s 0.0} :gain 0.22}]})

(defsound :sound/tick-ding
  {:duration 1.15
   :layers [{:osc :sine :freq [1520 1515] :curve :linear :env {:a 0.002 :d 0.95 :s 0.0} :gain 0.65}
            {:osc :triangle :freq [3040 3010] :curve :linear :env {:a 0.002 :d 0.55 :s 0.0} :gain 0.30}
            {:osc :sine :freq [4560 4510] :curve :linear :env {:a 0.001 :d 0.25 :s 0.0} :gain 0.16}]})

(defsound :sound/tick-flap
  {:duration 0.18
   :layers [{:osc :noise :filter {:type :bandpass :freq [1600 680]} :env {:a 0.002 :d 0.09 :s 0.0} :gain 0.68}
            {:osc :triangle :freq [380 120] :curve :exp :env {:a 0.002 :d 0.07 :s 0.0} :gain 0.42}]})

(defsound :sound/tick-marimba
  {:duration 0.26
   :layers [{:osc :sine :freq [293.66 293.66] :curve :linear :env {:a 0.003 :d 0.20 :s 0.0} :gain 0.52}
            {:osc :triangle :freq [1174.6 880] :curve :exp :env {:a 0.001 :d 0.045 :s 0.0} :gain 0.18}]})

(defsound :sound/tick-scribble
  {:duration 0.42
   :layers [{:osc :noise :filter {:type :bandpass :freq [3200 2100]} :env {:a 0.02 :d 0.36 :s 0.0} :gain 0.40}]})

;; The buzz of an answer that has stopped being true.
(defsound :sound/tick-stale
  {:duration 0.34
   :layers [{:osc :square :freq [196 174] :curve :linear :filter {:type :lowpass :freq [1500 700]}
             :env {:a 0.004 :d 0.28 :s 0.0} :gain 0.40}
            {:osc :saw :freq [208 186] :curve :linear :filter {:type :lowpass :freq [1100 600]}
             :env {:a 0.004 :d 0.28 :s 0.0} :gain 0.26}]})

(defsound :sound/tick-snap
  {:duration 0.14
   :layers [{:osc :noise :filter {:type :highpass :freq [1800 4200]} :env {:a 0.001 :d 0.07 :s 0.0} :gain 0.7}
            {:osc :triangle :freq [880 110] :curve :exp :env {:a 0.001 :d 0.1 :s 0.0} :gain 0.5}]})

(defsound :sound/tick-pin
  {:duration 0.11
   :layers [{:osc :sine :freq [520 1280] :curve :exp :env {:a 0.002 :d 0.08 :s 0.0} :gain 0.55}]})

(defsound :sound/tick-yarn
  {:duration 0.28
   :layers [{:osc :saw :freq [210 245] :curve :exp :filter {:type :bandpass :freq [950 420]}
             :env {:a 0.004 :d 0.22 :s 0.0} :gain 0.45}]})

(defsound :sound/tick-stop
  {:duration 0.62
   :layers [{:osc :saw :freq [620 42] :curve :exp :filter {:type :lowpass :freq [2400 220]}
             :env {:a 0.004 :d 0.52 :s 0.0} :gain 0.72}
            {:osc :noise :filter {:type :bandpass :freq [1400 320]}
             :env {:a 0.005 :d 0.35 :s 0.0} :gain 0.35}]})

(defsound :sound/tick-whoosh
  {:duration 1.20
   :layers [{:osc :noise :filter {:type :bandpass :freq [320 1400]}
             :env {:a 0.18 :d 0.85 :s 0.0} :gain 0.60}
            {:osc :triangle :freq [140 68] :curve :exp :env {:a 0.12 :d 0.90 :s 0.0} :gain 0.42}]})

(defsound :sound/tick-sigh
  {:duration 0.85
   :layers [{:osc :triangle :freq [320 112] :curve :exp :filter {:type :lowpass :freq [900 260]}
             :env {:a 0.05 :d 0.72 :s 0.0} :gain 0.45}]})

(defsound :sound/tick-err
  {:duration 0.34
   :layers [{:osc :square :freq [392 311] :curve :linear :filter {:type :lowpass :freq [1200 720]}
             :env {:a 0.006 :d 0.28 :s 0.0} :gain 0.34}]})

(defsound :sound/tick-choir
  {:duration 3.20
   :layers [{:osc :sine :freq [261.63 261.63] :curve :linear :env {:a 0.95 :d 1.9 :s 0.25} :gain 0.34}
            {:osc :triangle :freq [329.63 329.63] :curve :linear :filter {:type :lowpass :freq [680 960]}
             :env {:a 1.05 :d 1.8 :s 0.22} :gain 0.24}
            {:osc :sine :freq [392.00 392.00] :curve :linear :env {:a 1.15 :d 1.7 :s 0.22} :gain 0.22}]})

(defsound :sound/tick-ping
  {:duration 1.45
   :layers [{:osc :sine :freq [880 880] :curve :linear :env {:a 0.004 :d 1.25 :s 0.0} :gain 0.62}
            {:osc :sine :freq [1760 1760] :curve :linear :env {:a 0.003 :d 0.85 :s 0.0} :gain 0.28}
            {:osc :triangle :freq [2637 2637] :curve :linear :env {:a 0.002 :d 0.45 :s 0.0} :gain 0.12}]})

(defsound :sound/tick-boing
  {:duration 0.68
   :layers [{:osc :sine :freq [165 560] :curve :exp :env {:a 0.006 :d 0.54 :s 0.0} :gain 0.65}
            {:osc :triangle :freq [330 980] :curve :exp :env {:a 0.006 :d 0.38 :s 0.0} :gain 0.28}]})

(defsound :sound/tick-chord
  {:duration 2.35
   :layers [{:osc :sine :freq [174.61 174.61] :curve :linear :env {:a 0.04 :d 1.9 :s 0.15} :gain 0.35}
            {:osc :sine :freq [261.63 261.63] :curve :linear :env {:a 0.05 :d 1.8 :s 0.15} :gain 0.28}
            {:osc :sine :freq [329.63 329.63] :curve :linear :env {:a 0.06 :d 1.7 :s 0.12} :gain 0.24}]})

;; ── Shared Tick Palette (from media/tick-video/stills/character_sheet.jpg) ─

(def tick-shell  {:color (rgb "#7080a8") :shade (rgb "#4d5c82") :ink (rgb "#1c2233") :rim 0.36})
(def tick-bezel  {:color (rgb "#2d3345") :shade (rgb "#1d2230") :ink (rgb "#11141d") :rim 0.12})
(def tick-brass  {:color (rgb "#d8aa4a") :shade (rgb "#a47822") :ink (rgb "#382609") :metallic 0.56 :rim 0.42})
(def tick-chrome {:color (rgb "#dce2ed") :shade (rgb "#9ea9be") :ink (rgb "#242a38") :metallic 0.62 :rim 0.48})
(def tick-slot   {:color (rgb "#202533") :shade (rgb "#131620") :ink (rgb "#090b10")})
(def tick-paper  {:color (rgb "#f6ecd6") :shade (rgb "#dccba6") :ink (rgb "#423420") :rim 0.14})
(def tick-hose   {:color (rgb "#383f52") :shade (rgb "#232836") :ink (rgb "#10131c") :metallic 0.22 :rim 0.24})
(def tick-leg    {:color (rgb "#e2e6ef") :shade (rgb "#b6bfd1") :ink (rgb "#2b3242") :rim 0.22})
(def tick-boot   {:color (rgb "#303647") :shade (rgb "#1d212e") :ink (rgb "#0e1017") :metallic 0.18 :rim 0.26})
(def tick-spring {:color (rgb "#727b8c") :shade (rgb "#454d5c") :ink (rgb "#171b24") :metallic 0.68})

;; Minimal playable abilities so :being/tick can also be spawned live via SCL REPL!
(defability :ability/tick-poll
  {:name "Re-Poll!" :verb :emote :style :taunt :move-policy :slow :cooldown 1.2 :range [0 2.5]
   :stages [{:name :ding :kind :active :duration 0.45
             :on-start (fn [{:keys [self]}]
                         [[:say "DING! RE-CHECKING..." :duration 1.8]
                          [:sound/play :sound/tick-ding {:at (:pos self) :gain 0.7}]])}]})

(defbeing :being/tick
  {:name "Tick"
   :tags #{:friendly :bot :mascot :rindle}
   :stats {:hp 200 :poise 60 :armor 6 :speed 5.6 :run-mult 1.48 :turn-rate 480 :jump-speed 8.0 :radius 0.62 :mass 64 :faction :neutral}
   :locomotion {:gait :waddle :stride 1.9 :step-height 0.26 :waddle 0.72}
   :abilities [:ability/tick-poll]
   :poses
   {:slump   {:arm-right [18 0 -10] :arm-left [24 10 8] :timer [12 0 -4]}
    :startle {:arm-right [-84 -12 -34] :arm-left [-62 18 28] :timer [-10 0 14]}
    :sprint  {:arm-right [-74 28 -18] :arm-left [-68 -22 14] :timer [-16 0 8]}
    :frenzy  {:arm-right [-62 -28 -58] :arm-left [-62 28 58] :timer [-8 0 -18]}
    :sit     {:leg-left [-84 6 4] :leg-right [-84 -6 -4] :arm-right [12 0 -16] :arm-left [14 0 16] :timer [8 0 -6]}
    :awe     {:arm-right [10 0 -14] :arm-left [10 0 14] :timer [-8 0 0]}
    :joy     {:arm-right [-24 0 -122] :arm-left [-24 0 122]}
    :zen     {:leg-left [-78 -18 14] :leg-right [-62 14 -8] :arm-right [-58 26 -14] :arm-left [-22 -28 18]}}

   :body
   (part :torso
     {:role :torso :mass 40
      :form (union
              ; Chunky rounded slate-periwinkle receipt-printer chassis (slightly tapered upward)
              (paint tick-shell
                (at [0 1.15 0]
                  (taper {:axis :y :from 1.04 :to 0.94}
                    (box [1.08 1.24 0.72] {:round 0.22}))))
              ; Slight dark rounded bottom belly plate
              (paint tick-boot
                (at [0 0.56 0]
                  (box [0.84 0.14 0.56] {:round 0.08})))
              ; Recessed dark-slate face bezel perimeter trim
              (paint tick-bezel
                (at [0 1.27 0.34]
                  (box [0.76 0.44 0.08] {:round 0.11})))
              ; Iconic chunky shiny brass waist belt wrapping completely around lower torso!
              (paint tick-brass
                (at [0 0.74 0]
                  (box [1.14 0.15 0.78] {:round 0.055})))
              ; Brass side shoulder socket collars
              (paint tick-brass
                (mirror :x
                  (at [0.54 1.06 0.03]
                    (rot [0 0 90] (cylinder {:r 0.145 :h 0.10 :round 0.035})))))
              ; Top chrome paper receipt slot lip + deep dark slot throat
              (paint tick-chrome
                (at [0 1.69 0.13]
                  (rot [10 0 0] (box [0.68 0.095 0.18] {:round 0.035}))))
              (paint tick-slot
                (at [0 1.72 0.13]
                  (rot [10 0 0] (box [0.54 0.075 0.09] {:round 0.02})))))}

     ; Socket for animated high-resolution cartoon expression face plate in cutscenes!
     (socket :face {:at [0 1.19 0.392] :dir [0 0 1] :role :face})

     ; Default sculpted SDF eyes (visible in normal gameplay/REPL; hidden in cutscenes via :hide-joints [:face-default])
     (joint :face-default {:at [0 1.26 0.36] :role :eye}
       (part :tick-eyes
         {:form (union
                  (mirror :x
                    (at [0.18 0.0 0.0]
                      (eye {:r 0.145 :pupil 0.44 :lid 0.42 :lid-tilt -10
                            :lid-color (rgb "#7080a8")})))
                  (paint tick-slot (at [0 -0.25 0.01] (box [0.18 0.035 0.03] {:round 0.015}))))}))

     ; Back paper-roll spool backpack + articulated rotating brass hand crank!
     (joint :spool {:at [0 1.05 -0.46] :role :prop}
       (part :tick-roll
         {:form (union
                  (paint tick-paper
                    (rot [0 0 90] (cylinder {:r 0.27 :h 0.72 :round 0.06})))
                  (paint tick-brass
                    (mirror :x (at [0.36 0 0] (rot [0 0 90] (cylinder {:r 0.11 :h 0.07 :round 0.025})))))
                  ; Two small support brackets tying roll to back of body
                  (paint tick-brass
                    (mirror :x (at [0.36 0 0.14] (box [0.06 0.10 0.24] {:round 0.02})))))}
         (joint :crank {:at [-0.41 0 0] :role :prop}
           (part :tick-crank
             {:form (paint tick-brass
                      (union
                        (capsule {:from [0 0 0] :to [-0.14 0 0] :r 0.038})
                        (capsule {:from [-0.14 0 0] :to [-0.14 -0.18 0] :r 0.036})
                        (capsule {:from [-0.14 -0.18 0] :to [-0.30 -0.18 0] :r 0.044})))}))))

     ; Spring-mounted round brass kitchen timer on top of Tick's head (hideable when BOING!'d off!)
     (joint :timer {:at [0 1.76 -0.02] :role :antenna :phase 0.0}
       (part :tick-timer
         {:form (union
                  ; Stacked coiled metal spring rings
                  (paint tick-spring
                    (union
                      (at [0 0.05 0] (torus {:major 0.075 :minor 0.024}))
                      (at [0 0.12 0] (rot [6 0 8] (torus {:major 0.075 :minor 0.024})))
                      (at [0 0.19 0] (rot [-6 0 -8] (torus {:major 0.075 :minor 0.024})))
                      (at [0 0.25 0] (torus {:major 0.072 :minor 0.024}))))
                  ; Chunky round brass timer drum casing + cream face disc
                  (paint tick-brass
                    (at [0 0.50 0] (rot [90 0 0] (cylinder {:r 0.25 :h 0.14 :round 0.04}))))
                  (paint tick-paper
                    (at [0 0.50 0.058] (rot [90 0 0] (cylinder {:r 0.20 :h 0.04 :round 0.01})))))}))

     ; Right ribbed accordion-hose arm + chunky brass mitten (holds yellow pencil or espresso cup!)
     (joint :arm-right {:at [-0.56 1.06 0.03] :role :arm-right :side :right :phase 0.5}
       (part :tick-ar
         {:form (union
                  (paint tick-hose
                    (ribbed-tube {:points [[0 0 0] [-0.12 -0.22 0.04] [-0.14 -0.46 0.08]]
                                  :r 0.095 :ribs 9 :amp 0.24}))
                  (paint tick-brass
                    (smooth-union 0.04
                      (at [-0.14 -0.48 0.08] (cylinder {:r 0.118 :h 0.085 :round 0.03}))
                      (at [-0.14 -0.62 0.10] (ellipsoid [0.13 0.14 0.12]))
                      (at [-0.03 -0.58 0.16] (ellipsoid [0.065 0.065 0.06])))))}))

     ; Left ribbed accordion-hose arm + chunky brass mitten (holds overflowing wooden clipboard!)
     (joint :arm-left {:at [0.56 1.06 0.03] :role :arm-left :side :left :phase 0.0}
       (part :tick-al
         {:form (union
                  (paint tick-hose
                    (ribbed-tube {:points [[0 0 0] [0.12 -0.22 0.04] [0.14 -0.46 0.08]]
                                  :r 0.095 :ribs 9 :amp 0.24}))
                  (paint tick-brass
                    (smooth-union 0.04
                      (at [0.14 -0.48 0.08] (cylinder {:r 0.118 :h 0.085 :round 0.03}))
                      (at [0.14 -0.62 0.10] (ellipsoid [0.13 0.14 0.12]))
                      (at [0.03 -0.58 0.16] (ellipsoid [0.065 0.065 0.06])))))}))

     ; Stubby pale silver-cream legs + rounded dark workshop boots!
     (joint :leg-left {:at [0.25 0.52 0.0] :role :leg :side :left :phase 0.0}
       (part :tick-ll
         {:form (union
                  (paint tick-leg  (capsule {:from [0 0 0] :to [0.02 -0.28 0.0] :r 0.088}))
                  (paint tick-boot
                    (smooth-union 0.05
                      (at [0.02 -0.34 0.02] (cylinder {:r 0.135 :h 0.18 :round 0.045}))
                      (at [0.02 -0.41 0.11] (ellipsoid [0.145 0.095 0.21])))))}))

     (joint :leg-right {:at [-0.25 0.52 0.0] :role :leg :side :right :phase 0.5}
       (part :tick-lr
         {:form (union
                  (paint tick-leg  (capsule {:from [0 0 0] :to [-0.02 -0.28 0.0] :r 0.088}))
                  (paint tick-boot
                    (smooth-union 0.05
                      (at [-0.02 -0.34 0.02] (cylinder {:r 0.135 :h 0.18 :round 0.045}))
                      (at [-0.02 -0.41 0.11] (ellipsoid [0.145 0.095 0.21])))))})))})

;; ── Panicked Teal Timer-Bot (background polling bots in Shots 11 & 12!) ─

(def teal-shell {:color (rgb "#61979e") :shade (rgb "#3e6f75") :ink (rgb "#172f33") :rim 0.36})
(def teal-bezel {:color (rgb "#22383b") :shade (rgb "#152528") :ink (rgb "#0b1416")})

(defbeing :being/teal-bot
  {:name "Timer Bot"
   :tags #{:friendly :bot :rindle}
   :stats {:hp 140 :poise 45 :armor 4 :speed 6.4 :run-mult 1.5 :turn-rate 520 :jump-speed 7.5 :radius 0.52 :mass 48 :faction :neutral}
   :locomotion {:gait :waddle :stride 1.65 :step-height 0.28 :waddle 1.0}
   :abilities [:ability/tick-poll]

   :body
   (part :torso
     {:role :torso :mass 32
      :form (union
              (paint teal-shell
                (at [0 1.06 0]
                  (taper {:axis :y :from 1.06 :to 0.92}
                    (box [0.96 1.06 0.66] {:round 0.20}))))
              (paint tick-bezel
                (at [0 1.15 0.31]
                  (box [0.68 0.38 0.08] {:round 0.10})))
              (paint tick-brass
                (at [0 0.70 0]
                  (box [1.02 0.14 0.72] {:round 0.05})))
              (paint tick-brass
                (mirror :x (at [0.48 0.98 0.02] (rot [0 0 90] (cylinder {:r 0.125 :h 0.09 :round 0.03})))))
              (paint tick-chrome
                (at [0 1.56 0.10] (box [0.58 0.085 0.16] {:round 0.03})))
              (paint tick-paper
                (at [0 0.98 -0.42] (rot [0 0 90] (cylinder {:r 0.22 :h 0.62 :round 0.05})))))}

     (socket :face {:at [0 1.08 0.362] :dir [0 0 1] :role :face})

     (joint :face-default {:at [0 1.15 0.34] :role :eye}
       (part :tb-eyes
         {:form (mirror :x (at [0.16 0 0] (eye {:r 0.13 :pupil 0.34})))}))

     (joint :timer {:at [0 1.60 0] :role :antenna :phase 0.0}
       (part :tb-timer
         {:form (union
                  (paint tick-spring
                    (union
                      (at [0 0.06 0] (torus {:major 0.068 :minor 0.022}))
                      (at [0 0.14 0] (torus {:major 0.068 :minor 0.022}))
                      (at [0 0.22 0] (torus {:major 0.068 :minor 0.022}))))
                  (paint tick-brass
                    (at [0 0.46 0] (rot [90 0 0] (cylinder {:r 0.24 :h 0.13 :round 0.038}))))
                  (paint tick-paper
                    (at [0 0.46 0.052] (rot [90 0 0] (cylinder {:r 0.19 :h 0.04 :round 0.01})))))}))

     (joint :arm-right {:at [-0.50 0.98 0.02] :role :arm-right :side :right :phase 0.5}
       (part :tb-ar
         {:form (union
                  (paint tick-hose
                    (ribbed-tube {:points [[0 0 0] [-0.14 -0.16 0.04] [-0.22 -0.36 0.08]]
                                  :r 0.082 :ribs 7 :amp 0.24}))
                  (paint tick-brass (at [-0.24 -0.44 0.10] (ellipsoid [0.12 0.13 0.11]))))}))

     (joint :arm-left {:at [0.50 0.98 0.02] :role :arm-left :side :left :phase 0.0}
       (part :tb-al
         {:form (union
                  (paint tick-hose
                    (ribbed-tube {:points [[0 0 0] [0.14 -0.16 0.04] [0.22 -0.36 0.08]]
                                  :r 0.082 :ribs 7 :amp 0.24}))
                  (paint tick-brass (at [0.24 -0.44 0.10] (ellipsoid [0.12 0.13 0.11]))))}))

     (joint :leg-left {:at [0.22 0.50 0] :role :leg :side :left :phase 0.0}
       (part :tb-ll
         {:form (union
                  (paint tick-leg  (capsule {:from [0 0 0] :to [0.02 -0.25 0] :r 0.08}))
                  (paint tick-boot (at [0.02 -0.36 0.09] (ellipsoid [0.135 0.09 0.19]))))}))

     (joint :leg-right {:at [-0.22 0.50 0] :role :leg :side :right :phase 0.5}
       (part :tb-lr
         {:form (union
                  (paint tick-leg  (capsule {:from [0 0 0] :to [-0.02 -0.25 0] :r 0.08}))
                  (paint tick-boot (at [-0.02 -0.36 0.09] (ellipsoid [0.135 0.09 0.19]))))})))})
`;
