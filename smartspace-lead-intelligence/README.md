# SmartSpace Lead Engine

A lead discovery and qualification tool for **SmartSpace Facility Management** (smartspacefm.io).
It finds real property-management companies, condo managers and commercial buildings in Southern Ontario.
It reads their own public websites for published contacts, scores how well each one fits SmartSpace's services,
and exports the results to CSV or Excel.

> One team. One number. The whole building.

## What it does (Phase 1)

| Area | What you get |
| --- | --- |
| **Discovery** | Pick cities (Toronto, Etobicoke, Mississauga, Brampton, Oakville, Burlington, Hamilton, Vaughan, Markham, Richmond Hill, Milton, Kitchener, Waterloo, Cambridge), property types, a service focus and a count (10 to 500). A background job queries OpenStreetMap for matching organizations and buildings. |
| **De-duplication** | Matches on website domain, phone number and normalized name (plus city for single buildings). Repeat searches only add new organizations. A building run by a known operator is linked to that operator as a property. |
| **Enrichment** | Reads each organization's own website (at most 6 pages, the team/contact/about pages first). It records named people with their job titles, published emails and phones, the company LinkedIn page and portfolio-size statements, each with the URL it came from. |
| **Qualification** | 100-point score: industry relevance 25, geography 20, decision-maker accessibility 20, documented opportunity 20, multi-service potential 15. Hot is 80 or more, Warm 60–79, Cold under 60. Weights and service cities are editable in Settings, and every point has a written reason. |
| **Pitch and scripts** | A pitch, email, subject lines, call opener, gatekeeper and voicemail scripts, follow-up, discovery questions and objection handling. They are built only from facts stored on the lead, and nothing is invented. They stay drafts until a person approves them. |
| **CASL compliance** | Email drafts cannot be approved without: a consent basis with evidence; for implied consent, the published address, role relevance and no "no unsolicited messages" notice; a sender mailing address; unsubscribe text; and no suppression. The app never sends email itself. |
| **Tracking** | Stages from New Lead to Won/Lost, assignment, call/email/meeting outcomes, follow-ups in Toronto time, bulk actions, and a dashboard. |
| **Import / export** | CSV import (with dedupe and suppression), plus CSV and Excel export with 27 columns. Every unknown value is written as `Not found`. |
| **Team** | Admin, manager and sales-rep roles. Reps cannot change settings or delete leads. |

### What it will not do

- **Invent or guess contact details.** There are no email-pattern guesses (`first.last@…`) and no "probable" emails. If a detail isn't published, it's stored as *Not found*.
- **Mark emails as verified by itself.** Statuses are *published on website*, *provider-reported* (imported) or *verified*, and only a person can set *verified*.
- **Bypass website rules.** It obeys robots.txt (RFC 9309) on every page and redirect, waits between requests to the same site, and identifies itself with a User-Agent that includes your contact address. If robots.txt can't be read because of a server error, it does not crawl the site.
- **Decode obfuscated addresses** (`name [at] domain [dot] com`). The site owner hid them on purpose.
- **Log in anywhere or scrape LinkedIn.** It only records LinkedIn URLs that the organization links to from its own site.
- **Send email or make calls.** It opens your own mail client (`mailto:`) after approval, and you log the result.

## Data sources and costs

Everything in Phase 1 is **free**. No paid APIs are used.

| Source | Cost | Terms you must follow |
| --- | --- | --- |
| OpenStreetMap via the Overpass API | Free | Attribution "© OpenStreetMap contributors" (shown in the app and in the Excel export). Heavy users should run their own Overpass instance (`OVERPASS_URL`). |
| Nominatim (city boundaries) | Free | At most 1 request/second, results cached in the database, identifying User-Agent. |
| Organizations' own websites | Free | robots.txt and polite rate limits, both built in. |

OpenStreetMap coverage of *companies* is uneven, so a search for 100 property managers in one city may return fewer.
The job then tells you how many were available. Use CSV import for lists from other sources, such as association directories you have rights to.

Optional **paid** services that could raise coverage. **None are enabled**, and none will be added without your approval:

| Service | Use | Typical cost (check current pricing) |
| --- | --- | --- |
| Anthropic Claude API | Rewrite pitches and research summaries from the stored facts | Pay per use, about a few cents per lead |
| Google Places API | Better coverage of businesses than OSM | Pay per request after a monthly free allowance |
| Email finder / verifier (e.g. Hunter, NeverBounce) | Find or check professional emails | Monthly plans or per-credit pricing |

## Requirements

- Node.js 20 or newer (22 recommended)
- PostgreSQL 14 or newer: local, Docker, or a hosted database such as Supabase or Neon (their free tiers are enough)

## Install and run locally

```bash
cd smartspace-lead-intelligence
npm ci
cp .env.example .env          # then edit: DATABASE_URL, SESSION_SECRET, CRAWLER_CONTACT
npm run db:migrate            # creates the tables
npm run dev:all               # web app on http://localhost:3000 + background worker
```

On first visit you'll be sent to **/setup** to create the admin account. This only works once.
Then open **Settings** and enter SmartSpace's **mailing address**: CASL requires one in every commercial email, so email approval is blocked without it.

The **worker must be running** for discovery and website research. Jobs wait in the queue until it starts, and the app warns you if no worker has picked one up.

### Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string. For Supabase, use the *transaction pooler* URL (port 6543). |
| `SESSION_SECRET` | yes | 32+ random characters (`openssl rand -base64 48`). |
| `APP_MODE` | no | `production` (default) or `development`. Demo data can only be loaded in development, and is labelled `[DEMO]` and removable. |
| `CRAWLER_CONTACT` | yes in production | A monitored email address placed in the crawler's User-Agent. |
| `OVERPASS_URL`, `NOMINATIM_URL` | no | Your own instances, for heavy use. |
| `DATABASE_POOL_SIZE` | no | Connections per process (default 5). |
| `CRAWLER_ALLOW_PRIVATE_HOSTS` | tests only | Lets the crawler reach local fixture sites. Never set it in production. |

## Deploy

**One server with Docker (simplest):**

```bash
cp .env.example .env      # set SESSION_SECRET and CRAWLER_CONTACT
docker compose up -d --build
```

This runs Postgres, applies migrations, then starts the web app (port 3000) and the worker. Put it behind a reverse proxy with HTTPS, such as Caddy or nginx.

**Hosted:**

1. Create a database (for example Supabase) and run `npm run db:migrate` against it.
2. Host the web app anywhere that runs Next.js (Vercel, Render, Fly.io, a VPS): `npm run build && npm start`.
3. Host the **worker** as a long-running process (Render background worker, Fly.io machine, Railway, or the VPS): `npm run worker`. Serverless functions are not suitable for the worker, because jobs run for minutes.
4. Use the same env vars for both.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev:all` | Web app (dev) + worker |
| `npm run build && npm run start:all` | Production web app + worker |
| `npm run db:migrate` | Apply SQL migrations in `db/migrations` (tracked in `schema_migrations`) |
| `npm test` | Unit tests: extraction, robots.txt, normalization, scoring, CASL checks, drafts |
| `npm run test:e2e` | Full end-to-end run against a real build, worker and Postgres, using local mock OSM and websites (needs Postgres; see the top of `tests/e2e.ts`) |
| `npm run lint`, `npm run typecheck` | Static checks |

The end-to-end test covers:

- first-run setup;
- a discovery search from the UI;
- dedupe on a repeat search;
- robots.txt (disallowed paths, fully blocked sites, 5xx robots);
- the crawler's identification;
- "no unsolicited messages" detection;
- that no email is ever attributed to the wrong person;
- filters, lead detail, the CASL approval block, activity logging in Toronto time and manual verification;
- CSV/Excel export, CSV import with suppression, bulk actions and role limits;
- demo data removal, and dark and mobile layouts.

## Project layout

```
db/migrations/        SQL schema
docs/ARCHITECTURE.md  Design decisions, data model, scoring, phases
src/app/              Pages (App Router) and API routes (src/app/api)
src/components/       UI
src/lib/providers/    OpenStreetMap (Overpass) and Nominatim clients
src/lib/crawler/      robots.txt, polite fetcher, page extraction, enrichment
src/lib/leads/        Ingestion and dedupe, queries, export, import, lead detail
src/lib/jobs/         Job queue, discovery and enrichment jobs
src/lib/scoring.ts    Qualification score
src/lib/pitch.ts      Pitch and script templates
src/lib/compliance.ts CASL and calling checks
worker/               Background worker
tests/                Unit and end-to-end tests, fixtures and mock services
```

## Roadmap

- **Phase 2:** drag-and-drop pipeline board, a daily calling dashboard with call targets, and weekly and monthly reports (PDF/CSV).
- **Phase 3:** tender radar (CanadaBuys / Ontario Tenders Portal open data), API usage tracking with spend limits, and optional paid enrichment or AI drafting once costs are approved.

## Compliance note

This tool helps you follow CASL and Canada's National Do Not Call List rules, but it does not replace legal advice.
Implied consent through *conspicuous publication* only covers messages relevant to the person's role, and only if the published address carries no statement refusing unsolicited messages.
Before calling, check business numbers against your own do-not-call records. Record unsubscribes immediately; the app adds them to the suppression list.
