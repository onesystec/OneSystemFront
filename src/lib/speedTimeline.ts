import type { Position } from "./types";

/**
 * What a route is judged by: one limit for all of it, or the limit of the road under each report (null where the road has no limit
 * noted: the vehicle is not judged there).
 */
export type Limits = number | ReadonlyArray<number | null>;

/** The limit that applies at report `i`, or null when none does. */
export function limitAt(limits: Limits, i: number): number | null {
  return typeof limits === "number" ? limits : (limits[i] ?? null);
}

/** Over the limit that applies at report `i` (never where there is none). */
export function isOver(speed: number, limits: Limits, i: number): boolean {
  const limit = limitAt(limits, i);
  return limit !== null && speed > limit;
}

export interface SpeedViolation {
  index: number;
  ts: string;
  speed: number;
}

/** Every sample that exceeds `limitKmh`. */
export function findSpeedViolations(positions: Position[], limitKmh: number): SpeedViolation[] {
  return positions
    .map((p, index) => ({ index, ts: p.ts, speed: p.speed }))
    .filter((p) => p.speed > limitKmh);
}

/** A stretch has to last this long (s) to count as speeding: the server's rule, so single-report GPS blips do not. */
const MIN_SPEEDING_STRETCH_S = 10;

export interface SpeedingSummary {
  /** Stretches over the limit that lasted (see MIN_SPEEDING_STRETCH_S). */
  stretches: number;
  /** The fastest report of those stretches, km/h; 0 when there are none. */
  maxSpeed: number;
}

/** How many times the vehicle went over the limit that applied and stayed over it, counted like the Stile di guida does. `positions` go oldest to newest. */
export function speedingSummary(positions: readonly Position[], limits: Limits): SpeedingSummary {
  let stretches = 0;
  let maxSpeed = 0;
  let start = -1;
  let peak = 0;
  const close = (endIndex: number) => {
    if (start < 0) return;
    const seconds = (new Date(positions[endIndex]!.ts).getTime() - new Date(positions[start]!.ts).getTime()) / 1000;
    if (seconds >= MIN_SPEEDING_STRETCH_S) {
      stretches += 1;
      maxSpeed = Math.max(maxSpeed, peak);
    }
    start = -1;
    peak = 0;
  };
  for (let i = 0; i < positions.length; i++) {
    if (isOver(positions[i]!.speed, limits, i)) {
      if (start < 0) start = i;
      peak = Math.max(peak, positions[i]!.speed);
    } else if (start >= 0) {
      close(i - 1);
    }
  }
  if (start >= 0) close(positions.length - 1);
  return { stretches, maxSpeed: Math.round(maxSpeed) };
}

export interface RouteSegment {
  path: Array<{ lat: number; lng: number }>;
  violation: boolean;
  /** A guess, not the vehicle's own reports (see SnappedRoute.estimated): drawn dashed. */
  estimated?: boolean;
}

/**
 * Groups the route into runs of "under limit" / "over limit" so the map draws a handful
 * of colored polylines instead of one per pair of points — keeps it readable instead of
 * a cluttered mess of segments.
 */
export function buildRouteSegments(positions: Position[], limits: Limits): RouteSegment[] {
  if (positions.length < 2) return [];

  const segments: RouteSegment[] = [];
  let currentViolation = isOver(positions[0]!.speed, limits, 0);
  let current: Array<{ lat: number; lng: number }> = [{ lat: positions[0]!.lat, lng: positions[0]!.lng }];

  for (let i = 1; i < positions.length; i++) {
    const prev = positions[i - 1]!;
    const curr = positions[i]!;
    const segmentIsViolation = isOver(prev.speed, limits, i - 1) || isOver(curr.speed, limits, i);

    if (segmentIsViolation !== currentViolation) {
      current.push({ lat: prev.lat, lng: prev.lng });
      segments.push({ path: current, violation: currentViolation });
      current = [{ lat: prev.lat, lng: prev.lng }];
      currentViolation = segmentIsViolation;
    }
    current.push({ lat: curr.lat, lng: curr.lng });
  }

  segments.push({ path: current, violation: currentViolation });
  return segments;
}
