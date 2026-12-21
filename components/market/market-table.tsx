"use client";

import { useMemo, useState } from "react";
import { ArrowUpDown, RefreshCw } from "lucide-react";
import type { AssetOverviewDto } from "@/lib/market/overview";
import {
  CATEGORY_LABELS,
  type DisplayCurrency,
  formatPct,
  formatRawAmount,
  formatRelativeTime,
  formatTickerPrice,
  isFxAssetSlug,
  pctTextClass,
  pickSparklineValues,
  regionBadgeLabel,
} from "./market-format";
import { Sparkline } from "./sparkline";

type SortKey = "default" | "price" | "change24h" | "change7d" | "change30d";

interface MarketTableProps {
  assets: AssetOverviewDto[];
  displayCurrency: DisplayCurrency;
  refreshingSlug: string | null;
  refreshingAll: boolean;
  onRefresh: (slug: string) => void;
  onSelect: (asset: AssetOverviewDto) => void;
}

export function MarketTable({
  assets,
  displayCurrency,
  refreshingSlug,
  refreshingAll,
  onRefresh,
  onSelect,
}: MarketTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const sorted = useMemo(() => {
    if (sortKey === "default") return assets;
    const list = [...assets];
    list.sort((a, b) => {
      const ta = a.tickers.find((t) => t.region === "cn") ?? a.tickers[0];
      const tb = b.tickers.find((t) => t.region === "cn") ?? b.tickers[0];
      let va = -Infinity;
      let vb = -Infinity;
      if (sortKey === "price") {
        va = ta?.latest?.priceCny ?? -Infinity;
        vb = tb?.latest?.priceCny ?? -Infinity;
      } else if (sortKey === "change24h") {
        va = ta?.latest?.change24hPct ?? -Infinity;
        vb = tb?.latest?.change24hPct ?? -Infinity;
      } else if (sortKey === "change7d") {
        va = ta?.latest?.change7dPct ?? -Infinity;
        vb = tb?.latest?.change7dPct ?? -Infinity;
      } else if (sortKey === "change30d") {
        va = ta?.latest?.change30dPct ?? -Infinity;
        vb = tb?.latest?.change30dPct ?? -Infinity;
      }
      if (va === vb) return 0;
      return sortDir === "asc" ? va - vb : vb - va;
    });
    return list;
  }, [assets, sortKey, sortDir]);

  const SortHeader = ({ label, id }: { label: string; id: SortKey }) => (
    <button
      type="button"
      onClick={() => toggleSort(id)}
      className="inline-flex items-center gap-1 hover:text-foreground"
    >
      {label}
      <ArrowUpDown className={`size-3 ${sortKey === id ? "text-foreground" : "opacity-40"}`} />
    </button>
  );

  return (
    <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card">
      <table className="w-full min-w-[780px] border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-border/60 bg-muted/30 text-[11px] font-medium text-muted-foreground">
            <th className="px-4 py-2.5">标的</th>
            <th className="px-3 py-2.5">分类 / 地区</th>
            <th className="px-3 py-2.5 text-right">
              <SortHeader label="最新价" id="price" />
            </th>
            <th className="px-3 py-2.5 text-right">
              <SortHeader label="24H" id="change24h" />
            </th>
            <th className="px-3 py-2.5 text-right">
              <SortHeader label="7D" id="change7d" />
            </th>
            <th className="px-3 py-2.5 text-right">
              <SortHeader label="30D" id="change30d" />
            </th>
            <th className="px-3 py-2.5 text-right">区间 / 价差</th>
            <th className="px-3 py-2.5 text-center">走势</th>
            <th className="px-3 py-2.5 text-right">更新</th>
            <th className="px-3 py-2.5 text-right">操作</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {sorted.map((asset) => {
            const primary = asset.tickers.find((t) => t.region === "cn") ?? asset.tickers[0];
            const latest = primary?.latest ?? null;
            const isFx = isFxAssetSlug(asset.slug);
            const price = primary
              ? formatTickerPrice(primary, displayCurrency, asset.category)
              : { primary: "待采集", secondary: null };
            const sparkValues = pickSparklineValues(primary, displayCurrency, isFx);
            const spinning = refreshingAll || refreshingSlug === asset.slug;

            return (
              <tr
                key={asset.id}
                onClick={() => onSelect(asset)}
                className="cursor-pointer transition hover:bg-muted/35"
              >
                <td className="px-4 py-2.5">
                  <div className="font-semibold text-foreground">{asset.name}</div>
                  {asset.symbol && (
                    <div className="text-[11px] text-muted-foreground">{asset.symbol}</div>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <div className="text-foreground/90">{CATEGORY_LABELS[asset.category]}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {asset.tickers.map((t) => regionBadgeLabel(t.region)).join(" / ")}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <div className="font-semibold text-foreground">{price.primary}</div>
                  {price.secondary && (
                    <div className="text-[10px] text-muted-foreground">{price.secondary}</div>
                  )}
                </td>
                <td
                  className={`px-3 py-2.5 text-right font-medium tabular-nums ${pctTextClass(latest?.change24hPct)}`}
                >
                  {formatPct(latest?.change24hPct)}
                </td>
                <td
                  className={`px-3 py-2.5 text-right font-medium tabular-nums ${pctTextClass(latest?.change7dPct)}`}
                >
                  {formatPct(latest?.change7dPct)}
                </td>
                <td
                  className={`px-3 py-2.5 text-right font-medium tabular-nums ${pctTextClass(latest?.change30dPct)}`}
                >
                  {formatPct(latest?.change30dPct)}
                </td>
                <td className="px-3 py-2.5 text-right text-[11px] tabular-nums text-muted-foreground">
                  {asset.cnUsSpreadPct != null
                    ? `价差 ${formatPct(asset.cnUsSpreadPct)}`
                    : latest?.rangeLow != null && latest?.rangeHigh != null
                      ? `${formatRawAmount(latest.rangeLow, latest.currency)}–${formatRawAmount(latest.rangeHigh, latest.currency)}`
                      : "—"}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex justify-center">
                    <Sparkline
                      values={sparkValues}
                      positive={latest?.change24hPct == null ? null : latest.change24hPct >= 0}
                      width={88}
                      height={26}
                    />
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right text-[11px] tabular-nums text-muted-foreground">
                  {formatRelativeTime(latest?.capturedAt ?? primary?.lastFetchedAt)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRefresh(asset.slug);
                    }}
                    disabled={spinning}
                    className="inline-flex rounded-md p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
                    aria-label={`刷新 ${asset.name}`}
                  >
                    <RefreshCw className={`size-3.5 ${spinning ? "animate-spin" : ""}`} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
