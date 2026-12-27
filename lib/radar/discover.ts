import { parseFeed as parseDocument } from "feedsmith";
import { parseHTML } from "linkedom";
import { canonicalizeUrl } from "@/lib/digest/normalize-url";
import { sha1 } from "@/lib/feeds/item";
import { parseFeed } from "@/lib/feeds/parser";
import { assertFetchableUrl, readLimitedText, safeFetch } from "@/lib/net/safe-fetch";
import { htmlToText } from "@/lib/utils";
import type { Candidate, Recommendation, Report } from "./types";

const WINDOW_MS = 48 * 60 * 60 * 1000;
const RELEASE =
  /发布|首发|推出|开源|突破|上线|新品|新技术|\b(?:launch(?:es|ed)?|releases?|released|introducing|unveils?|open[- ]source[ds]?)\b/i;

function publicUrl(input?: string, base?: string): URL | undefined {
  if (!input) return;
  try {
    const url = assertFetchableUrl(new URL(input, base));
    url.hash = "";
    return url;
  } catch {
    return;
  }
}

async function load(url: URL, signal: AbortSignal, search = false) {
  const response = await safeFetch(url, {
    signal,
    timeoutMs: 4_000,
    // A search redirect could forward a topic to a different service.
    maxRedirects: search ? 0 : 2,
    headers: { "user-agent": "Feedwise/1.0 (+https://github.com/asharca/feedwise)" },
  });
  if (!response.ok) {
    await response.body?.cancel();
    return;
  }
  return { url: response.url || url.href, body: await readLimitedText(response, 2 * 1024 * 1024) };
}

interface Hit extends Report {
  date: Date;
  points?: number;
}

function news(body: string): Hit[] {
  // The shared article parser omits RSS <source>. Its URL is the publisher's
  // homepage, whereas the clickable article URL generally belongs to Google.
  const { format, feed } = parseDocument(body);
  if (format !== "rss") return [];
  const hits: Hit[] = [];
  for (const item of feed.items ?? []) {
    if (!item.title || !item.link || !item.pubDate) continue;
    const headline = htmlToText(item.title);
    const source = htmlToText(item.source?.title ?? "") || headline.match(/ - ([^-]+)$/)?.[1];
    const title =
      source && headline.endsWith(` - ${source}`)
        ? headline.slice(0, -source.length - 3)
        : headline;
    hits.push({
      title,
      source: source?.slice(0, 100) || "Google News",
      publisherUrl: publicUrl(item.source?.url)?.origin,
      url: item.link,
      date: new Date(item.pubDate),
    });
  }
  return hits;
}

function launches(body: string): Hit[] {
  const hits: Hit[] = [];
  for (const hit of JSON.parse(body).hits) {
    if (typeof hit?.title !== "string" || typeof hit.created_at !== "string") continue;
    const url =
      hit.url ||
      (/^\d+$/.test(hit.objectID) && `https://news.ycombinator.com/item?id=${hit.objectID}`);
    if (typeof url !== "string") continue;
    hits.push({
      title: htmlToText(hit.title),
      url,
      source: "Show HN",
      date: new Date(hit.created_at),
      points: Number.isFinite(hit.points) ? hit.points : 0,
      description:
        typeof hit.story_text === "string" ? htmlToText(hit.story_text).slice(0, 500) : null,
    });
  }
  return hits;
}

function select(hits: Hit[], topic: string, now: number): Candidate[] {
  // Reject fuzzy search hits, including e.g. 'AI' inside 'daily'.
  const literal = topic.normalize("NFKC").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(
    `${/^\w/.test(literal) ? "\\b" : ""}${literal}${/\w$/.test(literal) ? "\\b" : ""}`,
    "i",
  );
  const fresh = hits.filter(({ title, date }) => {
    const age = now - date.getTime();
    return age >= 0 && age <= WINDOW_MS && match.test(title.normalize("NFKC"));
  });
  fresh.sort((a, b) => b.date.getTime() - a.date.getTime());
  // Keep the newest story and reserve the second slot for a launch if available.
  const selected: Candidate[] = [];
  for (const hit of fresh) {
    if (selected.length === 2 && !RELEASE.test(hit.title)) continue;
    const url = publicUrl(hit.url);
    if (!url) continue;
    const key = `search:${sha1(canonicalizeUrl(url.href)).slice(0, 20)}`;
    if (selected.some((entry) => entry.key === key)) continue;
    const { date, points, ...report } = hit;
    report.url = url.href;
    report.title = report.title.slice(0, 300);
    selected[Math.min(selected.length, 1)] = {
      key,
      title: report.title,
      reports: [report],
      heat: points ?? 0,
      rising: false,
      kind: "search",
      createdAt: date,
    };
    if (selected.length === 2 && selected.some((entry) => RELEASE.test(entry.title))) break;
  }
  return selected;
}

/** Called only for opt-in search. Each request contains a single explicit topic. */
export async function discover(topics: string[], now: Date): Promise<Candidate[]> {
  const terms = new Map<string, string>();
  for (const raw of topics) {
    const term = raw.trim();
    if (term && term.length <= 80) terms.set(term.toLowerCase(), term);
    if (terms.size === 12) break;
  }
  if (!terms.size) return [];
  const deadline = AbortSignal.timeout(15_000);
  const since = Math.floor((now.getTime() - WINDOW_MS) / 1000);
  // One sequential queue per edition, at most three requests in flight.
  const batches = await Promise.all(
    ["zh-CN", "en-US", "show_hn"].map(async (edition) => {
      const candidates: Candidate[] = [];
      for (const topic of terms.values()) {
        if (deadline.aborted) break;
        const show = edition === "show_hn";
        const url = new URL(
          show
            ? "https://hn.algolia.com/api/v1/search_by_date"
            : "https://news.google.com/rss/search",
        );
        const params: Record<string, string> = show
          ? {
              query: topic,
              tags: "show_hn",
              restrictSearchableAttributes: "title",
              numericFilters: `created_at_i>=${since}`,
              hitsPerPage: "12",
            }
          : {
              q: `${topic} when:2d`,
              hl: edition,
              gl: edition === "zh-CN" ? "CN" : "US",
              ceid: edition === "zh-CN" ? "CN:zh-Hans" : "US:en",
            };
        url.search = new URLSearchParams(params).toString();
        try {
          const result = await load(url, deadline, true);
          if (!result) continue;
          const hits = show ? launches(result.body) : news(result.body);
          candidates.push(...select(hits, topic, now.getTime()));
        } catch {
          // Isolate unavailable or malformed upstreams without logging queries.
        }
      }
      return candidates;
    }),
  );
  const unique = new Map<string, Candidate>();
  for (const batch of batches) {
    for (const item of batch) if (!unique.has(item.key)) unique.set(item.key, item);
  }
  return [...unique.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

function advertisedFeed(html: string, page: string): URL | undefined {
  const { document } = parseHTML(html);
  const base = publicUrl(document.querySelector("base[href]")?.getAttribute("href") ?? "", page);
  for (const link of document.querySelectorAll("link[rel][type][href]")) {
    if (!/\balternate\b/i.test(link.getAttribute("rel")!)) continue;
    if (!/^application\/(?:rss\+xml|atom\+xml|feed\+json)(?:;|$)/i.test(link.getAttribute("type")!))
      continue;
    const url = publicUrl(link.getAttribute("href")!, base?.href ?? page);
    if (url) return url;
  }
}

/** Never send an article path, reading data or subscription list to a discovery service. */
export async function recommendSources(
  reports: Report[],
  subscribedUrls: string[],
): Promise<Recommendation[]> {
  if (!reports.length) return [];
  const seen = new Set<string>();
  const subscribedHosts = new Set<string>();
  for (const url of subscribedUrls) {
    seen.add(canonicalizeUrl(url));
    const site = publicUrl(url);
    if (site) subscribedHosts.add(site.hostname.replace(/^www\./, ""));
  }
  const sites = new Map<string, URL>();
  for (const report of reports) {
    const site = publicUrl(report.publisherUrl ?? report.url);
    if (!site || site.hostname === "news.google.com") continue;
    const host = site.hostname.replace(/^www\./, "");
    if (!subscribedHosts.has(host) && !sites.has(host)) sites.set(host, new URL(site.origin));
    if (sites.size === 4) break;
  }
  if (!sites.size) return [];
  const deadline = AbortSignal.timeout(9_000);
  const results = await Promise.allSettled(
    [...sites.values()].map(async (site) => {
      const page = await load(site, deadline);
      if (!page) return;
      const advertised = advertisedFeed(page.body, page.url);
      if (!advertised) return;
      const key = canonicalizeUrl(advertised.href);
      if (seen.has(key)) return;
      seen.add(key);
      const response = await load(advertised, deadline);
      if (!response) return;
      const final = canonicalizeUrl(response.url);
      if (final !== key && seen.has(final)) return;
      const feed = parseFeed(response.body, response.url);
      if (!feed.articles.some((article) => article.title || article.contentText)) return;
      seen.add(final);
      return {
        title: htmlToText(feed.title ?? "").slice(0, 120) || site.hostname,
        url: response.url,
        reason: `近期关注的报道来自 ${site.hostname}，可订阅该站公开的更新。`,
      };
    }),
  );
  return results.flatMap((result) =>
    result.status === "fulfilled" && result.value ? [result.value] : [],
  );
}
