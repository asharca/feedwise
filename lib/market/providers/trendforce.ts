import { parseHTML } from "linkedom";
import { safeFetch } from "@/lib/net/safe-fetch";
import type { QuoteSample } from "./types";

export interface TrendForceRow {
  item: string;
  sessionAverage: number;
  sessionChangePct: number | null;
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
 * Parses TrendForce / DRAMeXchange spot price HTML tables
 * (covers DRAM Spot Price, Module Spot Price, GDDR Spot Price).
 */
export function parseTrendForceHtml(html: string): Map<string, TrendForceRow> {
  const { document } = parseHTML(html);
  const results = new Map<string, TrendForceRow>();

  for (const table of document.querySelectorAll("table")) {
    const headers = Array.from(table.querySelectorAll("thead th, tr:first-child th, tr:first-child td")).map(
      (cell) => cell.textContent?.replace(/\s+/g, " ").trim().toLowerCase() ?? "",
    );
    const avgIdx = headers.findIndex((h) => h.includes("session average"));
    if (avgIdx < 0) continue;
    const changeIdx = headers.findIndex(
      (h) => h.includes("session change") || h.includes("average change"),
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
      if (!results.has(item)) {
        results.set(item, { item, sessionAverage: avg, sessionChangePct: change });
      }
    }
  }

  return results;
}

const TRENDFORCE_URL = "https://www.trendforce.com/price/dram/dram_spot";

/**
 * Fetches official DRAMeXchange / TrendForce spot price (USD).
 */
export async function fetchTrendForceQuote(
  itemName: string,
  fetchFn: typeof safeFetch = safeFetch,
): Promise<QuoteSample> {
  const res = await fetchFn(TRENDFORCE_URL, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "User-Agent": "Mozilla/5.0 (compatible; Feedwise/1.0)",
    },
  });
  if (!res.ok) throw new Error(`TrendForce request failed (HTTP ${res.status})`);
  const html = await res.text();
  const table = parseTrendForceHtml(html);

  const exact = table.get(itemName);
  const matched =
    exact ??
    Array.from(table.values()).find((row) =>
      row.item.toLowerCase().includes(itemName.toLowerCase()),
    );

  if (!matched) {
    throw new Error(`TrendForce item not found: ${itemName}`);
  }

  return {
    price: matched.sessionAverage,
    currency: "USD",
    change24hPct: matched.sessionChangePct,
    meta: { source: "trendforce", item: matched.item, url: TRENDFORCE_URL },
  };
}
