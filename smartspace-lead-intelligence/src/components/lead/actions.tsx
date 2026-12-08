"use client";
import { BadgeCheck, Globe, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "../fetcher";
import { Button, Spinner } from "../ui";

export function LeadActions({ id, hasWebsite, enrichment, canDelete, verified }: { id: string; hasWebsite: boolean; enrichment: string; canDelete: boolean; verified: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(key);
    try { await fn(); toast.success(msg); router.refresh(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const researching = enrichment === "queued" || enrichment === "running";
  return (
    <>
      {hasWebsite && (
        <Button variant="secondary" disabled={!!busy || researching}
          onClick={() => run("enrich", () => api("/api/leads/enrich", { method: "POST", json: { companyIds: [id] } }), "Website research queued. Refresh in a minute to see results.")}>
          {busy === "enrich" || researching ? <Spinner /> : <Globe className="size-4" />} {researching ? "Researching…" : enrichment === "done" ? "Research website again" : "Research website"}
        </Button>
      )}
      {!verified && (
        <Button variant="secondary" disabled={!!busy} title="Confirm you checked this lead's details against its sources"
          onClick={() => run("verify", () => api(`/api/leads/${id}`, { method: "PATCH", json: { markVerified: true } }), "Marked as verified today")}>
          <BadgeCheck className="size-4" /> Mark verified
        </Button>
      )}
      {canDelete && (
        <Button variant="ghost" className="text-bad" disabled={!!busy}
          onClick={() => confirm("Delete this lead and its contacts? This cannot be undone.") &&
            run("delete", async () => { await api(`/api/leads/${id}`, { method: "DELETE" }); router.push("/leads"); }, "Lead deleted")}>
          <Trash2 className="size-4" /> Delete
        </Button>
      )}
    </>
  );
}
