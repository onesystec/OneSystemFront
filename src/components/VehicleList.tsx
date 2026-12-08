import { List, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFleet } from "../context/FleetContext";
import { useBackToClose } from "../hooks/useBackToClose";
import { useT } from "../i18n";
import { plateBesides } from "../lib/plate";
import { formatRelativeTime } from "../lib/relativeTime";
import type { Device, Position, SharedVehicle, Vehicle } from "../lib/types";
import { isIdling, matchesSearch, thresholdsFromSettings, vehicleStatus, type VehicleStatus } from "../lib/vehicleStatus";
import { VehicleStatusBadge } from "./StatusBadge";

const STATUS_CHIPS = [
  { status: null, label: "vehicles.filterAll", dot: null },
  { status: "moving", label: "vehicles.filterMoving", dot: "bg-emerald-500" },
  { status: "stopped", label: "vehicles.filterStopped", dot: "bg-sky-500" },
  { status: "offline", label: "vehicles.filterOffline", dot: "bg-red-500" },
] as const;

interface VehicleListProps {
  vehicles: Vehicle[];
  devices: Device[];
  /** Each vehicle's latest position: what the rows say it is doing and what the filters count. */
  positions: Record<string, Position>;
  selectedVehicleId: string | null;
  onSelect: (vehicleId: string) => void;
  /** Gamonal vehicles the client also sees on the map (already narrowed by the map's pills), listed after their own. */
  sharedVehicles?: SharedVehicle[];
  selectedSharedPlate?: string | null;
  onSelectShared?: (plate: string) => void;
  /** What sits to the right of the search box (the button of the filters panel). */
  trailing?: ReactNode;
  /** How many vehicles are in each state, and the one the map is narrowed to: shown as chips on top of the list. */
  counts?: Record<"all" | VehicleStatus, number>;
  statusFilter?: VehicleStatus | null;
  onStatusFilter?: (status: VehicleStatus | null) => void;
}

/**
 * The map's vehicle finder: only a search box floating over the map, so the map keeps all the room. Touching it (or its list
 * button) opens the list right under it; choosing a vehicle, touching the map or pressing Escape closes it again.
 */
export function VehicleList({
  vehicles,
  devices,
  positions,
  selectedVehicleId,
  onSelect,
  sharedVehicles = [],
  selectedSharedPlate = null,
  onSelectShared,
  trailing,
  counts,
  statusFilter = null,
  onStatusFilter,
}: VehicleListProps) {
  const t = useT();
  const { settings } = useFleet();
  const thresholds = thresholdsFromSettings(settings);
  const deviceById = new Map(devices.map((d) => [d.id, d]));
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // The phone's Back button closes the list instead of leaving the map.
  useBackToClose(open, () => {
    setOpen(false);
    input.current?.blur();
  });
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        input.current?.blur();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const statusOf = (vehicle: Vehicle): VehicleStatus =>
    vehicleStatus(positions[vehicle.id], vehicle.deviceId ? (deviceById.get(vehicle.deviceId)?.lastSeenAt ?? null) : null, thresholds);

  const filteredVehicles = useMemo(() => vehicles.filter((v) => matchesSearch(search, v.name, v.plate, v.fleetGroup)), [vehicles, search]);
  const filteredShared = useMemo(() => sharedVehicles.filter((v) => matchesSearch(search, v.plate)), [sharedVehicles, search]);

  const total = vehicles.length + sharedVehicles.length;

  function done() {
    setOpen(false);
    setSearch("");
    input.current?.blur();
  }

  return (
    // Covers the map without catching its touches; the search sits top-left and the list opens under it: on a phone it takes all
    // the room down to the bottom of the map, on a big screen it stays a panel the width of the search.
    <div ref={box} className="pointer-events-none absolute inset-0 z-30">
      <div className="absolute top-[calc(var(--map-inset,0px)+0.5rem)] right-2 left-2 flex max-w-md items-start gap-2">
      <div className="pointer-events-auto relative min-w-0 flex-1">
        <div className="flex items-center gap-1 rounded-2xl border border-white bg-white shadow-lg shadow-slate-300/40 dark:border-white/10 dark:bg-[#111729] dark:shadow-black/40">
          <Search className="pointer-events-none ml-3 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
          <input
            ref={input}
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            placeholder={t("vehicles.search")}
            aria-label={t("vehicles.search")}
            aria-expanded={open}
            className="min-w-0 flex-1 bg-transparent py-2.5 pr-1 pl-1 text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                input.current?.focus();
              }}
              aria-label={t("vehicles.clearSearch")}
              className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((current) => !current)}
            aria-label={t("map.vehiclesCount", { count: total })}
            title={t("map.vehiclesCount", { count: total })}
            className="mr-1 flex shrink-0 items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
          >
            <List className="h-4 w-4" />
            {total}
          </button>
        </div>
      </div>

      {trailing && <div className="pointer-events-auto shrink-0">{trailing}</div>}
      </div>

    {open && (
      <div className="styled-scrollbar pointer-events-auto absolute top-[calc(var(--map-inset,0px)+58px)] right-2 bottom-[calc(var(--map-inset-bottom,0px)+0.5rem)] left-2 overflow-y-auto rounded-2xl sm:right-auto sm:bottom-auto sm:max-h-[min(60vh,28rem)] sm:w-[398px] border border-white bg-white shadow-xl shadow-slate-300/40 dark:border-white/10 dark:bg-[#0d1220] dark:shadow-black/50">
        {counts && onStatusFilter && counts.all > 0 && (
          <div className="sticky top-0 z-[1] flex flex-wrap gap-1.5 border-b border-slate-100 bg-white px-3 py-2 dark:border-white/5 dark:bg-[#0d1220]">
            {STATUS_CHIPS.map(({ status, label, dot }) => {
              const active = statusFilter === status;
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onStatusFilter(status)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                    active ? "bg-slate-900 text-white dark:bg-blue-600" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
                  }`}
                >
                  {dot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
                  {t(label)}
                  <span className="tabular-nums opacity-70">{counts[status ?? "all"]}</span>
                </button>
              );
            })}
          </div>
        )}

        {filteredVehicles.length === 0 && filteredShared.length === 0 && (
          <p className="p-4 text-sm text-slate-500 dark:text-slate-400">
            {vehicles.length === 0 && sharedVehicles.length === 0 && !statusFilter ? t("vehicles.noneYet") : t("vehicles.noMatch")}
          </p>
        )}

        {filteredVehicles.map((vehicle) => {
          const selected = vehicle.id === selectedVehicleId;
          const position = positions[vehicle.id];
          const status = statusOf(vehicle);
          // What it is doing, without opening it: the speed while it moves, and how long ago it last said anything.
          const doing = status === "moving" && position ? `${Math.round(position.speed)} km/h` : null;
          const lastData = position ? t("vehicles.lastData", { when: formatRelativeTime(position.ts, t) }) : null;

          return (
            <button
              key={vehicle.id}
              onClick={() => {
                onSelect(vehicle.id);
                done();
              }}
              className={`glow flex w-full items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 text-left transition last:border-b-0 dark:border-white/5 ${
                selected ? "brand-gradient-soft dark:bg-blue-500/15" : "hover:bg-slate-50 dark:hover:bg-white/5"
              }`}
            >
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-medium text-slate-900 dark:text-white">{vehicle.name}</span>
                  {vehicle.fleetGroup && (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-400">
                      {vehicle.fleetGroup}
                    </span>
                  )}
                </div>
                {plateBesides(vehicle.name, vehicle.plate) && <span className="truncate text-xs text-slate-500 dark:text-slate-400">{vehicle.plate}</span>}
                {(doing || lastData) && (
                  <span className="truncate text-xs text-slate-400 dark:text-slate-500">
                    {doing && (
                      <span className={status === "moving" ? "font-semibold text-emerald-600 dark:text-emerald-400" : ""}>{doing}</span>
                    )}
                    {doing && lastData && " · "}
                    {lastData}
                  </span>
                )}
              </div>
              <div className="shrink-0">
                <VehicleStatusBadge status={status} idling={isIdling(position)} />
              </div>
            </button>
          );
        })}

        {filteredShared.map((vehicle) => {
          const moving = (vehicle.speed ?? 0) > 0;
          const dot = moving ? "bg-green-600" : vehicle.ignition ? "bg-orange-500" : "bg-red-600";
          const label = moving ? t("map.legendMoving") : vehicle.ignition ? t("map.legendIdle") : t("map.legendOff");
          return (
            <button
              key={vehicle.plate}
              onClick={() => {
                onSelectShared?.(vehicle.plate);
                done();
              }}
              className={`glow flex w-full items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 text-left transition last:border-b-0 dark:border-white/5 ${
                selectedSharedPlate === vehicle.plate ? "brand-gradient-soft dark:bg-blue-500/15" : "hover:bg-slate-50 dark:hover:bg-white/5"
              }`}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="truncate font-medium text-slate-900 dark:text-white">{vehicle.plate}</span>
                <span className="inline-flex shrink-0 items-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 uppercase dark:bg-white/10 dark:text-slate-300">
                  {t("map.filterGamonal")}
                </span>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-white/5 dark:text-slate-300">
                <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                {label}
              </span>
            </button>
          );
        })}
      </div>
    )}
    </div>
  );
}
