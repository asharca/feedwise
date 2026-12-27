import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSubscriptionSettings: vi.fn(),
  updateSubscriptionSettings: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: async () => ({ user: { id: "reader" } }) }));
vi.mock("@/lib/email/subscription-settings", () => mocks);

import { GET, PUT } from "@/app/api/settings/email/route";

const url = "https://app.example.com/api/settings/email";
const ctx = { params: Promise.resolve({}) };

beforeEach(() => vi.clearAllMocks());

describe("weekly mail settings", () => {
  it("lets a reader without an existing subscription enable mail", async () => {
    mocks.getSubscriptionSettings.mockResolvedValue(null);
    const res = await GET(new Request(url), ctx);
    expect((await res.json()).data).toMatchObject({
      enabled: false,
      selectedFeeds: [],
      selectedTags: [],
    });
  });

  it("accepts legacy patches while discarding all scheduling fields", async () => {
    const patch = { enabled: true, autoSaveOnClick: true, markReadOnClick: false };
    mocks.updateSubscriptionSettings.mockResolvedValue({
      ...patch,
      selectedFeeds: [],
      selectedTags: [],
    });
    const res = await PUT(
      new Request(url, {
        method: "PUT",
        body: JSON.stringify({
          ...patch,
          frequency: "daily",
          sendTime: "17:30",
          cronExpression: "* * * * *",
          nextScheduledAt: "2000-01-01T00:00:00Z",
        }),
      }),
      ctx,
    );
    expect(res.status).toBe(200);
    expect(mocks.updateSubscriptionSettings).toHaveBeenCalledExactlyOnceWith("reader", patch);
  });
});
