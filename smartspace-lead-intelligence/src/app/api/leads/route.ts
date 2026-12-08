import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { listLeads, parseFilters } from "@/lib/leads/query";
import { findExistingCompany, rescoreCompany, suppressionHits } from "@/lib/leads/repo";
import { domainOf, formatPhone, nameKey, normalizeWebsite, phoneKey } from "@/lib/normalize";
import { CATEGORIES, category } from "@/lib/taxonomy";

export const GET = handler(async (req: Request) => {
  await requireApiUser();
  return ok(await listLeads(parseFilters(new URL(req.url).searchParams)));
});

const Create = z.object({
  name: z.string().min(2).max(200),
  category: z.enum(CATEGORIES.map((c) => c.key) as [string, ...string[]]),
  website: z.string().max(300).optional(),
  phone: z.string().max(50).optional(),
  address: z.string().max(300).optional(),
  city: z.string().max(100).optional(),
  sourceUrl: z.string().url().optional(),
});

/** Manually add a lead. Duplicate check runs first. */
export const POST = handler(async (req: Request) => {
  const user = await requireApiUser();
  const b = Create.parse(await req.json());
  const website = normalizeWebsite(b.website);
  const sql = db();
  const existing = await findExistingCompany(sql, { name: b.name, category: b.category, website, phone: b.phone, city: b.city });
  if (existing) return ok({ id: existing, duplicate: true });
  const sup = await suppressionHits(sql, { nameKey: nameKey(b.name), domain: domainOf(website), phone: phoneKey(b.phone) });
  if (sup.any) throw new HttpError(409, "This company is on the suppression list.");
  const [row] = await sql<{ id: string }[]>`
    insert into companies (name, name_key, category, website, domain, phone, phone_key, address, city, services, source, created_by)
    values (${b.name}, ${nameKey(b.name)}, ${b.category}, ${website}, ${domainOf(website)}, ${formatPhone(b.phone)}, ${phoneKey(b.phone)},
      ${b.address ?? null}, ${b.city ?? null}, ${category(b.category)!.services}, 'manual', ${user.id})
    returning id`;
  if (b.sourceUrl) await sql`insert into sources (company_id, url, kind, note) values (${row.id}, ${b.sourceUrl}, 'manual', 'Added by user')`;
  await rescoreCompany(row.id);
  return ok({ id: row.id, duplicate: false }, 201);
});
