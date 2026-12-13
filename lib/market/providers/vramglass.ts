import { parseHTML } from "linkedom";
import { safeFetch } from "@/lib/net/safe-fetch";
import type { MarketCurrency } from "@/lib/db/schema-types";
import type { QuoteSample } from "./types";

function parseFormattedNumber(raw: string): number | null {
  const num = Number.parseFloat(raw.replace(/,/g, ""));
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Extracts median asking price and 24h change from a VRAMGlass SSR page
 * (supports both English US/eBay USD pages and Chinese CN/Xianyu CNY pages).
 */
export function parseVramGlassHtml(
  html: string,
  currency: MarketCurrency,
  targetHint?: string,
): QuoteSample | null {
  const { document } = parseHTML(html);
  const metaDesc =
    document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "";
  const bodyText = document.body?.textContent?.replace(/\s+/g, " ") ?? "";

  const symbol = currency === "CNY" ? "¥" : "\\$";

  // 1. Prefer meta description (concise, deterministic, e.g. "DDR5-6000 32GB ... ¥2,750" or "RTX 5080 price: $1,990")
  let price: number | null = null;
  if (targetHint && metaDesc) {
    const escaped = targetHint.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const hinted = metaDesc.match(new RegExp(`${escaped}[^¥$]{0,40}${symbol}\\s*([\\d,]+(?:\\.\\d+)?)`, "i"));
    if (hinted?.[1]) price = parseFormattedNumber(hinted[1]);
  }
  if (price == null && metaDesc) {
    const first = metaDesc.match(new RegExp(`${symbol}\\s*([\\d,]+(?:\\.\\d+)?)`));
    if (first?.[1]) price = parseFormattedNumber(first[1]);
  }

  // 2. Fallback to body "当前¥12,450" or "Current $1,990"
  if (price == null) {
    const currentMatch = bodyText.match(
      new RegExp(`(?:当前|Current)\\s*${symbol}\\s*([\\d,]+(?:\\.\\d+)?)`, "i"),
    );
    if (currentMatch?.[1]) price = parseFormattedNumber(currentMatch[1]);
  }

  if (price == null) return null;

  // Extract 24h change percentage if present in body
  let change24hPct: number | null = null;
  const changeMatch = bodyText.match(
    /(?:24\s*小时涨跌幅|24h\s*change)[^+-0-9]{0,16}([+-]?\d+(?:\.\d+)?)\s*%/i,
  );
  if (changeMatch?.[1]) {
    const parsed = Number.parseFloat(changeMatch[1]);
    if (Number.isFinite(parsed)) change24hPct = parsed;
  }

  return {
    price,
    currency,
    change24hPct,
    meta: { source: "vramglass" },
  };
}

/**
 * externalId format:
 *   - "gpu:<slug>:us" -> https://vramglass.com/gpu/<slug> (USD)
 *   - "gpu:<slug>:cn" -> https://vramglass.com/zh/gpu/<slug> (CNY)
 *   - "ram:ddr5-6000-32gb:us" -> https://vramglass.com/ddr5 (USD)
 *   - "ram:ddr5-6000-32gb:cn" -> https://vramglass.com/zh/ddr5 (CNY)
 */
export function resolveVramGlassTarget(externalId: string): {
  url: string;
  currency: MarketCurrency;
  hint?: string;
} {
  const [kind, slug, region] = externalId.split(":");
  const isCn = region === "cn";
  const prefix = isCn ? "https://vramglass.com/zh" : "https://vramglass.com";
  const currency: MarketCurrency = isCn ? "CNY" : "USD";

  if (kind === "gpu" && slug) {
    return { url: `${prefix}/gpu/${encodeURIComponent(slug)}`, currency };
  }
  if (kind === "ram" && slug === "ddr5-6000-32gb") {
    return { url: `${prefix}/ddr5`, currency, hint: "DDR5-6000 32GB" };
  }
  throw new Error(`Unsupported VRAMGlass externalId: ${externalId}`);
}

export async function fetchVramGlassQuote(
  externalId: string,
  fetchFn: typeof safeFetch = safeFetch,
): Promise<QuoteSample> {
  const { url, currency, hint } = resolveVramGlassTarget(externalId);
  const res = await fetchFn(url, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "User-Agent": "Mozilla/5.0 (compatible; Feedwise/1.0)",
    },
  });
  if (!res.ok) throw new Error(`VRAMGlass request failed (HTTP ${res.status})`);
  const html = await res.text();
  const sample = parseVramGlassHtml(html, currency, hint);
  if (!sample) {
    throw new Error(`VRAMGlass price not found in page: ${url}`);
  }
  return {
    ...sample,
    meta: { ...sample.meta, url },
  };
}
