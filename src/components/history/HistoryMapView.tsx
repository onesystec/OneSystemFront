import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ColorScheme, Map, Marker, Polyline, RenderingType, useMap } from "@vis.gl/react-google-maps";
import { Box, Coins, Crosshair, Map as MapIcon, Route } from "lucide-react";
import { MapResizeOnChange } from "../MapFullscreenControl";
import { MapHud, MapVignette, unrotated, useMapOrientation } from "../map/MapHud";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../i18n";
import { INCIDENT_LABELS, type Incident } from "../../lib/drivingBehavior";
import { IncidentCard } from "./IncidentCard";
import { SpeedCameraCard } from "./SpeedCameraCard";
import { incidentPinUrl, PIN_HEIGHT, PIN_WIDTH } from "../../lib/incidentPins";
import {
  AHEAD_PX,
  metersPerPixel,
  MIN_HEADING_SPEED_KMH,
  norm,
  pointAhead,
  shortestTurn,
  TILT,
  zoomForSpeed,
} from "../../lib/driveCamera";
import { animateCamera, fitBoundsKeepingView, MAP_ID, prefersThreeD, PRO_TILT } from "../../lib/mapConfig";
import { getPlaybackIcon, getRouteEndIcon, getSpeedCameraIcon, getTollIcon } from "../../lib/markerIcon";
import { cameraPassStatus, speedAtPass, type SpeedCameraPass } from "../../lib/speedCameras";
import type { TollPass } from "../../lib/tolls";
import { buildRouteSegments, isOver, type Limits } from "../../lib/speedTimeline";
import { buildSnappedSegments, snappedTripPath, type SnappedRoute } from "../../lib/snappedRoute";
import type { Position, Trip } from "../../lib/types";

interface HistoryMapViewProps {
  positions: Position[];
  currentPosition: Position | null;
  /** The last report playback has passed (the current position itself sits between reports). */
  currentIndex: number;
  /** The one limit to judge by, or the limit of the road under each report (null where none is noted). */
  speedLimit: Limits;
  /** Harsh events and speeding to mark as pins on the route. */
  incidents?: Incident[];
  /** The toll stations the route went through (only those, not every station on the map). */
  tolls?: TollPass[];
  /** The fixed speed cameras the route went past (only those, not every camera on the map). */
  speedCameras?: SpeedCameraPass[];
  /** The route on the streets, when the server gave one: drawn instead of the straight lines between reports. */
  snapped?: SnappedRoute | null;
  /** The page's own full screen (see useInAppFullscreen): whether the map covers the screen, and the button that toggles it. */
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  /** Called when a pin is opened, so playback can jump to that moment. */
  onIncidentSelect?: (incident: Incident) => void;
  /** Play the moments leading to an event again. */
  onReplay?: (incident: Incident) => void;
  /** The trip opened in the list: drawn over the route. `tripSignal` goes up with every choice, and the map frames the trip. */
  activeTrip?: Trip | null;
  tripSignal?: number;
  /** Open on the whole of the route given (and again whenever it changes) instead of following the vehicle from its start. */
  frame?: boolean;
  /** An incident to open on the map (chosen from a list): its pin's window opens and the map goes there. */
  focusIncident?: Incident | null;
}

function incidentIcon(type: Incident["type"]): google.maps.Icon | undefined {
  if (typeof google === "undefined" || !google.maps?.Size) return undefined;
  return {
    url: incidentPinUrl(type),
    scaledSize: new google.maps.Size(PIN_WIDTH, PIN_HEIGHT),
    anchor: new google.maps.Point(PIN_WIDTH / 2, PIN_HEIGHT),
  };
}

/** The replayed vehicle: the 3D pin with its arrow turned the way it goes on screen, whichever way the map is turned. */
function PlaybackMarker({ position, overLimit }: { position: Position; overLimit: boolean }) {
  const { heading } = useMapOrientation();
  return (
    <Marker
      position={{ lat: position.lat, lng: position.lng }}
      icon={getPlaybackIcon(unrotated(position.angle, heading), position.speed > 0, overLimit)}
      // A page element rather than part of the map's canvas, so its ground ring animates.
      optimized={false}
      zIndex={1000}
    />
  );
}

/** A stretch of the route drawn like light: a wide soft glow, the coloured line and a thin bright core. */
function NeonLine({ path, color }: { path: google.maps.LatLngLiteral[]; color: string }) {
  return (
    <>
      <Polyline path={path} strokeColor={color} strokeOpacity={0.16} strokeWeight={16} clickable={false} />
      <Polyline path={path} strokeColor={color} strokeOpacity={0.95} strokeWeight={5} clickable={false} />
      <Polyline path={path} strokeColor="#ffffff" strokeOpacity={0.55} strokeWeight={1.5} clickable={false} />
    </>
  );
}

/** A stretch that is a guess (the vehicle went quiet there, and the road between is the likely one): dashes instead of a solid line. */
function GuessLine({ path, color }: { path: google.maps.LatLngLiteral[]; color: string }) {
  return (
    <Polyline
      path={path}
      clickable={false}
      strokeOpacity={0}
      icons={[{ icon: { path: "M 0,-1 0,1", strokeOpacity: 0.9, strokeColor: color, strokeWeight: 4, scale: 2 }, offset: "0", repeat: "14px" }]}
    />
  );
}

type Mode = "overview" | "drive";
const MODE_KEY = "history-map-mode";
const TOLLS_KEY = "history-map-tolls";
const CAMERAS_KEY = "history-map-cameras";

/** A layer of the map (tolls, speed cameras) is on unless the user turned it off here; the choice is remembered. */
function readLayer(key: string): boolean {
  try {
    return localStorage.getItem(key) !== "off";
  } catch {
    return true;
  }
}
/** Share of the remaining distance the 3D camera covers each frame: it glides between playback steps. */
const EASE = 0.18;

function readMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === "drive" ? "drive" : "overview";
  } catch {
    return "overview";
  }
}

interface CameraTarget {
  lat: number;
  lng: number;
  heading: number;
  zoom: number;
}

interface MapCameraProps {
  positions: Position[];
  currentPosition: Position | null;
  currentIndex: number;
  mode: Mode;
  follow: boolean;
  onUserMove: () => void;
  fitSignal: number;
}

/** The heading of a report: its own while moving, otherwise the one of the next stretch driven (a vehicle waiting to set
 * off still faces where it will go), otherwise null. */
function headingAt(positions: Position[], current: Position, index: number): number | null {
  if (current.speed >= MIN_HEADING_SPEED_KMH) return norm(current.angle);
  for (let i = index + 1; i < Math.min(positions.length, index + 60); i++) {
    if (positions[i]!.speed >= MIN_HEADING_SPEED_KMH) return norm(positions[i]!.angle);
  }
  return null;
}

/** The camera is driven from here instead of through the Map's `center` prop: a controlled center snaps the map back on
 * every playback tick and makes it impossible to look around. In "overview" the map follows the vehicle over the whole
 * route; in "drive" the camera sits behind it, tilted and turned to its heading. Either way, the moment the person drags or
 * zooms, following stops and the map stays wherever they put it. */
function MapCamera({ positions, currentPosition, currentIndex, mode, follow, onUserMove, fitSignal }: MapCameraProps) {
  const map = useMap();
  const lastHeading = useRef(0);
  const target = useRef<CameraTarget | null>(null);
  const shown = useRef<CameraTarget | null>(null);

  useEffect(() => {
    if (!map) return;
    const div = map.getDiv();
    const drag = map.addListener("dragstart", onUserMove);
    div.addEventListener("wheel", onUserMove, { passive: true });
    div.addEventListener("touchstart", onUserMove, { passive: true });
    return () => {
      drag.remove();
      div.removeEventListener("wheel", onUserMove);
      div.removeEventListener("touchstart", onUserMove);
    };
  }, [map, onUserMove]);

  // Overview: keep the vehicle in view without touching the zoom the person chose.
  useEffect(() => {
    if (!map || mode !== "overview" || !follow || !currentPosition) return;
    map.panTo({ lat: currentPosition.lat, lng: currentPosition.lng });
  }, [map, mode, follow, currentPosition]);

  // Back to the overview: north up again, tilted in 3D unless the person chose the flat map.
  useEffect(() => {
    if (!map || mode !== "overview") return;
    animateCamera(map, { tilt: prefersThreeD() ? PRO_TILT : 0, heading: 0 });
  }, [map, mode]);

  // Drive: where the camera should be for the current report.
  useEffect(() => {
    if (!map || mode !== "drive" || !currentPosition) return;
    lastHeading.current = headingAt(positions, currentPosition, currentIndex) ?? lastHeading.current;
    const zoom = zoomForSpeed(currentPosition.speed);
    const center = pointAhead(
      currentPosition.lat,
      currentPosition.lng,
      lastHeading.current,
      AHEAD_PX * metersPerPixel(currentPosition.lat, zoom),
    );
    target.current = { lat: center.lat, lng: center.lng, heading: lastHeading.current, zoom };
  }, [map, mode, positions, currentPosition, currentIndex]);

  // A new route or a new mode starts the camera right at its place instead of flying there.
  useEffect(() => {
    shown.current = null;
  }, [mode, positions]);

  // Drive: ease the camera toward that place, frame by frame, so it glides between playback steps.
  useEffect(() => {
    if (!map || mode !== "drive" || !follow) return;
    let frame = 0;
    const tick = () => {
      const goal = target.current;
      if (goal) {
        const now = (shown.current ??= { ...goal });
        const dHeading = shortestTurn(now.heading, goal.heading);
        const settled =
          Math.abs(goal.lat - now.lat) < 1e-7 &&
          Math.abs(goal.lng - now.lng) < 1e-7 &&
          Math.abs(goal.zoom - now.zoom) < 1e-3 &&
          Math.abs(dHeading) < 0.05;
        if (!settled) {
          now.lat += (goal.lat - now.lat) * EASE;
          now.lng += (goal.lng - now.lng) * EASE;
          now.zoom += (goal.zoom - now.zoom) * EASE;
          now.heading = norm(now.heading + dHeading * EASE);
          map.moveCamera({ center: { lat: now.lat, lng: now.lng }, zoom: now.zoom, heading: now.heading, tilt: TILT });
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [map, mode, follow]);

  useEffect(() => {
    if (!map || fitSignal === 0 || positions.length === 0) return;
    const bounds = new google.maps.LatLngBounds();
    for (const p of positions) bounds.extend({ lat: p.lat, lng: p.lng });
    // The whole route, keeping the 3D tilt: the far end just lies further back.
    fitBoundsKeepingView(map, bounds, FRAME);
  }, [map, fitSignal, positions]);

  return null;
}

/** Under this width the event card takes the whole bottom of the map. */
const NARROW_MAP_PX = 640;

/** Room kept around what is framed, clear of the map's buttons. */
const FRAME = { top: 72, right: 72, bottom: 64, left: 40 };

/** The reports of a trip, in order (the route is already oldest to newest). */
function tripPath(positions: Position[], trip: Trip): google.maps.LatLngLiteral[] {
  const start = new Date(trip.startedAt).getTime();
  const end = new Date(trip.endedAt).getTime();
  return positions.filter((p) => {
    const at = new Date(p.ts).getTime();
    return at >= start && at <= end;
  }).map((p) => ({ lat: p.lat, lng: p.lng }));
}

/** Says when the map exists. The markers' icons need Google's library: drawn before it has loaded they come out as plain red pins, and
 * nothing else would draw them again. */
function MapReady({ onReady }: { onReady: () => void }) {
  const map = useMap();
  useEffect(() => {
    if (map) onReady();
  }, [map, onReady]);
  return null;
}

/** Brings the event whose card is open into view: closer when it was chosen from a list, and on a narrow map above the card. */
function IncidentFocus({ incident, closer }: { incident: Incident | null; closer: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (!map || !incident) return;
    map.setCenter({ lat: incident.lat, lng: incident.lng });
    if (closer && (map.getZoom() ?? 0) < 15) map.setZoom(15);
    if (map.getDiv().clientWidth < NARROW_MAP_PX) map.panBy(0, map.getDiv().clientHeight * 0.28);
    // Only another event moves the map again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, incident]);
  return null;
}

/** Frames the trip that was opened (keeping the 3D tilt). */
function TripFocus({ path, signal }: { path: google.maps.LatLngLiteral[]; signal: number }) {
  const map = useMap();
  useEffect(() => {
    if (!map || signal === 0 || path.length === 0) return;
    const bounds = new google.maps.LatLngBounds();
    for (const point of path) bounds.extend(point);
    fitBoundsKeepingView(map, bounds, FRAME);
    // Only a new choice frames the map again, not the route being redrawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, signal]);
  return null;
}

/** The speed camera of the pins (a box camera on its bracket), as a small line icon. */
function CameraGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="4" y="3" width="16" height="10" rx="2" />
      <circle cx="12" cy="8" r="2.2" />
      <path d="M12 13v7h6" />
    </svg>
  );
}

/** A deliberately spare map: the route as a couple of colored segments plus a single
 * marker for the current playback position — no swarm of per-point pins. */
export function HistoryMapView({
  positions,
  currentPosition,
  currentIndex,
  speedLimit,
  incidents = [],
  tolls = [],
  speedCameras: allSpeedCameras = [],
  snapped = null,
  onIncidentSelect,
  onReplay,
  fullscreen = false,
  onToggleFullscreen,
  activeTrip = null,
  tripSignal = 0,
  frame = false,
  focusIncident = null,
}: HistoryMapViewProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const { theme } = useTheme();
  const { t } = useLanguage();
  const [follow, setFollow] = useState(!frame);
  const [fitSignal, setFitSignal] = useState(frame ? 1 : 0);
  const [mode, setMode] = useState<Mode>(readMode);
  const [showTolls, setShowTolls] = useState(() => readLayer(TOLLS_KEY));
  const [showCameras, setShowCameras] = useState(() => readLayer(CAMERAS_KEY));
  const [, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);
  const [openIncident, setOpenIncident] = useState<Incident | null>(null);
  /** The speed camera whose card is open (one card at a time: it shares the place with the incident's). */
  const [openCamera, setOpenCamera] = useState<SpeedCameraPass | null>(null);
  // The map only pins the cameras whose pass is known (red or green): a grey one says nothing about the vehicle, so it is left out.
  const speedCameras = useMemo(
    () => allSpeedCameras.filter((cam) => cameraPassStatus(speedAtPass(positions, cam.ts), cam.maxspeed) !== "unknown"),
    [allSpeedCameras, positions],
  );
  /** The whole route is on screen as framed: the button that frames it has nothing to do until the map moves. */
  const [framed, setFramed] = useState(frame);
  // A trip chosen in the list takes the camera: stop following, in the same render that moves playback to it.
  const [seenSignal, setSeenSignal] = useState(tripSignal);
  if (tripSignal !== seenSignal) {
    setSeenSignal(tripSignal);
    setFollow(false);
    setFramed(false);
  }

  // Another vehicle or period brings other events: a pin left open would point at nothing.
  useEffect(() => setOpenIncident(null), [incidents]);
  useEffect(() => setOpenCamera(null), [speedCameras, showCameras]);
  useEffect(() => {
    if (focusIncident) {
      setFollow(false);
      setOpenCamera(null);
      setOpenIncident(focusIncident);
    }
  }, [focusIncident]);

  // A different route (vehicle, period or trip) starts over: following the vehicle, or on the whole of it.
  const lastRoute = useRef(positions);
  useEffect(() => {
    if (lastRoute.current === positions) return;
    lastRoute.current = positions;
    setFollow(!frame);
    setFramed(frame);
  }, [positions, frame]);

  if (!apiKey) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-400 dark:text-slate-500">
        Falta configurar VITE_GOOGLE_MAPS_API_KEY.
      </div>
    );
  }

  const segments = snapped ? buildSnappedSegments(positions, speedLimit, snapped) : buildRouteSegments(positions, speedLimit);
  const activePath = activeTrip ? (snapped ? snappedTripPath(snapped, activeTrip) : tripPath(positions, activeTrip)) : [];
  const center = currentPosition ?? positions[0]!;

  const stopFollowing = () => {
    setFollow(false);
    setFramed(false);
  };
  function chooseMode(next: Mode) {
    setMode(next);
    setFollow(true);
    setFramed(false);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // not remembered, that is all
    }
  }
  function toggleLayer(key: string, next: boolean, set: (on: boolean) => void) {
    set(next);
    try {
      localStorage.setItem(key, next ? "on" : "off");
    } catch {
      // not remembered, that is all
    }
  }
  const actionClass =
    "glass-bubble pointer-events-auto flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:text-slate-950 active:scale-95 dark:text-slate-200 dark:hover:text-white";
  const viewClass = (active: boolean) =>
    `flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
      active ? "bg-blue-600 text-white" : "text-slate-700 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white"
    }`;
  const layerClass = (on: boolean) =>
    `glass-bubble pointer-events-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
      on ? "text-blue-600 dark:text-blue-400" : "text-slate-400 line-through dark:text-slate-500"
    }`;
  const showFullRoute = mode === "overview" && !framed;

  // The Google provider is the page's (HistoryPage): the list of trips beside or before the map asks it for addresses too.
  return (
    <div className="relative h-full">
      <Map
        key={theme}
        className="h-full"
        defaultCenter={{ lat: center.lat, lng: center.lng }}
        defaultZoom={14}
        defaultTilt={prefersThreeD() ? PRO_TILT : 0}
        gestureHandling="greedy"
        // None of Google's buttons: the map's own glass column (MapHud) does layers, 3D, zoom and full screen.
        disableDefaultUI
        // Turning and tilting are done with the hand (two fingers, or Shift and drag): there are no buttons for them.
        headingInteractionEnabled
        tiltInteractionEnabled
        mapId={MAP_ID}
        renderingType={RenderingType.VECTOR}
        colorScheme={theme === "dark" ? ColorScheme.DARK : ColorScheme.LIGHT}
      >
        <MapReady onReady={markReady} />
        <MapResizeOnChange trigger={fullscreen} />
        <MapCamera
          positions={positions}
          currentPosition={currentPosition}
          currentIndex={currentIndex}
          mode={mode}
          follow={follow}
          onUserMove={stopFollowing}
          fitSignal={fitSignal}
        />

        {segments.map((segment, i) =>
          segment.estimated ? (
            <GuessLine key={i} path={segment.path} color={segment.violation ? "#ef4444" : "#3b82f6"} />
          ) : (
            <NeonLine key={i} path={segment.path} color={segment.violation ? "#ef4444" : "#3b82f6"} />
          ),
        )}

        {activePath.length > 1 && <NeonLine path={activePath} color="#a855f7" />}
        <TripFocus path={activePath} signal={tripSignal} />
        <IncidentFocus incident={openIncident} closer={openIncident === focusIncident} />

        {positions.length > 1 && (
          <>
            <Marker position={{ lat: positions[0]!.lat, lng: positions[0]!.lng }} icon={getRouteEndIcon("start")} title={t("history.mapStart")} zIndex={5} />
            <Marker
              position={{ lat: positions[positions.length - 1]!.lat, lng: positions[positions.length - 1]!.lng }}
              icon={getRouteEndIcon("end")}
              title={t("history.mapEnd")}
              zIndex={5}
            />
          </>
        )}

        {showTolls && tolls.map((toll, i) => (
          <Marker
            key={`toll-${i}`}
            position={{ lat: toll.lat, lng: toll.lng }}
            icon={getTollIcon(toll.kind, toll.toll, toll.doubtful)}
            title={`${t("history.toll")} ${toll.toll} · ${t(toll.kind === "entry" ? "history.tollEntry" : "history.tollExit")}: ${toll.name || t("history.tollUnnamed")}${toll.doubtful ? ` (${t("history.tollDoubtShort")})` : ""}`}
            zIndex={6}
          />
        ))}

        {showCameras && speedCameras.map((cam) => (
          <Marker
            key={cam.id}
            position={{ lat: cam.lat, lng: cam.lng }}
            icon={getSpeedCameraIcon(cameraPassStatus(speedAtPass(positions, cam.ts), cam.maxspeed))}
            title={`${t("history.speedCam")}${cam.maxspeed ? ` · ${t("history.speedCamLimit", { limit: cam.maxspeed })}` : ""}${cam.name ? `: ${cam.name}` : ""}`}
            zIndex={6}
            onClick={() => {
              setFollow(false);
              setFramed(false);
              setOpenIncident(null);
              setOpenCamera(cam);
            }}
          />
        ))}

        {incidents.map((incident, i) => (
          <Marker
            key={`${incident.type}-${incident.ts}-${i}`}
            position={{ lat: incident.lat, lng: incident.lng }}
            icon={incidentIcon(incident.type)}
            title={t(INCIDENT_LABELS[incident.type])}
            zIndex={10}
            onClick={() => {
              setFollow(false);
              setFramed(false);
              setOpenCamera(null);
              setOpenIncident(incident);
              onIncidentSelect?.(incident);
            }}
          />
        ))}


        {currentPosition && <PlaybackMarker position={currentPosition} overLimit={isOver(currentPosition.speed, speedLimit, currentIndex)} />}
      </Map>
      <MapVignette />
      <MapHud compact side="right" traffic={false} className={`top-1/2 right-3 -translate-y-1/2 ${openIncident || openCamera ? "max-sm:hidden" : ""}`} fullscreen={fullscreen} onToggleFullscreen={onToggleFullscreen} />
      {/* The glass class sets its own position, so the placing is on wrappers. */}
      <div className="absolute top-3 left-3 z-10">
        <div className="glass-bubble flex rounded-full p-1">
          <button type="button" aria-pressed={mode === "overview"} className={viewClass(mode === "overview")} onClick={() => chooseMode("overview")}>
            <MapIcon className="h-3.5 w-3.5" />
            {t("history.mapOverview")}
          </button>
          <button type="button" aria-pressed={mode === "drive"} className={viewClass(mode === "drive")} onClick={() => chooseMode("drive")}>
            <Box className="h-3.5 w-3.5" />
            {t("history.mapDrive")}
          </button>
        </div>
        {/* What is pinned on the route can be hidden: only the layers this route has are offered. */}
        {(tolls.length > 0 || speedCameras.length > 0) && (
          <div className="mt-2 flex gap-1.5">
            {tolls.length > 0 && (
              <button
                type="button"
                aria-pressed={showTolls}
                title={t("history.layerTolls")}
                className={layerClass(showTolls)}
                onClick={() => toggleLayer(TOLLS_KEY, !showTolls, setShowTolls)}
              >
                <Coins className="h-3.5 w-3.5" />
                {t("history.layerTolls")}
              </button>
            )}
            {speedCameras.length > 0 && (
              <button
                type="button"
                aria-pressed={showCameras}
                title={t("history.layerCameras")}
                className={layerClass(showCameras)}
                onClick={() => toggleLayer(CAMERAS_KEY, !showCameras, setShowCameras)}
              >
                <CameraGlyph className="h-3.5 w-3.5" />
                {t("history.layerCameras")}
              </button>
            )}
          </div>
        )}
      </div>
      {/* What a pin opens: a card of ours at the foot of the map (Google's own window cuts it short on a small map), above Google's logo. */}
      {(openIncident || openCamera) && (
        <div className="pointer-events-none absolute inset-x-2 top-14 bottom-7 z-20 flex flex-col justify-end sm:right-auto sm:left-3 sm:w-72">
          <div className="styled-scrollbar pointer-events-auto max-h-full overflow-y-auto">
            {openCamera && <SpeedCameraCard camera={openCamera} positions={positions} onClose={() => setOpenCamera(null)} />}
            {openIncident && !openCamera && (
              <IncidentCard
                incident={openIncident}
                onClose={() => setOpenIncident(null)}
                onReplay={
                  onReplay &&
                  ((incident) => {
                    setOpenIncident(null);
                    setFollow(true);
                    setFramed(false);
                    onReplay(incident);
                  })
                }
              />
            )}
          </div>
        </div>
      )}
      {/* Only what is useful right now, in the middle of the bottom edge: Google's logo and credits keep their corners. */}
      {!openIncident && !openCamera && (showFullRoute || !follow) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-10 flex justify-center gap-2 px-3">
          {showFullRoute && (
            <button
              type="button"
              className={actionClass}
              onClick={() => {
                setFollow(false);
                setFramed(true);
                setFitSignal((n) => n + 1);
              }}
            >
              <Route className="h-3.5 w-3.5" />
              {t("history.mapFullRoute")}
            </button>
          )}
          {!follow && (
            <button
              type="button"
              className={actionClass}
              onClick={() => {
                setFollow(true);
                setFramed(false);
              }}
            >
              <Crosshair className="h-3.5 w-3.5" />
              {t("history.mapFollow")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
