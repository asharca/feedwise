// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { readFullText } from "@/lib/articles/fulltext";
import type * as LlmClientModule from "@/lib/digest/llm-client";
import { callChatCompletion, LlmParseError } from "@/lib/digest/llm-client";
import { analyze } from "@/lib/radar/analyze";
import type { Candidate } from "@/lib/radar/types";

vi.mock("@/lib/articles/fulltext", () => ({ readFullText: vi.fn() }));
vi.mock("@/lib/digest/llm-client", async (importOriginal) => {
  const actual = await importOriginal<typeof LlmClientModule>();
  return { ...actual, callChatCompletion: vi.fn() };
});
const config = {
  enabled: true,
  apiKey: "key",
  baseUrl: "https://example.org",
  model: "test",
  format: "openai" as const,
  autoTag: false,
  autoSummarize: false,
};
const candidate: Candidate = {
  key: "event:a",
  kind: "event",
  createdAt: new Date(),
  heat: 31,
  rising: true,
  title: "Rust 发布安全更新",
  reports: [
    { url: "https://example.org/private", source: "官方", title: "公告" },
    { url: "https://example.net/private", source: "媒体", title: "紧急更新" },
  ],
};
const insight = {
  summary: "新版本可用",
  impact: "尽快升级",
  uncertainty: "",
  change: "官方确认影响扩大",
  background: "",
  urgent: true,
  material: true,
  importance: 93,
  related: ["Rust"],
  citations: [1, 2],
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(callChatCompletion).mockResolvedValue(insight);
  vi.mocked(readFullText).mockResolvedValue({
    status: "ok",
    html: "<p>" + "报道原文".repeat(25) + "</p>",
  });
});
it("rejects invented and duplicate evidence and skips model calls when disabled", async () => {
  expect(await analyze(candidate, "Rust", null, { ...config, enabled: false })).toBeNull();
  expect(readFullText).not.toHaveBeenCalled();
  expect(await analyze(candidate, "Rust", null, config)).toBeNull();
  vi.mocked(callChatCompletion).mockResolvedValueOnce({ ...insight, citations: [3] });
  expect(await analyze(candidate, "Rust", null, config)).toBeNull();
});
it("keeps valid one-based citations but withholds urgency on missing text", async () => {
  vi.mocked(readFullText).mockResolvedValueOnce({ status: "failed", html: null });
  expect(await analyze(candidate, "Rust", null, config)).toMatchObject({
    urgent: false,
    material: false,
    citations: [1, 2],
  });
  const input = vi.mocked(callChatCompletion).mock.calls[0][1].user;
  expect(input).toContain("报道原文");
  expect(input).not.toContain("private");
});
it("recognizes a material revision only with fresh evidence compared to an earlier analysis", async () => {
  vi.mocked(readFullText).mockResolvedValueOnce({ status: "ok", html: "官方说明".repeat(50) });
  expect(await analyze(candidate, "Rust", { ...insight, summary: "旧版" }, config)).toMatchObject({
    urgent: true,
    material: true,
    profile: "security",
  });
});

it("performs one deterministic repair retry on invalid citations or malformed JSON", async () => {
  vi.mocked(readFullText)
    .mockResolvedValueOnce({ status: "ok", html: "报道一".repeat(30) })
    .mockResolvedValueOnce({ status: "ok", html: "报道二".repeat(30) });
  vi.mocked(callChatCompletion)
    .mockResolvedValueOnce({ ...insight, citations: [4] })
    .mockResolvedValueOnce({ ...insight, citations: [1, 2] });

  const recovered = await analyze(candidate, "Rust", null, config);
  expect(recovered).toMatchObject({ summary: "新版本可用", citations: [1, 2] });
  expect(callChatCompletion).toHaveBeenCalledTimes(2);
  expect(vi.mocked(callChatCompletion).mock.calls[1][1].temperature).toBe(0);
  expect(vi.mocked(callChatCompletion).mock.calls[1][1].user).toContain("citations");

  vi.mocked(callChatCompletion).mockReset();
  vi.mocked(readFullText)
    .mockResolvedValueOnce({ status: "ok", html: "报道一".repeat(30) })
    .mockResolvedValueOnce({ status: "ok", html: "报道二".repeat(30) });
  vi.mocked(callChatCompletion)
    .mockRejectedValueOnce(new LlmParseError("bad json", "{"))
    .mockResolvedValueOnce({ ...insight, citations: [1] });

  expect(await analyze(candidate, "Rust", null, config)).toMatchObject({ citations: [1] });
  expect(callChatCompletion).toHaveBeenCalledTimes(2);
});

it("uses head-middle-tail sampling for deep-dive articles and validates discussion and historyRefs", async () => {
  const longArticle =
    "开头痛点分析" + "甲".repeat(2500) + "中段架构核心" + "乙".repeat(2500) + "结尾基准结论";
  vi.mocked(readFullText).mockResolvedValueOnce({ status: "ok", html: `<p>${longArticle}</p>` });
  vi.mocked(callChatCompletion).mockResolvedValueOnce({
    ...insight,
    citations: [1],
    discussion: "社区反馈内存占用下降明显，但建议开启 WAL。",
    historyRefs: ["H1"],
  });

  const deepDive: Candidate = {
    key: "article:42",
    kind: "article",
    createdAt: new Date(),
    heat: 20,
    rising: false,
    title: "深度剖析存储引擎架构设计",
    reports: [
      {
        url: "https://blog.example.com/posts/storage",
        source: "工程博客",
        title: "深度剖析存储引擎架构设计",
      },
    ],
  };

  const result = await analyze(deepDive, "存储", null, config, {
    comments: [
      { source: "Hacker News", author: "alice", score: 50, text: "生产环境开启 WAL 效果稳定" },
    ],
    history: [
      { id: "H1", date: "2026-11-01", title: "旧版引擎发布", summary: "上一代架构存在锁竞争" },
    ],
  });

  expect(result).toMatchObject({
    profile: "deep-dive",
    discussion: "社区反馈内存占用下降明显，但建议开启 WAL。",
    historyRefs: ["H1"],
  });
  const callInput = vi.mocked(callChatCompletion).mock.calls[0][1];
  expect(callInput.user).toContain("[结尾节选]");
  expect(callInput.user).toContain("结尾基准结论");
  expect(callInput.user).toContain("生产环境开启 WAL 效果稳定");
  expect(callInput.user).toContain("H1");

  // Without comments supplied, fabricated discussion is stripped; invalid historyRefs are rejected.
  vi.mocked(readFullText).mockResolvedValueOnce({ status: "ok", html: `<p>${longArticle}</p>` });
  vi.mocked(callChatCompletion)
    .mockResolvedValueOnce({
      ...insight,
      citations: [1],
      discussion: "编造的评论",
      historyRefs: ["H9"],
    })
    .mockResolvedValueOnce({
      ...insight,
      citations: [1],
      discussion: "编造的评论",
      historyRefs: [],
    });

  const cleaned = await analyze(deepDive, "存储", null, config, { comments: [], history: [] });
  expect(cleaned?.discussion).toBeUndefined();
  expect(cleaned?.historyRefs).toBeUndefined();
});
