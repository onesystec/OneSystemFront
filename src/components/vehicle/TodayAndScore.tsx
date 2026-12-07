import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAddress } from "../../hooks/useAddress";
import { useLanguage, useT } from "../../i18n";
import { getVehicleDrivingStyle, getVehicleTrips } from "../../lib/api";
import { scoreColor } from "../../lib/drivingBehavior";
import { formatDuration } from "../../lib/geo";
import { fleetStartOfToday, fleetToday, formatTime } from "../../lib/time";
import type { Trip } from "../../lib/types";
import { MapsProvider } from "../MapsProvider";

const REFRESH_MS = 120_000;
const LAST_TRIPS = 3;
/** The same window and limit "Stile di guida" opens with, so both show one number. */
const SCORE_QUERY = { days: 7, speedLimit: 120 };

function Destination({ trip }: { trip: Trip }) {
  const { language } = useLanguage();
  const address = useAddress(trip.to.lat, trip.to.lng, language);
  return address ? <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{address}</span> : null;
}

/** What the vehicle did today: totals and its latest trips, newest first. Mount it again (a `key`) for another vehicle. */
export function TodayTrips({ vehicleId }: { vehicleId: string }) {
  const t = useT();
  const { locale } = useLanguage();
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      getVehicleTrips(vehicleId, { from: fleetStartOfToday() })
        .then((rows) => {
          if (cancelled) return;
          setTrips(rows);
          setFailed(false);
        })
        .catch(() => !cancelled && setFailed(true));
    void load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [vehicleId]);

  const today = fleetToday();
  const dayLink = `/vehiculos?tab=storico&vehicle=${vehicleId}&desde=${today}&hasta=${today}`;
  const km = (trips ?? []).reduce((sum, trip) => sum + trip.distanceKm, 0);
  const seconds = (trips ?? []).reduce((sum, trip) => sum + trip.durationS, 0);
  const latest = (trips ?? []).slice(-LAST_TRIPS).reverse();

  const rows = latest.map((trip) => (
    <li key={trip.index}>
      <Link to={dayLink} className="block rounded-lg px-1.5 py-1 hover:bg-slate-100 dark:hover:bg-white/10">
        <span className="flex items-baseline justify-between gap-2 text-sm">
          <span className="font-medium text-slate-800 tabular-nums dark:text-slate-100">
            {formatTime(trip.startedAt, locale)} → {formatTime(trip.endedAt, locale)}
          </span>
          <span className="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">{trip.distanceKm.toFixed(1)} km</span>
        </span>
        {apiKey && <Destination trip={trip} />}
      </Link>
    </li>
  ));

  return (
    <section className="border-t border-slate-100 pt-3 dark:border-white/10">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{t("detail.today")}</h3>
        {trips && trips.length > 0 && (
          <p className="text-xs font-medium text-slate-700 tabular-nums dark:text-slate-200">
            {t("history.tripsDay", { count: trips.length, km: km.toFixed(1), time: formatDuration(seconds * 1000) })}
          </p>
        )}
      </div>
      {trips === null && <p className="text-xs text-slate-500 dark:text-slate-400">{failed ? t("detail.todayFailed") : t("detail.todayLoading")}</p>}
      {trips?.length === 0 && <p className="text-xs text-slate-500 dark:text-slate-400">{t("detail.todayNone")}</p>}
      {latest.length > 0 && (
        <>
          <ul className="-mx-1.5">{apiKey ? <MapsProvider apiKey={apiKey}>{rows}</MapsProvider> : rows}</ul>
          <Link to={dayLink} className="mt-1 flex items-center gap-0.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
            {t("detail.todayAll")}
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </>
      )}
    </section>
  );
}

/** The vehicle's driving score, one tap from its detail. Nothing is shown while there is no score to show. */
export function ScoreLink({ vehicleId }: { vehicleId: string }) {
  const t = useT();
  const [score, setScore] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    getVehicleDrivingStyle(vehicleId, SCORE_QUERY)
      .then((result) => !cancelled && setScore(result.vehicles[0]?.scores?.overall ?? null))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [vehicleId]);

  if (score === null) return null;
  return (
    <Link
      to={`/alertas?tab=conduccion&vehicle=${vehicleId}`}
      className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5"
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-[3px] text-sm font-bold text-slate-900 tabular-nums dark:text-white"
        style={{ borderColor: scoreColor(score) }}
      >
        {Math.round(score)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{t("detail.score")}</span>
        <span className="block text-xs text-slate-500 dark:text-slate-400">{t("detail.scorePeriod")}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
    </Link>
  );
}
