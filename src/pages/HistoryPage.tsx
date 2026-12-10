import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Route } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { HistoryMapView } from "../components/history/HistoryMapView";
import { MapsProvider } from "../components/MapsProvider";
import { RangeCalendar, addDays, type Day } from "../components/history/RangeCalendar";
import { PlaybackBar } from "../components/history/PlaybackBar";
import { routeSummary } from "../lib/routeSummary";
import { speedingSummary, type Limits } from "../lib/speedTimeline";
import { useInAppFullscreen } from "../hooks/useInAppFullscreen";
import { useHideHubBar } from "../components/SectionHub";
import { useRoadSpeedLimits } from "../hooks/useRoadSpeedLimits";
import { useSnappedRoutes, type SnapRange } from "../hooks/useSnappedRoute";
import { mergeSnapped } from "../lib/snappedRoute";
import { useSpeedCameras } from "../hooks/useSpeedCameras";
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
import { useVehicleTripsState } from "../hooks/useVehicleTrips";
import { useTripIncidents } from "../hooks/useTripIncidents";
import { tripEvents, TripsColumn, TripsList, type TripEvent } from "../components/history/TripsPanel";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { formatDuration } from "../lib/geo";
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
/** One day with the month cut short, for the narrow row at the top of a phone. */
const shortDayLabel = (fromDay: Day, toDay: Day, locale: string) =>
  fromDay === toDay ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${fromDay}T12:00:00`)) : dayLabel(fromDay, toDay, locale);

/** Up to this many days the whole route is drawn together; over a longer period the lines cover the map, so it shows one trip at a time. */
const MAX_WHOLE_ROUTE_DAYS = 7;
/** How many days from the first to the last, both counted. */
const daysBetween = (first: Day, last: Day) => Math.round((new Date(`${last}T12:00:00`).getTime() - new Date(`${first}T12:00:00`).getTime()) / DAY_MS) + 1;

const DEFAULT_SPEED_LIMIT_KMH = 120;

const TRIPS_KEY = "onesystem.history.trips";
const REPLAY_LEAD_MS = 30_000;

/** The column of trips is there from the start until the person folds it. */
function readTripsOpen(): boolean {
  try {
    return localStorage.getItem(TRIPS_KEY) !== "0";
  } catch {
    return true;
  }
}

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

  const vehicle = vehicles.find((v) => v.id === selectedVehicleId) ?? null;
  const longPeriod = daysBetween(fromDay, toDay) > MAX_WHOLE_ROUTE_DAYS;
  // From this width the trips have their own column beside the map. Narrower, the list is a screen of its own and the map opens from it;
  // what is open is in the address (a trip's number, or "tutto" for the whole period), so the phone's Back returns to the list.
  const wide = useMediaQuery("(min-width: 1024px)");
  const [params, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const opened = wide ? null : params.get("viaje");
  // Over a long period there is no "tutto" to open: an address that asks for it shows the list.
  const listShown = !wide && (opened === null || (longPeriod && !/^\d+$/.test(opened)));
  // The trips of the period; the one chosen frames the map (computer) or is the only route on it (phone).
  const { trips, totals, loading: tripsLoading } = useVehicleTripsState(selectedVehicleId, from, to);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  // Beside the map of a long period one trip is always chosen: the latest until another is picked.
  const activeTripIndex = wide ? (selectedIndex ?? (longPeriod ? (trips.at(-1)?.index ?? null) : null)) : opened && /^\d+$/.test(opened) ? Number(opened) : null;
  const activeTrip = trips.find((trip) => trip.index === activeTripIndex) ?? null;
  // On a phone an open trip is the whole route on screen: these are its first and one-past-last reports in the period.
  const slice = useMemo(() => {
    if (longPeriod || wide || !activeTrip) return null;
    const start = new Date(activeTrip.startedAt).getTime();
    const end = new Date(activeTrip.endedAt).getTime();
    const first = history.findIndex((p) => new Date(p.ts).getTime() >= start);
    if (first < 0) return null;
    let after = first;
    while (after < history.length && new Date(history[after]!.ts).getTime() <= end) after++;
    return after - first >= 2 ? ([first, after] as const) : null;
  }, [longPeriod, wide, activeTrip, history]);
  // A long period's route is thinned too much to draw a trip from it: the chosen trip is read by itself, with all its reports.
  // The last one stays while none is chosen, so the map is not thrown away (each one is a billed load).
  const [detailTrip, setDetailTrip] = useState<Trip | null>(null);
  if (longPeriod && activeTrip && activeTrip !== detailTrip) setDetailTrip(activeTrip);
  const detail = useMemo(
    () => (detailTrip ? { from: new Date(new Date(detailTrip.startedAt).getTime() - 1000), to: new Date(new Date(detailTrip.endedAt).getTime() + 1000) } : null),
    [detailTrip],
  );
  const { history: tripHistory, loading: tripHistoryLoading } = usePositionHistory(selectedVehicleId, detail?.from ?? null, detail?.to ?? null);
  const shown = useMemo(() => (longPeriod ? tripHistory : slice ? history.slice(...slice) : history), [longPeriod, tripHistory, history, slice]);
  // The route on the streets (Google's Roads API, paid past a monthly allowance): only for the route on this map and only here, in Storico. It is
  // asked a day at a time (a past day is paid for once, then kept), or by the moments of the trip a phone has open or a long period has chosen.
  const snapRanges = useMemo<SnapRange[]>(() => {
    if (longPeriod) return detail ? [{ from: detail.from, to: detail.to }] : [];
    if (slice && activeTrip) {
      return [{ from: new Date(new Date(activeTrip.startedAt).getTime() - 1000), to: new Date(new Date(activeTrip.endedAt).getTime() + 1000) }];
    }
    const days: SnapRange[] = [];
    for (let day = fromDay; day <= toDay; day = addDays(day, 1)) {
      const end = fleetEndOfDay(day);
      days.push({ from: fleetStartOfDay(day), to: end.getTime() > Date.now() ? null : end });
    }
    return days;
  }, [longPeriod, detail, slice, activeTrip, fromDay, toDay]);
  const snappedRoutes = useSnappedRoutes(selectedVehicleId, snapRanges, shown.length >= 2 && !historyLoading && !tripHistoryLoading);
  const snapped = useMemo(
    () =>
      snappedRoutes
        ? mergeSnapped(
            shown,
            snapRanges.map((r) => ({ from: r.from.getTime(), to: r.to?.getTime() ?? Number.MAX_SAFE_INTEGER })),
            snappedRoutes,
          )
        : null,
    [snappedRoutes, snapRanges, shown],
  );
  const {
    playing,
    togglePlay,
    play,
    stop: handleStop,
    rate,
    setRate,
    index: currentIndex,
    position: currentPosition,
    seek: handleSeek,
  } = usePlayback(shown, `${selectedVehicleId}|${rangeKey}|${longPeriod || slice ? activeTripIndex : "all"}`);
  const [focusIncident, setFocusIncident] = useState<Incident | null>(null);
  // Goes up with every trip chosen beside the map: the map frames it.
  const [tripSignal, setTripSignal] = useState(0);
  const [tripsOpen, setTripsOpen] = useState(readTripsOpen);
  // The map is only created when it is first needed (each one is a billed load), and then kept, hidden behind the list.
  const [mapOpened, setMapOpened] = useState(!listShown);
  if (!listShown && !mapOpened) setMapOpened(true);
  useEffect(() => {
    setSelectedIndex(null);
    setFocusIncident(null);
  }, [selectedVehicleId, rangeKey]);
  function toggleTrips() {
    setTripsOpen(!tripsOpen);
    try {
      localStorage.setItem(TRIPS_KEY, tripsOpen ? "0" : "1");
    } catch {
      // not remembered, that is all
    }
  }
  /** Playback to the first report at or after a moment. */
  function seekTo(ts: string) {
    const when = new Date(ts).getTime();
    const at = shown.findIndex((p) => new Date(p.ts).getTime() >= when);
    if (at >= 0) handleSeek(at);
  }
  /** Opens the map on a phone: from the list it is a new step (Back returns), from one trip to the next it takes its place. */
  function openMap(value: string, replace = false) {
    const next = new URLSearchParams(params);
    next.set("viaje", value);
    setFocusIncident(null);
    setSearchParams(next, replace ? { replace: true, state: location.state } : { state: { fromList: true } });
  }
  function backToList() {
    setFocusIncident(null);
    if ((location.state as { fromList?: boolean } | null)?.fromList) {
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(params);
    next.delete("viaje");
    setSearchParams(next, { replace: true });
  }
  function selectTrip(trip: Trip) {
    setSelectedIndex(trip.index);
    if (!wide) {
      openMap(String(trip.index));
      return;
    }
    setFocusIncident(null);
    // Over a long period the map changes to that trip alone, from its start.
    if (longPeriod) return;
    setTripSignal((n) => n + 1);
    seekTo(trip.startedAt);
  }
  function stepTrip(by: number) {
    const next = trips.find((trip) => trip.index === (activeTripIndex ?? 0) + by);
    if (!next) return;
    setSelectedIndex(next.index);
    openMap(String(next.index), true);
  }
  // What happened in the opened trip: its speeding and harsh manoeuvres (pinned on the map) and the toll stations it went through.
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
  // OneSystec's own people look at a client's vehicle: the server decides by the client that owns it (their own account may not have Peajes).
  const canSeeTolls = (currentUser?.modules.includes("peajes" as never) || (currentUser?.isPlatform === true && !currentUser.viewingAs)) ?? false;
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
  // What the map, the chart and playback are about: the open trip on a phone, otherwise the whole period.
  const tripRoadLimits = useRoadSpeedLimits(tripHistory);
  const shownLimits: Limits = useMemo(
    () => (longPeriod ? (tripRoadLimits ?? speedLimit) : roadLimits ? (slice ? roadLimits.slice(...slice) : roadLimits) : speedLimit),
    [longPeriod, tripRoadLimits, roadLimits, slice, speedLimit],
  );
  const shownTolls = useMemo(() => {
    if (!(longPeriod || slice) || !activeTrip) return tollPasses;
    return tripEvents(activeTrip, [], tollPasses).flatMap((e) => (e.kind === "toll" ? [e.toll] : []));
  }, [longPeriod, slice, activeTrip, tollPasses]);
  // The speed cameras the route went past; with one trip open, only that trip's.
  const speedCameraPasses = useSpeedCameras(selectedVehicleId, from, to);
  const shownCameras = useMemo(() => {
    if (!(longPeriod || slice) || !activeTrip) return speedCameraPasses;
    const start = new Date(activeTrip.startedAt).getTime();
    const end = new Date(activeTrip.endedAt).getTime();
    return speedCameraPasses.filter((c) => {
      const at = new Date(c.ts).getTime();
      return at >= start && at <= end;
    });
  }, [longPeriod, slice, activeTrip, speedCameraPasses]);

  if (fleetLoading) {
    return (
      <div className="flex h-full items-center justify-center text-slate-500 dark:text-slate-400">{t("common.loading")}</div>
    );
  }

  // The kilometres are those of the trips, which count every report: the route on screen is thinned and its straight lines fall short.
  // Only when the trips cannot be had is it measured along the route.
  const distance = tripsLoading ? "…" : `${(totals?.distanceKm ?? summary?.distanceKm ?? 0).toFixed(1)} km`;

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
      title={t("history.change")}
      className={`flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm sm:gap-2 sm:px-3.5 font-medium text-slate-700 shadow-sm hover:bg-slate-100 dark:bg-[#111729] dark:text-slate-200 dark:hover:bg-white/10 ${extra}`}
    >
      <CalendarDays className="h-4 w-4 text-blue-600 dark:text-blue-400" />
      <span className="whitespace-nowrap sm:hidden">{shortDayLabel(fromDay, toDay, locale)}</span>
      <span className="hidden sm:inline">{dayLabel(fromDay, toDay, locale)}</span>
      <span className="sr-only text-xs font-normal text-blue-600 sm:not-sr-only dark:text-blue-400">{t("history.change")}</span>
    </button>
  );

  const tollItems = tollTrips.map((trip) => (
    <li key={trip.toll} className={trip.entry.doubtful ? "text-slate-400 dark:text-slate-500" : undefined}>
      <span className="font-semibold tabular-nums">{trip.toll}</span> {trip.entry.name || t("history.tollUnnamed")} →{" "}
      {trip.exit ? trip.exit.name || t("history.tollUnnamed") : "…"}
      {trip.entry.doubtful && ` (${t("history.tollDoubtShort")})`}
    </li>
  ));
  const summarySection = (className: string) =>
    summary && (
      <section className={className}>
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
        <p className="text-sm font-semibold text-slate-900 tabular-nums dark:text-white">{distance}</p>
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
                {tollItems}
              </ul>
              <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">{t("history.tollCredit")}</p>
            </>
          )}
        </div>
      )}
      {speedCameraPasses.length > 0 && (
        <div className="col-span-2">
          <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-500">{t("history.speedCams")}</p>
          <p className="text-sm font-semibold text-slate-900 tabular-nums dark:text-white">{speedCameraPasses.length}</p>
          <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">{t("history.speedCamCredit")}</p>
        </div>
      )}
      </section>
    );
  const tripsList = (
    <TripsList
      expand={wide}
      trips={trips}
      activeIndex={activeTripIndex}
      onSelect={selectTrip}
      events={openTripEvents}
      eventsLoading={activeIncidents.loading}
      eventsFailed={activeIncidents.failed}
      onSelectEvent={selectTripEvent}
    />
  );
  const chart = <SpeedTimelineChart positions={shown} speedLimit={shownLimits} currentIndex={currentIndex} onSeek={handleSeek} />;
  const playbackBar = (compact: boolean) => (
    <PlaybackBar
      compact={compact}
      playing={playing}
      onTogglePlay={togglePlay}
      rate={rate}
      onRateChange={setRate}
      onStop={handleStop}
      currentIndex={currentIndex}
      total={shown.length}
      onSeek={handleSeek}
      currentSpeed={currentPosition?.speed ?? 0}
      speedLimit={shownLimits}
      onSpeedLimitChange={setSpeedLimit}
      currentTs={currentPosition?.ts ?? null}
    />
  );
  const card = "rounded-3xl bg-white shadow-lg shadow-slate-200/50 dark:bg-[#111729] dark:shadow-black/40";

  const stepButton = "rounded-full p-1.5 text-slate-700 disabled:opacity-30 dark:text-slate-200";
  // The header of the open map on a phone: back to the list, what is on the map, and the trip before or after.
  const mapHeader = (
    <div className="flex shrink-0 items-center gap-2 px-3 pt-3 sm:gap-3 sm:px-4">
      <button
        type="button"
        onClick={backToList}
        className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm dark:bg-[#111729] dark:text-slate-200"
      >
        <ArrowLeft className="h-4 w-4" />
        {t("history.tabTrips")}
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base leading-tight font-semibold text-slate-900 tabular-nums dark:text-white">
          {activeTrip ? `${time(activeTrip.startedAt)} → ${time(activeTrip.endedAt)}` : t(longPeriod ? "common.loading" : "history.wholeRoute")}
        </h1>
        <p className="truncate text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {activeTrip
            ? `${formatDateTime(activeTrip.startedAt, locale, { day: "numeric", month: "short" })} · ${formatDuration(activeTrip.durationS * 1000)} · ${activeTrip.distanceKm.toFixed(1)} km`
            : `${vehicle?.plate ?? vehicle?.name} · ${shortDayLabel(fromDay, toDay, locale)}`}
        </p>
      </div>
      {activeTrip && (
        <div className="flex shrink-0 items-center rounded-full bg-white shadow-sm dark:bg-[#111729]">
          <button type="button" className={stepButton} disabled={activeTrip.index <= 1} onClick={() => stepTrip(-1)} aria-label={t("history.prevTrip")}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-xs font-semibold text-slate-600 tabular-nums dark:text-slate-300">
            {activeTrip.index}/{trips.length}
          </span>
          <button type="button" className={stepButton} disabled={activeTrip.index >= trips.length} onClick={() => stepTrip(1)} aria-label={t("history.nextTrip")}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
  const stat = (label: string, value: string, warn = false) => (
    <div className="min-w-0">
      <p className="truncate text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-500">{label}</p>
      <p className={`truncate text-sm font-semibold tabular-nums ${warn ? "text-red-600 dark:text-red-400" : "text-slate-900 dark:text-white"}`}>{value}</p>
    </div>
  );

  // The route fills the screen. On a computer: the trips in their own column, the map beside it, and the summary, speed and playback along
  // the bottom. On a phone or a tablet: first the list of trips with the period's totals (and its tolls), and from it the map, as large as
  // the screen allows, with one row of playback under it.
  // Nothing but the map's own few buttons goes over the map.
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const page = (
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
      ) : !wide && !listShown ? (
        mapHeader
      ) : (
        // One row even on a phone: the date sits at the right of the plate (a fleet's name goes under the plate if it does not fit).
        <div className="flex shrink-0 items-center gap-2 px-3 pt-3 sm:gap-3 sm:px-4 lg:px-5">
          {backButton}
          <div className="min-w-0 flex-1">{vehicleTitle}</div>
          {dateButton("shrink-0")}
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
        <div className={`relative flex min-h-0 flex-1 flex-col gap-3 p-3 transition-opacity sm:p-4 lg:p-5 ${historyLoading ? "pointer-events-none opacity-50" : ""}`}>
          {mapOpened && (
          <div
            className={
              mapFull
                ? "app-wallpaper fixed inset-0 z-[60] flex overflow-hidden"
                : `flex min-h-56 flex-1 overflow-hidden rounded-3xl shadow-lg shadow-slate-300/40 lg:min-h-80 dark:shadow-black/40 ${listShown ? "invisible" : ""}`
            }
          >
            {wide && (
              <TripsColumn count={trips.length} open={tripsOpen} onToggle={toggleTrips}>
                {longPeriod && <p className="px-3 pb-1.5 text-[11px] text-slate-500 dark:text-slate-400">{t("history.oneTripHint")}</p>}
                {tripsList}
              </TripsColumn>
            )}
            <div className={`min-w-0 flex-1 transition-opacity ${longPeriod && tripHistoryLoading ? "opacity-50" : ""}`}>
              {shown.length >= 2 ? (
                <HistoryMapView
                  positions={shown}
                  currentPosition={currentPosition}
                  currentIndex={currentIndex}
                  speedLimit={shownLimits}
                  tolls={shownTolls}
                  speedCameras={shownCameras}
                  snapped={snapped}
                  frame={!wide || longPeriod}
                  fullscreen={mapFull}
                  onToggleFullscreen={toggleMapFull}
                  activeTrip={wide && !longPeriod ? activeTrip : null}
                  tripSignal={tripSignal}
                  focusIncident={focusIncident}
                  incidents={activeIncidents.incidents}
                  onIncidentSelect={(incident) => seekTo(incident.ts)}
                  onReplay={(incident) => {
                    // A few seconds before, to see how it came about.
                    seekTo(new Date(new Date(incident.ts).getTime() - REPLAY_LEAD_MS).toISOString());
                    play();
                  }}
                />
              ) : (
                <p className={`flex h-full items-center justify-center p-4 text-center text-sm text-slate-500 dark:text-slate-400 ${card}`}>
                  {tripsLoading || tripHistoryLoading ? t("history.loadingRoute") : t("history.notEnough")}
                </p>
              )}
            </div>
          </div>
          )}

          {wide ? (
            <aside className="grid shrink-0 grid-cols-2 items-stretch gap-3 xl:grid-cols-[1.25fr_1.3fr_1fr]">
              <div className="flex flex-col gap-3">{summarySection(`grid flex-1 grid-cols-2 content-start gap-x-4 gap-y-3 p-4 xl:grid-cols-4 ${card}`)}</div>
              <div className="flex flex-col gap-3 xl:contents">
                <section className={`p-4 ${card}`}>
                  <h2 className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-300">{t("history.speed")}</h2>
                  {chart}
                </section>
                <section className={`p-4 ${card}`}>{playbackBar(false)}</section>
              </div>
            </aside>
          ) : (
            <>
              {/* Under the map only playback: what happened in a trip is on its pins, so the map keeps the height. */}
              {!listShown && (
                <section className={`shrink-0 px-3 py-2.5 ${card}`}>
                  {playbackBar(true)}
                  {activeIncidents.failed && <p className="pt-1.5 text-[11px] text-amber-600 dark:text-amber-400">{t("history.eventsFailed")}</p>}
                </section>
              )}
              {/* The list stays in place while the map is open (hidden), so coming back finds it where it was left. */}
              <div className={`absolute inset-0 flex flex-col gap-3 p-3 sm:p-4 ${listShown ? "" : "invisible"}`}>
                <section className={`shrink-0 space-y-3 p-3 ${card}`}>
                  <div className="grid grid-cols-4 gap-2">
                    {stat(t("history.distance"), distance)}
                    {stat(t("history.tabTrips"), tripsLoading ? "…" : String(totals?.trips ?? 0))}
                    {stat(t("history.statDriving"), tripsLoading ? "…" : formatDuration((totals?.durationS ?? 0) * 1000))}
                    {stat(t("history.statSpeeding"), String(speeding.stretches), speeding.stretches > 0)}
                  </div>
                  {canSeeTolls && tollTrips.length > 0 && (
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-slate-900 dark:text-white [&::-webkit-details-marker]:hidden">
                        <span className="tabular-nums">
                          {t("history.tolls")}: {tollsPaid}
                          {tollsDoubtful > 0 && <span className="font-normal text-slate-400"> · {t("history.tollDoubts", { n: tollsDoubtful })}</span>}
                        </span>
                        <ChevronRight className="h-4 w-4 text-slate-400 transition group-open:rotate-90" />
                      </summary>
                      <ul className="styled-scrollbar mt-1 max-h-24 space-y-0.5 overflow-y-auto text-xs text-slate-600 dark:text-slate-300">{tollItems}</ul>
                      <p className="mt-1 text-[10px] text-slate-400 dark:text-slate-500">{t("history.tollCredit")}</p>
                    </details>
                  )}
                  {speedCameraPasses.length > 0 && (
                    <p className="text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
                      {t("history.speedCams")}: {speedCameraPasses.length}
                      <span className="block text-[10px] font-normal text-slate-400 dark:text-slate-500">{t("history.speedCamCredit")}</span>
                    </p>
                  )}
                  {longPeriod ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t("history.oneTripHint")}</p>
                  ) : (
                    <button type="button" onClick={() => openMap("tutto")} className="brand-button flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold">
                      <Route className="h-4 w-4" />
                      {t("history.wholeRoute")}
                    </button>
                  )}
                </section>
                <section className={`flex min-h-0 flex-1 flex-col overflow-hidden pt-1.5 ${card}`}>
                  {tripsLoading ? <p className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{t("common.loading")}</p> : tripsList}
                </section>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
  // One Google provider around the whole screen: the map, and the lists that turn places into addresses (on a phone they come before the map).
  return apiKey ? <MapsProvider apiKey={apiKey}>{page}</MapsProvider> : page;
}

/** Quick ways in, so the usual periods are one tap: each goes straight to the route. */
const QUICK_PERIODS: Array<{ label: MessageKey; days: number; yesterday?: boolean }> = [
  { label: "history.today", days: 1 },
  { label: "history.yesterday", days: 1, yesterday: true },
  { label: "history.last7", days: 7 },
  { label: "history.last30", days: 30 },
  { label: "history.last3m", days: 91 },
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
  const days = start && last ? daysBetween(start, last) : 0;
  // The step has its own "Veicoli" button: the hub's bar above it would repeat it and push "Vedi percorso" down the screen.
  useHideHubBar();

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
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-white/10">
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
