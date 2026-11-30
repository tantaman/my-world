# Dive spots

Somewhere to go under the water. Out on a deep lake or in the sea, a small
buoy with a red-and-white dive flag bobs on the surface, and under it, on the
bed, there's something to see. Each is on the map ([The map](../map/README.md))
as a badge with a diver-down flag and a name, and its note says what's down
there and how deep. Pick one off the map and track it, and the HUD leads you
to the buoy. Swim out, hold **shift** (or **dive**) to go under
([Under the water](../underwater/README.md)), and swim down to it. Dive one
and its name comes up; its badge turns paler.

**In a lake:**

- *Wreck of the …*: a little wooden launch that went down at its moorings,
  heeled over on the bed, its ribs standing up through the planking, its
  engine in the bilge and the posts of a canopy over it.
- *… Timbers, Drowned Wood, Snags, Sunken Forest*: trees that were standing when
  the water came up, grey and furred with weed, some of them down.
- *… Pilings, Old Wharf, Landing, Stumps*: the legs of a wharf, with a few
  stringers still on and planks and barrels that fell off it.

**In the sea:**

- *Wreck of the …*: a coaster on her side, ribs and bow standing up off the
  bed, the boiler in the engine room and the mast across the hold.
- *… Reef, Pinnacle, Gardens, Wall*: rock pinnacles hung with anemones,
  sponges, sea fans and urchins.
- *… Ruins, Columns, Steps, Stones*: a colonnade, some of it standing, paving,
  steps, an arch with one leg down, and a scatter of jars.

A spot is part of the land, so it's the same for everyone with the same seed
and land, and nothing about it is saved but which you've dived (yours, with
your map marks). You can't build on one. You can swim through it and over it:
it isn't solid.

## How they're grown

The world is cut into 360 m squares, each holding one spot or none
(`sites.js`). In each, the water is looked over on a 24 m grid for a place
with 4 to 38 m of water over a bed that lies flat to within 4 m, with open
water 14 m all round it and no shore near. The best of those (nearest to a
good 14 m to dive, and flattest) is the spot. What it is depends on whether
the water is a lake or the sea, and is chosen by the square's own chance. A
square any of which is within reach of a real place brought in from a photo
([Hikes](../hikes/README.md)) has none. Where they are and what each is called
is pinned in `test/golden/divesites-*.json`: a spot's id is in your save once
you've dived it or are tracking it.

A spot changes nothing the seed grows. Where code can't make a thing look
real it's a scanned CC0 model from Poly Haven (`public/models/`, fetched by
`npm run models`: [src/render/models.ts](../render/models.ts)): a wooden
merchantman for the sea wreck (on her side, sails gone, in 11 m of water or
more), cannon, casks, crates, jars, a marble bust, rock outcrops, tree stumps,
and a navigation buoy under the dive flag. About 28 MB, fetched a spot at a
time as you come near (a spot waits up to 8 s for them, then is built from the
code's own stand-ins, which are also what the tests see). The rest is made in
code (`look.js`): every
piece coloured in its vertices with silt on what faces up and growth in
patches (green in a lake, brown in the sea), each piece set at the height of
the bed under it so it sits on a slope. It's built, one a frame, as you come
within 300 m, and taken down past 380 m.

Nothing grows round one: the pondweed, seagrass and kelp that grow all over the
bed keep 14 m clear of a spot (20 m of the ship), so it can be seen. And over
each there's a faint cold light, so it can be made out in the gloom: a pool
light ([render/lights.js](../render/lights.js)), 60 cd, 32 m range, 6 m over the bed.

From the console:

```js
world.divesites.near()            // the spots looked over near you, nearest first
await world.teleport(s.x, s.z)    // (and go and see it)
world.divesites.sites.cell(i, j)  // the spot in a square, or null
```

## Files

```
index.ts    plugs it into the game: the spots on the map, stood up as you come near, the buoys, your dives saved
sites.js    where the spots are, grown from the seed, and what each is
look.js     what each is made of: code-made pieces dressed in photographs, and the models; and the buoy (fetched when the first is stood up)
```
