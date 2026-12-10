import { Eye, MapPin, X } from "lucide-react";
import { useAddress } from "../../hooks/useAddress";
import { useLanguage } from "../../i18n";
import type { SpeedCameraPass } from "../../lib/speedCameras";
import { formatDateTime, formatTime } from "../../lib/time";
import type { Position } from "../../lib/types";

/** A report further than this from the moment of the pass says nothing about how fast the vehicle was going there. */
const MAX_GAP_MS = 2 * 60_000;

/** How fast the vehicle was going when it went past: the speed of the report nearest in time to the pass (null when none is close enough). */
function speedAtPass(positions: Position[], ts: string): number | null {
  const at = new Date(ts).getTime();
  let best: Position | null = null;
  let bestGap = Infinity;
  for (const p of positions) {
    const gap = Math.abs(new Date(p.ts).getTime() - at);
    if (gap < bestGap) {
      best = p;
      bestGap = gap;
    }
  }
  return best && bestGap <= MAX_GAP_MS ? Math.round(best.speed) : null;
}

/** What a speed camera pin opens: the limit it enforces (as the road sign shows it), how fast the vehicle went past it, when, and where. */
export function SpeedCameraCard({
  camera,
  positions,
  onClose,
}: {
  camera: SpeedCameraPass;
  positions: Position[];
  onClose: () => void;
}) {
  const { t, locale, language } = useLanguage();
  const address = useAddress(camera.lat, camera.lng, language);
  const limit = camera.maxspeed;
  const speed = speedAtPass(positions, camera.ts);
  const over = limit && speed !== null ? speed - limit : 0;

  return (
    <div className="space-y-2 rounded-2xl bg-white p-3 text-slate-900 shadow-xl shadow-slate-900/20 dark:bg-[#111729] dark:text-white">
      <div className="flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-600 text-white">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-5 w-5"
            aria-hidden
          >
            <rect x="4" y="3" width="16" height="10" rx="2" />
            <circle cx="12" cy="8" r="2.2" />
            <path d="M12 13v7h6" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-tight font-semibold">
            {t("history.speedCam")}
          </p>
          <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {formatDateTime(camera.ts, locale, {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}{" "}
            · {formatTime(camera.ts, locale)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("common.close")}
          className="-mt-1 -mr-1 rounded-full p-1 text-slate-400 hover:bg-slate-900/5 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="rounded-xl bg-slate-100 px-3 py-2 dark:bg-white/5">
        <div className="flex items-center justify-between gap-3">
          {limit ? (
            <span
              role="img"
              aria-label={t("incident.limitSign", { limit })}
              title={t("incident.limitSign", { limit })}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-[5px] border-red-600 bg-white text-base font-extrabold text-slate-900 tabular-nums"
            >
              {limit}
            </span>
          ) : (
            <p className="text-sm font-semibold">
              {t("history.speedCamNoLimit")}
            </p>
          )}
          {speed !== null && (
            <div className="text-right leading-tight whitespace-nowrap">
              <p className="text-2xl leading-none font-bold tabular-nums">
                {speed}
                <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  km/h
                </span>
              </p>
              <p
                className={`text-[11px] font-semibold ${over > 0 ? "text-red-600 dark:text-red-400" : "text-slate-500 dark:text-slate-400"}`}
              >
                {over > 0
                  ? `+${over} km/h · ${t("incident.over", { pct: Math.round((100 * over) / limit!) })}`
                  : t("history.speedCamPassed")}
              </p>
            </div>
          )}
        </div>
      </div>

      {camera.name && (
        <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
          {camera.name}
        </p>
      )}

      <p className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-300">
        <MapPin className="mt-px h-3.5 w-3.5 shrink-0 text-slate-400" />
        <span className="line-clamp-2">
          {address ?? t("detail.addressLoading")}
        </span>
      </p>

      <a
        className="flex items-center justify-center gap-1.5 rounded-full bg-slate-100 px-3 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-200 active:scale-95 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"
        href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${camera.lat},${camera.lng}`}
        target="_blank"
        rel="noreferrer"
      >
        <Eye className="h-3.5 w-3.5" />
        Street View
      </a>
    </div>
  );
}
