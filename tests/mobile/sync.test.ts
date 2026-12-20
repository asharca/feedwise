// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  requireSession: vi.fn(),
  getMobileSync: vi.fn(),
  applyMobileMutations: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSession: mocks.getSession,
  requireSession: mocks.requireSession,
}));

vi.mock("@/lib/mobile/sync", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/mobile/sync")>();
  return {
    ...actual,
    getMobileSync: mocks.getMobileSync,
    applyMobileMutations: mocks.applyMobileMutations,
  };
});

import { GET as handoffGet, isAllowedMobileCallback } from "@/app/api/mobile/auth/handoff/route";
import { GET as meGet } from "@/app/api/mobile/auth/me/route";
import { GET as syncGet } from "@/app/api/mobile/sync/route";
import { POST as mutationsPost } from "@/app/api/mobile/mutations/route";
import { MobileMutationsBatchSchema } from "@/lib/mobile/sync";
import { getAuth } from "@/lib/auth";

describe("mobile auth and sync endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireSession.mockResolvedValue({
      user: { id: "u1", name: "Alice", email: "alice@example.com", image: null },
      session: { token: "tok-123" },
    });
  });

  it("registers the Better Auth bearer plugin", () => {
    const auth = getAuth();
    const plugins = auth.options.plugins ?? [];
    expect(plugins.some((p: { id?: string }) => p.id === "bearer")).toBe(true);
  });

  it("returns profile metadata from /api/mobile/auth/me", async () => {
    const res = await meGet(new Request("https://feedwise.example/api/mobile/auth/me"), {
      params: Promise.resolve({}),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.user.email).toBe("alice@example.com");
    expect(json.data.serverVersion).toBe("1");
  });

  it("strictly validates handoff callback URLs", async () => {
    expect(isAllowedMobileCallback("feedwise://auth-callback")).toBe(true);
    expect(isAllowedMobileCallback("https://evil.example/cb")).toBe(false);
    expect(isAllowedMobileCallback(null)).toBe(false);

    const bad = await handoffGet(
      new Request("https://feedwise.example/api/mobile/auth/handoff?callback=https://evil.test"),
    );
    expect(bad.status).toBe(400);
  });

  it("redirects unauthenticated handoff to /login and authenticated handoff to custom scheme", async () => {
    mocks.getSession.mockResolvedValueOnce(null);
    const unauth = await handoffGet(
      new Request(
        "https://feedwise.example/api/mobile/auth/handoff?callback=feedwise://auth-callback",
      ),
    );
    expect(unauth.status).toBe(302);
    expect(unauth.headers.get("location")).toContain("/login?redirect=");

    mocks.getSession.mockResolvedValueOnce({ session: { token: "signed.tok" } });
    const authed = await handoffGet(
      new Request(
        "https://feedwise.example/api/mobile/auth/handoff?callback=feedwise://auth-callback",
      ),
    );
    expect(authed.status).toBe(302);
    expect(authed.headers.get("location")).toBe("feedwise://auth-callback#token=signed.tok");
    expect(authed.headers.get("cache-control")).toBe("no-store");
  });

  it("validates mobile sync query params and mutations batch schema", async () => {
    mocks.getMobileSync.mockResolvedValue({ serverTime: "2026-12-21T00:00:00.000Z", articles: [] });
    const res = await syncGet(
      new Request(
        "https://feedwise.example/api/mobile/sync?afterSeq=12&limit=50&cursor=2026-12-20T00:00:00.000Z",
      ),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(200);
    expect(mocks.getMobileSync).toHaveBeenCalledWith(
      "u1",
      {
        afterSeq: 12,
        limit: 50,
        cursor: new Date("2026-12-20T00:00:00.000Z"),
      },
      expect.any(String),
    );

    const parsed = MobileMutationsBatchSchema.safeParse({
      mutations: [{ articleId: "11111111-1111-4111-8111-111111111111" }],
    });
    expect(parsed.success).toBe(false);

    mocks.applyMobileMutations.mockResolvedValue({
      applied: 1,
      skipped: 0,
      serverTime: "2026-12-21T00:00:00.000Z",
    });
    const mutRes = await mutationsPost(
      new Request("https://feedwise.example/api/mobile/mutations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mutations: [
            {
              articleId: "11111111-1111-4111-8111-111111111111",
              isRead: true,
              clientUpdatedAt: "2026-12-20T12:00:00.000Z",
            },
          ],
        }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(mutRes.status).toBe(200);
    expect(mocks.applyMobileMutations).toHaveBeenCalledTimes(1);
  });
});
