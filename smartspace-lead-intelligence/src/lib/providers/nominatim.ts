import { db } from "../db";
import { env, userAgent } from "../env";
import { waitTurn } from "../ratelimit";

export interface CityArea {
  city: string;
  /** Overpass area id when the city resolves to an OSM boundary relation. */
  areaId: number | null;
  /** [south, west, north, east] fallback. */
  bbox: [number, number, number, number];
  displayName: string;
  osmUrl: string;
}

interface NominatimResult {
  osm_type: string;
  osm_id: number;
  class: string;
  type: string;
  display_name: string;
  boundingbox: [string, string, string, string];
}

/** Resolves a Southern Ontario city name to an OSM area. Cached permanently in the database. */
export async function resolveCity(city: string): Promise<CityArea> {
  const key = `city:${city.toLowerCase()}`;
  const [cached] = await db()<{ data: CityArea }[]>`select data from geo_cache where key = ${key}`;
  if (cached) return cached.data;

  // Nominatim usage policy: at most 1 request per second, identifying User-Agent.
  await waitTurn("nominatim", 1100);
  const url = new URL("/search", env.nominatimUrl);
  url.searchParams.set("q", `${city}, Ontario, Canada`);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "5");
  url.searchParams.set("countrycodes", "ca");
  const res = await fetch(url, { headers: { "User-Agent": userAgent(), Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Nominatim returned HTTP ${res.status} for "${city}"`);
  const results = (await res.json()) as NominatimResult[];
  if (!results.length) throw new Error(`Could not find "${city}" in OpenStreetMap.`);

  const best =
    results.find((r) => r.osm_type === "relation" && r.class === "boundary") ??
    results.find((r) => r.osm_type === "relation") ??
    results[0];
  const [s, n, w, e] = best.boundingbox.map(Number);
  const area: CityArea = {
    city,
    areaId: best.osm_type === "relation" ? 3600000000 + Number(best.osm_id) : null,
    bbox: [s, w, n, e],
    displayName: best.display_name,
    osmUrl: `https://www.openstreetmap.org/${best.osm_type}/${best.osm_id}`,
  };
  await db()`insert into geo_cache (key, data) values (${key}, ${db().json(area as never)}) on conflict (key) do nothing`;
  return area;
}
