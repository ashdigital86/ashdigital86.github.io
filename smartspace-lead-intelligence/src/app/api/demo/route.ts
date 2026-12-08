import { handler, ok } from "@/lib/api";
import { HttpError, requireApiUser } from "@/lib/auth";
import { isProduction } from "@/lib/env";
import { removeDemo, seedDemo } from "@/lib/leads/demo";

export const POST = handler(async () => {
  const user = await requireApiUser("admin");
  if (isProduction()) throw new HttpError(403, "Demo data is disabled in production mode.");
  return ok({ created: await seedDemo(user.id) });
});

export const DELETE = handler(async () => {
  await requireApiUser("admin");
  return ok({ removed: await removeDemo() });
});
