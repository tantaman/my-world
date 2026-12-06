/**
 * The village of "The Listener": a square with a stone in it, plum trees, and
 * houses whose verandas look onto it; a stream and a rice paddy a little way
 * off; hills behind. The square's middle is the origin. Haru's house stands on
 * its west side, nearest the stone, with its veranda to the east.
 *
 * Colours are for how dark they print: pale ground and walls come out as bare
 * paper, roofs and timber as hatching, and the hills one behind another from
 * heavy to faint.
 */
export const LISTENER_WORLD_SCL = `
(ns listener.world)

;; ── Materials ────────────────────────────────────────────────────────────

(def earth    {:color (rgb "#d2c19b") :shade (rgb "#b3a07a") :outline false :cast-shadow false})
(def packed   {:color (rgb "#dfd0aa") :shade (rgb "#bfae88") :outline false :cast-shadow false})
(def paving   {:color (rgb "#ebe0c2") :shade (rgb "#cdbf9c") :outline false :cast-shadow false})
(def rock     {:color (rgb "#a39c8c") :shade (rgb "#7a7466") :ink (rgb "#2e2a22") :rim 0.14})
(def rock-lit {:color (rgb "#b8b09e") :shade (rgb "#8c8574") :ink (rgb "#2e2a22") :rim 0.14})
(def plaster  {:color (rgb "#ecdfc2") :shade (rgb "#cfc09d") :ink (rgb "#3a2f20") :rim 0.08})
(def timber   {:color (rgb "#5a4636") :shade (rgb "#3d2e22") :ink (rgb "#1c140e") :rim 0.1})
(def thatch   {:color (rgb "#b09a6c") :shade (rgb "#85724a") :ink (rgb "#2a2010") :rim 0.12})
(def tile     {:color (rgb "#6e6c76") :shade (rgb "#4c4b55") :ink (rgb "#16151a") :rim 0.12})
(def paper    {:color (rgb "#f6efd8") :shade (rgb "#e2d8b8") :ink (rgb "#4a3f2a") :emissive (rgb "#f6e8bd") :emissive-strength 0.10 :outline 0.5})
(def paper-lit {:color (rgb "#fff3cf") :shade (rgb "#f4de9c") :ink (rgb "#4a3f2a") :emissive (rgb "#ffe7a0") :emissive-strength 0.7 :outline 0.5})
(def lacquer  {:color (rgb "#3a2a28") :shade (rgb "#241917") :ink (rgb "#0e0807") :rim 0.3})
(def trunk    {:color (rgb "#4c3b30") :shade (rgb "#33271f") :ink (rgb "#17100b")})
(def blossom  {:color (rgb "#f4e8e6") :shade (rgb "#d8c3c3") :ink (rgb "#4a3438") :rim 0.2})
(def leaf     {:color (rgb "#889a6c") :shade (rgb "#627450") :ink (rgb "#232d1a") :rim 0.2})
(def pine     {:color (rgb "#4f6246") :shade (rgb "#38492f") :ink (rgb "#141c10") :rim 0.12})
(def hill-a   {:color (rgb "#6f7e66") :shade (rgb "#55644e") :outline 0.5 :cast-shadow false})
(def hill-b   {:color (rgb "#92a08a") :shade (rgb "#78856f") :outline 0.4 :cast-shadow false})
(def hill-c   {:color (rgb "#b3bdab") :shade (rgb "#9ba693") :outline 0.3 :cast-shadow false})
(def snow     {:color (rgb "#f4efe2") :shade (rgb "#d8d0c0") :outline 0.4 :cast-shadow false})
(def water    {:color (rgb "#e4ebe6") :shade (rgb "#c2cfc9") :outline false :cast-shadow false})
(def sprout   {:color (rgb "#55703f") :shade (rgb "#3d542d") :outline false :cast-shadow false})
(def bamboo   {:color (rgb "#a8a56a") :shade (rgb "#7c7a48") :ink (rgb "#262410") :rim 0.2})

;; ── Things ───────────────────────────────────────────────────────────────

;; A plum tree: a dark crooked trunk, a cloud of blossom.
(defn plum [x z s lean]
  (wgroup {:at [x 0 z] :rot [0 (* lean 40) 0]}
    (wcyl {:r (* s 0.20) :rt (* s 0.13) :h (* s 1.9) :sides 9 :base [0 0 0] :mat trunk :outline 0.7})
    (wcyl {:r (* s 0.11) :rt (* s 0.07) :h (* s 1.5) :sides 8 :base [(* s 0.30) (* s 1.6) 0] :rot [0 0 -38] :mat trunk :outline 0.6})
    (wcyl {:r (* s 0.10) :rt (* s 0.06) :h (* s 1.4) :sides 8 :base [(* s -0.30) (* s 1.7) 0] :rot [0 0 40] :mat trunk :outline 0.6})
    (wsphere {:r (* s 1.15) :scale [1.0 0.78 1.0] :at [0 (* s 3.1) 0] :mat blossom :outline 0.8})
    (wsphere {:r (* s 0.85) :scale [1.0 0.8 1.0] :at [(* s 1.25) (* s 2.75) (* s 0.2)] :mat blossom :outline 0.75})
    (wsphere {:r (* s 0.80) :scale [1.0 0.8 1.0] :at [(* s -1.20) (* s 2.85) (* s -0.2)] :mat blossom :outline 0.75})))

(defn pine-tree [x z s]
  (wgroup {:at [x 0 z]}
    (wcyl {:r (* s 0.16) :rt (* s 0.12) :h (* s 1.6) :sides 8 :base [0 0 0] :mat trunk :outline 0.6})
    (wcyl {:r (* s 1.3) :rt (* s 0.05) :h (* s 2.4) :sides 10 :base [0 (* s 1.0) 0] :mat pine :outline 0.8})
    (wcyl {:r (* s 1.0) :rt (* s 0.05) :h (* s 2.0) :sides 10 :base [0 (* s 2.4) 0] :mat pine :outline 0.8})))

;; A farmhouse whose veranda looks along +X, built about its own middle.
(defn house [x z yaw w d roof]
  (wgroup {:at [x 0 z] :rot [0 yaw 0]}
    (wbox [(- w 0.2) 0.42 (- d 0.2)] {:base [0 0 0] :mat rock :outline 0.5})
    (wbox [(- w 0.5) 2.6 (- d 0.5)] {:base [0 0.4 0] :mat plaster :outline 0.6})
    ;; timber posts, plates, and the sliding paper doors on the veranda side
    (for [dz [-1 1]
          dx [-1 1]]
      (wbox [0.16 2.7 0.16] {:base [(* dx (- (/ w 2) 0.30)) 0.4 (* dz (- (/ d 2) 0.30))] :mat timber :outline 0.5}))
    (wbox [0.18 0.18 (- d 0.4)] {:base [(- (/ w 2) 0.28) 2.92 0] :mat timber :outline 0.5})
    (wbox [0.18 0.14 (- d 0.4)] {:base [(- (/ w 2) 0.28) 0.42 0] :mat timber :outline 0.5})
    (for [i (range 4)
          :let [zc (- (* (+ i 0.5) (/ (- d 1.0) 4)) (/ (- d 1.0) 2))]]
      [(wbox [0.07 2.2 (- (/ (- d 1.0) 4) 0.06)] {:base [(- (/ w 2) 0.30) 0.56 zc] :mat paper :outline 0.4})
       (wbox [0.09 2.2 0.05] {:base [(- (/ w 2) 0.29) 0.56 (+ zc (/ (- d 1.0) 8))] :mat timber :outline false})
       (wbox [0.09 0.05 (- (/ (- d 1.0) 4) 0.06)] {:base [(- (/ w 2) 0.29) 1.3 zc] :mat timber :outline false})
       (wbox [0.09 0.05 (- (/ (- d 1.0) 4) 0.06)] {:base [(- (/ w 2) 0.29) 2.1 zc] :mat timber :outline false})])
    ;; the veranda
    (wbox [1.9 0.14 (- d 0.5)] {:base [(+ (/ w 2) 0.45) 0.42 0] :mat timber :outline 0.55 :shadow-plane true})
    (for [dz [-1 1]]
      (wbox [0.14 0.46 0.14] {:base [(+ (/ w 2) 1.25) 0 (* dz (- (/ d 2) 0.45))] :mat rock :outline 0.4}))
    (for [dz [-1 1]]
      (wbox [0.15 2.9 0.15] {:base [(+ (/ w 2) 1.25) 0.56 (* dz (- (/ d 2) 0.45))] :mat timber :outline 0.5}))
    (wbox [0.2 0.2 (- d 0.3)] {:base [(+ (/ w 2) 1.25) 3.3 0] :mat timber :outline 0.5})
    (wbox [1.0 0.30 0.5] {:base [(+ (/ w 2) 1.9) 0 0] :mat rock-lit :outline 0.5 :shadow-plane true})
    ;; the roof: wide eaves, tapering to a ridge
    (wform (paint roof (taper {:axis :y :from 1.0 :to 0.20} (box [(+ w 3.6) 1.9 (+ d 1.4)] {:round 0.10})))
           {:at [0.5 4.2 0] :res 30 :outline 0.7})))

(defn lantern [x z]
  (wgroup {:at [x 0 z]}
    (wbox [0.50 0.10 0.50] {:base [0 0 0] :mat rock :outline 0.5})
    (wcyl {:r 0.09 :rt 0.08 :h 0.9 :sides 8 :base [0 0.10 0] :mat rock :outline 0.5})
    (wbox [0.44 0.40 0.44] {:base [0 1.0 0] :mat paper-lit :outline 0.55})
    (wbox [0.66 0.10 0.66] {:base [0 1.40 0] :mat rock :outline 0.55})))

;; A hill is a flattened ball.
(defn hill [x z r sy mat]
  (wsphere {:r r :scale [1.0 sy 0.6] :at [x (- (* r sy -0.1) 0.5) z] :mat mat}))

;; ── The village ──────────────────────────────────────────────────────────

(defn square []
  [(wbox [260 0.3 260] {:base [0 -0.3 0] :mat earth :shadow-plane true})
   (wcyl {:r 8.6 :h 0.05 :sides 48 :base [0 -0.03 0] :mat packed :shadow-plane true})
   (wcyl {:r 7.4 :h 0.07 :sides 48 :base [0 -0.03 0] :mat paving :shadow-plane true})
   ;; a ring of darker stones set in the ground round the middle
   (for [i (range 20)
         :let [a (* i 0.314159)]]
     (wbox [0.50 0.06 0.30] {:base [(* 3.4 (cos a)) 0.02 (* 3.4 (sin a))] :rot [0 (- 0 (rad->deg a)) 0] :mat rock-lit :outline false :cast-shadow false}))
   ;; the stone the box was set on
   (wbox [1.70 0.62 1.50] {:base [0 0 0] :rot [0 8 0] :mat rock :outline 0.8 :shadow-plane true})
   (wbox [1.40 0.10 1.20] {:base [0 0.62 0] :rot [0 8 0] :mat rock-lit :outline 0.6})])

(defn stream []
  ;; a stretch of stream with banks, away from the village, where a stone stands in the water
  (wgroup {:at [0 0 -60]}
    (wbox [60 0.4 7] {:base [0 -0.05 -6.5] :mat earth :shadow-plane true})
    (wbox [60 0.4 7] {:base [0 -0.05 6.5] :mat earth :shadow-plane true})
    (wbox [60 0.1 6] {:base [0 -0.06 0] :mat water :shadow-plane true})
    (wsphere {:r 0.8 :scale [1.0 0.7 0.85] :at [0 0.1 0.1] :mat rock :outline 0.8})
    (wsphere {:r 0.5 :scale [1.0 0.6 0.9] :at [-3.2 0.0 -1.3] :mat rock :outline 0.7})
    (wsphere {:r 0.4 :scale [1.0 0.6 0.9] :at [3.6 0.0 1.5] :mat rock :outline 0.7})
    (wsphere {:r 0.55 :scale [1.0 0.6 0.9] :at [-6.0 0.0 1.1] :mat rock :outline 0.7})
    (for [i (range 7)]
      (wcyl {:r 0.03 :rt 0.02 :h (+ 0.9 (* (mod i 3) 0.2)) :sides 6 :base [(+ -7 (* i 2.3)) 0.0 (+ 3.0 (* (mod i 2) 0.3))] :mat bamboo :outline 0.4}))))

(defn paddies []
  ;; a paddy: a sheet of still water with rows of green in it
  (wgroup {:at [0 0 38]}
    (wbox [26 0.12 14] {:base [0 -0.06 0] :mat water :shadow-plane true})
    (wbox [27 0.30 0.5] {:base [0 -0.06 -7.2] :mat earth})
    (wbox [27 0.30 0.5] {:base [0 -0.06 7.2] :mat earth})
    (for [r (range 9)
          c (range 24)]
      (wbox [0.07 0.30 0.07] {:base [(+ -11.5 (* c 1.0)) 0.06 (+ -5.2 (* r 1.3))] :mat sprout}))))

(defworld :world/listener-village
  {:name "The Listener — the village"
   :sky (rgb "#e9dcc0")
   :shadow-color (rgb "#2b2433")
   :shadow-opacity 0.30
   :outline-scale 0.8
   :bounds [-120 120 -120 120]
   :spawns
   {:p1 {:at [0 0.1 8] :yaw 180}
    :p2 {:at [2 0.1 8] :yaw 180}
    :ai1 {:at [-2 0.1 8] :yaw 180}
    :ai2 {:at [4 0.1 8] :yaw 180}
    :preview1 {:at [-1 0.1 8] :yaw 180}
    :preview2 {:at [1 0.1 8] :yaw 180}
    :preview-solo {:at [0 0.1 8] :yaw 180}}

   :blocks
   [(square)
    (stream)
    (paddies)

    ;; the houses: Haru's on the west side, veranda to the square
    (house -11.4 0 0 6.4 5.8 thatch)
    (house 27.0 -7.0 180 6.0 5.2 tile)
    (house 8.0 -26.0 90 6.6 5.6 thatch)
    (house -8.0 26.0 -90 6.0 5.4 tile)
    (house 30.0 16.0 200 5.8 5.0 thatch)
    (house -26.0 -16.0 -30 6.2 5.4 thatch)

    ;; plum trees at the edge of the square, and the one the sandals lean on
    (plum -5.2 -4.8 1.00 0.2)
    (plum 5.6 -4.2 0.95 -0.3)
    (plum -5.8 5.0 1.05 0.5)
    (plum 15.0 13.0 0.92 -0.2)
    (plum 13.0 -1.5 0.85 0.1)
    (plum -17.5 8.0 1.0 0.4)

    ;; pines on the rise behind
    (pine-tree 18 -22 1.6)
    (pine-tree 24 -19 1.3)
    (pine-tree -20 -26 1.5)
    (pine-tree -14 22 1.4)
    (pine-tree 30 4 1.2)

    ;; Haru's basin, a lantern by the stone
    (wgroup {:at [-9.6 0 3.6]}
      (wcyl {:r 0.42 :rt 0.36 :h 0.50 :sides 14 :base [0 0 0] :mat rock :outline 0.7})
      (wcyl {:r 0.34 :rt 0.34 :h 0.04 :sides 14 :base [0 0.50 0] :mat water :outline false :cast-shadow false})
      (wcyl {:r 0.035 :rt 0.035 :h 0.9 :sides 6 :base [0.56 0.0 0.2] :mat bamboo :outline 0.4})
      (wcyl {:r 0.035 :rt 0.035 :h 0.6 :sides 6 :base [0.56 0.9 0.2] :rot [0 0 80] :mat bamboo :outline 0.4}))
    (lantern 6.4 -1.0)

    ;; hills, one behind another
    (hill -60 -100 48 0.62 hill-a)
    (hill 40 -108 56 0.70 hill-a)
    (hill -10 -150 80 0.80 hill-b)
    (hill 100 -130 70 0.65 hill-b)
    (hill -110 -120 60 0.58 hill-b)
    ;; the mountain every map would leave off
    (wcyl {:r 75 :rt 5 :h 78 :sides 9 :base [28 -0.5 -175] :mat hill-a :outline 0.5})
    (wcyl {:r 14 :rt 5.5 :h 20 :sides 9 :base [28 57.5 -175] :mat snow :outline 0.4})
    (hill 20 -210 110 0.92 hill-c)
    (hill -90 -220 90 0.80 hill-c)]})
`;
