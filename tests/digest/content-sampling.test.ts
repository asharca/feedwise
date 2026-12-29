// @vitest-environment node
import { describe, expect, it } from "vitest";
import { sampleContent } from "@/lib/digest/content-sampling";

describe("sampleContent", () => {
  it("returns trimmed text unchanged when within budget", () => {
    expect(sampleContent("  hello world  ", 50, "head-middle-tail", "en")).toBe("hello world");
  });

  it("slices prefix cleanly for prefix strategy", () => {
    const out = sampleContent("abcdefghij", 5, "prefix", "en");
    expect(out).toBe("abcde");
  });

  it("preserves opening, middle, and closing excerpts within maxChars for head-middle-tail", () => {
    const opening = "OPENING_SIGNAL " + "a".repeat(1200);
    const middle = "b".repeat(600) + " MIDDLE_BENCHMARK " + "b".repeat(600);
    const closing = "c".repeat(1200) + " FINAL_CONCLUSION";
    const full = `${opening} ${middle} ${closing}`;

    const sampled = sampleContent(full, 600, "head-middle-tail", "zh");
    expect(sampled.length).toBeLessThanOrEqual(600);
    expect(sampled).toContain("[开头节选]");
    expect(sampled).toContain("[中段节选]");
    expect(sampled).toContain("[结尾节选]");
    expect(sampled).toContain("OPENING_SIGNAL");
    expect(sampled).toContain("MIDDLE_BENCHMARK");
    expect(sampled).toContain("FINAL_CONCLUSION");
  });

  it("falls back to prefix slicing when budget is too small for section markers", () => {
    const out = sampleContent("x".repeat(500), 100, "head-middle-tail", "en");
    expect(out.length).toBe(100);
    expect(out).not.toContain("[Opening excerpt]");
  });
});
