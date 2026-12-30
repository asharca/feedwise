// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/queries/hot", () => ({
  latestHotSnapshots: vi.fn(),
  readHotSubjects: vi.fn(),
  readHotTrends: vi.fn(),
  saveHotEmbeddings: vi.fn(),
}));
vi.mock("@/lib/db/queries/hot-events", () => ({
  readEventMemberships: vi.fn(),
  saveHotEvents: vi.fn(),
}));
vi.mock("@/lib/jobs/queues/radar", () => ({ enqueueRadar: vi.fn() }));
vi.mock("@/lib/hot/follows", () => ({ notifyEventFollowers: vi.fn() }));
import * as queries from "@/lib/db/queries/hot";
import { readEventMemberships, saveHotEvents } from "@/lib/db/queries/hot-events";
import { refreshHotTrends } from "@/lib/hot/trends";

const now = new Date("2026-12-22T00:00:00Z");
const row = (
  sourceKey: string,
  title: string,
  desc: string | null = null,
  url = `https://example.com/${sourceKey}`,
) => ({
  id: `${sourceKey}-id`,
  sourceKey,
  title,
  url,
  desc,
  rank: 1,
  firstSeenAt: now,
  embedding: null as number[] | null,
  embeddingKey: null as string | null,
});
const embed = vi.fn(async (texts: string[]) => texts.map(() => [1, 0]));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(queries.latestHotSnapshots).mockResolvedValue([{ id: "s1", sourceKey: "zhihu" }]);
  vi.mocked(queries.readHotTrends).mockResolvedValue(null);
  vi.mocked(readEventMemberships).mockResolvedValue([]);
});

describe("hot trends refresh", () => {
  it("does nothing until a board changes", async () => {
    vi.mocked(queries.readHotSubjects).mockResolvedValue([]);
    expect(await refreshHotTrends(embed, now)).toBe(true);
    const [, fingerprint] = vi.mocked(saveHotEvents).mock.calls[0];
    const stored = { id: 1, fingerprint, computedAt: now };
    vi.mocked(queries.readHotTrends).mockResolvedValue(stored);
    expect(await refreshHotTrends(embed, now)).toBe(false);
    vi.mocked(queries.latestHotSnapshots).mockResolvedValue([{ id: "s2", sourceKey: "zhihu" }]);
    expect(await refreshHotTrends(embed, now)).toBe(true);
  });

  it("embeds only new or reworded entries, with the headline behind a search keyword", async () => {
    const rows = [row("zhihu", "标题", "摘要"), row("google-trends-jp", "喫煙", "関連記事")];
    vi.mocked(queries.readHotSubjects).mockResolvedValue(rows);
    await refreshHotTrends(embed, now);
    expect(embed).toHaveBeenLastCalledWith(["标题", "喫煙: 関連記事"]);

    const saved = vi.mocked(queries.saveHotEmbeddings).mock.calls[0][0];
    const embedded = rows.map((entry, i) => ({ ...entry, ...saved[i] }));
    vi.mocked(queries.readHotSubjects).mockResolvedValue([
      { ...embedded[0], title: "改过的标题" },
      embedded[1],
    ]);
    await refreshHotTrends(embed, now);
    expect(embed).toHaveBeenLastCalledWith(["改过的标题"]);
  });

  it("falls back to matching words when the model is unavailable", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(queries.readHotSubjects).mockResolvedValue([
      row("zhihu", "相同事件今天正式公布结果"),
      row("weibo", "相同事件今天正式公布结果"),
    ]);
    await refreshHotTrends(async () => {
      throw new Error("offline");
    }, now);
    expect(queries.saveHotEmbeddings).not.toHaveBeenCalled();
    expect(vi.mocked(saveHotEvents).mock.calls[0][0]).toHaveLength(1);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("continues the event its entries already belong to, keeping the title", async () => {
    const titles = ["相同事件今天正式公布结果", "相同事件今天正式公布结果！"];
    vi.mocked(queries.readHotSubjects).mockResolvedValue([
      row("zhihu", titles[0]),
      { ...row("weibo", titles[1]), firstSeenAt: new Date(now.getTime() - 1000) },
    ]);
    vi.mocked(readEventMemberships).mockResolvedValue([
      { itemId: "zhihu-id", eventId: "known", title: titles[0] },
    ]);
    await refreshHotTrends(embed, now);
    expect(vi.mocked(saveHotEvents).mock.calls[0][0]).toEqual([
      {
        id: "known",
        title: titles[0],
        score: 20,
        firstSeenAt: new Date(now.getTime() - 1000),
        items: [
          { id: "weibo-id", rank: 1 },
          { id: "zhihu-id", rank: 1 },
        ],
      },
    ]);
  });
});
