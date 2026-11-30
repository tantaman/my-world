# Jet ski rentals

On the shore of the sea, and of lakes big enough to open a throttle on,
there are jet ski rentals: a little board shack with its name on a sign over
the window (*Heron Wharf — Jet Ski Rentals*), life jackets hanging beside it,
and a dock out over the water with a few jet skis moored alongside. They're
on the map (**M**) with a jet ski on their badge, under *jet ski rentals*,
nearest first as far out as you scroll. Pick one and press **go here**, and
you're set down at the foot of its dock, facing the water. Where the water
is big enough is where they are, which can be a long way from where you
start (on the real Earth, the nearest coast may be kilometres off): the pack
(**Tab**) says where the nearest one is.

Where they are is grown from the seed and the land, like everything else, so
everyone in a shared world finds one in the same place. The world is cut into
3 km squares, each looked over for one the first time it's near you: the
longest stretch of open water, with level dry ground for the shack and water
deep enough to moor in beside the dock, and nothing else in the way (the old
places, towns, cave mouths, the railway, airfields, a real place's land). A
lake has to be big enough to have a hundred metres of open water in front of
the dock, so a pond never has one, and the dock is as long as it takes to
reach water deep enough to moor in: a few metres off a steep shore, thirty
or more across a gentle beach. Nothing about the land changes for them:
the shack stands on it as it is, the dock on posts into the water, and the
plants where they stand are hidden.

| | |
|---|---|
| **F** | by a moored jet ski: get on · on it: get off |
| **W A S D** | on a jet ski: ride, the way the camera faces |
| **shift** | full throttle |

On a game controller, **Y** is F.

**Get on.** Walk out along the dock to a ski and press **F**: you step down
onto its seat, the starter whirrs and the engine catches. It's quick to get
up to speed, quick to turn (it leans into the turns, and the bow comes up as
it gets going), and fast: about 54 km/h on the throttle, and nearly 100
flat out (**shift**). It throws a rooster tail of spray up behind it. The
dial is on the prompt at the bottom of the screen.

**On the water.** It floats like a boat: it keeps off the shallows, runs
aground on a beach and slides along the shore, and you can always ride
back out the way you came. It rides the sea's swell and the surf. Your tools
are put away while you ride.

**Get off.** **F** by the dock steps you up onto it. Anywhere else it steps
you out onto the nearest bank or shallows within reach, or, out in deep water
with none, tells you so, and **F** again slips you over the side to swim.

**It's a rental.** The skis belong to the rental, so when you get off, wherever
that is, the ski goes back to its mooring: nothing is left lying about on the
water. Going somewhere else all at once (the map, **R**) takes you off it the
same way.

**With other people.** In a shared world everyone sees you go by on your ski,
and you see them on theirs. Each rental has its own skis in each person's
world, so nobody finds a mooring empty because someone else is out.

Your rides, your fastest speed and which rentals you've been to are yours,
saved with your marks.

From the console:

```js
world.jetski.list()            // the rentals found so far, nearest first
await world.jetski.go()        // to the foot of the nearest one's dock (or go(id))
world.jetski.board()           // onto the nearest moored ski; again, off it
world.jetski.ride              // how it's going: speed, the top speed this ride
world.jetski.record            // rides taken, the fastest (m/s), rentals been to
world.jetski.where()           // say where the nearest one is
```

In your pack (**Tab**) there's *jet ski rental: where the nearest one is*,
which says the same.

## Files

```
index.js        plugs it in: finding rentals, standing them up near you, the ride, the map, the sound, saving
site.js         where the rentals are, grown from the seed and the land; their names
kinds.js        the jet ski: its size, how you sit on it, how it carries you
look.js         the shack, the dock and the ski (fetched when the first rental is stood up)
others.js       other people here out on one
sound.js        the engine, the starter, climbing on
pictures.js     what a jet ski looks like in your pack
```
