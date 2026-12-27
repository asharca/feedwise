// @vitest-environment node
import { describe, expect, it } from "vitest";
import { matchAssets, unusualMovePct } from "@/lib/interests/assets";

const assets = [
  { slug: "nvda", name: "NVIDIA 英伟达", symbol: "NVDA" },
  { slug: "gold", name: "COMEX 黄金期货", symbol: "GC=F" },
  { slug: "sol", name: "Solana", symbol: "SOL" },
];
const reads = (...titles: string[]) =>
  titles.map((title) => ({ title, source: "feed", weight: 1 }));

describe("matchAssets", () => {
  it("counts articles in either language, each once", () => {
    const history = reads("英伟达财报", "Nvidia beats estimates", "NVDA 盘后大涨", "英伟达财报");
    expect(matchAssets(assets, history, new Map())).toEqual([
      { value: "nvda", label: "NVIDIA 英伟达", reads: 3, visits: 0 },
    ]);
  });

  it("needs repeated interest, and honours exclusions", () => {
    const visits = new Map([
      ["gold", 2],
      ["sol", 1],
    ]);
    expect(matchAssets(assets, reads("英伟达财报"), visits).map((a) => a.value)).toEqual(["gold"]);
    expect(matchAssets(assets, [], visits, new Set(["gold"]))).toEqual([]);
  });

  it("keeps a repeatedly visited asset even when many others rank higher", () => {
    const others = Array.from({ length: 12 }, (_, i) => ({
      slug: `asset-${i}`,
      name: `Asset ${i}`,
      symbol: null,
    }));
    const visits = new Map<string, number>(others.map(({ slug }) => [slug, 4]));
    visits.set("gold", 2);
    expect(matchAssets([...others, ...assets], [], visits).map((a) => a.value)).toContain("gold");
  });

  it("does not take part of a word for a ticker", () => {
    expect(matchAssets(assets, reads("GPT-6 Solver", "All solutions", "Solid"), new Map())).toEqual(
      [],
    );
  });
});

describe("unusualMovePct", () => {
  it("follows the asset's own volatility in both directions", () => {
    const calm = Array.from({ length: 60 }, (_, i) => (i % 2 ? 0.1 : -0.1));
    const wild = Array.from({ length: 60 }, (_, i) => (i % 5 ? 2 : -8.2));
    expect(unusualMovePct(calm)).toBe(0.5);
    expect(unusualMovePct(wild)).toBe(8.5);
  });

  it("falls back without enough days", () => {
    expect(unusualMovePct([30, -30])).toBe(5);
  });
});
