import { parseHTML } from "linkedom";
import { safeFetch } from "@/lib/net/safe-fetch";
import type { QuoteSample } from "./types";

export interface TrendForceRow {
  item: string;
  sessionAverage: number;
  sessionChangePct: number | null;
}

export interface TrendForceRichRow extends TrendForceRow {
  dailyHigh: number | null;
  dailyLow: number | null;
}

function parseNumberCell(text: string): number | null {
  const cleaned = text.replace(/[,$\s]/g, "").trim();
  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = Number.parseFloat(match[0]);
  return Number.isFinite(num) ? num : null;
}

function parseChangeCell(text: string): number | null {
  const cleaned = text.replace(/\s+/g, " ").trim();
  const match = cleaned.match(/([+-]?\d+(?:\.\d+)?)\s*%/);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  if (!Number.isFinite(num)) return null;
  if (cleaned.includes("▼") && num > 0) return -num;
  return num;
}

/**
 * Parses TrendForce / DRAMeXchange spot price HTML tables including high/low range
 * (covers DRAM Spot, Module Spot, GDDR Spot, and NAND Flash / SSD Spot tables).
 */
export function parseTrendForceRichHtml(html: string): Map<string, TrendForceRichRow> {
  const { document } = parseHTML(html);
  const results = new Map<string, TrendForceRichRow>();

  for (const table of document.querySelectorAll("table")) {
    const headers = Array.from(
      table.querySelectorAll("thead th, tr:first-child th, tr:first-child td"),
    ).map((cell) => cell.textContent?.replace(/\s+/g, " ").trim().toLowerCase() ?? "");
    const avgIdx = headers.findIndex((h) => h.includes("session average") || h === "average");
    if (avgIdx < 0) continue;
    const changeIdx = headers.findIndex(
      (h) => h.includes("session change") || h.includes("average change"),
    );
    const highIdx = headers.findIndex(
      (h) =>
        h.includes("daily high") ||
        h.includes("weekly high") ||
        h.includes("session high") ||
        h === "high",
    );
    const lowIdx = headers.findIndex(
      (h) =>
        h.includes("daily low") ||
        h.includes("weekly low") ||
        h.includes("session low") ||
        h === "low",
    );

    const rows = Array.from(table.querySelectorAll("tbody tr, tr"));
    for (const row of rows) {
      const cells = Array.from(row.querySelectorAll("td")).map(
        (td) => td.textContent?.replace(/\s+/g, " ").trim() ?? "",
      );
      if (cells.length <= avgIdx) continue;
      const item = cells[0];
      if (!item || item.toLowerCase() === "item") continue;
      const avg = parseNumberCell(cells[avgIdx]);
      if (avg == null || avg <= 0) continue;
      const change = changeIdx >= 0 && cells[changeIdx] ? parseChangeCell(cells[changeIdx]) : null;
      const dailyHigh = highIdx >= 0 && cells[highIdx] ? parseNumberCell(cells[highIdx]) : null;
      const dailyLow = lowIdx >= 0 && cells[lowIdx] ? parseNumberCell(cells[lowIdx]) : null;
      if (!results.has(item)) {
        results.set(item, {
          item,
          sessionAverage: avg,
          sessionChangePct: change,
          dailyHigh,
          dailyLow,
        });
      }
    }
  }

  return results;
}

/**
 * Parses TrendForce / DRAMeXchange spot price HTML tables
 * (covers DRAM Spot Price, Module Spot Price, GDDR Spot Price).
 */
export function parseTrendForceHtml(html: string): Map<string, TrendForceRow> {
  const rich = parseTrendForceRichHtml(html);
  const results = new Map<string, TrendForceRow>();
  for (const [key, row] of rich.entries()) {
    results.set(key, {
      item: row.item,
      sessionAverage: row.sessionAverage,
      sessionChangePct: row.sessionChangePct,
    });
  }
  return results;
}

const TRENDFORCE_DRAM_URL = "https://www.trendforce.com/price/dram/dram_spot";
const TRENDFORCE_FLASH_URL = "https://www.trendforce.com/price/flash/flash_spot";
const CACHE_TTL_MS = 60_000;
const pageCache = new Map<string, { expiresAt: number; table: Map<string, TrendForceRichRow> }>();

async function loadTrendForceTable(
  url: string,
  fetchFn: typeof safeFetch,
): Promise<Map<string, TrendForceRichRow>> {
  const useCache = fetchFn === safeFetch;
  if (useCache) {
    const cached = pageCache.get(url);
    if (cached && cached.expiresAt > Date.now()) return cached.table;
  }

  const res = await fetchFn(url, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "User-Agent": "Mozilla/5.0 (compatible; Feedwise/1.0)",
    },
  });
  if (!res.ok) throw new Error(`TrendForce request failed (HTTP ${res.status})`);
  const html = await res.text();
  const table = parseTrendForceRichHtml(html);

  if (useCache) {
    pageCache.set(url, { expiresAt: Date.now() + CACHE_TTL_MS, table });
  }
  return table;
}

/**
 * Fetches official DRAMeXchange / TrendForce spot price (USD).
 * Prefix externalId with `flash:` to query NAND Flash / SSD spot table.
 */
export async function fetchTrendForceQuote(
  externalId: string,
  fetchFn: typeof safeFetch = safeFetch,
): Promise<QuoteSample> {
  const isFlash = externalId.startsWith("flash:");
  const itemName = isFlash ? externalId.slice("flash:".length) : externalId;
  const url = isFlash ? TRENDFORCE_FLASH_URL : TRENDFORCE_DRAM_URL;
  const table = await loadTrendForceTable(url, fetchFn);

  const exact = table.get(itemName);
  const matched =
    exact ??
    Array.from(table.values()).find((row) =>
      row.item.toLowerCase().includes(itemName.toLowerCase()),
    );

  if (!matched) {
    throw new Error(`TrendForce item not found: ${itemName}`);
  }

  const meta: Record<string, unknown> = {
    source: isFlash ? "trendforce_flash" : "trendforce",
    item: matched.item,
    url,
  };
  if (matched.dailyLow != null) meta.rangeLow = matched.dailyLow;
  if (matched.dailyHigh != null) meta.rangeHigh = matched.dailyHigh;

  return {
    price: matched.sessionAverage,
    currency: "USD",
    change24hPct: matched.sessionChangePct,
    meta,
  };
}
