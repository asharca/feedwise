// @vitest-environment node
import { describe, expect, it } from "vitest";
import { classifyContentProfile } from "@/lib/digest/content-profile";

describe("classifyContentProfile", () => {
  it("routes CVE and security advisories to security even for subscribed articles", () => {
    expect(
      classifyContentProfile({
        kind: "article",
        title: "CVE-2026-81735: RCE in MCP server",
        textLength: 5000,
      }),
    ).toBe("security");

    expect(
      classifyContentProfile({
        kind: "event",
        title: "Google cloud test cluster incident",
        sources: ["BleepingComputer"],
      }),
    ).toBe("security");
  });

  it("routes long engineering articles and technical deep dives to deep-dive", () => {
    expect(
      classifyContentProfile({
        kind: "article",
        title: "Notes on distributed queues",
        textLength: 3200,
      }),
    ).toBe("deep-dive");

    expect(
      classifyContentProfile({
        kind: "board",
        title: "How we built a zero-copy SQLite storage engine (deep dive)",
        urls: ["https://engineering.example.com/posts/zero-copy"],
      }),
    ).toBe("deep-dive");
  });

  it("defaults timely general stories to news", () => {
    expect(
      classifyContentProfile({
        kind: "event",
        title: "OpenAI launches new pricing tier",
        sources: ["Hacker News", "36氪"],
        textLength: 1200,
      }),
    ).toBe("news");
  });
});
