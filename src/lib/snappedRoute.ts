import type { Limits } from "./speedTimeline";
import { isOver, type RouteSegment } from "./speedTimeline";
import type { Position, Trip } from "./types";

/** What GET /vehicles/:id/snapped-route answers: the route on the streets (a Google encoded polyline) and where each report sits on it. */
export type SnappedRouteReply =
  | { snapped: true; vertices: string; anchors: Array<[number, number]>; estimated?: Array<[number, number]> }
  | { snapped: false; reason: string };

export interface SnappedRoute {
  vertices: google.maps.LatLngLiteral[];
  /** [time of a report in ms, index of its vertex], ascending in both. */
  anchors: Array<[number, number]>;
  /** Stretches that are a guess, [vertex where the reports stopped, vertex where they came back]: the vehicle went quiet and the line goes by road. */
  estimated: Array<[number, number]>;
}

/** Google's encoded polyline format (precision 5). */
export function decodePolyline(text: string): google.maps.LatLngLiteral[] {
  const points: google.maps.LatLngLiteral[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const read = (): number => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = text.charCodeAt(i++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < text.length) {
    lat += read();
    lng += read();
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

export function toSnappedRoute(reply: SnappedRouteReply): SnappedRoute | null {
  if (!reply.snapped || reply.anchors.length < 2) return null;
  const vertices = decodePolyline(reply.vertices);
  return vertices.length >= 2 ? { vertices, anchors: reply.anchors, estimated: reply.estimated ?? [] } : null;
}

/** The vertex of the last report at or before `time` (the first one when none is). */
function vertexAtOrBefore(route: SnappedRoute, time: number): number {
  let lo = 0;
  let hi = route.anchors.length - 1;
  let found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (route.anchors[mid]![0] <= time) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return route.anchors[found]![1];
}

/** The vertex of the first report at or after `time` (the last one when none is). */
function vertexAtOrAfter(route: SnappedRoute, time: number): number {
  let lo = 0;
  let hi = route.anchors.length - 1;
  let found = route.anchors.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (route.anchors[mid]![0] >= time) {
      found = mid;
      hi = mid - 1;
    } else lo = mid + 1;
  }
  return route.anchors[found]![1];
}

/**
 * The same coloured stretches as buildRouteSegments (red where the speed is over the limit), but following the streets: between two
 * reports the line goes along the vertices Google gave for that stretch, so a roundabout is driven round and not crossed.
 */
export function buildSnappedSegments(positions: Position[], limits: Limits, route: SnappedRoute): RouteSegment[] {
  if (positions.length < 2) return [];
  const at = positions.map((p) => vertexAtOrBefore(route, new Date(p.ts).getTime()));
  // The vertices after report a's up to report b's (none when they share one).
  const between = (a: number, b: number): google.maps.LatLngLiteral[] => (b > a ? route.vertices.slice(a + 1, b + 1) : []);

  // A stretch between two reports is a guess when it takes in a whole silence of the vehicle.
  const guessed = (a: number, b: number) => route.estimated.some(([from, to]) => a <= from && b >= to);

  const segments: RouteSegment[] = [];
  let currentViolation = isOver(positions[0]!.speed, limits, 0);
  let currentGuess = false;
  let current: google.maps.LatLngLiteral[] = [route.vertices[at[0]!]!];

  for (let i = 1; i < positions.length; i++) {
    const prev = positions[i - 1]!;
    const curr = positions[i]!;
    const segmentIsViolation = isOver(prev.speed, limits, i - 1) || isOver(curr.speed, limits, i);
    const segmentIsGuess = guessed(at[i - 1]!, at[i]!);
    if (segmentIsViolation !== currentViolation || segmentIsGuess !== currentGuess) {
      segments.push({ path: current, violation: currentViolation, ...(currentGuess ? { estimated: true } : {}) });
      current = [route.vertices[at[i - 1]!]!];
      currentViolation = segmentIsViolation;
      currentGuess = segmentIsGuess;
    }
    current.push(...between(at[i - 1]!, at[i]!));
  }
  segments.push({ path: current, violation: currentViolation, ...(currentGuess ? { estimated: true } : {}) });
  return segments;
}

/** The part of the route a trip drove, on the streets. */
export function snappedTripPath(route: SnappedRoute, trip: Trip): google.maps.LatLngLiteral[] {
  const from = vertexAtOrAfter(route, new Date(trip.startedAt).getTime());
  const to = vertexAtOrBefore(route, new Date(trip.endedAt).getTime());
  return to > from ? route.vertices.slice(from, to + 1) : [];
}

/**
 * The routes of several consecutive ranges (days, or one trip) as one. A range whose route is missing (the server could not give it) is
 * drawn with the straight lines of its own reports, so the line never has a hole. Null when no range has a route: nothing to draw on the streets.
 */
export function mergeSnapped(positions: Position[], ranges: Array<{ from: number; to: number }>, routes: Array<SnappedRoute | null>): SnappedRoute | null {
  if (!routes.some(Boolean)) return null;
  const vertices: google.maps.LatLngLiteral[] = [];
  const anchors: Array<[number, number]> = [];
  const estimated: Array<[number, number]> = [];
  ranges.forEach((range, i) => {
    const route = routes[i];
    if (route) {
      const offset = vertices.length;
      vertices.push(...route.vertices);
      for (const [time, vertex] of route.anchors) anchors.push([time, offset + vertex]);
      for (const [from, to] of route.estimated) estimated.push([offset + from, offset + to]);
      return;
    }
    for (const p of positions) {
      const time = new Date(p.ts).getTime();
      if (time < range.from || time > range.to) continue;
      anchors.push([time, vertices.length]);
      vertices.push({ lat: p.lat, lng: p.lng });
    }
  });
  anchors.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return anchors.length >= 2 && vertices.length >= 2 ? { vertices, anchors, estimated } : null;
}
