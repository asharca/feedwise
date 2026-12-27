import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { autoRules, radar } from "@/lib/db/schema";
import { defaults, type RadarSettings } from "@/lib/radar/types";
import { initialState, type RadarState } from "@/lib/radar/state";

export function activeReaders(ids?: string[]) {
  return db
    .select({ userId: autoRules.userId })
    .from(autoRules)
    .where(
      and(
        eq(autoRules.kind, "hot"),
        eq(autoRules.enabled, true),
        ids ? inArray(autoRules.userId, ids) : undefined,
      ),
    );
}

export async function setInstantChannels(userId: string, channelId: string | null) {
  await db.transaction(async (tx) => {
    for (const kind of ["hot", "market"] as const) {
      await tx
        .insert(autoRules)
        .values({ userId, kind, enabled: !!channelId, channelIds: channelId ? [channelId] : [] })
        .onConflictDoUpdate({
          target: [autoRules.userId, autoRules.kind],
          set: channelId
            ? {
                enabled: true,
                channelIds: sql`case when ${autoRules.channelIds} ? ${channelId} then ${autoRules.channelIds} else ${autoRules.channelIds} || ${JSON.stringify([channelId])}::jsonb end`,
              }
            : { channelIds: [] },
        });
    }
    await tx
      .update(radar)
      .set({ revision: sql`${radar.revision}+1` })
      .where(eq(radar.userId, userId));
  });
}

export async function readRadar(userId: string) {
  const [row] = await db.select().from(radar).where(eq(radar.userId, userId));
  return {
    settings: row?.settings ?? defaults,
    state: row?.state ?? initialState(),
    revision: row?.revision ?? 0,
  };
}

export async function readRadarRule(userId: string) {
  const [rule] = await db
    .select()
    .from(autoRules)
    .where(
      and(eq(autoRules.userId, userId), eq(autoRules.kind, "hot"), eq(autoRules.enabled, true)),
    );
  return rule;
}

/** A concurrent preference or feedback change invalidates a refresh, including any planned notification. */
export async function publishRadar(userId: string, revision: number, state: RadarState) {
  const rows = await db
    .insert(radar)
    .values({ userId, state, revision: 1 })
    .onConflictDoUpdate({
      target: radar.userId,
      set: { state, revision: revision + 1 },
      setWhere: eq(radar.revision, revision),
    })
    .returning({ revision: radar.revision });
  return rows.length > 0;
}

export function changeRadar(
  userId: string,
  change: (state: RadarState, current: RadarSettings) => boolean,
  settings?: RadarSettings,
) {
  return db.transaction(async (tx) => {
    await tx.insert(radar).values({ userId }).onConflictDoNothing();
    const [row] = await tx.select().from(radar).where(eq(radar.userId, userId)).for("update");
    const state = row.state ?? initialState();
    if (!change(state, row.settings ?? defaults)) return false;
    await tx
      .update(radar)
      .set({ state, settings, revision: sql`${radar.revision} + 1` })
      .where(eq(radar.userId, userId));
    return true;
  });
}
