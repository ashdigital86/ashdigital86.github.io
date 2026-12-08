/** Helpers for America/Toronto, used for follow-ups and business hours. */
export const TZ = "America/Toronto";

function offsetMinutes(utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return (asUtc - utcMs) / 60000;
}

/** "2026-12-09T10:30" interpreted as Toronto wall-clock time → ISO string. */
export function torontoLocalToISO(local: string): string | null {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const first = guess - offsetMinutes(guess) * 60000;
  const second = guess - offsetMinutes(first) * 60000;
  return new Date(second).toISOString();
}

/** ISO/Date → "YYYY-MM-DDTHH:mm" in Toronto, for datetime-local inputs. */
export function toTorontoLocal(d: string | Date | null | undefined): string {
  if (!d) return "";
  const date = new Date(d);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(date);
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

export function formatToronto(d: string | Date | null | undefined, style: "date" | "datetime" = "datetime") {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-CA", style === "date"
    ? { timeZone: TZ, dateStyle: "medium" }
    : { timeZone: TZ, dateStyle: "medium", timeStyle: "short" });
}
