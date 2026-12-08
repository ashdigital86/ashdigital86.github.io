/**
 * Canadian outreach checks (CASL for email, internal do-not-contact for phone).
 * These are operational safeguards, not legal advice.
 */
import type { Settings } from "./settings";

export interface Check { key: string; ok: boolean; label: string; detail?: string }

export interface ContactCompliance {
  email: string | null;
  email_status: string;
  casl_basis: string;
  consent_evidence: string | null;
  consent_evidence_url: string | null;
  role_relevant: boolean | null;
  no_unsolicited_statement: boolean;
  unsubscribed_at: Date | string | null;
  do_not_contact: boolean;
  phone: string | null;
}

export interface SuppressionHits { email: boolean; domain: boolean; phone: boolean; company: boolean }

export function emailChecks(c: ContactCompliance | null, companyDnc: boolean, sup: SuppressionHits, s: Settings): Check[] {
  const checks: Check[] = [];
  checks.push({ key: "contact", ok: !!c, label: "A specific contact is selected" });
  checks.push({ key: "email", ok: !!c?.email && c.email_status !== "not_found", label: "Email address recorded with a source" });
  checks.push({ key: "dnc", ok: !companyDnc && !c?.do_not_contact, label: "Not on the do-not-contact list" });
  checks.push({ key: "unsub", ok: !c?.unsubscribed_at, label: "Has not unsubscribed" });
  checks.push({ key: "suppression", ok: !sup.email && !sup.domain && !sup.company, label: "Not on the suppression list" });
  const basisOk = !!c && !["unknown", "none"].includes(c.casl_basis);
  checks.push({ key: "basis", ok: basisOk, label: "CASL consent basis recorded",
    detail: basisOk ? c!.casl_basis.replace(/_/g, " ") : "Record express or implied consent before emailing." });
  if (c?.casl_basis === "implied_conspicuous_publication") {
    checks.push({ key: "published_url", ok: !!c.consent_evidence_url, label: "Source URL where the address is published" });
    checks.push({ key: "role", ok: c.role_relevant === true, label: "Message is relevant to the person's role (confirmed by a person)" });
    checks.push({ key: "no_statement", ok: !c.no_unsolicited_statement, label: "No 'no unsolicited messages' statement next to the address" });
  } else if (basisOk) {
    checks.push({ key: "evidence", ok: !!(c!.consent_evidence || c!.consent_evidence_url), label: "Consent evidence recorded" });
  }
  checks.push({ key: "sender_id", ok: !!s.sender.businessName && !!s.sender.mailingAddress && !!(s.sender.email || s.sender.phone),
    label: "Sender identification (name, mailing address, contact) set in Settings" });
  checks.push({ key: "unsubscribe", ok: s.sender.unsubscribeText.trim().length > 10, label: "Unsubscribe mechanism text set in Settings" });
  return checks;
}

export function phoneChecks(phone: string | null, c: ContactCompliance | null, companyDnc: boolean, sup: SuppressionHits): Check[] {
  return [
    { key: "phone", ok: !!phone, label: "Business phone number recorded" },
    { key: "dnc", ok: !companyDnc && !c?.do_not_contact, label: "Not on the internal do-not-contact list" },
    { key: "suppression", ok: !sup.phone && !sup.company, label: "Not on the suppression list" },
  ];
}

/** Within configured business hours in America/Toronto, Monday–Friday. */
export function withinBusinessHours(s: Settings, now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  if (["Sat", "Sun"].includes(get("weekday"))) return false;
  const hm = `${get("hour").replace("24", "00")}:${get("minute")}`;
  return hm >= s.businessHours.start && hm < s.businessHours.end;
}

export const EMAIL_KINDS = new Set(["email", "follow_up", "meeting_request", "linkedin"]);
export const allPass = (checks: Check[]) => checks.every((c) => c.ok);
