import { Shell } from "@/components/shell";
import { requirePageUser } from "@/lib/auth";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  return <Shell user={{ fullName: user.fullName, role: user.role }} mode={env.appMode}>{children}</Shell>;
}
