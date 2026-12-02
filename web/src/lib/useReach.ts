import { useEffect, useState } from "react";
import { oneToAll, type OneToAllResult } from "./motis";
import type { DirectionId, LatLng, ReachableStop, TravelTypeId, WalkSpeedId } from "./types";

// In-memory cache: toggling travel type or walking pace back and forth
// shouldn't refetch. Keyed by origin + parameters, capped to the most
// recent entries. Shared by both places when comparing.
const resultCache = new Map<string, OneToAllResult>();
const CACHE_MAX = 30;

export interface Reach {
  /** stops reached from this origin, null until the answer for it is in */
  stops: ReachableStop[] | null;
  /** largest travel time the routing server accepted */
  budget: number;
  loading: boolean;
  error: string | null;
}

/**
 * Fetches one-to-all for one place whenever the place or a setting changes.
 * The time slider never refetches, it re-thresholds in memory.
 *
 * While a new answer for the same place is on its way (a different period,
 * say), the previous one is kept so the map doesn't blank. A new place drops
 * it straight away: kept, the old stops would be drawn around the new pin.
 */
export function useReach(
  origin: LatLng | null,
  travelType: TravelTypeId,
  walkSpeed: WalkSpeedId,
  direction: DirectionId,
  tz: string,
  enabled: boolean,
  retryToken: number
): Reach {
  const [result, setResult] = useState<{ origin: LatLng; r: OneToAllResult } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (!origin || !enabled) {
      setLoading(false);
      return;
    }

    const key = `${origin.lat},${origin.lng}|${travelType}|${walkSpeed}|${direction}|${tz}`;
    const cached = resultCache.get(key);
    if (cached) {
      // Re-insert so the map's iteration order really is least-recent-first.
      resultCache.delete(key);
      resultCache.set(key, cached);
      setResult({ origin, r: cached });
      setLoading(false);
      return;
    }

    // Aborted by the cleanup when anything changes, including the place being
    // cleared, so a late answer never lands for a place that is gone.
    const ctrl = new AbortController();
    setLoading(true);
    oneToAll(origin, travelType, walkSpeed, direction, tz, ctrl.signal)
      .then((r) => {
        resultCache.set(key, r);
        if (resultCache.size > CACHE_MAX) {
          resultCache.delete(resultCache.keys().next().value!);
        }
        setResult({ origin, r });
        setLoading(false);
      })
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        setError(e.message ?? "Routing failed");
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [origin, travelType, walkSpeed, direction, tz, enabled, retryToken]);

  const fresh = result && result.origin === origin ? result.r : null;
  return {
    stops: fresh?.stops ?? null,
    budget: fresh?.budgetMinutes ?? 120,
    loading: enabled && !!origin && loading,
    error: enabled && origin ? error : null,
  };
}
