import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { domainOf, nameKey, phoneKey } from "@/lib/normalize";

export const GET = handler(async () => {
  await requireApiUser();
  return ok({ items: await db()`select s.*, u.full_name as created_by_name from suppression s left join users u on u.id = s.created_by order by s.created_at desc` });
});

const Body = z.object({ kind: z.enum(["email", "domain", "phone", "company"]), value: z.string().min(2).max(300), reason: z.string().max(500).optional() });

export const POST = handler(async (req: Request) => {
  const user = await requireApiUser();
  const b = Body.parse(await req.json());
  const value =
    b.kind === "email" ? b.value.trim().toLowerCase()
    : b.kind === "domain" ? domainOf(b.value) ?? b.value.trim().toLowerCase()
    : b.kind === "phone" ? phoneKey(b.value)
    : nameKey(b.value);
  if (!value) throw new HttpError(400, `That does not look like a valid ${b.kind}.`);
  await db()`insert into suppression (kind, value, reason, created_by) values (${b.kind}, ${value}, ${b.reason ?? null}, ${user.id})
    on conflict (kind, value) do nothing`;
  // Flag matching existing records too.
  if (b.kind === "email") await db()`update contacts set do_not_contact = true where lower(email) = ${value}`;
  if (b.kind === "domain") await db()`update companies set do_not_contact = true where domain = ${value}`;
  if (b.kind === "phone") await db()`update companies set do_not_contact = true where phone_key = ${value}`;
  if (b.kind === "company") await db()`update companies set do_not_contact = true where name_key = ${value}`;
  return ok({}, 201);
});

export const DELETE = handler(async (req: Request) => {
  await requireApiUser("manager");
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "Missing id.");
  await db()`delete from suppression where id = ${id}`;
  return ok();
});
