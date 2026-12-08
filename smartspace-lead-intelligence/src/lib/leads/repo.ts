import type postgres from "postgres";
import { db } from "../db";
import {
  addressKey, domainOf, emailType, formatPhone, nameKey, normalizeWebsite, personKey, phoneKey,
} from "../normalize";
import type { OsmCandidate } from "../providers/overpass";
import { scoreLead } from "../scoring";
import { getSettings, type Settings } from "../settings";
import { category, isDecisionMakerTitle } from "../taxonomy";

type Tx = postgres.TransactionSql | postgres.Sql;

/** Categories where the OSM element is the company itself rather than a building. */
export const COMPANY_CATEGORIES = new Set(["property_management", "condo_management", "commercial_real_estate"]);

export interface CompanyIdentity {
  name: string;
  category: string;
  website?: string | null;
  phone?: string | null;
  city?: string | null;
}

export async function suppressionHits(tx: Tx, v: { nameKey?: string | null; domain?: string | null; phone?: string | null; email?: string | null }) {
  const rows = await tx<{ kind: string }[]>`
    select kind from suppression where
      (kind = 'company' and value = ${v.nameKey ?? ""}) or
      (kind = 'domain' and value = ${v.domain ?? ""}) or
      (kind = 'phone' and value = ${v.phone ?? ""}) or
      (kind = 'email' and value = ${v.email?.toLowerCase() ?? ""}) or
      (kind = 'domain' and value = ${v.email?.split("@")[1]?.toLowerCase() ?? ""})`;
  const kinds = new Set(rows.map((r) => r.kind));
  return {
    company: kinds.has("company"), domain: kinds.has("domain"), phone: kinds.has("phone"), email: kinds.has("email"),
    any: kinds.size > 0,
  };
}

/** Finds an existing company that is the same organization. */
export async function findExistingCompany(tx: Tx, c: CompanyIdentity): Promise<string | null> {
  const domain = domainOf(c.website);
  const pk = phoneKey(c.phone);
  const nk = nameKey(c.name);
  const anyCity = COMPANY_CATEGORIES.has(c.category);
  const [row] = await tx<{ id: string }[]>`
    select id from companies where
      (${domain}::text is not null and domain = ${domain}) or
      (${pk}::text is not null and phone_key = ${pk}) or
      (name_key = ${nk} and (${anyCity} or coalesce(lower(city), '') = coalesce(lower(${c.city ?? null}), '')))
    order by (domain = ${domain}) desc nulls last
    limit 1`;
  return row?.id ?? null;
}

export type IngestOutcome = "created" | "merged" | "duplicate" | "suppressed";

/** Adds one OpenStreetMap result to the database, de-duplicating and attaching properties to their operator. */
export async function ingestOsmCandidate(c: OsmCandidate, jobId: string, userId: string | null): Promise<{ outcome: IngestOutcome; companyId?: string }> {
  return db().begin(async (tx) => {
    const [seen] = await tx`
      select 1 from properties where osm_type = ${c.osmType} and osm_id = ${c.osmId}
      union all select 1 from sources where url = ${c.sourceUrl} limit 1`;
    if (seen) return { outcome: "duplicate" as const };

    const isCompany = COMPANY_CATEGORIES.has(c.category);
    const useOperator = !isCompany && !!c.operator && nameKey(c.operator) !== nameKey(c.name);
    const identity: CompanyIdentity = useOperator
      ? { name: c.operator!, category: c.category, website: c.operatorWebsite, phone: null, city: c.city }
      : { name: c.name, category: c.category, website: c.website, phone: c.phone, city: c.city };

    const website = normalizeWebsite(identity.website);
    const domain = domainOf(website);
    const pk = phoneKey(identity.phone);
    const nk = nameKey(identity.name);
    const sup = await suppressionHits(tx, { nameKey: nk, domain, phone: pk, email: useOperator ? null : c.email });
    if (sup.any) return { outcome: "suppressed" as const };

    let companyId = await findExistingCompany(tx, identity);
    let outcome: IngestOutcome = "merged";
    if (!companyId) {
      const email = !useOperator && c.email ? c.email.toLowerCase() : null;
      const [row] = await tx<{ id: string }[]>`
        insert into companies (name, name_key, category, website, domain, phone, phone_key, email, email_source_url,
          address, city, postal_code, services, source, discovered_by_job, created_by)
        values (${identity.name}, ${nk}, ${identity.category}, ${website}, ${domain},
          ${formatPhone(identity.phone)}, ${pk}, ${email}, ${email ? c.sourceUrl : null},
          ${useOperator ? null : c.address}, ${c.city}, ${useOperator ? null : c.postalCode},
          ${category(c.category)?.services ?? []}, 'osm', ${jobId}, ${userId})
        returning id`;
      companyId = row.id;
      outcome = "created";
    } else {
      // Fill gaps only; never overwrite data a person may have edited.
      await tx`
        update companies set
          website = coalesce(website, ${website}),
          domain = coalesce(domain, ${domain}),
          phone = coalesce(phone, ${formatPhone(identity.phone)}),
          phone_key = coalesce(phone_key, ${pk}),
          updated_at = now()
        where id = ${companyId} and (${domain}::text is null or not exists (select 1 from companies o where o.domain = ${domain} and o.id <> ${companyId}))`;
    }

    if (!isCompany) {
      await tx`
        insert into properties (company_id, name, category, address, address_key, city, postal_code, lat, lon,
          osm_type, osm_id, website, phone, operator, source_url)
        values (${companyId}, ${c.name}, ${c.category}, ${c.address}, ${addressKey(c.address)}, ${c.city}, ${c.postalCode},
          ${c.lat}, ${c.lon}, ${c.osmType}, ${c.osmId}, ${normalizeWebsite(c.website)}, ${formatPhone(c.phone)}, ${c.operator}, ${c.sourceUrl})
        on conflict do nothing`;
    }
    await tx`
      insert into sources (company_id, url, kind, note)
      values (${companyId}, ${c.sourceUrl}, 'osm', ${`OpenStreetMap: ${c.name}`})
      on conflict (company_id, url) do nothing`;
    return { outcome, companyId };
  });
}

/** Recomputes the explainable score for a company and stores it. */
export async function rescoreCompany(companyId: string, settings?: Settings) {
  const s = settings ?? (await getSettings());
  const sql = db();
  const [co] = await sql`select * from companies where id = ${companyId}`;
  if (!co) return null;
  const contacts = await sql`select full_name, job_title, is_decision_maker, email, email_status, phone from contacts where company_id = ${companyId} and not do_not_contact`;
  const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from properties where company_id = ${companyId}`;
  const [{ interest }] = await sql<{ interest: number }[]>`
    select count(*)::int as interest from activities where company_id = ${companyId}
      and outcome in ('requested_information', 'interested', 'meeting_booked', 'positive_response')`;
  const result = scoreLead(
    {
      category: co.category, city: co.city, province: co.province, website: co.website, phone: co.phone, email: co.email,
      propertiesManaged: co.properties_managed, propertiesManagedSource: co.properties_managed_source_url,
      linkedPropertyCount: count,
      contacts: contacts.map((c) => ({ fullName: c.full_name, jobTitle: c.job_title, isDecisionMaker: c.is_decision_maker,
        email: c.email, emailStatus: c.email_status, phone: c.phone })),
      documentedInterestCount: interest,
    },
    s.scoringWeights,
    s.serviceCities,
  );
  await sql`update companies set score = ${result.total}, score_tier = ${result.tier},
    score_breakdown = ${sql.json(result as never)}, updated_at = now() where id = ${companyId}`;
  return result;
}

export interface ContactInput {
  fullName: string | null;
  jobTitle: string | null;
  email: string | null;
  emailStatus: "not_found" | "published_on_website" | "provider_reported" | "verified";
  phone: string | null;
  linkedinUrl: string | null;
  sourceUrl: string | null;
  method: "website_structured_data" | "website_text" | "website_mailto" | "osm" | "manual" | "csv_import";
  noUnsolicitedStatement?: boolean;
  decisionMakerTitles?: string[];
}

function matchesTitles(title: string | null, titles: string[] | undefined) {
  if (!title) return false;
  if (titles && titles.length) {
    const t = title.toLowerCase();
    return titles.some((x) => t.includes(x.toLowerCase())) || isDecisionMakerTitle(title);
  }
  return isDecisionMakerTitle(title);
}

/** Inserts or updates a contact, de-duplicating by email and by name within the company. */
export async function upsertContact(tx: Tx, companyId: string, c: ContactInput): Promise<string | null> {
  if (!c.fullName && !c.email) return null;
  const email = c.email?.toLowerCase() ?? null;
  const nk = c.fullName ? personKey(c.fullName) : null;
  const [existing] = await tx<{ id: string }[]>`
    select id from contacts where company_id = ${companyId} and (
      (${nk}::text is not null and name_key = ${nk}) or
      (${email}::text is not null and lower(email) = ${email} and (name_key is null or ${nk}::text is null)))
    order by (name_key = ${nk}) desc nulls last
    limit 1`;
  // A shared address with a different named person stays on the existing contact only.
  const [emailTaken] = email
    ? await tx<{ id: string }[]>`select id from contacts where company_id = ${companyId} and lower(email) = ${email}
        and id is distinct from ${existing?.id ?? null}::uuid limit 1`
    : [];
  const useEmail = emailTaken ? null : email;
  const isDm = matchesTitles(c.jobTitle, c.decisionMakerTitles);
  if (existing) {
    await tx`
      update contacts set
        full_name = coalesce(full_name, ${c.fullName}), name_key = coalesce(name_key, ${nk}),
        job_title = coalesce(job_title, ${c.jobTitle}),
        is_decision_maker = is_decision_maker or ${isDm},
        email = coalesce(email, ${useEmail}),
        email_type = coalesce(email_type, ${useEmail ? emailType(useEmail) : null}),
        email_status = case when email_status = 'not_found' and ${useEmail}::text is not null then ${c.emailStatus} else email_status end,
        phone = coalesce(phone, ${c.phone}), linkedin_url = coalesce(linkedin_url, ${c.linkedinUrl}),
        no_unsolicited_statement = no_unsolicited_statement or ${c.noUnsolicitedStatement ?? false},
        updated_at = now()
      where id = ${existing.id}`;
    return existing.id;
  }
  const [row] = await tx<{ id: string }[]>`
    insert into contacts (company_id, full_name, name_key, job_title, is_decision_maker, email, email_type, email_status,
      phone, linkedin_url, source_url, extraction_method, no_unsolicited_statement, consent_evidence_url)
    values (${companyId}, ${c.fullName}, ${nk}, ${c.jobTitle}, ${isDm}, ${useEmail}, ${useEmail ? emailType(useEmail) : null},
      ${useEmail ? c.emailStatus : "not_found"}, ${c.phone}, ${c.linkedinUrl}, ${c.sourceUrl}, ${c.method},
      ${c.noUnsolicitedStatement ?? false}, ${useEmail && c.method.startsWith("website") ? c.sourceUrl : null})
    returning id`;
  return row.id;
}
