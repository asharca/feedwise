import { compileKeyword } from "@/lib/rules/evaluate";
import type { Interest, ReadTitle } from "./keywords";

/** How headlines refer to the default assets, besides their ticker symbol. */
const ALIASES: Record<string, string[]> = {
  btc: ["bitcoin", "比特币"],
  eth: ["ethereum", "以太坊"],
  sol: ["solana"],
  "rtx-5090": ["5090"],
  "rtx-5080": ["5080"],
  "rtx-5070-ti": ["5070 Ti", "5070Ti"],
  "rtx-4090": ["4090"],
  "rtx-3090": ["3090"],
  "rx-9070-xt": ["9070 XT", "9070XT"],
  "ddr5-6000-32gb": ["内存价格", "内存条", "内存涨价", "DDR5", "DRAM"],
  "ddr5-5600-32gb-rdimm": ["RDIMM", "服务器内存"],
  "ddr4-3200-32gb": ["DDR4"],
  "ssd-1tb-pcie-tlc-spot": ["SSD", "固态硬盘"],
  "nand-512gb-tlc-wafer-spot": ["NAND", "闪存"],
  nvda: ["nvidia", "英伟达"],
  tsm: ["tsmc", "台积电"],
  nasdaq: ["nasdaq", "纳斯达克", "纳指", "美股"],
  sp500: ["S&P 500", "标普"],
  sse: ["上证", "沪指", "A股", "A 股"],
  hsi: ["恒生指数", "恒指", "港股"],
  gold: ["金价", "黄金"],
  "wti-oil": ["油价", "原油"],
  "usd-cny": ["人民币汇率", "人民币兑美元", "人民币对美元"],
  "usd-jpy": ["日元"],
};
const MIN_READS = 3;
const MIN_VISITS = 2;
const MAX_ASSETS = 10;

export interface AssetInterest extends Interest {
  visits: number;
}

export interface InterestAsset {
  slug: string;
  name: string;
  symbol: string | null;
}

/** Assets the user keeps opening or keeps reading about, strongest first. */
export function matchAssets(
  assets: InterestAsset[],
  reads: ReadTitle[],
  visits: ReadonlyMap<string, number>,
  excluded: ReadonlySet<string> = new Set(),
): AssetInterest[] {
  const titles = [...new Set(reads.map((read) => read.title.trim()))];
  return assets
    .filter((asset) => !excluded.has(asset.slug))
    .map((asset) => {
      const names = [...(ALIASES[asset.slug] ?? [asset.name])];
      // Two-letter tickers and codes like "GC=F" are not how anyone writes about them.
      if (asset.symbol && /^[a-z]{3,}$/i.test(asset.symbol)) names.push(asset.symbol);
      const tests = names.map(compileKeyword);
      return {
        value: asset.slug,
        label: asset.name,
        reads: titles.filter((title) => tests.some((test) => test(title))).length,
        visits: visits.get(asset.slug) ?? 0,
      };
    })
    .filter((asset) => asset.reads >= MIN_READS || asset.visits >= MIN_VISITS)
    .sort((a, b) => b.reads + b.visits * 2 - (a.reads + a.visits * 2))
    .slice(0, MAX_ASSETS);
}

/** Without enough history of its own, an asset alerts on a 5% day. */
const FALLBACK_PCT = 5;
const MIN_PCT = 0.5;
const MIN_DAYS = 20;

/**
 * The daily move an asset exceeds on about one day in ten, so a currency
 * pair and a graphics card are both reported when they do something unusual.
 */
export function unusualMovePct(dailyChanges: number[]): number {
  if (dailyChanges.length < MIN_DAYS) return FALLBACK_PCT;
  const moves = dailyChanges.map(Math.abs).sort((a, b) => a - b);
  const p90 = moves[Math.ceil(moves.length * 0.9) - 1];
  return Math.max(MIN_PCT, Math.ceil(p90 * 2) / 2);
}
