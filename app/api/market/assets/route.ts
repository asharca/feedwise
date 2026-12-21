import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import {
  getMarketAssetBySlug,
  upsertMarketAsset,
  upsertMarketTicker,
} from "@/lib/db/queries/market";
import { ensureDefaultMarketCatalog } from "@/lib/market/catalog";
import { backfillTickerHistory, recordMarketQuote } from "@/lib/market/ingest";
import { fetchTickerSample } from "@/lib/market/providers";
import { inferFinanceCurrency } from "@/lib/market/providers/finance";
import { resolveVramGlassTarget } from "@/lib/market/providers/vramglass";
import type { MarketCurrency, MarketProvider, MarketRegion } from "@/lib/db/schema-types";

const CreateAssetSchema = z.object({
  category: z.enum(["crypto", "gpu", "ram", "storage", "equity", "macro"]),
  name: z.string().trim().min(1).max(80),
  symbol: z.string().trim().max(32).optional(),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,60}$/)
    .optional(),
  provider: z.enum(["crypto", "finance", "vramglass", "trendforce", "webhook"]),
  externalId: z.string().trim().min(1).max(120).optional(),
  region: z.enum(["global", "cn", "us", "eu", "jp", "hk"]).optional(),
  currency: z.enum(["USD", "CNY", "EUR", "JPY", "HKD"]).optional(),
  label: z.string().trim().max(120).optional(),
  initialPrice: z.number().positive().optional(),
  subtitle: z.string().trim().max(80).optional(),
});

function toSlug(raw: string): string {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || `asset-${Date.now().toString(36)}`;
}

function defaultLabel(provider: MarketProvider, region: MarketRegion): string {
  if (provider === "crypto") return "全球现货 (OKX/Binance)";
  if (provider === "finance") return "Yahoo / 腾讯财经";
  if (provider === "trendforce") return "国际官方 (TrendForce)";
  if (provider === "vramglass") {
    if (region === "cn") return "国内 (闲鱼中位数)";
    if (region === "jp") return "日本 (Amazon.jp 中位数)";
    return "美国 (eBay US 中位数)";
  }
  return "自定义报价";
}

function inferRegionForFinance(symbol: string): MarketRegion {
  const upper = symbol.trim().toUpperCase();
  if (upper.endsWith(".SS") || upper.endsWith(".SZ")) return "cn";
  if (upper.endsWith(".HK") || upper === "^HSI") return "hk";
  if (upper.endsWith(".T")) return "jp";
  if (upper.includes("=F") || upper.includes("=X")) return "global";
  return "us";
}

export const POST = withAuth(async (req) => {
  await ensureDefaultMarketCatalog();
  const parsed = CreateAssetSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "参数格式错误，请检查名称、代码与数据源" },
      { status: 400 },
    );
  }
  const input = parsed.data;
  const slug = input.slug || toSlug(input.symbol || input.externalId || input.name);

  if (await getMarketAssetBySlug(slug)) {
    return NextResponse.json(
      { success: false, error: "该标的已存在（slug 重复）" },
      { status: 409 },
    );
  }

  let region: MarketRegion = input.region ?? "global";
  let currency: MarketCurrency = input.currency ?? "USD";
  const externalId = input.externalId?.trim() || `custom:${slug}:${region}`;

  if (input.provider === "webhook") {
    if (!input.initialPrice) {
      return NextResponse.json(
        { success: false, error: "手动标的需要填写初始报价" },
        { status: 400 },
      );
    }
    const asset = await upsertMarketAsset({
      slug,
      category: input.category,
      name: input.name,
      symbol: input.symbol || null,
      specs: { custom: true, subtitle: input.subtitle || undefined },
      position: 900,
    });
    const ticker = await upsertMarketTicker({
      assetId: asset.id,
      region,
      currency,
      provider: "webhook",
      externalId: `custom:${slug}:${region}`,
      label: input.label || defaultLabel("webhook", region),
      pollIntervalMinutes: 1440,
    });
    await recordMarketQuote(ticker.id, {
      price: input.initialPrice,
      currency,
      meta: { source: "manual" },
    });
    return NextResponse.json({ success: true, data: { asset, tickerId: ticker.id } });
  }

  // Validate live provider before persisting
  if (input.provider === "finance") {
    if (!input.externalId) {
      return NextResponse.json(
        { success: false, error: "请填写行情代码（如 AAPL / 0700.HK）" },
        { status: 400 },
      );
    }
    region = input.region ?? inferRegionForFinance(externalId);
    currency = input.currency ?? inferFinanceCurrency(externalId);
  } else if (input.provider === "vramglass") {
    try {
      const target = resolveVramGlassTarget(externalId);
      currency = target.currency;
      const seg = externalId.split(":")[2];
      region = seg === "cn" ? "cn" : seg === "jp" ? "jp" : "us";
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: "VRAMGlass ID 格式应为 gpu:rtx-4070-super:cn 或 ram:ddr5-6000-32gb:us",
        },
        { status: 400 },
      );
    }
  } else if (input.provider === "crypto") {
    region = "global";
    currency = "USD";
  }

  let sample;
  try {
    sample = await fetchTickerSample(input.provider, externalId);
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: `数据源校验失败：${err instanceof Error ? err.message : "无法获取报价"}`,
      },
      { status: 400 },
    );
  }

  const asset = await upsertMarketAsset({
    slug,
    category: input.category,
    name: input.name,
    symbol:
      input.symbol ||
      (input.provider === "finance" || input.provider === "crypto"
        ? externalId.toUpperCase()
        : null),
    specs: { custom: true, subtitle: input.subtitle || undefined },
    position: 900,
  });

  const resolvedUrl = typeof sample.meta?.url === "string" ? sample.meta.url : null;
  const ticker = await upsertMarketTicker({
    assetId: asset.id,
    region,
    currency: sample.currency ?? currency,
    provider: input.provider,
    externalId,
    label: input.label || defaultLabel(input.provider, region),
    sourceUrl: resolvedUrl,
    pollIntervalMinutes: input.provider === "crypto" ? 5 : input.provider === "finance" ? 15 : 360,
  });

  if (sample.history?.length) {
    await backfillTickerHistory(ticker.id, sample.history);
  }
  await recordMarketQuote(ticker.id, sample);

  return NextResponse.json({
    success: true,
    data: { asset, tickerId: ticker.id, backfilled: sample.history?.length ?? 0 },
  });
});
