"use client";
import { Radar } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { CATEGORIES, DECISION_MAKER_TITLES, SERVICES } from "@/lib/taxonomy";
import { api } from "./fetcher";
import { JobList } from "./job-list";
import { Button, Card, CardHeader, Field, Input, Select, Spinner, cx } from "./ui";

function Chips<T extends string>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.key);
        return (
          <button
            type="button"
            key={o.key}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o.key) : [...value, o.key])}
            className={cx("rounded-full border px-3 py-1 text-[13px] transition-colors",
              on ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface text-muted hover:text-ink")}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function DiscoverForm({ cities }: { cities: string[] }) {
  const [selCities, setSelCities] = useState<string[]>([cities[0]].filter(Boolean));
  const [cats, setCats] = useState<string[]>(["property_management", "condo_management"]);
  const [services, setServices] = useState<string[]>([]);
  const [titles, setTitles] = useState<string[]>([]);
  const [count, setCount] = useState(25);
  const [minScore, setMinScore] = useState(0);
  const [enrich, setEnrich] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const serviceFilteredCats = services.length
    ? CATEGORIES.filter((c) => cats.includes(c.key) || c.services.some((s) => services.includes(s)))
    : CATEGORIES;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selCities.length) return toast.error("Choose at least one city.");
    if (!cats.length) return toast.error("Choose at least one property type or industry.");
    setBusy(true);
    try {
      await api("/api/jobs", { method: "POST", json: { cities: selCities, categories: cats, services, count, titles, enrich, minScore } });
      toast.success("Search started. Results appear below as they are found.");
      setRefresh((r) => r + 1);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="New discovery search" description="Finds real organizations in OpenStreetMap, then reads their public websites for published contacts." />
        <form onSubmit={submit} className="space-y-6 p-5">
          <Field group label="Cities">
            <Chips options={cities.map((c) => ({ key: c, label: c }))} value={selCities} onChange={setSelCities} />
          </Field>
          <Field group label="SmartSpace service focus (optional)" hint="Narrows the property types below and orders recommended services.">
            <Chips options={SERVICES.map((s) => ({ key: s.key, label: s.label }))} value={services}
              onChange={(v) => { setServices(v); }} />
          </Field>
          <Field group label="Property types and industries">
            <Chips options={serviceFilteredCats.map((c) => ({ key: c.key, label: c.label }))} value={cats} onChange={setCats} />
          </Field>
          <Field group label="Decision-maker titles to prioritise (optional)" hint="Contacts with these titles are marked as decision-makers. Common senior titles are always recognised.">
            <Chips options={DECISION_MAKER_TITLES.slice(0, 12).map((t) => ({ key: t, label: t }))} value={titles} onChange={setTitles} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Number of new leads" hint="Duplicates already in the database are skipped and don't count.">
              <Select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {[10, 25, 50, 100, 200, 500].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </Field>
            <Field label="Minimum score to highlight" hint="Leads below this are still saved.">
              <Input type="number" min={0} max={100} value={minScore} onChange={(e) => setMinScore(Math.max(0, Math.min(100, Number(e.target.value))))} />
            </Field>
            <Field group label="Website research">
              <label className="flex h-9 items-center gap-2 text-sm">
                <input type="checkbox" checked={enrich} onChange={(e) => setEnrich(e.target.checked)} className="size-4 accent-[var(--accent)]" />
                Read each lead&apos;s public website for contacts
              </label>
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <p className="max-w-2xl text-xs text-muted">
              Results come from OpenStreetMap (© OpenStreetMap contributors) and organizations&apos; own websites. robots.txt is respected,
              requests are rate-limited, and nothing is guessed: missing details are saved as “Not found”. Larger searches take several minutes.
            </p>
            <Button type="submit" disabled={busy}>{busy ? <Spinner /> : <Radar className="size-4" />} Start search</Button>
          </div>
        </form>
      </Card>
      <JobList refreshKey={refresh} />
    </div>
  );
}
