/**
 * The one person in "Towards What?", a student with knees and elbows so they
 * can sit with their head in their hands, and the film's sounds. Their face
 * isn't here: it's a drawn prop in the scene, worn on the :head joint.
 */
export const TOWARDS_CAST_SCL = `
(ns towards.cast)

;; ── Sounds ───────────────────────────────────────────────────────────────

(defsound :sound/dorm-alarm
  {:duration 0.55
   :layers [{:osc :square :freq [1046 1046] :curve :linear :filter {:type :lowpass :freq [2600 2600]}
             :env {:a 0.003 :d 0.16 :s 0.0} :gain 0.22}
            {:osc :square :freq [784 784] :curve :linear :filter {:type :lowpass :freq [2000 2000]}
             :env {:a 0.12 :d 0.30 :s 0.0} :gain 0.18}]})

(defsound :sound/low-breath
  {:duration 1.4
   :layers [{:osc :noise :filter {:type :bandpass :freq [620 260]} :env {:a 0.4 :d 0.9 :s 0.0} :gain 0.22}]})

;; A held low chord under the question.
(defsound :sound/hollow
  {:duration 3.8
   :layers [{:osc :sine :freq [146.83 146.83] :curve :linear :env {:a 1.1 :d 2.5 :s 0.2} :gain 0.26}
            {:osc :sine :freq [220.0 220.0] :curve :linear :env {:a 1.3 :d 2.3 :s 0.2} :gain 0.16}
            {:osc :triangle :freq [329.63 327.0] :curve :linear :filter {:type :lowpass :freq [600 500]}
             :env {:a 1.5 :d 2.0 :s 0.15} :gain 0.10}]})

(defsound :sound/clock-tick
  {:duration 0.06
   :layers [{:osc :triangle :freq [1500 520] :curve :exp :env {:a 0.001 :d 0.035 :s 0.0} :gain 0.30}]})

(defsound :sound/jolt
  {:duration 0.5
   :layers [{:osc :noise :filter {:type :bandpass :freq [300 1900]} :env {:a 0.03 :d 0.4 :s 0.0} :gain 0.45}
            {:osc :triangle :freq [220 520] :curve :exp :env {:a 0.01 :d 0.25 :s 0.0} :gain 0.25}]})

(defsound :sound/door-bang
  {:duration 0.45
   :layers [{:osc :sine :freq [130 52] :curve :exp :env {:a 0.002 :d 0.36 :s 0.0} :gain 0.75}
            {:osc :noise :filter {:type :lowpass :freq [1400 220]} :env {:a 0.001 :d 0.16 :s 0.0} :gain 0.5}]})

(defsound :sound/board-clack
  {:duration 0.16
   :layers [{:osc :noise :filter {:type :bandpass :freq [2100 900]} :env {:a 0.001 :d 0.09 :s 0.0} :gain 0.75}
            {:osc :triangle :freq [310 140] :curve :exp :env {:a 0.001 :d 0.09 :s 0.0} :gain 0.5}]})

(defsound :sound/wheels
  {:duration 3.2
   :layers [{:osc :noise :filter {:type :bandpass :freq [430 520]} :env {:a 0.35 :d 2.7 :s 0.35} :gain 0.34}
            {:osc :noise :filter {:type :highpass :freq [3600 3900]} :env {:a 0.5 :d 2.4 :s 0.25} :gain 0.06}]})

(defsound :sound/footstep
  {:duration 0.14
   :layers [{:osc :noise :filter {:type :lowpass :freq [900 260]} :env {:a 0.002 :d 0.1 :s 0.0} :gain 0.45}
            {:osc :sine :freq [110 66] :curve :exp :env {:a 0.002 :d 0.09 :s 0.0} :gain 0.35}]})

(defsound :sound/campus-bell
  {:duration 3.4
   :layers [{:osc :sine :freq [523.25 523.25] :curve :linear :env {:a 0.004 :d 3.1 :s 0.0} :gain 0.30}
            {:osc :sine :freq [1046.5 1044] :curve :linear :env {:a 0.003 :d 1.8 :s 0.0} :gain 0.12}
            {:osc :triangle :freq [1318.5 1316] :curve :linear :env {:a 0.002 :d 1.1 :s 0.0} :gain 0.07}]})

;; ── The student ──────────────────────────────────────────────────────────

(def skin    {:color (rgb "#e3ac87") :shade (rgb "#bb8168") :ink (rgb "#4c2c20") :rim 0.20})
(def hair    {:color (rgb "#4b3428") :shade (rgb "#31211b") :ink (rgb "#170e0a") :rim 0.30})
(def hoodie  {:color (rgb "#5f7891") :shade (rgb "#42566e") :ink (rgb "#192433") :rim 0.26})
(def trim    {:color (rgb "#d9dee6") :shade (rgb "#a9b2bf") :ink (rgb "#2b3340") :rim 0.18})
(def jeans   {:color (rgb "#374157") :shade (rgb "#252d3f") :ink (rgb "#0f1320") :rim 0.20})
(def sneaker {:color (rgb "#ece7dc") :shade (rgb "#bdb6a9") :ink (rgb "#33302a") :rim 0.18})
(def sole    {:color (rgb "#a8573f") :shade (rgb "#7e3d2c") :ink (rgb "#2e130c")})
(def pack    {:color (rgb "#cf9a3c") :shade (rgb "#9c7026") :ink (rgb "#3a280a") :rim 0.24})

(defn arm [side-name x flip]
  (part (keyword (str "sam-upper-" side-name))
    {:form (paint hoodie (capsule {:from [0 0 0] :to [x -0.32 0] :r 0.088}))}
    (joint (keyword (str "elbow-" side-name)) {:at [x -0.32 0] :role :prop :bend [-150 0]}
      (part (keyword (str "sam-fore-" side-name))
        {:form (union
                 (paint hoodie (capsule {:from [0 0 0] :to [0 -0.31 0] :r 0.078}))
                 (paint trim (at [0 -0.325 0] (cylinder {:r 0.082 :h 0.05 :round 0.02})))
                 (paint skin
                   (smooth-union 0.03
                     (at [0 -0.42 0] (ellipsoid [0.068 0.098 0.056]))
                     (at [(* flip -0.062) -0.39 0.025] (ellipsoid [0.030 0.052 0.030])))))}
        (socket (keyword (str "hand-" side-name)) {:at [0 -0.42 0] :r 0.056})))))

(defn leg [side-name]
  (part (keyword (str "sam-thigh-" side-name))
    {:form (paint jeans (capsule {:from [0 0 0] :to [0 -0.43 0] :r 0.112}))}
    (joint (keyword (str "knee-" side-name)) {:at [0 -0.43 0] :role :prop :bend [0 150]}
      (part (keyword (str "sam-shin-" side-name))
        {:form (union
                 (paint jeans (capsule {:from [0 0 0] :to [0 -0.37 0] :r 0.094}))
                 (paint sneaker (at [0 -0.435 0.065] (box [0.19 0.125 0.33] {:round 0.058})))
                 (paint sole (at [0 -0.495 0.065] (box [0.20 0.045 0.34] {:round 0.02}))))}
        (socket (keyword (str "foot-" side-name)) {:at [0 -0.5175 0.065]})))))

;; ── Ways of holding oneself ──────────────────────────────────────────────
;; These say where things go; the joints are worked out from the rig. Where a
;; seat is, how long an arm is or how big the head is can change and the pose
;; still means the same.

;; Soles flat on the floor ahead, knees forward and up.
(def feet-planted
  {:foot-left  (reach (ground (here [0.17 0 0.50])) {:knee (here [0.25 1.2 1.3])})
   :foot-right (reach (ground (here [-0.17 0 0.50])) {:knee (here [-0.25 1.2 1.3])})})

;; On the edge of something at a place, hands resting on the thighs.
(defn sit-on [seat]
  (merge feet-planted
    {:pin {:seat seat} :chest [24 0 0] :head [14 0 0]
     :hand-left  (reach (my :leg-left [-0.02 -0.38 0.17]) {:elbow (here [0.75 1.15 -0.05])})
     :hand-right (reach (my :leg-right [0.02 -0.38 0.17]) {:elbow (here [-0.75 1.15 -0.05])})}))

;; Sitting, elbows on knees, holding some part of the head. The chest leans as
;; far as it takes for both to happen at once.
(defn elbows-on-knees [seat part x y z]
  (merge (sit-on seat)
    {:free {:chest [18 52]}
     :hand-left  (reach (my part [x y z]) {:elbow (my :knee-left [0.0 0.15 -0.07])})
     :hand-right (reach (my part [(- 0 x) y z]) {:elbow (my :knee-right [0.0 0.15 -0.07])})}))

(defn face-in-hands [seat]
  (merge (elbows-on-knees seat :face 0.108 -0.005 0.058) {:head [10 0 0]}))
(defn chin-on-hands [seat]
  (merge (elbows-on-knees seat :chin 0.085 -0.035 0.055) {:head [-14 0 0]}))

;; On both feet, where the actor is.
(def standing
  {:chest [3 0 0] :arm-left [0 0 8] :arm-right [0 0 -8]
   :foot-left  (reach (ground (here [0.14 0 0.03])) {:knee (here [0.15 0.6 1.5])})
   :foot-right (reach (ground (here [-0.14 0 0.03])) {:knee (here [-0.15 0.6 1.5])})})

;; ── Held shapes ──────────────────────────────────────────────────────────
;; Where nothing is being touched, plain joint angles say it best.
(def lie-pose {:arm-left [0 0 9] :arm-right [0 0 -9] :leg-left [0 0 3] :leg-right [0 0 -3]})
(def stand-pose {:arm-left [0 0 8] :arm-right [0 0 -8] :chest [3 0 0]})
;; Balanced on a board.
(def ride-pose
  {:leg-left [-14 0 17] :leg-right [-14 0 -17] :knee-left [30 0 0] :knee-right [30 0 0]
   :chest [14 0 0] :head [-6 0 0]
   :arm-left [-12 0 46] :arm-right [8 0 -38] :elbow-left [-34 0 0] :elbow-right [-26 0 0]})
;; Holding a board by the middle, at the side.
(def carry-pose {:arm-right [-8 0 -14] :elbow-right [-38 0 0] :arm-left [0 0 8] :chest [3 0 0]})

(defbeing :being/student
  {:name "Student"
   :tags #{:friendly :student}
   :stats {:hp 100 :poise 40 :armor 0 :speed 5.0 :run-mult 1.4 :turn-rate 420 :jump-speed 7.0 :radius 0.45 :mass 60 :faction :neutral}
   :locomotion {:gait :biped :stride 1.5 :step-height 0.26}
   :poses {:lie lie-pose :stand stand-pose :ride ride-pose :carry carry-pose}

   :body
   (part :torso
     {:role :torso :mass 36
      :form (paint jeans (at [0 0.975 0] (box [0.44 0.22 0.29] {:round 0.095})))}
     (socket :seat {:at [0 0.865 -0.04]})

     (joint :chest {:at [0 1.04 0] :role :prop}
       (part :sam-chest
         {:form (union
                  (paint hoodie
                    (smooth-union 0.07
                      (at [0 0.27 0] (taper {:axis :y :from 0.88 :to 1.08} (box [0.55 0.56 0.33] {:round 0.15})))
                      (at [0 0.51 -0.14] (ellipsoid [0.20 0.10 0.12]))))
                  (paint trim (at [0 0.015 0] (box [0.47 0.07 0.31] {:round 0.03})))
                  (paint trim (mirror :x (capsule {:from [0.06 0.50 0.17] :to [0.075 0.30 0.185] :r 0.012}))))}

         (joint :head {:at [0 0.58 0] :role :head}
           (part :sam-head
             {:form (union
                      (paint skin
                        (union
                          (capsule {:from [0 -0.02 0] :to [0 0.10 0] :r 0.082})
                          (at [0 0.33 0] (box [0.49 0.51 0.43] {:round 0.15}))
                          (mirror :x (at [0.252 0.30 -0.02] (ellipsoid [0.040 0.072 0.052])))))
                      (paint hair
                        (smooth-union 0.045
                          (at [0 0.585 -0.025] (box [0.53 0.14 0.47] {:round 0.07}))
                          (at [0 0.44 -0.20] (box [0.53 0.34 0.13] {:round 0.062}))
                          (mirror :x (at [0.237 0.47 -0.05] (box [0.07 0.22 0.28] {:round 0.032})))
                          (capsule {:from [0.04 0.62 0.12] :to [0.17 0.69 0.20] :r 0.050})
                          (capsule {:from [-0.06 0.63 0.10] :to [-0.12 0.72 0.13] :r 0.045})
                          (capsule {:from [-0.12 0.58 0.19] :to [-0.22 0.53 0.24] :r 0.045})
                          (capsule {:from [0.02 0.64 -0.08] :to [0.10 0.73 -0.13] :r 0.042}))))}
             (socket :face {:at [0 0.315 0.222]})
             (socket :chin {:at [0 0.12 0.19]})))

         (joint :pack {:at [0 0.28 -0.17] :role :prop}
           (part :sam-pack
             {:form (union
                      (paint pack (at [0 -0.02 -0.13] (box [0.42 0.46 0.22] {:round 0.10})))
                      (paint pack (at [0 -0.11 -0.25] (box [0.30 0.20 0.07] {:round 0.03})))
                      (paint jeans (mirror :x (capsule {:from [0.17 0.20 -0.06] :to [0.19 0.28 0.17] :r 0.028})))
                      (paint jeans (mirror :x (capsule {:from [0.19 0.28 0.17] :to [0.19 -0.20 0.20] :r 0.025}))))}))

         (joint :arm-left {:at [0.325 0.46 0] :role :arm-left :side :left :phase 0.0}
           (arm "left" 0.02 1))
         (joint :arm-right {:at [-0.325 0.46 0] :role :arm-right :side :right :phase 0.5}
           (arm "right" -0.02 -1))))

     (joint :leg-left {:at [0.135 0.93 0] :role :leg :side :left :phase 0.0}
       (leg "left"))
     (joint :leg-right {:at [-0.135 0.93 0] :role :leg :side :right :phase 0.5}
       (leg "right")))})
`;
