"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { torontoLocalToISO, toTorontoLocal } from "@/lib/time";
import { CATEGORIES, SERVICES, STAGES } from "@/lib/taxonomy";
import { api } from "../fetcher";
import { Button, Card, CardHeader, Field, Input, Select, Spinner, Textarea, cx } from "../ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function LeadOverview({ company, users }: { company: any; users: { id: string; full_name: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [services, setServices] = useState<string[]>(company.services ?? []);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const nul = (v: string) => (v.trim() === "" ? null : v.trim());
    setBusy(true);
    try {
      await api(`/api/leads/${company.id}`, {
        method: "PATCH",
        json: {
          name: f.name, category: f.category, website: nul(f.website), phone: nul(f.phone), email: nul(f.email),
          address: nul(f.address), city: nul(f.city), postalCode: nul(f.postalCode),
          propertiesManaged: f.propertiesManaged ? Number(f.propertiesManaged) : null,
          propertiesManagedSource: nul(f.propertiesManagedSource ?? ""),
          services, stage: f.stage, assignedTo: nul(f.assignedTo),
          estimatedValue: f.estimatedValue ? Number(f.estimatedValue) : null,
          nextFollowUpAt: f.nextFollowUpAt ? torontoLocalToISO(f.nextFollowUpAt) : null,
          notes: nul(f.notes),
        },
      });
      toast.success("Lead saved");
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Lead details" description="Edits are saved to the database. Leave a field empty if it's unknown." />
      <form onSubmit={save} className="grid gap-4 p-5 sm:grid-cols-2">
        <Field label="Company / property name" className="sm:col-span-2"><Input name="name" defaultValue={company.name} required /></Field>
        <Field label="Category">
          <Select name="category" defaultValue={company.category}>{CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select>
        </Field>
        <Field label="Website"><Input name="website" defaultValue={company.website ?? ""} /></Field>
        <Field label="Business phone"><Input name="phone" defaultValue={company.phone ?? ""} /></Field>
        <Field label="General email" hint={company.email_source_url ? `Source: ${company.email_source_url}` : undefined}>
          <Input name="email" type="email" defaultValue={company.email ?? ""} />
        </Field>
        <Field label="Address"><Input name="address" defaultValue={company.address ?? ""} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="City"><Input name="city" defaultValue={company.city ?? ""} /></Field>
          <Field label="Postal code"><Input name="postalCode" defaultValue={company.postal_code ?? ""} /></Field>
        </div>
        <Field label="Properties managed" hint={company.properties_managed_evidence ? `“${company.properties_managed_evidence}”` : "Only enter a number you can source."}>
          <Input name="propertiesManaged" type="number" min={0} defaultValue={company.properties_managed ?? ""} />
        </Field>
        <Field label="Source for properties managed">
          <Input name="propertiesManagedSource" defaultValue={company.properties_managed_source_url ?? ""} placeholder="https://" />
        </Field>
        <Field group label="Services to pitch (first = lead service)" className="sm:col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {SERVICES.map((s) => {
              const idx = services.indexOf(s.key);
              return (
                <button type="button" key={s.key} aria-pressed={idx >= 0}
                  onClick={() => setServices(idx >= 0 ? services.filter((x) => x !== s.key) : [...services, s.key])}
                  className={cx("rounded-full border px-3 py-1 text-[13px]", idx >= 0 ? "border-accent bg-accent-soft text-accent" : "border-line text-muted")}>
                  {idx >= 0 && <span className="mr-1 font-semibold">{idx + 1}.</span>}{s.label}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Stage">
          <Select name="stage" defaultValue={company.stage}>{STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Select>
        </Field>
        <Field label="Assigned to">
          <Select name="assignedTo" defaultValue={company.assigned_to ?? ""}>
            <option value="">Unassigned</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </Select>
        </Field>
        <Field label="Estimated contract value (CAD)" hint="Entered manually.">
          <Input name="estimatedValue" type="number" min={0} step="100" defaultValue={company.estimated_value ?? ""} />
        </Field>
        <Field label="Next follow-up (Toronto time)">
          <Input name="nextFollowUpAt" type="datetime-local" defaultValue={toTorontoLocal(company.next_follow_up_at)} />
        </Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea name="notes" rows={3} defaultValue={company.notes ?? ""} /></Field>
        <div className="flex justify-end sm:col-span-2"><Button type="submit" disabled={busy}>{busy && <Spinner />} Save changes</Button></div>
      </form>
    </Card>
  );
}
