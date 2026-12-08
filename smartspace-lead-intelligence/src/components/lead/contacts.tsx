"use client";
import { CheckCircle2, CircleX, ExternalLink, Link2, Mail, Phone, Plus, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { Check } from "@/lib/compliance";
import { api } from "../fetcher";
import { Badge, Button, Card, CardHeader, Field, Input, NotFound, Select, Spinner, Textarea } from "../ui";

/* eslint-disable @typescript-eslint/no-explicit-any */

const EMAIL_STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "accent" | "warm" }> = {
  not_found: { label: "No email", tone: "neutral" },
  published_on_website: { label: "Published on website", tone: "accent" },
  provider_reported: { label: "From list / not checked", tone: "warm" },
  verified: { label: "Verified by team", tone: "ok" },
};
const METHOD: Record<string, string> = {
  website_structured_data: "Website (structured data)", website_text: "Website text", website_mailto: "Website email link",
  osm: "OpenStreetMap", manual: "Entered by team", csv_import: "CSV import", demo: "Demo",
};
const BASIS: [string, string][] = [
  ["unknown", "Not recorded"],
  ["implied_conspicuous_publication", "Implied — address conspicuously published"],
  ["implied_existing_business_relationship", "Implied — existing business relationship"],
  ["implied_inquiry", "Implied — they inquired / applied"],
  ["express_consent", "Express consent"],
  ["none", "No consent"],
];

function Checks({ checks }: { checks: Check[] }) {
  return (
    <ul className="space-y-1">
      {checks.map((c) => (
        <li key={c.key} className="flex items-start gap-2 text-xs">
          {c.ok ? <CheckCircle2 className="mt-px size-3.5 shrink-0 text-ok" /> : <CircleX className="mt-px size-3.5 shrink-0 text-bad" />}
          <span className={c.ok ? "text-muted" : ""}>{c.label}{c.detail && <span className="text-muted"> — {c.detail}</span>}</span>
        </li>
      ))}
    </ul>
  );
}

function ContactItem({ c, checks }: { c: any; checks: { email: Check[]; phone: Check[] } }) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [casl, setCasl] = useState(false);
  const [busy, setBusy] = useState(false);
  const status = EMAIL_STATUS[c.email_status] ?? EMAIL_STATUS.not_found;

  async function patch(json: Record<string, unknown>, msg = "Saved") {
    setBusy(true);
    try {
      await api(`/api/contacts/${c.id}`, { method: "PATCH", json });
      toast.success(msg);
      setEdit(false);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("Remove this contact?")) return;
    await api(`/api/contacts/${c.id}`, { method: "DELETE" }).then(() => { toast.success("Contact removed"); router.refresh(); }).catch((e) => toast.error(e.message));
  }

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{c.full_name ?? "Name not found"}</span>
            {c.is_decision_maker && <Badge tone="accent">Decision-maker</Badge>}
            {c.do_not_contact && <Badge tone="bad">Do not contact</Badge>}
            {c.unsubscribed_at && <Badge tone="bad">Unsubscribed</Badge>}
            {c.is_demo && <Badge tone="demo">DEMO</Badge>}
          </div>
          <div className="text-sm text-muted">{c.job_title ?? "Title not found"}</div>
          <div className="mt-2 space-y-1 text-sm">
            <div className="flex flex-wrap items-center gap-2"><Mail className="size-3.5 text-muted" />{c.email ?? <NotFound />}<Badge tone={status.tone}>{status.label}</Badge></div>
            <div className="flex items-center gap-2"><Phone className="size-3.5 text-muted" />{c.phone ?? <NotFound />}</div>
            <div className="flex items-center gap-2"><Link2 className="size-3.5 text-muted" />
              {c.linkedin_url ? <a href={c.linkedin_url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Profile</a> : <NotFound />}
            </div>
          </div>
          <div className="mt-2 text-xs text-muted">
            {METHOD[c.extraction_method] ?? c.extraction_method}
            {c.source_url && /^https?:/.test(c.source_url) && <> · <a href={c.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-accent hover:underline">source <ExternalLink className="size-3" /></a></>}
            {" · collected "}{new Date(c.collected_at).toLocaleDateString("en-CA", { timeZone: "America/Toronto" })}
            {!c.reviewed && c.extraction_method.startsWith("website") && " · needs review"}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" onClick={() => setEdit(!edit)}>Edit</Button>
          <Button variant="secondary" onClick={() => setCasl(!casl)}><ShieldCheck className="size-4" /> CASL</Button>
          {c.email && c.email_status !== "verified" && (
            <Button variant="ghost" disabled={busy} title="Use after the person confirmed the address, e.g. by replying or on a call"
              onClick={() => patch({ emailVerified: true, reviewed: true }, "Email marked as verified")}>Mark email verified</Button>
          )}
          {!c.reviewed && <Button variant="ghost" disabled={busy} onClick={() => patch({ reviewed: true }, "Marked as reviewed")}>Mark reviewed</Button>}
        </div>
      </div>

      {edit && (
        <form className="mt-4 grid gap-3 rounded-lg border border-line bg-surface-2/50 p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            const n = (v: string) => v.trim() || null;
            patch({ fullName: n(f.fullName), jobTitle: n(f.jobTitle), email: n(f.email), phone: n(f.phone), linkedinUrl: n(f.linkedinUrl),
              isDecisionMaker: f.isDecisionMaker === "on", reviewed: true });
          }}>
          <Field label="Full name"><Input name="fullName" defaultValue={c.full_name ?? ""} /></Field>
          <Field label="Job title"><Input name="jobTitle" defaultValue={c.job_title ?? ""} /></Field>
          <Field label="Email"><Input name="email" type="email" defaultValue={c.email ?? ""} /></Field>
          <Field label="Phone"><Input name="phone" defaultValue={c.phone ?? ""} /></Field>
          <Field label="LinkedIn URL" hint="Only a URL the person or company published, or that you opened yourself."><Input name="linkedinUrl" type="url" defaultValue={c.linkedin_url ?? ""} /></Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="isDecisionMaker" defaultChecked={c.is_decision_maker} className="accent-[var(--accent)]" /> Decision-maker</label>
          <div className="flex justify-between gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" className="text-bad" onClick={remove}>Remove contact</Button>
            <Button type="submit" disabled={busy}>{busy && <Spinner />} Save contact</Button>
          </div>
        </form>
      )}

      {casl && (
        <div className="mt-4 grid gap-4 rounded-lg border border-line bg-surface-2/50 p-4 lg:grid-cols-2">
          <form className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              patch({
                caslBasis: f.caslBasis, consentEvidence: f.consentEvidence.trim() || null, consentEvidenceUrl: f.consentEvidenceUrl.trim() || null,
                roleRelevant: f.roleRelevant === "on", noUnsolicitedStatement: f.noUnsolicitedStatement === "on",
              }, "Consent record saved");
            }}>
            <Field label="CASL consent basis">
              <Select name="caslBasis" defaultValue={c.casl_basis}>{BASIS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            </Field>
            <Field label="Evidence URL" hint="For published addresses: the page where it appears."><Input name="consentEvidenceUrl" defaultValue={c.consent_evidence_url ?? ""} /></Field>
            <Field label="Evidence notes"><Textarea name="consentEvidence" rows={2} defaultValue={c.consent_evidence ?? ""} placeholder="e.g. Signed up at trade show, 12 Oct 2026" /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="roleRelevant" defaultChecked={!!c.role_relevant} className="accent-[var(--accent)]" /> Our message is relevant to this person&apos;s business role</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="noUnsolicitedStatement" defaultChecked={c.no_unsolicited_statement} className="accent-[var(--accent)]" /> The page says they don&apos;t want unsolicited messages</label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>Save consent record</Button>
              <Button type="button" variant="ghost" className="text-bad" disabled={busy} onClick={() => patch({ unsubscribed: true }, "Unsubscribe recorded and added to suppression list")}>Record unsubscribe</Button>
              <Button type="button" variant="ghost" className="text-bad" disabled={busy} onClick={() => patch({ doNotContact: !c.do_not_contact }, "Updated")}>{c.do_not_contact ? "Allow contact" : "Do not contact"}</Button>
            </div>
          </form>
          <div className="space-y-4">
            <div><div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">Email checks</div><Checks checks={checks.email} /></div>
            <div><div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">Phone checks</div><Checks checks={checks.phone} /></div>
            <p className="text-xs text-muted">These checks are safeguards, not legal advice. Confirm your approach to CASL with counsel.</p>
          </div>
        </div>
      )}
    </li>
  );
}

export function ContactsCard({ companyId, contacts, checks }: { companyId: string; contacts: any[]; checks: Record<string, { email: Check[]; phone: Check[] }> }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setBusy(true);
    try {
      await api(`/api/leads/${companyId}/contacts`, { method: "POST", json: f });
      toast.success("Contact added");
      form.reset();
      setAdding(false);
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title={`Contacts (${contacts.length})`} description="Only details the organization published, or that your team entered with a source."
        action={<Button variant="secondary" onClick={() => setAdding(!adding)}><Plus className="size-4" /> Add contact</Button>} />
      {adding && (
        <form onSubmit={add} className="grid gap-3 border-b border-line bg-surface-2/50 p-5 sm:grid-cols-2">
          <Field label="Full name"><Input name="fullName" required minLength={2} /></Field>
          <Field label="Job title"><Input name="jobTitle" /></Field>
          <Field label="Email"><Input name="email" type="email" /></Field>
          <Field label="Phone"><Input name="phone" /></Field>
          <Field label="LinkedIn URL"><Input name="linkedinUrl" type="url" /></Field>
          <Field label="Source (URL or note)" hint="Required, e.g. the page where you found them."><Input name="sourceUrl" required minLength={3} /></Field>
          <div className="flex justify-end sm:col-span-2"><Button type="submit" disabled={busy}>{busy && <Spinner />} Save contact</Button></div>
        </form>
      )}
      {contacts.length === 0 ? (
        <p className="p-5 text-sm text-muted">No contacts found yet. Run website research, or add one you found yourself.</p>
      ) : (
        <ul className="divide-y divide-line">{contacts.map((c) => <ContactItem key={c.id} c={c} checks={checks[c.id]} />)}</ul>
      )}
    </Card>
  );
}
