import type {
  MarketAssetSpecs,
  MarketCategory,
  MarketCurrency,
  MarketProvider,
  MarketRegion,
} from "@/lib/db/schema-types";
import { countMarketAssets, upsertMarketAsset, upsertMarketTicker } from "@/lib/db/queries/market";

export interface SeedTicker {
  region: MarketRegion;
  currency: MarketCurrency;
  provider: MarketProvider;
  externalId: string;
  label: string;
  sourceUrl?: string;
  pollIntervalMinutes: number;
}

export interface SeedAsset {
  slug: string;
  category: MarketCategory;
  name: string;
  symbol?: string;
  specs: MarketAssetSpecs;
  position: number;
  tickers: SeedTicker[];
}

export const DEFAULT_MARKET_ASSETS: SeedAsset[] = [
  // ─── Crypto ───────────────────────────────────────────────────
  {
    slug: "btc",
    category: "crypto",
    name: "Bitcoin",
    symbol: "BTC",
    specs: { unit: "BTC" },
    position: 10,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "crypto",
        externalId: "BTC",
        label: "全球现货 (Binance/OKX)",
        sourceUrl: "https://www.binance.com/en/trade/BTC_USDT",
        pollIntervalMinutes: 5,
      },
    ],
  },
  {
    slug: "eth",
    category: "crypto",
    name: "Ethereum",
    symbol: "ETH",
    specs: { unit: "ETH" },
    position: 20,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "crypto",
        externalId: "ETH",
        label: "全球现货 (Binance/OKX)",
        sourceUrl: "https://www.binance.com/en/trade/ETH_USDT",
        pollIntervalMinutes: 5,
      },
    ],
  },
  {
    slug: "sol",
    category: "crypto",
    name: "Solana",
    symbol: "SOL",
    specs: { unit: "SOL" },
    position: 30,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "crypto",
        externalId: "SOL",
        label: "全球现货 (Binance/OKX)",
        sourceUrl: "https://www.binance.com/en/trade/SOL_USDT",
        pollIntervalMinutes: 5,
      },
    ],
  },

  // ─── GPUs (International US vs Domestic CN) ───────────────────
  {
    slug: "rtx-5090",
    category: "gpu",
    name: "GeForce RTX 5090",
    symbol: "RTX 5090",
    specs: { vramGb: 32, memoryType: "GDDR7", msrpUsd: 1999, msrpCny: 16499 },
    position: 110,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "vramglass",
        externalId: "gpu:rtx-5090:us",
        label: "国际 (eBay US 中位数)",
        sourceUrl: "https://vramglass.com/gpu/rtx-5090",
        pollIntervalMinutes: 360,
      },
      {
        region: "cn",
        currency: "CNY",
        provider: "vramglass",
        externalId: "gpu:rtx-5090:cn",
        label: "国内 (闲鱼中位数)",
        sourceUrl: "https://vramglass.com/zh/gpu/rtx-5090",
        pollIntervalMinutes: 360,
      },
    ],
  },
  {
    slug: "rtx-5080",
    category: "gpu",
    name: "GeForce RTX 5080",
    symbol: "RTX 5080",
    specs: { vramGb: 16, memoryType: "GDDR7", msrpUsd: 999, msrpCny: 8299 },
    position: 120,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "vramglass",
        externalId: "gpu:rtx-5080:us",
        label: "国际 (eBay US 中位数)",
        sourceUrl: "https://vramglass.com/gpu/rtx-5080",
        pollIntervalMinutes: 360,
      },
      {
        region: "cn",
        currency: "CNY",
        provider: "vramglass",
        externalId: "gpu:rtx-5080:cn",
        label: "国内 (闲鱼中位数)",
        sourceUrl: "https://vramglass.com/zh/gpu/rtx-5080",
        pollIntervalMinutes: 360,
      },
    ],
  },
  {
    slug: "rtx-5070-ti",
    category: "gpu",
    name: "GeForce RTX 5070 Ti",
    symbol: "RTX 5070 Ti",
    specs: { vramGb: 16, memoryType: "GDDR7", msrpUsd: 749, msrpCny: 6299 },
    position: 130,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "vramglass",
        externalId: "gpu:rtx-5070-ti:us",
        label: "国际 (eBay US 中位数)",
        sourceUrl: "https://vramglass.com/gpu/rtx-5070-ti",
        pollIntervalMinutes: 360,
      },
      {
        region: "cn",
        currency: "CNY",
        provider: "vramglass",
        externalId: "gpu:rtx-5070-ti:cn",
        label: "国内 (闲鱼中位数)",
        sourceUrl: "https://vramglass.com/zh/gpu/rtx-5070-ti",
        pollIntervalMinutes: 360,
      },
    ],
  },
  {
    slug: "rx-9070-xt",
    category: "gpu",
    name: "Radeon RX 9070 XT",
    symbol: "RX 9070 XT",
    specs: { vramGb: 16, memoryType: "GDDR6", msrpUsd: 599, msrpCny: 4999 },
    position: 140,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "vramglass",
        externalId: "gpu:rx-9070-xt:us",
        label: "国际 (eBay US 中位数)",
        sourceUrl: "https://vramglass.com/gpu/rx-9070-xt",
        pollIntervalMinutes: 360,
      },
      {
        region: "cn",
        currency: "CNY",
        provider: "vramglass",
        externalId: "gpu:rx-9070-xt:cn",
        label: "国内 (闲鱼中位数)",
        sourceUrl: "https://vramglass.com/zh/gpu/rx-9070-xt",
        pollIntervalMinutes: 360,
      },
    ],
  },

  // ─── RAM (International Spot & US Retail vs Domestic CN) ──────
  {
    slug: "ddr5-6000-32gb",
    category: "ram",
    name: "DDR5-6000 32GB 台式机内存",
    symbol: "DDR5-6000 32G",
    specs: { gen: "DDR5", capacityGb: 32, freqMhz: 6000 },
    position: 210,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "vramglass",
        externalId: "ram:ddr5-6000-32gb:us",
        label: "国际 (eBay US 中位数)",
        sourceUrl: "https://vramglass.com/ddr5",
        pollIntervalMinutes: 360,
      },
      {
        region: "cn",
        currency: "CNY",
        provider: "vramglass",
        externalId: "ram:ddr5-6000-32gb:cn",
        label: "国内 (闲鱼中位数)",
        sourceUrl: "https://vramglass.com/zh/ddr5",
        pollIntervalMinutes: 360,
      },
    ],
  },
  {
    slug: "ddr5-udimm-16gb-spot",
    category: "ram",
    name: "DDR5 UDIMM 16GB 模组现货",
    symbol: "DDR5 16G 模组",
    specs: { gen: "DDR5", capacityGb: 16, freqMhz: 5600, unit: "模组现货" },
    position: 220,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "trendforce",
        externalId: "DDR5 UDIMM 16GB 4800/5600",
        label: "国际官方 (TrendForce/DRAMeXchange)",
        sourceUrl: "https://www.trendforce.com/price/dram/dram_spot",
        pollIntervalMinutes: 720,
      },
    ],
  },
  {
    slug: "ddr5-16gb-chip-spot",
    category: "ram",
    name: "DDR5 16Gb (2Gx8) 颗粒现货",
    symbol: "DDR5 16Gb 颗粒",
    specs: { gen: "DDR5", freqMhz: 5600, unit: "单颗颗粒" },
    position: 230,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "trendforce",
        externalId: "DDR5 16Gb (2Gx8) 4800/5600",
        label: "国际官方 (TrendForce/DRAMeXchange)",
        sourceUrl: "https://www.trendforce.com/price/dram/dram_spot",
        pollIntervalMinutes: 720,
      },
    ],
  },
  {
    slug: "ddr4-16gb-chip-spot",
    category: "ram",
    name: "DDR4 16Gb (2Gx8) 颗粒现货",
    symbol: "DDR4 16Gb 颗粒",
    specs: { gen: "DDR4", freqMhz: 3200, unit: "单颗颗粒" },
    position: 240,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "trendforce",
        externalId: "DDR4 16Gb (2Gx8) 3200",
        label: "国际官方 (TrendForce/DRAMeXchange)",
        sourceUrl: "https://www.trendforce.com/price/dram/dram_spot",
        pollIntervalMinutes: 720,
      },
    ],
  },
];

let seeded = false;

export async function ensureDefaultMarketCatalog(): Promise<void> {
  if (seeded) return;
  const count = await countMarketAssets();
  if (count >= DEFAULT_MARKET_ASSETS.length) {
    seeded = true;
    return;
  }
  for (const item of DEFAULT_MARKET_ASSETS) {
    const asset = await upsertMarketAsset({
      slug: item.slug,
      category: item.category,
      name: item.name,
      symbol: item.symbol,
      specs: item.specs,
      position: item.position,
    });
    for (const ticker of item.tickers) {
      await upsertMarketTicker({
        assetId: asset.id,
        region: ticker.region,
        currency: ticker.currency,
        provider: ticker.provider,
        externalId: ticker.externalId,
        label: ticker.label,
        sourceUrl: ticker.sourceUrl,
        pollIntervalMinutes: ticker.pollIntervalMinutes,
      });
    }
  }
  seeded = true;
}
