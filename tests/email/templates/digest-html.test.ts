import { describe, it, expect } from "vitest";
import { renderDigestHtml } from "@/lib/email/templates/digest-html";
import type { OrganizedDigest, DigestArticle } from "@/lib/digest/types";

function art(id: string, title: string): DigestArticle {
  return {
    id,
    title,
    url: `https://e.com/${id}`,
    summary: `<p>Brief for ${title}</p>`,
    aiSummary: null,
    importance: null,
    feedTitle: "Reuters",
    feedId: "00000000-0000-4000-a000-000000000001",
    publishedAt: new Date("2026-05-25T08:00:00Z"),
  };
}

function digest(): OrganizedDigest {
  const a = art("a", "Ceasefire talks resume");
  const b = art("b", "Earthquake hits coast");
  return {
    date: new Date("2026-05-25T00:00:00Z"),
    articleIds: [a.id, b.id],
    groups: [{ label: "本周要闻", articles: [a, b] }],
  };
}

describe("renderDigestHtml", () => {
  it("renders multiple event items under a topic", async () => {
    const html = await renderDigestHtml(digest());
    expect(html).toContain("Ceasefire talks resume");
    expect(html).toContain("Earthquake hits coast");
  });
  it("contains no expand/collapse markup", async () => {
    const html = await renderDigestHtml(digest());
    expect(html).not.toContain("<details");
    expect(html).not.toMatch(/other source/i);
  });
  it("renders the plain-text brief, not raw HTML summary", async () => {
    const html = await renderDigestHtml(digest());
    expect(html).toContain("Brief for Ceasefire talks resume");
    expect(html).not.toContain("<p>Brief for");
  });
  it("uses the injected buildLink for article hrefs", async () => {
    const html = await renderDigestHtml(digest(), (a) => `https://app/r?id=${a.id}`);
    expect(html).toContain('href="https://app/r?id=a"');
    expect(html).toContain('href="https://app/r?id=b"');
  });
  it("defaults links to the article url", async () => {
    const html = await renderDigestHtml(digest());
    expect(html).toContain('href="https://e.com/a"');
  });
  it("contains no <img> tags", async () => {
    expect(await renderDigestHtml(digest())).not.toContain("<img");
  });
  it("renders each headline once and uses a concise AI summary when available", async () => {
    const d = digest();
    d.groups[0].articles[0].aiSummary = `Key point ${"x".repeat(250)} hidden ending`;
    const html = await renderDigestHtml(d);
    expect(html).toContain("每周精选");
    expect(html).toContain("本周要闻");
    expect(html).toContain("5月18日至5月25日");
    expect(html.match(/Ceasefire talks resume/g)).toHaveLength(1);
    expect(html).toContain("Key point");
    expect(html).not.toContain("hidden ending");
  });
});
