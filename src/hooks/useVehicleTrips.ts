import { useEffect, useState } from "react";
import { getVehicleTripsAndTotals } from "../lib/api";
import type { Trip, TripTotals } from "../lib/types";

/** The trips of a vehicle in a period (oldest first); empty while loading, and when the server cannot say. */
export function useVehicleTrips(vehicleId: string | null, from: Date | null, to: Date | null = null, enabled = true): Trip[] {
  return useVehicleTripsState(vehicleId, from, to, enabled).trips;
}

/**
 * The same, saying whether the answer is still awaited (a screen that is only the list must not claim there are no trips before it
 * knows) and what the period adds up to: null while loading and when the server cannot say.
 */
export function useVehicleTripsState(vehicleId: string | null, from: Date | null, to: Date | null = null, enabled = true): { trips: Trip[]; totals: TripTotals | null; loading: boolean } {
  const [{ trips, totals }, setAnswer] = useState<{ trips: Trip[]; totals: TripTotals | null }>({ trips: [], totals: null });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!enabled || !vehicleId || !from) {
      setAnswer({ trips: [], totals: null });
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getVehicleTripsAndTotals(vehicleId, { from, ...(to ? { to } : {}) })
      .then((answer) => {
        if (cancelled) return;
        // A server from before the totals: they are the list's own sum.
        const sum = (value: (trip: Trip) => number) => answer.trips.reduce((total, trip) => total + value(trip), 0);
        setAnswer({ trips: answer.trips, totals: answer.totals ?? { trips: answer.trips.length, distanceKm: sum((trip) => trip.distanceKm), durationS: sum((trip) => trip.durationS) } });
      })
      .catch(() => {
        if (!cancelled) setAnswer({ trips: [], totals: null });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId, from, to, enabled]);

  return { trips, totals, loading };
}
