/**
 * Demo data: clearly labelled, uses reserved ".test" domains and 555 numbers, never presented as real leads.
 * Disabled when APP_MODE=production.
 */
import { db } from "../db";
import { isProduction } from "../env";
import { nameKey } from "../normalize";
import { category } from "../taxonomy";
import { rescoreCompany } from "./repo";

const DEMO = [
  { name: "[DEMO] Harbourview Property Management", category: "property_management", city: "Mississauga", managed: 32,
    contact: ["Demo Contact A", "Property Manager", "demo.a@harbourview.test"] },
  { name: "[DEMO] Escarpment Condo Services", category: "condo_management", city: "Hamilton", managed: 12,
    contact: ["Demo Contact B", "Condominium Manager", null] },
  { name: "[DEMO] Northfield Logistics Park", category: "industrial_warehouse", city: "Brampton", managed: null, contact: null },
  { name: "[DEMO] Grand River Retirement Living", category: "retirement_residence", city: "Kitchener", managed: null,
    contact: ["Demo Contact C", "General Manager", null] },
  { name: "[DEMO] Lakeshore Office Tower", category: "office_building", city: "Oakville", managed: null, contact: null },
  { name: "[DEMO] Riverside Plaza", category: "shopping_centre", city: "Cambridge", managed: null, contact: null },
] as const;

export async function seedDemo(userId: string) {
  if (isProduction()) throw new Error("Demo data is disabled in production mode.");
  const sql = db();
  let created = 0;
  for (const [i, d] of DEMO.entries()) {
    const domain = `${nameKey(d.name).replace(/\s+/g, "-")}.test`;
    const [row] = await sql<{ id: string }[]>`
      insert into companies (name, name_key, category, website, domain, phone, phone_key, city, properties_managed,
        properties_managed_evidence, properties_managed_source_url, services, source, is_demo, created_by, notes)
      values (${d.name}, ${nameKey(d.name)}, ${d.category}, ${`https://${domain}`}, ${domain}, ${`(905) 555-01${String(10 + i)}`},
        ${`90555501${String(10 + i)}`}, ${d.city}, ${d.managed}, ${d.managed ? "Demo evidence text" : null},
        ${d.managed ? `https://${domain}/about` : null}, ${category(d.category)!.services}, 'demo', true, ${userId},
        'DEMO DATA — fictional record for training. Remove it from Settings.')
      on conflict do nothing returning id`;
    if (!row) continue;
    created++;
    await sql`insert into sources (company_id, url, kind, note) values (${row.id}, ${`https://${domain}`}, 'demo', 'Fictional demo record')`;
    if (d.contact) {
      const [n, t, e] = d.contact;
      await sql`insert into contacts (company_id, full_name, name_key, job_title, is_decision_maker, email, email_type, email_status,
        source_url, extraction_method, is_demo)
        values (${row.id}, ${n}, ${n.toLowerCase()}, ${t}, true, ${e}, ${e ? "personal" : null}, ${e ? "published_on_website" : "not_found"},
          ${`https://${domain}/team`}, 'demo', true)`;
    }
    await rescoreCompany(row.id);
  }
  return created;
}

export async function removeDemo() {
  const r = await db()`delete from companies where is_demo returning id`;
  return r.length;
}
