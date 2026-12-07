import { CheckCircle2, Clock, MapPin, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAddress } from "../../hooks/useAddress";
import { useLanguage, useT } from "../../i18n";
import { INCIDENT_COLORS, INCIDENT_LABELS, incidentDetail, type Incident } from "../../lib/drivingBehavior";
import { formatDuration } from "../../lib/geo";
import { fleetDayOf, formatDateTime, formatTime } from "../../lib/time";
import type { TollPass } from "../../lib/tolls";
import type { Trip } from "../../lib/types";

/** Whether the element has been on screen (inside its scrolling list) at any time: addresses are only asked for rows that were seen. */
function useSeen<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || seen) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: "80px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen]);
  return [ref, seen];
}

function Place({ lat, lng, seen, label }: { lat: number; lng: number; seen: boolean; label: string }) {
  const { language } = useLanguage();
  const address = useAddress(seen ? lat : null, seen ? lng : null, language);
  if (!address) return null;
  return (
    <p className="flex items-start gap-1 text-[11px] text-slate-500 dark:text-slate-400">
      {label && <span className="font-semibold text-slate-400 dark:text-slate-500">{label}</span>}
      <span className="min-w-0 truncate">{address}</span>
    </p>
  );
}

function TripRow({ trip, active, onSelect }: { trip: Trip; active: boolean; onSelect: () => void }) {
  const t = useT();
  const { locale } = useLanguage();
  const [ref, seen] = useSeen<HTMLButtonElement>();
  return (
    <button
      ref={ref}
      type="button"
      onClick={onSelect}
      className={`w-full rounded-xl px-2.5 py-2 text-left transition ${
        active ? "bg-blue-500/15 ring-1 ring-blue-400/50" : "hover:bg-slate-900/5 dark:hover:bg-white/10"
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-900/10 px-1 text-[10px] font-bold text-slate-700 tabular-nums dark:bg-white/15 dark:text-slate-200">
          {trip.index}
        </span>
        <span className="text-sm font-semibold text-slate-900 tabular-nums dark:text-white">
          {formatTime(trip.startedAt, locale)} → {formatTime(trip.endedAt, locale)}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-slate-600 tabular-nums dark:text-slate-300">
        {formatDuration(trip.durationS * 1000)} · {trip.distanceKm.toFixed(1)} km · {t("history.tripMax", { speed: trip.maxSpeed })}
      </p>
      <Place lat={trip.from.lat} lng={trip.from.lng} seen={seen} label={t("history.tripFrom")} />
      <Place lat={trip.to.lat} lng={trip.to.lng} seen={seen} label={t("history.tripTo")} />
    </button>
  );
}

/** What happened in a trip, in the order it happened: speeding and harsh manoeuvres, and the toll stations gone through. */
export type TripEvent = { kind: "incident"; ts: string; incident: Incident } | { kind: "toll"; ts: string; toll: TollPass };

/** The events of the opened trip, merged with its toll stations. */
export function tripEvents(trip: Trip, incidents: readonly Incident[], tolls: readonly TollPass[]): TripEvent[] {
  const start = new Date(trip.startedAt).getTime();
  const end = new Date(trip.endedAt).getTime();
  const inTrip = (ts: string) => {
    const at = new Date(ts).getTime();
    return at >= start && at <= end;
  };
  return [
    ...incidents.filter((i) => inTrip(i.ts)).map((incident): TripEvent => ({ kind: "incident", ts: incident.ts, incident })),
    ...tolls.filter((toll) => inTrip(toll.ts)).map((toll): TripEvent => ({ kind: "toll", ts: toll.ts, toll })),
  ].sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime());
}

function EventRow({ event, onSelect }: { event: TripEvent; onSelect: () => void }) {
  const t = useT();
  const { locale } = useLanguage();
  const [ref, seen] = useSeen<HTMLButtonElement>();
  const place = event.kind === "incident" ? event.incident : event.toll;
  const color = event.kind === "incident" ? INCIDENT_COLORS[event.incident.type] : "#f59e0b";
  const title =
    event.kind === "incident"
      ? t(INCIDENT_LABELS[event.incident.type])
      : `${t("history.toll")} · ${t(event.toll.kind === "entry" ? "history.tollEntry" : "history.tollExit")}`;
  const detail = event.kind === "incident" ? incidentDetail(t, event.incident) : event.toll.name || t("history.tollUnnamed");
  return (
    <button ref={ref} type="button" onClick={onSelect} className="flex w-full items-start gap-2 rounded-lg px-2 py-1 text-left hover:bg-slate-900/5 dark:hover:bg-white/10">
      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{title}</span>
          <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">{formatTime(event.ts, locale)}</span>
        </span>
        <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">{detail}</span>
        <Place lat={place.lat} lng={place.lng} seen={seen} label="" />
      </span>
    </button>
  );
}

/** Under the opened trip: its events, or why there are none yet. */
function TripEvents({ events, loading, failed, onSelect }: { events: TripEvent[]; loading: boolean; failed: boolean; onSelect: (event: TripEvent) => void }) {
  const t = useT();
  return (
    <div className="mx-2 mb-1 border-l-2 border-blue-400/40 pl-2">
      {loading && <p className="px-2 py-1 text-[11px] text-slate-500 dark:text-slate-400">{t("history.eventsLoading")}</p>}
      {failed && <p className="px-2 py-1 text-[11px] text-amber-600 dark:text-amber-400">{t("history.eventsFailed")}</p>}
      {!loading && !failed && events.length === 0 && (
        <p className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {t("history.eventsNone")}
        </p>
      )}
      {!loading && events.length > 0 && <p className="px-2 py-0.5 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">{t("history.events", { count: events.length })}</p>}
      {!loading && events.map((event, i) => <EventRow key={`${event.ts}-${i}`} event={event} onSelect={() => onSelect(event)} />)}
    </div>
  );
}

/**
 * The trips of the period beside the route, newest day first (like the rest of the list, newest trip first within a day): when each began
 * and ended, how long and how far, the stops between them and where they started and ended. A trip opens on the map and in playback, and shows what happened in it.
 */
export function TripsPanel({
  trips,
  activeIndex,
  onSelect,
  onClose,
  events,
  eventsLoading,
  eventsFailed,
  onSelectEvent,
}: {
  trips: Trip[];
  activeIndex: number | null;
  onSelect: (trip: Trip) => void;
  onClose: () => void;
  /** What happened in the opened trip. */
  events: TripEvent[];
  eventsLoading: boolean;
  eventsFailed: boolean;
  onSelectEvent: (event: TripEvent) => void;
}) {
  const t = useT();
  const { locale } = useLanguage();

  const days = useMemo(() => {
    const byDay = new Map<string, Trip[]>();
    for (const trip of trips) {
      const day = fleetDayOf(trip.startedAt);
      byDay.set(day, [...(byDay.get(day) ?? []), trip]);
    }
    return [...byDay]
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .map(([day, list]) => ({
        day,
        trips: list.slice().reverse(),
        km: list.reduce((sum, trip) => sum + trip.distanceKm, 0),
        durationS: list.reduce((sum, trip) => sum + trip.durationS, 0),
      }));
  }, [trips]);

  return (
    // The glass class sets its own position, so the placing is on a wrapper.
    <div className="absolute inset-x-2 bottom-2 z-20 flex max-h-[68%] sm:inset-x-auto sm:top-14 sm:bottom-auto sm:left-3 sm:max-h-[calc(100%-4.5rem)] sm:w-[19rem]">
      <div className="glass flex min-h-0 w-full flex-col rounded-2xl">
      <div className="flex shrink-0 items-center justify-between px-3.5 py-2.5">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">{t("history.trips", { count: trips.length })}</p>
        <button type="button" onClick={onClose} aria-label={t("common.close")} className="rounded-full p-1 text-slate-500 hover:bg-slate-900/10 dark:text-slate-300 dark:hover:bg-white/10">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="styled-scrollbar min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
        {days.map((group) => (
          <section key={group.day} className="mb-1">
            <p className="sticky top-0 z-[1] flex items-center justify-between rounded-lg bg-white/70 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase backdrop-blur dark:bg-[#111729]/80 dark:text-slate-400">
              <span>{formatDateTime(`${group.day}T12:00:00Z`, locale, { weekday: "short", day: "numeric", month: "short" })}</span>
              <span className="font-medium normal-case tabular-nums">
                {t("history.tripsDay", { count: group.trips.length, km: group.km.toFixed(1), time: formatDuration(group.durationS * 1000) })}
              </span>
            </p>
            {group.trips.map((trip) => (
              <div key={trip.index}>
                <TripRow trip={trip} active={trip.index === activeIndex} onSelect={() => onSelect(trip)} />
                {trip.index === activeIndex && <TripEvents events={events} loading={eventsLoading} failed={eventsFailed} onSelect={onSelectEvent} />}
                {trip.stoppedBeforeS !== null && fleetDayOf(trip.startedAt) === group.day && trip.index > 1 && trip.stoppedBeforeS >= 60 && (
                  <p className="flex items-center gap-1 px-4 py-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                    <Clock className="h-3 w-3" />
                    {t("history.tripStopped", { time: formatDuration(trip.stoppedBeforeS * 1000) })}
                  </p>
                )}
              </div>
            ))}
          </section>
        ))}
        {trips.length === 0 && (
          <p className="flex items-center gap-1.5 px-3 py-4 text-xs text-slate-500 dark:text-slate-400">
            <MapPin className="h-3.5 w-3.5" />
            {t("history.tripsNone")}
          </p>
        )}
      </div>
      </div>
    </div>
  );
}
