import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DiscoveryParamsSchema, enqueue } from "@/lib/jobs/queue";
import { getSettings } from "@/lib/settings";

export const GET = handler(async () => {
  await requireApiUser();
  const rows = await db()`
    select j.id, j.type, j.status, j.params, j.progress, j.result, j.error, j.created_at, j.started_at, j.finished_at, u.full_name as created_by_name
    from jobs j left join users u on u.id = j.created_by order by j.created_at desc limit 30`;
  return ok({ jobs: rows });
});

export const POST = handler(async (req: Request) => {
  const user = await requireApiUser();
  const params = DiscoveryParamsSchema.parse(await req.json());
  const settings = await getSettings();
  const outside = params.cities.filter((c) => !settings.serviceCities.some((s) => s.toLowerCase() === c.toLowerCase()));
  if (outside.length) throw new HttpError(400, `Not in the configured service area: ${outside.join(", ")}. Add them in Settings first.`);
  const [{ running }] = await db()<{ running: number }[]>`
    select count(*)::int as running from jobs where created_by = ${user.id} and status in ('queued', 'running')`;
  if (running >= 3) throw new HttpError(429, "You already have 3 searches queued or running. Wait for one to finish.");
  const id = await enqueue("discovery", params, user.id);
  return ok({ id }, 201);
});
