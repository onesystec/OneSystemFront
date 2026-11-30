import { createContext, useContext, useEffect } from "react";

/**
 * How a page shows a map, as the app's frame needs to know it:
 * - "fullBleed": the map fills the whole screen (Mappa). It runs up under the frame's top bar, whose buttons float over it; the
 *   things a page lays over its map start below that bar, at `var(--map-inset)` from the top.
 * - "card": the map sits in the page under the top bar (a vehicle's Storico). Only a strip of the backdrop shows above it.
 * Either way the backdrop is drawn as plain starry space instead of the Earth (whose top would show cut off by the map), and held
 * still, since next to nothing of it is seen.
 */
export type MapMode = "fullBleed" | "card";

export const MapBackdropContext = createContext<(mode: MapMode | null) => void>(() => {});

export function useMapBackdrop(mode: MapMode) {
  const setMapMode = useContext(MapBackdropContext);
  useEffect(() => {
    setMapMode(mode);
    return () => setMapMode(null);
  }, [setMapMode, mode]);
}
