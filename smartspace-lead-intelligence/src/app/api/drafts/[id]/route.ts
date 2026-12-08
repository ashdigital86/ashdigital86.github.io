import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { allPass, EMAIL_KINDS } from "@/lib/compliance";
import { db } from "@/lib/db";
import { getLeadDetail } from "@/lib/leads/detail";
import { getSettings } from "@/lib/settings";

const Patch = z.object({
  subject: z.string().max(300).nullable().optional(),
  body: z.string().min(1).max(20000).optional(),
  status: z.enum(["draft", "approved", "rejected"]).optional(),
});

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  const user = await requireApiUser();
  const { id } = await ctx.params;
  const b = Patch.parse(await req.json());
  const sql = db();
  const [d] = await sql<{ company_id: string; contact_id: string | null; kind: string; status: string }[]>`
    select company_id, contact_id, kind, status from outreach_drafts where id = ${id}`;
  if (!d) throw new HttpError(404, "Draft not found.");

  if (b.status === "approved") {
    const detail = await getLeadDetail(d.company_id, await getSettings());
    if (!detail) throw new HttpError(404, "Lead not found.");
    if (EMAIL_KINDS.has(d.kind)) {
      if (!d.contact_id) throw new HttpError(422, "Email drafts must be addressed to a specific contact before approval.");
      const checks = detail.contactChecks[d.contact_id]?.email ?? [];
      if (!allPass(checks)) {
        throw new HttpError(422, `Compliance checks not met: ${checks.filter((c) => !c.ok).map((c) => c.label).join("; ")}`);
      }
    } else if (["call_opening", "gatekeeper", "voicemail"].includes(d.kind)) {
      const checks = d.contact_id ? detail.contactChecks[d.contact_id]?.phone ?? detail.companyPhoneChecks : detail.companyPhoneChecks;
      if (!allPass(checks)) throw new HttpError(422, `Call checks not met: ${checks.filter((c) => !c.ok).map((c) => c.label).join("; ")}`);
    }
  }
  const set: Record<string, unknown> = { updated_at: new Date() };
  if (b.subject !== undefined) set.subject = b.subject;
  if (b.body !== undefined) set.body = b.body;
  // Editing approved text sends it back for review.
  if ((b.body !== undefined || b.subject !== undefined) && !b.status && d.status === "approved") {
    set.status = "draft"; set.approved_by = null; set.approved_at = null;
  }
  if (b.status) {
    set.status = b.status;
    set.approved_by = b.status === "approved" ? user.id : null;
    set.approved_at = b.status === "approved" ? new Date() : null;
  }
  await sql`update outreach_drafts set ${sql(set as Record<string, never>)} where id = ${id}`;
  return ok();
});

export const DELETE = handler(async (_req: Request, ctx: Ctx) => {
  await requireApiUser();
  const { id } = await ctx.params;
  await db()`delete from outreach_drafts where id = ${id}`;
  return ok();
});
