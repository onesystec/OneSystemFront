import type { Position } from "./types";

/** One time a route went through a toll station. They come in pairs: the first is the entry, the second the exit, and so on. */
export interface TollPass {
  /** Station name, empty when the map data has none. */
  name: string;
  lat: number;
  lng: number;
  /** The report nearest to the station. */
  ts: string;
  kind: "entry" | "exit";
  /** Which toll it belongs to: an entry and its exit share the number (1, 1, 2, 2…). */
  toll: number;
  /**
   * The entry and the exit of this toll are the same station: not a trip anyone pays for, but most likely a station crossed twice
   * (or one missed in between, which turns every later entry into an exit). It is shown, but not counted.
   */
  doubtful: boolean;
}

/** How close the route must pass to a station (m): the lanes sit on the carriageway, but a report is every few seconds. */
const NEAR_M = 60;
/** Reports further apart than this (km) are a gap in the data (device off, no signal), not a drive: no station is credited across it. */
const MAX_GAP_KM = 5;
/** A stretch of the route that touches a station, then leaves and touches it again this many reports later, is a second pass. */
const SAME_PASS_REPORTS = 4;

const M_PER_DEG = 111320;

/**
 * The toll stations a route went through, in order, each marked as entry or exit alternately (a toll is two stations: where the
 * vehicle took the ticket and where it paid). Reports are every few seconds, so what is measured is the distance from each station to
 * the straight stretch between two reports, not to the reports themselves. `positions` go from the oldest to the newest.
 */
export function findTollPasses(positions: readonly Position[], stations: ReadonlyArray<readonly [number, number, string]>): TollPass[] {
  const hits: Array<{ station: number; at: number; ts: string }> = [];
  const lastHit = new Map<number, number>();
  let prev: Position | null = null;
  for (let at = 0; at < positions.length; at++) {
    const p = positions[at]!;
    if (!(p.lat || p.lng)) continue;
    const a = prev;
    prev = p;
    if (!a) continue;
    const minLat = Math.min(a.lat, p.lat) - 0.001;
    const maxLat = Math.max(a.lat, p.lat) + 0.001;
    const minLng = Math.min(a.lng, p.lng) - 0.0015;
    const maxLng = Math.max(a.lng, p.lng) + 0.0015;
    const cos = Math.cos((a.lat * Math.PI) / 180);
    const dx = (p.lng - a.lng) * M_PER_DEG * cos;
    const dy = (p.lat - a.lat) * M_PER_DEG;
    if (Math.hypot(dx, dy) > MAX_GAP_KM * 1000) continue;
    const len2 = dx * dx + dy * dy;
    for (let s = 0; s < stations.length; s++) {
      const [lat, lng] = stations[s]!;
      if (lat < minLat || lat > maxLat || lng < minLng || lng > maxLng) continue;
      const sx = (lng - a.lng) * M_PER_DEG * cos;
      const sy = (lat - a.lat) * M_PER_DEG;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (sx * dx + sy * dy) / len2));
      if (Math.hypot(sx - t * dx, sy - t * dy) > NEAR_M) continue;
      const before = lastHit.get(s);
      lastHit.set(s, at);
      if (before !== undefined && at - before <= SAME_PASS_REPORTS) continue;
      hits.push({ station: s, at, ts: (t < 0.5 ? a : p).ts });
    }
  }
  hits.sort((x, y) => x.at - y.at);
  return hits.map((h, k) => {
    const [lat, lng, name] = stations[h.station]!;
    const mate = hits[k % 2 === 0 ? k + 1 : k - 1];
    return { name, lat, lng, ts: h.ts, kind: k % 2 === 0 ? "entry" : "exit", toll: Math.floor(k / 2) + 1, doubtful: mate?.station === h.station };
  });
}
