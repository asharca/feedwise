"use client";

import { useState } from "react";
import { Bell, ExternalLink, RefreshCw, Trash2 } from "lucide-react";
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
import { Switch } from "@/components/motion/switch";
import {
  useCreateMarketAlert,
  useDeleteMarketAlert,
  useIngestQuote,
  useMarketAlerts,
  useMarketHistory,
  useNotificationChannels,
  useRefreshMarket,
  useRemoveMarketAsset,
  useToggleMarketAlert,
} from "@/lib/hooks/use-market";
import { useRecordVisit } from "@/lib/hooks/use-record-visit";
import type { AssetOverviewDto } from "@/lib/market/overview";
import type { MarketAlertKind, MarketCurrency, MarketRegion } from "@/lib/db/schema-types";
import { toast } from "@/lib/toast";
import { InteractivePriceChart } from "./interactive-price-chart";
import {
  ALERT_KIND_LABELS,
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

const tabOptions: Array<{ value: "chart" | "alerts" | "manual"; label: string }> = [
  { value: "chart", label: "走势与对比" },
  { value: "alerts", label: "到价提醒" },
  { value: "manual", label: "手动录入" },
];

interface MarketDetailDialogProps {
  asset: AssetOverviewDto | null;
  displayCurrency: DisplayCurrency;
  onClose: () => void;
}

export function MarketDetailDialog({ asset, displayCurrency, onClose }: MarketDetailDialogProps) {
  const [tab, setTab] = useState<"chart" | "alerts" | "manual">("chart");
  const [range, setRange] = useState<"24h" | "7d" | "30d" | "90d">("30d");
  const [chartMode, setChartMode] = useState<"price" | "pct">("price");

  // Manual quote state
  const [manualPrice, setManualPrice] = useState("");
  const [manualRegion, setManualRegion] = useState<MarketRegion>("cn");
  const [manualCurrency, setManualCurrency] = useState<MarketCurrency>("CNY");

  // Alert creation state
  const [alertKind, setAlertKind] = useState<MarketAlertKind>("price_below");
  const [alertThreshold, setAlertThreshold] = useState("");
  const [alertCurrency, setAlertCurrency] = useState<MarketCurrency>("CNY");
  const [alertRegion, setAlertRegion] = useState<string>("all");
  const [alertChannelId, setAlertChannelId] = useState("");

  const history = useMarketHistory(asset?.slug ?? null, range);
  useRecordVisit("marketAsset", asset?.slug);
  const alertsQuery = useMarketAlerts();
  const channelsQuery = useNotificationChannels();
  const refreshMutation = useRefreshMarket();
  const ingestMutation = useIngestQuote();
  const createAlertMutation = useCreateMarketAlert();
  const toggleAlertMutation = useToggleMarketAlert();
  const deleteAlertMutation = useDeleteMarketAlert();
  const removeAssetMutation = useRemoveMarketAsset();

  const assetAlerts = (alertsQuery.data ?? []).filter(
    (a) => a.assetSlug === asset?.slug && (a.enabled || !a.auto),
  );
  const channels = channelsQuery.data ?? [];
  const selectedChannelId = alertChannelId || channels[0]?.id || "";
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

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset) return;
    const threshold = Number.parseFloat(alertThreshold);
    if (!Number.isFinite(threshold)) return;
    if (!selectedChannelId) {
      toast.error("请先在设置中配置至少一个通知渠道");
      return;
    }
    createAlertMutation.mutate(
      {
        assetSlug: asset.slug,
        region: alertRegion === "all" ? null : (alertRegion as MarketRegion),
        kind: alertKind,
        threshold,
        currency: alertCurrency,
        channelIds: [selectedChannelId],
        cooldownMinutes: 360,
      },
      {
        onSuccess: () => {
          setAlertThreshold("");
          toast.success("已创建到价提醒");
        },
        onError: (err) => toast.error(`创建失败：${err.message}`),
      },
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
                    {assetAlerts.length > 0 ? ` · ${assetAlerts.length} 条提醒` : ""}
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

            {tab === "alerts" && (
              <div className="space-y-4">
                {assetAlerts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border/70 p-6 text-center text-xs text-muted-foreground">
                    <Bell className="mx-auto mb-2 size-5 opacity-40" />
                    当前标的尚未配置到价提醒
                  </div>
                ) : (
                  <div className="space-y-2">
                    {assetAlerts.map((alert) => (
                      <div
                        key={alert.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium">
                            {ALERT_KIND_LABELS[alert.kind]}{" "}
                            <span className="tabular-nums font-semibold">
                              {alert.kind.startsWith("pct_") ||
                              alert.kind === "msrp_premium_below" ||
                              alert.kind === "cn_us_spread_above"
                                ? `${alert.threshold}%`
                                : `${alert.currency} ${alert.threshold}`}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            {alert.region ? regionBadgeLabel(alert.region) : "任意地区"} · 冷却{" "}
                            {alert.cooldownMinutes} 分钟
                            {alert.lastTriggeredAt
                              ? ` · 上次触发 ${formatRelativeTime(alert.lastTriggeredAt)}`
                              : ""}
                          </div>
                        </div>
                        {alert.auto ? (
                          <span className="shrink-0 text-[11px] text-muted-foreground">
                            自动生成 · 在「设置 → 规则」中管理
                          </span>
                        ) : (
                          <div className="flex shrink-0 items-center gap-3">
                            <Switch
                              checked={alert.enabled}
                              onCheckedChange={(enabled) =>
                                toggleAlertMutation.mutate({ id: alert.id, enabled })
                              }
                              ariaLabel="切换提醒开关"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                deleteAlertMutation.mutate(alert.id, {
                                  onSuccess: () => toast.success("已删除提醒"),
                                })
                              }
                              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-rose-500"
                              aria-label="删除提醒"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={handleCreateAlert}
                  className="space-y-3 rounded-xl border bg-muted/30 p-3.5"
                >
                  <div className="text-xs font-medium">新建到价 / 涨跌提醒</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <SelectField
                      aria-label="告警条件"
                      value={alertKind}
                      onChange={(e) => setAlertKind(e.target.value as MarketAlertKind)}
                    >
                      {(Object.keys(ALERT_KIND_LABELS) as MarketAlertKind[]).map((k) => (
                        <option key={k} value={k}>
                          {ALERT_KIND_LABELS[k]}
                        </option>
                      ))}
                    </SelectField>
                    <Input
                      type="number"
                      step="any"
                      placeholder={
                        alertKind.startsWith("pct_") ||
                        alertKind.includes("spread") ||
                        alertKind.includes("msrp")
                          ? "输入百分比（如 5）"
                          : "输入目标价格"
                      }
                      aria-label="阈值"
                      value={alertThreshold}
                      onChange={(val) => setAlertThreshold(val)}
                      classNames={{ field: "h-10 rounded-lg bg-background", input: "text-xs" }}
                      required
                    />
                    <SelectField
                      aria-label="币种"
                      value={alertCurrency}
                      onChange={(e) => setAlertCurrency(e.target.value as MarketCurrency)}
                    >
                      <option value="CNY">CNY (¥)</option>
                      <option value="USD">USD ($)</option>
                      <option value="JPY">JPY (¥)</option>
                      <option value="HKD">HKD (HK$)</option>
                    </SelectField>
                    <SelectField
                      aria-label="监控地区"
                      value={alertRegion}
                      onChange={(e) => setAlertRegion(e.target.value)}
                    >
                      <option value="all">任意地区</option>
                      <option value="cn">国内 (CN)</option>
                      <option value="us">美国 (US)</option>
                      <option value="jp">日本 (JP)</option>
                      <option value="hk">港股 (HK)</option>
                      <option value="global">全球</option>
                    </SelectField>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <SelectField
                      aria-label="通知渠道"
                      value={selectedChannelId}
                      onChange={(e) => setAlertChannelId(e.target.value)}
                      className="min-w-[180px] flex-1"
                    >
                      {channels.length === 0 ? (
                        <option value="">暂无通知渠道（请前往设置添加）</option>
                      ) : (
                        channels.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.type})
                          </option>
                        ))
                      )}
                    </SelectField>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={createAlertMutation.isPending || channels.length === 0}
                    >
                      {createAlertMutation.isPending ? "创建中…" : "添加提醒"}
                    </Button>
                  </div>
                </form>
              </div>
            )}

            {tab === "manual" && (
              <form
                onSubmit={handleManualSubmit}
                className="space-y-3 rounded-xl border bg-muted/30 p-4"
              >
                <div className="text-xs font-medium">补充 / 录入实时报价</div>
                <p className="text-[11px] text-muted-foreground">
                  录入的报价将作为 Webhook / 手动数据源持久化，并立即参与 24H/7D 与到价提醒计算。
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
