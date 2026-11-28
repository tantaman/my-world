# Interstate 60

Somewhere in the woods, a longer walk from where you start than the gate to
Dry Wells, there's an old pull-off of cracked asphalt with a green sign on
two posts: the interstate's shield, **60**, over **WEST**. A long maroon
sedan from about 1984 waits across the back of it with the keys in. It's on
the map as **Interstate 60 on-ramp**, and found in Routes by *interstate*,
*highway*, *motel* or *drive*.

Walk up to the driver's door and press **F** (*drive*). The woods go dark,
and you're on Interstate 60, westbound, a little before three in the
morning: a road that is on no map (as in the film *Interstate 60*), with
nobody much on it, that goes on for as long as you drive. The night is a
different one each time you come: clear and starry, misty, raining, or
thick fog.

It starts on **cruise control**, holding 65 in the right lane, so you can
just watch: it keeps its lane, slows for curves and for what's ahead, and
passes a slow truck when the left lane is clear. Steer and you have the
wheel; brake and it lets go; **C** gives it back.

Every few miles there's a **motel** by an exit: its sign tall by the road,
the name on a lit board, MOTEL in red neon (one letter never quite holding),
VACANCY in green. Take the off-ramp (cruise lets go as you leave the lanes)
and pull into the lot: a row of rooms under a mansard roof, a covered
walkway past their numbered doors, some curtains lit, a television's blue
behind one; the office with its window lit, ice and soda machines humming,
a payphone; sodium lamps orange over the lot, a few cars nosed in to the
rooms. Stop, press **F** to get out, and walk round it. **F** by the car's
door gets you back in, and the on-ramp beyond the lot takes you back onto
the interstate.

**N** takes you onto the **old road** instead (and back): two lanes and a
double yellow line through the back country, curves you take at 40 with
yellow signs before them, telephone poles and their wires, farms close by
with their yard lights, motels right on the roadside. **B** takes you back
to the woods, beside the car's place. Close the game on the road and you
come back on it, where you were.

| key | on the road |
|---|---|
| W S · A D | drive, brake (and back up, stopped) · steer · on foot, walk |
| mouse | look round (let go, and your eyes come back to the road) |
| C | cruise, holding its lane |
| L | high beams |
| R · T | the radio's next station · off (off, it shows the clock) |
| Q · E | the signals |
| V | the view: the driver's seat, the hood, behind the car |
| F | get out, stopped · get back in |
| N | the other road: the interstate, or the old road beside it |
| B | back to the woods |

**What's on the road.** Raised reflectors in the gaps of the lane line,
delineators on the shoulder, guardrail where the road runs high on an
embankment, mileposts counting down as you go west, the route's shield, the
distances to towns made up from names, the speed limit; overpasses every few
miles, a county road crossing over on a concrete bridge through a cut;
bare oaks and maples, white pines and red cedars at the edge of the woods,
the treeline black against the sky; farm lights far out in the dark and a
radio mast's red beacons slowly flashing; stars, the Milky Way, the moon and
its phase, towns glowing over the horizon. Traffic is sparse: a pair of
headlights across the median now and then, a semi grinding along to catch
up with, the odd car coming past (in the mirror first). Everything
retroreflective (the paint, the reflectors, the signs' sheeting, a
trailer's red-and-white tape) answers your own headlights' beam, which is a
real US low beam's pattern (or the high beam's): the paint glows ahead of
you and fades with distance, and in the rain the paint all but disappears.

**What it sounds like**, all of it made here: a V8 loafing in top gear, the
tyres' roar, the concrete's joints and the asphalt's seams thumping by, the
rumble strip's buzz if you drift, the wind, rain on the roof, the signal's
relay, the traffic going by; and the radio: three stations out of nowhere
(slow pads and a few piano notes on 88.1, a lonely waltz on a slide guitar on
AM 1030, a synth arpeggio over a drum machine on 102.7), each playing where
it's got to when you tune back.

## How it's put together

Nothing about the forest changes for the on-ramp (`site.js`): it's grown
from the seed and the land as the gate to Dry Wells is (a flat dry spot in a
ring round the start, clear of everything that was there first, that gate
included), pinned in `test/golden/interstate-*.json`, and its slab is set on
the ground as it is.

The road is a world of its own. Everything on it is in the road's own
coordinates: the centreline is a function of distance along it, s, grown
from the seed (curvature from slow noise with a dead band, so mostly long
straights and sweeping curves; grades; the median; banking), and the ground
across it at a distance d is a function too (`road.js`): carriageways,
shoulders, the median's swale, ditches, the land meeting the road in a cut
or an embankment, a ridge where a county road crosses over, and a motel's
ramps and lot levelled into it (`exits.js`). The car drives on that function
and the ground is drawn from it, a 256 m stretch at a time as you go
(`stream.js`, `ground.js`), round an origin that jumps along behind the car
(`origin.js`), since the road outruns a float. The hiker waits in the woods
meanwhile, out of sight; the road is drawn through the game's pipeline in
the forest's place, with a night sky and air lent for the frame, and the
motels' lamps and the traffic's are the game's lights (`render/lights.js`),
so the air glows round them.

## Files

```
index.ts       plugs it into the game: the on-ramp, getting in and away, the road's keys, what's yours, drawing it in the forest's place
site.js        where the on-ramp is, grown from the seed and the land
grounds.js     what the forest does for it: plants hidden, building kept round, its place on the map
ramp.js        (fetched) the pull-off, the sign, the car waiting
visit.js       (fetched) being on the road: its scene, the car, walking at a motel, the view
road.js        the road, grown from the seed: its line, its grades, its cross-section, the land beside it
places.js      what stands where along it: woods, concrete, towns, overpasses
exits.js       the motels: where, their names, the shape of their ramps and lots
noise.js       seeded noise, in double precision
stream.js      the world grown a stretch at a time ahead of the car, and let go behind
origin.js      the scene's origin, jumping along behind the car
ground.js      a stretch's ground: one grid laid along the road
look.js        what it's drawn with: the ground and its paint, sign faces, glints, tape, neon, concrete, paving
beam.js        the headlights' patterns, in GLSL and in JavaScript, and what retroreflects them
glints.js      small bright things: reflectors, lamps, beacons
signs.js       what the signs say, painted on canvases
roadside.js    reflectors, delineators, guardrail, mileposts, signs, telephone poles and wires
trees.js       oaks and maples, white pines, red cedars at the edge of the woods
overpass.js    the bridges, and the county roads over them
farlights.js   farm lights and radio masts out in the dark
motel.js       the motels: the lot, the rooms, the office, the machines, the lamps, the sign
drive.js       the car: steering, the box, its springs, cruise and lane keeping
cabin.js       the inside of the car: the dash, the gauges, the wheel, the mirror, the hood
headlights.js  its lamps, and the mirror's view
traffic.js     the others on the road; models.js what they look like
sedan.js       the sedan's body: a lofted early-eighties four-door, its chrome, glass, lamps and whitewalls, and its paint
loft.js        a car's skin lofted from rounded sections; atlas.js its painted canvases; vehicle.js sweeps, wheels, draped glass, merging
sky.js         the night sky; rain.js the rain
sound.js       the engine, the road, the wind, the rain, the traffic; radio.js the radio; voices.js what they're made of
```
