import { parseHTML } from "linkedom";
import { safeFetch } from "@/lib/net/safe-fetch";
import type { MarketCurrency } from "@/lib/db/schema-types";
import type { HistoricalPointSample, QuoteSample } from "./types";

function parseFormattedNumber(raw: string): number | null {
  const num = Number.parseFloat(raw.replace(/,/g, ""));
  return Number.isFinite(num) && num > 0 ? num : null;
}

function currencySymbolPattern(currency: MarketCurrency): string {
  if (currency === "CNY" || currency === "JPY") return "¥";
  if (currency === "EUR") return "€";
  if (currency === "HKD") return "HK\\$";
  return "\\$";
}

function extractPriceRange(
  metaDesc: string,
  currency: MarketCurrency,
): { rangeLow: number | null; rangeHigh: number | null } {
  const sym = currencySymbolPattern(currency);
  const re = new RegExp(
    `(?:价格区间为?|価格帯は?|range(?:\\s+is)?)\\s*${sym}\\s*([\\d,]+(?:\\.\\d+)?)\\s*(?:–|—|-|~|〜|to)\\s*${sym}\\s*([\\d,]+(?:\\.\\d+)?)`,
    "i",
  );
  const match = metaDesc.match(re);
  if (!match) return { rangeLow: null, rangeHigh: null };
  const low = parseFormattedNumber(match[1]);
  const high = parseFormattedNumber(match[2]);
  if (low == null || high == null || low > high) return { rangeLow: null, rangeHigh: null };
  return { rangeLow: low, rangeHigh: high };
}

function extractListingCount(bodyText: string, panelText?: string): number | null {
  const source = panelText || bodyText;
  const match = source.match(/(\d{1,5})\s*(?:件商品|条挂单|条在售|listings?|件の出品|件)/i);
  if (!match?.[1]) return null;
  const count = Number.parseInt(match[1], 10);
  return Number.isFinite(count) && count > 0 ? count : null;
}

function extractKlinePoints(
  root: { querySelector: (sel: string) => { textContent: string | null } | null },
  currency: MarketCurrency,
  currentPrice: number,
): HistoricalPointSample[] {
  const scriptEl = root.querySelector("script[data-kline-points]");
  const raw = scriptEl?.textContent?.trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { p?: unknown };
    if (!Array.isArray(parsed.p)) return [];
    const valid: Array<{ ts: number; val: number; count: number }> = [];
    for (const entry of parsed.p) {
      if (!Array.isArray(entry) || entry.length < 2) continue;
      const ts = Number(entry[0]);
      const val = Number(entry[1]);
      const count = entry.length >= 3 ? Number(entry[2]) : 1;
      if (!Number.isFinite(ts) || !Number.isFinite(val) || val <= 0) continue;
      valid.push({ ts, val, count: Number.isFinite(count) ? count : 1 });
    }
    if (!valid.length) return [];

    // Group by UTC day keeping the latest non-zero-listing point (or latest point)
    const byDay = new Map<string, { ts: number; val: number; count: number }>();
    for (const item of valid) {
      const day = new Date(item.ts * 1000).toISOString().slice(0, 10);
      const prev = byDay.get(day);
      if (!prev || item.count > 0 || (prev.count === 0 && item.ts >= prev.ts)) {
        byDay.set(day, item);
      }
    }

    const daily = Array.from(byDay.values())
      .sort((a, b) => a.ts - b.ts)
      .slice(-90);
    if (!daily.length) return [];

    // VRAMGlass kline points are always stored in USD; scale proportionally to native currency
    const lastUsd = daily[daily.length - 1].val;
    const scale = currency === "USD" ? 1 : lastUsd > 0 ? currentPrice / lastUsd : 1;

    return daily.map((d) => ({
      capturedAt: new Date(d.ts * 1000),
      price: Number((d.val * scale).toFixed(2)),
      currency,
      meta: { source: "vramglass", listingCount: d.count > 0 ? d.count : undefined },
    }));
  } catch {
    return [];
  }
}

/**
 * Extracts median asking price, 24h change, price range, listing count, and
 * embedded 90-day history (`data-kline-points`) from a VRAMGlass SSR page
 * (supports US USD, CN CNY, and JP JPY pages).
 */
export function parseVramGlassHtml(
  html: string,
  currency: MarketCurrency,
  targetHint?: string,
  panel?: "desktop" | "server",
): QuoteSample | null {
  const { document } = parseHTML(html);
  const metaDesc =
    document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "";
  const panelEl = panel ? document.querySelector(`[data-kind-panel="${panel}"]`) : null;
  const fallbackPanel =
    !panelEl && targetHint ? document.querySelector('[data-kind-panel="desktop"]') : null;
  const activePanel = panelEl ?? fallbackPanel;
  const bodyText = document.body?.textContent?.replace(/\s+/g, " ") ?? "";
  const panelText = activePanel?.textContent?.replace(/\s+/g, " ") ?? "";

  const symbol = currencySymbolPattern(currency);

  // 1. Prefer meta description (concise, deterministic)
  let price: number | null = null;
  if (targetHint && metaDesc) {
    const escaped = targetHint.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const hinted = metaDesc.match(
      new RegExp(`${escaped}[^¥$€]{0,40}${symbol}\\s*([\\d,]+(?:\\.\\d+)?)`, "i"),
    );
    if (hinted?.[1]) price = parseFormattedNumber(hinted[1]);
  }
  if (price == null && metaDesc) {
    const first = metaDesc.match(new RegExp(`${symbol}\\s*([\\d,]+(?:\\.\\d+)?)`));
    if (first?.[1]) price = parseFormattedNumber(first[1]);
  }

  // 2. Fallback to panel / body "当前¥12,450" or "Current $1,990"
  if (price == null) {
    const searchText = panelText || bodyText;
    const currentMatch = searchText.match(
      new RegExp(`(?:当前|Current|現在)\\s*${symbol}\\s*([\\d,]+(?:\\.\\d+)?)`, "i"),
    );
    if (currentMatch?.[1]) price = parseFormattedNumber(currentMatch[1]);
  }

  if (price == null) return null;

  // Extract 24h change percentage if present in body
  let change24hPct: number | null = null;
  const changeSource = panelText || bodyText;
  const changeMatch = changeSource.match(
    /(?:24\s*小时涨跌幅|24h\s*change|24\s*時間変化)[^+-0-9]{0,16}([+-]?\d+(?:\.\d+)?)\s*%/i,
  );
  if (changeMatch?.[1]) {
    const parsed = Number.parseFloat(changeMatch[1]);
    if (Number.isFinite(parsed)) change24hPct = parsed;
  }

  const { rangeLow, rangeHigh } = extractPriceRange(metaDesc, currency);
  const listingCount = extractListingCount(bodyText, panelText);
  const history = extractKlinePoints(activePanel ?? document, currency, price);

  // Fallback 1-day % change from embedded history when missing from body text
  if (change24hPct == null && history.length >= 2) {
    const latest = history[history.length - 1].price;
    const prev = history[history.length - 2].price;
    if (prev > 0) {
      change24hPct = Number((((latest - prev) / prev) * 100).toFixed(2));
    }
  }

  const meta: Record<string, unknown> = { source: "vramglass" };
  if (rangeLow != null) meta.rangeLow = rangeLow;
  if (rangeHigh != null) meta.rangeHigh = rangeHigh;
  if (listingCount != null) meta.listingCount = listingCount;

  return {
    price,
    currency,
    change24hPct,
    meta,
    history: history.length ? history : undefined,
  };
}

/**
 * externalId format:
 *   - "gpu:<slug>:us" -> https://vramglass.com/gpu/<slug> (USD)
 *   - "gpu:<slug>:cn" -> https://vramglass.com/zh/gpu/<slug> (CNY)
 *   - "gpu:<slug>:jp" -> https://vramglass.com/ja/gpu/<slug> (JPY)
 *   - "ram:ddr5-6000-32gb:us|cn|jp" -> .../ddr5 (desktop panel)
 *   - "ram:ddr5-5600-32gb-rdimm:us|cn|jp" -> .../ddr5 (server panel)
 *   - "ram:ddr4-3200-32gb:us|cn|jp" -> .../ddr4 (desktop panel)
 */
export function resolveVramGlassTarget(externalId: string): {
  url: string;
  currency: MarketCurrency;
  hint?: string;
  panel?: "desktop" | "server";
} {
  const [kind, slug, region] = externalId.split(":");
  const prefix =
    region === "cn"
      ? "https://vramglass.com/zh"
      : region === "jp"
        ? "https://vramglass.com/ja"
        : "https://vramglass.com";
  const currency: MarketCurrency = region === "cn" ? "CNY" : region === "jp" ? "JPY" : "USD";

  if (kind === "gpu" && slug) {
    return { url: `${prefix}/gpu/${encodeURIComponent(slug)}`, currency };
  }
  if (kind === "ram" && slug === "ddr5-6000-32gb") {
    return { url: `${prefix}/ddr5`, currency, hint: "DDR5-6000 32GB" };
  }
  if (kind === "ram" && slug === "ddr5-5600-32gb-rdimm") {
    return { url: `${prefix}/ddr5`, currency, hint: "DDR5-5600 32GB", panel: "server" };
  }
  if (kind === "ram" && slug === "ddr4-3200-32gb") {
    return { url: `${prefix}/ddr4`, currency, hint: "DDR4-3200 32GB", panel: "desktop" };
  }
  throw new Error(`Unsupported VRAMGlass externalId: ${externalId}`);
}

export async function fetchVramGlassQuote(
  externalId: string,
  fetchFn: typeof safeFetch = safeFetch,
): Promise<QuoteSample> {
  const { url, currency, hint, panel } = resolveVramGlassTarget(externalId);
  const res = await fetchFn(url, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "User-Agent": "Mozilla/5.0 (compatible; Feedwise/1.0)",
    },
  });
  if (!res.ok) throw new Error(`VRAMGlass request failed (HTTP ${res.status})`);
  const html = await res.text();
  const sample = parseVramGlassHtml(html, currency, hint, panel);
  if (!sample) {
    throw new Error(`VRAMGlass price not found in page: ${url}`);
  }
  return {
    ...sample,
    meta: { ...sample.meta, url },
  };
}
