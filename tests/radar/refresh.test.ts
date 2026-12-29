// @vitest-environment node
import { expect, it, vi, beforeEach } from "vitest";
import { refreshRadar } from "@/lib/radar/refresh";
import type * as ProfileModule from "@/lib/radar/profile";
import { initialState, type RadarState } from "@/lib/radar/state";
import { defaults, type Candidate, type RadarSettings } from "@/lib/radar/types";

const spies = vi.hoisted(() => ({
  notify: vi.fn(),
  search: vi.fn(),
  recommend: vi.fn(),
  analyze: vi.fn(),
  build: vi.fn(),
  rule: vi.fn(),
  read: vi.fn(),
  publish: vi.fn(),
  boards: vi.fn(),
}));
vi.mock("@/lib/jobs/queues/notify", () => ({ enqueueNotification: spies.notify }));
vi.mock("@/lib/db/queries/radar", () => ({
  readRadar: spies.read,
  readRadarRule: spies.rule,
  publishRadar: spies.publish,
}));
vi.mock("@/lib/db/queries/radar-candidates", () => ({
  subscribedFeeds: async () => [],
  knownReports: async () => ({ urls: [], events: [] }),
}));
vi.mock("@/lib/db/queries/hot-events", () => ({ readFollows: async () => [] }));
vi.mock("@/lib/db/queries/notification-channels", () => ({
  listChannels: async () => [
    { enabled: true, id: "c" },
    { enabled: true, id: "unselected" },
  ],
}));
vi.mock("@/lib/digest/llm-config", () => ({ getUserLlmConfig: async () => ({ enabled: true }) }));
vi.mock("@/lib/radar/discover", () => ({
  discover: spies.search,
  recommendSources: spies.recommend,
}));
vi.mock("@/lib/radar/analyze", () => ({ analyze: spies.analyze }));
vi.mock("@/lib/radar/history", () => ({ findRadarHistory: async () => [] }));
vi.mock("@/lib/radar/candidates", () => ({
  boardCandidates: spies.boards,
  articleCandidates: async () => [],
}));
vi.mock("@/lib/radar/profile", async (importOriginal) => ({
  ...(await importOriginal<typeof ProfileModule>()),
  buildProfile: spies.build,
}));
const now = new Date("2026-12-10T00:05Z");
let state: RadarState;
let settings: RadarSettings;
let board: Candidate;
beforeEach(() => {
  vi.resetAllMocks();
  state = initialState();
  settings = { ...defaults, topics: ["Rust"] };
  board = {
    key: "event:a",
    kind: "event",
    title: "Rust 发布修复版本",
    reports: [
      { title: "Rust 公告", source: "官方", url: "https://example.com/1" },
      { title: "更新", source: "媒体", url: "https://example.net/2" },
    ],
    heat: 42,
    rising: true,
    createdAt: now,
  };
  spies.rule.mockResolvedValue({
    channelIds: ["c"],
    interests: [{ label: "隐式兴趣" }],
    excluded: [],
  });
  spies.read.mockImplementation(async () => ({
    state: structuredClone(state),
    settings,
    revision: 1,
  }));
  spies.publish.mockImplementation(async (_id, _revision, value) => {
    state = value;
    return true;
  });
  spies.boards.mockResolvedValue([board]);
  spies.build.mockResolvedValue({
    topics: ["Rust"],
    keywords: [],
    directions: [],
    excluded: [],
    mean: null,
  });
  spies.search.mockResolvedValue([]);
  spies.recommend.mockResolvedValue([]);
  spies.analyze.mockResolvedValue({
    summary: "修复回归",
    impact: "建议更新",
    citations: [1, 2],
    importance: 90,
    urgent: false,
    material: false,
  });
});

it("does not browse or call AI without permission and sends only one edition to selected channels", async () => {
  await refreshRadar("u", now);
  await refreshRadar("u", now);
  expect(spies.search).not.toHaveBeenCalled();
  expect(spies.recommend).not.toHaveBeenCalled();
  expect(spies.analyze).not.toHaveBeenCalled();
  expect(spies.notify).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      userId: "u",
      channelId: "c",
      message: expect.objectContaining({ title: board.title, radarSlot: "instant" }),
    }),
  );
});

it("reuses citations after rank changes and sends only explicit interests to discovery", async () => {
  settings.ai = settings.search = true;
  spies.rule.mockResolvedValue({ channelIds: [], interests: [], excluded: [] });
  await refreshRadar("u", now);
  board.reports.reverse();
  board.heat++;
  await refreshRadar("u", now);
  expect(spies.search).toHaveBeenCalledExactlyOnceWith(["Rust"], now);
  expect(spies.analyze).toHaveBeenCalledOnce();
  expect(state.stories[0].card.reports[0].source).toBe("官方");
  expect(spies.notify).not.toHaveBeenCalled();
  board.reports.push({ title: "新版本补充说明", source: "社区", url: "https://example.net/3" });
  await refreshRadar("u", now);
  expect(spies.analyze.mock.calls[1][2]).toMatchObject({ summary: "修复回归" });
  expect(state.stories[0].compared).toBe(true);
});

it("enqueues before analysis and never waits for urgency scoring", async () => {
  settings.ai = true;
  spies.analyze.mockImplementationOnce(async () => {
    expect(spies.notify).toHaveBeenCalledOnce();
    return null;
  });
  await refreshRadar("u", now);
  expect(spies.analyze).toHaveBeenCalledOnce();
  expect(spies.notify).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      message: expect.objectContaining({ title: board.title, radarSlot: "instant" }),
    }),
  );
});

it("drops a dispatch on concurrent feedback and stops work on opt-out", async () => {
  spies.publish.mockResolvedValueOnce(false);
  await refreshRadar("u", now);
  spies.rule.mockResolvedValueOnce(undefined);
  await refreshRadar("u", now);
  expect(spies.notify).not.toHaveBeenCalled();
  expect(spies.boards).toHaveBeenCalledOnce();
});
