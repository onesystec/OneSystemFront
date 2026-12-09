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
