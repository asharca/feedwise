// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/db/queries/hot-events", () => ({
  markFollowNotified: vi.fn(),
  readCurrentReports: vi.fn(),
  readDueFollows: vi.fn(),
}));
vi.mock("@/lib/jobs/queues/notify", () => ({ enqueueNotification: vi.fn() }));
import {
  markFollowNotified,
  readCurrentReports,
  readDueFollows,
} from "@/lib/db/queries/hot-events";
import { followMessage } from "@/lib/hot/event-message";
import { notifyEventFollowers } from "@/lib/hot/follows";
import { enqueueNotification } from "@/lib/jobs/queues/notify";

const now = new Date("2026-12-22T12:00:00Z");
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
const report = (sourceKey: string, joinedAt: Date) => ({
  id: sourceKey,
  eventId: "e1",
  sourceKey,
  title: `${sourceKey} headline`,
  url: "https://example.com",
  rank: 1,
  joinedAt,
});

beforeEach(() => vi.clearAllMocks());

it("pushes only coverage that joined since the follower's last push, to each channel", async () => {
  vi.mocked(readDueFollows).mockResolvedValue([
    {
      userId: "u1",
      eventId: "e1",
      channelIds: ["c1", "c2"],
      notifiedAt: minutesAgo(40),
      title: "事件",
    },
    { userId: "u2", eventId: "e1", channelIds: ["c3"], notifiedAt: minutesAgo(31), title: "事件" },
  ]);
  vi.mocked(readCurrentReports).mockResolvedValue([
    report("bbc", minutesAgo(35)),
    report("zhihu", minutesAgo(90)),
  ]);
  await notifyEventFollowers(now);
  expect(readDueFollows).toHaveBeenCalledWith(minutesAgo(30));
  expect(vi.mocked(enqueueNotification).mock.calls.map(([job]) => job.channelId)).toEqual([
    "c1",
    "c2",
  ]);
  expect(vi.mocked(enqueueNotification).mock.calls[0][0].message.body).toBe(
    "BBC World（英国）：bbc headline",
  );
  expect(markFollowNotified).toHaveBeenCalledExactlyOnceWith("u1", "e1", now);
});

it("links to the event and summarizes long updates", () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://feedwise.test/");
  const message = followMessage(
    { id: "e1", title: "事件" },
    Array.from({ length: 7 }, (_, i) => ({ hotSource: "bbc", title: `t${i}` })),
  );
  vi.unstubAllEnvs();
  expect(message.url).toBe("https://feedwise.test/hot/events/e1");
  expect(message.title).toBe("事件：新增 7 条报道");
  expect(message.body.split("\n")).toHaveLength(6);
  expect(message.body).toContain("另有 2 条");
});
