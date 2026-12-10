import { useEffect, useState } from "react";
import { getVehicleSnappedRoute } from "../lib/api";
import { toSnappedRoute, type SnappedRoute } from "../lib/snappedRoute";

/**
 * The route of a vehicle between two moments drawn on the streets (the server asks Google's Roads API, which costs money past a monthly
 * allowance, so it keeps what it asked and stops at a monthly cap). Only Storico uses this, and only for the route on its map. Null while
 * it loads and whenever the server does not give one (no key, cap reached, too long a route): the map then keeps its straight lines.
 */
export function useSnappedRoute(vehicleId: string | null, from: Date | null, to: Date | null, enabled: boolean): SnappedRoute | null {
  const fromMs = from?.getTime() ?? null;
  const toMs = to?.getTime() ?? null;
  const key = enabled && vehicleId && fromMs !== null ? `${vehicleId}|${fromMs}|${toMs ?? ""}` : null;
  // What came back is kept with what it was asked for: a route of another vehicle or period is never drawn over this one's reports.
  const [answer, setAnswer] = useState<{ key: string; route: SnappedRoute | null } | null>(null);

  useEffect(() => {
    if (key === null || !vehicleId || fromMs === null) return;
    let cancelled = false;
    getVehicleSnappedRoute(vehicleId, { from: new Date(fromMs), ...(toMs !== null ? { to: new Date(toMs) } : {}) })
      .then((reply) => {
        if (!cancelled) setAnswer({ key, route: toSnappedRoute(reply) });
      })
      .catch(() => {
        if (!cancelled) setAnswer({ key, route: null });
      });
    return () => {
      cancelled = true;
    };
  }, [key, vehicleId, fromMs, toMs]);

  return answer && answer.key === key ? answer.route : null;
}
