import type { ScoreResult } from "@/lib/scoring";
import { Card, CardHeader, ScoreBadge } from "../ui";

export function ScoreCard({ breakdown, score, tier }: { breakdown: ScoreResult | null; score: number | null; tier: string | null }) {
  return (
    <Card>
      <CardHeader title="Qualification score" description="Fit with SmartSpace services — not buying intent." action={<ScoreBadge score={score} tier={tier} />} />
      {!breakdown ? (
        <p className="p-5 text-sm text-muted">Not scored yet.</p>
      ) : (
        <ul className="space-y-4 p-5">
          {breakdown.factors.map((f) => (
            <li key={f.key}>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium">{f.label}</span>
                <span className="tabular-nums text-muted">{f.points} / {f.max}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full rounded-full bg-accent" style={{ width: `${f.max ? (f.points / f.max) * 100 : 0}%` }} />
              </div>
              <ul className="mt-1.5 space-y-0.5 text-xs text-muted">{f.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
