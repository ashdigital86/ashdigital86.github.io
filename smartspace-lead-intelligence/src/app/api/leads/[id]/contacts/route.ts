import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { rescoreCompany, upsertContact } from "@/lib/leads/repo";
import { formatPhone } from "@/lib/normalize";

const Body = z.object({
  fullName: z.string().min(2).max(120),
  jobTitle: z.string().max(120).optional(),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().max(50).optional(),
  linkedinUrl: z.string().url().optional().or(z.literal("")),
  sourceUrl: z.string().min(3).max(500),
});

/** Adds a contact a person found. A source is required so every contact stays traceable. */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireApiUser();
  const { id } = await ctx.params;
  const b = Body.parse(await req.json());
  const [co] = await db()`select id from companies where id = ${id}`;
  if (!co) throw new HttpError(404, "Lead not found.");
  const cid = await upsertContact(db(), id, {
    fullName: b.fullName, jobTitle: b.jobTitle || null, email: b.email || null, emailStatus: b.email ? "provider_reported" : "not_found",
    phone: formatPhone(b.phone), linkedinUrl: b.linkedinUrl || null, sourceUrl: b.sourceUrl, method: "manual",
  });
  await rescoreCompany(id);
  return ok({ id: cid }, 201);
});
