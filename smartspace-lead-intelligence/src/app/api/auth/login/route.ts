import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { HttpError, startSession, verifyPassword } from "@/lib/auth";
import { db } from "@/lib/db";
import { hit } from "@/lib/ratelimit";

const Body = z.object({ email: z.string().email(), password: z.string().min(1) });

export const POST = handler(async (req: Request) => {
  const b = Body.parse(await req.json());
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  if (!hit(`login:${ip}`, 10, 60_000) || !hit(`login:${b.email.toLowerCase()}`, 5, 60_000)) {
    throw new HttpError(429, "Too many sign-in attempts. Wait a minute and try again.");
  }
  const [u] = await db()<{ id: string; password_hash: string; active: boolean }[]>`
    select id, password_hash, active from users where lower(email) = ${b.email.toLowerCase()}`;
  if (!u || !u.active || !(await verifyPassword(b.password, u.password_hash))) {
    throw new HttpError(401, "Email or password is incorrect.");
  }
  await startSession(u.id);
  return ok();
});
