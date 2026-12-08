import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useFleet } from "../context/FleetContext";
import { getVehicleDriver } from "../lib/api";
import { canShareLive } from "../lib/canShareLive";
import { plateBesides } from "../lib/plate";
import { ShareDialog } from "./share/ShareDialog";
import { EtaInput, EtaResult } from "./VehicleEta";
import { VehicleStatusBadge } from "./StatusBadge";
import { LiveStatus } from "./vehicle/LiveStatus";
import { ScoreLink, TodayTrips } from "./vehicle/TodayAndScore";
import { Check, History, IdCard, Navigation, Phone, Share2, X, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { useT } from "../i18n";
import { type Position, type Vehicle, type VehicleDriver, type VehicleEta } from "../lib/types";
import { isIdling, thresholdsFromSettings, vehicleStatus } from "../lib/vehicleStatus";

interface VehicleDetailPanelProps {
  vehicle: Vehicle;
  position: Position | null;
  onClose: () => void;
  /** The road ahead to a searched destination, to draw on the map (null: none). */
  onRoute?: (route: VehicleEta | null) => void;
}

const ACTION_CLASS =
  "flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-1 py-2 text-[11px] font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 active:scale-95 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

/** One shortcut of the panel's row of actions: an in-app link, an external one (`href`) or a button. */
function Action({ icon: Icon, label, title, to, href, onClick }: { icon: LucideIcon; label: string; title?: string; to?: string; href?: string; onClick?: () => void }) {
  const body = (
    <>
      <Icon className="h-[18px] w-[18px] shrink-0 text-slate-500 dark:text-slate-400" />
      <span className="w-full truncate text-center">{label}</span>
    </>
  );
  if (to)
    return (
      <Link to={to} title={title ?? label} className={ACTION_CLASS}>
        {body}
      </Link>
    );
  if (href)
    return (
      <a href={href} title={title ?? label} target={href.startsWith("tel:") ? undefined : "_blank"} rel="noreferrer" className={ACTION_CLASS}>
        {body}
      </a>
    );
  return (
    <button type="button" onClick={onClick} title={title ?? label} className={ACTION_CLASS}>
      {body}
    </button>
  );
}

/** Sends where the vehicle is now to someone: the phone's share sheet, or the link on the clipboard where there is none. */
function ShareAction({ name, lat, lng }: { name: string; lat: number; lng: number }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    try {
      if (navigator.share) await navigator.share({ title: t("detail.shareTitle", { name }), url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      // closed without sharing, or the browser would not let it: nothing to say
    }
  }
  return <Action icon={copied ? Check : Share2} label={t(copied ? "detail.shareCopied" : "detail.share")} onClick={() => void share()} />;
}

export function VehicleDetailPanel({ vehicle, position, onClose, onRoute }: VehicleDetailPanelProps) {
  const t = useT();
  const { currentUser } = useAuth();
  const { devices, settings } = useFleet();
  const lastSeenAt = devices.find((d) => d.id === vehicle.deviceId)?.lastSeenAt ?? null;
  const status = vehicleStatus(position ?? undefined, lastSeenAt, thresholdsFromSettings(settings));
  // Trip history is behind Historial and Analíticas; an account with neither doesn't get the shortcut.
  const hasAccess = (...modules: string[]) =>
    currentUser?.role === "owner" ||
    currentUser?.role === "admin" ||
    !!currentUser?.modules.some((m) => modules.includes(m));
  const canSeeHistory = hasAccess("historial");
  // Who drove it lately is about people: it needs the Conducción section.
  const canSeeDriver = hasAccess("conduccion");
  // The profile holds the vehicle's data, its km and its maintenance.
  const canSeeProfile = hasAccess("vehiculos", "mantenimiento");
  const [driver, setDriver] = useState<VehicleDriver | null>(null);
  const [sharing, setSharing] = useState(false);
  const [eta, setEta] = useState<{ eta: VehicleEta | null; error: string | null; loading: boolean }>({
    eta: null,
    error: null,
    loading: false,
  });
  // Another vehicle, or the panel closing: the answer (and the line on the map) about the previous one no longer applies.
  useEffect(() => {
    setEta({ eta: null, error: null, loading: false });
    setSharing(false);
    return () => onRoute?.(null);
  }, [vehicle.id]); // eslint-disable-line react-hooks/exhaustive-deps
  function showResult(result: { eta: VehicleEta | null; error: string | null; loading: boolean }) {
    setEta(result);
    onRoute?.(result.eta);
  }
  const phone = driver?.driver?.phone ?? null;
  useEffect(() => {
    setDriver(null);
    if (!canSeeDriver) return;
    let cancelled = false;
    getVehicleDriver(vehicle.id)
      .then((d) => !cancelled && setDriver(d))
      .catch(() => undefined); // an identification that fails is simply not shown
    return () => {
      cancelled = true;
    };
  }, [vehicle.id, canSeeDriver]);

  return (
    <div
      data-vehicle-panel
      className="styled-scrollbar absolute inset-x-0 bottom-[var(--map-inset-bottom,0px)] z-20 max-h-[55vh] space-y-3 overflow-y-auto rounded-t-3xl border border-white bg-white p-4 shadow-xl shadow-slate-300/30 sm:inset-x-auto sm:top-[calc(var(--map-inset,0px)+1rem)] sm:right-4 sm:bottom-auto sm:max-h-[calc(100%-2rem-var(--map-inset,0px)-var(--map-inset-bottom,0px))] sm:w-80 sm:rounded-3xl dark:border-white/10 dark:bg-[#111729] dark:shadow-black/40"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate font-semibold text-slate-900 dark:text-white">{vehicle.name}</h2>
          {plateBesides(vehicle.name, vehicle.plate) && <p className="text-xs text-slate-500 dark:text-slate-400">{vehicle.plate}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <VehicleStatusBadge status={status} idling={isIdling(position ?? undefined)} />
          <button
            onClick={onClose}
            className="-m-1 rounded-full p-1.5 text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-white"
            aria-label={t("detail.close")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {position ? (
        <LiveStatus key={`live-${vehicle.id}`} position={position} moving={status === "moving"} />
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("detail.noPositions")}</p>
      )}

      {driver?.driver && (
        <div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-slate-500 dark:text-slate-400">{t("detail.driver")}</span>
            <span className="text-sm font-medium text-slate-900 dark:text-white">
              {driver.driver.name}
              {driver.confidence === "low" && (
                <span className="ml-1 text-xs font-normal text-slate-400">({t("detail.driverProbable")})</span>
              )}
            </span>
          </div>
          {driver.others.length > 0 && (
            <p className="mt-0.5 text-right text-xs text-slate-400 dark:text-slate-500">
              {t(driver.source === "driver" ? "detail.driverAlsoWith" : "detail.driverAlso")}:{" "}
              {driver.others.map((o) => o.name).join(", ")}
            </p>
          )}
          {driver.beaconDriver && (
            <p className="mt-0.5 text-right text-xs text-amber-600 dark:text-amber-400">
              {t("detail.beaconHeard", { name: driver.beaconDriver.name })}
            </p>
          )}
        </div>
      )}

      <div className="flex gap-1.5">
        {canSeeHistory && <Action icon={History} label={t("detail.history")} title={t("detail.tripHistory")} to={`/vehiculos?tab=storico&vehicle=${vehicle.id}`} />}
        {phone && <Action icon={Phone} label={t("detail.call")} title={driver?.driver?.name} href={`tel:${phone}`} />}
        {position && <Action icon={Navigation} label={t("detail.navigateShort")} title={t("detail.navigate")} href={`https://www.google.com/maps/dir/?api=1&destination=${position.lat},${position.lng}`} />}
        {canShareLive(currentUser) ? (
          <Action icon={Share2} label={t("detail.share")} onClick={() => setSharing(true)} />
        ) : (
          position && <ShareAction name={vehicle.plate ?? vehicle.name} lat={position.lat} lng={position.lng} />
        )}
        {canSeeProfile && <Action icon={IdCard} label={t("detail.profileShort")} title={t("detail.profile")} to={`/vehiculos/${vehicle.id}`} />}
      </div>

      {position && (
        <div className="grid grid-cols-2 gap-2">
          <EtaInput key={vehicle.id} vehicleId={vehicle.id} wide onResult={showResult} />
          <EtaResult {...eta} onClear={() => showResult({ eta: null, error: null, loading: false })} />
        </div>
      )}

      {canSeeHistory && position && <TodayTrips key={`today-${vehicle.id}`} vehicleId={vehicle.id} />}
      {canSeeDriver && position && <ScoreLink key={`score-${vehicle.id}`} vehicleId={vehicle.id} />}
      {sharing && <ShareDialog vehicleId={vehicle.id} name={vehicle.plate ?? vehicle.name} point={position} onClose={() => setSharing(false)} />}
    </div>
  );
}
