import {
  archiveUnread,
  countArchived,
  countUnreadBefore,
  usersWithExpiry,
} from "@/lib/db/queries/unread-expiry";
import { getUserSettings } from "@/lib/db/queries/account";
import { EXPIRY_DAYS, readingSettingsSchema, type ReadingOverview } from "./settings";

const DAY = 24 * 60 * 60_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

export async function getReadingOverview(userId: string): Promise<ReadingOverview> {
  const [settings, archived, counts] = await Promise.all([
    getUserSettings(userId),
    countArchived(userId),
    countUnreadBefore(userId, EXPIRY_DAYS.map(daysAgo)),
  ]);
  return {
    ...readingSettingsSchema.parse(settings),
    archived,
    expirable: Object.fromEntries(
      EXPIRY_DAYS.map((days, i) => [days, counts[i]]),
    ) as ReadingOverview["expirable"],
  };
}

export function expireUnread(userId: string, days: number) {
  return archiveUnread(userId, daysAgo(days));
}

/** Hourly, for everyone who turned expiry on. */
export async function expireAllUnread() {
  for (const { userId, settings } of await usersWithExpiry()) {
    try {
      const { expireUnreadDays } = readingSettingsSchema.parse(settings);
      if (expireUnreadDays) await expireUnread(userId, expireUnreadDays);
    } catch (error) {
      console.error("[unread-expiry] failed", userId, error);
    }
  }
}
