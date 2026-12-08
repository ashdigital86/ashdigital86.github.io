import { z } from "zod";
import { db } from "./db";
import { SOUTHERN_ONTARIO_CITIES } from "./taxonomy";

export const ScoringWeightsSchema = z
  .object({
    relevance: z.number().int().min(0).max(100),
    geography: z.number().int().min(0).max(100),
    accessibility: z.number().int().min(0).max(100),
    opportunity: z.number().int().min(0).max(100),
    multiService: z.number().int().min(0).max(100),
  })
  .refine((w) => w.relevance + w.geography + w.accessibility + w.opportunity + w.multiService === 100, {
    message: "Scoring weights must add up to 100.",
  });
export type ScoringWeights = z.infer<typeof ScoringWeightsSchema>;

export const SettingsSchema = z.object({
  serviceCities: z.array(z.string().min(1)).min(1),
  scoringWeights: ScoringWeightsSchema,
  dailyCallTarget: z.number().int().min(1).max(500),
  crawler: z.object({
    maxPagesPerSite: z.number().int().min(1).max(15),
    perDomainDelayMs: z.number().int().min(1000).max(30000),
  }),
  sender: z.object({
    businessName: z.string(),
    mailingAddress: z.string(),
    email: z.string(),
    phone: z.string(),
    website: z.string(),
    unsubscribeText: z.string(),
  }),
  businessHours: z.object({ start: z.string(), end: z.string() }),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  serviceCities: [...SOUTHERN_ONTARIO_CITIES],
  scoringWeights: { relevance: 25, geography: 20, accessibility: 20, opportunity: 20, multiService: 15 },
  dailyCallTarget: 40,
  crawler: { maxPagesPerSite: 6, perDomainDelayMs: 1500 },
  sender: {
    businessName: "SmartSpace Facility Management",
    // Required by CASL in every commercial electronic message. Left blank until the user enters it.
    mailingAddress: "",
    email: "info@smartspacefm.ca",
    phone: "(519) 654-2325",
    website: "https://smartspacefm.io",
    unsubscribeText:
      "If you would prefer not to hear from us, reply \"unsubscribe\" or email info@smartspacefm.ca and we will remove you within 10 business days.",
  },
  businessHours: { start: "09:00", end: "17:00" },
};

export async function getSettings(): Promise<Settings> {
  const [row] = await db()<{ data: Partial<Settings> }[]>`select data from settings where id = 1`;
  const data = row?.data ?? {};
  return {
    ...DEFAULT_SETTINGS,
    ...data,
    scoringWeights: { ...DEFAULT_SETTINGS.scoringWeights, ...(data.scoringWeights ?? {}) },
    crawler: { ...DEFAULT_SETTINGS.crawler, ...(data.crawler ?? {}) },
    sender: { ...DEFAULT_SETTINGS.sender, ...(data.sender ?? {}) },
    businessHours: { ...DEFAULT_SETTINGS.businessHours, ...(data.businessHours ?? {}) },
  };
}

export async function saveSettings(next: Settings, userId: string) {
  const parsed = SettingsSchema.parse(next);
  await db()`update settings set data = ${db().json(parsed as never)}, updated_at = now(), updated_by = ${userId} where id = 1`;
  return parsed;
}
