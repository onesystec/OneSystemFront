import { Check } from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { useT } from "../i18n";
import { THEMES, type ThemeEntry } from "../lib/theme";

/**
 * The theme of the app, picked by each person (saved on their device), in Settings. Each theme is a card with a sample of its page, panel and
 * accent. The first two are OneSystec's own (glass and the Earth); the rest are simple, flat themes. A theme only changes how the app looks;
 * the colours that mean something on the map stay.
 */
export function ThemeSettings() {
  const t = useT();
  const { themeId, setThemeId } = useTheme();

  const card = (entry: ThemeEntry) => {
    const on = entry.id === themeId;
    return (
      <button
        key={entry.id}
        type="button"
        role="radio"
        aria-checked={on}
        onClick={() => setThemeId(entry.id)}
        className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${
          on
            ? "border-blue-500 bg-blue-50 ring-2 ring-blue-500/40 dark:border-blue-400 dark:bg-blue-500/10"
            : "border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/5 dark:hover:border-white/25"
        }`}
      >
        <span className="flex h-12 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-300 dark:border-white/20" aria-hidden="true">
          <span className="w-1/3" style={{ background: entry.swatch[2] }} />
          <span className="w-1/3" style={{ background: entry.swatch[1] }} />
          <span className="w-1/3" style={{ background: entry.swatch[0] }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900 dark:text-white">{t(`palette.${entry.id}`)}</span>
          <span className="block text-xs leading-snug text-slate-500 dark:text-slate-400">{t(`palette.${entry.id}Hint`)}</span>
        </span>
        {on && <Check className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-300" />}
      </button>
    );
  };

  const heading = "mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400";
  const grid = "grid gap-3 sm:grid-cols-2 xl:grid-cols-3";
  return (
    <div className="space-y-6">
      <section>
        <h3 className={heading}>{t("palette.groupOnesystec")}</h3>
        <div role="radiogroup" aria-label={t("palette.groupOnesystec")} className={grid}>
          {THEMES.filter((e) => e.palette === "onesystec").map(card)}
        </div>
      </section>
      <section>
        <h3 className={heading}>{t("palette.groupSimple")}</h3>
        <div role="radiogroup" aria-label={t("palette.groupSimple")} className={grid}>
          {THEMES.filter((e) => e.palette !== "onesystec").map(card)}
        </div>
      </section>
      <p className="text-xs text-slate-500 dark:text-slate-400">{t("palette.mapNote")}</p>
    </div>
  );
}
