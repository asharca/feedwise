"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import type { AssetOverviewDto, TickerOverviewDto } from "@/lib/market/overview";
import {
  CATEGORY_LABELS,
  type DisplayCurrency,
  formatPct,
  formatRawAmount,
  formatRelativeTime,
  formatTickerPrice,
  isFxAssetSlug,
  pctPillClass,
  pctTextClass,
  pickSparklineValues,
  regionBadgeLabel,
  sourceBadgeLabel,
} from "./market-format";
import { Sparkline } from "./sparkline";

function RangeBar({ ticker }: { ticker: TickerOverviewDto }) {
  const latest = ticker.latest;
  if (!latest || latest.rangeLow == null || latest.rangeHigh == null) return null;
  if (latest.rangeHigh <= latest.rangeLow) return null;

  const span = latest.rangeHigh - latest.rangeLow;
  const pct = Math.max(0, Math.min(100, ((latest.price - latest.rangeLow) / span) * 100));

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[10px] tabular-nums text-muted-foreground">
        <span>{formatRawAmount(latest.rangeLow, latest.currency)}</span>
        <span className="text-[10px] text-muted-foreground/80">
          {latest.listingCount != null ? `${latest.listingCount} 条在售` : "当日区间"}
        </span>
        <span>{formatRawAmount(latest.rangeHigh, latest.currency)}</span>
      </div>
      <div className="relative h-1.5 w-full rounded-full bg-muted">
        <div className="absolute inset-y-0 left-0 right-0 rounded-full bg-gradient-to-r from-emerald-500/20 via-amber-500/25 to-rose-500/25" />
        <div
          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background bg-foreground shadow-xs"
          style={{ left: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export interface MarketAssetCardProps {
  asset: AssetOverviewDto;
  displayCurrency: DisplayCurrency;
  refreshing: boolean;
  onRefresh: (slug: string) => void;
  onSelect: (asset: AssetOverviewDto) => void;
}

export function MarketAssetCard({
  asset,
  displayCurrency,
  refreshing,
  onRefresh,
  onSelect,
}: MarketAssetCardProps) {
  const isFx = isFxAssetSlug(asset.slug);
  const primaryTicker = asset.tickers.find((t) => t.region === "cn") ?? asset.tickers[0];
  const secondaryTickers = asset.tickers.filter((t) => t.id !== primaryTicker?.id);
  const latest = primaryTicker?.latest ?? null;
  const sparkValues = pickSparklineValues(primaryTicker, displayCurrency, isFx);
  const primaryChange = latest?.change24hPct ?? null;
  const priceDisplay = primaryTicker
    ? formatTickerPrice(primaryTicker, displayCurrency, asset.category)
    : { primary: "待采集", secondary: null };

  const sourceText = primaryTicker
    ? sourceBadgeLabel(latest?.sourceName ?? null, primaryTicker.provider)
    : null;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(asset)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(asset);
        }
      }}
      className="group flex flex-col gap-3 rounded-2xl border border-border/70 bg-card p-4 text-left transition hover:border-border hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="truncate text-sm font-semibold tracking-tight">{asset.name}</h2>
            {asset.isCustom && (
              <span className="shrink-0 rounded bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-600 dark:text-sky-400">
                自选
              </span>
            )}
            {asset.cnUsSpreadPct != null && (
              <span
                className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums"
                title="国内折算价相对国际价的价差"
              >
                价差 {formatPct(asset.cnUsSpreadPct)}
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {CATEGORY_LABELS[asset.category]}
            {asset.symbol ? ` · ${asset.symbol}` : ""}
            {typeof asset.specs.msrpCny === "number"
              ? ` · MSRP ¥${asset.specs.msrpCny.toLocaleString("zh-CN")}`
              : typeof asset.specs.msrpUsd === "number"
                ? ` · MSRP $${asset.specs.msrpUsd.toLocaleString("en-US")}`
                : typeof asset.specs.unit === "string"
                  ? ` · ${asset.specs.unit}`
                  : ""}
          </p>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRefresh(asset.slug);
          }}
          disabled={refreshing}
          className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
          title="刷新此标的"
          aria-label={`刷新 ${asset.name}`}
        >
          <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Hero Quote + Sparkline */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold tracking-tight tabular-nums text-foreground">
              {priceDisplay.primary}
            </span>
            {priceDisplay.secondary && (
              <span className="truncate text-[11px] tabular-nums text-muted-foreground">
                {priceDisplay.secondary}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
            <span className={`rounded-md px-1.5 py-0.5 font-medium ${pctPillClass(primaryChange)}`}>
              24H {formatPct(primaryChange)}
            </span>
            {latest?.change7dPct != null && (
              <span className={`font-medium ${pctTextClass(latest.change7dPct)}`}>
                7D {formatPct(latest.change7dPct)}
              </span>
            )}
            {latest?.msrpPremiumPct != null && (
              <span className="text-muted-foreground">溢价 {formatPct(latest.msrpPremiumPct)}</span>
            )}
          </div>
        </div>

        <div className="shrink-0">
          <Sparkline
            values={sparkValues}
            positive={primaryChange == null ? null : primaryChange >= 0}
            width={116}
            height={42}
          />
        </div>
      </div>

      {/* Range bar for primary ticker */}
      {primaryTicker && <RangeBar ticker={primaryTicker} />}

      {/* Secondary region rows (US / JP / Global) */}
      {secondaryTickers.length > 0 && (
        <div className="space-y-1.5 border-t border-border/50 pt-2.5">
          {secondaryTickers.map((ticker) => {
            const p = formatTickerPrice(ticker, displayCurrency, asset.category);
            return (
              <div
                key={ticker.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-muted/35 px-2.5 py-1.5 text-[11px]"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="shrink-0 rounded bg-background px-1.5 py-0.5 font-medium text-foreground">
                    {regionBadgeLabel(ticker.region)}
                  </span>
                  <span className="truncate text-muted-foreground">
                    {ticker.latest?.listingCount != null
                      ? `${ticker.latest.listingCount} 件`
                      : sourceBadgeLabel(ticker.latest?.sourceName ?? null, ticker.provider)}
                  </span>
                  {ticker.sourceUrl && (
                    <a
                      href={ticker.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-muted-foreground/60 hover:text-foreground"
                      title="打开数据源"
                    >
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2 tabular-nums">
                  <span className="font-semibold text-foreground">{p.primary}</span>
                  <span className={`font-medium ${pctTextClass(ticker.latest?.change24hPct)}`}>
                    {formatPct(ticker.latest?.change24hPct ?? null)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Footer: source + update time + external link */}
      <div className="mt-auto flex items-center justify-between gap-2 pt-0.5 text-[11px] text-muted-foreground">
        <div className="flex min-w-0 items-center gap-1.5">
          {primaryTicker && (
            <span className="shrink-0 rounded border border-border/60 bg-background/60 px-1.5 py-0.5 text-[10px] font-medium">
              {regionBadgeLabel(primaryTicker.region)}
            </span>
          )}
          {sourceText && <span className="truncate">{sourceText}</span>}
          {primaryTicker?.sourceUrl && (
            <a
              href={primaryTicker.sourceUrl}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-muted-foreground/60 hover:text-foreground"
              title="查看数据源"
            >
              <ExternalLink className="size-3" />
            </a>
          )}
        </div>
        <span className="shrink-0 tabular-nums">
          {primaryTicker?.lastError && !latest
            ? "抓取失败"
            : formatRelativeTime(latest?.capturedAt ?? primaryTicker?.lastFetchedAt)}
        </span>
      </div>
    </div>
  );
}
