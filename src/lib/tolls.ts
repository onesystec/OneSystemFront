/** A toll passage the server detected for a vehicle (GET /tolls/passages): its track went through a station. */
export interface TollPassageRecord {
  id: string;
  ts: string;
  plazaId: string;
  /** The server's own placeholder (see SERVER_UNNAMED) when the map data has no name. */
  plazaName: string;
  lat: number;
  lng: number;
}

/** One time a route went through a toll station. They come in pairs: the first is the entry, the second the exit, and so on. */
export interface TollPass {
  /** Station name, empty when the map data has none. */
  name: string;
  lat: number;
  lng: number;
  ts: string;
  kind: "entry" | "exit";
  /** Which toll it belongs to: an entry and its exit share the number (1, 1, 2, 2…). */
  toll: number;
  /**
   * The entry and the exit of this toll are the same station: not a trip anyone pays for, but most likely a station crossed twice
   * (or one missed in between, which turns every later entry into an exit). It is shown, but not counted.
   */
  doubtful: boolean;
}

/** What the server calls a station OpenStreetMap left unnamed. */
const SERVER_UNNAMED = "Peaje sin identificar";

/**
 * The server's passages of one vehicle, marked as entry or exit alternately (a toll is two stations: where the vehicle took the ticket
 * and where it paid). The passages come newest first or in any order: they are put in time order here.
 */
export function pairTollPasses(records: readonly TollPassageRecord[]): TollPass[] {
  const ordered = records.slice().sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime());
  return ordered.map((p, k) => {
    const mate = ordered[k % 2 === 0 ? k + 1 : k - 1];
    return {
      name: p.plazaName === SERVER_UNNAMED ? "" : p.plazaName,
      lat: p.lat,
      lng: p.lng,
      ts: p.ts,
      kind: k % 2 === 0 ? "entry" : "exit",
      toll: Math.floor(k / 2) + 1,
      doubtful: mate?.plazaId === p.plazaId,
    };
  });
}
