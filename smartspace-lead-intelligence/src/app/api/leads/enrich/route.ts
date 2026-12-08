import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { EnrichmentParamsSchema, enqueue } from "@/lib/jobs/queue";

/** Queues website research for selected leads. */
export const POST = handler(async (req: Request) => {
  const user = await requireApiUser();
  const p = EnrichmentParamsSchema.parse(await req.json());
  const rows = await db()<{ id: string }[]>`
    update companies set enrichment_status = 'queued' where id = any(${p.companyIds}::uuid[]) and website is not null
      and enrichment_status not in ('queued', 'running') returning id`;
  if (!rows.length) throw new HttpError(400, "None of the selected leads has a website to research, or they are already queued.");
  const id = await enqueue("enrichment", { ...p, companyIds: rows.map((r) => r.id) }, user.id);
  return ok({ id, queued: rows.length }, 201);
});
