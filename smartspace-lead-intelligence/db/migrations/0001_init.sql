-- SmartSpace Lead Engine: initial schema
-- Runs on PostgreSQL 14+ (Supabase, Neon, RDS, local Docker).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Users and settings
-- ---------------------------------------------------------------------------
create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text not null,
  password_hash text not null,
  role text not null default 'rep' check (role in ('admin', 'manager', 'rep')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index users_email_key on users (lower(email));

create table settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references users (id) on delete set null
);
insert into settings (id) values (1);

-- ---------------------------------------------------------------------------
-- Leads: companies, properties, contacts
-- ---------------------------------------------------------------------------
create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null,
  category text not null,
  website text,
  domain text,
  phone text,
  phone_key text,
  email text,
  email_source_url text,
  address text,
  city text,
  province text default 'ON',
  postal_code text,
  properties_managed int,
  properties_managed_evidence text,
  properties_managed_source_url text,
  linkedin_url text,
  services text[] not null default '{}',
  score int,
  score_tier text check (score_tier in ('hot', 'warm', 'cold')),
  score_breakdown jsonb,
  stage text not null default 'new_lead' check (stage in (
    'new_lead', 'researching', 'qualified', 'contacted', 'follow_up', 'interested',
    'meeting_booked', 'proposal_sent', 'negotiation', 'won', 'lost')),
  assigned_to uuid references users (id) on delete set null,
  estimated_value numeric(12, 2),
  next_follow_up_at timestamptz,
  meeting_at timestamptz,
  notes text,
  enrichment_status text not null default 'pending' check (enrichment_status in (
    'pending', 'queued', 'running', 'done', 'no_website', 'blocked_by_robots', 'failed')),
  enrichment_error text,
  enriched_at timestamptz,
  verified_at timestamptz,
  verified_by uuid references users (id) on delete set null,
  do_not_contact boolean not null default false,
  source text not null check (source in ('osm', 'csv', 'manual', 'demo')),
  is_demo boolean not null default false,
  discovered_by_job uuid,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index companies_domain_key on companies (domain) where domain is not null;
create index companies_name_city_idx on companies (name_key, city);
create index companies_phone_idx on companies (phone_key) where phone_key is not null;
create index companies_stage_idx on companies (stage);
create index companies_score_idx on companies (score desc nulls last);
create index companies_city_idx on companies (city);
create index companies_category_idx on companies (category);

create table properties (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies (id) on delete cascade,
  name text,
  category text not null,
  address text,
  address_key text,
  city text,
  postal_code text,
  lat double precision,
  lon double precision,
  osm_type text,
  osm_id bigint,
  website text,
  phone text,
  operator text,
  source_url text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index properties_osm_key on properties (osm_type, osm_id) where osm_id is not null;
create index properties_address_idx on properties (address_key) where address_key is not null;
create index properties_company_idx on properties (company_id);

create table contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies (id) on delete cascade,
  full_name text,
  name_key text,
  job_title text,
  is_decision_maker boolean not null default false,
  email text,
  email_type text check (email_type in ('personal', 'role_based')),
  email_status text not null default 'not_found' check (email_status in (
    'not_found', 'published_on_website', 'provider_reported', 'verified')),
  phone text,
  linkedin_url text,
  source_url text,
  extraction_method text not null check (extraction_method in (
    'website_structured_data', 'website_text', 'website_mailto', 'osm', 'manual', 'csv_import', 'demo')),
  reviewed boolean not null default false,
  verified_at timestamptz,
  verified_by uuid references users (id) on delete set null,
  -- CASL
  casl_basis text not null default 'unknown' check (casl_basis in (
    'unknown', 'express_consent', 'implied_conspicuous_publication',
    'implied_existing_business_relationship', 'implied_inquiry', 'none')),
  consent_evidence text,
  consent_evidence_url text,
  consent_recorded_at timestamptz,
  role_relevant boolean,
  no_unsolicited_statement boolean not null default false,
  unsubscribed_at timestamptz,
  do_not_contact boolean not null default false,
  collected_at timestamptz not null default now(),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index contacts_email_key on contacts (company_id, lower(email)) where email is not null;
create index contacts_company_idx on contacts (company_id);
create index contacts_name_idx on contacts (company_id, name_key) where name_key is not null;

create table contact_properties (
  contact_id uuid not null references contacts (id) on delete cascade,
  property_id uuid not null references properties (id) on delete cascade,
  primary key (contact_id, property_id)
);

-- Every fact we record about a lead points at where it came from.
create table sources (
  id bigserial primary key,
  company_id uuid not null references companies (id) on delete cascade,
  url text not null,
  kind text not null check (kind in ('osm', 'website', 'csv', 'manual', 'demo')),
  note text,
  fetched_at timestamptz not null default now()
);
create unique index sources_company_url_key on sources (company_id, url);

-- ---------------------------------------------------------------------------
-- Outreach and activity
-- ---------------------------------------------------------------------------
create table outreach_drafts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies (id) on delete cascade,
  contact_id uuid references contacts (id) on delete set null,
  kind text not null check (kind in (
    'pitch', 'email', 'subject_lines', 'call_opening', 'gatekeeper', 'voicemail',
    'follow_up', 'objections', 'discovery_questions', 'linkedin', 'meeting_request')),
  subject text,
  body text not null,
  status text not null default 'draft' check (status in ('draft', 'approved', 'rejected')),
  generated_by text not null check (generated_by in ('template', 'ai', 'manual')),
  approved_by uuid references users (id) on delete set null,
  approved_at timestamptz,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index outreach_company_idx on outreach_drafts (company_id);

create table activities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies (id) on delete cascade,
  contact_id uuid references contacts (id) on delete set null,
  user_id uuid references users (id) on delete set null,
  type text not null check (type in ('call', 'email', 'linkedin', 'meeting', 'note', 'stage_change', 'follow_up_done')),
  outcome text check (outcome in (
    'no_answer', 'gatekeeper', 'wrong_number', 'decision_maker_unavailable', 'requested_information',
    'not_interested', 'interested', 'meeting_booked', 'do_not_contact', 'sent', 'replied', 'positive_response')),
  notes text,
  occurred_at timestamptz not null default now(),
  follow_up_at timestamptz
);
create index activities_company_idx on activities (company_id, occurred_at desc);
create index activities_time_idx on activities (occurred_at);

create table suppression (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('email', 'domain', 'phone', 'company')),
  value text not null,
  reason text,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index suppression_key on suppression (kind, value);

-- ---------------------------------------------------------------------------
-- Background jobs
-- ---------------------------------------------------------------------------
create table jobs (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('discovery', 'enrichment')),
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  params jsonb not null default '{}'::jsonb,
  progress jsonb not null default '{}'::jsonb,
  result jsonb,
  error text,
  cancel_requested boolean not null default false,
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  heartbeat_at timestamptz,
  locked_by text
);
create index jobs_status_idx on jobs (status, created_at);

create table job_logs (
  id bigserial primary key,
  job_id uuid not null references jobs (id) on delete cascade,
  level text not null default 'info' check (level in ('info', 'warn', 'error')),
  message text not null,
  at timestamptz not null default now()
);
create index job_logs_job_idx on job_logs (job_id, id);

-- ---------------------------------------------------------------------------
-- Caches and usage tracking
-- ---------------------------------------------------------------------------
create table geo_cache (
  key text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create table robots_cache (
  origin text primary key,
  body text,
  status int not null,
  fetched_at timestamptz not null default now()
);

create table api_usage (
  id bigserial primary key,
  provider text not null,
  operation text not null,
  units int not null default 1,
  cost_usd numeric(10, 4) not null default 0,
  job_id uuid references jobs (id) on delete set null,
  user_id uuid references users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index api_usage_provider_time_idx on api_usage (provider, created_at);
