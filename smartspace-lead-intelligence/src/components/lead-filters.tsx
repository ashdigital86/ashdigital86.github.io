"use client";
import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CATEGORIES, SERVICES, STAGES } from "@/lib/taxonomy";
import { Button, Input, Select } from "./ui";

export function LeadFilters({ cities, users }: { cities: string[]; users: { id: string; full_name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(sp.toString());
    if (value) next.set(key, value); else next.delete(key);
    next.delete("page");
    router.push(`${pathname}?${next.toString()}`);
  };
  const active = [...sp.keys()].filter((k) => k !== "page" && k !== "sort").length;

  return (
    <div className="space-y-3">
      <form key={sp.get("q") ?? ""} onSubmit={(e) => { e.preventDefault(); set("q", String(new FormData(e.currentTarget).get("q") ?? "").trim()); }} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted" />
          <Input name="q" defaultValue={sp.get("q") ?? ""} placeholder="Search company, contact, email, property or address" className="pl-9" aria-label="Search leads" />
        </div>
        <Button type="submit" variant="secondary">Search</Button>
      </form>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
        <Select aria-label="City" value={sp.get("city") ?? ""} onChange={(e) => set("city", e.target.value)}>
          <option value="">All cities</option>
          {cities.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
        <Select aria-label="Category" value={sp.get("category") ?? ""} onChange={(e) => set("category", e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </Select>
        <Select aria-label="Service" value={sp.get("service") ?? ""} onChange={(e) => set("service", e.target.value)}>
          <option value="">All services</option>
          {SERVICES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </Select>
        <Select aria-label="Tier" value={sp.get("tier") ?? ""} onChange={(e) => set("tier", e.target.value)}>
          <option value="">All tiers</option>
          <option value="hot">Hot (80+)</option>
          <option value="warm">Warm (60–79)</option>
          <option value="cold">Cold (&lt;60)</option>
        </Select>
        <Select aria-label="Stage" value={sp.get("stage") ?? ""} onChange={(e) => set("stage", e.target.value)}>
          <option value="">All stages</option>
          {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </Select>
        <Select aria-label="Contact data" value={sp.get("hasDecisionMaker") ? "dm" : sp.get("hasEmail") ? "email" : ""}
          onChange={(e) => {
            const next = new URLSearchParams(sp.toString());
            next.delete("hasDecisionMaker"); next.delete("hasEmail"); next.delete("page");
            if (e.target.value === "dm") next.set("hasDecisionMaker", "1");
            if (e.target.value === "email") next.set("hasEmail", "1");
            router.push(`${pathname}?${next.toString()}`);
          }}>
          <option value="">Any contact data</option>
          <option value="dm">Has decision-maker</option>
          <option value="email">Has email</option>
        </Select>
        <Select aria-label="Assigned" value={sp.get("assigned") ?? ""} onChange={(e) => set("assigned", e.target.value)}>
          <option value="">Anyone</option>
          <option value="unassigned">Unassigned</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </Select>
        <Select aria-label="Sort" value={sp.get("sort") ?? "score"} onChange={(e) => set("sort", e.target.value)}>
          <option value="score">Highest score</option>
          <option value="newest">Newest</option>
          <option value="name">Name A–Z</option>
          <option value="city">City</option>
        </Select>
      </div>
      {active > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          {sp.get("job") && <span>Showing results of one search.</span>}
          {sp.get("minScore") && <span>Score ≥ {sp.get("minScore")}.</span>}
          <button onClick={() => router.push(pathname)} className="inline-flex items-center gap-1 text-accent hover:underline"><X className="size-3.5" /> Clear filters</button>
        </div>
      )}
    </div>
  );
}
