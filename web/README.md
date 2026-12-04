# Web app

The frontend: a static site built with Vite, React, TypeScript and MapLibre.
It needs a MOTIS routing server to talk to (see `../DEPLOY.md` or
`../spike/README.md`).

## Local development

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
```

Then open http://localhost:5173. By default the dev server sends routing
requests to a MOTIS server on your own machine at `localhost:8080`, so start
that first (in `../spike`: `./setup.sh --serve-only`).

To use a server that is already running somewhere instead, create
`.env.local` here:

```sh
VITE_MOTIS_URL=https://your-routing-server.example
```

## Scripts

| Command           | What it does                                          |
| ----------------- | ----------------------------------------------------- |
| `npm run dev`     | Dev server with hot reload                            |
| `npm run build`   | Type check (`tsc -b`), then build to `dist/`          |
| `npm run preview` | Build, then serve the production build with wrangler  |
| `npm run deploy`  | Build and deploy to Cloudflare Workers                |

The production build reads `VITE_MOTIS_URL` from `.env.production`.

## Code layout

- `src/App.tsx` holds the app state and wires everything together.
- `src/components/`
  - `Panel.tsx`: the controls (desktop panel, phone sheet content)
  - `Sheet.tsx`: the pull-up sheet on phones
  - `SearchBox.tsx`: place search, which also shows the chosen place
  - `MapView.tsx`: the MapLibre map, its layers and the camera
  - `InfoDialog.tsx`: the "About this map" dialog
- `src/lib/`
  - `cities.ts`: the list of cities, the only place that knows geography
  - `motis.ts`: requests to the routing server
  - `useReach.ts`: one routing query per place, with a small cache
  - `isochrone.ts`: turns reachable stops into the shaded shape
  - `times.ts`: representative departure times, per city timezone
  - `url.ts`: reads and writes the view to the URL
  - `transit.ts`, `places.ts`: the line, stop, shop and gym overlays
  - `theme.ts`, `icons.ts`: colours and map icons
  - `types.ts`: shared types and labels
- `public/data/` holds the overlay files, one per city, built by the scripts
  in `../tools/`.

## How it works

- **One query per place.** Each place sends one `one-to-all` request to MOTIS
  for its travel type, walking pace and direction. The answer covers the full
  120 minutes, so moving the time slider never refetches. The last 30 answers
  are kept in memory.
- **Departure times.** Rush hour, afternoon and weekend map to the next
  ordinary Tuesday 08:00, Tuesday 15:00 and Sunday 12:00 in the city's own
  timezone. "Getting there" sends the same times as arrival times (`arriveBy`),
  except rush hour, which arrives by 09:00.
- **Walking pace.** Relaxed, normal and brisk (3.6, 5.0 and 6.1 km/h) are sent
  to MOTIS as `pedestrianSpeed` and also used for walking out from stops.
- **The shape.** Walking range from the place and from every reachable stop is
  drawn onto a 150 m grid, where each cell keeps its shortest time. Bands (15
  minutes each up to an hour, 30 beyond) are outlined from that grid with
  marching squares (`d3-contour`).
- **Comparing two places.** Both are drawn onto one shared grid and each cell
  keeps the longer of the two times, so the bands show where both places are
  within reach. Cells only one place reaches get a grey wash.
- **Walk only.** No request is sent; the shape is the walking range around the
  place.
- **Cities.** Picking a point near another city switches to that city (label,
  timezone, search bias). Choosing a city from the picker moves the map to its
  centre.
- **Map.** Tiles come from OpenFreeMap, light and dark. The shading is drawn
  above buildings and below roads and labels, and water is painted back on top
  so it never looks reachable.
- **State.** Everything lives in the URL, so every view is a shareable link.

## Known shortcuts

- Walking is straight-line distance times 0.75, capped at 30 minutes from a
  stop, rather than real street routes.
- The km² figure still counts water cells, so it runs a little high near
  shorelines.
- Routing answers are raw MOTIS JSON (about 4 MB, about 350 KB compressed).
- Overlay data ships with the frontend, so refreshing it means re-running the
  extract scripts and pushing.
