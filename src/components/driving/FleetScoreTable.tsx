import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { formatDuration } from "../../lib/geo";
import { NO_SCORE_COLOR, scoreColor } from "../../lib/drivingBehavior";

export interface FleetRow {
  vehicleId: string;
  name: string;
  plate: string | null;
  /** null = no data / not measurable: shown as "—", excluded from the tiers. */
  score: number | null;
  events: number | null;
  distanceKm: number;
  trips: number;
  durationMs: number;
  /** The vehicle's own speed limit (km/h), when it has one: it is judged by it instead of the page's limit. */
  ownLimitKmh: number | null;
  /** Of the time / of the distance on roads with a known limit, the share over it (null: not known). */
  timeOverPct: number | null;
  distanceOverPct: number | null;
  /** Tolls used; null when the client has not got Peajes. */
  tolls: number | null;
}

type SortKey = "score" | "name" | "trips" | "distanceKm" | "durationMs" | "events" | "timeOverPct" | "distanceOverPct" | "tolls";
type Tier = "alto" | "medio" | "bajo";

function tierOf(score: number): Tier {
  if (score >= 75) return "alto";
  if (score >= 40) return "medio";
  return "bajo";
}

const TIER_META: Record<Tier, { label: MessageKey; color: string }> = {
  alto: { label: "score.tierHigh", color: "#16a34a" },
  medio: { label: "score.tierMid", color: "#f59e0b" },
  bajo: { label: "score.tierLow", color: "#dc2626" },
};

function SortHeader({
  label,
  sortKey,
  activeKey,
  dir,
  onClick,
  align = "left",
}: {
  label: string;
  sortKey: SortKey;
  activeKey: SortKey;
  dir: "asc" | "desc";
  onClick: (key: SortKey) => void;
  align?: "left" | "right";
}) {
  const active = activeKey === sortKey;
  const Icon = active ? (dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th className={`px-4 py-2 font-medium ${align === "right" ? "text-right" : "text-left"}`}>
      <button
        onClick={() => onClick(sortKey)}
        className={`inline-flex items-center gap-1 transition hover:text-slate-900 dark:hover:text-white ${active ? "text-slate-900 dark:text-white" : ""}`}
      >
        {label}
        <Icon className="h-3 w-3" />
      </button>
    </th>
  );
}

interface FleetScoreTableProps {
  rows: FleetRow[];
  categoryLabel: string;
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
}

/** Compares every vehicle in the fleet on whichever metric is currently selected up in
 * the rings — a search box, a score-tier filter, sortable columns, and a jump-to-vehicle
 * button per row that hands off to the map + incident list above. */
export function FleetScoreTable({ rows, categoryLabel, selectedVehicleId, onSelectVehicle }: FleetScoreTableProps) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<Tier | "all">("all");
  const [sortKey, setSortKey] = useState<SortKey>("score");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  const tierCounts = useMemo(() => {
    const counts: Record<Tier, number> = { alto: 0, medio: 0, bajo: 0 };
    for (const row of rows) if (row.score !== null) counts[tierOf(row.score)]++;
    return counts;
  }, [rows]);

  const totals = useMemo(
    () => ({
      events: rows.reduce((sum, r) => sum + (r.events ?? 0), 0),
      distanceKm: Math.round(rows.reduce((sum, r) => sum + r.distanceKm, 0)),
      trips: rows.reduce((sum, r) => sum + r.trips, 0),
    }),
    [rows],
  );

  // The columns of the roads' percentages and of the tolls only when the server said something about them.
  const hasRoad = rows.some((r) => r.timeOverPct !== null || r.distanceOverPct !== null);
  const hasTolls = rows.some((r) => r.tolls !== null);

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (tierFilter !== "all" && (r.score === null || tierOf(r.score) !== tierFilter)) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || (r.plate ?? "").toLowerCase().includes(q);
    });
    const dir = sortDir === "asc" ? 1 : -1;
    return filtered.sort((a, b) => {
      if (sortKey === "name") return a.name.localeCompare(b.name) * dir;
      const x = a[sortKey];
      const y = b[sortKey];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // no data always last
      return (x - y) * dir;
    });
  }, [rows, query, tierFilter, sortKey, sortDir]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-white bg-white p-3 shadow-sm shadow-slate-200/50 dark:border-white/10 dark:bg-[#111729] dark:shadow-black/40">
          {(Object.keys(TIER_META) as Tier[]).map((tier) => (
            <div key={tier} className="flex items-center justify-between px-1 py-1.5 text-sm">
              <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: TIER_META[tier].color }} />
                {t(TIER_META[tier].label)}
              </span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{tierCounts[tier]}</span>
            </div>
          ))}
        </div>
        <div className="rounded-2xl border border-white bg-white p-3 shadow-sm shadow-slate-200/50 dark:border-white/10 dark:bg-[#111729] dark:shadow-black/40">
          <div className="flex items-center justify-between px-1 py-1.5 text-sm">
            <span className="text-slate-600 dark:text-slate-300">{t("score.events", { category: categoryLabel })}</span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{totals.events}</span>
          </div>
          <div className="flex items-center justify-between px-1 py-1.5 text-sm">
            <span className="text-slate-600 dark:text-slate-300">{t("score.distanceKm")}</span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{totals.distanceKm}</span>
          </div>
          <div className="flex items-center justify-between px-1 py-1.5 text-sm">
            <span className="text-slate-600 dark:text-slate-300">{t("score.trips")}</span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{totals.trips}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("score.search")}
            className="field-input w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
        </div>
        <select
          value={tierFilter}
          onChange={(e) => setTierFilter(e.target.value as Tier | "all")}
          className="field-input rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
        >
          <option value="all">{t("score.allTiers")}</option>
          <option value="alto">{t("score.tierHigh")}</option>
          <option value="medio">{t("score.tierMid")}</option>
          <option value="bajo">{t("score.tierLow")}</option>
        </select>
      </div>

      <div className="float-card overflow-x-auto rounded-2xl border border-white bg-white shadow-lg shadow-slate-200/50 dark:border-white/10 dark:bg-[#111729] dark:shadow-black/40">
        <table className={`w-full text-left text-sm ${hasRoad ? "min-w-[900px]" : "min-w-[640px]"}`}>
          <thead className="border-b border-violet-100 bg-violet-50/60 text-xs text-slate-500 uppercase dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
            <tr>
              <SortHeader label={t("score.colScore")} sortKey="score" activeKey={sortKey} dir={sortDir} onClick={toggleSort} />
              <SortHeader label={t("score.colVehicle")} sortKey="name" activeKey={sortKey} dir={sortDir} onClick={toggleSort} />
              <SortHeader
                label={t("score.trips")}
                sortKey="trips"
                activeKey={sortKey}
                dir={sortDir}
                onClick={toggleSort}
                align="right"
              />
              <SortHeader
                label={t("score.distanceKm")}
                sortKey="distanceKm"
                activeKey={sortKey}
                dir={sortDir}
                onClick={toggleSort}
                align="right"
              />
              <SortHeader
                label={t("score.colDuration")}
                sortKey="durationMs"
                activeKey={sortKey}
                dir={sortDir}
                onClick={toggleSort}
                align="right"
              />
              <SortHeader
                label={t("score.colEvents")}
                sortKey="events"
                activeKey={sortKey}
                dir={sortDir}
                onClick={toggleSort}
                align="right"
              />
              {hasRoad && (
                <>
                  <SortHeader label={t("score.colTimeOver")} sortKey="timeOverPct" activeKey={sortKey} dir={sortDir} onClick={toggleSort} align="right" />
                  <SortHeader label={t("score.colDistanceOver")} sortKey="distanceOverPct" activeKey={sortKey} dir={sortDir} onClick={toggleSort} align="right" />
                </>
              )}
              {hasTolls && <SortHeader label={t("score.colTolls")} sortKey="tolls" activeKey={sortKey} dir={sortDir} onClick={toggleSort} align="right" />}
              <th className="px-4 py-2 text-right font-medium">{t("score.seeDetail")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/10">
            {visibleRows.map((row) => (
              <tr key={row.vehicleId} style={{ boxShadow: `inset 4px 0 0 0 ${row.score === null ? NO_SCORE_COLOR : scoreColor(row.score)}` }}>
                <td className="px-4 py-3">
                  <span
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white tabular-nums"
                    style={{ backgroundColor: row.score === null ? NO_SCORE_COLOR : scoreColor(row.score) }}
                  >
                    {row.score ?? "—"}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900 dark:text-white">{row.name}</p>
                  {row.plate && <p className="text-xs text-slate-400 dark:text-slate-500">{row.plate}</p>}
                  {row.ownLimitKmh && (
                    <p className="mt-0.5 inline-block rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-400">
                      {t("driving.ownLimitBadge", { limit: row.ownLimitKmh })}
                    </p>
                  )}
                </td>
                <td className="px-4 py-3 text-right text-slate-600 tabular-nums dark:text-slate-300">
                  {row.trips}
                </td>
                <td className="px-4 py-3 text-right text-slate-600 tabular-nums dark:text-slate-300">
                  {row.distanceKm}
                </td>
                <td className="px-4 py-3 text-right text-slate-600 tabular-nums dark:text-slate-300">
                  {formatDuration(row.durationMs)}
                </td>
                <td className="px-4 py-3 text-right text-slate-600 tabular-nums dark:text-slate-300">
                  {row.events ?? "—"}
                </td>
                {hasRoad && (
                  <>
                    <td className="px-4 py-3 text-right text-slate-600 tabular-nums dark:text-slate-300">{row.timeOverPct === null ? "—" : `${row.timeOverPct}%`}</td>
                    <td className="px-4 py-3 text-right text-slate-600 tabular-nums dark:text-slate-300">{row.distanceOverPct === null ? "—" : `${row.distanceOverPct}%`}</td>
                  </>
                )}
                {hasTolls && <td className="px-4 py-3 text-right text-slate-600 tabular-nums dark:text-slate-300">{row.tolls ?? "—"}</td>}
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => onSelectVehicle(row.vehicleId)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      row.vehicleId === selectedVehicleId
                        ? "brand-button"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/20"
                    }`}
                  >
                    {t("score.seeDetail")}
                  </button>
                </td>
              </tr>
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={7 + (hasRoad ? 2 : 0) + (hasTolls ? 1 : 0)} className="px-4 py-6 text-center text-sm text-slate-400 dark:text-slate-500">
                  {t("score.noMatch")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
