/** Normalization helpers used for de-duplication. */

const COMPANY_SUFFIXES =
  /\b(inc|incorporated|ltd|limited|corp|corporation|co|company|llc|llp|lp|ltee|ltée|the)\b\.?/g;

export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(COMPANY_SUFFIXES, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function personKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z]+/g, " ").trim().replace(/\s+/g, " ");
}

/** Normalizes a URL to https://host/path form, or null if unusable. */
export function normalizeWebsite(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let v = raw.trim().split(/[\s;]+/)[0];
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  try {
    const u = new URL(v);
    if (!u.hostname.includes(".")) return null;
    u.hash = "";
    return u.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** Registrable-ish domain used for de-duplication (strips www.). */
export function domainOf(url: string | null | undefined): string | null {
  const n = normalizeWebsite(url);
  if (!n) return null;
  return new URL(n).hostname.toLowerCase().replace(/^www\./, "");
}

/** North American phone numbers → 10 digits key; null if not plausible. */
export function phoneKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const main = raw.split(/[;,]|\b(?:ext|x)\b/i)[0];
  let d = main.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  if (d.length !== 10) return null;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(d)) return null;
  return d;
}

export function formatPhone(raw: string | null | undefined): string | null {
  const k = phoneKey(raw);
  if (!k) return raw?.trim() || null;
  return `(${k.slice(0, 3)}) ${k.slice(3, 6)}-${k.slice(6)}`;
}

export function addressKey(addr: string | null | undefined): string | null {
  if (!addr) return null;
  const k = addr
    .toLowerCase()
    .replace(/\bstreet\b/g, "st").replace(/\bavenue\b/g, "ave").replace(/\broad\b/g, "rd")
    .replace(/\bboulevard\b/g, "blvd").replace(/\bdrive\b/g, "dr").replace(/\bcrescent\b/g, "cres")
    .replace(/\bcourt\b/g, "ct").replace(/\bparkway\b/g, "pkwy").replace(/\beast\b/g, "e").replace(/\bwest\b/g, "w")
    .replace(/\bnorth\b/g, "n").replace(/\bsouth\b/g, "s")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  return k || null;
}

const ROLE_LOCALPARTS =
  /^(info|contact|hello|admin|office|sales|leasing|rentals|support|service|reception|inquiries|enquiries|general|mail|team|careers|jobs|hr|marketing|media|accounts|billing|management|manager|frontdesk|front\.desk|concierge|security)$/i;

export function emailType(email: string): "role_based" | "personal" {
  return ROLE_LOCALPARTS.test(email.split("@")[0]) ? "role_based" : "personal";
}

export function isPlausibleEmail(email: string): boolean {
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) return false;
  // Exclude asset filenames that regexes pick up, e.g. logo@2x.png
  if (/\.(png|jpe?g|gif|svg|webp|css|js)$/i.test(email)) return false;
  if (/(example\.(com|org)|sentry|wixpress|domain\.com|email\.com)$/i.test(email)) return false;
  return true;
}
