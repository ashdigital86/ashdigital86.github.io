import { NewLeadForm } from "@/components/new-lead-form";
import { PageHeader } from "@/components/ui";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Add lead" };

export default async function NewLeadPage() {
  const s = await getSettings();
  return (
    <>
      <PageHeader title="Add a lead" description="For a prospect you found yourself. Duplicates are detected by website, phone and name." />
      <NewLeadForm cities={s.serviceCities} />
    </>
  );
}
