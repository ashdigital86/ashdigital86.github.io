/** Shared vocabularies: cities, lead categories, SmartSpace services, decision-maker titles. */

export const SOUTHERN_ONTARIO_CITIES = [
  "Toronto", "Etobicoke", "Mississauga", "Brampton", "Oakville", "Burlington", "Hamilton",
  "Vaughan", "Markham", "Richmond Hill", "Milton", "Kitchener", "Waterloo", "Cambridge",
] as const;

export const SERVICES = [
  { key: "janitorial", label: "Janitorial & day porter" },
  { key: "superintendent", label: "Superintendent services" },
  { key: "landscaping", label: "Landscaping" },
  { key: "pest_control", label: "Pest control" },
  { key: "concierge_security", label: "Concierge & security" },
  { key: "ai_security_drones", label: "AI security monitoring & drone patrols" },
  { key: "drone_exterior_cleaning", label: "Drone exterior cleaning" },
] as const;
export type ServiceKey = (typeof SERVICES)[number]["key"];
export const serviceLabel = (k: string) => SERVICES.find((s) => s.key === k)?.label ?? k;

export type CategoryKey =
  | "property_management" | "condo_management" | "apartment_building" | "office_building"
  | "industrial_warehouse" | "shopping_centre" | "hotel" | "retirement_residence"
  | "healthcare_facility" | "commercial_real_estate";

export interface CategoryDef {
  key: CategoryKey;
  label: string;
  /** 0–1 relevance to SmartSpace's offer, used by scoring. */
  relevance: number;
  /** Services that typically fit, in recommended order (first = lead service). */
  services: ServiceKey[];
  /** Whether this category manages multiple buildings by nature. */
  portfolio: boolean;
}

export const CATEGORIES: CategoryDef[] = [
  { key: "property_management", label: "Property management company", relevance: 1, portfolio: true,
    services: ["janitorial", "superintendent", "landscaping", "pest_control", "concierge_security", "ai_security_drones", "drone_exterior_cleaning"] },
  { key: "condo_management", label: "Condominium management company", relevance: 1, portfolio: true,
    services: ["concierge_security", "janitorial", "superintendent", "landscaping", "pest_control", "drone_exterior_cleaning", "ai_security_drones"] },
  { key: "commercial_real_estate", label: "Commercial real estate company", relevance: 0.9, portfolio: true,
    services: ["janitorial", "concierge_security", "landscaping", "ai_security_drones", "drone_exterior_cleaning", "pest_control"] },
  { key: "apartment_building", label: "Residential apartment building", relevance: 0.85, portfolio: false,
    services: ["superintendent", "janitorial", "pest_control", "landscaping", "concierge_security", "drone_exterior_cleaning"] },
  { key: "office_building", label: "Commercial office building", relevance: 0.9, portfolio: false,
    services: ["janitorial", "concierge_security", "drone_exterior_cleaning", "landscaping", "pest_control"] },
  { key: "industrial_warehouse", label: "Industrial facility / warehouse", relevance: 0.8, portfolio: false,
    services: ["ai_security_drones", "janitorial", "landscaping", "pest_control"] },
  { key: "shopping_centre", label: "Shopping centre", relevance: 0.85, portfolio: false,
    services: ["janitorial", "concierge_security", "ai_security_drones", "landscaping", "pest_control", "drone_exterior_cleaning"] },
  { key: "hotel", label: "Hotel", relevance: 0.7, portfolio: false,
    services: ["drone_exterior_cleaning", "landscaping", "pest_control", "concierge_security"] },
  { key: "retirement_residence", label: "Retirement residence", relevance: 0.75, portfolio: false,
    services: ["janitorial", "pest_control", "landscaping", "concierge_security"] },
  { key: "healthcare_facility", label: "Healthcare facility", relevance: 0.6, portfolio: false,
    services: ["janitorial", "pest_control", "landscaping", "concierge_security"] },
];
export const category = (k: string) => CATEGORIES.find((c) => c.key === k);
export const categoryLabel = (k: string) => category(k)?.label ?? k;

/** Titles we treat as decision-makers for facility services. */
export const DECISION_MAKER_TITLES = [
  "Property Manager", "Facility Manager", "Facilities Manager", "Building Manager", "Condominium Manager",
  "Condo Manager", "Operations Director", "Director of Operations", "VP Operations", "Procurement Manager",
  "Purchasing Manager", "Owner", "President", "General Manager", "Portfolio Manager", "Asset Manager",
  "Regional Manager", "Director of Property Management", "Chief Operating Officer",
];

const DM_PATTERN = new RegExp(
  [
    "property\\s+manager", "facilit(?:y|ies)\\s+(?:manager|director|coordinator)", "building\\s+manager",
    "condo(?:minium)?\\s+manager", "director\\s+of\\s+(?:operations|property|facilities|procurement|purchasing)",
    "operations\\s+(?:director|manager)", "v\\.?p\\.?\\s+(?:of\\s+)?operations", "vice[-\\s]president",
    "procurement\\s+(?:manager|director|lead)", "purchasing\\s+(?:manager|director)", "\\bowner\\b", "\\bpresident\\b",
    "general\\s+manager", "portfolio\\s+manager", "asset\\s+manager", "regional\\s+manager",
    "chief\\s+operating\\s+officer", "\\bcoo\\b", "\\bceo\\b", "managing\\s+director", "\\bprincipal\\b", "\\bfounder\\b",
  ].join("|"),
  "i",
);
export function isDecisionMakerTitle(title: string | null | undefined) {
  return !!title && DM_PATTERN.test(title);
}

/** Any role title, used to recognise "Name — Title" pairs on team pages. */
export const TITLE_PATTERN =
  /\b(manager|director|president|owner|founder|principal|officer|coordinator|supervisor|administrator|superintendent|partner|chief|vp|v\.p\.|head of|lead|executive|ceo|coo|cfo)\b/i;

export const STAGES = [
  { key: "new_lead", label: "New Lead" },
  { key: "researching", label: "Researching" },
  { key: "qualified", label: "Qualified" },
  { key: "contacted", label: "Contacted" },
  { key: "follow_up", label: "Follow-up" },
  { key: "interested", label: "Interested" },
  { key: "meeting_booked", label: "Meeting Booked" },
  { key: "proposal_sent", label: "Proposal Sent" },
  { key: "negotiation", label: "Negotiation" },
  { key: "won", label: "Won" },
  { key: "lost", label: "Lost" },
] as const;
export const stageLabel = (k: string) => STAGES.find((s) => s.key === k)?.label ?? k;
