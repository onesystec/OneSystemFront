export type Theme = "light" | "dark";

const THEME_KEY = "onesystem.theme";

export function getStoredTheme(): Theme {
  return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
}

export function setStoredTheme(theme: Theme): void {
  localStorage.setItem(THEME_KEY, theme);
}

/**
 * The looks a person can pick. "onesystec" is the app's own: frosted glass over the Earth turning in space (a light and a dark one, exclusive
 * to OneSystec). The rest are simple, flat themes without glass or planet, like a map app (see themes.css).
 */
export type Palette = "onesystec" | "blu" | "cantiere" | "giallo" | "verde" | "viola" | "arancio";

/** Keys of the translations: palette.<key> and palette.<key>Hint. */
export type ThemeKey =
  | "onesystecLight"
  | "onesystecDark"
  | "bluLight"
  | "bluDark"
  | "cantiereLight"
  | "cantiereDark"
  | "giallo"
  | "verde"
  | "viola"
  | "arancio";

export interface ThemeEntry {
  id: ThemeKey;
  palette: Palette;
  mode: Theme;
  /** Colours of its sample: the accent, the panel and the page. */
  swatch: [string, string, string];
  /** The theme the moon button switches to (its day or night twin); none when it has no twin. */
  pair?: ThemeKey;
}

export const THEMES: ThemeEntry[] = [
  { id: "onesystecLight", palette: "onesystec", mode: "light", swatch: ["#3b82f6", "#ffffff", "#eef0f8"], pair: "onesystecDark" },
  { id: "onesystecDark", palette: "onesystec", mode: "dark", swatch: ["#3b82f6", "#111729", "#05070f"], pair: "onesystecLight" },
  { id: "bluLight", palette: "blu", mode: "light", swatch: ["#2563EB", "#FFFFFF", "#F8FAFC"], pair: "bluDark" },
  { id: "bluDark", palette: "blu", mode: "dark", swatch: ["#3B82F6", "#1F2937", "#0B1220"], pair: "bluLight" },
  { id: "cantiereLight", palette: "cantiere", mode: "light", swatch: ["#FFCD11", "#FFFFFF", "#E4E4E1"], pair: "cantiereDark" },
  { id: "cantiereDark", palette: "cantiere", mode: "dark", swatch: ["#FFCD11", "#1F1F1F", "#121212"], pair: "cantiereLight" },
  { id: "giallo", palette: "giallo", mode: "dark", swatch: ["#FACC15", "#1F2937", "#000000"] },
  { id: "verde", palette: "verde", mode: "light", swatch: ["#16A34A", "#DCFCE7", "#F0FDF4"] },
  { id: "viola", palette: "viola", mode: "dark", swatch: ["#8B5CF6", "#1E1B4B", "#0F0F1A"] },
  { id: "arancio", palette: "arancio", mode: "dark", swatch: ["#F97316", "#292524", "#1F1B16"] },
];

export const themeById = (id: string | null): ThemeEntry | undefined => THEMES.find((t) => t.id === id);

const THEME_ID_KEY = "onesystem.themeId";

/** The saved theme; without one, what the person had before there were several (the light or dark mode, the early colour themes). */
export function getStoredThemeEntry(): ThemeEntry {
  const saved = themeById(localStorage.getItem(THEME_ID_KEY));
  if (saved) return saved;
  const dark = getStoredTheme() === "dark";
  const old = localStorage.getItem("onesystem.palette");
  const id: ThemeKey =
    old === "cantiere" ? (dark ? "cantiereDark" : "cantiereLight") : old === "bleu" ? "bluDark" : old === "contrasto" ? "giallo" : dark ? "onesystecDark" : "onesystecLight";
  return themeById(id) ?? THEMES[0]!;
}

export function setStoredThemeEntry(entry: ThemeEntry): void {
  localStorage.setItem(THEME_ID_KEY, entry.id);
  setStoredTheme(entry.mode);
}
