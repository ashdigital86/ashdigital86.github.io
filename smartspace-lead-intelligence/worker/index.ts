/**
 * Background worker: claims queued jobs from Postgres and runs them.
 * Run with `npm run worker`. Keep exactly one or more instances running alongside the web app.
 */
import { hostname } from "node:os";
import { runDiscovery, runEnrichment } from "@/lib/jobs/discovery";
import { claimNext, failStaleJobs, JobContext } from "@/lib/jobs/queue";
import { db } from "@/lib/db";

const workerId = `${hostname()}:${process.pid}`;
let stopping = false;

async function loop() {
  console.log(`[worker ${workerId}] started`);
  let lastStaleCheck = 0;
  while (!stopping) {
    if (Date.now() - lastStaleCheck > 60_000) {
      await failStaleJobs().catch((e) => console.error("stale check failed", e));
      lastStaleCheck = Date.now();
    }
    const job = await claimNext(workerId).catch((e) => {
      console.error("claim failed", e);
      return null;
    });
    if (!job) {
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    const ctx = new JobContext(job);
    console.log(`[worker] running ${job.type} job ${job.id}`);
    const beat = setInterval(() => db()`update jobs set heartbeat_at = now() where id = ${job.id}`.catch(() => {}), 30_000);
    try {
      if (job.type === "discovery") await runDiscovery(ctx);
      else if (job.type === "enrichment") await runEnrichment(ctx);
      else await ctx.finish("failed", null, `Unknown job type ${job.type}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[worker] job ${job.id} failed:`, err);
      await ctx.log("error", msg).catch(() => {});
      await ctx.finish("failed", null, msg).catch(() => {});
    } finally {
      clearInterval(beat);
    }
  }
  await db().end({ timeout: 5 });
  console.log("[worker] stopped");
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    console.log(`[worker] ${sig} received, finishing current job…`);
    stopping = true;
  });
}

loop().catch((e) => {
  console.error(e);
  process.exit(1);
});
