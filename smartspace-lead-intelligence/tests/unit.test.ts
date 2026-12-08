import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractPage, looksLikePersonName } from "../src/lib/crawler/extract";
import { isAllowed } from "../src/lib/crawler/robots";
import { nameKey, phoneKey, domainOf, emailType, normalizeWebsite } from "../src/lib/normalize";
import { scoreLead, tierFor } from "../src/lib/scoring";
import { classify, buildQuery } from "../src/lib/providers/overpass";
import { emailChecks } from "../src/lib/compliance";
import { DEFAULT_SETTINGS } from "../src/lib/settings";
import { buildDrafts } from "../src/lib/pitch";

test("extracts structured and text contacts from a team page", () => {
  const html = readFileSync("tests/fixtures/site/team.html", "utf8");
  const ex = extractPage(html, "https://lakeshore-pm.test/team", "lakeshore-pm.test");
  const names = ex.people.map((p) => p.fullName).sort();
  assert.deepEqual(names, ["Daniel Okafor", "Maria Chen", "Priya Raman"]);
  const daniel = ex.people.find((p) => p.fullName === "Daniel Okafor")!;
  assert.equal(daniel.jobTitle, "Senior Property Manager");
  assert.equal(daniel.email, "daniel.okafor@lakeshore-pm.test");
  assert.equal(daniel.phone, "(905) 555-0177");
  const maria = ex.people.find((p) => p.fullName === "Maria Chen")!;
  assert.equal(maria.email, null, "another person's email is never attributed to Maria");
  assert.equal(maria.phone, null);
  const priya = ex.people.find((p) => p.fullName === "Priya Raman")!;
  assert.equal(priya.method, "website_structured_data");
  const emails = ex.emails.map((e) => e.email).sort();
  assert.ok(emails.includes("info@lakeshore-pm.test"));
  assert.ok(emails.includes("leasing@lakeshore-pm.test"));
  assert.ok(!emails.some((e) => e.includes("press")), "obfuscated addresses are not decoded");
  assert.ok(!emails.some((e) => e.includes("2x")), "image names are not emails");
  assert.equal(ex.companyLinkedin, "https://www.linkedin.com/company/lakeshore-pm-test");
  assert.equal(ex.portfolio?.count, 45);
  assert.deepEqual(ex.links.map((l) => l.url), ["https://lakeshore-pm.test/contact", "https://lakeshore-pm.test/about-us"]);
});

test("does not invent people from navigation text", () => {
  assert.equal(looksLikePersonName("Read More"), false);
  assert.equal(looksLikePersonName("Contact Us"), false);
  assert.equal(looksLikePersonName("Property Management"), false);
  assert.equal(looksLikePersonName("Jean-Luc O'Neil"), true);
});

test("detects 'no unsolicited messages' statements", () => {
  const ex = extractPage("<p>Email jane.doe@x.test. We do not wish to receive unsolicited commercial electronic messages.</p>", "https://x.test", "x.test");
  assert.equal(ex.emails[0].noUnsolicitedStatement, true);
});

test("robots.txt rules", () => {
  const robots = "User-agent: *\nDisallow: /private\nAllow: /private/ok\n\nUser-agent: BadBot\nDisallow: /";
  assert.equal(isAllowed(robots, "/team"), true);
  assert.equal(isAllowed(robots, "/private/x"), false);
  assert.equal(isAllowed(robots, "/private/ok"), true);
  assert.equal(isAllowed("User-agent: SmartSpaceLeadEngine\nDisallow: /\n\nUser-agent: *\nAllow: /", "/"), false);
  assert.equal(isAllowed("User-agent: *\nDisallow: /*.pdf$", "/a.pdf"), false);
  assert.equal(isAllowed("User-agent: *\nDisallow:", "/anything"), true);
});

test("normalization", () => {
  assert.equal(nameKey("Lakeshore Property Management Inc."), "lakeshore property management");
  assert.equal(nameKey("The Smith & Co. Ltd"), "smith and");
  assert.equal(phoneKey("+1 (905) 555-0142 ext. 12"), "9055550142");
  assert.equal(phoneKey("555-0142"), null);
  assert.equal(domainOf("WWW.Example.ca/about"), "example.ca");
  assert.equal(normalizeWebsite("example"), null);
  assert.equal(emailType("info@x.ca"), "role_based");
  assert.equal(emailType("jane.doe@x.ca"), "personal");
});

test("OSM classification and query building", () => {
  const cats = ["property_management", "apartment_building", "hotel", "condo_management"] as const;
  assert.equal(classify({ name: "Acme Property Management", office: "property_management" }, [...cats]), "property_management");
  assert.equal(classify({ name: "Acme Condo Management", office: "property_management" }, [...cats]), "condo_management");
  assert.equal(classify({ name: "The Elms", building: "apartments" }, [...cats]), "apartment_building");
  assert.equal(classify({ name: "Some Hotel", tourism: "hotel" }, ["apartment_building"]), null);
  assert.equal(classify({ building: "apartments" }, [...cats]), null, "unnamed elements are skipped");
  const q = buildQuery({ city: "X", areaId: 3600000001, bbox: [0, 0, 1, 1], displayName: "X", osmUrl: "" }, ["hotel"], 300);
  assert.match(q, /area\(id:3600000001\)->\.searchArea;/);
  assert.match(q, /nwr\["tourism"~"\^\(hotel\|motel\)\$"\]\["name"\]\(area\.searchArea\);/);
  assert.match(q, /out center tags 300;/);
});

test("scoring is explainable and evidence-based", () => {
  const base = {
    category: "property_management", city: "Mississauga", province: "ON", website: "https://x.ca", phone: "(905) 555-0142",
    email: "info@x.ca", propertiesManaged: null, propertiesManagedSource: null, linkedPropertyCount: 0, contacts: [],
    documentedInterestCount: 0,
  };
  const w = DEFAULT_SETTINGS.scoringWeights;
  const low = scoreLead(base, w, DEFAULT_SETTINGS.serviceCities);
  assert.equal(low.factors.find((f) => f.key === "opportunity")!.points, 0);
  assert.ok(low.factors.every((f) => f.reasons.length > 0));
  const high = scoreLead({
    ...base, propertiesManaged: 45, propertiesManagedSource: "https://x.ca/about", linkedPropertyCount: 5,
    contacts: [{ fullName: "Jane Doe", jobTitle: "Property Manager", isDecisionMaker: true, email: "jane@x.ca", emailStatus: "published_on_website", phone: null }],
  }, w, DEFAULT_SETTINGS.serviceCities);
  assert.ok(high.total > low.total);
  assert.equal(high.tier, tierFor(high.total));
  assert.equal(tierFor(80), "hot");
  assert.equal(tierFor(79), "warm");
  assert.equal(tierFor(59), "cold");
  const away = scoreLead({ ...base, city: "Ottawa" }, w, DEFAULT_SETTINGS.serviceCities);
  assert.ok(away.factors.find((f) => f.key === "geography")!.points < w.geography);
});

test("CASL checks block email without consent basis or mailing address", () => {
  const c = { email: "jane@x.ca", email_status: "published_on_website", casl_basis: "unknown", consent_evidence: null,
    consent_evidence_url: null, role_relevant: null, no_unsolicited_statement: false, unsubscribed_at: null, do_not_contact: false, phone: null };
  const none = { email: false, domain: false, phone: false, company: false };
  const checks = emailChecks(c, false, none, DEFAULT_SETTINGS);
  assert.equal(checks.find((x) => x.key === "basis")!.ok, false);
  assert.equal(checks.find((x) => x.key === "sender_id")!.ok, false, "mailing address is empty by default");
  const s = { ...DEFAULT_SETTINGS, sender: { ...DEFAULT_SETTINGS.sender, mailingAddress: "1 Main St, Guelph ON" } };
  const ok = emailChecks({ ...c, casl_basis: "implied_conspicuous_publication", consent_evidence_url: "https://x.ca/team", role_relevant: true }, false, none, s);
  assert.ok(ok.every((x) => x.ok), JSON.stringify(ok.filter((x) => !x.ok)));
  const blocked = emailChecks({ ...c, casl_basis: "implied_conspicuous_publication", consent_evidence_url: "u", role_relevant: true, no_unsolicited_statement: true }, false, none, s);
  assert.equal(blocked.find((x) => x.key === "no_statement")!.ok, false);
});

test("drafts only use known facts", () => {
  const drafts = buildDrafts({ companyName: "Acme PM", category: "property_management", city: "Hamilton", propertiesManaged: null,
    services: [], contact: null, repName: "Alex" }, DEFAULT_SETTINGS);
  const email = drafts.find((d) => d.kind === "email")!;
  assert.match(email.body, /^Hello,/);
  assert.doesNotMatch(email.body, /properties you manage/);
  assert.match(email.body, /Mailing address required/);
  assert.match(email.body, /unsubscribe/i);
});

test("text from adjacent elements is not glued together", () => {
  const ex = extractPage(`<div><a href="/x">Contact Us</a><a href="/y">About</a></div><p>info@glue.test</p><p>Call us today</p>
    <ul><li>We manage 12 buildings in Hamilton.</li></ul>`, "https://glue.test", "glue.test");
  assert.deepEqual(ex.emails.map((e) => e.email), ["info@glue.test"]);
  assert.equal(ex.portfolio?.evidence, "We manage 12 buildings in Hamilton.");
});

test("contact details shared by several people are not attributed to any one of them", () => {
  const html = `<html><body><div><p>Ann Lee, Property Manager</p><p>Bob Grant, Facility Manager</p>
    <a href="mailto:team@x.test">Email us</a></div></body></html>`;
  const ex = extractPage(html, "https://x.test/team", "x.test");
  assert.deepEqual(ex.people.map((p) => [p.fullName, p.email]), [["Ann Lee", null], ["Bob Grant", null]]);
});
