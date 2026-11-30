# Transit

The roads, the railway and the airways are one network. Open a place on the
map (**M**, then *routes*) and its directions say how to get there from where
you stand, leg by leg: walk to the station, ride the line two stops, take the
road on to the airfield, fly. Follow the route and the HUD points you at the
next leg; it is drawn on the map, a road dashed, a line solid.

There are no keys of its own. Where the legs change is where you do: get on a
train at a station (**F**), into a plane at an airfield (**P**), into a car at
a dealership.

**What joins up.** A town's gate is where its roads meet. Every station and
every airfield has a **spur**: a road from the nearest town's gate (one of the
nearest few that the land will take one to; see [Roads](../roads/README.md)),
so the one way in to a station is the road you came on. The **highways** and **trunk lines** that run between the hubs of regions are part of it:
a highway is joined to its hub town's gate by a spur from an interchange at
each end, and a trunk line's stations by a spur like any other, so a long way
over land is a drive to a junction, the express, and a drive on. A line's stations are
a train apart; a flight goes between any two airfields. Places a short walk
apart are one place to change. A route is the quickest way over all that,
counting the wait for a train or a plane, and only used if it saves something
over walking straight there.

Roads and lines are found a little at a time round you, so a route to
somewhere far off improves as they're found. It sends for those round the
place it goes to when you ask.

From the console:

```js
world.transit.network()                         // the graph as it is now: nodes, edges
world.transit.plan({ x, z }, { x, z, name })    // the legs from one place to another
```

## Files

```
index.js     plugs it into the game: the map's directions ask it
network.js   the graph, and the quickest way over it
graph.js     the graph, put together from the roads, lines and airfields found so far
```
