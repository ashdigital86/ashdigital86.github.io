/**
 * End-to-end test: real Next.js production server + real worker + real PostgreSQL,
 * with OpenStreetMap services and company websites replaced by local fixtures (tests/mocks.ts).
 *
 *   E2E_DATABASE_URL=postgres://postgres@127.0.0.1:54322/smartspace_e2e npm run test:e2e
 *
 * The database named in E2E_DATABASE_URL is dropped and recreated.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import postgres from "postgres";
import { overpassRequests, PORTS, siteHits, startMocks } from "./mocks";

const require_ = createRequire(path.join(process.cwd(), "package.json"));
const { chromium } = require_("playwright") as typeof import("playwright");

const DB_URL = process.env.E2E_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54322/smartspace_e2e";
const APP = "http://127.0.0.1:3100";
const SHOTS = process.env.E2E_SCREENSHOTS ?? path.join(process.cwd(), "test-results");
mkdirSync(SHOTS, { recursive: true });

const env = {
  ...process.env,
  DATABASE_URL: DB_URL,
  SESSION_SECRET: "e2e-secret-e2e-secret-e2e-secret-e2e-secret",
  APP_MODE: "development",
  OVERPASS_URL: `http://127.0.0.1:${PORTS.overpass}/api/interpreter`,
  NOMINATIM_URL: `http://127.0.0.1:${PORTS.nominatim}`,
  CRAWLER_ALLOW_PRIVATE_HOSTS: "true",
  CRAWLER_CONTACT: "e2e@example.com",
  INSECURE_COOKIES: "1",
  PORT: "3100",
};

const procs: ChildProcess[] = [];
function run(cmd: string, args: string[], name: string) {
  const p = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  p.stdout!.on("data", (d) => process.env.E2E_VERBOSE && process.stdout.write(`[${name}] ${d}`));
  p.stderr!.on("data", (d) => process.stderr.write(`[${name}] ${d}`));
  procs.push(p);
  return p;
}

function killAll(sig: NodeJS.Signals) {
  for (const p of procs) {
    try { process.kill(-p.pid!, sig); } catch { /* already gone */ }
  }
}

async function waitFor<T>(fn: () => Promise<T | undefined | null | false>, what: string, timeout = 60000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const v = await fn();
      if (v) return v;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

function step(name: string) {
  console.log(`\n▶ ${name}`);
}

async function main() {
  // Fresh database
  const admin = postgres(DB_URL.replace(/\/[^/]+$/, "/postgres"), { max: 1, onnotice: () => {} });
  const dbName = DB_URL.split("/").pop()!;
  await admin.unsafe(`drop database if exists ${dbName} with (force)`);
  await admin.unsafe(`create database ${dbName}`);
  await admin.end();
  const sql = postgres(DB_URL, { max: 2, onnotice: () => {} });

  const stopMocks = startMocks();
  await new Promise<void>((res, rej) => run("npx", ["tsx", "scripts/migrate.ts"], "migrate").on("exit", (c) => (c === 0 ? res() : rej(new Error("migrate failed")))));
  run("npx", ["next", "start", "-p", "3100", "-H", "127.0.0.1"], "web");
  run("npx", ["tsx", "worker/index.ts"], "worker");
  await waitFor(() => fetch(`${APP}/login`).then((r) => r.status < 500), "web server");

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const consoleErrors: string[] = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  page.on("pageerror", (e) => consoleErrors.push(e.message));

  try {
    step("First run redirects to setup and creates the admin");
    await page.goto(APP);
    await page.waitForURL(/\/setup/);
    await page.fill('input[name="fullName"]', "Alex Admin");
    await page.fill('input[name="email"]', "alex@smartspace.example");
    await page.fill('input[name="password"]', "correct-horse-battery");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/dashboard/);
    await page.getByText("No leads yet").waitFor();
    await page.screenshot({ path: `${SHOTS}/01-dashboard-empty.png` });

    step("Setup cannot run twice");
    const again = await page.request.post(`${APP}/api/setup`, { data: { fullName: "X Y", email: "x@y.example", password: "0123456789ab" } });
    assert.equal(again.status(), 403);

    step("Discovery outside the service area is rejected");
    const bad = await page.request.post(`${APP}/api/jobs`, { data: { cities: ["Ottawa"], categories: ["hotel"], count: 5 } });
    assert.equal(bad.status(), 400);
    assert.match((await bad.json()).error, /Ottawa/);

    step("Run a discovery search from the UI");
    await page.goto(`${APP}/discover`);
    await page.getByRole("button", { name: "Toronto", exact: true }).click(); // deselect default
    await page.getByRole("button", { name: "Mississauga", exact: true }).click();
    await page.getByRole("button", { name: "Residential apartment building", exact: true }).click();
    await page.getByLabel("Number of new leads").selectOption("10");
    await page.getByRole("button", { name: "Start search" }).click();
    await page.getByText("Search started").waitFor();
    const job = await waitFor(async () => {
      const [j] = await sql`select * from jobs order by created_at desc limit 1`;
      return j && ["completed", "failed"].includes(j.status) ? j : null;
    }, "discovery job", 120000);
    assert.equal(job.status, "completed", `job error: ${job.error}`);
    console.log("  result:", JSON.stringify(job.result));
    assert.equal(job.result.created, 6, "6 distinct organizations");
    assert.equal(job.result.merged, 2, "The Elms attaches to its operator; head office merges by phone");
    assert.match(job.result.shortfall, /Only 6 new leads/);
    assert.ok(overpassRequests[0].includes("area(id:3607213413)"), "Overpass searched inside the Mississauga boundary");
    await page.reload();
    await page.getByText("6 new · 0 duplicates skipped").waitFor();
    await page.screenshot({ path: `${SHOTS}/02-discover.png`, fullPage: true });

    step("Data quality: dedupe, properties, enrichment statuses, robots.txt");
    const companies = await sql`select name, enrichment_status, phone, email, score, score_tier, properties_managed, linkedin_url from companies order by name`;
    const byName = Object.fromEntries(companies.map((c) => [c.name, c]));
    assert.ok(!byName["The Elms"], "property with an operator is not its own company");
    assert.ok(!byName["Airport Inn"] && !byName["Lakeshore PM Head Office"]);
    const lake = byName["Lakeshore Property Management Inc."];
    assert.equal(lake.enrichment_status, "done");
    assert.equal(lake.email, "info@lakeshorepm.example");
    assert.equal(lake.properties_managed, 45);
    assert.equal(lake.linkedin_url, "https://www.linkedin.com/company/lakeshore-pm-test");
    assert.equal(byName["Credit Valley Condo Management"].enrichment_status, "blocked_by_robots");
    assert.equal(byName["Peel Residential Management"].enrichment_status, "blocked_by_robots", "robots.txt 5xx = do not crawl");
    assert.equal(byName["Streetsville Property Group"].enrichment_status, "no_website");
    const [{ props }] = await sql`select count(*)::int as props from properties p join companies c on c.id = p.company_id where c.name = ${lake.name ?? "Lakeshore Property Management Inc."}`;
    assert.equal(props, 1, "The Elms linked to Lakeshore");
    assert.ok(!siteHits.some((h) => h.includes("/private")), "robots.txt Disallow respected");
    assert.ok(!siteHits.some((h) => h.startsWith("127.0.0.3") && !h.includes("robots.txt")), "fully disallowed site never fetched");
    assert.ok(siteHits.every((h) => h.includes("SmartSpaceLeadEngine/1.0") && h.includes("e2e@example.com")), "crawler identifies itself");
    const contacts = await sql`select full_name, job_title, email, email_status, is_decision_maker, no_unsolicited_statement, source_url, extraction_method from contacts order by full_name`;
    console.log("  contacts:", contacts.map((c) => `${c.full_name} <${c.email ?? "-"}> ${c.email_status}`).join("; "));
    const daniel = contacts.find((c) => c.full_name === "Daniel Okafor")!;
    assert.equal(daniel.email, "daniel.okafor@lakeshorepm.example");
    assert.equal(daniel.email_status, "published_on_website");
    assert.equal(daniel.is_decision_maker, true);
    assert.match(daniel.source_url, /\/our-team$/);
    const maria = contacts.find((c) => c.full_name === "Maria Chen");
    assert.ok(maria, "name + title from a plain list item is captured");
    assert.equal(maria!.email, null, "no email invented for Maria");
    assert.equal(maria!.email_status, "not_found");
    const sam = contacts.find((c) => c.full_name === "Sam Patel")!;
    assert.equal(sam.no_unsolicited_statement, true, "'no unsolicited messages' statement detected");
    assert.ok(!contacts.some((c) => c.email?.includes("press")), "obfuscated address not harvested");
    assert.ok(contacts.every((c) => c.email_status !== "verified"), "nothing auto-verified");
    assert.ok(lake.score > byName["Streetsville Property Group"].score, "researched lead scores higher");

    step("Repeat search finds only duplicates");
    const rerun = await page.request.post(`${APP}/api/jobs`, { data: { cities: ["Mississauga"], categories: ["property_management", "condo_management", "apartment_building"], count: 10, enrich: false } });
    assert.equal(rerun.status(), 201);
    const rerunJob = await waitFor(async () => {
      const [j] = await sql`select * from jobs where id = ${(await rerun.json()).id} and status in ('completed','failed')`;
      return j;
    }, "rerun job");
    assert.equal(rerunJob.result.created, 0);
    assert.equal(rerunJob.result.duplicate, 8);
    assert.equal((await sql`select count(*)::int as n from companies`)[0].n, 6);

    step("Lead directory: filters, search, table");
    await page.goto(`${APP}/leads`);
    await page.getByText("6 leads").waitFor();
    await page.screenshot({ path: `${SHOTS}/03-leads.png`, fullPage: true });
    await page.getByPlaceholder("Search company").fill("okafor");
    await page.getByRole("button", { name: "Search" }).click();
    await page.getByText("1 lead", { exact: true }).waitFor();
    await page.getByLabel("Contact data").selectOption("dm");
    await page.waitForURL(/hasDecisionMaker=1/);
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page.getByText("6 leads").waitFor();

    step("Lead detail: score explanation, contacts, sources");
    await page.getByRole("link", { name: "Lakeshore Property Management Inc." }).click();
    await page.getByRole("heading", { name: "Lakeshore Property Management Inc." }).waitFor();
    await page.getByText("Named decision-maker").waitFor();
    await page.getByText("Publishes a portfolio of 45 properties").waitFor();
    await page.getByText("Daniel Okafor").first().waitFor();
    await page.getByText("Research sources").waitFor();
    await page.screenshot({ path: `${SHOTS}/04-lead-detail.png`, fullPage: true });

    step("Drafts: generate, compliance blocks email approval, then passes");
    await page.getByLabel("Address drafts to").selectOption({ label: "Daniel Okafor" });
    await page.getByRole("button", { name: "Generate drafts" }).click();
    await page.getByText("Drafts created").waitFor();
    const emailDraft = (await sql`select id, body from outreach_drafts where kind = 'email'`)[0];
    assert.match(emailDraft.body, /^Hi Daniel,/);
    assert.match(emailDraft.body, /Mailing address required/);
    const blocked = await page.request.patch(`${APP}/api/drafts/${emailDraft.id}`, { data: { status: "approved" } });
    assert.equal(blocked.status(), 422);
    assert.match((await blocked.json()).error, /CASL consent basis/);
    // Approve through the UI to see the toast
    const emailItem = page.locator("li", { has: page.getByText("Cold email", { exact: true }) });
    await emailItem.getByRole("button", { name: "Approve" }).click();
    await page.getByText(/Compliance checks not met/).waitFor();

    // Fix compliance: sender address in settings + consent record
    const settings = await (await page.request.get(`${APP}/api/settings`)).json();
    settings.sender.mailingAddress = "123 Example Rd, Guelph, ON N1H 0A1";
    assert.equal((await page.request.put(`${APP}/api/settings`, { data: settings })).status(), 200);
    const danielId = (await sql`select id from contacts where full_name = 'Daniel Okafor'`)[0].id;
    await page.request.patch(`${APP}/api/contacts/${danielId}`, {
      data: { caslBasis: "implied_conspicuous_publication", consentEvidenceUrl: daniel.source_url, roleRelevant: true },
    });
    // Template drafts were generated before the address existed: regenerate, then approve.
    await page.request.post(`${APP}/api/leads/${(await sql`select id from companies where name like 'Lakeshore%'`)[0].id}/drafts`, { data: { contactId: danielId } });
    const fresh = (await sql`select id, body from outreach_drafts where kind = 'email'`)[0];
    assert.match(fresh.body, /123 Example Rd/);
    const approved = await page.request.patch(`${APP}/api/drafts/${fresh.id}`, { data: { status: "approved" } });
    assert.equal(approved.status(), 200, await approved.text());
    // Editing an approved draft sends it back to review
    await page.request.patch(`${APP}/api/drafts/${fresh.id}`, { data: { body: `${fresh.body}\nP.S.` } });
    assert.equal((await sql`select status from outreach_drafts where id = ${fresh.id}`)[0].status, "draft");

    step("Activity: log a call with a follow-up in Toronto time");
    await page.reload();
    await page.locator("form", { has: page.getByRole("button", { name: "Log activity" }) }).getByLabel("Outcome").selectOption("requested_information");
    await page.locator('input[name="followUpAt"]').last().fill("2026-12-15T10:30");
    await page.getByRole("button", { name: "Log activity" }).click();
    await page.getByText("Activity logged").waitFor();
    const [fu] = await sql`select next_follow_up_at, stage from companies where name like 'Lakeshore%'`;
    assert.equal(new Date(fu.next_follow_up_at).toISOString(), "2026-12-15T15:30:00.000Z", "10:30 Toronto (EST) = 15:30 UTC");
    assert.equal(fu.stage, "contacted");

    step("Manually verify an email (only people can verify)");
    await page.request.patch(`${APP}/api/contacts/${danielId}`, { data: { emailVerified: true } });
    assert.equal((await sql`select email_status from contacts where id = ${danielId}`)[0].email_status, "verified");

    step("CSV and Excel export");
    const csvRes = await page.request.get(`${APP}/api/export?format=csv`);
    assert.equal(csvRes.status(), 200);
    const csv = await csvRes.text();
    assert.ok(csv.startsWith("﻿Company,Category,Property names"), csv.slice(0, 80));
    assert.match(csv, /Streetsville Property Group.*Not found/);
    assert.match(csv, /daniel\.okafor@lakeshorepm\.example/);
    assert.match(csv, /openstreetmap\.org\/node\/1001/);
    const xlsx = await page.request.get(`${APP}/api/export?format=xlsx&tier=cold`);
    assert.equal(xlsx.status(), 200);
    assert.equal((await xlsx.body()).subarray(0, 2).toString(), "PK", "valid xlsx (zip) file");

    step("CSV import with de-duplication and suppression");
    await page.request.post(`${APP}/api/suppression`, { data: { kind: "company", value: "Blocked Holdings Ltd", reason: "Asked not to be contacted" } });
    const csvIn = [
      "Company,Website,Phone,City,Contact,Title,Email",
      "Lakeshore Property Management,,905-555-0142,Mississauga,Jane Doe,Property Manager,jane.doe@lakeshorepm.example",
      "Halton Hills Commercial Realty,haltonrealty.example,,Milton,,,",
      "Blocked Holdings Ltd,,,Oakville,,,",
      ",,,,,,",
    ].join("\n");
    await page.goto(`${APP}/import`);
    await page.setInputFiles('input[type="file"]', { name: "list.csv", mimeType: "text/csv", buffer: Buffer.from(csvIn) });
    await page.fill('input[name="sourceNote"]', "E2E test list");
    await page.getByRole("button", { name: "Import" }).click();
    await page.getByText("1 new leads created").waitFor();
    await page.getByText("1 matched existing leads").waitFor();
    await page.getByText("1 skipped — on suppression list").waitFor();
    const jane = (await sql`select email_status, extraction_method from contacts where full_name = 'Jane Doe'`)[0];
    assert.equal(jane.email_status, "provider_reported");
    assert.equal((await sql`select category from companies where name = 'Halton Hills Commercial Realty'`)[0].category, "commercial_real_estate");

    step("Bulk actions: stage change and assignment");
    await page.goto(`${APP}/leads?city=Mississauga`);
    await page.getByLabel("Select all on page").check();
    await page.getByLabel("Set stage").selectOption("qualified");
    await page.getByText("Updated").first().waitFor();
    const stages = await sql`select stage from companies where city = 'Mississauga'`;
    assert.ok(stages.every((s) => s.stage === "qualified" || s.stage === "contacted"), JSON.stringify(stages));

    step("Roles: a sales rep cannot change settings or delete");
    assert.equal((await page.request.post(`${APP}/api/users`, { data: { fullName: "Riley Rep", email: "riley@smartspace.example", password: "rep-password-123", role: "rep" } })).status(), 201);
    const repCtx = await browser.newContext();
    const rep = await repCtx.newPage();
    await rep.goto(`${APP}/login`);
    await rep.fill('input[name="email"]', "riley@smartspace.example");
    await rep.fill('input[name="password"]', "wrong-password");
    await rep.click('button[type="submit"]');
    await rep.getByText("Email or password is incorrect.").waitFor();
    await rep.fill('input[name="password"]', "rep-password-123");
    await rep.click('button[type="submit"]');
    await rep.waitForURL(/\/dashboard/);
    assert.equal((await rep.request.put(`${APP}/api/settings`, { data: settings })).status(), 403);
    const someId = (await sql`select id from companies limit 1`)[0].id;
    assert.equal((await rep.request.delete(`${APP}/api/leads/${someId}`)).status(), 403);
    await rep.goto(`${APP}/settings`);
    await rep.waitForURL(/denied=1/);
    assert.equal((await (await fetch(`${APP}/api/leads`)).status), 401, "anonymous API access refused");
    await repCtx.close();

    step("Demo data is labelled and removable");
    const seeded = await (await page.request.post(`${APP}/api/demo`)).json();
    assert.equal(seeded.created, 6);
    await page.goto(`${APP}/dashboard`);
    await page.getByText(/6 demo record\(s\) are loaded/).waitFor();
    await page.screenshot({ path: `${SHOTS}/05-dashboard.png`, fullPage: true });
    const removed = await (await page.request.delete(`${APP}/api/demo`)).json();
    assert.equal(removed.removed, 6);

    step("Dark mode and mobile layout render");
    await page.goto(`${APP}/leads`);
    await page.getByLabel("Toggle dark mode").click();
    await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
    await page.screenshot({ path: `${SHOTS}/06-leads-dark.png` });
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await ctx.storageState() });
    const m = await mobile.newPage();
    await m.goto(`${APP}/dashboard`);
    await m.getByLabel("Open menu").click();
    await m.getByRole("link", { name: "Lead directory" }).last().click();
    await m.waitForURL(/\/leads/);
    await m.screenshot({ path: `${SHOTS}/07-mobile.png` });
    await mobile.close();

    const relevantErrors = consoleErrors.filter((e) => !/Failed to load resource: the server responded with a status of (4\d\d)/.test(e));
    assert.deepEqual(relevantErrors, [], "no browser console errors");
    console.log("\n✅ All end-to-end checks passed");
  } catch (err) {
    await page.screenshot({ path: `${SHOTS}/failure.png`, fullPage: true }).catch(() => {});
    throw err;
  } finally {
    await browser.close();
    await sql.end();
    killAll("SIGTERM");
    await stopMocks();
  }
}

main().then(() => process.exit(0)).catch((e) => {
  console.error("\n❌", e);
  killAll("SIGKILL");
  process.exit(1);
});
