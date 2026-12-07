import { useEffect, useRef, useState } from "react";
import { ColorScheme, InfoWindow, Map, Marker, Polyline, RenderingType, useMap } from "@vis.gl/react-google-maps";
import { Box, Crosshair, ListOrdered, Map as MapIcon, Route } from "lucide-react";
import { MapResizeOnChange } from "../MapFullscreenControl";
import { MapHud, MapVignette, unrotated, useMapOrientation } from "../map/MapHud";
import { MapsProvider } from "../MapsProvider";
import { TripsPanel, type TripEvent } from "./TripsPanel";
import { useTheme } from "../../context/ThemeContext";
import { useLanguage } from "../../i18n";
import { INCIDENT_LABELS, incidentDetail, type Incident } from "../../lib/drivingBehavior";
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
import { getPlaybackIcon, getRouteEndIcon, getTollIcon } from "../../lib/markerIcon";
import type { TollPass } from "../../lib/tolls";
import { buildRouteSegments, isOver, type Limits } from "../../lib/speedTimeline";
import type { Position, Trip } from "../../lib/types";
import { formatDateTime } from "../../lib/time";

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
  /** The page's own full screen (see useInAppFullscreen): whether the map covers the screen, and the button that toggles it. */
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  /** Called when a pin is opened, so playback can jump to that moment. */
  onIncidentSelect?: (incident: Incident) => void;
  /** The trips of the period, listed beside the route; the one opened is drawn over it and the map frames it. */
  trips?: Trip[];
  activeTripIndex?: number | null;
  onSelectTrip?: (trip: Trip) => void;
  /** What happened in the opened trip, listed under it; choosing one goes to its moment and place. */
  tripEvents?: TripEvent[];
  tripEventsLoading?: boolean;
  tripEventsFailed?: boolean;
  onSelectTripEvent?: (event: TripEvent) => void;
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

type Mode = "overview" | "drive";
const MODE_KEY = "history-map-mode";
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
  /** The list of trips covers the left of the map: the whole route is framed beside it. */
  listOpen: boolean;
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
function MapCamera({ positions, currentPosition, currentIndex, mode, follow, onUserMove, fitSignal, listOpen }: MapCameraProps) {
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
    fitBoundsKeepingView(map, bounds, { top: 72, right: 72, bottom: 40, left: listOpen ? 340 : 40 });
    // Opening or closing the list does not frame the map again by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, fitSignal, positions]);

  return null;
}

const TRIPS_KEY = "onesystem.history.trips";

/** On a computer the list of trips is there from the start (there is room beside the route) until the person closes it; on a phone it is asked for. */
function readTripsOpen(): boolean {
  if (!window.matchMedia("(min-width: 1024px)").matches) return false;
  try {
    return localStorage.getItem(TRIPS_KEY) !== "0";
  } catch {
    return true;
  }
}

/** The reports of a trip, in order (the route is already oldest to newest). */
function tripPath(positions: Position[], trip: Trip): google.maps.LatLngLiteral[] {
  const start = new Date(trip.startedAt).getTime();
  const end = new Date(trip.endedAt).getTime();
  return positions.filter((p) => {
    const at = new Date(p.ts).getTime();
    return at >= start && at <= end;
  }).map((p) => ({ lat: p.lat, lng: p.lng }));
}

/** Goes to an incident chosen from a list. */
function IncidentFocus({ incident }: { incident: Incident | null }) {
  const map = useMap();
  useEffect(() => {
    if (!map || !incident) return;
    map.panTo({ lat: incident.lat, lng: incident.lng });
    if ((map.getZoom() ?? 0) < 15) map.setZoom(15);
  }, [map, incident]);
  return null;
}

/** Frames the trip that was opened (keeping the 3D tilt), leaving room for the list when it is open. */
function TripFocus({ path, signal, listOpen }: { path: google.maps.LatLngLiteral[]; signal: number; listOpen: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (!map || signal === 0 || path.length === 0) return;
    const bounds = new google.maps.LatLngBounds();
    for (const point of path) bounds.extend(point);
    fitBoundsKeepingView(map, bounds, { top: 72, right: 72, bottom: 40, left: listOpen ? 340 : 40 });
    // Only a new choice frames the map again, not the list opening or the route being redrawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, signal]);
  return null;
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
  onIncidentSelect,
  fullscreen = false,
  onToggleFullscreen,
  trips = [],
  activeTripIndex = null,
  onSelectTrip,
  tripEvents = [],
  tripEventsLoading = false,
  tripEventsFailed = false,
  onSelectTripEvent,
  focusIncident = null,
}: HistoryMapViewProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const { theme } = useTheme();
  const { t, locale } = useLanguage();
  const [follow, setFollow] = useState(true);
  const [fitSignal, setFitSignal] = useState(0);
  const [mode, setMode] = useState<Mode>(readMode);
  const [openIncident, setOpenIncident] = useState<Incident | null>(null);
  const [tripsOpen, setTripsOpen] = useState(readTripsOpen);
  const [tripSignal, setTripSignal] = useState(0);

  // Another vehicle or period brings other events: a pin left open would point at nothing.
  useEffect(() => setOpenIncident(null), [incidents]);
  useEffect(() => {
    if (focusIncident) {
      setFollow(false);
      setOpenIncident(focusIncident);
    }
  }, [focusIncident]);

  // A different vehicle or period starts over, following the vehicle.
  useEffect(() => setFollow(true), [positions]);

  if (!apiKey) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-400 dark:text-slate-500">
        Falta configurar VITE_GOOGLE_MAPS_API_KEY.
      </div>
    );
  }

  const segments = buildRouteSegments(positions, speedLimit);
  const activeTrip = trips.find((trip) => trip.index === activeTripIndex) ?? null;
  const activePath = activeTrip ? tripPath(positions, activeTrip) : [];
  const center = currentPosition ?? positions[0]!;

  const stopFollowing = () => setFollow(false);
  function showTrips(open: boolean) {
    setTripsOpen(open);
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    try {
      localStorage.setItem(TRIPS_KEY, open ? "1" : "0");
    } catch {
      // not remembered, that is all
    }
  }
  function chooseMode(next: Mode) {
    setMode(next);
    setFollow(true);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // not remembered, that is all
    }
  }
  const buttonClass = (active = false) =>
    `glass-bubble flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
      active ? "text-blue-600 ring-2 ring-blue-400/50 dark:text-sky-300 dark:ring-sky-400/40" : "text-slate-700 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white"
    }`;

  return (
    <MapsProvider apiKey={apiKey}>
      <div className="relative h-full [container-type:size]">
        <Map
          key={theme}
          className="h-full"
          defaultCenter={{ lat: center.lat, lng: center.lng }}
          defaultZoom={14}
          defaultTilt={prefersThreeD() ? PRO_TILT : 0}
          gestureHandling="greedy"
          // None of Google's buttons: the map's own glass column (MapHud) does 3D, turning, north, zoom and full screen.
          disableDefaultUI
          mapId={MAP_ID}
          renderingType={RenderingType.VECTOR}
          colorScheme={theme === "dark" ? ColorScheme.DARK : ColorScheme.LIGHT}
        >
          <MapResizeOnChange trigger={fullscreen} />
          <MapCamera
            positions={positions}
            currentPosition={currentPosition}
            currentIndex={currentIndex}
            mode={mode}
            follow={follow}
            onUserMove={stopFollowing}
            fitSignal={fitSignal}
            listOpen={tripsOpen && window.matchMedia("(min-width: 640px)").matches}
          />

          {segments.map((segment, i) => (
            <NeonLine key={i} path={segment.path} color={segment.violation ? "#ef4444" : "#3b82f6"} />
          ))}

          {activePath.length > 1 && <NeonLine path={activePath} color="#a855f7" />}
          <TripFocus path={activePath} signal={tripSignal} listOpen={tripsOpen} />
          <IncidentFocus incident={focusIncident} />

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

          {tolls.map((toll, i) => (
            <Marker
              key={`toll-${i}`}
              position={{ lat: toll.lat, lng: toll.lng }}
              icon={getTollIcon(toll.kind, toll.toll, toll.doubtful)}
              title={`${t("history.toll")} ${toll.toll} · ${t(toll.kind === "entry" ? "history.tollEntry" : "history.tollExit")}: ${toll.name || t("history.tollUnnamed")}${toll.doubtful ? ` (${t("history.tollDoubtShort")})` : ""}`}
              zIndex={6}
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
                setOpenIncident(incident);
                onIncidentSelect?.(incident);
              }}
            />
          ))}

          {openIncident && (
            <InfoWindow
              position={{ lat: openIncident.lat, lng: openIncident.lng }}
              pixelOffset={[0, -PIN_HEIGHT]}
              onCloseClick={() => setOpenIncident(null)}
            >
              <div className="text-slate-900">
                <p className="text-sm font-semibold">{t(INCIDENT_LABELS[openIncident.type])}</p>
                <p className="text-xs">{incidentDetail(t, openIncident)}</p>
                <p className="text-xs text-slate-500">
                  {formatDateTime(openIncident.ts, locale, { dateStyle: "short", timeStyle: "short" })}
                </p>
              </div>
            </InfoWindow>
          )}

          {currentPosition && <PlaybackMarker position={currentPosition} overLimit={isOver(currentPosition.speed, speedLimit, currentIndex)} />}
        </Map>
        <MapVignette />
        {tripsOpen && (
          <TripsPanel
            trips={trips}
            activeIndex={activeTripIndex}
            events={tripEvents}
            eventsLoading={tripEventsLoading}
            eventsFailed={tripEventsFailed}
            onSelectEvent={(event) => onSelectTripEvent?.(event)}
            onClose={() => showTrips(false)}
            onSelect={(trip) => {
              setFollow(false);
              onSelectTrip?.(trip);
              setTripSignal((n) => n + 1);
            }}
          />
        )}
        <MapHud side="right" traffic={false} className="top-1/2 right-3 -translate-y-1/2" fullscreen={fullscreen} onToggleFullscreen={onToggleFullscreen} />
        <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-2 pr-16">
          <button type="button" className={buttonClass(mode === "overview")} onClick={() => chooseMode("overview")}>
            <MapIcon className="h-3.5 w-3.5" />
            {t("history.mapOverview")}
          </button>
          <button type="button" className={buttonClass(mode === "drive")} onClick={() => chooseMode("drive")}>
            <Box className="h-3.5 w-3.5" />
            {t("history.mapDrive")}
          </button>
          {mode === "overview" && (
            <button
              type="button"
              className={buttonClass()}
              onClick={() => {
                setFollow(false);
                setFitSignal((n) => n + 1);
              }}
            >
              <Route className="h-3.5 w-3.5" />
              {t("history.mapFullRoute")}
            </button>
          )}
          {trips.length > 0 && (
            <button type="button" className={buttonClass(tripsOpen)} onClick={() => showTrips(!tripsOpen)}>
              <ListOrdered className="h-3.5 w-3.5" />
              {t("history.trips", { count: trips.length })}
            </button>
          )}
          {!follow && (
            <button type="button" className={buttonClass()} onClick={() => setFollow(true)}>
              <Crosshair className="h-3.5 w-3.5" />
              {t("history.mapFollow")}
            </button>
          )}
        </div>
      </div>
    </MapsProvider>
  );
}
