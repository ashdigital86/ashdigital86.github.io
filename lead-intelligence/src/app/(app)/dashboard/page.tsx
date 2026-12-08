import { Building2, Radar } from "lucide-react";
import Link from "next/link";
import { HorizontalBars } from "@/components/charts";
import { JobList } from "@/components/job-list";
import { Badge, Card, CardHeader, EmptyState, LinkButton, PageHeader, Stat } from "@/components/ui";
import { requirePageUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { categoryLabel } from "@/lib/taxonomy";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const user = await requirePageUser();
  const { denied } = await searchParams;
  const sql = db();
  const [totals] = await sql`
    select count(*)::int as total,
      count(*) filter (where score_tier = 'hot')::int as hot,
      count(*) filter (where score_tier = 'warm')::int as warm,
      count(*) filter (where score_tier = 'cold')::int as cold,
      count(*) filter (where created_at > now() - interval '7 days')::int as new_week,
      count(*) filter (where enrichment_status = 'done')::int as enriched,
      count(*) filter (where exists (select 1 from contacts x where x.company_id = companies.id and x.is_decision_maker))::int as with_dm,
      count(*) filter (where email is not null or exists (select 1 from contacts x where x.company_id = companies.id and x.email is not null))::int as with_email,
      count(*) filter (where is_demo)::int as demo
    from companies`;
  const byCity = await sql<{ label: string; value: number }[]>`
    select coalesce(city, 'Unknown') as label, count(*)::int as value from companies group by 1 order by 2 desc limit 14`;
  const byCategory = await sql<{ category: string; value: number }[]>`
    select category, count(*)::int as value from companies group by 1 order by 2 desc`;
  const followUps = await sql`
    select id, name, next_follow_up_at from companies where next_follow_up_at is not null and next_follow_up_at < now() + interval '2 days'
      and stage not in ('won','lost') and (assigned_to = ${user.id} or assigned_to is null) order by next_follow_up_at limit 8`;
  const topLeads = await sql`
    select id, name, city, score, score_tier from companies where score is not null and stage in ('new_lead','researching','qualified')
      and not do_not_contact order by score desc limit 8`;

  return (
    <>
      <PageHeader
        title={`Welcome, ${user.fullName.split(" ")[0]}`}
        description="Prospects discovered from public sources, enriched from organizations' own websites, and scored for fit with SmartSpace services."
        actions={<LinkButton href="/discover" variant="primary"><Radar className="size-4" /> Discover leads</LinkButton>}
      />
      {denied && <p className="mb-4 rounded-md bg-warm-soft px-3 py-2 text-sm text-warm">Your role does not have access to that page.</p>}
      {totals.demo > 0 && (
        <p className="mb-4 rounded-md border border-warm/40 bg-warm-soft px-3 py-2 text-sm text-warm">
          {totals.demo} demo record(s) are loaded. They are fictional and labelled [DEMO]. Remove them in Settings.
        </p>
      )}

      {totals.total === 0 ? (
        <Card>
          <EmptyState icon={<Building2 className="size-6" />} title="No leads yet"
            action={<div className="flex gap-2"><LinkButton href="/discover" variant="primary">Run a discovery search</LinkButton><LinkButton href="/import">Import a CSV</LinkButton></div>}>
            Start by searching a city for property managers, condominiums, warehouses or other property types. Results come from OpenStreetMap and each organization&apos;s public website.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Total leads" value={totals.total} sub={`${totals.new_week} added this week`} />
            <Stat label="Hot / Warm / Cold" value={<span><span className="text-hot">{totals.hot}</span> / <span className="text-warm">{totals.warm}</span> / <span className="text-cold">{totals.cold}</span></span>} sub="Fit score, not buying intent" />
            <Stat label="With decision-maker" value={totals.with_dm} sub={`${totals.enriched} websites researched`} />
            <Stat label="With published email" value={totals.with_email} sub="Check CASL basis before emailing" />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Leads by city" />
              <div className="p-4"><HorizontalBars data={byCity} /></div>
            </Card>
            <Card>
              <CardHeader title="Leads by category" />
              <div className="p-4"><HorizontalBars data={byCategory.map((c) => ({ label: categoryLabel(c.category), value: c.value }))} /></div>
            </Card>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Top uncontacted leads" action={<Link href="/leads?sort=score" className="text-sm text-accent hover:underline">View all</Link>} />
              <ul className="divide-y divide-line">
                {topLeads.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <Link href={`/leads/${l.id}`} className="truncate font-medium hover:underline">{l.name}</Link>
                    <span className="flex shrink-0 items-center gap-2 text-sm text-muted">{l.city}<Badge tone={l.score_tier === "hot" ? "hot" : l.score_tier === "warm" ? "warm" : "cold"}>{l.score}</Badge></span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Follow-ups due" description="Next 48 hours, Toronto time" />
              {followUps.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-muted">No follow-ups due.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {followUps.map((f) => (
                    <li key={f.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                      <Link href={`/leads/${f.id}`} className="truncate font-medium hover:underline">{f.name}</Link>
                      <span className="shrink-0 text-sm text-muted">
                        {new Date(f.next_follow_up_at).toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}

      <div className="mt-6">
        <JobList compact />
      </div>
    </>
  );
}
