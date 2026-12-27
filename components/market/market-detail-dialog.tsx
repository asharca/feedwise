"use client";

import { useState } from "react";
import { ExternalLink, RefreshCw, Star, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { SelectField } from "@/components/ui/select";
import { Input } from "@/components/motion/input";
import { Button } from "@/components/motion/button";
import {
  useChangeMarketInterest,
  useIngestQuote,
  useMarketHistory,
  useMarketInterest,
  useRefreshMarket,
  useRemoveMarketAsset,
} from "@/lib/hooks/use-market";
import { useRecordVisit } from "@/lib/hooks/use-record-visit";
import type { AssetOverviewDto } from "@/lib/market/overview";
import type { MarketCurrency, MarketRegion } from "@/lib/db/schema-types";
import { toast } from "@/lib/toast";
import { InteractivePriceChart } from "./interactive-price-chart";
import {
  CATEGORY_LABELS,
  type DisplayCurrency,
  formatPct,
  formatRawAmount,
  formatRelativeTime,
  isFxAssetSlug,
  pctTextClass,
  regionBadgeLabel,
  sourceBadgeLabel,
} from "./market-format";

const rangeOptions: Array<{ value: "24h" | "7d" | "30d" | "90d"; label: string }> = [
  { value: "24h", label: "24H" },
  { value: "7d", label: "7天" },
  { value: "30d", label: "30天" },
  { value: "90d", label: "90天" },
];

const tabOptions: Array<{ value: "chart" | "manual"; label: string }> = [
  { value: "chart", label: "走势与对比" },
  { value: "manual", label: "手动录入" },
];

interface MarketDetailDialogProps {
  asset: AssetOverviewDto | null;
  displayCurrency: DisplayCurrency;
  onClose: () => void;
}

export function MarketDetailDialog({ asset, displayCurrency, onClose }: MarketDetailDialogProps) {
  const [tab, setTab] = useState<"chart" | "manual">("chart");
  const [range, setRange] = useState<"24h" | "7d" | "30d" | "90d">("30d");
  const [chartMode, setChartMode] = useState<"price" | "pct">("price");

  // Manual quote state
  const [manualPrice, setManualPrice] = useState("");
  const [manualRegion, setManualRegion] = useState<MarketRegion>("cn");
  const [manualCurrency, setManualCurrency] = useState<MarketCurrency>("CNY");

  const history = useMarketHistory(asset?.slug ?? null, range);
  useRecordVisit("marketAsset", asset?.slug);
  const { data: interest, error: interestError, refetch } = useMarketInterest(asset?.slug ?? null);
  const feedback = useChangeMarketInterest();
  const refreshMutation = useRefreshMarket();
  const ingestMutation = useIngestQuote();
  const removeAssetMutation = useRemoveMarketAsset();
  const isFx = asset ? isFxAssetSlug(asset.slug) : false;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset) return;
    const price = Number.parseFloat(manualPrice);
    if (!Number.isFinite(price) || price <= 0) return;
    ingestMutation.mutate(
      {
        slug: asset.slug,
        region: manualRegion,
        currency: manualCurrency,
        price,
      },
      {
        onSuccess: () => {
          setManualPrice("");
          toast.success("已记录报价");
        },
        onError: (err) => toast.error(`录入失败：${err.message}`),
      },
    );
  };

  const handleFeedback = (action: "follow" | "unfollow" | "dismiss" | "restore") => {
    if (!asset) return;
    feedback.mutate(
      { slug: asset.slug, action },
      { onError: (err) => toast.error(`保存失败：${err.message}`) },
    );
  };

  const handleRemoveAsset = () => {
    if (!asset) return;
    removeAssetMutation.mutate(asset.slug, {
      onSuccess: (res) => {
        toast.success(res.outcome === "deleted" ? "已删除自选标的" : "已隐藏该默认标的");
        onClose();
      },
      onError: (err) => toast.error(`操作失败：${err.message}`),
    });
  };

  const hasMultiSeries = (history.data?.series.filter((s) => s.points.length >= 2).length ?? 0) > 1;

  return (
    <Dialog
      open={asset !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto">
        {asset && (
          <>
            <DialogHeader>
              <div className="flex items-start justify-between gap-3 pr-6">
                <div className="min-w-0">
                  <DialogTitle className="flex items-center gap-2">
                    <span className="truncate">{asset.name}</span>
                    {asset.symbol && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-normal text-muted-foreground">
                        {asset.symbol}
                      </span>
                    )}
                  </DialogTitle>
                  <DialogDescription className="mt-1">
                    {CATEGORY_LABELS[asset.category]}
                    {asset.cnUsSpreadPct != null
                      ? ` · 国内外价差 ${formatPct(asset.cnUsSpreadPct)}`
                      : ""}
                  </DialogDescription>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={refreshMutation.isPending}
                    onClick={() =>
                      refreshMutation.mutate(asset.slug, {
                        onSuccess: () => toast.success("已刷新最新报价"),
                        onError: (err) => toast.error(`刷新失败：${err.message}`),
                      })
                    }
                  >
                    <RefreshCw
                      className={`mr-1.5 size-3.5 ${refreshMutation.isPending ? "animate-spin" : ""}`}
                    />
                    刷新
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={removeAssetMutation.isPending}
                    onClick={handleRemoveAsset}
                    title={asset.isCustom ? "删除自选标的" : "隐藏此标的"}
                  >
                    <Trash2 className="size-3.5 text-rose-500" />
                  </Button>
                </div>
              </div>
            </DialogHeader>

            {interest && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {interest.excluded ? (
                  <>
                    <span>已不再推送这个标的的行情</span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={feedback.isPending}
                      onClick={() => handleFeedback("restore")}
                    >
                      恢复推荐
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={feedback.isPending}
                      aria-pressed={interest.followed}
                      onClick={() => handleFeedback(interest.followed ? "unfollow" : "follow")}
                    >
                      <Star
                        className={`mr-1 size-3.5 ${interest.followed ? "fill-current" : ""}`}
                      />
                      {interest.followed ? "取消关注" : "关注标的"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={feedback.isPending}
                      onClick={() => handleFeedback("dismiss")}
                    >
                      不感兴趣
                    </Button>
                    <span>开启即时提醒后，关注或常看的标的有明显涨跌时会通知你。</span>
                  </>
                )}
              </div>
            )}
            {interestError && (
              <button type="button" onClick={() => refetch()} className="text-xs">
                无法读取关注状态，点击重试
              </button>
            )}

            <Segmented value={tab} options={tabOptions} onChange={setTab} aria-label="详情标签" />

            {tab === "chart" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Segmented
                    value={range}
                    options={rangeOptions}
                    onChange={setRange}
                    aria-label="历史时间范围"
                  />
                  {hasMultiSeries && (
                    <Segmented
                      value={chartMode}
                      options={[
                        { value: "price", label: "价格" },
                        { value: "pct", label: "归一化 %" },
                      ]}
                      onChange={setChartMode}
                      aria-label="图表模式"
                    />
                  )}
                </div>

                {history.isLoading ? (
                  <div className="flex h-[240px] items-center justify-center rounded-xl border border-dashed text-xs text-muted-foreground">
                    正在加载历史曲线…
                  </div>
                ) : (
                  <InteractivePriceChart
                    series={history.data?.series ?? []}
                    mode={hasMultiSeries ? chartMode : "price"}
                    displayCurrency={displayCurrency}
                    isFx={isFx}
                    height={250}
                  />
                )}

                {/* Per-source breakdown */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">数据源明细</div>
                  {asset.tickers.map((t) => {
                    const l = t.latest;
                    return (
                      <div
                        key={t.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-background px-1.5 py-0.5 text-[11px] font-medium">
                              {regionBadgeLabel(t.region)}
                            </span>
                            <span className="font-medium">{t.label}</span>
                            {t.sourceUrl && (
                              <a
                                href={t.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-muted-foreground hover:text-foreground"
                              >
                                <ExternalLink className="size-3.5" />
                              </a>
                            )}
                          </div>
                          <div className="mt-1 text-[11px] text-muted-foreground">
                            {sourceBadgeLabel(l?.sourceName ?? null, t.provider)} · 更新于{" "}
                            {formatRelativeTime(l?.capturedAt ?? t.lastFetchedAt)}
                            {l?.listingCount != null ? ` · ${l.listingCount} 条挂单` : ""}
                            {l?.rangeLow != null && l?.rangeHigh != null
                              ? ` · 区间 ${formatRawAmount(l.rangeLow, l.currency)}–${formatRawAmount(l.rangeHigh, l.currency)}`
                              : ""}
                          </div>
                          {t.lastError && (
                            <div className="mt-1 text-[11px] text-rose-500">
                              最近异常：{t.lastError}
                            </div>
                          )}
                        </div>
                        <div className="text-right tabular-nums">
                          {l ? (
                            <>
                              <div className="text-sm font-semibold">
                                {formatRawAmount(l.price, l.currency, isFx)}
                              </div>
                              <div className="flex items-center justify-end gap-2 text-[11px]">
                                <span className={pctTextClass(l.change24hPct)}>
                                  24H {formatPct(l.change24hPct)}
                                </span>
                                <span className={pctTextClass(l.change7dPct)}>
                                  7D {formatPct(l.change7dPct)}
                                </span>
                              </div>
                            </>
                          ) : (
                            <span className="text-muted-foreground">待采集</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === "manual" && (
              <form
                onSubmit={handleManualSubmit}
                className="space-y-3 rounded-xl border bg-muted/30 p-4"
              >
                <div className="text-xs font-medium">补充 / 录入实时报价</div>
                <p className="text-[11px] text-muted-foreground">
                  录入的报价会保存在手动数据源中，参与涨跌幅计算。
                </p>
                <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-4">
                  <SelectField
                    aria-label="地区"
                    value={manualRegion}
                    onChange={(e) => setManualRegion(e.target.value as MarketRegion)}
                  >
                    <option value="cn">国内 (CN)</option>
                    <option value="us">美国 (US)</option>
                    <option value="jp">日本 (JP)</option>
                    <option value="hk">港股 (HK)</option>
                    <option value="global">全球</option>
                  </SelectField>
                  <SelectField
                    aria-label="币种"
                    value={manualCurrency}
                    onChange={(e) => setManualCurrency(e.target.value as MarketCurrency)}
                  >
                    <option value="CNY">CNY (¥)</option>
                    <option value="USD">USD ($)</option>
                    <option value="JPY">JPY (¥)</option>
                    <option value="HKD">HKD (HK$)</option>
                  </SelectField>
                  <Input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="输入价格"
                    aria-label="报价金额"
                    value={manualPrice}
                    onChange={(val) => setManualPrice(val)}
                    classNames={{ field: "h-10 rounded-lg bg-background", input: "text-xs" }}
                    required
                  />
                  <Button type="submit" size="sm" disabled={ingestMutation.isPending}>
                    {ingestMutation.isPending ? "保存中…" : "录入"}
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
