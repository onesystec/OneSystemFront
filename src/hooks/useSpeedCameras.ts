import { useEffect, useState } from "react";
import { getVehicleSpeedCameras } from "../lib/api";
import type { SpeedCameraPass } from "../lib/speedCameras";

/** The fixed speed cameras a vehicle went past in a period (the server works them out from its route). Only those, not every camera on the map. */
export function useSpeedCameras(vehicleId: string | null, from: Date | null, to: Date | null): SpeedCameraPass[] {
  const [cameras, setCameras] = useState<SpeedCameraPass[]>([]);

  useEffect(() => {
    if (!vehicleId || !from) {
      setCameras([]);
      return;
    }
    let cancelled = false;
    getVehicleSpeedCameras(vehicleId, { from, ...(to ? { to } : {}) })
      .then((rows) => {
        if (!cancelled) setCameras(rows);
      })
      .catch(() => {
        if (!cancelled) setCameras([]);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId, from, to]);

  return cameras;
}
