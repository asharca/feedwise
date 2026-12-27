// @vitest-environment node
import { Response } from "undici";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as network from "@/lib/net/safe-fetch";
import { discover, recommendSources } from "@/lib/radar/discover";

vi.mock("@/lib/net/safe-fetch", async (importOriginal) => ({
  ...(await importOriginal<typeof network>()),
  safeFetch: vi.fn(),
}));
const request = vi.mocked(network.safeFetch);
const now = new Date("2026-12-25T12:00:00Z");
const recent = "2026-12-25T10:00:00Z";
const rss = (items: string) =>
  `<rss version="2.0"><channel><title>Lab News</title>${items}</channel></rss>`;
const item = (title: string, url: string, date = recent) => `<item><title>${title} - Lab</title>
  <link>${url}</link><pubDate>${date}</pubDate><source url="https://lab.example/blog?track=1">Lab</source></item>`;
const report = (url: string) => ({ title: "Private reading title", source: "Private feed", url });
const alternate = (href: string) =>
  `<link rel="alternate" type="application/rss+xml" href="${href}">`;

beforeEach(() => {
  request.mockReset();
});

describe("explicit topic search", () => {
  it("does not contact search services without a topic", async () => {
    expect(await discover(["", "  "], now)).toEqual([]);
    expect(request).not.toHaveBeenCalled();
  });

  it("keeps fresh matching bilingual reporting and launches while rejecting unrelated and unsafe hits", async () => {
    request.mockImplementation(async (input) => {
      const url = new URL(input);
      if (url.hostname === "hn.algolia.com")
        return Response.json({
          hits: [
            {
              title: "Show HN: A local AI app",
              url: "https://app.example",
              created_at: recent,
              story_text: "<p>Offline</p>",
              points: 42,
            },
            { title: "Show HN: AI old", url: "https://old.example", created_at: "2026-12-22" },
          ],
        });
      if (url.searchParams.get("hl") === "zh-CN")
        return new Response(
          rss(
            item("AI 新技术发布", "https://news.google.com/rss/articles/1") +
              item("AI old", "https://old.example", "2026-12-23T11:59:59Z") +
              item("AI future", "https://future.example", "2026-12-26") +
              item("AI undated", "https://undated.example", "bad-date") +
              item("Daily update", "https://daily.example") +
              item("AI leak", "http://127.0.0.1/private"),
          ),
        );
      return new Response(rss(item("AI regulation", "https://lab.example/news?utm_source=en")));
    });
    const found = await discover([" AI ", "AI"], now);
    expect(request).toHaveBeenCalledTimes(3);
    expect(found.map((entry) => entry.title)).toEqual([
      "AI 新技术发布",
      "AI regulation",
      "Show HN: A local AI app",
    ]);
    expect(found[0].reports[0]).toMatchObject({
      source: "Lab",
      publisherUrl: "https://lab.example",
      url: "https://news.google.com/rss/articles/1",
    });
    expect(found[2]).toMatchObject({
      kind: "search",
      createdAt: new Date(recent),
      rising: false,
      heat: 42,
      reports: [{ description: "Offline" }],
    });
    expect(found.every((entry) => entry.key.length <= 32)).toBe(true);
  });

  it("keeps the newest headline and a matching technology release on a busy day", async () => {
    request.mockImplementation(async (input) => {
      if (new URL(input).searchParams.get("hl") !== "zh-CN")
        return new Response(null, { status: 503 });
      return new Response(
        rss(
          item("芯片发布", "https://lab.example/launch", "2026-12-24T09:00:00Z") +
            item("芯片价格", "https://lab.example/prices", "2026-12-25T09:00:00Z") +
            item("芯片供需", "https://lab.example/demand"),
        ),
      );
    });
    expect((await discover(["芯片"], now)).map((entry) => entry.title)).toEqual([
      "芯片供需",
      "芯片发布",
    ]);
  });

  it("isolates provider failures and keeps the same key across repeated searches, editions and tracking URLs", async () => {
    let tracker = "one";
    request.mockImplementation(async (input) => {
      const url = new URL(input);
      if (url.hostname === "hn.algolia.com") throw new Error("unavailable");
      return new Response(
        rss(item("C++ 发布新版本", `https://lab.example/new?utm_source=${tracker}#ad`)),
      );
    });
    const first = await discover(["C++"], now);
    tracker = "two";
    const next = await discover(["C++"], new Date(now.getTime() + 60_000));
    expect(first).toHaveLength(1);
    expect(next.map((entry) => entry.key)).toEqual([first[0].key]);
  });
});

describe("publisher recommendations", () => {
  it("uses only publisher origins, resolves advertised feeds and verifies actual entries", async () => {
    const pages = new Map([
      ["https://lab.example/", alternate("/updates/rss")],
      ["https://lab.example/updates/rss", rss(item("New", "https://lab.example/1"))],
    ]);
    request.mockImplementation(async (url) => new Response(pages.get(String(url))));
    const feeds = await recommendSources(
      [
        {
          ...report("https://news.google.com/rss/articles/id"),
          publisherUrl: "https://lab.example",
        },
        report("https://lab.example/private?token=secret"),
        report("https://news.google.com/rss/articles/other"),
        report("http://localhost/private"),
        report("https://user:password@private.example/"),
      ],
      ["https://reader.example/me?key=secret"],
    );
    expect(request.mock.calls.map(([url]) => String(url))).toEqual([...pages.keys()]);
    expect(feeds).toEqual([
      {
        title: "Lab News",
        url: "https://lab.example/updates/rss",
        reason: expect.stringContaining("lab.example"),
      },
    ]);
  });

  it("does not invent feeds or recommend an HTML error, empty feed or existing subscription", async () => {
    const pages = new Map([
      ["https://none.example/", "<html><a href='/rss'>RSS</a></html>"],
      ["https://bad.example/", alternate("/feed")],
      ["https://bad.example/feed", "<html>Consent required</html>"],
      ["https://empty.example/", alternate("/feed")],
      ["https://empty.example/feed", rss("")],
      ["https://old.example/", alternate("https://feeds.example/feed/?utm_source=web")],
    ]);
    request.mockImplementation(async (url) => new Response(pages.get(String(url))));
    const reports = ["known", "none", "bad", "empty", "old"].map((host) =>
      report(`https://${host}.example/1`),
    );
    expect(
      await recommendSources(reports, [
        "https://www.known.example/rss",
        "https://feeds.example/feed",
      ]),
    ).toEqual([]);
    expect(request.mock.calls.map(([url]) => String(url)).sort()).toEqual([...pages.keys()].sort());
  });

  it("bounds probes and deduplicates shared and redirected feeds, including subscribed destinations", async () => {
    request.mockImplementation(async (input) => {
      const url = new URL(input);
      if (url.pathname === "/")
        return new Response(alternate(`https://rss.example/${Number(url.hostname[0]) % 2}`));
      const result = new Response(rss(item("Latest", "https://lab.example/2")));
      Object.defineProperty(result, "url", { value: "https://rss.example/final" });
      return result;
    });
    const reports = Array.from({ length: 12 }, (_, index) =>
      report(`https://${index}.example/article`),
    );
    expect(await recommendSources(reports, [])).toMatchObject([
      { url: "https://rss.example/final" },
    ]);
    expect(request.mock.calls.length).toBeLessThanOrEqual(6);
    expect(await recommendSources(reports, ["https://rss.example/final"])).toEqual([]);
  });
});
