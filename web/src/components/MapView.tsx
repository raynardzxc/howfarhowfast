import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { LatLng } from "../lib/types";
import type { City } from "../lib/cities";
import { BAND_COLOURS, BAND_OPACITY, ONLY_WASH, mapStyleUrl, type Theme } from "../lib/theme";
import { PLACES_SOURCE_ID, placeIcons, placesLayers } from "../lib/places";
import { TRANSIT_SOURCE_ID, transitLayers } from "../lib/transit";
import { modeIcons } from "../lib/icons";

interface Props {
  city: City;
  theme: Theme;
  /** increments only on a deliberate city switch (dropdown) -> fly the camera */
  flyToken: number;
  origin: LatLng | null;
  /** the second place, when comparing two */
  origin2: LatLng | null;
  /**
   * Bumped when a place is chosen from search or your location, so the camera
   * glides there. A tap on the map doesn't bump it: the pin is already where
   * you are looking.
   */
  focusToken: number;
  /** room taken by the panel or sheet, so the map centres in what's left */
  padding: { top: number; bottom: number; left: number; right: number };
  /**
   * time bands (with a palette `rank`), one `edge` outline and, when
   * comparing, an `only` wash; see isochroneAt
   */
  isochrone: GeoJSON.FeatureCollection<GeoJSON.MultiPolygon> | null;
  places: GeoJSON.FeatureCollection<GeoJSON.Point> | null;
  transit: GeoJSON.FeatureCollection | null;
  onPickOrigin: (p: LatLng) => void;
}

export default function MapView({
  city,
  theme,
  flyToken,
  origin,
  origin2,
  focusToken,
  padding,
  isochrone,
  places,
  transit,
  onPickOrigin,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const marker2Ref = useRef<maplibregl.Marker | null>(null);
  const onPickRef = useRef(onPickOrigin);
  onPickRef.current = onPickOrigin;
  const isochroneRef = useRef(isochrone);
  isochroneRef.current = isochrone;
  const placesRef = useRef(places);
  placesRef.current = places;
  const transitRef = useRef(transit);
  transitRef.current = transit;
  // The styledata handler is installed once, so it reads the current theme
  // from a ref rather than from a stale closure.
  const themeRef = useRef(theme);
  themeRef.current = theme;
  // Which theme the layers currently on the map were built for.
  const builtForRef = useRef<Theme | null>(null);

  useEffect(() => {
    const map = new maplibregl.Map({
      container: containerRef.current!,
      style: mapStyleUrl(theme),
      // Open on the starting point when there is one (a shared link, say).
      center: origin ? [origin.lng, origin.lat] : city.center,
      zoom: city.zoom,
      minZoom: 4,
      maxZoom: 18,
      // A travel-time map reads best north-up, so rotating is switched off.
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      // The full credits are in the panel; the map keeps the small (i).
      attributionControl: { compact: true },
    });
    map.setPadding(padding);
    // A shared link comparing two places opens with both in view.
    if (origin && origin2) {
      map.fitBounds(
        new maplibregl.LngLatBounds([origin.lng, origin.lat], [origin.lng, origin.lat]).extend([
          origin2.lng,
          origin2.lat,
        ]),
        { padding: 90, maxZoom: 13, duration: 0 }
      );
    }
    // The compact credits start expanded and only fold on the first drag. On a
    // phone that is a banner over the map, so fold them once the map has
    // settled ("idle", since the credits only fill in as the tiles arrive).
    map.once("idle", () => {
      containerRef.current
        ?.querySelector(".maplibregl-ctrl-attrib")
        ?.classList.remove("maplibregl-compact-show");
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const geolocate = new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true },
    });
    map.addControl(geolocate, "top-right");
    // Using your current location should immediately set the starting point.
    geolocate.on("geolocate", (e) => {
      onPickRef.current({ lat: e.coords.latitude, lng: e.coords.longitude });
    });
    map.on("click", (e) => onPickRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    // Re-attach our layers whenever a style (re)loads, initial load AND
    // every setStyle() call for theme switches.
    map.on("styledata", () => {
      // Only refill the sources when the layers were actually (re)created.
      // styledata also fires for sprite loads and for our own mutations, and
      // refilling on each one re-posted the whole network to the worker for
      // nothing. Ordinary data changes are handled by the effects below.
      // Tinted first, so the water mask cloned in ensureLayers gets the tint.
      tintBasemap(map, themeRef.current);
      if (!ensureLayers(map, themeRef.current, builtForRef)) return;
      setIsochroneData(map, isochroneRef.current);
      setPlacesData(map, placesRef.current);
      setSourceData(map, TRANSIT_SOURCE_ID, transitRef.current);
    });
    mapRef.current = map;
    return () => {
      // the marker's DOM lives inside the map container, drop the ref so a
      // remount (React StrictMode) recreates it on the new map
      markerRef.current?.remove();
      markerRef.current = null;
      marker2Ref.current?.remove();
      marker2Ref.current = null;
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Theme switch: swap basemap style (layers are re-added via "styledata").
  // Skipped on mount, since the map was constructed with this style already.
  // Calling setStyle with the same URL still refetches it and diffs against a
  // serialised style that includes our own layers, so it tore them all down and
  // rebuilt them on every page load.
  const builtTheme = useRef(theme);
  useEffect(() => {
    if (builtTheme.current === theme) return;
    builtTheme.current = theme;
    mapRef.current?.setStyle(mapStyleUrl(theme));
  }, [theme]);

  // Deliberate city switch (dropdown): fly there. Implicit switches (picking
  // a point in another city) must not move the camera, so this keys on the
  // flyToken rather than the city itself.
  // Compares the token rather than tracking "have I run once", because a boolean
  // ref survives React StrictMode's double mount and made the second pass fly
  // the camera on load.
  const lastFly = useRef(flyToken);
  useEffect(() => {
    if (lastFly.current === flyToken) return;
    lastFly.current = flyToken;
    mapRef.current?.flyTo({ center: city.center, zoom: city.zoom, duration: 1500 });
  }, [flyToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // The panel (desktop) or sheet (phone) covers part of the map; padding
  // makes centring and flying aim at the part you can see.
  //
  // setPadding is a camera jump, so it stops any glide in progress. On phones
  // the sheet changes height whenever its text does (a new place, a result
  // arriving), which used to stop the camera dead right after picking a place
  // or switching city. So while the camera is moving the new padding waits,
  // then eases in once the glide has landed.
  const paddingRef = useRef(padding);
  paddingRef.current = padding;
  const padKey = `${padding.top},${padding.right},${padding.bottom},${padding.left}`;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!map.isMoving()) {
      map.setPadding(paddingRef.current);
      return;
    }
    const apply = () => map.easeTo({ padding: paddingRef.current, duration: 250 });
    map.once("moveend", apply);
    return () => {
      map.off("moveend", apply);
    };
  }, [padKey]);

  // Glide to a newly chosen place. Short hops slide across; longer ones become
  // a short flight that zooms out on the way, so you can see where you're
  // going. Duration grows a little with distance. With two places, the
  // camera fits both.
  const lastFocus = useRef(focusToken);
  useEffect(() => {
    if (lastFocus.current === focusToken) return;
    lastFocus.current = focusToken;
    const map = mapRef.current;
    if (!map || !origin) return;
    if (origin2) {
      const bounds = new maplibregl.LngLatBounds([origin.lng, origin.lat], [origin.lng, origin.lat]);
      bounds.extend([origin2.lng, origin2.lat]);
      map.fitBounds(bounds, { padding: 90, maxZoom: 13, duration: 1000 });
      return;
    }
    const to = new maplibregl.LngLat(origin.lng, origin.lat);
    const km = map.getCenter().distanceTo(to) / 1000;
    const duration = 650 + Math.min(550, km * 25);
    const zoom = Math.max(map.getZoom(), 10.5);
    if (km <= 5) map.easeTo({ center: to, zoom, duration });
    else map.flyTo({ center: to, zoom, duration, curve: 1.2 });
  }, [focusToken]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setIsochroneData(map, isochrone);
  }, [isochrone]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setPlacesData(map, places);
  }, [places]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setSourceData(map, TRANSIT_SOURCE_ID, transit);
  }, [transit]);

  // Pins. Numbered only when comparing, so a single place keeps the plain dot.
  const numbered = !!origin2;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncMarker(map, markerRef, origin, numbered ? 1 : null);
  }, [origin, numbered]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncMarker(map, marker2Ref, origin2, 2);
  }, [origin2]);

  return <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />;
}

/** Adds, moves, restyles or removes one place's pin. */
function syncMarker(
  map: maplibregl.Map,
  ref: { current: maplibregl.Marker | null },
  at: LatLng | null,
  pin: 1 | 2 | null
) {
  if (!at) {
    ref.current?.remove();
    ref.current = null;
    return;
  }
  if (!ref.current) {
    const el = document.createElement("div");
    ref.current = new maplibregl.Marker({ element: el, anchor: "center" })
      .setLngLat([at.lng, at.lat])
      .addTo(map);
  } else {
    ref.current.setLngLat([at.lng, at.lat]);
  }
  const el = ref.current.getElement();
  el.className = `origin-marker${pin ? ` numbered pin-${pin}` : ""}`;
  el.textContent = pin ? String(pin) : "";
}

// Everything we add to the basemap, innermost last, so they can be torn down in
// an order that leaves no source still in use.
const OUR_LAYERS = [
  "places-label",
  "places-dot",
  "transit-stop",
  "transit-line",
  "isochrone-water-mask",
  "isochrone-edge",
  "isochrone-fill",
  "isochrone-only",
];
const OUR_SOURCES = [PLACES_SOURCE_ID, TRANSIT_SOURCE_ID, "isochrone"];
let building = false;

/**
 * Idempotently (re)create our sources and layers on the current style.
 *
 * Rebuilds when the theme changes, not only when the style has been wiped.
 * Almost everything we add is theme-dependent (label colours, the cloned water
 * layer, the marker images), and how much of it survives a setStyle is not
 * something to rely on: switching light to dark used to leave the markers in
 * their old colours until the page was reloaded. So this tears our own work
 * down and puts it back rather than assuming the swap did it for us.
 */
function ensureLayers(
  map: maplibregl.Map,
  theme: Theme,
  builtFor: { current: Theme | null }
): boolean {
  if (map.getSource("isochrone") && builtFor.current === theme) return false;
  // addImage below fires styledata synchronously, which calls back in here
  // half way through a build. The nested call then rebuilt everything and the
  // outer one failed on sources that already existed, logging a warning on
  // every load. One build at a time.
  if (building) return false;
  building = true;
  try {
    for (const id of OUR_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
    for (const id of OUR_SOURCES) if (map.getSource(id)) map.removeSource(id);
    map.addSource("isochrone", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });

    // Water masking: the shading must sit above the basemap's land fills but
    // must not cover lakes or the sea. The basemap draws water early (below
    // land-use fills), so simply stacking below water won't work. Instead:
    // insert the shading above all area fills but below roads, then re-paint
    // a clone of the style's own water layer directly on top of the shading.
    // The clone carries the correct water color for the active theme.
    const layers = map.getStyle()?.layers ?? [];
    const waterLayer = layers.find(
      (l) => l.type === "fill" && (l.id === "water" || l.id.startsWith("water"))
    );
    // Directly above the buildings, below roads and labels. Buildings are
    // solid fills, so shading drawn under them only showed through gaps once
    // they appear (zoom 12+): in light mode the bands broke up into the shapes
    // of courtyards. Above them, a building takes the band's colour like the
    // ground around it. Without a building layer, fall back to the first
    // non-area layer, which is where the land fills end.
    const buildingAt = layers.findIndex((l) => l.id === "building");
    const beforeId =
      buildingAt >= 0
        ? layers[buildingAt + 1]?.id
        : layers.find((l) => l.id === "waterway" || l.type === "line")?.id;

    // The time bands are rings that don't overlap, each in its own colour
    // from the palette. A soft blurred border around the whole area sits
    // underneath the water mask. A crisp outline would end abruptly wherever
    // water cuts the shape; the blurred line has no hard core, so its ends
    // fade out at shorelines instead of snapping off, while still giving the
    // shape definition on land.
    const [c0, c1, c2, c3] = BAND_COLOURS[theme];
    // Comparing two places: a plain wash where only one of them is in reach.
    map.addLayer(
      {
        id: "isochrone-only",
        type: "fill",
        source: "isochrone",
        filter: ["==", ["get", "only"], true],
        paint: { "fill-color": ONLY_WASH[theme] },
      },
      beforeId
    );
    map.addLayer(
      {
        id: "isochrone-fill",
        type: "fill",
        source: "isochrone",
        filter: ["all", ["!=", ["get", "edge"], true], ["!=", ["get", "only"], true]],
        paint: {
          "fill-color": ["match", ["get", "rank"], 0, c0, 1, c1, 2, c2, c3],
          // Lighter once streets and buildings show, so the detail under the
          // shading stays readable; the colours still tell the bands apart.
          "fill-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            12,
            BAND_OPACITY[theme],
            16,
            BAND_OPACITY[theme] * 0.65,
          ],
        },
      },
      beforeId
    );
    map.addLayer(
      {
        id: "isochrone-edge",
        type: "line",
        source: "isochrone",
        filter: ["==", ["get", "edge"], true],
        paint: {
          "line-color": c3,
          "line-width": 3.5,
          "line-blur": 3,
          "line-opacity": 0.5,
        },
      },
      beforeId
    );
    if (waterLayer) {
      map.addLayer({ ...waterLayer, id: "isochrone-water-mask" } as never, beforeId);
    }

    // The network goes on top of the basemap, no beforeId. Anywhere lower and
    // roads, buildings and place labels draw straight over the lines, which
    // looks broken. That also puts it above the water mask, so bridges and
    // water crossings stay continuous.
    // Full opacity rather than a muted wash, because lines that share track
    // are drawn once per line and any transparency would compound where they
    // overlap, making trunk sections darker than branches.
    // Stop pictograms have to be registered before the layer that names them,
    // and a style swap clears images along with the layers.
    for (const icon of modeIcons(theme)) {
      if (!map.hasImage(icon.id)) {
        map.addImage(icon.id, icon.image, { pixelRatio: icon.pixelRatio });
      }
    }
    map.addSource(TRANSIT_SOURCE_ID, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] } as GeoJSON.FeatureCollection,
    });
    for (const layer of transitLayers(theme)) map.addLayer(layer as never);

    // Marker shapes have to exist before the layer that names them, and a
    // style swap clears registered images along with the layers.
    for (const icon of placeIcons(theme)) {
      if (!map.hasImage(icon.id)) {
        map.addImage(icon.id, icon.image, { pixelRatio: icon.pixelRatio });
      }
    }

    // Places sit on top of everything, including the water mask and the
    // basemap's own labels, so no beforeId here. They are the thing you are
    // looking for when they are switched on.
    map.addSource(PLACES_SOURCE_ID, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] } as GeoJSON.FeatureCollection,
    });
    for (const layer of placesLayers(theme)) map.addLayer(layer as never);

    builtFor.current = theme;
    return true;
  } catch (e) {
    // The style may still be loading, in which case the next styledata event
    // retries, and builtFor is left alone so the retry rebuilds rather than
    // skipping. Logged rather than swallowed: a genuinely malformed layer would
    // otherwise leave the map bare with nothing in the console to explain it.
    console.warn("ensureLayers failed, will retry on the next styledata", e);
    return false;
  } finally {
    building = false;
  }
}

/**
 * Light theme only: shift the basemap's warm greys to the cool blue-grey of the
 * app's palette, so the map and the panel read as one thing. Idempotent, since
 * it runs on every styledata event.
 */
const LIGHT_TINT: [layer: string, prop: string, colour: string][] = [
  ["background", "background-color", "#EDF1F3"],
  ["road_area_pier", "fill-color", "#EDF1F3"],
  ["water", "fill-color", "#C9DCE6"],
  ["park", "fill-color", "#DCE8DF"],
  ["landcover_wood", "fill-color", "#DCE6DF"],
  ["landuse_residential", "fill-color", "#E6EBED"],
  ["building", "fill-color", "#E3E9EB"],
];

function tintBasemap(map: maplibregl.Map, theme: Theme) {
  if (theme !== "light") return;
  for (const [layer, prop, colour] of LIGHT_TINT) {
    if (!map.getLayer(layer)) continue;
    if (map.getPaintProperty(layer, prop) === colour) continue;
    map.setPaintProperty(layer, prop, colour);
  }
}

function setIsochroneData(
  map: maplibregl.Map,
  iso: GeoJSON.FeatureCollection<GeoJSON.MultiPolygon> | null
) {
  const src = map.getSource("isochrone") as maplibregl.GeoJSONSource | undefined;
  if (!src) return;
  src.setData(iso ?? { type: "FeatureCollection", features: [] });
}

function setPlacesData(
  map: maplibregl.Map,
  places: GeoJSON.FeatureCollection<GeoJSON.Point> | null
) {
  setSourceData(map, PLACES_SOURCE_ID, places);
}

function setSourceData(
  map: maplibregl.Map,
  id: string,
  data: GeoJSON.FeatureCollection | null
) {
  const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
  if (!src) return;
  src.setData(data ?? { type: "FeatureCollection", features: [] });
}
