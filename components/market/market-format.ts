import type { MarketAlertKind, MarketCategory } from "@/lib/db/schema-types";
import type { TickerOverviewDto } from "@/lib/market/overview";

export type DisplayCurrency = "native" | "CNY" | "USD";

const CURRENCY_SYMBOL: Record<string, string> = {
  USD: "$",
  CNY: "¥",
  JPY: "JP¥",
  HKD: "HK$",
  EUR: "€",
};

export const CATEGORY_LABELS: Record<MarketCategory, string> = {
  crypto: "虚拟币",
  gpu: "显卡",
  ram: "内存",
  storage: "存储",
  equity: "股票与指数",
  macro: "宏观与汇率",
};

export const ALERT_KIND_LABELS: Record<MarketAlertKind, string> = {
  price_below: "价格低于",
  price_above: "价格高于",
  pct_drop_24h: "24H 跌幅 ≥",
  pct_rise_24h: "24H 涨幅 ≥",
  pct_drop_7d: "7D 跌幅 ≥",
  msrp_premium_below: "MSRP 溢价 ≤",
  cn_us_spread_above: "国内外价差 ≥",
};

export function regionBadgeLabel(region: string): string {
  switch (region) {
    case "cn":
      return "国内";
    case "us":
      return "美国";
    case "jp":
      return "日本";
    case "hk":
      return "港股";
    case "eu":
      return "欧洲";
    case "global":
      return "全球";
    default:
      return region.toUpperCase();
  }
}

export function sourceBadgeLabel(sourceName: string | null, provider: string): string {
  if (sourceName === "okx" || sourceName === "okx_candle") return "OKX";
  if (sourceName === "binance" || sourceName === "binance_kline") return "Binance";
  if (sourceName === "coingecko") return "CoinGecko";
  if (sourceName === "yahoo") return "Yahoo";
  if (sourceName === "tencent") return "腾讯财经";
  if (sourceName === "trendforce_flash") return "TrendForce Flash";
  if (sourceName === "trendforce") return "TrendForce";
  if (sourceName === "vramglass") return "VRAMGlass";
  if (sourceName === "manual" || sourceName === "webhook") return "手动/Webhook";
  if (provider === "crypto") return "OKX/Binance";
  if (provider === "finance") return "Yahoo";
  if (provider === "vramglass") return "VRAMGlass";
  if (provider === "trendforce") return "TrendForce";
  return provider;
}

export function formatPct(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return "—";
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(2)}%`;
}

export function pctTextClass(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return "text-muted-foreground";
  if (val > 0) return "text-emerald-700 dark:text-emerald-400";
  if (val < 0) return "text-rose-700 dark:text-rose-400";
  return "text-muted-foreground";
}

export function pctPillClass(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) {
    return "bg-muted text-muted-foreground";
  }
  if (val > 0) {
    return "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300";
  }
  if (val < 0) {
    return "bg-rose-500/12 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300";
  }
  return "bg-muted text-muted-foreground";
}

export function formatRawAmount(value: number, currency: string, isFx = false): string {
  const abs = Math.abs(value);
  const maxFrac = isFx ? 4 : abs >= 1000 ? 0 : abs >= 100 ? 2 : abs >= 1 ? 2 : 4;
  const minFrac = isFx ? 2 : abs >= 1000 ? 0 : 2;
  const locale = currency === "CNY" ? "zh-CN" : "en-US";
  const symbol = isFx ? "" : (CURRENCY_SYMBOL[currency] ?? `${currency} `);
  return `${symbol}${value.toLocaleString(locale, {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  })}`;
}

export function formatTickerPrice(
  ticker: TickerOverviewDto,
  displayCurrency: DisplayCurrency,
  category: MarketCategory,
): { primary: string; secondary: string | null } {
  const latest = ticker.latest;
  if (!latest) return { primary: "待采集", secondary: null };

  // FX rates and indices read best in their raw native value
  if (category === "macro" && (latest.currency === "CNY" || latest.currency === "JPY")) {
    return { primary: formatRawAmount(latest.price, latest.currency, true), secondary: null };
  }
  if (
    category === "equity" &&
    ticker.label.includes("财经") &&
    (latest.currency === "CNY" || latest.currency === "HKD" || latest.price > 2500)
  ) {
    const isIndex = latest.price > 1000;
    if (isIndex) {
      return {
        primary: latest.price.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
        secondary: latest.currency,
      };
    }
  }

  if (displayCurrency === "CNY") {
    return {
      primary: formatRawAmount(latest.priceCny, "CNY"),
      secondary:
        latest.currency !== "CNY" ? `原始 ${formatRawAmount(latest.price, latest.currency)}` : null,
    };
  }

  if (displayCurrency === "USD") {
    return {
      primary: formatRawAmount(latest.priceUsd, "USD"),
      secondary:
        latest.currency !== "USD" ? `原始 ${formatRawAmount(latest.price, latest.currency)}` : null,
    };
  }

  // native display
  const primary = formatRawAmount(latest.price, latest.currency);
  const secondary =
    latest.currency === "CNY"
      ? `≈${formatRawAmount(latest.priceUsd, "USD")}`
      : `≈${formatRawAmount(latest.priceCny, "CNY")}`;
  return { primary, secondary };
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "尚未更新";
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "尚未更新";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "刚刚";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} 天前`;
}

export function isFxAssetSlug(slug: string): boolean {
  return slug === "usd-cny" || slug === "usd-jpy";
}

export function pickSparklineValues(
  ticker: TickerOverviewDto | undefined,
  displayCurrency: DisplayCurrency,
  isFx = false,
): number[] {
  if (!ticker) return [];
  return ticker.sparkline.map((pt) => {
    if (isFx) return pt.price;
    if (displayCurrency === "USD") return pt.priceUsd;
    if (displayCurrency === "CNY") return pt.priceCny;
    return pt.price;
  });
}
