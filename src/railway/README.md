# The railway

Out in the forest, a few kilometres apart, a narrow-gauge railway runs round
a loop of it: a few kilometres of track with three to five stations, and two
or three little trains going round and round, each a wood-burning express
engine (a 4-6-0: green, lined out in gold, with spoked red driving wheels, a
copper-capped chimney and a brass dome, rails and valves), its tender stacked
with firewood, and two Pullman saloon cars in crimson lake, lined in gold,
with a mahogany and velvet saloon inside, which you can walk about while it
goes.

| | |
|---|---|
| **Y**, or **M** then *stations* | the stations within reach, beside the map: pick one (click, or its number) to go there |
| **F** beside a standing train | get on (into a seat), or walk in through an open door |
| **F** in your seat | stand up and walk about the car |
| **WASD** on your feet | walk the car: down the aisle, to the vestibules, round the tables |
| **F** by a seat | sit down |
| **F** at a station | get off, or walk out of an open door onto the platform |
| on a pad | **Y** gets on and off, as it does everything at hand (see [Acting](../act/README.md)); the stations are a tab beside the map (**select**), where the d-pad goes from station to station and **A** picks |

**Getting there.** Press **Y**, or open the map (**M**) and
its *stations* tab, for the stations within about 7 km, nearest first: which line each is on, how far it is and
which way, and when the next train is due. Pick one and you're on its
platform, looking along it; **Y** again closes the map. The lines are on the map, with each train
where it is right now, and the stations are places there like the old ones:
you can track one and walk.

**Riding.** When a train stands at the platform, **F** beside one of its cars
gets you on: you sit in an armchair, and the HUD says where it stops next and
when. Or just walk in: while a train stands at a station its doors on the
platform's side are open (a step, a step, and you're on the floor), and
walking in through one puts you aboard on your feet. It stands about 25
seconds at each station, whistles, and pulls away. Your tools are put away
while you ride, and the camera swings round the bends with you, and keeps
inside the car as it would in a real one. In your seat **F** stands you up
(while it is going: at a station it gets you off): the car carries you while
you walk about it, round the bends and up and down the grades, down the
aisle between the armchairs, through the way into the vestibule at each end.
By a seat, **F** sits you down again. At a station, **F** gets you off onto
the platform beside your car, or walk out of an open door. Close the game on
a train and you open on it again, wherever it has got to, in your seat. In a
shared world the others see you in your seat, and, once you've stood up, walking about the car where you are in it (it's said as where you are in the car, not in the world, so you don't lag behind a train going 11 m/s).

**The saloon.** Each car is a saloon of three bays, in the style of the great
Pullman trains: in each bay a table laid for dinner by the window (plates,
napkins, cups, glasses, a silver teapot and a lamp with a silk shade) with a
winged velvet armchair, tufted, either side of it, twelve seats in all;
mahogany panelling with marquetry (an urn of flowers and vines between the
windows, shell fans and a medallion under them, an arch with a sunburst over
wooded hills either side of the way through), red valances and old-gold
curtains tied back with a tassel, brass luggage racks, a vaulted cream ceiling
in gilt ribs with a lamp in each bay, a clock with its dial drawn over the way
through, linen covers with a scalloped hem at each chair's head, and a Wilton
carpet. The windows are glazed and the sun comes through them. After dark the
lamps are lit, and they light the car where you are. The inside is only made,
and drawn, when a train is near (`saloon.js` is fetched then).

What it is made of: the mahogany and the velvet are scans of real ones
(`public/photos/dark_wood`, `velour_velvet`, CC0, from Poly Haven: the grain
and the nap, with the colours the code's); the carpet, the marquetry, the
dial and the lace are drawn on canvases in code (`paint.js`). The light is
baked into its faces (`bake.js`), once, when it is made: how much of the room
round a point is shut in by what is near it, how much of the windows it sees,
how near the lamps are. The material (`build/surfaces.js`, `saloon`) lets the
hemisphere's fill in only through the windows, by that, and lights the lamps
as the hour has them; the sun comes through the windows' holes in the car's
body and lies on the floor.

**How the car carries you.** On your feet in a car, it is a *deck*
(`player.deck`, as the Metro's cars and the cruise ship are): you walk about
it where it was when you got up (or last stood at a station), where its
floor, walls, tables and chairs are solid, and are put where that is on it
now. `walk.js` has the geometry (the car's solids, which are only there
while it is somewhere to walk: yours, and those of a train standing at a
platform near you; the frames; where the camera must stop) and `dims.js` the
size and layout of the car that the outside, the inside and the walking all
take.

**Where the lines are** is grown from the seed, like the old places and the
caves (`lines.js`). The world is cut into 3 km squares, and a bit over half
of them get a chance of a line: a loop round the middle of the square,
surveyed the way a railway is, along the contours. It's first a ring of 96
points, each at one of 31 distances out, chosen all together for the least
the land rises and falls along the way round, keeping off lakes, the start of
the path, the old places and the mouths of caves. Then a smooth curve through
them, no bend tighter than 50 m, and the rail's height along it: never
climbing more than 6 % (a logging line's grade), never under the ground, and
well over any water. Where the rail runs low it's on a ballast bank, grassed
over at the sides; where it's more than 4 m up, on a timber trestle. The
stations go where the track can be levelled along a platform beside dry
ground for a house. A square whose loop would need a trestle taller than
22 m, or a third of its length on trestles, has no line: there are lines in
the hills and the lake country, and hardly any in the mountains. Nor is there
one in a square any of which is within a hike's reach (`src/hikes/`): that
land is the real place, not the forest's.

**Trunk lines.** Besides the loops, a few long lines run between towns far
apart: from the hub of a hub square of towns (see [Roads](../roads/README.md),
the highways run between the same hubs) to the next one east or south, ten
kilometres or more. A trunk line is double track, the trains going out on one
side and back on the other, and round a wide balloon loop at each end, so it
is a loop like the others and runs like them, but its trains are quicker
(about 70 km/h), it has a pair of stations at each place along it, one
on each track and the platforms on the outside, and its stations at the hubs
are named for them: *Honeydale Junction*. Going east a trunk line may run on
through a hub, round its town's edge, and on to the next, and the next, until
a hub where it ends (a few in a hundred end at each, and it ends at any the
land won't take it past): a ride can be thirty kilometres and more without changing
trains, and where one line ends another may begin, a balloon either side of
the town, so you change there. Going south each is one stretch from hub to
hub. A station has a road to the nearest
town like any other (see [Transit](../transit/README.md)), so the junction is
where you change from the road to the rail. Like the rest, it is grown from
the seed (`trunks.js`), kept clear of towns, the loops and everything else
there first, and only there where the land will take one: gentle, no climb
over 6 %, no bend under 50 m.

**Nothing about the land changes for it.** The ground isn't cut or filled:
the track stands on it as it is, and the trees, bushes and stones in its way
are hidden as their chunk grows. Building goes round the track and the
stations. A line that would run where an old save already has something
built or a fire laid isn't there. Where the stations are is pinned in
`test/golden/railway-*.json`, since a station can be tracked by its id.

**When the trains run** is worked out from the clock on the wall
(`timetable.js`): every train on a line keeps one timetable, a fraction of it
apart, so everyone in a world sees the same train at the same station, a
train you watched leave is further round the line when you come back, and
nothing about it is sent or saved. In a shared world, which train you're on
is yours, and is passed on so the others see you sitting in its armchair.

**How it looks.** Everything is made of faces in code, as the rest of the game
is: the paint is the building material's `paint` and the brass and steel its
`steel`, so they take the sky; the saloon is made of its `varnish` (mahogany),
`velvet`, `carpet`, `cloth` and `paint` (`indoors`: no weather on it). The
trains are glossy and worn (`livery.js`: a clearcoat that mirrors the sky, and
soot and road dust, more of it lower down). What gives light needs none: the
headlamp (its beam comes up out of the dusk), the cab's windows and firebox,
the lamps in each car (`lamps.js`), all brighter as it gets dark (`dusk()`),
and a red lamp on the tail of the last car. At the stack there is smoke, soft
and round and lit as one body by the sky and the sun (`steam.js`: cards of
cauliflower cloud, baked once), and, in the dark, sparks that glow and fall;
pulling away the cylinder cocks blow white steam either side.

**How it sounds.** The engine chuffs four beats to a turn of its driving
wheels, slow and heavy pulling away and quick at speed; the wheels
clickety-clack over the rail joints axle by axle down the train; it hisses
standing, squeals drawing up, and whistles: two short leaving a station, one
long coming up to one, and long, long, short, long at a footpath crossing.
Underfoot on the ballast, loose stone crunches. Trains have a bus of their
own: `world.sound.volume('trains', 0.5)`.

From the console:

```js
world.railway.list()                  // the stations within reach, and when trains are due
world.railway.go('station:0:-1:2')    // onto a station's platform
world.railway.soon('station:0:-1:2')  // (to try it out) the next train there in 5 s
```

## Files

```
index.ts              plugs it into the game: Y and the stations tab, riding and walking about, the map, what's kept clear
lines.js              where the lines run, grown from the seed: the survey, the rail's height, stations
trunks.js             the trunk lines: the way between two hubs, the way round a hub's town, and the loop made of them
timetable.js          where every train is, by the clock on the wall
track.js              ballast banks, ties and rails, trestles, platforms and station houses
trains.js             the engine and tender, a train and its cars (seats, doors, the insides fitted), the smoke and sparks
coach.js              a saloon car outside: body, windows, doors, roof, frame
saloon.js             a saloon car inside (fetched when a train is near): everything in it
paint.js              the saloon's pictures, drawn on canvases: marquetry, carpet, prints, the dial, lace
bake.js               the light baked into a saloon's faces: occlusion, the windows, the lamps
dims.js               the size and layout of a car, shared by all of them; the seats and what is solid
walk.js               walking about a car: frames, the car's solids, the camera's room
parts.js              cylinders, wheels, trucks, buffers and the rest the trains are made of
palette.js            the colours of the paint
lamps.js              the lamps' materials and how dark it is
livery.js             the trains' material: glossy, worn and sooty
steam.js              the baked cloud cards the smoke is drawn with
sound.js              chuff, clatter, hiss, brakes, the whistle; ballast underfoot
onMap.js              the lines and the trains on the map
panel.js              the stations to go to, and when the next train is due (a tab beside the map)
railway.css           the stations tab's look
pictures.js           what the railway looks like in your pack
```

## Credits

`paint.js` and `bake.js` are ported from [The Golden Line](https://github.com/StarKnightt/golden-line)
(src/train/textures.js and bake.js), a steam train ride in three.js by Prasenjit
(StarKnightt), under its MIT licence: Copyright (c) 2026 Prasenjit (StarKnightt).
The licence's notice is at the top of each file. What changed in the port is
said there: WebGL's three.js in place of WebGPU's, the lettering and crest that
name that train left out, and a car's dimensions in place of that car's. The
photographs are CC0 (see `public/photos/README.md`).
