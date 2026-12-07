import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { useEffect, useState } from "react";

/**
 * The street address of a place, asked of Google's geocoder when it is first needed and remembered (in memory and in this browser) so a
 * place is asked once. One request at a time with a short pause, so a long list does not trip the quota. When Google refuses the geocoder
 * for this key (its Geocoding API is not enabled), nothing is asked again and the address stays null: the screen shows the place without it.
 */
const CACHE_KEY = "onesystem.addresses.v1";
const CACHE_MAX = 800;
const PAUSE_MS = 120;

const memory = new Map<string, string>();
let loaded = false;
let unavailable = false;
const waiting = new Map<string, Array<(address: string | null) => void>>();
const queue: Array<{ key: string; lat: number; lng: number; language: string }> = [];
let running = false;

const keyOf = (lat: number, lng: number) => `${lat.toFixed(4)},${lng.toFixed(4)}`;

function load() {
  if (loaded) return;
  loaded = true;
  try {
    const stored = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}") as Record<string, string>;
    for (const [key, address] of Object.entries(stored)) memory.set(key, address);
  } catch {
    // an unreadable cache is just an empty one
  }
}

function save() {
  try {
    const entries = [...memory].slice(-CACHE_MAX);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // not remembered across visits, that is all
  }
}

/** "Via Rinaldo Piaggio 12, Segrate" out of Google's components; the full address when they do not say. */
export function shortAddress(result: google.maps.GeocoderResult): string {
  const part = (type: string) => result.address_components.find((c) => c.types.includes(type))?.long_name;
  const street = part("route");
  const number = part("street_number");
  const place = part("locality") ?? part("postal_town") ?? part("administrative_area_level_3");
  if (!street) return result.formatted_address;
  return `${street}${number ? ` ${number}` : ""}${place ? `, ${place}` : ""}`;
}

function settle(key: string, address: string | null) {
  for (const done of waiting.get(key) ?? []) done(address);
  waiting.delete(key);
}

async function drain(geocoder: google.maps.Geocoder) {
  if (running) return;
  running = true;
  while (queue.length > 0) {
    const next = queue.shift()!;
    if (unavailable) {
      settle(next.key, null);
      continue;
    }
    try {
      const { results } = await geocoder.geocode({ location: { lat: next.lat, lng: next.lng }, language: next.language });
      const address = results[0] ? shortAddress(results[0]) : null;
      if (address) {
        memory.set(next.key, address);
        save();
      }
      settle(next.key, address);
    } catch (err) {
      // REQUEST_DENIED: the Geocoding API is not enabled for this key; asking again would only fail again.
      if ((err as { code?: string }).code === "REQUEST_DENIED") unavailable = true;
      settle(next.key, null);
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
  running = false;
}

/** The address of a place, or null while it is being asked, when it cannot be told, or without a place. Needs the Maps provider above it. */
export function useAddress(lat: number | null, lng: number | null, language = "it"): string | null {
  const geocoding = useMapsLibrary("geocoding");
  const [address, setAddress] = useState<string | null>(null);

  useEffect(() => {
    load();
    if (lat === null || lng === null) {
      setAddress(null);
      return;
    }
    const key = keyOf(lat, lng);
    const known = memory.get(key);
    if (known) {
      setAddress(known);
      return;
    }
    setAddress(null);
    if (!geocoding || unavailable) return;
    let cancelled = false;
    const done = (value: string | null) => {
      if (!cancelled) setAddress(value);
    };
    waiting.set(key, [...(waiting.get(key) ?? []), done]);
    if (!queue.some((q) => q.key === key)) queue.push({ key, lat, lng, language });
    void drain(new geocoding.Geocoder());
    return () => {
      cancelled = true;
    };
  }, [geocoding, lat, lng, language]);

  return address;
}
