import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LeadActions } from "@/components/lead/actions";
import { ActivityCard } from "@/components/lead/activity";
import { ContactsCard } from "@/components/lead/contacts";
import { DraftsCard } from "@/components/lead/drafts";
import { LeadOverview } from "@/components/lead/overview";
import { ScoreCard } from "@/components/lead/score";
import { SourcesCard } from "@/components/lead/sources";
import { Badge } from "@/components/ui";
import { hasRole, requirePageUser } from "@/lib/auth";
import { getLeadDetail } from "@/lib/leads/detail";
import { getSettings } from "@/lib/settings";
import { categoryLabel } from "@/lib/taxonomy";
import { formatToronto } from "@/lib/time";

export const metadata = { title: "Lead" };

const ENRICH: Record<string, string> = {
  pending: "Website not researched yet", queued: "Website research queued", running: "Researching website…",
  done: "Website researched", no_website: "No website on record", blocked_by_robots: "Website blocks automated reading (robots.txt) — research manually",
  failed: "Website could not be reached",
};

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const { id } = await params;
  const d = await getLeadDetail(id, await getSettings());
  if (!d) notFound();
  const c = d.company;

  return (
    <>
      <Link href="/leads" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" /> Lead directory</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{c.name}</h1>
            {c.is_demo && <Badge tone="demo">DEMO — fictional</Badge>}
            {(c.do_not_contact || d.companySuppressed) && <Badge tone="bad">Do not contact</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted">
            {categoryLabel(c.category)} · {c.city ?? "City not found"} · {ENRICH[c.enrichment_status]}
            {c.enriched_at && ` ${formatToronto(c.enriched_at, "date")}`}
            {c.verified_at && ` · Verified by ${c.verified_name ?? "team"} ${formatToronto(c.verified_at, "date")}`}
          </p>
          {c.enrichment_error && <p className="mt-1 text-xs text-bad">{c.enrichment_error}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <LeadActions id={c.id} hasWebsite={!!c.website} enrichment={c.enrichment_status} canDelete={hasRole(user, "manager")} verified={!!c.verified_at} />
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <ContactsCard companyId={c.id} contacts={d.contacts} checks={d.contactChecks} />
          <DraftsCard companyId={c.id} drafts={d.drafts} contacts={d.contacts} />
          <LeadOverview company={c} users={d.users as never} />
        </div>
        <div className="space-y-6">
          <ScoreCard breakdown={c.score_breakdown} score={c.score} tier={c.score_tier} />
          <ActivityCard companyId={c.id} activities={d.activities} contacts={d.contacts} />
          <SourcesCard sources={d.sources} properties={d.properties} />
        </div>
      </div>
    </>
  );
}
