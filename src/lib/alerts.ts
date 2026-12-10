import type { Translate } from "../i18n";
import { AVL_ID, type Device, type OrgSettings, type Position, type Vehicle, type WeekdayKey } from "./types";
import { fleetParts } from "./time";

export const LOW_VOLTAGE_THRESHOLD_MV = 11500; // ~11.5V: weak car battery

export type AlertType =
  | "offline"
  | "low_voltage"
  | "gps_no_power"
  | "gps_silent"
  | "after_hours"
  | "speeding"
  | "excessive_idling"
  | "geofence_enter"
  | "geofence_exit"
  | "tagliando";

export interface Alert {
  vehicleId: string;
  vehicleName: string;
  type: AlertType;
  message: string;
  /** ISO timestamp, for alert types that are momentary events rather than an ongoing state. */
  since?: string;
  /** Where the notice leads when it is tapped (the vehicle's tagliando). */
  link?: string;
}

/** When the tracker last said anything: the later of the device's last contact and its latest position. The device list is loaded once while
 * positions arrive live, so its `lastSeenAt` alone goes stale in a page left open and makes a vehicle that is reporting look silent. */
export function lastHeardAt(lastSeenAt: string | null | undefined, position: Position | undefined): string | null {
  const a = lastSeenAt ? new Date(lastSeenAt).getTime() : NaN;
  const b = position ? new Date(position.ts).getTime() : NaN;
  if (Number.isNaN(a) && Number.isNaN(b)) return null;
  return new Date(Math.max(Number.isNaN(a) ? -Infinity : a, Number.isNaN(b) ? -Infinity : b)).toISOString();
}

export function isOffline(lastSeenAt: string | null, thresholdMs = 2 * 60 * 1000): boolean {
  if (!lastSeenAt) return true;
  return Date.now() - new Date(lastSeenAt).getTime() > thresholdMs;
}

/** Past this a silent tracker is flagged whatever the vehicle was doing: parked or not, two days without a word is worth a look. */
export const LONG_SILENCE_MS = 48 * 3_600_000;

/** Whether the last report said the vehicle was parked with the engine off. Many trackers stop reporting then, powered by
 * the vehicle's battery all the while, so their silence is only worth a notice if the vehicle went quiet while in use. A
 * report without an ignition reading says nothing, so the silence is still flagged. */
export function wasParkedWithEngineOff(position: Position | undefined): boolean {
  if (!position) return false;
  const ignition = position.ioData[AVL_ID.IGNITION];
  return (ignition === 0 || ignition === "0") && position.speed === 0;
}

export function isLowVoltage(position: Position | undefined, thresholdMv = LOW_VOLTAGE_THRESHOLD_MV): boolean {
  if (!position) return false;
  const voltage = Number(position.ioData[AVL_ID.EXTERNAL_VOLTAGE] ?? 0);
  return voltage > 0 && voltage < thresholdMv;
}

/** The vehicle moves but the tracker reports 0 V of external power: it runs on its own battery (unplugged, wire cut). A parked
 * vehicle says nothing: a tracker wired to the ignition reads 0 V all night. */
export function isRunningWithoutPower(position: Position | undefined): boolean {
  if (!position || !(position.speed > 0)) return false;
  const voltage = position.ioData[AVL_ID.EXTERNAL_VOLTAGE];
  return voltage !== undefined && voltage !== null && Number(voltage) === 0;
}

/** The last report said "moving" and nothing has arrived since `thresholdMs` ago. */
export function isSilentWhileMoving(position: Position | undefined, lastSeenAt: string | null, thresholdMs: number): boolean {
  if (!position || !(position.speed > 0) || !lastSeenAt) return false;
  return Date.now() - new Date(lastSeenAt).getTime() > thresholdMs;
}

export function isSpeeding(position: Position | undefined, limitKmh: number): boolean {
  return !!position && position.speed > limitKmh;
}

export function isIgnitionOn(position: Position | undefined): boolean {
  if (!position) return false;
  return position.ioData[AVL_ID.IGNITION] === 1 || position.ioData[AVL_ID.IGNITION] === "1";
}

const WEEKDAY_ORDER: WeekdayKey[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Whether `date` falls outside the organization's configured working hours for that day —
 * a day with `enabled: false` counts as fully outside (no working hours at all that day). */
export function isAfterHours(date: Date, workingHours: OrgSettings["workingHours"]): boolean {
  const { weekday, hour, minute } = fleetParts(date);
  const day = WEEKDAY_ORDER[weekday]!;
  const config = workingHours[day];
  if (!config.enabled) return true;

  const minutes = hour * 60 + minute;
  const [startH, startM] = config.start.split(":").map(Number);
  const [endH, endM] = config.end.split(":").map(Number);
  const startMinutes = (startH ?? 0) * 60 + (startM ?? 0);
  const endMinutes = (endH ?? 0) * 60 + (endM ?? 0);
  return minutes < startMinutes || minutes > endMinutes;
}

/** The stateless alerts — everything derivable from a single snapshot of positions plus
 * settings, with no memory of what happened a moment ago. Excessive-idling and geofence
 * enter/exit need that memory, so they're computed by the useLiveAlerts hook instead. */
export function computeAlerts(
  vehicles: Vehicle[],
  devices: Device[],
  positions: Record<string, Position>,
  settings: OrgSettings,
  t: Translate,
): Alert[] {
  const deviceById = new Map(devices.map((d) => [d.id, d]));
  const alerts: Alert[] = [];
  const now = new Date();

  for (const vehicle of vehicles) {
    const device = vehicle.deviceId ? deviceById.get(vehicle.deviceId) : undefined;
    if (!device) continue;
    const position = positions[vehicle.id];

    const heardAt = lastHeardAt(device.lastSeenAt, position);
    const silentMs = heardAt ? now.getTime() - new Date(heardAt).getTime() : 0;
    const silentForDays = silentMs > Math.max(LONG_SILENCE_MS, settings.alerts.deviceOfflineHours * 3_600_000);
    if (
      settings.alerts.deviceOfflineEnabled &&
      isOffline(heardAt, settings.alerts.deviceOfflineHours * 3_600_000) &&
      (silentForDays || !wasParkedWithEngineOff(position))
    ) {
      alerts.push({
        vehicleId: vehicle.id,
        vehicleName: vehicle.name,
        type: "offline",
        message: silentForDays
          ? t("alertMsg.silentDays", { name: vehicle.name, days: Math.floor(silentMs / 86_400_000) })
          : t("alertMsg.offline", { name: vehicle.name, hours: settings.alerts.deviceOfflineHours }),
      });
    }

    if (settings.alerts.gpsDisconnectEnabled) {
      if (isRunningWithoutPower(position)) {
        alerts.push({
          vehicleId: vehicle.id,
          vehicleName: vehicle.name,
          type: "gps_no_power",
          message: t("alertMsg.gpsNoPower", { name: vehicle.name }),
        });
      }
      if (isSilentWhileMoving(position, heardAt, settings.alerts.gpsDisconnectSilenceMinutes * 60_000)) {
        alerts.push({
          vehicleId: vehicle.id,
          vehicleName: vehicle.name,
          type: "gps_silent",
          message: t("alertMsg.gpsSilent", {
            name: vehicle.name,
            minutes: Math.round((Date.now() - new Date(heardAt!).getTime()) / 60_000),
          }),
        });
      }
    }

    if (settings.alerts.lowBatteryEnabled && isLowVoltage(position, settings.alerts.lowBatteryVoltage * 1000)) {
      alerts.push({
        vehicleId: vehicle.id,
        vehicleName: vehicle.name,
        type: "low_voltage",
        message: t("alertMsg.lowVoltage", { name: vehicle.name }),
      });
    }

    if (settings.alerts.speedingEnabled && isSpeeding(position, settings.alerts.speedLimitKmh)) {
      alerts.push({
        vehicleId: vehicle.id,
        vehicleName: vehicle.name,
        type: "speeding",
        message: t("alertMsg.speeding", { name: vehicle.name, speed: Math.round(position!.speed) }),
      });
    }

    if (settings.alerts.afterHoursEnabled && position) {
      const inUse = position.speed > 0 || isIgnitionOn(position);
      if (inUse && isAfterHours(now, settings.workingHours)) {
        alerts.push({
          vehicleId: vehicle.id,
          vehicleName: vehicle.name,
          type: "after_hours",
          message: t("alertMsg.afterHours", { name: vehicle.name }),
        });
      }
    }
  }

  return alerts;
}
