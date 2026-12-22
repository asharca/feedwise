// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/queries/hot-events", () => ({
  readArticlesSince: vi.fn(),
  readCurrentEvents: vi.fn(),
  readEvent: vi.fn(),
  readEventPoints: vi.fn(),
  readFollows: vi.fn(),
}));
import * as queries from "@/lib/db/queries/hot-events";
import { getHotClusters, getHotEvent, getHotEvents } from "@/lib/hot/event-feed";

const now = new Date("2026-12-22T12:00:00Z");
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 60 * 60_000);
const event = (id: string, score = 30) => ({
  id,
  title: `事件 ${id}`,
  score,
  peakScore: 40,
  firstSeenAt: hoursAgo(5),
  lastSeenAt: now,
});
const report = (eventId: string, sourceKey: string, title = "标题") => ({
  id: `${eventId}-${sourceKey}`,
  eventId,
  sourceKey,
  title,
  url: `https://${sourceKey}.test/story`,
  rank: 1 as number | null,
});
const point = (eventId: string, hours: number, score: number) => ({
  eventId,
  capturedAt: hoursAgo(hours),
  score,
  sources: 2,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(queries.readFollows).mockResolvedValue([]);
  vi.mocked(queries.readEventPoints).mockResolvedValue([]);
  vi.mocked(queries.readArticlesSince).mockResolvedValue([]);
});

describe("current events", () => {
  it("drops sources that are no longer configured, and events left with one", async () => {
    vi.mocked(queries.readCurrentEvents).mockResolvedValue({
      events: [event("a"), event("b")],
      reports: [
        report("a", "zhihu"),
        report("a", "bbc"),
        report("a", "removed"),
        report("b", "zhihu"),
        report("b", "removed"),
      ],
    });
    const clusters = await getHotClusters(20);
    expect(clusters.map((cluster) => cluster.id)).toEqual(["a"]);
    expect(clusters[0].sources.map((entry) => entry.source.region)).toEqual(["cn", "gb"]);
  });

  it("measures change against three hours ago, or from zero for a newer event", async () => {
    vi.mocked(queries.readCurrentEvents).mockResolvedValue({
      events: [event("old"), event("new")],
      reports: ["old", "new"].flatMap((id) => [report(id, "zhihu"), report(id, "bbc")]),
    });
    vi.mocked(queries.readEventPoints).mockResolvedValue([
      point("old", 5, 10),
      point("old", 3.5, 22),
      point("old", 1, 28),
      point("new", 1, 25),
    ]);
    vi.mocked(queries.readFollows).mockResolvedValue([{ eventId: "new", channelIds: [] }]);
    const events = await getHotEvents("u1", now);
    expect(
      events.map(({ id, delta, trend, followed }) => ({ id, delta, trend, followed })),
    ).toEqual([
      { id: "old", delta: 8, trend: [10, 22, 28], followed: false },
      { id: "new", delta: 30, trend: [25], followed: true },
    ]);
  });
});

describe("event detail", () => {
  it("returns null for an event that is gone", async () => {
    vi.mocked(queries.readEvent).mockResolvedValue(null);
    expect(await getHotEvent("u1", "gone")).toBeNull();
  });

  it("finds subscribed articles by link or by headline in any reported language", async () => {
    const dated = { peakRank: 1, firstSeenAt: hoursAgo(5) };
    vi.mocked(queries.readEvent).mockResolvedValue({
      event: event("a"),
      reports: [
        { ...report("a", "zhihu", "美国众议院通过芯片出口管制法案"), ...dated },
        {
          ...report("a", "bbc", "US House approves chip export restrictions"),
          ...dated,
          rank: null,
        },
      ],
    });
    const article = (id: string, title: string, url: string) => ({
      id,
      title,
      url,
      feedTitle: "订阅",
      publishedAt: now,
    });
    vi.mocked(queries.readArticlesSince).mockResolvedValue([
      article("link", "完全不同的标题", "https://bbc.test/story/?utm_source=rss"),
      article("zh", "众议院通过芯片出口管制法案", "https://x.test/1"),
      article("en", "House approves chip export restrictions", "https://x.test/2"),
      article("other", "今天天气很好", "https://x.test/3"),
    ]);
    const detail = await getHotEvent("u1", "a");
    expect(detail?.articles.map((entry) => entry.id)).toEqual(["link", "zh", "en"]);
    expect(detail?.reports.map((entry) => entry.rank)).toEqual([1, null]);
    expect(detail?.follow).toBeNull();
  });
});
