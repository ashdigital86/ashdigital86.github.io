import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireApiUser();
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Job not found.");
  const [job] = await db()`select * from jobs where id = ${id}`;
  if (!job) throw new HttpError(404, "Job not found.");
  const logs = await db()`select level, message, at from job_logs where job_id = ${id} order by id desc limit 100`;
  return ok({ job, logs });
});
