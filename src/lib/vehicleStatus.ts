import { lastHeardAt } from "./alerts";
import { AVL_ID, type OrgSettings, type Position } from "./types";

/** What a vehicle is doing right now, as the list, its filters and the badges tell it. */
export type VehicleStatus = "moving" | "stopped" | "offline";

/** The silence limits of the settings. Only `movingSilentMs` still decides a status; the other is kept for callers that pass both. */
export interface StatusThresholds {
  /** How old a report may be and still say "moving" (the limit of the urgent GPS alert). */
  movingSilentMs: number;
  /** A vehicle that was stopped and went quiet (the "dispositivo sin reportar" alert). */
  stoppedSilentMs: number;
}

export const DEFAULT_STATUS_THRESHOLDS: StatusThresholds = { movingSilentMs: 15 * 60_000, stoppedSilentMs: 2 * 3_600_000 };

export function thresholdsFromSettings(settings: OrgSettings | null): StatusThresholds {
  return {
    movingSilentMs: (settings?.alerts.gpsDisconnectSilenceMinutes ?? 15) * 60_000,
    stoppedSilentMs: (settings?.alerts.deviceOfflineHours ?? 2) * 3_600_000,
  };
}

/** The internal battery is flat below this (a Li-ion cell is empty at about 3.3 V). */
export const BATTERY_EMPTY_MV = 3300;
/** Under this the vehicle's own supply is not feeding the tracker (unplugged, or a dead vehicle battery); a vehicle's 12 V reads far above it. */
const NO_EXTERNAL_POWER_MV = 6000;

/** Whether the tracker's last report says it has no power left at all: no supply from the vehicle and a flat battery of its own. A tracker
 * that reports nothing about its battery (the third-party ones) is never taken for dead. */
export function hasNoBattery(position: Position | undefined): boolean {
  if (!position) return false;
  const internal = position.ioData[AVL_ID.BATTERY_VOLTAGE];
  if (internal === undefined || internal === null || internal === "") return false;
  const external = Number(position.ioData[AVL_ID.EXTERNAL_VOLTAGE] ?? 0) || 0;
  return Number(internal) < BATTERY_EMPTY_MV && external < NO_EXTERNAL_POWER_MV;
}

/**
 * Moving, stopped ("Fermo") or no signal. "Sin señal" means one thing only: the tracker has no battery (see hasNoBattery). Anything
 * else is the vehicle's own state: "moving" while it reports a speed in a recent report, "stopped" otherwise (also when the last report is
 * old: a vehicle is not shown as moving on a report from hours ago). Quiet trackers (parked vehicles, a patchy network) are not "sin señal";
 * the alerts say when a tracker has gone silent.
 */
export function vehicleStatus(
  position: Position | undefined,
  lastSeenAt: string | null,
  thresholds: StatusThresholds = DEFAULT_STATUS_THRESHOLDS,
  now: number = Date.now(),
): VehicleStatus {
  if (!position) return "stopped";
  if (hasNoBattery(position)) return "offline";
  const heard = lastHeardAt(lastSeenAt, position);
  const silentFor = heard ? now - new Date(heard).getTime() : Infinity;
  return position.speed > 0 && silentFor <= thresholds.movingSilentMs ? "moving" : "stopped";
}

/** Whether the engine is on while stopped (an idling vehicle, the orange dot). */
export function isIdling(position: Position | undefined): boolean {
  const ignition = position?.ioData[AVL_ID.IGNITION];
  return !!position && !(position.speed > 0) && (ignition === 1 || ignition === "1");
}

/** A search term and a text compared without case, spaces, dots or dashes: "ab 123 cd", "AB-123-CD" and "ab123cd" are the same plate. */
export const squash = (text: string | null | undefined): string => (text ?? "").toLowerCase().replace(/[\s.\-_]/g, "");

export function matchesSearch(query: string, ...fields: Array<string | null | undefined>): boolean {
  const needle = squash(query);
  return needle === "" || fields.some((field) => squash(field).includes(needle));
}
