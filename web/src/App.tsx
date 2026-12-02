import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import MapView from "./components/MapView";
import InfoDialog from "./components/InfoDialog";
import SearchBox from "./components/SearchBox";
import Sheet from "./components/Sheet";
import { HeaderRow, Settings, Summary, type PanelProps } from "./components/Panel";
import { Glyph, type GlyphName } from "./components/ui";
import { reverseGeocode } from "./lib/motis";
import { buildTimeField, isochroneAt, type FieldPlace } from "./lib/isochrone";
import { useReach } from "./lib/useReach";
import { readUrlState, writeUrlState } from "./lib/url";
import { getCity, nearestCity } from "./lib/cities";
import { initialTheme, persistTheme, type Theme } from "./lib/theme";
import { loadPlaces, placesGeojson, type Place } from "./lib/places";
import { loadTransit, transitGeojson } from "./lib/transit";
import type {
  DirectionId,
  LatLng,
  TravelModeId,
  TravelTypeId,
  WalkSpeedId,
} from "./lib/types";
import { MAX_MINUTES, WALK_SPEEDS, formatMinutes } from "./lib/types";

const PHONE_QUERY = "(max-width: 640px)";
/** Width of the desktop panel plus its margins, kept in step with styles.css. */
const DESKTOP_PANEL_PX = 380 + 16 * 2;

function usePhoneLayout(): boolean {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const onChange = () => setPhone(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return phone;
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

function cityCentre(id: string): LatLng {
  const c = getCity(id);
  return { lat: c.center[1], lng: c.center[0] };
}

/**
 * The name shown for a place: its own name when it was picked from search
 * (passed through `known`), otherwise the nearest address or stop.
 */
function usePlaceLabel(place: LatLng | null, known: { current: string | null }): string | null {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    if (!place) {
      setLabel(null);
      return;
    }
    if (known.current) {
      setLabel(known.current);
      known.current = null;
      return;
    }
    setLabel(`${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`);
    const ctrl = new AbortController();
    reverseGeocode(place, ctrl.signal)
      .then((name) => name && setLabel(name))
      .catch(() => {});
    return () => ctrl.abort();
  }, [place, known]);
  return place ? label : null;
}

export default function App() {
  const initial = useMemo(readUrlState, []);
  const [cityId, setCityId] = useState(initial.cityId);
  // Opening without a starting point (a first visit, or a link to just a
  // city) starts on the city centre with the shading already showing, so the
  // map explains itself before anything is touched. A shared link keeps its
  // own starting point.
  const [origin, setOrigin] = useState<LatLng | null>(
    () => initial.origin ?? cityCentre(initial.cityId)
  );
  const [minutes, setMinutes] = useState(initial.minutes);
  const [walkSpeed, setWalkSpeed] = useState<WalkSpeedId>(initial.walkSpeed);
  const [travelType, setTravelType] = useState<TravelTypeId>(initial.travelType);
  const [mode, setMode] = useState<TravelModeId>(initial.mode);
  const [direction, setDirection] = useState<DirectionId>(initial.direction);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [infoOpen, setInfoOpen] = useState(false);
  const [showGrocery, setShowGrocery] = useState(initial.showGrocery);
  const [showGym, setShowGym] = useState(initial.showGym);
  const [places, setPlaces] = useState<Place[]>([]);
  const [placesError, setPlacesError] = useState(false);
  const [showRailway, setShowRailway] = useState(initial.showRailway);
  const [showTram, setShowTram] = useState(initial.showTram);
  const [showBus, setShowBus] = useState(initial.showBus);
  const [transit, setTransit] = useState<GeoJSON.FeatureCollection | null>(null);
  const [transitError, setTransitError] = useState(false);

  // Comparing two places: the second search box is open (even before a second
  // place is chosen), and the map shows where both are within the limit.
  const [origin2, setOrigin2] = useState<LatLng | null>(initial.origin2);
  const [comparing, setComparing] = useState(!!initial.origin2);
  // Which pin a tap on the map moves when comparing. Set by focusing a box.
  const [activePin, setActivePin] = useState<1 | 2>(2);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  // Set when a search result is picked, so its own name is shown rather than
  // whatever the reverse lookup finds nearest.
  const knownLabel = useRef<string | null>(null);
  const knownLabel2 = useRef<string | null>(null);
  const [focusToken, setFocusToken] = useState(0);
  const phone = usePhoneLayout();
  const online = useOnline();
  const [peekPx, setPeekPx] = useState(170);

  const city = getCity(cityId);

  useEffect(() => persistTheme(theme), [theme]);

  // Keep the browser tab title in sync with the active city.
  useEffect(() => {
    document.title = `how far, how fast · ${city.label}, travel time visualised`;
  }, [city.label]);

  // One routing query per place. Walking only needs no timetable, so nothing
  // is fetched for it.
  const walking = mode === "walk";
  const second = comparing ? origin2 : null;
  const reach1 = useReach(origin, travelType, walkSpeed, direction, city.tz, !walking, retryToken);
  const reach2 = useReach(second, travelType, walkSpeed, direction, city.tz, !walking, retryToken);
  const loading = reach1.loading || reach2.loading;
  const routeError = reach1.error ?? reach2.error;
  // Both places share one time limit, so the slider stops at the lower cap.
  const budget = second ? Math.min(reach1.budget, reach2.budget) : reach1.budget;
  useEffect(() => {
    if (!walking) setMinutes((m) => Math.min(m, budget));
  }, [budget, walking]);

  useEffect(() => {
    // Debounced because dragging the slider fires this on every step, and
    // Safari throws once replaceState is called 100 times in 30 seconds.
    const id = window.setTimeout(() => {
      writeUrlState({
        origin,
        origin2: second,
        minutes,
        walkSpeed,
        travelType,
        mode,
        direction,
        cityId,
        showGrocery,
        showGym,
        showRailway,
        showTram,
        showBus,
      });
    }, 250);
    return () => window.clearTimeout(id);
  }, [
    origin,
    second,
    minutes,
    walkSpeed,
    travelType,
    mode,
    direction,
    cityId,
    showGrocery,
    showGym,
    showRailway,
    showTram,
    showBus,
  ]);

  // Metro and train are on by default, so this fetch runs on load. It is small
  // and cached per city, and a failure just means no network is drawn. One file
  // covers both toggles, so it is fetched once either way.
  const wantTransit = showRailway || showTram || showBus;
  useEffect(() => {
    if (!wantTransit) return;
    const ctrl = new AbortController();
    // Clear first, or the previous city's network stays drawn over the new one
    // for as long as the fetch takes.
    setTransit(null);
    setTransitError(false);
    loadTransit(cityId, ctrl.signal)
      .then(setTransit)
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setTransit(null);
        // Surfaced rather than swallowed. Silently, a checked toggle with an
        // empty map looked like the feature was broken.
        setTransitError(true);
      });
    return () => ctrl.abort();
  }, [wantTransit, cityId]);

  const transitLayer = useMemo(
    () => transitGeojson(transit, { railway: showRailway, tram: showTram, bus: showBus }),
    [transit, showRailway, showTram, showBus]
  );

  // Places data is only fetched once a toggle is actually switched on, so
  // nobody downloads it who never asks for it. Cached per city inside
  // loadPlaces, so switching back and forth is free.
  const wantPlaces = showGrocery || showGym;
  useEffect(() => {
    if (!wantPlaces) return;
    const ctrl = new AbortController();
    setPlaces([]);
    setPlacesError(false);
    loadPlaces(cityId, ctrl.signal)
      .then(setPlaces)
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setPlaces([]);
        setPlacesError(true);
      });
    return () => ctrl.abort();
  }, [wantPlaces, cityId]);

  // Show which point was picked (closest address/stop name).
  const originLabel = usePlaceLabel(origin, knownLabel);
  const originLabel2 = usePlaceLabel(second, knownLabel2);

  // The heavy part, once per routing response. Walking only is the same
  // calculation with no stops. Two places share one grid, and nothing is
  // drawn until both answers are in.
  const maxMinutes = walking ? MAX_MINUTES : budget;
  const stops1 = reach1.stops;
  const stops2 = reach2.stops;
  const field = useMemo(() => {
    if (!origin) return null;
    const places: FieldPlace[] = [];
    if (walking) {
      places.push({ origin, stops: [] });
      if (second) places.push({ origin: second, stops: [] });
      return buildTimeField(places, MAX_MINUTES, WALK_SPEEDS[walkSpeed].ms);
    }
    if (!stops1 || (second && !stops2)) return null;
    places.push({ origin, stops: stops1 });
    if (second && stops2) places.push({ origin: second, stops: stops2 });
    return buildTimeField(places, budget, WALK_SPEEDS[walkSpeed].ms);
  }, [origin, second, stops1, stops2, budget, walkSpeed, walking]);

  // The light part, on every slider step. Deferred, so the slider itself never
  // waits on the map.
  const shownMinutes = useDeferredValue(minutes);
  const iso = useMemo(
    () => (field ? isochroneAt(field, shownMinutes) : null),
    [field, shownMinutes]
  );

  // Re-classified whenever the reachable area changes. A grid lookup per
  // place, so a slider drag costs far less here than the isochrone itself.
  const placeLayer = useMemo(() => {
    if (!wantPlaces || places.length === 0) return null;
    return placesGeojson(
      places,
      { grocery: showGrocery, gym: showGym },
      iso ? iso.contains : null
    );
  }, [wantPlaces, places, showGrocery, showGym, iso]);

  // Picking a point anywhere adopts the nearest city (label, timezone,
  // search bias follow the pin), without moving the camera. The second place
  // follows the first one's city.
  const pickOrigin = useCallback((p: LatLng) => {
    setOrigin(p);
    setError(null);
    setCityId(nearestCity(p.lat, p.lng).id);
  }, []);

  const pickSecond = useCallback((p: LatLng) => {
    setOrigin2(p);
    setError(null);
  }, []);

  // A tap on the map moves whichever pin is active.
  const pickOnMap = useCallback(
    (p: LatLng) => (comparing && activePin === 2 ? pickSecond(p) : pickOrigin(p)),
    [comparing, activePin, pickOrigin, pickSecond]
  );

  // From search or your location: the camera glides to it (or, comparing,
  // fits both places).
  const pickAndFocus = useCallback(
    (p: LatLng, name?: string) => {
      knownLabel.current = name ?? null;
      pickOrigin(p);
      setFocusToken((t) => t + 1);
    },
    [pickOrigin]
  );

  const pickSecondAndFocus = useCallback(
    (p: LatLng, name?: string) => {
      knownLabel2.current = name ?? null;
      pickSecond(p);
      setFocusToken((t) => t + 1);
    },
    [pickSecond]
  );

  const startCompare = useCallback(() => {
    setComparing(true);
    setActivePin(2);
  }, []);

  const endCompare = useCallback(() => {
    setComparing(false);
    setOrigin2(null);
    setActivePin(2);
  }, []);

  // Clearing the first place while comparing keeps the second, which becomes
  // the only place.
  const clearOrigin = useCallback(() => {
    setError(null);
    if (comparing && second) {
      knownLabel.current = originLabel2;
      setOrigin(second);
    } else {
      setOrigin(null);
    }
    endCompare();
  }, [comparing, second, originLabel2, endCompare]);

  const useMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setError("Your browser doesn't allow location access.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => pickAndFocus({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setError("Couldn't get your location. You can tap the map instead."),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [pickAndFocus]);

  // Deliberate switch via the dropdown: start again from the new city's
  // centre, as on a first visit, and fly the map over.
  const [flyToken, setFlyToken] = useState(0);
  const switchCity = useCallback((id: string) => {
    setCityId(id);
    setOrigin(cityCentre(id)); // old places are meaningless in the new city
    setError(null);
    endCompare();
    setFlyToken((t) => t + 1);
  }, [endCompare]);

  const closeInfo = useCallback(() => setInfoOpen(false), []);

  const panel: PanelProps = {
    city,
    theme,
    minutes,
    maxMinutes,
    walkSpeed,
    travelType,
    mode,
    direction,
    loading,
    originLabel: origin ? originLabel : null,
    comparing,
    secondLabel: originLabel2,
    onCompare: startCompare,
    bandEdges: iso?.edges ?? null,
    reachableStopCount: iso?.reachableStopCount ?? null,
    areaKm2: iso?.areaKm2 ?? null,
    showGrocery,
    showGym,
    showRailway,
    showTram,
    showBus,
    placeCounts: iso && placeLayer ? placeLayer.counts : null,
    placesError,
    transitError,
    onShowGrocery: setShowGrocery,
    onShowGym: setShowGym,
    onShowRailway: setShowRailway,
    onShowTram: setShowTram,
    onShowBus: setShowBus,
    onCity: switchCity,
    onTheme: setTheme,
    onInfo: () => setInfoOpen(true),
    onMinutes: setMinutes,
    onWalkSpeed: setWalkSpeed,
    onTravelType: setTravelType,
    onMode: setMode,
    onDirection: setDirection,
  };

  const bias = { lat: city.center[1], lng: city.center[0] };
  const search = (
    <SearchBox
      cityId={city.id}
      cityLabel={city.label}
      bias={bias}
      originLabel={origin ? originLabel : null}
      floating={phone}
      pin={comparing ? 1 : undefined}
      active={comparing && activePin === 1}
      onFocus={() => setActivePin(1)}
      onPick={(lat, lng, name) => pickAndFocus({ lat, lng }, name)}
      onClear={clearOrigin}
      onLocate={useMyLocation}
    />
  );
  const search2 = comparing && (
    <SearchBox
      cityId={city.id}
      cityLabel={city.label}
      bias={bias}
      originLabel={originLabel2}
      floating={phone}
      pin={2}
      active={activePin === 2}
      emptyHint="Add a second place, e.g. a work address"
      clearLabel="Stop comparing"
      alwaysClear
      onFocus={() => setActivePin(2)}
      onPick={(lat, lng, name) => pickSecondAndFocus({ lat, lng }, name)}
      onClear={endCompare}
    />
  );

  // At most one message over the map at a time, the most useful one first.
  let notice: { icon: GlyphName; text: string; action?: [string, () => void] } | null = null;
  if (!online) {
    notice = { icon: "offline", text: "You're offline. The map shows the last result." };
  } else if (error) {
    notice = { icon: "alert", text: error };
  } else if (routeError) {
    notice = {
      icon: "alert",
      text: routeError,
      action: ["Try again", () => setRetryToken((t) => t + 1)],
    };
  } else if (iso && second && !iso.overlap && !loading) {
    notice = {
      icon: "alert",
      text: `Nowhere fits both within ${formatMinutes(shownMinutes)}. Try a longer time.`,
    };
  }

  // The second search box adds a row to the phone's top bar.
  const topPx = phone ? (comparing ? 128 : 72) : 0;
  useEffect(() => {
    document.body.classList.toggle("comparing", comparing);
  }, [comparing]);
  const padding = phone
    ? { top: topPx, bottom: peekPx, left: 0, right: 0 }
    : { top: 0, bottom: 0, left: DESKTOP_PANEL_PX, right: 0 };

  return (
    <>
      <MapView
        city={city}
        theme={theme}
        flyToken={flyToken}
        origin={origin}
        origin2={second}
        focusToken={focusToken}
        padding={padding}
        isochrone={iso?.geojson ?? null}
        places={placeLayer?.data ?? null}
        transit={transitLayer}
        onPickOrigin={pickOnMap}
      />
      {phone ? (
        <>
          <div className="topbar">
            {search}
            {search2}
          </div>
          <Sheet
            onPeekHeight={setPeekPx}
            header={
              <>
                <HeaderRow {...panel} />
                <Summary {...panel} showFrom={false} />
              </>
            }
          >
            <p className="tagline">{city.label}, travel time visualised.</p>
            <Settings {...panel} />
          </Sheet>
        </>
      ) : (
        <aside className="panel" aria-label="Map settings">
          <HeaderRow {...panel} />
          <p className="tagline">{city.label}, travel time visualised.</p>
          <div className="searches">
            {search}
            {search2}
          </div>
          <Summary {...panel} showFrom />
          <Settings {...panel} />
        </aside>
      )}
      {notice && (
        <div className={`notice${phone ? " phone" : ""}`} role="status">
          <Glyph name={notice.icon} size={18} />
          <span>{notice.text}</span>
          {notice.action && (
            <button type="button" onClick={notice.action[1]}>
              {notice.action[0]}
            </button>
          )}
        </div>
      )}
      <InfoDialog open={infoOpen} onClose={closeInfo} />
    </>
  );
}
