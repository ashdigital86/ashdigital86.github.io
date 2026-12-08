import { handler, ok } from "@/lib/api";
import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { rescoreCompany } from "@/lib/leads/repo";
import { getSettings, saveSettings, SettingsSchema } from "@/lib/settings";

export const GET = handler(async () => {
  await requireApiUser();
  return ok(await getSettings());
});

export const PUT = handler(async (req: Request) => {
  const user = await requireApiUser("admin");
  const before = await getSettings();
  const next = await saveSettings(SettingsSchema.parse(await req.json()), user.id);
  // Scores depend on weights and service area: recompute when they change.
  if (JSON.stringify(before.scoringWeights) !== JSON.stringify(next.scoringWeights) ||
      JSON.stringify(before.serviceCities) !== JSON.stringify(next.serviceCities)) {
    const ids = await db()<{ id: string }[]>`select id from companies`;
    for (const { id } of ids) await rescoreCompany(id, next);
  }
  return ok(next);
});
