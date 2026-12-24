// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyRulesToHotEvents, applyRulesToNewArticles } from "@/lib/rules/apply";
import * as queries from "@/lib/db/queries/rules";
import { enqueueNotification } from "@/lib/jobs/queues/notify";
import { enqueueFullText } from "@/lib/jobs/queues/fulltext";
import type { rules } from "@/lib/db/schema";

vi.mock("@/lib/db/queries/rules", () => ({
  subscriberRules: vi.fn(),
  newArticleSubjects: vi.fn(),
  writeArticleActions: vi.fn(),
  enabledHotRules: vi.fn(),
  readHotEventSubjects: vi.fn(),
  claimHotEvents: vi.fn(),
  readStandaloneSubjects: vi.fn(),
  claimHotItems: vi.fn(),
}));
vi.mock("@/lib/jobs/queues/fulltext", () => ({ enqueueFullText: vi.fn() }));
vi.mock("@/lib/jobs/queues/notify", () => ({ enqueueNotification: vi.fn() }));
const rule: typeof rules.$inferSelect = {
  id: "r",
  userId: "u",
  scope: "hot",
  name: "today",
  enabled: true,
  position: 0,
  matchMode: "all",
  conditions: [{ field: "title", op: "contains", value: "AI" }],
  actions: [{ type: "notify", channelIds: ["c"] }],
  minHeat: 20,
  auto: false,
  updatedAt: new Date(),
  createdAt: new Date(),
};
const event = (id: string, score: number, title: string) => ({
  id,
  title: `${id} title`,
  score,
  lastSeenAt: new Date(),
  reports: [
    {
      eventId: id,
      eventTitle: `${id} title`,
      score,
      lastSeenAt: new Date(),
      title,
      url: "https://news.example",
      content: null,
      hotSource: "bbc",
    },
  ],
});
const cveEntry = (id: string, title: string, rank = 6) => ({
  id,
  title,
  score: 0,
  lastSeenAt: new Date(),
  reports: [{ title, url: `https://cve.example/${id}`, content: "Details", hotSource: "cve" }],
  entry: { rank, url: `https://cve.example/${id}`, desc: "Details" },
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(queries.readStandaloneSubjects).mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe("ingest integration", () => {
  it("alerts only on matching events above the rule's heat that it has not claimed", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://feedwise.test");
    vi.mocked(queries.enabledHotRules).mockResolvedValue([rule]);
    vi.mocked(queries.readHotEventSubjects).mockResolvedValue([
      event("other", 90, "Celebrity news"),
      event("seen", 50, "AI chips"),
      event("new", 20, "New AI model"),
      event("cold", 19.9, "AI wedding"),
    ]);
    vi.mocked(queries.claimHotEvents).mockResolvedValue(["new"]);
    await applyRulesToHotEvents();
    expect(queries.claimHotEvents).toHaveBeenCalledExactlyOnceWith("r", ["seen", "new"]);
    expect(enqueueNotification).toHaveBeenCalledExactlyOnceWith({
      userId: "u",
      channelId: "c",
      message: {
        title: "new title",
        body: "热度 20 · 1 个平台\nBBC World（英国）：New AI model",
        url: "https://feedwise.test/hot/events/new",
        deepLink: "feedwise://hot",
        source: "today",
      },
    });
    vi.unstubAllEnvs();
  });

  it("combines several events into one push and stays silent when all were claimed", async () => {
    vi.mocked(queries.enabledHotRules).mockResolvedValue([rule]);
    vi.mocked(queries.readHotEventSubjects).mockResolvedValue([
      event("a", 50, "AI chips"),
      event("b", 30, "AI model"),
    ]);
    vi.mocked(queries.claimHotEvents).mockResolvedValueOnce(["a", "b"]).mockResolvedValueOnce([]);
    await applyRulesToHotEvents();
    await applyRulesToHotEvents();
    expect(enqueueNotification).toHaveBeenCalledTimes(1);
    expect(vi.mocked(enqueueNotification).mock.calls[0][0].message.title).toBe(
      "「today」有 2 个热点",
    );
  });

  it("pushes entries only the CVE board has, but only for rules that name the board", async () => {
    const named: typeof rule = {
      ...rule,
      id: "cve-rule",
      conditions: [
        { field: "hotSource", op: "equals", value: "cve" },
        { field: "title", op: "contains", value: "Apple" },
      ],
    };
    const keywordOnly: typeof rule = {
      ...rule,
      id: "keyword",
      minHeat: 0,
      conditions: [{ field: "title", op: "contains", value: "Apple" }],
    };
    vi.mocked(queries.enabledHotRules).mockResolvedValue([named, keywordOnly]);
    vi.mocked(queries.readHotEventSubjects).mockResolvedValue([]);
    vi.mocked(queries.readStandaloneSubjects).mockResolvedValue([
      cveEntry("a", "CVE-2026-114015 Apple: TLS"),
      cveEntry("b", "CVE-2026-2 Samba"),
    ]);
    vi.mocked(queries.claimHotItems).mockResolvedValueOnce(["a"]).mockResolvedValueOnce([]);
    await applyRulesToHotEvents();
    await applyRulesToHotEvents();
    expect(queries.readStandaloneSubjects).toHaveBeenCalledWith(["cve"]);
    expect(vi.mocked(queries.claimHotItems).mock.calls).toEqual([
      ["cve-rule", ["a"]],
      ["cve-rule", ["a"]],
    ]);
    expect(enqueueNotification).toHaveBeenCalledOnce();
    expect(vi.mocked(enqueueNotification).mock.calls[0][0].message).toMatchObject({
      title: "CVE-2026-114015 Apple: TLS",
      body: "CVE 热议第 6 位\nDetails",
      url: "https://cve.example/a",
    });
  });

  it("limits automatic rules to the board's top ten and entries about the user's interests", async () => {
    const auto: typeof rule = {
      ...rule,
      auto: true,
      matchMode: "any",
      conditions: [
        { field: "title", op: "contains", value: "Grafana" },
        { field: "hotSource", op: "equals", value: "cve" },
      ],
    };
    vi.mocked(queries.enabledHotRules).mockResolvedValue([auto]);
    vi.mocked(queries.readHotEventSubjects).mockResolvedValue([]);
    vi.mocked(queries.readStandaloneSubjects).mockResolvedValue([
      cveEntry("tenth", "CVE-2026-1 Samba", 10),
      cveEntry("eleventh", "CVE-2026-2 Router", 11),
      cveEntry("interest", "CVE-2026-3 Grafana", 25),
    ]);
    vi.mocked(queries.claimHotItems).mockResolvedValue([]);
    await applyRulesToHotEvents();
    expect(queries.claimHotItems).toHaveBeenCalledExactlyOnceWith("r", ["tenth", "interest"]);
  });

  it("ignores the heat threshold for an event the named CVE board reports", async () => {
    const conditions = [{ field: "hotSource" as const, op: "equals" as const, value: "cve" }];
    vi.mocked(queries.enabledHotRules).mockResolvedValue([{ ...rule, minHeat: 40, conditions }]);
    const cold = event("cold", 12, "CVE-2026-1");
    cold.reports[0].hotSource = "cve";
    vi.mocked(queries.readHotEventSubjects).mockResolvedValue([cold]);
    vi.mocked(queries.claimHotEvents).mockResolvedValue(["cold"]);
    await applyRulesToHotEvents();
    expect(enqueueNotification).toHaveBeenCalledOnce();
  });

  it("passes matching persisted IDs to the article state writer and full-text queue", async () => {
    vi.mocked(queries.subscriberRules).mockResolvedValue([
      {
        folderId: "f",
        rule: {
          ...rule,
          scope: "article",
          conditions: [{ field: "folderId", op: "equals", value: "f" }],
          actions: [{ type: "fetchFullText" }, { type: "hide" }],
        },
      },
    ]);
    vi.mocked(queries.newArticleSubjects).mockResolvedValue([
      { id: "a", title: "t", url: null, content: "", author: null, feedId: "feed" },
    ]);
    await applyRulesToNewArticles("feed", ["a"]);
    expect(queries.newArticleSubjects).toHaveBeenCalledWith("feed", ["a"]);
    expect(queries.writeArticleActions).toHaveBeenCalledWith(
      [{ userId: "u", articleId: "a", read: false, star: false, hide: true }],
      [],
    );
    expect(enqueueFullText).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("never propagates DB and queue errors to ingest", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(queries.subscriberRules).mockRejectedValue(new Error("DB unavailable"));
    await expect(applyRulesToNewArticles("feed", ["a"])).resolves.toBeUndefined();
    vi.mocked(queries.enabledHotRules).mockResolvedValue([rule]);
    vi.mocked(queries.readHotEventSubjects).mockResolvedValue([event("a", 50, "AI")]);
    vi.mocked(queries.claimHotEvents).mockResolvedValue(["a"]);
    vi.mocked(enqueueNotification).mockRejectedValue(new Error("Redis unavailable"));
    await expect(applyRulesToHotEvents()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(2);
  });
});
