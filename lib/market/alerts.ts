import type { MarketAlertKind, MarketCurrency, MarketRegion } from "@/lib/db/schema-types";
import type { NotifyMessage } from "@/lib/notify/message";

export interface AlertCandidate {
  id: string;
  userId: string;
  assetId: string;
  region: MarketRegion | null;
  kind: MarketAlertKind;
  threshold: number;
  currency: MarketCurrency;
  channelIds: string[];
  cooldownMinutes: number;
  lastTriggeredAt: Date | null;
}

export interface AlertEvalContext {
  assetName: string;
  assetSlug: string;
  region: MarketRegion;
  label: string;
  priceUsd: number;
  priceCny: number;
  change24hPct: number | null;
  change7dPct: number | null;
  msrpPremiumPct: number | null;
  cnUsSpreadPct: number | null;
  now: Date;
  appUrl: string;
}

export function isAlertInCooldown(
  alert: Pick<AlertCandidate, "cooldownMinutes" | "lastTriggeredAt">,
  now: Date,
): boolean {
  if (!alert.lastTriggeredAt) return false;
  return now.getTime() - alert.lastTriggeredAt.getTime() < alert.cooldownMinutes * 60_000;
}

export function alertPriceInCurrency(
  currency: MarketCurrency,
  priceUsd: number,
  priceCny: number,
): number {
  return currency === "CNY" ? priceCny : priceUsd;
}

export function matchesAlertCondition(alert: AlertCandidate, ctx: AlertEvalContext): boolean {
  if (alert.region && alert.region !== ctx.region) return false;
  if (isAlertInCooldown(alert, ctx.now)) return false;

  const targetPrice = alertPriceInCurrency(alert.currency, ctx.priceUsd, ctx.priceCny);

  switch (alert.kind) {
    case "price_below":
      return targetPrice <= alert.threshold;
    case "price_above":
      return targetPrice >= alert.threshold;
    case "pct_drop_24h":
      return ctx.change24hPct != null && ctx.change24hPct <= -Math.abs(alert.threshold);
    case "pct_rise_24h":
      return ctx.change24hPct != null && ctx.change24hPct >= Math.abs(alert.threshold);
    case "pct_drop_7d":
      return ctx.change7dPct != null && ctx.change7dPct <= -Math.abs(alert.threshold);
    case "msrp_premium_below":
      return ctx.msrpPremiumPct != null && ctx.msrpPremiumPct <= alert.threshold;
    case "cn_us_spread_above":
      return ctx.cnUsSpreadPct != null && ctx.cnUsSpreadPct >= alert.threshold;
    default:
      return false;
  }
}

export function formatAlertMessage(alert: AlertCandidate, ctx: AlertEvalContext): NotifyMessage {
  const regionLabelMap: Record<MarketRegion, string> = {
    cn: "国内",
    us: "美区",
    jp: "日本",
    hk: "港股",
    eu: "欧洲",
    global: "全球",
  };
  const regionTag = regionLabelMap[ctx.region] ?? "全球";
  const priceText = `¥${ctx.priceCny.toLocaleString("zh-CN", { maximumFractionDigits: 2 })} / $${ctx.priceUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

  const reasonMap: Record<MarketAlertKind, string> = {
    price_below: `价格已跌破 ${alert.currency === "CNY" ? "¥" : "$"}${alert.threshold}`,
    price_above: `价格已突破 ${alert.currency === "CNY" ? "¥" : "$"}${alert.threshold}`,
    pct_drop_24h: `24h 跌幅达 ${ctx.change24hPct ?? 0}%（阈值 -${Math.abs(alert.threshold)}%）`,
    pct_rise_24h: `24h 涨幅达 +${ctx.change24hPct ?? 0}%（阈值 +${Math.abs(alert.threshold)}%）`,
    pct_drop_7d: `7d 跌幅达 ${ctx.change7dPct ?? 0}%（阈值 -${Math.abs(alert.threshold)}%）`,
    msrp_premium_below: `相对 MSRP 溢价降至 ${ctx.msrpPremiumPct ?? 0}%（阈值 ≤${alert.threshold}%）`,
    cn_us_spread_above: `国内外价差达 ${ctx.cnUsSpreadPct ?? 0}%（阈值 ≥${alert.threshold}%）`,
  };

  return {
    title: `[行情告警] ${ctx.assetName} (${regionTag})`,
    body: `${reasonMap[alert.kind]}\n当前报价：${priceText}\n来源：${ctx.label}`,
    url: `${ctx.appUrl.replace(/\/$/, "")}/market?asset=${encodeURIComponent(ctx.assetSlug)}`,
    source: "Feedwise 行情",
  };
}
