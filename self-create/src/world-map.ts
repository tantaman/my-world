export interface WorldPreset {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly shortName: string;
  readonly swatch: string;
  readonly source: string;
}

/**
 * Hero playable 3D diorama world — authored 100% in pure SCL!
 * Edit live via the MAP tab in the code editor (supports live color tweaks,
 * renaming the rooftop signboard, moving cars/trees/crates, adding jumpable
 * platforms, or dropping custom Form-DSL SDF sculptures with `wform`).
 */
export const CORNER_MARKET_PRESET: WorldPreset = {
  id: 'world/corner-market',
  name: 'Corner Market Plaza',
  label: 'Corner Market',
  shortName: 'Market',
  swatch: '#f0947c',
  source: `(ns workshop.market)

;; ── Warm Sunlit Diorama Palette (edit any hex for instant live preview!) ─
(def sky-col     (rgb "#efe9dc"))
(def moat-mat    {:color (rgb "#c7beaa") :shade (rgb "#b0a690") :ink (rgb "#6e6554") :outline false :cast-shadow false})
(def wall-cream  {:color (rgb "#fff1da") :shade (rgb "#e6cfa9") :ink (rgb "#59432f") :rim 0.16})
(def wall-warm   {:color (rgb "#f5e3c6") :shade (rgb "#d9c09a") :ink (rgb "#59432f") :rim 0.12})
(def wall-white  {:color (rgb "#fffaf0") :shade (rgb "#e5dccb") :ink (rgb "#574b3d") :rim 0.14})
(def coral-trim  {:color (rgb "#f0947c") :shade (rgb "#cf6e57") :ink (rgb "#63281b") :rim 0.18})
(def curb-peach  {:color (rgb "#f5ab93") :shade (rgb "#d9846a") :ink (rgb "#6b3120") :rim 0.16})
(def roof-teal   {:color (rgb "#3f6e7a") :shade (rgb "#2a4e57") :ink (rgb "#152b33") :rim 0.10})
(def glass-mint  {:color (rgb "#95d9ca") :shade (rgb "#6bb5a5") :ink (rgb "#1f5248") :metallic 0.35 :rim 0.42})
(def glow-win    {:color (rgb "#fff2b3") :shade (rgb "#f2d879") :ink (rgb "#6e551a")
                  :emissive (rgb "#ffe170") :emissive-strength 0.36 :outline 0.55})
(def shutter-tan {:color (rgb "#dfb080") :shade (rgb "#bd8a59") :ink (rgb "#593b1e")})
(def stone-gray  {:color (rgb "#d8dce4") :shade (rgb "#b8bfcc") :ink (rgb "#475063") :rim 0.08})
(def stone-dark  {:color (rgb "#8c93a3") :shade (rgb "#6a7180") :ink (rgb "#2d3340")})
(def grout-line  {:color (rgb "#c2c8d6") :shade (rgb "#aeb5c4") :outline false :cast-shadow false})
(def asphalt-mat {:color (rgb "#353a45") :shade (rgb "#252933") :ink (rgb "#14171f") :outline false :cast-shadow false})
(def road-line   {:color (rgb "#f2e1c2") :shade (rgb "#d9c49e") :outline false :cast-shadow false})
(def lawn-mat    {:color (rgb "#dce396") :shade (rgb "#bdc771") :ink (rgb "#4d591e") :outline false :cast-shadow false})
(def tree-a      {:color (rgb "#88a63f") :shade (rgb "#658025") :ink (rgb "#2c3d0c") :rim 0.22})
(def tree-b      {:color (rgb "#73912e") :shade (rgb "#526b1b") :ink (rgb "#223008") :rim 0.20})
(def shrub-mat   {:color (rgb "#6a872c") :shade (rgb "#4b631a") :ink (rgb "#1f2e08") :rim 0.24})
(def wood-dark   {:color (rgb "#63412b") :shade (rgb "#452b1b") :ink (rgb "#211209")})
(def box-tan     {:color (rgb "#de9f54") :shade (rgb "#ba7c34") :ink (rgb "#54330c")})
(def car-peach   {:color (rgb "#f7af7e") :shade (rgb "#d9844e") :ink (rgb "#612f12") :metallic 0.22 :rim 0.38})
(def car-mint    {:color (rgb "#7fd4c4") :shade (rgb "#52ad9d") :ink (rgb "#164d44") :metallic 0.22 :rim 0.38})
(def car-cab     {:color (rgb "#fff0db") :shade (rgb "#e0cbb0") :ink (rgb "#59432f") :rim 0.28})
(def tire-mat    {:color (rgb "#252a36") :shade (rgb "#161921") :ink (rgb "#0b0d12")})
(def basket-red  {:color (rgb "#e64e45") :shade (rgb "#b82e27") :ink (rgb "#4d0d0a")})
(def dark-metal  {:color (rgb "#2d3340") :shade (rgb "#1b1f29") :ink (rgb "#0c0e14") :metallic 0.35})
(def lamp-glow   {:color (rgb "#fffcf0") :shade (rgb "#f0e8d0") :ink (rgb "#524c3e")
                  :emissive (rgb "#fff3c4") :emissive-strength 0.55})
(def awning-bar  {:color (rgb "#8fa3d6") :shade (rgb "#6a7eb5") :ink (rgb "#2b375c") :rim 0.22})
(def tape-cream  {:color (rgb "#f5e6c8") :shade (rgb "#dec9a4") :outline false :cast-shadow false})
(def mint-bin    {:color (rgb "#7dc4a8") :shade (rgb "#579e82") :ink (rgb "#1d4a38")})

;; ── Reusable Architectural Helpers ───────────────────────────────────────

(defn striped-awning [w depth stripes]
  (let [sw (/ w stripes)]
    (wgroup {}
      ; Periwinkle-blue top awning header bar (straight from inspo!)
      (wbox [(+ w 0.16) 0.15 0.16] {:at [0 0.33 0.05] :mat awning-bar :outline 0.55})
      ; Sloped alternating coral & cream fabric panels + cute front scallop droop
      (for [i (range stripes)
            :let [x (* (- i (* (- stripes 1) 0.5)) sw)
                  mat (if (even? i) coral-trim wall-white)]]
        (wgroup {:at [x 0 0]}
          (wbox [(- sw 0.01) 0.08 depth]
            {:at [0 0.14 (* depth 0.46)] :rot [34 0 0] :mat mat :outline 0.55})
          (wbox [(- sw 0.01) 0.18 0.07]
            {:at [0 -0.06 (* depth 0.88)] :mat mat :outline 0.55}))))))

(defn street-lamp [pos yaw]
  (wgroup {:at pos :rot [0 yaw 0]}
    ; Concrete foot + slender walnut pole
    (wcyl {:r 0.22 :rt 0.16 :h 0.24 :sides 10 :base [0 0 0] :mat stone-dark :solid true})
    (wcyl {:r 0.085 :rt 0.065 :h 5.6 :sides 10 :base [0 0.24 0] :mat wood-dark :solid true})
    ; Iconic multi-arm staggered glowing lamp hoods!
    (wbox [2.0 0.055 0.055] {:at [0.95 4.45 0] :rot [0 0 12] :mat wood-dark :outline 0.5})
    (wbox [0.58 0.11 0.34]  {:at [1.92 4.64 0] :rot [0 0 10] :mat lamp-glow :outline 0.65})
    (for [row [[0.42 4.90 0.35 12] [-0.42 5.05 -0.35 -12]
               [0.44 5.34 -0.32 10] [-0.40 5.52 0.32 -10]
               [0.36 5.76 0.0 8]]
          :let [[ox oy oz rz] row]]
      (wgroup {}
        (wbox [(abs ox) 0.045 0.045] {:at [(* ox 0.5) (- oy 0.06) (* oz 0.5)] :mat wood-dark :outline false})
        (wbox [0.46 0.10 0.28] {:at [ox oy oz] :rot [0 0 rz] :mat lamp-glow :outline 0.6})))))

(defn toy-car [pos yaw body-mat]
  (wgroup {:at pos :rot [0 yaw 0]}
    ; Jumpable solid lower chassis + warm cabin
    (wbox [2.85 0.64 1.52] {:base [0 0.26 0] :mat body-mat :solid true :tag :car})
    (wbox [1.56 0.56 1.32] {:base [-0.14 0.88 0] :mat car-cab :solid true :tag :car})
    ; Tinted windshield, rear glass & side windows
    (wbox [0.10 0.42 1.12] {:at [0.64 1.14 0] :rot [0 0 -10] :mat glass-mint :outline 0.45})
    (wbox [0.10 0.40 1.10] {:at [-0.90 1.14 0] :rot [0 0 8] :mat glass-mint :outline 0.45})
    (wbox [1.12 0.36 1.36] {:at [-0.14 1.15 0] :mat glass-mint :outline 0.45})
    ; Chrome bumpers, glowing headlights & coral taillights
    (wbox [0.16 0.16 1.44] {:at [1.44 0.40 0] :mat wall-white :outline 0.6})
    (wbox [0.16 0.16 1.44] {:at [-1.44 0.40 0] :mat wall-white :outline 0.6})
    (for [sz [-0.46 0.46]]
      (wgroup {}
        (wbox [0.09 0.16 0.24] {:at [1.43 0.64 sz] :mat lamp-glow :outline 0.45})
        (wbox [0.09 0.15 0.22] {:at [-1.43 0.64 sz] :mat basket-red :outline 0.45})))
    ; 4 chunky cartoon rubber tires + white hubcaps
    (for [sx [-0.88 0.88] sz [-0.74 0.74]]
      (wgroup {:at [sx 0.30 sz]}
        (wcyl {:r 0.30 :h 0.22 :sides 14 :at [0 0 0] :rot [90 0 0] :mat tire-mat :outline 0.7})
        (wcyl {:r 0.14 :h 0.25 :sides 10 :at [0 0 0] :rot [90 0 0] :mat wall-white :outline false})))))

(defn prism-tree [pos w h crown-mat]
  (wgroup {:at pos}
    ; Crisp iconic tall olive-green geometric diorama tree!
    (wcyl {:r 0.22 :rt 0.18 :h 1.25 :sides 10 :base [0 0 0] :mat wood-dark :solid true :tag :tree})
    (wbox [w h w] {:base [0 1.10 0] :mat crown-mat :solid true :blocks-proj false})))

(defn park-bench [pos yaw]
  (wgroup {:at pos :rot [0 yaw 0]}
    (wbox [2.2 0.14 0.68] {:base [0 0.42 0] :mat box-tan :solid true :blocks-proj false})
    (wbox [2.2 0.38 0.12] {:base [0 0.54 -0.28] :rot [-12 0 0] :mat box-tan})
    (for [sx [-0.82 0.82]]
      (wbox [0.16 0.42 0.60] {:base [sx 0 0] :mat dark-metal}))))

(defn shopping-rack [pos yaw]
  (wgroup {:at pos :rot [0 yaw 0]}
    (wbox [1.48 0.58 0.72] {:base [0 0 0] :mat dark-metal :solid true})
    (wbox [0.52 0.68 0.62] {:base [0.38 0.10 0] :mat basket-red :outline 0.55})
    (wbox [0.46 0.50 0.58] {:base [-0.36 0.24 0] :mat basket-red :outline 0.55})
    (wbox [1.54 0.08 0.08] {:at [0 0.80 0.28] :mat wall-white :outline 0.5})))

(defn townhouse [pos yaw w h d cols body-mat]
  (wgroup {:at pos :rot [0 yaw 0]}
    ; Multi-story warm cream backdrop apartment block framing the neighborhood
    (wbox [w h d] {:base [0 0 0] :mat body-mat :outline 0.65})
    ; Crisp cornice ledge bands + flat roof
    (wbox [(+ w 0.5) 0.26 (+ d 0.5)] {:base [0 (* h 0.46) 0] :mat wall-white :outline 0.55})
    (wbox [(+ w 0.6) 0.32 (+ d 0.6)] {:base [0 h 0] :mat wall-white :outline 0.6})
    (wbox [(- w 0.4) 0.20 (- d 0.4)] {:base [0 (+ h 0.22) 0] :mat roof-teal :outline false})
    ; Warm glowing upper-floor paned windows with peach lintels
    (for [floor-y [(* h 0.60) (* h 0.80)]
          i (range cols)
          :let [span (- w 2.4)
                wx (if (> cols 1) (- (* (/ i (- cols 1)) span) (* span 0.5)) 0)]]
      (wgroup {:at [wx floor-y (* d 0.5)]}
        (wbox [0.98 1.24 0.14] {:at [0 0 0.05] :mat glow-win})
        (wbox [1.14 0.16 0.24] {:at [0 0.66 0.08] :mat shutter-tan :outline 0.45})
        (wbox [1.10 0.12 0.20] {:at [0 -0.64 0.07] :mat wall-white :outline 0.45})
        ; Delicate window muntin crossbars
        (wbox [0.06 1.20 0.18] {:at [0 0 0.06] :mat wall-white :outline false})
        (wbox [0.94 0.06 0.18] {:at [0 0.10 0.06] :mat wall-white :outline false})))
    ; Ground-floor glowing arched entries + stepped stone stoops & handrails
    (for [i (range cols)
          :let [span (- w 2.4)
                wx (if (> cols 1) (- (* (/ i (- cols 1)) span) (* span 0.5)) 0)
                is-door (= (mod i 2) 1)]]
      (if is-door
        (wgroup {:at [wx 0 (* d 0.5)]}
          (wbox [1.08 2.05 0.16] {:base [0 0.52 0.04] :mat glow-win})
          (wcyl {:r 0.54 :h 0.16 :sides 12 :at [0 2.57 0.04] :rot [90 0 0] :mat glow-win :outline false})
          ; Stepped stone stoop stairs
          (wbox [1.56 0.52 0.72] {:base [0 0 0.36] :mat stone-dark :outline 0.5})
          (wbox [1.56 0.34 0.44] {:base [0 0 0.92] :mat stone-dark :outline 0.5})
          (wbox [1.56 0.17 0.40] {:base [0 0 1.32] :mat stone-dark :outline 0.5})
          (for [rx [-0.74 0.74]]
            (wbox [0.14 0.44 1.38] {:base [rx 0.22 0.72] :rot [18 0 0] :mat stone-gray :outline 0.45})))
        (wgroup {:at [wx 1.95 (* d 0.5)]}
          (wbox [0.98 1.28 0.14] {:at [0 0 0.05] :mat glow-win})
          (wbox [1.14 0.16 0.22] {:at [0 0.68 0.08] :mat shutter-tan :outline 0.45})
          (wbox [0.06 1.24 0.18] {:at [0 0 0.06] :mat wall-white :outline false})
          (wbox [0.94 0.06 0.18] {:at [0 0.06 0.06] :mat wall-white :outline false}))))))

;; ── Cute Form-DSL SDF Prop: Workshop Fire Hydrant! ───────────────────────
(def sdf-hydrant
  (let [red-h {:color (rgb "#f0463a") :ink (rgb "#59100b") :shade (rgb "#bd2419") :rim 0.45}
        cap-h {:color (rgb "#ffd147") :ink (rgb "#5e4604") :metallic 0.5}]
    (union
      (paint red-h
        (smooth-union 0.06
          (at [0 0.42 0] (cylinder {:r 0.22 :h 0.72 :round 0.05}))
          (at [0 0.82 0] (sphere 0.23))))
      (paint cap-h (at [0 0.08 0] (cylinder {:r 0.28 :h 0.12 :round 0.03})))
      (paint cap-h (at [0 1.06 0] (cylinder {:r 0.09 :h 0.12 :round 0.02})))
      (paint cap-h (mirror :x (at [0.24 0.56 0] (rot [0 0 90] (cylinder {:r 0.09 :h 0.14 :round 0.02})))))
      (at [0 0.62 0.21] (eye {:r 0.095 :pupil 0.46 :lid 0.15 :lid-color (rgb "#f0463a")})))))

;; ── Complete Playable World Definition ───────────────────────────────────

(defworld :world/corner-market
  {:name "Corner Market Plaza"
   :sky sky-col
   :shadow-color (rgb "#473c35")
   :shadow-opacity 0.20
   :outline-scale 0.60
   :bounds [-14.2 14.2 -13.4 10.6]
   :spawns
   {:p1           {:at [0 0.0 6.2]     :yaw 180}
    :p2           {:at [0 0.16 -0.8]   :yaw 0}
    :ai1          {:at [-4.4 0.16 0.3] :yaw 90}
    :ai2          {:at [4.4 0.16 0.3]  :yaw -90}
    :preview1     {:at [-2.6 0.16 0.2] :yaw 28}
    :preview2     {:at [2.6 0.16 0.2]  :yaw -28}
    :preview-solo {:at [0 0.16 0.2]    :yaw 20}}

   :blocks
   [;; ── Soft Outer Tabletop Diorama Ground & Peach Island Slab ─────────
    (wbox [140 0.4 140] {:base [0 -1.05 -4] :mat moat-mat :receive-shadow false})
    ; Thick salmon-peach outer diorama platform slab (top at -0.06 so asphalt at 0.00 never z-fights!)
    (wbox [30.8 0.66 26.6] {:base [0 -0.72 -1.4] :mat curb-peach :outline 0.75 :cast-shadow false})
    (wbox [30.8 0.28 0.78] {:base [0 -0.06 11.51]  :mat curb-peach :outline 0.7})
    (wbox [30.8 0.28 0.78] {:base [0 -0.06 -14.31] :mat curb-peach :outline 0.7})
    (wbox [0.78 0.28 25.04] {:base [-15.01 -0.06 -1.4] :mat curb-peach :outline 0.7})
    (wbox [0.78 0.28 25.04] {:base [15.01 -0.06 -1.4]  :mat curb-peach :outline 0.7})

    ;; ── Charcoal Asphalt Corner Avenue & Crosswalk ─────────────────────
    (wbox [29.24 0.06 25.04] {:base [0 -0.06 -1.4] :mat asphalt-mat :shadow-plane true})
    ; Warm cream road lane divider bars along South avenue
    (for [lx [-10.5 -6.0 6.0 10.5]]
      (wbox [2.4 0.016 0.26] {:base [lx 0.002 7.1] :mat road-line}))
    ; Stop bars & classic zebra crosswalk right in front of the market!
    (for [cx [-2.4 -1.2 0.0 1.2 2.4]]
      (wbox [0.66 0.016 3.8] {:base [cx 0.002 7.1] :mat road-line}))
    ; West side-street lane dashes
    (for [lz [-9.5 -4.5 1.8]]
      (wbox [0.26 0.016 2.4] {:base [-11.3 0.002 lz] :mat road-line}))

    ;; ── Raised Tiled Stone Sidewalk & Wide Open Market Forecourt ───────
    (wbox [22.4 0.16 17.6] {:base [3.2 0 -5.2] :mat stone-gray :solid true :blocks-proj false
                            :outline 0.55 :cast-shadow false :shadow-plane true})
    ; Subtle coral curb lip wrapping the South & West edges of the plaza (non-overlapping corner)
    (wbox [22.66 0.18 0.24] {:base [3.12 0 3.70]  :mat curb-peach :outline 0.45 :cast-shadow false})
    (wbox [0.24 0.18 17.64] {:base [-8.09 0 -5.24] :mat curb-peach :outline 0.45 :cast-shadow false})
    ; Crisp light sidewalk tile grid seams across the front battle plaza
    (for [tx [-6.0 -3.5 -1.0 1.5 4.0 6.5 9.0 11.5]]
      (wbox [0.06 0.012 7.4] {:base [tx 0.158 -0.2] :mat grout-line}))
    (for [tz [-3.2 -1.0 1.2]]
      (wbox [21.8 0.012 0.06] {:base [3.2 0.158 tz] :mat grout-line}))

    ;; ── Pistachio-Olive Pocket-Park Lawn Strip (East flank) ────────────
    (wbox [7.2 0.02 14.0] {:base [10.4 0.155 -6.2] :mat lawn-mat})
    (wbox [5.2 0.02 1.8]  {:base [-0.2 0.155 -4.0] :mat lawn-mat})

    ;; ── HERO CENTERPIECE: 2-Story Corner Market (超级市) ───────────────
    (wgroup {:at [-0.4 0.16 -8.4]}
      ; Ground floor solid core (roof terrace at y = 2.55 + 0.16 = 2.71!)
      (wbox [10.4 2.55 7.2] {:base [0 0 0] :mat wall-cream :solid true :tag :market-base})
      ; Terracotta-coral base plinth & upper 1st-floor trim stripe
      (wbox [10.6 0.24 7.4] {:base [0 0 0]    :mat coral-trim :outline 0.55})
      (wbox [10.6 0.20 7.4] {:base [0 2.34 0] :mat coral-trim :outline 0.55})
      ; Deep slate-teal lower terrace roof + crisp white parapet edges
      (wbox [10.2 0.08 7.0] {:base [0 2.51 0] :mat roof-teal :outline false :shadow-plane true})
      (wbox [10.6 0.34 0.26] {:base [0 2.54 3.55]  :mat wall-cream :outline 0.5})
      (wbox [10.6 0.34 0.26] {:base [0 2.54 -3.55] :mat wall-cream :outline 0.5})
      (wbox [0.26 0.34 6.84] {:base [5.17 2.54 0]  :mat wall-cream :outline 0.5})
      ; Leave a clean doorway gap on West parapet so fighters walk right off the stairs onto the roof!
      (wbox [0.26 0.34 3.22] {:base [-5.17 2.54 1.81] :mat wall-cream :outline 0.5})

      ; Front entrance vestibule bump-out + mint-aqua sliding doors + striped awning!
      (wbox [3.6 2.50 0.70] {:base [-1.5 0 3.72] :mat wall-cream :solid true})
      (wbox [3.74 0.20 0.80] {:base [-1.5 2.32 3.74] :mat coral-trim :outline 0.5})
      (wbox [2.4 1.92 0.16] {:base [-1.5 0.02 4.04] :mat glass-mint :outline 0.55})
      (wbox [0.08 1.92 0.20] {:base [-1.5 0.02 4.06] :mat wall-white :outline false})
      (wgroup {:at [-1.5 2.02 4.06]}
        (striped-awning 3.2 1.35 11))

      ; Ground-floor front storefront windows (right of entrance)
      (for [wx [1.9 3.6]]
        (wgroup {:at [wx 1.15 3.60]}
          (wbox [1.28 1.02 0.14] {:at [0 0 0.02] :mat glass-mint :outline 0.55})
          (wbox [1.40 0.11 0.20] {:at [0 -0.54 0.04] :mat wall-white :outline 0.45})
          (wbox [0.06 1.00 0.18] {:at [0 0 0.04] :mat wall-white :outline false})))
      ; Left front display window
      (wbox [1.18 1.02 0.14] {:at [-4.25 1.15 3.62] :mat glass-mint :outline 0.55})
      (wbox [1.30 0.11 0.20] {:at [-4.25 0.61 3.64] :mat wall-white :outline 0.45})

      ; East side entrance + second iconic striped awning!
      (wbox [0.65 2.50 3.1] {:base [5.32 0 -0.1] :mat wall-cream :solid true})
      (wbox [0.16 1.92 2.1] {:base [5.62 0.02 -0.1] :mat glass-mint :outline 0.55})
      (wgroup {:at [5.64 2.02 -0.1] :rot [0 90 0]}
        (striped-awning 2.7 1.25 9))

      ; Small painted comic storefront plaques (matching inspo!)
      (wsign {:text "市场" :size [1.08 0.56 0.12] :at [-4.15 2.16 3.68]
              :bg (rgb "#fff9f0") :fg (rgb "#262b33") :border (rgb "#262b33") :outline 0.5})
      (wsign {:text "FRESH" :size [1.16 0.52 0.12] :at [1.35 2.14 3.68]
              :bg (rgb "#fff9f0") :fg (rgb "#262b33") :border (rgb "#262b33") :outline 0.5})

      ; ── Upper 2nd Story Set-Back Volume ──
      (wbox [8.2 2.45 5.4] {:base [-0.2 2.55 -0.25] :mat wall-cream :solid true :tag :market-top})
      (wbox [8.4 0.20 5.6] {:base [-0.2 2.58 -0.25] :mat coral-trim :outline 0.5})
      (wbox [8.4 0.22 5.6] {:base [-0.2 4.82 -0.25] :mat coral-trim :outline 0.55})
      ; Continuous mint-aqua horizontal ribbon windows on front & sides!
      (wbox [7.4 0.82 0.14] {:at [-0.2 3.96 2.45] :mat glass-mint :outline 0.5})
      (for [mx [-2.8 -1.2 0.4 2.0]]
        (wbox [0.09 0.84 0.18] {:at [mx 3.96 2.46] :mat wall-white :outline false}))
      (wbox [0.14 0.82 4.4] {:at [3.90 3.96 -0.25] :mat glass-mint :outline 0.5})
      (wbox [0.14 0.82 4.4] {:at [-4.30 3.96 -0.25] :mat glass-mint :outline 0.5})
      ; Colorful red/gold/indigo accent transom tiles (straight from inspo!)
      (wbox [0.76 0.28 0.16] {:at [1.65 4.54 2.46] :mat coral-trim :outline 0.45})
      (wbox [0.72 0.28 0.16] {:at [2.44 4.54 2.46] :mat box-tan :outline 0.45})
      (wbox [0.72 0.28 0.16] {:at [3.20 4.54 2.46] :color (rgb "#5a6ea8") :outline 0.45})
      ; Upper slate-teal roof + crisp cream parapet frame
      (wbox [8.0 0.08 5.2]  {:base [-0.2 4.98 -0.25] :mat roof-teal :outline false :shadow-plane true})
      (wbox [8.4 0.34 0.26] {:base [-0.2 5.02 2.42]  :mat wall-cream :outline 0.55})
      (wbox [8.4 0.34 0.26] {:base [-0.2 5.02 -2.92] :mat wall-cream :outline 0.55})
      (wbox [0.26 0.34 5.08] {:base [3.87 5.02 -0.25] :mat wall-cream :outline 0.55})
      (wbox [0.26 0.34 5.08] {:base [-4.27 5.02 -0.25] :mat wall-cream :outline 0.55})

      ; ── Rooftop HVAC Penthouse, Louver Slats & Antenna Poles ──
      (wgroup {:at [-0.3 5.04 -0.95]}
        (wbox [3.3 1.08 2.2] {:base [0 0 0] :mat wall-cream :solid true})
        (wbox [3.42 0.16 2.32] {:base [0 0.02 0] :mat coral-trim :outline 0.45})
        (wbox [2.9 0.18 1.8] {:base [0 1.02 0] :mat dark-metal :outline 0.45})
        (for [i (range 6)
              :let [lx (+ -1.1 (* i 0.44))]]
          (wbox [0.16 0.14 1.72] {:base [lx 1.12 0] :mat stone-gray :outline 0.35}))
        (wsign {:text "WORKSHOP" :size [1.9 0.44 0.10] :at [0 0.58 1.12]
                :bg (rgb "#2d2a29") :fg (rgb "#fff4e0") :outline 0.4})
        ; Six thin white rooftop antenna pipes!
        (for [ap [[-1.5 1.1 0.8] [-0.6 1.1 0.9] [0.7 1.1 0.9] [1.5 1.1 0.8] [-1.1 1.1 -0.9] [1.2 1.1 -0.9]]
              :let [[ax ay az] ap]]
          (wcyl {:r 0.055 :h 1.25 :sides 8 :base [ax ay az] :mat wall-white :outline 0.45})))
      ; Secondary mini stair-head penthouse + roof vent cubes
      (wgroup {:at [2.25 5.04 0.25]}
        (wbox [1.55 1.12 1.45] {:base [0 0 0] :mat wall-cream})
        (wbox [1.64 0.15 1.54] {:base [0 0.02 0] :mat coral-trim :outline 0.45})
        (wbox [0.68 0.36 0.12] {:at [0 0.66 0.72] :mat glass-mint :outline 0.4}))
      (for [vp [[-2.7 0.7] [-1.2 1.3] [0.4 1.1]]
            :let [[vx vz] vp]]
        (wgroup {:at [vx 5.06 vz]}
          (wbox [0.62 0.32 0.46] {:base [0 0 0] :mat wall-white :outline 0.45})
          (wbox [0.66 0.10 0.50] {:base [0 0 0] :mat coral-trim :outline false})))

      ; ── Iconic Bold Rooftop Signboard (edit :text live in WORLD tab!) ──
      (wcyl {:r 0.10 :h 2.55 :sides 10 :base [1.55 2.54 3.20] :mat wall-white :outline 0.55})
      (wcyl {:r 0.10 :h 2.55 :sides 10 :base [4.35 2.54 3.20] :mat wall-white :outline 0.55})
      (wsign {:text "超级市" :sub "" :size [4.25 1.92 0.24] :base [2.95 3.12 3.22]
              :bg (rgb "#262b33") :fg (rgb "#fffbf2") :double-sided true :outline 0.85})

      ; Two cute cardboard delivery boxes tucked on the lower terrace roof ledge
      (wbox [0.58 0.50 0.56] {:base [3.35 2.58 2.25] :rot [0 18 0] :mat box-tan :outline 0.55})
      (wbox [0.46 0.42 0.46] {:base [4.05 2.58 2.15] :rot [0 -12 0] :mat box-tan :outline 0.55})

      ; ── Climbable West Delivery Stairs right onto the 1st-Floor Roof! ──
      (for [s (range 6)
            :let [sy (* (+ s 1) 0.42)
                  sz (+ 0.9 (* s -0.68))]]
        (wbox [1.55 sy 0.76] {:base [-6.0 0 sz] :mat stone-dark :solid true :blocks-proj (> sy 1.2) :outline 0.5}))
      (wbox [1.65 2.52 1.15] {:base [-6.0 0 -3.15] :mat stone-gray :solid true :outline 0.5 :shadow-plane true}))

    ;; ── Stylized Geometric Olive Trees & Pocket Park (East Lawn) ───────
    (prism-tree [8.4 0.16 -8.8]  1.45 3.65 tree-a)
    (prism-tree [11.6 0.16 -9.8] 1.65 4.25 tree-b)
    (prism-tree [11.8 0.16 -4.6] 1.35 3.10 tree-a)
    ; Plump round diorama shrubs & mint recycling bins
    (wsphere {:r 0.48 :scale [0.85 1.45 0.85] :base [6.2 0.16 -4.1] :mat shrub-mat :solid true})
    (wsphere {:r 0.55 :scale [1.1 0.95 1.0]   :base [12.4 0.16 -1.5] :mat shrub-mat :solid true})
    (wsphere {:r 0.44 :scale [1.0 1.2 1.0]    :base [7.6 0.16 -11.4] :mat shrub-mat})
    (wcyl {:r 0.26 :h 0.62 :sides 12 :base [9.9 0.16 -3.8]  :mat mint-bin :solid true :blocks-proj false})
    (wcyl {:r 0.24 :h 0.52 :sides 12 :base [10.6 0.16 -4.1] :mat mint-bin :solid true :blocks-proj false})
    (park-bench [9.8 0.16 1.2] 0)

    ;; ── Interactive Street-Level Props & Cover ─────────────────────────
    (shopping-rack [-4.0 0.16 -3.1] 8)
    ; Open-front wooden delivery shelf with crisp white crates tucked inside!
    (wgroup {:at [-6.7 0.16 -4.6] :rot [0 18 0]}
      (wbox [1.02 1.38 0.20] {:base [0 0 -0.34] :mat wood-dark :solid true})
      (wbox [0.14 1.38 0.86] {:base [-0.44 0 0] :mat wood-dark :solid true})
      (wbox [0.14 1.38 0.86] {:base [0.44 0 0] :mat wood-dark :solid true})
      (wbox [1.04 0.12 0.90] {:base [0 1.32 0] :mat wood-dark})
      (wbox [0.80 0.08 0.78] {:base [0 0.12 0.02] :mat wood-dark :outline false})
      (wbox [0.80 0.08 0.78] {:base [0 0.70 0.02] :mat wood-dark :outline false})
      (wbox [0.68 0.42 0.62] {:base [0 0.20 0.10] :mat wall-white :outline 0.45})
      (wbox [0.68 0.42 0.62] {:base [0 0.78 0.10] :mat wall-white :outline 0.45}))
    ; Cute jumpable vending / snack cooler kiosk right of the market entrance
    (wgroup {:at [3.4 0.16 -3.3] :rot [0 -10 0]}
      (wbox [0.92 1.06 0.82] {:base [0 0 0] :mat wall-white :solid true})
      (wbox [0.96 0.20 0.86] {:base [0 0.90 0] :mat basket-red :outline 0.55})
      (wsign {:text "ICE" :size [0.68 0.36 0.06] :at [0 0.52 0.41]
              :bg (rgb "#3f6e7a") :fg (rgb "#fffaf0") :outline false}))
    ; Jumpable cardboard parcel crates with packing-tape strips near East plaza
    (wgroup {:at [6.8 0.16 -1.4] :rot [0 14 0]}
      (wbox [1.05 0.72 0.95] {:base [0 0 0] :mat box-tan :solid true :outline 0.7})
      (wbox [1.04 0.015 0.16] {:base [0 0.722 0] :mat tape-cream}))
    (wgroup {:at [7.65 0.16 -2.2] :rot [0 -18 0]}
      (wbox [0.78 0.64 0.78] {:base [0 0 0] :mat box-tan :solid true :outline 0.7})
      (wbox [0.14 0.015 0.77] {:base [0 0.642 0] :mat tape-cream}))

    ; Iconic Multi-Arm Modern Diorama Streetlamps!
    (street-lamp [-7.4 0.16 2.8] -28)
    (street-lamp [13.2 0.16 2.9] 155)

    ; Cute Form-DSL SDF Fire Hydrant on the corner curb!
    (wform sdf-hydrant {:at [-7.35 0.16 0.6] :rot [0 35 0] :scale 0.95 :res 22 :solid true :collider [0.65 0.95 0.65]})

    ; Parked Peach & Mint Toy Cars (jumpable roofs + projectile cover — right in frame!)
    (toy-car [-10.2 0.0 -1.2] 94  car-peach)
    (toy-car [7.8   0.0  6.6] 174 car-mint)

    ;; ── Surrounding Warm Cream Neighborhood Apartment Blocks ───────────
    ;; Seated flush on the outer tabletop ground (-0.65); South camera stays wide open!
    (townhouse [-11.5 -0.65 -21.2] 0   13.8 9.0 7.2 4 wall-warm)
    (townhouse [6.8   -0.65 -21.8] 0   16.2 9.6 7.2 4 wall-cream)
    (townhouse [-22.4 -0.65 -7.5]  90  15.6 8.4 7.0 4 wall-warm)
    (townhouse [22.6  -0.65 -8.2]  -90 15.2 8.8 7.0 4 wall-cream)]})
`,
};

/**
 * The original clean circular studio fighting ring — now authored in pure SCL
 * so you can live-edit its radius, colors, post count, or drop custom props right
 * from the MAP code tab!
 */
export const WORKSHOP_ARENA_PRESET: WorldPreset = {
  id: 'world/workshop-arena',
  name: 'Classic Arena',
  label: 'Classic Arena',
  shortName: 'Arena',
  swatch: '#88b4e8',
  source: `(ns workshop.arena)

;; ── Classic Studio Ring Palette (edit any hex for instant live preview!) ─
(def arena-r    15.0)
(def post-count 8)
(def sky-col    (rgb "#edf3fb"))
(def floor-mat  {:color (rgb "#f7f8fc") :shade (rgb "#f7f8fc") :outline false :cast-shadow false})
(def ring-mat   {:color (rgb "#dce5f4") :shade (rgb "#dce5f4") :outline false :cast-shadow false})
(def rim-mat    {:color (rgb "#28324a") :shade (rgb "#28324a") :outline false :cast-shadow false})
(def side-mat   {:color (rgb "#dbe3f0") :shade (rgb "#c2cde0") :ink (rgb "#28324a") :outline false :cast-shadow false})
(def post-mat   {:color (rgb "#88b4e8") :shade (rgb "#6695d1") :ink (rgb "#1f365c") :rim 0.18})
(def cap-mat    {:color (rgb "#ff9b26") :shade (rgb "#e07b12") :ink (rgb "#1f365c") :rim 0.25})

(defworld :world/workshop-arena
  {:name "Classic Arena"
   :sky sky-col
   :shadow-color (rgb "#46526b")
   :shadow-opacity 0.18
   :outline-scale 0.85
   :radius arena-r
   :spawns
   {:p1           {:at [0 0 6.0]     :yaw 180}
    :p2           {:at [0 0 -2.4]    :yaw 0}
    :ai1          {:at [-4.8 0 0]    :yaw 90}
    :ai2          {:at [4.8 0 0]     :yaw -90}
    :preview1     {:at [-2.6 0 0.2]  :yaw 28}
    :preview2     {:at [2.6 0 0.2]   :yaw -28}
    :preview-solo {:at [0 0 0.2]     :yaw 20}}

   :blocks
   [;; ── Circular Cel-Shaded Slab & Concentric Guide Rings ──────────────
    (wcyl {:r (+ arena-r 0.35) :rt arena-r :h 0.86 :sides 64 :base [0 -0.90 0] :mat side-mat})
    ; Outer navy ink rim + directional shadow receiver at y = +0.004
    (wcyl {:r (+ arena-r 0.06) :h 0.020 :sides 64 :base [0 -0.040 0] :mat rim-mat :shadow-plane true})
    ; Crisp layered discs (4mm vertical separation -> zero z-fighting!)
    (wcyl {:r (- arena-r 0.16) :h 0.008 :sides 64 :base [0 -0.024 0] :mat floor-mat})
    (wcyl {:r (+ (* arena-r 0.66) 0.06) :h 0.008 :sides 64 :base [0 -0.020 0] :mat ring-mat})
    (wcyl {:r (- (* arena-r 0.66) 0.06) :h 0.008 :sides 64 :base [0 -0.016 0] :mat floor-mat})
    (wcyl {:r (+ (* arena-r 0.33) 0.06) :h 0.008 :sides 64 :base [0 -0.012 0] :mat ring-mat})
    (wcyl {:r (- (* arena-r 0.33) 0.06) :h 0.008 :sides 64 :base [0 -0.008 0] :mat floor-mat})

    ;; ── 8 Sky-Blue & Orange Perimeter Bumper Posts ─────────────────────
    (for [i (range post-count)
          :let [deg (+ (* (/ i post-count) 360.0) (/ 180.0 post-count))
                rad (* deg (/ pi 180.0))
                pr  (- arena-r 0.55)
                px  (* (cos rad) pr)
                pz  (* (sin rad) pr)]]
      (wgroup {:at [px 0 pz] :rot [0 (- deg) 0]}
        (wbox [0.70 1.00 0.70] {:base [0 0 0] :mat post-mat :solid true :outline 1.0 :tag :post})
        (wbox [0.84 0.24 0.84] {:base [0 0.96 0] :mat cap-mat :outline 1.0})))]})
`,
};

export const WORLD_PRESETS: readonly WorldPreset[] = [
  CORNER_MARKET_PRESET,
  WORKSHOP_ARENA_PRESET,
];

export const DEFAULT_WORLD_PRESET: WorldPreset = CORNER_MARKET_PRESET;

export function findWorldPreset(query: string | null | undefined): WorldPreset | undefined {
  if (!query) return undefined;
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  if (q === 'arena' || q === 'classic' || q === 'original') return WORKSHOP_ARENA_PRESET;
  if (q === 'market' || q === 'world' || q === 'plaza') return CORNER_MARKET_PRESET;
  return WORLD_PRESETS.find((w) => w.id === q || w.id === `world/${q}`);
}
