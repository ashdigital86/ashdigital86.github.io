import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { importCsv } from "@/lib/leads/import";
import { category } from "@/lib/taxonomy";

export const POST = handler(async (req: Request) => {
  const user = await requireApiUser();
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose a CSV file to import.");
  if (file.size > 5 * 1024 * 1024) throw new HttpError(400, "CSV files are limited to 5 MB.");
  const defaultCategory = String(form.get("defaultCategory") ?? "property_management");
  if (!category(defaultCategory)) throw new HttpError(400, "Unknown default category.");
  const defaultCity = String(form.get("defaultCity") ?? "") || undefined;
  const sourceNote = String(form.get("sourceNote") ?? "") || file.name;
  const result = await importCsv(await file.text(), { defaultCategory, defaultCity, userId: user.id, sourceNote });
  return ok(result);
});
