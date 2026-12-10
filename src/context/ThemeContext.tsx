import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { getStoredPalette, getStoredTheme, getStoredWallpaper, PALETTES, setStoredPalette, setStoredTheme, setStoredWallpaper, type Palette, type Theme, type Wallpaper } from "../lib/theme";
import { EN_GMNL, modoDeMensaje } from "../lib/gmnl";

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
  palette: Palette;
  setPalette: (palette: Palette) => void;
  wallpaper: Wallpaper;
  setWallpaper: (wallpaper: Wallpaper) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(getStoredTheme);
  const [wallpaper, setWallpaperState] = useState<Wallpaper>(() => (EN_GMNL ? "tierra" : getStoredWallpaper()));
  const [palette, setPaletteState] = useState<Palette>(() => (EN_GMNL ? "onetrack" : getStoredPalette()));

  // Toggling a class on <html> (rather than wrapping the tree in a conditional
  // className) means every dark: utility anywhere in the app reacts to one
  // source of truth, including things mounted outside React's own tree (e.g.
  // browser-native form controls, portaled dialogs).
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  // The colour theme is an attribute of <html> that themes.css reads (the default one has none). Inside GMNL the app keeps its own look.
  useEffect(() => {
    if (palette === "onetrack") document.documentElement.removeAttribute("data-palette");
    else document.documentElement.setAttribute("data-palette", palette);
  }, [palette]);

  useEffect(() => {
    document.documentElement.setAttribute("data-wallpaper", wallpaper);
  }, [wallpaper]);

  // Dentro de GMNL el modo lo decide GMNL: cuando se cambia allí, aquí también.
  useEffect(() => {
    if (!EN_GMNL) return;
    const alRecibir = (e: MessageEvent) => {
      const m = modoDeMensaje(e);
      if (!m) return;
      setStoredTheme(m);
      setTheme(m);
    };
    window.addEventListener("message", alRecibir);
    return () => window.removeEventListener("message", alRecibir);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      setStoredTheme(next);
      return next;
    });
  }, []);

  // Choosing a theme also takes the mode it is made for (Bleu de France is a night theme), and the person can still switch it after.
  const setPalette = useCallback((next: Palette) => {
    setStoredPalette(next);
    setPaletteState(next);
    const info = PALETTES.find((p) => p.id === next);
    if (info) {
      setStoredWallpaper(info.wallpaper);
      setWallpaperState(info.wallpaper);
    }
    const mode = info?.mode;
    if (mode && !EN_GMNL) {
      setStoredTheme(mode);
      setTheme(mode);
    }
  }, []);

  const setWallpaper = useCallback((next: Wallpaper) => {
    setStoredWallpaper(next);
    setWallpaperState(next);
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, palette, setPalette, wallpaper, setWallpaper }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
