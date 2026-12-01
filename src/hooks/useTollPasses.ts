import { useEffect, useState } from "react";
import { findTollPasses, type TollPass } from "../lib/tolls";
import type { Position } from "../lib/types";

/** The toll stations a route went through (see findTollPasses). The station list loads on its own the first time a route is shown. */
export function useTollPasses(positions: readonly Position[]): TollPass[] {
  const [passes, setPasses] = useState<TollPass[]>([]);

  useEffect(() => {
    if (positions.length < 2) {
      setPasses([]);
      return;
    }
    let cancelled = false;
    import("../lib/tollStations")
      .then(({ TOLL_STATIONS }) => {
        if (!cancelled) setPasses(findTollPasses(positions, TOLL_STATIONS));
      })
      .catch(() => {
        if (!cancelled) setPasses([]);
      });
    return () => {
      cancelled = true;
    };
  }, [positions]);

  return passes;
}
