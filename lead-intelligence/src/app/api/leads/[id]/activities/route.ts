import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { rescoreCompany } from "@/lib/leads/repo";

const Body = z.object({
  type: z.enum(["call", "email", "linkedin", "meeting", "note"]),
  outcome: z.enum(["no_answer", "gatekeeper", "wrong_number", "decision_maker_unavailable", "requested_information",
    "not_interested", "interested", "meeting_booked", "do_not_contact", "sent", "replied", "positive_response"]).nullable().optional(),
  notes: z.string().max(5000).optional(),
  contactId: z.string().uuid().nullable().optional(),
  followUpAt: z.string().datetime({ offset: true }).nullable().optional(),
});

export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireApiUser();
  const { id } = await ctx.params;
  const b = Body.parse(await req.json());
  const sql = db();
  const [co] = await sql<{ id: string; phone_key: string | null; stage: string }[]>`select id, phone_key, stage from companies where id = ${id}`;
  if (!co) throw new HttpError(404, "Lead not found.");
  await sql.begin(async (tx) => {
    await tx`insert into activities (company_id, contact_id, user_id, type, outcome, notes, follow_up_at)
      values (${id}, ${b.contactId ?? null}, ${user.id}, ${b.type}, ${b.outcome ?? null}, ${b.notes ?? null}, ${b.followUpAt ?? null})`;
    if (b.followUpAt !== undefined) await tx`update companies set next_follow_up_at = ${b.followUpAt} where id = ${id}`;
    if (b.outcome === "do_not_contact") {
      if (b.contactId) await tx`update contacts set do_not_contact = true where id = ${b.contactId}`;
      else {
        await tx`update companies set do_not_contact = true where id = ${id}`;
        if (co.phone_key) await tx`insert into suppression (kind, value, reason, created_by) values ('phone', ${co.phone_key}, 'Asked not to be contacted', ${user.id}) on conflict do nothing`;
      }
    }
    if (b.outcome === "meeting_booked") await tx`update companies set stage = 'meeting_booked' where id = ${id}`;
    else if (b.outcome === "interested") await tx`update companies set stage = 'interested' where id = ${id} and stage in ('new_lead','researching','qualified','contacted','follow_up')`;
    else if (b.type === "call" || b.type === "email") await tx`update companies set stage = 'contacted' where id = ${id} and stage in ('new_lead','researching','qualified')`;
    else if (b.outcome === "not_interested") await tx`update companies set stage = 'lost' where id = ${id}`;
  });
  await rescoreCompany(id);
  return ok({}, 201);
});
