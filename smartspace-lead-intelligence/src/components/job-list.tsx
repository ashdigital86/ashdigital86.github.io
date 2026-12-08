"use client";
import { ChevronDown, ChevronRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { categoryLabel } from "@/lib/taxonomy";
import { api } from "./fetcher";
import { Badge, Button, Card, CardHeader, EmptyState, Skeleton, Spinner } from "./ui";

interface Job {
  id: string; type: string; status: string; created_at: string; started_at: string | null; finished_at: string | null;
  params: { cities?: string[]; categories?: string[]; count?: number; companyIds?: string[]; enrich?: boolean; minScore?: number };
  progress: { phase?: string; created?: number; duplicate?: number; merged?: number; suppressed?: number; enriched?: number; enrichTotal?: number; citiesDone?: number; citiesTotal?: number; available?: number };
  result: { created?: number; duplicate?: number; merged?: number; suppressed?: number; qualified?: number; minScore?: number; shortfall?: string | null; enriched?: number; available?: number } | null;
  error: string | null; created_by_name: string | null;
}
interface Log { level: string; message: string; at: string }

const STATUS_TONE: Record<string, "accent" | "ok" | "bad" | "neutral" | "warm"> = {
  queued: "neutral", running: "accent", completed: "ok", failed: "bad", cancelled: "warm",
};

function describe(j: Job) {
  if (j.type === "enrichment") return `Website research for ${j.params.companyIds?.length ?? 0} lead(s)`;
  const cats = (j.params.categories ?? []).map(categoryLabel);
  return `${j.params.count} leads · ${(j.params.cities ?? []).join(", ")} · ${cats.length > 2 ? `${cats.length} categories` : cats.join(", ")}`;
}

function progressText(j: Job) {
  const p = j.progress;
  if (j.status === "queued") return "Waiting for the worker…";
  if (p.phase === "searching") return `Searching OpenStreetMap (${p.citiesDone ?? 0}/${p.citiesTotal ?? "?"} cities)`;
  if (p.phase === "saving") return `Saving: ${p.created ?? 0} new of ${j.params.count} requested (${p.available ?? 0} candidates)`;
  if (p.phase === "enriching") return `Researching websites: ${p.enriched ?? 0}/${p.enrichTotal ?? 0}`;
  if (p.phase === "scoring") return "Scoring leads";
  return "Running";
}

export function JobList({ compact = false, refreshKey = 0 }: { compact?: boolean; refreshKey?: number }) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    try {
      const r = await api<{ jobs: Job[] }>("/api/jobs");
      setJobs(r.jobs);
      setNow(Date.now());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load, refreshKey]);
  const active = jobs?.some((j) => j.status === "queued" || j.status === "running");
  useEffect(() => {
    if (!active) return;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [active, load]);
  useEffect(() => {
    if (!open) return;
    let stop = false;
    const fetchLogs = () => api<{ logs: Log[] }>(`/api/jobs/${open}`).then((r) => !stop && setLogs(r.logs)).catch(() => {});
    fetchLogs();
    const t = setInterval(fetchLogs, 3000);
    return () => { stop = true; clearInterval(t); };
  }, [open]);

  const cancel = async (id: string) => {
    try {
      await api(`/api/jobs/${id}/cancel`, { method: "POST" });
      toast.success("Cancel requested");
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const shown = compact ? jobs?.slice(0, 5) : jobs;
  const stuck = jobs?.some((j) => j.status === "queued" && now - new Date(j.created_at).getTime() > 30_000);

  return (
    <Card>
      <CardHeader title={compact ? "Recent searches" : "Searches and research jobs"} description="Updates live while jobs run." />
      {stuck && (
        <p className="flex items-center gap-2 border-b border-line bg-warm-soft px-5 py-2.5 text-sm text-warm">
          <CircleAlert className="size-4" /> A job has been waiting more than 30 seconds. Make sure the worker is running (<code>npm run worker</code>).
        </p>
      )}
      {error && <p className="px-5 py-4 text-sm text-bad">{error}</p>}
      {!jobs && !error && <div className="space-y-2 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>}
      {jobs && jobs.length === 0 && <EmptyState title="No searches yet">Run a discovery search to find leads.</EmptyState>}
      <ul className="divide-y divide-line">
        {shown?.map((j) => (
          <li key={j.id} className="px-5 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={() => setOpen(open === j.id ? null : j.id)} className="text-muted" aria-label="Show log">
                {open === j.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
              </button>
              <Badge tone={STATUS_TONE[j.status]}>{(j.status === "running" || j.status === "queued") && <Spinner className="size-3" />}{j.status}</Badge>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{describe(j)}</div>
                <div className="text-xs text-muted">
                  {new Date(j.created_at).toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" })}
                  {j.created_by_name && ` · ${j.created_by_name}`}
                </div>
              </div>
              <div className="text-sm text-muted">
                {(j.status === "running" || j.status === "queued") && progressText(j)}
                {j.status === "completed" && j.result && j.type === "discovery" &&
                  `${j.result.created} new · ${j.result.duplicate} duplicates skipped · ${j.result.qualified} at or above ${j.result.minScore}`}
                {j.status === "completed" && j.result && j.type === "enrichment" && `${j.result.enriched} researched`}
                {j.status === "failed" && <span className="text-bad">{j.error}</span>}
              </div>
              {(j.status === "running" || j.status === "queued") && <Button variant="ghost" onClick={() => cancel(j.id)}>Cancel</Button>}
              {j.type === "discovery" && (j.status === "completed" || j.status === "cancelled" || (j.progress.created ?? 0) > 0) && (
                <Link href={`/leads?job=${j.id}${j.params.minScore ? `&minScore=${j.params.minScore}` : ""}`} className="text-sm font-medium text-accent hover:underline">View leads</Link>
              )}
            </div>
            {j.status === "completed" && j.result?.shortfall && <p className="ml-7 mt-1 text-xs text-warm">{j.result.shortfall}</p>}
            {open === j.id && (
              <div className="ml-7 mt-2 max-h-60 overflow-auto rounded-md bg-surface-2 p-3 font-mono text-xs leading-relaxed">
                {logs.length === 0 ? <span className="text-muted">No log entries yet.</span> : logs.map((l, i) => (
                  <div key={i} className={l.level === "error" ? "text-bad" : l.level === "warn" ? "text-warm" : "text-muted"}>
                    {new Date(l.at).toLocaleTimeString("en-CA", { timeZone: "America/Toronto" })} {l.message}
                  </div>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
