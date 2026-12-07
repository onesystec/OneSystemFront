import { useEffect, useState } from "react";
import { getVehicleTrips } from "../lib/api";
import type { Trip } from "../lib/types";

/** The trips of a vehicle in a period (oldest first); empty while loading, and when the server cannot say. */
export function useVehicleTrips(vehicleId: string | null, from: Date | null, to: Date | null = null, enabled = true): Trip[] {
  const [trips, setTrips] = useState<Trip[]>([]);

  useEffect(() => {
    if (!enabled || !vehicleId || !from) {
      setTrips([]);
      return;
    }
    let cancelled = false;
    getVehicleTrips(vehicleId, { from, ...(to ? { to } : {}) })
      .then((rows) => {
        if (!cancelled) setTrips(rows);
      })
      .catch(() => {
        if (!cancelled) setTrips([]);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId, from, to, enabled]);

  return trips;
}
