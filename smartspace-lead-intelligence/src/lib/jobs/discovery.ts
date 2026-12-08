import { db } from "../db";
import { enrichCompany } from "../crawler/enrich";
import { ingestOsmCandidate, rescoreCompany } from "../leads/repo";
import { resolveCity } from "../providers/nominatim";
import { buildQuery, classify, queryOverpass, toCandidate, type OsmCandidate } from "../providers/overpass";
import { getSettings } from "../settings";
import type { CategoryKey } from "../taxonomy";
import { DiscoveryParamsSchema, EnrichmentParamsSchema, mapLimit, type JobContext } from "./queue";

/** Interleaves lists so results are spread across cities and categories. */
function roundRobin<T>(lists: T[][]): T[] {
  const out: T[] = [];
  const max = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < max; i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

export async function runDiscovery(ctx: JobContext) {
  const p = DiscoveryParamsSchema.parse(ctx.job.params);
  const settings = await getSettings();
  const categories = p.categories as CategoryKey[];
  const perCityLimit = Math.min(2000, Math.max(300, p.count * 8));
  const buckets: OsmCandidate[][] = [];

  await ctx.progress({ phase: "searching", citiesDone: 0, citiesTotal: p.cities.length });
  for (const [i, city] of p.cities.entries()) {
    if (await ctx.cancelled()) return ctx.finish("cancelled", null);
    try {
      const area = await resolveCity(city);
      await ctx.log("info", `Searching OpenStreetMap in ${area.displayName}`);
      const elements = await queryOverpass(buildQuery(area, categories, perCityLimit));
      const byCat = new Map<string, OsmCandidate[]>();
      for (const el of elements) {
        const cat = el.tags ? classify(el.tags, categories) : null;
        if (!cat) continue;
        const cand = toCandidate(el, cat, city);
        if (!byCat.has(cat)) byCat.set(cat, []);
        byCat.get(cat)!.push(cand);
      }
      for (const list of byCat.values()) {
        // Prefer results that can be researched and contacted.
        list.sort((a, b) => Number(!!b.website) - Number(!!a.website) || Number(!!b.phone) - Number(!!a.phone));
        buckets.push(list);
      }
      await ctx.log("info", `${city}: ${elements.length} map results, ${[...byCat.values()].reduce((s, l) => s + l.length, 0)} matched the selected categories`);
    } catch (err) {
      await ctx.log("error", `${city}: ${err instanceof Error ? err.message : String(err)}`);
    }
    await ctx.progress({ citiesDone: i + 1 });
  }

  const candidates = roundRobin(buckets);
  const counts = { created: 0, merged: 0, duplicate: 0, suppressed: 0 };
  const createdIds: string[] = [];
  const mergedIds = new Set<string>();
  await ctx.progress({ phase: "saving", available: candidates.length, ...counts });

  for (const [i, cand] of candidates.entries()) {
    if (counts.created >= p.count) break;
    if (i % 25 === 0 && (await ctx.cancelled())) break;
    const r = await ingestOsmCandidate(cand, ctx.job.id, ctx.job.created_by);
    counts[r.outcome]++;
    if (r.outcome === "created" && r.companyId) {
      createdIds.push(r.companyId);
      if (p.services.length) {
        await db()`update companies set services = (
          select array_agg(s order by (s = any(${p.services}::text[])) desc, ord)
          from unnest(services) with ordinality as t(s, ord)) where id = ${r.companyId}`;
      }
    }
    if (r.outcome === "merged" && r.companyId) mergedIds.add(r.companyId);
    if (i % 10 === 0) await ctx.progress(counts);
  }
  await ctx.progress({ ...counts, phase: p.enrich ? "enriching" : "scoring", enriched: 0, enrichTotal: createdIds.length });
  await ctx.log("info", `Saved ${counts.created} new leads (${counts.duplicate} already in the database, ${counts.merged} merged, ${counts.suppressed} suppressed).`);

  let enriched = 0;
  if (p.enrich && createdIds.length) {
    await db()`update companies set enrichment_status = 'queued' where id = any(${createdIds}::uuid[]) and website is not null`;
    await mapLimit(createdIds, 4, async (id) => {
      if (await ctx.cancelled()) return;
      try {
        await enrichCompany(id, settings, p.titles, (level, msg) => ctx.log(level, msg));
      } catch (err) {
        await ctx.log("error", `Enrichment error: ${err instanceof Error ? err.message : String(err)}`);
        await db()`update companies set enrichment_status = 'failed', enrichment_error = ${String(err)} where id = ${id}`;
      }
      enriched++;
      await ctx.progress({ enriched });
    });
  }
  for (const id of [...createdIds, ...mergedIds]) await rescoreCompany(id, settings);

  const [{ qualified }] = await db()<{ qualified: number }[]>`
    select count(*)::int as qualified from companies where id = any(${createdIds}::uuid[]) and score >= ${p.minScore}`;
  const result = {
    ...counts, available: candidates.length, enriched, qualified, minScore: p.minScore,
    shortfall: counts.created < p.count
      ? `Only ${counts.created} new leads were available for this search. Try more cities or categories.`
      : null,
  };
  const status = (await ctx.cancelled()) ? "cancelled" : "completed";
  await ctx.progress({ phase: "done" });
  await ctx.finish(status, result);
}

export async function runEnrichment(ctx: JobContext) {
  const p = EnrichmentParamsSchema.parse(ctx.job.params);
  const settings = await getSettings();
  let done = 0;
  const statuses: Record<string, number> = {};
  await ctx.progress({ phase: "enriching", enriched: 0, enrichTotal: p.companyIds.length });
  await mapLimit(p.companyIds, 4, async (id) => {
    if (await ctx.cancelled()) return;
    try {
      const r = await enrichCompany(id, settings, p.titles, (level, msg) => ctx.log(level, msg));
      statuses[r.status] = (statuses[r.status] ?? 0) + 1;
    } catch (err) {
      statuses.failed = (statuses.failed ?? 0) + 1;
      await ctx.log("error", err instanceof Error ? err.message : String(err));
      await db()`update companies set enrichment_status = 'failed', enrichment_error = ${String(err)} where id = ${id}`;
    }
    done++;
    await ctx.progress({ enriched: done });
  });
  await ctx.progress({ phase: "done" });
  await ctx.finish((await ctx.cancelled()) ? "cancelled" : "completed", { enriched: done, statuses });
}
