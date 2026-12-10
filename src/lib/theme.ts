export type Theme = "light" | "dark";

const THEME_KEY = "onesystem.theme";

export function getStoredTheme(): Theme {
  return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
}

export function setStoredTheme(theme: Theme): void {
  localStorage.setItem(THEME_KEY, theme);
}

/** The colour themes a person can pick: how the app looks (panels, buttons, tabs), never the colours that mean something on the map. */
export type Palette = "onetrack" | "cantiere" | "bleu" | "contrasto";

export interface PaletteInfo {
  id: Palette;
  /** Translation keys of its name and of the line under it. */
  name: "palette.onetrack" | "palette.cantiere" | "palette.bleu" | "palette.contrasto";
  hint: "palette.onetrackHint" | "palette.cantiereHint" | "palette.bleuHint" | "palette.contrastoHint";
  /** Colours of its sample: the accent, the panel and the page. */
  swatch: [string, string, string];
  /** The mode it is made for: choosing it switches to this one (null: leaves the mode as it is). */
  mode: Theme | null;
  /** The wallpaper that comes with it (the person can change it after). */
  wallpaper: Wallpaper;
}

/** What is behind the app: the Earth turning in space, the theme's own drawn background, or one plain colour. */
export type Wallpaper = "tierra" | "tema" | "liso";
export const WALLPAPERS: Wallpaper[] = ["tierra", "tema", "liso"];

export const PALETTES: PaletteInfo[] = [
  { id: "onetrack", name: "palette.onetrack", hint: "palette.onetrackHint", swatch: ["#3b82f6", "#ffffff", "#f5f3ff"], mode: null, wallpaper: "tierra" },
  { id: "cantiere", name: "palette.cantiere", hint: "palette.cantiereHint", swatch: ["#FFCD11", "#3f464d", "#F4F2EA"], mode: "light", wallpaper: "tema" },
  { id: "bleu", name: "palette.bleu", hint: "palette.bleuHint", swatch: ["#2F5BEA", "#0E1630", "#060B1C"], mode: "dark", wallpaper: "tema" },
  { id: "contrasto", name: "palette.contrasto", hint: "palette.contrastoHint", swatch: ["#1a3aa8", "#ffffff", "#000000"], mode: "light", wallpaper: "liso" },
];

const PALETTE_KEY = "onesystem.palette";

export function getStoredPalette(): Palette {
  const stored = localStorage.getItem(PALETTE_KEY);
  return PALETTES.some((p) => p.id === stored) ? (stored as Palette) : "onetrack";
}

export function setStoredPalette(palette: Palette): void {
  localStorage.setItem(PALETTE_KEY, palette);
}

const WALLPAPER_KEY = "onesystem.wallpaper";

/** The saved wallpaper, or the one that comes with the saved theme. */
export function getStoredWallpaper(): Wallpaper {
  const stored = localStorage.getItem(WALLPAPER_KEY);
  if (WALLPAPERS.some((w) => w === stored)) return stored as Wallpaper;
  return PALETTES.find((p) => p.id === getStoredPalette())?.wallpaper ?? "tierra";
}

export function setStoredWallpaper(wallpaper: Wallpaper): void {
  localStorage.setItem(WALLPAPER_KEY, wallpaper);
}
