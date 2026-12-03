export interface SculptPreset {
  readonly id: string;
  readonly label: string;
  readonly resolution: number;
  readonly source: string;
}

export const SCULPT_PRESETS: readonly SculptPreset[] = [
  {
    id: 'furnace-golem',
    label: 'Furnace Golem',
    resolution: 68,
    source: `; Furnace Golem — inspired by the purple furnace bot!
(def plum  {:color (rgb "#847896") :ink (rgb "#241d2e") :rim 0.4})
(def steel {:color (rgb "#a8a3b3") :ink (rgb "#2a2634") :metallic 0.35 :rim 0.45})
(def coal  {:color (rgb "#2d2633") :ink (rgb "#16111c")})
(def ember {:color (rgb "#ffb71b") :ink (rgb "#4d2700")
            :emissive (rgb "#ff9008") :emissive-strength 0.35})
(def smoke {:color (rgb "#dfe3eb") :ink (rgb "#8c94a8") :rim 0.2})

(def body
  (paint plum
    (smooth-union 0.14
      ; Chunky rounded furnace bell torso
      (taper {:axis :y :from 1.18 :to 0.82}
        (at [0 1.25 0] (box [1.28 1.25 1.05] {:round 0.28})))
      ; Smokestack collar on left shoulder
      (at [0.36 1.98 -0.02] (cylinder {:r 0.24 :h 0.46 :round 0.04}))
      (at [0.36 2.22 -0.02] (torus {:major 0.23 :minor 0.055})))))

; Hollowed furnace mouth with glowing golden slats
(def grate-recess
  (paint coal
    (at [0 0.88 0.50]
      (taper {:axis :y :from 1.15 :to 0.85}
        (box [0.68 0.56 0.16] {:round 0.05})))))

(def grate-bars
  (union
    (for [i (range 4)
          :let [x (lerp -0.21 0.21 (/ i 3.0))]]
      (paint ember
        (at [x 0.86 0.56]
          (box [0.075 0.42 0.08] {:round 0.02}))))
    (paint ember
      (at [0 1.12 0.55] (box [0.54 0.08 0.08] {:round 0.02})))))

; Deadpan grumpy squint eyes
(def eyes
  (mirror :x
    (at [0.27 1.48 0.45]
      (eye {:r 0.145 :pupil 0.54 :lid 0.48 :lid-tilt -6
            :lid-color (rgb "#847896")}))))

; Massive blocky tapered cartoon arms/legs with steel shoulders
(def limbs
  (mirror :x
    (union
      ; Steel shoulder drum
      (paint steel
        (at [0.74 1.18 0.02]
          (rot [0 0 90] (cylinder {:r 0.28 :h 0.34 :round 0.08}))))
      ; Big chunky tapered forearm/foot pillar
      (paint plum
        (at [0.84 0.50 0.05]
          (taper {:axis :y :from 1.18 :to 0.72}
            (box [0.54 0.94 0.56] {:round 0.12}))))
      ; Wrist/elbow groove ring
      (paint coal
        (at [0.81 0.98 0.05] (cylinder {:r 0.21 :h 0.10 :round 0.02}))))))

; Tiny roof antennae
(def antennae
  (paint steel
    (union
      (at [-0.36 2.02 -0.05] (tapered-capsule {:from [0 0 0] :to [-0.04 0.40 0] :r1 0.045 :r2 0.025}))
      (at [-0.24 1.98 -0.08] (tapered-capsule {:from [0 0 0] :to [0 0.26 0] :r1 0.04 :r2 0.02})))))

; Floating cel-shaded cartoon smoke puffs
(def puffs
  (paint smoke
    (union
      (at [0.46 2.50 -0.04] (smooth-union 0.08 (sphere 0.15) (at [0.12 0.09 0] (sphere 0.12))))
      (at [0.74 2.74 -0.06] (smooth-union 0.07 (sphere 0.11) (at [0.09 0.06 0] (sphere 0.09)))))))

(union body grate-recess grate-bars eyes limbs antennae puffs)
`,
  },
  {
    id: 'tinker-goblin',
    label: 'Tinkerer Goblin',
    resolution: 68,
    source: `; Tinkerer Goblin — bright lime-green hero avatar holding a wrench!
(def lime   {:color (rgb "#8ef043") :ink (rgb "#1c5410") :shade (rgb "#5ec425") :rim 0.42})
(def horn   {:color (rgb "#f5e342") :ink (rgb "#5a4908")})
(def wrench {:color (rgb "#d4dce8") :ink (rgb "#354052") :metallic 0.55 :rim 0.5})
(def fang   {:color (rgb "#ffffff") :ink (rgb "#243022")})

(def head
  (paint lime
    (smooth-union 0.14
      ; Expressive big cartoon head
      (at [0 1.48 0] (ellipsoid [0.54 0.48 0.48]))
      ; Cheek fullness
      (mirror :x (at [0.24 1.36 0.22] (sphere 0.22)))
      ; Big pointed sideways ears
      (mirror :x
        (at [0.48 1.56 -0.02]
          (rot [0 -10 26]
            (tapered-capsule {:from [0 0 0] :to [0.52 0.16 -0.06] :r1 0.18 :r2 0.04}))))
      ; Spiky hair tuft leaning left
      (at [-0.14 1.88 0.04] (rot [0 0 38] (tapered-capsule {:from [0 0 0] :to [0 0.42 0] :r1 0.19 :r2 0.03})))
      (at [0.04 1.90 0.0]  (rot [0 0 12] (tapered-capsule {:from [0 0 0] :to [0 0.34 0] :r1 0.16 :r2 0.03})))
      (at [-0.30 1.80 0.08] (rot [0 0 64] (tapered-capsule {:from [0 0 0] :to [0 0.28 0] :r1 0.14 :r2 0.03}))))))

(def spike-crest
  (paint horn
    (at [0.18 1.92 -0.04] (rot [0 0 -16] (cone {:r 0.10 :h 0.24})))))

(def face
  (union
    ; Big bright cheerful cartoon eyes
    (mirror :x
      (at [0.20 1.52 0.40]
        (eye {:r 0.155 :pupil 0.48 :look [-0.10 0.06] :lid 0.0})))
    ; Mischievous dark smile + tiny white fang
    (paint {:color (rgb "#1c5410") :ink (rgb "#123808")}
      (at [0 1.25 0.46]
        (rot [0 0 5] (capsule {:from [-0.20 0.0 0] :to [0.22 0.04 0] :r 0.022}))))
    (paint fang
      (at [-0.15 1.19 0.47] (rot [180 0 0] (cone {:r 0.052 :h 0.11}))))))

(def body
  (paint lime
    (smooth-union 0.12
      ; Stubby playful torso
      (at [0 0.78 0] (tapered-capsule {:from [0 -0.22 0] :to [0 0.36 0] :r1 0.32 :r2 0.25}))
      ; Left arm on hip (sassy pose)
      (capsule {:from [0.24 0.96 0] :to [0.54 0.74 0.06] :r 0.11})
      (capsule {:from [0.54 0.74 0.06] :to [0.34 0.58 0.12] :r 0.11})
      (at [0.34 0.58 0.14] (sphere 0.14))
      ; Right arm holding wrench
      (capsule {:from [-0.24 0.96 0] :to [-0.52 0.76 0.14] :r 0.11})
      (at [-0.54 0.76 0.18] (sphere 0.15))
      ; Short sturdy legs & big cartoon feet
      (mirror :x
        (smooth-union 0.08
          (tapered-capsule {:from [0.16 0.56 0] :to [0.22 0.16 0] :r1 0.14 :r2 0.12})
          (at [0.26 0.11 0.10] (ellipsoid [0.18 0.11 0.28])))))))

; Chunky cartoon open-end C-wrench facing forward in right hand
(def tool
  (paint wrench
    (at [-0.58 0.56 0.25]
      (rot [0 0 14]
        (union
          (box [0.12 0.72 0.09] {:round 0.03})
          ; Top C-jaw facing viewer
          (subtract
            (at [0 0.42 0] (rot [90 0 0] (cylinder {:r 0.21 :h 0.10 :round 0.02})))
            (at [0.02 0.52 0] (box [0.16 0.26 0.24])))
          ; Bottom C-jaw facing viewer
          (subtract
            (at [0 -0.42 0] (rot [90 0 0] (cylinder {:r 0.20 :h 0.10 :round 0.02})))
            (at [-0.02 -0.52 0] (box [0.15 0.26 0.24]))))))))

(union head spike-crest face body tool)
`,
  },
  {
    id: 'frame-spider',
    label: 'Frame-Spider Bot',
    resolution: 68,
    source: `; Frame-Spider Bot — bright orange hollow frame with ribbed tentacle arms!
(def orange {:color (rgb "#ff9412") :ink (rgb "#632e04") :shade (rgb "#db6a08") :rim 0.45})
(def bronze {:color (rgb "#c98b34") :ink (rgb "#4d2d06") :metallic 0.25 :rim 0.35})

; Hollow rectangular orange picture-frame body
(def frame-body
  (paint orange
    (union
      (subtract
        (at [0 1.48 0] (box [1.38 1.18 0.36] {:round 0.09}))
        (at [0 1.50 0] (box [1.02 0.82 0.54] {:round 0.04})))
      ; Lower pelvis pod tucked under frame
      (at [0 0.78 0] (ellipsoid [0.42 0.22 0.30]))
      ; Top antenna mounting block + twin paddle antennae
      (at [0.22 2.12 0] (box [0.44 0.12 0.24] {:round 0.04}))
      (at [0.16 2.18 0] (tapered-capsule {:from [0 0 0] :to [-0.04 0.42 0] :r1 0.035 :r2 0.02}))
      (at [0.12 2.68 0] (ellipsoid [0.06 0.14 0.04]))
      (at [0.32 2.18 0] (tapered-capsule {:from [0 0 0] :to [0.05 0.26 0] :r1 0.03 :r2 0.02}))
      (at [0.38 2.48 0] (ellipsoid [0.05 0.09 0.04])))))

; Sneaky half-lidded eyes peeking out under the bottom frame bar
(def eyes
  (mirror :x
    (at [0.16 0.95 0.18]
      (eye {:r 0.11 :pupil 0.5 :lid 0.38 :lid-tilt 8
            :lid-color (rgb "#ff9412")}))))

; Four chunky tapered spider legs
(def spider-legs
  (paint orange
    (mirror :x
      (union
        ; Front-outer leg
        (smooth-union 0.08
          (capsule {:from [0.34 0.78 0.10] :to [0.68 0.66 0.34] :r 0.11})
          (tapered-capsule {:from [0.68 0.66 0.34] :to [0.80 0.10 0.46] :r1 0.14 :r2 0.10}))
        ; Rear leg
        (smooth-union 0.08
          (capsule {:from [0.32 0.78 -0.10] :to [0.58 0.66 -0.34] :r 0.10})
          (tapered-capsule {:from [0.58 0.66 -0.34] :to [0.66 0.10 -0.44] :r1 0.13 :r2 0.09}))))))

; Corrugated flexible accordion arms with chunky pincer claws!
(defn claw-hand [pos dir-deg]
  (at pos
    (rot [0 0 dir-deg]
      (union
        (paint orange (sphere 0.13))
        (paint bronze
          (mirror :y
            (at [0.10 0.10 0]
              (rot [0 0 -22]
                (box [0.22 0.09 0.12] {:round 0.03})))))))))

(def arms
  (union
    (paint bronze
      (ribbed-tube
        {:points [[-0.68 1.24 0.04] [-1.06 1.28 0.18] [-1.18 1.62 0.24] [-1.42 1.72 0.20]]
         :r 0.095 :ribs 11 :amp 0.15}))
    (claw-hand [-1.46 1.74 0.20] 165)

    (paint bronze
      (ribbed-tube
        {:points [[0.68 1.24 0.04] [0.98 1.22 0.26] [1.14 1.54 0.38] [1.34 1.62 0.32]]
         :r 0.095 :ribs 11 :amp 0.15}))
    (claw-hand [1.38 1.64 0.32] 15)))

(union frame-body eyes spider-legs arms)
`,
  },
  {
    id: 'pipe-hauler',
    label: 'Pipe-Hauler Mech',
    resolution: 68,
    source: `; Pipe-Hauler Mech — fire-engine red bot with silver exhaust stacks & hose arms!
(def red    {:color (rgb "#f22c1d") :ink (rgb "#590b08") :shade (rgb "#bf1712") :rim 0.45})
(def dark   {:color (rgb "#8c281b") :ink (rgb "#3b0c06")})
(def silver {:color (rgb "#e2e6ef") :ink (rgb "#414857") :metallic 0.45 :rim 0.5})
(def hose   {:color (rgb "#bfc6d4") :ink (rgb "#3a404f") :metallic 0.25 :rim 0.4})

; Bulbous red industrial chassis + chest core dial + dome head
(def torso
  (union
    (paint red
      (smooth-union 0.14
        (at [0 1.68 0] (ellipsoid [0.72 0.48 0.46]))
        ; Rounded shoulder caps
        (mirror :x (at [0.74 1.76 0] (sphere 0.28)))
        ; Rounded cartoon head pod
        (at [0 2.08 0.16] (ellipsoid [0.36 0.28 0.30]))
        ; Pelvis pod
        (at [0 0.88 0] (ellipsoid [0.34 0.22 0.26]))))
    ; Chest dial ring
    (paint silver
      (at [0 1.54 0.44] (rot [90 0 0] (torus {:major 0.17 :minor 0.045}))))
    (paint dark
      (at [0 1.54 0.43] (rot [90 0 0] (cylinder {:r 0.14 :h 0.06}))))
    ; Wide-set goofy eyes + cheerful smile
    (mirror :x
      (at [0.24 2.12 0.38]
        (eye {:r 0.135 :pupil 0.46 :look [0 0.05] :lid 0.0})))
    (paint dark
      (at [0 2.02 0.45]
        (capsule {:from [-0.12 0.02 0] :to [0.12 0.02 0] :r 0.024})))))

; Flexible accordion waist & hose arms
(def hoses
  (paint hose
    (union
      (ribbed-tube {:points [[0 1.24 0] [0 0.98 0]] :r 0.14 :ribs 5 :amp 0.15})
      ; Left waving hose arm
      (ribbed-tube {:points [[-0.78 1.64 0] [-0.94 1.18 0.10] [-0.62 0.84 0.28] [-0.26 0.80 0.36]]
                    :r 0.105 :ribs 11 :amp 0.15})
      ; Right arm holding pipe bundle
      (ribbed-tube {:points [[0.78 1.68 0] [1.02 1.46 0.14] [0.92 1.72 0.34]]
                    :r 0.105 :ribs 8 :amp 0.15}))))

; Bundle of silver exhaust smokestacks on back + pipes carried in hand
(def stacks
  (paint silver
    (union
      ; Back exhaust pipes
      (for [[x h r] [[-0.42 0.72 0.13] [-0.14 0.88 0.15] [0.36 0.82 0.14]]]
        (at [x (+ 2.15 (* h 0.42)) -0.26]
          (union
            (cylinder {:r r :h h :round 0.02})
            (at [0 (* h 0.48) 0] (torus {:major r :minor 0.035})))))
      ; Carried pipe bundle in right claw
      (at [0.84 1.78 0.36]
        (rot [8 0 24]
          (for [[ox oz] [[-0.08 0] [0.08 0] [0 0.12] [0 -0.12]]]
            (at [ox 0 oz] (cylinder {:r 0.075 :h 1.45 :round 0.015}))))))))

; Red pincer claw around carried pipes + sturdy boots
(def limbs
  (union
    (paint red
      (at [0.84 1.74 0.40] (torus {:major 0.22 :minor 0.065})))
    (mirror :x
      (union
        (paint dark
          (tapered-capsule {:from [0.20 0.80 0] :to [0.28 0.36 0] :r1 0.13 :r2 0.12}))
        (paint red
          (at [0.30 0.18 0.06] (box [0.30 0.34 0.42] {:round 0.08})))))))

(union torso hoses stacks limbs)
`,
  },
];
