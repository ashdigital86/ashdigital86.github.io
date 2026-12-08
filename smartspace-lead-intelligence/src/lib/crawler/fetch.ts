import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { db } from "../db";
import { env, userAgent } from "../env";
import { waitTurn } from "../ratelimit";
import { isAllowed } from "./robots";

const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 15000;

export class CrawlBlockedError extends Error {}

function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v === "::" ||
      v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** Blocks requests to internal networks (URLs come from third-party data). */
async function assertPublicHost(hostname: string) {
  if (env.allowPrivateHosts) return;
  const addrs = isIP(hostname) ? [{ address: hostname }] : await lookup(hostname, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) {
    throw new CrawlBlockedError(`Refusing to fetch private or internal address for ${hostname}`);
  }
}

async function robotsFor(origin: string): Promise<{ body: string; status: number }> {
  const [row] = await db()<{ body: string | null; status: number }[]>`
    select body, status from robots_cache where origin = ${origin} and fetched_at > now() - interval '24 hours'`;
  if (row) return { body: row.body ?? "", status: row.status };
  let status = 0;
  let body = "";
  try {
    await waitTurn(`host:${origin}`, 1000);
    const res = await fetch(`${origin}/robots.txt`, {
      headers: { "User-Agent": userAgent() },
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = res.status;
    if (res.ok) body = (await res.text()).slice(0, 500_000);
  } catch {
    status = 0; // unreachable
  }
  await db()`insert into robots_cache (origin, body, status) values (${origin}, ${body}, ${status})
    on conflict (origin) do update set body = excluded.body, status = excluded.status, fetched_at = now()`;
  return { body, status };
}

export async function robotsAllows(url: URL): Promise<boolean> {
  const { body, status } = await robotsFor(url.origin);
  if (status >= 400 && status < 500) return true; // no robots.txt
  if (status === 0 || status >= 500) return false; // unreachable: assume disallow
  return isAllowed(body, url.pathname + url.search);
}

async function readLimited(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
}

export interface FetchedPage { url: string; html: string; status: number }

/**
 * Fetches an HTML page politely: robots.txt checked for every hop, per-host spacing,
 * size and time limits, no cookies or credentials, public hosts only.
 */
export async function politeFetch(rawUrl: string, delayMs: number): Promise<FetchedPage> {
  let url = new URL(rawUrl);
  for (let hop = 0; hop < 5; hop++) {
    if (!/^https?:$/.test(url.protocol)) throw new CrawlBlockedError(`Unsupported protocol ${url.protocol}`);
    await assertPublicHost(url.hostname);
    if (!(await robotsAllows(url))) throw new CrawlBlockedError(`robots.txt disallows ${url.href}`);
    await waitTurn(`host:${url.origin}`, delayMs);
    const res = await fetch(url, {
      headers: { "User-Agent": userAgent(), Accept: "text/html,application/xhtml+xml" },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok) return { url: url.href, html: "", status: res.status };
    if (!/html|xml/i.test(type)) return { url: url.href, html: "", status: res.status };
    return { url: url.href, html: await readLimited(res), status: res.status };
  }
  throw new Error(`Too many redirects for ${rawUrl}`);
}
