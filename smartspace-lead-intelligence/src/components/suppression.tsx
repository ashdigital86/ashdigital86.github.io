"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "./fetcher";
import { Badge, Button, Card, CardHeader, EmptyState, Input, Select, Spinner } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function SuppressionManager({ items, canRemove }: { items: any[]; canRemove: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form));
    setBusy(true);
    try {
      await api("/api/suppression", { method: "POST", json: f });
      toast.success("Added to suppression list");
      form.reset();
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    if (!confirm("Remove this entry? The contact could be reached again.")) return;
    await api(`/api/suppression?id=${id}`, { method: "DELETE" }).then(() => { toast.success("Removed"); router.refresh(); }).catch((e) => toast.error(e.message));
  }
  return (
    <Card>
      <CardHeader title="Suppression and do-not-contact list" description="Entries block discovery, import and outreach approval for matching emails, domains, phone numbers or companies." />
      <form onSubmit={add} className="flex flex-wrap gap-2 border-b border-line p-5">
        <Select name="kind" className="w-36" defaultValue="email">
          <option value="email">Email</option><option value="domain">Domain</option><option value="phone">Phone</option><option value="company">Company name</option>
        </Select>
        <Input name="value" required placeholder="Value" className="min-w-48 flex-1" />
        <Input name="reason" placeholder="Reason (optional)" className="min-w-48 flex-1" />
        <Button type="submit" disabled={busy}>{busy && <Spinner />} Add</Button>
      </form>
      {items.length === 0 ? <EmptyState title="The list is empty">Add anyone who asks not to be contacted. Unsubscribes recorded on a contact are added automatically.</EmptyState> : (
        <ul className="divide-y divide-line">
          {items.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
              <div className="min-w-0"><Badge className="mr-2">{s.kind}</Badge><span className="font-mono">{s.value}</span>
                {s.reason && <span className="ml-2 text-muted">— {s.reason}</span>}</div>
              <div className="flex shrink-0 items-center gap-3 text-xs text-muted">
                {new Date(s.created_at).toLocaleDateString("en-CA", { timeZone: "America/Toronto" })}{s.created_by_name && ` · ${s.created_by_name}`}
                {canRemove && <button onClick={() => remove(s.id)} className="text-bad hover:underline">Remove</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
