import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { hasRole, HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { rescoreCompany } from "@/lib/leads/repo";
import { domainOf, formatPhone, normalizeWebsite, phoneKey } from "@/lib/normalize";
import { CATEGORIES, SERVICES, STAGES } from "@/lib/taxonomy";

const Patch = z.object({
  name: z.string().min(2).max(200).optional(),
  category: z.enum(CATEGORIES.map((c) => c.key) as [string, ...string[]]).optional(),
  website: z.string().max(300).nullable().optional(),
  phone: z.string().max(50).nullable().optional(),
  email: z.string().email().nullable().optional(),
  address: z.string().max(300).nullable().optional(),
  city: z.string().max(100).nullable().optional(),
  postalCode: z.string().max(20).nullable().optional(),
  propertiesManaged: z.number().int().min(0).max(100000).nullable().optional(),
  propertiesManagedSource: z.string().max(500).nullable().optional(),
  services: z.array(z.enum(SERVICES.map((s) => s.key) as [string, ...string[]])).optional(),
  stage: z.enum(STAGES.map((s) => s.key) as [string, ...string[]]).optional(),
  assignedTo: z.string().uuid().nullable().optional(),
  estimatedValue: z.number().min(0).max(100000000).nullable().optional(),
  nextFollowUpAt: z.string().datetime({ offset: true }).nullable().optional(),
  notes: z.string().max(10000).nullable().optional(),
  doNotContact: z.boolean().optional(),
  markVerified: z.boolean().optional(),
});

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  const user = await requireApiUser();
  const { id } = await ctx.params;
  const b = Patch.parse(await req.json());
  const sql = db();
  const [before] = await sql`select stage from companies where id = ${id}`;
  if (!before) throw new HttpError(404, "Lead not found.");
  const set: Record<string, unknown> = {};
  if (b.name !== undefined) set.name = b.name;
  if (b.category !== undefined) set.category = b.category;
  if (b.website !== undefined) { const w = normalizeWebsite(b.website); set.website = w; set.domain = domainOf(w); }
  if (b.phone !== undefined) { set.phone = formatPhone(b.phone); set.phone_key = phoneKey(b.phone); }
  if (b.email !== undefined) { set.email = b.email?.toLowerCase() ?? null; set.email_source_url = b.email ? `manual:${user.email}` : null; }
  if (b.address !== undefined) set.address = b.address;
  if (b.city !== undefined) set.city = b.city;
  if (b.postalCode !== undefined) set.postal_code = b.postalCode;
  if (b.propertiesManaged !== undefined) {
    set.properties_managed = b.propertiesManaged;
    set.properties_managed_source_url = b.propertiesManaged ? (b.propertiesManagedSource || `manual:${user.email}`) : null;
    set.properties_managed_evidence = b.propertiesManaged ? `Entered by ${user.fullName}` : null;
  }
  if (b.services !== undefined) set.services = b.services;
  if (b.stage !== undefined) set.stage = b.stage;
  if (b.assignedTo !== undefined) set.assigned_to = b.assignedTo;
  if (b.estimatedValue !== undefined) set.estimated_value = b.estimatedValue;
  if (b.nextFollowUpAt !== undefined) set.next_follow_up_at = b.nextFollowUpAt;
  if (b.notes !== undefined) set.notes = b.notes;
  if (b.doNotContact !== undefined) set.do_not_contact = b.doNotContact;
  if (b.markVerified) { set.verified_at = new Date(); set.verified_by = user.id; }
  if (!Object.keys(set).length) return ok();
  set.updated_at = new Date();
  try {
    await sql`update companies set ${sql(set as Record<string, never>)} where id = ${id}`;
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw new HttpError(409, "Another lead already uses this website.");
    throw err;
  }
  if (b.stage && b.stage !== before.stage) {
    await sql`insert into activities (company_id, user_id, type, notes) values (${id}, ${user.id}, 'stage_change', ${`Stage set to ${b.stage}`})`;
  }
  await rescoreCompany(id);
  return ok();
});

export const DELETE = handler(async (_req: Request, ctx: Ctx) => {
  const user = await requireApiUser();
  if (!hasRole(user, "manager")) throw new HttpError(403, "Only managers and admins can delete leads.");
  const { id } = await ctx.params;
  await db()`delete from companies where id = ${id}`;
  return ok();
});
