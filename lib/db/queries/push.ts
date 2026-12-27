import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { notificationChannels, pushSubscriptions as push, users } from "@/lib/db/schema";

export function subscriptionsForUser(userId: string) {
  return db
    .select({
      id: push.id,
      endpoint: push.endpoint,
      keys: { p256dh: push.p256dh, auth: push.auth },
    })
    .from(push)
    .where(eq(push.userId, userId));
}

export async function saveSubscription(
  userId: string,
  endpoint: string,
  keys: { p256dh: string; auth: string },
  userAgent: string | null,
) {
  return db.transaction(async (tx) => {
    // Serialize first-time registration across multiple browsers of the same account.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("no key update");
    const [row] = await tx
      .insert(push)
      .values({ userId, endpoint, ...keys, userAgent })
      .onConflictDoUpdate({
        target: push.endpoint,
        set: { ...keys, userAgent },
        setWhere: eq(push.userId, userId),
      })
      .returning({ id: push.id });
    if (!row) return;
    const [existing] = await tx
      .select({ id: notificationChannels.id })
      .from(notificationChannels)
      .where(and(eq(notificationChannels.userId, userId), eq(notificationChannels.type, "webpush")))
      .limit(1);
    if (!existing) {
      await tx
        .insert(notificationChannels)
        .values({ userId, type: "webpush", name: "浏览器与 Android 通知", config: null });
    }
    return row;
  });
}

export function removeSubscription(userId: string, endpoint: string) {
  return db.delete(push).where(and(eq(push.userId, userId), eq(push.endpoint, endpoint)));
}
