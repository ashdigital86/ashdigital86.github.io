"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "./fetcher";
import { Badge, Button, Card, CardHeader, Field, Input, Select, Spinner } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function TeamManager({ users, meId, isAdmin }: { users: any[]; meId: string; isAdmin: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    try {
      await api("/api/users", { method: "POST", json: Object.fromEntries(new FormData(form)) });
      toast.success("Team member added. Share the password with them securely.");
      form.reset();
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function patch(json: Record<string, unknown>) {
    await api("/api/users", { method: "PATCH", json }).then(() => { toast.success("Updated"); router.refresh(); }).catch((e) => toast.error(e.message));
  }
  return (
    <div className="space-y-6">
      {isAdmin && (
        <Card>
          <CardHeader title="Add a team member" description="Admins manage settings and users. Managers can delete leads and edit the suppression list. Reps work leads." />
          <form onSubmit={add} className="grid gap-3 p-5 sm:grid-cols-5">
            <Field label="Full name"><Input name="fullName" required minLength={2} /></Field>
            <Field label="Email"><Input name="email" type="email" required /></Field>
            <Field label="Temporary password"><Input name="password" type="password" required minLength={10} autoComplete="new-password" /></Field>
            <Field label="Role"><Select name="role" defaultValue="rep"><option value="rep">Sales rep</option><option value="manager">Manager</option><option value="admin">Admin</option></Select></Field>
            <div className="flex items-end"><Button type="submit" disabled={busy} className="w-full">{busy && <Spinner />} Add</Button></div>
          </form>
        </Card>
      )}
      <Card>
        <CardHeader title="Team" />
        <ul className="divide-y divide-line">
          {users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
              <div><div className="font-medium">{u.full_name} {!u.active && <Badge tone="bad">Deactivated</Badge>}</div><div className="text-xs text-muted">{u.email}</div></div>
              {isAdmin && u.id !== meId ? (
                <div className="flex items-center gap-2">
                  <Select className="w-32" value={u.role} onChange={(e) => patch({ id: u.id, role: e.target.value })} aria-label="Role">
                    <option value="rep">Sales rep</option><option value="manager">Manager</option><option value="admin">Admin</option>
                  </Select>
                  <Button variant="ghost" onClick={() => patch({ id: u.id, active: !u.active })}>{u.active ? "Deactivate" : "Reactivate"}</Button>
                </div>
              ) : <Badge className="capitalize">{u.role}</Badge>}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
