import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { VehicleChooser } from "../components/VehicleChooser";
import { Panel } from "../components/analytics/Panel";
import { ScoreDot } from "../components/driving/ScoreDot";
import { FleetScoreTable, type FleetRow } from "../components/driving/FleetScoreTable";
import { IncidentList } from "../components/driving/IncidentList";
import { RoadStatsPanel } from "../components/driving/RoadStatsPanel";
import { ScoreTrend } from "../components/driving/ScoreTrend";
import { ScoreRing } from "../components/driving/ScoreRing";
import { useFleet } from "../context/FleetContext";
import { useLanguage, type MessageKey } from "../i18n";
import { getDrivingStyle, getVehicleDrivingStyle, getVehicleIncidents } from "../lib/api";
import { INCIDENT_LABELS, type Incident, type IncidentType } from "../lib/drivingBehavior";
import type { DrivingStyleResponse, VehicleDrivingStyle } from "../lib/types";
import { formatDateTime } from "../lib/time";
import { formatDuration } from "../lib/geo";

const RANGES: Array<{ label: MessageKey; days: number }> = [
  { label: "driving.h24", days: 1 },
  { label: "driving.days7", days: 7 },
  { label: "driving.days30", days: 30 },
];

const CATEGORY_ORDER: IncidentType[] = ["harshBraking", "harshAcceleration", "harshCornering", "speeding"];

const DEFAULT_SPEED_LIMIT_KMH = 120;
const SPEED_LIMIT_DEBOUNCE_MS = 500;

type Selection = "overall" | IncidentType;

const QUALITY_NOTES: Partial<Record<VehicleDrivingStyle["quality"], MessageKey>> = {
  no_data: "driving.q.noData",
  insufficient_data: "driving.q.insufficient",
  speeding_only: "driving.q.speedingOnly",
};

type RankOrder = "worst" | "best" | "plate";

const RANK_ORDERS: Array<{ value: RankOrder; label: MessageKey }> = [
  { value: "worst", label: "driving.rankWorst" },
  { value: "best", label: "driving.rankBest" },
  { value: "plate", label: "driving.rankPlate" },
];

/** A row of choices of which one is on. */
function Pills<T extends string | number>({ options, value, onChange }: { options: Array<{ value: T; label: string }>; value: T; onChange: (value: T) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
            option.value === value
              ? "bg-slate-900 text-white dark:bg-blue-600"
              : "bg-white text-slate-500 hover:bg-slate-100 dark:bg-[#111729] dark:text-slate-400 dark:hover:bg-white/10"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function scoreFor(vehicle: VehicleDrivingStyle, selection: Selection): number | null {
  return vehicle.scores ? vehicle.scores[selection === "overall" ? "overall" : selection] : null;
}

function totalIncidents(vehicle: VehicleDrivingStyle): number {
  const { harshBraking, harshAcceleration, harshCornering, speeding } = vehicle.incidents;
  return (harshBraking ?? 0) + (harshAcceleration ?? 0) + (harshCornering ?? 0) + speeding;
}

export function DrivingBehaviorPage() {
  const { t, locale } = useLanguage();
  const { filteredVehicles: vehicles, loading: fleetLoading } = useFleet();
  // The vehicle is the first step and lives in the address (so Back returns to the list of vehicles); the view of the Avvisi hub this page sits in (?tab=) is kept.
  const [params, setSearchParams] = useSearchParams();
  const hubTab = params.get("tab");
  const wantedVehicle = params.get("vehicle");
  const selectedVehicleId = wantedVehicle && vehicles.some((v) => v.id === wantedVehicle) ? wantedVehicle : null;
  const setSelectedVehicleId = (id: string | null) => setSearchParams({ ...(hubTab ? { tab: hubTab } : {}), ...(id ? { vehicle: id } : {}) });
  const [rangeDays, setRangeDays] = useState(7);
  const [speedLimitInput, setSpeedLimitInput] = useState(DEFAULT_SPEED_LIMIT_KMH);
  const [speedLimit, setSpeedLimit] = useState(DEFAULT_SPEED_LIMIT_KMH);
  const [selection, setSelection] = useState<Selection>("overall");
  const [activeIncidentIndex, setActiveIncidentIndex] = useState<number | null>(null);

  const [style, setStyle] = useState<DrivingStyleResponse | null>(null);
  // The chosen vehicle's own numbers.
  const [vehicleStyle, setVehicleStyle] = useState<VehicleDrivingStyle | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Typing a limit shouldn't fire a calculation per keystroke.
  useEffect(() => {
    const id = setTimeout(() => setSpeedLimit(speedLimitInput), SPEED_LIMIT_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [speedLimitInput]);

  useEffect(() => {
    setSelection("overall");
    setActiveIncidentIndex(null);
  }, [selectedVehicleId, rangeDays]);

  useEffect(() => {
    setActiveIncidentIndex(null);
  }, [selection, speedLimit]);

  // The whole fleet's numbers: the ranking of the first step and the table under a vehicle.
  useEffect(() => {
    let cancelled = false;
    setStyle(null);
    setError(null);
    getDrivingStyle({ days: rangeDays, speedLimit })
      .then((result) => {
        if (!cancelled) setStyle(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : t("driving.calcFailed"));
      });
    return () => {
      cancelled = true;
    };
  }, [rangeDays, speedLimit]);

  useEffect(() => {
    if (!selectedVehicleId) return;
    let cancelled = false;
    setVehicleStyle(null);
    getVehicleDrivingStyle(selectedVehicleId, { days: rangeDays, speedLimit })
      .then((result) => {
        if (!cancelled) setVehicleStyle(result.vehicles[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setVehicleStyle(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedVehicleId, rangeDays, speedLimit]);

  useEffect(() => {
    if (!selectedVehicleId) return;
    let cancelled = false;
    setIncidents([]);
    getVehicleIncidents(selectedVehicleId, { days: rangeDays, speedLimit })
      .then((result) => {
        if (!cancelled) setIncidents(result.incidents);
      })
      .catch(() => {
        if (!cancelled) setIncidents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedVehicleId, rangeDays, speedLimit]);

  const [order, setOrder] = useState<RankOrder>("worst");
  const styleById = useMemo(() => new Map((style?.vehicles ?? []).map((v) => [v.vehicleId, v])), [style]);

  const visibleIds = useMemo(() => new Set(vehicles.map((v) => v.id)), [vehicles]);
  const visibleStyles = useMemo(
    () => (style?.vehicles ?? []).filter((v) => visibleIds.has(v.vehicleId)),
    [style, visibleIds],
  );
  const current = vehicleStyle?.vehicleId === selectedVehicleId ? vehicleStyle : (visibleStyles.find((v) => v.vehicleId === selectedVehicleId) ?? null);

  const visibleIncidents = useMemo(
    () => (selection === "overall" ? incidents : incidents.filter((i) => i.type === selection)),
    [incidents, selection],
  );

  const fleetRows = useMemo<FleetRow[]>(
    () =>
      visibleStyles.map((v) => ({
        vehicleId: v.vehicleId,
        name: v.name,
        plate: v.plate,
        score: scoreFor(v, selection),
        events: v.scores ? (selection === "overall" ? totalIncidents(v) : v.incidents[selection]) : null,
        distanceKm: v.distanceKm,
        trips: v.trips,
        durationMs: v.drivingHours * 3_600_000,
        ownLimitKmh: vehicles.find((fleetVehicle) => fleetVehicle.id === v.vehicleId)?.speedLimitKmh ?? null,
        timeOverPct: v.road?.timeOverPct ?? null,
        distanceOverPct: v.road?.distanceOverPct ?? null,
        tolls: v.road?.tolls?.tolls ?? null,
      })),
    [visibleStyles, selection, vehicles],
  );

  const loading = fleetLoading || (!style && !error);
  const categoryLabel = selection === "overall" ? t("driving.general") : t(INCIDENT_LABELS[selection]);
  const qualityKey = current ? QUALITY_NOTES[current.quality] : undefined;
  const qualityNote = qualityKey ? t(qualityKey) : undefined;
  const fromVelocity = current?.source === "velocity";
  const byGps =
    !!current &&
    !fromVelocity &&
    current.scoring === "per_hour" &&
    current.eventSource === "gps" &&
    current.quality !== "no_data";
  const byDevice = !!current && current.eventSource === "device";

  if (fleetLoading) {
    return <div className="flex h-full items-center justify-center text-slate-500 dark:text-slate-400">{t("common.loading")}</div>;
  }
  if (!selectedVehicleId) {
    const scoreOf = (id: string) => styleById.get(id)?.scores?.overall ?? null;
    const compare = (a: { id: string }, b: { id: string }) => {
      if (order === "plate") return 0;
      const x = scoreOf(a.id);
      const y = scoreOf(b.id);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // no score always last
      return order === "worst" ? x - y : y - x;
    };
    return (
      <VehicleChooser
        title={t("driving.title")}
        subtitle={t("driving.chooseVehicle")}
        onSelect={setSelectedVehicleId}
        compare={compare}
        toolbar={
          <div className="space-y-2">
            <Pills options={RANGES.map((r) => ({ value: r.days, label: t(r.label) }))} value={rangeDays} onChange={setRangeDays} />
            <Pills options={RANK_ORDERS.map((o) => ({ value: o.value, label: t(o.label) }))} value={order} onChange={setOrder} />
            {!style && !error && <p className="text-sm text-slate-500 dark:text-slate-400">{t("driving.calculating")}</p>}
            {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          </div>
        }
        detail={(v) => {
          const s = styleById.get(v.id);
          if (!s) return null;
          if (s.quality === "no_data" || s.drivingHours === 0) return t("driving.notDriven");
          const driven = `${s.distanceKm.toLocaleString(locale, { maximumFractionDigits: 0 })} km · ${formatDuration(s.drivingHours * 3_600_000)}`;
          return s.scores ? driven : `${driven} · ${t("driving.fewData")}`;
        }}
        badge={(v) => <ScoreDot score={scoreOf(v.id)} />}
      />
    );
  }
  const chosen = vehicles.find((v) => v.id === selectedVehicleId);

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">{t("driving.title")}</h1>
          <p className="truncate text-sm text-slate-500 dark:text-slate-400">
            {chosen?.plate ?? chosen?.name}
            {chosen?.fleetGroup ? ` · ${chosen.fleetGroup}` : ""}
            {chosen?.speedLimitKmh ? ` · ${t("driving.ownLimitBadge", { limit: chosen.speedLimitKmh })}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSelectedVehicleId(null)}
          className="shrink-0 rounded-xl bg-white px-3 py-2 text-sm font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 dark:bg-[#111729] dark:text-slate-300 dark:hover:bg-white/10"
        >
          {t("driving.changeVehicle")}
        </button>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Pills options={RANGES.map((r) => ({ value: r.days, label: t(r.label) }))} value={rangeDays} onChange={setRangeDays} />

        <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-white/10" />

        <label className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          {t("driving.speedLimit")}
          <input
            type="number"
            min={10}
            max={300}
            value={speedLimitInput}
            onChange={(e) =>
              setSpeedLimitInput(Math.min(300, Math.max(10, Number(e.target.value) || DEFAULT_SPEED_LIMIT_KMH)))
            }
            className="field-input w-16 rounded-lg border border-slate-300 px-2 py-1 text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
          km/h
          <span className="text-xs text-slate-400 dark:text-slate-500">· {t("driving.speedLimitOwn")}</span>
        </label>
      </div>

      {error && <p className="mb-4 text-sm text-red-600 dark:text-red-400">{error}</p>}

      {current && loading && <p className="text-sm text-slate-500 dark:text-slate-400">{t("driving.calculating")}</p>}

      {current && !loading && (
        <>
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            {t("driving.summary", { km: current.distanceKm, hours: current.drivingHours, trips: current.trips })}
          </p>

          {fromVelocity && (
            <p className="mb-4 rounded-xl bg-blue-50 px-4 py-2 text-sm text-blue-800 dark:bg-blue-500/10 dark:text-blue-300">
              {t("driving.fromVelocity")}
            </p>
          )}

          {byDevice && current.measuredSince && (
            <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-2 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t("driving.byDevice", { since: formatDateTime(current.measuredSince, locale) })}
            </p>
          )}

          {byGps && current.quality === "full" && (
            <p className="mb-4 rounded-xl bg-slate-100 px-4 py-2 text-sm text-slate-600 dark:bg-white/5 dark:text-slate-300">
              {t("driving.byGps")}
            </p>
          )}

          {qualityNote && (
            <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              {qualityNote}
            </p>
          )}

          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
            <ScoreRing
              label={t("driving.general")}
              score={current.scores?.overall ?? null}
              count={current.scores ? totalIncidents(current) : null}
              countLabel={t("driving.totalIncidents")}
              active={selection === "overall"}
              onClick={() => setSelection("overall")}
            />
            {CATEGORY_ORDER.map((key) => (
              <ScoreRing
                key={key}
                label={t(INCIDENT_LABELS[key])}
                score={current.scores ? current.scores[key] : null}
                count={current.scores ? current.incidents[key] : null}
                countLabel={t("driving.eventsLabel")}
                active={selection === key}
                onClick={() => setSelection(key)}
              />
            ))}
          </div>

          {rangeDays >= 7 && selectedVehicleId && (
            <ScoreTrend
              vehicleId={selectedVehicleId}
              days={rangeDays}
              speedLimit={speedLimit}
              selection={selection}
              periodScore={scoreFor(current, selection)}
              fromVelocity={fromVelocity}
            />
          )}

          <RoadStatsPanel vehicle={current} />

          <Panel title={selection === "overall" ? t("driving.allIncidents") : t(INCIDENT_LABELS[selection])} className="mb-6">
            {fromVelocity ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t("driving.velocityNoList")}
              </p>
            ) : (
              <IncidentList
                incidents={visibleIncidents}
                activeIndex={activeIncidentIndex}
                onSelect={setActiveIncidentIndex}
              />
            )}
          </Panel>
        </>
      )}

      {style && (
        <Panel title={t("driving.fleetPanel", { category: categoryLabel })}>
          <FleetScoreTable
            rows={fleetRows}
            categoryLabel={categoryLabel}
            selectedVehicleId={selectedVehicleId}
            onSelectVehicle={setSelectedVehicleId}
          />
        </Panel>
      )}
    </div>
  );
}
