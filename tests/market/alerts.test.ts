import { describe, expect, it } from "vitest";
import {
  formatAlertMessage,
  isAlertInCooldown,
  matchesAlertCondition,
  type AlertCandidate,
  type AlertEvalContext,
} from "@/lib/market/alerts";

const now = new Date("2026-12-13T10:00:00Z");

const baseAlert: AlertCandidate = {
  id: "a1",
  userId: "u1",
  assetId: "asset1",
  region: "cn",
  kind: "price_below",
  threshold: 12000,
  currency: "CNY",
  channelIds: ["ch1"],
  cooldownMinutes: 60,
  lastTriggeredAt: null,
};

const baseCtx: AlertEvalContext = {
  assetName: "GeForce RTX 5080",
  assetSlug: "rtx-5080",
  region: "cn",
  label: "国内 (闲鱼中位数)",
  priceUsd: 1600,
  priceCny: 11600,
  change24hPct: -7.5,
  change7dPct: -12.4,
  msrpPremiumPct: 39.78,
  cnUsSpreadPct: -15.2,
  now,
  appUrl: "https://feedwise.example.com",
};

describe("market alerts", () => {
  it("matches price_below in target currency and region", () => {
    expect(matchesAlertCondition(baseAlert, baseCtx)).toBe(true);
    expect(matchesAlertCondition({ ...baseAlert, region: "us" }, baseCtx)).toBe(false);
    expect(matchesAlertCondition({ ...baseAlert, threshold: 10000 }, baseCtx)).toBe(false);
  });

  it("respects cooldown window", () => {
    const recent = new Date(now.getTime() - 30 * 60_000);
    const expired = new Date(now.getTime() - 90 * 60_000);
    expect(isAlertInCooldown({ cooldownMinutes: 60, lastTriggeredAt: recent }, now)).toBe(true);
    expect(isAlertInCooldown({ cooldownMinutes: 60, lastTriggeredAt: expired }, now)).toBe(false);
    expect(matchesAlertCondition({ ...baseAlert, lastTriggeredAt: recent }, baseCtx)).toBe(false);
  });

  it("matches percentage drop and formats notification message", () => {
    const dropAlert: AlertCandidate = {
      ...baseAlert,
      kind: "pct_drop_24h",
      threshold: 5,
    };
    expect(matchesAlertCondition(dropAlert, baseCtx)).toBe(true);
    const msg = formatAlertMessage(dropAlert, baseCtx);
    expect(msg.title).toContain("GeForce RTX 5080");
    expect(msg.body).toContain("-7.5%");
    expect(msg.url).toBe("https://feedwise.example.com/market?asset=rtx-5080");
  });
});
