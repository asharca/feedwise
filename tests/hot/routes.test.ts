// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/session", () => ({ requireSession: vi.fn() }));
vi.mock("@/lib/hot/boards", () => ({ getHotBoards: vi.fn(), getHotTrending: vi.fn() }));
vi.mock("@/lib/db/queries/hot", () => ({ getHotSourceState: vi.fn() }));
vi.mock("@/lib/jobs/queue", () => ({ enqueueHotFetch: vi.fn() }));
vi.mock("@/lib/hot/event-feed", () => ({ getHotEvent: vi.fn(), getHotEvents: vi.fn() }));
vi.mock("@/lib/db/queries/hot-events", () => ({ followEvent: vi.fn(), unfollowEvent: vi.fn() }));
vi.mock("@/lib/db/queries/market", () => ({ ownsNotificationChannels: vi.fn() }));
import { DELETE as unfollow, PUT as follow } from "@/app/api/hot/events/[id]/follow/route";
import { GET as getEvent } from "@/app/api/hot/events/[id]/route";
import { followEvent, unfollowEvent } from "@/lib/db/queries/hot-events";
import { ownsNotificationChannels } from "@/lib/db/queries/market";
import { getHotEvent } from "@/lib/hot/event-feed";
import { requireSession } from "@/lib/auth/session";
import { getHotSourceState } from "@/lib/db/queries/hot";
import { getHotBoards, getHotTrending } from "@/lib/hot/boards";
import { enqueueHotFetch } from "@/lib/jobs/queue";
import { GET as getBoards } from "@/app/api/hot/route";
import { GET as getTrending } from "@/app/api/hot/trending/route";
import { POST as refresh } from "@/app/api/hot/[key]/refresh/route";

const context = { params: Promise.resolve({}) };
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireSession).mockResolvedValue({ user: { id: "u1" } } as never);
  vi.mocked(getHotBoards).mockResolvedValue([]);
  vi.mocked(getHotTrending).mockResolvedValue({ rising: [], crossPlatform: [] });
  vi.mocked(getHotSourceState).mockResolvedValue(null);
});

describe("hot API", () => {
  it("returns the boards envelope and validates categories", async () => {
    const response = await getBoards(
      new Request("https://test.local/api/hot?category=tech"),
      context,
    );
    expect(await response.json()).toEqual({ success: true, data: { boards: [] } });
    expect(getHotBoards).toHaveBeenCalledWith("tech");
    expect(
      (await getBoards(new Request("https://test.local/api/hot?category=invalid"), context)).status,
    ).toBe(400);
  });

  it("defaults to all categories and exposes the trending envelope", async () => {
    await getBoards(new Request("https://test.local/api/hot"), context);
    expect(getHotBoards).toHaveBeenCalledWith("all");
    const response = await getTrending(new Request("https://test.local/api/hot/trending"), context);
    expect(await response.json()).toEqual({
      success: true,
      data: { rising: [], crossPlatform: [] },
    });
  });

  it("queues a known source and returns 404 for unknown sources", async () => {
    const response = await refresh(
      new Request("https://test.local/api/hot/zhihu/refresh", { method: "POST" }),
      { params: Promise.resolve({ key: "zhihu" }) },
    );
    expect(await response.json()).toEqual({ success: true, data: { queued: true } });
    expect(enqueueHotFetch).toHaveBeenCalledExactlyOnceWith("zhihu");
    const unknown = await refresh(
      new Request("https://test.local/api/hot/unknown/refresh", { method: "POST" }),
      { params: Promise.resolve({ key: "unknown" }) },
    );
    expect(unknown.status).toBe(404);
    expect(enqueueHotFetch).toHaveBeenCalledTimes(1);
  });

  it("does not hit the upstream again within a minute of the last attempt", async () => {
    const state = (secondsAgo: number) => ({
      key: "zhihu",
      lastFetchedAt: new Date(Date.now() - secondsAgo * 1000),
      lastSuccessAt: null,
      lastError: null,
      consecutiveFailures: 0,
    });
    const post = async () =>
      (
        await refresh(new Request("https://test.local/api/hot/zhihu/refresh", { method: "POST" }), {
          params: Promise.resolve({ key: "zhihu" }),
        })
      ).json();
    vi.mocked(getHotSourceState).mockResolvedValue(state(10));
    expect(await post()).toEqual({ success: true, data: { queued: false } });
    expect(enqueueHotFetch).not.toHaveBeenCalled();
    vi.mocked(getHotSourceState).mockResolvedValue(state(90));
    expect(await post()).toEqual({ success: true, data: { queued: true } });
    expect(enqueueHotFetch).toHaveBeenCalledOnce();
  });

  it("requires authentication for every endpoint", async () => {
    vi.mocked(requireSession).mockRejectedValue(new Error("unauthenticated"));
    expect((await getBoards(new Request("https://test.local/api/hot"), context)).status).toBe(401);
    expect(
      (await getTrending(new Request("https://test.local/api/hot/trending"), context)).status,
    ).toBe(401);
    expect(
      (
        await refresh(new Request("https://test.local/api/hot/zhihu/refresh", { method: "POST" }), {
          params: Promise.resolve({ key: "zhihu" }),
        })
      ).status,
    ).toBe(401);
    expect(getHotBoards).not.toHaveBeenCalled();
    expect(enqueueHotFetch).not.toHaveBeenCalled();
  });
});

describe("event API", () => {
  const id = "186b54ed-491f-4294-82cb-2ff7dcddc92c";
  const channel = "286b54ed-491f-4294-82cb-2ff7dcddc92c";
  const at = (value: string) => ({ params: Promise.resolve({ id: value }) });
  const put = (body: unknown) =>
    follow(
      new Request("https://test.local", { method: "PUT", body: JSON.stringify(body) }),
      at(id),
    );

  it("distinguishes malformed ids from events that are gone", async () => {
    vi.mocked(getHotEvent).mockResolvedValue(null);
    expect((await getEvent(new Request("https://test.local"), at("nope"))).status).toBe(400);
    expect((await getEvent(new Request("https://test.local"), at(id))).status).toBe(404);
    expect(getHotEvent).toHaveBeenCalledExactlyOnceWith("u1", id);
  });

  it("follows with the caller's own channels only", async () => {
    vi.mocked(followEvent).mockResolvedValue(true);
    vi.mocked(ownsNotificationChannels).mockResolvedValue(false);
    expect((await put({ channelIds: [channel] })).status).toBe(400);
    expect(followEvent).not.toHaveBeenCalled();
    vi.mocked(ownsNotificationChannels).mockResolvedValue(true);
    expect((await put({ channelIds: [channel, channel] })).status).toBe(200);
    expect(followEvent).toHaveBeenCalledExactlyOnceWith("u1", id, [channel]);
    vi.mocked(followEvent).mockResolvedValue(false);
    expect((await put({ channelIds: [] })).status).toBe(404);
  });

  it("unfollows for the caller", async () => {
    await unfollow(new Request("https://test.local", { method: "DELETE" }), at(id));
    expect(unfollowEvent).toHaveBeenCalledExactlyOnceWith("u1", id);
  });
});
