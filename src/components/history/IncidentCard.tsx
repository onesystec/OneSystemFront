import { useMap } from "@vis.gl/react-google-maps";
import { ArrowDownToLine, ArrowUpFromLine, CornerUpRight, Eye, Gauge, MapPin, Play, X } from "lucide-react";
import { useAddress } from "../../hooks/useAddress";
import { useLanguage } from "../../i18n";
import { INCIDENT_COLORS, INCIDENT_LABELS, type Incident, type IncidentType } from "../../lib/drivingBehavior";
import { formatDateTime, formatTime } from "../../lib/time";

const ICONS: Record<IncidentType, typeof Gauge> = {
  speeding: Gauge,
  harshBraking: ArrowDownToLine,
  harshAcceleration: ArrowUpFromLine,
  harshCornering: CornerUpRight,
};

/** The speed in large figures, and beside it what makes it an event: the limit as the road sign shows it and how far over, how much speed
 * was lost or gained, or how sharp the turn was. A server that sends no numbers leaves only its own sentence. */
function Figures({ incident }: { incident: Incident }) {
  const { t } = useLanguage();
  const { speed, fromSpeed, speedLimit, angleDelta, type } = incident;
  if (speed === undefined) return <p className="text-sm font-semibold">{incident.detail}</p>;
  const color = INCIDENT_COLORS[type];
  const big = (value: string, unit: string) => (
    <p className="text-2xl leading-none font-bold tabular-nums">
      {value}
      <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">{unit}</span>
    </p>
  );
  const aside = (value: string, label: string) => (
    <p className="text-right leading-tight whitespace-nowrap">
      <span className="block text-sm font-bold tabular-nums" style={{ color }}>
        {value}
      </span>
      <span className="block text-[11px] text-slate-500 dark:text-slate-400">{label}</span>
    </p>
  );

  if (type === "speeding") {
    const over = speedLimit ? speed - speedLimit : 0;
    return (
      <div className="flex items-center justify-between gap-3">
        {/* The server gives one event per stretch over the limit: its fastest moment, at the time the stretch began. */}
        {big(String(speed), "km/h max")}
        {speedLimit ? (
          <>
            <span
              role="img"
              aria-label={t("incident.limitSign", { limit: speedLimit })}
              title={t("incident.limitSign", { limit: speedLimit })}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-4 border-red-600 bg-white text-sm font-extrabold text-slate-900 tabular-nums"
            >
              {speedLimit}
            </span>
            {over > 0 && aside(`+${over} km/h`, t("incident.over", { pct: Math.round((100 * over) / speedLimit) }))}
          </>
        ) : null}
      </div>
    );
  }
  if (type === "harshCornering") {
    return (
      <div className="flex items-center justify-between gap-3">
        {big(String(speed), "km/h")}
        {aside(`${angleDelta ?? 0}°`, t("incident.turn"))}
      </div>
    );
  }
  const before = fromSpeed ?? 0;
  const change = speed - before;
  return (
    <div className="flex items-center justify-between gap-3">
      {big(`${before} → ${speed}`, "km/h")}
      {aside(`${change > 0 ? "+" : "−"}${Math.abs(change)} km/h`, t(type === "harshBraking" ? "incident.braking" : "incident.accelerating"))}
    </div>
  );
}

/** What a pin on the route opens: what happened and when, the figures, the street, and a way to watch it again or look at the place. */
export function IncidentCard({ incident, onClose, onReplay }: { incident: Incident; onClose: () => void; onReplay?: (incident: Incident) => void }) {
  const { t, locale, language } = useLanguage();
  const map = useMap();
  const address = useAddress(incident.lat, incident.lng, language);
  const Icon = ICONS[incident.type];
  const button = "flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs whitespace-nowrap font-semibold transition active:scale-95";

  return (
    <div className="space-y-2 rounded-2xl bg-white p-3 text-slate-900 shadow-xl shadow-slate-900/20 dark:bg-[#111729] dark:text-white">
      <div className="flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white" style={{ background: INCIDENT_COLORS[incident.type] }}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-tight font-semibold">{t(INCIDENT_LABELS[incident.type])}</p>
          <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {formatDateTime(incident.ts, locale, { weekday: "short", day: "numeric", month: "short" })} · {formatTime(incident.ts, locale)}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("common.close")} className="-mt-1 -mr-1 rounded-full p-1 text-slate-400 hover:bg-slate-900/5 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="rounded-xl bg-slate-100 px-3 py-2 dark:bg-white/5">
        <Figures incident={incident} />
      </div>

      <p className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-300">
        <MapPin className="mt-px h-3.5 w-3.5 shrink-0 text-slate-400" />
        <span className="line-clamp-2">{address ?? t("detail.addressLoading")}</span>
      </p>

      <div className="flex gap-2">
        {onReplay && (
          <button
            type="button"
            className={`brand-button ${button}`}
            onClick={() => {
              // Close enough to see the manoeuvre, whatever the map was showing.
              if (map) {
                map.panTo({ lat: incident.lat, lng: incident.lng });
                if ((map.getZoom() ?? 0) < 16) map.setZoom(16);
              }
              onReplay(incident);
            }}
          >
            <Play className="h-3.5 w-3.5" />
            {t("incident.replay")}
          </button>
        )}
        <a
          className={`${button} bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20`}
          href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${incident.lat},${incident.lng}`}
          target="_blank"
          rel="noreferrer"
        >
          <Eye className="h-3.5 w-3.5" />
          Street View
        </a>
      </div>
    </div>
  );
}
