import { ImportForm } from "@/components/import-form";
import { PageHeader } from "@/components/ui";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Import CSV" };

export default async function ImportPage() {
  const s = await getSettings();
  return (
    <>
      <PageHeader title="Import leads from CSV" description="A free alternative to paid data providers. Rows are de-duplicated against existing leads and checked against the suppression list." />
      <ImportForm cities={s.serviceCities} />
    </>
  );
}
