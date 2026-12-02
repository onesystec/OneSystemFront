import { useEffect, useState } from "react";
import { getVehicleTollPassages } from "../lib/api";
import { pairTollPasses, type TollPass } from "../lib/tolls";

/**
 * The toll stations a vehicle went through in a period (the server detects them as the reports come in), as entries and exits. Only
 * asked for when the client has the Peajes section: with `enabled` false nothing is requested and the list stays empty.
 */
export function useTollPasses(vehicleId: string | null, from: Date | null, to: Date | null, enabled: boolean): TollPass[] {
  const [passes, setPasses] = useState<TollPass[]>([]);

  useEffect(() => {
    if (!enabled || !vehicleId || !from) {
      setPasses([]);
      return;
    }
    let cancelled = false;
    getVehicleTollPassages(vehicleId, { from, ...(to ? { to } : {}) })
      .then((rows) => {
        if (!cancelled) setPasses(pairTollPasses(rows));
      })
      .catch(() => {
        if (!cancelled) setPasses([]);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId, from, to, enabled]);

  return passes;
}
