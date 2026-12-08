import { db } from "../db";
import { domainOf, emailType } from "../normalize";
import { rescoreCompany, upsertContact } from "../leads/repo";
import type { Settings } from "../settings";
import { extractPage, type PageExtraction } from "./extract";
import { CrawlBlockedError, politeFetch } from "./fetch";

export interface EnrichSummary {
  status: "done" | "no_website" | "blocked_by_robots" | "failed";
  pages: number;
  contacts: number;
  emails: number;
  message?: string;
}

type Log = (level: "info" | "warn" | "error", message: string) => Promise<void> | void;

/**
 * Reads a company's own public website (robots.txt permitting) and records published contact details.
 * Every stored value keeps the URL of the page it came from.
 */
export async function enrichCompany(companyId: string, settings: Settings, titles: string[] = [], log: Log = () => {}): Promise<EnrichSummary> {
  const sql = db();
  const [co] = await sql<{ id: string; name: string; website: string | null; email: string | null; phone: string | null }[]>`
    select id, name, website, email, phone from companies where id = ${companyId}`;
  if (!co) return { status: "failed", pages: 0, contacts: 0, emails: 0, message: "Company not found" };
  if (!co.website) {
    await sql`update companies set enrichment_status = 'no_website', enriched_at = now() where id = ${companyId}`;
    await rescoreCompany(companyId, settings);
    return { status: "no_website", pages: 0, contacts: 0, emails: 0 };
  }
  await sql`update companies set enrichment_status = 'running', enrichment_error = null where id = ${companyId}`;

  const host = domainOf(co.website)!;
  const pages: PageExtraction[] = [];
  const queue: string[] = [co.website];
  const visited = new Set<string>();
  const priority = new Map<string, number>([[co.website, 0]]);
  let blocked = 0;
  let lastError: string | null = null;

  while (queue.length && pages.length < settings.crawler.maxPagesPerSite) {
    const url = queue.shift()!;
    if (visited.has(url)) continue;
    visited.add(url);
    try {
      const page = await politeFetch(url, settings.crawler.perDomainDelayMs);
      if (!page.html) {
        lastError = `HTTP ${page.status} at ${url}`;
        continue;
      }
      const ex = extractPage(page.html, page.url, host);
      pages.push(ex);
      for (const l of ex.links) {
        priority.set(l.url, Math.min(priority.get(l.url) ?? 9, l.priority));
        if (!visited.has(l.url) && !queue.includes(l.url)) queue.push(l.url);
      }
      // Keep the most promising pages first (team > contact > about > portfolio).
      queue.sort((a, b) => (priority.get(a) ?? 9) - (priority.get(b) ?? 9));
    } catch (err) {
      if (err instanceof CrawlBlockedError) {
        blocked++;
        await log("warn", `${co.name}: ${err.message}`);
      } else {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }
  }

  if (!pages.length) {
    const status = blocked > 0 ? "blocked_by_robots" : "failed";
    await sql`update companies set enrichment_status = ${status}, enrichment_error = ${lastError}, enriched_at = now() where id = ${companyId}`;
    await rescoreCompany(companyId, settings);
    return { status, pages: 0, contacts: 0, emails: 0, message: lastError ?? undefined };
  }

  let contacts = 0;
  let emailCount = 0;
  await sql.begin(async (tx) => {
    const personEmails = new Set<string>();
    for (const page of pages) {
      await tx`insert into sources (company_id, url, kind, note) values (${companyId}, ${page.url}, 'website', ${page.title || null})
        on conflict (company_id, url) do update set fetched_at = now()`;
      for (const p of page.people) {
        const id = await upsertContact(tx, companyId, {
          fullName: p.fullName, jobTitle: p.jobTitle, email: p.email,
          emailStatus: "published_on_website", phone: p.phone, linkedinUrl: p.linkedinUrl,
          sourceUrl: page.url, method: p.method, decisionMakerTitles: titles,
          noUnsolicitedStatement: page.emails.find((e) => e.email === p.email)?.noUnsolicitedStatement,
        });
        if (id) contacts++;
        if (p.email) personEmails.add(p.email);
      }
    }
    // Emails not tied to a named person: role-based ones become the company email; personal ones are stored as unnamed contacts.
    for (const page of pages) {
      for (const e of page.emails) {
        emailCount++;
        if (personEmails.has(e.email)) continue;
        if (e.type === "role_based" || emailType(e.email) === "role_based") {
          await tx`update companies set email = ${e.email}, email_source_url = ${page.url} where id = ${companyId} and email is null`;
        } else {
          const id = await upsertContact(tx, companyId, {
            fullName: null, jobTitle: null, email: e.email, emailStatus: "published_on_website", phone: null,
            linkedinUrl: null, sourceUrl: page.url, method: "website_mailto", noUnsolicitedStatement: e.noUnsolicitedStatement,
          });
          if (id) contacts++;
        }
      }
    }
    const phone = pages.flatMap((p) => p.phones)[0] ?? null;
    const linkedin = pages.map((p) => p.companyLinkedin).find(Boolean) ?? null;
    const portfolio = pages.find((p) => p.portfolio);
    await tx`
      update companies set
        phone = coalesce(phone, ${phone}),
        phone_key = coalesce(phone_key, ${phone ? phone.replace(/\D/g, "").slice(-10) : null}),
        linkedin_url = coalesce(linkedin_url, ${linkedin}),
        properties_managed = coalesce(properties_managed, ${portfolio?.portfolio?.count ?? null}),
        properties_managed_evidence = coalesce(properties_managed_evidence, ${portfolio?.portfolio?.evidence ?? null}),
        properties_managed_source_url = coalesce(properties_managed_source_url, ${portfolio?.url ?? null}),
        enrichment_status = 'done', enrichment_error = null, enriched_at = now(), updated_at = now()
      where id = ${companyId}`;
  });
  await rescoreCompany(companyId, settings);
  return { status: "done", pages: pages.length, contacts, emails: emailCount };
}
