import { ExternalLink } from "lucide-react";
import { formatToronto } from "@/lib/time";
import { Badge, Card, CardHeader } from "../ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function SourcesCard({ sources, properties }: { sources: any[]; properties: any[] }) {
  const isUrl = (u: string) => /^https?:\/\//.test(u);
  return (
    <>
      {properties.length > 0 && (
        <Card>
          <CardHeader title={`Properties (${properties.length})`} />
          <ul className="divide-y divide-line">
            {properties.map((p) => (
              <li key={p.id} className="px-5 py-2.5 text-sm">
                <div className="font-medium">{p.name ?? "Unnamed property"}</div>
                <div className="text-xs text-muted">
                  {[p.address, p.city].filter(Boolean).join(", ") || "Address not found"}
                  {p.source_url && isUrl(p.source_url) && <> · <a href={p.source_url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">source</a></>}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        <CardHeader title="Research sources" description="Where each fact came from, with the date it was collected." />
        {sources.length === 0 ? <p className="p-5 text-sm text-muted">No sources recorded.</p> : (
          <ul className="divide-y divide-line">
            {sources.map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-3 px-5 py-2.5 text-sm">
                <div className="min-w-0">
                  {isUrl(s.url) ? (
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 truncate text-accent hover:underline">
                      <span className="truncate">{s.url.replace(/^https?:\/\//, "")}</span><ExternalLink className="size-3 shrink-0" />
                    </a>
                  ) : <span className="truncate">{s.url}</span>}
                  {s.note && <div className="truncate text-xs text-muted">{s.note}</div>}
                </div>
                <div className="shrink-0 text-right">
                  <Badge>{s.kind === "osm" ? "OpenStreetMap" : s.kind}</Badge>
                  <div className="mt-0.5 text-xs text-muted">{formatToronto(s.fetched_at, "date")}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
