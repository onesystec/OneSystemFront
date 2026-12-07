import { useEffect, useState } from "react";
import { getVehicleTrips } from "../lib/api";
import type { Trip } from "../lib/types";

/** The trips of a vehicle in a period (oldest first); empty while loading, and when the server cannot say. */
export function useVehicleTrips(vehicleId: string | null, from: Date | null, to: Date | null = null, enabled = true): Trip[] {
  return useVehicleTripsState(vehicleId, from, to, enabled).trips;
}

/** The same, saying whether the answer is still awaited: a screen that is only the list must not claim there are no trips before it knows. */
export function useVehicleTripsState(vehicleId: string | null, from: Date | null, to: Date | null = null, enabled = true): { trips: Trip[]; loading: boolean } {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!enabled || !vehicleId || !from) {
      setTrips([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getVehicleTrips(vehicleId, { from, ...(to ? { to } : {}) })
      .then((rows) => {
        if (!cancelled) setTrips(rows);
      })
      .catch(() => {
        if (!cancelled) setTrips([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId, from, to, enabled]);

  return { trips, loading };
}
