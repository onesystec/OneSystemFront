import { ColorScheme, Map, Marker, RenderingType, useMap } from "@vis.gl/react-google-maps";
import { LocateFixed } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { MapsProvider } from "../components/MapsProvider";
import { useTheme } from "../context/ThemeContext";
import { useLanguage } from "../i18n";
import { ApiError, getLiveShare, type LiveShare } from "../lib/api";
import { MAP_ID } from "../lib/mapConfig";
import { getVehicleIcon } from "../lib/markerIcon";
import { formatAgeInMinutes } from "../lib/relativeTime";
import { formatDateTime } from "../lib/time";
import type { Position } from "../lib/types";

const REFRESH_MS = 10_000;

/** Keeps the vehicle in the middle until the person moves the map themselves. */
function Follow({ lat, lng, following }: { lat: number; lng: number; following: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (map && following) map.panTo({ lat, lng });
  }, [map, lat, lng, following]);
  return null;
}

/** What whoever received a tracking link sees: one vehicle on the map, with no account and nothing else of the fleet. */
export function LiveSharePage() {
  const { t, locale } = useLanguage();
  const { theme } = useTheme();
  const token = useLocation().hash.slice(1);
  const [share, setShare] = useState<LiveShare | null>(null);
  const [ended, setEnded] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const [following, setFollowing] = useState(true);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    async function ask() {
      try {
        const answer = await getLiveShare(token);
        if (stopped) return;
        setShare(answer);
        setUnreachable(false);
      } catch (err) {
        if (stopped) return;
        // Gone for good: the link ran out, was cancelled or never was.
        if (err instanceof ApiError && err.status === 404) return setEnded(true);
        setUnreachable(true);
      }
      timer = window.setTimeout(ask, REFRESH_MS);
    }
    setShare(null);
    setEnded(false);
    if (token) void ask();
    else setEnded(true);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [token]);

  if (ended || !share) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6 text-center">
        <div className="max-w-sm">
          <p className="text-lg font-semibold text-slate-900 dark:text-white">{t(ended ? "live.ended" : unreachable ? "live.unreachable" : "common.loading")}</p>
          {ended && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t("live.endedHint")}</p>}
        </div>
      </div>
    );
  }

  const { position } = share;
  const moving = !!position && position.speed > 0;
  return (
    <div className="flex h-dvh flex-col">
      <header className="border-b border-slate-200 bg-white px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] dark:border-white/10 dark:bg-[#111729]">
        <div className="flex items-center justify-between gap-3">
          <h1 className="truncate text-lg font-semibold text-slate-900 dark:text-white">{share.vehicle}</h1>
          {position && (
            <span className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-semibold ${moving ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"}`}>
              {moving ? `${Math.round(position.speed)} km/h` : t("vehicles.filterStopped")}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {unreachable ? t("live.unreachable") : position ? t("vehicles.lastData", { when: formatAgeInMinutes(position.ts, t) }) : t("live.noPosition")}
          {" · "}
          {t("share.until", { when: formatDateTime(share.expiresAt, locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) })}
        </p>
      </header>

      <div className="relative min-h-0 flex-1">
        {position ? (
          <MapsProvider apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY}>
            <Map
              key={theme}
              className="h-full"
              defaultCenter={{ lat: position.lat, lng: position.lng }}
              defaultZoom={15}
              gestureHandling="greedy"
              disableDefaultUI
              zoomControl
              mapId={MAP_ID}
              renderingType={RenderingType.VECTOR}
              colorScheme={theme === "dark" ? ColorScheme.DARK : ColorScheme.LIGHT}
              onDragstart={() => setFollowing(false)}
            >
              <Follow lat={position.lat} lng={position.lng} following={following} />
              <Marker
                position={{ lat: position.lat, lng: position.lng }}
                title={share.vehicle}
                icon={getVehicleIcon({ speed: position.speed, angle: position.angle, ioData: {} } as unknown as Position, 1, true)}
              />
            </Map>
          </MapsProvider>
        ) : (
          <p className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">{t("live.noPosition")}</p>
        )}
        {position && !following && (
          <button
            type="button"
            onClick={() => setFollowing(true)}
            className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg dark:bg-blue-600"
          >
            <LocateFixed className="h-4 w-4" />
            {t("live.recenter")}
          </button>
        )}
      </div>
    </div>
  );
}
