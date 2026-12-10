import { useEffect, useRef, useState } from "react";
import { Check, Palette as PaletteIcon } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { useT } from "../../i18n";
import { PALETTES, WALLPAPERS } from "../../lib/theme";

/**
 * The colour theme of the app, picked by each person (saved on their device). A round button in the header opens a small list with a sample of
 * each theme: the accent, the panel and the page. It only changes how the app looks; the colours that mean something on the map stay.
 */
export function PalettePicker({ buttonClassName }: { buttonClassName: string }) {
  const t = useT();
  const { palette, setPalette, wallpaper, setWallpaper } = useTheme();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={t("palette.open")} aria-expanded={open} title={t("palette.title")} className={buttonClassName}>
        <PaletteIcon className="h-[18px] w-[18px]" />
      </button>
      {open && (
        <div
          role="menu"
          className="fixed inset-x-3 top-[4.5rem] z-30 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-72 dark:border-white/10 dark:bg-[#111729] dark:shadow-black/40"
        >
          <p className="px-2 pt-1 pb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{t("palette.title")}</p>
          {PALETTES.map((p) => {
            const on = p.id === palette;
            return (
              <button
                key={p.id}
                type="button"
                role="menuitemradio"
                aria-checked={on}
                onClick={() => {
                  setPalette(p.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition ${on ? "bg-slate-100 dark:bg-white/10" : "hover:bg-slate-50 dark:hover:bg-white/5"}`}
              >
                <span className="flex h-9 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-white/15" aria-hidden="true">
                  <span className="w-1/3" style={{ background: p.swatch[2] }} />
                  <span className="w-1/3" style={{ background: p.swatch[1] }} />
                  <span className="w-1/3" style={{ background: p.swatch[0] }} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900 dark:text-white">{t(p.name)}</span>
                  <span className="block text-xs leading-snug text-slate-500 dark:text-slate-400">{t(p.hint)}</span>
                </span>
                {on && <Check className="h-4 w-4 shrink-0 text-slate-900 dark:text-white" />}
              </button>
            );
          })}
          <p className="px-2 pt-2 pb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{t("wallpaper.title")}</p>
          <div role="radiogroup" aria-label={t("wallpaper.title")} className="mx-2 mb-1 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/10">
            {WALLPAPERS.map((w) => (
              <button
                key={w}
                type="button"
                role="radio"
                aria-checked={w === wallpaper}
                onClick={() => setWallpaper(w)}
                className={`rounded-lg px-1 py-1.5 text-center text-[11px] leading-tight font-semibold transition ${w === wallpaper ? "bg-white text-slate-900 shadow-sm dark:bg-white/20 dark:text-white" : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"}`}
              >
                {t(`wallpaper.${w}`)}
              </button>
            ))}
          </div>
          <p className="px-2 pt-2 pb-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">{t("palette.mapNote")}</p>
        </div>
      )}
    </div>
  );
}
