"use client";

import { useMemo, useState } from "react";
import { LayoutGrid, Plus, RefreshCw, Search, Table2, TrendingUp } from "lucide-react";
import { SidebarToggle } from "@/components/layout/sidebar-toggle";
import { Segmented } from "@/components/ui/segmented";
import { Input } from "@/components/motion/input";
import { Button } from "@/components/motion/button";
import { MarketAssetCard } from "@/components/market/market-asset-card";
import { MarketTable } from "@/components/market/market-table";
import { MarketPulseBar } from "@/components/market/market-pulse-bar";
import { MarketDetailDialog } from "@/components/market/market-detail-dialog";
import { AddMarketAssetDialog } from "@/components/market/add-market-asset-dialog";
import type { DisplayCurrency } from "@/components/market/market-format";
import { useMarketOverview, useRefreshMarket } from "@/lib/hooks/use-market";
import type { AssetOverviewDto } from "@/lib/market/overview";
import type { MarketCategory } from "@/lib/db/schema-types";
import { toast } from "@/lib/toast";

const categoryOptions: Array<{ value: MarketCategory | "all"; label: string }> = [
  { value: "all", label: "全部" },
  { value: "crypto", label: "虚拟币" },
  { value: "gpu", label: "显卡" },
  { value: "ram", label: "内存" },
  { value: "storage", label: "存储" },
  { value: "equity", label: "股票指数" },
  { value: "macro", label: "宏观汇率" },
];

const regionOptions: Array<{ value: "all" | "intl" | "cn"; label: string }> = [
  { value: "all", label: "全部地区" },
  { value: "intl", label: "国际" },
  { value: "cn", label: "国内/港股" },
];

const currencyOptions: Array<{ value: DisplayCurrency; label: string }> = [
  { value: "native", label: "原始" },
  { value: "CNY", label: "¥CNY" },
  { value: "USD", label: "$USD" },
];

export default function MarketPage() {
  const [category, setCategory] = useState<MarketCategory | "all">("all");
  const [region, setRegion] = useState<"all" | "intl" | "cn">("all");
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrency>("native");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [query, setQuery] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const overview = useMarketOverview(category, region);
  const pulseOverview = useMarketOverview("all", "all");
  const refreshMutation = useRefreshMarket();

  const filteredAssets = useMemo(() => {
    const list = overview.data?.assets ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.symbol ?? "").toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q),
    );
  }, [overview.data?.assets, query]);

  const selectedAsset: AssetOverviewDto | null = useMemo(() => {
    if (!selectedSlug) return null;
    return (
      overview.data?.assets.find((a) => a.slug === selectedSlug) ??
      pulseOverview.data?.assets.find((a) => a.slug === selectedSlug) ??
      null
    );
  }, [selectedSlug, overview.data?.assets, pulseOverview.data?.assets]);

  const handleRefreshAll = () => {
    const id = toast.loading("正在抓取最新行情…");
    refreshMutation.mutate(undefined, {
      onSuccess: (res) => {
        if (res.failed > 0) {
          toast.warning(`已刷新 ${res.succeeded}/${res.total} 个数据源（${res.failed} 个失败）`, {
            id,
          });
        } else {
          toast.success(`已刷新全部 ${res.succeeded} 个数据源`, { id });
        }
      },
      onError: (err) => toast.error(`抓取失败：${err.message}`, { id }),
    });
  };

  const handleRefreshOne = (slug: string) => {
    refreshMutation.mutate(slug, {
      onSuccess: (res) => {
        if (res.failed > 0) {
          toast.warning(`刷新完成，但有 ${res.failed} 个数据源失败`);
        } else {
          toast.success("已更新最新报价");
        }
      },
      onError: (err) => toast.error(`刷新失败：${err.message}`),
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border/60 px-4">
        <SidebarToggle className="size-11 md:hidden" />
        <TrendingUp aria-hidden="true" className="size-4 text-emerald-600 dark:text-emerald-400" />
        <h1 className="text-base font-semibold">行情看板</h1>
        <span className="ml-1 hidden text-xs text-muted-foreground lg:inline">
          加密资产 · 显卡内存与闪存现货 · 科技股指与宏观汇率
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="mr-1 size-3.5" />
            添加标的
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={refreshMutation.isPending}
            onClick={handleRefreshAll}
          >
            <RefreshCw
              className={`mr-1.5 size-3.5 ${refreshMutation.isPending ? "animate-spin" : ""}`}
            />
            全部刷新
          </Button>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="space-y-4 p-4 md:p-6">
          {/* Top Macro & FX Pulse Bar */}
          {pulseOverview.data && (
            <MarketPulseBar
              fxRates={pulseOverview.data.fxRates}
              assets={pulseOverview.data.assets}
              onSelect={(asset) => setSelectedSlug(asset.slug)}
            />
          )}

          {/* Filter & Display Toolbar */}
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-2.5 overflow-x-auto pb-0.5">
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

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-44">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="搜索名称/代码"
                  aria-label="搜索行情标的"
                  value={query}
                  onChange={setQuery}
                  classNames={{
                    field: "h-9 rounded-lg bg-background pl-8 pr-2",
                    input: "text-xs",
                  }}
                />
              </div>
              <Segmented
                value={
                  currencyOptions.some((o) => o.value === displayCurrency)
                    ? displayCurrency
                    : "native"
                }
                options={currencyOptions}
                onChange={setDisplayCurrency}
                aria-label="计价币种"
              />
              <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`rounded-md p-1.5 transition ${
                    viewMode === "grid"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  aria-label="卡片视图"
                  title="卡片视图"
                >
                  <LayoutGrid className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`rounded-md p-1.5 transition ${
                    viewMode === "table"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  aria-label="表格视图"
                  title="表格视图"
                >
                  <Table2 className="size-3.5" />
                </button>
              </div>
              <span className="text-xs tabular-nums text-muted-foreground">
                {overview.isLoading ? "加载中…" : `${filteredAssets.length} 项`}
              </span>
            </div>
          </div>

          {overview.error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-600 dark:text-rose-400"
            >
              行情加载失败：{overview.error.message}
            </div>
          )}

          {overview.isLoading && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-44 animate-pulse rounded-2xl border border-border/60 bg-muted/30"
                />
              ))}
            </div>
          )}

          {overview.data && filteredAssets.length === 0 && (
            <div className="rounded-2xl border border-dashed border-border/70 p-10 text-center text-sm text-muted-foreground">
              没有匹配当前筛选条件的行情标的
            </div>
          )}

          {overview.data && filteredAssets.length > 0 && viewMode === "grid" && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredAssets.map((asset) => (
                <MarketAssetCard
                  key={asset.id}
                  asset={asset}
                  displayCurrency={displayCurrency}
                  refreshing={
                    refreshMutation.isPending &&
                    (refreshMutation.variables === undefined ||
                      refreshMutation.variables === asset.slug)
                  }
                  onRefresh={handleRefreshOne}
                  onSelect={(a) => setSelectedSlug(a.slug)}
                />
              ))}
            </div>
          )}

          {overview.data && filteredAssets.length > 0 && viewMode === "table" && (
            <MarketTable
              assets={filteredAssets}
              displayCurrency={displayCurrency}
              refreshingSlug={
                refreshMutation.isPending ? (refreshMutation.variables ?? null) : null
              }
              refreshingAll={refreshMutation.isPending && refreshMutation.variables === undefined}
              onRefresh={handleRefreshOne}
              onSelect={(a) => setSelectedSlug(a.slug)}
            />
          )}
        </div>
      </main>

      <MarketDetailDialog
        asset={selectedAsset}
        displayCurrency={displayCurrency}
        onClose={() => setSelectedSlug(null)}
      />

      <AddMarketAssetDialog open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}
