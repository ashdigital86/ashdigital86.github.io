import { Plus } from "lucide-react";
import { LeadFilters } from "@/components/lead-filters";
import { LeadTable } from "@/components/lead-table";
import { LinkButton, PageHeader } from "@/components/ui";
import { hasRole, requirePageUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { listLeads, parseFilters } from "@/lib/leads/query";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Lead directory" };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePageUser();
  const filters = parseFilters(await searchParams);
  const [{ rows, total, page, pageSize }, settings, users, cityRows] = await Promise.all([
    listLeads(filters),
    getSettings(),
    db()<{ id: string; full_name: string }[]>`select id, full_name from users where active order by full_name`,
    db()<{ city: string }[]>`select distinct city from companies where city is not null order by city`,
  ]);
  const cities = [...new Set([...settings.serviceCities, ...cityRows.map((c) => c.city)])].sort();
  return (
    <>
      <PageHeader title="Lead directory" description="Every lead keeps its sources. Missing details show as “Not found” — nothing is guessed."
        actions={<LinkButton href="/leads/new"><Plus className="size-4" /> Add lead</LinkButton>} />
      <div className="space-y-4">
        <LeadFilters cities={cities} users={users} />
        <LeadTable rows={rows} total={total} page={page} pageSize={pageSize} users={users} canDelete={hasRole(user, "manager")} />
      </div>
    </>
  );
}
