/**
 * Props any film can take off the shelf (ns `shelf`), each a \`:draw\` fn:
 * \`{:draw shelf/steam-puff :params {:count 4}}\`.
 */
export const PROP_SHELF_SCL = `
(ns shelf (:require [film :refer :all]))

;; ── Signs ────────────────────────────────────────────────────────────────

;; A yellow slap-on sticker with red letters. :text :w :h
(defn sticker [p]
  (let [plate {:fill "#ffe033" :stroke "#ffffff" :width 12 :radius 22}]
    (face [(get p :w 1.38) (get p :h 0.48)] [512 180] {}
      (d-rect 14 14 484 152 plate)
      (d-rect 14 14 484 152 {:stroke "#4d1a08" :width 7 :radius 22})
      (d-text (get p :text "SOLD OUT") 256 95.4 {:fill "#db2525" :weight 900 :size 84 :max-width 436}))))

;; A framed shop sign that shakes on its fixings. :text :w :h :phase :rattle
(defn rattle-sign [p]
  (let [t (get p :local)
        rattle (get p :rattle 0.06)
        phase (get p :phase 0.0)]
    (face [(get p :w 2.45) (get p :h 1.02)] [512 216]
      {:at [0 (* (cos (+ (* t 21) phase)) rattle 0.28) 0]
       :rot [0 0 (rad->deg (* (sin (+ (* t 15) phase)) rattle))]}
      (d-rect 20 26 472 164 {:fill "#8b9ac2" :stroke "#1f2638" :width 10 :radius 22})
      (d-rect 42 46 428 124 {:fill "#e7ddc7" :stroke "#2d3448" :width 6 :radius 14})
      (d-text (get p :text "ORDERS") 256 112.32 {:fill "#252a36" :weight 900 :size 72})
      (d-path "M8 66 Q2 108 10 152 M504 66 Q510 108 502 152 M140 11 L240 11 M270 205 L370 205"
              {:stroke "#23201c" :width 7 :cap :round}))))

;; A dashed comic arc along something's flight. :span :height
(defn dashed-arc [p]
  (let [span (get p :span 2.2)
        height (get p :height 0.85)
        bend (* pi 0.86)]
    (for [off [0 -0.14]
          i (range 8)
          :let [u (/ (+ i 0.5) 8)
                x (* u span)
                y (* (sin (* u bend)) (+ height off))
                dy (/ (* (cos (* u bend)) bend (+ height off)) 8)]]
      (pbox [0.18 0.032 0.02]
        {:at [x y 0] :rot [0 0 (rad->deg (atan2 dy (/ span 8)))] :color (rgb "#523b21") :flat true}))))

;; ── Weather of the funny-papers kind ─────────────────────────────────────

;; Puffs rising and swelling. :count :color :shade :rise :spread :speed :dir-x
(defn steam-puff [p]
  (let [n (int (get p :count 5))
        t (get p :local)
        rise (get p :rise 0.9)
        spread (get p :spread 0.45)
        dir-x (get p :dir-x 0)
        look {:r 0.24 :segments [12 10] :color (get p :color (rgb "#f2f7fc")) :shade (get p :shade (rgb "#c5d8eb"))
              :ink (rgb "#2a3e54") :outline 0.85 :cast-shadow false}]
    (for [i (range n)
          :let [u (mod (+ (* t (get p :speed 1.4)) (/ i n)) 1)
                s (* (sin (* u pi)) (+ 0.65 (* (mod i 3) 0.35)) (get p :opacity))]
          :when (> s 0.04)]
      (psphere (merge look
        {:scale s
         :at [(+ (* dir-x u spread 3.0) (* (sin (+ (* i 2.3) (* u 4))) spread 0.5))
              (* u rise)
              (* (cos (+ (* i 1.9) (* u 3))) spread 0.35)]})))))

;; Drops of sweat flung from a head. :count :dist :speed
(defn sweat-drops [p]
  (let [n (int (get p :count 4))
        t (get p :local)
        look {:color (rgb "#7be8ff") :shade (rgb "#30b4d9") :ink (rgb "#0f4052")
              :metallic 0.65 :outline 0.7 :cast-shadow false}]
    (for [i (range n)
          :let [side (if (even? i) -1 1)
                ang (+ 0.25 (* (floor (/ i 2)) 0.42))
                u (mod (+ (* t (get p :speed 2.2)) (mod (* i 0.27) 1)) 1)
                r (+ 0.42 (* u (get p :dist 0.85)))
                s (* (sin (* u pi)) 1.15 (get p :opacity))]
          :when (> s 0.05)]
      (pgroup {:at [(* side (cos ang) r) (- (* (sin ang) r) (* u u 0.28)) 0.05]
               :rot [0 0 (rad->deg (* side (+ (- (* pi 0.5) ang) (* u 0.25))))]
               :scale s}
        (pcone (merge look {:r 0.055 :h 0.17 :sides 10 :at [0 0.08 0]}))
        (psphere (merge look {:r 0.055 :segments [10 8]}))))))

;; The points of a four-pointed star on a canvas.
(defn star-points [cx cy outer inner]
  (for [i (range 8)
        :let [a (- (/ (* i pi) 4) (/ pi 2))
              r (if (even? i) outer inner)]]
    [(+ cx (* (cos a) r)) (+ cy (* (sin a) r))]))

(def star-face (d-poly (star-points 64 64 56.32 15.36) {:fill "#fff9d6" :stroke "#d98a1c" :width 5}))

;; Gold stars drifting down and twinkling. :count :radius :height :size :fall
(defn sparkle-field [p]
  (let [n (int (get p :count 22))
        t (get p :local)
        radius (get p :radius 3.0)
        height (get p :height 12.0)
        size (get p :size 0.24)]
    (for [i (range n)
          :let [a (* i 2.39996)
                rr (* (sqrt (/ (+ i 0.5) n)) radius)
                phase (* i 1.37)
                grown (+ 0.55 (* (mod (* i 17) 10) 0.09))
                y (wrap (- (* (mod (* i 0.618033) 1) height) (* t (get p :fall 0.65))) height)
                twinkle (+ 0.5 (* 0.5 (sin (+ (* t 4.2) phase))))]]
      (face [size size] [128 128]
        {:at [(+ (* (cos a) rr) (* (sin (+ (* t 1.1) phase)) 0.16)) y (* (sin a) rr 0.5)]
         :scale (* grown (+ 0.45 (* twinkle 0.75)) (get p :opacity))
         :depth-write false :order 8 :anisotropy 1}
        star-face))))

;; ── Furniture ────────────────────────────────────────────────────────────

;; A round café table. :r :h
(defn cafe-table [p]
  (let [r (get p :r 0.86)
        h (get p :h 0.86)
        shade (rgb "#734e2a")
        ink (rgb "#2b1a0b")
        foot {:color shade :ink ink :at [0 0.04 0] :outline 0.65}]
    [(pcyl {:rt r :r r :h 0.10 :sides 28 :color (rgb "#9e7246") :shade shade :ink ink :at [0 (- h 0.05) 0] :outline 0.85})
     (pcyl {:rt 0.08 :r 0.10 :h (- h 0.12) :sides 14 :color shade :ink ink :at [0 (* (- h 0.12) 0.5) 0] :outline 0.7})
     (pbox [0.76 0.08 0.14] foot)
     (pbox [0.76 0.08 0.14] (merge foot {:rot [0 90 0]}))]))

;; A wooden chair, back to -Z.
(defn cafe-chair [p]
  (let [wood (rgb "#d6bc92")
        shade (rgb "#ad9268")
        ink (rgb "#3b2c18")
        seat {:color wood :shade shade :ink ink}
        stick {:color shade :ink ink :outline 0.6}
        lean (rad->deg -0.08)]
    [(pbox [0.76 0.09 0.72] (merge seat {:at [0 0.52 0]}))
     (for [sx [-0.30 0.30]
           sz [-0.28 0.28]]
       (pbox [0.08 0.52 0.08] (merge stick {:at [sx 0.26 sz]})))
     (for [sx [-0.30 0.30]]
       (pbox [0.08 0.72 0.08] (merge stick {:at [sx 0.88 -0.30] :rot [lean 0 0]})))
     (pbox [0.74 0.38 0.07] (merge seat {:at [0 1.06 -0.32] :rot [lean 0 0] :outline 0.7}))]))
`;
