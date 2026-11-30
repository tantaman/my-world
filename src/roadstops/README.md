# Roadside stops

Out on the country roads between the towns (see [Roads](../roads/README.md)),
well away from either town, there are gas stations and motels, each on its
own lot by the road, so you can pull off onto it in your car
([Cars](../cars/README.md)) or walk up. Each has a restroom, and you can use
it.

**A gas station**: a canopy on steel posts over two islands of pumps, lit
from under after dark, its name along the fascia; a store of painted block
behind with a glass front, shelves of goods and coolers inside; an air pump,
an ice chest, a dumpster round the side; and the price sign tall by the road:
regular, plus and diesel, each with its nine tenths of a cent. **A motel**: a
row of rooms under one shingled roof, a covered walk along their doors, a
number on each, a lamp by it, curtains drawn in the window (a lamp on behind
some, a television's blue behind one) and an air conditioner under it; the
office on the end, its window lit, the keys on the wall; ice and soda
machines under the walk; lamps on poles over the lot; and the sign by the
road: its name over MOTEL in red neon and VACANCY in green.

Both have the same **restroom**, in a block of its own on the end: a steel
door with the little man on a plate beside it, a lamp over it. Inside, tile
to shoulder height and a checked floor, a strip light, three stalls along the
back wall, two urinals, two sinks under a mirror, a hand dryer by the door, a
bin, sometimes a wet-floor sign left out. The door swings open as you come
up to it.

There's nearly always someone in one of the stalls: his door shut, the
little window by its latch red, and under the partition his boots and his
jeans round his ankles.

| | in the restroom |
|---|---|
| **F** by a free stall | go in and sit down: the door shuts, the latch slides, you're looking at the back of the door, at what people have written on it |
| **F**, held, sat down | push: a grunt as long as you hold it. Let go, and what comes of it is how long you held: a squeak, or something and a plop, or a great deal and a splash |
| **F**, when you've gone | wipe; then flush, and you're up and out |
| **F** when he asks | answer him (or pass him the paper) |
| **W** (or any way), sat down | get up, flushed or not |
| **F** at a sink, at the dryer | wash your hands; dry them |

You look out of your own eyes while you're sat down; the mouse looks round
(down and to the side, for his boots).

**The man in the next stall.** Sooner or later he talks to you. What about is
one of a few bits, picked afresh each time you come in: he asks how it's
going, and if you answer, what you're up to, and if you'd like to come over
later, until he has to call you back because there's some weirdo in the next
stall answering everything he says; or he's out of paper, and his hand comes
under the partition and waits; or he wants to talk about the drive, and where
you're headed, and whether we're all just passing through; or he's a rival,
and answers everything you do with something bigger, until you outdo him; or
he likes your shoes (he can see them, under the partition), and wants to
know where you got them, until he hears himself.
Whatever the bit, he hears you and says so (a big one, a little one, a long
strain, a long silence, the flush: wash your hands; leaving without one), and
makes noises of his own. When he's done, he flushes and goes. What he says
is on the screen, and said aloud in the browser's own voice where it has
one; where it hasn't, it comes through the partition as a mumble.

**What it sounds like**, all of it made here (`sound.js`): the strip light's
buzz, the fan, a tap that drips; the doors and the stall's latch; you sitting
down; the strain, the farts (a pulse whose rate wanders, flapping, through a
low resonance: a squeak to a long ripping rumble), the plop of something
dropping into water and the splash of something bigger, the sigh of relief;
the paper off its roll, the flush (a commercial valve's roar, the gurgle, the
refill), the tap, the hand dryer; and his, the same, through the partition
and from his side.

**Where they are** is grown from the seed and the land (`stops.js`). A road
long enough to have a stretch out in the country (paved, or gravel out to a
ghost town) may have a gas station and may have a motel. Each is looked for
along the road's middle stretch, at least a few hundred metres from either
town, either side: the flattest dry ground its lot will stand on, level
enough with the road to drive onto, a little nearer the middle of the road
winning over a little flatter, clear of everything else that was there first
(what the roads keep clear of, the towns, the railway, the dealerships, the
gate to Hell), well clear of every other road, and the motel clear of the gas
station. None is within a kilometre of where people first arrive, where the
gate to Dry Wells and the interstate's on-ramp are found. (The [farms](../farms/README.md) keep clear of them too.) Everyone in a world
finds them in the same places, and the only thing saved is which you've been
to (and how many times you've used a stall, and flushed). **Nothing about the
land changes for them**: a lot is one slab of tarmac set on the ground as it
is, its top a little over the highest corner and its sides sloping down to
the ground; the trees, bushes and stones in its way are hidden as it comes
into view, and grass doesn't grow on it. Building goes round it.

They're on the map (a pump on a gas station's badge, a bed on a motel's), and
listed in Routes under *gas stations and motels*, nearest first; a search for
*restroom*, *toilet* or *bathroom* finds them too.

From the console:

```js
world.roadstops.list()             // the stops found round you, nearest first
await world.roadstops.go(id?)      // outside the restroom's door of the nearest (or that one)
await world.roadstops.enter(id?)   // ...or just inside it
world.roadstops.sit(k?)            // into a stall and sat down (the first that's free)
world.roadstops.state              // where you are, what you're doing, who's next door
world.roadstops.answer()           // say back what he's waiting to hear
```

## Files

```
index.js       plugs it in: stood up as you come near, the restroom (its door, the stalls, the sinks), sitting down, the man next door, on the map
stops.js       where they are, grown from the seed along a road, and what they keep clear of
plan.js        what's where on a lot and in the restroom, as numbers
build.js       what they look like: the lot, the canopy and pumps, the store, the rooms, the office, the restroom and its fittings
signs.js       the signs, painted on canvases: prices, the motel's neon, the boards, the plate, what's written in the stalls
neighbour.js   the man in the next stall: his bits, what he says to what you do, his noises
sound.js       the room, the doors, the business, the paper, the flush, the tap, the dryer; tile underfoot
pictures.js    what you do there, in your pack
```
