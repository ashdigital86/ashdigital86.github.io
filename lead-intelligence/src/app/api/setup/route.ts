import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { hashPassword, HttpError, startSession, userCount } from "@/lib/auth";
import { db } from "@/lib/db";

const Body = z.object({ fullName: z.string().min(2).max(100), email: z.string().email(), password: z.string().min(10).max(200) });

/** Creates the first administrator. Only works while there are no users. */
export const POST = handler(async (req: Request) => {
  if ((await userCount()) > 0) throw new HttpError(403, "Setup is already complete. Sign in instead.");
  const b = Body.parse(await req.json());
  const [u] = await db()<{ id: string }[]>`
    insert into users (email, full_name, password_hash, role) values (${b.email.toLowerCase()}, ${b.fullName}, ${await hashPassword(b.password)}, 'admin')
    returning id`;
  await startSession(u.id);
  return ok();
});
