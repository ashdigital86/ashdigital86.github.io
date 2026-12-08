import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { buildDrafts } from "@/lib/pitch";
import { getSettings } from "@/lib/settings";

const Body = z.object({ contactId: z.string().uuid().nullable().optional() });

/** Generates template drafts from the lead's stored facts. Replaces earlier unapproved template drafts. */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireApiUser();
  const { id } = await ctx.params;
  const b = Body.parse(await req.json().catch(() => ({})));
  const sql = db();
  const [co] = await sql`select * from companies where id = ${id}`;
  if (!co) throw new HttpError(404, "Lead not found.");
  type C = { id: string; full_name: string | null; job_title: string | null };
  let contact: C | null = null;
  if (b.contactId) {
    [contact] = await sql<C[]>`select id, full_name, job_title from contacts where id = ${b.contactId} and company_id = ${id}`;
    if (!contact) throw new HttpError(404, "Contact not found.");
  } else {
    [contact] = await sql<C[]>`select id, full_name, job_title from contacts where company_id = ${id} and full_name is not null
      order by is_decision_maker desc, created_at limit 1`;
  }
  contact ??= null;
  const drafts = buildDrafts({
    companyName: co.name, category: co.category, city: co.city, propertiesManaged: co.properties_managed_source_url ? co.properties_managed : null,
    services: co.services, contact: contact ? { fullName: contact.full_name, jobTitle: contact.job_title } : null, repName: user.fullName,
  }, await getSettings());
  await sql.begin(async (tx) => {
    await tx`delete from outreach_drafts where company_id = ${id} and status <> 'approved' and generated_by = 'template'`;
    for (const d of drafts) {
      await tx`insert into outreach_drafts (company_id, contact_id, kind, subject, body, generated_by, created_by)
        values (${id}, ${contact?.id ?? null}, ${d.kind}, ${d.subject ?? null}, ${d.body}, 'template', ${user.id})`;
    }
  });
  return ok({ created: drafts.length }, 201);
});
