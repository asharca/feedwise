// @vitest-environment node
// Opt in against a migrated PostgreSQL test database.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import {
  autoRules,
  marketAssets,
  marketTickers,
  notificationChannels,
  users,
} from "@/lib/db/schema";
import { changeMarketInterest, getMarketInterest } from "@/lib/db/queries/market";
import { enqueueNotification } from "@/lib/jobs/queues/notify";
import { recordMarketQuote } from "@/lib/market/ingest";

vi.mock("@/lib/jobs/queues/notify", () => ({ enqueueNotification: vi.fn() }));

it.skipIf(process.env.FEEDWISE_TEST_POSTGRES !== "1")(
  "dispatches once for a concurrent quote, honors follows and immediate exclusions across updates",
  async () => {
    const userId = randomUUID();
    const slug = `test-${userId}`;
    const [asset] = await db
      .insert(marketAssets)
      .values({ slug, category: "equity", name: "示例股" })
      .returning();
    try {
      const [ticker] = await db
        .insert(marketTickers)
        .values({
          assetId: asset.id,
          region: "us",
          currency: "USD",
          provider: "finance",
          externalId: slug,
          label: "示例行情",
        })
        .returning();
      await db.insert(users).values({ id: userId, email: `${userId}@example.org` });
      const [channel, disabled] = await db
        .insert(notificationChannels)
        .values([
          { userId, type: "webpush", name: "web" },
          { userId, type: "apns", name: "mobile", enabled: false },
        ])
        .returning();
      await db.insert(autoRules).values({
        userId,
        kind: "market",
        enabled: true,
        channelIds: [channel.id, disabled.id],
        interests: [{ value: slug, label: asset.name, reads: 4, thresholdPct: 5 }],
      });
      const now = Date.now();
      const record = (step: number, pct: number) =>
        recordMarketQuote(
          ticker.id,
          { price: 100 + pct, change24hPct: pct, currency: "USD" },
          new Date(now + step * 60_000),
        );
      await Promise.all([record(0, 6), record(0, 6)]);
      expect(enqueueNotification).toHaveBeenCalledExactlyOnceWith({
        userId,
        channelId: channel.id,
        message: expect.objectContaining({
          radarSlot: "instant",
          deepLink: `feedwise://market?asset=${slug}`,
        }),
      });
      await changeMarketInterest(userId, slug, "follow");
      await record(1, 9);
      expect(enqueueNotification).toHaveBeenCalledTimes(2);
      await changeMarketInterest(userId, slug, "dismiss");
      expect(await getMarketInterest(userId, slug)).toEqual({ followed: false, excluded: true });
      await record(2, -6);
      expect(enqueueNotification).toHaveBeenCalledTimes(2);
      await db.update(autoRules).set({ interests: [] }).where(eq(autoRules.userId, userId));
      await changeMarketInterest(userId, slug, "follow");
      await record(3, -10);
      expect(enqueueNotification).toHaveBeenCalledTimes(3);
      await db.update(autoRules).set({ enabled: false }).where(eq(autoRules.userId, userId));
      await record(4, 7);
      expect(enqueueNotification).toHaveBeenCalledTimes(3);
    } finally {
      await db.delete(marketAssets).where(eq(marketAssets.id, asset.id));
      await db.delete(users).where(eq(users.id, userId));
    }
  },
);
