"use client";
import { Download, Globe, Mail, Phone, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { LeadRow } from "@/lib/leads/query";
import { categoryLabel, stageLabel, STAGES } from "@/lib/taxonomy";
import { api } from "./fetcher";
import { Badge, Button, Card, EmptyState, NotFound, ScoreBadge, Select, Spinner } from "./ui";

const ENRICH_LABEL: Record<string, { label: string; tone: "neutral" | "ok" | "warm" | "bad" | "accent" }> = {
  pending: { label: "Not researched", tone: "neutral" }, queued: { label: "Queued", tone: "accent" }, running: { label: "Researching", tone: "accent" },
  done: { label: "Researched", tone: "ok" }, no_website: { label: "No website", tone: "neutral" },
  blocked_by_robots: { label: "Blocked by robots.txt", tone: "warm" }, failed: { label: "Site unreachable", tone: "bad" },
};

export function LeadTable({ rows, total, page, pageSize, users, canDelete }: {
  rows: LeadRow[]; total: number; page: number; pageSize: number; users: { id: string; full_name: string }[]; canDelete: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected(allOnPage ? new Set() : new Set(rows.map((r) => r.id)));

  async function bulk(action: string, value?: string | null) {
    if (!selected.size) return;
    if (action === "delete" && !confirm(`Delete ${selected.size} lead(s) and their contacts? This cannot be undone.`)) return;
    setBusy(true);
    try {
      if (action === "enrich") {
        const r = await api<{ queued: number }>("/api/leads/enrich", { method: "POST", json: { companyIds: [...selected] } });
        toast.success(`Website research queued for ${r.queued} lead(s). Track it on the Discover page.`);
      } else {
        await api("/api/leads/bulk", { method: "POST", json: { ids: [...selected], action, value } });
        toast.success("Updated");
      }
      setSelected(new Set());
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const exportUrl = (format: string) => {
    const p = new URLSearchParams(sp.toString());
    p.delete("page");
    p.set("format", format);
    return `/api/export?${p.toString()}`;
  };
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const goto = (n: number) => { const p = new URLSearchParams(sp.toString()); p.set("page", String(n)); router.push(`/leads?${p.toString()}`); };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-sm text-muted">{total.toLocaleString()} lead{total === 1 ? "" : "s"}</span>
        {selected.size > 0 && (
          <>
            <span className="ml-2 text-sm font-medium">{selected.size} selected</span>
            <Button variant="secondary" disabled={busy} onClick={() => bulk("enrich")}>Research websites</Button>
            <Select aria-label="Set stage" className="w-40" value="" disabled={busy} onChange={(e) => e.target.value && bulk("stage", e.target.value)}>
              <option value="">Set stage…</option>
              {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </Select>
            <Select aria-label="Assign" className="w-40" value="" disabled={busy} onChange={(e) => e.target.value && bulk("assign", e.target.value === "none" ? null : e.target.value)}>
              <option value="">Assign to…</option>
              <option value="none">Unassigned</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
            </Select>
            <Button variant="ghost" disabled={busy} onClick={() => bulk("do_not_contact")}>Do not contact</Button>
            {canDelete && <Button variant="ghost" className="text-bad" disabled={busy} onClick={() => bulk("delete")}>Delete</Button>}
            {busy && <Spinner />}
          </>
        )}
        <div className="ml-auto flex gap-2">
          <a href={exportUrl("csv")} className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-2"><Download className="size-4" /> CSV</a>
          <a href={exportUrl("xlsx")} className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-2"><Download className="size-4" /> Excel</a>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No leads match these filters">Try clearing filters, or run a new discovery search.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="w-10 px-4 py-2.5"><input type="checkbox" checked={allOnPage} onChange={toggleAll} aria-label="Select all on page" className="accent-[var(--accent)]" /></th>
                <th className="px-3 py-2.5 font-medium">Company</th>
                <th className="px-3 py-2.5 font-medium">Decision-maker</th>
                <th className="px-3 py-2.5 font-medium">Contact</th>
                <th className="px-3 py-2.5 font-medium">Score</th>
                <th className="px-3 py-2.5 font-medium">Stage</th>
                <th className="px-3 py-2.5 font-medium">Research</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => {
                const enrich = ENRICH_LABEL[r.enrichment_status] ?? ENRICH_LABEL.pending;
                return (
                  <tr key={r.id} className="hover:bg-surface-2/60">
                    <td className="px-4 py-3 align-top"><input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.name}`} className="accent-[var(--accent)]" /></td>
                    <td className="max-w-[300px] px-3 py-3 align-top">
                      <Link href={`/leads/${r.id}`} className="font-medium hover:underline">{r.name}</Link>
                      {r.is_demo && <Badge tone="demo" className="ml-2">DEMO</Badge>}
                      <div className="mt-0.5 text-xs text-muted">
                        {categoryLabel(r.category)} · {r.city ?? "City not found"}
                        {r.property_count > 0 && ` · ${r.property_count} propert${r.property_count === 1 ? "y" : "ies"}`}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top">
                      {r.dm_name ? (
                        <div><div className="flex items-center gap-1.5"><UserRound className="size-3.5 text-muted" />{r.dm_name}</div>
                          <div className="text-xs text-muted">{r.dm_title ?? "Title not found"}</div></div>
                      ) : <NotFound />}
                    </td>
                    <td className="px-3 py-3 align-top text-xs">
                      <div className="flex items-center gap-1.5">{<Phone className="size-3.5 text-muted" />}{r.phone ?? <NotFound />}</div>
                      <div className="mt-1 flex items-center gap-1.5"><Mail className="size-3.5 text-muted" /><span className="max-w-[200px] truncate">{r.dm_email ?? r.email ?? <NotFound />}</span></div>
                      <div className="mt-1 flex items-center gap-1.5"><Globe className="size-3.5 text-muted" />
                        {r.website ? <a href={r.website} target="_blank" rel="noopener noreferrer" className="max-w-[200px] truncate text-accent hover:underline">{r.website.replace(/^https?:\/\/(www\.)?/, "")}</a> : <NotFound />}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top"><ScoreBadge score={r.score} tier={r.score_tier} /></td>
                    <td className="px-3 py-3 align-top">{stageLabel(r.stage)}{r.assigned_name && <div className="text-xs text-muted">{r.assigned_name}</div>}</td>
                    <td className="px-3 py-3 align-top"><Badge tone={enrich.tone}>{enrich.label}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm">
          <span className="text-muted">Page {page} of {pages}</span>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => goto(page - 1)}>Previous</Button>
            <Button variant="secondary" disabled={page >= pages} onClick={() => goto(page + 1)}>Next</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
