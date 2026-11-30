# Whale watching

Along the coast, here and there, and up the odd river that runs out to it,
there's a **whale watching pier**: a wooden wharf out into the water with a
little blue-roofed ticket kiosk on the shore at the foot of it, a chalkboard
out front saying *WHALES TODAY!* with a whale's tail on it, a rack of life
jackets, and along the pier head a white-and-teal boat with her name on her
bow, waiting, with a guide in a teal windbreaker at her rail and a skipper up
in her wheelhouse. Not every stretch of shore has one: a square of the world
five kilometres across has one about as often as not, and only where a boat
could really go. Where they are comes from the seed and the land (see below),
so everyone sharing a world finds the same ones in the same places.

Open **M → routes → whale tours** for the piers, nearest first, for as far as
you scroll (*Orca Whale Tours*, *Humpback Wildlife Cruises*); they're on the map
too, with a whale's tail on the badge, and *go here* sets you down at the foot
of the pier. Some say *down a river to the sea*: those are up a river, and the
tour goes down it, slowly, past the banks, and out across the bar into the open
sea. The others leave straight from the coast.

**Getting aboard.** Walk out along the pier to the boat and press **F** (the key
that gets you onto anything: see [Acting](../act/README.md)): you step across the
plank, the guide says hello and the skipper sounds the horn. You have a few
seconds to find a spot (or **F** again to cast off at once), and if you step back
onto the pier she doesn't go. Then the plank comes in and a chain goes across
the gangway, and off she goes, sideways off the pier and round to head out.

**On her decks.** She's a real boat to walk about, not a seat to sit in: the
cabin with its benches and tables, the open bow deck with the rail all round,
the stern, the observation deck on top (up the ramp on her starboard side, from
the stern deck's forward end), and, from the rail, as she goes, the whole sea.
She leans a little into a turn, her bow lifts when she's going, and her wake
spreads out behind her white, to the banks if there are any. She carries you:
you go about her decks where she's solid and are put where that is on her now.
Your tools are put away while you're aboard.

**The way out.** Down the river or across the harbour she keeps to the middle of
the channel at a walking pace, then, once she's in the open sea, opens up (about
30 knots), straight where the water allows and round whatever's in the way,
out across the shelf to deep water, where whales are. Along the way the guide
says what you're passing: the river banks, how the water changes colour, how to
spot a blow. How far it is, the whole way, is on the map: a river tour is a few
hundred metres to a kilometre of river, then another two or three kilometres of
sea.

**The whales.** At each of three places along the last stretch of the way a pod
is waiting a little off to one side: you hear *Whale!*, and the guide tells you
where to look as a clock position from her bow, and how far, in yards, and what
it is: a **humpback**, a **gray whale**, an **orca** (and the pod, and the calf
that goes with its mother), a **minke**, or a **blue whale**. Which depends on
where you are on the real Earth: gray whales, humpbacks and orcas off the Olympic
Peninsula, humpbacks off Maui, blues off Sri Lanka and California; most of the
sea elsewhere has them as its latitude says. She slows and stands off them, and
you watch. They come up, blow (a mist hanging over the water: tall and thin for a
blue, a wide V for a humpback, a short bush for an orca), roll their backs over,
and go down, a humpback or a gray or a blue lifting its flukes first. Now and then
there's a moment: a **breach** (the whole whale out of the water and crashing
back), a **tail slap**, a **fin slap**, a **spyhop** (the head straight up to look
at you), a humpback's **song** heard through the hull. The guide says so as it
happens, and has a fact or two about each kind. A whale takes a good look at the
boat or keeps its distance as its kind does, never nearer than the water allows.
After a minute or so at each, the pods swim off and dive, and she goes on to the
next. At the last she turns round on the spot, and heads home.

**Home.** She comes back up the way she went, a little faster, slows in the river
or the harbour, swings into her berth alongside the pier, and the guide says
goodbye. Step off onto the pier. The plank is across again. How many tours you've
been on, the whales you've seen, the biggest and how many breaches are kept
(*whale log* in your pack, **Tab**). To go back sooner, **F** on the tour (*head
back*): she turns round where she is and runs you home. Taken somewhere else all
at once (the map, **R**), you're off her where you are, and she goes back.

**With other people.** Your tour is your own: your guide, your whales. In a shared
world everyone here sees you go by in your boat with her skipper at the wheel, and
the people on her deck, since they are where they are, and you see them in theirs.

| | |
|---|---|
| **F** by the boat | get aboard |
| **F** aboard, waiting | cast off now |
| **F** on the tour | head back |
| on a pad | **Y** is F |

Both are at hand in your pack too (**Tab**: see [your pack](../pack/README.md)):
by the boat *get aboard*, on the tour *head back* (on a touch screen, a button
saying so). Anywhere else, *whale watching* in the pack says where the nearest tour
is.

From the console:

```js
world.whalewatch.list()                 // the tours worked out so far
world.whalewatch.find()                 // the nearest tour, looked for ring by ring (now: it can take a while)
await world.whalewatch.go()             // to the foot of its pier (or give an id)
world.whalewatch.board()                // aboard, and off
world.whalewatch.ride                   // how it's going: phase, where along, the pods
world.whalewatch.skip(200)              // (for trying it out) 200 m on along the way
world.whalewatch.toStop(0)              // (for trying it out) to the first pod, at a stand
world.whalewatch.pod()                  // the pod you're watching, to ask things of (pod.force('breach'))
world.whalewatch.leave()                // back to the pier, now
world.whalewatch.record                 // tours taken, the whales seen, the biggest (m), breaches
world.whalewatch.said                   // what the guide said last
```

**Where the piers are.** The world is cut into squares 5 km on a side, and
only some of them (about half) are looked in at all, from the seed alone
(`sites.js`). In one that is, the banks of the sea are looked over, and a pier
tried from each in an order of the seed's: out from the bank to the first place
her berth could be (water enough under her, room round her), with the ground at
the pier's landward end as high as its planks, and the kiosk on dry ground
beside it, and clear of everything else grown from the seed (the old places, the
towns, the caves, the railway, the airfields, the cruise ship's pier, the hunt
clubs, the launch sites, the real places). A river is looked for the other way
round: from some water of its own, a way down to the sea by water she can go
by (a river a boat can use is 8 m wide and a metre deep at least, which
most aren't), then every bit of it within reach of its mouth gone over for
places her berth could be, on either bank, the seed picking how far up. The
first pier that has a way out to deep water is the square's. Her way is found
by a Dijkstra on a grid only worked out where it goes, a river's as fine as 2.5 m
and the sea's as coarse as 20 m (`route.js`), drawn straight where it can be and
rounded at the corners. **Nothing about the land changes for it.** The pier
stands on piles from where the ground is as high as its planks; the plants in
its way are hidden as their chunk grows. Each square is worked out the first
time it's asked for (the map, or you being near), a little a frame (a
millisecond or two; `game/budget.ts`), and kept.

**How it works.** `index.ts` plugs it all in: the squares and what they keep clear
of, standing a pier and her boat up as you come near (`look.js`, fetched when the
first is about to be stood up: nothing here that draws is in the main download),
the ride (`board`, `drive`, `place`: cast off, out along her way, a stop at each
pod, round, home), the guide's lines, the map, the whale log, and what everyone
else sees. She's a floor that moves (`player.deck`): her solids are made once, at
her berth (a capsule each for the decks, the stair as a ramp, the rails, the
cabin's walls), and `deck.at` is where she is now. A pod is a `Pod`
(`pod.js`): the whales of a kind, kept to one stretch of sea, each with a mind
of its own (`behaviour.js`: surface, blow, roll, dive, breach, slap, spyhop,
steering clear of shoals and of the boat), drawn as one skinned mesh each
(`whaleModel.js`). They are the pod's, not the wildlife's: they're nothing
to be hunted, and aren't there unless you're on a tour.

## Files

```
index.ts        plugs it in: the squares and what they keep clear of, standing up a pier and her boat, the tour and its guide, the map, the whale log, what the others see
sites.js        where the piers are, and her way out from each: the squares, a pier from a bank, berths along a river, her way out and on to the whales
route.js        the way a boat goes by water: a Dijkstra from where she starts, drawn straight and rounded, a flood up a river from its mouth
dims.js         how big the boat, her pier head, the gangway are, and what water she needs: the numbers sites.js and the models agree on
lines.js        what the guide says, by when; a clock position from the bow; yards; what's said of each kind of whale and of what it does
pictures.js     what whale watching looks like in your pack
look.js         everything that draws, fetched when the first pier is about to be stood up
others.js       other people out on a tour, in theirs
boat.js         the boat: hull, decks, cabin, stair, wheelhouse, mast, her name; what she's solid in
landing.js      the pier, the pier head along her side, the kiosk, the chalkboard and signpost
crew.js         the guide (a windbreaker, binoculars) and the skipper, and how they stand
fittings.js     what the above are made with: rods, oriented boxes, smooth lofts, glyphs on any plane, whale outlines, a rail's solids
engine.js       the boat's engine, her screws and the water along her; her horn, and the engine starting
species.js      which whales there are: their sizes, their blows, what they do, what the guide says, where they live
behaviour.js    a whale's mind: how it travels, rolls, blows, dives, breaches; pure
whaleModel.js   a whale's body: one skinned mesh, with a spine that flexes, flippers, flukes
whales.js       a Whale: its mind (behaviour.js) driving its body (whaleModel.js)
pod.js          a pod: whales kept to one stretch of sea, so there is always something up; orcas together, a calf with its mother
spray.js        the white of a whale: a blow's vapour, a splash's spray and foam, on the water
sound.js        a whale's sounds: the blow, the breach, the slap, the song, an orca's calls
```

The wake behind her is the engine's (`render/wake.js`), shared with the airboat's.
