/**
 * Pure SCL 3D world set for the Tick animated short (`:world/tick-market-plaza`).
 * Expands self-create's Corner Market Plaza into a full two-sided storybook corner
 * intersection with ORDERS / STOCK / BILLING storefronts, coral-and-cream striped
 * scalloped awnings, vintage brass streetlamps, peach curbed sidewalks, receding
 * misty side-avenues, a sunlit opposite-side sidewalk café, and enclosing 2-story
 * rooftops for upward sky-parting shots.
 */
export const TICK_MARKET_WORLD_SCL = `
(ns rindle.tick.world)

;; ── Storybook Market Plaza Palette ───────────────────────────────────────
(def wall-cream  {:color (rgb "#f8ebd2") :shade (rgb "#dec7a0") :ink (rgb "#473726") :rim 0.14})
(def wall-warm   {:color (rgb "#eedbc0") :shade (rgb "#cfb48d") :ink (rgb "#473726") :rim 0.10})
(def wall-white  {:color (rgb "#fff7e8") :shade (rgb "#e2d4ba") :ink (rgb "#4a3e30") :rim 0.12})
(def coral-mat   {:color (rgb "#ee7d63") :shade (rgb "#c75942") :ink (rgb "#522015") :rim 0.18})
(def curb-peach  {:color (rgb "#f29d85") :shade (rgb "#d17860") :ink (rgb "#59281a") :rim 0.15})
(def roof-teal   {:color (rgb "#62ab9f") :shade (rgb "#407d74") :ink (rgb "#1c3d38") :rim 0.14})
(def peri-bar    {:color (rgb "#8195c4") :shade (rgb "#5e72a3") :ink (rgb "#242e4d") :rim 0.18})
(def glass-mint  {:color (rgb "#9ad4c4") :shade (rgb "#6faea0") :ink (rgb "#254d45") :metallic 0.30 :rim 0.36})
(def glass-cafe  {:color (rgb "#3e5566") :shade (rgb "#2a3b47") :ink (rgb "#162029") :metallic 0.25 :rim 0.20})
(def door-teal   {:color (rgb "#69a69a") :shade (rgb "#497d73") :ink (rgb "#1f3d38") :rim 0.14})
(def sidewalk-m  {:color (rgb "#d4d9e0") :shade (rgb "#b1bac7") :ink (rgb "#454e5e") :rim 0.06})
(def cafe-walk   {:color (rgb "#f0e2c8") :shade (rgb "#d4c09e") :ink (rgb "#52412c") :rim 0.08})
(def grout-m     {:color (rgb "#bcc3cf") :shade (rgb "#a4acb8") :outline false :cast-shadow false})
(def asphalt-m   {:color (rgb "#373e4a") :shade (rgb "#262c36") :ink (rgb "#14171f") :outline false :cast-shadow false})
(def road-line   {:color (rgb "#f2e5c4") :shade (rgb "#d6c59e") :outline false :cast-shadow false})
(def lamp-pole   {:color (rgb "#6e513e") :shade (rgb "#4d3627") :ink (rgb "#21150e") :rim 0.12})
(def lamp-brass  {:color (rgb "#bd9547") :shade (rgb "#8c6a2a") :ink (rgb "#33240c") :metallic 0.52 :rim 0.32})
(def lamp-bulb   {:color (rgb "#fff5bf") :shade (rgb "#f5de82") :ink (rgb "#594816")
                  :emissive (rgb "#ffe785") :emissive-strength 0.85 :outline 0.5})
(def crate-wood  {:color (rgb "#c78e4e") :shade (rgb "#996832") :ink (rgb "#3d260d") :rim 0.12})
(def shutter-m   {:color (rgb "#e0a979") :shade (rgb "#bd8456") :ink (rgb "#54341a") :rim 0.10})
(def win-warm    {:color (rgb "#e8c48d") :shade (rgb "#c79e65") :ink (rgb "#4d381d")
                  :emissive (rgb "#ffd384") :emissive-strength 0.18 :outline 0.45})

;; ── Architectural Helpers ────────────────────────────────────────────────

(defn tick-awning [w depth stripes mat-a mat-b]
  (let [sw (/ w stripes)]
    (wgroup {}
      ; Periwinkle-blue header beam above the striped awning
      (wbox [(+ w 0.18) 0.20 0.22] {:at [0 0.44 0.08] :mat peri-bar :outline 0.65})
      ; Alternating sloped fabric panels + rounded scallop droop fringe
      (for [i (range stripes)
            :let [x (* (- i (* (- stripes 1) 0.5)) sw)
                  mat (if (even? i) mat-a mat-b)]]
        (wgroup {:at [x 0 0]}
          (wbox [(- sw 0.012) 0.09 depth]
            {:at [0 0.16 (* depth 0.48)] :rot [32 0 0] :mat mat :outline 0.55})
          (wbox [(- sw 0.012) 0.24 0.09]
            {:at [0 -0.14 (* depth 0.90)] :mat mat :outline 0.55})
          (wcyl {:r (* sw 0.46) :h 0.088 :sides 10
                 :at [0 -0.25 (* depth 0.90)] :rot [90 0 0] :mat mat :outline 0.45}))))))

(defn workshop-lamp [pos yaw]
  (wgroup {:at pos :rot [0 yaw 0]}
    (wcyl {:r 0.22 :rt 0.16 :h 0.26 :sides 10 :base [0 0 0] :mat lamp-pole :outline 0.7})
    (wcyl {:r 0.095 :rt 0.075 :h 4.35 :sides 10 :base [0 0.24 0] :mat lamp-pole :outline 0.7})
    ; Horizontal top arm extending over road (+Z in local space)
    (wbox [0.14 0.14 1.38] {:at [0 4.52 0.62] :mat lamp-pole :outline 0.65})
    ; Brass finial + classic domed hood shade + warm glowing bulb
    (wcyl {:r 0.10 :rt 0.05 :h 0.16 :sides 10 :base [0 4.34 1.24] :mat lamp-brass :outline 0.55})
    (wcyl {:r 0.52 :rt 0.16 :h 0.26 :sides 14 :base [0 4.08 1.24] :mat lamp-brass :outline 0.75})
    (wsphere {:r 0.24 :scale [1.0 0.55 1.0] :at [0 4.06 1.24] :mat lamp-bulb})))

(defn stack-crates [pos yaw]
  (wgroup {:at pos :rot [0 yaw 0]}
    (wbox [0.92 0.86 0.88] {:base [0 0 0] :mat crate-wood :outline 0.7})
    (wbox [0.84 0.78 0.82] {:base [0.96 0 0.08] :rot [0 8 0] :mat crate-wood :outline 0.7})
    (wbox [0.78 0.74 0.78] {:base [0.22 0.86 -0.02] :rot [0 -10 0] :mat crate-wood :outline 0.7})))

(defn storefront [pos yaw w h d label show-upper awning-a]
  (wgroup {:at pos :rot [0 yaw 0]}
    ; Main ground-floor warm cream volume
    (wbox [w h d] {:base [0 0 0] :mat wall-cream :outline 0.75})
    ; Salmon-peach plinth base trim
    (wbox [(+ w 0.16) 0.28 (+ d 0.16)] {:base [0 0 0] :mat curb-peach :outline 0.55})
    ; Teal-mint roof coping slab + parapet
    (wbox [(+ w 0.36) 0.34 (+ d 0.36)] {:base [0 h 0] :mat roof-teal :outline 0.7})
    ; Periwinkle-blue fascia band across front
    (wbox [(+ w 0.22) 0.36 0.24] {:base [0 (- h 0.42) (* d 0.5)] :mat peri-bar :outline 0.65})
    ; Striped scalloped awning along front (+Z)
    (wgroup {:at [0 (- h 0.92) (* d 0.5)]}
      (tick-awning (- w 0.9) 1.55 9 awning-a wall-white))
    ; Front recessed glass door + flanking mint display windows
    (wgroup {:at [0 0 (* d 0.5)]}
      ; Center-right door
      (wbox [1.26 2.25 0.18] {:base [0.45 0.02 0.02] :mat door-teal :outline 0.6})
      (wbox [0.96 0.95 0.22] {:base [0.45 1.18 0.02] :mat glass-mint :outline 0.45})
      (wbox [0.96 0.72 0.22] {:base [0.45 0.26 0.02] :mat glass-mint :outline 0.45})
      ; Wide left display window + low peach sill
      (wbox [(* w 0.34) 1.58 0.16] {:base [(* w -0.25) 0.68 0.02] :mat glass-mint :outline 0.6})
      (wbox [(+ (* w 0.34) 0.24) 0.68 0.26] {:base [(* w -0.25) 0.0 0.04] :mat curb-peach :outline 0.5})
      ; Right side narrow window
      (wbox [(* w 0.17) 1.58 0.16] {:base [(* w 0.34) 0.68 0.02] :mat glass-mint :outline 0.6})
      (wbox [(+ (* w 0.17) 0.22) 0.68 0.26] {:base [(* w 0.34) 0.0 0.04] :mat curb-peach :outline 0.5}))
    ; Bold storefront fascia signboard (when label non-empty)
    (when (not= label "")
      (wgroup {:at [0 (+ h 0.06) (+ (* d 0.5) 0.16)]}
        (wbox [3.95 1.18 0.22] {:at [0 0 -0.02] :mat peri-bar :outline 0.75})
        (wsign {:text label :size [3.62 0.92 0.14] :at [0 0 0.08]
                :bg (rgb "#f8f1e3") :fg (rgb "#232936") :border (rgb "#424f6b") :outline 0.5})))
    ; Optional cozy 2nd-story townhouse volume with framed windows!
    (when show-upper
      (wgroup {:at [0 (+ h 0.34) -0.15]}
        (wbox [(- w 0.25) 3.4 (- d 0.3)] {:base [0 0 0] :mat wall-warm :outline 0.7})
        (wbox [(+ w 0.22) 0.34 (+ d 0.2)] {:base [0 3.4 0] :mat roof-teal :outline 0.7})
        (for [wx [(* w -0.30) 0.0 (* w 0.30)]]
          (wgroup {:at [wx 1.65 (* (- d 0.3) 0.5)]}
            (wbox [0.96 1.38 0.14] {:at [0 0 0.04] :mat win-warm})
            (wbox [1.14 0.16 0.22] {:at [0 0.74 0.07] :mat shutter-m :outline 0.45})
            (wbox [1.14 0.16 0.22] {:at [0 -0.74 0.07] :mat curb-peach :outline 0.45})
            (wbox [0.06 1.34 0.18] {:at [0 0 0.05] :mat wall-white :outline false})
            (wbox [0.92 0.06 0.18] {:at [0 0.08 0.05] :mat wall-white :outline false})))))))

;; ── Complete Tick Market Plaza World ─────────────────────────────────────

(defworld :world/tick-market-plaza
  {:name "Tick — Corner Market Plaza"
   :sky (rgb "#7f9bb3")
   :shadow-color (rgb "#2e3545")
   :shadow-opacity 0.24
   :outline-scale 0.62
   :bounds [-38 48 -38 26]
   :spawns
   {:p1           {:at [0 0.22 -1.6] :yaw 90}
    :p2           {:at [4 0.22 -1.6] :yaw -90}
    :ai1          {:at [-3 0.22 -1.6] :yaw 90}
    :ai2          {:at [5 0.22 -1.6] :yaw -90}
    :preview1     {:at [-2 0.22 -1.6] :yaw 25}
    :preview2     {:at [2 0.22 -1.6] :yaw -25}
    :preview-solo {:at [0 0.22 -1.6] :yaw 15}}

   :blocks
   [;; ── Continuous Dark Asphalt Avenue & Cross-Street ─────────────────
    (wbox [140 0.20 120] {:base [4 -0.20 -8] :mat asphalt-m :shadow-plane true})

    ; Main avenue cream curb-edge lines & dashed lane divider (along X)
    (wbox [96 0.018 0.22] {:base [8 0.002 0.72] :mat road-line})
    (wbox [96 0.018 0.22] {:base [8 0.002 8.88] :mat road-line})
    (for [lx [-28 -22 -16 -6 0 6 12 18 24 30 36 42 48]]
      (wbox [2.9 0.018 0.28] {:base [lx 0.002 4.80] :mat road-line}))

    ; West cross-street edge line & dashed center lane divider (along -Z)
    (for [lz [-34 -28 -22 -16 -10 -4 2 10 16]]
      (wbox [0.28 0.018 2.8] {:base [-12.2 0.002 lz] :mat road-line}))

    ;; ── North Raised Tiled Sidewalk + Salmon-Peach Curb (z = [-4.4..0.0]) ─
    (wbox [62.0 0.22 39.0] {:base [24.0 0 -19.5] :mat sidewalk-m :solid true :blocks-proj false
                            :outline 0.55 :cast-shadow false :shadow-plane true})
    ; South curb edge along z = 0
    (wbox [62.0 0.24 0.42] {:base [24.0 0 0.18] :mat curb-peach :outline 0.55 :cast-shadow false})
    ; West curb edge along x = -7.0 (wrapping the hero corner for Shots 03 & 04!)
    (wbox [0.42 0.24 39.2] {:base [-7.18 0 -19.5] :mat curb-peach :outline 0.55 :cast-shadow false})
    ; Rounded corner curb cap at (-7.0, 0.0)
    (wcyl {:r 0.42 :h 0.24 :sides 12 :base [-7.0 0 0.0] :mat curb-peach :outline 0.5 :cast-shadow false})
    ; Subtle sidewalk stone tile grout lines
    (for [tx [-5 -2 1 4 7 10 13 16 19 22 25 28 31 34]]
      (wbox [0.055 0.012 4.4] {:base [tx 0.218 -2.2] :mat grout-m}))
    (wbox [58.0 0.012 0.055] {:base [22.0 0.218 -2.1] :mat grout-m})

    ;; ── West Sidewalk opposite the hero corner (frames Shots 08 & 09!) ─
    (wbox [12.0 0.22 54.0] {:base [-23.4 0 -11.0] :mat sidewalk-m :outline 0.55 :cast-shadow false :shadow-plane true})
    (wbox [0.42 0.24 54.0] {:base [-17.2 0 -11.0] :mat curb-peach :outline 0.55 :cast-shadow false})

    ;; ── South Café Raised Sidewalk + Salmon-Peach Curb (z = [9.6..17.6]) ─
    (wbox [46.0 0.22 18.0] {:base [8.0 0 18.6] :mat cafe-walk :solid true :blocks-proj false
                            :outline 0.55 :cast-shadow false :shadow-plane true})
    (wbox [46.0 0.24 0.44] {:base [8.0 0 9.42] :mat curb-peach :outline 0.55 :cast-shadow false})
    (for [tx [-4 -1 2 5 8 11 14 17 20]]
      (wbox [0.055 0.012 6.8] {:base [tx 0.218 13.0] :mat grout-m}))

    ;; ── HERO CORNER BUILDING (ORDERS — dual south & west striped awnings!) ─
    (wgroup {:at [-0.6 0.22 -8.2]}
      ; Ground floor warm cream core
      (wbox [7.6 4.05 7.4] {:base [0 0 0] :mat wall-cream :outline 0.78})
      (wbox [7.8 0.28 7.6] {:base [0 0 0] :mat curb-peach :outline 0.55})
      (wbox [8.0 0.36 7.8] {:base [0 4.05 0] :mat roof-teal :outline 0.75})
      ; Periwinkle-blue fascia bars on south & west faces
      (wbox [7.78 0.40 0.26] {:base [0 3.60 3.74] :mat peri-bar :outline 0.65})
      (wbox [0.26 0.40 7.58] {:base [-3.82 3.60 0] :mat peri-bar :outline 0.65})
      ; South striped awning (+Z, right beside Tick in Shot 01 & 03 & 04!)
      (wgroup {:at [0 3.06 3.72]}
        (tick-awning 6.6 1.60 11 coral-mat wall-white))
      ; West striped awning (-X, wrapping around corner in Shots 03 & 04!)
      (wgroup {:at [-3.82 3.06 0] :rot [0 -90 0]}
        (tick-awning 6.2 1.50 10 coral-mat wall-white))
      ; South face storefront windows & recessed teal door
      (wbox [2.55 1.62 0.16] {:base [-1.85 0.68 3.72] :mat glass-mint :outline 0.6})
      (wbox [2.78 0.68 0.26] {:base [-1.85 0.0 3.75] :mat curb-peach :outline 0.5})
      (wbox [1.28 2.28 0.18] {:base [0.55 0.02 3.72] :mat door-teal :outline 0.6})
      (wbox [0.96 0.96 0.22] {:base [0.55 1.18 3.72] :mat glass-mint :outline 0.45})
      (wbox [0.96 0.72 0.22] {:base [0.55 0.26 3.72] :mat glass-mint :outline 0.45})
      (wbox [1.26 1.62 0.16] {:base [2.42 0.68 3.72] :mat glass-mint :outline 0.6})
      (wbox [1.46 0.68 0.26] {:base [2.42 0.0 3.75] :mat curb-peach :outline 0.5})
      ; West face storefront windows & door (visible in Shot 03, 04, 09!)
      (wbox [0.16 1.62 2.4] {:base [-3.82 0.68 1.55] :mat glass-mint :outline 0.6})
      (wbox [0.26 0.68 2.6] {:base [-3.84 0.0 1.55] :mat curb-peach :outline 0.5})
      (wbox [0.18 2.24 1.3] {:base [-3.82 0.02 -0.95] :mat door-teal :outline 0.6})
      (wbox [0.16 1.62 1.4] {:base [-3.82 0.68 -2.65] :mat glass-mint :outline 0.6})
      ; Bold ORDERS sign on south fascia (Shot 01 & 07)
      (wgroup {:at [-0.3 4.18 3.92]}
        (wbox [4.15 1.24 0.24] {:at [0 0 -0.02] :mat peri-bar :outline 0.78})
        (wsign {:text "ORDERS" :size [3.80 0.96 0.14] :at [0 0 0.09]
                :bg (rgb "#f8f1e3") :fg (rgb "#232936") :border (rgb "#3e4c6b") :outline 0.5}))
      ; Bold ORDERS sign on west fascia (Shot 09 right building!)
      (wgroup {:at [-4.02 4.18 0.4] :rot [0 -90 0]}
        (wbox [3.75 1.14 0.22] {:at [0 0 -0.02] :mat peri-bar :outline 0.75})
        (wsign {:text "ORDERS" :size [3.44 0.88 0.14] :at [0 0 0.08]
                :bg (rgb "#f8f1e3") :fg (rgb "#232936") :border (rgb "#3e4c6b") :outline 0.5})))

    ;; ── North Avenue Storefront Row (STOCK, BILLING, & receding misty shops!) ─
    (storefront [7.4 0.22 -8.0]  0 7.2 3.75 7.0 "STOCK"   false coral-mat)
    (storefront [15.0 0.22 -8.0] 0 7.2 3.85 7.0 "BILLING" false coral-mat)
    (storefront [22.6 0.22 -8.0] 0 7.2 3.65 7.0 ""        true  coral-mat)
    (storefront [30.2 0.22 -8.0] 0 7.2 3.75 7.0 ""        false peri-bar)
    (storefront [37.8 0.22 -8.0] 0 7.2 3.60 7.0 ""        true  coral-mat)

    ;; ── Dedicated Clean Café-Facing Back Wall for Shot 12 (x = 4..18? Uses STOCK/BILLING/ORDERS!) ─
    ;; Also add a 2nd-story backdrop strip behind ORDERS/STOCK/BILLING for Shot 07 & 06 depth
    (wgroup {:at [6.8 4.02 -11.6]}
      (wbox [22.0 3.6 3.2] {:base [0 0 0] :mat wall-warm :outline 0.65})
      (wbox [22.5 0.34 3.5] {:base [0 3.6 0] :mat roof-teal :outline 0.65})
      (for [wx [-8.0 -4.8 -1.6 1.6 4.8 8.0]]
        (wgroup {:at [wx 1.75 1.62]}
          (wbox [1.05 1.48 0.14] {:at [0 0 0.04] :mat win-warm})
          (wbox [1.22 0.16 0.22] {:at [0 0.78 0.07] :mat shutter-m :outline 0.45})
          (wbox [1.22 0.16 0.22] {:at [0 -0.78 0.07] :mat curb-peach :outline 0.45}))))

    ;; ── West Cross-Street East Side (recedes behind corner in Shots 03, 04, 08, 09!) ─
    (storefront [-0.6 0.22 -15.6] -90 6.8 3.65 7.2 "STOCK"   true  coral-mat)
    (storefront [-0.6 0.22 -22.8] -90 6.8 3.70 7.2 "BILLING" true  peri-bar)
    (storefront [-0.6 0.22 -30.0] -90 6.8 3.55 7.2 "ORDERS"  false coral-mat)

    ;; ── West Cross-Street West Side (frames left side of Shots 08 & 09 sky canyon!) ─
    (storefront [-22.4 0.22 -3.6]  90 7.2 3.95 7.4 ""        true  coral-mat)
    (storefront [-22.4 0.22 -11.4] 90 7.2 3.80 7.4 ""        true  coral-mat)
    (storefront [-22.4 0.22 -19.2] 90 7.2 3.65 7.4 ""        true  peri-bar)
    (storefront [-22.4 0.22 -27.0] 90 7.2 3.70 7.4 ""        false coral-mat)

    ;; ── Distant Center Focal Building at North End of Cross-Street (Shot 08 silhouette!) ─
    (storefront [-12.2 0.22 -36.5] 0 7.4 3.6 6.4 "" true coral-mat)
    (wbox [14.0 3.2 4.0] {:base [-24.0 0.22 -37.5] :mat wall-warm :outline 0.55})
    (wbox [14.0 3.6 4.0] {:base [1.0 0.22 -37.5] :mat wall-warm :outline 0.55})

    ;; ── South Sidewalk Hero Sunlit Café (wide open terrace z = 9.6..15.8!) ─
    (wgroup {:at [6.8 0.22 19.6]}
      (wbox [14.8 4.45 7.4] {:base [0 0 0] :mat wall-cream :outline 0.78})
      (wbox [15.0 0.30 7.6] {:base [0 0 0] :mat curb-peach :outline 0.55})
      (wbox [15.2 0.38 7.8] {:base [0 4.45 0] :mat roof-teal :outline 0.72})
      ; Wide periwinkle header & wide coral-and-cream striped café awning overhanging terrace!
      (wgroup {:at [0 3.38 -3.72] :rot [0 180 0]}
        (tick-awning 13.8 3.35 16 coral-mat wall-white))
      ; Deep slate-blue café picture windows matching Shots 11 & 12!
      (wbox [7.2 2.02 0.16] {:base [-1.8 0.76 -3.72] :mat glass-cafe :outline 0.65})
      (wbox [7.45 0.76 0.26] {:base [-1.8 0.0 -3.76] :mat curb-peach :outline 0.55})
      (wbox [4.4 2.02 0.16] {:base [4.6 0.76 -3.72] :mat glass-cafe :outline 0.65})
      (wbox [4.65 0.76 0.26] {:base [4.6 0.0 -3.76] :mat curb-peach :outline 0.55}))

    ; Flanking South townhouses
    (storefront [-5.2 0.22 19.8] 180 8.6 3.9 7.2 "" true coral-mat)
    (storefront [19.4 0.22 19.8] 180 9.0 3.9 7.2 "" true coral-mat)

    ;; ── Vintage Workshop Streetlamps (glowing warm in cool Act 1 mist!) ─
    (workshop-lamp [4.0  0.22 -0.65] 0)
    (workshop-lamp [12.4 0.22 -0.65] 0)
    (workshop-lamp [20.8 0.22 -0.65] 0)
    (workshop-lamp [29.4 0.22 -0.65] 0)
    (workshop-lamp [-6.2 0.22 -9.8] -90)
    (workshop-lamp [-6.2 0.22 -18.2] -90)
    (workshop-lamp [-6.2 0.22 -26.6] -90)
    (workshop-lamp [-18.2 0.22 -3.8] 90)
    (workshop-lamp [-18.2 0.22 -14.0] 90)
    (workshop-lamp [-18.2 0.22 -24.2] 90)
    (workshop-lamp [-2.2 0.22 10.3] 180)
    (workshop-lamp [19.4 0.22 10.3] 180)

    ;; ── Sidewalk Stacked Wooden Delivery Crates (Shots 03 & 04 dressing!) ─
    (stack-crates [-5.8 0.22 -13.6] 14)
    (stack-crates [12.8 0.22 -3.3] -8)]})
`;
