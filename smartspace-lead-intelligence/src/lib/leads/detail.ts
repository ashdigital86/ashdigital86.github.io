import { db } from "../db";
import { emailChecks, phoneChecks, type Check, type ContactCompliance } from "../compliance";
import type { Settings } from "../settings";
import { suppressionHits } from "./repo";

export async function getLeadDetail(id: string, settings: Settings) {
  const sql = db();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [company] = await sql`
    select c.*, u.full_name as assigned_name, v.full_name as verified_name
    from companies c left join users u on u.id = c.assigned_to left join users v on v.id = c.verified_by where c.id = ${id}`;
  if (!company) return null;
  const [properties, contacts, sources, drafts, activities, users] = await Promise.all([
    sql`select * from properties where company_id = ${id} order by name`,
    sql`select * from contacts where company_id = ${id} order by is_decision_maker desc, (full_name is not null) desc, created_at`,
    sql`select * from sources where company_id = ${id} order by fetched_at desc`,
    sql`select d.*, u.full_name as approved_name from outreach_drafts d left join users u on u.id = d.approved_by
        where d.company_id = ${id} order by d.created_at`,
    sql`select a.*, u.full_name as user_name, x.full_name as contact_name from activities a
        left join users u on u.id = a.user_id left join contacts x on x.id = a.contact_id
        where a.company_id = ${id} order by a.occurred_at desc limit 200`,
    sql`select id, full_name from users where active order by full_name`,
  ]);
  const contactChecks: Record<string, { email: Check[]; phone: Check[] }> = {};
  for (const c of contacts) {
    const sup = await suppressionHits(sql, { nameKey: company.name_key, domain: company.domain, phone: company.phone_key, email: c.email });
    contactChecks[c.id] = {
      email: emailChecks(c as unknown as ContactCompliance, company.do_not_contact, sup, settings),
      phone: phoneChecks(c.phone ?? company.phone, c as unknown as ContactCompliance, company.do_not_contact, sup),
    };
  }
  const companySup = await suppressionHits(sql, { nameKey: company.name_key, domain: company.domain, phone: company.phone_key });
  return {
    company, properties, contacts, sources, drafts, activities, users, contactChecks,
    companyPhoneChecks: phoneChecks(company.phone, null, company.do_not_contact, companySup),
    companySuppressed: companySup.any,
  };
}
export type LeadDetail = NonNullable<Awaited<ReturnType<typeof getLeadDetail>>>;
