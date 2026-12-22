// @vitest-environment node
import { describe, expect, it } from "vitest";
import { extractKeywords, type ReadTitle } from "@/lib/interests/keywords";

const read = (title: string, source = "a", weight = 1): ReadTitle => ({ title, source, weight });
const background = [
  ...Array.from({ length: 200 }, (_, i) => `今日要闻第${i}条：天气转冷`),
  "OpenAI 推出新模型",
  "英伟达股价上涨",
  "如何看待冬至吃饺子",
  "国产大模型降价",
  "推出限定款奶茶",
];
const values = (reads: ReadTitle[], excluded?: Set<string>) =>
  extractKeywords(reads, background, excluded).map((term) => term.value);

describe("extractKeywords", () => {
  it("keeps topics read repeatedly and drops reporting words", () => {
    const reads = [
      read("OpenAI 推出语音助手", "a"),
      read("如何看待 OpenAI 的估值", "b"),
      read("推出三年后，OpenAI 盈利了", "c"),
      read("如何看待这次裁员", "b"),
    ];
    expect(extractKeywords(reads, background)).toEqual([
      { value: "openai", label: "OpenAI", reads: 3 },
    ]);
  });

  it("joins a name the segmenter splits, without its fragments", () => {
    const reads = [
      read("英伟达发布财报"),
      read("黄仁勋谈英伟达的下一步"),
      read("英伟达市值再创新高"),
    ];
    expect(values(reads)).toEqual(["英伟达"]);
  });

  it("ignores the recurring part of a column's titles but reads the rest", () => {
    const column = ["OpenAI 的账单", "聊聊 OpenAI", "离开 OpenAI 之后"].map((title, i) =>
      read(`今日要闻精选（第 ${i} 期）：${title}`, "weekly"),
    );
    expect(values(column)).toEqual(["openai"]);
  });

  it("counts a title once however often it was read", () => {
    expect(values(Array.from({ length: 5 }, () => read("OpenAI 盈利了")))).toEqual([]);
  });

  it("never suggests an excluded term, or one the boards do not mention", () => {
    const reads = ["甲", "乙", "丙"].map((name) => read(`${name}：OpenAI 与 Zettelkasten`, name));
    expect(values(reads)).toEqual(["openai"]);
    expect(values(reads, new Set(["openai"]))).toEqual([]);
  });

  it("has nothing to say without history", () => {
    expect(values([])).toEqual([]);
  });
});
