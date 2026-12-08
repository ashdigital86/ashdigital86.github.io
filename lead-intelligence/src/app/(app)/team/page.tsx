import { TeamManager } from "@/components/team";
import { PageHeader } from "@/components/ui";
import { hasRole, requirePageUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "Team" };

export default async function TeamPage() {
  const me = await requirePageUser("manager");
  const users = await db()`select id, email, full_name, role, active from users order by active desc, full_name`;
  return (
    <>
      <PageHeader title="Team" description="Accounts and roles." />
      <TeamManager users={users} meId={me.id} isAdmin={hasRole(me, "admin")} />
    </>
  );
}
