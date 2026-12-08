import { z } from "zod";
import { handler, ok } from "@/lib/api";
import { hasRole, HttpError, requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { rescoreCompany } from "@/lib/leads/repo";
import { getSettings } from "@/lib/settings";
import { STAGES } from "@/lib/taxonomy";

const Body = z.object({
  ids: z.array(z.string().uuid()).min(1).max(1000),
  action: z.enum(["stage", "assign", "delete", "do_not_contact", "rescore"]),
  value: z.string().nullable().optional(),
});

export const POST = handler(async (req: Request) => {
  const user = await requireApiUser();
  const b = Body.parse(await req.json());
  const sql = db();
  switch (b.action) {
    case "stage": {
      if (!STAGES.some((s) => s.key === b.value)) throw new HttpError(400, "Unknown stage.");
      const rows = await sql<{ id: string }[]>`update companies set stage = ${b.value!}, updated_at = now() where id = any(${b.ids}::uuid[]) and stage <> ${b.value!} returning id`;
      for (const r of rows) {
        await sql`insert into activities (company_id, user_id, type, notes) values (${r.id}, ${user.id}, 'stage_change', ${`Stage set to ${b.value}`})`;
      }
      return ok({ updated: rows.length });
    }
    case "assign": {
      const assignee = b.value || null;
      if (assignee) {
        const [u] = await sql`select id from users where id = ${assignee} and active`;
        if (!u) throw new HttpError(400, "Unknown team member.");
      }
      const rows = await sql`update companies set assigned_to = ${assignee}, updated_at = now() where id = any(${b.ids}::uuid[]) returning id`;
      return ok({ updated: rows.length });
    }
    case "do_not_contact": {
      const rows = await sql`update companies set do_not_contact = true, updated_at = now() where id = any(${b.ids}::uuid[]) returning id`;
      return ok({ updated: rows.length });
    }
    case "delete": {
      if (!hasRole(user, "manager")) throw new HttpError(403, "Only managers and admins can delete leads.");
      const rows = await sql`delete from companies where id = any(${b.ids}::uuid[]) returning id`;
      return ok({ deleted: rows.length });
    }
    case "rescore": {
      const s = await getSettings();
      for (const id of b.ids) await rescoreCompany(id, s);
      return ok({ updated: b.ids.length });
    }
  }
});
