import type { Position } from "./types";

/** A fixed speed camera a route went past (GET /vehicles/:id/speed-cameras). */
export interface SpeedCameraPass {
  id: string;
  ts: string;
  cameraId: string;
  lat: number;
  lng: number;
  /** The limit the camera enforces in km/h, when the map data has it. */
  maxspeed: number | null;
  name: string | null;
}

/** A pass counts as speeding from this far under the limit: a camera tolerates little, and the vehicle's report is only the nearest in time. */
export const CAMERA_MARGIN_KMH = 5;

/** A report further than this from the moment of the pass says nothing about how fast the vehicle was going there. */
const MAX_GAP_MS = 2 * 60_000;

/** How fast the vehicle was going when it went past: the speed of the report nearest in time to the pass (null when none is close enough). */
export function speedAtPass(positions: Position[], ts: string): number | null {
  const at = new Date(ts).getTime();
  let best: Position | null = null;
  let bestGap = Infinity;
  for (const p of positions) {
    const gap = Math.abs(new Date(p.ts).getTime() - at);
    if (gap < bestGap) {
      best = p;
      bestGap = gap;
    }
  }
  return best && bestGap <= MAX_GAP_MS ? Math.round(best.speed) : null;
}

/** "over": at or above the limit minus the margin (red); "ok": below that (green); "unknown": the limit or the speed is not known (grey). */
export type CameraPassStatus = "over" | "ok" | "unknown";

export function cameraPassStatus(speed: number | null, limit: number | null): CameraPassStatus {
  if (speed === null || !limit) return "unknown";
  return speed >= limit - CAMERA_MARGIN_KMH ? "over" : "ok";
}
