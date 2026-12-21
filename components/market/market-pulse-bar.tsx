"use client";

import type { AssetOverviewDto } from "@/lib/market/overview";
import { formatPct, formatTickerPrice, isFxAssetSlug, pctTextClass } from "./market-format";

interface MarketPulseBarProps {
  fxRates: { USD: number; CNY: number; EUR: number; JPY: number; HKD?: number };
  assets: AssetOverviewDto[];
  onSelect: (asset: AssetOverviewDto) => void;
}

const PULSE_SLUGS = ["btc", "nvda", "nasdaq", "gold", "rtx-5090", "sse"];

export function MarketPulseBar({ fxRates, assets, onSelect }: MarketPulseBarProps) {
  const bySlug = new Map(assets.map((a) => [a.slug, a]));
  const benchmarks = PULSE_SLUGS.map((slug) => bySlug.get(slug)).filter(
    (a): a is AssetOverviewDto => Boolean(a),
  );

  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
      {/* Live FX pill */}
      <div className="flex shrink-0 items-center gap-2.5 rounded-xl border border-border/60 bg-muted/40 px-3 py-2 text-[11px] tabular-nums">
        <span className="font-semibold text-muted-foreground">汇率</span>
        <span>
          <span className="text-muted-foreground">USD/CNY </span>
          <strong className="font-semibold">{fxRates.CNY.toFixed(2)}</strong>
        </span>
        <span className="text-border">|</span>
        <span>
          <span className="text-muted-foreground">USD/JPY </span>
          <strong className="font-semibold">{fxRates.JPY.toFixed(1)}</strong>
        </span>
        {fxRates.HKD != null && (
          <>
            <span className="text-border">|</span>
            <span>
              <span className="text-muted-foreground">USD/HKD </span>
              <strong className="font-semibold">{fxRates.HKD.toFixed(2)}</strong>
            </span>
          </>
        )}
      </div>

      {/* Benchmark pills */}
      {benchmarks.map((asset) => {
        const ticker = asset.tickers.find((t) => t.region === "cn") ?? asset.tickers[0];
        if (!ticker?.latest) return null;
        const { primary } = formatTickerPrice(
          ticker,
          isFxAssetSlug(asset.slug) ? "native" : "native",
          asset.category,
        );
        const change = ticker.latest.change24hPct;
        return (
          <button
            key={asset.id}
            type="button"
            onClick={() => onSelect(asset)}
            className="flex shrink-0 items-center gap-2 rounded-xl border border-border/60 bg-card px-3 py-2 text-left text-[11px] transition hover:border-border hover:bg-muted/30"
          >
            <span className="font-semibold text-foreground">{asset.symbol || asset.name}</span>
            <span className="font-medium tabular-nums text-foreground/90">{primary}</span>
            <span className={`font-medium tabular-nums ${pctTextClass(change)}`}>
              {formatPct(change)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
