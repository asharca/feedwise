"use client";

import { useState } from "react";
import { RefreshCw, TrendingUp, X } from "lucide-react";
import { SidebarToggle } from "@/components/layout/sidebar-toggle";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/motion/button";
import { MarketAssetCard } from "@/components/market/market-asset-card";
import { Sparkline } from "@/components/market/sparkline";
import {
  useIngestQuote,
  useMarketHistory,
  useMarketOverview,
  useRefreshMarket,
} from "@/lib/hooks/use-market";
import type { AssetOverviewDto } from "@/lib/market/overview";
import type { MarketCategory, MarketCurrency, MarketRegion } from "@/lib/db/schema-types";

const categoryOptions: Array<{ value: MarketCategory | "all"; label: string }> = [
  { value: "all", label: "全部" },
  { value: "crypto", label: "虚拟币" },
  { value: "gpu", label: "显卡" },
  { value: "ram", label: "内存" },
];

const regionOptions: Array<{ value: "all" | "intl" | "cn"; label: string }> = [
  { value: "all", label: "全部地区" },
  { value: "intl", label: "国际" },
  { value: "cn", label: "国内" },
];

const rangeOptions: Array<{ value: "24h" | "7d" | "30d" | "90d"; label: string }> = [
  { value: "24h", label: "24H" },
  { value: "7d", label: "7天" },
  { value: "30d", label: "30天" },
  { value: "90d", label: "90天" },
];

export default function MarketPage() {
  const [category, setCategory] = useState<MarketCategory | "all">("all");
  const [region, setRegion] = useState<"all" | "intl" | "cn">("all");
  const [selected, setSelected] = useState<AssetOverviewDto | null>(null);
  const [historyRange, setHistoryRange] = useState<"24h" | "7d" | "30d" | "90d">("30d");

  // Manual quote ingest state
  const [manualPrice, setManualPrice] = useState("");
  const [manualRegion, setManualRegion] = useState<MarketRegion>("cn");
  const [manualCurrency, setManualCurrency] = useState<MarketCurrency>("CNY");

  const overview = useMarketOverview(category, region);
  const history = useMarketHistory(selected?.slug ?? null, historyRange);
  const refreshMutation = useRefreshMarket();
  const ingestMutation = useIngestQuote();

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const price = Number.parseFloat(manualPrice);
    if (!Number.isFinite(price) || price <= 0) return;
    ingestMutation.mutate(
      {
        slug: selected.slug,
        region: manualRegion,
        currency: manualCurrency,
        price,
      },
      {
        onSuccess: () => setManualPrice(""),
      },
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border/60 px-4">
        <SidebarToggle className="size-11 md:hidden" />
        <TrendingUp aria-hidden="true" className="size-4 text-emerald-600 dark:text-emerald-400" />
        <h1 className="text-base font-semibold">行情监控</h1>
        <span className="ml-2 hidden text-xs text-muted-foreground sm:inline">
          虚拟币 · 国际/国内显卡与内存价格波动
          {overview.data ? ` · USD/CNY ${overview.data.fxRates.CNY.toFixed(2)}` : ""}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={refreshMutation.isPending}
            onClick={() => refreshMutation.mutate(undefined)}
          >
            <RefreshCw
              className={`mr-1.5 size-3.5 ${refreshMutation.isPending ? "animate-spin" : ""}`}
            />
            立即抓取
          </Button>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="space-y-5 p-4 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Segmented
                value={category}
                options={categoryOptions}
                onChange={setCategory}
                aria-label="行情分类"
              />
              <Segmented
                value={region}
                options={regionOptions}
                onChange={setRegion}
                aria-label="地区筛选"
              />
            </div>
            <span className="text-xs text-muted-foreground">
              {overview.isLoading
                ? "正在加载行情…"
                : `共 ${overview.data?.assets.length ?? 0} 个标的`}
            </span>
          </div>

          {overview.error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-600 dark:text-rose-400"
            >
              行情加载失败：{overview.error.message}
            </div>
          )}

          {overview.data && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {overview.data.assets.map((asset) => (
                <MarketAssetCard
                  key={asset.id}
                  asset={asset}
                  refreshing={
                    refreshMutation.isPending &&
                    (refreshMutation.variables === undefined ||
                      refreshMutation.variables === asset.slug)
                  }
                  onRefresh={(slug) => refreshMutation.mutate(slug)}
                  onSelect={setSelected}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border bg-background p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{selected.name}</h2>
                <p className="text-xs text-muted-foreground">
                  历史走势对比 · 可直接录入自定义国内/国际报价
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="关闭"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2">
              <Segmented
                value={historyRange}
                options={rangeOptions}
                onChange={setHistoryRange}
                aria-label="历史时间范围"
              />
            </div>

            <div className="mt-4 space-y-3">
              {history.isLoading && (
                <p className="py-6 text-center text-xs text-muted-foreground">加载历史数据中…</p>
              )}
              {history.data?.series.map((s) => (
                <div
                  key={s.tickerId}
                  className="flex items-center justify-between gap-4 rounded-xl border bg-card p-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{s.label}</div>
                    <div className="text-xs text-muted-foreground">
                      {s.points.length} 个采样点
                      {s.points.length > 0
                        ? ` · 最新 ¥${s.points[s.points.length - 1].priceCny.toLocaleString("zh-CN")} / $${s.points[s.points.length - 1].priceUsd.toLocaleString("en-US")}`
                        : ""}
                    </div>
                  </div>
                  <Sparkline
                    values={s.points.map((p) => p.priceCny)}
                    width={180}
                    height={40}
                  />
                </div>
              ))}
            </div>

            <form
              onSubmit={handleManualSubmit}
              className="mt-5 space-y-3 rounded-xl border bg-muted/30 p-3.5"
            >
              <div className="text-xs font-medium">补充 / 录入实时报价</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <select
                  value={manualRegion}
                  onChange={(e) => setManualRegion(e.target.value as MarketRegion)}
                  className="rounded-md border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="cn">国内 (CN)</option>
                  <option value="us">国际 (US)</option>
                  <option value="global">全球</option>
                </select>
                <select
                  value={manualCurrency}
                  onChange={(e) => setManualCurrency(e.target.value as MarketCurrency)}
                  className="rounded-md border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="CNY">CNY (¥)</option>
                  <option value="USD">USD ($)</option>
                </select>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="输入价格"
                  value={manualPrice}
                  onChange={(e) => setManualPrice(e.target.value)}
                  className="rounded-md border bg-background px-2.5 py-1.5 text-xs"
                  required
                />
                <Button type="submit" size="sm" disabled={ingestMutation.isPending}>
                  {ingestMutation.isPending ? "保存中…" : "录入"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
