"use client";

import { useState } from "react";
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
import { useCreateMarketAsset } from "@/lib/hooks/use-market";
import type {
  MarketCategory,
  MarketCurrency,
  MarketProvider,
  MarketRegion,
} from "@/lib/db/schema-types";
import { toast } from "@/lib/toast";

interface PresetItem {
  label: string;
  category: MarketCategory;
  name: string;
  symbol: string;
  provider: MarketProvider;
  externalId: string;
  region?: MarketRegion;
  currency?: MarketCurrency;
}

const PRESETS: PresetItem[] = [
  {
    label: "Apple (AAPL)",
    category: "equity",
    name: "Apple 苹果",
    symbol: "AAPL",
    provider: "finance",
    externalId: "AAPL",
  },
  {
    label: "Microsoft (MSFT)",
    category: "equity",
    name: "Microsoft 微软",
    symbol: "MSFT",
    provider: "finance",
    externalId: "MSFT",
  },
  {
    label: "Tesla (TSLA)",
    category: "equity",
    name: "Tesla 特斯拉",
    symbol: "TSLA",
    provider: "finance",
    externalId: "TSLA",
  },
  {
    label: "腾讯 (0700.HK)",
    category: "equity",
    name: "腾讯控股",
    symbol: "0700.HK",
    provider: "finance",
    externalId: "0700.HK",
    region: "hk",
    currency: "HKD",
  },
  {
    label: "Dogecoin (DOGE)",
    category: "crypto",
    name: "Dogecoin",
    symbol: "DOGE",
    provider: "crypto",
    externalId: "DOGE",
  },
  {
    label: "XRP",
    category: "crypto",
    name: "XRP",
    symbol: "XRP",
    provider: "crypto",
    externalId: "XRP",
  },
  {
    label: "RTX 4070S (CN)",
    category: "gpu",
    name: "GeForce RTX 4070 Super",
    symbol: "RTX 4070S",
    provider: "vramglass",
    externalId: "gpu:rtx-4070-super:cn",
    region: "cn",
    currency: "CNY",
  },
  {
    label: "白银期货 (SI=F)",
    category: "macro",
    name: "COMEX 白银期货",
    symbol: "SI=F",
    provider: "finance",
    externalId: "SI=F",
  },
];

const sourceOptions: Array<{ value: MarketProvider; label: string }> = [
  { value: "finance", label: "股票/指数/宏观" },
  { value: "crypto", label: "虚拟币" },
  { value: "vramglass", label: "显卡/内存" },
  { value: "webhook", label: "手动录入" },
];

interface AddMarketAssetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddMarketAssetDialog({ open, onOpenChange }: AddMarketAssetDialogProps) {
  const [provider, setProvider] = useState<MarketProvider>("finance");
  const [category, setCategory] = useState<MarketCategory>("equity");
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [externalId, setExternalId] = useState("");
  const [region, setRegion] = useState<MarketRegion>("cn");
  const [currency, setCurrency] = useState<MarketCurrency>("CNY");
  const [initialPrice, setInitialPrice] = useState("");

  const createMutation = useCreateMarketAsset();

  const reset = () => {
    setName("");
    setSymbol("");
    setExternalId("");
    setInitialPrice("");
  };

  const applyPreset = (p: PresetItem) => {
    setProvider(p.provider);
    setCategory(p.category);
    setName(p.name);
    setSymbol(p.symbol);
    setExternalId(p.externalId);
    if (p.region) setRegion(p.region);
    if (p.currency) setCurrency(p.currency);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = initialPrice ? Number.parseFloat(initialPrice) : undefined;
    createMutation.mutate(
      {
        provider,
        category,
        name: name.trim(),
        symbol: symbol.trim() || undefined,
        externalId: provider === "webhook" ? undefined : externalId.trim(),
        region: provider === "webhook" ? region : undefined,
        currency: provider === "webhook" ? currency : undefined,
        initialPrice: provider === "webhook" ? parsedPrice : undefined,
      },
      {
        onSuccess: (res) => {
          const backfilled = res?.backfilled ?? 0;
          toast.success(backfilled > 0 ? `已添加并回填 ${backfilled} 个历史点` : "已添加自选标的");
          reset();
          onOpenChange(false);
        },
        onError: (err) => toast.error(err.message),
      },
    );
  };

  const placeholderId =
    provider === "finance"
      ? "如 AAPL / MSFT / 0700.HK / 600519.SS / ^DJI"
      : provider === "crypto"
        ? "如 DOGE / XRP / BNB / SUI"
        : "如 gpu:rtx-4070-super:cn 或 ram:ddr5-6000-32gb:jp";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>添加自定义标的</DialogTitle>
          <DialogDescription>
            提交前会实时校验数据源有效性，并自动回填最近 90 天历史走势曲线。
          </DialogDescription>
        </DialogHeader>

        {/* Quick presets */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-muted-foreground">快捷预设</div>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.externalId}
                type="button"
                onClick={() => applyPreset(p)}
                className="rounded-lg border border-border/70 bg-muted/40 px-2 py-1 text-[11px] transition hover:border-border hover:bg-muted"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <Segmented
          value={provider}
          options={sourceOptions}
          onChange={(val) => {
            setProvider(val);
            if (val === "crypto") setCategory("crypto");
            else if (val === "vramglass") setCategory("gpu");
            else if (val === "finance") setCategory("equity");
          }}
          aria-label="数据源类型"
        />

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input
              placeholder="标的显示名称"
              aria-label="标的显示名称"
              value={name}
              onChange={setName}
              classNames={{ field: "h-10 rounded-lg bg-background", input: "text-xs" }}
              required
            />
            <SelectField
              aria-label="分类"
              value={category}
              onChange={(e) => setCategory(e.target.value as MarketCategory)}
            >
              <option value="equity">股票与指数</option>
              <option value="crypto">虚拟币</option>
              <option value="gpu">显卡</option>
              <option value="ram">内存</option>
              <option value="storage">存储</option>
              <option value="macro">宏观与汇率</option>
            </SelectField>
          </div>

          {provider !== "webhook" ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Input
                  placeholder={placeholderId}
                  aria-label="数据源标识"
                  value={externalId}
                  onChange={setExternalId}
                  classNames={{ field: "h-10 rounded-lg bg-background", input: "text-xs" }}
                  required
                />
              </div>
              <Input
                placeholder="简称（可选）"
                aria-label="简称"
                value={symbol}
                onChange={setSymbol}
                classNames={{ field: "h-10 rounded-lg bg-background", input: "text-xs" }}
              />
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <SelectField
                aria-label="地区"
                value={region}
                onChange={(e) => setRegion(e.target.value as MarketRegion)}
              >
                <option value="cn">国内</option>
                <option value="us">美国</option>
                <option value="jp">日本</option>
                <option value="hk">港股</option>
                <option value="global">全球</option>
              </SelectField>
              <SelectField
                aria-label="币种"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as MarketCurrency)}
              >
                <option value="CNY">CNY</option>
                <option value="USD">USD</option>
                <option value="JPY">JPY</option>
                <option value="HKD">HKD</option>
              </SelectField>
              <Input
                type="number"
                step="any"
                min="0"
                placeholder="初始价格"
                aria-label="初始价格"
                value={initialPrice}
                onChange={setInitialPrice}
                classNames={{ field: "h-10 rounded-lg bg-background", input: "text-xs" }}
                required
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" size="sm" disabled={createMutation.isPending}>
              {createMutation.isPending ? "校验并添加中…" : "验证并添加"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
