"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { Settings } from "@/lib/settings";
import { SOUTHERN_ONTARIO_CITIES } from "@/lib/taxonomy";
import { api } from "./fetcher";
import { Button, Card, CardHeader, Field, Input, Spinner, Textarea, cx } from "./ui";

const WEIGHTS: [keyof Settings["scoringWeights"], string][] = [
  ["relevance", "Property & industry relevance"], ["geography", "Geographic service fit"], ["accessibility", "Decision-maker accessibility"],
  ["opportunity", "Documented opportunity"], ["multiService", "Multiple-service potential"],
];

export function SettingsForm({ initial, devMode, demoCount }: { initial: Settings; devMode: boolean; demoCount: number }) {
  const router = useRouter();
  const [s, setS] = useState<Settings>(initial);
  const [extraCity, setExtraCity] = useState("");
  const [busy, setBusy] = useState(false);
  const sum = Object.values(s.scoringWeights).reduce((a, b) => a + b, 0);
  const allCities = [...new Set([...SOUTHERN_ONTARIO_CITIES, ...s.serviceCities])];

  async function save() {
    if (sum !== 100) return toast.error("Scoring weights must add up to 100.");
    setBusy(true);
    try {
      await api("/api/settings", { method: "PUT", json: s });
      toast.success("Settings saved. Scores were recalculated if weights or service area changed.");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function demo(method: "POST" | "DELETE") {
    try {
      const r = await api<{ created?: number; removed?: number }>("/api/demo", { method });
      toast.success(method === "POST" ? `${r.created} demo records added` : `${r.removed} demo records removed`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  const setSender = (k: keyof Settings["sender"], v: string) => setS({ ...s, sender: { ...s.sender, [k]: v } });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Service area" description="Discovery only runs in these cities. Leads elsewhere score lower on geographic fit." />
        <div className="space-y-3 p-5">
          <div className="flex flex-wrap gap-1.5">
            {allCities.map((c) => {
              const on = s.serviceCities.includes(c);
              return (
                <button key={c} type="button" aria-pressed={on}
                  onClick={() => setS({ ...s, serviceCities: on ? s.serviceCities.filter((x) => x !== c) : [...s.serviceCities, c] })}
                  className={cx("rounded-full border px-3 py-1 text-[13px]", on ? "border-accent bg-accent-soft text-accent" : "border-line text-muted")}>{c}</button>
              );
            })}
          </div>
          <div className="flex max-w-md gap-2">
            <Input value={extraCity} onChange={(e) => setExtraCity(e.target.value)} placeholder="Add another Ontario city" />
            <Button type="button" variant="secondary" onClick={() => { const c = extraCity.trim(); if (c && !s.serviceCities.includes(c)) setS({ ...s, serviceCities: [...s.serviceCities, c] }); setExtraCity(""); }}>Add</Button>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Scoring weights" description={<>Must add up to 100 (currently <b className={sum === 100 ? "text-ok" : "text-bad"}>{sum}</b>). Hot ≥ 80, Warm 60–79, Cold &lt; 60.</>} />
        <div className="grid gap-4 p-5 sm:grid-cols-5">
          {WEIGHTS.map(([k, label]) => (
            <Field key={k} label={label}>
              <Input type="number" min={0} max={100} value={s.scoringWeights[k]}
                onChange={(e) => setS({ ...s, scoringWeights: { ...s.scoringWeights, [k]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } })} />
            </Field>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title="Sender identification (CASL)" description="Included in every email draft. Email drafts cannot be approved until a mailing address is set." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Business name"><Input value={s.sender.businessName} onChange={(e) => setSender("businessName", e.target.value)} /></Field>
          <Field label="Mailing address" hint="A valid postal address is required by CASL."><Input value={s.sender.mailingAddress} onChange={(e) => setSender("mailingAddress", e.target.value)} /></Field>
          <Field label="Email"><Input value={s.sender.email} onChange={(e) => setSender("email", e.target.value)} /></Field>
          <Field label="Phone"><Input value={s.sender.phone} onChange={(e) => setSender("phone", e.target.value)} /></Field>
          <Field label="Website"><Input value={s.sender.website} onChange={(e) => setSender("website", e.target.value)} /></Field>
          <Field label="Unsubscribe text" className="sm:col-span-2"><Textarea rows={2} value={s.sender.unsubscribeText} onChange={(e) => setSender("unsubscribeText", e.target.value)} /></Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Research and calling" />
        <div className="grid gap-4 p-5 sm:grid-cols-4">
          <Field label="Pages per website" hint="1–15"><Input type="number" min={1} max={15} value={s.crawler.maxPagesPerSite}
            onChange={(e) => setS({ ...s, crawler: { ...s.crawler, maxPagesPerSite: Number(e.target.value) } })} /></Field>
          <Field label="Delay per site (ms)" hint="At least 1000"><Input type="number" min={1000} max={30000} step={250} value={s.crawler.perDomainDelayMs}
            onChange={(e) => setS({ ...s, crawler: { ...s.crawler, perDomainDelayMs: Number(e.target.value) } })} /></Field>
          <Field label="Daily call target"><Input type="number" min={1} max={500} value={s.dailyCallTarget}
            onChange={(e) => setS({ ...s, dailyCallTarget: Number(e.target.value) })} /></Field>
          <Field group label="Business hours (Toronto)">
            <div className="flex gap-2">
              <Input type="time" value={s.businessHours.start} onChange={(e) => setS({ ...s, businessHours: { ...s.businessHours, start: e.target.value } })} />
              <Input type="time" value={s.businessHours.end} onChange={(e) => setS({ ...s, businessHours: { ...s.businessHours, end: e.target.value } })} />
            </div>
          </Field>
        </div>
      </Card>

      <div className="flex justify-end"><Button onClick={save} disabled={busy}>{busy && <Spinner />} Save settings</Button></div>

      <Card>
        <CardHeader title="Demo data" description="Fictional, clearly labelled records for training. Disabled in production mode." />
        <div className="flex flex-wrap items-center gap-3 p-5 text-sm">
          <span className="text-muted">{demoCount} demo record(s) loaded.</span>
          {devMode ? <Button variant="secondary" onClick={() => demo("POST")}>Load demo data</Button> : <span className="text-muted">Loading demo data is off because APP_MODE=production.</span>}
          {demoCount > 0 && <Button variant="ghost" className="text-bad" onClick={() => demo("DELETE")}>Remove all demo data</Button>}
        </div>
      </Card>
    </div>
  );
}
