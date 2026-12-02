export type WalkSpeedId = "slow" | "avg" | "fast";
export type TravelTypeId = "peak" | "nonpeak" | "weekend";
export type TravelModeId = "transit" | "walk";
/** leave: the area you can reach from the place; arrive: where you can get to it from */
export type DirectionId = "leave" | "arrive";

export interface LatLng {
  lat: number;
  lng: number;
}

/** One reachable stop from a one-to-all response. */
export interface ReachableStop {
  lat: number;
  lon: number;
  /** door-to-stop travel time in minutes */
  duration: number;
}

/** `short` names the segment button, `hint` is the line under it. */
export const WALK_SPEEDS: Record<WalkSpeedId, { short: string; hint: string; ms: number }> = {
  slow: { short: "Relaxed", hint: "About 3.6 km/h", ms: 1.0 },
  avg: { short: "Normal", hint: "About 5.0 km/h", ms: 1.4 },
  fast: { short: "Brisk", hint: "About 6.1 km/h", ms: 1.7 },
};

export const TRAVEL_TYPES: Record<
  TravelTypeId,
  { short: string; hint: Record<DirectionId, string> }
> = {
  peak: {
    short: "Rush hour",
    hint: {
      leave: "Leaving on a Tuesday at 08:00",
      arrive: "Arriving by 09:00 on a Tuesday",
    },
  },
  nonpeak: {
    short: "Afternoon",
    hint: {
      leave: "Leaving on a Tuesday at 15:00",
      arrive: "Arriving by 15:00 on a Tuesday",
    },
  },
  weekend: {
    short: "Weekend",
    hint: {
      leave: "Leaving on a Sunday at 12:00, the timetable most holidays use",
      arrive: "Arriving by 12:00 on a Sunday, the timetable most holidays use",
    },
  },
};

export const TRAVEL_MODES: Record<TravelModeId, { short: string }> = {
  transit: { short: "Transit + walk" },
  walk: { short: "Walk only" },
};

export const DIRECTIONS: Record<DirectionId, { short: string }> = {
  leave: { short: "Leaving from" },
  arrive: { short: "Getting there" },
};

/** "45 min" / "1 h" / "1 h 30 min" */
export function formatMinutes(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h} h` : `${h} h ${rest} min`;
}

/** Slider stops: 10..120 minutes in 5-minute steps. */
export const TIME_STOPS: number[] = Array.from({ length: 23 }, (_, i) => 10 + i * 5);
export const MAX_MINUTES = TIME_STOPS[TIME_STOPS.length - 1];
export const DEFAULT_MINUTES = 45;
