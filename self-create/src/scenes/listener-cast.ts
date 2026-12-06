/**
 * The people of "The Listener", and its sounds. Everyone in the village is one
 * rig, `villager`, dressed from a map of colours: a short robe over leggings, a
 * sash, straw sandals. Colour matters in a print only as how dark it is, so each
 * person is given a tone, from the scholar's near-black to a child's pale cotton.
 * Their faces aren't here: they're drawn props in the scene, worn on the :head.
 *
 * The box speaks two words, a green one and a red one. They are close in pitch:
 * near enough that nobody in the film can tell them apart, and far enough that
 * you, listening, might.
 */
export const LISTENER_CAST_SCL = `
(ns listener.cast)

;; ── Sounds ───────────────────────────────────────────────────────────────

;; The box's two words: nearly the same bell, a little under a quarter tone apart.
(defsound :sound/word-green
  {:duration 1.6
   :layers [{:osc :sine :freq [392 392] :curve :linear :env {:a 0.006 :d 1.4 :s 0.0} :gain 0.30}
            {:osc :sine :freq [784 783] :curve :linear :env {:a 0.004 :d 0.8 :s 0.0} :gain 0.10}
            {:osc :triangle :freq [1176 1176] :curve :linear :env {:a 0.003 :d 0.4 :s 0.0} :gain 0.035}]})

(defsound :sound/word-red
  {:duration 1.6
   :layers [{:osc :sine :freq [404 404] :curve :linear :env {:a 0.006 :d 1.4 :s 0.0} :gain 0.30}
            {:osc :sine :freq [808 806] :curve :linear :env {:a 0.004 :d 0.8 :s 0.0} :gain 0.10}
            {:osc :triangle :freq [1212 1212] :curve :linear :env {:a 0.003 :d 0.4 :s 0.0} :gain 0.035}]})

;; A string plucked, for a song sung in the evenings. Pitch it with :pitch.
(defsound :sound/pluck
  {:duration 1.2
   :layers [{:osc :triangle :freq [293.66 293.66] :curve :linear :env {:a 0.002 :d 0.9 :s 0.0} :gain 0.22}
            {:osc :sine :freq [587.33 586] :curve :linear :env {:a 0.002 :d 0.4 :s 0.0} :gain 0.07}]})

(defsound :sound/hollow
  {:duration 4.2
   :layers [{:osc :sine :freq [98.0 98.0] :curve :linear :env {:a 1.2 :d 2.8 :s 0.2} :gain 0.24}
            {:osc :sine :freq [146.83 146.0] :curve :linear :env {:a 1.4 :d 2.6 :s 0.2} :gain 0.14}
            {:osc :triangle :freq [196.0 195.0] :curve :linear :filter {:type :lowpass :freq [500 400]}
             :env {:a 1.6 :d 2.2 :s 0.15} :gain 0.07}]})

(defsound :sound/wind
  {:duration 4.0
   :layers [{:osc :noise :filter {:type :bandpass :freq [300 520]} :env {:a 1.4 :d 2.4 :s 0.2} :gain 0.10}]})

(defsound :sound/sweep
  {:duration 0.5
   :layers [{:osc :noise :filter {:type :bandpass :freq [2400 1500]} :env {:a 0.12 :d 0.35 :s 0.0} :gain 0.16}]})

(defsound :sound/step
  {:duration 0.14
   :layers [{:osc :noise :filter {:type :lowpass :freq [700 240]} :env {:a 0.002 :d 0.1 :s 0.0} :gain 0.32}
            {:osc :sine :freq [96 58] :curve :exp :env {:a 0.002 :d 0.09 :s 0.0} :gain 0.22}]})

(defsound :sound/water
  {:duration 4.0
   :layers [{:osc :noise :filter {:type :bandpass :freq [900 1300]} :env {:a 0.8 :d 3.0 :s 0.4} :gain 0.07}]})

(defsound :sound/knock-wood
  {:duration 0.16
   :layers [{:osc :triangle :freq [420 190] :curve :exp :env {:a 0.001 :d 0.1 :s 0.0} :gain 0.5}]})

(defsound :sound/snap
  {:duration 0.4
   :layers [{:osc :noise :filter {:type :bandpass :freq [3200 700]} :env {:a 0.001 :d 0.18 :s 0.0} :gain 0.55}
            {:osc :triangle :freq [240 70] :curve :exp :env {:a 0.001 :d 0.25 :s 0.0} :gain 0.35}]})

(defsound :sound/murmur
  {:duration 2.4
   :layers [{:osc :noise :filter {:type :bandpass :freq [380 460]} :env {:a 0.5 :d 1.8 :s 0.2} :gain 0.07}]})

;; ── Colours: cloth, skin and hair, each as a tone ────────────────────────

(defn cloth [hex] {:color (rgb hex) :rim 0.14})
(def skin   {:color (rgb "#e8bf9c") :shade (rgb "#c28f72") :ink (rgb "#4c2c20") :rim 0.2})
(def straw  {:color (rgb "#d8be82") :shade (rgb "#a8905c") :ink (rgb "#3d3014") :rim 0.2})
(def zori   {:color (rgb "#b99a64") :rim 0.1})

;; ── One rig for the village ──────────────────────────────────────────────
;; c: :robe :sash :legs :hair, and :hem (how far down the robe goes), :hat,
;; :knot (a topknot), :bun (hair up), :buns (two, a girl's).

(defn arm [c side-name x flip]
  (part (keyword (str "up-" side-name))
    {:form (paint (cloth (get c :robe)) (capsule {:from [0 0 0] :to [x -0.32 0] :r 0.10}))}
    (joint (keyword (str "elbow-" side-name)) {:at [x -0.32 0] :role :prop :bend [-150 0]}
      (part (keyword (str "fore-" side-name))
        {:form (union
                 (paint (cloth (get c :robe)) (capsule {:from [0 0 0] :to [0 -0.31 0] :r 0.092}))
                 (paint skin
                   (smooth-union 0.03
                     (at [0 -0.42 0] (ellipsoid [0.068 0.098 0.056]))
                     (at [(* flip -0.062) -0.39 0.025] (ellipsoid [0.030 0.052 0.030])))))}
        (socket (keyword (str "hand-" side-name)) {:at [0 -0.42 0] :r 0.056})))))

(defn leg [c side-name]
  (part (keyword (str "thigh-" side-name))
    {:form (paint (cloth (get c :legs)) (capsule {:from [0 0 0] :to [0 -0.43 0] :r 0.10}))}
    (joint (keyword (str "knee-" side-name)) {:at [0 -0.43 0] :role :prop :bend [0 150]}
      (part (keyword (str "shin-" side-name))
        {:form (union
                 (paint (cloth (get c :legs)) (capsule {:from [0 0 0] :to [0 -0.37 0] :r 0.082}))
                 (paint skin (at [0 -0.40 0.01] (capsule {:from [0 0 0] :to [0 -0.06 0.02] :r 0.052})))
                 (paint zori (at [0 -0.475 0.07] (box [0.15 0.05 0.31] {:round 0.02}))))}
        (socket (keyword (str "foot-" side-name)) {:at [0 -0.5 0.065]})))))

(defn hair-form [c]
  (paint {:color (rgb (get c :hair)) :rim 0.2}
    (smooth-union 0.045
      (at [0 0.585 -0.025] (box [0.53 0.14 0.47] {:round 0.07}))
      (at [0 0.44 -0.20] (box [0.53 0.34 0.13] {:round 0.062}))
      (mirror :x (at [0.237 0.47 -0.05] (box [0.07 0.22 0.28] {:round 0.032})))
      (if (get c :knot false)
        (capsule {:from [0 0.62 -0.05] :to [0 0.78 0.0] :r 0.075})
        (at [0 0.60 0] (box [0.2 0.05 0.2] {:round 0.02})))
      (if (get c :bun false)
        (at [0 0.70 -0.14] (ellipsoid [0.17 0.15 0.15]))
        (at [0 0.60 -0.12] (box [0.2 0.05 0.2] {:round 0.02})))
      (if (get c :buns false)
        (mirror :x (at [0.27 0.60 -0.02] (ellipsoid [0.12 0.12 0.12])))
        (at [0 0.60 -0.05] (box [0.2 0.05 0.2] {:round 0.02}))))))

(defn villager [c]
  (let [hem (get c :hem 0.66)
        robe (cloth (get c :robe))]
    (part :torso
      {:role :torso :mass 36
       :form (union
               (paint (cloth (get c :legs)) (at [0 0.975 0] (box [0.44 0.22 0.29] {:round 0.095})))
               ;; the skirts of the robe, flared, as far down as the hem
               (paint robe (at [0 (/ (+ 1.04 hem) 2) 0]
                             (taper {:axis :y :from 1.28 :to 1.0} (box [0.50 (- 1.04 hem) 0.33] {:round 0.10}))))
               (paint (cloth (get c :sash)) (at [0 1.02 0] (box [0.48 0.11 0.32] {:round 0.04}))))}
      (socket :seat {:at [0 0.865 -0.04]})

      (joint :chest {:at [0 1.04 0] :role :prop}
        (part :chest
          {:form (union
                   (paint robe
                     (smooth-union 0.07
                       (at [0 0.27 0] (taper {:axis :y :from 0.88 :to 1.08} (box [0.52 0.56 0.33] {:round 0.15})))
                       (at [0 0.51 -0.12] (ellipsoid [0.18 0.10 0.12]))))
                   ;; the crossed collar, a pale V
                   (paint (cloth (get c :collar "#e4dcc4"))
                     (mirror :x (capsule {:from [0.05 0.54 0.16] :to [0.012 0.22 0.18] :r 0.022})))
                   ;; the knot of the sash at the back
                   (paint (cloth (get c :sash)) (at [0 0.03 -0.19] (box [0.26 0.12 0.07] {:round 0.03}))))}

          (joint :head {:at [0 0.58 0] :role :head}
            (part :head
              {:form (union
                       (paint skin
                         (union
                           (capsule {:from [0 -0.02 0] :to [0 0.10 0] :r 0.082})
                           (at [0 0.33 0] (box [0.49 0.51 0.43] {:round 0.15}))
                           (mirror :x (at [0.252 0.30 -0.02] (ellipsoid [0.040 0.072 0.052])))))
                       (hair-form c)
                       (if (get c :hat false)
                         (paint straw (at [0 0.57 0.0] (cone {:r 0.58 :h 0.26})))
                         (paint skin (at [0 0.3 0] (sphere 0.02)))))}
              (socket :face {:at [0 0.315 0.222]})
              (socket :chin {:at [0 0.12 0.19]})))

          (joint :arm-left {:at [0.325 0.46 0] :role :arm-left :side :left :phase 0.0}
            (arm c "left" 0.02 1))
          (joint :arm-right {:at [-0.325 0.46 0] :role :arm-right :side :right :phase 0.5}
            (arm c "right" -0.02 -1))))

      (joint :leg-left {:at [0.135 0.93 0] :role :leg :side :left :phase 0.0}
        (leg c "left"))
      (joint :leg-right {:at [-0.135 0.93 0] :role :leg :side :right :phase 0.5}
        (leg c "right")))))

(defn person [id nm c]
  (defbeing id
    {:name nm
     :tags #{:friendly :villager}
     :stats {:hp 100 :poise 40 :armor 0 :speed 3.0 :run-mult 1.4 :turn-rate 420 :jump-speed 6.0 :radius 0.45 :mass 60 :faction :neutral}
     :locomotion {:gait :biped :stride 1.3 :step-height 0.22}
     :poses {:stand {:chest [3 0 0] :arm-left [0 0 8] :arm-right [0 0 -8]}}
     :body (villager c)}))

;; ── The village ──────────────────────────────────────────────────────────
;; Tones: how dark each reads in the print. Haru goes from pale cotton as a
;; child to a faded indigo as an old man.

(def sumi "#262028")
(def grey "#bdb8b2")
(def white "#ece7de")

(person :being/haru "Haru" {:robe "#3a4666" :sash "#d9cba2" :legs "#2d3550" :hair sumi :knot true})
(person :being/haru-child "Haru as a child" {:robe "#a9b3c8" :sash "#e9dfc3" :legs "#c7ccd8" :hair sumi :hem 0.62})
(person :being/haru-old "Haru, old" {:robe "#58668a" :sash "#cdbf98" :legs "#4a5578" :hair grey :knot true})
(person :being/shizu "Shizu" {:robe "#9a5f5a" :sash "#e6d6ab" :legs "#7d4d49" :hair sumi :bun true :hem 0.40})
(person :being/shizu-old "Shizu, old" {:robe "#8a7b8c" :sash "#e0d3b0" :legs "#6e6272" :hair grey :bun true :hem 0.40})
(person :being/mother "Haru's mother" {:robe "#b98a86" :sash "#ece1bf" :legs "#9e726f" :hair sumi :bun true :hem 0.40})
(person :being/grandfather "Grandfather" {:robe "#7a7364" :sash "#d6c9a4" :legs "#5e5849" :hair white :knot true})
(person :being/father "Father" {:robe "#5a5144" :sash "#c9b98c" :legs "#463f34" :hair sumi :knot true})
(person :being/sister "Sister" {:robe "#d3a49a" :sash "#efe6c8" :legs "#c9b0a8" :hair sumi :buns true :hem 0.58})
(person :being/neighbour "Neighbour" {:robe "#6d7a64" :sash "#d3c8a2" :legs "#566150" :hair sumi :knot true})
(person :being/scholar "The scholar" {:robe "#1d2030" :sash "#8c7d58" :legs "#171926" :hair sumi :hat true :hem 0.30 :collar "#a89f86"})
(person :being/boy "A boy" {:robe "#9aa6c2" :sash "#e6dcbc" :legs "#bcc3d4" :hair sumi :hem 0.62})
(person :being/villager "A villager" {:robe "#8a8575" :sash "#d5c9a2" :legs "#6d695c" :hair sumi :knot true})
(person :being/villager-b "A villager" {:robe "#b69a7e" :sash "#e6d9b4" :legs "#8d7761" :hair grey :bun true :hem 0.40})

;; ── Ways of holding oneself ──────────────────────────────────────────────
;; Where things go, with the joints worked out from the rig.

;; Soles flat on the floor ahead, knees forward and up.
(def feet-planted
  {:foot-left  (reach (ground (here [0.17 0 0.50])) {:knee (here [0.25 1.2 1.3])})
   :foot-right (reach (ground (here [-0.17 0 0.50])) {:knee (here [-0.25 1.2 1.3])})})

;; On the edge of something at a place, hands resting on the thighs.
(defn sit-on [seat]
  (merge feet-planted
    {:pin {:seat seat} :chest [14 0 0] :head [6 0 0]
     :hand-left  (reach (my :leg-left [-0.02 -0.38 0.17]) {:elbow (here [0.75 1.15 -0.05])})
     :hand-right (reach (my :leg-right [0.02 -0.38 0.17]) {:elbow (here [-0.75 1.15 -0.05])})}))

;; Sitting, hands in the lap.
(defn sit-still [seat]
  (merge (sit-on seat) {:head [4 0 0]}))

;; On both feet, where the actor is.
(def standing
  {:chest [3 0 0] :arm-left [0 0 8] :arm-right [0 0 -8]
   :foot-left  (reach (ground (here [0.14 0 0.03])) {:knee (here [0.15 0.6 1.5])})
   :foot-right (reach (ground (here [-0.14 0 0.03])) {:knee (here [-0.15 0.6 1.5])})})

(def stand-pose {:arm-left [0 0 8] :arm-right [0 0 -8] :chest [3 0 0]})
;; A bundle held across the shoulder.
(def carry-pose {:arm-right [-120 0 -20] :elbow-right [-110 0 0] :arm-left [0 0 8] :chest [4 0 0]})
;; Lying on a mat, seen from above.
(def lie-pose {:arm-left [0 0 9] :arm-right [0 0 -9] :leg-left [0 0 3] :leg-right [0 0 -3]})
`;
