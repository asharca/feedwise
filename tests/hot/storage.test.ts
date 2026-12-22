// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({
  insert: vi.fn(),
  update: vi.fn(),
  transaction: vi.fn(),
  values: [] as Array<{ table: unknown; values: unknown }>,
  conflicts: [] as Array<{ table: unknown; set: Record<string, unknown> }>,
  updates: [] as Array<{ table: unknown; set: unknown }>,
  /** What the source already has: known items, latest snapshot, its ranks. */
  selects: [] as unknown[][],
}));
vi.mock("@/lib/db", () => ({ db: { transaction: h.transaction, insert: h.insert } }));
import { hotItems, hotRanks, hotSnapshots, hotSources } from "@/lib/db/schema";
import { recordHotFailure, saveHotSnapshot } from "@/lib/db/queries/hot";

beforeEach(() => {
  h.values.length = 0;
  h.conflicts.length = 0;
  h.updates.length = 0;
  h.insert.mockReset();
  h.update.mockReset();
  h.transaction.mockReset();
  const select = () => {
    const query = {
      from: () => query,
      where: () => query,
      orderBy: () => query,
      limit: () => query,
      then: (resolve: (rows: unknown[]) => void) => resolve(h.selects.shift() ?? []),
    };
    return query;
  };
  h.selects = [];
  h.transaction.mockImplementation(async (fn) =>
    fn({ insert: h.insert, update: h.update, select }),
  );
  h.insert.mockImplementation((table) => ({
    values: (values: unknown) => {
      h.values.push({ table, values });
      return {
        returning: async () => (table === hotSnapshots ? [{ id: "snapshot" }] : []),
        onConflictDoUpdate: ({ set }: { set: Record<string, unknown> }) => {
          h.conflicts.push({ table, set });
          return {
            returning: async () =>
              Array.isArray(values)
                ? values.map((row) => ({
                    itemKey: row.itemKey,
                    id: row.itemKey === "https://example.com" ? "item" : row.id,
                  }))
                : [],
          };
        },
      };
    },
  }));
  h.update.mockImplementation((table) => ({
    set: (set: unknown) => {
      h.updates.push({ table, set });
      return { where: async () => undefined };
    },
  }));
});

const now = new Date("2026-11-12T00:00:00Z");
const item = {
  itemKey: "https://example.com",
  title: "事件",
  url: "https://example.com",
  rank: 2,
  heat: 9876543210,
  cover: null,
  desc: null,
};

describe("hot transactional storage", () => {
  it("only returns rule subjects for rows that actually inserted", async () => {
    h.selects = [[{ id: "item" }]];
    const fresh = { ...item, itemKey: "https://new.test/", url: "https://new.test/", rank: 1 };
    const result = await saveHotSnapshot("zhihu", [fresh, item], now);
    expect(result).toEqual({
      itemCount: 2,
      newItems: [
        {
          id: expect.any(String),
          sourceKey: "zhihu",
          url: fresh.url,
          title: fresh.title,
          desc: null,
        },
      ],
    });
    expect(result.newItems[0].id).not.toBe("item");
  });

  it("stores snapshot, items and ranks atomically and resets source failures", async () => {
    h.selects = [[{ id: "item" }], [{ id: "old" }], [{ itemId: "item", rank: 5 }]];
    // The mock returns an existing id, not the newly proposed UUID.
    expect(await saveHotSnapshot("zhihu", [item], now)).toEqual({ itemCount: 1, newItems: [] });
    expect(h.transaction).toHaveBeenCalledTimes(1);
    expect(h.values).toEqual([
      { table: hotSources, values: { key: "zhihu" } },
      {
        table: hotItems,
        values: [expect.objectContaining({ firstSeenAt: now, lastSeenAt: now, peakRank: 2 })],
      },
      { table: hotSnapshots, values: { sourceKey: "zhihu", capturedAt: now } },
      {
        table: hotRanks,
        values: [{ snapshotId: "snapshot", itemId: "item", rank: 2, heat: 9876543210 }],
      },
    ]);
    expect(h.updates).toEqual([
      {
        table: hotSources,
        set: { lastFetchedAt: now, lastSuccessAt: now, lastError: null, consecutiveFailures: 0 },
      },
    ]);
    const conflict = h.conflicts.find((entry) => entry.table === hotItems)!;
    expect(conflict.set).not.toHaveProperty("firstSeenAt");
    const dialect = new PgDialect();
    expect(
      dialect.sqlToQuery(conflict.set.peakRank as Parameters<typeof dialect.sqlToQuery>[0]).sql,
    ).toContain("least(");
  });

  it("treats a source's first items as a baseline, not as news for rules", async () => {
    const fresh = { ...item, itemKey: "https://new.test/" };
    expect((await saveHotSnapshot("bbc", [fresh], now)).newItems).toEqual([]);
  });

  it("keeps the snapshot and refreshes heat when the ranking is unchanged", async () => {
    h.selects = [[{ id: "item" }], [{ id: "old" }], [{ itemId: "item", rank: 2 }]];
    await saveHotSnapshot("zhihu", [item], now);
    expect(h.values.some((entry) => entry.table === hotSnapshots)).toBe(false);
    expect(h.values.find((entry) => entry.table === hotRanks)?.values).toEqual([
      expect.objectContaining({ snapshotId: "old", heat: 9876543210 }),
    ]);
    expect(h.updates[0].set).toMatchObject({ lastSuccessAt: now });
  });

  it("takes a new snapshot when an entry drops off the board", async () => {
    h.selects = [
      [{ id: "item" }],
      [{ id: "old" }],
      [
        { itemId: "item", rank: 2 },
        { itemId: "gone", rank: 3 },
      ],
    ];
    await saveHotSnapshot("zhihu", [item], now);
    expect(h.values.some((entry) => entry.table === hotSnapshots)).toBe(true);
  });

  it("upserts failed source attempts and increments an existing failure count", async () => {
    await recordHotFailure("weibo", "失败", now);
    expect(h.transaction).not.toHaveBeenCalled();
    expect(h.values).toEqual([
      {
        table: hotSources,
        values: { key: "weibo", lastFetchedAt: now, lastError: "失败", consecutiveFailures: 1 },
      },
    ]);
    const dialect = new PgDialect();
    const increment = h.conflicts[0].set.consecutiveFailures as Parameters<
      typeof dialect.sqlToQuery
    >[0];
    expect(dialect.sqlToQuery(increment).sql).toBe('"hot_sources"."consecutive_failures" + 1');
  });

  it("records empty snapshots without inserting invalid empty value lists", async () => {
    expect(await saveHotSnapshot("zhihu", [], now)).toEqual({ itemCount: 0, newItems: [] });
    expect(h.values.map((entry) => entry.table)).toEqual([hotSources, hotSnapshots]);
    expect(h.updates[0].set).toMatchObject({ lastError: null, consecutiveFailures: 0 });
  });
});
