import { useEffect, useRef, useState } from "react";
import { Check, Palette as PaletteIcon } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { useT } from "../../i18n";
import { THEMES, type ThemeEntry } from "../../lib/theme";

/**
 * The theme of the app, picked by each person (saved on their device). A round button in the header opens a list with a sample of each: the
 * accent, the panel and the page. The first two are OneSystec's own (glass and the Earth); the rest are simple, flat themes. A theme only
 * changes how the app looks; the colours that mean something on the map stay.
 */
export function PalettePicker({ buttonClassName }: { buttonClassName: string }) {
  const t = useT();
  const { themeId, setThemeId } = useTheme();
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

  const row = (entry: ThemeEntry) => {
    const on = entry.id === themeId;
    return (
      <button
        key={entry.id}
        type="button"
        role="menuitemradio"
        aria-checked={on}
        onClick={() => {
          setThemeId(entry.id);
          setOpen(false);
        }}
        className={`flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition ${on ? "bg-slate-100 dark:bg-white/10" : "hover:bg-slate-50 dark:hover:bg-white/5"}`}
      >
        <span className="flex h-8 w-11 shrink-0 overflow-hidden rounded-lg border border-slate-300 dark:border-white/20" aria-hidden="true">
          <span className="w-1/3" style={{ background: entry.swatch[2] }} />
          <span className="w-1/3" style={{ background: entry.swatch[1] }} />
          <span className="w-1/3" style={{ background: entry.swatch[0] }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900 dark:text-white">{t(`palette.${entry.id}`)}</span>
          <span className="block text-xs leading-snug text-slate-500 dark:text-slate-400">{t(`palette.${entry.id}Hint`)}</span>
        </span>
        {on && <Check className="h-4 w-4 shrink-0 text-slate-900 dark:text-white" />}
      </button>
    );
  };

  const heading = "px-2 pt-2 pb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400";
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={t("palette.open")} aria-expanded={open} title={t("palette.title")} className={buttonClassName}>
        <PaletteIcon className="h-[18px] w-[18px]" />
      </button>
      {open && (
        <div
          role="menu"
          className="fixed inset-x-3 top-[4.5rem] z-30 max-h-[78vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-lg sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-80 dark:border-white/10 dark:bg-[#111729] dark:shadow-black/40"
        >
          <p className={heading}>{t("palette.groupOnesystec")}</p>
          {THEMES.filter((e) => e.palette === "onesystec").map(row)}
          <p className={heading}>{t("palette.groupSimple")}</p>
          {THEMES.filter((e) => e.palette !== "onesystec").map(row)}
          <p className="px-2 pt-2 pb-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">{t("palette.mapNote")}</p>
        </div>
      )}
    </div>
  );
}
