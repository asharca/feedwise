// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { fetchHotSource } from "@/lib/hot/client";
import { fetchOverseasHotSource, isOverseasHotSource } from "@/lib/hot/providers/overseas";
import { HOT_SOURCES } from "@/lib/hot/sources";

const now = new Date("2026-12-22T01:00:00Z");
function upstream(pages: Record<string, string | object>) {
  return vi.fn<typeof fetch>(async (input) => {
    const page = pages[String(input)];
    if (page === undefined) return new Response("", { status: 404 });
    return typeof page === "string" ? new Response(page) : Response.json(page);
  });
}

describe("overseas hot sources", () => {
  it("has an adapter for exactly the sources outside China", () => {
    for (const source of HOT_SOURCES) {
      expect([source.key, isOverseasHotSource(source.key)]).toEqual([
        source.key,
        source.region !== "cn",
      ]);
    }
  });

  it("strips the publisher that Google News appends to titles", async () => {
    const fetcher = upstream({
      "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en": `<rss version="2.0"><channel><title>Top</title>
        <item><title>Trade talks - round two - NPR</title><link>https://news.google.com/a</link>
        <description>&lt;ol&gt;&lt;li&gt;Other headline&lt;/li&gt;&lt;/ol&gt;</description></item></channel></rss>`,
    });
    expect(await fetchOverseasHotSource("google-news-us", fetcher, 5000, now)).toEqual([
      {
        title: "Trade talks - round two",
        url: "https://news.google.com/a",
        cover: null,
        desc: null,
      },
    ]);
  });

  it("explains Google Trends keywords and links each one separately", async () => {
    const item = (title: string, traffic: string) =>
      `<item><title>${title}</title><ht:approx_traffic>${traffic}</ht:approx_traffic>
       <link>https://trends.google.com/trending/rss?geo=JP</link>
       <ht:news_item><ht:news_item_title>${title}の記事 &amp; 詳細</ht:news_item_title></ht:news_item></item>`;
    const fetcher = upstream({
      "https://trends.google.com/trending/rss?geo=JP": `<?xml version="1.0"?>
        <rss xmlns:ht="https://trends.google.com/trending/rss" version="2.0"><channel><title>Daily</title>
        ${item("喫煙", "2,000+")}${item("サザエさん", "")}</channel></rss>`,
    });
    const entries = await fetchOverseasHotSource("google-trends-jp", fetcher, 5000, now);
    expect(entries.map((entry) => [entry.title, entry.desc, entry.hot])).toEqual([
      ["喫煙", "喫煙の記事 & 詳細", 2000],
      ["サザエさん", "サザエさんの記事 & 詳細", null],
    ]);
    expect(new Set(entries.map((entry) => entry.url)).size).toBe(2);
  });

  it("keeps Hacker News order and links text posts to their discussion", async () => {
    const api = "https://hacker-news.firebaseio.com/v0";
    const fetcher = upstream({
      [`${api}/topstories.json`]: [2, 1, 3],
      [`${api}/item/1.json`]: { id: 1, title: "Link", url: "https://example.com", score: 5 },
      [`${api}/item/2.json`]: { id: 2, title: "Ask HN", score: 9 },
      [`${api}/item/3.json`]: "null",
    });
    expect(await fetchOverseasHotSource("hackernews", fetcher, 5000, now)).toEqual([
      { title: "Ask HN", url: "https://news.ycombinator.com/item?id=2", hot: 9 },
      { title: "Link", url: "https://example.com", hot: 5 },
    ]);
  });

  it("uses yesterday's Wikipedia ranking until today's is published, without evergreen pages", async () => {
    const base = "https://en.wikipedia.org/api/rest_v1/feed/featured/2026/12";
    const fetcher = upstream({
      [`${base}/22`]: { news: [] },
      [`${base}/21`]: {
        mostread: {
          articles: ["Deaths in 2026", "Winter solstice"].map((normalized) => ({
            titles: { normalized },
            views: 1000,
            content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${normalized}` } },
          })),
        },
      },
    });
    expect(await fetchOverseasHotSource("wikipedia", fetcher, 5000, now)).toEqual([
      expect.objectContaining({ title: "Winter solstice", hot: 1000 }),
    ]);
  });

  it("reports HTTP errors and empty boards as failures, without the domestic upstream", async () => {
    const deps = { baseUrl: "http://hot" };
    await expect(fetchHotSource("bbc", { ...deps, fetch: upstream({}) })).rejects.toThrow(
      "HTTP 404",
    );
    const empty = upstream({ "https://lobste.rs/hottest.json": [] });
    await expect(fetchHotSource("lobsters", { ...deps, fetch: empty })).rejects.toThrow("为空");
    expect(empty).toHaveBeenCalledOnce();
  });
});
