/**
 * "The Listener", after the story of that name: a village with a box in its
 * square that says two words, which only one boy can tell apart. The whole film
 * is cut as a linocut print, in one ink on paper, and so the two lights on the
 * box are not told apart by colour but by shape: a round one and a square one.
 *
 * Every shot carries its own line of the story as a caption, and a narrator
 * reads it, so a shot lasts as long as that takes (tools/retime-listener.mjs
 * sizes them). Its sound is one mastered track, built by
 * tools/build-listener-audio.mjs from the narration, a score and the sounds
 * kept in audio-src/listener/.
 */
export const LISTENER_SCENE_SCL = `
(ns listener.movie (:require [film :refer :all] [listener.cast :refer :all]))

;; ── Drawn things ─────────────────────────────────────────────────────────

(def ink "#241a1c")
(def bone "#f2ead8")

(defn eyes-at [cx mood lx]
  (cond
    (or (= mood "closed") (= mood "listen") (= mood "sing"))
      [(d-path (str "M" (- cx 30) " 168 Q" cx " 194 " (+ cx 30) " 168") {:stroke ink :width 9 :cap :round})]
    (= mood "smile")
      [(d-path (str "M" (- cx 30) " 178 Q" cx " 150 " (+ cx 30) " 178") {:stroke ink :width 9 :cap :round})]
    (= mood "wide")
      [(d-ellipse cx 168 30 34 {:fill bone :stroke ink :width 6})
       (d-ellipse (+ cx (* lx 10)) 168 14 17 {:fill ink})]
    (= mood "worn")
      [(d-path (str "M" (- cx 30) " 160 L" (+ cx 30) " 160 Q" cx " 198 " (- cx 30) " 160 Z") {:fill bone :stroke ink :width 5})
       (d-ellipse (+ cx (* lx 8)) 172 10 11 {:fill ink})]
    :else
      [(d-ellipse (+ cx (* lx 12)) 170 13 17 {:fill ink})]))

(defn mouth-for [mood]
  (cond
    (= mood "smile") [(d-path "M184 294 Q220 326 256 294" {:stroke ink :width 8 :cap :round})]
    (= mood "sing")  [(d-ellipse 220 304 20 25 {:fill ink})]
    (= mood "talk")  [(d-ellipse 220 304 24 17 {:fill ink})]
    (= mood "wide")  [(d-ellipse 220 306 22 28 {:fill ink})]
    (= mood "worn")  [(d-path "M188 308 Q220 290 252 308" {:stroke ink :width 8 :cap :round})]
    (= mood "listen") [(d-path "M196 302 Q220 308 244 302" {:stroke ink :width 7 :cap :round})]
    :else            [(d-path "M192 302 Q220 308 248 302" {:stroke ink :width 8 :cap :round})]))

;; A face worn on the head. :kind man/woman/old/child/scholar/elder, :mood, :look-x
(defn person-face [p]
  (let [kind (get p :kind "man")
        mood (get p :mood "calm")
        lx (get p :look-x 0.0)
        blinking (< (mod (+ (get p :time) 0.9) 4.3) 0.12)
        shown (if (and blinking (= mood "calm")) "closed" mood)
        sad (or (= mood "worn") (= mood "listen"))
        inner (if sad 112 124)
        outer (if sad 128 120)]
    (face [0.44 0.38] [440 380] {}
      ;; a patch of bare paper to be drawn on, so a face is clear even in shadow
      (d-rect 14 30 412 330 {:fill "#f4e8d0" :radius 80})
      (eyes-at 125 shown lx)
      (eyes-at 315 shown lx)
      ;; brows
      (d-path (str "M80 " outer " L168 " inner) {:stroke ink :width (if (= kind "old") 9 13) :cap :round :alpha (if (or (= kind "old") (= kind "elder")) 0.55 1.0)})
      (d-path (str "M360 " outer " L272 " inner) {:stroke ink :width (if (= kind "old") 9 13) :cap :round :alpha (if (or (= kind "old") (= kind "elder")) 0.55 1.0)})
      ;; the nose
      (d-path "M222 198 Q236 236 214 246" {:stroke ink :width 6 :cap :round :alpha 0.8})
      (mouth-for shown)
      ;; years
      (when (or (= kind "old") (= kind "elder"))
        [(d-path "M58 168 L84 178 M60 196 L86 192 M382 168 L356 178 M380 196 L354 192" {:stroke ink :width 5 :cap :round :alpha 0.7})
         (d-path "M170 70 Q220 60 270 70 M180 92 Q220 84 260 92" {:stroke ink :width 4 :cap :round :alpha 0.5})])
      (when (= kind "elder")
        (d-path "M196 340 Q220 372 244 340" {:stroke ink :width 8 :cap :round :alpha 0.8}))
      (when (= kind "woman")
        [(d-path "M92 150 L80 138 M110 142 L104 126 M348 150 L360 138 M330 142 L336 126" {:stroke ink :width 5 :cap :round})])
      (when (= kind "scholar")
        [(d-ellipse 125 170 44 44 {:stroke ink :width 5})
         (d-ellipse 315 170 44 44 {:stroke ink :width 5})
         (d-path "M168 164 L272 164" {:stroke ink :width 5})
         (d-path "M176 284 Q198 270 220 286 Q242 270 264 284" {:stroke ink :width 12 :cap :round})]))))

;; The box. :says 0..1 how hard it is speaking, :lit "none"/"green"/"red",
;; :dead 1 once its lights have gone, :broken 1 when it has stopped.
;; The green light is a round one, the red a square one on its corner.
(defn chest [p]
  (let [t (get p :time)
        says (get p :says 0.0)
        lit (get p :lit "none")
        dead (> (get p :dead 0.0) 0.5)
        broken (> (get p :broken 0.0) 0.5)
        shake (* says (sin (* t 74)) 0.005)
        green (= lit "green")
        red (= lit "red")
        glass (fn [cx] (if dead "#2a2124" "#352b2e"))]
    (pgroup {:at [shake 0 0] :rot [0 0 (* shake 30)]}
      (pbox [0.72 0.40 0.48] {:at [0 0.20 0] :color (rgb "#3a2a28") :rim 0.3 :outline 0.9})
      (pbox [0.76 0.09 0.52] {:at [0 (if broken 0.46 0.445) 0] :rot [0 0 (if broken 7 0)] :color (rgb "#46322f") :rim 0.3 :outline 0.9})
      (for [x [-0.35 0.35]]
        (pbox [0.05 0.42 0.50] {:at [x 0.21 0] :color (rgb "#d8c590") :metallic 0.4 :outline 0.6}))
      (pbox [0.09 0.12 0.05] {:at [0 0.40 0.255] :color (rgb "#d8c590") :metallic 0.4 :outline 0.5})
      (face [0.50 0.20] [500 200] {:at [0 0.20 0.246]}
        (d-rect 0 0 500 200 {:fill "#1f1719" :radius 14})
        ;; the round window, left
        (d-ellipse 140 100 56 56 {:fill (if green bone (glass 0)) :stroke (if dead "#7c716c" "#a69a8c") :width 6})
        ;; the square one, right, set on its corner
        (d-poly [[360 36] [424 100] [360 164] [296 100]] {:fill (if red bone (glass 0)) :stroke (if dead "#7c716c" "#a69a8c") :width 6 :close true})
        (when green (d-path "M140 22 L140 6 M60 100 L40 100 M220 100 L240 100 M82 42 L70 30 M198 42 L210 30 M82 158 L70 170 M198 158 L210 170" {:stroke bone :width 7 :cap :round}))
        (when red (d-path "M360 20 L360 4 M276 100 L256 100 M444 100 L464 100 M300 40 L288 28 M420 40 L432 28 M300 160 L288 172 M420 160 L432 172" {:stroke bone :width 7 :cap :round}))
        (when dead (d-path "M120 14 L156 94 L128 186" {:stroke "#8d817b" :width 4 :cap :round :alpha 0.6}))))))

;; Rings going out from the box along the ground as it speaks. :p 0..1, :reach metres
(defn ripples [p]
  (let [u (get p :p 0.0)
        reach (get p :reach 3.0)
        side (* reach 2.2)]
    (face [side side] [1000 1000] {:rot [-90 0 0] :depth-write false :order 4 :anisotropy 1}
      (for [k (range 3)
            :let [v (- u (* k 0.17))]
            :when (and (> v 0.01) (< v 1.0))]
        (d-circle 500 500 (* v 470) {:stroke ink :width (* 14 (- 1.0 v)) :alpha (* 0.9 (- 1.0 v))})))))

;; A pair of straw sandals set down.
(defn sandals [p]
  (pgroup {}
    (for [x [-0.07 0.07]
          :let [r (if (< x 0) 12 -8)]]
      (pgroup {:at [x 0.015 0] :rot [0 r 0]}
        (pbox [0.09 0.03 0.24] {:color (rgb "#c8ad74") :outline 0.6})
        (pbox [0.09 0.02 0.03] {:at [0 0.025 0.03] :color (rgb "#5a4636") :outline 0.4})))))

;; What was drawn in the dirt: two shapes, and beside them a horse. :shapes 0..1, :horse 0..1
(defn dirt-drawing [p]
  (let [a (get p :shapes 0.0)
        b (get p :horse 0.0)
        dirt "#4a3a2c"]
    (face [1.6 1.0] [800 500] {:rot [-90 0 0] :depth-write false :order 4 :anisotropy 1}
      ;; the first word: a round shape
      (when (> a 0.02)
        (d-path "M130 250 C130 170 250 170 250 250 C250 330 130 330 130 250 Z" {:stroke dirt :width 14 :cap :round :dash [(* a 700) 2000]}))
      ;; the second: a square on its corner
      (when (> a 0.5)
        (d-path "M400 160 L470 250 L400 340 L330 250 Z" {:stroke dirt :width 14 :cap :round :dash [(* (- a 0.5) 2 700) 2000]}))
      ;; a horse, a child's: body, neck, head, four legs, tail
      (when (> b 0.02)
        (d-path "M560 270 L660 270 L690 190 L720 175 L740 200 L715 210 L695 280 M565 270 L555 350 M600 270 L598 350 M640 270 L645 350 M660 270 L690 350 M560 265 L530 230"
                {:stroke dirt :width 11 :cap :round :dash [(* b 1500) 3000]})))))

;; A stretch of stream running right to left, with a stone in it. :stone2 0..1 is a second stone, downstream.
(defn stream-lines [p]
  (let [t (get p :time)
        second (get p :stone2 0.0)]
    (face [26 8] [1300 400] {:rot [-90 0 0] :depth-write false :order 4 :anisotropy 1}
      (for [j (range 12)
            :let [y0 (+ 22 (* j 32))
                  d (- y0 200)
                  ;; the water leans away from the stone
                  lean (fn [x c w amt] (* (sign d) amt (max 0 (- 1 (/ (* d d) 9000))) (max 0 (- 1 (/ (* (- x c) (- x c)) (* w w))))))]]
        (d-path
          (str "M0 " y0
               (apply str
                 (for [i (range 1 33)
                       :let [x (* i 40.6)
                             y (+ y0 (* (sin (+ (/ x 62) (* t 1.6) (* j 1.7))) 5)
                                  (lean x 560 220 62)
                                  (* second (lean x 940 200 56)))]]
                   (str " L" x " " y))))
          {:stroke ink :width 7 :cap :round :alpha 0.95})))))

;; A stone, to come up out of the water. :opacity from the prop track
(defn second-stone [p]
  (psphere {:r 0.5 :scale [1.1 0.7 0.9] :at [0 0.1 0] :color (rgb "#4a4640") :outline 0.9}))

;; A besom, held by the end; hangs along -Y from the grip.
(defn besom [p]
  (pgroup {}
    (pcyl {:r 0.016 :rt 0.016 :h 1.30 :sides 6 :at [0 -1.0 0] :color (rgb "#b69a64") :outline 0.5})
    (pcone {:r 0.14 :h 0.42 :sides 10 :at [0 -1.34 0] :rot [180 0 0] :color (rgb "#a8905c") :outline 0.7})))

;; Kindling, tied up in a bundle.
(defn kindling [p]
  (pgroup {}
    (for [i (range 7)
          :let [a (* i 0.9)]]
      (pcyl {:r 0.025 :rt 0.025 :h 0.9 :sides 6 :at [(* 0.045 (cos a)) 0 (* 0.045 (sin a))] :rot [90 0 (* (- i 3) 2)] :color (rgb "#6e5740") :outline 0.5}))
    (pcyl {:r 0.075 :rt 0.075 :h 0.05 :sides 10 :rot [90 0 0] :color (rgb "#b9a06a") :outline 0.5})))

(defn plum-fruit [p]
  (pgroup {}
    (psphere {:r 0.055 :color (rgb "#4b3b56") :outline 0.7})
    (pcone {:r 0.012 :h 0.05 :sides 5 :at [0 0.05 0] :color (rgb "#4a3a2a") :outline 0.3})))

(defn teacup [p]
  (pgroup {}
    (pcyl {:r 0.09 :rt 0.11 :h 0.02 :sides 14 :color (rgb "#d8d0bc") :outline 0.5})
    (pcyl {:r 0.045 :rt 0.065 :h 0.07 :sides 14 :at [0 0.02 0] :color (rgb "#e8e0cc") :outline 0.6})))

;; ── Light ────────────────────────────────────────────────────────────────

(def atm-dawn
  {:sky-top (rgb "#a9a49a") :sky-bottom (rgb "#f2e2bf") :sun-glow 0.5 :sun-color (rgb "#fff1cf") :sun-pos [-30.0 6.0 -40.0]
   :key-dir [0.75 0.40 0.45] :light-tint (rgb "#fff0cf") :shade-tint (rgb "#d2c6c4") :ambient-lift 0.12
   :fog-color (rgb "#ecdcb9") :fog-near 40.0 :fog-far 200.0 :fog-strength 0.6 :shadow-opacity 0.24})

(def atm-day
  {:sky-top (rgb "#bcc3c4") :sky-bottom (rgb "#f4ead2") :sun-glow 0.0
   :key-dir [0.5 0.72 0.45] :light-tint (rgb "#fff5de") :shade-tint (rgb "#d2c9c6") :ambient-lift 0.14
   :fog-color (rgb "#efe3c5") :fog-near 40.0 :fog-far 200.0 :fog-strength 0.55 :shadow-opacity 0.24})

(def atm-dusk
  {:sky-top (rgb "#58556e") :sky-bottom (rgb "#e7bb94") :sun-glow 0.0
   :key-dir [0.6 0.42 0.5] :light-tint (rgb "#ffdcb0") :shade-tint (rgb "#aea5b8") :ambient-lift 0.10
   :fog-color (rgb "#dcb89a") :fog-near 36.0 :fog-far 180.0 :fog-strength 0.55 :shadow-opacity 0.28})

(def atm-night
  {:sky-top (rgb "#12131f") :sky-bottom (rgb "#2d3047") :sun-glow 0.5 :sun-color (rgb "#f0ecda") :sun-pos [-18.0 34.0 -40.0]
   :key-dir [0.35 0.6 0.55] :light-tint (rgb "#d6def2") :shade-tint (rgb "#7f86ac") :ambient-lift 0.10
   :fog-color (rgb "#2f3350") :fog-near 30.0 :fog-far 140.0 :fog-strength 0.45 :shadow-opacity 0.30})

;; ── Places ───────────────────────────────────────────────────────────────

(def stone-top [0 0.72 0])

;; Where the face goes on a head.
(defn face-on [who kind mood]
  {:attach {:actor who :joint :head :offset [0 0.315 0.222]}
   :params {:kind kind :mood mood :look-x 0.0}})


;; The box saying its words: [[seconds "green"] ...]. The voice comes first, a
;; light answers half a second after, and the rings go out with the voice.
(defn voice [words]
  {:says (vec (concat [(kf 0.0 0.0)]
                      (mapcat (fn [w] [(kf (nth w 0) 0.0) (kf (+ (nth w 0) 0.06) 1.0) (kf (+ (nth w 0) 1.2) 0.0)]) words)))
   :lit (vec (concat [(kf 0.0 "none")]
                     (mapcat (fn [w] [(kf (+ (nth w 0) 0.55) (nth w 1) :step) (kf (+ (nth w 0) 1.6) "none" :step)]) words)))
   :p (vec (concat [(kf 0.0 0.0)]
                   (mapcat (fn [w] [(kf (nth w 0) 0.0 :step) (kf (+ (nth w 0) 2.0) 1.0)]) words)))})

;; The same, with no lights.
(defn voice-only [words]
  (dissoc (voice words) :lit))

(defn word-sound [kind] (if (= kind "green") :sound/word-green :sound/word-red))

;; ways of sitting a smaller person, whose feet don't reach the ground
(defn sit-child [seat]
  {:pin {:seat seat} :chest [8 0 0] :head [4 0 0]
   :leg-left [-84 0 0] :leg-right [-84 0 0] :knee-left [84 0 0] :knee-right [84 0 0]
   :arm-left [0 0 8] :arm-right [0 0 -8]})

(def seat-a (mark :veranda-a))
(def seat-b (mark :veranda-b))
(def seat-c (mark :veranda-c))

;; ── The film ─────────────────────────────────────────────────────────────

(defscene :scene/the-listener
  {:name "The Listener"
   :world :world/listener-village
   :fps 24
   :aspect [16 9]
   :audio-track "./audio/listener-soundtrack.m4a"
   :fade-in 1.6
   :fade-out 2.6
   :fade-color (rgb "#d6bf93")
   :vignette 0.0
   :look {:is :linocut :frame 1.0 :paper (rgb "#d6bf93") :ink (rgb "#1e1a24")}

   :marks
   {:veranda-a [-7.15 0.62 -0.9]
    :veranda-b [-7.15 0.62 0.3]
    :veranda-c [-7.15 0.62 1.5]
    :stone [0 0.72 0]
    :basin [-9.6 0.5 3.6]}

   :journeys
   {:boy-away {:from [2.6 0 1.6] :start (on :eleven 0.2) :legs [(go [16 0 -5] 1.9)]}
    :kindling {:from [10 0 5.2] :start (on :dark 0.0) :legs [(go [3.2 0 1.8] 1.5 {:beat :stops})]}
    :old-in   {:from [-4.5 0 4.0] :start (on :broke 0.2) :legs [(go [1.1 0 0.9] 1.0 {:beat :there})]}}

   :cast
   {:haru       {:being :being/haru :res 46}
    :haru-old   {:being :being/haru-old :res 46}
    :boy-haru   {:being :being/haru-child :scale 0.58 :res 46}
    :mother     {:being :being/mother :res 46}
    :grandfather {:being :being/grandfather :res 46}
    :father     {:being :being/father :res 46}
    :sister     {:being :being/sister :scale 0.62 :res 46}
    :shizu      {:being :being/shizu :res 46}
    :shizu-old  {:being :being/shizu-old :res 46}
    :scholar    {:being :being/scholar :res 46}
    :neighbour  {:being :being/neighbour :res 46}
    :villager   {:being :being/villager :res 46}
    :villager-b {:being :being/villager-b :res 46}
    :son        {:being :being/boy :scale 0.6 :res 46}}

   :props
   {:box        {:draw chest :params {:says 0.0 :lit "none" :dead 0.0 :broken 0.0}}
    :ripples    {:draw ripples :params {:p 0.0 :reach 3.0}}
    :sandals    {:draw sandals}
    :drawing    {:draw dirt-drawing :params {:shapes 0.0 :horse 0.0}}
    :stream     {:draw stream-lines :params {:stone2 0.0}}
    :stone2     {:draw second-stone}
    :broom      {:draw besom}
    :bundle     {:draw kindling}
    :plum       {:draw plum-fruit}
    :tea        {:draw teacup}
    :f-haru     {:draw person-face :params {:kind "man" :mood "calm"}}
    :f-haru-old {:draw person-face :params {:kind "old" :mood "calm"}}
    :f-boy      {:draw person-face :params {:kind "man" :mood "calm"}}
    :f-mother   {:draw person-face :params {:kind "woman" :mood "calm"}}
    :f-grand    {:draw person-face :params {:kind "elder" :mood "calm"}}
    :f-father   {:draw person-face :params {:kind "man" :mood "calm"}}
    :f-sister   {:draw person-face :params {:kind "woman" :mood "calm"}}
    :f-shizu    {:draw person-face :params {:kind "woman" :mood "calm"}}
    :f-shizu-old {:draw person-face :params {:kind "old" :mood "calm"}}
    :f-scholar  {:draw person-face :params {:kind "scholar" :mood "calm"}}
    :f-neighbour {:draw person-face :params {:kind "man" :mood "calm"}}
    :f-villager {:draw person-face :params {:kind "man" :mood "calm"}}
    :f-villager-b {:draw person-face :params {:kind "woman" :mood "calm"}}
    :f-son      {:draw person-face :params {:kind "man" :mood "calm"}}}

   :cues
   (vec (concat
     [{:at (on :title 0.6) :sound :sound/wind :gain 0.8}
      {:at (on :words 0.6) :sound :sound/word-green}
      {:at (on :words 3.3) :sound :sound/word-red}
      {:at (on :hear 1.4) :sound :sound/word-green :gain 0.5}
      {:at (on :green 1.2) :sound :sound/word-green :gain 0.5}
      {:at (on :beetle 1.0) :sound :sound/word-red}
      {:at (on :evening 0.8) :sound :sound/pluck :pitch 1.0}
      {:at (on :evening 1.5) :sound :sound/pluck :pitch 1.335}
      {:at (on :evening 2.2) :sound :sound/pluck :pitch 1.5}
      {:at (on :evening 3.2) :sound :sound/pluck :pitch 1.335}
      {:at (on :evening 4.0) :sound :sound/pluck :pitch 1.122}
      {:at (on :evening 5.0) :sound :sound/pluck :pitch 1.0}
      {:at (on :know 1.2) :sound :sound/word-red :gain 0.6}
      {:at (on :light 0.2) :sound :sound/word-red}
      {:at (on :scholar 2.6) :sound :sound/word-green :gain 0.8}
      {:at (on :eye 1.0) :sound :sound/word-green}
      {:at (on :stops 0.6) :sound :sound/word-red}
      {:at (on :panel 0.8) :sound :sound/word-green}
      {:at (on :panel 2.8) :sound :sound/word-red}
      {:at (on :neighbour 2.0) :sound :sound/word-red :gain 0.8}
      {:at (on :sweep 1.5) :sound :sound/word-red :gain 0.5}
      {:at (on :weight 1.0) :sound :sound/word-green}
      {:at (on :weight 4.0) :sound :sound/word-red}
      {:at (on :stream 0.5) :sound :sound/water :gain 0.9}
      {:at (on :weather 1.5) :sound :sound/word-green :gain 0.55}
      {:at (on :weather 4.6) :sound :sound/word-red :gain 0.55}
      {:at (on :faith 0.2) :sound :sound/hollow :gain 0.8}
      {:at (on :broke 0.3) :sound :sound/wind :gain 0.6}
      {:at (on :broke 2.0) :sound :sound/snap :gain 0.0}
      {:at (on :veranda-end 0.4) :sound :sound/wind :gain 0.9}
      {:at (on :tea 0.2) :sound :sound/wind :gain 0.5}]
     (for [i (range 9)]
       {:at (on :sweep (* i 0.75)) :sound :sound/sweep :gain 0.7})))

   :shots
   [;; ── The box ────────────────────────────────────────────────────────
    (shot :title
      {:title "The Listener"
       :duration 4.4
       :atmosphere atm-dawn
       :caption {:text "The Listener" :in 0.8 :out 0.8}
       :camera {:frame [(kf 0.0 {:size :extreme-wide :of {:at [0 0.8 0] :size [4 1.5 4]} :heading 20 :elevation 7 :lens 34})
                        (kf 4.4 {:size :wide :heading 28} :ease-in-out-sine)]}
       :props {:box {:at stone-top}
               :sandals {:at [-0.5 0.72 0.4]}}})

    (shot :gift
      {:title "A gift"
       :duration 8.2
       :atmosphere atm-dawn
       :caption "The box came to the village the year before Haru was born, a gift from a monk, and no one owed it anything."
       :camera {:frame [(kf 0.0 {:size :wide :of {:at [0 0.9 0] :size [2 1.2 2]} :heading 25 :elevation 10 :lens 30})
                        (kf 8.2 {:heading 48 :elevation 14} :ease-in-out-sine)]}
       :props {:box {:at stone-top}
               :sandals {:at [-0.45 0.72 0.42]}}})

    (shot :words
      {:title "Two words"
       :duration 8.1
       :atmosphere atm-dawn
       :caption "It spoke two words and flashed two lights, to no one who could tell the one from the other."
       :camera {:frame [(kf 0.0 {:size :medium :of {:at [0 0.85 0] :size [2.4 1.3 2.4]} :heading 12 :elevation 8 :lens 30})
                        (kf 8.1 {:heading 22 :elevation 10 :lens 27} :ease-in-out-sine)]}
       :props {:box {:at stone-top :params (voice [[0.6 "green"] [3.4 "red"]])}
               :ripples {:at [0 0.73 0] :params {:p (:p (voice [[0.6 "green"] [3.4 "red"]])) :reach 2.4}}}})

    ;; ── A child ────────────────────────────────────────────────────────
    (shot :hear
      {:title "Weather"
       :duration 9.5
       :atmosphere atm-day
       :caption "He learned its voice the way other children learn the voice of a stream: as weather, as the grammar of a place."
       :camera {:frame [(kf 0.0 {:size :wide :of [:mother :boy-haru] :heading 78 :elevation 4 :lens 34 :place [0.36 0.42]})
                        (kf 9.5 {:size :medium :heading 70} :ease-in-out-sine)]}
       :actors {:mother {:at [-7.15 0 0.3] :yaw 90 :pose (sit-still seat-b)}
                :boy-haru {:at [-7.15 0 -0.5] :yaw 90 :pose (sit-child seat-a)}}
       :props {:f-mother (face-on :mother "woman" "smile")
               :f-boy (face-on :boy-haru "man" "listen")}})

    (shot :green
      {:title "The green one"
       :duration 8.0
       :atmosphere atm-day
       :caption "When he was four he told his mother that the box had said the green one. She did not know what he meant."
       :camera {:frame [(kf 0.0 {:size :medium :of [:mother :boy-haru] :heading 82 :elevation 5 :lens 30 :place [0.5 0.40]})
                        (kf 8.0 {:size :medium-close :heading 76} :ease-in-out-sine)]}
       :actors {:mother {:at [-7.15 0 0.3] :yaw 90
                         :pose (pose-keys [0.0 (sit-still seat-b)]
                                          [1.8 (sit-still seat-b)]
                                          [2.6 (merge (sit-still seat-b) {:look (of :boy-haru :face)})])}
                :boy-haru {:at [-7.15 0 -0.5] :yaw 90
                           :pose (pose-keys [0.0 (sit-child seat-a)]
                                            [1.0 (merge (sit-child seat-a) {:arm-right [-95 0 -12] :elbow-right [-8 0 0]})])}}
       :props {:f-mother (face-on :mother "woman" [(kf 0.0 "calm") (kf 2.8 "worn" :step)])
               :f-boy (face-on :boy-haru "man" [(kf 0.0 "listen") (kf 1.0 "calm" :step)])}})

    (shot :plum
      {:title "A plum"
       :duration 11.6
       :atmosphere atm-day
       :caption "When he was five he told his grandfather the next light would be red, and it was. His grandfather laughed, pinched his ear, and gave him a plum."
       :camera {:frame [(kf 0.0 {:size :medium :of [:grandfather :boy-haru] :heading 88 :elevation 4 :lens 30 :place [0.5 0.40]})
                        (kf 11.6 {:size :medium-close :heading 80} :ease-in-out-sine)]}
       :actors {:boy-haru {:at [-4.6 0 -0.35] :yaw 0 :pose :stand}
                :grandfather {:at [-4.6 0 0.40] :yaw 180
                              :pose (pose-keys [0.0 (merge standing {:chest [4 0 0]})]
                                               [1.4 (merge standing {:chest [4 0 0]})]
                                               [2.4 (merge standing {:chest [32 0 0] :hand-right (reach (of :boy-haru :head [0.25 0.30 0.0]) {:elbow (here [-0.6 1.1 0.3])}) :arm-left [-40 0 -30] :elbow-left [-60 0 0]})]
                                               [4.2 (merge standing {:chest [32 0 0] :hand-right (reach (of :boy-haru :head [0.25 0.30 0.0]) {:elbow (here [-0.6 1.1 0.3])}) :arm-left [-40 0 -30] :elbow-left [-60 0 0]})]
                                               [5.0 (merge standing {:chest [14 0 0] :arm-left [-55 0 -22] :elbow-left [-40 0 0]})])}}
       :props {:f-grand (face-on :grandfather "elder" [(kf 0.0 "calm") (kf 1.8 "smile" :step)])
               :f-boy (face-on :boy-haru "man" [(kf 0.0 "calm") (kf 2.6 "wide" :step) (kf 4.6 "smile" :step)])
               :plum {:attach {:actor :grandfather :joint :elbow-left :offset [0 -0.42 0.05]}
                      :opacity [(kf 0.0 0.0) (kf 4.4 0.0) (kf 4.5 1.0 :step)]}}})

    (shot :seven
      {:title "Seven"
       :duration 10.7
       :atmosphere atm-day
       :caption "By seven he understood that no one else could hear what he heard. He drew the two words in the dirt, and his sister drew a horse beside them."
       :camera {:frame [(kf 0.0 {:size :medium :of {:at [-4.2 0.1 2.2] :size [1.8 0.6 1.2] :place [0.5 0.40]} :heading 20 :elevation 38 :lens 32})
                        (kf 10.7 {:size :medium-close :heading 12 :elevation 48} :ease-in-out-sine)]}
       :actors {:boy-haru {:at [-4.7 0 2.0] :yaw 90
                           :pose {:pin {:seat [-4.9 0.20 2.0]} :chest [40 0 0] :head [-8 0 0]
                                  :foot-left (reach (ground (here [0.2 0 0.45])) {:knee (here [0.25 0.6 1.0])})
                                  :foot-right (reach (ground (here [-0.2 0 0.45])) {:knee (here [-0.25 0.6 1.0])})
                                  :hand-right (reach (ground (here [-0.15 0 0.55])) {:elbow (here [-0.5 0.5 0.4])})
                                  :hand-left (reach (my :leg-left [0 -0.35 0.15]) {:elbow (here [0.6 0.6 0.2])})}}
                :sister {:at [-3.3 0 2.0] :yaw -90
                         :pose {:pin {:seat [-3.1 0.20 2.0]} :chest [40 0 0] :head [-8 0 0]
                                :foot-left (reach (ground (here [0.2 0 0.45])) {:knee (here [0.25 0.6 1.0])})
                                :foot-right (reach (ground (here [-0.2 0 0.45])) {:knee (here [-0.25 0.6 1.0])})
                                :hand-right (reach (ground (here [-0.15 0 0.55])) {:elbow (here [-0.5 0.5 0.4])})
                                :hand-left (reach (my :leg-left [0 -0.35 0.15]) {:elbow (here [0.6 0.6 0.2])})}}}
       :props {:drawing {:at [-4.0 0.08 2.55]
                         :params {:shapes [(kf 0.0 0.0) (kf 0.8 0.0) (kf 3.4 1.0)]
                                  :horse [(kf 0.0 0.0) (kf 3.8 0.0) (kf 6.2 1.0)]}}
               :f-boy (face-on :boy-haru "man" "calm")
               :f-sister (face-on :sister "woman" [(kf 0.0 "calm") (kf 3.8 "smile" :step)])}})

    (shot :beetle
      {:title "That one"
       :duration 12.5
       :atmosphere atm-day
       :caption "He took his father by the hand to the square, and said, that one, that one, and his father nodded the way one nods at a child who has found a beetle."
       :camera {:frame [(kf 0.0 {:size :wide :of [:father :boy-haru :box] :heading -78 :elevation 6 :lens 34 :place [0.5 0.40]})
                        (kf 12.5 {:size :medium :heading -68} :ease-in-out-sine)]}
       :actors {:father {:at [2.3 0 0.9] :yaw -112
                         :pose (pose-keys [0.0 (merge standing {:arm-left [-28 0 12] :elbow-left [-30 0 0]})]
                                          [2.0 (merge standing {:head [10 0 0] :arm-left [-28 0 12] :elbow-left [-30 0 0]})]
                                          [2.6 (merge standing {:head [-4 0 0] :arm-left [-28 0 12] :elbow-left [-30 0 0]})]
                                          [3.2 (merge standing {:head [10 0 0] :arm-left [-28 0 12] :elbow-left [-30 0 0]})])}
                :boy-haru {:at [1.65 0 0.65] :yaw -112
                           :pose (pose-keys [0.0 (merge standing {:arm-left [0 0 8] :arm-right [-5 0 -22] :elbow-right [-16 0 0]})]
                                            [1.4 (merge standing {:arm-left [-110 0 -5] :elbow-left [-6 0 0] :arm-right [-5 0 -22] :elbow-right [-16 0 0]})])}}
       :props {:box {:at stone-top :params (voice [[1.0 "red"]])}
               :f-father (face-on :father "man" [(kf 0.0 "calm") (kf 2.0 "smile" :step)])
               :f-boy (face-on :boy-haru "man" [(kf 0.0 "calm") (kf 1.4 "wide" :step)])}})

    (shot :eleven
      {:title "Eleven"
       :duration 10.6
       :atmosphere atm-day
       :caption "He stopped trying by eleven. Not with bitterness, but with the quiet decision a person makes when a certain door will never open."
       :camera {:frame [(kf 0.0 {:size :wide :of :boy-haru :heading -100 :elevation 10 :lens 34 :place [0.4 0.42]})
                        (kf 10.6 {:size :extreme-wide :heading -108 :elevation 12} :ease-in-out-sine)]
                :follow :boy-haru :follow-lag 0.5}
       :actors {:boy-haru {:travel :boy-away :run true :stride 1.1 :bob-amp 0.03 :waddle-amp 1.0}}
       :props {:box {:at stone-top}
               :f-boy (face-on :boy-haru "man" "calm")}})

    ;; ── A life ─────────────────────────────────────────────────────────
    (shot :evening
      {:title "Evening"
       :duration 12.2
       :atmosphere atm-dusk
       :caption "He grew. He married Shizu, who was kind and who sang in the evenings, and he worked the rice, and in the square the box went on."
       :camera {:frame [(kf 0.0 {:size :medium :of [:haru :shizu] :heading 76 :elevation 3 :lens 32 :place [0.5 0.40]})
                        (kf 12.2 {:size :medium-close :heading 68} :ease-in-out-sine)]}
       :actors {:haru {:at [-7.15 0 -0.5] :yaw 90 :pose (sit-still seat-a)}
                :shizu {:at [-7.15 0 0.7] :yaw 90 :pose (sit-still seat-b)}}
       :props {:f-haru (face-on :haru "man" [(kf 0.0 "calm") (kf 2.0 "smile" :step)])
               :f-shizu (face-on :shizu "woman" [(kf 0.0 "sing") (kf 0.7 "calm" :step) (kf 1.3 "sing" :step) (kf 2.0 "calm" :step) (kf 3.0 "sing" :step) (kf 4.0 "calm" :step) (kf 4.8 "sing" :step) (kf 5.8 "calm" :step)])}})

    (shot :know
      {:title "Knowing"
       :duration 13.3
       :atmosphere atm-day
       :caption "Fitting a beam, or rinsing his hands in the stone basin, he would hear it speak from across the village, and know, without looking, which light was about to come on."
       :camera {:frame [(kf 0.0 {:size :medium :of :haru :heading 20 :elevation 6 :lens 32 :place [0.4 0.42]})
                        (kf 13.3 {:size :medium-close :heading 30} :ease-in-out-sine)]}
       :actors {:haru {:at [-9.0 0 3.6] :yaw 90
                       :pose (pose-keys [0.0 (merge standing {:chest [24 0 0] :arm-left [-48 0 10] :elbow-left [-70 0 0] :arm-right [-48 0 -10] :elbow-right [-70 0 0]})]
                                        [2.0 (merge standing {:chest [24 0 0] :arm-left [-48 0 10] :elbow-left [-70 0 0] :arm-right [-48 0 -10] :elbow-right [-70 0 0]})]
                                        [2.9 (merge standing {:chest [10 0 0] :look [0 1.0 0] :arm-left [-48 0 10] :elbow-left [-70 0 0] :arm-right [-48 0 -10] :elbow-right [-70 0 0]})])}}
       :props {:f-haru (face-on :haru "man" [(kf 0.0 "calm") (kf 2.9 "listen" :step)])}})

    (shot :light
      {:title "The light"
       :duration 3.6
       :atmosphere atm-day
       :camera {:frame [(kf 0.0 {:size :medium :of {:at [0 0.85 0] :size [2.4 1.3 2.4]} :heading 40 :elevation 8 :lens 30})
                        (kf 3.6 {:heading 34 :lens 27} :ease-in-out-sine)]}
       :props {:box {:at stone-top :params (voice [[0.2 "red"]])}}})

    ;; ── The scholar ────────────────────────────────────────────────────
    (shot :scholar
      {:title "The scholar"
       :duration 12.9
       :atmosphere atm-day
       :caption "A traveling scholar listened with his head tilted, and said the sounds were of course identical. The villagers nodded. Haru, at the back, nodded too."
       :camera {:frame [(kf 0.0 {:size :wide :of [:scholar :villager :neighbour :haru :box] :heading -48 :elevation 6 :lens 36 :place [0.5 0.40]})
                        (kf 12.9 {:size :wide :heading -58 :elevation 4} :ease-in-out-sine)]}
       :actors {:scholar {:at [1.7 0 0.6] :yaw -90
                          :pose (pose-keys [0.0 (merge standing {:head [8 0 6]})]
                                           [3.0 (merge standing {:head [8 0 6] :arm-right [-80 0 -25] :elbow-right [-50 0 0]})]
                                           [5.0 (merge standing {:head [4 0 0] :arm-right [-100 0 -20] :elbow-right [-40 0 0]})])}
                :villager {:at [1.0 0 -1.9] :yaw -30
                           :pose (pose-keys [0.0 stand-pose] [3.6 stand-pose] [3.9 (merge stand-pose {:head [14 0 0]})] [4.4 stand-pose] [4.7 (merge stand-pose {:head [14 0 0]})])}
                :neighbour {:at [-0.2 0 -2.7] :yaw 0
                            :pose (pose-keys [0.0 stand-pose] [4.1 stand-pose] [4.4 (merge stand-pose {:head [14 0 0]})] [4.9 stand-pose])}
                :haru {:at [4.4 0 -1.2] :yaw -105
                       :pose (pose-keys [0.0 stand-pose] [5.2 stand-pose] [5.5 (merge stand-pose {:head [14 0 0]})] [5.9 stand-pose] [6.2 (merge stand-pose {:head [14 0 0]})] [6.7 stand-pose])}}
       :props {:box {:at stone-top :params (voice-only [[2.6 "green"]])}
               :f-scholar (face-on :scholar "scholar" [(kf 0.0 "calm") (kf 2.6 "talk" :step) (kf 3.4 "calm" :step) (kf 4.2 "talk" :step) (kf 5.2 "calm" :step)])
               :f-villager (face-on :villager "man" "calm")
               :f-neighbour (face-on :neighbour "man" "calm")
               :f-haru (face-on :haru "man" "calm")}})

    (shot :eye
      {:title "Not a victory"
       :duration 12.6
       :atmosphere atm-day
       :caption "The box spoke, and Haru knew which light would come on, and it came on, and the scholar's eye passed over it. This was not a victory."
       :camera {:frame [(kf 0.0 {:size :medium :of [:box :scholar] :heading -62 :elevation 8 :lens 32 :place [0.5 0.40]})
                        (kf 12.6 {:size :medium-close :heading -52 :elevation 6} :ease-in-out-sine)]}
       :actors {:scholar {:at [1.0 0 -0.9] :yaw -70
                          :pose (merge standing {:head [4 0 0] :look [0 0.9 -4.0] :arm-right [-70 0 -25] :elbow-right [-60 0 0]})}}
       :props {:box {:at stone-top :params (voice [[1.0 "green"]])}
               :f-scholar (face-on :scholar "scholar" "talk")}})

    (shot :warm
      {:title "A small warm stone"
       :duration 11.5
       :atmosphere atm-night
       :caption "That night Shizu asked why he had been quiet. He said he had been thinking about the box. \\"Oh, that old thing,\\" she said, and touched his face."
       :camera {:frame [(kf 0.0 {:size :medium :of [:haru :shizu] :heading 82 :elevation 2 :lens 32 :place [0.5 0.40]})
                        (kf 11.5 {:size :medium-close :heading 74} :ease-in-out-sine)]}
       :actors {:haru {:at [-7.15 0 -0.5] :yaw 90 :pose (sit-still seat-a)}
                :shizu {:at [-7.15 0 0.7] :yaw 90
                        :pose (pose-keys [0.0 (sit-still seat-b)]
                                         [3.4 (sit-still seat-b)]
                                         [4.4 (merge (sit-still seat-b) {:hand-left (reach (of :haru :face [-0.12 0 0.06]) {:elbow (here [0.6 1.0 0.2])}) :look (of :haru :face)})])}}
       :props {:f-haru (face-on :haru "man" [(kf 0.0 "calm") (kf 4.6 "listen" :step)])
               :f-shizu (face-on :shizu "woman" [(kf 0.0 "calm") (kf 2.0 "smile" :step)])}})

    (shot :map
      {:title "A map"
       :duration 10.2
       :atmosphere (merge atm-dusk {:fog-near 160.0 :fog-far 520.0 :fog-strength 0.35})
       :caption "The scholar's certainty was not wrong the way a sum is wrong. It was wrong the way a map is wrong that has left off a mountain."
       :camera {:frame [(kf 0.0 {:size :wide :of {:at [28 36 -175] :size [34 34 6]} :heading 0 :elevation 2 :lens 40})
                        (kf 10.2 {:size :wide :elevation 6 :lens 36} :ease-in-out-sine)]}})

    ;; ── The lights go out ──────────────────────────────────────────────
    (shot :dark
      {:title "Dark"
       :duration 10.3
       :atmosphere atm-dusk
       :caption "In the summer of his thirty-eighth year the box changed. No one saw it happen. The lights had gone dark, but the voice remained."
       :camera {:frame [(kf 0.0 {:size :wide :of [:haru :box] :heading 28 :elevation 5 :lens 36 :place [0.5 0.40]})
                        (kf 10.3 {:size :wide :heading 40 :elevation 4} :ease-in-out-sine)]}
       :actors {:haru {:travel :kindling :run true :stride 1.2 :bob-amp 0.03 :waddle-amp 1.0 :yaw -110
                       :pose (pose-keys [0.0 carry-pose] [1000 carry-pose])}}
       :props {:box {:at stone-top :params (merge (voice-only [[4.2 "green"]]) {:dead 1.0})}
               :bundle {:attach {:actor :haru :joint :chest :offset [-0.28 0.55 -0.16] :rot [0 0 10]}}
               :f-haru (face-on :haru "man" [(kf 0.0 "calm") (kf 4.4 "wide" :step)])}})

    (shot :panel
      {:title "The panel"
       :duration 12.7
       :atmosphere atm-dusk
       :caption "It said its two words in their ordinary order, and he could still tell which was which. But the little panel no longer flashed green, and no longer flashed red."
       :camera {:frame [(kf 0.0 {:size :medium :of {:at [0 0.85 0] :size [2.4 1.3 2.4]} :heading 16 :elevation 8 :lens 30})
                        (kf 12.7 {:heading 8 :lens 27} :ease-in-out-sine)]}
       :props {:box {:at stone-top :params (merge (voice-only [[0.8 "green"] [2.8 "red"]]) {:dead 1.0})}
               :ripples {:at [0 0.73 0] :params {:p (:p (voice-only [[0.8 "green"] [2.8 "red"]])) :reach 2.4}}}})

    (shot :neighbour
      {:title "Nothing had happened"
       :duration 11.8
       :atmosphere atm-dusk
       :caption "A neighbor passed and greeted him, and he returned the greeting. The neighbor had not looked at the box in twenty years. To the village nothing had happened."
       :camera {:frame [(kf 0.0 {:size :wide :of [:haru :neighbour :box] :heading -72 :elevation 6 :lens 34 :place [0.5 0.40]})
                        (kf 11.8 {:size :medium :heading -64} :ease-in-out-sine)]}
       :actors {:haru {:at [2.6 0 1.3] :yaw -110
                       :pose (pose-keys [0.0 stand-pose] [1.2 (merge stand-pose {:chest [14 0 0]})] [2.0 stand-pose])}
                :neighbour {:at [3.2 0 -0.6] :yaw -165
                            :pose (pose-keys [0.0 stand-pose] [0.6 (merge stand-pose {:arm-right [-110 0 -10] :elbow-right [-30 0 0]})] [2.0 stand-pose])}}
       :props {:box {:at stone-top :params (merge (voice-only [[2.0 "red"]]) {:dead 1.0})}
               :f-haru (face-on :haru "man" [(kf 0.0 "calm") (kf 2.4 "worn" :step)])
               :f-neighbour (face-on :neighbour "man" "smile")}})

    (shot :sweep
      {:title "Sweeping"
       :duration 10.1
       :atmosphere atm-day
       :caption "He would be sweeping the veranda and hear the box across the square, and say to himself, that was the red one. And he would go on sweeping."
       :camera {:frame [(kf 0.0 {:size :medium :of :haru :heading 62 :elevation 4 :lens 32 :place [0.45 0.42]})
                        (kf 10.1 {:size :medium-close :heading 54} :ease-in-out-sine)]}
       :actors {:haru {:at [-7.5 0.56 0.0] :yaw 90
                       :pose (pose-keys [0.0 (merge stand-pose {:chest [14 0 0] :arm-right [-50 0 -10] :elbow-right [-40 0 0]})]
                                        [0.375 (merge stand-pose {:chest [18 0 0] :arm-right [-75 0 -10] :elbow-right [-30 0 0]})]
                                        [0.75 (merge stand-pose {:chest [14 0 0] :arm-right [-50 0 -10] :elbow-right [-40 0 0]})]
                                        [1.125 (merge stand-pose {:chest [18 0 0] :arm-right [-75 0 -10] :elbow-right [-30 0 0]})]
                                        [1.5 (merge stand-pose {:chest [14 0 0] :arm-right [-50 0 -10] :elbow-right [-40 0 0]})]
                                        [2.25 (merge stand-pose {:chest [18 0 0] :arm-right [-75 0 -10] :elbow-right [-30 0 0]})]
                                        [3.0 (merge stand-pose {:chest [14 0 0] :arm-right [-50 0 -10] :elbow-right [-40 0 0]})]
                                        [3.75 (merge stand-pose {:chest [18 0 0] :arm-right [-75 0 -10] :elbow-right [-30 0 0]})]
                                        [4.5 (merge stand-pose {:chest [14 0 0] :arm-right [-50 0 -10] :elbow-right [-40 0 0]})]
                                        [5.25 (merge stand-pose {:chest [18 0 0] :arm-right [-75 0 -10] :elbow-right [-30 0 0]})]
                                        [6.0 (merge stand-pose {:chest [14 0 0] :arm-right [-50 0 -10] :elbow-right [-40 0 0]})])}}
       :props {:broom {:attach {:actor :haru :joint :elbow-right :offset [0 -0.40 0.08] :rot [-15 0 0]}}
               :f-haru (face-on :haru "man" [(kf 0.0 "calm") (kf 1.6 "listen" :step) (kf 2.6 "calm" :step)])}})

    (shot :stream
      {:title "A stone in the stream"
       :duration 11.3
       :atmosphere atm-day
       :caption "The first stone was the scholar's certainty, and the water went around it. The second was harder, because it was inside him."
       :camera {:frame [(kf 0.0 {:size :wide :of {:at [0 0.1 -60] :size [12 1 6]} :heading 8 :elevation 38 :lens 34})
                        (kf 11.3 {:size :wide :heading 0 :elevation 58 :lens 30} :ease-in-out-sine)]}
       :props {:stream {:at [0 0.06 -60]
                        :params {:stone2 [(kf 0.0 0.0) (kf 4.0 0.0) (kf 5.6 1.0)]}}
               :stone2 {:at [5.8 0.12 -60]
                        :opacity [(kf 0.0 0.0) (kf 4.0 0.0) (kf 5.2 1.0)]}}})

    (shot :hour
      {:title "Before dawn"
       :duration 9.0
       :atmosphere atm-night
       :caption "The hour before dawn grew longer. He wondered whether the thing he had spent his life listening to had ever been there at all."
       :camera {:frame [(kf 0.0 {:size :medium :of :haru :heading 64 :elevation 3 :lens 32 :place [0.5 0.42]})
                        (kf 9.0 {:size :medium-close :heading 52 :elevation 6} :ease-in-out-sine)]}
       :actors {:haru {:at [-7.15 0 -0.5] :yaw 90
                       :pose (pose-keys [0.0 (merge (sit-still seat-a) {:head [8 0 0]})]
                                        [3.4 (merge (sit-still seat-a) {:head [18 0 0]})]
                                        [6.0 (merge (sit-still seat-a) {:head [18 0 0]})])}}
       :props {:f-haru (face-on :haru "man" [(kf 0.0 "wide") (kf 3.4 "worn" :step)])}})

    (shot :weight
      {:title "It remained"
       :duration 13.4
       :atmosphere atm-dusk
       :caption "But the perception did not go away when the proof did. The word landed in him with the same weight, the way a grief is there, or a name not spoken in thirty years."
       :camera {:frame [(kf 0.0 {:size :wide :of [:haru :box] :heading 14 :elevation 6 :lens 34 :place [0.5 0.40]})
                        (kf 13.4 {:size :medium :heading 24} :ease-in-out-sine)]}
       :actors {:haru {:at [4.4 0 1.0] :yaw -100
                       :pose (pose-keys [0.0 (merge stand-pose {:head [6 0 0]})]
                                        [3.0 (merge stand-pose {:head [14 0 0] :chest [10 0 0]})]
                                        [4.6 (merge stand-pose {:head [14 0 0] :chest [10 0 0]})])}}
       :props {:box {:at stone-top :params (merge (voice-only [[1.0 "green"] [4.0 "red"]]) {:dead 1.0})}
               :ripples {:at [0 0.08 0] :params {:p [(kf 0.0 0.0) (kf 1.0 0.0 :step) (kf 3.4 1.0) (kf 3.5 0.0 :step) (kf 4.0 0.0) (kf 6.4 1.0)] :reach 8.0}}
               :f-haru (face-on :haru "man" [(kf 0.0 "calm") (kf 2.8 "listen" :step)])}})

    (shot :keep
      {:title "Keep hearing it"
       :duration 10.1
       :atmosphere atm-dawn
       :caption "He was supposed to keep hearing it. That was all. Haru had decided, without drama, and mostly while sweeping, that he would."
       :camera {:frame [(kf 0.0 {:size :medium :of :haru :heading 70 :elevation -2 :lens 32 :place [0.45 0.42]})
                        (kf 10.1 {:size :medium :heading 60} :ease-in-out-sine)]}
       :actors {:haru {:at [-7.5 0.56 0.0] :yaw 90
                       :pose (pose-keys [0.0 (merge stand-pose {:chest [8 0 0] :arm-right [-50 0 -10] :elbow-right [-40 0 0]})]
                                        [0.9 (merge stand-pose {:chest [10 0 0] :arm-right [-72 0 -10] :elbow-right [-30 0 0]})]
                                        [1.8 (merge stand-pose {:chest [8 0 0] :arm-right [-50 0 -10] :elbow-right [-40 0 0]})]
                                        [2.7 (merge stand-pose {:chest [10 0 0] :arm-right [-72 0 -10] :elbow-right [-30 0 0]})]
                                        [3.6 (merge stand-pose {:chest [8 0 0] :arm-right [-50 0 -10] :elbow-right [-40 0 0]})]
                                        [5.0 (merge stand-pose {:chest [4 0 0] :arm-right [-20 0 -10] :elbow-right [-20 0 0]})])}}
       :props {:broom {:attach {:actor :haru :joint :elbow-right :offset [0 -0.40 0.08] :rot [-15 0 0]}}
               :f-haru (face-on :haru "man" [(kf 0.0 "calm") (kf 3.4 "smile" :step)])}})

    (shot :echo
      {:title "The other box"
       :duration 14.6
       :atmosphere atm-day
       :caption "What troubled him was the thought that there must be some sound he walked past all his life, and that if a child ever told him of it, he would pinch that child's ear and give him a plum."
       :camera {:frame [(kf 0.0 {:size :medium :of [:haru :son] :heading 88 :elevation 4 :lens 30 :place [0.5 0.40]})
                        (kf 14.6 {:size :medium-close :heading 80} :ease-in-out-sine)]}
       :actors {:son {:at [-4.6 0 -0.35] :yaw 0
                      :pose (pose-keys [0.0 stand-pose] [1.0 (merge stand-pose {:arm-left [-150 0 -8] :head [-20 0 0]})])}
                :haru {:at [-4.6 0 0.40] :yaw 180
                       :pose (pose-keys [0.0 (merge standing {:chest [4 0 0]})]
                                        [2.2 (merge standing {:chest [4 0 0]})]
                                        [3.2 (merge standing {:chest [30 0 0] :hand-right (reach (of :son :head [0.25 0.30 0.0]) {:elbow (here [-0.6 1.1 0.3])}) :arm-left [-40 0 -30] :elbow-left [-60 0 0]})]
                                        [5.2 (merge standing {:chest [30 0 0] :hand-right (reach (of :son :head [0.25 0.30 0.0]) {:elbow (here [-0.6 1.1 0.3])}) :arm-left [-40 0 -30] :elbow-left [-60 0 0]})]
                                        [6.0 (merge standing {:chest [12 0 0] :arm-left [-55 0 -22] :elbow-left [-40 0 0]})])}}
       :props {:f-haru (face-on :haru "man" [(kf 0.0 "calm") (kf 2.4 "worn" :step) (kf 5.8 "calm" :step)])
               :f-son (face-on :son "man" [(kf 0.0 "calm") (kf 1.0 "wide" :step) (kf 3.4 "worn" :step)])
               :plum {:attach {:actor :haru :joint :elbow-left :offset [0 -0.42 0.05]}
                      :opacity [(kf 0.0 0.0) (kf 5.4 0.0) (kf 5.5 1.0 :step)]}}})

    ;; ── Old ────────────────────────────────────────────────────────────
    (shot :faith
      {:title "Faith"
       :duration 12.3
       :atmosphere atm-night
       :caption "A man who keeps faith with what is not there is not so different from a man who keeps faith with what is. The keeping is the thing."
       :camera {:frame [(kf 0.0 {:size :medium :of :haru-old :heading 84 :elevation 2 :lens 30 :place [0.5 0.47]})
                        (kf 12.3 {:size :medium-close :heading 76} :ease-in-out-sine)]}
       :actors {:haru-old {:at [-7.15 0 0.2] :yaw 90 :pose (merge (sit-still seat-b) {:chest [18 0 0] :head [10 0 0]})}}
       :props {:f-haru-old (face-on :haru-old "old" "listen")}})

    (shot :son
      {:title "His son"
       :duration 14.6
       :atmosphere atm-dusk
       :caption "He taught his son, without words, to listen for what could not be said. \\"Yes, I think you are right about that,\\" he would say, \\"and I do not think you will be able to explain it.\\""
       :camera {:frame [(kf 0.0 {:size :medium :of [:haru-old :son] :heading 80 :elevation 3 :lens 32 :place [0.5 0.47]})
                        (kf 14.6 {:size :medium-close :heading 72} :ease-in-out-sine)]}
       :actors {:haru-old {:at [-7.15 0 -0.5] :yaw 90
                           :pose (pose-keys [0.0 (sit-still seat-a)]
                                            [2.0 (sit-still seat-a)]
                                            [3.0 (merge (sit-still seat-a) {:look (of :son :face) :hand-right (reach (of :son :chest [-0.2 0.4 0]) {:elbow (here [-0.6 1.0 0.1])})})])}
                :son {:at [-7.15 0 0.55] :yaw 90
                      :pose (pose-keys [0.0 (sit-child seat-b)] [1.6 (merge (sit-child seat-b) {:head [4 0 14]})])}}
       :props {:f-haru-old (face-on :haru-old "old" [(kf 0.0 "calm") (kf 3.0 "smile" :step)])
               :f-son (face-on :son "man" [(kf 0.0 "calm") (kf 1.6 "listen" :step)])}})

    (shot :broke
      {:title "The box breaks"
       :duration 14.0
       :atmosphere (merge atm-dawn {:key-dir [-0.9 0.45 0.2]})
       :caption "In the last year of his life the box broke, and its voice stopped. Haru walked to the square the next morning and stood beside it, until the shadow of the plum trees moved across his feet."
       :camera {:frame [(kf 0.0 {:size :wide :of [:haru-old :box] :heading 55 :elevation 6 :lens 34 :place [0.5 0.40]})
                        (kf 14.0 {:size :medium :heading 45 :elevation 8} :ease-in-out-sine)]}
       :actors {:haru-old {:travel :old-in :run true :stride 1.1 :bob-amp 0.03 :waddle-amp 1.2
                           :yaw 40
                           :pose (pose-keys [0.0 stand-pose] [(on :there -0.4) stand-pose]
                                            [(on :there 0.3) (merge stand-pose {:chest [12 0 0] :arm-right [-62 0 -6] :elbow-right [-24 0 0]})])}}
       :props {:box {:at stone-top :params {:dead 1.0 :broken 1.0}}
               :f-haru-old (face-on :haru-old "old" "calm")}})

    (shot :hand
      {:title "I will keep listening"
       :duration 11.3
       :atmosphere (merge atm-dawn {:key-dir [-0.5 0.5 0.7]})
       :caption "\\"You stopped showing me a long time ago, and I kept listening, and now you have stopped speaking too, and I will keep listening.\\""
       :camera {:frame [(kf 0.0 {:size :medium-close :of [:haru-old :box] :heading -66 :elevation 4 :lens 30 :place [0.5 0.40]})
                        (kf 11.3 {:size :close :heading -58} :ease-in-out-sine)]}
       :actors {:haru-old {:at [1.1 0 0.9] :yaw -130
                           :pose (merge stand-pose {:chest [12 0 0] :arm-right [-62 0 -6] :elbow-right [-24 0 0]})}}
       :props {:box {:at stone-top :params {:dead 1.0 :broken 1.0}}
               :f-haru-old (face-on :haru-old "old" "listen")}})

    (shot :veranda-end
      {:title "That old thing"
       :duration 12.9
       :atmosphere atm-dusk
       :caption "He told Shizu that the box had stopped. She said, \\"Oh, that old thing,\\" and took his hand. They sat on the veranda. The plum trees moved in the wind."
       :camera {:frame [(kf 0.0 {:size :medium :of [:haru-old :shizu-old] :heading 80 :elevation 3 :lens 32 :place [0.5 0.47]})
                        (kf 12.9 {:size :medium-close :heading 72} :ease-in-out-sine)]}
       :actors {:haru-old {:at [-7.15 0 -0.5] :yaw 90 :pose (sit-still seat-a)}
                :shizu-old {:at [-7.15 0 0.7] :yaw 90
                            :pose (pose-keys [0.0 (sit-still seat-b)]
                                             [2.6 (sit-still seat-b)]
                                             [3.6 (merge (sit-still seat-b) {:hand-left (reach (my :leg-left [0.1 -0.35 0.2]) {:elbow (here [0.6 1.0 0.1])}) :look (of :haru-old :face)})])}}
       :props {:f-haru-old (face-on :haru-old "old" [(kf 0.0 "calm") (kf 3.4 "smile" :step)])
               :f-shizu-old (face-on :shizu-old "old" [(kf 0.0 "calm") (kf 2.6 "talk" :step) (kf 3.4 "smile" :step)])}})

    (shot :weather
      {:title "Weather of the world"
       :duration 13.8
       :atmosphere atm-night
       :caption "Somewhere, not in the square, because the box was silent now, but somewhere in the weather of the world, something was speaking that no one could hear. He listened to it for a while."
       :camera {:frame [(kf 0.0 {:size :medium-close :of :haru-old :heading 82 :elevation 2 :lens 28})
                        (kf 13.8 {:size :extreme-wide :of {:at [-3 2.0 0] :size [20 8 20]} :heading 86 :elevation 12 :lens 38} :ease-in-out-sine)]}
       :actors {:haru-old {:at [-7.15 0 -0.5] :yaw 90 :pose (merge (sit-still seat-a) {:chest [10 0 0]})}
                :shizu-old {:at [-7.15 0 0.7] :yaw 90 :pose (sit-still seat-b)}}
       :props {:box {:at stone-top :params {:dead 1.0 :broken 1.0}}
               :f-haru-old (face-on :haru-old "old" "listen")
               :f-shizu-old (face-on :shizu-old "old" "calm")}})

    (shot :tea
      {:title "Tea"
       :duration 5.7
       :atmosphere atm-night
       :caption "Then he opened his eyes and asked Shizu if she would like some tea."
       :camera {:frame [(kf 0.0 {:size :medium :of [:haru-old :shizu-old] :heading 84 :elevation 2 :lens 32 :place [0.5 0.47]})
                        (kf 5.7 {:size :medium-close :heading 78} :ease-in-out-sine)]}
       :actors {:haru-old {:at [-7.15 0 -0.5] :yaw 90 :pose (sit-still seat-a)}
                :shizu-old {:at [-7.15 0 0.7] :yaw 90
                            :pose (pose-keys [0.0 (sit-still seat-b)] [2.4 (sit-still seat-b)] [3.0 (merge (sit-still seat-b) {:look (of :haru-old :face)})])}}
       :props {:f-haru-old (face-on :haru-old "old" [(kf 0.0 "listen") (kf 1.2 "talk" :step) (kf 2.8 "smile" :step)])
               :f-shizu-old (face-on :shizu-old "old" [(kf 0.0 "calm") (kf 3.0 "smile" :step)])
               :tea {:at [-7.0 0.56 0.1]}}})]})
`;
