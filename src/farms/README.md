# Farms

Out on the country roads between the towns (see [Roads](../roads/README.md)),
well away from either town, there are farms: a yard by the road, orchards and
fields behind it, and at some of them a fall festival in the field alongside.
Pull in off the road in your car ([Cars](../cars/README.md)) or walk up. Pick
what you like, bring it back to the stand, take the hay ride round the back of
the farm, drive a tractor, and eat.

**The yard** is a slab of packed gravel off the road: a white farmhouse with a
porch and a rocking chair; a red gambrel barn, its big doors braced in white,
a hayloft door over them and a cupola on the ridge; a concrete silo with a tin
dome; picnic tables, square bales against the barn, and the board by the road
that says what the farm's called and what there is to pick. **The farm stand**
is open-fronted under a striped awning, with a counter, a scale, jars on the
shelves behind, crates of apples and pumpkins out front and a chalkboard of
what there is. Someone is behind the counter, and says hello. Three tractors
stand about the yard: one hitched to the hay wagon, a red one and an old one.

**Behind it**, the lane runs back between the orchards: apples to the left
(Honeycrisp, McIntosh, Granny Smith, Golden Delicious, Fuji: each orchard its
own), peaches to the right, or a second kind of apple. Each tree has fruit
hanging where a hand can reach. At the back, strawberry beds on straw, or a
hay field with round bales where there are none, and the pumpkin patch, its
pumpkins with their vines. Two ruts through the grass run all the way round,
and a split-rail fence runs round the lot.

| | at a farm |
|---|---|
| **F** by fruit on a tree, a berry, a pumpkin | pick it; **hold F** to keep picking. What you pick goes in your basket (in your pack, and saved); the trees grow it back in time |
| **F** at the stand's scale | weigh your basket: she tells you what it comes to, calls it a gift (there's no money in the forest) and hands you a cider donut. With nothing to weigh, a donut's yours for the asking |
| **F** by the hay wagon | climb up on a bale for the hay ride (below) |
| **F** by a free tractor | get on it and drive (below) |
| **F**, in the pack's list, or the button on a touch screen | *eat* or *drink* what you have: a treat before a fruit |
| **F** at a festival's stalls | what each has to give (below) |

**The hay ride.** The wagon waits behind its tractor with a few people sat
on the bales. Climb on, and the farmer pulls away: down the lane, round the
back of the farm past the strawberries and the pumpkin patch, and home again,
about two and a half minutes at a walking pace. He tells you what you're
passing. The mouse looks about; **F** hops you off the side whenever you like.
The tractor's engine is heard from where it is.

**Driving a tractor.** **F** beside the red or the old tractor, and you're in
the seat. **W** to go, **S** to brake, and held at a standstill to back up;
**A** and **D** steer, **space** is the horn. It tops out at about 38 km/h on
the road, climbs nearly any slope, wades a metre of water, and goes almost as
fast across a field as along a road. It stops dead against a tree, a wall or a
fence. Stopped, **F** gets you off, and it stays where you left it until the
farm is taken down. It drives with the car's physics (`cars/drive.js`),
handed the tractor's size and power instead of a car's.

**The fall festival.** About two farms in three, where there's room, hold one in
the field beside the yard, from ten in the morning until half past ten at
night. In under an arch with a banner over it and a path of straw, to a lawn
with a tall pole in the middle: strings of lights and autumn bunting run from
the top of it to the stalls round the lawn, which glow after dark. Pumpkins
and corn shocks sit at the feet of the stalls, scarecrows stand about, and
there are maples gone red and orange.

| stall | **F** |
|---|---|
| hot cider and donuts | a cup of hot cider and a donut |
| caramel apples | a caramel apple |
| pies and jam | a slice of apple pie |
| pumpkin painting | paint the pumpkin you picked |
| ring toss | toss a ring: sometimes a caramel apple for it |
| bob for apples | dunk for an apple |

At the far end a stage with a banner behind it and a roof over it, and a band:
a banjo rolling over a fiddle, with an upright bass under them, in G, heard from
where the stage is. Rows of hay bales to sit on face it, and a stack of bales
beside it you can climb. A bonfire burns in a ring of stones with bales round
it. And at the back, a maze cut in the corn, its walls two and a half metres
high, with a scarecrow in the middle: in at the front, out at the back (someone
hands you a caramel apple at the other end). Everyone in a world finds the same
maze. A dozen people stroll the lawn, stand about, turn to look as you come up
and say something. Outside the festival's hours they're gone, the stage is
dark and the stalls are shut.

**What it sounds like**, all of it made here (`sound.js`): a fruit picked (a
rustle, the stem's snap, a soft thud into the basket), a berry, a pumpkin cut
from its vine; a bite of apple, a sip of cider; the stand's counter bell and its
scale; the splash of bobbing for apples, a ring on a bottle, a crowd cheering;
the bonfire's roar and its pops; and the band and the crowd's murmur over the
lawn.

**Where they are** is grown from the seed and the land (`farms.js`). A road
long enough to have a stretch out in the country (paved, or gravel out to a
ghost town) may have a farm, from the seed and the road alone, and so what it
grows and whether it holds a festival. Where it stands is the flattest dry
ground its yard will stand on, along the road's middle stretch, either side: its
front a metre or so off the road, level enough with it to drive onto, with
fields behind that aren't steep, and, if it holds a festival, room for the
field beside. A farm that holds a festival but has no room for the field
doesn't have one. It keeps clear of everything else that was there first (what
the roads keep clear of, the towns, the railway, the dealerships, the roadside
stops, the gate to Hell), well clear of every other road, and a kilometre of
where people first arrive. Everyone in a world finds them in the same places,
and the only things saved are what you have of them (the basket, and how many
times you've weighed it, ridden or got out of the maze) and which you've been to.
**Nothing about the land changes for them**: the yard is one slab set on the
ground as it is, its sides sloping down to the ground, and the orchards, beds
and stalls each stand at their own height on the ground as it is. The trees,
bushes and stones in the way are hidden as it comes into view, and grass
doesn't grow on the yard, the lawn, the beds, the patch or in the maze.
Building goes round it all.

They're on the map (a barn on the badge), and listed in Routes under *farms and
orchards*, nearest first; a search for *apples*, *peaches*, *strawberries*,
*pumpkins*, *hay ride*, *tractor* or *festival* finds them.

From the console:

```js
world.farms.list()                 // the farms found round you, nearest first
await world.farms.go(id?, opts?)   // by the farm stand of the nearest (or that one); { festival: true } for one with a festival
await world.farms.at(id, u, v)     // somewhere on a farm, by its frame (u across, v back from the road)
await world.farms.toFruit('apple') // beside a ripe apple, peach, strawberry or pumpkin
world.farms.pickOne()              // pick what's in reach; world.farms.basket is what you have
world.farms.weigh() · .eat() · .stall('cider')
world.farms.ride()                 // onto the hay wagon; .drive('red') onto a tractor; .leave() off again
world.farms.state                  // where you are, and what's going on
```

## Files

```
index.js       plugs it in: stood up as you come near, the people, picking, the stand, the stalls, the hay ride, driving a tractor, the map, saving
farms.js       where they are, grown from the seed along a road, and what they keep clear of
plan.js        what's where on a farm, as numbers: the yard, the orchards, the way round, the festival, the corn maze
build.js       what the yard looks like: the slab, the house, the barn, the silo, the stand, the board by the road
grounds.js     the orchards, the beds, the pumpkins, the ruts and the fence, as instances of shapes
festival.js    the festival: the lawn's pole and its lights, the stalls, the stage, the bonfire, the seats, the maze, scarecrows
crops.js       what grows: trees, fruit, a strawberry plant, a pumpkin, bales (made once, shared)
shapes.js      plain shapes with a colour at every vertex; parts.js the building material's pieces and paints
signs.js       the signs, painted on canvases: the board by the road, the chalkboard, the banners
tractor.js     the tractor and the hay wagon: their models, and how the tractor drives
ride.js        the hay ride's way round: where the tractor and the wagon are, and how they sit
picking.js     what's ripe and what's picked, and what you have in your basket
folks.js       the people: the clerk, the farmer, the stallholders, the band, those who stroll
sound.js       picking, eating, the bell, the bonfire, the band and the crowd
pictures.js    what you pick and eat, in your pack
```
