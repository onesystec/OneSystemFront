import { useEffect, useState } from "react";
import { Panel } from "../analytics/Panel";
import { useLanguage, type MessageKey } from "../../i18n";
import { getVehicleScoreTrend } from "../../lib/api";
import { INCIDENT_LABELS, NO_SCORE_COLOR, scoreColor, type IncidentType } from "../../lib/drivingBehavior";
import type { TrendDay } from "../../lib/types";

const WIDTH = 700;
const HEIGHT = 210;
const LEFT = 30;
const RIGHT = 12;
const TOP = 16;
const BOTTOM = 26;

const x = (i: number, count: number) => LEFT + (count === 1 ? (WIDTH - LEFT - RIGHT) / 2 : (i * (WIDTH - LEFT - RIGHT)) / (count - 1));
const y = (score: number) => TOP + ((100 - score) / 100) * (HEIGHT - TOP - BOTTOM);
const label = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/**
 * The vehicle's score day by day, for the category chosen above (general or one of the four), with the period's own score as a line to
 * compare each day with. A day with too little driving has no point, and the line stops there rather than guessing across it.
 */
export function ScoreTrend({
  vehicleId,
  days,
  speedLimit,
  selection,
  periodScore,
  fromVelocity,
}: {
  vehicleId: string;
  days: number;
  speedLimit: number;
  selection: "overall" | IncidentType;
  /** The score of the whole period for the same category, as the rings show it. */
  periodScore: number | null;
  fromVelocity: boolean;
}) {
  const { t } = useLanguage();
  const [trend, setTrend] = useState<TrendDay[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setTrend(null);
    setFailed(false);
    getVehicleScoreTrend(vehicleId, { days, speedLimit })
      .then((rows) => {
        if (!cancelled) setTrend(rows);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [vehicleId, days, speedLimit]);

  const category = selection === "overall" ? t("driving.general") : t(INCIDENT_LABELS[selection] as MessageKey);
  const values = (trend ?? []).map((d) => d.scores?.[selection] ?? null);
  const count = values.length;
  // The line runs between consecutive days that have a score.
  const lines: string[] = [];
  let path = "";
  values.forEach((value, i) => {
    if (value === null) {
      if (path.includes("L")) lines.push(path);
      path = "";
      return;
    }
    path += path ? ` L ${x(i, count)} ${y(value)}` : `M ${x(i, count)} ${y(value)}`;
  });
  if (path.includes("L")) lines.push(path);
  const every = count > 10 ? Math.ceil(count / 10) : 1;

  return (
    <Panel
      title={t("driving.trend.title", { category })}
      className="mb-6"
      // The dashed line's name sits by the title: on the chart it ran into the last day's point.
      action={
        periodScore !== null ? (
          <span className="flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400">
            <span className="w-5 border-t-2 border-dashed border-blue-500" />
            {t("driving.trend.period", { score: periodScore })}
          </span>
        ) : undefined
      }
    >
      {failed && <p className="text-sm text-amber-600 dark:text-amber-400">{t("driving.trend.failed")}</p>}
      {!failed && !trend && <p className="text-sm text-slate-500 dark:text-slate-400">{t("driving.trend.loading")}</p>}
      {trend && values.every((v) => v === null) && <p className="text-sm text-slate-500 dark:text-slate-400">{t("driving.trend.none")}</p>}
      {trend && values.some((v) => v !== null) && (
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full" role="img" aria-label={t("driving.trend.title", { category })}>
          {[0, 25, 50, 75, 100].map((mark) => (
            <g key={mark}>
              <line x1={LEFT} x2={WIDTH - RIGHT} y1={y(mark)} y2={y(mark)} className="stroke-slate-200 dark:stroke-white/10" strokeWidth={1} />
              <text x={LEFT - 6} y={y(mark) + 3} textAnchor="end" className="fill-slate-400 text-[9px] dark:fill-slate-500">
                {mark}
              </text>
            </g>
          ))}
          {periodScore !== null && <line x1={LEFT} x2={WIDTH - RIGHT} y1={y(periodScore)} y2={y(periodScore)} stroke="#3b82f6" strokeWidth={1.5} strokeDasharray="5 4" />}
          {lines.map((d) => (
            <path key={d} d={d} fill="none" className="stroke-slate-400 dark:stroke-slate-500" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          ))}
          {trend.map((day, i) => {
            const value = values[i] ?? null;
            return (
              <g key={day.day}>
                <circle cx={x(i, count)} cy={value === null ? y(0) : y(value)} r={value === null ? 2.5 : 5} fill={value === null ? NO_SCORE_COLOR : scoreColor(value)}>
                  <title>
                    {`${label(day.day)} · ${value === null ? t("driving.trend.noScore") : `${value}%`} · ${t("driving.trend.driving", { hours: day.drivingHours, km: day.distanceKm })}`}
                  </title>
                </circle>
                {value !== null && count <= 10 && (
                  <text x={x(i, count)} y={y(value) - 9} textAnchor="middle" className="fill-slate-700 text-[11px] font-semibold dark:fill-slate-200">
                    {value}
                  </text>
                )}
                {i % every === 0 && (
                  <text x={x(i, count)} y={HEIGHT - 8} textAnchor="middle" className="fill-slate-400 text-[9px] dark:fill-slate-500">
                    {label(day.day)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      <div className="mt-2 space-y-1 text-xs text-slate-500 dark:text-slate-400">
        <p>{t("driving.trend.note")}</p>
        {fromVelocity && <p>{t("driving.trend.noteVelocity")}</p>}
      </div>
    </Panel>
  );
}
