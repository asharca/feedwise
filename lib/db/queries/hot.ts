import { and, asc, desc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotItems, hotRanks, hotSnapshots, hotSources, hotTrends } from "@/lib/db/schema";
import type { NormalizedHotItem, StoredHotCluster } from "@/lib/hot/types";

export interface HotBoardData {
  states: Array<typeof hotSources.$inferSelect>;
  snapshots: Array<typeof hotSnapshots.$inferSelect & { position: number }>;
  ranks: Array<
    Pick<typeof hotItems.$inferSelect, "id" | "title" | "url" | "firstSeenAt" | "cover" | "desc"> &
      Pick<typeof hotRanks.$inferSelect, "snapshotId" | "rank" | "heat">
  >;
}

/**
 * Store one fetch. A snapshot is a change of ranking: when the board looks the
 * same as last time only the heat values move, so rank changes keep comparing
 * against the previous distinct ranking instead of a copy of the current one.
 *
 * `newItems` stays empty for a source's first items. They are its baseline, not
 * news, and must not trigger rules.
 */
export async function saveHotSnapshot(
  sourceKey: string,
  items: NormalizedHotItem[],
  capturedAt: Date,
) {
  return db.transaction(async (tx) => {
    // This row lock also serializes concurrent writes for the same source.
    await tx
      .insert(hotSources)
      .values({ key: sourceKey })
      .onConflictDoUpdate({ target: hotSources.key, set: { key: sourceKey } });
    const known = await tx
      .select({ id: hotItems.id })
      .from(hotItems)
      .where(eq(hotItems.sourceKey, sourceKey))
      .limit(1);
    const [latest] = await tx
      .select({ id: hotSnapshots.id })
      .from(hotSnapshots)
      .where(eq(hotSnapshots.sourceKey, sourceKey))
      .orderBy(desc(hotSnapshots.capturedAt), desc(hotSnapshots.id))
      .limit(1);
    const latestRanks = latest
      ? await tx
          .select({ itemId: hotRanks.itemId, rank: hotRanks.rank })
          .from(hotRanks)
          .where(eq(hotRanks.snapshotId, latest.id))
      : [];

    const newItems: Array<
      Pick<typeof hotItems.$inferSelect, "id" | "sourceKey" | "title" | "url" | "desc">
    > = [];
    let ids = new Map<string, string>();
    if (items.length > 0) {
      // Conflicts retain their original PK. Comparing RETURNING with our proposed
      // UUIDs distinguishes inserts from updates even at identical capture times.
      const proposed = new Map(items.map((item) => [item.itemKey, crypto.randomUUID()]));
      const stored = await tx
        .insert(hotItems)
        .values(
          items.map((item) => ({
            id: proposed.get(item.itemKey),
            sourceKey,
            itemKey: item.itemKey,
            title: item.title,
            url: item.url,
            cover: item.cover,
            desc: item.desc,
            firstSeenAt: capturedAt,
            lastSeenAt: capturedAt,
            peakRank: item.rank,
          })),
        )
        .onConflictDoUpdate({
          target: [hotItems.sourceKey, hotItems.itemKey],
          set: {
            title: sql`excluded.title`,
            url: sql`excluded.url`,
            cover: sql`excluded.cover`,
            desc: sql`excluded."desc"`,
            lastSeenAt: capturedAt,
            peakRank: sql`least(${hotItems.peakRank}, excluded.peak_rank)`,
          },
        })
        .returning({ id: hotItems.id, itemKey: hotItems.itemKey });
      ids = new Map(stored.map((item) => [item.itemKey, item.id]));
      if (known.length > 0) {
        for (const item of items) {
          const id = ids.get(item.itemKey)!;
          if (id === proposed.get(item.itemKey)) {
            newItems.push({ id, sourceKey, title: item.title, url: item.url, desc: item.desc });
          }
        }
      }
    }

    const previous = new Map(latestRanks.map((row) => [row.itemId, row.rank]));
    const changed =
      !latest ||
      previous.size !== items.length ||
      items.some((item) => previous.get(ids.get(item.itemKey)!) !== item.rank);
    let snapshotId = latest?.id;
    if (changed) {
      const [snapshot] = await tx
        .insert(hotSnapshots)
        .values({ sourceKey, capturedAt })
        .returning();
      snapshotId = snapshot.id;
    }
    if (items.length > 0) {
      await tx
        .insert(hotRanks)
        .values(
          items.map((item) => ({
            snapshotId: snapshotId!,
            itemId: ids.get(item.itemKey)!,
            rank: item.rank,
            heat: item.heat,
          })),
        )
        .onConflictDoUpdate({
          target: [hotRanks.snapshotId, hotRanks.itemId],
          set: { heat: sql`excluded.heat` },
        });
    }
    await tx
      .update(hotSources)
      .set({
        lastFetchedAt: capturedAt,
        lastSuccessAt: capturedAt,
        lastError: null,
        consecutiveFailures: 0,
      })
      .where(eq(hotSources.key, sourceKey));
    return { itemCount: items.length, newItems };
  });
}

export async function recordHotFailure(sourceKey: string, error: string, attemptedAt: Date) {
  await db
    .insert(hotSources)
    .values({
      key: sourceKey,
      lastFetchedAt: attemptedAt,
      lastError: error,
      consecutiveFailures: 1,
    })
    .onConflictDoUpdate({
      target: hotSources.key,
      set: {
        lastFetchedAt: attemptedAt,
        lastError: error,
        consecutiveFailures: sql`${hotSources.consecutiveFailures} + 1`,
      },
    });
}

export async function getHotSourceStates() {
  return db.select().from(hotSources);
}

export async function getHotSourceState(key: string) {
  const rows = await db.select().from(hotSources).where(eq(hotSources.key, key));
  return rows.at(0) ?? null;
}

export async function pruneHotHistory(now = new Date()) {
  const cutoff = new Date(now.getTime() - 14 * 24 * 60 * 60_000);
  await db.transaction(async (tx) => {
    await tx.delete(hotSnapshots).where(lt(hotSnapshots.capturedAt, cutoff));
    await tx.delete(hotItems).where(lt(hotItems.lastSeenAt, cutoff));
  });
}

export async function readHotBoards(sourceKeys: string[]): Promise<HotBoardData> {
  return db.transaction(
    async (tx) => {
      const states = await tx.select().from(hotSources).where(inArray(hotSources.key, sourceKeys));
      const rankedSnapshots = tx
        .select({
          id: hotSnapshots.id,
          sourceKey: hotSnapshots.sourceKey,
          capturedAt: hotSnapshots.capturedAt,
          position:
            sql<number>`row_number() over (partition by ${hotSnapshots.sourceKey} order by ${hotSnapshots.capturedAt} desc, ${hotSnapshots.id} desc)`.as(
              "position",
            ),
        })
        .from(hotSnapshots)
        .where(inArray(hotSnapshots.sourceKey, sourceKeys))
        .as("ranked_snapshots");
      const snapshots = await tx
        .select()
        .from(rankedSnapshots)
        .where(lte(rankedSnapshots.position, 2))
        .orderBy(
          asc(rankedSnapshots.sourceKey),
          desc(rankedSnapshots.capturedAt),
          desc(rankedSnapshots.id),
        );
      const snapshotIds = snapshots.map((snapshot) => snapshot.id);
      const ranks =
        snapshotIds.length === 0
          ? []
          : await tx
              .select({
                snapshotId: hotRanks.snapshotId,
                id: hotItems.id,
                title: hotItems.title,
                url: hotItems.url,
                rank: hotRanks.rank,
                heat: hotRanks.heat,
                firstSeenAt: hotItems.firstSeenAt,
                cover: hotItems.cover,
                desc: hotItems.desc,
              })
              .from(hotRanks)
              .innerJoin(hotItems, eq(hotItems.id, hotRanks.itemId))
              .where(inArray(hotRanks.snapshotId, snapshotIds))
              .orderBy(asc(hotRanks.rank));
      return { states, snapshots, ranks };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/** The current snapshot of each source, in a stable order. */
export async function latestHotSnapshots(sourceKeys: string[]) {
  return db
    .selectDistinctOn([hotSnapshots.sourceKey], {
      id: hotSnapshots.id,
      sourceKey: hotSnapshots.sourceKey,
    })
    .from(hotSnapshots)
    .where(inArray(hotSnapshots.sourceKey, sourceKeys))
    .orderBy(hotSnapshots.sourceKey, desc(hotSnapshots.capturedAt), desc(hotSnapshots.id));
}

export async function readHotSubjects(snapshotIds: string[], maxRank: number) {
  if (snapshotIds.length === 0) return [];
  return db
    .select({
      id: hotItems.id,
      sourceKey: hotItems.sourceKey,
      title: hotItems.title,
      url: hotItems.url,
      desc: hotItems.desc,
      rank: hotRanks.rank,
      embedding: hotItems.embedding,
      embeddingKey: hotItems.embeddingKey,
    })
    .from(hotRanks)
    .innerJoin(hotItems, eq(hotItems.id, hotRanks.itemId))
    .where(and(inArray(hotRanks.snapshotId, snapshotIds), lte(hotRanks.rank, maxRank)));
}

/** One statement per row: a long transaction could deadlock with a concurrent ingest. */
export async function saveHotEmbeddings(
  rows: Array<{ id: string; embedding: number[]; embeddingKey: string }>,
) {
  for (const { id, embedding, embeddingKey } of rows) {
    await db.update(hotItems).set({ embedding, embeddingKey }).where(eq(hotItems.id, id));
  }
}

export async function readHotTrends() {
  const rows = await db.select().from(hotTrends).limit(1);
  return rows.at(0) ?? null;
}

export async function saveHotTrends(
  fingerprint: string,
  clusters: StoredHotCluster[],
  computedAt: Date,
) {
  const values = { fingerprint, clusters, computedAt };
  await db
    .insert(hotTrends)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: hotTrends.id, set: values });
}
