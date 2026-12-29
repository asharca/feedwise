// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateArticleSummary } from "@/lib/articles/enrichment";
import { callChatCompletion } from "@/lib/digest/llm-client";

vi.mock("@/lib/digest/llm-client", () => ({
  callChatCompletion: vi.fn(),
  withLlmRetry: <T>(fn: () => Promise<T>) => fn(),
}));

const llmConfig = {
  enabled: true,
  apiKey: "test-key",
  baseUrl: "https://example.org",
  model: "test-model",
  format: "openai" as const,
  autoTag: false,
  autoSummarize: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(callChatCompletion).mockResolvedValue({
    summary: "Concrete summary of the article.",
    importance: "high",
  });
});

describe("generateArticleSummary", () => {
  it("uses head-middle-tail sampling and deep-dive prompt guidance for long technical posts", async () => {
    const longBody =
      "INTRO_PROBLEM " +
      "x".repeat(5_000) +
      " MID_ARCHITECTURE " +
      "y".repeat(5_000) +
      " TAIL_TAKEAWAY_BENCHMARK";

    const outcome = await generateArticleSummary(
      {
        title: "How we rebuilt our indexing pipeline",
        url: "https://engineering.example.com/blog/indexing",
        summary: null,
        contentText: longBody,
        contentHtml: null,
      },
      llmConfig,
    );

    expect(outcome).toEqual({
      kind: "ok",
      result: { summary: "Concrete summary of the article.", importance: "high" },
    });

    const call = vi.mocked(callChatCompletion).mock.calls[0][1];
    expect(call.system).toContain("core engineering problem");
    expect(call.user).toContain("[Opening excerpt]");
    expect(call.user).toContain("[Closing excerpt]");
    expect(call.user).toContain("TAIL_TAKEAWAY_BENCHMARK");
  });

  it("uses security guidance for CVE advisories", async () => {
    const outcome = await generateArticleSummary(
      {
        title: "CVE-2026-99999 critical flaw in proxy",
        url: "https://example.com/advisory",
        summary: null,
        contentText: "Security details ".repeat(80),
        contentHtml: null,
      },
      llmConfig,
    );

    expect(outcome.kind).toBe("ok");
    const call = vi.mocked(callChatCompletion).mock.calls[0][1];
    expect(call.system).toContain("CVE or advisory ID");
  });
});
