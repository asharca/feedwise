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

  it("tolerates individual Hacker News item failures and falls back to Algolia when Firebase fails", async () => {
    const api = "https://hacker-news.firebaseio.com/v0";
    const partial = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url === `${api}/topstories.json`) return Response.json([1, 2, 3]);
      if (url === `${api}/item/2.json`) throw new Error("fetch failed");
      if (url === `${api}/item/1.json`)
        return Response.json({ id: 1, title: "First", url: "https://example.com/1", score: 12 });
      if (url === `${api}/item/3.json`)
        return Response.json({ id: 3, title: "Third", url: "https://example.com/3", score: 8 });
      return new Response("", { status: 404 });
    });
    expect(await fetchOverseasHotSource("hackernews", partial, 5000, now)).toEqual([
      { title: "First", url: "https://example.com/1", hot: 12 },
      { title: "Third", url: "https://example.com/3", hot: 8 },
    ]);

    const fallback = upstream({
      "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30": {
        hits: [
          { objectID: "42", title: "Algolia Story", url: "https://example.com/42", points: 99 },
          { objectID: "43", title: "Ask HN Fallback", url: null, points: 10 },
        ],
      },
    });
    expect(await fetchOverseasHotSource("hackernews", fallback, 5000, now)).toEqual([
      { title: "Algolia Story", url: "https://example.com/42", hot: 99 },
      { title: "Ask HN Fallback", url: "https://news.ycombinator.com/item?id=43", hot: 10 },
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

  it("ranks recently discussed CVEs and names those published without a title", async () => {
    const api = "https://vulnerability.circl.lu/api";
    const fetcher = upstream({
      [`${api}/stats/vulnerability/most_sighted?date_from=2026-12-20&limit=30`]: [
        { vulnerability: "cve-2026-114015", count: 33 },
        { vulnerability: "cve-2026-2", count: 20 },
        { vulnerability: "cve-2026-3", count: 10 },
      ],
      [`${api}/vulnerability/bulk`]: {
        data: [
          { id: "cve-2026-3", vulnerability: null },
          {
            id: "cve-2026-114015",
            vulnerability: {
              containers: {
                cna: {
                  affected: [{ vendor: "Apple" }],
                  descriptions: [{ lang: "en", value: "A certificate issue. Fixed in 27.3.1." }],
                },
              },
            },
          },
          {
            id: "cve-2026-2",
            vulnerability: { containers: { cna: { title: "Sandbox escape" } } },
          },
        ],
      },
    });
    const entries = await fetchOverseasHotSource("cve", fetcher, 5000, now);
    expect(entries.map((entry) => [entry.title, entry.hot])).toEqual([
      ["CVE-2026-114015 Apple: A certificate issue", 33],
      ["CVE-2026-2 Sandbox escape", 20],
      ["CVE-2026-3", 10],
    ]);
    expect(entries[0].url).toBe("https://vulnerability.circl.lu/vuln/CVE-2026-114015");
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).ids).toHaveLength(3);
  });

  it("sorts CISA KEV entries newest first, notes ransomware use, and prefers advisory links", async () => {
    const fetcher = upstream({
      "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json": {
        vulnerabilities: [
          {
            cveID: "CVE-2026-1",
            vendorProject: "OldVendor",
            product: "App",
            vulnerabilityName: "Older flaw",
            dateAdded: "2026-12-20",
            shortDescription: "Old description",
            knownRansomwareCampaignUse: "Unknown",
          },
          {
            cveID: "CVE-2026-2",
            vendorProject: "NewVendor",
            product: "Server",
            vulnerabilityName: "Remote code execution",
            dateAdded: "2026-12-22",
            shortDescription: "Actively exploited RCE",
            knownRansomwareCampaignUse: "Known",
            notes: "https://vendor.example/advisory ; https://nvd.nist.gov/vuln/detail/CVE-2026-2",
          },
        ],
      },
    });
    const entries = await fetchOverseasHotSource("cisa-kev", fetcher, 5000, now);
    expect(entries).toEqual([
      {
        title: "CVE-2026-2 Remote code execution",
        url: "https://vendor.example/advisory",
        desc: "[勒索软件利用] Actively exploited RCE",
      },
      {
        title: "CVE-2026-1 Older flaw",
        url: "https://www.cisa.gov/known-exploited-vulnerabilities-catalog?search_api_fulltext=CVE-2026-1",
        desc: "Old description",
      },
    ]);
  });

  it("parses GitHub critical advisories with CVE + GHSA identifiers and CVSS score", async () => {
    const fetcher = upstream({
      "https://api.github.com/advisories?severity=critical&type=reviewed&per_page=30": [
        {
          ghsa_id: "GHSA-aaaa-bbbb-cccc",
          cve_id: "CVE-2026-9999",
          summary: "Critical RCE in parser",
          description: "Detailed advisory text",
          html_url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc",
          cvss: { score: 9.8 },
        },
        {
          ghsa_id: "GHSA-dddd-eeee-ffff",
          cve_id: null,
          summary: "Memory corruption without CVE",
          description: null,
          html_url: "https://github.com/advisories/GHSA-dddd-eeee-ffff",
          cvss: null,
        },
      ],
    });
    expect(await fetchOverseasHotSource("ghsa", fetcher, 5000, now)).toEqual([
      {
        title: "CVE-2026-9999 / GHSA-AAAA-BBBB-CCCC Critical RCE in parser",
        url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc",
        desc: "Detailed advisory text",
        hot: 9.8,
      },
      {
        title: "GHSA-DDDD-EEEE-FFFF Memory corruption without CVE",
        url: "https://github.com/advisories/GHSA-dddd-eeee-ffff",
        desc: null,
        hot: null,
      },
    ]);
  });

  it("parses oss-security disclosures newest first, skips replies, and rolls over into the prior month", async () => {
    const fetcher = upstream({
      "https://www.openwall.com/lists/oss-security/2026/12/": `<ul>
        <li><a href="21/1">CVE-2026-1000 First disclosure</a></li>
        <li><a href="22/1">Re: CVE-2026-1000 First disclosure</a></li>
        <li><a href="22/2">CVE-2026-2000 Second disclosure</a></li>
      </ul>`,
      "https://www.openwall.com/lists/oss-security/2026/11/": `<ul>
        <li><a href="30/4">CVE-2026-0999 Prior month flaw</a></li>
      </ul>`,
    });
    expect(await fetchOverseasHotSource("oss-security", fetcher, 5000, now)).toEqual([
      {
        title: "CVE-2026-2000 Second disclosure",
        url: "https://www.openwall.com/lists/oss-security/2026/12/22/2",
      },
      {
        title: "CVE-2026-1000 First disclosure",
        url: "https://www.openwall.com/lists/oss-security/2026/12/21/1",
      },
      {
        title: "CVE-2026-0999 Prior month flaw",
        url: "https://www.openwall.com/lists/oss-security/2026/11/30/4",
      },
    ]);
  });

  it("takes only the latest hour of X trends, with or without a post count", async () => {
    const list = (...items: string[]) => `<ol class=trend-card__list>${items.join("")}</ol>`;
    const trend = (name: string, count: string) =>
      `<li><span class=trend-name><a href="https://twitter.com/search?q=x" class=trend-link>${name}</a><span class=tweet-count data-count=${count}></span></span></li>`;
    const fetcher = upstream({
      "https://trends24.in/united-states/": `<!DOCTYPE html><html><body>
        ${list(trend("#AEW &amp; more", "18228"), trend("Knicks", '""'))}${list(trend("Old", "9"))}</body></html>`,
    });
    expect(await fetchOverseasHotSource("x-us", fetcher, 5000, now)).toEqual([
      { title: "#AEW & more", url: "https://x.com/search?q=%23AEW%20%26%20more", hot: 18228 },
      { title: "Knicks", url: "https://x.com/search?q=Knicks", hot: null },
    ]);
  });

  it("keeps Mastodon's English links and counts sharers across midnight", async () => {
    const link = (title: string, language: string) => ({
      title,
      language,
      url: `https://example.com/${title}`,
      description: "",
      image: null,
      history: [{ accounts: "1" }, { accounts: "40" }, { accounts: "500" }],
    });
    const fetcher = upstream({
      "https://mastodon.social/api/v1/trends/links?limit=20": [
        link("Nachricht", "de"),
        link("News", "en"),
      ],
    });
    const entries = await fetchOverseasHotSource("mastodon", fetcher, 5000, now);
    expect(entries.map((entry) => [entry.title, entry.hot])).toEqual([["News", 41]]);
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
