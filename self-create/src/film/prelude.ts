/**
 * What every film starts with, in SCL (ns `film`): lighting moods, a few ways
 * of moving, balloons, journeys, and the words a drawn prop is built from.
 * Nothing here belongs to one film.
 */
export const FILM_PRELUDE_SCL = `
(ns film)

;; ── Light ────────────────────────────────────────────────────────────────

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

;; ── Motion ───────────────────────────────────────────────────────────────

;; An arm going over the same line, from one second to another.
(defn scribble [from to]
  (vec (map (fn [i] (kf (+ from (* i 0.085)) (if (even? i) [-58 40 -12] [-46 22 -30])))
            (range (int (/ (- to from) 0.085))))))

;; Something on a spring, thrown side to side.
(defn wag [from to period amp pitch]
  (vec (map (fn [i] (kf (+ from (* i period)) [pitch 0 (if (even? i) (- amp) amp)]))
            (range (inc (int (/ (- to from) period)))))))

;; ── Poses over time ──────────────────────────────────────────────────────
;; Each step is [time pose] or [time pose ease]: for an actor's :pose.
(defn pose-keys [& steps]
  (vec (map (fn [s] (kf (nth s 0) (nth s 1) (nth s 2 :ease-in-out-sine))) steps)))

;; ── Journeys ─────────────────────────────────────────────────────────────
;; Legs for :journeys and :travel. Options: {:beat :name :ease :linear}.

(defn go [to speed & opts] (merge {:to to :speed speed} (first opts)))
(defn go-for [to seconds & opts] (merge {:to to :for seconds} (first opts)))
(defn go-until [to time & opts] (merge {:to to :until time} (first opts)))
(defn hold [seconds & opts] (merge {:wait seconds} (first opts)))

;; ── Balloons ─────────────────────────────────────────────────────────────
;; [from to who x y text]: x and y place the balloon in the frame; its tail
;; finds the speaker. A nil \`to\` keeps it up as long as it takes to read.

(defn balloon [kind from to who x y text]
  {:kind kind :from from :to to :who who :at [x y] :text text})
(defn say [from to who x y text] (balloon :say from to who x y text))
(defn think [from to who x y text] (balloon :think from to who x y text))
(defn shout [from to who x y text] (balloon :shout from to who x y text))
;; How a balloon is performed: the state it's said in, then the words as
;; spoken, numbers spelt out, with [directions] to the voice.
(defn aloud [mood voice b] (merge b {:mood mood :voice voice}))

;; ── What drawn props are made of ─────────────────────────────────────────
;; A prop's :draw is a fn of its params (with :time, :local and :opacity)
;; returning these. Options everywhere: :at :rot :scale.

(def pi 3.141592653589793)
;; x brought into 0..n, whichever side it left by
(defn wrap [x n] (mod (+ (mod x n) n) n))

(defn pgroup [opts & children] (merge opts {:node :group :children (vec children)}))
(defn pbox [size opts] (merge opts {:node :box :size size}))
(defn pcyl [opts] (merge opts {:node :cyl}))
(defn psphere [opts] (merge opts {:node :sphere}))
(defn pcone [opts] (merge opts {:node :cone}))
(defn ptorus [opts] (merge opts {:node :torus}))
(defn pform [form opts] (merge opts {:node :form :form form}))
;; A flat face [w h] in the world, drawn on a canvas of [px-w px-h].
(defn face [size px opts & ops] (merge opts {:node :face :size size :px px :draw (vec ops)}))

(defn d-rect [x y w h opts] (merge opts {:op :rect :x x :y y :w w :h h}))
(defn d-ellipse [x y rx ry opts] (merge opts {:op :ellipse :x x :y y :rx rx :ry ry}))
(defn d-circle [x y r opts] (d-ellipse x y r r opts))
(defn d-path [d opts] (merge opts {:op :path :d d}))
(defn d-poly [points opts] (merge opts {:op :poly :points points}))
(defn d-text [text x y opts] (merge opts {:op :text :text text :x x :y y}))
`;
