import { ArrowLeft, CalendarDays } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { HistoryMapView } from "../components/history/HistoryMapView";
import { RangeCalendar, addDays, type Day } from "../components/history/RangeCalendar";
import { PlaybackBar } from "../components/history/PlaybackBar";
import { routeSummary } from "../lib/routeSummary";
import { speedingSummary, type Limits } from "../lib/speedTimeline";
import { useInAppFullscreen } from "../hooks/useInAppFullscreen";
import { useHideHubBar } from "../components/SectionHub";
import { useRoadSpeedLimits } from "../hooks/useRoadSpeedLimits";
import { useTollPasses } from "../hooks/useTollPasses";
import { useHeaderSlots, useRoomyBar } from "../components/layout/headerSlots";
import { useMapBackdrop } from "../components/layout/mapBackdrop";
import { SpeedTimelineChart } from "../components/history/SpeedTimelineChart";
import { VehicleChooser } from "../components/VehicleChooser";
import { useAuth } from "../context/AuthContext";
import type { Trip } from "../lib/types";
import { useFleet } from "../context/FleetContext";
import { useLanguage, type MessageKey } from "../i18n";
import { usePositionHistory } from "../hooks/usePositionHistory";
import { useVehicleTrips } from "../hooks/useVehicleTrips";
import { useTripIncidents } from "../hooks/useTripIncidents";
import { tripEvents, type TripEvent } from "../components/history/TripsPanel";
import type { Incident } from "../lib/drivingBehavior";
import { usePlayback } from "../hooks/usePlayback";
import { fleetDayOf, fleetEndOfDay, fleetStartOfDay, fleetToday, formatDateTime, formatTime } from "../lib/time";

/** A route is kept for 6 months. */
const HISTORY_DAYS = 183;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Day formats in the language of the screen ("12/11" and "12 novembre 2026"). */
function dayFormats(locale: string) {
  return {
    short: new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit" }),
    long: new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }),
  };
}

const isDay = (value: string | null): value is Day => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T12:00:00`).getTime());
const dayLabel = (fromDay: Day, toDay: Day, locale: string) => {
  const { short, long } = dayFormats(locale);
  return fromDay === toDay ? long.format(new Date(`${fromDay}T12:00:00`)) : `${short.format(new Date(`${fromDay}T12:00:00`))} – ${short.format(new Date(`${toDay}T12:00:00`))}`;
};

const DEFAULT_SPEED_LIMIT_KMH = 120;

/** The last step: the route of one vehicle over the chosen days. */
function HistoryView({
  vehicleId: selectedVehicleId,
  fromDay,
  toDay,
  onChangeVehicle,
  onChangeDates,
}: {
  vehicleId: string;
  fromDay: Day;
  toDay: Day;
  onChangeVehicle: () => void;
  onChangeDates: () => void;
}) {
  const { t, locale } = useLanguage();
  const { filteredVehicles: vehicles, loading: fleetLoading } = useFleet();
  // On a wide screen the way back, the vehicle and the dates live in the frame's top bar (so the map gets that height); else in the page.
  const headerSlots = useHeaderSlots();
  const roomyBar = useRoomyBar();
  // The vehicle's own limit when it has one (a lorry is not held to a car's), else the usual one; the field still lets you try another.
  const [speedLimit, setSpeedLimit] = useState(() => vehicles.find((v) => v.id === selectedVehicleId)?.speedLimitKmh ?? DEFAULT_SPEED_LIMIT_KMH);

  // The period as moments: from the start of the first day to the end of the last (never past now).
  const { from, to, rangeKey } = useMemo(() => {
    const end = fleetEndOfDay(toDay);
    return { from: fleetStartOfDay(fromDay), to: end.getTime() > Date.now() ? null : end, rangeKey: `${fromDay}_${toDay}` };
  }, [fromDay, toDay]);
  const { history, loading: historyLoading } = usePositionHistory(selectedVehicleId, from, to);

  const {
    playing,
    togglePlay,
    stop: handleStop,
    rate,
    setRate,
    index: currentIndex,
    position: currentPosition,
    seek: handleSeek,
  } = usePlayback(history, `${selectedVehicleId}|${rangeKey}`);
  const vehicle = vehicles.find((v) => v.id === selectedVehicleId) ?? null;
  // The trips of the period (listed on the map); the one opened frames the map and playback starts where it began.
  const trips = useVehicleTrips(selectedVehicleId, from, to);
  const [activeTripIndex, setActiveTripIndex] = useState<number | null>(null);
  const [focusIncident, setFocusIncident] = useState<Incident | null>(null);
  useEffect(() => {
    setActiveTripIndex(null);
    setFocusIncident(null);
  }, [selectedVehicleId, rangeKey]);
  /** Playback to the first report at or after a moment. */
  function seekTo(ts: string) {
    const when = new Date(ts).getTime();
    const at = history.findIndex((p) => new Date(p.ts).getTime() >= when);
    if (at >= 0) handleSeek(at);
  }
  function selectTrip(trip: Trip) {
    setActiveTripIndex(trip.index);
    setFocusIncident(null);
    seekTo(trip.startedAt);
  }
  // What happened in the opened trip: its speeding and harsh manoeuvres (pinned on the map) and the toll stations it went through.
  const activeTrip = trips.find((trip) => trip.index === activeTripIndex) ?? null;
  const activeIncidents = useTripIncidents(selectedVehicleId, activeTrip);
  // Every hook runs before the early return below: otherwise the first render after the fleet finishes loading would call more hooks
  // than the one before it, and React would stop the page.
  const [mapFull, toggleMapFull] = useInAppFullscreen();
  useMapBackdrop("card");
  // The route has its own "Veicoli" button at the top: the hub's back bar above it would only repeat it.
  useHideHubBar();
  const summary = useMemo(() => routeSummary(history), [history]);
  // What the route is judged by: the limit of the road under each report when the server has them, otherwise the one limit of the field.
  const roadLimits = useRoadSpeedLimits(history);
  const limits: Limits = roadLimits ?? speedLimit;
  const speeding = useMemo(() => speedingSummary(history, limits), [history, limits]);
  // How much of the driving has a road limit to be judged by (the rest is not judged).
  const roadCoverage = useMemo(() => {
    if (!roadLimits) return null;
    const moving = history.reduce((n, p) => n + (p.speed > 0 ? 1 : 0), 0);
    const known = history.reduce((n, p, i) => n + (p.speed > 0 && roadLimits[i] != null ? 1 : 0), 0);
    return moving === 0 ? null : Math.round((100 * known) / moving);
  }, [history, roadLimits]);
  // The stations the route went through, and them grouped into tolls (an entry and its exit; the last one has no exit when the route ends on the motorway).
  // Tolls are a section of their own (Peajes): the server only answers clients that have it, and the others see no tolls row at all.
  const { currentUser } = useAuth();
  const canSeeTolls = currentUser?.modules.includes("peajes" as never) ?? false;
  const tollPasses = useTollPasses(selectedVehicleId, from, to, canSeeTolls);
  const openTripEvents = useMemo(() => (activeTrip ? tripEvents(activeTrip, activeIncidents.incidents, tollPasses) : []), [activeTrip, activeIncidents.incidents, tollPasses]);
  function selectTripEvent(event: TripEvent) {
    seekTo(event.ts);
    setFocusIncident(event.kind === "incident" ? event.incident : null);
  }
  const tollTrips = useMemo(() => {
    const trips: Array<{ toll: number; entry: (typeof tollPasses)[number]; exit: (typeof tollPasses)[number] | null }> = [];
    for (const p of tollPasses) {
      if (p.kind === "entry") trips.push({ toll: p.toll, entry: p, exit: null });
      else trips[trips.length - 1]!.exit = p;
    }
    return trips;
  }, [tollPasses]);
  // A toll counts when it has both its entry and its exit and they are not the same station.
  const tollsPaid = tollTrips.filter((trip) => trip.exit && !trip.entry.doubtful).length;
  const tollsDoubtful = tollTrips.filter((trip) => trip.entry.doubtful).length;

  if (fleetLoading) {
    return (
      <div className="flex h-full items-center justify-center text-slate-500 dark:text-slate-400">{t("common.loading")}</div>
    );
  }

  const time = (iso: string) => formatTime(iso, locale);
  const dayTime = (iso: string) => formatDateTime(iso, locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  const backButton = (
    <button
      type="button"
      onClick={onChangeVehicle}
      className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-100 dark:bg-[#111729] dark:text-slate-200 dark:hover:bg-white/10"
    >
      <ArrowLeft className="h-4 w-4" />
      {t("history.vehicles")}
    </button>
  );
  const vehicleTitle = (
    <h1 className="flex min-w-0 flex-wrap items-center gap-2 text-lg leading-tight font-semibold text-slate-900 dark:text-white">
      {vehicle?.plate ?? vehicle?.name}
      {vehicle?.fleetGroup && (
        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-400">{vehicle.fleetGroup}</span>
      )}
    </h1>
  );
  const dateButton = (extra: string) => (
    <button
      type="button"
      onClick={onChangeDates}
      className={`flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-100 dark:bg-[#111729] dark:text-slate-200 dark:hover:bg-white/10 ${extra}`}
    >
      <CalendarDays className="h-4 w-4 text-blue-600 dark:text-blue-400" />
      {dayLabel(fromDay, toDay, locale)}
      <span className="text-xs font-normal text-blue-600 dark:text-blue-400">{t("history.change")}</span>
    </button>
  );

  // The route fills the screen: a slim header, then the map taking all the room that is left and the controls under it: on a tablet or
  // larger in a row along the bottom (summary and playback on the left, speed on the right), on a phone stacked, where the page scrolls. No panels, titles or margins around the map.
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* The vehicle is already chosen: no list of fleets or plates here, just which one it is and a way back to choose another. */}
      {headerSlots.left && headerSlots.right && roomyBar ? (
        <>
          {createPortal(
            <>
              {backButton}
              <div className="glass flex shrink-0 items-center rounded-2xl px-4 py-2 whitespace-nowrap">{vehicleTitle}</div>
            </>,
            headerSlots.left,
          )}
          {createPortal(dateButton("shrink-0"), headerSlots.right)}
        </>
      ) : (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 pt-3 sm:px-4 lg:px-5">
          {backButton}
          {vehicleTitle}
          {dateButton("shrink-0 sm:ml-auto")}
        </div>
      )}

      {!vehicle && <p className="px-4 pt-3 text-sm text-slate-500 dark:text-slate-400">{t("history.noneLoaded")}</p>}

      {vehicle && historyLoading && history.length < 2 && <p className="px-4 pt-3 text-sm text-slate-500 dark:text-slate-400">{t("history.loadingRoute")}</p>}

      {vehicle && !historyLoading && history.length < 2 && (
        <p className="px-4 pt-3 text-sm text-slate-500 dark:text-slate-400">{t("history.notEnough")}</p>
      )}

      {/* While another route loads, the previous one stays on screen, dimmed: unmounting the map would create a new one
          (a new, billed load) for every change of vehicle or period. */}
      {vehicle && history.length >= 2 && (
        <div className={`flex min-h-0 flex-1 flex-col gap-3 p-3 transition-opacity sm:p-4 lg:p-5 ${historyLoading ? "pointer-events-none opacity-50" : ""}`}>
          <div
            className={
              mapFull
                ? "app-wallpaper fixed inset-0 z-[60] overflow-hidden"
                : "h-[56vh] min-h-72 shrink-0 overflow-hidden rounded-3xl shadow-lg shadow-slate-300/40 md:h-auto md:min-h-64 md:flex-1 dark:shadow-black/40"
            }
          >
            <HistoryMapView
              positions={history}
              currentPosition={currentPosition}
              currentIndex={currentIndex}
              speedLimit={limits}
              tolls={tollPasses}
              fullscreen={mapFull}
              onToggleFullscreen={toggleMapFull}
              trips={trips}
              activeTripIndex={activeTripIndex}
              onSelectTrip={selectTrip}
              tripEvents={openTripEvents}
              tripEventsLoading={activeIncidents.loading}
              tripEventsFailed={activeIncidents.failed}
              onSelectTripEvent={selectTripEvent}
              focusIncident={focusIncident}
              incidents={activeIncidents.incidents}
              onIncidentSelect={(incident) => seekTo(incident.ts)}
            />
          </div>

          <aside className="flex shrink-0 flex-col gap-3 md:grid md:grid-cols-2 md:items-stretch xl:grid-cols-[1.25fr_1.3fr_1fr]">
            <div className="flex flex-col gap-3">
            {summary && (
              <section className="grid flex-1 grid-cols-2 content-start gap-x-4 gap-y-3 rounded-3xl bg-white p-4 shadow-lg shadow-slate-200/50 xl:grid-cols-4 dark:bg-[#111729] dark:shadow-black/40">
                <div>
                  <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-500">{t("history.start")}</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{fromDay === toDay ? time(summary.start) : dayTime(summary.start)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-500">{t("history.end")}</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{fromDay === toDay ? time(summary.end) : dayTime(summary.end)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-500">{t("history.distance")}</p>
                  <p className="text-sm font-semibold text-slate-900 tabular-nums dark:text-white">{summary.distanceKm.toFixed(1)} km</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-500">{t("history.speed")}</p>
                  <p className="text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                    {t("history.speedSummary", { max: summary.maxSpeed, avg: summary.avgSpeed })} <span className="font-normal text-slate-400">km/h</span>
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-500">{t("history.speeding")}</p>
                  <p className={`text-sm font-semibold tabular-nums ${speeding.stretches > 0 ? "text-red-600 dark:text-red-400" : "text-slate-900 dark:text-white"}`}>
                    {speeding.stretches === 0 ? t("history.speedingNone") : speeding.stretches}
                    <span className="font-normal text-slate-400">
                      {" "}
                      ·{" "}
                      {roadLimits ? t("history.speedingRoadLimits", { pct: roadCoverage ?? 0 }) : t("history.speedingLimit", { limit: speedLimit })}
                      {speeding.stretches > 0 && ` · ${t("history.speedingMax", { max: speeding.maxSpeed })}`}
                    </span>
                  </p>
                </div>
                {canSeeTolls && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-500">{t("history.tolls")}</p>
                    {tollPasses.length === 0 ? (
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{t("history.tollsNone")}</p>
                    ) : (
                      <>
                        <p className="text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                          {tollsPaid}
                          <span className="font-normal text-slate-400"> · {t("history.tollStations", { n: tollPasses.length })}</span>
                          {tollsDoubtful > 0 && <span className="font-normal text-slate-400"> · {t("history.tollDoubts", { n: tollsDoubtful })}</span>}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-amber-500" />E · {t("history.tollEntry")}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-indigo-600" />U · {t("history.tollExit")}
                          </span>
                          {tollsDoubtful > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <span className="h-2 w-2 rounded-full bg-slate-400" />? · {t("history.tollDoubtLegend")}
                            </span>
                          )}
                        </p>
                        <ul className="styled-scrollbar mt-1 max-h-[3.25rem] space-y-0.5 overflow-y-auto pr-1 text-xs text-slate-600 dark:text-slate-300">
                          {tollTrips.map((trip) => (
                            <li key={trip.toll} className={trip.entry.doubtful ? "text-slate-400 dark:text-slate-500" : undefined}>
                              <span className="font-semibold tabular-nums">{trip.toll}</span> {trip.entry.name || t("history.tollUnnamed")} →{" "}
                              {trip.exit ? trip.exit.name || t("history.tollUnnamed") : "…"}
                              {trip.entry.doubtful && ` (${t("history.tollDoubtShort")})`}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">{t("history.tollCredit")}</p>
                      </>
                    )}
                  </div>
                )}
              </section>
            )}

            </div>

            <div className="flex flex-col gap-3 xl:contents">
              <section className="rounded-3xl bg-white p-4 shadow-lg shadow-slate-200/50 dark:bg-[#111729] dark:shadow-black/40">
                <h2 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">{t("history.speed")}</h2>
                <SpeedTimelineChart positions={history} speedLimit={limits} currentIndex={currentIndex} onSeek={handleSeek} />
              </section>
              <section className="rounded-3xl bg-white p-4 shadow-lg shadow-slate-200/50 dark:bg-[#111729] dark:shadow-black/40">
                <PlaybackBar
                  playing={playing}
                  onTogglePlay={togglePlay}
                  rate={rate}
                  onRateChange={setRate}
                  onStop={handleStop}
                  currentIndex={currentIndex}
                  total={history.length}
                  onSeek={handleSeek}
                  currentSpeed={currentPosition?.speed ?? 0}
                  speedLimit={limits}
                  onSpeedLimitChange={setSpeedLimit}
                  currentTs={currentPosition?.ts ?? null}
                />
              </section>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

/** Quick ways in, so the usual periods are one tap: each goes straight to the route. */
const QUICK_PERIODS: Array<{ label: MessageKey; days: number; yesterday?: boolean }> = [
  { label: "history.today", days: 1 },
  { label: "history.yesterday", days: 1, yesterday: true },
  { label: "history.last7", days: 7 },
  { label: "history.last30", days: 30 },
  { label: "history.last3m", days: 91 },
  { label: "history.last6m", days: 182 },
];

/** The second step: which days. A calendar, with the usual periods one tap away. */
function ChooseDates({
  vehicleLabel,
  fleet,
  onBack,
  onPick,
}: {
  vehicleLabel: string;
  fleet: string | null;
  onBack: () => void;
  onPick: (fromDay: Day, toDay: Day) => void;
}) {
  const { t, locale } = useLanguage();
  const today = fleetToday();
  const oldest = fleetDayOf(Date.now() - HISTORY_DAYS * DAY_MS);
  const [start, setStart] = useState<Day | null>(null);
  const [end, setEnd] = useState<Day | null>(null);
  const last = end ?? start;
  const days = start && last ? Math.round((new Date(`${last}T12:00:00`).getTime() - new Date(`${start}T12:00:00`).getTime()) / DAY_MS) + 1 : 0;

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="button"
            onClick={onBack}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-100 dark:bg-[#111729] dark:text-slate-200 dark:hover:bg-white/10"
          >
            <ArrowLeft className="h-4 w-4" />
            {t("history.vehicles")}
          </button>
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-lg leading-tight font-semibold text-slate-900 dark:text-white">
              {vehicleLabel}
              {fleet && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-400">{fleet}</span>}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("history.whichDays")}</p>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {QUICK_PERIODS.map(({ label, days: length, yesterday }) => (
            <button
              key={label}
              type="button"
              onClick={() => (yesterday ? onPick(addDays(today, -1), addDays(today, -1)) : onPick(addDays(today, -(length - 1)), today))}
              className="rounded-full bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-100 active:scale-95 dark:bg-[#111729] dark:text-slate-200 dark:hover:bg-white/10"
            >
              {t(label)}
            </button>
          ))}
        </div>

        <div className="rounded-3xl border border-white bg-white p-4 shadow-lg shadow-slate-200/50 sm:p-6 dark:border-white/10 dark:bg-[#111729] dark:shadow-black/40">
          <RangeCalendar
            min={oldest}
            max={today}
            start={start}
            end={end}
            onChange={(a, b) => {
              setStart(a);
              setEnd(b);
            }}
          />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-white/10">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {start && last
                ? t("history.daysCount", { range: dayLabel(start, last, locale), count: days })
                : t("history.tapHint")}
            </p>
            <button
              type="button"
              disabled={!start}
              onClick={() => start && onPick(start, last ?? start)}
              className="brand-button rounded-xl px-5 py-2.5 text-sm font-medium disabled:opacity-50"
            >
              {t("history.viewRoute")}
            </button>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          {t("history.kept")}
        </p>
      </div>
    </div>
  );
}

/** Historial: first the vehicle, then the days, then the route. Each step is in the address, so Back goes to the one before. */
export function HistoryPage() {
  const { t } = useLanguage();
  const { filteredVehicles: vehicles, loading } = useFleet();
  const [params, setSearchParams] = useSearchParams();
  // The step is in the address, but so is the view of the Veicoli hub this page sits in (?tab=storico): keep it, or the next step lands back on the hub's cards.
  const hubTab = params.get("tab");
  const setParams = (next: Record<string, string>) => setSearchParams(hubTab ? { tab: hubTab, ...next } : next);

  if (loading) return <div className="flex h-full items-center justify-center text-slate-500 dark:text-slate-400">{t("common.loading")}</div>;

  const wanted = params.get("vehicle");
  const vehicle = wanted ? (vehicles.find((v) => v.id === wanted) ?? null) : null;
  if (!vehicle) return <VehicleChooser title={t("history.title")} subtitle={t("history.chooseVehicle")} onSelect={(id) => setParams({ vehicle: id })} />;

  const fromDay = params.get("desde");
  const toDay = params.get("hasta");
  const oldest = fleetDayOf(Date.now() - HISTORY_DAYS * DAY_MS);
  const today = fleetToday();
  if (!isDay(fromDay) || !isDay(toDay) || fromDay > toDay || fromDay < oldest || toDay > today) {
    return (
      <ChooseDates
        vehicleLabel={vehicle.plate ?? vehicle.name}
        fleet={vehicle.fleetGroup}
        onBack={() => setParams({})}
        onPick={(a, b) => setParams({ vehicle: vehicle.id, desde: a, hasta: b })}
      />
    );
  }

  return (
    <HistoryView
      vehicleId={vehicle.id}
      fromDay={fromDay}
      toDay={toDay}
      onChangeVehicle={() => setParams({})}
      onChangeDates={() => setParams({ vehicle: vehicle.id })}
    />
  );
}
