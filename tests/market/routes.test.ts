// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  getAssetHistory: vi.fn(),
  ownsNotificationChannels: vi.fn(),
  updateMarketAlert: vi.fn(),
  deleteMarketAlert: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  requireSession: mocks.requireSession,
}));

vi.mock("@/lib/market/overview", () => ({
  getAssetHistory: mocks.getAssetHistory,
}));

vi.mock("@/lib/db/queries/market", () => ({
  ownsNotificationChannels: mocks.ownsNotificationChannels,
  updateMarketAlert: mocks.updateMarketAlert,
  deleteMarketAlert: mocks.deleteMarketAlert,
}));

import { GET as getHistory } from "@/app/api/market/assets/[slug]/history/route";
import { PATCH as patchAlert, DELETE as deleteAlert } from "@/app/api/market/alerts/[id]/route";

describe("market dynamic API routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireSession.mockResolvedValue({ user: { id: "user-1" } });
  });

  it("reads slug from ctx.params in GET /api/market/assets/[slug]/history", async () => {
    mocks.getAssetHistory.mockResolvedValue({ slug: "btc", points: [] });
    const req = new Request("https://feedwise.example/api/market/assets/btc/history?range=7d");
    const res = await getHistory(req, { params: Promise.resolve({ slug: "btc" }) });
    expect(res.status).toBe(200);
    expect(mocks.getAssetHistory).toHaveBeenCalledWith("btc", "7d");
    expect(await res.json()).toEqual({ success: true, data: { slug: "btc", points: [] } });
  });

  it("returns 404 when asset history is missing", async () => {
    mocks.getAssetHistory.mockResolvedValue(null);
    const req = new Request("https://feedwise.example/api/market/assets/missing/history");
    const res = await getHistory(req, { params: Promise.resolve({ slug: "missing" }) });
    expect(res.status).toBe(404);
  });

  it("reads id and user from session/ctx in PATCH /api/market/alerts/[id]", async () => {
    mocks.updateMarketAlert.mockResolvedValue({ id: "alert-1", enabled: false });
    const req = new Request("https://feedwise.example/api/market/alerts/alert-1", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    const res = await patchAlert(req, { params: Promise.resolve({ id: "alert-1" }) });
    expect(res.status).toBe(200);
    expect(mocks.updateMarketAlert).toHaveBeenCalledWith("user-1", "alert-1", { enabled: false });
  });

  it("reads id and user from session/ctx in DELETE /api/market/alerts/[id]", async () => {
    mocks.deleteMarketAlert.mockResolvedValue(true);
    const req = new Request("https://feedwise.example/api/market/alerts/alert-1", {
      method: "DELETE",
    });
    const res = await deleteAlert(req, { params: Promise.resolve({ id: "alert-1" }) });
    expect(res.status).toBe(200);
    expect(mocks.deleteMarketAlert).toHaveBeenCalledWith("user-1", "alert-1");
  });
});
