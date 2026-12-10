import { useEffect, useState } from "react";
import { getVehicleSnappedRoute } from "../lib/api";
import { toSnappedRoute, type SnappedRoute } from "../lib/snappedRoute";

export interface SnapRange {
  from: Date;
  /** Null: until now. */
  to: Date | null;
}

/** Ranges asked at once: the server asks Google for each, and a week is seven of them. */
const CONCURRENCY = 3;

/**
 * The route of a vehicle drawn on the streets, one answer per range (a day, or a trip): the server asks Google's Roads API, which costs
 * money past a monthly allowance, so it keeps what it asked (a past day is paid for once) and stops at a monthly cap. Only Storico uses
 * this, and only for the route on its map. Null while they load; an entry is null where the server gives no route (no key, cap reached,
 * too long): the map then keeps its straight lines there.
 */
export function useSnappedRoutes(vehicleId: string | null, ranges: SnapRange[], enabled: boolean): Array<SnappedRoute | null> | null {
  const key = enabled && vehicleId && ranges.length > 0 ? `${vehicleId}|${ranges.map((r) => `${r.from.getTime()}-${r.to?.getTime() ?? ""}`).join(",")}` : null;
  // What came back is kept with what it was asked for: a route of another vehicle or period is never drawn over this one's reports.
  const [answer, setAnswer] = useState<{ key: string; routes: Array<SnappedRoute | null> } | null>(null);

  useEffect(() => {
    if (key === null || !vehicleId) return;
    let cancelled = false;
    const routes: Array<SnappedRoute | null> = ranges.map(() => null);
    let next = 0;
    const worker = async () => {
      while (!cancelled && next < ranges.length) {
        const i = next++;
        const range = ranges[i]!;
        try {
          const reply = await getVehicleSnappedRoute(vehicleId, { from: range.from, ...(range.to ? { to: range.to } : {}) });
          routes[i] = toSnappedRoute(reply);
        } catch {
          routes[i] = null;
        }
      }
    };
    void Promise.all(Array.from({ length: Math.min(CONCURRENCY, ranges.length) }, worker)).then(() => {
      if (!cancelled) setAnswer({ key, routes });
    });
    return () => {
      cancelled = true;
    };
    // The ranges are named by the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, vehicleId]);

  return answer && answer.key === key ? answer.routes : null;
}
