/**
 * "Towards What?": a student wakes up fried, rides to class as fast as they
 * can, and doesn't know what any of it is for. Times are mostly not written:
 * cuts wait for thoughts to be read and for the journey to get somewhere.
 */
export const TOWARDS_SCENE_SCL = `
(ns towards.movie (:require [film :refer :all] [towards.cast :refer :all]))

;; ── Drawn things ─────────────────────────────────────────────────────────

(def ink-face "#2a1a16")

(defn eye-ops [cx mood look-x look-y blink]
  (let [shut (or (= mood "closed") (> blink 0.5))
        x (+ cx (* look-x 12))
        y (+ 168 (* look-y 10))]
    (cond
      shut [(d-path (str "M" (- cx 30) " 168 Q" cx " 188 " (+ cx 30) " 168") {:stroke ink-face :width 9 :cap :round})]
      (= mood "wide") [(d-ellipse cx 166 31 35 {:fill "#f6f1ea" :stroke ink-face :width 6})
                       (d-ellipse x y 14 17 {:fill ink-face})
                       (d-circle (+ x 5) (- y 7) 5 {:fill "#ffffff"})]
      ;; heavy: the lid cuts the top off the eye
      :else (let [top (if (= mood "fried") 168 156)]
              [(d-path (str "M" (- cx 30) " " top " L" (+ cx 30) " " top
                            " Q" (+ cx 28) " " (+ top 34) " " cx " " (+ top 34)
                            " Q" (- cx 28) " " (+ top 34) " " (- cx 30) " " top " Z")
                       {:fill "#efe6df" :stroke ink-face :width 5})
               (d-ellipse x (+ top 15) 11 (if (= mood "fried") 12 15) {:fill ink-face})
               (d-path (str "M" (- cx 35) " " (- top 2) " L" (+ cx 35) " " (- top 2)) {:stroke ink-face :width 10 :cap :round})]))))

(defn mouth-ops [mood]
  (cond
    (= mood "wide")  [(d-ellipse 220 300 24 29 {:fill "#5a2a24" :stroke ink-face :width 6})]
    (= mood "set")   [(d-path "M188 298 L252 298" {:stroke ink-face :width 9 :cap :round})]
    (= mood "worn")  [(d-path "M186 306 Q220 288 254 304" {:stroke ink-face :width 8 :cap :round})]
    (= mood "fried") [(d-path "M184 304 Q205 294 222 302 Q240 310 256 298" {:stroke ink-face :width 8 :cap :round})]
    :else            [(d-path "M192 300 Q220 306 248 300" {:stroke ink-face :width 8 :cap :round})]))

;; The face the student wears. :mood :look-x :look-y :blink
(defn student-face [p]
  (let [mood (get p :mood "worn")
        lx (get p :look-x 0.0)
        ly (get p :look-y 0.0)
        ;; blinks on its own, now and then
        blink (if (< (mod (+ (get p :time) 1.3) 3.9) 0.13) 1.0 (get p :blink 0.0))
        tired (or (= mood "fried") (= mood "worn") (= mood "closed"))
        [inner outer] (cond (= mood "fried") [96 118] (= mood "wide") [82 94] (= mood "set") [122 100] :else [100 116])]
    (face [0.44 0.38] [440 380] {}
      (when tired
        [(d-path "M96 212 Q125 232 156 212" {:stroke "#8a5a72" :width 8 :alpha 0.7 :cap :round})
         (d-path "M284 212 Q315 232 344 212" {:stroke "#8a5a72" :width 8 :alpha 0.7 :cap :round})])
      (eye-ops 125 mood lx ly blink)
      (eye-ops 315 mood lx ly blink)
      (d-path (str "M86 " outer " L164 " inner) {:stroke "#3d281e" :width 15 :cap :round})
      (d-path (str "M354 " outer " L276 " inner) {:stroke "#3d281e" :width 15 :cap :round})
      (d-path "M222 196 Q238 238 214 246" {:stroke "#a86f58" :width 7 :cap :round})
      (mouth-ops mood))))

(def board-deck {:color (rgb "#c9573f") :shade (rgb "#963c2c") :ink (rgb "#35120c") :rim 0.25})
(def board-grip {:color (rgb "#32323c") :shade (rgb "#222229") :ink (rgb "#101014")})
(def board-wheel {:color (rgb "#f2e7c6") :shade (rgb "#c9ba92") :ink (rgb "#3f3620") :outline 0.7})

;; A skateboard along Z; its grip is :drop below where it's put.
(defn skateboard [p]
  (pgroup {:at [0 (- 0 (get p :drop 0.0)) 0]}
    (pbox [0.30 0.045 0.86] (merge board-deck {:at [0 -0.026 0]}))
    (pbox [0.27 0.012 0.82] (merge board-grip {:at [0 -0.006 0] :outline 0}))
    (for [z [-1 1]]
      [(pbox [0.29 0.04 0.20] (merge board-deck {:at [0 0.006 (* z 0.505)] :rot [(* z -22) 0 0]}))
       (pbox [0.20 0.035 0.07] {:at [0 -0.062 (* z 0.31)] :color (rgb "#9aa3b2") :metallic 0.6 :outline 0.5})
       (for [x [-0.13 0.13]]
         (pcyl (merge board-wheel {:r 0.047 :h 0.065 :sides 14 :at [x -0.083 (* z 0.31)] :rot [0 0 90]})))])))

;; A bedside clock. :face the time it shows, :ring 0..1 how hard it's going off.
(defn alarm-clock [p]
  (let [ring (get p :ring 0.0)
        t (get p :time)
        loud (and (> ring 0.01) (< (mod t 0.5) 0.3))
        shake (if loud (* ring (sin (* t 61)) 0.022) 0.0)]
    (pgroup {:at [shake 0 0] :rot [0 0 (* shake 190)]}
      (pbox [0.46 0.24 0.18] {:at [0 0.14 0] :color (rgb "#b8483f") :shade (rgb "#85302b") :ink (rgb "#300f0d")})
      (for [x [-0.15 0.15]] (pbox [0.07 0.04 0.12] {:at [x 0.01 0] :color (rgb "#44424e")}))
      (pbox [0.16 0.04 0.07] {:at [0 0.28 0] :color (rgb "#d8dbe2") :metallic 0.5})
      (face [0.40 0.18] [400 180] {:at [0 0.14 0.093]}
        (d-rect 6 6 388 168 {:fill (if loud "#3a1210" "#161f1c") :radius 18})
        (d-text (get p :face "8:47") 200 96
          {:fill (if loud "#ff6a52" "#9dffc4") :size 118 :weight 800 :font "Menlo, ui-monospace, monospace"}))
      (when loud
        (face [0.86 0.5] [172 100] {:at [0 0.2 -0.02] :depth-write false}
          (d-path "M30 22 L12 10 M24 50 L4 50 M30 76 L14 90 M142 22 L160 10 M148 50 L168 50 M142 76 L158 90"
                  {:stroke "#ffd34d" :width 6 :cap :round}))))))

(def blanket-form
  (union
    (paint {:color (rgb "#5c6f9c") :shade (rgb "#425079") :ink (rgb "#1a2038") :rim 0.2}
      (smooth-union 0.12
        (box [1.62 0.22 1.28] {:round 0.10})
        (at [0.22 0.09 0.04] (ellipsoid [0.50 0.14 0.24]))
        (at [0.46 0.14 0.0] (ellipsoid [0.24 0.17 0.36]))))
    (paint {:color (rgb "#dcdae6") :shade (rgb "#adacc2") :ink (rgb "#434258")}
      (at [-0.79 0.075 0] (box [0.17 0.13 1.30] {:round 0.06})))))

(defn blanket [p] (pform blanket-form {:res 36}))

;; The list on the wall, everything on it done but the line that never is. :more extra lines.
(defn goals [p]
  (let [more (get p :more 0.0)
        done ["4.0 GPA" "Dean's list" "Internship" "Club president"]
        next-up ["Next: grad school" "Then: a better job" "Then: ..."]
        line (fn [y text ticked alpha]
               [(d-rect 44 (- y 22) 42 42 {:stroke "#4a4152" :width 6 :radius 6 :alpha alpha})
                (when ticked (d-path (str "M50 " (- y 2) " L64 " (+ y 12) " L98 " (- y 32)) {:stroke "#3f8f5c" :width 11 :cap :round}))
                (d-text text 110 y {:fill "#2f2838" :size 38 :weight 700 :align :left :max-width 330 :alpha alpha})])]
    (face [0.98 1.24] [470 590] {}
      (d-rect 4 4 462 582 {:fill "#f3ecdb" :stroke "#4a3f34" :width 8 :radius 8})
      (d-circle 235 30 13 {:fill "#b8483f" :stroke "#4a1c18" :width 4})
      (d-text "THIS YEAR" 235 86 {:fill "#2f2838" :size 58 :weight 900})
      (d-path "M60 128 L410 128" {:stroke "#b8483f" :width 6})
      (for [i (range (count done))] (line (+ 178 (* i 66)) (nth done i) true 1.0))
      (for [i (range (count next-up))
            :let [a (min 1.0 (max 0.0 (- more i)))]
            :when (> a 0.01)]
        (line (+ 442 (* i 62)) (nth next-up i) false a)))))

;; The residence hall's front door, hinged on its left. :open 0..1
(defn hall-door [p]
  (pgroup {:at [-0.64 0 0] :rot [0 (* (get p :open 0.0) -108) 0]}
    (pbox [1.28 2.50 0.09] {:at [0.64 1.25 0] :color (rgb "#4f7f74") :shade (rgb "#37605a") :ink (rgb "#152a26")})
    (pbox [0.84 0.86 0.11] {:at [0.64 1.78 0] :color (rgb "#a9c8d6") :shade (rgb "#7d9fb0") :metallic 0.35 :outline 0.6})
    (psphere {:r 0.055 :at [1.12 1.12 0.08] :color (rgb "#e0b24a") :metallic 0.6})))

;; ── Light ────────────────────────────────────────────────────────────────

;; A room before anyone has opened anything.
(def atm-dorm
  (merge atm-overcast
    {:sky-top (rgb "#4b5270") :sky-bottom (rgb "#e0b9a8") :key-dir [-0.30 0.66 0.69]
     :light-tint (rgb "#e2d0da") :shade-tint (rgb "#8f8cb4") :ambient-lift -0.01
     :fog-color (rgb "#6d6a8a") :fog-near 9.0 :fog-far 30.0 :fog-strength 0.35 :shadow-opacity 0.26}))

(def atm-walk (merge atm-morning {:fog-near 22.0 :fog-far 70.0}))
;; The colour going out of the same morning.
(def atm-adrift (merge atm-grind {:fog-near 16.0 :fog-far 58.0 :fog-strength 0.78}))

;; ── Places ───────────────────────────────────────────────────────────────
;; Dorm marks are in the room, which stands at z 60.

(def ride-y 0.17)    ; a rider's feet, standing on the board on the path
(def walk-speed 2.7)
(def climb-speed 1.15)

(def steps-up
  (for [i (range 6)]
    (go [84.3 (* (inc i) 0.22) (- -2.2 (* i 0.5) 0.22)] climb-speed {:ease :linear})))

;; The ride, which the student and the board both take.
(def ride-legs
  [(go-for [2.6 ride-y 0] 1.5 {:ease :ease-in-quad})
   (go [30 ride-y 0] 5.8 {:ease :linear :beat :campus})
   (go [76 ride-y 0] 5.8 {:ease :linear :beat :nearing})
   (go-for [84 ride-y 0] 2.5 {:ease :ease-out-quad :beat :stopped})])

(defn face-is
  ([mood] (face-is mood [0 0]))
  ([mood look]
   {:attach {:actor :him :joint :head :offset [0 0.315 0.222]}
    :params {:mood mood :look-x (nth look 0) :look-y (nth look 1)}}))

(def packless [:pack])

;; ── The film ─────────────────────────────────────────────────────────────

(defscene :scene/towards-what
  {:name "Towards What?"
   :world :world/towards-campus
   :fps 24
   :aspect [16 9]
   :fade-in 1.2
   :fade-out 2.4
   :vignette 0.17

   :marks
   {:nightstand [-2.97 0.82 57.75]
    :bed      [-0.95 -0.55 58.24]
    :seat     [-0.95 0.41 58.30]   ; the edge of the mattress
    :lying    [0.0 0.66 57.76]
    :door     [-3 0.2 -4.9]
    :stoop    [-3 0.04 -3.2]
    :corner   [-3.05 0.04 -0.9]
    :board    [-1.9 0.04 0]
    :kerb     [84.3 0.04 -0.72]
    :foot     [84.3 0.04 -1.85]
    :landing  [84.3 1.32 -5.35]}

   :journeys
   {;; the student's whole morning outside, start to finish
    :him
    {:from :door
     :start (on :out 0.55)
     :legs (concat
             [(go :stoop walk-speed)
              (go :corner walk-speed)
              (go [-2.6 0.04 0] walk-speed {:beat :at-board})
              (hold 0.35 {:beat :drop})
              (go-for [-2.25 0.66 0] 0.20 {:ease :ease-out-quad})
              (go-for [-1.9 ride-y 0] 0.22 {:ease :ease-in-quad :beat :landed})]
             ride-legs
             [(hold 0.25 {:beat :hop-off})
              (go-for [84.15 0.62 -0.38] 0.20 {:ease :ease-out-quad})
              (go-for :kerb 0.22 {:ease :ease-in-quad :beat :off})
              (hold 0.75 {:beat :picked})
              (go :foot 1.5 {:ease :linear :beat :at-steps})]
             steps-up
             [(go :landing 1.0 {:beat :top :ease :linear})])}
    ;; the board waits where it's dropped until it's stood on
    :board
    {:from [-1.9 ride-y 0]
     :legs (concat [(go-until [-1.9 ride-y 0] (on :landed) {:ease :linear})]
                   ;; the same way, but only the student's arrivals are beats
                   (map (fn [leg] (dissoc leg :beat)) ride-legs))}}

   :cast {:him {:being :being/student :res 46}}

   :props
   {:face    {:draw student-face :params {:mood "worn" :look-x 0.0 :look-y 0.0}}
    :board   {:draw skateboard :params {:drop 0.0}}
    :carried {:draw skateboard}
    :clock   {:draw alarm-clock :params {:face "8:47" :ring 0.0}}
    :blanket {:draw blanket}
    :goals   {:draw goals :params {:more 0.0}}
    :door    {:draw hall-door :params {:open 0.0}}}

   :bubbles
   [(merge (think (on :slump 1.1) nil :him 0.70 0.22 "...Again.") {:id :t-again})
    (merge (think (on :close 0.7) nil :him 0.72 0.22 "What am I even running toward?") {:id :t-what})
    (merge (think (on :list 0.5) nil nil 0.22 0.30 "Always the next thing.") {:id :t-next})
    (merge (think (on :t-next 1.45) nil nil 0.78 0.66 "...For what?") {:id :t-for})
    (merge (think (on :room 1.0) nil :him 0.24 0.20 "Why can't I just... stop?") {:id :t-stop})
    (merge (shout (on :jolt 0.25) nil :him 0.74 0.36 "Class!") {:id :t-class :aim [0.1 1.75 0]})
    (merge (think (on :chase 0.8) nil :him 0.24 0.20 "Gotta make it.") {:id :t-make :aim [0 2.5 0]})
    (merge (think (on :abreast 0.5) nil :him 0.26 0.17 "Another class. Another grade.") {:id :t-grade :aim [0 2.5 0]})
    (merge (think (on :t-grade 0.5) nil :him 0.72 0.13 "Another line on the list.") {:id :t-line :aim [0 2.5 0]})
    (merge (think (on :near 0.7) nil :him 0.80 0.20 "Where is all of this going?") {:id :t-where :aim [0 2.5 0]})
    (merge (think (on :above 1.1) nil :him 0.66 0.24 "I don't even know.") {:id :t-know :aim [0 2.5 0]})]

   :cues
   [{:at 0.5 :sound :sound/dorm-alarm :gain 0.8}
    {:at 1.2 :sound :sound/dorm-alarm :gain 0.9}
    {:at 1.9 :sound :sound/dorm-alarm :gain 1.0}
    {:at (on :slump 0.1) :sound :sound/low-breath}
    {:at (on :t-what 0.0) :sound :sound/hollow}
    {:at (on :list 0.2) :sound :sound/clock-tick}
    {:at (on :list 1.2) :sound :sound/clock-tick}
    {:at (on :t-for 0.0) :sound :sound/hollow :pitch 0.84}
    {:at (on :time 0.55) :sound :sound/clock-tick :gain 1.6}
    {:at (on :jolt 0.2) :sound :sound/jolt}
    {:at (on :out 0.2) :sound :sound/door-bang}
    {:at (on :drop 0.0) :sound :sound/board-clack}
    {:at (on :landed 0.0) :sound :sound/board-clack :pitch 0.8}
    {:at (on :chase 0.0) :sound :sound/wheels}
    {:at (on :abreast 0.0) :sound :sound/wheels}
    {:at (on :abreast 3.0) :sound :sound/wheels}
    {:at (on :near 0.4) :sound :sound/wheels :gain 0.7}
    {:at (on :near 0.7) :sound :sound/hollow :pitch 1.12}
    {:at (on :above 0.2) :sound :sound/wheels :gain 0.45}
    {:at (on :arrive 0.0) :sound :sound/wheels :gain 0.8}
    {:at (on :hop-off 0.2) :sound :sound/board-clack}
    {:at (on :off 0.0) :sound :sound/footstep}
    {:at (on :off 0.45) :sound :sound/board-clack :pitch 1.4 :gain 0.6}
    {:at (on :climb 0.2) :sound :sound/campus-bell}
    {:at (on :at-steps 0.2) :sound :sound/footstep}
    {:at (on :at-steps 0.66) :sound :sound/footstep}
    {:at (on :at-steps 1.12) :sound :sound/footstep}
    {:at (on :at-steps 1.58) :sound :sound/footstep}
    {:at (on :at-steps 2.04) :sound :sound/footstep}
    {:at (on :at-steps 2.50) :sound :sound/footstep}
    {:at (on :at-steps 2.96) :sound :sound/footstep}
    {:at (on :t-know 0.2) :sound :sound/hollow :pitch 0.75}]

   :shots
   [;; ── The room ───────────────────────────────────────────────────────
    (shot :wake
      {:title "Alarm"
       :duration 4.6
       :beats {:eyes 2.5}
       :atmosphere atm-dorm
       :camera {:frame [(kf 0.0 {:size :full :of [:him :clock] :heading 31 :elevation 36 :lens 36})
                        (kf 4.6 {:lens 32 :heading 27 :elevation 33} :ease-in-out-sine)]}
       :actors {:him {:at :lying :yaw 90 :rot [-90 0 0] :pose :lie :hide-joints packless}}
       :props {:face    (face-is [(kf 0.0 "closed") (kf (on :eyes) "fried" :step)] [0 -0.4])
               :blanket {:at [-0.40 0.70 57.76]}
               :clock   {:at :nightstand :rot [0 22 0] :params {:ring [(kf 0.0 1.0) (kf 2.9 0.0 :step)]}}
               :goals   {:at [1.9 1.80 57.02]}}})

    (shot :slump
      {:title "Head in hands"
       :until (done :t-again 0.9)
       :atmosphere atm-dorm
       :camera {:frame [(kf 0.0 {:size :full :of :him :angle 15 :elevation 6 :lens 33 :place [0.46 0.56] :when 2.0})
                        (kf 4.0 {:lens 29} :ease-in-out-sine)]}
       :actors {:him {:at :bed :yaw 12 :hide-joints packless
                      :pose (pose-keys [0.0 (sit-on (mark :seat))]
                                       [0.9 (face-in-hands (mark :seat))]
                                       [2.2 (merge (face-in-hands (mark :seat)) {:head [20 0 0]})]
                                       [3.4 (face-in-hands (mark :seat))])}}
       :props {:face  (face-is [(kf 0.0 "fried") (kf 0.75 "closed" :step)])
               :clock {:at :nightstand :rot [0 22 0]}
               :goals {:at [1.9 1.80 57.02]}}})

    (shot :close
      {:title "What toward"
       :until (done :t-what 0.8)
       :beats {:lift 1.0}
       :atmosphere atm-dorm
       :camera {:frame [(kf 0.0 {:size :medium-close :of :him :angle 8 :elevation 0 :lens 27 :place [0.45 0.58] :when 0.0})
                        (kf 4.5 {:angle 12 :lens 25 :when 0.0} :ease-in-out-sine)]
                :handheld 0.004}
       :actors {:him {:at :bed :yaw 16 :hide-joints packless
                      :pose (pose-keys [0.0 (face-in-hands (mark :seat))]
                                       [(on :lift) (face-in-hands (mark :seat))]
                                       [(on :lift 1.1) (chin-on-hands (mark :seat))])}}
       :props {:face (face-is [(kf 0.0 "closed") (kf (on :lift 0.35) "worn" :step)]
                              [(kf 0.0 0.0) (kf (on :lift 1.6) 0.0) (kf (on :lift 2.2) 0.8 :ease-in-out-sine)] )}})

    (shot :list
      {:title "The list"
       :until (done :t-for 0.8)
       :atmosphere atm-dorm
       :look :linocut
       :camera {:frame [(kf 0.0 {:size :wide :of :goals :heading 1 :elevation 1 :lens 39})
                        (kf 5.0 {:lens 33} :ease-in-out-sine)]}
       :props {:goals {:at [1.9 1.80 57.02]
                       :params {:more [(kf 0.0 0.0) (kf 0.8 0.0) (kf (on :t-for) 3.0)]}}}})

    (shot :room
      {:title "Small in the room"
       :until (done :t-stop 0.7)
       :atmosphere atm-dorm
       :camera {:frame [(kf 0.0 {:size :wide :of :him :heading 28 :elevation 18 :lens 43 :place [0.37 0.62] :when 0.0})
                        (kf 5.0 {:lens 46 :elevation 20 :when 0.0} :ease-in-out-sine)]}
       :actors {:him {:at :bed :yaw 22 :hide-joints packless
                      :pose (pose-keys [0.0 (chin-on-hands (mark :seat))]
                                       [(on :t-stop -0.2) (chin-on-hands (mark :seat))]
                                       [(on :t-stop 0.9) (face-in-hands (mark :seat))])}}
       :props {:face  (face-is "worn" [0.6 0.4])
               :clock {:at :nightstand :rot [0 22 0]}
               :goals {:at [1.9 1.80 57.02]}}})

    (shot :time
      {:title "The clock"
       :duration 1.8
       :atmosphere atm-dorm
       :camera {:frame [(kf 0.0 {:size :wide :of :clock :heading -8 :elevation 14 :lens 29})
                        (kf 1.8 {:size :full} :ease-in-quad)]}
       :props {:clock {:at :nightstand :rot [0 -6 0]
                       :params {:face [(kf 0.0 "8:51") (kf 0.55 "8:52" :step)]
                                :ring [(kf 0.0 0.0) (kf 0.55 0.7 :step) (kf 1.3 0.0 :step)]}}}})

    (shot :jolt
      {:title "Class!"
       :until (done :t-class 0.15)
       :atmosphere atm-dorm
       :camera {:frame [(kf 0.0 {:size :full :of :him :heading 20 :elevation 11 :lens 40})
                        (kf 0.75 {:size :full :when 1.1} :ease-out-quad)]
                :shake [(kf 0.0 0.0) (kf 0.25 0.035 :step) (kf 0.9 0.0)]}
       :actors {:him {:at [(kf 0.0 :bed) (kf 0.22 :bed) (kf 0.55 [-0.85 0.22 58.65] :ease-out-quad) (kf 0.75 [-0.8 0.0 58.7] :ease-in-quad)]
                      :yaw 18
                      :pose (pose-keys [0.0 (chin-on-hands (mark :seat))]
                                       [0.22 (merge (sit-on (mark :seat)) {:look (mark :nightstand)})]
                                       ;; off the floor: nothing to stand on yet
                                       [0.6 {:chest [3 0 0] :arm-left [-30 0 40] :arm-right [-30 0 -40]
                                             :leg-left [-24 0 4] :leg-right [-6 0 -4] :knee-left [40 0 0] :knee-right [22 0 0]}]
                                       [1.1 standing])}}
       :props {:face (face-is [(kf 0.0 "worn") (kf 0.2 "wide" :step)])}})

    ;; ── Out ────────────────────────────────────────────────────────────
    (shot :out
      {:title "Out the door"
       :until (on :landed 0.85)
       :atmosphere atm-walk
       :camera {:frame [(kf 0.0 {:size :wide :of :him :heading 31 :elevation 2 :lens 38})
                        (kf (on :at-board) {:size :full :heading 36 :elevation 7 :lens 36} :ease-in-out-sine)
                        (kf (on :landed 0.85) {:size :full :heading 36 :elevation 7 :lens 38} :ease-in-quad)]}
       :actors {:him {:travel :him :run true :stride 1.5 :bob-amp [(kf 0.0 0.07) (kf (on :at-board) 0.001 :step)]
                      :waddle-amp 0.001
                      :gait-amp [(kf 0.0 1.0) (kf (on :at-board) 1.0) (kf (on :drop) 0.0)]
                      :yaw [(kf 0.0 0) (kf (on :drop) 90 :step)]
                      :rot [(kf 0.0 [0 0 0]) (kf (on :drop) [0 0 0]) (kf (on :landed) [0 -68 0] :ease-out-quad)]
                      :pose (pose-keys [0.0 carry-pose] [(on :at-board) carry-pose] [(on :drop) stand-pose]
                                       [(on :drop 0.2) (merge ride-pose {:arm-left [-40 0 62] :arm-right [-40 0 -62]})]
                                       [(on :landed 0.5) ride-pose])}}
       :props {:face    (face-is [(kf 0.0 "wide") (kf (on :drop) "set" :step)])
               :door    {:at [-3 0.2 -5.0]
                         :params {:open [(kf 0.0 0.0) (kf 0.2 0.0) (kf 0.5 1.0 :ease-out-back) (kf 1.6 1.0) (kf 2.3 0.0 :ease-in-quad)]}}
               :carried {:attach {:actor :him :joint :elbow-right :offset [-0.10 -0.38 0.03] :rot [46 0 90]}
                         :opacity [(kf 0.0 1.0) (kf (on :drop -0.12) 0.0 :step)]}
               :board   {:travel :board :rot [0 90 0]
                         :opacity [(kf 0.0 0.0) (kf (on :drop -0.12) 1.0 :step)]}}})

    ;; ── The ride ───────────────────────────────────────────────────────
    (shot :chase
      {:title "Gotta make it"
       :until (done :t-make 0.6)
       :atmosphere atm-walk
       :camera {:follow :him
                :follow-lag 0.1
                :frame [(kf 0.0 {:size :full :of :him :heading 55 :elevation 2 :lens 40 :place [0.45 0.55]})
                        (kf 3.2 {:heading 48 :elevation 7 :lens 36} :ease-in-out-sine)]
                :handheld 0.015}
       :actors {:him {:travel :him :run true :yaw 90 :rot [0 -68 0] :pose :ride :gait-amp 0.0 :bob-amp 0.001 :waddle-amp 0.001}}
       :props {:face  (face-is "set" [0.5 0])
               :board {:travel :board :rot [0 90 0]}}})

    (shot :abreast
      {:title "Another"
       :until (done :t-line 0.5)
       :atmosphere atm-overcast-tight
       :camera {:follow :him
                :follow-lag 0.06
                :frame {:size :wide :of :him :heading -2 :elevation 2 :lens 35 :place [0.45 0.58]}}
       :actors {:him {:travel :him :run true :yaw 90 :rot [0 -68 0] :pose :ride :gait-amp 0.0 :bob-amp 0.001 :waddle-amp 0.001}}
       :props {:face  (face-is "worn" [0.7 0])
               :board {:travel :board :rot [0 90 0]}}})

    (shot :near
      {:title "Where"
       :until (done :t-where 0.7)
       :atmosphere atm-adrift
       ;; as he sees he is lost, the picture is cut down to a print
       :look {:is :linocut :amount [(kf 0.0 0.0) (kf 2.2 1.0 :ease-in-out-sine)]}
       :camera {:follow :him
                :follow-lag 0.02
                :frame [(kf 0.0 {:size :medium :of :him :heading 41 :elevation 4 :lens 29 :place [0.46 0.62]})
                        (kf 4.0 {:size :medium-close} :ease-in-out-sine)]
                :handheld 0.012}
       :actors {:him {:travel :him :run true :yaw 90 :rot [0 -68 0] :gait-amp 0.0 :bob-amp 0.001 :waddle-amp 0.001
                      :pose (pose-keys [0.0 ride-pose] [(on :t-where -0.2) ride-pose]
                                       ;; looks off to the side, at nothing much
                                       [(on :t-where 1.2) (merge ride-pose {:look (here [-0.9 2.15 2.9])})])}}
       :props {:face  (face-is [(kf 0.0 "set") (kf (on :t-where) "worn" :step)] [0.3 0])
               :board {:travel :board :rot [0 90 0]}}})

    (shot :above
      {:title "I don't know"
       :until (done :t-know 0.7)
       :atmosphere atm-adrift
       :look :linocut
       :camera {:follow :him
                :follow-lag 0.5
                :frame [(kf 0.0 {:size :wide :of :him :heading -41 :elevation 31 :lens 40 :place [0.36 0.56]})
                        (kf 5.0 {:size :extreme-wide :heading -39 :elevation 40} :ease-in-out-sine)]}
       :actors {:him {:travel :him :run true :yaw 90 :rot [0 -68 0] :pose :ride :gait-amp 0.0 :bob-amp 0.001 :waddle-amp 0.001}}
       :props {:face  (face-is "worn")
               :board {:travel :board :rot [0 90 0]}}})

    ;; ── Arriving ───────────────────────────────────────────────────────
    (shot :arrive
      {:title "Arrive"
       :until (on :picked 0.45)
       :atmosphere atm-overcast
       :camera {:frame [(kf 0.0 {:size :wide :of :him :heading -6 :elevation 3 :lens 39})
                        (kf (on :picked) {:heading -22 :place [0.52 0.62]} :ease-in-out-sine)]}
       :actors {:him {:travel :him :run true
                      :yaw [(kf 0.0 90) (kf (on :off) 90) (kf (on :picked) 180 :ease-in-out-sine)]
                      :rot [(kf 0.0 [0 -68 0]) (kf (on :hop-off) [0 -68 0]) (kf (on :off) [0 0 0] :ease-in-out-sine)]
                      :gait-amp 0.0 :bob-amp 0.001 :waddle-amp 0.001
                      :pose (pose-keys [0.0 ride-pose] [(on :stopped) ride-pose]
                                       [(on :hop-off 0.2) (merge ride-pose {:arm-left [-30 0 66] :arm-right [-30 0 -66]})]
                                       [(on :off) (merge stand-pose {:leg-left [-20 0 0] :knee-left [30 0 0] :chest [20 0 0]})]
                                       [(on :off 0.35) (merge carry-pose {:chest [50 0 0] :arm-right [-40 0 -10]})]
                                       [(on :picked 0.1) carry-pose])}}
       :props {:face    (face-is "set" [0 0.2])
               :board   {:travel :board :rot [0 90 0]
                         :opacity [(kf 0.0 1.0) (kf (on :off 0.45) 0.0 :step)]}
               :carried {:attach {:actor :him :joint :elbow-right :offset [-0.10 -0.38 0.03] :rot [46 0 90]}
                         :opacity [(kf 0.0 0.0) (kf (on :off 0.45) 1.0 :step)]}}})

    (shot :climb
      {:title "Up the steps"
       :until (on :top 1.1)
       :atmosphere atm-overcast
       :camera {:frame [(kf 0.0 {:size :wide :of :him :heading 11 :elevation -5 :lens 40 :place [0.5 0.66]})
                        (kf (on :top 1.1) {:heading 4} :ease-in-out-sine)]}
       :actors {:him {:travel :him :run true :yaw 180 :stride 1.25 :bob-amp 0.06 :waddle-amp 2.0
                      :pose (pose-keys [0.0 carry-pose] [(on :top -0.2) carry-pose]
                                       [(on :top 0.5) (merge carry-pose {:head [16 0 0] :chest [8 0 0]})])}}
       :props {:face    (face-is "worn")
               :carried {:attach {:actor :him :joint :elbow-right :offset [-0.10 -0.38 0.03] :rot [46 0 90]}}}})]})
`;
