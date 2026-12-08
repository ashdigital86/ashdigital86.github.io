"use client";
import { Copy, FileText, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "../fetcher";
import { Badge, Button, Card, CardHeader, EmptyState, Input, Select, Spinner, Textarea } from "../ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
const KIND_LABEL: Record<string, string> = {
  pitch: "Sales pitch", subject_lines: "Subject lines", email: "Cold email", call_opening: "Cold-call opening",
  gatekeeper: "Gatekeeper script", voicemail: "Voicemail", follow_up: "Follow-up email", discovery_questions: "Discovery questions",
  objections: "Objection handling", linkedin: "LinkedIn note", meeting_request: "Meeting request",
};
const EMAILABLE = new Set(["email", "follow_up", "meeting_request"]);

function DraftItem({ d, companyId, contactEmail }: { d: any; companyId: string; contactEmail: string | null }) {
  const router = useRouter();
  const [subject, setSubject] = useState(d.subject ?? "");
  const [body, setBody] = useState(d.body);
  const [busy, setBusy] = useState(false);
  const dirty = body !== d.body || subject !== (d.subject ?? "");

  async function patch(json: Record<string, unknown>, msg: string) {
    setBusy(true);
    try {
      await api(`/api/drafts/${d.id}`, { method: "PATCH", json });
      toast.success(msg);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message, { duration: 8000 });
    } finally {
      setBusy(false);
    }
  }
  async function logSent() {
    await api(`/api/leads/${companyId}/activities`, { method: "POST", json: { type: "email", outcome: "sent", contactId: d.contact_id, notes: `Sent: ${subject || KIND_LABEL[d.kind]}` } })
      .then(() => { toast.success("Logged as sent"); router.refresh(); }).catch((e) => toast.error(e.message));
  }
  const mailto = contactEmail ? `mailto:${contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` : null;

  return (
    <li className="px-5 py-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="font-medium">{KIND_LABEL[d.kind] ?? d.kind}</span>
        <Badge tone={d.status === "approved" ? "ok" : d.status === "rejected" ? "bad" : "neutral"}>{d.status === "draft" ? "Draft — needs review" : d.status}</Badge>
        {d.status === "approved" && d.approved_name && <span className="text-xs text-muted">by {d.approved_name}</span>}
        <span className="text-xs text-muted">{d.generated_by === "template" ? "Template, built from this lead's stored facts" : d.generated_by}</span>
      </div>
      {d.subject !== null && <Input value={subject} onChange={(e) => setSubject(e.target.value)} className="mb-2" aria-label="Subject" />}
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={Math.min(14, Math.max(3, body.split("\n").length + 1))} aria-label={KIND_LABEL[d.kind]} />
      <div className="mt-2 flex flex-wrap gap-2">
        {dirty && <Button disabled={busy} onClick={() => patch({ body, subject: d.subject !== null ? subject : undefined }, "Draft saved")}>Save edits</Button>}
        {!dirty && d.status !== "approved" && <Button disabled={busy} onClick={() => patch({ status: "approved" }, "Approved")}>{busy && <Spinner />} Approve</Button>}
        {d.status !== "rejected" && <Button variant="ghost" disabled={busy} onClick={() => patch({ status: "rejected" }, "Rejected")}>Reject</Button>}
        <Button variant="ghost" onClick={() => navigator.clipboard.writeText(subject ? `${subject}\n\n${body}` : body).then(() => toast.success("Copied"))}><Copy className="size-4" /> Copy</Button>
        {d.status === "approved" && EMAILABLE.has(d.kind) && mailto && !dirty && (
          <>
            <a href={mailto} className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm font-medium hover:bg-surface-2"><Mail className="size-4" /> Open in email app</a>
            <Button variant="ghost" onClick={logSent}>Log as sent</Button>
          </>
        )}
      </div>
    </li>
  );
}

export function DraftsCard({ companyId, drafts, contacts }: { companyId: string; drafts: any[]; contacts: any[] }) {
  const router = useRouter();
  const named = contacts.filter((c) => c.full_name || c.email);
  const [contactId, setContactId] = useState<string>(named[0]?.id ?? "");
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true);
    try {
      await api(`/api/leads/${companyId}/drafts`, { method: "POST", json: { contactId: contactId || null } });
      toast.success("Drafts created. Review and approve each one before use.");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Pitch, scripts and emails" description="Drafts stay drafts until a person approves them. Email approval requires the CASL checks to pass."
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {named.length > 0 && (
              <Select aria-label="Address drafts to" className="w-48 min-w-[12rem] shrink-0" value={contactId} onChange={(e) => setContactId(e.target.value)}>
                <option value="">No specific contact</option>
                {named.map((c) => <option key={c.id} value={c.id}>{c.full_name ?? c.email}</option>)}
              </Select>
            )}
            <Button variant="secondary" disabled={busy} onClick={generate}>{busy ? <Spinner /> : <FileText className="size-4" />} {drafts.length ? "Regenerate" : "Generate drafts"}</Button>
          </div>
        } />
      {drafts.length === 0 ? (
        <EmptyState title="No drafts yet">Generate a pitch, call scripts and emails from this lead&apos;s verified details. No AI service is used; nothing is invented.</EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {drafts.map((d) => <DraftItem key={`${d.id}-${d.updated_at}`} d={d} companyId={companyId} contactEmail={contacts.find((c) => c.id === d.contact_id)?.email ?? null} />)}
        </ul>
      )}
    </Card>
  );
}
