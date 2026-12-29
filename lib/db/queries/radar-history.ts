import { and, desc, eq, gte, lt, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotEventItems, hotEvents, hotItems } from "@/lib/db/schema";

export interface HistoricalHotEventRow {
  eventId: string;
  title: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  peakScore: number;
  summary: string | null;
  url: string | null;
  vector: number[] | null;
}

/**
 * Past hot events strictly before `before` (within `[since, before)`), along with one lead
 * item's summary, URL, and sentence embedding for hybrid semantic + lexical matching.
 */
export async function readHistoricalHotEvents(
  since: Date,
  before: Date,
  excludeEventId?: string,
  limit = 250,
): Promise<HistoricalHotEventRow[]> {
  const conditions = [gte(hotEvents.firstSeenAt, since), lt(hotEvents.lastSeenAt, before)];
  if (excludeEventId) conditions.push(ne(hotEvents.id, excludeEventId));

  const rows = await db
    .select({
      eventId: hotEvents.id,
      title: hotEvents.title,
      firstSeenAt: hotEvents.firstSeenAt,
      lastSeenAt: hotEvents.lastSeenAt,
      peakScore: hotEvents.peakScore,
      summary: sql<string | null>`left(${hotItems.desc}, 300)`,
      url: hotItems.url,
      vector: hotItems.embedding,
    })
    .from(hotEvents)
    .leftJoin(hotEventItems, eq(hotEventItems.eventId, hotEvents.id))
    .leftJoin(hotItems, eq(hotItems.id, hotEventItems.itemId))
    .where(and(...conditions))
    .orderBy(desc(hotEvents.peakScore), desc(hotEvents.lastSeenAt))
    .limit(limit * 3);

  // Deduplicate joined items to one best lead row per event (preferring rows with embedding + desc).
  const byEvent = new Map<string, HistoricalHotEventRow>();
  for (const row of rows) {
    const existing = byEvent.get(row.eventId);
    if (!existing) {
      byEvent.set(row.eventId, row);
      if (byEvent.size >= limit) break;
      continue;
    }
    const existingRichness = (existing.vector ? 2 : 0) + (existing.summary ? 1 : 0);
    const nextRichness = (row.vector ? 2 : 0) + (row.summary ? 1 : 0);
    if (nextRichness > existingRichness) byEvent.set(row.eventId, row);
  }

  return [...byEvent.values()];
}
