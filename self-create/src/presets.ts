export interface SculptPreset {
  readonly id: string;
  readonly label: string;
  readonly resolution: number;
  readonly source: string;
}

/** Standalone static Form DSL showcase sculpts (100% original workshop characters). */
export const SCULPT_PRESETS: readonly SculptPreset[] = [
  {
    id: 'magma-kettle',
    label: 'Magma Kettle',
    resolution: 64,
    source: `; Magma Kettle — glossy crimson whistling kettle titan
(def red    {:color (rgb "#f03824") :ink (rgb "#540d06") :rim 0.5})
(def chrome {:color (rgb "#e6ecf5") :ink (rgb "#2f394a") :metallic 0.65 :rim 0.5})
(def iron   {:color (rgb "#313645") :ink (rgb "#12151c") :metallic 0.4})
(def magma  {:color (rgb "#ffcf24") :ink (rgb "#663600") :emissive (rgb "#ff8800") :emissive-strength 0.6})

(union
  (paint red
    (smooth-union 0.14
      (at [0 1.08 0] (taper {:axis :y :from 1.22 :to 0.76} (cylinder {:r 0.80 :h 1.04 :round 0.26})))
      (at [0 1.48 0] (ellipsoid [0.68 0.30 0.66]))))
  (paint chrome (at [0 0.62 0] (cylinder {:r 0.90 :h 0.14 :round 0.05})))
  (paint magma  (at [0 0.56 0] (torus {:major 0.84 :minor 0.05})))
  (paint chrome (tapered-capsule {:from [0 0.96 0.72] :to [0 1.28 1.02] :r1 0.22 :r2 0.15}))
  (paint iron   (at [0 2.15 0] (box [0.96 0.14 0.16] {:round 0.06})))
  (mirror :x (at [0.30 1.34 0.62] (eye {:r 0.165 :pupil 0.46 :lid 0.42 :lid-tilt 16 :lid-color (rgb "#bd1f10")})))
  (mirror :x (paint iron (at [0.96 0.74 0.10] (ellipsoid [0.32 0.48 0.32])))))
`,
  },
  {
    id: 'sprocket-frog',
    label: 'Sprocket Frog',
    resolution: 64,
    source: `; Sprocket Frog — cheerful lime workshop frog with plunger lance
(def lime   {:color (rgb "#7ee830") :ink (rgb "#1a4d09") :rim 0.48})
(def belly  {:color (rgb "#eef786") :ink (rgb "#4c590c")})
(def red    {:color (rgb "#f23d3d") :ink (rgb "#5c0d0d") :rim 0.45})
(def tongue {:color (rgb "#ff69a8") :ink (rgb "#661237")})
(def brass  {:color (rgb "#f2a922") :ink (rgb "#5c3904") :metallic 0.55})

(union
  (paint lime
    (smooth-union 0.12
      (at [0 0.78 0] (ellipsoid [0.46 0.42 0.40]))
      (at [0 1.36 0.04] (ellipsoid [0.56 0.34 0.46]))
      (mirror :x (at [0.28 1.66 0.12] (sphere 0.22)))))
  (paint belly (at [0 0.74 0.18] (ellipsoid [0.34 0.30 0.27])))
  (paint brass (mirror :x (at [0.28 1.68 0.23] (rot [90 0 0] (torus {:major 0.18 :minor 0.036})))))
  (mirror :x (at [0.28 1.68 0.24] (eye {:r 0.165 :pupil 0.46})))
  (paint tongue (at [0.18 1.23 0.50] (ellipsoid [0.11 0.085 0.11])))
  (paint red (subtract (at [-0.66 1.24 0.44] (sphere 0.24)) (at [-0.66 1.44 0.44] (box [0.60 0.32 0.60]))))
  (mirror :x (paint red (at [0.28 0.14 0.11] (ellipsoid [0.19 0.13 0.28])))))
`,
  },
  {
    id: 'shutter-bug',
    label: 'Shutter Bug',
    resolution: 64,
    source: `; Shutter Bug — tangerine instant-camera tripod bot
(def orange {:color (rgb "#ff8c1a") :ink (rgb "#5c2b03") :rim 0.50})
(def cream  {:color (rgb "#fff4e0") :ink (rgb "#5c4a2e")})
(def chrome {:color (rgb "#e2e8f2") :ink (rgb "#333f54") :metallic 0.68})
(def dark   {:color (rgb "#272d3d") :ink (rgb "#0f121a")})
(def flash  {:color (rgb "#fff799") :ink (rgb "#665908") :emissive (rgb "#ffea47") :emissive-strength 0.7})

(union
  (paint orange (at [0 1.26 0] (box [1.34 0.88 0.72] {:round 0.15})))
  (paint cream  (at [0 1.24 0] (box [1.38 0.46 0.66] {:round 0.10})))
  (paint dark   (at [0 1.28 0.42] (rot [90 0 0] (cylinder {:r 0.38 :h 0.30 :round 0.06}))))
  (paint chrome (at [0 1.28 0.56] (rot [90 0 0] (torus {:major 0.36 :minor 0.055}))))
  (at [0 1.28 0.46] (eye {:r 0.27 :pupil 0.46 :lid 0.14 :lid-color (rgb "#ff8c1a")}))
  (paint flash  (at [0 1.98 0.12] (box [0.34 0.22 0.12] {:round 0.03})))
  (mirror :x
    (paint dark
      (ribbed-tube {:points [[0.68 1.24 0.06] [0.92 1.28 0.24] [1.04 1.46 0.34]] :r 0.075 :ribs 7 :amp 0.15})))
  (for [sx [-1 1] sz [-1 1]]
    (paint chrome (capsule {:from [(* sx 0.48) 0.86 (* sz 0.22)] :to [(* sx 0.88) 0.12 (* sz 0.48)] :r 0.08}))))
`,
  },
  {
    id: 'arcade-cab',
    label: 'Arcade Cab',
    resolution: 64,
    source: `; Arcade Cab — lavender retro CRT arcade cabinet brawler
(def lav    {:color (rgb "#8e82e8") :ink (rgb "#292161") :rim 0.52})
(def bezel  {:color (rgb "#23283b") :ink (rgb "#0d101a")})
(def cyan   {:color (rgb "#3cf5ff") :ink (rgb "#095763") :emissive (rgb "#26ecff") :emissive-strength 0.6})
(def pink   {:color (rgb "#ff4db2") :ink (rgb "#5e0c3b")})
(def yellow {:color (rgb "#ffe03d") :ink (rgb "#635105")})

(union
  (paint lav
    (smooth-union 0.08
      (at [0 1.46 0] (box [1.14 1.56 0.84] {:round 0.12}))
      (at [0 2.24 0.14] (box [1.18 0.30 0.88] {:round 0.08}))
      (at [0 1.18 0.34] (box [1.18 0.24 0.58] {:round 0.07}))))
  (paint yellow (at [0 2.24 0.56] (box [0.94 0.18 0.09] {:round 0.03})))
  (paint bezel  (at [0 1.66 0.38] (box [0.94 0.68 0.14] {:round 0.07})))
  (mirror :x (at [0.19 1.72 0.45] (eye {:r 0.135 :pupil 0.44 :lid-color (rgb "#3cf5ff")})))
  (paint cyan   (at [0 1.50 0.48] (box [0.32 0.07 0.05] {:round 0.02})))
  (paint pink   (at [0 2.74 0.08] (sphere 0.17)))
  (mirror :x (paint bezel (at [0.30 0.34 0] (cylinder {:r 0.15 :h 0.56 :round 0.06})))))
`,
  },
];
