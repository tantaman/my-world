/**
 * "Tick", a 76-second short for Rindle, written as a `defscene`.
 *
 * Act 1 is one day in the life of an agent that polls (0 – 50.4s): it checks,
 * writes the answer down, finds it stale the moment it turns round, runs back,
 * and ends up stitching and re-ranking a pile of notes that never agree. The
 * cuts, the clock, the heartbeat and the red edge all tighten until it stops.
 * Act 2 (50.4 – 61.5s) Rindle comes down. Act 3 (61.5 – 76s) answers each of
 * those pains with the same list, now changing in place while Tick sits still.
 *
 * Positions: +x is east, along the shops; the camera mostly looks north (-z),
 * so a yaw of 0 faces it, 90 faces east and -90 west.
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

;; Early light, still hopeful.
(def atm-morning
  (merge atm-sunlit
    {:sky-top (rgb "#8fc0e8") :sky-bottom (rgb "#ffe3c2") :sun-glow 0.45 :key-dir [-0.7 0.55 0.46]
     :light-tint (rgb "#fff0da") :shade-tint (rgb "#cfc5d6") :fog-color (rgb "#f3dcc4") :fog-strength 0.36}))

;; The middle of the afternoon: the colour has gone out of it.
(def atm-grind
  (merge atm-overcast
    {:sky-top (rgb "#5b7189") :sky-bottom (rgb "#9fadb9") :light-tint (rgb "#d6dbe4") :shade-tint (rgb "#a2abc0")
     :fog-color (rgb "#8796a8") :ambient-lift 0.02}))

;; Overload.
(def atm-storm
  (merge atm-overcast-tight
    {:sky-top (rgb "#333b52") :sky-bottom (rgb "#8a6c70") :light-tint (rgb "#e6d3d0") :shade-tint (rgb "#8d84a2")
     :fog-color (rgb "#5d5468") :fog-near 10.0 :fog-far 34.0 :fog-strength 0.8 :ambient-lift -0.01}))

;; Evening, spent.
(def atm-dusk
  (merge atm-overcast
    {:sky-top (rgb "#3d4a6b") :sky-bottom (rgb "#c4968a") :light-tint (rgb "#d8c2c4") :shade-tint (rgb "#8a86a8")
     :fog-color (rgb "#8a7a8e") :ambient-lift 0.0 :shadow-opacity 0.28}))

(def warm-flash (rgb "#fff3d6"))
(def alarm-flash (rgb "#ff7a5c"))
(def orange-dot (rgb "#ff4d00"))

;; ── How Tick moves ───────────────────────────────────────────────────────

;; The pencil arm going over the same line, from one second to another.
(defn scribble [from to]
  (vec (map (fn [i] (kf (+ from (* i 0.085)) (if (even? i) [-58 40 -12] [-46 22 -30])))
            (range (int (/ (- to from) 0.085))))))

;; The kitchen timer on its spring, thrown side to side.
(defn wag [from to period amp pitch]
  (vec (map (fn [i] (kf (+ from (* i period)) [pitch 0 (if (even? i) (- amp) amp)]))
            (range (inc (int (/ (- to from) period)))))))

(def dial-at {:actor :tick :joint :timer :offset [0 0.50 0.088]})

;; What Tick has about them while on their feet: timer, pencil, clipboard, the
;; curls of receipt out of their head, and the stack of notes as it grows.
(defn kit [dur ring notes-from notes-to]
  {:timer-dial-tick {:attach dial-at :params {:hand [(kf 0.0 0) (kf dur (* dur 240))] :ringing ring}}
   :pencil-tick     {:attach {:actor :tick :joint :arm-right :offset [-0.14 -0.60 0.14] :rot [82 0 36]} :scale 0.85}
   :clipboard-tick  {:attach {:actor :tick :joint :arm-left :offset [0.12 -0.60 0.22] :rot [18 -32 -12]} :scale 0.96}
   :curl-left       {:attach {:actor :tick :offset [-0.20 1.72 0.10] :rot [0 0 18]} :scale 0.8
                     :params {:speed 12.0 :amp 0.08 :lift 0.16 :dir -1}}
   :curl-right      {:attach {:actor :tick :offset [0.16 1.72 0.14] :rot [0 0 -14]} :scale 0.74
                     :params {:speed 11.0 :amp 0.07 :lift 0.14 :dir 1}}
   :notes-tick      {:attach {:actor :tick :offset [0.86 0.62 0.30]} :scale 0.92
                     :params {:count [(kf 0.0 notes-from) (kf dur notes-to)] :sway 0.07}}})

;; ── The shop boards ──────────────────────────────────────────────────────

;; A split-flap's bottom row over a shot: what it opens on, then each
;; [time new-value] it flips to.
(defn flips [init changes]
  (if (empty? changes)
    {:row2a init :row2b init :flip 0.0}
    {:row2a (vec (concat [(kf 0.0 init)]
                         (map-indexed (fn [i c] (kf (first c) (if (= i 0) init (second (nth changes (dec i))))))
                                      changes)))
     :row2b (vec (concat [(kf 0.0 (second (first changes)))]
                         (map (fn [c] (kf (first c) (second c))) changes)))
     :flip  (vec (concat [(kf 0.0 0.0)]
                         (mapcat (fn [c] [(kf (first c) 0.0 :step) (kf (+ (first c) 0.24) 1.0 :ease-in-out-quad)])
                                 changes)))}))

(defn board [pos yaw row1 init changes]
  {:at pos :rot [0 yaw 0] :params (merge {:row1 row1 :sticker 0.0} (flips init changes))})

(defn orders-board [yaw init changes] (board [-0.9 0.22 -3.0] yaw "ORDER #418" init changes))
(defn stock-board [yaw init changes] (board [7.4 0.22 -3.0] yaw "SKU-9" init changes))
(defn billing-board [yaw init changes] (board [15.0 0.22 -3.0] yaw "BILL #418" init changes))

;; A new answer every so often, for as long as the shot lasts.
(defn churn [values period dur]
  (vec (map (fn [i] [(+ 0.12 (* i period)) (nth values (mod (inc i) (count values)))])
            (range (int (/ (- dur 0.4) period))))))

;; ── The hand-kept ranking (shot 10) ──────────────────────────────────────

(def rank-y [2.62 2.08 1.54 1.00])

;; A card's path down the board: [time place] pairs, popping forward as it's
;; carried from one place to the next.
(defn card-path [x moves]
  (vec (concat
         [(kf 0.0 [x (nth rank-y (second (first moves))) -2.18])]
         (mapcat (fn [i]
                   (let [prev (second (nth moves i))
                         m (nth moves (inc i))
                         t (first m)
                         y0 (nth rank-y prev)
                         y1 (nth rank-y (second m))]
                     [(kf t [x y0 -2.18])
                      (kf (+ t 0.14) [(+ x 0.16) (* 0.5 (+ y0 y1)) (+ -1.72 (* 0.05 (second m)))] :ease-out-quad)
                      (kf (+ t 0.30) [x y1 -2.18] :ease-in-out-quad)]))
                 (range (dec (count moves)))))))

;; ── Balloons ─────────────────────────────────────────────────────────────

(defn balloon [kind from to who x y text]
  {:kind kind :from from :to to :who who :at [x y] :text text})
(defn say [from to who x y text] (balloon :say from to who x y text))
(defn think [from to who x y text] (balloon :think from to who x y text))
(defn shout [from to who x y text] (balloon :shout from to who x y text))
(defn rindle [from to who x y text] (merge (balloon :say from to who x y text) {:accent true}))
;; How a balloon is performed: the state it's said in (tools/tick-voices.mjs),
;; then the words as spoken, numbers spelt out, with [directions] to the voice.
(defn aloud [mood voice b] (merge b {:mood mood :voice voice}))

;; ── The notes ledger ─────────────────────────────────────────────────────

(defn note [at key label value] {:at at :op :note :key key :label label :value value})
(defn stale [at key] {:at at :op :stale :key key})
(defn clash [at a b] {:at at :op :conflict :keys [a b]})
(defn row [at key label value score] {:at at :op :set :key key :label label :value value :score score})

(def ord-label "ORDER #418")
(def stk-label "SKU-9 STOCK")
(def bil-label "BILL #418")

;; Overload: notes faster than anyone can read, each undoing the last.
(def flood
  (vec (mapcat (fn [i]
                 (let [t (+ 40.9 (* i 0.21))
                       k (nth [:ord :stk :bil] (mod i 3))
                       label (nth [ord-label stk-label bil-label] (mod i 3))
                       value (nth ["OPEN" "9 LEFT" "REFUNDED" "CANCELLED" "0 LEFT" "PAID" "SHIPPED" "SOLD OUT" "DISPUTED"] (mod i 9))]
                   [(stale t k) (note (+ t 0.07) k label value)
                    (clash (+ t 0.14) k (nth [:stk :bil :ord] (mod i 3)))]))
               (range 23))))

;; ── Complete 76.00s Cutscene Definition ──────────────────────────────────

(defscene :scene/tick-rindle
  {:name        "Tick — Rindle Short"
   :world       :world/tick-market-plaza
   :duration    76.0
   :fps         24
   :aspect      [16 9]
   :audio-track "./audio/tick-soundtrack.m4a"
   :fade-in     0.45
   :fade-out    0.55
   :fade-color  (rgb "#171411")
   :vignette    0.11

   ;; ── The day's tally, drawn over the shots that ask for it ─────────────
   :hud
   {:clock  [(kf 0.0 540) (kf 4.0 541) (kf 6.8 543) (kf 12.0 558) (kf 17.4 615) (kf 21.6 680) (kf 26.8 905)
             (kf 29.8 955) (kf 33.0 995) (kf 40.8 1062) (kf 46.0 1130) (kf 64.9 540 :step) (kf 76.0 556)]
    :polls  [(kf 0.0 0) (kf 4.9 0) (kf 5.0 1 :step) (kf 8.8 1) (kf 8.9 2 :step) (kf 12.0 9) (kf 17.4 46)
             (kf 21.6 138) (kf 26.8 611) (kf 33.0 1204) (kf 40.8 2290) (kf 46.0 4871 :ease-in-quad)]
    :stress [(kf 0.0 0.0) (kf 9.9 0.0) (kf 10.4 0.24) (kf 13.6 0.30) (kf 16.2 0.34) (kf 16.5 0.46) (kf 21.6 0.56)
             (kf 26.8 0.76) (kf 29.8 0.64) (kf 33.0 0.60) (kf 38.2 0.78) (kf 38.3 0.55) (kf 40.8 0.66)
             (kf 45.8 1.0 :ease-in-quad) (kf 46.0 0.0 :step)]
    :ledger
    (vec (concat
      [(note 5.0 :ord ord-label "OPEN")
       (note 8.9 :stk stk-label "12 LEFT")
       (stale 10.15 :ord)
       (note 15.1 :ord ord-label "CANCELLED")
       (stale 16.35 :stk)
       (note 18.5 :stk stk-label "SOLD OUT")
       (note 20.1 :bil bil-label "PAID")
       (stale 20.95 :stk)
       (stale 21.3 :ord)
       (note 21.95 :ord ord-label "REOPENED")
       (stale 22.45 :bil)
       (note 22.9 :bil bil-label "REFUNDED")
       (note 23.3 :stk stk-label "3 LEFT")
       (stale 23.85 :ord)
       (note 24.15 :ord ord-label "PENDING")
       (stale 24.8 :stk)
       (note 25.15 :stk stk-label "0 LEFT")
       (stale 25.55 :bil)
       (note 25.85 :bil bil-label "PAID")
       (stale 26.3 :ord)
       (note 26.55 :ord ord-label "SHIPPED")
       (clash 27.7 :ord :bil)
       (stale 28.7 :stk)
       (note 28.95 :stk stk-label "9 LEFT")
       (stale 30.75 :ord)
       (note 31.35 :ord ord-label "CANCELLED")
       (clash 32.1 :ord :bil)]
      flood
      ;; Act 3: one query, and its rows move by themselves.
      [{:at 64.9 :op :live}
       (row 64.9 :a "Order #418" "$90"  90)
       (row 64.9 :b "Order #422" "$75"  75)
       (row 64.9 :c "Order #431" "$60"  60)
       (row 64.9 :d "Order #407" "$40"  40)
       (row 66.2 :c "Order #431" "$120" 120)
       (row 67.5 :d "Order #407" "$150" 150)
       (row 68.8 :a "Order #418" "$15"  15)
       (row 70.0 :b "Order #422" "$180" 180)]))}

   ;; ── What's said ──────────────────────────────────────────────────────
   ;; [from to who x y text]: x and y place the balloon in the frame; its tail
   ;; finds the speaker. Tick does the talking; no narrator.
   :bubbles
   [(aloud :bright "[cheerfully] Good morning! Let's check on those orders!"
      (say   0.50  3.90 :tick   0.40 0.15 "Good morning! Let's check on those orders!"))
    (aloud :bright "[cheerfully] Order four eighteen is open. Got it!"
      (say   4.45  6.75 :tick   0.44 0.15 "Order #418 is OPEN. Got it!"))
    (aloud :musing "[happily] [quickly] Stock: twelve left. Easy!"
      (think 8.15  9.45 :tick   0.34 0.18 "Stock: 12 left. Easy!"))
    (aloud :taunt "[mischievously] Cancelled!"
      (merge (shout 9.68 10.60 :frog 0.25 0.20 "CANCELLED!") {:size 0.9}))
    (aloud :shout "[panicked] Oh no! The order changed!"
      (shout 10.58 12.06 :tick  0.40 0.21 "Oh no! The order changed!"))
    (aloud :shout "[shocked] Already?!"
      (shout 12.30 13.55 :tick  0.76 0.80 "Already?!"))
    (aloud :tense "[nervously] I gotta go check again!"
      (say   13.75 15.55 :tick  0.40 0.15 "I gotta go check again!"))
    (aloud :bark "[shouting] Sold out!"
      (shout 16.15 17.35 :kettle 0.50 0.19 "SOLD OUT!"))
    (aloud :tense "[frustrated] But I JUST wrote that down!"
      (say   17.50 19.35 :tick  0.36 0.17 "But I JUST wrote that down!"))
    (aloud :worry "[whispers] [uncertain] Billing says paid..."
      (think 19.45 20.90 :tick  0.34 0.17 "Billing says PAID..."))
    (aloud :shout "[exasperated] NOW what?!"
      (shout 20.93 21.98 :tick  0.40 0.19 "NOW what?!"))
    (aloud :frantic "[out of breath] [rushed] Run! Check! Write it down!"
      (say   22.08 23.80 :tick  0.40 0.84 "Run! Check! Write it down!"))
    (aloud :frantic "[rushed] Wait, which one is new?!"
      (say   23.90 25.35 :tick  0.38 0.82 "Wait, which one is new?!"))
    (aloud :breaking "[desperate] AGAIN?!"
      (shout 25.45 26.76 :tick  0.40 0.82 "AGAIN?!"))
    (aloud :worry "[whispers] [confused] Which two things go together?!"
      (think 27.00 29.70 :tick  0.36 0.16 "Which two things go together?!"))
    (aloud :tense "[relieved] [quickly] There! All stitched."
      (say   29.80 30.98 :tick  0.36 0.16 "There! All stitched."))
    (aloud :breaking "[screaming] NOOO! It changed AGAIN!"
      (shout 31.06 33.15 :tick  0.40 0.17 "NOOO! It changed AGAIN!"))
    (aloud :worry "[nervous] Okay, who's number one?"
      (think 33.30 35.26 :tick  0.24 0.15 "Okay... who's number one?"))
    (aloud :frantic "[panicked] [rushed] Four thirty-one! No wait, four oh seven!"
      (say   35.30 36.95 :tick  0.24 0.15 "#431! No wait... #407!"))
    (aloud :shout "[shouting] STOP MOVING!"
      (shout 37.00 38.20 :tick  0.25 0.17 "STOP MOVING!"))
    (aloud :breaking "[desperate] [rushed] Open?! Refunded?! WHICH IS IT?!"
      (shout 38.50 40.75 :tick  0.50 0.84 "OPEN?! REFUNDED?! Which is it?!"))
    ;; Overload: thoughts arriving faster than they can be finished.
    (aloud :racing "[frantic] [rushed] Check orders!"
      (merge (think 41.00 43.30 :tick 0.22 0.22 "Check orders!") {:size 0.96}))
    (aloud :racing "[whispers] [frantic] Check stock!"
      (merge (think 41.85 44.10 :tick 0.52 0.14 "Check stock!") {:size 0.96}))
    (aloud :racing "[whispers] [frantic] Re-sort!"
      (merge (think 42.65 44.55 :tick 0.17 0.66 "Re-sort!") {:size 0.96}))
    (aloud :racing "[whispers] [frantic] Which one?!"
      (merge (think 43.55 44.55 :tick 0.56 0.76 "Which one?!") {:size 0.96}))
    (aloud :breaking "[panicked] [rushed] TOO MANY NOTES!"
      (merge (shout 44.60 45.97 :tick 0.37 0.18 "TOO MANY NOTES!!!") {:size 1.2}))
    (aloud :spent "[exhausted] I can't keep up..."
      (think 46.40 48.55 :tick  0.58 0.25 "I can't keep up..."))
    (aloud :spent "[quietly] [defeated] There's gotta be a better way."
      (think 48.65 50.35 :tick  0.58 0.25 "There's gotta be a better way."))
    (aloud :wonder "[curious] Huh? What's that light?"
      (think 51.20 53.20 :tick  0.24 0.72 "...huh? What's that light?"))
    (aloud :oasis "[calm] [warmly] Hi there... I'm Rindle."
      (rindle 54.50 56.80 :rindle-tile 0.76 0.30 "Hi there! I'm Rindle."))
    (aloud :oasis "[calm] Just write one live sequel query."
      (rindle 57.55 60.30 :card-hover 0.76 0.74 "Just write ONE live SQL query."))
    (aloud :elated "[excited] No more polling?!"
      (shout 60.36 61.48 :tick  0.24 0.18 "NO MORE POLLING?!"))
    (aloud :oasis "[calm] [gently] When your result changes... I'll wake you."
      (merge (rindle 61.75 64.85 :card-macro 0.22 0.30 "When your result changes, I'll wake you.") {:aim [-0.46 0.22 0]}))
    (aloud :serene "[relaxed] Joined, ranked, and up to date..."
      (think 65.45 68.05 :tick  0.31 0.28 "Joined, ranked, AND up to date..."))
    (aloud :serene "[sighs] [relaxed] Ahhh. Let the world move."
      (say   68.45 70.90 :tick  0.31 0.28 "Ahhh. Let the world move!"))]

   ;; ── Cast ─────────────────────────────────────────────────────────────
   :cast
   {:tick    {:being :being/tick           :scale 1.00}
    :frog    {:being :being/sprocket-frog  :scale 0.88}
    :kettle  {:being :being/magma-kettle   :scale 0.86}
    :toaster {:being :being/toaster-knight :scale 0.84}
    :teal-1  {:being :being/teal-bot       :scale 0.86}
    :teal-2  {:being :being/teal-bot       :scale 0.88}}

   ;; ── Props ────────────────────────────────────────────────────────────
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
    :notes-tick        {:kind :note-stack :params {:max 44}}
    :notes-ground      {:kind :note-stack :params {:max 34}}
    :notes-ground-2    {:kind :note-stack :params {:max 28}}
    :storm             {:kind :note-storm :params {:count 130}}

    ;; Paper ribbons (dragging tail, whipping sprint tails, top slot curls, ERR slip)
    :ribbon-drag       {:kind :ribbon :params {:mode "drag" :length 5.8 :width 0.32}}
    :ribbon-whip-1     {:kind :ribbon :params {:mode "whip" :length 3.4 :width 0.30}}
    :ribbon-teal-1     {:kind :ribbon :params {:mode "whip" :length 2.8 :width 0.22}}
    :ribbon-teal-2     {:kind :ribbon :params {:mode "whip" :length 3.1 :width 0.24}}
    :curl-left         {:kind :ribbon :params {:mode "curl" :length 0.78 :width 0.24 :dir -1}}
    :curl-right        {:kind :ribbon :params {:mode "curl" :length 0.76 :width 0.24 :dir 1}}
    :curl-err          {:kind :ribbon :params {:mode "err"  :length 0.62 :width 0.32}}

    :board-billing     {:kind :split-flap :params {:header "BILLING" :w 1.66 :h 2.02}}
    :sfx-bang          {:kind :comic-text :params {:text "!"      :fill "#ffe44d" :accent "#ff801a" :stroke "#8c1616" :w 0.80 :h 0.82}}
    :sfx-stale-1       {:kind :comic-text :params {:text "STALE!" :fill "#ffd9cc" :accent "#ff6a4a" :stroke "#5a0d0d" :w 1.40 :h 0.58}}
    :sfx-stale-2       {:kind :comic-text :params {:text "STALE!" :fill "#ffd9cc" :accent "#ff6a4a" :stroke "#5a0d0d" :w 1.40 :h 0.58}}
    :sfx-stale-3       {:kind :comic-text :params {:text "STALE!" :fill "#ffd9cc" :accent "#ff6a4a" :stroke "#5a0d0d" :w 1.40 :h 0.58}}
    :dust              {:kind :steam-puff :params {:count 6 :color (rgb "#f3ead8") :shade (rgb "#d4c6aa")}}

    ;; The pinboard of joins (shot 09)
    :cork              {:kind :box :params {:size [5.0 2.9 0.14] :color (rgb "#b98552")}}
    :cork-post         {:kind :box :params {:size [0.16 1.2 0.16] :color (rgb "#7a5434")}}
    :cork-post-2       {:kind :box :params {:size [0.16 1.2 0.16] :color (rgb "#7a5434")}}
    :pin-ord-a         {:kind :receipt :params {:title "ORDERS"  :line1 "#418:" :line2 "SHIPPED"   :w 0.92 :h 1.18 :pin-y 0.46}}
    :pin-ord-b         {:kind :receipt :params {:title "ORDERS"  :line1 "#418:" :line2 "CANCELLED" :w 0.92 :h 1.18 :pin-y 0.46}}
    :pin-stk           {:kind :receipt :params {:title "STOCK"   :line1 "SKU-9" :line2 "9 LEFT"    :w 0.92 :h 1.18 :pin-y 0.46}}
    :pin-bil           {:kind :receipt :params {:title "BILLING" :line1 "#418:" :line2 "PAID"      :w 0.92 :h 1.18 :pin-y 0.46 :folded true}}
    :pin-old-1         {:kind :receipt :params {:title "ORDERS"  :line1 "#418:" :line2 "OPEN"      :w 0.66 :h 0.84 :pin-y 0.30}}
    :pin-old-2         {:kind :receipt :params {:title "STOCK"   :line1 "SKU-9" :line2 "SOLD OUT"  :w 0.66 :h 0.84 :pin-y 0.30}}
    :pin-old-3         {:kind :receipt :params {:title "BILLING" :line1 "#418:" :line2 "REFUNDED"  :w 0.66 :h 0.84 :pin-y 0.30}}
    :join-ord-stk      {:kind :yarn :params {:from [9.55 2.50 -2.28] :to [11.05 2.50 -2.28] :r 0.030 :sag 0.22}}
    :join-stk-bil      {:kind :yarn :params {:from [11.05 2.50 -2.28] :to [12.5 2.42 -2.28] :r 0.030 :sag 0.20}}
    :join-new          {:kind :yarn :params {:from [10.15 1.28 -2.18] :to [12.5 2.42 -2.26] :r 0.030 :sag 0.12 :knot true}}
    :join-web-1        {:kind :yarn :params {:from [9.55 2.50 -2.24] :to [11.7 1.10 -2.24] :r 0.024 :sag 0.16}}
    :join-web-2        {:kind :yarn :params {:from [10.4 1.05 -2.22] :to [12.9 1.30 -2.22] :r 0.024 :sag 0.24}}
    :join-web-3        {:kind :yarn :params {:from [9.0 1.35 -2.20] :to [11.05 2.50 -2.20] :r 0.024 :sag 0.10}}
    :join-web-4        {:kind :yarn :params {:from [10.15 1.28 -2.16] :to [12.9 1.30 -2.16] :r 0.024 :sag 0.30}}

    ;; The hand-kept ranking (shot 10)
    :rank-backing      {:kind :box :params {:size [2.75 2.75 0.14] :color (rgb "#b98552")}}
    :rank-title        {:kind :sticker :params {:text "TOP ORDERS" :w 2.1 :h 0.52}}
    :rank-a            {:kind :rank-card :params {:w 2.35}}
    :rank-b            {:kind :rank-card :params {:w 2.35}}
    :rank-c            {:kind :rank-card :params {:w 2.35}}
    :rank-d            {:kind :rank-card :params {:w 2.35}}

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

   ;; ── Procedural fallback cues (used when the audio track isn't playing; the
   ;;    mastered track is built from these and the scene by tools/build-tick-audio.mjs) ─
   :cues
   [{:at 5.0 :sound :sound/tick-scribble}
    {:at 8.9 :sound :sound/tick-scribble}
    {:at 9.9 :sound :sound/tick-flap}
    {:at 10.15 :sound :sound/tick-stale}
    {:at 10.45 :sound :sound/tick-stop :gain 0.5}
    {:at 12.02 :sound :sound/tick-ding}
    {:at 12.8 :sound :sound/tick-ding :pitch 1.04}
    {:at 15.1 :sound :sound/tick-scribble}
    {:at 16.1 :sound :sound/tick-flap}
    {:at 16.2 :sound :sound/kettle-whistle :gain 0.55}
    {:at 16.35 :sound :sound/tick-stale}
    {:at 18.5 :sound :sound/tick-scribble}
    {:at 20.1 :sound :sound/tick-scribble}
    {:at 20.7 :sound :sound/tick-flap}
    {:at 20.95 :sound :sound/tick-stale}
    {:at 21.1 :sound :sound/tick-flap}
    {:at 21.3 :sound :sound/tick-stale :pitch 1.1}
    {:at 21.62 :sound :sound/tick-whoosh :gain 0.6}
    {:at 22.7 :sound :sound/tick-flap}
    {:at 23.7 :sound :sound/tick-whoosh :gain 0.5}
    {:at 24.65 :sound :sound/tick-flap}
    {:at 25.4 :sound :sound/tick-ding :pitch 1.12 :gain 0.6}
    {:at 26.15 :sound :sound/tick-flap}
    {:at 26.35 :sound :sound/tick-flap :pitch 1.15}
    {:at 26.55 :sound :sound/tick-flap :pitch 1.3}
    {:at 27.0 :sound :sound/tick-pin}
    {:at 27.3 :sound :sound/tick-yarn}
    {:at 28.4 :sound :sound/tick-yarn :pitch 1.24}
    {:at 30.6 :sound :sound/tick-flap}
    {:at 30.75 :sound :sound/tick-snap}
    {:at 31.4 :sound :sound/tick-pin}
    {:at 31.7 :sound :sound/tick-yarn :pitch 1.35}
    {:at 32.2 :sound :sound/tick-yarn :pitch 1.5}
    {:at 33.95 :sound :sound/tick-stale}
    {:at 34.3 :sound :sound/tick-flap :pitch 1.2}
    {:at 35.05 :sound :sound/tick-stale :pitch 1.08}
    {:at 35.35 :sound :sound/tick-flap :pitch 1.3}
    {:at 35.95 :sound :sound/tick-stale :pitch 1.16}
    {:at 36.2 :sound :sound/tick-flap :pitch 1.4}
    {:at 36.6 :sound :sound/tick-stale :pitch 1.24}
    {:at 36.95 :sound :sound/tick-stale :pitch 1.32}
    {:at 37.3 :sound :sound/tick-snap}
    {:at 38.2 :sound :sound/tick-stop}
    {:at 40.8 :sound :sound/tick-whoosh}
    {:at 42.4 :sound :sound/tick-ding :pitch 1.1}
    {:at 43.6 :sound :sound/tick-ding :pitch 1.18}
    {:at 44.4 :sound :sound/tick-ding :pitch 1.26}
    {:at 45.0 :sound :sound/tick-ding :pitch 1.34}
    {:at 45.45 :sound :sound/tick-ding :pitch 1.42}
    {:at 45.98 :sound :sound/tick-stop :gain 1.2}
    {:at 46.2 :sound :sound/tick-whoosh :gain 0.6}
    {:at 47.8 :sound :sound/tick-sigh}
    {:at 49.3 :sound :sound/tick-err}
    {:at 50.5 :sound :sound/tick-choir :pitch 0.88 :gain 0.7}
    {:at 53.35 :sound :sound/tick-choir :gain 0.8}
    {:at 55.1 :sound :sound/tick-ping :pitch 1.19 :gain 0.85}
    {:at 57.0 :sound :sound/tick-boing :gain 0.85}
    {:at 58.3 :sound :sound/tick-chord :gain 0.6}
    {:at 62.65 :sound :sound/tick-ping :gain 0.9}
    {:at 64.2 :sound :sound/tick-ping :gain 0.65}
    {:at 66.2 :sound :sound/tick-ping :gain 0.6}
    {:at 67.5 :sound :sound/tick-ping :pitch 1.12 :gain 0.6}
    {:at 68.8 :sound :sound/tick-ping :pitch 0.9 :gain 0.6}
    {:at 70.0 :sound :sound/tick-ping :pitch 1.19 :gain 0.6}
    {:at 71.12 :sound :sound/tick-chord :pitch 0.75 :gain 0.7}
    {:at 71.78 :sound :sound/tick-ping :pitch 1.19 :gain 0.9}]

   ;; ══════════════════════════════════════════════════════════════════════
   ;; SHOTS
   ;; ══════════════════════════════════════════════════════════════════════
   :shots
   [;; ── SHOT 01: Morning (0.00 – 4.00s) ──────────────────────────────────
    (shot :01
      {:title "Morning"
       :from 0.00 :to 4.00
       :camera
       {:follow :tick :follow-lag 0.2
        :pos  [(kf 0.0 [4.6 1.7 5.6]) (kf 4.0 [2.4 1.75 5.0] :ease-in-out-sine)]
        :look [(kf 0.0 [1.2 1.35 0.0]) (kf 4.0 [0.5 1.45 -0.2] :ease-in-out-sine)]
        :fov  38
        :outline-dist 6.2}
       :atmosphere atm-morning
       :actors
       {:tick
        {:at [(kf 0.0 [-6.2 0.22 -1.5]) (kf 1.7 [-3.1 0.22 -1.4] :spline) (kf 3.4 [0.95 0.22 -1.85] :spline) (kf 4.0 [0.95 0.22 -1.85])]
         :run true :stride 1.5 :yaw -12 :face-bias 0.4
         :expression :eager
         :look [(kf 0.0 [0.1 0.05]) (kf 1.6 [0.5 0.1]) (kf 2.4 [-0.1 0.0]) (kf 3.4 [-0.85 0.05])]
         :blink [(kf 0.0 0) (kf 2.0 0) (kf 2.12 1) (kf 2.26 0)]
         :hide-joints [:face-default]
         :joints {:arm-left [-34 -10 22]}}}
       :props
       (merge (kit 4.0 0.0 1 1)
         {:board-orders  (orders-board 0 "OPEN" [])
          :board-stock   (stock-board -12 "12 LEFT" [])
          :board-billing (billing-board -18 "PAID" [])})})

    ;; ── SHOT 02: Check It, Write It Down (4.00 – 6.80s) ──────────────────
    (shot :02
      {:title "First Check"
       :from 4.00 :to 6.80
       :camera
       {:pos  [(kf 0.0 [1.9 2.0 4.2]) (kf 2.8 [2.4 1.95 3.7] :ease-in-out-sine)]
        :look [(kf 0.0 [1.15 1.45 -2.4]) (kf 2.1 [1.3 1.45 -2.4]) (kf 2.8 [2.2 1.45 -2.3] :ease-in-quad)]
        :fov  38
        :outline-dist 5.4}
       :atmosphere atm-morning
       :actors
       {:tick
        {:at [(kf 0.0 [0.95 0.22 -1.85]) (kf 2.05 [0.95 0.22 -1.85]) (kf 2.8 [3.2 0.22 -1.6] :ease-in-quad)]
         :run true :stride 1.5
         :yaw [(kf 0.0 -12) (kf 1.2 -12) (kf 1.45 22 :ease-out-back)]
         :squash [(kf 0.0 1) (kf 1.35 0.92) (kf 1.55 1.1 :ease-out-back) (kf 1.8 1)]
         :expression :eager
         :look [(kf 0.0 [-0.9 0.05]) (kf 0.4 [-0.15 -0.7]) (kf 0.75 [-0.9 0.05]) (kf 0.95 [-0.15 -0.7]) (kf 1.45 [0.1 0.05])]
         :hide-joints [:face-default]
         :joints {:arm-left  [-42 -14 20]
                  :arm-right (vec (concat [(kf 0.0 [-40 20 -20])] (scribble 0.25 1.2) [(kf 1.4 [-30 10 -30]) (kf 2.1 [-10 0 -14])]))}}}
       :props
       (merge (kit 2.8 0.0 1 2)
         {:board-orders (orders-board 12 "OPEN" [])
          :board-stock  (stock-board -12 "12 LEFT" [])})})

    ;; ── SHOT 03: Stale Behind Your Back (6.80 – 12.00s) ──────────────────
    (shot :03
      {:title "Stale"
       :from 6.80 :to 12.00
       :camera
       {:follow :tick :follow-lag 0.22
        :pos  [(kf 0.0 [4.2 2.2 6.4]) (kf 2.0 [4.4 2.35 6.8] :ease-in-out-sine) (kf 3.9 [4.4 2.35 6.8]) (kf 5.2 [3.0 1.9 5.8] :ease-in-out-sine)]
        ;; Stays on Tick as they write, whips back to the board they just left, and whips home.
        :look [(kf 0.0 [-0.9 1.2 -0.5]) (kf 1.8 [-1.5 1.15 -0.5] :ease-in-out-sine) (kf 2.55 [-1.5 1.15 -0.5])
               (kf 2.85 [-10.25 1.32 -1.1] :ease-in-out-cubic) (kf 3.55 [-10.25 1.32 -1.1])
               (kf 3.82 [-0.6 1.55 -0.2] :ease-in-out-cubic) (kf 5.2 [-1.2 1.25 -0.4] :ease-in-out-sine)]
        :fov  [(kf 0.0 40) (kf 2.55 38) (kf 2.85 17 :ease-in-out-cubic) (kf 3.55 15.5) (kf 3.82 34 :ease-in-out-cubic) (kf 5.2 40)]
        :outline-dist 7.0}
       :atmosphere atm-morning
       :actors
       {:tick
        {:at [(kf 0.0 [3.2 0.22 -1.6]) (kf 0.7 [6.2 0.22 -0.9] :spline) (kf 1.5 [9.4 0.22 -1.3] :spline)
              (kf 4.25 [9.4 0.22 -1.3]) (kf 4.45 [9.65 0.22 -1.3] :ease-out-quad) (kf 5.2 [6.2 0.22 -1.1] :ease-in-quad)]
         :run true :stride 1.5
         :yaw [(kf 0.0 12) (kf 3.7 12) (kf 3.86 -48 :ease-out-back) (kf 3.98 -48) (kf 4.14 22 :ease-out-back) (kf 4.25 22)]
         :squash [(kf 0.0 1) (kf 3.72 1) (kf 3.88 1.24 :ease-out-back) (kf 4.15 0.9) (kf 4.35 1.0)]
         :expression [(kf 0.0 :eager) (kf 3.75 :panic) (kf 4.6 :stress)]
         :look [(kf 0.0 [0.2 0.0]) (kf 1.6 [-0.85 0.05]) (kf 2.0 [-0.15 -0.7]) (kf 2.5 [-0.85 0.05]) (kf 2.75 [-0.15 -0.7]) (kf 3.75 [-0.9 0.1])]
         :hide-joints [:face-default]
         :joints {:arm-left  [-42 -14 20]
                  :arm-right (vec (concat [(kf 0.0 [20 0 -14]) (kf 0.5 [-40 0 -14]) (kf 1.0 [24 0 -14]) (kf 1.5 [-40 24 -20])]
                                          (scribble 1.8 3.65)
                                          [(kf 3.9 [-30 -10 -112] :ease-out-back) (kf 4.3 [-26 -6 -96]) (kf 4.55 [30 0 -20]) (kf 4.9 [-50 0 -20]) (kf 5.2 [34 0 -20])]))
                  :timer     (wag 3.75 5.2 0.14 16 -8)}}
        :frog
        {:at [(kf 0.0 [-4.8 0.22 -1.2]) (kf 2.5 [-4.8 0.22 -1.2]) (kf 2.8 [-3.4 0.9 -1.7] :ease-out-quad) (kf 3.1 [-2.35 0.22 -2.0] :ease-in-quad)
              (kf 3.38 [-2.4 0.62 -1.95] :ease-out-quad) (kf 3.62 [-2.45 0.22 -1.95] :ease-in-quad) (kf 5.2 [-2.5 0.22 -1.95])]
         :yaw 42
         :squash [(kf 0.0 0.86) (kf 2.65 1.15) (kf 3.1 0.8) (kf 3.28 1.0)]
         :joints {:arm-left  [(kf 0.0 [-30 0 20]) (kf 2.9 [-110 -12 52]) (kf 3.15 [-50 -15 24]) (kf 3.6 [-125 0 54] :ease-out-back)]
                  :arm-right [(kf 0.0 [18 0 -18]) (kf 3.6 [-105 0 -42] :ease-out-back)]}}}
       :props
       (merge (kit 5.2 [(kf 0.0 0.0) (kf 3.7 0.0) (kf 3.85 0.9) (kf 5.2 0.6)] 2 4)
         {:board-orders (board [-0.9 0.22 -2.4] 38 "ORDER #418" "OPEN" [[3.12 "CANCELLED"]])
          :board-stock  (stock-board 24 "12 LEFT" [])
          :sfx-bang     {:at [10.3 3.2 -1.1] :rot [0 34 -8]
                         :scale [(kf 0.0 0.1) (kf 3.78 0.1) (kf 3.96 1.0 :ease-out-back) (kf 4.5 0.85)]
                         :opacity [(kf 0.0 0) (kf 3.78 1 :step) (kf 4.4 1) (kf 4.55 0)]}
          :dust         {:at [9.8 0.3 -0.9] :scale 0.8
                         :opacity [(kf 0.0 0) (kf 4.25 0) (kf 4.45 0.95) (kf 5.2 0)]
                         :params {:rise 0.4 :spread 0.7 :speed 2.4}}
          :sweat-tick   {:attach {:actor :tick :offset [0.0 1.5 0.35]}
                         :opacity [(kf 0.0 0) (kf 3.8 1 :step)]
                         :params {:dist 0.6 :speed 2.8}}})
       :fx
       [{:kind :flash :at 3.36 :duration 0.12 :color alarm-flash :alpha 0.30}]})

    ;; ── SHOT 04: Timer DING (12.00 – 13.60s) ─────────────────────────────
    (shot :04
      {:title "Timer DING"
       :from 12.00 :to 13.60
       :hud false
       :camera
       {:pos  [(kf 0.0 [-3.3 1.84 3.3]) (kf 0.14 [-3.24 1.86 2.8] :ease-out-back) (kf 1.6 [-3.5 1.84 2.35])]
        :look [-4.15 1.78 -1.10]
        :fov  35
        :shake {:amp [(kf 0.0 0.07) (kf 0.45 0.02) (kf 0.8 0.07) (kf 1.6 0.015)] :freq 54}
        :outline-dist 4.0}
       :atmosphere atm-overcast-tight
       :actors
       {:tick
        {:at [(kf 0.0 [-4.2 0.22 -1.1]) (kf 0.12 [-4.25 0.30 -1.18] :ease-out-back) (kf 1.6 [-4.2 0.22 -1.1])]
         :yaw 20
         :rot [(kf 0.0 [-10 0 3]) (kf 0.22 [-6 0 -2]) (kf 0.8 [-12 0 4]) (kf 1.6 [8 0 0])]
         :squash [(kf 0.0 1.16) (kf 0.22 0.95 :ease-out-back) (kf 0.8 1.14) (kf 1.05 0.96) (kf 1.6 1.0)]
         :vibrate [(kf 0.0 0.032) (kf 0.5 0.012) (kf 0.8 0.032) (kf 1.6 0.012)]
         :expression :panic
         :look [(kf 0.0 [0.12 0.12]) (kf 0.4 [-0.5 0.10]) (kf 0.8 [0.5 0.18]) (kf 1.2 [-0.6 0.0])]
         :hide-joints [:face-default]
         :joints {:arm-right [(kf 0.0 [-52 -8 -58]) (kf 0.8 [-68 -10 -72]) (kf 1.6 [-30 0 -22])]
                  :arm-left  [(kf 0.0 [-56 22 18]) (kf 0.8 [-70 24 22]) (kf 1.6 [-40 14 14])]
                  :timer     (wag 0.0 1.6 0.07 17 -4)}}}
       :props
       {:timer-dial-tick {:attach dial-at
                          :params {:hand [(kf 0 32) (kf 1.6 720)] :ringing 1.2}}
        :pencil-tick     {:attach {:actor :tick :joint :arm-right :offset [-0.14 -0.62 0.14] :rot [8 0 -22]} :scale 0.88}
        :clipboard-tick  {:attach {:actor :tick :joint :arm-left :offset [0.12 -0.58 0.22] :rot [12 -32 -14]} :scale 0.94}
        :curl-left       {:attach {:actor :tick :offset [-0.22 1.72 0.14] :rot [0 0 14]} :scale 1.08
                          :params {:speed 14.0 :amp 0.08 :lift 0.22 :arch 1.18 :dir -1}}
        :curl-right      {:attach {:actor :tick :offset [0.18 1.72 0.16] :rot [0 0 -12]} :scale 1.05
                          :params {:speed 13.0 :amp 0.07 :lift 0.20 :arch 1.15 :dir 1}}
        :sfx-ding-l      {:at [-5.2 2.42 -0.92] :rot [0 16 14]
                          :scale [(kf 0.0 0.4) (kf 0.14 0.98 :ease-out-back) (kf 0.8 0.86) (kf 0.92 1.1 :ease-out-back) (kf 1.6 0.9)]
                          :params {:bounce 0.10 :freq 22}}
        :sfx-ding-r      {:at [-3.1 2.46 -0.92] :rot [0 16 -12]
                          :scale [(kf 0.0 0.2) (kf 0.8 0.2) (kf 0.94 1.0 :ease-out-back) (kf 1.6 0.9)]
                          :opacity [(kf 0.0 0) (kf 0.8 1 :step)]
                          :params {:bounce 0.10 :freq 20}}
        :sweat-tick      {:at [-4.15 1.65 -0.78] :params {:dist 0.72 :speed 2.8}}}
       :fx
       [{:kind :shock-lines :alpha [(kf 0.0 0.92) (kf 1.6 0.7)] :count 32}
        {:kind :flash :at 0.0 :duration 0.09 :color warm-flash :alpha 0.26}
        {:kind :flash :at 0.8 :duration 0.09 :color warm-flash :alpha 0.24}]})

    ;; ── SHOT 05: Back Again (13.60 – 17.40s) ─────────────────────────────
    (shot :05
      {:title "Back Again"
       :from 13.60 :to 17.40
       :camera
       {:follow :tick :follow-lag 0.2
        :pos  [(kf 0.0 [-2.2 1.35 5.6]) (kf 1.6 [0.4 1.9 5.9] :ease-in-out-sine) (kf 3.0 [-1.4 2.2 5.6]) (kf 3.8 [-2.4 1.9 5.4])]
        :look [(kf 0.0 [0.7 1.3 -0.3]) (kf 1.6 [2.2 1.3 -0.6] :ease-in-out-sine) (kf 2.5 [3.6 1.3 -0.8] :ease-in-out-sine) (kf 3.8 [2.6 1.3 -0.6])]
        :fov  43
        :handheld 0.025
        :outline-dist 6.8}
       :atmosphere atm-overcast
       :actors
       {:tick
        {:at [(kf 0.0 [7.6 0.22 -1.4]) (kf 0.55 [4.4 0.22 -1.2] :spline) (kf 1.15 [0.8 0.22 -2.0] :spline)
              (kf 2.95 [0.8 0.22 -2.0]) (kf 3.2 [0.6 0.22 -2.0] :ease-out-quad) (kf 3.8 [3.4 0.22 -1.5] :ease-in-quad)]
         :run true :stride 1.5
         :yaw [(kf 0.0 -14) (kf 2.55 -14) (kf 2.72 44 :ease-out-back)]
         :squash [(kf 0.0 1) (kf 2.55 1) (kf 2.7 1.2 :ease-out-back) (kf 2.95 0.92) (kf 3.1 1.0)]
         :expression [(kf 0.0 :stress) (kf 2.6 :panic) (kf 3.2 :stress)]
         :look [(kf 0.0 [0.0 0.0]) (kf 1.2 [-0.85 0.05]) (kf 1.45 [-0.15 -0.7]) (kf 1.9 [-0.85 0.05]) (kf 2.1 [-0.15 -0.7]) (kf 2.65 [0.85 0.1])]
         :hide-joints [:face-default]
         :joints {:arm-left  [-44 -16 20]
                  :arm-right (vec (concat [(kf 0.0 [34 0 -18]) (kf 0.4 [-50 0 -18]) (kf 0.8 [34 0 -18]) (kf 1.1 [-50 24 -20])]
                                          (scribble 1.3 2.4)
                                          [(kf 2.7 [-112 -8 -66] :ease-out-back) (kf 3.1 [-50 0 -20]) (kf 3.45 [34 0 -20]) (kf 3.8 [-52 0 -20])]))
                  :timer     (wag 0.0 3.8 0.19 15 -10)}}
        :kettle
        {:at [(kf 0.0 [13.4 0.22 -1.6]) (kf 1.6 [12.4 0.22 -1.6]) (kf 2.35 [8.7 0.22 -2.5] :ease-out-cubic) (kf 2.9 [8.8 0.6 -2.45] :ease-out-quad)
              (kf 3.25 [8.8 0.22 -2.45] :ease-in-quad) (kf 3.8 [8.8 0.22 -2.45])]
         :yaw -52
         :squash [(kf 0.0 1) (kf 2.35 0.82) (kf 2.55 1.18 :ease-out-back) (kf 3.25 0.88) (kf 3.5 1.0)]
         :joints {:arm-left  [(kf 0.0 [-40 -10 14]) (kf 2.35 [-88 -16 12]) (kf 2.75 [-135 0 42] :ease-out-back)]
                  :arm-right [(kf 0.0 [-40 10 -14]) (kf 2.35 [-88 16 -12]) (kf 2.75 [-135 0 -42] :ease-out-back)]
                  :lid-cap   (wag 2.4 3.8 0.2 12 -8)}}}
       :props
       (merge (kit 3.8 0.55 5 8)
         {:board-orders  (orders-board 8 "CANCELLED" [])
          :board-stock   {:at [7.4 0.22 -3.0] :rot [0 -16 0]
                          :params {:row1 "SKU-9" :row2a "12 LEFT" :row2b "12 LEFT" :flip 0.0
                                   :sticker [(kf 0.0 0.0) (kf 2.5 0.0) (kf 2.64 1.0 :ease-out-back)]}}
          :steam-kettle  {:at [8.7 1.9 -2.4] :opacity [(kf 0.0 0) (kf 2.5 1 :step)] :params {:rise 1.1 :spread 0.34 :speed 2.2}}
          :ribbon-whip-1 {:attach {:actor :tick :offset [0.0 1.15 -0.5] :rot [0 -90 0]} :scale 0.8
                          :params {:speed 12.0 :amp 0.3 :length 3.2 :lift 0.2}}
          :sfx-stale-1   {:at [6.4 3.2 -2.2] :rot [0 -6 -10]
                          :scale [(kf 0.0 0.1) (kf 2.62 0.1) (kf 2.82 1.1 :ease-out-back) (kf 3.8 1.0)]
                          :opacity [(kf 0.0 0) (kf 2.62 1 :step)]}})
       :fx
       [{:kind :flash :at 2.64 :duration 0.12 :color alarm-flash :alpha 0.30}]})

    ;; ── SHOT 06: Every Table (17.40 – 21.60s) ────────────────────────────
    (shot :06
      {:title "Every Table"
       :from 17.40 :to 21.60
       :camera
       {:follow :tick :follow-lag 0.24
        :pos  [(kf 0.0 [3.6 1.7 5.8]) (kf 1.9 [2.4 2.0 6.0] :ease-in-out-sine) (kf 3.1 [1.6 2.6 7.4] :ease-in-out-sine) (kf 4.2 [1.0 2.9 8.2])]
        :look [(kf 0.0 [0.3 1.3 -0.4]) (kf 1.9 [0.6 1.35 -0.6]) (kf 3.1 [-3.0 1.35 -0.9] :ease-in-out-sine) (kf 4.2 [-3.6 1.35 -0.9])]
        :fov  44
        :handheld 0.03
        :outline-dist 8.0}
       :atmosphere atm-overcast
       :actors
       {:tick
        {:at [(kf 0.0 [3.4 0.22 -1.2]) (kf 0.75 [9.3 0.22 -1.3] :ease-out-quad) (kf 1.4 [9.3 0.22 -1.3])
              (kf 1.9 [12.9 0.22 -0.8] :spline) (kf 2.4 [16.9 0.22 -1.4] :spline) (kf 4.2 [16.9 0.22 -1.4])]
         :run true :stride 1.5
         :yaw [(kf 0.0 4) (kf 3.25 -6) (kf 3.4 -66 :ease-out-back) (kf 3.75 46 :ease-out-back) (kf 4.05 -52 :ease-out-back)]
         :squash [(kf 0.0 1) (kf 3.2 1) (kf 3.4 1.18 :ease-out-back) (kf 3.7 0.9) (kf 3.9 1.08) (kf 4.2 1.0)]
         :expression [(kf 0.0 :stress) (kf 3.3 :panic)]
         :look [(kf 0.0 [0.2 0.0]) (kf 0.8 [-0.85 0.05]) (kf 0.95 [-0.15 -0.7]) (kf 1.4 [0.4 0.0]) (kf 2.5 [-0.85 0.05])
                (kf 2.65 [-0.15 -0.7]) (kf 2.9 [-0.85 0.05]) (kf 3.05 [-0.15 -0.7]) (kf 3.35 [-0.9 0.0]) (kf 3.7 [0.8 0.1]) (kf 4.0 [-0.8 0.0])]
         :hide-joints [:face-default]
         :joints {:arm-left  [-44 -16 20]
                  :arm-right (vec (concat [(kf 0.0 [-50 0 -18]) (kf 0.4 [34 0 -18]) (kf 0.75 [-60 24 -20])]
                                          (scribble 0.85 1.35)
                                          [(kf 1.55 [30 0 -18]) (kf 1.85 [-50 0 -18]) (kf 2.15 [30 0 -18])]
                                          (scribble 2.55 3.2)
                                          [(kf 3.45 [-100 -10 -80] :ease-out-back) (kf 3.9 [-70 0 -40])]))
                  :timer     (wag 0.0 4.2 0.17 17 -10)}}
        :frog
        {:at [(kf 0.0 [-2.4 0.22 -2.5]) (kf 3.6 [-2.4 0.22 -2.5]) (kf 3.9 [-2.4 0.7 -2.5] :ease-out-quad) (kf 4.2 [-2.4 0.22 -2.5] :ease-in-quad)]
         :yaw 36
         :joints {:arm-left [-120 0 54] :arm-right [-100 0 -42]}}
        :kettle
        {:at [(kf 0.0 [4.6 0.22 -3.0]) (kf 2.6 [4.6 0.22 -3.0]) (kf 3.0 [5.7 0.22 -2.5] :ease-out-cubic) (kf 3.6 [5.7 0.6 -2.5]) (kf 4.0 [5.7 0.22 -2.5])]
         :yaw 34
         :joints {:arm-left [(kf 0.0 [-40 -10 14]) (kf 3.2 [-130 0 42] :ease-out-back)]
                  :arm-right [(kf 0.0 [-40 10 -14]) (kf 3.2 [-130 0 -42] :ease-out-back)]}}
        :toaster
        {:at [(kf 0.0 [18.4 0.22 -2.5]) (kf 0.9 [18.4 0.6 -2.5] :ease-out-quad) (kf 1.4 [18.4 0.22 -2.5] :ease-in-quad) (kf 4.2 [18.4 0.22 -2.5])]
         :yaw -24
         :joints {:arm-left [-62 -20 32] :arm-right [-42 12 -28]}}}
       :props
       (merge (kit 4.2 0.65 9 15)
         {:board-orders  (orders-board 30 "CANCELLED" [[3.7 "REOPENED"]])
          :board-stock   {:at [7.4 0.22 -3.0] :rot [0 14 0]
                          :params (merge {:row1 "SKU-9" :sticker [(kf 0.0 1.0) (kf 3.25 1.0) (kf 3.35 0.0 :step)]}
                                         (flips "12 LEFT" [[3.3 "3 LEFT"]]))}
          :board-billing (billing-board 6 "PAID" [])
          :ribbon-whip-1 {:attach {:actor :tick :offset [0.0 1.15 -0.5] :rot [0 -90 0]} :scale 0.8
                          :params {:speed 12.0 :amp 0.3 :length 3.2 :lift 0.2}}
          :sfx-stale-1   {:at [7.6 3.25 -2.2] :rot [0 20 -9]
                          :scale [(kf 0.0 0.1) (kf 3.45 0.1) (kf 3.65 1.15 :ease-out-back) (kf 4.2 1.05)]
                          :opacity [(kf 0.0 0) (kf 3.45 1 :step)]}
          :sfx-stale-2   {:at [-0.7 3.4 -2.2] :rot [0 30 8]
                          :scale [(kf 0.0 0.1) (kf 3.82 0.1) (kf 4.02 1.6 :ease-out-back) (kf 4.2 1.5)]
                          :opacity [(kf 0.0 0) (kf 3.82 1 :step)]}
          :sweat-tick    {:attach {:actor :tick :offset [0.0 1.5 0.35]}
                          :opacity [(kf 0.0 0) (kf 3.3 1 :step)]
                          :params {:dist 0.65 :speed 3.0}}})
       :fx
       [{:kind :flash :at 3.55 :duration 0.12 :color alarm-flash :alpha 0.30}
        {:kind :flash :at 3.9 :duration 0.12 :color alarm-flash :alpha 0.30}]})

    ;; ══ MONTAGE: the cuts get shorter (21.60 – 26.80s) ════════════════════

    ;; ── 07a: low at their heels, pelting back west ─────────────────────────
    (shot :07a
      {:title "Run"
       :from 21.60 :to 22.70
       :camera
       {:follow :tick :follow-lag 0.1
        :pos  [(kf 0.0 [3.3 0.45 2.0]) (kf 1.1 [2.7 0.6 1.7])]
        :look [-1.8 1.25 -0.5]
        :fov  58
        :roll 5.0
        :handheld 0.05
        :outline-dist 4.5}
       :atmosphere atm-overcast
       :actors
       {:tick
        {:at [(kf 0.0 [17.0 0.22 -1.5]) (kf 1.1 [9.8 0.22 -1.2])]
         :run true :stride 1.5
         :expression :stress
         :hide-joints [:face-default]
         :joints {:arm-left [-70 -26 14] :timer (wag 0.0 1.1 0.15 18 -12)}}}
       :props
       (merge (kit 1.1 0.7 15 17)
         {:board-orders  (orders-board 40 "REOPENED" [])
          :board-stock   (stock-board 40 "3 LEFT" [])
          :ribbon-whip-1 {:attach {:actor :tick :offset [0.0 1.15 -0.5] :rot [0 -90 0]}
                          :params {:speed 13.0 :amp 0.3 :length 3.2 :lift 0.3}}
          :papers-frenzy {:at [10.0 1.4 -2.2] :params {:wind-x 3.0 :swirl 0.5}}})})

    ;; ── 07b: skid up to BILLING, and it has already changed ────────────────
    (shot :07b
      {:title "Skid"
       :from 22.70 :to 23.70
       :camera
       {:pos  [(kf 0.0 [14.2 1.9 3.0]) (kf 1.0 [15.3 1.85 2.5] :ease-out-cubic)]
        :look [16.95 1.55 -2.6]
        :fov  40
        :roll -5.0
        :handheld 0.04
        :outline-dist 4.8}
       :atmosphere atm-overcast-tight
       :actors
       {:tick
        {:at [(kf 0.0 [11.0 0.22 -1.2]) (kf 0.5 [16.85 0.22 -1.5] :ease-out-cubic)]
         :run true :stride 1.5
         :yaw -22
         :expression [(kf 0.0 :stress) (kf 0.45 :panic)]
         :look [-0.85 0.0]
         :hide-joints [:face-default]
         :joints {:arm-left  [-70 -26 14]
                  :arm-right (vec (concat [(kf 0.0 [30 0 -18])] (scribble 0.55 1.0)))
                  :timer     (wag 0.0 1.0 0.13 18 -8)}}}
       :props
       (merge (kit 1.0 0.8 17 19)
         {:board-billing (billing-board 8 "PAID" [[0.12 "REFUNDED"]])
          :dust          {:at [16.5 0.3 -1.1] :opacity [(kf 0.0 0) (kf 0.4 0.95) (kf 1.0 0.2)]
                          :params {:rise 0.5 :spread 0.8 :speed 2.6}}
          :sweat-tick    {:attach {:actor :tick :offset [0.0 1.5 0.35]} :params {:dist 0.65 :speed 3.2}}})
       :fx
       [{:kind :flash :at 0.0 :duration 0.08 :color warm-flash :alpha 0.20}]})

    ;; ── 07c: from above, zig-zagging, going round on themself ─────────────────
    (shot :07c
      {:title "Zig Zag"
       :from 23.70 :to 24.60
       :camera
       {:pos  [(kf 0.0 [8.4 10.5 4.6]) (kf 0.9 [9.0 9.6 4.2])]
        :look [(kf 0.0 [9.0 0.4 -1.6]) (kf 0.9 [9.6 0.4 -1.6])]
        :fov  38
        :roll [(kf 0.0 -7) (kf 0.9 7 :ease-in-out-sine)]
        :outline-dist 8.0}
       :atmosphere atm-grind
       :actors
       {:tick
        {:at [(kf 0.0 [11.0 0.22 -1.7]) (kf 0.25 [9.2 0.22 -0.3] :spline) (kf 0.45 [6.7 0.22 -1.7] :spline)
              (kf 0.62 [8.4 0.22 -0.2] :spline) (kf 0.9 [10.8 0.22 -1.5] :spline)]
         :run true :stride 1.3 :scale 1.15
         :expression :panic
         :hide-joints [:face-default]
         :joints {:arm-left [-70 -26 14] :arm-right [-100 0 -60] :timer (wag 0.0 0.9 0.11 20 -10)}}}
       :props
       (merge (kit 0.9 0.9 19 22)
         {:board-orders  (board [4.9 0.22 -3.0] 10 "ORDER #418" "REOPENED" [[0.15 "PENDING"]])
          :board-stock   (board [11.6 0.22 -3.0] -10 "SKU-9" "3 LEFT" [[0.55 "0 LEFT"]])
          :storm         {:at [8.8 0.1 -1.4] :params {:radius 4.4 :inner 1.4 :height 1.4 :spin 1.6 :amount 0.4}}
          :ribbon-whip-1 {:attach {:actor :tick :offset [0.0 1.15 -0.5] :rot [0 -90 0]}
                          :params {:speed 14.0 :amp 0.34 :length 3.4 :lift 0.1}}})})

    ;; ── 07d: STOCK flips again in their face ─────────────────────────────────
    (shot :07d
      {:title "Again"
       :from 24.60 :to 25.40
       :camera
       {:pos  [(kf 0.0 [7.2 1.55 3.0]) (kf 0.8 [7.8 1.55 2.1] :ease-out-cubic)]
        :look [9.0 1.6 -2.5]
        :fov  42
        :roll 6.0
        :handheld 0.04
        :outline-dist 4.2}
       :atmosphere atm-grind
       :actors
       {:tick
        {:at [9.35 0.22 -1.4]
         :yaw [(kf 0.0 6) (kf 0.14 -34 :ease-out-back)]
         :squash [(kf 0.0 0.9) (kf 0.16 1.2 :ease-out-back) (kf 0.4 0.95) (kf 0.8 1.0)]
         :vibrate 0.016
         :expression :panic
         :look [-0.9 0.05]
         :hide-joints [:face-default]
         :joints {:arm-left [-70 -26 14] :arm-right [(kf 0.0 [-50 0 -30]) (kf 0.2 [-125 -10 -62] :ease-out-back)]
                  :timer (wag 0.0 0.8 0.1 18 -6)}}}
       :props
       (merge (kit 0.8 1.0 22 24)
         {:board-stock (stock-board 10 "3 LEFT" [[0.1 "0 LEFT"]])
          :sfx-bang    {:at [10.3 3.15 -1.3] :rot [0 0 -14] :scale [(kf 0.0 0.2) (kf 0.2 0.9 :ease-out-back)]}
          :sweat-tick  {:attach {:actor :tick :offset [0.0 1.5 0.35]} :params {:dist 0.7 :speed 3.4}}})
       :fx
       [{:kind :flash :at 0.1 :duration 0.1 :color alarm-flash :alpha 0.30}]})

    ;; ── 07e: straight at us, out of breath ─────────────────────────────────
    (shot :07e
      {:title "Faster"
       :from 25.40 :to 26.10
       :camera
       {:follow :tick :follow-lag 0.0
        :pos  [(kf 0.0 [-3.3 1.8 2.35]) (kf 0.7 [-2.8 1.8 2.05])]
        :look [0.3 1.12 -0.15]
        :fov  42
        :handheld 0.06
        :shake {:amp 0.03 :freq 46}
        :outline-dist 3.4}
       :atmosphere atm-grind
       :actors
       {:tick
        {:at [(kf 0.0 [11.4 0.22 -1.7]) (kf 0.7 [7.0 0.22 -1.5])]
         :run true :stride 1.3
         :vibrate 0.012
         :expression :panic
         :look [(kf 0.0 [-0.5 0.1]) (kf 0.25 [0.6 0.0]) (kf 0.5 [-0.4 -0.2])]
         :hide-joints [:face-default]
         :joints {:arm-left [-34 -8 30] :timer (wag 0.0 0.7 0.09 20 -10)}}}
       :props
       (merge (kit 0.7 1.2 24 26)
         {:board-billing (billing-board -40 "PAID" [])
          :sweat-tick    {:attach {:actor :tick :offset [0.0 1.5 0.35]} :params {:dist 0.75 :speed 3.8}}})})

    ;; ── 07f: every board at once, and Tick caught between ──────────────────
    (shot :07f
      {:title "All At Once"
       :from 26.10 :to 26.80
       :camera
       {:pos  [(kf 0.0 [8.2 2.9 8.6]) (kf 0.7 [8.1 2.7 7.6])]
        :look [8.4 1.6 -2.2]
        :fov  45
        :handheld 0.04
        :outline-dist 10.0}
       :atmosphere atm-grind
       :actors
       {:tick
        {:at [6.9 0.22 -0.7]
         :yaw [(kf 0.0 -85) (kf 0.2 -85) (kf 0.32 85 :ease-out-back) (kf 0.5 85) (kf 0.62 0 :ease-out-back)]
         :expression :panic
         :squash [(kf 0.0 1.1) (kf 0.2 0.9) (kf 0.35 1.15) (kf 0.7 1.0)]
         :hide-joints [:face-default]
         :joints {:arm-left [-90 -30 40] :arm-right [-90 30 -40] :timer (wag 0.0 0.7 0.09 20 -8)}}}
       :props
       (merge (kit 0.7 1.2 26 27)
         {:board-orders  (board [3.9 0.22 -2.6] 24 "ORDER #418" "PENDING" [[0.06 "SHIPPED"]])
          :board-stock   (board [6.9 0.22 -3.3] 0 "SKU-9" "0 LEFT" [[0.24 "9 LEFT"]])
          :board-billing (board [9.9 0.22 -2.6] -24 "BILL #418" "PAID" [[0.42 "DISPUTED"]])
          :sfx-stale-1   {:at [3.7 3.15 -1.9] :rot [0 0 9] :scale 0.95 :opacity [(kf 0.0 0) (kf 0.14 1 :step)]}
          :sfx-stale-2   {:at [6.5 3.55 -2.4] :rot [0 0 -7] :scale 0.95 :opacity [(kf 0.0 0) (kf 0.32 1 :step)]}
          :sfx-stale-3   {:at [9.5 3.1 -1.9] :rot [0 0 8] :scale 0.95 :opacity [(kf 0.0 0) (kf 0.5 1 :step)]}})
       :fx
       [{:kind :flash :at 0.06 :duration 0.08 :color alarm-flash :alpha 0.22}
        {:kind :flash :at 0.24 :duration 0.08 :color alarm-flash :alpha 0.22}
        {:kind :flash :at 0.42 :duration 0.08 :color alarm-flash :alpha 0.22}]})

    ;; ── SHOT 08: Stitch (26.80 – 29.80s) ──
    (shot :08
      {:title "Join Frenzy"
       :from 26.80 :to 29.80
       :camera
       {:pos  [(kf 0.0 [4.9 3.1 4.9]) (kf 3.0 [5.5 2.9 3.9] :ease-in-out-sine)]
        :look [6.65 1.45 -1.35]
        :handheld 0.015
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
        :papers-frenzy   {:at [5.55 1.55 -2.65] :params {:wind-x -0.75 :swirl 0.42}}
        :notes-ground    {:at [4.0 0.22 -0.9] :params {:count 30 :sway 0.03}}
        :notes-ground-2  {:at [7.5 0.22 -1.0] :params {:count [(kf 0 10) (kf 3.0 22)] :sway 0.03}}}})

    ;; ── SHOT 09: Stitch It All Again (29.80 – 33.00s) ────────────────────
    (shot :09
      {:title "Restitch"
       :from 29.80 :to 33.00
       :camera
       {:pos  [(kf 0.0 [9.6 2.4 5.4]) (kf 0.9 [10.0 2.35 4.6] :ease-out-cubic) (kf 3.2 [10.4 2.25 4.25] :ease-in-out-sine)]
        :look [(kf 0.0 [11.3 1.75 -2.3]) (kf 3.2 [11.4 1.7 -2.3])]
        :fov  42
        :handheld 0.02
        :shake {:amp [(kf 0.0 0.0) (kf 0.92 0.0) (kf 0.98 0.06) (kf 1.4 0.0)] :freq 46}
        :outline-dist 5.4}
       :atmosphere atm-grind
       :actors
       {:tick
        {:at [(kf 0.0 [8.8 0.22 -0.9]) (kf 0.9 [8.8 0.22 -0.9]) (kf 1.2 [8.5 0.22 -0.6] :ease-out-back)
              (kf 1.7 [8.95 0.22 -1.05] :ease-in-out-quad) (kf 3.2 [8.95 0.22 -1.05])]
         :yaw [(kf 0.0 70) (kf 0.95 70) (kf 1.15 8 :ease-out-back) (kf 1.55 8) (kf 1.75 76 :ease-out-back)
               (kf 2.55 76) (kf 2.75 14 :ease-out-back)]
         :squash [(kf 0.0 1) (kf 0.95 1.18) (kf 1.2 0.92) (kf 1.5 1.0)]
         :vibrate [(kf 0.0 0.008) (kf 1.8 0.02) (kf 3.2 0.028)]
         :expression [(kf 0.0 :frenzy) (kf 0.95 :panic) (kf 1.7 :frenzy) (kf 2.75 :panic)]
         :look [0.3 0.0]
         :hide-joints [:face-default]
         :joints {:arm-right (vec (concat [(kf 0.0 [-100 20 -30]) (kf 0.3 [-80 -10 -50]) (kf 0.6 [-110 10 -24]) (kf 1.0 [-120 -20 -80] :ease-out-back)]
                                          (scribble 1.8 3.2)))
                  :arm-left  [(kf 0.0 [-90 -20 30]) (kf 0.45 [-112 -10 40]) (kf 1.0 [-130 0 76] :ease-out-back)
                              (kf 1.75 [-96 -28 20]) (kf 2.2 [-120 -8 44]) (kf 2.7 [-90 -30 18]) (kf 3.2 [-118 -10 40])]
                  :timer     (wag 0.9 3.2 0.13 18 -6)}}}
       :props
       (merge (kit 3.2 [(kf 0.0 0.2) (kf 0.95 1.1) (kf 3.2 0.8)] 28 36)
         {:cork          {:at [11.0 1.9 -2.5]}
          :cork-post     {:at [8.9 0.6 -2.55]}
          :cork-post-2   {:at [13.1 0.6 -2.55]}
          :pin-ord-a     {:at [9.55 2.08 -2.36] :rot [0 0 4]
                          :opacity [(kf 0.0 1) (kf 0.9 0 :step)]}
          :pin-ord-b     {:at [(kf 0.0 [9.4 3.4 -1.2]) (kf 0.9 [9.4 3.4 -1.2]) (kf 1.12 [9.55 2.08 -2.34] :ease-out-back)]
                          :rot [(kf 0.0 [0 0 -30]) (kf 0.9 [0 0 -30]) (kf 1.12 [0 0 -5] :ease-out-back)]
                          :opacity [(kf 0.0 0) (kf 0.9 1 :step)]}
          :pin-stk       {:at [11.05 2.1 -2.36] :rot [0 0 -3]}
          :pin-bil       {:at [12.5 2.02 -2.36] :rot [0 0 5]}
          :pin-old-1     {:at [(kf 0.0 [9.55 2.0 -2.4]) (kf 0.9 [9.55 2.0 -2.4]) (kf 1.35 [9.0 0.95 -2.3] :ease-in-quad)] :rot [0 0 26]
                          :opacity [(kf 0.0 0) (kf 0.9 1 :step)]}
          :pin-old-2     {:at [10.5 1.0 -2.35] :rot [0 0 -9]}
          :pin-old-3     {:at [11.9 0.94 -2.35] :rot [0 0 12]}
          :join-ord-stk  {:at [0 0 0] :opacity [(kf 0.0 1) (kf 0.9 0 :step)] :params {:twang 0.006}}
          :join-stk-bil  {:at [0 0 0] :params {:twang 0.006}}
          :join-new      {:at [0 0 0] :opacity [(kf 0.0 0) (kf 1.6 1 :step)] :params {:twang 0.02}}
          :join-web-1    {:at [0 0 0] :opacity [(kf 0.0 0) (kf 1.9 1 :step)] :params {:twang 0.016}}
          :join-web-2    {:at [0 0 0] :opacity [(kf 0.0 0) (kf 2.2 1 :step)] :params {:twang 0.02}}
          :join-web-3    {:at [0 0 0] :opacity [(kf 0.0 0) (kf 2.45 1 :step)] :params {:twang 0.018}}
          :join-web-4    {:at [0 0 0] :opacity [(kf 0.0 0) (kf 2.7 1 :step)] :params {:twang 0.024}}
          :notes-tick    {:attach {:actor :tick :offset [0.86 0.62 -0.15]} :scale 0.8
                          :params {:count [(kf 0.0 28) (kf 3.2 36)] :sway 0.07}}
          :sfx-stale-1   {:at [10.6 3.2 -1.9] :rot [0 0 10]
                          :scale [(kf 0.0 0.1) (kf 0.95 0.1) (kf 1.15 0.9 :ease-out-back) (kf 3.2 0.8)]
                          :opacity [(kf 0.0 0) (kf 0.95 1 :step) (kf 2.0 1) (kf 2.2 0)]}
          :papers-frenzy {:at [11.4 1.6 -1.8] :params {:wind-x -0.8 :swirl 0.4}}})
       :fx
       [{:kind :flash :at 0.95 :duration 0.12 :color alarm-flash :alpha 0.30}]})

    ;; ── SHOT 10: Re-sort, Re-rank (33.00 – 38.20s) ───────────────────────
    (shot :10
      {:title "Re-rank"
       :from 33.00 :to 38.20
       :hud false
       :camera
       {:pos  [(kf 0.0 [23.4 2.15 5.0]) (kf 3.2 [23.5 2.05 3.9] :ease-in-out-sine) (kf 5.2 [23.7 1.95 3.3] :ease-in-quad)]
        :look [23.55 1.85 -2.3]
        :fov  40
        :roll [(kf 0.0 0) (kf 3.2 -1.5) (kf 5.2 -7 :ease-in-quad)]
        :handheld [(kf 0.0 0.006) (kf 5.2 0.045)]
        :outline-dist 5.6}
       :atmosphere atm-grind
       :actors
       {:tick
        {:at [(kf 0.0 [21.55 0.22 -1.15]) (kf 3.5 [21.55 0.22 -1.15]) (kf 4.9 [21.35 0.22 -0.9])]
         :yaw [(kf 0.0 66) (kf 0.85 66) (kf 1.0 24) (kf 1.25 66) (kf 1.95 66) (kf 2.1 22) (kf 2.35 70)
               (kf 2.9 70) (kf 3.05 18) (kf 3.25 70) (kf 4.0 40) (kf 4.5 78) (kf 4.9 6)]
         :squash [(kf 0.0 1) (kf 1.0 1.12) (kf 1.25 0.95) (kf 2.1 1.14) (kf 2.35 0.94) (kf 3.05 1.16) (kf 3.3 0.93) (kf 4.9 0.9)]
         :vibrate [(kf 0.0 0.0) (kf 2.8 0.012) (kf 5.2 0.03)]
         :expression [(kf 0.0 :stress) (kf 0.9 :panic) (kf 1.2 :frenzy) (kf 2.0 :panic) (kf 2.3 :frenzy) (kf 3.9 :panic) (kf 4.6 :dizzy)]
         :look [(kf 0.0 [0.7 0.1]) (kf 0.9 [0.8 -0.4]) (kf 1.4 [0.7 0.5]) (kf 2.0 [0.8 -0.5]) (kf 2.5 [0.7 0.5]) (kf 3.0 [0.8 0.4]) (kf 3.5 [0.6 -0.5])]
         :hide-joints [:face-default]
         :joints {:arm-right [(kf 0.0 [-60 10 -20]) (kf 1.0 [-70 20 -20]) (kf 1.2 [-92 30 -12]) (kf 1.5 [-130 20 -20] :ease-in-out-quad)
                              (kf 2.1 [-60 20 -20]) (kf 2.3 [-90 30 -12]) (kf 2.6 [-132 20 -20] :ease-in-out-quad)
                              (kf 3.05 [-135 10 -24]) (kf 3.35 [-60 20 -20]) (kf 3.7 [-126 0 -40]) (kf 4.0 [-66 30 -10])
                              (kf 4.3 [-136 -10 -50]) (kf 4.6 [-70 10 -30]) (kf 5.2 [-130 0 -70])]
                  :arm-left  [(kf 0.0 [-70 -24 14]) (kf 1.2 [-96 -30 8]) (kf 1.5 [-118 -20 20]) (kf 2.3 [-80 -30 8]) (kf 2.6 [-124 -20 20])
                              (kf 3.4 [-90 -30 10]) (kf 3.75 [-70 -20 40]) (kf 4.05 [-128 -24 12]) (kf 4.35 [-72 -20 36]) (kf 4.65 [-134 -18 20]) (kf 5.2 [-120 0 70])]
                  :timer     (wag 0.9 5.2 0.14 16 -6)}}}
       :props
       (merge (kit 5.2 [(kf 0.0 0.0) (kf 3.4 0.3) (kf 5.2 1.2)] 34 40)
         {:notes-tick   {:attach {:actor :tick :offset [0.86 0.62 -0.5]} :scale 0.8 :params {:count [(kf 0.0 34) (kf 5.2 40)] :sway 0.1}}
          :rank-backing {:at [23.95 1.88 -2.35]}
          :cork-post    {:at [22.8 0.4 -2.4]}
          :cork-post-2  {:at [25.1 0.4 -2.4]}
          :rank-title   {:at [23.95 3.22 -2.2] :rot [0 0 -2]}
          ;; #431 jumps to the top, then #407 over it, then #418 drops to the floor of the list...
          :rank-a       {:at (card-path 23.95 [[0.0 0] [1.3 1] [2.35 2] [3.1 3] [3.75 1] [4.25 2]])
                         :rot [(kf 0.0 [0 0 0]) (kf 4.65 [0 0 0]) (kf 5.2 [0 0 -17] :ease-in-quad)]
                         :params {:name "#418"
                                  :value [(kf 0.0 "$90") (kf 2.95 "$15") (kf 3.6 "$110")]
                                  :rank [(kf 0.0 "1") (kf 1.5 "2") (kf 2.55 "3") (kf 3.35 "4") (kf 4.0 "2") (kf 4.5 "3")]
                                  :state [(kf 0.0 "ok") (kf 2.95 "wrong") (kf 3.35 "ok") (kf 3.6 "wrong") (kf 4.0 "ok") (kf 4.4 "wrong")]}}
          :rank-b       {:at (card-path 23.95 [[0.0 1] [1.4 2] [2.45 3] [3.15 2] [4.1 0] [4.6 3]])
                         :rot [(kf 0.0 [0 0 0]) (kf 4.8 [0 0 0]) (kf 5.2 [0 0 22] :ease-in-quad)]
                         :params {:name "#422"
                                  :value [(kf 0.0 "$75") (kf 3.95 "$175") (kf 4.45 "$8")]
                                  :rank [(kf 0.0 "2") (kf 1.6 "3") (kf 2.65 "4") (kf 3.35 "3") (kf 4.3 "1") (kf 4.8 "4")]
                                  :state [(kf 0.0 "ok") (kf 3.95 "wrong") (kf 4.3 "ok") (kf 4.45 "wrong")]}}
          :rank-c       {:at (card-path 23.95 [[0.0 2] [1.2 0] [2.5 1] [3.2 0] [3.85 3] [4.4 1]])
                         :params {:name "#431"
                                  :value [(kf 0.0 "$60") (kf 0.85 "$120") (kf 3.7 "$4") (kf 4.3 "$99")]
                                  :rank [(kf 0.0 "3") (kf 1.4 "1") (kf 2.7 "2") (kf 3.4 "1") (kf 4.05 "4") (kf 4.6 "2")]
                                  :state [(kf 0.0 "ok") (kf 0.85 "wrong") (kf 1.4 "ok") (kf 3.7 "wrong") (kf 4.05 "ok") (kf 4.3 "wrong") (kf 4.6 "ok") (kf 4.85 "wrong")]}}
          :rank-d       {:at (card-path 23.95 [[0.0 3] [2.25 0] [3.25 1] [3.95 2] [4.5 0]])
                         :rot [(kf 0.0 [0 0 0]) (kf 4.9 [0 0 0]) (kf 5.2 [0 0 -26] :ease-in-quad)]
                         :params {:name "#407"
                                  :value [(kf 0.0 "$40") (kf 1.95 "$150") (kf 4.4 "$???")]
                                  :rank [(kf 0.0 "4") (kf 2.45 "1") (kf 3.45 "2") (kf 4.15 "3") (kf 4.7 "?")]
                                  :state [(kf 0.0 "ok") (kf 1.95 "wrong") (kf 2.45 "ok") (kf 4.4 "wrong")]}}
          :sfx-stale-1  {:at [25.6 2.9 -1.8] :rot [0 0 -10] :scale [(kf 0.0 0.1) (kf 3.6 0.1) (kf 3.78 0.8 :ease-out-back)]
                         :opacity [(kf 0.0 0) (kf 3.6 1 :step)]}
          :sfx-stale-2  {:at [22.3 3.15 -1.8] :rot [0 0 12] :scale [(kf 0.0 0.1) (kf 4.4 0.1) (kf 4.58 0.85 :ease-out-back)]
                         :opacity [(kf 0.0 0) (kf 4.4 1 :step)]}
          :sweat-tick   {:attach {:actor :tick :offset [0.0 1.5 0.35]} :opacity [(kf 0.0 0) (kf 2.0 1 :step)] :params {:dist 0.65 :speed 3.0}}
          :papers-frenzy {:at [23.4 1.7 -1.4] :opacity [(kf 0.0 0) (kf 3.4 1 :step)] :params {:wind-x -1.4 :swirl 0.6}}})
       :fx
       [{:kind :flash :at 0.85 :duration 0.1 :color alarm-flash :alpha 0.20}
        {:kind :flash :at 1.95 :duration 0.1 :color alarm-flash :alpha 0.22}
        {:kind :flash :at 2.95 :duration 0.1 :color alarm-flash :alpha 0.24}
        {:kind :flash :at 3.6 :duration 0.1 :color alarm-flash :alpha 0.26}
        {:kind :flash :at 4.4 :duration 0.1 :color alarm-flash :alpha 0.30}]})

    ;; ── SHOT 11: Conflict Close-Up (38.20 – 40.80s) ──
    (shot :11
      {:title "Conflict Close-Up"
       :from 38.20 :to 40.80
       :hud false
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

    ;; ── SHOT 12: Too Much (40.80 – 46.00s) ───────────────────────────────
    (shot :12
      {:title "Overload"
       :from 40.80 :to 46.00
       :camera
       {:pos  [(kf 0.0 [3.4 3.5 7.0]) (kf 1.7 [8.6 3.0 5.8] :spline) (kf 3.4 [10.0 2.2 3.8] :spline) (kf 5.2 [8.2 1.7 2.5] :spline)]
        :look [(kf 0.0 [8.0 1.45 -1.4]) (kf 3.4 [8.15 1.55 -1.3]) (kf 5.2 [8.0 1.65 -1.2])]
        :fov  [(kf 0.0 46) (kf 4.0 44) (kf 5.2 36 :ease-in-cubic)]
        :roll [(kf 0.0 2) (kf 1.4 -8 :ease-in-out-sine) (kf 2.8 10 :ease-in-out-sine) (kf 4.0 -13 :ease-in-out-sine) (kf 5.2 16 :ease-in-quad)]
        :handheld [(kf 0.0 0.02) (kf 5.2 0.07)]
        :shake {:amp [(kf 0.0 0.0) (kf 3.0 0.012) (kf 5.2 0.075 :ease-in-quad)] :freq 58}
        :outline-dist 4.6}
       :atmosphere atm-storm
       :actors
       {:tick
        {:at [7.4 0.22 -1.2]
         :yaw [(kf 0.0 -70) (kf 0.55 -70) (kf 0.72 74 :ease-out-back) (kf 1.2 74) (kf 1.36 -62 :ease-out-back)
               (kf 1.75 -62) (kf 1.9 58 :ease-out-back) (kf 2.2 0) (kf 2.4 -80) (kf 2.65 80) (kf 2.9 -70)
               (kf 3.15 70) (kf 3.4 -60) (kf 3.62 -420 :ease-in-quad) (kf 4.5 -1080 :ease-out-cubic) (kf 5.2 -1074)]
         :squash [(kf 0.0 1.0) (kf 0.7 1.15) (kf 1.0 0.9) (kf 1.35 1.14) (kf 1.7 0.9) (kf 2.2 1.12) (kf 2.9 0.88)
                  (kf 3.6 1.2) (kf 4.5 0.84) (kf 4.8 0.98) (kf 5.2 0.8)]
         :vibrate [(kf 0.0 0.008) (kf 3.0 0.018) (kf 5.2 0.045)]
         :expression [(kf 0.0 :panic) (kf 3.4 :dizzy)]
         :look [(kf 0.0 [-0.8 0.1]) (kf 0.7 [0.8 0.1]) (kf 1.35 [-0.8 0.3]) (kf 1.9 [0.8 -0.2]) (kf 2.4 [-0.9 0.4]) (kf 2.9 [0.9 0.2]) (kf 3.2 [-0.9 -0.3])]
         :hide-joints [:face-default]
         :joints {:arm-right [(kf 0.0 [-80 0 -60]) (kf 0.7 [-130 -10 -90]) (kf 1.35 [-60 20 -50]) (kf 1.9 [-140 0 -100]) (kf 2.5 [-70 10 -60])
                              (kf 3.4 [-30 0 -100]) (kf 4.5 [-20 0 -80]) (kf 4.75 [-152 0 -26] :ease-out-back) (kf 5.2 [-158 0 -20])]
                  :arm-left  [(kf 0.0 [-90 0 70]) (kf 0.7 [-60 -20 50]) (kf 1.35 [-135 10 95]) (kf 1.9 [-70 0 60]) (kf 2.5 [-130 0 96])
                              (kf 3.4 [-30 0 100]) (kf 4.5 [-20 0 80]) (kf 4.75 [-152 0 26] :ease-out-back) (kf 5.2 [-158 0 20])]
                  :crank     [(kf 0.0 [0 0 0]) (kf 5.2 [-2600 0 0] :ease-in-quad)]
                  :timer     (wag 0.0 5.2 0.085 22 -4)}}}
       :props
       (merge (kit 5.2 [(kf 0.0 0.7) (kf 5.2 1.5)] 40 44)
         {:timer-dial-tick {:attach dial-at :params {:hand [(kf 0.0 0) (kf 5.2 5400 :ease-in-quad)] :ringing [(kf 0.0 0.8) (kf 5.2 1.6)]}}
          :notes-tick    {:attach {:actor :tick :offset [0.9 0.62 0.1]}
                          :opacity [(kf 0.0 1) (kf 3.55 0 :step)]
                          :params {:count 44 :sway [(kf 0.0 0.08) (kf 3.5 0.34 :ease-in-quad)]}}
          :board-orders  (board [4.9 0.22 -2.7] 30 "ORDER #418" "SHIPPED"
                                (churn ["SHIPPED" "CANCELLED" "OPEN" "REOPENED" "PENDING"] 0.52 5.2))
          :board-stock   (board [7.4 0.22 -3.5] 0 "SKU-9" "9 LEFT"
                                (churn ["9 LEFT" "0 LEFT" "SOLD OUT" "3 LEFT" "12 LEFT"] 0.43 5.2))
          :board-billing (board [9.9 0.22 -2.7] -30 "BILL #418" "PAID"
                                (churn ["PAID" "REFUNDED" "DISPUTED" "PAID?" "VOID"] 0.37 5.2))
          :storm         {:at [7.4 0.1 -1.2]
                          :params {:radius 2.5
                                   :inner [(kf 0.0 1.9) (kf 5.2 1.0)]
                                   :height 3.8
                                   :turn [(kf 0.0 0.0) (kf 5.2 27.0 :ease-in-quad)]
                                   :amount [(kf 0.0 0.12) (kf 3.0 0.5) (kf 5.2 1.0 :ease-in-quad)]}}
          :sfx-stale-1   {:at [5.5 3.15 -1.6] :rot [0 0 14] :scale [(kf 0.0 0.1) (kf 1.5 0.1) (kf 1.68 0.9 :ease-out-back)]
                          :opacity [(kf 0.0 0) (kf 1.5 1 :step)]}
          :sfx-stale-2   {:at [9.5 3.0 -1.2] :rot [0 0 -15] :scale [(kf 0.0 0.1) (kf 2.6 0.1) (kf 2.78 1.0 :ease-out-back)]
                          :opacity [(kf 0.0 0) (kf 2.6 1 :step)]}
          :sfx-stale-3   {:at [6.2 0.75 0.2] :rot [0 0 -9] :scale [(kf 0.0 0.1) (kf 3.7 0.1) (kf 3.88 0.8 :ease-out-back) (kf 5.2 1.2)]
                          :opacity [(kf 0.0 0) (kf 3.7 1 :step)]}
          :sweat-tick    {:attach {:actor :tick :offset [0.0 1.5 0.35]} :params {:dist 0.8 :speed 4.0}}})
       :fx
       [{:kind :shock-lines :alpha [(kf 0.0 0.0) (kf 3.4 0.0) (kf 5.2 0.95 :ease-in-quad)] :count 40}
        {:kind :flash :at 1.5 :duration 0.1 :color alarm-flash :alpha 0.24}
        {:kind :flash :at 2.6 :duration 0.1 :color alarm-flash :alpha 0.28}
        {:kind :flash :at 3.7 :duration 0.1 :color alarm-flash :alpha 0.32}
        {:kind :flash :at 4.6 :duration 0.08 :color alarm-flash :alpha 0.34}
        {:kind :flash :at 4.9 :duration 0.3 :ramp-in true :color warm-flash :alpha 0.95 :power 2.0}]})

    ;; ── SHOT 13: Curb Meltdown (46.00 – 50.40s) ──
    (shot :13
      {:title "Curb Meltdown"
       :from 46.00 :to 50.40
       :hud false
       :camera
       {:pos  [(kf 0.0 [-1.35 1.72 7.25]) (kf 4.90 [-1.05 1.68 7.50] :ease-in-out-sine)]
        :look [1.55 1.32 -1.0]
        :fov  42
        :outline-dist 8.2}
       :atmosphere atm-dusk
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
                          :params {:wind-x 2.6 :swirl 0.82}}
        ;; The whole day's paper, still coming down around them.
        :storm           {:at [-0.9 0.1 0.3]
                          :params {:radius 3.4 :inner 0.9 :spin 0.12 :height [(kf 0 3.4) (kf 4.4 0.35 :ease-out-cubic)]
                                   :amount [(kf 0 0.8) (kf 4.4 0.45)]}}
        :notes-ground    {:at [0.55 0.22 0.5] :rot [0 18 24] :params {:count 19 :sway 0.004}}}})

    ;; ── SHOT 14: Clouds Part (50.40 – 53.40s) ──
    (shot :14
      {:title "Clouds Part"
       :from 50.40 :to 53.40
       :hud false
       :xfade 0.38
       :camera
       {:pos  [(kf 0.0 [-12.2 2.10 4.6]) (kf 3.00 [-12.2 2.75 -0.4] :ease-in-out-sine)]
        :look [(kf 0.0 [-12.2 12.6 -22.0]) (kf 3.00 [-12.2 14.0 -22.0] :ease-in-out-sine)]
        :fov  [(kf 0.0 54) (kf 3.00 48 :ease-in-out-sine)]
        :outline-dist 18.0}
       :atmosphere atm-heavens-dark
       :actors {}
       :props
       {:clouds-sky   {:at [-12.2 14.6 -21.0]
                       :rot [26 0 0]
                       :scale [1.45 1.38 1.15]
                       :params {:spread [(kf 0.0 -0.9) (kf 3.00 1.15 :ease-out-cubic)]}}
        :beam-sky     {:at [-12.2 0.0 -22.8]
                       :scale [(kf 0.0 [0.68 1.45 0.68]) (kf 3.00 [0.96 1.45 0.96] :ease-out-cubic)]
                       :params {:intensity [(kf 0.0 0.82) (kf 3.00 1.04 :ease-in-out-sine)]}}
        :sparkles-sky {:at [-12.2 2.0 -19.5]
                       :scale 1.25
                       :params {:fall 0.55}}}
       :fx
       [{:kind :flash :at 2.76 :duration 0.24 :ramp-in true :color warm-flash :alpha 0.68 :power 1.5}]})

    ;; ── SHOT 15: Meet Rindle (53.40 – 56.90s) ──
    (shot :15
      {:title "Meet Rindle"
       :from 53.40 :to 56.90
       :hud false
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

    ;; ── SHOT 16: Timer Pops Off (56.90 – 61.50s) ──
    (shot :16
      {:title "Timer Pops Off"
       :from 56.90 :to 61.50
       :hud false
       :camera
       {:pos  [(kf 0.0 [1.28 1.88 3.72]) (kf 4.6 [1.40 1.90 3.92] :ease-in-out-sine)]
        :look [0.98 1.78 -1.35]
        :fov  37
        :outline-dist 4.8}
       :atmosphere atm-sunlit
       :actors
       {;; Timer-FREE Tick laughs with ecstatic tears of joy and throws both arms skyward!
        :tick
        {:at [(kf 0.0 [0.12 0.22 -1.45]) (kf 0.25 [0.12 0.48 -1.45] :ease-out-quad) (kf 0.52 [0.12 0.22 -1.45] :bounce)
              (kf 1.85 [0.12 0.34 -1.45] :ease-in-out-sine) (kf 4.6 [0.12 0.22 -1.45] :ease-in-out-sine)]
         :yaw 14
         :rot [(kf 0 [-4 0 0]) (kf 1.2 [-10 0 0]) (kf 2.6 [-5 0 0]) (kf 4.6 [-8 0 0])]
         :squash [(kf 0.0 0.86) (kf 0.22 1.16 :ease-out-back) (kf 0.52 0.94) (kf 0.78 1.02) (kf 4.6 1.0)]
         :expression :joy
         :hide-joints [:face-default :timer]
         :joints {:arm-right [(kf 0 [-22 0 -108]) (kf 0.4 [-28 0 -132] :ease-out-back) (kf 1.9 [-20 0 -122]) (kf 4.6 [-26 0 -130])]
                  :arm-left  [(kf 0 [-22 0 108])  (kf 0.4 [-28 0 132] :ease-out-back)  (kf 1.9 [-20 0 122])  (kf 4.6 [-26 0 130])]}}}
       :props
       {:boing-arc    {:at [0.22 2.12 -1.32] :rot [0 8 8]
                       :opacity [(kf 0.0 0) (kf 0.18 1) (kf 4.6 0.92)]}
        :timer-fly    {:at [(kf 0.0 [0.12 1.98 -1.36])
                            (kf 0.65 [1.28 2.46 -1.20] :ease-out-quad)
                            (kf 1.65 [1.96 2.36 -1.12] :ease-in-out-sine)
                            (kf 2.95 [2.44 2.18 -1.08] :ease-in-quad)
                            (kf 4.6 [2.90 1.92 -1.05])]
                       :rot [(kf 0.0 [0 0 0]) (kf 1.4 [10 14 -28]) (kf 4.6 [24 32 -120])]
                       :scale 1.02
                       :params {:hand [(kf 0 40) (kf 4.6 280)] :ringing 0.0}}
        :sfx-boing    {:at [2.36 1.88 -1.04] :rot [0 8 15]
                       :scale [(kf 0.0 0.2) (kf 0.28 1.06 :ease-out-back) (kf 4.6 0.98)]
                       :params {:bounce 0.08 :freq 9}}
        :card-hover   {:at [(kf 0.0 [1.22 1.06 -0.62]) (kf 0.55 [1.26 1.28 -0.62] :ease-out-back) (kf 4.6 [1.26 1.32 -0.62])]
                       :rot [0 10 -6]
                       :scale [(kf 0.0 0.2) (kf 0.55 0.80 :ease-out-back) (kf 4.6 0.78)]}
        :sparkles-joy {:at [1.45 1.25 -0.95] :params {:fall -0.25}}
        :papers-joy   {:at [1.25 0.85 -1.15] :params {:wind-x 0.85 :swirl 0.35}}}
       :fx
       [{:kind :flash :at 0.0 :duration 0.14 :color warm-flash :alpha 0.28}]})

    ;; ── SHOT 17: Live Card (61.50 – 64.90s) ──
    (shot :17
      {:title "Live Card"
       :from 61.50 :to 64.90
       :hud false
       :xfade 0.25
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

    ;; ── SHOT 18: Calm Payoff (64.90 – 71.10s) ──
    (shot :18
      {:title "Calm Payoff"
       :from 64.90 :to 71.10
       :xfade 0.30
       :camera
       {:pos  [(kf 0.0 [13.5 2.35 13.75]) (kf 6.20 [14.4 2.66 14.35] :ease-in-out-sine)]
        :look [(kf 0.0 [5.1 1.55 3.1]) (kf 6.20 [5.0 1.6 2.6] :ease-in-out-sine)]
        :fov  46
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

    ;; ── SHOT 19: End Card (71.10 – 76.00s) ──
    (shot :19
      {:title "End Card"
       :from 71.10 :to 76.00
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
