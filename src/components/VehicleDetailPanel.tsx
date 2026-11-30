import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { getVehicleDriver } from "../lib/api";
import { EtaInput, EtaResult } from "./VehicleEta";
import { History, IdCard, Navigation, Phone, X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useT } from "../i18n";
import { type Position, type Vehicle, type VehicleDriver, type VehicleEta } from "../lib/types";

interface VehicleDetailPanelProps {
  vehicle: Vehicle;
  position: Position | null;
  onClose: () => void;
  /** The road ahead to a searched destination, to draw on the map (null: none). */
  onRoute?: (route: VehicleEta | null) => void;
}

const ACTION_CLASS =
  "flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

/** One shortcut of the panel's action grid: an in-app link, an external one (`href`), or a disabled button with the reason. */
function Action({
  icon: Icon,
  label,
  hint,
  to,
  href,
}: {
  icon: LucideIcon;
  label: string;
  hint?: ReactNode;
  to?: string;
  href?: string;
}) {
  const body = (
    <>
      <Icon className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
      <span className="min-w-0">
        <span className="block leading-tight">{label}</span>
        {hint && (
          <span className="block text-xs leading-tight font-normal text-slate-400 dark:text-slate-500">{hint}</span>
        )}
      </span>
    </>
  );
  if (to)
    return (
      <Link to={to} className={ACTION_CLASS}>
        {body}
      </Link>
    );
  if (href) {
    return (
      <a href={href} target={href.startsWith("tel:") ? undefined : "_blank"} rel="noreferrer" className={ACTION_CLASS}>
        {body}
      </a>
    );
  }
  return (
    <button
      type="button"
      disabled
      className={`${ACTION_CLASS} cursor-not-allowed opacity-50 hover:border-slate-200 hover:bg-slate-50`}
    >
      {body}
    </button>
  );
}

export function VehicleDetailPanel({ vehicle, position, onClose, onRoute }: VehicleDetailPanelProps) {
  const t = useT();
  const { currentUser } = useAuth();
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
  const [eta, setEta] = useState<{ eta: VehicleEta | null; error: string | null; loading: boolean }>({
    eta: null,
    error: null,
    loading: false,
  });
  // Another vehicle, or the panel closing: the answer (and the line on the map) about the previous one no longer applies.
  useEffect(() => {
    setEta({ eta: null, error: null, loading: false });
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
      className="absolute inset-x-0 bottom-[var(--map-inset-bottom,0px)] z-10 max-h-[75vh] overflow-y-auto rounded-t-3xl border border-white bg-white p-4 shadow-xl shadow-slate-300/30 sm:absolute sm:inset-x-auto sm:top-[calc(var(--map-inset,0px)+1rem)] sm:right-4 sm:bottom-auto sm:max-h-[calc(100%-2rem-var(--map-inset,0px))] sm:w-80 sm:rounded-3xl dark:border-white/10 dark:bg-[#111729] dark:shadow-black/40"
    >
      <div className="mb-3 flex items-start justify-between">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-white">{vehicle.name}</h2>
          {vehicle.plate && <p className="text-xs text-slate-500 dark:text-slate-400">{vehicle.plate}</p>}
        </div>
        <button
          onClick={onClose}
          className="text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-white"
          aria-label={t("detail.close")}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {!position && <p className="text-sm text-slate-500 dark:text-slate-400">{t("detail.noPositions")}</p>}

      {driver?.driver && (
        <div className="mb-1">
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

      <div className="mt-4">
        <p className="mb-2 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
          {t("detail.actions")}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {canSeeHistory && (
            <Action icon={History} label={t("detail.tripHistory")} to={`/vehiculos?tab=storico&vehicle=${vehicle.id}`} />
          )}
          {canSeeDriver && (
            <Action
              icon={Phone}
              label={t("detail.call")}
              href={phone ? `tel:${phone}` : undefined}
              hint={
                driver?.driver
                  ? phone
                    ? driver.driver.name
                    : t("detail.callNoPhone", { name: driver.driver.name })
                  : t("detail.callNoDriver")
              }
            />
          )}
          {canSeeProfile && <Action icon={IdCard} label={t("detail.profile")} to={`/vehiculos/${vehicle.id}`} />}
          {position && (
            <Action
              icon={Navigation}
              label={t("detail.navigate")}
              href={`https://www.google.com/maps/dir/?api=1&destination=${position.lat},${position.lng}`}
            />
          )}
          {position && (
            <EtaInput
              vehicleId={vehicle.id}
              // The actions fill the grid two by two: with an even number the box gets a row of its own.
              wide={
                [canSeeHistory, canSeeDriver, canSeeProfile, true].filter(Boolean).length % 2 === 0
              }
              onResult={showResult}
            />
          )}
          <EtaResult {...eta} onClear={() => showResult({ eta: null, error: null, loading: false })} />
        </div>
      </div>
    </div>
  );
}
