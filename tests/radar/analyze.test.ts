// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { readFullText } from "@/lib/articles/fulltext";
import { callChatCompletion } from "@/lib/digest/llm-client";
import { analyze } from "@/lib/radar/analyze";
import type { Candidate } from "@/lib/radar/types";

vi.mock("@/lib/articles/fulltext", () => ({ readFullText: vi.fn() }));
vi.mock("@/lib/digest/llm-client", () => ({ callChatCompletion: vi.fn() }));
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
  });
});
