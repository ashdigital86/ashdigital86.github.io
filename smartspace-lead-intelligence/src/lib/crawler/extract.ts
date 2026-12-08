import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";
import { emailType, isPlausibleEmail, phoneKey, formatPhone } from "../normalize";
import { TITLE_PATTERN } from "../taxonomy";

export interface ExtractedPerson {
  fullName: string;
  jobTitle: string | null;
  email: string | null;
  phone: string | null;
  linkedinUrl: string | null;
  method: "website_structured_data" | "website_text";
}

export interface ExtractedEmail {
  email: string;
  type: "personal" | "role_based";
  /** The page says the owner does not want unsolicited commercial messages. */
  noUnsolicitedStatement: boolean;
}

export interface PageExtraction {
  url: string;
  title: string;
  emails: ExtractedEmail[];
  phones: string[];
  companyLinkedin: string | null;
  people: ExtractedPerson[];
  portfolio: { count: number; evidence: string } | null;
  links: { url: string; priority: number }[];
}

const NAME_STOPWORDS = new Set(
  ("property management manager services service contact team our about inc ltd limited street avenue road toronto ontario " +
    "canada office building group company corporation read more learn home privacy policy terms facility facilities director " +
    "leasing apartments apartment residence residences suite floor centre center plaza mall hotel the and of for with " +
    "welcome meet staff people leadership board click here view email phone call us info real estate realty condo " +
    "condominium commercial industrial residential portfolio news blog careers login sign up mississauga brampton hamilton " +
    "oakville burlington vaughan markham richmond hill milton kitchener waterloo cambridge etobicoke development developments")
    .split(" "),
);

export function looksLikePersonName(text: string): boolean {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length < 5 || t.length > 40) return false;
  const parts = t.split(" ");
  if (parts.length < 2 || parts.length > 4) return false;
  return parts.every(
    (p) => /^([A-Z][a-zA-Z'’-]+|[A-Z]\.)$/.test(p) && !NAME_STOPWORDS.has(p.toLowerCase().replace(/\.$/, "")),
  );
}

function looksLikeTitle(text: string): boolean {
  const t = text.trim();
  return t.length >= 3 && t.length <= 80 && TITLE_PATTERN.test(t) && !/@|https?:|\d{3}/.test(t);
}

const NO_UNSOLICITED =
  /(do(es)? not|don['’]t)\s+(wish|want|consent)\s+to\s+receive\s+(any\s+)?(unsolicited|commercial)|no\s+(unsolicited|solicitation)|unsolicited\s+(commercial\s+)?(electronic\s+)?(messages|emails?|solicitations?)\s+(are\s+)?(not\s+)?(permitted|accepted|welcome)/i;

const PORTFOLIO =
  /(?:manag\w*|portfolio\s+of|oversee\w*|operat\w*|own\w*)\s+(?:over\s+|more\s+than\s+|approximately\s+|nearly\s+|some\s+)?(\d{1,3}(?:,\d{3})?)\+?\s+(?:residential\s+|commercial\s+|industrial\s+|rental\s+|apartment\s+)?(properties|buildings|communities|sites|condominiums|condominium\s+corporations|condo\s+corporations|residences|shopping\s+centres)\b/i;

const LINK_PRIORITIES: [RegExp, number][] = [
  [/team|leadership|our-people|people|staff|management-team|executive|who-we-are|directory|board/i, 1],
  [/contact/i, 2],
  [/about/i, 3],
  [/properties|portfolio|locations|communities|buildings/i, 4],
];

function cleanEmail(raw: string): string | null {
  const e = decodeURIComponent(raw.replace(/^mailto:/i, "").split("?")[0]).trim().toLowerCase();
  return isPlausibleEmail(e) ? e : null;
}

function walkJsonLd(node: unknown, visit: (o: Record<string, unknown>) => void) {
  if (Array.isArray(node)) node.forEach((n) => walkJsonLd(n, visit));
  else if (node && typeof node === "object") {
    visit(node as Record<string, unknown>);
    for (const v of Object.values(node)) if (v && typeof v === "object") walkJsonLd(v, visit);
  }
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : null);
const types = (o: Record<string, unknown>) => ([] as unknown[]).concat(o["@type"] ?? []).map(String);

function linkedinFrom(v: unknown): string | null {
  const arr = ([] as unknown[]).concat(v ?? []).map(String);
  return arr.find((u) => /linkedin\.com\/(in|company)\//i.test(u)) ?? null;
}

export function extractPage(html: string, pageUrl: string, siteHost: string): PageExtraction {
  const $ = cheerio.load(html);
  $("script:not([type='application/ld+json']), style, noscript, svg").remove();
  // Keep words from neighbouring elements apart ("Contact UsAbout", "info@x.caCall us").
  $("p,div,li,h1,h2,h3,h4,h5,h6,td,th,tr,dt,dd,section,article,header,footer,nav,ul,ol,a,span,button,label,figcaption,address").append(" ");
  $("br").replaceWith(" ");
  const bodyText = $("body").text().replace(/\s+/g, " ");
  const pageForbidsUnsolicited = NO_UNSOLICITED.test(bodyText);

  const emails = new Map<string, ExtractedEmail>();
  const addEmail = (raw: string) => {
    const e = cleanEmail(raw);
    if (e && !emails.has(e)) emails.set(e, { email: e, type: emailType(e), noUnsolicitedStatement: pageForbidsUnsolicited });
  };
  const phones = new Set<string>();
  const addPhone = (raw: string) => {
    if (phoneKey(raw)) phones.add(formatPhone(raw)!);
  };
  const people: ExtractedPerson[] = [];
  let companyLinkedin: string | null = null;

  // 1. Structured data (schema.org JSON-LD)
  $("script[type='application/ld+json']").each((_, el) => {
    let data: unknown;
    try {
      data = JSON.parse($(el).text());
    } catch {
      return;
    }
    walkJsonLd(data, (o) => {
      const t = types(o);
      if (t.includes("Person")) {
        const name = str(o.name);
        if (name && looksLikePersonName(name)) {
          people.push({
            fullName: name,
            jobTitle: str(o.jobTitle),
            email: str(o.email) ? cleanEmail(str(o.email)!) : null,
            phone: str(o.telephone) ? formatPhone(str(o.telephone)) : null,
            linkedinUrl: linkedinFrom(o.sameAs),
            method: "website_structured_data",
          });
        }
      } else if (t.some((x) => /Organization|LocalBusiness|Corporation|RealEstateAgent|Hotel|Hospital/i.test(x))) {
        if (str(o.email)) addEmail(str(o.email)!);
        if (str(o.telephone)) addPhone(str(o.telephone)!);
        companyLinkedin ??= linkedinFrom(o.sameAs);
      }
    });
  });

  // 2. mailto:, tel: and LinkedIn links
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    if (/^mailto:/i.test(href)) addEmail(href);
    else if (/^tel:/i.test(href)) addPhone(href.slice(4));
    else if (/linkedin\.com\/company\//i.test(href)) companyLinkedin ??= href.split("?")[0];
  });

  // 3. Plain-text emails (not de-obfuscated on purpose: "name [at] domain" signals the owner opted out of harvesting)
  for (const m of bodyText.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)) addEmail(m[0]);

  // 4. Plain-text phone numbers next to phone keywords
  for (const m of bodyText.matchAll(/(?:phone|tel|telephone|call|office|main|fax)[:\s.]*((?:\+?1[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-]?[2-9]\d{2}[\s.-]?\d{4})/gi)) {
    if (!/fax/i.test(m[0].slice(0, 4))) addPhone(m[1]);
  }

  // 5. Name/title pairs from page text
  const seen = new Set(people.map((p) => p.fullName.toLowerCase()));
  const found: { fullName: string; title: string | null; el: Element }[] = [];
  const pushPerson = (name: string, title: string | null, el: Element) => {
    const fullName = name.replace(/\s+/g, " ").trim();
    if (seen.has(fullName.toLowerCase())) return;
    seen.add(fullName.toLowerCase());
    found.push({ fullName, title, el });
  };

  $("h1,h2,h3,h4,h5,h6,p,li,strong,b,span,td,dt,dd,div,figcaption").each((_, node) => {
    const el = node as Element;
    const $el = $(el);
    if ($el.children("div,p,ul,ol,table,section,article").length) return;
    const text = $el.text().replace(/\s+/g, " ").trim();
    if (!text || text.length > 120) return;

    // "Jane Smith, Property Manager" | "Jane Smith – Property Manager" | "Jane Smith | Property Manager"
    const inline = text.match(/^(.{5,40}?)\s*(?:,|\||–|—|-|:)\s+(.{3,80})$/);
    if (inline && looksLikePersonName(inline[1]) && looksLikeTitle(inline[2])) {
      pushPerson(inline[1], inline[2], el);
      return;
    }
    // "Property Manager: Jane Smith"
    const reversed = text.match(/^(.{3,60}?):\s+(.{5,40})$/);
    if (reversed && looksLikeTitle(reversed[1]) && looksLikePersonName(reversed[2])) {
      pushPerson(reversed[2], reversed[1], el);
      return;
    }
    // Card layout: <h3>Jane Smith</h3><p>Property Manager</p>
    if (looksLikePersonName(text)) {
      const next = $el.next();
      const nextText = next.text().replace(/\s+/g, " ").trim();
      if (next.length && looksLikeTitle(nextText)) pushPerson(text, nextText, el);
    }
  });

  // Attach an email/phone/LinkedIn only when it sits in the same small "card" as this person and
  // no one else. A link shared with another named person is never attributed to either of them.
  const allNames = people.map((p) => p.fullName.toLowerCase()).concat(found.map((f) => f.fullName.toLowerCase()));
  for (const f of found) {
    let card: cheerio.Cheerio<AnyNode> | null = null;
    let cur: cheerio.Cheerio<AnyNode> = $(f.el);
    for (let i = 0; i < 4; i++) {
      const parent = cur.parent();
      if (!parent.length || parent.is("html") || parent.text().length > 500) break;
      const text = parent.text().replace(/\s+/g, " ").toLowerCase();
      if (allNames.some((n) => n !== f.fullName.toLowerCase() && text.includes(n))) break;
      cur = parent;
      card = parent;
    }
    const scope = card ?? $(f.el);
    const one = (sel: string) => {
      const hrefs = [...new Set(scope.find(sel).map((_, a) => $(a).attr("href") ?? "").get().filter(Boolean))];
      return hrefs.length === 1 ? hrefs[0] : undefined;
    };
    const mail = one("a[href^='mailto:']");
    const tel = one("a[href^='tel:']");
    const li = one("a[href*='linkedin.com/in/']");
    people.push({
      fullName: f.fullName,
      jobTitle: f.title?.replace(/\s+/g, " ").trim() || null,
      email: mail ? cleanEmail(mail) : null,
      phone: tel ? formatPhone(tel.slice(4)) : null,
      linkedinUrl: li ? li.split("?")[0] : null,
      method: "website_text",
    });
  }

  // 6. Portfolio size statements
  // The evidence is the shortest element text containing the statement, so it reads as a sentence.
  let portfolio: PageExtraction["portfolio"] = null;
  $("p,li,h1,h2,h3,h4,h5,h6,td,dd,span,div").each((_, el) => {
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (text.length > 400) return;
    const pm = text.match(PORTFOLIO);
    if (!pm) return;
    const count = Number(pm[1].replace(/,/g, ""));
    if (count < 2 || count >= 10000) return;
    if (!portfolio || text.length < portfolio.evidence.length) portfolio = { count, evidence: text };
  });

  // 7. Internal links worth following
  const links = new Map<string, number>();
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    if (/^(mailto|tel|javascript):/i.test(href)) return;
    let u: URL;
    try {
      u = new URL(href, pageUrl);
    } catch {
      return;
    }
    if (u.hostname.replace(/^www\./, "") !== siteHost) return;
    if (/\.(pdf|jpe?g|png|gif|zip|docx?|xlsx?|mp4)$/i.test(u.pathname)) return;
    if (/login|signin|cart|checkout|wp-admin|account|apply|careers|jobs|privacy|terms/i.test(u.pathname)) return;
    u.hash = "";
    const target = `${u.pathname} ${$(el).text()}`;
    for (const [re, priority] of LINK_PRIORITIES) {
      if (re.test(target)) {
        const key = u.toString();
        links.set(key, Math.min(links.get(key) ?? 99, priority));
        break;
      }
    }
  });

  return {
    url: pageUrl,
    title: $("title").first().text().trim(),
    emails: [...emails.values()],
    phones: [...phones].slice(0, 5),
    companyLinkedin,
    people,
    portfolio,
    links: [...links].map(([url, priority]) => ({ url, priority })).sort((a, b) => a.priority - b.priority),
  };
}
