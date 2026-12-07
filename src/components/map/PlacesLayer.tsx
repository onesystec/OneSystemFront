import { Circle, Marker } from "@vis.gl/react-google-maps";
import type { Geofence } from "../../lib/types";

const COLOR = "#7c3aed";

/** A small square, so a place is never mistaken for a vehicle. */
const ICON = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"><rect x="2" y="2" width="14" height="14" rx="4" fill="${COLOR}" stroke="white" stroke-width="2"/><circle cx="9" cy="9" r="2.5" fill="white"/></svg>`,
)}`;

/** The person's own places (depot, customers…): each circle geofence with its name, under the vehicles. */
export function PlacesLayer({ places, theme }: { places: Geofence[]; theme: "light" | "dark" }) {
  return (
    <>
      {places.map((place) => {
        if (place.lat == null || place.lng == null || place.radiusMeters == null) return null;
        const center = { lat: place.lat, lng: place.lng };
        return (
          <span key={place.id}>
            <Circle center={center} radius={place.radiusMeters} strokeColor={COLOR} strokeOpacity={0.55} strokeWeight={1.5} fillColor={COLOR} fillOpacity={0.1} clickable={false} />
            <Marker
              position={center}
              title={place.name}
              clickable={false}
              zIndex={1}
              icon={{ url: ICON, anchor: new google.maps.Point(9, 9), labelOrigin: new google.maps.Point(9, 27) }}
              label={{ text: place.name, className: "place-label", color: theme === "dark" ? "#ddd6fe" : "#5b21b6" }}
            />
          </span>
        );
      })}
    </>
  );
}
