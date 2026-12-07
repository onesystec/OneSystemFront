import { useEffect, useState } from "react";
import { getIncidentsBetween } from "../lib/api";
import type { Incident } from "../lib/drivingBehavior";
import type { Trip } from "../lib/types";

const NONE: Incident[] = [];

/** The events of a trip, asked when the trip is opened. `loading` while they come; empty (and `failed`) when the server cannot say. */
export function useTripIncidents(vehicleId: string | null, trip: Trip | null): { incidents: Incident[]; loading: boolean; failed: boolean } {
  const [state, setState] = useState<{ incidents: Incident[]; loading: boolean; failed: boolean }>({ incidents: NONE, loading: false, failed: false });
  const from = trip?.startedAt ?? null;
  const to = trip?.endedAt ?? null;

  useEffect(() => {
    if (!vehicleId || !from || !to) {
      setState({ incidents: NONE, loading: false, failed: false });
      return;
    }
    let cancelled = false;
    setState({ incidents: NONE, loading: true, failed: false });
    getIncidentsBetween(vehicleId, from, to)
      .then((incidents) => {
        if (!cancelled) setState({ incidents, loading: false, failed: false });
      })
      .catch(() => {
        if (!cancelled) setState({ incidents: NONE, loading: false, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId, from, to]);

  return state;
}
