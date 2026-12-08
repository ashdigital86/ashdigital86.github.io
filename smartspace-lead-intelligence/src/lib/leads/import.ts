import Papa from "papaparse";
import { db } from "../db";
import { domainOf, formatPhone, nameKey, normalizeWebsite, phoneKey } from "../normalize";
import { getSettings } from "../settings";
import { CATEGORIES, category } from "../taxonomy";
import { findExistingCompany, rescoreCompany, suppressionHits, upsertContact } from "./repo";

const HEADER_ALIASES: Record<string, string[]> = {
  company: ["company", "company name", "organization", "organisation", "business", "business name", "name"],
  property: ["property", "property name", "building", "building name"],
  category: ["category", "type", "property type", "industry"],
  website: ["website", "url", "web", "site", "domain"],
  phone: ["phone", "business phone", "telephone", "tel", "phone number"],
  email: ["general email", "company email", "business email"],
  address: ["address", "street", "street address", "property address"],
  city: ["city", "town", "municipality"],
  postal: ["postal code", "postal", "postcode", "zip"],
  contactName: ["contact", "contact name", "decision maker", "decision-maker", "full name", "person"],
  title: ["title", "job title", "designation", "role", "position"],
  contactEmail: ["email", "contact email", "decision maker email", "decision-maker email", "work email"],
  linkedin: ["linkedin", "linkedin url", "linkedin profile"],
  propertiesManaged: ["properties managed", "portfolio size", "number of properties", "buildings"],
  source: ["source", "source url", "source link"],
};

function mapHeaders(headers: string[]) {
  const map: Record<string, string> = {};
  const used = new Set<string>();
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const h = headers.find((x) => !used.has(x) && aliases.includes(x.trim().toLowerCase()));
    if (h) { map[field] = h; used.add(h); }
  }
  return map;
}

function guessCategory(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const v = raw.toLowerCase();
  const direct = CATEGORIES.find((c) => c.key === v || c.label.toLowerCase() === v);
  if (direct) return direct.key;
  const rules: [RegExp, string][] = [
    [/condo/, "condo_management"], [/property\s*manag/, "property_management"], [/real\s*estate|realty|reit/, "commercial_real_estate"],
    [/apartment|residential/, "apartment_building"], [/office/, "office_building"], [/warehouse|industrial|logistic/, "industrial_warehouse"],
    [/mall|shopping|retail/, "shopping_centre"], [/hotel|motel|hospitality/, "hotel"], [/retire|senior|long.term/, "retirement_residence"],
    [/health|hospital|clinic|medical/, "healthcare_facility"],
  ];
  return rules.find(([re]) => re.test(v))?.[1] ?? fallback;
}

export interface ImportResult {
  rows: number; created: number; merged: number; suppressed: number; skipped: number; contacts: number;
  errors: string[]; mappedColumns: Record<string, string>;
}

export async function importCsv(text: string, opts: { defaultCategory: string; defaultCity?: string; userId: string; sourceNote: string }): Promise<ImportResult> {
  const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() });
  const headers = parsed.meta.fields ?? [];
  const m = mapHeaders(headers);
  const result: ImportResult = { rows: parsed.data.length, created: 0, merged: 0, suppressed: 0, skipped: 0, contacts: 0, errors: [], mappedColumns: m };
  if (!m.company && !m.property) {
    result.errors.push(`No company column found. Columns seen: ${headers.join(", ")}`);
    return result;
  }
  if (parsed.data.length > 5000) {
    result.errors.push("Import is limited to 5,000 rows per file.");
    return result;
  }
  const settings = await getSettings();
  const touched = new Set<string>();

  for (const [i, row] of parsed.data.entries()) {
    const get = (f: string) => (m[f] ? row[m[f]]?.trim() || undefined : undefined);
    const name = get("company") ?? get("property");
    if (!name) { result.skipped++; continue; }
    // Category column first; otherwise infer from the company name; otherwise the chosen default.
    const cat = get("category") ? guessCategory(get("category"), opts.defaultCategory) : guessCategory(name, opts.defaultCategory);
    if (!category(cat)) { result.errors.push(`Row ${i + 2}: unknown category`); continue; }
    const website = normalizeWebsite(get("website"));
    const city = get("city") ?? opts.defaultCity ?? null;
    try {
      await db().begin(async (tx) => {
        const sup = await suppressionHits(tx, { nameKey: nameKey(name), domain: domainOf(website), phone: phoneKey(get("phone")), email: get("contactEmail") });
        if (sup.any) { result.suppressed++; return; }
        let id = await findExistingCompany(tx, { name, category: cat, website, phone: get("phone"), city });
        const managed = Number(get("propertiesManaged")?.replace(/[^\d]/g, "")) || null;
        const sourceUrl = normalizeWebsite(get("source")) ?? null;
        if (!id) {
          const [r] = await tx<{ id: string }[]>`
            insert into companies (name, name_key, category, website, domain, phone, phone_key, email, email_source_url, address, city, postal_code,
              properties_managed, properties_managed_evidence, properties_managed_source_url, services, source, created_by)
            values (${name}, ${nameKey(name)}, ${cat}, ${website}, ${domainOf(website)}, ${formatPhone(get("phone"))}, ${phoneKey(get("phone"))},
              ${get("email")?.toLowerCase() ?? null}, ${get("email") ? sourceUrl ?? opts.sourceNote : null},
              ${get("address") ?? null}, ${city}, ${get("postal") ?? null},
              ${managed}, ${managed ? `From imported list: ${opts.sourceNote}` : null}, ${managed ? sourceUrl ?? `import:${opts.sourceNote}` : null},
              ${category(cat)!.services}, 'csv', ${opts.userId})
            returning id`;
          id = r.id;
          result.created++;
        } else {
          result.merged++;
        }
        if (get("property") && get("company")) {
          await tx`insert into properties (company_id, name, category, address, city, source_url)
            values (${id}, ${get("property")!}, ${cat}, ${get("address") ?? null}, ${city}, ${sourceUrl})`;
        }
        await tx`insert into sources (company_id, url, kind, note) values (${id}, ${sourceUrl ?? `import:${opts.sourceNote}`}, 'csv', ${opts.sourceNote})
          on conflict (company_id, url) do nothing`;
        if (get("contactName") || get("contactEmail")) {
          const cid = await upsertContact(tx, id, {
            fullName: get("contactName") ?? null, jobTitle: get("title") ?? null,
            email: get("contactEmail")?.toLowerCase() ?? null, emailStatus: "provider_reported",
            phone: null, linkedinUrl: get("linkedin") ?? null, sourceUrl: sourceUrl ?? `import:${opts.sourceNote}`, method: "csv_import",
          });
          if (cid) result.contacts++;
        }
        touched.add(id);
      });
    } catch (err) {
      result.errors.push(`Row ${i + 2}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  for (const id of touched) await rescoreCompany(id, settings);
  return result;
}
