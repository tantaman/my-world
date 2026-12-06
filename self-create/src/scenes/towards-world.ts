/**
 * The two places of "Towards What?": a dorm room at dawn, built well out of
 * sight to the south, and a campus walk that runs east from the residence hall
 * to the steps of the lecture hall.
 */
export const TOWARDS_WORLD_SCL = `
(ns towards.world)

;; ── Materials ────────────────────────────────────────────────────────────

(def plaster  {:color (rgb "#b9b2c4") :shade (rgb "#8d879f") :ink (rgb "#332f42") :rim 0.08})
(def plaster2 {:color (rgb "#a89fb4") :shade (rgb "#7f778f") :ink (rgb "#2e2a3b") :rim 0.08})
(def floorbd  {:color (rgb "#a87a58") :shade (rgb "#80593f") :ink (rgb "#37241a") :outline false})
(def seam     {:color (rgb "#8e6448") :shade (rgb "#6d4b36") :outline false :cast-shadow false})
(def wood     {:color (rgb "#8a5f43") :shade (rgb "#654330") :ink (rgb "#2a1a11") :rim 0.14})
(def sheet    {:color (rgb "#dcdae6") :shade (rgb "#adacc2") :ink (rgb "#434258") :rim 0.12})
(def rug      {:color (rgb "#8d5567") :shade (rgb "#6b3d4d") :outline false :cast-shadow false})
(def gold     {:color (rgb "#e0b24a") :shade (rgb "#a97f28") :ink (rgb "#40300c") :metallic 0.55 :rim 0.4})
(def red-rib  {:color (rgb "#b8483f") :shade (rgb "#8a322d") :ink (rgb "#35100e")})
(def blue-rib {:color (rgb "#4a6aa8") :shade (rgb "#344c7c") :ink (rgb "#121c33")})
(def dawn     {:color (rgb "#ffd9b0") :shade (rgb "#f4bf98") :ink (rgb "#4a3830")
               :emissive (rgb "#ffc592") :emissive-strength 0.45 :outline 0.4})
(def lamp-lit {:color (rgb "#fff0c4") :shade (rgb "#f0d696") :ink (rgb "#4d4020")
               :emissive (rgb "#ffdf8a") :emissive-strength 0.7 :outline 0.5})
(def iron     {:color (rgb "#434a58") :shade (rgb "#2d323d") :ink (rgb "#14171d") :rim 0.18})

(def grass    {:color (rgb "#94b277") :shade (rgb "#6f9160") :outline false :cast-shadow false})
(def paving   {:color (rgb "#d9cfbd") :shade (rgb "#b3a894") :ink (rgb "#4e4638") :outline false :cast-shadow false})
(def joint-m  {:color (rgb "#c2b7a3") :shade (rgb "#a09580") :outline false :cast-shadow false})
(def brick    {:color (rgb "#bd7660") :shade (rgb "#94564a") :ink (rgb "#40201a") :rim 0.12})
(def stone    {:color (rgb "#e6dcc6") :shade (rgb "#bdb199") :ink (rgb "#4c4434") :rim 0.14})
(def stone2   {:color (rgb "#d5c9ae") :shade (rgb "#aa9e84") :ink (rgb "#4c4434") :rim 0.10})
(def glass    {:color (rgb "#5f7e97") :shade (rgb "#445d73") :ink (rgb "#1b2733") :metallic 0.3 :rim 0.3})
(def dark     {:color (rgb "#2b2a33") :shade (rgb "#1c1b22") :ink (rgb "#0c0b0f")})
(def slate    {:color (rgb "#5d6678") :shade (rgb "#424a5a") :ink (rgb "#1c2029") :rim 0.12})
(def trunk    {:color (rgb "#7a573d") :shade (rgb "#58392a") :ink (rgb "#241710")})
(def leaf-a   {:color (rgb "#7fa65e") :shade (rgb "#5a8249") :ink (rgb "#263a1e") :rim 0.2})
(def leaf-b   {:color (rgb "#d49a4e") :shade (rgb "#a87238") :ink (rgb "#4a2e12") :rim 0.2})
(def far-a    {:color (rgb "#b9a99c") :shade (rgb "#958880") :ink (rgb "#4a423e") :outline 0.4})
(def far-b    {:color (rgb "#a7aebd") :shade (rgb "#868d9e") :ink (rgb "#3c4150") :outline 0.4})

;; ── Dorm room (its middle at the origin of this group) ───────────────────

(defn book-stack [pos n]
  (wgroup {:at pos}
    (for [i (range n)]
      (wbox [(- 0.42 (* (mod i 3) 0.04)) 0.07 0.30]
        {:base [(* (mod i 2) 0.03) (* i 0.072) 0] :rot [0 (- (* (mod (* i 37) 5) 7) 14) 0]
         :mat (if (even? i) blue-rib red-rib) :outline 0.5}))))

(defn trophy [x y z s]
  (wgroup {:at [x y z]}
    (wbox [(* s 0.16) (* s 0.07) (* s 0.16)] {:base [0 0 0] :mat wood :outline 0.5})
    (wcyl {:r (* s 0.022) :h (* s 0.14) :base [0 (* s 0.07) 0] :mat gold :outline 0.4})
    (wcyl {:r (* s 0.055) :rt (* s 0.10) :h (* s 0.15) :sides 14 :base [0 (* s 0.20) 0] :mat gold :outline 0.55})))

(defn medal [x y z rib]
  (wgroup {:at [x y z]}
    (wbox [0.055 0.24 0.02] {:at [0 0.12 0] :mat rib :outline 0.4})
    (wcyl {:r 0.07 :h 0.025 :sides 16 :at [0 -0.04 0] :rot [90 0 0] :mat gold :outline 0.5})))

(defn dorm-room []
  [(wbox [7.2 0.2 6.4] {:base [0 -0.2 0.1] :mat floorbd :shadow-plane true})
   (for [i (range 11)]
     (wbox [7.1 0.006 0.02] {:base [0 0.0 (+ -2.7 (* i 0.55))] :mat seam}))
   ; walls: back, left, right (the camera side is open)
   (wbox [7.4 4.2 0.2] {:base [0 0 -3.1] :mat plaster :outline 0.6})
   (wbox [0.2 4.2 6.4] {:base [-3.6 0 0.0] :mat plaster2 :outline 0.6})
   (wbox [0.2 4.2 6.4] {:base [3.6 0 0.0] :mat plaster2 :outline 0.6})
   (wbox [7.2 0.16 0.05] {:base [0 0 -2.98] :mat wood :outline 0.4})
   ; window over the bed, with the morning behind it
   (wbox [1.78 1.36 0.06] {:at [-0.75 2.3 -2.98] :mat wood :outline 0.6})
   (wbox [1.60 1.18 0.07] {:at [-0.75 2.3 -2.975] :mat dawn})
   (wbox [0.07 1.18 0.10] {:at [-0.75 2.3 -2.96] :mat wood :outline false})
   (wbox [1.60 0.06 0.10] {:at [-0.75 2.3 -2.96] :mat wood :outline false})
   (wbox [1.96 0.09 0.22] {:at [-0.75 1.58 -2.92] :mat wood :outline 0.5})
   ; bed along the back wall, head to the left
   (wbox [2.76 0.26 1.42] {:base [-1.25 0.02 -2.25] :mat wood :outline 0.7})
   (wbox [2.66 0.18 1.34] {:base [-1.25 0.27 -2.25] :mat sheet :outline 0.6})
   (wbox [0.52 0.13 0.98] {:base [-2.28 0.44 -2.28] :mat sheet :rot [0 4 0] :outline 0.55})
   (wbox [0.12 0.94 1.44] {:base [-2.68 0 -2.25] :mat wood :outline 0.7})
   ; nightstand
   (wbox [0.56 0.82 0.58] {:base [-3.08 0 -2.30] :mat wood :outline 0.65})
   ; desk, chair, lamp
   (wbox [2.24 0.09 0.84] {:base [2.15 0.84 -2.56] :mat wood :outline 0.65})
   (for [x [1.10 3.20]] (wbox [0.09 0.84 0.74] {:base [x 0 -2.56] :mat wood :outline 0.55}))
   (wbox [0.62 0.08 0.58] {:base [2.55 0.50 -1.55] :rot [0 -24 0] :mat iron :outline 0.55})
   (wbox [0.60 0.66 0.07] {:base [2.66 0.58 -1.27] :rot [0 -24 0] :mat iron :outline 0.55})
   (wcyl {:r 0.05 :h 0.50 :base [2.55 0 -1.55] :mat iron :outline 0.5})
   (wcyl {:r 0.13 :h 0.04 :base [3.02 0.93 -2.62] :mat iron :outline 0.5})
   (wcyl {:r 0.022 :h 0.44 :base [3.02 0.96 -2.62] :mat iron :outline 0.4})
   (wcyl {:r 0.19 :rt 0.08 :h 0.18 :sides 14 :base [3.02 1.36 -2.62] :mat lamp-lit :outline 0.65})
   (book-stack [1.14 0.93 -2.50] 3)
   (wbox [0.50 0.03 0.36] {:base [2.15 0.93 -2.36] :rot [0 9 0] :mat sheet :outline 0.45})
   ; the shelf of things already won
   (wbox [2.10 0.07 0.34] {:base [2.15 2.52 -2.84] :mat wood :outline 0.55})
   (trophy 1.30 2.59 -2.82 1.5)
   (trophy 1.74 2.59 -2.84 1.1)
   (trophy 2.14 2.59 -2.80 1.8)
   (trophy 2.60 2.59 -2.85 1.2)
   (trophy 3.00 2.59 -2.82 1.45)
   (medal 2.90 1.98 -2.97 red-rib)
   (medal 3.12 1.92 -2.97 blue-rib)
   (medal 3.34 2.00 -2.97 red-rib)
   ; the poster that has stopped working
   (wsign {:text "KEEP GOING" :size [1.30 0.52 0.04] :at [-2.55 2.75 -2.98]
           :bg (rgb "#e9dfc8") :fg (rgb "#5a4a6a") :border (rgb "#5a4a6a") :outline 0.5})
   ; door, rug, the floor of someone busy
   (wbox [0.08 2.50 1.12] {:base [3.48 0 0.35] :mat wood :outline 0.6})
   (wsphere {:r 0.055 :at [3.40 1.12 -0.05] :mat gold})
   (wbox [2.30 0.014 1.60] {:base [0.20 0.004 -0.30] :rot [0 -4 0] :mat rug})
   (wsphere {:r 0.34 :scale [1.1 0.42 0.9] :at [-3.0 0.12 -0.55] :mat blue-rib})
   (wsphere {:r 0.28 :scale [1.0 0.45 1.0] :at [-2.65 0.11 -0.25] :mat sheet})
   (book-stack [1.55 0.0 -1.05] 4)
   (book-stack [-3.1 0.0 0.65] 8)])

;; ── Campus ───────────────────────────────────────────────────────────────

(defn window-at [x y z]
  (wgroup {:at [x y z]}
    (wbox [1.02 1.30 0.10] {:at [0 0 0] :mat stone :outline 0.55})
    (wbox [0.82 1.10 0.14] {:at [0 0 0.01] :mat glass :outline 0.45})
    (wbox [0.05 1.10 0.18] {:at [0 0 0.01] :mat stone :outline false})
    (wbox [1.16 0.10 0.26] {:at [0 -0.68 0.06] :mat stone :outline 0.45})))

(defn tree [x z s leaf]
  (wgroup {:at [x 0 z]}
    (wcyl {:r (* s 0.18) :rt (* s 0.12) :h (* s 1.7) :sides 9 :base [0 0 0] :mat trunk :outline 0.65})
    (wsphere {:r (* s 0.98) :at [0 (* s 2.35) 0] :mat leaf :outline 0.85})
    (wsphere {:r (* s 0.68) :at [(* s 0.62) (* s 1.98) (* s 0.18)] :mat leaf :outline 0.75})
    (wsphere {:r (* s 0.64) :at [(* s -0.58) (* s 2.05) (* s -0.1)] :mat leaf :outline 0.75})))

(defn lamp-post [x z word]
  (wgroup {:at [x 0 z]}
    (wcyl {:r 0.075 :rt 0.06 :h 3.5 :sides 9 :base [0 0 0] :mat iron :outline 0.65})
    (wsphere {:r 0.20 :at [0 3.62 0] :mat lamp-lit})
    (wbox [0.76 0.05 0.05] {:at [0.38 3.10 0] :mat iron :outline 0.4})
    (wsign {:text word :size [1.20 0.52 0.05] :at [0.68 2.76 0]
            :bg (rgb "#4a5f8c") :fg (rgb "#f6efdc") :border (rgb "#f6efdc") :outline 0.5})))

(defn bench [x z]
  (wgroup {:at [x 0 z]}
    (wbox [1.5 0.08 0.46] {:base [0 0.42 0] :mat wood :outline 0.55})
    (wbox [1.5 0.40 0.07] {:base [0 0.56 -0.24] :mat wood :outline 0.55})
    (for [dx [-0.62 0.62]] (wbox [0.08 0.44 0.42] {:base [dx 0 0] :mat iron :outline 0.45}))))

(defn residence-hall []
  [(wbox [9.4 7.0 5.6] {:base [0 0 -7.9] :mat brick :outline 0.75})
   (wbox [9.8 0.36 6.0] {:base [0 7.0 -7.9] :mat stone :outline 0.7})
   (wbox [9.6 0.30 5.8] {:base [0 0 -7.9] :mat stone2 :outline 0.55})
   (for [wx [-3.3 -1.1 1.1 3.3]
         wy [4.1 5.8]]
     (window-at wx wy -5.08))
   (for [wx [-3.3 3.3]] (window-at wx 1.9 -5.08))
   ; doorway: a dark hall behind where the door swings
   (wbox [1.62 2.76 0.10] {:base [0 0.2 -5.10] :mat stone :outline 0.65})
   (wbox [1.30 2.52 0.12] {:base [0 0.2 -5.085] :mat dark :outline 0.4})
   (wbox [2.30 0.18 1.00] {:base [0 3.02 -4.65] :mat slate :outline 0.65})
   (wsign {:text "RESIDENCE HALL B" :size [2.26 0.38 0.06] :at [0 3.40 -4.12]
           :bg (rgb "#ece3cc") :fg (rgb "#3a2f28") :border (rgb "#3a2f28") :outline 0.5})
   (wbox [2.40 0.20 1.10] {:base [0 0 -4.55] :mat stone :outline 0.6 :shadow-plane true})])

(defn lecture-hall []
  [(wbox [14.0 8.2 5.4] {:base [0 0 -10.3] :mat stone2 :outline 0.75})
   (wbox [14.5 0.40 5.9] {:base [0 8.2 -10.3] :mat stone :outline 0.7})
   ; six steps, each a slab running back to the wall
   (for [i (range 6)
         :let [front (- -2.2 (* i 0.5))
               depth (- front -7.6)]]
     (wbox [8.4 0.22 depth] {:base [0 (* i 0.22) (- front (* depth 0.5))] :mat stone :outline 0.6 :shadow-plane true}))
   (for [side [-4.5 4.5]]
     (wbox [0.60 1.55 5.4] {:base [side 0 -4.9] :mat stone2 :outline 0.65}))
   (for [x [-3.5 -1.75 1.75 3.5]]
     (wgroup {:at [x 1.32 -5.9]}
       (wbox [0.74 0.20 0.74] {:base [0 0 0] :mat stone :outline 0.55})
       (wcyl {:r 0.27 :rt 0.23 :h 4.0 :sides 16 :base [0 0.20 0] :mat stone :outline 0.7})
       (wbox [0.70 0.20 0.70] {:base [0 4.20 0] :mat stone :outline 0.55})))
   (wbox [9.0 0.80 2.3] {:base [0 5.72 -6.65] :mat stone :outline 0.7})
   (wbox [9.6 0.24 2.6] {:base [0 6.52 -6.65] :mat slate :outline 0.65})
   (wsign {:text "LECTURE HALL" :size [4.4 0.62 0.08] :at [0 6.12 -5.45]
           :bg (rgb "#e6dcc6") :fg (rgb "#3a342a") :border (rgb "#8d8168") :outline 0.4})
   (wbox [2.60 3.55 0.12] {:base [0 1.32 -7.56] :mat wood :outline 0.65})
   (wbox [2.20 3.25 0.14] {:base [0 1.32 -7.54] :mat dark :outline 0.45})
   (for [x [-5.6 -4.0 4.0 5.6]
         y [2.6 5.2]]
     (wgroup {:at [x y -7.56]} (window-at 0 0 0)))])

(defworld :world/towards-campus
  {:name "Towards What? — Dorm and Campus"
   :sky (rgb "#8fb0cc")
   :shadow-color (rgb "#2c2c46")
   :shadow-opacity 0.26
   :outline-scale 0.62
   :bounds [-20 104 -30 66]
   :spawns
   {:p1           {:at [0 0.1 0] :yaw 90}
    :p2           {:at [4 0.1 0] :yaw -90}
    :ai1          {:at [-3 0.1 0] :yaw 90}
    :ai2          {:at [8 0.1 0] :yaw -90}
    :preview1     {:at [-2 0.1 1] :yaw 25}
    :preview2     {:at [2 0.1 1] :yaw -25}
    :preview-solo {:at [0 0.1 1] :yaw 15}}

   :blocks
   [(wgroup {:at [0 0 60]} (dorm-room))

    ;; ground and the long walk
    (wbox [170 0.20 80] {:base [40 -0.20 -8] :mat grass :shadow-plane true})
    (wbox [112 0.04 3.4] {:base [40 0 0] :mat paving :shadow-plane true})
    (for [i (range 56)]
      (wbox [0.05 0.006 3.3] {:base [(+ -15 (* i 2)) 0.038 0] :mat joint-m}))
    (wbox [1.9 0.036 3.2] {:base [-3 0 -2.9] :mat paving :shadow-plane true})
    (wbox [10.0 0.038 1.2] {:base [84 0 -1.9] :mat paving :shadow-plane true})

    (wgroup {:at [-3 0 0]} (residence-hall))
    (wgroup {:at [84 0 0]} (lecture-hall))

    ;; what goes by
    (for [i (range 13)
          :let [x (+ 5 (* i 5.6))]]
      [(tree x (- -4.6 (* (mod i 3) 1.3)) (+ 0.92 (* (mod (* i 7) 4) 0.12)) (if (= (mod i 4) 2) leaf-b leaf-a))
       (tree (+ x 2.7) (+ 8.4 (* (mod (* i 5) 3) 1.2)) (+ 0.8 (* (mod i 3) 0.14)) (if (= (mod i 5) 1) leaf-b leaf-a))])
    (for [i (range 8)]
      (lamp-post (+ 4 (* i 9.5)) -2.35 (if (even? i) "ONWARD" "EXCEL")))
    (for [x [12 31 50 69]] (bench x -3.0))
    (tree -11 -4.5 1.15 leaf-b)
    (tree 3.6 -6.8 1.05 leaf-a)
    (tree 74 -5.5 1.1 leaf-b)
    (tree 95 -4.8 1.2 leaf-a)

    ;; the rest of the university, behind
    (for [i (range 15)
          :let [x (+ -14 (* i 8.4))
                h (+ 4.2 (* (mod (* i 5) 7) 0.85))]]
      (wgroup {:at [x 0 (- -19 (* (mod i 3) 2.2))]}
        (wbox [6.2 h 4] {:base [0 0 0] :mat (if (even? i) far-a far-b)})
        (wbox [6.5 0.3 4.3] {:base [0 h 0] :mat slate :outline 0.4})))
    (for [i (range 9)]
      (wbox [7.0 (+ 3.0 (* (mod (* i 3) 5) 0.7)) 4] {:base [(+ -12 (* i 13.5)) 0 24] :mat (if (even? i) far-b far-a)}))]})
`;
