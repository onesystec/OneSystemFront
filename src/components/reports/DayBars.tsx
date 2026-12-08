import { useState } from "react";
import { useLanguage } from "../../i18n";
import type { ReportTable } from "../../lib/types";

/** Days of vehicles come this many at a time. */
const STEP = 60;
const HOURS = [0, 4, 8, 12, 16, 20, 24];

type Row = ReportTable["rows"][number];

const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const duration = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`);

/** "m450-490;i840-853" as the server writes it: moving or standing with the engine on, in minutes from midnight. */
function stretches(bar: string) {
  return bar
    .split(";")
    .filter(Boolean)
    .map((part) => {
      const [from, to] = part.slice(1).split("-").map(Number);
      return { idle: part[0] === "i", from: from!, to: to! };
    });
}

const COLOR = { moving: "bg-emerald-500", idle: "bg-amber-400", stopped: "bg-slate-200 dark:bg-white/10" };

/** Each vehicle's day as a 24-hour line, newest day first: when it was driving and when it stood with the engine on, at a glance. */
export function DayBars({ report }: { report: ReportTable }) {
  const { t, locale } = useLanguage();
  const [shown, setShown] = useState(STEP);
  const days = [...new Set(report.rows.map((row) => String(row.day)))].sort().reverse();
  const rows = days.flatMap((day) => report.rows.filter((row) => row.day === day));
  const visible = rows.slice(0, shown);
  const dayName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  return (
    <div className="styled-scrollbar mt-3 px-4 pb-3 md:max-h-[40rem] md:overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
        {(["moving", "idle", "stopped"] as const).map((state) => (
          <li key={state} className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-sm ${COLOR[state]}`} />
            {t(`reports.bar.${state}`)}
          </li>
        ))}
      </ul>
      {days.map((day) => {
        const ofDay = visible.filter((row) => row.day === day);
        if (!ofDay.length) return null;
        return (
          <section key={day} className="mt-4">
            <h3 className="text-sm font-semibold text-slate-900 first-letter:uppercase dark:text-white">{dayName(day)}</h3>
            {/* The hours, over the bars: the same columns as a line below. */}
            <div className="mt-1 md:grid md:grid-cols-[8rem_1fr_15.5rem] md:gap-3" aria-hidden>
              <div className="relative h-4 text-[10px] text-slate-400 md:col-start-2">
                {HOURS.map((hour) => (
                  <span key={hour} className={`absolute tabular-nums ${hour === 0 ? "" : hour === 24 ? "-translate-x-full" : "-translate-x-1/2"}`} style={{ left: `${(hour / 24) * 100}%` }}>
                    {hour}
                  </span>
                ))}
              </div>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-white/10">
              {ofDay.map((row, i) => (
                <DayLine key={i} row={row} />
              ))}
            </ul>
          </section>
        );
      })}
      {shown < rows.length && (
        <button type="button" onClick={() => setShown(shown + STEP)} className="mt-3 w-full rounded-xl border border-slate-300 py-2.5 text-sm font-medium text-slate-700 dark:border-white/15 dark:text-slate-200">
          {t("reports.more", { count: Math.min(STEP, rows.length - shown) })}
        </button>
      )}
    </div>
  );
}

function DayLine({ row }: { row: Row }) {
  const { t, locale } = useLanguage();
  const name = String(row.plate || row.vehicle);
  const km = `${Number(row.km).toLocaleString(locale, { maximumFractionDigits: 1 })} km`;
  const times = `${row.firstStart} – ${row.lastEnd}`;
  const driving = t("reports.bar.driving", { time: duration(Number(row.driving)) });
  return (
    <li className="py-2 md:grid md:grid-cols-[8rem_1fr_15.5rem] md:items-center md:gap-3">
      <div className="flex items-baseline justify-between gap-2 md:block md:min-w-0">
        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{name}</p>
        {row.client && <p className="truncate text-xs text-slate-500 max-md:hidden dark:text-slate-400">{String(row.client)}</p>}
        <p className="shrink-0 text-sm font-semibold text-slate-900 tabular-nums md:hidden dark:text-white">{km}</p>
      </div>
      <div role="img" aria-label={`${name}: ${times}, ${driving}`} className={`relative my-1 h-5 overflow-hidden rounded-md md:my-0 ${COLOR.stopped}`}>
        {HOURS.slice(1, -1).map((hour) => (
          <span key={hour} className="absolute inset-y-0 w-px bg-white/70 dark:bg-white/10" style={{ left: `${(hour / 24) * 100}%` }} />
        ))}
        {stretches(String(row.bar)).map(({ idle, from, to }, i) => (
          <span
            key={i}
            title={`${hhmm(from)} – ${hhmm(to)} · ${t(idle ? "reports.bar.idle" : "reports.bar.moving")}`}
            className={`absolute inset-y-0 min-w-0.5 ${idle ? COLOR.idle : COLOR.moving}`}
            style={{ left: `${(from / 1440) * 100}%`, width: `${((to - from) / 1440) * 100}%` }}
          />
        ))}
      </div>
      <div className="text-xs text-slate-500 tabular-nums md:text-right dark:text-slate-400">
        <p>
          {times}
          <span className="max-md:hidden"> · {km}</span>
        </p>
        <p>
          {driving}
          {Number(row.idle) > 0 && <span className="text-amber-600 dark:text-amber-400"> · {t("reports.bar.idleFor", { time: duration(Number(row.idle)) })}</span>}
        </p>
      </div>
    </li>
  );
}
