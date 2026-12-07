import { MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { useLiveAddress } from "../../hooks/useLiveAddress";
import { useLanguage } from "../../i18n";
import { formatRelativeTime } from "../../lib/relativeTime";
import { fleetDayOf, fleetToday, formatDateTime, formatTime } from "../../lib/time";
import type { Position } from "../../lib/types";
import { MapsProvider } from "../MapsProvider";

function Address({ position, moving }: { position: Position; moving: boolean }) {
  const { t, language } = useLanguage();
  const address = useLiveAddress(position.lat, position.lng, moving, language);
  return (
    <p className="flex items-start gap-1.5 text-sm text-slate-700 dark:text-slate-200">
      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
      <span className={`min-w-0 ${address ? "" : "text-slate-400 dark:text-slate-500"}`}>{address ?? t("detail.addressLoading")}</span>
    </p>
  );
}

/** Where the vehicle is and how fresh that is: the street, the speed while it moves, and when it last reported. */
export function LiveStatus({ position, moving }: { position: Position; moving: boolean }) {
  const { t, locale } = useLanguage();
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  // "20s ago" has to keep counting even when a parked vehicle sends nothing new.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  const time =
    fleetDayOf(position.ts) === fleetToday()
      ? formatTime(position.ts, locale)
      : formatDateTime(position.ts, locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="flex items-start gap-3">
      {moving && (
        <p className="shrink-0 rounded-xl bg-emerald-500/10 px-2.5 py-1 text-center leading-none">
          <span className="block text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">{Math.round(position.speed)}</span>
          <span className="text-[10px] font-semibold text-emerald-700/70 dark:text-emerald-400/70">km/h</span>
        </p>
      )}
      <div className="min-w-0 flex-1">
        {apiKey && (
          <MapsProvider apiKey={apiKey}>
            <Address position={position} moving={moving} />
          </MapsProvider>
        )}
        <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">{t("detail.updated", { when: formatRelativeTime(position.ts, t), time })}</p>
      </div>
    </div>
  );
}
