import { Panel } from "../analytics/Panel";
import { useT } from "../../i18n";
import type { VehicleDrivingStyle } from "../../lib/types";

const percent = (value: number | null) => (value === null ? "—" : `${value}%`);

function Tile({ label, value, hint, alert = false }: { label: string; value: string; hint: string; alert?: boolean }) {
  return (
    <div className="rounded-2xl bg-slate-50 p-3 dark:bg-white/5">
      <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-500">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${alert ? "text-red-600 dark:text-red-400" : "text-slate-900 dark:text-white"}`}>{value}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
    </div>
  );
}

/**
 * How the vehicle drove against the limit of each road (what the server stored from its positions and the map's limits), as percentages:
 * of the time and the distance over the limit, how much of the driving had a limit to judge by, the stretches over it and the tolls.
 * Velocity's vehicles keep Velocity's score; these are calculated here from their positions.
 */
export function RoadStatsPanel({ vehicle }: { vehicle: VehicleDrivingStyle }) {
  const t = useT();
  const road = vehicle.road;
  if (!road) return null;
  const lowKnown = road.knownPct !== null && road.knownPct < 50;
  // A tracker that reports too seldom to measure harsh braking, accelerating and cornering gets the estimate of slowdowns instead.
  const slowdowns = vehicle.quality === "speeding_only" ? road.slowdowns : null;

  return (
    <Panel title={t("driving.road.title")} className="mb-6">
      <div className={`grid grid-cols-2 gap-3 ${slowdowns ? "lg:grid-cols-6" : "lg:grid-cols-5"}`}>
        <Tile label={t("driving.road.timeOver")} value={percent(road.timeOverPct)} hint={t("driving.road.timeOverHint")} alert={(road.timeOverPct ?? 0) > 5} />
        <Tile label={t("driving.road.distanceOver")} value={percent(road.distanceOverPct)} hint={t("driving.road.distanceOverHint")} alert={(road.distanceOverPct ?? 0) > 5} />
        <Tile label={t("driving.road.known")} value={percent(road.knownPct)} hint={t("driving.road.knownHint")} />
        <Tile
          label={t("driving.road.stretches")}
          value={String(road.overStretches)}
          hint={road.overStretches > 0 ? t("driving.road.stretchesHint", { max: road.maxOverKmh }) : t("driving.road.stretchesNone")}
          alert={road.overStretches > 0}
        />
        {slowdowns && (
          <Tile
            label={t("driving.road.slowdowns")}
            value={String(slowdowns.count)}
            hint={t("driving.road.slowdownsHint", { per100: slowdowns.per100Km ?? "—" })}
          />
        )}
        {road.tolls && (
          <Tile
            label={t("driving.road.tolls")}
            value={String(road.tolls.tolls)}
            hint={t("driving.road.tollsHint", { per100: road.tolls.per100Km ?? "—", stations: road.tolls.stations })}
          />
        )}
      </div>
      <div className="mt-3 space-y-1 text-xs text-slate-500 dark:text-slate-400">
        {vehicle.speedingBasis === "velocity" && <p>{t("driving.road.noteVelocity")}</p>}
        {vehicle.speedingBasis === "road" && <p>{t("driving.road.noteRoad")}</p>}
        {vehicle.speedingBasis === "limit" && <p>{t("driving.road.noteLimit")}</p>}
        {slowdowns && <p>{t("driving.road.noteSlowdowns")}</p>}
        {lowKnown && <p>{t("driving.road.noteLowKnown", { pct: road.knownPct ?? 0 })}</p>}
        <p>{t("driving.road.credit")}</p>
      </div>
    </Panel>
  );
}
