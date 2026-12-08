import type { ScoringWeights } from "./settings";
import { category, SERVICES, SOUTHERN_ONTARIO_CITIES } from "./taxonomy";

export interface ScoreInput {
  category: string;
  city: string | null;
  province: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  propertiesManaged: number | null;
  propertiesManagedSource: string | null;
  linkedPropertyCount: number;
  contacts: { fullName: string | null; jobTitle: string | null; isDecisionMaker: boolean; email: string | null;
    emailStatus: string; phone: string | null }[];
  /** Activities with documented interest (e.g. "requested information"). */
  documentedInterestCount: number;
}

export interface ScoreFactor {
  key: keyof ScoringWeights;
  label: string;
  points: number;
  max: number;
  reasons: string[];
}

export interface ScoreResult {
  total: number;
  tier: "hot" | "warm" | "cold";
  factors: ScoreFactor[];
  note: string;
}

const scale = (fraction: number, max: number) => Math.round(Math.max(0, Math.min(1, fraction)) * max);

export function tierFor(total: number): ScoreResult["tier"] {
  return total >= 80 ? "hot" : total >= 60 ? "warm" : "cold";
}

export function scoreLead(input: ScoreInput, weights: ScoringWeights, serviceCities: string[]): ScoreResult {
  const cat = category(input.category);
  const factors: ScoreFactor[] = [];

  // 1. Property and industry relevance
  {
    const r = cat?.relevance ?? 0.3;
    factors.push({
      key: "relevance", label: "Property & industry relevance", max: weights.relevance, points: scale(r, weights.relevance),
      reasons: [cat ? `${cat.label}: relevance ${Math.round(r * 100)}% for SmartSpace services.` : "Category not recognised."],
    });
  }

  // 2. Geographic service fit
  {
    const city = input.city?.trim().toLowerCase() ?? "";
    const inService = serviceCities.some((c) => c.toLowerCase() === city);
    const inRegion = SOUTHERN_ONTARIO_CITIES.some((c) => c.toLowerCase() === city);
    let f = 0;
    let reason = "City not found.";
    if (inService) { f = 1; reason = `${input.city} is in the configured service area.`; }
    else if (inRegion || (input.province ?? "").toUpperCase() === "ON") {
      f = 0.4; reason = `${input.city ?? "Location"} is in Ontario but outside the configured service area.`;
    } else if (city) reason = `${input.city} is outside the service region.`;
    factors.push({ key: "geography", label: "Geographic service fit", max: weights.geography, points: scale(f, weights.geography), reasons: [reason] });
  }

  // 3. Decision-maker accessibility (raw out of 10)
  {
    let raw = 0;
    const reasons: string[] = [];
    const dms = input.contacts.filter((c) => c.isDecisionMaker && c.fullName);
    if (dms.length) { raw += 4; reasons.push(`Named decision-maker: ${dms[0].fullName}${dms[0].jobTitle ? ` (${dms[0].jobTitle})` : ""}.`); }
    else reasons.push("No named decision-maker found yet.");
    const dmEmail = dms.find((c) => c.email && c.emailStatus !== "not_found");
    const personalEmail = input.contacts.find((c) => c.email && c.emailStatus !== "not_found");
    if (dmEmail) { raw += 2; reasons.push("Decision-maker email is published or verified."); }
    else if (personalEmail) { raw += 1; reasons.push("A contact email is published."); }
    if (input.phone || input.contacts.some((c) => c.phone)) { raw += 2; reasons.push("Business phone number available."); }
    else reasons.push("No phone number found.");
    if (input.email) { raw += 1; reasons.push("General business email published."); }
    if (input.website) { raw += 1; reasons.push("Website available."); }
    factors.push({ key: "accessibility", label: "Decision-maker accessibility", max: weights.accessibility, points: scale(raw / 10, weights.accessibility), reasons });
  }

  // 4. Documented purchasing or maintenance opportunity (evidence only)
  {
    let raw = 0;
    const reasons: string[] = [];
    if (input.propertiesManaged && input.propertiesManagedSource) {
      const n = input.propertiesManaged;
      raw += n >= 20 ? 6 : n >= 5 ? 4 : 2;
      reasons.push(`Publishes a portfolio of ${n} properties (source recorded).`);
    }
    if (input.linkedPropertyCount >= 2) {
      raw += input.linkedPropertyCount >= 5 ? 3 : 2;
      reasons.push(`${input.linkedPropertyCount} properties linked to this company in the database.`);
    }
    if (input.documentedInterestCount > 0) {
      raw += 4;
      reasons.push("Documented interest or information request in activity history.");
    }
    if (!reasons.length) reasons.push("No documented opportunity yet. Nothing is assumed without evidence.");
    factors.push({ key: "opportunity", label: "Documented opportunity", max: weights.opportunity, points: scale(raw / 10, weights.opportunity), reasons });
  }

  // 5. Potential for multiple services
  {
    const n = cat?.services.length ?? 0;
    const portfolio = !!cat?.portfolio || (input.propertiesManaged ?? 0) >= 5 || input.linkedPropertyCount >= 2;
    const f = (n / SERVICES.length) * 0.7 + (portfolio ? 0.3 : 0);
    const reasons = [`${n} of ${SERVICES.length} SmartSpace services typically fit this property type.`];
    if (portfolio) reasons.push("Manages or is part of a multi-property portfolio.");
    factors.push({ key: "multiService", label: "Multiple-service potential", max: weights.multiService, points: scale(f, weights.multiService), reasons });
  }

  const total = Math.min(100, factors.reduce((s, f) => s + f.points, 0));
  return {
    total,
    tier: tierFor(total),
    factors,
    note: "Scores measure fit with SmartSpace's services, not buying intent.",
  };
}
