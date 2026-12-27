import type { MarketCurrency } from "@/lib/db/schema-types";
import type { NotifyMessage } from "@/lib/notify/message";
import { pctChange } from "./stats";

interface Quote {
  price: number;
  currency: MarketCurrency;
  change24hPct: number | null;
  capturedAt: Date;
}

interface Move {
  period: "24 小时" | "较上次报价";
  pct: number;
}

/** Report a new daily range or a sharp move between samples, including reversals. */
export function marketMove(
  point: Quote,
  previous: Quote | undefined,
  threshold: number,
): Move | null {
  if (previous && previous.capturedAt > point.capturedAt) return null;
  const comparable = previous?.currency === point.currency ? previous : undefined;
  if (comparable?.price === point.price) return null;
  const change = point.change24hPct;
  if (change != null && Math.abs(change) >= threshold) {
    // Each further half of a typical large move is news, even on the same day.
    const step = threshold / 2;
    const before = comparable?.change24hPct ?? 0;
    if (
      Math.sign(change) !== Math.sign(before) ||
      Math.floor(Math.abs(change) / step) > Math.floor(Math.abs(before) / step)
    ) {
      return { period: "24 小时", pct: change };
    }
  }
  const jump = pctChange(point.price, comparable?.price ?? null);
  return jump != null && Math.abs(jump) >= threshold ? { period: "较上次报价", pct: jump } : null;
}

export function formatMarketMessage(
  asset: { name: string; slug: string },
  label: string,
  point: Quote,
  move: Move,
): NotifyMessage {
  const slug = encodeURIComponent(asset.slug);
  const price = point.price.toLocaleString("zh-CN", { maximumSignificantDigits: 8 });
  const pct = `${move.pct > 0 ? "+" : ""}${Number(move.pct.toFixed(2))}%`;
  return {
    title: `${asset.name} · ${move.period} ${pct}`,
    body: `最新报价 ${price} ${point.currency} · ${label}`,
    url: `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}/market?asset=${slug}`,
    deepLink: `feedwise://market?asset=${slug}`,
    source: `行情 · ${asset.name}`,
    radarSlot: "instant",
  };
}
