import Link from "next/link";
import { SuppressionManager } from "@/components/suppression";
import { Card, CardHeader, PageHeader, Stat } from "@/components/ui";
import { hasRole, requirePageUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Compliance" };

export default async function CompliancePage() {
  const user = await requirePageUser();
  const sql = db();
  const settings = await getSettings();
  const [stats] = await sql`
    select count(*) filter (where email is not null)::int as with_email,
      count(*) filter (where email is not null and casl_basis in ('unknown','none'))::int as no_basis,
      count(*) filter (where no_unsolicited_statement)::int as statements,
      count(*) filter (where unsubscribed_at is not null or do_not_contact)::int as blocked
    from contacts`;
  const items = await sql`select s.*, u.full_name as created_by_name from suppression s left join users u on u.id = s.created_by order by s.created_at desc limit 500`;
  const senderReady = !!settings.sender.mailingAddress;

  return (
    <>
      <PageHeader title="Compliance" description="Canadian outreach safeguards: CASL consent records for email, an internal do-not-contact list for calls, and source tracking for every contact." />
      {!senderReady && (
        <p className="mb-4 rounded-md border border-bad/30 bg-bad-soft px-3 py-2 text-sm text-bad">
          No mailing address is set for sender identification, so no email draft can be approved. {hasRole(user, "admin") ? <Link href="/settings" className="font-medium underline">Add it in Settings.</Link> : "Ask an administrator to add it in Settings."}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Contacts with email" value={stats.with_email} />
        <Stat label="Email but no consent basis" value={stats.no_basis} sub="Emails to these are blocked" />
        <Stat label="'No unsolicited' statements" value={stats.statements} sub="Detected next to published addresses" />
        <Stat label="Unsubscribed / do not contact" value={stats.blocked} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <SuppressionManager items={items} canRemove={hasRole(user, "manager")} />
        <Card className="h-fit">
          <CardHeader title="How the safeguards work" />
          <div className="space-y-3 p-5 text-sm text-muted">
            <p><b className="text-ink">Email (CASL).</b> An email draft can only be approved for a specific contact with a recorded consent basis and evidence, no unsubscribe or do-not-contact flag, and sender identification plus an unsubscribe mechanism in the message. For addresses published on a website (implied consent by conspicuous publication) a person must confirm the message relates to the contact&apos;s role, and there must be no statement saying they don&apos;t want unsolicited messages.</p>
            <p><b className="text-ink">Phone.</b> Call scripts can be approved only when a business number is on record and the company or contact is not on the do-not-contact list. Business-to-business calls are generally outside the National DNCL rules, but your own do-not-call requests must always be honoured.</p>
            <p><b className="text-ink">Collection.</b> The crawler only reads public pages allowed by robots.txt, identifies itself, rate-limits requests, never logs in, does not decode obfuscated addresses, and stores the page URL and date for every detail.</p>
            <p><b className="text-ink">Sending.</b> The app never sends email by itself. Approved drafts open in your email app, and you log them as sent.</p>
            <p className="text-xs">These are operational safeguards, not legal advice. Review your outreach practices with counsel.</p>
          </div>
        </Card>
      </div>
    </>
  );
}
