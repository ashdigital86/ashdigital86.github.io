import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { rescoreCompany } from "@/lib/leads/repo";
import { emailType, formatPhone, personKey } from "@/lib/normalize";
import { isDecisionMakerTitle } from "@/lib/taxonomy";

const Patch = z.object({
  fullName: z.string().max(120).nullable().optional(),
  jobTitle: z.string().max(120).nullable().optional(),
  email: z.string().email().nullable().optional(),
  phone: z.string().max(50).nullable().optional(),
  linkedinUrl: z.string().url().nullable().optional(),
  isDecisionMaker: z.boolean().optional(),
  /** Only a person can mark an email as verified (e.g. after a reply or a confirmed call). */
  emailVerified: z.boolean().optional(),
  reviewed: z.boolean().optional(),
  caslBasis: z.enum(["unknown", "express_consent", "implied_conspicuous_publication", "implied_existing_business_relationship", "implied_inquiry", "none"]).optional(),
  consentEvidence: z.string().max(2000).nullable().optional(),
  consentEvidenceUrl: z.string().max(500).nullable().optional(),
  roleRelevant: z.boolean().nullable().optional(),
  noUnsolicitedStatement: z.boolean().optional(),
  unsubscribed: z.boolean().optional(),
  doNotContact: z.boolean().optional(),
});

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  const user = await requireApiUser();
  const { id } = await ctx.params;
  const b = Patch.parse(await req.json());
  const sql = db();
  const [c] = await sql<{ company_id: string; email: string | null }[]>`select company_id, email from contacts where id = ${id}`;
  if (!c) throw new HttpError(404, "Contact not found.");
  const set: Record<string, unknown> = { updated_at: new Date() };
  if (b.fullName !== undefined) { set.full_name = b.fullName; set.name_key = b.fullName ? personKey(b.fullName) : null; }
  if (b.jobTitle !== undefined) { set.job_title = b.jobTitle; if (b.isDecisionMaker === undefined) set.is_decision_maker = isDecisionMakerTitle(b.jobTitle); }
  if (b.email !== undefined) {
    set.email = b.email?.toLowerCase() ?? null;
    set.email_type = b.email ? emailType(b.email) : null;
    if (b.email?.toLowerCase() !== c.email) { set.email_status = b.email ? "provider_reported" : "not_found"; set.verified_at = null; }
  }
  if (b.phone !== undefined) set.phone = formatPhone(b.phone);
  if (b.linkedinUrl !== undefined) set.linkedin_url = b.linkedinUrl;
  if (b.isDecisionMaker !== undefined) set.is_decision_maker = b.isDecisionMaker;
  if (b.emailVerified !== undefined) {
    if (b.emailVerified && !(b.email ?? c.email)) throw new HttpError(400, "There is no email to verify.");
    set.email_status = b.emailVerified ? "verified" : "published_on_website";
    set.verified_at = b.emailVerified ? new Date() : null;
    set.verified_by = b.emailVerified ? user.id : null;
  }
  if (b.reviewed !== undefined) set.reviewed = b.reviewed;
  if (b.caslBasis !== undefined) { set.casl_basis = b.caslBasis; set.consent_recorded_at = new Date(); }
  if (b.consentEvidence !== undefined) set.consent_evidence = b.consentEvidence;
  if (b.consentEvidenceUrl !== undefined) set.consent_evidence_url = b.consentEvidenceUrl;
  if (b.roleRelevant !== undefined) set.role_relevant = b.roleRelevant;
  if (b.noUnsolicitedStatement !== undefined) set.no_unsolicited_statement = b.noUnsolicitedStatement;
  if (b.unsubscribed !== undefined) set.unsubscribed_at = b.unsubscribed ? new Date() : null;
  if (b.doNotContact !== undefined) set.do_not_contact = b.doNotContact;
  try {
    await sql`update contacts set ${sql(set as Record<string, never>)} where id = ${id}`;
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw new HttpError(409, "Another contact at this company already has that email.");
    throw err;
  }
  if (b.unsubscribed && c.email) {
    await sql`insert into suppression (kind, value, reason, created_by) values ('email', ${c.email.toLowerCase()}, 'Unsubscribed', ${user.id})
      on conflict (kind, value) do nothing`;
  }
  await rescoreCompany(c.company_id);
  return ok();
});

export const DELETE = handler(async (_req: Request, ctx: Ctx) => {
  await requireApiUser();
  const { id } = await ctx.params;
  const [c] = await db()<{ company_id: string }[]>`delete from contacts where id = ${id} returning company_id`;
  if (c) await rescoreCompany(c.company_id);
  return ok();
});
