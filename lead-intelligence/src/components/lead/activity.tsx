"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { formatToronto, torontoLocalToISO } from "@/lib/time";
import { api } from "../fetcher";
import { Button, Card, CardHeader, Field, Input, Select, Spinner, Textarea } from "../ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
const OUTCOMES: Record<string, [string, string][]> = {
  call: [["no_answer", "No answer"], ["gatekeeper", "Gatekeeper"], ["wrong_number", "Wrong number"], ["decision_maker_unavailable", "Decision-maker unavailable"],
    ["requested_information", "Requested information"], ["not_interested", "Not interested"], ["interested", "Interested"], ["meeting_booked", "Meeting booked"], ["do_not_contact", "Do not contact"]],
  email: [["sent", "Sent"], ["replied", "Replied"], ["positive_response", "Positive response"], ["not_interested", "Not interested"], ["do_not_contact", "Asked to stop"]],
  linkedin: [["sent", "Sent"], ["replied", "Replied"]],
  meeting: [["meeting_booked", "Booked"], ["interested", "Held — interested"], ["not_interested", "Held — not interested"]],
  note: [],
};
const LABEL = Object.fromEntries(Object.values(OUTCOMES).flat());

export function ActivityCard({ companyId, activities, contacts }: { companyId: string; activities: any[]; contacts: any[] }) {
  const router = useRouter();
  const [type, setType] = useState("call");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setBusy(true);
    try {
      await api(`/api/leads/${companyId}/activities`, {
        method: "POST",
        json: { type, outcome: f.outcome || null, notes: f.notes || undefined, contactId: f.contactId || null,
          followUpAt: f.followUpAt ? torontoLocalToISO(f.followUpAt) : undefined },
      });
      toast.success("Activity logged");
      form.reset();
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Activity and follow-ups" description="Times are America/Toronto." />
      <form onSubmit={submit} className="grid gap-3 border-b border-line p-5 sm:grid-cols-2">
        <Field label="Type">
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="call">Call</option><option value="email">Email</option><option value="linkedin">LinkedIn</option>
            <option value="meeting">Meeting</option><option value="note">Note</option>
          </Select>
        </Field>
        {OUTCOMES[type].length > 0 && (
          <Field label="Outcome">
            <Select name="outcome" defaultValue="" required><option value="" disabled>Choose…</option>{OUTCOMES[type].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          </Field>
        )}
        <Field label="Contact">
          <Select name="contactId" defaultValue=""><option value="">Company</option>{contacts.filter((c) => c.full_name).map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</Select>
        </Field>
        <Field label="Next follow-up"><Input name="followUpAt" type="datetime-local" /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea name="notes" rows={2} /></Field>
        <div className="flex justify-end sm:col-span-2"><Button type="submit" disabled={busy}>{busy && <Spinner />} Log activity</Button></div>
      </form>
      {activities.length === 0 ? <p className="p-5 text-sm text-muted">No activity yet.</p> : (
        <ul className="divide-y divide-line">
          {activities.map((a) => (
            <li key={a.id} className="px-5 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium capitalize">{a.type.replace("_", " ")}{a.outcome && <span className="font-normal text-muted"> · {LABEL[a.outcome] ?? a.outcome}</span>}</span>
                <span className="text-xs text-muted">{formatToronto(a.occurred_at)}{a.user_name && ` · ${a.user_name}`}</span>
              </div>
              {a.contact_name && <div className="text-xs text-muted">With {a.contact_name}</div>}
              {a.notes && <p className="mt-1 whitespace-pre-wrap text-muted">{a.notes}</p>}
              {a.follow_up_at && <p className="mt-1 text-xs text-accent">Follow up {formatToronto(a.follow_up_at)}</p>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
