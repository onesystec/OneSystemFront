import { ArrowRight, ChartColumn } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../../i18n";
import { getDrivingStyle } from "../../lib/api";
import { fleetScore, fleetTotals, type FleetTotals } from "../../lib/fleetSummary";
import { formatDuration } from "../../lib/geo";
import { fleetStartOfToday } from "../../lib/time";
import type { VehicleDrivingStyle } from "../../lib/types";
import { ScoreDot } from "../driving/ScoreDot";

const TILE = "rounded-2xl bg-white/50 px-4 py-3 dark:bg-white/5";

interface Numbers {
  today: VehicleDrivingStyle[];
  week: VehicleDrivingStyle[];
}

/** What the fleet did today and in the last seven days, and how it drove: the vehicle doing best and the one to talk to. */
export function FleetSummary({ vehicleIds, className, linkClassName }: { vehicleIds: ReadonlySet<string>; className: string; linkClassName: string }) {
  const { t, locale } = useLanguage();
  const [numbers, setNumbers] = useState<Numbers | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getDrivingStyle({ from: fleetStartOfToday() }), getDrivingStyle({ days: 7 })])
      .then(([today, week]) => {
        if (!cancelled) setNumbers({ today: today.vehicles, week: week.vehicles });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = (list: VehicleDrivingStyle[]) => list.filter((v) => vehicleIds.has(v.vehicleId));
  const week = numbers ? visible(numbers.week) : [];
  const score = fleetScore(week);
  const period = (label: string, totals: FleetTotals) => (
    <div className={TILE}>
      <p className="text-xs font-medium tracking-wide text-slate-500 uppercase dark:text-slate-400">{label}</p>
      <p className="mt-1 text-3xl leading-none font-semibold text-slate-900 tabular-nums dark:text-white">
        {totals.km.toLocaleString(locale, { maximumFractionDigits: 0 })}
        <span className="ml-1 text-sm font-medium text-slate-500 dark:text-slate-400">km</span>
      </p>
      <p className="mt-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
        {t("home.drivingTime", { time: formatDuration(totals.hours * 3_600_000) })}
        <br />
        {t("home.vehiclesUsed", { n: totals.used })}
      </p>
    </div>
  );
  const ranked = (label: string, vehicle: VehicleDrivingStyle) => (
    <Link to={`/alertas?tab=conduccion&vehicle=${vehicle.vehicleId}`} className="flex items-center justify-between gap-1.5 rounded-2xl bg-white/50 px-3 py-2.5 transition active:scale-[0.98] dark:bg-white/5">
      <span className="min-w-0">
        <span className="block text-xs text-slate-500 dark:text-slate-400">{label}</span>
        <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{vehicle.plate ?? vehicle.name}</span>
      </span>
      <ScoreDot score={vehicle.scores?.overall ?? null} small />
    </Link>
  );

  return (
    <section className={className}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white">
          <span className="glass-bubble flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-blue-600 dark:text-sky-300">
            <ChartColumn className="h-[18px] w-[18px]" />
          </span>
          {t("home.summary")}
        </h2>
        <Link to="/alertas?tab=conduccion" className={linkClassName}>
          {t("home.ranking")} <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      {!numbers ? (
        <p className="py-2 text-sm text-slate-500 dark:text-slate-400">{t(failed ? "home.summaryFailed" : "driving.calculating")}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 lg:gap-3 xl:grid-cols-4">
          {period(t("home.todayShort"), fleetTotals(visible(numbers.today)))}
          {period(t("home.last7"), fleetTotals(week))}
          {score && (
            <div className="col-span-2 grid grid-cols-1 gap-2 xl:grid-cols-1">
              <div className={`${TILE} flex items-center justify-between gap-3`}>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">{t("home.fleetScore")}</span>
                <ScoreDot score={score.score} />
              </div>
              <div className={`grid gap-2 ${score.worst ? "grid-cols-2" : ""}`}>
                {ranked(t("home.best"), score.best)}
                {score.worst && ranked(t("home.toImprove"), score.worst)}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
