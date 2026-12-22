import { z } from "zod";

export const PICK_COUNTS = [8, 12, 20] as const;
export const EXPIRY_DAYS = [3, 7, 14, 30] as const;

/** Stored in users.settings next to other preferences. */
export const readingSettingsSchema = z.object({
  picksPerDay: z.literal(PICK_COUNTS).default(12),
  /** Unread articles older than this are archived; null = keep them. */
  expireUnreadDays: z.literal(EXPIRY_DAYS).nullable().default(null),
});

export type ReadingSettings = z.infer<typeof readingSettingsSchema>;

export interface ReadingOverview extends ReadingSettings {
  /** Archived articles that can be made unread again. */
  archived: number;
  /** Unread articles each expiry option would archive right now. */
  expirable: Record<(typeof EXPIRY_DAYS)[number], number>;
}
