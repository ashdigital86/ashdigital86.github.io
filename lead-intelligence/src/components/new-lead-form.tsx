"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { CATEGORIES } from "@/lib/taxonomy";
import { api } from "./fetcher";
import { Button, Card, Field, Input, Select, Spinner } from "./ui";

export function NewLeadForm({ cities }: { cities: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const json = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ""));
    setBusy(true);
    try {
      const r = await api<{ id: string; duplicate: boolean }>("/api/leads", { method: "POST", json });
      if (r.duplicate) toast.info("This company is already in the directory. Opening the existing lead.");
      else toast.success("Lead added");
      router.push(`/leads/${r.id}`);
    } catch (err) {
      toast.error((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <Card className="max-w-2xl p-6">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Company or property name" className="sm:col-span-2"><Input name="name" required minLength={2} /></Field>
        <Field label="Category">
          <Select name="category" defaultValue="property_management">{CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select>
        </Field>
        <Field label="City">
          <Select name="city" defaultValue="">{["", ...cities].map((c) => <option key={c} value={c}>{c || "Choose…"}</option>)}</Select>
        </Field>
        <Field label="Website"><Input name="website" placeholder="example.ca" /></Field>
        <Field label="Business phone"><Input name="phone" /></Field>
        <Field label="Address" className="sm:col-span-2"><Input name="address" /></Field>
        <Field label="Where did you find it? (URL)" hint="Recorded as the lead's source." className="sm:col-span-2"><Input name="sourceUrl" type="url" placeholder="https://" /></Field>
        <div className="sm:col-span-2 flex justify-end"><Button type="submit" disabled={busy}>{busy && <Spinner />} Add lead</Button></div>
      </form>
    </Card>
  );
}
