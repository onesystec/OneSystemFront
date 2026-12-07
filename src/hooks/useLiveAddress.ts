import { useEffect, useRef, useState } from "react";
import { haversineKm } from "../lib/geo";
import { useAddress } from "./useAddress";

/** A moving vehicle reports every few seconds; its address is asked again only once it has gone this far, and not more often than this. */
const MOVED_KM = 0.15;
const AT_MOST_EVERY_MS = 20_000;

/**
 * The street address of a vehicle that may be moving: follows it without asking Google at every report, and keeps the last address
 * on screen while the next one is on its way. Mount it again (a `key`) for another vehicle.
 */
export function useLiveAddress(lat: number, lng: number, moving: boolean, language: string): string | null {
  const [point, setPoint] = useState({ lat, lng });
  const askedAt = useRef(0);

  useEffect(() => {
    const far = haversineKm(point, { lat, lng });
    // Once it stops, the address settles on where it actually stopped.
    if (far < (moving ? MOVED_KM : 0.03)) return;
    const wait = Math.max(0, askedAt.current + AT_MOST_EVERY_MS - Date.now());
    const timer = window.setTimeout(() => {
      askedAt.current = Date.now();
      setPoint({ lat, lng });
    }, wait);
    return () => window.clearTimeout(timer);
  }, [lat, lng, moving, point]);

  const address = useAddress(point.lat, point.lng, language);
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (address) setShown(address);
  }, [address]);
  return address ?? shown;
}
