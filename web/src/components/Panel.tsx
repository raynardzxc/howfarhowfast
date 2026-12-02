import type { DirectionId, TravelModeId, TravelTypeId, WalkSpeedId } from "../lib/types";
import {
  DIRECTIONS,
  TIME_STOPS,
  TRAVEL_MODES,
  TRAVEL_TYPES,
  WALK_SPEEDS,
  formatMinutes,
} from "../lib/types";
import { CITIES, type City } from "../lib/cities";
import { BAND_COLOURS, BAND_OPACITY, ONLY_WASH, withAlpha, type Theme } from "../lib/theme";
import { bandRanks } from "../lib/isochrone";
import { PLACE_CATEGORIES, countPhrase, placeColour, type PlaceCounts } from "../lib/places";
import { Glyph, ModeIcon, PlaceIcon, SectionLabel, Segmented, Spinner, ToggleChip } from "./ui";

/** Quick picks under the time slider. */
const QUICK_MINUTES = [15, 30, 45, 60];

export interface PanelProps {
  city: City;
  theme: Theme;
  minutes: number;
  /** largest travel time the routing server accepted */
  maxMinutes: number;
  walkSpeed: WalkSpeedId;
  travelType: TravelTypeId;
  mode: TravelModeId;
  direction: DirectionId;
  loading: boolean;
  /** name of the picked starting point (null = none picked yet) */
  originLabel: string | null;
  /** the second search box is open */
  comparing: boolean;
  /** name of the second place, once one is picked */
  secondLabel: string | null;
  onCompare: () => void;
  /** band edges of the shading on the map, e.g. [15, 30, 45] */
  bandEdges: number[] | null;
  reachableStopCount: number | null;
  areaKm2: number | null;
  showGrocery: boolean;
  showGym: boolean;
  showRailway: boolean;
  showTram: boolean;
  showBus: boolean;
  /** how many of each are within reach, null before a starting point is set */
  placeCounts: PlaceCounts | null;
  placesError: boolean;
  transitError: boolean;
  onShowGrocery: (v: boolean) => void;
  onShowGym: (v: boolean) => void;
  onShowRailway: (v: boolean) => void;
  onShowTram: (v: boolean) => void;
  onShowBus: (v: boolean) => void;
  onCity: (id: string) => void;
  onTheme: (t: Theme) => void;
  onInfo: () => void;
  onMinutes: (m: number) => void;
  onWalkSpeed: (w: WalkSpeedId) => void;
  onTravelType: (t: TravelTypeId) => void;
  onMode: (m: TravelModeId) => void;
  onDirection: (d: DirectionId) => void;
}

/** Wordmark with the city picker and the theme and info buttons. */
export function HeaderRow(p: PanelProps) {
  return (
    <div className="header-row">
      <h1 className="wordmark">how far, how fast</h1>
      <div className="header-buttons">
        <select
          className="city-select"
          aria-label="City"
          value={p.city.id}
          onChange={(e) => p.onCity(e.target.value)}
        >
          {CITIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="icon-btn"
          onClick={() => p.onTheme(p.theme === "dark" ? "light" : "dark")}
          aria-label={p.theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={p.theme === "dark" ? "Light mode" : "Dark mode"}
        >
          <Glyph name={p.theme === "dark" ? "sun" : "moon"} size={18} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={p.onInfo}
          aria-label="About this map"
          title="About this map"
        >
          <Glyph name="info" size={18} />
        </button>
      </div>
    </div>
  );
}

/**
 * The headline of the panel: what the map is showing right now, in words,
 * with the legend for the shading. On phones this is what the collapsed sheet
 * shows, so it has to make sense on its own.
 */
export function Summary(p: PanelProps & { showFrom: boolean }) {
  if (!p.originLabel) {
    return (
      <div className="summary">
        <h2 className="headline">Choose a starting point</h2>
        <p className="subline">Search for a place, or tap anywhere on the map.</p>
      </div>
    );
  }
  const edges = p.bandEdges ?? [];
  const ranks = bandRanks(edges.length);
  const walking = p.mode === "walk";
  const arriving = !walking && p.direction === "arrive";
  const pace = WALK_SPEEDS[p.walkSpeed].short.toLowerCase();
  const both = p.comparing && !!p.secondLabel;
  const places = both ? `${p.originLabel} and ${p.secondLabel}` : p.originLabel;
  let stats: string | null = null;
  if (!p.loading && p.areaKm2 !== null) {
    if (both) {
      // Nowhere in reach of both is said by the notice over the map.
      stats = p.areaKm2 > 0 ? `About ${km2(p.areaKm2)} km² within reach of both` : null;
    } else if (walking) {
      stats = `About ${km2(p.areaKm2)} km² within walking distance`;
    } else if (p.reachableStopCount === 0) {
      stats = "No public transport within reach of this point. The shape shows walking range only.";
    } else {
      stats = `About ${km2(p.areaKm2)} km² and ${(p.reachableStopCount ?? 0).toLocaleString()} stops within reach`;
    }
  }
  return (
    <div className="summary">
      <div className="headline-row">
        <h2 className="headline">
          {both ? "Both within" : "Within"} {formatMinutes(p.minutes)}
        </h2>
        {p.loading && <Spinner />}
      </div>
      <p className="subline">
        {walking
          ? `Walking only · ${pace} pace`
          : `${arriving ? "Getting there" : "Leaving"} · ${TRAVEL_TYPES[p.travelType].short} · ${pace} walking pace`}
      </p>
      {p.showFrom && (
        <p className="from" title={places}>
          {arriving ? "to" : "from"} {places}
        </p>
      )}
      {edges.length > 0 && (
        <div className="legend" aria-label="Travel time bands">
          {edges.map((e, i) => (
            <span key={e} className="legend-item">
              <i
                style={{
                  background: withAlpha(BAND_COLOURS[p.theme][ranks[i]], BAND_OPACITY[p.theme]),
                }}
              />
              {i === 0 ? 0 : edges[i - 1]}–{e}
              {i === edges.length - 1 ? " min" : ""}
            </span>
          ))}
          {both && (
            <span className="legend-item">
              <i style={{ background: ONLY_WASH[p.theme] }} />
              Only one place
            </span>
          )}
        </div>
      )}
      {stats && (
        <p className={`stats${!both && !walking && p.reachableStopCount === 0 ? " warn" : ""}`}>
          {stats}
        </p>
      )}
      {p.comparing && !p.secondLabel && (
        <p className="compare-hint">Now pick a second place to compare with.</p>
      )}
      {!p.comparing && (
        <button type="button" className="link-btn" onClick={p.onCompare}>
          + Compare with another place
        </button>
      )}
    </div>
  );
}

function km2(a: number): string {
  return a < 10 ? a.toFixed(1) : Math.round(a).toLocaleString();
}

/** Everything you can set, below the summary. */
export function Settings(p: PanelProps) {
  // Never empty: a zero-length list gives max={-1} and NaN minutes.
  const stops = TIME_STOPS.filter((t) => t <= p.maxMinutes);
  if (stops.length === 0) stops.push(TIME_STOPS[0]);
  const index = Math.max(0, stops.indexOf(p.minutes));
  const fill = stops.length > 1 ? (index / (stops.length - 1)) * 100 : 0;

  return (
    <div className="settings">
      <SectionLabel>Time limit</SectionLabel>
      <div className="slider-row">
        <input
          type="range"
          aria-label="Time limit"
          min={0}
          max={stops.length - 1}
          step={1}
          value={index}
          style={{ "--fill": `${fill}%` } as React.CSSProperties}
          onChange={(e) => p.onMinutes(stops[Number(e.target.value)])}
        />
        <span className="slider-value">{formatMinutes(p.minutes)}</span>
      </div>
      <div className="pills">
        {QUICK_MINUTES.filter((m) => m <= p.maxMinutes).map((m) => (
          <button
            key={m}
            type="button"
            className={`pill${p.minutes === m ? " on" : ""}`}
            aria-pressed={p.minutes === m}
            onClick={() => p.onMinutes(m)}
          >
            {m}
          </button>
        ))}
      </div>

      <SectionLabel>How you travel</SectionLabel>
      <Segmented<TravelModeId>
        label="How you travel"
        value={p.mode}
        onChange={p.onMode}
        options={(Object.keys(TRAVEL_MODES) as TravelModeId[]).map((id) => ({
          value: id,
          label: TRAVEL_MODES[id].short,
        }))}
      />

      <SectionLabel>When</SectionLabel>
      {/* Timetables don't matter when walking, so this fades but stays usable. */}
      <div className={p.mode === "walk" ? "muted" : undefined}>
        <Segmented<DirectionId>
          label="Leaving from the place or getting there"
          value={p.direction}
          onChange={p.onDirection}
          options={(Object.keys(DIRECTIONS) as DirectionId[]).map((id) => ({
            value: id,
            label: DIRECTIONS[id].short,
          }))}
        />
        <div className="gap" />
        <Segmented<TravelTypeId>
          label="When are you travelling?"
          value={p.travelType}
          onChange={p.onTravelType}
          options={(Object.keys(TRAVEL_TYPES) as TravelTypeId[]).map((id) => ({
            value: id,
            label: TRAVEL_TYPES[id].short,
          }))}
        />
        <p className="hint">
          {p.mode === "walk"
            ? "Doesn't change walking times."
            : TRAVEL_TYPES[p.travelType].hint[p.direction]}
        </p>
      </div>

      <SectionLabel>Walking pace</SectionLabel>
      <Segmented<WalkSpeedId>
        label="Walking pace"
        value={p.walkSpeed}
        onChange={p.onWalkSpeed}
        options={(Object.keys(WALK_SPEEDS) as WalkSpeedId[]).map((id) => ({
          value: id,
          label: WALK_SPEEDS[id].short,
        }))}
      />
      <p className="hint">
        {WALK_SPEEDS[p.walkSpeed].hint}
        {p.mode === "walk" ? "" : ", for the walk to and from stops"}
      </p>

      <SectionLabel>Show on the map</SectionLabel>
      <div className="chips">
        <ToggleChip on={p.showRailway} onChange={p.onShowRailway} icon={<ModeIcon name="train" />}>
          Metro and commuter train
        </ToggleChip>
        <ToggleChip on={p.showTram} onChange={p.onShowTram} icon={<ModeIcon name="tram" />}>
          Tram
        </ToggleChip>
        <ToggleChip on={p.showBus} onChange={p.onShowBus} icon={<ModeIcon name="bus" />}>
          Trunk bus
        </ToggleChip>
        <ToggleChip
          on={p.showGrocery}
          onChange={p.onShowGrocery}
          icon={<PlaceIcon name="grocery" colour={placeColour("grocery", p.theme)} />}
        >
          {PLACE_CATEGORIES.grocery.label}
        </ToggleChip>
        <ToggleChip
          on={p.showGym}
          onChange={p.onShowGym}
          icon={<PlaceIcon name="gym" colour={placeColour("gym", p.theme)} />}
        >
          {PLACE_CATEGORIES.gym.label}
        </ToggleChip>
      </div>
      {p.transitError && <p className="hint">Network data isn't available for this city.</p>}
      {(p.showGrocery || p.showGym) && (p.placesError || p.placeCounts) && (
        <p className="hint">
          {p.placesError
            ? "Places data isn't available for this city."
            : `${[
                p.showGrocery ? countPhrase(p.placeCounts!.grocery, "grocery") : null,
                p.showGym ? countPhrase(p.placeCounts!.gym, "gym") : null,
              ]
                .filter(Boolean)
                .join(" and ")} in reach`}
        </p>
      )}

      <footer className="attribution">
        Transit data:{" "}
        <a href="https://www.trafiklab.se" target="_blank" rel="noreferrer">Trafiklab</a>
        {" · "}
        <a href="https://www.hsl.fi/en/hsl/open-data" target="_blank" rel="noreferrer">HSL</a>
        {" · "}Tiles:{" "}
        <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>
        {" · "}Data ©{" "}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          OpenStreetMap
        </a>
        {" contributors"}
      </footer>
    </div>
  );
}
