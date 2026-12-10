import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { getStoredThemeEntry, setStoredTheme, setStoredThemeEntry, themeById, THEMES, type Palette, type Theme, type ThemeEntry, type ThemeKey } from "../lib/theme";
import { EN_GMNL, modoDeMensaje } from "../lib/gmnl";

interface ThemeContextValue {
  /** The mode (light or dark) of the theme in use: it drives the dark: styles and the map's own style. */
  theme: Theme;
  /** Switches to the day or night twin of the theme in use; does nothing when it has none (see canToggleTheme). */
  toggleTheme: () => void;
  canToggleTheme: boolean;
  palette: Palette;
  themeId: ThemeKey;
  setThemeId: (id: ThemeKey) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const ONESYSTEC = { light: THEMES[0]!, dark: THEMES[1]! };

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Inside GMNL the app keeps OneSystec's own look and GMNL decides the mode.
  const [entry, setEntry] = useState<ThemeEntry>(() => {
    const stored = getStoredThemeEntry();
    return EN_GMNL ? ONESYSTEC[stored.mode] : stored;
  });
  const theme = entry.mode;

  // Toggling a class on <html> (rather than wrapping the tree in a conditional
  // className) means every dark: utility anywhere in the app reacts to one
  // source of truth, including things mounted outside React's own tree (e.g.
  // browser-native form controls, portaled dialogs).
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // The look is two attributes of <html> that themes.css reads: data-palette (which one) and data-flat (every simple theme: no glass, no planet).
  // OneSystec's own look has neither.
  useEffect(() => {
    const root = document.documentElement;
    if (entry.palette === "onesystec") {
      root.removeAttribute("data-palette");
      root.removeAttribute("data-flat");
    } else {
      root.setAttribute("data-palette", entry.palette);
      root.setAttribute("data-flat", "");
    }
  }, [entry.palette]);

  // Android: the strip behind the status bar is painted by the page (the theme's page colour; the Earth's space in OneSystec's two), so its icons
  // are dark only over a light page: the simple light themes. Everywhere else they are light.
  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    const lightPage = entry.palette !== "onesystec" && entry.mode === "light";
    SystemBars.setStyle({ style: lightPage ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => {});
  }, [entry.palette, entry.mode]);

  // Dentro de GMNL el modo lo decide GMNL: cuando se cambia allí, aquí también.
  useEffect(() => {
    if (!EN_GMNL) return;
    const alRecibir = (e: MessageEvent) => {
      const m = modoDeMensaje(e);
      if (!m) return;
      setStoredTheme(m);
      setEntry(ONESYSTEC[m]);
    };
    window.addEventListener("message", alRecibir);
    return () => window.removeEventListener("message", alRecibir);
  }, []);

  const setThemeId = useCallback((id: ThemeKey) => {
    const next = themeById(id);
    if (!next) return;
    setStoredThemeEntry(next);
    setEntry(next);
  }, []);

  const pair = entry.pair;
  const toggleTheme = useCallback(() => {
    if (pair) setThemeId(pair);
  }, [pair, setThemeId]);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, canToggleTheme: !!pair && !EN_GMNL, palette: entry.palette, themeId: entry.id, setThemeId }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
