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

/** "over": above the limit (red); "ok": at or under it (green); "unknown": the limit or the speed is not known (grey). */
export type CameraPassStatus = "over" | "ok" | "unknown";

export function cameraPassStatus(speed: number | null, limit: number | null): CameraPassStatus {
  if (speed === null || !limit) return "unknown";
  return speed > limit ? "over" : "ok";
}
