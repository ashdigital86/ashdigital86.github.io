# SmartSpace Lead Engine — Architecture and Implementation Plan

## Goals

A permanent, reusable internal tool for SmartSpace Facility Management's sales team that:

1. Discovers **real** businesses and properties in Southern Ontario from authorized, open data sources.
2. Enriches them with **publicly published** contact details from each organization's own website, recording the source URL and date for every fact.
3. Qualifies each lead with an explainable, adjustable 100-point score.
4. Produces draft pitches and call scripts that stay drafts until a person approves them.
5. Stores everything in a database with de-duplication, and exports to CSV and Excel.

Hard rules built into the code:

* No fabricated contacts. A missing value is stored as `NULL` and shown as **Not found**.
* No guessed emails. Email status is one of `not_found`, `published_on_website`, `provider_reported` or `verified`. Only a person can set `verified`.
* robots.txt is always honoured, requests are rate-limited per domain, and the crawler identifies itself with a User-Agent that carries a contact address.
* No logins, no private accounts, no LinkedIn scraping. A LinkedIn URL is stored only when the organization publishes it on its own website, or when a person enters it.
* Outreach drafts need manual approval, and approval is blocked when compliance information is missing.

## Why this architecture

| Concern | Choice | Reason |
|---|---|---|
| UI and API | **Next.js (App Router) + TypeScript + Tailwind CSS** | One codebase for the dashboard and server routes. |
| Database | **PostgreSQL** (Supabase free tier, Neon, or local Docker) | Relational data (companies, properties and contacts are many-to-many), `SKIP LOCKED` job queue, full SQL for reports. |
| Long-running research | **Separate worker process** (`npm run worker`) | Discovering 100+ leads and politely crawling their websites takes minutes, which exceeds serverless request limits. The worker claims jobs from a Postgres `jobs` table. |
| Auth | Built-in email/password (bcrypt) + signed HTTP-only session cookie; roles `admin`, `manager`, `rep` | No third-party dependency or cost. Roles are enforced in every API route. |
| Hosting | Docker Compose (app + worker + Postgres) on any small VPS or office PC, **or** Vercel/any Node host for the app plus a small always-on host for the worker | Free or very low cost; the worker must be always on. |

## Data sources

### Free (version 1)

| Source | Used for | Terms |
|---|---|---|
| **OpenStreetMap via Overpass API** | Finding named businesses and buildings by category inside a city boundary: office buildings, warehouses, industrial sites, hotels, shopping centres, retirement residences, healthcare facilities, apartment buildings, property-management and real-estate offices. Returns name, address, phone, website, email, operator (often the management company) where mappers recorded them. | ODbL — attribution required ("© OpenStreetMap contributors"). Fair-use limits on the public instance; the endpoint is configurable so a self-hosted Overpass can be used. |
| **Nominatim** | Resolving a city name to its OSM boundary. Cached permanently in the database. | Max 1 request/second, identifying User-Agent required. |
| **The organization's own public website** | Published emails (`mailto:` and text), phone numbers, team/leadership names and titles (schema.org `Person` data and "Name — Title" patterns), portfolio size statements ("we manage 40 buildings"), LinkedIn links the organization itself publishes. | robots.txt honoured; at most N pages per site (default 6); 1 request per ~1.5 s per domain; HTML only; 1 MB per page. |
| **CSV import** | Bringing in lists from trade associations, events, or purchased lists the user is licensed to use. | User's responsibility to have rights to the list. |

### Paid (not enabled until costs are approved)

| Service | Would add | Cost notes |
|---|---|---|
| Anthropic Claude API | AI research summaries, AI-written personalized emails and scripts, better name/title extraction | Usage-based per token. See README "Costs" for an estimate per lead. |
| Google Places API | More complete business listings and phone numbers than OSM | Usage-based per request after any free monthly allowance; check Google's current pricing page. |
| Email-finder services (e.g. Hunter.io) | Provider-reported professional emails | Free tier is small; paid plans per month. Results would be stored as `provider_reported`, never `verified`. |

## Data model (simplified)

```
users ──< jobs ──< job_logs
companies ──< properties
companies ──< contacts >──< contact_properties >── properties
companies ──< sources (URL + date for every fact)
companies ──< outreach_drafts (status: draft/approved/rejected)
companies ──< activities (calls, emails, notes, follow-ups)
suppression (email / domain / phone / company)
settings (single row: service cities, scoring weights, crawler identity, sender identity)
geo_cache, robots_cache, api_usage
```

A **lead** is a `companies` row. An apartment building or mall found in OSM becomes a `properties` row. When the OSM data names an operator (the management company), the property is attached to that company; otherwise the property's own name becomes the company record. One contact can be linked to many properties.

### De-duplication

* Companies: same website domain, **or** same normalized name in the same city, **or** same normalized phone number.
* Properties: same OSM element, or same normalized address.
* Contacts: same email within a company, or same normalized full name within a company.
* Every new lead is checked against the suppression list.

## Lead scoring (100 points, weights adjustable in Settings)

| Factor | Default weight | Evidence used |
|---|---|---|
| Property and industry relevance | 25 | Category of the lead (e.g. property management = high, single clinic = lower). |
| Geographic service fit | 20 | City is in the configured service area. |
| Decision-maker accessibility | 20 | A named decision-maker title, a published email, a phone number, a website. |
| Documented opportunity | 20 | Only evidence with a source: portfolio size statement, multiple properties linked, a linked public tender. Never assumed. |
| Multiple-service potential | 15 | How many SmartSpace services fit this property type, and portfolio size. |

Hot ≥ 80, Warm 60–79, Cold < 60. Every score stores a line-by-line explanation. Scores measure **fit**, not buying intent.

## Phases

**Phase 1 (this build):** auth and roles, discovery jobs (OSM), website enrichment, scoring, template pitches and call scripts with approval, lead directory with filters, bulk actions, lead detail, manual contact entry, CSV import, CSV and Excel export, suppression list, basic CASL fields, settings.

**Phase 2:** sales pipeline (Kanban), daily calling dashboard with outcomes and follow-ups (America/Toronto), weekly reports with PDF/CSV export.

**Phase 3:** tender radar (CanadaBuys open data and other public feeds), optional paid integrations once approved (Claude AI outreach, Google Places, email finders), API usage tracking with spend limits.
