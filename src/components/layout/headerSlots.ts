import { createContext, useContext, useEffect, useState } from "react";

/**
 * Two places in the frame's top bar that a page can put its own controls into (a vehicle's Storico puts its way back and its dates there,
 * so the map under the bar has the whole height of the page). `left` sits before the company chip, `right` before the theme button.
 * Both are null until the bar is on screen; a page that finds them null keeps its controls in the page.
 */
export interface HeaderSlots {
  left: HTMLElement | null;
  right: HTMLElement | null;
}

export const HeaderSlotsContext = createContext<HeaderSlots>({ left: null, right: null });

export function useHeaderSlots(): HeaderSlots {
  return useContext(HeaderSlotsContext);
}

/** Wide enough for the top bar to hold a page's controls beside the company chip and the buttons (narrower, they would overlap). */
export function useRoomyBar(): boolean {
  const query = "(min-width: 1280px)";
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return matches;
}
