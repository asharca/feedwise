import type {
  MarketAssetSpecs,
  MarketCategory,
  MarketCurrency,
  MarketProvider,
  MarketRegion,
} from "@/lib/db/schema-types";
import {
  listAllMarketTickerKeys,
  listMarketAssets,
  upsertMarketAsset,
  upsertMarketTicker,
} from "@/lib/db/queries/market";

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
    specs: { unit: "BTC", subtitle: "数字黄金 · 全球现货" },
    position: 10,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "crypto",
        externalId: "BTC",
        label: "全球现货 (OKX/Binance)",
        sourceUrl: "https://www.okx.com/trade-spot/btc-usdt",
        pollIntervalMinutes: 5,
      },
    ],
  },
  {
    slug: "eth",
    category: "crypto",
    name: "Ethereum",
    symbol: "ETH",
    specs: { unit: "ETH", subtitle: "智能合约龙头 · 全球现货" },
    position: 20,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "crypto",
        externalId: "ETH",
        label: "全球现货 (OKX/Binance)",
        sourceUrl: "https://www.okx.com/trade-spot/eth-usdt",
        pollIntervalMinutes: 5,
      },
    ],
  },
  {
    slug: "sol",
    category: "crypto",
    name: "Solana",
    symbol: "SOL",
    specs: { unit: "SOL", subtitle: "高性能公链 · 全球现货" },
    position: 30,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "crypto",
        externalId: "SOL",
        label: "全球现货 (OKX/Binance)",
        sourceUrl: "https://www.okx.com/trade-spot/sol-usdt",
        pollIntervalMinutes: 5,
      },
    ],
  },

  // ─── GPUs (US / CN / JP) ─────────────────────────────────────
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
        label: "美国 (eBay US 中位数)",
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
      {
        region: "jp",
        currency: "JPY",
        provider: "vramglass",
        externalId: "gpu:rtx-5090:jp",
        label: "日本 (Amazon.jp 中位数)",
        sourceUrl: "https://vramglass.com/ja/gpu/rtx-5090",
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
        label: "美国 (eBay US 中位数)",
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
      {
        region: "jp",
        currency: "JPY",
        provider: "vramglass",
        externalId: "gpu:rtx-5080:jp",
        label: "日本 (Amazon.jp 中位数)",
        sourceUrl: "https://vramglass.com/ja/gpu/rtx-5080",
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
        label: "美国 (eBay US 中位数)",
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
    slug: "rtx-4090",
    category: "gpu",
    name: "GeForce RTX 4090",
    symbol: "RTX 4090",
    specs: { vramGb: 24, memoryType: "GDDR6X", msrpUsd: 1599, msrpCny: 12999 },
    position: 135,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "vramglass",
        externalId: "gpu:rtx-4090:us",
        label: "美国 (eBay US 中位数)",
        sourceUrl: "https://vramglass.com/gpu/rtx-4090",
        pollIntervalMinutes: 360,
      },
      {
        region: "cn",
        currency: "CNY",
        provider: "vramglass",
        externalId: "gpu:rtx-4090:cn",
        label: "国内 (闲鱼中位数)",
        sourceUrl: "https://vramglass.com/zh/gpu/rtx-4090",
        pollIntervalMinutes: 360,
      },
      {
        region: "jp",
        currency: "JPY",
        provider: "vramglass",
        externalId: "gpu:rtx-4090:jp",
        label: "日本 (Amazon.jp 中位数)",
        sourceUrl: "https://vramglass.com/ja/gpu/rtx-4090",
        pollIntervalMinutes: 360,
      },
    ],
  },
  {
    slug: "rtx-3090",
    category: "gpu",
    name: "GeForce RTX 3090",
    symbol: "RTX 3090",
    specs: { vramGb: 24, memoryType: "GDDR6X", msrpUsd: 1499, msrpCny: 11999 },
    position: 138,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "vramglass",
        externalId: "gpu:rtx-3090:us",
        label: "美国 (eBay US 中位数)",
        sourceUrl: "https://vramglass.com/gpu/rtx-3090",
        pollIntervalMinutes: 360,
      },
      {
        region: "cn",
        currency: "CNY",
        provider: "vramglass",
        externalId: "gpu:rtx-3090:cn",
        label: "国内 (闲鱼中位数)",
        sourceUrl: "https://vramglass.com/zh/gpu/rtx-3090",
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
        label: "美国 (eBay US 中位数)",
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

  // ─── RAM (US / CN + TrendForce DRAM Spot) ────────────────────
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
        label: "美国 (eBay US 中位数)",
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
    slug: "ddr5-5600-32gb-rdimm",
    category: "ram",
    name: "DDR5-5600 32GB 服务器 RDIMM",
    symbol: "DDR5 RDIMM 32G",
    specs: { gen: "DDR5", capacityGb: 32, freqMhz: 5600, unit: "服务器 ECC" },
    position: 215,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "vramglass",
        externalId: "ram:ddr5-5600-32gb-rdimm:us",
        label: "美国 (eBay US 中位数)",
        sourceUrl: "https://vramglass.com/ddr5",
        pollIntervalMinutes: 360,
      },
      {
        region: "cn",
        currency: "CNY",
        provider: "vramglass",
        externalId: "ram:ddr5-5600-32gb-rdimm:cn",
        label: "国内 (闲鱼中位数)",
        sourceUrl: "https://vramglass.com/zh/ddr5",
        pollIntervalMinutes: 360,
      },
    ],
  },
  {
    slug: "ddr4-3200-32gb",
    category: "ram",
    name: "DDR4-3200 32GB 台式机内存",
    symbol: "DDR4-3200 32G",
    specs: { gen: "DDR4", capacityGb: 32, freqMhz: 3200 },
    position: 218,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "vramglass",
        externalId: "ram:ddr4-3200-32gb:us",
        label: "美国 (eBay US 中位数)",
        sourceUrl: "https://vramglass.com/ddr4",
        pollIntervalMinutes: 360,
      },
      {
        region: "cn",
        currency: "CNY",
        provider: "vramglass",
        externalId: "ram:ddr4-3200-32gb:cn",
        label: "国内 (闲鱼中位数)",
        sourceUrl: "https://vramglass.com/zh/ddr4",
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

  // ─── Storage / SSD & NAND Flash Spot (TrendForce) ────────────
  {
    slug: "ssd-1tb-pcie-tlc-spot",
    category: "storage",
    name: "1TB M.2 PCIe TLC SSD 现货",
    symbol: "1TB PCIe SSD",
    specs: { capacityGb: 1024, unit: "Value Grade 模组" },
    position: 310,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "trendforce",
        externalId: "flash:1TB-mSATA/M.2 TLC PCIe-Value Grade",
        label: "国际官方 (TrendForce Flash)",
        sourceUrl: "https://www.trendforce.com/price/flash/flash_spot",
        pollIntervalMinutes: 720,
      },
    ],
  },
  {
    slug: "ssd-512gb-pcie-tlc-spot",
    category: "storage",
    name: "512GB M.2 PCIe TLC SSD 现货",
    symbol: "512GB PCIe SSD",
    specs: { capacityGb: 512, unit: "Value Grade 模组" },
    position: 320,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "trendforce",
        externalId: "flash:512GB-mSATA/M.2 TLC PCIe-Value Grade",
        label: "国际官方 (TrendForce Flash)",
        sourceUrl: "https://www.trendforce.com/price/flash/flash_spot",
        pollIntervalMinutes: 720,
      },
    ],
  },
  {
    slug: "nand-512gb-tlc-wafer-spot",
    category: "storage",
    name: "512Gb TLC NAND 晶圆现货",
    symbol: "512Gb TLC NAND",
    specs: { unit: "单片晶圆 Wafer" },
    position: 330,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "trendforce",
        externalId: "flash:512Gb TLC",
        label: "国际官方 (TrendForce Flash)",
        sourceUrl: "https://www.trendforce.com/price/flash/flash_spot",
        pollIntervalMinutes: 720,
      },
    ],
  },

  // ─── Tech Equities & Indices (Yahoo / Tencent) ───────────────
  {
    slug: "nvda",
    category: "equity",
    name: "NVIDIA 英伟达",
    symbol: "NVDA",
    specs: { unit: "美股 NASDAQ", subtitle: "AI 算力龙头" },
    position: 410,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "finance",
        externalId: "NVDA",
        label: "Yahoo / 腾讯财经",
        sourceUrl: "https://finance.yahoo.com/quote/NVDA",
        pollIntervalMinutes: 15,
      },
    ],
  },
  {
    slug: "amd",
    category: "equity",
    name: "AMD 超威半导体",
    symbol: "AMD",
    specs: { unit: "美股 NASDAQ", subtitle: "CPU / GPU 核心厂商" },
    position: 420,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "finance",
        externalId: "AMD",
        label: "Yahoo / 腾讯财经",
        sourceUrl: "https://finance.yahoo.com/quote/AMD",
        pollIntervalMinutes: 15,
      },
    ],
  },
  {
    slug: "tsm",
    category: "equity",
    name: "TSMC 台积电 ADR",
    symbol: "TSM",
    specs: { unit: "美股 NYSE", subtitle: "全球先进制程代工" },
    position: 430,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "finance",
        externalId: "TSM",
        label: "Yahoo / 腾讯财经",
        sourceUrl: "https://finance.yahoo.com/quote/TSM",
        pollIntervalMinutes: 15,
      },
    ],
  },
  {
    slug: "nasdaq",
    category: "equity",
    name: "纳斯达克综合指数",
    symbol: "IXIC",
    specs: { unit: "美股指数", subtitle: "NASDAQ Composite" },
    position: 440,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "finance",
        externalId: "^IXIC",
        label: "Yahoo / 腾讯财经",
        sourceUrl: "https://finance.yahoo.com/quote/%5EIXIC",
        pollIntervalMinutes: 15,
      },
    ],
  },
  {
    slug: "sp500",
    category: "equity",
    name: "标普 500 指数",
    symbol: "SPX",
    specs: { unit: "美股指数", subtitle: "S&P 500" },
    position: 450,
    tickers: [
      {
        region: "us",
        currency: "USD",
        provider: "finance",
        externalId: "^GSPC",
        label: "Yahoo / 腾讯财经",
        sourceUrl: "https://finance.yahoo.com/quote/%5EGSPC",
        pollIntervalMinutes: 15,
      },
    ],
  },
  {
    slug: "sse",
    category: "equity",
    name: "上证综合指数",
    symbol: "000001.SS",
    specs: { unit: "A 股指数", subtitle: "Shanghai Composite" },
    position: 460,
    tickers: [
      {
        region: "cn",
        currency: "CNY",
        provider: "finance",
        externalId: "000001.SS",
        label: "Yahoo / 腾讯财经",
        sourceUrl: "https://finance.yahoo.com/quote/000001.SS",
        pollIntervalMinutes: 15,
      },
    ],
  },
  {
    slug: "hsi",
    category: "equity",
    name: "恒生指数",
    symbol: "HSI",
    specs: { unit: "港股指数", subtitle: "Hang Seng Index" },
    position: 470,
    tickers: [
      {
        region: "hk",
        currency: "HKD",
        provider: "finance",
        externalId: "^HSI",
        label: "Yahoo / 腾讯财经",
        sourceUrl: "https://finance.yahoo.com/quote/%5EHSI",
        pollIntervalMinutes: 15,
      },
    ],
  },

  // ─── Macro & FX (Yahoo Finance) ──────────────────────────────
  {
    slug: "gold",
    category: "macro",
    name: "COMEX 黄金期货",
    symbol: "GC=F",
    specs: { unit: "USD / 盎司", subtitle: "避险资产基准" },
    position: 510,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "finance",
        externalId: "GC=F",
        label: "Yahoo Finance (COMEX)",
        sourceUrl: "https://finance.yahoo.com/quote/GC%3DF",
        pollIntervalMinutes: 30,
      },
    ],
  },
  {
    slug: "wti-oil",
    category: "macro",
    name: "WTI 原油期货",
    symbol: "CL=F",
    specs: { unit: "USD / 桶", subtitle: "全球能源基准" },
    position: 520,
    tickers: [
      {
        region: "global",
        currency: "USD",
        provider: "finance",
        externalId: "CL=F",
        label: "Yahoo Finance (NYMEX)",
        sourceUrl: "https://finance.yahoo.com/quote/CL%3DF",
        pollIntervalMinutes: 30,
      },
    ],
  },
  {
    slug: "usd-cny",
    category: "macro",
    name: "美元 / 人民币",
    symbol: "USD/CNY",
    specs: { unit: "即期汇率", subtitle: "离岸/在岸参考" },
    position: 530,
    tickers: [
      {
        region: "global",
        currency: "CNY",
        provider: "finance",
        externalId: "CNY=X",
        label: "Yahoo Finance FX",
        sourceUrl: "https://finance.yahoo.com/quote/CNY%3DX",
        pollIntervalMinutes: 60,
      },
    ],
  },
  {
    slug: "usd-jpy",
    category: "macro",
    name: "美元 / 日元",
    symbol: "USD/JPY",
    specs: { unit: "即期汇率", subtitle: "海淘与套息基准" },
    position: 540,
    tickers: [
      {
        region: "global",
        currency: "JPY",
        provider: "finance",
        externalId: "JPY=X",
        label: "Yahoo Finance FX",
        sourceUrl: "https://finance.yahoo.com/quote/JPY%3DX",
        pollIntervalMinutes: 60,
      },
    ],
  },
];

let seeded = false;

/**
 * Ensures all default assets and missing default tickers exist.
 * Does NOT overwrite or re-enable tickers that the user disabled.
 */
export async function ensureDefaultMarketCatalog(): Promise<void> {
  if (seeded) return;

  const existingAssets = await listMarketAssets();
  const assetBySlug = new Map(existingAssets.map((a) => [a.slug, a]));
  const existingTickerKeys = await listAllMarketTickerKeys();

  for (const item of DEFAULT_MARKET_ASSETS) {
    let asset = assetBySlug.get(item.slug);
    if (!asset) {
      asset = await upsertMarketAsset({
        slug: item.slug,
        category: item.category,
        name: item.name,
        symbol: item.symbol,
        specs: item.specs,
        position: item.position,
      });
      assetBySlug.set(item.slug, asset);
    }
    for (const ticker of item.tickers) {
      const key = `${asset.id}|${ticker.region}|${ticker.provider}|${ticker.externalId}`;
      if (existingTickerKeys.has(key)) continue;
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
      existingTickerKeys.add(key);
    }
  }

  seeded = true;
}
