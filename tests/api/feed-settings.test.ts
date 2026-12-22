import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(async () => ({ user: { id: "user-1" } })),
}));
vi.mock("@/lib/db/queries/feeds", () => ({ updateSubscription: vi.fn(async () => ({})) }));
vi.mock("@/lib/events/publisher", () => ({ publishEvent: vi.fn() }));
vi.mock("@/lib/jobs/queue", () => ({ getFeedFetchQueue: vi.fn() }));

import { PATCH } from "@/app/api/feeds/[id]/route";
import { updateSubscription } from "@/lib/db/queries/feeds";

function patch(body: unknown) {
  return PATCH(
    new Request("https://test.local/api/feeds/s1", { method: "PATCH", body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: "s1" }) },
  );
}

describe("PATCH /api/feeds/[id]", () => {
  beforeEach(() => vi.mocked(updateSubscription).mockClear());

  it.each([
    ["", null],
    ["  ", null],
    [" 新名字 ", "新名字"],
  ])("stores the name %j as %j", async (customTitle, stored) => {
    expect((await patch({ customTitle })).status).toBe(200);
    expect(updateSubscription).toHaveBeenCalledWith("user-1", "s1", { customTitle: stored });
  });

  it("leaves the name alone when it is not sent", async () => {
    await patch({ fetchFullText: true });
    expect(updateSubscription).toHaveBeenCalledWith("user-1", "s1", { fetchFullText: true });
  });
});
