import { DiscoverForm } from "@/components/discover-form";
import { PageHeader } from "@/components/ui";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Discover leads" };

export default async function DiscoverPage() {
  const settings = await getSettings();
  return (
    <>
      <PageHeader title="Discover leads" description="Choose cities, property types and how many new leads you need. The search runs in the background; you can leave this page." />
      <DiscoverForm cities={settings.serviceCities} />
    </>
  );
}
