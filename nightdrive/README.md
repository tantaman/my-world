# nightdrive

A study beside the abduction's (`../abduction/`), on the same stack and the
same look: driving alone at night, westbound on an interstate that is on no
map. The idea is the film *Interstate 60* (2002, James Marsden), whose
road isn't on any map either; there is no real I-60, so the shields here say
60, and the towns on the signs are made up. Or take the back roads instead:
a two-lane county road with a double yellow line, curves you take at 40,
telephone poles, farms close by. The road goes on for as long as you drive, grown from
a seed, and everything on it is made in code: the land, the trees, the car,
the other traffic, the sky, the sound and the three radio stations. The
only things that are not are CC0 photographs of real surfaces (asphalt,
concrete, gravel, grass, leaves, bark), fetched on demand and used for their
grain, never their colour, as in the abduction study.

```bash
node nightdrive/tools/assets.mjs     # fetch the CC0 photo surfaces the page asks for (needs curl); once
npm run nightdrive                   # the page, http://localhost:5175 (pick the road and the weather, click Drive)
npm run nightdrive:build             # a static page in nightdrive/dist/
npm run nightdrive:test              # the road, in Node: grown the same every time, smooth, no NaN
node nightdrive/tools/look.mjs name "at=8070&high"    # a still at any URL parameters, into out/look/
node nightdrive/tools/smoke.mjs      # a play-through, headless: every key, nothing throws, the car moves
node nightdrive/tools/console.mjs "at=5000" 30         # what the page says in its console, for a page that will not draw
```

## Driving

It starts on cruise control, holding 65 in the right lane (55 on the back
roads), so you can just watch. Steer and you have the wheel; brake and
cruise lets go; C takes it back. On cruise it keeps its lane, slows for
curves and behind a slower truck, and on the interstate passes it when the
left lane is clear.

| Key | |
| --- | --- |
| W ↑ / S ↓ | throttle / brake |
| A D / ← → | steer |
| C | cruise and lane keeping, on or off |
| H | high beams |
| R / T | the radio's next station / off (off, it shows the clock) |
| I | wipers: off, intermittent, on, fast |
| Q / E | turn signals |
| V | view: the driver's seat, the hood, behind the car |
| M | sound on or off |
| drag | look round |

A gamepad works too (triggers, left stick; A cruise, Y high beams, X radio,
B view, the bumpers the signals).

URL parameters, all read in `src/params.js`: `?road=interstate|back`, `?seed=` another road,
`?at=` metres down it, `?speed=`, `?weather=clear|mist|rain|fog`, `?moon=0..1`,
`?hour=`, `?high`, `?view=cabin|hood|chase`, `?look=yaw,pitch`; for stills,
`?oncoming=90`, `?ahead=60`, `?behind=40` put traffic there and `?wipe=0.3`
puts the wipers part way through a sweep; `?scale=0.5` draws smaller,
`?stats` shows frame time and counts, `?mute`, `?webgl` (WebGPURenderer's
WebGL 2 backend), `?shot` (stop after a few frames, for the tools), and
`?no=bloom,scatter,beamair,streak,shadows,trees,drops,grain,sky,traffic,glints,signs,cabin,mirror`
leaves a part out to see what it looks like and costs.

## How it's put together

- **The road** (`src/route/road.js`) is a function of distance along it, s:
  curvature from slow noise with a dead band, so it is mostly long straights
  and sweeping curves joined by easements, never tighter than an interstate's
  1150 m; grades from noise, steeper in the hills; its heading, position and
  height integrated every 2 m. Across it (d, positive to the right): two
  carriageways of two 12 ft lanes, shoulders, a grass median that widens and
  narrows, banking on curves and the crown on straights, ditches, and the land
  meeting it in a cut or an embankment. The back road is the same machine
  with other numbers (`ROADS` in road.js): one lane each way, no median, curves
  down to 170 m and grades to 7 per cent, a narrow strip of land drawn (wider
  would fold over on the inside of its curves), the woods close; on it, curve
  warnings with their advisory speeds, telephone poles and their wires, and
  no passing. `route/places.js` says, from the seed,
  where the woods are, where the pavement is concrete, where the towns and the
  overpasses are. Every other part asks these two.
- **The world is grown along the road** in 256 m stretches as the car goes
  (`world/stream.js`) and let go behind it, round an origin that jumps along
  behind the car (`world/origin.js`), since the road outruns 32-bit floats.
  The ground of a stretch is one grid laid along the road out to 760 m either
  side (`world/corridor.js`), drawn with one material (`materials/corridor.js`)
  that knows from where a fragment is across the road whether it is lane,
  paint, shoulder, rumble strip, gravel, grass, leaves or the woods' canopy,
  which is raised over the land so the far treeline is a silhouette with no
  trees in it. Shader patterns are laid on s wrapped at 2048 m (exact in a
  float) with tiling noise (`materials/noiseTexture.js`), so nothing seams.
- **The headlights** (`car/beam.js`, `car/headlights.js`) are a US low beam's
  pattern (a hot spot, the sharp cutoff on the left, the kick-up to the
  right) and a high beam's, written once in TSL and used twice: as the colour
  of the spot lights that light the road and cast the shadows, and by
  everything retroreflective, which sends the beam back toward the eye a
  little above the lamps: the paint (whose glass beads drown in the rain),
  the raised reflectors, the delineators, the signs' sheeting, a trailer's
  tape. Their light in the air is marched along each view ray (`sky/fog.js`),
  with a phase function: faint in clear air, a grey wall in fog.
- **Small bright things** (`world/glints.js`) are drawn at least a pixel and a
  half across with their light spread over what they cover, so a reflector or
  a farm light a mile off is a crisp point and not a flicker: the road's
  reflectors, tail lamps, a truck's markers, yard lights, a mast's beacon.
- **The car** (`car/drive.js`) is a kinematic bicycle on soft springs with an
  automatic box; the cabin (`car/cabin.js`) is lit only by its amber gauges
  and the radio; the rear-view mirror (`car/mirror.js`) is a second small view
  out the back, dimmed as a night mirror is.
- **Traffic** (`traffic/`) is sparse: oncoming cars and trucks across the
  median, a slow semi to catch, the odd car coming past. The nearest
  oncoming pair are real spot lights (on the road, in the wet); every lamp
  near enough glows in the air (the abduction study's closed-form scattering).
- **The night** (`sky/`): stars on a cube's faces with real magnitudes' fall-
  off, the Milky Way, the moon with its phase and its light, towns glowing
  over the horizon, cloud; the sky drawn into a cube as the light all round
  (from the abduction study); clear, mist, rain and fog.
- **The frame** (`post/`): bloom of the exposed light, clamped so the moon
  does not wash the frame; a soft streak through bright lamps; the lamps'
  glow in the air; rain on the windshield (`post/windshield.js`: drops that
  each show the scene behind them flipped and blurred, pushed up the glass at
  speed, and cleared by two blades whose last pass over each pixel is worked
  out from the sweep's shape); AgX and the abduction study's grade; grain on
  the encoded value; the vignette.
- **Sound** (`audio/`) is all synthesized: the V8 as a periodic wave on its
  firing order's harmonics, the tyres, the concrete's joints and asphalt's
  seams, the rumble strip's buzz, wind, rain, wipers, the relay, traffic going
  by, and a radio whose three stations play bars drawn from their own seeds,
  so a station is where it has got to when you tune back.

## What was found

- **Units are physical, and that is what makes it read as night.** Lights are
  in candela, the sky in cd/m^2 at about a real rural sky's, and the
  exposure is set for asphalt in low beams (about 0.05 to 0.2 cd/m^2). Paint
  then comes out tens of times brighter than the asphalt round it, as it
  does, without being told to.
- **AgX keeps too much of the dark for a night.** The abduction study chose
  it for its gentle toe; here, moonlit fields four or five stops under the
  road came out a mid grey and pines looked snow-lit. A filmic curve (the
  ACES fit's shape) applied to luminance alone gives the night its blacks and
  keeps hues (a tail lamp stays red as it brightens).
- **Bloom needs its input clamped.** The moon's face is thousands of times
  the road; a few pixels of it, unclamped, washed the whole frame.
- **A lamp seen from just behind is not a point source.** The abduction
  study's closed form for a lamp's glow in the air made the car's own beams
  a hundred times too bright (all of each lamp's light counted, whichever way
  it went); marching the real pattern with a phase function is right, and in
  clear air nearly invisible, as it is.
- **Sign sheeting needs a knee on what it returns**, not on how bright it is:
  under high beams both the white legend and the green field are past white,
  and only a knee on the light returned keeps one brighter than the other.
- Speed is not measured here: the cloud container draws in software (a still
  in 15 to 30 s at 960 by 540). At the start: about 160 to 230 draws and 0.6 to
  2.7 million triangles a frame (most of them trees), plus the mirror's view
  every other frame. `?stats` shows it on a real card.

## Not yet

Exits and interchanges (the signs name towns the road never turns off for),
crossroads and small towns on the back roads, a lit gas station at an exit
(the abduction study's would do), the driver's hands, oncoming high beams
flashed at you, deer (only their sign so far).

## Files

- `index.html` the page and its title card.
- `src/main.js` renderer, scene, the loop; `src/params.js` the URL.
- `src/route/` `road.js` the road and its cross-section; `places.js` what is where along it; `noise.js` seeded noise.
- `src/world/` `stream.js` growing it a stretch at a time; `origin.js` the floating origin; `corridor.js` the ground's grid;
  `roadside.js` reflectors, delineators, guardrail, mileposts, signs; `trees.js`; `overpass.js`; `farlights.js`;
  `glints.js` small bright things; `index.js` the parts together.
- `src/car/` `drive.js` the car; `input.js` keys, pad, mouse; `beam.js` the beam patterns and retroreflection;
  `headlights.js`; `cabin.js`; `mirror.js`.
- `src/traffic/` `models.js` sedan, pickup, semi; `traffic.js` who is on the road and where they go.
- `src/sky/` `sky.js`; `environment.js` the sky as light; `fog.js` the air and the light in it; `weather.js`.
- `src/materials/` `corridor.js` the ground; `sign.js` sheeting and the signs' faces; `textures.js` the photos;
  `noiseTexture.js` tiling noise.
- `src/post/` `pipeline.js` the frame; `grade.js`; `windshield.js` rain and wipers.
- `src/audio/` `mix.js` the car's sounds; `radio.js` the stations; `voices.js` the pieces they are made of.
- `tools/` `assets.mjs`, `look.mjs`, `smoke.mjs`, `console.mjs`, `browser.mjs`; `test/road.test.js`.
