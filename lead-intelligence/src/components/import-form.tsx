"use client";
import { FileUp } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import type { ImportResult } from "@/lib/leads/import";
import { CATEGORIES } from "@/lib/taxonomy";
import { Button, Card, CardHeader, Field, Input, Select, Spinner } from "./ui";

export function ImportForm({ cities }: { cities: string[] }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/import", { method: "POST", body: new FormData(e.currentTarget) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Import failed");
      setResult(data);
      toast.success(`Imported: ${data.created} new, ${data.merged} merged with existing leads`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card>
        <CardHeader title="Upload a CSV" description="Use lists you have the right to use: association directories, event attendee lists, purchased lists, or your own spreadsheets." />
        <form onSubmit={submit} className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="CSV file" className="sm:col-span-2"><Input type="file" name="file" accept=".csv,text/csv" required className="h-auto py-1.5" /></Field>
          <Field label="Category when the file has none">
            <Select name="defaultCategory" defaultValue="property_management">{CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select>
          </Field>
          <Field label="City when the file has none">
            <Select name="defaultCity" defaultValue=""><option value="">Leave empty</option>{cities.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          </Field>
          <Field label="Where is this list from?" hint="Saved as the source on every imported lead." className="sm:col-span-2">
            <Input name="sourceNote" required placeholder="e.g. BOMA Toronto member directory, Oct 2026" />
          </Field>
          <div className="flex justify-end sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? <Spinner /> : <FileUp className="size-4" />} Import</Button></div>
        </form>
        {result && (
          <div className="border-t border-line p-5 text-sm">
            <p className="font-medium">{result.rows} rows read</p>
            <ul className="mt-2 space-y-1 text-muted">
              <li>{result.created} new leads created</li>
              <li>{result.merged} matched existing leads (no duplicates created)</li>
              <li>{result.contacts} contacts added or updated</li>
              <li>{result.suppressed} skipped — on suppression list</li>
              <li>{result.skipped} skipped — no company name</li>
            </ul>
            <p className="mt-2 text-xs text-muted">Columns used: {Object.entries(result.mappedColumns).map(([k, v]) => `${v} → ${k}`).join(", ") || "none"}</p>
            {result.errors.length > 0 && <ul className="mt-2 space-y-0.5 text-xs text-bad">{result.errors.slice(0, 20).map((e, i) => <li key={i}>{e}</li>)}</ul>}
            <Link href="/leads?sort=newest" className="mt-3 inline-block font-medium text-accent hover:underline">View imported leads</Link>
          </div>
        )}
      </Card>
      <Card className="h-fit p-5 text-sm">
        <h3 className="font-semibold">Recognised columns</h3>
        <p className="mt-1 text-muted">Header names are matched case-insensitively. Only “Company” (or “Property”) is required.</p>
        <ul className="mt-3 space-y-1 text-muted">
          <li><b className="text-ink">Company</b>, Property, Category, Website, Phone, Address, City, Postal code</li>
          <li><b className="text-ink">Contact</b>, Title, Email, LinkedIn</li>
          <li>General email, Properties managed, Source URL</li>
        </ul>
        <p className="mt-3 text-muted">Imported emails are labelled “From list / not checked” — never “verified”.</p>
      </Card>
    </div>
  );
}
