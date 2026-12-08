/**
 * Local stand-ins for OpenStreetMap services and company websites, used by the end-to-end test.
 * Responses follow the real Overpass / Nominatim JSON formats. Websites are served on 127.0.0.x
 * loopback addresses so each fixture company has its own hostname.
 */
import { readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";

export const PORTS = { nominatim: 4101, overpass: 4102, sites: 4103 };
const site = (n: number) => `http://127.0.0.${n}:${PORTS.sites}`;

export const overpassRequests: string[] = [];

const ELEMENTS = [
  { type: "node", id: 1001, lat: 43.58, lon: -79.64, tags: { office: "property_management", name: "Lakeshore Property Management Inc.",
    website: site(2), phone: "+1 905 555 0142", "addr:housenumber": "100", "addr:street": "City Centre Drive", "addr:city": "Mississauga", "addr:postcode": "L5B 2C9" } },
  { type: "way", id: 2001, center: { lat: 43.59, lon: -79.63 }, tags: { building: "apartments", name: "The Elms",
    operator: "Lakeshore Property Management", "addr:housenumber": "25", "addr:street": "Elm Drive West", "addr:city": "Mississauga" } },
  { type: "node", id: 1002, lat: 43.6, lon: -79.7, tags: { office: "property_management", name: "Credit Valley Condo Management", website: site(3) } },
  { type: "node", id: 1003, lat: 43.6, lon: -79.7, tags: { office: "company", name: "Peel Residential Management", website: site(4), phone: "905-555-0188" } },
  { type: "node", id: 1004, lat: 43.6, lon: -79.7, tags: { office: "property_management", name: "Streetsville Property Group" } },
  { type: "way", id: 2002, center: { lat: 43.6, lon: -79.6 }, tags: { building: "apartments", name: "Maple Court", "addr:city": "Mississauga" } },
  { type: "way", id: 2003, center: { lat: 43.6, lon: -79.6 }, tags: { building: "apartments" } }, // unnamed: must be skipped
  { type: "node", id: 1005, lat: 43.6, lon: -79.6, tags: { tourism: "hotel", name: "Airport Inn" } }, // category not requested
  { type: "node", id: 1006, lat: 43.6, lon: -79.6, tags: { office: "property_management", name: "Riverbend Property Management", website: site(5) } },
  // Same phone as Lakeshore: must merge, not duplicate.
  { type: "node", id: 1007, lat: 43.6, lon: -79.6, tags: { office: "property_management", name: "Lakeshore PM Head Office", phone: "905-555-0142" } },
];

const TEAM = readFileSync(path.join(process.cwd(), "tests/fixtures/site/team.html"), "utf8").replaceAll("lakeshore-pm.test", "lakeshorepm.example");

function siteResponse(host: string, url: string): [number, string, string] {
  const n = Number(host.split(":")[0].split(".")[3]);
  if (url === "/robots.txt") {
    if (n === 3) return [200, "text/plain", "User-agent: *\nDisallow: /\n"];
    if (n === 4) return [503, "text/plain", "unavailable"];
    return [200, "text/plain", "User-agent: *\nDisallow: /private\n"];
  }
  if (n === 2) {
    if (url === "/") return [200, "text/html", `<html><head><title>Lakeshore PM</title></head><body><h1>Lakeshore Property Management</h1>
      <a href="/our-team">Our Team</a> <a href="/contact">Contact</a> <a href="/private/staff">Staff portal</a>
      <p>Call us: (905) 555-0142</p></body></html>`];
    if (url === "/our-team") return [200, "text/html", TEAM];
    if (url === "/contact") return [200, "text/html", `<html><body><p>General inquiries: <a href="mailto:info@lakeshorepm.example">info@lakeshorepm.example</a></p></body></html>`];
    if (url.startsWith("/private")) return [200, "text/html", "<p>SHOULD NOT BE FETCHED secret.person@lakeshorepm.example</p>"];
  }
  if (n === 5 && url === "/") {
    return [200, "text/html", `<html><body><h2>Contact</h2><p>Sam Patel, Facility Manager</p><p><a href="mailto:sam.patel@riverbend.example">sam.patel@riverbend.example</a></p>
      <p>We do not wish to receive unsolicited commercial electronic messages.</p></body></html>`];
  }
  return [404, "text/html", "not found"];
}

export const siteHits: string[] = [];

export function startMocks() {
  const servers = [
    http.createServer((req, res) => {
      const u = new URL(req.url ?? "/", "http://x");
      const q = u.searchParams.get("q") ?? "";
      const results = q.startsWith("Mississauga")
        ? [{ osm_type: "relation", osm_id: 7213413, class: "boundary", type: "administrative", display_name: "Mississauga, Peel, Ontario, Canada",
            boundingbox: ["43.47", "43.74", "-79.81", "-79.52"] }]
        : q.startsWith("Hamilton")
          ? [{ osm_type: "node", osm_id: 55, class: "place", type: "city", display_name: "Hamilton, Ontario, Canada", boundingbox: ["43.1", "43.4", "-80.1", "-79.6"] }]
          : [];
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(results));
    }).listen(PORTS.nominatim, "127.0.0.1"),
    http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const query = new URLSearchParams(body).get("data") ?? "";
        overpassRequests.push(query);
        const elements = query.includes("area(id:3607213413)") ? ELEMENTS : [];
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ version: 0.6, elements }));
      });
    }).listen(PORTS.overpass, "127.0.0.1"),
    http.createServer((req, res) => {
      siteHits.push(`${req.headers.host}${req.url} UA=${req.headers["user-agent"]}`);
      const [status, type, body] = siteResponse(req.headers.host ?? "", req.url ?? "/");
      res.writeHead(status, { "content-type": type }).end(body);
    }).listen(PORTS.sites, "0.0.0.0"),
  ];
  return () => Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
}
