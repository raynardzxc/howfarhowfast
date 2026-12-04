# how far, how fast

Pick a starting point and a travel time. The map shows everything you can
reach within that time using public transport and walking. Current cities:
**Stockholm** and **Helsinki**.

I built this as a summer project in my free time. The idea came from my
earlier experiences apartment hunting, where listings tell you the address
but not how well connected it is, and from the Singapore Travel Time Map
([traveltime.sg](https://www.traveltime.sg/),
[GitHub](https://github.com/Vorld/singapore-travel-time-map)). With this map
you can check, for example, whether work is within 30 minutes of a flat, or
which areas would give you a short commute.

## Features

- Start from a search result, a tap on the map, or your current location
- Travel time from 10 minutes to 2 hours, updates instantly as you drag
- Three schedules: weekday rush hour, weekday afternoon, weekend and holidays
- Walking pace (relaxed, normal, brisk) affects the whole journey
- Leaving from a place or getting to it, and a walking only mode
- Compare two places: the map shows where both are within the time limit
- Metro, train, tram and trunk bus lines in their operators' colours, with stops named
- Optional grocery shop and gym overlays, dimmed when out of reach
- Reachable area shown in km², light and dark mode, shareable links

## How it works

The system has two parts: a static web app and a routing server.

### One query per starting point

When you pick a starting point, the app asks the routing server one question:
from this spot, departing at this time and walking at this pace, what is the
fastest journey to every transit stop in the region, within 120 minutes? The
server runs [MOTIS](https://github.com/motis-project/motis), which holds the
current timetables and the OpenStreetMap street network. The answer is a list
of stops with their fastest travel times. Everything after that happens in
your browser.

### Departure times

Service levels differ a lot across the week, so each travel type is routed
against a fixed, typical departure:

| Travel type          | Departure used              |
| -------------------- | --------------------------- |
| Weekday rush hour    | next ordinary Tuesday 08:00 |
| Weekday afternoon    | next ordinary Tuesday 15:00 |
| Weekend and holidays | next Sunday 12:00           |

Sunday stands in for public holidays as well, since holiday service generally
follows the Sunday schedule. With "Getting there", journeys arrive at these
times instead (by 09:00 for rush hour), so the map shows where you can travel
from to reach the place on time.

### Drawing the shape

For every stop reached within your travel time, the leftover time becomes
walking distance at your chosen pace. A stop reached in 20 minutes on a 45
minute budget leaves 25 minutes of walking around it. Straight-line distances
are scaled by 0.75 to approximate real streets, and the walk out from a stop
is capped at 30 minutes. The walking range around the starting point itself
counts too. In walk only mode there is no query at all: the shape is just that
walking range.

Each circle is drawn onto a 150 m grid, and every cell keeps the shortest time
it can be reached in. The shape on the map is the outline of that grid at your
travel time (marching squares), split into bands: 15 minutes each up to an
hour, 30 minutes beyond that, each in its own colour. The km²
figure is the total area of cells within your travel time.

When comparing two places, each gets its own query, and both are drawn onto
one shared grid. Every cell keeps the longer of its two times, so the shape is
the area within your travel time of both places. Ground that only one of them
reaches is shown in grey.

Dragging the time slider never re-queries the server. The first answer
already covers the full 120 minutes, so each new shape is redrawn
instantly in the browser.

### Overlays

Metro, commuter rail, tram, light rail and trunk buses are drawn in each
operator's line colours, under three toggles: metro and commuter rail on by
default, tram and bus off. Buses cover trunk routes only, on each operator's own
definition, since the full networks run to 559 and 417 routes and would bury the
map. Helsinki brands trunk buses in the metro's orange, so line weight is what
tells the two apart.

A wide view shows lines only. Stops appear from zoom 12.5 as their mode's
pictogram, the same icon used in the toggle, and their names follow at 13.2.
Where icons would overlap, one is dropped, so the map thins out as you zoom
away, keeping metro ahead of tram and bus.

Grocery shops and gyms have their own toggles, drawn as a basket and a dumbbell.
Anything out of reach is drawn in a paler shade of the same colour. Locations come
from OpenStreetMap, so some will be missing.

Both overlays are built from data the routing server already uses, the GTFS
feeds and the OSM extracts, and ship with the app as one file per city. To
regenerate:

```sh
python3 tools/extract-transit.py spike/sl.zip stockholm web/public/data/transit-stockholm.json
python3 tools/extract-transit.py spike/hsl.zip helsinki web/public/data/transit-helsinki.json
pip install osmium
python3 tools/extract-places.py spike/stockholm.osm.pbf web/public/data/places-stockholm.json
python3 tools/extract-places.py spike/helsinki.osm.pbf web/public/data/places-helsinki.json
```

### Accuracy

The shape is a planning estimate based on scheduled service. Live delays and
disruptions are not included. The walk out from stops uses straight-line
approximations rather than exact street routes. Water is hidden on the map,
but the km² figure still counts it, so the number runs slightly high near
shorelines.

### Data updates

The server's timetable feeds (GTFS) are re-downloaded and re-imported
monthly. The feeds cover about three months of schedules, so routing stays
current between updates.

## Repository layout

| Folder    | What it is                                                        | Docs              |
| --------- | ----------------------------------------------------------------- | ----------------- |
| `web/`    | The app (Vite + React + TypeScript + MapLibre)                    | `web/README.md`   |
| `deploy/` | Production routing server: MOTIS, HTTPS via Caddy, data refresh   | `DEPLOY.md`       |
| `spike/`  | The same routing stack, run on your own machine for development   | `spike/README.md` |
| `tools/`  | Scripts that build the overlay data files                         | "Overlays" above  |

## Running it yourself

- **Work on the app:** see `web/README.md`. You can develop against a routing
  server on your own machine (`spike/`) or against any running server.
- **Run your own routing server:** see `DEPLOY.md`.

The live site runs the frontend on Cloudflare Workers, a MOTIS server on a
small Linux machine, and map tiles from [OpenFreeMap](https://openfreemap.org).

## Future work

- More cities. The frontend needs one entry in `web/src/lib/cities.ts`; the
  routing server needs that region's GTFS feed and OSM extract. `DEPLOY.md`
  lists every step.

## Data & attribution

- Routing: [MOTIS](https://github.com/motis-project/motis)
- Swedish transit data: [Trafiklab](https://www.trafiklab.se) (CC0)
- Finnish transit data: [HSL](https://www.hsl.fi/en/hsl/open-data) (CC BY 4.0)
- Map tiles: [OpenFreeMap](https://openfreemap.org) (© OpenMapTiles)
- Street and walking network data ©
  [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors

## License

MIT, see [LICENSE](LICENSE).
