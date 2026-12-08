import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const POST = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireApiUser();
  const { id } = await ctx.params;
  const r = await db()`
    update jobs set cancel_requested = true,
      status = case when status = 'queued' then 'cancelled' else status end,
      finished_at = case when status = 'queued' then now() else finished_at end
    where id = ${id} and status in ('queued', 'running') returning id`;
  if (!r.length) throw new HttpError(409, "This job is not running.");
  return ok();
});
