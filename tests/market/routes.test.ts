// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  getAssetHistory: vi.fn(),
  getMarketInterest: vi.fn(),
  changeMarketInterest: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  requireSession: mocks.requireSession,
}));

vi.mock("@/lib/market/overview", () => ({
  getAssetHistory: mocks.getAssetHistory,
}));

vi.mock("@/lib/db/queries/market", () => ({
  getMarketInterest: mocks.getMarketInterest,
  changeMarketInterest: mocks.changeMarketInterest,
}));

import { GET as getHistory } from "@/app/api/market/assets/[slug]/history/route";
import {
  GET as getInterest,
  POST as feedback,
} from "@/app/api/market/assets/[slug]/interest/route";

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

  it("returns 404 for an unknown asset instead of showing follow controls", async () => {
    mocks.getMarketInterest.mockResolvedValue(null);
    const req = new Request("https://feedwise.example/api/market/assets/missing/interest");
    const res = await getInterest(req, { params: Promise.resolve({ slug: "missing" }) });
    expect(res.status).toBe(404);
  });

  it("applies dismissals only to the signed-in user's asset", async () => {
    mocks.changeMarketInterest.mockResolvedValue({ followed: false, excluded: true });
    const req = new Request("https://feedwise.example/api/market/assets/btc/interest", {
      method: "POST",
      body: JSON.stringify({ action: "dismiss" }),
    });
    const res = await feedback(req, { params: Promise.resolve({ slug: "btc" }) });
    expect(mocks.changeMarketInterest).toHaveBeenCalledWith("user-1", "btc", "dismiss");
    expect(await res.json()).toEqual({ success: true, data: { followed: false, excluded: true } });
  });

  it("rejects custom notification conditions on follow", async () => {
    const req = new Request("https://feedwise.example/api/market/assets/btc/interest", {
      method: "POST",
      body: JSON.stringify({ action: "follow", threshold: 2 }),
    });
    const res = await feedback(req, { params: Promise.resolve({ slug: "btc" }) });
    expect(res.status).toBe(400);
    expect(mocks.changeMarketInterest).not.toHaveBeenCalled();
  });
});
