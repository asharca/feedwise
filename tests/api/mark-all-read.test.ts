import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(async () => ({ user: { id: "user-1" } })),
}));
vi.mock("@/lib/db/queries/articles", () => ({ markAllRead: vi.fn() }));

import { markAllRead } from "@/lib/db/queries/articles";
import { POST } from "@/app/api/articles/mark-all-read/route";

function post(query: string) {
  return POST(
    new Request(`https://test.local/api/articles/mark-all-read?${query}`, { method: "POST" }),
    { params: Promise.resolve({}) },
  );
}

describe("POST /api/articles/mark-all-read", () => {
  beforeEach(() => vi.mocked(markAllRead).mockClear());

  it("limits the update to the content view and search of the list", async () => {
    expect((await post("folderId=f1&view=picture&search=%20rust%20")).status).toBe(200);
    expect(markAllRead).toHaveBeenCalledWith("user-1", {
      folderId: "f1",
      view: "picture",
      search: "rust",
    });
  });

  it("rejects an unknown view instead of marking everything", async () => {
    expect((await post("view=pictures")).status).toBe(400);
    expect(markAllRead).not.toHaveBeenCalled();
  });
});
