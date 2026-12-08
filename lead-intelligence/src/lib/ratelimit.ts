/** Simple in-process spacing of requests per key (e.g. per domain or per API). */
const nextSlot = new Map<string, number>();

export async function waitTurn(key: string, minIntervalMs: number) {
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(key) ?? 0);
  nextSlot.set(key, at + minIntervalMs);
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

/** Fixed-window counter for things like login attempts. */
const windows = new Map<string, { start: number; count: number }>();
export function hit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const w = windows.get(key);
  if (!w || now - w.start > windowMs) {
    windows.set(key, { start: now, count: 1 });
    return true;
  }
  w.count += 1;
  return w.count <= limit;
}
