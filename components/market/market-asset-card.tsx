"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import type { AssetOverviewDto } from "@/lib/market/overview";
import { Sparkline } from "./sparkline";

function formatPct(val: number | null) {
  if (val == null) return "—";
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(2)}%`;
}

function pctClass(val: number | null) {
  if (val == null) return "text-muted-foreground";
  if (val > 0) return "text-emerald-600 dark:text-emerald-400";
  if (val < 0) return "text-rose-600 dark:text-rose-400";
  return "text-muted-foreground";
}

function regionBadge(region: string) {
  if (region === "cn") return "国内";
  if (region === "us") return "国际 · US";
  if (region === "global") return "全球";
  return region.toUpperCase();
}

export interface MarketAssetCardProps {
  asset: AssetOverviewDto;
  refreshing: boolean;
  onRefresh: (slug: string) => void;
  onSelect: (asset: AssetOverviewDto) => void;
}

export function MarketAssetCard({
  asset,
  refreshing,
  onRefresh,
  onSelect,
}: MarketAssetCardProps) {
  const primaryTicker = asset.tickers[0];
  const sparkValues = (primaryTicker?.sparkline ?? []).map((p) => p.priceCny);
  const primaryChange = primaryTicker?.latest?.change24hPct ?? null;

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
      className="group flex flex-col gap-3 rounded-xl border border-border/70 bg-card p-4 text-left transition hover:border-border hover:shadow-xs"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-sm font-semibold">{asset.name}</h2>
            {asset.cnUsSpreadPct != null && (
              <span
                className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                title="国内折算价相对国际价的价差"
              >
                国内外价差 {formatPct(asset.cnUsSpreadPct)}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {asset.category === "crypto"
              ? "虚拟币"
              : asset.category === "gpu"
                ? "显卡"
                : "内存"}
            {typeof asset.specs.msrpCny === "number"
              ? ` · 国行 MSRP ¥${asset.specs.msrpCny.toLocaleString("zh-CN")}`
              : typeof asset.specs.msrpUsd === "number"
                ? ` · MSRP $${asset.specs.msrpUsd.toLocaleString("en-US")}`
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
          className="rounded-md p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
          title="刷新此标的"
          aria-label={`刷新 ${asset.name}`}
        >
          <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="space-y-2.5">
        {asset.tickers.map((ticker) => (
          <div
            key={ticker.id}
            className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs">
                <span className="rounded bg-background px-1.5 py-0.5 font-medium text-foreground">
                  {regionBadge(ticker.region)}
                </span>
                <span className="truncate text-muted-foreground">{ticker.label}</span>
                {ticker.sourceUrl && (
                  <a
                    href={ticker.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="text-muted-foreground/70 hover:text-foreground"
                    title="查看官方数据源"
                  >
                    <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
              {ticker.lastError && !ticker.latest && (
                <p className="mt-1 truncate text-[11px] text-rose-600 dark:text-rose-400">
                  抓取失败：{ticker.lastError}
                </p>
              )}
            </div>

            <div className="shrink-0 text-right">
              {ticker.latest ? (
                <>
                  <div className="text-sm font-semibold tabular-nums">
                    {ticker.latest.currency === "CNY"
                      ? `¥${ticker.latest.priceCny.toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`
                      : `$${ticker.latest.priceUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })}`}
                  </div>
                  <div className="flex items-center justify-end gap-1.5 text-[11px] tabular-nums">
                    <span className="text-muted-foreground">
                      {ticker.latest.currency === "CNY"
                        ? `≈$${ticker.latest.priceUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}`
                        : `≈¥${ticker.latest.priceCny.toLocaleString("zh-CN", { maximumFractionDigits: 0 })}`}
                    </span>
                    <span className={pctClass(ticker.latest.change24hPct)}>
                      {formatPct(ticker.latest.change24hPct)}
                    </span>
                  </div>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">待采集</span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-auto flex items-center justify-between pt-1">
        <span className="text-[11px] text-muted-foreground">
          {primaryTicker?.latest?.msrpPremiumPct != null
            ? `相对 MSRP ${formatPct(primaryTicker.latest.msrpPremiumPct)}`
            : "点击查看历史走势"}
        </span>
        <Sparkline
          values={sparkValues}
          positive={primaryChange == null ? null : primaryChange >= 0}
        />
      </div>
    </div>
  );
}
