import { z } from "zod";
import { db } from "../db";
import { CATEGORIES, SERVICES } from "../taxonomy";

export const DiscoveryParamsSchema = z.object({
  cities: z.array(z.string().min(1)).min(1).max(20),
  categories: z.array(z.enum(CATEGORIES.map((c) => c.key) as [string, ...string[]])).min(1),
  services: z.array(z.enum(SERVICES.map((s) => s.key) as [string, ...string[]])).default([]),
  count: z.number().int().min(1).max(500),
  titles: z.array(z.string()).default([]),
  enrich: z.boolean().default(true),
  minScore: z.number().int().min(0).max(100).default(0),
});
export type DiscoveryParams = z.infer<typeof DiscoveryParamsSchema>;

export const EnrichmentParamsSchema = z.object({
  companyIds: z.array(z.string().uuid()).min(1).max(500),
  titles: z.array(z.string()).default([]),
});
export type EnrichmentParams = z.infer<typeof EnrichmentParamsSchema>;

export interface JobRow {
  id: string;
  type: "discovery" | "enrichment";
  status: string;
  params: Record<string, unknown>;
  progress: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error: string | null;
  created_by: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export async function enqueue(type: JobRow["type"], params: object, userId: string) {
  const [row] = await db()<{ id: string }[]>`
    insert into jobs (type, params, created_by) values (${type}, ${db().json(params as never)}, ${userId}) returning id`;
  return row.id;
}

export async function claimNext(workerId: string): Promise<JobRow | null> {
  const [row] = await db()<JobRow[]>`
    update jobs set status = 'running', started_at = now(), heartbeat_at = now(), locked_by = ${workerId}
    where id = (select id from jobs where status = 'queued' order by created_at for update skip locked limit 1)
    returning *`;
  return row ?? null;
}

/** Jobs whose worker stopped (no heartbeat for 10 minutes) are marked failed so they don't hang forever. */
export async function failStaleJobs() {
  await db()`update jobs set status = 'failed', error = 'The worker stopped while this job was running. Start it again.', finished_at = now()
    where status = 'running' and heartbeat_at < now() - interval '10 minutes'`;
}

export class JobContext {
  constructor(public job: JobRow) {}
  async log(level: "info" | "warn" | "error", message: string) {
    await db()`insert into job_logs (job_id, level, message) values (${this.job.id}, ${level}, ${message.slice(0, 2000)})`;
  }
  async progress(p: Record<string, unknown>) {
    this.job.progress = { ...this.job.progress, ...p };
    await db()`update jobs set progress = ${db().json(this.job.progress as never)}, heartbeat_at = now() where id = ${this.job.id}`;
  }
  async cancelled(): Promise<boolean> {
    const [r] = await db()<{ cancel_requested: boolean }[]>`select cancel_requested from jobs where id = ${this.job.id}`;
    return !!r?.cancel_requested;
  }
  async finish(status: "completed" | "failed" | "cancelled", result: object | null, error?: string) {
    await db()`update jobs set status = ${status}, result = ${result ? db().json(result as never) : null},
      error = ${error ?? null}, finished_at = now() where id = ${this.job.id}`;
  }
}

/** Runs async work over items with a concurrency limit. */
export async function mapLimit<T>(items: T[], limit: number, fn: (item: T, i: number) => Promise<void>) {
  let i = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx], idx);
    }
  });
  await Promise.all(runners);
}
