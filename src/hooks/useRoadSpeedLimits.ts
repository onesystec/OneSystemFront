import { useEffect, useState } from "react";
import { getRoadSpeedLimits } from "../lib/api";
import type { Position } from "../lib/types";

/** Below this speed (km/h) the GPS heading is noise, so it is not sent. */
const MIN_HEADING_SPEED_KMH = 5;

/**
 * The speed limit of the road under each report of a route (null where the road has no limit noted), in the order of `positions`.
 * Null itself while it loads, and when it cannot be had (the caller then judges by one limit for all of it).
 */
export function useRoadSpeedLimits(positions: readonly Position[]): Array<number | null> | null {
  const [limits, setLimits] = useState<Array<number | null> | null>(null);

  useEffect(() => {
    setLimits(null);
    if (positions.length < 2) return;
    let cancelled = false;
    getRoadSpeedLimits(positions.map((p) => [p.lat, p.lng, p.speed >= MIN_HEADING_SPEED_KMH ? p.angle : null] as const))
      .then((result) => {
        if (!cancelled && result.length === positions.length) setLimits(result);
      })
      .catch(() => {
        if (!cancelled) setLimits(null);
      });
    return () => {
      cancelled = true;
    };
  }, [positions]);

  return limits;
}
