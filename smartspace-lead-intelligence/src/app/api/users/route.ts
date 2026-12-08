import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { hashPassword, HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const GET = handler(async () => {
  await requireApiUser("manager");
  return ok({ users: await db()`select id, email, full_name, role, active, created_at from users order by created_at` });
});

const Create = z.object({
  fullName: z.string().min(2).max(100), email: z.string().email(), password: z.string().min(10).max(200),
  role: z.enum(["admin", "manager", "rep"]),
});

export const POST = handler(async (req: Request) => {
  await requireApiUser("admin");
  const b = Create.parse(await req.json());
  try {
    await db()`insert into users (email, full_name, password_hash, role) values (${b.email.toLowerCase()}, ${b.fullName}, ${await hashPassword(b.password)}, ${b.role})`;
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw new HttpError(409, "A user with that email already exists.");
    throw err;
  }
  return ok({}, 201);
});

const Patch = z.object({ id: z.string().uuid(), role: z.enum(["admin", "manager", "rep"]).optional(), active: z.boolean().optional(),
  password: z.string().min(10).max(200).optional() });

export const PATCH = handler(async (req: Request) => {
  const me = await requireApiUser("admin");
  const b = Patch.parse(await req.json());
  if (b.id === me.id && (b.active === false || (b.role && b.role !== "admin"))) {
    throw new HttpError(400, "You cannot remove your own admin access.");
  }
  const set: Record<string, unknown> = {};
  if (b.role) set.role = b.role;
  if (b.active !== undefined) set.active = b.active;
  if (b.password) set.password_hash = await hashPassword(b.password);
  if (Object.keys(set).length) await db()`update users set ${db()(set as Record<string, never>)} where id = ${b.id}`;
  return ok();
});
