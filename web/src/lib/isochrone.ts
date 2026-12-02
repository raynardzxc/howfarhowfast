import { contours } from "d3-contour";
import type { LatLng, ReachableStop } from "./types";

/**
 * Reachable-area computation, in two steps.
 *
 * 1. buildTimeField, once per routing response: rasterise the walk out from the
 *    origin and from every reachable stop onto a fine grid, keeping for each
 *    cell the shortest door-to-door time in minutes. Two places share one
 *    grid, and each cell keeps the longer of their two times.
 * 2. isochroneAt, on every slider step: contour that field at the band edges
 *    (e.g. 15, 30 and 45 min). Contouring an existing field is cheap, so the
 *    slider stays smooth even with several bands.
 *
 * Egress/access walking uses crow-fly distance scaled by a detour factor to
 * approximate street-network distance.
 */

const CELL_M = 150; // grid resolution
const DETOUR_FACTOR = 0.75; // crow-fly -> street network approximation
const EGRESS_CAP_MIN = 30; // max walking time from a stop (sanity cap)
const M_PER_DEG_LAT = 111_320;

export interface TimeField {
  rows: number;
  cols: number;
  maxLat: number;
  minLng: number;
  cellLat: number;
  cellLng: number;
  /**
   * minutes to reach each cell, row 0 = north; Infinity = out of reach. With
   * two places this is the longer of the two trips, so a cell is within a time
   * limit only when it is within it from both.
   */
  time: Float32Array;
  /** the shorter of the trips; the same array as `time` for one place */
  nearest: Float32Array;
  /** how many places the field was built from */
  places: number;
  stops: ReachableStop[];
}

/** One starting point and the stops it reaches. */
export interface FieldPlace {
  origin: LatLng;
  stops: ReachableStop[];
}

/**
 * Builds the time field for one place, or for two on one shared grid so the
 * two can be compared cell by cell.
 */
export function buildTimeField(
  places: FieldPlace[],
  budgetMin: number,
  walkSpeedMs: number
): TimeField {
  const refLat = places[0].origin.lat;
  const mPerDegLng = M_PER_DEG_LAT * Math.cos((refLat * Math.PI) / 180);
  // metres walked per minute, after the detour factor
  const mPerMin = walkSpeedMs * 60 * DETOUR_FACTOR;

  // Coverage sources per place: [lat, lng, start minutes, radius in metres]
  const perPlace = places.map(({ origin, stops }) => {
    const sources: [number, number, number, number][] = [
      [origin.lat, origin.lng, 0, budgetMin * mPerMin],
    ];
    for (const s of stops) {
      if (s.duration >= budgetMin) continue;
      const r = Math.min(budgetMin - s.duration, EGRESS_CAP_MIN) * mPerMin;
      if (r > CELL_M / 2) sources.push([s.lat, s.lon, s.duration, r]);
    }
    return sources;
  });

  // Grid bbox = coverage extent of every place + one-cell padding.
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const sources of perPlace) {
    for (const [lat, lng, , r] of sources) {
      const dLat = r / M_PER_DEG_LAT;
      const dLng = r / mPerDegLng;
      minLat = Math.min(minLat, lat - dLat);
      maxLat = Math.max(maxLat, lat + dLat);
      minLng = Math.min(minLng, lng - dLng);
      maxLng = Math.max(maxLng, lng + dLng);
    }
  }
  const cellLat = CELL_M / M_PER_DEG_LAT;
  const cellLng = CELL_M / mPerDegLng;
  minLat -= cellLat; maxLat += cellLat; minLng -= cellLng; maxLng += cellLng;

  const rows = Math.max(2, Math.ceil((maxLat - minLat) / cellLat));
  const cols = Math.max(2, Math.ceil((maxLng - minLng) / cellLng));

  // Each source is a disk; inside it, time grows with distance from its centre.
  const minPerCell = CELL_M / mPerMin;
  const rasterise = (sources: [number, number, number, number][]): Float32Array => {
    const time = new Float32Array(rows * cols).fill(Infinity);
    for (const [lat, lng, t0, r] of sources) {
      const rCells = r / CELL_M;
      const centerRow = (maxLat - lat) / cellLat;
      const centerCol = (lng - minLng) / cellLng;
      const r2 = rCells * rCells;
      const rowLo = Math.max(0, Math.floor(centerRow - rCells));
      const rowHi = Math.min(rows - 1, Math.ceil(centerRow + rCells));
      for (let row = rowLo; row <= rowHi; row++) {
        const dy = row - centerRow;
        const span2 = r2 - dy * dy;
        if (span2 < 0) continue;
        const span = Math.sqrt(span2);
        const colLo = Math.max(0, Math.floor(centerCol - span));
        const colHi = Math.min(cols - 1, Math.ceil(centerCol + span));
        const base = row * cols;
        for (let col = colLo; col <= colHi; col++) {
          const dx = col - centerCol;
          const d2 = dx * dx + dy * dy;
          if (d2 > r2) continue;
          const t = t0 + Math.sqrt(d2) * minPerCell;
          if (t < time[base + col]) time[base + col] = t;
        }
      }
    }
    return time;
  };

  const fields = perPlace.map(rasterise);
  let time = fields[0];
  let nearest = fields[0];
  if (fields.length > 1) {
    time = new Float32Array(rows * cols);
    nearest = new Float32Array(rows * cols);
    for (let k = 0; k < time.length; k++) {
      let hi = fields[0][k], lo = hi;
      for (let f = 1; f < fields.length; f++) {
        const t = fields[f][k];
        if (t > hi) hi = t;
        if (t < lo) lo = t;
      }
      time[k] = hi;
      nearest[k] = lo;
    }
  }

  return {
    rows,
    cols,
    maxLat,
    minLng,
    cellLat,
    cellLng,
    time,
    nearest,
    places: places.length,
    // Stop counts only mean something for a single place.
    stops: places.length === 1 ? places[0].stops : [],
  };
}

/**
 * Band edges for a time limit: 15-minute bands up to an hour, 30-minute bands
 * beyond that, never more than four, and no sliver of a last band.
 * 45 -> [15, 30, 45], 120 -> [30, 60, 90, 120], 50 -> [15, 30, 50].
 */
export function bandEdges(minutes: number): number[] {
  const step = minutes <= 60 ? 15 : 30;
  const edges: number[] = [];
  for (let e = step; e < minutes; e += step) edges.push(e);
  if (edges.length && minutes - edges[edges.length - 1] < step / 2) edges.pop();
  edges.push(minutes);
  return edges.slice(-4);
}

/**
 * Which of the four palette colours each band gets, closest first. The
 * closest band always takes the strongest colour and, with two or more bands,
 * the farthest takes the faintest, so the ends of the scale read the same
 * whatever the time limit.
 */
export function bandRanks(n: number): number[] {
  return [[1], [0, 3], [0, 2, 3], [0, 1, 2, 3]][Math.min(4, Math.max(1, n)) - 1];
}

export interface IsochroneResult {
  /**
   * One feature per band, closest first. The bands don't overlap (each is a
   * ring around the one inside it), so each can have its own colour. Each
   * carries `rank`, its palette index from bandRanks. A feature with
   * `edge: true` is the outline of the whole area, for the soft border. When
   * comparing two places, one with `only: true` covers where just one of them
   * is within the time limit.
   */
  geojson: GeoJSON.FeatureCollection<GeoJSON.MultiPolygon>;
  edges: number[];
  reachableStopCount: number;
  /** approximate reachable area in square kilometres */
  areaKm2: number;
  /** false when two places are compared and nowhere is within reach of both */
  overlap: boolean;
  /**
   * Is a point inside the reachable area? A grid lookup in the same field the
   * shape was contoured from, so classifying a few thousand points costs
   * nothing. Contouring smooths the outline a little, so a point within half a
   * cell of the edge can fall on the other side of it; at a 150 m grid that is
   * well inside the accuracy of the estimate as a whole.
   */
  contains: (lat: number, lng: number) => boolean;
}

export function isochroneAt(field: TimeField, minutes: number): IsochroneResult {
  const { rows, cols, time, nearest, maxLat, minLng, cellLat, cellLng } = field;
  const comparing = field.places > 1;
  const edges = bandEdges(minutes);

  // Only contour the part of the grid that is actually within reach, from
  // either place when comparing, so the "only one place" wash fits too.
  // onCells counts the shaded area itself: within reach of every place.
  let rLo = rows, rHi = -1, cLo = cols, cHi = -1, onCells = 0;
  for (let row = 0; row < rows; row++) {
    const base = row * cols;
    for (let col = 0; col < cols; col++) {
      if (nearest[base + col] <= minutes) {
        if (time[base + col] <= minutes) onCells++;
        if (row < rLo) rLo = row;
        if (row > rHi) rHi = row;
        if (col < cLo) cLo = col;
        if (col > cHi) cHi = col;
      }
    }
  }

  let reachableStopCount = 0;
  for (const s of field.stops) if (s.duration < minutes) reachableStopCount++;

  const contains = (lat: number, lng: number): boolean => {
    const row = Math.floor((maxLat - lat) / cellLat);
    const col = Math.floor((lng - minLng) / cellLng);
    if (row < 0 || row >= rows || col < 0 || col >= cols) return false;
    return time[row * cols + col] <= minutes;
  };

  const empty: IsochroneResult = {
    geojson: { type: "FeatureCollection", features: [] },
    edges,
    reachableStopCount,
    areaKm2: 0,
    overlap: onCells > 0,
    contains,
  };
  if (rHi < 0) return empty;

  // One cell of margin so every outline closes inside the crop.
  rLo = Math.max(0, rLo - 1); rHi = Math.min(rows - 1, rHi + 1);
  cLo = Math.max(0, cLo - 1); cHi = Math.min(cols - 1, cHi + 1);
  const w = cHi - cLo + 1;
  const h = rHi - rLo + 1;

  // Each band is contoured on its own field, positive inside the band and
  // negative outside: min(time - lower edge, upper edge - time). d3-contour
  // draws regions at or above 0. Two neighbouring bands then interpolate their
  // shared border from the same two cells to the same point, so they meet
  // exactly, with no gap and no overlap. Cells out of reach get a time a
  // little past the last edge, which keeps the outline close to the last
  // reached cell.
  const outside = minutes + 15;
  const crop = new Float64Array(w * h);
  const cropNear = comparing ? new Float64Array(w * h) : crop;
  for (let r = 0; r < h; r++) {
    const src = (rLo + r) * cols + cLo;
    for (let c = 0; c < w; c++) {
      const t = time[src + c];
      crop[r * w + c] = t === Infinity ? outside : t;
      if (comparing) {
        const n = nearest[src + c];
        cropNear[r * w + c] = n === Infinity ? outside : n;
      }
    }
  }
  const values = new Float64Array(w * h);
  const generator = contours().size([w, h]).smooth(true).thresholds([0]);
  const ranks = bandRanks(edges.length);
  const west = minLng + cLo * cellLng;
  const north = maxLat - rLo * cellLat;

  const toLngLat = (mp: { coordinates: number[][][][] }) =>
    mp.coordinates.map((poly) =>
      poly.map((ring) => ring.map(([x, y]) => [west + x * cellLng, north - y * cellLat]))
    );
  // Passed straight in: d3-contour only reads .length and indexes.
  const shapeOf = () => toLngLat(generator(values as unknown as number[])[0]);

  const features: GeoJSON.Feature<GeoJSON.MultiPolygon>[] = [];

  // Where only one of two places is within the limit: the nearer trip fits,
  // the longer one doesn't. Its inner border is the outer border of the bands,
  // worked out from the same cells, so the two meet without a seam.
  if (comparing) {
    for (let k = 0; k < crop.length; k++) {
      values[k] = Math.min(minutes - cropNear[k], crop[k] - minutes);
    }
    features.push({
      type: "Feature",
      properties: { only: true, edge: false },
      geometry: { type: "MultiPolygon", coordinates: shapeOf() },
    });
  }

  // Bands, closest first, plus one outline of the whole area (`edge`) for the
  // soft border, which must not trace the borders between bands.
  if (onCells > 0) {
    for (let i = 0; i <= edges.length; i++) {
      const edge = i === edges.length;
      const lo = i === 0 || edge ? -Infinity : edges[i - 1];
      const hi = edge ? minutes : edges[i];
      for (let k = 0; k < crop.length; k++) {
        const t = crop[k];
        values[k] = Math.min(t - lo, hi - t);
      }
      features.push({
        type: "Feature",
        properties: edge ? { edge: true } : { rank: ranks[i], edge: false },
        geometry: { type: "MultiPolygon", coordinates: shapeOf() },
      });
    }
  }

  return {
    ...empty,
    geojson: { type: "FeatureCollection", features },
    areaKm2: (onCells * CELL_M * CELL_M) / 1_000_000,
  };
}
