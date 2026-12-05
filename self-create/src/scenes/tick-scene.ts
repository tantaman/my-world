/**
 * Complete 52.00-second animated short ("Tick — Rindle Marketing Short") authored
 * declaratively as the first scripted cutscene in self-create's pure SCL `defscene` DSL!
 *
 * Faithful to media/tick-video/SCRIPT.md & stills/shot_01..12.jpg + Shot 13 vector End Card:
 *   - Act 1 — The Polling Loop     (0.00 – 24.55s, Shots 01–07)
 *   - Act 2 — Rindle Descends      (24.55 – 36.95s, Shots 08–10)
 *   - Act 3 — Calm Payoff & Card   (36.95 – 52.00s, Shots 11–13)
 */
export const TICK_SCENE_SCL = `
(ns rindle.tick.movie)

;; ── Shared Atmospheric Lighting Moods ────────────────────────────────────

(def atm-overcast
  {:sky-top      (rgb "#6d8ba6")
   :sky-bottom   (rgb "#b5c7d6")
   :sun-glow     0.0
   :key-dir      [-0.38 0.84 0.44]
   :light-tint   (rgb "#e1e9f2")
   :shade-tint   (rgb "#b2c2d6")
   :ambient-lift 0.04
   :fog-color    (rgb "#9fb5c9")
   :fog-near     12.0
   :fog-far      44.0
   :fog-strength 0.88
   :shadow-opacity 0.22})

(def atm-overcast-tight
  {:sky-top      (rgb "#708ea8")
   :sky-bottom   (rgb "#bdcddb")
   :sun-glow     0.0
   :key-dir      [-0.45 0.78 0.56]
   :light-tint   (rgb "#e9eff5")
   :shade-tint   (rgb "#bac8d9")
   :ambient-lift 0.05
   :fog-color    (rgb "#a5bad0")
   :fog-near     14.0
   :fog-far      42.0
   :fog-strength 0.68
   :shadow-opacity 0.20})

(def atm-heavens-dark
  {:sky-top      (rgb "#526a87")
   :sky-bottom   (rgb "#7a92ad")
   :sun-glow     [(kf 0.0 0.78) (kf 3.6 1.35 :ease-in-out-sine)]
   :sun-color    (rgb "#fff3cf")
   :sun-pos      [-12.2 28.0 -26.0]
   :key-dir      [0.0 0.96 0.28]
   :light-tint   (rgb "#63738c")
   :shade-tint   (rgb "#2d384d")
   :ambient-lift -0.02
   :fog-color    (rgb "#3a4961")
   :fog-near     22.0
   :fog-far      70.0
   :fog-strength 0.52
   :shadow-opacity 0.30})

(def atm-rindle-glow
  {:sky-top      (rgb "#6b85a3")
   :sky-bottom   (rgb "#d9c29e")
   :sun-glow     1.15
   :sun-color    (rgb "#fff2c9")
   :sun-pos      [-12.2 19.0 -11.0]
   :key-dir      [0.0 0.94 0.34]
   :light-tint   (rgb "#ffebd1")
   :shade-tint   (rgb "#a69ab0")
   :ambient-lift 0.06
   :fog-color    (rgb "#c2b5ab")
   :fog-near     18.0
   :fog-far      58.0
   :fog-strength 0.42
   :shadow-opacity 0.24})

(def atm-sunlit
  {:sky-top      (rgb "#9ec7e8")
   :sky-bottom   (rgb "#fff1d4")
   :sun-glow     0.55
   :sun-color    (rgb "#fff6db")
   :sun-pos      [-16.0 24.0 18.0]
   :key-dir      [-0.52 0.76 0.48]
   :light-tint   (rgb "#fff6e5")
   :shade-tint   (rgb "#ded2c5")
   :ambient-lift 0.08
   :fog-color    (rgb "#f5e7cf")
   :fog-near     26.0
   :fog-far      72.0
   :fog-strength 0.32
   :shadow-opacity 0.22})

(def warm-flash (rgb "#fff3d6"))
(def orange-dot (rgb "#ff4d00"))

;; ── Complete 52.00s Cutscene Definition ──────────────────────────────────

(defscene :scene/tick-rindle
  {:name        "Tick — Rindle Short"
   :world       :world/tick-market-plaza
   :duration    52.0
   :fps         24
   :aspect      [16 9]
   :audio-track "./audio/tick-soundtrack.m4a"
   :fade-in     0.45
   :fade-out    0.55
   :fade-color  (rgb "#171411")
   :vignette    0.11

   ;; ── Cast (Tick + Teal Timer-Bots + Core Roster Cameos!) ──────────────
   :cast
   {:tick    {:being :being/tick           :scale 1.00}
    :frog    {:being :being/sprocket-frog  :scale 0.88}
    :kettle  {:being :being/magma-kettle   :scale 0.86}
    :toaster {:being :being/toaster-knight :scale 0.84}
    :teal-1  {:being :being/teal-bot       :scale 0.86}
    :teal-2  {:being :being/teal-bot       :scale 0.88}}

   ;; ── Dynamic Storyboard Props ─────────────────────────────────────────
   :props
   {:timer-dial-tick   {:kind :timer-dial :params {:r 0.21}}
    :timer-dial-teal1  {:kind :timer-dial :params {:r 0.19}}
    :timer-dial-teal2  {:kind :timer-dial :params {:r 0.19}}
    :timer-fly         {:kind :timer-unit :params {:spring-h 0.42}}
    :timer-discard     {:kind :timer-unit :params {:spring-h 0.32}}
    :clipboard-tick    {:kind :clipboard}
    :pencil-tick       {:kind :pencil}
    :pencil-ground     {:kind :pencil}
    :pencil-head       {:kind :pencil}

    ;; Paper ribbons (dragging tail, whipping sprint tails, top slot curls, ERR slip)
    :ribbon-drag       {:kind :ribbon :params {:mode "drag" :length 5.8 :width 0.32}}
    :ribbon-whip-1     {:kind :ribbon :params {:mode "whip" :length 4.4 :width 0.34}}
    :ribbon-whip-2     {:kind :ribbon :params {:mode "whip" :length 4.8 :width 0.28}}
    :ribbon-teal-1     {:kind :ribbon :params {:mode "whip" :length 2.8 :width 0.22}}
    :ribbon-teal-2     {:kind :ribbon :params {:mode "whip" :length 3.1 :width 0.24}}
    :curl-left         {:kind :ribbon :params {:mode "curl" :length 0.78 :width 0.24 :dir -1}}
    :curl-right        {:kind :ribbon :params {:mode "curl" :length 0.76 :width 0.24 :dir 1}}
    :curl-err          {:kind :ribbon :params {:mode "err"  :length 0.62 :width 0.32}}

    ;; Comic SFX callouts & motion guides
    :sfx-ding-l        {:kind :comic-text :params {:text "DING!"  :fill "#fff0a6" :accent "#e6b84c" :stroke "#3d2a12" :w 1.22 :h 0.54}}
    :sfx-ding-r        {:kind :comic-text :params {:text "DING!"  :fill "#fff0a6" :accent "#e6b84c" :stroke "#3d2a12" :w 1.22 :h 0.54}}
    :sfx-conflict      {:kind :comic-text :params {:text "?!"     :fill "#ffe44d" :accent "#ff801a" :stroke "#8c1616" :w 0.90 :h 0.72}}
    :sfx-boing         {:kind :comic-text :params {:text "BOING!" :fill "#fff2b3" :accent "#e5b84b" :stroke "#473114" :w 1.18 :h 0.46}}
    :boing-arc         {:kind :dashed-arc :params {:span 1.85 :height 0.72}}

    ;; Sweats, steam, exhaust, sparkles, papers
    :sweat-tick        {:kind :sweat-drops :params {:count 4}}
    :steam-timer       {:kind :steam-puff  :params {:count 4 :color (rgb "#eef4fa") :shade (rgb "#c9d6e3")}}
    :steam-kettle      {:kind :steam-puff  :params {:count 5 :color (rgb "#ffffff") :shade (rgb "#d4e4f2")}}
    :exhaust-car       {:kind :steam-puff  :params {:count 8 :color (rgb "#f2f8ff") :shade (rgb "#bdd7ed")}}
    :papers-balls      {:kind :paper-flock :params {:mode "balls"  :count 6  :span-x 7.5 :span-z 2.6}}
    :papers-frenzy     {:kind :paper-flock :params {:mode "tumble" :count 8  :span-x 4.2 :span-y 2.2 :span-z 2.0}}
    :papers-curb       {:kind :paper-flock :params {:mode "tumble" :count 18 :span-x 8.5 :span-y 3.6 :span-z 3.4}}
    :papers-joy        {:kind :paper-flock :params {:mode "tumble" :count 10 :span-x 4.6 :span-y 2.4 :span-z 1.4}}
    :sparkles-sky      {:kind :sparkle-field :params {:count 26 :radius 2.8 :height 18.0 :size 0.36}}
    :sparkles-beam     {:kind :sparkle-field :params {:count 24 :radius 2.6 :height 9.0  :size 0.24}}
    :sparkles-joy      {:kind :sparkle-field :params {:count 16 :radius 1.8 :height 2.4  :size 0.18}}

    ;; Interactive split-flap boards & sticker
    :board-orders      {:kind :split-flap :params {:header "ORDERS" :w 1.66 :h 2.02}}
    :board-stock       {:kind :split-flap :params {:header "STOCK"  :w 1.66 :h 2.02}}
    :board-cafe-far    {:kind :split-flap :params {:header "ORDERS" :w 1.38 :h 1.68}}
    :sticker-sold      {:kind :sticker    :params {:text "SOLD OUT" :w 1.44 :h 0.48}}

    ;; Red yarn crates, hero receipts, yarn cords, close-up brass mittens
    :crate-frenzy      {:kind :crate   :params {:variant "frenzy"    :w 2.25 :h 1.06 :d 1.35}}
    :crate-curb        {:kind :crate   :params {:variant "curb"      :w 1.65 :h 0.92 :d 1.15}}
    :crate-awe         {:kind :crate   :params {:variant "yarn-pile" :w 1.15 :h 0.58 :d 0.85}}
    :yarn-frenzy-l     {:kind :yarn    :params {:from [-1.05 1.32 0.20] :to [-0.25 0.92 0.82] :r 0.028 :sag 0.08}}
    :yarn-frenzy-r     {:kind :yarn    :params {:from [1.05 1.26 0.20]  :to [0.10 0.95 0.68]  :r 0.028 :sag 0.06}}
    :yarn-conflict     {:kind :yarn    :params {:from [-0.72 0.34 0.06] :to [0.72 0.34 0.06]  :r 0.032 :sag 0.04 :knot true}}
    :receipt-open      {:kind :receipt :params {:title "ORDERS"  :line1 "#418:" :line2 "OPEN"     :w 1.02 :h 1.38 :pin true :pin-x 0.36 :pin-y 0.36}}
    :receipt-refunded  {:kind :receipt :params {:title "BILLING" :line1 "#418:" :line2 "REFUNDED" :w 1.02 :h 1.38 :folded true :pin true :pin-x -0.36 :pin-y 0.36}}
    :mitten-left       {:kind :mitten-arm :params {:side -1}}
    :mitten-right      {:kind :mitten-arm :params {:side 1}}
    :mitten-cafe       {:kind :mitten-arm :params {:side -1}}

    ;; Toy cars
    :car-peach         {:kind :toy-car :params {:color (rgb "#f29d79")}}
    :car-mint          {:kind :toy-car :params {:color (rgb "#86d9b8")}}

    ;; Act 2 heavenly clouds, light shaft, Rindle tile + brass halo
    :clouds-sky        {:kind :cloud-ring  :params {:warm-ring false}}
    :clouds-reveal     {:kind :cloud-ring  :params {:warm-ring true}}
    :beam-sky          {:kind :light-beam  :params {:height 28.0 :top-r 1.25 :bot-r 4.6 :pool false :back-only false}}
    :beam-reveal       {:kind :light-beam  :params {:height 15.0 :top-r 1.20 :bot-r 3.8 :pool true  :back-only true}}
    :rindle-tile       {:kind :rindle-tile :params {:size 1.62}}

    ;; Act 3 live SQL cards, café furniture, espresso, rattling signs
    :card-hover        {:kind :live-card   :params {:variant "hover" :w 0.78}}
    :card-macro        {:kind :live-card   :params {:variant "macro" :w 1.06}}
    :card-table        {:kind :live-card   :params {:variant "table" :w 0.64}}
    :cafe-table        {:kind :cafe-table  :params {:r 0.88 :h 0.88}}
    :cafe-chair-l      {:kind :cafe-chair}
    :cafe-chair-r      {:kind :cafe-chair}
    :espresso-macro    {:kind :espresso    :params {:saucer true  :steam true}}
    :espresso-saucer   {:kind :espresso    :params {:saucer true  :saucer-only true}}
    :espresso-hand     {:kind :espresso    :params {:saucer false :steam true}}
    :rattle-orders     {:kind :rattle-sign :params {:text "ORDERS"  :w 2.75 :h 1.12 :phase 0.0}}
    :rattle-stock      {:kind :rattle-sign :params {:text "STOCK"   :w 2.55 :h 1.12 :phase 2.1}}
    :rattle-billing    {:kind :rattle-sign :params {:text "BILLING" :w 2.85 :h 1.12 :phase 4.2}}

    ;; Warm streetlamp soft radial glow halos for overcast Act 1 shots
    :lamp-halo-1       {:kind :lamp-halo :params {:r 1.8 :h 2.6 :opacity 0.56}}
    :lamp-halo-2       {:kind :lamp-halo :params {:r 1.8 :h 2.6 :opacity 0.46}}}

   ;; ── Procedural Fallback Audio Cues (used when audio-track isn't playing) ─
   :cues
   [{:at 0.22 :sound :sound/tick-clock   :pitch 1.0  :gain 0.4}
    {:at 0.70 :sound :sound/tick-clock   :pitch 0.92 :gain 0.35}
    {:at 1.18 :sound :sound/tick-clock   :pitch 1.0  :gain 0.4}
    {:at 1.66 :sound :sound/tick-clock   :pitch 0.92 :gain 0.35}
    {:at 2.14 :sound :sound/tick-clock   :pitch 1.0  :gain 0.4}
    {:at 2.62 :sound :sound/tick-clock   :pitch 0.92 :gain 0.35}
    {:at 3.10 :sound :sound/tick-clock   :pitch 1.0  :gain 0.4}
    {:at 4.08 :sound :sound/tick-ding    :pitch 1.0  :gain 0.85}
    {:at 5.25 :sound :sound/tick-ding    :pitch 1.03 :gain 0.85}
    {:at 8.65 :sound :sound/tick-flap    :pitch 1.0  :gain 0.8}
    {:at 12.15 :sound :sound/kettle-whistle :pitch 1.0 :gain 0.65}
    {:at 14.10 :sound :sound/tick-pin    :pitch 1.0  :gain 0.6}
    {:at 14.40 :sound :sound/tick-yarn   :pitch 1.0  :gain 0.6}
    {:at 15.45 :sound :sound/tick-yarn   :pitch 1.24 :gain 0.6}
    {:at 16.70 :sound :sound/tick-stop   :pitch 1.0  :gain 0.9}
    {:at 19.68 :sound :sound/tick-whoosh :pitch 1.0  :gain 0.75}
    {:at 21.85 :sound :sound/tick-sigh   :pitch 1.0  :gain 0.65}
    {:at 23.05 :sound :sound/tick-err    :pitch 1.0  :gain 0.7}
    {:at 24.70 :sound :sound/tick-choir  :pitch 0.88 :gain 0.7}
    {:at 28.08 :sound :sound/tick-choir  :pitch 1.0  :gain 0.8}
    {:at 29.85 :sound :sound/tick-ping   :pitch 1.19 :gain 0.85}
    {:at 33.15 :sound :sound/tick-boing  :pitch 1.0  :gain 0.85}
    {:at 34.45 :sound :sound/tick-chord  :pitch 1.0  :gain 0.6}
    {:at 38.10 :sound :sound/tick-ping   :pitch 1.0  :gain 0.9}
    {:at 39.65 :sound :sound/tick-ping   :pitch 1.0  :gain 0.65}
    {:at 43.55 :sound :sound/tick-ping   :pitch 1.0  :gain 0.75}
    {:at 46.88 :sound :sound/tick-chord  :pitch 0.75 :gain 0.7}
    {:at 47.53 :sound :sound/tick-ping   :pitch 1.19 :gain 0.9}]

   ;; ══════════════════════════════════════════════════════════════════════
   ;; 13 STORYBOARD SHOTS (52.00s exact @ 24 fps = 1,248 frames)
   ;; ══════════════════════════════════════════════════════════════════════
   :shots
   [;; ── SHOT 01: The Drag (0.00 – 4.00s) ─────────────────────────────────
    (shot :01
      {:title "The Drag"
       :from 0.00 :to 4.00
       :caption {:text "Your agent works in a live world." :in 0.55 :out 0.35 :dot false}
       :camera
       {:pos  [(kf 0.0 [-6.8 2.25 6.45]) (kf 4.0 [-4.4 2.25 6.45] :linear)]
        :look [(kf 0.0 [2.8 1.98 -1.1]) (kf 4.0 [5.2 1.98 -1.1] :linear)]
        :fov  44
        :outline-dist 7.8}
       :atmosphere atm-overcast
       :actors
       {:tick
        {:at [(kf 0.0 [-0.8 0.22 -1.05]) (kf 4.0 [1.7 0.22 -1.05] :linear)]
         :yaw 18
         :rot [(kf 0.0 [10 0 0]) (kf 2.0 [13 0 0] :ease-in-out-sine) (kf 4.0 [10 0 0] :ease-in-out-sine)]
         :gait-speed 0.72
         :gait-amp 0.56
         :bob-amp 0.045
         :waddle-amp 3.5
         :expression :burnt-out
         :look [0.22 -0.32]
         :blink [(kf 0.0 0) (kf 1.65 0) (kf 1.80 1) (kf 1.98 0) (kf 4.0 0)]
         :hide-joints [:face-default]
         :joints {:arm-right [16 0 -8]
                  :arm-left  [20 12 10]
                  :crank     [(kf 0.0 [0 0 0]) (kf 4.0 [-210 0 0])]
                  :timer     [8 0 -4]}}}
       :props
       {:timer-dial-tick {:attach {:actor :tick :joint :timer :offset [0 0.50 0.088]}
                          :params {:hand [(kf 0 38) (kf 4 72)]}}
        :pencil-tick     {:attach {:actor :tick :joint :arm-right :offset [-0.14 -0.64 0.14] :rot [78 0 18]}
                          :scale 0.85}
        :clipboard-tick  {:attach {:actor :tick :joint :arm-left :offset [0.16 -0.66 0.22] :rot [28 -25 -16]}
                          :scale 0.96}
        :ribbon-drag     {:at [(kf 0.0 [-0.95 0.24 -1.42]) (kf 4.0 [1.55 0.24 -1.42] :linear)]
                          :rot [0 8 0]
                          :params {:speed 2.6 :amp 0.18 :length 5.8}}
        :curl-left       {:attach {:actor :tick :offset [-0.20 1.72 0.12] :rot [0 0 10]}
                          :scale 0.65
                          :params {:speed 2.2 :amp 0.03 :arch 1.2 :dir -1}}
        :curl-right      {:attach {:actor :tick :offset [0.14 1.72 0.14] :rot [0 -18 -8]}
                          :scale 0.58
                          :params {:speed 2.0 :amp 0.03 :arch 1.15 :dir 1}}
        :papers-balls    {:at [0.4 0.22 -1.8]}
        :lamp-halo-1     {:at [4.0 4.25 0.58]}
        :lamp-halo-2     {:at [12.4 4.25 0.58]}}})

    ;; ── SHOT 02: Timer DING! DING! (4.00 – 6.95s) ────────────────────────
    (shot :02
      {:title "Timer DING!"
       :from 4.00 :to 6.95
       :caption {:text "Every few seconds: re-check everything." :in 0.22 :out 0.20 :dot false}
       :camera
       {:pos  [(kf 0.0 [-3.25 1.82 2.95]) (kf 0.16 [-3.20 1.84 3.12] :ease-out-back) (kf 2.95 [-3.18 1.82 3.04])]
        :look [-4.15 1.78 -1.10]
        :fov  35
        :shake {:amp [(kf 0.0 0.055) (kf 0.45 0.015) (kf 1.22 0.012) (kf 1.28 0.055) (kf 1.75 0.008) (kf 2.95 0.0)] :freq 54}
        :outline-dist 4.0}
       :atmosphere atm-overcast-tight
       :actors
       {:tick
        {:at [(kf 0.0 [-4.2 0.22 -1.1]) (kf 0.14 [-4.25 0.26 -1.18] :ease-out-back) (kf 2.30 [-4.2 0.22 -1.1]) (kf 2.95 [-4.2 0.19 -1.1])]
         :yaw 20
         :rot [(kf 0.0 [-10 0 3]) (kf 0.22 [-6 0 -2]) (kf 1.28 [-12 0 4]) (kf 2.40 [6 0 0] :ease-out-cubic)]
         :squash [(kf 0.0 1.13) (kf 0.22 0.96 :ease-out-back) (kf 1.26 1.12) (kf 1.50 0.98) (kf 2.95 0.92)]
         :vibrate [(kf 0.0 0.025) (kf 0.5 0.012) (kf 1.25 0.028) (kf 1.9 0.008) (kf 2.4 0.0)]
         :expression [(kf 0.0 :panic) (kf 2.42 :burnt-out)]
         :look [(kf 0.0 [0.12 0.12]) (kf 0.6 [-0.14 0.10]) (kf 1.3 [0.18 0.18]) (kf 2.4 [0.0 -0.22])]
         :blink [(kf 0.0 0) (kf 2.45 0) (kf 2.65 0.65) (kf 2.95 0.45)]
         :hide-joints [:face-default]
         :joints {:arm-right [(kf 0.0 [-52 -8 -58]) (kf 1.28 [-62 -10 -68]) (kf 2.6 [-22 0 -16])]
                  :arm-left  [(kf 0.0 [-56 22 18]) (kf 1.28 [-66 24 22]) (kf 2.6 [-26 14 14])]
                  :timer     [(kf 0.0 [0 0 -16]) (kf 0.12 [0 0 16]) (kf 0.24 [0 0 -14]) (kf 0.36 [0 0 13])
                              (kf 1.25 [0 0 -18]) (kf 1.38 [0 0 18]) (kf 1.52 [0 0 -12]) (kf 2.2 [8 0 6])]}}}
       :props
       {:timer-dial-tick {:attach {:actor :tick :joint :timer :offset [0 0.50 0.088]}
                          :params {:hand [(kf 0 32) (kf 1.25 360) (kf 2.2 520)]
                                   :ringing [(kf 0.0 1.15) (kf 0.65 0.72) (kf 1.25 1.25) (kf 2.0 0.5) (kf 2.35 0.0)]}}
        :pencil-tick     {:attach {:actor :tick :joint :arm-right :offset [-0.14 -0.62 0.14] :rot [8 0 -22]}
                          :scale 0.88}
        :clipboard-tick  {:attach {:actor :tick :joint :arm-left :offset [0.12 -0.58 0.22] :rot [12 -32 -14]}
                          :scale 0.94}
        :curl-left       {:attach {:actor :tick :offset [-0.22 1.72 0.14] :rot [0 0 14]}
                          :scale [(kf 0.0 0.62) (kf 0.35 1.08 :ease-out-back) (kf 2.95 1.12)]
                          :params {:speed 14.0 :amp 0.08 :lift 0.22 :arch 1.18 :dir -1}}
        :curl-right      {:attach {:actor :tick :offset [0.18 1.72 0.16] :rot [0 0 -12]}
                          :scale [(kf 0.0 0.58) (kf 0.42 1.05 :ease-out-back) (kf 2.95 1.08)]
                          :params {:speed 13.0 :amp 0.07 :lift 0.20 :arch 1.15 :dir 1}}
        :sfx-ding-l      {:at [(kf 0.0 [-5.22 2.38 -0.92]) (kf 0.18 [-5.28 2.44 -0.92] :ease-out-back) (kf 2.95 [-5.25 2.42 -0.92])]
                          :rot [0 16 14]
                          :scale [(kf 0.0 0.4) (kf 0.14 0.96 :ease-out-back) (kf 1.25 0.88) (kf 1.36 1.06 :ease-out-back) (kf 2.35 0.86)]
                          :opacity [(kf 0.0 1) (kf 2.15 1) (kf 2.48 0)]
                          :params {:bounce 0.10 :freq 22}}
        :sfx-ding-r      {:at [(kf 0.0 [-3.08 2.42 -0.92]) (kf 0.18 [-3.02 2.46 -0.92] :ease-out-back) (kf 2.95 [-3.05 2.44 -0.92])]
                          :rot [0 16 -12]
                          :scale [(kf 0.0 0.4) (kf 0.16 0.96 :ease-out-back) (kf 1.25 0.88) (kf 1.38 1.06 :ease-out-back) (kf 2.35 0.86)]
                          :opacity [(kf 0.0 1) (kf 2.15 1) (kf 2.48 0)]
                          :params {:bounce 0.10 :freq 20}}
        :sweat-tick      {:at [-4.15 1.65 -0.78]
                          :opacity [(kf 0.0 1) (kf 2.2 1) (kf 2.55 0)]
                          :params {:dist 0.72 :speed 2.6}}
        :steam-timer     {:at [-4.20 2.74 -1.12]
                          :opacity [(kf 0.0 0) (kf 2.28 0) (kf 2.45 0.95) (kf 2.95 0.8)]
                          :params {:rise 0.65 :spread 0.24 :speed 1.6}}}
       :fx
       [{:kind :shock-lines :alpha [(kf 0.0 0.92) (kf 2.15 0.84) (kf 2.55 0.0)] :count 32}
        {:kind :flash :at 0.04 :duration 0.09 :color warm-flash :alpha 0.24}
        {:kind :flash :at 1.25 :duration 0.09 :color warm-flash :alpha 0.22}]})

    ;; ── SHOT 03: Orders Sprint + Sprocket Frog Cameo (6.95 – 10.85s) ─────
    (shot :03
      {:title "Orders Sprint"
       :from 6.95 :to 10.85
       :caption {:text "Stale the second you turn around." :in 0.24 :out 0.22 :dot false}
       :camera
       {:pos  [(kf 0.0 [-13.2 2.40 7.6]) (kf 3.90 [-11.8 2.36 7.5] :ease-in-out-sine)]
        :look [(kf 0.0 [-3.2 1.65 -4.0]) (kf 3.90 [-2.2 1.65 -4.0] :ease-in-out-sine)]
        :fov  40
        :outline-dist 11.2}
       :atmosphere atm-overcast
       :actors
       {;; Sprocket Frog (core roster cameo!) cheerfully flips ORDERS board behind Tick's back!
        :frog
        {:at [(kf 0.0 [-6.05 0.22 -2.95]) (kf 1.65 [-5.95 0.22 -2.90]) (kf 1.95 [-5.95 0.56 -2.90] :ease-out-quad) (kf 2.25 [-5.95 0.22 -2.90] :ease-in-quad)
              (kf 2.85 [-5.95 0.52 -2.90] :ease-out-quad) (kf 3.15 [-5.95 0.22 -2.90] :ease-in-quad) (kf 3.90 [-5.95 0.22 -2.90])]
         :yaw -18
         :bob-amp 0.06
         :bob-freq 7.5
         :squash [(kf 0 1) (kf 1.65 0.86) (kf 1.92 1.14) (kf 2.25 0.88) (kf 2.5 1.0)]
         :joints {:arm-left  [(kf 0 [-68 -20 35]) (kf 1.55 [-96 -12 52]) (kf 1.75 [-55 -15 24]) (kf 2.4 [-118 0 54] :ease-out-back) (kf 3.9 [-110 0 48])]
                  :arm-right [(kf 0 [18 0 -18]) (kf 2.2 [-95 0 -42] :ease-out-back) (kf 3.9 [-86 0 -38])]
                  :neck      [(kf 0 [-6 16 0]) (kf 2.0 [-12 -8 0]) (kf 3.9 [-8 6 0])]}}
        ;; Panicked Tick waddle-sprints rightward (angled 3/4 toward camera so face reads clearly!)
        :tick
        {:at [(kf 0.0 [-1.6 0.22 -0.95]) (kf 3.90 [2.1 0.22 -0.95] :linear)]
         :yaw 4
         :rot [11 0 0]
         :gait-speed 2.85
         :gait-amp 1.15
         :bob-amp 0.14
         :waddle-amp 8.0
         :expression :stress
         :look [0.45 -0.22]
         :hide-joints [:face-default]
         :joints {:arm-right [(kf 0 [-72 34 -18]) (kf 0.35 [-84 44 -12]) (kf 0.70 [-68 28 -22]) (kf 1.05 [-84 44 -12])
                              (kf 1.40 [-68 28 -22]) (kf 1.75 [-84 44 -12]) (kf 2.10 [-68 28 -22]) (kf 2.45 [-84 44 -12])
                              (kf 2.80 [-68 28 -22]) (kf 3.15 [-84 44 -12]) (kf 3.50 [-68 28 -22]) (kf 3.90 [-82 42 -12])]
                  :arm-left  [-68 -24 14]
                  :crank     [(kf 0 [0 0 0]) (kf 3.9 [-780 0 0])]
                  :timer     [(kf 0 [-10 0 -14]) (kf 0.4 [-10 0 14]) (kf 0.8 [-10 0 -14]) (kf 1.2 [-10 0 14])
                              (kf 1.6 [-10 0 -14]) (kf 2.0 [-10 0 14]) (kf 2.4 [-10 0 -14]) (kf 2.8 [-10 0 14])
                              (kf 3.2 [-10 0 -14]) (kf 3.6 [-10 0 14]) (kf 3.9 [-10 0 -10])]}}}
       :props
       {:board-orders    {:at [-4.45 0.22 -1.95] :rot [0 -32 0]
                          :params {:row1 "#418:OPEN"
                                   :row2a "ACTIVE   "
                                   :row2b "CANCELLED"
                                   :flip [(kf 0.0 0.0) (kf 1.45 0.0) (kf 1.92 1.0 :ease-in-out-quad) (kf 3.9 1.0)]
                                   :sticker 0.0}}
        :car-peach       {:at [-10.6 0.0 -11.2] :rot [0 -86 0]}
        :timer-dial-tick {:attach {:actor :tick :joint :timer :offset [0 0.50 0.088]}
                          :params {:hand [(kf 0 60) (kf 3.9 720)] :ringing 0.48}}
        :pencil-tick     {:attach {:actor :tick :joint :arm-right :offset [-0.14 -0.60 0.14] :rot [82 0 36]} :scale 0.85}
        :clipboard-tick  {:attach {:actor :tick :joint :arm-left  :offset [0.12 -0.60 0.22] :rot [18 -32 -12]} :scale 0.96}
        :ribbon-whip-1   {:at [(kf 0.0 [-2.05 1.32 -1.35]) (kf 3.90 [1.65 1.32 -1.35] :linear)]
                          :params {:speed 11.5 :amp 0.38 :length 3.8 :lift 0.24}}
        :curl-left       {:attach {:actor :tick :offset [-0.20 1.72 0.10] :rot [0 0 18]} :scale 0.85
                          :params {:speed 12.0 :amp 0.08 :lift 0.18 :dir -1}}
        :curl-right      {:attach {:actor :tick :offset [0.16 1.72 0.14] :rot [0 0 -14]} :scale 0.78
                          :params {:speed 11.0 :amp 0.07 :lift 0.16 :dir 1}}
        :lamp-halo-1     {:at [-7.4 4.25 -9.8]}}})

    ;; ── SHOT 04: Stock Sprint + Magma Kettle Cameo (10.85 – 13.80s) ──────
    (shot :04
      {:title "Stock Sprint"
       :from 10.85 :to 13.80
       :caption {:text "Across every single table." :in 0.20 :out 0.20 :dot false}
       :camera
       {:pos  [(kf 0.0 [-10.8 2.20 6.8]) (kf 2.95 [-9.9 2.15 6.6] :ease-in-out-sine)]
        :look [(kf 0.0 [-2.6 1.55 -3.2]) (kf 2.95 [-2.1 1.55 -3.2] :ease-in-out-sine)]
        :fov  39
        :roll -3.8
        :outline-dist 10.0}
       :atmosphere atm-overcast
       :actors
       {;; Tick sprints on left (stays clear of STOCK board with readable 3/4 stressed face!)
        :tick
        {:at [(kf 0.0 [-6.5 0.22 -1.65]) (kf 2.95 [-5.2 0.22 -1.35] :linear)]
         :yaw -2
         :rot [12 0 0]
         :gait-speed 3.2
         :gait-amp 1.2
         :bob-amp 0.14
         :waddle-amp 8.0
         :expression :stress
         :look [0.42 -0.22]
         :hide-joints [:face-default]
         :joints {:arm-right [(kf 0 [-74 36 -18]) (kf 0.4 [-86 46 -10]) (kf 0.8 [-70 28 -22]) (kf 1.2 [-86 46 -10])
                              (kf 1.6 [-70 28 -22]) (kf 2.0 [-86 46 -10]) (kf 2.4 [-70 28 -22]) (kf 2.95 [-84 44 -10])]
                  :arm-left  [-70 -26 14]
                  :crank     [(kf 0 [0 0 0]) (kf 2.95 [-720 0 0])]
                  :timer     [(kf 0 [-12 0 -16]) (kf 0.5 [-12 0 16]) (kf 1.0 [-12 0 -16]) (kf 1.5 [-12 0 16])
                              (kf 2.0 [-12 0 -16]) (kf 2.5 [-12 0 16]) (kf 2.95 [-12 0 -12])]}}
        ;; Magma Kettle (core roster cameo!) bounces in from right, slaps SOLD OUT sticker & cheers!
        :kettle
        {:at [(kf 0.0 [1.3 0.22 -0.65]) (kf 1.25 [-0.65 0.22 -1.10] :ease-out-cubic) (kf 1.42 [-0.82 0.22 -1.14])
              (kf 1.90 [-0.30 0.58 -0.95] :ease-out-quad) (kf 2.25 [-0.30 0.22 -0.95] :ease-in-quad)
              (kf 2.95 [-0.22 0.22 -0.95])]
         :yaw [(kf 0.0 -42) (kf 1.35 -54) (kf 1.85 -18 :ease-out-back) (kf 2.95 -16)]
         :gait-speed [(kf 0.0 2.4) (kf 1.30 0.0 :step)]
         :bob-amp 0.11
         :waddle-amp 8.0
         :squash [(kf 0 1) (kf 1.35 0.84) (kf 1.52 1.15 :ease-out-back) (kf 2.25 0.88) (kf 2.95 1.0)]
         :joints {:arm-left  [(kf 0 [-68 -24 14]) (kf 1.35 [-88 -16 12]) (kf 1.75 [-135 0 42] :ease-out-back) (kf 2.95 [-126 0 38])]
                  :arm-right [(kf 0 [-68 24 -14]) (kf 1.35 [-88 16 -12]) (kf 1.75 [-135 0 -42] :ease-out-back) (kf 2.95 [-126 0 -38])]
                  :lid-cap   [(kf 0 [0 0 0]) (kf 1.35 [-14 0 12]) (kf 1.65 [12 0 -12]) (kf 2.2 [-10 0 8]) (kf 2.95 [0 0 0])]}}}
       :props
       {:board-stock     {:at [-2.65 0.22 -1.65] :rot [0 -30 0]
                          :params {:row1 "SKU-9:   "
                                   :row2a "12 LEFT  "
                                   :row2b "12 LEFT  "
                                   :flip 0.0
                                   :sticker [(kf 0.0 0.0) (kf 1.34 0.0) (kf 1.48 1.0 :ease-out-back) (kf 2.95 1.0)]}}
        ;; Sticker held cleanly in front of Magma Kettle's spout until slap moment at +1.36s!
        :sticker-sold    {:at [(kf 0.0 [0.42 0.86 0.36]) (kf 1.25 [-1.45 0.96 -0.15] :ease-out-cubic) (kf 1.36 [-2.48 1.12 -1.35])]
                          :rot [0 -30 8]
                          :opacity [(kf 0.0 1) (kf 1.35 1) (kf 1.37 0 :step)]}
        :steam-kettle    {:at [(kf 0.0 [0.65 1.78 -0.45]) (kf 1.25 [-1.25 1.82 -0.95] :ease-out-cubic) (kf 2.95 [-0.60 1.98 -0.75])]
                          :params {:rise 1.25 :spread 0.36 :speed 2.2}}
        :timer-dial-tick {:attach {:actor :tick :joint :timer :offset [0 0.50 0.088]}
                          :params {:hand [(kf 0 0) (kf 2.95 660)] :ringing 0.65}}
        :pencil-tick     {:attach {:actor :tick :joint :arm-right :offset [-0.14 -0.60 0.14] :rot [82 0 36]} :scale 0.85}
        :clipboard-tick  {:attach {:actor :tick :joint :arm-left  :offset [0.12 -0.60 0.22] :rot [18 -32 -12]} :scale 0.96}
        :ribbon-whip-1   {:at [(kf 0.0 [-6.88 1.56 -1.98]) (kf 2.95 [-5.58 1.56 -1.68] :linear)]
                          :rot [0 -18 0]
                          :params {:speed 13.0 :amp 0.42 :length 4.8 :lift 0.52}}
        :ribbon-whip-2   {:at [(kf 0.0 [-6.78 0.98 -2.08]) (kf 2.95 [-5.48 0.98 -1.78] :linear)]
                          :rot [0 -14 0]
                          :params {:speed 11.2 :amp 0.34 :length 4.4 :lift -0.10}}
        :sweat-tick      {:at [(kf 0.0 [-6.05 1.62 -1.25]) (kf 2.95 [-4.75 1.62 -0.95] :linear)]
                          :params {:dist 0.52 :speed 3.0}}}
       :fx
       [{:kind :flash :at 0.0 :duration 0.07 :color warm-flash :alpha 0.16}
        {:kind :flash :at 1.36 :duration 0.08 :color warm-flash :alpha 0.18}]})

    ;; ── SHOT 05: Join Frenzy Over Wooden Crate (13.80 – 16.70s) ──────────
    (shot :05
      {:title "Join Frenzy"
       :from 13.80 :to 16.70
       :caption {:text "Save notes. Stitch them together later." :in 0.20 :out 0.20 :dot false}
       :camera
       {:pos  [(kf 0.0 [3.95 2.98 4.10]) (kf 2.90 [4.15 2.88 3.80] :ease-in-out-sine)]
        :look [5.68 1.40 -1.35]
        :fov  40
        :shake {:amp 0.015 :freq 38}
        :outline-dist 5.5}
       :atmosphere atm-overcast-tight
       :actors
       {:tick
        {:at [6.05 0.62 -2.35]
         :yaw -18
         :rot [(kf 0 [8 0 0]) (kf 0.5 [12 0 0]) (kf 1.0 [6 0 0]) (kf 1.5 [13 0 0]) (kf 2.0 [7 0 0]) (kf 2.9 [11 0 0])]
         :vibrate 0.022
         :squash [(kf 0 0.96) (kf 0.4 1.04) (kf 0.8 0.94) (kf 1.2 1.05) (kf 1.8 0.95) (kf 2.9 1.02)]
         :expression :frenzy
         :look [(kf 0 [-0.15 -0.22]) (kf 0.9 [0.22 -0.18]) (kf 1.8 [-0.20 -0.25]) (kf 2.9 [0.15 -0.22])]
         :hide-joints [:face-default]
         :joints {:arm-right [(kf 0 [-48 -18 -86]) (kf 0.45 [-68 -26 -104]) (kf 0.95 [-44 -14 -76]) (kf 1.45 [-74 -24 -108])
                              (kf 2.0 [-46 -16 -80]) (kf 2.9 [-70 -24 -102])]
                  :arm-left  [(kf 0 [-46 20 88]) (kf 0.5 [-74 28 108]) (kf 1.05 [-44 18 76]) (kf 1.6 [-78 24 104])
                              (kf 2.2 [-46 18 80]) (kf 2.9 [-72 26 104])]
                  :timer     [(kf 0 [-6 0 -20]) (kf 0.3 [-6 0 18]) (kf 0.6 [-6 0 -20]) (kf 0.9 [-6 0 18])
                              (kf 1.2 [-6 0 -20]) (kf 1.5 [-6 0 18]) (kf 1.8 [-6 0 -20]) (kf 2.1 [-6 0 18])
                              (kf 2.4 [-6 0 -20]) (kf 2.9 [-6 0 16])]}}}
       :props
       {:crate-frenzy    {:at [5.48 0.22 -0.68] :rot [0 -18 0] :scale [1.02 0.88 0.86]}
        :yarn-frenzy-l   {:at [5.68 0.52 -1.58] :rot [0 -18 0] :params {:twang 0.022}}
        :yarn-frenzy-r   {:at [5.68 0.52 -1.58] :rot [0 -18 0] :params {:twang 0.026}}
        :timer-dial-tick {:attach {:actor :tick :joint :timer :offset [0 0.50 0.088]}
                          :params {:hand [(kf 0 0) (kf 2.9 960)] :ringing 0.72}}
        :pencil-head     {:attach {:actor :tick :offset [0.28 1.76 0.18] :rot [12 0 -58]} :scale 0.85}
        :curl-left       {:attach {:actor :tick :offset [-0.20 1.72 0.14] :rot [0 0 14]} :scale 0.82
                          :params {:speed 12 :amp 0.08 :lift 0.16 :dir -1}}
        :curl-right      {:attach {:actor :tick :offset [0.20 1.72 0.12] :rot [0 0 -16]} :scale 0.75
                          :params {:speed 13 :amp 0.08 :lift 0.18 :dir 1}}
        :sweat-tick      {:at [5.98 2.02 -1.88] :params {:dist 0.72 :speed 3.4}}
        :papers-frenzy   {:at [5.55 1.55 -2.65] :params {:wind-x -0.75 :swirl 0.42}}}})

    ;; ── SHOT 06: Conflict Close-Up Insert (16.70 – 19.65s) ───────────────
    (shot :06
      {:title "Conflict Close-Up"
       :from 16.70 :to 19.65
       :caption {:text "Except two polls never agree." :in 0.20 :out 0.22 :dot false}
       :camera
       {:pos  [(kf 0.0 [7.40 1.62 4.25]) (kf 2.95 [7.40 1.62 4.02] :ease-out-cubic)]
        :look [7.40 1.62 -0.60]
        :fov  35
        :outline-dist 4.2}
       :atmosphere atm-overcast-tight
       :actors
       {:tick
        {:at [7.40 0.22 -0.65]
         :yaw 0
         :rot [-4 0 0]
         :expression :conflict
         :look [(kf 0.0 [-0.85 0.02] :step)
                (kf 0.55 [0.85 0.02] :ease-out-quad)
                (kf 1.10 [-0.85 0.02] :ease-out-quad)
                (kf 1.65 [0.85 0.02] :ease-out-quad)
                (kf 2.15 [0.0 0.06] :ease-out-back)
                (kf 2.95 [0.0 0.06])]
         :hide-joints [:face-default :arm-left :arm-right]
         :joints {:timer [(kf 0 [0 0 8]) (kf 1.6 [0 0 -8]) (kf 2.95 [0 0 6])]}}}
       :props
       {:timer-dial-tick  {:attach {:actor :tick :joint :timer :offset [0 0.50 0.088]}
                           :params {:hand 55}}
        :curl-right       {:attach {:actor :tick :offset [0.04 1.72 0.16] :rot [20 0 -10]} :scale 0.52
                           :params {:speed 3.5 :amp 0.02 :arch 1.1 :dir 1}}
        :receipt-open     {:at [6.36 1.50 0.36] :rot [0 10 6]
                           :params {:tremble 0.012}}
        :receipt-refunded {:at [8.44 1.50 0.36] :rot [0 -10 -6]
                           :params {:tremble 0.012}}
        :yarn-conflict    {:at [7.40 1.60 0.48]
                           :scale [0.98 1.0 1.0]
                           :params {:twang 0.006}}
        :mitten-left      {:at [5.58 1.36 0.46] :rot [0 12 -24] :scale 1.22
                           :params {:tremble 0.012}}
        :mitten-right     {:at [9.22 1.36 0.46] :rot [0 -12 24] :scale 1.22
                           :params {:tremble 0.012}}
        :sfx-conflict     {:at [7.96 2.34 0.16] :rot [0 0 -8]
                           :scale [(kf 0.0 0.35) (kf 0.18 1.06 :ease-out-back) (kf 1.6 0.96) (kf 2.18 1.14 :ease-out-back) (kf 2.95 1.04)]
                           :params {:bounce 0.08 :freq 10}}
        :papers-frenzy    {:at [7.6 1.80 -2.4] :params {:wind-x 0.55 :swirl 0.32}}}
       :fx
       [{:kind :flash :at 0.0 :duration 0.08 :color warm-flash :alpha 0.18}]})

    ;; ── SHOT 07: Curb Meltdown (19.65 – 24.55s) ──────────────────────────
    (shot :07
      {:title "Curb Meltdown"
       :from 19.65 :to 24.55
       :caption {:text "If only there were a better way." :in 1.80 :out 0.28 :dot false}
       :camera
       {:pos  [(kf 0.0 [-1.35 1.72 7.25]) (kf 4.90 [-1.05 1.68 7.50] :ease-in-out-sine)]
        :look [1.55 1.32 -1.0]
        :fov  42
        :outline-dist 8.2}
       :atmosphere atm-overcast
       :actors
       {;; Defeated Tick sitting slumped on the salmon-peach North curb facing camera-right!
        :tick
        {:at [-0.95 -0.02 0.26]
         :yaw 22
         :rot [(kf 0.0 [10 0 0]) (kf 2.20 [10 0 0]) (kf 2.90 [17 0 0] :ease-in-out-sine) (kf 4.90 [15 0 0])]
         :squash [(kf 0 1.0) (kf 2.25 1.03) (kf 2.95 0.93 :ease-in-out-sine) (kf 4.9 0.95)]
         :expression :burnt-out
         :look [0.05 -0.35]
         :blink [(kf 0 0) (kf 1.1 0) (kf 1.28 1) (kf 1.48 0) (kf 3.2 0) (kf 3.45 1) (kf 3.72 0.2) (kf 4.9 0.25)]
         :hide-joints [:face-default]
         :pose :sit
         :joints {:timer [12 0 -8]}}}
       :props
       {:crate-curb      {:at [-2.42 0.22 -0.18] :rot [0 22 0] :scale 0.88}
        :timer-dial-tick {:attach {:actor :tick :joint :timer :offset [0 0.50 0.088]}
                          :params {:hand 20}}
        :curl-err        {:attach {:actor :tick :offset [0.10 1.72 0.22] :rot [10 0 0]}
                          :scale [(kf 0.0 1.05) (kf 3.35 1.05) (kf 3.55 1.22 :ease-out-back) (kf 4.9 1.12)]}
        :pencil-ground   {:at [0.15 0.06 1.32] :rot [0 -18 90] :scale 0.96}
        ;; Boxy mint-and-cream toy car zooming away rightward down the dark asphalt road!
        :car-mint        {:at [(kf 0.0 [0.9 0.0 2.75]) (kf 2.6 [6.2 0.0 2.55] :ease-in-quad) (kf 4.9 [18.5 0.0 2.35] :linear)]
                          :rot [0 -14 0]
                          :scale 1.05
                          :params {:wheel-spin 14.0 :bounce 0.04}}
        :exhaust-car     {:at [(kf 0.0 [-0.2 0.36 2.95]) (kf 2.6 [4.8 0.36 2.75] :ease-in-quad) (kf 4.9 [16.5 0.36 2.55])]
                          :scale 1.35
                          :opacity [(kf 0 0.95) (kf 3.2 0.75) (kf 4.9 0.0)]
                          :params {:rise 0.95 :spread 0.75 :speed 2.2 :dir-x -1.0}}
        :papers-curb     {:at [(kf 0.0 [2.6 0.95 1.8]) (kf 4.9 [6.2 0.75 1.4])]
                          :params {:wind-x 2.6 :swirl 0.82}}}})

    ;; ── SHOT 08: Clouds Part — Dramatic Upward Sky Shot (24.55 – 28.15s) ─
    (shot :08
      {:title "Clouds Part"
       :from 24.55 :to 28.15
       :xfade 0.38
       :camera
       {:pos  [(kf 0.0 [-12.2 2.10 4.6]) (kf 3.60 [-12.2 2.75 -0.4] :ease-in-out-sine)]
        :look [(kf 0.0 [-12.2 12.6 -22.0]) (kf 3.60 [-12.2 14.0 -22.0] :ease-in-out-sine)]
        :fov  [(kf 0.0 54) (kf 3.60 48 :ease-in-out-sine)]
        :outline-dist 18.0}
       :atmosphere atm-heavens-dark
       :actors {}
       :props
       {:clouds-sky   {:at [-12.2 14.6 -21.0]
                       :rot [26 0 0]
                       :scale [1.45 1.38 1.15]
                       :params {:spread [(kf 0.0 -0.9) (kf 3.60 1.15 :ease-out-cubic)]}}
        :beam-sky     {:at [-12.2 0.0 -22.8]
                       :scale [(kf 0.0 [0.68 1.45 0.68]) (kf 3.60 [0.96 1.45 0.96] :ease-out-cubic)]
                       :params {:intensity [(kf 0.0 0.82) (kf 3.60 1.04 :ease-in-out-sine)]}}
        :sparkles-sky {:at [-12.2 2.0 -19.5]
                       :scale 1.25
                       :params {:fall 0.55}}}
       :fx
       [{:kind :flash :at 3.36 :duration 0.24 :ramp-in true :color warm-flash :alpha 0.68 :power 1.5}]})

    ;; ── SHOT 09: Rindle Descends — Savior Reveal (28.15 – 33.05s) ────────
    (shot :09
      {:title "Meet Rindle"
       :from 28.15 :to 33.05
       :caption {:text "Meet Rindle." :in 1.55 :out 0.35 :dot true}
       :camera
       {:pos  [(kf 0.0 [-12.2 1.85 2.4]) (kf 4.90 [-12.2 2.02 4.1] :ease-in-out-sine)]
        :look [(kf 0.0 [-12.2 2.75 -7.5]) (kf 4.90 [-12.2 2.68 -7.5] :ease-in-out-sine)]
        :fov  44
        :outline-dist 9.8}
       :atmosphere atm-rindle-glow
       :actors
       {:tick
        {:at [-12.2 0.0 -6.8]
         :yaw 0
         :rot [-16 0 0]
         :scale 1.14
         :bob-amp 0.025
         :bob-freq 2.4
         :expression :awe
         :look [0.0 0.35]
         :hide-joints [:face-default]
         :pose :awe}}
       :props
       {:clouds-reveal   {:at [-12.2 8.1 -9.8]
                          :rot [14 0 0]
                          :scale [1.48 1.18 1.0]
                          :params {:spread [(kf 0.0 0.1) (kf 4.90 0.75 :ease-out-cubic)]}}
        :beam-reveal     {:at [-12.2 0.0 -7.5]
                          :params {:intensity [(kf 0.0 1.06) (kf 1.5 0.98) (kf 4.9 1.02)]}}
        :rindle-tile     {:at [(kf 0.0 [-12.2 5.45 -6.8]) (kf 2.1 [-12.2 4.22 -6.8] :ease-out-cubic) (kf 4.9 [-12.2 3.96 -6.8] :ease-in-out-sine)]
                          :rot [(kf 0.0 [8 -14 -8]) (kf 4.9 [5 -10 -10] :ease-in-out-sine)]
                          :scale 1.06}
        :timer-dial-tick {:attach {:actor :tick :joint :timer :offset [0 0.50 0.088]}
                          :params {:hand 48}}
        :curl-left       {:attach {:actor :tick :offset [-0.22 1.72 0.12] :rot [0 0 12]} :scale 0.65
                          :params {:speed 4.5 :amp 0.04 :dir -1}}
        :curl-right      {:attach {:actor :tick :offset [0.18 1.72 0.14] :rot [0 0 -10]} :scale 0.62
                          :params {:speed 4.2 :amp 0.04 :dir 1}}
        :crate-awe       {:at [-10.0 0.0 -7.2] :rot [0 -20 0]}
        :ribbon-drag     {:at [-12.68 0.02 -7.0] :scale 0.65 :params {:speed 1.6 :amp 0.08 :length 3.2}}
        :sparkles-beam   {:at [-12.2 0.8 -6.2] :params {:fall 0.45}}}
       :fx
       [{:kind :flash :at 0.0 :duration 0.42 :color warm-flash :alpha 0.78 :power 2.0}
        {:kind :ping  :at 1.70 :duration 1.40 :target :rindle-tile :screen [0.542 0.445]
                      :r0 24 :r1 195 :width 5.2 :color (rgb "#ff8826") :alpha 0.78 :double true}]})

    ;; ── SHOT 10: Goodbye, Timer! BOING! (33.05 – 36.95s) ─────────────────
    (shot :10
      {:title "Timer Pops Off"
       :from 33.05 :to 36.95
       :caption {:text "One live SQL query. Zero polling." :in 0.32 :out 0.25 :dot true}
       :camera
       {:pos  [(kf 0.0 [1.28 1.88 3.72]) (kf 3.90 [1.40 1.90 3.92] :ease-in-out-sine)]
        :look [0.98 1.78 -1.35]
        :fov  37
        :outline-dist 4.8}
       :atmosphere atm-sunlit
       :actors
       {;; Timer-FREE Tick laughs with ecstatic tears of joy and throws both arms skyward!
        :tick
        {:at [(kf 0.0 [0.12 0.22 -1.45]) (kf 0.25 [0.12 0.48 -1.45] :ease-out-quad) (kf 0.52 [0.12 0.22 -1.45] :bounce)
              (kf 1.85 [0.12 0.34 -1.45] :ease-in-out-sine) (kf 3.90 [0.12 0.22 -1.45] :ease-in-out-sine)]
         :yaw 14
         :rot [(kf 0 [-4 0 0]) (kf 1.2 [-10 0 0]) (kf 2.6 [-5 0 0]) (kf 3.9 [-8 0 0])]
         :squash [(kf 0.0 0.86) (kf 0.22 1.16 :ease-out-back) (kf 0.52 0.94) (kf 0.78 1.02) (kf 3.9 1.0)]
         :expression :joy
         :hide-joints [:face-default :timer]
         :joints {:arm-right [(kf 0 [-22 0 -108]) (kf 0.4 [-28 0 -132] :ease-out-back) (kf 1.9 [-20 0 -122]) (kf 3.9 [-26 0 -130])]
                  :arm-left  [(kf 0 [-22 0 108])  (kf 0.4 [-28 0 132] :ease-out-back)  (kf 1.9 [-20 0 122])  (kf 3.9 [-26 0 130])]}}}
       :props
       {:boing-arc    {:at [0.22 2.12 -1.32] :rot [0 8 8]
                       :opacity [(kf 0.0 0) (kf 0.18 1) (kf 3.9 0.92)]}
        :timer-fly    {:at [(kf 0.0 [0.12 1.98 -1.36])
                            (kf 0.65 [1.28 2.46 -1.20] :ease-out-quad)
                            (kf 1.65 [1.96 2.36 -1.12] :ease-in-out-sine)
                            (kf 2.95 [2.44 2.18 -1.08] :ease-in-quad)
                            (kf 3.90 [2.90 1.92 -1.05])]
                       :rot [(kf 0.0 [0 0 0]) (kf 1.4 [10 14 -28]) (kf 3.9 [24 32 -120])]
                       :scale 1.02
                       :params {:hand [(kf 0 40) (kf 3.9 280)] :ringing 0.0}}
        :sfx-boing    {:at [2.36 1.88 -1.04] :rot [0 8 15]
                       :scale [(kf 0.0 0.2) (kf 0.28 1.06 :ease-out-back) (kf 3.9 0.98)]
                       :params {:bounce 0.08 :freq 9}}
        :card-hover   {:at [(kf 0.0 [1.22 1.06 -0.62]) (kf 0.55 [1.26 1.28 -0.62] :ease-out-back) (kf 3.9 [1.26 1.32 -0.62])]
                       :rot [0 10 -6]
                       :scale [(kf 0.0 0.2) (kf 0.55 0.80 :ease-out-back) (kf 3.9 0.78)]}
        :sparkles-joy {:at [1.45 1.25 -0.95] :params {:fall -0.25}}
        :papers-joy   {:at [1.25 0.85 -1.15] :params {:wind-x 0.85 :swirl 0.35}}}
       :fx
       [{:kind :flash :at 0.0 :duration 0.14 :color warm-flash :alpha 0.28}]})

    ;; ── SHOT 11: Live Card Close-Up Macro Café Table (36.95 – 40.95s) ────
    (shot :11
      {:title "Live Card"
       :from 36.95 :to 40.95
       :xfade 0.25
       :caption {:text "Updates wake your agent on the change." :in 0.28 :out 0.25 :dot true}
       :camera
       {:pos  [(kf 0.0 [4.28 2.28 13.86]) (kf 4.00 [4.38 2.25 13.72] :ease-in-out-sine)]
        :look [(kf 0.0 [5.52 1.48 11.00]) (kf 4.00 [5.55 1.47 11.00] :ease-in-out-sine)]
        :fov  37
        :outline-dist 3.4}
       :atmosphere atm-sunlit
       :actors
       {;; Panicked little teal timer-bot darting across the sunny asphalt street behind right!
        :teal-1
        {:at [(kf 0.0 [13.2 0.0 4.0]) (kf 4.00 [9.6 0.0 4.8] :linear)]
         :yaw -58
         :rot [14 0 0]
         :gait-speed 3.4
         :gait-amp 1.25
         :bob-amp 0.16
         :waddle-amp 11.0
         :expression :teal-panic
         :hide-joints [:face-default]
         :joints {:arm-right [-28 0 -116]
                  :arm-left  [-28 0 116]}}}
       :props
       {:cafe-table       {:at [5.28 0.22 11.18] :scale 1.08}
        :card-macro       {:at [5.62 1.72 11.18] :rot [-12 -18 -2] :scale 0.82
                           :params {:updated [(kf 0.0 0.0) (kf 1.15 1.0 :step) (kf 4.0 1.0)]}}
        :espresso-macro   {:at [4.74 1.16 11.34] :rot [0 24 0] :scale 0.94}
        :mitten-cafe      {:at [4.84 1.26 11.98] :rot [8 32 8] :scale 0.94}
        :timer-dial-teal1 {:attach {:actor :teal-1 :joint :timer :offset [0 0.46 0.078]}
                           :params {:hand [(kf 0 0) (kf 4 720)] :ringing 0.65}}
        :ribbon-teal-1    {:at [(kf 0.0 [13.6 1.02 3.9]) (kf 4.0 [10.0 1.02 4.7] :linear)]
                           :rot [0 180 0]
                           :params {:speed 13 :amp 0.28 :length 2.4}}}
       :fx
       [{:kind :ping :at 1.15 :duration 1.25 :target :card-macro :screen [0.64 0.72]
                     :r0 32 :r1 200 :width 6.2 :color orange-dot :alpha 0.92 :double true}
        {:kind :ping :at 2.70 :duration 1.15 :target :card-macro :screen [0.64 0.72]
                     :r0 32 :r1 168 :width 4.8 :color orange-dot :alpha 0.68 :double true}]})

    ;; ── SHOT 12: Calm Payoff + Toaster Knight Cameo (40.95 – 46.85s) ─────
    (shot :12
      {:title "Calm Payoff"
       :from 40.95 :to 46.85
       :xfade 0.30
       :caption {:text "The world keeps moving. Your agent stays calm." :in 0.45 :out 0.38 :dot true}
       :camera
       {:pos  [(kf 0.0 [15.8 2.54 13.05]) (kf 5.90 [16.8 2.86 13.85] :ease-in-out-sine)]
        :look [(kf 0.0 [7.2 1.62 2.2]) (kf 5.90 [6.9 1.66 1.6] :ease-in-out-sine)]
        :fov  50
        :outline-dist 9.8}
       :atmosphere atm-sunlit
       :actors
       {;; Timer-FREE Tick lounging blissfully at sunlit sidewalk café (3/4 front view facing table!)
        :tick
        {:at [9.85 0.44 11.15]
         :yaw 96
         :rot [-10 0 0]
         :bob-amp 0.015
         :bob-freq 1.8
         :expression :zen
         :hide-joints [:face-default :timer]
         :pose :zen
         :joints {:arm-left  [(kf 0.0 [-64 -24 16]) (kf 2.0 [-90 -30 14] :ease-in-out-sine) (kf 3.6 [-90 -30 14]) (kf 5.2 [-64 -24 16] :ease-in-out-sine)]
                  :arm-right [-20 26 -14]}}
        ;; Toaster Knight (core roster cameo!) hopping cheerfully across the street!
        :toaster
        {:at [(kf 0.0 [7.6 0.22 -1.30]) (kf 0.7 [7.6 0.64 -1.30] :ease-out-quad) (kf 1.3 [7.6 0.22 -1.30] :ease-in-quad)
              (kf 2.1 [8.1 0.70 -1.30] :ease-out-quad) (kf 2.7 [8.1 0.22 -1.30] :ease-in-quad)
              (kf 3.6 [7.7 0.64 -1.30] :ease-out-quad) (kf 4.2 [7.7 0.22 -1.30] :ease-in-quad)
              (kf 5.1 [8.0 0.68 -1.30] :ease-out-quad) (kf 5.9 [8.0 0.22 -1.30] :ease-in-quad)]
         :yaw 20
         :waddle-amp 6.0
         :joints {:arm-left    [-62 -20 32]
                  :arm-right   [-42 12 -28]
                  :toast-front [(kf 0 [0 0 0]) (kf 0.7 [-10 0 8]) (kf 2.1 [8 0 -8]) (kf 3.6 [-10 0 6]) (kf 5.9 [0 0 0])]}}
        ;; Two panicked teal timer-bots sprinting wildly in street chaos!
        :teal-1
        {:at [(kf 0.0 [2.2 0.0 2.0]) (kf 3.2 [5.6 0.0 2.6] :linear) (kf 5.9 [8.6 0.0 2.1] :linear)]
         :yaw 52
         :rot [14 0 0]
         :gait-speed 3.4
         :gait-amp 1.25
         :bob-amp 0.16
         :waddle-amp 11.0
         :expression :teal-panic
         :hide-joints [:face-default]
         :joints {:arm-right [-24 0 -122] :arm-left [-24 0 122]}}
        :teal-2
        {:at [(kf 0.0 [14.2 0.0 5.6]) (kf 5.9 [7.8 0.0 5.2] :linear)]
         :yaw -42
         :rot [15 0 0]
         :gait-speed 3.7
         :gait-amp 1.3
         :bob-amp 0.18
         :waddle-amp 12.0
         :expression :teal-panic
         :hide-joints [:face-default]
         :joints {:arm-right [-26 0 -118] :arm-left [-26 0 118]}}}
       :props
       {:cafe-chair-l     {:at [9.52 0.22 11.22] :rot [0 96 0]}
        :cafe-table       {:at [11.22 0.22 10.65] :scale 0.94}
        :cafe-chair-r     {:at [12.35 0.22 10.18] :rot [0 -84 0]}
        :espresso-saucer  {:at [10.88 1.06 10.78] :scale 0.72}
        :espresso-hand    {:attach {:actor :tick :joint :arm-left :offset [0.14 -0.58 0.22] :rot [68 0 -12]} :scale 0.78}
        :card-table       {:at [11.38 1.46 10.52] :rot [-8 48 0] :scale 0.98}
        ;; Discarded unscrewed brass kitchen timer sitting quietly on lower-left sidewalk!
        :timer-discard    {:at [10.45 0.48 12.15] :rot [-62 48 -18] :scale 1.08
                           :params {:hand 12 :ringing 0.0}}
        ;; Opposite street A-frame & rattling storefront signs mounted proud right over static fascia signs!
        :board-cafe-far   {:at [10.3 0.22 -1.25] :rot [0 18 0]
                           :params {:row1 "#418:OPEN" :row2a "CANCELLED" :row2b "SHIPPED  "
                                    :flip [(kf 0 0) (kf 2.0 1) (kf 4.2 0) (kf 5.9 1)]}}
        :rattle-orders    {:at [-0.9 4.40 -3.96] :rot [0 0 0] :scale 1.68 :params {:rattle 0.075}}
        :rattle-stock     {:at [7.4  4.03 -4.02] :rot [0 0 0] :scale 1.66 :params {:rattle 0.085}}
        :rattle-billing   {:at [15.0 4.13 -4.02] :rot [0 0 0] :scale 1.66 :params {:rattle 0.075}}
        :timer-dial-teal1 {:attach {:actor :teal-1 :joint :timer :offset [0 0.46 0.078]}
                           :params {:hand [(kf 0 0) (kf 5.9 960)] :ringing 0.72}}
        :timer-dial-teal2 {:attach {:actor :teal-2 :joint :timer :offset [0 0.46 0.078]}
                           :params {:hand [(kf 0 40) (kf 5.9 1120)] :ringing 0.85}}
        :ribbon-teal-1    {:at [(kf 0.0 [1.7 1.02 1.8]) (kf 3.2 [5.1 1.02 2.4]) (kf 5.9 [8.1 1.02 1.9])]
                           :params {:speed 13 :amp 0.30 :length 2.5}}
        :ribbon-teal-2    {:at [(kf 0.0 [14.7 1.02 5.7]) (kf 5.9 [8.3 1.02 5.3])]
                           :rot [0 180 0]
                           :params {:speed 14.5 :amp 0.34 :length 3.0}}}
       :fx
       [{:kind :ping :at 2.60 :duration 1.25 :target :card-table :screen [0.391 0.559]
                     :r0 14 :r1 96 :width 4.0 :color orange-dot :alpha 0.88 :double true}]})

    ;; ── SHOT 13: Vector End Card (46.85 – 52.00s) ────────────────────────
    (shot :13
      {:title "End Card"
       :from 46.85 :to 52.00
       :xfade 0.48
       :end-card
       {:headline "Stop polling. Stop stitching."
        :subtitle "Live SQL. Wakes your agent on the change."
        :badge    "rindle.sh"
        :paper    (rgb "#f2eee7")
        :panel    (rgb "#fcfaf5")
        :ink      (rgb "#171411")
        :ink-dim  (rgb "#5f564b")
        :line     (rgb "#d8cebc")
        :accent   (rgb "#ff4d00")}})]})
`;
