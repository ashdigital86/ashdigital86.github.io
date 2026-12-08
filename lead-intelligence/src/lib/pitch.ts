/**
 * Template-based drafts (free, no AI). Only uses facts stored on the lead.
 * Everything produced here is saved with status "draft" and must be approved by a person.
 */
import type { Settings } from "./settings";
import { category, serviceLabel } from "./taxonomy";

export interface PitchInput {
  companyName: string;
  category: string;
  city: string | null;
  propertiesManaged: number | null;
  services: string[];
  contact: { fullName: string | null; jobTitle: string | null } | null;
  repName: string;
}

export interface Draft { kind: string; subject?: string; body: string }

const firstName = (n: string | null | undefined) => (n ? n.trim().split(/\s+/)[0] : null);

export function recommendedServices(categoryKey: string, selected: string[] = []) {
  const fit = category(categoryKey)?.services ?? [];
  const ordered = [...selected.filter((s) => fit.includes(s as never)), ...fit.filter((s) => !selected.includes(s))];
  return { first: ordered[0] ?? "janitorial", crossSell: ordered.slice(1, 4) };
}

export function buildDrafts(p: PitchInput, s: Settings): Draft[] {
  const cat = category(p.category);
  const { first, crossSell } = recommendedServices(p.category, p.services);
  const firstSvc = serviceLabel(first).toLowerCase();
  const cross = crossSell.map((k) => serviceLabel(k).toLowerCase());
  const hi = firstName(p.contact?.fullName) ? `Hi ${firstName(p.contact?.fullName)},` : "Hello,";
  const where = p.city ? ` in ${p.city}` : "";
  const portfolio = p.propertiesManaged ? ` across the ${p.propertiesManaged} properties you manage` : "";
  const typeText = cat ? cat.label.toLowerCase() : "property";
  const sender = s.sender;
  const signature = [
    p.repName,
    sender.businessName,
    sender.phone,
    sender.email,
    sender.website,
    sender.mailingAddress || "[Mailing address required before sending — add it in Settings]",
  ].join("\n");

  const pitch =
    `${sender.businessName} provides ${firstSvc}${where}, and can add ${cross.join(", ")} later — ` +
    `one team and one number for the whole building. For ${p.companyName}, a ${typeText}, ` +
    `we would start with ${firstSvc}${portfolio} and expand only if it is useful.`;

  return [
    { kind: "pitch", body: pitch },
    {
      kind: "subject_lines",
      body: [
        `${serviceLabel(first)} for ${p.companyName}`,
        `Question about facility services${where}`,
        `One contact for ${firstSvc} and more`,
      ].join("\n"),
    },
    {
      kind: "email",
      subject: `${serviceLabel(first)} for ${p.companyName}`,
      body:
        `${hi}\n\n` +
        `I'm ${p.repName} with ${sender.businessName}. We work with ${typeText === "property" ? "properties" : `${typeText}s`}${where} on ` +
        `${firstSvc}, and clients can add ${cross.slice(0, 2).join(" or ")} through the same team when it suits them.\n\n` +
        `I'd like to learn how ${p.companyName} currently handles ${firstSvc}${portfolio}, and whether a single point of contact would help.\n\n` +
        `Would you be open to a 15-minute call next week?\n\n` +
        `Thank you,\n${signature}\n\n${sender.unsubscribeText}`,
    },
    {
      kind: "call_opening",
      body:
        `Hi${firstName(p.contact?.fullName) ? ` ${firstName(p.contact?.fullName)}` : ""}, this is ${p.repName} from ${sender.businessName}. ` +
        `I'll be brief. We provide ${firstSvc}${where}, with ${cross.slice(0, 2).join(" and ")} available from the same team. ` +
        `I'm calling to ask how ${p.companyName} handles ${firstSvc} today — is now a bad time for two minutes?`,
    },
    {
      kind: "gatekeeper",
      body:
        `Hi, this is ${p.repName} from ${sender.businessName}. I'm hoping to reach the person responsible for ` +
        `${firstSvc} and building services at ${p.companyName}${p.contact?.fullName ? ` — is that ${p.contact.fullName}` : ""}? ` +
        `If they're not available, what's the best way to send them a short note?`,
    },
    {
      kind: "voicemail",
      body:
        `Hi${firstName(p.contact?.fullName) ? ` ${firstName(p.contact?.fullName)}` : ""}, it's ${p.repName} from ${sender.businessName}. ` +
        `I'm calling about ${firstSvc} for ${p.companyName}. You can reach me at ${sender.phone}. Again, ${sender.phone}. Thank you.`,
    },
    {
      kind: "follow_up",
      subject: `Following up — ${serviceLabel(first)}`,
      body:
        `${hi}\n\nI'm following up on my earlier note about ${firstSvc} for ${p.companyName}. ` +
        `If it's not a priority right now, I'm happy to check back later — just let me know a better time.\n\n` +
        `Thank you,\n${signature}\n\n${sender.unsubscribeText}`,
    },
    {
      kind: "discovery_questions",
      body: [
        `How is ${firstSvc} handled today — in-house staff or a contractor?`,
        "When does the current service agreement come up for renewal?",
        "What would you change about the current service if you could?",
        `Who else is involved in decisions about ${firstSvc} and building services?`,
        `Are ${cross.slice(0, 2).join(" or ")} handled by separate vendors today?`,
      ].join("\n"),
    },
    {
      kind: "objections",
      body: [
        `"We already have a provider." — Understood. Many clients start with one service while keeping their current vendors. Would it help to compare when your agreement renews?`,
        `"Send me information." — Happy to. So I send something relevant, which matters most to you: ${firstSvc}, ${cross[0] ?? "security"}, or something else?`,
        `"No budget right now." — That's fair. When do you usually plan next year's facility budget? I can follow up then.`,
        `"Not interested." — Thank you for letting me know. Would you like me to remove you from our list?`,
      ].join("\n"),
    },
    {
      kind: "meeting_request",
      subject: `15 minutes on ${firstSvc} for ${p.companyName}?`,
      body:
        `${hi}\n\nWould you have 15 minutes next week to talk about ${firstSvc}${portfolio}? ` +
        `I can work around your schedule (Eastern Time).\n\nThank you,\n${signature}\n\n${sender.unsubscribeText}`,
    },
  ];
}
