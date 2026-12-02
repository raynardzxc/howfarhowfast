import { useEffect, useRef, useState } from "react";
import { geocode, type GeocodeMatch } from "../lib/motis";
import { Glyph, Spinner } from "./ui";

interface Props {
  cityId: string;
  cityLabel: string;
  /** where to bias results, usually the active city's centre */
  bias: { lat: number; lng: number };
  /** name of the starting point, shown in the box when you aren't typing */
  originLabel: string | null;
  /** floating pill over the map (phone) rather than a field in the panel */
  floating?: boolean;
  /** numbered badge matching the pin on the map, when comparing */
  pin?: 1 | 2;
  /** a tap on the map moves this box's pin */
  active?: boolean;
  /** placeholder when nothing is picked (defaults to "Search for a place in …") */
  emptyHint?: string;
  /** what the × does, for its label */
  clearLabel?: string;
  /** show the × even before a place is picked (it closes the box) */
  alwaysClear?: boolean;
  onFocus?: () => void;
  onPick: (lat: number, lng: number, name: string) => void;
  onClear: () => void;
  /** without it, no "use my location" button */
  onLocate?: () => void;
}

/**
 * Place search. Doubles as the display of the current starting point: when
 * you aren't typing, the box shows its name, with buttons to clear it or use
 * your location instead.
 */
export default function SearchBox(props: Props) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<GeocodeMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setMatches([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const ctrl = new AbortController();
    const id = window.setTimeout(async () => {
      try {
        const res = await geocode(q, props.bias, ctrl.signal);
        setMatches(res.slice(0, 6));
      } catch {
        if (ctrl.signal.aborted) return;
        setMatches([]);
      }
      setSearching(false);
    }, 250);
    return () => {
      window.clearTimeout(id);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, props.cityId]);

  const pick = (m: GeocodeMatch) => {
    props.onPick(m.lat, m.lon, m.name);
    setQuery("");
    setMatches([]);
    inputRef.current?.blur();
  };

  const close = () => {
    setQuery("");
    setMatches([]);
    inputRef.current?.blur();
  };

  // The list follows what's typed rather than focus, so a click on a result
  // is never lost to the input losing focus first.
  const showList = query.trim().length >= 2 && (matches.length > 0 || searching);
  const showingPlace = !focused && !!props.originLabel;
  const typing = query.length > 0;

  return (
    <div
      className={`search${props.floating ? " floating" : ""}${props.active ? " active" : ""}`}
    >
      <div className="search-field">
        {props.pin ? (
          <span className={`pin-badge pin-${props.pin}`} aria-hidden="true">
            {props.pin}
          </span>
        ) : (
          <span className="search-icon">
            <Glyph name="search" size={19} />
          </span>
        )}
        <input
          ref={inputRef}
          type="text"
          value={query}
          aria-label={props.pin === 2 ? "Search for a second place" : "Search for a starting point"}
          placeholder={
            showingPlace
              ? props.originLabel!
              : (props.emptyHint ?? `Search for a place in ${props.cityLabel}`)
          }
          className={showingPlace ? "shows-place" : undefined}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            setFocused(true);
            props.onFocus?.();
          }}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches.length > 0) pick(matches[0]);
            if (e.key === "Escape") close();
          }}
        />
        {typing ? (
          <button
            type="button"
            className="field-btn"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            title="Clear search"
          >
            <Glyph name="close" size={18} />
          </button>
        ) : (
          <>
            {props.onLocate && (
              <button
                type="button"
                className="field-btn"
                onClick={props.onLocate}
                aria-label="Use my current location"
                title="Use my current location"
              >
                <Glyph name="locate" size={18} />
              </button>
            )}
            {(props.originLabel || props.alwaysClear) && (
              <button
                type="button"
                className="field-btn"
                onClick={props.onClear}
                aria-label={props.clearLabel ?? "Clear starting point"}
                title={props.clearLabel ?? "Clear starting point"}
              >
                <Glyph name="close" size={18} />
              </button>
            )}
          </>
        )}
      </div>
      {showList && (
        // mousedown would blur the input before the click lands; keep focus
        <ul className="matches" onMouseDown={(e) => e.preventDefault()}>
          {matches.length === 0 ? (
            <li className="matches-busy">
              <Spinner />
            </li>
          ) : (
            matches.map((m, i) => (
              // keyed by position too: different places can share a name
              <li key={`${i}-${m.name}`}>
                <button type="button" onClick={() => pick(m)}>
                  <span className="match-icon">
                    <Glyph name="pin" size={18} />
                  </span>
                  <span className="match-text">
                    <span className="match-name">{m.name}</span>
                    <span className="match-area">
                      {m.areas?.find((a) => a.default)?.name ?? ""}
                    </span>
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
