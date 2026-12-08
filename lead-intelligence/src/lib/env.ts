/** Server-side configuration read from environment variables. */
export const env = {
  databaseUrl: process.env.DATABASE_URL ?? "",
  sessionSecret: process.env.SESSION_SECRET ?? "",
  appMode: (process.env.APP_MODE ?? "production") as "production" | "development",
  overpassUrl: process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter",
  nominatimUrl: process.env.NOMINATIM_URL ?? "https://nominatim.openstreetmap.org",
  /** Contact address placed in the crawler's User-Agent (required by OSM and polite crawling). */
  crawlerContact: process.env.CRAWLER_CONTACT ?? "info@smartspacefm.ca",
  /** Only for automated tests: allow the crawler to reach localhost fixture sites. */
  allowPrivateHosts: process.env.CRAWLER_ALLOW_PRIVATE_HOSTS === "true",
};

export function isProduction() {
  return env.appMode !== "development";
}

export function userAgent() {
  return `SmartSpaceLeadEngine/1.0 (+https://smartspacefm.io; ${env.crawlerContact})`;
}
