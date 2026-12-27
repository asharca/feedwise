import { and, eq, gte, inArray, isNull, lt, lte, notExists, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  emailDigestLogs,
  emailSubscriptions,
  emailSubscriptionTags,
  emailSubscriptionFeeds,
  users,
  subscriptions,
  tags,
} from "@/lib/db/schema";
import { encryptSecret, decryptIfEncrypted } from "@/lib/crypto/secrets";
import { weeklyCutoff, WEEK_MS } from "@/lib/digest/weekly";

const weeklySchedule = { frequency: "weekly", sendTime: "08:00", cronExpression: null } as const;

export interface SubscriptionSettings {
  enabled: boolean;
  selectedTags: string[];
  selectedFeeds: string[];
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpUser?: string | null;
  hasSmtpPass?: boolean;
  smtpFrom?: string | null;
  emailProvider?: string | null;
  hasEmailApiKey?: boolean;
  autoSaveOnClick?: boolean;
  markReadOnClick?: boolean;
}

type SubscriptionPatch = Partial<Omit<SubscriptionSettings, "hasSmtpPass" | "hasEmailApiKey">> & {
  smtpPass?: string;
  emailApiKey?: string;
};

export interface SMTPConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

export async function getUserSubscription(userId: string) {
  const [sub] = await db
    .select()
    .from(emailSubscriptions)
    .where(eq(emailSubscriptions.userId, userId));
  return sub ?? null;
}

export async function getSubscriptionSettings(
  userId: string,
): Promise<SubscriptionSettings | null> {
  const sub = await getUserSubscription(userId);
  if (!sub) return null;

  const tagRows = await db
    .select({ tagId: emailSubscriptionTags.tagId })
    .from(emailSubscriptionTags)
    .where(eq(emailSubscriptionTags.subscriptionId, sub.id));

  const feedRows = await db
    .select({ feedId: emailSubscriptionFeeds.feedId })
    .from(emailSubscriptionFeeds)
    .where(eq(emailSubscriptionFeeds.subscriptionId, sub.id));

  return {
    enabled: sub.enabled,
    selectedTags: tagRows.map((r) => r.tagId),
    selectedFeeds: feedRows.map((r) => r.feedId),
    smtpHost: sub.smtpHost,
    smtpPort: sub.smtpPort,
    smtpUser: sub.smtpUser,
    hasSmtpPass: Boolean(sub.smtpPass),
    smtpFrom: sub.smtpFrom,
    emailProvider: sub.emailProvider,
    hasEmailApiKey: Boolean(sub.emailApiKey),
    autoSaveOnClick: sub.autoSaveOnClick,
    markReadOnClick: sub.markReadOnClick,
  };
}

function encryptIfPresent(value?: string) {
  if (value === undefined) return undefined;
  return value ? encryptSecret(value) : null;
}

export async function updateSubscriptionSettings(userId: string, settings: SubscriptionPatch) {
  const now = new Date();
  const next = new Date(weeklyCutoff(now).getTime() + WEEK_MS);
  const patch = {
    ...weeklySchedule,
    enabled: settings.enabled,
    smtpHost: settings.smtpHost,
    smtpUser: settings.smtpUser,
    smtpPort: settings.smtpPort,
    smtpPass: encryptIfPresent(settings.smtpPass),
    smtpFrom: settings.smtpFrom,
    emailProvider: settings.emailProvider,
    emailApiKey: encryptIfPresent(settings.emailApiKey),
    autoSaveOnClick: settings.autoSaveOnClick,
    markReadOnClick: settings.markReadOnClick,
    updatedAt: now,
  };

  await db.transaction(async (tx) => {
    const [sub] = await tx
      .insert(emailSubscriptions)
      .values({ userId, ...patch, nextScheduledAt: settings.enabled ? next : null })
      .onConflictDoUpdate({
        target: emailSubscriptions.userId,
        set: {
          ...patch,
          // Opting in after this week's cutoff starts with the next issue.
          nextScheduledAt:
            settings.enabled === undefined ? undefined : settings.enabled ? next : null,
        },
      })
      .returning({ id: emailSubscriptions.id });

    if (settings.selectedTags !== undefined) {
      await tx
        .delete(emailSubscriptionTags)
        .where(eq(emailSubscriptionTags.subscriptionId, sub.id));
      if (settings.selectedTags.length) {
        const owned = await tx
          .select({ tagId: tags.id })
          .from(tags)
          .where(and(eq(tags.userId, userId), inArray(tags.id, settings.selectedTags)));
        if (owned.length !== new Set(settings.selectedTags).size)
          throw new Error("Invalid digest tags");
        await tx
          .insert(emailSubscriptionTags)
          .values(owned.map(({ tagId }) => ({ subscriptionId: sub.id, tagId })));
      }
    }
    if (settings.selectedFeeds !== undefined) {
      await tx
        .delete(emailSubscriptionFeeds)
        .where(eq(emailSubscriptionFeeds.subscriptionId, sub.id));
      if (settings.selectedFeeds.length) {
        const owned = await tx
          .select({ feedId: subscriptions.feedId })
          .from(subscriptions)
          .where(
            and(
              eq(subscriptions.userId, userId),
              inArray(subscriptions.feedId, settings.selectedFeeds),
            ),
          );
        if (owned.length !== new Set(settings.selectedFeeds).size)
          throw new Error("Invalid digest feeds");
        await tx
          .insert(emailSubscriptionFeeds)
          .values(owned.map(({ feedId }) => ({ subscriptionId: sub.id, feedId })));
      }
    }
  });
  return getSubscriptionSettings(userId);
}

function dueForIssue(cutoff: Date, next: Date) {
  return and(
    eq(emailSubscriptions.enabled, true),
    lte(emailSubscriptions.createdAt, cutoff),
    or(isNull(emailSubscriptions.lastSentAt), lt(emailSubscriptions.lastSentAt, cutoff)),
    // Only a fixed weekly cursor can indicate a claim. Ignore all legacy cron cursors.
    or(
      sql`${emailSubscriptions.frequency} is distinct from 'weekly'`,
      sql`${emailSubscriptions.cronExpression} is not null`,
      sql`${emailSubscriptions.nextScheduledAt} is distinct from ${next.toISOString()}::timestamp`,
    ),
    notExists(
      db
        .select({ one: sql`1` })
        .from(emailDigestLogs)
        .where(
          and(
            eq(emailDigestLogs.userId, emailSubscriptions.userId),
            eq(emailDigestLogs.status, "success"),
            gte(emailDigestLogs.sentAt, cutoff),
          ),
        ),
    ),
  );
}

export async function getDueSubscriptions(cutoff: Date, next: Date) {
  return db
    .select({ id: emailSubscriptions.id, userId: emailSubscriptions.userId, email: users.email })
    .from(emailSubscriptions)
    .innerJoin(users, eq(users.id, emailSubscriptions.userId))
    .where(dueForIssue(cutoff, next));
}

/** Persist the claim before SMTP so a second tick cannot resend an accepted message. */
export async function claimWeeklyDigest(
  id: string,
  cutoff: Date,
  next: Date,
): Promise<{ markReadOnClick: boolean; autoSaveOnClick: boolean } | undefined> {
  const [claimed] = await db
    .update(emailSubscriptions)
    .set({ ...weeklySchedule, nextScheduledAt: next })
    .where(and(eq(emailSubscriptions.id, id), dueForIssue(cutoff, next)))
    .returning({
      markReadOnClick: emailSubscriptions.markReadOnClick,
      autoSaveOnClick: emailSubscriptions.autoSaveOnClick,
    });
  return claimed;
}

export async function getUserEmail(userId: string): Promise<string | null> {
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  return user?.email ?? null;
}

export async function getUserSMTPConfig(userId: string): Promise<SMTPConfig | null> {
  const sub = await getUserSubscription(userId);
  if (!sub?.smtpHost || !sub?.smtpUser || !sub?.smtpPass) return null;

  return {
    host: sub.smtpHost,
    port: sub.smtpPort || 587,
    user: sub.smtpUser,
    pass: decryptIfEncrypted(sub.smtpPass) ?? "",
    from: sub.smtpFrom || "Feedwise <noreply@feedwise.app>",
  };
}
