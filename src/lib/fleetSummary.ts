import type { VehicleDrivingStyle } from "./types";

export interface FleetTotals {
  km: number;
  hours: number;
  /** Vehicles that drove at all. */
  used: number;
}

export interface FleetScore {
  /** The scores of the vehicles weighted by their hours of driving: a van out all week counts more than one moved for an hour. */
  score: number;
  best: VehicleDrivingStyle;
  /** null with only one vehicle scored: the best is not also the one to improve. */
  worst: VehicleDrivingStyle | null;
}

export function fleetTotals(vehicles: readonly VehicleDrivingStyle[]): FleetTotals {
  return vehicles.reduce(
    (total, v) => ({ km: total.km + v.distanceKm, hours: total.hours + v.drivingHours, used: total.used + (v.drivingHours > 0 ? 1 : 0) }),
    { km: 0, hours: 0, used: 0 },
  );
}

export function fleetScore(vehicles: readonly VehicleDrivingStyle[]): FleetScore | null {
  const scored = vehicles.filter((v) => v.scores);
  if (scored.length === 0) return null;
  const ranked = [...scored].sort((a, b) => b.scores!.overall - a.scores!.overall || b.drivingHours - a.drivingHours);
  const hours = scored.reduce((sum, v) => sum + v.drivingHours, 0);
  const sum = scored.reduce((total, v) => total + v.scores!.overall * (hours > 0 ? v.drivingHours : 1), 0);
  return { score: Math.round(sum / (hours > 0 ? hours : scored.length)), best: ranked[0]!, worst: ranked.length > 1 ? ranked[ranked.length - 1]! : null };
}
