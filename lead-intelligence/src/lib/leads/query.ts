import { z } from "zod";
import { db } from "../db";
import { buildDrafts } from "../pitch";
import type { Settings } from "../settings";
import { categoryLabel, serviceLabel, stageLabel } from "../taxonomy";

export const LeadFiltersSchema = z.object({
  q: z.string().optional(),
  city: z.string().optional(),
  category: z.string().optional(),
  service: z.string().optional(),
  tier: z.enum(["hot", "warm", "cold"]).optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  stage: z.string().optional(),
  enrichment: z.string().optional(),
  hasEmail: z.enum(["1"]).optional(),
  hasDecisionMaker: z.enum(["1"]).optional(),
  job: z.string().uuid().optional(),
  assigned: z.string().optional(),
  sort: z.enum(["score", "newest", "name", "city"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
});
export type LeadFilters = z.infer<typeof LeadFiltersSchema>;

export function parseFilters(sp: URLSearchParams | Record<string, string | string[] | undefined>): LeadFilters {
  const obj: Record<string, string> = {};
  const entries = sp instanceof URLSearchParams ? [...sp.entries()] : Object.entries(sp);
  for (const [k, v] of entries) {
    const val = Array.isArray(v) ? v[0] : v;
    if (val) obj[k] = val;
  }
  const r = LeadFiltersSchema.safeParse(obj);
  return r.success ? r.data : {};
}

function where(f: LeadFilters) {
  const sql = db();
  const parts = [sql`true`];
  if (f.q) {
    const like = `%${f.q.toLowerCase()}%`;
    parts.push(sql`(lower(c.name) like ${like} or lower(coalesce(c.domain,'')) like ${like} or lower(coalesce(c.address,'')) like ${like}
      or exists (select 1 from contacts x where x.company_id = c.id and (lower(coalesce(x.full_name,'')) like ${like} or lower(coalesce(x.email,'')) like ${like}))
      or exists (select 1 from properties p where p.company_id = c.id and lower(coalesce(p.name,'')) like ${like}))`);
  }
  if (f.city) parts.push(sql`lower(c.city) = ${f.city.toLowerCase()}`);
  if (f.category) parts.push(sql`c.category = ${f.category}`);
  if (f.service) parts.push(sql`${f.service} = any(c.services)`);
  if (f.tier) parts.push(sql`c.score_tier = ${f.tier}`);
  if (f.minScore !== undefined) parts.push(sql`coalesce(c.score, 0) >= ${f.minScore}`);
  if (f.stage) parts.push(sql`c.stage = ${f.stage}`);
  if (f.enrichment) parts.push(sql`c.enrichment_status = ${f.enrichment}`);
  if (f.hasEmail) parts.push(sql`(c.email is not null or exists (select 1 from contacts x where x.company_id = c.id and x.email is not null))`);
  if (f.hasDecisionMaker) parts.push(sql`exists (select 1 from contacts x where x.company_id = c.id and x.is_decision_maker)`);
  if (f.job) parts.push(sql`c.discovered_by_job = ${f.job}`);
  if (f.assigned === "unassigned") parts.push(sql`c.assigned_to is null`);
  else if (f.assigned && /^[0-9a-f-]{36}$/i.test(f.assigned)) parts.push(sql`c.assigned_to = ${f.assigned}`);
  return parts.reduce((acc, p) => sql`${acc} and ${p}`);
}

function orderBy(f: LeadFilters) {
  const sql = db();
  switch (f.sort) {
    case "newest": return sql`c.created_at desc`;
    case "name": return sql`c.name asc`;
    case "city": return sql`c.city asc nulls last, c.score desc nulls last`;
    default: return sql`c.score desc nulls last, c.created_at desc`;
  }
}

export interface LeadRow {
  id: string; name: string; category: string; city: string | null; website: string | null; phone: string | null;
  email: string | null; score: number | null; score_tier: string | null; stage: string; enrichment_status: string;
  is_demo: boolean; created_at: string; property_count: number; contact_count: number; dm_name: string | null;
  dm_title: string | null; dm_email: string | null; assigned_name: string | null; services: string[];
}

export const PAGE_SIZE = 50;

export async function listLeads(f: LeadFilters) {
  const sql = db();
  const page = f.page ?? 1;
  const w = where(f);
  const rows = await sql<LeadRow[]>`
    select c.id, c.name, c.category, c.city, c.website, c.phone, c.email, c.score, c.score_tier, c.stage, c.enrichment_status,
      c.is_demo, c.created_at, c.services,
      (select count(*)::int from properties p where p.company_id = c.id) as property_count,
      (select count(*)::int from contacts x where x.company_id = c.id) as contact_count,
      dm.full_name as dm_name, dm.job_title as dm_title, dm.email as dm_email,
      u.full_name as assigned_name
    from companies c
    left join lateral (
      select full_name, job_title, email from contacts x where x.company_id = c.id and x.full_name is not null
      order by x.is_decision_maker desc, (x.email_status = 'verified') desc, (x.email is not null) desc, x.created_at limit 1) dm on true
    left join users u on u.id = c.assigned_to
    where ${w}
    order by ${orderBy(f)}
    limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`;
  const [{ total }] = await sql<{ total: number }[]>`select count(*)::int as total from companies c where ${w}`;
  return { rows, total, page, pageSize: PAGE_SIZE };
}

export const EXPORT_COLUMNS = [
  "Company", "Category", "Property names", "Website", "Address", "City", "Postal code", "Business phone",
  "General email", "Decision-maker", "Designation", "Decision-maker email", "Email status", "LinkedIn",
  "Properties managed", "Properties managed evidence", "Services to pitch", "Score", "Tier", "Score explanation",
  "Sales pitch (draft)", "Stage", "Assigned to", "Source URLs", "Verification date", "Verified by person", "Data note",
] as const;

const NF = "Not found";

/** One row per lead, for CSV/Excel export. Missing values are written as "Not found". */
export async function exportRows(f: LeadFilters, settings: Settings, repName: string, limit = 10000) {
  const sql = db();
  const w = where(f);
  const companies = await sql`
    select c.*, u.full_name as assigned_name, v.full_name as verified_name from companies c
    left join users u on u.id = c.assigned_to left join users v on v.id = c.verified_by
    where ${w} order by ${orderBy(f)} limit ${limit}`;
  const ids = companies.map((c) => c.id as string);
  const props = ids.length ? await sql`select company_id, name from properties where company_id = any(${ids}::uuid[]) order by name` : [];
  const contacts = ids.length ? await sql`
    select company_id, full_name, job_title, email, email_status, linkedin_url, is_decision_maker from contacts
    where company_id = any(${ids}::uuid[]) and not do_not_contact
    order by is_decision_maker desc, (full_name is not null) desc, (email_status = 'verified') desc, (email is not null) desc, created_at` : [];
  const sources = ids.length ? await sql`select company_id, url from sources where company_id = any(${ids}::uuid[]) order by fetched_at` : [];
  const approvedPitches = ids.length ? await sql`
    select distinct on (company_id) company_id, body from outreach_drafts
    where company_id = any(${ids}::uuid[]) and kind = 'pitch' and status <> 'rejected'
    order by company_id, (status = 'approved') desc, updated_at desc` : [];

  return companies.map((c) => {
    const cProps = props.filter((p) => p.company_id === c.id).map((p) => p.name).filter(Boolean);
    const dm = contacts.find((x) => x.company_id === c.id && x.full_name);
    const anyEmailContact = contacts.find((x) => x.company_id === c.id && x.email);
    const breakdown = c.score_breakdown as { factors?: { label: string; points: number; max: number }[] } | null;
    const pitch = approvedPitches.find((p) => p.company_id === c.id)?.body ??
      buildDrafts({ companyName: c.name, category: c.category, city: c.city, propertiesManaged: c.properties_managed,
        services: c.services, contact: dm ? { fullName: dm.full_name, jobTitle: dm.job_title } : null, repName }, settings)
        .find((d) => d.kind === "pitch")!.body;
    const verifiedDate = c.verified_at ?? c.enriched_at ?? c.created_at;
    return {
      "Company": c.name,
      "Category": categoryLabel(c.category),
      "Property names": cProps.join("; ") || NF,
      "Website": c.website ?? NF,
      "Address": c.address ?? NF,
      "City": c.city ?? NF,
      "Postal code": c.postal_code ?? NF,
      "Business phone": c.phone ?? NF,
      "General email": c.email ?? NF,
      "Decision-maker": dm?.full_name ?? NF,
      "Designation": dm?.job_title ?? NF,
      "Decision-maker email": dm?.email ?? (anyEmailContact && !dm ? anyEmailContact.email : null) ?? NF,
      "Email status": (dm?.email ? dm.email_status : anyEmailContact?.email_status ?? "not_found").replace(/_/g, " "),
      "LinkedIn": dm?.linkedin_url ?? c.linkedin_url ?? NF,
      "Properties managed": c.properties_managed ?? NF,
      "Properties managed evidence": c.properties_managed_evidence
        ? `${c.properties_managed_evidence} (${c.properties_managed_source_url})` : NF,
      "Services to pitch": (c.services as string[]).map(serviceLabel).join("; ") || NF,
      "Score": c.score ?? NF,
      "Tier": c.score_tier ?? NF,
      "Score explanation": breakdown?.factors?.map((x) => `${x.label} ${x.points}/${x.max}`).join("; ") ?? NF,
      "Sales pitch (draft)": pitch,
      "Stage": stageLabel(c.stage),
      "Assigned to": c.assigned_name ?? "Unassigned",
      "Source URLs": sources.filter((s) => s.company_id === c.id).map((s) => s.url).join(" ") || NF,
      "Verification date": new Date(verifiedDate).toISOString().slice(0, 10),
      "Verified by person": c.verified_name ?? "No",
      "Data note": c.is_demo ? "DEMO DATA — not a real lead" : "Public sources; emails marked 'published on website' are not deliverability-verified",
    } as Record<(typeof EXPORT_COLUMNS)[number], string | number>;
  });
}
