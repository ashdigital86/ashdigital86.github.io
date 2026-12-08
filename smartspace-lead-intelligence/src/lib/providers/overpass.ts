import { env, userAgent } from "../env";
import { waitTurn } from "../ratelimit";
import type { CategoryKey } from "../taxonomy";
import type { CityArea } from "./nominatim";

/** Overpass tag selectors per lead category. Each entry is a list of filter strings. */
const SELECTORS: Record<CategoryKey, string[]> = {
  property_management: [
    `["office"="property_management"]["name"]`,
    `["office"~"^(company|estate_agent)$"]["name"~"propert|management|residential|apartment",i]`,
  ],
  condo_management: [
    `["office"~"^(property_management|company|estate_agent)$"]["name"~"condo|strata",i]`,
  ],
  commercial_real_estate: [
    `["office"~"^(estate_agent|company|property_management)$"]["name"~"commercial|realty|properties|real estate|developments|reit|investments",i]`,
  ],
  apartment_building: [`["building"="apartments"]["name"]`, `["residential"="apartments"]["name"]`],
  office_building: [`["building"="office"]["name"]`, `["building"="commercial"]["name"]`],
  industrial_warehouse: [
    `["building"~"^(warehouse|industrial)$"]["name"]`,
    `["landuse"="industrial"]["name"]`,
    `["industrial"]["name"]`,
  ],
  shopping_centre: [`["shop"="mall"]["name"]`, `["building"="retail"]["name"~"centre|center|plaza|mall|square",i]`],
  hotel: [`["tourism"~"^(hotel|motel)$"]["name"]`],
  retirement_residence: [
    `["amenity"="social_facility"]["social_facility"~"^(assisted_living|nursing_home)$"]["name"]`,
    `["amenity"="social_facility"]["social_facility:for"="senior"]["name"]`,
    `["amenity"="nursing_home"]["name"]`,
  ],
  healthcare_facility: [`["amenity"~"^(hospital|clinic)$"]["name"]`, `["healthcare"~"^(hospital|clinic|centre)$"]["name"]`],
};

export function buildQuery(area: CityArea, categories: CategoryKey[], limit: number): string {
  const scope = area.areaId ? "(area.searchArea)" : `(${area.bbox.join(",")})`;
  const lines: string[] = [];
  for (const c of categories) for (const sel of SELECTORS[c]) lines.push(`  nwr${sel}${scope};`);
  return [
    "[out:json][timeout:120];",
    area.areaId ? `area(id:${area.areaId})->.searchArea;` : "",
    "(",
    ...lines,
    ");",
    `out center tags ${limit};`,
  ].filter(Boolean).join("\n");
}

export interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** Classifies an OSM element into one of the requested categories, mirroring SELECTORS. */
export function classify(tags: Record<string, string>, wanted: CategoryKey[]): CategoryKey | null {
  const name = tags.name ?? "";
  if (!name) return null;
  const office = tags.office ?? "";
  const checks: [CategoryKey, boolean][] = [
    ["condo_management", /^(property_management|company|estate_agent)$/.test(office) && /condo|strata/i.test(name)],
    ["commercial_real_estate", /^(estate_agent|company|property_management)$/.test(office) &&
      /commercial|realty|properties|real estate|developments|reit|investments/i.test(name) && !/condo/i.test(name)],
    ["property_management", office === "property_management" ||
      (/^(company|estate_agent)$/.test(office) && /propert|management|residential|apartment/i.test(name))],
    ["shopping_centre", tags.shop === "mall" || (tags.building === "retail" && /centre|center|plaza|mall|square/i.test(name))],
    ["hotel", /^(hotel|motel)$/.test(tags.tourism ?? "")],
    ["retirement_residence", (tags.amenity === "social_facility" &&
      (/^(assisted_living|nursing_home)$/.test(tags.social_facility ?? "") || tags["social_facility:for"] === "senior")) ||
      tags.amenity === "nursing_home"],
    ["healthcare_facility", /^(hospital|clinic)$/.test(tags.amenity ?? "") || /^(hospital|clinic|centre)$/.test(tags.healthcare ?? "")],
    ["apartment_building", tags.building === "apartments" || tags.residential === "apartments"],
    ["office_building", tags.building === "office" || tags.building === "commercial"],
    ["industrial_warehouse", /^(warehouse|industrial)$/.test(tags.building ?? "") || tags.landuse === "industrial" || !!tags.industrial],
  ];
  for (const [cat, ok] of checks) if (ok && wanted.includes(cat)) return cat;
  return null;
}

export async function queryOverpass(query: string): Promise<OsmElement[]> {
  // Be gentle with the shared public instance.
  await waitTurn("overpass", 2000);
  const res = await fetch(env.overpassUrl, {
    method: "POST",
    headers: { "User-Agent": userAgent(), "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ data: query }).toString(),
    signal: AbortSignal.timeout(180000),
  });
  if (res.status === 429) throw new Error("OpenStreetMap Overpass rate limit reached. Try again in a few minutes.");
  if (res.status === 504) throw new Error("OpenStreetMap Overpass timed out. Try fewer categories or a smaller city.");
  if (!res.ok) throw new Error(`Overpass returned HTTP ${res.status}`);
  const json = (await res.json()) as { elements?: OsmElement[]; remark?: string };
  if (json.remark && /error|timed out/i.test(json.remark)) throw new Error(`Overpass: ${json.remark}`);
  return json.elements ?? [];
}

export interface OsmCandidate {
  osmType: OsmElement["type"];
  osmId: number;
  sourceUrl: string;
  name: string;
  category: CategoryKey;
  website: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  postalCode: string | null;
  operator: string | null;
  operatorWebsite: string | null;
  lat: number | null;
  lon: number | null;
}

export function toCandidate(el: OsmElement, category: CategoryKey, fallbackCity: string): OsmCandidate {
  const t = el.tags ?? {};
  const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
  const address = street ? (t["addr:unit"] ? `${t["addr:unit"]}-${street}` : street) : null;
  return {
    osmType: el.type,
    osmId: el.id,
    sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    name: t.name.trim(),
    category,
    website: t.website ?? t["contact:website"] ?? t.url ?? null,
    phone: t.phone ?? t["contact:phone"] ?? null,
    email: t.email ?? t["contact:email"] ?? null,
    address,
    city: t["addr:city"] ?? fallbackCity,
    postalCode: t["addr:postcode"] ?? null,
    operator: t.operator?.trim() || null,
    operatorWebsite: t["operator:website"] ?? null,
    lat: el.lat ?? el.center?.lat ?? null,
    lon: el.lon ?? el.center?.lon ?? null,
  };
}
