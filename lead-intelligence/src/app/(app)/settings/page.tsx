import { SettingsForm } from "@/components/settings-form";
import { PageHeader } from "@/components/ui";
import { requirePageUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isProduction } from "@/lib/env";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requirePageUser("admin");
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int as n from companies where is_demo`;
  return (
    <>
      <PageHeader title="Settings" description="Service area, scoring, sender identity and research limits." />
      <SettingsForm initial={await getSettings()} devMode={!isProduction()} demoCount={n} />
    </>
  );
}
